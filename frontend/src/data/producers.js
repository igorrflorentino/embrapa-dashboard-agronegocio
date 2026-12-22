// producers.js — API-backed replacements for the prototype's synthetic data
// producers, keeping identical window.* names/signatures. The per-banco snapshot
// path lives in dataStore.js (gated by DataBoundary); this file covers the
// cross-source / analytics / curation producers + the data-blocked placeholders.
//
// Sync-over-async (contract map §3.1): the cross producers are SYNC for the
// reused views — they read the resource cache (get) and, if cold, kick off the
// fetch (ensure) + return a safe pending placeholder. A CrossBoundary (main.jsx)
// subscribes to resource changes and re-renders, so the view's next sync call
// gets real data. Trade adapters (flow/partner/monthly) have no endpoint yet;
// chain/lag are data-blocked — those return honest preview shells. (market-nature is
// edit-driven + real via the "Tipo de Mercado" matrix, see window.marketNatureAnalysis below.)

import { decorateUfRows } from './decorate';
import { ensure, errorOf, get, isPending } from './resource';

const API = '/api';
const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v != null)).toString();

// ── active-filter → query-param plumbing (contract map §1, "filter params") ────
// The reused views pass the FilterMenu summary as the producers' last arg. These
// helpers turn it into the SUBSET of params each producer's grain can honour:
//   • basket    → `codes` (comma-joined product codes; absent = all)
//   • startDate / endDate → `y0` / `y1` (year window; absent = full coverage)
// A filter the producer's grain CANNOT apply (e.g. the FilterMenu product basket
// on ViewProductivity, whose crop is chosen by the view's own selector) is never
// silently dropped — the producer surfaces it via `notApplicable` so the view can
// render an honest pt-BR note (mirrors the contract's `incompatible`/`preview`).
const filterCodes = (summary) => {
  const b = summary && summary.basket;
  // null/undefined = "no product filter" (all); [] = "none selected". Join the
  // codes so the cache key + URL change with the selection. An EMPTY list never reaches the
  // API through here: every producer that takes the basket asks nothing for it (basketIsEmpty).
  return b == null ? undefined : b.join(',');
};
// An EMPTY basket — the menu's "Nenhum", or `pb=-` in a link — asks nothing (v1.108.31). The API
// reads an empty code list as NO filter (routes._csv_param: '' → [] → every product), so `codes=`
// answered a selection of none with the whole banco: under "Produtos 0 / 118" the Fluxos read
// R$ 3.794 bi and the Parceiros China at R$ 1.729 bi. Each producer that takes the basket returns
// its own measured "nothing" instead, the way productTSByUf answers an empty UF selection. The
// screens that read the selection show window.EmptySelectionNote in its place anyway (MainScreen);
// this is the reader's half of the guard, for whatever calls a producer without that screen.
const basketIsEmpty = (summary) =>
  !!(summary && Array.isArray(summary.basket) && summary.basket.length === 0);
// Origin-UF (state) selection → the `states` param the COMEX trade readers honour.
// Same null-vs-empty rule as the basket: null/undefined = "no UF filter" (all);
// [] = "none selected" (sends `states=`, distinct from absent). The seam binds
// these as an IN UNNEST predicate on state_acronym (COMEX origin only).
const filterStates = (summary) => {
  const s = summary && summary.states;
  return s == null ? undefined : s.join(',');
};
const filterYear = (iso) => {
  if (!iso) return undefined;
  const y = parseInt(String(iso).slice(0, 4), 10);
  return Number.isFinite(y) ? y : undefined;
};
// Cache-key signature for a filtered producer: identical filters → identical key
// (cache hit); a changed window/basket/states → a NEW key so the gate refetches the
// scoped data instead of serving the first-loaded (unfiltered) snapshot forever.
const filterSig = (summary) => {
  const codes = filterCodes(summary) ?? '*';
  const states = filterStates(summary) ?? '*';
  const y0 = filterYear(summary && summary.startDate) ?? '';
  const y1 = filterYear(summary && summary.endDate) ?? '';
  return `${codes}|${states}|${y0}|${y1}`;
};
// COMTRADE país reporter / parceiro selection → query params + a cache-key fragment.
// reporter is 3-state: absent → undefined (Brazil default, omitted), '__all__' → world
// sentinel, list → CSV. partner: list → CSV, absent → undefined (all). Only un_comtrade
// carries these; other bancos' summaries lack them, so both resolve to undefined.
const filterReporters = (summary) => {
  const r = summary && summary.reporters;
  if (r === '__all__') return '__all__';
  return Array.isArray(r) && r.length ? r.join(',') : undefined;
};
const filterPartners = (summary) => {
  const p = summary && summary.partners;
  return Array.isArray(p) && p.length ? p.join(',') : undefined;
};
const countrySig = (summary) =>
  `${filterReporters(summary) ?? 'BR'}|${filterPartners(summary) ?? 'ALL'}`;
// True when the active summary GENUINELY narrows the UF dimension — states present
// and a proper subset of the full UF universe (window.UF_DATA), or explicitly
// cleared ([]). The all-27-selected default (every UF checked) is NOT a narrowing,
// so it does not trigger the note. Used to surface an honest "não se aplica" note
// on the grains that cannot honour a UF filter (COMTRADE's country origin; the
// UF-less seasonality mart) — never for the unfiltered default.
const ufFilterActive = (summary) => {
  const s = summary && summary.states;
  if (s == null) return false; // dimension untouched (default = all)
  const total = (window.UF_DATA || []).length;
  return s.length === 0 || (total > 0 && s.length < total);
};
// Does this banco's flow/partner ORIGIN resolve to a Brazilian UF? COMEX origin is
// a UF (state_acronym, filterable); COMTRADE origin is a reporter country (no UF).
const bancoOriginIsUf = (bancoId) =>
  !!(window.bancoDim && window.bancoDim(bancoId, 'origin').kind === 'uf');

// pt-BR month labels — defined here (the seasonality view + MonthYearHeatmap read
// window.MONTH_LABELS).
window.MONTH_LABELS = window.MONTH_LABELS || [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez',
];

// ── per-banco snapshot fallback (dataStore is the primary path) ───────────────
window.snapshotFor = function snapshotFor() {
  // Every live banco loads through dataStore.load → /api/snapshot. This fallback
  // (used by applyFilters only if the store isn't populated) returns null so the
  // caller degrades gracefully rather than fabricating data.
  return null;
};

