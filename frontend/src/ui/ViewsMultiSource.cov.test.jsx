// ViewsMultiSource.cov.test.jsx — render coverage for the four analytical multi-source
// perspectives: export coefficient, Brazil-in-the-world market share, farm-gate vs FOB
// price spread, and the trade mirror (MDIC × Comtrade × partners). Each is self-contained
// (own CrossProductPicker) and reads a cross-analytics producer from producers.js
// (window.exportCoefficient / marketShare / priceSpread / tradeMirror). Following the
// ViewProductCompare/ViewRebanho .cov pattern we stub every window.* dependency to drive
// the main branches — including the family-gated mass-only pickers and the seam's
// `incompatible:true` honest-note branch for export-coef / price-spread.
//
// IMPORTANT: ViewsMultiSource binds `msNum = window.numBR` / `msPct = window.pctBR` at
// MODULE-LOAD time, so those globals (and React) must be set BEFORE the dynamic import. We do
// that in a one-time module-load step.

import * as React from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
// The REAL seriesUtils and note: `materialityFloor` + `PRODUCAO_FLOOR` decide who enters
// the ranking, and the note is the "nada some em silêncio" half of the rule. Stubbing them would examine
// the stub — and a stubbed note would let invisible filtering pass green.
import './seriesUtils.js';
// The REAL notes (window.NominalSeriesNote) the price-spread and mirror charts render.
import './MonetaryNotes.jsx';
import './MaterialityFloorNote.jsx';
// The REAL filter registry, whose table names (window.TABELA_OPTIONS) are the registry's
// (window.SIDRA_TABLES, which ViewsMultiSource.jsx imports itself): the export coefficient
// names its halves with them, and a stub would let a renamed half pass green.
import './filtersSchema.js';
// The REAL selection module (window.crossAnalysis): the read the views and the detailed
// reference share (v1.108.64).
import './crossAnalysis.js';

// pt-BR-ish stubs for the import-time-captured formatters.
const numBR = (v, d = 0) => (v == null ? '—' : Number(v).toFixed(d));
const pctBR = (v) => (v == null ? '—' : Number(v).toFixed(1) + '%');
// The export coefficient below 100% is not written through them (v1.108.53): it goes through the
// REAL window.fmtPctPart, which writes through the real window.fmtPct that vitest.setup.js loads,
// so it reads with a comma ("0,02%") beside these stubs' dots.

// Capture-friendly widget stubs shared by all four views.
function stubWidgets() {
  window.LoadErrorNote = ({ error }) => (error ? <div className="load-err">{error}</div> : null);
  window.SectionHeader = ({ overline, title, action }) => (
    <div className="sh">
      <span className="sh-ov">{overline}</span>
      <span className="sh-title">{title}</span>
      <span className="sh-action">{action}</span>
    </div>
  );
  window.KpiCardSpark = ({ label, value, sub }) => (
    <div className="kpi" data-label={label}>
      <span className="kpi-label">{label}</span>
      <span className="kpi-value">{value}</span>
      <span className="kpi-sub">{sub}</span>
    </div>
  );
  window.BrazilTileMap = () => <div className="tilemap" />;
  window.LineChart = () => <div className="line" />;
  window.MultiLineChart = () => <div className="mlc" />;
  window.BarChart = () => <div className="bar" />;
  // Exposes the stacked series: it is the new production-composition card.
  window.StackedBars = (props) => (
    <div className="stacked"
         data-series={(props.series || []).map((f) => f.id).join(',')}
         data-labels={(props.series || []).map((f) => f.label).join('|')}
         data-colors={(props.series || []).map((f) => f.color).join(',')}
         data-ufs={(props.rows || []).map((r) => r.uf).join(',')}
         // Each bar's figures, one per series in order: what the bands draw.
         data-valores={(props.rows || [])
           .map((r) => (props.series || []).map((f) => r[f.id]).join(':')).join(',')} />
  );
  window.UfScopePicker = ({ value, onChange }) => (
    <select className="uf-picker" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Brasil</option>
      {['AC', 'AL', 'DF', 'GO', 'MG', 'PA', 'PB', 'RJ'].map((uf) => <option key={uf} value={uf}>{uf}</option>)}
    </select>
  );
  window.fmtSigned = (x, d, suf = '') => (x >= 0 ? '+' : '') + (x || 0).toFixed(d ?? 0) + suf;
}

// The crosswalk commodity catalog the pickers offer. Açaí is mass; Madeira is volume —
// so the family-gated (mass-only) pickers drop Madeira and the "Todos os agrupamentos" option.
const CATALOG = [
  { code: 'acai', name: 'Açaí', family: 'mass' },
  { code: 'madeira', name: 'Madeira em tora', family: 'volume' },
];

let ViewExportCoef, ViewMarketShare, ViewPriceSpread, ViewMirror, CrossProductPicker;

beforeAll(async () => {
  // Import-time bindings must exist first.
  globalThis.React = React;
  window.React = React;
  window.numBR = numBR;
  window.pctBR = pctBR;
  window.agrupamentoCatalog = () => CATALOG;
  await import('./ViewsMultiSource.jsx');
  ({ ViewExportCoef, ViewMarketShare, ViewPriceSpread, ViewMirror, CrossProductPicker } = window);
});

beforeEach(() => {
  // Re-establish the catalog + widgets per test (cheap; some tests override producers).
  window.agrupamentoCatalog = () => CATALOG;
  stubWidgets();
});

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

// ── CrossProductPicker ────────────────────────────────────────────────────────
describe('CrossProductPicker', () => {
  it('offers "Todos os agrupamentos" + every commodity when no family gate', () => {
    const onChange = vi.fn();
    const { container } = render(<CrossProductPicker value={null} onChange={onChange} />);
    const chips = [...container.querySelectorAll('.pp-chip')].map((c) => c.textContent);
    expect(chips).toContain('Todos os agrupamentos');
    expect(chips).toContain('Açaí');
    expect(chips).toContain('Madeira em tora');
    // The basket chip is "on" when value is null.
    expect(container.querySelector('.pp-chip.on').textContent).toBe('Todos os agrupamentos');
  });

  it('a mass-only gate drops the volume commodity AND the mixed basket', () => {
    const { container } = render(<CrossProductPicker value="acai" onChange={vi.fn()} families={['mass']} />);
    const chips = [...container.querySelectorAll('.pp-chip')].map((c) => c.textContent);
    expect(chips).toContain('Açaí');
    expect(chips).not.toContain('Madeira em tora'); // volume → gated out
    expect(chips).not.toContain('Todos os agrupamentos');  // mixed → incompatible
  });

  it('clicking a commodity chip emits its code; the basket chip emits null', () => {
    const onChange = vi.fn();
    const { container } = render(<CrossProductPicker value={null} onChange={onChange} />);
    const acai = [...container.querySelectorAll('.pp-chip')].find((c) => c.textContent === 'Açaí');
    fireEvent.click(acai);
    expect(onChange).toHaveBeenCalledWith('acai');
    const basket = [...container.querySelectorAll('.pp-chip')].find((c) => c.textContent === 'Todos os agrupamentos');
    fireEvent.click(basket);
    expect(onChange).toHaveBeenCalledWith(null);
  });
});

