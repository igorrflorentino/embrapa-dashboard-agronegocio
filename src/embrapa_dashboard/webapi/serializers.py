"""seam output → contracts.js JSON shapes.

Pure functions (no I/O, no Flask) so they unit-test in isolation. Each turns a
``seam`` result (pandas DataFrames for the snapshot; plain dicts for the cross
producers) into the exact shape the reused React views consume — see
``PLANS/react_migration_contract_map.md`` §2 for the field-by-field mapping and
the magnitude rules (productTS.v in millions, overviewTS.v in billions, mass
quantity in mil t, volume in mi m³).

What is NOT done here (by design — these are client-side registries the views
already own, joining them server-side would duplicate + drift): UF tile coords
``col``/``row``, quality-flag ``label``/``color``, ``bancoMeta``/``metricMeta``.
The JS data layer decorates the rows we emit (keyed by ``uf`` / flag ``id``).
"""

from __future__ import annotations

import math
from typing import Any
from zoneinfo import ZoneInfo

import pandas as pd

from embrapa_dashboard import __version__ as _APP_VERSION
from embrapa_dashboard import release

from . import comex_period, measures
from . import format as fmt
from . import price_base as pbase

# Sentinel so a genuine "no release date" (None) is cached instead of re-read forever.
_UNRESOLVED = object()
_APP_RELEASE_LABEL: str | object | None = _UNRESOLVED

# Gold timestamps are UTC; the dashboard provenance stamp is displayed in
# Brasília time (e.g. "28 mai 2026 · 04:30 BRT").
_SAO_PAULO = ZoneInfo("America/Sao_Paulo")

# Gold/PEVS physical-unit family is pt-BR ('massa'); the views key on the
# English 'mass' (dataFilters.js: `pt.family === 'mass'`). Map at the boundary.
# 'contagem' (head/eggs — PPM livestock) → 'count': without it the herd had no
# JS-side family and rendered no quantity.
_FAMILY_JS = {"massa": "mass", "volume": "volume", "contagem": "count"}

# data_quality_flag id → the qualityTs contract key (contracts.js qualityTs).
# These are the REAL Gold flags: the 14-value domain of macros/data_quality_flag.sql +
# macros/quality_outlier_ctes.sql (ON in prod), the trade-only MISSING_WEIGHT
# (COMEX inline CASE; COMTRADE since v1.90.0) and the PAM-only AREA_INCONSISTENT. The earlier
# ESTIMATED/OUTLIER/BOUNDARY_HISTORIC keys were the prototype's synthetic
# taxonomy — Gold never emits them, so they silently dropped real rows out of the
# quality charts.
_FLAG_KEY = {
    "OK": "ok",
    "MISSING_VALUE": "missing_value",
    "MISSING_QUANTITY": "missing_quantity",
    "MISSING_WEIGHT": "missing_weight",
    "INCOMPLETE": "incomplete",
    # Q1 outlier/problemático tiers (emitted only when enable_quality_outliers is on).
    "OUTLIER_QUANTITY": "outlier_quantity",
    "PROBLEMATIC_QUANTITY": "problematic_quantity",
    "OUTLIER_VALUE": "outlier_value",
    "PROBLEMATIC_VALUE": "problematic_value",
    # Reserved for a FUTURE auto-fill pipeline (accepted-but-absent, 0 today — like the
    # outlier tiers when the var is off). No Gold CASE emits them yet.
    "INFERRED_QUANTITY": "inferred_quantity",
    "INFERRED_VALUE": "inferred_value",
    # PAM-only: planted < harvested area (a SIDRA source error). Emitted by gold_pam_production.
    "AREA_INCONSISTENT": "area_inconsistent",
    # IBGE bancos (v1.92.0, macros/isolated_spike.sql): a large value in ONE year that makes
    # its state's series jump — what the price detector cannot see.
    "ISOLATED_SPIKE": "isolated_spike",
    # The detector could not RUN on the row (macros/quality_outlier_ctes.sql ·
    # quality_scored). Kept apart from "ok" because "examined and cleared" and "never
    # examined" are different claims — and on PAM only 33,6% of the OK rows had actually
    # been examined (measured on prod 2026-09-06).
    "UNSCORED": "unscored",
}

# data_quality_flag id → pt-BR display label (the end user reads the donut/legend).
# The frontend's QUALITY_FLAGS registry lacks INCOMPLETE/MISSING_WEIGHT, so without
# a server-supplied label decorate.js falls back to the raw English id — a pt-BR
# rule violation. Emitting the label here keeps the chart Portuguese end-to-end.
# Labels say what the row IS in plain words (v1.93.0; the old "Contrato de Dados" wording
# — "Normais", "Valor atípico (válido)" — had to be decoded). The frontend's data.js
# QUALITY_FLAGS carries the same labels; tests/test_flag_label_parity.py fails if they differ.
_FLAG_LABEL_PT = {
    "OK": "Sem ressalva",
    "MISSING_VALUE": "Sem valor",
    "MISSING_QUANTITY": "Sem quantidade",
    "MISSING_WEIGHT": "Sem peso",
    "INCOMPLETE": "Sem valor nem quantidade",
    # Q1 outlier (atípico = valid) vs problemático (probable typing/entry error).
    "OUTLIER_QUANTITY": "Quantidade muito alta",
    "PROBLEMATIC_QUANTITY": "Quantidade provavelmente errada",
    "OUTLIER_VALUE": "Valor muito alto",
    "PROBLEMATIC_VALUE": "Valor provavelmente errado",
    # Reserved tier for a future auto-fill pipeline (0 today).
    "INFERRED_QUANTITY": "Quantidade estimada",
    "INFERRED_VALUE": "Valor estimado",
    # PAM-only: planted area < harvested area (a SIDRA source error, agronomically impossible).
    "AREA_INCONSISTENT": "Área plantada menor que a colhida",
    # A large value in a single year, which makes the state series jump (see data.js ·
    # QUALITY_FLAGS).
    "ISOLATED_SPIKE": "Pico num único ano",
    # No basis to evaluate — not a defect of the record (see data.js · QUALITY_FLAGS).
    "UNSCORED": "Sem base para avaliar",
}


def _fam(value: Any) -> str:
    return _FAMILY_JS.get(value, value if isinstance(value, str) else "")


def _num(value: Any) -> float:
    """Coerce to a JSON-safe float (NaN/None → 0.0)."""
    try:
        f = float(value)
    except (TypeError, ValueError):
        return 0.0
    return 0.0 if math.isnan(f) else f


def _measure(value: Any) -> float | None:
    """Coerce a MEASURE to a JSON-safe float, preserving ABSENCE as ``None``.

    The sibling of :func:`_num`, and the distinction is load-bearing. ``_num`` maps
    NULL/NaN → 0.0, which is right for a COUNT (no rows really is zero rows) and WRONG
    for a measure: a deflated value the index does not reach (IPCA starts 1980, PAM
    starts 1974; EUR starts 1999) is ABSENT, not zero. Coercing it to 0.0 made the
    chart draw a flat zero for six to twenty-five years and the "variação acumulada"
    KPI divide by that zero and print "+0%" — an affirmative claim the data never made.

    ``None`` survives to JSON as ``null``, which is exactly what the consumers already
    expect for absence: Plotly leaves a GAP (connectgaps defaults to false) and the
    pt-BR formatters (``fmtSigned``/``numBR``/``pctBR``) already render it as '—'.

    Value columns need this, and so does every QUANTITY. A quantity is read straight from
    the source and carries no index dependency — measured on prod 2026-09-06, ``qty_base``
    is NULL in 0 of 42.529 mart rows across PEVS/PAM/PPM — but the readers pivot it by
    family, ``sum(case when family = … then qty_base end)``, and that sum is NULL for a
    group with no row of the family. ``_num`` turned it into a measured zero:

    * the per-product ``q`` (:func:`_product_ts`, v1.108.8) is the quantity in the
      PRODUCT's unit, and a UN COMTRADE year can have none (no row in that unit, or rows
      in it with no quantity);
    * one product's ``q_mass``/``q_vol``/``q_count`` (:func:`serialize_products_by_uf`,
      v1.108.26): NULL in every family but the product's own;
    * the productivity frame (:func:`serialize_productivity`, v1.108.26), one crop's
      ``sum(qty_native)`` and ``sum(area_harvested_ha)`` by (year, UF);
    * the cross-product grids — the UF tiles, the UF × year grid, the município cube and the
      overview's yearly totals — whose families are summed ACROSS products. They used to
      keep ``_num``, and a group with rows but none of the family read 0 (measured on
      prod 2026-12-04: the volume of all 1.403 UF-years of the PAM snapshot and of 251 of
      COMEX's 868; the mass of 34 UF-years of a PEVS açaí + timber basket, where DF and RJ
      record timber and no açaí). The screens then said the source records the quantity as
      zero, which no source said. Whether a group
      with no row of the family IS a zero is the banco's to say, not the serializer's: COMEX
      records every export, so there it is one (``recordsEveryOperation`` in the client's
      banco descriptor); a survey that did not record a family says nothing about it.

    In the IBGE and COMEX marts no code-year has a NULL quantity in its own unit, nationally
    or by UF (measured on prod 2026-11-23), and no PAM crop × year × UF lacks its production
    or its harvested area (0 of 18.158, 2026-11-29), so a product's quantity in its OWN
    family reads the same under both coercions; what reads null instead of 0 is a family
    the group does not have.
    """
    if value is None:
        return None
    try:
        f = float(value)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(f) else f


def _measure_scaled(value: Any, divisor: float) -> float | None:
    """:func:`_measure` divided by a display scale, with absence surviving the scaling."""
    m = _measure(value)
    return None if m is None else m / divisor


def _empty(df: pd.DataFrame | None) -> bool:
    return df is None or getattr(df, "empty", True)


def _str_or_none(value: Any) -> str | None:
    """A text column as a non-empty ``str``, else ``None`` — pandas hands a missing text
    back as ``None`` or ``NaN`` depending on the dtype, and NaN is not valid JSON."""
    return value if isinstance(value, str) and value else None


def _count_totals(row: Any) -> dict[str, float | None]:
    """The two count totals of a row that sums ACROSS products (``sql._count_split``), un → mi un.

    They are never added together. ``q_count_stock`` is the herd (heads at year end) and
    ``q_count_flow`` is counted production (eggs, fruits): one figure for both put 3.80 bi
    eggs under "cabeças" on the Geografia map (Mato Grosso 2025). Absent → ``None``, like
    every quantity a group may not have (see :func:`_measure`): the stock is a structural
    NULL in every banco without ``measure_kind``, and the COMEX readers carry no count
    column at all."""
    return {
        "q_count_stock": _measure_scaled(getattr(row, "q_count_stock", None), 1e6),
        "q_count_flow": _measure_scaled(getattr(row, "q_count_flow", None), 1e6),
    }


def _source_rows(row: Any) -> dict[str, int | None]:
    """The Gold rows one output row sums, as ``rows`` — only when the read counted them.

    The hero's "Linhas" counter sums them over what the screen draws (v1.108.9): the
    snapshot's ``productTS`` and ``ufYearly``, the basket cube and the município cube ask
    for ``source_rows`` (``sql._source_rows_select``). A frame without the column was not
    asked, and its rows carry no ``rows`` key: the client reads that as "not counted" and
    falls back to an estimate it labels as one, never as zero rows."""
    if not hasattr(row, "source_rows"):
        return {}
    return {"rows": _int_or_none(row.source_rows)}


