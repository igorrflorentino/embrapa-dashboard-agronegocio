"""A VARREDURA que impede a quarta instância de "lista vazia = sem filtro".

``seam_base._codes(agrupamento_id, source)`` devolve ``()`` quando o agrupamento não tem
lado naquela fonte — e ``()`` significa **"sem filtro"** para os leitores do gateway. As
duas leituras são individualmente razoáveis e a composição é uma armadilha: uma view
que não guarda o resultado publica o **banco inteiro** como se fosse o produto escolhido.

Três instâncias em um dia (2026-09-07):

* ``export_coefficient`` — o denominador lia só a PEVS enquanto o numerador cobria as
  duas origens; ao somar a PAM, um agrupamento sem lado PEVS teria lido a PEVS inteira.
* ``price_spread`` — **o defeito chegou à produção**: o lado FOB era guardado e o da
  porteira não, e soja e milho exibiam o MESMO "preço de porteira" (US$ 0,019/kg em
  2020), que era o preço implícito de toda a PEVS. Markup fabricado de 25,24× na soja.
* ``market_nature`` e ``trade_mirror`` já guardavam — e foi comparar com eles que
  mostrou o que faltava nas outras duas.

Nenhuma varredura TEXTUAL pega isto: o defeito é a AUSÊNCIA de um ``if``, e um leitor
chamado com códigos vazios é idêntico, no código, a um chamado sem escopo (que é
legítimo — é a cesta completa). Então esta varredura é COMPORTAMENTAL: dá a cada entrada
um agrupamento sem código nenhum e exige que ela recuse, em vez de servir o total.
"""

from __future__ import annotations

import pandas as pd
import pytest

from embrapa_dashboard.config import Settings
from embrapa_dashboard.webapi import seam_attribute_engineering, seam_base, seam_cross

# Every public entry that receives an agrupamento and queries a banco by codes.
# A NEW entry that is not here is the hole through which the fourth instance gets in —
# `test_a_varredura_cobre_toda_entrada_publica` fails when someone adds one.
ENTRADAS = [
    ("export_coefficient", lambda: seam_cross.export_coefficient("assimetrico")),
    ("price_spread", lambda: seam_cross.price_spread("assimetrico")),
    ("market_share", lambda: seam_cross.market_share("assimetrico")),
    ("trade_mirror", lambda: seam_cross.trade_mirror("assimetrico")),
    ("market_nature", lambda: seam_attribute_engineering.market_nature("assimetrico")),
    ("value_added", lambda: seam_attribute_engineering.value_added("assimetrico")),
]

_MODULOS = (seam_cross, seam_attribute_engineering)


# The ASYMMETRIC agrupamento is the right probe, and I found that out by getting it wrong first: a
# probe "with no code in any source" is stopped by the FIRST guard of any view
# (all of them check at least one source), so it passed even with the defect injected.
#
# The three real defects were all asymmetric — the agrupamento HAS a code in one source and none in
# another, the view guards the one that has it and reads the one that does not with no filter. Soja
# is the live case: NCM yes, PAM yes, PEVS no — and the preço de porteira read the whole PEVS.
_ASSIMETRICO = {
    "assimetrico": {
        "name": "Assimétrico",
        "family": "massa",
        "pevs": [],  # ABSENT on purpose: this is where the unfiltered read gets in
        "pam": ["40124"],
        "ppm": [],
        "comex": ["12010010"],
        "comtrade": ["120100"],
        # The table of each code, as ``seam_base.produto_catalog`` builds it from the bridge.
        seam_base._TABELAS: {
            "pam": {"40124": ["5457"]},
            "comex": {"12010010": ["ncm"]},
            "comtrade": {"120100": ["hs"]},
        },
    }
}


@pytest.fixture
def catalogo_sem_codigos(monkeypatch):
    """Um agrupamento com código em UMAS fontes e não em outras — o caso perigoso."""
    vazio = _ASSIMETRICO
    for mod in _MODULOS:
        monkeypatch.setattr(mod.seam_base, "produto_catalog", lambda: vazio, raising=False)
    monkeypatch.setattr(seam_base, "produto_catalog", lambda: vazio)
    # The basis is mass: without this, export_coefficient/price_spread would refuse on the
    # FAMILY and the test would pass without ever exercising the code guard.
    monkeypatch.setattr(seam_cross, "_is_mass_basis", lambda cid: True)
    # seam_cross reads the settings (the family index), and CI has no .env: the default
    # settings, without reading a file.
    monkeypatch.setattr(
        seam_cross, "get_settings", lambda: Settings(_env_file=None, gcp_project_id="p")
    )
    return vazio


