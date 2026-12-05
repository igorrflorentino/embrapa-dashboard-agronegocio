// hoverText.test.jsx — what each chart's hover label writes for a value that is not zero.
//
// Every chart below had a d3 number format in its hovertemplate (`%{y:,.2f}`, `%{x:.0%}`),
// which fixes the decimals for every point and so wrote "0,00" — or "0%" — for a value above
// zero. Measured on 2026-12-04 in the Perfil do produto, PAM soja, nominal R$: 1974 is
// R$ 0,0028 of value and R$ 3,6·10⁻¹⁰ per t, and both labels read "0,00". The chart now writes
// each figure itself (ptBrHoverNumber in _base.jsx, window.fmtPctPart for a share) into
// `hovertext` or `customdata`, and the template only inserts it. hoverFormatGuard.test.js
// keeps any template from formatting a number again; this file pins what each chart writes.
// plotlyBundle is mocked (jsdom cannot draw): we read the traces handed to Plotly.

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';

const { state } = vi.hoisted(() => ({ state: { traces: null } }));

vi.mock('./plotlyBundle', () => ({
  default: {
    react: (_el, traces) => { state.traces = traces; },
    purge: () => {},
    Plots: { resize: () => {} },
  },
}));

import BarChart from './BarChart.jsx';
import DualAxisLineChart from './DualAxisLineChart.jsx';
import Heatmap from './Heatmap.jsx';
import LagBars from './LagBars.jsx';
import LineChart from './LineChart.jsx';
import LorenzCurve from './LorenzCurve.jsx';
import MonthlyOverlay from './MonthlyOverlay.jsx';
import MultiLineChart from './MultiLineChart.jsx';
import RegionBars from './RegionBars.jsx';
import StackedArea from './StackedArea.jsx';
import StackedBars from './StackedBars.jsx';
import StackedPanels from './StackedPanels.jsx';
import YoYBars from './YoYBars.jsx';

beforeAll(() => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});

afterEach(() => {
  cleanup();
  state.traces = null;
});

// PAM soja, R$ nominal, as the Perfil do produto draws it (measured 2026-12-04).
const VALUE_1974 = 0.0028235770909090913;
const VALUE_1975 = 0.004187727636363636;
const PRICE_1974 = 3.584799608900079e-10;

const lineOf = () => state.traces.find((t) => t.mode === 'lines' || t.mode === 'lines+markers');

describe('the line charts write each year\'s figure', () => {
  it('LineChart: 1974 reads "0,003", not "0,00" (PAM soja, nominal R$)', () => {
    render(<LineChart data={[{ y: 1974, v: VALUE_1974 }, { y: 1975, v: VALUE_1975 }, { y: 1976, v: 64071.2 }]} label="R$" />);
    const line = lineOf();
    expect(line.hovertemplate).toBe('<b>%{x}</b>  %{hovertext}<extra></extra>');
    expect(line.hovertext).toEqual(['0,003', '0,004', '64.071,20']);
  });

  it('LineChart: the price of 1974, R$ 3,6·10⁻¹⁰ per t, reads with its first significant digit', () => {
    render(<LineChart data={[{ y: 1974, v: PRICE_1974 }, { y: 1975, v: 1907.2783103982456 }]} label="R$/t" />);
    expect(lineOf().hovertext).toEqual(['0,0000000004', '1.907,28']);
  });

  it('LineChart: a year missing from the data keeps every label at its own year', () => {
    render(<LineChart data={[{ y: 2021, v: 1 }, { y: 2023, v: VALUE_1974 }, { y: 2024, v: 2 }]} />);
    const line = lineOf();
    expect(line.x).toEqual([2021, 2022, 2023, 2024]);
    expect(line.hovertext).toEqual(['1,00', null, '0,003', '2,00']);
  });

  it('MultiLineChart', () => {
    render(<MultiLineChart series={[{ name: 'Soja', data: [{ y: 1974, v: VALUE_1974 }, { y: 1975, v: 12.5 }] }]} />);
    const line = lineOf();
    expect(line.hovertemplate).toBe('<b>%{x}</b>  %{hovertext}<extra>%{fullData.name}</extra>');
    expect(line.hovertext).toEqual(['0,003', '12,50']);
  });

  it('DualAxisLineChart, with the unit after the figure', () => {
    render(<DualAxisLineChart series={[{ label: 'Preço', unit: 'R$/t', data: [{ y: 1974, v: PRICE_1974 }, { y: 1975, v: 0.198905 }] }]} />);
    const line = lineOf();
    expect(line.hovertemplate).toBe('<b>%{x}</b>  %{hovertext} R$/t<extra>Preço</extra>');
    expect(line.hovertext).toEqual(['0,0000000004', '0,20']);
  });

  it('StackedPanels, with the unit after the figure', () => {
    render(<StackedPanels series={[{ label: 'Valor', unit: 'R$', data: [{ y: 1974, v: VALUE_1974 }, { y: 1975, v: VALUE_1975 }] }]} />);
    const line = lineOf();
    expect(line.hovertemplate).toBe('<b>%{x}</b>  %{hovertext} R$<extra>Valor</extra>');
    expect(line.hovertext).toEqual(['0,003', '0,004']);
  });

  it('MonthlyOverlay', () => {
    render(<MonthlyOverlay series={[{ name: '2024', data: [VALUE_1974, 5] }]} months={['Jan', 'Fev']} />);
    const line = lineOf();
    expect(line.hovertemplate).toBe('<b>%{x}</b>  %{hovertext}<extra>2024</extra>');
    expect(line.hovertext).toEqual(['0,003', '5,00']);
  });

  it('StackedArea, each layer its own figure', () => {
    render(<StackedArea series={[{ name: 'Soja', data: [{ y: 1974, v: VALUE_1974 }, { y: 1975, v: 3 }] }]} />);
    const [layer] = state.traces;
    expect(layer.hovertemplate).toBe('<b>%{fullData.name}</b>  %{hovertext}<extra></extra>');
    expect(layer.hovertext).toEqual(['0,003', '3,00']);
  });
});

