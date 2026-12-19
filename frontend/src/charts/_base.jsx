// _base.jsx — shared Plotly theme + lifecycle wrapper for every chart.
//
// Charts build their traces, then render <Plot traces=… layout=… />. The Plot
// component owns the imperative Plotly lifecycle (react/resize/purge) so each
// chart stays declarative. Theme colors come from the design-system CSS vars
// (resolved at runtime via getComputedStyle) so charts match the rest of the UI
// and follow any theme change. Researchers get zoom/pan/hover for free (Plotly).

import { useRef, useEffect, useState } from 'react';
import Plotly from './plotlyBundle';
import { magnitudeParts } from './magnitude.js';

const root = () => document.documentElement;

/** Resolve a CSS custom property to its computed value (with a fallback). */
export function cssVar(name, fallback = '') {
  if (typeof window === 'undefined') return fallback;
  const v = getComputedStyle(root()).getPropertyValue(name);
  return (v && v.trim()) || fallback;
}

/** Resolve a `var(--x)` reference (the registries store colors as `var(--viz-1)`)
 *  to a concrete color Plotly can use. Passes through literal colors. */
export function resolveColor(c, fallback = cssVar('--viz-1', '#1D4D7E')) {
  if (!c) return fallback;
  const m = /var\(\s*(--[\w-]+)\s*\)/.exec(c);
  return m ? cssVar(m[1], fallback) : c;
}

/** The categorical viz palette (--viz-1…--viz-8), resolved. */
export function vizPalette() {
  return Array.from({ length: 8 }, (_, i) => cssVar(`--viz-${i + 1}`, '#1D4D7E'));
}

/** Add an alpha channel to a color (for area fills). Handles #RGB/#RRGGBB and
 *  passes through rgb()/named colors by wrapping unsupported inputs as-is. */
export function withAlpha(color, alpha = 0.12) {
  const c = resolveColor(color);
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split('').map((d) => d + d).join('');
    const n = parseInt(h, 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
  }
  const rgb = /^rgb\((.+)\)$/i.exec(c);
  if (rgb) return `rgba(${rgb[1]}, ${alpha})`;
  return c;
}

/** pt-BR magnitude suffix for a value's order of magnitude, matching the app's
 *  number language (window.autoScaleNum → "bi"/"mi"/"mil"). Plotly's SI `~s`
 *  tickformat renders English/SI letters ("15G"/"3M"/"5k"), which clash with the
 *  "R$ bi"/"R$ mi" labels the rest of the dashboard uses — so a value axis showed
 *  "15G" on one card and "150" (bi) on another for the SAME R$ series (FINDING #9).
 *  This formats a tick value into the SAME pt-BR magnitude words, keeping every
 *  value axis consistent with the labels and with each other. */
export function ptBrMagnitude(v, digits = null) {
  // Shared bi/mi/mil ladder (magnitude.js) — same kernel as window.autoScaleNum, so the
  // value axis and the KPI cards can't drift (FINDING #9 / DEDUP-7).
  const { factor, suffix } = magnitudeParts(v);
  const scaled = v / factor;
  // Up to 1 decimal for readability; drop a trailing ",0". `digits` overrides that
  // default for callers that must keep NEARBY values distinguishable (colorbarAnchors);
  // omitted everywhere else, so the shared ladder is unchanged for every other caller.
  const txt = ptBrFigure(scaled, digits ?? (Math.abs(scaled) < 10 ? 1 : 0));
  return suffix ? `${txt} ${suffix}` : txt;
}

/** The most decimals ptBrFigure asks `toLocaleString` for: 20, the limit every engine accepts.
 *  Only a value under 10⁻²⁰ would need more, far below anything this data holds (the smallest
 *  measured is 3,6·10⁻¹⁰). */
const MAX_FIGURE_DIGITS = 20;

