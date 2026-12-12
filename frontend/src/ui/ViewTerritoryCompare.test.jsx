// ViewTerritoryCompare.test.jsx — the screen of "Comparativo entre territórios".
//
// The data rules are pinned in territoryCompare.test.js; this file pins what the reader
// sees and does: choosing places at any level, the notes that keep a mixed comparison
// honest (scale, and one line containing another), the share of the country, and the
// banco that has no município grain saying so.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';

import './territoryCompare.js';

// Pará and Amazonas are Norte; São Paulo is Sudeste. Growth differs on purpose, so the
// index mode has something to show.
const UF_ROWS = [
  { year: 2019, uf: 'PA', value: 100, q_mass: 10 },
  { year: 2019, uf: 'AM', value: 20, q_mass: 2 },
  { year: 2019, uf: 'SP', value: 100, q_mass: 30 },
  { year: 2020, uf: 'PA', value: 200, q_mass: 20 },
  { year: 2020, uf: 'AM', value: 30, q_mass: 3 },
  { year: 2020, uf: 'SP', value: 150, q_mass: 35 },
  { year: 2021, uf: 'PA', value: 300, q_mass: 30 },
  { year: 2021, uf: 'AM', value: 40, q_mass: 4 },
  { year: 2021, uf: 'SP', value: 200, q_mass: 40 },
];
const MESH = [
  { cityCode: 1501402, cityName: 'Belém', uf: 'PA', region: 'N' },
  { cityCode: 2211001, cityName: 'Teresina', uf: 'PI', region: 'NE' },
];

let charts;
const BELEM_ROWS = [{ year: 2021, cityCode: '1501402', uf: 'PA', value: 30, q_mass: 3 }];

// The município loaders return their read's STATE (v1.108.1), and so does the basket's UF
// cube (v1.108.2). `mesh`/`muniRows`/`basketRows` null = still on its way;
// `meshError`/`muniError`/`basketError` = every retry failed.
function stub({ geoLevel = 'municipio', families = ['mass'], mesh = MESH, meshError = null,
  muniRows = BELEM_ROWS, muniError = null, basketRows = null, basketError = null } = {}) {
  charts = [];
  const products = families.map((f, i) => ({ code: `p${i}`, family: f }));
  window.dataStore = { get: () => ({ ufYearly: UF_ROWS, products }) };
  window.applyFilters = () => ({ yearStart: 2019, yearEnd: 2021 });
  window.geoLevelFor = () => geoLevel;
  window.geoMeshState = () => (meshError
    ? { municipios: null, loading: false, loadError: meshError }
    : { municipios: mesh, loading: mesh == null, loadError: null });
  window.geoMesh = () => window.geoMeshState().municipios;
  window.municipioYearly = () => (muniError
    ? { rows: null, priceBase: null, loading: false, loadError: muniError }
    : { rows: muniRows, priceBase: null, loading: muniRows == null, loadError: null });
  window.LoadErrorNote = ({ error }) => (error ? <div className="load-err" role="alert">{String(error)}</div> : null);
  window.geoYearly = () => (basketError
    ? { rows: null, priceBase: null, loading: false, loadError: basketError }
    : { rows: basketRows, priceBase: null, loading: basketRows == null, loadError: null });
  window.DEFAULT_CONVENTIONS = { currency: 'BRL', correction: 'Nominal' };
  window.CURRENCY_FX = { BRL: { symbol: 'R$' } };
  window.formatValue = (v) => (v == null ? '—' : `R$ ${v}`);
  window.formatMassQty = (v) => (v == null ? '—' : `${v} mil t`);
  window.formatVolumeQty = (v) => (v == null ? '—' : `${v} mi m³`);
  window.formatCountQty = (v) => (v == null ? '—' : `${v} mi un`);
  window.SectionHeader = ({ overline, title, action }) => (
    <div className="sh"><span className="sh-overline">{overline}</span>
      <span className="sh-title">{title}</span>{action}</div>
  );
  window.MultiLineChart = ({ series, label }) => {
    charts.push({ series, label });
    return <div className="mlc" data-label={label} />;
  };
}

// The same controlled loop main.jsx runs: the view proposes, the parent keeps. What the
// view proposes is recorded in the setter (an event), never during render.
let lastState;
function Harness({ initial = {}, database = 'ibge_pevs', summary = {} }) {
  const [st, setSt] = React.useState(initial);
  const keep = (next) => { lastState = next; setSt(next); };
  return (
    <window.ViewTerritoryCompare territoryCompare={st} setTerritoryCompare={keep}
                                 database={database} summary={summary}
                                 conventions={{ currency: 'BRL', correction: 'Nominal' }} />
  );
}

