// MultiLineChart.test.jsx — one line per series on a shared axis (comparison
// views). Locks the per-series mapping (data → x/y), the configurable valueKey, and
// the palette colour fallback that keeps colour-less series visually distinct. We
// capture the traces the chart hands Plotly; plotlyBundle is mocked.

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';

const { reactState } = vi.hoisted(() => ({ reactState: { traces: null, layout: null } }));

vi.mock('./plotlyBundle', () => ({
  default: {
    react: (_el, traces, layout) => { reactState.traces = traces; reactState.layout = layout; },
    purge: () => {},
    Plots: { resize: () => {} },
  },
}));

import MultiLineChart from './MultiLineChart.jsx';
import { baseLayout, yearAxis } from './_base';

beforeAll(() => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});

afterEach(() => {
  cleanup();
  reactState.traces = null;
  reactState.layout = null;
  delete window.linearFit;
});

describe('MultiLineChart', () => {
  it('renders no traces for empty series', () => {
    render(<MultiLineChart series={[]} />);
    expect(reactState.traces).toEqual([]);
  });

  it('emits one line trace per series, mapping data to x=year / y=value', () => {
    const series = [
      { name: 'PEVS', data: [{ y: 2020, v: 3 }, { y: 2021, v: 4 }] },
      { name: 'COMEX', data: [{ y: 2020, v: 9 }, { y: 2021, v: 8 }] },
    ];
    render(<MultiLineChart series={series} />);
    const t = reactState.traces;
    expect(t).toHaveLength(2);
    expect(t.map((tr) => tr.name)).toEqual(['PEVS', 'COMEX']);
    expect(t[0].x).toEqual([2020, 2021]);
    expect(t[1].y).toEqual([9, 8]);
    expect(t.every((tr) => tr.mode === 'lines')).toBe(true);
  });

  it('honours a custom valueKey', () => {
    const series = [{ name: 'Preço', data: [{ y: 2020, price: 1.5 }, { y: 2021, price: 2.0 }] }];
    render(<MultiLineChart series={series} valueKey="price" />);
    expect(reactState.traces[0].y).toEqual([1.5, 2.0]);
  });

  it('respects an explicit series colour and falls back to the palette otherwise', () => {
    // jsdom has no stylesheet, so CSS-var colours all resolve to the same fallback;
    // a LITERAL colour passes through resolveColor untouched. This pins the branch:
    // an explicit colour is used as-is, a colour-less series gets the (resolved)
    // palette default — so a series that sets its colour is never overridden.
    const series = [
      { name: 'A', color: '#aa0000', data: [{ y: 2020, v: 1 }] },
      { name: 'B', data: [{ y: 2020, v: 2 }] }, // no colour → palette fallback
    ];
    render(<MultiLineChart series={series} />);
    const [a, b] = reactState.traces;
    expect(a.line.color).toBe('#aa0000'); // explicit colour respected
    expect(b.line.color).toBeTruthy(); // fallback colour applied
    expect(b.line.color).not.toBe('#aa0000');
  });

  it('shows the Plotly legend by default and hides it when showLegend=false', () => {
    // Default keeps the native legend (e.g. ViewRebanho / the ratio card rely on it).
    render(<MultiLineChart series={[{ name: 'A', data: [{ y: 2020, v: 1 }] }]} />);
    expect(reactState.layout.showlegend).toBe(true);
    cleanup();
    // Comparison views with their own pc-legend/xs-legend opt out to avoid a duplicate.
    render(<MultiLineChart series={[{ name: 'A', data: [{ y: 2020, v: 1 }] }]} showLegend={false} />);
    expect(reactState.layout.showlegend).toBe(false);
  });
});

