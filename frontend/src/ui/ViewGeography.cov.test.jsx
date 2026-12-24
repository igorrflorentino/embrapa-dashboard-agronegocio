// ViewGeography.cov.test.jsx — render coverage for the territorial-distribution view.
// ViewGeography composes a wide set of window.* helpers (metric conventions, geo
// scalers) + chart widgets and branches heavily on the active metric (value / mass /
// volume / cabeças), the granularity scope (região / UF / município), and a handful of
// honest empty/partial states. Following the ViewFlows/ViewConcentration pattern, we
// stub every window.* dependency so each branch is exercised deterministically, then
// assert the view renders without crashing and that the relevant content surfaces.
//
// The view reads React hooks off the GLOBAL `React` (the prototype convention —
// `const { useState: useGeoState } = React` runs at import time), so we set
// globalThis.React / window.React BEFORE importing the view.

import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The REAL drill module, not a stub: it is pure and dependency-free, and a stubbed
// level derivation would let the view and the test disagree about where the researcher
// is — the exact class of divergence that shipped bugs earlier today.
import './geoDrill.js';
// The REAL origin registry + `labelProductRows`. The call in the view is DELIBERATELY
// unconditional: a missing helper must blow up, not make the chart silently merge
// the two halves of PEVS into one bar again.
import './filtersSchema.js';
import { cleanup, fireEvent, render } from '@testing-library/react';

// The click-a-UF-to-filter rule lives in geoSelect.js (shared with Visão geral and
// Qualidade) and self-registers on window, exactly as main.jsx loads it. Imported
// rather than stubbed so these tests exercise the REAL selection logic — including
// the sub-UF facet reset, which is the part that is easy to get wrong.
import './geoSelect.js';
// The REAL RecorteNote, registered on window exactly as main.jsx loads it: it is a pure
// four-line component, and stubbing it away would hide the very disclosure these views
// exist to carry.
import './RecorteNote.jsx';
// The REAL count rule (which counts may be added, what each is called) and the notes that
// name what a count reading leaves out: the defect they fix lived in a hand-written label.
import './countUnits.js';
import './CountUnitNotes.jsx';
// The REAL guard of COMEX's single zero rule (guardedZeroTotal), registered on window as
// main.jsx loads it: a stub would let the view and the rule disagree about which total is a gap.
import '../data/comexPeriod.js';

// Captured props from the stubbed chart widgets, so we can assert what each branch fed.
let choroProps, tileMapProps, heatmapProps, barChartCalls, productsByUfCalls, muniMapProps, regionBarsProps;

function stubGlobals(filtered, opts = {}) {
  const {
    geoLevel = 'municipio',     // 'municipio' (IBGE) vs 'uf' (trade) → muniCapable
    baseCcy = 'BRL',
    meta = null,                // dataStore.meta(db) → partial-year calendar signal
    productsByUf = { products: [] },
  } = opts;

  window.applyFilters = () => filtered;
  window.DEFAULT_CONVENTIONS = { currency: 'BRL', correction: 'IPCA', autoScale: true };

  // Metric-convention helpers — identity-ish so the math stays predictable.
  window.canonCurrencyFor = () => baseCcy;
  window.convFactorFor = () => 1;          // valueMul = 1 * 1e6
  window.massQtyMul = () => 1e3;
  window.volumeQtyMul = () => 1e6;
  window.countQtyMul = () => 1e6;
  window.valueAxisLabel = () => 'R$';
  window.massAxisLabel = () => 't';
  window.volumeAxisLabel = () => 'm³';
  window.countAxisLabel = () => 'cab';
  window.geoLevelFor = () => geoLevel;
  window.isCanonicalUf = (uf) => ['PA', 'SP', 'MT'].includes(uf);
  window.UF_DATA = [
    { uf: 'PA', name: 'Pará', region: 'N' },
    { uf: 'SP', name: 'São Paulo', region: 'SE' },
    { uf: 'MT', name: 'Mato Grosso', region: 'CO' },
  ];
  window.REGIONS = [
    { id: 'N', label: 'Norte' }, { id: 'SE', label: 'Sudeste' }, { id: 'CO', label: 'Centro-Oeste' },
  ];

  // scaleSeries: pass through data + a stable label so the DOM is assertable.
  window.scaleSeries = (data, _max, _conv, _key, label) => ({ data: data || [], label });
  window.autoScaleNum = (v) => {
    const a = Math.abs(v || 0);
    if (a >= 1e9) return { factor: 1e9, suffix: 'bi' };
    if (a >= 1e6) return { factor: 1e6, suffix: 'mi' };
    if (a >= 1e3) return { factor: 1e3, suffix: 'mil' };
    return { factor: 1, suffix: '' };
  };
  window.scaleLabel = (unit, suffix) => (suffix ? `${unit} (${suffix})` : unit);

  window.dataStore = {
    get: () => ({}), // CONF-1: the heatmap no longer reads dataStore.get(db).ufYearly
    meta: () => meta,
  };
  window.productsByUf = (db, summary, conv) => {
    productsByUfCalls.push({ db, summary, conv });
    return productsByUf;
  };
  window.geoMesh = undefined;
  window.geoMeshState = undefined;
  window.municipioYearly = undefined;
  window.openFilterMenu = vi.fn();
  window.patchFilter = vi.fn();

  // Composed widgets — capture props / render markers.
  window.UnitFamilyBanner = () => <div className="ufb" />;
  // The app always provides Icon (bootstrap-globals); a harness without it turns any
  // icon-bearing element into "Element type is invalid", which reads as a component
  // bug rather than a missing stub.
  window.Icon = ({ name }) => <span data-icon={name} />;
  window.SectionHeader = ({ overline, title, action }) => (
    <div className="sh">
      <span className="sh-ov">{overline}</span>
      <span className="sh-title">{title}</span>
      <span className="sh-action">{action}</span>
    </div>
  );
  window.RegionBars = (props) => { regionBarsProps = props; return <div className="regionbars" />; };
  window.MunicipioChoropleth = (props) => { muniMapProps = props; return <div className="munimap" />; };
  window.BrazilChoropleth = (props) => { choroProps = props; return <div className="choro" />; };
  window.BrazilTileMap = (props) => { tileMapProps = props; return <div className="tilemap" />; };
  window.Heatmap = (props) => { heatmapProps = props; return <div className="heatmap" />; };
  window.BarChart = (props) => { barChartCalls.push(props); return <div className="barchart" />; };
  // Every view places it unconditionally; it renders nothing without an error.
  window.LoadErrorNote = ({ error }) => (error ? <div className="load-err" role="alert">{String(error)}</div> : null);
}

let ViewGeography;

beforeEach(async () => {
  choroProps = tileMapProps = heatmapProps = muniMapProps = regionBarsProps = undefined;
  barChartCalls = [];
  productsByUfCalls = [];
  globalThis.React = React;
  window.React = React;
  await import('./ViewGeography.jsx'); // registers window.ViewGeography
  ViewGeography = window.ViewGeography;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete window.geoMesh;
  delete window.geoMeshState;
  delete window.municipioYearly;
  delete window.LoadErrorNote;
  delete window.geoExportMuniRead;
  delete window.openFilterMenu;
  delete window.patchFilter;
  delete window.UF_DATA;
  delete window.REGIONS;
});

// A real per-(UF, year) history for the heatmap. CONF-1: the view reads THIS field
// on `filtered` (applyFilters' own basket/state-aware grid), not
// dataStore.get(db).ufYearly — the always-all-products snapshot field that used to
// silently diverge from the map/ranking once a basket cube had loaded.
const UF_YEARLY = [
  { uf: 'PA', name: 'Pará', year: 2019, value: 60, q_mass: 24, q_vol: 6, q_count_stock: 10 },
  { uf: 'PA', name: 'Pará', year: 2020, value: 75, q_mass: 30, q_vol: 8, q_count_stock: 12 },
  { uf: 'SP', name: 'São Paulo', year: 2019, value: 20, q_mass: 8, q_vol: 3, q_count_stock: 5 },
  { uf: 'SP', name: 'São Paulo', year: 2020, value: 25, q_mass: 10, q_vol: 4, q_count_stock: 6 },
];

// A representative snapshot: two UFs, two regions, two top municípios, plus the real
// (UF × year) heatmap history. Carries value + mass + volume + count so the metric
// toggle has every dimension available.
// The granularity is no longer a control — it is derived from the selection (geoDrill).
// These say, in the test's own words, WHERE the view is: nothing selected is Brasil (the
// região level), a region puts you among its UFs, one UF puts you among its municípios.
const AT_REGIAO = {};
const AT_UF = { regions: ['N'] };
const atMunicipio = (uf = 'PA') => ({ states: [uf] });

function fullFixture(overrides = {}) {
  return {
    ufData: [
      { uf: 'PA', value: 75, q_mass: 30, q_vol: 8, q_count_stock: 12, real: true },
      { uf: 'SP', value: 25, q_mass: 10, q_vol: 4, q_count_stock: 6, real: true },
    ],
    regionData: [
      { id: 'N',  label: 'Norte',   value: 75, q_mass: 30, q_vol: 8, q_count_stock: 12 },
      { id: 'SE', label: 'Sudeste', value: 25, q_mass: 10, q_vol: 4, q_count_stock: 6 },
    ],
    topMunis: [
      { city: 'Belém', uf: 'PA', product: '', value: 40, q_mass: 16, q_vol: 5, q_count_stock: 7 },
      { city: 'Santos', uf: 'SP', product: '', value: 12, q_mass: 6, q_vol: 2, q_count_stock: 3 },
    ],
    yearStart: 2018,
    yearEnd: 2020,
    ufLatestYear: 2020,
    ufYearPartial: false,
    // Where an active basket's UF grid stands (v1.108.26): on its way, or failed for good.
    basketGridPending: false,
    basketGeoLoadError: null,
    ufYearlySeries: UF_YEARLY,
    muniYearlySeries: [],
    subUfActive: false,
    subUfLoaded: false,
    // Where a requested sub-UF narrowing stands (v1.108.1): on its way, or failed for good.
    subUfLoading: false,
    subUfLoadError: null,
    ...overrides,
  };
}

