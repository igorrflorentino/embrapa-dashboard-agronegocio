"""Cross-source analytics for the seam layer (M3 builders).

The comparable cross-metric series + the four crosswalk-joined analytical
perspectives (market share, export coefficient, price spread, trade mirror). They
map the SAME commodity across PEVS / NCM / HS6 via gold_produto_agrupamento, then
compose existing ``serving.gateway`` readers filtered to that commodity's codes —
composition, with no BFF SQL of their own beyond the crosswalk read and the export price
halves (both in ``seam_base``).

Imports only ``seam_base`` (the shared commodity toolkit) + the gateway, never
``seam`` itself, so the import graph stays acyclic. ``seam`` re-exports the public
builders so ``seam.market_share`` etc. keep working unchanged.
"""

from __future__ import annotations

from typing import NamedTuple

from embrapa_dashboard.config import get_settings
from embrapa_dashboard.serving import gateway
from embrapa_dashboard.serving import sql as sqlbuild
from embrapa_dashboard.serving.cache import cache

from . import comex_period, measures, price_base, seam_base
from .registries import Banco, banco_by_id
from .seam_base import _LIVE_SOURCES

CROSS_DISPLAY_UNIT = {
    # PEVS: one half of the survey each — extraction (prod_*, t289) and silviculture
    # (silv_*, t291). The half is the metric's `tabela` in registries._PEVS_METRICS.
    "ibge_pevs:prod_value": "R$ bi",
    "ibge_pevs:prod_mass": "mil t",
    "ibge_pevs:prod_volume": "mi m³",
    "ibge_pevs:silv_value": "R$ bi",
    "ibge_pevs:silv_mass": "mil t",
    "ibge_pevs:silv_volume": "mi m³",
    "mdic_comex:exp_value": "US$ bi",
    "mdic_comex:imp_value": "US$ bi",
    "mdic_comex:exp_weight": "mil t",
    "mdic_comex:exp_price": "US$/kg",
    "un_comtrade:exp_value": "US$ bi",
    "un_comtrade:imp_value": "US$ bi",
    "un_comtrade:world_exp": "US$ bi",
}


def _metric_meta(banco: Banco, metric_id: str) -> dict | None:
    return next((m for m in banco.metrics if m["id"] == metric_id), None)


def cross_metric_refs() -> list[dict]:
    """Every (banco, metric) the picker can offer (live bancos with a real series)."""
    refs = []
    for bid in ("ibge_pevs", "mdic_comex", "un_comtrade"):
        b = banco_by_id(bid)
        for m in b.metrics:
            if f"{bid}:{m['id']}" in CROSS_DISPLAY_UNIT:
                refs.append(
                    {
                        "banco": bid,
                        "banco_short": b.short,
                        "metric": m["id"],
                        "label": m["label"],
                        "family": m["family"],
                    }
                )
    return refs


# The column each money series of the Cruzamento is read in. The Cruzamento compares YEARS, and
# a value in the money of each year compares two currencies: decided on 2026-12-05 ("corrigir
# sempre"), every money series is corrected by the index of the economy whose currency it is in
# (v1.108.44). The PEVS value in R$ by the IPCA, as since v1.106.0; the trade value and the
# export price in US$ by the US CPI-U — never by a Brazilian index printed in dollars
# (`val_real_ipca_usd` measures Brazilian purchasing power, converted at the latest rate). The
# quantities have no currency. Market share, the trade mirror and the export coefficient keep
# the declared US$: they compare within one year (`seam_base._xyear`).
_CROSS_CORRECTED_COLUMN = {
    "ibge_pevs": "val_real_ipca_brl",
    "mdic_comex": "val_real_cpi_usd",
    "un_comtrade": "val_real_cpi_usd",
}


def _cross_value_column(banco_id: str, metric_id: str) -> str | None:
    """The column a cross series' VALUE is read from, or None for a quantity.

    ``priceBase`` alone cannot say it: it is null both for a nominal series and for a
    corrected one whose tables lack the base columns, so the screen would have to guess
    between "valores nominais" and "corrigido" (v1.108.42). Every money series is read
    corrected (:data:`_CROSS_CORRECTED_COLUMN`), and the export price divides the corrected
    dollars by the weight of the same shipments. The read and this answer agree by
    construction: both take the column from here.
    """
    if banco_id == "ibge_pevs":
        metric = _metric_meta(banco_by_id("ibge_pevs"), metric_id) or {}
        money = metric.get("family") == "currency"
    else:
        money = metric_id == "exp_price" or bool(
            gateway.cross_value_column(f"{banco_id}:{metric_id}")
        )
    return _CROSS_CORRECTED_COLUMN.get(banco_id) if money else None


def cross_series(
    banco_id: str,
    metric_id: str,
    y0: int | None = None,
    y1: int | None = None,
    uf_codes: tuple = (),
) -> dict | None:
    """Comparable annual series for (banco, metric), in its DISPLAY_UNIT magnitude.

    ``uf_codes`` optionally narrows to UFs (the cross-source per-UF scoping). It narrows
    the PEVS production, by the UF where it was produced, and every MDIC COMEX series,
    import included, by ``SG_UF_NCM``, the UF of the product: where an export came from,
    where an import went (``gateway.fetch_cross_series`` keeps it for every COMEX metric).
    A COMTRADE metric ignores it (no UF column) — the view notes that honestly."""
    key = f"{banco_id}:{metric_id}"
    unit = CROSS_DISPLAY_UNIT.get(key)
    banco = banco_by_id(banco_id)
    metric = _metric_meta(banco, metric_id)
    if unit is None or metric is None or banco_id not in _LIVE_SOURCES:
        return None
    # The window is the banco's SERVED coverage (gold_source_metadata), never a year written
    # in the registry: those froze where they were typed (v1.108.42). No row, no series —
    # never a fabricated default window.
    cov = seam_base.banco_coverage(banco_id)
    if not cov:
        return None
    yy0, yy1 = (y0 or cov[0]), (y1 or cov[1])
    column = _cross_value_column(banco_id, metric_id)
    points, base, gap = _cross_points(banco_id, metric_id, yy0, yy1, unit, uf_codes, column)
    return {
        "banco": banco_id,
        "banco_short": banco.short,
        "metric": metric_id,
        "key": key,
        "label": metric["label"],
        "unit": unit,
        "family": metric["family"],
        "coverage": cov,
        "points": points,
        # The month the corrected series is at: every money series is corrected since
        # v1.108.44 (the PEVS value by the IPCA, the trade value and the export price by the
        # US CPI-U); a quantity has none. The screen writes "corrigido pelo CPI, a preços de
        # outubro de 2026" from it and the column below (v1.105.0, v1.108.42).
        "priceBase": base,
        # What the value IS, known even when no base dates it (v1.108.42): the legend and the
        # citation of the Cruzamento name the index from it.
        "valueColumn": column,
        # The years whose declared trade has no corrected value, wholly or in part (v1.108.44):
        # the latest COMEX month can land before the CPI-U of that month, and a sum skips it in
        # silence. None when every year is whole, and for the PEVS and the quantities.
        "valueGap": gap,
    }


def _cross_points(
    banco_id: str,
    metric_id: str,
    y0: int,
    y1: int,
    unit: str,
    uf_codes: tuple = (),
    column: str | None = None,
) -> tuple[list[dict], dict | None, dict | None]:
    """The series points, the ``priceBase`` payload of a corrected one (else None), and its
    ``valueGap`` (:func:`_value_gap`; None for the PEVS and the quantities).

    ``column`` is :func:`_cross_value_column`'s answer, the one the payload names: a trade
    read sums exactly it. The PEVS and the export price read their own literal column, and
    ``test_cross_series_value_column_is_the_column_its_reader_sums`` holds the three to it."""
    if banco_id == "ibge_pevs":
        points, base = _pevs_cross_points(metric_id, y0, y1, uf_codes)
        return points, base, None
    if metric_id == "exp_price":
        return _exp_price_cross_points(y0, y1, uf_codes)
    df = gateway.fetch_cross_series(
        f"{banco_id}:{metric_id}",
        year_start=y0,
        year_end=y1,
        uf_codes=uf_codes,
        value_column=column,
        with_price_base=column is not None,
    )
    df, base = price_base.take(df)
    scale = 1e9 if unit.endswith("bi") else (1e6 if unit == "mil t" else 1.0)
    # An absent year is a gap (v = None), never a point drawn at zero.
    points = [
        {"y": int(r.reference_year), "v": measures.scale_present(r.value, scale)}
        for r in df.itertuples()
    ]
    return (
        sorted(
            points + _comex_zero_points(banco_id, metric_id, points, y0, y1, uf_codes, column),
            key=lambda p: p["y"],
        ),
        # A quantity is at no month's prices, whatever came back with it.
        price_base.payload(column, base) if column else None,
        _value_gap(df, "value"),
    )


def _comex_zero_points(
    banco_id: str,
    metric_id: str,
    points: list[dict],
    y0: int,
    y1: int,
    uf_codes: tuple,
    column: str | None = None,
) -> list[dict]:
    """The years the single zero rule of COMEX writes as 0 in a Cruzamento series (data
    contract §3.9): inside ``[y0, y1]`` and the period of the whole banco (the Cruzamento reads
    every code), with no row among the selected UFs, and no hidden code holding a cell of them
    in the metric's flow. Only a UF recorte has such a year: nationally every year has rows.
    The export price has none: 0 kg sold has no price (``_exp_price_cross_points``).

    A money series (``column``, the corrected column it sums) skips a year in which that column
    values no row of COMEX, as the Sazonalidade does (``_comex_years_without_value``): the
    country's point is a gap there, and a 0 beside it would be a value the convention cannot
    give. It happens while a new year's only published months wait for their CPI-U. When those
    years cannot be read, the money series gets no zero, as when a reader of the rule fails."""
    flow = gateway.comex_cross_flow(f"{banco_id}:{metric_id}")
    rule = comex_period.load() if flow else None
    zeros = comex_period.zero_years(
        rule, (), flow, {p["y"] for p in points}, y0=y0, y1=y1, uf_codes=uf_codes
    )
    if zeros and column:
        sem_valor = seam_base._comex_years_without_value(column)
        zeros = set() if sem_valor is None else zeros - sem_valor
    return [{"y": y, "v": 0.0} for y in sorted(zeros)]


