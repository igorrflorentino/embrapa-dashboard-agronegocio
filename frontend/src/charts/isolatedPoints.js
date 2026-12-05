// isolatedPoints.js — what a line chart owes the points it cannot draw, and the gaps it must
// not draw across.
//
// LineChart, MultiLineChart, DualAxisLineChart and StackedPanels draw `mode: 'lines'` with
// Plotly's default `connectgaps: false`, so an absent year (null) breaks the line instead of
// reading as zero. Plotly draws each run of consecutive present points as ONE path,
// `'M' + pts.join('L')` (plotly.js src/traces/scatter/plot.js), and a run of a single point is
// a bare "move to": nothing is drawn. Its `tozeroy` fill closes over an area of zero. So a
// value with no present neighbour vanished from the chart while the hover still read it.
// Measured on 2026-11-27 in the Perfil do produto, UN Comtrade with every reporter, 440333: the
// quantity in m³ and the implied price exist only in 2001, and their cards drew the paths
// "M579,9.15" and "M579,8.65" and nothing else.
//
// `withIsolatedPoints` adds, for each line, a 'markers' trace holding ONLY those points. The
// line itself keeps its mode, hover and trend, and a gap stays open: no marker sits on a point
// the line already joins, and nothing is drawn between two points it does not join.
//
// Two more gaps the lines drew across, closed on 2026-12-04:
//
// A year missing from the array. Plotly joins consecutive ENTRIES, so a year with no entry at
// all (no row in the base, where a null would be a row without a value) was bridged by a
// straight line, as if it had a value. Measured on 2026-11-27 over the national series of the
// Perfil do produto: 43 bridged years in 26 MDIC COMEX series, 32 in 17 UN Comtrade series
// (Brasil) and 6 in 6 (every reporter: 440392 in 2022). `withMissingYears` puts a null at every
// year the array skips between its first and its last year, so the line breaks there. Only
// for a series whose x are calendar years in ascending order: month labels, dates and anything
// else are left as they are. The ends are never extended: a year before the first or after
// the last may lie outside the window, and the axis already ends there. Inside the span a
// skipped year can only be a year with no record or with a value refused as absent; that was
// checked over the 29 places that draw these charts.
//
// The fill. Plotly fills `tozeroy` with ONE polygon over all of a line's runs: it joins the
// end of one run to the start of the next with 'L' (scatter/plot.js), so between two runs the
// area sat under a straight line across the gap. Measured on 440392, every reporter: the price
// card shaded 2018–2023 under a ramp from 585 to 557 R$/m³ while the line broke after 2017. A
// line with more than one run now gives up its fill, and each run of two points or more gets a
// fill of its own (`fills`), drawn under the lines; a lone point has no area to fill.
//
// The axes. Plotly pads the range around markers (5% of the axis plus the marker radius) and
// not around a bare line, so a marker on the first or last year widened that end of the year
// axis by about 6% (measured: 440392, every reporter, quantity — 2000–2024 became
// 2000–2025.4, while the value card above it stayed 2000–2024). `xaxis` clips the autorange
// back to the lines' own years, the range Plotly gave them before, and the marker is drawn
// unclipped (`cliponaxis: false`) so it is not cut in half at the edge; Plotly still hides a
// marker whose year falls outside a zoomed range. The value axis keeps the marker's padding:
// when an isolated point is the series' extreme, that end of the axis moves by the marker's
// reserve, 3.75 px for a 6 px marker (measured on 440333: 9.15 → 12.9 px from the top), and
// its ticks stay put, since ptBrLinearAxis fixes them from the data. A fill trace is drawn
// without line or marker, so Plotly pads neither axis around it.

/** Plotly's default marker diameter, in px — about three times the lines' 2 px stroke. */
export const ISOLATED_MARKER_SIZE = 6;

/** Whether Plotly plots this value: a finite number, or a non-blank numeric string (its
 *  `fast-isnumeric` test). null, undefined, NaN, ±Infinity and '' are gaps. Zero is a value. */
export function isPresent(v) {
  if (typeof v === 'number') return Number.isFinite(v);
  if (typeof v === 'string') return v.trim() !== '' && Number.isFinite(Number(v));
  return false;
}

/** The calendar year an x value names, or null: a whole number from 1000 to 9999, or the
 *  numeric string of one (Plotly reads '2001' as 2001). A month label ('Jan'), a date, a
 *  fraction and a small whole number (a month or a position) are not years. */
