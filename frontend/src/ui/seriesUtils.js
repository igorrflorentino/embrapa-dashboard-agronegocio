// seriesUtils.js — shared series analytics + the categorical viz scale.
//
// Single source of truth for the comparison perspectives (ViewProductCompare,
// ViewCrossSource) and any chart that paints a categorical series. These
// helpers used to be COPY-PASTED verbatim across those views (growth /
// pearson / cagr / corrColor) and the 10-stop color array was duplicated in
// dataFilters.js and ViewValueVolume.jsx. Centralised here so a fix lands in
// one place. Loaded right after data.js (see src/main.jsx import order).

// ── Categorical color scale (the 10-stop --viz ramp) ───────────────────
// Token references only — never raw hex (see colors_and_type.css · --viz-*).
// Consumers that need overflow stops append their own grays.
window.VIZ_SCALE = [
  'var(--viz-1)', 'var(--viz-2)', 'var(--viz-3)', 'var(--viz-4)', 'var(--viz-5)',
  'var(--viz-6)', 'var(--viz-7)', 'var(--viz-8)', 'var(--viz-9)', 'var(--viz-10)',
];
// ── Absence vs. zero ──────────────────────────────────────────────────
// An ABSENT measure (the chosen deflator or currency does not reach that year — IPCA
// starts in 1980 and PAM in 1974; the euro only exists since 1999) arrives as `null` from the
// serializer (_measure) and has to REMAIN null all the way to the screen. Coercing it to 0 made the
// chart draw a straight line at zero for 6 to 25 years and made the "variação acumulada" divide
// by that zero and print "+0%" — a claim the data never made.
//
// These three helpers are the only place where that distinction lives. Every sum and
// every ratio between extremes goes through here; no call site reimplements the guard.

// Accumulator that PRESERVES absence: sums what exists and returns `null` as long as
// nothing exists. It starts from `null` (not from 0), so a year with NO product
// present ends up absent instead of becoming an affirmative zero.
window.addPresent = (acc, v) => (Number.isFinite(v) ? (acc == null ? 0 : acc) + v : acc);

// The array form of the accumulator above. `null` only when there was NOTHING to sum —
// a basket in which only SOME products exist in that year sums the present ones, which is the
// correct reading (partial data), not absence.
window.sumPresent = (values) => (values || []).reduce((acc, v) => window.addPresent(acc, v), null);

// Rescales a measure PRESERVING absence. It exists because in JS `null * 1e9 === 0`:
// every view that converted the series to the absolute scale (`d.v * 1e9`) silently
// re-fabricated the zero that the serializer had just eliminated. Direct arithmetic
// on a measure that can be missing is always a bug; go through here.
window.scalePresent = (v, factor) => (Number.isFinite(v) ? v * factor : null);

// Rounds PRESERVING absence. It exists because `Math.round(null) === 0`: every view
// that rounded a measure to display or draw it re-fabricated the zero that the
// serializer had just eliminated — the same defect as `null * fator === 0`, in a
// form that the ratio sweep does not cover (rounding is not division).
window.roundPresent = (v) => (Number.isFinite(v) ? Math.round(v) : null);

// Ratio between two measures (price = value/quantity, share = part/total),
// preserving absence and refusing a non-positive denominator. Returns null — which the
// screen shows as '—' — instead of the 0 that call sites used as a fallback.
window.ratioPresent = (num, den) => {
  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) return null;
  return num / den;
};

// The n largest rows by `valueOf`, among the rows that PRODUCED: a measure that is zero,
// negative, absent or not a number never enters a ranking, so it never names a "3 maiores"
// entry or a leader (v1.108.22). Visão geral and Rebanho used to sort every row: PAM
// publishes a zeroed row for every município, and açaí × RS read "3 maiores: RS" with RS at
// R$ 0 in every year. Concentração already dropped `<= 0` before ranking; this is that rule,
// in one place. An empty result is the caller's "—".
window.topPositive = (rows, valueOf, n) => (rows || [])
  .filter((r) => {
    const v = valueOf(r);
    return Number.isFinite(v) && v > 0;
  })
  .sort((a, b) => valueOf(b) - valueOf(a))
  .slice(0, n);

// The "Pico histórico" of a yearly series: its largest point above zero, and the earliest
// of the years that tie for it (the sort above is stable and the series runs by year). With
// no such point there is no peak, and `why` is what the card writes under its "—": every
// year with a figure at zero, or no year with a figure at all (v1.108.23). Until then each
// screen took its own maximum, which named the FIRST year of a window of zeros: codornas ×
// AP read "0 cabeças em 2015" in Rebanho and in Perfil do produto, açaí × RS "R$ 0 em 2015"
// in Perfil do território.
window.peakOf = (rows, valueOf) => {
  const [peak] = window.topPositive(rows, valueOf, 1);
  if (peak) return { peak, why: null };
  const anyFigure = (rows || []).some((r) => Number.isFinite(valueOf(r)));
  return { peak: null, why: anyFigure ? 'nenhum ano acima de zero' : 'sem dados na janela' };
};

// The latest point of a per-product series with a row behind it, or undefined. COMEX's single
// zero rule writes points with none (`noRow`, comexPeriod.censusProductSeries).
window.lastRecordedPoint = (series) => [...(series || [])].reverse().find((p) => p && !p.noRow);

