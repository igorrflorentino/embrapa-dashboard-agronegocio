// StackedArea — Plotly stacked areas (products as layers over time). Same name +
// props as the prototype's SVG StackedArea, so the reused views render
// <window.StackedArea/> unchanged — now with zoom/pan/hover + a name legend.
//   series: [{ code?, name, color, data: [{ y, [valueKey] }] }]
// `showLegend` defaults true (the Plotly-native legend). Set it false when the
// caller already renders its own legend for the same series (e.g. ViewQuality's
// qa-legend row, ViewCuratedAnalyses' Legend/pc-legend) so they don't duplicate.
// `xLabelAlias` ({ '2026': '2026 (parcial)' }, optional) renames a year on the axis and in
// the hover (yearAxis's `labelalias`): the Valor agregado marks a partial year with it.

import { Plot, baseLayout, ptBrHoverNumber, ptBrLinearAxis, resolveColor, seriesMax, vizPalette, yearAxis } from './_base';

/** The layers, each with a point at every year some layer has: a year a layer lacks gets a
 *  null there, so its hover reads "—". Plotly stacks a year a layer lacks as zero either way
 *  (stackgaps 'infer zero'), and a null as the same zero, so the drawing does not change. What
 *  changes is the hover: a point Plotly inserts by itself has no index into the layer's arrays,
 *  and `%{hovertext}` fell back to Plotly's "-", with a console warning ("Variable 'hovertext'
 *  in hovertemplate could not be found!"). Measured on 2026-12-04 over the snapshots, the whole
 *  history with every product: in Valor e volume, Plotly inserted 1.349 such points in 73 of
 *  the 118 MDIC COMEX layers, 936 in 56 of the 90 UN Comtrade layers and 55 in 2 of the 14 PAM
 *  layers, and none in PEVS or PPM. Qualidade and the Curadas give every layer every year.
 *
 *  A layer that already has every year comes back as the same object, and so does every layer
 *  when an x is not a number (Plotly would not stack it by year). */
export function withEveryYear(series, valueKey) {
  const layers = series || [];
  const xs = layers.flatMap((sr) => (sr.data || []).map((d) => d.y));
  if (!xs.every((x) => typeof x === 'number' && Number.isFinite(x))) return layers;
  const years = [...new Set(xs)].sort((a, b) => a - b);
  return layers.map((sr) => {
    const data = sr.data || [];
    const own = new Set(data.map((d) => d.y));
    if (own.size === years.length) return sr;
    const at = new Map(data.map((d) => [d.y, d]));
    return { ...sr, data: years.map((y) => at.get(y) || { y, [valueKey]: null }) };
  });
}

function StackedArea({ series = [], valueKey = 'v', label = '', height = 200, showLegend = true, xLabelAlias = null }) {
  const palette = vizPalette();
  // One scatter trace per series, all sharing a stackgroup → Plotly stacks them.
  const traces = withEveryYear(series, valueKey).map((sr, i) => {
    const color = resolveColor(sr.color || palette[i % palette.length]);
    return {
      x: (sr.data || []).map((d) => d.y),
      y: (sr.data || []).map((d) => d[valueKey]),
      type: 'scatter',
      mode: 'lines',
      stackgroup: 'one',
      line: { color, width: 1, shape: 'linear' },
      fillcolor: color,
      name: sr.name || sr.code || `Série ${i + 1}`,
      // The layer's own figure, written by the chart (ptBrHoverNumber), never "0,00" for a
      // value above zero.
      hovertext: (sr.data || []).map((d) => ptBrHoverNumber(d[valueKey])),
      hovertemplate: '<b>%{fullData.name}</b>  %{hovertext}<extra></extra>',
    };
  });

  // pt-BR magnitude ticks ("15 bi" not the SI "15G"), consistent across cards
  // (FINDING #9). The axis is STACKED, so its max is the per-year SUM across series
  // (not any single series' peak). Falls back to `~s` when there is no usable max.
  // An absent point adds no year: `Number(null)` is 0, and a chart with no figure would
  // have summed to a measured zero, whose axis reads "0" (seriesMax, v1.108.24).
  const stackTotals = {};
  (series || []).forEach((sr) => {
    (sr.data || []).forEach((d) => {
      if (d[valueKey] == null) return;
      const v = Number(d[valueKey]);
      if (Number.isFinite(v)) stackTotals[d.y] = (stackTotals[d.y] || 0) + v;
    });
  });
  const ymax = seriesMax(Object.values(stackTotals));
  const layout = baseLayout({
    showlegend: showLegend,
    legend: { orientation: 'h', y: -0.18, x: 0, font: { size: 11 } },
    margin: { l: 56, r: 12, t: 18, b: 44 },
    yaxis: {
      title: { text: label, font: { size: 11 }, standoff: 8 },
      rangemode: 'tozero',
      ...ptBrLinearAxis(ymax),
    },
    // Every layer's years: a short window gets one tick per year, an empty one none.
    xaxis: yearAxis(xLabelAlias ? { labelalias: xLabelAlias } : {},
      (series || []).flatMap((sr) => (sr.data || []).map((d) => d.y))),
  });

  return <Plot traces={traces} layout={layout} height={height} />;
}

window.StackedArea = StackedArea;
export default StackedArea;
