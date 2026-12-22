"""Em "Preço: porteira vs. FOB", o preço FOB de uma UF só entra sobre uma base (v1.108.40).

O preço FOB de uma UF divide o que ela exportou pelo que pesou, e sobre poucos quilos isso é
uma amostra, não um preço: a soja de Pernambuco em 2021 foi 2 kg por US$ 276, US$ 138/kg contra
US$ 0,37/kg na porteira, um multiplicador de 372. O piso (``seam_cross._FOB_PRICE_FLOOR``) tem
duas provas e passar numa basta: 100 t exportadas no ano, ou 0,1% do que o BRASIL exportou do
agrupamento no mesmo ano. A medição que escolheu os dois números mora ao lado da constante.

Nada some em silêncio: o ano que sai da série volta em ``belowFloor``, com o peso e a
participação, para a tela nomear. Aqui o SQL de verdade roda num sqlite (o mesmo armazém de
``test_cross_prices_same_rows.py``), e a regra em si é testada em ``measures``. Contraprova:
contra o ``src/`` do main (40edbe3), o Amazonas sai com os quatro anos que têm preço FOB (2020 a
2023) e o payload não tem ``belowFloor``. O teste do preço que fica passa nos dois, porque o
piso só tira anos.
"""

from __future__ import annotations

import sqlite3

import pandas as pd
import pytest

flask = pytest.importorskip("flask")
pytest.importorskip("flask_caching")

from embrapa_dashboard.config import Settings  # noqa: E402
from embrapa_dashboard.serving import gateway  # noqa: E402
from embrapa_dashboard.serving.cache import cache  # noqa: E402
from embrapa_dashboard.webapi import measures, seam_base, seam_cross  # noqa: E402
from tests.test_cross_prices_same_rows import _CATALOGO, _para_sqlite  # noqa: E402

_NCM = "08012200"


