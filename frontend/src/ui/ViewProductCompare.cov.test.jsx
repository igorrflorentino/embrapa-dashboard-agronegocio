// ViewProductCompare.cov.test.jsx — render coverage for the multi-commodity compare
// view (normalized base-100 series, accumulated change / CAGR table, pairwise Pearson
// correlation). The view composes a handful of window.* metric/series helpers + chart
// widgets and branches on the selection (top-3 default, ≤4 cap, single-product → no
// correlation), the stock-vs-flow basis (q vs v, value-less herd indexes on headcount),
// and the mixed-basis honesty note. Following the ViewGeography/ViewRebanho .cov pattern
// we stub every window.* dependency so each branch is exercised deterministically.
//
// ViewProductCompare reads React hooks off the GLOBAL `React` (the prototype convention —
// `const { useState: usePCState } = React` runs at import time), so we set
// globalThis.React / window.React BEFORE importing the view.

import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
// The REAL registry of tables + `labelProductRows` (filtersSchema.js). The call in the view is
// DELIBERATELY unconditional: a missing helper must blow up, not go back to silently labelling
// two halves of PEVS with the same name.
import './filtersSchema.js';

// The REAL growth helpers (seriesUtils.js and data.js, loaded by vitest.setup.js), kept before
// any stubGlobals call replaces them: the one-year tests at the end check the rule, and the
// stand-ins below know nothing of a span of zero years.
const REAL_GROWTH = {
  accumPct: window.accumPct, cagrPct: window.cagrPct, spanYears: window.spanYears,
  fmtSigned: window.fmtSigned,
};
// The real correlation, for the same reason: the stand-in answers 0,5 for any pair of products.
const REAL_PEARSON = window.pearsonByYear;

let multiLineProps;

function stubGlobals(filtered) {
  window.applyFilters = () => filtered;
  window.DEFAULT_CONVENTIONS = { currency: 'BRL', correction: 'IPCA' };

  // Metric/series helpers — simple, predictable math so branches are assertable.
  window.cagrPct = (m0, mT, span) => (m0 && span ? ((mT / m0) ** (1 / span) - 1) * 100 : 0);
  window.spanYears = (win) => (win.length ? win[win.length - 1].y - win[0].y : 0);
  window.accumPct = (m0, mT) => (m0 ? ((mT - m0) / m0) * 100 : 0);
  window.pearsonByYear = (a, b) => (a === b ? 1 : 0.5);
  window.corrColor = () => 'var(--ok)';
  window.formatValue = (v) => `val:${v}`;
  window.formatCountQty = (v) => `count:${v}`;
  // Echoes the product it was given: the magnitude of a row is that row's product, in its
  // family's unit (the real formatter is tested in MetricConventions.cov.test.jsx).
  window.formatProductQty = (p, v) => `${p.family}:${p.unit_native || '?'}:${v}`;
  window.fmtSigned = (x, d) => (x >= 0 ? '+' : '') + (x || 0).toFixed(d ?? 0) + '%';
  window.UNIT_FAMILIES = {
    mass: { label: 'Massa' },
    volume: { label: 'Volume' },
    count: { label: 'Contagem' },
  };

  // NotApplicableNote with the real atom's rule (Atoms.jsx): one line per message, nothing
  // when every message is empty — a stub that renders an empty box hides a real "nothing".
  window.NotApplicableNote = ({ note }) => {
    const msgs = note ? Object.values(note).filter(Boolean) : [];
    return msgs.length ? <div className="na-note">{msgs.join(' ')}</div> : null;
  };
  // Composed widgets — capture / render markers.
  window.SectionHeader = ({ overline, title, action }) => (
    <div className="sh">
      <span className="sh-ov">{overline}</span>
      <span className="sh-title">{title}</span>
      <span className="sh-action">{action}</span>
    </div>
  );
  window.MultiLineChart = (props) => {
    multiLineProps = props;
    return <div className="mlc" />;
  };
}

let ViewProductCompare;

