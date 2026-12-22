// ViewCrossSource.cov.test.jsx — render coverage for the "Cruzamento entre fontes"
// perspective. The view orchestrates a 2–4 (banco, metric) selection across DIFFERENT
// bancos on a shared time axis: the series picker, the visualization toggle (base100 /
// dual-axis / panels), per-series growth metrics (variação acumulada / CAGR), pairwise
// Pearson correlation, and a ratio panel that only appears when exactly two series share
// a unit. All data flows through window.crossSeries / crossCommonWindow (producers.js),
// so — following the ViewProductCompare/ViewRebanho .cov pattern — we stub every window.*
// dependency to drive each branch deterministically.
//
// The view reads React hooks off the GLOBAL `React` (the prototype convention), so we set
// globalThis.React / window.React before importing it.

import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';

// The REAL list atom (v1.108.36): the view names what a link asked for and could not draw, and
// the years whose export price stands on part of the value, through it.
import './CollapsingNameList.jsx';

// The REAL growth helpers (seriesUtils.js and data.js, loaded by vitest.setup.js), kept before
// stubGlobals replaces them: the one-year tests at the end check the rule, and the stand-ins
// below know nothing of a span of zero years.
const REAL_GROWTH = {
  accumPct: window.accumPct, cagrPct: window.cagrPct, spanYears: window.spanYears,
  fmtSigned: window.fmtSigned,
};
// The REAL correlation, for the tests of a series with no year above zero (v1.108.50): its
// cells read '—' because no pair of years has a growth to correlate, which the stand-in below
// (always 0,42) cannot show.
const REAL_PEARSON = window.pearsonByYear;

let multiLineProps, dualAxisProps, stackedProps;

// A tiny banco registry: three live bancos + one no-data banco (SEFAZ-like: has a metric but no
// data yet → its chips stay disabled). IBGE offers the two halves of the PEVS that the landing
// default draws side by side (v1.108.77), so the tests of the default render all of it: without
// `silv_value` here, the default's third pair is dropped as 'metrica' and a test of the default
// reads two series for the wrong reason.
const BANCOS = [
  {
    id: 'ibge_pevs',
    short: 'IBGE',
    status: 'live',
    metrics: [
      { id: 'prod_value', label: 'Valor da produção', unit: 'R$ mil', family: 'currency', agg: 'soma' },
      { id: 'silv_value', label: 'Valor da silvicultura', unit: 'R$ mil', family: 'currency', agg: 'soma' },
    ],
  },
  {
    id: 'mdic_comex',
    short: 'MDIC',
    status: 'live',
    // Since v1.108.36 the view draws only a pair its registry offers (crossRefProblem), so every
    // pair a test draws is declared here: `exp_brl` (the ratio test) was drawn without one.
    metrics: [
      { id: 'exp_value', label: 'Valor exportado', unit: 'US$ mil', family: 'currency', agg: 'soma' },
      { id: 'exp_brl', label: 'Exportação (R$)', unit: 'R$ mil', family: 'currency', agg: 'soma' },
      { id: 'exp_price', label: 'Preço médio (US$/kg)', unit: 'US$/kg', family: 'ratio', agg: 'Valor FOB ÷ peso líquido' },
    ],
  },
  {
    id: 'un_comtrade',
    short: 'Comtrade',
    status: 'live',
    metrics: [{ id: 'world_qty', label: 'Quantidade mundial', unit: 'kg', family: 'mass', agg: 'soma' }],
  },
  {
    id: 'sefaz',
    short: 'SEFAZ',
    status: 'planned',
    metrics: [{ id: 'flow_value', label: 'Fluxo interno', unit: 'R$ mil', family: 'currency', agg: 'soma' }],
  },
  // A banco with NO metrics — must be hidden entirely from the picker.
  { id: 'ibge_pam', short: 'PAM', status: 'live', metrics: [] },
];

// Per-(banco, metric) canned series. The IBGE/MDIC pair overlaps 2018–2020; the third
// banco never has data (no entry → undefined → not pickable).
const SERIES = {
  'ibge_pevs:prod_value': {
    banco: 'ibge_pevs',
    metric: 'prod_value',
    key: 'ibge_pevs:prod_value',
    bancoMeta: { short: 'IBGE' },
    label: 'Valor da produção',
    unit: 'R$ mil',
    family: 'currency',
    coverage: [1997, 2024],
    points: [{ y: 2018, v: 100 }, { y: 2019, v: 150 }, { y: 2020, v: 200 }],
  },
  // The other half of the PEVS, a series of its own (never summed into the one above).
  'ibge_pevs:silv_value': {
    banco: 'ibge_pevs',
    metric: 'silv_value',
    key: 'ibge_pevs:silv_value',
    bancoMeta: { short: 'IBGE' },
    label: 'Valor da silvicultura',
    unit: 'R$ mil',
    family: 'currency',
    coverage: [1997, 2024],
    points: [{ y: 2018, v: 600 }, { y: 2019, v: 700 }, { y: 2020, v: 900 }],
  },
  'mdic_comex:exp_value': {
    banco: 'mdic_comex',
    metric: 'exp_value',
    key: 'mdic_comex:exp_value',
    bancoMeta: { short: 'MDIC' },
    label: 'Valor exportado',
    unit: 'US$ mil',
    family: 'currency',
    coverage: [1997, 2023],
    points: [{ y: 2018, v: 80 }, { y: 2019, v: 90 }, { y: 2020, v: 120 }],
  },
  // A COMTRADE (country-origin) series in a THIRD unit family — used to trigger the
  // dual-axis "too many units" disabled branch + the per-UF "not applicable" note.
  'un_comtrade:world_qty': {
    banco: 'un_comtrade',
    metric: 'world_qty',
    key: 'un_comtrade:world_qty',
    bancoMeta: { short: 'Comtrade' },
    label: 'Quantidade mundial',
    unit: 'kg',
    family: 'mass',
    coverage: [1997, 2022],
    points: [{ y: 2018, v: 500 }, { y: 2019, v: 520 }, { y: 2020, v: 540 }],
  },
  // Same unit as IBGE → makes the ratio panel eligible when paired with it.
  'mdic_comex:exp_brl': {
    banco: 'mdic_comex',
    metric: 'exp_brl',
    key: 'mdic_comex:exp_brl',
    bancoMeta: { short: 'MDIC' },
    label: 'Exportação (R$)',
    unit: 'R$ mil',
    family: 'currency',
    coverage: [1997, 2023],
    points: [{ y: 2018, v: 40 }, { y: 2019, v: 60 }, { y: 2020, v: 80 }],
  },
  // The export price, as the BFF serves it since v1.108.13: each point carries the share of the
  // year's export value behind it. Whole here; a test lowers it.
  'mdic_comex:exp_price': {
    banco: 'mdic_comex',
    metric: 'exp_price',
    key: 'mdic_comex:exp_price',
    bancoMeta: { short: 'MDIC' },
    label: 'Preço médio (US$/kg)',
    unit: 'US$/kg',
    family: 'ratio',
    coverage: [1997, 2023],
    points: [
      { y: 2018, v: 0.5, pricedShare: 1 },
      { y: 2019, v: 0.6, pricedShare: 1 },
      { y: 2020, v: 0.7, pricedShare: 1 },
    ],
  },
};

function stubGlobals() {
  window.crossCommonWindow = (refs) => {
    // Union bounds from the canned coverages; the comparable window is pinned to a
    // small, deterministic 2018–2020 regardless of the real coverage so the option
    // list and assertions stay stable.
    const covs = refs
      .map((r) => SERIES[r.banco + ':' + r.metric]?.coverage)
      .filter(Boolean);
    if (!covs.length) return { y0: 2018, y1: 2020, union: [2018, 2020] };
    const union = [Math.min(...covs.map((c) => c[0])), Math.max(...covs.map((c) => c[1]))];
    return { y0: 2018, y1: 2020, union: [union[0], union[1]] };
  };
  window.crossSeries = (b, m, opts = {}) => {
    const s = SERIES[b + ':' + m];
    if (!s) return null;
    const { y0, y1 } = opts;
    const points = s.points.filter((p) => (y0 == null || p.y >= y0) && (y1 == null || p.y <= y1));
    return { ...s, points };
  };

  // Metric/series math — predictable so branches are assertable.
  window.cagrPct = (v0, vT, span) => (v0 && span ? ((vT / v0) ** (1 / span) - 1) * 100 : 0);
  window.spanYears = (pts) => (pts.length ? pts[pts.length - 1].y - pts[0].y : 0);
  window.accumPct = (v0, vT) => (v0 ? ((vT - v0) / v0) * 100 : 0);
  // The REAL stub returns null when there are no two comparable pairs (v1.62.0) — this one
  // always returned a number, and so no test exercised the absence path.
  // That is how `corr[0][1].toFixed(2)` brought the perspectiva down in production.
  window.pearsonByYear = (a, b) => (a === b ? 1 : 0.42);
  window.corrColor = () => 'var(--ok)';
  window.fmtSigned = (x, d) => (x >= 0 ? '+' : '') + (x || 0).toFixed(d ?? 0) + '%';
  window.METRIC_FAMILIES = { currency: { label: 'Valor' }, mass: { label: 'Massa' } };

  // Banco registry helpers.
  window.BANCOS = BANCOS;
  window.visibleBancos = () => BANCOS;
  window.maturityMeta = (b) => ({ hasData: b.status === 'live' });
  window.bancoAvailability = (b) => (b.status === 'planned' ? 'planejado' : 'beta');

  // Composed widgets — render markers / capture props.
  window.KpiCardSpark = ({ label, value, sub }) => (
    <div className="kpi" data-label={label}>
      <span className="kpi-label">{label}</span>
      <span className="kpi-value">{value}</span>
      <span className="kpi-sub">{sub}</span>
    </div>
  );
  window.LoadErrorNote = ({ error }) => (error ? <div className="load-err">{error}</div> : null);
  window.SectionHeader = ({ overline, title, action }) => (
    <div className="sh">
      <span className="sh-ov">{overline}</span>
      <span className="sh-title">{title}</span>
      <span className="sh-action">{action}</span>
    </div>
  );
  window.Icon = () => <span className="icon" />;
  window.UfScopePicker = ({ value, onChange }) => (
    <select className="uf-picker" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Brasil</option>
      <option value="PA">PA</option>
    </select>
  );
  window.MultiLineChart = (props) => { multiLineProps = props; return <div className="mlc" />; };
  window.DualAxisLineChart = (props) => { dualAxisProps = props; return <div className="dual" />; };
  window.StackedPanels = (props) => { stackedProps = props; return <div className="panels" />; };
}

