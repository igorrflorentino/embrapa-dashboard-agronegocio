// chipCoverage.js — pure helper backing the FilterTriggerBar chip summary.
//
// FINDING #2: on first load / banco switch the active banco's per-convention
// snapshot has not arrived yet, so applyFilters falls back to the PEVS synthetic
// globals (12 products, 1986–2024). Building the chips straight from that showed
// the cross-source catalog count + the PEVS year span for EVERY banco (COMEX read
// "Todos (12) · 1986–2024" instead of its real "Todos (5) · 1997–2026").
//
// This resolves the product TOTAL and the PERIOD the chips should show, preferring
// — when the snapshot is NOT yet loaded — the ACTIVE banco's own metadata (the
// live /api/source-meta coverage if it resolved, else the banco-specific registry
// prov), never the PEVS default. Once the snapshot is loaded, applyFilters already
// carries the banco's real values, so we use those. It also resolves the BASKET the
// products chip counts (resolveChipBasket), clamped to the banco and to the origin,
// and keeps the chip texts in step with a filter changed outside the menu
// (patchSummary, chipsToCompute).
//
// Pure (no window / no React) so it is unit-testable in isolation.

/**
 * `total` is the product universe the chip counts over: the products the screen's ORIGIN
 * offers (applyFilters' `productUniverse`, v1.108.5), all of the banco's without one. Under
 * "Extração vegetal" that is the 7 extração produtos, so the chip reads "Todos (7)", like the
 * picker that writes it, and no longer "Todos (10)" beside the extração's numbers. Before the
 * snapshot loads, the banco's own metadata stands in; it knows no origin, so the chip may read
 * the banco's count for that moment and corrects when the snapshot lands.
 *
 * @param {object} args
 * @param {boolean} args.snapLoaded   - true once the banco's snapshot is in the store
 * @param {object|null} args.applied  - applyFilters() result ({ productUniverse, productsTotal, yearStart, yearEnd })
 * @param {object|null} args.meta     - dataStore.meta(banco) ({ coverage, prov })
 * @param {boolean} args.hasDateSel   - true when the summary carries an explicit date window
 * @returns {{ total:number, yearStart:number, yearEnd:number }}
 */
export function resolveChipCoverage({ snapLoaded, applied, meta, hasDateSel }) {
  const f = applied || {};
  const appliedTotal = Array.isArray(f.productUniverse)
    ? f.productUniverse.length
    : f.productsTotal != null ? f.productsTotal : (f.products || []).length;

  // Snapshot present → applyFilters already reflects the active banco; trust it.
  if (snapLoaded) {
    return { total: appliedTotal, yearStart: f.yearStart, yearEnd: f.yearEnd };
  }

  const cov = (meta && meta.coverage) || null;
  const prov = (meta && meta.prov) || null;
  const pick = (key) => {
    if (cov && cov[key] != null) return cov[key];
    if (prov && prov[key] != null) return prov[key];
    return null;
  };
  const fbTotal = pick('productsTotal');
  const fbY0 = pick('yearStart');
  const fbY1 = pick('yearEnd');

  return {
    total: fbTotal != null ? fbTotal : appliedTotal,
    // An explicit date selection already yields the right window via applyFilters;
    // only the unselected default would otherwise fall back to the PEVS span.
    yearStart: !hasDateSel && fbY0 != null ? fbY0 : f.yearStart,
    yearEnd: !hasDateSel && fbY1 != null ? fbY1 : f.yearEnd,
  };
}

/**
 * The basket the products chip counts, for a summary rebuilt from a link (main.jsx
 * withChips). `null` = no product filter ("Todos (N)").
 *
 * Two clamps, both only once the snapshot is loaded (before that `applied.products` is the
 * empty fallback, and clamping to it would erase the basket):
 *   1. To the banco's products. A shared or bookmarked link may carry a code the Curadoria
 *      later hid, or one from another banco, and the data layer intersects it away; counting
 *      it would show a phantom "1 de N". A basket left with NONE comes back EMPTY, which the
 *      chip writes "Nenhum" (v1.108.31): the screen draws nothing for it (applyFilters'
 *      emptySelection). The same for the menu's own "Nenhum" (`pb=-`, an empty basket). Until
 *      v1.108.31 both came back null, so the chip read "Todos (14)" beside the seleção ativa's
 *      "Produtos 0 / 14" — and, for `pb=-`, only once the snapshot landed: before it, the basket
 *      left as it came already read "Nenhum".
 *   2. To the ORIGIN's products (v1.108.5), the universe `resolveChipCoverage` counts over.
 *      Under "Extração vegetal" a basket keeps only its extração produtos, and one with none
 *      of them comes back EMPTY, which the chip writes "Nenhum": the screen draws nothing for
 *      it (applyFilters' selectedProducts is empty), so "Todos" would be the wrong claim.
 *      Without an origin the universe is the banco's, and this changes nothing.
 *
 * @param {object} args
 * @param {boolean} args.snapLoaded  - true once the banco's snapshot is in the store
 * @param {string[]|null|undefined} args.basket - the summary's basket (codes)
 * @param {object|null} args.applied - applyFilters() result ({ products, productUniverse })
 * @returns {string[]|null}
 */
