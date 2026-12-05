// quantityAbsence.test.js — a quantity family a group has no row of is ABSENT, except in a
// banco that records every operation (COMEX), where it is a zero the screens name as such.
//
// The server sends that quantity as null for every banco (serializers._measure_scaled; it was
// `_num`, which made it 0). Measured on prod 2026-12-04, read-only: the PAM snapshot's volume in
// all 1.403 UF-years (PAM has no volume product), COMEX's volume in 251 of 868 UF-years (MA, PI,
// DF, SE and PB in 2026), a PEVS açaí + timber basket's mass in DF and RJ. The client decides
// what it means, once, in the data layer (decorate.applyOperationCensus), and every sum keeps
// the absence (addPresent from null).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../ui/bancos.js';
import { applyOperationCensus, decorateSnapshot, quantityKeysPresent, zeroWhereNoOperation } from './decorate.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const jsonRes = (body) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });

// COMEX, 2026: MA exported soja (mass) and no timber in m³; PA both; no reader has counts.
const COMEX_2026 = [
  { year: 2026, uf: 'PA', value: 900, q_mass: 40, q_vol: 2, q_count_stock: null, q_count_flow: null },
  { year: 2026, uf: 'MA', value: 300, q_mass: 15, q_vol: null, q_count_stock: null, q_count_flow: null },
  // A row the source wrote with 0 m³: a measured zero, never "no operation".
  { year: 2026, uf: 'AP', value: 1, q_mass: 0.1, q_vol: 0, q_count_stock: null, q_count_flow: null },
];

describe('decorate — the banco says what a family a UF-year lacks means', () => {
  it('the families a grid measures are the ones some row carries', () => {
    expect(quantityKeysPresent(COMEX_2026)).toEqual(['q_mass', 'q_vol']);
    expect(quantityKeysPresent([], null, undefined)).toEqual([]);
  });

  it('COMEX: a family the grid has and the UF-year lacks is 0, named in noOperation', () => {
    const [grid] = applyOperationCensus('mdic_comex', [COMEX_2026]);
    const ma = grid.find((r) => r.uf === 'MA');
    expect(ma.q_vol).toBe(0);
    expect(ma.noOperation).toEqual(['q_vol']);
    // The counts no row carries stay absent: the reader has none, and 0 would be a claim.
    expect(ma.q_count_stock).toBeNull();
    expect(ma.q_count_flow).toBeNull();
    // A zero the source wrote is not "no operation".
    const ap = grid.find((r) => r.uf === 'AP');
    expect(ap.q_vol).toBe(0);
    expect(ap.noOperation).toBeUndefined();
    // A row with every family it should have comes back as it was.
    expect(grid.find((r) => r.uf === 'PA')).toBe(COMEX_2026[0]);
  });

  it('a survey keeps the absence: PEVS, PAM and PPM, and an unknown id', () => {
    for (const banco of ['ibge_pevs', 'ibge_pam', 'ibge_ppm', 'un_comtrade', 'banco_inexistente']) {
      const [grid] = applyOperationCensus(banco, [COMEX_2026]);
      expect(grid).toBe(COMEX_2026);
      expect(grid.find((r) => r.uf === 'MA').q_vol).toBeNull();
    }
  });

  it('the tiles and the yearly grid read the same families: a key one grid carries fills both', () => {
    const snap = decorateSnapshot({
      ufData: [{ uf: 'MA', value: 300, q_mass: 15, q_vol: null }],
      ufYearly: [
        { year: 2025, uf: 'MA', value: 280, q_mass: 14, q_vol: 1 },
        { year: 2026, uf: 'MA', value: 300, q_mass: 15, q_vol: null },
      ],
    }, 'mdic_comex');
    expect(snap.ufData[0].q_vol).toBe(0);
    expect(snap.ufData[0].noOperation).toEqual(['q_vol']);
    expect(snap.ufYearly.find((r) => r.year === 2026).q_vol).toBe(0);
    expect(snap.ufYearly.find((r) => r.year === 2025).noOperation).toBeUndefined();
  });

  it('a snapshot without the banco id, or of a survey, is left as the server sent it', () => {
    const rows = () => [{ uf: 'MA', value: 1, q_mass: 1, q_vol: null }, { uf: 'PA', value: 1, q_mass: 1, q_vol: 2 }];
    expect(decorateSnapshot({ ufData: rows() }).ufData[0].q_vol).toBeNull();
    expect(decorateSnapshot({ ufData: rows() }, 'ibge_pevs').ufData[0].q_vol).toBeNull();
    // No key is created where the payload had none.
    expect('ufYearly' in decorateSnapshot({ ufData: rows() }, 'mdic_comex')).toBe(false);
  });

  it('zeroWhereNoOperation with no key to fill returns the very rows it got', () => {
    expect(zeroWhereNoOperation(COMEX_2026, [])).toBe(COMEX_2026);
  });
});