let ViewCrossSource;

beforeEach(async () => {
  multiLineProps = undefined; dualAxisProps = undefined; stackedProps = undefined;
  globalThis.React = React;
  window.React = React;
  await import('./ViewCrossSource.jsx'); // registers window.ViewCrossSource + DEFAULT_CROSS_STATE
  ViewCrossSource = window.ViewCrossSource;
  stubGlobals();
});

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

// The landing's HEADLINE PAIR, IBGE prod_value × MDIC exp_value (two distinct units): the first
// two series of window.DEFAULT_CROSS_STATE, without its third (the silviculture, v1.108.77). The
// name predates that; the tests of the default itself read window.DEFAULT_CROSS_STATE.
const defaultState = () => ({
  series: [
    { b: 'ibge_pevs', m: 'prod_value' },
    { b: 'mdic_comex', m: 'exp_value' },
  ],
  mode: 'base100',
  y0: null,
  y1: null,
});

describe('ViewCrossSource — smoke + the headline pair, base100', () => {
  it('exposes a sane DEFAULT_CROSS_STATE: the headline pair, then the other half of the PEVS', () => {
    expect(window.DEFAULT_CROSS_STATE).toBeTruthy();
    // Each half of the PEVS is its own series, never one summed series (v1.106.0), and the
    // headline pair keeps the first two places: colours and the "par principal" read by index.
    expect(window.DEFAULT_CROSS_STATE.series).toEqual([
      { b: 'ibge_pevs', m: 'prod_value' },
      { b: 'mdic_comex', m: 'exp_value' },
      { b: 'ibge_pevs', m: 'silv_value' },
    ]);
    expect(window.DEFAULT_CROSS_STATE.mode).toBe('base100');
  });

  it('renders KPIs, the picker, the base100 chart and the metrics + correlation tables', () => {
    const onChange = vi.fn();
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={onChange} />);
    // KPI strip — 2 of 4 series, comparable window label.
    expect(container.querySelector('.kpi[data-label="Séries comparadas"] .kpi-value').textContent).toBe('2 / 4');
    expect(container.querySelector('.kpi[data-label="Janela comparável"] .kpi-value').textContent).toBe('2018–2020');
    // Picker shows the two live bancos; the no-metric banco (PAM) is hidden, the
    // no-data banco (SEFAZ) shows its card but disabled chips.
    expect(container.textContent).toContain('IBGE');
    expect(container.textContent).toContain('MDIC');
    expect(container.textContent).not.toContain('PAM'); // metrics:[] → hidden entirely
    // base100 chart is the active visualization.
    expect(multiLineProps).toBeTruthy();
    expect(multiLineProps.series.length).toBe(2);
    expect(multiLineProps.series[0].data[0].v).toBe(100); // reindexed to 100 at y0
    // Two selected chips are "on".
    expect(container.querySelectorAll('.xs-chip.on').length).toBe(2);
    // Metrics table: one row per series.
    expect(container.querySelectorAll('.pc-table tbody tr').length).toBe(2);
    // Correlation matrix present (≥2 series).
    expect(container.querySelector('.pc-corr')).toBeTruthy();
  });

  it('correlação AUSENTE não derruba a perspectiva — mostra "—"', () => {
    // Reproduced on screen on 2026-09-08: "ERRO AO RENDERIZAR A PERSPECTIVA — Cannot read
    // properties of null (reading 'toFixed')". v1.62.0 made `pearson` nullable (without
    // two comparable pairs there is no correlation) and fixed the MATRIX cell, in this
    // same file — and left the top card with `.toFixed`. Fixing one consumer without
    // sweeping the file for the others was the defect, not the null.
    window.pearsonByYear = () => null;
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    const card = container.querySelector('.kpi[data-label="Correlação (par principal)"] .kpi-value');
    expect(card, 'a perspectiva não renderizou (crash?)').toBeTruthy();
    expect(card.textContent).toBe('—');
    // And the matrix also refuses, without inventing a "0,00".
    expect(container.textContent).not.toContain('0,00');
  });

  it('falls back to DEFAULT_CROSS_STATE when value is undefined', () => {
    const { container } = render(<ViewCrossSource onChange={vi.fn()} />);
    // The default draws 3 series → "3 / 4", the two PEVS halves as separate lines.
    expect(container.querySelector('.kpi[data-label="Séries comparadas"] .kpi-value').textContent).toBe('3 / 4');
    expect(multiLineProps.series.map((s) => s.name)).toEqual([
      'Valor da produção · IBGE', 'Valor exportado · MDIC', 'Valor da silvicultura · IBGE',
    ]);
  });

  it('disables a no-data banco\'s chips and marks them blocked', () => {
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    const disabledChips = [...container.querySelectorAll('.xs-chip')].filter((c) => c.disabled);
    // The SEFAZ (planned) metric chip is disabled.
    expect(disabledChips.length).toBeGreaterThanOrEqual(1);
    // Clicking a blocked chip is a no-op (no onChange).
  });
});

describe('ViewCrossSource — selection toggling', () => {
  it('toggling an off chip on adds the series and recomputes the window', () => {
    const onChange = vi.fn();
    // Start with a SINGLE series so an MDIC chip is off and can be toggled on.
    const single = { series: [{ b: 'ibge_pevs', m: 'prod_value' }], mode: 'base100', y0: null, y1: null };
    const { container } = render(<ViewCrossSource value={single} onChange={onChange} />);
    const offChip = [...container.querySelectorAll('.xs-chip:not(.on)')].find((c) => !c.disabled);
    fireEvent.click(offChip);
    expect(onChange).toHaveBeenCalled();
    const next = onChange.mock.calls[0][0];
    expect(next.series.length).toBe(2);   // added a second series
    expect(next.y0).toBeNull();           // window reset on a new selection
  });

  it('removing the last remaining series is refused (keep ≥1)', () => {
    const onChange = vi.fn();
    const single = { series: [{ b: 'ibge_pevs', m: 'prod_value' }], mode: 'base100', y0: null, y1: null };
    const { container } = render(<ViewCrossSource value={single} onChange={onChange} />);
    const onChip = container.querySelector('.xs-chip.on');
    fireEvent.click(onChip); // would drop the only series → guarded no-op
    expect(onChange).not.toHaveBeenCalled();
  });

  it('toggling an active chip off removes it from the selection', () => {
    const onChange = vi.fn();
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={onChange} />);
    const onChip = container.querySelector('.xs-chip.on');
    fireEvent.click(onChip);
    expect(onChange).toHaveBeenCalled();
    expect(onChange.mock.calls[0][0].series.length).toBe(1); // one removed
  });
});

describe('ViewCrossSource — visualization modes', () => {
  it('dual-axis mode renders the DualAxisLineChart (≤2 unit families)', () => {
    const state = { ...defaultState(), mode: 'dual' };
    render(<ViewCrossSource value={state} onChange={vi.fn()} />);
    expect(dualAxisProps).toBeTruthy();
    expect(dualAxisProps.series.length).toBe(2);
  });

  it('panels mode renders StackedPanels', () => {
    const state = { ...defaultState(), mode: 'panels' };
    render(<ViewCrossSource value={state} onChange={vi.fn()} />);
    expect(stackedProps).toBeTruthy();
    expect(stackedProps.series.length).toBe(2);
  });

  it('clicking a mode segment requests the mode change', () => {
    const onChange = vi.fn();
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={onChange} />);
    const panelsBtn = [...container.querySelectorAll('.seg-opt')].find((b) => b.textContent === 'Painéis');
    fireEvent.click(panelsBtn);
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ mode: 'panels' }));
  });

  it('the start-year select change requests a new window (y0)', () => {
    const onChange = vi.fn();
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={onChange} />);
    const startSelect = container.querySelectorAll('.xs-select')[0];
    fireEvent.change(startSelect, { target: { value: '2019' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ y0: 2019 }));
  });

  it('the end-year select change requests a new window (y1)', () => {
    const onChange = vi.fn();
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={onChange} />);
    const endSelect = container.querySelectorAll('.xs-select')[1];
    fireEvent.change(endSelect, { target: { value: '2019' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ y1: 2019 }));
  });
});