beforeEach(async () => {
  multiLineProps = undefined;
  globalThis.React = React;
  window.React = React;
  await import('./ViewProductCompare.jsx'); // registers window.ViewProductCompare
  ViewProductCompare = window.ViewProductCompare;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// Three flow commodities with full value series. P3 has the lowest latest value so the
// top-3 default keeps all three (each over a 2018→2020 window).
function flowFixture(overrides = {}) {
  return {
    selectedProducts: ['P1', 'P2', 'P3'],
    allProductTS: {
      P1: [
        { y: 2018, v: 100, q: 10 },
        { y: 2019, v: 150, q: 12 },
        { y: 2020, v: 200, q: 14 },
      ],
      P2: [
        { y: 2018, v: 80, q: 8 },
        { y: 2019, v: 90, q: 9 },
        { y: 2020, v: 120, q: 11 },
      ],
      P3: [
        { y: 2018, v: 40, q: 4 },
        { y: 2019, v: 50, q: 5 },
        { y: 2020, v: 60, q: 6 },
      ],
    },
    products: [
      { code: 'P1', name: 'Açaí', family: 'mass' },
      { code: 'P2', name: 'Castanha', family: 'mass' },
      { code: 'P3', name: 'Pó de carnaúba', family: 'mass' },
    ],
    yearStart: 2018,
    yearEnd: 2020,
  };
}

describe('ViewProductCompare — smoke + default top-3 selection', () => {
  it('renders the selector, normalized chart, metrics table and correlation matrix', () => {
    stubGlobals(flowFixture());
    const { container } = render(
      <ViewProductCompare summary={{}} conventions={{}} database="ibge_pevs" />
    );
    // Selector chips for every available product.
    const chips = [...container.querySelectorAll('.pp-chip')];
    expect(chips.length).toBe(3);
    expect(container.textContent).toContain('Comparar produtos');
    // Normalized series fed to MultiLineChart — base 100 at yearStart for each product.
    expect(multiLineProps).toBeTruthy();
    expect(multiLineProps.series.length).toBe(3);
    expect(multiLineProps.series[0].data[0].v).toBe(100); // base 100 at yearStart
    // Metrics table renders one row per default-selected product (top 3).
    const rows = container.querySelectorAll('.pc-table tbody tr');
    expect(rows.length).toBe(3);
    // Flow rows show value magnitude (vT * 1e6 via formatValue).
    expect(container.textContent).toContain('val:'); // formatValue marker present
    // Correlation matrix rendered (≥2 products) — diagonal dashes.
    expect(container.querySelector('.pc-corr')).toBeTruthy();
    expect(container.textContent).toContain('—'); // diagonal cell
  });

  it('desambigua duas metades do PEVS que dividem o nome, nos TRÊS lugares que o exibem', () => {
    // Choosing both halves of the same product is possible — the basket picker shows the
    // codes —, and the legend, the metrics table and the series name displayed "Carvão
    // vegetal" twice, without saying which is which. (The correlation matrix already showed the
    // CODE and so never had the problem.) The disambiguation comes from the table, the third
    // component of the product's identity.
    const fx = flowFixture();
    fx.products = [
      { code: 'P1', name: 'Carvão vegetal', family: 'mass', tabela: '291' },
      { code: 'P2', name: 'Carvão vegetal', family: 'mass', tabela: '289' },
      { code: 'P3', name: 'Açaí (fruto)', family: 'mass', tabela: '289' },
    ];
    stubGlobals(fx);
    const { container } = render(
      <ViewProductCompare summary={{}} conventions={{}} database="ibge_pevs" />
    );

    const legenda = [...container.querySelectorAll('.pc-legend-item')].map((n) => n.textContent.trim());
    expect(new Set(legenda).size, `legenda repetida: ${legenda}`).toBe(legenda.length);
    expect(legenda).toEqual([
      'Carvão vegetal · silvicultura',
      'Carvão vegetal · extração',
      'Açaí (fruto)',   // unique name → no suffix
    ]);

    // The METRICS table uses the same label — three surfaces, one computation. Scoped
    // to the first table: the correlation matrix just below is another one, and it has always shown
    // the CODE (so it never had the defect).
    const metricas = container.querySelectorAll('table')[0];
    const primeiraColuna = [...metricas.querySelectorAll('tbody tr')]
      .map((r) => r.cells[0]?.textContent.trim()).filter(Boolean);
    expect(primeiraColuna).toEqual(legenda);
    expect(new Set(primeiraColuna).size).toBe(primeiraColuna.length);
  });

  it('flags a mixed-family basket with the honest indexing caveat', () => {
    const fx = flowFixture();
    // Make P2 a different family → mixedBasis true → caveat note rendered.
    fx.products = [
      { code: 'P1', name: 'Açaí', family: 'mass' },
      { code: 'P2', name: 'Castanha', family: 'volume' },
      { code: 'P3', name: 'Pó de carnaúba', family: 'mass' },
    ];
    stubGlobals(fx);
    const { container } = render(
      <ViewProductCompare summary={{}} conventions={{}} database="ibge_pevs" />
    );
    expect(container.textContent).toContain('mistura famílias');
  });

  it('a unit family the registry does not know is named "não identificada", and the screen stands', () => {
    // UN Comtrade, every reporter (measured on prod 2026-11-27): the rows of 440335 publish no
    // unit, the API serves family 'desconhecida', and UNIT_FAMILIES[family].label threw —
    // "Cannot read properties of undefined (reading 'label')" in place of the perspective.
    const fx = flowFixture();
    fx.products = [
      { code: 'P1', name: 'Toras de Tiama, Mansonia, Ilomba, Dibetou, Limba e Azobé', family: 'desconhecida' },
      { code: 'P2', name: 'Madeira em bruto, tratada', family: 'volume' },
      { code: 'P3', name: 'Pó de carnaúba', family: 'mass' },
    ];
    stubGlobals(fx);
    const { container } = render(
      <ViewProductCompare summary={{}} conventions={{}} database="un_comtrade" />
    );
    const familias = [...container.querySelectorAll('table')[0].querySelectorAll('tbody tr')]
      .map((r) => r.cells[r.cells.length - 1].textContent);
    expect(familias).toEqual(['não identificada', 'Volume', 'Massa']);
  });
});

describe('ViewProductCompare — selection toggling', () => {
  it('deselecting a product drops it from the metrics table', () => {
    stubGlobals(flowFixture());
    const { container } = render(
      <ViewProductCompare summary={{}} conventions={{}} database="ibge_pevs" />
    );
    expect(container.querySelectorAll('.pc-table tbody tr').length).toBe(3);
    // Click the first (selected) chip → toggle it off.
    const firstChip = container.querySelector('.pp-chip.on');
    fireEvent.click(firstChip);
    expect(container.querySelectorAll('.pc-table tbody tr').length).toBe(2);
  });

  it('caps the active selection at 4 — a 5th product cannot be added', () => {
    const fx = flowFixture();
    // Five products, all with series; default keeps top-3, two are off.
    fx.selectedProducts = ['P1', 'P2', 'P3', 'P4', 'P5'];
    fx.allProductTS = {
      ...fx.allProductTS,
      P4: [
        { y: 2018, v: 30, q: 3 },
        { y: 2020, v: 35, q: 4 },
      ],
      P5: [
        { y: 2018, v: 20, q: 2 },
        { y: 2020, v: 25, q: 3 },
      ],
    };
    fx.products = [
      ...fx.products,
      { code: 'P4', name: 'Babaçu', family: 'mass' },
      { code: 'P5', name: 'Buriti', family: 'mass' },
    ];
    stubGlobals(fx);
    const { container } = render(
      <ViewProductCompare summary={{}} conventions={{}} database="ibge_pevs" />
    );
    // Default top-3 active. Add P4 (off chip) → now 4 active.
    const offChips = [...container.querySelectorAll('.pp-chip:not(.on)')];
    expect(offChips.length).toBe(2);
    fireEvent.click(offChips[0]);
    expect(container.querySelectorAll('.pc-table tbody tr').length).toBe(4);
    // The remaining off chip is now at-cap → disabled, clicking is a no-op.
    const stillOff = container.querySelector('.pp-chip:not(.on)');
    expect(stillOff.className).toContain('disabled');
    fireEvent.click(stillOff);
    expect(container.querySelectorAll('.pc-table tbody tr').length).toBe(4); // capped
  });
});

describe('ViewProductCompare — single-product + value-less herd branches', () => {
  it('shows the "select ≥2" note instead of a correlation matrix for one product', () => {
    const fx = flowFixture();
    fx.selectedProducts = ['P1'];
    fx.allProductTS = { P1: fx.allProductTS.P1 };
    fx.products = [{ code: 'P1', name: 'Açaí', family: 'mass' }];
    stubGlobals(fx);
    const { container } = render(
      <ViewProductCompare summary={{}} conventions={{}} database="ibge_pevs" />
    );
    expect(container.querySelectorAll('.pc-table tbody tr').length).toBe(1);
    // < 2 products → correlation matrix replaced by the prompt note.
    expect(container.querySelector('.pc-corr')).toBeFalsy();
    expect(container.textContent).toContain('ao menos 2 produtos');
  });

  it('indexes an all-stock (herd) basket on headcount and labels it "do efetivo"', () => {
    const fx = {
      selectedProducts: ['2670', '2675'],
      allProductTS: {
        2670: [
          { y: 2018, v: 0, q: 200 },
          { y: 2020, v: 0, q: 240 },
        ],
        2675: [
          { y: 2018, v: 0, q: 40 },
          { y: 2020, v: 0, q: 42 },
        ],
      },
      products: [
        { code: '2670', name: 'Bovino', family: 'count', measure_kind: 'stock' },
        { code: '2675', name: 'Suíno', family: 'count', measure_kind: 'stock' },
      ],
      yearStart: 2018,
      yearEnd: 2020,
    };
    stubGlobals(fx);
    const { container } = render(
      <ViewProductCompare summary={{}} conventions={{}} database="ibge_ppm" />
    );
    // All stock → normalized basis label switches to "do efetivo (cabeças)".
    expect(container.textContent).toContain('do efetivo (cabeças)');
    // Stock rows render headcount magnitude (qT via formatProductQty), not value.
    expect(container.textContent).toContain('count:');
    expect(container.textContent).not.toContain('val:');
  });

  // v1.108.7: the magnitude cell called formatCountQty with no unit, so every herd read "un".
  // Each row is formatted as its own product. v1.108.18: a crop with no value in the window
  // was ranked on its tonnage like a herd; it is measured on its value, which is absent (the
  // stubbed formatter echoes the null it was given — the real one prints '—').
  it('a herd is measured on its headcount, in its own unit; a crop with no value, on its absent value', () => {
    stubGlobals({
      selectedProducts: ['2670', '40124'],
      allProductTS: {
        2670: [{ y: 1978, v: 0, q: 200 }, { y: 1979, v: 0, q: 240 }],
        40124: [{ y: 1978, v: null, q: 9.5 }, { y: 1979, v: null, q: 10.2 }],
      },
      products: [
        { code: '2670', name: 'Bovino', family: 'count', measure_kind: 'stock', unit_native: 'Cabeças' },
        // PAM under IPCA before 1980: no value in the window.
        { code: '40124', name: 'Soja (em grão)', family: 'mass', unit_native: 'Toneladas' },
      ],
      yearStart: 1978,
      yearEnd: 1979,
    });
    const { container } = render(
      <ViewProductCompare summary={{}} conventions={{}} database="ibge_pam" />);
    const cells = [...container.querySelectorAll('.pc-table tbody tr')]
      .map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent));
    expect(cells.map((c) => c[1])).toEqual(['count:Cabeças:240', 'val:null']);
  });
});