const chips = (c) => [...c.querySelectorAll('.tc-sel-chip')].map((n) => n.firstChild.nextSibling.textContent.trim());
const overlines = (c) => [...c.querySelectorAll('.sh-overline')].map((n) => n.textContent);
const notes = (c) => [...c.querySelectorAll('.tc-note')].map((n) => n.textContent.replace(/\s+/g, ' ').trim());
const button = (c, text) => [...c.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
const lastChart = () => charts[charts.length - 1];

beforeEach(async () => {
  await import('./ViewTerritoryCompare.jsx');
  stub();
  lastState = undefined;   // nothing proposed yet
});

afterEach(() => {
  cleanup();
  for (const k of ['dataStore', 'applyFilters', 'geoLevelFor', 'geoMesh', 'geoMeshState', 'municipioYearly',
    'geoYearly', 'SectionHeader', 'MultiLineChart', 'LoadErrorNote']) delete window[k];
});

describe('ViewTerritoryCompare — choosing the places', () => {
  it('opens on the three largest states, without writing a choice nobody made', () => {
    const { container } = render(<Harness />);
    expect(chips(container)).toEqual(['Pará', 'São Paulo', 'Amazonas']);
    expect(overlines(container)[0]).toBe('Territórios · 3 de 8');
    // Shown, not stored: the URL keeps no `tc` until the researcher changes something.
    expect(lastState).toBeUndefined();
  });

  it('adds a região beside the states, and the mixed comparison explains itself', () => {
    const { container } = render(<Harness />);
    fireEvent.click(button(container, 'Norte'));
    expect(lastState.items).toEqual([
      { level: 'uf', code: 'PA' }, { level: 'uf', code: 'SP' }, { level: 'uf', code: 'AM' },
      { level: 'regiao', code: 'N' },
    ]);
    const n = notes(container);
    expect(n.some((t) => t.includes('mistura níveis diferentes'))).toBe(true);
    // Pará's line is PART of Norte's, and the reader is told so.
    expect(n).toContain('Pará está dentro de Norte: a linha de Norte já inclui a de Pará.');
    expect(n).toContain('Amazonas está dentro de Norte: a linha de Norte já inclui a de Amazonas.');
  });

  it('adds a state from the list and a município from the search, accent-insensitive', () => {
    const { container } = render(<Harness initial={{ items: [] }} />);
    fireEvent.change(container.querySelector('#tc-uf'), { target: { value: 'SP' } });
    const input = container.querySelector('#tc-muni');
    fireEvent.change(input, { target: { value: 'belem' } });
    fireEvent.click(button(container, 'Belém (PA)'));
    expect(lastState.items).toEqual([{ level: 'uf', code: 'SP' }, { level: 'municipio', code: '1501402' }]);
    expect(input.value).toBe('');                  // the search clears after a pick
    expect(chips(container)).toEqual(['São Paulo', 'Belém (PA)']);
  });

  it('says so when no município matches, and waits for three letters before searching', () => {
    const { container } = render(<Harness initial={{ items: [] }} />);
    const input = container.querySelector('#tc-muni');
    fireEvent.change(input, { target: { value: 'be' } });
    expect(container.querySelector('.tc-matches')).toBeNull();
    fireEvent.change(input, { target: { value: 'xyzw' } });
    expect(container.textContent).toContain('Nenhum município com esse nome.');
  });

  it('removes one place, and clears all into an explicit empty choice', () => {
    const { container } = render(<Harness />);
    fireEvent.click(container.querySelector('[aria-label="Remover São Paulo"]'));
    expect(chips(container)).toEqual(['Pará', 'Amazonas']);
    fireEvent.click(button(container, 'Limpar'));
    expect(lastState.items).toEqual([]);           // emptied on purpose, not "no choice yet"
    expect(container.textContent).toContain('Nenhum território escolhido');
    expect(container.querySelector('.mlc')).toBeNull();
  });

  it('stops adding at the limit of eight', () => {
    const eight = ['PA', 'AM', 'SP', 'RJ', 'MG', 'BA', 'PR', 'RS'].map((code) => ({ level: 'uf', code }));
    const { container } = render(<Harness initial={{ items: eight }} />);
    expect(container.querySelector('#tc-uf').disabled).toBe(true);
    expect(container.querySelector('#tc-muni').disabled).toBe(true);
    fireEvent.click(button(container, 'Norte'));
    expect(lastState).toBeUndefined();               // a ninth is not even proposed
    expect(chips(container)).toHaveLength(8);
  });

  it('a banco without município grain says so instead of offering a search', () => {
    stub({ geoLevel: 'uf' });
    const { container } = render(<Harness initial={{ items: [{ level: 'uf', code: 'PA' }, { level: 'municipio', code: '1501402' }] }} />);
    expect(container.querySelector('#tc-muni')).toBeNull();
    expect(container.textContent).toContain('Este banco não tem dados por município.');
    // A município arriving from an old link is named, not silently dropped or zeroed.
    expect(container.textContent).toContain('sem dado por município neste banco');
  });
});

describe('ViewTerritoryCompare — the numbers', () => {
  it('index mode rebases every line to 100 in the common first year', () => {
    const { container } = render(<Harness />);
    fireEvent.click(button(container, 'Índice (base 100)'));
    expect(lastState.mode).toBe('index');
    const chart = lastChart();
    expect(chart.series.map((s) => s.data[0].v)).toEqual([100, 100, 100]);
    expect(chart.series[0].data.map((p) => p.v)).toEqual([100, 200, 300]);   // Pará
    expect(overlines(container)).toContain('Índice · base 100 em 2019');
    // The scale note is about absolute values, so it leaves with them.
    fireEvent.click(button(container, 'Norte'));
    expect(notes(container).some((t) => t.includes('mistura níveis diferentes'))).toBe(false);
  });

  it('the table gives the latest year, the growth and the share of the whole country', () => {
    const { container } = render(<Harness initial={{ items: [{ level: 'uf', code: 'PA' }, { level: 'regiao', code: 'N' }] }} />);
    const head = [...container.querySelectorAll('.pc-table th')].map((t) => t.textContent);
    expect(head).toContain('Em 2021');
    const rows = [...container.querySelectorAll('.pc-table tbody tr')]
      .map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent));
    // Pará: 300 of the country's 540 in 2021. Norte: (300 + 40) of 540.
    expect(rows[0][0]).toBe('Pará');
    expect(rows[0][5]).toBe('55,6%');
    expect(rows[1][0]).toBe('Norte');
    expect(rows[1][5]).toBe('63%');
    expect(rows[0][2]).toBe('R$ 300000000');   // the cube's millions, scaled back to units
  });

  // A place with no row in the last year has no number there, and so no change and no
  // share. Read as 0, it said "caiu 100%" about a year IBGE never published for it.
  it('a place with no row in the latest year has no number, change or share there', () => {
    const products = [{ code: 'p0', family: 'mass' }];
    window.dataStore = { get: () => ({
      ufYearly: UF_ROWS.filter((r) => !(r.uf === 'AM' && r.year === 2021)), products }) };
    const { container } = render(<Harness initial={{ items: [{ level: 'uf', code: 'PA' }, { level: 'uf', code: 'AM' }] }} />);
    const rows = [...container.querySelectorAll('.pc-table tbody tr')]
      .map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent));
    expect(rows[1]).toEqual(['Amazonas', 'estado', '—', '—', '—', '—']);
    expect(rows[0].slice(2)).toEqual(['R$ 300000000', '+200%', '+73,2%', '60%']);   // Pará measures
    expect(lastChart().series[1].data.map((p) => p.v)).toEqual([20, 30, null]);
  });

  it('offers only the quantity families the basket carries, in the cube units', () => {
    const { container } = render(<Harness />);
    expect(button(container, 'Quantidade (massa)')).toBeTruthy();
    expect(button(container, 'Quantidade (volume)')).toBeUndefined();   // tonnes and m³ never sum
    fireEvent.click(button(container, 'Quantidade (massa)'));
    expect(lastState.metric).toBe('mass');
    expect(lastChart().label).toBe('mil t');
    expect(overlines(container)).toContain('Quantidade (massa) · mil t');
  });

  it('in nominal R$ across a currency reform, every base-year measure starts in the current currency', () => {
    // Measured on PEVS before this rule: "+3.265.734.304.470% desde 1986", a ratio
    // between cruzados and reais. The fixture puts a reform in 2020.
    window.dataStore = { get: () => ({ ufYearly: UF_ROWS, products: [{ code: 'p0', family: 'mass' }],
      valueEraBreaks: [2020] }) };
    const { container } = render(<Harness initial={{ items: [{ level: 'uf', code: 'PA' }], mode: 'index' }} />);
    expect(overlines(container)).toContain('Índice · base 100 em 2020');
    expect(lastChart().series[0].data).toEqual([{ y: 2020, v: 100 }, { y: 2021, v: 150 }]);
    expect([...container.querySelectorAll('.pc-table th')].map((t) => t.textContent))
      .toContain('Variação acumulada (desde 2020)');
    expect(notes(container).some((t) => t.includes('os anos antes de 2020 estão em outra moeda'))).toBe(true);

    // Tonnes have no currency: the same reform leaves the quantity untouched.
    fireEvent.click(button(container, 'Quantidade (massa)'));
    expect(overlines(container)).toContain('Índice · base 100 em 2019');
    expect(notes(container).some((t) => t.includes('outra moeda'))).toBe(false);
  });

  it('marks a partial latest year and says the comparison is not direct', () => {
    // A monthly banco in September: 2021 covers 8 months. The numbers keep the window
    // (the Overview's rule); the screen marks the year instead of hiding it.
    window.dataStore.meta = () => ({ latest: { yearComplete: false, completeYear: 2020, monthsInLatestYear: 8 } });
    const { container } = render(<Harness initial={{ items: [{ level: 'uf', code: 'PA' }] }} />);
    expect([...container.querySelectorAll('.pc-table th')].map((t) => t.textContent)).toContain('Em 2021 (parcial)');
    expect(notes(container).some((t) => t.startsWith('2021 (parcial): o ano mais recente cobre apenas 8 meses.'))).toBe(true);
  });

  it('a complete latest year carries no mark', () => {
    window.dataStore.meta = () => ({ latest: { yearComplete: true, completeYear: 2021 } });
    const { container } = render(<Harness initial={{ items: [{ level: 'uf', code: 'PA' }] }} />);
    expect([...container.querySelectorAll('.pc-table th')].map((t) => t.textContent)).toContain('Em 2021');
    expect(notes(container).some((t) => t.includes('(parcial)'))).toBe(false);
  });

  it('asks for two places before a correlation', () => {
    const { container } = render(<Harness initial={{ items: [{ level: 'uf', code: 'PA' }] }} />);
    expect(container.textContent).toContain('Escolha ao menos 2 territórios para calcular a correlação.');
  });
});