/** A figure in pt-BR with at most `maxDigits` decimals (3, `toLocaleString`'s own default),
 *  except that a value which is not zero never reads as zero: when those decimals round it
 *  to a text with no digit but zero, it takes the decimals its first significant digit needs
 *  ("0,001", "0,00000004"), the rule ptBrHoverNumber applies to the hover. Any other value
 *  comes out exactly as `toLocaleString` wrote it.
 *
 *  Measured on 2026-12-04 in the UF ranking of PAM soja in nominal R$: the currency reforms
 *  leave every state below R$ 0,05 from 1974 to 1981 (Rio Grande do Sul, the largest, at
 *  R$ 0,0014 in 1974), and each of the ten bar tips read "0" beside bars of different
 *  lengths; 9 of 10 in 1982, 7 in 1983, 2 in 1984 and 1 in 1985. */
export function ptBrFigure(v, maxDigits = 3) {
  const txt = v.toLocaleString('pt-BR', { maximumFractionDigits: maxDigits });
  if (!Number.isFinite(v) || v === 0 || /[1-9]/.test(txt)) return txt;
  return v.toLocaleString('pt-BR', {
    maximumFractionDigits: Math.min(MAX_FIGURE_DIGITS, Math.ceil(-Math.log10(Math.abs(v)))),
  });
}

/** `toFixed` takes no more decimals than this. Only a value under 10⁻¹⁰⁰ would need them, far
 *  below anything this data holds (the smallest measured is 3.6·10⁻¹⁰). */
const MAX_HOVER_DIGITS = 100;

/** The figure a hover label writes, in pt-BR: `minDigits` decimals (two, as the templates'
 *  `%{y:,.2f}` wrote them), and between zero and one the decimals its first significant digit
 *  needs, so a value that is not zero never reads as zero. The rule is window.fmtPctSig's
 *  (seriesUtils.js), applied to any figure. `minDigits` 0 suits a count or an area ("1.235").
 *  An absent value is "—".
 *
 *  A d3 format in a hovertemplate fixes the decimals for every point, and `%{y:,.2f}` wrote
 *  "0,00" for values that are not zero. Measured on 2026-12-04 in the Perfil do produto of
 *  PAM soja in nominal R$: the currency reforms leave 1974 at R$ 0,0028 of value and
 *  R$ 3,6·10⁻¹⁰ per t, and the hover read "0,00" in 2 years of the value and 17 of the price.
 *  So a chart writes its figures through this into `hovertext` (or `customdata`), and its
 *  template only inserts them: hoverFormatGuard.test.js fails on a template that formats a
 *  number itself.
 *
 *  It rounds the way d3 did, with `toFixed` on the binary value (2,675 is 2,67499…, so
 *  "2,67"), and groups the way d3 did, so at and above 0,01 the text is the one `,.2f` wrote,
 *  character for character. `toLocaleString` would round the decimal 2,675 up to "2,68":
 *  one in 26 values above 0,01 would have changed in its last digit (measured on 58.040). */
export function ptBrHoverNumber(v, minDigits = 2) {
  const n = v == null || v === '' ? NaN : Number(v);
  if (!Number.isFinite(n)) return '—';
  const a = Math.abs(n);
  const digits = a > 0 && a < 1
    ? Math.min(MAX_HOVER_DIGITS, Math.max(minDigits, Math.ceil(-Math.log10(a))))
    : minDigits;
  const [whole, frac] = Math.abs(n).toFixed(digits).split('.');
  const text = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (frac ? `,${frac}` : '');
  // A sign only on a figure that is not zero: d3 wrote "0,00" for −0, not "-0,00".
  return n < 0 && /[1-9]/.test(text) ? `-${text}` : text;
}

/** A small set of "nice" axis ticks over [0, max], labelled in pt-BR magnitude
 *  words (ptBrMagnitude). Returns { tickvals, ticktext } for a Plotly y-axis so
 *  the value axis reads "15 bi / 10 bi / 5 bi" instead of the SI "15G / 10G / 5G"
 *  (FINDING #9). Falls back to null (let Plotly auto-tick) when max is not a
 *  usable positive number, so loading/empty charts are unaffected. */
export function ptBrValueTicks(max, count = 4) {
  if (!Number.isFinite(max) || max <= 0) return null;
  const raw = max / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  const step = niceNorm * mag;
  const tickvals = [];
  for (let v = 0; v <= max + step * 0.5; v += step) tickvals.push(v);
  if (tickvals.length < 2) return null;
  return { tickvals, ticktext: tickvals.map((v) => ptBrMagnitude(v, tickDecimals(v, step))) };
}

