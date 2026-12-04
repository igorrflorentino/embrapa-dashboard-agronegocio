// StackedPanels.test.jsx — small-multiples: one stacked panel per series, each
// pinned to its OWN x/y subplot pair. Regression lock: binding only the y axis (the
// old bug) left x2…xN undefined → an invalid Plotly layout that threw and blanked
// "Painéis". This captures the traces + layout the chart builds and asserts every
// panel gets a MATCHED x and y axis, plus an independent grid. plotlyBundle mocked.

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

import StackedPanels from './StackedPanels.jsx';

beforeAll(() => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});

afterEach(() => { cleanup(); reactState.traces = null; reactState.layout = null; });

const SERIES = [
  { label: 'PEVS valor', bancoShort: 'IBGE', unit: 'R$ bi', data: [{ y: 2020, v: 3 }, { y: 2021, v: 4 }] },
  { label: 'COMEX FOB', bancoShort: 'MDIC', unit: 'US$ bi', data: [{ y: 2020, v: 9 }, { y: 2021, v: 8 }] },
  { label: 'Comtrade', bancoShort: 'UN', unit: 'US$ bi', data: [{ y: 2020, v: 5 }, { y: 2021, v: 6 }] },
];

describe('StackedPanels', () => {
  it('renders an empty plot for no series (never throws)', () => {
    render(<StackedPanels series={[]} />);
    expect(reactState.traces).toEqual([]);
  });

  it('binds each trace to its OWN matched x AND y axis pair (the regression)', () => {
    render(<StackedPanels series={SERIES} />);
    const t = reactState.traces;
    expect(t).toHaveLength(3);
    expect(t[0]).toMatchObject({ xaxis: 'x', yaxis: 'y' });
    expect(t[1]).toMatchObject({ xaxis: 'x2', yaxis: 'y2' });
    expect(t[2]).toMatchObject({ xaxis: 'x3', yaxis: 'y3' });
    // No trace may omit either axis — that's exactly what blanked the panel before.
    t.forEach((tr) => {
      expect(tr.xaxis).toBeTruthy();
      expect(tr.yaxis).toBeTruthy();
    });
  });

  it('declares an independent grid with one row per series', () => {
    render(<StackedPanels series={SERIES} />);
    expect(reactState.layout.grid).toMatchObject({
      rows: 3,
      columns: 1,
      pattern: 'independent',
    });
    // A matched x AND y axis object exists for every panel.
    expect(reactState.layout.xaxis).toBeTruthy();
    expect(reactState.layout.xaxis2).toBeTruthy();
    expect(reactState.layout.xaxis3).toBeTruthy();
    expect(reactState.layout.yaxis).toBeTruthy();
    expect(reactState.layout.yaxis2).toBeTruthy();
    expect(reactState.layout.yaxis3).toBeTruthy();
  });

  it('locks the stacked panels to a shared year range and only labels the bottom row', () => {
    render(<StackedPanels series={SERIES} />);
    // Secondary panels match the first panel's x range (synchronised zoom/pan).
    expect(reactState.layout.xaxis2.matches).toBe('x');
    expect(reactState.layout.xaxis3.matches).toBe('x');
    // Only the bottom panel (last) shows tick labels, so they read as one axis.
    expect(reactState.layout.xaxis.showticklabels).toBe(false);
    expect(reactState.layout.xaxis3.showticklabels).toBe(true);
  });

  it('maps each series data to x=year / y=value', () => {
    render(<StackedPanels series={SERIES} />);
    expect(reactState.traces[1].x).toEqual([2020, 2021]);
    expect(reactState.traces[1].y).toEqual([9, 8]);
  });
});