// ── Carregando, falhou ou vazio: três respostas diferentes (v1.108.1) ────────────────────
// Until v1.108.1 a failed município read came back null like a pending one: its legend
// said "carregando…" for good, and a failed mesh left the search silently empty.
describe('ViewTerritoryCompare — a município read loading, failed or empty', () => {
  const PA_BELEM = { items: [{ level: 'uf', code: 'PA' }, { level: 'municipio', code: '1501402' }] };
  const legend = (c) => c.querySelector('.pc-legend').textContent;

  it('a failed município is named as failed, left out of the chart, and the card says why', () => {
    stub({ muniError: 'HTTP 503' });
    const { container } = render(<Harness initial={PA_BELEM} />);
    expect(legend(container)).toContain('Belém (PA) · não foi possível carregar');
    expect(legend(container)).not.toContain('carregando');
    expect(container.querySelector('.load-err')).not.toBeNull();
    expect(lastChart().series.map((s) => s.name)).toEqual(['Pará']); // the place that loaded stays
  });

  it('a município on its way says "carregando…", with no failure note', () => {
    stub({ muniRows: null });
    const { container } = render(<Harness initial={PA_BELEM} />);
    expect(legend(container)).toContain('Belém (PA) · carregando…');
    expect(container.querySelector('.load-err')).toBeNull();
  });

  // A year with no row is a year with no data (territoryCompare.test.js), so a município with
  // no row in the whole window has nothing to draw. It used to be a line at 0.
  it('a município with no row in the period says so, neither loading nor failed', () => {
    stub({ muniRows: [] });
    const { container } = render(<Harness initial={PA_BELEM} />);
    expect(legend(container)).not.toMatch(/carregando|não foi possível/);
    expect(legend(container)).toContain('Belém (PA) · sem dado no período');
    expect(legend(container)).not.toContain('Pará · sem dado');
    expect(lastChart().series[1].data.map((p) => p.v)).toEqual([null, null, null]);
  });

  it('a failed IBGE mesh disables the search and says why', () => {
    stub({ meshError: 'HTTP 503' });
    const { container } = render(<Harness initial={{ items: [] }} />);
    const input = container.querySelector('#tc-muni');
    expect(input.disabled).toBe(true);
    expect(input.placeholder).toBe('Lista de municípios indisponível');
    expect(container.textContent).toContain('Não foi possível carregar a lista de municípios do IBGE');
    expect(container.textContent).not.toContain('Carregando a lista de municípios');
  });

  // The default selection is picked from the UF grid; under a narrowed basket that grid is
  // the basket's own cube. Until v1.108.2 a failed cube read as loading forever, and the
  // empty default said "Nenhum território escolhido" — blaming the researcher for a read.
  it('a failed basket grid says so, instead of "nenhum território escolhido"', () => {
    stub({ families: ['mass', 'mass'], basketError: 'HTTP 503' });
    const { container } = render(<Harness summary={{ basket: ['p0'] }} />);
    expect(container.querySelector('.load-err').textContent).toBe('HTTP 503');
    expect(container.textContent).not.toContain('Nenhum território escolhido');
    expect(container.textContent).not.toContain('Carregando os estados');
  });

  it('a basket grid on its way says it is loading', () => {
    stub({ families: ['mass', 'mass'] });           // basketRows null → on its way
    const { container } = render(<Harness summary={{ basket: ['p0'] }} />);
    expect(container.textContent).toContain('Carregando os estados para a comparação inicial…');
    expect(container.textContent).not.toContain('Nenhum território escolhido');
    expect(container.querySelector('.load-err')).toBeNull();
  });

  it('a state chosen under a failed basket grid is named as failed, never "carregando"', () => {
    stub({ families: ['mass', 'mass'], basketError: 'HTTP 503' });
    const { container } = render(
      <Harness initial={{ items: [{ level: 'uf', code: 'PA' }] }} summary={{ basket: ['p0'] }} />,
    );
    expect(legend(container)).toContain('Pará · não foi possível carregar');
    expect(legend(container)).not.toContain('carregando');
  });

  it('a mesh on its way answers a search with "carregando", never with "nenhum município"', () => {
    stub({ mesh: null });
    const { container } = render(<Harness initial={{ items: [] }} />);
    fireEvent.change(container.querySelector('#tc-muni'), { target: { value: 'belem' } });
    expect(container.textContent).toContain('Carregando a lista de municípios…');
    expect(container.textContent).not.toContain('Nenhum município com esse nome.');
  });
});