// ── A flow with no value in the window is still a flow (v1.108.18) ──────────────────────────────
// The nature of the measure comes from measure_kind, never from the lack of a value. On main, the soy of
// 1974–1979 under the IPCA (PAM only has IPCA since 1980) was taken for a herd: indexed by
// tonnage under the title "Evolução relativa do efetivo (cabeças)", and the table said that the
// selection mixed stock and flow.
describe('ViewProductCompare — a flow with no value in the window stays a flow', () => {
  const titulos = (c) => [...c.querySelectorAll('.sh-title')].map((n) => n.textContent);
  const PAM_SEM_VALOR = {
    selectedProducts: ['40124', '40122'],
    allProductTS: {
      40124: [{ y: 1978, v: null, q: 9.5 }, { y: 1979, v: null, q: 10.2 }],
      40122: [{ y: 1978, v: null, q: 13.5 }, { y: 1979, v: null, q: 16.3 }],
    },
    products: [
      { code: '40124', name: 'Soja (em grão)', family: 'mass', unit_native: 'Toneladas' },
      { code: '40122', name: 'Milho (em grão)', family: 'mass', unit_native: 'Toneladas' },
    ],
    yearStart: 1978,
    yearEnd: 1979,
  };

  it('two crops with no value: nothing is indexed on tonnage under a herd’s title, and both are named', () => {
    stubGlobals(PAM_SEM_VALOR);
    const { container } = render(
      <ViewProductCompare summary={{}} conventions={{}} database="ibge_pam" />);
    expect(titulos(container)).toContain('Evolução relativa do valor');
    expect(container.textContent).not.toContain('efetivo');
    // Nothing to draw, so no chart at all — never empty axes under an index.
    expect(multiLineProps).toBeUndefined();
    expect(container.querySelector('.pc-legend')).toBeNull();
    expect(container.textContent).toContain(
      'Sem valor nesta convenção: Soja (em grão), Milho (em grão). Nenhum ano da janela selecionada '
      + 'tem valor nesta convenção para eles, por isso ficam fora do índice, da variação acumulada, '
      + 'do crescimento médio e da correlação, que medem o valor.');
    // Two flows of one family: there is no stock/flow mixture to warn about.
    expect(container.textContent).not.toContain('mistura famílias ou estoque/fluxo');
  });

  it('one crop without value beside one with: the other keeps its index, and only the first is left out', () => {
    stubGlobals({
      ...PAM_SEM_VALOR,
      allProductTS: {
        ...PAM_SEM_VALOR.allProductTS,
        40122: [{ y: 1978, v: 30, q: 13.5 }, { y: 1979, v: 36, q: 16.3 }],
      },
    });
    const { container } = render(
      <ViewProductCompare summary={{}} conventions={{}} database="ibge_pam" />);
    // commonBaseYear needs a value in EVERY series it is given: with the crop without value
    // in the list, no product would have an index at all.
    expect(multiLineProps.series.map((s) => s.name)).toEqual(['Milho (em grão)']);
    expect(container.querySelector('.sh-ov').textContent).toBe('Séries normalizadas · base 100 em 1978');
    expect([...container.querySelectorAll('.pc-legend-item')].map((n) => n.textContent))
      .toEqual(['Milho (em grão)']);
    expect(container.textContent).toContain('Sem valor nesta convenção: Soja (em grão). Nenhum ano da janela '
      + 'selecionada tem valor nesta convenção para ele, por isso fica fora do índice');
    // Its correlation is '—', never its tonnage correlated in the value's place.
    const corr = [...container.querySelectorAll('.pc-corr tbody tr')]
      .map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent));
    expect(corr).toEqual([['—', '—'], ['—', '—']]);
    expect(container.textContent).not.toContain('mistura famílias ou estoque/fluxo');
  });
});

