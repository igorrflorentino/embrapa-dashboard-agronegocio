// decorate.js — join the client-side registries the /api/snapshot deliberately
// omits onto the API rows (see PLANS/react_migration_contract_map.md §0.3).
//
// The API returns the keys to join on (uf, quality-flag id); the presentation
// metadata — UF tile coordinates (col/row) and quality-flag label/color — lives
// in the UI registries (window.UF_DATA, window.QUALITY_FLAGS), which the
// views also use directly. Joining them server-side would duplicate the
// registries and invite drift, so we decorate here, in the data layer.

import {
  censusGrid, censusProductSeries, comexRule, wholeGapYears,
} from './comexPeriod';

/** uf → { col, row, region, name } from the UF tile-grid registry. */
function ufTiles() {
  const idx = {};
  (window.UF_DATA || []).forEach((u) => {
    idx[u.uf] = u;
  });
  return idx;
}

/** Canonical 2-letter region codes (window.REGIONS ids), and a display-name →
 *  code map. Downstream region matching (ui/dataFilters.js regionData groups
 *  ufData by `region === r.id`) keys off the CODE, so a row whose region arrived
 *  as a display name ("Norte") would never match and RegionBars would empty.
 *  Derived from the live REGIONS registry so it tracks any future region edit. */
function regionCodeIndex() {
  const codes = new Set();
  const byName = {};
  (window.REGIONS || []).forEach((r) => {
    if (r.id) codes.add(r.id);
    if (r.label) byName[r.label] = r.id;
  });
  return { codes, byName };
}

/** Normalize an API-supplied region to the canonical 2-letter code: keep it if
 *  it is already a valid code; map a known display name ("Norte" → "N");
 *  otherwise fall back to the registry/UF_DATA region (`tileRegion`). Exported +
 *  exposed on window so the UI's parallel cube-row decoration
 *  (dataFilters._decorateUf) reuses the SAME normalization — both feed the one
 *  region-code groupBy, so they must agree. */
export function normalizeRegion(apiRegion, tileRegion) {
  const { codes, byName } = regionCodeIndex();
  if (apiRegion && codes.has(apiRegion)) return apiRegion;
  if (apiRegion && byName[apiRegion]) return byName[apiRegion];
  return tileRegion ?? apiRegion;
}
// Expose for the UI views/filters, which call window.* at render time.
if (typeof window !== 'undefined') window.normalizeRegion = normalizeRegion;

/** True iff `uf` is one of the 27 canonical Brazilian states (present in the
 *  UF tile registry). COMEX trade origins carry non-state pseudo-codes
 *  (ND/EX/ZN/CB/RE/MC…) that are NOT in the registry — used to keep the
 *  "UFs cobertas" tally to real states only (FINDING #4 fallback when the
 *  backend's per-row `real` flag is absent). */
export function isCanonicalUf(uf) {
  if (!uf) return false;
  return (window.UF_DATA || []).some((u) => u.uf === uf);
}
// Expose for the reused views, which call window.* helpers at render time.
if (typeof window !== 'undefined') window.isCanonicalUf = isCanonicalUf;

/** Join UF tile coords (col/row/region/name) onto any uf-keyed rows. The
 *  BrazilTileMap positions each tile by col/row, which /api omits (the views own
 *  the UF_DATA registry) — so any per-UF series headed to the tile map must be
 *  decorated here, the same join ufData gets in decorateSnapshot. */
export function decorateUfRows(rows) {
  if (!Array.isArray(rows) || !rows.length) return rows || [];
  const tiles = ufTiles();
  return rows.map((r) => {
    const t = tiles[r.uf] || {};
    return {
      ...r,
      col: r.col ?? t.col,
      row: r.row ?? t.row,
      // Always store the canonical region CODE — downstream region matching keys
      // off it (ui/dataFilters.js). Prefer the registry/UF_DATA code; map a
      // display name to its code; keep the API value only if it is already a code.
      region: normalizeRegion(r.region, t.region),
      name: r.name || t.name,
    };
  });
}