/** The decimals a tick label needs: the ladder's own (one below 10, none above), or more when
 *  the STEP, in the tick's unit, is finer than that, so each label is its tick's value
 *  ("0,0005 · 0,001 · 0,0015"). The labels used to come from `tickvals.map(ptBrMagnitude)`,
 *  which hands map's index to `digits`: tick k took up to k decimals by accident. An axis whose
 *  step is a tenth or more of its unit read right that way and reads the same now; a finer one
 *  did not. Measured on 2026-12-04, the UF ranking of PAM soja in nominal R$, 1974: ticks every
 *  R$ 0,0005, read "0 · 0 · 0 · 0,002". */
function tickDecimals(v, step) {
  const { factor } = magnitudeParts(v);
  const ladder = Math.abs(v / factor) < 10 ? 1 : 0;
  const unitStep = step / factor;
  if (!(unitStep > 0) || unitStep >= 1) return ladder;
  return Math.max(ladder, Math.min(MAX_FIGURE_DIGITS, Math.ceil(-Math.log10(unitStep))));
}

/** Colorbar tick anchors: the LOW end, the midpoint and the HIGH end — always those
 *  three, always at 0%, 50% and 100% of the bar.
 *
 *  A colorbar is a LEGEND, not an axis, and the two want opposite things.
 *  `ptBrValueTicks` picks nice round steps and lets the axis extend past the data,
 *  which is right for an axis and wrong here: over a scale ending at ~134 mi it
 *  emitted 0 / 50 mi / 100 mi, so the labels sat at 0%, 37% and 75% of the bar and
 *  NOTHING marked the top. The reader's first question about a gradient is "what does
 *  the darkest colour mean?", and that was the one value the legend never showed.
 *
 *  Fixed anchors trade round numbers for answerable ones. Labels still go through
 *  ptBrMagnitude, so they read "134 mi" in the same ladder as every other figure.
 *  Returns null for a degenerate range (max <= min), leaving Plotly's own ticks. */
export function colorbarAnchors(min, max) {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return null;
  const tickvals = [min, (min + max) / 2, max];
  // A NARROW range collapses all three anchors onto one magnitude label — a measured
  // [5 mi | 5 mi | 5 mi] for [5.000.000, 5.004.000]. Three identical numbers on a
  // gradient assert the scale is flat when it is not, so escalate precision until the
  // labels separate. Beyond 3 decimals the label stops being readable and says less
  // than Plotly's own ticks, so we hand the axis back (null ⇒ Plotly auto-ticks)
  // rather than print a precise-but-unreadable lie. Invariant, swept in
  // _base.colorbar.test.js: the result is null OR three DISTINCT labels — never a
  // repeated one.
  for (const digits of [null, 2, 3]) {
    const ticktext = tickvals.map((v) => ptBrMagnitude(v, digits));
    if (new Set(ticktext).size === tickvals.length) {
      return { tickmode: 'array', tickvals, ticktext };
    }
  }
  return null;
}