// ── ViewExportCoef ──────────────────────────────────────────────────────────
describe('ViewExportCoef', () => {
  function goodData() {
    return {
      incompatible: false,
      // The REAL format since v1.58.0: production comes split into extração (PEVS) +
      // lavoura (PAM), and `production` is the sum — it is what the stacked bar draws.
      national: {
        coefPct: 12.5, production: 1234, productionExtractive: 900, productionCrop: 334,
      },
      byUf: [
        { uf: 'PA', name: 'Pará', production: 800, productionExtractive: 700,
          productionCrop: 100, exportV: 100, coefPct: 12.5 },
        { uf: 'AM', name: 'Amazonas', production: 400, productionExtractive: 200,
          productionCrop: 200, exportV: 20, coefPct: 5 },
      ],
      timeseries: [{ y: 2010, v: 8 }, { y: 2020, v: 12 }],
      // Since v1.108.41 the cumulative window comes from the server, and so do the refused years
      // and the tables of each half (açaí's: the native extraction and the crop).
      window: { y0: 2010, y1: 2020 },
      incompleteYears: [],
      sideTables: { pevs: ['289'], pam: ['5457'] },
    };
  }

  it('renders KPIs, tile map, timeseries chart and the UF ranking table', () => {
    window.exportCoefficient = () => goodData();
    const { container } = render(<ViewExportCoef />);
    expect(container.querySelector('.tilemap')).toBeTruthy();
    expect(container.querySelector('.line')).toBeTruthy();
    // Ranking table: one row per producing UF (2).
    expect(container.querySelectorAll('.pc-table tbody tr').length).toBe(2);
    // National coefficient KPI present.
    expect(container.textContent).toContain('Coeficiente nacional');
    // Coverage window derived from the real series (2010–2020).
    expect(container.textContent).toContain('2010–2020');
    // Family-gated picker → only the mass commodity chip.
    const chips = [...container.querySelectorAll('.pp-chip')].map((c) => c.textContent);
    expect(chips).toContain('Açaí');
    expect(chips).not.toContain('Madeira em tora');
  });

  it('o KPI de produção mostra as DUAS metades do denominador', () => {
    window.exportCoefficient = () => goodData();
    const { container } = render(<ViewExportCoef />);
    const card = [...container.querySelectorAll('.kpi')]
      .find((e) => e.dataset.label === 'Produção considerada');
    expect(card, 'card de produção não encontrado').toBeTruthy();
    // The total remains the value; the COMPOSITION goes in the sub. The ratio stays ONE only —
    // "todas as exportações ÷ só a extração" would be the very defect under another label.
    expect(card.querySelector('.kpi-value').textContent).toContain('1234');
    expect(card.querySelector('.kpi-sub').textContent).toContain('extração');
    expect(card.querySelector('.kpi-sub').textContent).toContain('lavoura');
  });

  it('a barra empilhada mostra extração e lavoura na mesma UF', () => {
    window.exportCoefficient = () => goodData();
    const { container } = render(<ViewExportCoef />);
    const emp = container.querySelector('.stacked');
    expect(emp, 'card de composição não renderizou').toBeTruthy();
    expect(emp.getAttribute('data-series')).toBe('productionExtractive,productionCrop');
    // Sorted by total production (PA 800 > AM 400), not by arrival order.
    expect(emp.getAttribute('data-ufs')).toBe('PA,AM');
  });

  it('só extração: o sub do KPI não inventa uma metade de lavoura que não existe', () => {
    // Castanha-do-pará has `pam: []` in the catalog — production is entirely extractive and the
    // card must say so, not "lavoura 0,0". Since v1.108.41 the server says so in
    // `sideTables`, instead of the screen guessing it from a zero.
    window.exportCoefficient = () => ({
      ...goodData(),
      national: { coefPct: 5, production: 1000, productionExtractive: 1000, productionCrop: 0 },
      sideTables: { pevs: ['289'], pam: [] },
    });
    const { container } = render(<ViewExportCoef />);
    const sub = [...container.querySelectorAll('.kpi')]
      .find((e) => e.dataset.label === 'Produção considerada')
      .querySelector('.kpi-sub').textContent;
    expect(sub).toBe('2 UFs · só extração');
  });

  it('o piso tira do topo a UF que produz quase nada, e a tela diz quem saiu', () => {
    // EXTERNAL ANCHOR, measured in production 2026-09-07: Minas produces 5 t of castanha-do-pará
    // and showed up as "UF mais exportadora" at 786,0%; Pará, with 208 mil t and 52,0%,
    // ranked below it. Every coefficient above 100% came from a UF with under 10 t.
    window.exportCoefficient = () => ({
      ...goodData(),
      byUf: [
        { uf: 'MG', name: 'Minas Gerais', production: 0.005, productionExtractive: 0.005,
          productionCrop: 0, exportV: 0.039, coefPct: 786.0 },
        { uf: 'PA', name: 'Pará', production: 208.233, productionExtractive: 208.233,
          productionCrop: 0, exportV: 108.3, coefPct: 52.0 },
        { uf: 'AC', name: 'Acre', production: 257.143, productionExtractive: 257.143,
          productionCrop: 0, exportV: 127.5, coefPct: 49.6 },
      ],
    });
    const { container } = render(<ViewExportCoef />);
    const topo = [...container.querySelectorAll('.kpi')]
      .find((e) => e.dataset.label === 'UF mais exportadora');
    expect(topo.querySelector('.kpi-value').textContent).toBe('PA');
    // And nothing disappears silently: the note names Minas with its production.
    expect(container.textContent).toContain('Fora do ranking por produção');
    expect(container.textContent).toContain('MG');
    // The ranking too: 2 rows, not 3.
    expect(container.querySelectorAll('.pc-table tbody tr').length).toBe(2);
  });

  it('a single-producing-UF dataset shows the "concentrated" fallback KPI', () => {
    window.exportCoefficient = () => ({
      ...goodData(),
      byUf: [{ uf: 'PA', name: 'Pará', production: 800, productionExtractive: 700,
               productionCrop: 100, exportV: 100, coefPct: 12.5 }],
    });
    const { container } = render(<ViewExportCoef />);
    expect(container.textContent).toContain('produção concentrada em 1 UF');
  });

  it('sem NCM, a recusa diz que falta o NUMERADOR — não repete a nota de família', () => {
    // Since v1.58.0 the family gate reads BOTH production surveys, so
    // PAM-only agrupamentos reach this view. Two of them (café, cana-de-açúcar; abacaxi
    // was a third until v1.100.0, when it gained an NCM) have no NCM in the cross-source view: with no
    // customs side there is no coefficient, and "—" in
    // every KPI would leave the researcher unable to tell whether data is missing or something broke.
    window.exportCoefficient = () => ({
      incompatible: true, incompatibleReason: 'sem-ncm',
      byUf: [], national: {}, timeseries: [],
    });
    const { container } = render(<ViewExportCoef />);
    expect(container.textContent).toContain('correspondência na NCM');
    expect(container.textContent).not.toContain('mistura famílias de unidade');
    expect(container.querySelector('.line')).toBeNull(); // no blank charts
  });

  it('an incompatible (volume/mixed) selection renders the honest note instead of charts', () => {
    // The view computes `data.byUf.filter(...)` before the incompatible check, so the
    // refusal payload still carries the (empty) arrays the contract guarantees.
    window.exportCoefficient = () => ({ incompatible: true, byUf: [], national: {}, timeseries: [] });
    const { container } = render(<ViewExportCoef />);
    expect(container.textContent).toContain('Indicador indisponível para esta seleção');
    expect(container.querySelector('.tilemap')).toBeFalsy(); // no charts in the refusal state
    // An agrupamento is not the researcher's basket: until 2026-12-12 the refusal called a
    // mixed one "cesta mista".
    expect(container.textContent).toContain('A seleção atual inclui agrupamento de volume (m³) ou que '
      + 'mistura famílias de unidade, para o qual a razão não é interpretável.');
    expect(container.textContent).not.toMatch(/\bcesta\b/i);
  });

  it('changing the commodity re-queries (picker onChange)', () => {
    const calls = [];
    window.exportCoefficient = (code) => { calls.push(code); return goodData(); };
    const { container } = render(<ViewExportCoef />);
    // Default lands on the first mass commodity (acai). Clicking it again is a no-op-ish
    // re-select; just assert the producer was called and the view didn't crash.
    expect(calls.length).toBeGreaterThanOrEqual(1);
    const acai = [...container.querySelectorAll('.pp-chip')].find((c) => c.textContent === 'Açaí');
    fireEvent.click(acai);
    expect(container.querySelector('.tilemap')).toBeTruthy();
  });

  // v1.108.41: a production code with no quantity in a year leaves the denominator
  // incomplete. The server refuses the year and ends the cumulative window before it; the
  // screen names both.
  describe('anos fora do coeficiente', () => {
    const kpiSub = (container, label) => [...container.querySelectorAll('.kpi')]
      .find((e) => e.dataset.label === label).querySelector('.kpi-sub').textContent;
    const nota = (container) => container.querySelector('.coef-anos-fora');

    it('names each refused year with the survey it lacks, and the window the KPI sums', () => {
      // Açaí entered the PAM in 2015; with exports before that, the years up to 2014 would be
      // all of the exports over the extraction alone. And 2026, if the PEVS came out first.
      window.exportCoefficient = () => ({
        ...goodData(),
        timeseries: [2012, 2013, 2014].map((y) => ({ y, v: null }))
          .concat([{ y: 2015, v: 8 }, { y: 2025, v: 12 }, { y: 2026, v: null }]),
        window: { y0: 2015, y1: 2025 },
        // What is missing comes as the table ID (v1.108.41): the screen writes the name.
        incompleteYears: [
          { y: 2012, missing: ['5457'] }, { y: 2013, missing: ['5457'] },
          { y: 2014, missing: ['5457'] }, { y: 2026, missing: ['289'] },
        ],
      });
      const { container } = render(<ViewExportCoef />);
      expect(nota(container).textContent).toMatch(
        /^Anos fora do coeficiente: 2012–2014, sem a quantidade da lavoura plantada; 2026, sem a quantidade da extração vegetal \(nativa\)\. /);
      expect(nota(container).textContent).toContain('Esses anos ficam como lacuna no gráfico e fora do acumulado (2015–2025).');
      // The cumulative figures are the server's window; the chart, the whole series. Before,
      // both said 2012–2026, and the KPI summed years the PAM never measured.
      expect(kpiSub(container, 'Coeficiente nacional')).toContain('acumulado 2015–2025');
      expect(container.textContent).toContain('2012–2026 · IBGE × MDIC');
      expect(container.textContent).toContain('mil t · acumulado 2015–2025');
    });

    it('one refused year, no complete one: says so in the singular and that there is no total', () => {
      window.exportCoefficient = () => ({
        ...goodData(),
        byUf: [], national: {},
        timeseries: [{ y: 2026, v: null }],
        window: null,
        incompleteYears: [{ y: 2026, missing: ['pam'] }],
      });
      const { container } = render(<ViewExportCoef />);
      expect(nota(container).textContent).toMatch(/^Ano fora do coeficiente: 2026, sem a quantidade da lavoura plantada\. /);
      expect(nota(container).textContent).toContain('Esse ano fica como lacuna no gráfico, e sem ano completo não há acumulado.');
      expect(kpiSub(container, 'Coeficiente nacional')).toContain('acumulado —');
    });

    it('no refused year, no note: an agrupamento without a side in a survey lacks nothing', () => {
      window.exportCoefficient = () => goodData();
      const { container } = render(<ViewExportCoef />);
      expect(nota(container)).toBeNull();
      expect(container.textContent).not.toMatch(/fora do coeficiente/i);
    });

    it('the silviculture half by its own name, and broken runs of years as ranges', () => {
      // Carvão vegetal has both codes in the PEVS, one in each table: what is missing is the
      // silvicultura (291), not "the PEVS". Broken runs of years become ranges, not a wall.
      window.exportCoefficient = () => ({
        ...goodData(),
        timeseries: [1997, 1998, 1999, 2003, 2010].map((y) => ({ y, v: null })),
        window: { y0: 2011, y1: 2020 },
        incompleteYears: [1997, 1998, 1999, 2003, 2010].map((y) => ({ y, missing: ['291'] })),
        sideTables: { pevs: ['289', '291'], pam: [] },
      });
      const { container } = render(<ViewExportCoef />);
      expect(nota(container).textContent).toMatch(
        /^Anos fora do coeficiente: 1997–1999, 2003 e 2010, sem a quantidade da silvicultura \(plantada\)\. /);
    });
  });

  // v1.108.41: in a year of the cumulative window, IBGE did not publish the quantity of a
  // code of the agrupamento for the UF ('...' in SIDRA). The server refuses its production
  // and coefficient; the map paints it neutral, the ranking and the composition leave it
  // out, and the note names it: one list per table, the years as ranges, the rule once.
  // Decided 2026-12-05: a UF that exported NOTHING keeps an exact 0% (zero over any production
  // is zero), only its production refused. The map writes 0 on its tile, and the note lists it
  // apart, with a rule of its own.
  describe('UFs fora do coeficiente', () => {
    const anos = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
    const recusada = (uf, name, missing, exportV = 0) => ({
      uf, name, production: null, productionExtractive: null, productionCrop: null,
      exportV, coefPct: null, missing,
    });
    // What the server sends since the decision for a UF that exported nothing.
    const zerada = (uf, name, missing) => ({
      uf, name, production: null, productionExtractive: null, productionCrop: null,
      exportV: 0, coefPct: 0, missing,
    });
    const produtora = (uf, name, production, exportV) => ({
      uf, name, production, productionExtractive: production, productionCrop: 0,
      exportV, coefPct: (100 * exportV) / production, missing: [],
    });
    // Carvão vegetal as measured on prod 2026-12-05, abridged: of the 13 UFs with an incomplete
    // production, 11 lack the silvicultura and 2 the native extraction; 12 exported nothing in
    // 1997–2025 and are at 0% (AC, PE here), and RJ, which exported 0,28 t, is refused. ND
    // (undeclared origin) is no UF.
    function carvao(extra = []) {
      return {
        ...goodData(),
        national: {
          coefPct: 0.01, production: 165307, productionExtractive: 165307, productionCrop: 0,
          ufs: 27,
        },
        window: { y0: 1997, y1: 2025 },
        sideTables: { pevs: ['289', '291'], pam: [] },
        byUf: [
          produtora('MG', 'Minas Gerais', 100000, 16),
          produtora('PA', 'Pará', 20000, 1),
          zerada('AC', 'Acre', [{ tabela: '291', years: anos(1997, 2025) }]),
          zerada('PE', 'Pernambuco', [{ tabela: '291', years: [2007, 2008, 2009, 2012, 2013, 2014] }]),
          recusada('RJ', 'Rio de Janeiro', [{ tabela: '289', years: [2013, 2014, 2015] }], 0.00028),
          { uf: 'ND', name: 'ND', production: null, productionExtractive: null,
            productionCrop: null, exportV: 2, coefPct: null, missing: [] },
          ...extra,
        ],
      };
    }
    const linhasDaNota = (container) => [...container.querySelectorAll('.caption')]
      .map((e) => e.textContent)
      .filter((t) => t.startsWith('Fora do coeficiente por UF'));
    const linhasDoZero = (container) => [...container.querySelectorAll('.caption')]
      .map((e) => e.textContent)
      .filter((t) => t.startsWith('Coeficiente 0% por UF'));

    it('names each UF under the table it lacks, the refused apart from those at 0%, each rule once', () => {
      window.exportCoefficient = () => carvao();
      const { container } = render(<ViewExportCoef />);
      const [extracao, ...outras] = linhasDaNota(container);
      expect(outras).toEqual([]);
      // RJ exported 0,28 t: its coefficient over an incomplete production would come out larger
      // than it is, so it is refused, under the rule that says so.
      expect(extracao).toBe(
        'Fora do coeficiente por UF, sem a quantidade da extração vegetal (nativa): ' +
        'Rio de Janeiro (2013–2015). Nesses anos o IBGE não publicou essa quantidade para a ' +
        'UF (sem dado, não zero), e somar só o resto encolheria a produção dela: o coeficiente ' +
        'sairia maior do que o real. Essas UFs ficam no mapa em cinza e fora do ranking e da ' +
        'composição.');
      // AC and PE exported nothing: 0% is exact, and that rule would not be true of them.
      const [silvicultura, ...mais] = linhasDoZero(container);
      expect(mais).toEqual([]);
      expect(silvicultura).toBe(
        'Coeficiente 0% por UF, sem a quantidade da silvicultura (plantada): ' +
        'Acre (1997–2025), Pernambuco (2007–2009 e 2012–2014). Essas UFs não exportaram nada ' +
        'em 1997–2025, e zero dividido por qualquer produção é zero: o coeficiente delas é 0%, ' +
        'e o mapa mostra 0. O que fica de fora é a produção: nesses anos o IBGE não publicou ' +
        'essa quantidade para a UF (sem dado, não zero), e a soma do resto não seria a produção ' +
        'dela. Por isso essas UFs ficam fora do ranking e da composição. A produção do país ' +
        'soma o que o IBGE publicou em cada ano.');
      expect(silvicultura).not.toContain('sairia maior');
      // ND is no UF the survey measures: it lacks nothing, and it is not named.
      expect(container.textContent).not.toContain('ND (');
    });

    it('UFs with an incomplete production leave the ranking and the composition; the map writes 0 where nothing was exported', () => {
      let mapa = null;
      window.BrazilTileMap = ({ data }) => { mapa = data; return <div className="tilemap" />; };
      window.exportCoefficient = () => carvao();
      const { container } = render(<ViewExportCoef />);
      const linhas = [...container.querySelectorAll('.pc-table tbody tr')].map((tr) => tr.textContent);
      expect(linhas).toHaveLength(2);
      expect(linhas.join(' ')).not.toMatch(/Acre|Pernambuco|Rio de Janeiro/);
      expect(container.querySelector('.stacked').getAttribute('data-ufs')).toBe('MG,PA');
      const cor = Object.fromEntries(mapa.map((u) => [u.uf, u.coefPct]));
      // 0 is a measurement (the tile writes "0"); null has no figure (the tile writes "—").
      expect(cor).toMatchObject({ AC: 0, PE: 0, RJ: null, ND: null });
      expect(cor.MG).toBeCloseTo(0.016);
    });

    it('which list a UF joins is the server\'s coefficient, not its exports', () => {
      // exportV 0 with coefPct null: the server kept the refusal (an unknown weight, or nothing
      // published for the UF), and the screen does not overrule it with a 0 of its own.
      window.exportCoefficient = () => ({
        ...carvao(),
        byUf: [
          produtora('MG', 'Minas Gerais', 100000, 16),
          recusada('DF', 'Distrito Federal', [{ tabela: '289', years: [2000] }]),
        ],
      });
      let mapa = null;
      window.BrazilTileMap = ({ data }) => { mapa = data; return <div className="tilemap" />; };
      const { container } = render(<ViewExportCoef />);
      expect(linhasDaNota(container)).toHaveLength(1);
      expect(linhasDaNota(container)[0]).toContain('Distrito Federal (2000)');
      expect(linhasDoZero(container)).toEqual([]);
      expect(mapa.find((u) => u.uf === 'DF').coefPct).toBeNull();
    });

    it('the KPI counts the UFs the national production sums, the refused ones included', () => {
      window.exportCoefficient = () => carvao();
      const { container } = render(<ViewExportCoef />);
      const sub = [...container.querySelectorAll('.kpi')]
        .find((e) => e.dataset.label === 'Produção considerada').querySelector('.kpi-sub').textContent;
      // 27 UFs sum to the country's production; only 2 have a coefficient here. Counting
      // the rows with production would say "2 UFs" beside a figure that sums 27. And the half
      // is both PEVS tables: "só extração nativa" left the planted half out.
      expect(sub).toBe('27 UFs · só extração e silvicultura');
    });

    it('without the count (an app published before it), the rows with production, as before', () => {
      window.exportCoefficient = () => {
        const d = carvao();
        delete d.national.ufs;
        return d;
      };
      const { container } = render(<ViewExportCoef />);
      const sub = [...container.querySelectorAll('.kpi')]
        .find((e) => e.dataset.label === 'Produção considerada').querySelector('.kpi-sub').textContent;
      expect(sub).toBe('2 UFs · só extração e silvicultura');
    });

    it('past ten UFs, the list folds into a count and a "Ver quais"', () => {
      const mais = ['AL', 'AM', 'PB', 'PI', 'RN', 'RO', 'RR', 'SE', 'TO', 'SP'].map((uf) =>
        zerada(uf, `UF ${uf}`, [{ tabela: '291', years: [2004] }]));
      window.exportCoefficient = () => carvao(mais);
      const { container } = render(<ViewExportCoef />);
      const silvicultura = linhasDoZero(container)
        .find((t) => t.includes('silvicultura'));
      expect(silvicultura).toMatch(
        /^Coeficiente 0% por UF, sem a quantidade da silvicultura \(plantada\): 12 UFs\. /);
      const detalhes = [...container.querySelectorAll('details')]
        .find((d) => d.textContent.includes('Pernambuco'));
      expect(detalhes.querySelector('summary').textContent).toBe('Ver quais');
      expect(detalhes.textContent).toContain('UF TO (2004)');
    });

    it('the floor weighs each UF against the whole recorte, not the rows that kept a coefficient', () => {
      // Without the base, the sum of the rows (10.000 mil t) would put MG at 0,05% and keep it
      // in the ranking; against the scope's production (100.000), MG has 0,005% and falls
      // below the 0,01% floor.
      window.exportCoefficient = () => ({
        ...carvao(),
        national: { coefPct: 1, production: 100000, productionExtractive: 100000, productionCrop: 0, ufs: 3 },
        byUf: [
          produtora('PA', 'Pará', 9995, 100),
          produtora('MG', 'Minas Gerais', 5, 1),
          recusada('RJ', 'Rio de Janeiro', [{ tabela: '289', years: [2013] }]),
        ],
      });
      const { container } = render(<ViewExportCoef />);
      expect(container.querySelectorAll('.pc-table tbody tr')).toHaveLength(1);
      expect(container.textContent).toContain('Fora do ranking por produção');
      expect(container.textContent).toContain('MG');
      // MG exported (20%): below the floor it has no number on the map, and the note keeps
      // the sentence it always had.
      expect(container.textContent).toContain('Seguem no mapa em cinza, sem cor de intensidade.');
      expect(container.textContent).not.toContain('aparecem com 0');
    });

    it('below the floor, a UF that exported nothing keeps its 0 on the map, and the floor note says so', () => {
      // Castanha-do-pará in TO, measured on prod 2026-12-05: 0,002 mil t, 0,00021% of the
      // country's production, and nothing exported, so 0% whatever the base. MG exports 5 t
      // over 5 t (100%): a non-zero ratio over a small base, the one the floor exists for.
      let mapa = null;
      window.BrazilTileMap = ({ data }) => { mapa = data; return <div className="tilemap" />; };
      window.exportCoefficient = () => ({
        ...carvao(),
        national: { coefPct: 1, production: 100000, productionExtractive: 100000, productionCrop: 0, ufs: 3 },
        byUf: [
          produtora('PA', 'Pará', 99995, 1000),
          produtora('TO', 'Tocantins', 0.002, 0),
          produtora('MG', 'Minas Gerais', 5, 5),
        ],
      });
      const { container } = render(<ViewExportCoef />);
      const cor = Object.fromEntries(mapa.map((u) => [u.uf, u.coefPct]));
      expect(cor.TO).toBe(0);
      expect(cor.MG).toBeNull();
      expect(cor.PA).toBeCloseTo(1.0, 2);
      // Both stay out of the ranking: the floor still keeps 2 t from naming the "UF mais interna".
      const linhas = [...container.querySelectorAll('.pc-table tbody tr')].map((tr) => tr.textContent);
      expect(linhas).toHaveLength(1);
      expect(linhas[0]).toContain('Pará');
      const nota = [...container.querySelectorAll('.caption')]
        .map((e) => e.textContent).find((t) => t.startsWith('Fora do ranking por produção'));
      // The floor note names rows by their UF code (MaterialityFloorNote's labelKey), the
      // larger production first.
      expect(nota).toMatch(/^Fora do ranking por produção: MG \([^)]*\), TO \([^)]*\)\. /);
      expect(nota).toMatch(/Seguem no mapa em cinza, sem cor de intensidade\. As que não exportaram nada aparecem com 0, porque zero dividido por qualquer produção é zero; as outras, sem número\.$/);
    });
  });

  // v1.108.41: every text that names a half of the production derives from the tables the
  // server says each survey of the agrupamento has a code in (`sideTables`), with the names of
  // the "origem" filter. Until then the screen named the PEVS half "extração nativa" for every
  // agrupamento, drew a PEVS half for soja and printed "extração 0,0" in its KPI, and said the
  // coefficient summed "the two surveys" where there is one.
  describe('as metades da produção, pelas tabelas de cada lado', () => {
    const composicao = (container) => [...container.querySelectorAll('.sh')]
      .find((e) => e.querySelector('.sh-ov').textContent === 'Composição da produção · por UF');
    const kpiSub = (container) => container
      .querySelector('[data-label="Produção considerada"] .kpi-sub').textContent;
    const legenda = (container) => container.querySelector('.coef-composicao-legenda').textContent;
    const mapa = (container) => [...container.querySelectorAll('.caption')]
      .map((e) => e.textContent).find((t) => t.startsWith('O coeficiente compara'));
    const DUAS_PESQUISAS = 'O IBGE mede cada metade numa pesquisa: a extração vegetal (nativa) na ' +
      'PEVS e a lavoura plantada na PAM. As pesquisas são disjuntas, então somam sem duplicar.';

    // The four shapes the 12 mass agrupamentos take, measured on prod 2026-12-05 (the national
    // figures, in mil t, are the cumulative 1997–2025, açaí's 2018–2025).
    it.each([
      {
        caso: 'açaí and castanha-de-caju: the native extraction and the crop',
        sideTables: { pevs: ['289'], pam: ['5457'] },
        national: { production: 14695.6, productionExtractive: 1876.4, productionCrop: 12819.2, ufs: 16 },
        series: 'productionExtractive,productionCrop',
        rotulos: 'Extração vegetal (nativa)|Lavoura plantada',
        titulo: 'Quanto vem da extração e quanto vem da lavoura',
        sub: 'extração 1876.4 · lavoura 12819.2 mil t',
        legenda: DUAS_PESQUISAS,
        mapa: 'dos mesmos produtos — somando as duas pesquisas de produção, a extração vegetal ' +
          '(nativa) na PEVS e a lavoura plantada na PAM, porque a alfândega não distingue as ' +
          'duas na saída. Pode passar',
      },
      {
        caso: 'carvão vegetal: both PEVS tables, no PAM',
        sideTables: { pevs: ['289', '291'], pam: [] },
        national: { production: 165307.4, productionExtractive: 165307.4, productionCrop: 0, ufs: 27 },
        series: 'productionExtractive',
        rotulos: 'Extração vegetal (nativa) e silvicultura (plantada)',
        titulo: 'Toda a produção vem da extração e da silvicultura',
        sub: '27 UFs · só extração e silvicultura',
        legenda: 'Toda a produção que o coeficiente considera vem da extração vegetal (nativa) e ' +
          'da silvicultura (plantada), na PEVS; o agrupamento não tem código na PAM. As duas ' +
          'são disjuntas, então somam sem duplicar, e a alfândega não distingue uma da outra: ' +
          'por isso o coeficiente acima é um só, sobre a soma.',
        mapa: 'dos mesmos produtos — somando a extração vegetal (nativa) e a silvicultura ' +
          '(plantada), as duas na PEVS, porque a alfândega não distingue uma da outra na saída. ' +
          'Pode passar',
      },
      {
        caso: 'castanha-do-pará: the native extraction only',
        sideTables: { pevs: ['289'], pam: [] },
        national: { production: 936.1, productionExtractive: 936.1, productionCrop: 0, ufs: 9 },
        series: 'productionExtractive',
        rotulos: 'Extração vegetal (nativa)',
        titulo: 'Toda a produção vem da extração',
        sub: '9 UFs · só extração',
        legenda: 'Toda a produção que o coeficiente considera vem da extração vegetal (nativa), ' +
          'na PEVS; o agrupamento não tem código na PAM.',
        mapa: 'dos mesmos produtos. Pode passar',
      },
      {
        caso: 'soja and the other seven PAM-only agrupamentos: no PEVS half at all',
        sideTables: { pevs: [], pam: ['5457'] },
        national: { production: 2340164.6, productionExtractive: 0, productionCrop: 2340164.6, ufs: 26 },
        series: 'productionCrop',
        rotulos: 'Lavoura plantada',
        titulo: 'Toda a produção vem da lavoura',
        sub: '26 UFs · só lavoura',
        legenda: 'Toda a produção que o coeficiente considera vem da lavoura plantada, na PAM; o ' +
          'agrupamento não tem código na PEVS.',
        mapa: 'dos mesmos produtos. Pode passar',
      },
    ])('$caso', (c) => {
      window.exportCoefficient = () => ({
        ...goodData(), sideTables: c.sideTables, national: { coefPct: 10, ...c.national },
      });
      const { container } = render(<ViewExportCoef />);
      const barras = container.querySelector('.stacked');
      expect(barras.getAttribute('data-series')).toBe(c.series);
      expect(barras.getAttribute('data-labels')).toBe(c.rotulos);
      expect(composicao(container).querySelector('.sh-title').textContent).toBe(c.titulo);
      expect(kpiSub(container)).toBe(c.sub);
      expect(legenda(container).startsWith(c.legenda)).toBe(true);
      expect(mapa(container)).toContain(c.mapa);
    });

    it('two halves keep the customs explanation; one table alone has nothing to sum', () => {
      window.exportCoefficient = () => goodData();
      const duas = render(<ViewExportCoef />).container;
      expect(legenda(duas)).toContain('A alfândega não distingue as duas: o NCM da castanha de caju');
      cleanup();
      window.exportCoefficient = () => ({ ...goodData(), sideTables: { pevs: [], pam: ['5457'] } });
      const uma = render(<ViewExportCoef />).container;
      expect(legenda(uma)).not.toMatch(/alfândega|soma/);
    });

    it('without the server tables (an app from before them), the halves it always assumed', () => {
      window.exportCoefficient = () => {
        const d = goodData();
        delete d.sideTables;
        return d;
      };
      const { container } = render(<ViewExportCoef />);
      expect(container.querySelector('.stacked').getAttribute('data-labels'))
        .toBe('Extração vegetal (nativa)|Lavoura plantada');
      expect(legenda(container).startsWith(DUAS_PESQUISAS)).toBe(true);
    });

    it('a PEVS code with rows in no table is named by its survey, never "a PEVS na PEVS"', () => {
      // Every year then lacks it (the server refuses them all), and the only name it has is
      // the survey's: the PEVS has two tables, and nothing says which one it would be in.
      window.exportCoefficient = () => ({
        ...goodData(),
        byUf: [], national: {}, window: null,
        timeseries: [{ y: 2020, v: null }],
        incompleteYears: [{ y: 2020, missing: ['pevs'] }],
        sideTables: { pevs: ['pevs'], pam: ['5457'] },
      });
      const { container } = render(<ViewExportCoef />);
      expect(container.querySelector('.coef-anos-fora').textContent)
        .toMatch(/^Ano fora do coeficiente: 2020, sem a quantidade da PEVS\. /);
      expect(legenda(container)).toMatch(
        /^O IBGE mede cada metade numa pesquisa: a PEVS e a lavoura plantada na PAM\. /);
      expect(container.querySelector('.stacked').getAttribute('data-labels'))
        .toBe('PEVS|Lavoura plantada');
    });

    it('a table the "origem" filter does not know is named by its id, never dropped', () => {
      // A third PEVS table, say, before the filter learns its name: the composition and the KPI
      // still say there is one more table in the sum, instead of reading as the ones they know.
      window.exportCoefficient = () => ({
        ...goodData(),
        sideTables: { pevs: ['289', '9999'], pam: [] },
        national: { coefPct: 10, production: 10, productionExtractive: 10, productionCrop: 0, ufs: 2 },
      });
      const { container } = render(<ViewExportCoef />);
      expect(container.querySelector('.stacked').getAttribute('data-labels'))
        .toBe('Extração vegetal (nativa) e tabela 9999');
      expect(kpiSub(container)).toBe('2 UFs · só extração e tabela 9999');
      expect(legenda(container)).toMatch(
        /^Toda a produção que o coeficiente considera vem da extração vegetal \(nativa\) e da tabela 9999, na PEVS; /);
    });
  });

  // v1.108.53: the composition draws one slice per TABLE where the server splits the production
  // by table (`productionByTable`). Carvão vegetal's PEVS half is its extração (289) and its
  // silvicultura (291), until then one series, "Extração vegetal (nativa) e silvicultura
  // (plantada)". An agrupamento with one table per survey draws as its halves did.
  describe('a composição por tabela', () => {
    const titulo = (container) => [...container.querySelectorAll('.sh')]
      .find((e) => e.querySelector('.sh-ov').textContent === 'Composição da produção · por UF')
      .querySelector('.sh-title').textContent;
    const kpi = (container, parte) => container
      .querySelector(`[data-label="Produção considerada"] .kpi-${parte}`).textContent;
    const barras = (container, atributo) => container.querySelector('.stacked')
      .getAttribute(`data-${atributo}`);
    const legenda = (container) => container.querySelector('.coef-composicao-legenda').textContent;
    const mapa = (container) => [...container.querySelectorAll('.caption')]
      .map((e) => e.textContent).find((t) => t.startsWith('O coeficiente compara'));
    // A UF's row of a server that splits by table, from its figure in each table: the halves are
    // the sums of the PEVS tables and of the PAM's, as the server computes them.
    const metades = (por) => ({
      production: Object.values(por).reduce((s, v) => s + v, 0),
      productionExtractive: (por[289] ?? 0) + (por[291] ?? 0),
      productionCrop: por[5457] ?? 0,
      productionByTable: por,
    });
    const linha = (uf, por) => ({
      uf, name: uf, ...metades(por), exportV: 1, coefPct: 1, missing: [],
    });
    // Carvão vegetal as measured on prod 2026-12-07, 1997–2025 (mil t): the country, and four
    // of the 14 UFs with a complete production, AP's silvicultura a zero in every year.
    const carvao = () => ({
      ...goodData(),
      sideTables: { pevs: ['289', '291'], pam: [] },
      national: { coefPct: 0.01, ufs: 27, ...metades({ 289: 36793.9, 291: 128513.5 }) },
      byUf: [
        linha('MA', { 289: 7815.5, 291: 6567.9 }),
        linha('AP', { 289: 23.6, 291: 0 }),
        linha('MG', { 289: 5971.9, 291: 104982.4 }),
        linha('MT', { 289: 646.1, 291: 5.2 }),
      ],
    });

    it('carvão vegetal: two series, the extração and the silvicultura, and the texts that count them', () => {
      window.exportCoefficient = () => carvao();
      const { container } = render(<ViewExportCoef />);
      expect(barras(container, 'series')).toBe('t289,t291');
      expect(barras(container, 'labels')).toBe('Extração vegetal (nativa)|Silvicultura (plantada)');
      // The extração keeps the PEVS half's color; the silvicultura takes its own.
      expect(barras(container, 'colors')).toBe('var(--viz-2),var(--viz-3)');
      expect(barras(container, 'ufs')).toBe('MG,MA,MT,AP');
      expect(barras(container, 'valores')).toBe('5971.9:104982.4,7815.5:6567.9,646.1:5.2,23.6:0');
      expect(titulo(container)).toBe('Quanto vem da extração e quanto vem da silvicultura');
      expect(kpi(container, 'sub')).toBe('extração 36793.9 · silvicultura 128513.5 mil t');
      expect(kpi(container, 'value')).toBe('165307 mil t');
      // The legend and the map's caption speak of the surveys: unchanged.
      expect(legenda(container)).toBe(
        'Toda a produção que o coeficiente considera vem da extração vegetal (nativa) e da ' +
        'silvicultura (plantada), na PEVS; o agrupamento não tem código na PAM. As duas são ' +
        'disjuntas, então somam sem duplicar, e a alfândega não distingue uma da outra: por isso ' +
        'o coeficiente acima é um só, sobre a soma.');
      expect(mapa(container)).toContain('somando a extração vegetal (nativa) e a silvicultura ' +
        '(plantada), as duas na PEVS, porque a alfândega não distingue uma da outra na saída.');
    });

    it('the recorte of AP: a silvicultura of zero is a measured 0, never "—"', () => {
      window.exportCoefficient = () => ({
        ...carvao(),
        states: ['AP'],
        national: { coefPct: 0, ufs: 1, ...metades({ 289: 23.604, 291: 0 }) },
        byUf: [linha('AP', { 289: 23.604, 291: 0 })],
      });
      const { container } = render(<ViewExportCoef />);
      expect(kpi(container, 'sub')).toBe('extração 23.6 · silvicultura 0.0 mil t');
      expect(barras(container, 'valores')).toBe('23.604:0');
    });

    it('a slice above zero never reads 0, in the KPI\'s figure or in its sub', () => {
      // Castanha-de-caju, measured on prod 2026-12-07, 1997–2025: the extração is 16 t in GO,
      // which grows none, and 43 t in CE, beside 2.134,9 mil t of lavoura. The KPI of those
      // recortes wrote "0 mil t" (GO) and "extração 0,0".
      const caju = (uf, por) => ({
        ...goodData(),
        states: [uf],
        sideTables: { pevs: ['289'], pam: ['5457'] },
        national: { coefPct: 0, ufs: 1, ...metades(por) },
        byUf: [linha(uf, por)],
      });
      window.exportCoefficient = () => caju('GO', { 289: 0.016, 5457: 0 });
      let tela = render(<ViewExportCoef />).container;
      expect(kpi(tela, 'value')).toBe('0.02 mil t');
      expect(kpi(tela, 'sub')).toBe('extração 0.02 · lavoura 0.0 mil t');
      cleanup();
      window.exportCoefficient = () => caju('CE', { 289: 0.043, 5457: 2134.948 });
      tela = render(<ViewExportCoef />).container;
      expect(kpi(tela, 'value')).toBe('2135 mil t');
      expect(kpi(tela, 'sub')).toBe('extração 0.04 · lavoura 2134.9 mil t');
      cleanup();
      // The halves of a server before the split follow the same rule.
      window.exportCoefficient = () => {
        const d = caju('CE', { 289: 0.043, 5457: 2134.948 });
        delete d.national.productionByTable;
        d.byUf.forEach((u) => { delete u.productionByTable; });
        return d;
      };
      tela = render(<ViewExportCoef />).container;
      expect(kpi(tela, 'sub')).toBe('extração 0.04 · lavoura 2134.9 mil t');
    });

    // The other 11 mass agrupamentos have one table per survey: with the split, every text, color
    // and figure is what their halves gave. Only the series' internal ids change.
    it.each([
      {
        caso: 'açaí and castanha-de-caju: the extração and the lavoura',
        sideTables: { pevs: ['289'], pam: ['5457'] },
        nacional: { 289: 104.969, 5457: 4158.161 },
        ufs: { CE: { 289: 0.043, 5457: 2134.948 }, PI: { 289: 0, 5457: 1500.25 }, GO: { 289: 0.016, 5457: 0 } },
      },
      {
        caso: 'castanha-do-pará: the extração only',
        sideTables: { pevs: ['289'], pam: [] },
        nacional: { 289: 936.1 },
        ufs: { PA: { 289: 208.233 }, AC: { 289: 257.143 } },
      },
      {
        caso: 'soja and the other seven PAM-only agrupamentos: the lavoura only',
        sideTables: { pevs: [], pam: ['5457'] },
        nacional: { 5457: 2340164.6 },
        ufs: { MT: { 5457: 700000.4 }, PR: { 5457: 400000.65 } },
      },
    ])('$caso: as the halves drew it', (c) => {
      const payload = (porTabela) => {
        const d = {
          ...goodData(),
          sideTables: c.sideTables,
          national: { coefPct: 10, ufs: 9, ...metades(c.nacional) },
          byUf: Object.entries(c.ufs).map(([uf, por]) => linha(uf, por)),
        };
        if (!porTabela) {
          delete d.national.productionByTable;
          d.byUf.forEach((u) => { delete u.productionByTable; });
        }
        return d;
      };
      const ler = (container) => ({
        rotulos: barras(container, 'labels'),
        cores: barras(container, 'colors'),
        ufs: barras(container, 'ufs'),
        valores: barras(container, 'valores'),
        titulo: titulo(container),
        valor: kpi(container, 'value'),
        sub: kpi(container, 'sub'),
        legenda: legenda(container),
        mapa: mapa(container),
      });
      window.exportCoefficient = () => payload(false);
      const antes = ler(render(<ViewExportCoef />).container);
      cleanup();
      window.exportCoefficient = () => payload(true);
      const { container } = render(<ViewExportCoef />);
      expect(ler(container)).toEqual(antes);
      expect(barras(container, 'series')).toBe(
        [...c.sideTables.pevs, ...c.sideTables.pam].map((t) => `t${t}`).join(','));
    });

    it('a recorte whose production is refused: no slice figures, the reason, and the title by table', () => {
      window.exportCoefficient = () => ({
        ...carvao(),
        states: ['RJ'],
        national: {
          coefPct: null, ufs: 1, production: null, productionExtractive: null, productionCrop: null,
          productionByTable: null,
        },
        byUf: [{
          uf: 'RJ', name: 'Rio de Janeiro', production: null, productionExtractive: null,
          productionCrop: null, productionByTable: null, exportV: 0.00028, coefPct: null,
          missing: [{ tabela: '289', years: [2013] }],
        }],
      });
      const { container } = render(<ViewExportCoef />);
      expect(kpi(container, 'value')).toBe('—');
      expect(kpi(container, 'sub')).toBe('incompleta · falta uma das quantidades');
      expect(barras(container, 'ufs')).toBe('');
      expect(titulo(container)).toBe('Quanto vem da extração e quanto vem da silvicultura');
    });
  });

  // v1.108.53: no figure of the perspective reads as zero above zero, nor as the whole short of
  // it. The coefficient goes through window.fmtPctPart, every mass through msMassa, and the map
  // gets the same rule through BrazilTileMap's `fmt`. The figures are carvão vegetal's, mandioca's
  // and açaí's as measured on prod 2026-12-07, 1997–2025.
  describe('nenhum número acima de zero lido como zero', () => {
    const linhas = (container) => [...container.querySelectorAll('.pc-table tbody tr')]
      .map((tr) => [...tr.children].map((td) => td.textContent));
    const kpi = (container, rotulo, parte) => container
      .querySelector(`[data-label="${rotulo}"] .kpi-${parte}`).textContent;
    const uf = (sigla, name, production, exportV, coefPct, missing = []) => ({
      uf: sigla, name, production, productionExtractive: production, productionCrop: 0,
      exportV, coefPct, missing,
    });
    // Carvão vegetal in "Brasil": the 14 UFs with a complete production, and Acre, one of the 12
    // whose production is refused, at an exact 0%.
    const carvao = () => ({
      ...goodData(),
      sideTables: { pevs: ['289', '291'], pam: [] },
      countryProduction: 165307.438,
      national: {
        coefPct: 0.07642678728104177, production: 165307.438, productionExtractive: 165307.438,
        productionCrop: 0, exportV: 126.339164, ufs: 27,
      },
      byUf: [
        uf('ES', 'Espírito Santo', 895.717, 13.304709, 1.4853697094059843),
        uf('PR', 'Paraná', 2717.749, 7.343387, 0.27020107449216246),
        uf('RS', 'Rio Grande do Sul', 1549.939, 2.761679, 0.17817985094897282),
        uf('BA', 'Bahia', 7589.108, 12.170631, 0.16036971670451916),
        uf('MG', 'Minas Gerais', 110954.367, 88.562514, 0.07981886283033816),
        uf('SP', 'São Paulo', 2525.313, 0.47676, 0.018879243879867565),
        uf('PA', 'Pará', 6220.409, 0.683708, 0.010991367287906631),
        uf('SC', 'Santa Catarina', 407.448, 0.038684, 0.009494217667039721),
        uf('MS', 'Mato Grosso do Sul', 9661.584, 0.917244, 0.009493722768440453),
        uf('MA', 'Maranhão', 14383.371, 0.060129, 0.00041804525517696796),
        uf('CE', 'Ceará', 327.034, 0.000804, 0.0002458459976638515),
        uf('AP', 'Amapá', 23.604, 0, 0),
        uf('GO', 'Goiás', 4268.464, 0, 0),
        uf('MT', 'Mato Grosso', 651.317, 0, 0),
        uf('AC', 'Acre', null, 0, 0, [{ tabela: '291', years: [1997, 2025] }]),
      ],
    });

    it('carvão vegetal: each coefficient above zero keeps its first significant digit, and SC\'s export too', () => {
      window.exportCoefficient = () => carvao();
      const { container } = render(<ViewExportCoef />);
      // Until v1.108.53 São Paulo, Pará, Santa Catarina, Mato Grosso do Sul and Maranhão read
      // "0,0%", SC's export (0,039 mil t) read "0,0", and Minas Gerais and the country "0,1%".
      expect(linhas(container)).toEqual([
        ['Espírito Santo ES', '895.7', '13.3', '1,5%'],
        ['Paraná PR', '2717.7', '7.3', '0,3%'],
        ['Rio Grande do Sul RS', '1549.9', '2.8', '0,2%'],
        ['Bahia BA', '7589.1', '12.2', '0,2%'],
        ['Minas Gerais MG', '110954.4', '88.6', '0,08%'],
        ['São Paulo SP', '2525.3', '0.5', '0,02%'],
        ['Pará PA', '6220.4', '0.7', '0,01%'],
        ['Santa Catarina SC', '407.4', '0.04', '0,009%'],
        ['Mato Grosso do Sul MS', '9661.6', '0.9', '0,009%'],
        ['Maranhão MA', '14383.4', '0.1', '0,0004%'],
      ]);
      expect(kpi(container, 'Coeficiente nacional', 'value')).toBe('0,08%');
      expect(kpi(container, 'UF mais exportadora', 'sub')).toBe('1,5% da produção');
      // A measured zero stays a zero.
      expect(kpi(container, 'UF mais interna', 'value')).toBe('MT');
      expect(kpi(container, 'UF mais interna', 'sub')).toBe('0,0% exportado');
    });

    it('carvão vegetal: the map writes the same rule in whole percentages, and its caption warns of no 0', () => {
      let mapa;
      window.BrazilTileMap = (props) => { mapa = props; return <div className="tilemap" />; };
      window.exportCoefficient = () => carvao();
      const { container } = render(<ViewExportCoef />);
      const doMapa = (v) => `mapa:${v}`;
      // Until v1.108.53 the map wrote the whole number of each, and so 0 on ten UFs above zero.
      expect(Object.fromEntries(mapa.data.map((u) => [u.uf, mapa.fmt(u.coefPct, doMapa)]))).toEqual({
        ES: '1', PR: '0,3', RS: '0,2', BA: '0,2', MG: '0,08', SP: '0,02', PA: '0,01', SC: '0,009',
        MS: '0,009', MA: '0,0004', CE: '0,0002', AP: '0', GO: '0', MT: '0', AC: '0',
      });
      // Short of 100% a tile never reads 100; from 100% on it is the map's own figure.
      expect(mapa.fmt(99.7, doMapa)).toBe('99,7');
      expect(mapa.fmt(52.04, doMapa)).toBe('52');
      expect(mapa.fmt(127.6, doMapa)).toBe('mapa:127.6');
      expect(container.textContent).not.toContain('arredondados como 0');
    });

    it('a coefficient short of 100% never reads 100; from 100% on, pctBR\'s figure', () => {
      window.exportCoefficient = () => ({
        ...goodData(),
        national: { coefPct: 99.96, production: 1200, productionExtractive: 1200, productionCrop: 0 },
        byUf: [
          uf('PA', 'Pará', 800, 1020.8, 127.6),
          uf('AM', 'Amazonas', 400, 399.88, 99.97),
        ],
      });
      const { container } = render(<ViewExportCoef />);
      expect(kpi(container, 'Coeficiente nacional', 'value')).toBe('99,96%');
      expect(linhas(container).map((l) => l[3])).toEqual(['127.6%', '99,97%']);
      expect(kpi(container, 'UF mais interna', 'sub')).toBe('99,97% exportado');
    });

    it('the ends of the ranking and the country: mandioca\'s Piauí and açaí\'s coefficient', () => {
      // Mandioca: Piauí exported 0,5 t of 11.145 mil t, and "UF mais interna" read "0,0%".
      window.exportCoefficient = () => ({
        ...goodData(),
        countryProduction: 632944.823,
        national: {
          coefPct: 0.10138163433560464, production: 632944.823, productionExtractive: 0,
          productionCrop: 632944.823, ufs: 27,
        },
        byUf: [
          uf('SC', 'Santa Catarina', 14247.109, 90.313133, 0.6339049767921336),
          uf('PI', 'Piauí', 11145.379, 0.0005, 0.000004486164176202532),
        ],
      });
      let tela = render(<ViewExportCoef />).container;
      expect(kpi(tela, 'UF mais interna', 'sub')).toBe('0,000004% exportado');
      expect(linhas(tela)[1]).toEqual(['Piauí PI', '11145.4', '0.0005', '0,000004%']);
      expect(kpi(tela, 'UF mais exportadora', 'sub')).toBe('0,6% da produção');
      cleanup();
      // Açaí: the country's coefficient, 0,005%, read "0,0%".
      window.exportCoefficient = () => ({
        ...goodData(),
        countryProduction: 14695.643,
        national: {
          coefPct: 0.004665362379856397, production: 14695.643, productionExtractive: 14695.643,
          productionCrop: 0, ufs: 16,
        },
      });
      tela = render(<ViewExportCoef />).container;
      expect(kpi(tela, 'Coeficiente nacional', 'value')).toBe('0,005%');
    });

    it('a UF below the floor names its production above zero, never "0,000 mil t"', () => {
      window.exportCoefficient = () => ({
        ...goodData(),
        countryProduction: 1000,
        national: { coefPct: 10, production: 1000, productionExtractive: 1000, productionCrop: 0, ufs: 2 },
        byUf: [
          uf('PA', 'Pará', 999.9996, 100, 10),
          uf('AM', 'Amazonas', 0.0004, 0.0002, 50),
        ],
      });
      const { container } = render(<ViewExportCoef />);
      expect(container.textContent).toContain('AM (0.0004 mil t)');
      expect(container.textContent).not.toContain('0.000 mil t');
    });
  });

  // v1.108.41: "UF mais interna" needs a second UF in the ranking. Without one, the sub says
  // why, and "produção concentrada em 1 UF" only when the production is in one UF.
  describe('sem segunda UF no ranking', () => {
    const interna = (container) => container
      .querySelector('[data-label="UF mais interna"] .kpi-sub').textContent;
    const comCoef = (uf, production) => ({
      uf, name: uf, production, productionExtractive: production, productionCrop: 0,
      exportV: 1, coefPct: 100 / production, missing: [],
    });
    const recusada = (uf) => ({
      uf, name: uf, production: null, productionExtractive: null, productionCrop: null,
      exportV: 0, coefPct: null, missing: [{ tabela: '291', years: [2000] }],
    });
    // Nothing exported over an incomplete production: an exact 0%, and still out of the ranking.
    const zerada = (uf) => ({ ...recusada(uf), coefPct: 0 });
    const com = (byUf, ufs) => ({
      ...goodData(),
      sideTables: { pevs: ['289', '291'], pam: [] },
      national: { coefPct: 1, production: 1000, productionExtractive: 1000, productionCrop: 0, ufs },
      byUf,
    });

    it.each([
      ['the production is in one UF', [comCoef('PA', 1000)], 1, 'produção concentrada em 1 UF'],
      ['the floor leaves one', [comCoef('PA', 1000), comCoef('MG', 0.05)], 2,
        '1 UF no ranking · as outras com produção pequena demais'],
      ['a refusal leaves one', [comCoef('PA', 1000), recusada('AC')], 2,
        '1 UF no ranking · as outras com a produção incompleta'],
      // At 0% the UF has a coefficient: "fora do coeficiente" would not be true of it.
      ['a 0% over an incomplete production leaves one', [comCoef('PA', 1000), zerada('AC')], 2,
        '1 UF no ranking · as outras com a produção incompleta'],
      ['both leave one', [comCoef('PA', 1000), comCoef('MG', 0.05), recusada('AC')], 3,
        '1 UF no ranking · as outras com a produção incompleta ou com produção pequena demais'],
      ['refusals leave none', [recusada('PA'), zerada('AC')], 2,
        'nenhuma UF no ranking · todas com a produção incompleta'],
      ['nothing produced', [], 0, '—'],
    ])('%s', (_, byUf, ufs, esperado) => {
      window.exportCoefficient = () => com(byUf, ufs);
      const { container } = render(<ViewExportCoef />);
      expect(interna(container)).toBe(esperado);
    });

    it('a recorte of one UF says so, not that the production is concentrated', () => {
      window.exportCoefficient = (_, ufs) => com(ufs ? [comCoef('PA', 1000)] : [], 1);
      const { container } = render(<ViewExportCoef />);
      fireEvent.change(container.querySelector('.uf-picker'), { target: { value: 'PA' } });
      expect(interna(container)).toBe('recorte de 1 UF');
    });
  });

  // v1.108.41, decided 2026-12-05: every UF recorte takes the country's years and window, and
  // each of its UFs the row it has in "Brasil" (measured on prod: 324 of the 324 UF recortes
  // of the 12 mass agrupamentos). A year in which the recorte has no export row is a measured
  // zero: 0% over a production above zero, a gap over a production of zero (0 ÷ 0), refused
  // where the production is incomplete and what IBGE published sums to zero. Each scene below
  // is a recorte as measured on prod.
  describe('recorte de UF: os anos e o acumulado do país', () => {
    const anos = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
    const frase = (container) => container.querySelector('.coef-anos-pais');
    const semOperacao = (container) => container.querySelector('.coef-sem-operacao');
    const foraDoCoef = (container) => container.querySelector('.coef-anos-fora');
    const kpi = (container, label) => container.querySelector(`[data-label="${label}"]`);
    const valor = (container, label) => kpi(container, label).querySelector('.kpi-value').textContent;
    const captions = (container, inicio) => [...container.querySelectorAll('.caption')]
      .map((e) => e.textContent).filter((t) => t.startsWith(inicio));
    const noRecorte = (uf, payload) => {
      window.exportCoefficient = (_, ufs) => (ufs ? payload : goodData());
      const out = render(<ViewExportCoef />);
      fireEvent.change(out.container.querySelector('.uf-picker'), { target: { value: uf } });
      return out.container;
    };
    const recusada = (uf, name, exportV, missing, coefPct = null) => ({
      uf, name, production: null, productionExtractive: null, productionCrop: null,
      exportV, coefPct, missing,
    });
    const PAIS = 'os anos em que o país exportou algum código do agrupamento';
    const MESMO = 'o coeficiente desta UF é o mesmo que ela tem no recorte Brasil';

    // Milho in PB: it exported only in 2019 (44,25% of that year's production), and its
    // cumulative figure was that year's alone; over the country's window it is 1,04%, the
    // coefficient the map of "Brasil" gives it.
    function milhoPB() {
      return {
        ...goodData(),
        states: ['PB'],
        sideTables: { pevs: [], pam: ['5457'] },
        national: { coefPct: 1.0437, production: 1671.059, productionExtractive: 0,
          productionCrop: 1671.059, exportV: 17.441, ufs: 1 },
        byUf: [{ uf: 'PB', name: 'Paraíba', production: 1671.059, productionExtractive: 0,
          productionCrop: 1671.059, exportV: 17.441, coefPct: 1.0437, missing: [] }],
        timeseries: anos(1997, 2025).map((y) => ({ y, v: y === 2019 ? 44.252 : 0 })),
        window: { y0: 1997, y1: 2025 },
        incompleteYears: [],
        noOperationYears: anos(1997, 2025).filter((y) => y !== 2019),
      };
    }

    // "Brasil" has years with no operation too under COMEX's single zero rule (data contract
    // §3.9): a year of the agrupamento's period in which the country exported none of its codes.
    it('in "Brasil" the year with no operation is the country\'s, never "esta UF"', () => {
      window.exportCoefficient = () => ({
        ...goodData(),
        timeseries: [{ y: 2008, v: 1.5 }, { y: 2009, v: 0 }, { y: 2010, v: 2 }],
        incompleteYears: [],
        noOperationYears: [2009],
      });
      const { container } = render(<ViewExportCoef />);
      const texto = semOperacao(container).textContent;
      expect(texto).toContain('o país não exportou nenhum código do agrupamento');
      expect(texto).not.toMatch(/esta UF|as UFs do recorte/);
    });

    // The guard of that rule keeps a year as a gap where the scope exported only under codes the
    // Curadoria hid (carvão vegetal: 2008–2017 in the country, every export under the hidden
    // 44029000). The source registered those operations, and a gap is never silent.
    const codigoIndisponivel = (container) => container.querySelector('.coef-codigo-indisponivel');
    const NEGARIA = 'que a Curadoria ocultou, e o painel não soma essas '
      + 'operações. Um zero as negaria: esses anos ficam como lacuna no gráfico.';

    it('in "Brasil" names the years the country exported only under a hidden code', () => {
      window.exportCoefficient = () => ({
        ...goodData(),
        timeseries: [...anos(1997, 2007), ...anos(2018, 2024)].map((y) => ({ y, v: 0.5 })),
        incompleteYears: [],
        noOperationYears: [],
        hiddenCodeYears: anos(2008, 2017),
        countryHiddenCodeYears: anos(2008, 2017),
      });
      const { container } = render(<ViewExportCoef />);
      expect(codigoIndisponivel(container).textContent).toBe(
        'Exportação só em código oculto em 2008–2017: nesses anos o país só exportou '
        + `códigos do agrupamento ${NEGARIA}`);
    });

    // Carvão vegetal in AL: it exported carvão only under the hidden 44029000, from 2018 on.
    // Before the guard those years read 0% with "Nenhuma operação registrada"; the source
    // registered operations there. And the country's own guarded years break the series too.
    function carvaoAL() {
      const serie = [...anos(1997, 2007), ...anos(2018, 2024)];
      return {
        ...goodData(),
        states: ['AL'],
        sideTables: { pevs: ['289', '291'], pam: [] },
        national: { coefPct: 0, production: 100, productionExtractive: 40, productionCrop: 0,
          exportV: 0, ufs: 1 },
        byUf: [{ uf: 'AL', name: 'Alagoas', production: 100, productionExtractive: 40,
          productionCrop: 0, exportV: 0, coefPct: 0, missing: [] }],
        timeseries: serie.map((y) => ({ y, v: y < 2018 ? 0 : null })),
        window: { y0: 1997, y1: 2024 },
        incompleteYears: [],
        noOperationYears: anos(1997, 2007),
        hiddenCodeYears: anos(2018, 2024),
        countryHiddenCodeYears: anos(2008, 2017),
      };
    }

    it('in a UF recorte names its own years under a hidden code, and the country\'s', () => {
      const container = noRecorte('AL', carvaoAL());
      expect(codigoIndisponivel(container).textContent).toBe(
        'Exportação só em código oculto em 2018–2024: nesses anos esta UF só exportou '
        + `códigos do agrupamento ${NEGARIA}`);
      expect(frase(container).textContent).toBe(
        `A série e o acumulado cobrem ${PAIS}, de 1997 a 2024: ${MESMO}. Em 2008–2017 o país só `
        + 'exportou códigos do agrupamento que a Curadoria ocultou, e esses '
        + 'anos ficam fora da série.');
      // The guarded years are not among the years with no operation.
      expect(semOperacao(container).textContent).toMatch(/^Nenhuma operação registrada em 1997–2007:/);
    });

    it('without guarded years there is no such note, nor the country\'s sentence', () => {
      const container = noRecorte('PB', milhoPB());
      expect(codigoIndisponivel(container)).toBeNull();
      expect(frase(container).textContent).not.toMatch(/ocultou|indisponíve/);
    });

    it('says the series and the cumulative figure are the country\'s, and the coefficient the map\'s', () => {
      const container = noRecorte('PB', milhoPB());
      expect(frase(container).textContent).toBe(
        `A série e o acumulado cobrem ${PAIS}, de 1997 a 2025: ${MESMO}.`);
      expect(valor(container, 'Coeficiente · PB')).toBe('1,0%');
      expect(kpi(container, 'Coeficiente · PB').querySelector('.kpi-sub').textContent)
        .toContain('acumulado 1997–2025');
      // No text may still say that the recorte's window is its own.
      expect(container.textContent).not.toMatch(/nesses anos esta UF não exportou nada/);
    });

    it('the years with no operation say why they are 0%, with the phrase of the COMEX views', () => {
      const container = noRecorte('PB', milhoPB());
      expect(semOperacao(container).textContent).toBe(
        'Nenhuma operação registrada em 1997–2018 e 2020–2025: nesses anos esta UF não ' +
        'exportou nenhum código do agrupamento, e a exportação é zero. Zero dividido por uma ' +
        'produção acima de zero é zero: o coeficiente desses anos é 0%.');
      expect(foraDoCoef(container)).toBeNull();
    });

    // Castanha-de-caju in RJ: the series gains 1997, 1998, 2000, 2005, 2012, 2016 and 2017, the
    // years with no operation before and inside its own span. Over a production above zero they
    // are 0%; in 2012, 2016 and 2017 RJ produced nothing either (0 ÷ 0); and in 2013–2015 IBGE
    // did not publish the native extraction for RJ: refused, for two reasons.
    function cajuRJ() {
      const v = { 1997: 0, 1998: 0, 1999: 0.1667, 2000: 0, 2001: 1.38, 2002: 2.14, 2003: 3.56,
        2004: 5.2167, 2005: 0, 2006: 1.7333 };
      return {
        ...goodData(),
        states: ['RJ'],
        national: { coefPct: null, production: null, productionExtractive: null,
          productionCrop: null, exportV: 0.0103, ufs: 1 },
        byUf: [recusada('RJ', 'Rio de Janeiro', 0.0103, [{ tabela: '289', years: [2013, 2014, 2015] }])],
        timeseries: anos(1997, 2025).map((y) => ({ y, v: y in v ? v[y] : null })),
        window: { y0: 1997, y1: 2025 },
        incompleteYears: [2013, 2014, 2015].map((y) => ({ y, missing: ['289'] })),
        noOperationYears: [1997, 1998, 2000, 2005, 2012, 2013, 2015, 2016, 2017],
      };
    }

    it('0%, 0 ÷ 0 and refused: each year with no operation says which it is', () => {
      const container = noRecorte('RJ', cajuRJ());
      expect(semOperacao(container).textContent).toBe(
        'Nenhuma operação registrada em 1997–1998, 2000, 2005, 2012–2013 e 2015–2017: nesses ' +
        'anos esta UF não exportou nenhum código do agrupamento, e a exportação é zero. Zero ' +
        'dividido por uma produção acima de zero é zero: o coeficiente em 1997–1998, 2000 e ' +
        '2005 é 0%. Em 2012 e 2016–2017 a produção também é zero, e 0 ÷ 0 não é coeficiente: ' +
        'esses anos ficam como lacuna no gráfico.');
      // 2013 and 2015 had no operation, 2014 had one: the refusal says which reason is whose.
      expect(foraDoCoef(container).textContent).toBe(
        'Anos fora do coeficiente: 2013–2015, sem a quantidade da extração vegetal (nativa). ' +
        'Sem uma das quantidades que medem este agrupamento, a produção do ano fica incompleta: ' +
        'em 2014, o coeficiente sairia maior do que o real; em 2013 e 2015, sem operação ' +
        'registrada, o que o IBGE publicou soma zero, e o coeficiente pode ser 0 ÷ 0. Esses ' +
        'anos ficam como lacuna no gráfico.');
    });

    it('a refused year inside the country\'s window is not "out of the cumulative": the UF\'s row names it', () => {
      const container = noRecorte('RJ', cajuRJ());
      expect(foraDoCoef(container).textContent).not.toContain('acumulado');
      expect(valor(container, 'Coeficiente · RJ')).toBe('—');
      const producao = kpi(container, 'Produção considerada');
      expect(producao.querySelector('.kpi-value').textContent).toBe('—');
      expect(producao.querySelector('.kpi-sub').textContent).toBe('incompleta · falta uma das quantidades');
      const [fora] = captions(container, 'Fora do coeficiente por UF');
      expect(fora).toMatch(/^Fora do coeficiente por UF, sem a quantidade da extração vegetal \(nativa\): Rio de Janeiro \(2013–2015\)\. /);
      // The country's sum closes the list only in "Brasil".
      expect(fora).not.toContain('A produção do país');
    });

    // Castanha-de-caju in DF: its series was 2022–2025, the years it exported, all with nothing
    // produced; it is now the country's, 1997–2025. Through 2016 IBGE did not publish the
    // native extraction for DF and what it published sums to zero; in 2017–2021 DF produced
    // nothing and exported nothing.
    function cajuDF() {
      return {
        ...goodData(),
        states: ['DF'],
        national: { coefPct: null, production: null, productionExtractive: null,
          productionCrop: null, exportV: 0.0016, ufs: 0 },
        byUf: [recusada('DF', 'Distrito Federal', 0.0016, [{ tabela: '289', years: anos(1997, 2016) }])],
        timeseries: anos(1997, 2025).map((y) => ({ y, v: null })),
        window: { y0: 1997, y1: 2025 },
        incompleteYears: anos(1997, 2016).map((y) => ({ y, missing: ['289'] })),
        noOperationYears: anos(1997, 2021),
      };
    }

    it('a recorte whose series has no value at all says why, year by year', () => {
      const container = noRecorte('DF', cajuDF());
      expect(frase(container).textContent).toBe(
        `A série e o acumulado cobrem ${PAIS}, de 1997 a 2025: ${MESMO}.`);
      expect(semOperacao(container).textContent).toBe(
        'Nenhuma operação registrada em 1997–2021: nesses anos esta UF não exportou nenhum ' +
        'código do agrupamento, e a exportação é zero. Em 2017–2021 a produção também é zero, ' +
        'e 0 ÷ 0 não é coeficiente: esses anos ficam como lacuna no gráfico.');
      expect(foraDoCoef(container).textContent).toBe(
        'Anos fora do coeficiente: 1997–2016, sem a quantidade da extração vegetal (nativa). ' +
        'Sem uma das quantidades que medem este agrupamento, a produção do ano fica incompleta, ' +
        'o que o IBGE publicou soma zero, e o coeficiente pode ser 0 ÷ 0. Esses anos ficam como ' +
        'lacuna no gráfico.');
      expect(valor(container, 'Coeficiente · DF')).toBe('—');
    });

    // Açaí in AC, one of the 62 recortes that exported nothing: every year at 0%.
    it('a recorte that exported nothing has its whole series at 0%', () => {
      const container = noRecorte('AC', {
        ...goodData(),
        states: ['AC'],
        national: { coefPct: 0, production: 35.894, productionExtractive: 35.273,
          productionCrop: 0.621, exportV: 0, ufs: 1 },
        byUf: [{ uf: 'AC', name: 'Acre', production: 35.894, productionExtractive: 35.273,
          productionCrop: 0.621, exportV: 0, coefPct: 0, missing: [] }],
        timeseries: anos(2018, 2025).map((y) => ({ y, v: 0 })),
        window: { y0: 2018, y1: 2025 },
        noOperationYears: anos(2018, 2025),
      });
      expect(frase(container).textContent).toBe(
        `A série e o acumulado cobrem ${PAIS}, de 2018 a 2025: ${MESMO}.`);
      expect(semOperacao(container).textContent).toBe(
        'Nenhuma operação registrada em 2018–2025: nesses anos esta UF não exportou nenhum ' +
        'código do agrupamento, e a exportação é zero. Zero dividido por uma produção acima de ' +
        'zero é zero: o coeficiente desses anos é 0%.');
      expect(valor(container, 'Coeficiente · AC')).toBe('0,0%');
      expect(valor(container, 'Produção considerada')).toBe('36 mil t');
    });

    it('with no production over the window there is no coefficient, exported or not', () => {
      // Açaí in DF exported 1,6 t in 2024 and produced nothing; in GO, neither.
      const semProducao = (uf, exportV, noOperationYears) => ({
        ...goodData(),
        states: [uf],
        national: { coefPct: null, production: 0, productionExtractive: 0, productionCrop: 0,
          exportV, ufs: 0 },
        byUf: [{ uf, name: uf, production: 0, productionExtractive: 0, productionCrop: 0,
          exportV, coefPct: null, missing: [] }],
        timeseries: anos(2018, 2025).map((y) => ({ y, v: null })),
        window: { y0: 2018, y1: 2025 },
        noOperationYears,
      });
      const df = noRecorte('DF', semProducao('DF', 0.0016, [2018, 2019, 2020, 2021, 2022, 2023, 2025]));
      expect(frase(df).textContent).toBe(
        `A série e o acumulado cobrem ${PAIS}, de 2018 a 2025: ${MESMO}. Nesse período esta UF ` +
        'exportou, mas não produziu nada: sobre uma produção zero não há coeficiente.');
      expect(semOperacao(df).textContent).toBe(
        'Nenhuma operação registrada em 2018–2023 e 2025: nesses anos esta UF não exportou ' +
        'nenhum código do agrupamento, e a exportação é zero. Nesses anos a produção também é ' +
        'zero, e 0 ÷ 0 não é coeficiente: esses anos ficam como lacuna no gráfico.');
      cleanup();
      const go = noRecorte('GO', semProducao('GO', 0, anos(2018, 2025)));
      expect(frase(go).textContent).toBe(
        `A série e o acumulado cobrem ${PAIS}, de 2018 a 2025: ${MESMO}. Nesse período esta UF ` +
        'não produziu nem exportou nada: não há coeficiente.');
      expect(valor(go, 'Coeficiente · GO')).toBe('—');
    });

    it('one year: the singular, in both notes', () => {
      const container = noRecorte('RJ', {
        ...cajuRJ(),
        timeseries: anos(2017, 2019).map((y) => ({ y, v: y === 2018 ? 0 : 3 })),
        incompleteYears: [],
        noOperationYears: [2018],
        byUf: [{ uf: 'RJ', name: 'Rio de Janeiro', production: 2, productionExtractive: 2,
          productionCrop: 0, exportV: 0.1, coefPct: 5, missing: [] }],
        window: { y0: 2017, y1: 2019 },
      });
      expect(semOperacao(container).textContent).toBe(
        'Nenhuma operação registrada em 2018: nesse ano esta UF não exportou nenhum código do ' +
        'agrupamento, e a exportação é zero. Zero dividido por uma produção acima de zero é ' +
        'zero: o coeficiente desse ano é 0%.');
      cleanup();
      const zeroDiv = noRecorte('RJ', {
        ...cajuRJ(),
        timeseries: [{ y: 2019, v: null }],
        incompleteYears: [{ y: 2019, missing: ['289'] }],
        noOperationYears: [2019],
        window: { y0: 2019, y1: 2019 },
      });
      expect(foraDoCoef(zeroDiv).textContent).toBe(
        'Ano fora do coeficiente: 2019, sem a quantidade da extração vegetal (nativa). Sem uma ' +
        'das quantidades que medem este agrupamento, a produção do ano fica incompleta, o que o ' +
        'IBGE publicou soma zero, e o coeficiente pode ser 0 ÷ 0. Esse ano fica como lacuna no ' +
        'gráfico.');
      cleanup();
      const exportou = noRecorte('RJ', {
        ...cajuRJ(),
        timeseries: [{ y: 2014, v: null }],
        incompleteYears: [{ y: 2014, missing: ['289'] }],
        noOperationYears: [],
        window: { y0: 2014, y1: 2014 },
      });
      expect(foraDoCoef(exportou).textContent).toBe(
        'Ano fora do coeficiente: 2014, sem a quantidade da extração vegetal (nativa). Sem uma ' +
        'das quantidades que medem este agrupamento, a produção do ano fica incompleta, e o ' +
        'coeficiente sairia maior do que o real. Esse ano fica como lacuna no gráfico.');
      expect(semOperacao(exportou)).toBeNull();
      cleanup();
      const umLacuna = noRecorte('RJ', {
        ...cajuRJ(),
        timeseries: [{ y: 2016, v: null }],
        incompleteYears: [],
        noOperationYears: [2016],
        window: { y0: 2016, y1: 2016 },
      });
      expect(semOperacao(umLacuna).textContent).toBe(
        'Nenhuma operação registrada em 2016: nesse ano esta UF não exportou nenhum código do ' +
        'agrupamento, e a exportação é zero. Nesse ano a produção também é zero, e 0 ÷ 0 não é ' +
        'coeficiente: esse ano fica como lacuna no gráfico.');
    });

    it('a recorte of several UFs speaks of them all', () => {
      // Milho in the Nordeste: each UF with its row of "Brasil", and the recorte's figure the sum
      // of their exports over the sum of their productions (the server's; the view writes it).
      const container = noRecorte('PB', {
        ...milhoPB(),
        states: ['PB', 'PE'],
        noOperationYears: [1997, 1998],
        timeseries: anos(1997, 2000).map((y) => ({ y, v: y < 1999 ? 0 : 2 })),
        window: { y0: 1997, y1: 2000 },
      });
      expect(frase(container).textContent).toBe(
        `A série e o acumulado cobrem ${PAIS}, de 1997 a 2000: cada UF do recorte tem aqui o ` +
        'mesmo coeficiente que no recorte Brasil.');
      expect(semOperacao(container).textContent).toMatch(
        /^Nenhuma operação registrada em 1997–1998: nesses anos as UFs do recorte não exportaram nenhum código do agrupamento/);
      cleanup();
      const semNada = noRecorte('PB', {
        ...milhoPB(),
        states: ['PB', 'PE'],
        national: { coefPct: null, production: 0, productionExtractive: 0, productionCrop: 0,
          exportV: 0, ufs: 0 },
      });
      expect(frase(semNada).textContent).toContain(
        'Nesse período as UFs do recorte não produziram nem exportaram nada: não há coeficiente.');
      cleanup();
      const soExportou = noRecorte('PB', {
        ...milhoPB(),
        states: ['PB', 'PE'],
        national: { coefPct: null, production: 0, productionExtractive: 0, productionCrop: 0,
          exportV: 2, ufs: 0 },
      });
      expect(frase(soExportou).textContent).toContain(
        'Nesse período as UFs do recorte exportaram, mas não produziram nada: sobre uma ' +
        'produção zero não há coeficiente.');
    });

    it('a window shorter than the series, or none, is said as it is', () => {
      const curta = noRecorte('PB', { ...milhoPB(), window: { y0: 2003, y1: 2025 } });
      expect(frase(curta).textContent).toBe(
        `A série cobre ${PAIS}, de 1997 a 2025, e o acumulado, os anos completos no país ` +
        `(2003–2025): ${MESMO}.`);
      cleanup();
      const nenhuma = noRecorte('PB', { ...milhoPB(), window: null, national: {}, byUf: [] });
      expect(frase(nenhuma).textContent).toBe(
        `A série cobre ${PAIS}, de 1997 a 2025, e sem ano completo no país não há acumulado.`);
    });

    it('"Brasil", and a server from before the rule, carry neither note', () => {
      window.exportCoefficient = () => ({ ...goodData(), noOperationYears: [] });
      const { container } = render(<ViewExportCoef />);
      expect(frase(container)).toBeNull();
      expect(semOperacao(container)).toBeNull();
      cleanup();
      // Without `noOperationYears` the recorte may be the old one, on its own window: the view
      // makes no claim about it.
      const antigo = noRecorte('PB', (({ noOperationYears, ...resto }) => resto)(milhoPB()));
      expect(frase(antigo)).toBeNull();
      expect(semOperacao(antigo)).toBeNull();
    });

    it('an incomplete production with nothing exported keeps its 0%, and its list does not close with the country', () => {
      // Carvão vegetal in AC: no silvicultura in 1997–2025, nothing exported.
      const container = noRecorte('AC', {
        ...goodData(),
        states: ['AC'],
        sideTables: { pevs: ['289', '291'], pam: [] },
        national: { coefPct: 0, production: null, productionExtractive: null,
          productionCrop: null, exportV: 0, ufs: 1 },
        byUf: [recusada('AC', 'Acre', 0, [{ tabela: '291', years: anos(1997, 2025) }], 0)],
        timeseries: anos(1997, 2025).map((y) => ({ y, v: 0 })),
        window: { y0: 1997, y1: 2025 },
        incompleteYears: [],
        noOperationYears: anos(1997, 2025),
      });
      const producao = kpi(container, 'Produção considerada');
      // "— mil t" would read as a figure with a unit: the absence is a bare dash.
      expect(producao.querySelector('.kpi-value').textContent).toBe('—');
      expect(producao.querySelector('.kpi-sub').textContent).toBe('incompleta · falta uma das quantidades');
      expect(valor(container, 'Coeficiente · AC')).toBe('0,0%');
      const [zero] = captions(container, 'Coeficiente 0% por UF');
      expect(zero).toMatch(/^Coeficiente 0% por UF, sem a quantidade da silvicultura \(plantada\): Acre \(1997–2025\)\. /);
      expect(zero).toMatch(/Por isso essas UFs ficam fora do ranking e da composição\.$/);
      expect(zero).not.toContain('A produção do país');
    });
  });

  // The floor weighs a recorte's UFs against the COUNTRY's production (v1.108.41, decided
  // 2026-12-05), which the server sends in every scope (`countryProduction`). Weighed against
  // its own production, a recorte kept every UF and its coefficient: castanha-do-pará in MG read
  // 825,58% over 5 t, a figure the map of "Brasil" leaves out. And the years exported over a
  // production of zero (x ÷ 0) are named instead of left as silent gaps. Scenes measured on prod.
  describe('recorte de UF: o piso pesa contra a produção do país', () => {
    const anos = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
    const kpi = (container, label) => container.querySelector(`[data-label="${label}"]`);
    const valor = (container, label) => kpi(container, label).querySelector('.kpi-value').textContent;
    const sub = (container, label) => kpi(container, label).querySelector('.kpi-sub').textContent;
    const captions = (container, inicio) => [...container.querySelectorAll('.caption')]
      .map((e) => e.textContent).filter((t) => t.startsWith(inicio));
    const semProducao = (container) => container.querySelector('.coef-sem-producao');
    const noRecorte = (uf, payload) => {
      window.exportCoefficient = (_, ufs) => (ufs ? payload : goodData());
      const out = render(<ViewExportCoef />);
      fireEvent.change(out.container.querySelector('.uf-picker'), { target: { value: uf } });
      return out.container;
    };
    const MESMO = 'o coeficiente desta UF é o mesmo que ela tem no recorte Brasil';

    // Castanha-do-pará in MG: 5 t produced in 1997, 41 t exported in 2017–2025, when MG
    // produced nothing. 0,0005% of the country's 936,1 mil t: below the floor, on the map too.
    function castanhaMG() {
      return {
        ...goodData(),
        states: ['MG'],
        sideTables: { pevs: ['289'], pam: [] },
        national: { coefPct: 825.58, production: 0.005, productionExtractive: 0.005,
          productionCrop: 0, exportV: 0.041279, ufs: 1 },
        byUf: [{ uf: 'MG', name: 'Minas Gerais', production: 0.005, productionExtractive: 0.005,
          productionCrop: 0, exportV: 0.041279, coefPct: 825.58, missing: [] }],
        timeseries: anos(1997, 2025).map((y) => ({ y, v: y === 1997 ? 0 : null })),
        window: { y0: 1997, y1: 2025 },
        incompleteYears: [],
        noOperationYears: anos(1997, 2016),
        countryProduction: 936.1,
        exportsWithoutProductionYears: anos(2017, 2025),
      };
    }

    it('a UF below the floor of the country reads "—" with the reason, as on the map', () => {
      const container = noRecorte('MG', castanhaMG());
      expect(valor(container, 'Coeficiente · MG')).toBe('—');
      expect(sub(container, 'Coeficiente · MG')).toBe(
        'acumulado 1997–2025 · produção pequena demais para a fração representar a UF');
      expect(valor(container, 'UF mais exportadora')).toBe('—');
      expect(sub(container, 'UF mais exportadora')).toBe('UF com produção pequena demais');
      // Out of the ranking, and named: the floor is the country's.
      expect(container.querySelectorAll('.pc-table tbody tr').length).toBe(0);
      const [nota] = captions(container, 'Fora do ranking por produção');
      // (The stubbed numBR of these tests writes a point; the screen writes "0,005".)
      expect(nota).toContain('MG (0.005 mil t)');
      expect(nota).toContain('0.01% da produção do país (0.094 mil t)');
      expect(nota).toMatch(/O coeficiente desta UF também fica sem número no indicador, como no mapa do recorte Brasil\.$/);
      // "The same as in Brasil" stays true: "—" in both.
      expect(container.querySelector('.coef-anos-pais').textContent).toContain(MESMO);
    });

    it('names the years in which the UF exported over a production of zero', () => {
      const container = noRecorte('MG', castanhaMG());
      expect(semProducao(container).textContent).toBe(
        'Exportação sem produção em 2017–2025: nesses anos esta UF exportou algum código do ' +
        'agrupamento, mas a produção que o IBGE publicou para ela é zero. Exportação dividida ' +
        'por produção zero não é coeficiente: esses anos ficam como lacuna no gráfico.');
    });

    it('a UF above the floor of the country keeps its figure, and nobody is named', () => {
      // Milho in PB: 1.671 mil t, 0,08% of the country's 1.997.669 mil t.
      const container = noRecorte('PB', {
        ...goodData(),
        states: ['PB'],
        national: { coefPct: 1.0437, production: 1671.059, productionExtractive: 0,
          productionCrop: 1671.059, exportV: 17.441, ufs: 1 },
        byUf: [{ uf: 'PB', name: 'Paraíba', production: 1671.059, productionExtractive: 0,
          productionCrop: 1671.059, exportV: 17.441, coefPct: 1.0437, missing: [] }],
        noOperationYears: [],
        countryProduction: 1997668.8,
        exportsWithoutProductionYears: [],
      });
      expect(valor(container, 'Coeficiente · PB')).toBe('1,0%');
      expect(valor(container, 'UF mais exportadora')).toBe('PB');
      expect(captions(container, 'Fora do ranking por produção')).toEqual([]);
      expect(semProducao(container)).toBeNull();
    });

    it('a 0% below the floor stays 0%: zero over any base is zero', () => {
      // Açaí in AL: 0,854 mil t, 0,006% of the country's 14.696 mil t, nothing exported.
      const container = noRecorte('AL', {
        ...goodData(),
        states: ['AL'],
        national: { coefPct: 0, production: 0.854, productionExtractive: 0.854,
          productionCrop: 0, exportV: 0, ufs: 1 },
        byUf: [{ uf: 'AL', name: 'Alagoas', production: 0.854, productionExtractive: 0.854,
          productionCrop: 0, exportV: 0, coefPct: 0, missing: [] }],
        noOperationYears: [2010, 2020],
        countryProduction: 14695.6,
      });
      expect(valor(container, 'Coeficiente · AL')).toBe('0,0%');
      const [nota] = captions(container, 'Fora do ranking por produção');
      expect(nota).toContain('As que não exportaram nada aparecem com 0');
      expect(nota).not.toContain('também fica sem número');
    });

    it('several UFs: the sum of their productions is weighed against the country\'s', () => {
      // Açaí in the Centro-Oeste, through the API: 0,403 mil t over 2018–2025 (MT), 1,6 t
      // exported (DF, which produced nothing): 0,39%, over 0,003% of the country's production.
      window.exportCoefficient = () => ({
        ...goodData(),
        states: ['DF', 'GO', 'MS', 'MT'],
        national: { coefPct: 0.39, production: 0.403, productionExtractive: 0.403,
          productionCrop: 0, exportV: 0.0016, ufs: 1 },
        byUf: [
          { uf: 'DF', name: 'Distrito Federal', production: 0, productionExtractive: 0,
            productionCrop: 0, exportV: 0.0016, coefPct: null, missing: [] },
          { uf: 'MT', name: 'Mato Grosso', production: 0.403, productionExtractive: 0.403,
            productionCrop: 0, exportV: 0, coefPct: 0, missing: [] },
        ],
        noOperationYears: [],
        countryProduction: 14695.6,
        exportsWithoutProductionYears: [2024],
      });
      const { container } = render(<ViewExportCoef />);
      expect(valor(container, 'Coeficiente nacional')).toBe('—');
      expect(sub(container, 'Coeficiente nacional')).toBe(
        'acumulado 2010–2020 · produção pequena demais para a fração representar o recorte');
      expect(sub(container, 'UF mais exportadora')).toBe(
        'nenhuma UF no ranking · todas com produção pequena demais');
      const [nota] = captions(container, 'Fora do ranking por produção');
      expect(nota).toMatch(/O coeficiente do recorte também fica sem número: a produção somada das UFs fica abaixo do mesmo piso\.$/);
      expect(semProducao(container).textContent).toBe(
        'Exportação sem produção em 2024: nesse ano as UFs do recorte exportaram algum código ' +
        'do agrupamento, mas a produção que o IBGE publicou para elas é zero. Exportação ' +
        'dividida por produção zero não é coeficiente: esse ano fica como lacuna no gráfico.');
    });

    it('a server from before the field weighs the recorte against its own production, as before', () => {
      const antigo = (({ countryProduction, exportsWithoutProductionYears, ...resto }) => resto)(
        castanhaMG());
      const container = noRecorte('MG', antigo);
      expect(valor(container, 'Coeficiente · MG')).toBe('825.6%');
      expect(valor(container, 'UF mais exportadora')).toBe('MG');
      expect(semProducao(container)).toBeNull();
    });

    it('"Brasil": the same floor, and the country\'s own gap named', () => {
      window.exportCoefficient = () => ({
        ...goodData(), countryProduction: 1234, exportsWithoutProductionYears: [2015],
      });
      const { container } = render(<ViewExportCoef />);
      expect(container.querySelectorAll('.pc-table tbody tr').length).toBe(2);
      expect(valor(container, 'Coeficiente nacional')).toBe('12,5%');
      expect(semProducao(container).textContent).toBe(
        'Exportação sem produção em 2015: nesse ano o país exportou algum código do ' +
        'agrupamento, mas a produção que o IBGE publicou para ele é zero. Exportação dividida ' +
        'por produção zero não é coeficiente: esse ano fica como lacuna no gráfico.');
    });
  });
});

