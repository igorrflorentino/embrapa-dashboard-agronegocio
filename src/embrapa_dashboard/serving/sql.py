"""Parameterized BigQuery SQL builders for the serving marts.

Every builder returns ``(sql, params)`` where ``params`` is a list of
``bigquery`` query-parameter objects. The dashboard's callbacks pass user
filters straight through as ``@param`` bindings — never string-formatted into
the SQL — so a malicious filter value can't alter the query (no SQL injection).

The one value that *cannot* be a bind parameter is a column identifier (you
cannot parameterize an identifier in standard SQL). The measure a chart sums is
chosen by the UI, so it is validated against :data:`ALLOWED_VALUE_COLUMNS`
before being interpolated — an allowlist, not escaping.

Pure module: builds strings and parameter objects, performs no I/O.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from types import MappingProxyType

from google.cloud import bigquery

# Measures a chart may sum. Interpolated as an identifier (cannot be a bind
# param), so it MUST be validated against this allowlist first.
#
# EUR columns are served (the PEVS/PAM marts carry them — real BCB BRL/EUR
# series), so effective_value_column() resolves EUR server-side instead of
# falling back to BRL.
#
# The own-currency deflators (v1.82.0) are listed for their OWN currency only:
# val_real_cpi_usd and val_real_hicp_eur exist, val_real_cpi_brl and friends do not.
# That is the pairing rule made unforgeable at the only place that matters — an index
# may correct the money of the economy it measures and no other, so a convention that
# would ask for "the dollar's purchasing power, printed in reais" cannot be built.
ALLOWED_VALUE_COLUMNS = frozenset(
    {
        "val_yearfx_brl",
        "val_yearfx_usd",
        "val_yearfx_eur",
        "val_real_ipca_brl",
        "val_real_ipca_usd",
        "val_real_ipca_eur",
        "val_real_igpm_brl",
        "val_real_igpm_eur",
        "val_real_igpdi_brl",
        "val_real_igpdi_eur",
        "val_real_cpi_usd",
        "val_real_hicp_eur",
        "net_weight_kg",
        "qty_base",
    }
)


# ── The price base (v1.105.0) ─────────────────────────────────────────────────
# A deflated column is at the prices of ONE month: the latest month of its index when Gold
# was built (annual_deflation_ctes: val_real = val × I(latest) ÷ mean of the year's I). A
# CROSS column — a Brazilian index printed in a foreign currency — also converts at ONE PTAX
# day. Gold stamps both on every row (<index>_base_month, fx_<cur>_base_date) and the marts
# carry them; a reader that sums a deflated column reads them back with max() in the SAME
# select, so the date that labels a number comes from the very rows that made it — never from
# a second query a rebuild could have moved in between.
#
# A column absent from the month map has no base: a nominal value (val_yearfx_*) is at the
# prices of its own year, and a quantity has no price. The own-currency deflators (CPI-U for
# US$, HICP for €) have a month and no PTAX day — they convert at the rate of the period of
# record, or not at all where the source value is already US$.
PRICE_BASE_MONTH_COLUMN: Mapping[str, str] = MappingProxyType(
    {
        "val_real_ipca_brl": "ipca_base_month",
        "val_real_ipca_usd": "ipca_base_month",
        "val_real_ipca_eur": "ipca_base_month",
        "val_real_igpm_brl": "igpm_base_month",
        "val_real_igpm_eur": "igpm_base_month",
        "val_real_igpdi_brl": "igpdi_base_month",
        "val_real_igpdi_eur": "igpdi_base_month",
        "val_real_cpi_usd": "cpi_base_month",
        "val_real_hicp_eur": "hicp_base_month",
    }
)
PRICE_BASE_FX_COLUMN: Mapping[str, str] = MappingProxyType(
    {
        "val_real_ipca_usd": "fx_usd_base_date",
        "val_real_ipca_eur": "fx_eur_base_date",
        "val_real_igpm_eur": "fx_eur_base_date",
        "val_real_igpdi_eur": "fx_eur_base_date",
    }
)
# Every base column a table must carry before a reader may ask for one: Gold and the marts
# gained all seven in the same release, so a table with some but not all is a half-built one.
PRICE_BASE_COLUMNS = frozenset({*PRICE_BASE_MONTH_COLUMN.values(), *PRICE_BASE_FX_COLUMN.values()})


def _price_base_select(value_column: str, enabled: bool) -> str:
    """The price base of ``value_column`` as extra SELECT items, appended after the last one.

    ``price_base_month`` is the month whose prices the summed column is at, and
    ``price_base_fx_date`` the PTAX day a cross column converts at (NULL for an own-currency
    one). Both are constant across the table, so ``max()`` over any group returns that one
    value; the dbt test ``assert_price_base_single_valued`` guards that there IS only one.

    Returns "" — a query byte-identical to the one before v1.105.0 — when the caller did not
    ask (the gateway asks only once the table carries the columns: the app and the marts
    deploy in parallel) or when the column has no base (nominal, quantity).
    ``value_column`` is caller-validated against ALLOWED_VALUE_COLUMNS.

    Cost: one DATE column over the rows the query scans, two for a cross column. Measured by
    dry run on 2026-11-17 for a read of every year: +20.4 MB on serving_comtrade_annual,
    +0.1 to +1.1 MB on the other marts (mostly inside BigQuery's 10 MB per-query floor), and
    about +18% on the Gold-direct município readers (PAM 146.6 → 173.4 MB).
    """
    month = PRICE_BASE_MONTH_COLUMN.get(value_column)
    if not enabled or month is None:
        return ""
    fx = PRICE_BASE_FX_COLUMN.get(value_column)
    fx_expr = f"max({fx})" if fx else "cast(null as date)"
    return (
        f",\n            max({month}) as price_base_month,"
        f"\n            {fx_expr} as price_base_fx_date"
    )


def _source_rows_select(enabled: bool, *, gold: bool = False) -> str:
    """How many rows of the analytical base (Gold) each output row sums, as ``source_rows``.

    It backs the hero's "Linhas" counter (v1.108.9), which until then ESTIMATED the rows of
    a selection by multiplying independent shares of the banco's total: a basket of PAM's
    açaí over 1990–2000 read ~13 mil rows, and açaí has none before 2015. The count comes back
    from the same read that sums the series the screen draws, so it is the count of exactly
    those rows, under exactly those filters.

    Every annual mart already carries ``source_rows`` (``count(*)`` of the Gold rows folded
    into each mart row), so a mart read sums it; a Gold-direct read (``gold=True``, the
    município cube) counts its own rows, which reads no column at all.

    Returns "" (the query as it was) unless the caller asked. Cost, measured by dry run on
    2026-11-23 for a full mart: one INT64 column, +0.08 to +1.02 MB on the PEVS, PAM, PPM and
    COMEX marts (inside BigQuery's 10 MB per-query floor) and +20.4 MB on
    serving_comtrade_annual, whose rows are as fine as Gold's; nothing on the Gold-direct read.
    """
    if not enabled:
        return ""
    expr = "count(*)" if gold else "sum(source_rows)"
    return f",\n            {expr} as source_rows"


def table_ref(settings, dataset_attr: str, table: str) -> str:
    """Build a fully-qualified `project.dataset.table` reference from settings."""
    project = settings.gcp_project_id
    dataset = getattr(settings, dataset_attr)
    return f"{project}.{dataset}.{table}"


def _validate_column(column: str, allowed: frozenset[str], kind: str) -> str:
    """Guard an interpolated identifier against an allowlist.

    Measure / filter / dimension / product columns cannot be bind parameters, so
    an allowlist — not escaping — is what keeps each one injection-safe.
    """
    if column not in allowed:
        raise ValueError(
            f"Coluna {column!r} não permitida; use uma de: {', '.join(sorted(allowed))}."
        )
    return column


# ── The identity of a produto ─────────────────────────────────────────────────
# A produto is identified by BANCO + TABELA + CÓDIGO, not by banco + código. PEVS and PPM union TWO
# SIDRA tables under a single token (extração t289 × silvicultura t291; rebanho 3939 × produção
# animal 74), so banco+código does not tell the halves apart: one agrupamento, one visibility and
# one level would cover both, and the catalog-driven ingestion would silently lose the unmarked
# half.
#
# In the SINGLE-table bancos (comex, comtrade, pam) the column carries no information, and the
# `ifnull` collapses it into the sentinel — the new key is equivalent to the old one for them, which
# kept the migration neutral (234 active entries with either key).
#
# These fragments exist so they are NOT retyped: there were 16 `partition by` scattered over 5
# modules, and a key that changes in 15 places and stays in the 16th is the exact shape of the
# defect this project has had three times. `test_chave_produto.py` sweeps the call sites.
SEM_TABELA = "-"

CHAVE_CATALOGO = f"codigo_produto, banco, ifnull(tabela, '{SEM_TABELA}')"
CHAVE_CLASSIFICACAO = f"source, code, ifnull(tabela, '{SEM_TABELA}')"
CHAVE_CICLO_DE_VIDA = f"element_kind, banco, code, ifnull(tabela, '{SEM_TABELA}')"


# ── Banco vocabulary: the SHORT token ↔ the LONG id ──────────────────────────
# They are the SAME information in two spellings. The short token (`pevs`) is what the curation, the
# catalog and the visibility gate use; the long id (`ibge_pevs`) is what Gold, the gateway and the
# UI use.
#
# It used to be written by hand FOUR times, in three modules and in both directions —
# `curation._BANCO_TO_SOURCE`, `curation._SOURCE_PARA_BANCO`, `gateway._SHORT_SOURCE` and
# `seam_curation._BANCO_TO_SOURCE` —, and two of them with the SAME NAME in different modules, which
# makes a wrong import a silent error instead of an ImportError. No test checked one against
# another; what held the consistency was a comment asking people to remember the others.
#
# They agreed when this was written (measured 2026-08-30), so it was latent. The trigger is dated,
# not hypothetical: SEFAZ NFe is `Planejado`, and a sixth banco means getting four places right —
# getting one wrong fails silently, on a different path from the one the person is testing.
#
# Single source here, and the other three DERIVE. `MappingProxyType` because a dict shared by three
# modules that someone mutates in one of them changes in all.
BANCO_TO_SOURCE: Mapping[str, str] = MappingProxyType(
    {
        "pevs": "ibge_pevs",
        "pam": "ibge_pam",
        "ppm": "ibge_ppm",
        "comex": "mdic_comex",
        "comtrade": "un_comtrade",
    }
)


def tabela_padrao_por_banco(settings) -> Mapping[str, str]:
    """The DEFAULT table of every single-table banco, keyed by the short token and the long id.

    The one source for both ends of the curation log. The reader (``tabela_com_padrao``,
    below) fills a NULL table with it, and the writer (``curation.record_produto_catalog``)
    recognizes it when the Cadastro screen sends it back, turning it into NULL again so the
    write lands on the same key as the history (``CHAVE_CATALOGO`` is ``ifnull(tabela, '-')``,
    so ``'ncm'`` and NULL are two different products there). The ids come from ``Settings``,
    the same values that feed the dbt vars. Multi-table bancos have no default: guessing a
    half would invent data.
    """
    return MappingProxyType(
        {
            "pam": settings.pam_table_id,
            "ibge_pam": settings.pam_table_id,
            "comex": settings.comex_table_id,
            "mdic_comex": settings.comex_table_id,
            "comtrade": settings.comtrade_table_id,
            "un_comtrade": settings.comtrade_table_id,
        }
    )


def tabela_com_padrao(settings, tabela_col: str = "tabela", banco_col: str = "banco") -> str:
    """A TABELA de uma linha do log de curadoria, com o padrão do banco quando ela é nula.

    Espelha a macro dbt ``tabela_com_padrao``, e pelo mesmo motivo: os logs em
    ``research_inputs`` são APPEND-ONLY e guardam linhas escritas antes de a tabela existir
    como conceito para aquele banco — comex (303), comtrade (519) e pam (29) têm a coluna
    nula em TODAS as linhas (medido 2026-08-30). Nunca houve outro valor possível para elas:
    cada um desses bancos tem uma tabela só.

    Os leitores Python do log cru precisam disto tanto quanto as dims: `fetch_produto_catalog`
    reimplementa o latest-wins em SQL em vez de ler `dim_produto_catalog`, então sem esta
    função a tabela chegava NULA ao editor do Cadastro — e a chave do estado saía
    ``comtrade:nan:440724``. Foi assim que o defeito apareceu na verificação da v1.47.0.

    O mapa NÃO é redigitado: sai de `tabela_padrao_por_banco`, que o gravador também lê
    (desde a v1.108.55). Bancos multi-tabela não têm padrão — adivinhar a metade seria
    inventar dado.
    """
    padroes = tabela_padrao_por_banco(settings)
    ramos = " ".join(f"when '{b}' then '{t}'" for b, t in padroes.items())
    return f"coalesce({tabela_col}, case {banco_col} {ramos} end)"


# The inverse. Derived, never retyped: a bijection written twice by hand is twice the chance of
# getting it wrong, and the error only shows in the direction nobody tested.
SOURCE_TO_BANCO: Mapping[str, str] = MappingProxyType(
    {longo: curto for curto, longo in BANCO_TO_SOURCE.items()}
)


def _year_bounds(
    conditions: list[str],
    params: list[bigquery.ScalarQueryParameter],
    year_start: int | None,
    year_end: int | None,
) -> None:
    if year_start is not None:
        conditions.append("reference_year >= @year_start")
        params.append(bigquery.ScalarQueryParameter("year_start", "INT64", year_start))
    if year_end is not None:
        conditions.append("reference_year <= @year_end")
        params.append(bigquery.ScalarQueryParameter("year_end", "INT64", year_end))


# Columns a filter may constrain with `IN UNNEST`. Like value_column, a column
# IDENTIFIER cannot be a bind parameter, so it is interpolated into the SQL and
# therefore MUST be validated against this allowlist. Every builder passes an
# internal literal today; this guarantees a future caller cannot interpolate a
# user-derived identifier (defense-in-depth — there is no current injection path).
# ``state_acronym`` is the UF-of-origin column the COMEX trade marts expose, used
# by the optional UF filter on the flow/partner readers (the filter VALUES stay
# bound — only this identifier is interpolated).
ALLOWED_FILTER_COLUMNS = frozenset(
    {
        "product_code",
        "ncm_code",
        "cmd_code",
        "state_acronym",
        "city_code",
        # COMTRADE country filters (reporter / partner side), narrowed via IN-list.
        "reporter_iso_a3",
        "partner_iso_a3",
    }
)

# Dimension columns the trade builders interpolate into SELECT / GROUP BY (origin,
# destination, partner — which differ by source: UF/country for COMEX,
# reporter/partner for COMTRADE). Same rule as value_column: an identifier cannot
# be bound, so each is validated against this allowlist before interpolation.
ALLOWED_DIMENSION_COLUMNS = frozenset(
    {
        "state_acronym",
        "state_name",
        "country_code",
        "country_name",
        # The partner's ISO in COMEX — used to take self-trade out of the ranking (the MDIC
        # classifies returned goods with country 105, ISO BRA).
        "country_iso_a3",
        "reporter_code",
        "reporter_name",
        "reporter_iso_a3",
        "partner_code",
        "partner_name",
        "partner_iso_a3",
    }
)


# Product key + label columns the products / productTS builders interpolate (one
# pair per source). Same allowlist rule as the other identifiers.
ALLOWED_PRODUCT_COLUMNS = frozenset(
    {
        "product_code",
        "product_description",
        "ncm_code",
        "ncm_description",
        "cmd_code",
        "cmd_description",
    }
)


def _in_array(
    conditions: list[str],
    params: list[bigquery.ArrayQueryParameter],
    column: str,
    param_name: str,
    values: Sequence[str],
) -> None:
    if values:
        _validate_column(column, ALLOWED_FILTER_COLUMNS, "filter column")
        conditions.append(f"{column} IN UNNEST(@{param_name})")
        params.append(bigquery.ArrayQueryParameter(param_name, "STRING", list(values)))


def _where(conditions: list[str]) -> str:
    return f"where {' and '.join(conditions)}" if conditions else ""


def _latest_year_condition(table: str, conditions: list[str]) -> str:
    """A predicate pinning ``reference_year`` to the MAX year under the SAME filters.

    The single-snapshot by-UF readers (``production_by_uf`` / ``comex_by_uf``) back
    a choropleth the UI labels as the latest year and compares against a latest-year
    national KPI — so they must aggregate ONE year, not cumulate the whole
    ``[year_start, year_end]`` window (which inflated every UF tile by the number of
    covered years). "Latest" honours the active period filter: the correlated
    subquery re-applies the same ``conditions`` (year bounds + product/code filters),
    so a user-scoped 2020-2022 request pins to 2022, not the table-wide max.

    The filter VALUES are still bound once (the outer query and the subquery share
    the SAME ``params`` list) — only the table identifier (already validated upstream)
    is interpolated.
    """
    inner = _where(conditions)
    return f"reference_year = (select max(reference_year) from `{table}` {inner})"


def _pinned_year_select(latest_year_only: bool) -> str:
    """The year :func:`_latest_year_condition` pinned, as a column, so a screen can name
    the year it ranks (v1.108.25). Under the pin every row of a group is that one year, so
    ``max()`` IS the year; the window-cumulative sum has no single year, and gets none.

    Perfil do produto labelled this ranking with the WINDOW ("Ranking de UFs criadoras ·
    2015–2024") while it ranked 2024 alone: Mato Grosso's 32.853.368 cabeças read as a sum.
    """
    return "max(reference_year)      as reference_year," if latest_year_only else ""


# The two PRIMARY UN Comtrade flows. re-export/re-import (and, if ingested, the other
# processing sub-flows) are SUBSETS of export/import — X already includes RX, M includes RM
# — so an "all flows" TOTAL must sum only these two, never add the sub-flows on top (that
# double-counts re-exports/re-imports). Verified in prod: summing every flow inflates the
# world total by ~0.3% (Brazil = 0, it reports no re-exports). COMTRADE readers pass this as
# ``sum_flows``; COMEX (no overlapping sub-flow) / PEVS (no flow column) pass None.
COMTRADE_TOTAL_FLOWS = ("export", "import")


def _flow(
    conditions: list[str],
    params: list[bigquery.ScalarQueryParameter],
    flow: str | None,
    *,
    sum_flows: tuple[str, ...] | None = None,
) -> None:
    """Flow predicate for the trade marts.

    - ``flow`` given → ``flow = @flow`` (the user picked one direction / sub-flow).
    - ``flow`` None + ``sum_flows`` → ``flow in (…)``: sum ONLY those flows (for COMTRADE,
      the primary totals :data:`COMTRADE_TOTAL_FLOWS`, so the re-export/re-import SUBSETS are
      not double-counted in an "all flows" total).
    - ``flow`` None + no ``sum_flows`` → no predicate (historical default; PEVS/COMEX).
    """
    if flow is not None:
        conditions.append("flow = @flow")
        params.append(bigquery.ScalarQueryParameter("flow", "STRING", flow))
    elif sum_flows:
        conditions.append("flow in unnest(@__sum_flows)")
        params.append(bigquery.ArrayQueryParameter("__sum_flows", "STRING", list(sum_flows)))


def _tabela(
    conditions: list[str],
    params: list[bigquery.ScalarQueryParameter],
    tabela: str | None,
) -> None:
    """Optional ``tabela = @tabela`` predicate — WHICH SIDRA TABLE.

    A produto's identity is ``(banco, tabela, código)``, so the table is the thing that
    tells two halves of a multi-table banco apart: PEVS t289 (native forest, extração
    vegetal) vs t291 (planted, silvicultura). Until v1.46.0 this filtered on a prose
    column (``origem``) that Gold stamped alongside — a second name for the same fact,
    which is how the display side ended up unable to reach the identity at all.

    ``None`` sums every table of the banco, which for PEVS is the survey's own total and
    what "Produção da Extração Vegetal e da Silvicultura" names. It is also what keeps
    every OTHER mart unchanged: a reader that never receives the param emits a
    byte-identical query to the one it emitted before the axis existed.

    Unlike COMTRADE's flow, the tables are DISJOINT — no row belongs to two — so the
    unfiltered sum is a clean total with nothing double-counted. What it must never be is
    silent: the table reaches the chip, the ABNT citation and the CSV precisely because a
    number that mixes native and planted has to say so.
    """
    if tabela is not None:
        conditions.append("tabela = @tabela")
        params.append(bigquery.ScalarQueryParameter("tabela", "STRING", tabela))


def _customs(
    conditions: list[str],
    params: list[bigquery.ScalarQueryParameter],
    customs: str | None,
) -> None:
    """Optional `customs_code = @customs` predicate — the customs procedure (regime
    aduaneiro; UN Comtrade customsCode). None/absent references customs_code at all →
    the reader sums over every regime = the bilateral total (C00 and the per-regime
    breakdowns are mutually exclusive per key in silver_comtrade_flows, so the SUM is a
    clean total, and a request without this param stays byte-identical to before the
    regime dimension existed). Only the COMTRADE mart carries customs_code."""
    if customs is not None:
        conditions.append("customs_code = @customs")
        params.append(bigquery.ScalarQueryParameter("customs", "STRING", customs))


def _market_nature(
    conditions: list[str],
    params: list[bigquery.ScalarQueryParameter],
    market: str | None,
) -> None:
    """Optional `market_nature = @market` predicate — the tipo de mercado (economic
    purpose: consumo/processamento), edit-driven per (customs_code × flow). None/absent
    references market_nature at all → sums over every purpose (incl. the unmapped NULL rows),
    so a request without this param is byte-identical to before the dimension existed. Only
    the COMTRADE mart carries market_nature."""
    if market is not None:
        conditions.append("market_nature = @market")
        params.append(bigquery.ScalarQueryParameter("market", "STRING", market))


def _reporter(
    conditions: list[str],
    params: list[bigquery.ScalarQueryParameter],
    reporter_column: str | None,
    reporter_value: str | None,
) -> None:
    """Optional `<reporter_column> = @reporter` predicate pinning the COMTRADE
    reporter side to one country (Brazil). The COMTRADE marts are multi-reporter,
    so the Brazil-perspective views (partner ranking, flow Sankey, per-country
    cross metrics) must filter the reporter; COMEX (Brazil's own customs) leaves it
    unset. The VALUE is bound; the identifier is allowlist-validated (it is never
    request-derived — callers pass an internal literal column name)."""
    if reporter_value is not None:
        reporter_column = _validate_column(
            reporter_column, ALLOWED_DIMENSION_COLUMNS, "dimension column"
        )
        conditions.append(f"{reporter_column} = @reporter")
        params.append(bigquery.ScalarQueryParameter("reporter", "STRING", reporter_value))


def _value_expr(value_column: str, has_measure_kind: bool) -> str:
    """SQL for ONE row's value, as every value aggregation of a reader reads it.

    For a source carrying the stock|flow ``measure_kind`` discriminator (PPM),
    value is FLOW-only by contract — herd STOCK rows (efetivo, cabeças) have no
    monetary value. The value column is already NULL on stock rows
    (gold_ppm_production leaves it NULL by design), so this CASE is a semantic
    no-op today; it makes the "value applies only to flow" contract EXPLICIT in
    the SQL and defends against a future upstream row that leaks a non-NULL value
    onto a stock row. Quantity aggregations are intentionally NOT guarded — a herd
    headcount is a valid quantity that backs the dedicated Rebanho view.
    ``value_column`` is caller-validated against ALLOWED_VALUE_COLUMNS.
    """
    if has_measure_kind:
        return f"case when measure_kind = 'flow' then {value_column} end"
    return value_column


def _value_sum(value_column: str, has_measure_kind: bool) -> str:
    """SQL for the value aggregation: the sum of :func:`_value_expr`."""
    return f"sum({_value_expr(value_column, has_measure_kind)})"


# The per-family quantity tracks of a per-product series: Gold's family, and the suffix of its
# columns (``q_mass``, ``priced_value_mass``, ``priced_qty_mass``). A count, energy, area or
# unknown family has no track: it has no display scale (see :func:`product_timeseries`).
_QTY_TRACKS = (("massa", "mass"), ("volume", "vol"), ("contagem", "count"))


def _priced_pair(value_expr: str, qty_column: str, *, where: str = "", suffix: str = "") -> str:
    """The two halves of a price, ``priced_value<suffix>`` and ``priced_qty<suffix>``, under ONE
    condition: the row has a quantity AND a value (and meets ``where``, when given).

    A price is one division, and its two halves must add the same rows (the fourth rule of
    the reading layer). Two independent sums do not: ``sum(value)`` keeps a row with a value
    and no quantity, ``sum(quantity)`` drops it, and the quotient is the price inflated by the
    value nobody weighed. Here no row can reach one half without the other, so the quotient is
    a price whatever the data holds, and ``priced_value ÷ sum(value)`` says how much of the
    value stands behind it. ``tests/test_ratio_same_rows_guard.py`` holds every pair the SQL
    emits to this shape — the sibling half, the same condition, both columns required.

    No trailing comma: the caller places the pair in its select list.
    """
    when = f"{qty_column} is not null and ({value_expr}) is not null"
    if where:
        when = f"{where} and {when}"
    return (
        f"sum(case when {when} then {value_expr} end) as priced_value{suffix},\n"
        f"            sum(case when {when} then {qty_column} end) as priced_qty{suffix}"
    )


def _priced_sums(value_expr: str) -> str:
    """The two halves of a per-product price, per family track, over the SAME rows.

    The series' ``total_value`` adds every row of the year and ``q_<track>`` only the rows of
    that family with a quantity, so ``total_value ÷ q_<track>`` overstated the price by the
    value of the rows without a quantity in the product's unit: UN Comtrade 200919 in 2002,
    Brazil as reporter, read US$ 69,906/t where the rows that have both measures give
    US$ 5,649/t (8.08% of the year's value; measured on prod 2026-11-23). Each track's pair
    (:func:`_priced_pair`) keeps a row only when it has BOTH a quantity in the track's family
    and a value under the chosen convention, so the division of the two is a price, and
    ``priced_value ÷ total_value`` is how much of the year's value stands behind it.
    """
    return "\n            ".join(
        _priced_pair(value_expr, "qty_base", where=f"family = '{family}'", suffix=f"_{suffix}")
        + ","
        for family, suffix in _QTY_TRACKS
    )


def _count_split(has_measure_kind: bool) -> str:
    """SQL for the count quantity of a reader that sums ACROSS products, in two totals.

    The 'contagem' family converts everything it counts to 'un' (heads of cattle, eggs,
    pineapples), so its rows add up as numbers and mean nothing as a sum. Summed into one
    ``q_count``, the Geografia map gave Mato Grosso 2025 3.88 bi under "Quantidade
    (cabeças)": 80.4 mi heads of eight species and 3.80 bi eggs (measured on prod
    2026-11-18; CHANGELOG v1.107.0, Notas). So a reader
    that sums across products returns two totals, never added together:

    * ``q_count_stock``: the herd (``measure_kind = 'stock'``, PPM's efetivo dos
      rebanhos, heads at year end). Only the livestock mart has the column. Everywhere
      else this is NULL, because no other source carries a stock.
    * ``q_count_flow``: counted PRODUCTION (eggs, fruits). This is every other 'contagem'
      row, a NULL ``measure_kind`` included, so stock + flow is exactly the old total.

    The data names stock and flow itself (``measure_kind``, held to the SIDRA table by
    ``assert_ppm_measure_kind_matches_tabela``). The UNITS inside each total must also
    agree, since two flows that count different things add just as badly. That is checked
    where the products are named (frontend ``countUnits.js``), which never offers a total
    whose products count different things. Per-product readers keep a plain ``q_count``,
    because one product has one unit.
    """
    if has_measure_kind:
        return (
            "sum(case when family = 'contagem' and measure_kind = 'stock' "
            "then qty_base end) as q_count_stock,\n"
            "            sum(case when family = 'contagem' and coalesce(measure_kind, '') "
            "!= 'stock' then qty_base end) as q_count_flow"
        )
    return (
        "cast(null as float64) as q_count_stock,\n"
        "            sum(case when family = 'contagem' then qty_base end) as q_count_flow"
    )


def production_overview(
    table: str,
    *,
    year_start: int | None = None,
    year_end: int | None = None,
    product_codes: Sequence[str] = (),
    value_column: str = "val_real_ipca_brl",
    uf_codes: Sequence[str] = (),
    has_measure_kind: bool = False,
    tabela: str | None = None,
    price_base: bool = False,
) -> tuple[str, list]:
    """Annual production total from ``serving_pevs_annual`` (backs overviewTS).

    ``uf_codes`` optionally narrows to the producing UFs (``state_acronym``) — the
    PEVS mart carries it; empty/absent = national (no filter). Used by the
    cross-source views' per-UF scoping. ``price_base`` adds the month (and PTAX day)
    the summed column is at — see :func:`_price_base_select`."""
    value_column = _validate_column(value_column, ALLOWED_VALUE_COLUMNS, "value_column")
    conditions: list[str] = []
    params: list = []
    _year_bounds(conditions, params, year_start, year_end)
    _tabela(conditions, params, tabela)
    _in_array(conditions, params, "product_code", "product_codes", product_codes)
    _in_array(conditions, params, "state_acronym", "uf_codes", uf_codes)
    base = _price_base_select(value_column, price_base)
    sql = f"""
        select
            reference_year,
            {_value_sum(value_column, has_measure_kind)} as total_value,
            sum(source_rows)    as source_rows{base}
        from `{table}`
        {_where(conditions)}
        group by reference_year
        order by reference_year
    """
    return sql, params


def production_by_uf(
    table: str,
    *,
    year_start: int | None = None,
    year_end: int | None = None,
    product_codes: Sequence[str] = (),
    uf_codes: Sequence[str] = (),
    value_column: str = "val_real_ipca_brl",
    latest_year_only: bool = True,
    has_measure_kind: bool = False,
    tabela: str | None = None,
) -> tuple[str, list]:
    """Production aggregated by UF from ``serving_pevs_annual`` (backs ufData).

    By default scoped to the LATEST year within the active ``[year_start, year_end]``
    window (``latest_year_only=True``), NOT cumulated over the whole window: the
    choropleth this backs is labelled — and compared against a latest-year national
    KPI — as a single year, so summing every covered year inflated each UF by the
    number of covered years. ``ufYearly`` (``production_by_uf_yearly``) keeps the
    full per-year history. ``latest_year_only=False`` restores the window-cumulative
    sum, which the export-coefficient by-UF reader needs (it compares production and
    export accumulated over the SAME common-year window).

    Quantities are split by ``family`` so they are only ever summed WITHIN a unit
    family (the same rule the marts enforce): ``q_mass`` sums ``qty_base`` (t) of
    the 'massa' family, ``q_vol`` sums ``qty_base`` (m³) of 'volume'. qty_base —
    not qty_native — is the only summable quantity across a family's mixed-unit
    codes. The serializer scales them to mil t / mi m³. The 'contagem' family is not
    one unit, so it comes as two totals (:func:`_count_split`).
    """
    value_column = _validate_column(value_column, ALLOWED_VALUE_COLUMNS, "value_column")
    conditions: list[str] = []
    params: list = []
    _year_bounds(conditions, params, year_start, year_end)
    _tabela(conditions, params, tabela)
    _in_array(conditions, params, "product_code", "product_codes", product_codes)
    # `uf_codes` narrows to the researcher's selected states. It is applied BEFORE the
    # latest-year pin below, deliberately: with a UF filter active the reference year
    # must be the latest year THOSE states have, not the country's. A state whose
    # series ends earlier would otherwise pin to a year it has no rows in and read as
    # having stopped producing.
    _in_array(conditions, params, "state_acronym", "uf_codes", uf_codes)
    if latest_year_only:
        # Pin to the latest year under the same filters (correlated subquery reuses
        # the same bound params) — appended last so the subquery's WHERE excludes it.
        conditions.append(_latest_year_condition(table, conditions))
    sql = f"""
        select
            state_acronym,
            any_value(state_name)   as state_name,
            any_value(region)       as region,
            any_value(region_abbrev) as region_abbrev,
            {_pinned_year_select(latest_year_only)}
            {_value_sum(value_column, has_measure_kind)}     as total_value,
            sum(case when family = 'massa'  then qty_base end) as q_mass,
            sum(case when family = 'volume' then qty_base end) as q_vol,
            {_count_split(has_measure_kind)}
        from `{table}`
        {_where(conditions)}
        group by state_acronym
        order by total_value desc
    """
    return sql, params


def production_by_uf_yearly(
    table: str,
    *,
    year_start: int | None = None,
    year_end: int | None = None,
    product_codes: Sequence[str] = (),
    value_column: str = "val_real_ipca_brl",
    has_measure_kind: bool = False,
    tabela: str | None = None,
    price_base: bool = False,
    rows: bool = False,
) -> tuple[str, list]:
    """Production by (UF, year) from ``serving_pevs_annual`` (backs the ano × UF heatmap).

    The year-grained companion to :func:`production_by_uf`: it adds
    ``reference_year`` to the grain so the geography heatmap renders REAL per-UF
    history instead of fabricating it from the national curve. Quantities are
    split by ``family`` (``q_mass`` = ``qty_base`` t of 'massa', ``q_vol`` = m³ of
    'volume', the count in the two totals of :func:`_count_split`) so they are only
    ever summed WITHIN a unit family — the same rule :func:`production_by_uf` follows.

    ``price_base`` adds the month the summed column is at (:func:`_price_base_select`).
    The basket cube (``/api/geo-yearly``) asks for it: it is a separate read, cached on
    its own, so across a build it can come back at a different month than the snapshot
    it is shown beside. ``rows`` adds the Gold rows each (UF, year) sums
    (:func:`_source_rows_select`).
    """
    value_column = _validate_column(value_column, ALLOWED_VALUE_COLUMNS, "value_column")
    conditions: list[str] = []
    params: list = []
    _year_bounds(conditions, params, year_start, year_end)
    _tabela(conditions, params, tabela)
    _in_array(conditions, params, "product_code", "product_codes", product_codes)
    base = _source_rows_select(rows) + _price_base_select(value_column, price_base)
    sql = f"""
        select
            state_acronym,
            reference_year,
            any_value(state_name)    as state_name,
            any_value(region)        as region,
            any_value(region_abbrev) as region_abbrev,
            {_value_sum(value_column, has_measure_kind)}      as total_value,
            sum(case when family = 'massa'  then qty_base end) as q_mass,
            sum(case when family = 'volume' then qty_base end) as q_vol,
            {_count_split(has_measure_kind)}{base}
        from `{table}`
        {_where(conditions)}
        group by state_acronym, reference_year
        order by state_acronym, reference_year
    """
    return sql, params


def visibility_clause(settings, source_short: str, code_column: str) -> str:
    """The F7 Ciclo-de-Vida visibility gate, as a NOT EXISTS predicate — for the
    gateway's DIRECT-Gold readers (município drill-down, quality timeseries/by-product),
    which bypass the gated serving marts. Excludes any Gold row whose code matches a
    commodity a researcher marked "indisponível" (``dim_produto_visibility``) — the SAME
    single source of truth as the dbt ``hidden_code_predicate`` macro, never re-derived.
    ``source_short`` is the short banco token (pevs/pam/ppm/comex/comtrade); ``code_column``
    is this Gold table's product/NCM/HS code. Identifiers come from fixed gateway maps
    (never user input) → injection-safe.

    Nos bancos multi-tabela o predicado casa TAMBÉM a tabela: a identidade de um produto é
    (banco, tabela, código), então esconder a metade extração (289) precisa deixar a metade
    silvicultura (291) visível. Uma linha do gate sem tabela é CORINGA — esconde as duas —,
    que é o comportamento anterior preservado para as entradas sem tag.

    ⚠ O subselect renomeia a coluna do gate para ``_vis_tabela`` por necessidade, não
    por estilo: dentro do NOT EXISTS um ``tabela`` sem qualificação resolve para o
    escopo INTERNO e a comparação vira tautologia, escondendo as duas metades de novo com
    aparência de correto (medido contra o BigQuery em 2026-08-30). Mantido idêntico ao da
    macro ``hidden_code_predicate`` — os dois lados nunca podem divergir.
    """
    from embrapa_dashboard.serving.curation import _BANCOS_MULTI_TABELA

    vis = table_ref(settings, "bq_gold_dataset", "dim_produto_visibility")
    tabela_casada = (
        " and (v._vis_tabela is null or v._vis_tabela = '' or v._vis_tabela = tabela)"
        if source_short in _BANCOS_MULTI_TABELA
        else ""
    )
    return (
        "not exists (select 1 from (select source, code, tabela as _vis_tabela "
        f"from `{vis}`) v "
        f"where v.source = '{source_short}' and {code_column} = v.code{tabela_casada})"
    )


def production_by_municipio_yearly(
    table: str,
    *,
    year_start: int | None = None,
    year_end: int | None = None,
    product_codes: Sequence[str] = (),
    city_codes: Sequence[str] = (),
    value_column: str = "val_real_ipca_brl",
    visibility_predicate: str = "",
    tabela: str | None = None,
    price_base: bool = False,
    has_measure_kind: bool = False,
    rows: bool = False,
) -> tuple[str, list]:
    """Production by (município, year) straight from ``gold_<source>_production``,
    which is ALREADY município-grained — backs the sub-UF + live-município geography
    cascade. ``rows`` adds how many Gold rows each (município, year) sums, a ``count(*)``
    that reads no column (:func:`_source_rows_select`).

    Município is the finest grain and an on-demand/gated level, so it reads Gold
    DIRECTLY (basket-scoped + the gateway's ``maximum_bytes_billed`` guard) rather
    than via a redundant ~município-grain serving mart that would nearly duplicate
    Gold. ``city_codes`` is the KEY cost control: the client resolves the active
    sub-UF/município selection to its município code set via the cached mesh and
    passes it here, so a one-mesorregião narrowing scans ~tens of cities, not all
    ~5570 — the full município×year grid is ~146k rows, far too heavy to ship whole.
    The client then rolls these (already-narrowed) city rows up to the selected level.
    Quantities split by ``family`` so they are only ever summed WITHIN a unit family —
    identical rule to :func:`production_by_uf_yearly`. ``has_measure_kind`` (PPM's Gold
    carries the column) keeps the herd and the counted flows apart (:func:`_count_split`)."""
    value_column = _validate_column(value_column, ALLOWED_VALUE_COLUMNS, "value_column")
    conditions: list[str] = []
    params: list = []
    _year_bounds(conditions, params, year_start, year_end)
    _tabela(conditions, params, tabela)
    _in_array(conditions, params, "product_code", "product_codes", product_codes)
    _in_array(conditions, params, "city_code", "city_codes", city_codes)
    if visibility_predicate:
        conditions.append(visibility_predicate)
    base = _source_rows_select(rows, gold=True) + _price_base_select(value_column, price_base)
    sql = f"""
        select
            city_code,
            state_acronym,
            reference_year,
            sum({value_column})      as total_value,
            sum(case when family = 'massa'    then qty_base end) as q_mass,
            sum(case when family = 'volume'   then qty_base end) as q_vol,
            {_count_split(has_measure_kind)}{base}
        from `{table}`
        {_where(conditions)}
        group by city_code, state_acronym, reference_year
        order by city_code, reference_year
    """
    return sql, params


def products_by_municipio(
    table: str,
    *,
    code_column: str = "product_code",
    name_column: str = "product_description",
    year_start: int | None = None,
    year_end: int | None = None,
    product_codes: Sequence[str] = (),
    city_codes: Sequence[str] = (),
    value_column: str = "val_real_ipca_brl",
    visibility_predicate: str = "",
    tabela: str | None = None,
    price_base: bool = False,
    has_measure_kind: bool = False,
) -> tuple[str, list]:
    """Per-PRODUCT ranking WITHIN a município selection — what the território profile
    needs to answer "o que este município produz".

    This is to :func:`production_by_municipio_yearly` what :func:`products_by_uf` is to
    :func:`production_by_uf`: the município cube GROUPs BY city and sums products away,
    so it can plot a place's trajectory but can never name the products behind it.

    Reads Gold directly for the same reason the município cube does (finest grain, no
    mart), and carries the SAME cost control: ``city_codes`` is required by the caller,
    so this only ever scans the selected cities. Quantities stay split by ``family`` —
    they are only summable WITHIN a family.

    One row per produto, grouped by the code AND the table, as in :func:`products_by_uf`
    (see there for why). The three Gold tables this reads all carry ``tabela``.

    ``has_measure_kind`` (PPM only, see :func:`products_by_uf`) carries the stock|flow
    discriminator on each row and makes the value flow-only.
    """
    code_column = _validate_column(code_column, ALLOWED_PRODUCT_COLUMNS, "product column")
    name_column = _validate_column(name_column, ALLOWED_PRODUCT_COLUMNS, "product column")
    value_column = _validate_column(value_column, ALLOWED_VALUE_COLUMNS, "value_column")
    conditions: list[str] = []
    params: list = []
    _year_bounds(conditions, params, year_start, year_end)
    _in_array(conditions, params, code_column, "product_codes", product_codes)
    _in_array(conditions, params, "city_code", "city_codes", city_codes)
    # The PEVS half — see products_by_uf. This reader names the produtos behind a place,
    # and madeira/lenha/carvão exist in BOTH halves, so without it a território profile
    # filtered to one half lists the other's produtos alongside.
    _tabela(conditions, params, tabela)
    if visibility_predicate:
        conditions.append(visibility_predicate)
    kind_select = "any_value(measure_kind) as measure_kind," if has_measure_kind else ""
    base = _price_base_select(value_column, price_base)
    sql = f"""
        select
            {code_column}                                        as product_code,
            tabela,
            any_value({name_column})                             as product_name,
            {kind_select}
            {_value_sum(value_column, has_measure_kind)}         as total_value,
            sum(case when family = 'massa'    then qty_base end) as q_mass,
            sum(case when family = 'volume'   then qty_base end) as q_vol,
            sum(case when family = 'contagem' then qty_base end) as q_count{base}
        from `{table}`
        {_where(conditions)}
        group by {code_column}, tabela
        order by total_value desc
    """
    return sql, params


def geo_municipio_mesh(table: str) -> tuple[str, list]:
    """The full IBGE municipal territorial mesh (``dim_geo_municipio``) — every
    município with its UF + grande região AND BOTH sub-UF divisions (classic
    mesorregião/microrregião and current intermediária/imediata).

    Static reference (~5570 rows), served once and cached: the SPA's geo cascade
    resolves ``city_code`` → ancestry, builds the per-level option lists from it,
    and aggregates the município cube up to the selected level. No params (the whole
    mesh is small and shared across bancos/conventions)."""
    sql = f"""
        select
            city_code, city_name,
            uf_code, state_acronym, state_name,
            region_code, region_abbrev, region_name,
            meso_code, meso_name,
            micro_code, micro_name,
            intermediaria_code, intermediaria_name,
            imediata_code, imediata_name
        from `{table}`
        order by city_code
    """
    return sql, []


def productivity(
    table: str,
    *,
    product_code: str,
    year_start: int | None = None,
    year_end: int | None = None,
    uf_codes: Sequence[str] = (),
) -> tuple[str, list]:
    """Production (t) + planted/harvested area (ha) by (year, UF) for ONE crop,
    from a PAM-shaped mart (``serving_pam_annual``; backs ViewProductivity).

    Yield (kg/ha) is a RATIO — not summable — so it is deliberately NOT aggregated
    here; the serializer recomputes it at each grain it needs (national per year, per UF
    for the latest year) from the two halves this query returns over the SAME rows:
    ``priced_value_yield`` (the production, t) and ``priced_qty_yield`` (the harvested
    area, ha) of the mart rows that carry both (:func:`_priced_pair` — the names are the
    price's, numerator and denominator). Until v1.108.40 it divided ``production_t`` by
    ``area_harvested_ha``, each summed over its own rows, and the serializer paired them
    only per (year, UF): a mart row with production and no area entered the numerator
    alone. No PAM row does that today, which is immunity by DATA; since v1.108.33 every
    Gold row under a mart row agrees on which measures it has (``absent_measures``), so the
    condition at the mart row pairs the same Gold rows. ``production_t`` and
    ``area_harvested_ha`` stay: they are the totals the view shows.

    ``product_code`` is bound as a parameter (one crop at a time, picked by the view's
    selector). ``year_start``/``year_end`` apply the view's active period filter, and
    ``uf_codes`` the state filter.

    Because yield is a ratio, the UF filter is NOT cosmetic here: narrowing the rows
    changes the aggregate the serializer recomputes, so the "national" series becomes
    the selected states' series. The view relabels it accordingly — a ratio over a
    subset presented as a national figure would be a wrong number, not a smaller one.
    """
    conditions: list[str] = ["product_code = @product_code"]
    params: list = [bigquery.ScalarQueryParameter("product_code", "STRING", product_code)]
    _year_bounds(conditions, params, year_start, year_end)
    _in_array(conditions, params, "state_acronym", "uf_codes", uf_codes)
    sql = f"""
        select
            reference_year,
            state_acronym,
            any_value(state_name)        as state_name,
            any_value(region)            as region,
            any_value(region_abbrev)     as region_abbrev,
            sum(qty_native)              as production_t,
            sum(area_planted_ha)         as area_planted_ha,
            sum(area_harvested_ha)       as area_harvested_ha,
            {_priced_pair("qty_native", "area_harvested_ha", suffix="_yield")}
        from `{table}`
        {_where(conditions)}
        group by reference_year, state_acronym
        order by reference_year, state_acronym
    """
    return sql, params


def products_by_uf(
    table: str,
    *,
    code_column: str,
    name_column: str,
    year_start: int | None = None,
    year_end: int | None = None,
    codes: Sequence[str] = (),
    uf_codes: Sequence[str] = (),
    value_column: str = "val_yearfx_usd",
    flow: str | None = None,
    tabela: str | None = None,
    price_base: bool = False,
    has_measure_kind: bool = False,
) -> tuple[str, list]:
    """Per-PRODUCT ranking WITHIN a UF selection (backs the "Base de dados" per-UF
    product breakdown). This is the INVERSE of production_by_uf / comex_by_uf (which
    GROUP BY state and sum products away): here we GROUP BY the product and constrain
    ``state_acronym`` to the selected UFs (``uf_codes``).

    Works for the three IBGE production marts (``flow`` None, code_column=product_code
    — PEVS, PAM and PPM share the column shape) and COMEX export (``flow='export'``,
    code_column=ncm_code). Each row carries value plus the
    family-split ``q_mass`` (t) / ``q_vol`` (m³) so the view can rank by Capital,
    Volume(massa) or Volume(volume) — quantities only ever sum WITHIN a family.

    One row per produto, the trio (banco, tabela, código): the rows are grouped by the code
    AND the table, and the table travels with each row. Every mart has the column since
    v1.47.0 (a constant in the single-table bancos: ``5457``, ``ncm``), so the select is the
    same for every banco. The table is what tells apart two produtos with the same NAME:
    madeira, lenha and carvão exist in both tables of PEVS under one name, and a screen that
    labels its rows by name merges them ("O que <lugar> produz" drew one bar with two labels
    on top of each other). Until v1.108.69 the rows were grouped by the code alone, with the
    table lifted by ``any_value`` behind an ``include_tabela`` flag, off by default on the
    stated grounds that COMEX had no such column. It had one, and the flag only kept COMEX's
    rows from carrying their constant; a code in both tables of a banco (none is, measured on
    prod 2026-12-21) would have been one row summing both halves under either half's table.

    ``has_measure_kind`` is for the one mart that carries the stock|flow discriminator
    (``serving_ppm_annual``). Each row then says which it is, because a herd (stock, a
    headcount) has no value BY NATURE, and a screen that ranks by value must tell that
    apart from a flow whose value the chosen convention does not reach — both arrive as
    a null value. The value sum is flow-only (:func:`_value_sum`), as in the other PPM
    readers. ``any_value`` is exact: the discriminator derives from the SIDRA table, which
    the rows are grouped by.
    """
    code_column = _validate_column(code_column, ALLOWED_PRODUCT_COLUMNS, "product column")
    name_column = _validate_column(name_column, ALLOWED_PRODUCT_COLUMNS, "product column")
    value_column = _validate_column(value_column, ALLOWED_VALUE_COLUMNS, "value_column")
    conditions: list[str] = []
    params: list = []
    _year_bounds(conditions, params, year_start, year_end)
    _in_array(conditions, params, code_column, "codes", codes)
    _in_array(conditions, params, "state_acronym", "uf_codes", uf_codes)
    _flow(conditions, params, flow)
    # The PEVS half (the SIDRA table: 289 extração | 291 silvicultura). Threaded here for the
    # same reason the four aggregate builders already carry it: the two halves are far apart
    # in value (the planted one was 7.2× the native one in 2025, nominal, measured
    # 2026-12-18), so a ranking computed over both while the chip says one half is a wrong
    # number under a right label. Left off on 2026-08-29 when the axis was introduced — the
    # aggregate path honoured it and this one silently did not.
    _tabela(conditions, params, tabela)
    kind_select = "any_value(measure_kind) as measure_kind," if has_measure_kind else ""
    base = _price_base_select(value_column, price_base)
    sql = f"""
        select
            {code_column}                                      as product_code,
            tabela,
            any_value({name_column})                           as product_name,
            {kind_select}
            {_value_sum(value_column, has_measure_kind)}       as total_value,
            sum(case when family = 'massa'  then qty_base end) as q_mass,
            sum(case when family = 'volume' then qty_base end) as q_vol,
            sum(case when family = 'contagem' then qty_base end) as q_count{base}
        from `{table}`
        {_where(conditions)}
        group by {code_column}, tabela
        order by total_value desc
    """
    return sql, params


def comex_seasonality(
    table: str,
    *,
    year_start: int | None = None,
    year_end: int | None = None,
    ncm_codes: Sequence[str] = (),
    flow: str | None = None,
    uf_codes: Sequence[str] = (),
    value_column: str = "val_yearfx_usd",
    price_base: bool = False,
) -> tuple[str, list]:
    """Monthly COMEX value + net weight from ``serving_comex_seasonality`` (backs
    monthlyData). Both metrics are carried so the seasonal profile can overlay
    Volume (peso) and Capital on the same month axis.

    ``value_column`` (allowlist-validated) is the currency × correction column the seam
    resolved from the conventions strip. Until v1.77.0 the mart carried only nominal US$
    and this builder had it written in, so the view stayed nominal under any convention;
    the alias is currency-neutral (``total_value``) for the same reason.

    ``uf_codes`` optionally narrows to the origin UFs (``state_acronym``) — the mart
    now keeps it in the grain (P6), so the seasonal profile can be scoped to one
    state; empty/absent = national."""
    value_column = _validate_column(value_column, ALLOWED_VALUE_COLUMNS, "value_column")
    conditions: list[str] = []
    params: list = []
    _year_bounds(conditions, params, year_start, year_end)
    _in_array(conditions, params, "ncm_code", "ncm_codes", ncm_codes)
    _flow(conditions, params, flow)
    _in_array(conditions, params, "state_acronym", "uf_codes", uf_codes)
    base = _price_base_select(value_column, price_base)
    sql = f"""
        select
            reference_year,
            reference_month,
            any_value(month_abbr_pt) as month_abbr_pt,
            sum({value_column})      as total_value,
            sum(net_weight_kg)       as total_weight_kg,
            -- The coverage pair (see trade_by_partner): a month the convention cannot value
            -- sums to NULL, and the declared US$ says how much trade that leaves out.
            sum(val_yearfx_usd)                                   as total_usd,
            sum(if({value_column} is null, val_yearfx_usd, null)) as unvalued_usd{base}
        from `{table}`
        {_where(conditions)}
        group by reference_year, reference_month
        order by reference_year, reference_month
    """
    return sql, params


def comex_value_gap(
    table: str,
    *,
    year_start: int | None = None,
    year_end: int | None = None,
    ncm_codes: Sequence[str] = (),
    flow: str | None = None,
    uf_codes: Sequence[str] = (),
    value_column: str = "val_yearfx_usd",
) -> tuple[str, list]:
    """Where the convention's column is absent in a COMEX window, per year, measured at the
    MONTHLY grain of ``serving_comex_seasonality``.

    The annual mart cannot answer this: its build SUMs the months, and a SUM skips a missing
    month in silence — the 2026 total of a group that traded Jan–Aug is non-null even when
    August has no deflator index yet. Measured on prod 2026-09-13 (Acre × castanha, US$ ·
    IPCA): the annual grain sees 0,2% of the trade without value, the monthly grain 2,05%.
    The partner ranking and the Sankey take their totals from the annual mart and their
    coverage from here, under the same filters (the monthly mart has no country, so the
    sliver of self-trade those readers drop stays in this denominator).
    """
    value_column = _validate_column(value_column, ALLOWED_VALUE_COLUMNS, "value_column")
    conditions: list[str] = []
    params: list = []
    _year_bounds(conditions, params, year_start, year_end)
    _in_array(conditions, params, "ncm_code", "ncm_codes", ncm_codes)
    _flow(conditions, params, flow)
    _in_array(conditions, params, "state_acronym", "uf_codes", uf_codes)
    sql = f"""
        select
            reference_year,
            countif({value_column} is null)                        as rows_without_value,
            countif({value_column} is not null)                    as rows_with_value,
            sum(if({value_column} is null, val_yearfx_usd, null))  as unvalued_usd,
            sum(val_yearfx_usd)                                    as total_usd
        from `{table}`
        {_where(conditions)}
        group by reference_year
        order by reference_year
    """
    return sql, params


def comex_value_gap_by_month(
    table: str, *, value_column: str = "val_yearfx_usd"
) -> tuple[str, list]:
    """Which months of the COMEX history ``value_column`` cannot value, from
    ``serving_comex_seasonality`` (backs the snapshot's ``valueGap``).

    Month-level and UNFILTERED on purpose: Gold joins the deflator and the FX by year +
    month, so a missing index nulls EVERY row of that month — measured on prod 2026-09-13,
    all 2.275 rows of 2026-08 in IPCA/IGP-DI, and every month of 1997–1998 in € sem
    correção. The list is therefore exact for any product/UF/flow the screens filter in
    the browser, and one cheap query per convention serves every COMEX view.
    """
    value_column = _validate_column(value_column, ALLOWED_VALUE_COLUMNS, "value_column")
    sql = f"""
        select
            reference_year,
            reference_month,
            countif({value_column} is null)     as rows_without_value,
            countif({value_column} is not null) as rows_with_value
        from `{table}`
        group by reference_year, reference_month
        order by reference_year, reference_month
    """
    return sql, []


def annual_value_gap(
    table: str, *, value_column: str = "val_yearfx_brl", native_column: str = "val_yearfx_brl"
) -> tuple[str, list]:
    """Which years of an annual banco's history ``value_column`` cannot value (backs the
    snapshot's ``valueGap`` for IBGE PEVS/PAM/PPM and COMTRADE).

    Their Gold deflates by the MEAN of the year's monthly indices (v1.103.0; December's before)
    and only when the index covers all twelve months, so where the index series does not reach
    a whole year has no corrected value — PAM and PPM have no R$ · IPCA (the first index the
    panel offers for R$; it opens on Nominal since v1.88.0) in 1974–1979, no IGP-M in 1974–1989
    (1974–1988 until v1.102.0: the
    series starts in 1989-06, and its first, partial year no longer gets a value), and no €
    sem correção before 1999 (measured on the serving marts 2026-09-13, IGP-M updated). A row
    only counts when it has a value in the banco's own currency (``native_column``): PPM's
    herd has no price in ANY convention, and that is not a gap in this one. Unfiltered: the
    index is per year for every row, so the list holds for any product/UF the browser
    selects.
    """
    value_column = _validate_column(value_column, ALLOWED_VALUE_COLUMNS, "value_column")
    native_column = _validate_column(native_column, ALLOWED_VALUE_COLUMNS, "native_column")
    sql = f"""
        select
            reference_year,
            countif({value_column} is null and {native_column} is not null) as rows_without_value,
            countif({value_column} is not null)                              as rows_with_value
        from `{table}`
        group by reference_year
        order by reference_year
    """
    return sql, []


def months_present_per_year(table: str) -> tuple[str, list]:
    """Distinct ``reference_month`` count per ``reference_year`` from a monthly mart
    (``serving_comex_seasonality``; backs the partial-latest-year signal).

    A monthly-sourced banco's most recent year is often INCOMPLETE (e.g. COMEX
    publishes through the current month), so a headline YoY that compares a partial
    latest year against a full prior year over-reads as a crash/boom. The seam turns
    this (year → months) map into ``monthsInLatestYear`` / ``latestYearComplete`` /
    ``latestCompleteYear`` in source-meta so the frontend can compute YoY against the
    last COMPLETE year (or label the partial one). Cheap year×month aggregate, cached.
    """
    sql = f"""
        select
            reference_year,
            count(distinct reference_month) as n_months
        from `{table}`
        group by reference_year
        order by reference_year
    """
    return sql, []


def comex_code_periods(table: str) -> tuple[str, list]:
    """The first and the last year each COMEX code has a row in the annual mart
    (``serving_comex_annual``), in either flow and from any origin: the code PERIOD of the
    single zero rule (``webapi.comex_period``; data contract §3.9).

    COMEX registers every operation, so a missing row is a measured zero, but only while the
    code exists: before its first row and after its last one, the missing row is an absence.
    Any flow and any origin prove the code existed, so the period does not move when the
    researcher switches the flow (decided 2026-12-07). Reads two columns of the mart (2,29 MB
    processed on 2026-12-07, the 10 MiB billing minimum)."""
    sql = f"""
        select
            ncm_code,
            min(reference_year) as first_year,
            max(reference_year) as last_year
        from `{table}`
        where ncm_code is not null
        group by ncm_code
        order by ncm_code
    """
    return sql, []


def comex_hidden_cells(gold: str, mart: str, agrupamento: str) -> tuple[str, list]:
    """The (year, flow, origin) cells where a COMEX code the visibility gate hides has a row,
    with the agrupamento of that code and the VISIBLE codes of the same agrupamento: the
    guard of the single zero rule (``webapi.comex_period``; data contract §3.9).

    A hidden code is one Gold carries and the annual mart does not: the mart's only row filter
    is the gate (``hidden_code_predicate``), so this is the set the mart excluded WHEN IT WAS
    BUILT. Reading ``dim_produto_visibility`` instead would follow the gate live, and between
    an un-hide and the next build it would stop guarding a cell whose rows the mart still
    lacks — a zero written over an operation the source registered.

    Two kinds of row: ``kind = 'cell'`` (a hidden code's cell, ``origin`` the
    ``state_acronym`` or '' when null) and ``kind = 'visible'`` (a visible code of an
    agrupamento that has a hidden one, with null year, flow and origin). A hidden code with no
    agrupamento comes with ``agrupamento_id`` null. Reads four columns of Gold, one of the mart
    and the COMEX rows of the bridge (16,37 MB processed on 2026-12-07, 430 cells)."""
    sql = f"""
        with mart_codes as (
            select distinct ncm_code from `{mart}` where ncm_code is not null
        ),
        hidden_cells as (
            select distinct
                g.reference_year,
                g.flow,
                coalesce(g.state_acronym, '') as origin,
                g.ncm_code
            from `{gold}` g
            left join mart_codes m on m.ncm_code = g.ncm_code
            where g.ncm_code is not null and m.ncm_code is null
        ),
        bridge as (
            select distinct code, agrupamento_id
            from `{agrupamento}`
            where source = 'comex' and agrupamento_id is not null
        ),
        hidden_agrupamentos as (
            select distinct b.agrupamento_id
            from hidden_cells h
            join bridge b on b.code = h.ncm_code
        )
        select
            'cell' as kind,
            b.agrupamento_id,
            h.ncm_code,
            h.reference_year,
            h.flow,
            h.origin
        from hidden_cells h
        left join bridge b on b.code = h.ncm_code
        union all
        select
            'visible' as kind,
            b.agrupamento_id,
            b.code as ncm_code,
            cast(null as int64) as reference_year,
            cast(null as string) as flow,
            cast(null as string) as origin
        from bridge b
        join hidden_agrupamentos a on a.agrupamento_id = b.agrupamento_id
        join mart_codes m on m.ncm_code = b.code
        order by agrupamento_id, kind, ncm_code, reference_year, flow, origin
    """
    return sql, []


def reporters_present_per_year(table: str) -> tuple[str, list]:
    """Distinct exporting ``reporter_iso_a3`` count per ``reference_year`` from the
    COMTRADE annual mart (backs the world-panel completeness signal for market share).

    UN Comtrade reporters file with a ~1-2y lag, so the most recent year(s) of the
    world export panel carry far fewer reporters than fully-settled years — dividing
    Brazil (a complete declarant) by that partial world total inflates the "current"
    share and fakes an upward tail / historic peak. The seam turns this (year ->
    reporters) map into the latest COMPLETE world year and clamps the share series/KPI
    to it. Cheap year aggregate, cached. ``flow`` is the constant literal the mart
    stores for exports (never user input).
    """
    sql = f"""
        select
            reference_year,
            count(distinct reporter_iso_a3) as n_reporters
        from `{table}`
        where flow = 'export'
        group by reference_year
        order by reference_year
    """
    return sql, []


def current_code_industrialization(table: str) -> tuple[str, list]:
    """Live current industrialization level per produto, (source, code, tabela), from
    ``dim_code_industrialization_scd2``.

    The result of this query is the ONLY serving cache that a curation write
    invalidates (the marts are unaffected by a reclassification). Its readers key a
    level by the whole trio: in a multi-table banco (PEVS 289/291, PPM 3939/74) the
    same code could be classified differently in each table, and the dim's uniqueness
    is on the trio. Until v1.108.65 this query did not select ``tabela``, and the
    readers keyed the level by (source, code). An unmatched produto is "a classificar".
    """
    sql = f"""
        select
            source,
            code,
            tabela,
            industrialization_level,
            edited_by,
            valid_from
        from `{table}`
        where is_current
        order by source, code, tabela
    """
    return sql, []


def current_flow_market(table: str) -> tuple[str, list]:
    """Live current market-nature per (customs_code, flow_code) from
    ``dim_flow_market_scd2`` — the researcher-editable (customs procedure × flow)
    matrix. A cleared pair (``market = ''``) is dropped, so only real
    classifications surface. Mirrors :func:`current_code_industrialization`: the
    matrix editor reads this live view (a fresh INSERT is visible immediately),
    while the mart's ``market_nature`` column lags to the next dbt build.
    """
    sql = f"""
        select
            customs_code,
            flow_code,
            market,
            edited_by,
            valid_from
        from `{table}`
        where is_current and market != ''
        order by customs_code, flow_code
    """
    return sql, []


# ── Trade marts (serving_comex_annual / serving_comtrade_annual) ──────────────
# Raw US$/kg sums; the snapshot layer scales to display magnitudes (÷1e9, ÷1e6)
# per frontend_data_contract.md §2. ``code_column`` is ncm_code (COMEX) or
# cmd_code (COMTRADE); the origin/destination/partner dimensions differ by source
# and are passed as validated identifiers.


def trade_overview(
    table: str,
    *,
    code_column: str,
    year_start: int | None = None,
    year_end: int | None = None,
    codes: Sequence[str] = (),
    flow: str | None = None,
    customs: str | None = None,
    market: str | None = None,
    value_column: str = "val_yearfx_usd",
    reporter_column: str | None = None,
    reporter_value: str | None = None,
    # Optional multi-country COMTRADE filters — reporter_iso_a3 / partner_iso_a3 IN
    # UNNEST(...). Mutually exclusive with the reporter_value scalar pin (the gateway
    # passes ONE or the other, never both). Empty = no filter.
    reporters: Sequence[str] = (),
    partners: Sequence[str] = (),
    sum_flows: tuple[str, ...] | None = None,
    price_base: bool = False,
) -> tuple[str, list]:
    """Annual trade value + weight from a trade annual mart (backs overviewTS).

    ``value_column`` picks the currency×correction measure — the trade marts now
    carry the full {nominal, real IPCA/IGP-M/IGP-DI} × {BRL, USD, EUR} set (the
    real year-FX / deflated values, NULL pre-1994), so a BRL/EUR display serves the
    REAL column instead of the frontend cross-converting USD via a mock FX rate. The
    output alias stays ``total_value_usd`` (the seam renames it to ``total_value``)
    so the serializer is currency-agnostic regardless of which column is summed.

    ``reporter_*`` optionally pins a geo column (``reporter_iso_a3``) to one country
    (Brazil) for the multi-reporter COMTRADE mart, so the banco's OWN overviewTS is
    Brazil's view — NOT a sum over every reporter (which for the all-reporters years
    would conflate the entire world's trade). COMEX is Brazil's own customs and has
    no reporter dimension, so its caller leaves these ``None``.
    """
    value_column = _validate_column(value_column, ALLOWED_VALUE_COLUMNS, "value_column")
    conditions: list[str] = []
    params: list = []
    _year_bounds(conditions, params, year_start, year_end)
    _in_array(conditions, params, code_column, "codes", codes)
    _flow(conditions, params, flow, sum_flows=sum_flows)
    _customs(conditions, params, customs)
    _market_nature(conditions, params, market)
    _reporter(conditions, params, reporter_column, reporter_value)
    _in_array(conditions, params, "reporter_iso_a3", "reporters", reporters)
    _in_array(conditions, params, "partner_iso_a3", "partners", partners)
    base = _price_base_select(value_column, price_base)
    sql = f"""
        select
            reference_year,
            sum({value_column}) as total_value_usd,
            sum(net_weight_kg)  as total_weight_kg,
            sum(source_rows)    as source_rows{base}
        from `{table}`
        {_where(conditions)}
        group by reference_year
        order by reference_year
    """
    return sql, params


def comex_by_uf(
    table: str,
    *,
    year_start: int | None = None,
    year_end: int | None = None,
    ncm_codes: Sequence[str] = (),
    uf_codes: Sequence[str] = (),
    flow: str | None = None,
    value_column: str = "val_yearfx_usd",
    latest_year_only: bool = True,
) -> tuple[str, list]:
    """COMEX value + weight by UF from ``serving_comex_annual`` (backs ufData for COMEX).

    By default scoped to the LATEST year within the active ``[year_start, year_end]``
    window (``latest_year_only=True``), NOT cumulated over the whole window — same
    reasoning as :func:`production_by_uf`: the choropleth is a single labelled year
    compared against a latest-year national KPI. ``latest_year_only=False`` restores
    the window-cumulative sum the export-coefficient by-UF reader needs.

    ``q_mass``/``q_vol`` sum ``qty_base`` (t / m³) per ``family`` — the family-split,
    summable quantity (the same basis the snapshot overview uses), so the COMEX
    geography map can render real mass/volume. ``total_weight_kg`` (raw kg) is kept
    for export_coefficient, which works in kg. ``value_column`` picks the
    currency×correction measure (BRL/USD/EUR — the real columns the mart now carries);
    the alias stays ``total_value_usd`` (the seam renames it ``total_value``).
    """
    value_column = _validate_column(value_column, ALLOWED_VALUE_COLUMNS, "value_column")
    conditions: list[str] = []
    params: list = []
    _year_bounds(conditions, params, year_start, year_end)
    _in_array(conditions, params, "ncm_code", "ncm_codes", ncm_codes)
    # See production_by_uf: applied before the latest-year pin so a UF filter reports
    # the latest year THOSE states have, not the country's.
    _in_array(conditions, params, "state_acronym", "uf_codes", uf_codes)
    _flow(conditions, params, flow)
    if latest_year_only:
        # Pin to the latest year under the same filters (correlated subquery reuses
        # the same bound params) — appended last so the subquery's WHERE excludes it.
        conditions.append(_latest_year_condition(table, conditions))
    sql = f"""
        select
            state_acronym,
            any_value(state_name)    as state_name,
            any_value(region)        as region,
            any_value(region_abbrev) as region_abbrev,
            {_pinned_year_select(latest_year_only)}
            sum({value_column})      as total_value_usd,
            sum(net_weight_kg)       as total_weight_kg,
            sum(case when family = 'massa'  then qty_base end) as q_mass,
            sum(case when family = 'volume' then qty_base end) as q_vol
        from `{table}`
        {_where(conditions)}
        group by state_acronym
        order by total_value_usd desc
    """
    return sql, params


def comex_by_uf_yearly(
    table: str,
    *,
    year_start: int | None = None,
    year_end: int | None = None,
    ncm_codes: Sequence[str] = (),
    flow: str | None = None,
    value_column: str = "val_yearfx_usd",
    price_base: bool = False,
    rows: bool = False,
) -> tuple[str, list]:
    """COMEX value by (UF, year) from ``serving_comex_annual`` (backs the ano × UF heatmap).

    The year-grained companion to :func:`comex_by_uf`: same per-family ``qty_base``
    split, with ``reference_year`` added to the grain so the COMEX geography heatmap
    renders real per-UF history. ``total_value_usd`` (renamed by the seam to
    ``total_value``) is the choropleth/heatmap measure. ``value_column`` picks the
    currency×correction measure (BRL/USD/EUR — the real columns the mart now carries).
    ``price_base`` and ``rows``: as in :func:`production_by_uf_yearly`.
    """
    value_column = _validate_column(value_column, ALLOWED_VALUE_COLUMNS, "value_column")
    conditions: list[str] = []
    params: list = []
    _year_bounds(conditions, params, year_start, year_end)
    _in_array(conditions, params, "ncm_code", "ncm_codes", ncm_codes)
    _flow(conditions, params, flow)
    base = _source_rows_select(rows) + _price_base_select(value_column, price_base)
    sql = f"""
        select
            state_acronym,
            reference_year,
            any_value(state_name)    as state_name,
            any_value(region)        as region,
            any_value(region_abbrev) as region_abbrev,
            sum({value_column})      as total_value_usd,
            sum(case when family = 'massa'  then qty_base end) as q_mass,
            sum(case when family = 'volume' then qty_base end) as q_vol{base}
        from `{table}`
        {_where(conditions)}
        group by state_acronym, reference_year
        order by state_acronym, reference_year
    """
    return sql, params


# Partner-ranking metric → the SELECT alias to ORDER BY. The ranking dimension
# MUST be applied server-side (not by re-sorting a top-N-by-value page): a niche
# high-unit-price buyer — top of the "preço médio" ranking — has a small total
# value and would never appear in the value-ranked page, so a client-side re-sort
# would silently drop it. Keys are an exact-match enum (validated below); the
# values are trusted literal expressions, never user input.
_PARTNER_RANK_EXPR = {
    "value": "total_value",
    "weight": "total_weight_kg",
    "price": "price_per_kg",
}


def _exclude_self_partner(
    conditions: list[str],
    params: list,
    partner_iso_column: str | None,
    self_iso: str | None,
    reporter_iso_column: str | None,
) -> None:
    """Tira do ranking a linha em que o PARCEIRO é o próprio declarante.

    Um país não é parceiro comercial de si mesmo. O que essas linhas registram é
    mercadoria nacional que voltou (reimportação) ou saiu sob regime que a fonte
    classifica como destino "Brasil" — o MDIC tem código de país próprio para isso
    (105, ISO BRA), e o COMTRADE simplesmente traz reporter = partner.

    Medido em produção 2026-09-08: nos DOIS bancos o "Brasil" ocupava a **posição 2**
    do ranking de *Preço médio*, deslocando um mercado real. Não é questão de
    materialidade — ele tem 1.755 t no COMEX, folgadamente acima do piso da v1.59.0 —,
    é questão de IDENTIDADE: a pergunta do ranking é "quais mercados pagam mais por
    quilo", e o próprio país não é um deles. No COMTRADE o autocomércio soma US$ 1,83 bi
    em 4.135 linhas (0,20% do total).

    Duas formas, porque os dois bancos declaram diferente: no COMEX o declarante é
    SEMPRE o Brasil (``self_iso='BRA'``); no COMTRADE ele varia por linha, e a
    comparação é entre colunas (``reporter_iso_column``).
    """
    if not partner_iso_column:
        return
    parceiro = _validate_column(partner_iso_column, ALLOWED_DIMENSION_COLUMNS, "dimension column")
    if reporter_iso_column:
        declarante = _validate_column(
            reporter_iso_column, ALLOWED_DIMENSION_COLUMNS, "dimension column"
        )
        # `is distinct from` keeps the row when one side is NULL — without an ISO there is no way to
        # assert it is self-trade, and discarding it would be inventing the assertion.
        conditions.append(f"{parceiro} is distinct from {declarante}")
    elif self_iso:
        conditions.append(f"({parceiro} is null or {parceiro} != @self_iso)")
        params.append(bigquery.ScalarQueryParameter("self_iso", "STRING", self_iso))


def trade_by_partner(
    table: str,
    *,
    partner_code_column: str,
    partner_name_column: str,
    code_column: str,
    year_start: int | None = None,
    year_end: int | None = None,
    codes: Sequence[str] = (),
    uf_codes: Sequence[str] = (),
    flow: str | None = None,
    sum_flows: tuple[str, ...] | None = None,
    customs: str | None = None,
    market: str | None = None,
    reporter_column: str | None = None,
    reporter_value: str | None = None,
    reporters: Sequence[str] = (),
    partners: Sequence[str] = (),
    rank_by: str = "value",
    partner_iso_column: str | None = None,
    self_iso: str | None = None,
    reporter_iso_column: str | None = None,
    value_column: str = "val_yearfx_usd",
    price_base: bool = False,
) -> tuple[str, list]:
    """Partner ranking with export/import split (backs partnerData).

    ``value_column`` (allowlist-validated) is the currency × correction column every
    monetary measure sums — the export/import split, the total, the priced share and the
    price numerator all read the SAME column, so a deflated total never sits beside a
    nominal price. The aliases are currency-neutral (``total_value``, ``price_per_kg``)
    because the column is no longer always US$.

    COMEX: partner = country_*; COMTRADE: partner = partner_*. The World partner is
    already dropped upstream (Silver), so no extra filter is needed for COMTRADE.

    ``flow`` narrows to one direction (export/import) so the server-side ranking is by
    that flow; ``None`` + ``sum_flows`` sums only the primary totals
    (:data:`COMTRADE_TOTAL_FLOWS`) so the ranking metrics (total_value / total_weight_kg /
    price) never double-count the re-export/re-import SUBSETS (X ⊇ RX, M ⊇ RM). ``customs``
    (regime aduaneiro) and ``market`` (tipo de mercado) narrow the COMTRADE mart to one
    procedure / purpose; only ``un_comtrade`` carries them, so COMEX passes ``None`` for
    all four and its query stays byte-identical to before these were threaded.

    ``uf_codes`` optionally narrows to the origin UFs (``state_acronym``) — only the
    COMEX mart carries that column, so the COMTRADE caller leaves it empty (its
    origin is a reporter country, not a Brazilian UF). Empty/absent = no filter.

    ``reporter_*`` optionally pins the REPORTER side to one country (Brazil) — the
    COMTRADE mart is multi-reporter (it carries every reporter's bilateral flows,
    incl. the all-reporters years), so without this the ranking would conflate
    'Brazil's trade with partner X' with 'the world's trade with X'. COMEX is
    Brazil's own customs (no reporter concept), so its caller leaves it unset.

    ``rank_by`` ∈ {value, weight, price} picks the ORDER BY dimension so the
    top-N cut (applied by the serializer) is the top-N *by that metric*: ``value``
    = total traded US$, ``weight`` = net weight (kg), ``price`` = implied unit
    price (US$/kg = value ÷ weight). Each row carries all three measures regardless,
    so the view can switch the displayed metric without a re-fetch when the cut is
    unaffected — but a re-fetch with the new ``rank_by`` is needed to re-rank.
    """
    partner_code_column = _validate_column(
        partner_code_column, ALLOWED_DIMENSION_COLUMNS, "dimension column"
    )
    partner_name_column = _validate_column(
        partner_name_column, ALLOWED_DIMENSION_COLUMNS, "dimension column"
    )
    order_expr = _PARTNER_RANK_EXPR.get(rank_by, "total_value")
    value_column = _validate_column(value_column, ALLOWED_VALUE_COLUMNS, "value_column")
    conditions: list[str] = []
    params: list = []
    _exclude_self_partner(conditions, params, partner_iso_column, self_iso, reporter_iso_column)
    _year_bounds(conditions, params, year_start, year_end)
    _in_array(conditions, params, code_column, "codes", codes)
    _in_array(conditions, params, "state_acronym", "uf_codes", uf_codes)
    _flow(conditions, params, flow, sum_flows=sum_flows)
    _customs(conditions, params, customs)
    _market_nature(conditions, params, market)
    _reporter(conditions, params, reporter_column, reporter_value)
    _in_array(conditions, params, "reporter_iso_a3", "reporters", reporters)
    _in_array(conditions, params, "partner_iso_a3", "partners", partners)
    base = _price_base_select(value_column, price_base)
    sql = f"""
        select
            {partner_code_column}                                  as partner_code,
            any_value({partner_name_column})                       as partner_name,
            sum(case when flow = 'export' then {value_column} end) as exp_value,
            sum(case when flow = 'import' then {value_column} end) as imp_value,
            sum({value_column})                                    as total_value,
            sum(net_weight_kg)                                     as total_weight_kg,
            -- As duas metades de uma razão têm de cobrir as MESMAS linhas. O COMTRADE
            -- publica 79.528 linhas (3,87%) com valor e SEM peso líquido — o declarante
            -- reportou a transação sem quantidade —, e somar todo o valor contra o peso
            -- de parte delas não dá um preço: dá o preço inflado pela fração que não
            -- entrou no denominador. Medido em produção 2026-09-07: no agrupamento
            -- madeira Guam aparecia em 6º com US$ 1,251/kg e pertence ao 41º com
            -- US$ 0,567 — +121%, porque 54,7% do valor dela não tem peso. Cinco dos dez
            -- primeiros do ranking eram artefato da própria lacuna que mediam.
            -- `priced_value` é quanto do valor SUSTENTA o preço; a razão entre ele e
            -- `total_value` é a cobertura que a tela precisa enunciar.
            sum(if(net_weight_kg is null, null, {value_column}))    as priced_value,
            -- E o VALOR também pode faltar: o euro sem correção só existe desde 1999, e o
            -- COMEX começa em 1997. Com a moeda escolhida pela faixa (v1.77.0) essa lacuna
            -- ficou alcançável, e o denominador somaria o peso de 1997–1998 contra o valor
            -- de 1999 em diante. As duas metades condicionam-se uma à outra.
            safe_divide(sum(if(net_weight_kg is null or {value_column} is null,
                               null, {value_column})),
                        sum(if({value_column} is null, null, net_weight_kg))) as price_per_kg,
            -- Onde a coluna da convenção falta dentro da janela, e quanto comércio isso
            -- deixa fora da soma — medido no US$ declarado, que nunca falta. A soma pula o
            -- NULL em silêncio; sem isto o total cobriria 1999–2026 sob um período que diz
            -- 1997–2026, e a tela não teria como dizer.
            sum(val_yearfx_usd)                                    as total_usd,
            sum(if({value_column} is null, val_yearfx_usd, null))  as unvalued_usd,
            array_agg(distinct if({value_column} is null, reference_year, null)
                      ignore nulls)                                as years_without_value,
            -- A year can be missing only IN PART — the latest COMEX month before its
            -- deflator index is ingested — and the note must not call it a whole year.
            array_agg(distinct if({value_column} is not null, reference_year, null)
                      ignore nulls)                                as years_with_value{base}
        from `{table}`
        {_where(conditions)}
        group by {partner_code_column}
        order by {order_expr} desc nulls last
    """
    return sql, params


def trade_flows(
    table: str,
    *,
    origin_code_column: str,
    origin_name_column: str,
    dest_code_column: str,
    dest_name_column: str,
    code_column: str,
    year_start: int | None = None,
    year_end: int | None = None,
    codes: Sequence[str] = (),
    flow: str | None = None,
    sum_flows: tuple[str, ...] | None = None,
    customs: str | None = None,
    market: str | None = None,
    uf_codes: Sequence[str] = (),
    reporter_column: str | None = None,
    reporter_value: str | None = None,
    reporters: Sequence[str] = (),
    partners: Sequence[str] = (),
    value_column: str = "val_yearfx_usd",
    price_base: bool = False,
) -> tuple[str, list]:
    """Origin->destination links for the Sankey (backs flowData).

    COMEX: origin = UF (state), dest = country. COMTRADE: origin = reporter,
    dest = partner. ``value_column`` (allowlist-validated) is the currency × correction
    column the seam resolved from the conventions strip; until v1.77.0 this builder had
    ``val_yearfx_usd`` written into it, so the Sankey stayed nominal US$ under any
    convention. The alias is currency-neutral (``total_value``) for the same reason.

    ``flow`` narrows to one direction; ``None`` + ``sum_flows`` sums only the primary
    totals (:data:`COMTRADE_TOTAL_FLOWS`) so the Sankey links never double-count the
    re-export/re-import SUBSETS. ``customs`` (regime aduaneiro) and ``market`` (tipo de
    mercado) narrow the COMTRADE mart to one procedure / purpose; only ``un_comtrade``
    carries them, so COMEX passes ``None`` and its query stays byte-identical.

    ``uf_codes`` optionally narrows to the origin UFs (``state_acronym``) — only the
    COMEX mart carries that column, so the COMTRADE caller leaves it empty (its
    origin is a reporter country, not a Brazilian UF). Empty/absent = no filter.

    ``reporter_*`` optionally pins the REPORTER side to Brazil for the multi-reporter
    COMTRADE mart, so the Sankey shows Brazil's own export/import links rather than
    every reporter's flows blended together (which surfaced non-Brazil origin nodes
    for the all-reporters years). COMEX (Brazil's own customs) leaves it unset.
    """
    origin_code_column = _validate_column(
        origin_code_column, ALLOWED_DIMENSION_COLUMNS, "dimension column"
    )
    origin_name_column = _validate_column(
        origin_name_column, ALLOWED_DIMENSION_COLUMNS, "dimension column"
    )
    dest_code_column = _validate_column(
        dest_code_column, ALLOWED_DIMENSION_COLUMNS, "dimension column"
    )
    dest_name_column = _validate_column(
        dest_name_column, ALLOWED_DIMENSION_COLUMNS, "dimension column"
    )
    conditions: list[str] = []
    params: list = []
    _year_bounds(conditions, params, year_start, year_end)
    _in_array(conditions, params, code_column, "codes", codes)
    _flow(conditions, params, flow, sum_flows=sum_flows)
    _customs(conditions, params, customs)
    _market_nature(conditions, params, market)
    _in_array(conditions, params, "state_acronym", "uf_codes", uf_codes)
    _reporter(conditions, params, reporter_column, reporter_value)
    _in_array(conditions, params, "reporter_iso_a3", "reporters", reporters)
    _in_array(conditions, params, "partner_iso_a3", "partners", partners)
    value_column = _validate_column(value_column, ALLOWED_VALUE_COLUMNS, "value_column")
    base = _price_base_select(value_column, price_base)
    sql = f"""
        select
            {origin_code_column}             as origin_code,
            any_value({origin_name_column})  as origin_name,
            {dest_code_column}               as dest_code,
            any_value({dest_name_column})    as dest_name,
            sum({value_column})              as total_value,
            -- Where the convention's column is absent inside the window, and the declared
            -- US$ it leaves out of the sum — the same coverage pair as trade_by_partner.
            sum(val_yearfx_usd)                                    as total_usd,
            sum(if({value_column} is null, val_yearfx_usd, null))  as unvalued_usd,
            array_agg(distinct if({value_column} is null, reference_year, null)
                      ignore nulls)                                as years_without_value,
            -- A year can be missing only IN PART — the latest COMEX month before its
            -- deflator index is ingested — and the note must not call it a whole year.
            array_agg(distinct if({value_column} is not null, reference_year, null)
                      ignore nulls)                                as years_with_value{base}
        from `{table}`
        {_where(conditions)}
        group by {origin_code_column}, {dest_code_column}
        order by total_value desc nulls last
    """
    return sql, params


def comtrade_countries(table: str) -> tuple[str, list]:
    """Distinct reporter + partner countries in the COMTRADE mart (backs the country
    pickers). One row per (role, iso, name, code); ``role`` ∈ {reporter, partner}. The
    two universes differ (~203 reporters vs ~246 partners), so BOTH are returned and
    split by ``role`` in the seam. No bound params — a small DISTINCT over the clustered
    mart, memoized so it runs once."""
    sql = f"""
        select
            'reporter'               as role,
            reporter_iso_a3          as iso,
            any_value(reporter_name) as name,
            any_value(reporter_code) as code
        from `{table}`
        where reporter_iso_a3 is not null
        group by reporter_iso_a3
        union all
        select
            'partner'                as role,
            partner_iso_a3           as iso,
            any_value(partner_name)  as name,
            any_value(partner_code)  as code
        from `{table}`
        where partner_iso_a3 is not null
        group by partner_iso_a3
        order by role, name
    """
    return sql, []


def quality_timeseries(table: str, *, visibility_predicate: str = "") -> tuple[str, list]:
    """data_quality_flag counts per year, straight from a Gold table (backs the
    quality-over-time charts). A small year×flag aggregate — cheap columnar scan,
    memoized by flask-caching. The serving layer has no year-grained quality mart,
    so this reads Gold directly (the same source ``serving_quality_by_source``
    aggregates); promote to a mart if it ever gets hot."""
    where = f"where {visibility_predicate}" if visibility_predicate else ""
    sql = f"""
        select
            reference_year,
            data_quality_flag,
            count(*) as n
        from `{table}`
        {where}
        group by reference_year, data_quality_flag
        order by reference_year
    """
    return sql, []


def flow_market_values(table: str) -> tuple[str, list]:
    """Total traded value (nominal US$) per (customs_code, flow) from the serving mart —
    the materiality signal shown in each matrix cell so a researcher classifies the pairs
    that actually move value. The C00 aggregate ("todos os regimes / total") is excluded:
    it is not a real regime to classify (the matrix rows are the specific C0x procedures).
    Cheap grouped sum over the pre-aggregated mart — no Bronze scan. ``flow`` is the
    normalized token (export/import/…), aliased to ``flow_code`` to match the log grain."""
    sql = f"""
        select
            customs_code,
            flow                as flow_code,
            sum(val_yearfx_usd) as value_usd
        from `{table}`
        where customs_code != 'C00'
        group by customs_code, flow
    """
    return sql, []


def market_nature_series(table: str, *, codes: Sequence[str] = ()) -> tuple[str, list]:
    """COMTRADE trade value (nominal US$) by (economic-purpose market_nature × year) from
    the serving mart. ``market_nature`` is the consumo/processamento column, now EDIT-DRIVEN
    (LEFT JOIN dim_flow_market_scd2, reverted from the comtrade_market_nature seed; NULL where
    the customs×flow pair is unclassified — excluded). Optional ``codes`` narrows to one
    commodity's HS codes (cmd_code). The mart already dedups + preserves customs/flow, so this
    is a plain grouped sum (no Bronze scan). Reflects a matrix edit after the next dbt build.
    Sums only the PRIMARY flows (export/import): re-export/re-import are SUBSETS of those (X ⊇
    RX, M ⊇ RM), so including them would double-count re-exported/re-imported value — this
    reader is NOT reporter-pinned, so it sees every reporter's re-exports (Brazil has none)."""
    conditions = ["market_nature is not null", "flow in unnest(@__sum_flows)"]
    params: list = [
        bigquery.ArrayQueryParameter("__sum_flows", "STRING", list(COMTRADE_TOTAL_FLOWS))
    ]
    if codes:
        conditions.append("cmd_code IN UNNEST(@cmd_codes)")
        params.append(bigquery.ArrayQueryParameter("cmd_codes", "STRING", list(codes)))
    sql = f"""
        select
            market_nature,
            reference_year,
            sum(val_yearfx_usd) as value_usd
        from `{table}`
        {_where(conditions)}
        group by market_nature, reference_year
        order by reference_year
    """
    return sql, params


def quality_by_product(
    table: str, *, code_column: str, name_column: str, visibility_predicate: str = ""
) -> tuple[str, list]:
    """data_quality_flag counts per product, from a Gold table (backs the
    per-product quality FlagBars). Same cheap-aggregate rationale as
    :func:`quality_timeseries`. ``code_column``/``name_column`` are validated
    identifiers (one pair per source).

    ``tabela`` is part of the GRAIN, not a decoration: a produto's identity is
    (banco, tabela, código), and three PEVS produtos — madeira em tora, lenha,
    carvão vegetal — carry the SAME product_description in both halves. Grouping by
    the code alone happens to be exact today (the 289/291 code sets are disjoint),
    but it leaves the reader with no way to tell two identically-named bars apart —
    which is the defect ``labelProductRows`` exists to prevent everywhere else.
    Every Gold table carries the column, so this needs no per-source branch."""
    code_column = _validate_column(code_column, ALLOWED_PRODUCT_COLUMNS, "product column")
    name_column = _validate_column(name_column, ALLOWED_PRODUCT_COLUMNS, "product column")
    where = f"where {visibility_predicate}" if visibility_predicate else ""
    sql = f"""
        select
            {code_column}            as code,
            tabela,
            any_value({name_column}) as name,
            data_quality_flag,
            count(*)                 as n
        from `{table}`
        {where}
        group by {code_column}, tabela, data_quality_flag
    """
    return sql, []


def quality_by_source(
    table: str,
    *,
    source: str | None = None,
) -> tuple[str, list]:
    """data_quality_flag breakdown from ``serving_quality_by_source`` (backs quality).

    ``value_share`` weights the same breakdown by MONEY. It exists because the row
    count alone misleads: measured 2026-09-24 with the v1.90.0 detector, UNSCORED is
    58–85% of the rows in every banco and at most 0,43% of the value (PEVS). The mart
    weights IBGE by IGP-DI so that a row with a value always counts; see
    ``serving_quality_by_source.sql``.
    """
    conditions: list[str] = []
    params: list = []
    if source is not None:
        conditions.append("source = @source")
        params.append(bigquery.ScalarQueryParameter("source", "STRING", source))
    sql = f"""
        select
            source,
            data_quality_flag,
            n_rows,
            share,
            value_share
        from `{table}`
        {_where(conditions)}
        order by n_rows desc
    """
    return sql, params


# ── products / productTS — uniform across the three annual marts ──────────────
# All three marts (serving_{pevs,comex,comtrade}_annual) carry the same
# family/unit_native/base_unit/qty_native/qty_base set, so these two builders work
# for any source by swapping the code/name columns. ``unit`` = base_unit (the
# normalised unit), ``unit_native`` = the source label that qty_native is in.

# The rule that names a code's unit when its rows publish more than one (v1.108.8). In the UN
# COMTRADE mart that is 99 of the 100 codes (measured on prod 2026-11-23): almost always the
# real unit beside "Sem unidade (N/A)", and in 20 codes two real ones, such as 440311 in m³
# (7.038 rows) and in "Número de itens" (107 rows, all from one reporter). COMEX and the three
# IBGE marts have one unit per code. Until v1.108.8 each field was an independent
# ``any_value``: a code could come out as a count family with a mass unit, and the choice
# changed with whichever row BigQuery read first.
#
# The keys, in order: a KNOWN family before an unknown one (a row with no unit says nothing
# about how the code is measured, and it carries no quantity); then the family with the most
# rows; then the family's name, so a tie is settled the same way every time. ``products()``
# goes on to the (base_unit, unit_native) pair with the most rows inside that family, then
# to the pair's own text, which makes the order total over the distinct pairs.
# ``product_timeseries()`` stops at the family, which is all a point of the series carries.
# One constant, so the two cannot be ranked by different rules.
_UNKNOWN_FAMILY_LAST = "(family is null or family = 'desconhecida')"
_FAMILY_RANK = f"{_UNKNOWN_FAMILY_LAST}, family_rows desc, family"


def products(
    table: str,
    *,
    code_column: str,
    name_column: str,
    with_measure_kind: bool = False,
) -> tuple[str, list]:
    """Distinct product list ``(code, tabela, name, unit, unit_native, family)`` (backs
    `products`): one entry per produto, the trio (banco, tabela, código).

    ``family``, ``unit`` (the family's base unit) and ``unit_native`` describe ONE unit
    of the produto, picked as one struct by :data:`_FAMILY_RANK` and then the most common
    (base_unit, unit_native) pair inside the family. They always come from the same
    group of rows, and the order is total, so the same mart gives the same answer on
    every read. Rows in another unit keep their value in the per-product series and
    contribute no quantity: :func:`product_timeseries` sums each family apart.

    The counts that rank them, ``unit_rows`` and ``family_rows``, are rows of the analytical
    base (Gold): ``sum(source_rows)``, the Gold rows each mart row folds (v1.108.40). Until
    then they counted the mart's own rows, and since v1.108.33 one Gold group can fold into
    two mart rows (``absent_measures``), each adding one to its unit's count. No pick changes
    (measured on prod 2026-12-04, 256 codes): in PEVS, PAM, PPM and COMEX every code has one
    candidate unit in all its rows, so no count decides anything; in UN Comtrade, the one mart
    whose codes mix units (38 of 100), each mart row is one Gold row, and the two counts are
    the same number under any filter. Cost, by dry run: the ``source_rows`` column, +0.08 to
    +1.02 MB on the first four marts and +20.4 MB (+5.8%) on serving_comtrade_annual.

    The rows are grouped by the code AND the table at every level, so a code in both tables
    of a banco is two entries, each with its own unit. None is today (measured on prod
    2026-12-21: PEVS has 7 codes in 289 and 3 in 291, PPM 8 in 3939 and 6 in 74, and no code is
    in both). Every mart has ``tabela`` since v1.47.0, a constant in the single-table bancos
    (``5457``, ``ncm``, ``hs``), so the select is the same for all five. The table is what
    tells apart two produtos with the same NAME: madeira, lenha and carvão exist in both
    tables of PEVS under one name, and without it the "Participação por produto" donut and
    the product comparison showed two identical entries. Until v1.108.69 the list was grouped
    by the code alone, with the table lifted by ``any_value`` behind a ``with_tabela`` flag
    whose stated reason (a single-table mart has no such column) no longer held: a code in
    both tables would have been ONE entry under either half's table, and the origin filter
    (``productsInOrigin``) would have left it out of the other half.

    ``name`` and ``measure_kind`` stay ``any_value``: each is constant per produto in all five
    marts (measured on prod 2026-11-23: 0 codes with more than one of either), so any row
    gives the same answer.

    ``with_measure_kind`` adds ``measure_kind`` (stock | flow) — the livestock
    discriminator that ONLY ``serving_ppm_annual`` carries. The seam sets it for PPM
    so the herd (stock, value-less) can be told apart from animal-product flows (eggs,
    milk) that share the ``contagem`` family. Other marts have no such column, so the
    flag defaults False and the SELECT stays schema-compatible with them.
    """
    code_column = _validate_column(code_column, ALLOWED_PRODUCT_COLUMNS, "product column")
    name_column = _validate_column(name_column, ALLOWED_PRODUCT_COLUMNS, "product column")
    extras = ["measure_kind"] if with_measure_kind else []
    # Constant per produto (see the docstring): carried up through the two grouped levels
    # with any_value, then selected as it is.
    per_unit = "".join(f",\n                        any_value({c}) as {c}" for c in extras)
    per_code = "".join(f",\n                any_value({c}) as {c}" for c in extras)
    selected = "".join(f",\n            {c}" for c in extras)
    sql = f"""
        select
            code,
            tabela,
            name,
            unit_pick.base_unit   as unit,
            unit_pick.unit_native as unit_native,
            unit_pick.family      as family{selected}
        from (
            select
                code,
                tabela,
                any_value(name) as name,
                array_agg(
                    struct(family, base_unit, unit_native)
                    order by {_FAMILY_RANK}, unit_rows desc, base_unit, unit_native
                    limit 1
                )[offset(0)] as unit_pick{per_code}
            from (
                select
                    *,
                    sum(unit_rows) over (partition by code, tabela, family) as family_rows
                from (
                    select
                        {code_column}            as code,
                        tabela,
                        family,
                        base_unit,
                        unit_native,
                        sum(source_rows)         as unit_rows,
                        any_value({name_column}) as name{per_unit}
                    from `{table}`
                    group by {code_column}, tabela, family, base_unit, unit_native
                )
            )
            group by code, tabela
        )
        order by code, tabela
    """
    return sql, []


def product_timeseries(
    table: str,
    *,
    code_column: str,
    value_column: str = "val_yearfx_usd",
    year_start: int | None = None,
    year_end: int | None = None,
    codes: Sequence[str] = (),
    uf_codes: Sequence[str] = (),
    flow: str | None = None,
    sum_flows: tuple[str, ...] | None = None,
    customs: str | None = None,
    market: str | None = None,
    reporter_column: str | None = None,
    reporter_value: str | None = None,
    reporters: Sequence[str] = (),
    partners: Sequence[str] = (),
    has_measure_kind: bool = False,
    tabela: str | None = None,
    price_base: bool = False,
    rows: bool = False,
) -> tuple[str, list]:
    """Annual per-product series — value + quantities (backs productTS).

    ``total_qty_native`` is the statistical quantity in ``unit_native`` (used by
    the PEVS cross-source views, whose codes are single-family). It adds ``qty_native``
    across units, so it is meaningless for a code whose rows mix units — 99 of the 100
    UN COMTRADE codes (v1.108.8) — and no reader takes it there: its three readers
    (``seam_cross``) read PEVS and PAM, one unit per code. ``q_mass`` and
    ``q_vol`` are the family base unit (t for 'massa', m³ for 'volume') summed
    PER FAMILY via CASE — mass and volume are NEVER summed together, and a
    count/energy/area family contributes to neither (it has no display scale), so
    the snapshot can never mis-scale a non-mass/volume quantity nor blend units
    for a mixed-unit code.

    ``priced_value_<track>`` and ``priced_qty_<track>`` are the two halves of the implied
    price in each family track (:func:`_priced_sums`): the value and the quantity of the rows
    with BOTH measures, so their ratio is a price over one set of rows (v1.108.10). Until then
    the screen divided ``total_value`` (every row) by ``q_<track>`` (the rows with a quantity
    in that family), and in UN Comtrade, where a code's rows mix units, the price carried the
    value of the rows in another unit or with no quantity at all. In PEVS, PAM, PPM and COMEX
    the two forms give the same number today (measured on prod 2026-11-23: 0 code-years
    differ under the nominal, IPCA and IGP-DI columns), so there the change is one of
    construction. They read no column the sums above do not already read: the bytes billed
    do not change.

    ``family`` is the year's family by the rule :func:`products` ranks families with
    (:data:`_FAMILY_RANK`), over the year's Gold rows inside the filters (``sum(source_rows)``,
    as :func:`products` counts since v1.108.40; the same family in all 5.784 code-years of
    the five marts as the count of mart rows, measured on prod 2026-12-04): deterministic, and, in
    every year with a row in a known unit, the family :func:`products` names, for the 100
    COMTRADE codes, for Brazil and for every reporter (measured on prod 2026-11-23). A year
    with no known unit at all is 'desconhecida' (3 of Brazil's 1.404 code-years, 32 of the
    world's 1.792): it has no quantity to show. Under a narrower filter it can
    differ, because the reporters do not share one unit: with the reporter set to the
    United States, 440311 has more rows in "Número de itens" than in m³ in 2018–2021. So
    the serializer does not take it as the point's family when it knows the product's
    (``serializers._product_ts``); it remains the family of the readers that sum this
    series directly (``seam_cross``, PEVS and PAM), and the fallback.

    ``uf_codes`` optionally narrows to the producing/origin UFs (``state_acronym``)
    — the PEVS/COMEX marts carry it; empty/absent = national. Used by the
    cross-source views' per-UF scoping (the PEVS mass/volume series of each half +
    farm-gate price).

    ``flow`` optionally narrows to one trade direction (export/import) — only the
    trade marts carry a ``flow`` column, so callers pass it ONLY for trade sources
    (the seam's trade branch); production marts always receive ``None``, leaving the
    predicate absent. ``None`` + ``sum_flows`` sums ONLY those flows (for COMTRADE the
    primary totals :data:`COMTRADE_TOTAL_FLOWS`, so the re-export/re-import SUBSETS are
    not double-counted in an "all flows" total); ``None`` + no ``sum_flows`` sums every
    flow (the historical default; COMEX has no overlapping sub-flow so it passes None).

    ``customs`` (regime aduaneiro) and ``market`` (tipo de mercado) optionally narrow
    to one customs procedure / economic purpose — ONLY the COMTRADE mart carries
    ``customs_code`` and ``market_nature``, so callers pass them solely for
    ``un_comtrade``. ``None`` sums every regime / purpose (the total), so a request
    without them stays byte-identical to before those dimensions existed.

    ``reporter_*`` optionally pins ``reporter_iso_a3`` to one country (Brazil) for
    the multi-reporter COMTRADE mart, so the banco's OWN per-product series is
    Brazil's view rather than a sum over every reporter (which would conflate the
    whole world's trade in the all-reporters years). Production/COMEX marts have no
    reporter dimension, so their callers leave these ``None``.

    ``tabela`` optionally pins ONE SIDRA table (see :func:`_tabela`). The cross-source
    PEVS quantity series pass it: each is one half of the survey, and without the pin
    the family sum mixed native extraction (t289) with planted silviculture (t291) —
    9.5× the extraction mass and 8.4× its volume in 2024 (v1.106.0). ``None`` keeps the
    query byte-identical to before the parameter existed.

    ``price_base`` reads the month the summed column is at in the same select
    (:func:`_price_base_select`). The snapshot never asks — its overview read dates it —
    but the per-UF read (``/api/product-ts``, v1.108.3) is a request of its own, cached on
    its own, and across a build it can come back at another month than the snapshot.

    ``rows`` adds the Gold rows each (product, year) sums (:func:`_source_rows_select`). The
    snapshot asks: its series is the one the hero's "Linhas" counter sums when no
    geography narrows the screen.
    """
    code_column = _validate_column(code_column, ALLOWED_PRODUCT_COLUMNS, "product column")
    value_column = _validate_column(value_column, ALLOWED_VALUE_COLUMNS, "value_column")
    conditions: list[str] = []
    params: list = []
    _year_bounds(conditions, params, year_start, year_end)
    _tabela(conditions, params, tabela)
    _in_array(conditions, params, code_column, "codes", codes)
    _in_array(conditions, params, "state_acronym", "uf_codes", uf_codes)
    _flow(conditions, params, flow, sum_flows=sum_flows)
    _customs(conditions, params, customs)
    _market_nature(conditions, params, market)
    _reporter(conditions, params, reporter_column, reporter_value)
    _in_array(conditions, params, "reporter_iso_a3", "reporters", reporters)
    _in_array(conditions, params, "partner_iso_a3", "partners", partners)
    base = _source_rows_select(rows) + _price_base_select(value_column, price_base)
    # The window counts each family's Gold rows (`source_rows`) inside the year AFTER the
    # filters, so the family ranks over exactly the rows the sums below add. It reads one
    # column the sums do not, unless `rows` already asks for it (dry run 2026-12-04, a read of
    # every year: +0.08 to +1.02 MB on the PEVS, PAM, PPM and COMEX marts, +20.4 MB on
    # serving_comtrade_annual). The subquery's `*` also carries `source_rows` up to the outer
    # sum when `rows` asks for it.
    sql = f"""
        select
            {code_column}       as code,
            reference_year,
            {_value_sum(value_column, has_measure_kind)} as total_value,
            sum(qty_native)     as total_qty_native,
            sum(case when family = 'massa' then qty_base end)  as q_mass,
            sum(case when family = 'volume' then qty_base end) as q_vol,
            sum(case when family = 'contagem' then qty_base end) as q_count,
            {_priced_sums(_value_expr(value_column, has_measure_kind))}
            array_agg(family order by {_FAMILY_RANK} limit 1)[offset(0)] as family{base}
        from (
            select
                *,
                sum(source_rows) over (
                    partition by {code_column}, reference_year, family
                ) as family_rows
            from `{table}`
            {_where(conditions)}
        )
        group by {code_column}, reference_year
        order by {code_column}, reference_year
    """
    return sql, params


def currency_eras(table: str) -> tuple[str, list]:
    """The Brazilian currency eras from the ``historical_currency_factors`` seed.

    One row per era (Mil Cruzeiros, Mil Cruzados, …, Mil Reais). The seed is the ONLY
    place that knows where a currency reform falls, so a NOMINAL BRL comparison across
    eras — 1974's cruzeiro against 2024's real — has to be decided against it and never
    against a hardcoded 1994. Tiny (single-digit rows) and memoized by the caller.
    """
    sql = f"""
        select
            unit_of_measure,
            cast(year_from as int64) as year_from,
            cast(year_to   as int64) as year_to
        from `{table}`
        order by year_from
    """
    return sql, []


def source_metadata(table: str, *, source: str | None = None) -> tuple[str, list]:
    """Per-source provenance from ``gold_source_metadata`` (backs dataStore.meta)."""
    conditions: list[str] = []
    params: list = []
    if source is not None:
        conditions.append("source = @source")
        params.append(bigquery.ScalarQueryParameter("source", "STRING", source))
    sql = f"""
        select
            source,
            gold_table,
            cadence,
            year_start,
            year_end,
            total_rows,
            products_total,
            ufs_total,
            last_refresh
        from `{table}`
        {_where(conditions)}
        order by source
    """
    return sql, params


def _declared_coverage_select(value_column: str, enabled: bool) -> str:
    """The coverage pair of a corrected trade read, ``total_usd`` and ``unvalued_usd``, as extra
    SELECT items appended after the last one: the declared US$ of each group, and the part of it
    on rows with no value in ``value_column``.

    The metre the partner ranking, the Sankey and the seasonality already carry, never the value
    shown. A SUM skips a NULL in silence, so a corrected total over a year in which part of the
    trade has no deflator index yet is a total over part of that year: the latest COMEX month
    lands before the US CPI-U of that month (Gold leaves ``val_real_cpi_usd`` NULL until it
    arrives), and its corrected value would fall out of the year without a word. Exact at the
    annual marts' grain: rows that lack a measure their group carries form their own mart row
    (``macros/absent_measures.sql``), so ``unvalued_usd`` is the declared US$ of exactly the
    rows with no corrected value.

    "" when not asked: a read in the declared US$ itself has nothing to measure.
    ``value_column`` is caller-validated against ALLOWED_VALUE_COLUMNS.
    """
    if not enabled:
        return ""
    return (
        ",\n            sum(val_yearfx_usd) as total_usd,"
        f"\n            sum(if({value_column} is null, val_yearfx_usd, null)) as unvalued_usd"
    )


def cross_annual(
    table: str,
    *,
    measure_column: str,
    flow: str | None = None,
    code_column: str | None = None,
    codes: Sequence[str] = (),
    reporter_column: str | None = None,
    reporter_value: str | None = None,
    year_start: int | None = None,
    year_end: int | None = None,
    uf_codes: Sequence[str] = (),
    price_base: bool = False,
    coverage: bool = False,
) -> tuple[str, list]:
    """Annual single-measure series for the cross-source view (backs crossSeries points).

    Raw magnitude (the snapshot scales ÷1e9 / ÷1e6). ``codes`` optionally narrows to
    a commodity (per-source code) for market share. ``reporter_*`` pins a geo column
    (reporter_iso_a3 OR partner_iso_a3) to one country (Brazil) for the per-country
    COMTRADE metrics — exp/imp_value filter the reporter, partner_exp the partner;
    ``world_exp`` omits it to sum over every reporter. (A price is not a single measure:
    ``exp_price`` and the FOB price read :func:`cross_price_annual`, which pairs its halves.)

    ``uf_codes`` optionally narrows to the origin UFs (``state_acronym``) — ONLY the
    COMEX mart carries it, so callers pass it solely for ``mdic_comex`` metrics
    (the per-UF cross-source scoping); COMTRADE callers leave it empty.

    A corrected measure (the Cruzamento entre fontes reads the trade series corrected by the US
    CPI-U since v1.108.44) can carry its price base (``price_base``, :func:`_price_base_select`)
    and the declared US$ it covers (``coverage``, :func:`_declared_coverage_select`), both in the
    select that sums it. Off by default: every other caller builds the SQL it built before.
    """
    measure_column = _validate_column(measure_column, ALLOWED_VALUE_COLUMNS, "value_column")
    conditions: list[str] = []
    params: list = []
    _year_bounds(conditions, params, year_start, year_end)
    if code_column is not None:
        _in_array(conditions, params, code_column, "codes", codes)
    _flow(conditions, params, flow)
    _in_array(conditions, params, "state_acronym", "uf_codes", uf_codes)
    _reporter(conditions, params, reporter_column, reporter_value)
    extra = _price_base_select(measure_column, price_base) + _declared_coverage_select(
        measure_column, coverage
    )
    sql = f"""
        select
            reference_year,
            sum({measure_column}) as value{extra}
        from `{table}`
        {_where(conditions)}
        group by reference_year
        order by reference_year
    """
    return sql, params


def cross_price_annual(
    table: str,
    *,
    value_column: str,
    qty_column: str,
    flow: str | None = None,
    code_column: str | None = None,
    codes: Sequence[str] = (),
    year_start: int | None = None,
    year_end: int | None = None,
    uf_codes: Sequence[str] = (),
    price_base: bool = False,
    coverage: bool = False,
) -> tuple[str, list]:
    """Annual price halves for the cross-source prices: ``total_value``, ``total_qty`` and
    the pair ``priced_value`` / ``priced_qty`` (:func:`_priced_pair`), per year.

    Backs the COMEX export price (``exp_price`` in Cruzamento entre fontes, US$/kg), the
    FOB side of Preço: porteira vs. FOB and the price per industrialization level of Valor
    agregado. All three used to divide two separate series, ``exp_value`` ÷ ``exp_weight``,
    each summing its own rows: a shipment with a value and no net weight entered the
    numerator only, and the price rose by its value. The division of this pair is a price
    by construction, and ``priced_value ÷ total_value`` is the share of the year's value
    that stands behind it — the coverage the screen names when it falls short
    (``pricedShare``). ``total_value`` and ``total_qty`` are the year's whole value and
    quantity, each over its own rows: totals to show, never the halves of a division.

    Same filters as :func:`cross_annual` (codes, origin UFs, year window, one flow), so a
    price is scoped exactly like the value and weight series beside it. ``qty_column`` is
    validated against the same allowlist as ``value_column`` — an identifier cannot be a
    bind parameter.

    A corrected ``value_column`` (the Cruzamento's export price, by the US CPI-U since
    v1.108.44) pairs the same way: a row enters both halves only with the weight AND the
    corrected value, so a month whose index is not out yet leaves both, never one. Its price
    base (``price_base``) and the declared US$ it covers (``coverage``) come from the same
    select, as in :func:`cross_annual`.
    """
    value_column = _validate_column(value_column, ALLOWED_VALUE_COLUMNS, "value_column")
    qty_column = _validate_column(qty_column, ALLOWED_VALUE_COLUMNS, "qty_column")
    conditions: list[str] = []
    params: list = []
    _year_bounds(conditions, params, year_start, year_end)
    if code_column is not None:
        _in_array(conditions, params, code_column, "codes", codes)
    _flow(conditions, params, flow)
    _in_array(conditions, params, "state_acronym", "uf_codes", uf_codes)
    extra = _price_base_select(value_column, price_base) + _declared_coverage_select(
        value_column, coverage
    )
    sql = f"""
        select
            reference_year,
            sum({value_column}) as total_value,
            sum({qty_column}) as total_qty,
            {_priced_pair(value_column, qty_column)}{extra}
        from `{table}`
        {_where(conditions)}
        group by reference_year
        order by reference_year
    """
    return sql, params


# ── Raw table inspection (the "Dados" perspective) ─────────────────────────────
# Researchers browse the actual rows of a banco's Gold table + serving marts to verify
# data line-by-line. The (banco, table) pair is allowlisted in the gateway; here every
# interpolated IDENTIFIER (order-by + filter columns) is validated against the TABLE'S
# OWN live schema — the column set IS the allowlist — and every filter VALUE stays a
# bound @param. limit/offset are int-coerced literals (BigQuery forbids a parameter in
# LIMIT/OFFSET), so they cannot carry injection.

# Cap a page so one read can never pull an unbounded payload (the cost guard in
# run_query is the BYTES backstop; this bounds the ROW/JSON size).
RAW_TABLE_MAX_LIMIT = 500

# Comparison operators a filter may use → the SQL operator. contains/is_null/not_null
# are handled separately (a LIKE pattern / no bound value).
_RAW_FILTER_OPS = {"eq": "=", "ne": "!=", "gt": ">", "ge": ">=", "lt": "<", "le": "<="}


def _bq_param_type(bq_type: str) -> str:
    """Map a BigQuery column type to the bind-parameter type for a filter value."""
    t = (bq_type or "").upper()
    if t in ("INTEGER", "INT64"):
        return "INT64"
    if t in ("FLOAT", "FLOAT64", "NUMERIC", "BIGNUMERIC"):
        return "FLOAT64"
    if t in ("BOOLEAN", "BOOL"):
        return "BOOL"
    return "STRING"


def _coerce_filter_value(param_type: str, raw: object) -> object:
    """Coerce a filter value to the column's bind type. Raises ValueError (→ HTTP 400,
    never an uncaught 500) for a value that doesn't fit the column — a missing/None value,
    a non-numeric string on a numeric column, or a non-finite (inf/nan) float."""
    if raw is None:
        raise ValueError("Informe um valor para este operador de filtro.")
    try:
        if param_type == "INT64":
            return int(raw)
        if param_type == "FLOAT64":
            v = float(raw)
            if not math.isfinite(v):
                raise ValueError("non-finite")
            return v
    except (TypeError, ValueError):
        raise ValueError(
            f"O valor {raw!r} não é compatível com o tipo da coluna ({param_type})."
        ) from None
    if param_type == "BOOL":
        return str(raw).strip().lower() in ("true", "1", "yes", "sim")
    return str(raw)


def _raw_filter_predicate(
    conditions: list[str], params: list, f: dict, columns_types: dict, i: int
) -> None:
    """Append one parameterized filter predicate. ``f`` is ``{col, op, val}``; the column
    is validated against the table schema and the value is bound by the column type."""
    col = _validate_column(f["col"], frozenset(columns_types), "filter column")
    op = f.get("op", "eq")
    if op == "is_null":
        conditions.append(f"`{col}` is null")
        return
    if op == "not_null":
        conditions.append(f"`{col}` is not null")
        return
    pname = f"f{i}"
    if op == "contains":
        # Case-insensitive substring match on any column type — CONTAINS_SUBSTR takes the
        # search as a plain bound literal (no LIKE wildcards to escape / over-match). A
        # missing/None value is rejected with 400 (like the comparison ops), not silently
        # turned into the literal string "None" (which would match rows containing 'none').
        val = f.get("val")
        if val is None:
            raise ValueError("Informe um valor para este operador de filtro.")
        conditions.append(f"contains_substr(`{col}`, @{pname})")
        params.append(bigquery.ScalarQueryParameter(pname, "STRING", str(val)))
        return
    sqlop = _RAW_FILTER_OPS.get(op)
    if sqlop is None:
        raise ValueError(f"Operador de filtro {op!r} inválido.")
    ptype = _bq_param_type(columns_types[col])
    # A STRING-typed bind compares against CAST(col AS STRING) so a DATE/TIMESTAMP column
    # (which binds as STRING) does not raise a BigQuery type mismatch; numeric/bool direct.
    lhs = f"cast(`{col}` as string)" if ptype == "STRING" else f"`{col}`"
    conditions.append(f"{lhs} {sqlop} @{pname}")
    params.append(
        bigquery.ScalarQueryParameter(pname, ptype, _coerce_filter_value(ptype, f.get("val")))
    )


def raw_table_rows(
    table: str,
    *,
    columns_types: dict,
    limit: int,
    offset: int = 0,
    order_by: str | None = None,
    order_dir: str = "asc",
    filters: Sequence[dict] = (),
    visibility_predicate: str = "",
    stable_order: bool = False,
) -> tuple[str, list]:
    """``SELECT *`` over one allowlisted table, optionally ordered + filtered, paginated.

    Used when an ORDER BY / filter is requested OR (for a Gold fact) when the F7 visibility
    gate must apply — a plain ungated browse goes through the FREE ``tabledata.list`` path
    (gateway.fetch_table_rows). ``columns_types`` is the table's live schema ``{name: bq_type}``;
    order-by + filter columns are validated against it (the schema IS the allowlist) and filter
    values stay bound. ``visibility_predicate`` is the F7 gate (a NOT EXISTS over
    dim_produto_visibility built by visibility_clause from fixed maps — injection-safe); when
    given it is ANDed in so a commodity marked indisponível never appears in the raw browse."""
    conditions: list[str] = []
    params: list = []
    for i, f in enumerate(filters):
        _raw_filter_predicate(conditions, params, f, columns_types, i)
    if visibility_predicate:
        conditions.append(visibility_predicate)
    order_clause = ""
    if order_by:
        col = _validate_column(order_by, frozenset(columns_types), "order_by column")
        direction = "desc" if str(order_dir).lower() == "desc" else "asc"
        order_clause = f"order by `{col}` {direction}"
    elif conditions or stable_order:
        # ``stable_order``: a plain browse of a VIEW lands here too — a view has no storage
        # for the free tabledata.list route (gateway._is_listable) — and needs the same
        # deterministic paging as a filtered one.
        # This filtered/gated path runs one BigQuery job PER PAGE, and BigQuery guarantees
        # NO result ordering without ORDER BY — so a bare LIMIT/OFFSET can duplicate/skip
        # rows across pages (a researcher filtering + paging would see the same row twice
        # and miss others). When the caller requests no explicit sort, order by every column
        # (schema order) as a deterministic tiebreak so offset pagination is stable. The
        # column names come from the live schema (the allowlist), never request-derived. (A
        # truly unfiltered/ungated browse never reaches here — it uses the free tabledata.list
        # storage-ordered path — so this only stabilises the query path that needs it.)
        tiebreak = ", ".join(f"`{c}`" for c in columns_types)
        order_clause = f"order by {tiebreak}" if tiebreak else ""
    lim = max(1, min(int(limit), RAW_TABLE_MAX_LIMIT))
    off = max(0, int(offset))
    sql = f"""
        select * from `{table}`
        {_where(conditions)}
        {order_clause}
        limit {lim} offset {off}
    """
    return sql, params


def raw_table_count(
    table: str,
    *,
    columns_types: dict,
    filters: Sequence[dict] = (),
    visibility_predicate: str = "",
) -> tuple[str, list]:
    """``COUNT(*)`` under the same filters (the pagination total). Unfiltered + ungated counts
    use the table's cached ``num_rows`` (free) instead — see gateway.fetch_table_count. A Gold
    fact passes ``visibility_predicate`` (the F7 gate) so the denominator matches the gated page
    (a hidden commodity is excluded from both)."""
    conditions: list[str] = []
    params: list = []
    for i, f in enumerate(filters):
        _raw_filter_predicate(conditions, params, f, columns_types, i)
    if visibility_predicate:
        conditions.append(visibility_predicate)
    sql = f"select count(*) as n from `{table}` {_where(conditions)}"
    return sql, params


# banco token → (Gold fact table, the column holding that source's EXACT product code).
# Lives here, in the flask-free module, because TWO callers need it and they must agree on
# what "this commodity still has Gold data" means: gateway.fetch_orphan_produtos (the
# researcher-facing Descontinuados worklist, flask-caching memoized) and
# doctor._check_orphan_lifecycle (runs inside a bare `embrapa doctor`, so it cannot import
# gateway). Duplicating the map would let the operator's health check and the UI disagree
# about which produtos are orphans.
#
# NOTE the granularity differs per banco and MUST match the catalog's registration
# granularity for the exact-match join to mean anything: comex is 8-digit NCM, comtrade
# 6-digit HS, the IBGE bancos their SIDRA codes.
GOLD_CODE_SOURCES: dict[str, tuple[str, str]] = {
    "pevs": ("gold_pevs_production", "product_code"),
    "comex": ("gold_comex_flows", "ncm_code"),
    "comtrade": ("gold_comtrade_flows", "cmd_code"),
    "pam": ("gold_pam_production", "product_code"),
    "ppm": ("gold_ppm_production", "product_code"),
}
