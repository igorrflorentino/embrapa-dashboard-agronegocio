// comexZeroRule.test.js — COMEX's single zero rule (data contract §3.9) through the client's entry
// points: the snapshot's decoration, the series and totals applyFilters sums from it, the
// Comparativo entre territórios, the basket cube and the per-UF product lines. Every one of them
// existed before the rule, and this file imports nothing else: on a tree without the rule each test
// fails on what it reads (a year the rule writes as 0 and the old reading leaves out, a total the
// guard keeps absent), not on an import. The rule's own arithmetic is in comexPeriod.test.js.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../ui/bancos.js'; // recordsEveryOperation: COMEX records every operation
import '../ui/views.js';
import '../ui/filtersSchema.js';
import '../ui/dataFilters.js'; // window.applyFilters
import '../ui/territoryCompare.js';
import { decorateSnapshot } from './decorate.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const jsonRes = (body) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });

const REGIONS = [{ id: 'N', name: 'Norte' }, { id: 'SE', name: 'Sudeste' }];
// Pará and Amazonas are Norte, São Paulo Sudeste.
const UFS = [
  { uf: 'PA', name: 'Pará', region: 'N', col: 1, row: 1 },
  { uf: 'AM', name: 'Amazonas', region: 'N', col: 0, row: 1 },
  { uf: 'SP', name: 'São Paulo', region: 'SE', col: 2, row: 3 },
];
// Carvão vegetal: the visible code 44021000 has rows from 2007 to 2010 (in some flow); the hidden
// 44029000 exported from AM in 2008.
const RULE_FIELDS = {
  codePeriods: { 44021000: [2007, 2010] },
  hiddenCells: {
    carvao: { codes: ['44021000'], hidden: ['44029000'], export: [[2008, 'AM']], import: [] },
  },
};

// The export snapshot: Pará exported in 2007 and 2009, nobody in 2008 and 2010.
function rawSnapshot(fields = RULE_FIELDS) {
  return {
    products: [{ code: '44021000', name: 'Carvão vegetal', family: 'mass' }],
    productTS: {
      44021000: [
        { y: 2007, v: 10, q: 5, family: 'mass', rows: 3 },
        { y: 2009, v: 12, q: 6, family: 'mass', rows: 2 },
      ],
    },
    overviewTS: [{ y: 2007 }, { y: 2009 }],
    ufData: [{ uf: 'PA', name: 'Pará', region: 'N', value: 12, q_mass: 6, q_vol: null }],
    ufYearly: [
      { year: 2007, uf: 'PA', name: 'Pará', region: 'N', value: 10, q_mass: 5, q_vol: null, rows: 3 },
      { year: 2009, uf: 'PA', name: 'Pará', region: 'N', value: 12, q_mass: 6, q_vol: null, rows: 2 },
    ],
    quality: [],
    qualityTs: [],
    qualityByProduct: [],
    regions: REGIONS,
    ...fields,
  };
}
const decorated = (fields) => decorateSnapshot(rawSnapshot(fields), 'mdic_comex', { flow: 'export' });
const SUMMARY = { startDate: '2007-01-01', endDate: '2010-12-31' };

let saved;
beforeEach(() => {
  saved = {
    UF_DATA: window.UF_DATA, REGIONS: window.REGIONS, VIZ_SCALE: window.VIZ_SCALE,
    normalizeRegion: window.normalizeRegion, geoMeshState: window.geoMeshState,
    geoMesh: window.geoMesh, municipioYearly: window.municipioYearly, geoYearly: window.geoYearly,
    snapshotFor: window.snapshotFor, fetch: globalThis.fetch,
  };
  window.UF_DATA = UFS;
  window.REGIONS = REGIONS;
  window.VIZ_SCALE = ['var(--viz-1)', 'var(--viz-2)'];
  window.normalizeRegion = (api, tile) => api || tile;
  window.snapshotFor = undefined;
  window.geoMeshState = () => ({ municipios: null, loading: true, loadError: null });
  window.geoMesh = () => null;
  window.municipioYearly = () => ({ rows: [], priceBase: null, loading: false, loadError: null });
  window.geoYearly = () => ({ rows: null, priceBase: null, loading: true, loadError: null });
});

