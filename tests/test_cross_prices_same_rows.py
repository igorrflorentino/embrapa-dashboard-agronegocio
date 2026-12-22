"""Os preços da Análise cruzada dividem valor e quantidade das MESMAS linhas — provado no SQL real.

Três preços dividem valor por quantidade, por agrupamento e ano: os dois de "Preço: porteira
vs. FOB" (``seam_cross.price_spread``) e o preço de exportação do Cruzamento entre fontes
(``mdic_comex:exp_price``). Até a v1.108.11 cada metade era uma soma sobre as PRÓPRIAS
linhas — o FOB e o preço de exportação dividiam a série ``exp_value`` pela ``exp_weight``, a
porteira dividia ``total_value`` por ``total_qty_native`` —, e uma linha com valor e sem
quantidade entrava só no numerador. Hoje nenhuma linha do COMEX tem valor sem peso, e nenhuma
do IBGE tem valor sem quantidade (medido na produção em 2026-11-23): os números estavam certos
por DADO. Desde a v1.108.13 as duas metades vêm sob uma só condição (``sql._priced_pair``), e
ficam certos por construção.

Aqui só o armazém é trocado: ``gateway.run_query`` executa num sqlite o SQL que os próprios
construtores montam, e todo o resto — leitores, memoização, costura — é o código de produção.
Cada tabela tem UMA linha com valor e sem quantidade, e o preço certo sai de conta feita à mão
sobre a fixture. Contraprova: rodados contra o ``src/`` do main (fe1aa51), os três testes de
preço falham com FOB 13,85, porteira 2,2 e preço de exportação 13,85 US$/kg.

Desde a v1.108.40 o arquivo prova também as duas razões que ainda somavam cada metade sobre as
próprias linhas: o preço de cada nível de industrialização no Valor agregado (o valor exportado
dividido pelo peso, duas séries) e o rendimento da Produtividade (produção ÷ área colhida).

Desde a v1.108.44 o preço de exportação do Cruzamento é corrigido pelo CPI-U americano
(``val_real_cpi_usd``), e o FOB e o Valor agregado continuam no US$ declarado: a fixture põe o
valor corrigido no DOBRO do declarado, e cada preço sai na sua coluna. O par continua o mesmo:
um embarque entra nas duas metades só com o peso E o valor corrigido.
"""

from __future__ import annotations

import re
import sqlite3

import pandas as pd
import pytest

flask = pytest.importorskip("flask")
pytest.importorskip("flask_caching")

from embrapa_dashboard.config import Settings  # noqa: E402
from embrapa_dashboard.serving import gateway  # noqa: E402
from embrapa_dashboard.serving.cache import cache  # noqa: E402
from embrapa_dashboard.webapi import seam_base, seam_cross, serializers  # noqa: E402

_CATALOGO = {
    "castanha": {
        "id": "castanha",
        "name": "Castanha",
        "pevs": ["3404"],
        "pam": ["40143"],
        "ppm": [],
        "comex": ["08012200"],
        "comtrade": [],
        # The table the catalog registers each code in, as ``seam_base.produto_catalog``
        # builds it from the bridge: the PEVS castanha-do-pará is extração (289). The key is
        # ``seam_base._TABELAS`` written out, so that this module, which
        # ``tests/test_code_in_both_tables.py`` imports, also loads over the code before
        # v1.108.65 (the counter-proof); that file pins the two spellings together.
        "_tabelas": {
            "pevs": {"3404": ["289"]},
            "pam": {"40143": ["5457"]},
            "comex": {"08012200": ["ncm"]},
        },
    }
}


def _literal(v) -> str:
    if v is None:
        return "null"
    if isinstance(v, str):
        return "'" + v.replace("'", "''") + "'"
    return repr(v)


def _para_sqlite(sql: str, params) -> str:
    """O SQL do BigQuery que estes leitores montam, no dialeto do sqlite: tabela sem projeto e
    dataset, parâmetros escritos no texto, o ``array_agg(… limit 1)[offset(0)]`` da família
    trocado por ``min(family)`` (a fixture tem uma família por produto) e o ``any_value``, que o
    sqlite não tem, por ``min`` (envolve só colunas constantes no grupo). O ``if(`` vira ``iif(``:
    o sqlite da CI é anterior ao ``if()`` (o 3.47.1 ainda não o tem; o 3.50.4, sim), e a recusa
    no fim faz o teste reprovar num sqlite novo como reprova lá."""
    por_nome = {p.name: p for p in params}
    sql = re.sub(r"`[^`]*\.([A-Za-z0-9_]+)`", r"\1", sql)
    sql = re.sub(
        r"in\s+unnest\(@(\w+)\)",
        lambda m: "in (" + ", ".join(_literal(v) for v in por_nome[m.group(1)].values) + ")",
        sql,
        flags=re.I,
    )
    sql = re.sub(r"@(\w+)", lambda m: _literal(por_nome[m.group(1)].value), sql)
    sql = re.sub(r"\bany_value\(", "min(", sql)
    sql = re.sub(r"\bif\s*\(", "iif(", sql, flags=re.I)
    sql = re.sub(
        r"array_agg\(family order by .*? limit 1\)\[offset\(0\)\]", "min(family)", sql, flags=re.S
    )
    sobra = re.search(r"\bif\s*\(", sql, flags=re.I)
    assert sobra is None, (
        "if() sem tradução, que o sqlite da CI recusa: "
        f"{sql[max(0, sobra.start() - 30) : sobra.end() + 40]!r}"
    )
    return sql


