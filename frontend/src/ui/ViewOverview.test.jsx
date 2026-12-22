// ViewOverview.test.jsx — render coverage for the overview digest (H3). It also
// locks two P0 details: the "X de N flags" denominator reads window.QUALITY_FLAGS
// (now 11 flags — 5 base + 4 outlier/problemático + 2 reserved inferred tiers — not the 6 prototype ones),
// and the mass/volume quantity
// KPIs render off q_mass/q_vol. We import the real data.js for the registry and
// stub the composed window.* widgets/formatters (distinctive prefixes so the KPI
// values are unambiguous in the DOM).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
// The REAL slicing rule (window.compositionSlices): the recorte's donut must slice a basket
// exactly as the national one does. Loaded once; each test still stubs applyFilters.
import './dataFilters.js';
// The REAL RecorteNote, registered on window exactly as main.jsx loads it: it is a pure
// four-line component, and stubbing it away would hide the very disclosure these views
// exist to carry.
import './RecorteNote.jsx';
// The REAL registry of tables + `labelProductRows` (filtersSchema.js). The call in the view is
// DELIBERATELY unconditional: a missing helper must blow up, not go back to silently labelling
// two halves of PEVS with the same name.
import './filtersSchema.js';
// The REAL count rule: which counts may be added, and what each one is called.
import './countUnits.js';
// The REAL list that names what a chart leaves out (v1.108.24: the products at value zero
// under the donut). A stub would hide the very names the test reads.
import './CollapsingNameList.jsx';

// The REAL fmtPct (data.js, loaded by vitest.setup.js), kept before stubGlobals replaces it:
// the quality tests of v1.108.28 read the digits it prints.
const REAL_FMT_PCT = window.fmtPct;

function stubGlobals(filtered) {
  window.applyFilters = () => filtered;
  window.DEFAULT_CONVENTIONS = { currency: 'BRL', correction: 'IPCA' };
  window.conventionMonetaryLabel = () => 'R$';
  window.valueAxisLabel = () => 'R$';
  window.canonCurrencyFor = () => 'BRL';
  window.convFactorFor = () => 1;
  window.formatValue = (v) => `val:${v}`;
  window.formatMassQty = (v) => `mass:${v}`;
  window.formatVolumeQty = (v) => `vol:${v}`;
  // The unit rides in the text: a count must say WHAT it counts (countUnits.js).
  window.formatCountQty = (v, _conv, unit) => (unit ? `count:${v} ${unit}` : `count:${v}`);
  window.fmtSigned = () => '+0%';
  window.fmtPct = (x) => `${Math.round((x || 0) * 100)}%`;
  window.convertSeries = (s) => s;
  window.scaleSeries = (data, _max, _conv, _key, label) => ({ data, label });
  window.isCanonicalUf = () => true;
  window.dataStore = { meta: () => null };
  // Widgets: KPI card renders its label + value so we can read them.
  // `sub` included: since v1.56.0 it carries information (the coverage in VALUE),
  // not just decoration — a stub that discarded it would make the card untestable.
  window.KpiCardSpark = ({ label, value, sub }) => (
    <div className="kpi">
      <span className="kpi-label">{label}</span>
      <span className="kpi-value">{value}</span>
      <span className="kpi-sub">{sub}</span>
    </div>
  );
  window.SectionHeader = ({ title, action }) => (
    <div className="sh">
      <span className="sh-title">{title}</span>
      <span className="sh-action">{action}</span>
    </div>
  );
  window.UnitFamilyBanner = () => null;
  window.UnitFamilyTag = () => null;
  window.LineChart = () => null;
  // Exposes the labels the Donut received: it is what the two-halves defect corrupted.
  window.Donut = (props) => (
    <div className="donut" data-rotulos={(props.data || []).map((d) => d.name).join('|')} />
  );
  window.BrazilTileMap = () => null;
}

let ViewOverview;

beforeEach(async () => {
  await import('./data.js'); // sets window.QUALITY_FLAGS to the REAL 14-flag taxonomy
  await import('./ViewOverview.jsx'); // registers window.ViewOverview
  ViewOverview = window.ViewOverview;
});

afterEach(() => cleanup());

const FIXTURE = {
  ts: [
    // The count in its two totals (dataFilters): the herd's heads and the counted production.
    { y: 2019, v: 1, q_mass: 100, q_vol: 10, q_count_stock: 30, q_count_flow: 1000 },
    { y: 2020, v: 2, q_mass: 200, q_vol: 20, q_count_stock: 31.6, q_count_flow: 2000 },
  ],
  qualityFlags: [
    { id: 'OK', label: 'OK', color: 'var(--ok)', share: 0.8, count: 800000 },
    { id: 'INCOMPLETE', label: 'Sem valor nem quantidade', color: 'var(--viz-7)', share: 0.2, count: 200000 },
  ],
  qualityTs: [{ y: 2020, ok: 0.8 }],
  ufData: [{ uf: 'PA', value: 5, real: true }],
  ufDataFull: [{ uf: 'PA', value: 5, real: true }],
  selectedProducts: ['P1'],
  productsTotal: 3,
  // One product of three: a basket that narrows the banco, as applyFilters says it (2026-12-12).
  basketNarrows: true,
  topProducts: [{ code: 'P1', name: 'Açaí', share: 1 }],
  yearStart: 2019,
  yearEnd: 2020,
  // The composition's one year, as applyFilters chooses it (v1.108.25).
  compositionYear: 2020,
  ufLatestYear: 2020,
  ufYearPartial: false,
  basketGridPending: false,
  basketGeoLoadError: null,
  geoComboPending: false,
  // The coverage count applyFilters makes once for the hero and this card (v1.108.21).
  ufsCovered: 1,
  ufsCoveredLoading: false,
  ufsCoveredLoadError: null,
  ufsTotal: 1,
};

// Count products as the PPM serves them (unit_native as SIDRA publishes it). The count
// groups come from the REAL rule (countUnits.js), as applyFilters builds them.
const BOVINO = { code: '2670', name: 'Bovino', family: 'count', measure_kind: 'stock', unit_native: 'Cabeças' };
const OVOS = { code: '2685', name: 'Ovos de galinha', family: 'count', measure_kind: 'flow', unit_native: 'Mil dúzias' };
const ABACAXI = { code: '40092', name: 'Abacaxi', family: 'count', unit_native: 'Mil frutos' };
const withCounts = (products) => {
  const codes = products.map((p) => p.code);
  return { ...FIXTURE, products, selectedProducts: codes, countGroups: window.countGroups(products, codes) };
};

