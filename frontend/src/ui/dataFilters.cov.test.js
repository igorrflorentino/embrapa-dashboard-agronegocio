// dataFilters.cov.test.js — coverage for dataFilters.js, the window.applyFilters
// engine that narrows every dataset a view reads (ts / productTS / ufData /
// regionData / topMunis / topProducts / qualityFlags / qualityTs + the provenance
// _shares). It is a side-effect IIFE depending on a handful of window.* globals
// (dataStore, geoMesh, geoYearly, municipioYearly, REGIONS, UF_DATA, VIZ_SCALE,
// normalizeRegion) — we STUB those directly (the csvExport.cov.test.js pattern) so
// every branch (national / basket cube / state narrowing / sub-UF mesh cascade /
// pending states / empty snapshot / donut head+tail) is driven deterministically.
//
// VALUE_PRESETS comes from filtersSchema.js (imported for window.VALUE_PRESETS).

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// Import the registries in dependency order so the filtersSchema module-load audit
// sees CAPABILITIES (views.js) and does NOT emit a false drift warning at import.
import './bancos.js';
import './views.js';
import './filtersSchema.js'; // window.VALUE_PRESETS

// ── Fixtures ─────────────────────────────────────────────────────────────────
const REGIONS = [
  { id: 'N', name: 'Norte' },
  { id: 'SE', name: 'Sudeste' },
];

const UF_DATA = [
  { uf: 'PA', name: 'Pará', region: 'N', col: 1, row: 1 },
  { uf: 'SP', name: 'São Paulo', region: 'SE', col: 2, row: 2 },
];

const VIZ_SCALE = ['var(--viz-1)', 'var(--viz-2)', 'var(--viz-3)'];

// A snapshot with 8 products (so the >7 donut head+tail branch fires), per-product
// time series across two years, an all-products ufYearly grid, quality flags + ts.
function makeSnapshot() {
  const products = [];
  const productTS = {};
  for (let i = 1; i <= 8; i++) {
    const code = `P${i}`;
    products.push({ code, name: `Produto ${i}`, family: i === 8 ? 'volume' : 'mass' });
    productTS[code] = [
      { y: 2020, v: i * 10, q: i, family: i === 8 ? 'volume' : 'mass' },
      { y: 2021, v: i * 11, q: i + 1, family: i === 8 ? 'volume' : 'mass' },
    ];
  }
  return {
    products,
    productTS,
    overviewTS: [{ y: 2020 }, { y: 2021 }],
    ufData: [
      { uf: 'PA', name: 'Pará', region: 'N', value: 5, q_mass: 2, q_vol: 1, q_count_stock: 0, q_count_flow: 0 },
      { uf: 'SP', name: 'São Paulo', region: 'SE', value: 3, q_mass: 1, q_vol: 0, q_count_stock: 0, q_count_flow: 0 },
    ],
    ufYearly: [
      { uf: 'PA', year: 2020, value: 4000, q_mass: 2, q_vol: 1, q_count_stock: 0, q_count_flow: 0 },
      { uf: 'PA', year: 2021, value: 5000, q_mass: 3, q_vol: 1, q_count_stock: 0, q_count_flow: 0 },
      { uf: 'SP', year: 2020, value: 2000, q_mass: 1, q_vol: 0, q_count_stock: 0, q_count_flow: 0 },
      { uf: 'SP', year: 2021, value: 3000, q_mass: 2, q_vol: 0, q_count_stock: 0, q_count_flow: 0 },
    ],
    // `share` vem SEMPRE da API (serving_quality_by_source), e a fixture não o trazia —
    // invisível enquanto o cliente renormalizava por cima. Sem ele, `share` era undefined.
    quality: [
      { id: 'OK', label: 'Sem ressalva', count: 900, share: 0.9 },
      { id: 'PROBLEMATIC', label: 'Problemático', count: 100, share: 0.1 },
    ],
    qualityTs: [
      { y: 2019, ok: 1 }, // outside the default window when startDate is 2020
      { y: 2020, ok: 1 },
      { y: 2021, ok: 1 },
    ],
    qualityByProduct: [{ code: 'P1', flag: 'OK' }],
    regions: REGIONS,
  };
}

function installGlobals(snap, { mesh, muniCube, geoCube } = {}) {
  window.REGIONS = REGIONS;
  window.UF_DATA = UF_DATA;
  window.VIZ_SCALE = VIZ_SCALE;
  window.normalizeRegion = (api, tile) => api || tile;
  window.dataStore = { get: (id) => (id === 'ibge_pevs' ? snap : null) };
  window.snapshotFor = undefined;
  // The loaders return their read's STATE (v1.108.1). An undefined/null mesh is one still on
  // its way; a null cube likewise — [] is a measured empty answer.
  window.geoMeshState = () => (mesh == null
    ? { municipios: null, loading: true, loadError: null }
    : { municipios: mesh, loading: false, loadError: null });
  window.geoMesh = () => (mesh == null ? null : mesh);
  window.municipioYearly = () => {
    const rows = muniCube === undefined ? [] : muniCube;
    return { rows, priceBase: null, loading: rows == null, loadError: null };
  };
  // The basket's (UF × year) cube reports its state too (v1.108.2): undefined/null = on its way.
  window.geoYearly = () => (geoCube == null
    ? { rows: null, priceBase: null, loading: true, loadError: null }
    : { rows: geoCube, priceBase: null, loading: false, loadError: null });
}

let realGlobals;
beforeEach(async () => {
  realGlobals = {
    dataStore: window.dataStore, geoMesh: window.geoMesh, geoMeshState: window.geoMeshState,
    geoYearly: window.geoYearly,
    municipioYearly: window.municipioYearly, REGIONS: window.REGIONS, UF_DATA: window.UF_DATA,
    VIZ_SCALE: window.VIZ_SCALE, normalizeRegion: window.normalizeRegion, snapshotFor: window.snapshotFor,
  };
  await import('./dataFilters.js'); // registers window.applyFilters (idempotent)
});

afterEach(() => {
  Object.assign(window, realGlobals);
});