describe('ViewCrossSource — dual-axis incompatibility (>2 unit families)', () => {
  // Three series in three distinct units → "Eixo duplo" cannot render → disabled + note.
  const threeUnitState = () => ({
    series: [
      { b: 'ibge_pevs', m: 'prod_value' }, // R$ mil
      { b: 'mdic_comex', m: 'exp_value' }, // US$ mil
      { b: 'un_comtrade', m: 'world_qty' }, // kg
    ],
    mode: 'dual',
    y0: null, y1: null,
  });

  it('disables the dual segment and shows the >2-units note when in dual mode', () => {
    const { container } = render(<ViewCrossSource value={threeUnitState()} onChange={vi.fn()} />);
    const dualBtn = [...container.querySelectorAll('.seg-opt')].find((b) => b.textContent === 'Eixo duplo');
    expect(dualBtn.disabled).toBe(true);
    expect(container.textContent).toContain('Eixo duplo comporta 2 unidades');
  });

  it('renders three series in base100 mode with three distinct unit families', () => {
    const state = { ...threeUnitState(), mode: 'base100' };
    const { container } = render(<ViewCrossSource value={state} onChange={vi.fn()} />);
    expect(multiLineProps.series.length).toBe(3);
    // "Famílias de unidade" KPI reflects 2 distinct unit FAMILIES (currency + mass).
    expect(container.textContent).toContain('Famílias de unidade');
  });

  it('shows the COMTRADE "UF não se aplica" note when a UF scope is set with a Comtrade series', () => {
    // The UF is part of the selection since v1.108.42 (it was the view's own state).
    const { container } = render(
      <ViewCrossSource value={{ ...threeUnitState(), mode: 'base100', uf: 'PA' }} onChange={vi.fn()} />);
    expect(container.textContent).toContain('UN Comtrade');
    expect(container.textContent).toContain('permanecem nacionais');
  });

  it('control: no UF, no note', () => {
    const { container } = render(
      <ViewCrossSource value={{ ...threeUnitState(), mode: 'base100' }} onChange={vi.fn()} />);
    expect(container.textContent).not.toContain('permanecem nacionais');
  });
});

describe('ViewCrossSource — ratio panel (same-unit pair)', () => {
  it('shows the ratio panel + coefficient note when exactly two series share a unit', () => {
    // IBGE prod_value (R$ mil) × MDIC exp_brl (R$ mil) → identical units → ratio eligible.
    const state = {
      series: [{ b: 'ibge_pevs', m: 'prod_value' }, { b: 'mdic_comex', m: 'exp_brl' }],
      mode: 'base100', y0: null, y1: null,
    };
    const { container } = render(<ViewCrossSource value={state} onChange={vi.fn()} />);
    expect(container.textContent).toContain('Razão entre séries');
    expect(container.textContent).toContain('coeficiente de exportação');
    // KPI strip flips to "Razão média (par)" instead of the correlation card.
    expect(container.textContent).toContain('Razão média (par)');
  });

  it('different units → no ratio panel, correlation KPI instead', () => {
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    expect(container.textContent).not.toContain('Razão entre séries');
    expect(container.textContent).toContain('Correlação (par principal)');
  });
});

// The UF is part of the selection since v1.108.42, like the series, the mode and the window.
// It was the view's own useState: the citation and the link never saw it, and a Cruzamento cut
// to Pará was cited, and shared, as national.
describe('ViewCrossSource — per-UF scope', () => {
  const pedidas = () => {
    const pedidos = [];
    const orig = window.crossSeries;
    window.crossSeries = (b, m, opts = {}) => { pedidos.push({ ref: `${b}:${m}`, ...opts }); return orig(b, m, opts); };
    return pedidos;
  };

  it('picking a UF asks for it in the selection, the rest of the selection kept', () => {
    const onChange = vi.fn();
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={onChange} />);
    fireEvent.change(container.querySelector('.uf-picker'), { target: { value: 'PA' } });
    expect(onChange).toHaveBeenCalledWith({ ...defaultState(), uf: 'PA' });
  });

  it('a selection cut to a UF reads every series in it, and the picker shows it', () => {
    const pedidos = pedidas();
    const { container } = render(<ViewCrossSource value={{ ...defaultState(), uf: 'PA' }} onChange={vi.fn()} />);
    expect(container.querySelector('.uf-picker').value).toBe('PA');
    const janela = pedidos.filter((p) => p.y0 != null);   // the chips read without a window
    expect(janela.map((p) => p.ref)).toEqual(['ibge_pevs:prod_value', 'mdic_comex:exp_value']);
    for (const p of janela) expect(p.states).toEqual(['PA']);
  });

  it('back to Brasil: the UF leaves the selection, and the series are national again', () => {
    const onChange = vi.fn();
    const { container } = render(<ViewCrossSource value={{ ...defaultState(), uf: 'PA' }} onChange={onChange} />);
    fireEvent.change(container.querySelector('.uf-picker'), { target: { value: '' } });
    expect(onChange).toHaveBeenCalledWith({ ...defaultState(), uf: '' });
    const pedidos = pedidas();
    render(<ViewCrossSource value={{ ...defaultState(), uf: '' }} onChange={vi.fn()} />);
    const janela = pedidos.filter((x) => x.y0 != null);
    expect(janela).toHaveLength(2);
    for (const p of janela) expect(p.states).toBeUndefined();
  });
});

// ── An ABSENT extreme does not become a 100% drop ─────────────────────────────────────
// `pts[n]?.v || 0` zeroed the absent last point, and the table published "−100%" for
// change and for CAGR. This block uses the REAL primitives of seriesUtils (captured at
// collection, before stubGlobals swaps them): the file's stubs do `(null - v0) / v0`,
// which is precisely −100%, and would hide the defect.
describe('ViewCrossSource — extremo ausente', () => {
  const real = {
    accumPct: window.accumPct, cagrPct: window.cagrPct, fmtSigned: window.fmtSigned,
  };

  it('mostra "—" em cinza, nunca −100% em vermelho nem um traço verde', () => {
    stubGlobals();
    Object.assign(window, real);
    const orig = window.crossSeries;
    window.crossSeries = (b, m, opts) => {
      const s = orig(b, m, opts);
      if (!s || s.key !== 'ibge_pevs:prod_value') return s;
      return { ...s, points: s.points.map((p) => (p.y === 2020 ? { ...p, v: null } : p)) };
    };
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    const row = [...container.querySelectorAll('.pc-table tbody tr')]
      .find((tr) => tr.textContent.includes('Valor da produção'));
    const tds = [...row.querySelectorAll('td')];
    expect(tds[3].textContent).toBe('—');            // the last value: absent
    expect(tds[4].textContent).toBe('—');            // accumulated change, not −100%
    expect(tds[5].textContent).toBe('—');            // CAGR
    // `null >= 0` is true: without deltaColor the dash came out painted as growth.
    expect(tds[4].style.color).toBe('var(--fg-4)');
    expect(tds[5].style.color).toBe('var(--fg-4)');
  });
});

// The base month of a corrected series (v1.105.0), and since v1.108.42 the index. "R$ bi" alone
// does not say which reais: the legend and the button's hint complete it with the index and the month the series
// carries from the server. A series that states neither the column nor the base (quantity, or a server older
// than v1.108.42) gets no sentence at all — not even the generic text.
describe('ViewCrossSource — o mês a cujos preços está a série corrigida', () => {
  beforeEach(async () => { await import('./MonetaryNotes.jsx'); });

  const comBase = () => {
    stubGlobals();
    const orig = window.crossSeries;
    window.crossSeries = (b, m, opts) => {
      const s = orig(b, m, opts);
      if (!s || s.key !== 'ibge_pevs:prod_value') return s;
      return { ...s, priceBase: { column: 'val_real_ipca_brl', month: '2026-10', fxDate: null } };
    };
  };
  const legenda = (c, rotulo) => [...c.querySelectorAll('.xs-legend-item')]
    .find((el) => el.textContent.includes(rotulo)).querySelector('.xs-legend-src').textContent;

  it('a legenda da série corrigida nomeia o índice e o mês; a outra não ganha frase', () => {
    comBase();
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    expect(legenda(container, 'Valor da produção'))
      .toBe('IBGE · R$ mil · corrigido pelo IPCA, a preços de outubro de 2026');
    expect(legenda(container, 'Valor exportado')).toBe('MDIC · US$ mil');
  });

  it('a dica do botão completa a descrição da métrica com a mesma frase', () => {
    comBase();
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    const titulos = [...container.querySelectorAll('.xs-chip')].map((b) => b.getAttribute('title'));
    expect(titulos).toContain('soma, corrigido pelo IPCA, a preços de outubro de 2026 · Valor');
    expect(titulos).toContain('soma · Valor');   // the exported one: no column, no sentence
  });

  it('sem base conhecida (tabelas ainda sem as colunas), nada é afirmado', () => {
    stubGlobals();
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    expect(legenda(container, 'Valor da produção')).toBe('IBGE · R$ mil');
  });
});