# ── snapshot ──────────────────────────────────────────────────────────────────


def _snapshot_gap(df: pd.DataFrame | None) -> dict | None:
    """The snapshot's ``valueGap``: which periods of the banco's history the active
    convention cannot value (``rows_without_value`` / ``rows_with_value`` per year, and per
    month for COMEX). ``None`` when nothing is missing.

    Global on purpose: a missing index nulls EVERY row of its period whatever product, UF
    or flow the browser selects — the list is exact for any client-side filter. No
    ``share``: that depends on the selection, which lives in the browser.

    COMEX (the frame has ``reference_month``): a year with some valued month is ``partial``,
    and ``months`` names its missing ones (2026 → [8]) so the note says "parte de 2026
    (agosto)", never "2026" (v1.79.0).

    The annual bancos (v1.80.0): a year counts only when NONE of its rows has a value. Their
    Gold deflates by the year's mean index (all twelve months, v1.103.0), so the convention's
    reach is all-or-nothing per year; a year with some valued rows is a row-level absence,
    which the quality flag covers, not a hole in the convention.

    ``valuedRange`` — the first and last year WITH value — lets the note say why: a hole
    before it is an index series that starts later, one after it an index not ingested yet.
    """
    if _empty(df):
        return None
    anos = pd.to_numeric(df["reference_year"], errors="coerce")
    sem = pd.to_numeric(df["rows_without_value"], errors="coerce").fillna(0) > 0
    com = pd.to_numeric(df["rows_with_value"], errors="coerce").fillna(0) > 0
    valued = sorted({int(y) for y in anos[com].dropna()})
    mensal = "reference_month" in df.columns
    if mensal:
        years = sorted({int(y) for y in anos[sem].dropna()})
    else:
        years = sorted({int(y) for y in anos[sem & ~com].dropna()})
    if not years:
        return None
    partial = [y for y in years if y in set(valued)] if mensal else []
    months = {
        str(y): sorted(int(m) for m in df.loc[sem & (anos == y), "reference_month"])
        for y in partial
    }
    return {
        "years": years,
        "partial": partial,
        "months": months,
        "valuedRange": [valued[0], valued[-1]] if valued else None,
        "share": None,
    }


def _covering(gap: dict | None, alternatives: dict | None) -> list[str]:
    """The other corrections (same currency) that value EVERY whole year of ``gap`` — a
    year counts only with no valueless row and at least one valued one. [] when none.

    PAM/PPM in R$ · IPCA have no value in 1974–1979 (IPCA starts in 1980); IGP-DI reaches
    them once it is ingested from 1974 (v1.81.0), and the note says so. An empty frame is
    no information, never "covers".
    """
    if not gap or not alternatives:
        return []
    years = set(gap["years"]) - set(gap["partial"])
    if not years:
        return []
    out = []
    for correction, df in alternatives.items():
        if _empty(df):
            continue
        anos = pd.to_numeric(df["reference_year"], errors="coerce")
        sem = pd.to_numeric(df["rows_without_value"], errors="coerce").fillna(0)
        com = pd.to_numeric(df["rows_with_value"], errors="coerce").fillna(0)
        cobertos = {int(y) for y in anos[(sem == 0) & (com > 0)].dropna()}
        if years <= cobertos:
            out.append(correction)
    return out


def serialize_snapshot(snap: dict) -> dict:
    """seam.snapshot() (DataFrames) → BancoSnapshot (contracts.js:45)."""
    gap = _snapshot_gap(snap.get("value_gap_rows"))
    if gap:
        gap["coveredBy"] = _covering(gap, snap.get("value_gap_alternatives"))
    return {
        # The periods the active convention does not reach (v1.79.0/v1.80.0) — see _snapshot_gap;
        # and the corrections that do reach them (v1.81.0) — see _covering.
        "valueGap": gap,
        "products": _products(snap.get("products")),
        # The same product list: each point of a series carries its product's family.
        "productTS": _product_ts(snap.get("product_ts"), snap.get("products")),
        "overviewTS": _overview_ts(snap.get("overview_ts")),
        "ufData": _uf_data(snap.get("uf_data")),
        "ufYearly": _uf_yearly(snap.get("uf_yearly")),
        "quality": _quality(snap.get("quality")),
        "qualityTs": _quality_ts(snap.get("quality_ts")),
        "qualityByProduct": _quality_by_product(snap.get("quality_by_product")),
        "valueLabel": snap.get("value_label", ""),
        # The month at whose prices the corrected column is, read in the SAME query that summed the
        # series (v1.105.0). `null` in nominal value, or while the table does not carry the base.
        "priceBase": snap.get("price_base"),
        # Years in which the BRL changed identity, for the ACTIVE value column (empty in every
        # convention that is not nominal in R$). It is what lets the screen refuse the "variação
        # acumulada" between 1974 and 2024 in nominal values — the ratio exists, but it compares
        # thousand cruzeiros with reais and gives +5.237.412.820.780.295%.
        "valueEraBreaks": [int(y) for y in (snap.get("value_era_breaks") or [])],
        "preview": False,
        "_synthetic": False,
        # COMEX only: `codePeriods` and `hiddenCells`, the two halves of the single zero rule
        # (comex_period; data contract §3.9). Both or neither: without them the client reads
        # COMEX as it did before the rule.
        **comex_period.payload(snap.get("comex_rule")),
    }


def _int_or_none(value: Any) -> int | None:
    """Coerce a numpy/pandas number to a JSON-safe int, or None for NaN/missing."""
    try:
        if value is None:
            return None
        f = float(value)
        return None if math.isnan(f) else int(f)
    except (TypeError, ValueError):
        return None


def _refresh_label(ts: Any) -> str | None:
    """UTC Gold timestamp → 'DD mês YYYY · HH:MM BRT' (Brasília, pt-BR), or None."""
    if ts is None:
        return None
    try:
        t = pd.Timestamp(ts)
    except (TypeError, ValueError):
        return None
    if t is None or pd.isna(t):
        return None
    t = (t.tz_localize("UTC") if t.tzinfo is None else t).tz_convert(_SAO_PAULO)
    month = fmt.MONTH_ABBR_PT[t.month - 1].lower()
    return f"{t.day:02d} {month} {t.year} · {t.hour:02d}:{t.minute:02d} BRT"


def _release_date_label() -> str | None:
    """The running version's release date as 'DD mês YYYY' (pt-BR), or None.

    Resolved once per process: it is a build-time constant, and the CHANGELOG is not
    re-read on every provenance request.
    """
    global _APP_RELEASE_LABEL
    if _APP_RELEASE_LABEL is _UNRESOLVED:
        d = release.release_date()
        _APP_RELEASE_LABEL = (
            None if d is None else f"{d.day:02d} {fmt.MONTH_ABBR_PT[d.month - 1].lower()} {d.year}"
        )
    return _APP_RELEASE_LABEL


def serialize_source_meta(meta: dict | None) -> dict:
    """gold_source_metadata row → page-hero provenance JSON.

    Converts the raw pandas/numpy row (numpy.int64 counters, a UTC Timestamp) into
    native JSON types the frontend can render directly: real coverage (yearStart/
    yearEnd), counters (totalRows/productsTotal/ufsTotal), the Gold table name, and
    the last-refresh stamp both as an ISO string (for staleness math) and a pt-BR
    Brasília label (for display). Empty dict when the source has no Gold row yet.
    """
    if not meta:
        return {}
    last = meta.get("last_refresh")
    iso = None
    if last is not None:
        try:
            ts = pd.Timestamp(last)
            iso = None if pd.isna(ts) else ts.isoformat()
        except (TypeError, ValueError):
            iso = None
    return {
        "source": meta.get("source"),
        "table": meta.get("gold_table"),
        "cadence": meta.get("cadence"),
        "yearStart": _int_or_none(meta.get("year_start")),
        "yearEnd": _int_or_none(meta.get("year_end")),
        "totalRows": _int_or_none(meta.get("total_rows")),
        "productsTotal": _int_or_none(meta.get("products_total")),
        "ufsTotal": _int_or_none(meta.get("ufs_total")),
        "lastRefresh": iso,
        "lastRefreshLabel": _refresh_label(last),
        # Latest-year completeness (FINDING #3): lets the frontend compute an honest
        # YoY for monthly-sourced bancos whose latest year is still partial — instead
        # of reading a partial-2026-vs-full-2025 drop as a real crash. For annual
        # bancos latestYearComplete is True and monthsInLatestYear is None.
        "monthsInLatestYear": _int_or_none(meta.get("months_in_latest_year")),
        "latestYearComplete": bool(meta.get("latest_year_complete", True)),
        "latestCompleteYear": _int_or_none(meta.get("latest_complete_year")),
        # Operator-editable lifecycle metadata (research_inputs.banco_metadata, read by
        # seam._apply_banco_metadata: the maturity, note and date come from the table
        # alone, and the coverage merges over the registry's). Lets a Console
        # flip — beta→estavel, a new note/date, updated coverage — reach the SPA's
        # MaturityTag/MaturityBanner/coverage WITHOUT a rebuild+redeploy.
        "maturity": meta.get("maturity"),
        "maturityNote": meta.get("maturity_note"),
        "maturityDate": meta.get("maturity_date"),
        "cobertura": meta.get("cobertura"),
        # The running dashboard version — the SINGLE SOURCE OF TRUTH is the installed
        # package version (pyproject.toml → importlib.metadata), the same value the release
        # tag bumps. Surfaced here so the SPA shows the REAL release (and tags feedback with
        # it) instead of a frontend package.json that drifts. Global, not per-banco, but rides
        # along the provenance payload the hero/Sobre already load.
        "appVersion": _APP_VERSION,
        # When that version shipped, from CHANGELOG.md (see embrapa_dashboard.release).
        # Sobre renders it right beside the version, so it must be the VERSION's date —
        # it previously sat next to the PEVS Gold refresh stamp under a lone "Versão"
        # label, which read as "this version is from 01 ago" while the build was current.
        # None when the CHANGELOG has no section for it; the SPA then shows the version
        # alone rather than inventing a date.
        "appReleaseDate": _release_date_label(),
    }


