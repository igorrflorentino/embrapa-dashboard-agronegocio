// ViewTerritoryProfile.cov.test.jsx — the raio-x of ONE território.
//
// The behaviours worth pinning are the honesty ones, because they are the ones that
// look fine while being wrong:
//   - share/rank are computed over the SELECTED WINDOW, not one latest year (the
//     chart beside them spans the window; two questions under one label is the bug);
//   - the national denominator deliberately ignores an active UF filter, else the
//     share of a filtered-to-one-state view would always read 100%;
//   - a banco with only UF grain SAYS so instead of silently offering no município;
//   - a município reading does not borrow the state's share/rank without saying so.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';

// The REAL fmtPct (data.js, loaded by vitest.setup.js), kept before stubGlobals replaces it:
// the share test of v1.108.24 reads the digits it prints.
const REAL_FMT_PCT = window.fmtPct;

// The REAL origin registry + `labelProductRows`. Stubbing it would make the test agree with
// a rule the product does not have — and the rule here is precisely which label each bar takes.
import './filtersSchema.js';
// The REAL period/price-base helpers (periodoDaSoma, mesBase, PriceBaseSkewNote): the screen
// text under test is theirs, and a stub would agree with whatever the view passed it.
import './MonetaryNotes.jsx';
// Same reason for the two atoms the composition card states with. NotApplicableNote was
// stubbed with a `children` signature the real atom does not have (it reads a `note`
// OBJECT), so the screen passed its UF-only notice as children, the stub drew it, the
// test passed — and production drew nothing. stubGlobals below overrides the OTHER atoms
// of Atoms.jsx, never this one.
import './Atoms.jsx';
import './CollapsingNameList.jsx';

// The shell the real producers return (data/producers.js · productBreakdownOf).
const MEDIDO = (products) => ({ products, loading: false, unavailable: false, loadError: null });

function stubGlobals(filtered, opts = {}) {
  window.applyFilters = () => filtered;
  window.DEFAULT_CONVENTIONS = { currency: 'BRL', correction: 'IPCA' };
  window.CURRENCY_FX = { BRL: { symbol: 'R$' }, USD: { symbol: 'US$' } };
  window.conventionMonetaryLabel = () => 'R$';
  window.convFactor = () => 1;
  window.scaleSeries = (data, _max, _conv, _key, label) => ({ data, label });
  window.formatValue = (v) => `val:${Math.round(v)}`;
  window.fmtSigned = () => '+0%';
  // Mirrors the real data.js contract: takes a FRACTION, multiplies by 100.
  window.fmtPct = (x) => `${((x || 0) * 100).toFixed(1)}%`;
  window.geoLevelFor = () => opts.geoLevel || 'municipio';
  window.selectedSingleUf = (s) => (s && s.states && s.states.length === 1 ? s.states[0] : null);
  // The município loaders return their read's STATE (v1.108.1). `mesh: null` is the IBGE
  // mesh still on its way, `meshError` one that failed; omitted, it is an empty mesh.
  // `municipioYearly` gives the cube's rows (null = still on its way), `muniError` a cube
  // that failed, and `muniBase` its price base — from the same response, as in production.
  const meshList = 'mesh' in opts ? opts.mesh : [];
  window.geoMeshState = () => (opts.meshError
    ? { municipios: null, loading: false, loadError: opts.meshError }
    : { municipios: meshList, loading: meshList == null, loadError: null });
  window.geoMesh = () => window.geoMeshState().municipios;
  const rowsOf = opts.municipioYearly || (() => []);
  window.municipioYearly = (...args) => {
    if (opts.muniError) return { rows: null, priceBase: null, loading: false, loadError: opts.muniError };
    const rows = rowsOf(...args);
    return {
      rows, priceBase: rows && opts.muniBase ? opts.muniBase(...args) : null,
      loading: rows == null, loadError: null,
    };
  };
  window.productsByUf = opts.productsByUf || (() => MEDIDO([]));
  window.productsByMunicipio = opts.productsByMunicipio || (() => MEDIDO([]));

  window.Icon = () => null;   // the real NotApplicableNote draws one
  window.EmptyCard = ({ children }) => <div className="empty-card">{children}</div>;
  window.LoadErrorNote = ({ error }) => (error ? <div className="load-err" /> : null);
  window.KpiCardSpark = ({ label, value, sub }) => (
    <div className="kpi"><span className="kpi-label">{label}</span>
      <span className="kpi-value">{value}</span><span className="kpi-sub">{sub}</span></div>
  );
  window.SectionHeader = ({ title, overline }) => (
    <div className="sh"><span className="sh-overline">{overline}</span>
      <span className="sh-title">{title}</span></div>
  );
  window.LineChart = (props) => <div className="line-chart" data-points={(props.data || []).length} />;
  window.BarChart = (props) => (
    <div className="bar-chart" data-points={(props.data || []).length}
         data-first={(props.data || [])[0] ? props.data[0].name : ''}
         // The CATEGORIES that reach the chart: what Plotly merges when they repeat,
         // and exactly what the blurred-bars defect corrupted.
         data-cats={(props.data || []).map((d) => d.uf || d.name).join('|')} />
  );
}

// PA dominates the window; SP is second. Deliberately NOT flat across years, so a
// latest-year shortcut would produce a DIFFERENT share than the window total.
const BASE = {
  yearStart: 2019,
  yearEnd: 2021,
  ufDataFull: [
    { uf: 'PA', name: 'Pará' },
    { uf: 'SP', name: 'São Paulo' },
  ],
  ufYearlySeries: [
    { year: 2019, uf: 'PA', value: 100 },
    { year: 2020, uf: 'PA', value: 200 },
    { year: 2021, uf: 'PA', value: 300 },   // PA window total = 600
    { year: 2019, uf: 'SP', value: 100 },
    { year: 2020, uf: 'SP', value: 100 },
    { year: 2021, uf: 'SP', value: 200 },   // SP window total = 400
  ],
};

const CONV = { currency: 'BRL', correction: 'IPCA' };
let View;

beforeEach(async () => {
  await import('./ViewTerritoryProfile.jsx');
  View = window.ViewTerritoryProfile;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete window.municipioYearly;
  delete window.productsByMunicipio;
  delete window.productsByUf;
  delete window.geoMesh;
  delete window.geoMeshState;
  delete window.dataStore;
});

const kpi = (c, label) => [...c.querySelectorAll('.kpi')]
  .find((k) => k.querySelector('.kpi-label').textContent.includes(label));