// ── Nominal value crossing a monetary reform ─────────────────────────────────
// Measured on screen before this rule (PEVS, default without correction): "Madeira em tora
// +1.114.347.836.054% desde 1986, CAGR +83,8%", a ratio between cruzados and reais. The
// VALUE series start from the first year of the current currency; a herd has no currency.
describe('ViewProductCompare — a era da moeda', () => {
  afterEach(() => { delete window.dataStore; });
  const breaksAt = (anos) => { window.dataStore = { get: () => ({ valueEraBreaks: anos }) }; };
  const overlines = (c) => [...c.querySelectorAll('.sh-ov')].map((n) => n.textContent);

  it('com uma reforma dentro da janela, índice, tabela e aviso partem da moeda atual', () => {
    stubGlobals(flowFixture());
    breaksAt([2019]);
    const { container } = render(
      <ViewProductCompare summary={{}} conventions={{}} database="ibge_pevs" />);
    expect(overlines(container)).toContain('Séries normalizadas · base 100 em 2019');
    // P1: 150 in 2019 → 200 in 2020. The indexed series does not carry 2018 (another currency).
    const p1 = multiLineProps.series[0].data;
    expect(p1.map((d) => d.y)).toEqual([2019, 2020]);
    expect(p1[0].v).toBe(100);
    expect(p1[1].v).toBeCloseTo(133.33, 2);
    const cabecalhos = [...container.querySelectorAll('.pc-table th')].map((t) => t.textContent);
    expect(cabecalhos).toContain('Variação acumulada (desde 2019)');
    // The name Comparativo entre territórios already used, never "CAGR (a.a.)" (v1.108.76).
    expect(cabecalhos).toContain('Crescimento médio ao ano');
    expect(container.textContent).not.toMatch(/CAGR/);
    expect(container.textContent).toContain('os anos antes de 2019 estão em outra moeda');
  });

  it('um corte na borda da janela não corta nada (a janela já começa na moeda nova)', () => {
    stubGlobals(flowFixture());
    breaksAt([2018]);
    const { container } = render(
      <ViewProductCompare summary={{}} conventions={{}} database="ibge_pevs" />);
    expect(overlines(container)).toContain('Séries normalizadas · base 100 em 2018');
    expect(container.textContent).not.toContain('outra moeda');
  });

  it('um rebanho é medido em cabeças, sem moeda: a reforma não o recorta', () => {
    stubGlobals({
      selectedProducts: ['2670', '2675'],
      allProductTS: {
        2670: [{ y: 2018, v: 0, q: 200 }, { y: 2020, v: 0, q: 240 }],
        2675: [{ y: 2018, v: 0, q: 40 }, { y: 2020, v: 0, q: 42 }],
      },
      products: [
        { code: '2670', name: 'Bovino', family: 'count', measure_kind: 'stock' },
        { code: '2675', name: 'Suíno', family: 'count', measure_kind: 'stock' },
      ],
      yearStart: 2018,
      yearEnd: 2020,
    });
    breaksAt([2019]);
    const { container } = render(
      <ViewProductCompare summary={{}} conventions={{}} database="ibge_ppm" />);
    expect(overlines(container)).toContain('Séries normalizadas · base 100 em 2018');
    expect(container.textContent).not.toContain('outra moeda');
  });
});

// ── The latest incomplete year ──────────────────────────────────────────────────
// COMEX in September covers 8 months of the current year, and the table treated it as a full
// year. Same rule as Visão geral: the computation follows the window, and the screen marks and explains.
describe('ViewProductCompare — ano parcial', () => {
  afterEach(() => { delete window.dataStore; });

  it('marca o último ano incompleto e diz quantos meses ele cobre', () => {
    stubGlobals(flowFixture());
    window.dataStore = { meta: () => ({ latest: { yearComplete: false, completeYear: 2019, monthsInLatestYear: 8 } }) };
    const { container } = render(
      <ViewProductCompare summary={{}} conventions={{}} database="mdic_comex" />);
    expect([...container.querySelectorAll('.pc-table th')].map((t) => t.textContent))
      .toContain('Magnitude (2020, parcial)');
    expect(container.textContent).toContain('2020 (parcial): o ano mais recente cobre apenas 8 meses.');
  });

  it('um último ano completo não leva marca nem aviso', () => {
    stubGlobals(flowFixture());
    window.dataStore = { meta: () => ({ latest: { yearComplete: true, completeYear: 2020 } }) };
    const { container } = render(
      <ViewProductCompare summary={{}} conventions={{}} database="ibge_pevs" />);
    expect([...container.querySelectorAll('.pc-table th')].map((t) => t.textContent))
      .toContain('Magnitude (2020)');
    expect(container.textContent).not.toContain('(parcial)');
  });
});

