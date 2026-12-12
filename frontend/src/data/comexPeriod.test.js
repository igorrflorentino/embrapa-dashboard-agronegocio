// comexPeriod.test.js — the single zero rule of COMEX, the JS half (data contract §3.9).
//
// The arithmetic is held to the SAME answers as the Python half (webapi/comex_period.py) by one
// fixture, tests/fixtures/comex_period_parity.json, which tests/test_comex_period.py reads too. The
// rest pins what only the browser does with it: the (UF × year) grid it fills, the per-product
// lines, and the guard a total reads.

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  censusGrid, censusProductSeries, comexRule, guardedCells, guardedYears, guardedZeroTotal,
  periodYears, wholeGapYears, zeroYears,
} from './comexPeriod.js';

const AQUI = dirname(fileURLToPath(import.meta.url));
const PARIDADE = JSON.parse(
  readFileSync(resolve(AQUI, '../../../tests/fixtures/comex_period_parity.json'), 'utf8'),
);
// The fixture is in the snapshot's own shape: the rule is read from it as from a snapshot.
const RULE = comexRule(PARIDADE);

const asc = (a, b) => a - b;
const byPair = (a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0);
const pairs = (cells) => [...cells]
  .flatMap(([y, origins]) => [...origins].map((o) => [y, o]))
  .sort(byPair);

describe('parity with comex_period.py (tests/fixtures/comex_period_parity.json)', () => {
  it.each(PARIDADE.periodYears)('periodYears: $case', ({ codes, expect: want }) => {
    expect([...periodYears(RULE.periods, codes)].sort(asc)).toEqual(want);
  });

  it.each(PARIDADE.guardedCells)('guardedCells: $case', ({ codes, flow, expect: want }) => {
    expect(pairs(guardedCells(RULE.hidden, codes, flow))).toEqual(want);
  });

  it.each(PARIDADE.guardedYears)('guardedYears: $case', ({ codes, flow, ufCodes, expect: want }) => {
    expect([...guardedYears(guardedCells(RULE.hidden, codes, flow), ufCodes)].sort(asc)).toEqual(want);
  });

  it.each(PARIDADE.zeroYears)('zeroYears: $case', (caso) => {
    const { rule, codes, flow, withRows, y0, y1, ufCodes, expect: want } = caso;
    const zeros = zeroYears(rule ? RULE : null, codes, flow, withRows, { y0, y1, ufCodes });
    expect([...zeros].sort(asc)).toEqual(want);
  });
});

describe('comexRule — both halves of the rule, or none', () => {
  it('reads the two fields of the snapshot; a banco with no hidden code sends an empty guard', () => {
    expect(comexRule({ codePeriods: { A: [2000, 2001] }, hiddenCells: {} }))
      .toEqual({ periods: { A: [2000, 2001] }, hidden: {} });
  });

  it('without either field there is no rule, and every caller reads COMEX as before it', () => {
    expect(comexRule({ codePeriods: PARIDADE.codePeriods })).toBeNull();
    expect(comexRule({ hiddenCells: PARIDADE.hiddenCells })).toBeNull();
    expect(comexRule({ codePeriods: PARIDADE.codePeriods, hiddenCells: null })).toBeNull();
    expect(comexRule({ codePeriods: [], hiddenCells: {} })).toBeNull(); // a list is not a map
    expect(comexRule(null)).toBeNull();
  });
});

// Carvão vegetal: the visible code 44021000, with rows 2007–2010; the hidden 44029000 exported
// from AM in 2008. AM and PA are Norte, SP Sudeste; ND is a pseudo-origin (no place).
const UFS = [
  { uf: 'PA', name: 'Pará', region: 'N' },
  { uf: 'AM', name: 'Amazonas', region: 'N' },
  { uf: 'SP', name: 'São Paulo', region: 'SE' },
];
const CARVAO = comexRule({
  codePeriods: { 44021000: [2007, 2010] },
  hiddenCells: {
    carvao: { codes: ['44021000'], hidden: ['44029000'], export: [[2008, 'AM']], import: [] },
  },
});
const MASSA = [{ code: '44021000', family: 'mass' }];