describe('ViewTerritoryProfile — share and rank over the SELECTED window', () => {
  it('computes share from the window total, not from one latest year', () => {
    stubGlobals(BASE);
    const { container } = render(<View summary={{}} database="ibge_pevs" conventions={CONV} />);
    // PA 600 of 1000 = 60,0%. A latest-year shortcut would say 300/500 = 60% by
    // coincidence here, so the fixture's 2020 (200/300 = 66,7%) is what separates them:
    // the assertion below is on the WINDOW figure.
    expect(kpi(container, 'Participação').querySelector('.kpi-value').textContent).toBe('60.0%');
    // And it must name the years it summed, so the number is checkable.
    expect(kpi(container, 'Participação').querySelector('.kpi-sub').textContent)
      .toContain('soma de 2019 a 2021');
  });

  it('ranks by the window total and reports the universe size', () => {
    stubGlobals(BASE);
    const { container } = render(<View summary={{}} database="ibge_pevs" conventions={CONV} />);
    // PA (600) outranks SP (400) → 1º of 2.
    expect(kpi(container, 'Posição').querySelector('.kpi-value').textContent).toBe('1º');
    expect(kpi(container, 'Posição').querySelector('.kpi-sub').textContent).toContain('de 2 UFs');
  });

  it('keeps the national denominator whole under an active UF filter', () => {
    // Filtering to PA must NOT make PA's share 100%: the denominator is every UF in
    // the grid on purpose, which is the only reading of "participação no país".
    stubGlobals(BASE);
    const { container } = render(
      <View summary={{ states: ['PA'] }} database="ibge_pevs" conventions={CONV} />,
    );
    expect(kpi(container, 'Participação').querySelector('.kpi-value').textContent).toBe('60.0%');
  });

  it('seeds the território from a single-UF filter (arriving from a map click)', () => {
    stubGlobals(BASE);
    const { container } = render(
      <View summary={{ states: ['SP'] }} database="ibge_pevs" conventions={CONV} />,
    );
    // SP, not the value-ranked default (PA).
    expect(container.querySelector('.sh-title').textContent).toContain('São Paulo');
    expect(kpi(container, 'Posição').querySelector('.kpi-value').textContent).toBe('2º');
  });
});

describe('ViewTerritoryProfile — declaring what the banco cannot answer', () => {
  it('says a UF-only banco has no município grain, and hides the level toggle', () => {
    stubGlobals(BASE, { geoLevel: 'uf' });
    const { container } = render(<View summary={{}} database="mdic_comex" conventions={CONV} />);
    const nota = container.querySelector('.na-note').textContent;
    expect(nota).toContain('Este banco só tem dados por UF, então não há raio-x municipal aqui.');
    // On this panel "grão" is a product word ("Soja (em grão)"): the data model says what the
    // table HAS ("dados por UF"), the wording decided in #634 (v1.108.39).
    expect(nota).not.toMatch(/grão/);
    // No município option at all — offering one that returns nothing would read as
    // "this state has no municípios producing", which is a different claim.
    expect(container.querySelector('[aria-label="Nível do território"]')).toBeNull();
  });

  it('offers the município level when the banco has that grain', () => {
    stubGlobals(BASE, { mesh: [{ cityCode: '1500107', cityName: 'Abaetetuba', uf: 'PA' }] });
    const { container } = render(<View summary={{}} database="ibge_pevs" conventions={CONV} />);
    expect(container.querySelector('[aria-label="Nível do território"]')).toBeTruthy();
    expect(container.querySelector('.na-note')).toBeNull();
  });
});

describe('ViewTerritoryProfile — the município reading', () => {
  const MESH = [
    { cityCode: '1500107', cityName: 'Abaetetuba', uf: 'PA' },
    { cityCode: '1500206', cityName: 'Acará', uf: 'PA' },
    { cityCode: '3550308', cityName: 'São Paulo', uf: 'SP' },
  ];

  it('draws the city trajectory from the city-scoped cube and names its produtos', () => {
    const municipioYearly = vi.fn(() => [
      { year: 2020, cityCode: '1500107', uf: 'PA', value: 7 },
      { year: 2021, cityCode: '1500107', uf: 'PA', value: 9 },
    ]);
    const productsByMunicipio = vi.fn(() => ({
      products: [{ code: '4403', name: 'Madeira em tora', value: 6 },
                 { code: '0801', name: 'Castanha', value: 3 }],
      loadError: null,
    }));
    stubGlobals(BASE, { mesh: MESH, municipioYearly, productsByMunicipio });
    const { container } = render(<View summary={{}} database="ibge_pevs" conventions={CONV} />);

    fireEvent.click([...container.querySelectorAll('.seg-opt')]
      .find((b) => b.textContent === 'Município'));

    // The cube must be asked for ONE city and the window — the city scope IS the cost
    // control on a direct Gold read, so a call without it would be the expensive bug.
    const [, , cityCodes, years] = municipioYearly.mock.calls.at(-1);
    expect(cityCodes).toEqual(['1500107']);
    expect(years).toEqual([2019, 2021]);
    // The produtos behind the trajectory: the cube alone cannot name them.
    expect(container.querySelector('.bar-chart').getAttribute('data-first')).toBe('Madeira em tora');
    expect(container.querySelector('.line-chart').getAttribute('data-points')).toBe('2');
  });

  it('says share and rank are the UF\'s, so a município never borrows them silently', () => {
    stubGlobals(BASE, { mesh: MESH });
    const { container } = render(<View summary={{}} database="ibge_pevs" conventions={CONV} />);
    fireEvent.click([...container.querySelectorAll('.seg-opt')]
      .find((b) => b.textContent === 'Município'));
    expect(container.textContent).toContain('o denominador');
    expect(container.textContent).toContain('não por município');
  });

  it('surfaces a breakdown load failure instead of an empty-looking place', () => {
    stubGlobals(BASE, {
      mesh: MESH,
      productsByUf: () => ({ products: [], loadError: new Error('500') }),
    });
    const { container } = render(<View summary={{}} database="ibge_pevs" conventions={CONV} />);
    expect(container.querySelector('.load-err')).toBeTruthy();
  });
});

describe('ViewTerritoryProfile — empty state', () => {
  it('asks for a different filter when no território has data', () => {
    stubGlobals({ yearStart: 2019, yearEnd: 2021, ufDataFull: [], ufYearlySeries: [] });
    const { container } = render(<View summary={{}} database="ibge_pevs" conventions={CONV} />);
    expect(container.querySelector('.empty-card').textContent).toContain('Nenhum território');
  });
});

