// ViewValueVolume.cov.test.jsx — render coverage for the value-vs-quantity dual-axis
// view (historic value series, per-family quantity series, YoY bars, per-product
// stacked composition). The view composes a wide set of window.* metric/series helpers
// + chart widgets and branches on: the present families (mass / volume / count), a
// value-bearing vs value-less (herd stock) basket, the basket×UF combo-pending hold,
// and the count-family Rebanho redirect. Following the ViewGeography .cov pattern we
// stub every window.* dependency so each branch is exercised deterministically, then
// assert the view renders and the relevant content surfaces.
//
// ViewValueVolume is a plain function component (no React hooks), but it reads window.*
// at render time; we set globalThis.React / window.React before importing for parity
// with the other view tests and the app's prototype convention.

import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
// The REAL registries, in main.jsx's order. filtersSchema.js carries the tables' registry and
// `labelProductRows`: the stack's layers are labelled as the Visão geral's slices are, and a
// missing helper has to throw. views.js comes first because filtersSchema.js audits its dims
// against views.js' CAPABILITIES on `load`, and without them it warns of a drift that is not there.
import './views.js';
import './filtersSchema.js';

let lineChartCalls, yoyProps, stackedCalls;

function stubGlobals(filtered, opts = {}) {
  const { autoScale = false, currency = 'BRL' } = opts;
  window.applyFilters = () => filtered;
  window.DEFAULT_CONVENTIONS = { currency, correction: 'IPCA', autoScale };
  window.CURRENCY_FX = {
    BRL: { symbol: 'R$' },
    USD: { symbol: 'US$' },
    EUR: { symbol: '€' },
  };
  window.VIZ_SCALE = ['var(--viz-1)', 'var(--viz-2)', 'var(--viz-3)'];

  // Metric-convention helpers — identity-ish so the math stays predictable.
  window.conventionMonetaryLabel = () => 'R$ correntes';
  window.massQtyMul = () => 1;
  window.volumeQtyMul = () => 1;
  window.massAxisLabel = () => 't';
  window.volumeAxisLabel = () => 'm³';
  window.convFactor = () => 1;
  window.convertSeries = (s) => s;
  window.scaleSeries = (data, _max, _conv, _key, label) => ({ data: data || [], label });
  window.stackYearMax = (layers, key) =>
    Math.max(0, ...layers.flatMap((l) => l.data.map((d) => d[key] || 0)));
  window.autoScaleNum = (v) => {
    const a = Math.abs(v || 0);
    if (a >= 1e9) return { factor: 1e9, suffix: 'bi' };
    if (a >= 1e6) return { factor: 1e6, suffix: 'mi' };
    return { factor: 1, suffix: '' };
  };
  window.scaleLabel = (unit, suffix) => (suffix ? `${unit} (${suffix})` : unit);
  window.fmtSigned = (x, d) => (x >= 0 ? '+' : '') + (x || 0).toFixed(d ?? 0) + '%';

  // Composed widgets — capture props / render markers.
  window.UnitFamilyBanner = () => <div className="ufb" />;
  window.UnitFamilyTag = ({ family }) => <span className="uft">{family}</span>;
  window.SectionHeader = ({ overline, title, action }) => (
    <div className="sh">
      <span className="sh-ov">{overline}</span>
      <span className="sh-title">{title}</span>
      <span className="sh-action">{action}</span>
    </div>
  );
  window.LineChart = (props) => {
    lineChartCalls.push(props);
    return <div className="lc" />;
  };
  window.YoYBars = (props) => {
    yoyProps = props;
    return <div className="yoy" />;
  };
  window.StackedArea = (props) => {
    stackedCalls.push(props);
    return <div className="stacked" />;
  };
  // Every view places it unconditionally; it renders nothing without an error.
  window.LoadErrorNote = ({ error }) => (error ? <div className="load-err" role="alert">{String(error)}</div> : null);
}

let ViewValueVolume;