def _value_gap(df, corrected: str) -> dict | None:
    """Where a corrected trade series has no value although the declared US$ has one.

    ``df`` carries, per year, the corrected sum (``corrected``) and the declared US$ it covers
    (``total_usd`` / ``unvalued_usd``, ``sql._declared_coverage_select``). Gold leaves a COMEX
    month's corrected value NULL until the US CPI-U of that month is ingested, and nothing
    makes the index arrive first: the IPCA came after its COMEX month in five of the six months
    from May to October 2026 (``macros/absent_measures.sql``). The annual sum of the corrected
    column skips those rows without a word: the year's point would fall by their value, and
    the variation and the CAGR of a window ending there with it.

    ``{"years", "partial", "shares", "valuedRange"}``, the shape of the snapshot's
    ``valueGap``: every year with declared US$ and no corrected value, those of them that still
    have a corrected value for the rest of the year (``partial``), the share of each year's
    declared US$ left out (``shares``, keyed by the year as a string), and the first and last
    year with a corrected value, from which the screen says why. None when no year lacks
    anything: measured 2026-12-05 on both trade marts, no year does today.
    """
    if df is None or df.empty or "unvalued_usd" not in df.columns:
        return None
    years, partial, valued, shares = [], [], [], {}
    for r in df.itertuples():
        y = int(r.reference_year)
        has_value = measures.present(getattr(r, corrected)) is not None
        if has_value:
            valued.append(y)
        missing = measures.present(r.unvalued_usd)
        total = measures.present(r.total_usd)
        if missing is None or missing <= 0 or not total:
            continue
        years.append(y)
        shares[str(y)] = missing / total
        if has_value:
            partial.append(y)
    if not years:
        return None
    return {
        "years": years,
        "partial": partial,
        "shares": shares,
        "valuedRange": [min(valued), max(valued)] if valued else [None, None],
    }


# Registry family → (the mart's pt-BR ``family``, the divisor to the display unit).
_PEVS_QTY_FAMILY = {"mass": ("massa", 1e3), "volume": ("volume", 1e6)}


def _pevs_tabela(metric: dict) -> str:
    """The SIDRA table a PEVS cross metric reads — required, never defaulted.

    PEVS is two disjoint halves, extraction from native forest (t289) and silviculture
    from planted forest (t291), and every reader sums BOTH when given no table. A series
    with no pin is therefore the survey's total under whatever its label says: until
    v1.106.0 ``prod_value`` said "da extração vegetal" and served R$ 47.7 bi for 2024,
    when the extraction was R$ 6.5 bi. Refusing here (rather than falling back to the
    total) turns a forgotten pin into a failure at the first request instead of a number
    that looks right.
    """
    tabela = metric.get("tabela")
    if not tabela:
        raise ValueError(
            f"PEVS cross metric {metric.get('id')!r} declares no `tabela`: it would sum "
            "extraction (289) and silviculture (291) under a one-half label."
        )
    return tabela


def _pevs_cross_points(
    metric_id: str, y0: int, y1: int, uf_codes: tuple = ()
) -> tuple[list[dict], dict | None]:
    """PEVS cross points for ONE half of the survey: value (÷1e9) or per-family native
    quantity (÷1e3 / ÷1e6), every read pinned to the metric's SIDRA table — and, for the
    value, its price base."""
    metric = _metric_meta(banco_by_id("ibge_pevs"), metric_id) or {"id": metric_id}
    tabela = _pevs_tabela(metric)
    if metric["family"] == "currency":
        df = gateway.fetch_production_overview(
            year_start=y0,
            year_end=y1,
            value_column="val_real_ipca_brl",
            uf_codes=uf_codes,
            tabela=tabela,
            with_price_base=True,
        )
        df, base = price_base.take(df)
        return [
            {"y": int(r.reference_year), "v": measures.scale_present(r.total_value, 1e9)}
            for r in df.itertuples()
        ], price_base.payload("val_real_ipca_brl", base)
    fam, scale = _PEVS_QTY_FAMILY[metric["family"]]
    pts = gateway.fetch_product_timeseries(
        "ibge_pevs",
        year_start=y0,
        year_end=y1,
        value_column="val_real_ipca_brl",
        uf_codes=uf_codes,
        tabela=tabela,
    )
    sub = pts[pts["family"] == fam].groupby("reference_year")["total_qty_native"].sum()
    return [{"y": int(y), "v": float(v) / scale} for y, v in sub.items()], None


def _exp_price_cross_points(
    y0: int, y1: int, uf_codes: tuple = ()
) -> tuple[list[dict], dict | None, dict | None]:
    """COMEX export price, US$/kg corrected by the US CPI-U, from the value and the weight of
    the SAME shipments; its ``priceBase``; and its ``valueGap`` (:func:`_value_gap`).

    It used to divide the ``exp_value`` series by the ``exp_weight`` series, two sums over
    their own rows; now both halves come from one query under one condition
    (:func:`seam_base._export_price_cpi_frame`, v1.108.44; in declared US$ until then). A year
    with no shipment carrying both measures has no price: ``v`` is None (a gap in the chart),
    never a division by 1 that would plot the year's whole US$ value as a 'US$/kg' point, nor
    US$ 0/kg for a year nobody measured. ``pricedShare`` is the share of the year's corrected
    export value behind the price: a shipment with no weight. A month with no CPI-U yet is in
    neither half, and ``valueGap`` names it, in the declared US$.
    """
    df, base = price_base.take(seam_base._export_price_cpi_frame(tuple(uf_codes), y0, y1))
    points = [
        {"y": y, "v": p.price, "pricedShare": measures.ratio_present(p.priced_value, p.total_value)}
        for y, p in sorted(seam_base._priced_years(df).items())
    ]
    return points, price_base.payload("val_real_cpi_usd", base), _value_gap(df, "total_value")


class _Componente(NamedTuple):
    """One production code of the agrupamento in one SIDRA table, as the export coefficient
    reads it (v1.108.41) — the product identity of the project, (banco, tabela, código).

    ``lado`` is the survey ('pevs'/'pam') whose half of the composition it adds to.
    ``tabela`` is the table id, from which the screen derives the name of what is missing
    ('289' extração nativa, '291' silvicultura, '5457' lavoura): the PEVS half of an
    agrupamento can hold both of its tables (carvão vegetal: 3433 in the 289, 3455 in the
    291), so the survey alone cannot name it. ``presenca`` is ``{uf: {year: mil t}}``, every
    (UF, year) with a quantity; ``nomes`` is ``{uf: (state name, region)}``.
    """

    lado: str
    tabela: str
    presenca: dict
    nomes: dict


def _code_presence(banco: str, code: str, tabela: str) -> tuple[dict, dict]:
    """``({uf: {year: mil t}}, {uf: (name, region)})`` for ONE code in ONE table, over its
    whole history (v1.108.41).

    A (UF, year) the source did not publish has NO row here: SIDRA's '...' is NULL in Silver
    and the Gold ``HAVING`` drops the cell, while its '-' stays a row with 0.0. Measured on
    2026-12-04 against SIDRA itself, at the UF: every UF-year missing inside the
    coefficient's window for the 15 codes of the 12 mass agrupamentos is '...' there — RJ
    2013–2015 and DF 1997–2016 in the extração (t289); 115 cells of the carvão vegetal in 11
    UFs in the silvicultura (t291) — and every '-' among those UFs' cells is a row. So a
    missing (UF, year) is an ABSENCE, never a zero.

    One memoized read per (code, table) serves the three scopes the coefficient computes
    (the country, the recorte, each UF) and their sums: what is summed and what is checked
    for completeness are the same rows, by construction.
    """
    df = gateway.fetch_production_by_uf_yearly(
        product_codes=(code,), value_column="qty_base", source=banco, tabela=tabela
    )
    presenca: dict = {}
    nomes: dict = {}
    if df is None or df.empty:
        return presenca, nomes
    for r in df.itertuples():
        q = measures.scale_present(r.total_value, 1e3)  # qty_base (t) -> mil t
        if q is None:
            continue
        presenca.setdefault(r.state_acronym, {})[int(r.reference_year)] = q
        nomes[r.state_acronym] = (r.state_name, r.region_abbrev)
    return presenca, nomes


def _componentes(sides: dict) -> list[_Componente]:
    """Every (code, table) of the agrupamento with rows, one :class:`_Componente` each.

    ``sides`` is ``{lado: (banco, ((code, tabela), ...))}``, the pairs of
    :func:`seam_base._code_tables`: each code is read ONLY in the tables the catalog
    registers it in for this agrupamento. Until v1.108.65 it was read in every table of its
    survey, so a PEVS code registered in the extração (289) would also have brought in the
    rows of the silvicultura (291) under the same code, a produto of the other half that
    the agrupamento never registered.

    A survey with NO code in the agrupamento contributes none: it has no half to sum, and
    nothing of it can be missing (carvão vegetal has no PAM side). And nothing is read for
    it — an empty code list means "no filter" to the readers. A code with rows in none of its
    tables (no quantity at all) still enters, under its survey's token and with nothing
    present: every year then lacks it, which is what it is.
    """
    out: list[_Componente] = []
    for lado, (banco, pares) in sides.items():
        tabelas_do_codigo: dict[str, list[str]] = {}
        for code, tabela in pares:
            tabelas_do_codigo.setdefault(code, []).append(tabela)
        for code, tabelas in tabelas_do_codigo.items():
            achados = [_Componente(lado, t, *_code_presence(banco, code, t)) for t in tabelas]
            com_linha = [c for c in achados if c.presenca]
            out.extend(com_linha or [_Componente(lado, lado, {}, {})])
    return out


def _side_tables(componentes: list[_Componente]) -> dict[str, list[str]]:
    """``{'pevs': [tabela, ...], 'pam': [...]}``: the SIDRA tables in which each production
    survey of the agrupamento has a code with rows (v1.108.41).

    The screen names the halves of the production from it, so that a name is never assumed:
    the PEVS side of carvão vegetal is the extração (289) AND the silvicultura (291), and soja
    has no PEVS side at all — while the screen called the PEVS half "extração nativa" for every
    agrupamento and drew a PEVS half where there is none. A survey with no code in the
    agrupamento has an empty list. A code with rows in no table appears under its survey's
    token ('pevs'/'pam'), as it does in ``missing``.
    """
    out: dict[str, list[str]] = {"pevs": [], "pam": []}
    for c in componentes:
        if c.tabela not in out[c.lado]:
            out[c.lado].append(c.tabela)
    return {lado: sorted(tabelas) for lado, tabelas in out.items()}