describe('ViewOverview — KPI strip + quality digest (H3 + P0 lock-in)', () => {
  it('renders mass AND volume quantity KPIs off q_mass/q_vol when both families present', () => {
    stubGlobals(FIXTURE);
    const { container } = render(
      <ViewOverview families={['mass', 'volume']} summary={{}} database="ibge_pevs" conventions={{}} />
    );
    const values = [...container.querySelectorAll('.kpi-value')].map((e) => e.textContent);
    expect(values).toContain('mass:200'); // latest q_mass via formatMassQty
    expect(values).toContain('vol:20'); // latest q_vol via formatVolumeQty
  });

  it('the quality digest denominator counts the REAL registry (14 marcas)', () => {
    stubGlobals(FIXTURE);
    const { container } = render(
      <ViewOverview families={['mass']} summary={{}} database="ibge_pevs" conventions={{}} />
    );
    // "{qualityFlags.length} de {QUALITY_FLAGS.length} marcas" → "2 de 14 marcas". 14 = the 5
    // base flags + the 4 outlier/problemático tiers + the 2 reserved inferred tiers + the
    // PAM-only AREA_INCONSISTENT + UNSCORED + the IBGE ISOLATED_SPIKE (all in the registry
    // regardless of the dbt var / pipeline state). "marcas", not "flags" (v1.108.3): the
    // editorial vocabulary's word for a quality tag on screen.
    expect(container.textContent).toContain('de 14 marcas');
    expect(container.textContent).not.toContain('de 6 marcas'); // the old prototype count
    expect(container.textContent).not.toMatch(/\bflags\b/);
  });

  it('o card de qualidade mostra a cobertura em VALOR ao lado da de linhas', () => {
    // Without this the card tells half the story. Real PEVS numbers in production
    // (2026-09-07): 18,2% of the examined ROWS and 99,3% of the VALUE — what the detector skips
    // are empty cells of IBGE's cube and consignments below the floor, numerous and
    // economically irrelevant. The fraction of rows alone would say that two thirds of the acervo
    // were not examined: true about the ROWS, false about the SUBJECT.
    stubGlobals({
      ...FIXTURE,
      qualityFlags: [
        { id: 'OK', label: 'Sem ressalva', share: 0.182, count: 246412, valueShare: 0.993 },
        { id: 'UNSCORED', label: 'Sem base para avaliar', share: 0.816, count: 1103462, valueShare: 0.007 },
      ],
    });
    const { container } = render(
      <ViewOverview families={['mass']} summary={{}} database="ibge_pevs" conventions={{}} />
    );
    const card = [...container.querySelectorAll('.kpi')].find(
      (e) => /examinadas sem ressalva/i.test(e.textContent));
    expect(card, 'card de qualidade não encontrado').toBeTruthy();
    // The NUMBER, not just the text: "examinado" SUMS the flags the detector ran —
    // OK + atypical + problematic —, because a flagged row also went through the
    // examination. Using only the OK valueShare would give 99,3% → 79,1% and put a number under a
    // label that names something else. (In this recorte, with only OK and UNSCORED present,
    // the sum coincides with 1 − UNSCORED; the next test separates the two computations.)
    // (the fmtPct stub in this file rounds to an integer — 99%, not 99,3%)
    expect(card.textContent).toContain('99% do valor examinado');
    expect(card.textContent).toContain('82% das linhas sem base para avaliar');
    // The assertion that really pins the defect: 79% is the OK valueShare, and using it
    // would understate the coverage because it excludes the EXAMINED and flagged rows.
    expect(card.textContent).not.toContain('79%');
  });

  it('"valor examinado" soma as flags EXAMINADAS — não é o complemento do não avaliado', () => {
    // The two computations diverge whenever there is a flag that is not UNSCORED and also
    // never went through the detector: incomplete, value/quantity/weight absent, area
    // inconsistent. In COMTRADE in production there are 25.630 rows with value and no
    // quantity — 0,893% of the value. The complement counted them as examined.
    stubGlobals({
      ...FIXTURE,
      qualityFlags: [
        { id: 'OK', label: 'Sem ressalva', share: 0.337, count: 693055, valueShare: 0.835 },
        { id: 'UNSCORED', label: 'Sem base para avaliar', share: 0.646, count: 1327364, valueShare: 0.032 },
        { id: 'MISSING_QUANTITY', label: 'Sem quantidade', share: 0.012, count: 25630, valueShare: 0.009 },
        { id: 'OUTLIER_VALUE', label: 'Valor atípico', share: 0.002, count: 3692, valueShare: 0.115 },
      ],
    });
    const { container } = render(
      <ViewOverview families={['mass']} summary={{}} database="un_comtrade" conventions={{}} />
    );
    const card = [...container.querySelectorAll('.kpi')].find(
      (e) => /examinadas sem ressalva/i.test(e.textContent));
    // 0,835 + 0,115 = 0,95 → 95%. The complement (1 − 0,032 = 0,968) would give 97%, sweeping
    // into the "examinado" the 25.630 rows the detector never looked at.
    expect(card.textContent).toContain('95% do valor examinado');
    expect(card.textContent).not.toContain('97% do valor examinado');
  });

  it('renders the count KPI off q_count_flow, named by what it counts (ovos, never cabeças)', () => {
    stubGlobals(withCounts([OVOS]));
    const { container } = render(
      <ViewOverview families={['count']} summary={{}} database="ibge_ppm" conventions={{}} />
    );
    const values = [...container.querySelectorAll('.kpi-value')].map((e) => e.textContent);
    expect(values).toContain('count:2000 ovos'); // latest q_count_flow, in eggs (keystone)
    expect(values).not.toContain('mass:200'); // mass KPI absent — no mass family in the basket
  });

  it('the herd gets no headline: heads do not add across species, and the strip points to Rebanho', () => {
    stubGlobals(withCounts([BOVINO]));
    const { container } = render(
      <ViewOverview families={['count']} summary={{}} database="ibge_ppm" conventions={{}} />
    );
    const values = [...container.querySelectorAll('.kpi-value')].map((e) => e.textContent);
    expect(values.some((v) => v.startsWith('count:'))).toBe(false);
    expect(container.textContent).toContain('Rebanho'); // redirect note instead
  });

  it('a herd beside the eggs no longer hides them, and never enters their figure', () => {
    // Until v1.108.0 the headline read the whole count family (herd + eggs), so a herd in
    // the basket hid it. It reads only the counted production now.
    stubGlobals(withCounts([BOVINO, OVOS]));
    const { container } = render(
      <ViewOverview families={['count']} summary={{}} database="ibge_ppm" conventions={{}} />
    );
    const values = [...container.querySelectorAll('.kpi-value')].map((e) => e.textContent);
    expect(values).toContain('count:2000 ovos'); // q_count_flow alone
    expect(values).not.toContain('count:2031.6 ovos'); // never heads + eggs
    expect(container.textContent).toContain('Rebanho');
  });

  it('products that count different things get no headline, and the strip names them', () => {
    // No banco holds eggs and counted fruits together today; this proves the refusal.
    stubGlobals(withCounts([OVOS, ABACAXI]));
    const { container } = render(
      <ViewOverview families={['count']} summary={{}} database="ibge_ppm" conventions={{}} />
    );
    const values = [...container.querySelectorAll('.kpi-value')].map((e) => e.textContent);
    expect(values.some((v) => v.startsWith('count:'))).toBe(false);
    expect(container.textContent).toContain('Contagens que não se somam');
    expect(container.textContent).toContain('Abacaxi (frutos)');
    expect(container.textContent).toContain('Ovos de galinha (ovos)');
  });

  it('a value-less basket maps ONE count, the herd, and names the eggs it leaves out', () => {
    let mapa = null;
    stubGlobals({
      ...withCounts([BOVINO, OVOS]),
      ts: [
        { y: 2019, v: 0, q_mass: 0, q_vol: 0, q_count_stock: 30, q_count_flow: 1000 },
        { y: 2020, v: 0, q_mass: 0, q_vol: 0, q_count_stock: 31.6, q_count_flow: 2000 },
      ],
      // Mato Grosso 2025 as measured on prod: 80,4 mi heads, 3,80 bi eggs (mi un).
      ufData: [{ uf: 'MT', value: 0, real: true, q_count_stock: 80.4, q_count_flow: 3803.2 }],
      ufDataFull: [{ uf: 'MT', value: 0, real: true, q_count_stock: 80.4, q_count_flow: 3803.2 }],
    });
    window.countQtyMul = () => 1e6; // mi un → un, the convention's 'un'
    window.BrazilTileMap = (props) => { mapa = props; return null; };
    const { container } = render(
      <ViewOverview families={['count']} summary={{}} database="ibge_ppm" conventions={{}} />
    );
    expect(mapa.label).toBe('cabeças');
    expect(mapa.data.map((u) => u.value)).toEqual([80.4e6]); // the herd alone, never + the eggs
    expect(container.textContent).toContain('Efetivo por UF · cabeças');
    expect(container.textContent).toContain('Fora desta leitura: Ovos de galinha');
    delete window.countQtyMul;
  });

  // v1.108.26: `geoVal(u) * geoMul` made `null * 1e6 === 0`, so the tile of a UF with no value
  // in the convention (a year the deflator does not reach) read as a UF at R$ 0.
  it('a UF with no value reaches the tile map as no figure, and a measured zero as zero', () => {
    let mapa = null;
    stubGlobals({
      ...FIXTURE,
      ufData: [
        { uf: 'PA', value: 5, real: true },
        { uf: 'AM', value: 0, real: true },
        { uf: 'AP', value: null, real: true },
      ],
    });
    window.BrazilTileMap = (props) => { mapa = props; return null; };
    const { container } = render(
      <ViewOverview families={['mass']} summary={{}} database="ibge_pevs" conventions={{}} />,
    );
    expect(mapa.data.map((u) => [u.uf, u.value])).toEqual([['PA', 5e6], ['AM', 0], ['AP', null]]);
    // Neither is among the "3 maiores": only PA produced.
    expect(container.textContent).toContain('3 maiores: PA');
    expect(container.textContent).not.toMatch(/3 maiores: PA ·/);
  });

  it('a count map keeps a UF with no headcount apart from a herd of zero', () => {
    let mapa = null;
    stubGlobals({
      ...withCounts([BOVINO]),
      ts: [{ y: 2020, v: 0, q_mass: 0, q_vol: 0, q_count_stock: 31.6, q_count_flow: 0 }],
      ufData: [
        { uf: 'MT', value: 0, real: true, q_count_stock: 80.4 },
        { uf: 'AC', value: 0, real: true, q_count_stock: 0 },
        { uf: 'AP', value: 0, real: true },
      ],
    });
    window.countQtyMul = () => 1e6;
    window.BrazilTileMap = (props) => { mapa = props; return null; };
    render(<ViewOverview families={['count']} summary={{}} database="ibge_ppm" conventions={{}} />);
    expect(mapa.data.map((u) => [u.uf, u.value])).toEqual([['MT', 80.4e6], ['AC', 0], ['AP', null]]);
    delete window.countQtyMul;
  });

  it('o Donut não mostra duas fatias com o MESMO rótulo quando o nome se repete', () => {
    // Madeira em tora exists in BOTH PEVS tables with the same name. The Donut uses the index
    // as the key, so it does not MERGE the slices — but it showed "Madeira em tora 57%" and
    // "Madeira em tora 7%", and the reader had no way to know which half was which.
    // The disambiguation comes from the table, which is the third component of the product's identity.
    stubGlobals({
      ...FIXTURE,
      topProducts: [
        { code: '3457', name: 'Madeira em tora', tabela: '291', share: 0.57 },
        { code: '3435', name: 'Madeira em tora', tabela: '289', share: 0.07 },
        { code: '3403', name: 'Açaí (fruto)', tabela: '289', share: 0.02 },
      ],
    });
    const { container } = render(
      <ViewOverview families={['mass']} summary={{}} database="ibge_pevs" conventions={{}} />
    );
    const rotulos = container.querySelector('.donut').getAttribute('data-rotulos').split('|');
    expect(new Set(rotulos).size, `rótulos repetidos: ${rotulos}`).toBe(rotulos.length);
    expect(rotulos).toEqual([
      'Madeira em tora · silvicultura',
      'Madeira em tora · extração',
      'Açaí (fruto)',   // unique name → no suffix
    ]);
  });

  it('omits the volume KPI when the banco has no volume family', () => {
    stubGlobals(FIXTURE);
    const { container } = render(
      <ViewOverview families={['mass']} summary={{}} database="ibge_pevs" conventions={{}} />
    );
    const values = [...container.querySelectorAll('.kpi-value')].map((e) => e.textContent);
    expect(values).toContain('mass:200');
    expect(values).not.toContain('vol:20');
  });
});