afterEach(() => {
  const { fetch, ...rest } = saved;
  Object.assign(window, rest);
  globalThis.fetch = fetch;
  delete window.dataStore;
});

const inStore = (snap, flow = 'export') => {
  window.dataStore = { get: (id) => (id === 'mdic_comex' ? snap : null), flow: () => flow };
};

describe('decorateSnapshot — the (UF × year) grid, the map and the product lines', () => {
  it('creates the period\'s UF-years with no row at 0 and keeps the guarded cell absent', () => {
    const snap = decorated();
    const cell = (y, uf) => snap.ufYearly.find((r) => r.year === y && r.uf === uf);
    expect(cell(2007, 'AM')).toMatchObject({ value: 0, q_mass: 0, rows: 0, noRow: true });
    expect(cell(2008, 'AM')).toBeUndefined(); // the hidden code exported from AM that year
    expect(cell(2008, 'PA')).toMatchObject({ value: 0, noRow: true, guardedOrigins: ['AM'] });
    expect(cell(2010, 'SP')).toMatchObject({ value: 0, noRow: true });
    expect(snap.ufYearly.some((r) => r.year > 2010)).toBe(false);
    // The map's year is the period's last, in which nobody exported: three zeros.
    expect(snap.ufData.map((r) => [r.uf, r.value]).sort()).toEqual([['AM', 0], ['PA', 0], ['SP', 0]]);
    // Each product line gets its own code's zeros, unguarded: it answers only for its code.
    expect(snap.productTS['44021000'].map((p) => [p.y, p.v])).toEqual(
      [[2007, 10], [2008, 0], [2009, 12], [2010, 0]],
    );
  });

  it('the map\'s year with rows: the server\'s UFs as they came, and the UFs with none at 0', () => {
    // The period ends in 2009, the last year with a row: the most common case in production.
    const snap = decorated({ ...RULE_FIELDS, codePeriods: { 44021000: [2007, 2009] } });
    expect(snap.ufData.map((r) => [r.uf, r.value, !!r.noRow]).sort()).toEqual(
      [['AM', 0, true], ['PA', 12, false], ['SP', 0, true]],
    );
  });

  it('both halves of the rule or neither: with one field, the snapshot from before the rule', () => {
    expect(decorated().ufYearly.some((r) => r.noRow)).toBe(true);
    const before = decorated({});
    for (const one of [{ codePeriods: RULE_FIELDS.codePeriods }, { hiddenCells: RULE_FIELDS.hiddenCells }]) {
      const snap = decorated(one);
      expect(snap.ufYearly).toEqual(before.ufYearly);
      expect(snap.ufData).toEqual(before.ufData);
      expect(snap.productTS).toEqual(before.productTS);
    }
  });
});

describe('applyFilters — what the screens sum from the decorated snapshot', () => {
  it('the national series: 0 in the period year nobody exported, a gap in the guarded one', () => {
    inStore(decorated());
    const out = window.applyFilters(SUMMARY, 'mdic_comex');
    expect(out.ts.map((p) => [p.y, p.v])).toEqual([[2007, 0.01], [2008, null], [2009, 0.012], [2010, 0]]);
    expect(out.ts.find((p) => p.y === 2010).rows).toBe(0); // no Gold row behind the zero
    // The hero's universe counts the UFs the source wrote, never the rows the rule created.
    expect(out.ufsTotal).toBe(1);
  });

  it('a UF recorte: a gap where a selected UF\'s hidden code operated, and 0 without that UF', () => {
    inStore(decorated());
    const serie = (states) => window.applyFilters({ ...SUMMARY, states }, 'mdic_comex')
      .ts.map((p) => [p.y, p.v]);
    expect(serie(['PA', 'AM'])).toEqual([[2007, 0.01], [2008, null], [2009, 0.012], [2010, 0]]);
    expect(serie(['PA', 'SP'])).toEqual([[2007, 0.01], [2008, 0], [2009, 0.012], [2010, 0]]);
  });

  it('a region whose created rows sit beside a guarded UF has no total; the other one is 0', () => {
    inStore(decorated());
    const out = window.applyFilters({ startDate: '2007-01-01', endDate: '2008-12-31' }, 'mdic_comex');
    const region = (id) => out.regionData.find((r) => r.id === id);
    expect(region('N').value).toBeNull(); // PA created at 0, and AM's hidden code operated
    expect(region('SE').value).toBe(0); // SP created at 0, nothing hidden there
  });
});