// ── basket-scoped per-(UF, year) cube (geography-aware hero / map / series) ─────
// The /api/snapshot ufYearly is all-products (the client can slice it by state and
// year but NOT by product), so a product basket can't narrow the territorial split
// or the VALOR TOTAL hero. This producer pushes the active basket down to
// /api/geo-yearly, which returns the SAME (UF × year) shape narrowed to the chosen
// products; applyFilters then sums it over the selected states + period client-side,
// making the hero, choropleth and series respect state + product + period together.
//
// Keyed by banco + convention + basket ONLY (state/year are client-side slices), so
// panning the period or toggling a UF reuses the cached cube instead of refetching.
// The convention is read from the dataStore so the cube's value column matches the
// snapshot's byte-for-byte. Until the rows land applyFilters shows the all-products
// ufYearly under an honest note, or holds the number when the basket meets a UF subset.

// The optional filter axes a data producer must forward, read from the store: `flow`,
// `customs`, `market`, `tabela` (which half of PEVS) and `niveis` (nível de
// industrialização).
//
// Each must reach BOTH the query string and the CACHE KEY. Sending an axis while keying
// without it serves the PREVIOUS selection's answer from memory, which looks identical to
// never sending it — two distinct bugs with one symptom.
//
// ONE function for every axis, not one per axis, because the failure already repeated:
// `tabela` (then called `origem`) and `niveis` both shipped wired into the snapshot alone,
// a day apart, and every other producer answered over a dataset the user had not selected
// (the halves are far apart in value: the planted one was 7.2× the native one in 2025,
// nominal, measured 2026-12-18; the snapshot showed 1,3 bi for commodity_pura beside a
// map showing the whole 1.063,5 bi). The next axis is added here and the producers
// inherit it.
function activeAxisParams() {
  const store = window.dataStore || {};
  const um = (nome) => {
    const v = store[nome] ? store[nome]() : 'all';
    return v && v !== 'all' ? v : undefined;
  };
  const niveis = store.niveis ? store.niveis() : [];
  // All FIVE value axes the BFF folds (routes._with_filter_axes), mirrored here so the two
  // sides gain an axis together. 'all'/absent → omitted, which keeps a request
  // byte-identical to one made before the axis existed.
  return {
    flow: um('flow'),
    customs: um('customs'),
    market: um('market'),
    tabela: um('tabela'),
    niveis: niveis && niveis.length ? niveis.join(',') : undefined,
  };
}

/** Stable cache-key fragment for the axes above — '*' where an axis is inactive.
 *  Derived from the object, never a hand-written list: an axis added to
 *  activeAxisParams and forgotten here would be SENT but not KEYED, and the previous
 *  selection's answer would come back from memory. */
function axisKey(ax) {
  return Object.keys(ax).sort().map((k) => `${k}=${ax[k] ?? '*'}`).join('|');
}

// Returns the cube's STATE, in the shape window.municipioYearly took in v1.108.1:
//   { rows, priceBase, loading, loadError }
//   loading   — in flight, or a transient failure being retried (errorOf stays null until
//               MAX_ATTEMPTS, on purpose);
//   loadError — every retry failed;
//   neither   — `rows` IS the answer, and [] means "measured, nothing": the basket has no
//               row in any UF under the active axes.
// `rows` and `priceBase` are null until the response lands: unknown, never empty. A banco
// with no geo grain asks nothing and answers "nothing" (rows []), as municipioYearly does.
//
// Until v1.108.2 this returned the bare rows — null in flight AND after every retry failed —
// and applyFilters read null as "still coming": a basket narrowed together with a UF subset
// held VALOR TOTAL at "…" for good when the cube failed, and an EMPTY cube read the same way
// (its `length` was the "loaded" test), so a measured "nothing" never stopped loading either.
//
// `priceBase` is the month the cube's corrected values are at (v1.105.0; null for a nominal
// convention). It had its own accessor, window.geoYearlyPriceBase, reading the same key; it
// now travels in this object, so the rows on screen, the month they are at and whether they
// arrived at all are read off ONE response by construction. The cube reads the same
// pre-aggregated tables as the snapshot, but in a request cached on its own: across a build
// the two can come back at different months, and window.PriceBaseSkewNote says so.
window.geoYearly = function geoYearly(bancoId, summary) {
  const key = geoYearlyRequest(bancoId, summary);
  if (!key) return { rows: [], priceBase: null, loading: false, loadError: null };
  const data = get(key);
  if (data) {
    return {
      rows: basketGridRows(bancoId, data, summary),
      priceBase: data.priceBase || null,
      loading: false,
      loadError: null,
    };
  }
  const loadError = errorOf(key);
  return { rows: null, priceBase: null, loading: !loadError, loadError };
};

// The basket cube's rows, with the banco's rule for a missing row or family
// (decorate.applyOperationCensus, the one the snapshot's grids get). In COMEX, the single zero
// rule over the BASKET's codes (data contract §3.9): a UF-year inside the basket's period with no
// row is 0, a family is 0 inside its own period (a basket of soja and a timber code that stopped in
// 2016 reads no m³ from 2017 on, not 0 m³), and a cell a hidden code of a basket agrupamento holds
// stays absent. A survey's basket reads a missing family absent.
// The rule travels in the snapshot, which may land after the cube, so the memo is per response AND
// per snapshot: every render gets the same array, and a snapshot that arrives recomputes it once.
const basketGrids = new WeakMap();
function basketGridRows(bancoId, data, summary) {
  if (!Array.isArray(data.ufYearly)) return [];
  const store = window.dataStore || {};
  const snap = store.get ? store.get(bancoId) : null;
  const memo = basketGrids.get(data);
  if (memo && memo.snap === snap) return memo.rows;
  const ctx = window.censusContext
    ? window.censusContext(bancoId, snap, {
      codes: summary && Array.isArray(summary.basket) ? summary.basket : null,
      flow: store.flow ? store.flow() : 'all',
    })
    : null;
  const rows = window.applyOperationCensus(bancoId, [data.ufYearly], ctx)[0];
  basketGrids.set(data, { snap, rows });
  return rows;
}

// The per-UF product series under the single zero rule of COMEX: each code's zeros in its own
// period (decorate.censusProductSeries), memoized like the basket cube's rows.
const productSeriesByUf = new WeakMap();
function productSeriesUnderRule(bancoId, data, series) {
  const store = window.dataStore || {};
  const snap = store.get ? store.get(bancoId) : null;
  const memo = productSeriesByUf.get(data);
  if (memo && memo.snap === snap) return memo.series;
  const ctx = window.censusContext ? window.censusContext(bancoId, snap) : null;
  const out = ctx && window.censusProductSeries
    ? window.censusProductSeries(series, ctx.rule, ctx)
    : series;
  productSeriesByUf.set(data, { snap, series: out });
  return out;
}