// ── ViewMarketShare ──────────────────────────────────────────────────────────
describe('ViewMarketShare', () => {
  it('renders KPIs, the share timeseries and the by-commodity bar chart', () => {
    window.marketShare = () => ({
      series: [
        { y: 2010, share: 5, br: 1.2, world: 24 },
        { y: 2020, share: 8, br: 2.0, world: 25 },
      ],
      byProduct: [{ name: 'Açaí', share: 8 }, { name: 'Castanha', share: 3 }],
    });
    const { container } = render(<ViewMarketShare />);
    expect(container.querySelector('.line')).toBeTruthy();
    expect(container.querySelector('.bar')).toBeTruthy();
    expect(container.textContent).toContain('Participação atual');
    expect(container.textContent).toContain('Pico histórico');
    // Non-mass-gated picker → includes the basket + both commodities.
    const chips = [...container.querySelectorAll('.pp-chip')].map((c) => c.textContent);
    expect(chips).toContain('Todos os agrupamentos');
    expect(chips).toContain('Madeira em tora');
  });

  it('selecting a commodity re-queries marketShare', () => {
    const calls = [];
    window.marketShare = (code) => {
      calls.push(code);
      return { series: [{ y: 2020, share: 4, br: 1, world: 25 }], byProduct: [] };
    };
    const { container } = render(<ViewMarketShare />);
    const madeira = [...container.querySelectorAll('.pp-chip')].find((c) => c.textContent === 'Madeira em tora');
    fireEvent.click(madeira);
    expect(calls).toContain('madeira');
  });

  // A maximum of zeros is no maximum (v1.108.23). No agrupamento had a series of zeros on
  // 2026-11-28; the card follows the rule of every other "Pico histórico" anyway.
  const pico = (series) => {
    window.marketShare = () => ({ series, byProduct: [] });
    const card = render(<ViewMarketShare />).container.querySelector('.kpi[data-label="Pico histórico"]');
    return { value: card.querySelector('.kpi-value').textContent, sub: card.querySelector('.kpi-sub').textContent };
  };

  it('a share of zero in every year names no peak, and the card says why', () => {
    expect(pico([{ y: 2019, share: 0, br: 0, world: 20 }, { y: 2020, share: 0, br: 0, world: 22 }]))
      .toEqual({ value: '—', sub: 'nenhum ano acima de zero' });
  });

  it('the peak is the largest share, and a tie names the earliest year', () => {
    expect(pico([
      { y: 2018, share: 0, br: 0, world: 20 }, { y: 2019, share: 6, br: 1, world: 20 },
      { y: 2020, share: 6, br: 1, world: 20 }, { y: 2021, share: 2, br: 1, world: 20 },
    ])).toEqual({ value: '6.0%', sub: 'em 2019' });
  });

  // The screen's only dollar figures (v1.108.73): they carry the convention, and an absent value
  // is the bare dash, never "US$ — bi" (msUnit). Counter-proof: on main's view the first test
  // reads "US$ — bi" and the second has no "valores nominais".
  const exportacaoBr = (series) => {
    window.marketShare = () => ({ series, byProduct: [] });
    const card = render(<ViewMarketShare />).container.querySelector('.kpi[data-label="Exportação BR"]');
    return { value: card.querySelector('.kpi-value').textContent, sub: card.querySelector('.kpi-sub').textContent };
  };

  it('"Exportação BR" sem série é o travessão, sem "US$" nem "bi" em volta', () => {
    expect(exportacaoBr([])).toEqual({ value: '—', sub: 'mundo: — · valores nominais' });
  });

  it('"Exportação BR" diz que os dólares são nominais', () => {
    expect(exportacaoBr([{ y: 2023, share: 25.6, br: 85.45, world: 333.73 }]))
      .toEqual({ value: 'US$ 85.5 bi', sub: 'mundo: US$ 334 bi · valores nominais' });
  });

  // An agrupamento with no code on one side of the trade (v1.108.73): the server answers an empty
  // series, and the screen drew "—" and blank charts without saying why. Now it refuses with the
  // reason, as the Coeficiente de exportação does, and keeps the ranking of every agrupamento,
  // which does not depend on the one chosen. Counter-proof: on main's view the three refusal tests
  // find no refusal card (the KPIs of an empty screen are drawn instead); the fourth passes on both,
  // since it pins that nothing refuses without an explicit flag.
  const recusa = (entrada, escolhe = entrada.name) => {
    window.agrupamentoCatalog = () => [...CATALOG, entrada];
    window.marketShare = () => ({ series: [], byProduct: [{ name: 'Soja', share: 48.8 }] });
    const { container } = render(<ViewMarketShare />);
    const chip = [...container.querySelectorAll('.pp-chip')].find((c) => c.textContent === escolhe);
    fireEvent.click(chip);
    return container;
  };

  it('sem código no UN Comtrade, recusa e diz que falta o Sistema Harmonizado', () => {
    const c = recusa({ code: 'cupuacu', name: 'Cupuaçu', family: 'mass', hasCustoms: true, hasComtrade: false });
    const card = c.querySelector('.sem-lado-comercial');
    expect(card.querySelector('.sh-title').textContent).toBe('Indicador indisponível para esta seleção');
    expect(card.textContent).toContain('não tem código do Sistema Harmonizado (UN Comtrade) no cadastro de produtos, só da NCM (MDIC).');
    expect(card.textContent).toContain('Escolha um agrupamento com códigos nas duas fontes para ver a participação.');
    expect(c.querySelectorAll('.kpi')).toHaveLength(0);
    expect(c.querySelector('.line')).toBeNull();
    // The ranking of every agrupamento stays.
    expect(c.querySelector('.bar')).toBeTruthy();
  });

  it('sem código na NCM, recusa e diz que falta o MDIC', () => {
    const c = recusa({ code: 'x', name: 'Só SH', family: 'mass', hasCustoms: false, hasComtrade: true });
    expect(c.querySelector('.sem-lado-comercial').textContent)
      .toContain('não tem código da NCM (MDIC) no cadastro de produtos, só do Sistema Harmonizado (UN Comtrade).');
  });

  it('sem código de comércio exterior nenhum, nomeia as duas fontes', () => {
    const c = recusa({ code: 'cafe', name: 'Café', family: 'mass', hasCustoms: false, hasComtrade: false });
    expect(c.querySelector('.sem-lado-comercial').textContent)
      .toContain('não tem código de comércio exterior no cadastro de produtos: nenhum da NCM (MDIC) nem do Sistema Harmonizado (UN Comtrade).');
  });

  it('"Todos os agrupamentos" e uma entrada sem bandeira nunca recusam', () => {
    // An entry without the flags (the catalog's shape before v1.108.73, or one not loaded) says
    // nothing about the sides, so it does not refuse: only an explicit false does.
    const c = recusa({ code: 'sem_bandeira', name: 'Sem bandeira', family: 'mass' });
    expect(c.querySelector('.sem-lado-comercial')).toBeNull();
    expect(c.querySelector('.kpi[data-label="Exportação BR"]')).toBeTruthy();
    fireEvent.click([...c.querySelectorAll('.pp-chip')].find((b) => b.textContent === 'Todos os agrupamentos'));
    expect(c.querySelector('.sem-lado-comercial')).toBeNull();
  });
});