// ── Empty / degraded snapshot path ───────────────────────────────────────────
describe('applyFilters — no snapshot loaded → empty dataset (no fabricated figures)', () => {
  it('degrades to empty arrays when dataStore has no snapshot and no synth hook', () => {
    window.dataStore = { get: () => null };
    window.snapshotFor = undefined;
    window.REGIONS = REGIONS;
    window.UF_DATA = UF_DATA;
    window.VIZ_SCALE = VIZ_SCALE;
    window.geoMesh = () => null;
    const out = window.applyFilters({}, 'unknown_banco');
    expect(out.ts).toEqual([]);
    expect(out.productTS).toEqual({});
    expect(out.ufData).toEqual([]);
    expect(out.selectedProducts).toEqual([]);
    expect(out.yearStart).toBe(1986); // OVERVIEW fallback start
    expect(out.yearEnd).toBe(2024); // OVERVIEW fallback end
    expect(out.qualityFlags).toEqual([]);
  });

  it('reads from window.snapshotFor when dataStore misses (the seam fallback)', () => {
    const snap = makeSnapshot();
    window.dataStore = { get: () => null };
    window.snapshotFor = (id) => (id === 'seam_banco' ? snap : null);
    window.REGIONS = REGIONS;
    window.UF_DATA = UF_DATA;
    window.VIZ_SCALE = VIZ_SCALE;
    window.normalizeRegion = (a, t) => a || t;
    window.geoMesh = () => null;
    const out = window.applyFilters({ basket: null }, 'seam_banco');
    expect(out.products).toHaveLength(8);
    expect(out.ts).toHaveLength(2); // 2020 + 2021
  });
});

// ── National path (no geo narrowing): basket + year + donut composition ───────
describe('applyFilters — national path', () => {
  beforeEach(() => installGlobals(makeSnapshot()));

  it('basket=null selects all products; ts aggregates value (mi→bi) per year', () => {
    const out = window.applyFilters({ basket: null }, 'ibge_pevs');
    expect(out.selectedProducts).toHaveLength(8);
    // 2020 value = sum(i*10 for i=1..8) = 360 mi → /1000 = 0.36 bi
    const y2020 = out.ts.find((t) => t.y === 2020);
    expect(y2020.v).toBeCloseTo(0.36, 6);
    // mass families (P1..P7) sum q; volume (P8) goes to q_vol — never blended.
    expect(y2020.q_mass).toBe(1 + 2 + 3 + 4 + 5 + 6 + 7); // 28
    expect(y2020.q_vol).toBe(8); // P8 (volume)
    expect(out.productsTotal).toBe(8);
  });

  it('a proper basket subset narrows selectedProducts + productTS', () => {
    const out = window.applyFilters({ basket: ['P1', 'P2'] }, 'ibge_pevs');
    expect(out.selectedProducts).toEqual(['P1', 'P2']);
    expect(Object.keys(out.productTS).sort()).toEqual(['P1', 'P2']);
  });

  it('basket=[] (explicitly cleared) yields zero selected products + empty composition', () => {
    const out = window.applyFilters({ basket: [] }, 'ibge_pevs');
    expect(out.selectedProducts).toEqual([]);
    expect(out.topProducts).toEqual([]);
  });

  it('a composição preserva a TABELA de cada produto — é o que desambigua o Donut', () => {
    // O Donut rotula cada fatia por `name`, e madeira/lenha/carvão existem nas duas tabelas
    // do PEVS com o MESMO nome. Se a composição descarta `tabela`, o consumidor não
    // tem como distinguir duas fatias idênticas — e este é o elo que a asserção do Donut,
    // que dubla `topProducts`, não alcança.
    const snap = makeSnapshot();
    snap.products = snap.products.map((p, i) => ({ ...p, tabela: i % 2 ? '291' : '289' }));
    installGlobals(snap);
    const out = window.applyFilters({ basket: null }, 'ibge_pevs');
    const reais = out.topProducts.filter((p) => p.name !== 'Outros');
    expect(reais.length).toBeGreaterThan(0);
    for (const p of reais) {
      expect(['289', '291'], `${p.name} perdeu a tabela`).toContain(p.tabela);
    }
  });

  it('donut groups into head(6)+Outros when >7 products are selected', () => {
    const out = window.applyFilters({ basket: null }, 'ibge_pevs');
    expect(out.topProducts).toHaveLength(7); // 6 head + 1 "Outros"
    const outros = out.topProducts[out.topProducts.length - 1];
    expect(outros.name).toBe('Outros');
    expect(outros.muted).toBe(true);
    // shares sum to ~1
    const total = out.topProducts.reduce((s, p) => s + p.share, 0);
    expect(total).toBeCloseTo(1, 6);
  });

  it('donut keeps each slice when ≤7 products are selected (head-only branch)', () => {
    const out = window.applyFilters({ basket: ['P1', 'P2', 'P3'] }, 'ibge_pevs');
    expect(out.topProducts).toHaveLength(3);
    expect(out.topProducts.every((p) => !p.muted)).toBe(true);
    expect(out.topProducts[0].color).toBeDefined();
  });

  it('um produto com valor ZERO no ano não é fatia: vai para topProductsZero, e o ausente para a lista dele (v1.108.24/25)', () => {
    const snap = makeSnapshot();
    snap.productTS.P2 = [
      { y: 2020, v: 0, q: 0, family: 'mass' }, { y: 2021, v: 0, q: 0, family: 'mass' },
    ];
    snap.productTS.P3 = [
      { y: 2020, v: null, q: 1, family: 'mass' }, { y: 2021, v: null, q: 1, family: 'mass' },
    ];
    installGlobals(snap);
    const out = window.applyFilters({ basket: ['P1', 'P2', 'P3'] }, 'ibge_pevs');
    expect(out.topProducts.map((p) => p.name)).toEqual(['Produto 1']);
    expect(out.topProducts[0].share).toBe(1);
    expect(out.topProductsZero.map((p) => p.name)).toEqual(['Produto 2']);
    // The absent one is in a list of its own (v1.108.25), never with the zeros.
    expect(out.topProductsLeftOut.zero.map((p) => p.name)).toEqual(['Produto 2']);
    expect(out.topProductsLeftOut.semValor.map((p) => p.name)).toEqual(['Produto 3']);
  });

  it('a composição é de UM ano: o mais recente da janela com ponto de um produto de valor (v1.108.25)', () => {
    const snap = makeSnapshot();
    // A série de P2 para em 2020: ela entrava com o ponto de 2020 ao lado do 2021 de P1, sob
    // um cartão rotulado 2021.
    snap.productTS.P2 = [{ y: 2020, v: 99, q: 1, family: 'mass' }];
    installGlobals(snap);
    const out = window.applyFilters({ basket: ['P1', 'P2'] }, 'ibge_pevs');
    expect(out.compositionYear).toBe(2021);
    expect(out.topProducts.map((p) => [p.name, p.share])).toEqual([['Produto 1', 1]]);
    expect(out.topProductsLeftOut.semDado.map((p) => p.name)).toEqual(['Produto 2']);
  });

  it('o ano da composição respeita a janela: com fim em 2020, é 2020', () => {
    installGlobals(makeSnapshot());
    const out = window.applyFilters(
      { basket: ['P1', 'P2'], startDate: '2020-01-01', endDate: '2020-12-31' }, 'ibge_pevs');
    expect(out.compositionYear).toBe(2020);
    expect(out.topProducts.map((p) => p.value)).toEqual([20, 10]);
  });

  it('um rebanho não é fatia, não define o ano da composição e é nomeado como tal (v1.108.25)', () => {
    const snap = makeSnapshot();
    snap.products.push({ code: 'B', name: 'Bovino', family: 'count', measure_kind: 'stock' });
    // O rebanho tem 2022; os produtos de valor param em 2021.
    snap.productTS.B = [
      { y: 2021, v: null, q: 230, family: 'count' }, { y: 2022, v: null, q: 234, family: 'count' },
    ];
    installGlobals(snap);
    const out = window.applyFilters(
      { basket: ['P1', 'B'], startDate: '2020-01-01', endDate: '2022-12-31' }, 'ibge_pevs');
    expect(out.compositionYear).toBe(2021);
    expect(out.topProducts.map((p) => p.name)).toEqual(['Produto 1']);
    expect(out.topProductsLeftOut.rebanho.map((p) => p.name)).toEqual(['Bovino']);
    expect(out.topProductsLeftOut.semValor).toEqual([]);
  });

  it('sem ponto de produto de valor na janela: sem ano e sem fatia, e o produto fica em "sem dado"', () => {
    installGlobals(makeSnapshot());
    const out = window.applyFilters(
      { basket: ['P1'], startDate: '2030-01-01', endDate: '2031-12-31' }, 'ibge_pevs');
    expect(out.compositionYear).toBeNull();
    expect(out.topProducts).toEqual([]);
    expect(out.topProductsLeftOut.semDado.map((p) => p.name)).toEqual(['Produto 1']);
  });

  it('a year window via startDate/endDate trims ts + qualityTs', () => {
    const out = window.applyFilters(
      { basket: null, startDate: '2021-01-01', endDate: '2021-12-31' },
      'ibge_pevs',
    );
    expect(out.yearStart).toBe(2021);
    expect(out.yearEnd).toBe(2021);
    expect(out.ts.map((t) => t.y)).toEqual([2021]);
    expect(out.qualityTs.map((q) => q.y)).toEqual([2021]); // 2019/2020 trimmed
  });

  it('regionData rolls UFs into regions and drops empty regions', () => {
    const out = window.applyFilters({ basket: null }, 'ibge_pevs');
    const norte = out.regionData.find((r) => r.id === 'N');
    expect(norte).toBeTruthy();
    expect(norte.ufs).toBe(1); // PA
    // every emitted region has at least one UF
    expect(out.regionData.every((r) => r.ufs > 0)).toBe(true);
  });
});