describe('geoYearly — the basket cube gets the same rule, one array per response', () => {
  afterEach(() => { delete window.dataStore; });

  it('COMEX basket: 0 m³ for the UF with operations and none in m³; the same array every call', async () => {
    globalThis.fetch = vi.fn(() => jsonRes({ ufYearly: COMEX_2026, priceBase: null }));
    vi.resetModules();
    await import('./producers.js');
    const read = () => window.geoYearly('mdic_comex', { basket: ['12019000', '44039900'] });
    expect(read().rows).toBeNull(); // cold
    await tick();
    const { rows } = read();
    expect(rows.find((r) => r.uf === 'MA')).toMatchObject({ q_vol: 0, noOperation: ['q_vol'] });
    // A render reads it again and must get the same array (the views memoize on it).
    expect(read().rows).toBe(rows);
  });

  it('PEVS basket: the missing family stays null', async () => {
    globalThis.fetch = vi.fn(() => jsonRes({ ufYearly: COMEX_2026, priceBase: null }));
    vi.resetModules();
    await import('./producers.js');
    window.geoYearly('ibge_pevs', { basket: ['3403', '3435'] });
    await tick();
    const { rows } = window.geoYearly('ibge_pevs', { basket: ['3403', '3435'] });
    expect(rows.find((r) => r.uf === 'MA').q_vol).toBeNull();
    expect(rows).toBe(COMEX_2026);
  });
});

// ── applyFilters: every sum keeps the absence ─────────────────────────────────
const SNAP = {
  products: [
    { code: 'A', name: 'Açaí', unit: 't', family: 'mass' },
    { code: 'M', name: 'Madeira em tora', unit: 'm³', family: 'volume' },
  ],
  productTS: {
    A: [{ y: 2020, v: 30, q: 3, family: 'mass' }, { y: 2021, v: 33, q: 3.3, family: 'mass' }],
    // The timber has no point in 2021: no row of the volume family that year.
    M: [{ y: 2020, v: 20, q: 2, family: 'volume' }],
  },
  overviewTS: [{ y: 2020, v: 0.05 }, { y: 2021, v: 0.033 }],
  ufData: [
    { uf: 'PA', name: 'Pará', region: 'N', value: 33, q_mass: 3.3, q_vol: null },
    { uf: 'DF', name: 'Distrito Federal', region: 'CO', value: 5, q_mass: null, q_vol: 1 },
  ],
  ufYearly: [
    { year: 2020, uf: 'PA', name: 'Pará', region: 'N', value: 50, q_mass: 3, q_vol: 2 },
    { year: 2021, uf: 'PA', name: 'Pará', region: 'N', value: 33, q_mass: 3.3, q_vol: null },
    // DF gathers no açaí: its mass is absent, every year.
    { year: 2020, uf: 'DF', name: 'Distrito Federal', region: 'CO', value: 4, q_mass: null, q_vol: 1 },
    { year: 2021, uf: 'DF', name: 'Distrito Federal', region: 'CO', value: 5, q_mass: null, q_vol: 1 },
  ],
  quality: [],
  qualityTs: [],
  topMunis: [],
  regions: [{ id: 'N', label: 'Norte' }, { id: 'CO', label: 'Centro-Oeste' }],
};

async function loadApplyFilters(snap) {
  vi.resetModules();
  window.dataStore = { get: () => snap };
  window.REGIONS = snap.regions;
  window.UF_DATA = [
    { uf: 'PA', name: 'Pará', region: 'N', col: 1, row: 1 },
    { uf: 'DF', name: 'Distrito Federal', region: 'CO', col: 2, row: 2 },
    { uf: 'MA', name: 'Maranhão', region: 'NE', col: 3, row: 1 },
  ];
  window.VIZ_SCALE = ['var(--viz-1)'];
  window.VALUE_PRESETS = [];
  window.MUNI_PICKER_NAMES = new Set();
  window.snapshotFor = () => null;
  await import('../ui/dataFilters.js');
  return window.applyFilters;
}