def _quality_by_product(df: pd.DataFrame | None, top: int = 500) -> list[dict]:
    """product×flag counts → [{code, tabela, name, rows, OK, MISSING_VALUE, …}] per-product
    flag shares (fractions 0-1; FlagBars keys on the flag *ids*), RANKED by row volume.

    ``rows`` is the produto's row count, the sum its shares divide by. The hero's "Linhas"
    counter sums it over the selection (v1.108.5) instead of scaling the banco's total by
    the selection's share of PRODUCTS, and products are far from even (prod, 2026-11-23): in
    COMEX one NCM code holds 1 row and another 32,549, of the 496,160 the panel reads (118
    visible codes); in PAM açaí holds 60,557
    (it starts in 2015) beside 257,294 for most crops; and the 3 PEVS silvicultura produtos
    are 3 of 10 but 20.6% of the rows (284,673 of 1,383,211), so "Silvicultura" read +46%.

    Keyed on (code, tabela) — the produto's identity — not on the code alone, and
    ``tabela`` travels to the client so a consumer can disambiguate two produtos that
    share a name (``labelProductRows``). Selecting rows by NAME on the client silently
    pulled in the other PEVS half; the code is the join key, the name is a label.

    ``top`` is a PAYLOAD guard, not a display cut. It used to be 20, which made the
    server drop produtos before the client had applied the researcher's own selection:
    COMEX carries 110 NCM codes and COMTRADE 89, so selecting the 50th-largest code
    showed an EMPTY panel, and the view's "N de 20 produtos" caption presented 20 as the
    banco's whole universe. The readable-chart cut belongs after the selection filter,
    which is where the view now applies it; the ranking is kept so that a banco ever
    exceeding this bound loses its least voluminous produtos rather than an arbitrary set.
    """
    if _empty(df):
        return []
    by_produto: dict[tuple[str, str], dict] = {}
    for r in df.itertuples():
        code = str(r.code)
        tabela = getattr(r, "tabela", None)
        tabela = tabela if isinstance(tabela, str) else ""
        slot = by_produto.setdefault((code, tabela), {"name": None, "counts": {}})
        slot["name"] = r.name if (isinstance(r.name, str) and r.name) else code
        slot["counts"][r.data_quality_flag] = slot["counts"].get(r.data_quality_flag, 0.0) + _num(
            r.n
        )
    ranked = sorted(by_produto.items(), key=lambda kv: sum(kv[1]["counts"].values()), reverse=True)
    out = []
    for (code, tabela), slot in ranked[:top]:
        total = sum(slot["counts"].values()) or 1.0
        row = {"code": code, "name": slot["name"]}
        if tabela:
            row["tabela"] = tabela
        # `total` is a DIVISOR, floored so a degenerate slot cannot divide by zero; the raw
        # count travels apart, unfloored, because the hero's "Linhas" counter sums it.
        row["rows"] = _int_or_none(sum(slot["counts"].values()))
        for flag in _FLAG_KEY:  # the real Gold flag ids — absent flags read 0
            row[flag] = slot["counts"].get(flag, 0.0) / total
        out.append(row)
    return out


def _quality_ts(df: pd.DataFrame | None) -> list[dict]:
    """year×flag counts → [{y, ok, missing_value, …, incomplete}] as per-year shares
    (fractions 0-1; the views ×100 for %). Keys are the REAL Gold flags; any flag
    not in _FLAG_KEY still counts toward `total` (so an unexpected new flag lowers
    the known shares rather than vanishing silently). Flags absent in a year read 0."""
    if _empty(df):
        return []
    by_year: dict[int, dict[str, float]] = {}
    for r in df.itertuples():
        slot = by_year.setdefault(int(r.reference_year), {})
        slot[r.data_quality_flag] = slot.get(r.data_quality_flag, 0.0) + _num(r.n)
    out = []
    for y in sorted(by_year):
        flags = by_year[y]
        total = sum(flags.values()) or 1.0
        row: dict[str, Any] = {"y": y}
        for key in _FLAG_KEY.values():  # every contract key reads 0 if absent
            row[key] = 0.0
        for flag, n in flags.items():
            key = _FLAG_KEY.get(flag)
            if key:
                row[key] = n / total
        out.append(row)
    return out


def _products(df: pd.DataFrame | None) -> list[dict]:
    if _empty(df):
        return []
    out: list[dict] = []
    for r in df.itertuples():
        row = {
            "code": str(r.code),
            # a few COMEX codes have no description → fall back to the code
            "name": r.name if (isinstance(r.name, str) and r.name) else str(r.code),
            "unit": r.unit,
            "family": _fam(r.family),
        }
        # The SIDRA table, the third part of the produto's identity (banco, tabela, código).
        # Every banco's list carries it (a constant in the single-table ones: 5457, ncm, hs),
        # and the list has one entry per produto, so a code in two tables is two entries.
        # Without it the screen cannot tell apart two produtos that share a name: the
        # "Participação por produto" donut showed two slices labelled "Madeira em tora". A
        # row with no value leaves the key out rather than sending an empty one.
        st = getattr(r, "tabela", None)
        if isinstance(st, str) and st:
            row["tabela"] = st
        # measure_kind (stock | flow) rides along ONLY for the livestock survey (the
        # gateway selects it just for PPM). It lets the UI separate the herd (stock,
        # value-less) from animal-product flows (eggs/milk) that share 'contagem'.
        mk = getattr(r, "measure_kind", None)
        if isinstance(mk, str) and mk:
            row["measure_kind"] = mk
        # The unit as the SOURCE publishes it ("Cabeças", "Mil dúzias", "Mil frutos").
        # `unit` above is the family's base, and in 'contagem' every base is 'un': it cannot
        # say whether a product counts heads, eggs or fruits, and the screens must never add
        # two of those (the frontend's countUnits.js names each from this field).
        un = getattr(r, "unit_native", None)
        if isinstance(un, str) and un:
            row["unit_native"] = un
        out.append(row)
    return out


# The per-family track of the per-product series and the display scale of its quantity: massa →
# mil t, volume → mi m³, contagem → mi un (millions of head / eggs). The suffix names the track's
# three SQL columns (sql._QTY_TRACKS): ``q_<s>``, ``priced_value_<s>`` and ``priced_qty_<s>``.
# energia/area/desconhecida have no display convention, so they have no track and their
# quantities are None (absent rather than mis-scaled).
_QTY_TRACK = {"massa": ("mass", 1e3), "volume": ("vol", 1e6), "contagem": ("count", 1e6)}


def _product_families(products: pd.DataFrame | None) -> dict[str, str]:
    """``{code: family}`` as ``products`` lists them (Gold's pt id), for :func:`_product_ts`.

    ``products`` has one entry per produto, (code, tabela), while the series it serves is
    keyed by the code alone (``sql.product_timeseries``). A code listed under two tables with
    two different families has no single family, so it is left out, and each point of its
    series keeps the family the SQL ranked for its own year over the rows that series read
    (under a table filter, that table's rows). Taking either entry would put the other
    table's series on the wrong quantity track, and its quantities would read as absent. No
    code is in two tables today (measured on prod 2026-12-21), so every code keeps its family.
    """
    if _empty(products) or "family" not in products.columns:
        return {}
    by_code: dict[str, set[str]] = {}
    for r in products.itertuples():
        if isinstance(r.family, str) and r.family:
            by_code.setdefault(str(r.code), set()).add(r.family)
    return {code: next(iter(fams)) for code, fams in by_code.items() if len(fams) == 1}


def _product_ts(df: pd.DataFrame | None, products: pd.DataFrame | None = None) -> dict:
    """GROUP BY code → {code: [{y, v(mi), q(mil t | mi m³ | mi un | None), family}]}.

    ``family`` is the PRODUCT's, as ``products`` lists it, in every point of its series
    (v1.108.8). Each point used to carry the family of its own year (``any_value`` in
    SQL), and a UN COMTRADE year can be in another unit than the product: with the
    reporter set to the United States, 440311 (listed in m³) has more rows in "Número
    de itens" than in m³ in 2018–2021, so those years could come out as counts — and,
    ranked by the year's rows, always would. The screens read the product's family to
    label the axis (Perfil do produto) and the point's to route its quantity (the
    national total, Valor × Volume), so they would draw item counts on a m³ axis.
    Without ``products``, or for a code it does not list, the point keeps the family the
    SQL ranked for its year (``sql.product_timeseries``).

    ``q`` is the display quantity in that family's base unit, read from the per-family
    ``q_mass`` / ``q_vol`` / ``q_count`` CASE columns, so the families are never blended
    and the rows in another unit add nothing to it. ``contagem`` carries the livestock
    HEADCOUNT (PPM's herd, the defining content of that banco) and egg counts — without
    its own track it would be invisible in every quantity chart. A year with no quantity
    in the product's unit has ``q`` None, never 0 (see :func:`_measure`).

    ``vPriced`` and ``qPriced`` are the two halves of the year's implied price, in the
    scales of ``v`` and ``q`` (v1.108.10): the value and the quantity of the rows that have
    both measures in the product's track (``sql._priced_sums``). The price is
    ``vPriced ÷ qPriced``, never ``v ÷ q``: ``v`` adds every row of the year, ``q`` only
    those with a quantity in the product's unit, and in UN Comtrade the difference is the
    value of the rows in another unit or with none (200919 in 2002, Brazil as reporter:
    US$ 69,906/t against US$ 5,649/t). ``vPriced ÷ v`` is how much of the year's value
    stands behind the price, which the screen names below 90%.
    """
    if _empty(df):
        return {}
    families = _product_families(products)
    out: dict[str, list[dict]] = {}
    for r in df.itertuples():
        code = str(r.code)
        fam_raw = families.get(code) or getattr(r, "family", "")
        track = _QTY_TRACK.get(fam_raw)
        if track:
            suffix, divisor = track
            q = _measure_scaled(getattr(r, f"q_{suffix}", None), divisor)
            v_priced = _measure_scaled(getattr(r, f"priced_value_{suffix}", None), 1e6)
            q_priced = _measure_scaled(getattr(r, f"priced_qty_{suffix}", None), divisor)
        else:
            q = v_priced = q_priced = None
        out.setdefault(code, []).append(
            {
                "y": int(r.reference_year),
                # ABSENT stays absent (see _measure): a year the chosen deflator /
                # currency does not reach is a gap in the line, never a zero.
                "v": _measure_scaled(r.total_value, 1e6),
                "q": q,
                "vPriced": v_priced,
                "qPriced": q_priced,
                "family": _fam(fam_raw),
                **_source_rows(r),
            }
        )
    return out


def _overview_ts(df: pd.DataFrame | None) -> list[dict]:
    if _empty(df):
        return []
    out = []
    for r in df.itertuples():
        q_mass = _measure_scaled(getattr(r, "q_mass", None), 1e3)
        q_vol = _measure_scaled(getattr(r, "q_vol", None), 1e6)
        # No count here: a yearly total over every product would add the herd's heads to
        # the eggs (see _count_totals). The screens compute counts from productTS, where
        # each product carries its own.
        out.append(
            {
                "y": int(r.reference_year),
                "v": _measure_scaled(r.total_value, 1e9),
                "q": q_mass,
                "q_mass": q_mass,
                "q_vol": q_vol,
            }
        )
    return out


def _uf_data(df: pd.DataFrame | None) -> list[dict]:
    # value (the choropleth measure) → millions; q_mass/q_vol come from the by-UF
    # reader's per-family qty_base sums (massa → t, volume → m³), scaled the same
    # way as overviewTS: q_mass ÷1e3 → mil t, q_vol ÷1e6 → mi m³; the count in its
    # two totals (_count_totals). col/row added client-side from UF_DATA.
    if _empty(df):
        return []
    return [
        {
            "uf": r.state_acronym,
            "name": r.state_name,
            "region": r.region_abbrev,
            "value": _measure_scaled(r.total_value, 1e6),
            "q_mass": _measure_scaled(getattr(r, "q_mass", None), 1e3),
            "q_vol": _measure_scaled(getattr(r, "q_vol", None), 1e6),
            **_count_totals(r),
            # True for a real Brazilian UF, False for a COMEX special trade pseudo-code
            # (EX/ND/ZN/MN/RE…). These have no state_name from the UF lookup (same
            # discriminator gold_source_metadata.ufs_total uses), so the frontend can
            # count real UFs (27) instead of inflating the tally with pseudo-codes
            # (FINDING #4). PEVS/PAM rows are always real.
            "real": _is_real_uf(r),
        }
        for r in df.itertuples()
    ]


