// FlagBars — Plotly 100%-stacked horizontal bars (one bar per product / UF).
// Same name + props as the prototype's SVG FlagBars, so the reused views render
// <window.FlagBars/> unchanged — now with hover/zoom from Plotly. One trace per
// flag; each row carries the flag fractions under flags[].id (values are 0-1).
//   rows:  [{ [labelKey], name, <flagId>: fraction }]
//   flags: [{ id, label, color }]
// `showLegend` defaults true (the Plotly-native legend). Set it false when the
// caller already renders its own legend for the same flags (e.g. ViewQuality's
// qa-legend row) so the two don't duplicate.

import { Plot, baseLayout, resolveColor } from './_base';

function FlagBars({ rows = [], flags = [], labelKey = 'code', height, showLegend = true }) {
  // Row category labels (y axis). Fall back through the prototype's key order.
  const cats = rows.map((r) => r[labelKey] ?? r.code ?? r.uf ?? r.name ?? '');
  const H = height || Math.max(120, 14 + rows.length * 30 + 14);

  // No rows or no flags selected → empty plot, never crash on flags[0].
  if (rows.length === 0 || flags.length === 0) {
    return <Plot traces={[]} layout={baseLayout()} height={H} />;
  }

  // One horizontal bar trace per flag; values are 0-1 fractions stacked to 100%.
  // The hover writes its own figure (v1.108.28): `%{x:.1%}` rounded a product's share under
  // 0,05% to "0,0%", and one above 99,95% to "100,0%" beside a segment above zero.
  // customdata carries the fraction barnorm draws (the row's flags summed as the base, so a
  // drifting row reads what is drawn) through fmtPctPart, the panel's rule for a part of a
  // whole. A row with none of the chosen marcas has no base: ratioPresent gives null, and the
  // hover reads "—", not a share of nothing.
  const totals = rows.map((r) => flags.reduce((s, f) => s + (r[f.id] || 0), 0));
  const traces = flags.map((f) => ({
    type: 'bar',
    orientation: 'h',
    name: f.label,
    y: cats,
    x: rows.map((r) => r[f.id] || 0),
    customdata: rows.map((r, i) => window.fmtPctPart(window.ratioPresent(r[f.id] || 0, totals[i]))),
    marker: { color: resolveColor(f.color) },
    hovertemplate: `<b>%{y}</b> · ${f.label}: %{customdata}<extra></extra>`,
  }));

  const layout = baseLayout({
    barmode: 'stack',
    barnorm: 'fraction', // guarantees each bar sums to 100% even if rows drift
    hovermode: 'closest',
    showlegend: showLegend,
    legend: { orientation: 'h', y: -0.15, x: 0, font: { size: 11 } },
    margin: { l: 120, r: 16, t: 8, b: 40 },
    xaxis: {
      title: { text: 'Participação', font: { size: 11 }, standoff: 8 },
      // `~` trims the zeros a tick does not need (v1.108.28): the full bar still reads 0%,
      // 20% … 100%, and a zoom into its end — the way to reach a segment under 0,05%, which
      // is under a pixel wide — reads 99,95%, 99,96% … instead of "100%" on every tick, as
      // '.0%' wrote it.
      tickformat: '.4~%',
      range: [0, 1],
    },
    yaxis: { autorange: 'reversed', tickfont: { size: 11 } },
  });

  return <Plot traces={traces} layout={layout} height={H} />;
}

window.FlagBars = FlagBars;
export default FlagBars;