// The line charts' treatment of a gap (isolatedPoints.js), panel by panel. Measured on
// 2026-12-04 in the Cruzamento de fontes, Painéis, 2020 to 2020: each panel held one point,
// drawn as a bare "move to", and both panels stood empty while the hover read the values.
describe('StackedPanels — what a panel cannot draw by itself', () => {
  const markersOf = (traces) => traces.filter((t) => t.mode === 'markers');
  const fillsOf = (traces) => traces.filter((t) => t.mode === 'none');
  const linesOf = (traces) => traces.filter((t) => t.mode === 'lines');

  it('draws a panel’s lone year as a marker, in that panel (Painéis, 2020 to 2020)', () => {
    render(<StackedPanels series={[
      { label: 'PEVS valor', unit: 'R$ bi', color: '#aa0000', data: [{ y: 2020, v: 5.244 }] },
      { label: 'COMEX FOB', unit: 'US$ bi', color: '#0000aa', data: [{ y: 2020, v: 44.317 }] },
    ]} />);
    expect(markersOf(reactState.traces)).toEqual([
      expect.objectContaining({ x: [2020], y: [5.244], xaxis: 'x', yaxis: 'y', marker: { color: '#aa0000', size: 6 } }),
      expect.objectContaining({ x: [2020], y: [44.317], xaxis: 'x2', yaxis: 'y2', marker: { color: '#0000aa', size: 6 } }),
    ]);
    // A single year: Plotly centres the axis on it, so there is nothing to clip.
    expect(reactState.layout.xaxis.autorangeoptions).toBeUndefined();
  });

  it('clips the year range on EVERY panel’s axis when a marker would widen it', () => {
    render(<StackedPanels series={[
      { label: 'A', data: [{ y: 2018, v: 1 }, { y: 2019, v: 2 }, { y: 2020, v: 3 }, { y: 2021, v: 4 }] },
      { label: 'B', data: [{ y: 2018, v: 5 }, { y: 2019, v: 6 }, { y: 2020, v: null }, { y: 2021, v: 7 }] },
    ]} />);
    expect(markersOf(reactState.traces)).toEqual([expect.objectContaining({ x: [2021], xaxis: 'x2', yaxis: 'y2' })]);
    const clip = { clipmin: 2018, clipmax: 2021 };
    expect(reactState.layout.xaxis.autorangeoptions).toEqual(clip);
    expect(reactState.layout.xaxis2.autorangeoptions).toEqual(clip);
    // The clip joins the axis; it takes nothing away from it.
    expect(reactState.layout.xaxis2).toMatchObject({ matches: 'x', showticklabels: true, tickmode: 'linear', dtick: 1 });
  });

  it('breaks a panel’s line at a year its series skips, and fills each run in that panel', () => {
    render(<StackedPanels series={[
      { label: 'A', data: [{ y: 2015, v: 1 }, { y: 2016, v: 2 }, { y: 2017, v: 3 }, { y: 2018, v: 4 }, { y: 2019, v: 5 }] },
      { label: 'B', data: [{ y: 2015, v: 6 }, { y: 2016, v: 7 }, { y: 2018, v: 8 }, { y: 2019, v: 9 }] },
    ]} />);
    const [a, b] = linesOf(reactState.traces);
    // A has no gap: the trace it always had, its fill on it.
    expect(a).toMatchObject({ x: [2015, 2016, 2017, 2018, 2019], fill: 'tozeroy', xaxis: 'x', yaxis: 'y' });
    // B skips 2017: the year comes back as a null, and B's fill splits in its own panel.
    expect(b.x).toEqual([2015, 2016, 2017, 2018, 2019]);
    expect(b.y).toEqual([6, 7, null, 8, 9]);
    expect(b.fill).toBeUndefined();
    expect(fillsOf(reactState.traces)).toEqual([
      expect.objectContaining({ x: [2015, 2016], y: [6, 7], fill: 'tozeroy', xaxis: 'x2', yaxis: 'y2' }),
      expect.objectContaining({ x: [2018, 2019], y: [8, 9], fill: 'tozeroy', xaxis: 'x2', yaxis: 'y2' }),
    ]);
    // Fills first, then the lines, then the markers: every area sits under every line.
    expect(reactState.traces.map((t) => t.mode)).toEqual(['none', 'none', 'lines', 'lines']);
  });
});