// The basket cube's cache key, with its fetch ensured — null for a banco with no geo grain, and
// for an empty basket, which has no row anywhere (basketIsEmpty).
function geoYearlyRequest(bancoId, summary) {
  const b = window.bancoById && window.bancoById(bancoId);
  if (!b || !(b.provides || []).includes('geo')) return null;
  if (basketIsEmpty(summary)) return null;
  const conv = window.dataStore && window.dataStore.conv
    ? window.dataStore.conv()
    : { currency: 'BRL', correction: 'Nominal' };
  // Flow (export/import) is a SERVER-SIDE filter (the trade marts are pre-aggregated
  // over flow), so it belongs in the cube's cache key + request exactly like the
  // snapshot's — without it a COMEX basket renders all-flows VALOR TOTAL/map while
  // the rest of the app is flow-filtered. 'all'/absent → omitted (sum every flow).
  const codes = filterCodes(summary); // undefined = all products; comma list otherwise
  const ax = activeAxisParams();
  const key = `geoYearly:${bancoId}:${conv.currency}|${conv.correction}|${axisKey(ax)}:${codes ?? '*'}`;
  ensure(
    key,
    () => `${API}/geo-yearly?${qs({
      banco: bancoId,
      codes,
      currency: conv.currency,
      correction: conv.correction,
      ...ax,
    })}`,
  );
  return key;
}

// ── per-product series summed over the selected UFs (v1.108.3) ────────────────
// The snapshot's productTS is NATIONAL: its mart has a UF grain and the snapshot sums it
// away. Under a whole-UF filter every per-product number on screen (the compositions,
// Perfil do produto, Comparativo, Concentração, Rebanho, the per-product file) was Brazil's,
// under a chip saying "1 UF": Pará's Leite stacked at R$ 90 bi beside a Pará total of
// R$ 1,6 bi. /api/product-ts answers the same series for the selected UFs only — same mart,
// value column and axes, every product, the whole history — so applyFilters swaps it in for
// the snapshot's and slices basket and period the same way. Neither is in the key.
//
// Returns the read's STATE, in productBreakdownOf's four-state shape:
//   { productTS, priceBase, loading, loadError, unavailable }
//   loading     — in flight, or a transient failure being retried (errorOf stays null until
//                 MAX_ATTEMPTS, on purpose);
//   loadError   — every retry failed;
//   unavailable — the banco has no UF grain, or the API says it has no reader: nothing
//                 was measured;
//   none of them — `productTS` IS the answer, and {} means "measured: no product in these UFs".
// `productTS` is null until the response lands: unknown, never empty.
//
// Only for a UF SELECTION: `states` absent (every UF) returns null — the snapshot's series
// is that answer. An EMPTY selection asks nothing and answers nothing ({}): no UF chosen is no
// row, and the API would refuse the list anyway — an empty list reads as "no filter" there.
window.productTSByUf = function productTSByUf(bancoId, summary) {
  if (!summary || !Array.isArray(summary.states)) return null;
  const b = window.bancoById && window.bancoById(bancoId);
  if (!b || !(b.provides || []).includes('geo')) {
    return { productTS: null, priceBase: null, loading: false, loadError: null, unavailable: true };
  }
  if (!summary.states.length) {
    return { productTS: {}, priceBase: null, loading: false, loadError: null, unavailable: false };
  }
  const conv = window.dataStore && window.dataStore.conv
    ? window.dataStore.conv()
    : { currency: 'BRL', correction: 'Nominal' };
  const ax = activeAxisParams();
  // Sorted, so one set of UFs is one cache entry whatever order it was picked in.
  const ufs = [...summary.states].sort().join(',');
  const key = `productTSByUf:${bancoId}:${conv.currency}|${conv.correction}|${axisKey(ax)}:${ufs}`;
  ensure(
    key,
    () => `${API}/product-ts?${qs({
      banco: bancoId,
      states: ufs,
      currency: conv.currency,
      correction: conv.correction,
      ...ax,
    })}`,
  );
  const data = get(key);
  if (data) {
    const unavailable = data.available === false;
    const series = data.productTS && typeof data.productTS === 'object' ? data.productTS : {};
    return {
      productTS: unavailable ? null : productSeriesUnderRule(bancoId, data, series),
      priceBase: data.priceBase || null,
      loading: false,
      loadError: null,
      unavailable,
    };
  }
  const loadError = errorOf(key);
  return { productTS: null, priceBase: null, loading: !loadError, loadError, unavailable: false };
};

// ── IBGE municipal mesh universe (sub-UF + município cascade) ──────────────────
// One-shot fetch of every município → UF + grande região + BOTH sub-UF divisions
// (classic meso/micro, 2017 intermediária/imediata). Banco-agnostic + static, so it
// has no convention/basket in its key — fetched once and cached. Backs the geo
// cascade's sub-UF + município option lists AND the cityCode→ancestry map that
// dataFilters uses to roll the município cube up to the selected level.
//
// Returns the read's STATE, in the shape productBreakdownOf established (v1.107.0):
//   { municipios, loading, loadError }
//   loading   — in flight, or a transient failure being retried (errorOf stays null until
//               MAX_ATTEMPTS, on purpose);
//   loadError — every retry failed;
//   neither   — `municipios` IS the answer, and an empty list is the only "no município".
// `municipios` is null until the response lands: unknown, never empty. Until v1.108.1
// window.geoMesh returned null both in flight and after a failure, so a failed mesh left
// the sub-UF selector and Perfil do território on "carregando municípios…" forever.
window.geoMeshState = function geoMeshState() {
  const key = 'geoMesh';
  ensure(key, () => `${API}/geo-mesh`);
  const data = get(key);
  if (data) {
    return {
      municipios: Array.isArray(data.municipios) ? data.municipios : [],
      loading: false,
      loadError: null,
    };
  }
  const loadError = errorOf(key);
  return { municipios: null, loading: !loadError, loadError };
};

// The mesh as a LOOKUP (cityCode → name, UF, ancestry): the list, or null while it is not
// here — loading and failed alike. Fine for a label that falls back to the code; anything
// that TELLS the researcher about the mesh (a selector, a loading or empty note) reads
// window.geoMeshState, which says which of the two it is.
window.geoMesh = function geoMesh() {
  return window.geoMeshState().municipios;
};