// ── A sub-UF recorte on its way or that failed holds the numbers (v1.108.1) ───────────────
// While the narrowing loads, or after it failed, applyFilters' series is the NATIONAL one:
// shown under the sub-UF chip, it would be data the filter excludes. Pending holds with
// "…"; a failure holds with "—" and says why. Until v1.108.1 a failure read as pending,
// and the strip said "cruzando produto × UF…" for good.
describe('ViewOverview — a sub-UF narrowing on its way or failed holds the numbers', () => {
  const quantityCards = (c) => [...c.querySelectorAll('.kpi')]
    .filter((k) => /Valor total|Quantidade/.test(k.querySelector('.kpi-label').textContent));
  const renderWith = (extra) => {
    stubGlobals({ ...FIXTURE, ...extra });
    window.LoadErrorNote = ({ error }) => (error ? <div className="load-err" role="alert">{String(error)}</div> : null);
    return render(
      <ViewOverview families={['mass', 'volume']} summary={{}} database="ibge_pevs" conventions={{}} />,
    ).container;
  };
  afterEach(() => { delete window.LoadErrorNote; });

  it('pending: every number is "…", and the series card says it is crossing the filters', () => {
    // applyFilters holds the coverage count too, exactly then (v1.108.21).
    const c = renderWith({ geoComboPending: true, subUfLoading: true,
      ufsCovered: null, ufsCoveredLoading: true });
    const cards = quantityCards(c);
    expect(cards).toHaveLength(3);
    for (const k of cards) {
      expect(k.querySelector('.kpi-value').textContent).toBe('…');
      expect(k.querySelector('.kpi-sub').textContent).toBe('cruzando produto × UF…');
    }
    expect(c.textContent).toContain('Variação acumulada: …');
    expect(c.textContent).toContain('Cobertura geográfica da seleção: … /');
    expect(c.querySelector('.load-err')).toBeNull();
  });

  it('failed: every number is "—", the series card alerts, and nothing says it is still coming', () => {
    const c = renderWith({ geoComboPending: false, subUfLoadError: 'HTTP 503',
      ufsCovered: null, ufsCoveredLoadError: 'HTTP 503' });
    for (const k of quantityCards(c)) {
      expect(k.querySelector('.kpi-value').textContent).toBe('—');
      expect(k.querySelector('.kpi-sub').textContent).toBe('recorte sub-UF não carregado');
    }
    expect(c.textContent).toContain('Variação acumulada: —');
    // The empty grid of an unresolved recorte would count "0" UFs: a claim about the data.
    expect(c.textContent).toContain('Cobertura geográfica da seleção: — /');
    expect(c.querySelector('.load-err')).not.toBeNull();
    expect(c.textContent).not.toMatch(/[Cc]ruzando/);
  });

  it('counter-proof: resolved, the same fixture shows its numbers', () => {
    const c = renderWith({});
    // The latest value through formatValue (bi → absolute reais), not a hold mark.
    expect(quantityCards(c)[0].querySelector('.kpi-value').textContent).toBe('val:2000000000');
    expect(c.textContent).toContain('Cobertura geográfica da seleção: 1 /');
    expect(c.querySelector('.load-err')).toBeNull();
  });

  // A recorte carried over to MDIC COMEX, whose grain is the UF, leaves the screen empty, and
  // the card says why where it used to describe a sum of municípios (v1.108.39). The wording is
  // RecorteNote.test.jsx's; this pins that the view hands the card applyFilters' flag.
  it('the recorte card takes applyFilters’ word that the banco has no município grain', () => {
    const FORMAS = { curta: 'Marajó (PA)', longa: 'Marajó (PA)', nomes: ['Marajó'] };
    const comex = renderWith({ recorteFormas: FORMAS, recorteSemMunicipio: true }).textContent;
    expect(comex).toContain('Este banco só tem dados por UF');
    expect(comex).not.toContain('somam apenas os municípios desse recorte');
    cleanup();
    expect(renderWith({ recorteFormas: FORMAS, recorteSemMunicipio: false }).textContent)
      .toContain('somam apenas os municípios desse recorte');
  });
});

