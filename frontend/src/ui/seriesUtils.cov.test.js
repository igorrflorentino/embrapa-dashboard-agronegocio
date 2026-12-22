// seriesUtils.cov.test.js — closes the remaining seriesUtils.js gap: corrColor
// (the correlation-cell tint, lines 118-120) plus the small VIZ_SCALE/vizColor and
// accumPct helpers the M2 contract test (seriesUtils.test.js) does not exercise.
//
// seriesUtils.js registers its helpers on `window` via a side-effect import.

import { describe, expect, it } from 'vitest';

import './seriesUtils.js';

describe('corrColor — correlation-cell tint (token-driven color-mix)', () => {
  it('a correlação AUSENTE é neutra, não verde', () => {
    // `null >= 0` is true in JS, so the cell with no base to correlate against came out
    // painted green — weak, but positive. It is the same defect as deltaUp, in the matrix.
    expect(window.corrColor(null)).toBe('var(--bg-surface-2)');
    expect(window.corrColor(undefined)).toBe('var(--bg-surface-2)');
    expect(window.corrColor(NaN)).toBe('var(--bg-surface-2)');
    // And the contrast that gives the guard its meaning: without it, the token would be the positive one.
    expect(window.corrColor(0.5)).toContain('--ok');
    expect(window.corrColor(-0.5)).toContain('--err');
  });

  it('positive r uses the institutional green --ok token', () => {
    const css = window.corrColor(0.5);
    expect(css).toContain('var(--ok)');
    expect(css).toContain('color-mix(in srgb');
    expect(css).toContain('transparent');
  });

  it('negative r uses the terracotta --err token', () => {
    const css = window.corrColor(-0.5);
    expect(css).toContain('var(--err)');
    expect(css).not.toContain('var(--ok)');
  });

  it('alpha scales with |r|: 0.12 floor at r=0, ~0.72 at |r|=1', () => {
    // pct = round((0.12 + |r|*0.6) * 100)
    expect(window.corrColor(0)).toContain('12%'); // floor
    expect(window.corrColor(1)).toContain('72%'); // 0.12 + 0.6 = 0.72
    expect(window.corrColor(-1)).toContain('72%');
  });

  it('r=0 is treated as non-negative (>= 0 → green)', () => {
    expect(window.corrColor(0)).toContain('var(--ok)');
  });
});

describe('VIZ_SCALE — a rampa categórica compartilhada', () => {
  it('tem os 10 tons e usa só tokens, nunca hex cru', () => {
    expect(window.VIZ_SCALE).toHaveLength(10);
    expect(window.VIZ_SCALE.every((c) => c.startsWith('var(--viz-'))).toBe(true);
  });
});

describe('accumPct — variação acumulada', () => {
  it('accumPct is the total percent change, NULL when the base cannot answer', () => {
    expect(window.accumPct(100, 150, 3)).toBeCloseTo(50, 6);
    // Absent or non-positive base: the ratio is UNDEFINED. Returning 0 here (what this
    // test asserted until v1.49.0) made the screen say "não variou" for a series that
    // went from R$ 0,47 bi to R$ 4,72 bi — the defect was pinned by the test itself.
    expect(window.accumPct(0, 150, 3)).toBeNull();
    expect(window.accumPct(-5, 150, 3)).toBeNull();
    expect(window.accumPct(null, 150, 3)).toBeNull();
    expect(window.accumPct(100, null, 3)).toBeNull();
  });

  // The span is the same argument cagrPct takes (v1.108.25): over zero years, the two extremes
  // are one point, and "Variação acumulada +0%" claimed a stability nobody measured.
  it('accumPct refuses a span of zero years, as cagrPct does', () => {
    expect(window.accumPct(260, 260, 0)).toBeNull();
    expect(window.accumPct(100, 150, 0)).toBeNull();
    expect(window.accumPct(100, 150)).toBeNull();
    expect(window.accumPct(100, 150, 1)).toBeCloseTo(50, 6);
  });


  it('pearson RECUSA sem base (n<2), mas mantém o 0 da variância zero', () => {
    // n<2 is a lack of DATA, and returning 0 there asserted perfect decorrelation over a
    // single point — measured on screen: with the window at 2023–2024 the whole PEVS matrix
    // showed "0,00" between madeira, carvão and lenha.
    expect(window.pearson([1], [1])).toBeNull();
    expect(window.pearson([], [])).toBeNull();
    // Zero variance keeps returning 0, and that is a DELIBERATE decision, recorded
    // in absenceGuard.test.js: a flat series is a measured property, not missing data.
    expect(window.pearson([2, 2, 2], [1, 5, 9])).toBe(0);
  });
});
