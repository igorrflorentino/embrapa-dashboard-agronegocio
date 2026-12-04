// Sparkline + KpiCardSpark — small KPI primitives shared by the data views.
// Extracted from the original MainScreen so all <ViewX> files can use them.

import { drawnRuns, isPresent, withMissingYears } from '../charts/isolatedPoints.js';

/** Radius of the dot for a point with no present neighbour: 3 px across, twice the stroke, so
 *  it reads as a point of the line and stays smaller than the 2.2 dot on the latest year. */
const ISOLATED_DOT_R = 1.5;

/** The card's small line: one slot per year, drawn the way the line charts draw a series
 *  (isolatedPoints.js). An absent value is a gap, never a zero: the line, its fill and the
 *  scale come from the present values only. Until 2026-12-04 `Math.min(null, …)` read a
 *  null as 0, so the Visão geral of PAM soja in IPCA drew 1974–1979, the years the index does
 *  not reach, flat on the floor where a zero would sit. A year the series skips gets a slot of
 *  its own (withMissingYears) instead of joining its neighbours as if they were consecutive.
 *  Each run of two or more points gets its line and fill, a point with no present neighbour
 *  a dot, and the latest year its dot only when it has a value. With fewer than two values
 *  there is no line to draw, and nothing is drawn. A series with no gap draws exactly what
 *  it drew before. */
function Sparkline({ data, color = 'var(--viz-1)', valueKey = 'v', width = 120, height = 32 }) {
  const { y: vals } = withMissingYears({ x: data.map(d => d.y), y: data.map(d => d[valueKey]) });
  const ys = vals.filter(isPresent).map(Number);
  if (ys.length < 2) return null;
  const min = Math.min(...ys), max = Math.max(...ys);
  const span = max - min || 1;
  const x = i => (i / (vals.length - 1)) * (width - 2) + 1;
  const y = v => height - 2 - ((v - min) / span) * (height - 4);
  const runs = drawnRuns(vals.map((_, i) => i), vals);
  const lines = runs.filter(([first, last]) => last > first).map(([first, last]) => {
    const pts = vals.slice(first, last + 1).map((v, k) => `${x(first + k)},${y(v)}`).join(' ');
    return { first, pts, area: `${x(first)},${height - 1} ${pts} ${x(last)},${height - 1}` };
  });
  const end = vals.length - 1;
  const lone = runs.filter(([first, last]) => first === last && first !== end).map(([first]) => first);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} style={{ display: 'block' }}>
      {lines.map(l => <polygon key={`a${l.first}`} points={l.area} fill={color} opacity="0.10" />)}
      {lines.map(l => (
        <polyline key={`l${l.first}`} points={l.pts} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
      ))}
      {lone.map(i => <circle key={`p${i}`} cx={x(i)} cy={y(vals[i])} r={ISOLATED_DOT_R} fill={color} />)}
      {isPresent(vals[end]) && <circle cx={x(end)} cy={y(vals[end])} r="2.2" fill={color} />}
    </svg>
  );
}

function KpiCardSpark({ label, value, sub, delta, deltaPositive, spark, sparkColor, sparkKey = 'v' }) {
  return (
    <div className="kpi-card spark">
      <div className="kpi-top">
        <div className="kpi-ov">{label}</div>
        {spark && spark.length > 1 && <Sparkline data={spark} color={sparkColor} valueKey={sparkKey} />}
      </div>
      <div className="kpi-val tnum">{value}</div>
      <div className="kpi-sub">
        {delta != null && (
          // TRÊS estados, não dois. `fmtSigned(null)` devolve '—' — uma STRING, não
          // null — então a seta renderiza; e `null >= 0` é true em JS, então a
          // variação que não existe vinha pintada de verde com seta para cima, ao
          // lado do próprio travessão que a declara ausente. Um `deltaPositive`
          // nulo agora é neutro e sem seta: a ausência não afirma direção.
          <span className={'kpi-delta ' + (deltaPositive == null ? 'none' : deltaPositive ? 'up' : 'down')}>
            {deltaPositive != null && (
              <window.Icon name={deltaPositive ? 'arrow_upward' : 'arrow_downward'} size={12} />
            )}
            {delta}
          </span>
        )}
        <span>{sub}</span>
      </div>
    </div>
  );
}

Object.assign(window, { Sparkline, KpiCardSpark });