// ── ViewPriceSpread ──────────────────────────────────────────────────────────
describe('ViewPriceSpread', () => {
  function goodSpread() {
    return {
      incompatible: false,
      series: [
        { y: 2010, fob: 2.0, gate: 0.8, markup: 2.5, spread: 1.2 },
        { y: 2020, fob: 3.0, gate: 1.0, markup: 3.0, spread: 2.0 },
      ],
    };
  }

  it('renders the FOB/gate KPIs + the two price charts', () => {
    window.priceSpread = () => goodSpread();
    const { container } = render(<ViewPriceSpread />);
    expect(container.querySelector('.mlc')).toBeTruthy(); // FOB vs gate lines
    expect(container.querySelector('.line')).toBeTruthy(); // markup line
    expect(container.textContent).toContain('Preço FOB atual');
    expect(container.textContent).toContain('Multiplicador de preço');
    // Mass-only picker present + the UF scope picker.
    expect(container.querySelector('.uf-picker')).toBeTruthy();
  });

  it('an incompatible selection renders the honest refusal note', () => {
    window.priceSpread = () => ({ incompatible: true });
    const { container } = render(<ViewPriceSpread />);
    expect(container.textContent).toContain('Indicador indisponível para esta seleção');
    // Until 2026-12-12 this said "cesta mista" of an agrupamento, which is no basket.
    expect(container.textContent).toContain('A seleção atual inclui agrupamento de volume (m³) ou que '
      + 'mistura famílias de unidade. Escolha um agrupamento de massa para ver a diferença de preço.');
    expect(container.textContent).not.toMatch(/\bcesta\b/i);
    expect(container.querySelector('.mlc')).toBeFalsy();
    // The UF picker is still offered in the refusal state.
    expect(container.querySelector('.uf-picker')).toBeTruthy();
  });

  it('scoping by UF re-queries priceSpread with the state', () => {
    const calls = [];
    window.priceSpread = (code, states) => { calls.push(states); return goodSpread(); };
    const { container } = render(<ViewPriceSpread />);
    const uf = container.querySelector('.uf-picker');
    fireEvent.change(uf, { target: { value: 'PA' } });
    // After the change, the producer is re-invoked with ['PA'].
    expect(calls.some((s) => Array.isArray(s) && s[0] === 'PA')).toBe(true);
  });

  // v1.108.13: each price divides the value and the quantity of the same rows, and the share
  // of the value behind it travels with the point. Below window.PRICED_SHARE_MIN the screen
  // names it, by year and by side, as the Perfil do produto does.
  it('names the years whose price stands on part of the value, by side', () => {
    window.fmtPct = (n, d = 1) => (n == null ? '—' : (n * 100).toFixed(d).replace('.', ',') + '%');
    window.priceSpread = () => ({
      incompatible: false,
      series: [
        { y: 2010, fob: 2.0, gate: 0.8, markup: 2.5, spread: 1.2, fobPricedShare: 0.72, gatePricedShare: 1 },
        { y: 2015, fob: 2.5, gate: 0.9, markup: 2.8, spread: 1.6, fobPricedShare: 0.99, gatePricedShare: 0.97 },
        { y: 2020, fob: 3.0, gate: 1.0, markup: 3.0, spread: 2.0, fobPricedShare: 0.8, gatePricedShare: 0.85 },
      ],
    });
    const { container } = render(<ViewPriceSpread />);
    expect(container.textContent).toContain('Preço apoiado em parte do valor');
    expect(container.textContent).toContain('2010 (FOB 72,0%), 2020 (FOB 80,0% · porteira 85,0%)');
    expect(container.textContent).not.toContain('2015 (');
    const sub = (label) => container.querySelector(`[data-label="${label}"] .kpi-sub`).textContent;
    expect(sub('Preço FOB atual')).toBe('2020 · no porto · apoiado em 80,0% do valor');
    expect(sub('Preço na porteira')).toBe('na produção · apoiado em 85,0% do valor');
  });

  it('says nothing when every price stands on 90% or more of the value, or the share is unknown', () => {
    // goodSpread() has no share at all (a payload from before v1.108.13): `null < 0.9` is
    // true in JS, and pricedShareLow must not read an unknown share as a low one.
    for (const series of [
      goodSpread().series,
      goodSpread().series.map((d) => ({ ...d, fobPricedShare: 0.95, gatePricedShare: 0.9 })),
      // A share with no price is moot: the year has no price to qualify.
      [{ y: 2020, fob: 3.0, gate: null, markup: null, spread: null, fobPricedShare: 1, gatePricedShare: null }],
    ]) {
      window.priceSpread = () => ({ incompatible: false, series });
      const { container } = render(<ViewPriceSpread />);
      expect(container.textContent).not.toContain('apoiado em');
      cleanup();
    }
  });

  // v1.108.40: a UF's FOB price over a trickle of exports is a sample, not a price (soja PE
  // 2021: 2 kg, a multiplier of 372). The server takes the year out of the series and returns
  // it in `belowFloor`; the screen names every one, with its weight and the rule it failed.
  const floorNote = (belowFloor) => {
    window.priceSpread = () => ({ ...goodSpread(), belowFloor });
    const { container } = render(<ViewPriceSpread />);
    return [...container.querySelectorAll('p.caption')]
      .map((p) => p.textContent)
      .find((t) => t.startsWith('Fora da comparação por peso exportado')) ?? null;
  };

  it('names each year cut by the floor, heaviest first, with the rule the server applied', () => {
    expect(floorNote([
      { y: 2021, weightKg: 2, share: 0.00000002 },
      { y: 2022, weightKg: 359, share: 0.0000035 },
    ])).toBe(
      'Fora da comparação por peso exportado: 2022 (359 kg), 2021 (2 kg). '
      + 'Cada um fica abaixo de 0.1% do peso que o Brasil exportou do agrupamento no ano e de '
      + '100 t no total — exportação pequena demais para o preço FOB representar a UF. '
      + 'Esses anos saem do gráfico e dos indicadores.',
    );
  });

  it('truncates the weight: 99.959 kg is not "100 t" beside a rule that says below 100 t', () => {
    expect(floorNote([{ y: 2019, weightKg: 99959, share: 0.0002 }]))
      .toMatch(/^Fora da comparação por peso exportado: 2019 \(99\.9 t\)\./);
    cleanup();
    expect(floorNote([{ y: 2019, weightKg: 999.9, share: 0.0002 }]))
      .toMatch(/^Fora da comparação por peso exportado: 2019 \(999 kg\)\./);
    cleanup();
    expect(floorNote([{ y: 2019, weightKg: 1000, share: 0.0002 }]))
      .toMatch(/^Fora da comparação por peso exportado: 2019 \(1 t\)\./);
  });

  it('says nothing when no year was cut, or the payload predates the floor', () => {
    expect(floorNote([])).toBeNull();
    cleanup();
    expect(floorNote(undefined)).toBeNull();
  });

  // Soja CE, measured in production (2026-12-04): the floor takes all nine years, from 75 to
  // 870 kg, and the series comes back empty. An empty chart must not read as "the source has
  // nothing": the chart gets no point, the KPIs say "—", the note names every year with its
  // weight and says they left the chart, and nothing on the screen claims "sem dados".
  it('when the floor takes every year, the empty chart is explained by the note, never by "sem dados"', () => {
    const ce = [
      [2008, 75], [2018, 80], [2019, 209], [2020, 802], [2021, 240],
      [2022, 310], [2023, 754], [2024, 870], [2025, 679],
    ].map(([y, weightKg]) => ({ y, weightKg, share: 1e-8 }));
    const desenhado = [];
    const original = window.MultiLineChart;
    window.MultiLineChart = ({ series }) => {
      desenhado.push(series);
      return <div className="mlc" />;
    };
    try {
      window.priceSpread = () => ({ incompatible: false, series: [], belowFloor: ce });
      const { container } = render(<ViewPriceSpread />);
      expect(desenhado.at(-1).map((s) => s.data.length)).toEqual([0, 0]);
      const valor = (label) => container.querySelector(`[data-label="${label}"] .kpi-value`).textContent;
      for (const label of ['Preço FOB atual', 'Preço na porteira', 'Multiplicador de preço', 'Diferença de preço']) {
        expect(valor(label)).toBe('—');
      }
      const nota = [...container.querySelectorAll('p.caption')]
        .map((p) => p.textContent)
        .find((t) => t.startsWith('Fora da comparação por peso exportado'));
      expect(nota).toMatch(
        /^Fora da comparação por peso exportado: 2024 \(870 kg\), 2020 \(802 kg\), 2023 \(754 kg\), 2025 \(679 kg\), 2022 \(310 kg\), 2021 \(240 kg\), 2019 \(209 kg\), 2018 \(80 kg\), 2008 \(75 kg\)\. /,
      );
      expect(nota).toContain('Esses anos saem do gráfico e dos indicadores.');
      expect(container.textContent).not.toMatch(/sem dados|nenhum dado/i);
    } finally {
      window.MultiLineChart = original;
    }
  });
});