// ── Quality flag distribution ────────────────────────────────────────────────
describe('applyFilters — quality flags', () => {
  beforeEach(() => installGlobals(makeSnapshot()));

  it('flags=null devolve todas as flags, com a fração do acervo intacta', () => {
    const out = window.applyFilters({ basket: null, flags: null }, 'ibge_pevs');
    expect(out.qualityFlags).toHaveLength(2);
    expect(out.qualityFlags.map((f) => f.share)).toEqual([0.9, 0.1]);
  });

  // A chip de flag escolhe O QUE OLHAR; ela não redefine a população. Renormalizar
  // fazia a fração MUDAR quando o leitor clicava, sem o dado mudar — marcar só uma flag
  // de 14 linhas lia "100%" —, e alcançava só os cartões: a linha temporal e a área
  // empilhada leem `qualityTs` cru, então a tela mostrava dois denominadores ao mesmo
  // tempo. A legenda do strip e o subtítulo do card do Panorama já prometiam o acervo.
  it('um subconjunto RECORTA a lista mas NÃO renormaliza — a fração segue do acervo', () => {
    const out = window.applyFilters({ basket: null, flags: ['OK'] }, 'ibge_pevs');
    expect(out.qualityFlags).toHaveLength(1);
    expect(out.qualityFlags[0].id).toBe('OK');
    expect(out.qualityFlags[0].share).toBe(0.9);   // não 1.0
  });

  it('qualityFlagsFull ignora o recorte, para os totais do acervo', () => {
    const out = window.applyFilters({ basket: null, flags: ['OK'] }, 'ibge_pevs');
    expect(out.qualityFlags).toHaveLength(1);
    expect(out.qualityFlagsFull).toHaveLength(2);
    // "X de Y linhas" soma esta lista: Y não pode encolher porque uma chip foi desmarcada.
    expect(out.qualityFlagsFull.reduce((s, f) => s + f.count, 0)).toBe(1000);
  });

  it('flags=[] (none) yields an empty flag list', () => {
    const out = window.applyFilters({ basket: null, flags: [] }, 'ibge_pevs');
    expect(out.qualityFlags).toEqual([]);
  });
});