describe('ViewGeography — smoke + main branches', () => {
  it('opens at Brasil — the região level — with no filter configured', () => {
    // The default used to be UF, chosen by a segmented control that also offered a
    // Município option leading nowhere. Now the view opens at the top of the trail
    // and the researcher drills DOWN by clicking, so there is no unreachable state
    // to explain away.
    stubGlobals(fullFixture({
      ufData: [
        { uf: 'PA', region: 'N', value: 75, q_mass: 30, q_vol: 8, q_count_stock: 12, real: true },
        { uf: 'SP', region: 'SE', value: 25, q_mass: 10, q_vol: 4, q_count_stock: 6, real: true },
      ],
    }));
    const { container } = render(
      <ViewGeography
        families={['mass', 'volume']}
        summary={{}}
        database="ibge_pevs"
        conventions={{ currency: 'BRL', correction: 'IPCA', autoScale: true }}
      />
    );
    expect(container.textContent).toContain('Distribuição por região');
    // The trail is the new orientation device, and it starts at Brasil.
    expect(container.querySelector('.geo-trail').textContent).toBe('Brasil');
    // Region map over UF geometry: each UF painted with ITS region's total.
    expect(choroProps).toBeTruthy();
    expect(choroProps.data.map((u) => u.uf)).toEqual(['PA', 'SP']);
    // Heatmap built from filtered.ufYearlySeries (two states kept).
    expect(heatmapProps).toBeTruthy();
    expect(heatmapProps.rows.length).toBe(2);
    // Metric segment offers Valor + the two quantity dims present in this basket.
    expect(container.textContent).toContain('Valor');
    expect(container.textContent).toContain('Quantidade (massa)');
    expect(container.textContent).toContain('Quantidade (volume)');
  });

  // CONF-1: the heatmap used to read dataStore.get(db).ufYearly directly — ALWAYS
  // all-products — instead of the basket-aware grid the map/ranking already used
  // once their cube loaded. Proven here by making the two sources DISAGREE: if the
  // heatmap read the (now-empty) dataStore mock, it would render 0 rows.
  it('CONF-1: the heatmap reads filtered.ufYearlySeries, not dataStore.get(db).ufYearly', () => {
    stubGlobals(fullFixture({ ufYearlySeries: UF_YEARLY }));
    window.dataStore.get = () => ({ ufYearly: [] }); // a stale/decoy snapshot field
    render(<ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: true }} />);
    expect(heatmapProps.rows.length).toBe(2); // came from ufYearlySeries, not the decoy
  });

  // COMEX's guard in the region heat map (comexPeriod.guardedZeroTotal; data contract §3.9): a
  // region-year summed only from rows the single zero rule created, with a hidden code's cell in a
  // UF of that region, is absent and not 0. The guarded UF has no row that year, so in the map's
  // own year it is not among the UFs the map draws: the guard must not depend on them.
  it('the region heat map leaves the guarded region-year blank, in the map\'s year too', () => {
    const criada = (uf, year) => ({
      uf, year, value: 0, q_mass: 0, rows: 0, noRow: true, guardedOrigins: ['AM'],
      noOperation: ['value', 'q_mass'],
    });
    stubGlobals(fullFixture({
      // 2020, the map's year: nobody exported, and AM's hidden code operated (no row for AM).
      ufData: [{ ...criada('PA', 2020), real: true }, { ...criada('SP', 2020), real: true }],
      ufYearlySeries: [
        { uf: 'PA', year: 2019, value: 60, q_mass: 24 },
        { uf: 'SP', year: 2019, value: 20, q_mass: 8 },
        criada('PA', 2020),
        criada('SP', 2020),
      ],
    }));
    window.UF_DATA = [...window.UF_DATA, { uf: 'AM', name: 'Amazonas', region: 'N' }];
    window.isCanonicalUf = (uf) => ['PA', 'SP', 'MT', 'AM'].includes(uf);
    render(<ViewGeography families={['mass']} summary={AT_REGIAO} database="mdic_comex" conventions={{ autoScale: false }} />);
    const regiao = (id) => heatmapProps.rows.find((r) => r.id === id);
    const em2020 = (id) => regiao(id).values.find((p) => p.y === 2020).v;
    expect(em2020('N')).toBeNull(); // a hidden code operated in AM, a UF of the Norte
    expect(regiao('N').rankValue).toBeNull();
    expect(em2020('SE')).toBe(0); // nothing hidden in the Sudeste: a measured zero
    // A year with a real row sums as before (the view scales it to its display unit).
    expect(regiao('N').values.find((p) => p.y === 2019).v).toBeGreaterThan(0);
  });

  // The same guard, per measure: in a basket that mixes families, Pará's real row of the guarded year
  // carries timber (volume) and no carvão, its mass a 0 the rule wrote. The heat map's value sums
  // that row; its mass, measured by no row of a region where the hidden carvão code operated, is
  // blank and not 0.
  it('the region heat map guards each measure on its own: the mass blank, the value summed', () => {
    const pa = { uf: 'PA', year: 2020, value: 30, q_mass: 0, q_vol: 5, rows: 1,
      guardedOrigins: ['AM'], noOperation: ['q_mass'] };
    const sp = { uf: 'SP', year: 2020, value: 0, q_mass: 0, q_vol: 0, rows: 0, noRow: true,
      guardedOrigins: ['AM'], noOperation: ['value', 'q_mass', 'q_vol'] };
    stubGlobals(fullFixture({
      ufData: [{ ...pa, real: true }, { ...sp, real: true }],
      ufYearlySeries: [
        { uf: 'PA', year: 2019, value: 60, q_mass: 24, q_vol: 6 },
        { uf: 'SP', year: 2019, value: 20, q_mass: 8, q_vol: 2 },
        pa,
        sp,
      ],
    }));
    window.UF_DATA = [...window.UF_DATA, { uf: 'AM', name: 'Amazonas', region: 'N' }];
    window.isCanonicalUf = (uf) => ['PA', 'SP', 'MT', 'AM'].includes(uf);
    const { container } = render(<ViewGeography families={['mass', 'volume']} summary={AT_REGIAO} database="mdic_comex" conventions={{ autoScale: false }} />);
    const em2020 = (id) => heatmapProps.rows.find((r) => r.id === id).values.find((p) => p.y === 2020).v;
    const metrica = (nome) => fireEvent.click(
      [...container.querySelectorAll('.seg-opt')].find((b) => b.textContent.includes(nome)));
    expect(em2020('N')).toBeGreaterThan(0); // the value: Pará's real row
    metrica('massa');
    expect(em2020('N')).toBeNull(); // the mass: no row measured it where the hidden code operated
    expect(em2020('SE')).toBe(0); // nothing hidden in the Sudeste: a measured zero
    metrica('volume');
    expect(em2020('N')).toBeGreaterThan(0); // Pará's timber
  });

  // CONF-3: a non-state pseudo-origin (a trade banco's ND/EX/ZN…) must never inflate
  // the map's shared scale, the Top-N ranking, or the heatmap's UF keep-set — mirrors
  // the SAME isRealUf guard ViewOverview/ViewConcentration already apply.
  it('CONF-3: excludes a non-real pseudo-UF row from the map/ranking/heatmap', () => {
    const fx = fullFixture({
      ufData: [
        { uf: 'PA', value: 75, q_mass: 30, q_vol: 8, q_count_stock: 12, real: true },
        { uf: 'SP', value: 25, q_mass: 10, q_vol: 4, q_count_stock: 6, real: true },
        { uf: 'ND', value: 9999, q_mass: 0, q_vol: 0, q_count_stock: 0, real: false },
      ],
    });
    stubGlobals(fx);
    render(<ViewGeography families={['mass']} summary={AT_UF} database="mdic_comex" conventions={{ autoScale: true }} />);
    expect(choroProps.data.map((u) => u.uf)).toEqual(['PA', 'SP']); // ND dropped
    expect(choroProps.data.some((u) => u.uf === 'ND')).toBe(false);
  });

  it('switching the metric to massa rescales the maps by the mass multiplier', () => {
    stubGlobals(fullFixture());
    const { container } = render(
      <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: true }} />
    );
    const massBtn = [...container.querySelectorAll('.seg-opt')].find((b) => b.textContent.includes('massa'));
    expect(massBtn).toBeTruthy();
    fireEvent.click(massBtn);
    // q_mass × massMul (1e3): PA 30 → 30000.
    expect(choroProps.data.find((u) => u.uf === 'PA').q_mass).toBe(30000);
  });

  it('the "Blocos" toggle swaps the choropleth for the SVG tile map', () => {
    stubGlobals(fullFixture());
    const { container } = render(
      <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: true }} />
    );
    const blocos = [...container.querySelectorAll('.seg-opt')].find((b) => b.textContent === 'Blocos');
    fireEvent.click(blocos);
    expect(tileMapProps).toBeTruthy();
    expect(tileMapProps.data.length).toBe(2);
  });

  it('the "Região" granularity renders RegionBars once, WITHOUT the redundant ranking/soma cards (EST-2)', () => {
    stubGlobals(fullFixture());
    const { container } = render(
      <ViewGeography families={['mass']} summary={AT_REGIAO} database="ibge_pevs" conventions={{ autoScale: true }} />
    );
    // The região level opens as a MAP (the Barras toggle is one click away, covered
    // separately); what EST-2 is about is the DUPLICATION below it.
    expect(choroProps).toBeTruthy();
    // EST-2: scope=região used to ALSO render "Soma por região" below — the SAME
    // chart, same data, a second time on one screen. That card (and the UF-ranking
    // card, equally redundant with the top card in this scope) must be gone.
    expect(container.textContent).not.toContain('Soma por região');
    expect(container.textContent).not.toContain('10 maiores');
  });

  // EST-4: the point of the vendored municipal meshes — a sub-UF selection must finally
  // reach the MAP. Before, narrowing to a mesorregião left the UF choropleth shading the
  // whole state, so the recorte was invisible.
  it('the "Município" granularity draws the municipal choropleth when the rows resolve to ONE UF', () => {
    stubGlobals(fullFixture({
      topMunis: [
        { cityCode: '1500107', city: 'Abaetetuba', uf: 'PA', value: 40 },
        { cityCode: '1500131', city: 'Abel Figueiredo', uf: 'PA', value: 12 },
      ],
      subUfActive: true, subUfLoaded: true,
    }), { geoLevel: 'municipio' });
    render(
      <ViewGeography families={['mass']} summary={atMunicipio()} database="ibge_pevs" conventions={{ autoScale: true }} />
    );
    expect(muniMapProps).toBeTruthy();
    expect(muniMapProps.uf).toBe('PA');
    expect(muniMapProps.data.map((m) => m.cityCode)).toEqual(['1500107', '1500131']);
    // A sub-UF facet is narrowing → the un-shaded municípios are OUTSIDE the selection,
    // not municípios without production, and the map must say so.
    expect(muniMapProps.narrowed).toBe(true);
  });

  it('the "Município" granularity lists the top municípios when rows exist', () => {
    // Belém/PA + Santos/SP straddle two states, and the vendored geometry is one file
    // per UF — there is no single mesh to load, so the ranking (grain-correct at any
    // breadth) is what renders.
    stubGlobals(fullFixture(), { geoLevel: 'municipio' });
    const { container } = render(
      <ViewGeography families={['mass']} summary={{ munis: ['1500140', '3548500'] }}
                     database="ibge_pevs" conventions={{ autoScale: true }} />
    );
    expect(muniMapProps).toBeUndefined();
    expect(container.querySelector('.muni-list')).toBeTruthy();
    expect(container.textContent).toContain('Belém');
    expect(container.textContent).toContain('Santos');
  });

  it('the município granularity the município level is UNREACHABLE without a UF — the old dead end is gone', () => {
    // This used to assert a card that told the researcher to go configure a filter.
    // With the level derived from the selection, "município with nothing selected" is
    // not a state the view can be in, so the card has nothing to explain.
    stubGlobals(fullFixture({ topMunis: [], muniYearlySeries: [] }));
    const { container } = render(
      <ViewGeography families={['mass']} summary={AT_REGIAO} database="ibge_pevs" conventions={{ autoScale: true }} />,
    );
    expect(container.textContent).not.toContain('recortar a geografia');
    expect(container.textContent).toContain('Distribuição por região');
  });
});