// ── Under a sub-UF recorte, the composition and the map are the recorte's (v1.108.2) ─────────────
// Portel + Breves (PA) on PPM, as measured in production: the donut showed the COUNTRY's
// Leite 70% / Ovos de galinha 28% while the recorte loaded, after it failed and once it had
// loaded; the tile map was blank while it loaded and drew an "R$ 0 – 0" legend after it
// failed. The composition now reads the recorte's own products (recorteProducts.js) for ONE
// year, and every state of that read says what it is.
describe('ViewOverview — under a sub-UF recorte the composition and the map are the recorte’s', () => {
  const NACIONAL = [
    { code: 'L', name: 'Leite', share: 0.7 }, { code: 'O', name: 'Ovos de galinha', share: 0.28 },
  ];
  const RECORTE = {
    ...FIXTURE,
    topProducts: NACIONAL,   // the national composition, which must NOT reach the donut
    subUfRequested: true, subUfLoaded: true, subUfLoading: false, subUfLoadError: null,
    muniYearlySeries: [
      { year: 2019, cityCode: 1505809, uf: 'PA', value: 1 },
      { year: 2020, cityCode: 1505809, uf: 'PA', value: 1 },
    ],
  };
  const LIDO = (products) => ({ products, loading: false, unavailable: false, loadError: null });
  const donut = (c) => c.querySelector('.donut');
  const rotulos = (c) => donut(c).getAttribute('data-rotulos').split('|');
  const fatias = (c) => donut(c).getAttribute('data-fatias').split('|').map(Number);
  const cartao = (c, overline) => [...c.querySelectorAll('.card')]
    .find((k) => (k.querySelector('.sh-ov') || {}).textContent?.startsWith(overline));
  let pbm;
  const renderWith = (extra, read = LIDO([])) => {
    stubGlobals({ ...RECORTE, ...extra });
    window.LoadErrorNote = ({ error }) => (error ? <div className="load-err" role="alert">{String(error)}</div> : null);
    window.SectionHeader = ({ overline, title, action }) => (
      <div className="sh">
        <span className="sh-ov">{overline}</span>
        <span className="sh-title">{title}</span>
        <span className="sh-action">{action}</span>
      </div>
    );
    window.Donut = (props) => (
      <div className="donut" data-rotulos={(props.data || []).map((d) => d.name).join('|')}
           data-fatias={(props.data || []).map((d) => d.share).join('|')} />
    );
    window.BrazilTileMap = () => <div className="tilemap" />;
    pbm = vi.fn(() => read);
    window.productsByMunicipio = pbm;
    return render(
      <ViewOverview families={['mass']} summary={{ munis: ['1505809'] }} database="ibge_ppm" conventions={{}} />,
    ).container;
  };
  afterEach(() => { delete window.LoadErrorNote; delete window.productsByMunicipio; });

  it('loaded: the slices are the recorte’s products in its year — never the national shares', () => {
    const c = renderWith({}, LIDO([
      { code: 'L', name: 'Leite', measure_kind: 'flow', value: 1 },
      { code: 'M', name: 'Mel de abelha', measure_kind: 'flow', value: 3 },
      { code: 'B', name: 'Bovino', measure_kind: 'stock', value: null }, // a herd is no slice
    ]));
    expect(rotulos(c)).toEqual(['Mel de abelha', 'Leite']);
    expect(fatias(c)).toEqual([0.75, 0.25]);
    expect(cartao(c, 'Composição')).toBeTruthy();
    expect(c.textContent).toContain('Composição · 2020 · municípios do recorte');
    // One read, for the recorte's year and the cities that recorded the basket in it.
    expect(pbm.mock.calls[0][1]).toMatchObject({ startDate: '2020-01-01', endDate: '2020-12-01' });
    expect(pbm.mock.calls[0][3]).toEqual(['1505809']);
  });

  it('a product at value zero in the recorte’s year is no slice, and is named under the donut (v1.108.24)', () => {
    const c = renderWith({}, LIDO([
      { code: 'L', name: 'Leite', measure_kind: 'flow', value: 4 },
      { code: 'C', name: 'Casulos do bicho-da-seda', measure_kind: 'flow', value: 0 },
      { code: 'X', name: 'Lã', measure_kind: 'flow', value: null }, // absent: no slice, not a zero
    ]));
    expect(rotulos(c)).toEqual(['Leite']);
    expect(fatias(c)).toEqual([1]);
    const card = cartao(c, 'Composição');
    expect(card.textContent).toContain('Valor zero em 2020: Casulos do bicho-da-seda. A fonte o registra');
    // The absent one is named too, with its own reason (v1.108.25): until then it left the card
    // in silence, and this test said so ("not.toContain('Lã')").
    expect(card.textContent).toContain(
      'Sem valor nesta convenção: Lã. Não tem valor nesta convenção em 2020, por isso não entra na composição.');
  });

  it('a herd of the recorte is no slice, and is named as what it is (v1.108.25)', () => {
    const c = renderWith({}, LIDO([
      { code: 'L', name: 'Leite', measure_kind: 'flow', value: 4 },
      { code: 'B', name: 'Bovino', measure_kind: 'stock', value: null },
      { code: 'S', name: 'Suíno', measure_kind: 'stock', value: null },
    ]));
    expect(rotulos(c)).toEqual(['Leite']);
    const card = cartao(c, 'Composição');
    expect(card.textContent).toContain(
      'Efetivo de rebanho: Bovino, Suíno. O efetivo é um estoque, sem valor monetário, e não entra na composição.');
    // A herd has no value in ANY convention: it is not one of the products this one cannot value.
    expect(card.textContent).not.toContain('Sem valor nesta convenção');
  });

  // The read returns a row only for what the recorte's municípios record that year, so a basket
  // product they do not record left the card unnamed (v1.108.26). The national composition
  // already named it: every product of the basket lands in one place.
  const LEITE = { code: 'L', name: 'Leite', measure_kind: 'flow', family: 'mass' };
  const MEL = { code: 'M', name: 'Mel de abelha', measure_kind: 'flow', family: 'mass' };
  const BOV = { code: 'B', name: 'Bovino', measure_kind: 'stock', family: 'count' };
  const cestaDe = (...ps) => ({ products: ps, selectedProducts: ps.map((p) => p.code) });

  it('a basket product the recorte’s municípios do not record that year is named, not dropped', () => {
    const c = renderWith(cestaDe(LEITE, MEL, BOV), LIDO([{ ...LEITE, value: 4 }]));
    expect(rotulos(c)).toEqual(['Leite']);
    const card = cartao(c, 'Composição');
    expect(card.textContent).toContain('Sem dado em 2020: Mel de abelha. A fonte não traz esse produto '
      + 'nos municípios do recorte nesse ano, por isso não entra na composição.');
    // The basket's herd is named whole, as in the national composition: a stock is no slice
    // whether or not the recorte has it.
    expect(card.textContent).toContain('Efetivo de rebanho: Bovino.');
  });

  it('a recorte that records only the herd of a basket with products of value: not "só tem rebanho"', () => {
    const c = renderWith(cestaDe(LEITE, BOV), LIDO([{ ...BOV, value: null }]));
    const card = cartao(c, 'Composição');
    expect(donut(c)).toBeNull();
    expect(card.textContent).toContain(
      'Os municípios do recorte não registram em 2020 nenhum produto da cesta com valor monetário.');
    expect(card.textContent).toContain('Sem dado em 2020: Leite. A fonte não traz esse produto '
      + 'nos municípios do recorte nesse ano');
    expect(card.textContent).toContain('Efetivo de rebanho: Bovino.');
    expect(card.textContent).not.toContain('A cesta só tem efetivo de rebanho');
  });

  it('control: a basket the recorte records whole names nothing as "sem dado"', () => {
    const c = renderWith(cestaDe(LEITE, MEL), LIDO([{ ...LEITE, value: 1 }, { ...MEL, value: 3 }]));
    expect(rotulos(c)).toEqual(['Mel de abelha', 'Leite']);
    expect(cartao(c, 'Composição').textContent).not.toContain('Sem dado');
  });

  it('control: a basket of herds alone is still said to be one', () => {
    const c = renderWith(cestaDe(BOV), LIDO([{ ...BOV, value: null }]));
    expect(cartao(c, 'Composição').textContent).toContain('A cesta só tem efetivo de rebanho, que não tem valor monetário.');
  });

  it('a recorte whose products in its year are all at zero: a sentence, and the list says why', () => {
    const c = renderWith({}, LIDO([
      { code: 'C', name: 'Casulos do bicho-da-seda', measure_kind: 'flow', value: 0 },
    ]));
    const card = cartao(c, 'Composição');
    expect(card.querySelector('.donut')).toBeNull();
    expect(card.textContent).toContain('Nenhum produto da cesta tem valor acima de zero em 2020.');
    expect(card.textContent).toContain('Valor zero em 2020: Casulos do bicho-da-seda.');
  });

  it('the recorte on its way: the composition waits, and nothing national stands in', () => {
    const c = renderWith({ subUfLoaded: false, subUfLoading: true, geoComboPending: true, muniYearlySeries: [] });
    expect(donut(c)).toBeNull();
    expect(cartao(c, 'Composição').textContent).toContain('Carregando a composição dos municípios do recorte…');
    expect(pbm).not.toHaveBeenCalled();
    // The strip and the series card name the recorte, not a product × UF cross.
    expect(c.querySelector('.kpi-sub').textContent).toBe('carregando o recorte sub-UF…');
    expect(c.textContent).toContain('Carregando o recorte territorial…');
  });

  it('the recorte failed: the composition says so, and no donut is drawn', () => {
    const c = renderWith({ subUfLoaded: false, subUfLoadError: 'HTTP 503', muniYearlySeries: [] });
    expect(donut(c)).toBeNull();
    expect(cartao(c, 'Composição').textContent).toContain('Não foi possível carregar o recorte territorial.');
    expect(pbm).not.toHaveBeenCalled();
  });

  it.each([
    ['on its way', { products: [], loading: true, unavailable: false, loadError: null },
      'Carregando a composição dos municípios do recorte…'],
    ['refused by the banco', { products: [], loading: false, unavailable: true, loadError: null },
      'Este banco não tem a composição por produto abaixo da UF.'],
    ['measured empty', LIDO([]),
      'Os municípios do recorte não registram nenhum produto da cesta no período.'],
    ['only a herd', LIDO([{ code: 'B', name: 'Bovino', measure_kind: 'stock', value: null }]),
      'A cesta só tem efetivo de rebanho, que não tem valor monetário.'],
    ['flows with no value in the convention', LIDO([{ code: 'O', name: 'Ovos', measure_kind: 'flow', value: null }]),
      'Nenhum produto da cesta tem valor em 2020 na convenção escolhida.'],
  ])('the products read %s says what it is, with no donut', (_estado, read, texto) => {
    const c = renderWith({}, read);
    expect(donut(c)).toBeNull();
    expect(cartao(c, 'Composição').textContent).toContain(texto);
  });

  it('the products read failed: its own error note, inside the composition card', () => {
    const c = renderWith({}, { products: [], loading: false, unavailable: false, loadError: 'HTTP 500' });
    expect(donut(c)).toBeNull();
    expect(cartao(c, 'Composição').querySelector('.load-err').textContent).toBe('HTTP 500');
  });

  it('no recorte: the national composition, unchanged', () => {
    const c = renderWith({ subUfRequested: false });
    expect(rotulos(c)).toEqual(['Leite', 'Ovos de galinha']);
    expect(pbm).not.toHaveBeenCalled();
  });

  it('the map waits while the recorte loads, and says it failed after — never a blank or "R$ 0 – 0" map', () => {
    let c = renderWith({ subUfLoaded: false, subUfLoading: true, geoComboPending: true, muniYearlySeries: [], ufData: [] });
    let mapa = cartao(c, 'Distribuição geográfica');
    expect(mapa.querySelector('.tilemap')).toBeNull();
    expect(mapa.textContent).toContain('Carregando o recorte territorial…');
    expect(mapa.querySelector('.sh-action').textContent).toBe('…');
    cleanup();
    c = renderWith({ subUfLoaded: false, subUfLoadError: 'HTTP 503', muniYearlySeries: [], ufData: [] });
    mapa = cartao(c, 'Distribuição geográfica');
    expect(mapa.querySelector('.tilemap')).toBeNull();
    expect(mapa.textContent).toContain('Não foi possível carregar o recorte territorial.');
    expect(mapa.querySelector('.sh-action').textContent).toBe('—');
  });

  // With no basket, the recorte's products are every product of the banco (basketProducts), and
  // until 2026-12-12 these sentences named "produto da cesta" all the same.
  it('with no basket, a recorte with no product read names no basket', () => {
    const t = cartao(renderWith({ basketNarrows: false }, LIDO([])), 'Composição').textContent;
    expect(t).toContain('Os municípios do recorte não registram nenhum produto no período.');
    expect(t).not.toMatch(/\bcesta\b/);
  });

  it('with no basket, a recorte that records only the herd of a banco with products of value', () => {
    const banco = { products: [LEITE, BOV], selectedProducts: ['L', 'B'], basketNarrows: false };
    const t = cartao(renderWith(banco, LIDO([{ ...BOV, value: null }])), 'Composição').textContent;
    expect(t).toContain('Os municípios do recorte não registram em 2020 nenhum produto com valor monetário.');
    expect(t).not.toMatch(/\bcesta\b/);
  });
});