// COMTRADE país reporter + país parceiro universes (código M49 + ISO-A3 + nome pt-BR).
// Banco-agnostic + static (one DISTINCT over the mart), so no convention/basket in its key —
// fetched once and cached, like geoMesh. Backs the two country multi-selects in the filter
// menu. Returns { reporters, partners } (arrays of {code, iso, name}) or null until it lands.
window.comtradeCountries = function comtradeCountries() {
  const key = 'comtradeCountries';
  ensure(key, () => `${API}/countries?banco=un_comtrade`);
  const data = get(key);
  return data && Array.isArray(data.reporters) ? data : null;
};

// Basket-scoped per-(município, year) cube — the FINEST geography grain. Mirrors
// window.geoYearly (keyed by banco + convention + basket), but at município grain so
// the client can roll it up to whichever sub-UF level is active (via geoMesh). No
// flow (production bancos have none).
// `years` (optional) narrows the cube to a closed [y0, y1] window. The city set is
// the primary cost control, but it stops helping exactly where the municipal
// choropleth needs it most: a whole-UF map is ONE year over hundreds of cities. Left
// out, that request pulls every year (measured over all 5570: 153.634 rows / 16,9 MB
// / 28 s, against ~3.400 rows for a single year). Absent = full history, so the
// existing sub-UF callers — which DO want the whole series for the heatmap — are
// unchanged. It is part of the cache key, so the one-year map and the full-history
// heatmap coexist instead of evicting each other.
//
// Returns the cube's STATE, in the shape productBreakdownOf established (v1.107.0):
//   { rows, priceBase, loading, loadError }
//   loading   — in flight, or a transient failure being retried;
//   loadError — every retry failed;
//   neither   — `rows` IS the answer, and [] means "measured, nothing": the selected
//               municípios record none of the basket in the window (an empty array is
//               also what the BFF returns for a banco with no município grain).
// `rows` and `priceBase` are null until the response lands: unknown, never empty. Until
// v1.108.1 this returned the bare rows — null in flight AND after a failure — so the
// screens could not tell "still coming" from "never coming": Perfil do território said
// "Sem série" while the cube loaded, and a failure read as loading forever.
//
// `priceBase` is the month the cube's corrected values are at (v1.105.0; null for a nominal
// convention). It used to have its own accessor, window.municipioYearlyPriceBase, reading the
// same key; it now travels in this object, so the rows on screen, the month they are at and
// whether they arrived at all are read off ONE response by construction. The cube reads the
// analytical base directly while the snapshot reads the pre-aggregated tables: across a build
// the two can be at different months, and window.PriceBaseSkewNote is how the screen says so.
//
// No city set asks nothing and answers "nothing", the answer productsByMunicipio gives. A
// caller whose set is empty only because the IBGE mesh has not arrived must say "loading"
// itself — only it knows why its set is empty.
window.municipioYearly = function municipioYearly(bancoId, summary, cityCodes, years) {
  const key = municipioYearlyRequest(bancoId, summary, cityCodes, years);
  if (!key) return { rows: [], priceBase: null, loading: false, loadError: null };
  const data = get(key);
  if (data) {
    return {
      rows: Array.isArray(data.municipioYearly) ? data.municipioYearly : [],
      priceBase: data.priceBase || null,
      loading: false,
      loadError: null,
    };
  }
  const loadError = errorOf(key);
  return { rows: null, priceBase: null, loading: !loadError, loadError };
};

// The cube's cache key, with its fetch ensured — null when there is nothing to fetch: no geo
// grain, no city, or an empty basket (basketIsEmpty).
function municipioYearlyRequest(bancoId, summary, cityCodes, years) {
  const b = window.bancoById && window.bancoById(bancoId);
  if (!b || !(b.provides || []).includes('geo')) return null;
  if (basketIsEmpty(summary)) return null;
  const conv = window.dataStore && window.dataStore.conv
    ? window.dataStore.conv()
    : { currency: 'BRL', correction: 'Nominal' };
  const codes = filterCodes(summary); // undefined = all products; comma list otherwise
  // INVARIANT (DATA-4): flow is deliberately omitted from the key AND the request below
  // because the município cube is only ever reached for a geo banco (the `provides` guard
  // above), and the geo (IBGE production) bancos have NO flow dimension. If a flow-bearing
  // source ever gains a município grain, ADD flow to BOTH the key and the request here —
  // otherwise this would silently serve all-flows totals under a flow-filtered app (the
  // exact bug window.geoYearly's flow-key prevents).
  // cityCodes = the município code set of the active sub-UF/município selection
  // (resolved client-side from the mesh), scoping the Gold scan to those cities. The
  // cube is ALWAYS city-scoped — with no city set there is nothing to fetch.
  if (!cityCodes || !cityCodes.length) return null;
  // The set can be hundreds of codes, so POST it in the body — a GET query string
  // would overflow gunicorn's request-line limit (~4 KB → HTTP 414) for a broad sub-UF
  // selection. The cache key still carries the full list (an in-memory Map key, not a
  // URL → no length limit), so distinct selections never collide.
  const y0 = years && years[0] != null ? years[0] : undefined;
  const y1 = years && years[1] != null ? years[1] : undefined;
  const ax = activeAxisParams();
  const key = `municipioYearly:${bancoId}:${conv.currency}|${conv.correction}|${axisKey(ax)}:${codes ?? '*'}:${y0 ?? '*'}-${y1 ?? '*'}:${cityCodes.join(',')}`;
  ensure(key, () => [
    `${API}/municipio-yearly?${qs({
      banco: bancoId,
      codes,
      currency: conv.currency,
      correction: conv.correction,
      y0,
      y1,
      ...ax,
    })}`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cityCodes }) },
  ]);
  return key;
}