def _is_real_uf(row: Any) -> bool:
    """A real Brazilian UF iff it has a non-empty ``state_name`` (COMEX pseudo-codes
    like EX/ND/ZN have none — the same rule gold_source_metadata.ufs_total applies)."""
    name = getattr(row, "state_name", None)
    return isinstance(name, str) and bool(name.strip())


def _uf_yearly(df: pd.DataFrame | None) -> list[dict]:
    # Per-(UF, year) rows backing the geography 'ano × UF' heatmap — REAL Gold
    # history, never the national curve rescaled per UF. Same per-family scaling as
    # ufData/overviewTS: value ÷1e6 → millions, q_mass ÷1e3 → mil t, q_vol ÷1e6 →
    # mi m³, the count in its two totals. ``name``/``region`` ride along so the heatmap
    # can label each row; col/row come client-side from UF_DATA (decorate.js). ~27 UFs ×
    # covered years (small).
    if _empty(df):
        return []
    return [
        {
            "year": int(r.reference_year),
            "uf": r.state_acronym,
            "name": r.state_name,
            "region": r.region_abbrev,
            "value": _measure_scaled(r.total_value, 1e6),
            "q_mass": _measure_scaled(getattr(r, "q_mass", None), 1e3),
            "q_vol": _measure_scaled(getattr(r, "q_vol", None), 1e6),
            **_count_totals(r),
            **_source_rows(r),
        }
        for r in df.itertuples()
    ]


def _municipio_yearly(df: pd.DataFrame | None) -> list[dict]:
    # Per-(município, year) rows backing the sub-UF + live-município geography
    # cascade. SAME per-family scaling as _uf_yearly (value ÷1e6 → mi, q_mass ÷1e3 →
    # mil t, q_vol ÷1e6 → mi m³, the two count totals ÷1e6 → mi un) so the client can
    # aggregate município rows up to ANY level and stay byte-consistent with the UF cube. The
    # município's UF/região/meso/micro/intermediária/imediata are NOT carried per row
    # (that would bloat ~5570× years × products) — the client maps cityCode → ancestry
    # via /geo-mesh, served once and cached.
    if _empty(df):
        return []
    return [
        {
            "year": int(r.reference_year),
            "cityCode": str(r.city_code),
            "uf": r.state_acronym,
            "value": _measure_scaled(r.total_value, 1e6),
            "q_mass": _measure_scaled(getattr(r, "q_mass", None), 1e3),
            "q_vol": _measure_scaled(getattr(r, "q_vol", None), 1e6),
            **_count_totals(r),
            **_source_rows(r),
        }
        for r in df.itertuples()
    ]


def serialize_municipio_yearly(df: pd.DataFrame | None) -> dict:
    """seam.geo_municipio_yearly() → { municipioYearly: [{year, cityCode, uf, value,
    q_mass, q_vol, q_count_stock, q_count_flow, rows}] }.

    The basket-scoped per-(município, year) cube — the finest geography grain. The
    client joins ``cityCode`` to /geo-mesh to roll it up to the selected sub-UF level
    (meso/micro/intermediária/imediata) or down to município. Empty list when the
    banco has no município grain (COMEX/COMTRADE).

    ``priceBase`` dates the cube's values. It is read from Gold, not from the marts the
    snapshot sums, and a build that stops between the two leaves them a month apart."""
    df, base = pbase.take(df)
    return {"municipioYearly": _municipio_yearly(df), "priceBase": pbase.payload(None, base)}


def serialize_geo_mesh(df: pd.DataFrame | None) -> dict:
    """seam.geo_mesh() → { municipios: [{cityCode, cityName, uf, region, meso, micro,
    intermediaria, imediata}] }, each sub-UF level an {code, name} pair.

    The static IBGE municipal mesh universe (~5570). The SPA builds the geography
    cascade's per-level option lists + the cityCode→ancestry map from this single
    cached payload. An empty {code:'', name:''} pair means the município has no
    grouping at that level (e.g. a post-classic município has no meso/micro)."""
    if _empty(df):
        return {"municipios": []}
    return {
        "municipios": [
            {
                "cityCode": str(r.city_code),
                "cityName": r.city_name,
                "uf": r.state_acronym,
                "region": r.region_abbrev,
                "meso": {"code": str(r.meso_code or ""), "name": r.meso_name or ""},
                "micro": {"code": str(r.micro_code or ""), "name": r.micro_name or ""},
                "intermediaria": {
                    "code": str(r.intermediaria_code or ""),
                    "name": r.intermediaria_name or "",
                },
                "imediata": {"code": str(r.imediata_code or ""), "name": r.imediata_name or ""},
            }
            for r in df.itertuples()
        ]
    }


def _country_list(df: pd.DataFrame | None) -> list[dict]:
    """Shape a COMTRADE country frame (role, iso, name, code) into [{code, iso, name}],
    already ORDER BY name from the mart query. ``name`` falls back to the ISO code."""
    if _empty(df):
        return []
    return [{"code": str(r.code), "iso": r.iso, "name": r.name or r.iso} for r in df.itertuples()]


def serialize_countries(payload: dict | None) -> dict:
    """seam.comtrade_countries() → { reporters: [{code, iso, name}], partners: [...] }.

    The two country universes (país reporter ~203, país parceiro ~246) backing the
    COMTRADE filter pickers. Empty lists when the mart isn't built."""
    payload = payload or {}
    return {
        "reporters": _country_list(payload.get("reporters")),
        "partners": _country_list(payload.get("partners")),
    }


def _product_count(row: Any) -> float | None:
    """ONE product's count, in units: the one of its two count totals it has.

    A product is either a herd or a counted production, never both (its measure_kind
    follows its table — assert_ppm_measure_kind_matches_tabela), so ONE of the two is empty
    by construction, and adding the present ones rebuilds that product's own count, not a
    cross-species sum. ``None`` when it has neither: a product of another family."""
    present = [
        c
        for c in (
            _measure(getattr(row, "q_count_stock", None)),
            _measure(getattr(row, "q_count_flow", None)),
        )
        if c is not None
    ]
    return sum(present) if present else None


def serialize_product_uf(df: pd.DataFrame | None) -> dict:
    """seam.product_uf_ranking() → { uf: [{uf, name, region, value, q_mass, q_vol, q_count}],
    year }.

    ``year`` is the ONE year the reader ranks: it pins the latest year of the window
    (``sql._pinned_year_select``), and the screens name that year, not the window
    (v1.108.25). ``None`` with no rows, or with a frame that does not carry it.

    The real per-UF total for a single product (backs ViewProductProfile's
    'Onde X é produzido' bars, which previously faked the distribution with a
    sine jitter over a synthetic affinity table). ``value`` is the reader's raw
    total_value; the per-family quantities ride along (same ÷1e3/÷1e6 scaling as
    ufData) so a VALUE-LESS stock (the livestock herd) can rank UFs by headcount
    (``q_count``) instead of an all-zero value. The reader is the cross-product one,
    which splits the count in two (``sql._count_split``); for one product the two are
    the same count, so this payload keeps the single ``q_count``. Rows are emitted
    descending by value; the client re-sorts by the family it displays. Empty list when
    df is None/empty.
    """
    if _empty(df):
        return {"uf": [], "year": None}
    year = _int_or_none(df["reference_year"].max()) if "reference_year" in df.columns else None
    rows = [
        {
            "uf": r.state_acronym,
            "name": r.state_name,
            "region": r.region_abbrev,
            # PEVS/PAM expose total_value; the COMEX-by-UF reader names it
            # total_value_usd — accept either so both geo bancos serialize.
            # _measure, not _num: `total_value` is the DEFLATED column the conventions resolved, and
            # the index may not reach the window. Measured in production 2026-09-08 on PEVS with
            # euro in 1986–1998: the 26 UFs came back with `value: 0` while `q_mass` carried real
            # quantity (0,874 mil t of açaí in Amazonas) — the "Onde X é produzido" bar asserted
            # zero for every UF because the euro did not exist yet.
            "value": _measure(getattr(r, "total_value", getattr(r, "total_value_usd", None))),
            # One product has ONE family, so the other two columns are NULL by
            # construction (the reader pivots by family); `_num` sent them as 0, a mass of
            # zero for a herd.
            "q_mass": _measure_scaled(getattr(r, "q_mass", None), 1e3),
            "q_vol": _measure_scaled(getattr(r, "q_vol", None), 1e6),
            "q_count": _measure_scaled(_product_count(r), 1e6),
        }
        for r in df.itertuples()
    ]
    # `value` can now be None (see above), and `sorted` comparing None with None raises TypeError —
    # the route returned HTTP 500 in the window the currency does not reach. Present ones first, in
    # descending order; absent ones at the end, without inventing a place for them on the scale.
    rows.sort(key=lambda d: (d["value"] is None, -(d["value"] or 0.0)))
    return {"uf": rows, "year": year}


def serialize_geo_yearly(df: pd.DataFrame | None) -> dict:
    """seam.geo_yearly() → { ufYearly: [{year, uf, name, region, value, q_mass, q_vol,
    q_count_stock, q_count_flow, rows}] }.

    The basket-scoped per-(UF, year) cube backing the geography-aware hero/map/series.
    Reuses :func:`_uf_yearly` so the value/quantity scaling (value ÷1e6 → mi, q_mass
    ÷1e3 → mil t, q_vol ÷1e6 → mi m³, the two count totals ÷1e6 → mi un) is
    BYTE-IDENTICAL to the snapshot's ``ufYearly`` — the frontend treats both
    interchangeably (so the cube path must keep the counts too, or a herd's geographic
    concentration zeroes out). ``{ ufYearly: [] }`` when df is None/empty (no geo grain,
    or the basket matched nothing).

    ``priceBase`` dates the cube's values. It reads the same pre-aggregated tables as the
    snapshot, but in a request of its own, cached on its own: across a build the two can come
    back a month apart, and the screen draws them side by side."""
    df, base = pbase.take(df)
    return {"ufYearly": _uf_yearly(df), "priceBase": pbase.payload(None, base)}


def serialize_product_ts_by_uf(
    df: pd.DataFrame | None,
    *,
    available: bool = True,
    products: pd.DataFrame | None = None,
) -> dict:
    """seam.product_ts_by_uf() → { productTS: {code: [{y, v, q, family}]}, priceBase,
    available } (v1.108.3).

    The per-product series summed over the selected UFs. Reuses :func:`_product_ts`, so the
    scaling is BYTE-IDENTICAL to the snapshot's ``productTS``: under a whole-UF geography
    filter the frontend draws this one in its place, and the two must speak the same units.
    ``products`` is the banco's product list, as the snapshot's: each point carries its
    product's family here too (v1.108.8).

    ``priceBase`` dates the values — the read is a request of its own, cached on its own, and
    across a build it can come back a month apart from the snapshot. ``available`` says
    whether the banco HAS this reader, which separates "nothing in these UFs" (measured)
    from "never asked"; always present, so the contract does not change shape by banco."""
    df, base = pbase.take(df)
    return {
        "productTS": _product_ts(df, products),
        "priceBase": pbase.payload(None, base),
        "available": available,
    }


