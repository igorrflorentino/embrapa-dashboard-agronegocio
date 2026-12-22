// ViewConcentration.test.jsx — render coverage for the concentration view (H3).
// It carries REAL math (Gini/HHI/top-N), so this exercises that computation end to
// end, and it confirms the P3 dead-code removal (the unused `conv`) didn't break
// rendering. Worked fixture: UF values [75, 25] → HHI = 75² + 25² = 6250, Gini =
// 0.25; product values [60, 40].

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
// The REAL RecorteNote, registered on window exactly as main.jsx loads it: it is a pure
// four-line component, and stubbing it away would hide the very disclosure these views
// exist to carry.
import './RecorteNote.jsx';
// The REAL table registry + `labelProductRows` (filtersSchema.js): the products off the curve
// are labelled like the slices of Visão geral, and a missing helper must blow up.
import './filtersSchema.js';
// The REAL count rule: which counts may be added, and what each one is called.
import './countUnits.js';

// The REAL fmtPct (data.js, loaded by vitest.setup.js), kept before stubGlobals replaces it:
// the ranking tests of v1.108.27 read the digits it prints.
const REAL_FMT_PCT = window.fmtPct;

function stubGlobals(filtered) {
  window.applyFilters = () => filtered;
  // The stub must return '—' for absent, like the REAL fmtPct: with `(x || 0)` it
  // printed "0%" for null, and a refusal appeared as "0% de concentração" — the
  // opposite claim. A stub that diverges from the original does not test the original.
  window.fmtPct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);
  window.isCanonicalUf = () => true;
  window.dataStore = { meta: () => null };
  window.KpiCardSpark = ({ label, value, sub }) => (
    <div className="kpi" data-label={label}>
      <span className="kpi-value">{value}</span>
      <span className="kpi-sub">{sub}</span>
    </div>
  );
  window.SectionHeader = () => null;
  window.LorenzCurve = () => null;
  window.LoadErrorNote = ({ error }) => (error ? <div className="load-err">{String(error)}</div> : null);
}

let ViewConcentration;

beforeEach(async () => {
  await import('./ViewConcentration.jsx'); // registers window.ViewConcentration
  ViewConcentration = window.ViewConcentration;
});

afterEach(() => cleanup());

const FIXTURE = {
  ufDataFull: [
    { uf: 'PA', value: 75, real: true },
    { uf: 'SP', value: 25, real: true },
  ],
  ufData: [
    { uf: 'PA', value: 75, real: true },
    { uf: 'SP', value: 25, real: true },
  ],
  productTS: { P1: [{ y: 2020, v: 60 }], P2: [{ y: 2020, v: 40 }] },
  products: [
    { code: 'P1', name: 'Açaí' },
    { code: 'P2', name: 'Castanha' },
  ],
  yearEnd: 2020,
  ufLatestYear: 2020,
  ufYearPartial: false,
};

describe('ViewConcentration — Gini/HHI computation renders (H3)', () => {
  it('computes the geographic HHI and Gini from the UF distribution', () => {
    stubGlobals(FIXTURE);
    const { container } = render(<ViewConcentration summary={{}} conventions={{}} database="ibge_pevs" />);
    const byLabel = (l) =>
      container.querySelector(`.kpi[data-label="${l}"] .kpi-value`)?.textContent;
    expect(byLabel('HHI · geográfico (UF)')).toBe('6.250'); // 75² + 25², pt-BR thousands
    expect(byLabel('Gini · geográfico (UF)')).toBe('0,25'); // [25,75] Gini
    expect(byLabel('Concentração nas 5 maiores UFs')).toBe('100%'); // both UFs cover the total
  });

  it('falls back to product-only KPIs when the banco has no geography', () => {
    stubGlobals({ ...FIXTURE, ufDataFull: [], ufData: [] });
    const { container } = render(<ViewConcentration summary={{}} conventions={{}} database="ibge_pevs" />);
    // No geo → the product-distribution KPIs are shown instead (HHI 60² + 40² = 5200).
    const hhiProd = container.querySelector('.kpi[data-label="HHI · por produto"] .kpi-value');
    expect(hhiProd?.textContent).toBe('5.200');
  });
});

