// ViewProductivity.cov.test.jsx — coverage smoke + branch tests for the
// agricultural yield/area view (ViewProductivity.jsx, PAM-only). It is a
// self-data view: it reads window.productivityData(database, crop, summary), so we
// stub that producer plus the window.* formatters/widgets and drive:
//   - the no-data empty state (EmptyCard) — banco without the 'yield' capability,
//   - a full render: crop selector, the 4 KPIs (rendimento/área/produção/CAGR), the
//     national yield+area LineCharts, the per-UF tile map + ranking BarChart,
//   - the NotApplicableNote (basket-active) branch,
//   - the fmtArea/fmtProd magnitude branches (>= 1e6 → "mi", else "mil").

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
// The REAL seriesUtils — `materialityFloor` and the `AREA_FLOOR` calibration are the target of the
// area-floor test; with a stub, the test would examine the stub. For the same reason the
// call in the view is unconditional: the missing helper must blow up, not go back to silently putting
// a 205 ha UF at the top of the ranking.
import './seriesUtils.js';
// The REAL note, not a stub: it is the "nada some em silêncio" half of the floor, and a stub
// would leave the sweep green with the screen silent. It is the same reason why
// ViewOverview.test.jsx imports the real RecorteNote.
import './MaterialityFloorNote.jsx';

// The REAL fmtSigned (data.js, loaded by vitest.setup.js), kept before any stubGlobals call
// replaces it: it writes '—' for an absent rate, where the stand-in below prints "+null%".
const REAL_FMT_SIGNED = window.fmtSigned;

function stubGlobals(prodData) {
  window.productivityData = () => prodData;
  // The stub must return '—' for absent, like the REAL numBR: with
  // `Number(null).toFixed()` it printed "0", and an absent yield appeared as
  // "0 kg/ha" in the test even with the correct code — the stub hid the defect the
  // test exists to catch.
  window.numBR = (v, d) => (v == null ? '—' : Number(v).toFixed(d == null ? 0 : d).replace('.', ','));
  window.fmtSigned = (v) => `${v >= 0 ? '+' : ''}${v}%`;
  // Widgets → readable DOM.
  window.EmptyCard = ({ children }) => <div className="empty-card">{children}</div>;
  // NotApplicableNote with the real atom's rule (Atoms.jsx): one line per message, nothing
  // when every message is empty — a stub that renders an empty box hides a real "nothing".
  window.NotApplicableNote = ({ note }) => {
    const msgs = note ? Object.values(note).filter(Boolean) : [];
    return msgs.length ? <div className="na-note">{msgs.join(' ')}</div> : null;
  };
  window.LoadErrorNote = ({ error }) => (error ? <div className="load-err">{error}</div> : null);
  window.KpiCardSpark = ({ label, value }) => (
    <div className="kpi">
      <span className="kpi-label">{label}</span>
      <span className="kpi-value">{value}</span>
    </div>
  );
  window.SectionHeader = ({ title, overline }) => (
    <div className="sh">
      <span className="sh-overline">{overline}</span>
      <span className="sh-title">{title}</span>
    </div>
  );
  window.UnitFamilyTag = () => <span className="uf-tag" />;
  window.LineChart = (props) => <div className="line-chart" data-points={(props.data || []).length} />;
  window.BarChart = (props) => (
    <div className="bar-chart" data-points={(props.data || []).length}
         data-ufs={(props.data || []).map((d) => d.uf).join(',')}
         data-hover-key={props.hoverKey || ''} />
  );
  window.BrazilTileMap = (props) => (
    <div className="tile-map" data-points={(props.data || []).length}
         data-ufs={(props.data || []).map((d) => d.uf).join(',')}
         data-sem-cor={(props.data || []).filter((d) => d[props.valueKey] == null)
           .map((d) => d.uf).join(',')} />
  );
}