// ── The composição only says "sem produtos" when it MEASURED ─────────────────────────────
// Until v1.107.0 the composition card said "Sem produtos registrados para este território
// na seleção atual." in three situations where nothing had been measured: with the request still on
// its way, with the request failed and — in PAM and PPM by UF — with no reader at all on the server.
describe('ViewTerritoryProfile — a composição só afirma o que mediu', () => {
  const SEM_PRODUTOS = 'Sem produtos registrados';
  const composicao = (c) => [...c.querySelectorAll('.sh')]
    .find((h) => h.textContent.includes('Composição')).parentElement;
  const naoMedido = (c) => {
    expect(composicao(c).textContent).not.toContain(SEM_PRODUTOS);
    expect(composicao(c).querySelector('.bar-chart')).toBeNull();
  };

  it('com o pedido a caminho, diz que está carregando', () => {
    stubGlobals(BASE, {
      productsByUf: () => ({ products: [], loading: true, unavailable: false, loadError: null }),
    });
    const { container } = render(
      <View summary={{ states: ['PA'] }} database="ibge_pam" conventions={CONV} />,
    );
    expect(composicao(container).textContent).toContain('Carregando a composição');
    naoMedido(container);
  });

  it('no nível município, com a malha do IBGE a caminho, também está carregando', () => {
    // Without the mesh there is no city list to ask about; the producer is not even called. Before,
    // that "did not ask" fell into the same "Sem produtos registrados".
    const productsByMunicipio = vi.fn(() => MEDIDO([]));
    stubGlobals(BASE, { mesh: null, productsByMunicipio });
    const { container } = render(<View summary={{}} database="ibge_ppm" conventions={CONV} />);
    fireEvent.click([...container.querySelectorAll('.seg-opt')]
      .find((b) => b.textContent === 'Município'));
    expect(productsByMunicipio).not.toHaveBeenCalled();
    expect(composicao(container).textContent).toContain('Carregando a composição');
    naoMedido(container);
  });

  it('com o pedido falhado, mostra a falha dentro do card', () => {
    stubGlobals(BASE, {
      productsByUf: () => ({ products: [], loading: false, unavailable: false, loadError: 'HTTP 500' }),
    });
    const { container } = render(
      <View summary={{ states: ['PA'] }} database="ibge_ppm" conventions={CONV} />,
    );
    expect(composicao(container).querySelector('.load-err')).toBeTruthy();
    naoMedido(container);
  });

  it('sem leitor para o banco nesse nível, diz que ainda não está disponível', () => {
    stubGlobals(BASE, {
      productsByUf: () => ({ products: [], loading: false, unavailable: true, loadError: null }),
    });
    const { container } = render(
      <View summary={{ states: ['PA'] }} database="ibge_pam" conventions={CONV} />,
    );
    expect(composicao(container).querySelector('.na-note').textContent)
      .toContain('ainda não está disponível para este banco no nível UF');
    naoMedido(container);
  });

  it('só com a resposta medida e vazia diz "sem produtos"', () => {
    stubGlobals(BASE, { productsByUf: () => MEDIDO([]) });
    const { container } = render(
      <View summary={{ states: ['PA'] }} database="ibge_pam" conventions={CONV} />,
    );
    expect(composicao(container).textContent).toContain(SEM_PRODUTOS);
  });

  it('o rebanho do PPM fica fora das barras, nomeado e com o motivo', () => {
    // measure_kind = 'stock': heads, no production value by construction. A zero-size
    // bar would assert a measurement that never happened; making it vanish would be filtering in
    // silence. Naming it is what is left.
    stubGlobals(BASE, {
      productsByUf: () => MEDIDO([
        { code: '2670', name: 'Bovino', tabela: '3939', measure_kind: 'stock', value: null, q_count: 21 },
        { code: '2682', name: 'Leite', tabela: '74', measure_kind: 'flow', value: 9 },
        { code: '2685', name: 'Ovos de galinha', tabela: '74', measure_kind: 'flow', value: 4 },
      ]),
    });
    const { container } = render(
      <View summary={{ states: ['PA'] }} database="ibge_ppm" conventions={CONV} />,
    );
    const card = composicao(container);
    expect(card.querySelector('.bar-chart').getAttribute('data-cats')).toBe('Leite|Ovos de galinha');
    expect(card.textContent).toContain('Efetivo dos rebanhos: Bovino.');
    expect(card.textContent).toContain('perspectiva Rebanho');
    expect(card.textContent).not.toContain(SEM_PRODUTOS);
  });

  it('um produto sem valor nesta convenção é nomeado, não vira barra de zero', () => {
    // PAM in IPCA before 1980: the window's sum is NULL — absence, not zero.
    stubGlobals(BASE, {
      productsByUf: () => MEDIDO([
        { code: '40124', name: 'Soja (em grão)', tabela: '5457', value: null },
        { code: '40122', name: 'Milho (em grão)', tabela: '5457', value: 7 },
      ]),
    });
    const { container } = render(
      <View summary={{ states: ['PA'] }} database="ibge_pam" conventions={CONV} />,
    );
    const card = composicao(container);
    expect(card.querySelector('.bar-chart').getAttribute('data-cats')).toBe('Milho (em grão)');
    expect(card.textContent).toContain('Sem valor nesta convenção: Soja (em grão).');
  });

  it('com só o rebanho na seleção, não desenha gráfico vazio nem diz "sem produtos"', () => {
    // Out of order on purpose: the server orders by value, and the herd has no value —
    // the list arrives in arbitrary order and the screen puts it in alphabetical order.
    stubGlobals(BASE, {
      productsByUf: () => MEDIDO([
        // q_count: the heads the API always sends (serialize_products_by_uf). Without them
        // a herd has no head in the window, and since v1.108.24 it leaves the efetivo.
        { code: '2675', name: 'Suíno', tabela: '3939', measure_kind: 'stock', value: null, q_count: 42 },
        { code: '2670', name: 'Bovino', tabela: '3939', measure_kind: 'stock', value: null, q_count: 21 },
      ]),
    });
    const { container } = render(
      <View summary={{ states: ['PA'] }} database="ibge_ppm" conventions={CONV} />,
    );
    const card = composicao(container);
    expect(card.querySelector('.bar-chart')).toBeNull();
    expect(card.textContent).toContain('Nenhum produto deste território tem valor a mostrar');
    expect(card.textContent).toContain('Efetivo dos rebanhos: Bovino, Suíno.');
    expect(card.textContent).not.toContain(SEM_PRODUTOS);
  });
});

// ── The filter is the UNIVERSE; the picker is the FOCUS inside it ────────────
//
// Shipped the other way round in v1.29.0: the picker listed all 27 UFs regardless of
// the geography filter, so a session filtered to AM+SP cheerfully profiled Pará —
// a displayed value computed over a set the researcher had explicitly excluded.

describe('ViewTerritoryProfile — the picker never leaves the filter', () => {
  it('offers only the UFs the state filter admits', () => {
    stubGlobals(BASE);
    const { container } = render(
      <View summary={{ states: ['SP'] }} database="ibge_pevs" conventions={CONV} />,
    );
    const opts = [...container.querySelector('select[aria-label="UF do território"]').options]
      .map((o) => o.value);
    expect(opts).toEqual(['SP']);          // PA is filtered out and must not be offered
    expect(container.textContent).toContain('São Paulo');
    expect(container.textContent).not.toContain('Pará');
  });

  it('offers the UFs a sub-UF narrowing resolves to, not every UF', () => {
    // A mesorregião/município facet resolves to a city set; the UFs those cities live
    // in are the admitted ones. Without this the picker would jump outside the facet.
    stubGlobals(
      { ...BASE, scopedCityCodes: ['3550308'], subUfActive: true },
      { mesh: [
        { cityCode: '1500107', cityName: 'Abaetetuba', uf: 'PA' },
        { cityCode: '3550308', cityName: 'São Paulo', uf: 'SP' },
      ] },
    );
    const { container } = render(<View summary={{}} database="ibge_pevs" conventions={CONV} />);
    const opts = [...container.querySelector('select[aria-label="UF do território"]').options]
      .map((o) => o.value);
    expect(opts).toEqual(['SP']);
  });

  it('refuses to invent a share when a sub-UF narrowing removes the denominator', () => {
    // ufYearlySeries is a ROLLUP OF THE SELECTED CITIES under a sub-UF facet, so summing
    // it yields the selection's own total. Dividing by that prints ~100% and calls it
    // "participação no país" — a confident wrong number, worse than an honest dash.
    stubGlobals(
      { ...BASE, scopedCityCodes: ['3550308'], subUfActive: true },
      { mesh: [{ cityCode: '3550308', cityName: 'São Paulo', uf: 'SP' }] },
    );
    const { container } = render(<View summary={{}} database="ibge_pevs" conventions={CONV} />);
    expect(kpi(container, 'Participação').querySelector('.kpi-value').textContent).toBe('—');
    expect(kpi(container, 'Participação').querySelector('.kpi-sub').textContent)
      .toContain('indisponível');
    expect(kpi(container, 'Posição').querySelector('.kpi-value').textContent).toBe('—');
  });

  it('ranks within the COUNTRY, not within the filtered subset', () => {
    // "1º de 1 UF na seleção" is honest and useless. The state filter does not narrow
    // ufYearlySeries, so the country-wide ordering stays computable — use it.
    stubGlobals(BASE);
    const { container } = render(
      <View summary={{ states: ['SP'] }} database="ibge_pevs" conventions={CONV} />,
    );
    expect(kpi(container, 'Posição').querySelector('.kpi-value').textContent).toBe('2º');
    expect(kpi(container, 'Posição').querySelector('.kpi-sub').textContent).toContain('de 2 UFs');
  });
});

