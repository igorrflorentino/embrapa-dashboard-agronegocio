"""Shared primitives for the seam layer.

Low-level helpers used by BOTH the cross-source analytics (``seam_cross``) and the
attribute-engineering readers (``seam_attribute_engineering``): the live-source set
and the commodity crosswalk toolkit (catalog, per-source code lookup, per-metric
yearly points). Kept in their own module so the two analytic modules depend only on
this base — never on each other or on ``seam`` — which keeps the import graph a clean
DAG (base ← {cross, attributes} ← seam) with no cycles. ``seam`` re-exports these so
``seam.produto_catalog`` / ``seam._xyear`` etc. stay available to callers + tests.

The crosswalk/catalog reads are memoized with the SAME flask-caching TTL the
gateway mart reads use (CACHE_DEFAULT_TIMEOUT) — NOT functools.lru_cache: the
crosswalk and the Gold families it joins are rebuilt by the nightly dbt run, so a
long-lived Cloud Run instance must converge to the fresh catalog within the TTL
instead of serving a stale one for its whole process lifetime.
"""

from __future__ import annotations

import logging
from typing import NamedTuple

import pandas as pd

from embrapa_dashboard.config import get_settings
from embrapa_dashboard.serving import gateway
from embrapa_dashboard.serving import sql as sqlbuild
from embrapa_dashboard.serving.cache import cache

from . import comex_period, measures

logger = logging.getLogger(__name__)

# Banco id → the BFF source key (they already align by construction).
_LIVE_SOURCES = {"ibge_pevs", "ibge_pam", "ibge_ppm", "mdic_comex", "un_comtrade"}


def banco_coverage(banco_id: str) -> list[int] | None:
    """The banco's served year span, ``[first, last]``, as ``gold_source_metadata`` states it.

    The window of every cross-source series starts here, and the SPA reads the SAME row
    through ``/api/source-meta`` to choose the window the Cruzamento de fontes opens on, so
    the two sides cannot disagree. Until v1.108.42 each cross metric carried a literal
    ``years`` pair in both registries instead, and the literals froze at the year someone
    wrote them: COMEX stopped at 2024 with 2025 complete in Gold, COMTRADE read 1989–2024
    here and 2000–2025 in the SPA, and the world exports read 2022–2023.

    The last year may be PARTIAL (COMEX publishes month by month): it stays in the span, and
    the screen marks it from the same ``/api/source-meta`` completeness fields. ``None`` when
    the banco is not live or has no metadata row (an empty source emits none), so a caller
    refuses instead of inventing a window. The memoized read is the one ``seam.source_meta``
    makes, so a screen that already loaded the banco's provenance pays no extra query.
    """
    if banco_id not in _LIVE_SOURCES:
        return None
    df = gateway.fetch_source_metadata(source=banco_id)
    if df is None or df.empty:
        return None
    row = df.iloc[0]
    try:
        return [int(row["year_start"]), int(row["year_end"])]
    except (KeyError, TypeError, ValueError):
        return None