// The order Perfil do produto and the Comparativo entre produtos open in: the largest products by
// the LAST point of their series, COMEX's rule zero counting — a code with no operation in the
// last year is not among the largest of it. A tie there (every code at zero) goes to the larger
// latest point with a row. Measured on ES's imports (2026-12-12): before the rule the screens
// opened on Milho em grão (10059010) by its 2016 value, the last year ES imported it, and they now
// open on 10063021, 08011100 and 10063029, the largest of 2026; 31 of the 39 codes ES imported
// end at zero, 23 of them in 2026. The key only sorts: an absent value goes to the end with the
// zeros, and no number of it reaches the screen.
window.openingOrder = (codes, tsMap) => {
  const key = (c) => {
    const s = (tsMap || {})[c] || [];
    return [s.slice(-1)[0]?.v || 0, window.lastRecordedPoint(s)?.v || 0];
  };
  return (codes || []).map((c) => [c, ...key(c)])
    .sort((a, b) => (b[1] - a[1]) || (b[2] - a[2]))
    .map(([c]) => c);
};

// Materiality floor over a ratio. A ratio (yield = t/ha, price =
// value/quantity) measures INTENSITY, and intensity measured over a tiny base
// is not a measurement — it is the source's rounding. Measured on PAM 2024: the DF appeared
// as the most productive UF in cana-de-açúcar with 205 ha, 0,002% of the national area, and a round
// "85.000 kg/ha"; abacaxi had the same DF at the top with 6 ha.
//
// TWO tests, and passing ONE is enough — because there are two different reasons for a UF
// to deserve a place in a national ranking, and requiring both excludes those who have the right:
//   · minShare — it WEIGHS in the crop (fraction of the recorte). An absolute-only floor would be
//     blind to scale: 1.000 ha is a lot of castanha de caju and nothing of soja.
//   · minAbs  — the base is large enough for the measure to stand ON ITS OWN, even
//     if the UF is a national supporting player. A relative-only floor knocked out Sergipe with
//     50 mil ha of cana (0,49% of a crop of 10,1 mi ha) and Tocantins with 36
//     mil — perfectly measured yields, and TO is the REAL leader of the crop.
//
// The calibration of minAbs is not a guess: sweeping the 11 crops of PAM 2024, a yield
// that is an EXACT multiple of 1.000 kg/ha — the signature of the source's rounding —
// appears in 20% of the UFs below 100 ha, 6,7% between 100 and 300 ha and in ZERO above
// 300 ha. 1.000 ha sits comfortably on the other side of that border. Re-measured on
// 2026-10-21 with the 14 crops (laranja, limão and tangerina came in; abacaxi and
// coco, being counted, stay out because their yield is in frutos/ha): 23% below
// 100 ha (6 of 26), 5% between 100 and 300 ha (1 of 19) and zero above 300 ha (0 of 235).
// The border did not move.
//
// Returns { kept, dropped, total, shareOf } — it never hides: the caller is obliged to
// receive the dropped ones so it can NAME THEM on screen (project rule: invisible
// filtering is forbidden). Absent or non-positive base ⇒ the floor does not discriminate and everything
// passes; if the floor would knock out EVERYONE it does not discriminate either, and returning everything
// is better than an empty chart.
// `base` is the total the shares are taken of, when it is not the sum of `rows`: a screen that
// leaves rows out for another reason (the export coefficient's refused UFs, v1.108.41) still
// asks how much each one weighs in the WHOLE recorte, the base its note names. Absent or not
// positive, the base is the sum, as always.
// `allowEmpty` lets the floor leave nobody (v1.108.41). A UF recorte of the export coefficient
// weighs its UFs against the COUNTRY's production (decided 2026-12-05), and its verdict must
// be the map's, where the floor never takes every UF: with the fallback, a recorte of one UF
// below the floor kept it, and its coefficient with it (castanha-do-pará in MG, 825,58%).
window.materialityFloor = (rows, key, {
  minShare = 0, minAbs = 0, base = null, allowEmpty = false,
} = {}) => {
  const list = Array.isArray(rows) ? rows : [];
  const total = Number.isFinite(base) && base > 0
    ? base
    : window.sumPresent(list.map((r) => Number(r && r[key])));
  const shareOf = (r) => window.ratioPresent(Number(r && r[key]), total);
  if (!Number.isFinite(total) || total <= 0) return { kept: list, dropped: [], total: null, shareOf };
  // An unconfigured floor is a NON-EXISTENT test, not a test that everyone
  // passes: with `minAbs = 0`, `area >= 0` is always true and the relative half would die
  // silently — a floor that is on and filters nothing is worse than no floor.
  const provas = [];
  if (minShare > 0) provas.push((r) => { const sh = shareOf(r); return sh != null && sh >= minShare; });
  if (minAbs > 0) provas.push((r) => { const v = Number(r && r[key]); return Number.isFinite(v) && v >= minAbs; });
  if (!provas.length) return { kept: list, dropped: [], total, shareOf };
  const kept = [], dropped = [];
  list.forEach((r) => { (provas.some((f) => f(r)) ? kept : dropped).push(r); });
  if (!kept.length && !allowEmpty) return { kept: list, dropped: [], total, shareOf };
  return { kept, dropped, total, shareOf };
};

// The calibration of the floor for HARVESTED AREA, next to the rule that applies it instead of
// hidden in the computation. Measured on the 11 crops of PAM 2024: no excluded UF
// reaches 1.000 ha (the largest has 972), no ranking of 12 ends up empty, and the top changes
// in 3 of the 11 — always taking out of it a UF of negligible area. Re-measured on 2026-10-21
// with the 14 crops, 2024 and 2025: the largest excluded one is still 972 ha (2024, café in
// PE) and 962 ha (2025, laranja in CE), no excluded one reaches 1.000 ha, and no ranking
// ends up empty (the smallest, tangerina, keeps 12 UFs of 23).
window.AREA_FLOOR = { minShare: 0.005, minAbs: 1000 };

