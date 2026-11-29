// FlagBars.test.jsx — 100%-stacked horizontal quality-flag bars. Two properties
// worth locking: (1) one horizontal, stack-grouped trace per flag mapped to the
// row fractions, and (2) the Plotly-native legend is opt-out via `showLegend`
// so ViewQuality (which draws its own qa-legend row) doesn't render two legends.
// We capture the traces + layout the chart hands Plotly; plotlyBundle is mocked.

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

import FlagBars from './FlagBars.jsx';

beforeAll(() => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});

afterEach(() => { cleanup(); reactState.traces = null; reactState.layout = null; });

const FLAGS = [
  { id: 'OK', label: 'Sem ressalva', color: '#0a0' },
  { id: 'MISSING_VALUE', label: 'Sem valor', color: '#c90' },
];
const ROWS = [
  { name: 'Açaí (fruto)', OK: 0.9, MISSING_VALUE: 0.1 },
  { name: 'Castanha-do-pará', OK: 1, MISSING_VALUE: 0 },
];

describe('FlagBars', () => {
  it('renders no traces when there are no rows or no flags (never throws on flags[0])', () => {
    render(<FlagBars rows={[]} flags={FLAGS} />);
    expect(reactState.traces).toEqual([]);
    cleanup();
    render(<FlagBars rows={ROWS} flags={[]} />);
    expect(reactState.traces).toEqual([]);
  });

  it('builds one horizontal stacked trace per flag, mapped to the row fractions', () => {
    render(<FlagBars rows={ROWS} flags={FLAGS} labelKey="name" />);
    const t = reactState.traces;
    expect(t).toHaveLength(2);
    expect(t.every((tr) => tr.type === 'bar' && tr.orientation === 'h')).toBe(true);
    expect(reactState.layout.barmode).toBe('stack');
    expect(t[0].name).toBe('Sem ressalva');
    expect(t[0].y).toEqual(['Açaí (fruto)', 'Castanha-do-pará']);
    expect(t[0].x).toEqual([0.9, 1]);
    expect(t[1].x).toEqual([0.1, 0]);
  });

  it('shows the Plotly legend by default and hides it when showLegend=false', () => {
    render(<FlagBars rows={ROWS} flags={FLAGS} labelKey="name" />);
    expect(reactState.layout.showlegend).toBe(true);
    cleanup();
    // ViewQuality draws its own qa-legend row → opt out to avoid a duplicate legend.
    render(<FlagBars rows={ROWS} flags={FLAGS} labelKey="name" showLegend={false} />);
    expect(reactState.layout.showlegend).toBe(false);
  });
});

// The hover writes the share through the panel's rule for a part of a whole (v1.108.28):
// Plotly's `%{x:.1%}` rounded a segment under 0,05% to "0,0%", and the one beside it to
// "100,0%". vitest.setup.js loads the real formatters (data.js + seriesUtils.js).
describe('FlagBars — the hover rounds a share neither to zero nor to the whole (v1.108.28)', () => {
  const PROB = { id: 'PROBLEMATIC_VALUE', label: 'Valor provavelmente errado', color: '#c00' };

  it('"0,02%" and "99,98%", not "0,0%" and "100,0%"', () => {
    render(<FlagBars rows={[{ name: 'Açaí (fruto)', OK: 0.9998, PROBLEMATIC_VALUE: 0.0002 }]}
      flags={[FLAGS[0], PROB]} labelKey="name" />);
    const [ok, prob] = reactState.traces;
    expect(ok.customdata).toEqual(['99,98%']);
    expect(prob.customdata).toEqual(['0,02%']);
    expect(prob.hovertemplate).toBe('<b>%{y}</b> · Valor provavelmente errado: %{customdata}<extra></extra>');
  });

  it('reads the fraction barnorm draws: a row that does not sum to 1 is normalized, and a row with no marca reads "—"', () => {
    render(<FlagBars rows={[{ name: 'Castanha-do-pará', OK: 3, MISSING_VALUE: 1 },
      { name: 'Sem marca', OK: 0, MISSING_VALUE: 0 }]} flags={FLAGS} labelKey="name" />);
    const [ok, semValor] = reactState.traces;
    expect(ok.x).toEqual([3, 0]);   // the drawn values are untouched; barnorm scales them
    expect(ok.customdata).toEqual(['75,0%', '—']);
    expect(semValor.customdata).toEqual(['25,0%', '—']);
  });

  it('the axis keeps the digits a zoom needs: ".4~%", never the ".0%" that read "100%" on every tick', () => {
    // d3-format 1.4.5 (plotly.js 4.3.0): '.4~%' prints 0,2 as "20%" and 1 as "100%", like '.0%',
    // and 0,9995 as "99.95%" where '.0%' printed "100%" (Plotly swaps in the pt-BR comma).
    render(<FlagBars rows={ROWS} flags={FLAGS} labelKey="name" />);
    expect(reactState.layout.xaxis.tickformat).toBe('.4~%');
    expect(reactState.layout.xaxis.range).toEqual([0, 1]);
  });
});