@cache.memoize()
def _crosswalk_df() -> pd.DataFrame:
    """The agrupamento bridge, one row per produto, the trio (source, code, tabela), minus
    the produtos a researcher marked "indisponível" (the F7 visibility gate).

    The gate is ``sqlbuild.visibility_clause``, the predicate of the gateway's direct-Gold
    readers and the mirror of the dbt ``hidden_code_predicate`` macro, so the cross-source
    picker hides exactly what the per-banco pickers hide. The clause names ONE source, so the
    bridge is read one source at a time and the parts are unioned: ``GOLD_CODE_SOURCES`` holds
    the bridge's five sources, the ``accepted_values`` of ``gold_produto_agrupamento.source``.
    Two column scopings make the reuse exact. The code goes in qualified (``x.code``), because
    the gate's subselect exposes a ``code`` of its own. The clause's unqualified ``tabela`` can
    only resolve to the bridge row's, because the subselect renames its own to ``_vis_tabela``.
    So in a multi-table banco (pevs, ppm) hiding one half of a code leaves the other half in
    the catalog, and a gate row with no table hides both.

    Until v1.108.65 this read wrote a gate of its own, on the pair (source, code), and did not
    select the table: hiding the extração half of a code would have taken its silvicultura
    half out of the cross-source catalog too. The admin and orphan readers stay ungated on
    purpose: they must still see a hidden-but-active produto.
    """
    s = get_settings()
    fqn = sqlbuild.table_ref(s, "bq_gold_dataset", "gold_produto_agrupamento")
    sql = " union all ".join(
        "select x.agrupamento_id, x.agrupamento_nome, x.source, x.code, x.tabela "
        f"from `{fqn}` x where x.source = '{src}' "
        f"and {sqlbuild.visibility_clause(s, src, 'x.code')}"
        for src in sqlbuild.GOLD_CODE_SOURCES
    )
    return gateway.run_query(sql, [])


# The SIDRA tables of each catalog code, per source: ``{source: {code: [tabela, ...]}}``. A
# produto is (banco, tabela, código), and in a multi-table banco (pevs, ppm) one code could
# name a produto in each table, so a code list cannot say which table to read. Kept in the
# SAME memoized entry as the code lists, so a code and its tables always come from one read
# of the bridge. ``/api/catalog`` leaves it out (``seam_cross.produto_catalog_with_family``),
# so the payload keeps its shape.
_TABELAS = "_tabelas"


@cache.memoize()
def produto_catalog() -> dict:
    """agrupamento_id -> {id, name, <source>: [code, ...] for every source, _tabelas}.

    Each code is listed ONCE per source, and ``_tabelas`` (:data:`_TABELAS`) holds the SIDRA
    tables it is registered in. Until v1.108.65 the list had one entry per bridge ROW, so a
    code registered in both tables of a banco for the same agrupamento came twice, and a
    reader given the list read it twice.

    A crosswalk row whose agrupamento_id is NULL (a catalog entry saved without an
    agrupamento) is SKIPPED: it has no cross-source identity to key on, and a NaN
    id would become a float dict key that 500s the WHOLE /api/catalog response —
    the JSON provider's sort_keys can't order float against str keys, so one
    malformed row would take down every cross-source view. Skipping keeps the
    endpoint resilient; the row is logged so the bad catalog entry stays visible.
    """
    cat: dict = {}
    skipped: list[str] = []
    for r in _crosswalk_df().itertuples():
        if pd.isna(r.agrupamento_id):
            skipped.append(f"{r.source}:{r.code}")
            continue
        # Buckets are derived from sqlbuild.GOLD_CODE_SOURCES, never hand-listed: this
        # line used to be `c[r.source].append(...)` over a literal pevs/comex/comtrade
        # dict, so the day a new source entered the crosswalk it would KeyError and take
        # down every cross-source view. Deriving them means adding a banco to the bridge
        # can no longer break this, and every agrupamento carries an (empty) list for
        # every source, so callers can index without guarding.
        c = cat.setdefault(
            r.agrupamento_id,
            {"id": r.agrupamento_id, "name": r.agrupamento_nome}
            | {src: [] for src in sqlbuild.GOLD_CODE_SOURCES}
            | {_TABELAS: {}},
        )
        code = str(r.code)
        codes = c.setdefault(r.source, [])
        if code not in codes:
            codes.append(code)
        tabelas = c[_TABELAS].setdefault(r.source, {}).setdefault(code, [])
        # A missing table is left out, never written down as the text "nan" or "None": the
        # code then has no table and _code_tables refuses it, instead of every reader
        # filtering on a table that does not exist and finding nothing.
        if pd.notna(r.tabela) and str(r.tabela) and str(r.tabela) not in tabelas:
            tabelas.append(str(r.tabela))
    if skipped:
        logger.warning(
            "produto_catalog: skipped %d crosswalk row(s) with NULL agrupamento_id "
            "(catalog entry saved without an agrupamento): %s",
            len(skipped),
            ", ".join(sorted(skipped)),
        )
    return cat