/** The quantity fields a per-UF grid row can carry, one per family (and the two count
 *  totals, never added into each other). */
export const QUANTITY_KEYS = ['q_mass', 'q_vol', 'q_count_stock', 'q_count_flow'];

/** The quantity fields some row of these grids carries: the families the grid measures. A
 *  field null in every row is a family the grid does not have (rule 1: not offered). */
export function quantityKeysPresent(...grids) {
  const present = new Set();
  grids.forEach((grid) => (grid || []).forEach((r) => {
    QUANTITY_KEYS.forEach((k) => { if (Number.isFinite(r[k])) present.add(k); });
  }));
  return QUANTITY_KEYS.filter((k) => present.has(k));
}

/** A banco that records every operation (window.recordsEveryOperation — COMEX): in a row,
 *  a family the grid measures but the row does not carry is a ZERO. The server sends it as
 *  null, as for every banco, because only the banco can say what a missing family means:
 *  a survey's row without the family is an absence. Each such field is set to 0 and named in
 *  `noOperation`, so a screen can say "Nenhuma operação registrada" instead of claiming the
 *  source wrote a zero (ViewGeography). Rows with no field to fill come back as they were. */
export function zeroWhereNoOperation(rows, keys) {
  if (!Array.isArray(rows) || !rows.length || !keys || !keys.length) return rows;
  return rows.map((r) => {
    const missing = keys.filter((k) => !Number.isFinite(r[k]));
    if (!missing.length) return r;
    const out = { ...r, noOperation: missing };
    missing.forEach((k) => { out[k] = 0; });
    return out;
  });
}

/** Whether the banco records every operation (bancos.js `recordsEveryOperation`: COMEX). */
function recordsEvery(bancoId) {
  return !!(typeof window !== 'undefined' && window.recordsEveryOperation
    && window.recordsEveryOperation(bancoId));
}

/** What the single zero rule of COMEX needs to read one grid or series of a banco (comexPeriod.js;
 *  data contract §3.9): the rule the snapshot carries, the codes the grid sums (null = the whole
 *  banco), the flow it was read in, the product list (each code's quantity family) and the years
 *  the convention values in no row. Null where the rule does not hold: a banco that does not
 *  record every operation, or a snapshot without BOTH halves of the rule (a server from before
 *  it, or one of its two readers down), which leaves COMEX read as before the rule. */
export function censusContext(bancoId, snap, { codes = null, flow = 'all' } = {}) {
  if (!recordsEvery(bancoId)) return null;
  const rule = comexRule(snap);
  if (!rule) return null;
  return {
    rule,
    codes: codes && codes.length ? codes : null,
    flow,
    products: (snap && snap.products) || [],
    gapYears: wholeGapYears(snap),
    ufs: (typeof window !== 'undefined' && window.UF_DATA) || [],
  };
}

/** The (UF × year) grids of one response, with the banco's rule for a missing row or family
 *  applied to all of them at once. Bancos that do not record every operation pass through.
 *
 *  With the single zero rule of COMEX (`ctx`, censusContext): inside the period of the codes the
 *  grid sums, a UF-year with no row is created at 0 and a family a row does not carry is 0 inside
 *  that family's own period; outside it, both stay absent; a cell a hidden code holds stays absent
 *  (comexPeriod.censusGrid). Each grid must carry `year`.
 *
 *  Without it (an older server, or a reader of the rule down), the reading from before the rule:
 *  the families come from every grid together, a family some row carries is 0 in the rows that do
 *  not, and a UF-year with no row stays absent. */
export function applyOperationCensus(bancoId, grids, ctx = null) {
  if (!recordsEvery(bancoId)) return grids;
  if (ctx && ctx.rule) return grids.map((g) => censusGrid(g, ctx.rule, ctx));
  const keys = quantityKeysPresent(...grids);
  return grids.map((g) => zeroWhereNoOperation(g, keys));
}
// Exposed for the basket cube (producers.js window.geoYearly), as normalizeRegion is for the UI.
if (typeof window !== 'undefined') {
  window.applyOperationCensus = applyOperationCensus;
  window.censusContext = censusContext;
  window.censusProductSeries = censusProductSeries;
}