// ── A window of one year (v1.108.25) ─────────────────────────────────────────────────────────
// With the window on one year the base year is the last, and a `|| 1` made up a one-year span:
// the table read "+0%" and "+0,0%", a stability nobody measured. accumPct, cagrPct and
// fmtSigned are the real ones here (seriesUtils.js and data.js, from vitest.setup.js).
describe('ViewTerritoryCompare — a window of one year (v1.108.25)', () => {
  const firstRow = (c) => [...c.querySelector('.pc-table tbody tr').querySelectorAll('td')].map((td) => td.textContent);

  it('the two growth columns have no number, and the note says why', () => {
    window.applyFilters = () => ({ yearStart: 2021, yearEnd: 2021 });
    const { container } = render(<Harness initial={{ items: [{ level: 'uf', code: 'PA' }] }} />);
    const [, , valor, accum, cagr] = firstRow(container);
    expect(valor).toBe('R$ 300000000');
    expect(accum).toBe('—');
    expect(cagr).toBe('—');
    expect(notes(container)).toContain('2021 é o único ano da série na janela: a variação acumulada e '
      + 'o crescimento médio ao ano medem a mudança entre dois anos, e não há um segundo ano para comparar.');
  });

  it('control: with two years the columns measure, and there is no note', () => {
    window.applyFilters = () => ({ yearStart: 2020, yearEnd: 2021 });
    const { container } = render(<Harness initial={{ items: [{ level: 'uf', code: 'PA' }] }} />);
    const [, , , accum, cagr] = firstRow(container);
    expect(accum).toBe('+50%'); // Pará: 200 → 300
    expect(cagr).toBe('+50,0%');
    expect(notes(container).some((t) => t.includes('único ano'))).toBe(false);
  });
});