describe('Comparativo entre territórios — a place with no row inside the period', () => {
  it('reads 0 (noRow) where it read "sem dado", and the guarded region-year stays a gap', () => {
    inStore(decorated());
    const out = window.territoryCompare.build({
      database: 'mdic_comex',
      summary: SUMMARY,
      selection: [{ level: 'uf', code: 'SP' }, { level: 'regiao', code: 'N' }],
    });
    const [sp, norte] = out.items;
    expect(sp.points.map((p) => [p.y, p.v, !!p.noRow])).toEqual(
      [[2007, 0, true], [2008, 0, true], [2009, 0, true], [2010, 0, true]],
    );
    expect(norte.points.map((p) => p.v)).toEqual([10, null, 12, 0]);
  });
});

// A basket that mixes families (data contract §3.9): carvão vegetal (mass) and a timber code
// (volume), beside soja, which the basket leaves out, so the basket reads its own cube. In 2008 the
// hidden carvão code exported from AM, nobody exported the visible carvão, and Pará exported
// timber. The guard is per family: the year's mass is made only of zeros the rule wrote, in a year
// a hidden code of the basket operated, and a 0 t would deny those exports. Measured in production
// (2026-12-11, Brasil, export): this basket read 0 t of mass in 2009–2016, every year in which the
// hidden 44029000 exported from 2 to 7 UFs.
const CESTA = ['44021000', '44032000'];
const MISTA = {
  ...RULE_FIELDS,
  codePeriods: { 44021000: [2007, 2010], 44032000: [2007, 2010], 12019000: [2007, 2010] },
};
function mista() {
  return {
    ...rawSnapshot(MISTA),
    products: [
      { code: '44021000', name: 'Carvão vegetal', family: 'mass' },
      { code: '44032000', name: 'Madeira', family: 'volume' },
      { code: '12019000', name: 'Soja', family: 'mass' },
    ],
    productTS: {
      44021000: [
        { y: 2007, v: 10, q: 5, family: 'mass', rows: 3 },
        { y: 2009, v: 12, q: 6, family: 'mass', rows: 2 },
      ],
      44032000: [
        { y: 2007, v: 4, q: 2, family: 'volume', rows: 1 },
        { y: 2008, v: 3, q: 1.5, family: 'volume', rows: 1 },
        { y: 2009, v: 5, q: 2.5, family: 'volume', rows: 1 },
      ],
      12019000: [2007, 2008, 2009, 2010].map((y) => ({ y, v: 100, q: 50, family: 'mass', rows: 9 })),
    },
    overviewTS: [{ y: 2007 }, { y: 2008 }, { y: 2009 }, { y: 2010 }],
  };
}
// The basket's own (UF × year) cube, as the server sends it: Pará alone.
const CUBO = [
  { year: 2007, uf: 'PA', value: 14, q_mass: 5, q_vol: 2, rows: 4 },
  { year: 2008, uf: 'PA', value: 3, q_mass: null, q_vol: 1.5, rows: 1 },
  { year: 2009, uf: 'PA', value: 17, q_mass: 6, q_vol: 2.5, rows: 3 },
];

