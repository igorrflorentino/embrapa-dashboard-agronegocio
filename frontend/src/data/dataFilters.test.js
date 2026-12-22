// dataFilters.test.js — applyFilters (ui/dataFilters.js) is the single seam
// the geo/value views read filtered datasets through. These lock the F1.5 fix:
// a product basket must NOT fabricate the per-UF / per-region territorial split
// by scaling every state uniformly by selected/all (there is no per-product × UF
// grain in the snapshot). Since v1.108.26 the basket's own (UF × year) cube is the
// grid, and until it lands (or after it failed) the grid is EMPTY — never the
// snapshot's all-products rows — with `basketGridPending`/`basketGeoLoadError`
// saying which, so the views can hold their maps and say so.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { decorateSnapshot } from './decorate.js';

// The REAL recorte formatter, registered on window as main.jsx loads it.
import '../ui/geoDrill.js';

// Several describe blocks below stub window.geoMesh/municipioYearly inside
// individual `it`s without resetting them afterwards — harmless as long as
// nothing in a LATER describe block's tests happens to wake the sub-UF cascade.
// applyFilters now also engages that cascade for a single selected UF (EST-5: a
// município ranking shouldn't require first narrowing to a mesorregião), so a
// leaked GEO_MESH/municipioYearly stub from an earlier block can silently steer a
// later `states: ['PA']` test through the (unrelated) mesh-rollup path instead of
// the plain state filter it means to exercise. Reset both after every test so
// each one only ever sees the stubs it sets itself.
afterEach(() => {
  delete window.geoMesh;
  delete window.geoMeshState;
  delete window.municipioYearly;
});

// The município-level loaders return their read's STATE (v1.108.1): the data is null while
// it is not known — in flight, or failed after the retries — and [] only when measured empty.
const meshReady = (municipios) => () => ({ municipios, loading: false, loadError: null });
const MESH_PENDING = () => ({ municipios: null, loading: true, loadError: null });
const MESH_FAILED = () => ({ municipios: null, loading: false, loadError: 'HTTP 503' });
const cubeReady = (rows) => () => ({ rows, priceBase: null, loading: false, loadError: null });
const CUBE_PENDING = () => ({ rows: null, priceBase: null, loading: true, loadError: null });
const CUBE_FAILED = () => ({ rows: null, priceBase: null, loading: false, loadError: 'HTTP 503' });

// applyFilters reads the active banco's snapshot from window.dataStore.get and a
// few registry globals. Stub the minimum so the IIFE runs in isolation (no full
// UI boot). Each test reloads the module so the IIFE re-binds window.applyFilters.
const SNAP = {
  products: [
    { code: 'A', name: 'Açaí', unit: 't', family: 'mass' },
    { code: 'B', name: 'Babaçu', unit: 't', family: 'mass' },
    { code: 'C', name: 'Carnaúba', unit: 't', family: 'mass' },
  ],
  productTS: {
    A: [{ y: 2020, v: 30, q: 3, family: 'mass' }, { y: 2021, v: 33, q: 3.3, family: 'mass' }],
    B: [{ y: 2020, v: 20, q: 2, family: 'mass' }, { y: 2021, v: 22, q: 2.2, family: 'mass' }],
    C: [{ y: 2020, v: 10, q: 1, family: 'mass' }, { y: 2021, v: 11, q: 1.1, family: 'mass' }],
  },
  overviewTS: [{ y: 2020, v: 0.06 }, { y: 2021, v: 0.066 }],
  ufData: [
    { uf: 'PA', name: 'Pará', region: 'N', value: 100, q_mass: 50, q_vol: 0 },
    { uf: 'RS', name: 'Rio Grande do Sul', region: 'S', value: 40, q_mass: 20, q_vol: 0 },
  ],
  // Per-(UF, year) history backing the heatmap AND the map's true-year derivation.
  // ufData above is the latest-year scope (2021 here); ufYearly carries both years.
  ufYearly: [
    { year: 2020, uf: 'PA', name: 'Pará', region: 'N', value: 90, q_mass: 45, q_vol: 0 },
    { year: 2021, uf: 'PA', name: 'Pará', region: 'N', value: 100, q_mass: 50, q_vol: 0 },
    { year: 2020, uf: 'RS', name: 'Rio Grande do Sul', region: 'S', value: 36, q_mass: 18, q_vol: 0 },
    { year: 2021, uf: 'RS', name: 'Rio Grande do Sul', region: 'S', value: 40, q_mass: 20, q_vol: 0 },
  ],
  quality: [{ id: 'OK', count: 9 }],
  qualityTs: [],
  topMunis: [],
  regions: [{ id: 'N' }, { id: 'S' }],
};

async function loadApplyFilters() {
  vi.resetModules();
  window.dataStore = { get: () => SNAP };
  window.REGIONS = SNAP.regions;
  window.VIZ_SCALE = ['var(--viz-1)'];
  window.VALUE_PRESETS = [];
  window.MUNI_PICKER_NAMES = new Set();
  window.snapshotFor = () => null;
  await import('../ui/dataFilters.js');
  return window.applyFilters;
}

// Mesh + município cube fixtures: 3 PA municípios across 2 mesorregiões. A meso
// filter must narrow the per-UF total to only that meso's municípios (rolled up to
// UF × year via the mesh) — the sub-UF geography feature.
const GEO_MESH = [
  { cityCode: '1', cityName: 'Cidade 1', uf: 'PA', region: 'N',
    meso: { code: 'M1', name: 'Meso 1' }, micro: { code: 'mi1', name: 'Mic 1' },
    intermediaria: { code: 'I1', name: 'Int 1' }, imediata: { code: 'im1', name: 'Ime 1' } },
  { cityCode: '2', cityName: 'Cidade 2', uf: 'PA', region: 'N',
    meso: { code: 'M1', name: 'Meso 1' }, micro: { code: 'mi2', name: 'Mic 2' },
    intermediaria: { code: 'I1', name: 'Int 1' }, imediata: { code: 'im2', name: 'Ime 2' } },
  { cityCode: '3', cityName: 'Cidade 3', uf: 'PA', region: 'N',
    meso: { code: 'M2', name: 'Meso 2' }, micro: { code: 'mi3', name: 'Mic 3' },
    intermediaria: { code: 'I2', name: 'Int 2' }, imediata: { code: 'im3', name: 'Ime 3' } },
];
const MUNI_CUBE = [
  { year: 2021, cityCode: '1', uf: 'PA', value: 60, q_mass: 30, q_vol: 0, q_count_stock: 0, q_count_flow: 0 },
  { year: 2021, cityCode: '2', uf: 'PA', value: 30, q_mass: 15, q_vol: 0, q_count_stock: 0, q_count_flow: 0 },
  { year: 2021, cityCode: '3', uf: 'PA', value: 10, q_mass: 5, q_vol: 0, q_count_stock: 0, q_count_flow: 0 },
];