// The calibration of the floor for PRODUCTION — and it has ONLY the relative test, on purpose.
//
// The question here is a different one from the yield's. "Qual UF mais exporta o que produz" only
// makes sense for whoever PRODUCES that, and that is inherently relative to the crop; yield, on the other hand,
// is a physical measure, whose validity depends on the ABSOLUTE size of the sample
// (hence the minAbs of 1.000 ha in AREA_FLOOR). An absolute floor here would have no possible
// value: the agrupamentos go from 910 mil t (castanha-do-pará) to 2,17 billion of mil t
// (soja) — four orders of magnitude. Pernambuco has 1.000 t of soja, which would pass
// comfortably under any reasonable absolute, and is 0,00005% of the country's soja.
//
// 0,01% measured on production 2026-09-07 over the 10 computable agrupamentos: coefficients
// above 100% concentrate below 0,001% of share (7 of 11 rows, median
// 747%), vanish from 0,01% on (zero in 63 rows between 0,01% and 0,5%) and the only
// exception above the floor is São Paulo in soja — 127,9% with 2,9% of the national production, which
// is the port of Santos re-exporting, exactly the legitimate case that the card's notice
// describes. The floor separates the artifact from the phenomenon, and not the two from the rest.
window.PRODUCAO_FLOOR = { minShare: 0.0001 };

// The calibration of the floor for the average PRICE per partner, in mil t (the unit the serializer
// delivers). Mirrors `_PARTNER_PRICE_FLOOR` in serializers.py, which is what APPLIES the cut
// — the SQL has no LIMIT and the serializer's `head` is the top-N, so a downstream floor
// would receive a page already made only of artifacts. Here the numbers exist so the note
// can state the rule the server applied, and the parity test pins the two together.
window.PARTNER_PRICE_FLOOR = { minShare: 0.00001, minAbs: 0.1 };

// The calibration of the floor for the FOB PRICE of a UF in "Preço: porteira vs. FOB", in kg (the unit
// of `belowFloor[].weightKg`). Mirrors `_FOB_PRICE_FLOOR` in seam_cross.py, which is what APPLIES
// the cut, year by year, and the measurement that justifies it lives there; here the numbers exist so the note
// can state the rule the server applied, and the parity test pins the two together. The relative
// half compares the UF with what BRAZIL exported of the agrupamento in the same year, not with the
// sum of the rows: that is why the server uses `materiality_floor_against_whole`, and not this
// `materialityFloor`, made for rankings.
window.PRICE_SPREAD_FLOOR = { minShare: 0.001, minAbs: 100000 };

// Below this share of the value, an implied price is NAMED on screen: it divides only the value
// of the rows that carry both measures, so it describes part of what was traded. Calibrated in
// Parceiros (v1.70.0: of the 247 partners with material weight, 75.3% sit above 95% and the
// tail reaches 56%) and shared with the per-product series since v1.108.10 (UN Comtrade with
// Brazil as reporter: 36 of 1,401 code-years below 90%, measured 2026-11-23), so the two
// screens cannot drift apart. `null < 0.9` is true in JS, hence the type test: an UNKNOWN share
// must never be named as a low one.
window.PRICED_SHARE_MIN = 0.9;
window.pricedShareLow = (c) => Number.isFinite(c) && c < window.PRICED_SHARE_MIN;

// A share as a percentage with at least one significant digit. fmtPct's fixed decimals print
// a coverage of 0.03% as "0,0%", which reads as nothing at all behind the price: the rounding
// re-creates a zero the data does not have. Measured on prod 2026-11-23, every reporter:
// 440310 in 2022 has 0.03% of its value behind its price. Below 1% it adds the decimals the
// first significant digit needs; `minDigits` is the floor (2 in the CSV, like its share column).
window.fmtPctSig = (x, minDigits = 1) => {
  if (!Number.isFinite(x)) return '—';
  const pct = Math.abs(x * 100);
  const digits = pct > 0 && pct < 1 ? Math.max(minDigits, Math.ceil(-Math.log10(pct))) : minDigits;
  return window.fmtPct(x, digits);
};

// A cumulative share (a running total down a ranking, the N largest's share) that never reads
// "100%" while a unit is still outside it: the mirror of the zero fmtPctSig keeps from
// appearing. fmtPct's one decimal rounds 99,97% up to "100,0%", a whole the data does not have
// (Concentração, PAM · açaí, 2025: "100,0%" at #9 of 16 UFs, v1.108.27). Short of the whole it
// adds decimals until the rounding stays below 100%; `complete` (every unit added) prints the
// whole as it is. Below 5·10⁻¹³ % the remainder is past what a double tells apart from the
// whole, and the plain rounding stands. `minDigits` is the floor, as in fmtPctSig: 0 for a
// display of whole percentages (the donut's legend, v1.108.29), where 99,5% already reads "100%".
window.fmtPctCum = (x, complete, minDigits = 1) => {
  if (!Number.isFinite(x)) return '—';
  if (complete || !(x < 1)) return window.fmtPct(x, minDigits);
  let digits = minDigits;
  while (digits < 12 && Number((x * 100).toFixed(digits)) >= 100) digits += 1;
  return Number((x * 100).toFixed(digits)) >= 100 ? window.fmtPct(x, minDigits) : window.fmtPct(x, digits);
};