// A representative productivityData payload (PAM-shaped). Area/prod are in the
// >= 1e6 band so the "mi ha" / "mi t" formatting branch is exercised.
function makeData(overrides = {}) {
  return {
    crop: { code: 'C1', name: 'Soja' },
    crops: [
      { code: 'C1', name: 'Soja' },
      { code: 'C2', name: 'Milho' },
    ],
    yieldUnit: 'kg/ha',
    areaUnit: 'ha',
    series: [
      { y: 2019, yieldKgHa: 3000, areaHa: 2_000_000, prodT: 6_000_000 },
      { y: 2020, yieldKgHa: 3300, areaHa: 2_100_000, prodT: 6_930_000 },
    ],
    national: { yieldCagr: 4.2 },
    byUF: [
      { uf: 'MT', name: 'Mato Grosso', yieldKgHa: 3500.6 },
      { uf: 'PR', name: 'Paraná', yieldKgHa: 3400.2 },
    ],
    notApplicable: undefined,
    ...overrides,
  };
}

let ViewProductivity;

beforeEach(async () => {
  await import('./ViewProductivity.jsx'); // registers window.ViewProductivity
  ViewProductivity = window.ViewProductivity;
});

afterEach(() => cleanup());

describe('ViewProductivity — cultura CONTADA (abacaxi, coco-da-baía)', () => {
  // A count, not a weight: the payload carries yieldUnit 'frutos/ha' and prodUnit 'mil frutos'. The production
  // arrives in THOUSANDS of fruits, so 1,57 million of it is 1,6 billion fruits.
  const contada = () => makeData({
    crop: { code: 'C9', name: 'Abacaxi' },
    yieldUnit: 'frutos/ha',
    prodUnit: 'mil frutos',
    series: [
      { y: 2019, yieldKgHa: 24000, areaHa: 60_000, prodT: 1_440_000 },
      { y: 2020, yieldKgHa: 24400, areaHa: 62_000, prodT: 1_573_000 },
    ],
  });

  it('chama a produção de frutos e o rendimento de frutos/ha, nunca de t e kg/ha', () => {
    stubGlobals(contada());
    const { container } = render(
      <ViewProductivity summary={{}} conventions={{ currency: 'BRL' }} database="ibge_pam" />
    );
    const valores = [...container.querySelectorAll('.kpi-value')].map((e) => e.textContent);
    expect(valores.some((v) => v.includes('bi frutos'))).toBe(true);
    expect(valores.some((v) => v.includes('frutos/ha'))).toBe(true);
    // No weight unit in the production, nor in the yield.
    expect(valores.some((v) => / (mi |mil )?t$/.test(v) || v.includes('kg/ha'))).toBe(false);
    const rotulos = [...container.querySelectorAll('.kpi-label')].map((e) => e.textContent);
    expect(rotulos.some((l) => l.includes('Rendimento nacional') && l.includes('frutos/ha'))).toBe(true);
    // The MASS unit label does not appear: it would say kg/ha.
    expect(container.querySelector('.uf-tag')).toBeNull();
  });

  it('abaixo de um milhão de mil frutos cai nas faixas "mi frutos" e "mil frutos"', () => {
    stubGlobals(makeData({
      yieldUnit: 'frutos/ha',
      prodUnit: 'mil frutos',
      series: [{ y: 2020, yieldKgHa: 9000, areaHa: 500, prodT: 4_500 }],
    }));
    const { container } = render(
      <ViewProductivity summary={{}} conventions={{}} database="ibge_pam" />
    );
    expect([...container.querySelectorAll('.kpi-value')].some((e) => e.textContent.includes('mi frutos'))).toBe(true);
  });

  it('uma cultura em peso (sem prodUnit, como antes) continua em t e kg/ha', () => {
    stubGlobals(makeData());
    const { container } = render(
      <ViewProductivity summary={{}} conventions={{}} database="ibge_pam" />
    );
    const valores = [...container.querySelectorAll('.kpi-value')].map((e) => e.textContent);
    expect(valores.some((v) => v.includes('mi t'))).toBe(true);
    expect(valores.some((v) => v.includes('frutos'))).toBe(false);
    expect(container.querySelector('.uf-tag')).toBeTruthy();
  });
});

describe('ViewProductivity — empty state', () => {
  it('renders the EmptyCard when the producer returns null (no yield capability)', () => {
    stubGlobals(null);
    const { container } = render(
      <ViewProductivity summary={{}} conventions={{}} database="ibge_pevs" />
    );
    expect(container.querySelector('.empty-card')).toBeTruthy();
    expect(container.textContent).toContain('não expõe rendimento agrícola');
  });
});