describe('applyFilters — sub-UF (mesorregião) narrowing rolls the município cube up by UF', () => {
  beforeEach(() => {
    delete window.applyFilters; delete window.geoMesh; delete window.geoMeshState;
    delete window.municipioYearly;
  });

  it('sums only the selected mesorregião’s municípios into the per-UF total', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoMeshState = meshReady(GEO_MESH);
    window.municipioYearly = cubeReady(MUNI_CUBE);
    // Meso M1 = cidades 1 + 2 (value 60 + 30 = 90); cidade 3 (M2, value 10) excluded.
    const f = applyFilters({ mesos: ['M1'] }, 'ibge_pevs');
    const pa = f.ufData.find((u) => u.uf === 'PA');
    expect(pa.value).toBe(90); // NOT the all-meso 100 — the M2 município is dropped
    expect(f).toMatchObject({ subUfLoading: false, subUfLoadError: null });
  });

  it('builds topMunis from the cube, ranked, named via the mesh (GEO-1)', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoMeshState = meshReady(GEO_MESH);
    window.municipioYearly = cubeReady(MUNI_CUBE);
    // Meso M1 = cidades 1 (60) + 2 (30); cidade 3 (M2) excluded. Ranked desc, named.
    const f = applyFilters({ mesos: ['M1'] }, 'ibge_pevs');
    expect(f.topMunis.map((m) => [m.city, m.value])).toEqual([
      ['Cidade 1', 60],
      ['Cidade 2', 30],
    ]);
  });

  // The list ranked the cube at its OWN latest year, read over every row the cube returned,
  // before the facet filter (v1.108.26): a city outside the recorte with a later year emptied
  // the list, while the map, the recorte's rollup, drew 2021.
  it('ranks topMunis at the map year, not at a later year of a city outside the recorte', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoMeshState = meshReady(GEO_MESH);
    window.municipioYearly = cubeReady([...MUNI_CUBE,
      { year: 2022, cityCode: '3', uf: 'PA', value: 12, q_mass: 6, q_vol: 0, q_count_stock: 0, q_count_flow: 0 }]);
    const f = applyFilters({ mesos: ['M1'], startDate: '2020-01-01', endDate: '2022-12-01' }, 'ibge_pevs');
    expect(f.ufLatestYear).toBe(2021);
    expect(f.topMunis.map((m) => [m.city, m.value])).toEqual([['Cidade 1', 60], ['Cidade 2', 30]]);
  });

  it('topMunis is empty without a sub-UF narrowing (no always-empty legacy path)', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoMeshState = meshReady(GEO_MESH);
    window.municipioYearly = cubeReady(MUNI_CUBE);
    const f = applyFilters({}, 'ibge_pevs'); // no geo narrowing → cube not fetched
    expect(f.topMunis).toEqual([]);
    expect(f).toMatchObject({ subUfLoading: false, subUfLoadError: null });
  });

  it('holds at a loading state while the município cube has not landed', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoMeshState = meshReady(GEO_MESH);
    window.municipioYearly = CUBE_PENDING;
    const f = applyFilters({ mesos: ['M1'] }, 'ibge_pevs');
    expect(f.geoComboPending).toBe(true);
    expect(f).toMatchObject({ subUfLoading: true, subUfLoadError: null });
    expect(f.ufData).toEqual([]); // never the all-UF grid while the selection is on its way
  });

  it('loaded-but-EMPTY cube reads as honest empty — not stuck-loading, not all-UF (audit B)', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoMeshState = meshReady(GEO_MESH);
    window.municipioYearly = cubeReady([]); // fetched, zero rows (the meso produces none of the basket)
    const f = applyFilters({ mesos: ['M1'] }, 'ibge_pevs');
    expect(f.geoComboPending).toBe(false); // loaded-empty is NOT pending (no eternal spinner)
    expect(f).toMatchObject({ subUfLoading: false, subUfLoadError: null }); // and not a failure
    expect(f.ufData).toEqual([]); // empty selection → empty map, NOT the all-UF fallback
  });
});

// Until v1.108.1 a failed read was indistinguishable from a pending one: the mesh and the
// cube both came back null, so geoComboPending stayed true forever and the screens said
// "carregando" for good. A failure is now its own answer — and, like a pending narrowing,
// it never hands a screen the un-narrowed grid.
describe('applyFilters — a failed sub-UF read is neither pending nor empty data', () => {
  beforeEach(() => {
    delete window.applyFilters; delete window.geoMesh; delete window.geoMeshState;
    delete window.municipioYearly; delete window.geoYearly;
  });

  it('a failed cube reports the error, is not pending, and draws no grid', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoMeshState = meshReady(GEO_MESH);
    window.municipioYearly = CUBE_FAILED;
    const f = applyFilters({ mesos: ['M1'] }, 'ibge_pevs');
    expect(f).toMatchObject({ subUfLoadError: 'HTTP 503', subUfLoading: false, geoComboPending: false });
    expect(f.ufData).toEqual([]);
    expect(f.topMunis).toEqual([]);
    expect(f.muniYearlySeries).toEqual([]);
  });

  it('a failed mesh cannot resolve the narrowing: an error, and no whole-state grid under the chip', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoMeshState = MESH_FAILED;
    window.municipioYearly = vi.fn(cubeReady(MUNI_CUBE));
    const f = applyFilters({ mesos: ['M1'] }, 'ibge_pevs');
    expect(f).toMatchObject({ subUfLoadError: 'HTTP 503', subUfLoading: false, geoComboPending: false });
    // The snapshot's PA total (100) is the WHOLE state, not mesorregião M1: it must not stand
    // in for the selection. Before v1.108.1 this was what the map drew.
    expect(f.ufData).toEqual([]);
    expect(f.ufYearlySeries).toEqual([]);
    expect(window.municipioYearly).not.toHaveBeenCalled(); // no mesh, no city set to ask for
  });

  it('a mesh still on its way is loading, not failed', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoMeshState = MESH_PENDING;
    window.municipioYearly = cubeReady(MUNI_CUBE);
    const f = applyFilters({ mesos: ['M1'] }, 'ibge_pevs');
    expect(f).toMatchObject({ subUfLoadError: null, subUfLoading: true, geoComboPending: true });
  });

  it('a failed cube under a basket and a state subset is still not "pending"', async () => {
    // geoComboPending's first term reads `useCube`, which a failed sub-UF cube leaves false
    // exactly like a pending one: without the guard the screens held "Cruzando…" forever.
    const applyFilters = await loadApplyFilters();
    window.geoMeshState = meshReady(GEO_MESH);
    window.municipioYearly = CUBE_FAILED;
    window.geoYearly = CUBE_PENDING; // the basket's own UF cube, pending — irrelevant here
    const f = applyFilters({ mesos: ['M1'], states: ['PA'], basket: ['A'] }, 'ibge_pevs');
    expect(f.subUfLoadError).toBe('HTTP 503');
    expect(f.geoComboPending).toBe(false);
  });

  it('a banco with no territory ignores a leftover sub-UF facet entirely', async () => {
    const applyFilters = await loadApplyFilters();
    // No per-UF grid in the snapshot = no territory to narrow (a facet left from another banco).
    window.dataStore = { get: () => ({ ...SNAP, ufData: [], ufYearly: [] }) };
    window.geoMeshState = MESH_FAILED;
    const f = applyFilters({ mesos: ['M1'] }, 'un_comtrade');
    expect(f).toMatchObject({ subUfLoadError: null, subUfLoading: false, geoComboPending: false });
  });
});