def _tem(presenca: dict, y: int, ufs: tuple) -> bool:
    """True iff the component has a quantity for ``y`` in the scope: in EVERY selected UF,
    or, with none selected, in the country (some UF — the survey's national figure)."""
    if ufs:
        return all(y in presenca.get(uf, {}) for uf in ufs)
    return any(y in anos for anos in presenca.values())


def _faltam(y: int, componentes: list, ufs: tuple = ()) -> list[str]:
    """The tables of the components with no quantity for ``y`` in the scope, each once.
    Empty means the year's production is complete there."""
    return sorted({c.tabela for c in componentes if not _tem(c.presenca, y, ufs)})


def _tabelas(componentes: list) -> list[str]:
    """The SIDRA tables of the components, each once (v1.108.53): the keys of
    ``productionByTable``, which are therefore those of ``side_tables``."""
    return sorted({c.tabela for c in componentes})


def _producao(
    y: int,
    componentes: list,
    ufs: tuple = (),
    lado: str | None = None,
    tabela: str | None = None,
) -> float:
    """The scope's production in ``y`` (mil t): its UFs' quantities, summed over the
    components (only one survey's, with ``lado``; only one table's, with ``tabela``).

    On a complete year (:func:`_faltam` empty) it is the production. In a recorte every
    selected UF then has the year for every component, so nothing is read as zero. In the
    country the sum is what the survey published for the year: a UF it did not publish (SIDRA
    '...') is out of it, and that UF is refused in ``by_uf`` and named on screen. On a year
    incomplete in the scope it is only what was published, a LOWER BOUND of the production
    (:func:`_coeficiente`).

    One table's sum adds the same terms in the same order as its survey's when the survey has
    no other table (the PAM; the PEVS of every mass agrupamento but carvão vegetal), so the two
    are the same float to the last bit there.
    """
    total = 0.0
    for c in componentes:
        if lado is not None and c.lado != lado:
            continue
        if tabela is not None and c.tabela != tabela:
            continue
        for uf, anos in c.presenca.items():
            if (not ufs or uf in ufs) and y in anos:
                total += anos[y]
    return total


def _complete_window(complete: list[int], componentes: list) -> dict | None:
    """The window of the cumulative figures (by UF, national, composition, ranking): the
    country's, which every UF recorte takes too (v1.108.41, decided 2026-12-05).

    It ends at the last complete year of the series and walks back while EVERY calendar
    year is complete, the years with no export included: their production enters the
    cumulative denominator too, so one unpublished year inside the window would shrink it
    as much as a refused year of the series. It never starts before the series' first
    complete year, the bound the window always had (PEVS starts in 1986, COMEX in 1997).
    """
    if not complete:
        return None
    y0 = y1 = complete[-1]
    while y0 - 1 >= complete[0] and not _faltam(y0 - 1, componentes):
        y0 -= 1
    return {"y0": y0, "y1": y1}


def _anos_da_serie(exp_mass: dict, componentes: list) -> set[int]:
    """The years of the coefficient's series (empty: there is no series): the country's,
    which every UF recorte takes too (v1.108.41, decided 2026-12-05).

    Those the country exported with a production row, as always, plus the exported years that
    lack a component, inside the span the surveys cover (up to the latest year when one survey
    ends before the other). And every refused year INSIDE the series, exported or not, becomes
    a point with no value, listed in ``incomplete_years``: the cumulative figures stop at it
    (:func:`_complete_window`), and without the point the screen would not say why they start
    where they do. (The line breaks there either way: the chart turns a year the series skips
    into a gap, ``withMissingYears`` in ``isolatedPoints.js``.)
    """
    com_linha = {y for c in componentes for anos in c.presenca.values() for y in anos}
    periodo = range(min(com_linha), max(com_linha) + 1) if com_linha else range(0)
    years = {y for y in exp_mass if y in com_linha or (y in periodo and _faltam(y, componentes))}
    if years:
        years |= {y for y in range(min(years), max(years) + 1) if _faltam(y, componentes)}
    return years


class _SeriePais(NamedTuple):
    """The country's side of the coefficient, which a UF recorte takes as it is (v1.108.41).

    ``exportado`` is ``{year: mil t}`` the country exported (the "Brasil" read: same SQL and
    cache key), ``anos`` the years of the series (:func:`_anos_da_serie`), sorted, ``completos``
    those whose production is complete in the country, and ``window`` the cumulative window
    (:func:`_complete_window`), None when no year is complete.

    ``zeros`` are the years the single zero rule of COMEX wrote as 0 in ``exportado`` — inside
    the agrupamento's COMEX period, no export row anywhere, no hidden code holding a cell
    (``seam_base._xyear_census``) — and ``census`` says whether the rule ruled the read.
    ``guarded`` are the years of the period the guard keeps out of ``exportado``: no row of a
    visible code anywhere, and a hidden code of the agrupamento with a cell (carvão vegetal,
    2008–2017, every export under the hidden 44029000). ``regra`` is the rule that read it
    (None when it was off), which a UF recorte reads its own series with.
    """

    exportado: dict
    anos: list
    completos: list
    window: dict | None
    zeros: frozenset = frozenset()
    census: bool = False
    guarded: frozenset = frozenset()
    regra: comex_period.Rule | None = None


def _serie_do_pais(componentes: list, ncms: tuple) -> _SeriePais:
    """The country's export series, years and window (:class:`_SeriePais`).

    The rule first, then ONE read of the series under it (``seam_base._xyear_census``): the
    values and the years the rule wrote come from the same load."""
    regra = comex_period.load()
    serie = seam_base._xyear_census("mdic_comex:exp_weight", ncms, (), rule=regra)
    exportado = {y: v / 1e6 for y, v in serie.values.items()}
    anos = sorted(_anos_da_serie(exportado, componentes))
    completos = [y for y in anos if not _faltam(y, componentes)]
    return _SeriePais(
        exportado,
        anos,
        completos,
        _complete_window(completos, componentes),
        serie.zeros,
        serie.census,
        serie.guarded,
        regra if serie.census else None,
    )


def _coeficiente(exportado: float | None, publicada: float, completa: bool) -> float | None:
    """The export coefficient (%) of a scope over a span: a year, or the window (v1.108.41).

    One rule for the three places that compute it — each year of a recorte's series, each UF's
    row and the recorte's cumulative figure — so that they cannot disagree.

    ``exportado`` is what the scope exported (mil t). None is a zero NOT measured: the source
    left the weight NULL, and an unknown is not a zero. ``publicada`` is what the surveys
    published for the scope over the span. With ``completa``, every component has its quantity
    there and ``publicada`` is the production: the ratio, None over a production of zero (0 ÷ 0,
    x ÷ 0). Without it, ``publicada`` is a lower bound of the production: nothing exported over a
    lower bound above zero is an exact 0% (decided 2026-12-05), and anything else is refused —
    exports above zero would come out as a larger share than they are, and a lower bound of zero
    may hide a 0 ÷ 0.
    """
    if exportado is None:
        return None
    if completa:
        return measures.pct_present(exportado, publicada)
    return 0.0 if exportado == 0 and publicada > 0 else None


# The two IBGE surveys that measure PRODUCTION, and the crosswalk `source` value of
# each. They are disjoint by construction — PEVS counts what is gathered from native
# forest, PAM what is harvested from a planted crop — so a produto present in both is
# not double-counted by summing them; it is two different phenomena that customs
# cannot tell apart.
_PRODUCTION_SOURCES = (
    ("pevs", "ibge_pevs", "gold_pevs_production"),
    ("pam", "ibge_pam", "gold_pam_production"),
)


@cache.memoize()
def _production_family_by_agrupamento() -> dict:
    """agrupamento_id -> set of physical-unit families across BOTH production bancos.

    Sourced from ``gold_pevs_production.family`` and ``gold_pam_production.family``.
    The ``'*'`` key holds every family of the visible produtos, the basis of the no-filter
    selection ("Todos os agrupamentos", on the pickers with no family gate), which sums
    across ALL products. The option was "Cesta completa" until v1.10.9, and this docstring
    kept that label until 2026-12-12: an agrupamento is not the researcher's basket. A
    mass↔weight ratio is only meaningful when the production side is purely ``massa``; volume
    (m³) or mixed selections are not — Gold itself warns "NEVER sum qty_base across families".

    It used to read PEVS alone, and that is what let the export coefficient divide
    COMEX's whole numerator by a fraction of the denominator (see
    ``export_coefficient``): a produto could be pure-mass in PEVS and never be asked
    whether its PAM half is mass too.

    The join is on the produto, (source, code, tabela): the bridge and both Gold tables
    carry the table. On the pair alone, a PEVS code registered in the extração (289) would
    also take the family of the silvicultura's (291) rows under the same code, and an
    agrupamento with mass in one table and volume in the other would leave the mass views.
    PAM has one table, so the condition changes nothing there (v1.108.65).

    Only the produtos the visibility gate leaves in count, as in every sum the panel shows:
    both reads go through ``sqlbuild.visibility_clause``, the predicate the catalog itself is
    read with (``seam_base._crosswalk_df``). On the bridge, a hidden produto no longer decides
    its agrupamento's family; on the Gold table, the ``'*'`` basis holds the families of the
    produtos the no-agrupamento selection actually sums. The bridge's clause goes inside a
    subquery of the bridge alone, with the code qualified (``x.code``, since the gate's own
    subselect has a ``code``), because its unqualified ``tabela`` must name the bridge row's
    table, and beside the Gold table of the join it would be ambiguous. Until v1.108.69 both
    reads were ungated: hiding the volume half of an agrupamento kept it out of the mass views
    all the same. Nothing is hidden today (``dim_produto_visibility`` had no row on
    2026-12-21), so no family changes. Cost, by dry run on 2026-12-21: +88.9 kB (the gate's
    catalog log), 94.09 MB to 94.18 MB; the ``'*'`` clause adds nothing, since the code and
    table columns of both Gold tables are already read by the join.
    """
    s = get_settings()
    xwalk = sqlbuild.table_ref(s, "bq_gold_dataset", "gold_produto_agrupamento")
    parts = []
    for src, _banco, tbl in _PRODUCTION_SOURCES:
        t = sqlbuild.table_ref(s, "bq_gold_dataset", tbl)
        parts.append(
            f"""
            select b.agrupamento_id as cid, p.family as family
            from (
                select x.agrupamento_id, x.code, x.tabela
                from `{xwalk}` x
                where x.source = '{src}' and {sqlbuild.visibility_clause(s, src, "x.code")}
            ) b
            join `{t}` p
              on p.product_code = b.code and p.tabela = b.tabela
            group by cid, family
            union all
            select '*' as cid, family from (
                select distinct family from `{t}` g
                where {sqlbuild.visibility_clause(s, src, "g.product_code")}
            )
            """
        )
    idx: dict = {}
    for r in gateway.run_query(" union all ".join(parts), []).itertuples():
        idx.setdefault(r.cid, set()).add(r.family)
    return idx