// ── O cubo produto × UF da cesta: a caminho, falhou (v1.108.2) ───────────────────────────
describe('ViewOverview — the basket’s product × UF cube on its way or failed', () => {
  const renderWith = (extra) => {
    stubGlobals({ ...FIXTURE, ...extra });
    window.LoadErrorNote = ({ error }) => (error ? <div className="load-err" role="alert">{String(error)}</div> : null);
    // The overline is how a card is found below; the default stub drops it.
    window.SectionHeader = ({ overline, title, action }) => (
      <div className="sh">
        <span className="sh-ov">{overline}</span>
        <span className="sh-title">{title}</span>
        <span className="sh-action">{action}</span>
      </div>
    );
    window.BrazilTileMap = () => <div className="tilemap" />;
    return render(
      <ViewOverview families={['mass']} summary={{}} database="ibge_pevs" conventions={{}} />,
    ).container;
  };
  afterEach(() => { delete window.LoadErrorNote; });

  it('failed beside a UF subset: the value is "—" with the reason, never "…" for good', () => {
    const c = renderWith({ geoComboPending: false, geoComboLoadError: 'HTTP 503' });
    const valor = [...c.querySelectorAll('.kpi')].find((k) => /Valor total/.test(k.textContent));
    expect(valor.querySelector('.kpi-value').textContent).toBe('—');
    expect(valor.querySelector('.kpi-sub').textContent).toBe('produto × UF não carregado');
    expect(c.querySelector('.load-err').textContent).toBe('HTTP 503');
    expect(c.textContent).not.toMatch(/[Cc]ruzando/);
  });

  // v1.108.26: the basket's UF grid is EMPTY until its cube lands, or after it failed. Until
  // then the tiles drew the snapshot's all-products grid under a note ("O mapa reflete todos os
  // produtos"): PAM's açaí × AP + RS read RS at R$ 51 bi for 5 to 15 s (prod, 2026-11-28).
  const cartao = (c, overline) => [...c.querySelectorAll('.card')]
    .find((k) => (k.querySelector('.sh-ov') || {}).textContent?.startsWith(overline));

  it('the map waits while the basket’s UF grid is on its way, and says it failed after', () => {
    let c = renderWith({ basketGridPending: true, ufData: [] });
    let mapa = cartao(c, 'Distribuição geográfica');
    expect(mapa.querySelector('.tilemap')).toBeNull();
    expect(mapa.textContent).toContain('Carregando a distribuição por UF da cesta selecionada…');
    expect(mapa.querySelector('.sh-action').textContent).toBe('…');
    // The title names no metric: which one the map draws is read off the rows it waits for.
    expect(mapa.querySelector('.sh-title').textContent).toBe('Mapa por UF');
    expect(c.textContent).not.toContain('todos os produtos');
    cleanup();
    c = renderWith({ basketGeoLoadError: 'HTTP 503', ufData: [] });
    mapa = cartao(c, 'Distribuição geográfica');
    expect(mapa.querySelector('.tilemap')).toBeNull();
    expect(mapa.textContent).toContain('Não foi possível carregar a distribuição por UF da cesta selecionada.');
    expect(mapa.querySelector('.sh-action').textContent).toBe('—');
    expect(c.textContent).not.toMatch(/ainda está carregando|todos os produtos/);
  });

  it('control: with the basket’s grid here, the tiles draw it and name the 3 largest', () => {
    const c = renderWith({});
    const mapa = cartao(c, 'Distribuição geográfica');
    expect(mapa.querySelector('.tilemap')).not.toBeNull();
    expect(mapa.querySelector('.sh-title').textContent).toContain('por UF ·');
  });
});

