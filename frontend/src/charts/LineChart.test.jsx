// LineChart.test.jsx — the single annual line (+ area) of Visão geral, Perfil do produto,
// Valor × Volume, Produtividade, Qualidade, Perfil do território and the multi-source views.
// Locks the isolated point: a present value with no present neighbour is a one-point run of
// the line, which Plotly draws as nothing (a bare "move to", a fill of zero area), so the
// chart adds a marker for it — and ONLY for it: the line, its hover and the trend are the
// traces they were, and a gap stays open. Locks the two gaps the line used to draw across: a
// year missing from the data breaks the line, and a line with a gap fills each of its runs on
// its own, under the line, where one fill shaded the gap. We capture the traces handed to
// Plotly; plotlyBundle is mocked (jsdom cannot draw it), and the browser measurements are in
// the CHANGELOG entries of v1.108.17 and of this fix.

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

import LineChart from './LineChart.jsx';
import { baseLayout, yearAxis } from './_base';

// The year axis the chart always had: what it gets whenever no point is isolated. It is
// built from the years the chart draws (v1.108.25): a short span ticks once per year.
const plainYearAxis = (years) => baseLayout({ xaxis: yearAxis({}, years) }).xaxis;

beforeAll(() => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});

afterEach(() => {
  cleanup();
  reactState.traces = null;
  reactState.layout = null;
  delete window.linearFit;
});

const RED = '#aa0000';
const markersOf = (traces) => traces.filter((t) => t.mode === 'markers');
const fillsOf = (traces) => traces.filter((t) => t.mode === 'none');
const lineOf = (traces) => traces.find((t) => t.mode === 'lines' && t.name !== 'Tendência');

describe('LineChart — the isolated point', () => {
  it('draws a value with no present neighbour as a marker (440333, every reporter: price only in 2001)', () => {
    render(<LineChart data={[{ y: 2000, v: null }, { y: 2001, v: 177.4 }]} color={RED} label="R$/m³" />);
    const [line, ...rest] = reactState.traces;
    // The line keeps its gap: the absent 2000 stays null, never zero, never bridged.
    expect(line.mode).toBe('lines');
    expect(line.y).toEqual([null, 177.4]);
    expect(line.connectgaps).toBeUndefined();
    expect(rest).toEqual([
      {
        x: [2001],
        y: [177.4],
        type: 'scatter',
        mode: 'markers',
        marker: { color: RED, size: 6 },
        cliponaxis: false,
        name: 'R$/m³',
        showlegend: false,
        hoverinfo: 'skip',
      },
    ]);
    // The year axis stays where the line put it, 2000–2001: Plotly's padding around the
    // marker is clipped back, and the marker is drawn whole at the edge.
    expect(reactState.layout.xaxis).toEqual({
      ...plainYearAxis([2000, 2001]),
      autorangeoptions: { clipmin: 2000, clipmax: 2001 },
    });
  });

  it('draws the only point of a one-point series', () => {
    render(<LineChart data={[{ y: 2001, v: 5 }]} color={RED} />);
    expect(markersOf(reactState.traces)).toHaveLength(1);
    expect(markersOf(reactState.traces)[0].x).toEqual([2001]);
    // A single year: Plotly centres the axis on it, and the year is its only tick (v1.108.25),
    // where the auto ticks every half year read "2000 2001 2001 2002 2002".
    expect(reactState.layout.xaxis).toEqual(plainYearAxis([2001]));
    expect(reactState.layout.xaxis).toMatchObject({ tickmode: 'array', tickvals: [2001], ticktext: ['2001'] });
  });

  it('marks only the points without a present neighbour, and leaves every gap open', () => {
    const data = [
      { y: 2000, v: 4 }, // alone at the start
      { y: 2001, v: null },
      { y: 2002, v: 3 }, // alone between two gaps
      { y: 2003, v: null },
      { y: 2004, v: 5 }, // 2004–2005 are a drawn segment
      { y: 2005, v: 6 },
      { y: 2006, v: null },
      { y: 2007, v: 8 }, // alone at the end
    ];
    render(<LineChart data={data} color={RED} />);
    // The line is no longer the first trace: the fill of 2004–2005 is drawn under it.
    const line = lineOf(reactState.traces);
    expect(line.y).toEqual([4, null, 3, null, 5, 6, null, 8]);
    const [m] = markersOf(reactState.traces);
    expect(m.x).toEqual([2000, 2002, 2007]);
    expect(m.y).toEqual([4, 3, 8]);
  });

  it('reads zero as a value: a lone zero is drawn, and a zero joins its neighbour', () => {
    render(<LineChart data={[{ y: 2000, v: null }, { y: 2001, v: 0 }, { y: 2002, v: null }]} color={RED} />);
    expect(markersOf(reactState.traces)[0].y).toEqual([0]);
    cleanup();
    render(<LineChart data={[{ y: 2000, v: 0 }, { y: 2001, v: 5 }]} color={RED} />);
    expect(markersOf(reactState.traces)).toEqual([]);
  });

  it('honours valueKey', () => {
    render(<LineChart data={[{ y: 2000, q: null }, { y: 2001, q: 171 }]} valueKey="q" color={RED} />);
    expect(markersOf(reactState.traces)[0].y).toEqual([171]);
  });

  it('renders exactly the trace and the axis it always rendered when every point has a neighbour', () => {
    // A gap that isolates nothing: 2002 still has 2003 beside it.
    render(<LineChart data={[{ y: 2001, v: null }, { y: 2002, v: 2 }, { y: 2003, v: 3 }]} color={RED} label="t" />);
    expect(reactState.traces).toEqual([
      {
        x: [2001, 2002, 2003],
        y: [null, 2, 3],
        type: 'scatter',
        mode: 'lines',
        line: { color: RED, width: 2, shape: 'linear' },
        fill: 'tozeroy',
        fillcolor: 'rgba(170, 0, 0, 0.1)',
        hovertext: ['—', '2,00', '3,00'],
        hovertemplate: '<b>%{x}</b>  %{hovertext}<extra></extra>',
        name: 't',
      },
    ]);
    expect(reactState.layout.xaxis).toEqual(plainYearAxis([2001, 2002, 2003]));
  });

  it('keeps the hover and the trend as they were, fills under the line and draws the marker last', () => {
    // A stand-in fit: the chart only reads `line` from it.
    window.linearFit = () => ({ line: [{ y: 2000, v: 1 }, { y: 2004, v: 5 }] });
    const data = [{ y: 2000, v: 1 }, { y: 2001, v: 2 }, { y: 2002, v: null }, { y: 2003, v: 4 }, { y: 2004, v: null }];
    render(<LineChart data={data} color={RED} label="t" trend />);
    const [area, line, trend, marker] = reactState.traces;
    expect(reactState.traces).toHaveLength(4);
    // The line has a gap, so its fill moves to a trace of its own, under it, over 2000–2001
    // only: the lone 2003 has no area.
    expect(area).toMatchObject({ mode: 'none', fill: 'tozeroy', fillcolor: 'rgba(170, 0, 0, 0.1)', x: [2000, 2001] });
    expect(line).toMatchObject({
      mode: 'lines',
      hovertext: ['1,00', '2,00', '—', '4,00', '—'],
      hovertemplate: '<b>%{x}</b>  %{hovertext}<extra></extra>',
    });
    expect(line.fill).toBeUndefined();
    expect(line.legendgroup).toBeUndefined();
    expect(trend).toEqual({
      x: [2000, 2004],
      y: [1, 5],
      type: 'scatter',
      mode: 'lines',
      line: { color: RED, width: 1.5, dash: 'dash' },
      opacity: 0.55,
      hoverinfo: 'skip',
      name: 'Tendência',
      showlegend: false,
    });
    // The marker neither fills nor hovers: the line already answers the hover at 2003.
    expect(marker).toMatchObject({ mode: 'markers', x: [2003], y: [4], hoverinfo: 'skip', cliponaxis: false });
    expect(marker.fill).toBeUndefined();
    expect(marker.legendgroup).toBeUndefined();
    // The clip is the line's own span, which holds the whole trend.
    expect(reactState.layout.xaxis.autorangeoptions).toEqual({ clipmin: 2000, clipmax: 2004 });
  });

  it('draws nothing extra for an empty series', () => {
    render(<LineChart data={[]} color={RED} />);
    expect(reactState.traces).toHaveLength(1);
  });
});