describe('ViewProductivity — full render (PAM)', () => {
  it('renders the crop selector, the four KPIs, the trajectory charts and the UF geography', () => {
    stubGlobals(makeData());
    const { container } = render(
      <ViewProductivity summary={{}} conventions={{ currency: 'BRL' }} database="ibge_pam" />
    );

    // Crop selector with both crops; the active one (C1/Soja) carries the 'on' class.
    expect(container.textContent).toContain('Lavoura em análise');
    const chips = [...container.querySelectorAll('.pp-chip')];
    expect(chips.map((c) => c.textContent.trim())).toEqual(['Soja', 'Milho']);
    expect(chips[0].className).toContain('on');

    // KPI strip — four cards.
    const kpiLabels = [...container.querySelectorAll('.kpi-label')].map((e) => e.textContent);
    expect(kpiLabels.some((l) => l.includes('Rendimento nacional'))).toBe(true);
    expect(kpiLabels).toContain('Área colhida');
    expect(kpiLabels).toContain('Produção');
    expect(kpiLabels).toContain('Crescimento médio do rendimento ao ano');

    // fmtArea/fmtProd hit the >= 1e6 branch → "mi ha" / "mi t".
    const kpiValues = [...container.querySelectorAll('.kpi-value')].map((e) => e.textContent);
    expect(kpiValues.some((v) => v.includes('mi ha'))).toBe(true);
    expect(kpiValues.some((v) => v.includes('mi t'))).toBe(true);

    // Two national trajectory LineCharts + the per-UF tile map + the ranking BarChart.
    expect(container.querySelectorAll('.line-chart').length).toBe(2);
    expect(container.querySelector('.tile-map')).toBeTruthy();
    expect(container.querySelector('.bar-chart')).toBeTruthy();

    // No basket note when notApplicable is undefined.
    expect(container.querySelector('.na-note')).toBeNull();
  });

  it('surfaces the basket NotApplicableNote when the producer flags it', () => {
    stubGlobals(
      makeData({
        notApplicable: { basket: 'A cesta de produtos não se aplica aqui.' },
      })
    );
    const { container } = render(
      <ViewProductivity summary={{ basket: ['C1'] }} conventions={{}} database="ibge_pam" />
    );
    expect(container.querySelector('.na-note')).toBeTruthy();
    expect(container.textContent).toContain('A cesta de produtos não se aplica aqui.');
  });

  it('falls into the "mil ha"/"mil t" formatting branch for sub-million area/production', () => {
    stubGlobals(
      makeData({
        series: [
          { y: 2019, yieldKgHa: 2000, areaHa: 30_000, prodT: 60_000 },
          { y: 2020, yieldKgHa: 2100, areaHa: 32_000, prodT: 67_200 },
        ],
      })
    );
    const { container } = render(
      <ViewProductivity summary={{}} conventions={{}} database="ibge_pam" />
    );
    const kpiValues = [...container.querySelectorAll('.kpi-value')].map((e) => e.textContent);
    expect(kpiValues.some((v) => v.includes('mil ha'))).toBe(true);
    expect(kpiValues.some((v) => v.includes('mil t'))).toBe(true);
  });

  it('guards the empty-series loading frame without crashing', () => {
    // series: [] → no card shows a number (each frame's wording is tested further down).
    stubGlobals(makeData({ series: [], byUF: [] }));
    const { container } = render(
      <ViewProductivity summary={{}} conventions={{}} database="ibge_pam" />
    );
    // Still renders the selector + KPI strip (no throw on the empty series).
    expect(container.textContent).toContain('Lavoura em análise');
    expect(container.querySelectorAll('.kpi').length).toBe(4);
  });
});