@pytest.fixture
def armazem(monkeypatch):
    """As três tabelas pré-agregadas que os preços leem, cada uma com UMA linha desemparelhada."""
    con = sqlite3.connect(":memory:")
    con.executescript(
        """
        create table serving_comex_annual (reference_year int, ncm_code text, flow text,
            state_acronym text, val_yearfx_usd real, net_weight_kg real, val_real_cpi_usd real);
        create table serving_pevs_annual (product_code text, reference_year int, tabela text,
            state_acronym text, family text, qty_native real, qty_base real,
            val_yearfx_usd real, source_rows int);
        create table serving_pam_annual (product_code text, reference_year int, tabela text,
            state_acronym text, family text, qty_native real, qty_base real,
            val_yearfx_usd real, source_rows int);
        """
    )
    # The value corrected by the CPI-U is double the declared one: a price that comes out at 20
    # US$/kg read the corrected column, one that comes out at 10 read the declared one.
    con.executemany(
        "insert into serving_comex_annual values (?, ?, ?, ?, ?, ?, ?)",
        [
            (2020, "08012200", "export", "PA", 1000.0, 100.0, 2000.0),
            (2020, "08012200", "export", "AM", 500.0, None, 1000.0),  # value WITHOUT weight
            (2020, "08012200", "export", "PA", 300.0, 30.0, 600.0),
            (2020, "08012200", "import", "SP", 9999.0, 1.0, 19998.0),  # another flow: never enters
        ],
    )
    con.executemany(
        "insert into serving_pevs_annual values (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
            ("3404", 2020, "289", "PA", "massa", 50.0, 50.0, 100_000.0, 3),
            ("3404", 2020, "289", "AM", "massa", None, None, 40_000.0, 1),  # value WITHOUT quantity
        ],
    )
    con.executemany(
        "insert into serving_pam_annual values (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [("40143", 2020, "5457", "PA", "massa", 150.0, 150.0, 300_000.0, 2)],
    )

    def run_query(sql, params, **_kw):
        return pd.read_sql_query(_para_sqlite(sql, params), con)

    def _settings():
        return Settings(_env_file=None, gcp_project_id="p")

    monkeypatch.setattr(gateway, "run_query", run_query)
    for modulo in (gateway, seam_base, seam_cross):
        monkeypatch.setattr(modulo, "get_settings", _settings, raising=False)
    monkeypatch.setattr(seam_base, "produto_catalog", lambda: _CATALOGO)
    monkeypatch.setattr(seam_cross, "_is_mass_basis", lambda cid: True)
    app = flask.Flask(__name__)
    cache.init_app(app, config={"CACHE_TYPE": "SimpleCache", "CACHE_DEFAULT_TIMEOUT": 300})
    with app.app_context():
        cache.clear()
        yield con
    con.close()


def _ponto_2020():
    serie = seam_cross.price_spread("castanha")["series"]
    assert [p["y"] for p in serie] == [2020]
    return serie[0]


def test_o_preco_fob_divide_valor_e_peso_dos_mesmos_embarques(armazem):
    # The shipments with value AND weight: (1000 + 300) US$ ÷ (100 + 30) kg = 10 US$/kg. Adding the
    # value of the shipment without weight would give 1800 ÷ 130 = 13,85 — 38% above.
    assert _ponto_2020()["fob"] == pytest.approx(10.0)


def test_o_preco_de_porteira_divide_valor_e_quantidade_das_mesmas_linhas(armazem):
    # PEVS and PAM added up, only the rows with value AND mass: (100.000 + 300.000) US$ ÷
    # ((50 + 150) t × 1000) = 2 US$/kg. With the value of the row without quantity: 2,2.
    ponto = _ponto_2020()
    assert ponto["gate"] == pytest.approx(2.0)
    assert ponto["markup"] == pytest.approx(5.0)
    assert ponto["spread"] == pytest.approx(8.0)


