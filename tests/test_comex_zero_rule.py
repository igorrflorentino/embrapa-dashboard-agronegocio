"""The single zero rule of COMEX through the entry points that served COMEX before it (data
contract §3.9): the cross-source reader ``_xyear``, the export coefficient, the Valor agregado,
``/api/monthly`` and the snapshot.

Each test stubs the two readers of the rule (``raising=False``: on a tree without them the stub
is inert) and reads what the entry point serves. On ``main``, which has no rule, each one fails
on that reading — a year it serves as a gap where the rule writes 0, an average that leaves out
the months nothing was traded — and not on an import. The rule's own arithmetic is in
``test_comex_period.py``.
"""

from __future__ import annotations

import pandas as pd
import pytest

pytest.importorskip("flask")
pytest.importorskip("flask_caching")

# ``seam`` is imported here, before any test patches ``seam_base`` or ``seam_cross``: it
# re-exports ``produto_catalog`` and ``_is_mass_basis`` by name, so a first import under
# ``_catalogo_coef``'s stubs would keep the stubs for the rest of the session, and a test file
# run after this one would read them.
import embrapa_dashboard.webapi.seam  # noqa: F401
from embrapa_dashboard.serving import gateway
from embrapa_dashboard.webapi import serializers
from tests.test_webapi_routes import _client
from tests.test_webapi_seam import (
    _SEAS_COLS,
    _base,
    _catalogo_coef,
    _comex,
    _curation,
    _gold_producao,
    _seam,
    _stub_snapshot_readers,
)


def _regra(monkeypatch, periodos, celulas=(), visiveis=()):
    """Stub the two readers of the rule.

    ``periodos`` is ``{code: (first, last)}``; ``celulas`` the cells of hidden codes, each
    ``(agrupamento, hidden code, year, flow, origin)``; ``visiveis`` the visible codes of those
    agrupamentos, each ``(agrupamento, code)``.
    """
    per = pd.DataFrame(
        [{"ncm_code": c, "first_year": a, "last_year": b} for c, (a, b) in periodos.items()],
        columns=["ncm_code", "first_year", "last_year"],
    )
    colunas = ["kind", "agrupamento_id", "ncm_code", "reference_year", "flow", "origin"]
    cel = pd.DataFrame(
        [dict(zip(colunas, ("cell", *c), strict=True)) for c in celulas]
        + [
            dict(zip(colunas, ("visible", ag, c, None, None, None), strict=True))
            for ag, c in visiveis
        ],
        columns=colunas,
    )
    monkeypatch.setattr(gateway, "fetch_comex_code_periods", lambda: per, raising=False)
    monkeypatch.setattr(gateway, "fetch_comex_hidden_cells", lambda: cel, raising=False)


def _fora(*_a, **_k):
    raise RuntimeError("reader down")


# Carvão vegetal: the visible code 44021000, with rows 2007–2012, and the hidden 44029000,
# which operated in PA in 2010 (export).
_CARVAO = {"44021000": (2007, 2012)}
_OCULTO_PA_2010 = [("carvao", "44029000", 2010, "export", "PA")]
_VISIVEL = [("carvao", "44021000")]


def _serie(monkeypatch, por_ano):
    """The cross-source reader returns ``{year: value | None}`` (None: rows whose sum is NULL)."""
    df = pd.DataFrame(
        [{"reference_year": y, "value": v} for y, v in por_ano.items()],
        columns=["reference_year", "value"],
    )
    monkeypatch.setattr(_base().gateway, "fetch_cross_series", lambda *a, **k: df)


# ── _xyear: the cross-source views (market share, mirror, coefficient) ──────────


