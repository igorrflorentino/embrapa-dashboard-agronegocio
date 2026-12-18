// StackedArea.test.jsx — products as stacked layers over time. Two properties
// worth locking: (1) every trace shares the SAME stackgroup so Plotly actually
// stacks them, and (2) the value axis is sized to the per-year STACK SUM, not any
// single series' peak — otherwise the top layer would clip out of frame. We capture
// the traces + layout the chart hands Plotly; plotlyBundle is mocked.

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

import StackedArea from './StackedArea.jsx';

beforeAll(() => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});

afterEach(() => { cleanup(); reactState.traces = null; reactState.layout = null; });

describe('StackedArea', () => {
  it('renders no traces for empty series (never throws)', () => {
    render(<StackedArea series={[]} />);
    expect(reactState.traces).toEqual([]);
  });

  it('puts every series in the same stackgroup and maps data to x=year / y=value', () => {
    const series = [
      { name: 'Açaí', data: [{ y: 2020, v: 3 }, { y: 2021, v: 4 }] },
      { name: 'Babaçu', data: [{ y: 2020, v: 2 }, { y: 2021, v: 1 }] },
    ];
    render(<StackedArea series={series} />);
    const t = reactState.traces;
    expect(t).toHaveLength(2);
    expect(t.every((tr) => tr.stackgroup === 'one')).toBe(true);
    expect(t[0].x).toEqual([2020, 2021]);
    expect(t[0].y).toEqual([3, 4]);
  });

  it('sizes the y axis to the per-year STACK SUM, not a single series peak', () => {
    // Five series each peaking at 10 in the same year → stacked sum 50. A bug that
    // used the single-series max (10) could never produce a top tick ≥ 50.
    const series = Array.from({ length: 5 }, (_, i) => ({
      name: `S${i}`,
      data: [{ y: 2020, v: 10 }, { y: 2021, v: 1 }],
    }));
    render(<StackedArea series={series} />);
    const tickvals = reactState.layout.yaxis.tickvals;
    expect(Array.isArray(tickvals)).toBe(true); // positive max → fixed pt-BR array ticks
    expect(Math.max(...tickvals)).toBeGreaterThanOrEqual(50);
  });

  it('falls back to the palette colour and a default name when a series omits them', () => {
    const series = [{ data: [{ y: 2020, v: 5 }] }]; // no name, no color
    render(<StackedArea series={series} />);
    const tr = reactState.traces[0];
    expect(tr.line.color).toBeTruthy(); // palette fallback resolved to a colour
    expect(tr.fillcolor).toBeTruthy();
    expect(tr.name).toBe('Série 1'); // name || code || `Série ${i+1}`
  });

  it('prefers name, then code, for the trace label', () => {
    render(<StackedArea series={[{ code: '0801', data: [] }]} />);
    expect(reactState.traces[0].name).toBe('0801');
  });

  // A layer that lacks a year another has: Plotly stacked it as zero by itself, through a
  // point with no index, whose hover read Plotly's "-" (and logged a warning). Valor e volume
  // inserted 1.349 of those over MDIC COMEX (measured 2026-12-04). Each layer now carries
  // every year, with a null where it has none, and the hover says "—".
  it('gives each layer every year of the stack, with a null and a "—" where it has none', () => {
    const full = { name: 'Açaí', data: [{ y: 2000, v: 1 }, { y: 2001, v: 2 }, { y: 2002, v: 3 }] };
    const series = [
      full,
      { name: 'Babaçu', data: [{ y: 2000, v: 4 }, { y: 2002, v: 5 }] },   // skips 2001
      { name: 'Cacau', data: [{ y: 2002, v: 0.5 }] },                     // starts in 2002
    ];
    render(<StackedArea series={series} />);
    const [a, b, c] = reactState.traces;
    expect(b.x).toEqual([2000, 2001, 2002]);
    expect(b.y).toEqual([4, null, 5]);
    expect(b.hovertext).toEqual(['4,00', '—', '5,00']);
    expect(c.x).toEqual([2000, 2001, 2002]);
    expect(c.y).toEqual([null, null, 0.5]);
    expect(c.hovertext).toEqual(['—', '—', '0,50']);
    // The layer that had every year is untouched, and the axis still sizes to the stack.
    expect(a.x).toEqual([2000, 2001, 2002]);
    expect(a.y).toEqual([1, 2, 3]);
    expect(Math.max(...reactState.layout.yaxis.tickvals)).toBeGreaterThanOrEqual(8.5);
  });

  it('a stack whose layers share their years is drawn exactly as given', async () => {
    const { withEveryYear } = await import('./StackedArea.jsx');
    const series = [
      { name: 'A', data: [{ y: 2020, v: 1 }, { y: 2021, v: 2 }] },
      { name: 'B', data: [{ y: 2020, v: null }, { y: 2021, v: 3 }] },   // a null is a year it has
    ];
    const out = withEveryYear(series, 'v');
    expect(out[0]).toBe(series[0]);
    expect(out[1]).toBe(series[1]);
  });

  it('shows the Plotly legend by default and hides it when showLegend=false', () => {
    // Default keeps the native legend (ViewValueVolume relies on it).
    render(<StackedArea series={[{ name: 'A', data: [{ y: 2020, v: 1 }] }]} />);
    expect(reactState.layout.showlegend).toBe(true);
    cleanup();
    // Callers with their own legend (ViewQuality, ViewCuratedAnalyses) opt out so
    // the two legends don't duplicate.
    render(<StackedArea series={[{ name: 'A', data: [{ y: 2020, v: 1 }] }]} showLegend={false} />);
    expect(reactState.layout.showlegend).toBe(false);
  });

});