def _codes(agrupamento_id: str | None, source: str) -> tuple:
    """The agrupamento's codes for ONE source — the reason adding a banco to the bridge
    is safe: every cross-source view names the source it wants (the export coefficient and
    the price spread ask 'pevs' and 'pam', market share asks 'comex'/'comtrade'), so nothing
    ever sums across sources implicitly. ``.get`` rather than ``[]``: an unknown source
    returns "no codes" instead of 500-ing the view.

    A code alone identifies a produto only in a single-table banco (pam, comex, comtrade). A
    reader that queries PEVS or PPM by these codes reads every table of the banco: it takes
    :func:`_code_tables` instead."""
    c = produto_catalog().get(agrupamento_id) if agrupamento_id else None
    return tuple(c.get(source, ())) if c else ()


def _code_tables(agrupamento_id: str | None, source: str) -> tuple[tuple[str, str], ...]:
    """The agrupamento's ``(code, tabela)`` pairs for ONE source: each code with every SIDRA
    table the catalog registers it in, in the order of :func:`_codes`, its tables sorted.

    This is what a reader of a multi-table banco needs (pevs 289/291, ppm 3939/74): the same
    code could be extração in one table and silvicultura in the other, with different
    agrupamentos, or registered in one table only. Reading the code without its table sums
    both halves under the agrupamento that registered one.

    Empty when the agrupamento has no code in the source, exactly like :func:`_codes`, so the
    "empty list = no filter" guard of the callers holds for both. Raises ``RuntimeError`` when
    a code has no table: the bridge's ``tabela`` is ``not_null``, so only a catalog built by
    hand can get here, and reading such a code would sum every table of the banco. Not a
    ``ValueError``: ``routes`` answers that one with a 400 that shows its text to the
    researcher as a fault of the request, while this is a fault of the server, which the 500
    handler logs and words in Portuguese.
    """
    # ONE read of the catalog for the codes and their tables, never two that a cache
    # refresh could fall between.
    c = produto_catalog().get(agrupamento_id) if agrupamento_id else None
    codes = tuple(c.get(source, ())) if c else ()
    if not codes:
        return ()
    tabelas = (c.get(_TABELAS) or {}).get(source) or {}
    sem_tabela = [code for code in codes if not tabelas.get(code)]
    if sem_tabela:
        raise RuntimeError(
            f"catalog code(s) {sem_tabela} of {agrupamento_id!r} in {source!r} have no table: "
            "a produto is (banco, tabela, código), and a code read without its table sums "
            "every table of the banco"
        )
    return tuple((code, t) for code in codes for t in sorted(tabelas[code]))


def _xyear(metric: str, codes: tuple, uf_codes: tuple = ()) -> dict:
    """{year: raw value} from the gateway cross reader for a metric, scoped to codes.

    ``uf_codes`` optionally narrows to origin UFs (cross-source per-UF scoping); it
    only affects COMEX metrics — the gateway drops it for COMTRADE (no UF column).

    A year whose value is absent is LEFT OUT of the map, never stored as 0. Every caller
    intersects year sets or reads with ``.get``, so a missing key becomes a gap in the chart
    and a refused ratio. The old ``or 0`` coercion turned it into a 0 before the division,
    and the market share of that year would have read 0%. No year is absent today (the annual
    sums of value and weight are never NULL in COMEX/COMTRADE), which is immunity by DATA;
    this makes it hold by construction.

    The column is the metric's OWN, the declared US$ (or the weight), named here because the
    reader also serves a corrected one (v1.108.44). Every caller compares within one year:
    market share and the export coefficient divide two series of the same year, and the trade
    mirror sets two declarations of the same year side by side, so inflation cancels. Only the
    Cruzamento entre fontes, which compares years, reads the trade corrected (``seam_cross``).

    A COMEX metric follows the single zero rule (:func:`_xyear_census`): a year with no row
    inside the period of ``codes``, with no hidden code holding a cell of its origins, is 0."""
    return _xyear_census(metric, codes, uf_codes).values