def test_xyear_writes_zero_in_a_period_year_with_no_row(monkeypatch):
    _regra(monkeypatch, _CARVAO, _OCULTO_PA_2010, _VISIVEL)
    _serie(monkeypatch, {2007: 5.0, 2008: None, 2011: 2.0})
    xyear = _base()._xyear
    # 2009 and 2012: inside the period, no row: 0. 2008: rows whose weight sums to NULL, a gap
    # of the convention and never a zero. 2010: nationally, a hidden code's cell: a gap. 2006
    # and 2013, outside the period: nothing.
    assert xyear("mdic_comex:exp_weight", ("44021000",)) == {
        2007: 5.0,
        2009: 0.0,
        2011: 2.0,
        2012: 0.0,
    }
    # In SP the hidden code never operated: 2010 is a zero there.
    assert xyear("mdic_comex:exp_weight", ("44021000",), ("SP",)) == {
        2007: 5.0,
        2009: 0.0,
        2010: 0.0,
        2011: 2.0,
        2012: 0.0,
    }
    # The hidden cell is an EXPORT one: the import series is not guarded by it.
    assert 2010 in xyear("mdic_comex:imp_value", ("44021000",))
    # COMTRADE has no rule: the same rows, no zero written.
    assert xyear("un_comtrade:world_exp", ("440210",)) == {2007: 5.0, 2011: 2.0}


@pytest.mark.parametrize("caido", ["fetch_comex_code_periods", "fetch_comex_hidden_cells"])
@pytest.mark.parametrize("modo", ["raise", "none"])
def test_xyear_needs_both_readers(monkeypatch, caido, modo):
    """With both readers the zeros are written; with either one down, none is: the series is
    the one from before the rule, never a period without its guard."""
    _regra(monkeypatch, _CARVAO, _OCULTO_PA_2010, _VISIVEL)
    _serie(monkeypatch, {2007: 5.0, 2008: None, 2011: 2.0})
    xyear = _base()._xyear
    assert xyear("mdic_comex:exp_weight", ("44021000",), ("SP",)) == {
        2007: 5.0,
        2009: 0.0,
        2010: 0.0,
        2011: 2.0,
        2012: 0.0,
    }
    monkeypatch.setattr(gateway, caido, _fora if modo == "raise" else lambda: None)
    assert xyear("mdic_comex:exp_weight", ("44021000",), ("SP",)) == {2007: 5.0, 2011: 2.0}


# ── the Cruzamento entre fontes ─────────────────────────────────────────────────


def _cruzamento(monkeypatch, por_ano, sem_valor=()):
    """The Cruzamento's reader returns ``{year: value}`` for the recorte, inside the window it is
    asked for; ``sem_valor`` are the years in which the corrected column values no row of COMEX
    (the snapshot's ``valueGap``)."""
    df = pd.DataFrame(
        [{"reference_year": y, "value": v} for y, v in por_ano.items()],
        columns=["reference_year", "value"],
    )

    def ler(*_a, year_start=None, year_end=None, **_k):
        anos = df["reference_year"]
        return df[(anos >= year_start) & (anos <= year_end)].reset_index(drop=True)

    monkeypatch.setattr(gateway, "fetch_cross_series", ler)
    gap = pd.DataFrame(
        [{"reference_year": y, "rows_with_value": 0, "rows_without_value": 3} for y in sem_valor],
        columns=["reference_year", "rows_with_value", "rows_without_value"],
    )
    monkeypatch.setattr(
        gateway, "fetch_comex_seasonality_columns", lambda: frozenset({"val_real_cpi_usd"})
    )
    monkeypatch.setattr(gateway, "fetch_comex_value_gap_by_month", lambda **k: gap)


def test_cross_series_writes_the_recorte_year_with_no_row_and_keeps_the_guarded_one_a_gap(
    monkeypatch,
):
    """The Cruzamento reads the whole banco, so the period is every code's (2007–2012 here).
    In PA, 2008, 2009 and 2012 have no row: 0. 2010 has none either, but the hidden code
    exported from PA that year: a gap. Before 2007 and after 2012, nothing."""
    _regra(monkeypatch, _CARVAO, _OCULTO_PA_2010, _VISIVEL)
    _cruzamento(monkeypatch, {2007: 5e6, 2011: 2e6})
    seam = _seam()
    pts, _, _ = seam._cross_points("mdic_comex", "exp_weight", 2005, 2013, "mil t", ("PA",))
    assert pts == [
        {"y": 2007, "v": 5.0},
        {"y": 2008, "v": 0.0},
        {"y": 2009, "v": 0.0},
        {"y": 2011, "v": 2.0},
        {"y": 2012, "v": 0.0},
    ]
    # The hidden cell is an export one: the import value of PA is 0 in 2010.
    pts, _, _ = seam._cross_points(
        "mdic_comex", "imp_value", 2010, 2010, "US$ bi", ("PA",), "val_real_cpi_usd"
    )
    assert pts == [{"y": 2010, "v": 0.0}]
    # Without the rule (a reader down), the series from before it: no zero.
    monkeypatch.setattr(gateway, "fetch_comex_hidden_cells", _fora)
    pts, _, _ = seam._cross_points("mdic_comex", "exp_weight", 2005, 2013, "mil t", ("PA",))
    assert pts == [{"y": 2007, "v": 5.0}, {"y": 2011, "v": 2.0}]


