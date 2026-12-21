// crossAnalysis.js — the agrupamento and the UF drawn by the five analytical cross perspectives:
// Coeficiente de exportação, Brasil no mercado mundial, Preço: porteira vs. FOB, Espelho comercial
// and Valor agregado (v1.108.64).
//
// Until then each perspective kept its choice in a useState of its own. The screen drew it and
// nothing else could see it. The detailed ABNT reference wrote the ACTIVE banco's window and the
// global convention (on a PEVS panel with the default conventions: its years and "BRL · Nominal ·
// t · m³") over, say, Valor agregado's COMEX exports in declared dollars, and named neither the
// agrupamento nor the UF. Its "Disponível em", Compartilhar and the address bar reopened the
// perspective at its default.
//
// The choice now lives in main.jsx (`analysisPick`, `{ view, ag, uf }`), and this module is the
// one place that says what it means: which perspectives take it, the agrupamento and UF each one
// draws (its default included), the producer call that reads the data, the link's keys and the
// reference's fields. The perspective, the link and the reference all go through it, so they
// cannot describe two different selections.

// The banco whose latest year can be partial: every one of the five reads MDIC COMEX, the only
// monthly banco among their sources. Valor agregado marks that year on screen (v1.108.58).
const COMEX = 'mdic_comex';

// Each perspective: the producer it draws from (src/data/producers.js); whether it is cut to a
// UF (its UfScopePicker); whether its picker offers only mass agrupamentos (families={['mass']},
// which also drops the "all" chip); whose names its chips show (the crosswalk catalog, or the
// classification worklist for Valor agregado); the text of its "all" chip; whether a response
// is drawn at all (a refusal or an empty state draws no chart); the years its charts draw; and
// the units they label, which the reference repeats.
const VIEWS = {
  cross_export_coef: {
    producer: 'exportCoefficient', uf: true, massOnly: true,
    drawn: (d) => !d.incompatible,
    years: (d) => (d.timeseries || []).map((p) => p.y),
    // The KPI, the map, the composition and the ranking are cumulative over the window the
    // server chooses, which can end before the series (a year refused for an incomplete
    // production): the screen writes "acumulado 1997–2024" beside them.
    cumulative: (d) => d.window || null,
    units: 'coeficiente em % da massa produzida; produção e exportação em mil t',
  },
  cross_market_share: {
    producer: 'marketShare', uf: false, massOnly: false, allLabel: 'Todos os agrupamentos',
    drawn: () => true,
    years: (d) => (d.series || []).map((p) => p.y),
    units: 'participação em % da exportação mundial; exportações em US$ bi nominais',
  },
  cross_price_spread: {
    producer: 'priceSpread', uf: true, massOnly: true,
    drawn: (d) => !d.incompatible,
    years: (d) => (d.series || []).map((p) => p.y),
    units: 'preços em US$/kg nominais; multiplicador de preço (FOB ÷ porteira)',
  },
  cross_mirror: {
    producer: 'tradeMirror', uf: false, massOnly: false, allLabel: 'Todos os agrupamentos',
    drawn: () => true,
    years: (d) => (d.series || []).map((p) => p.y),
    units: 'exportações em US$ bi nominais; divergência em % da média das duas fontes',
  },
  curated_value_added: {
    producer: 'valueAddedAnalysis', uf: true, massOnly: false, curated: true, allLabel: 'Todas curadas',
    // With no classified code the screen draws no chart, only "Nenhum código classificado".
    drawn: (d) => d.nCodes >= 1,
    years: (d) => (d.series || []).map((p) => p.y),
    units: 'valor em US$ bi nominais; volume em mil t; preço médio em US$/kg nominais',
  },
};

const applies = (view) => Object.prototype.hasOwnProperty.call(VIEWS, view);

// The selection of `view`, or null: a selection belongs to the perspective it was made on.
// main.jsx keeps a selection across a change of perspective only through this, so leaving the
// perspective drops it and coming back opens the default, as when the choice died with the
// perspective's own state.
const pickFor = (view, pick) => (applies(view) && pick && pick.view === view ? pick : null);

// The agrupamentos a perspective's chips offer, as { code, name }.
function options(spec) {
  if (spec.curated) {
    // The classification worklist fills window.ENRICH_GROUPS when it is read; this is the same
    // read the screen makes (one request, already loaded once the perspective has rendered).
    if (window.enrichment && window.enrichment.worklist) window.enrichment.worklist();
    return (window.ENRICH_GROUPS || []).map((g) => ({ code: g.id, name: g.label }));
  }
  return window.agrupamentoCatalog ? window.agrupamentoCatalog() : [];
}

// The default of a mass-only perspective: the first agrupamento the indicator can COMPUTE, not
// the first in alphabetical order. Opening on Café, which has no NCM, greeted the researcher with
// a refusal. The ones with no customs side stay in the list, choosable, and explain themselves
// when chosen. (Moved here unchanged from ViewExportCoef and ViewPriceSpread, so that the
// reference reads the agrupamento the screen draws.)
function firstComputable() {
  const mass = (window.agrupamentoCatalog ? window.agrupamentoCatalog() : [])
    .filter((p) => p.family === 'mass');
  const first = mass.find((p) => p.hasCustoms) || mass[0];
  return first ? first.code : null;
}