// A value-less herd basket (a stock, R$ 0 every year) must compute concentration on
// HEADCOUNT (q_count_stock) instead of an all-zero value — else Gini/HHI/Lorenz collapse.
// The count groups come from the REAL rule (countUnits.js), as applyFilters builds them.
const BOVINO = { code: 'P1', name: 'Bovino', family: 'count', measure_kind: 'stock', unit_native: 'Cabeças' };
const SUINO = { code: 'P2', name: 'Suíno', family: 'count', measure_kind: 'stock', unit_native: 'Cabeças' };
const OVOS = { code: 'P3', name: 'Ovos de galinha', family: 'count', measure_kind: 'flow', unit_native: 'Mil dúzias' };
const herdFixture = (products) => {
  const codes = products.map((p) => p.code);
  return {
    // The eggs' total is the LARGER one on purpose (as in Mato Grosso, where 3,80 bi eggs
    // sit beside 80,4 mi heads): a fallback that read it, or added it, would show it.
    ufDataFull: [
      { uf: 'MT', value: 0, q_count_stock: 75, q_count_flow: 100, real: true },
      { uf: 'SP', value: 0, q_count_stock: 25, q_count_flow: 900, real: true },
    ],
    ufData: [
      { uf: 'MT', value: 0, q_count_stock: 75, q_count_flow: 100, real: true },
      { uf: 'SP', value: 0, q_count_stock: 25, q_count_flow: 900, real: true },
    ],
    productTS: {
      P1: [{ y: 2020, v: 0, q: 60 }], P2: [{ y: 2020, v: 0, q: 40 }], P3: [{ y: 2020, v: 0, q: 1000 }],
    },
    products,
    selectedProducts: codes,
    countGroups: window.countGroups(products, codes),
    yearEnd: 2020,
    ufLatestYear: 2020,
    ufYearPartial: false,
  };
};

describe('ViewConcentration — value-less herd falls back to cabeças', () => {
  const byLabelIn = (container) => (l) =>
    container.querySelector(`.kpi[data-label="${l}"] .kpi-value`)?.textContent;

  it('computes geographic Gini/HHI on the herd when the basket has no value', () => {
    stubGlobals(herdFixture([BOVINO, SUINO]));
    const { container } = render(<ViewConcentration summary={{}} conventions={{}} database="ibge_ppm" />);
    const byLabel = byLabelIn(container);
    // same [75,25] distribution as the value case, now read from q_count_stock → HHI 6250, Gini 0,25
    expect(byLabel('HHI · geográfico (UF)')).toBe('6.250');
    expect(byLabel('Gini · geográfico (UF)')).toBe('0,25');
    // the onCount note explains the basis is headcount, not value
    expect(container.textContent).toContain('efetivo dos rebanhos');
    expect(container.textContent).toContain('cabeças');
  });

  it('reads the herd alone beside the eggs, and names the eggs it leaves out', () => {
    stubGlobals(herdFixture([BOVINO, SUINO, OVOS]));
    const { container } = render(<ViewConcentration summary={{}} conventions={{}} database="ibge_ppm" />);
    const byLabel = byLabelIn(container);
    // [75,25] again: the eggs ([100,900]) never enter, and heads + eggs ([175,925]) is no measure.
    expect(byLabel('HHI · geográfico (UF)')).toBe('6.250');
    expect(container.textContent).toContain('Fora desta leitura: Ovos de galinha');
    // The eggs HAVE value, just not in this convention: the note must not call the whole
    // basket value-less by nature.
    expect(container.textContent).not.toContain('não tem valor monetário');
    expect(container.textContent).toContain('não tem valor nesta convenção');
  });

  it('the product distribution ranks only the products of the group it reads', () => {
    // No geography: the product KPIs carry the reading. Herd only → 60² + 40² = 5200.
    // With the eggs (q 1000) it would be 1000/1100 of one product, an HHI of ~8.300.
    stubGlobals({ ...herdFixture([BOVINO, SUINO, OVOS]), ufDataFull: [], ufData: [] });
    const { container } = render(<ViewConcentration summary={{}} conventions={{}} database="ibge_ppm" />);
    expect(byLabelIn(container)('HHI · por produto')).toBe('5.200');
  });
});

describe('ViewConcentration — conjunto vazio não é "0% de concentração"', () => {
  it('a concentração top-N RECUSA quando não há nada a concentrar', () => {
    // `hasGeo` only requires UF ROWS, not positive values: a recorte whose products
    // produce nothing in any UF gets here with a full list and zeroed values.
    // `topNShare` did `total = 0 || 1` and returned 0/1 = 0 → "0%", which reads as
    // "nada concentrado" — the OPPOSITE claim of "there is no data".
    //
    // The right rule already existed 20 lines above, in the same file: the HHI returns `null`
    // and its comment explains exactly this reasoning ("um sinal de tudo-certo
    // sobre nada"). The Gini refuses with "n/d". Only the top-N had not received the rule.
    stubGlobals({
      ...FIXTURE,
      ufDataFull: [{ uf: 'PA', value: 0, real: true }, { uf: 'SP', value: 0, real: true }],
      ufData: [{ uf: 'PA', value: 0, real: true }, { uf: 'SP', value: 0, real: true }],
      productTS: { P1: [{ y: 2020, v: 0 }], P2: [{ y: 2020, v: 0 }] },
    });
    const { container } = render(<ViewConcentration summary={{}} conventions={{}} database="ibge_pevs" />);
    const byLabel = (l) =>
      container.querySelector(`.kpi[data-label="${l}"] .kpi-value`)?.textContent;
    expect(byLabel('Concentração nas 5 maiores UFs')).toBe('—');
    expect(byLabel('Concentração nos 3 maiores produtos')).toBe('—');
    // And the neighbours keep refusing as they already did — the change does not alter them.
    expect(byLabel('HHI · geográfico (UF)')).toBe('n/d');
    expect(byLabel('Gini · geográfico (UF)')).toBe('n/d');
  });

  it('com um único produtor, 100% é a resposta CERTA — não uma recusa', () => {
    // The floor is about the ABSENCE of a base, not a small base: a recorte with a single UF
    // really is 100% concentrated in it, and refusing here would lose the information.
    stubGlobals({
      ...FIXTURE,
      ufDataFull: [{ uf: 'PA', value: 42, real: true }],
      ufData: [{ uf: 'PA', value: 42, real: true }],
    });
    const { container } = render(<ViewConcentration summary={{}} conventions={{}} database="ibge_pevs" />);
    expect(
      container.querySelector('.kpi[data-label="Concentração nas 5 maiores UFs"] .kpi-value')?.textContent,
    ).toBe('100%');
  });
});