// ── cross-source comparable series ────────────────────────────────────────────
window.crossSeries = function crossSeries(bancoId, metricId, opts = {}) {
  const { y0, y1, states } = opts;
  // states = origin-UF array (cross-source per-UF scoping); undefined/empty = national.
  // Only the UF-capable bancos (IBGE PEVS, MDIC COMEX) honour it server-side.
  const st = states && states.length ? states.join(',') : undefined;
  const key = `cross:series:${bancoId}:${metricId}:${y0 ?? ''}:${y1 ?? ''}:${st ?? ''}`;
  ensure(key, () => `${API}/cross/series?${qs({ banco: bancoId, metric: metricId, y0, y1, states: st })}`);
  // bancoMeta/metricMeta are registry objects (bancos.js) joined client-side —
  // the contract (SeriesResult) carries them, and the view reads bancoMeta.short.
  const bancoMeta = window.bancoById ? window.bancoById(bancoId) : null;
  const metricMeta = window.metricById ? window.metricById(bancoId, metricId) : null;
  const data = get(key);
  if (data) return { ...data, bancoMeta, metricMeta, loading: false };
  return {
    banco: bancoId,
    metric: metricId,
    key: `${bancoId}:${metricId}`,
    bancoMeta,
    metricMeta,
    label: (metricMeta && metricMeta.label) || '',
    unit: '',
    family: (metricMeta && metricMeta.family) || '',
    preview: false, // real data, just loading — not a demo (no PreviewBanner)
    // On its way (in flight, or a failure being retried): the view says it is reading, and
    // reads nothing off this shell (v1.108.42). Not `!loadError`, as the other shells infer it:
    // the BFF ANSWERS null for a banco with no served span, a measurement that must not read
    // as loading forever. Until v1.108.42 the view took the in-flight shell for data: "Não há
    // ano em que todas as séries tenham medida", and a ratio panel "em [unidade vazia]".
    loading: isPending(key),
    loadError: errorOf(key), // a settled fetch failure → the view shows LoadErrorNote, not "no overlap"
    // The banco's served span until the series lands with its own ([0, 0] = not known yet).
    coverage: servedCoverage(bancoId) || [0, 0],
    points: [],
  };
};

// The served year span of a banco, [first, last]: /api/source-meta, the gold_source_metadata
// row the BFF also windows /api/cross/series with (seam_base.banco_coverage). null until the
// read resolves, and for a banco with no Gold row (or whose read failed).
function servedCoverage(bancoId) {
  const meta = window.dataStore && window.dataStore.meta ? window.dataStore.meta(bancoId) : null;
  const c = meta && meta.coverage;
  return c && Number.isFinite(c.yearStart) && Number.isFinite(c.yearEnd) ? [c.yearStart, c.yearEnd] : null;
}

// Comparable window = intersection of the SERVED coverage of the selected series' bancos.
// Until v1.108.42 it intersected a literal `years` pair per metric in bancos.js, and the
// literals froze where they were typed: the default landing (PEVS × COMEX) closed at 2024
// with 2025 complete on both sides, and the BFF's own copy disagreed (COMTRADE 1989–2024
// there, 2000–2025 here). Both sides now read gold_source_metadata, so the window moves
// with the data. Returns { y0, y1, union, pending }:
//   pending — a selected banco's coverage has not arrived: y0/y1/union are null and the view
//             waits. A guessed window would draw the wrong years and fetch every series twice.
//   y0/y1 null and not pending — no selected banco has a served span (no Gold row, or the
//             read failed): there is no window to compare over, and the view says so.
//   A partial latest year (COMEX, month by month) stays in the window: the view marks it.
//   Disjoint spans (an empty intersection) fall back to the union, as before.
window.crossCommonWindow = function crossCommonWindow(refs = []) {
  const ds = window.dataStore;
  const ids = [...new Set(refs.map((r) => r.b || r.banco).filter(Boolean))];
  // main.jsx loads every visible banco's provenance at startup; this covers a banco outside
  // that list (a link to one the sidebar hides). loadMeta dedupes, as the snapshot reads do.
  if (ds && ds.hasMeta && ds.loadMeta) ids.forEach((id) => { if (!ds.hasMeta(id)) ds.loadMeta(id); });
  if (ds && ds.hasMeta && ids.some((id) => !ds.hasMeta(id))) {
    return { y0: null, y1: null, union: null, pending: true };
  }
  const covs = ids.map(servedCoverage).filter(Boolean);
  if (!covs.length) return { y0: null, y1: null, union: null, pending: false };
  const y0 = Math.max(...covs.map((c) => c[0]));
  const y1 = Math.min(...covs.map((c) => c[1]));
  const union = [Math.min(...covs.map((c) => c[0])), Math.max(...covs.map((c) => c[1]))];
  return y0 <= y1
    ? { y0, y1, union, pending: false }
    : { y0: union[0], y1: union[1], union, pending: false };
};