// ── Nothing to draw: a sentence, never an empty axis ──────────────────────────────────────────
// Read on the screen (PAM, 2003–2012): two municípios installed after the window drew an empty
// frame with an axis from -1 to 4 R$ milhões that measured nothing. Lines at 0 used to hide the
// case. The product profile puts a sentence where its chart would be, and this screen does the same.
describe('ViewTerritoryCompare — nothing to draw', () => {
  const BELEM_TERESINA = [{ level: 'municipio', code: '1501402' }, { level: 'municipio', code: '2211001' }];
  const PA_BELEM = [{ level: 'uf', code: 'PA' }, { level: 'municipio', code: '1501402' }];
  const frases = (c) => [...c.querySelectorAll('.tc-no-chart')].map((n) => n.textContent);
  const legend = (c) => c.querySelector('.pc-legend');
  const rows = (c) => [...c.querySelectorAll('.pc-table tbody tr')]
    .map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent));

  it('no place has data in the period: one sentence in place of the chart and of its legend', () => {
    stub({ muniRows: [] });
    const { container } = render(<Harness initial={{ items: BELEM_TERESINA }} />);
    expect(container.querySelector('.mlc')).toBeNull();
    expect(frases(container)).toEqual(['Nenhum ano de 2019–2021 tem dados dos territórios escolhidos.']);
    // The legend would say it again beside each name, with dots for lines that do not exist.
    expect(legend(container)).toBeNull();
    expect(container.textContent).not.toContain('sem dado no período');
    // The table keeps a row per place, with no number in it.
    expect(rows(container)).toEqual([
      ['Belém (PA)', 'município', '—', '—', '—', '—'],
      ['Teresina (PI)', 'município', '—', '—', '—', '—'],
    ]);
  });

  it('one place names it, as the product profile names its product', () => {
    stub({ muniRows: [] });
    const { container } = render(<Harness initial={{ items: [{ level: 'municipio', code: '1501402' }] }} />);
    expect(frases(container)).toEqual(['Nenhum ano de 2019–2021 tem dados de Belém (PA).']);
  });

  it('in the index too, no data comes before no base', () => {
    stub({ muniRows: [] });
    const { container } = render(<Harness initial={{ items: BELEM_TERESINA, mode: 'index' }} />);
    expect(container.querySelector('.mlc')).toBeNull();
    expect(frases(container)).toEqual(['Nenhum ano de 2019–2021 tem dados dos territórios escolhidos.']);
  });

  it('a correction that reaches no year of the period: the sentence names the convention', () => {
    // PAM under IPCA in 1974–1979: the rows are there, the corrected value is not, and the note at
    // the top of the screen (ValueGapNote, over the same `valueGap`) says which index reaches
    // those years. "Sem dados" would contradict it.
    window.dataStore = { get: () => ({
      ufYearly: UF_ROWS.map((r) => ({ ...r, value: null })),
      products: [{ code: 'p0', family: 'mass' }],
      valueGap: { years: [2019, 2020, 2021] },
    }) };
    const { container } = render(<Harness initial={{ items: [{ level: 'uf', code: 'PA' }, { level: 'uf', code: 'SP' }] }} />);
    expect(container.querySelector('.mlc')).toBeNull();
    expect(frases(container)).toEqual(['Nenhum ano de 2019–2021 tem valor nesta convenção.']);
    // The tonnage is there, and on its metric the same places draw.
    fireEvent.click(button(container, 'Quantidade (massa)'));
    expect(container.querySelector('.mlc')).not.toBeNull();
    expect(frases(container)).toEqual([]);
  });

  // The product comparison's rule (ViewProductCompare): an item with nothing in the window
  // leaves the base year. Here it stayed in, and one município with no row blanked the index
  // and the two growth columns of every other place.
  it('a place with no data leaves the base year: the others keep their index and their growth', () => {
    stub({ muniRows: [] });
    const { container } = render(<Harness initial={{ items: PA_BELEM, mode: 'index' }} />);
    expect(overlines(container)).toContain('Índice · base 100 em 2019');
    expect(lastChart().series[0].data.map((p) => p.v)).toEqual([100, 200, 300]);    // Pará
    expect(lastChart().series[1].data.map((p) => p.v)).toEqual([null, null, null]); // Belém
    expect(rows(container)[0].slice(3, 5)).toEqual(['+200%', '+73,2%']);            // Pará, 2019 → 2021
    expect(rows(container)[1].slice(2)).toEqual(['—', '—', '—', '—']);
    expect(legend(container).textContent).toContain('Belém (PA) · sem dado no período');
  });

  it('index mode with no year where the places above zero meet: a sentence naming them', () => {
    // Pará is above zero only in 2019, Amazonas only in 2021: each has a base of its own and
    // none in common. São Paulo, at zero in every year, takes no part in the search, so the
    // sentence names the two that do, never "every place".
    const valor = { PA: { 2019: 100, 2020: 0, 2021: 0 }, AM: { 2019: 0, 2020: 0, 2021: 40 }, SP: {} };
    window.dataStore = { get: () => ({
      ufYearly: UF_ROWS.map((r) => ({ ...r, value: valor[r.uf][r.year] ?? 0 })),
      products: [{ code: 'p0', family: 'mass' }],
    }) };
    const { container } = render(<Harness initial={{ items: [{ level: 'uf', code: 'PA' }, { level: 'uf', code: 'AM' },
      { level: 'uf', code: 'SP' }], mode: 'index' }} />);
    expect(container.querySelector('.mlc')).toBeNull();
    expect(frases(container)).toEqual(['Nenhum ano de 2019–2021 serve de base 100: o índice precisa de '
      + 'um ano em que Pará e Amazonas estejam acima de zero ao mesmo tempo.']);
    // Every place was measured, so the legend stays, and gives São Paulo its reason.
    expect(legend(container).textContent).toBe('ParáAmazonasSão Paulo · nenhum ano acima de zero');
    fireEvent.click(button(container, 'Valores'));
    expect(container.querySelector('.mlc')).not.toBeNull();
    expect(frases(container)).toEqual([]);
  });

  it('a place that failed to load: no chart and no sentence, since nobody knows its data', () => {
    // Rio de Janeiro has no row in the fixture; Belém's read failed.
    stub({ muniError: 'HTTP 503' });
    const { container } = render(<Harness initial={{ items: [{ level: 'uf', code: 'RJ' }, { level: 'municipio', code: '1501402' }] }} />);
    expect(container.querySelector('.mlc')).toBeNull();
    expect(frases(container)).toEqual([]);
    expect(container.querySelector('.load-err')).not.toBeNull();
    expect(legend(container).textContent).toContain('Rio de Janeiro · sem dado no período');
    expect(legend(container).textContent).toContain('Belém (PA) · não foi possível carregar');
  });
});

