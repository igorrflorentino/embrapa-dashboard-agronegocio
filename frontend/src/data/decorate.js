// decorate.js — join the client-side registries the /api/snapshot deliberately
// omits onto the API rows (see PLANS/react_migration_contract_map.md §0.3).
//
// The API returns the keys to join on (uf, quality-flag id); the presentation
// metadata — UF tile coordinates (col/row) and quality-flag label/color — lives
// in the UI registries (window.UF_DATA, window.QUALITY_FLAGS), which the
// views also use directly. Joining them server-side would duplicate the
// registries and invite drift, so we decorate here, in the data layer.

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

/** The UF grids of one response, with the banco's rule for a missing family applied to all
 *  of them at once: the fields come from every grid together, so the latest year's tiles and
 *  the same year in the yearly grid read alike. Bancos without the rule pass through.
 *
 *  Known limit, kept on purpose: the rule reaches only the UF-years that HAVE a row. A UF-year
 *  with no row at all is not in the grids and stays absent, value included. In COMEX that
 *  reading is conservative: when another UF exported the basket that year, the code existed,
 *  so this UF exported nothing. Treating it as zero would change the value too, and it is the
 *  same open question as the heat map's month without a row, pending one rule for COMEX. */
export function applyOperationCensus(bancoId, grids) {
  const census = typeof window !== 'undefined' && window.recordsEveryOperation
    && window.recordsEveryOperation(bancoId);
  if (!census) return grids;
  const keys = quantityKeysPresent(...grids);
  return grids.map((g) => zeroWhereNoOperation(g, keys));
}
// Exposed for the basket cube (producers.js window.geoYearly), as normalizeRegion is for the UI.
if (typeof window !== 'undefined') window.applyOperationCensus = applyOperationCensus;

/** quality-flag id → { label, color } from the shared taxonomy. */
function qualityTaxonomy() {
  const idx = {};
  (window.QUALITY_FLAGS || []).forEach((f) => {
    idx[f.id] = f;
  });
  return idx;
}

export function decorateSnapshot(snap, bancoId) {
  if (!snap || typeof snap !== 'object') return snap;

  // The banco's rule for a family a UF-year does not carry (applyOperationCensus), before
  // anything reads the grids: the map, the series summed from them and the CSV see one answer.
  const [ufData, ufYearly] = applyOperationCensus(bancoId, [snap.ufData, snap.ufYearly]);
  if (Array.isArray(snap.ufData)) snap.ufData = ufData;
  if (Array.isArray(snap.ufYearly)) snap.ufYearly = ufYearly;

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