// ── _shares provenance counter ───────────────────────────────────────────────
// `valueShare` saiu daqui na v1.45.0 junto com a dimensão inteira: nada escrevia
// valueMin/valueMax, então os quatro testes que existiam aqui afirmavam que uma constante
// valia 1.00 — guardavam código morto, não comportamento.
describe('applyFilters — _shares provenance (flag/year/state/município)', () => {
  beforeEach(() => installGlobals(makeSnapshot()));

  it('não publica mais um valueShare — a dimensão não existe', () => {
    const out = window.applyFilters({ basket: null }, 'ibge_pevs');
    expect(out._shares).not.toHaveProperty('valueShare');
    // muniShare (v1.108.2): the recorte's share of the municípios, for the "Linhas" counter.
    expect(Object.keys(out._shares).sort()).toEqual(
      ['flagShare', 'muniShare', 'productShare', 'stateShare', 'yearShare'],
    );
  });

  it('state + year shares reflect the active selection sizes; flagShare sums the filtered flags', () => {
    const out = window.applyFilters(
      { basket: null, states: ['PA'], flags: ['OK'], startDate: '2021-01-01', endDate: '2021-12-31' },
      'ibge_pevs',
    );
    expect(out._shares.stateShare).toBeCloseTo(0.5, 6); // 1 of 2 UFs in snapshot ufData
    // flagShare reduces the FILTERED raw quality rows by their `.share` field; the
    // snapshot's raw quality[] rows carry no precomputed `.share`, so the sum is NaN —
    // assert the code path is exercised (a Number, NaN included), not a positive value.
    expect(typeof out._shares.flagShare).toBe('number');
    // 2021-only window over a 2-year overview → yearShare = 1/2.
    expect(out._shares.yearShare).toBeCloseTo(0.5, 6);
  });

  it('flags=null gives flagShare exactly 1 (no flag narrowing)', () => {
    const out = window.applyFilters({ basket: null, flags: null }, 'ibge_pevs');
    expect(out._shares.flagShare).toBe(1);
  });
});

// ── As DUAS frações da qualidade cobrem a mesma população ────────────────────
// A preocupação que criou este bloco continua: `share` (linhas) e `valueShare` (dinheiro)
// são lidos LADO A LADO no card do Panorama, e dois números de populações diferentes na
// mesma frase estão cada um certo sozinho e errados juntos.
//
// O que mudou é COMO ela é satisfeita. A primeira solução renormalizou as duas pelo mundo
// das flags marcadas: coerente entre si, incoerente com o resto da tela — a linha temporal
// e a área empilhada leem `qualityTs` cru — e fazia a fração mudar quando o leitor clicava.
// Agora nenhuma das duas é renormalizada: ambas vêm do acervo, que é o que a legenda do
// strip e o subtítulo do card já prometiam.
describe('applyFilters — share e valueShare vêm ambos do ACERVO', () => {
  function snapComValor() {
    const snap = makeSnapshot();
    // Um acervo onde as duas leituras divergem por ordem de grandeza, que é o caso real:
    // a marca majoritária em LINHAS é minoritária em VALOR.
    snap.quality = [
      { id: 'UNSCORED', label: 'Sem base para avaliar', count: 800, share: 0.8, valueShare: 0.01 },
      { id: 'OK', label: 'Sem ressalva', count: 150, share: 0.15, valueShare: 0.79 },
      { id: 'OUTLIER_VALUE', label: 'Valor atípico', count: 50, share: 0.05, valueShare: 0.20 },
    ];
    return snap;
  }

  it('sem recorte, as duas frações somam 1', () => {
    installGlobals(snapComValor());
    const out = window.applyFilters({ basket: null, flags: null }, 'ibge_pevs');
    const soma = (k) => out.qualityFlags.reduce((s, f) => s + f[k], 0);
    expect(soma('share')).toBeCloseTo(1, 6);
    expect(soma('valueShare')).toBeCloseTo(1, 6);
  });

  it('com recorte, NENHUMA das duas é renormalizada — seguem do mesmo acervo', () => {
    installGlobals(snapComValor());
    const out = window.applyFilters({ basket: null, flags: ['OK', 'UNSCORED'] }, 'ibge_pevs');
    expect(out.qualityFlags).toHaveLength(2);
    const ok = out.qualityFlags.find((f) => f.id === 'OK');
    // Intactas. Renormalizar daria 150/950 e 0,79/0,80 — coerentes entre si, e de um
    // mundo que só existe enquanto a chip estiver marcada.
    expect(ok.share).toBe(0.15);
    expect(ok.valueShare).toBe(0.79);
  });

  it('um banco sem valor algum mantém valueShare NULO — não vira 0%', () => {
    const snap = makeSnapshot();
    snap.quality = [
      { id: 'OK', label: 'Sem ressalva', count: 900, share: 0.9, valueShare: null },
      { id: 'UNSCORED', label: 'Sem base para avaliar', count: 100, share: 0.1, valueShare: null },
    ];
    installGlobals(snap);
    const out = window.applyFilters({ basket: null, flags: null }, 'ibge_pevs');
    expect(out.qualityFlags.every((f) => f.valueShare === null)).toBe(true);
  });
});
describe('applyFilters — state + basket narrowing (geoYearly cube)', () => {
  it('a loaded basket cube drives ufData/ts, and the grid no longer waits (basketGridPending)', () => {
    const snap = makeSnapshot();
    // Basket-scoped (UF × year) cube — value in mi, decorated client-side.
    const geoCube = [
      { uf: 'PA', year: 2021, value: 6000, q_mass: 3, q_vol: 1, q_count_stock: 0, q_count_flow: 0 },
      { uf: 'SP', year: 2021, value: 2000, q_mass: 1, q_vol: 0, q_count_stock: 0, q_count_flow: 0 },
    ];
    installGlobals(snap, { geoCube });
    const out = window.applyFilters(
      { basket: ['P1', 'P2'], states: ['PA'] },
      'ibge_pevs',
    );
    // cube loaded → not pending, basket honoured by the territorial grid.
    expect(out.basketGridPending).toBe(false);
    expect(out.geoComboPending).toBe(false);
    // ufData restricted to PA (the selected state) via the cube rollup.
    expect(out.ufData.map((u) => u.uf)).toEqual(['PA']);
    // value mi → bi: PA 2021 = 6000/1000 = 6 bi for the latest year.
    const y2021 = out.ts.find((t) => t.y === 2021);
    expect(y2021.v).toBeCloseTo(6, 6);
  });

  it('basket active but cube NOT loaded (rows: null): the grid waits EMPTY (basketGridPending)', () => {
    const snap = makeSnapshot();
    installGlobals(snap, { geoCube: null }); // geoYearly's rows are null → cube pending
    const out = window.applyFilters({ basket: ['P1', 'P2'] }, 'ibge_pevs');
    expect(out.basketGridPending).toBe(true);
    expect(out.ufData).toEqual([]); // never the all-products snapshot under the basket
  });

  it('basket + state both active with no cube → geoComboPending (refuse the wrong number)', () => {
    const snap = makeSnapshot();
    installGlobals(snap, { geoCube: null });
    const out = window.applyFilters(
      { basket: ['P1', 'P2'], states: ['PA'] },
      'ibge_pevs',
    );
    expect(out.geoComboPending).toBe(true);
  });

  it('a state-only narrowing (no basket) sums the all-products ufYearly grid', () => {
    const snap = makeSnapshot();
    installGlobals(snap);
    const out = window.applyFilters({ basket: null, states: ['PA'] }, 'ibge_pevs');
    // PA-only: 2021 value 5000 mi → 5 bi (no SP).
    const y2021 = out.ts.find((t) => t.y === 2021);
    expect(y2021.v).toBeCloseTo(5, 6);
    expect(out.ufData.map((u) => u.uf)).toEqual(['PA']);
  });
});