// ── What each series is, from its own response (v1.108.42) ──────────────────────────────────
// The Cruzamento does not follow the strip's convention: the server fixes each series' own (the
// PEVS value in R$ corrected by the IPCA; the trade in dollars corrected by the US CPI since
// v1.108.44, declared dollars until then). The screen said so of neither, and the reference
// wrote the GLOBAL convention over both — "Nominal" over a corrected series. `valueColumn` is the
// column the server read; a null `priceBase` alone cannot tell a nominal series from a corrected
// one whose tables lack the base columns.
describe('ViewCrossSource — what each series is (v1.108.42)', () => {
  beforeEach(async () => { await import('./MonetaryNotes.jsx'); });

  const legenda = (c, rotulo) => [...c.querySelectorAll('.xs-legend-item')]
    .find((el) => el.textContent.includes(rotulo)).querySelector('.xs-legend-src').textContent;
  // Each served series gets the column the BFF names for it (seam_cross._cross_value_column).
  const comColunas = (colunas, extra = {}) => {
    const orig = window.crossSeries;
    window.crossSeries = (b, m, opts) => {
      const s = orig(b, m, opts);
      const k = `${b}:${m}`;
      if (!s) return s;
      return { ...s, ...(k in colunas ? { valueColumn: colunas[k] } : {}), ...(extra[k] || {}) };
    };
  };
  const BASE = { column: 'val_real_ipca_brl', month: '2026-10', fxDate: null };
  const BASE_CPI = { column: 'val_real_cpi_usd', month: '2026-10', fxDate: null };

  it('the trade value is corrected by the US CPI, named with its month, and gets no nominal caveat (v1.108.44)', () => {
    comColunas(
      { 'ibge_pevs:prod_value': 'val_real_ipca_brl', 'mdic_comex:exp_value': 'val_real_cpi_usd' },
      { 'ibge_pevs:prod_value': { priceBase: BASE }, 'mdic_comex:exp_value': { priceBase: BASE_CPI } });
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    expect(legenda(container, 'Valor da produção'))
      .toBe('IBGE · R$ mil · corrigido pelo IPCA, a preços de outubro de 2026');
    expect(legenda(container, 'Valor exportado'))
      .toBe('MDIC · US$ mil · corrigido pelo CPI, a preços de outubro de 2026');
    expect(container.querySelector('.nominal-series-note')).toBeNull();
    // The chip's tooltip reads the same response, through the same phrase.
    const chip = [...container.querySelectorAll('.xs-chip')].find((b) => b.textContent.includes('Valor exportado'));
    expect(chip.getAttribute('title')).toBe('soma, corrigido pelo CPI, a preços de outubro de 2026 · Valor');
  });

  it('a series served in declared dollars still says it is nominal, with the caveat: the rule reads the response', () => {
    comColunas(
      { 'ibge_pevs:prod_value': 'val_real_ipca_brl', 'mdic_comex:exp_value': 'val_yearfx_usd' },
      { 'ibge_pevs:prod_value': { priceBase: BASE } });
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    expect(legenda(container, 'Valor exportado')).toBe('MDIC · US$ mil · valores nominais');
    expect(container.querySelector('.nominal-series-note')).toBeTruthy();
  });

  it('control: a corrected series alone gets no nominal caveat', () => {
    comColunas({ 'ibge_pevs:prod_value': 'val_real_ipca_brl' }, { 'ibge_pevs:prod_value': { priceBase: BASE } });
    const { container } = render(<ViewCrossSource
      value={{ ...defaultState(), series: [{ b: 'ibge_pevs', m: 'prod_value' }] }} onChange={vi.fn()} />);
    expect(container.querySelector('.nominal-series-note')).toBeNull();
  });

  it('the export price, in dollars per kilo, is corrected by the US CPI too (v1.108.44)', () => {
    comColunas({ 'mdic_comex:exp_price': 'val_real_cpi_usd' }, { 'mdic_comex:exp_price': { priceBase: BASE_CPI } });
    const { container } = render(<ViewCrossSource
      value={{ ...defaultState(), series: [{ b: 'mdic_comex', m: 'exp_price' }] }} onChange={vi.fn()} />);
    expect(legenda(container, 'Preço médio'))
      .toBe('MDIC · US$/kg · corrigido pelo CPI, a preços de outubro de 2026');
    expect(container.querySelector('.nominal-series-note')).toBeNull();
  });

  it('a corrected series served without its month names the index, never a guessed month', () => {
    comColunas({ 'ibge_pevs:prod_value': 'val_real_ipca_brl' });   // priceBase null
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    expect(legenda(container, 'Valor da produção'))
      .toBe('IBGE · R$ mil · corrigido pelo IPCA, a preços do mês mais recente do índice');
  });

  it('a quantity gets no phrase', () => {
    comColunas({ 'un_comtrade:world_qty': null });
    const { container } = render(<ViewCrossSource
      value={{ ...defaultState(), series: [{ b: 'un_comtrade', m: 'world_qty' }] }} onChange={vi.fn()} />);
    expect(legenda(container, 'Quantidade mundial')).toBe('Comtrade · kg');
    expect(container.querySelector('.nominal-series-note')).toBeNull();
  });

  it('a series on its way claims nothing: "…" for the unit, no phrase, no caveat', () => {
    comColunas({ 'mdic_comex:exp_value': 'val_real_cpi_usd' },
      { 'mdic_comex:exp_value': { loading: true, unit: '', points: [], priceBase: BASE_CPI } });
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    expect(legenda(container, 'Valor exportado')).toBe('MDIC · …');
    expect(container.querySelector('.nominal-series-note')).toBeNull();
    // The chip's tooltip reads the same response, through the same phrase.
    const chip = [...container.querySelectorAll('.xs-chip')].find((b) => b.textContent.includes('Valor exportado'));
    expect(chip.getAttribute('title')).toBe('soma · Valor');
  });

  describe('corrected values of years up to 1994 are indicative', () => {
    // A series whose first value ON SCREEN is `inicio`, in the column given.
    const desde = (inicio, coluna, pontos) => {
      window.crossCommonWindow = () => ({ y0: 1990, y1: 2020, union: [1990, 2020] });
      window.crossSeries = (b, m) => {
        const s = SERIES[`${b}:${m}`];
        if (!s) return null;
        return { ...s, valueColumn: coluna, points: pontos || [{ y: inicio, v: 10 }, { y: 2020, v: 200 }] };
      };
    };
    const umaSerie = { ...defaultState(), series: [{ b: 'ibge_pevs', m: 'prod_value' }] };

    it('a series corrected by a Brazilian index from 1990 on gets the main screens\' note', () => {
      desde(1990, 'val_real_ipca_brl');
      const { container } = render(<ViewCrossSource value={umaSerie} onChange={vi.fn()} />);
      expect(container.querySelector('.high-inflation-note')?.textContent)
        .toContain('Valores corrigidos de anos até 1994 são indicativos.');
    });

    it('control: from 1995 on, no note', () => {
      desde(1995, 'val_real_ipca_brl');
      const { container } = render(<ViewCrossSource value={umaSerie} onChange={vi.fn()} />);
      expect(container.querySelector('.high-inflation-note')).toBeNull();
    });

    it('control: the first value on screen counts, not the first year asked for', () => {
      desde(1990, 'val_real_ipca_brl', [{ y: 1990, v: null }, { y: 1997, v: 10 }, { y: 2020, v: 200 }]);
      const { container } = render(<ViewCrossSource value={umaSerie} onChange={vi.fn()} />);
      expect(container.querySelector('.high-inflation-note')).toBeNull();
    });

    it('control: a nominal series from 1990 gets no note (its rule is the currency reforms)', () => {
      desde(1990, 'val_yearfx_usd');
      const { container } = render(<ViewCrossSource value={umaSerie} onChange={vi.fn()} />);
      expect(container.querySelector('.high-inflation-note')).toBeNull();
    });

    it('control: a trade series corrected by the US CPI from 1990 gets no note (a Brazilian-index rule)', () => {
      desde(1990, 'val_real_cpi_usd');
      const { container } = render(<ViewCrossSource
        value={{ ...defaultState(), series: [{ b: 'mdic_comex', m: 'exp_value' }] }} onChange={vi.fn()} />);
      expect(container.querySelector('.high-inflation-note')).toBeNull();
    });
  });

  // ── Part of the declared trade with no corrected value (v1.108.44) ───────────────────────
  // A COMEX month can land before the CPI of that month: Gold leaves its corrected value NULL,
  // and the year's corrected sum skipped it in silence — the point fell by its value. The server
  // names it (`valueGap`); the screen says which year, how much of the declared value, why, and
  // what it does to the point. Shares come from the series' own response, per year.
  describe('a year whose declared trade has no corrected value', () => {
    const comLacuna = (k, gap, extra = {}) => {
      const orig = window.crossSeries;
      window.crossSeries = (b, m, opts) => {
        const s = orig(b, m, opts);
        if (!s || `${b}:${m}` !== k) return s;
        return { ...s, valueColumn: 'val_real_cpi_usd', priceBase: BASE_CPI, valueGap: gap, ...extra };
      };
    };
    const nota = (c) => c.querySelector('.series-value-gap-note')?.textContent ?? null;
    const ULTIMO_MES = { years: [2020], partial: [2020], shares: { 2020: 0.12 }, valuedRange: [2018, 2020] };

    it('part of the latest year: names the series, the share of the declared value, the reason, the effect', () => {
      comLacuna('mdic_comex:exp_value', ULTIMO_MES);
      const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
      expect(nota(container)).toBe('Valor exportado · MDIC: 12,0% do valor declarado de 2020 não tem correção '
        + 'pelo CPI. O CPI desse período ainda não entrou na base. O valor de 2020 soma só o restante.');
    });

    it('the export price does not fall with the month left out: it stands on the rest', () => {
      comLacuna('mdic_comex:exp_price', ULTIMO_MES);
      const { container } = render(<ViewCrossSource
        value={{ ...defaultState(), series: [{ b: 'mdic_comex', m: 'exp_price' }] }} onChange={vi.fn()} />);
      expect(nota(container)).toContain('Preço médio (US$/kg) · MDIC: 12,0% do valor declarado de 2020');
      expect(nota(container)).toContain('O preço de 2020 se apoia só no restante.');
    });

    it('a whole year with no corrected value has no point, and the note says so', () => {
      comLacuna('mdic_comex:exp_value',
        { years: [2020], partial: [], shares: { 2020: 1 }, valuedRange: [2018, 2019] });
      const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
      expect(nota(container)).toBe('Valor exportado · MDIC: não há valor corrigido pelo CPI em 2020. '
        + 'O CPI desse período ainda não entrou na base. A série não tem ponto em 2020.');
    });

    it('a tiny share keeps its digits: never "0,0%", which would read as nothing left out', () => {
      comLacuna('mdic_comex:exp_value', { ...ULTIMO_MES, shares: { 2020: 0.0004 } });
      const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
      expect(nota(container)).toContain('0,04% do valor declarado de 2020');
    });

    it('control: no gap, a series on its way, or one with no corrected column, gets no note', () => {
      comLacuna('mdic_comex:exp_value', null);
      expect(nota(render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />).container)).toBeNull();
      cleanup();
      stubGlobals();
      comLacuna('mdic_comex:exp_value', ULTIMO_MES, { loading: true, unit: '', points: [] });
      expect(nota(render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />).container)).toBeNull();
      cleanup();
      stubGlobals();
      comLacuna('mdic_comex:exp_value', ULTIMO_MES, { valueColumn: null, priceBase: null });
      expect(nota(render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />).container)).toBeNull();
    });
  });
});

