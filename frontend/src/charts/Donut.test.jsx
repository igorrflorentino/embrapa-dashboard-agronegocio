// Donut.test.jsx — the share-ring is pure SVG (no Plotly), so we render it and
// read the legend percentages + slice paths. Locks the M5 coercion: a missing or
// non-numeric valueKey must not produce NaN% legend text or a NaN-coordinate
// (blank) ring — Number(d[valueKey]) || 0 treats it as 0 IN THE GEOMETRY. The legend
// reads it as absent, "—" (v1.108.24): it used to print "0%", a zero nobody measured.

import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';

import Donut from './Donut.jsx';

afterEach(() => cleanup());

const legendPercents = (container) =>
  Array.from(container.querySelectorAll('.donut-legend .lval')).map((n) => n.textContent);

const slicePaths = (container) =>
  Array.from(container.querySelectorAll('svg path')).map((p) => p.getAttribute('d'));

describe('Donut — coerces missing/non-numeric values (M5)', () => {
  it('renders "—" (not NaN%, not 0%) for a datum missing the valueKey', () => {
    const { container } = render(
      <Donut data={[{ name: 'A', share: 0.75 }, { name: 'B' /* no share */ }]} />,
    );
    const pcts = legendPercents(container);
    expect(pcts).toEqual(['75%', '—']);
    expect(pcts.join(' ')).not.toMatch(/NaN/);
  });

  it('does not emit NaN coordinates in any slice path', () => {
    const { container } = render(
      <Donut data={[{ name: 'A', share: 0.5 }, { name: 'B', share: undefined }, { name: 'C', share: 0.5 }]} />,
    );
    slicePaths(container).forEach((d) => expect(d).not.toMatch(/NaN/));
  });

  it('treats a non-numeric value as 0 in the ring and as absent in the legend', () => {
    const { container } = render(
      <Donut data={[{ name: 'A', share: 0.6 }, { name: 'B', share: 'oops' }]} />,
    );
    const pcts = legendPercents(container);
    expect(pcts).toEqual(['60%', '—']);
    slicePaths(container).forEach((d) => expect(d).not.toMatch(/NaN/));
  });

  it('an all-missing dataset yields "—" in the legend and a blank-safe (NaN-free) ring', () => {
    const { container } = render(<Donut data={[{ name: 'A' }, { name: 'B', share: null }]} />);
    expect(legendPercents(container)).toEqual(['—', '—']);
    slicePaths(container).forEach((d) => expect(d).not.toMatch(/NaN/));
  });

  it('still renders correct shares for fully-populated data', () => {
    const { container } = render(
      <Donut data={[{ name: 'A', share: 0.4 }, { name: 'B', share: 0.6 }]} />,
    );
    expect(legendPercents(container)).toEqual(['40%', '60%']);
  });
});

describe('Donut — single 100% slice renders a visible ring, not a blank one (NUM-3)', () => {
  it('draws a full <circle> (not a zero-length arc path) for a lone 100% slice', () => {
    // The common single-product selection: one datum at share=1.0. A path arc whose
    // start/end coincide is omitted by the renderer (blank ring); we draw a circle.
    const { container } = render(<Donut data={[{ name: 'Açaí', share: 1, color: 'var(--viz-1)' }]} />);
    expect(legendPercents(container)).toEqual(['100%']);
    // The outer ring is now a full circle of radius r (size/2 = 80), plus the inner
    // white hole — so there are two <circle>s and NO slice <path>.
    const circles = container.querySelectorAll('svg circle');
    expect(circles.length).toBe(2);
    expect(slicePaths(container)).toEqual([]);
    const outer = circles[0];
    expect(Number(outer.getAttribute('r'))).toBeGreaterThan(0);
    expect(outer.getAttribute('fill')).toBe('var(--viz-1)');
  });

  it('keeps drawing arc <path>s when the ring is split across multiple slices', () => {
    const { container } = render(
      <Donut data={[{ name: 'A', share: 0.5 }, { name: 'B', share: 0.5 }]} />,
    );
    // Two genuine wedges → two paths (the 0.5/0.5 endpoints are distinct, unaffected).
    expect(slicePaths(container).length).toBe(2);
    slicePaths(container).forEach((d) => expect(d).not.toMatch(/NaN/));
  });
});

