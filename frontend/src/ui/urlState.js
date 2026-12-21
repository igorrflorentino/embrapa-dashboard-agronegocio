// urlState.js — the shared deep-link codec contract.
//
// The app state travels in the share URL. The ENCODER (buildUrlState) and the
// DECODER (readStateFromURL) are two halves of the same wire format, and both
// live here. The param-key list and the array sentinel rules were duplicated as
// literals on both sides; a typo on one half silently breaks shared links. This
// module is the single source of truth for the keys and the array
// encode/decode, so the two halves can't drift.

// window.crossAnalysis: what the keys ag/au mean (below). Imported here so the codec carries
// its own dependency; main.jsx loads it earlier anyway.
import './crossAnalysis.js';

// Every query param the dashboard owns. Used by the encoder (to know what to
// emit) and by the decoder (to detect whether a URL carries OUR state at all,
// so unrelated params like ?t=… stay inert).
window.URL_STATE_KEYS = [
  'v', 'b', 'ip', 'cur', 'corr', 'mu', 'vu', 'as',
  'pb', 'fl', 'st', 'rg', 'vmn', 'vmx', 'sd', 'ed', 'fx', 'cx', 'mk', 'or', 'ni',
  // COMTRADE país reporter (rp) / país parceiro (pt). rp is 3-state: 'ALL' = mundo, a CSV
  // of ISO codes, or absent = Brasil (default). pt is the standard array encoding (all/subset).
  'rp', 'pt',
  // Sub-UF / município geography (v1.5.2): mesorregião (me), microrregião (mc),
  // região intermediária (it), região imediata (im), município (mn). null="all"
  // (omitted), so a non-narrowing selection never bloats the URL — only an actual
  // sub-UF/município narrowing travels (and the município subset stays small, the
  // 414-safe counterpart to the POST /api/municipio-yearly query path).
  'me', 'mc', 'it', 'im', 'mn',
  // Cruzamento entre fontes: the series (xs), the mode (xm), the window (xy0/xy1) and, since
  // v1.108.42, the UF the series are cut to (xu).
  'xs', 'xm', 'xy0', 'xy1', 'xu',
  // Comparativo entre territórios (v1.94.0): the places (tc), the metric (tm) and the
  // scale (tx). Written only on that view, so no other view's URL carries them.
  'tc', 'tm', 'tx',
  // The five analytical cross perspectives (v1.108.64): the agrupamento (ag) and the UF of the
  // analysis (au), written only on the perspective they were chosen on (window.crossAnalysis).
  'ag', 'au',
];

// Array dimension → param. null = "no filter" (omitted → all on restore); an
// explicit empty selection travels as the sentinel "-" so "Nenhum"/"Nenhuma"
// survives the round-trip instead of silently restoring as "all".
window.urlEncodeArr = (a) => (a == null ? '' : (a.length ? a.join(',') : '-'));

// Inverse of urlEncodeArr, reading from a URLSearchParams.
//   absent/'' → null (no filter, all) · '-' → [] (explicit none) · csv → array
window.urlDecodeArr = (q, key) => {
  const v = q.get(key);
  if (v === null || v === '') return null;
  if (v === '-') return [];
  return v.split(',').filter(Boolean);
};