describe('applyFilters — no fabricated geographic split under a basket (F1.5)', () => {
  beforeEach(() => {
    // clean any prior window.applyFilters binding, and a basket cube a block above left set
    delete window.applyFilters;
    delete window.geoYearly;
  });

  // 1 of 3 products selected. The OLD code scaled every UF by 1/3 (PA 33,3); until v1.108.26
  // the grid was the snapshot's all-products one (PA 100) under a note. Neither is the basket's.
  it('holds the grid EMPTY while the basket cube is on its way: no scaled and no all-products split', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoYearly = CUBE_PENDING;
    const f = applyFilters({ basket: ['A'] }, 'ibge_pevs');
    expect(f.ufData).toEqual([]);
    expect(f.regionData).toEqual([]);
    expect(f.ufYearlySeries).toEqual([]);
    expect(f.basketGridPending).toBe(true);
    expect(f.basketGeoLoadError).toBeNull();
  });

  it('a basket naming every product narrows nothing: no cube, the snapshot grid stands', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoYearly = vi.fn(CUBE_PENDING);
    const f = applyFilters({ basket: ['A', 'B', 'C'] }, 'ibge_pevs');
    expect(f.basketGridPending).toBe(false);
    expect(f.ufData.find((u) => u.uf === 'PA').value).toBe(100);
    expect(window.geoYearly).not.toHaveBeenCalled();
  });

  it('no basket filter: no cube, the snapshot grid stands', async () => {
    const applyFilters = await loadApplyFilters();
    const f = applyFilters({}, 'ibge_pevs');
    expect(f.basketGridPending).toBe(false);
    expect(f.basketGeoLoadError).toBeNull();
    expect(f.ufData.find((u) => u.uf === 'PA').value).toBe(100);
  });

  it('still applies the exact STATE filter (real narrowing) on ufData', async () => {
    const applyFilters = await loadApplyFilters();
    const f = applyFilters({ states: ['PA'] }, 'ibge_pevs');
    expect(f.ufData.map((u) => u.uf)).toEqual(['PA']); // RS dropped
    expect(f.ufData[0].value).toBe(100); // unscaled
  });

  it('region totals derive from the REAL (unscaled) basket cube', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoYearly = cubeReady([
      { year: 2021, uf: 'PA', name: 'Pará', region: 'N', value: 40, q_mass: 20, q_vol: 0 },
    ]);
    const f = applyFilters({ basket: ['A'] }, 'ibge_pevs');
    const north = f.regionData.find((r) => r.id === 'N');
    expect(north.value).toBe(40); // the basket's PA: not PA/3 (33,3), not the banco's 100
  });
});

describe('applyFilters — map year follows the DATA, not yearEnd (FINDING #1)', () => {
  beforeEach(() => { delete window.applyFilters; });

  it('derives ufLatestYear from the max UF year IN the window (not yearEnd)', async () => {
    const applyFilters = await loadApplyFilters();
    // endDate runs to 2025 but the latest UF rows stop at 2021 → the map's year is
    // the DATA year (2021), flagged partial because it falls short of yearEnd.
    const f = applyFilters({ startDate: '2020-01-01', endDate: '2025-01-01' }, 'ibge_pevs');
    expect(f.ufLatestYear).toBe(2021);
    expect(f.ufYearPartial).toBe(true);
    expect(f.yearEnd).toBe(2025); // yearEnd is untouched — only the MAP label changes
  });

  it('is not partial when the window end coincides with the latest UF year', async () => {
    const applyFilters = await loadApplyFilters();
    const f = applyFilters({ startDate: '2020-01-01', endDate: '2021-12-01' }, 'ibge_pevs');
    expect(f.ufLatestYear).toBe(2021);
    expect(f.ufYearPartial).toBe(false);
  });

  it('respects the window: a window ending in 2020 yields the 2020 map year', async () => {
    const applyFilters = await loadApplyFilters();
    const f = applyFilters({ startDate: '2020-01-01', endDate: '2020-12-01' }, 'ibge_pevs');
    expect(f.ufLatestYear).toBe(2020);
    expect(f.ufYearPartial).toBe(false);
  });

  it('falls back to yearEnd (never partial) when ufYearly is absent', async () => {
    vi.resetModules();
    delete window.applyFilters;
    // A snapshot without ufYearly (synthetic / older payload).
    const noYearly = { ...SNAP };
    delete noYearly.ufYearly;
    window.dataStore = { get: () => noYearly };
    window.REGIONS = SNAP.regions;
    window.VIZ_SCALE = ['var(--viz-1)'];
    window.VALUE_PRESETS = [];
    window.MUNI_PICKER_NAMES = new Set();
    window.snapshotFor = () => null;
    await import('../ui/dataFilters.js');
    const f = window.applyFilters({ startDate: '2020-01-01', endDate: '2025-01-01' }, 'ibge_pevs');
    expect(f.ufLatestYear).toBe(f.yearEnd); // 2025
    expect(f.ufYearPartial).toBe(false); // no data to prove a shortfall → don't cry partial
  });
});

describe('applyFilters — ufDataFull is the ALL-TIME UF universe (heads-up #1)', () => {
  beforeEach(() => { delete window.applyFilters; });

  it('counts every UF seen across years, not just the latest year', async () => {
    vi.resetModules();
    delete window.applyFilters;
    // A sparse-trade scenario: the LATEST year (2021, = ufData scope) has ONE UF,
    // but an earlier year had a second. The denominator must reflect both.
    const sparse = {
      ...SNAP,
      ufData: [{ uf: 'PA', name: 'Pará', region: 'N', value: 100, q_mass: 50, q_vol: 0 }],
      ufYearly: [
        { year: 2020, uf: 'PA', name: 'Pará', region: 'N', value: 90, q_mass: 45, q_vol: 0 },
        { year: 2020, uf: 'RS', name: 'Rio Grande do Sul', region: 'S', value: 36, q_mass: 18, q_vol: 0 },
        { year: 2021, uf: 'PA', name: 'Pará', region: 'N', value: 100, q_mass: 50, q_vol: 0 },
      ],
    };
    window.dataStore = { get: () => sparse };
    window.REGIONS = SNAP.regions;
    window.VIZ_SCALE = ['var(--viz-1)'];
    window.VALUE_PRESETS = [];
    window.MUNI_PICKER_NAMES = new Set();
    window.snapshotFor = () => null;
    await import('../ui/dataFilters.js');
    const f = window.applyFilters({ startDate: '2020-01-01', endDate: '2021-12-01' }, 'ibge_pevs');
    // ufData (latest year) has 1 UF, but the all-time universe has 2 (PA + RS).
    expect(f.ufData.length).toBe(1);
    expect(f.ufDataFull.map((u) => u.uf).sort()).toEqual(['PA', 'RS']);
  });

  it('falls back to the latest-year UF list when ufYearly is absent', async () => {
    const applyFilters = await loadApplyFilters();
    const noYearly = { ...SNAP };
    delete noYearly.ufYearly;
    window.dataStore = { get: () => noYearly };
    const f = applyFilters({}, 'ibge_pevs');
    expect(f.ufDataFull.map((u) => u.uf).sort()).toEqual(['PA', 'RS']);
  });
});