// ── Under a subset of UFs, the composition is the UFs' (v1.108.3) ────────────────────────
// Measured on prod 2026-11-18 (PPM, Pará): the donut sliced BRAZIL's latest year under a
// "1 UF" chip. applyFilters now hands the UFs' own slices; while their read is on its way, or
// after it failed, it hands none, and the card says which instead of "nenhum produto".
describe('ViewOverview — under a UF subset the composition is the UFs’ own', () => {
  const PARA = [{ code: 'L', name: 'Leite', share: 0.9 }, { code: 'O', name: 'Ovos de galinha', share: 0.1 }];
  const UF = { productUfRequested: true, productUfLoading: false, productUfLoadError: null, productUfUnavailable: false };
  const cartao = (c, overline) => [...c.querySelectorAll('.card')]
    .find((k) => (k.querySelector('.sh-ov') || {}).textContent?.startsWith(overline));
  const renderWith = (extra) => {
    stubGlobals({ ...FIXTURE, ...UF, ...extra });
    window.SectionHeader = ({ overline, title, action }) => (
      <div className="sh">
        <span className="sh-ov">{overline}</span>
        <span className="sh-title">{title}</span>
        <span className="sh-action">{action}</span>
      </div>
    );
    window.NotApplicableNote = ({ note }) => {
      const m = note ? Object.values(note).filter(Boolean) : [];
      return m.length ? <div className="na-note">{m.join(' ')}</div> : null;
    };
    return render(
      <ViewOverview families={['mass']} summary={{ states: ['PA'] }} database="ibge_ppm" conventions={{}} />,
    ).container;
  };
  afterEach(() => { delete window.NotApplicableNote; });

  it('resolved: the slices are the UFs’, with no note', () => {
    const c = renderWith({ topProducts: PARA });
    expect(cartao(c, 'Composição').querySelector('.donut').getAttribute('data-rotulos')).toBe('Leite|Ovos de galinha');
    expect(cartao(c, 'Composição').querySelector('.na-note')).toBeNull();
  });

  it('on its way: no donut, and the card says it is loading — not "nenhum produto"', () => {
    const c = renderWith({ topProducts: [], productUfLoading: true });
    const card = cartao(c, 'Composição');
    expect(card.querySelector('.donut')).toBeNull();
    expect(card.textContent).toContain('Carregando as séries por produto das UFs escolhidas…');
    expect(card.textContent).not.toMatch(/Nenhum produto|não têm valor/);
  });

  it('failed: no donut, and the card says it failed — never "still loading"', () => {
    const c = renderWith({ topProducts: [], productUfLoadError: 'HTTP 503' });
    const card = cartao(c, 'Composição');
    expect(card.querySelector('.donut')).toBeNull();
    expect(card.textContent).toContain('Não foi possível carregar as séries por produto das UFs escolhidas');
    expect(card.textContent).not.toMatch(/Carregando/);
  });

  it('a banco without series by UF: the national slices, and a note saying they are national', () => {
    const c = renderWith({ topProducts: PARA, productUfUnavailable: true });
    const card = cartao(c, 'Composição');
    expect(card.querySelector('.donut')).not.toBeNull();
    expect(card.querySelector('.na-note').textContent)
      .toContain('As séries por produto deste banco existem só para o Brasil inteiro');
  });

  it('a product at value zero is no slice, and is named under the donut (v1.108.24)', () => {
    // PAM, açaí + soja × RS (measured 2026-11-28): RS records açaí at R$ 0, and the donut
    // read "Soja (em grão) 100% · Açaí 0%", a part of a total it adds nothing to.
    const linhas = [
      { code: '40124', name: 'Soja (em grão)', value: 51 },
      { code: '45982', name: 'Açaí', value: 0 },
    ];
    const c = renderWith({
      topProducts: window.compositionSlices(linhas),
      topProductsZero: window.compositionZeros(linhas),
    });
    const card = cartao(c, 'Composição');
    expect(card.querySelector('.donut').getAttribute('data-rotulos')).toBe('Soja (em grão)');
    expect(card.textContent).toContain('Valor zero em 2020: Açaí. A fonte o registra nesse ano com valor zero, '
      + 'por isso não entra na composição.');
  });

  it('control: with no product at zero, no list is drawn', () => {
    const c = renderWith({ topProducts: PARA, topProductsZero: [] });
    expect(cartao(c, 'Composição').textContent).not.toContain('Valor zero');
  });

  it('resolved and empty: the UFs record none of the basket — said as such', () => {
    // No product has a point in the window, so applyFilters chooses no composition year.
    const c = renderWith({ topProducts: [], compositionYear: null });
    expect(cartao(c, 'Composição').textContent)
      .toContain('Os produtos selecionados não têm valor registrado nas UFs escolhidas no período.');
  });

  it('no UF subset: the national composition, no note', () => {
    const c = renderWith({ topProducts: PARA, productUfRequested: false });
    expect(cartao(c, 'Composição').querySelector('.donut')).not.toBeNull();
    expect(cartao(c, 'Composição').querySelector('.na-note')).toBeNull();
  });

  // The flag counts are the banco's whole collection under any filter, like the KPI beside
  // them ("acervo do banco"). The overline said "agregado", which under a UF chip read as
  // "summed over my selection".
  it('the quality card names its scope: the banco’s collection, not the selection', () => {
    const c = renderWith({ topProducts: PARA });
    const card = cartao(c, 'Qualidade dos dados');
    expect(card.querySelector('.sh-ov').textContent).toBe('Qualidade dos dados · acervo do banco');
    expect(card.querySelector('.sh-title').textContent).toMatch(/^Cobertura geográfica da seleção: /);
    expect(c.textContent).not.toContain('agregado');
  });
});

// ── "3 maiores" names only UFs that produced (v1.108.22) ──────────────────────────────────
// PAM publishes a zeroed row for every município, so a UF that never grew the basket still has
// a row at zero. The caption sorted every row and named it: açaí × RS over 1974–2025 read
// "3 maiores: RS" with RS at R$ 0 in every year. A UF at zero, or with no figure, is no producer.
describe('ViewOverview — "3 maiores" names only UFs that produced', () => {
  const legenda = (c, titulo) => {
    const sh = [...c.querySelectorAll('.sh')]
      .find((k) => k.querySelector('.sh-title').textContent === titulo);
    return sh && sh.querySelector('.sh-action').textContent;
  };
  // `ufData` last: `withCounts` spreads the whole FIXTURE, whose single PA row would win.
  const renderWith = (ufData, extra = {}, families = ['mass']) => {
    stubGlobals({ ...FIXTURE, ...extra, ufData, ufDataFull: ufData });
    return render(
      <ViewOverview families={families} summary={{}} database="ibge_pam" conventions={{}} />,
    ).container;
  };
  afterEach(() => { delete window.countQtyMul; });

  it('the only UF in the selection is at R$ 0: no UF is named, the caption says "—"', () => {
    const c = renderWith([{ uf: 'RS', value: 0, real: true }]);
    expect(legenda(c, 'Valor por UF · R$')).toBe('—');
  });

  it('UFs at zero or with no figure are skipped, and the producers keep their order', () => {
    const c = renderWith([
      { uf: 'RS', value: 0, real: true },
      { uf: 'MT', value: 10, real: true },
      { uf: 'GO', value: null, real: true },
      { uf: 'SP', value: 5, real: true },
      { uf: 'PR', value: undefined, real: true },
    ]);
    expect(legenda(c, 'Valor por UF · R$')).toBe('3 maiores: MT · SP');
  });

  it('counter-proof: with four producers, the three largest are named', () => {
    const c = renderWith([
      { uf: 'PA', value: 7, real: true }, { uf: 'AM', value: 3, real: true },
      { uf: 'AP', value: 9, real: true }, { uf: 'MA', value: 1, real: true },
    ]);
    expect(legenda(c, 'Valor por UF · R$')).toBe('3 maiores: AP · PA · AM');
  });

  it('on a count, a UF whose herd is zero is not named either', () => {
    window.countQtyMul = () => 1e6; // mi un → un, the convention's 'un'
    const c = renderWith(
      [
        { uf: 'MT', value: 0, real: true, q_count_stock: 0 },
        { uf: 'GO', value: 0, real: true, q_count_stock: 12 },
      ],
      {
        ...withCounts([BOVINO]),
        ts: [{ y: 2019, v: 0, q_count_stock: 12 }, { y: 2020, v: 0, q_count_stock: 12 }],
      },
      ['count'],
    );
    expect(legenda(c, 'Efetivo por UF · cabeças')).toBe('3 maiores: GO');
  });
});