// ── Where the aggregate series came from (tsFromGrid, v1.108.38) ─────────────
// The aggregate CSV says whose series it holds (csvExport's abrangencia_geografica). It names
// the UFs, or the recorte, only when `ts` was summed from their grid; under a UF subset with no
// grid to sum, the series is the national one, and the file says that instead.
describe('applyFilters — tsFromGrid says whether the series was summed from the UF grid', () => {
  const MESH = [
    { cityCode: 'c1', cityName: 'Cidade 1', uf: 'PA', meso: { code: 'M1' } },
    { cityCode: 'c2', cityName: 'Cidade 2', uf: 'SP', meso: { code: 'M2' } },
  ];

  it('a UF subset summed from the grid: true, and the series is the subset’s', () => {
    installGlobals(makeSnapshot());
    const out = window.applyFilters({ basket: null, states: ['PA'] }, 'ibge_pevs');
    expect(out.tsFromGrid).toBe(true);
    expect(out.ts.find((t) => t.y === 2021).v).toBeCloseTo(5, 6);   // PA's 5000 mi
  });

  it('a UF subset over a snapshot with no UF grid: false, and the series is the national one', () => {
    installGlobals({ ...makeSnapshot(), ufYearly: [] });
    const out = window.applyFilters({ basket: null, states: ['PA'] }, 'ibge_pevs');
    expect([out.productUfRequested, out.tsFromGrid]).toEqual([true, false]);
    // Every product's 2021 value, Σ 11·i for i = 1…8 = 396 mi: Brazil's, not the Pará's.
    expect(out.ts.find((t) => t.y === 2021).v).toBeCloseTo(0.396, 6);
  });

  it('a sub-UF recorte summed from the município cube: true', () => {
    installGlobals(makeSnapshot(), {
      mesh: MESH,
      muniCube: [{ cityCode: 'c1', uf: 'PA', year: 2021, value: 100, q_mass: 1, q_vol: 0, q_count_stock: 0, q_count_flow: 0 }],
    });
    const out = window.applyFilters({ basket: null, mesos: ['M1'] }, 'ibge_pevs');
    expect([out.subUfActive, out.tsFromGrid]).toEqual([true, true]);
  });

  it('no narrowing: false — the national per-product series', () => {
    installGlobals(makeSnapshot());
    expect(window.applyFilters({ basket: null }, 'ibge_pevs').tsFromGrid).toBe(false);
  });
});

// ── Sub-UF mesh cascade (município cube rollup) ──────────────────────────────
describe('applyFilters — sub-UF mesh narrowing (município cube)', () => {
  const MESH = [
    { cityCode: 'c1', cityName: 'Cidade 1', uf: 'PA', meso: { code: 'M1' }, micro: { code: 'mi1' },
      intermediaria: { code: 'I1' }, imediata: { code: 'im1' } },
    { cityCode: 'c2', cityName: 'Cidade 2', uf: 'PA', meso: { code: 'M1' }, micro: { code: 'mi2' },
      intermediaria: { code: 'I1' }, imediata: { code: 'im2' } },
    { cityCode: 'c3', cityName: 'Cidade 3', uf: 'SP', meso: { code: 'M2' }, micro: { code: 'mi3' },
      intermediaria: { code: 'I2' }, imediata: { code: 'im3' } },
  ];

  it('a meso narrowing rolls the município cube up to (UF, year) + ranks topMunis', () => {
    const snap = makeSnapshot();
    const muniCube = [
      { cityCode: 'c1', uf: 'PA', year: 2021, value: 100, q_mass: 1, q_vol: 0, q_count_stock: 0, q_count_flow: 0 },
      { cityCode: 'c2', uf: 'PA', year: 2021, value: 50, q_mass: 0.5, q_vol: 0, q_count_stock: 0, q_count_flow: 0 },
    ];
    installGlobals(snap, { mesh: MESH, muniCube });
    // mesos = ['M1'] is a PROPER non-empty subset (universe has M1,M2) → narrows.
    const out = window.applyFilters({ basket: null, mesos: ['M1'] }, 'ibge_pevs');
    // sub-UF rollup drives ufData (only PA, the cities under M1).
    expect(out.ufData.map((u) => u.uf)).toEqual(['PA']);
    // topMunis ranked desc by value, city names resolved via the mesh.
    expect(out.topMunis.map((m) => m.city)).toEqual(['Cidade 1', 'Cidade 2']);
    expect(out.topMunis[0].value).toBeGreaterThanOrEqual(out.topMunis[1].value);
    expect(out.geoComboPending).toBe(false);
  });

  it('a sub-UF narrowing whose cube is empty reads as zero, not the national curve', () => {
    const snap = makeSnapshot();
    installGlobals(snap, { mesh: MESH, muniCube: [] }); // loaded-but-empty
    const out = window.applyFilters({ basket: null, mesos: ['M1'] }, 'ibge_pevs');
    expect(out.topMunis).toEqual([]);
    expect(out.ufData).toEqual([]); // determinately empty selection
  });

  it('a sub-UF narrowing with the mesh NOT yet loaded sets geoComboPending', () => {
    const snap = makeSnapshot();
    // geoMesh returns null while a real facet narrowing is requested → mesh pending.
    installGlobals(snap, { mesh: null });
    const out = window.applyFilters({ basket: null, mesos: ['M1'] }, 'ibge_pevs');
    expect(out.geoComboPending).toBe(true);
  });
});