// ── The area floor (v1.57.0) ───────────────────────────────────────────────
//
// EXTERNAL ANCHOR: sugarcane (cana-de-açúcar), 2024 crop, measured in serving_pam_annual on
// 2026-09-07 — the 8 UFs of highest yield, in their real order. Not an invented fixture:
// it is exactly what the screen showed, with the DF (205 ha, 0,002% of the national area)
// heading "UFs mais produtivas" because of the source's rounding.
const CANA_2024 = [
  { uf: 'DF', name: 'Distrito Federal', areaHa: 205, yieldKgHa: 85000 },
  { uf: 'TO', name: 'Tocantins', areaHa: 36105, yieldKgHa: 81663 },
  { uf: 'MT', name: 'Mato Grosso', areaHa: 241946, yieldKgHa: 81479 },
  { uf: 'GO', name: 'Goiás', areaHa: 1015810, yieldKgHa: 79735 },
  { uf: 'MS', name: 'Mato Grosso do Sul', areaHa: 672523, yieldKgHa: 78063 },
  { uf: 'SP', name: 'São Paulo', areaHa: 5398676, yieldKgHa: 77532 },
  { uf: 'MG', name: 'Minas Gerais', areaHa: 1118810, yieldKgHa: 74869 },
  { uf: 'BA', name: 'Bahia', areaHa: 74564, yieldKgHa: 74768 },
];

describe('ViewProductivity — piso de área no ranking e no mapa', () => {
  function renderCana() {
    stubGlobals(makeData({ crop: { code: 'C1', name: 'Cana-de-açúcar' }, byUF: CANA_2024 }));
    return render(<ViewProductivity summary={{}} conventions={{}} database="ibge_pam" />);
  }

  it('o ranking deixa de ser liderado pela UF de área desprezível', () => {
    const { container } = renderCana();
    const ufs = container.querySelector('.bar-chart').getAttribute('data-ufs').split(',');
    // TO is the leader that the query over the 27 real UFs also returns with the floor on.
    expect(ufs[0]).toBe('TO');
    expect(ufs).not.toContain('DF'); // 205 ha — reprova nas duas provas
    // And the comparable UFs are ALL still there, in yield order. TO is among
    // them because of the ABSOLUTE test: 36.105 ha, only 0,42% of the recorte.
    expect(ufs).toEqual(['TO', 'MT', 'GO', 'MS', 'SP', 'MG', 'BA']);
  });

  it('as UFs de fora permanecem no MAPA, sem cor de intensidade (não somem)', () => {
    const { container } = renderCana();
    const mapa = container.querySelector('.tile-map');
    // All 8 stay in the grid — leaving the gradient is not leaving the map.
    expect(mapa.getAttribute('data-points')).toBe('8');
    // The one left out arrives with a NULL value (quantile index -1 ⇒ neutral cell).
    // Zero would be an assertion of zero yield; null is the refusal to compare.
    expect(mapa.getAttribute('data-sem-cor').split(',')).toEqual(['DF']);
  });

  it('a tela NOMEIA quem ficou de fora, com a área e o motivo', () => {
    const { container } = renderCana();
    expect(container.textContent).toContain('Fora da comparação por área');
    expect(container.textContent).toContain('DF');
    expect(container.textContent).toContain('205 ha'); // the concrete area, for the reader to judge
    // The note states the RULE (the two failed tests), not a cause that would only hold
    // for part of the list: "arredondamento da fonte" is true for 205 ha and false
    // for 50 mil, and the same note can cover both.
    expect(container.textContent).toContain('0,5% da área colhida do recorte');
    expect(container.textContent).toContain('1 mil ha no total');
    expect(container.textContent).not.toContain('arredondamento da fonte');
  });

  it('a barra carrega a ÁREA no hover, para o leitor julgar a base de cada uma', () => {
    const { container } = renderCana();
    expect(container.querySelector('.bar-chart').getAttribute('data-hover-key')).toBe('areaHa');
  });

  it('rendimento AUSENTE não vira "0 kg/ha" na tela', () => {
    // A UF with no harvested area has no yield: the ratio is undefined, and the serializer
    // sends `null` since v1.60.2. `Math.round(null) === 0` turned that into "0
    // kg/ha" — an assertion about a state that does not even plant the crop.
    stubGlobals(makeData({
      series: [
        { y: 2023, yieldKgHa: null, areaHa: 0, prodT: 0 },
        { y: 2024, yieldKgHa: null, areaHa: 0, prodT: 0 },
      ],
      byUF: [
        { uf: 'CE', name: 'Ceará', areaHa: 50000, yieldKgHa: 2000 },
        { uf: 'RS', name: 'Rio Grande do Sul', areaHa: 0, yieldKgHa: null },
      ],
    }));
    const { container } = render(<ViewProductivity summary={{}} conventions={{}} database="ibge_pam" />);
    const valores = [...container.querySelectorAll('.kpi-value')].map((e) => e.textContent);
    expect(valores.some((v) => /^0 kg\/ha/.test(v)), `KPI afirmou zero: ${valores}`).toBe(false);
    // And on the map the RS cell arrives NULL, not zeroed — the quantile paints it neutral.
    const semCor = container.querySelector('.tile-map').getAttribute('data-sem-cor').split(',');
    expect(semCor).toContain('RS');
  });

  it('sem coluna de área o piso não morde — o ranking não pode esvaziar', () => {
    // default makeData() carries byUF WITHOUT areaHa (a banco that does not report area).
    stubGlobals(makeData());
    const { container } = render(<ViewProductivity summary={{}} conventions={{}} database="ibge_pam" />);
    expect(container.querySelector('.bar-chart').getAttribute('data-ufs')).toBe('MT,PR');
    expect(container.textContent).not.toContain('Fora da comparação por área');
  });
});