def _is_mass_basis(agrupamento_id: str | None) -> bool:
    """True iff the production side of this selection is purely mass (t) — the
    precondition for comparing IBGE production against COMEX shipment weight (kg).
    Volume commodities (madeira, m³) and the mixed "Todos os agrupamentos" (no agrupamento:
    every product of both surveys) return False."""
    fams = _production_family_by_agrupamento().get(agrupamento_id or "*", set())
    return fams == {"massa"}


def produto_catalog_with_family() -> dict:
    """The commodity catalog, each commodity TAGGED with its PEVS physical-unit
    family ('massa'/'volume'/… pt-BR, or None when it has no single PEVS family).

    Drives the frontend's family-gated cross pickers: the export coefficient and
    price spread compare PEVS MASS (mil t) to COMEX shipment weight (kg), so they
    must offer ONLY pure-mass commodities — a volume (m³) or mixed-family commodity
    is not interpretable there. A commodity is single-family by construction, so a
    set of >1 (or empty) collapses to None and those views drop it from the picker.
    Composes two cached reads (catalog + family index); kept un-memoized so a warm
    instance always reflects their own TTL refresh instead of pinning a stale merge.

    The catalog's per-code tables (``seam_base._TABELAS``) are for the server's readers
    and stay out: the ``/api/catalog`` payload keeps its shape.
    """
    fams = _production_family_by_agrupamento()
    out: dict = {}
    for cid, c in seam_base.produto_catalog().items():
        fset = fams.get(cid, set())
        publico = {k: v for k, v in c.items() if k != seam_base._TABELAS}
        out[cid] = {**publico, "family": next(iter(fset)) if len(fset) == 1 else None}
    return out


# A world-export year is "settled" once ~all UN reporters have filed. Reporters lag
# ~1-2y, so the most recent year(s) carry far fewer reporters; dividing Brazil (a
# complete declarant) by that partial world total inflates the "current" share and
# fakes an upward tail / historic peak. A year counts as complete when its reporter
# count is at least this fraction of the best-covered year — the share series and KPI
# are capped at the latest such year (the COMTRADE analog of COMEX's partial-latest-year
# guard, seam._latest_year_completeness).
_WORLD_MIN_REPORTER_COVERAGE = 0.9


def _world_latest_complete_year() -> int | None:
    """The most recent world-export year whose reporter coverage is settled (>= the
    coverage threshold of the best-covered year); None when the mart has no reporters
    (then no clamp is applied — a safe no-op degrade to the raw common window).

    Only the TRAILING partial years are trimmed: an older year with naturally lower
    coverage (the world's trade data was thinner then) still sits at/below this year and
    is kept — the clamp caps the upper bound, it does not filter the interior.
    """
    df = gateway.fetch_comtrade_reporters_per_year()
    counts = (
        {int(r.reference_year): int(r.n_reporters) for r in df.itertuples()}
        if df is not None and not df.empty
        else {}
    )
    if not counts:
        return None
    threshold = max(counts.values()) * _WORLD_MIN_REPORTER_COVERAGE
    complete = [y for y, n in counts.items() if n >= threshold]
    return max(complete) if complete else None


def _paired_trade_codes() -> tuple[tuple, tuple]:
    """(COMEX codes, COMTRADE codes) of the agrupamentos that have BOTH sides.

    The world share is a ratio between two sources, and only makes sense over the same
    universe of products at both ends.
    """
    pares = [
        (c["comex"], c["comtrade"])
        for c in seam_base.produto_catalog().values()
        if c.get("comex") and c.get("comtrade")
    ]
    return (
        tuple(sorted({x for cx, _ in pares for x in cx})),
        tuple(sorted({x for _, ct in pares for x in ct})),
    )


def _market_share_series(comex_codes: tuple, comtrade_codes: tuple) -> list[dict]:
    """Yearly BR-export ÷ world-export share (US$ bi) over the common-year window,
    capped at the latest world year with SETTLED reporter coverage — a partially
    reported recent denominator would inflate the share and fake an upward tail."""
    br = seam_base._xyear("mdic_comex:exp_value", comex_codes)
    world = seam_base._xyear("un_comtrade:world_exp", comtrade_codes)
    cap = _world_latest_complete_year()
    years = [y for y in sorted(set(br) & set(world)) if cap is None or y <= cap]
    return [
        {
            "y": y,
            "br": br[y] / 1e9,
            "world": world[y] / 1e9,
            # With no world export in the year there is no share to declare. 0 would say "Brazil has
            # 0% of the market", which is an ASSERTION about a year nobody measured.
            "share": measures.pct_present(br[y], world[y]),
        }
        for y in years
    ]


def _market_share_latest(comex_codes: tuple, comtrade_codes: tuple) -> float | None:
    """Latest SETTLED common-year BR ÷ world share (%), or None when there is no
    overlap. Capped at the latest world year with complete reporter coverage so the
    "current share" KPI isn't inflated by a partially reported recent denominator."""
    b = seam_base._xyear("mdic_comex:exp_value", comex_codes)
    w = seam_base._xyear("un_comtrade:world_exp", comtrade_codes)
    cap = _world_latest_complete_year()
    common = [y for y in sorted(set(b) & set(w)) if cap is None or y <= cap]
    if not common:
        return None
    ly = common[-1]
    return measures.pct_present(b[ly], w[ly])


def market_share(agrupamento_id: str | None) -> dict:
    """BR exports (COMEX) / world exports (COMTRADE), per year + per commodity."""
    comex_codes = seam_base._codes(agrupamento_id, "comex")
    comtrade_codes = seam_base._codes(agrupamento_id, "comtrade")
    series = []
    if agrupamento_id:
        # Guard (mirrors market_nature): a scoped commodity missing codes for either
        # source must yield an EMPTY series — an empty tuple means "no filter" to the
        # readers, which would silently serve the ALL-commodities totals as if scoped.
        if comex_codes and comtrade_codes:
            series = _market_share_series(comex_codes, comtrade_codes)
    else:
        # WITHOUT a filter, the same rule the `by_product` loop already applies per agrupamento,
        # just below: only the PAIRED ones enter. Passing an empty tuple on both sides divided ALL
        # of COMEX by ALL of COMTRADE, and açaí and cupuaçu have NCM with no HS match — their
        # exports went into the numerator with nothing in the denominator. Measured in production
        # 2026-09-08: 0,0015% of the numerator in 2021 and less afterwards, so IMMATERIAL today; the
        # rule stands because a future agrupamento with a large COMEX side and no HS would really
        # inflate the share.
        series = _market_share_series(*_paired_trade_codes())
    by_product = []
    for cid, c in seam_base.produto_catalog().items():
        if not (c["comex"] and c["comtrade"]):
            continue  # same guard per commodity — never the unscoped totals
        share = _market_share_latest(tuple(c["comex"]), tuple(c["comtrade"]))
        if share is not None:
            by_product.append({"code": cid, "name": c["name"], "share": share})
    by_product.sort(key=lambda x: x["share"], reverse=True)
    return {"unit": "US$ bi", "series": series, "by_product": by_product}


def _empty_export_coef(uf_codes: tuple) -> dict:
    """The no-data export-coefficient payload, echoing the active UF scope back."""
    return {
        "unit": "mil t",
        "by_uf": [],
        "national": {},
        "timeseries": [],
        "states": list(uf_codes),
    }