// ── ViewMirror ──────────────────────────────────────────────────────────────
describe('ViewMirror', () => {
  it('renders the three-source lines + the divergence chart and KPIs', () => {
    window.tradeMirror = () => ({
      series: [
        { y: 2010, mdic: 1.0, comtrade: 1.1, partners: 1.2 },
        { y: 2020, mdic: 2.0, comtrade: 2.1, partners: 2.3 },
      ],
      discrepancy: [{ y: 2010, v: 9 }, { y: 2020, v: 5 }],
    });
    const { container } = render(<ViewMirror />);
    expect(container.querySelector('.mlc')).toBeTruthy();   // 3-source overlay
    expect(container.querySelector('.line')).toBeTruthy();  // divergence
    expect(container.textContent).toContain('Divergência média');
    expect(container.textContent).toContain('Exportação MDIC');
    // Window KPI derived from the real series (2010–2020).
    expect(container.textContent).toContain('2010–2020');
  });

  it('"Maior reporte" CONTA os anos em vez de afirmar uma tendência fixa', () => {
    // It was the literal string "Parceiros" with the sub "tendem a registrar mais que a
    // origem" — asserted as if measured on THIS selection. The tendency exists (measured in
    // production 2026-09-08: partners report more in 18 of the 26 years), but the recent
    // years beside the card contradicted it: in 2022, 2023 and 2024 they reported LESS.
    window.tradeMirror = () => ({
      series: [
        { y: 2021, mdic: 54.1, comtrade: 54.1, partners: 60.6 },  // parceiros +
        { y: 2022, mdic: 75.3, comtrade: 75.3, partners: 74.2 },  // parceiros −
        { y: 2023, mdic: 82.8, comtrade: 82.8, partners: 81.0 },  // parceiros −
      ],
      discrepancy: [{ y: 2021, v: 0 }],
    });
    const { container } = render(<ViewMirror />);
    const card = container.querySelector('.kpi[data-label="Maior reporte"]');
    expect(card.querySelector('.kpi-value').textContent).toBe('MDIC · SECEX');
    expect(card.querySelector('.kpi-sub').textContent).toContain('2 de 3 anos');
  });

  it('e diz "Parceiros" quando são eles que reportam mais', () => {
    window.tradeMirror = () => ({
      series: [
        { y: 2019, mdic: 1.0, comtrade: 1.0, partners: 1.5 },
        { y: 2020, mdic: 2.0, comtrade: 2.0, partners: 2.5 },
        { y: 2021, mdic: 3.0, comtrade: 3.0, partners: 2.0 },
      ],
      discrepancy: [{ y: 2019, v: 1 }],
    });
    const { container } = render(<ViewMirror />);
    const card = container.querySelector('.kpi[data-label="Maior reporte"]');
    expect(card.querySelector('.kpi-value').textContent).toBe('Parceiros');
    expect(card.querySelector('.kpi-sub').textContent).toContain('2 de 3 anos');
  });

  it('anos SEM linha de parceiros não entram na contagem', () => {
    // The latest year comes with `partners: null` since v1.64.0 — partners
    // lag 1–2 years and the line would fall as if trade had shrunk.
    window.tradeMirror = () => ({
      series: [
        { y: 2024, mdic: 64.0, comtrade: 64.0, partners: 63.7 },
        { y: 2025, mdic: 63.2, comtrade: 63.2, partners: null },
      ],
      discrepancy: [{ y: 2024, v: 0 }],
    });
    const { container } = render(<ViewMirror />);
    const card = container.querySelector('.kpi[data-label="Maior reporte"]');
    expect(card.querySelector('.kpi-sub').textContent).toContain('de 1 anos');
  });

  it('an empty discrepancy series does not divide-by-zero (avgDisc guard)', () => {
    window.tradeMirror = () => ({
      series: [{ y: 2020, mdic: 2.0, comtrade: 2.1, partners: 2.3 }],
      discrepancy: [],
    });
    const { container } = render(<ViewMirror />);
    // Renders the window fallback safely.
    expect(container.textContent).toContain('Divergência média');
  });

  it('an empty mirror series renders the "Exportação MDIC" KPI without leaking "undefined"', () => {
    // Reachable payload: an agrupamento with no Comtrade-mirror rows → series: [].
    // The KPI year-sub must fall back to the em dash, never the literal "undefined".
    window.tradeMirror = () => ({ series: [], discrepancy: [] });
    const { container } = render(<ViewMirror />);
    expect(container.textContent).toContain('Exportação MDIC');
    expect(container.textContent).not.toContain('undefined');
  });

  it('"Exportação MDIC" sem série é o travessão, sem "US$" nem "bi" em volta (v1.108.73)', () => {
    window.tradeMirror = () => ({ series: [], discrepancy: [] });
    const card = render(<ViewMirror />).container.querySelector('.kpi[data-label="Exportação MDIC"]');
    expect(card.querySelector('.kpi-value').textContent).toBe('—');
  });

  it('sem código no UN Comtrade, recusa com o motivo em vez de desenhar o espelho vazio (v1.108.73)', () => {
    // Açaí and cupuaçu, measured on prod 2026-12-21: COMEX codes, no HS code, an empty mirror.
    // Counter-proof: on main's view no refusal card is drawn, and the empty KPIs are.
    window.agrupamentoCatalog = () => [
      ...CATALOG, { code: 'cupuacu', name: 'Cupuaçu', family: 'mass', hasCustoms: true, hasComtrade: false },
    ];
    window.tradeMirror = () => ({ series: [], discrepancy: [] });
    const { container } = render(<ViewMirror />);
    fireEvent.click([...container.querySelectorAll('.pp-chip')].find((c) => c.textContent === 'Cupuaçu'));
    const card = container.querySelector('.sem-lado-comercial');
    expect(card.querySelector('.sh-title').textContent).toBe('Comparação indisponível para esta seleção');
    expect(card.textContent).toContain('O espelho compara a exportação brasileira declarada ao MDIC com a registrada no UN Comtrade, e precisa dos dois lados.');
    expect(card.textContent).toContain('para ver o espelho.');
    expect(container.querySelectorAll('.kpi')).toHaveLength(0);
    expect(container.querySelector('.mlc')).toBeNull();
  });
});