describe('ViewGeography — gating and honest-note branches', () => {
  it('a UF-only banco stops AT the UF level — a state there is not a doorway', () => {
    // COMEX is origin-UF only. Selecting a state must not drill into municípios it has
    // no data for; the trail simply ends there.
    stubGlobals(fullFixture(), { geoLevel: 'uf' });
    const { container } = render(
      <ViewGeography families={['mass']} summary={atMunicipio()} database="mdic_comex" conventions={{ autoScale: true }} />,
    );
    expect(container.textContent).toContain('Distribuição por UF');
    expect(container.textContent).not.toContain('Distribuição por município');
  });

  // v1.108.26: an active basket owns the UF grid, EMPTY until its cube lands or after it failed
  // (applyFilters). Until then the cards drew the snapshot's all-products grid under a note —
  // measured on prod 2026-11-28, PAM's açaí × AP + RS drew RS at R$ 51 bi and AP at R$ 243 mi
  // for 5 to 15 s, before AP settled at R$ 92 mi.
  const CESTA_A_CAMINHO = { basketGridPending: true, ufData: [], regionData: [], ufYearlySeries: [] };
  const CESTA_FALHOU = { basketGeoLoadError: 'HTTP 503', ufData: [], regionData: [], ufYearlySeries: [] };

  it('the basket’s UF grid on its way: the maps wait, the metric stays, and nothing reads as data', () => {
    stubGlobals(fullFixture(CESTA_A_CAMINHO));
    const { container } = render(
      <ViewGeography families={['mass']} summary={AT_REGIAO} database="ibge_pevs" conventions={{ autoScale: true }} />
    );
    // No map of an empty grid (every UF "sem dado") and no bars saying no região produced.
    expect(choroProps).toBeUndefined();
    expect(regionBarsProps).toBeUndefined();
    expect(container.textContent).toContain('Carregando a distribuição por UF da cesta selecionada…');
    expect(container.textContent).toContain('Carregando o histórico da cesta selecionada…');
    expect(container.textContent).not.toMatch(
      /todos os produtos|Nenhuma macrorregião|ainda não est(á|ão) disponíve|Sem histórico anual/);
    // The selector does not read the empty grid as a source without quantities.
    expect(container.textContent).toContain('Quantidade (massa)');
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it('the basket’s UF grid FAILED: one alert, and each card by UF or região says it has no number', () => {
    stubGlobals(fullFixture(CESTA_FALHOU));
    const { container } = render(
      <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: true }} />
    );
    const alertas = container.querySelectorAll('[role="alert"]');
    expect(alertas).toHaveLength(1);
    expect(alertas[0].textContent).toContain('Não foi possível carregar a distribuição por UF da cesta selecionada.');
    expect(choroProps).toBeUndefined();
    expect(tileMapProps).toBeUndefined();
    expect(barChartCalls).toHaveLength(0);
    // The map, the UF ranking and the region sum, each in its numbers' place.
    expect(container.textContent.match(/Sem números: a distribuição por UF da cesta não foi carregada/g))
      .toHaveLength(3);
    expect(container.textContent).toContain('Sem histórico: a distribuição por UF da cesta não foi carregada');
    expect(container.textContent).not.toMatch(/[Cc]arregando|todos os produtos|Nenhuma UF/);
  });

  it('the tiles wait too, and the UF in the trail keeps its name with no row to read it from', () => {
    stubGlobals(fullFixture(CESTA_A_CAMINHO));
    const { container } = render(
      <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: true }} />
    );
    fireEvent.click([...container.querySelectorAll('button')].find((b) => b.textContent === 'Blocos'));
    expect(tileMapProps).toBeUndefined();
    expect(container.textContent).toContain('Carregando a distribuição por UF da cesta selecionada…');
    cleanup();
    stubGlobals(fullFixture(CESTA_A_CAMINHO));
    const c2 = render(
      <ViewGeography families={['mass']} summary={atMunicipio('PA')} database="ibge_pevs" conventions={{ autoScale: true }} />
    ).container;
    expect(c2.querySelector('.geo-trail').textContent).toContain('Pará');
  });

  it('the "Base de dados" read waits for the map year while the basket’s grid is on its way', () => {
    stubGlobals(fullFixture(CESTA_A_CAMINHO), {
      productsByUf: { products: [{ code: 'P1', name: 'Açaí', value: 40 }] },
    });
    const { container } = render(
      <ViewGeography families={['mass']} summary={{ states: ['PA'], basket: ['P1'] }} database="ibge_pevs"
                     conventions={{ autoScale: true }} />
    );
    // ufLatestYear is a stand-in meanwhile: a read now would ask a year the screen may not
    // show, and ask again when the grid lands.
    expect(productsByUfCalls).toHaveLength(0);
    // The card stays, and says why it has no bars, in the words of the cards above it.
    const card = [...container.querySelectorAll('.card')]
      .find((c) => c.textContent.includes('Produtos do estado (PA)'));
    expect(card).toBeTruthy();
    expect(card.textContent).toContain('Carregando a distribuição por UF da cesta selecionada…');
    expect(card.textContent).not.toMatch(/Açaí|ranking por|\d{4}/);
  });

  it('the "Base de dados" card waits for a sub-UF recorte too, and reads once it lands', () => {
    stubGlobals(fullFixture({ subUfLoading: true }), {
      productsByUf: { products: [{ code: 'P1', name: 'Açaí', value: 40 }] },
    });
    const { container } = render(
      <ViewGeography families={['mass']} summary={{ states: ['PA'] }} database="ibge_pevs"
                     conventions={{ autoScale: true }} />
    );
    expect(productsByUfCalls).toHaveLength(0);
    const card = [...container.querySelectorAll('.card')]
      .find((c) => c.textContent.includes('Produtos do estado (PA)'));
    expect(card.textContent).toContain('Carregando o recorte geográfico…');
    cleanup();
    // Control: the grid resolved, the card reads its year and shows the product.
    stubGlobals(fullFixture(), {
      productsByUf: { products: [{ code: 'P1', name: 'Açaí', value: 40 }] },
    });
    const c2 = render(
      <ViewGeography families={['mass']} summary={{ states: ['PA'] }} database="ibge_pevs"
                     conventions={{ autoScale: true }} />
    ).container;
    expect(productsByUfCalls).toHaveLength(1);
    const lido = [...c2.querySelectorAll('.card')]
      .find((c) => c.textContent.includes('Produtos do estado (PA)'));
    expect(lido.textContent).toContain('ranking por');
    expect(lido.textContent).not.toContain('Carregando');
  });

  it('shows the mass-unavailable note when the family is in the basket but per-UF has no mass', () => {
    // mass family present, but every per-UF q_mass is 0 → massAvail false → note shown,
    // and the metric segment falls back to Valor only.
    // The basket's whole grid carries no quantity either (v1.108.27): that grid, not the map
    // year's rows, is what tells a source without quantities by UF.
    const fx = fullFixture({
      ufData: [
        { uf: 'PA', value: 75, q_mass: 0, q_vol: 0, q_count_stock: 0, real: true },
        { uf: 'SP', value: 25, q_mass: 0, q_vol: 0, q_count_stock: 0, real: true },
      ],
      ufYearlySeries: [
        { uf: 'PA', name: 'Pará', year: 2019, value: 60, q_mass: 0, q_vol: 0, q_count_stock: 0 },
        { uf: 'PA', name: 'Pará', year: 2020, value: 75, q_mass: 0, q_vol: 0, q_count_stock: 0 },
        { uf: 'SP', name: 'São Paulo', year: 2020, value: 25, q_mass: 0, q_vol: 0, q_count_stock: 0 },
      ],
    });
    stubGlobals(fx);
    const { container } = render(
      <ViewGeography families={['mass', 'volume']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: true }} />
    );
    // Both mass + volume families present but all-zero per UF → the combined plural note.
    expect(container.textContent).toContain('ainda não estão disponíveis');
    // Only Valor remains in the metric segment.
    expect(container.textContent).not.toContain('Quantidade (massa)');
  });

  it('renders the ufYearPartial caption and "(parcial)" tag when the UF year lags the window', () => {
    stubGlobals(fullFixture({ ufYearPartial: true, ufLatestYear: 2019, yearEnd: 2020 }));
    const { container } = render(
      <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: true }} />
    );
    expect(container.textContent).toContain('(parcial)');
    expect(container.textContent).toContain('o último ano com dados por UF');
  });

  it('flags the map year as "(parcial)" from the calendar-incomplete latest year', () => {
    stubGlobals(fullFixture({ ufLatestYear: 2024 }), {
      meta: { latest: { yearComplete: false, completeYear: 2023 } },
    });
    const { container } = render(
      <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: true }} />
    );
    expect(container.textContent).toContain('2024 (parcial)');
  });

  it('EST-6: singles out "Estado produtor" (no "maiores") when only one UF ranks', () => {
    const fx = fullFixture({
      ufData: [{ uf: 'PA', value: 75, q_mass: 30, q_vol: 8, q_count_stock: 12, real: true }],
      regionData: [{ id: 'N', label: 'Norte', value: 75, q_mass: 30, q_vol: 8, q_count_stock: 12 }],
    });
    stubGlobals(fx);
    const { container } = render(
      <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: true }} />
    );
    expect(container.textContent).toContain('Estado produtor');
    expect(container.textContent).not.toContain('Maiores estados produtores');
  });
});

describe('ViewGeography — empty geo + products-by-UF base table', () => {
  it('renders an honest empty-state instead of a blank Heatmap when there is no history', () => {
    stubGlobals(fullFixture({ ufYearlySeries: [] }));
    const { container } = render(
      <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: true }} />
    );
    // Empty history → no window.Heatmap call at all (an honest caption instead of an
    // empty chart), but the rest of the view still mounts.
    expect(heatmapProps).toBeUndefined();
    expect(container.textContent).toContain('Sem histórico anual disponível');
    expect(container.querySelector('.choro')).toBeTruthy();
  });

  it('renders the per-state products card when summary.states is selected', () => {
    stubGlobals(fullFixture(), {
      productsByUf: {
        products: [
          { code: 'P1', name: 'Açaí', value: 40 },
          { code: 'P2', name: 'Castanha', value: 12 },
        ],
      },
    });
    const { container } = render(
      <ViewGeography
        families={['mass']}
        summary={{ states: ['PA'] }}
        database="ibge_pevs"
        conventions={{ autoScale: true }}
      />
    );
    expect(container.textContent).toContain('Produtos do estado');
    expect(container.textContent).toContain('PA');
    // The per-state products card adds a BarChart on top of the Top-10 + region bars.
    expect(barChartCalls.length).toBeGreaterThanOrEqual(1);
  });

  // CONF-2: this card used to sum the ENTIRE window regardless of what year the
  // map/ranking above were showing. It must now ask productsByUf for the SAME
  // single data-year (ufLatestYear) the rest of the view is scoped to.
  it('CONF-2: restricts "Produtos do estado" to the map\'s data-year (ufLatestYear), not the whole window', () => {
    stubGlobals(fullFixture({ ufLatestYear: 2019, yearStart: 2010, yearEnd: 2024 }), {
      productsByUf: { products: [{ code: 'P1', name: 'Açaí', value: 40 }] },
    });
    render(
      <ViewGeography
        families={['mass']}
        summary={{ states: ['PA'], startDate: '2010-01-01', endDate: '2024-12-01' }}
        database="ibge_pevs"
        conventions={{ autoScale: true }}
      />
    );
    expect(productsByUfCalls.length).toBe(1);
    const { summary } = productsByUfCalls[0];
    expect(summary.startDate).toBe('2019-01-01');
    expect(summary.endDate).toBe('2019-12-01');
  });

  it('omits the per-state products card when productsByUf returns nothing', () => {
    stubGlobals(fullFixture(), { productsByUf: { products: [] } });
    const { container } = render(
      <ViewGeography
        families={['mass']}
        summary={{ states: ['PA'] }}
        database="ibge_pevs"
        conventions={{ autoScale: true }}
      />
    );
    expect(container.textContent).not.toContain('Produtos do estado');
  });

  it('honors autoScale=false on the heatmap (rows passed through unscaled)', () => {
    stubGlobals(fullFixture());
    render(
      <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: false }} />
    );
    // autoScale off → heatScaled returns the raw rows + the bare unit label.
    expect(heatmapProps.rows.length).toBe(2);
  });
});

// ── "Ver raio-x": the bridge to Perfil do território ─────────────────────────
//
// Geografia shows how the activity spreads ACROSS territories; Perfil do território
// shows what happens INSIDE one. The shortcut makes that pair discoverable WITHOUT
// touching the map's click, which stays a cheap reversible filter toggle — navigation
// and filtering must not share a gesture.

describe('ViewGeography — the Perfil do território shortcut', () => {
  afterEach(() => { delete window.goToView; });

  it('names the território it would open, so the button is a promise not a leap', () => {
    stubGlobals(fullFixture({ ufYearlySeries: UF_YEARLY }));
    window.goToView = vi.fn();
    const { container } = render(
      <ViewGeography families={['mass']} summary={{ states: ['PA'] }}
                     database="ibge_pevs" conventions={{ autoScale: true }} />,
    );
    const btn = [...container.querySelectorAll('button')].find((b) => /raio-x/i.test(b.textContent));
    expect(btn.textContent).toContain('PA');
    btn.click();
    expect(window.goToView).toHaveBeenCalledWith('territory_profile');
  });

  it('abre o raio-x com TODOS os produtos, mantendo o lugar (v1.93.7)', () => {
    // The raio-x answers "what does this place have". Inheriting a 1-product basket, it said
    // that Pará produces 1 product.
    stubGlobals(fullFixture({ ufYearlySeries: UF_YEARLY }));
    window.goToView = vi.fn();
    window.patchFilter.mockClear();
    const { container } = render(
      <ViewGeography families={['mass']}
                     summary={{ states: ['PA'], basket: ['3403'], tabela: '289', niveis: ['A'] }}
                     database="ibge_pevs" conventions={{ autoScale: true }} />,
    );
    const btn = [...container.querySelectorAll('button')].find((b) => /raio-x/i.test(b.textContent));
    btn.click();
    expect(window.patchFilter).toHaveBeenCalledWith({ basket: null, tabela: null, niveis: null });
    const patch = window.patchFilter.mock.calls.at(-1)[0];
    expect(patch).not.toHaveProperty('states');  // the geography does not change
    expect(window.goToView).toHaveBeenCalledWith('territory_profile');
  });

  it('stays unnamed when nothing is narrowed — it must not claim a place it lacks', () => {
    stubGlobals(fullFixture({ ufYearlySeries: UF_YEARLY }));
    window.goToView = vi.fn();
    const { container } = render(
      <ViewGeography families={['mass']} summary={{}}
                     database="ibge_pevs" conventions={{ autoScale: true }} />,
    );
    const btn = [...container.querySelectorAll('button')].find((b) => /raio-x/i.test(b.textContent));
    // The profile will open on its own default; promising a specific place would lie.
    expect(btn.textContent.trim()).toBe('Ver raio-x');
  });

  it('renders nothing when there is no navigation bridge, instead of a dead button', () => {
    stubGlobals(fullFixture({ ufYearlySeries: UF_YEARLY }));
    delete window.goToView;
    const { container } = render(
      <ViewGeography families={['mass']} summary={{ states: ['PA'] }}
                     database="ibge_pevs" conventions={{ autoScale: true }} />,
    );
    expect([...container.querySelectorAll('button')].some((b) => /raio-x/i.test(b.textContent)))
      .toBe(false);
  });
});

// ── Região: a map, like the other two grains ─────────────────────────────────
//
// Região had bars where UF and município had maps, so the COARSEST grain was the only
// one you could not see on a map. A macrorregião is exactly a union of UFs, so the
// region choropleth paints every UF with ITS REGION's total over geometry already
// shipped — no região polygons to vendor, and one basis shared with the bars.