def serialize_productivity(payload: dict | None) -> dict | None:
    """seam.productivity() → the ViewProductivity contract (área × rendimento).

    Recomputes yield (kg/ha) as ``production_kg / harvested-area_ha`` at each grain
    (a ratio is NOT summable): the national series per year + the per-UF map for the
    LATEST year. ``prodT`` (t) and ``areaHa`` (ha) stay raw — the view scales them
    (mi t / mil ha). Returns None when the banco lacks the yield capability so the
    view renders its honest empty-state.
    """
    if not payload:
        return None
    df = payload.get("rows")
    # A crop whose quantity is a COUNT (abacaxi, coco-da-baía: mil frutos) has a ratio in fruits
    # per hectare, not kg/ha. The arithmetic is the same (qty × 1000 ÷ area); only the unit the
    # reader is told differs, and saying "kg/ha" there would be exactly the label error the
    # reclassification removed from the data.
    counted = payload.get("active_family") == "contagem"
    base = {
        "preview": False,
        "crop": {"code": payload.get("active", ""), "name": payload.get("active_name", "")},
        "crops": payload.get("crops", []),
        "yieldUnit": "frutos/ha" if counted else "kg/ha",
        # The unit `prodT` is in: tonnes, or thousands of fruits (the source's own count unit).
        "prodUnit": "mil frutos" if counted else "t",
        "areaUnit": "ha",
        "series": [],
        # ProductivityData.national is {yieldKgHa, areaHa, prodT, yieldCagr} — the
        # latest-year totals + the CAGR over the covered span. "national" is the key's
        # historical name; with `states` non-empty these are the SELECTED states'
        # figures, and the view relabels them from that field rather than keeping the
        # word "nacional" over a subset (yield is a ratio — a subset's is a different
        # number, not a smaller one). Each one is None until the rows give it: an empty frame
        # has no totals, and one year has no growth rate. The 0.0 defaults that stood here
        # put "CAGR +0,0%" beside a one-year window (v1.108.25).
        "national": {
            "yieldKgHa": None,
            "areaHa": None,
            "prodT": None,
            "yieldCagr": None,
            "yieldShare": None,
        },
        "states": payload.get("states", []),
        "byUF": [],
    }
    if _empty(df):
        return base

    def _yield(prod_t: Any, area_ha: Any) -> float | None:
        """Yield (kg/ha) = production ÷ area, or ``None`` when there is no area.

        It used to return ``0.0``, which is an ASSERTION: "this state harvests zero kilos
        per hectare". Without harvested area there is no yield — the ratio is undefined, not
        null. Measured in production 2026-09-07: 1.946 of the 13.652 rows (crop × year × UF)
        have no area, and NONE of them has production — they are states that simply do not
        plant that crop. In 2024 there are 43 rows, 16 of them only in castanha de caju,
        which is a Northeast crop. The NATIONAL grain never falls here (0 of 506 rows).

        The screen already did not show those zeros — the v1.57.0 materiality floor takes
        them out of the ranking and paints the map neutral —, but the contract asserted them
        anyway, and whoever read the API directly got the zero.
        """
        # A production or an area the source does not record is no ratio either (v1.108.26);
        # `_num` read it as a zero, which is a measurement.
        prod, area = _measure(prod_t), _measure(area_ha)
        if prod is None or area is None or area <= 0:
            return None
        return prod * 1000.0 / area

    # The yield's two halves come from the reader already paired, over the SAME rows
    # (sql.productivity, v1.108.40): the production and the harvested area of the mart rows
    # that carry both, so they are absent together in every (year, UF). Until then they were
    # paired here, per (year, UF), which left one level unpaired: inside a (year, UF), a row
    # with production and no area entered the production sum alone. None does today (0 of
    # 18.158 PAM crop × year × UF groups lacks either, measured 2026-11-29); the pair in the
    # SQL makes that hold by construction, at the row. The names are the price's
    # (`_priced_pair`: numerator, denominator); here they are tonnes and hectares.
    df = df.rename(
        columns={"priced_value_yield": "yield_prod_t", "priced_qty_yield": "yield_area_ha"}
    )

    # National series: production + harvested area summed per year (additive across
    # UFs); yield recomputed from the two paired sums, never averaged. `min_count=1`: pandas
    # sums an all-NaN group to 0.0, and a year no UF records would read "0 t" (v1.108.26).
    nat = (
        df.groupby("reference_year")[
            ["production_t", "area_harvested_ha", "yield_prod_t", "yield_area_ha"]
        ]
        .sum(min_count=1)
        .reset_index()
    )
    base["series"] = [
        {
            "y": int(r.reference_year),
            "yieldKgHa": _yield(r.yield_prod_t, r.yield_area_ha),
            "areaHa": _measure(r.area_harvested_ha),
            "prodT": _measure(r.production_t),
            # How much of the production stands behind the yield (v1.108.41): the rows that
            # also carry a harvested area, over all of it. Named on screen below
            # window.PRICED_SHARE_MIN, like the prices' pricedShare. Exactly 1 in every point
            # of the 14 crops on prod 2026-12-04 (every one of the 15.943 year × UF cells), so
            # the note guards by construction what the data happens to spare.
            "yieldShare": measures.ratio_present(r.yield_prod_t, r.production_t),
        }
        for r in nat.itertuples()
    ]

    # National totals = the latest year's summed production + area (matches the
    # latest-year grain of byUF); yield recomputed from those totals.
    series = base["series"]
    if series:
        latest_nat = series[-1]
        base["national"].update(
            yieldKgHa=latest_nat["yieldKgHa"],
            areaHa=latest_nat["areaHa"],
            prodT=latest_nat["prodT"],
            yieldShare=latest_nat["yieldShare"],
        )

    # Yield CAGR over the covered span (first → last national yield).
    if len(series) >= 2:
        first, last = series[0]["yieldKgHa"], series[-1]["yieldKgHa"]
        span = series[-1]["y"] - series[0]["y"]
        # `first`/`last` can be None since the yield preserves absence: without both ends there is
        # no growth rate to declare (and `None > 0` blows up).
        if first and last and first > 0 and span > 0:
            base["national"]["yieldCagr"] = ((last / first) ** (1.0 / span) - 1.0) * 100.0

    # Per-UF productivity for the LATEST year (the map + ranking grain). Carry
    # areaHa/prodT too (ProductivityData.byUF declares them) so the view/export can
    # read them — yield alone is not summable, but area and production are.
    latest_year = int(df["reference_year"].max())
    latest = df[df["reference_year"] == latest_year]
    base["byUF"] = [
        {
            "uf": r.state_acronym,
            "name": r.state_name,
            "region": r.region_abbrev,
            "yieldKgHa": _yield(r.yield_prod_t, r.yield_area_ha),
            "areaHa": _measure(r.area_harvested_ha),
            "prodT": _measure(r.production_t),
            "yieldShare": measures.ratio_present(r.yield_prod_t, r.production_t),
        }
        for r in latest.itertuples()
    ]
    return base


def _quality(df: pd.DataFrame | None) -> list[dict]:
    # color is added client-side from QUALITY_FLAGS; `label` is emitted here in
    # pt-BR because the frontend taxonomy lacks INCOMPLETE/MISSING_WEIGHT and would
    # otherwise fall back to the raw English id (a pt-BR rule violation). `share`
    # is the mart's 0-1 fraction (fmtPct ×100 expects that).
    if _empty(df):
        return []
    return [
        {
            "id": r.data_quality_flag,
            "label": _FLAG_LABEL_PT.get(r.data_quality_flag, r.data_quality_flag),
            "count": int(_num(r.n_rows)),
            "share": _num(r.share),
            # The SAME split, weighted by money. `_measure` and not `_num`: a banco with no value at
            # all has no value fraction, and "0%" there would assert that no money went through the
            # detector when the right answer is "there is no basis for the fraction".
            "valueShare": _measure(getattr(r, "value_share", None)),
        }
        for r in df.itertuples()
    ]


# ── cross producers (already near-shape — snake→camel + preview flag) ──────────


def serialize_cross_series(d: dict | None) -> dict | None:
    """seam.cross_series() → SeriesResult. points[].v already in display
    magnitude (do not rescale). bancoMeta/metricMeta joined client-side."""
    if d is None:
        return None
    return {**d, "preview": False}


def serialize_market_share(d: dict) -> dict:
    return {
        "preview": False,
        "unit": d.get("unit", ""),
        "series": d.get("series", []),
        "byProduct": d.get("by_product", []),
    }


def serialize_export_coef(d: dict) -> dict:
    out = {
        "preview": False,
        "unit": d.get("unit", ""),
        "byUf": d.get("by_uf", []),
        # "national" is the key's historical name; with `states` non-empty these are
        # the SELECTED states' figures, and the view relabels from that field.
        "national": d.get("national", {}),
        "timeseries": d.get("timeseries", []),
        "states": d.get("states", []),
        # The span of the cumulative figures and the years refused because a production code
        # of the agrupamento has no quantity in them, in one of its tables
        # (seam_cross.export_coefficient, v1.108.41). The view names both; None/[] when
        # there is nothing to name.
        "window": d.get("window"),
        "incompleteYears": d.get("incomplete_years", []),
        # The SIDRA tables each production survey of the agrupamento has a code in,
        # {'pevs': [...], 'pam': [...]}, from which the view names the halves (v1.108.41).
        # None when the payload has no production side to name (a refusal).
        "sideTables": d.get("side_tables"),
        # The years of a UF recorte's series in which it has no export row, a measured zero
        # (seam_cross._export_coef_recorte, v1.108.41): the view says why each is 0%, or a gap
        # where the production is zero too. Under COMEX's single zero rule "Brasil" lists its
        # own; without the rule [] in "Brasil", whose years are then those it exported.
        "noOperationYears": d.get("no_operation_years", []),
        # The years the guard of that rule keeps as gaps: the scope exported only under a code
        # the Curadoria hid, an operation the marts do not carry and a zero would deny. The view
        # names them. [] without the rule, or where no hidden code holds such a year.
        "hiddenCodeYears": d.get("hidden_code_years", []),
        # The COUNTRY's such years, in every scope: the series skips them, so a UF recorte, whose
        # series is the country's, names them too. In "Brasil" the same as `hiddenCodeYears`.
        "countryHiddenCodeYears": d.get("country_hidden_code_years", []),
        # The country's production over `window` (mil t), "Brasil"'s `national.production` in
        # every scope: the base the ranking's floor weighs each UF against, in a recorte too
        # (v1.108.41, decided 2026-12-05). None with no window, or from a server before it.
        "countryProduction": d.get("country_production"),
        # The years of the series in which the scope exported over a complete production of
        # zero: x ÷ 0 is no coefficient, a gap the view names (v1.108.41, decided 2026-12-05).
        "exportsWithoutProductionYears": d.get("exports_without_production_years", []),
    }
    if d.get("incompatible"):
        out["incompatible"] = True
        # The REASON travels along: the view composes the pt-BR text from it, so the researcher
        # knows whether the customs match is missing or the ratio is dimensionally impossible — two
        # different refusals, not a single "—".
        out["incompatibleReason"] = d.get("incompatibleReason", "familia")
    return out