beforeEach(async () => {
  lineChartCalls = [];
  yoyProps = undefined;
  stackedCalls = [];
  globalThis.React = React;
  window.React = React;
  await import('./ViewValueVolume.jsx'); // registers window.ViewValueVolume
  ViewValueVolume = window.ViewValueVolume;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// A value-bearing basket: a global ts series (value + mass + volume) plus two products
// in productTS (one mass, one volume) so the composition stacks render for both families.
function valueFixture(overrides = {}) {
  return {
    ts: [
      { y: 2018, v: 1, q_mass: 100, q_vol: 10 },
      { y: 2019, v: 2, q_mass: 150, q_vol: 15 },
      { y: 2020, v: 3, q_mass: 200, q_vol: 20 },
    ],
    products: [
      { code: 'P1', name: 'Açaí' },
      { code: 'P2', name: 'Madeira' },
    ],
    productTS: {
      P1: [
        { y: 2018, v: 0.6, q: 60, family: 'mass' },
        { y: 2020, v: 1.8, q: 120, family: 'mass' },
      ],
      P2: [
        { y: 2018, v: 0.4, q: 4, family: 'volume' },
        { y: 2020, v: 1.2, q: 8, family: 'volume' },
      ],
    },
    yearStart: 2018,
    yearEnd: 2020,
    geoComboPending: false,
    ...overrides,
  };
}

describe('ViewValueVolume — value-bearing basket (mass + volume)', () => {
  it('renders the value series, both quantity series, YoY bars and the stacked compositions', () => {
    stubGlobals(valueFixture());
    const { container } = render(
      <ViewValueVolume
        families={['mass', 'volume']}
        summary={{}}
        database="ibge_pevs"
        conventions={{ currency: 'BRL', correction: 'IPCA', autoScale: false }}
      />
    );
    // hasValue → the value LineChart + mass + volume quantity LineCharts → ≥3 line charts.
    expect(lineChartCalls.length).toBeGreaterThanOrEqual(3);
    // YoY bars fed the value series.
    expect(yoyProps).toBeTruthy();
    expect(yoyProps.data.length).toBe(3);
    // Composition stacks: value + mass + volume → ≥3 StackedArea.
    expect(stackedCalls.length).toBeGreaterThanOrEqual(3);
    // Accumulated-variation caption present (totalDelta).
    expect(container.textContent).toContain('Variação acumulada');
    expect(container.textContent).toContain('Valor total');
  });

  it('omits the volume series + stack when only the mass family is present', () => {
    stubGlobals(valueFixture());
    const { container } = render(
      <ViewValueVolume
        families={['mass']}
        summary={{}}
        database="ibge_pevs"
        conventions={{ currency: 'BRL', correction: 'IPCA', autoScale: false }}
      />
    );
    // Only the mass quantity title surfaces; the volume "Produtos em volume" stack is gone.
    expect(container.textContent).toContain('Produtos em massa');
    expect(container.textContent).not.toContain('Produtos em volume');
  });

  it('o empilhado NÃO recria o zero ao reescalar um valor ausente', () => {
    // A camada passa por scalePresent (preserva null) e depois pelo _scaleStack, que
    // dividia direto: `null / factor === 0` em JS. O ano que a moeda não alcança
    // voltava como uma faixa colada no zero, dentro da área empilhada — desfazendo o
    // que o serializer e o scalePresent tinham acabado de preservar.
    // Só o ponto muda: o resto é o fixture que o teste vizinho já usa com autoScale.
    const base = valueFixture();
    base.productTS.P1 = [
      { y: 2018, v: null, q: 60, family: 'mass' },   // a moeda não alcança este ano
      { y: 2020, v: 3.0, q: 120, family: 'mass' },
    ];
    stubGlobals(base, { autoScale: true });
    render(
      <ViewValueVolume
        families={['mass']}
        summary={{}}
        database="ibge_pevs"
        conventions={{ currency: 'BRL', correction: 'IPCA', autoScale: true }}
      />
    );
    const pilha = stackedCalls.find((p) => /\(mi\)|\(bi\)/.test(p.label));
    expect(pilha, 'a pilha de valor não foi reescalada').toBeTruthy();
    const camada = pilha.series.find((l) => l.code === 'P1');
    expect(camada, 'a camada do produto não chegou ao gráfico').toBeTruthy();
    const ponto = camada.data.find((d) => d.y === 2018);
    expect(ponto.v, 'o ausente virou zero ao reescalar').toBeNull();
    // E o ano presente segue reescalado de verdade.
    expect(camada.data.find((d) => d.y === 2020).v).toBeGreaterThan(0);
  });

  it('applies autoScale to the stacked composition labels (bi suffix)', () => {
    // value layer totals ~3e6 absolute → autoScaleNum returns mi; assert a scaled label.
    stubGlobals(valueFixture(), { autoScale: true });
    render(
      <ViewValueVolume
        families={['mass']}
        summary={{}}
        database="ibge_pevs"
        conventions={{ currency: 'BRL', correction: 'IPCA', autoScale: true }}
      />
    );
    // The value stack ran through _scaleStack with autoScale on → some label carries a suffix.
    const valueStack = stackedCalls.find((p) => /\(mi\)|\(bi\)/.test(p.label));
    expect(valueStack).toBeTruthy();
  });
});

describe('ViewValueVolume — value-less herd + combo-pending branches', () => {
  it('shows the value-less herd note (no value series) and the cabeças quantity', () => {
    const fx = valueFixture({
      ts: [
        { y: 2018, v: 0, q_mass: 0, q_vol: 0 },
        { y: 2020, v: 0, q_mass: 0, q_vol: 0 },
      ],
      // O rebanho tem measure_kind 'stock', e é ELE que autoriza a nota do rebanho —
      // não a mera ausência de valor, que uma lacuna de moeda também produz.
      products: [{ code: 'B1', name: 'Bovino', measure_kind: 'stock' }],
      selectedProducts: ['B1'],
      productTS: {},
    });
    stubGlobals(fx);
    const { container } = render(
      <ViewValueVolume
        families={['count']}
        summary={{}}
        database="ibge_ppm"
        conventions={{ currency: 'BRL', correction: 'IPCA', autoScale: false }}
      />
    );
    // valueMax 0 → hasValue false → the estoque-sem-valor note, no YoY bars.
    expect(container.textContent).toContain('estoque sem valor monetário');
    expect(yoyProps).toBeUndefined();
  });

  it('sem valor por LACUNA DE MOEDA não é "estoque sem valor monetário"', () => {
    // Medido na tela em 2026-09-08: PEVS (madeira, carvão, lenha) em euro pré-1999
    // recebia a nota do REBANHO — mandando o pesquisador ver "cabeças" e a perspectiva
    // Rebanho, para produtos florestais. Toda cláusula era falsa. `valueMax > 0` é
    // falso nos DOIS casos, e só `measure_kind` distingue.
    stubGlobals(valueFixture({
      ts: [
        { y: 1990, v: null, q_mass: 100, q_vol: 10 },
        { y: 1995, v: null, q_mass: 150, q_vol: 15 },
      ],
      products: [{ code: 'P2', name: 'Madeira' }],  // sem measure_kind: NÃO é estoque
      selectedProducts: ['P2'],
      productTS: {},
    }));
    const { container } = render(
      <ViewValueVolume
        families={['mass', 'volume']}
        summary={{}}
        database="ibge_pevs"
        conventions={{ currency: 'EUR', correction: 'Nominal', autoScale: false }}
      />
    );
    expect(container.textContent).not.toContain('estoque sem valor monetário');
    expect(container.textContent).not.toContain('cabeças');
    // E diz o motivo verdadeiro, sem afirmar produção zero.
    expect(container.textContent).toContain('não alcançam esta janela');
    expect(container.textContent).toContain('quantidades abaixo');
  });

  // PPM with no basket is every product of the banco: herds beside milk and eggs, which have
  // value. In a window the convention cannot value (US$ before 1994, € before 1999) the absence
  // is the convention's, and until 2026-12-12 the screen blamed the herd ("Esta cesta é um
  // estoque sem valor monetário"), because ONE herd in the selection was enough.
  it('a herd beside products of value: no value in the window is the convention’s, not the herd’s', () => {
    stubGlobals(valueFixture({
      ts: [
        { y: 1985, v: null, q_mass: 0, q_vol: 30, q_count_stock: 120, q_count_flow: 5 },
        { y: 1990, v: null, q_mass: 0, q_vol: 35, q_count_stock: 125, q_count_flow: 6 },
      ],
      products: [
        { code: 'B1', name: 'Bovino', measure_kind: 'stock' },
        { code: 'L1', name: 'Leite', measure_kind: 'flow' },
        { code: 'O1', name: 'Ovos de galinha', measure_kind: 'flow' },
      ],
      selectedProducts: ['B1', 'L1', 'O1'],
      basketNarrows: false,
      productTS: {},
    }));
    const { container } = render(
      <ViewValueVolume
        families={['count', 'volume']}
        summary={{}}
        database="ibge_ppm"
        conventions={{ currency: 'USD', correction: 'Nominal', autoScale: false }}
      />
    );
    expect(container.textContent).not.toContain('estoque sem valor monetário');
    expect(container.textContent).toContain('não alcançam esta janela');
    expect(container.textContent).not.toMatch(/\bcesta\b/);
  });

  it('a basket of herds alone is still the herd’s, and says “cesta” because there is one', () => {
    stubGlobals(valueFixture({
      ts: [{ y: 2018, v: 0, q_mass: 0, q_vol: 0, q_count_stock: 120 }],
      products: [
        { code: 'B1', name: 'Bovino', measure_kind: 'stock' },
        { code: 'S1', name: 'Suíno', measure_kind: 'stock' },
        { code: 'L1', name: 'Leite', measure_kind: 'flow' },
      ],
      selectedProducts: ['B1', 'S1'],
      basketNarrows: true,
      productTS: {},
    }));
    const { container } = render(
      <ViewValueVolume families={['count']} summary={{ basket: ['B1', 'S1'] }} database="ibge_ppm"
                       conventions={{ currency: 'BRL', correction: 'Nominal', autoScale: false }} />
    );
    expect(container.textContent).toContain('Esta cesta é um estoque sem valor monetário');
  });

  it('redirects to Rebanho only when a herd STOCK is in a value-bearing count basket', () => {
    // A value-bearing basket whose count family includes a STOCK (herd head-count) → the
    // cross-species "veja Rebanho" note (heads are not summable across species).
    stubGlobals(
      valueFixture({
        products: [{ code: 'H1', name: 'Bovino', measure_kind: 'stock' }],
        selectedProducts: ['H1'],
      }),
    );
    const { container } = render(
      <ViewValueVolume
        families={['count']}
        summary={{}}
        database="ibge_ppm"
        conventions={{ currency: 'BRL', correction: 'IPCA', autoScale: false }}
      />
    );
    expect(container.textContent).toContain('efetivo dos rebanhos');
    expect(container.textContent).toContain('Rebanho');
  });

  it('does NOT show the herd note for a value-bearing count FLOW (ovos/mel, no stock)', () => {
    // Count family WITHOUT a stock (e.g. eggs/honey are flows that DO carry value and ARE
    // summable) → the misleading "efetivo dos rebanhos / veja Rebanho" note must not appear.
    stubGlobals(
      valueFixture({
        products: [{ code: 'E1', name: 'Ovos', measure_kind: 'flow' }],
        selectedProducts: ['E1'],
      }),
    );
    const { container } = render(
      <ViewValueVolume
        families={['count']}
        summary={{}}
        database="ibge_ppm"
        conventions={{ currency: 'BRL', correction: 'IPCA', autoScale: false }}
      />
    );
    expect(container.textContent).not.toContain('efetivo dos rebanhos');
  });

  it('holds the ts-derived series behind the basket×UF combo-pending note', () => {
    stubGlobals(valueFixture({ geoComboPending: true }));
    const { container } = render(
      <ViewValueVolume
        families={['mass', 'volume']}
        summary={{}}
        database="ibge_pevs"
        conventions={{ currency: 'BRL', correction: 'IPCA', autoScale: false }}
      />
    );
    // comboPending → the "Cruzando produto × UF" hold note, and the ts-derived value
    // LineChart + YoY bars are suppressed (held). The per-product stacks still render.
    expect(container.textContent).toContain('Cruzando');
    expect(yoyProps).toBeUndefined();
    // Per-product composition stacks (productTS-derived) stay → still rendered.
    expect(stackedCalls.length).toBeGreaterThanOrEqual(1);
    expect(container.querySelector('.load-err')).toBeNull();
  });

  // v1.108.1: a failed sub-UF narrowing is held the same way — the series would be the
  // national one under a sub-UF chip — but it says it FAILED instead of "Cruzando…" forever.
  it('holds the same series behind a failure note when the sub-UF narrowing failed', () => {
    stubGlobals(valueFixture({ geoComboPending: false, subUfLoadError: 'HTTP 503' }));
    const { container } = render(
      <ViewValueVolume
        families={['mass', 'volume']}
        summary={{}}
        database="ibge_pevs"
        conventions={{ currency: 'BRL', correction: 'IPCA', autoScale: false }}
      />
    );
    expect(container.querySelector('.load-err')).not.toBeNull();
    expect(container.textContent).not.toContain('Cruzando');
    expect(yoyProps).toBeUndefined();
    expect(lineChartCalls).toHaveLength(0); // value, mass and volume series all held
  });
});

// ── Um recorte sub-UF, em qualquer estado, e o cubo produto × UF que falhou (v1.108.2) ───
// The per-product compositions read productTS, which has no geography: under a sub-UF
// recorte they put the whole country's products beneath its chip — while it loaded, after it
// failed and once it had loaded. They are withheld in every state, and the screen says why.
describe('ViewValueVolume — under a sub-UF recorte, and a failed basket cube', () => {
  const renderWith = (extra) => {
    stubGlobals(valueFixture(extra));
    window.NotApplicableNote = ({ note }) => {
      const msgs = note ? Object.values(note).filter(Boolean) : [];
      return msgs.length ? <div className="na-note">{msgs.join(' ')}</div> : null;
    };
    return render(
      <ViewValueVolume families={['mass', 'volume']} summary={{}} database="ibge_pevs"
                       conventions={{ currency: 'BRL', correction: 'IPCA', autoScale: false }} />,
    ).container;
  };
  afterEach(() => { delete window.NotApplicableNote; });
  const naoSeAplica = 'A composição histórica por produto não aparece com um recorte territorial abaixo da UF';

  it('on its way: the totals wait for the municípios, and no national composition is drawn', () => {
    const c = renderWith({ geoComboPending: true, subUfLoading: true, subUfRequested: true });
    expect(c.textContent).toContain('Carregando o recorte territorial… os totais de valor e quantidade');
    expect(c.textContent).not.toContain('Cruzando');
    expect(c.textContent).not.toContain('já reflete a cesta'); // there is no composition below
    expect(stackedCalls).toHaveLength(0);
    expect(c.querySelector('.na-note').textContent).toContain(naoSeAplica);
  });

  it('failed: the failure note, no national composition, nothing still coming', () => {
    const c = renderWith({ subUfLoadError: 'HTTP 503', subUfRequested: true });
    expect(c.querySelector('.load-err').textContent).toBe('HTTP 503');
    expect(stackedCalls).toHaveLength(0);
    expect(c.querySelector('.na-note').textContent).toContain(naoSeAplica);
    expect(c.textContent).not.toMatch(/Cruzando|Carregando/);
  });

  it('resolved: the totals are the recorte’s, and the compositions stay withheld', () => {
    const c = renderWith({ subUfRequested: true, subUfLoaded: true });
    expect(lineChartCalls.length).toBeGreaterThanOrEqual(3); // value, mass, volume — the recorte's ts
    expect(stackedCalls).toHaveLength(0);
    expect(c.querySelector('.na-note').textContent).toContain(naoSeAplica);
  });

  it('no recorte: the compositions are drawn and nothing is said', () => {
    const c = renderWith({});
    expect(stackedCalls.length).toBeGreaterThanOrEqual(3);
    expect(c.querySelector('.na-note')).toBeNull();
  });

  it('the basket’s UF cube failed beside a UF subset: held with the failure, never "Cruzando…" for good', () => {
    const c = renderWith({ geoComboPending: false, geoComboLoadError: 'HTTP 503' });
    expect(c.querySelector('.load-err').textContent).toBe('HTTP 503');
    expect(c.textContent).not.toContain('Cruzando');
    expect(yoyProps).toBeUndefined();
    expect(lineChartCalls).toHaveLength(0);
  });
});

// ── Sob um subconjunto de UFs, as composições são as das UFs (v1.108.3) ───────────────────
// Measured on prod 2026-11-18 (PPM, Pará): "Composição histórica · Valor" stacked Leite at
// Brazil's ~R$ 90 bi under a "1 UF" chip, while the total beside it was Pará's R$ 1,6 bi.
// applyFilters now hands the UFs' own productTS; while it is on its way, or after it failed,
// the compositions are withheld and the screen says which. The totals are not this read's.
describe('ViewValueVolume — under a UF subset the compositions are the UFs’ own', () => {
  const UF = { productUfRequested: true, productUfLoading: false, productUfLoadError: null, productUfUnavailable: false };
  const renderWith = (extra) => {
    stubGlobals(valueFixture({ ...UF, ...extra }));
    window.Icon = () => null;
    return render(
      <ViewValueVolume families={['mass', 'volume']} summary={{ states: ['PA'] }} database="ibge_ppm"
                       conventions={{ currency: 'BRL', correction: 'IPCA', autoScale: false }} />,
    ).container;
  };
  afterEach(() => { delete window.Icon; });

  it('resolved: the compositions are drawn from the UFs’ series, and nothing is said', () => {
    const c = renderWith({});
    expect(stackedCalls.length).toBeGreaterThanOrEqual(3);
    expect(c.querySelector('.na-note')).toBeNull();
  });

  it('on its way: no composition, a note saying the UFs’ series are loading — the totals stay', () => {
    const c = renderWith({ productUfLoading: true, productTS: {} });
    expect(stackedCalls).toHaveLength(0);
    expect(c.querySelector('.na-note').textContent).toBe('Carregando as séries por produto das UFs escolhidas…');
    expect(lineChartCalls.length).toBeGreaterThanOrEqual(3); // value, mass, volume: Pará's, from ts
  });

  it('failed: no composition, an alert saying it failed — never "loading"', () => {
    const c = renderWith({ productUfLoadError: 'HTTP 503', productTS: {} });
    expect(stackedCalls).toHaveLength(0);
    const nota = c.querySelector('.na-note');
    expect(nota.getAttribute('role')).toBe('alert');
    expect(nota.textContent).toContain('Não foi possível carregar as séries por produto das UFs escolhidas');
    expect(c.textContent).not.toMatch(/Carregando as séries/);
  });

  it('a banco without series by UF: the national compositions, and a note saying so', () => {
    const c = renderWith({ productUfUnavailable: true });
    expect(stackedCalls.length).toBeGreaterThanOrEqual(3);
    expect(c.querySelector('.na-note').textContent)
      .toContain('As séries por produto deste banco existem só para o Brasil inteiro');
  });

  it('“a composição já reflete as UFs” is said only once it does', () => {
    const ja = 'A composição por produto abaixo já reflete a cesta e as UFs selecionadas.';
    let c = renderWith({ geoComboPending: true, basketNarrows: true });
    expect(c.textContent).toContain(ja);
    cleanup();
    c = renderWith({ geoComboPending: true, basketNarrows: true, productUfLoading: true, productTS: {} });
    expect(c.textContent).not.toContain(ja);
    cleanup();
    c = renderWith({ geoComboPending: true, basketNarrows: true, productUfUnavailable: true });
    expect(c.textContent).not.toContain(ja);
  });

  it('with no basket the sentence names the UFs alone, never a basket', () => {
    const c = renderWith({ geoComboPending: true, basketNarrows: false });
    expect(c.textContent).toContain('A composição por produto abaixo já reflete as UFs selecionadas.');
    expect(c.textContent).not.toMatch(/\bcesta\b/);
  });
});

// ── Variação anual e a troca de moeda ────────────────────────────────────────────
// Em valores nominais, a barra de um par que atravessa uma reforma mediria a troca de
// moeda. YoYBars não desenha essa barra, e o card NOMEIA os anos sem barra, para uma
// lacuna nunca ser silenciosa.
describe('ViewValueVolume — anos sem barra por troca de moeda', () => {
  beforeEach(async () => { await import('./MonetaryNotes.jsx'); });   // window.listaAnosBR real
  afterEach(() => { delete window.dataStore; });

  const renderWith = (breaks) => {
    stubGlobals(valueFixture());
    window.dataStore = { get: () => ({ valueEraBreaks: breaks }) };
    return render(
      <ViewValueVolume families={['mass', 'volume']} summary={{}} database="ibge_pevs"
                       conventions={{ currency: 'BRL', correction: 'Nominal', autoScale: false }} />);
  };

  it('passa os cortes ao gráfico e diz em que ano não há barra', () => {
    const { container } = renderWith([2019]);
    expect(yoyProps.breaks).toEqual([2019]);
    expect(container.textContent).toContain('Sem barra em 2019: a moeda mudou nesse ano');
  });

  it('um corte fora da série, ou na primeira ponta, não tira barra nenhuma e não é citado', () => {
    // 2018 é o primeiro ano (não tem barra de qualquer jeito); 1994 está fora da série.
    const { container } = renderWith([1994, 2018]);
    expect(container.textContent).not.toContain('Sem barra');
  });
});

// ── O cartão do recorte, e um banco que só tem dados por UF (v1.108.49) ──────────────────
// Measured on prod 2026-12-07 (COMEX, Marajó + Breves): the município read answers nothing on a
// banco whose finest grain is the UF, so every series was empty. The screen said the CONVENTION
// had no value for the window and that "as quantidades abaixo seguem completas", over two empty
// quantity charts, and why it withheld a composition. It was also the one screen of the recorte's
// that never named it. Now the card names it on every banco, with the rule of what is below.
describe('ViewValueVolume — the recorte’s card, and a banco with UF data only', () => {
  const FORMAS = {
    curta: 'Marajó (PA) · 1 município',
    longa: 'Marajó (PA) · Breves (PA)',
    nomes: ['Marajó', 'Breves (PA)'],
  };
  const CARTAO = 'Recorte territorial ativo: Marajó (PA) · Breves (PA).';
  const SERIE = 'As séries abaixo somam apenas os municípios desse recorte.';
  const SO_UF = 'Este banco só tem dados por UF';
  // What applyFilters hands for COMEX under a recorte: every year, no value, no quantity.
  const COMEX_RECORTE = {
    ts: [2018, 2019, 2020].map((y) => ({ y, v: null, q_mass: null, q_vol: null,
      q_count_stock: null, q_count_flow: null })),
    productTS: {},
    recorteFormas: FORMAS,
    recorteSemMunicipio: true,
    subUfRequested: true,
  };
  const renderWith = (extra, database = 'ibge_pevs') => {
    stubGlobals(valueFixture(extra));
    window.NotApplicableNote = ({ note }) => {
      const msgs = note ? Object.values(note).filter(Boolean) : [];
      return msgs.length ? <div className="na-note">{msgs.join(' ')}</div> : null;
    };
    return render(
      <ViewValueVolume families={['mass', 'volume']} summary={{}} database={database}
                       conventions={{ currency: 'USD', correction: 'Nominal', autoScale: false }} />,
    ).container;
  };
  const texto = (c) => c.textContent.replace(/\s+/g, ' ');
  afterEach(() => { delete window.NotApplicableNote; });

  it('COMEX under a recorte: the card says why nothing is shown, and nothing else is said or drawn', () => {
    const c = renderWith({ ...COMEX_RECORTE, subUfLoaded: true }, 'mdic_comex');
    expect(texto(c)).toContain(CARTAO);
    expect(texto(c)).toContain(SO_UF);
    expect(c.textContent).not.toContain('não alcançam esta janela'); // the convention is not why
    expect(c.textContent).not.toContain('seguem completas');
    expect(c.textContent).not.toContain('Nenhum ano do período');    // the card already says it
    expect(lineChartCalls).toHaveLength(0);
    expect(yoyProps).toBeUndefined();
    expect(stackedCalls).toHaveLength(0);
    expect(c.querySelector('.na-note')).toBeNull();
  });

  it('…and while that read is on its way, no "assim que os municípios carregam"', () => {
    const c = renderWith({ ...COMEX_RECORTE, subUfLoading: true, geoComboPending: true }, 'mdic_comex');
    expect(texto(c)).toContain(SO_UF);
    expect(c.textContent).not.toMatch(/Carregando|Cruzando/);
    expect(c.querySelector('.na-note')).toBeNull();
  });

  it('an IBGE recorte, resolved: the card names it, and its rule is the series below', () => {
    const c = renderWith({ recorteFormas: FORMAS, subUfRequested: true, subUfLoaded: true });
    expect(texto(c)).toContain(`${CARTAO} ${SERIE}`);
    expect(c.textContent).not.toContain('por UF abaixo'); // no UF breakdown on this screen
    expect(c.textContent).not.toContain(SO_UF);
    expect(lineChartCalls.length).toBeGreaterThanOrEqual(3); // value, mass, volume: the recorte's
    expect(c.querySelector('.na-note').textContent)
      .toContain('A composição histórica por produto não aparece com um recorte territorial');
  });

  it('…and while it loads: the card, beside the loading note it had', () => {
    const c = renderWith({ recorteFormas: FORMAS, subUfRequested: true, subUfLoading: true,
      geoComboPending: true });
    expect(texto(c)).toContain(SERIE);
    expect(c.textContent).toContain('Carregando o recorte territorial… os totais de valor e quantidade');
  });

  it('no recorte: no card', () => {
    const c = renderWith({});
    expect(c.textContent).not.toContain('Recorte territorial ativo');
  });
});

// ── Nada produzido não é lacuna de convenção (v1.108.49) ─────────────────────────────────
// Measured on prod 2026-12-07: PAM's açaí × RS has 11 rows, 2015–2025, every one 0 (SIDRA's "-").
// The screen said "Não é produção zero: as quantidades abaixo seguem completas" over a quantity
// chart of zeros. The convention's note needs a quantity above zero to be true.
describe('ViewValueVolume — a selection that produced nothing says so, and blames no convention', () => {
  const NADA = 'Nenhum ano do período tem valor ou quantidade acima de zero neste recorte.';
  const CONVENCAO = 'não alcançam esta janela';
  const renderWith = (extra) => {
    stubGlobals(valueFixture({
      products: [{ code: 'P1', name: 'Açaí' }],
      selectedProducts: ['P1'],
      productTS: {},
      ...extra,
    }));
    return render(
      <ViewValueVolume families={['mass']} summary={{}} database="ibge_pam"
                       conventions={{ currency: 'BRL', correction: 'Nominal', autoScale: false }} />,
    ).container;
  };

  it('every row zero: nothing above zero, never "Não é produção zero"', () => {
    const c = renderWith({ ts: [2015, 2016].map((y) => ({ y, v: 0, q_mass: 0, q_vol: null })) });
    expect(c.textContent).toContain(NADA);
    expect(c.textContent).not.toContain(CONVENCAO);
    expect(c.textContent).not.toContain('Não é produção zero');
  });

  it('no row at all, every point absent: the same', () => {
    const c = renderWith({ ts: [2015, 2016].map((y) => ({ y, v: null, q_mass: null, q_vol: null })) });
    expect(c.textContent).toContain(NADA);
    expect(c.textContent).not.toContain(CONVENCAO);
  });

  it('a quantity above zero with no value: still the convention’s gap, as before', () => {
    const c = renderWith({ ts: [{ y: 1995, v: null, q_mass: 150, q_vol: null }] });
    expect(c.textContent).toContain(CONVENCAO);
    expect(c.textContent).not.toContain(NADA);
  });

  it('held while the selection loads: the series then is not the selection’s', () => {
    const c = renderWith({ ts: [2015, 2016].map((y) => ({ y, v: null, q_mass: null })),
      geoComboPending: true });
    expect(c.textContent).not.toContain(NADA);
  });
});

// ── Layers with no point in the window leave the stack, named under it (v1.108.58) ───────────
// With no basket, every code the recorte operated in ANY year was a layer of the value stack, those
// that operated only outside the window included: they drew nothing and took a place in the
// legend. MDIC COMEX, import, 2015–2018, prod 2026-12-18: in ES 31 of 40 layers, in Brazil 33 of
// 109. The quantity stacks dropped the same products with no word (the family came from the first
// point, and an empty window has none), and the eight herds of PPM were layers of the value stack
// with no value in any year.
describe('ViewValueVolume — layers with no point in the window leave the stack, named', () => {
  const CONV = { currency: 'BRL', correction: 'Nominal', autoScale: false };
  const ANOS = [2018, 2019, 2020];
  const ts = ANOS.map((y) => ({ y, v: 1, q_mass: 100, q_vol: 10 }));
  const ponto = (y, v, q, family) => ({ y, v, q, family });
  const stackOf = (key, label) => stackedCalls.find((p) => p.valueKey === key && (!label || p.label === label));
  const codes = (call) => (call ? call.series.map((s) => s.code) : null);
  const card = (c, titulo) => [...c.querySelectorAll('.card')]
    .find((el) => (el.querySelector('.sh-title') || {}).textContent?.startsWith(titulo));
  const renderWith = (filtered, { families = ['mass', 'volume'], database = 'mdic_comex', conv = CONV } = {}) => {
    stubGlobals({ ts, yearStart: 2018, yearEnd: 2020, geoComboPending: false, ...filtered },
      { autoScale: conv.autoScale });
    return render(
      <ViewValueVolume families={families} summary={{}} database={database} conventions={conv} />,
    ).container;
  };
  // Two products with points (one per family) and one with an empty window.
  const base = (extra = {}) => ({
    products: [
      { code: 'P1', name: 'Açaí', family: 'mass' },
      { code: 'P2', name: 'Madeira', family: 'volume' },
      { code: 'P3', name: 'Castanha', family: 'mass' },
    ],
    productTS: {
      P1: ANOS.map((y) => ponto(y, 0.5, 50, 'mass')),
      P2: ANOS.map((y) => ponto(y, 0.5, 5, 'volume')),
      P3: [],
    },
    ...extra,
  });
  const SEM_REGISTRO_UM = 'Sem registro na janela: Castanha. Nenhum ano da janela selecionada traz '
    + 'registro dele, por isso não entra no empilhamento.';

  it('a layer with no point in the window leaves the value stack and its legend, and is named', () => {
    const c = renderWith(base());
    expect(codes(stackOf('v'))).toEqual(['P1', 'P2']);
    // Named in the value card AND in its family's card, the two stacks it would have been in.
    expect(card(c, 'Empilhamento por produto').textContent).toContain(SEM_REGISTRO_UM);
    expect(card(c, 'Produtos em massa').textContent).toContain(SEM_REGISTRO_UM);
    expect(card(c, 'Produtos em volume').textContent).not.toContain('Sem registro na janela');
  });

  it('a layer of measured zeros stays, beside one with no point that leaves', () => {
    const fx = base();
    fx.products.push({ code: 'P4', name: 'Cupuaçu', family: 'mass' });
    fx.productTS.P4 = ANOS.map((y) => ponto(y, 0, 0, 'mass'));
    renderWith(fx);
    expect(codes(stackOf('v'))).toEqual(['P1', 'P2', 'P4']);
    expect(codes(stackOf('q', 't'))).toEqual(['P1', 'P4']);
    const zeros = stackOf('v').series.find((s) => s.code === 'P4');
    expect(zeros.data.map((d) => d.v)).toEqual([0, 0, 0]);
  });

  it('a herd leaves the value stack by its kind, first, under "Efetivo de rebanho"', () => {
    const c = renderWith({
      products: [
        { code: 'B1', name: 'Suíno - total', family: 'count', measure_kind: 'stock' },
        { code: 'B2', name: 'Bovino', family: 'count', measure_kind: 'stock' },
        { code: 'L1', name: 'Leite', family: 'volume', measure_kind: 'flow' },
        { code: 'O1', name: 'Ovos de galinha', family: 'count', measure_kind: 'flow' },
      ],
      productTS: {
        B1: ANOS.map((y) => ponto(y, null, 40, 'count')),
        // A herd is out by its kind, even if a value ever reached its rows.
        B2: ANOS.map((y) => ponto(y, 0.2, 200, 'count')),
        L1: ANOS.map((y) => ponto(y, 0.7, 30, 'volume')),
        O1: ANOS.map((y) => ponto(y, 0.1, 9, 'count')),
      },
    }, { families: ['count', 'volume'], database: 'ibge_ppm' });
    expect(codes(stackOf('v'))).toEqual(['L1', 'O1']);
    expect(card(c, 'Empilhamento por produto').textContent).toContain(
      'Efetivo de rebanho: Bovino, Suíno - total. O efetivo é um estoque, sem valor monetário, e não '
      + 'entra no empilhamento.');
    expect(c.textContent).not.toContain('Sem valor nesta convenção');
  });

  it('points with no value in the convention: out of the value stack only, under their reason', () => {
    const fx = base();
    fx.productTS.P3 = ANOS.map((y) => ponto(y, null, 7, 'mass'));
    const c = renderWith(fx);
    expect(codes(stackOf('v'))).toEqual(['P1', 'P2']);
    expect(codes(stackOf('q', 't'))).toEqual(['P1', 'P3']);
    expect(card(c, 'Empilhamento por produto').textContent).toContain(
      'Sem valor nesta convenção: Castanha. Não tem valor nesta convenção em nenhum ano da janela, '
      + 'por isso não entra no empilhamento.');
    expect(card(c, 'Produtos em massa').textContent).not.toContain('Sem valor nesta convenção');
  });

  it('points with no quantity: out of their family stack only, under their reason', () => {
    const fx = base();
    fx.productTS.P3 = ANOS.map((y) => ponto(y, 0.3, null, 'mass'));
    const c = renderWith(fx);
    expect(codes(stackOf('v'))).toEqual(['P1', 'P2', 'P3']);
    expect(codes(stackOf('q', 't'))).toEqual(['P1']);
    expect(card(c, 'Produtos em massa').textContent).toContain(
      'Sem quantidade na janela: Castanha. A fonte não traz a quantidade dele em nenhum ano da '
      + 'janela, por isso não entra no empilhamento.');
  });

  it('the reasons agree in number: two products read "Não têm", "deles", "entram"', () => {
    const semValor = base();
    semValor.products.push({ code: 'P5', name: 'Babaçu', family: 'mass' });
    semValor.productTS.P3 = ANOS.map((y) => ponto(y, null, 7, 'mass'));
    semValor.productTS.P5 = ANOS.map((y) => ponto(y, null, 3, 'mass'));
    const c1 = renderWith(semValor);
    expect(card(c1, 'Empilhamento por produto').textContent).toContain(
      'Sem valor nesta convenção: Babaçu, Castanha. Não têm valor nesta convenção em nenhum ano da '
      + 'janela, por isso não entram no empilhamento.');

    const semQuantidade = base();
    semQuantidade.products.push({ code: 'P5', name: 'Babaçu', family: 'mass' });
    semQuantidade.productTS.P3 = ANOS.map((y) => ponto(y, 0.3, null, 'mass'));
    semQuantidade.productTS.P5 = ANOS.map((y) => ponto(y, 0.2, null, 'mass'));
    const c2 = renderWith(semQuantidade);
    expect(card(c2, 'Produtos em massa').textContent).toContain(
      'Sem quantidade na janela: Babaçu, Castanha. A fonte não traz a quantidade deles em nenhum ano '
      + 'da janela, por isso não entram no empilhamento.');
  });

  it('the family comes from the product: an empty window is named in its own family’s card', () => {
    const fx = base();
    fx.products[2] = { code: 'P3', name: 'Castanha', family: 'volume' };
    const c = renderWith(fx);
    expect(card(c, 'Produtos em volume').textContent).toContain(SEM_REGISTRO_UM);
    expect(card(c, 'Produtos em massa').textContent).not.toContain('Sem registro na janela');
  });

  it('past 10 names the list collapses: the count and the rule in view, every name one click away', () => {
    const fx = base();
    const nomes = Array.from({ length: 12 }, (_, i) => `Produto ${String(i + 1).padStart(2, '0')}`);
    nomes.forEach((name, i) => {
      fx.products.push({ code: `X${i}`, name, family: 'volume' });
      fx.productTS[`X${i}`] = [];
    });
    const c = renderWith(fx);
    const vol = card(c, 'Produtos em volume');
    expect(vol.textContent).toContain('Sem registro na janela: 12 produtos. Nenhum ano da janela '
      + 'selecionada traz registro deles, por isso não entram no empilhamento.');
    const lista = vol.querySelector('details');
    expect(lista.querySelector('summary').textContent).toBe('Ver quais');
    expect(lista.textContent).toContain(nomes.join(', '));
    // The value card names the 12 and Castanha: 13 in all.
    expect(card(c, 'Empilhamento por produto').textContent).toContain('Sem registro na janela: 13 produtos.');
  });

  it('a stack whose layers all leave draws no chart: its card names them', () => {
    const fx = base();
    fx.productTS.P2 = [];
    const c = renderWith(fx);
    expect(stackOf('q', 'm³')).toBeUndefined();
    expect(card(c, 'Produtos em volume').textContent).toContain(
      'Sem registro na janela: Madeira. Nenhum ano da janela selecionada traz registro dele, por '
      + 'isso não entra no empilhamento.');
  });

  it('a family with no product in the recorte: one sentence, no chart', () => {
    const fx = base();
    delete fx.productTS.P2;
    const c = renderWith(fx);
    expect(stackOf('q', 'm³')).toBeUndefined();
    expect(card(c, 'Produtos em volume').textContent).toContain(
      'Nenhum produto desta família de unidades tem registro no recorte.');
    // The mass card has layers: no sentence there.
    expect(card(c, 'Produtos em massa').textContent).not.toContain('Nenhum produto desta família');
  });

  it('the value card with no product at all: its own sentence, which names no family', () => {
    // A UF subset whose per-UF read answered with no product, beside a total above zero from the
    // UF grid: two reads, and only the data keeps them from disagreeing.
    const c = renderWith({ products: [], productTS: {}, productUfRequested: true });
    expect(stackOf('v')).toBeUndefined();
    const valor = card(c, 'Empilhamento por produto').textContent;
    expect(valor).toContain('Nenhum produto tem registro no recorte.');
    expect(valor).not.toContain('família');
    // Each quantity card keeps its family's sentence.
    expect(card(c, 'Produtos em massa').textContent).toContain(
      'Nenhum produto desta família de unidades tem registro no recorte.');
    expect(card(c, 'Produtos em volume').textContent).toContain(
      'Nenhum produto desta família de unidades tem registro no recorte.');
  });

  it('PEVS: a name both halves share reads its half in the stacks and in the notes', () => {
    const c = renderWith({
      products: [
        { code: '3433', name: 'Carvão vegetal', family: 'mass', tabela: '289' },
        { code: '3455', name: 'Carvão vegetal', family: 'mass', tabela: '291' },
        { code: '3403', name: 'Açaí (fruto)', family: 'mass', tabela: '289' },
        { code: '3434', name: 'Lenha', family: 'volume', tabela: '289' },
        { code: '3456', name: 'Lenha', family: 'volume', tabela: '291' },
      ],
      productTS: {
        3433: ANOS.map((y) => ponto(y, 0.1, 10, 'mass')),
        3455: ANOS.map((y) => ponto(y, 0.9, 90, 'mass')),
        3403: ANOS.map((y) => ponto(y, 0.4, 40, 'mass')),
        3434: ANOS.map((y) => ponto(y, 0.2, 2, 'volume')),
        3456: [],
      },
    }, { database: 'ibge_pevs' });
    const nomes = (call) => call.series.map((s) => s.name);
    // Object.entries lists integer-like keys in ascending order: 3403, 3433, 3434, 3455, 3456.
    expect(nomes(stackOf('v'))).toEqual(['Açaí (fruto)', 'Carvão vegetal · extração',
      'Lenha · extração', 'Carvão vegetal · silvicultura']);
    expect(nomes(stackOf('q', 't'))).toEqual(['Açaí (fruto)', 'Carvão vegetal · extração',
      'Carvão vegetal · silvicultura']);
    expect(card(c, 'Produtos em volume').textContent).toContain(
      'Sem registro na janela: Lenha · silvicultura.');
  });

  it('a product keeps its colour across the stacks, and the layers that stay keep theirs', () => {
    renderWith(base());
    const cor = (call, code) => call.series.find((s) => s.code === code).color;
    // The colour is the product's place among all of productTS's codes, the one main gave it.
    expect(cor(stackOf('v'), 'P1')).toBe('var(--viz-1)');
    expect(cor(stackOf('q', 't'), 'P1')).toBe('var(--viz-1)');
    expect(cor(stackOf('v'), 'P2')).toBe('var(--viz-2)');
    expect(cor(stackOf('q', 'm³'), 'P2')).toBe('var(--viz-2)');
  });

  it('with auto-scale on, an empty first layer no longer leaves the whole stack unscaled', () => {
    const fx = base();
    fx.products.unshift({ code: 'P0', name: 'Abacate', family: 'mass' });
    fx.productTS = { P0: [], ...fx.productTS };
    fx.productTS.P1 = ANOS.map((y) => ponto(y, 5, 50, 'mass'));
    renderWith(fx, { conv: { ...CONV, autoScale: true } });
    // 5 mi of R$ a year in P1: the stack reads in R$ (mi). Until v1.108.58 the empty P0, first
    // among productTS's codes, returned the whole stack unscaled, in R$.
    expect(stackOf('v').label).toBe('R$ (mi)');
    expect(codes(stackOf('v'))).toEqual(['P1', 'P2']);
  });
});
