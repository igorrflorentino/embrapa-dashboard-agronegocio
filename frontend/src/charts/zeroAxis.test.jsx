// zeroAxis.test.jsx — the value axis of a chart whose series is ZERO everywhere it was
// measured (v1.108.24). Plotly ranges such a series 0 to 1 and ticks it in fifths, and the
// `~s` fallback wrote those fractions with the SI milli prefix: "200m … 800m cabeças" under
// codornas × AP (Perfil do produto) and "R$ 500m" under açaí × RS (Perfil do território),
// measured 2026-11-28. The axis now has one tick, "0". A chart with NO figure keeps the old
// fallback: an axis reading "0" there would claim a zero nobody measured.
//
// We capture the layout handed to Plotly; plotlyBundle is mocked (jsdom cannot draw it).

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

import BarChart from './BarChart.jsx';
import LineChart from './LineChart.jsx';
import MultiLineChart from './MultiLineChart.jsx';
import StackedArea from './StackedArea.jsx';

beforeAll(() => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});

afterEach(() => {
  cleanup();
  reactState.traces = null;
  reactState.layout = null;
});

const ZERO_AXIS = { tickmode: 'array', tickvals: [0], ticktext: ['0'], rangemode: 'tozero' };
// The axis props the rule owns, read off the layout Plotly received.
const axisOf = (ax) => ({
  tickmode: ax.tickmode, tickvals: ax.tickvals, ticktext: ax.ticktext,
  tickformat: ax.tickformat, rangemode: ax.rangemode,
});
const years = (vals) => vals.map((v, i) => ({ y: 2015 + i, v }));

describe('LineChart — a series of zeros', () => {
  it('codornas × AP, 2015–2024: zero heads every year → one tick, "0"', () => {
    render(<LineChart data={years(Array(10).fill(0))} label="cabeças" />);
    expect(axisOf(reactState.layout.yaxis)).toEqual({ ...ZERO_AXIS, tickformat: undefined });
  });

  it('zeros with absent years in between are still a measured zero', () => {
    render(<LineChart data={years([0, null, 0, null])} label="R$" />);
    expect(reactState.layout.yaxis.ticktext).toEqual(['0']);
  });

  it('a series with no figure keeps Plotly’s own ticks: absence is not zero', () => {
    render(<LineChart data={years([null, null, null])} label="R$" />);
    expect(axisOf(reactState.layout.yaxis)).toEqual({
      tickmode: undefined, tickvals: undefined, ticktext: undefined,
      tickformat: '~s', rangemode: 'tozero',
    });
  });

  it('control: one year above zero gives the pt-BR ladder, as before', () => {
    render(<LineChart data={years([0, 0, 15e6])} label="R$" />);
    const ax = reactState.layout.yaxis;
    expect(ax.tickmode).toBe('array');
    expect(ax.ticktext).toEqual(['0', '5 mi', '10 mi', '15 mi']);
  });
});

describe('MultiLineChart — every series at zero', () => {
  it('one tick, "0", and the range starts at zero (the chart sets no rangemode itself)', () => {
    render(
      <MultiLineChart
        series={[{ name: 'Codornas', data: years([0, 0]) }, { name: 'Lã', data: years([0, null]) }]}
        label="cabeças"
      />,
    );
    expect(axisOf(reactState.layout.yaxis)).toEqual({ ...ZERO_AXIS, tickformat: undefined });
  });

  it('control: a species with heads beside a zero one keeps the ladder and sets no rangemode', () => {
    render(
      <MultiLineChart
        series={[{ name: 'Codornas', data: years([0, 0]) }, { name: 'Bovino', data: years([40, 58]) }]}
        label="cabeças"
      />,
    );
    const ax = reactState.layout.yaxis;
    expect(ax.ticktext).toEqual(['0', '20', '40', '60']);
    expect(ax.rangemode).toBeUndefined();
  });
});

describe('StackedArea — every layer at zero', () => {
  it('one tick, "0"', () => {
    render(<StackedArea series={[{ name: 'A', data: years([0, 0]) }, { name: 'B', data: years([0, 0]) }]} />);
    expect(axisOf(reactState.layout.yaxis)).toEqual({ ...ZERO_AXIS, tickformat: undefined });
  });

  it('layers with no figure keep Plotly’s own ticks: Number(null) is 0, and summed it was a zero', () => {
    render(<StackedArea series={[{ name: 'A', data: years([null, null]) }]} />);
    expect(axisOf(reactState.layout.yaxis)).toEqual({
      tickmode: undefined, tickvals: undefined, ticktext: undefined,
      tickformat: '~s', rangemode: 'tozero',
    });
  });
});

describe('BarChart — every bar at zero', () => {
  it('the value axis (x) has one tick, "0"', () => {
    render(<BarChart data={[{ name: 'A', value: 0 }, { name: 'B', value: 0 }]} valueKey="value" />);
    expect(reactState.layout.xaxis.ticktext).toEqual(['0']);
    expect(reactState.layout.xaxis.tickformat).toBeUndefined();
  });
});