describe('applyFilters — geography-aware series (state filter reaches the hero)', () => {
  beforeEach(() => { delete window.applyFilters; delete window.geoYearly; });

  it('a STATE narrowing derives the series from the selected UFs, not the national curve', async () => {
    const applyFilters = await loadApplyFilters();
    // No basket → no cube; the state slice reads the all-products ufYearly grid.
    const f = applyFilters({ states: ['PA'] }, 'ibge_pevs');
    const t2020 = f.ts.find((d) => d.y === 2020);
    const t2021 = f.ts.find((d) => d.y === 2021);
    // PA-only: ufYearly PA value 90/100 (mi) → ts.v in bi (÷1000); q_mass = PA's 45/50.
    expect(t2020.v).toBeCloseTo(0.09); // 90 / 1000, NOT the national 60/1000
    expect(t2021.v).toBeCloseTo(0.1); // 100 / 1000
    expect(t2020.q_mass).toBe(45);
    expect(t2021.q_mass).toBe(50);
  });

  it('all-states selected is NOT a narrowing → keeps the national per-product series', async () => {
    const applyFilters = await loadApplyFilters();
    // window.UF_DATA absent → universe defaults to 27; 2 selected < 27 would narrow,
    // so to assert the no-narrowing path we declare the full 2-UF universe here.
    window.UF_DATA = [{ uf: 'PA' }, { uf: 'RS' }];
    const f = applyFilters({ states: ['PA', 'RS'] }, 'ibge_pevs');
    const t2020 = f.ts.find((d) => d.y === 2020);
    expect(t2020.v).toBeCloseTo(0.06); // national A+B+C = 60/1000, untouched
    delete window.UF_DATA;
  });
});

describe('applyFilters — regionData groups on decorated region CODES (M7)', () => {
  beforeEach(() => { delete window.applyFilters; });

  // regionData groups ufData by `region === r.id` (a 2-letter code). decorate.js
  // normalizes an API display-name region ("Norte") to its code BEFORE applyFilters
  // reads the snapshot — without that, RegionBars would empty. This locks the join.
  it('populates regionData when the API ufData carries display-NAME regions', async () => {
    const applyFilters = await loadApplyFilters();
    // The registries decorateSnapshot reads to normalize regions + fill tiles.
    window.UF_DATA = [
      { uf: 'PA', col: 4, row: 1, region: 'N', name: 'Pará' },
      { uf: 'RS', col: 3, row: 8, region: 'S', name: 'Rio Grande do Sul' },
    ];
    window.REGIONS = [
      { id: 'N', label: 'Norte' },
      { id: 'S', label: 'Sul' },
    ];
    // An API snapshot whose ufData regions arrive as DISPLAY NAMES (the M7 trigger).
    const decorated = decorateSnapshot({
      ufData: [
        { uf: 'PA', value: 100, q_mass: 50, q_vol: 0, region: 'Norte' },
        { uf: 'RS', value: 40, q_mass: 20, q_vol: 0, region: 'Sul' },
      ],
      regions: [{ id: 'N' }, { id: 'S' }],
    });
    // decorate must have rewritten the display names to codes.
    expect(decorated.ufData.map((u) => u.region).sort()).toEqual(['N', 'S']);

    window.dataStore = { get: () => ({ ...SNAP, ufData: decorated.ufData }) };
    const f = applyFilters({}, 'ibge_pevs');
    const north = f.regionData.find((r) => r.id === 'N');
    const south = f.regionData.find((r) => r.id === 'S');
    expect(north).toBeTruthy(); // would be undefined if region stayed "Norte"
    expect(north.value).toBe(100);
    expect(south.value).toBe(40);
  });
});