def export_coefficient(agrupamento_id: str | None, uf_codes: tuple = ()) -> dict:
    """Share of each UF's production (PEVS, mass) that is exported (COMEX weight).

    ``uf_codes`` narrows every side of the ratio to the selected origin UFs — the
    per-UF rows, the timeseries AND the aggregate. It did not before, so this view
    showed all 27 states (and a country-wide coefficient) while the rest of the
    session was narrowed. Both sides must be narrowed together: scoping only the
    production half would divide the selected states' output by the whole country's
    exports and silently deflate the coefficient. ``states`` is echoed back so the
    view relabels its "nacional" figures — a coefficient over a subset is a
    different ratio, not a smaller one.

    ``window`` is the span of the cumulative figures (``by_uf``, ``national``), which the
    view names; it is no longer derivable from ``timeseries`` once a year is refused.
    ``incomplete_years`` lists the refused years, each with the SIDRA tables that lack it
    (``missing``: '289'/'291'/'5457', ids, not sentences: the view writes the pt-BR). Each
    ``by_uf`` row carries the same in ``missing`` (``[{tabela, years}]``) when a code of the
    agrupamento has no quantity for the UF in some year of the window: that UF's production
    and coefficient are then refused (None), and the view names it (v1.108.41) — unless the
    UF exported nothing, whose coefficient is an exact 0% (:func:`_export_coef_by_uf`).
    ``side_tables`` (:func:`_side_tables`) lists the tables each survey has a code in, from
    which the view names the halves. ``national`` and each ``by_uf`` row split the production by
    those tables too (``productionByTable``, v1.108.53), from the same components and with no
    read of its own: the composition draws carvão vegetal's extração and silvicultura apart.

    A UF recorte takes the country's years and window, and each of its UFs the row it has in
    "Brasil" (:func:`_export_coef_recorte`, decided 2026-12-05); ``no_operation_years`` lists
    the years in which it has no export row. "Brasil" is computed exactly as before.

    Two fields every scope carries (decided 2026-12-05, after the recorte took the country's
    window). ``country_production`` is the country's production over the window, "Brasil"'s
    ``national.production`` (:func:`_producao_na_janela`): the ranking's floor weighs each UF
    against it, in a recorte too, so that the floor drops there the UFs it drops on the map,
    and the recorte's own coefficient with them (castanha-do-pará in MG, 825,58% over 5 t).
    ``exports_without_production_years`` lists the years of the series in which the scope
    exported over a complete production of zero: x ÷ 0 is no coefficient, a gap the view names
    instead of leaving it silent (367 points in 52 UF recortes on prod, none in "Brasil"). An
    export is a registered operation with a known weight, 0 kg included: 4 of the 367 weigh
    0 kg, and asking for a weight above zero left them silent.
    """
    if not _is_mass_basis(agrupamento_id):
        # Volume commodity (m³) or mixed basket: exported-kg ÷ produced-m³ is not a
        # share. Refuse rather than print a dimensionless-nonsense percentage.
        return _incompatible_export_coef("familia", uf_codes)
    ncms = seam_base._codes(agrupamento_id, "comex")
    if agrupamento_id and not ncms:
        # No customs side: since v1.58.0 the family gate reads BOTH production bancos,
        # so PAM-only agrupamentos reach this view — and two of them (café, cana-de-açúcar;
        # abacaxi was a third until v1.100.0 gave it an NCM) have no NCM in the crosswalk.
        # Without a numerator there is no
        # coefficient, and rendering "—" everywhere would leave the researcher guessing
        # whether the data is missing or the pipeline broke. Refuse with a REASON, the
        # same honest-note path the volume/mixed refusal already uses.
        return _incompatible_export_coef("sem-ncm", uf_codes)
    # Each production code with the tables the catalog registers it in: a code is read only
    # there, never in every table of its survey (v1.108.65).
    pevs = seam_base._code_tables(agrupamento_id, "pevs")
    pam = seam_base._code_tables(agrupamento_id, "pam")
    if agrupamento_id and not (pevs or pam):
        # Codes for the customs side but none for production: empty payload, never the
        # unscoped ALL-commodities totals (empty codes mean "no filter").
        return _empty_export_coef(uf_codes)
    # THE DENOMINATOR SUMS BOTH PRODUCTION SURVEYS. It read only PEVS (native extraction), while the
    # numerator — the weight that left through customs — cannot tell origin apart: the NCM of cashew
    # is "com casca"/"sem casca", a distinction of PROCESSING, not of productive origin. Dividing
    # all exports by a fraction of the production gave 736% nationally for castanha-de-caju (PEVS
    # has 0,20 mi t against 5,29 mi t in PAM) and 1.408.728% in Ceará, which plants 409 mil t and
    # extracts ~0. The two surveys are disjoint by construction — native-forest gathering × planted
    # cropland — so summing them double-counts nothing. An agrupamento with no PAM side (carvão
    # vegetal, castanha-do-pará) has empty codes and the sum is identical to before.
    sides = {"pevs": ("ibge_pevs", pevs), "pam": ("ibge_pam", pam)}
    # TWO ABSENCES, and only one is a refusal (v1.108.41). An agrupamento with NO code in a
    # survey has no side there, and the other survey alone is the right denominator: it adds
    # nothing to `componentes`. A code of the agrupamento with no quantity in a year leaves
    # the denominator INCOMPLETE: summing the rest shrinks the production and inflates the
    # coefficient. That year is refused and named (`incomplete_years`), and the cumulative
    # figures leave it out. Per CODE and table, not per survey: "some code has the year"
    # would let through the component that entered the survey later. Nationally, measured
    # on prod 2026-12-04, no year of the 12 mass agrupamentos' series is incomplete by
    # either criterion; the rule holds by construction.
    componentes = _componentes(sides)
    # Which tables each half holds, for the screen to name it (the composition's series, its
    # title and legend, the KPI's "só …"): from the same components the sums read.
    lados = _side_tables(componentes)
    pais = _serie_do_pais(componentes, ncms)
    if not pais.anos:
        return {**_empty_export_coef(uf_codes), "side_tables": lados}
    if uf_codes:
        # Every UF recorte takes the country's years and window (decided 2026-12-05).
        return _export_coef_recorte(componentes, ncms, uf_codes, lados, pais)
    timeseries, incomplete, sem_producao, sem_operacao = [], [], [], []
    for y in pais.anos:
        faltam = _faltam(y, componentes)
        if faltam:
            incomplete.append({"y": y, "missing": faltam})
            timeseries.append({"y": y, "v": None})
            continue
        # The coefficient SERIES, for the same reason as the value per UF: a year with no production
        # does not export "0% of what it produced" — the coefficient does not exist in that year,
        # and the chart must show a gap, not a point stuck on the axis.
        producao = _producao(y, componentes)
        v = measures.pct_present(pais.exportado[y], producao)
        if y in pais.zeros:
            # No export row anywhere, inside the agrupamento's COMEX period and with no hidden
            # code holding a cell: the single zero rule (0% over a production above zero).
            sem_operacao.append(y)
        elif v is None:
            # Exported (a registered operation, 0 kg included) over a complete production of
            # zero, the recorte's rule.
            sem_producao.append(y)
        timeseries.append({"y": y, "v": v})
    # The by-UF/national ratios must compare the SAME window on both sides:
    # PEVS starts in 1986 but COMEX only in 1997, so unbounded cumulative sums
    # would systematically understate coefPct (and disagree with the timeseries,
    # which already intersects the two sources' years). And every year inside it must be
    # complete (:func:`_complete_window`).
    by_uf, national = _acumulado(componentes, ncms, pais.window)
    out = {
        "unit": "mil t",
        "by_uf": by_uf,
        "national": national,
        "timeseries": timeseries,
        "states": [],
        "window": pais.window,
        "incomplete_years": incomplete,
        "side_tables": lados,
        "country_production": _producao_na_janela(componentes, pais.window),
        "exports_without_production_years": sem_producao,
    }
    if pais.census:
        # Under the zero rule "Brasil" names its years with no operation too, as a recorte
        # does. Without it, the payload keeps the shape it had (no key; the serializer sends []).
        out["no_operation_years"] = sem_operacao
        # And the years the guard keeps out of the series inside its span: the line breaks
        # there (the chart turns a year the series skips into a gap), and a gap is named.
        out["hidden_code_years"] = out["country_hidden_code_years"] = _anos_guardados(pais)
    return out


def _anos_guardados(pais: _SeriePais) -> list[int]:
    """The country's years the guard keeps out of its series, inside the series' span: every
    export of the agrupamento under codes the Curadoria hid (carvão vegetal, 2008–2017). The
    series skips them in every scope, so every scope names them (`country_hidden_code_years`).
    """
    return [y for y in sorted(pais.guarded) if pais.anos[0] <= y <= pais.anos[-1]]


def _export_coef_recorte(
    componentes: list, ncms: tuple, uf_codes: tuple, lados: dict, pais: _SeriePais
) -> dict:
    """A UF recorte: the country's years and window, each UF with its row of "Brasil"
    (v1.108.41, decided 2026-12-05).

    A scope's series used to have only the years it exported, and its window ended inside
    them. A recorte whose UFs exported nothing came out empty while "Brasil" showed them at 0%
    (62 of the 324 UF recortes of the 12 mass agrupamentos, measured on prod 2026-12-05), and
    one that exported in part of the years left the others out of its cumulative figure, which
    then disagreed with the UF's row in "Brasil" (159 of the 262 others: milho in PB, 44,25%
    in the recorte against 1,04% on the map).

    The years are the country's (:class:`_SeriePais`): those in which it exported some code of
    the agrupamento. Before the first of them a year has no customs row in the country, a
    missing code rather than a zero, and stays out of the series and of the cumulative figures
    (açaí: from 2018). Inside them, a year in which the recorte has NO export row is a measured
    zero — the source registers every operation — and a point of the series like any other,
    listed in ``no_operation_years``: 0% over a published production above zero, inside the
    recorte's own span or before or after it. Under the single zero rule of COMEX
    (``comex_period``, decided 2026-12-07) the zero holds only where no hidden code of the
    agrupamento has a cell in the recorte's UFs that year: there the marts lost an operation
    the source registered, and the year is a gap, listed in ``hidden_code_years`` (62 points of
    carvão vegetal in 15 of the 27 UF recortes on prod, 2026-12-07, every one a 0% until the
    rule). The window is the country's too, and the rows
    of ``by_uf`` are those of "Brasil", from the same read (:func:`_acumulado`): each recorte of
    one UF has, on screen, the coefficient the map of "Brasil" gives it.

    Each year follows the rule of the rows (:func:`_coeficiente`): a production incomplete in
    the recorte is refused and named in ``incomplete_years`` unless the recorte exported nothing
    over a published part above zero (then 0%), and a complete production of zero gives no
    coefficient (0 ÷ 0). A year whose rows all lack a weight is an unknown, not a zero: a gap,
    out of ``no_operation_years``. Its rows are read from the cache of the series' own read
    (:func:`seam_base._xyear_census`), the same SQL and key. None today (no COMEX row lacks a
    weight): immunity by data, held
    here by construction. A national point in which the country exported nothing (a refused
    year there, its production incomplete) is refused here too. A year in which the recorte
    exported over a complete production of zero (x ÷ 0) is a gap too, and it is listed in
    ``exports_without_production_years`` for the view to name it (decided 2026-12-05) — an
    operation of 0 kg as well: the source registered it, and it is not a year with no operation.

    ``country_production`` is "Brasil"'s production over the window (:func:`_producao_na_janela`),
    the base of the ranking's floor: the view weighs each UF of the recorte, and the recorte's own
    coefficient, against the country's production, as the map does (decided 2026-12-05).

    No read beyond those of "Brasil" (the national series and the exports by UF over the
    window, same SQL and cache keys) and the recorte's own series, which it always read. The
    country's production comes from the components already in memory.
    """
    # ONE read of the recorte's series, under the rule the country's was read with: the values,
    # the zeros and the guarded years agree with each other and with the country's series.
    serie = seam_base._xyear_census("mdic_comex:exp_weight", ncms, uf_codes, rule=pais.regra)
    exportado = {y: v / 1e6 for y, v in serie.values.items()}
    zeros, census, guarded = serie.zeros, serie.census, serie.guarded
    # The recorte's rows, a NULL weight included: the read `_xyear_census` just made, from the
    # cache. The same call, the column named alike (v1.108.44): the gateway resolves an unnamed
    # column to the same cache entry today, and this keeps it one read by construction.
    linhas = gateway.fetch_cross_series(
        "mdic_comex:exp_weight",
        codes=ncms,
        uf_codes=uf_codes,
        value_column=gateway.cross_value_column("mdic_comex:exp_weight"),
    )
    com_linha = {int(r.reference_year) for r in linhas.itertuples()}
    timeseries, incomplete, sem_operacao, sem_producao, guardados = [], [], [], [], []
    for y in pais.anos:
        faltam = _faltam(y, componentes, uf_codes)
        operou = False  # an operation registered, with a known weight (0 kg included)
        if y not in pais.exportado:
            e = None  # a refused national point in which the country exported nothing
        elif y in zeros or (not census and y not in exportado and y not in com_linha):
            # No operation registered: a measured zero. Under the single zero rule of COMEX only
            # inside the agrupamento's period and where no hidden code holds a cell of the
            # recorte's UFs (seam_base._xyear_census); without the rule, as before it.
            e = 0.0
            sem_operacao.append(y)
        elif y in exportado:
            e, operou = exportado[y], True
        elif y in guarded:
            # Under the rule, the recorte exported only under a hidden code of the agrupamento:
            # an operation the marts do not carry, so a gap, named (`hidden_code_years`).
            e = None
            guardados.append(y)
        else:
            e = None  # rows with no weight: an unknown, not a zero
        v = _coeficiente(e, _producao(y, componentes, uf_codes), not faltam)
        if faltam and v is None:
            incomplete.append({"y": y, "missing": faltam})
        elif v is None and operou:
            # Exported over a complete production of zero. The weight is not asked: an
            # operation of 0 kg is an export the source registered too (4 UF-years on prod).
            sem_producao.append(y)
        timeseries.append({"y": y, "v": v})
    by_uf, national = _acumulado(componentes, ncms, pais.window, uf_codes)
    out = {
        "unit": "mil t",
        "by_uf": by_uf,
        "national": national,
        "timeseries": timeseries,
        "states": list(uf_codes),
        "window": pais.window,
        "incomplete_years": incomplete,
        "side_tables": lados,
        "no_operation_years": sem_operacao,
        "country_production": _producao_na_janela(componentes, pais.window),
        "exports_without_production_years": sem_producao,
    }
    if census:
        # The recorte's own guarded years (points of its series), and the country's, which the
        # series skips in every scope (`AnosDoPais` names them).
        out["hidden_code_years"] = guardados
        out["country_hidden_code_years"] = _anos_guardados(pais)
    return out