// ── A sub-UF recorte does not apply here — and the screen says so, in every state (v1.108.2) ──────
// This perspective's series exist only for the whole country (or whole UFs): it can apply a
// sub-UF recorte in no state of it. Until v1.108.2 it showed those numbers under the
// recorte's chip without a word — while the recorte loaded, after it failed, and once it had
// loaded alike.
describe('ViewProductivity — a sub-UF recorte does not apply, and the screen says so', () => {
  // The view reads its own producer; applyFilters is asked only whether a recorte is set.
  afterEach(() => { delete window.applyFilters; });

  it.each([
    ['on its way', { subUfLoading: true }],
    ['failed', { subUfLoadError: 'HTTP 503' }],
    ['resolved', { subUfLoaded: true }],
  ])('recorte %s → the note', (_estado, extra) => {
    stubGlobals(makeData());
    window.applyFilters = () => ({ subUfRequested: true, ...extra });
    const { container } = render(<ViewProductivity summary={{}} conventions={{}} database="ibge_pam" />);
    const nota = container.querySelector('.na-note').textContent;
    expect(nota).toContain('O recorte territorial abaixo da UF não se aplica a esta perspectiva: a área e o rendimento existem aqui só por UF inteira.');
    expect(nota).toContain('Os números abaixo não se limitam aos municípios escolhidos.');
  });

  it('beside the basket note, both are said', () => {
    stubGlobals(makeData({ notApplicable: { basket: 'A cesta de produtos não se aplica aqui.' } }));
    window.applyFilters = () => ({ subUfRequested: true });
    const { container } = render(<ViewProductivity summary={{}} conventions={{}} database="ibge_pam" />);
    const nota = container.querySelector('.na-note').textContent;
    expect(nota).toContain('A cesta de produtos não se aplica aqui.');
    expect(nota).toContain('O recorte territorial abaixo da UF não se aplica a esta perspectiva');
  });

  it('no recorte → no note', () => {
    stubGlobals(makeData());
    window.applyFilters = () => ({ subUfRequested: false });
    const { container } = render(<ViewProductivity summary={{}} conventions={{}} database="ibge_pam" />);
    expect(container.querySelector('.na-note')).toBeNull();
  });
});