describe('a basket that mixes families: the guard is per family, not per year', () => {
  const ano = (out, y) => out.ts.find((p) => p.y === y);
  // The basket cube through the real producer (window.geoYearly), which applies the rule to it.
  async function comCubo(summary) {
    const snap = decorateSnapshot(mista(), 'mdic_comex', { flow: 'export' });
    globalThis.fetch = vi.fn(() => jsonRes({ ufYearly: CUBO, priceBase: null }));
    vi.resetModules();
    await import('./producers.js');
    inStore(snap);
    const read = () => window.applyFilters({ ...summary, basket: CESTA }, 'mdic_comex');
    read();
    await tick();
    return read();
  }

  it('the national series before the cube: the family made only of created zeros is a gap', () => {
    inStore(decorateSnapshot(mista(), 'mdic_comex', { flow: 'export' }));
    const out = window.applyFilters({ ...SUMMARY, basket: CESTA }, 'mdic_comex');
    expect(ano(out, 2008)).toMatchObject({ v: 0.003, q_mass: null, q_vol: 1.5 });
    // A year a real point measured each family, and one with no guard, as before.
    expect(ano(out, 2007).q_mass).toBe(5);
    expect(ano(out, 2010)).toMatchObject({ v: 0, q_mass: 0, q_vol: 0 });
  });

  it('the national series from the basket cube: the same gap, summed over the UFs', async () => {
    const out = await comCubo(SUMMARY);
    const cubo = window.geoYearly('mdic_comex', { ...SUMMARY, basket: CESTA }).rows;
    // The cube engaged: Pará's real row of 2008 names the guarded origin.
    expect(cubo.find((r) => r.year === 2008 && r.uf === 'PA'))
      .toMatchObject({ q_mass: 0, noOperation: ['q_mass'], guardedOrigins: ['AM'] });
    expect(ano(out, 2008)).toMatchObject({ v: 0.003, q_mass: null, q_vol: 1.5 });
    expect(ano(out, 2010)).toMatchObject({ v: 0, q_mass: 0, q_vol: 0 });
  });

  it('a UF recorte: the mass is a gap with the UF where the hidden code operated, 0 without it',
    async () => {
      const comAm = await comCubo({ ...SUMMARY, states: ['PA', 'AM'] });
      expect(ano(comAm, 2008)).toMatchObject({ v: 0.003, q_mass: null, q_vol: 1.5 });
      const semAm = await comCubo({ ...SUMMARY, states: ['PA', 'SP'] });
      expect(ano(semAm, 2008)).toMatchObject({ v: 0.003, q_mass: 0, q_vol: 1.5 });
    });

  it('the regions: the Norte\'s mass is a gap beside its real timber; the Sudeste is 0', async () => {
    const out = await comCubo({ startDate: '2007-01-01', endDate: '2008-12-31' });
    const region = (id) => out.regionData.find((r) => r.id === id);
    expect(region('N')).toMatchObject({ value: 3, q_mass: null, q_vol: 1.5 });
    expect(region('SE')).toMatchObject({ value: 0, q_mass: 0, q_vol: 0 });
  });

  it('Comparativo entre territórios: the Norte\'s mass is a gap in 2008, its value and volume are '
    + 'not', async () => {
    await comCubo(SUMMARY);
    const pontos = (metric) => window.territoryCompare.build({
      database: 'mdic_comex',
      summary: { ...SUMMARY, basket: CESTA },
      selection: [{ level: 'regiao', code: 'N' }],
      metric,
    }).items[0].points.map((p) => p.v);
    expect(pontos('mass')).toEqual([5, null, 6, 0]);
    expect(pontos('volume')).toEqual([2, 1.5, 2.5, 0]);
    expect(pontos('value')).toEqual([14, 3, 17, 0]);
  });
});