// ── A sub-UF recorte does not apply here — and the screen says so, in every state (v1.108.2) ──────
// This perspective's series exist only for the whole country (or whole UFs): it can apply a
// sub-UF recorte in no state of it. Until v1.108.2 it showed those numbers under the
// recorte's chip without a word — while the recorte loaded, after it failed, and once it had
// loaded alike.
describe('ViewProductCompare — a sub-UF recorte does not apply, and the screen says so', () => {
  it.each([
    ['on its way', { subUfLoading: true }],
    ['failed', { subUfLoadError: 'HTTP 503' }],
    ['resolved', { subUfLoaded: true }],
  ])('recorte %s → the note', (_estado, extra) => {
    stubGlobals({ ...flowFixture(), subUfRequested: true, ...extra });
    const { container } = render(<ViewProductCompare summary={{}} conventions={{}} database="ibge_pevs" />);
    const nota = container.querySelector('.na-note').textContent;
    expect(nota).toContain('O recorte territorial abaixo da UF não se aplica a esta perspectiva: as séries por produto existem por UF inteira, não por município.');
    expect(nota).toContain('Os números abaixo não se limitam aos municípios escolhidos.');
  });

  it('no recorte → no note', () => {
    stubGlobals(flowFixture());
    const { container } = render(<ViewProductCompare summary={{}} conventions={{}} database="ibge_pevs" />);
    expect(container.querySelector('.na-note')).toBeNull();
  });
});

// ── Under a subset of UFs, the comparison is the UFs' (v1.108.3) ────────────────────────
// Base 100, CAGR and correlation over Brazil's series under a "1 UF" chip compared the
// country's products, not the state's. applyFilters now hands the UFs' own series; while they
// are on their way, or after the read failed, it hands none, and the screen says which.
describe('ViewProductCompare — under a UF subset the series are the UFs’ own', () => {
  const UF = { productUfRequested: true, productUfLoading: false, productUfLoadError: null, productUfUnavailable: false };
  const renderWith = (extra) => {
    // flowFixture() takes no overrides: spread them on top.
    stubGlobals({ ...flowFixture(), ...UF, ...extra });
    window.Icon = () => null;
    return render(<ViewProductCompare summary={{ states: ['PA'] }} conventions={{}} database="ibge_pevs" />).container;
  };
  afterEach(() => { delete window.Icon; });

  it('resolved: the comparison is drawn, with no note', () => {
    const c = renderWith({});
    expect(multiLineProps.series).toHaveLength(3);
    expect(c.querySelector('.na-note')).toBeNull();
  });

  it.each([
    ['on its way', { productUfLoading: true }, 'Carregando as séries por produto das UFs escolhidas…'],
    ['failed', { productUfLoadError: 'HTTP 503' }, 'Não foi possível carregar as séries por produto das UFs escolhidas'],
  ])('%s: no comparison at all — the note, no chart, no table', (_estado, extra, texto) => {
    const c = renderWith({ ...extra, allProductTS: {} });
    expect(multiLineProps).toBeUndefined();
    expect(c.querySelector('.pc-table')).toBeNull();
    expect(c.querySelector('.na-note').textContent).toContain(texto);
  });

  it('a banco without series by UF: the national comparison, and a note saying so', () => {
    const c = renderWith({ productUfUnavailable: true });
    expect(multiLineProps.series).toHaveLength(3);
    expect(c.querySelector('.na-note').textContent)
      .toContain('As séries por produto deste banco existem só para o Brasil inteiro');
  });
});

// ── A window of one year (v1.108.25) ─────────────────────────────────────────────────────────
// PAM, soja, 2024–2024: the table read "+0%" and "+0,0%" (the base year was the last, and a
// `|| 1` made up a one-year span), and the chart's header counted "1 produtos".
describe('ViewProductCompare — a window of one year (v1.108.25)', () => {
  const soja = (overrides = {}) => ({
    selectedProducts: ['P1'],
    allProductTS: { P1: [{ y: 2023, v: 240, q: 150 }, { y: 2024, v: 260, q: 144 }] },
    products: [{ code: 'P1', name: 'Soja (em grão)', family: 'mass' }],
    yearStart: 2024,
    yearEnd: 2024,
    ...overrides,
  });
  const renderReal = (fx) => {
    stubGlobals(fx);
    Object.assign(window, REAL_GROWTH);
    return render(<ViewProductCompare summary={{}} conventions={{}} database="ibge_pam" />).container;
  };
  // [produto, magnitude, variação acumulada, CAGR, família] of the table's first row.
  const row = (c) => [...c.querySelector('.pc-table tbody tr').cells].map((td) => td.textContent.trim());
  const chartAction = (c) => [...c.querySelectorAll('.sh')]
    .find((sh) => sh.querySelector('.sh-ov').textContent.startsWith('Séries normalizadas'))
    .querySelector('.sh-action').textContent;

  it('the two growth columns have no number, and the table says why', () => {
    const c = renderReal(soja());
    const [, , accum, cagr] = row(c);
    expect(accum).toBe('—');
    expect(cagr).toBe('—');
    expect(c.textContent).toContain(
      '2024 é o único ano da série na janela: a variação acumulada e o crescimento médio ao ano '
      + 'medem a mudança entre dois anos, e não há um segundo ano para comparar.');
  });

  it('one product is "1 produto"', () => {
    expect(chartAction(renderReal(soja()))).toBe('1 produto');
  });

  it('control: with a second year the columns measure again, and the note is gone', () => {
    const c = renderReal(soja({ yearStart: 2023 }));
    const [, , accum, cagr] = row(c);
    expect(accum).toBe('+8%'); // 240 → 260
    expect(cagr).toBe('+8,3%');
    expect(c.textContent).not.toContain('único ano');
  });
});