// ── One year in the window, and the frame of a read (v1.108.25) ─────────────────────────────
// PAM, 2024–2024: the yield read "+0,0% · 2024 vs. 2024" and the rate "+0,0% · ganho de
// produtividade · 2024–2024", the year compared with itself. And for about a second while the
// read was on its way, the producer's stub of zeros read "0 kg/ha · 0 vs. 0", "0 ha · safra 0"
// and "ganho de produtividade · 0–0". The card stub here renders the delta and the subtitle
// too, so both halves of each card are read.
describe('ViewProductivity — one year in the window, and the frame of a read (v1.108.25)', () => {
  let lineCharts;
  const renderWith = (prodData) => {
    stubGlobals(prodData);
    window.fmtSigned = REAL_FMT_SIGNED;
    window.KpiCardSpark = ({ label, value, delta, sub }) => (
      <div className="kpi">
        <span className="kpi-label">{label}</span>
        <span className="kpi-value">{value}</span>
        <span className="kpi-delta">{delta}</span>
        <span className="kpi-sub">{sub}</span>
      </div>
    );
    lineCharts = [];
    window.LineChart = (props) => {
      lineCharts.push(props);
      return <div className="line-chart" />;
    };
    return render(<ViewProductivity summary={{}} conventions={{}} database="ibge_pam" />).container;
  };
  // [value, delta, subtitle] of the card whose label starts with `label`.
  const kpi = (c, label) => {
    const card = [...c.querySelectorAll('.kpi')]
      .find((k) => k.querySelector('.kpi-label').textContent.startsWith(label));
    return ['value', 'delta', 'sub'].map((p) => card.querySelector(`.kpi-${p}`).textContent);
  };
  // The producer's frame of a read (producers.js): no crop yet, no series, no rate.
  const frame = (extra) => makeData({
    crop: { code: '', name: '' }, crops: [], series: [], national: { yieldCagr: null }, byUF: [],
    ...extra,
  });
  const charts = (c) => ({
    linhas: c.querySelectorAll('.line-chart').length,
    mapa: c.querySelectorAll('.tile-map').length,
    barras: c.querySelectorAll('.bar-chart').length,
  });

  it('one year: no comparison and no growth rate, and each card says it is the only year', () => {
    const c = renderWith(makeData({
      series: [{ y: 2024, yieldKgHa: 3147, areaHa: 45_900_000, prodT: 144_500_000 }],
      // A payload cached before v1.108.25 still sends 0.0: one year has no rate anyway.
      national: { yieldCagr: 0 },
    }));
    expect(kpi(c, 'Rendimento')).toEqual(['3147 kg/ha', '', '2024 · único ano da série na janela']);
    expect(kpi(c, 'Área colhida')).toEqual(['45,9 mi ha', '', 'safra 2024']);
    expect(kpi(c, 'Crescimento médio do rendimento ao ano')).toEqual(['—', '', '2024 · único ano da série na janela']);
    expect(c.textContent).not.toContain('2024 vs. 2024');
    expect(c.textContent).not.toContain('+0');
  });

  it('while the read is on its way, no card shows a number, and each says it is loading', () => {
    const c = renderWith(frame({ loading: true, loadError: null }));
    for (const label of ['Rendimento', 'Área colhida', 'Produção', 'Crescimento médio do rendimento ao ano']) {
      expect(kpi(c, label)).toEqual(['…', '', 'carregando a série…']);
    }
    // The four chart cards say it too, instead of drawing empty frames.
    expect(charts(c)).toEqual({ linhas: 0, mapa: 0, barras: 0 });
    expect(c.textContent.match(/Carregando a série…/g)).toHaveLength(4);
    // What the stub of zeros printed.
    expect(c.textContent).not.toMatch(/0 kg\/ha|safra 0|0 vs\. 0|0–0/);
  });

  it('a read that failed says so in each card, never with a number', () => {
    const c = renderWith(frame({ loading: false, loadError: 'HTTP 503' }));
    expect(kpi(c, 'Rendimento')).toEqual(['—', '', 'não foi possível carregar a série']);
    expect(kpi(c, 'Crescimento médio do rendimento ao ano')).toEqual(['—', '', 'não foi possível carregar a série']);
    expect(c.textContent.match(/Não foi possível carregar a série\./g)).toHaveLength(4);
  });

  it('a window with no year of the crop: "—" and "sem dados na janela"', () => {
    const c = renderWith(makeData({ series: [], byUF: [], national: { yieldCagr: null } }));
    expect(kpi(c, 'Produção')).toEqual(['—', '', 'sem dados na janela']);
    expect(c.textContent.match(/Nenhum ano da janela tem dados desta lavoura\./g)).toHaveLength(4);
    expect(charts(c)).toEqual({ linhas: 0, mapa: 0, barras: 0 });
  });

  it('control: two years compare, and the rate is the payload’s', () => {
    const c = renderWith(makeData()); // 2019 → 2020, yield 3000 → 3300, CAGR 4.2
    expect(kpi(c, 'Rendimento')).toEqual(['3300 kg/ha', '+10,0%', '2020 vs. 2019']);
    expect(kpi(c, 'Crescimento médio do rendimento ao ano')).toEqual(['+4,2%', '', 'ganho de produtividade · 2019–2020']);
    expect(charts(c)).toEqual({ linhas: 2, mapa: 1, barras: 1 });
  });

  it('an absent area is no harvest of zero in the chart', () => {
    renderWith(makeData({
      series: [
        { y: 2019, yieldKgHa: 3000, areaHa: null, prodT: 6_000_000 },
        { y: 2020, yieldKgHa: 3300, areaHa: 2_100_000, prodT: 6_930_000 },
      ],
    }));
    const area = lineCharts.find((p) => p.label === 'ha');
    expect(area.data.map((d) => d.v)).toEqual([null, 2_100_000]);
  });

  // v1.108.26: the serializer keeps an absent area or production as null (it sent 0). The
  // formatters fell to their last tier on null — `null >= 1e3` is false, `Math.round(null)` is
  // 0 — and the card read "0 ha" and "0 t", a harvest nobody measured.
  it('an absent area and production read "—", never "0 ha" and "0 t"', () => {
    const c = renderWith(makeData({
      series: [
        { y: 2019, yieldKgHa: 3000, areaHa: 2_000_000, prodT: 6_000_000 },
        { y: 2020, yieldKgHa: null, areaHa: null, prodT: null },
      ],
    }));
    expect(kpi(c, 'Área colhida')[0]).toBe('—');
    expect(kpi(c, 'Produção')[0]).toBe('—');
    expect(c.textContent).not.toMatch(/(^|\D)0 (ha|t)\b/);
  });
});