describe('the basket cube and the per-UF product lines', () => {
  it('geoYearly: the basket\'s zeros and guard, one array per response and snapshot', async () => {
    const snap = decorated();
    globalThis.fetch = vi.fn(() => jsonRes({
      ufYearly: [{ year: 2007, uf: 'PA', value: 10, q_mass: 5, q_vol: null, rows: 3 }],
      priceBase: null,
    }));
    vi.resetModules();
    await import('./producers.js');
    inStore(snap);
    const read = () => window.geoYearly('mdic_comex', { basket: ['44021000'] });
    read();
    await tick();
    const { rows } = read();
    expect(rows.filter((r) => r.year === 2008).map((r) => r.uf).sort()).toEqual(['PA', 'SP']);
    expect(rows.find((r) => r.year === 2010 && r.uf === 'PA')).toMatchObject({ value: 0, noRow: true });
    expect(read().rows).toBe(rows); // the views memoize on the array
  });

  it('productTSByUf: each code\'s zeros in its own period', async () => {
    const snap = decorated();
    globalThis.fetch = vi.fn(() => jsonRes({
      productTS: { 44021000: [{ y: 2009, v: 3, q: 1, family: 'mass', rows: 1 }] },
      priceBase: null,
    }));
    vi.resetModules();
    await import('./producers.js');
    inStore(snap);
    const read = () => window.productTSByUf('mdic_comex', { states: ['PA'] });
    read();
    await tick();
    const { productTS } = read();
    expect(productTS['44021000'].map((p) => [p.y, p.v])).toEqual([[2007, 0], [2008, 0], [2009, 3], [2010, 0]]);
    expect(read().productTS).toBe(productTS);
  });
});