// ── The unit of a VERTICAL colour bar ──────────────────────────────────────────
//
// Both heatmaps (Geografia from 6 rows on, and Sazonalidade e tendências, always) put
// the unit ABOVE a vertical colour bar: beside it, Plotly rotates the title 90° into the
// gradient. Until v1.108.16 the unit was the bar's own title, side 'top', and its box ran
// into the top tick label's. Measured 2026-11-27 (Plotly 4.3.0, after document.fonts.ready,
// 1280 px viewport): 1.8 px down at 1:1 pixels (2.1 px in the app's browser pane, at 1.5),
// and across by as much as the unit reaches over the label column, from 5.5 px for "US$"
// over "10 bi" (Sazonalidade, COMEX) to 17.7 px for "US$ mi" over "271" (Geografia,
// 7 UFs). A wide unit sat glued onto the label.
//
// No attribute reaches the cause (colorbar/draw.js). Plotly writes the title's baseline
// `ypad + 3 + 0.75 × size` below the top of the bar's span, lowers the bar's top end by
// the title's height plus a fixed 5 px ("TODO: configurable" in the source), and centres
// the top tick label on that end, so the label rises 6 px into a 5 px buffer that the
// title's descent already half fills. ypad, len and y move the title and the bar
// TOGETHER. Only an empty title lets them be placed apart.
//
// So the unit is a layout annotation, and the bar is inset from the plot's top and bottom
// edges by `ypad` (symmetric: Plotly has no top-only inset that does not depend on the
// plot's height). In px from the FIGURE's top, with today's values:
//
//    0        figure top
//    2–27.3   the modebar band (Plotly's buttons: on hover, and ALWAYS on a touch screen,
//             which is why the unit stays below it)
//   30–43     the unit's box: topMargin − unitYShift, then 13 px of 11 px text
//   32        plot top (topMargin)
//   46–58     the top tick label, centred on the bar's top end
//   52        the bar's top end (topMargin + ypad); its bottom end is ypad px above the
//             plot's bottom edge
//
// Measured on the fix, in both heatmaps: 3.5 px between the unit and the top label, and
// 2.7 px between the modebar band and the unit (3.1 px on a 375 px touch screen).
// _base.colorbar.test.js keeps that arithmetic, with these box sizes. The annotation has
// no padding or border, so its box IS the text's; xshift = xpad puts the unit's first
// letter on the bar's left edge, where the title used to start.
export const VERTICAL_COLORBAR = Object.freeze({
  x: 1.02,         // paper: Plotly's own default for a vertical bar, just right of the plot
  xpad: 10,        // Plotly's default; the unit starts on the bar's left edge
  ypad: 20,        // the bar's ends, inset from the plot's top and bottom edges
  topMargin: 32,   // the figure's top margin: the modebar band plus the unit's top
  unitYShift: 2,   // the unit's box rises this far above the plot's top edge
  unitFontSize: 11,
});

/** The unit of a vertical colour bar, as a list of layout annotations: one, or none
 *  when there is no unit to show (an empty annotation still takes a box). Pair it with
 *  `title.text: ''` and `ypad: VERTICAL_COLORBAR.ypad` on the bar, and
 *  `margin.t: VERTICAL_COLORBAR.topMargin` on the layout. */
export function verticalColorbarUnit(unit) {
  if (!unit) return [];
  const cb = VERTICAL_COLORBAR;
  return [{
    text: unit,
    xref: 'paper', x: cb.x, xanchor: 'left', xshift: cb.xpad,
    yref: 'paper', y: 1, yanchor: 'top', yshift: cb.unitYShift,
    borderpad: 0, borderwidth: 0,
    showarrow: false,
    font: { size: cb.unitFontSize },
  }];
}

/** The value-axis tick props to spread onto ANY chart's y/x value axis, so every
 *  value axis in the app reads pt-BR magnitude words ("15 bi") instead of d3's SI
 *  letters ("15G") — the single contract that kills the "15G vs 15 bi" mismatch
 *  across cards (FINDING #9). Pass the series' max (the largest absolute value the
 *  axis must cover). When that yields nice pt-BR ticks we emit a fixed
 *  tickmode:'array'; otherwise we fall back to Plotly's `~s` so loading/empty/
 *  degenerate axes still tick. Spread the result over the axis object:
 *    yaxis: { title: …, rangemode: 'tozero', ...ptBrLinearAxis(ymax) }
 *  Keeping the SI fallback here (not at each call site) means a future card that
 *  feeds an absolute-magnitude series gets pt-BR ticks automatically.
 *
 *  A max of exactly 0 is a series that is ZERO wherever it was measured (seriesMax tells
 *  it apart from a series with no figure at all), and its axis has one tick, "0".
 *  Plotly ranges such a series 0 to 1 and ticks it in fifths, which the `~s` fallback
 *  wrote with the SI milli prefix: "200m … 800m cabeças" under codornas × AP and "R$ 500m"
 *  under açaí × RS (measured 2026-11-28). "200m" is 0,2, and reads as 200 mil or 200
 *  milhões; nothing finer than zero was measured, so the axis says only zero (v1.108.24).
 *  `rangemode: 'tozero'` keeps the line on the floor of the plot on the charts that do not
 *  set it themselves (MultiLineChart): without it the range is −1 to 1. */