export function yearOf(v) {
  if (!isPresent(v)) return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 1000 && n <= 9999 ? n : null;
}

/** The arrays a line trace here may carry beside `x` and `y` that Plotly reads point by point,
 *  at the same index: `hovertext`, the figure its hover label writes (ptBrHoverNumber, in
 *  _base.jsx), and `customdata` and `text`. */
const PER_POINT = ['hovertext', 'customdata', 'text'];

/** The line with a null at every calendar year its array skips between its first and its last
 *  year, so Plotly breaks the line there instead of bridging it (see the header).
 *
 *  Only when every x Plotly reads (as far as the shorter of x and y) is a year, in ascending
 *  order with no repeat; otherwise, or when no year is missing, the very same object comes
 *  back. The ends are never extended. `x`, `y` and every PER_POINT array the line carries are
 *  padded together, with a null at an inserted year, so each year keeps its own hover label:
 *  padding `y` alone would hand 2023 the label of 2022 from the inserted year on. An inserted
 *  year takes the type of the x after it, number or string. Plotly ignores what lies past the
 *  shorter of x and y, and so does the padded copy. */
export function withMissingYears(line) {
  const x = line?.x || [];
  const y = line?.y || [];
  const n = Math.min(x.length, y.length);
  const years = [];
  for (let i = 0; i < n; i++) {
    const year = yearOf(x[i]);
    if (year == null || (i > 0 && year <= years[i - 1])) return line;
    years.push(year);
  }
  if (n < 2 || years[n - 1] - years[0] === n - 1) return line;
  const carried = PER_POINT.filter((key) => Array.isArray(line[key]));
  const padded = Object.fromEntries(carried.map((key) => [key, []]));
  const px = [];
  const py = [];
  for (let i = 0; i < n; i++) {
    for (let year = i > 0 ? years[i - 1] + 1 : years[0]; year < years[i]; year++) {
      px.push(typeof x[i] === 'string' ? String(year) : year);
      py.push(null);
      for (const key of carried) padded[key].push(null);
    }
    px.push(x[i]);
    py.push(y[i]);
    for (const key of carried) padded[key].push(line[key][i]);
  }
  return { ...line, x: px, y: py, ...padded };
}

/** The runs Plotly draws: each stretch of consecutive entries with both coordinates present,
 *  as `[first, last]` index pairs in order. A one-point run is `[i, i]`. Neighbour in the
 *  ARRAY, not in the calendar: that is what Plotly joins (withMissingYears makes the two
 *  agree). A null x breaks a run too, and Plotly reads only as far as the shorter of x and y. */
export function drawnRuns(xs = [], ys = []) {
  const n = Math.min(xs.length, ys.length);
  const runs = [];
  let start = -1;
  for (let i = 0; i <= n; i++) {
    const drawn = i < n && isPresent(xs[i]) && isPresent(ys[i]);
    if (drawn && start < 0) start = i;
    if (!drawn && start >= 0) {
      runs.push([start, i - 1]);
      start = -1;
    }
  }
  return runs;
}

/** Indices of the points Plotly draws no segment for: present, with no present neighbour in
 *  the array. A point at either end of the array has no neighbour on that side. */
export function isolatedIndices(xs = [], ys = []) {
  return drawnRuns(xs, ys)
    .filter(([first, last]) => first === last)
    .map(([first]) => first);
}

/** Whether Plotly would fill this line across a gap: it fills and has more than one run. */
function fillsAcrossGaps(line, runs) {
  return Boolean(line.fill) && line.fill !== 'none' && runs.length > 1;
}