// ── Sob um recorte sub-UF (v1.108.2) ───────────────────────────────────────────────────
// While the recorte loaded, or after it failed, the UF grid was EMPTY for want of data, and
// the strip read "n/d · sem dados" and "de 0 UFs com produção" — a measurement of an empty
// recorte. The product half, meanwhile, read the NATIONAL per-product series under the
// recorte's chip. Now the geographic half waits ("…") or says it failed ("—"), and the
// product half is the recorte's own products in one year (recorteProducts.js).
describe('ViewConcentration — under a sub-UF recorte', () => {
  const kpi = (c, l) => c.querySelector(`.kpi[data-label="${l}"]`);
  const valor = (c, l) => kpi(c, l).querySelector('.kpi-value').textContent;
  const sub = (c, l) => kpi(c, l).querySelector('.kpi-sub').textContent;
  const TODOS = ['Gini · geográfico (UF)', 'HHI · geográfico (UF)',
    'Concentração nas 5 maiores UFs', 'Concentração nos 3 maiores produtos'];
  const RECORTE = {
    ...FIXTURE,
    yearStart: 2019,
    subUfRequested: true, subUfLoaded: true, subUfLoading: false, subUfLoadError: null,
    muniYearlySeries: [{ year: 2020, cityCode: 1505809, uf: 'PA', value: 1 }],
  };
  const LIDO = (products) => ({ products, loading: false, unavailable: false, loadError: null });
  let pbm;
  const renderWith = (extra, read = LIDO([])) => {
    stubGlobals({ ...RECORTE, ...extra });
    window.SectionHeader = ({ overline, title }) => (
      <div className="sh"><span className="sh-ov">{overline}</span><span className="sh-title">{title}</span></div>
    );
    pbm = vi.fn(() => read);
    window.productsByMunicipio = pbm;
    return render(
      <ViewConcentration summary={{ munis: ['1505809'] }} conventions={{}} database="ibge_pevs" />,
    ).container;
  };
  afterEach(() => { delete window.productsByMunicipio; });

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

  it('on its way: every number waits with "…", and nothing reads as an empty recorte', () => {
    const c = renderWith({ subUfLoaded: false, subUfLoading: true, ufData: [], muniYearlySeries: [] });
    for (const l of TODOS) expect(valor(c, l)).toBe('…');
    expect(sub(c, 'HHI · geográfico (UF)')).toBe('carregando o recorte sub-UF…');
    expect(sub(c, 'Concentração nos 3 maiores produtos')).toBe('carregando os produtos do recorte…');
    expect(c.textContent).not.toMatch(/sem dados|n\/d|de 0 UFs/);
    expect(c.textContent).toContain('Carregando o recorte territorial…');
    expect(c.querySelector('.load-err')).toBeNull();
    expect(pbm).not.toHaveBeenCalled();
  });

  it('failed: "—" everywhere, the error noted once, and nothing says it is still coming', () => {
    const c = renderWith({ subUfLoaded: false, subUfLoadError: 'HTTP 503', ufData: [], muniYearlySeries: [] });
    for (const l of TODOS) expect(valor(c, l)).toBe('—');
    expect(sub(c, 'Gini · geográfico (UF)')).toBe('recorte sub-UF não carregado');
    expect(sub(c, 'Concentração nos 3 maiores produtos')).toBe('recorte sub-UF não carregado');
    expect(c.querySelectorAll('.load-err')).toHaveLength(1);
    expect(c.textContent).not.toMatch(/sem dados|n\/d|[Cc]arregando/);
  });

  it('resolved: the product half is the recorte’s own products, in its year', () => {
    const c = renderWith({}, LIDO([
      { code: 'P1', name: 'Açaí', value: 90, q_count: null },
      { code: 'P2', name: 'Castanha', value: 10, q_count: null },
    ]));
    // Gini [10, 90] = 0,40 — the national FIXTURE.productTS [60, 40] would give 0,10.
    expect(c.textContent).toContain('Desigualdade entre produtos · Gini 0,40');
    expect(sub(c, 'Concentração nos 3 maiores produtos')).toBe('de 2 produtos no recorte');
    expect(c.textContent).toContain('Curva de Lorenz · por produto · 2020 · municípios do recorte');
    // The geographic half is the recorte's grid, shown as measured.
    expect(valor(c, 'HHI · geográfico (UF)')).toBe('6.250');
  });

  it.each([
    ['failed', { products: [], loading: false, unavailable: false, loadError: 'HTTP 500' },
      '—', 'produtos do recorte não carregados'],
    ['refused by the banco', { products: [], loading: false, unavailable: true, loadError: null },
      '—', 'sem composição por produto abaixo da UF'],
    ['on its way', { products: [], loading: true, unavailable: false, loadError: null },
      '…', 'carregando os produtos do recorte…'],
  ])('the products read %s holds the product half only', (_estado, read, marca, motivo) => {
    const c = renderWith({}, read);
    expect(valor(c, 'Concentração nos 3 maiores produtos')).toBe(marca);
    expect(sub(c, 'Concentração nos 3 maiores produtos')).toBe(motivo);
    expect(c.textContent).toContain(`Desigualdade entre produtos · Gini ${marca}`);
    expect(valor(c, 'HHI · geográfico (UF)')).toBe('6.250'); // the recorte's grid is in
  });

  it('measured empty: the recorte has no product of the basket — a real answer', () => {
    const c = renderWith({}, LIDO([]));
    expect(valor(c, 'Concentração nos 3 maiores produtos')).toBe('—');
    expect(sub(c, 'Concentração nos 3 maiores produtos')).toBe('de 0 produtos no recorte');
    expect(c.querySelector('.load-err')).toBeNull();
  });

});