def _producao_na_janela(componentes: list, window: dict | None) -> float | None:
    """The country's production over ``window`` (mil t), None with no window (v1.108.41).

    It is "Brasil"'s ``national.production`` (:func:`_export_coef_national`): the same terms
    summed in the same order, so the figure is the same to the last bit. Every scope carries it
    (``country_production``) because the ranking's floor weighs each UF against the COUNTRY's
    production (decided 2026-12-05): a recorte that weighed its UFs against its own production
    kept every one of them, and its coefficient with them, where the map leaves them out
    (castanha-do-pará in MG: 825,58% over 5 t, 0,0005% of the country's 936,1 mil t).
    """
    if not window:
        return None
    return sum((_producao(y, componentes) for y in range(window["y0"], window["y1"] + 1)), 0.0)


def _acumulado(
    componentes: list, ncms: tuple, window: dict | None, uf_codes: tuple = ()
) -> tuple[list[dict], dict]:
    """``(by_uf, national)`` over the window, from ONE read of the exports by UF (v1.108.41).

    The read is always "Brasil"'s (:func:`_exportacao_por_uf`), and a recorte keeps its UFs'
    rows: they are, by construction, the rows the map of "Brasil" shows. ``([], {})`` with no
    window.
    """
    if not window:
        return [], {}
    y0, y1 = window["y0"], window["y1"]
    exp = _exportacao_por_uf(ncms, y0, y1)
    by_uf = _export_coef_by_uf(componentes, ncms, y0, y1, uf_codes, exp=exp)
    escopo = set(uf_codes) if uf_codes else {r.state_acronym for r in exp}
    medido = not (_ufs_sem_peso(exp) & escopo)
    national = _export_coef_national(by_uf, componentes, y0, y1, uf_codes, medido=medido)
    return by_uf, national


def _incompatible_export_coef(reason: str, uf_codes: tuple = ()) -> dict:
    """Honest refusal payload. ``reason`` is a CODE, not a sentence: the pt-BR text the
    researcher reads is composed in the view (project rule — display strings live with
    the UI). ``'familia'`` = volume/mixed selection (kg ÷ m³ is not a share);
    ``'sem-ncm'`` = the agrupamento has no customs correspondence, so there is no
    numerator at all."""
    return {
        "unit": "mil t",
        "incompatible": True,
        "incompatibleReason": reason,
        "by_uf": [],
        "national": {},
        "timeseries": [],
        "states": list(uf_codes),
    }


def _uf_side_mass(componentes: list, uf: str, anos: range, lado: str) -> float:
    """The mass (mil t) a UF produced over ``anos`` of one survey's components. Call it only on
    a UF with every component in every one of those years (:func:`_export_coef_by_uf`): there
    is then no missing row to be read as zero."""
    return sum((c.presenca[uf][y] for c in componentes if c.lado == lado for y in anos), 0.0)


def _uf_table_mass(componentes: list, uf: str, anos: range) -> dict[str, float]:
    """``{tabela: mil t}``: the mass a UF produced over ``anos`` in each SIDRA table of the
    components (v1.108.53), under the same condition as :func:`_uf_side_mass`. A table whose
    survey has no other one sums the terms of that survey's half in its order, so the two are
    the same float; carvão vegetal's PEVS half is its two tables, the extração (289) and the
    silvicultura (291), which the view draws apart."""
    return {
        t: sum((c.presenca[uf][y] for c in componentes if c.tabela == t for y in anos), 0.0)
        for t in _tabelas(componentes)
    }


def _uf_known_mass(componentes: list, uf: str, anos: range) -> float:
    """The mass (mil t) the surveys PUBLISHED for a UF over ``anos``, whatever is missing: a
    LOWER BOUND of its production, never the production itself (v1.108.41). Above zero, the
    production is above zero too, so nothing exported over it is an exact 0%; at zero, the
    missing quantities may be zero as well, and the coefficient may be 0 ÷ 0."""
    return sum(
        (q for c in componentes for y, q in c.presenca.get(uf, {}).items() if y in anos), 0.0
    )


def _exportacao_por_uf(ncms: tuple, y0: int, y1: int) -> tuple:
    """The export rows by UF over ``[y0, y1]``, every UF: the read of "Brasil", same SQL and
    cache key, which a recorte filters instead of reading its own (v1.108.41). The rows of a
    UF are its own sums whatever else the query reads, so the filtered rows are the map's."""
    return tuple(
        gateway.fetch_comex_by_uf(
            year_start=y0,
            year_end=y1,
            ncm_codes=ncms,
            uf_codes=(),
            flow="export",
            latest_year_only=False,
        ).itertuples()
    )


def _ufs_sem_peso(exp: tuple) -> set:
    """The UFs whose export weight over the window the source left NULL: a zero there is an
    absence coerced, not a measurement. None today (no COMEX row lacks a weight), which is
    immunity by DATA; the 0% claims read it, so that each holds by construction."""
    return {r.state_acronym for r in exp if measures.present(r.total_weight_kg) is None}


def _export_coef_by_uf(
    componentes: list,
    ncms: tuple,
    y0: int,
    y1: int,
    uf_codes: tuple = (),
    *,
    exp: tuple | None = None,
) -> list[dict]:
    """Per-UF production (mil t) vs exported weight (mil t) and their coefficient.

    Production is the SUM of the two IBGE surveys — ``productionExtractive`` (PEVS) +
    ``productionCrop`` (PAM) — because the export side cannot tell the two apart (see
    ``export_coefficient``). Both halves travel to the UI: the composition is separable
    and worth showing, the RATIO is not (all exports ÷ half the production is the very
    defect that sum fixed). ``productionByTable`` (``{tabela: mil t}``, v1.108.53) splits the
    same production by SIDRA table, for the composition to draw carvão vegetal's extração (289)
    and silvicultura (291) apart; a survey of one table has its half there under that table.

    Both sides are window-CUMULATIVE: exported-over-window ÷ produced-over-window across
    the SAME ``[y0, y1]``, NOT a single latest-year ratio (that is the snapshot
    choropleth's job).

    A UF without a component's quantity in some year of the window has an INCOMPLETE
    production (v1.108.41): summing what it has would shrink the denominator and inflate
    the coefficient — the rule of a ratio's halves, in time. Its production, halves and
    coefficient are None, and ``missing`` (``[{tabela, years}]``) says what lacks, for the
    view to name it. Until then a UF with no row "produced ZERO", a claim the Gold
    contradicts: the source marks each of those cells '...' (:func:`_code_presence`).
    Measured on prod 2026-12-04: DF and RJ in castanha-de-caju and castanha-do-pará, and
    13 UFs in carvão vegetal, 12 of which export nothing in the window.

    Those 12 have a coefficient all the same (decided 2026-12-05): a UF that exported NOTHING
    in the window is at exactly 0%, since zero over any production is zero, so refusing the
    production refuses no ratio. Its coefficient is 0.0 and its production stays None, named
    in ``missing``. Two conditions keep that 0 exact: the export weight is a measurement (a
    NULL weight is an unknown, not a zero), and the quantity the surveys did publish for the
    UF is above zero (:func:`_uf_known_mass`; below it the coefficient may be 0 ÷ 0). Measured
    on prod 2026-12-05: the smallest published part among the 12 is 8,069 mil t (RO), and no
    export row of the window lacks a weight. A UF that exported something with an incomplete
    production (RJ in carvão vegetal, 0,28 t) is refused in both, as before. The rule lives in
    :func:`_coeficiente`, shared with the recorte's series and cumulative figure; a NULL weight
    refuses the 0% of a complete production too (no case on prod).

    The rows are always "Brasil"'s (:func:`_exportacao_por_uf`, or ``exp``, already read), and
    ``uf_codes`` only keeps its UFs: a recorte's rows ARE the map's (v1.108.41).
    """
    anos = range(y0, y1 + 1)
    exp = _exportacao_por_uf(ncms, y0, y1) if exp is None else exp
    # A NULL weight is a 0 in this TOTAL, an absence coerced, not a measurement: BigQuery
    # returns it as NaN, which the bare `float(x or 0)` let through as NaN into `exportV` and the
    # national sum. `_ufs_sem_peso` lists those UFs, and every 0% claim that reads them refuses.
    exp_by_uf = {
        r.state_acronym: float(measures.present(r.total_weight_kg) or 0) / 1e6 for r in exp
    }
    peso_ausente = _ufs_sem_peso(exp)
    # Name and region of every REAL UF: from the production rows (any year, any table), or
    # from the export rows' UF lookup, empty for the COMEX pseudo-codes (ND, ZN, EX…) — the
    # rule `_is_real_uf` and gold_source_metadata.ufs_total apply.
    nomes: dict = {}
    for c in componentes:
        nomes.update(c.nomes)
    for r in exp:
        if isinstance(r.state_name, str) and r.state_name.strip():
            nomes.setdefault(r.state_acronym, (r.state_name, r.region_abbrev))
    # Union the UF universe (FINDING #3): a UF that EXPORTS without producing in the window
    # (port/warehousing states, the undeclared origins) must NOT be dropped — otherwise its
    # exports vanish from the choropleth AND from the national aggregate, making the national
    # KPI disagree with the (all-UF) timeseries.
    ufs = set(exp_by_uf) | {
        uf for c in componentes for uf, a in c.presenca.items() if any(y in a for y in anos)
    }
    if uf_codes:
        ufs &= set(uf_codes)
    by_uf = []
    for uf in sorted(ufs):
        faltam: dict = {}
        for c in componentes:
            ausentes = [y for y in anos if y not in c.presenca.get(uf, {})]
            if ausentes:
                faltam.setdefault(c.tabela, set()).update(ausentes)
        # A pseudo-code is no UF the surveys measure: it has no production to lack, and the
        # screen does not name it. A real UF lacking a component is refused, and named.
        missing = (
            [{"tabela": t, "years": sorted(ys)} for t, ys in sorted(faltam.items())]
            if uf in nomes
            else []
        )
        # A pseudo-code has no production, and a real UF lacking a component has an incomplete
        # one: both are None. Written through measures.present, whose None the derivation of
        # the contract's nullable fields reads off the tree (tests/test_absence_contract_fields
        # .py), so the frontend's sweep knows these three keys can be null.
        completa = uf in nomes and not missing
        pe = measures.present(_uf_side_mass(componentes, uf, anos, "pevs")) if completa else None
        pc = measures.present(_uf_side_mass(componentes, uf, anos, "pam")) if completa else None
        p = measures.present(pe + pc) if completa else None
        # The same halves, by table (v1.108.53): an object, not a measure, None where they are.
        # When it exists every figure in it is a sum of quantities present in every year.
        por_tabela = _uf_table_mass(componentes, uf, anos) if completa else None
        e = exp_by_uf.get(uf, 0.0)
        # What the coefficient divides by: the production, or, incomplete, the part the surveys
        # published, a lower bound (nothing for a pseudo-code).
        publicada = p if completa else _uf_known_mass(componentes, uf, anos)
        nome, regiao = nomes.get(uf, (uf, None))
        by_uf.append(
            {
                "uf": uf,
                "name": nome,
                "region": regiao,
                "production": p,
                "productionExtractive": pe,
                "productionCrop": pc,
                "productionByTable": por_tabela,
                "exportV": e,
                # None, not 0: a UF with no production does not export "0% of what it produces" —
                # the coefficient DOES NOT EXIST for it. And whoever lands here is precisely whoever
                # exports without producing (undeclared origin, bonded warehouse), so 0 said the
                # opposite of the truth. The national KPI in the SPA already handled null; the table
                # filters production > 0; the map writes "—" on null and 0 on zero.
                # The one exception is nothing exported over a published part above zero,
                # where 0.0 is exact (`_coeficiente`).
                "coefPct": _coeficiente(None if uf in peso_ausente else e, publicada, completa),
                "missing": missing,
            }
        )
    return by_uf