@pytest.fixture
def armazem_por_uf(monkeypatch):
    """O Pará exporta toneladas todo ano; o Amazonas, cada ano um caso do piso. A porteira do
    Amazonas tem preço em todos eles (US$ 2/kg), para que só o lado FOB decida."""
    con = sqlite3.connect(":memory:")
    con.executescript(
        """
        create table serving_comex_annual (reference_year int, ncm_code text, flow text,
            state_acronym text, val_yearfx_usd real, net_weight_kg real);
        create table serving_pevs_annual (product_code text, reference_year int, tabela text,
            state_acronym text, family text, qty_native real, qty_base real,
            val_yearfx_usd real, source_rows int);
        create table serving_pam_annual (product_code text, reference_year int, tabela text,
            state_acronym text, family text, qty_native real, qty_base real,
            val_yearfx_usd real, source_rows int);
        """
    )
    exporta = [(y, _NCM, "export", "PA", 3e6, 1e6) for y in (2020, 2021, 2023, 2024)]
    exporta += [
        (2022, _NCM, "export", "PA", 3e11, 1e11),
        (2020, _NCM, "export", "AM", 500.0, 50.0),  # 50 kg, 0,005% of Brazil: goes out
        (2021, _NCM, "export", "AM", 8e3, 2e3),  # 2 t, 0,2% of Brazil: kept by the relative floor
        (2022, _NCM, "export", "AM", 6e5, 1.5e5),  # 150 t, 0,00015%: kept by the absolute floor
        # 30 kg and a shipment of less than half a kilo, recorded with 0 kg: the zero enters the
        # base (and the value in the price) as a measure, not as absence. The base is 30 kg: it goes
        # out.
        (2023, _NCM, "export", "AM", 900.0, 30.0),
        (2023, _NCM, "export", "AM", 100.0, 0.0),
        # With no weight at all there is no FOB price, and the year was never in the series: nothing
        # to name.
        (2024, _NCM, "export", "AM", 700.0, None),
    ]
    con.executemany("insert into serving_comex_annual values (?, ?, ?, ?, ?, ?)", exporta)
    con.executemany(
        "insert into serving_pevs_annual values (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [("3404", y, "289", "AM", "massa", 10.0, 10.0, 2e4, 1) for y in range(2020, 2025)],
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


def test_o_ano_de_exportacao_minuscula_sai_da_serie_e_e_nomeado(armazem_por_uf):
    out = seam_cross.price_spread("castanha", ("AM",))
    assert [p["y"] for p in out["series"]] == [2021, 2022]
    assert out["belowFloor"] == [
        {"y": 2020, "weightKg": 50.0, "share": pytest.approx(50 / (1e6 + 50))},
        {"y": 2023, "weightKg": 30.0, "share": pytest.approx(30 / (1e6 + 30))},
    ]


def test_o_ano_que_fica_mantem_o_preco_que_tinha(armazem_por_uf):
    """O piso tira anos; não mexe no preço dos que ficam. 2021: 8.000 US$ ÷ 2.000 kg."""
    pontos = {p["y"]: p for p in seam_cross.price_spread("castanha", ("AM",))["series"]}
    assert pontos[2021]["fob"] == pytest.approx(4.0)
    assert pontos[2021]["markup"] == pytest.approx(2.0)
    assert pontos[2022]["fob"] == pytest.approx(4.0)  # 600.000 US$ ÷ 150.000 kg


def test_no_brasil_nada_muda(armazem_por_uf):
    """O Brasil é 100% de si mesmo: a prova relativa passa em todo ano por definição."""
    out = seam_cross.price_spread("castanha")
    assert [p["y"] for p in out["series"]] == [2020, 2021, 2022, 2023, 2024]
    assert out["belowFloor"] == []


# ── A regra: materiality_floor_against_whole ───────────────────────────────────────────


def _anos(linhas):
    return [r["y"] for r in linhas]


def test_passar_numa_das_duas_provas_basta():
    linhas = [
        {"y": 1, "kg": 2e5, "br": 1e12},  # only the absolute one
        {"y": 2, "kg": 2e3, "br": 1e6},  # only the relative one (0,2%)
        {"y": 3, "kg": 50.0, "br": 1e6},  # nenhuma
    ]
    fica, sai = measures.materiality_floor_against_whole(
        linhas, "kg", "br", min_share=1e-3, min_abs=1e5
    )
    assert (_anos(fica), _anos(sai)) == ([1, 2], [3])


def test_uma_prova_nao_configurada_nao_existe():
    """``min_abs = 0`` não é uma prova que todo ano passa (``x >= 0`` aprovaria o ano de 0 kg):
    é a ausência dela. Sem prova nenhuma não há piso."""
    linhas = [{"y": 1, "kg": 0.0, "br": 1e6}, {"y": 2, "kg": 5e3, "br": 1e6}]
    fica, sai = measures.materiality_floor_against_whole(linhas, "kg", "br", min_share=1e-3)
    assert (_anos(fica), _anos(sai)) == ([2], [1])
    fica, sai = measures.materiality_floor_against_whole(linhas, "kg", "br", min_abs=1e3)
    assert (_anos(fica), _anos(sai)) == ([2], [1])
    assert measures.materiality_floor_against_whole(linhas, "kg", "br") == (linhas, [])


def test_o_todo_e_o_de_cada_linha_e_nada_volta_quando_todas_falham():
    """Uma UF que só exporta um fio passaria contra a própria história, que é a soma das suas
    linhas; e um recorte em que todo ano é um fio não tem preço a mostrar. O piso do ranking
    devolve todos nesse caso; este, nenhum."""
    linhas = [{"y": y, "kg": 10.0, "br": 1e9} for y in (1, 2, 3)]
    fica, sai = measures.materiality_floor_against_whole(
        linhas, "kg", "br", min_share=1e-3, min_abs=1e5
    )
    assert (fica, _anos(sai)) == ([], [1, 2, 3])


def test_sem_o_todo_so_o_tamanho_prova():
    linhas = [
        {"y": 1, "kg": 5e3, "br": None},
        {"y": 2, "kg": 2e5, "br": 0.0},
        {"y": 3, "kg": None, "br": 1e6},
    ]
    fica, sai = measures.materiality_floor_against_whole(
        linhas, "kg", "br", min_share=1e-3, min_abs=1e5
    )
    assert (_anos(fica), _anos(sai)) == ([2], [1, 3])