def serialize_price_spread(d: dict) -> dict:
    out = {
        "preview": False,
        "unit": d.get("unit", ""),
        "series": d.get("series", []),
        # The years a UF scope's FOB price was left out by the materiality floor
        # (seam_cross._FOB_PRICE_FLOOR), for the view to name: nothing leaves silently.
        "belowFloor": d.get("belowFloor", []),
    }
    if d.get("incompatible"):
        out["incompatible"] = True
    return out


def serialize_trade_mirror(d: dict) -> dict:
    return {
        "preview": False,
        "unit": d.get("unit", ""),
        "series": d.get("series", []),
        "discrepancy": d.get("discrepancy", []),
    }


# ── trade adapters (flow / partner / monthly) — USD-valued, values → millions ──


def _present_sum(values) -> float | None:
    """Sum of the present values; ``None`` when none is present. ``min_count=1``: pandas
    returns 0.0 for an all-NaN sum, which would read as a measured zero."""
    if values is None:
        return None
    total = pd.to_numeric(values, errors="coerce").sum(min_count=1)
    return None if pd.isna(total) else float(total)


def _flat_years(cells) -> set[int]:
    """Flatten the per-row year arrays (``years_without_value`` / ``years_with_value``)."""
    years: set[int] = set()
    for cell in cells:
        try:
            years.update(int(y) for y in cell)
        except TypeError:  # None / NaN where BigQuery sent no array
            continue
    return years


def _sum_range(df: pd.DataFrame | None) -> list[int] | None:
    """The first and last year a multi-year sum actually ADDS — ``[1997, 2026]``.

    A Sankey link or a partner total is one number over many years, and until v1.105.0 the
    screen never said which: the selection can be open (every year the mart has), and the
    convention can value only part of it. So the range is read off the rows themselves, the
    years with a VALUE (``years_with_value``) — the ones the sum contains. Years the
    convention cannot value (€ before 1999) are out of the sum, and the value-gap note
    already names them; a range that included them would claim the sum covers them.
    ``None`` when the frame has no such column or no valued year.
    """
    if _empty(df) or "years_with_value" not in df.columns:
        return None
    years = _flat_years(df["years_with_value"])
    return [min(years), max(years)] if years else None


def _value_gap(df: pd.DataFrame | None, gap_rows: pd.DataFrame | None = None) -> dict | None:
    """Where the convention's column is ABSENT inside the window, and how much trade that
    leaves out of the sum — measured in the declared US$, which never is. ``None`` when
    nothing is missing.

    A SUM skips a NULL in silence: with € sem correção, which only exists from 1999, a
    1997–2026 COMEX window totalled 1999–2026 under a period label that said otherwise,
    and the screen had no way to know (v1.78.0). A value computed over a subset must say
    which. Computed over the WHOLE frame, before any top-N cut, so the share describes the
    window and not the page.

    ``gap_rows`` wins when given: the per-year coverage the seam measured at the MONTHLY
    grain (``rows_without_value`` / ``rows_with_value`` / ``unvalued_usd`` / ``total_usd``,
    from gateway.fetch_comex_value_gap). The COMEX annual mart SUMs the months, so a month
    without a deflator vanishes inside a non-null year total and the frame's own coverage
    would say 0,2% where the truth is 2,05% (Acre × castanha, US$ · IPCA, 2026-09-13).
    """
    if gap_rows is not None:
        if _empty(gap_rows):
            return None

        def _positivo(col: str) -> pd.Series:
            return pd.to_numeric(gap_rows[col], errors="coerce").fillna(0) > 0

        sem_valor = gap_rows[_positivo("rows_without_value")]
        years = {int(y) for y in sem_valor["reference_year"]}
        if not years:
            return None
        com_valor = gap_rows[_positivo("rows_without_value") & _positivo("rows_with_value")]
        return {
            "years": sorted(years),
            "partial": sorted(int(y) for y in com_valor["reference_year"]),
            "share": measures.ratio_present(
                _present_sum(gap_rows.get("unvalued_usd")), _present_sum(gap_rows.get("total_usd"))
            ),
        }
    if _empty(df) or "years_without_value" not in df.columns:
        return None
    years = _flat_years(df["years_without_value"])
    if not years:
        return None
    valued = _flat_years(df["years_with_value"]) if "years_with_value" in df.columns else set()
    return {
        "years": sorted(years),
        # A year missing only IN PART — typically the latest COMEX month before its deflator
        # index is ingested (measured 2026-09-13: every August 2026 row had no
        # val_real_ipca_*). The note must say "part of 2026", never "2026".
        "partial": sorted(years & valued),
        "share": measures.ratio_present(
            _present_sum(df.get("unvalued_usd")), _present_sum(df.get("total_usd"))
        ),
    }


def _top_node(links_df: pd.DataFrame, code_col: str, name_col: str) -> dict | None:
    """The origin (or destination) with the largest total over EVERY route, in ``unit`` mi.

    The Sankey nodes sum only the routes the diagram draws, so a card that took the largest
    NODE understated it — measured 2026-11-17 on COMEX exports, US$ · CPI: Mato Grosso showed
    US$ 292,7 bi from the 40 drawn routes against US$ 373,9 bi over all 3.063 (−21,7%), and
    under a narrower filter the cut can also crown the wrong place. ``min_count=1`` keeps a
    place with no valued route absent instead of a measured zero; ``None`` when none has one.
    """
    v = pd.to_numeric(links_df["total_value"], errors="coerce")
    codes = links_df[code_col].astype(str)
    sums = v.groupby(codes).sum(min_count=1).dropna()
    if sums.empty:
        return None
    code = sums.idxmax()
    name = links_df.loc[codes == code, name_col].iloc[0]
    return {
        "label": code if name is None or pd.isna(name) else str(name),
        "value": float(sums[code]) / 1e6,
    }


def serialize_flow(d: dict | None, max_links: int = 40) -> dict:
    """seam.flow_data() → FlowData. Builds the Sankey nodes/links from the
    origin→dest link frame (top ``max_links`` by value for a readable diagram).

    ``unit`` is the symbol of the column the seam ACTUALLY summed (``value_column``;
    default the US$-native nominal one) and ``valueLabel`` names the convention — the
    same rule as :func:`serialize_partner`, so a US$ × IGP-M request that fell back to
    R$ is labelled R$. ``valueGap`` names the years the convention cannot value.

    ``total`` is the sum over EVERY route, before the ``max_links`` cut, and ``routeCount``
    how many routes carry a value. The "Fluxo total" card summed the drawn nodes until
    v1.105.0 — the top 40 routes only, presented as the total. ``topOrigin`` / ``topDest``
    are the largest origin and destination over every route too (:func:`_top_node`), for
    the same reason. ``sumRange`` is the years that total adds (:func:`_sum_range`);
    ``priceBase`` the month its values are at."""
    d = d or {}
    currency = fmt.column_currency(d.get("value_column") or "val_yearfx_usd") or "USD"
    shell = {
        "preview": False,
        "unit": fmt.CURRENCY_SYMBOL[currency],
        "valueLabel": d.get("value_label"),
        "priceBase": d.get("price_base"),
        "valueGap": None,
        "originLabel": d.get("origin_label", "Origem"),
        "destLabel": d.get("dest_label", "Destino"),
        "total": None,
        "routeCount": 0,
        "topOrigin": None,
        "topDest": None,
        "sumRange": None,
    }
    links_df = d.get("links")
    if _empty(links_df):
        return {**shell, "nodes": [], "links": []}
    shell["valueGap"] = _value_gap(links_df, d.get("gap_rows"))
    shell["sumRange"] = _sum_range(links_df)
    # Over ALL routes — the cut below is for a readable diagram, not for the cards.
    total = _present_sum(links_df["total_value"])
    shell["total"] = None if total is None else total / 1e6  # → unit mi
    shell["routeCount"] = int(pd.to_numeric(links_df["total_value"], errors="coerce").notna().sum())
    shell["topOrigin"] = _top_node(links_df, "origin_code", "origin_name")
    shell["topDest"] = _top_node(links_df, "dest_code", "dest_name")
    df = links_df.head(max_links)
    origins: dict[str, str] = {}
    dests: dict[str, str] = {}
    nodes: list[dict] = []
    links: list[dict] = []
    for r in df.itertuples():
        # A link with no value in the convention lies wholly inside the gap `valueGap`
        # names (a route traded only in 1997–1998, under € sem correção): it has no width
        # to draw, and the note already says those years are out of the sum.
        v = _measure_scaled(r.total_value, 1e6)  # → unit mi
        if v is None:
            continue
        oc, dc = str(r.origin_code), str(r.dest_code)
        if oc not in origins:
            origins[oc] = f"o{len(origins)}"
            nodes.append({"id": origins[oc], "label": r.origin_name, "side": "origin", "value": 0})
        if dc not in dests:
            dests[dc] = f"d{len(dests)}"
            nodes.append({"id": dests[dc], "label": r.dest_name, "side": "dest", "value": 0.0})
        v = _num(r.total_value) / 1e6  # → unit mi
        links.append({"source": origins[oc], "target": dests[dc], "value": v})
    by_id = {n["id"]: n for n in nodes}
    for link in links:
        by_id[link["source"]]["value"] += link["value"]
        by_id[link["target"]]["value"] += link["value"]
    return {**shell, "nodes": nodes, "links": links}


# Materiality floor of the average PRICE ranking (US$/kg = value ÷ weight). It applies only to it:
# value and volume are additive, and a tiny partner sinks on its own — a RATIO, on the other hand,
# rises to the top with a tiny base. Measured in production 2026-09-07 over COMEX: the top was
# Lesoto with **1 kg** (US$ 11,00 of trade in all of history), then Mônaco (1.522 kg) and Nauru (600
# kg).
#
# 100 t (1e5 kg) is the boundary the data points to: below it the 16 excluded partners add up to US$
# 11 to US$ 68 mil of ACCUMULATED trade; just above sits Estônia, with 3.604 t at US$ 2,20/kg — a
# small, high-value market, which is exactly the answer this ranking exists to find. A tighter
# relative floor (0,001% of the weight) would cut it along with them, and throw out the finding
# together with the artefact.
#
# The relative half exists for the NARROW selection (one NCM, one year, one UF), where 100 t can be
# the whole trade and the absolute one alone would empty the ranking.
_PARTNER_PRICE_FLOOR = {"min_abs": 1e5, "min_share": 1e-5}