export function ptBrLinearAxis(max) {
  if (max === 0) {
    return { tickmode: 'array', tickvals: [0], ticktext: ['0'], rangemode: 'tozero' };
  }
  const ticks = ptBrValueTicks(max);
  return ticks
    ? { tickmode: 'array', tickvals: ticks.tickvals, ticktext: ticks.ticktext }
    : { tickformat: '~s' };
}

/** The largest value across a chart's series, for ptBrLinearAxis. Accepts a flat
 *  number list or rows + a value accessor. Absent (null/undefined) and non-finite
 *  values are skipped. Three answers:
 *   - the max, when some value is above zero;
 *   - 0, when every present value is exactly zero: a MEASURED zero, whose axis reads "0";
 *   - NaN, when no value is present, or the only values besides zero are negative.
 *     ptBrLinearAxis then falls back to `~s`: a chart with no figure must not get an axis
 *     claiming zero (absence is not zero), and a negative series keeps Plotly's own ticks,
 *     which cover its negative side.
 *  The null check comes first because `Number(null)` is 0: an absent point would count as
 *  a zero (until v1.108.24 it could not matter, since 0 never raised the max). */
export function seriesMax(rows, pick) {
  let m = 0;
  let zero = false;
  let negative = false;
  for (const r of rows || []) {
    const raw = pick ? pick(r) : r;
    if (raw == null) continue;
    const v = Number(raw);
    if (!Number.isFinite(v)) continue;
    if (v > m) m = v;
    else if (v === 0) zero = true;
    else if (v < 0) negative = true;
  }
  if (m > 0) return m;
  return zero && !negative ? 0 : NaN;
}

/** X-axis config for an ANNUAL (year) series: integer year labels whose COUNT
 *  thins to fit the rendered container width instead of pinning every year.
 *
 *  Why this exists: the previous call sites set `dtick: 'auto'`, which is INVALID
 *  for a linear axis — Plotly coerced it to `dtick: 1` (tickmode 'linear'), forcing
 *  a label on EVERY one of the ~39 years regardless of width. In a half-width
 *  (grid-2) card those 39 labels crushed into an unreadable vertical smear.
 *
 *  Leaving dtick/nticks UNSET restores tickmode 'auto' (the default): Plotly picks
 *  "nice" round years (1990, 2000…) and scales the tick COUNT to the axis pixel
 *  length — fewer ticks on a narrow card, more on a wide one — re-thinning on every
 *  resize. `tickformat: 'd'` keeps the labels integer years. Spread `over` last so
 *  subplot panels can add `showticklabels` / `matches` etc.:
 *    xaxis: yearAxis()                              // single chart
 *    xaxis: yearAxis({ showticklabels: false })     // stacked-panel row
 *
 *  `years` — the x values the chart draws, every point's year whether or not it has a value
 *  (Plotly autoranges x over all of them) — fixes the two spans where the auto ticks lie
 *  (v1.108.25):
 *    - A SHORT span. The auto step is range ÷ (5 to 10 ticks, by width), rounded up to 1, 2 or
 *      5 × 10^k, so up to 5 years it can fall to half a year. One year autoranges to ±1 and
 *      gets a tick every 0,5, which `tickformat 'd'` rounds into "2023 2024 2024 2025 2025".
 *      Up to SHORT_YEAR_SPAN years the axis gets one tick per year; one year, that year alone.
 *    - NO year at all. Plotly's empty axis is [-1, 6], labelled "0, 2, 4, 6" under a frame
 *      that measures nothing: no tick labels.
 *  Without `years` (null), the auto ticks as before. Nor when the x values are LABELS, not
 *  years ('Jan' … 'Dez' in the Perfil sazonal médio): Plotly draws them on a category axis,
 *  which labels each category itself and ignores `tickformat`. Read as years, a label is no
 *  year, and the rule for an empty axis hid all twelve month names (v1.108.25; measured on
 *  2026-12-04 in the Sazonalidade of MDIC COMEX).
 *
 *  `over.labelalias` ({ '2026': '2026 (parcial)' }) renames a year wherever Plotly writes it:
 *  the tick it formats and the hover (Plotly's own `labelalias`). Not the one-year axis: Plotly
 *  takes an ARRAY tick from `ticktext` as given, before the alias, on the axis and in the hover
 *  alike, so that tick is written with the alias here (v1.108.58). */