class XYear(NamedTuple):
    """A cross metric's annual series under the single zero rule of COMEX (``comex_period``).

    ``values`` is :func:`_xyear`'s map; ``zeros`` the years the rule wrote as 0 there (no
    row, inside the period of the codes, no guarded cell among the origins); ``census`` says
    whether the rule ruled the read: a COMEX metric, with both of its readers up. A caller
    that must tell a written zero from an operation of 0 kg reads ``zeros``; one that must
    keep its own reading where the rule is off reads ``census``. ``guarded`` are the years the
    guard alone keeps out of ``values`` (no row, inside the period, a hidden code holding a
    cell of the origins: ``comex_period.guarded_gap_years``), for a caller that names them."""

    values: dict
    zeros: frozenset
    census: bool
    guarded: frozenset = frozenset()


# The default of :func:`_xyear_census`'s ``rule``: load the rule there. ``None`` is a rule
# already known to be off, which reads the series without it.
_CARREGAR_REGRA = object()


def _xyear_census(
    metric: str, codes: tuple, uf_codes: tuple = (), *, rule: object = _CARREGAR_REGRA
) -> XYear:
    """:func:`_xyear`, with the years the zero rule wrote (:class:`XYear`).

    A year with rows whose sum is NULL keeps out of ``values`` (a gap of the convention, not a
    zero), and so does a year outside the period, or one in which a hidden code of the
    agrupamento has a cell among ``uf_codes`` (any origin, nationally). COMTRADE has no rule.

    The rule is loaded FIRST, and ONCE: ``values``, ``zeros``, ``census`` and ``guarded`` come
    from the same load. A caller that needs both a series and the years the rule wrote in it
    reads them from ONE call: two calls load the rule twice, and a load that failed between them
    (a failure is not cached) gave zeros of the rule beside ``census`` False. A caller that
    reads several series of one view passes the rule it loaded (``rule``; None when it is off),
    so that every series of the view follows the same one."""
    flow = gateway.comex_cross_flow(metric)
    if rule is _CARREGAR_REGRA:
        rule = comex_period.load() if flow else None
    df = gateway.fetch_cross_series(
        metric, codes=codes, uf_codes=uf_codes, value_column=gateway.cross_value_column(metric)
    )
    out = {int(r.reference_year): measures.present(r.value) for r in df.itertuples()}
    values = {y: v for y, v in out.items() if v is not None}
    if not flow or rule is None:
        return XYear(values, frozenset(), False)
    zeros = comex_period.zero_years(rule, codes, flow, out, uf_codes=uf_codes)
    guarded = comex_period.guarded_gap_years(rule, codes, flow, out, uf_codes=uf_codes)
    return XYear(
        {**values, **dict.fromkeys(zeros, 0.0)}, frozenset(zeros), True, frozenset(guarded)
    )


class PricedYear(NamedTuple):
    """One year of a price whose two halves add the SAME rows (``sql._priced_pair``).

    ``price`` is ``priced_value ÷ priced_qty`` in the caller's unit. ``priced_value ÷
    total_value`` is the share of the year's value that stands behind it: the coverage a
    screen names when it falls short (``pricedShare``). Each is None when absent: a year in
    which no row carries both measures has no price, never a price of 0.

    ``priced_qty`` is the base of the price in the reader's own unit (kg for COMEX): what a
    materiality floor measures (v1.108.40). ``total_qty`` is the year's whole quantity, over
    its own rows: a total to show beside the value, never a half of the price. Both are
    filled by the export reader; the farm-gate side, which needs neither, leaves them None.
    """

    price: float | None
    priced_value: float | None
    total_value: float | None
    priced_qty: float | None = None
    total_qty: float | None = None


