// StackedBars — horizontal bars stacked in ABSOLUTE value (one bar per
// category, one band per series). Sister of FlagBars, which stacks to 100%
// (`barnorm: 'fraction'`): there the question is the COMPOSITION and all bars have the
// same length; here composition AND magnitude matter together, and normalizing
// would erase half the answer — Pará with 11.218 mil t of açaí and Rio with 8 t
// would become two identical bars.
//   rows:   [{ [labelKey], name, <serieId>: number }]
//   series: [{ id, label, color }]
//
// Each bar's total is the sum of its bands, so the x axis is the same as the value the
// screen shows beside it — never a fraction.

import { Plot, baseLayout, ptBrHoverNumber, ptBrLinearAxis, resolveColor } from './_base';

function StackedBars({
  rows = [],
  series = [],
  labelKey = 'uf',
  label = '',
  height,
  showLegend = true,
}) {
  const cats = rows.map((r) => r[labelKey] ?? r.uf ?? r.code ?? r.name ?? '');
  const H = height || Math.max(140, 20 + rows.length * 26 + 40);

  if (rows.length === 0 || series.length === 0) {
    return <Plot traces={[]} layout={baseLayout()} height={H} />;
  }

  // The maximum is that of each bar's TOTAL (sum of the bands), not of the largest band —
  // an axis sized by the band would let the stacked bar overflow the area.
  const totalMax = Math.max(
    0,
    ...rows.map((r) => series.reduce((s, f) => s + (Number(r[f.id]) || 0), 0)),
  );

  const traces = series.map((f) => {
    const band = {
      type: 'bar',
      orientation: 'h',
      name: f.label,
      y: cats,
      // `|| 0` here is the absence of a BAND in a bar whose other band exists: a
      // state that only extracts has a MEASURED zero of crop, not an unknown one. The refusal lives
      // one layer up — whoever has no production at all does not become a row.
      x: rows.map((r) => Number(r[f.id]) || 0),
      marker: { color: resolveColor(f.color) },
      hovertemplate: `<b>%{y}</b> · ${f.label}: %{hovertext}<extra></extra>`,
    };
    // The figure the band draws, written by the chart (ptBrHoverNumber), never "0,00" for a
    // value above zero. Read off `x`, so the text is always the bar's own figure.
    return { ...band, hovertext: band.x.map((v) => ptBrHoverNumber(v)) };
  });

  const layout = baseLayout({
    barmode: 'stack',
    hovermode: 'closest',
    showlegend: showLegend,
    legend: { orientation: 'h', y: -0.16, x: 0, font: { size: 11 } },
    margin: { l: 60, r: 20, t: 8, b: 44 },
    xaxis: {
      title: { text: label, font: { size: 11 }, standoff: 8 },
      rangemode: 'tozero',
      ...ptBrLinearAxis(totalMax),
    },
    yaxis: { autorange: 'reversed', automargin: true, tickfont: { size: 11 } },
  });

  return <Plot traces={traces} layout={layout} height={H} />;
}

window.StackedBars = StackedBars;
export default StackedBars;