describe('ViewGeography — the região map', () => {
  // `region` on each UF row is what the real app's _decorateUf fills in; the shared
  // fixture omits it, so the region map (which joins UF → region) needs it stated.
  const regionFixture = () => fullFixture({
    ufYearlySeries: UF_YEARLY,
    ufData: [
      { uf: 'PA', region: 'N', value: 75, q_mass: 30, q_vol: 8, q_count_stock: 12, real: true },
      { uf: 'AM', region: 'N', value: 20, q_mass: 8, q_vol: 2, q_count_stock: 3, real: true },
      { uf: 'SP', region: 'SE', value: 25, q_mass: 10, q_vol: 4, q_count_stock: 6, real: true },
    ],
    regionData: [
      { id: 'N', label: 'Norte', value: 95, q_mass: 38, q_vol: 10, q_count_stock: 15, ufs: 2 },
      { id: 'SE', label: 'Sudeste', value: 25, q_mass: 10, q_vol: 4, q_count_stock: 6, ufs: 1 },
    ],
  });

  it('paints every UF with its REGION total, so the five regions read as blocks', () => {
    stubGlobals(regionFixture());
    render(
      <ViewGeography families={['mass']} summary={AT_REGIAO} database="ibge_pevs"
                     conventions={{ autoScale: true }} />,
    );
    // Every UF of a region carries the SAME value — that is what makes it a region map
    // rather than a UF map with region labels.
    const byUf = Object.fromEntries(choroProps.data.map((d) => [d.uf, d[choroProps.valueKey]]));
    // PA and AM are both Norte, so they must carry the SAME value — that is what makes
    // this a region map rather than a UF map wearing region labels.
    expect(byUf.PA).toBe(byUf.AM);
    expect(byUf.PA).not.toBe(byUf.SP);
  });

  it('offers Barras too — five blocks rank worse than five bars', () => {
    stubGlobals(regionFixture());
    const { container } = render(
      <ViewGeography families={['mass']} summary={AT_REGIAO} database="ibge_pevs"
                     conventions={{ autoScale: true }} />,
    );
    expect(container.querySelector('[aria-label="Visualização da região"]')).toBeTruthy();
    fireEvent.click([...container.querySelectorAll('button')].find((b) => b.textContent === 'Barras'));
    expect(container.querySelector('.region-bars, .regionbars')).toBeTruthy();
  });

  it('clicking a region narrows to ITS UFs, not just the cascade parent', () => {
    // `regions` alone is a cascade parent (it steers the filter MENU); `states` is what
    // reaches the data. Setting only the former would move the chip and nothing else.
    stubGlobals(regionFixture());     // stubGlobals installs its own patchFilter mock…
    const patch = vi.fn();
    window.patchFilter = patch;       // …so ours has to land AFTER it
    render(
      <ViewGeography families={['mass']} summary={AT_REGIAO} database="ibge_pevs"
                     conventions={{ autoScale: true }} />,
    );
    choroProps.onSelect('PA');
    const arg = patch.mock.calls.at(-1)[0];
    expect(arg.regions).toEqual(['N']);
    expect(arg.states).toContain('PA');
    // A region click must also drop any leftover sub-UF narrowing, same as a UF click.
    expect(arg.munis).toBeNull();
  });
});

// ── The trail's crumbs have to actually go somewhere ─────────────────────────

describe('ViewGeography — navigating back up the trail', () => {
  afterEach(() => { delete window.patchFilter; });

  const deep = { regions: ['N'], states: ['PA'] };
  const universe = [
    { uf: 'PA', region: 'N', value: 75, q_mass: 30, q_vol: 8, q_count_stock: 12, real: true },
    { uf: 'AM', region: 'N', value: 20, q_mass: 8, q_vol: 2, q_count_stock: 3, real: true },
    { uf: 'SP', region: 'SE', value: 25, q_mass: 10, q_vol: 4, q_count_stock: 6, real: true },
  ];

  it('the região crumb re-enters the region with ALL its UFs, not just the selected one', () => {
    // ufsOfRegion used to read the CURRENT (already-narrowed) UF rows, so from inside
    // Brasil › Norte › Pará the Norte "contained" exactly one state. Re-entering with
    // states:['PA'] is still município level: the trail did not move and the click read
    // as dead. The region's membership must come from the UF universe.
    const patch = vi.fn();
    stubGlobals(fullFixture({
      ufData: [{ uf: 'PA', region: 'N', value: 75, q_mass: 30, q_vol: 8, q_count_stock: 12, real: true }],
      ufDataFull: universe,
    }));
    window.patchFilter = patch;
    const { container } = render(
      <ViewGeography families={['mass']} summary={deep} database="ibge_pevs" conventions={{ autoScale: true }} />,
    );
    const norte = [...container.querySelectorAll('.geo-crumb')].find((b) => b.textContent === 'Norte');
    expect(norte).toBeTruthy();
    fireEvent.click(norte);
    const arg = patch.mock.calls.at(-1)[0];
    expect(arg.regions).toEqual(['N']);
    expect(arg.states.sort()).toEqual(['AM', 'PA']);   // the whole region, not the survivor
    expect(arg.munis).toBeNull();
  });

  it('the Brasil crumb clears every geography facet', () => {
    const patch = vi.fn();
    stubGlobals(fullFixture({ ufDataFull: universe }));
    window.patchFilter = patch;
    const { container } = render(
      <ViewGeography families={['mass']} summary={deep} database="ibge_pevs" conventions={{ autoScale: true }} />,
    );
    fireEvent.click([...container.querySelectorAll('.geo-crumb')].find((b) => b.textContent === 'Brasil'));
    const arg = patch.mock.calls.at(-1)[0];
    for (const k of ['regions', 'states', 'munis', 'mesos', 'micros', 'inters', 'imediatas']) {
      expect(`${k}:${arg[k]}`).toBe(`${k}:null`);
    }
  });

  it('the current level is not a link — it is where you already are', () => {
    stubGlobals(fullFixture({ ufDataFull: universe }));
    const { container } = render(
      <ViewGeography families={['mass']} summary={deep} database="ibge_pevs" conventions={{ autoScale: true }} />,
    );
    const crumbs = [...container.querySelectorAll('.geo-crumb')];
    expect(crumbs.at(-1).disabled).toBe(true);
    expect(crumbs.slice(0, -1).every((b) => !b.disabled)).toBe(true);
  });
});

describe('ViewGeography — the loading notice names what is being waited on', () => {
  it('announces the município while ITS history loads, not the state', () => {
    // Clicking a município sets a sub-UF facet, which is exactly what the old guard
    // (`!subUfActive`) excluded — so the one gesture the drill-down made most common
    // was the one that loaded in silence.
    stubGlobals(fullFixture({
      subUfActive: true, subUfLoaded: false, subUfLoading: true, muniYearlySeries: [], topMunis: [],
    }), { geoLevel: 'municipio' });
    window.geoMeshState = () => ({
      municipios: [{ cityCode: '1500107', cityName: 'Abaetetuba', uf: 'PA' }], loading: false, loadError: null,
    });
    const { container } = render(
      <ViewGeography families={['mass']} summary={{ states: ['PA'], munis: ['1500107'] }}
                     database="ibge_pevs" conventions={{ autoScale: true }} />,
    );
    expect(container.textContent).toContain('Abaetetuba');
    expect(container.textContent).toMatch(/Carregando/);
  });
});

// ---------------------------------------------------------------------------
// "Soma por região" names a REGION but sums only the UFs that survived the filter.
// With the Pará selected it wrote "Norte" over the PARÁ's number — while the UF
// ranking beside it called that same number "Pará". Two names, one number, and the
// researcher has no way to tell which is the subject. Same wrong-subject defect as
// v1.33.25 (a UF's name over a region's value), one grain up.
//
// It reached the screen as a ONE-BAR bar chart, which is also the wrong form: bar
// length only means something against other bars, so a lone bar always fills the
// plot and encodes nothing — the only real datum sits on the axis.
// ---------------------------------------------------------------------------
describe('ViewGeography — "Soma por região" must name what it actually summed', () => {
  const oneRegion = (over = {}) => fullFixture({
    regionData: [{ id: 'N', label: 'Norte', value: 75, q_mass: 30, q_vol: 8, q_count_stock: 12,
                   ufs: 1, ufsTotal: 7, partial: true, ufNames: ['Pará'], ...over }],
  });

  it('com uma região só, mostra o VALOR legível em vez de uma barra sozinha', () => {
    stubGlobals(oneRegion());
    const { container } = render(
      <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: false }} />
    );
    expect(container.textContent).toContain('Soma por região');
    // A single bar is not a chart — the card must not draw one.
    expect(container.querySelector('.regionbars')).toBeNull();
    // ...and the number must be readable without squinting at an axis. Currency reads
    // as a PREFIX — the magnitude comes from the value itself, not from the axis.
    expect(container.querySelector('.kpi-val').textContent).toBe('R$ 75 mi');
  });

  it('unidade física fica como SUFIXO ("30 mil t"), não como prefixo de moeda', () => {
    // A value-less banco (the livestock herd is the real case) drops the Valor
    // dimension entirely, so the card falls to a physical unit.
    stubGlobals(fullFixture({
      ufData: [{ uf: 'PA', value: 0, q_mass: 30, q_vol: 0, q_count_stock: 0, real: true }],
      regionData: [{ id: 'N', label: 'Norte', value: 0, q_mass: 30, q_vol: 0, q_count_stock: 0,
                     ufs: 1, ufsTotal: 7, partial: true, ufNames: ['Pará'] }],
      // The grid the selector reads (v1.108.27), value-less like the map year's rows.
      ufYearlySeries: [{ uf: 'PA', name: 'Pará', year: 2020, value: 0, q_mass: 30, q_vol: 0, q_count_stock: 0 }],
    }));
    const { container } = render(
      <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: false }} />
    );
    expect(container.querySelector('.kpi-val').textContent).toBe('30 mil t');
  });

  it('diz que a soma é PARCIAL e nomeia as UFs que entraram — nunca "Norte" puro', () => {
    stubGlobals(oneRegion());
    const { container } = render(
      <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: false }} />
    );
    const sub = container.querySelector('.kpi-sub').textContent;
    expect(sub).toContain('parcial');
    expect(sub).toContain('1 de 7 UFs');
    expect(sub).toContain('Pará');   // WHAT the number is, spelled out
  });

  it('quando a região está inteira, não inventa um aviso de parcialidade', () => {
    stubGlobals(oneRegion({ ufs: 7, ufsTotal: 7, partial: false,
                            ufNames: ['Pará', 'Amazonas', 'Acre', 'Rondônia'] }));
    const { container } = render(
      <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: false }} />
    );
    const sub = container.querySelector('.kpi-sub').textContent;
    expect(sub).not.toContain('parcial');
    expect(sub).toContain('soma de 7 UFs');
    // A long list is truncated, but the count above it stays exact.
    expect(sub).toContain('e mais 1');
  });

  it('com duas ou mais regiões as barras voltam — e só a parcial leva a marca', () => {
    stubGlobals(fullFixture({
      regionData: [
        { id: 'N',  label: 'Norte',   value: 75, q_mass: 30, q_vol: 8, q_count_stock: 12,
          ufs: 1, ufsTotal: 7, partial: true,  ufNames: ['Pará'] },
        { id: 'SE', label: 'Sudeste', value: 25, q_mass: 10, q_vol: 4, q_count_stock: 6,
          ufs: 4, ufsTotal: 4, partial: false, ufNames: ['São Paulo'] },
      ],
    }));
    const { container } = render(
      <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: false }} />
    );
    expect(container.querySelector('.regionbars')).toBeTruthy();
    const labels = regionBarsProps.data.map((r) => r.label);
    expect(labels).toEqual(['Norte (parcial)', 'Sudeste']);
  });

  // The invariant, swept: no region row may reach a chart or a stat under its bare
  // name while carrying only part of itself.
  it('INVARIANTE: nenhuma região parcial aparece com o nome pelado', () => {
    const partials = [
      { id: 'N',  label: 'Norte',   value: 75, q_mass: 30, q_vol: 8, q_count_stock: 12,
        ufs: 1, ufsTotal: 7, partial: true, ufNames: ['Pará'] },
      { id: 'SE', label: 'Sudeste', value: 25, q_mass: 10, q_vol: 4, q_count_stock: 6,
        ufs: 2, ufsTotal: 4, partial: true, ufNames: ['São Paulo', 'Minas Gerais'] },
    ];
    stubGlobals(fullFixture({ regionData: partials }));
    const { container } = render(
      <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: false }} />
    );
    regionBarsProps.data.forEach((r, i) => {
      expect(r.label).not.toBe(partials[i].label);      // never the bare region name
      expect(r.label).toContain('parcial');
    });
    expect(container).toBeTruthy();
  });
});