describe('applyFilters — basket-scoped (UF × year) cube drives the territorial split', () => {
  beforeEach(() => { delete window.applyFilters; delete window.geoYearly; });

  const CUBE = [
    { year: 2020, uf: 'PA', name: 'Pará', region: 'N', value: 50, q_mass: 25, q_vol: 0 },
    { year: 2021, uf: 'PA', name: 'Pará', region: 'N', value: 55, q_mass: 27, q_vol: 0 },
    { year: 2020, uf: 'RS', name: 'Rio Grande do Sul', region: 'S', value: 8, q_mass: 4, q_vol: 0 },
    { year: 2021, uf: 'RS', name: 'Rio Grande do Sul', region: 'S', value: 9, q_mass: 4.5, q_vol: 0 },
  ];

  it('uses the cube (not the all-products snapshot), and nothing waits once it is here', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoYearly = cubeReady(CUBE); // basket cube loaded
    const f = applyFilters({ basket: ['A'] }, 'ibge_pevs');
    // Map reflects the basket cube's latest year (PA 2021 = 55), NOT the snapshot's 100.
    expect(f.ufData.find((u) => u.uf === 'PA').value).toBe(55);
    expect(f.basketGridPending).toBe(false);
    expect(f.basketGeoLoadError).toBeNull();
    // No state filter → basket national = sum of ALL cube UFs per year.
    expect(f.ts.find((d) => d.y === 2021).v).toBeCloseTo((55 + 9) / 1000);
  });

  it('combines the cube with a state filter (true product × UF)', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoYearly = cubeReady(CUBE);
    const f = applyFilters({ basket: ['A'], states: ['PA'] }, 'ibge_pevs');
    expect(f.ufData.map((u) => u.uf)).toEqual(['PA']); // RS dropped
    expect(f.ts.find((d) => d.y === 2021).v).toBeCloseTo(55 / 1000); // PA-only, basket cube
    expect(f.basketGridPending).toBe(false);
  });

  // Measured on prod 2026-11-28 (PAM, açaí × AP + RS, a cold cube): the map drew RS at R$ 51 bi
  // and AP at R$ 243 mi, the whole banco, for 5 to 15 s before AP settled at R$ 92 mi.
  it('holds the grid EMPTY while the cube is still loading — the snapshot never stands in', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoYearly = CUBE_PENDING; // fetch pending
    const f = applyFilters({ basket: ['A'] }, 'ibge_pevs');
    expect(f.basketGridPending).toBe(true);
    expect(f.basketGeoLoadError).toBeNull();
    expect(f.ufData).toEqual([]);          // not the snapshot's PA 100 (all products)
    expect(f.ufYearlySeries).toEqual([]);  // the heatmap's grid waits too
    // The basket's grid has no year yet: the map year stands on the all-products grid in the
    // window (2021, here the window's end too). The next test parts the two.
    expect([f.ufLatestYear, f.ufYearPartial]).toEqual([2021, false]);
    // No UF subset: the series stays right — the national per-product one honours the basket.
    expect(f.ts.find((d) => d.y === 2021).v).toBeCloseTo(33 / 1000);
    // "UFs cobertas" waits with the grid.
    expect([f.ufsCovered, f.ufsCoveredLoading]).toEqual([null, true]);
  });

  // With the basket's grid on its way or failed, the map year fell back to the window's end
  // (v1.108.26), a year no source may have published: the Base de dados asked for it, and the
  // município list and its CSV wrote it beside rows of another. It now stands on the snapshot's
  // all-products grid in the window, the year this screen read before the grid was the basket's.
  it.each([['on its way', CUBE_PENDING], ['failed', CUBE_FAILED]])(
    'with the basket’s grid %s, the map year is the all-products grid’s, not the window’s end',
    async (_estado, cubo) => {
      const applyFilters = await loadApplyFilters();
      window.geoYearly = cubo;
      const f = applyFilters({ basket: ['A'], startDate: '2020-01-01', endDate: '2025-01-01' }, 'ibge_pevs');
      expect([f.ufLatestYear, f.ufYearPartial, f.yearEnd]).toEqual([2021, true, 2025]);
      expect(f.ufData).toEqual([]); // the year stands in; the all-products rows never do
    });

  it('control: once the basket’s grid is here, its own latest year is the map year', async () => {
    const applyFilters = await loadApplyFilters();
    // The basket stopped in 2020 while the banco went on to 2021.
    window.geoYearly = cubeReady(CUBE.filter((r) => r.year === 2020));
    const f = applyFilters({ basket: ['A'], startDate: '2020-01-01', endDate: '2025-01-01' }, 'ibge_pevs');
    expect([f.ufLatestYear, f.ufYearPartial]).toEqual([2020, true]);
    expect(f.ufData.find((u) => u.uf === 'PA').value).toBe(50);
  });

  // Until v1.108.2 window.geoYearly returned the bare rows — null for "on its way" AND for
  // "failed for good" — so a failed cube looked pending forever: beside a UF subset, VALOR
  // TOTAL said "…" until the page was reloaded.
  it('a FAILED cube is its own answer: the grid stays empty, and nothing waits', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoYearly = CUBE_FAILED;
    const f = applyFilters({ basket: ['A'] }, 'ibge_pevs');
    expect(f.basketGeoLoadError).toBe('HTTP 503');
    expect(f.basketGridPending).toBe(false);
    // No UF subset: the series stays right (the national per-product one honours the
    // basket); the grid stays EMPTY, as while it loaded — until v1.108.26 it fell back to
    // all products for good, under a note.
    expect(f.ufData).toEqual([]);
    expect(f.regionData).toEqual([]);
    expect(f.geoComboPending).toBe(false);
    expect(f.geoComboLoadError).toBeNull();
    expect(f.ts.find((d) => d.y === 2021).v).toBeCloseTo(33 / 1000); // basket A, national
    expect([f.ufsCovered, f.ufsCoveredLoading, f.ufsCoveredLoadError]).toEqual([null, false, 'HTTP 503']);
  });

  it('a sub-UF recorte owns the grid: the basket cube neither holds it nor fails it', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoMeshState = meshReady(GEO_MESH);
    window.municipioYearly = cubeReady(MUNI_CUBE);
    window.geoYearly = CUBE_FAILED; // the basket's UF cube is not what this grid reads
    const f = applyFilters({ basket: ['A'], mesos: ['M1'] }, 'ibge_pevs');
    expect([f.basketGridPending, f.basketGeoLoadError]).toEqual([false, null]);
    expect(f.ufData.find((u) => u.uf === 'PA').value).toBe(90); // the recorte's rollup
  });

  it('beside a UF subset, a failed cube is geoComboLoadError — never "pending" for good', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoYearly = CUBE_FAILED;
    const f = applyFilters({ basket: ['A'], states: ['PA'] }, 'ibge_pevs');
    expect(f.geoComboPending).toBe(false);
    expect(f.geoComboLoadError).toBe('HTTP 503');
  });

  it('a cube that loaded EMPTY is a measurement, not a wait', async () => {
    // Its `length` used to stand for "loaded": a basket with no row in any UF kept the
    // all-products map and, beside a UF subset, held the value at "…" for good.
    const applyFilters = await loadApplyFilters();
    window.geoYearly = cubeReady([]);
    const f = applyFilters({ basket: ['A'], states: ['PA'] }, 'ibge_pevs');
    expect(f.geoComboPending).toBe(false);
    expect(f.geoComboLoadError).toBeNull();
    expect(f.basketGridPending).toBe(false);
    expect(f.ufData).toEqual([]); // the PA of the snapshot (all products) never stands in
    // The series is the subset's — nothing — never the national basket series, which has no
    // UF grain and would answer for every state (3 and 3,3 mil t here). The quantity is a gap
    // like the value: a year with no row in the subset measured nothing, not a zero.
    expect(f.ts.map((d) => d.v)).toEqual([null, null]);
    expect(f.ts.map((d) => d.q_mass)).toEqual([null, null]);
  });

  it("the cube's price base comes from the same response as its rows", async () => {
    const applyFilters = await loadApplyFilters();
    const OUTUBRO = { column: null, month: '2026-10', fxDate: null };
    window.geoYearly = () => ({ rows: CUBE, priceBase: OUTUBRO, loading: false, loadError: null });
    expect(applyFilters({ basket: ['A'] }, 'ibge_pevs').geoPriceBase).toEqual(OUTUBRO);
    window.geoYearly = CUBE_PENDING;
    expect(applyFilters({ basket: ['A'] }, 'ibge_pevs').geoPriceBase).toBeNull();
  });
});