// A part of a whole (one quality marca's share of the acervo, one segment of a 100%-stacked
// bar) that rounds neither to zero nor to the whole: below half it keeps the first significant
// digit (fmtPctSig), from half on the digits that keep it short of 100% while another part is
// above zero (fmtPctCum). Each guard alone covers one end: through fmtPctSig alone, a product
// at 99,98% "Sem ressalva" would read "100,0%". The two agree between 1% and 99,95%. The
// quality views write every marca's share through it (v1.108.28). Measured on prod 2026-11-29
// with every marca selected: every banco has product segments above zero and under 0,05% (the
// PEVS chart alone draws 26), and none has one between 99,95% and 100% — that end is reached
// by narrowing the marcas, which renormalizes each product's bar. `minDigits` is the floor of
// both guards (0 in the donut's legend, v1.108.29, whose whole percentages put the high end at
// 99,5%): the two then agree between 1% and 99,5%, where a whole percentage prints as before.
window.fmtPctPart = (x, minDigits = 1) => (Number.isFinite(x) && x >= 0.5
  ? window.fmtPctCum(x, false, minDigits)
  : window.fmtPctSig(x, minDigits));

// Difference between two measures, preserving absence. For quantities that are already
// percentages (a market share, for example), where the change is stated in
// PERCENTAGE POINTS and not as a relative change — deltaPct would answer a different question.
window.diffPresent = (a, b) => {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return a - b;
};

// Change between two extremes, in PERCENT — or `null` when the question has no
// answer. It has no answer when one of the extremes is missing, or when the base is not
// positive: in those cases the ratio is undefined, and the `: 0` that used to be here
// answered it with "não variou". The formatters (fmtSigned/numBR/pctBR) already render
// null as '—', so returning null is what makes the screen tell the truth.
//
// The INCOMMENSURABILITY between currencies (nominal crossing a currency reform) is NOT
// handled here on purpose: it is not absence, and the user needs the REASON, not
// just a dash. Whoever decides that is window.spanComparable, with the border coming from the
// historical_currency_factors seed via /api (never a 1994 hardcoded in the code).
window.deltaPct = (v0, vT) => {
  if (!Number.isFinite(v0) || !Number.isFinite(vT) || v0 <= 0) return null;
  return ((vT - v0) / v0) * 100;
};

// The second reason for a change to have no answer: the extremes EXIST but are in
// DIFFERENT CURRENCIES. In nominal values, 1974 is in mil cruzeiros and 2024 in reais;
// the ratio between them is arithmetically exact and semantically garbage (+5.237.412.820.780.295%
// for abacaxi, measured in production). `breaks` are the reform years that the backend
// sends in snapshot.valueEraBreaks — EMPTY in every deflated convention or in a foreign
// currency, so this check only bites where it should.
window.spanComparable = (y0, yT, breaks) => {
  const cortes = (breaks || []).filter((b) => Number.isFinite(y0) && Number.isFinite(yT) && y0 < b && b <= yT);
  if (!cortes.length) return null;
  const de = Math.min(...cortes), ate = Math.max(...cortes);
  return de === ate
    ? `moeda mudou em ${de} — valores nominais não são comparáveis`
    : `moeda mudou ${cortes.length}× (${de}–${ate}) — valores nominais não são comparáveis`;
};

// The first year of the LAST currency inside the window [y0, yT], or null when no
// reform cuts it. spanComparable refuses a ratio that crosses the reform; a screen that
// needs a base year (index 100, accumulated change, average growth, correlation)
// starts from here instead of refusing everything, and says that it started. `breaks` comes empty in a
// deflated convention or in a foreign currency, so this only acts on nominal values in R$.
window.currentEraStart = (y0, yT, breaks) => {
  const cortes = (breaks || []).filter((b) => Number.isFinite(y0) && Number.isFinite(yT) && y0 < b && b <= yT);
  return cortes.length ? Math.max(...cortes) : null;
};

// The latest year of a monthly banco may be INCOMPLETE (COMEX in September covers
// 8 months). Returns { ano, meses } when `ano` is that partial year, otherwise null. The product's
// rule is the Visão geral's: the computation follows the chosen window, with the partial year inside,
// and the screen MARKS that year and says that the comparison with complete years is not direct.
// `meses` may come null (the server did not report it): the screen says "parte do ano".
window.anoParcial = (bancoId, ano) => {
  const meta = window.dataStore && window.dataStore.meta ? window.dataStore.meta(bancoId) : null;
  const latest = meta && meta.latest;
  if (!latest || latest.yearComplete !== false || ano == null) return null;
  if (latest.completeYear != null && ano <= latest.completeYear) return null;
  return { ano, meses: latest.monthsInLatestYear || null };
};

// The year that a ONE-year cut measures (a ranking by UF, a map, a composition), written as
// the screen shows it (v1.108.25). Those cards used to write the whole period: the per-UF reader
// (/api/product-uf) sums the latest year of the period with data for the product, and the Perfil do
// produto said "Ranking de UFs criadoras · 2015–2024" over the 2024 herd only. A partial
// year carries the Visão geral's mark. With no year (empty read, server older than the field,
// period with no data) it returns null, and the screen writes no year at all instead of writing the period.
window.rotuloDoAno = (bancoId, ano) => {
  if (!Number.isFinite(ano)) return null;
  return window.anoParcial(bancoId, ano) ? `${ano} (parcial)` : String(ano);
};