// ── A product at zero in every year (all zeros, or zeros and gaps) ────────────────────────────
// PEVS, Pinheiro brasileiro (madeira em tora): R$ 0 in every year of 2015–2024, with a quantity in
// each; PPM, codornas × AP: 0 heads in every year (both measured on prod). commonBaseYear needs a
// year above zero in EVERY series it is given, so one such product left every other one without
// its index, its accumulated change and its CAGR, with no word on why.
describe('ViewProductCompare — a product at zero in every year', () => {
  afterEach(() => { delete window.dataStore; });
  const renderReal = (fx, database = 'ibge_pevs') => {
    stubGlobals(fx);
    Object.assign(window, REAL_GROWTH, { pearsonByYear: REAL_PEARSON });
    return render(<ViewProductCompare summary={{}} conventions={{}} database={database} />).container;
  };
  const overline = (c) => c.querySelector('.sh-ov').textContent;
  const legenda = (c) => [...c.querySelectorAll('.pc-legend-item')].map((n) => n.textContent);
  // [produto, magnitude, variação acumulada, CAGR] of each row of the metrics table.
  const linhas = (c) => [...c.querySelectorAll('.pc-table tbody tr')]
    .map((tr) => [...tr.cells].slice(0, 4).map((td) => td.textContent.trim()));
  const nota = (c) => [...c.querySelectorAll('p.caption')].map((n) => n.textContent.replace(/\s+/g, ' ').trim())
    .filter((t) => t.startsWith('Nenhum ano acima de zero'));
  const corr = (c) => [...c.querySelectorAll('.pc-corr tbody tr')]
    .map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent));
  const pevs = (pinheiro) => ({
    selectedProducts: ['P1', 'P2'],
    allProductTS: {
      P1: [{ y: 2018, v: 100, q: 10 }, { y: 2019, v: 150, q: 12 }, { y: 2020, v: 200, q: 14 }],
      P2: pinheiro,
    },
    products: [
      { code: 'P1', name: 'Açaí (fruto)', family: 'mass' },
      { code: 'P2', name: 'Pinheiro brasileiro (madeira em tora)', family: 'volume' },
    ],
    yearStart: 2018,
    yearEnd: 2020,
  });
  const REGRA_UM = 'De zero a zero não há variação a medir, por isso ele fica fora do índice, da variação '
    + 'acumulada, do crescimento médio e da correlação.';

  it.each([
    ['zeros in every year', [{ y: 2018, v: 0, q: 5 }, { y: 2019, v: 0, q: 6 }, { y: 2020, v: 0, q: 7 }]],
    ['zeros and a gap', [{ y: 2018, v: 0, q: 5 }, { y: 2019, v: null, q: 6 }, { y: 2020, v: 0, q: 7 }]],
  ])('%s: the other product keeps its index and its growth, and this one is named with its reason', (_caso, pinheiro) => {
    const c = renderReal(pevs(pinheiro));
    expect(overline(c)).toBe('Séries normalizadas · base 100 em 2018');
    expect(multiLineProps.series.map((s) => s.name)).toEqual(['Açaí (fruto)']);
    expect(multiLineProps.series[0].data.map((d) => d.v)).toEqual([100, 150, 200]);
    expect(legenda(c)).toEqual(['Açaí (fruto)']);
    expect(linhas(c)).toEqual([
      ['Açaí (fruto)', 'val:200000000', '+100%', '+41,4%'],
      ['Pinheiro brasileiro (madeira em tora)', 'val:0', '—', '—'],
    ]);
    expect(nota(c)).toEqual([`Nenhum ano acima de zero na janela: Pinheiro brasileiro (madeira em tora). ${REGRA_UM}`]);
  });

  it('a herd with no head in any year: the other herd keeps its index, and this one is named', () => {
    const c = renderReal({
      selectedProducts: ['2670', '2680'],
      allProductTS: {
        2670: [{ y: 2018, v: 0, q: 200 }, { y: 2019, v: 0, q: 220 }, { y: 2020, v: 0, q: 240 }],
        2680: [{ y: 2018, v: 0, q: 0 }, { y: 2019, v: 0, q: 0 }, { y: 2020, v: 0, q: 0 }],
      },
      products: [
        { code: '2670', name: 'Bovino', family: 'count', measure_kind: 'stock', unit_native: 'Cabeças' },
        { code: '2680', name: 'Codornas', family: 'count', measure_kind: 'stock', unit_native: 'Cabeças' },
      ],
      yearStart: 2018,
      yearEnd: 2020,
    }, 'ibge_ppm');
    expect(overline(c)).toBe('Séries normalizadas · base 100 em 2018');
    expect(multiLineProps.series.map((s) => s.name)).toEqual(['Bovino']);
    expect(linhas(c)).toEqual([
      ['Bovino', 'count:Cabeças:240', '+20%', '+9,5%'],
      ['Codornas', 'count:Cabeças:0', '—', '—'],
    ]);
    expect(nota(c)).toEqual([`Nenhum ano acima de zero na janela: Codornas. ${REGRA_UM}`]);
  });

  it('a flow at zero beside two herds: the herds correlate on their heads, never on the flow’s tonnage', () => {
    // With the flow out of the chart, what is drawn is two herds, indexed and correlated on heads.
    // The flow has a tonnage above zero, and correlated on that key it would get a number.
    const c = renderReal({
      selectedProducts: ['2670', '32794', 'P2'],
      allProductTS: {
        2670: [{ y: 2018, v: 0, q: 200 }, { y: 2019, v: 0, q: 220 }, { y: 2020, v: 0, q: 260 }],
        32794: [{ y: 2018, v: 0, q: 40 }, { y: 2019, v: 0, q: 44 }, { y: 2020, v: 0, q: 50 }],
        P2: [{ y: 2018, v: 0, q: 5 }, { y: 2019, v: 0, q: 7 }, { y: 2020, v: 0, q: 6 }],
      },
      products: [
        { code: '2670', name: 'Bovino', family: 'count', measure_kind: 'stock', unit_native: 'Cabeças' },
        { code: '32794', name: 'Suíno - total', family: 'count', measure_kind: 'stock', unit_native: 'Cabeças' },
        { code: 'P2', name: 'Pinheiro brasileiro (madeira em tora)', family: 'volume' },
      ],
      yearStart: 2018,
      yearEnd: 2020,
    });
    expect(overline(c)).toBe('Séries normalizadas · base 100 em 2018');
    expect(c.textContent).toContain('Evolução relativa do efetivo (cabeças)');
    expect(multiLineProps.series.map((s) => s.name)).toEqual(['Bovino', 'Suíno - total']);
    // Two growth pairs, both herds faster in the second: +1.
    expect(corr(c)).toEqual([['—', '1,00', '—'], ['1,00', '—', '—'], ['—', '—', '—']]);
    expect(nota(c)).toEqual([`Nenhum ano acima de zero na janela: Pinheiro brasileiro (madeira em tora). ${REGRA_UM}`]);
  });

  it('in nominal R$ across a reform, a product at zero since the cut says since when', () => {
    window.dataStore = { get: () => ({ valueEraBreaks: [2019] }) };
    const c = renderReal(pevs([{ y: 2018, v: 50, q: 5 }, { y: 2019, v: 0, q: 6 }, { y: 2020, v: 0, q: 7 }]));
    expect(overline(c)).toBe('Séries normalizadas · base 100 em 2019');
    expect(multiLineProps.series.map((s) => s.name)).toEqual(['Açaí (fruto)']);
    expect(nota(c)).toEqual([`Nenhum ano acima de zero desde 2019: Pinheiro brasileiro (madeira em tora). ${REGRA_UM}`]);
  });

  // COMEX, export (measured on prod): 08052000 has value in 1997–2016 and 08052100 from 2017 on, when
  // the NCM split the code. Each product has a base of its own and the two have none in common: the
  // chart drew its axes around nothing, "índice (—=100)".
  it('two products whose years above zero never meet: a sentence in place of empty axes', () => {
    const c = renderReal({
      selectedProducts: ['08052000', '08052100'],
      allProductTS: {
        '08052000': [{ y: 2015, v: 30, q: 3 }, { y: 2016, v: 35, q: 3 }],
        '08052100': [{ y: 2017, v: 40, q: 4 }, { y: 2018, v: 45, q: 4 }],
      },
      products: [
        { code: '08052000', name: 'Tangerinas, mandarinas e satsumas', family: 'mass' },
        { code: '08052100', name: 'Mandarinas', family: 'mass' },
      ],
      yearStart: 2015,
      yearEnd: 2018,
    }, 'mdic_comex');
    expect(overline(c)).toBe('Séries normalizadas · sem ano-base comum');
    expect(multiLineProps).toBeUndefined();
    expect(c.querySelector('.pc-no-chart').textContent).toBe('Nenhum ano de 2015–2018 serve de base 100: o índice '
      + 'precisa de um ano em que todos os produtos da legenda estejam acima de zero ao mesmo tempo.');
    // The legend stays: it is the list the sentence speaks of (in the default order, latest value first).
    expect(legenda(c)).toEqual(['Mandarinas', 'Tangerinas, mandarinas e satsumas']);
    expect(linhas(c).map((r) => r.slice(2))).toEqual([['—', '—'], ['—', '—']]);
    expect(nota(c)).toEqual([]);
  });
});