// ── "Comparar com outros": the bridge to Comparativo entre territórios ───────
//
// The map shows how the activity spreads across places; the comparison puts chosen places
// side by side. The button hands over what is selected here (territoryCompare.fromMapFocus)
// and, unlike the raio-x, keeps the product filters: the point is the same basket.
describe('ViewGeography — the Comparativo entre territórios shortcut', () => {
  beforeEach(async () => { await import('./territoryCompare.js'); });
  afterEach(() => { delete window.goToView; });

  const renderWith = (summary, extra = {}) => {
    stubGlobals(fullFixture({ ufYearlySeries: UF_YEARLY }));
    window.goToView = vi.fn();
    window.patchFilter.mockClear();
    const setTerritoryCompare = vi.fn();
    const { container } = render(
      <ViewGeography families={['mass']} summary={summary} database="ibge_pevs"
                     conventions={{ autoScale: true }} setTerritoryCompare={setTerritoryCompare} {...extra} />,
    );
    const btn = [...container.querySelectorAll('button')].find((b) => /^Comparar/.test(b.textContent.trim()));
    return { btn, setTerritoryCompare };
  };

  it('hands over the state in focus and opens the comparison, keeping the basket', () => {
    const { btn, setTerritoryCompare } = renderWith(
      { states: ['PA'], basket: ['3403'] },
      { territoryCompare: { items: [{ level: 'uf', code: 'SP' }], metric: 'mass', mode: 'index' } },
    );
    expect(btn.textContent.trim()).toBe('Comparar com outros');
    expect(btn.title).toContain('Pará');
    btn.click();
    // The places are replaced (the button names them); metric and scale chosen before stay.
    expect(setTerritoryCompare).toHaveBeenCalledWith({
      items: [{ level: 'uf', code: 'PA' }], metric: 'mass', mode: 'index',
    });
    expect(window.goToView).toHaveBeenCalledWith('territory_compare');
    expect(window.patchFilter).not.toHaveBeenCalled();   // the basket stays
  });

  it('a região entered on the map goes as the região, not as its states', () => {
    // This file's universe has 3 states, and Norte is Pará alone: entering Norte writes
    // regions ['N'] + states ['PA'], which is the região's own expansion.
    const { btn, setTerritoryCompare } = renderWith({ regions: ['N'], states: ['PA'] });
    btn.click();
    expect(setTerritoryCompare.mock.calls[0][0].items).toEqual([{ level: 'regiao', code: 'N' }]);
  });

  it('at Brasil, it offers every região the map is showing', () => {
    const { btn, setTerritoryCompare } = renderWith({});
    const regioes = window.REGIONS.map((r) => r.id);   // 3 in this file's universe, 5 in Brasil
    expect(btn.textContent.trim()).toBe(`Comparar as ${regioes.length} regiões`);
    btn.click();
    expect(setTerritoryCompare.mock.calls[0][0].items.map((t) => t.code)).toEqual(regioes);
  });

  it('several states picked in the filter are named by count', () => {
    const { btn } = renderWith({ states: ['PA', 'SP'] });
    expect(btn.textContent.trim()).toBe('Comparar os 2 estados');
  });

  it('renders nothing without the state setter, instead of a dead button', () => {
    stubGlobals(fullFixture({ ufYearlySeries: UF_YEARLY }));
    window.goToView = vi.fn();
    const { container } = render(
      <ViewGeography families={['mass']} summary={{ states: ['PA'] }}
                     database="ibge_pevs" conventions={{ autoScale: true }} />,
    );
    expect([...container.querySelectorAll('button')].some((b) => /^Comparar/.test(b.textContent.trim())))
      .toBe(false);
  });
});

// ── Counts (v1.108.0) ───────────────────────────────────────────────────────────────
// The 'contagem' family reduces heads, eggs and fruits to one base unit, and until v1.108.0
// ONE "Quantidade (cabeças)" metric summed all of it: Mato Grosso 2025 read 3,88 bi
// "cabeças", 80,4 mi heads of eight species plus 3,80 bi eggs (measured on prod).
describe('ViewGeography — a count map never adds different things', () => {
  // PPM count products as the API serves them; the groups come from the REAL rule.
  const BOVINO = { code: '2670', name: 'Bovino', family: 'count', measure_kind: 'stock', unit_native: 'Cabeças' };
  const SUINO = { code: '32794', name: 'Suíno - total', family: 'count', measure_kind: 'stock', unit_native: 'Cabeças' };
  const OVOS = { code: '2685', name: 'Ovos de galinha', family: 'count', measure_kind: 'flow', unit_native: 'Mil dúzias' };
  // No banco holds eggs and counted fruits together today; this one proves the refusal.
  const ABACAXI = { code: '40092', name: 'Abacaxi', family: 'count', unit_native: 'Mil frutos' };

  // Per-UF totals in mi un, Mato Grosso as measured. `value` 0 everywhere: a value-less
  // basket, so the map opens on a count. The eggs' total is the larger one on purpose.
  function countFixture(products, overrides = {}) {
    const codes = products.map((p) => p.code);
    return fullFixture({
      ufData: [
        { uf: 'MT', region: 'CO', value: 0, q_mass: 0, q_vol: 0, q_count_stock: 80.4, q_count_flow: 3803.2, real: true },
        { uf: 'SP', region: 'SE', value: 0, q_mass: 0, q_vol: 0, q_count_stock: 12, q_count_flow: 1500, real: true },
      ],
      regionData: [
        { id: 'CO', label: 'Centro-Oeste', value: 0, q_count_stock: 80.4, q_count_flow: 3803.2 },
        { id: 'SE', label: 'Sudeste', value: 0, q_count_stock: 12, q_count_flow: 1500 },
      ],
      topMunis: [],
      ufYearlySeries: [],
      products,
      selectedProducts: codes,
      countGroups: window.countGroups(products, codes),
      ...overrides,
    });
  }
  const AT_UF_CO = { regions: ['CO'] };
  const metricButtons = (container) =>
    [...container.querySelectorAll('[aria-label="Métrica"] button')].map((b) => b.textContent.trim());
  const clickMetric = (container, label) => fireEvent.click(
    [...container.querySelectorAll('[aria-label="Métrica"] button')].find((b) => b.textContent.trim() === label));

  it('maps the herd in cabeças, says heads do not compare across species, and points to Rebanho', () => {
    stubGlobals(countFixture([BOVINO, SUINO]));
    const { container } = render(
      <ViewGeography families={['count']} summary={AT_UF_CO} database="ibge_ppm" conventions={{ autoScale: true }} />
    );
    expect(metricButtons(container)).toEqual(['Efetivo (cabeças)']);
    expect(choroProps.valueKey).toBe('q_count_stock');
    expect(choroProps.label).toBe('cabeças');
    expect(choroProps.data.find((u) => u.uf === 'MT').q_count_stock).toBeCloseTo(80.4e6);
    expect(container.textContent).toContain('soma as cabeças de 2 espécies');
    expect(container.textContent).toContain('Rebanho');
    expect(container.textContent).not.toContain('Quantidade (cabeças)');
  });

  it('a count heading names its unit once: "Efetivo (cabeças)", never "(cabeças) · cabeças"', () => {
    stubGlobals(countFixture([BOVINO, SUINO]));
    const { container } = render(
      <ViewGeography families={['count']} summary={AT_UF_CO} database="ibge_ppm" conventions={{ autoScale: false }} />
    );
    const overlines = [...container.querySelectorAll('.sh-ov')].map((el) => el.textContent);
    expect(overlines.some((o) => o.includes('Efetivo (cabeças)'))).toBe(true);
    expect(overlines.filter((o) => (o.match(/cabeças/g) || []).length > 1)).toEqual([]);
  });

  it('the herd and the eggs are two metrics, and each names the other', () => {
    stubGlobals(countFixture([BOVINO, OVOS]));
    const { container } = render(
      <ViewGeography families={['count']} summary={AT_UF_CO} database="ibge_ppm" conventions={{ autoScale: true }} />
    );
    expect(metricButtons(container)).toEqual(['Efetivo (cabeças)', 'Quantidade (ovos)']);
    // Opens on the herd: its map holds the heads alone, never heads plus eggs.
    expect(choroProps.valueKey).toBe('q_count_stock');
    expect(choroProps.data.find((u) => u.uf === 'MT').q_count_stock).toBeCloseTo(80.4e6);
    expect(container.textContent).toContain('Fora desta leitura: Ovos de galinha');
    expect(container.textContent).toContain('Veja a métrica Quantidade (ovos)');

    clickMetric(container, 'Quantidade (ovos)');
    expect(choroProps.valueKey).toBe('q_count_flow');
    expect(choroProps.label).toBe('ovos');
    expect(choroProps.data.find((u) => u.uf === 'MT').q_count_flow).toBeCloseTo(3803.2e6);
    expect(container.textContent).toContain('Fora desta leitura: Bovino');
    expect(container.textContent).toContain('Veja a métrica Efetivo (cabeças)');
  });

  it('a count total whose products count different things gets no metric, and is named', () => {
    stubGlobals(countFixture([OVOS, ABACAXI]));
    const { container } = render(
      <ViewGeography families={['count']} summary={AT_UF_CO} database="ibge_ppm" conventions={{ autoScale: true }} />
    );
    expect(metricButtons(container).some((l) => /ovos|frutos/.test(l))).toBe(false);
    expect(choroProps.valueKey).not.toMatch(/^q_count/);
    expect(container.textContent).toContain('Contagens que não se somam');
    expect(container.textContent).toContain('Abacaxi (frutos)');
    expect(container.textContent).toContain('Ovos de galinha (ovos)');
  });

  // The "Base de dados" card ranks the products of the selected state. Per product the count
  // is ONE thing (`q_count`), but the card used to rank the eggs among the species under
  // "cabeças" (CHANGELOG v1.107.0, Notas).
  const MT_PRODUCTS = {
    products: [
      { code: '2685', name: 'Ovos de galinha', measure_kind: 'flow', value: 900, q_count: 3744.2 },
      { code: '2670', name: 'Bovino', measure_kind: 'stock', value: null, q_count: 31.6 },
      { code: '32794', name: 'Suíno - total', measure_kind: 'stock', value: null, q_count: 2.1 },
    ],
  };

  it('"Base de dados" on the herd ranks only the species, and names the eggs', () => {
    stubGlobals(countFixture([BOVINO, SUINO, OVOS]), { productsByUf: MT_PRODUCTS });
    const { container } = render(
      <ViewGeography families={['count']} summary={{ states: ['MT'] }} database="ibge_ppm" conventions={{ autoScale: true }} />
    );
    const card = barChartCalls[barChartCalls.length - 1];
    expect(card.valueKey).toBe('q_count_stock');
    expect(card.data.map((r) => r.name)).toEqual(['Bovino', 'Suíno - total']);
    expect(card.data[0].q_count_stock).toBeCloseTo(31.6e6); // the product's own count
    expect(container.textContent).toContain('ranking por efetivo (cabeças)');
    expect(container.textContent).toContain('Fora desta leitura: Ovos de galinha');
  });

  it('"Base de dados" by value ranks the eggs and names the herd, pointing to its own metric', () => {
    stubGlobals(countFixture([BOVINO, SUINO, OVOS], {
      ufData: [
        { uf: 'MT', region: 'CO', value: 900, q_mass: 0, q_vol: 0, q_count_stock: 80.4, q_count_flow: 3803.2, real: true },
      ],
    }), { productsByUf: MT_PRODUCTS });
    const { container } = render(
      <ViewGeography families={['count']} summary={{ states: ['MT'] }} database="ibge_ppm" conventions={{ autoScale: true }} />
    );
    const card = barChartCalls[barChartCalls.length - 1];
    expect(card.valueKey).toBe('value');
    expect(card.data.map((r) => r.name)).toEqual(['Ovos de galinha']);
    expect(container.textContent).toContain('Efetivo dos rebanhos: Bovino, Suíno - total');
    expect(container.textContent).toContain('Veja a métrica Efetivo (cabeças) ou a perspectiva Rebanho');
  });
});