// ── One reading for the view and the citation (v1.108.42) ───────────────────────────────────
// The reference describes what the screen draws because both call window.crossReading: the same
// crossSeries arguments, so the same cache keys — no second fetch, and the same price month.
describe('ViewCrossSource — window.crossReading is what the view reads', () => {
  const gravar = () => {
    const pedidos = [];
    const orig = window.crossSeries;
    window.crossSeries = (b, m, opts = {}) => { pedidos.push([b, m, opts]); return orig(b, m, opts); };
    return pedidos;
  };

  it.each([
    ['the default window', defaultState()],
    ['the researcher\'s years, clamped into the window', { ...defaultState(), y0: 2019, y1: 2031 }],
    ['a UF', { ...defaultState(), uf: 'PA' }],
  ])('%s: the same calls, with the same arguments', (_, st) => {
    const daTela = gravar();
    render(<ViewCrossSource value={st} onChange={vi.fn()} />);
    const comJanela = daTela.filter(([, , o]) => o.y0 != null);   // the chips read without one
    stubGlobals();
    const daCitacao = gravar();
    const leitura = window.crossReading(st);
    expect(daCitacao).toEqual(comJanela);
    expect(leitura.series.map((s) => s.key)).toEqual(['ibge_pevs:prod_value', 'mdic_comex:exp_value']);
  });

  it('clamps the years and keeps the UF it reads in', () => {
    const l = window.crossReading({ ...defaultState(), y0: 2010, y1: 2031, uf: 'PA' });
    expect([l.janela, l.y0, l.y1, l.uf]).toEqual([true, 2018, 2020, 'PA']);
  });

  it('no window known: nothing is read, and it says so', () => {
    window.crossCommonWindow = () => ({ y0: null, y1: null, union: null, pending: true });
    const pedidos = gravar();
    const l = window.crossReading(defaultState());
    expect([l.janela, l.y0, l.y1, l.series]).toEqual([false, null, null, []]);
    expect(pedidos).toEqual([]);
  });
});

// ── A window of one year (v1.108.25) ─────────────────────────────────────────────────────────
// Both year selectors on one year: the series has one point, and the table read "+0%" and
// "+0,0%" beside it, a stability nobody measured.
describe('ViewCrossSource — a window of one year (v1.108.25)', () => {
  const at = (y0, y1) => ({ ...defaultState(), y0, y1 });
  // [série, fonte, primeiro ano, último ano, variação acumulada, CAGR] of the table's first row.
  const firstRow = (c) => [...c.querySelector('.pc-table tbody tr').querySelectorAll('td')].map((td) => td.textContent);
  beforeEach(() => { Object.assign(window, REAL_GROWTH); });

  it('the two growth columns have no number, and the table says why', () => {
    const { container } = render(<ViewCrossSource value={at(2020, 2020)} onChange={vi.fn()} />);
    const [, , , , accum, cagr] = firstRow(container);
    expect(accum).toBe('—');
    expect(cagr).toBe('—');
    expect(container.textContent).toContain('2020 é o único ano da janela: a variação acumulada e o '
      + 'crescimento médio ao ano medem a mudança entre dois anos, e não há um segundo ano para comparar.');
  });

  it('control: with two years the columns measure, and there is no note', () => {
    const { container } = render(<ViewCrossSource value={at(2019, 2020)} onChange={vi.fn()} />);
    const [, , , , accum, cagr] = firstRow(container);
    expect(accum).toBe('+33%'); // IBGE: 150 → 200
    expect(cagr).toBe('+33,3%');
    expect(container.textContent).not.toContain('único ano');
  });

  // The column's name is the one Comparativo entre territórios already used, never the English
  // acronym "CAGR (a.a.)" (v1.108.76).
  it('the growth columns are "Variação acumulada" and "Crescimento médio ao ano"', () => {
    const { container } = render(<ViewCrossSource value={at(2019, 2020)} onChange={vi.fn()} />);
    const cabecalhos = [...container.querySelectorAll('.pc-table thead th')].map((th) => th.textContent);
    expect(cabecalhos.slice(-2)).toEqual(['Variação acumulada', 'Crescimento médio ao ano']);
    expect(container.textContent).not.toMatch(/CAGR/);
  });
});

// ── The window is the served coverage: it waits for it, and marks a partial year (v1.108.42) ──
// crossCommonWindow now reads /api/source-meta instead of a literal year pair per metric, so
// for a moment after the screen opens the window is not known. The screen waits — a guessed
// window would draw the wrong years and read every series twice. And COMEX publishes month by
// month: a window reaching its current year keeps it (the numbers follow the period chosen)
// and MARKS it, with the Visão geral's rule (window.anoParcial, real here).
describe('ViewCrossSource — the served window (v1.108.42)', () => {
  afterEach(() => { delete window.dataStore; });
  const kpi = (c, campo) => c.querySelector(`.kpi[data-label="Janela comparável"] .kpi-${campo}`).textContent;

  it('while the coverage is on its way: "…", no year selectors, no read for a guessed window', () => {
    window.crossCommonWindow = () => ({ y0: null, y1: null, union: null, pending: true });
    const pedidos = [];
    const orig = window.crossSeries;
    window.crossSeries = (b, m, opts = {}) => { pedidos.push(opts); return orig(b, m, opts); };
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    expect(kpi(container, 'value')).toBe('…');
    expect(kpi(container, 'sub')).toBe('lendo os anos de cada fonte');
    expect(container.querySelector('.kpi[data-label="Séries comparadas"] .kpi-value').textContent).toBe('2 / 4');
    expect(container.textContent).toContain('Lendo os anos cobertos por cada fonte…');
    expect(container.querySelectorAll('.xs-select').length).toBe(0);
    expect(container.querySelector('.pc-table')).toBeNull();
    // Only the picker's own reads, which carry no window — never one with a year in it.
    expect(pedidos.length).toBeGreaterThan(0);
    expect(pedidos.every((o) => o.y0 == null && o.y1 == null)).toBe(true);
  });

  it('no served span at all: "—" and the reason, never a fabricated year', () => {
    window.crossCommonWindow = () => ({ y0: null, y1: null, union: null, pending: false });
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    expect(kpi(container, 'value')).toBe('—');
    expect(container.textContent).toContain('Não foi possível ler os anos cobertos pelas fontes selecionadas');
    expect(container.textContent).not.toContain('null');
  });

  // MDIC's latest year is partial in this fixture: 10 months, the last complete year 2019.
  const mdicParcial = () => {
    window.dataStore = {
      meta: (id) => ({
        latest: id === 'mdic_comex'
          ? { yearComplete: false, completeYear: 2019, monthsInLatestYear: 10 }
          : { yearComplete: true, completeYear: 2020, monthsInLatestYear: null },
      }),
    };
  };

  it('a window reaching a partial year marks it wherever it is written, and names banco and months', () => {
    mdicParcial();
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    expect(kpi(container, 'value')).toBe('2018–2020');
    expect(kpi(container, 'sub')).toBe('fontes cobrem 1997–2024 · 2020 (parcial)');
    const ths = [...container.querySelectorAll('.pc-table thead th')].map((th) => th.textContent);
    expect(ths.slice(2, 4)).toEqual(['2018', '2020 (parcial)']);
    expect(container.textContent).toContain('Métricas comparativas · 2018–2020 (parcial)');
    const fim = container.querySelectorAll('.xs-select')[1];
    expect([...fim.options].map((o) => o.textContent)).toEqual(['2018', '2019', '2020 (parcial)']);
    expect(container.textContent).toContain('2020 (parcial): o ano cobre apenas 10 meses no MDIC.');
    // Marked, not hidden: the partial year is still the last point drawn.
    expect(multiLineProps.series[1].data.at(-1).y).toBe(2020);
  });

  it('control: a window ending on a complete year carries no mark and no note', () => {
    mdicParcial();
    const { container } = render(<ViewCrossSource value={{ ...defaultState(), y1: 2019 }} onChange={vi.fn()} />);
    expect(kpi(container, 'sub')).toBe('fontes cobrem 1997–2024');
    const ths = [...container.querySelectorAll('.pc-table thead th')].map((th) => th.textContent);
    expect(ths.slice(2, 4)).toEqual(['2018', '2019']);
    expect(container.textContent).not.toContain('o ano cobre apenas');
  });
});