// ── Per-product series of a subset of UFs (v1.108.3) ─────────────────────────────
// The snapshot's productTS is NATIONAL. Under a UF subset it put Brazil's figure under the UF
// chip in every per-product number — Pará's Leite stacked at R$ 90 bi beside a Pará total of
// R$ 1,6 bi (measured on prod 2026-11-18). The UFs' own read replaces it, and while that read
// is on its way, or after it failed, NO per-product series stands: the national one is the
// defect itself.
describe('applyFilters — under a UF subset the per-product series are the UFs’ own', () => {
  beforeEach(() => { delete window.applyFilters; delete window.geoYearly; delete window.productTSByUf; });
  afterEach(() => { delete window.productTSByUf; delete window.UF_DATA; });

  // Pará's own series — a fraction of SNAP's national ones; Carnaúba is not produced there.
  const PA_TS = {
    A: [{ y: 2020, v: 3, q: 0.3, family: 'mass' }, { y: 2021, v: 4, q: 0.4, family: 'mass' }],
    B: [{ y: 2020, v: 2, q: 0.2, family: 'mass' }, { y: 2021, v: 1, q: 0.1, family: 'mass' }],
  };
  const OUTUBRO = { column: null, month: '2026-10', fxDate: null };
  const read = (productTS, extra = {}) => vi.fn(() => ({
    productTS, priceBase: null, loading: false, loadError: null, unavailable: false, ...extra,
  }));
  const ESPERA = { productTS: null, loading: true };
  const FALHA = { productTS: null, loadError: 'HTTP 503' };
  const v = (series) => series.map((d) => d.v);

  it('resolved: productTS, allProductTS and topProducts are Pará’s, never Brazil’s', async () => {
    const applyFilters = await loadApplyFilters();
    window.productTSByUf = read(PA_TS, { priceBase: OUTUBRO });
    const f = applyFilters({ states: ['PA'] }, 'ibge_pevs');
    expect(window.productTSByUf).toHaveBeenCalledWith('ibge_pevs', { states: ['PA'] });
    expect(v(f.productTS.A)).toEqual([3, 4]);            // Brazil's is 30 → 33
    expect(f.productTS.C).toBeUndefined();               // none in Pará: no series, not Brazil's
    expect(f.allProductTS).toBe(PA_TS);
    // The composition is Pará's last year: Açaí 4, Babaçu 1.
    expect(f.topProducts.map((p) => [p.name, p.share])).toEqual([['Açaí', 0.8], ['Babaçu', 0.2]]);
    expect(f).toMatchObject({
      productUfRequested: true, productUfLoading: false, productUfLoadError: null,
      productUfUnavailable: false, productPriceBase: OUTUBRO,
    });
  });

  it('resolved: basket and period slice the UFs’ series exactly like the snapshot’s', async () => {
    const applyFilters = await loadApplyFilters();
    window.productTSByUf = read(PA_TS);
    const f = applyFilters({ states: ['PA'], basket: ['B'], startDate: '2021-01-01' }, 'ibge_pevs');
    expect(Object.keys(f.productTS)).toEqual(['B']);
    expect(f.productTS.B).toEqual([{ y: 2021, v: 1, q: 0.1, family: 'mass' }]);
    expect(f.topProducts.map((p) => p.name)).toEqual(['Babaçu']);
  });

  it('resolved EMPTY: the UFs record no product — a measurement, not a wait', async () => {
    const applyFilters = await loadApplyFilters();
    window.productTSByUf = read({});
    const f = applyFilters({ states: ['PA'] }, 'ibge_pevs');
    expect(f.productTS).toEqual({});
    expect(f.topProducts).toEqual([]);
    expect(f.productUfLoading).toBe(false);
    expect(f.productUfUnavailable).toBe(false);
  });

  it.each([
    ['on its way', ESPERA, { productUfLoading: true, productUfLoadError: null }],
    ['failed', FALHA, { productUfLoading: false, productUfLoadError: 'HTTP 503' }],
  ])('%s: NO per-product series stands — never the national one', async (_estado, state, flags) => {
    const applyFilters = await loadApplyFilters();
    window.productTSByUf = read(null, state);
    const f = applyFilters({ states: ['PA'] }, 'ibge_pevs');
    expect(f.productTS).toEqual({});
    expect(f.allProductTS).toEqual({});
    expect(f.topProducts).toEqual([]);
    expect(f).toMatchObject({ productUfRequested: true, productUfUnavailable: false, productPriceBase: null, ...flags });
    // The aggregate series is not this read's: Pará's, from the UF grid, as before.
    expect(f.ts.find((d) => d.y === 2021).v).toBeCloseTo(0.1);
  });

  it('a banco the read cannot serve keeps the NATIONAL series, flagged so the screens say so', async () => {
    const applyFilters = await loadApplyFilters();
    window.productTSByUf = read(null, { unavailable: true });
    const f = applyFilters({ states: ['PA'] }, 'ibge_pevs');
    expect(v(f.productTS.A)).toEqual([30, 33]);
    expect(f).toMatchObject({ productUfUnavailable: true, productUfLoading: false, productPriceBase: null });
  });

  it('no producer at all is "unavailable", never "loading": nothing is on its way', async () => {
    const applyFilters = await loadApplyFilters();
    const f = applyFilters({ states: ['PA'] }, 'ibge_pevs');
    expect(f).toMatchObject({ productUfRequested: true, productUfUnavailable: true, productUfLoading: false });
    expect(v(f.productTS.A)).toEqual([30, 33]);
  });

  it('no UF subset asks nothing: the snapshot’s national series is the answer', async () => {
    const applyFilters = await loadApplyFilters();
    window.productTSByUf = read(PA_TS);
    const f = applyFilters({}, 'ibge_pevs');
    expect(window.productTSByUf).not.toHaveBeenCalled();
    expect(v(f.productTS.A)).toEqual([30, 33]);
    expect(f).toMatchObject({ productUfRequested: false, productUfUnavailable: false, productPriceBase: null });
  });

  it('every UF selected is not a narrowing: no read, the national series', async () => {
    const applyFilters = await loadApplyFilters();
    window.UF_DATA = [{ uf: 'PA' }, { uf: 'RS' }];
    window.productTSByUf = read(PA_TS);
    const f = applyFilters({ states: ['PA', 'RS'] }, 'ibge_pevs');
    expect(window.productTSByUf).not.toHaveBeenCalled();
    expect(v(f.productTS.A)).toEqual([30, 33]);
    expect(f.productUfRequested).toBe(false);
  });

  it('an EMPTY UF selection is "none": no series, no request, nothing pending', async () => {
    const applyFilters = await loadApplyFilters();
    window.productTSByUf = read(PA_TS);
    const f = applyFilters({ states: [] }, 'ibge_pevs');
    expect(window.productTSByUf).not.toHaveBeenCalled();
    expect(f.productTS).toEqual({});
    expect(f.topProducts).toEqual([]);
    expect(f).toMatchObject({ productUfRequested: true, productUfLoading: false, productUfUnavailable: false });
  });
});

// A sub-UF recorte ASKED for — whatever its state — is what the perspectives that cannot
// apply one need to know (window.recorteNaoSeAplica): they read only national or whole-UF
// series, so loading or failing changes nothing for them, and until v1.108.2 they showed
// those numbers under the recorte's chip without a word.
describe('applyFilters — subUfRequested: a recorte asked for, in every state', () => {
  beforeEach(() => {
    delete window.applyFilters; delete window.geoMesh; delete window.geoMeshState;
    delete window.municipioYearly; delete window.geoYearly;
  });

  it.each([
    ['the mesh on its way', MESH_PENDING, cubeReady(MUNI_CUBE)],
    ['the cube on its way', meshReady(GEO_MESH), CUBE_PENDING],
    ['the mesh failed', MESH_FAILED, cubeReady(MUNI_CUBE)],
    ['the cube failed', meshReady(GEO_MESH), CUBE_FAILED],
    ['resolved', meshReady(GEO_MESH), cubeReady(MUNI_CUBE)],
    ['resolved empty', meshReady(GEO_MESH), cubeReady([])],
  ])('%s → true', async (_estado, mesh, cube) => {
    const applyFilters = await loadApplyFilters();
    window.geoMeshState = mesh;
    window.municipioYearly = cube;
    expect(applyFilters({ mesos: ['M1'] }, 'ibge_pevs').subUfRequested).toBe(true);
  });

  it('no sub-UF facet → false', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoMeshState = meshReady(GEO_MESH);
    window.municipioYearly = cubeReady(MUNI_CUBE);
    expect(applyFilters({}, 'ibge_pevs').subUfRequested).toBe(false);
    expect(applyFilters({ basket: ['A'] }, 'ibge_pevs').subUfRequested).toBe(false);
  });
});