// ── While a crop loads, the crop and the selector stay (v1.108.26) ───────────────────────────
// A click on a chip opens a new read. Its frame had no crop at all — `crop: {code:'', name:''}`,
// `crops: []` — so for the seconds of the read the selector lost every chip and the titles read
// " · produtividade nacional", " · área colhida" and "Onde  rende mais". The producer now
// remembers the banco's list (producers.test.js); here, what the screen makes of each frame.
describe('ViewProductivity — while a crop loads, the crop and the selector stay (v1.108.26)', () => {
  const titles = (c) => [...c.querySelectorAll('.sh-title')].map((e) => e.textContent);
  const frame = (extra) => makeData({
    series: [], national: { yieldCagr: null }, byUF: [], loading: true, loadError: null, ...extra,
  });

  it('a later read: every chip stays, the clicked crop is on, and the titles name it', () => {
    stubGlobals(frame({ crop: { code: 'C2', name: 'Milho' } }));
    const { container } = render(<ViewProductivity summary={{}} conventions={{}} database="ibge_pam" />);
    const chips = [...container.querySelectorAll('.pp-chip')];
    expect(chips.map((b) => b.textContent.trim())).toEqual(['Soja', 'Milho']);
    expect(chips.map((b) => b.className.includes('on'))).toEqual([false, true]);
    expect(titles(container)).toEqual([
      'Milho · produtividade nacional', 'Milho · área colhida', 'Onde Milho rende mais', 'UFs mais produtivas',
    ]);
  });

  it('the first read of the banco: the selector says it is loading, and no title has a hole', () => {
    stubGlobals(frame({ crop: { code: '', name: '' }, crops: [] }));
    const { container } = render(<ViewProductivity summary={{}} conventions={{}} database="ibge_pam" />);
    expect(container.querySelectorAll('.pp-chip')).toHaveLength(0);
    expect(container.querySelector('.pp-selector').textContent).toContain('carregando as lavouras…');
    expect(titles(container)).toEqual([
      'Produtividade nacional', 'Área colhida', 'Onde a lavoura rende mais', 'UFs mais produtivas',
    ]);
    // What the frame printed.
    expect(container.textContent).not.toMatch(/^ · | {2}|Onde\s+rende/);
  });

  it('the first read failed: the selector says so', () => {
    stubGlobals(frame({ crop: { code: '', name: '' }, crops: [], loading: false, loadError: 'HTTP 503' }));
    const { container } = render(<ViewProductivity summary={{}} conventions={{}} database="ibge_pam" />);
    expect(container.querySelector('.pp-selector').textContent).toContain('não foi possível carregar as lavouras');
  });

  it('control: a resolved read with its crops shows no caption in the selector', () => {
    stubGlobals(makeData());
    const { container } = render(<ViewProductivity summary={{}} conventions={{}} database="ibge_pam" />);
    expect(container.querySelector('.pp-selector .caption')).toBeNull();
    expect(titles(container)[0]).toBe('Soja · produtividade nacional');
  });
});