// ── With the window known, the series themselves are still on their way (v1.108.42) ──────────
// The years arrive first (/api/source-meta), then each series (/api/cross/series). In between,
// window.crossSeries returns a shell with no points and no unit, and the view read it as data:
// "Não há ano em que todas as séries tenham medida", and two shells matched units ('' === '')
// into "Razão média (par)" and a ratio panel "Ambas as séries estão em ,". Reproduced with the
// real producer before the fix (a probe that left every series request pending). The shell
// below is the real producer's in flight: `loading: true`, since v1.108.42.
describe('ViewCrossSource — the series on their way (v1.108.42)', () => {
  const emVoo = (b, m) => ({
    banco: b, metric: m, key: `${b}:${m}`, bancoMeta: { short: b === 'ibge_pevs' ? 'IBGE' : 'MDIC' },
    label: SERIES[`${b}:${m}`].label, unit: '', family: SERIES[`${b}:${m}`].family,
    preview: false, loading: true, loadError: null, coverage: [0, 0], points: [],
  });
  const kpi4 = (c) => c.querySelectorAll('.kpi')[3];
  const celulas = (c) => [...c.querySelectorAll('.pc-table tbody tr')]
    .map((tr) => [...tr.querySelectorAll('td.num')].map((td) => td.textContent));

  it('says it is reading — never that no year has data — and draws, divides and correlates nothing', () => {
    window.crossSeries = (b, m) => emVoo(b, m);
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    const texto = container.textContent;
    expect(texto).toContain('Lendo as séries…');
    expect(texto).not.toContain('Não há ano em que');
    expect(texto).not.toContain('Cada série reindexada');
    expect(multiLineProps).toBeUndefined();
    expect(kpi4(container).dataset.label).toBe('Correlação (par principal)');
    expect(kpi4(container).querySelector('.kpi-value').textContent).toBe('…');
    expect(celulas(container)).toEqual([['…', '…', '…', '…'], ['…', '…', '…', '…']]);
    const corr = [...container.querySelectorAll('.pc-corr tbody td')].map((td) => td.textContent);
    expect(corr).toEqual(['—', '…', '…', '—']);
    expect([...container.querySelectorAll('.xs-legend-src')].map((s) => s.textContent))
      .toEqual(['IBGE · …', 'MDIC · …']);
  });

  it('two shells on their way are no same-unit pair: no ratio until both units arrive', () => {
    const par = { ...defaultState(), series: [{ b: 'ibge_pevs', m: 'prod_value' }, { b: 'mdic_comex', m: 'exp_brl' }] };
    window.crossSeries = (b, m) => emVoo(b, m);
    const { container, rerender } = render(<ViewCrossSource value={par} onChange={vi.fn()} />);
    expect(container.textContent).not.toContain('Razão entre séries');
    expect(container.textContent).not.toContain('Ambas as séries estão em');
    expect(kpi4(container).dataset.label).toBe('Correlação (par principal)');
    // Control: once they land in the same unit (R$ mil), the ratio is offered.
    window.crossSeries = (b, m) => ({ ...SERIES[`${b}:${m}`], loading: false });
    rerender(<ViewCrossSource value={{ ...par }} onChange={vi.fn()} />);
    expect(container.textContent).toContain('Ambas as séries estão em R$ mil');
    expect(kpi4(container).dataset.label).toBe('Razão média (par)');
  });

  it('dual axis: names no unit it does not have yet', () => {
    window.crossSeries = (b, m) => emVoo(b, m);
    const { container } = render(<ViewCrossSource value={{ ...defaultState(), mode: 'dual' }} onChange={vi.fn()} />);
    expect(container.textContent).toContain('Lendo as séries…');
    expect(container.textContent).not.toContain('Cada unidade no seu próprio eixo');
    expect(dualAxisProps).toBeUndefined();
  });

  it('one landed, one on its way: the landed row has its numbers, the other waits', () => {
    window.crossSeries = (b, m) => (b === 'ibge_pevs' ? { ...SERIES[`${b}:${m}`], loading: false } : emVoo(b, m));
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    expect(container.textContent).toContain('Lendo as séries…');
    const [ibge, mdic] = celulas(container);
    expect(ibge.every((v) => v !== '…')).toBe(true);
    expect(mdic).toEqual(['…', '…', '…', '…']);
  });

  it('control: a series that ANSWERED with no points is a measurement, and the screen says so', () => {
    window.crossSeries = (b, m) => (b === 'ibge_pevs'
      ? { ...SERIES[`${b}:${m}`], loading: false }
      : { ...emVoo(b, m), loading: false });
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    expect(container.textContent).not.toContain('Lendo as séries…');
    // Since v1.108.50 it is named, and it no longer takes the other series' base 100 with it.
    expect(container.textContent).toContain('Sem dados na janela: Valor exportado · MDIC.');
    expect(multiLineProps.series.map((s) => s.name)).toEqual(['Valor da produção · IBGE']);
    expect(multiLineProps.series[0].data[0]).toEqual({ y: 2018, v: 100 });
  });
});

// ── The export price says how much of the value stands behind it (v1.108.36) ─────────────────
// Since v1.108.13 each `exp_price` point carries `pricedShare`, and until v1.108.36 the view read
// it as {y, v} only: a price over part of the value would have been drawn as if it were whole.
// Below window.PRICED_SHARE_MIN (0,9) the screen names the year, with the wording of the Perfil
// do produto and of the Preço: porteira vs. FOB. The REAL seriesUtils helpers (pricedShareLow,
// fmtPctSig) and data.js fmtPct are loaded by vitest.setup.js; stubGlobals does not touch them.
describe('ViewCrossSource — cobertura do preço de exportação (v1.108.36)', () => {
  const comPreco = () => ({
    series: [{ b: 'ibge_pevs', m: 'prod_value' }, { b: 'mdic_comex', m: 'exp_price' }],
    mode: 'base100', y0: null, y1: null,
  });
  // The price points with these shares (2018, 2019, 2020) and, optionally, these prices.
  const comParcelas = (parcelas, precos = [0.5, 0.6, 0.7]) => {
    const orig = window.crossSeries;
    window.crossSeries = (b, m, opts) => {
      const s = orig(b, m, opts);
      if (!s || s.key !== 'mdic_comex:exp_price') return s;
      return { ...s, points: s.points.map((p, i) => ({ ...p, v: precos[i], pricedShare: parcelas[i] })) };
    };
  };
  const linhaDoPreco = (c) => [...[...c.querySelectorAll('.pc-table tbody tr')]
    .find((tr) => tr.textContent.includes('Preço médio')).querySelectorAll('td')]
    .map((td) => td.textContent);

  it('nomeia os anos cujo preço se apoia em parte do valor, e marca o preço na tabela', () => {
    comParcelas([0.72, 0.95, 0.8]);
    const { container } = render(<ViewCrossSource value={comPreco()} onChange={vi.fn()} />);
    expect(container.textContent).toContain('Preço apoiado em parte do valor: 2018 (72,0%), 2020 (80,0%). '
      + 'Nesses anos, parte do valor exportado está em embarques sem peso líquido.');
    // 2019 stands on 95% of the value: above the threshold, it goes unsaid.
    expect(container.textContent).not.toContain('2019 (');
    // The table's first and last year are 2018 and 2020: both prices carry their share.
    const [, , primeiro, ultimo] = linhaDoPreco(container);
    expect(primeiro).toBe('0,5 US$/kgapoiado em 72,0% do valor');
    expect(ultimo).toBe('0,7 US$/kgapoiado em 80,0% do valor');
  });

  it('um ano de preço inteiro nas pontas da tabela não ganha marca', () => {
    comParcelas([1, 0.5, 1]);
    const { container } = render(<ViewCrossSource value={comPreco()} onChange={vi.fn()} />);
    expect(container.textContent).toContain('Preço apoiado em parte do valor: 2019 (50,0%).');
    const [, , primeiro, ultimo] = linhaDoPreco(container);
    expect(primeiro).toBe('0,5 US$/kg');
    expect(ultimo).toBe('0,7 US$/kg');
  });

  it('cobertura abaixo de 1% não arredonda para "0,0%" (fmtPctSig)', () => {
    comParcelas([0.0003, 1, 1]);
    const { container } = render(<ViewCrossSource value={comPreco()} onChange={vi.fn()} />);
    expect(container.textContent).toContain('Preço apoiado em parte do valor: 2018 (0,03%).');
    expect(container.textContent).not.toContain('0,0%');
  });

  it('nomeia só o ano abaixo de 90%: nem o que está em 90%, nem a parcela desconhecida, nem a de um ano sem preço', () => {
    for (const [parcelas, precos, nota] of [
      // Exactly on the threshold is not below it, and a payload from before v1.108.13 has no
      // share: `null < 0.9` is true in JS, and pricedShareLow must not read it as a low one.
      [[0.9, 0.5, null], undefined, 'Preço apoiado em parte do valor: 2019 (50,0%).'],
      // A share with no price is moot: the year has no price to qualify.
      [[0.3, 0.5, 1], [null, 0.6, 0.7], 'Preço apoiado em parte do valor: 2019 (50,0%).'],
      [[1, 1, 1], undefined, null],                  // the measured production state (2026-12-04)
      [[undefined, null, undefined], undefined, null],
    ]) {
      comParcelas(parcelas, precos);
      const { container } = render(<ViewCrossSource value={comPreco()} onChange={vi.fn()} />);
      if (nota) {
        expect(container.textContent).toContain(nota);
        expect(container.textContent.match(/apoiado em/g), String(parcelas)).toHaveLength(1);
      } else {
        expect(container.textContent, String(parcelas)).not.toContain('apoiado em');
      }
      cleanup();
      stubGlobals();
    }
  });

  it('a nota vale para todo modo de desenho, porque todos desenham o mesmo preço', () => {
    for (const mode of ['base100', 'dual', 'panels']) {
      comParcelas([0.72, 1, 1]);
      const { container } = render(<ViewCrossSource value={{ ...comPreco(), mode }} onChange={vi.fn()} />);
      expect(container.textContent).toContain('Preço apoiado em parte do valor: 2018 (72,0%).');
      cleanup();
      stubGlobals();
    }
  });
});