// ── The composition is ONE year, and names every product it leaves out (v1.108.25) ────────
// applyFilters took each product's LAST point in the window, so the slices could mix years
// under a card labelled with the window's end, and a product with no point in the year, or
// with no value in the convention, left the card unnamed (the Notas of v1.108.24).
describe('ViewOverview — the composition is one year, and names what it leaves out (v1.108.25)', () => {
  const cartao = (c) => [...c.querySelectorAll('.card')]
    .find((k) => (k.querySelector('.sh-ov') || {}).textContent?.startsWith('Composição'));
  const rotulo = (c) => cartao(c).querySelector('.sh-ov').textContent;
  const FORA = { zero: [], semValor: [], semDado: [], rebanho: [] };
  const renderWith = (extra, database = 'ibge_pam', meta = null, summary = {}) => {
    stubGlobals({ ...FIXTURE, ...extra });
    // stubGlobals installs a dataStore with no meta; a test that needs a partial year says so.
    if (meta) window.dataStore = { meta: () => meta };
    window.SectionHeader = ({ overline, title, action }) => (
      <div className="sh">
        <span className="sh-ov">{overline}</span>
        <span className="sh-title">{title}</span>
        <span className="sh-action">{action}</span>
      </div>
    );
    return render(
      <ViewOverview families={['mass']} summary={summary} database={database} conventions={{}} />,
    ).container;
  };

  it('the card names the composition’s year, not the window’s end', () => {
    // PAM over 2020–2026: the composition is of 2025, the latest year with data.
    const c = renderWith({ yearEnd: 2026, compositionYear: 2025 });
    expect(rotulo(c)).toBe('Composição · 2025');
  });

  it('a partial composition year is marked, as the map and the series mark it', () => {
    const c = renderWith({ yearEnd: 2026, compositionYear: 2026 }, 'mdic_comex',
      { latest: { yearComplete: false, completeYear: 2025, monthsInLatestYear: 8 } });
    expect(rotulo(c)).toBe('Composição · 2026 (parcial)');
  });

  it('every product left out is named, each with its own reason', () => {
    const c = renderWith({
      selectedProducts: ['P1', 'P2', 'P3', 'P4'],
      topProducts: [{ code: 'P1', name: 'Soja (em grão)', share: 1 }],
      topProductsLeftOut: {
        ...FORA,
        zero: [{ code: 'P2', name: 'Açaí', value: 0 }],
        semValor: [{ code: 'P3', name: 'Milho (em grão)', value: null }],
        semDado: [{ code: 'P4', name: 'Juta (fibra)', value: null }],
      },
    });
    const t = cartao(c).textContent;
    expect(t).toContain('Valor zero em 2020: Açaí. A fonte o registra nesse ano com valor zero, '
      + 'por isso não entra na composição.');
    expect(t).toContain('Sem valor nesta convenção: Milho (em grão). Não tem valor nesta convenção em 2020, '
      + 'por isso não entra na composição.');
    expect(t).toContain('Sem dado em 2020: Juta (fibra). A fonte não traz esse produto nesse ano, '
      + 'por isso não entra na composição.');
  });

  // COMEX, with a basket: a code with no row in the composition's year, inside its period, is at
  // the rule's zero. It was named under "Valor zero", whose sentence says the source registers
  // it that year with value zero, and the source has no row of it. Import, 2026, the agrupamento
  // castanha-de-caju: 08013100 with no operation, 08013200 a slice (measured 2026-12-12).
  it('a product at COMEX\'s rule zero: no operation in the year, never "a fonte o registra"', () => {
    const c = renderWith({
      topProducts: [{ code: '08013200', name: 'Castanha de caju, sem casca', share: 1 }],
      topProductsLeftOut: {
        ...FORA,
        semOperacao: [{ code: '08013100', name: 'Castanha de caju, com casca', value: 0, noRow: true }],
      },
    }, 'mdic_comex');
    const t = cartao(c).textContent;
    expect(t).toContain('Nenhuma operação registrada em 2020: Castanha de caju, com casca. A fonte '
      + 'registra toda operação, e não há operação dele nesse ano. O valor é zero, por isso não entra '
      + 'na composição.');
    expect(t).not.toContain('Valor zero');
  });

  it('under a UF subset the sentence names the place, and a year with no slice reads zero', () => {
    const c = renderWith({
      productUfRequested: true,
      topProducts: [],
      topProductsLeftOut: {
        ...FORA,
        zero: [{ code: 'C', name: 'Coco', value: 0 }],
        semOperacao: [
          { code: 'A', name: 'Cupuaçu', value: 0, noRow: true },
          { code: 'B', name: 'Açaí', value: 0, noRow: true },
        ],
      },
    }, 'mdic_comex', null, { states: ['BA', 'ES'] });
    const t = cartao(c).textContent;
    expect(t).toContain('Nenhum produto da cesta tem valor acima de zero em 2020.');
    expect(t).toContain('Valor zero em 2020: Coco. A fonte o registra nesse ano com valor zero, '
      + 'por isso não entra na composição.');
    expect(t).toContain('Nenhuma operação registrada em 2020: Açaí, Cupuaçu. A fonte registra toda '
      + 'operação, e não há operação deles nas UFs escolhidas nesse ano. O valor é zero, por isso não '
      + 'entram na composição.');
  });

  it('one UF chosen: the sentence says "na UF escolhida", never UFs nobody chose', () => {
    const c = renderWith({
      productUfRequested: true,
      topProductsLeftOut: { ...FORA, semOperacao: [{ code: 'A', name: 'Cupuaçu', value: 0, noRow: true }] },
    }, 'mdic_comex', null, { states: ['ES'] });
    expect(cartao(c).textContent).toContain('Nenhuma operação registrada em 2020: Cupuaçu. A fonte '
      + 'registra toda operação, e não há operação dele na UF escolhida nesse ano.');
  });

  it('every product at the rule\'s zero: the year still reads zero, never "sem valor"', () => {
    const c = renderWith({
      topProducts: [],
      topProductsLeftOut: { ...FORA, semOperacao: [{ code: 'A', name: 'Cupuaçu', value: 0, noRow: true }] },
    }, 'mdic_comex');
    expect(cartao(c).textContent).toContain('Nenhum produto da cesta tem valor acima de zero em 2020.');
    expect(cartao(c).textContent).not.toContain('na convenção escolhida');
  });

  it('the rules agree in number with the names', () => {
    const c = renderWith({
      topProductsLeftOut: {
        ...FORA,
        semValor: [{ code: 'A', name: 'Milho (em grão)', value: null }, { code: 'B', name: 'Arroz (em casca)', value: null }],
        semDado: [{ code: 'C', name: 'Juta (fibra)', value: null }, { code: 'D', name: 'Rami (fibra)', value: null }],
      },
    });
    const t = cartao(c).textContent;
    expect(t).toContain('Sem valor nesta convenção: Arroz (em casca), Milho (em grão). Não têm valor nesta '
      + 'convenção em 2020, por isso não entram na composição.');
    expect(t).toContain('Sem dado em 2020: Juta (fibra), Rami (fibra). A fonte não traz esses produtos nesse ano, '
      + 'por isso não entram na composição.');
  });

  it('a herd in the basket is named as a herd, never as a product this convention cannot value', () => {
    const c = renderWith({
      topProductsLeftOut: { ...FORA, rebanho: [{ code: '2670', name: 'Bovino', value: null }] },
    });
    const t = cartao(c).textContent;
    expect(t).toContain('Efetivo de rebanho: Bovino. O efetivo é um estoque, sem valor monetário, '
      + 'e não entra na composição.');
    expect(t).not.toContain('Sem valor nesta convenção');
  });

  it('a basket of herds only: the sentence says so, and the card names no year', () => {
    const c = renderWith({
      selectedProducts: ['2670'], topProducts: [], compositionYear: null,
      topProductsLeftOut: { ...FORA, rebanho: [{ code: '2670', name: 'Bovino', value: null }] },
    });
    expect(rotulo(c)).toBe('Composição');
    expect(cartao(c).textContent).toContain('A cesta só tem efetivo de rebanho, que não tem valor monetário.');
  });

  it('a year with no slice: a sentence instead of the donut, and the lists say why', () => {
    const c = renderWith({
      topProducts: [],
      topProductsLeftOut: { ...FORA, semValor: [{ code: 'P3', name: 'Milho (em grão)', value: null }] },
    });
    expect(cartao(c).querySelector('.donut')).toBeNull();
    expect(cartao(c).textContent).toContain('Nenhum produto da cesta tem valor em 2020 na convenção escolhida.');
    expect(cartao(c).textContent).toContain('Sem valor nesta convenção: Milho (em grão).');
  });

  it('no product of value has a point in the window: no year, and the period’s sentence', () => {
    const c = renderWith({
      topProducts: [], compositionYear: null,
      topProductsLeftOut: { ...FORA, semDado: [{ code: 'P1', name: 'Soja (em grão)', value: null }] },
    });
    expect(rotulo(c)).toBe('Composição');
    expect(cartao(c).textContent).toContain('Os produtos selecionados não têm valor registrado no período.');
    expect(cartao(c).textContent).not.toContain('Sem dado');
  });

  // With no basket the composition's products are the banco's. Until 2026-12-12 these sentences
  // still named a basket ("Nenhum produto da cesta…", "Os produtos selecionados…") nobody chose.
  it.each([
    ['every product at zero in the year', 'mdic_comex',
      { topProducts: [], topProductsLeftOut: { ...FORA, semOperacao: [{ code: 'A', name: 'Cupuaçu', value: 0, noRow: true }] } },
      'Nenhum produto tem valor acima de zero em 2020.'],
    ['no product with value in the convention', 'ibge_pam',
      { topProducts: [], topProductsLeftOut: { ...FORA, semValor: [{ code: 'P3', name: 'Milho (em grão)', value: null }] } },
      'Nenhum produto tem valor em 2020 na convenção escolhida.'],
    ['no product of value in the window', 'ibge_pam',
      { topProducts: [], compositionYear: null, topProductsLeftOut: { ...FORA, semDado: [{ code: 'P1', name: 'Soja (em grão)', value: null }] } },
      'Os produtos do banco não têm valor registrado no período.'],
  ])('with no basket, %s: the sentence names no basket', (_caso, database, extra, frase) => {
    const t = cartao(renderWith({ ...extra, basketNarrows: false }, database)).textContent;
    expect(t).toContain(frase);
    expect(t).not.toMatch(/\bcesta\b|selecionados/);
  });
});