def serialize_partner(
    df: pd.DataFrame | None,
    max_rows: int = 30,
    rank_by: str = "value",
    *,
    value_column: str | None = None,
    value_label: str | None = None,
    gap_rows: pd.DataFrame | None = None,
    price_base: dict | None = None,
) -> dict:
    """seam.partner_data() → PartnerData. Partner ranking with exp/imp split.

    ``value_column`` is the currency × correction column the seam summed (default: the
    US$-native nominal one) and sets ``unit`` — the symbol of THAT column, not of the
    request, since a combo the mart lacks falls back to R$. ``value_label`` names the
    convention on screen ("Valor real (IPCA) — US$ · FOB"), and ``price_base`` the month a
    corrected value is at (``priceBase``). ``sumRange`` is the years each partner's total
    adds — one number over many years, and the screen has to say which.

    Each partner carries three comparable measures so the view can rank/display by
    Capital / Volume / Preço médio without a re-fetch when the row set is unchanged:
    ``value``/``exp``/``imp`` in millions of ``unit``, ``weight`` in mil t (net weight),
    and ``price`` in ``unit``/kg (``None`` when the partner has no weight, so the view shows
    "—" instead of a divide-by-zero artefact). The price divides only the value of the rows
    that HAVE a weight — the two halves of a ratio must cover the same rows — and
    ``pricedShare`` is what fraction of the partner's trade that is, so the view can say
    when a price rests on part of it. The row ORDER is
    the server-side ranking dimension (seam ``rank_by``), so ``df.head`` is the
    correct top-N for whichever metric was requested.

    ``rank_by='price'`` also applies the materiality floor BEFORE the top-N cut — it
    has to happen here, because the SQL has no LIMIT and this ``head`` IS the cut: a
    floor applied downstream would receive a page already made only of artefacts.
    ``belowFloor`` carries who was set aside, so the view can name them (a filtragem
    invisível é proibida) — it is empty for the additive rankings, which need no floor.
    """
    currency = fmt.column_currency(value_column or "val_yearfx_usd") or "USD"
    head = {
        "preview": False,
        "flowLabel": "Parceiro",
        "unit": fmt.CURRENCY_SYMBOL[currency],
        "valueLabel": value_label,
        "priceBase": price_base,
        # Over the WHOLE frame, before the top-N cut: the share describes the window.
        "valueGap": _value_gap(df, gap_rows),
        "sumRange": _sum_range(df),
    }
    if _empty(df):
        return {**head, "partners": [], "belowFloor": []}

    def _row(r) -> dict:
        price = getattr(r, "price_per_kg", None)
        return {
            "name": r.partner_name,
            # exp/imp zero on purpose: a flow the partner did not trade in the valued years
            # IS zero there. The TOTAL is different — a partner traded only in years the
            # convention cannot value (1997–1998 under € sem correção) has no value, and
            # `_num` would rank it as a measured "0,00 mi" (v1.78.0).
            "exp": _num(r.exp_value) / 1e6,
            "imp": _num(r.imp_value) / 1e6,
            "value": _measure_scaled(r.total_value, 1e6),
            "weightKg": _num(getattr(r, "total_weight_kg", 0)),  # o piso mede em kg
            "weight": _num(getattr(r, "total_weight_kg", 0)) / 1e6,  # kg → mil t
            # unit/kg. `_measure` is the coercion this line spelled out by hand (None and NaN →
            # None), and naming it lets tests/test_absence_contract_fields.py derive `price` as a
            # nullable field: the inline form was invisible to it (v1.108.40).
            "price": _measure(price),
            # How much of the partner's trade SUSTAINS this price. COMTRADE publishes rows with a
            # value and no weight, and the price can only be computed over the ones that have both
            # halves — so it describes a PART of what the partner trades, and the screen has to say
            # which. `None` when there is no basis (a partner with no value at all), never 0, which
            # would read as "nothing sustains the price".
            "pricedShare": measures.ratio_present(
                getattr(r, "priced_value", None), getattr(r, "total_value", None)
            ),
        }

    rows = [_row(r) for r in df.itertuples()]
    below: list[dict] = []
    if rank_by == "price":
        rows, below = measures.materiality_floor(rows, "weightKg", **_PARTNER_PRICE_FLOOR)
    for r in rows + below:
        r.pop("weightKg", None)
    return {
        **head,
        "partners": rows[:max_rows],
        # Sorted from largest to smallest, as the note lists them on screen.
        "belowFloor": sorted(below, key=lambda d: -(d["weight"] or 0)),
    }


def serialize_products_by_uf(
    df: pd.DataFrame | None, max_rows: int = 100, *, available: bool = True
) -> dict:
    """seam.products_by_uf() → { products: [{code,name,tabela,measure_kind,value,q_mass,
    q_vol,q_count}], priceBase, available }.

    value in currency mi (the deflated column the conventions resolved), q_mass in
    mil t, q_vol in mi m³, q_count in mi un (livestock head/eggs) — the SAME magnitudes
    the snapshot's productTS/ufData use, so the view's UnitFamily formatters apply
    unchanged. Carrying q_count lets the 'Produtos do estado' ranking surface a herd by
    headcount (a value-less stock would otherwise rank all-zero). Rows arrive
    value-ranked; the view re-sorts client-side by the chosen metric over the (small)
    product set.

    ``priceBase`` dates the values, read off the frame itself: this reader returns a bare
    frame, and the município one reads Gold, which a build that stops midway leaves at a
    different base than the marts.

    ``available`` says whether the banco HAS a reader at this grain (the route asks the
    seam). It is what separates an empty list that was measured ("nada registrado") from
    one that was never asked; always present, so the contract does not change shape by
    banco."""
    df, base = pbase.take(df)
    if _empty(df):
        return {"products": [], "priceBase": None, "available": available}
    products = [
        {
            "code": str(r.product_code),
            "name": r.product_name,
            # The row's SIDRA table, the third part of a produto's identity
            # (banco, tabela, código), in every banco: both readers group by it, so a code in
            # two tables is two rows. It is NOT decoration: madeira, lenha and carvão exist in
            # BOTH tables of PEVS under one name, and a screen that labels the rows by name
            # merges two legitimate rows ("O que <lugar> produz" drew one bar with two labels
            # on top of each other). COMEX's rows carry its constant `ncm` since v1.108.69;
            # until then they had `None`, the one banco whose reader did not ask for the column.
            "tabela": getattr(r, "tabela", None),
            # 'stock' (a herd, counted in heads) | 'flow'. Only PPM has the column; `None` in
            # the other bancos, and the key is always present, so the contract has one shape.
            # A herd arrives with `value: None` BY NATURE (a stock has no production value),
            # and a flow can arrive with `value: None` because the convention does not reach
            # the window: two absences with different reasons, and the screen must give the
            # right one.
            "measure_kind": _str_or_none(getattr(r, "measure_kind", None)),
            # Idem: a deflated value preserves absence (see serialize_product_uf). Measured in the
            # same test: "O que o Pará produz" brought the 10 produtos with `value: 0.0` in a window
            # the euro does not reach.
            "value": _measure_scaled(r.total_value, 1e6),
            # Each family is summed apart (`sum(case when family = 'massa' then qty_base
            # end)`), so a product counted in another unit has NULL here, and that is not a
            # mass of zero. `_num` made it one (v1.108.26): a screen ranking by mass could not
            # name the products the source records at zero without naming every product of
            # another unit beside them.
            "q_mass": _measure_scaled(getattr(r, "q_mass", None), 1e3),
            "q_vol": _measure_scaled(getattr(r, "q_vol", None), 1e6),
            "q_count": _measure_scaled(getattr(r, "q_count", None), 1e6),
        }
        for r in df.head(max_rows).itertuples()
    ]
    return {"products": products, "priceBase": pbase.payload(None, base), "available": available}


def _monthly_avg(matrix: dict[int, list[float | None]], years: list[int]) -> list[float]:
    """Per-calendar-month mean over the coverage years, excluding ABSENT (None)
    months only — a truthiness filter would silently drop genuine 0.0 months and
    bias the average upward."""
    out: list[float] = []
    for mi in range(12):
        vals = [matrix[y][mi] for y in years if matrix[y][mi] is not None]
        out.append(sum(vals) / len(vals) if vals else 0.0)
    return out


def serialize_monthly(
    df: pd.DataFrame | None,
    *,
    value_column: str | None = None,
    value_label: str | None = None,
    price_base: dict | None = None,
    census: dict | None = None,
) -> dict:
    """seam.monthly_data() → MonthlyData. year→12 monthly values + the 12-month avg,
    for BOTH Capital (value, millions of ``unit``) and Volume (net weight, mil t), so the
    seasonal profile can overlay the two metrics on one month axis.

    ``unit`` is the symbol of the column the seam ACTUALLY summed (``value_column``;
    default the US$-native nominal one) and ``valueLabel`` names the convention — the
    same rule as :func:`serialize_partner` / :func:`serialize_flow` — and ``priceBase`` the
    month a corrected value is at.

    ``census`` is the single zero rule of COMEX (``seam._monthly_census``; data contract §4.3),
    and :func:`_monthly_under_census` builds the payload from it. Without it (a reader of the
    rule failed) the payload is the one from before the rule."""
    currency = fmt.column_currency(value_column or "val_yearfx_usd") or "USD"
    base = {
        "preview": False,
        "unit": fmt.CURRENCY_SYMBOL[currency],
        "valueLabel": value_label,
        "priceBase": price_base,
        "valueGap": None,
        "weightUnit": "mil t",
        "months": list(range(1, 13)),
    }
    if census is not None and (
        census.get("zero_years") or census.get("guarded_years") or not _empty(df)
    ):
        return _monthly_under_census(base, df, census)
    if _empty(df):
        # Always 12 values, even with no data: ViewSeasonality computes peak/low/
        # amplitude over monthlyAvg and would crash on an empty list (indexOf max of
        # [] = -1 → monthlyAvg[-1] = undefined → fmt throws). 12 zeros match the
        # loading shell producers.js ships, so the empty state renders honestly.
        return {
            **base,
            "years": [],
            "matrix": {},
            "monthlyAvg": [0.0] * 12,
            "weightMatrix": {},
            "weightMonthlyAvg": [0.0] * 12,
            "series": [],
        }
    # Seed absent months as None (not 0.0) so the 12-month average can tell a genuine
    # 0-export month from a month with no data row. The emitted matrices use 0.0 for a
    # month with no ROW — COMEX lists only what was traded — but keep None for a month
    # whose rows exist and the convention cannot value (€ sem correção before 1999):
    # drawn as 0.0, that was a zero nobody measured, pulling every monthly average down
    # (v1.78.0). Those months stay out of `monthlyAvg`, and `valueGap` names their years.
    v_matrix, w_matrix, unvalued, gap_years, series = _monthly_rows(df)
    years = sorted(v_matrix)

    def fill(mx: dict[int, list[float | None]], keep: set[tuple[int, int]]) -> dict:
        """None → 0.0 (no row), except the cells in ``keep`` (no VALUE), which stay None."""
        return {
            str(y): [
                None if (y, i + 1) in keep else (0.0 if c is None else c)
                for i, c in enumerate(mx[y])
            ]
            for y in years
        }

    return {
        **base,
        "valueGap": {
            "years": sorted(gap_years),
            # A year with SOME valued month is missing only in part (the latest COMEX month
            # before its deflator index is ingested) — the note must not call it a year.
            "partial": sorted(y for y in gap_years if any(c is not None for c in v_matrix[y])),
            "share": measures.ratio_present(
                _present_sum(df.get("unvalued_usd")), _present_sum(df.get("total_usd"))
            ),
        }
        if gap_years
        else None,
        "years": years,
        "matrix": fill(v_matrix, unvalued),
        "monthlyAvg": _monthly_avg(v_matrix, years),
        "weightMatrix": fill(w_matrix, set()),
        "weightMonthlyAvg": _monthly_avg(w_matrix, years),
        "series": series,
    }