describe('censusGrid — the (UF × year) grid under the rule', () => {
  const rows = [
    { year: 2007, uf: 'PA', value: 10, q_mass: 5, q_vol: null, rows: 3 },
    { year: 2007, uf: 'ND', value: 1, q_mass: 1, q_vol: null, rows: 1 },
    { year: 2009, uf: 'PA', value: 12, q_mass: 6, q_vol: null, rows: 2 },
  ];
  const grid = () => censusGrid(rows, CARVAO, {
    codes: ['44021000'], flow: 'export', products: MASSA, gapYears: new Set([2010]), ufs: UFS,
  });
  const cell = (g, y, uf) => g.find((r) => r.year === y && r.uf === uf);

  it('creates the UF-year with no row inside the period at 0, with no Gold row behind it', () => {
    const am = cell(grid(), 2007, 'AM');
    expect(am).toEqual({
      year: 2007, uf: 'AM', name: 'Amazonas', region: 'N', value: 0,
      q_mass: 0, q_vol: null, q_count_stock: null, q_count_flow: null,
      rows: 0, noRow: true, noOperation: ['value', 'q_mass'], guardedOrigins: [],
    });
    // A row the source wrote is left as it was, and a pseudo-origin is never created.
    expect(cell(grid(), 2007, 'PA')).toBe(rows[0]);
    expect(grid().filter((r) => r.uf === 'ND')).toEqual([rows[1]]);
  });

  it('keeps the guarded cell absent, and the year\'s other rows name the guarded origin', () => {
    const g = grid();
    expect(cell(g, 2008, 'AM')).toBeUndefined();
    expect(cell(g, 2008, 'PA')).toMatchObject({ value: 0, noRow: true, guardedOrigins: ['AM'] });
    expect(cell(g, 2008, 'SP')).toMatchObject({ value: 0, noRow: true, guardedOrigins: ['AM'] });
  });

  it('a year the convention values in no row gets no value 0, only the quantity\'s', () => {
    expect(cell(grid(), 2010, 'SP')).toMatchObject({ value: null, q_mass: 0, noOperation: ['q_mass'] });
  });

  it('outside the period nothing is created', () => {
    expect(grid().some((r) => r.year < 2007 || r.year > 2010)).toBe(false);
  });

  it('a family is 0 only inside its own codes\' period: the mixed basket of #637', () => {
    // Soja (mass) all along, and a timber code (m³) that stopped in 2016.
    const rule = comexRule({
      codePeriods: { 12019000: [1997, 2026], 44032000: [1997, 2016] }, hiddenCells: {},
    });
    const products = [{ code: '12019000', family: 'mass' }, { code: '44032000', family: 'volume' }];
    const g = censusGrid([
      { year: 2015, uf: 'MA', value: 300, q_mass: 15, q_vol: null },
      { year: 2020, uf: 'MA', value: 280, q_mass: 14, q_vol: null },
    ], rule, { codes: ['12019000', '44032000'], flow: 'export', products, ufs: [] });
    expect(g[0]).toMatchObject({ q_vol: 0, noOperation: ['q_vol'] }); // the timber still existed
    expect(g[1].q_vol).toBeNull(); // in 2020 it had stopped: no m³ to be 0 of
    expect(g[1].noOperation).toBeUndefined();
  });

  it('a counted product\'s 0 goes to the counted production, never to the herd', () => {
    const rule = comexRule({ codePeriods: { '01061900': [2010, 2011] }, hiddenCells: {} });
    const products = [{ code: '01061900', family: 'count', measure_kind: 'flow' }];
    const [r] = censusGrid([{ year: 2011, uf: 'MT', value: 5, q_mass: null, q_vol: null }],
      rule, { codes: ['01061900'], flow: 'export', products, ufs: [] });
    expect(r).toMatchObject({ q_count_flow: 0, noOperation: ['q_count_flow'] });
    expect(r.q_count_stock).toBeUndefined();
  });

  it('without the rule the grid is the one it got', () => {
    expect(censusGrid(rows, null, { ufs: UFS })).toBe(rows);
  });

  it('a real row in a guarded cell keeps the family it lacks absent; the year\'s real rows name '
    + 'the guarded origins', () => {
    // A basket of carvão (mass) and a timber code (volume). In 2008 the hidden carvão code exported
    // from AM, and AM and PA exported timber, none of the visible carvão.
    const rule = comexRule({
      codePeriods: { 44021000: [2007, 2010], 44032000: [2007, 2010] },
      hiddenCells: CARVAO.hidden,
    });
    const products = [...MASSA, { code: '44032000', family: 'volume' }];
    const g = censusGrid([
      { year: 2008, uf: 'AM', value: 2, q_mass: null, q_vol: 1 },
      { year: 2008, uf: 'PA', value: 3, q_mass: null, q_vol: 1.5 },
      { year: 2009, uf: 'PA', value: 4, q_mass: null, q_vol: 2 },
    ], rule, { codes: ['44021000', '44032000'], flow: 'export', products, ufs: UFS });
    // AM: the hidden code operated there, in a family the client does not know; a 0 would deny it.
    expect(cell(g, 2008, 'AM')).toEqual(
      { year: 2008, uf: 'AM', value: 2, q_mass: null, q_vol: 1, guardedOrigins: ['AM'] },
    );
    // PA, the same year: nothing hidden there, so its missing mass is a 0 the rule wrote, and the
    // row names AM for the totals that cover it.
    expect(cell(g, 2008, 'PA')).toEqual({
      year: 2008, uf: 'PA', value: 3, q_mass: 0, q_vol: 1.5, noOperation: ['q_mass'],
      guardedOrigins: ['AM'],
    });
    expect(cell(g, 2008, 'SP')).toMatchObject({ value: 0, q_mass: 0, q_vol: 0, guardedOrigins: ['AM'] });
    // A year with no guarded cell, as before.
    expect(cell(g, 2009, 'PA')).toEqual(
      { year: 2009, uf: 'PA', value: 4, q_mass: 0, q_vol: 2, noOperation: ['q_mass'] },
    );
  });
});

