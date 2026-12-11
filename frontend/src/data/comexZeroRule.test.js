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