// v1.108.24. The legend printed `(share × 100).toFixed(0)%`, so a positive share under 0,5%
// read "0%": ovinos (2.007 heads) and caprinos (1.970) in the Amapá herd of 2024, measured
// 2026-11-28, beside a species with no head at all.
describe('Donut — a positive share is never printed as "0%"', () => {
  it('keeps the first significant digit below 1%', () => {
    const { container } = render(
      <Donut data={[
        { name: 'Bubalino', share: 0.6537 },
        { name: 'Ovino', share: 0.003854 },
        { name: 'Caprino', share: 0.0003782 },
      ]} />,
    );
    expect(legendPercents(container)).toEqual(['65%', '0,4%', '0,04%']);
  });

  it('a measured zero is still "0%", and whole percentages stay whole', () => {
    const { container } = render(
      <Donut data={[{ name: 'A', share: 0.45 }, { name: 'B', share: 0.55 }, { name: 'C', share: 0 }]} />,
    );
    expect(legendPercents(container)).toEqual(['45%', '55%', '0%']);
  });
});

// v1.108.29. The legend guarded only the zero end (fmtPctSig, above): a slice from 99,5% on read
// "100%" beside one above zero. The values below are prod's nominal R$, read 2026-11-29, as the
// Visão geral's "Composição" draws them.
describe('Donut — a slice short of the whole is never printed as "100%"', () => {
  const shares = (...values) => {
    const total = values.reduce((s, v) => s + v, 0);
    return values.map((v) => v / total);
  };

  it('PAM, Brasil, 2025, soja and castanha de caju: "99,8%" and "0,2%", not "100%" and "0,2%"', () => {
    const [soja, caju] = shares(315194933000, 572430000);
    const { container } = render(
      <Donut data={[{ name: 'Soja (em grão)', share: soja }, { name: 'Castanha de caju', share: caju }]} />,
    );
    expect(legendPercents(container)).toEqual(['99,8%', '0,2%']);
  });

  it('PPM, Brasil, 2025, leite and lã: "99,9%" and "0,05%"', () => {
    const [leite, la] = shares(89486968000, 45825000);
    const { container } = render(
      <Donut data={[{ name: 'Leite', share: leite }, { name: 'Lã', share: la }]} />,
    );
    expect(legendPercents(container)).toEqual(['99,9%', '0,05%']);
  });

  it('PEVS, Amazonas, 1990, every product: madeira em tora, 99,87%, reads "99,9%"', () => {
    const [madeira, castanha, carvao, lenha] = shares(22637.615, 29.613, 0.0727, 0.0596);
    const { container } = render(
      <Donut data={[
        { name: 'Madeira em tora · extração', share: madeira },
        { name: 'Castanha-do-pará', share: castanha },
        { name: 'Carvão vegetal · extração', share: carvao },
        { name: 'Lenha · extração', share: lenha },
      ]} />,
    );
    expect(legendPercents(container)).toEqual(['99,9%', '0,1%', '0,0003%', '0,0003%']);
  });

  it('as many decimals as the remainder needs', () => {
    const { container } = render(
      <Donut data={[{ name: 'A', share: 0.99996 }, { name: 'B', share: 0.00004 }]} />,
    );
    expect(legendPercents(container)).toEqual(['99,996%', '0,004%']);
  });

  it('below 99,5% the largest slice stays a whole percentage', () => {
    const { container } = render(
      <Donut data={[{ name: 'A', share: 0.994 }, { name: 'B', share: 0.006 }]} />,
    );
    expect(legendPercents(container)).toEqual(['99%', '0,6%']);
  });
});