// v1.108.58: the Valor agregado marks COMEX's open year "2026 (parcial)" on the axis and in the
// hover. Plotly writes the unified hover's title from the x axis, so the mark travels as the
// axis's labelalias. The other screens with a StackedArea (Valor e volume, Qualidade dos dados)
// pass no xLabelAlias and must get the chart they always got: rendered with and without the prop,
// the WHOLE layout and the traces differ only in xaxis.labelalias, plus the ticktext of a one-year
// axis, which Plotly takes as given (see yearAxis). Without the prop, and with null, nothing moves.
describe('StackedArea · xLabelAlias (v1.108.58)', () => {
  const ALIAS = { 2026: '2026 (parcial)' };
  const anos = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const camada = (name, ys) => ({ name, data: ys.map((y, i) => ({ y, v: i + 1 })) });
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const ler = (props) => {
    cleanup();
    render(<StackedArea {...props} />);
    return { semChave: !('labelalias' in reactState.layout.xaxis), traces: clone(reactState.traces), layout: clone(reactState.layout) };
  };

  it.each([
    ['a long span (auto ticks)', [camada('A', anos(1997, 2026)), camada('B', anos(1997, 2026))]],
    ['a short span (one tick a year)', [camada('A', anos(2022, 2026)), camada('B', anos(2023, 2026))]],
    ['one year, named by the alias (an array tick)', [camada('A', [2026])]],
    ['one year the alias does not name', [camada('A', [2025])]],
    ['no layer', []],
  ])('%s: only the year\'s name changes, and only with the prop', (_caso, series) => {
    const sem = ler({ series, label: 'US$ bi', showLegend: false });
    expect(sem.semChave).toBe(true);
    expect(JSON.stringify(sem.layout)).not.toContain('labelalias');
    expect(ler({ series, label: 'US$ bi', showLegend: false, xLabelAlias: null })).toEqual(sem);
    const com = ler({ series, label: 'US$ bi', showLegend: false, xLabelAlias: ALIAS });
    expect(com.traces).toEqual(sem.traces);
    const esperado = clone(sem.layout);
    esperado.xaxis.labelalias = ALIAS;
    if (esperado.xaxis.tickmode === 'array') {
      esperado.xaxis.ticktext = esperado.xaxis.tickvals.map((y) => ALIAS[y] ?? String(y));
    }
    expect(com.layout).toEqual(esperado);
  });
});