def test_cross_series_leaves_a_year_the_corrected_column_cannot_value_a_gap(monkeypatch):
    """In 2012 the corrected column values no row of COMEX (a new year whose only months wait
    for their CPI-U): the country's point is a gap there, so the recorte's money series writes
    no 0 beside it. Its weight has no convention: 0 kg is 0."""
    _regra(monkeypatch, _CARVAO, _OCULTO_PA_2010, _VISIVEL)
    _cruzamento(monkeypatch, {2007: 5e9, 2011: 2e9}, sem_valor=(2012,))
    seam = _seam()
    pts, _, _ = seam._cross_points(
        "mdic_comex", "exp_value", 2007, 2012, "US$ bi", ("SP",), "val_real_cpi_usd"
    )
    assert [p["y"] for p in pts] == [2007, 2008, 2009, 2010, 2011]
    assert [p["v"] for p in pts] == [5.0, 0.0, 0.0, 0.0, 2.0]
    pts, _, _ = seam._cross_points("mdic_comex", "exp_weight", 2012, 2012, "mil t", ("SP",))
    assert pts == [{"y": 2012, "v": 0.0}]


def test_cross_money_series_gets_no_zero_when_the_years_without_value_cannot_be_read(
    monkeypatch,
):
    """The years a corrected column values no row are the snapshot's ``valueGap`` read. When it
    fails they are unknown, and a 0 of money could be one the convention cannot give: the money
    series gets no zero, as when a reader of the rule fails. The weight series keeps the rule:
    0 kg needs no convention."""
    _regra(monkeypatch, _CARVAO, _OCULTO_PA_2010, _VISIVEL)
    _cruzamento(monkeypatch, {2007: 5e9, 2011: 2e9})
    monkeypatch.setattr(gateway, "fetch_comex_value_gap_by_month", _fora)
    seam = _seam()
    pts, _, _ = seam._cross_points(
        "mdic_comex", "exp_value", 2007, 2012, "US$ bi", ("SP",), "val_real_cpi_usd"
    )
    assert pts == [{"y": 2007, "v": 5.0}, {"y": 2011, "v": 2.0}]
    pts, _, _ = seam._cross_points("mdic_comex", "exp_weight", 2007, 2012, "mil t", ("SP",))
    assert [p["y"] for p in pts] == [2007, 2008, 2009, 2010, 2011, 2012]


def test_the_zero_years_read_nothing_without_the_rule(monkeypatch):
    """Without the rule (COMTRADE, or a reader down: conftest leaves both down) the caller that
    asks which years were written reads NO series: the rule is loaded first."""
    lidas = []

    def fake(*a, **k):
        lidas.append(a)
        return pd.DataFrame(columns=["reference_year", "value"])

    monkeypatch.setattr(_base().gateway, "fetch_cross_series", fake)
    vazio = _base().XYear({}, frozenset(), False, frozenset())
    assert _base()._xyear_rule("mdic_comex:exp_weight", ("44021000",)) == vazio
    assert _base()._xyear_rule("un_comtrade:world_exp", ("440210",)) == vazio
    assert lidas == []


# ── the export coefficient ──────────────────────────────────────────────────────