def test_o_preco_de_exportacao_divide_valor_e_peso_dos_mesmos_embarques(armazem):
    # The Cruzamento entre fontes reads the whole COMEX (no agrupamento), corrected by the CPI-U
    # since v1.108.44: (2000 + 600) ÷ (100 + 30) = 20 US$/kg. With the shipment without weight, 3600
    # ÷ 130.
    pontos, _, _ = seam_cross._cross_points("mdic_comex", "exp_price", 2020, 2020, "US$/kg")
    assert [p["y"] for p in pontos] == [2020]
    assert pontos[0]["v"] == pytest.approx(20.0)


def test_cada_preco_diz_quanto_do_valor_o_sustenta(armazem):
    """A cobertura que a tela nomeia abaixo de 90%: o valor das linhas com as duas medidas
    sobre o valor de todas. FOB e exportação: 1300 de 1800 US$; porteira: 400 de 440 mil."""
    ponto = _ponto_2020()
    assert ponto["fobPricedShare"] == pytest.approx(1300 / 1800)
    assert ponto["gatePricedShare"] == pytest.approx(400_000 / 440_000)
    pontos, _, _ = seam_cross._cross_points("mdic_comex", "exp_price", 2020, 2020, "US$/kg")
    assert pontos[0]["pricedShare"] == pytest.approx(2600 / 3600)


def test_um_ano_sem_linha_inteira_nao_tem_preco(armazem):
    """Sem nenhuma linha com as duas medidas, o ano não tem preço — nem divisão por 1, nem
    US$ 0/kg —, e também não tem cobertura a declarar."""
    armazem.execute(
        "insert into serving_comex_annual values "
        "(2021, '08012200', 'export', 'PA', 700.0, null, 1400.0)"
    )
    pontos, _, _ = seam_cross._cross_points("mdic_comex", "exp_price", 2020, 2021, "US$/kg")
    assert pontos[1] == {"y": 2021, "v": None, "pricedShare": None}


def test_um_mes_sem_cpi_sai_das_duas_metades_e_a_lacuna_o_nomeia(armazem):
    """Um mês do COMEX chega antes do CPI-U dele: o Gold o deixa com peso, valor declarado e
    SEM valor corrigido. No preço do Cruzamento ele não entra em metade nenhuma — o preço segue
    sendo 20 US$/kg, sobre os embarques que divide —, e a lacuna diz quanto do US$ declarado do
    ano ficou de fora: 200 de 2000. O FOB, no US$ declarado, o inclui: (1300 + 200) ÷ 150."""
    armazem.execute(
        "insert into serving_comex_annual values "
        "(2020, '08012200', 'export', 'PA', 200.0, 20.0, null)"
    )
    pontos, base, lacuna = seam_cross._cross_points("mdic_comex", "exp_price", 2020, 2020, "US$/kg")
    assert pontos[0]["v"] == pytest.approx(20.0)
    assert pontos[0]["pricedShare"] == pytest.approx(2600 / 3600)
    assert base is None  # the warehouse does not have the base-month columns
    assert lacuna == {
        "years": [2020],
        "partial": [2020],
        "shares": {"2020": pytest.approx(200 / 2000)},
        "valuedRange": [2020, 2020],
    }
    assert _ponto_2020()["fob"] == pytest.approx(10.0)


def test_o_valor_exportado_do_cruzamento_soma_a_coluna_corrigida(armazem):
    """A série de valor do Cruzamento lê a mesma coluna do preço ao lado: 2000 + 1000 + 600
    US$ corrigidos, não os 1800 declarados."""
    pontos, _, lacuna = seam_cross._cross_points(
        "mdic_comex", "exp_value", 2020, 2020, "US$ bi", (), "val_real_cpi_usd"
    )
    assert pontos == [{"y": 2020, "v": pytest.approx(3600 / 1e9)}]
    assert lacuna is None


# ── Valor agregado: the price of each industrialization level (v1.108.40) ──────────────


def _valor_agregado(monkeypatch, niveis):
    """``value_added`` com a classificação dada, sobre o armazém; sem agrupamento."""
    from embrapa_dashboard.webapi import seam_attribute_engineering as atributos

    monkeypatch.setattr(atributos, "_current_code_levels", lambda: niveis)
    return atributos.value_added()