// ── A place at zero in every year: out of the base, named with its reason ───────────────────────
// SIDRA publishes a zeroed row where a place does not produce: castanha de caju is 0 in every year
// of 2015–2024 in 16 UFs (measured on prod). Kept in the base search, such a place left every other
// place without its index (the base sentence took the chart's place) and, in Valores, without its
// two growth columns, with no word on why.
describe('ViewTerritoryCompare — a place at zero in every year', () => {
  const PA_AM = [{ level: 'uf', code: 'PA' }, { level: 'uf', code: 'AM' }];
  const frases = (c) => [...c.querySelectorAll('.tc-no-chart')].map((n) => n.textContent);
  const legend = (c) => c.querySelector('.pc-legend').textContent;
  const rows = (c) => [...c.querySelectorAll('.pc-table tbody tr')]
    .map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent));
  const zeroNote = (c) => [...c.querySelectorAll('p.caption')].map((n) => n.textContent.replace(/\s+/g, ' ').trim())
    .filter((t) => t.startsWith('Nenhum ano acima de zero'));
  // Amazonas's value in each year (the other places keep the fixture's); its tonnage stays.
  const amazonas = (valores, extra = {}) => {
    window.dataStore = { get: () => ({
      ufYearly: UF_ROWS.map((r) => (r.uf === 'AM' ? { ...r, value: valores[r.year] } : r)),
      products: [{ code: 'p0', family: 'mass' }],
      ...extra,
    }) };
  };

  it('in Valores, the others keep their growth, and the table says why the zero place has none', () => {
    amazonas({ 2019: 0, 2020: 0, 2021: 0 });
    const { container } = render(<Harness initial={{ items: PA_AM }} />);
    // The zeros are a measurement, drawn at 0.
    expect(lastChart().series.map((s) => s.data.map((p) => p.v))).toEqual([[100, 200, 300], [0, 0, 0]]);
    expect([...container.querySelectorAll('.pc-table th')].map((t) => t.textContent))
      .toContain('Variação acumulada (desde 2019)');
    // Pará measures from 2019; Amazonas has its value and its share, and no change to measure.
    expect(rows(container)).toEqual([
      ['Pará', 'estado', 'R$ 300000000', '+200%', '+73,2%', '60%'],
      ['Amazonas', 'estado', 'R$ 0', '—', '—', '0%'],
    ]);
    expect(legend(container)).toBe('ParáAmazonas · nenhum ano acima de zero');
    expect(zeroNote(container)).toEqual(['Nenhum ano acima de zero na janela: Amazonas. De zero a zero não há '
      + 'variação a medir, por isso ele fica fora do índice, da variação acumulada, do crescimento médio e da correlação.']);
    // Its correlation has no number either; Pará's own diagonal is '—' as always.
    const corr = [...container.querySelectorAll('.pc-corr tbody tr')]
      .map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent));
    expect(corr).toEqual([['—', '—'], ['—', '—']]);

    // Control: the zero is the value's. Its tonnage is above zero, and on that metric nothing is said.
    fireEvent.click(button(container, 'Quantidade (massa)'));
    expect(legend(container)).toBe('ParáAmazonas');
    expect(zeroNote(container)).toEqual([]);
    expect(rows(container)[1].slice(3, 5)).toEqual(['+100%', '+41,4%']);   // Amazonas, 2 → 4 mil t
  });

  it.each([
    ['zeros in every year', { 2019: 0, 2020: 0, 2021: 0 }],
    ['zeros and a gap', { 2019: 0, 2020: null, 2021: 0 }],
  ])('in the index, %s: the others keep their base, and the zero place is named', (_caso, valores) => {
    amazonas(valores);
    const { container } = render(<Harness initial={{ items: PA_AM, mode: 'index' }} />);
    expect(overlines(container)).toContain('Índice · base 100 em 2019');
    expect(frases(container)).toEqual([]);
    expect(lastChart().series[0].data.map((p) => p.v)).toEqual([100, 200, 300]);    // Pará
    expect(lastChart().series[1].data.map((p) => p.v)).toEqual([null, null, null]); // Amazonas: no line
    expect(legend(container)).toBe('ParáAmazonas · nenhum ano acima de zero');
    expect(zeroNote(container)).toHaveLength(1);
  });

  it('every place at zero: in the index a sentence about the base; in Valores the zeros are drawn', () => {
    window.dataStore = { get: () => ({
      ufYearly: UF_ROWS.map((r) => (r.uf === 'PA' ? r : { ...r, value: 0 })),
      products: [{ code: 'p0', family: 'mass' }],
    }) };
    const { container } = render(<Harness initial={{ items: [{ level: 'uf', code: 'AM' }, { level: 'uf', code: 'SP' }],
      mode: 'index' }} />);
    expect(container.querySelector('.mlc')).toBeNull();
    expect(frases(container)).toEqual(['Nenhum ano de 2019–2021 serve de base 100: o índice precisa de um ano acima de zero.']);
    // The legend gives each place its reason; the sentence does not repeat it.
    expect(legend(container)).toBe('Amazonas · nenhum ano acima de zeroSão Paulo · nenhum ano acima de zero');
    expect(zeroNote(container)).toEqual(['Nenhum ano acima de zero na janela: Amazonas, São Paulo. De zero a zero não há '
      + 'variação a medir, por isso eles ficam fora do índice, da variação acumulada, do crescimento médio e da correlação.']);
    fireEvent.click(button(container, 'Valores'));
    expect(lastChart().series.map((s) => s.data.map((p) => p.v))).toEqual([[0, 0, 0], [0, 0, 0]]);
    expect(frases(container)).toEqual([]);
  });

  it('a place still on its way: no sentence about the base, since its data are not known', () => {
    stub({ muniRows: null });
    window.dataStore = { get: () => ({
      ufYearly: UF_ROWS.map((r) => (r.uf === 'SP' ? { ...r, value: 0 } : r)),
      products: [{ code: 'p0', family: 'mass' }],
    }) };
    const { container } = render(<Harness initial={{ items: [{ level: 'uf', code: 'SP' }, { level: 'municipio', code: '1501402' }],
      mode: 'index' }} />);
    expect(container.querySelector('.mlc')).toBeNull();
    expect(frases(container)).toEqual([]);
    expect(legend(container)).toBe('São Paulo · nenhum ano acima de zeroBelém (PA) · carregando…');
  });

  it('in nominal R$ across a reform, a place at zero since the cut says since when', () => {
    // A reform in 2020: Amazonas had a value in 2019, in the old currency, and none above zero since.
    amazonas({ 2019: 20, 2020: 0, 2021: 0 }, { valueEraBreaks: [2020] });
    const { container } = render(<Harness initial={{ items: PA_AM, mode: 'index' }} />);
    expect(overlines(container)).toContain('Índice · base 100 em 2020');
    expect(lastChart().series[0].data).toEqual([{ y: 2020, v: 100 }, { y: 2021, v: 150 }]);   // Pará
    expect(legend(container)).toBe('ParáAmazonas · nenhum ano acima de zero desde 2020');
    expect(zeroNote(container)).toEqual(['Nenhum ano acima de zero desde 2020: Amazonas. De zero a zero não há '
      + 'variação a medir, por isso ele fica fora do índice, da variação acumulada, do crescimento médio e da correlação.']);
  });
});