@cache.memoize()
def _export_price_halves(
    codes: tuple, uf_codes: tuple, year_start: int | None, year_end: int | None
) -> pd.DataFrame:
    """Per year, the COMEX export value and weight and the two halves of their price (US$ ÷ kg)
    over the same shipments: ``total_value``, ``total_qty``, ``priced_value``, ``priced_qty``
    (``sql.cross_price_annual``).

    The export price used to divide two separate cross series, ``exp_value`` ÷ ``exp_weight``,
    each adding its own rows, so a shipment with a value and no net weight entered the
    numerator alone and raised the price by its value. No COMEX row lacks a weight today
    (measured on prod 2026-11-23, every year and both flows), which is immunity by DATA; one
    query over the pair makes it hold by construction.

    The declared US$ is the convention of both prices built on this read, by design: each is
    compared within its own year, where inflation cancels, and customs only exists in declared
    US$. The Cruzamento entre fontes, which compares YEARS, reads the same halves corrected by
    the US CPI-U instead (:func:`_export_price_halves_cpi`, v1.108.44). Keyed on normalized
    tuples, like the gateway's cross reader.
    """
    settings = get_settings()
    table = sqlbuild.table_ref(settings, "bq_serving_dataset", "serving_comex_annual")
    sql, params = sqlbuild.cross_price_annual(
        table,
        value_column="val_yearfx_usd",
        qty_column="net_weight_kg",
        flow="export",
        code_column="ncm_code",
        codes=codes,
        year_start=year_start,
        year_end=year_end,
        uf_codes=uf_codes,
    )
    return gateway.run_query(sql, params)


@cache.memoize()
def _export_price_halves_cpi(
    uf_codes: tuple, year_start: int | None, year_end: int | None, price_base: bool
) -> pd.DataFrame:
    """The halves of :func:`_export_price_halves` for the WHOLE banco, with the value corrected
    by the US CPI-U: the export price of the Cruzamento entre fontes (v1.108.44).

    The Cruzamento compares years, and a dollar of 1997 is not one of 2025: decided on
    2026-12-05, every money series there is corrected by the index of its own currency (the
    trade by the CPI-U, the PEVS by the IPCA). The pair rule is the same SQL
    (``sql._priced_pair``): a shipment enters both halves only with its weight AND its corrected
    value, so a month whose CPI-U is not out yet leaves both halves, never one. What that leaves
    out of each year comes back in the declared US$ (``total_usd`` / ``unvalued_usd``), and the
    price base in the same select once the mart carries it (``price_base``, decided by the
    caller so the cache key holds it).
    """
    settings = get_settings()
    table = sqlbuild.table_ref(settings, "bq_serving_dataset", "serving_comex_annual")
    sql, params = sqlbuild.cross_price_annual(
        table,
        value_column="val_real_cpi_usd",
        qty_column="net_weight_kg",
        flow="export",
        code_column="ncm_code",
        year_start=year_start,
        year_end=year_end,
        uf_codes=uf_codes,
        price_base=price_base,
        coverage=True,
    )
    return gateway.run_query(sql, params)


def _export_price_cpi_frame(
    uf_codes: tuple = (), year_start: int | None = None, year_end: int | None = None
) -> pd.DataFrame:
    """The frame of :func:`_export_price_halves_cpi`, asking for the price base only once the
    COMEX mart carries it (``gateway.price_base_enabled`` fails closed: the app and the marts
    deploy in parallel)."""
    price_base = gateway.price_base_enabled("bq_serving_dataset", "serving_comex_annual")
    return _export_price_halves_cpi(tuple(uf_codes), year_start, year_end, price_base)