export const SHORT_YEAR_SPAN = 5;
export function yearAxis(over = {}, years = null) {
  const ax = { tickformat: 'd' };
  if (years != null && !years.some(isLabel)) {
    // A missing year is no year: Number(null) and Number('') are 0, which would put the axis
    // at year 0.
    const ys = [...new Set(years.filter((y) => y != null && y !== '').map(Number).filter(Number.isFinite))]
      .sort((a, b) => a - b);
    const rotulo = (y) => {
      const apelido = over && over.labelalias && over.labelalias[String(y)];
      return typeof apelido === 'string' ? apelido : String(y);
    };
    if (!ys.length) ax.showticklabels = false;
    else if (ys.length === 1) Object.assign(ax, { tickmode: 'array', tickvals: ys, ticktext: ys.map(rotulo) });
    else if (ys[ys.length - 1] - ys[0] <= SHORT_YEAR_SPAN) Object.assign(ax, { tickmode: 'linear', tick0: ys[0], dtick: 1 });
  }
  return { ...ax, ...over };
}

/** A category label: a string that is neither blank nor a number ('Jan', not '2001' or ''). */
function isLabel(v) {
  return typeof v === 'string' && v.trim() !== '' && !Number.isFinite(Number(v));
}

/** Base layout shared by all charts — transparent bg, DS fonts/colors, light
 *  grid, tight margins. Pass overrides (axis titles, legend, height handled by
 *  the wrapper div). */
export function baseLayout(over = {}) {
  const ink = cssVar('--pres-gray-700', '#3D3D3D');
  const grid = cssVar('--pres-gray-200', '#ECECEC');
  const family = cssVar('--font-body', "system-ui, -apple-system, sans-serif");
  const axis = {
    gridcolor: grid,
    linecolor: grid,
    zeroline: false,
    tickfont: { size: 11 },
    automargin: true,
  };
  return {
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(0,0,0,0)',
    font: { family, size: 12, color: ink },
    margin: { l: 56, r: 16, t: 8, b: 36 },
    hovermode: 'x unified',
    // SOLID hover tooltip — Plotly's per-trace default hoverlabel bgcolor is
    // inconsistent (a 10%-alpha fill leaks through for area lines, a bar gets
    // rgba(0,0,0,0)) so the unified box read as TRANSPARENT and the chart bled
    // through the text, hurting readability (audit HOVER-1). Pin an opaque surface
    // + subtle border + dark ink so EVERY chart's tooltip is legible. `over` can
    // still replace it wholesale.
    hoverlabel: {
      bgcolor: cssVar('--bg-surface', '#ffffff'),
      bordercolor: cssVar('--pres-gray-300', '#CFD4CF'),
      font: { family, size: 12, color: ink },
    },
    showlegend: false,
    colorway: vizPalette(),
    ...over,
    xaxis: { ...axis, ...(over.xaxis || {}) },
    yaxis: { ...axis, ...(over.yaxis || {}) },
  };
}

/** Interaction defaults — pt-BR number locale, slim modebar on hover, pan/zoom
 *  enabled (the whole point of moving to Plotly). */
export const baseConfig = {
  displaylogo: false,
  responsive: true,
  locale: 'pt-BR',
  // Touch devices have no hover, so a hover-only modebar (zoom / pan / reset / download)
  // is unreachable on a phone — the whole point of the Plotly migration. Show it
  // persistently on coarse pointers; keep the slim hover-reveal on desktop.
  displayModeBar:
    typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches
      ? true
      : 'hover',
  modeBarButtonsToRemove: ['lasso2d', 'select2d', 'autoScale2d', 'toggleSpikelines'],
};

/** Declarative Plotly host: draws on every render (Plotly.react diffs cheaply),
 *  resizes with its container, purges on unmount. */