// ── An active basket: the UF grid is its own (v1.108.26) ───────────────────────────────────
// Until its cube lands, or after it failed, an active basket's UF grid is EMPTY (applyFilters).
// Until v1.108.26 the grid was the snapshot's all-products one, and the geographic Gini and HHI
// measured the whole banco under the basket's chip, with a note beside them. The geographic half
// now waits ("…") or says it failed ("—"); the product half never read that grid, and stays.
describe('ViewConcentration — an active basket’s UF grid on its way or failed (v1.108.26)', () => {
  const GEO = ['Gini · geográfico (UF)', 'HHI · geográfico (UF)', 'Concentração nas 5 maiores UFs'];
  const PROD = 'Concentração nos 3 maiores produtos';
  const kpi = (c, l) => c.querySelector(`.kpi[data-label="${l}"]`);
  const valor = (c, l) => kpi(c, l).querySelector('.kpi-value').textContent;
  const sub = (c, l) => kpi(c, l).querySelector('.kpi-sub').textContent;
  const renderWith = (extra) => {
    stubGlobals({ ...FIXTURE, ufData: [], basketActive: true, basketNarrows: true, ...extra });
    window.SectionHeader = ({ overline, title }) => (
      <div className="sh"><span className="sh-ov">{overline}</span><span className="sh-title">{title}</span></div>
    );
    window.Icon = () => null;
    return render(<ViewConcentration summary={{ basket: ['P1', 'P2'] }} conventions={{}} database="ibge_pevs" />).container;
  };
  afterEach(() => { delete window.Icon; });

  it('on its way: the geographic half waits, and nothing reads as a basket in no UF', () => {
    const c = renderWith({ basketGridPending: true });
    for (const l of GEO) expect(valor(c, l)).toBe('…');
    expect(sub(c, 'HHI · geográfico (UF)')).toBe('carregando a cesta por UF…');
    expect(c.textContent).toContain('Carregando a distribuição por UF da cesta selecionada…');
    expect(c.textContent).not.toMatch(/sem dados|n\/d|de 0 UFs|todos os produtos/);
    expect(c.querySelector('[role="alert"]')).toBeNull();
    // The product half never read the UF grid: it stands, as measured.
    expect(valor(c, PROD)).toBe('100%');
    expect(sub(c, PROD)).toBe('de 2 produtos na cesta');
  });

  it('failed: "—", one alert naming the basket, and nothing says it is still coming', () => {
    const c = renderWith({ basketGeoLoadError: 'HTTP 503' });
    for (const l of GEO) expect(valor(c, l)).toBe('—');
    expect(sub(c, 'Gini · geográfico (UF)')).toBe('cesta por UF não carregada');
    const alertas = c.querySelectorAll('[role="alert"]');
    expect(alertas).toHaveLength(1);
    expect(alertas[0].textContent).toContain('Não foi possível carregar a distribuição por UF da cesta selecionada.');
    expect(alertas[0].textContent).toContain('A concentração geográfica (por UF) fica sem números');
    // Not the generic "os valores exibidos podem estar incompletos": no number by UF is shown.
    expect(c.querySelector('.load-err')).toBeNull();
    expect(c.textContent).not.toMatch(/[Cc]arregando|todos os produtos/);
    expect(valor(c, PROD)).toBe('100%');
    expect(sub(c, PROD)).toBe('de 2 produtos na cesta');
  });

  it('control: the basket’s grid is here, and the geographic half measures it', () => {
    const c = renderWith({ ufData: FIXTURE.ufData });
    expect(valor(c, 'HHI · geográfico (UF)')).toBe('6.250');
    expect(c.querySelector('[role="alert"]')).toBeNull();
  });
});