// ── A value product with figures in the window and none since the currency cut ─────────────────
// Roraima, PAM, 1985–1993 in nominal R$ (measured on prod, serving_pam_annual): soja is 0 in
// 1985–1992, milho above zero in most of those years, and neither has a row in 1993, the one year
// of the cruzeiro real in that window. Both stayed in the base search with no year to offer, so
// every product lost its base. And the table took the window's last POINT for its last year:
// "Magnitude (1993)" read 1992's figures, a year earlier than the one it names.
describe('ViewProductCompare — a product with no value since the currency cut', () => {
  afterEach(() => { delete window.dataStore; });
  const renderReal = (fx, breaks = []) => {
    stubGlobals(fx);
    Object.assign(window, REAL_GROWTH, { pearsonByYear: REAL_PEARSON });
    // The real formatter renders absence as '—'; the stand-in would print "val:null".
    window.formatValue = (v) => (v == null ? '—' : `val:${v}`);
    window.dataStore = { get: () => ({ valueEraBreaks: breaks }) };
    return render(<ViewProductCompare summary={{}} conventions={{}} database="ibge_pam" />).container;
  };
  const overline = (c) => c.querySelector('.sh-ov').textContent;
  const legenda = (c) => [...c.querySelectorAll('.pc-legend-item')].map((n) => n.textContent);
  // [produto, magnitude, variação acumulada, CAGR] of each row of the metrics table.
  const linhas = (c) => [...c.querySelectorAll('.pc-table tbody tr')]
    .map((tr) => [...tr.cells].slice(0, 4).map((td) => td.textContent.trim()));
  const notas = (c) => [...c.querySelectorAll('p.caption')].map((n) => n.textContent.replace(/\s+/g, ' ').trim());
  const corr = (c) => [...c.querySelectorAll('.pc-corr tbody tr')]
    .map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent));
  const SOJA = { code: '40124', name: 'Soja (em grão)', family: 'mass' };
  const MILHO = { code: '40122', name: 'Milho (em grão)', family: 'mass' };
  const ARROZ = { code: '40102', name: 'Arroz (em casca)', family: 'mass' };
  const SOJA_RR = [{ y: 1990, v: 0, q: 0 }, { y: 1991, v: 0, q: 0 }, { y: 1992, v: 0, q: 0 }];
  const MILHO_RR = [{ y: 1990, v: 0, q: 0 }, { y: 1991, v: 12, q: 3 }, { y: 1992, v: 20, q: 4 }];
  const ARROZ_RR = [{ y: 1990, v: 5, q: 1 }, { y: 1991, v: 8, q: 2 }, { y: 1992, v: 9, q: 2 }, { y: 1993, v: 30, q: 3 }];
  const cesta = (series, products, yearStart = 1990, yearEnd = 1993) => ({
    selectedProducts: products.map((p) => p.code),
    allProductTS: series,
    products,
    yearStart,
    yearEnd,
  });
  const SEGUNDO_ANO = ': a variação acumulada e o crescimento médio ao ano medem a mudança entre dois anos, e não há um segundo ano para comparar.';

  it('soja and milho with no row in 1993: out of the chart, named, and no 1992 figure under "Magnitude (1993)"', () => {
    const c = renderReal(cesta({ 40124: SOJA_RR, 40122: MILHO_RR }, [SOJA, MILHO]), [1993]);
    expect(overline(c)).toBe('Séries normalizadas · sem ano-base comum');
    // Nothing to draw, and no sentence blaming two products for a year neither has.
    expect(multiLineProps).toBeUndefined();
    expect(c.querySelector('.pc-no-chart')).toBeNull();
    expect(legenda(c)).toEqual([]);
    expect(notas(c)).toContain('Sem valor desde 1993: Milho (em grão), Soja (em grão). O ano de 1993 não tem valor '
      + 'para eles, por isso ficam fora do índice, da variação acumulada, do crescimento médio e da correlação, que partem de 1993.');
    expect(linhas(c)).toEqual([
      ['Milho (em grão)', '—', '—', '—'],
      ['Soja (em grão)', '—', '—', '—'],
    ]);
    expect(corr(c)).toEqual([['—', '—'], ['—', '—']]);
  });

  it('one product with value since the cut keeps its base, and the note names the cut as the cause', () => {
    const c = renderReal(cesta({ 40124: SOJA_RR, 40102: ARROZ_RR }, [SOJA, ARROZ]), [1993]);
    expect(overline(c)).toBe('Séries normalizadas · base 100 em 1993');
    expect(multiLineProps.series.map((s) => s.name)).toEqual(['Arroz (em casca)']);
    expect(multiLineProps.series[0].data).toEqual([{ y: 1993, v: 100 }]);
    expect(legenda(c)).toEqual(['Arroz (em casca)']);
    expect(notas(c)).toContain('Sem valor desde 1993: Soja (em grão). O ano de 1993 não tem valor para ele, por isso '
      + 'fica fora do índice, da variação acumulada, do crescimento médio e da correlação, que partem de 1993.');
    expect(linhas(c)).toEqual([
      ['Arroz (em casca)', 'val:30000000', '—', '—'],
      ['Soja (em grão)', '—', '—', '—'],
    ]);
    expect(notas(c)).toContain(`1993 é o único ano da janela na moeda atual${SEGUNDO_ANO}`);
  });

  it('a cut inside the window: the range form, and the other product measures from the cut', () => {
    // Soja above zero only before the cut, in the old currency; no row since.
    const soja = [{ y: 1990, v: 4, q: 1 }, { y: 1991, v: 6, q: 1 }];
    const c = renderReal(cesta({ 40124: soja, 40102: ARROZ_RR }, [SOJA, ARROZ]), [1992]);
    expect(overline(c)).toBe('Séries normalizadas · base 100 em 1992');
    expect(notas(c)).toContain('Sem valor desde 1992: Soja (em grão). Nenhum ano de 1992–1993 tem valor para ele, por '
      + 'isso fica fora do índice, da variação acumulada, do crescimento médio e da correlação, que partem de 1992.');
    expect(linhas(c)[0]).toEqual(['Arroz (em casca)', 'val:30000000', '+233%', '+233,3%']);   // 9 → 30
    expect(notas(c).filter((t) => t.includes('segundo ano'))).toEqual([]);
  });

  it('a product with no row in the last year has no magnitude there, never an earlier year’s', () => {
    // COMEX, export: 08052000 has value until 2016, when the NCM split the code (measured on prod).
    const c = renderReal(cesta({
      '08052000': [{ y: 2015, v: 30, q: 3 }, { y: 2016, v: 35, q: 3 }],
      '08052100': [{ y: 2015, v: 10, q: 1 }, { y: 2016, v: 20, q: 2 }, { y: 2017, v: 40, q: 4 }, { y: 2018, v: 45, q: 4 }],
    }, [
      { code: '08052000', name: 'Tangerinas, mandarinas e satsumas', family: 'mass' },
      { code: '08052100', name: 'Mandarinas', family: 'mass' },
    ], 2015, 2018));
    expect(overline(c)).toBe('Séries normalizadas · base 100 em 2015');
    expect(linhas(c)).toEqual([
      ['Mandarinas', 'val:45000000', '+350%', '+65,1%'],
      // Its last row is 2016's: "+17%" measured 2015 → 2016 under a column that runs to 2018.
      ['Tangerinas, mandarinas e satsumas', '—', '—', '—'],
    ]);
  });

  it('a base in the last year because the products meet only there: the note says so, never "único ano"', () => {
    const c = renderReal(cesta({
      40122: [{ y: 2015, v: 10, q: 1 }, { y: 2016, v: 12, q: 1 }, { y: 2017, v: 15, q: 2 }],
      40124: [{ y: 2017, v: 7, q: 1 }],
    }, [MILHO, SOJA], 2015, 2017));
    expect(overline(c)).toBe('Séries normalizadas · base 100 em 2017');
    expect(notas(c)).toContain('2017 é o primeiro ano em que Milho (em grão) e Soja (em grão) estão acima de zero ao '
      + `mesmo tempo, e o último da janela${SEGUNDO_ANO}`);
    expect(notas(c).filter((t) => t.includes('único ano'))).toEqual([]);
  });
});