export function Plot({ traces, layout, config, height = 240, style, className, onClick }) {
  const ref = useRef(null);
  const [failed, setFailed] = useState(false);

  // Keep the latest onClick in a ref so the once-bound plotly_click listener
  // always calls the CURRENT handler (which closes over the current data),
  // never the stale first-render one — and we avoid re-attaching the Plotly
  // listener whenever onClick/data change.
  // The write lives in an effect (no dep array ⇒ after EVERY render) rather than
  // in the render body, which mutates a ref mid-render (react-hooks/refs). Nothing
  // is lost: the ref is only ever read from a user click, which cannot happen
  // before React has flushed this effect.
  const onClickRef = useRef(onClick);
  useEffect(() => {
    onClickRef.current = onClick;
  });

  // No dep array ON PURPOSE: this effect redraws on every render so Plotly.react
  // diffs against the latest traces/layout/config (see the doc comment above).
  // Listing deps would be redundant with the every-render contract, not a fix.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    try {
      Plotly.react(el, traces || [], layout || baseLayout(), { ...baseConfig, ...config });
      // A good render recovers from a prior failure. This is a setState inside an
      // effect, but NOT the cascading kind the rule targets: it is guarded by
      // `failed`, so it fires at most once per recovery and the very next pass sees
      // `failed === false` and does nothing. It also isn't derived state — it records
      // the outcome of an imperative call into an external system (Plotly), which is
      // exactly what an effect is for. Restructuring to satisfy the rule would mean
      // toggling the overlay outside React, which is worse.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (failed) setFailed(false);
    } catch (err) {
      // A malformed trace/layout must NOT crash the whole view (it would bubble to
      // ViewErrorBoundary and blank the screen). Degrade THIS chart to an inline
      // fallback; the rest of the perspective stays alive and interactive.
      console.error('[chart] Plotly render failed:', err);
      try {
        Plotly.purge(el);
      } catch {
        /* best effort — the element may already be unusable */
      }
      setFailed(true);
    }
  });

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    // Bind once with a stable trampoline that reads the LATEST handler from the
    // ref, so changing onClick/data never leaves a stale closure bound (and we
    // don't re-attach on every render). A no-op when no onClick is set.
    const handler = (e) => { const fn = onClickRef.current; if (fn) fn(e); };
    el.on?.('plotly_click', handler);
    const ro = new ResizeObserver(() => {
      // Plotly.Plots.resize REJECTS A PROMISE when the div is hidden — verified in
      // plotly.js/src/plots/plots.js:
      //
      //     plots.resize = function(gd) {
      //         var p = new Promise(function(resolve, reject) {
      //             if(!gd || Lib.isHidden(gd)) {
      //                 reject(new Error('Resize must be passed a displayed plot div…
      //
      // The synchronous try/catch below cannot see that rejection, so it escapes as an
      // unhandled "Uncaught (in promise)". A ResizeObserver fires precisely when an
      // element collapses — a perspective torn down, a card hidden — so the reject path
      // is reachable in normal use.
      //
      // Two guards, because neither alone is enough:
      //   the isHidden mirror skips the call Plotly would refuse (Lib.isHidden is
      //   `getComputedStyle(gd).display` empty or 'none'), and the .catch closes the
      //   race where the element is hidden BETWEEN this check and Plotly's own.
      if (!el.isConnected) return;
      const display = el.ownerDocument?.defaultView?.getComputedStyle(el)?.display;
      if (!display || display === 'none') return;
      try {
        const done = Plotly.Plots.resize(el);
        if (done && typeof done.catch === 'function') done.catch(() => {});
      } catch {
        /* element detached mid-resize — ignore */
      }
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      el.removeListener?.('plotly_click', handler);
      Plotly.purge(el);
    };
     
  }, []);

  return (
    <div className={className} style={{ position: 'relative', width: '100%', height, ...style }}>
      <div ref={ref} style={{ width: '100%', height: '100%' }} />
      {failed && (
        <div
          role="status"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            padding: '0 12px',
          }}
        >
          <span className="caption" style={{ color: 'var(--fg-3)' }}>
            Não foi possível renderizar este gráfico.
          </span>
        </div>
      )}
    </div>
  );
}