// v1.108.41: how much of the production stands behind the yield travels with each point
// (`yieldShare`), and below window.PRICED_SHARE_MIN the screen names the year or the UF, as
// the price coverage does. Measured on prod 2026-12-04: 1,0 in every point of the 14 crops,
// so the note never shows today. These tests are the rule by construction.
describe('ViewProductivity — rendimento apoiado em parte da produção (v1.108.41)', () => {
  const renderWith = (prodData) => {
    stubGlobals(prodData);
    window.KpiCardSpark = ({ label, value, sub }) => (
      <div className="kpi">
        <span className="kpi-label">{label}</span>
        <span className="kpi-value">{value}</span>
        <span className="kpi-sub">{sub}</span>
      </div>
    );
    return render(<ViewProductivity summary={{}} conventions={{}} database="ibge_pam" />).container;
  };
  const subRendimento = (c) => [...c.querySelectorAll('.kpi')]
    .find((k) => k.querySelector('.kpi-label').textContent.startsWith('Rendimento'))
    .querySelector('.kpi-sub').textContent;
  const notas = (c) => [...c.querySelectorAll('.caption')]
    .map((e) => e.textContent)
    .filter((t) => t.startsWith('Rendimento apoiado em parte da produção'));
  const pct = (x) => window.fmtPctSig(x);
  const dados = (serieShares, ufShares) => makeData({
    series: [
      { y: 2019, yieldKgHa: 3000, areaHa: 2_000_000, prodT: 6_000_000, yieldShare: serieShares[0] },
      { y: 2020, yieldKgHa: 3300, areaHa: 2_100_000, prodT: 6_930_000, yieldShare: serieShares[1] },
    ],
    byUF: [
      { uf: 'MT', name: 'Mato Grosso', yieldKgHa: 3500.6, areaHa: 1_000_000, yieldShare: ufShares[0] },
      { uf: 'PR', name: 'Paraná', yieldKgHa: 3400.2, areaHa: 1_000_000, yieldShare: ufShares[1] },
      // Below the area floor: no yield on screen, so nothing to name for its share.
      { uf: 'DF', name: 'Distrito Federal', yieldKgHa: 9000, areaHa: 50, yieldShare: 0.1 },
    ],
  });

  it('names the years and the UFs whose yield stands on less than 90% of the production', () => {
    const c = renderWith(dados([0.85, 0.6], [0.5, 1]));
    expect(notas(c)).toEqual([
      `Rendimento apoiado em parte da produção: ${['2019 (' + pct(0.85) + ')', '2020 (' + pct(0.6) + ')'].join(', ')}. ` +
        'Nesses anos, parte da produção está em registros sem área colhida. O rendimento só pode ' +
        'ser calculado onde produção e área existem juntas, e a porcentagem é quanto da produção ' +
        'do ano sustenta o rendimento exibido. A produção e a área somam o ano inteiro.',
      // The map and the ranking, each with its note; DF stays out of both.
      expect.stringContaining(`produção: Mato Grosso (${pct(0.5)}). Nessas UFs, parte da produção`),
      expect.stringContaining(`produção: Mato Grosso (${pct(0.5)}). Nessas UFs, parte da produção`),
    ]);
    // And the KPI, which is the latest year, says what it stands on.
    expect(subRendimento(c)).toBe(`2020 vs. 2019 · apoiado em ${pct(0.6)} da produção`);
  });

  it('at 90% or above, or with no share at all, nothing is named', () => {
    const c = renderWith(dados([0.9, undefined], [null, 1]));
    expect(notas(c)).toEqual([]);
    expect(subRendimento(c)).toBe('2020 vs. 2019');
    expect(c.textContent).not.toContain('apoiado em');
  });

  it('a year with no yield is not named for its share: there is no yield to qualify', () => {
    const d = dados([0.5, 1], [1, 1]);
    d.series[0].yieldKgHa = null;
    const c = renderWith(d);
    expect(notas(c)).toEqual([]);
  });
});