// ── What a link asked for and the view cannot draw (v1.108.36) ───────────────────────────────
// `?xs=comex:exp_value|ibge_pevs:prod_value` drew a nameless series credited to IBGE PEVS, with
// no point in any year, and the base 100 of the real series vanished with it ("Não há ano em que
// todas as séries tenham medida"). The decoder drops what it can judge from the link alone; the
// view is the second guard, and the only one for a banco whose lack of data is known after its
// maturity loads. Both name what they drop.
describe('ViewCrossSource — séries do link que ficaram de fora (v1.108.36)', () => {
  const pedidos = () => {
    const calls = [];
    const orig = window.crossSeries;
    window.crossSeries = (b, m, opts) => { calls.push(b + ':' + m); return orig(b, m, opts); };
    return calls;
  };

  it('um par que nenhum banco oferece não é pedido, não é desenhado, e a tela o nomeia', () => {
    const calls = pedidos();
    const onChange = vi.fn();
    const value = {
      series: [{ b: 'comex', m: 'exp_value' }, { b: 'ibge_pevs', m: 'prod_value' }],
      mode: 'base100', y0: null, y1: null,
    };
    const { container } = render(<ViewCrossSource value={value} onChange={onChange} />);
    expect(calls).not.toContain('comex:exp_value');
    // The real series keeps its base 100.
    expect(multiLineProps.series.map((s) => s.name)).toEqual(['Valor da produção · IBGE']);
    expect(multiLineProps.series[0].data[0].v).toBe(100);
    expect(container.textContent).not.toContain('Não há ano em que');
    expect(container.querySelector('.kpi[data-label="Séries comparadas"] .kpi-value').textContent).toBe('1 / 4');
    expect(container.textContent).toContain('Séries do link que ficaram de fora: '
      + 'comex:exp_value (nenhum banco com esse nome). O cruzamento só desenha as séries que o '
      + 'seletor abaixo permite escolher, no máximo 4 de cada vez e sem repetição.');
    // The pair also leaves the selection itself, so the hero, the citation and the link stop
    // naming it; the note keeps it.
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({
      series: [{ b: 'ibge_pevs', m: 'prod_value' }],
      ignored: [{ ref: 'comex:exp_value', b: 'comex', m: 'exp_value', motivo: 'banco' }],
      fallback: false,
    }));
  });

  it('nomeia cada motivo: banco desconhecido, série que o banco não oferece, banco sem dados', () => {
    const value = {
      series: [
        { b: 'ibge_pevs', m: 'prod_value' },
        { b: 'ibge_pevs', m: 'exp_value' },   // a real banco, a series it does not offer
        { b: 'sefaz', m: 'flow_value' },       // in the registry, no data yet (planned)
      ],
      ignored: [{ ref: 'comex:exp_value', b: 'comex', m: 'exp_value', motivo: 'banco' }],
      mode: 'base100', y0: null, y1: null,
    };
    const { container } = render(<ViewCrossSource value={value} onChange={vi.fn()} />);
    expect(container.textContent).toContain('Séries do link que ficaram de fora: '
      + 'comex:exp_value (nenhum banco com esse nome), '
      + 'ibge_pevs:exp_value (o IBGE não oferece essa série), '
      + 'Fluxo interno · SEFAZ (banco ainda sem dados).');
    expect(multiLineProps.series.length).toBe(1);
  });

  it('a repetida e a que passa do limite de 4 são nomeadas pelo nome da série', () => {
    const value = {
      series: [{ b: 'ibge_pevs', m: 'prod_value' }],
      ignored: [
        { ref: 'ibge_pevs:prod_value', b: 'ibge_pevs', m: 'prod_value', motivo: 'repetida' },
        { ref: 'mdic_comex:exp_price', b: 'mdic_comex', m: 'exp_price', motivo: 'limite' },
      ],
      mode: 'base100', y0: null, y1: null,
    };
    const { container } = render(<ViewCrossSource value={value} onChange={vi.fn()} />);
    expect(container.textContent).toContain('Séries do link que ficaram de fora: '
      + 'Valor da produção · IBGE (repetida), '
      + 'Preço médio (US$/kg) · MDIC (além do limite de 4 séries).');
  });

  it('sem nenhuma série que possa desenhar, abre a comparação padrão e diz isso', () => {
    const onChange = vi.fn();
    const value = { series: [{ b: 'comex', m: 'exp_value' }], mode: 'base100', y0: null, y1: null };
    const { container } = render(<ViewCrossSource value={value} onChange={onChange} />);
    expect(multiLineProps.series.map((s) => s.name)).toEqual([
      'Valor da produção · IBGE', 'Valor exportado · MDIC', 'Valor da silvicultura · IBGE',
    ]);
    expect(container.textContent).toContain('Nenhuma série do link pôde ser desenhada, e o painel abriu a comparação padrão.');
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({
      series: window.DEFAULT_CROSS_STATE.series, fallback: true,
    }));
  });

  it('a escolha do pesquisador substitui a do link, e a nota sai com ela', () => {
    const onChange = vi.fn();
    const value = {
      series: [{ b: 'ibge_pevs', m: 'prod_value' }],
      ignored: [{ ref: 'comex:exp_value', b: 'comex', m: 'exp_value', motivo: 'banco' }],
      mode: 'base100', y0: null, y1: null,
    };
    const { container } = render(<ViewCrossSource value={value} onChange={onChange} />);
    const offChip = [...container.querySelectorAll('.xs-chip:not(.on)')].find((c) => !c.disabled);
    fireEvent.click(offChip);
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ ignored: null, fallback: false }));
  });

  it('tira o par da seleção uma vez só, e sem nada a nomear não há nota nem atualização', () => {
    const onChange = vi.fn();
    const value = {
      series: [{ b: 'comex', m: 'exp_value' }, { b: 'ibge_pevs', m: 'prod_value' }],
      mode: 'base100', y0: null, y1: null,
    };
    const { container, rerender } = render(<ViewCrossSource value={value} onChange={onChange} />);
    expect(onChange).toHaveBeenCalledTimes(1);
    // The parent stores the cleaned selection (main.jsx does): the effect has nothing left to
    // move, so it settles instead of writing the state again on every render.
    const limpa = onChange.mock.calls[0][0];
    rerender(<ViewCrossSource value={limpa} onChange={onChange} />);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('comex:exp_value (nenhum banco com esse nome)');
    // Nothing to name (the researcher's own choice clears `ignored`): no note, no update.
    rerender(<ViewCrossSource value={{ ...limpa, ignored: null }} onChange={onChange} />);
    expect(container.textContent).not.toContain('ficaram de fora');
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('um modo desconhecido desenha a base 100 em vez de nenhum gráfico', () => {
    // `?xm=xyz` matched none of the three charts: the card kept its legend and drew nothing.
    const { container } = render(<ViewCrossSource value={{ ...defaultState(), mode: 'xyz' }} onChange={vi.fn()} />);
    expect(multiLineProps, 'nenhum gráfico desenhado').toBeTruthy();
    expect(multiLineProps.series.length).toBe(2);
    const ligado = [...container.querySelectorAll('.seg-opt.on')].map((b) => b.textContent);
    expect(ligado).toEqual(['Base 100']);
  });
});