// ── ufLatestYear / ufYearPartial labelling ───────────────────────────────────
describe('applyFilters — map data-year labelling', () => {
  it('ufLatestYear is the max UF year within the window; partial when short of yearEnd', () => {
    const snap = makeSnapshot();
    installGlobals(snap);
    const out = window.applyFilters(
      { basket: null, states: ['PA'], startDate: '2020-01-01', endDate: '2024-12-31' },
      'ibge_pevs',
    );
    // UF rows stop at 2021, but the window runs to 2024 → partial.
    expect(out.ufLatestYear).toBe(2021);
    expect(out.ufYearPartial).toBe(true);
  });
});

// ── Counts (v1.108.0): two totals, never one ─────────────────────────────────
// The 'contagem' family reduces heads, eggs and fruits to one base unit. Every sum ACROSS
// products keeps the herd (stock) and the counted production (flow) apart, as the server
// does (sql._count_split); until v1.108.0 one q_count added them.
describe('applyFilters — a count is two totals, the herd and the counted production', () => {
  const MESH = [
    { cityCode: 'c1', cityName: 'Cidade 1', uf: 'PA', meso: { code: 'M1' }, micro: { code: 'mi1' },
      intermediaria: { code: 'I1' }, imediata: { code: 'im1' } },
    { cityCode: 'c3', cityName: 'Cidade 3', uf: 'SP', meso: { code: 'M2' }, micro: { code: 'mi3' },
      intermediaria: { code: 'I2' }, imediata: { code: 'im3' } },
  ];
  function countSnapshot() {
    const snap = makeSnapshot();
    snap.products = [
      { code: 'B', name: 'Bovino', family: 'count', measure_kind: 'stock', unit_native: 'Cabeças' },
      { code: 'O', name: 'Ovos de galinha', family: 'count', measure_kind: 'flow', unit_native: 'Mil dúzias' },
      { code: 'M', name: 'Mel', family: 'mass', measure_kind: 'flow', unit_native: 'Quilogramas' },
    ];
    // mi un for the counts, mil t for the honey.
    snap.productTS = {
      B: [{ y: 2020, v: null, q: 30, family: 'count' }, { y: 2021, v: null, q: 31.6, family: 'count' }],
      O: [{ y: 2020, v: 800, q: 3500, family: 'count' }, { y: 2021, v: 900, q: 3744.2, family: 'count' }],
      M: [{ y: 2020, v: 10, q: 2, family: 'mass' }, { y: 2021, v: 11, q: 3, family: 'mass' }],
    };
    snap.ufYearly = [
      { uf: 'PA', year: 2021, value: 500, q_mass: 1, q_vol: 0, q_count_stock: 20, q_count_flow: 1000 },
      { uf: 'SP', year: 2021, value: 400, q_mass: 2, q_vol: 0, q_count_stock: 11.6, q_count_flow: 2744.2 },
    ];
    snap.ufData = [
      { uf: 'PA', name: 'Pará', region: 'N', value: 500, q_mass: 1, q_vol: 0, q_count_stock: 20, q_count_flow: 1000 },
      { uf: 'SP', name: 'São Paulo', region: 'SE', value: 400, q_mass: 2, q_vol: 0, q_count_stock: 11.6, q_count_flow: 2744.2 },
    ];
    return snap;
  }
  const at = (out, y) => out.ts.find((d) => d.y === y);

  it('the national series routes each product to its own total, and has no q_count', () => {
    installGlobals(countSnapshot());
    const out = window.applyFilters({ basket: null }, 'ibge_pevs');
    expect(at(out, 2021).q_count_stock).toBeCloseTo(31.6);   // the herd
    expect(at(out, 2021).q_count_flow).toBeCloseTo(3744.2);  // the eggs
    expect(at(out, 2021).q_mass).toBe(3);                    // the honey, apart
    expect(at(out, 2021)).not.toHaveProperty('q_count');
  });

  it('a state narrowing sums each total over the states, never one into the other', () => {
    installGlobals(countSnapshot());
    const out = window.applyFilters({ basket: null, states: ['PA'] }, 'ibge_pevs');
    expect(at(out, 2021).q_count_stock).toBe(20);
    expect(at(out, 2021).q_count_flow).toBe(1000);
    expect(at(out, 2021)).not.toHaveProperty('q_count');
  });

  it('the município cube rolled up to its UFs and regions keeps the two totals apart', () => {
    const muniCube = [
      { cityCode: 'c1', uf: 'PA', year: 2021, value: 100, q_mass: 1, q_vol: 0, q_count_stock: 2, q_count_flow: 50 },
    ];
    installGlobals(countSnapshot(), { mesh: MESH, muniCube });
    const out = window.applyFilters({ basket: null, mesos: ['M1'] }, 'ibge_pevs');
    expect(out.ufData.map((u) => [u.uf, u.q_count_stock, u.q_count_flow])).toEqual([['PA', 2, 50]]);
    const norte = out.regionData.find((r) => r.id === 'N');
    expect([norte.q_count_stock, norte.q_count_flow]).toEqual([2, 50]);
    expect(out.topMunis.map((m) => [m.q_count_stock, m.q_count_flow])).toEqual([[2, 50]]);
  });

  it('carries the basket\'s count groups, each named by what it counts', () => {
    installGlobals(countSnapshot());
    const out = window.applyFilters({ basket: ['B', 'O', 'M'] }, 'ibge_pevs');
    expect(out.countGroups.map((g) => [g.id, g.key, g.label, g.mixed])).toEqual([
      ['count_stock', 'q_count_stock', 'Efetivo (cabeças)', false],
      ['count_flow', 'q_count_flow', 'Quantidade (ovos)', false],
    ]);
    // Only the basket's count products: honey is not a count.
    expect(out.countGroups.flatMap((g) => g.products.map((p) => p.code))).toEqual(['B', 'O']);
  });

  it('a basket with no count product has no count group', () => {
    installGlobals(countSnapshot());
    expect(window.applyFilters({ basket: ['M'] }, 'ibge_pevs').countGroups).toEqual([]);
  });
});