// With no basket, the per-product readings (the layers of Valor e volume, Perfil do produto's and
// the Comparativo entre produtos' choice, Concentração's products, the donut and the per-product
// file) list the products main listed: the ones the recorte operated. The rule's zeros stay inside
// a listed product's own period, and the totals still sum every code. Measured in production
// (2026-12-12, ES, import): with every code of the banco listed, Valor e volume stacked 118 layers
// where main stacked 39. Three codes, export: carvão vegetal exported from Pará in 2007 and 2009;
// cupuaçu in 2009; and a timber code with a period (it was imported) and no export row anywhere.
describe('with no basket, the per-product readings list what the recorte operated', () => {
  const TRES = {
    ...rawSnapshot({
      codePeriods: { 44021000: [2007, 2010], 44032000: [2007, 2010], 20079926: [2009, 2010] },
      hiddenCells: {},
    }),
    products: [
      { code: '44021000', name: 'Carvão vegetal', family: 'mass' },
      { code: '44032000', name: 'Madeira', family: 'volume' },
      { code: '20079926', name: 'Cupuaçu', family: 'mass' },
    ],
    productTS: {
      44021000: [
        { y: 2007, v: 10, q: 5, family: 'mass', rows: 3 },
        { y: 2009, v: 12, q: 6, family: 'mass', rows: 2 },
      ],
      20079926: [{ y: 2009, v: 4, q: 1, family: 'mass', rows: 1 }],
    },
    overviewTS: [{ y: 2007 }, { y: 2009 }],
  };
  const snap = () => decorateSnapshot(structuredClone(TRES), 'mdic_comex', { flow: 'export' });
  const pontos = (s) => s.map((p) => [p.y, p.v]);
  const ordem = (o) => Object.keys(o).sort();

  it('Brasil: only the codes with a row, with their period\'s zeros; the total sums all', () => {
    inStore(snap());
    const out = window.applyFilters(SUMMARY, 'mdic_comex');
    expect(ordem(out.productTS)).toEqual(['20079926', '44021000']);
    expect(ordem(out.allProductTS)).toEqual(['20079926', '44021000']);
    expect(pontos(out.productTS['44021000']))
      .toEqual([[2007, 10], [2008, 0], [2009, 12], [2010, 0]]);
    expect(pontos(out.productTS['20079926'])).toEqual([[2009, 4], [2010, 0]]);
    // The total still has every code: 2010, with no row anywhere, is 0, and so is the volume
    // the timber code's zeros give each year (taken from the series the total sums, both
    // would be gaps).
    expect(out.ts.map((p) => [p.y, p.v, p.q_vol])).toEqual(
      [[2007, 0.01, 0], [2008, 0, 0], [2009, 0.016, 0], [2010, 0, 0]],
    );
  });

  it('a window with no row of a listed code: main\'s empty window, never a layer of zeros', () => {
    inStore(snap());
    const out = window.applyFilters({ startDate: '2010-01-01', endDate: '2010-12-31' },
      'mdic_comex');
    expect(out.productTS).toEqual({ 20079926: [], 44021000: [] });
    expect(out.ts.map((p) => [p.y, p.v])).toEqual([[2010, 0]]);
  });

  it('the donut: main\'s year and lists, read from the points with a row only', () => {
    inStore(snap());
    const out = window.applyFilters(SUMMARY, 'mdic_comex');
    expect(out.compositionYear).toBe(2009);
    expect(out.topProducts.map((p) => p.code).sort()).toEqual(['20079926', '44021000']);
    expect(out.topProductsLeftOut.zero).toEqual([]);
    expect(out.topProductsLeftOut.semDado.map((p) => p.code)).toEqual(['44032000']);
  });

  it('with a basket nothing changes: the chosen code with no row reads its zeros', () => {
    inStore(snap());
    const out = window.applyFilters({ ...SUMMARY, basket: ['44032000'] }, 'mdic_comex');
    expect(ordem(out.productTS)).toEqual(['44032000']);
    expect(pontos(out.productTS['44032000'])).toEqual([[2007, 0], [2008, 0], [2009, 0], [2010, 0]]);
    expect(ordem(out.allProductTS)).toEqual(['20079926', '44021000', '44032000']);
  });

  it('with a basket, the donut names the rule\'s zero apart from a zero the source registered', () => {
    // 2010, the composition's year: carvão vegetal has no row (the rule's zero), cupuaçu a row at
    // zero. Both were "Valor zero", whose sentence says the source registers the product that
    // year with value zero.
    const comLinhaZero = structuredClone(TRES);
    comLinhaZero.productTS['20079926'].push({ y: 2010, v: 0, q: 0, family: 'mass', rows: 1 });
    inStore(decorateSnapshot(comLinhaZero, 'mdic_comex', { flow: 'export' }));
    const out = window.applyFilters({ ...SUMMARY, basket: ['44021000', '20079926'] }, 'mdic_comex');
    expect(out.compositionYear).toBe(2010);
    expect(out.topProducts).toEqual([]);
    expect(out.topProductsLeftOut.zero.map((p) => p.code)).toEqual(['20079926']);
    expect(out.topProductsLeftOut.semOperacao.map((p) => [p.code, p.value])).toEqual([['44021000', 0]]);
    expect(out.topProductsZero.map((p) => p.code)).toEqual(['20079926']);
  });

  it('a UF subset: only the UF\'s codes, and a UF with no row in any code totals 0', async () => {
    const porUf = { PA: { 44021000: [{ y: 2009, v: 3, q: 1, family: 'mass', rows: 1 }] }, SP: {} };
    globalThis.fetch = vi.fn((url) => jsonRes({
      productTS: porUf[new URL(url, 'http://x').searchParams.get('states')],
      priceBase: null,
    }));
    vi.resetModules();
    await import('./producers.js');
    inStore(snap());
    const read = (states) => window.applyFilters({ ...SUMMARY, states }, 'mdic_comex');
    read(['PA']);
    read(['SP']);
    await tick();
    const pa = read(['PA']);
    expect(ordem(pa.productTS)).toEqual(['44021000']);
    expect(pontos(pa.productTS['44021000'])).toEqual([[2007, 0], [2008, 0], [2009, 3], [2010, 0]]);
    const sp = read(['SP']);
    expect(sp.productTS).toEqual({});
    expect(sp.allProductTS).toEqual({});
    expect(sp.ts.map((p) => [p.y, p.v])).toEqual([[2007, 0], [2008, 0], [2009, 0], [2010, 0]]);
  });
});
