import { describe, expect, it, vi } from 'vitest';

// The figures a chart writes on itself (bar tips, value-axis ticks) never read "0" for a
// value that is not zero, and every tick label is its tick's value. Measured on 2026-12-04
// in the UF ranking of PAM soja in nominal R$ (the currency reforms leave 1974 at R$ 0,0014
// for Rio Grande do Sul): the ten bar tips read "0" from 1974 to 1981, and the axis of 1974
// read "0 · 0 · 0 · 0,002" under ticks every R$ 0,0005.
//
// `_base.jsx` reaches Plotly through its import; these are pure functions, so it is mocked,
// as in _base.colorbar.test.js.
vi.mock('./plotlyBundle', () => ({
  default: { react: () => {}, purge: () => {}, Plots: { resize: () => {} } },
}));

import { ptBrFigure, ptBrMagnitude, ptBrValueTicks } from './_base.jsx';
import { magnitudeParts } from './magnitude.js';

// The rules as they stood before, kept here only to prove that nothing they wrote right
// changed: ptBrMagnitude rounded with the ladder's decimals, and ptBrValueTicks handed map's
// index to `digits` (`tickvals.map(ptBrMagnitude)`).
function oldMagnitude(v, digits = null) {
  const { factor, suffix } = magnitudeParts(v);
  const scaled = v / factor;
  const txt = scaled.toLocaleString('pt-BR', {
    maximumFractionDigits: digits ?? (Math.abs(scaled) < 10 ? 1 : 0),
  });
  return suffix ? `${txt} ${suffix}` : txt;
}
function oldTicks(max) {
  const t = ptBrValueTicks(max);
  return t && t.tickvals.map(oldMagnitude);
}

/** The number a label names: "1,5 mi" → 1.500.000, "0,0005" → 0,0005. */
function valueOf(label) {
  const [num, suffix] = label.split(' ');
  const n = Number(num.replace(/\./g, '').replace(',', '.'));
  return n * ({ bi: 1e9, mi: 1e6, mil: 1e3 }[suffix] || 1);
}
const names = (label, v) => Math.abs(valueOf(label) - v) <= 1e-9 * Math.max(Math.abs(v), 1e-12);

// A log grid from 10⁻⁹ to 10¹³, both signs: every order of magnitude the data holds.
const grid = [];
for (let e = -9; e <= 13; e += 1 / 16) grid.push(10 ** e, -(10 ** e));

describe('ptBrFigure — a value that is not zero never reads as zero', () => {
  it('takes the decimals of its first significant digit when the default would read "0"', () => {
    expect(ptBrFigure(0.00139594, 1)).toBe('0,001');   // Rio Grande do Sul, soja, 1974
    expect(ptBrFigure(3.6e-8, 1)).toBe('0,00000004');  // Tocantins, the same ranking
    expect(ptBrFigure(-0.01, 1)).toBe('-0,01');
    expect(ptBrFigure(0.0003)).toBe('0,0003');          // toLocaleString's 3 decimals wrote "0"
  });

  it('a zero is "0", and absence is not its business', () => {
    expect(ptBrFigure(0, 1)).toBe('0');
    expect(ptBrFigure(NaN)).toBe(NaN.toLocaleString('pt-BR'));
  });

  it('any other value is exactly what toLocaleString wrote', () => {
    const changed = [];
    for (const v of grid) {
      for (const d of [0, 1, 2, 3]) {
        const old = v.toLocaleString('pt-BR', { maximumFractionDigits: d });
        if (/[1-9]/.test(old) && ptBrFigure(v, d) !== old) changed.push([v, d, old, ptBrFigure(v, d)]);
      }
    }
    expect(changed).toEqual([]);
  });
});

describe('ptBrMagnitude — the bar tips', () => {
  it('a tip below 0,05 names its value instead of "0"', () => {
    expect(ptBrMagnitude(0.00139594)).toBe('0,001');
    expect(ptBrMagnitude(0.0261)).toBe('0,03');        // Distrito Federal, 1985
    expect(ptBrMagnitude(0)).toBe('0');
  });

  it('every tip that read a non-zero figure reads the same', () => {
    const changed = grid
      .filter((v) => /[1-9]/.test(oldMagnitude(v)) && ptBrMagnitude(v) !== oldMagnitude(v));
    expect(changed).toEqual([]);
  });
});

describe('ptBrValueTicks — each label is its tick', () => {
  it('an axis of tenths of a thousandth names its ticks', () => {
    expect(ptBrValueTicks(0.00139594).ticktext).toEqual(['0', '0,0005', '0,001', '0,0015']);
    expect(oldTicks(0.00139594)).toEqual(['0', '0', '0', '0,002']);   // what it read
    expect(ptBrValueTicks(0.0194647).ticktext).toEqual(['0', '0,005', '0,01', '0,015', '0,02']);
  });

  it('over every magnitude, every label names its tick, and an axis that read right reads the same', () => {
    const wrong = [];
    const changed = [];
    for (const max of grid.filter((v) => v > 0)) {
      const t = ptBrValueTicks(max);
      if (!t) continue;
      t.tickvals.forEach((v, i) => { if (!names(t.ticktext[i], v)) wrong.push([max, v, t.ticktext[i]]); });
      const old = oldTicks(max);
      const oldRight = old.every((label, i) => names(label, t.tickvals[i]));
      if (oldRight && old.join('|') !== t.ticktext.join('|')) changed.push([max, old, t.ticktext]);
    }
    expect(wrong).toEqual([]);
    expect(changed).toEqual([]);
  });
});