def _carvao_coef(monkeypatch, exportacoes):
    """One agrupamento ``x``: PEVS 3433 (extração), 10 mil t a year in PA and in CE over
    2007–2011, and the COMEX code 44021000, with the given exports ``{uf: {year: kg}}``."""
    _catalogo_coef(monkeypatch, pevs=["3433"], pam=[], comex=["44021000"])
    producao = {y: 10.0 for y in range(2007, 2012)}
    _gold_producao(monkeypatch, {("3433", "289"): {"PA": producao, "CE": dict(producao)}})
    _comex(monkeypatch, exportacoes)


def test_export_coefficient_brasil_writes_the_year_no_one_exported(monkeypatch):
    """Nationally, a year of the agrupamento's period with no export row anywhere is a measured
    0% over a published production, named in ``no_operation_years`` as a recorte names it."""
    _regra(monkeypatch, {"44021000": (2007, 2026)})
    _carvao_coef(
        monkeypatch,
        {"PA": {2007: 2e6, 2008: 1e6, 2010: 1e6, 2011: 1e6}, "CE": {2007: 1e6, 2011: 1e6}},
    )
    out = _seam().export_coefficient("x")
    pontos = {d["y"]: d["v"] for d in out["timeseries"]}
    assert sorted(pontos) == [2007, 2008, 2009, 2010, 2011]
    assert pontos[2009] == 0.0
    assert out["no_operation_years"] == [2009]
    assert out["exports_without_production_years"] == []


def test_export_coefficient_recorte_keeps_the_guarded_year_a_gap(monkeypatch):
    """In a UF recorte, a year with no export row is a measured 0% — unless a hidden code of the
    agrupamento operated in that UF that year: the marts lost an operation the source
    registered, and the year is a gap (decided 2026-12-07; the guard)."""
    _regra(
        monkeypatch,
        {"44021000": (2007, 2026)},
        [("carvao", "44029000", 2008, "export", "CE")],
        [("carvao", "44021000")],
    )
    _carvao_coef(
        monkeypatch,
        {"PA": {y: 1e6 for y in range(2007, 2012)}, "CE": {2007: 1e6, 2009: 1e6, 2011: 1e6}},
    )
    out = _seam().export_coefficient("x", ("CE",))
    pontos = {d["y"]: d["v"] for d in out["timeseries"]}
    assert pontos[2008] is None  # guarded: the hidden code exported from CE that year
    assert pontos[2010] == 0.0  # no operation at all: a measured zero
    assert out["no_operation_years"] == [2010]
    # The gap is named, apart from the zeros. The country exported a visible code in 2008 (PA),
    # so the country has no such year.
    assert out["hidden_code_years"] == [2008]
    assert out["country_hidden_code_years"] == []
    assert out["incomplete_years"] == []


def test_export_coefficient_names_the_years_the_country_exported_only_under_a_hidden_code(
    monkeypatch,
):
    """Carvão vegetal's case: 2008–2010 every export of the agrupamento went under the hidden
    code, so the country's series skips them (the line breaks), and every scope names them. A
    guarded year past the series' last year of production is not named: the chart does not
    reach it."""
    _regra(
        monkeypatch,
        {"44021000": (2007, 2013)},
        [("carvao", "44029000", y, "export", "PA") for y in (2008, 2009, 2010, 2013)],
        [("carvao", "44021000")],
    )
    _carvao_coef(monkeypatch, {"PA": {2007: 1e6, 2011: 1e6}, "CE": {2011: 1e6}})
    brasil = _seam().export_coefficient("x")
    assert [d["y"] for d in brasil["timeseries"]] == [2007, 2011]
    assert brasil["hidden_code_years"] == [2008, 2009, 2010]
    assert brasil["country_hidden_code_years"] == [2008, 2009, 2010]
    assert brasil["no_operation_years"] == []
    # CE: its own 2007 is a measured zero (no row, no hidden cell there); the country's guarded
    # years are named apart, and CE has none of its own.
    ce = _seam().export_coefficient("x", ("CE",))
    pontos = {d["y"]: d["v"] for d in ce["timeseries"]}
    assert sorted(pontos) == [2007, 2011]
    assert pontos[2007] == 0.0
    assert pontos[2011] == pytest.approx(10.0)  # 1 mil t over 10 mil t
    assert ce["no_operation_years"] == [2007]
    assert ce["hidden_code_years"] == []
    assert ce["country_hidden_code_years"] == [2008, 2009, 2010]


