// StackedArea — Plotly stacked areas (products as layers over time). Same name +
// props as the prototype's SVG StackedArea, so the reused views render
// <window.StackedArea/> unchanged — now with zoom/pan/hover + a name legend.
//   series: [{ code?, name, color, data: [{ y, [valueKey] }] }]
// `showLegend` defaults true (the Plotly-native legend). Set it false when the
// caller already renders its own legend for the same series (e.g. ViewQuality's
// qa-legend row, ViewCuratedAnalyses' Legend/pc-legend) so they don't duplicate.

import { Plot, baseLayout, ptBrHoverNumber, ptBrLinearAxis, resolveColor, seriesMax, vizPalette, yearAxis } from './_base';

function StackedArea({ series = [], valueKey = 'v', label = '', height = 200, showLegend = true }) {
  const palette = vizPalette();
  // One scatter trace per series, all sharing a stackgroup → Plotly stacks them.
  const traces = (series || []).map((sr, i) => {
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
    xaxis: yearAxis({}, (series || []).flatMap((sr) => (sr.data || []).map((d) => d.y))),
  });

  return <Plot traces={traces} layout={layout} height={height} />;
}

window.StackedArea = StackedArea;
export default StackedArea;
