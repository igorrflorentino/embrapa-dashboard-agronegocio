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

from . import measures

logger = logging.getLogger(__name__)

# Banco id → the BFF source key (they already align by construction).
_LIVE_SOURCES = {"ibge_pevs", "ibge_pam", "ibge_ppm", "mdic_comex", "un_comtrade"}


def banco_coverage(banco_id: str) -> list[int] | None:
    """The banco's served year span, ``[first, last]``, as ``gold_source_metadata`` states it.

    The window of every cross-source series starts here, and the SPA reads the SAME row
    through ``/api/source-meta`` to choose the window the Cruzamento de fontes opens on, so
    the two sides cannot disagree. Until v1.108.40 each cross metric carried a literal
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
    # F7 visibility gate: exclude commodities a researcher marked "indisponível" so the
    # cross-source picker AGREES with the (gated) per-banco pickers. Same single source of
    # truth as the dbt marts + gateway readers — dim_produto_visibility — never re-derived
    # in Python. gold_produto_agrupamento.source is already the short token (pevs/comex/
    # comtrade), matching the view. A no-op today (nothing hidden); the admin/orphan readers
    # are intentionally NOT gated (they must still see hidden-but-active rows).
    s = get_settings()
    fqn = sqlbuild.table_ref(s, "bq_gold_dataset", "gold_produto_agrupamento")
    vis = sqlbuild.table_ref(s, "bq_gold_dataset", "dim_produto_visibility")
    sql = (
        f"select x.agrupamento_id, x.agrupamento_nome, x.source, x.code from `{fqn}` x "
        f"where not exists (select 1 from `{vis}` v "
        f"where v.source = x.source and x.code = v.code)"
    )
    return gateway.run_query(sql, [])


@cache.memoize()
def produto_catalog() -> dict:
    """agrupamento_id -> {id, name, pevs[], comex[], comtrade[]} from the crosswalk.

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
            | {src: [] for src in sqlbuild.GOLD_CODE_SOURCES},
        )
        c.setdefault(r.source, []).append(str(r.code))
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
    is safe: every cross-source view names the source it wants (the export coefficient
    asks 'pevs', market share asks 'comex'/'comtrade'), so nothing ever sums across
    production sources implicitly. ``.get`` rather than ``[]``: an unknown source
    returns "no codes" instead of 500-ing the view."""
    c = produto_catalog().get(agrupamento_id) if agrupamento_id else None
    return tuple(c.get(source, ())) if c else ()


def _xyear(metric: str, codes: tuple, uf_codes: tuple = ()) -> dict:
    """{year: raw value} from the gateway cross reader for a metric, scoped to codes.

    ``uf_codes`` optionally narrows to origin UFs (cross-source per-UF scoping); it
    only affects COMEX metrics — the gateway drops it for COMTRADE (no UF column).

    A year whose value is absent is LEFT OUT of the map, never stored as 0. Every caller
    intersects year sets or reads with ``.get``, so a missing key becomes a gap in the chart
    and a refused ratio. The old ``or 0`` coercion turned it into a 0 before the division,
    and the market share of that year would have read 0%. No year is absent today (the annual
    sums of value and weight are never NULL in COMEX/COMTRADE), which is immunity by DATA;
    this makes it hold by construction."""
    df = gateway.fetch_cross_series(metric, codes=codes, uf_codes=uf_codes)
    out = {int(r.reference_year): measures.present(r.value) for r in df.itertuples()}
    return {y: v for y, v in out.items() if v is not None}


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
    US$ — the column the ``exp_value`` series beside it reads. Keyed on normalized tuples, like
    the gateway's cross reader.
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


def _export_price_by_year(
    codes: tuple = (),
    uf_codes: tuple = (),
    year_start: int | None = None,
    year_end: int | None = None,
) -> dict[int, PricedYear]:
    """``{year: PricedYear}`` for the COMEX export price in US$/kg — the FOB side of Preço:
    porteira vs. FOB, the ``exp_price`` series of Cruzamento entre fontes and the price per
    industrialization level of Valor agregado, whose value and weight come from the same read.

    ``codes`` narrows to an agrupamento's NCMs; empty means the WHOLE banco, which is what
    ``exp_price`` asks for and what a price-spread caller must never pass by accident (its
    own guard, ``tests/test_cross_empty_codes_guard.py``).
    """
    df = _export_price_halves(tuple(codes), tuple(uf_codes), year_start, year_end)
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