// The currency cuts of the active banco, read from the already-loaded snapshot. A banco still
// with no snapshot returns [] — no check is the old behaviour (permissive), never
// a blank KPI because of an auxiliary datum that did not arrive.
window.valueEraBreaksFor = (bancoId) => {
  const snap = window.dataStore && window.dataStore.get ? window.dataStore.get(bancoId) : null;
  return (snap && snap.valueEraBreaks) || [];
};

// The months that the active convention does not reach (COMEX: the last month before the correction
// index comes in; € with no correction before 1999), read from the already-loaded snapshot
// (v1.79.0). With no snapshot, no known gap: null — never an invented note.
window.valueGapFor = (bancoId) => {
  const snap = window.dataStore && window.dataStore.get ? window.dataStore.get(bancoId) : null;
  return (snap && snap.valueGap) || null;
};

// The CORRECTED column that a convention asks for: 'val_real_ipca_brl' for R$ · IPCA. Mirrors
// webapi/format.monetary_column, but only for the columns with a base month — Nominal (or an unknown
// correction) returns null, because a nominal value is at the prices of its own year.
const _INDICE_NA_COLUNA = { 'IPCA': 'ipca', 'IGP-M': 'igpm', 'IGP-DI': 'igpdi', CPI: 'cpi', HICP: 'hicp' };
const _MOEDA_NA_COLUNA = { BRL: 'brl', USD: 'usd', EUR: 'eur' };
window.valueColumnFor = (conv) => {
  const indice = conv && _INDICE_NA_COLUNA[conv.correction];
  const moeda = conv && _MOEDA_NA_COLUNA[conv.currency];
  return indice && moeda ? `val_real_${indice}_${moeda}` : null;
};

// The month at whose prices the corrected values are (v1.105.0): `{ column, month: 'AAAA-MM',
// fxDate }`, read from the already-loaded snapshot, or null. It only returns the base when it dates the
// column that the convention asks for — a snapshot of another convention, or a column that the server
// swapped for lack of the requested one, does not lend its month. With no base, whoever writes the sentence falls back to the
// text that does not name the month (window.precosDe), never to a guessed month.
window.priceBaseFor = (bancoId, conv) => {
  const snap = window.dataStore && window.dataStore.get ? window.dataStore.get(bancoId) : null;
  const pb = snap && snap.priceBase;
  const alvo = conv || (window.dataStore && window.dataStore.conv ? window.dataStore.conv() : null);
  const coluna = window.valueColumnFor(alvo);
  return pb && coluna && pb.column === coluna ? pb : null;
};

// The first and the last year that a sum over several years actually SUMS (v1.105.0): those of the window
// [y0, y1] with a PRESENT value in `valueKey`. A sum skips absence silently — the years that the
// convention does not reach (IPCA before 1980, euro before 1999) stay out of it —, so the
// period written beside the sum comes from the same rows summed, not from the requested window. A present
// zero counts: it is a measurement. With no year with a value, null, and the screen asserts no period at all.
window.faixaComValor = (rows, yearKey, valueKey, y0, y1) => {
  let primeiro = null;
  let ultimo = null;
  for (const r of rows || []) {
    const ano = r ? r[yearKey] : null;
    const v = r ? r[valueKey] : null;
    if (ano == null || v == null || !Number.isFinite(Number(ano)) || !Number.isFinite(Number(v))) continue;
    const y = Number(ano);
    if ((y0 != null && y < y0) || (y1 != null && y > y1)) continue;
    if (primeiro == null || y < primeiro) primeiro = y;
    if (ultimo == null || y > ultimo) ultimo = y;
  }
  return primeiro == null ? null : [primeiro, ultimo];
};

// The sentence of a change that does not exist because the window has just ONE year of the series: the two
// extremes are the same point (v1.108.25). Written once, because six perspectives use it.
window.UNICO_ANO_NA_JANELA = 'único ano da série na janela';