// ── Loading, failed or empty: three different answers (v1.108.1) ────────────────────
// Until v1.108.1 the município cube and the IBGE mesh came back null both in flight and
// after a failure: a failed read left the cards on "Carregando municípios…" for good, and a
// mesh still on its way showed the prompt to narrow the geography to someone who had.
describe('ViewGeography — the município read loading, failed or empty', () => {
  const MESH_PA = [
    { cityCode: '1500107', cityName: 'Abaetetuba', uf: 'PA' },
    { cityCode: '1500131', cityName: 'Abel Figueiredo', uf: 'PA' },
  ];
  const meshOk = () => ({ municipios: MESH_PA, loading: false, loadError: null });
  const cube = (state) => vi.fn(() => ({ rows: null, priceBase: null, loading: false, loadError: null, ...state }));
  // A single state with no sub-UF facet: the view's OWN município read (the fallback).
  const openPA = (filtered = {}) => {
    stubGlobals(fullFixture({ topMunis: [], ...filtered }), { geoLevel: 'municipio' });
    return (setup) => {
      setup();
      return render(
        <ViewGeography families={['mass']} summary={atMunicipio()} database="ibge_pevs" conventions={{ autoScale: true }} />,
      ).container;
    };
  };

  it('its municípios on their way: both cards say "carregando", nothing says "sem dados"', () => {
    const c = openPA()(() => { window.geoMeshState = meshOk; window.municipioYearly = cube({ loading: true }); });
    expect(c.textContent).toContain('Carregando municípios de PA…');
    expect(c.textContent).toContain('Carregando o histórico de PA…');
    expect(c.querySelector('.load-err')).toBeNull();
    expect(c.textContent).not.toMatch(/Sem dados por município|Sem histórico/);
  });

  it('a failed read: the card alerts once, the heatmap points to it, nothing says "carregando"', () => {
    const c = openPA()(() => { window.geoMeshState = meshOk; window.municipioYearly = cube({ loadError: 'HTTP 503' }); });
    expect(c.querySelectorAll('.load-err')).toHaveLength(1);
    expect(c.textContent).toContain('Sem histórico por município: a leitura falhou (veja o aviso acima).');
    expect(c.textContent).not.toMatch(/Carregando|Sem dados por município/);
  });

  it('a read that answered empty is the only one that says "sem dados"', () => {
    const c = openPA()(() => { window.geoMeshState = meshOk; window.municipioYearly = cube({ rows: [] }); });
    expect(c.textContent).toContain('Sem dados por município em 2020: nenhum município de PA tem');
    expect(c.textContent).toContain('Sem histórico anual por município na seleção atual.');
    expect(c.textContent).not.toMatch(/Carregando|falhou/);
    expect(c.querySelector('.load-err')).toBeNull();
  });

  it('a failed IBGE mesh: the cities cannot be named, so nothing is asked and the card says it failed', () => {
    const muni = cube({ rows: [] });
    const c = openPA()(() => {
      window.geoMeshState = () => ({ municipios: null, loading: false, loadError: 'HTTP 503' });
      window.municipioYearly = muni;
    });
    expect(c.querySelectorAll('.load-err')).toHaveLength(1);
    expect(muni).not.toHaveBeenCalled();
    expect(c.textContent).not.toMatch(/Carregando|recortar a geografia/);
  });

  it('an IBGE mesh on its way: "carregando", not the prompt to narrow the geography', () => {
    const c = openPA()(() => {
      window.geoMeshState = () => ({ municipios: null, loading: true, loadError: null });
      window.municipioYearly = cube({ rows: [] });
    });
    expect(c.textContent).toContain('Carregando municípios de PA…');
    expect(c.textContent).not.toContain('recortar a geografia');
  });

  it('a failed sub-UF narrowing (the shared cube) is named at município level too', () => {
    stubGlobals(fullFixture({
      topMunis: [], subUfActive: true, subUfLoaded: false, subUfLoading: false, subUfLoadError: 'HTTP 503',
    }), { geoLevel: 'municipio' });
    window.geoMeshState = meshOk;
    const { container } = render(
      <ViewGeography families={['mass']} summary={{ states: ['PA'], mesos: ['1502'] }}
                     database="ibge_pevs" conventions={{ autoScale: true }} />,
    );
    expect(container.querySelectorAll('.load-err')).toHaveLength(1);
    expect(container.textContent).not.toMatch(/Carregando|Sem dados por município/);
  });

  it('above município level, a failed narrowing alerts above the map and the heatmap says why it is empty', () => {
    stubGlobals(fullFixture({
      ufData: [], ufYearlySeries: [], topMunis: [], subUfLoadError: 'HTTP 503',
    }), { geoLevel: 'municipio' });
    const { container } = render(
      <ViewGeography families={['mass']} summary={{}} database="ibge_pevs" conventions={{ autoScale: true }} />,
    );
    expect(container.querySelector('.load-err')).not.toBeNull();
    expect(container.textContent).toContain('Sem histórico: a leitura do recorte falhou (veja o aviso acima).');
    expect(container.textContent).not.toContain('Sem histórico anual disponível para o recorte atual.');
  });

  // The two cards under the map draw the narrowed grid, which is EMPTY while the narrowing is
  // unresolved: they read "0 macrorregiões" over empty bars. And above município level the
  // heatmap said "Sem histórico anual disponível" while the narrowing was still on its way.
  const cardOf = (c, overline) => [...c.querySelectorAll('.card')]
    .find((k) => (k.querySelector('.sh-ov') || {}).textContent?.startsWith(overline));
  it.each([
    ['failed', { subUfLoadError: 'HTTP 503' }, 'Sem números: a leitura do recorte falhou (veja o aviso acima).'],
    ['on its way', { subUfLoading: true }, 'Carregando o recorte geográfico…'],
  ])('a sub-UF narrowing %s: the cards under the map say so, not "0 macrorregiões"', (_, state, note) => {
    stubGlobals(fullFixture({ ufData: [], regionData: [], ufYearlySeries: [], topMunis: [], ...state }));
    const { container } = render(
      <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: true }} />,
    );
    const ranking = cardOf(container, '10 maiores');
    const regions = [...container.querySelectorAll('.card')]
      .find((k) => k.querySelector('.sh-title')?.textContent === 'Soma por região');
    for (const card of [ranking, regions]) {
      expect(card.textContent).toContain(note);
      expect(card.querySelector('.barchart, .regionbars')).toBeNull();
    }
    expect(regions.querySelector('.sh-action').textContent).toBe('');
  });

  it('above município level, a narrowing on its way: the heatmap says "carregando", not "sem histórico"', () => {
    stubGlobals(fullFixture({ ufData: [], ufYearlySeries: [], topMunis: [], subUfLoading: true }));
    const { container } = render(
      <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: true }} />,
    );
    expect(container.textContent).toContain('Carregando o histórico do recorte…');
    expect(container.textContent).not.toContain('Sem histórico anual disponível para o recorte atual.');
  });

  it('counter-proof: resolved, the cards draw their charts and count the regions', () => {
    stubGlobals(fullFixture({}));
    const { container } = render(
      <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: true }} />,
    );
    expect(container.textContent).not.toMatch(/Sem números|Carregando o recorte geográfico/);
    expect(cardOf(container, '10 maiores').querySelector('.barchart')).not.toBeNull();
  });

  // The view's own município read ranked at the cube's latest year, the STATE's, under the map
  // year, the latest of the whole UF grid (v1.108.26). A produto the state stopped reporting
  // before the others: the card measured the state's last year under the label of another, and
  // the município CSV wrote that other year in `ano` beside the older rows.
  const linhasPA = (ano, [abaetetuba, abel]) => [
    { year: ano, cityCode: '1500107', uf: 'PA', value: abaetetuba, q_mass: 1, q_vol: 0, q_count_stock: 0, q_count_flow: 0 },
    { year: ano, cityCode: '1500131', uf: 'PA', value: abel, q_mass: 1, q_vol: 0, q_count_stock: 0, q_count_flow: 0 },
  ];
  it('a state whose municípios stop before the map year: nothing from an older year under its label', () => {
    const c = openPA()(() => {
      window.geoMeshState = meshOk;
      window.municipioYearly = cube({ rows: linhasPA(2019, [40, 10]) });
    });
    expect(c.textContent).toContain('Sem dados por município em 2020: nenhum município de PA tem '
      + 'registro de valor nesse ano.');
    expect(c.querySelector('.munimap')).toBeNull();
    expect(window.geoExportMunis).toEqual([]);
  });

  it('control: with the map year in the cube, the card draws that year’s municípios', () => {
    // Abel Figueiredo leads in 2020 and Abaetetuba in 2019: the order says which year is drawn.
    openPA()(() => {
      window.geoMeshState = meshOk;
      window.municipioYearly = cube({ rows: [...linhasPA(2019, [40, 10]), ...linhasPA(2020, [10, 40])] });
    });
    expect(muniMapProps.data.map((m) => m.city)).toEqual(['Abel Figueiredo', 'Abaetetuba']);
    expect(window.geoExportMunis.map((m) => m.city)).toEqual(['Abel Figueiredo', 'Abaetetuba']);
  });

  it('hands the map the name of every município of the mesh, with a row or not (v1.108.101)', () => {
    // The rows name only the municípios that have one. With nothing else to name a polygon
    // from, the balloon of a município with no production showed its bare 7-digit code.
    const mesh = [...MESH_PA, { cityCode: '1500206', cityName: 'Acará', uf: 'PA' }];
    openPA()(() => {
      window.geoMeshState = () => ({ municipios: mesh, loading: false, loadError: null });
      window.municipioYearly = cube({ rows: linhasPA(2020, [10, 40]) });
    });
    expect(muniMapProps.data.map((m) => m.cityCode)).not.toContain('1500206');
    expect(muniMapProps.names).toEqual({
      '1500107': 'Abaetetuba', '1500131': 'Abel Figueiredo', '1500206': 'Acará',
    });
  });

  it('hands the município read state to the CSV export, so an empty list is not read as "nada"', () => {
    openPA()(() => { window.geoMeshState = meshOk; window.municipioYearly = cube({ loadError: 'HTTP 503' }); });
    expect(window.geoExportMuniRead).toEqual({ loading: false, loadError: 'HTTP 503' });
    cleanup();
    openPA()(() => { window.geoMeshState = meshOk; window.municipioYearly = cube({ loading: true }); });
    expect(window.geoExportMuniRead).toEqual({ loading: true, loadError: null });
  });
});