describe('ViewProductCompare — the products it opens on', () => {
  const zeroDaRegra = (y) => ({ y, v: 0, q: 0, rows: 0, noRow: true });
  // The basket P1–P4, P4 (Milho) last recorded in 2018 at 500 and at the rule's zero after it;
  // `ajuste` rewrites the other series. Returns the names drawn.
  const abreEm = (ajuste = {}) => {
    const fx = flowFixture();
    fx.selectedProducts = ['P1', 'P2', 'P3', 'P4'];
    fx.allProductTS = {
      ...fx.allProductTS,
      P4: [{ y: 2018, v: 500, q: 50 }, zeroDaRegra(2019), zeroDaRegra(2020)],
      ...ajuste,
    };
    fx.products = [...fx.products, { code: 'P4', name: 'Milho', family: 'mass' }];
    stubGlobals(fx);
    render(<ViewProductCompare summary={{}} conventions={{}} database="mdic_comex" />);
    return multiLineProps.series.map((s) => s.name);
  };

  it('the three largest by their last point, the rule\'s zero counting, not an earlier row', () => {
    // P1, P2 and P3 have a row in 2020; P4 ends at the rule's zero. By the latest point with a
    // row the screen opened on P4, P1 and P2: ES, import, on Milho em grão by its 2016 value
    // (measured 2026-12-12).
    expect(abreEm().sort()).toEqual(['Açaí', 'Castanha', 'Pó de carnaúba']);
  });

  it('fewer than three above zero at the end: the rest by their latest point with a row', () => {
    // Only P1 has a row in 2020; P2 (last recorded at 90), P3 (50) and P4 (500) end at the rule's
    // zero. With no tiebreak the order is the basket's, and the screen opened on P1, P2 and P3.
    expect(abreEm({
      P2: [{ y: 2018, v: 80, q: 8 }, { y: 2019, v: 90, q: 9 }, zeroDaRegra(2020)],
      P3: [{ y: 2018, v: 40, q: 4 }, { y: 2019, v: 50, q: 5 }, zeroDaRegra(2020)],
    }).sort()).toEqual(['Açaí', 'Castanha', 'Milho']);
  });
});