describe('ViewTerritoryProfile — combining territories', () => {
  it('offers the filter selection as one profileable território, and defaults to it', () => {
    // The researcher asked for that SET, so the set is the honest first answer;
    // drilling into one member is one click away.
    stubGlobals(BASE);
    const { container } = render(
      <View summary={{ states: ['PA', 'SP'] }} database="ibge_pevs" conventions={CONV} />,
    );
    const sel = container.querySelector('select[aria-label="UF do território"]');
    expect([...sel.options].map((o) => o.textContent)).toContain('Seleção atual (2 UFs somadas)');
    expect(sel.value).toBe('__combinado__');
    // The trajectory is the SUM: 200 (2019) + 300 (2020) + 500 (2021) = 3 points.
    expect(container.querySelector('.line-chart').getAttribute('data-points')).toBe('3');
    // A sum of territories has no position in a ranking, and says so.
    expect(kpi(container, 'Posição').querySelector('.kpi-value').textContent).toBe('—');
    expect(kpi(container, 'Posição').querySelector('.kpi-sub').textContent).toContain('não tem posição');
  });

  it('asks the breakdown reader for every UF in the combination at once', () => {
    const productsByUf = vi.fn(() => ({ products: [], loadError: null }));
    stubGlobals(BASE, { productsByUf });
    render(<View summary={{ states: ['PA', 'SP'] }} database="ibge_pevs" conventions={CONV} />);
    // One query over the set — the reader takes an array, so a combination needs no
    // special case and cannot drift from the single-território path.
    expect(productsByUf.mock.calls.at(-1)[1].states).toEqual(['PA', 'SP']);
  });

  it('as duas metades do PEVS viram barras SEPARADAS, não uma barra borrada', () => {
    // The defect: madeira, lenha and carvão exist in both halves with the SAME name, the
    // BarChart uses the name as the category and Plotly merges homonyms into a single position —
    // one bar (the largest) with both labels printed over each other.
    //
    // The assertion is about the CATEGORIES that reach the chart, not about the suffix text:
    // it is the uniqueness Plotly requires, and that is what was broken.
    stubGlobals(BASE, {
      productsByUf: () => ({
        loadError: null,
        products: [
          { code: '3455', name: 'Carvão vegetal', tabela: '291', value: 114564 },
          { code: '3433', name: 'Carvão vegetal', tabela: '289', value: 13745 },
          { code: '3403', name: 'Açaí (fruto)', tabela: '289', value: 1 },
        ],
      }),
    });
    const { container } = render(
      <View summary={{ states: ['PA'] }} database="ibge_pevs" conventions={CONV} />,
    );
    const cats = container.querySelector('.bar-chart').getAttribute('data-cats').split('|');
    expect(new Set(cats).size, `categorias homônimas fundem no gráfico: ${cats}`).toBe(cats.length);
    expect(cats).toEqual([
      'Carvão vegetal · silvicultura',
      'Carvão vegetal · extração',
      'Açaí (fruto)',   // unique name → no suffix
    ]);
  });

  it('does NOT offer a combination when nothing narrows — that would just be Brasil', () => {
    // "Seleção atual (27 UFs)" is the country, which is Visão geral's job. A território
    // profile of the whole country profiles nothing.
    stubGlobals(BASE);
    const { container } = render(<View summary={{}} database="ibge_pevs" conventions={CONV} />);
    const sel = container.querySelector('select[aria-label="UF do território"]');
    expect([...sel.options].map((o) => o.value)).toEqual(['PA', 'SP']);
    expect(sel.value).toBe('PA'); // the value-ranked default, not a combination
  });
});

// ── The trajectory does not drop to zero where the correction does not reach ───────────────
// `(r.value || 0)` summed a year with NO value as zero, and the place's line dropped to
// zero in the years the chosen correction does not cover. And the last year's change, with it
// absent, came out (null − prev) / prev = −100%.
describe('ViewTerritoryProfile — ausência na trajetória e na variação', () => {
  const GAP = {
    ...BASE,
    ufYearlySeries: [
      { year: 2019, uf: 'PA', value: 100 },
      { year: 2020, uf: 'PA', value: 200 },
      { year: 2021, uf: 'PA', value: null },   // the correction does not reach 2021
      { year: 2019, uf: 'SP', value: 100 },
      { year: 2020, uf: 'SP', value: 100 },
      { year: 2021, uf: 'SP', value: null },
    ],
  };

  it('um ano sem valor vira lacuna na linha, não zero', () => {
    stubGlobals(GAP);
    let linha;
    window.LineChart = (props) => { linha = props.data; return <div className="line-chart" />; };
    render(<View summary={{}} database="ibge_pevs" conventions={CONV} />);
    expect(linha.map((d) => [d.y, d.v])).toEqual([[2019, 100e6], [2020, 200e6], [2021, null]]);
  });

  it('o último ano ausente não vira −100%: a variação não tem resposta', () => {
    stubGlobals(GAP);
    window.fmtSigned = (x) => (x == null ? '—' : `${Math.round(x)}%`);
    window.KpiCardSpark = ({ label, value, delta, sub }) => (
      <div className="kpi"><span className="kpi-label">{label}</span>
        <span className="kpi-value">{value}</span><span className="kpi-delta">{delta}</span>
        <span className="kpi-sub">{sub}</span></div>
    );
    const { container } = render(<View summary={{}} database="ibge_pevs" conventions={CONV} />);
    const valor = kpi(container, 'Valor');
    // 2020 has a value and 2021 does not: the previous version published −100% here.
    expect(valor.querySelector('.kpi-delta').textContent).toBe('');   // no change to show
  });
});