/** The chart's line traces, each with its skipped years filled in as nulls
 *  (withMissingYears), plus what Plotly cannot draw from them by itself:
 *    - `fills`: for a line that fills across a gap, one fill trace per run of two points or
 *      more, in the line's fill colour and on its axes, with no line, marker, hover or legend
 *      entry; the line itself comes back without its fill;
 *    - `markers`: a marker trace per line that has isolated points, in the line's colour and on
 *      its axes.
 *  Returns `{ lines, fills, markers, legend, xaxis }`; the chart draws
 *  `[...fills, ...lines, <its other traces>, ...markers]`, so every area sits under every line
 *  and the markers on top, and it spreads `legend` into layout.legend and `xaxis` into
 *  layout.xaxis (into every x axis, for a chart of several panels). With no skipped year, no
 *  gap under a fill and no isolated point, every line comes back as the same object and
 *  `fills`, `markers`, `legend` and `xaxis` are empty: the chart is exactly the one it was.
 *
 *  A marker or a fill does not hover (`hoverinfo: 'skip'`): the line already answers the hover
 *  at that year, since a lines-only trace still hovers on its points, and a second answer would
 *  print the value twice in the unified box. Neither is in the legend.
 *
 *  `xaxis` clips the year axis's autorange to the lines' first and last years (see the
 *  header), when a marker was added and the years differ; a single year keeps Plotly's own
 *  range around it.
 *
 *  `linkLegend` — pass it when the chart shows Plotly's legend. A line with markers or fills
 *  then comes back as a copy that shares a `legendgroup` with them, so hiding the series in
 *  the legend hides them too (Plotly's default groupclick, 'togglegroup'), and `legend` is
 *  `{ traceorder: 'normal' }`. Any legendgroup turns Plotly's default order to 'grouped', which
 *  spaces the legend — and the unified hover box, which copies the legend's order — group by
 *  group. Without a legend there is nothing to click, and Plotly drops `layout.legend`
 *  altogether, so a group would regroup the hover box with no way to say 'normal': there the
 *  lines come back ungrouped, and `legend` is `{}`. */
export function withIsolatedPoints(lines = [], { linkLegend = false } = {}) {
  const given = lines || [];
  const fills = [];
  const markers = [];
  let grouped = false;
  const out = given.map((original, i) => {
    let line = withMissingYears(original);
    const runs = drawnRuns(line.x, line.y);
    const lone = runs.filter(([first, last]) => first === last).map(([first]) => first);
    const split = fillsAcrossGaps(line, runs);
    const areas = split ? runs.filter(([first, last]) => last > first) : [];
    const group = linkLegend && (lone.length || areas.length) ? line.legendgroup || `linha-${i}` : null;
    const axes = { ...(line.xaxis && { xaxis: line.xaxis }), ...(line.yaxis && { yaxis: line.yaxis }) };
    if (split) {
      const { fill, fillcolor, ...bare } = line;
      for (const [first, last] of areas) {
        fills.push({
          x: line.x.slice(first, last + 1),
          y: line.y.slice(first, last + 1),
          type: 'scatter',
          mode: 'none',
          fill,
          ...(fillcolor && { fillcolor }),
          ...axes,
          ...(group && { legendgroup: group }),
          name: line.name,
          showlegend: false,
          hoverinfo: 'skip',
        });
      }
      line = bare;
    }
    if (lone.length) {
      markers.push({
        x: lone.map((k) => line.x[k]),
        y: lone.map((k) => line.y[k]),
        type: 'scatter',
        mode: 'markers',
        marker: { color: line.line?.color, size: ISOLATED_MARKER_SIZE },
        cliponaxis: false,
        ...axes,
        ...(group && { legendgroup: group }),
        name: line.name,
        showlegend: false,
        hoverinfo: 'skip',
      });
    }
    if (!group) return line;
    grouped = true;
    return { ...line, legendgroup: group };
  });

  const legend = grouped ? { traceorder: 'normal' } : {};
  if (!markers.length) return { lines: out, fills, markers, legend, xaxis: {} };
  const span = yearSpan(given);
  return {
    lines: out,
    fills,
    markers,
    legend,
    xaxis: span ? { autorangeoptions: { clipmin: span[0], clipmax: span[1] } } : {},
  };
}

/** The lines' first and last year: the span Plotly gives a lines-only trace, which reads
 *  every x up to the shorter of x and y, with or without a value at that year
 *  (scatter/calc.js). null with fewer than two distinct years: Plotly then centres the axis
 *  on the one year, and a clip would have nothing to restore (it ignores clipmin ≥ clipmax). */
function yearSpan(lines) {
  let first = Infinity;
  let last = -Infinity;
  for (const { x = [], y = [] } of lines) {
    const n = Math.min(x.length, y.length);
    for (let k = 0; k < n; k++) {
      if (!isPresent(x[k])) continue;
      first = Math.min(first, Number(x[k]));
      last = Math.max(last, Number(x[k]));
    }
  }
  return first < last ? [first, last] : null;
}