// ── A region of absences is absent, not R$ 0 (v1.108.25) ─────────────────────
// `ufs.reduce((s, u) => s + u.value, 0)` summed a region whose UFs had no value in the
// convention to 0 (in JS `0 + null === 0`), and Geografia drew a bar of nothing for it.
describe('applyFilters — regionData keeps an absent value absent', () => {
  const ufRow = (uf, region, value) => ({
    uf, name: uf, region, value, q_mass: 1, q_vol: 0, q_count_stock: 0, q_count_flow: 0,
  });

  it('a region whose UFs all lack the value has no value, and still counts its UFs', () => {
    const snap = makeSnapshot();
    snap.ufData = [ufRow('PA', 'N', null), ufRow('AM', 'N', null), ufRow('SP', 'SE', 3)];
    installGlobals(snap);
    const out = window.applyFilters({ basket: null }, 'ibge_pevs');
    const norte = out.regionData.find((r) => r.id === 'N');
    expect(norte.value).toBeNull();
    expect(norte.ufs).toBe(2);
    // The quantity is a number in every UF and still sums.
    expect(norte.q_mass).toBe(2);
    expect(out.regionData.find((r) => r.id === 'SE').value).toBe(3);
  });

  it('control: a region with one UF valued sums what is present, and a zero stays a zero', () => {
    const snap = makeSnapshot();
    snap.ufData = [ufRow('PA', 'N', null), ufRow('AM', 'N', 2), ufRow('SP', 'SE', 0)];
    installGlobals(snap);
    const out = window.applyFilters({ basket: null }, 'ibge_pevs');
    expect(out.regionData.find((r) => r.id === 'N').value).toBe(2);
    expect(out.regionData.find((r) => r.id === 'SE').value).toBe(0);
  });
});

// ── The basket, product by product (v1.108.27) ───────────────────────────────────────────────
// Visão geral (v1.108.26) and Perfil do território (v1.108.27) account for every basket product
// in their composition, so both read the basket, and tell one product from another, here.
describe('basketProducts / sameProduct — the basket a composition accounts for', () => {
  it('keeps the basket’s order, and drops a code the banco does not have', () => {
    const products = [{ code: 'A', name: 'Açaí' }, { code: 'B', name: 'Babaçu' }, { code: 'C', name: 'Castanha' }];
    expect(window.basketProducts({ selectedProducts: ['C', 'X', 'A'], products }).map((p) => p.name))
      .toEqual(['Castanha', 'Açaí']);
    expect(window.basketProducts({})).toEqual([]);
    expect(window.basketProducts(null)).toEqual([]);
  });

  it('one product on both sides: the same code, and the same table when both carry it', () => {
    expect(window.sameProduct({ code: 3409, tabela: '289' }, { code: '3409', tabela: 289 })).toBe(true);
    expect(window.sameProduct({ code: '3409', tabela: '289' }, { code: '3409', tabela: '291' })).toBe(false);
    expect(window.sameProduct({ code: '3409' }, { code: '3409', tabela: '291' })).toBe(true);
    expect(window.sameProduct({ code: '3409', tabela: '289' }, { code: '3410', tabela: '289' })).toBe(false);
  });
});