def test_the_serializer_carries_the_guarded_years_and_defaults_them_empty():
    """``hiddenCodeYears`` and ``countryHiddenCodeYears`` pass through, and a payload without
    them (the rule off, or a server before it) reads as nothing to name."""
    cheio = serializers.serialize_export_coef(
        {"hidden_code_years": [2018, 2019], "country_hidden_code_years": [2008]}
    )
    assert cheio["hiddenCodeYears"] == [2018, 2019]
    assert cheio["countryHiddenCodeYears"] == [2008]
    vazio = serializers.serialize_export_coef({})
    assert vazio["hiddenCodeYears"] == []
    assert vazio["countryHiddenCodeYears"] == []


# ── the Valor agregado ──────────────────────────────────────────────────────────


def test_value_added_draws_the_year_with_no_export_and_reads_the_indicators_where_there_was_one(
    monkeypatch,
):
    seam = _seam()
    base = _base()
    monkeypatch.setattr(
        _curation(),
        "_current_code_levels",
        lambda: {
            ("mdic_comex", "A"): "commodity_pura",
            ("mdic_comex", "C"): "manufaturado_industrial",
        },
    )
    precos = {
        ("A",): {
            2019: base.PricedYear(1.0, 1e9, 1e9, 1e9, 1e9),
            2021: base.PricedYear(1.0, 1e9, 1e9, 1e9, 1e9),
        },
        ("C",): {
            2019: base.PricedYear(4.0, 4e9, 4e9, 1e9, 1e9),
            2021: base.PricedYear(5.0, 5e9, 5e9, 1e9, 1e9),
        },
    }
    monkeypatch.setattr(base, "_export_price_by_year", lambda codes, uf_codes=(): precos[codes])
    _regra(monkeypatch, {"A": (2019, 2022), "C": (2019, 2021)})
    out = seam.value_added()
    # The axis is the period: 2020 and 2022 had no export of any level, and are points at 0.
    assert [pt["y"] for pt in out["series"]] == [2019, 2020, 2021, 2022]
    for zero in (out["series"][1], out["series"][3]):
        assert zero["levels"] == {}
        assert zero["totalV"] == 0
        assert zero["totalW"] == 0.0  # nothing shipped weighs a measured 0 kg
    # The indicators read the last year WITH exports (2021), never the zero after it: nothing
    # exported has no predominant level and no premium.
    assert out["premium"] == 5.0
    assert out["predominant"] is not None


# ── the Sazonalidade (/api/monthly) ─────────────────────────────────────────────


def _sazonalidade(monkeypatch, *, publicados=2):
    """COMEX months of the basket 0801, 2019–2022: 2019 Jan and Feb, 2021 Jan, 2022 Jan; 2020
    has no row at all. The source has published ``publicados`` months of 2022."""
    linhas = [
        (2019, 1, 12e6, 3e6),
        (2019, 2, 6e6, 1e6),
        (2021, 1, 4e6, 1e6),
        (2022, 1, 8e6, 2e6),
    ]
    rows = pd.DataFrame(
        [
            {"reference_year": y, "reference_month": m, "total_value": v, "total_weight_kg": w}
            for y, m, v, w in linhas
        ]
    )
    monkeypatch.setattr(gateway, "fetch_comex_seasonality_columns", lambda: _SEAS_COLS)
    monkeypatch.setattr(gateway, "fetch_comex_seasonality", lambda **_k: rows)
    meses = pd.DataFrame(
        [{"reference_year": y, "n_months": 12} for y in (2019, 2020, 2021)]
        + [{"reference_year": 2022, "n_months": publicados}]
    )
    monkeypatch.setattr(gateway, "fetch_comex_months_per_year", lambda: meses)
    return _client(monkeypatch)


_MENSAL = "/api/monthly?banco=mdic_comex&codes=0801&y0=2019&y1=2022&currency=USD&correction=Nominal"