// ── The selection main.jsx holds (v1.108.64) ─────────────────────────────────────────────────
// Until v1.108.64 each view kept its agrupamento (and UF) in a state of its own, out of reach of
// the link and of the detailed reference: "Disponível em" reopened the view at its default, and the
// reference described another screen. The app now passes `pick` and `onPick` (main.jsx through
// MainScreen): the view draws the pick, reports a choice through onPick without keeping a copy,
// and reads through window.crossAnalysis.read, the call the reference makes.
//
// Counter-proof: against main's ViewsMultiSource.jsx every test here fails (the view ignores
// `pick` and never calls `onPick`), except the last one, which pins the default that only moved
// (into window.crossAnalysis.effective) and passes on both.
describe('the selection main.jsx holds (v1.108.64)', () => {
  // Castanha is the first mass agrupamento with an NCM; Açaí comes first alphabetically.
  const CATALOGO = [
    { code: 'acai', name: 'Açaí', family: 'mass', hasCustoms: false },
    { code: 'castanha', name: 'Castanha-do-pará', family: 'mass', hasCustoms: true },
    { code: 'madeira', name: 'Madeira em tora', family: 'volume', hasCustoms: true },
  ];
  const DADOS = {
    cross_export_coef: () => ({
      incompatible: false, national: { coefPct: 10, production: 100 }, byUf: [],
      timeseries: [{ y: 2010, v: 8 }, { y: 2020, v: 12 }], window: { y0: 2010, y1: 2020 },
      incompleteYears: [], sideTables: { pevs: ['289'], pam: ['5457'] },
    }),
    cross_market_share: () => ({ series: [{ y: 2020, share: 4, br: 1, world: 25 }], byProduct: [] }),
    cross_price_spread: () => ({
      incompatible: false, series: [{ y: 2020, fob: 3, gate: 1, markup: 3, spread: 2 }],
    }),
    cross_mirror: () => ({
      series: [{ y: 2020, mdic: 2, comtrade: 2.1, partners: 2.3 }], discrepancy: [{ y: 2020, v: 5 }],
    }),
  };
  const PRODUTOR = {
    cross_export_coef: 'exportCoefficient', cross_market_share: 'marketShare',
    cross_price_spread: 'priceSpread', cross_mirror: 'tradeMirror',
  };
  const VISTAS = Object.keys(PRODUTOR);
  const COM_UF = ['cross_export_coef', 'cross_price_spread'];
  const vista = (view) => ({
    cross_export_coef: ViewExportCoef, cross_market_share: ViewMarketShare,
    cross_price_spread: ViewPriceSpread, cross_mirror: ViewMirror,
  })[view];
  const chip = (container, nome) => [...container.querySelectorAll('.pp-chip')].find((c) => c.textContent === nome);
  const ligado = (container) => container.querySelector('.pp-chip.on').textContent;

  let chamadas;
  beforeEach(() => {
    window.agrupamentoCatalog = () => CATALOGO;
    chamadas = {};
    for (const view of VISTAS) {
      chamadas[view] = [];
      window[PRODUTOR[view]] = (...args) => { chamadas[view].push(args); return DADOS[view](); };
    }
  });

  it.each(VISTAS)('%s draws the selection it is given', (view) => {
    const V = vista(view);
    const uf = COM_UF.includes(view) ? 'PA' : '';
    const { container } = render(<V pick={{ view, ag: 'acai', uf }} onPick={vi.fn()} />);
    expect(chamadas[view].at(-1)).toEqual(uf ? ['acai', ['PA']] : ['acai']);
    expect(ligado(container)).toBe('Açaí');
    if (uf) expect(container.querySelector('.uf-picker').value).toBe('PA');
  });

  it.each(VISTAS)('%s reports a chosen agrupamento through onPick and keeps no copy of its own', (view) => {
    const V = vista(view);
    const onPick = vi.fn();
    const pick = { view, ag: 'acai', uf: '' };
    const { container, rerender } = render(<V pick={pick} onPick={onPick} />);
    fireEvent.click(chip(container, 'Castanha-do-pará'));
    expect(onPick).toHaveBeenCalledWith({ ag: 'castanha' });
    // Until the app answers with a new selection, the screen draws the one it was given.
    rerender(<V pick={pick} onPick={onPick} />);
    expect(ligado(container)).toBe('Açaí');
    expect(chamadas[view].at(-1)[0]).toBe('acai');
  });

  it.each(COM_UF)('%s reports a chosen UF through onPick', (view) => {
    const V = vista(view);
    const onPick = vi.fn();
    const { container } = render(<V pick={null} onPick={onPick} />);
    fireEvent.change(container.querySelector('.uf-picker'), { target: { value: 'PA' } });
    expect(onPick).toHaveBeenCalledWith({ uf: 'PA' });
  });

  it.each(VISTAS)('%s and its detailed reference make the same read', (view) => {
    const V = vista(view);
    const pick = { view, ag: 'acai', uf: COM_UF.includes(view) ? 'PA' : '' };
    render(<V pick={pick} onPick={vi.fn()} />);
    const daTela = chamadas[view].at(-1);
    window.crossAnalysis.reference(view, pick);
    expect(chamadas[view].at(-1)).toEqual(daTela);
  });

  it.each(COM_UF)('%s opens on the first agrupamento it can compute, not the first in alphabetical order', (view) => {
    const V = vista(view);
    const { container } = render(<V />);
    expect(chamadas[view].at(-1)).toEqual(['castanha', undefined]);
    expect(ligado(container)).toBe('Castanha-do-pará');
  });
});