describe('guardedZeroTotal — a total over created rows in a guarded year is a gap', () => {
  const criada = (uf, guardedOrigins) => ({ uf, value: 0, noRow: true, guardedOrigins });

  it('only created rows, and a guarded origin among those the total covers', () => {
    const ano = [criada('PA', ['AM']), criada('SP', ['AM'])];
    expect(guardedZeroTotal(ano)).toBe(true); // nationally: every origin
    expect(guardedZeroTotal(ano, (o) => o === 'AM' || o === 'PA')).toBe(true); // the Norte
    expect(guardedZeroTotal(ano, (o) => o === 'SP')).toBe(false); // the Sudeste
  });

  it('a row the source wrote keeps the total a sum; no guarded origin, no guard', () => {
    expect(guardedZeroTotal([criada('PA', ['AM']), { uf: 'SP', value: 5 }])).toBe(false);
    expect(guardedZeroTotal([criada('PA', [])])).toBe(false);
    expect(guardedZeroTotal([])).toBe(false);
  });

  it('a quantity is guarded on its own: no row measures it, beside another family\'s real row', () => {
    // 2008, carvão (mass) and timber (volume): PA exported timber and no carvão, SP nothing.
    const pa = { uf: 'PA', value: 3, q_mass: 0, q_vol: 1.5, noOperation: ['q_mass'], guardedOrigins: ['AM'] };
    const sp = { uf: 'SP', value: 0, q_mass: 0, q_vol: 0, noRow: true,
      noOperation: ['value', 'q_mass', 'q_vol'], guardedOrigins: ['AM'] };
    expect(guardedZeroTotal([pa, sp], null, 'q_mass')).toBe(true); // only zeros the rule wrote
    expect(guardedZeroTotal([pa, sp], null, 'q_vol')).toBe(false); // PA measured the timber
    expect(guardedZeroTotal([pa, sp], null, 'value')).toBe(false); // a real row: the value sums
    expect(guardedZeroTotal([pa, sp])).toBe(false); // the value is the default field
    expect(guardedZeroTotal([pa], (o) => o === 'AM' || o === 'PA', 'q_mass')).toBe(true); // the Norte
    expect(guardedZeroTotal([sp], (o) => o === 'SP', 'q_mass')).toBe(false); // the Sudeste
    // A family a row measured, a measured 0 included, is no gap.
    expect(guardedZeroTotal([{ ...pa, noOperation: [] }], null, 'q_mass')).toBe(false);
    // Without the year's guarded origins on any row, nothing is guarded.
    expect(guardedZeroTotal([{ ...pa, guardedOrigins: undefined }], null, 'q_mass')).toBe(false);
  });
});

describe('censusProductSeries — each product line gets its own code\'s zeros', () => {
  const series = { 44021000: [{ y: 2008, v: 5, q: 1, family: 'mass', rows: 3 }] };

  it('zero points in the code\'s period, a value gap in a year the convention cannot value', () => {
    const out = censusProductSeries(series, CARVAO, { products: MASSA, gapYears: new Set([2010]) });
    expect(out['44021000'].map((p) => p.y)).toEqual([2007, 2008, 2009, 2010]);
    expect(out['44021000'][0]).toEqual({
      y: 2007, v: 0, q: 0, vPriced: null, qPriced: null, family: 'mass', rows: 0, noRow: true,
      noOperation: ['v', 'q'],
    });
    // A line answers for its own code only: the hidden code's year is a zero of THIS code.
    expect(out['44021000'][1]).toBe(series['44021000'][0]);
    expect(out['44021000'][3]).toMatchObject({ v: null, q: 0, noOperation: ['q'] });
  });

  it('a product with no quantity family gets no quantity 0; without the rule, nothing changes', () => {
    const out = censusProductSeries({}, CARVAO, { products: [{ code: '44021000', family: null }] });
    expect(out['44021000'][0]).toMatchObject({ v: 0, q: null, noOperation: ['v'] });
    expect(censusProductSeries(series, null, { products: MASSA })).toBe(series);
  });
});

describe('wholeGapYears — the years no row is valued in', () => {
  it('the convention\'s gap years without the partial ones', () => {
    expect([...wholeGapYears({ valueGap: { years: [1997, 1998], partial: [1998] } })]).toEqual([1997]);
    expect(wholeGapYears({ valueGap: null }).size).toBe(0);
  });
});