// ── Under a subset of UFs, the per-product half is the UFs' (v1.108.3) ────────────────
// The product half read Brazil's per-product series under a "1 UF" chip: Pará's concentration
// among products was the country's. applyFilters now hands the UFs' own series; while they are
// on their way, or after the read failed, the product half waits or says it failed — and the
// geographic half, which never read them, stays as measured.
describe('ViewConcentration — under a UF subset the product half is the UFs’ own', () => {
  const UF = { productUfRequested: true, productUfLoading: false, productUfLoadError: null, productUfUnavailable: false };
  const PROD = 'Concentração nos 3 maiores produtos';
  const kpi = (c, l) => c.querySelector(`.kpi[data-label="${l}"]`);
  const valor = (c, l) => kpi(c, l).querySelector('.kpi-value').textContent;
  const sub = (c, l) => kpi(c, l).querySelector('.kpi-sub').textContent;
  const renderWith = (extra) => {
    stubGlobals({ ...FIXTURE, yearStart: 2019, ...UF, ...extra });
    window.SectionHeader = ({ overline, title }) => (
      <div className="sh"><span className="sh-ov">{overline}</span><span className="sh-title">{title}</span></div>
    );
    window.Icon = () => null;
    return render(<ViewConcentration summary={{ states: ['PA'] }} conventions={{}} database="ibge_pevs" />).container;
  };
  afterEach(() => { delete window.Icon; });

  it('resolved: the product half is computed from the UFs’ series, with no note', () => {
    const c = renderWith({ productTS: { P1: [{ y: 2020, v: 90 }], P2: [{ y: 2020, v: 10 }] } });
    // Gini [10, 90] = 0,40 — Brazil's [60, 40] would give 0,10.
    expect(c.textContent).toContain('Desigualdade entre produtos · Gini 0,40');
    // No basket here: the two are every product above zero, never "na cesta".
    expect(sub(c, PROD)).toBe('de 2 produtos com valor acima de zero');
    expect(c.querySelector('.na-note')).toBeNull();
  });

  it('on its way: the product half waits with "…" and says why; the UF half stands', () => {
    const c = renderWith({ productUfLoading: true, productTS: {} });
    expect(valor(c, PROD)).toBe('…');
    expect(sub(c, PROD)).toBe('carregando as séries das UFs…');
    expect(c.textContent).toContain('Desigualdade entre produtos · Gini …');
    expect(c.textContent).toContain('Carregando as séries por produto das UFs escolhidas…');
    expect(c.textContent).not.toMatch(/de 0 produtos/);
    expect(valor(c, 'HHI · geográfico (UF)')).toBe('6.250');
    expect(c.querySelector('.load-err')).toBeNull();
  });

  it('failed: "—" with the reason, the error noted once, nothing still coming', () => {
    const c = renderWith({ productUfLoadError: 'HTTP 503', productTS: {} });
    expect(valor(c, PROD)).toBe('—');
    expect(sub(c, PROD)).toBe('séries das UFs não carregadas');
    expect(c.querySelectorAll('.load-err')).toHaveLength(1);
    expect(c.textContent).toContain('Não foi possível carregar as séries por produto das UFs escolhidas');
    expect(c.textContent).not.toMatch(/[Cc]arregando/);
    expect(valor(c, 'HHI · geográfico (UF)')).toBe('6.250');
  });

  it('a banco without series by UF: the national product half, and a note saying so', () => {
    const c = renderWith({ productUfUnavailable: true });
    expect(c.textContent).toContain('Desigualdade entre produtos · Gini 0,10');
    expect(c.querySelector('.na-note').textContent)
      .toContain('As séries por produto deste banco existem só para o Brasil inteiro');
  });
});

// ── The ranking of UFs: a digit for every share, the whole only at the end (v1.108.27) ──────
// PAM · açaí, 2025 (prod, 2026-11-29): "#9 CE 0,0% · #10 ES 0,0%" for two UFs above zero, and
// the running total "100,0%" from #9 on, with six UFs still to add and no word about the cut.
// Sixteen UFs shaped like that case: #9 and #10 under 0,05%, and #9 the first above 99,95%.
const UFS = [
  ['PA', 954000], ['AM', 25000], ['AP', 9000], ['BA', 6000], ['MA', 3000], ['RO', 1500],
  ['AC', 700], ['RR', 250], ['CE', 230], ['ES', 200],
  ['TO', 40], ['PI', 30], ['PE', 20], ['PB', 15], ['RN', 10], ['SE', 5],
];   // total 1.000.000; the six after #10 add 120
const comUfs = (pares) => {
  const rows = pares.map(([uf, value]) => ({ uf, name: uf, value, real: true }));
  return {
    ufDataFull: rows, ufData: rows,
    productTS: { P1: [{ y: 2025, v: 1 }] }, products: [{ code: 'P1', name: 'Açaí' }],
    yearEnd: 2025, ufLatestYear: 2025, ufYearPartial: false,
  };
};
const abrirRanking = (pares) => {
  stubGlobals(comUfs(pares));
  window.fmtPct = REAL_FMT_PCT;
  return render(<ViewConcentration summary={{}} conventions={{}} database="ibge_pam" />).container;
};
const linha = (c, uf) => {
  const row = [...c.querySelectorAll('.conc-row')].find((r) => r.querySelector('.conc-name').textContent.startsWith(uf));
  return [row.querySelector('.conc-share').textContent, row.querySelector('.conc-acc').textContent];
};