// What the perspective draws: `ag` is the agrupamento passed to the producer (null = the "all"
// chip), `uf` the UF ('' = Brasil). An absent choice is the perspective's own default.
function effective(view, pick) {
  const spec = VIEWS[view];
  const p = pick || {};
  if (!spec) return { ag: p.ag || null, uf: '' };
  return {
    ag: p.ag || (spec.massOnly ? firstComputable() : null),
    uf: spec.uf && p.uf ? p.uf : '',
  };
}

// The read the perspective draws, with the arguments it has always passed: (agrupamento, UFs)
// to the three cut to a UF, (agrupamento) to the other two. The reference calls this same
// function, so it reads the same cached response, never a request of its own.
function read(view, pick) {
  const spec = VIEWS[view];
  const produce = spec ? window[spec.producer] : null;
  if (!produce) return null;
  const { ag, uf } = effective(view, pick);
  return spec.uf ? produce(ag, uf ? [uf] : undefined) : produce(ag);
}

// ── The link ────────────────────────────────────────────────────────────────────
// Two keys, written only while the perspective is the active one, and only when chosen: an
// absent key is the perspective's default. `ag` is the agrupamento id, `au` the UF of the
// analysis ("a" for these analyses, as "x" prefixes the Cruzamento's keys and "t" the territory
// comparison's). `au` only on the three perspectives cut to a UF.
function encode(view, pick) {
  const p = pickFor(view, pick);
  return {
    ag: p && p.ag ? p.ag : '',
    au: p && p.uf && VIEWS[view].uf ? p.uf : '',
  };
}

// The inverse, from a URLSearchParams. The UF must be one the picker offers (window.UF_DATA, as
// `xu`). The agrupamento cannot be checked here, because the catalog has not loaded when the link
// is read: an id the catalog does not know reaches the producer, and the screen shows what the
// server answers for it. One longer than the curation writer accepts (MAX_STAGE_LEN, 200
// characters) names no agrupamento and is dropped.
function decode(view, q) {
  const spec = VIEWS[view];
  if (!spec || !q) return null;
  const raw = (q.get('ag') || '').trim();
  const ag = raw && raw.length <= 200 ? raw : null;
  const au = q.get('au');
  const uf = spec.uf && (window.UF_DATA || []).some((u) => u.uf === au) ? au : '';
  return ag || uf ? { view, ag, uf } : null;
}

// ── The detailed reference ─────────────────────────────────────────────────────────
// Its fields, each null when it cannot be claimed (AppShell writes "Recorte: —" and leaves the
// others out). The agrupamento by its name, as its chip shows it, never the id; the UF by its
// name. The period and the units only from a response that has LANDED and is drawn: while the
// read is on its way the producer answers its empty shell, and on a failure the shell with
// `loadError`, and neither has a year to claim, as in the Cruzamento's reference (v1.108.42).
// The period is the first–last year the charts draw, the latest one marked "(parcial)" when
// COMEX has not closed it (window.anoParcial, the rule of the screens), and the units are the
// ones the perspective's charts label.
function reference(view, pick) {
  const spec = VIEWS[view];
  if (!spec) return null;
  const { ag, uf } = effective(view, pick);
  const data = read(view, pick);
  const chip = ag ? options(spec).find((o) => o.code === ag) : null;
  const ufName = uf ? ((window.UF_DATA || []).find((u) => u.uf === uf) || {}).name : null;
  const out = {
    // A mass-only perspective with no agrupamento yet (its catalog has not loaded) names none.
    agrupamento: ag ? (chip ? chip.name : null) : (spec.allLabel || null),
    territorio: uf ? (ufName ? `${ufName} (${uf})` : uf) : null,
    periodo: null,
    convencoes: null,
  };
  if (!data || data.loadError || !spec.drawn(data)) return out;
  const years = spec.years(data).filter((y) => Number.isFinite(y));
  if (!years.length) return out;
  const parcial = (y) => !!(window.anoParcial && window.anoParcial(COMEX, y));
  const span = (a, b) => `${a === b ? b : `${a}–${b}`}${parcial(b) ? ' (parcial)' : ''}`;
  const y0 = Math.min(...years);
  const y1 = Math.max(...years);
  const w = spec.cumulative ? spec.cumulative(data) : null;
  const ownWindow = w && Number.isFinite(w.y0) && Number.isFinite(w.y1) && (w.y0 !== y0 || w.y1 !== y1);
  out.periodo = `${span(y0, y1)}${ownWindow ? ` (acumulado ${span(w.y0, w.y1)})` : ''}`;
  out.convencoes = spec.units;
  return out;
}

window.crossAnalysis = { VIEWS, applies, pickFor, effective, read, encode, decode, reference };

// ── The perspective's side ────────────────────────────────────────────────────────
// The selection a perspective draws: the app's (main.jsx) when it passes `onPick`, otherwise the
// perspective's own, for one mounted alone (as the tests mount them). Never both: with `onPick`
// the local state is not read. `choose(patch)` merges, e.g. choose({ uf: 'PA' }). Published on
// window and called as window.useAnalysisSelection(...), like window.useGeoCascade.
function useAnalysisSelection(pick, onPick) {
  const [own, setOwn] = React.useState(null);
  if (onPick) return [pick || null, onPick];
  return [own, (patch) => setOwn((s) => ({ ...(s || {}), ...patch }))];
}

window.useAnalysisSelection = useAnalysisSelection;