// PEVS in production (serving_quality_by_source, 2026-11-29), in the order the server
// returns it. Four tags have fewer than 500 rows and less than 0,05%, and the card wrote them as
// "0k 0,0%", as if they had none.
const PEVS_QUALIDADE = [
  { id: 'UNSCORED', label: 'Sem base para avaliar', color: 'var(--fg-4)', count: 1069068, share: 0.77288859, valueShare: 0.0032182 },
  { id: 'OK', label: 'Sem ressalva', color: 'var(--ok)', count: 312426, share: 0.2258701, valueShare: 0.72719194 },
  { id: 'OUTLIER_VALUE', label: 'Valor muito alto', color: 'var(--viz-5)', count: 1379, share: 0.00099696, valueShare: 0.26302631 },
  { id: 'OUTLIER_QUANTITY', label: 'Quantidade muito alta', color: 'var(--viz-3)', count: 224, share: 0.00016194, valueShare: 0.00517319 },
  { id: 'ISOLATED_SPIKE', label: 'Pico num único ano', color: 'var(--viz-1)', count: 87, share: 0.0000629, valueShare: 0.00111005 },
  { id: 'PROBLEMATIC_VALUE', label: 'Valor provavelmente errado', color: 'var(--err)', count: 17, share: 0.00001229, valueShare: 0.0002755 },
  { id: 'PROBLEMATIC_QUANTITY', label: 'Quantidade provavelmente errada', color: 'var(--viz-9)', count: 10, share: 0.00000723, valueShare: 0.00000481 },
];
const abrirQualidade = (flags) => {
  stubGlobals({ ...FIXTURE, qualityFlags: flags });
  window.fmtPct = REAL_FMT_PCT;
  return render(<ViewOverview families={['mass']} summary={{}} database="ibge_pevs" conventions={{}} />).container;
};
const linhasDoCartao = (c) => [...c.querySelectorAll('.qa-row')].map((r) => [
  r.querySelector('.qa-label').textContent,
  r.querySelector('.qa-count').textContent,
  r.querySelector('.qa-share').textContent,
]);
const subDoIndicador = (c) => [...c.querySelectorAll('.kpi')]
  .find((e) => /examinadas sem ressalva/i.test(e.textContent))
  .querySelector('.kpi-sub').textContent;

describe('ViewOverview — o cartão de qualidade não arredonda uma marca para zero (v1.108.28)', () => {
  it('uma marca com poucas linhas escreve a contagem inteira e um algarismo da participação', () => {
    const linhas = linhasDoCartao(abrirQualidade(PEVS_QUALIDADE));
    expect(linhas.slice(3)).toEqual([
      ['Quantidade muito alta', '224', '0,02%'],
      ['Pico num único ano', '87', '0,006%'],
      ['Valor provavelmente errado', '17', '0,001%'],
      ['Quantidade provavelmente errada', '10', '0,0007%'],
    ]);
    expect(linhas.map((l) => l[1])).not.toContain('0k');
    expect(linhas.map((l) => l[2])).not.toContain('0,0%');
  });

  it('as marcas grandes seguem compactas, no contador do painel ("mil", "mi"), e não em "k"', () => {
    const linhas = linhasDoCartao(abrirQualidade(PEVS_QUALIDADE));
    expect(linhas.slice(0, 3)).toEqual([
      ['Sem base para avaliar', '1,1 mi', '77,3%'],
      ['Sem ressalva', '312 mil', '22,6%'],
      ['Valor muito alto', '1 mil', '0,10%'],
    ]);
  });

  it('uma contagem ausente escreve "—", nem "NaNk" nem zero', () => {
    const [linha] = linhasDoCartao(abrirQualidade([
      { id: 'OK', label: 'Sem ressalva', color: 'var(--ok)', count: undefined, share: 1, valueShare: 1 },
    ]));
    expect(linha).toEqual(['Sem ressalva', '—', '100,0%']);
  });

  it('o indicador conta as linhas como o cartão: "312 mil linhas", não "0,3 mi linhas"', () => {
    expect(subDoIndicador(abrirQualidade(PEVS_QUALIDADE))).toBe(
      '312 mil linhas · acervo do banco · 99,7% do valor examinado · 77,3% das linhas sem base para avaliar');
  });

  it('o valor examinado abaixo do todo não fecha em "100,0%"', () => {
    const sub = subDoIndicador(abrirQualidade([
      { id: 'UNSCORED', label: 'Sem base para avaliar', color: 'var(--fg-4)', count: 600000, share: 0.6, valueShare: 0.00038 },
      { id: 'OK', label: 'Sem ressalva', color: 'var(--ok)', count: 400000, share: 0.4, valueShare: 0.99962 },
    ]));
    expect(sub).toContain('99,96% do valor examinado');
    expect(sub).not.toContain('100,0%');
  });

  it('controle: com todo o valor examinado, o indicador diz "100,0%"', () => {
    const sub = subDoIndicador(abrirQualidade([
      { id: 'UNSCORED', label: 'Sem base para avaliar', color: 'var(--fg-4)', count: 600000, share: 0.6, valueShare: 0 },
      { id: 'OK', label: 'Sem ressalva', color: 'var(--ok)', count: 400000, share: 0.4, valueShare: 1 },
    ]));
    expect(sub).toContain('100,0% do valor examinado');
  });

  it('uma parcela pequena sem base para avaliar guarda o algarismo: "0,03%", não "0,0%"', () => {
    const sub = subDoIndicador(abrirQualidade([
      { id: 'OK', label: 'Sem ressalva', color: 'var(--ok)', count: 2999100, share: 0.9997, valueShare: 0.9999 },
      { id: 'UNSCORED', label: 'Sem base para avaliar', color: 'var(--fg-4)', count: 900, share: 0.0003, valueShare: 0.0001 },
    ]));
    expect(sub).toBe(
      '3,0 mi linhas · acervo do banco · 99,99% do valor examinado · 0,03% das linhas sem base para avaliar');
  });
});