// ── crosswalk commodity catalog (the multi-source pickers' option universe) ───
// The cross/* analytics are keyed by the crosswalk agrupamento_id SLUG (not a PEVS
// product code), so their commodity picker must offer slugs. /api/catalog returns
// { agrupamento_id -> {id, name, pevs[], comex[], comtrade[]} }; we flatten it to a
// sorted [{ code: <slug>, name }] list (sync-over-async like the analytics below —
// reads the cache, kicks the fetch on a miss, returns [] until it lands).
// PEVS physical-unit family normalized pt-BR -> the English keys the views use
// (METRIC_FAMILIES / dataFilters key on 'mass'/'volume'). null = no single PEVS
// family (mixed, or a COMEX/COMTRADE-only commodity) -> family-gated pickers skip it.
const CATALOG_FAMILY_JS = { massa: 'mass', volume: 'volume' };
window.agrupamentoCatalog = function agrupamentoCatalog() {
  const key = 'cross:catalog';
  ensure(key, () => `${API}/catalog`);
  const data = get(key);
  if (!data) return [];
  return Object.values(data)
    .map((c) => ({
      code: c.id,
      name: c.name,
      family: c.family ? CATALOG_FAMILY_JS[c.family] || c.family : null,
      // Has a customs side? The cross views that divide by exported weight need to
      // know: since v1.58.0 the family gate reads BOTH production surveys, and
      // PAM-only agrupamentos (café, cana-de-açúcar) have no NCM in the cross. (Abacaxi
      // was a third until v1.100.0, when it got an NCM; as it is COUNTED, it does not pass the
      // mass gate anyway.)
      // They STAY in the list — hiding would be invisible filtering, and the researcher
      // looking for café must be able to find it and read the reason — but they do not serve as a default.
      hasCustoms: (c.comex || []).length > 0,
      // Has a side in UN Comtrade? Mercado mundial and Espelho comercial read both sides
      // of trade, and the server returns the empty series when one of them is missing (never the
      // total of all produtos). Açaí and cupuaçu have an NCM and no HS code: without this
      // flag the screen showed "—" and blank charts, without saying what is missing.
      hasComtrade: (c.comtrade || []).length > 0,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
};

// ── cross-source analytics (crosswalk-joined) ─────────────────────────────────
const crossAnalytic = (name, path, shell) =>
  function (agrupamentoId, states) {
    // states = origin-UF array (per-UF scoping for price-spread / value-added);
    // undefined/empty = national. The COMEX/PEVS sides honour it server-side.
    const st = states && states.length ? states.join(',') : undefined;
    const key = `cross:${name}:${agrupamentoId || '*'}:${st ?? ''}`;
    ensure(key, () => `${API}/cross/${path}?${qs({ commodity: agrupamentoId, states: st })}`);
    // A settled fetch failure carries loadError so the view shows LoadErrorNote instead
    // of rendering the empty shell as a legitimate "nenhum dado" result.
    return get(key) || { ...shell, loadError: errorOf(key) };
  };

// Loading shells use preview:false — the data IS real, just not arrived yet (so
// no "demonstração" banner flashes). Empty arrays render empty charts until the
// resource resolves and the gate re-renders with real data.

// Export coefficient feeds data.byUf straight into BrazilTileMap, which positions
// each tile by col/row — coords the /api deliberately omits (the views own UF_DATA).
// Like productivityData.byUF and snapshot.ufData, the rows MUST be decorated here
// or every tile lands at undefined·64 = NaN and the 27-UF map renders blank. Wrap
// the raw crossAnalytic producer so the decoration is applied to BOTH the resolved
// payload and the loading shell (no-op on []), keeping the contract's `byUf` key.
const _exportCoefRaw = crossAnalytic('export-coef', 'export-coef', {
  preview: false, unit: 'mil t', byUf: [], national: {}, timeseries: [], states: [],
});
// `states` scopes BOTH sides of the ratio server-side (PEVS production AND COMEX
// exports) — narrowing only one would divide a state's output by the whole
// country's exports and silently deflate the coefficient.
window.exportCoefficient = function exportCoefficient(agrupamentoId, states) {
  const data = _exportCoefRaw(agrupamentoId, states);
  return { ...data, byUf: decorateUfRows(data.byUf) };
};
window.marketShare = crossAnalytic('market-share', 'market-share', {
  preview: false, unit: 'US$ bi', series: [], byProduct: [],
});
window.priceSpread = crossAnalytic('price-spread', 'price-spread', {
  preview: false, unit: 'US$/kg', series: [],
});
window.tradeMirror = crossAnalytic('mirror', 'mirror', {
  preview: false, unit: 'US$ bi', series: [], discrepancy: [],
});
window.valueAddedAnalysis = crossAnalytic('value-added', 'value-added', {
  preview: false, years: [], levels: [],
  byLevel: {}, byLevelWeight: {}, byLevelPrice: {},
  series: [], premium: 0, predominant: null, nCodes: 0,
});

// ── data-blocked producers (no upstream source — honest preview shells) ───────
// chainBalance needs SEFAZ inter-UF flows; harvestShipmentLag needs MONTHLY PEVS
// (annual-only). The views render their blocked-source banner.
// The MEASURES come out `null`, not 0. The banner already says the perspectiva is a demonstration, but
// "Produção = 0 mil t" and "Exportado = 0,0%" read as a measurement — a zero is an
// assertion, and here there is not even a source to assert from. With null, numBR/pctBR yield '—' and the
// screen says what is true: there is no number because there is no data. The LISTS stay empty
// (a nonexistent series is an empty series, not a series of nulls).
window.chainBalance = function chainBalance(_code, year) {
  return {
    preview: true, unit: 'mil t', year: year || 2024,
    produced: null, exported: null, internal: null, domestic: null,
    expFrac: null, intFrac: null, domFrac: null,
    worldShare: null, worldTotal: null, exportUsd: null,
    sankey: { nodes: [], links: [] },
  };
};
window.harvestShipmentLag = function harvestShipmentLag() {
  return {
    preview: true, months: [], production: [], shipments: [],
    peakHarvest: null, peakShip: null, lagMonths: null, corrAtLag: null, lagProfile: [],
  };
};
// market-nature is EDIT-DRIVEN: COMTRADE value summed by the economic purpose
// (consumo/processamento) the researcher assigns to each (customs procedure × flow) pair in
// the "Tipo de Mercado" matrix (dim_flow_market_scd2), carried as serving_comtrade_annual.
// market_nature. Empty series when the recorte has no classified pair — the view guards
// that with an honest empty state (no synthetic fallback).
window.marketNatureAnalysis = crossAnalytic('market-nature', 'market-nature', {
  preview: false, years: [], series: [], latest: {},
});

// ── trade adapters (flow / partner / monthly) — resource-backed, COMEX/COMTRADE ─
// The banco's dimension labels (originLabel/destLabel/flowLabel) come from the
// registry (bancoDim) client-side; the API supplies the data.
// The origin-UF (`states`) filter narrows the COMEX flow/partner readers; for a
// country-origin banco (COMTRADE) it cannot apply, so the producer drops the param
// and surfaces an honest `notApplicable.states` note (mirrors productivityData's
// basket handling) instead of sending a filter the grain would ignore.
const ufNote = (bancoId, summary, applies) =>
  ufFilterActive(summary) && !applies
    ? { states: 'O filtro de UF de origem não se aplica a este banco — a origem é um país, não uma UF.' }
    : undefined;

window.flowData = function flowData(bancoId, summary) {
  const codes = filterCodes(summary);
  const y0 = filterYear(summary && summary.startDate);
  const y1 = filterYear(summary && summary.endDate);
  const applies = bancoOriginIsUf(bancoId);
  // Only send the UF filter where the origin is a Brazilian UF (COMEX); for a
  // country origin it is not-applicable, so omit it (and note it below).
  const states = applies ? filterStates(summary) : undefined;
  const notApplicable = ufNote(bancoId, summary, applies);
  const ax = activeAxisParams();
  // currency × correction pick the summed column server-side (as in partnerData below),
  // so they belong in the request AND the cache key — until v1.77.0 the Sankey was
  // nominal US$ under any convention.
  const conv = window.dataStore && window.dataStore.conv
    ? window.dataStore.conv()
    : { currency: 'BRL', correction: 'Nominal' };
  const dim = (d) => (window.bancoDim ? window.bancoDim(bancoId, d) : {});
  const labels = {
    originLabel: dim('origin').label || 'Origem',
    destLabel: dim('dest').label || 'Destino',
  };
  const unit = (window.CURRENCY_FX && window.CURRENCY_FX[conv.currency] || {}).symbol || conv.currency;
  // No product, no route: nothing to ask (basketIsEmpty).
  if (basketIsEmpty(summary)) {
    return { preview: false, unit, ...labels, notApplicable, nodes: [], links: [], loadError: null };
  }
  const key = `trade:flow:${bancoId}:${conv.currency}|${conv.correction}:${filterSig(summary)}:${countrySig(summary)}:${axisKey(ax)}`;
  ensure(key, () =>
    `${API}/flow?${qs({
      banco: bancoId, codes, states, y0, y1,
      currency: conv.currency, correction: conv.correction,
      reporters: filterReporters(summary), partners: filterPartners(summary), ...ax,
    })}`);
  const data = get(key);
  return data
    ? { ...data, ...labels, notApplicable }
    : { preview: false, unit, ...labels, notApplicable, nodes: [], links: [], loadError: errorOf(key) };
};
window.partnerData = function partnerData(bancoId, summary, metric) {
  const codes = filterCodes(summary);
  const y0 = filterYear(summary && summary.startDate);
  const y1 = filterYear(summary && summary.endDate);
  const applies = bancoOriginIsUf(bancoId);
  const states = applies ? filterStates(summary) : undefined;
  const notApplicable = ufNote(bancoId, summary, applies);
  // metric ∈ value|weight|price → the server-side ranking dimension (Capital /
  // Volume / Preço médio). It is part of the cache key so switching the metric
  // re-ranks server-side rather than re-sorting a value-ranked page (which would
  // drop niche high-price buyers — see serving/sql.trade_by_partner).
  const m = metric || 'value';
  const ax = activeAxisParams();
  // currency × correction pick the value column server-side (the same resolver as
  // /snapshot), so they belong in the request AND the cache key. Until v1.77.0 this
  // producer sent neither: the ranking was always nominal US$ while the conventions strip
  // claimed "IPCA" — and in a historical ranking the correction can reorder the countries.
  const conv = window.dataStore && window.dataStore.conv
    ? window.dataStore.conv()
    : { currency: 'BRL', correction: 'Nominal' };
  const flowLabel = (window.bancoDim && window.bancoDim(bancoId, 'partner').label) || 'Parceiro';
  const unit = (window.CURRENCY_FX && window.CURRENCY_FX[conv.currency] || {}).symbol || conv.currency;
  // No product, no partner: nothing to ask (basketIsEmpty).
  if (basketIsEmpty(summary)) {
    return { preview: false, flowLabel, unit, notApplicable, partners: [], loadError: null };
  }
  const key = `trade:partners:${bancoId}:${m}:${conv.currency}|${conv.correction}:${filterSig(summary)}:${countrySig(summary)}:${axisKey(ax)}`;
  ensure(key, () =>
    `${API}/partners?${qs({
      banco: bancoId, codes, states, y0, y1, metric: m,
      currency: conv.currency, correction: conv.correction,
      reporters: filterReporters(summary), partners: filterPartners(summary), ...ax,
    })}`);
  const data = get(key);
  return data
    ? { ...data, flowLabel, notApplicable }
    : { preview: false, flowLabel, unit, notApplicable, partners: [], loadError: errorOf(key) };
};

// The shell both per-product breakdowns return. FOUR states, kept apart because only one
// of them is a measurement (absence is not zero):
//   loading     — the request is in flight, or a transient failure is being retried
//                 (errorOf stays null until MAX_ATTEMPTS, on purpose);
//   loadError   — every retry failed;
//   unavailable — the API answered that this banco has no per-product reader at this grain
//                 (`available: false`): nothing was measured;
//   none of them — `products` IS the answer, and an empty list means "measured, nothing".
// Until v1.107.0 the first three all came back as `{ products: [] }`, and Perfil do
// território printed "Sem produtos registrados" while the request was still on its way —
// and, for PAM and PPM at UF level, for a reader that did not exist.
//
// `...data` is spread, not picked: the payload may carry fields this shell does not name
// (and a screen reads them straight off the breakdown).
function productBreakdownOf(key) {
  const data = get(key);
  if (data) {
    return {
      ...data,
      products: Array.isArray(data.products) ? data.products : [],
      loading: false,
      unavailable: data.available === false,
      loadError: null,
    };
  }
  const loadError = errorOf(key);
  return { products: [], loading: !loadError, unavailable: false, loadError };
}

// Per-product ranking WITHIN the selected UF(s) — the "Base de dados" per-UF
// product breakdown (inverse of ViewProductProfile's "onde X é produzido"). The
// backend returns [] unless a UF is selected; currency/correction pick the
// deflated value column server-side (same as /snapshot), so the conv is part of
// the cache key.
window.productsByUf = function productsByUf(bancoId, summary, conv) {
  // No product selected is "measured, nothing": no request (basketIsEmpty).
  if (basketIsEmpty(summary)) {
    return { products: [], loading: false, unavailable: false, loadError: null };
  }
  const codes = filterCodes(summary);
  const states = filterStates(summary);
  const y0 = filterYear(summary && summary.startDate);
  const y1 = filterYear(summary && summary.endDate);
  const currency = conv && conv.currency;
  const correction = conv && conv.correction;
  const ax = activeAxisParams();
  const key = `pbu:${bancoId}:${filterSig(summary)}:${currency || ''}:${correction || ''}:${axisKey(ax)}`;
  ensure(key, () => `${API}/products-by-uf?${qs({ banco: bancoId, codes, states, y0, y1, currency, correction, ...ax })}`);
  return productBreakdownOf(key);
};
// Per-product breakdown WITHIN a município selection — the território profile's
// município counterpart to productsByUf. The município cube groups by city and sums
// the products away, so it can draw a place's trajectory but never name what is
// behind it; this fills exactly that gap, on the SAME value basis.
//
// POST for the same reason municipioYearly is POST: the city set can be hundreds of
// codes and would overflow gunicorn's ~4 KB request line (HTTP 414). The cache key
// still carries the full list (a Map key, no length limit), so selections never
// collide. Always city-scoped — with no city set there is nothing to fetch (and the
// backend would refuse anyway, since this reads Gold directly). An empty set of
// municípios produces nothing, and that is the answer returned; a caller whose set is
// empty only because the IBGE mesh has not arrived yet must say "loading" itself —
// Perfil do território does, since only it knows why its set is empty.
window.productsByMunicipio = function productsByMunicipio(bancoId, summary, conv, cityCodes) {
  // No city, or no product selected (basketIsEmpty): "measured, nothing", with no request.
  if (!cityCodes || !cityCodes.length || basketIsEmpty(summary)) {
    return { products: [], loading: false, unavailable: false, loadError: null };
  }
  const codes = filterCodes(summary);
  const y0 = filterYear(summary && summary.startDate);
  const y1 = filterYear(summary && summary.endDate);
  const currency = conv && conv.currency;
  const correction = conv && conv.correction;
  const ax = activeAxisParams();
  const key = `pbm:${bancoId}:${codes ?? '*'}:${y0 ?? '*'}-${y1 ?? '*'}:${currency || ''}|${correction || ''}|${axisKey(ax)}:${cityCodes.join(',')}`;
  ensure(key, () => [
    `${API}/products-by-municipio?${qs({ banco: bancoId, codes, currency, correction, y0, y1, ...ax })}`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cityCodes }) },
  ]);
  return productBreakdownOf(key);
};