// ── The years of each sum and the month of each reading (v1.105.0) ─────────────────────────
// Participação, posição and composição are sums over several years, and the screen did not say which. The
// period comes from the summed rows — the years of the window WITH a value in the convention: a year the
// correction does not reach stays out of the sum, and a label that included it would say it covers it.
describe('ViewTerritoryProfile — os anos de cada soma e o mês de cada leitura (v1.105.0)', () => {
  const MESH = [
    { cityCode: '1500107', cityName: 'Abaetetuba', uf: 'PA' },
    { cityCode: '3550308', cityName: 'São Paulo', uf: 'SP' },
  ];
  // 2018 is in the window, but the correction does not reach it: no UF has a value there.
  const COM_LACUNA = {
    ...BASE,
    yearStart: 2018,
    ufYearlySeries: [
      { year: 2018, uf: 'PA', value: null },
      { year: 2018, uf: 'SP', value: null },
      ...BASE.ufYearlySeries,
    ],
  };
  const OUTUBRO = { column: 'val_real_ipca_brl', month: '2026-10', fxDate: null };
  const sub = (c, label) => kpi(c, label).querySelector('.kpi-sub').textContent;
  const composicao = (c) => [...c.querySelectorAll('.sh-overline')]
    .map((o) => o.textContent).find((t) => t.startsWith('Composição'));
  const municipio = (c) => fireEvent.click([...c.querySelectorAll('.seg-opt')]
    .find((b) => b.textContent === 'Município'));
  const snapshotEm = (pb) => {
    window.dataStore = { get: () => ({ priceBase: pb }), conv: () => CONV };
  };

  it('participação e posição dizem os anos com valor, não a janela pedida', () => {
    stubGlobals(COM_LACUNA);
    const { container } = render(<View summary={{}} database="ibge_pevs" conventions={CONV} />);
    expect(sub(container, 'Participação')).toBe('Pará sobre o total das UFs · soma de 2019 a 2021');
    expect(sub(container, 'Posição')).toBe('de 2 UFs com valor acima de zero · soma de 2019 a 2021');
  });

  it('a composição diz os anos da trajetória do lugar, não os do país', () => {
    // The national grid has a value since 2019 (SP); Pará only since 2020.
    stubGlobals({
      ...BASE,
      ufYearlySeries: BASE.ufYearlySeries.filter((r) => !(r.uf === 'PA' && r.year === 2019)),
    });
    const { container } = render(
      <View summary={{ states: ['PA'] }} database="ibge_pevs" conventions={CONV} />,
    );
    expect(sub(container, 'Posição')).toContain('soma de 2019 a 2021');
    expect(composicao(container)).toBe('Composição · soma de 2020 a 2021');
  });

  it('no nível UF sob recorte sub-UF, a composição (a UF inteira) diz a janela pedida', () => {
    // The trajectory is the sum of the cut municípios; the composition, the whole UF. The years
    // with value of one are not the other's, so only what was asked for holds.
    stubGlobals({ ...COM_LACUNA, subUfActive: true });
    const { container } = render(<View summary={{}} database="ibge_pevs" conventions={CONV} />);
    expect(composicao(container)).toBe('Composição · soma de 2018 a 2021');
  });

  it('no nível município, a composição diz os anos do cubo do lugar', () => {
    stubGlobals(BASE, {
      mesh: MESH,
      municipioYearly: () => [
        { year: 2020, cityCode: '1500107', uf: 'PA', value: 7 },
        { year: 2021, cityCode: '1500107', uf: 'PA', value: 9 },
      ],
    });
    const { container } = render(<View summary={{}} database="ibge_pevs" conventions={CONV} />);
    municipio(container);
    expect(composicao(container)).toBe('Composição · soma de 2020 a 2021');
  });

  it('sem nenhum ano com valor, não afirma período', () => {
    stubGlobals(BASE, { mesh: MESH, municipioYearly: () => [] });
    const { container } = render(<View summary={{}} database="ibge_pevs" conventions={CONV} />);
    municipio(container);
    expect(composicao(container)).toBe('Composição');
  });

  it('avisa quando as leituras desta perspectiva chegam a meses diferentes', () => {
    snapshotEm(OUTUBRO);
    stubGlobals(BASE, {
      mesh: MESH,
      muniBase: () => ({ column: null, month: '2026-11', fxDate: null }),
      productsByMunicipio: () => ({
        products: [{ code: '4403', name: 'Madeira em tora', value: 6 }],
        loadError: null,
        priceBase: { column: null, month: '2026-10', fxDate: null },
      }),
    });
    const { container } = render(<View summary={{}} database="ibge_pevs" conventions={CONV} />);
    municipio(container);
    expect(container.querySelector('.price-base-skew-note').textContent)
      .toContain('a preços de meses diferentes: outubro de 2026 e novembro de 2026.');
  });

  it('com tudo no mesmo mês, nenhum aviso', () => {
    snapshotEm(OUTUBRO);
    stubGlobals(BASE, {
      mesh: MESH,
      muniBase: () => ({ column: null, month: '2026-10', fxDate: null }),
    });
    const { container } = render(<View summary={{}} database="ibge_pevs" conventions={CONV} />);
    municipio(container);
    expect(container.querySelector('.price-base-skew-note')).toBeNull();
  });

  it('não repete o aviso que a tela principal já mostra', () => {
    // The recorte's cube (applyFilters) already diverges from the snapshot: MainScreen warns. This
    // perspectiva, with a reading of its own in a third month, does not warn again.
    snapshotEm(OUTUBRO);
    stubGlobals({ ...BASE, muniPriceBase: { column: null, month: '2026-09', fxDate: null } }, {
      mesh: MESH,
      muniBase: () => ({ column: null, month: '2026-11', fxDate: null }),
    });
    const { container } = render(<View summary={{}} database="ibge_pevs" conventions={CONV} />);
    municipio(container);
    expect(container.querySelector('.price-base-skew-note')).toBeNull();
  });
});