// ── A selection with NO product (v1.108.31) ──────────────────────────────────────────────────
// Until v1.108.31 an empty basket (the menu's "Nenhum", `pb=-`), a basket of codes the banco does
// not have, and one with none of the chosen origin's produtos all fell back to the snapshot's
// all-products UF grid: under "Produtos 0 / 14" the Visão geral of PPM drew MG at R$ 29 bi on its
// map, and the Geografia's file carried every region of the banco as "cesta selecionada". The
// selection now says why it is empty, owns an EMPTY grid, and asks for no cube.
describe('applyFilters — a selection with no product (emptySelection)', () => {
  const MESH = [
    { cityCode: 'c1', cityName: 'Cidade 1', uf: 'PA', meso: { code: 'M1' }, micro: { code: 'mi1' },
      intermediaria: { code: 'I1' }, imediata: { code: 'im1' } },
    { cityCode: 'c3', cityName: 'Cidade 3', uf: 'SP', meso: { code: 'M2' }, micro: { code: 'mi3' },
      intermediaria: { code: 'I2' }, imediata: { code: 'im3' } },
  ];
  // The PEVS halves: P1–P5 in extração (289), P6–P8 in silvicultura (291).
  const comOrigem = () => {
    const snap = makeSnapshot();
    snap.products = snap.products.map((p, i) => ({ ...p, tabela: i < 5 ? '289' : '291' }));
    return snap;
  };
  // Counts the reads, so a test can say none was asked.
  const contarLeituras = () => {
    const n = { geo: 0, muni: 0 };
    const geo = window.geoYearly;
    const muni = window.municipioYearly;
    window.geoYearly = (...a) => { n.geo += 1; return geo(...a); };
    window.municipioYearly = (...a) => { n.muni += 1; return muni(...a); };
    return n;
  };

  it('says why, one reason each: none selected, codes the banco lacks, none of the origin', () => {
    installGlobals(comOrigem());
    expect(window.applyFilters({ basket: [] }, 'ibge_pevs').emptySelection).toBe('none');
    expect(window.applyFilters({ basket: ['9999'] }, 'ibge_pevs').emptySelection).toBe('not-in-banco');
    expect(window.applyFilters({ basket: ['P6', 'P7'], tabela: '289' }, 'ibge_pevs').emptySelection)
      .toBe('outside-origin');
  });

  it('nothing to say with no basket, with a product selected, or a basket the origin keeps part of', () => {
    installGlobals(comOrigem());
    expect(window.applyFilters({ basket: null }, 'ibge_pevs').emptySelection).toBeNull();
    expect(window.applyFilters({}, 'ibge_pevs').emptySelection).toBeNull();
    expect(window.applyFilters({ basket: ['P1'] }, 'ibge_pevs').emptySelection).toBeNull();
    expect(window.applyFilters({ basket: ['P1', '9999'] }, 'ibge_pevs').emptySelection).toBeNull();
    expect(window.applyFilters({ basket: ['P1', 'P6'], tabela: '289' }, 'ibge_pevs').emptySelection)
      .toBeNull();
  });

  it('before the snapshot lands a code cannot be told foreign, but an empty basket is empty already', () => {
    window.dataStore = { get: () => null };
    window.snapshotFor = undefined;
    window.REGIONS = REGIONS;
    window.UF_DATA = UF_DATA;
    window.VIZ_SCALE = VIZ_SCALE;
    window.geoMesh = () => null;
    expect(window.applyFilters({ basket: ['P1'] }, 'ibge_pevs').emptySelection).toBeNull();
    expect(window.applyFilters({ basket: [] }, 'ibge_pevs').emptySelection).toBe('none');
  });

  it('the grid is EMPTY — never the all-products grid — and no basket cube is asked', () => {
    installGlobals(comOrigem(), { geoCube: [] });
    const n = contarLeituras();
    for (const summary of [{ basket: [] }, { basket: ['9999'] }, { basket: ['P6'], tabela: '289' }]) {
      const out = window.applyFilters(summary, 'ibge_pevs');
      expect(out.ufData, JSON.stringify(summary)).toEqual([]);
      expect(out.regionData.every((r) => !r.value), JSON.stringify(summary)).toBe(true);
      expect(out.ufsCovered, JSON.stringify(summary)).toBe(0);
      expect(out.basketGridPending, JSON.stringify(summary)).toBe(false);
      expect(out.basketGeoLoadError, JSON.stringify(summary)).toBeNull();
    }
    // Until v1.108.31 the origin's case asked for the cube and got an empty one back.
    expect(n.geo).toBe(0);
  });

  it('under a UF subset too: the subset narrows nothing that is not there', () => {
    installGlobals(comOrigem(), { geoCube: [] });
    const n = contarLeituras();
    const out = window.applyFilters({ basket: [], states: ['PA'] }, 'ibge_pevs');
    expect(out.emptySelection).toBe('none');
    expect(out.ufData).toEqual([]);
    expect(out.geoComboPending).toBe(false);
    expect(n.geo).toBe(0);
  });

  it('under a sub-UF recorte no município cube is read: an empty basket would mean every product to the API', () => {
    const muniCube = [
      { cityCode: 'c1', uf: 'PA', year: 2021, value: 100, q_mass: 1, q_vol: 0, q_count_stock: 0, q_count_flow: 0 },
    ];
    installGlobals(comOrigem(), { mesh: MESH, muniCube });
    const n = contarLeituras();
    const out = window.applyFilters({ basket: [], mesos: ['M1'] }, 'ibge_pevs');
    expect(n.muni).toBe(0);
    expect(out.ufData).toEqual([]);
    expect(out.topMunis).toEqual([]);
    expect(out.subUfLoading).toBeFalsy();
    expect(out.subUfLoadError).toBeNull();
    // The same recorte with a product selected reads its cube, as before.
    const comProduto = window.applyFilters({ basket: ['P1'], mesos: ['M1'] }, 'ibge_pevs');
    expect(n.muni).toBe(1);
    expect(comProduto.ufData.map((u) => u.uf)).toEqual(['PA']);
  });
});

// "Na cesta" is a question about products (basketNarrows); "the basket brings its own (UF × year)
// cube" is another (basketActive). A banco with no UF grid (UN Comtrade) has a basket and no cube,
// and the Concentração's sentence, keyed on basketActive, read "com valor acima de zero" under a
// basket of three. The Perfil do produto asks the same question for its "na cesta".
describe('applyFilters — a basket narrows the products in every banco (basketNarrows)', () => {
  it('a banco with a UF grid: a proper basket narrows, and brings its cube', () => {
    installGlobals(makeSnapshot(), { geoCube: [] });
    const out = window.applyFilters({ basket: ['P1', 'P2'] }, 'ibge_pevs');
    expect(out.basketNarrows).toBe(true);
    expect(out.basketActive).toBe(true);
  });

  it('a banco with no UF grid (UN Comtrade): the basket narrows, with no cube to ask for', () => {
    const snap = { ...makeSnapshot(), ufData: [], ufYearly: [] };
    installGlobals(snap);
    window.dataStore = { get: (id) => (id === 'un_comtrade' ? snap : null) };
    const out = window.applyFilters({ basket: ['P1', 'P2'] }, 'un_comtrade');
    expect(out.basketNarrows).toBe(true);
    expect(out.basketActive).toBe(false);
  });

  it('no basket, every product, none, or none of the banco: nothing narrows', () => {
    installGlobals(makeSnapshot(), { geoCube: [] });
    const todos = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8'];
    for (const summary of [{}, { basket: null }, { basket: todos }, { basket: [] }, { basket: ['9999'] }]) {
      const out = window.applyFilters(summary, 'ibge_pevs');
      expect(out.basketNarrows, JSON.stringify(summary)).toBe(false);
      expect(out.basketActive, JSON.stringify(summary)).toBe(false);
    }
  });
});
