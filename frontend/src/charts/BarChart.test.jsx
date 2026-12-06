// BarChart.test.jsx — the bar-tip value label format. Compact magnitude by default
// ("2,9 bi") for monetary/aggregate values that would otherwise overflow the card;
// raw pt-BR ("3.500") when compact=false for UNIT metrics like kg/ha yield, where the
// magnitude word ("3,5 mil") misleads (audit CORR-1). plotlyBundle is mocked so we
// capture the traces BarChart hands to Plot and read the computed `text` array.

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';

const { reactState } = vi.hoisted(() => ({ reactState: { lastTraces: null } }));

vi.mock('./plotlyBundle', () => ({
  default: {
    react: (_el, traces) => { reactState.lastTraces = traces; },
    purge: () => {},
    Plots: { resize: () => {} },
  },
}));

import BarChart from './BarChart.jsx';

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(() => { cleanup(); reactState.lastTraces = null; });

const labels = () => reactState.lastTraces?.[0]?.text ?? [];

describe('BarChart value labels', () => {
  const data = [{ uf: 'PA', value: 2_900_918_362 }, { uf: 'MT', value: 3500 }];

  it('uses COMPACT magnitude labels by default (monetary / aggregate values)', () => {
    render(<BarChart data={data} valueKey="value" />);
    expect(labels()[0]).toBe('2,9 bi');
    expect(labels()[1]).toBe('3,5 mil');
  });

  it('compact={false} keeps the exact pt-BR integer (unit metrics like kg/ha) — audit CORR-1', () => {
    render(<BarChart data={data} valueKey="value" compact={false} />);
    expect(labels()[0]).toBe('2.900.918.362');
    expect(labels()[1]).toBe('3.500'); // NOT "3,5 mil" — a yield reads as the exact figure
  });

  // The UF ranking of PAM soja in nominal R$, 1974: the currency reforms leave every state
  // below R$ 0,05, and each tip read "0" beside bars of different lengths (measured
  // 2026-12-04). A measured zero still reads "0".
  it('a value that is not zero never reads "0" at its tip, in either mode', () => {
    const tiny = [{ uf: 'RS', value: 0.00139594 }, { uf: 'TO', value: 3.6e-8 }, { uf: 'AC', value: 0 }];
    render(<BarChart data={tiny} valueKey="value" />);
    expect(labels()).toEqual(['0,001', '0,00000004', '0']);
    cleanup();
    render(<BarChart data={[{ uf: 'XX', value: 0.0003 }, { uf: 'YY', value: 0 }]} valueKey="value" compact={false} />);
    expect(labels()).toEqual(['0,0003', '0']);
  });

  it('renders an empty label for a null value in either mode', () => {
    render(<BarChart data={[{ uf: 'XX', value: null }]} valueKey="value" compact={false} />);
    expect(labels()[0]).toBe('');
  });
});