window.monthlyData = function monthlyData(bancoId, summary) {
  const codes = filterCodes(summary);
  const states = filterStates(summary);
  const y0 = filterYear(summary && summary.startDate);
  const y1 = filterYear(summary && summary.endDate);
  // The seasonality mart now KEEPS state_acronym in its grain (P6), so the UF
  // (`states`) filter narrows the seasonal profile to one origin state — send it.
  const ax = activeAxisParams();
  // currency × correction pick the summed column server-side (as in flowData and
  // partnerData), so they belong in the request AND the cache key — until v1.77.0 the
  // seasonality view was nominal US$ under any convention.
  const conv = window.dataStore && window.dataStore.conv
    ? window.dataStore.conv()
    : { currency: 'BRL', correction: 'Nominal' };
  const shell = (loadError) => ({
    preview: false,
    loadError,
    unit: (window.CURRENCY_FX && window.CURRENCY_FX[conv.currency] || {}).symbol || conv.currency,
    weightUnit: 'mil t',
    years: [],
    months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    matrix: {},
    // 12 zeros (not []) so the view's peak/low/amplitude math survives the
    // loading render; real values replace it when the fetch resolves.
    monthlyAvg: new Array(12).fill(0),
    weightMatrix: {},
    weightMonthlyAvg: new Array(12).fill(0),
    series: [],
  });
  // No product, no month: nothing to ask (basketIsEmpty).
  if (basketIsEmpty(summary)) return shell(null);
  const key = `trade:monthly:${bancoId}:${conv.currency}|${conv.correction}:${filterSig(summary)}:${axisKey(ax)}`;
  ensure(key, () => `${API}/monthly?${qs({
    banco: bancoId, codes, states, y0, y1,
    currency: conv.currency, correction: conv.correction, ...ax,
  })}`);
  const data = get(key);
  return data ? { ...data } : shell(errorOf(key));
};
// The crop list of each banco, as the last read of it brought back. The list is a property of
// the BANCO — the seam reads it from the banco's product list, whatever the window or the UFs
// (seam.productivity) — so it stands for the next read of the same banco while that one is on
// its way. Without it the shell had no crop at all: a click on a chip emptied the selector, and
// the titles read " · produtividade nacional" and "Onde  rende mais" until the series arrived
// (v1.108.26).
const PRODUCTIVITY_CROPS = new Map();