def _export_coef_national(
    by_uf: list[dict],
    componentes: list,
    y0: int,
    y1: int,
    uf_codes: tuple = (),
    *,
    medido: bool = True,
) -> dict:
    """The country's (or the recorte's) production, exports and coefficient over the window.

    Production is the window's sum of :func:`_producao`, the figure the series divides by
    each year, every one of them complete in the country (:func:`_complete_window`). It is no
    longer the sum of the ``by_uf`` rows (v1.108.41): a refused UF has no production there,
    and dropping it while its exports stay would pair two populations. Exports are every
    ``by_uf`` row's, the undeclared origins included, as before.

    A recorte takes the country's window (decided 2026-12-05), where a UF of it may lack a
    component in some year. Its production is then a lower bound: it is refused (None, the
    halves too), and the coefficient follows the rule of a UF's row (:func:`_coeficiente`) —
    the sum of the exports over the sum of the productions, 0% when nothing was exported over a
    published part above zero, refused otherwise. ``medido`` False: some UF of the scope has a
    NULL weight in the window (:func:`_ufs_sem_peso`), so a total of zero is no measured zero.

    ``ufs`` counts the UFs that production sums, the refused ones with a quantity included:
    the screen writes the count beside it, and counting the ``by_uf`` rows with production
    would leave the refused out (carvão vegetal: 14 of the 27 the figure sums).

    ``productionByTable`` (v1.108.53) is the production by SIDRA table, None where the halves
    are: carvão vegetal's PEVS half is its extração (289) and its silvicultura (291), and the
    view draws them apart. A table that is its survey's only one sums what that half sums, in
    the same order (:func:`_producao`).
    """
    anos = range(y0, y1 + 1)

    def soma(lado: str | None = None, tabela: str | None = None) -> float:
        return sum((_producao(y, componentes, uf_codes, lado, tabela) for y in anos), 0.0)

    tp = soma()
    te = sum(d["exportV"] for d in by_uf)
    ufs = {
        uf
        for c in componentes
        for uf, a in c.presenca.items()
        if (not uf_codes or uf in uf_codes) and any(a[y] > 0 for y in anos if y in a)
    }
    # Always True in the country, whose window is complete by construction.
    completa = not any(_faltam(y, componentes, uf_codes) for y in anos)
    # A total of zero is a figure only when measured; above zero it is no 0% claim.
    exportado = te if te or medido else None
    return {
        "production": tp if completa else None,
        "ufs": len(ufs),
        # The two halves of the denominator, so the screen can show the COMPOSITION of the
        # production (which is separable) without publishing two ratios (which are not).
        "productionExtractive": soma("pevs") if completa else None,
        "productionCrop": soma("pam") if completa else None,
        "productionByTable": (
            {t: soma(tabela=t) for t in _tabelas(componentes)} if completa else None
        ),
        "exportV": te,
        "coefPct": _coeficiente(exportado, tp, completa),
    }


def _fob_price_by_year(ncms: tuple, uf_codes: tuple = ()) -> dict[int, seam_base.PricedYear]:
    """FOB export unit price (US$/kg) per year, over the shipments that carry BOTH a value
    and a net weight. A year with no such shipment has no FOB price and is left out, as the
    price spread has always done (its years are those with both prices).

    Empty ``ncms`` returns ``{}`` WITHOUT querying, like the gate side: to the reader an empty
    list means the whole banco, which is ``exp_price``'s question, never an agrupamento's.
    """
    if not ncms:
        return {}
    return {
        y: p
        for y, p in seam_base._export_price_by_year(ncms, uf_codes).items()
        if p.price is not None
    }


class _GateHalves(NamedTuple):
    """One production banco's year: the price halves of its mass track and its whole value."""

    priced_value: float | None  # US$ of the rows with a value AND a mass
    priced_qty: float | None  # t, of the same rows
    total_value: float | None  # US$ of every row: the base of the coverage


def _gate_value_qty_by_year(
    banco: str, codes: tuple, uf_codes: tuple = (), tabela: str | None = None
) -> dict:
    """``{year: _GateHalves}`` for ONE production banco, in declared US$ and tonnes.

    The halves are the mass track's ``priced_value_mass`` / ``priced_qty_mass``
    (``sql._priced_sums``): per product and year, the value and the quantity of the rows that
    carry both, so they are absent together, and the two sums below cover the same products.
    Until v1.108.13 this read ``total_value`` and ``total_qty_native``, each over its own
    rows. The price spread only runs for an all-mass agrupamento (``_is_mass_basis``), so the
    mass track is the whole production side, and its ``qty_base`` is in tonnes.

    ``tabela`` pins ONE SIDRA table, for a multi-table banco (PEVS): the codes are then read
    in that table alone. ``None`` reads every table of the banco, which for PAM is its one
    table, so its read is the one it always was.

    Empty ``codes`` returns ``{}`` WITHOUT querying: an empty list means "no filter" further
    down, and querying so would sum the WHOLE banco — the defect v1.60.0 fixed (see
    :func:`price_spread`).
    """
    if not codes:
        return {}
    pino = {} if tabela is None else {"tabela": tabela}
    pts = gateway.fetch_product_timeseries(
        banco, codes=codes, value_column="val_yearfx_usd", uf_codes=uf_codes, **pino
    )
    if pts is None or pts.empty:
        return {}
    # `min_count=1`: the sum of a group that is ENTIRELY absent is absent, not zero. Pandas
    # returns 0.0 there by default, and a 0.0 cannot be told from a measured zero — the
    # absence would die here, before any guard downstream could see it.
    g = pts.groupby("reference_year").agg(
        v=("priced_value_mass", lambda col: col.sum(min_count=1)),
        q=("priced_qty_mass", lambda col: col.sum(min_count=1)),
        total=("total_value", lambda col: col.sum(min_count=1)),
    )
    return {int(y): _GateHalves(row.v, row.q, row.total) for y, row in g.iterrows()}


def _gate_price_by_year(
    pevs: tuple, pam_codes: tuple, uf_codes: tuple = ()
) -> dict[int, seam_base.PricedYear]:
    """Implied farm-gate price (US$/kg) = value ÷ (quantity × 1000), per year.

    Sums BOTH IBGE production surveys — native extraction (PEVS) and planted crop (PAM) —
    for the same reason as the export coefficient: the other side of the comparison is the
    customs FOB price, which cannot tell the productive origin apart. What is summed is the
    value and the quantity, with the division afterwards: averaging the two prices answers
    another question.

    ``pevs`` is the agrupamento's ``(code, tabela)`` pairs (:func:`seam_base._code_tables`):
    PEVS is read one table at a time, each with only the codes the catalog registers in it.
    Until v1.108.65 it took the codes alone and read them in both tables, so a code
    registered in the extração (289) would also have summed the silvicultura's (291) rows
    under the same code. ``pam_codes`` are codes: PAM has one table (5457).
    """
    por_tabela: dict[str, list[str]] = {}
    for code, tabela in pevs:
        por_tabela.setdefault(tabela, []).append(code)
    partes = [
        _gate_value_qty_by_year("ibge_pevs", tuple(codes), uf_codes, tabela)
        for tabela, codes in sorted(por_tabela.items())
    ]
    partes.append(_gate_value_qty_by_year("ibge_pam", pam_codes, uf_codes))
    out = {}
    for y in set().union(*partes):
        surveys = [s for s in (p.get(y) for p in partes) if s is not None]
        # Each part (a PEVS table, or PAM) enters with BOTH halves or with NEITHER. Since
        # v1.108.13 the halves are absent together by construction (one condition in the
        # SQL); the pairing stays as the defense of the sum ACROSS parts, which
        # `(ve or 0) + (vc or 0)` over `(qe or 0) + (qc or 0)` once broke: a survey with a
        # quantity and no value entered with 0 above and its whole quantity below, and the
        # result was a price diluted by production nobody priced. `_finite` refuses None and
        # NaN at once — pandas returns NaN for a year whose value does not exist, and
        # `NaN is not None` is true.
        pairs = [
            (fv, fq)
            for s in surveys
            for fv, fq in [(measures._finite(s.priced_value), measures._finite(s.priced_qty))]
            if fv is not None and fq is not None
        ]
        totals = [t for s in surveys if (t := measures._finite(s.total_value)) is not None]
        if not pairs:
            out[y] = seam_base.PricedYear(None, None, sum(totals) if totals else None)
            continue
        priced_value = sum(v for v, _ in pairs)
        out[y] = seam_base.PricedYear(
            measures.ratio_present(priced_value, sum(q for _, q in pairs) * 1000),
            priced_value,
            sum(totals) if totals else None,
        )
    return out