// A present value with no present neighbour is a one-point run of its line, which Plotly
// draws as nothing; the chart adds a marker for it (isolatedPoints.js) and for nothing else.
describe('MultiLineChart — the isolated point', () => {
  const SERIES = [
    { name: 'A', color: '#aa0000', data: [{ y: 2000, v: null }, { y: 2001, v: 5 }] }, // 2001 alone
    { name: 'B', color: '#00aa00', data: [{ y: 2000, v: 1 }, { y: 2001, v: 2 }] }, // a drawn segment
    { name: 'C', color: '#0000aa', data: [{ y: 2000, v: 3 }, { y: 2001, v: null }, { y: 2002, v: 4 }] }, // both alone
  ];
  const markersOf = (traces) => traces.filter((t) => t.mode === 'markers');

  it('gives each lone point a marker in its series’ colour, after the lines, without hover', () => {
    render(<MultiLineChart series={SERIES} showLegend={false} />);
    const t = reactState.traces;
    expect(t.slice(0, 3).map((tr) => [tr.name, tr.mode])).toEqual([['A', 'lines'], ['B', 'lines'], ['C', 'lines']]);
    // The lines keep their gaps.
    expect(t[0].y).toEqual([null, 5]);
    expect(t[2].y).toEqual([3, null, 4]);
    const markers = markersOf(t);
    expect(t.slice(3)).toEqual(markers);
    expect(markers.map((m) => [m.name, m.marker.color, m.x, m.y])).toEqual([
      ['A', '#aa0000', [2001], [5]],
      ['C', '#0000aa', [2000, 2002], [3, 4]],
    ]);
    expect(markers.every((m) => m.hoverinfo === 'skip' && m.showlegend === false)).toBe(true);
    // Drawn whole at the edge, on a year axis clipped back to the lines' span, 2000–2002.
    expect(markers.every((m) => m.cliponaxis === false)).toBe(true);
    expect(reactState.layout.xaxis.autorangeoptions).toEqual({ clipmin: 2000, clipmax: 2002 });
  });

  it('with the Plotly legend shown, a series and its markers hide together, and the legend order stays normal', () => {
    render(<MultiLineChart series={SERIES} />);
    const [a, b, c, ...markers] = reactState.traces;
    expect(a.legendgroup).toBeTruthy();
    expect(markers[0].legendgroup).toBe(a.legendgroup);
    expect(c.legendgroup).toBeTruthy();
    expect(markers[1].legendgroup).toBe(c.legendgroup);
    expect(a.legendgroup).not.toBe(c.legendgroup);
    expect(b.legendgroup).toBeUndefined(); // nothing to link
    // A legendgroup would turn Plotly's default order to 'grouped', spacing the legend and
    // the unified hover box group by group; 'normal' keeps both as they were.
    expect(reactState.layout.legend).toEqual({ orientation: 'h', y: 1.12, x: 0, font: { size: 11 }, traceorder: 'normal' });
  });

  it('without the Plotly legend, groups nothing (the hover box would copy a grouped order)', () => {
    render(<MultiLineChart series={SERIES} showLegend={false} />);
    expect(reactState.traces.every((tr) => tr.legendgroup === undefined)).toBe(true);
    expect(reactState.layout.legend.traceorder).toBeUndefined();
  });

  it('adds nothing, to the traces, the legend or the year axis, when every point has a neighbour', () => {
    render(<MultiLineChart series={[SERIES[1]]} />);
    expect(reactState.traces).toHaveLength(1);
    expect(reactState.traces[0].legendgroup).toBeUndefined();
    expect(reactState.layout.legend).toEqual({ orientation: 'h', y: 1.12, x: 0, font: { size: 11 } });
    // The axis of the years drawn (v1.108.25), with nothing of the isolated point's clip.
    expect(reactState.layout.xaxis).toEqual(baseLayout({ xaxis: yearAxis({}, [2000, 2001]) }).xaxis);
  });

  it('keeps the trend lines in their place and draws the markers last', () => {
    window.linearFit = () => ({ line: [{ y: 2000, v: 1 }, { y: 2002, v: 3 }] });
    render(<MultiLineChart series={SERIES} trend showLegend={false} />);
    const t = reactState.traces;
    expect(t.map((tr) => (tr.mode === 'markers' ? 'marker' : tr.line.dash ? 'trend' : 'line'))).toEqual([
      'line', 'line', 'line', 'trend', 'trend', 'trend', 'marker', 'marker',
    ]);
  });

});

// v1.108.58: the Valor agregado's price chart marks COMEX's open year on the axis and in the
// hover, `%{x}` included (Plotly fills it with the axis's hover label). The other screens with a
// MultiLineChart (Cruzamento entre fontes, Comparativo entre produtos, Rebanho, Preço: porteira
// vs. FOB, Espelho comercial, Comparativo entre territórios) pass no xLabelAlias and must get the
// chart they always got: rendered with and without the prop, the WHOLE layout and the traces
// differ only in xaxis.labelalias, plus the ticktext of a one-year axis, which Plotly takes as
// given (see yearAxis). The isolated points' clip and the trend lines stay as they were.
describe('MultiLineChart · xLabelAlias (v1.108.58)', () => {
  const ALIAS = { 2026: '2026 (parcial)' };
  const anos = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const serie = (name, ys, vazios = []) => ({
    name, data: ys.map((y, i) => ({ y, v: vazios.includes(y) ? null : i + 1 })),
  });
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const ler = (props) => {
    cleanup();
    render(<MultiLineChart {...props} />);
    return { semChave: !('labelalias' in reactState.layout.xaxis), traces: clone(reactState.traces), layout: clone(reactState.layout) };
  };

  it.each([
    // 2024 alone between two gaps: a marker, and the axis clipped to the lines' years.
    ['a long span with a lone point', [serie('A', anos(1997, 2026)), serie('B', anos(2020, 2026), [2023, 2025])], false],
    ['a short span with trend lines', [serie('A', anos(2022, 2026)), serie('B', anos(2022, 2026))], true],
    ['one year, named by the alias (an array tick)', [serie('A', [2026])], false],
    ['one year the alias does not name', [serie('A', [2025])], false],
    ['no series', [], false],
  ])('%s: only the year\'s name changes, and only with the prop', (_caso, series, trend) => {
    if (trend) window.linearFit = (data) => ({ line: [data[0], data[data.length - 1]] });
    const base = { series, label: 'US$/kg', trend, showLegend: false };
    const sem = ler(base);
    expect(sem.semChave).toBe(true);
    expect(JSON.stringify(sem.layout)).not.toContain('labelalias');
    expect(ler({ ...base, xLabelAlias: null })).toEqual(sem);
    const com = ler({ ...base, xLabelAlias: ALIAS });
    expect(com.traces).toEqual(sem.traces);
    const esperado = clone(sem.layout);
    esperado.xaxis.labelalias = ALIAS;
    if (esperado.xaxis.tickmode === 'array') {
      esperado.xaxis.ticktext = esperado.xaxis.tickvals.map((y) => ALIAS[y] ?? String(y));
    }
    expect(com.layout).toEqual(esperado);
  });

  it('keeps the isolated points\' clip beside the alias', () => {
    const series = [serie('A', anos(1997, 2026)), serie('B', anos(2020, 2026), [2023, 2025])];
    const com = ler({ series, showLegend: false, xLabelAlias: ALIAS });
    expect(com.layout.xaxis.labelalias).toEqual(ALIAS);
    expect(com.layout.xaxis.autorangeoptions).toBeDefined();
    expect(com.traces.some((t) => t.mode === 'markers')).toBe(true);
  });
});