def test_o_preco_do_nivel_divide_valor_e_peso_dos_mesmos_embarques(armazem, monkeypatch):
    """Até a v1.108.40 o Valor agregado dividia a série do valor exportado pela do peso, cada
    uma somando os próprios embarques: 1800 US$ ÷ 130 kg = 13,85 US$/kg, com o embarque sem
    peso só no numerador. Agora é o par do preço FOB: 1300 ÷ 130 = 10 US$/kg."""
    va = _valor_agregado(monkeypatch, {("mdic_comex", "ncm", "08012200"): "commodity_pura"})
    (ponto,) = va["series"]
    nivel = ponto["levels"]["commodity_pura"]
    assert nivel["price"] == pytest.approx(10.0)
    assert nivel["pricedShare"] == pytest.approx(1300 / 1800)
    # The totals beside the price remain the totals: all the value and all the weight.
    assert nivel["v"] == pytest.approx(1800 / 1e9)  # US$ bi
    assert nivel["w"] == pytest.approx(130 / 1e6)  # mil t
    assert serializers.serialize_value_added(va)["byLevelPrice"]["commodity_pura"] == [
        {"y": 2020, "v": pytest.approx(10.0), "pricedShare": pytest.approx(1300 / 1800)}
    ]


def test_um_nivel_sem_embarque_no_ano_nao_tem_preco(armazem, monkeypatch):
    """Um nível presente na seleção e sem exportação num ano tem valor e peso 0 (o COMEX
    registra toda exportação: a falta de linha é um zero medido) e preço NENHUM. Até a
    v1.108.40 o pivô escrevia US$ 0/kg, e a linha do preço caía ao chão num ano em que nada
    foi vendido (4.172 nível-anos nos recortes da tela, medido em 2026-12-04)."""
    armazem.execute(
        "insert into serving_comex_annual values "
        "(2021, '08013100', 'export', 'CE', 800.0, 400.0, 1600.0)"
    )
    va = _valor_agregado(
        monkeypatch,
        {
            ("mdic_comex", "ncm", "08012200"): "commodity_pura",
            ("mdic_comex", "ncm", "08013100"): "manufaturado_industrial",
        },
    )
    out = serializers.serialize_value_added(va)
    assert out["years"] == [2020, 2021]
    industrial = out["byLevelPrice"]["manufaturado_industrial"]
    assert industrial[0] == {"y": 2020, "v": None, "pricedShare": None}
    assert industrial[1]["v"] == pytest.approx(2.0)  # 800 US$ ÷ 400 kg
    assert out["byLevel"]["manufaturado_industrial"][0] == {"y": 2020, "v": 0.0}
    assert out["byLevelPrice"]["commodity_pura"][1] == {"y": 2021, "v": None, "pricedShare": None}
    # With a single level in the last year there is no industrialization premium to declare.
    assert out["premium"] is None


# ── Produtividade: production and harvested area from the same rows (v1.108.40) ────────


def test_o_rendimento_divide_producao_e_area_das_mesmas_linhas(armazem):
    """Duas linhas da tabela pré-agregada na mesma UF e ano, que a coluna ``absent_measures``
    (v1.108.33) separa: uma com produção e área, outra com produção e sem área. O rendimento é
    o da primeira, 300 t ÷ 100 ha = 3.000 kg/ha. Até a v1.108.40 o SQL somava cada metade
    sobre as próprias linhas, e o serializador pareava só por UF: 1.500 t ÷ 100 ha = 15.000
    kg/ha, um rendimento que linha nenhuma tem."""
    armazem.executescript(
        """
        alter table serving_pam_annual add column state_name text;
        alter table serving_pam_annual add column region text;
        alter table serving_pam_annual add column region_abbrev text;
        alter table serving_pam_annual add column area_planted_ha real;
        alter table serving_pam_annual add column area_harvested_ha real;
        """
    )
    linha = (
        "('40124', 2020, '5457', 'PR', 'massa', {q}, {q}, {v}, {n}, 'Paraná', 'Sul', 'S', {a}, {a})"
    )
    armazem.execute(
        "insert into serving_pam_annual (product_code, reference_year, tabela, state_acronym,"
        " family, qty_native, qty_base, val_yearfx_usd, source_rows, state_name, region,"
        " region_abbrev, area_planted_ha, area_harvested_ha) values "
        + linha.format(q=300.0, v=1e5, n=4, a=100.0)
        + ", "
        + linha.format(q=1200.0, v=4e5, n=1, a="null")
    )
    out = serializers.serialize_productivity(
        {
            "crops": [{"code": "40124", "name": "Soja", "family": "massa"}],
            "active": "40124",
            "active_name": "Soja",
            "active_family": "massa",
            "rows": gateway.fetch_productivity("40124"),
        }
    )
    (ano,) = out["series"]
    assert ano["yieldKgHa"] == pytest.approx(3000.0)
    (uf,) = out["byUF"]
    assert uf["yieldKgHa"] == pytest.approx(3000.0)
    # The totals beside remain the totals: all the production, all the harvested area.
    assert (ano["prodT"], ano["areaHa"]) == (1500.0, 100.0)