// ── Loading, failed or empty: three different answers (v1.108.1) ────────────────────
// Until v1.108.1 the município cube and the IBGE mesh came back null both in flight and
// after a failure: the trajectory said "Sem série" and the indicators "sem dados" for the
// 1–3 s the cube takes on every change of município, and for good when it failed.
describe('ViewTerritoryProfile — the município read loading, failed or empty', () => {
  const MESH = [
    { cityCode: '1500107', cityName: 'Abaetetuba', uf: 'PA' },
    { cityCode: '1500206', cityName: 'Acará', uf: 'PA' },
  ];
  const open = (opts) => {
    stubGlobals(BASE, opts);
    const { container } = render(<View summary={{}} database="ibge_pevs" conventions={CONV} />);
    fireEvent.click([...container.querySelectorAll('.seg-opt')].find((b) => b.textContent === 'Município'));
    return container;
  };
  const val = (c, label) => kpi(c, label).querySelector('.kpi-value').textContent;
  const sub = (c, label) => kpi(c, label).querySelector('.kpi-sub').textContent;
  const picker = (c) => c.querySelector('select[aria-label="Município do território"]');

  it('while the cube is on its way, the trajectory and its two indicators say "carregando"', () => {
    const c = open({ mesh: MESH, municipioYearly: () => null });
    expect(c.textContent).toContain('Carregando a série…');
    expect(val(c, 'Valor')).toBe('…');
    expect(sub(c, 'Valor')).toBe('carregando a série…');
    expect(sub(c, 'Pico')).toBe('carregando a série…');
    expect(c.textContent).not.toMatch(/Sem série|sem dados/);
    expect(c.querySelector('.load-err')).toBeNull();
  });

  it('a failed cube is named as failed — never "Sem série", never "carregando" for good', () => {
    const c = open({ mesh: MESH, muniError: 'HTTP 503' });
    expect(c.querySelector('.load-err')).not.toBeNull();
    expect(c.querySelector('.line-chart')).toBeNull();
    expect(val(c, 'Valor')).toBe('—');
    expect(sub(c, 'Valor')).toBe('não foi possível carregar a série');
    expect(sub(c, 'Pico')).toBe('não foi possível carregar a série');
    expect(c.textContent).not.toMatch(/Sem série|sem dados|Carregando a série/);
  });

  it('only a cube that answered empty says there is no series', () => {
    const c = open({ mesh: MESH, municipioYearly: () => [] });
    expect(c.textContent).toContain('Sem série para este território na janela selecionada.');
    expect(sub(c, 'Pico')).toBe('sem dados na janela');
    expect(c.textContent).not.toMatch(/Carregando a série|não foi possível/);
  });

  it('a failed IBGE mesh: the picker and the trajectory say it failed', () => {
    const c = open({ meshError: 'HTTP 503' });
    expect(picker(c).textContent).toContain('não foi possível carregar os municípios');
    expect(c.querySelector('.load-err')).not.toBeNull();
    expect(sub(c, 'Valor')).toBe('não foi possível carregar a série');
    expect(c.textContent).not.toMatch(/carregando municípios|Carregando a série/);
    // No município resolved: the place is "—", not "— ·" dangling from a name that never came.
    expect(c.textContent).toContain('Evolução de —');
    expect(c.textContent).not.toContain('— ·');
  });

  it('a mesh on its way: the picker and the trajectory say "carregando"', () => {
    const c = open({ mesh: null });
    expect(picker(c).textContent).toContain('carregando municípios…');
    expect(c.textContent).toContain('Carregando a série…');
    expect(c.querySelector('.load-err')).toBeNull();
    expect(c.textContent).not.toContain('— ·');
  });

  it('counter-proof: a resolved município keeps its "nome · UF" label', () => {
    const c = open({ mesh: MESH, municipioYearly: () => [] });
    expect(c.textContent).toContain('Evolução de Abaetetuba · PA');
  });

  it('a measured empty selection: the picker says there is none', () => {
    const c = open({ mesh: [] });
    expect(picker(c).textContent).toContain('nenhum município na seleção');
    expect(c.textContent).not.toMatch(/carregando municípios|não foi possível carregar os municípios/);
  });
});

describe('ViewTerritoryProfile — at UF level under a sub-UF narrowing', () => {
  const val = (c, label) => kpi(c, label).querySelector('.kpi-value').textContent;
  const sub = (c, label) => kpi(c, label).querySelector('.kpi-sub').textContent;
  const open = (filtered) => {
    stubGlobals(filtered);
    return render(<View summary={{}} database="ibge_pevs" conventions={CONV} />).container;
  };

  it('a narrowing on its way holds every indicator as loading', () => {
    const c = open({ ...BASE, subUfLoading: true, subUfLoadError: null });
    expect(val(c, 'Participação')).toBe('…');
    expect(sub(c, 'Participação')).toBe('carregando o recorte sub-UF…');
    expect(sub(c, 'Posição')).toBe('carregando o recorte sub-UF…');
    expect(sub(c, 'Valor')).toBe('carregando a série…');
    expect(c.textContent).toContain('Carregando a série…');
  });

  it('a failed narrowing says so in every indicator and in the trajectory', () => {
    const c = open({ ...BASE, subUfLoading: false, subUfLoadError: 'HTTP 503' });
    expect(val(c, 'Participação')).toBe('—');
    expect(sub(c, 'Participação')).toBe('indisponível: o recorte sub-UF não carregou');
    expect(sub(c, 'Posição')).toBe('indisponível: o recorte sub-UF não carregou');
    expect(sub(c, 'Valor')).toBe('não foi possível carregar a série');
    expect(c.querySelector('.load-err')).not.toBeNull();
    expect(c.textContent).not.toMatch(/[Cc]arregando/);
  });
});

// v1.108.26: an active basket owns the UF grid too, EMPTY until its cube lands or after it
// failed. The trajectory and the two indicators read off the grid wait, naming the basket's
// read; until then they drew the whole banco's grid under the basket's chip (Notas da v1.108.23).
describe('ViewTerritoryProfile — at UF level under a basket whose UF grid is not here', () => {
  const val = (c, label) => kpi(c, label).querySelector('.kpi-value').textContent;
  const sub = (c, label) => kpi(c, label).querySelector('.kpi-sub').textContent;
  const open = (filtered) => {
    stubGlobals(filtered);
    return render(<View summary={{}} database="ibge_pevs" conventions={CONV} />).container;
  };

  it('on its way: the trajectory and every indicator wait, naming the basket', () => {
    const c = open({ ...BASE, basketGridPending: true, basketGeoLoadError: null });
    expect(val(c, 'Participação')).toBe('…');
    expect(sub(c, 'Participação')).toBe('carregando a cesta por UF…');
    expect(val(c, 'Posição')).toBe('…');
    expect(sub(c, 'Posição')).toBe('carregando a cesta por UF…');
    expect(sub(c, 'Valor')).toBe('carregando a série…');
    expect(c.textContent).toContain('Carregando a série…');
    expect(c.querySelector('.line-chart')).toBeNull();
    expect(c.textContent).not.toContain('sub-UF');
  });

  it('failed: "—", the basket’s own alert, and nothing says it is still coming', () => {
    const c = open({ ...BASE, basketGridPending: false, basketGeoLoadError: 'HTTP 503' });
    expect(val(c, 'Participação')).toBe('—');
    expect(sub(c, 'Participação')).toBe('indisponível: a cesta por UF não carregou');
    expect(sub(c, 'Posição')).toBe('indisponível: a cesta por UF não carregou');
    expect(sub(c, 'Valor')).toBe('não foi possível carregar a série');
    const alerta = c.querySelector('[role="alert"]');
    expect(alerta.textContent).toContain('Não foi possível carregar a distribuição por UF da cesta selecionada.');
    expect(alerta.textContent).toContain('A trajetória, a participação e a posição da UF ficam sem números');
    // The generic note says the values shown "podem estar incompletos": none is shown.
    expect(c.querySelector('.load-err')).toBeNull();
    expect(c.textContent).not.toMatch(/[Cc]arregando|sub-UF/);
  });

  it('control: with the basket’s grid here, the trajectory and the share are measured', () => {
    const c = open({ ...BASE, basketGridPending: false, basketGeoLoadError: null });
    expect(c.querySelector('.line-chart')).not.toBeNull();
    expect(val(c, 'Participação')).not.toMatch(/^(…|—)$/);
    expect(c.querySelector('[role="alert"]')).toBeNull();
  });
});