describe('ViewConcentration — the ranking of UFs keeps a digit and says where it cuts (v1.108.27)', () => {
  it('a UF above zero keeps a digit of its share: "0,02%", never "0,0%"', () => {
    const c = abrirRanking(UFS);
    expect(linha(c, 'CE')[0]).toBe('0,02%');
    expect(linha(c, 'ES')[0]).toBe('0,02%');
    expect(linha(c, 'PA')[0]).toBe('95,4%');
  });

  it('the running total stays below 100% while UFs remain: "99,97%" at #9, not "100,0%"', () => {
    const c = abrirRanking(UFS);
    expect(linha(c, 'RR')[1]).toBe('99,9%');
    expect(linha(c, 'CE')[1]).toBe('99,97%');
    expect(linha(c, 'ES')[1]).toBe('99,99%');
    expect([...c.querySelectorAll('.conc-acc')].map((e) => e.textContent)).not.toContain('100,0%');
  });

  it('the cut at ten is said, with what the other UFs add', () => {
    const c = abrirRanking(UFS);
    expect(c.querySelectorAll('.conc-row')).toHaveLength(10);
    expect(c.querySelector('.conc-cut').textContent.replace(/\s+/g, ' ').trim())
      .toBe('As 10 maiores das 16 UFs com valor acima de zero em 2025. As outras 6 somam 0,01%.');
  });

  it('one UF past the cut is said in the singular', () => {
    const c = abrirRanking([...UFS.slice(0, 10), ['TO', 120]]);
    expect(c.querySelector('.conc-cut').textContent.replace(/\s+/g, ' ').trim())
      .toBe('As 10 maiores das 11 UFs com valor acima de zero em 2025. A outra soma 0,01%.');
  });

  it('control: a list that ends inside ten closes on "100,0%", and names no cut', () => {
    const c = abrirRanking([['PA', 75], ['SP', 25]]);
    expect(linha(c, 'PA')).toEqual(['75,0%', '75,0%']);
    expect(linha(c, 'SP')).toEqual(['25,0%', '100,0%']);
    expect(c.querySelector('.conc-cut')).toBeNull();
  });

  it('the five largest of seven read "99,996%" over "de 7 UFs com produção", not "100,0%"', () => {
    const c = abrirRanking([['PA', 999000], ['AM', 500], ['AP', 300], ['BA', 100], ['MA', 60],
      ['RO', 30], ['AC', 10]]);
    const kpi = c.querySelector('.kpi[data-label="Concentração nas 5 maiores UFs"]');
    expect(kpi.querySelector('.kpi-value').textContent).toBe('99,996%');
    expect(kpi.querySelector('.kpi-sub').textContent).toBe('de 7 UFs com produção');
  });

  it('control: when the five are every UF, the share is the whole', () => {
    const c = abrirRanking([['PA', 999000], ['AM', 500], ['AP', 300]]);
    const kpi = c.querySelector('.kpi[data-label="Concentração nas 5 maiores UFs"]');
    expect(kpi.querySelector('.kpi-value').textContent).toBe('100,0%');
  });
});