// PAM área × rendimento (backs ViewProductivity). Resource-backed: fetches the
// real /api/productivity (production ÷ harvested area → yield kg/ha, server-side)
// for the selected crop. The router only renders this view for a yield-capable
// banco (IBGE PAM), so the empty shell below is just the brief loading frame —
// the view renders empty charts until the resource resolves with real data.
window.productivityData = function productivityData(bancoId, crop, summary) {
  // Period (year window) scopes the yield/area series + the latest-year geography.
  // The FilterMenu product BASKET does NOT apply here: this view picks its own crop
  // (the chip selector above), so a basket selection cannot narrow it — surface
  // that honestly via `notApplicable` instead of silently ignoring it.
  const y0 = filterYear(summary && summary.startDate);
  const y1 = filterYear(summary && summary.endDate);
  const states = filterStates(summary);
  const basketActive = !!(summary && summary.basket != null);
  const notApplicable = basketActive
    ? { basket: 'A cesta de produtos não se aplica aqui — escolha a lavoura no seletor acima.' }
    : undefined;
  // `states` DOES apply here (unlike the basket): the PAM mart is UF-grained. It is
  // part of the key because it changes the numbers — yield is a ratio, so the
  // "national" series returned is the SELECTED states' series, and the view relabels
  // it from the `states` the payload echoes back.
  const key = `productivity:${bancoId}:${crop || 'default'}:${y0 ?? ''}|${y1 ?? ''}|${states ?? '*'}`;
  ensure(
    key,
    () => `${API}/productivity?${qs({ banco: bancoId, crop: crop || undefined, y0, y1, states })}`,
  );
  const data = get(key);
  if (!data) {
    // The frame of a read on its way (or failed): `loading` tells the view which, and the
    // rate is absent. `yieldCagr: 0` read "CAGR +0,0%" beside "0 kg/ha · 0 vs. 0" until the
    // series arrived (v1.108.25).
    const loadError = errorOf(key);
    // The crop this read will bring, from the banco's remembered list: the one asked for, or,
    // with none asked, the first of the list — the seam's own fallback. Its family gives the
    // units, so a counted crop (abacaxi, mil frutos) is not labelled kg/ha while it loads.
    const crops = PRODUCTIVITY_CROPS.get(bancoId) || [];
    const known = crop ? crops.find((c) => c.code === crop) : crops[0];
    const counted = !!known && known.family === 'contagem';
    return {
      preview: false,
      loading: !loadError,
      loadError,
      notApplicable,
      crop: known ? { code: known.code, name: known.name } : { code: crop || '', name: '' },
      crops,
      yieldUnit: counted ? 'frutos/ha' : 'kg/ha',
      prodUnit: counted ? 'mil frutos' : 't',
      areaUnit: 'ha',
      series: [],
      national: { yieldCagr: null },
      // The UFs the read is scoped to, as the payload will echo them: the scope word of the
      // titles ("nacional", "no PA") must not change when the series lands.
      states: Array.isArray(summary && summary.states) ? summary.states : [],
      byUF: [],
    };
  }
  if (Array.isArray(data.crops) && data.crops.length) PRODUCTIVITY_CROPS.set(bancoId, data.crops);
  // The per-UF tile map needs col/row tile coords the /api omits — decorate from
  // the UF_DATA registry, exactly like the snapshot's ufData (decorate.js).
  return { ...data, notApplicable, byUF: decorateUfRows(data.byUF) };
};