// ── The rankings show only who produced, and name the rest (v1.108.25) ─────────────────
// PAM, açaí, AP + RS: "Maiores estados produtores · 2025" drew RS at R$ 0 beside AP's
// R$ 92 mi. The absent value became 0 on the way in (`u[valueKey] * mul`), so neither the
// ranking nor anything after it could tell "no value in this convention" from a measured
// zero, and both were bars of nothing. The same held one grain up (the região sum) and one
// down (the município list). Drawings keep every place; rankings keep the producers.
describe('ViewGeography — os rankings mostram só quem produziu (v1.108.25)', () => {
  const uf = (code, region, value) => ({
    uf: code, region, value, q_mass: value ? 30 : 0, q_vol: 0, q_count_stock: 0, real: true,
  });
  const lastBars = () => barChartCalls[barChartCalls.length - 1].data.map((d) => d.uf || d.name);
  const clickButton = (container, text) => fireEvent.click(
    [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === text));

  it('o ranking por UF não desenha UF sem valor nem UF em zero, e nomeia cada uma com o motivo', () => {
    stubGlobals(fullFixture({ ufData: [uf('PA', 'N', 92), uf('RS', 'S', null), uf('SC', 'S', 0)] }));
    const { container } = render(
      <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: false }} />
    );
    expect(lastBars()).toEqual(['PA']);
    const txt = container.textContent;
    expect(txt).toContain('Estado produtor · 2020');
    expect(txt).toContain('Sem valor nesta convenção: RS. Não tem valor nesta convenção em 2020, '
      + 'por isso não entra no ranking.');
    expect(txt).toContain('Valor zero em 2020: SC. A fonte a registra com valor zero, por isso não '
      + 'entra no ranking.');
    // The map is a drawing: it keeps all three, and the absent UF stays absent there.
    expect(choroProps.data.map((u) => u.uf)).toEqual(['PA', 'RS', 'SC']);
    expect(choroProps.data.find((u) => u.uf === 'RS').value).toBeNull();
    expect(choroProps.data.find((u) => u.uf === 'SC').value).toBe(0);
  });

  it('sem UF acima de zero, o cartão diz isso em vez de desenhar barras vazias, e concorda no plural', () => {
    stubGlobals(fullFixture({ ufData: [uf('RS', 'S', null), uf('SC', 'S', 0), uf('PR', 'S', 0)] }));
    const { container } = render(
      <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: false }} />
    );
    expect(barChartCalls).toHaveLength(0);
    const txt = container.textContent;
    expect(txt).toContain('Nenhuma UF do recorte tem valor acima de zero em 2020.');
    expect(txt).toContain('Valor zero em 2020: PR, SC. A fonte as registra com valor zero, por isso '
      + 'não entram no ranking.');
    expect(txt).toContain('Sem valor nesta convenção: RS.');
  });

  it('o mapa de calor deixa em branco o ano sem valor, em vez de pintá-lo como o menor valor', () => {
    stubGlobals(fullFixture({
      ufYearlySeries: [
        { uf: 'PA', year: 2019, value: null, q_mass: 24 },
        { uf: 'PA', year: 2020, value: 75, q_mass: 30 },
        { uf: 'SP', year: 2019, value: 0, q_mass: 8 },
        { uf: 'SP', year: 2020, value: 25, q_mass: 10 },
      ],
    }));
    render(
      <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: false }} />
    );
    const byUf = Object.fromEntries(heatmapProps.rows.map((r) => [r.id, r.values]));
    expect(byUf.PA.find((d) => d.y === 2019).v).toBeNull();
    // A measured zero stays a zero.
    expect(byUf.SP.find((d) => d.y === 2019).v).toBe(0);
  });

  describe('a soma por região', () => {
    const reg = (id, label, value) => ({
      id, label, value, q_mass: 0, q_vol: 0, q_count_stock: 0,
      ufs: 1, ufsTotal: 1, partial: false, ufNames: [label],
    });

    it('uma região sem valor ou em zero não é barra: com uma só desenhada, o cartão dá o número', () => {
      stubGlobals(fullFixture({
        regionData: [reg('N', 'Norte', 92), reg('S', 'Sul', null), reg('SE', 'Sudeste', 0)],
      }));
      const { container } = render(
        <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: false }} />
      );
      expect(container.querySelector('.regionbars')).toBeNull();
      expect(container.querySelector('.kpi-ov').textContent).toBe('Norte');
      expect(container.querySelector('.kpi-val').textContent).toBe('R$ 92 mi');
      const txt = container.textContent;
      expect(txt).toContain('1 macrorregião');
      expect(txt).toContain('Sem valor nesta convenção: Sul. Não tem valor nesta convenção em 2020, '
        + 'por isso não entra no ranking.');
      expect(txt).toContain('Valor zero em 2020: Sudeste. A soma das UFs dela no recorte é zero, por '
        + 'isso não entra no ranking.');
    });

    it('com duas regiões acima de zero as barras voltam, sem a de zero', () => {
      stubGlobals(fullFixture({
        regionData: [reg('N', 'Norte', 92), reg('SE', 'Sudeste', 25), reg('S', 'Sul', 0)],
      }));
      const { container } = render(
        <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: false }} />
      );
      expect(regionBarsProps.data.map((r) => r.label)).toEqual(['Norte', 'Sudeste']);
      expect(container.textContent).toContain('2 macrorregiões');
      expect(container.textContent).toContain('Valor zero em 2020: Sul.');
    });

    it('sem região acima de zero, o cartão diz isso', () => {
      stubGlobals(fullFixture({ regionData: [reg('S', 'Sul', 0), reg('SE', 'Sudeste', 0)] }));
      const { container } = render(
        <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: false }} />
      );
      expect(container.querySelector('.regionbars')).toBeNull();
      expect(container.querySelector('.kpi-val')).toBeNull();
      const txt = container.textContent;
      expect(txt).toContain('Nenhuma macrorregião do recorte tem valor acima de zero em 2020.');
      expect(txt).toContain('Valor zero em 2020: Sudeste, Sul. Em cada uma, a soma das UFs do recorte '
        + 'é zero, por isso não entram no ranking.');
      expect(txt).not.toContain('macrorregiões ·');
    });

    it('no nível de região, as Barras deixam a região sem valor de fora e o mapa a mantém sem valor', () => {
      stubGlobals(fullFixture({
        ufData: [uf('PA', 'N', 92), uf('RS', 'S', null), uf('SP', 'SE', 0)],
        regionData: [reg('N', 'Norte', 92), reg('S', 'Sul', null), reg('SE', 'Sudeste', 0)],
      }));
      const { container } = render(
        <ViewGeography families={['mass']} summary={AT_REGIAO} database="ibge_pevs" conventions={{ autoScale: false }} />
      );
      // The map paints each UF with its region's value: Sul has none, and says so.
      expect(choroProps.data.find((u) => u.uf === 'RS').value).toBeNull();
      expect(choroProps.data.find((u) => u.uf === 'SP').value).toBe(0);
      clickButton(container, 'Barras');
      expect(regionBarsProps.data.map((r) => r.label)).toEqual(['Norte']);
      expect(container.textContent).toContain('Sem valor nesta convenção: Sul.');
      expect(container.textContent).toContain('Valor zero em 2020: Sudeste.');
    });
  });

  describe('a lista de municípios', () => {
    const muni = (cityCode, city, value, qMass) => ({
      cityCode, city, uf: 'PA', product: '', value, q_mass: qMass, q_vol: 0, q_count_stock: 0,
    });
    const munis = [
      muni('1501402', 'Belém', 40, 5),
      muni('1500800', 'Ananindeua', 10, 16),
      muni('1501808', 'Breves', null, 0),
      muni('1505809', 'Portel', 0, 0),
    ];
    const listed = (container) =>
      [...container.querySelectorAll('.muni-row .muni-name')].map((n) => n.textContent);

    it('lista só quem produziu e nomeia o resto; o mapa mantém todos, e a ausência sem valor', () => {
      stubGlobals(fullFixture({ topMunis: munis, subUfActive: true, subUfLoaded: true }));
      const { container } = render(
        <ViewGeography families={['mass']} summary={atMunicipio()} database="ibge_pevs" conventions={{ autoScale: false }} />
      );
      expect(muniMapProps.data.map((m) => m.city)).toEqual(['Belém', 'Ananindeua', 'Breves', 'Portel']);
      expect(muniMapProps.data.find((m) => m.city === 'Breves').value).toBeNull();
      clickButton(container, 'Ranking');
      expect(listed(container)).toEqual(['Belém', 'Ananindeua']);
      const txt = container.textContent;
      expect(txt).toContain('Valor zero em 2020: Portel. A fonte o registra com valor zero, por isso '
        + 'não entra no ranking.');
      expect(txt).toContain('Sem valor nesta convenção: Breves. Não tem valor nesta convenção em 2020, '
        + 'por isso não entra no ranking.');
    });

    it('a ordem segue a métrica da tela, não o valor', () => {
      stubGlobals(fullFixture({ topMunis: munis, subUfActive: true, subUfLoaded: true }));
      const { container } = render(
        <ViewGeography families={['mass']} summary={atMunicipio()} database="ibge_pevs" conventions={{ autoScale: false }} />
      );
      clickButton(container, 'Ranking');
      fireEvent.click([...container.querySelectorAll('[aria-label="Métrica"] button')]
        .find((b) => b.textContent.trim() === 'Quantidade (massa)'));
      // Ananindeua has 16 mil t against Belém's 5 mil t, though Belém has the larger value.
      expect(listed(container)).toEqual(['Ananindeua', 'Belém']);
    });

    it('sem município acima de zero, a lista diz isso', () => {
      stubGlobals(fullFixture({ topMunis: munis.slice(2), subUfActive: true, subUfLoaded: true }));
      const { container } = render(
        <ViewGeography families={['mass']} summary={atMunicipio()} database="ibge_pevs" conventions={{ autoScale: false }} />
      );
      clickButton(container, 'Ranking');
      expect(container.querySelector('.muni-list')).toBeNull();
      expect(container.textContent).toContain('Nenhum município de PA tem valor acima de zero em 2020.');
      expect(container.textContent).toContain('Valor zero em 2020: Portel.');
    });

    // Past the 100th the list just ended (v1.108.26): MG has 853 municípios, and one missing
    // from the list read as one that did not produce. The cut is said, and so is where the rest is.
    const muitos = (n, uf = () => 'PA') => Array.from({ length: n }, (_, i) => ({
      ...muni(String(1500000 + i), `Cidade ${i + 1}`, n - i, 1), uf: uf(i),
    }));
    const corte = (container) => [...container.querySelectorAll('.caption')]
      .map((p) => p.textContent).find((t) => t.includes('maiores dos'));

    it('com mais de 100 municípios, a lista diz que mostra os 100 maiores e onde estão os outros', () => {
      stubGlobals(fullFixture({ topMunis: muitos(101), subUfActive: true, subUfLoaded: true }));
      const { container } = render(
        <ViewGeography families={['mass']} summary={atMunicipio()} database="ibge_pevs" conventions={{ autoScale: false }} />
      );
      clickButton(container, 'Ranking');
      expect(listed(container)).toHaveLength(100);
      expect(corte(container)).toBe('Os 100 maiores dos 101 municípios com valor acima de zero em 2020. '
        + 'O mapa e o arquivo do botão Exportar CSV trazem todos.');
      // The map, a drawing, and the exported rows keep the 101st.
      expect(muniMapProps.data).toHaveLength(101);
      expect(window.geoExportMunis).toHaveLength(101);
    });

    it('sem mapa (municípios de duas UFs), o corte aponta só para o arquivo', () => {
      stubGlobals(fullFixture({
        topMunis: muitos(101, (i) => (i === 100 ? 'SP' : 'PA')), subUfActive: true, subUfLoaded: true,
      }));
      const { container } = render(
        <ViewGeography families={['mass']} summary={{ munis: ['1500000', '1500100'] }} database="ibge_pevs"
                       conventions={{ autoScale: false }} />
      );
      expect(container.querySelector('.munimap')).toBeNull();
      expect(corte(container)).toBe('Os 100 maiores dos 101 municípios com valor acima de zero em 2020. '
        + 'O arquivo do botão Exportar CSV traz todos.');
    });

    it('controle: com 100 municípios ou menos, não há corte a dizer', () => {
      stubGlobals(fullFixture({ topMunis: muitos(100), subUfActive: true, subUfLoaded: true }));
      const { container } = render(
        <ViewGeography families={['mass']} summary={atMunicipio()} database="ibge_pevs" conventions={{ autoScale: false }} />
      );
      clickButton(container, 'Ranking');
      expect(listed(container)).toHaveLength(100);
      expect(corte(container)).toBeUndefined();
    });
  });

  // PAM, açaí × RS at município level: every município of the UF at zero, and the heatmap drew
  // "12 maiores" anyway — the first 12 IBGE codes of the UF, over a colour scale of −0,4 to
  // 0,4. A place with nothing above zero in the window is not one of the "maiores".
  describe('o mapa de calor', () => {
    const heatTitle = (container) =>
      [...container.querySelectorAll('.sh-title')].map((n) => n.textContent)
        .find((t) => t.startsWith('Mapa de calor'));
    // n UFs, codes U01…Unn, each with the given value in the map year (2020) and in 2019.
    const ufs = (pares) => ({
      ufData: pares.map(([code, v2020]) => ({
        uf: code, region: 'N', value: v2020, q_mass: 0, q_vol: 0, q_count_stock: 0, real: true,
      })),
      ufYearlySeries: pares.flatMap(([code, v2020, v2019 = v2020]) => [
        { uf: code, year: 2019, value: v2019, q_mass: 0 },
        { uf: code, year: 2020, value: v2020, q_mass: 0 },
      ]),
    });
    const code = (i) => `U${String(i).padStart(2, '0')}`;
    const renderAt = (fixture, summary = AT_UF) => render(
      <ViewGeography families={['mass']} summary={summary} database="ibge_pevs" conventions={{ autoScale: false }} />,
    ).container;

    it('com a seleção acima do limite, os "maiores" são só os que têm valor acima de zero', () => {
      // 14 UFs, 3 above zero: the other 11 used to fill the 12 rows, in code order.
      const pares = Array.from({ length: 14 }, (_, i) => [code(i + 1), 0]);
      pares[12][1] = 30; pares[4][1] = 90; pares[9][1] = 60;
      stubGlobals(fullFixture(ufs(pares)));
      const c = renderAt();
      expect(heatmapProps.rows.map((r) => r.id)).toEqual(['U05', 'U10', 'U13']);
      expect(heatTitle(c)).toBe('Mapa de calor · ano × UF (3 maiores)');
    });

    it('um empate em zero no ano do mapa se desfaz pelo pico da janela, não pelo código', () => {
      // All 14 at zero in 2020; three produced in 2019. The ones with nothing stay out.
      const pares = Array.from({ length: 14 }, (_, i) => [code(i + 1), 0, 0]);
      pares[1][2] = 5; pares[7][2] = 80; pares[13][2] = 20;
      stubGlobals(fullFixture(ufs(pares)));
      const c = renderAt();
      expect(heatmapProps.rows.map((r) => r.id)).toEqual(['U08', 'U14', 'U02']);
      expect(heatTitle(c)).toBe('Mapa de calor · ano × UF (3 maiores)');
    });

    it('com a seleção dentro do limite não há corte: desenha todas, e o título não as chama de "maiores"', () => {
      stubGlobals(fullFixture(ufs([['PA', 92], ['RS', 0]])));
      const c = renderAt();
      // A drawing keeps every place; the one at zero goes last.
      expect(heatmapProps.rows.map((r) => r.id)).toEqual(['PA', 'RS']);
      expect(heatTitle(c)).toBe('Mapa de calor · ano × UF (2 UFs)');
    });

    it('sem nada acima de zero na janela, não desenha e diz por quê', () => {
      stubGlobals(fullFixture(ufs([['RS', 0], ['SC', 0]])));
      const c = renderAt();
      expect(heatmapProps).toBeUndefined();
      expect(c.textContent).toContain('Nenhuma UF do recorte tem valor acima de zero em 2018–2020.');
      expect(heatTitle(c)).toBe('Mapa de calor · ano × UF');
    });

    it('sem número nenhum na janela, o motivo é a ausência, não um zero', () => {
      stubGlobals(fullFixture(ufs([['RS', null], ['SC', null]])));
      const c = renderAt();
      expect(heatmapProps).toBeUndefined();
      expect(c.textContent).toContain('Nenhuma UF do recorte tem valor nesta convenção em 2018–2020.');
      expect(c.textContent).not.toContain('acima de zero em 2018–2020');
    });

    describe('por município', () => {
      // 14 municípios of PA, codes 1500001…1500014, at the value given (2019 and 2020).
      const cubo = (valores) => valores.flatMap((v, i) => [2019, 2020].map((year) => ({
        cityCode: String(1500001 + i), uf: 'PA', year, value: v, q_mass: 0, q_vol: 0, q_count_stock: 0,
      })));
      const munis = (cube) => fullFixture({
        topMunis: [], subUfActive: true, subUfLoaded: true, muniYearlySeries: cube,
      });

      it('todos em zero: não desenha os 12 primeiros códigos como "12 maiores"', () => {
        stubGlobals(munis(cubo(Array(14).fill(0))), { geoLevel: 'municipio' });
        const c = renderAt(null, atMunicipio());
        expect(heatmapProps).toBeUndefined();
        expect(c.textContent).toContain('Nenhum município de PA tem valor acima de zero em 2018–2020.');
      });

      it('dois acima de zero entre 14: desenha os dois, como "2 maiores"', () => {
        const valores = Array(14).fill(0);
        valores[13] = 7; valores[6] = 40;
        stubGlobals(munis(cubo(valores)), { geoLevel: 'municipio' });
        const c = renderAt(null, atMunicipio());
        expect(heatmapProps.rows.map((r) => r.id)).toEqual(['1500007', '1500014']);
        expect(heatTitle(c)).toBe('Mapa de calor · ano × município (2 maiores)');
      });
    });
  });

  describe('a base de dados do estado', () => {
    it('não desenha produto em zero, nomeia-o, e conta "1 produto"', () => {
      stubGlobals(fullFixture(), {
        productsByUf: {
          products: [
            { code: 'P1', name: 'Açaí', value: 40 },
            { code: 'P2', name: 'Castanha', value: 0 },
            { code: 'P3', name: 'Cupuaçu', value: null },
          ],
        },
      });
      const { container } = render(
        <ViewGeography families={['mass']} summary={{ states: ['PA'] }} database="ibge_pevs" conventions={{ autoScale: false }} />
      );
      expect(lastBars()).toEqual(['Açaí']);
      const txt = container.textContent;
      expect(txt).toContain('1 produto · ranking por valor');
      expect(txt).toContain('Valor zero em 2020: Castanha. A fonte registra zero, por isso não entra no ranking.');
      expect(txt).toContain('Sem valor nesta convenção: Cupuaçu. Não tem valor nesta convenção em 2020, '
        + 'por isso não entra no ranking por valor.');
    });

    it('só com zeros, diz por quê em vez de sumir com o cartão', () => {
      stubGlobals(fullFixture(), {
        productsByUf: { products: [{ code: 'P2', name: 'Castanha', value: 0 }] },
      });
      const { container } = render(
        <ViewGeography families={['mass']} summary={{ states: ['PA'] }} database="ibge_pevs" conventions={{ autoScale: false }} />
      );
      expect(barChartCalls).toHaveLength(0);
      expect(container.textContent).toContain('Nenhum produto do estado tem valor acima de zero em 2020.');
      expect(container.textContent).toContain('Valor zero em 2020: Castanha.');
    });

    // v1.108.26: the reader sent a product's mass as zero when the product is counted in another
    // unit, so ranked by mass a zero said nothing and the card named none. It keeps that null
    // now: the source's zero is named, as the value's is, and so is a product of the metric's
    // own family with no figure — never one of another family, which the banner already explains.
    it('em massa, nomeia o zero da fonte e o produto sem registro, não o de outra unidade', () => {
      stubGlobals(fullFixture({
        products: [
          { code: 'P1', name: 'Açaí', family: 'mass' },
          { code: 'P2', name: 'Castanha', family: 'mass' },
          { code: 'P3', name: 'Cupuaçu', family: 'mass' },
          { code: 'P4', name: 'Madeira', family: 'volume' },
        ],
      }), {
        productsByUf: {
          products: [
            { code: 'P1', name: 'Açaí', value: 40, q_mass: 12, q_vol: null },
            { code: 'P2', name: 'Castanha', value: 1, q_mass: 0, q_vol: null },
            { code: 'P3', name: 'Cupuaçu', value: 2, q_mass: null, q_vol: null },
            { code: 'P4', name: 'Madeira', value: 9, q_mass: null, q_vol: 3 },
          ],
        },
      });
      const { container } = render(
        <ViewGeography families={['mass', 'volume']} summary={{ states: ['PA'] }} database="ibge_pevs" conventions={{ autoScale: false }} />
      );
      fireEvent.click([...container.querySelectorAll('[aria-label="Métrica"] button')]
        .find((b) => b.textContent.trim() === 'Quantidade (massa)'));
      expect(lastBars()).toEqual(['Açaí']);
      const txt = container.textContent;
      expect(txt).toContain('Quantidade zero em 2020: Castanha. A fonte registra zero, por isso não entra no ranking.');
      expect(txt).toContain('Sem registro em 2020: Cupuaçu. A fonte não registra a quantidade em 2020, '
        + 'por isso não entra no ranking.');
      expect(txt).not.toContain('Madeira');
    });
  });
});