// ── The products off the curve, named ───────────────────────────────────────────────────────
// The per-product curve uses only those with a value above zero at the last point of the window, and the
// others came out unnamed. ES, import, no basket (measured 2026-12-12): 31 of the 39 codes that ES
// imported end the window at zero, almost all at the COMEX rule's zero (no row: the source
// records every operation, and there was none). Each goes to a list with its reason, as
// the Visão geral names what the donut leaves out; and with no basket the KPI does not say "na cesta".
describe('ViewConcentration — the products the curve leaves out are named', () => {
  const PROD = 'Concentração nos 3 maiores produtos';
  const sub = (c) => c.querySelector(`.kpi[data-label="${PROD}"] .kpi-sub`).textContent;
  const PRODUTOS = [
    { code: 'P1', name: 'Arroz' }, { code: 'P2', name: 'Coco' }, { code: 'P3', name: 'Milho' },
    { code: 'P4', name: 'Soja' }, { code: 'P5', name: 'Trigo' }, { code: 'P6', name: 'Cacau' },
  ];
  const zeroDaRegra = (y) => ({ y, v: 0, q: 0, noRow: true });
  const renderWith = (extra, database = 'mdic_comex', summary = {}) => {
    stubGlobals({ ...FIXTURE, products: PRODUTOS, yearEnd: 2026, ...extra });
    // 2026 is partial, as in COMEX.
    window.dataStore = {
      meta: () => ({ latest: { yearComplete: false, completeYear: 2025, monthsInLatestYear: 10 } }),
    };
    return render(
      <ViewConcentration summary={summary} conventions={{}} database={database} />,
    ).container;
  };

  it('each with its reason: no operation, a registered zero, no point in the window', () => {
    const c = renderWith({
      productTS: {
        P1: [{ y: 2025, v: 5 }, { y: 2026, v: 8 }],
        P2: [{ y: 2025, v: 3 }, { y: 2026, v: 2 }],
        // Last row in 2016; the rule wrote the years after it at 0.
        P3: [{ y: 2016, v: 40 }, zeroDaRegra(2026)],
        P4: [{ y: 2025, v: 1 }, zeroDaRegra(2026)],
        P5: [{ y: 2026, v: 0, q: 0 }],
        P6: [],
      },
    });
    expect(c.textContent).toContain('Nenhuma operação registrada em 2026 (parcial): Milho, Soja. A '
      + 'fonte registra toda operação, e não há operação deles nesse ano. O valor é zero, por isso não '
      + 'entram na curva.');
    expect(c.textContent).toContain('Valor zero em 2026 (parcial): Trigo. A fonte o registra nesse ano '
      + 'com valor zero, por isso não entra na curva.');
    expect(c.textContent).toContain('Sem registro na janela: Cacau. Nenhum ano da janela selecionada '
      + 'traz registro dele, por isso não entra na curva.');
    expect(sub(c)).toBe('de 2 produtos com valor acima de zero');
  });

  it('a list whose products end in different years names no year, and says whose it is', () => {
    // A code whose period ended in 1999 enters with that year's zero, another with 2026's.
    const c = renderWith({
      productTS: {
        P1: [{ y: 2026, v: 8 }],
        P3: [{ y: 1998, v: 4 }, zeroDaRegra(1999)],
        P4: [{ y: 2025, v: 1 }, zeroDaRegra(2026)],
      },
    });
    expect(c.textContent).toContain('Nenhuma operação registrada: Milho, Soja. A fonte registra toda '
      + 'operação, e não há operação deles no ano mais recente de cada um na janela. O valor é zero, '
      + 'por isso não entram na curva.');
  });

  it('with a basket under a UF subset: the place in the sentence, and "na cesta" in the KPI', () => {
    const c = renderWith({
      basketActive: true,
      basketNarrows: true,
      productUfRequested: true,
      productTS: { P1: [{ y: 2026, v: 8 }], P2: [{ y: 2026, v: 2 }], P3: [zeroDaRegra(2026)] },
    }, 'mdic_comex', { states: ['BA', 'ES'] });
    expect(c.textContent).toContain('Nenhuma operação registrada em 2026 (parcial): Milho. A fonte '
      + 'registra toda operação, e não há operação dele nas UFs escolhidas nesse ano. O valor é zero, '
      + 'por isso não entra na curva.');
    expect(sub(c)).toBe('de 2 produtos na cesta');
  });

  it('one UF chosen: the sentence says "na UF escolhida", never UFs nobody chose', () => {
    const c = renderWith({
      productUfRequested: true,
      productTS: { P1: [{ y: 2026, v: 8 }], P3: [zeroDaRegra(2026)] },
    }, 'mdic_comex', { states: ['ES'] });
    expect(c.textContent).toContain('não há operação dele na UF escolhida nesse ano.');
    expect(c.textContent).not.toContain('UFs escolhidas');
  });

  it('a basket in a banco with no UF grid (UN Comtrade) is "na cesta" all the same', () => {
    // applyFilters reports it as narrowing the products (basketNarrows) without a cube to ask
    // for (basketActive): the product half is the basket's either way.
    const c = renderWith({
      basketNarrows: true, basketActive: false, ufDataFull: [], ufData: [],
      productTS: { P1: [{ y: 2025, v: 8 }], P2: [{ y: 2025, v: 2 }] },
    }, 'un_comtrade', { basket: ['P1', 'P2'] });
    expect(sub(c)).toBe('de 2 produtos na cesta');
  });

  it('control: every product above zero, and no list is drawn', () => {
    const c = renderWith({ productTS: { P1: [{ y: 2020, v: 60 }], P2: [{ y: 2020, v: 40 }] } }, 'ibge_pevs');
    expect(c.textContent).not.toMatch(/Nenhuma operação|Valor zero|Sem registro|Sem valor nesta/);
  });
});