# The materiality floor of the FOB price in a UF scope (v1.108.40), in kg, the unit of the
# weight behind the price. A UF's FOB price divides what the UF exported by what it weighed,
# and over a few kilos that is a sample, not a price: soja in Pernambuco, 2021, was 2 kg for
# US$ 276, US$ 138/kg against US$ 0,37/kg at the farm gate, a multiplier of 372.
#
# Measured on prod 2026-12-04 over the 4,118 UF-years with a FOB price in the 12 agrupamentos
# the view offers, taking the distance to Brazil's FOB in the same agrupamento-year as the
# noise. Beyond 5× of it: 48.6% of the prices over 1–10 kg, 22.7% over 100 kg–1 t, 8.1% over
# 10–100 t, 3.7% over 100 t–1 mil t, 0.4% over 1–10 mil t, none above. The noise falls with
# the base and has no knee, so the absolute half takes the bar the partner price already
# uses for the same question (serializers._PARTNER_PRICE_FLOOR, 100 t); above it the largest
# distance is 8.4×, against 301.6× below.
#
# The relative half keeps a UF that is small in kilos but large in its agrupamento's export:
# Brazil exports a median 74 t of açaí a year, and 100 t alone would empty the view for it.
# Below 100 t, the share beyond 5× falls from 27.2% (under 0.01% of Brazil's weight) and
# 12.9% (0.01–0.03%) to 5.4% (0.03–0.1%) and settles from 0.1% on, at 2.5–6.4% in every band
# up to 100%: what remains there are steady levels of another product mix (açaí from Amapá at
# US$ 0.75–1.60/kg for six years), not small bases. Hence 0.1%.
#
# Effect, same measurement: of the 3,265 UF-years with both prices, 882 leave the series; in
# 50 of the 223 agrupamento × UF scopes every year does. Multipliers above 20× go from 109 to
# 19, and the largest left (44×, limão, RN, 2001) comes from the farm-gate side. On the
# national scope nothing changes: Brazil is 100% of itself.
_FOB_PRICE_FLOOR = {"min_abs": 1e5, "min_share": 1e-3}


def _fob_floor(
    ncms: tuple, uf_codes: tuple, fob: dict[int, seam_base.PricedYear], years: list[int]
) -> tuple[list[int], list[dict]]:
    """``years`` split by the materiality floor of the FOB price (:data:`_FOB_PRICE_FLOOR`):
    the years whose price stands on a material export base, and the ones left out, each
    with the weight behind its price and its share of Brazil's export of the year, for the
    screen to name (``belowFloor``). The national read is the same memoized query the view
    makes on the Brasil scope.
    """
    if not uf_codes:
        # Brazil is the whole: its share of itself is 100%, so the relative test passes every
        # year by definition. Said here instead of left to the data: no read, nothing to name.
        return years, []
    national = _fob_price_by_year(ncms)
    # Every year here has a FOB price (`_fob_price_by_year` keeps only those), so a positive
    # weight stands behind each. Shipments weighed at 0 kg add their zero to it, as they add
    # their value to the price (v1.108.13: a weight under half a kilo, not an absent one).
    rows = [
        {
            "y": y,
            "weightKg": fob[y].priced_qty,
            "nationalKg": national[y].priced_qty if y in national else None,
        }
        for y in years
    ]
    kept, dropped = measures.materiality_floor_against_whole(
        rows, "weightKg", "nationalKg", **_FOB_PRICE_FLOOR
    )
    return [r["y"] for r in kept], [
        {
            "y": r["y"],
            "weightKg": r["weightKg"],
            "share": measures.ratio_present(r["weightKg"], r["nationalKg"]),
        }
        for r in dropped
    ]


def price_spread(agrupamento_id: str | None, uf_codes: tuple = ()) -> dict:
    """Farm-gate implied price (IBGE, US$/kg) vs FOB export price (COMEX, US$/kg).

    The porteira side sums the TWO production surveys (PEVS extração + PAM lavoura),
    because the FOB side does not tell the productive origin apart — the same reason as the
    export coefficient.

    ``uf_codes`` optionally narrows BOTH sides to the same origin UF(s) — the
    porteira-vs-FOB spread for a single state (cross-source per-UF scoping). There a year
    whose FOB price stands on a trickle of exports leaves the series and is returned in
    ``belowFloor`` (:data:`_FOB_PRICE_FLOOR`)."""
    if not _is_mass_basis(agrupamento_id):
        # Gate price = production value ÷ production mass; for a volume agrupamento that is US$/m³,
        # not the US$/kg of the FOB price — the spread would be invalid.
        return {"unit": "US$/kg", "incompatible": True, "series": []}
    ncms = seam_base._codes(agrupamento_id, "comex")
    if agrupamento_id and not ncms:
        # No NCM codes for this commodity: empty payload, never the unscoped
        # ALL-commodities FOB price (empty codes mean "no filter" to the reader).
        return {"unit": "US$/kg", "series": []}
    # PEVS with the table of each code, read only there (v1.108.65); PAM has one table.
    pevs = seam_base._code_tables(agrupamento_id, "pevs")
    pam_codes = seam_base._codes(agrupamento_id, "pam")
    if agrupamento_id and not (pevs or pam_codes):
        # The SAME care on the production side, which was missing. The FOB side was guarded and the
        # farm-gate side was not: an agrupamento with no production codes read the WHOLE BANCO and
        # published the implicit price of all of PEVS as if it were that produto's. Measured in
        # production 2026-09-07: soja and milho showed the SAME "preço de porteira" (US$ 0,019/kg in
        # 2020), because neither had a PEVS side — and from that came a markup of 18,85× for soja,
        # an entirely fabricated number.
        return {"unit": "US$/kg", "series": []}
    fob = _fob_price_by_year(ncms, uf_codes)
    gate = _gate_price_by_year(pevs, pam_codes, uf_codes)
    years, below_floor = _fob_floor(ncms, uf_codes, fob, sorted(set(fob) & set(gate)))
    series = [
        {
            "y": y,
            "fob": fob[y].price,
            "gate": gate[y].price,
            # Both can be None since prices started to preserve absence: without both sides there is
            # no difference or multiple to declare.
            "spread": (
                None
                if fob[y].price is None or gate[y].price is None
                else fob[y].price - gate[y].price
            ),
            "markup": measures.ratio_present(fob[y].price, gate[y].price),
            # The share of each side's value that stands behind its price (v1.108.13). Each
            # price divides the halves of the same rows; this is how much of the value those
            # rows hold, and the screen names the years below window.PRICED_SHARE_MIN.
            "fobPricedShare": measures.ratio_present(fob[y].priced_value, fob[y].total_value),
            "gatePricedShare": measures.ratio_present(gate[y].priced_value, gate[y].total_value),
        }
        for y in years
    ]
    return {"unit": "US$/kg", "series": series, "belowFloor": below_floor}


def trade_mirror(agrupamento_id: str | None) -> dict:
    """The same BR exports seen by MDIC (COMEX) vs UN Comtrade (reporter = Brazil)."""
    comex_codes = seam_base._codes(agrupamento_id, "comex")
    comtrade_codes = seam_base._codes(agrupamento_id, "comtrade")
    if agrupamento_id and not (comex_codes and comtrade_codes):
        # Missing codes for one side: empty payload, never a "mirror" of the
        # unscoped ALL-commodities totals (empty codes mean "no filter").
        return {"unit": "US$ bi", "series": [], "discrepancy": []}
    mdic = {y: v / 1e9 for y, v in seam_base._xyear("mdic_comex:exp_value", comex_codes).items()}
    comtrade = {
        y: v / 1e9 for y, v in seam_base._xyear("un_comtrade:exp_value", comtrade_codes).items()
    }
    # Third line: every OTHER country's declaration of what it imported FROM Brazil
    # (partner = Brazil on import rows) — the mirror view's "Reportado pelos parceiros".
    partners = {
        y: v / 1e9 for y, v in seam_base._xyear("un_comtrade:partner_exp", comtrade_codes).items()
    }
    years = sorted(set(mdic) & set(comtrade))
    # The PARTNERS line is the sum of third-party declarations, and they lag 1–2 years: in the most
    # recent year it drops because a reporter is missing, not because trade fell. Measured in
    # production 2026-09-08: 2025 carried US$ 21,3 bi from partners against US$ 63,2 bi from the
    # MDIC — a third, drawn as a collapse beside two complete lines. Beyond the ceiling the line is
    # ABSENT (a gap in the chart), not zeroed. It is the same ceiling market_share already applied,
    # in the neighbouring view.
    cap = _world_latest_complete_year()
    series = [
        {
            "y": y,
            "mdic": mdic[y],
            "comtrade": comtrade[y],
            "partners": partners.get(y) if cap is None or y <= cap else None,
        }
        for y in years
    ]
    discrepancy = [
        {
            "y": d["y"],
            # `or 1` masked the denominator: in a year when NEITHER source has data, the divergence
            # came out 0% — which reads as "the sources agree perfectly" about a year nobody
            # measured.
            "v": measures.pct_present(
                abs(d["mdic"] - d["comtrade"]), (d["mdic"] + d["comtrade"]) / 2
            ),
        }
        for d in series
    ]
    return {"unit": "US$ bi", "series": series, "discrepancy": discrepancy}