export function resolveChipBasket({ snapLoaded, basket, applied }) {
  const b = basket || null;
  if (!snapLoaded || !b) return b;
  const f = applied || {};
  const inBanco = new Set((f.products || []).map((p) => p.code));
  const clamped = b.filter((c) => inBanco.has(c));
  if (!clamped.length) return [];
  if (!Array.isArray(f.productUniverse)) return clamped;
  const inOrigin = new Set(f.productUniverse.map((p) => p.code));
  return clamped.filter((c) => inOrigin.has(c));
}

// ── The chip texts a summary carries, and the filter keys each one is computed from ──────────
//
// "Aplicar filtros" publishes the chips as display strings beside the raw keys
// (FilterMenu.buildChipSummary); a URL-restored summary carries only the raw keys, and
// main.jsx withChips computes the strings from them. Geografia changes the raw keys
// afterwards, through window.patchFilter: the map and the trail (regions, states, munis…), a
// UF click, and "Ver raio-x" (basket, tabela, niveis). Merging the patch alone left every
// string computed from the OLD keys in place, and withChips took a summary that had them as
// finished: after an "Aplicar", a click into the Nordeste kept "Geografia: Brasil · 27 UFs" on
// the chip, in the ABNT reference and in the CSV window, over a file of the nine UFs; and "Ver
// raio-x" opened Perfil do território over every produto under a "Produtos" chip that still
// counted the menu's basket (v1.108.61).
const GEO_KEYS = Object.freeze(['nations', 'regions', 'states', 'mesos', 'micros', 'inters', 'imediatas', 'munis']);

/** Each chip text the menu publishes → the summary keys it is computed from. The PEVS half
 *  (`tabela`) has none: its chip is resolved from the raw key wherever it is shown (scopeChips). */
export const CHIP_SOURCES = Object.freeze({
  products: Object.freeze(['basket']),
  period: Object.freeze(['startDate', 'endDate']),
  geo: GEO_KEYS,
  geoApplies: GEO_KEYS,
  geoLonga: GEO_KEYS,
  quality: Object.freeze(['flags']),
  nivel: Object.freeze(['niveis']),
  fluxo: Object.freeze(['flow']),
  regime: Object.freeze(['customs']),
  mercado: Object.freeze(['market']),
  reporter: Object.freeze(['reporters']),
  parceiro: Object.freeze(['partners']),
});

/**
 * The chip texts main.jsx withChips computes from the raw keys. The others in CHIP_SOURCES
 * need no computing there: absent, window.axisScopeChips resolves them from the raw key
 * (scopeChips.js), which is what a restored link already does.
 */
export const COMPUTED_CHIPS = Object.freeze(['products', 'period', 'geo', 'geoApplies', 'geoLonga', 'nivel', 'quality']);

/**
 * The summary after a filter patch: the patch merged in, and every chip text computed from a
 * key the patch sets dropped, so it is computed again from the new state (withChips, and
 * axisScopeChips for the trade axes). A chip whose keys the patch leaves alone keeps the
 * menu's text. Pure: neither argument is changed.
 *
 * @param {object|null} summary
 * @param {object|null} patch - raw filter keys, as window.patchFilter receives them
 * @returns {object}
 */
export function patchSummary(summary, patch) {
  const p = patch || {};
  const next = { ...(summary || {}), ...p };
  const set = Object.keys(p);
  for (const [chip, sources] of Object.entries(CHIP_SOURCES)) {
    if (sources.some((k) => set.includes(k))) delete next[chip];
  }
  return next;
}

/**
 * The chip texts withChips has to compute for this summary: every one on a URL-restored
 * summary, none right after "Aplicar", and those a patch dropped since (patchSummary). A text
 * the menu set to null (no nível axis, no recorte below the UF) is a value, not a gap.
 *
 * @param {object|null} summary
 * @returns {string[]}
 */
export function chipsToCompute(summary) {
  const s = summary || {};
  return COMPUTED_CHIPS.filter((k) => s[k] === undefined);
}