describe('the bar charts and the heatmap write each figure', () => {
  it('StackedBars: the figure the band draws, its measured zero included', () => {
    render(
      <StackedBars
        rows={[{ uf: 'PA', ext: VALUE_1974, lav: 5 }, { uf: 'RJ', ext: null, lav: 8 }]}
        series={[{ id: 'ext', label: 'Extração' }, { id: 'lav', label: 'Lavoura' }]}
      />,
    );
    const [ext, lav] = state.traces;
    expect(ext.hovertemplate).toBe('<b>%{y}</b> · Extração: %{hovertext}<extra></extra>');
    expect(ext.hovertext).toEqual(['0,003', '0,00']);
    expect(lav.hovertext).toEqual(['5,00', '8,00']);
  });

  it('RegionBars, the UF count beside it', () => {
    render(<RegionBars data={[{ id: 'N', label: 'Norte', value: VALUE_1974, ufs: 7 }]} />);
    const [bars] = state.traces;
    expect(bars.hovertemplate).toBe('<b>%{x}</b>  %{hovertext}<br>%{customdata} UF<extra></extra>');
    expect(bars.hovertext).toEqual(['0,003']);
    expect(bars.customdata).toEqual([7]);
  });

  it('BarChart: the bar\'s figure and its base, the base in whole units from one up', () => {
    render(
      <BarChart
        data={[{ uf: 'PA', value: VALUE_1974, area: 0.4 }, { uf: 'MT', value: 3500, area: 1234.5 }]}
        hoverKey="area"
        hoverLabel="Área colhida (ha)"
      />,
    );
    const [bars] = state.traces;
    expect(bars.hovertemplate).toBe('<b>%{y}</b>  %{hovertext}<br>Área colhida (ha): %{customdata}<extra></extra>');
    expect(bars.hovertext).toEqual(['0,003', '3.500,00']);
    // `,.0f` wrote "0" for 0,4 ha and "1.235" for 1.234,5.
    expect(bars.customdata).toEqual(['0,4', '1.235']);
  });

  it('BarChart without a base writes one figure', () => {
    render(<BarChart data={[{ uf: 'PA', value: VALUE_1974 }]} />);
    const [bars] = state.traces;
    expect(bars.hovertemplate).toBe('<b>%{y}</b>  %{hovertext}<extra></extra>');
    expect(bars.hovertext).toEqual(['0,003']);
    expect(bars.customdata).toBeUndefined();
  });

  it('Heatmap: cell by cell, as Plotly reads z, and "—" in a gap (which does not hover)', () => {
    render(
      <Heatmap
        rows={[
          { id: 'PA', label: 'PA', values: [{ y: 1974, v: VALUE_1974 }, { y: 1975, v: 12 }] },
          { id: 'AM', label: 'AM', values: [{ y: 1975, v: VALUE_1975 }] },
        ]}
        valueLabel="R$"
      />,
    );
    const [heat] = state.traces;
    expect(heat.hovertemplate).toBe('<b>%{y}</b> · %{x}<br>%{hovertext} R$<extra></extra>');
    expect(heat.hovertext).toEqual([['0,003', '12,00'], ['—', '0,004']]);
    expect(heat.hoverongaps).toBe(false);
  });
});

describe('a change, a correlation and a share that are not zero', () => {
  it('YoYBars: a change under 0,005% keeps its first significant digit, and no `+` sign', () => {
    render(<YoYBars data={[{ y: 2020, v: 100 }, { y: 2021, v: 100.003 }, { y: 2022, v: 50.0015 }]} />);
    const [bars] = state.traces;
    expect(bars.hovertemplate).toBe('<b>%{x}</b>  %{hovertext}<extra></extra>');
    // `%{y:,.2f}%` wrote "0,00%" for 2021: "did not change".
    expect(bars.hovertext).toEqual(['0,003%', '-50,00%']);
  });

  it('LagBars: an r under 0,005 either way is not "r = 0,00"', () => {
    render(
      <LagBars
        profile={[{ lag: -1, corr: 0.0031 }, { lag: 0, corr: -0.0042 }, { lag: 1, corr: 0.45 }]}
        best={{ lag: 1, corr: 0.45 }}
      />,
    );
    const [bars] = state.traces;
    expect(bars.hovertemplate).toBe('defasagem %{customdata} m: r = %{hovertext}<extra></extra>');
    expect(bars.customdata).toEqual(['-1', '+0', '+1']);
    expect(bars.hovertext).toEqual(['0,003', '-0,004', '0,45']);
  });

  it('LorenzCurve: no share above zero reads "0%", none short of the whole reads "100%"', () => {
    // 1.000 equal units: the first holds 0,1% of the units and of the value, and the curve
    // reaches 99,9% one point before the whole. `.0%` wrote "0%" and "100%".
    render(<LorenzCurve values={Array.from({ length: 1000 }, () => 1)} />);
    const curve = state.traces.find((t) => t.name !== 'Igualdade');
    expect(curve.hovertemplate).toBe('% acum.: %{customdata[0]}<br>valor acum.: %{customdata[1]}<extra></extra>');
    expect(curve.customdata[0]).toEqual(['0%', '0%']);
    expect(curve.customdata[1]).toEqual(['0,1%', '0,1%']);
    expect(curve.customdata[500]).toEqual(['50%', '50%']);
    expect(curve.customdata[999]).toEqual(['99,9%', '99,9%']);
    expect(curve.customdata[1000]).toEqual(['100%', '100%']);
  });
});