// ── On value, a herd is a herd ────────────────────────────────────────────────────────────────
// PPM, Brasil, no basket (read on the panel, 2026-12-12): "Sem valor nesta convenção: Bovino,
// Bubalino, Caprino, Codornas, Equino, Galináceos - total, Ovino, Suíno - total. Não têm valor
// nesta convenção em 2025, por isso não entram na curva." A herd's value is not missing for want of
// a convention: it is a stock, with no value in any. As in the Visão geral (isHerd), it goes to
// "Efetivo de rebanho", tested before any other reason, on both paths, the national one and the
// recorte's; on the efetivo's own count it is the curve itself, and nothing changes.
describe('ViewConcentration — on value, a herd is named as a herd, never as a missing value', () => {
  const PROD = 'Concentração nos 3 maiores produtos';
  const sub = (c) => c.querySelector(`.kpi[data-label="${PROD}"] .kpi-sub`).textContent;
  const REGRA = 'O efetivo é um estoque, sem valor monetário, e não entra na curva.';
  const LEITE = { code: 'F1', name: 'Leite', family: 'volume', measure_kind: 'flow', unit_native: 'Mil litros' };
  const MEL = { code: 'F2', name: 'Mel de abelha', family: 'massa', measure_kind: 'flow', unit_native: 'Quilogramas' };
  const BOI = { ...BOVINO, code: 'H1' };
  const PORCO = { ...SUINO, code: 'H2', name: 'Suíno - total' };
  const COM_VALOR = { F1: [{ y: 2025, v: 70, q: 35 }], F2: [{ y: 2025, v: 30, q: 1 }] };
  const renderPpm = (productTS) => {
    stubGlobals({ ...FIXTURE, products: [LEITE, MEL, BOI, PORCO], productTS, yearEnd: 2025 });
    return render(<ViewConcentration summary={{}} conventions={{}} database="ibge_ppm" />).container;
  };

  it('the herds the snapshot carries with no value go to "Efetivo de rebanho"', () => {
    const c = renderPpm({
      ...COM_VALOR, H1: [{ y: 2025, v: null, q: 230 }], H2: [{ y: 2025, v: null, q: 40 }],
    });
    expect(c.textContent).toContain(`Efetivo de rebanho: Bovino, Suíno - total. ${REGRA}`);
    expect(c.textContent).not.toContain('valor nesta convenção');
    expect(sub(c)).toBe('de 2 produtos com valor acima de zero');
  });

  it('tested first: a herd at zero, or with no point in the window, is still a herd', () => {
    const c = renderPpm({ ...COM_VALOR, H1: [{ y: 2025, v: 0, q: 230 }], H2: [] });
    expect(c.textContent).toContain(`Efetivo de rebanho: Bovino, Suíno - total. ${REGRA}`);
    expect(c.textContent).not.toMatch(/Valor zero|Sem registro na janela|Sem valor nesta/);
  });

  it('the predicate that names it keeps it out of the curve, whatever value a stock row carries', () => {
    const c = renderPpm({
      ...COM_VALOR, H1: [{ y: 2025, v: 50, q: 230 }], H2: [{ y: 2025, v: null, q: 40 }],
    });
    expect(sub(c)).toBe('de 2 produtos com valor acima de zero');
    expect(c.textContent).toContain('Efetivo de rebanho: Bovino, Suíno - total.');
  });

  it('control: a flow with no value in the convention is still "Sem valor nesta convenção"', () => {
    const c = renderPpm({
      F1: [{ y: 2025, v: 70, q: 35 }], F2: [{ y: 2025, v: null, q: 1 }],
      H1: [{ y: 2025, v: null, q: 230 }], H2: [{ y: 2025, v: null, q: 40 }],
    });
    expect(c.textContent).toContain('Sem valor nesta convenção: Mel de abelha. Não tem valor nesta '
      + 'convenção em 2025, por isso não entra na curva.');
    expect(c.textContent).toContain('Efetivo de rebanho: Bovino, Suíno - total.');
  });

  it('on the herd’s own count the herd IS the curve, and no herd list is drawn', () => {
    stubGlobals(herdFixture([BOVINO, SUINO]));
    const c = render(<ViewConcentration summary={{}} conventions={{}} database="ibge_ppm" />).container;
    expect(c.textContent).toContain('efetivo dos rebanhos');
    expect(sub(c)).toBe('de 2 produtos com efetivo acima de zero');
    expect(c.textContent).not.toContain('Efetivo de rebanho');
  });

  it('under a sub-UF recorte: the rows carry measure_kind, and the herd is named the same way', () => {
    stubGlobals({
      ...FIXTURE, yearStart: 2024, yearEnd: 2025,
      subUfRequested: true, subUfLoaded: true, subUfLoading: false, subUfLoadError: null,
      muniYearlySeries: [{ year: 2025, cityCode: 3200102, uf: 'ES', value: 1 }],
    });
    window.productsByMunicipio = () => ({
      loading: false, unavailable: false, loadError: null,
      products: [
        { code: 'F1', name: 'Leite', measure_kind: 'flow', value: 9, q_count: null },
        { code: 'H1', name: 'Bovino', measure_kind: 'stock', value: null, q_count: 12 },
        { code: 'H2', name: 'Suíno - total', measure_kind: 'stock', value: null, q_count: 3 },
      ],
    });
    try {
      const c = render(
        <ViewConcentration summary={{ munis: ['3200102'] }} conventions={{}} database="ibge_ppm" />,
      ).container;
      expect(c.textContent).toContain(`Efetivo de rebanho: Bovino, Suíno - total. ${REGRA}`);
      expect(c.textContent).not.toContain('valor nesta convenção');
      expect(sub(c)).toBe('de 1 produto no recorte');
    } finally {
      delete window.productsByMunicipio;
    }
  });
});