// A combination is named in the plural, and the verb after it must agree: the composition
// card read "O que 2 municípios selecionados produz" until v1.108.2.
describe('ViewTerritoryProfile — o título da composição concorda com o lugar', () => {
  const MESH = [
    { cityCode: '1500107', cityName: 'Abaetetuba', uf: 'PA' },
    { cityCode: '1500206', cityName: 'Acará', uf: 'PA' },
    { cityCode: '3550308', cityName: 'São Paulo', uf: 'SP' },
  ];
  const tituloComposicao = (c) => [...c.querySelectorAll('.sh-title')]
    .map((e) => e.textContent).find((t) => t.startsWith('O que '));

  it('várias UFs: "produzem"', () => {
    stubGlobals(BASE, { mesh: MESH });
    const { container } = render(<View summary={{ states: ['PA', 'SP'] }} database="ibge_pevs" conventions={CONV} />);
    expect(tituloComposicao(container)).toBe('O que 2 UFs selecionadas produzem');
  });

  it('vários municípios: "produzem"', () => {
    stubGlobals({ ...BASE, scopedCityCodes: ['1500107', '1500206'] }, { mesh: MESH });
    const { container } = render(<View summary={{ munis: ['1500107', '1500206'] }} database="ibge_pevs" conventions={CONV} />);
    fireEvent.click([...container.querySelectorAll('.seg-opt')].find((b) => b.textContent === 'Município'));
    expect(tituloComposicao(container)).toBe('O que 2 municípios selecionados produzem');
  });

  it('um lugar só: "produz"', () => {
    stubGlobals(BASE, { mesh: MESH });
    const { container } = render(<View summary={{}} database="ibge_pevs" conventions={CONV} />);
    expect(tituloComposicao(container)).toBe('O que Pará produz');
  });
});

// ── A maximum of zeros is no maximum (v1.108.23) ──────────────────────────────────────────
// The "Pico histórico" took the first year with a figure when no later one beat it, so a
// territory with a value of zero in every year named that year: açaí × RS read "R$ 0 em 2015".
describe('ViewTerritoryProfile — the Pico histórico is a year with a value above zero (v1.108.23)', () => {
  const comRS = (valores) => ({
    ...BASE,
    ufDataFull: [...BASE.ufDataFull, { uf: 'RS', name: 'Rio Grande do Sul' }],
    ufYearlySeries: [...BASE.ufYearlySeries,
      ...valores.map((value, i) => ({ year: 2019 + i, uf: 'RS', value }))],
  });
  const pico = (fixture, uf) => {
    stubGlobals(fixture);
    const card = kpi(render(<View summary={{ states: [uf] }} database="ibge_pam" conventions={CONV} />).container, 'Pico');
    return { value: card.querySelector('.kpi-value').textContent, sub: card.querySelector('.kpi-sub').textContent };
  };

  it('a value of zero in every year: no peak is named, and the card says why', () => {
    expect(pico(comRS([0, 0, 0]), 'RS')).toEqual({ value: '—', sub: 'nenhum ano acima de zero' });
  });

  it('zeros and absences are skipped, and a tie names the earliest year', () => {
    expect(pico(comRS([0, 50, 50]), 'RS')).toEqual({ value: 'val:50000000', sub: 'em 2020' });
    expect(pico(comRS([null, 0, 40]), 'RS')).toEqual({ value: 'val:40000000', sub: 'em 2021' });
  });

  it('counter-proof: a territory that produced keeps its peak', () => {
    expect(pico(comRS([0, 0, 0]), 'PA')).toEqual({ value: 'val:300000000', sub: 'em 2021' });
  });
});

// ── Zero is not production: the ranking, the composition and the share (v1.108.24) ────────
// PAM and PPM publish a zeroed row for every município, so every UF reaches the grid and every
// product of the basket reaches the composition. Measured 2026-11-28 on prod: açaí × RS read
// "Posição no ranking 24º de 27 UFs" and drew a bar of R$ 0; Amapá's PPM drew three (bicho-da-
// seda, ovos de codorna, lã), listed codornas (0 heads) among its herds, and read "Participação
// no país 0,0%" for R$ 18 mi a year.
describe('ViewTerritoryProfile — zero is not production (v1.108.24)', () => {
  const comUf = (uf, name, valores) => ({
    ...BASE,
    ufDataFull: [...BASE.ufDataFull, { uf, name }],
    ufYearlySeries: [...BASE.ufYearlySeries,
      ...valores.map((value, i) => ({ year: 2019 + i, uf, value }))],
  });
  const ver = (fixture, uf, database = 'ibge_pam', opts = {}) => {
    stubGlobals(fixture, opts);
    return render(<View summary={{ states: [uf] }} database={database} conventions={CONV} />).container;
  };
  const cartao = (c, label) => {
    const k = kpi(c, label);
    return { value: k.querySelector('.kpi-value').textContent, sub: k.querySelector('.kpi-sub').textContent };
  };
  const composicao = (c) => [...c.querySelectorAll('.sh')]
    .find((h) => h.textContent.includes('Composição')).parentElement;

  it('a UF at value zero in every year has no place in the ranking, and the card says why', () => {
    expect(cartao(ver(comUf('RS', 'Rio Grande do Sul', [0, 0, 0]), 'RS'), 'Posição'))
      .toEqual({ value: '—', sub: 'nenhum ano acima de zero' });
  });

  it('a UF with no figure in the window: "sem dados na janela"', () => {
    expect(cartao(ver(comUf('RS', 'Rio Grande do Sul', [null, null, null]), 'RS'), 'Posição'))
      .toEqual({ value: '—', sub: 'sem dados na janela' });
  });

  it('the UFs at zero are out of the universe: PA is 1º of 2, not of 3', () => {
    expect(cartao(ver(comUf('RS', 'Rio Grande do Sul', [0, 0, 0]), 'PA'), 'Posição'))
      .toEqual({ value: '1º', sub: 'de 2 UFs com valor acima de zero · soma de 2019 a 2021' });
  });

  it('counter-proof: a UF that produced in one year is placed among the producers', () => {
    // RS 100 < SP 400 < PA 600.
    expect(cartao(ver(comUf('RS', 'Rio Grande do Sul', [0, 50, 50]), 'RS'), 'Posição'))
      .toEqual({ value: '3º', sub: 'de 3 UFs com valor acima de zero · soma de 2019 a 2021' });
  });

  it('a share under 0,05% keeps its first significant digit instead of reading "0,0%"', () => {
    const fixture = comUf('AP', 'Amapá', [0.1, 0.1, 0.2]);   // 0,4 of 1.000,4
    stubGlobals(fixture);
    window.fmtPct = REAL_FMT_PCT;
    const c = render(<View summary={{ states: ['AP'] }} database="ibge_ppm" conventions={CONV} />).container;
    expect(cartao(c, 'Participação').value).toBe('0,04%');
  });

  it('a product at value zero is no bar: it is named under "Valor zero na janela"', () => {
    const c = ver(BASE, 'PA', 'ibge_ppm', { productsByUf: () => MEDIDO([
      { code: '2682', name: 'Leite', tabela: '74', measure_kind: 'flow', value: 125 },
      { code: '2687', name: 'Lã', tabela: '74', measure_kind: 'flow', value: 0 },
      { code: '2686', name: 'Casulos do bicho-da-seda', tabela: '74', measure_kind: 'flow', value: 0 },
    ]) });
    const card = composicao(c);
    expect(card.querySelector('.bar-chart').getAttribute('data-cats')).toBe('Leite');
    expect(card.textContent).toContain('Valor zero na janela: Casulos do bicho-da-seda, Lã. Nenhum ano da janela '
      + 'selecionada tem valor acima de zero para eles, por isso não entram na composição por valor.');
  });

  it('a herd with no head in any year leaves the efetivo, named under "Sem cabeças na janela"', () => {
    const c = ver(BASE, 'PA', 'ibge_ppm', { productsByUf: () => MEDIDO([
      { code: '2670', name: 'Bovino', tabela: '3939', measure_kind: 'stock', value: null, q_count: 0.58 },
      { code: '32794', name: 'Codornas', tabela: '3939', measure_kind: 'stock', value: null, q_count: 0 },
      { code: '2682', name: 'Leite', tabela: '74', measure_kind: 'flow', value: 125 },
    ]) });
    const card = composicao(c);
    expect(card.textContent).toContain('Efetivo dos rebanhos: Bovino.');
    expect(card.textContent).toContain('Sem cabeças na janela: Codornas. Nenhum ano da janela selecionada '
      + 'registra cabeças desse rebanho, por isso não entra no efetivo dos rebanhos.');
  });

  it('only zeros: no chart, the card says why below, and names them — never "sem produtos"', () => {
    const c = ver(BASE, 'PA', 'ibge_pam', { productsByUf: () => MEDIDO([
      { code: '45982', name: 'Açaí', tabela: '5457', value: 0 },
    ]) });
    const card = composicao(c);
    expect(card.querySelector('.bar-chart')).toBeNull();
    expect(card.textContent).toContain('Nenhum produto deste território tem valor a mostrar');
    expect(card.textContent).toContain('Valor zero na janela: Açaí. Nenhum ano da janela selecionada tem '
      + 'valor acima de zero para ele, por isso não entra na composição por valor.');
    expect(card.textContent).not.toContain('Sem produtos registrados');
  });
});