// Numeric param: absent/'' → null, else a FINITE number. A malformed value
// (?vmn=abc) decodes to null rather than NaN, so a hand-edited/garbage share URL
// can't propagate NaN into value-range filters or the cross-view year bounds.
window.urlDecodeNum = (q, key) => {
  const v = q.get(key);
  if (v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

// Does this query string carry any of OUR keys? (Decoder gate.)
window.urlHasOwnState = (q) => window.URL_STATE_KEYS.some(k => q.has(k));

// Build the share query string from the flat state object the encoder
// assembles (keys = URL_STATE_KEYS). Drops empty/undefined/null values.
window.urlEncodeState = (state) =>
  Object.entries(state)
    .filter(([, v]) => v !== '' && v !== undefined && v !== null)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');

// Cap the município list embedded in a share URL: a large selection (≈ thousands of
// 7-digit codes) would overflow the ~8 KB request-line limit of proxies/Cloud Run/IAP
// → the link 414s or truncates. Past the cap we omit `mn` and let the higher sub-UF
// facets (me/mc/it/im) reconstruct the scope (the common parent-driven case).
window.MN_URL_CAP = 200;

// ── SINGLE encoder: assemble the flat URL-state object from the app state ──────
// Used by BOTH url writers — the address-bar write-back (main.jsx) AND the
// Compartilhar/ABNT permalink (AppShell.buildPermalink) — so a dimension can never
// be added to one encoder and forgotten in the other (the H1 drift: the sub-UF/
// município keys me/mc/it/im/mn were in the permalink but missing from the write-
// back, so a reload silently dropped the geo narrowing). Returns the object; each
// caller runs urlEncodeState() on it. Value-range (vmn/vmx) is INTENTIONALLY not
// emitted here: it has no backend filter path, so persisting it would let a stale
// URL re-assert a phantom "Faixa de valor" in the citation.
window.buildUrlState = ({
  view, database, infoPage, conventions, summary, crossState, isCross, territoryCompare, analysisPick,
}) => {
  const arr = window.urlEncodeArr || (() => '');
  const conv = conventions || {};
  const s = summary || {};
  const munis = s.munis;
  const mnParam =
    Array.isArray(munis) && munis.length > window.MN_URL_CAP ? '' : arr(munis);
  return {
    v: view,
    b: database,
    ip: infoPage,
    cur: conv.currency,
    corr: conv.correction,
    mu: conv.units?.mass,
    vu: conv.units?.volume,
    as: conv.autoScale ? 1 : 0,
    pb: arr(s.basket),
    fl: arr(s.flags),
    st: arr(s.states),
    // A região (v1.93.7). O mapa da Geografia é uma trilha Brasil › região › estado, e a
    // região só aparece nela quando o filtro traz UMA região. Sem esta chave, recarregar a
    // página ou abrir um link compartilhado em "Brasil › Norte › Pará" voltava como
    // "Brasil › Pará": a URL guardava o estado e perdia o degrau. Todas as regiões = sem
    // recorte, então não viaja (a URL não cresce à toa).
    rg: Array.isArray(s.regions) && s.regions.length
      && s.regions.length < ((window.REGIONS || []).length || 5) ? arr(s.regions) : '',
    // Sub-UF / município geography (v1.5.2). null = "all" → arr yields '' → dropped.
    me: arr(s.mesos),
    mc: arr(s.micros),
    it: arr(s.inters),
    im: arr(s.imediatas),
    mn: mnParam,
    sd: s.startDate || '',
    ed: s.endDate || '',
    // Server-side flow filter (export/import); omitted when 'all'/absent.
    fx: s.flow && s.flow !== 'all' ? s.flow : '',
    // Server-side SIDRA-table filter (t289 extração | t291 silvicultura); omitted when
    // 'all'/absent, so a permalink to an unfiltered panel keeps meaning "every table" —
    // the survey's own total — rather than freezing today's default into the link.
    // Escreve `tb` desde v1.46.0. O `or=extrativa|silvicultura` dos links antigos deixou de
    // ser lido na v1.47.0, de propósito (ver readStateFromURL, abaixo): um link desses abre
    // com as duas metades.
    tb: s.tabela && s.tabela !== 'all' ? s.tabela : '',
    // Níveis de industrialização; omitido quando nada está selecionado.
    ni: window.urlEncodeArr(s.niveis),
    // Server-side customs-procedure filter (regime aduaneiro, COMTRADE); omitted when
    // 'all'/absent so a non-narrowed request stays clean.
    cx: s.customs && s.customs !== 'all' ? s.customs : '',
    // Server-side tipo-de-mercado filter (COMTRADE); omitted when 'all'/absent.
    mk: s.market && s.market !== 'all' ? s.market : '',
    // COMTRADE país reporter (3-state): 'ALL' = mundo (world total), a CSV of ISO codes for a
    // specific set, or '' for Brazil/absent (the default → dropped). The distinct 'ALL' literal
    // keeps "world" separate from the '-' empty sentinel. País parceiro (pt) uses the standard
    // array encoding (null → '' = all; CSV subset; '-' = none, coerced back to all on restore).
    rp: s.reporters === '__all__' ? 'ALL' : Array.isArray(s.reporters) ? arr(s.reporters) : '',
    pt: arr(s.partners),
    xs: isCross && crossState?.series ? crossState.series.map((r) => `${r.b}:${r.m}`).join('|') : '',
    xm: isCross ? crossState?.mode || '' : '',
    xy0: isCross && crossState?.y0 ? crossState.y0 : '',
    xy1: isCross && crossState?.y1 ? crossState.y1 : '',
    // The UF cut (v1.108.42): the citation names it, so its "Disponível em" must reopen it.
    xu: isCross && crossState?.uf ? crossState.uf : '',
    ...(() => {
      const onTc = view === 'territory_compare' && territoryCompare && window.territoryCompare;
      if (!onTc) return { tc: '', tm: '', tx: '' };
      // null items = no choice yet → nothing to write; the view shows its default.
      // [] = emptied ON PURPOSE → '-', the array codec's "explicit none", so a reload
      // keeps it empty instead of bringing the default three back.
      const items = territoryCompare.items;
      const tcOf = () => (items.length ? window.territoryCompare.encode(items) : '-');
      return {
        tc: Array.isArray(items) ? tcOf() : '',
        tm: territoryCompare.metric && territoryCompare.metric !== 'value' ? territoryCompare.metric : '',
        tx: territoryCompare.mode === 'index' ? 'index' : '',
      };
    })(),
    // The agrupamento and the UF of Coeficiente de exportação, Brasil no mercado mundial, Preço:
    // porteira vs. FOB, Espelho comercial and Valor agregado (v1.108.64). The reference names
    // them, so its "Disponível em" must reopen them. Empty (dropped) on every other perspective
    // and while the default is on screen.
    ...(window.crossAnalysis ? window.crossAnalysis.encode(view, analysisPick) : { ag: '', au: '' }),
  };
};

// ── The Cruzamento entre fontes selection of a link (?xs=) ──────────────────────
// `banco:métrica|banco:métrica`, as buildUrlState writes it. Each pair is checked against the
// registry the series picker offers (window.crossRefProblem, ViewCrossSource.jsx), the way
// ?b= and ?v= are. Until v1.108.36 the pairs went straight to the view: `comex:exp_value` (the
// catalog's token for MDIC COMEX, whose banco id is `mdic_comex`) asked /api/cross/series for
// banco "comex", got 200 `null`, and was drawn as a nameless series credited to IBGE PEVS, with
// no point in any year, that took away the base 100 of the real series beside it.
// A pair that cannot be drawn is dropped and KEPT, with its reason, in `ignored`, for the view to
// name: nothing leaves silently. A repeated pair and a pair past the picker's cap go the same
// way. A banco with no data yet is not known here (its maturity has not loaded at startup), and
// the view drops that one later by the same rule. Returns { series, ignored }; the caller
// decides what opens when no series is left.
window.decodeCrossSeries = (xs) => {
  const series = [];
  const ignored = [];
  const max = window.CROSS_SERIES_MAX || 4;
  for (const token of String(xs || '').split('|').map((t) => t.trim()).filter(Boolean)) {
    const i = token.indexOf(':');
    const b = (i < 0 ? token : token.slice(0, i)).trim();
    const m = (i < 0 ? '' : token.slice(i + 1)).trim();
    // Fail closed when the rule is not loaded: no pair is drawn on trust.
    const motivo = window.crossRefProblem ? window.crossRefProblem(b, m) : 'banco';
    const repetida = series.some((r) => r.b === b && r.m === m);
    if (motivo || repetida || series.length >= max) {
      ignored.push({ ref: token, b, m, motivo: motivo || (repetida ? 'repetida' : 'limite') });
    } else {
      series.push({ b, m });
    }
  }
  return { series, ignored };
};

// ── A region with no states (?rg= without ?st=) ──────────────────────────────────
// A region reaches the data only THROUGH its states (dataFilters.js: "cascade parents; their
// effect reaches the data through `states`"), so every way into a region writes both:
// geoDrill.enterRegion, and the filter menu, whose cascade trims the states to the chosen
// regions'. A link with `rg` and no `st` reached the panel as a region with no states: the
// Geografia trail read "Brasil › Nordeste" while every number on the screen was the country's.
// Such a link was not only hand-written: the panel wrote it itself, when a click on empty map
// space stepped out of a UF back to its region (geoDrill.stepOut, fixed with this).
// Here the states come from the regions, as the menu and the map write them. A region the
// registry does not know is dropped, since it would ask for a recorte with no UF. The five
// together are Brasil, with no narrowing, as the encoder treats them. A `st` given beside `rg`
// is left alone: it is a narrowing inside the region. Without the registries this fails
// closed: the region is dropped rather than left with no states.
window.resolveUrlRegions = (regions, states) => {
  if (!Array.isArray(regions)) return { regions, states };
  const known = (window.REGIONS || []).map((r) => r.id);
  const kept = known.filter((id) => regions.includes(id));
  if (!kept.length || kept.length === known.length) return { regions: null, states };
  if (states != null) return { regions: kept, states };
  const ufs = (window.UF_DATA || []).filter((u) => kept.includes(u.region)).map((u) => u.uf).sort();
  return ufs.length ? { regions: kept, states: ufs } : { regions: null, states };
};

// ── SINGLE decoder: the URL → app state, read once by main.jsx at startup ──────
// The inverse of buildUrlState above. It lived inside main.jsx until v1.107.1, and main.jsx
// mounts the app when imported, so no test could reach it: the function that turns a shared
// link into a screen had no test of its own. `search` defaults to the page's own query
// string; a test passes one in. Returns null when the URL carries none of OUR keys.
window.readStateFromURL = (search = location.search) => {
  const q = new URLSearchParams(search);
  if (!window.urlHasOwnState || !window.urlHasOwnState(q)) return null;
  const conv = { ...window.DEFAULT_CONVENTIONS };
  // Clamp the hydrated currency to the offered set (the CURRENCY_FX keys). A stale
  // shared/bookmarked URL may still carry a currency that is no longer offered;
  // an unknown currency would later
  // deref CURRENCY_FX[cur].symbol (undefined) and white-screen the view, so keep
  // the default instead.
  const cur = q.get('cur');
  if (cur && window.CURRENCY_FX && window.CURRENCY_FX[cur]) conv.currency = cur;
  // Same guard as the currency above, and for the same reason: an unknown correction
  // would travel to the BFF, which answers 400 for anything outside its vocabulary, so
  // a hand-edited or stale link would blank the screen instead of degrading.
  const corr = q.get('corr');
  if (corr && window.CORRECTION_ECONOMY && (corr === 'Nominal' || window.CORRECTION_ECONOMY[corr])) {
    conv.correction = corr;
  }
  // Clamp a currency × correction combo the strip does not offer. Since v1.88.0 an index
  // is offered only for the currency of the economy it measures (R$ → IPCA/IGP-M/IGP-DI,
  // US$ → CPI, € → HICP), so an old bookmarked ?cur=USD&corr=IPCA lands on US$ · CPI (a
  // correction was asked for, and it stays one) — and a link WITHOUT `corr` keeps the
  // default, Nominal. A deep link must not bypass the gate the strip enforces.
  if (window.clampConvention) Object.assign(conv, window.clampConvention(conv));
  if (q.get('mu') || q.get('vu')) {
    conv.units = { ...conv.units, mass: q.get('mu') || conv.units?.mass, volume: q.get('vu') || conv.units?.volume };
  }
  if (q.get('as') != null) conv.autoScale = q.get('as') === '1';
  const summary = {
    basket: window.urlDecodeArr(q, 'pb'),
    flags: window.urlDecodeArr(q, 'fl'),
    states: window.urlDecodeArr(q, 'st'),
    // A região viaja desde a v1.93.7 (ver urlState.buildUrlState); ausente = sem recorte.
    regions: window.urlDecodeArr(q, 'rg'),
    // Sub-UF / município geography (v1.5.2); absent → null = "all" (no narrowing).
    mesos: window.urlDecodeArr(q, 'me'),
    micros: window.urlDecodeArr(q, 'mc'),
    inters: window.urlDecodeArr(q, 'it'),
    imediatas: window.urlDecodeArr(q, 'im'),
    munis: window.urlDecodeArr(q, 'mn'),
    startDate: q.get('sd') || null,
    endDate: q.get('ed') || null,
    // Server-side flow filter (export/import); absent → all flows.
    flow: q.get('fx') || null,
    // Qual TABELA SIDRA (t289 extração | t291 silvicultura); ausente = todas.
    // O `or=extrativa|silvicultura` dos links anteriores à v1.46.0 deixou de ser traduzido
    // na v1.47.0, de propósito (registrado no CHANGELOG): um link desses abre com as duas
    // metades.
    tabela: q.get('tb') || null,
    // Níveis de industrialização selecionados (CSV); ausente = todos.
    niveis: window.urlDecodeArr(q, 'ni'),
    // Server-side customs-procedure filter (regime aduaneiro, COMTRADE); absent → all regimes.
    customs: q.get('cx') || null,
    // Server-side tipo-de-mercado filter (COMTRADE); absent → all purposes.
    market: q.get('mk') || null,
    // COMTRADE país reporter (3-state): 'ALL' → world sentinel, CSV → ISO array, absent → null
    // (Brazil default). País parceiro: standard array (null = all).
    reporters: q.get('rp') === 'ALL' ? '__all__' : window.urlDecodeArr(q, 'rp'),
    partners: window.urlDecodeArr(q, 'pt'),
  };
  // `rg` with no `st` gets the region's states (see resolveUrlRegions above).
  Object.assign(summary, window.resolveUrlRegions(summary.regions, summary.states));
  let crossState = window.DEFAULT_CROSS_STATE;
  const xs = q.get('xs');
  // Any of the five opens the link's comparison, not only `xs`: until v1.108.42 the mode and the
  // window were read only beside the series, and `?xm=dual&xy0=2010` alone opened the default
  // in base 100 over the whole window. With no `xs` the default series are drawn, and nothing
  // was left out of a list the link never gave, so there is no `ignored` to name.
  if (['xs', 'xm', 'xy0', 'xy1', 'xu'].some((k) => q.get(k) != null)) {
    const { series, ignored } = xs ? window.decodeCrossSeries(xs) : { series: [], ignored: [] };
    // The mode is clamped to the three the view draws, like ?cur= to the offered currencies: an
    // unknown one matched none of the charts and the card drew nothing.
    const xm = q.get('xm');
    const modes = (window.CROSS_MODES || []).map((o) => o.id);
    // A UF the picker offers, or Brasil: an unknown code would be asked for and answer nothing.
    const xu = q.get('xu');
    const uf = (window.UF_DATA || []).some((u) => u.uf === xu) ? xu : '';
    crossState = {
      // With no pair left to draw, the default comparison opens, and `fallback` lets the view
      // say so next to the pairs it names.
      series: series.length ? series : window.DEFAULT_CROSS_STATE.series,
      mode: modes.includes(xm) ? xm : 'base100',
      y0: window.urlDecodeNum(q, 'xy0'),
      y1: window.urlDecodeNum(q, 'xy1'),
      ...(uf ? { uf } : {}),
      ...(ignored.length ? { ignored, fallback: !series.length } : {}),
    };
  }
  // Comparativo entre territórios: the places, the metric and the scale travel in the URL
  // (tc / tm / tx), so a reload or a shared link reopens the same comparison. Absent `tc`
  // = no choice yet (the view shows its default); `tc=-` = emptied on purpose, which
  // decode() reads as [] (the '-' is no valid entry), so the screen stays empty.
  const territoryCompare = {
    items: q.get('tc') != null && window.territoryCompare
      ? window.territoryCompare.decode(q.get('tc')) : null,
    metric: q.get('tm') || null,
    mode: q.get('tx') || null,
  };
  // Validate the deep-linked view id against the LIVE menu. An unknown / stale id (e.g.
  // ?v=curated_market_nature — a frozen, de-listed view — or a typo) must NOT resolve a
  // component: it would render with an empty title and the wrong banco's filter bar. Fall
  // back to the universal default instead.
  let view = q.get('v') || 'overview';
  if (window.viewById && !window.viewById(view)) view = 'overview';
  const isCross = !!(window.viewById && window.viewById(view)?.crossBanco);
  // Validate ?b (banco) like ?v, but by MEMBERSHIP: an unknown/stale id, or a hidden banco,
  // pins to the default. Not through bancoById — it falls back to BANCOS[0] instead of failing,
  // so the `!bancoById(id)` that stood here until v1.107.1 never fired, and `?b=comex` reached
  // the API and broke the Visão geral (see isSelectableBanco in bancos.js).
  let database = q.get('b') || 'ibge_pevs';
  if (!window.isSelectableBanco || !window.isSelectableBanco(database)) database = 'ibge_pevs';
  // Clamp the server-side trade filters (flow/customs/market) to the banco's OFFERED options,
  // mirroring the ?cur/?v/?b clamps: a stale/hand-edited URL carrying a value this banco doesn't
  // offer must not be sent to the API (a 400) nor paint a phantom filter chip. absent (null) =
  // all. (reporters/partners are country codes validated server-side against a universe that
  // loads asynchronously, so they can't be whitelisted here at parse time.)
  const _clampToOpts = (val, helper) => {
    if (val == null || !helper) return val; // absent, or helper not loaded → leave as-is
    const opts = helper(database);
    return opts && opts.some((o) => o.value === val) ? val : null;
  };
  summary.flow = _clampToOpts(summary.flow, window.flowOptionsFor);
  summary.customs = _clampToOpts(summary.customs, window.customsOptionsFor);
  summary.market = _clampToOpts(summary.market, window.marketOptionsFor);
  // Validate ?ip (info page): an unknown value renders the generic "Saúde do sistema" header
  // over an "em preparação" body. Only the known info pages are routable; else no info page.
  const _INFO_PAGES = new Set(['about', 'referencias', 'cadastro_produtos', 'health']);
  const ip = q.get('ip');
  const infoPage = ip && _INFO_PAGES.has(ip) ? ip : null;
  // The agrupamento (ag) and the UF (au) of an analytical cross perspective, read only for the
  // perspective the link opens; absent = its default (window.crossAnalysis.decode).
  const analysisPick = window.crossAnalysis ? window.crossAnalysis.decode(view, q) : null;
  return {
    view,
    database,
    infoPage,
    conventions: conv,
    summary,
    crossState,
    territoryCompare,
    analysisPick,
    mode: isCross ? 'multi' : 'single',
  };
};