describe('LineChart — no area and no line across a gap', () => {
  it('fills each run on its own, under the line, and nothing across the gap', () => {
    const data = [{ y: 2000, v: 1 }, { y: 2001, v: 2 }, { y: 2002, v: null }, { y: 2003, v: 4 }, { y: 2004, v: 5 }];
    render(<LineChart data={data} color={RED} label="t" />);
    const area = {
      type: 'scatter',
      mode: 'none',
      fill: 'tozeroy',
      fillcolor: 'rgba(170, 0, 0, 0.1)',
      name: 't',
      showlegend: false,
      hoverinfo: 'skip',
    };
    expect(reactState.traces).toEqual([
      { x: [2000, 2001], y: [1, 2], ...area },
      { x: [2003, 2004], y: [4, 5], ...area },
      {
        x: [2000, 2001, 2002, 2003, 2004],
        y: [1, 2, null, 4, 5],
        type: 'scatter',
        mode: 'lines',
        line: { color: RED, width: 2, shape: 'linear' },
        hovertext: ['1,00', '2,00', '—', '4,00', '5,00'],
        hovertemplate: '<b>%{x}</b>  %{hovertext}<extra></extra>',
        name: 't',
      },
    ]);
    // No marker, so the year axis is the one the chart always had.
    expect(reactState.layout.xaxis).toEqual(plainYearAxis([2000, 2001, 2002, 2003, 2004]));
  });

  it('breaks the line and its fill at a year missing from the data (440392, every reporter: the price)', () => {
    // No value 2018–2021 or 2023, and no 2022 at all: the line joined 2021 to 2023 in the
    // array, and the one fill shaded 2018–2023 under a ramp from 585 to 557 R$/m³.
    const data = [2015, 2016, 2017, 2018, 2019, 2020, 2021, 2023, 2024].map((y) => ({ y, v: null }));
    data[0].v = 600;
    data[1].v = 590;
    data[2].v = 585.41;
    data[8].v = 556.62;
    render(<LineChart data={data} color={RED} label="R$/m³" />);
    const line = lineOf(reactState.traces);
    expect(line.x).toEqual([2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024]);
    expect(line.y).toEqual([600, 590, 585.41, null, null, null, null, null, null, 556.62]);
    expect(line.fill).toBeUndefined();
    expect(fillsOf(reactState.traces).map((f) => f.x)).toEqual([[2015, 2016, 2017]]);
    expect(markersOf(reactState.traces).map((m) => m.x)).toEqual([[2024]]);
    expect(reactState.layout.xaxis.autorangeoptions).toEqual({ clipmin: 2015, clipmax: 2024 });
  });

  it('keeps a line with no gap exactly as it was: one trace, its own fill', () => {
    render(<LineChart data={[{ y: 2000, v: 1 }, { y: 2001, v: 2 }]} color={RED} />);
    expect(reactState.traces).toHaveLength(1);
    expect(reactState.traces[0]).toMatchObject({ mode: 'lines', fill: 'tozeroy', x: [2000, 2001] });
  });
});