def test_monthly_counts_the_months_with_no_operation_and_leaves_the_unpublished_ones_empty(
    monkeypatch,
):
    client = _sazonalidade(monkeypatch)
    _regra(monkeypatch, {"0801": (2019, 2026)})
    out = client.get(_MENSAL).get_json()
    # 2020, a year of the period with no row, is a row of zeros.
    assert out["years"] == [2019, 2020, 2021, 2022]
    assert out["matrix"]["2019"] == [12.0, 6.0] + [0.0] * 10
    assert out["matrix"]["2020"] == [0.0] * 12
    # 2022: two months published, the other ten not yet — empty, not 0.
    assert out["matrix"]["2022"] == [8.0, 0.0] + [None] * 10
    assert out["weightMatrix"]["2022"] == [2.0, 0.0] + [None] * 10
    # A month with no operation enters the average as 0: January over the four years, March
    # over the three in which it was published.
    assert out["monthlyAvg"][0] == pytest.approx((12 + 0 + 4 + 8) / 4)
    assert out["monthlyAvg"][1] == pytest.approx((6 + 0 + 0 + 0) / 4)
    assert out["monthlyAvg"][2] == 0.0
    assert out["weightMonthlyAvg"][0] == pytest.approx((3 + 0 + 1 + 2) / 4)
    assert out["zeroRule"] is True


@pytest.mark.parametrize(
    ("fluxo", "anos"), [("", [2019, 2021, 2022]), ("&flow=export", [2019, 2020, 2021, 2022])]
)
def test_monthly_keeps_a_guarded_year_out(monkeypatch, fluxo, anos):
    """A hidden code of the basket's agrupamento imported in 2020: with both flows summed,
    2020 is no zero year — the guard is per YEAR here, the hidden cells being annual. With
    the export flow alone, that import cell guards nothing. The other years keep the rule: a
    month with no operation enters the average as 0."""
    client = _sazonalidade(monkeypatch)
    _regra(
        monkeypatch,
        {"0801": (2019, 2026)},
        [("caju", "0802", 2020, "import", "SP")],
        [("caju", "0801")],
    )
    out = client.get(_MENSAL + fluxo).get_json()
    assert out["years"] == anos
    janeiro = {2019: 12.0, 2020: 0.0, 2021: 4.0, 2022: 8.0}
    fevereiro = {2019: 6.0, 2020: 0.0, 2021: 0.0, 2022: 0.0}
    assert out["monthlyAvg"][0] == pytest.approx(sum(janeiro[y] for y in anos) / len(anos))
    assert out["monthlyAvg"][1] == pytest.approx(sum(fevereiro[y] for y in anos) / len(anos))


@pytest.mark.parametrize("modo", ["raise", "empty"])
def test_monthly_without_the_published_months_is_the_one_before_the_rule(monkeypatch, modo):
    """Without the months the source has published, the latest year cannot tell a month not yet
    published from one with no operation: the rule steps aside, and the payload is the one from
    before it — 2020 out, and a month with no row drawn 0 and left out of the average."""
    client = _sazonalidade(monkeypatch)
    _regra(monkeypatch, {"0801": (2019, 2026)})
    vazio = pd.DataFrame(columns=["reference_year", "n_months"])
    monkeypatch.setattr(
        gateway, "fetch_comex_months_per_year", _fora if modo == "raise" else lambda: vazio
    )
    out = client.get(_MENSAL).get_json()
    assert "zeroRule" not in out
    assert out["years"] == [2019, 2021, 2022]
    assert out["matrix"]["2022"] == [8.0] + [0.0] * 11
    assert out["monthlyAvg"][1] == pytest.approx(6.0)


_MENSAL_EURO = (
    "/api/monthly?banco=mdic_comex&codes=0801&y0=1997&y1=1999&currency=EUR&correction=Nominal"
)