/** The latest year of a (UF × year) grid, or null. */
function latestYearOf(grid) {
  return (grid || []).reduce((m, r) => (typeof r.year === 'number' && (m == null || r.year > m)
    ? r.year : m), null);
}

/** The snapshot's grids and per-product series under the single zero rule of COMEX (`ctx`).
 *
 *  `ufYearly` is census'd as any grid; `ufData`, the banco's latest year, is that year of the
 *  census'd grid, so the map's tiles and the same year of the heat map read alike: the server's
 *  rows (decorated and flagged `real`) with their families zeroed, plus the UFs the rule created.
 *  When the rule's period runs past the last year with a row in this flow, that year is the latest
 *  and holds only created rows. `productTS` gets each code's zeros in its own period. */
function applyComexRule(snap, ctx) {
  if (Array.isArray(snap.ufYearly) && snap.ufYearly.length) {
    const before = latestYearOf(snap.ufYearly);
    const grid = censusGrid(snap.ufYearly, ctx.rule, ctx);
    const latest = latestYearOf(grid);
    const atLatest = grid.filter((r) => r.year === latest);
    const strip = (r) => {
      const { year: _year, ...rest } = r;
      return rest;
    };
    const server = latest === before && Array.isArray(snap.ufData)
      ? censusGrid(snap.ufData.map((r) => ({ ...r, year: latest })), ctx.rule, { ...ctx, ufs: [] })
        .map(strip)
      : [];
    const created = atLatest.filter((r) => r.noRow).map((r) => ({ ...strip(r), real: true }));
    snap.ufYearly = grid;
    snap.ufData = [...server, ...created];
  }
  if (snap.productTS && typeof snap.productTS === 'object') {
    snap.productTS = censusProductSeries(snap.productTS, ctx.rule, ctx);
  }
}

/** quality-flag id → { label, color } from the shared taxonomy. */
function qualityTaxonomy() {
  const idx = {};
  (window.QUALITY_FLAGS || []).forEach((f) => {
    idx[f.id] = f;
  });
  return idx;
}

export function decorateSnapshot(snap, bancoId, { flow = 'all' } = {}) {
  if (!snap || typeof snap !== 'object') return snap;

  // The banco's rule for a missing row or family, before anything reads the grids: the map, the
  // series summed from them and the CSV see one answer. With the single zero rule of COMEX (the
  // snapshot sums the whole banco: no code filter), the created rows and points; without it, the
  // reading from before the rule (applyOperationCensus).
  const ctx = censusContext(bancoId, snap, { flow });
  if (ctx) {
    applyComexRule(snap, ctx);
  } else {
    const [ufData, ufYearly] = applyOperationCensus(bancoId, [snap.ufData, snap.ufYearly]);
    if (Array.isArray(snap.ufData)) snap.ufData = ufData;
    if (Array.isArray(snap.ufYearly)) snap.ufYearly = ufYearly;
  }

  if (Array.isArray(snap.ufData) && snap.ufData.length) {
    snap.ufData = decorateUfRows(snap.ufData);
  }

  if (Array.isArray(snap.quality) && snap.quality.length) {
    const tax = qualityTaxonomy();
    snap.quality = snap.quality.map((q) => {
      const f = tax[q.id] || {};
      // Prefer the client registry label, then the SERVER-supplied pt-BR label
      // (serializers._FLAG_LABEL_PT emits it precisely so a flag the registry
      // hasn't caught up to — e.g. a newly added Gold flag — still renders in
      // pt-BR instead of leaking the raw English id), then the id as last resort.
      return { ...q, label: f.label || q.label || q.id, color: f.color || 'var(--pres-gray-400)' };
    });
  }

  // applyFilters reads snap.regions (falls back to window.REGIONS anyway, but be
  // explicit). qualityTs + qualityByProduct ARRIVE in the snapshot; topMunis stays
  // optional and defaults to [] in applyFilters.
  snap.regions = snap.regions || window.REGIONS || [];
  return snap;
}