def _priced_years(df: pd.DataFrame) -> dict[int, PricedYear]:
    """``{year: PricedYear}`` from a frame of price halves (``sql.cross_price_annual``)."""
    return {
        int(r.reference_year): PricedYear(
            measures.ratio_present(r.priced_value, r.priced_qty),
            measures.present(r.priced_value),
            measures.present(r.total_value),
            measures.present(r.priced_qty),
            measures.present(r.total_qty),
        )
        for r in df.itertuples()
    }


def _export_price_by_year(
    codes: tuple = (),
    uf_codes: tuple = (),
    year_start: int | None = None,
    year_end: int | None = None,
) -> dict[int, PricedYear]:
    """``{year: PricedYear}`` for the COMEX export price in declared US$/kg — the FOB side of
    Preço: porteira vs. FOB and the price per industrialization level of Valor agregado, whose
    value and weight come from the same read. (The Cruzamento's ``exp_price`` reads the
    corrected halves: :func:`_export_price_cpi_frame`.)

    ``codes`` narrows to an agrupamento's NCMs; empty means the WHOLE banco, which a
    price-spread caller must never pass by accident (its own guard,
    ``tests/test_cross_empty_codes_guard.py``).
    """
    return _priced_years(_export_price_halves(tuple(codes), tuple(uf_codes), year_start, year_end))


# The column each banco's value is DECLARED in — it never goes missing, so asking which
# periods it cannot value would be a query that always answers "none".
_NATIVE_VALUE_COLUMN = {"mdic_comex": "val_yearfx_usd", "un_comtrade": "val_yearfx_usd"}


def _value_gap_rows(banco_id: str, value_col: str):
    """Where the active convention cannot value the banco's history (the snapshot's
    ``valueGap``), per period, unfiltered — or None when there is nothing to ask.

    COMEX month by month: its Gold deflates per month and the annual marts behind every
    view SUM the months, so the latest month before its index is ingested vanished inside
    a "2026" total (measured 2026-09-13; v1.79.0). Skipped while the monthly mart lacks the
    column (it deploys in parallel with the app; see monthly_data).

    The annual bancos year by year: IBGE and COMTRADE deflate by the MEAN of the year's
    monthly indices (v1.103.0; December's before), and only when the index covers its twelve
    months, so where the index series does not reach, the whole year has no corrected value —
    PAM and PPM have no R$ · IPCA, the first index offered for R$, in 1974–1979 (v1.80.0), and
    no IGP-M in 1974–1989 (the series starts in 1989-06).

    Global in both cases: a missing index nulls every row of its period, so the list holds
    for any product/UF/flow the browser selects.
    """
    if value_col == _NATIVE_VALUE_COLUMN.get(banco_id, "val_yearfx_brl"):
        return None
    if banco_id == "mdic_comex":
        if value_col not in gateway.fetch_comex_seasonality_columns():
            return None
        return gateway.fetch_comex_value_gap_by_month(value_column=value_col)
    return gateway.fetch_annual_value_gap(banco_id, value_column=value_col)


def _comex_years_without_value(value_col: str) -> set[int] | None:
    """The years in which ``value_col`` values no month of COMEX (the snapshot's ``valueGap``
    read, cached): a 0 there, in a month with no row or a year with none, would be a value the
    convention cannot give. Empty for the native US$, which values every row.

    None when the read fails: the years are then unknown, and a caller writes no new zero in a
    money series, as when a reader of the rule fails (data contract §3.9)."""
    try:
        gap = _value_gap_rows("mdic_comex", value_col)
    except Exception:
        logger.warning("comex zero rule: the years %s cannot value could not be read", value_col)
        return None
    if gap is None or gap.empty:
        return set()
    anos = pd.to_numeric(gap["reference_year"], errors="coerce")
    com = pd.to_numeric(gap["rows_with_value"], errors="coerce").fillna(0) > 0
    sem = pd.to_numeric(gap["rows_without_value"], errors="coerce").fillna(0) > 0
    valued = {int(y) for y in anos[com].dropna()}
    return {int(y) for y in anos[sem].dropna()} - valued