// ── A series with no year above zero leaves the base search, by name (v1.108.50) ──────────────
// commonBaseYear asks a year above zero of every series it is given. A series with none (no
// point in the window, or every point at zero) took the base 100 of every other series with it,
// and the screen said only "Não há ano em que todas as séries tenham medida". Measured on prod
// (2026-12-06, /api/cross/series): Amapá's Massa da silvicultura is 0 in each of the 29 years of
// 1997–2025; Acre's silviculture has no row at all; the landing comparison cut to the Distrito
// Federal up to 2016 has no extraction point (it starts in 2017). The COMEX series beside each
// had a value every year, and lost its line. The other two comparisons (products, territories)
// already took such a series out of the search (v1.108.43); the Cruzamento now does too.
describe('ViewCrossSource — a série sem ano acima de zero sai da busca do ano-base (v1.108.50)', () => {
  // Replace the points of some series, inside the window the view asks for.
  const comPontos = (porChave) => {
    const orig = window.crossSeries;
    window.crossSeries = (b, m, opts = {}) => {
      const s = orig(b, m, opts);
      const k = `${b}:${m}`;
      if (!s || !(k in porChave)) return s;
      const { y0, y1 } = opts;
      return { ...s, points: porChave[k].filter((p) => (y0 == null || p.y >= y0) && (y1 == null || p.y <= y1)) };
    };
  };
  const linhas = (c) => [...c.querySelectorAll('.pc-table tbody tr')]
    .map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent));
  const corr = (c) => [...c.querySelectorAll('.pc-corr tbody td')].map((td) => td.textContent);
  const nota = (c) => c.querySelector('.xs-mode-note').textContent;
  const zeros = [{ y: 2018, v: 0 }, { y: 2019, v: 0 }, { y: 2020, v: 0 }];
  beforeEach(() => { Object.assign(window, REAL_GROWTH); window.pearsonByYear = REAL_PEARSON; });

  it('a série toda em zero (o Amapá) sai do gráfico e da busca, e a tela a nomeia', () => {
    comPontos({ 'ibge_pevs:prod_value': zeros });
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    // The other series keeps its base 100: its own first year above zero.
    expect(multiLineProps.series.map((s) => s.name)).toEqual(['Valor exportado · MDIC']);
    expect(multiLineProps.series[0].data.map((d) => d.v)).toEqual([100, 112.5, 150]);
    expect(multiLineProps.label).toBe('índice (2018=100)');
    expect(nota(container)).toBe('Cada série do gráfico reindexada a 100 em 2018 — compara trajetórias '
      + 'independentemente da unidade (US$ mil).');
    expect(container.textContent).toContain('Nenhum ano acima de zero na janela: Valor da produção · IBGE. '
      + 'De zero a zero não há variação a medir, por isso ela fica fora do índice, da variação acumulada, '
      + 'do crescimento médio e da correlação.');
    expect(container.textContent).not.toContain('Não há ano em que');
    expect(container.textContent).not.toContain('Sem dados na janela');
    // What the note says it costs: its row reads 0 at both ends and '—' in both growth columns,
    // and its correlation cells '—' (from zero to zero no year has a growth).
    expect(linhas(container)[0]).toEqual(['Valor da produção', 'IBGE', '0 R$ mil', '0 R$ mil', '—', '—']);
    expect(corr(container)).toEqual(['—', '—', '—', '—']);
  });

  it('a série sem nenhum ponto (o Acre, o DF até 2016) sai do gráfico e da busca, e a tela a nomeia', () => {
    comPontos({ 'ibge_pevs:prod_value': [] });
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    expect(multiLineProps.series.map((s) => s.name)).toEqual(['Valor exportado · MDIC']);
    expect(multiLineProps.series[0].data[0]).toEqual({ y: 2018, v: 100 });
    expect(container.textContent).toContain('Sem dados na janela: Valor da produção · IBGE. Nenhum ano da '
      + 'janela selecionada tem dados dessa série, por isso ela fica fora do índice, da variação acumulada, '
      + 'do crescimento médio e da correlação.');
    expect(container.textContent).not.toContain('Nenhum ano acima de zero');
    expect(linhas(container)[0]).toEqual(['Valor da produção', 'IBGE', '—', '—', '—', '—']);
  });

  it('com zeros e lacunas, duas séries em zero e uma sem dados: cada lista no plural, e a base fica com a que sobra', () => {
    const value = {
      series: [{ b: 'ibge_pevs', m: 'prod_value' }, { b: 'un_comtrade', m: 'world_qty' },
        { b: 'mdic_comex', m: 'exp_value' }, { b: 'mdic_comex', m: 'exp_price' }],
      mode: 'base100', y0: null, y1: null,
    };
    comPontos({
      'ibge_pevs:prod_value': [{ y: 2018, v: 0 }, { y: 2019, v: null }, { y: 2020, v: 0 }],
      'un_comtrade:world_qty': zeros,
      'mdic_comex:exp_price': [{ y: 2019, v: null }],
    });
    const { container } = render(<ViewCrossSource value={value} onChange={vi.fn()} />);
    expect(multiLineProps.series.map((s) => s.name)).toEqual(['Valor exportado · MDIC']);
    expect(container.textContent).toContain('Nenhum ano acima de zero na janela: Valor da produção · IBGE, '
      + 'Quantidade mundial · Comtrade. De zero a zero não há variação a medir, por isso elas ficam fora');
    expect(container.textContent).toContain('Sem dados na janela: Preço médio (US$/kg) · MDIC. Nenhum ano da '
      + 'janela selecionada tem dados dessa série, por isso ela fica fora');
  });

  it('sem ano comum entre as séries acima de zero: uma frase no lugar do gráfico, com os nomes', () => {
    comPontos({ 'ibge_pevs:prod_value': [{ y: 2018, v: 5 }], 'mdic_comex:exp_value': [{ y: 2020, v: 9 }] });
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    expect(multiLineProps, 'eixos em volta de nada').toBeUndefined();
    expect(nota(container)).toBe('Nenhum ano de 2018–2020 serve de base 100: o índice precisa de um ano em que '
      + 'Valor da produção · IBGE e Valor exportado · MDIC estejam acima de zero ao mesmo tempo.');
    expect(container.textContent).not.toContain('Sem dados na janela');
    expect(container.textContent).not.toContain('Nenhum ano acima de zero');
  });

  it('nenhuma série acima de zero: a frase diz o que o índice pede, e cada série é nomeada', () => {
    comPontos({ 'ibge_pevs:prod_value': zeros, 'mdic_comex:exp_value': [] });
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    expect(multiLineProps).toBeUndefined();
    expect(nota(container)).toBe('Nenhum ano de 2018–2020 serve de base 100: o índice precisa de um ano acima de zero.');
    expect(container.textContent).toContain('Sem dados na janela: Valor exportado · MDIC.');
    expect(container.textContent).toContain('Nenhum ano acima de zero na janela: Valor da produção · IBGE.');
  });

  it('numa janela de um ano a frase fala do ano, não de "nenhum ano de 2019–2019"', () => {
    comPontos({ 'ibge_pevs:prod_value': zeros, 'mdic_comex:exp_value': zeros });
    const { container } = render(<ViewCrossSource value={{ ...defaultState(), y0: 2019, y1: 2019 }} onChange={vi.fn()} />);
    expect(nota(container)).toBe('O ano de 2019 não serve de base 100: o índice precisa de um ano acima de zero.');
  });

  it('as listas valem em todo modo, e no eixo duplo e nos painéis a série em zero segue desenhada', () => {
    for (const [mode, props] of [['dual', () => dualAxisProps], ['panels', () => stackedProps]]) {
      comPontos({ 'ibge_pevs:prod_value': zeros });
      const { container } = render(<ViewCrossSource value={{ ...defaultState(), mode }} onChange={vi.fn()} />);
      expect(container.textContent, mode).toContain('Nenhum ano acima de zero na janela: Valor da produção · IBGE.');
      // In its native unit a line at 0 is a measurement, so these modes keep it.
      expect(props().series.map((s) => s.label), mode).toEqual(['Valor da produção', 'Valor exportado']);
      cleanup();
      stubGlobals();
      Object.assign(window, REAL_GROWTH);
    }
  });

  it('a série cuja leitura falhou sai da busca sem lista: a nota de erro do alto já diz o que houve', () => {
    const orig = window.crossSeries;
    window.crossSeries = (b, m, opts) => (b === 'mdic_comex'
      ? { ...orig(b, m, opts), points: [], unit: '', loading: false, loadError: 'HTTP 500' }
      : orig(b, m, opts));
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    expect(container.querySelector('.load-err')).toBeTruthy();
    expect(multiLineProps.series.map((s) => s.name)).toEqual(['Valor da produção · IBGE']);
    expect(nota(container)).toBe('Cada série do gráfico reindexada a 100 em 2018 — compara trajetórias '
      + 'independentemente da unidade (R$ mil).');
    expect(container.textContent).not.toContain('Sem dados na janela');
  });

  it('controle: uma série com lacunas mas com ano acima de zero fica na busca (o DF de 1997–2025)', () => {
    comPontos({ 'ibge_pevs:prod_value': [{ y: 2019, v: 3 }, { y: 2020, v: 6 }] });
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    expect(multiLineProps.series.map((s) => s.name)).toEqual(['Valor da produção · IBGE', 'Valor exportado · MDIC']);
    expect(multiLineProps.label).toBe('índice (2019=100)');
    expect(nota(container)).toBe('Cada série reindexada a 100 em 2019 — compara trajetórias '
      + 'independentemente da unidade (R$ mil · US$ mil).');
    expect(container.textContent).not.toContain('Sem dados na janela');
    expect(container.textContent).not.toContain('Nenhum ano acima de zero');
  });

  it('controle: com toda série acima de zero, nada muda', () => {
    const { container } = render(<ViewCrossSource value={defaultState()} onChange={vi.fn()} />);
    expect(multiLineProps.series.map((s) => s.name)).toEqual(['Valor da produção · IBGE', 'Valor exportado · MDIC']);
    expect(nota(container)).toBe('Cada série reindexada a 100 em 2018 — compara trajetórias '
      + 'independentemente da unidade (R$ mil · US$ mil).');
    expect(container.textContent).not.toContain('Sem dados na janela');
    expect(container.textContent).not.toContain('Nenhum ano acima de zero');
  });
});