@pytest.fixture
def gateway_que_recusa_escopo_vazio(monkeypatch):
    """Todo leitor do gateway estoura se for chamado com uma lista de códigos VAZIA.

    Esta é a âncora externa da varredura: em vez de conferir o formato da resposta (que
    um bug pode acertar por acaso), ela observa o que a view FAZ — e "consultou o banco
    sem filtro" é exatamente o defeito, independentemente do que seja devolvido depois.
    """
    chamadas: list[str] = []

    def barreira(nome):
        def _f(*args, **kwargs):
            escopo = kwargs.get("codes", kwargs.get("product_codes", kwargs.get("ncm_codes")))
            if escopo is not None and len(tuple(escopo)) == 0:
                pytest.fail(f"{nome} consultado com códigos VAZIOS — leria o banco inteiro")
            chamadas.append(nome)
            return None

        return _f

    for mod in _MODULOS:
        gw = mod.gateway
        for nome in dir(gw):
            if nome.startswith("fetch_"):
                monkeypatch.setattr(gw, nome, barreira(nome), raising=False)

    # _xyear receives the codes directly, without going through a named fetch_.
    def xyear(metric, codes, uf_codes=()):
        if len(tuple(codes)) == 0:
            pytest.fail(f"_xyear({metric!r}) chamado com códigos VAZIOS")
        return {}

    for mod in _MODULOS:
        monkeypatch.setattr(mod.seam_base, "_xyear", xyear, raising=False)

    # The export coefficient reads the country's series and the recorte's in a single call,
    # which also brings the years the zero rule wrote: the same barrier, in that call's shape.
    def xyear_census(metric, codes, uf_codes=(), *, rule=None):
        if len(tuple(codes)) == 0:
            pytest.fail(f"_xyear_census({metric!r}) chamado com códigos VAZIOS")
        return seam_base.XYear({}, frozenset(), False)

    monkeypatch.setattr(seam_base, "_xyear_census", xyear_census)

    # The halves of the export price (v1.108.13) too: a query of their own, outside the
    # gateway's fetch_. Empty here is legitimate only for `exp_price` (the whole banco), which
    # takes no agrupamento and so is not in ENTRADAS.
    def metades(codes, uf_codes, year_start, year_end):
        if len(tuple(codes)) == 0:
            pytest.fail("_export_price_halves chamado com códigos VAZIOS")
        chamadas.append("_export_price_halves")
        return pd.DataFrame(columns=["reference_year", "total_value", "priced_value", "priced_qty"])

    monkeypatch.setattr(seam_base, "_export_price_halves", metades)
    return chamadas


# The INTERNAL readers that receive a list of codes and query a banco. The
# sweep of entries above only reaches those that the first stage of the flow calls — with the
# gateway returning empty, the intersection of years closes and the following stages do not run.
# Filling the barrier with a DataFrame that satisfied every reader would create a
# shadow schema that rots; covering each reader DIRECTLY is robust and complete.
LEITORES = [
    # The export coefficient's only production reader since v1.108.41: one read per
    # (code, table), so an empty side must read nothing at all.
    (
        "_componentes",
        lambda: seam_cross._componentes({"pevs": ("ibge_pevs", ()), "pam": ("ibge_pam", ())}),
    ),
    ("_gate_price_by_year", lambda: seam_cross._gate_price_by_year((), ())),
    ("_fob_price_by_year", lambda: seam_cross._fob_price_by_year(())),
]


@pytest.mark.parametrize(("nome", "chamar"), LEITORES, ids=[e[0] for e in LEITORES])
def test_leitor_interno_nao_consulta_com_lista_vazia(nome, chamar, gateway_que_recusa_escopo_vazio):
    """Cada leitor recusa sozinho, sem depender da guarda de quem o chama.

    Defesa em profundidade de propósito: as três instâncias reais foram guardas de VIEW
    que faltavam, e um leitor que se protege torna a próxima omissão inofensiva.
    """
    assert not chamar(), f"{nome} devolveu dado para uma lista de códigos vazia"


@pytest.mark.parametrize(("nome", "chamar"), ENTRADAS, ids=[e[0] for e in ENTRADAS])
def test_entrada_recusa_em_vez_de_ler_o_banco_inteiro(
    nome, chamar, catalogo_sem_codigos, gateway_que_recusa_escopo_vazio
):
    """Nenhum banco pode ser consultado com a lista de códigos VAZIA.

    A asserção é sobre o que a view FAZ, não sobre o que devolve: a barreira do gateway
    estoura na hora da consulta sem filtro. Uma view pode legitimamente devolver dados
    aqui (o agrupamento TEM código em algumas fontes) — o que ela não pode é completar a
    parte que falta com o total do banco.
    """
    saida = chamar()
    assert isinstance(saida, dict), f"{nome} não devolveu um payload"


def test_a_varredura_cobre_toda_entrada_publica():
    """A lista não pode ficar para trás do código.

    Enumera as funções públicas dos dois módulos que recebem ``agrupamento_id`` e exige
    que cada uma esteja em ENTRADAS. Uma entrada nova sem guarda é exatamente por onde
    as três primeiras instâncias entraram.
    """
    import inspect

    cobertas = {nome for nome, _ in ENTRADAS}
    faltando = []
    for mod in _MODULOS:
        for nome, fn in vars(mod).items():
            if nome.startswith("_") or not inspect.isfunction(fn):
                continue
            if fn.__module__ != mod.__name__:
                continue  # re-exported from another module; tested there
            params = inspect.signature(fn).parameters
            if "agrupamento_id" in params and nome not in cobertas:
                faltando.append(f"{mod.__name__.rsplit('.', 1)[-1]}.{nome}")
    assert not faltando, (
        "entradas que recebem agrupamento_id e não estão na varredura — cada uma pode "
        f"ler o banco inteiro quando o agrupamento não tem códigos: {sorted(faltando)}"
    )
