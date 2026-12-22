"""THE SWEEP that stops a fourth instance of "empty list = no filter".

``seam_base._codes(agrupamento_id, source)`` returns ``()`` when the agrupamento has no
side in that source — and ``()`` means **"no filter"** to the gateway readers. Each of the
two behaviours is reasonable on its own, and the composition is a trap: a view that does
not guard the result publishes the **whole banco** as if it were the chosen produto.

Three instances in one day (2026-09-07):

* ``export_coefficient`` — the denominator read only PEVS while the numerator covered both
  origins; once PAM was summed in, an agrupamento with no PEVS side would have read all of PEVS.
* ``price_spread`` — **the defect reached production**: the FOB side was guarded and the
  farm-gate side was not, and soja and milho showed the SAME farm-gate price (US$ 0,019/kg in
  2020), which was the implied price of all of PEVS. A fabricated markup of 25,24× on soja.
* ``market_nature`` and ``trade_mirror`` already guarded — and comparing against them is what
  showed what the other two were missing.

No TEXTUAL sweep catches this: the defect is the ABSENCE of an ``if``, and a reader called
with empty codes is identical, in the code, to one called with no scope (which is
legitimate — it is the full basket). So this sweep is BEHAVIOURAL: it gives each entry point
an agrupamento with no code at all and requires it to refuse, rather than serve the total.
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
    """An agrupamento with codes in SOME sources and not in others — the dangerous case."""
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
    """Every gateway reader blows up if called with an EMPTY code list.

    This is the sweep's external anchor: instead of checking the shape of the response (which
    a bug can get right by chance), it observes what the view DOES — and "queried the banco
    with no filter" is exactly the defect, whatever is returned afterwards.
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
    """Each reader refuses on its own, without depending on its caller's guard.

    Defence in depth on purpose: the three real instances were missing VIEW guards, and a
    reader that protects itself makes the next omission harmless.
    """
    assert not chamar(), f"{nome} devolveu dado para uma lista de códigos vazia"


@pytest.mark.parametrize(("nome", "chamar"), ENTRADAS, ids=[e[0] for e in ENTRADAS])
def test_entrada_recusa_em_vez_de_ler_o_banco_inteiro(
    nome, chamar, catalogo_sem_codigos, gateway_que_recusa_escopo_vazio
):
    """No banco may be queried with an EMPTY code list.

    The assertion is about what the view DOES, not what it returns: the gateway barrier
    blows up at the moment of the unfiltered query. A view may legitimately return data
    here (the agrupamento HAS codes in some sources) — what it may not do is fill in the
    missing part with the banco's total.
    """
    saida = chamar()
    assert isinstance(saida, dict), f"{nome} não devolveu um payload"


def test_a_varredura_cobre_toda_entrada_publica():
    """The list must not lag behind the code.

    Enumerates the public functions of the two modules that take ``agrupamento_id`` and
    requires each one to be in ENTRADAS. A new entry point without a guard is exactly how
    the first three instances got in.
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