// ── A UF with no record in the map year is not a source without quantities (v1.108.27) ──
// PEVS, carvão vegetal da silvicultura × AM, 2025 (prod, 2026-11-29): AM records none that
// year, and the screen said "A quantidade por UF (massa) ainda não está disponível nesta fonte"
// over a metric selector fallen to Valor. The selector read the map year's rows of the
// selection; it reads the basket's whole grid, every UF and every year.
describe('ViewGeography — which quantities the source carries comes from the basket’s whole grid (v1.108.27)', () => {
  // The selection's rows in the map year: none. The basket's grid: mass in SP that year, and in
  // PA the year before.
  const SEM_LINHA_NO_ANO = {
    ufData: [],
    regionData: [],
    ufYearlySeries: [
      { uf: 'PA', name: 'Pará', year: 2019, value: 0.12, q_mass: 0.004, q_vol: 0, q_count_stock: 0 },
      { uf: 'SP', name: 'São Paulo', year: 2020, value: 25, q_mass: 10, q_vol: 0, q_count_stock: 0 },
    ],
  };
  const abrir = (fixture) => {
    stubGlobals(fullFixture(fixture));
    return render(
      <ViewGeography families={['mass']} summary={AT_UF} database="ibge_pevs" conventions={{ autoScale: true }} />
    ).container;
  };
  const metricas = (c) => [...c.querySelectorAll('[aria-label="Métrica"] button')].map((b) => b.textContent.trim());

  it('a selection with no row in the map year keeps the mass metric, and blames no source', () => {
    const c = abrir(SEM_LINHA_NO_ANO);
    expect(metricas(c)).toEqual(['Valor', 'Quantidade (massa)']);
    expect(c.textContent).not.toMatch(/ainda não est(á|ão) disponíve/);
  });

  it('counter-proof: value and no mass in any UF or year is a source without mass by UF', () => {
    const c = abrir({
      ...SEM_LINHA_NO_ANO,
      ufYearlySeries: SEM_LINHA_NO_ANO.ufYearlySeries.map((r) => ({ ...r, q_mass: 0 })),
    });
    expect(c.textContent).toContain('A quantidade por UF (massa) ainda não está disponível nesta fonte');
    expect(c.textContent).not.toContain('Quantidade (massa)');
  });

  it('a basket with no row in the whole grid says nothing about the source', () => {
    const c = abrir({ ufData: [], regionData: [], ufYearlySeries: [] });
    expect(c.textContent).not.toMatch(/ainda não est(á|ão) disponíve/);
  });

  it('a payload without the grid falls back to the map year’s rows', () => {
    const c = abrir({ ufYearlySeries: [] });
    expect(metricas(c)).toEqual(['Valor', 'Quantidade (massa)']);
  });
});

// A sub-UF recorte survives a banco switch. On MDIC COMEX, whose finest grain is the UF, the view
// stops at the UF and reads no mesh of its own, so until v1.108.39 the trail named the
// mesorregião by its code ("Brasil › Pará › 1502"), and the card over the empty screen said its
// values summed the recorte's municípios. The mesh is here all the same: applyFilters resolved
// the recorte from it.
describe('ViewGeography — a recorte carried over to a banco with no município grain', () => {
  const MESH_MARAJO = [
    { cityCode: '1501808', cityName: 'Breves', uf: 'PA', region: 'N', meso: { code: '1502', name: 'Marajó' } },
  ];
  const FORMAS = { curta: 'Marajó (PA)', longa: 'Marajó (PA)', nomes: ['Marajó'] };
  const NO_COMEX = () => fullFixture({
    ufData: [], regionData: [], topMunis: [], ufYearlySeries: [],
    subUfActive: true, subUfLoaded: true,
    recorte: FORMAS.curta, recorteFormas: FORMAS, recorteSemMunicipio: true,
  });
  const open = () => {
    stubGlobals(NO_COMEX(), { geoLevel: 'uf' });
    window.geoMeshState = () => ({ municipios: MESH_MARAJO, loading: false, loadError: null });
    return render(
      <ViewGeography families={['mass']} summary={{ states: ['PA'], mesos: ['1502'] }}
                     database="mdic_comex" conventions={{ autoScale: true }} />,
    ).container;
  };

  it('the trail names the mesorregião, not its code', () => {
    const trail = open().querySelector('.geo-trail').textContent;
    expect(trail).toContain('Marajó');
    expect(trail).not.toContain('1502');
  });

  it('the card says why the screen is empty, instead of a sum of municípios', () => {
    const txt = open().textContent.replace(/\s+/g, ' ');
    expect(txt).toContain('Recorte territorial ativo: Marajó (PA). Este banco só tem dados por UF: '
      + 'não há como separar dele os municípios desse recorte');
    expect(txt).not.toContain('somam apenas os municípios desse recorte');
  });
});

// ── No operation recorded: the source that records every operation ─────────────────────
// COMEX, 2026: MA, PI, DF, SE and PB exported, and none of their operations was of a product
// measured in m³. The server sends that volume as absent; the data layer makes it a zero and
// names it in `noOperation` (decorate.applyOperationCensus), because COMEX records every
// operation. The ranking says why it is zero, instead of "a fonte as registra com quantidade
// zero", which the source never wrote for them.
describe('ViewGeography — nenhuma operação registrada (a fonte que registra toda operação)', () => {
  const linha = (uf, region, q_vol, extra = {}) => ({
    uf, region, value: 10, q_mass: 5, q_vol, q_count_stock: null, q_count_flow: null, real: true, ...extra,
  });
  const lastRankedUfs = () => barChartCalls[barChartCalls.length - 1].data.map((d) => d.uf);
  const abrir = (fx, opts = {}, metrica = 'volume') => {
    stubGlobals(fullFixture(fx), { geoLevel: 'uf', baseCcy: 'USD', ...opts });
    const { container } = render(
      <ViewGeography families={['mass', 'volume']} summary={AT_UF} database="mdic_comex" conventions={{ autoScale: false }} />
    );
    fireEvent.click([...container.querySelectorAll('.seg-opt')].find((b) => b.textContent.includes(metrica)));
    return container.textContent;
  };

  it('a UF sem operação da família tem a sua lista, e o zero que a fonte escreveu fica em "Quantidade zero"', () => {
    const txt = abrir({ ufData: [
      linha('PA', 'N', 8),
      linha('MA', 'NE', 0, { noOperation: ['q_vol'] }),
      linha('AP', 'N', 0),
    ] });
    expect(txt).toContain('Nenhuma operação registrada em 2020: MA. A fonte registra toda operação, e '
      + 'nenhuma operação dela nesse ano é de produto medido em volume. A quantidade é zero, por isso '
      + 'não entra no ranking.');
    expect(txt).toContain('Quantidade zero em 2020: AP. A fonte a registra com quantidade zero, por '
      + 'isso não entra no ranking.');
    expect(txt).not.toMatch(/Quantidade zero em 2020: [^.]*MA/);
    expect(lastRankedUfs()).toEqual(['PA']);
  });

  it('no ano parcial o título diz "(parcial)", e o plural concorda', () => {
    const txt = abrir({
      ufLatestYear: 2026,
      ufData: [
        linha('PA', 'N', 8),
        linha('MA', 'NE', 0, { noOperation: ['q_vol'] }),
        linha('PI', 'NE', 0, { noOperation: ['q_vol'] }),
      ],
    }, { meta: { latest: { yearComplete: false, completeYear: 2025 } } });
    expect(txt).toContain('Nenhuma operação registrada em 2026 (parcial): MA, PI. A fonte registra '
      + 'toda operação, e nenhuma operação delas nesse ano é de produto medido em volume. A '
      + 'quantidade é zero, por isso não entram no ranking.');
    expect(txt).not.toContain('Quantidade zero em 2026');
  });

  it('a marca é da família: na massa, a mesma UF entra no ranking', () => {
    const txt = abrir({ ufData: [
      linha('PA', 'N', 8),
      linha('MA', 'NE', 0, { noOperation: ['q_vol'] }),
    ] }, {}, 'massa');
    expect(txt).not.toContain('Nenhuma operação registrada');
    expect(lastRankedUfs().sort()).toEqual(['MA', 'PA']);
  });

  // The single zero rule of COMEX (data contract §3.9): a UF with no row in the year, inside the
  // period of the products, is created at value 0 with `noOperation` naming the value too. The
  // value's sentence says there was no operation at all, or, under a basket, none of its products.
  it('no valor, a UF sem operação no ano tem a frase do valor, e a cesta é nomeada', () => {
    const criada = linha('AM', 'N', 0, {
      value: 0, q_mass: 0, noOperation: ['value', 'q_mass', 'q_vol'], noRow: true, guardedOrigins: [],
    });
    const semCesta = abrir({ ufData: [linha('PA', 'N', 8), criada] }, {}, 'Valor');
    expect(semCesta).toContain('Nenhuma operação registrada em 2020: AM. A fonte registra toda '
      + 'operação, e não há operação dela nesse ano. O valor é zero, por isso não entra no ranking.');
    cleanup();
    const comCesta = abrir({ ufData: [linha('PA', 'N', 8), criada], basketActive: true }, {}, 'Valor');
    expect(comCesta).toContain('Nenhuma operação registrada em 2020: AM. A fonte registra toda '
      + 'operação, e nenhuma operação dela nesse ano é de produto da cesta. O valor é zero, por '
      + 'isso não entra no ranking.');
    expect(lastRankedUfs()).toEqual(['PA']);
  });
});