// ── A window of one year (v1.108.25) ─────────────────────────────────────────────────────────
// The value card's subtitle printed the bare year ("2021") where the other perspectives say why
// there is no comparison: one subtitle rule now, window.subVsAnterior.
describe('ViewTerritoryProfile — a window of one year (v1.108.25)', () => {
  it('the value card says the year is the only one, and compares nothing', () => {
    stubGlobals({ ...BASE, yearStart: 2021, yearEnd: 2021 });
    const { container } = render(<View summary={{}} database="ibge_pevs" conventions={CONV} />);
    expect(kpi(container, 'Valor').querySelector('.kpi-sub').textContent)
      .toBe('2021 · único ano da série na janela');
  });

  it('control: with two years in the window, the card compares them', () => {
    stubGlobals(BASE);
    const { container } = render(<View summary={{}} database="ibge_pevs" conventions={CONV} />);
    expect(kpi(container, 'Valor').querySelector('.kpi-sub').textContent).toBe('2021 vs. 2020');
  });
});

// ── Every basket product lands in one place (v1.108.27) ──────────────────────────────────────
// Portel + Breves, a basket of açaí + carvão vegetal da silvicultura (prod, 2026-11-29): "O que 2
// municípios selecionados produzem" showed the açaí alone (R$ 193 mi, soma de 1986 a 2025), and
// the charcoal nowhere. The readers return a row only for what the place records; the card now
// names the rest of the basket, by the rule the Visão geral follows since v1.108.26.
describe('ViewTerritoryProfile — the composition names the basket products the place does not record (v1.108.27)', () => {
  const MESH_PA = [
    { cityCode: '1501808', cityName: 'Breves', uf: 'PA' },
    { cityCode: '1505809', cityName: 'Portel', uf: 'PA' },
  ];
  const ACAI = { code: '3403', name: 'Açaí (fruto)', tabela: '289', measure_kind: 'flow' };
  const CARVAO_EXTR = { code: '3409', name: 'Carvão vegetal', tabela: '289', measure_kind: 'flow' };
  const CARVAO_SILV = { code: '3457', name: 'Carvão vegetal', tabela: '291', measure_kind: 'flow' };
  const LENHA_SILV = { code: '3458', name: 'Lenha', tabela: '291', measure_kind: 'flow' };
  const composicao = (c) => [...c.querySelectorAll('.sh')]
    .find((h) => h.textContent.includes('Composição')).parentElement;
  const nosMunicipios = (cesta, lidos) => {
    const codigos = MESH_PA.map((m) => m.cityCode);
    stubGlobals({ ...BASE, scopedCityCodes: codigos, selectedProducts: cesta.map((p) => p.code), products: cesta },
      { mesh: MESH_PA, productsByMunicipio: () => MEDIDO(lidos) });
    const { container } = render(<View summary={{ munis: codigos }} database="ibge_pevs" conventions={CONV} />);
    fireEvent.click([...container.querySelectorAll('.seg-opt')].find((b) => b.textContent === 'Município'));
    return composicao(container);
  };

  it('the basket product the municipalities do not record is named, with the reason', () => {
    const card = nosMunicipios([ACAI, CARVAO_SILV], [{ ...ACAI, value: 193 }]);
    expect(card.querySelector('.bar-chart').getAttribute('data-cats')).toBe('Açaí (fruto)');
    expect(card.textContent).toContain('Sem dado na janela: Carvão vegetal. A fonte não traz esse produto '
      + 'para este território em nenhum ano da janela selecionada, por isso não entra na composição.');
  });

  it('several of them, in the plural and in alphabetical order', () => {
    const card = nosMunicipios([ACAI, LENHA_SILV, CARVAO_SILV], [{ ...ACAI, value: 193 }]);
    expect(card.textContent).toContain('Sem dado na janela: Carvão vegetal, Lenha. A fonte não traz esses '
      + 'produtos para este território em nenhum ano da janela selecionada, por isso não entram na composição.');
  });

  it('the two halves of the PEVS keep their names apart, the bar and the list', () => {
    const card = nosMunicipios([CARVAO_EXTR, CARVAO_SILV], [{ ...CARVAO_EXTR, value: 12 }]);
    expect(card.querySelector('.bar-chart').getAttribute('data-cats')).toBe('Carvão vegetal · extração');
    expect(card.textContent).toContain('Sem dado na janela: Carvão vegetal · silvicultura.');
  });

  it('a herd the UF does not record joins "Sem cabeças na janela", not the products', () => {
    const BOVINO = { code: '2670', name: 'Bovino', tabela: '3939', measure_kind: 'stock' };
    const LEITE = { code: '2682', name: 'Leite', tabela: '74', measure_kind: 'flow' };
    stubGlobals({ ...BASE, selectedProducts: ['2670', '2682'], products: [BOVINO, LEITE] },
      { productsByUf: () => MEDIDO([{ ...LEITE, value: 125 }]) });
    const card = composicao(render(<View summary={{ states: ['PA'] }} database="ibge_ppm" conventions={CONV} />).container);
    expect(card.textContent).toContain('Sem cabeças na janela: Bovino. Nenhum ano da janela selecionada '
      + 'registra cabeças desse rebanho');
    expect(card.textContent).not.toContain('Sem dado na janela');
  });

  it('control: a read with no row at all keeps the card’s own sentence, and lists nothing', () => {
    const card = nosMunicipios([ACAI, CARVAO_SILV], []);
    expect(card.textContent).toContain('Sem produtos registrados para este território na seleção atual.');
    expect(card.textContent).not.toContain('Sem dado na janela');
  });

  it('control: every basket product read, nothing is listed', () => {
    const card = nosMunicipios([ACAI, CARVAO_SILV], [{ ...ACAI, value: 193 }, { ...CARVAO_SILV, value: 4 }]);
    expect(card.querySelector('.bar-chart').getAttribute('data-points')).toBe('2');
    expect(card.textContent).not.toContain('Sem dado na janela');
  });
});