describe('applyFilters — the quantities keep the absence the server sends', () => {
  // Each test sees only the stubs it sets: a leaked mesh or município cube steers a UF
  // narrowing through the sub-UF roll-up (see dataFilters.test.js).
  const limpa = () => {
    delete window.applyFilters; delete window.geoYearly; delete window.geoMesh;
    delete window.geoMeshState; delete window.municipioYearly;
  };
  beforeEach(limpa);
  afterEach(() => { limpa(); delete window.UF_DATA; delete window.dataStore; });

  it('a survey, national: the year with no point of a family is a gap, not 0', async () => {
    const applyFilters = await loadApplyFilters(SNAP);
    const f = applyFilters({}, 'ibge_pevs');
    expect(f.ts.map((d) => d.q_vol)).toEqual([2, null]);
    expect(f.ts.map((d) => d.q_mass)).toEqual([3, 3.3]);
    // No count product: the count totals are absent, never 0.
    expect(f.ts.map((d) => d.q_count_flow)).toEqual([null, null]);
  });

  it('COMEX, national: a year with operations and none of a basket family is a 0', async () => {
    const applyFilters = await loadApplyFilters(SNAP);
    const f = applyFilters({}, 'mdic_comex');
    expect(f.ts.map((d) => d.q_vol)).toEqual([2, 0]);
    // A family no product of the basket has stays absent there too.
    expect(f.ts.map((d) => d.q_count_flow)).toEqual([null, null]);
  });

  it('a family outside the basket is absent, in every banco', async () => {
    const applyFilters = await loadApplyFilters(SNAP);
    for (const banco of ['ibge_pevs', 'mdic_comex']) {
      const f = applyFilters({ basket: ['A'] }, banco);
      expect(f.ts.map((d) => d.q_vol)).toEqual([null, null]);
    }
  });

  it('a UF narrowing sums the grid with addPresent: DF has no mass, and that is not 0 t', async () => {
    const applyFilters = await loadApplyFilters(SNAP);
    const f = applyFilters({ states: ['DF'] }, 'ibge_pevs');
    expect(f.ts.map((d) => d.q_mass)).toEqual([null, null]);
    expect(f.ts.map((d) => d.q_vol)).toEqual([1, 1]);
  });

  it('a year with no row in the selected UFs is a gap in the quantities, as in the value', async () => {
    const snap = { ...SNAP, ufYearly: SNAP.ufYearly.filter((r) => !(r.uf === 'DF' && r.year === 2020)) };
    const applyFilters = await loadApplyFilters(snap);
    const f = applyFilters({ states: ['DF'] }, 'ibge_pevs');
    expect(f.ts.map((d) => d.v)).toEqual([null, 0.005]);
    expect(f.ts.map((d) => d.q_vol)).toEqual([null, 1]);
  });

  it('a region whose UFs carry none of a family is absent in it', async () => {
    const applyFilters = await loadApplyFilters(SNAP);
    const f = applyFilters({}, 'ibge_pevs');
    const co = f.regionData.find((r) => r.id === 'CO');
    expect(co.q_mass).toBeNull();
    expect(co.q_vol).toBe(1);
  });

  it('the município roll-up to the UF keeps the absence (Santa Maria das Barreiras, PEVS 2024)', async () => {
    const applyFilters = await loadApplyFilters({ ...SNAP, overviewTS: [{ y: 2024, v: 1 }] });
    // A second mesorregião, so picking M1 is a proper subset of the mesh and narrows.
    const MESH = [
      { cityCode: '1506583', cityName: 'Santa Maria das Barreiras', uf: 'PA', region: 'N',
        meso: { code: 'M1', name: 'Sudeste Paraense' }, micro: { code: 'mi1', name: 'Conceição do Araguaia' },
        intermediaria: { code: 'I1', name: 'Redenção' }, imediata: { code: 'im1', name: 'Redenção' } },
      { cityCode: '1501402', cityName: 'Belém', uf: 'PA', region: 'N',
        meso: { code: 'M2', name: 'Metropolitana de Belém' }, micro: { code: 'mi2', name: 'Belém' },
        intermediaria: { code: 'I2', name: 'Belém' }, imediata: { code: 'im2', name: 'Belém' } },
    ];
    window.geoMeshState = () => ({ municipios: MESH, loading: false, loadError: null });
    window.municipioYearly = () => ({
      // Timber only that year: the açaí family has no row.
      rows: [{ year: 2024, cityCode: '1506583', uf: 'PA', value: 2, q_mass: null, q_vol: 0.004 }],
      priceBase: null, loading: false, loadError: null,
    });
    const f = applyFilters({ basket: ['A', 'M'], mesos: ['M1'] }, 'ibge_pevs');
    expect(f.subUfActive).toBe(true);
    const pa = f.ufData.find((u) => u.uf === 'PA');
    expect(pa.q_mass).toBeNull();
    expect(pa.q_vol).toBe(0.004);
  });

  it('the map year’s grid carries noOperation to the screens', async () => {
    const applyFilters = await loadApplyFilters({
      ...SNAP,
      overviewTS: [{ y: 2025, v: 1 }, { y: 2026, v: 1 }],
      ufData: [{ uf: 'MA', name: 'Maranhão', region: 'NE', value: 1, q_mass: 1, q_vol: 1 }],
    });
    // An active basket owns the grid, so the map year's rows are picked from its cube
    // field by field (_gridAtMapYear), and the marker has to be one of the fields.
    window.geoYearly = () => ({
      rows: [
        { year: 2026, uf: 'MA', name: 'Maranhão', region: 'NE', value: 1, q_mass: 1, q_vol: 0, noOperation: ['q_vol'] },
      ],
      priceBase: null, loading: false, loadError: null,
    });
    const f = applyFilters({ basket: ['A'], states: ['MA'] }, 'mdic_comex');
    expect(f.ufData.find((u) => u.uf === 'MA').noOperation).toEqual(['q_vol']);
  });
});