// ── A place with figures in the window and none since the currency cut ─────────────────────────
// Roraima beside Mato Grosso, PAM soja, 1985–1993, nominal R$ (read on the screen, 2026-12-06):
// Roraima has zeros in 1985–1992 and no row in 1993, the one year of the cruzeiro real in that
// window. It was neither "sem dado no período" (it has zeros) nor at zero (it has nothing since
// 1993), so it stayed in the base search with no year to offer: Mato Grosso, with soja in each
// of the nine years, read "—" with no note, and the index's sentence named Roraima among the
// places that had to be above zero in 1993. Here: a reform in 2021, the last year, and Amazonas
// with zeros in 2019–2020 and no row in 2021.
describe('ViewTerritoryCompare — a place with no data since the currency cut', () => {
  const PA_AM = [{ level: 'uf', code: 'PA' }, { level: 'uf', code: 'AM' }];
  const frases = (c) => [...c.querySelectorAll('.tc-no-chart')].map((n) => n.textContent);
  const legend = (c) => c.querySelector('.pc-legend').textContent;
  const rows = (c) => [...c.querySelectorAll('.pc-table tbody tr')]
    .map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent));
  const heads = (c) => [...c.querySelectorAll('.pc-table th')].map((t) => t.textContent);
  const SEGUNDO_ANO = ': a variação acumulada e o crescimento médio ao ano medem a mudança entre dois anos, '
    + 'e não há um segundo ano para comparar.';
  // Amazonas's value in each year it has a row; a year left out of `valores` has no row at all.
  const amazonas = (valores, breaks) => {
    window.dataStore = { get: () => ({
      ufYearly: UF_ROWS.filter((r) => r.uf !== 'AM' || r.year in valores)
        .map((r) => (r.uf === 'AM' ? { ...r, value: valores[r.year] } : r)),
      products: [{ code: 'p0', family: 'mass' }],
      valueEraBreaks: breaks,
    }) };
  };

  it('in Valores, it leaves the base search: the other place gets its base, and the legend says since when', () => {
    amazonas({ 2019: 0, 2020: 0 }, [2021]);
    const { container } = render(<Harness initial={{ items: PA_AM }} />);
    // The values draw every year, the old currency's too: Amazonas's zeros, then the gap.
    expect(lastChart().series.map((s) => s.data.map((p) => p.v))).toEqual([[100, 200, 300], [0, 0, null]]);
    expect(legend(container)).toBe('ParáAmazonas · sem dado desde 2021');
    // The base is 2021, the one year of the current currency, and the header names it.
    expect(heads(container)).toContain('Variação acumulada (desde 2021)');
    expect(rows(container)).toEqual([
      ['Pará', 'estado', 'R$ 300000000', '—', '—', '60%'],
      ['Amazonas', 'estado', '—', '—', '—', '—'],
    ]);
    // Pará's two "—" have their reason, in the words of its cause.
    expect(notes(container)).toContain(`2021 é o único ano da janela na moeda atual${SEGUNDO_ANO}`);
  });

  it('in the index, the other place is indexed from the cut, and no sentence blames the place without data', () => {
    amazonas({ 2019: 0, 2020: 0 }, [2021]);
    const { container } = render(<Harness initial={{ items: PA_AM, mode: 'index' }} />);
    expect(overlines(container)).toContain('Índice · base 100 em 2021');
    expect(frases(container)).toEqual([]);
    expect(lastChart().series[0].data).toEqual([{ y: 2021, v: 100 }]);    // Pará
    expect(lastChart().series[1].data).toEqual([{ y: 2021, v: null }]);   // Amazonas: no line
    expect(legend(container)).toBe('ParáAmazonas · sem dado desde 2021');
  });

  it('above zero only before the cut: its line stays in Valores, and the other place measures from the cut', () => {
    amazonas({ 2019: 20 }, [2020]);
    const { container } = render(<Harness initial={{ items: PA_AM }} />);
    expect(lastChart().series[1].data.map((p) => p.v)).toEqual([20, null, null]);   // Amazonas
    expect(legend(container)).toBe('ParáAmazonas · sem dado desde 2020');
    expect(heads(container)).toContain('Variação acumulada (desde 2020)');
    expect(rows(container)[0].slice(3, 5)).toEqual(['+50%', '+50,0%']);   // Pará, 200 → 300
    expect(rows(container)[1].slice(2)).toEqual(['—', '—', '—', '—']);
    // The base is not the last year: nothing to say about a second year.
    expect(notes(container).filter((t) => t.includes('segundo ano'))).toEqual([]);
  });

  it('every place without a base since the cut, in one year: "O ano de 2021", and no place named as if it had one', () => {
    // Pará at zero in 2021, Amazonas with no row there. The sentence used to name Amazonas alone,
    // as "um ano em que Amazonas estejam acima de zero ao mesmo tempo", over "Nenhum ano de 2021".
    window.dataStore = { get: () => ({
      ufYearly: UF_ROWS.filter((r) => !(r.uf === 'AM' && r.year === 2021))
        .map((r) => (r.uf === 'PA' && r.year === 2021 ? { ...r, value: 0 } : r)),
      products: [{ code: 'p0', family: 'mass' }],
      valueEraBreaks: [2021],
    }) };
    const { container } = render(<Harness initial={{ items: PA_AM, mode: 'index' }} />);
    expect(frases(container)).toEqual(['O ano de 2021 não serve de base 100: o índice precisa de um ano acima de zero.']);
    expect(legend(container)).toBe('Pará · nenhum ano acima de zero desde 2021Amazonas · sem dado desde 2021');
  });

  it('a base in the last year because the places meet only there: the note says so, never "único ano"', () => {
    // Paraíso das Águas (MS) beside Mato Grosso do Sul, PAM, 2005–2013 (measured on prod): the
    // município was installed in 2013, so the base is 2013, the last of a window of nine years.
    amazonas({ 2021: 40 });
    const { container } = render(<Harness initial={{ items: PA_AM }} />);
    expect(heads(container)).toContain('Variação acumulada (desde 2021)');
    expect(notes(container)).toContain('2021 é o primeiro ano em que Pará e Amazonas estão acima de zero ao mesmo '
      + `tempo, e o último da janela${SEGUNDO_ANO}`);
    expect(notes(container).filter((t) => t.includes('único ano'))).toEqual([]);
  });

  it('a window of one year with no data: "O ano de 2021 não tem dados", never "Nenhum ano de 2021"', () => {
    stub({ muniRows: [] });
    window.applyFilters = () => ({ yearStart: 2021, yearEnd: 2021 });
    const { container } = render(<Harness initial={{ items: [{ level: 'municipio', code: '1501402' }] }} />);
    expect(frases(container)).toEqual(['O ano de 2021 não tem dados de Belém (PA).']);
  });

  it('a window of one year with no value in the convention: "O ano de 2021 não tem valor nesta convenção"', () => {
    window.applyFilters = () => ({ yearStart: 2021, yearEnd: 2021 });
    window.dataStore = { get: () => ({
      ufYearly: UF_ROWS.filter((r) => r.year === 2021).map((r) => ({ ...r, value: null })),
      products: [{ code: 'p0', family: 'mass' }],
      valueGap: { years: [2021] },
    }) };
    const { container } = render(<Harness initial={{ items: PA_AM }} />);
    expect(frases(container)).toEqual(['O ano de 2021 não tem valor nesta convenção.']);
  });
});

// COMEX's single zero rule (data contract §3.9): a year with no row of the place, inside the period
// of the products, is a point the rule wrote at 0 (territoryCompare.yearly `noRow`). The note under
// the chart says why it is a zero and not a gap, and only when there is one.
describe('ViewTerritoryCompare — the zero of the single rule of COMEX', () => {
  const ZERO = 'Um ano sem registro do território, entre o primeiro e o último ano em que os '
    + 'produtos escolhidos aparecem na fonte, conta como zero: a fonte registra toda operação.';

  it('names the zero a year without a row became, and says nothing when there is none', () => {
    const rows = UF_ROWS.map((r) => (r.year === 2020 && r.uf === 'AM'
      ? { ...r, value: 0, q_mass: 0, rows: 0, noRow: true, guardedOrigins: [] } : r));
    window.dataStore = { get: () => ({ ufYearly: rows, products: [{ code: 'p0', family: 'mass' }] }) };
    const { container } = render(<Harness database="mdic_comex" />);
    expect(notes(container)).toContain(ZERO);
    cleanup();
    stub();
    const { container: semZero } = render(<Harness database="mdic_comex" />);
    expect(notes(semZero)).not.toContain(ZERO);
  });
});