def _monthly_rows(df: pd.DataFrame | None) -> tuple[dict, dict, set, set, list]:
    """The rows of the monthly read, as :func:`serialize_monthly` and
    :func:`_monthly_under_census` take them: the value and weight matrices (None where the
    month has no row, and in the value where the convention cannot value it), the
    ``(year, month)`` cells with rows and no value, the years of the value gap, and the flat
    ``series`` of the months with rows."""
    v_matrix: dict[int, list[float | None]] = {}
    w_matrix: dict[int, list[float | None]] = {}
    unvalued: set[tuple[int, int]] = set()
    gap_years: set[int] = set()
    series: list[dict] = []
    for r in () if _empty(df) else df.itertuples():
        y, m = int(r.reference_year), int(r.reference_month)
        v = _measure_scaled(r.total_value, 1e6)  # unit mi; None = the convention cannot value it
        w = _num(getattr(r, "total_weight_kg", 0)) / 1e6  # kg → mil t
        if v is None:
            unvalued.add((y, m))
        if v is None or (_measure(getattr(r, "unvalued_usd", None)) or 0) > 0:
            gap_years.add(y)
        v_matrix.setdefault(y, [None] * 12)[m - 1] = v
        w_matrix.setdefault(y, [None] * 12)[m - 1] = w
        series.append({"ym": f"{y}-{m:02d}", "y": y, "m": m, "v": v, "w": w})
    return v_matrix, w_matrix, unvalued, gap_years, series


def _monthly_under_census(base: dict, df: pd.DataFrame | None, census: dict) -> dict:
    """The Sazonalidade under the single zero rule of COMEX (data contract §4.3).

    ``census`` is ``{zero_years, guarded_years, latest_year, latest_months, unvalued_years}``
    (``seam._monthly_census``). Inside the period a month with no row is 0, and it ENTERS
    ``monthlyAvg``: the average left it out until this rule, and so was pulled up by every
    month in which nothing was traded. A year of the period with no row at all
    (``zero_years``) is a row of zeros. In a year the convention values in no month
    (``unvalued_years``: € before 1999) every value is None, a gap of the convention, in the
    months with rows and in those without, and the weight follows the rule there as anywhere
    else: a 0 of value would be one the convention cannot give, a 0 of weight is measured. The
    months after ``latest_months`` in ``latest_year`` are None in both
    matrices: the source has not published them yet, and they were drawn as 0. A month with
    rows that the convention cannot value stays None, as before. ``series`` keeps listing the
    months with rows.

    In a year of ``guarded_years`` a hidden code operated among the selected UFs, in a month the
    annual cells do not say: a month with no visible row is None in both matrices and out of
    the averages, like a month not yet published, and a month with one keeps its value, as a
    year with a visible row does in the annual series. A guarded year with no visible row at all
    is no zero year, and stays out. ``guardedYears`` lists the guarded years in which the guard
    ACTED, for the view to name: a year that stays out, and a year with a published month with
    no visible row. A guarded year whose every published month has a visible row changes
    nothing on screen: with no basket and no UF chosen that is every guarded year, in every
    flow (measured on prod 2026-12-12), and naming them would send the reader after an empty
    month that is not there."""
    v_matrix, w_matrix, unvalued, gap_years, series = _monthly_rows(df)
    zero_years = {int(y) for y in census.get("zero_years") or ()}
    guarded = {int(y) for y in census.get("guarded_years") or ()}
    sem_valor = {int(y) for y in census.get("unvalued_years") or ()}
    latest, published = census.get("latest_year"), census.get("latest_months")

    def published_month(y: int, m: int) -> bool:
        return latest is None or published is None or y != latest or m <= published

    years = sorted(set(v_matrix) | zero_years)
    vazio: list[float | None] = [None] * 12
    v_out: dict[int, list[float | None]] = {}
    w_out: dict[int, list[float | None]] = {}
    # A guarded year that is not drawn has no visible row: the guard kept it from being a year
    # of zeros, so it acted there.
    acted = guarded - set(years)
    for y in years:
        no_value = y in sem_valor
        if no_value:
            gap_years.add(y)
        # A guarded year writes no zero: its month with no visible row (c None) is a gap.
        guarda = y in guarded
        if guarda and any(
            c is None and published_month(y, i + 1) for i, c in enumerate(w_matrix.get(y, vazio))
        ):
            acted.add(y)
        v_out[y] = [
            None
            if not published_month(y, i + 1)
            or (y, i + 1) in unvalued
            or no_value
            or (guarda and c is None)
            else (0.0 if c is None else c)
            for i, c in enumerate(v_matrix.get(y, vazio))
        ]
        w_out[y] = [
            None
            if not published_month(y, i + 1) or (guarda and c is None)
            else (0.0 if c is None else c)
            for i, c in enumerate(w_matrix.get(y, vazio))
        ]
    share = (
        None
        if _empty(df)
        else measures.ratio_present(
            _present_sum(df.get("unvalued_usd")), _present_sum(df.get("total_usd"))
        )
    )
    return {
        **base,
        "valueGap": {
            "years": sorted(gap_years),
            # A year with SOME valued month is missing only in part; a year of zeros the
            # convention cannot value is missing whole.
            "partial": sorted(
                y for y in gap_years if any(c is not None for c in v_matrix.get(y, ()))
            ),
            "share": share,
        }
        if gap_years
        else None,
        "years": years,
        "matrix": {str(y): v_out[y] for y in years},
        "monthlyAvg": _monthly_avg(v_out, years),
        "weightMatrix": {str(y): w_out[y] for y in years},
        "weightMonthlyAvg": _monthly_avg(w_out, years),
        "series": series,
        # The months above follow the rule: the view says that an empty month is one the source
        # has not published, and that a month with no operation is 0 and enters the average.
        "zeroRule": True,
        # The years in which the guard acted: the view names them, and says why a month there
        # is empty and a year may be missing.
        "guardedYears": sorted(acted),
    }


# The value and the weight of an industrialization level in a year with no shipment of it:
# a measured zero, because COMEX records every export (see serialize_value_added). Named so
# the zero is a statement about the source, not a fallback for a missing measure.
_SEM_EMBARQUE = 0.0


def serialize_value_added(d: dict) -> dict:
    """seam.value_added() → ValueAddedAnalysis (per-level gradient).

    The seam returns a per-year series where each point carries ``levels[<id>] =
    {v (US$ bi), w (mil t), price (US$/kg), pricedShare}`` for the levels present that
    year, plus the ``levels`` present overall (ordinal order), the ``premium`` (most- ÷
    least-processed price) and the ``predominant`` level. The view's stacked-area +
    price charts want one continuous array per level, so pivot into
    ``byLevel``/``byLevelWeight`` = {<id>: [{y, v}]} and ``byLevelPrice`` = {<id>: [{y, v,
    pricedShare}]} — every present level gets a point for every year.

    A level with no shipment in a year has a value and a weight of 0 that year, and NO
    price. COMEX records every export, so the absence of the level's rows is a measured
    zero of US$ and of kg; a price is not: nothing was sold, and the lookup with a default of
    0 that stood here until v1.108.40 drew those years as US$ 0/kg, a fall of the price line
    to the floor that never happened (4.172 level-years across the scopes the screen
    offers, measured on prod 2026-12-04). ``premium`` passes through as the seam computes it,
    None when fewer than two levels have a price; its old default of 0 could only apply to a
    payload without the key, which the seam never sends.
    """
    series = d.get("series", [])
    years = [r["y"] for r in series]
    levels = d.get("levels", [])

    def _point(r: dict, lvl: str, metric: str) -> dict:
        cell = r["levels"].get(lvl)
        if metric == "price":
            return {
                "y": r["y"],
                "v": cell["price"] if cell else None,
                "pricedShare": cell.get("pricedShare") if cell else None,
            }
        return {"y": r["y"], "v": cell[metric] if cell else _SEM_EMBARQUE}

    def _pivot(metric: str) -> dict:
        return {lvl: [_point(r, lvl, metric) for r in series] for lvl in levels}

    return {
        "preview": False,
        "years": years,
        "levels": levels,
        "byLevel": _pivot("v"),
        "byLevelWeight": _pivot("w"),
        "byLevelPrice": _pivot("price"),
        "series": series,
        # None when fewer than two levels have a price (the seam's rule): the KPI says '—'.
        "premium": d.get("premium"),
        "predominant": d.get("predominant"),
        "nCodes": d.get("n_codes", 0),
    }


def serialize_market_nature(d: dict) -> dict:
    """seam.market_nature() → MarketNatureAnalysis. Already in shape (series rows
    are {y, <marketId>…}); just stamp preview:false."""
    return {
        "preview": False,
        "years": d.get("years", []),
        "series": d.get("series", []),
        "latest": d.get("latest", {}),
    }


def serialize_table_page(page: dict | None) -> dict:
    """seam.table_page() → { columns:[{name,type}], rows:[[…]], total, table, label, grain }.

    ``rows`` are RAW values aligned to ``columns`` (schema order) — this view is a faithful
    window onto the table, so nothing is reshaped or rescaled. The app's SafeJSONProvider
    coerces NaN/Inf → null and numpy/Timestamp scalars to JSON natives on dumps, so the grid
    renders the table verbatim. ``None`` (non-live banco) → an empty page."""
    if not page:
        return {"columns": [], "rows": [], "total": 0, "table": None, "label": None, "grain": None}
    df = page["df"]
    type_of = {c["name"]: c["type"] for c in page["columns"]}
    if _empty(df):
        columns, rows = page["columns"], []
    else:
        columns = [{"name": c, "type": type_of.get(c, "STRING")} for c in df.columns]
        rows = df.values.tolist()
    return {
        "columns": columns,
        "rows": rows,
        "total": int(page["total"]),
        "table": page["table"],
        "label": page.get("label"),
        "grain": page.get("grain"),
    }


def serialize_seed_page(page: dict | None) -> dict:
    """seam.seed_page() → the table-page grid shape + an ``editable`` flag.

    Reuses :func:`serialize_table_page` (identical grid contract — columns/rows/total/
    table/label/grain, with ``grain`` carrying the seed's pt-BR description) and adds
    ``editable`` so the UI shows a read-only badge + the "report a value" affordance."""
    out = serialize_table_page(page)
    out["editable"] = bool(page.get("editable")) if page else False
    return out


def serialize_catalog_worklist(worklist: dict | None) -> dict:
    """seam.catalog_worklist() → the admin-editor payload (already JSON-native:
    entries + the per-Agrupamento grouping). Normalizes ``None`` to an empty catalog."""
    if not worklist:
        return {"entries": [], "total": 0, "by_agrupamento": []}
    return {
        "entries": worklist.get("entries", []),
        "total": int(worklist.get("total", 0)),
        "by_agrupamento": worklist.get("by_agrupamento", []),
    }


def serialize_orphan_worklist(worklist: dict | None) -> dict:
    """seam.orphan_worklist() → the Descontinuados payload (already JSON-native): orphan
    commodities + their flagged date + deletion warning. Normalizes None to empty."""
    if not worklist:
        return {"orphans": [], "total": 0}
    return {"orphans": worklist.get("orphans", []), "total": int(worklist.get("total", 0))}