// The "Linhas" counter estimated the rows a recorte keeps with stateShare — whole states —
// so Portel + Breves read as the whole Pará (134 mil linhas in every state, as measured in
// production). muniShare is the share of the MUNICÍPIOS in scope, the same set the cube
// rows are.
describe("applyFilters — muniShare: the recorte's share of the municípios", () => {
  beforeEach(() => {
    delete window.applyFilters; delete window.geoMesh; delete window.geoMeshState;
    delete window.municipioYearly;
  });

  it('a mesorregião keeps its own municípios over the whole mesh', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoMeshState = meshReady(GEO_MESH);
    window.municipioYearly = cubeReady(MUNI_CUBE);
    // M1 = cidades 1 and 2 of the mesh's 3.
    expect(applyFilters({ mesos: ['M1'] }, 'ibge_pevs')._shares.muniShare).toBeCloseTo(2 / 3);
  });

  it('null without a resolved recorte — the counter then says "…" or "—", never a guess', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoMeshState = MESH_PENDING;
    window.municipioYearly = cubeReady(MUNI_CUBE);
    expect(applyFilters({ mesos: ['M1'] }, 'ibge_pevs')._shares.muniShare).toBeNull();
    window.geoMeshState = meshReady(GEO_MESH);
    expect(applyFilters({}, 'ibge_pevs')._shares.muniShare).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// A region row NAMES a region but SUMS only the UFs that survived the state filter.
// Select the Pará and `{ id: 'N', label: 'Norte' }` carries the PARÁ's number — which
// the Geografia view then printed as "Soma por região → Norte", beside a UF ranking
// calling that same number "Pará". Summing only what is filtered is right; presenting
// it under the region's bare name is the wrong-subject defect of v1.33.25, one grain
// up. The row must therefore carry what it is made of, so a card can say so.
// ---------------------------------------------------------------------------
describe('applyFilters — regionData declares WHAT it summed (parcialidade)', () => {
  // Two NORTE states, so filtering to one leaves the region genuinely partial.
  const SNAP_2N = {
    products: [{ code: 'A', name: 'Açaí', unit: 't', family: 'mass' }],
    productTS: { A: [{ y: 2021, v: 33, q: 3.3, family: 'mass' }] },
    overviewTS: [{ y: 2021, v: 0.066 }],
    ufData: [
      { uf: 'PA', name: 'Pará', region: 'N', value: 100, q_mass: 50, q_vol: 0 },
      { uf: 'AM', name: 'Amazonas', region: 'N', value: 55, q_mass: 25, q_vol: 0 },
      { uf: 'RS', name: 'Rio Grande do Sul', region: 'S', value: 40, q_mass: 20, q_vol: 0 },
    ],
    ufYearly: [
      { year: 2021, uf: 'PA', name: 'Pará', region: 'N', value: 100, q_mass: 50, q_vol: 0 },
      { year: 2021, uf: 'AM', name: 'Amazonas', region: 'N', value: 55, q_mass: 25, q_vol: 0 },
      { year: 2021, uf: 'RS', name: 'Rio Grande do Sul', region: 'S', value: 40, q_mass: 20, q_vol: 0 },
    ],
    quality: [{ id: 'OK', count: 9 }], qualityTs: [], topMunis: [],
    regions: [{ id: 'N', label: 'Norte' }, { id: 'S', label: 'Sul' }],
  };

  async function load2N() {
    vi.resetModules();
    window.dataStore = { get: () => SNAP_2N };
    window.REGIONS = SNAP_2N.regions;
    window.VIZ_SCALE = ['var(--viz-1)'];
    window.VALUE_PRESETS = [];
    window.MUNI_PICKER_NAMES = new Set();
    window.snapshotFor = () => null;
    await import('../ui/dataFilters.js');
    return window.applyFilters;
  }

  beforeEach(() => { delete window.applyFilters; });

  it('sem filtro, o Norte é o Norte inteiro e NÃO é marcado como parcial', async () => {
    const applyFilters = await load2N();
    const n = applyFilters({}, 'ibge_pevs').regionData.find((r) => r.id === 'N');
    expect(n.value).toBe(155);          // 100 + 55
    expect(n.ufs).toBe(2);
    expect(n.ufsTotal).toBe(2);
    expect(n.partial).toBe(false);
  });

  it('filtrando um estado, o valor é o DAQUELE estado — e a linha diz isso', async () => {
    const applyFilters = await load2N();
    const f = applyFilters({ states: ['PA'] }, 'ibge_pevs');
    const n = f.regionData.find((r) => r.id === 'N');
    // The number is still the filter's alone (the rule of never showing data outside it)...
    expect(n.value).toBe(100);
    expect(n.value).toBe(f.ufData.find((u) => u.uf === 'PA').value);
    // ...but now the row declares that 100 is NOT the Norte.
    expect(n.partial).toBe(true);
    expect(n.ufs).toBe(1);
    expect(n.ufsTotal).toBe(2);         // the denominator is the SAME path, without the filter
    expect(n.ufNames).toEqual(['Pará']);
  });

  it('nomeia as UFs somadas, maior primeiro, para a lista truncada não mentir', async () => {
    const applyFilters = await load2N();
    const n = applyFilters({ states: ['PA', 'AM'] }, 'ibge_pevs').regionData.find((r) => r.id === 'N');
    expect(n.ufNames).toEqual(['Pará', 'Amazonas']);   // 100 before 55
    expect(n.partial).toBe(false);      // both UFs of the Norte are present
  });

  it('o denominador é o do BANCO, não a geografia — não inventa UFs sem dado', async () => {
    // The Sul has 3 UFs in Brazil, but only RS exists in this banco. Selecting it does NOT
    // make the Sul partial: nothing was hidden from the user.
    const applyFilters = await load2N();
    const s = applyFilters({ states: ['RS'] }, 'ibge_pevs').regionData.find((r) => r.id === 'S');
    expect(s.ufsTotal).toBe(1);
    expect(s.partial).toBe(false);
  });
});

// Every UF row carries a FRACTION of its state under a sub-UF narrowing — the state's
// own value never appears — so the seam has to hand the presenters the recorte's NAME,
// or a map popup reading "Pará · R$ 655 mi" is read as the Pará.
describe('applyFilters — o recorte sub-UF sai nomeado do seam', () => {
  // TWO mesos: selecting just one is a real recorte. With only one, choosing "the
  // only one" narrows nothing — and the seam rightly does not call that a recorte.
  const MESH = [
    { cityCode: '1', cityName: 'C1', uf: 'PA', region: 'N',
      meso: { code: 'M1', name: 'Marajó' }, micro: { code: 'mi1', name: 'Mic 1' },
      intermediaria: { code: 'I1', name: 'Int 1' }, imediata: { code: 'im1', name: 'Ime 1' } },
    { cityCode: '2', cityName: 'C2', uf: 'PA', region: 'N',
      meso: { code: 'M2', name: 'Baixo Amazonas' }, micro: { code: 'mi2', name: 'Mic 2' },
      intermediaria: { code: 'I2', name: 'Int 2' }, imediata: { code: 'im2', name: 'Ime 2' } },
  ];

  beforeEach(() => { delete window.applyFilters; });

  it('nomeia o recorte quando há um', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoMeshState = meshReady(MESH);
    window.municipioYearly = cubeReady([
      { year: 2021, cityCode: '1', uf: 'PA', value: 7, q_mass: 3, q_vol: 0, q_count_stock: 0, q_count_flow: 0 },
      { year: 2021, cityCode: '2', uf: 'PA', value: 5, q_mass: 2, q_vol: 0, q_count_stock: 0, q_count_flow: 0 },
    ]);
    expect(applyFilters({ mesos: ['M1'] }, 'ibge_pevs').recorte).toBe('Marajó (PA)');
  });

  it('é null quando nada estreita, para o apresentador não exibir nota vazia', async () => {
    const applyFilters = await loadApplyFilters();
    expect(applyFilters({}, 'ibge_pevs').recorte).toBeNull();
    expect(applyFilters({}, 'ibge_pevs').recorteFormas).toBeNull();
  });

  // Until v1.108.39 a selection of municípios alone had no name here: the card and the map
  // popup said nothing over its numbers. And beside a facet the municípios were dropped.
  const CUBO = [
    { year: 2021, cityCode: '1', uf: 'PA', value: 7, q_mass: 3, q_vol: 0, q_count_stock: 0, q_count_flow: 0 },
  ];

  it('nomeia uma seleção só de municípios: contada no popup, por nome no cartão', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoMeshState = meshReady(MESH);
    window.municipioYearly = cubeReady(CUBO);
    const f = applyFilters({ states: ['PA'], munis: ['1'] }, 'ibge_pevs');
    expect(f.recorte).toBe('1 UF · 1 município');
    expect(f.recorteFormas).toEqual({ curta: '1 UF · 1 município', longa: 'C1 (PA)', nomes: ['C1 (PA)'] });
  });

  it('com mesorregião e municípios, os dois: o popup conta, o cartão nomeia', async () => {
    const applyFilters = await loadApplyFilters();
    window.geoMeshState = meshReady(MESH);
    window.municipioYearly = cubeReady(CUBO);
    const f = applyFilters({ mesos: ['M1'], munis: ['1'] }, 'ibge_pevs');
    expect(f.recorte).toBe('Marajó (PA) · 1 município');
    expect(f.recorteFormas.longa).toBe('Marajó (PA) · C1 (PA)');
  });

  it('conta os municípios que o cubo soma (scopedCityCodes), não os que o link pede', async () => {
    // A hand-edited link: município 2 is in the Baixo Amazonas, not the Marajó. The cube sums
    // nothing, and the name says so instead of naming a município that is not in the numbers.
    const applyFilters = await loadApplyFilters();
    window.geoMeshState = meshReady(MESH);
    window.municipioYearly = cubeReady([]);
    const f = applyFilters({ mesos: ['M1'], munis: ['2'] }, 'ibge_pevs');
    expect(f.scopedCityCodes).toEqual([]);
    expect(f.recorte).toBe('Marajó (PA) · 0 municípios');
  });

  // A sub-UF facet survives a banco switch: the link keeps me=/mn=, and the switch only changes
  // the banco. Until v1.108.39 the card over the result said its numbers summed the recorte's
  // municípios on the two trade bancos too, where that is false for opposite reasons.
  describe('num banco sem município', () => {
    afterEach(() => { delete window.geoLevelFor; });
    const NIVEL = { ibge_pevs: 'municipio', mdic_comex: 'uf', un_comtrade: null };

    it('COMEX (só UF): a grade fica vazia, o recorte segue nomeado e o cartão sabe por quê', async () => {
      const applyFilters = await loadApplyFilters();
      window.geoLevelFor = (id) => NIVEL[id];
      window.geoMeshState = meshReady(MESH);
      // What /api/municipio-yearly answers for a banco with no município grain, by construction.
      window.municipioYearly = cubeReady([]);
      const f = applyFilters({ mesos: ['M1'] }, 'mdic_comex');
      // The empty answer stays: the whole state would answer another question under this name.
      expect(f.ufData).toEqual([]);
      expect(f.regionData).toEqual([]);
      expect(f.recorte).toBe('Marajó (PA)');
      expect(f.recorteSemMunicipio).toBe(true);
    });

    it('num banco municipal, o mesmo recorte soma municípios e não aciona o aviso', async () => {
      const applyFilters = await loadApplyFilters();
      window.geoLevelFor = (id) => NIVEL[id];
      window.geoMeshState = meshReady(MESH);
      window.municipioYearly = cubeReady(CUBO);
      const f = applyFilters({ mesos: ['M1'] }, 'ibge_pevs');
      expect(f.recorte).toBe('Marajó (PA)');
      expect(f.recorteSemMunicipio).toBe(false);
    });

    it('só diz que o banco só tem dados por UF quando o registro diz: sem ele, ou banco desconhecido, nada', async () => {
      const applyFilters = await loadApplyFilters();
      window.geoMeshState = meshReady(MESH);
      window.municipioYearly = cubeReady([]);
      expect(applyFilters({ mesos: ['M1'] }, 'mdic_comex').recorteSemMunicipio).toBe(false);
      window.geoLevelFor = () => null;
      expect(applyFilters({ mesos: ['M1'] }, 'mdic_comex').recorteSemMunicipio).toBe(false);
    });

    it('COMTRADE (sem território): a série segue nacional, e nada nomeia um recorte sobre ela', async () => {
      const applyFilters = await loadApplyFilters();
      window.dataStore = { get: () => ({ ...SNAP, ufData: [], ufYearly: [] }) };
      window.geoLevelFor = (id) => NIVEL[id];
      window.geoMeshState = meshReady(MESH);
      window.municipioYearly = cubeReady([]);
      const f = applyFilters({ mesos: ['M1'] }, 'un_comtrade');
      // The numbers are the national ones: the facet narrows nothing here...
      expect(f.ts.length).toBeGreaterThan(0);
      expect(f.ts).toEqual(applyFilters({}, 'un_comtrade').ts);
      // ...so no card may say they sum the recorte's municípios.
      expect(f.recorte).toBeNull();
      expect(f.recorteFormas).toBeNull();
      expect(f.recorteSemMunicipio).toBe(false);
    });

    // "Seleção ativa" (MainScreen) counts what `ts` sums: `rowsInView`, `yearsCovered`, and the
    // estimate's shares only when there is no count. The points carry their Gold rows, as every
    // read has since v1.108.9: without them the count is unknown for another reason.
    const COM_LINHAS = {
      A: [{ y: 2020, v: 30, q: 3, family: 'mass', rows: 4 }, { y: 2021, v: 33, q: 3.3, family: 'mass', rows: 5 }],
      B: [{ y: 2020, v: 20, q: 2, family: 'mass', rows: 2 }, { y: 2021, v: 22, q: 2.2, family: 'mass', rows: 3 }],
      C: [{ y: 2020, v: 10, q: 1, family: 'mass', rows: 1 }, { y: 2021, v: 11, q: 1.1, family: 'mass', rows: 1 }],
    };
    // The link of the screen reading: st=PA&me=1502&mn=1501808, here the Marajó and one of its
    // municípios.
    const RECORTE = { states: ['PA'], mesos: ['M1'], munis: ['1'] };

    it('COMTRADE: a seleção ativa conta a série nacional, com o recorte ou sem ele', async () => {
      // Until v1.108.39 the facet stopped the count here, and the hero read "Linhas ≈ 458 · Anos
      // cobertos —" (an estimate from the município share) beside "37 mil · 26 / 26" with st=PA
      // alone, over the same national series.
      const applyFilters = await loadApplyFilters();
      window.dataStore = { get: () => ({ ...SNAP, productTS: COM_LINHAS, ufData: [], ufYearly: [] }) };
      window.geoLevelFor = (id) => NIVEL[id];
      window.geoMeshState = meshReady(MESH);
      window.municipioYearly = cubeReady([]);
      const soUf = applyFilters({ states: ['PA'] }, 'un_comtrade');
      const f = applyFilters(RECORTE, 'un_comtrade');
      expect(soUf.rowsInView).toBe(16);
      expect(f.rowsInView).toBe(16);
      expect(f.yearsCovered).toEqual([2020, 2021]);
      expect(f.yearsCovered).toEqual(soUf.yearsCovered);
      // And a payload with no count falls back to an estimate with no município share in it.
      expect(f._shares.muniShare).toBeNull();
    });

    it('COMEX (controle): o mesmo recorte segue contando a grade vazia, 0 linhas e nenhum ano', async () => {
      // The UF grid exists, and the recorte owns it: what the screen reading saw ("Linhas 0 de
      // 496 mil"), before and after the COMTRADE fix.
      const applyFilters = await loadApplyFilters();
      window.dataStore = { get: () => ({ ...SNAP, productTS: COM_LINHAS }) };
      window.geoLevelFor = (id) => NIVEL[id];
      window.geoMeshState = meshReady(MESH);
      window.municipioYearly = cubeReady([]);
      const f = applyFilters(RECORTE, 'mdic_comex');
      expect(f.rowsInView).toBe(0);
      expect(f.yearsCovered).toEqual([]);
      expect(f._shares.muniShare).toBeCloseTo(1 / MESH.length);
    });
  });
});