def _sazonalidade_euro(monkeypatch):
    """COMEX months of the basket 0801 in € (``val_yearfx_eur``), 1997–1999: a January row in
    1997, which the euro, created in 1999, cannot value; no row in 1998; a January row in 1999.
    The column values no month of COMEX in 1997 or 1998 (the snapshot's ``valueGap`` read)."""
    linhas = [(1997, None, 1e6), (1999, 5e6, 2e6)]
    rows = pd.DataFrame(
        [
            {"reference_year": y, "reference_month": 1, "total_value": v, "total_weight_kg": w}
            for y, v, w in linhas
        ]
    )
    monkeypatch.setattr(
        gateway, "fetch_comex_seasonality_columns", lambda: _SEAS_COLS | {"val_yearfx_eur"}
    )
    monkeypatch.setattr(gateway, "fetch_comex_seasonality", lambda **_k: rows)
    meses = pd.DataFrame([{"reference_year": y, "n_months": 12} for y in (1997, 1998, 1999)])
    monkeypatch.setattr(gateway, "fetch_comex_months_per_year", lambda: meses)
    lacuna = pd.DataFrame(
        [(1997, 0, 9), (1998, 0, 8), (1999, 9, 0)],
        columns=["reference_year", "rows_with_value", "rows_without_value"],
    )
    monkeypatch.setattr(gateway, "fetch_comex_value_gap_by_month", lambda **_k: lacuna)
    return _client(monkeypatch)


def test_monthly_a_year_the_convention_cannot_value_is_a_value_gap_in_every_month(monkeypatch):
    """In € the convention values no month of COMEX before 1999. 1998, a year of the period with
    no row, is a value gap; so is every month of 1997: the January row the euro cannot value,
    and the eleven months without a row, where a 0 would be a value the convention cannot give
    and would enter the average. The weight needs no convention: 0 kg is 0, and enters.

    When the years the column cannot value cannot be read, they are unknown, and the payload is
    the one from before the rule, as when a reader of the rule fails."""
    client = _sazonalidade_euro(monkeypatch)
    _regra(monkeypatch, {"0801": (1997, 2026)})
    out = client.get(_MENSAL_EURO).get_json()
    assert out["zeroRule"] is True
    assert out["years"] == [1997, 1998, 1999]
    assert out["matrix"]["1997"] == [None] * 12
    assert out["matrix"]["1998"] == [None] * 12
    assert out["matrix"]["1999"] == [5.0] + [0.0] * 11
    assert out["weightMatrix"]["1997"] == [1.0] + [0.0] * 11
    assert out["weightMatrix"]["1998"] == [0.0] * 12
    # The value averages over 1999 alone, the weight over the three years.
    assert out["monthlyAvg"][0] == pytest.approx(5.0)
    assert out["monthlyAvg"][1] == 0.0
    assert out["weightMonthlyAvg"][0] == pytest.approx((1 + 0 + 2) / 3)
    assert out["valueGap"]["years"] == [1997, 1998]
    assert out["valueGap"]["partial"] == []

    monkeypatch.setattr(gateway, "fetch_comex_value_gap_by_month", _fora)
    out = client.get(_MENSAL_EURO).get_json()
    assert "zeroRule" not in out
    assert out["years"] == [1997, 1999]


# ── the snapshot: both halves of the rule, or neither ───────────────────────────


@pytest.mark.parametrize("caido", ["fetch_comex_code_periods", "fetch_comex_hidden_cells"])
@pytest.mark.parametrize("modo", ["raise", "none"])
def test_the_snapshot_serves_both_halves_of_the_rule_or_neither(monkeypatch, caido, modo):
    """The client zeroes nothing without BOTH fields (``comexRule``), and the server sends both
    or neither: a period without its guard would write the zeros the guard exists to stop."""
    seam = _seam()
    _stub_snapshot_readers(seam, monkeypatch, uf_yearly=pd.DataFrame(), source="mdic_comex")
    _regra(monkeypatch, _CARVAO, _OCULTO_PA_2010, _VISIVEL)

    def snap():
        return serializers.serialize_snapshot(seam.snapshot("mdic_comex", {}))

    com = snap()
    assert com["codePeriods"] == {"44021000": [2007, 2012]}
    assert com["hiddenCells"] == {
        "carvao": {
            "codes": ["44021000"],
            "hidden": ["44029000"],
            "export": [[2010, "PA"]],
            "import": [],
        }
    }
    monkeypatch.setattr(gateway, caido, _fora if modo == "raise" else lambda: None)
    sem = snap()
    assert "codePeriods" not in sem and "hiddenCells" not in sem