// Names in a sentence: "A", "A e B", "A, B e C" — the panel's one prose list (v1.108.48).
// The multi-source views, MonetaryNotes and geoDrill each kept a private copy of it until
// then, the same code under three names; proseListGuard.test.jsx now fails on a new one.
// Read it at call time: MonetaryNotes and geoDrill load before this module (main.jsx), so a
// copy taken when they load would be undefined.
window.listaComE = (nomes) => (nomes.length < 2 ? nomes.join('')
  : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`);

// A sentence about the years [a, b] of a window, in the form its length asks for: "Nenhum ano
// de 2015–2024 tem dados" over a range, "O ano de 2024 não tem dados" over a single year. A
// one-year window read "Nenhum ano de 2024 …", as if 2024 held several years. `faixa` and
// `umAno` are the predicates of the two forms, e.g. 'tem dados.' and 'não tem dados.'.
window.nenhumAnoDe = (a, b, faixa, umAno) => (a === b
  ? `O ano de ${a} ${umAno}`
  : `Nenhum ano de ${a}–${b} ${faixa}`);

// Why a comparison's common base year is also its last year: the clause that follows the year
// in the note under the table, where the two growth columns have no second year to compare.
// Three causes, each in its own words:
//  - a window of one year: "é o único ano da série na janela";
//  - nominal R$ with a currency reform in the last year, which leaves the current currency a
//    single year of the window (`era`, window.currentEraStart): "é o único ano da janela na
//    moeda atual";
//  - the series compared (`nomes`) are above zero together only in the last year, as with a
//    município installed in it: "é o primeiro ano em que A e B estão acima de zero ao mesmo
//    tempo, e o último da janela", counted from the cut when there is one.
// The first sentence stood for all three, and it was false for the other two: Mato Grosso has
// soja in each of the nine years of 1985–1993, and the base is 1993 because the cruzeiro real
// starts there.
window.baseNoUltimoAno = (ano, { inicio, era = null, nomes = [] }) => {
  if (ano === inicio) return `é o ${window.UNICO_ANO_NA_JANELA}`;
  if (era === ano) return 'é o único ano da janela na moeda atual';
  const desde = era != null ? ` desde ${era}` : '';
  return nomes.length === 1
    ? `é o primeiro ano${desde} em que ${nomes[0]} está acima de zero, e o último da janela`
    : `é o primeiro ano${desde} em que ${window.listaComE(nomes)} estão acima de zero ao mesmo tempo, `
      + 'e o último da janela';
};

// The change between two POINTS, aware of the three reasons for refusal: absence, currency and the same
// year. It is what the views call; window.deltaPct remains the pure numeric primitive.
// Two extremes in the SAME year are a single point (a one-year window, or a series with a year
// inside it), and the computation gave 0%: "+0,0% · 2024 vs. 2024", which claims that nothing changed where
// there is nothing to compare (v1.108.25).
window.deltaPctIn = (p0, pT, breaks) => {
  if (!p0 || !pT) return null;
  if (p0.y === pT.y) return null;
  if (window.spanComparable(p0.y, pT.y, breaks)) return null;
  return window.deltaPct(p0.v, pT.v);
};

// The change of ONE measure (`key`) between two points of the series, with deltaPctIn's refusals.
// It takes the whole point, and not the number, because without the year the single-year rule has no way to
// act: `deltaPct(prev.q, last.q)` with `prev` falling on `last` gave the "+0%" of a one-year
// window. A quantity has no currency, so `breaks` is only passed for a value.
window.deltaPctOf = (p0, pT, key, breaks = null) => (p0 && pT
  ? window.deltaPctIn({ y: p0.y, v: p0[key] }, { y: pT.y, v: pT[key] }, breaks)
  : null);

// The subtitle of a KPI that compares the last year of the window with the previous one: "2025 vs. 2024";
// with just one year of the series in the window, "2024 · único ano da série na janela", never "2024 vs.
// 2024" (v1.108.25); with no year at all, "sem dados na janela", the words of window.peakOf.
// `p0` is the second-to-last point, or null; a p0 in the year of pT is the same point. `tag` writes the year
// (the Visão geral marks the partial year).
window.subVsAnterior = (p0, pT, tag = (y) => String(y)) => {
  if (!pT || pT.y == null) return 'sem dados na janela';
  if (!p0 || p0.y == null || p0.y === pT.y) return `${tag(pT.y)} · ${window.UNICO_ANO_NA_JANELA}`;
  return `${tag(pT.y)} vs. ${tag(p0.y)}`;
};

// WHY the change between two extremes could not be computed — in pt-BR, ready
// to concatenate into the title. Returns null when it COULD be computed, so the call
// site needs no conditional. A dash alone ("Variação acumulada: —") leaves the
// researcher not knowing whether the data is missing, whether the base is zero or whether the screen broke; the
// reason is the difference between an honest refusal and a silence.
// `motivo` (optional) says WHY a year has no value in the convention — (year) → sentence or
// null, built by window.valueGapMotivo from the snapshot's valueGap (v1.80.0):
// "sem valor em 1974 nesta convenção — a série do IPCA não alcança esse ano".
window.deltaWhyNot = (p0, pT, breaks, motivo = null) => {
  // An extreme with no year does not exist: the empty series arrives here as the caller's fallback
  // point ({ y: null }), and the sentence came out "sem valor em null nesta convenção".
  if (!p0 || !pT || p0.y == null || pT.y == null) return 'série sem extremos';
  // The currency comes BEFORE absence: when both extremes exist but in different
  // currencies, the true reason is the reform, not the lack of data.
  const moeda = window.spanComparable(p0.y, pT.y, breaks);
  if (moeda) return moeda;
  const semValor = (y) => {
    const porque = typeof motivo === 'function' ? motivo(y) : null;
    return porque ? `sem valor em ${y} nesta convenção — ${porque}` : `sem valor em ${y} nesta convenção`;
  };
  // The two extremes in the same year are a single point (deltaPctIn): with no value in it, the reason is that
  // year's; with a value, there is no second year to compare (v1.108.25).
  if (p0.y === pT.y) return Number.isFinite(pT.v) ? window.UNICO_ANO_NA_JANELA : semValor(pT.y);
  if (window.deltaPct(p0.v, pT.v) != null) return null;
  if (!Number.isFinite(p0.v)) return semValor(p0.y);
  if (p0.v <= 0) return `valor nulo em ${p0.y}`;
  if (!Number.isFinite(pT.v)) return semValor(pT.y);
  return 'extremos não comparáveis';
};

// The full title of a change metric: the number when it exists, the dash PLUS the
// reason when it does not. Centralized so that the four perspectives that show
// "Variação acumulada" do not diverge in the way they refuse.
window.deltaTitle = (rotulo, p0, pT, opts = {}) => {
  const { digits = 0, breaks = null, motivo = null } = opts;
  const why = window.deltaWhyNot(p0, pT, breaks, motivo);
  const valor = window.fmtSigned(window.deltaPctIn(p0, pT, breaks), digits);
  return why ? `${rotulo}: ${valor} · ${why}` : `${rotulo}: ${valor}`;
};

// Average that IGNORES the absent ones (does not count them as zero in the numerator or in the
// denominator). null when nothing exists — 'sem média', not 'média zero'.
window.meanPresent = (values) => {
  const presentes = (values || []).filter((v) => Number.isFinite(v));
  return presentes.length ? presentes.reduce((s, v) => s + v, 0) / presentes.length : null;
};

// The DIRECTION of a change for the KPI: true (went up), false (went down) or `null` — which
// is not "caiu", it is "não há variação a apontar". Sibling of deltaColor: same question,
// output for the arrow instead of for the colour.
//
// It exists because each call site answered this by hand, in three different ways, and
// all wrong on absence: `d >= 0` (null becomes GREEN), `d != null && d >= 0` (null
// becomes FALSE, and the atom reads false as red) and — worse — comparing the RAW
// MEASURES instead of the change (`last.q >= prev.q`), which colours the arrow from a
// quantity different from the one the number shows. The three only diverge where it matters.
window.deltaUp = (d) => (Number.isFinite(d) ? d >= 0 : null);

// The colour of a change: green/red when it EXISTS, neutral when it does not. It exists
// because `null >= 0` is true in JS — the naive comparison painted the dash of an
// unavailable metric with the colour of positive growth.
window.deltaColor = (v) =>
  (!Number.isFinite(v) ? 'var(--fg-4)' : v >= 0 ? 'var(--ok)' : 'var(--err)');

// ── Base-100 index ────────────────────────────────────────────────────
// The base year of a "base 100" chart has to be a year in which ALL the displayed series
// have a measure. Before, each series was indexed by its own first point
// of the window and, when that point was missing, the `: 0` made the WHOLE series become a straight line
// at zero — with no suspicious number on screen, just a plausible and false line. Comparing two
// series indexed to DIFFERENT base years does not compare anything either, so the base is a
// single, common one, and the chart's label says which it is.
window.commonBaseYear = (seriesList, key = 'v') => {
  const listas = (seriesList || []).map((pts) =>
    new Set((pts || []).filter((d) => Number.isFinite(d && d[key]) && d[key] > 0).map((d) => d.y)));
  if (!listas.length || listas.some((s) => s.size === 0)) return null;
  const [primeira, ...resto] = listas;
  const comuns = [...primeira].filter((y) => resto.every((s) => s.has(y)));
  return comuns.length ? Math.min(...comuns) : null;
};

// Indexes a series to 100 in the base year, PRESERVING absence (a year with no measure stays
// without a point, becoming a gap). Absent base ⇒ the whole series is absent — which the screen
// shows as "sem linha", never as a line at zero.
window.indexTo100 = (pts, baseYear, key = 'v') => {
  const base = (pts || []).find((d) => d.y === baseYear);
  const b = base && base[key];
  return (pts || []).map((d) => ({
    y: d.y,
    v: window.scalePresent(window.ratioPresent(d[key], b), 100),
  }));
};

// ── Series statistics ──────────────────────────────────────────────────
// Pearson correlation between two equal-intent arrays (truncated to the shorter length).
// Pearson correlation — or `null` when there is no base to compute it.
//
// It returned 0 in both degenerate cases, and 0 is a strong CLAIM: "estas duas séries
// não têm relação alguma". The truth in both is "não há como dizer". Measured on screen: with
// the window at 2023–2024 there is ONE growth pair, and the whole PEVS matrix showed
// "0,00" between madeira, carvão and lenha — perfect decorrelation, declared with two
// decimal places, over a single point.
//
// The two cases:
// Only the case of MISSING DATA changes. Zero variance keeps returning 0, and not by
// omission: the permission that covers it in absenceGuard.test.js argues that a flat series
// is a MEASURED property, not data that is missing, and that "correlação 0 = sem relação
// linear" is the conventional reading there. Disagreeing with that would be another discussion; the measured
// defect does not depend on it, and overriding a deliberate pass-through decision would be worse
// than the defect.
window.pearson = (a, b) => {
  const n = Math.min(a.length, b.length);
  if (n < 2) return null;
  const ma = a.reduce((s, x) => s + x, 0) / n;
  const mb = b.reduce((s, x) => s + x, 0) / n;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) { const xa = a[i] - ma, xb = b[i] - mb; num += xa * xb; da += xa * xa; db += xb * xb; }
  return (da && db) ? num / Math.sqrt(da * db) : 0;
};

// Year-aware Pearson on YoY growth: aligns the two point series by their YEAR
// (point.y), NOT by array index, then correlates growth over the common,
// calendar-adjacent year pairs. (The pairing by INDEX that existed before misaligned
// as soon as a series had an internal year gap; it was removed in v1.51.0 together with the
// dead helper that fed it.) For series with no gap and in the same years, the result
// is identical to that path's.
window.pearsonByYear = (ptsA, ptsB, key = 'v') => {
  const ma = new Map((ptsA || []).map(d => [d.y, d[key]]));
  const mb = new Map((ptsB || []).map(d => [d.y, d[key]]));
  const years = [...ma.keys()].filter(y => mb.has(y)).sort((x, y) => x - y);
  const ga = [], gb = [];
  for (let i = 1; i < years.length; i++) {
    if (years[i] - years[i - 1] !== 1) continue;  // growth only across adjacent years
    const a0 = ma.get(years[i - 1]), a1 = ma.get(years[i]);
    const b0 = mb.get(years[i - 1]), b1 = mb.get(years[i]);
    // A pair with no DEFINED growth (absent extreme or non-positive base) is
    // DISCARDED, not pushed as 0. Injecting zeros invented "sem
    // variação" pairs and pulled the correlation inward — the 1974-79 series with no
    // deflator would become six years of "cresceu 0%" correlating with anything.
    const gaV = window.deltaPct(a0, a1), gbV = window.deltaPct(b0, b1);
    if (gaV == null || gbV == null) continue;
    ga.push(gaV / 100);
    gb.push(gbV / 100);
  }
  return window.pearson(ga, gb);
};

// Compound annual growth rate, in PERCENT, over `periods` intervals. `periods` MUST be
// the calendar-YEAR span (last.y - first.y), NOT the array length: per-product series are
// ragged (the backend emits only existing (code, year) rows, no padding to a common axis),
// so an internal year gap makes the element count smaller than the true span and would
// overstate the annualized rate. Derive it via window.spanYears(pts).
// A span of zero years (one point, or none) has no rate: null, never the 1-year fallback that
// stood here, which turned a one-year window into "CAGR +0,0%" (v1.108.25).
window.cagrPct = (v0, vT, periods) => {
  if (!(periods > 0)) return null;
  // Same guard as deltaPct: without both extremes, or with a non-positive base, the rate
  // is undefined — it returns null ('—' on screen), never 0 ("cresceu 0% ao ano").
  if (!Number.isFinite(v0) || !Number.isFinite(vT) || v0 <= 0) return null;
  return (Math.pow(vT / v0, 1 / periods) - 1) * 100;
};
// Accumulated change from v0 to vT, in PERCENT, over `periods` calendar years — null when the
// pair is not comparable, and null over zero years: two extremes in one year are one point, and
// "Variação acumulada +0%" claimed a stability nobody measured (v1.108.25). The span is the same
// argument cagrPct takes, so the two columns cannot disagree about it.
window.accumPct = (v0, vT, periods) => (periods > 0 ? window.deltaPct(v0, vT) : null);
// Calendar-year span of a year-sorted points array (last.y - first.y) — the correct
// `periods` argument for cagrPct and accumPct. 0 for a single or empty series: there is no span,
// and the `|| 1` that stood here made one up. Centralizes the expression so ViewProductCompare
// and ViewCrossSource cannot drift apart.
window.spanYears = (pts) => {
  const a = pts || [];
  const s = a.length ? a[a.length - 1]?.y - a[0]?.y : 0;
  return Number.isFinite(s) && s > 0 ? s : 0;
};
// Per-year stacked total max across ragged layers, aligned BY YEAR (.y) not by array
// index. Layers can differ in length (a product introduced later has a shorter series),
// so index-summing either throws on the short layer (`l.data[i]` undefined) or silently
// drops the longer layer's tail years. Mirrors the StackedArea axis-max computation.
window.stackYearMax = (layers, key = 'v') => {
  const totals = {};
  (layers || []).forEach((l) => (l.data || []).forEach((d) => {
    const v = Number(d[key]);
    if (Number.isFinite(v)) totals[d.y] = (totals[d.y] || 0) + v;
  }));
  return Math.max(0, ...Object.values(totals));
};

// Ordinary-least-squares linear trend over points keyed by `.y` (x = year) and a
// value key. Returns { slope, intercept, predict(x), line } where `line` is the
// two endpoints [{y:xmin,…},{y:xmax,…}] ready to plot as a straight dashed trace
// (the "linha de tendência" overlay). Returns null when fewer than 2 finite points
// or zero x-variance — the caller then simply draws no trend line.
window.linearFit = (pts, key = 'v') => {
  const xs = [], ys = [];
  (pts || []).forEach((d) => {
    // `Number(null) === 0` and `Number.isFinite(0)` is true: the (year, null) pair passed
    // through this sieve AS ZERO and pulled the line down — PAM's trend in
    // BRL/IPCA was fitted over six years of zero that nobody measured. Discarding the
    // absence BEFORE converting is what separates "não medido" from "medido zero".
    if (d == null || d[key] == null) return;
    const x = Number(d.y), y = Number(d[key]);
    if (Number.isFinite(x) && Number.isFinite(y)) { xs.push(x); ys.push(y); }
  });
  const n = xs.length;
  if (n < 2) return null;
  const mx = xs.reduce((s, x) => s + x, 0) / n;
  const my = ys.reduce((s, y) => s + y, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { const dx = xs[i] - mx; num += dx * (ys[i] - my); den += dx * dx; }
  if (!den) return null;
  const slope = num / den;
  const intercept = my - slope * mx;
  const predict = (x) => slope * x + intercept;
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  return { slope, intercept, predict, line: [{ y: x0, [key]: predict(x0) }, { y: x1, [key]: predict(x1) }] };
};

// Correlation-cell tint. Positive → institutional green, negative → terracotta
// error token, alpha scaled by |r| (0.12 floor → 0.72 at |r|=1). Token-driven
// via color-mix so it tracks the palette — never a raw rgba() literal.
window.corrColor = (r) => {
  // THREE states, for the same reason as deltaUp: `null >= 0` is true in JS, so a
  // NON-EXISTENT correlation came out painted green — weak, but positive. With no base to
  // correlate, the cell is neutral.
  if (!Number.isFinite(r)) return 'var(--bg-surface-2)';
  const token = r >= 0 ? 'var(--ok)' : 'var(--err)';
  const pct = Math.round((0.12 + Math.abs(r) * 0.6) * 100);
  return `color-mix(in srgb, ${token} ${pct}%, transparent)`;
};
