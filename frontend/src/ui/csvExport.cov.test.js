// csvExport.cov.test.js — coverage for csvExport.js, the "Exportar CSV" builder.
// csvExport.js is a side-effect IIFE that registers window.canExportView,
// window.exportActiveTableCSV. It depends on a handful of registry globals
// (applyFilters, applyConv, DEFAULT_CONVENTIONS, viewById, bancoById) which we
// STUB directly — the same pattern the View tests use — so we can drive every
// per-view buildRows branch deterministically and assert the emitted CSV text.
//
// To capture the download payload without a real browser, we intercept the
// global Blob constructor (the module does `new Blob([csv], …)`) and stub
// URL.createObjectURL / a.click(), so each export records its CSV string.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The REAL recorte formatter, registered on window exactly as main.jsx loads it —
// stubbing it would let the test and the product disagree about what the file says.
import './geoDrill.js';
// The recorte names the municípios the data covers, by dataFilters' own rule
// (window.municipiosDoRecorte, v1.108.39). Each test still stubs window.applyFilters.
import './dataFilters.js';
import './filtersSchema.js';
import './territoryCompare.js';
// The REAL phrase of the `correcao_monetaria` column (v1.105.0): the index and its economy
// (MetricConventions.correctionChip), the month (MonetaryNotes.precosDe) and the snapshot's
// base (seriesUtils.priceBaseFor). The per-test stubs below override what these also define.
import './MonetaryNotes.jsx';
import './seriesUtils.js';
import './MetricConventions.jsx';
// The REAL resolver behind the filter strip (v1.108.38): the per-product file names UN COMTRADE's
// reporter with it, so the test reads the same chip the screen shows.
import './chipFmt.js';
import './scopeChips.js';
// The REAL geography text (v1.108.61): a whole region goes by its name in the file as on the
// filter, and the UFs go as the ABNT citation writes them (filterSummary.ufsLongText).
import './filterSummary.js';
// The REAL industrialization scale (v1.108.38), the editor's own registry, which filtersSchema.
// nivelOptionsFor reads: the files name a level with the label the filter offers. The level column
// appears only for a banco listed in window.BANCOS, which one describe below sets and no other.
import '../data/enrichment.js';

// ── Capture harness for the download() side-effect ───────────────────────────
let lastCsv;
let lastDownloadName;
let RealBlob;

function installDownloadCapture() {
  lastCsv = undefined;
  lastDownloadName = undefined;
  RealBlob = global.Blob;
  // Record the CSV text passed to new Blob([...]) so we can assert on it.
  global.Blob = class {
    constructor(parts) {
      lastCsv = (parts || []).join('');
      // `size` because prepareTableCSV measures the REAL file with `new Blob([csv]).size` in order to
      // show the size in the confirmation; without it this would come out `undefined` in the test.
      this.size = lastCsv.length;
    }
  };
  window.URL.createObjectURL = vi.fn(() => 'blob:mock');
  window.URL.revokeObjectURL = vi.fn();
  // Capture the filename off the synthetic <a download> click.
  const origCreate = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation((tag) => {
    const el = origCreate(tag);
    if (tag === 'a') {
      el.click = () => {
        lastDownloadName = el.download;
      };
    }
    return el;
  });
}

// ── Registry stubs (DEFAULT_CONVENTIONS shape mirrors MetricConventions.jsx) ──
const CONV = { currency: 'BRL', correction: 'IPCA', units: { mass: 't', volume: 'm³' }, autoScale: false };

// The last column of every file that carries a value (v1.105.0): what the number IS. CONV is
// R$ · IPCA and no snapshot names a month in these tests, so the phrase is the one that names
// none. The comma makes the CSV quote the cell.
const CORRECAO = 'IPCA · Brasil, a preços do mês mais recente do índice';
const CORRECAO_CSV = `"${CORRECAO}"`;

const PRODUCTS = [
  { code: 'P1', name: 'Açaí', family: 'mass' },
  { code: 'P2', name: 'Madeira', family: 'volume' },
  // A count is named by its `unit_native` (what the API serves): the CSV's `unidade` column
  // says what ONE unit of the `quantidade` is — a head, an egg, a fruit.
  { code: 'P3', name: 'Bovino', family: 'count', unit_native: 'Cabeças' },
  { code: 'P4', name: 'Ovos de galinha', family: 'count', unit_native: 'Mil dúzias' },
  { code: 'P5', name: 'Abacaxi', family: 'count', unit_native: 'Mil frutos' },
  { code: 'P6', name: 'Contagem sem unidade', family: 'count' },
  { code: 'P9', name: 'Sem família' }, // no family → no unit and no family name (v1.108.14)
];

function stubRegistry(filtered) {
  window.DEFAULT_CONVENTIONS = CONV;
  window.applyConv = (v) => v; // identity (BRL→BRL, factor 1)
  window.applyFilters = () => filtered;
  // live banco with a short label
  window.bancoById = () => ({ id: 'ibge_pevs', short: 'IBGE PEVS', status: 'live' });
  window.viewById = (id) => ({ id, exportable: id !== 'docs' });
}

beforeEach(async () => {
  vi.restoreAllMocks();
  installDownloadCapture();
  // Importing registers the window.* functions (cached after first import, which
  // is fine — the closures read the live window stubs we set per-test). The module
  // binding itself is unused — the tests call the registered window.* helpers.
  await import('./csvExport.js');
});

afterEach(() => {
  global.Blob = RealBlob;
  vi.restoreAllMocks();
  // ViewGeography mirrors its local scope/município rows here (CONF-4) only while
  // mounted; a test that sets them without cleanup would otherwise leak into the
  // NEXT test, silently steering its 'geo' export through the wrong branch.
  delete window.geoExportScope;
  delete window.geoExportMunis;
  delete window.geoExportMuniRead;
});

// ── canExportView ────────────────────────────────────────────────────────────
describe('canExportView', () => {
  it('true when the view registry entry is exportable', () => {
    window.viewById = () => ({ exportable: true });
    expect(window.canExportView('overview')).toBe(true);
  });
  it('false when the entry omits the flag (or is missing)', () => {
    window.viewById = () => ({ exportable: false });
    expect(window.canExportView('fluxos')).toBe(false);
    window.viewById = () => null;
    expect(window.canExportView('nope')).toBe(false);
  });
});

// ── exportActiveTableCSV: guard branches ─────────────────────────────────────
describe('exportActiveTableCSV — guards (no download)', () => {
  it('warns and returns when banco is not live', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubRegistry({ ts: [], products: PRODUCTS });
    window.bancoById = () => ({ short: 'SEFAZ', status: 'pending' });
    window.exportActiveTableCSV({ view: 'overview', summary: {}, database: 'sefaz_nf' });
    expect(warn).toHaveBeenCalled();
    expect(lastCsv).toBeUndefined(); // nothing written
  });

  it('warns and returns when banco is missing entirely', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubRegistry({ ts: [], products: PRODUCTS });
    window.bancoById = () => null;
    window.exportActiveTableCSV({ view: 'overview', summary: {}, database: 'x' });
    expect(warn).toHaveBeenCalled();
    expect(lastCsv).toBeUndefined();
  });

  it('warns and returns when the built rows are empty', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubRegistry({ ts: [], products: PRODUCTS }); // overview with empty ts → 0 rows
    window.exportActiveTableCSV({ view: 'overview', summary: {}, database: 'ibge_pevs' });
    expect(warn).toHaveBeenCalledWith('[csv] nothing to export for view', 'overview');
    expect(lastCsv).toBeUndefined();
  });

  it('warns and returns for an unknown view (buildRows default → null)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubRegistry({ ts: [], products: PRODUCTS });
    window.exportActiveTableCSV({ view: 'mystery_view', summary: {}, database: 'ibge_pevs' });
    expect(warn).toHaveBeenCalled();
    expect(lastCsv).toBeUndefined();
  });
});

// ── prepareTableCSV: assembles WITHOUT downloading, and baixar() writes what was assembled ──
describe('prepareTableCSV — o descritor que a janela de confirmação mostra', () => {
  const FILTRADO = {
    products: PRODUCTS,
    ts: [
      { y: 2020, v: 1.5, q_mass: 10, q_vol: 2 },
      { y: 2021, v: 2.0, q_mass: 12, q_vol: 3 },
    ],
  };

  it('MONTA sem baixar — o clique não pode gravar nada por si', () => {
    stubRegistry(FILTRADO);
    const p = window.prepareTableCSV({ view: 'overview', summary: {}, database: 'ibge_pevs' });
    expect(p.erro).toBe(false);
    // What signals "gravou" is the click on the <a download>, not the Blob: `prepareTableCSV`
    // builds a Blob on purpose, just to measure the real size the window shows.
    expect(lastDownloadName, 'preparar não pode gravar arquivo').toBeUndefined();
    expect(p.bytes).toBe(lastCsv.length);   // and the size is that of the assembled file
  });

  it('descreve o que SERÁ gravado: linhas, colunas, banco e nome do arquivo', () => {
    stubRegistry(FILTRADO);
    const p = window.prepareTableCSV({ view: 'overview', summary: {}, database: 'ibge_pevs' });
    expect(p.linhas).toBe(2);                                   // one per year in `ts`
    // abrangencia_geografica: whose the series is (v1.108.38), as in the per-product file; and
    // tabela_sidra, the half of PEVS the series reads, as in the grid files.
    expect(p.colunas).toEqual(['ano', 'valor_BRL', 'qtd_massa_t', 'qtd_volume_m3',
      'abrangencia_geografica', 'tabela_sidra', 'correcao_monetaria']);
    expect(p.banco).toBe('IBGE PEVS');
    expect(p.assunto).toMatch(/Série anual agregada/);
    expect(p.arquivo).toBe('ibge_pevs_serie_agregada_2020-2021.csv');
  });

  // ── the period in the NAME comes from the data, not from the intent ─────────────────────────────────
  it('o período no nome é o do ARQUIVO, mesmo sem filtro de período', () => {
    // Before, the name came out "…_completo.csv" while the chip said "1986–2024" — consistent, but
    // side by side in the confirmation window it reads as a contradiction. The anchor is the `ano` column
    // of the file itself: it is the only one that cannot disagree with the content.
    stubRegistry(FILTRADO);                                       // ts: 2020 e 2021
    const p = window.prepareTableCSV({ view: 'overview', summary: {}, database: 'ibge_pevs' });
    p.baixar();
    const anos = lastCsv.replace('\uFEFF', '').split('\n').slice(1).map((l) => l.split(';')[0]);
    expect(anos).toEqual(['2020', '2021']);                       // what the file contains
    expect(lastDownloadName).toContain('2020-2021');              // e o que o nome diz
    expect(lastDownloadName).not.toContain('completo');
  });

  it('um único ano no arquivo vira um ano só no nome, não "2024-2024"', () => {
    stubRegistry({ products: PRODUCTS, ts: [{ y: 2024, v: 1, q_mass: 1, q_vol: 1 }] });
    const p = window.prepareTableCSV({ view: 'overview', summary: {}, database: 'ibge_pevs' });
    expect(p.arquivo).toBe('ibge_pevs_serie_agregada_2024.csv');
  });

  it('sem coluna `ano` (qualidade), cai no período do filtro — e nunca no travessão', () => {
    // The screen's chip uses "–" (en dash), which is not a character for a file name; the
    // fallback normalizes it. With no source at all, "completo" remains the honest answer.
    stubRegistry({ products: PRODUCTS, qualityFlags: [{ id: 'OK', label: 'Íntegra', count: 5, share: 1 }] });
    const comChip = window.prepareTableCSV({
      view: 'quality', summary: { period: '1997–2024' }, database: 'ibge_pevs' });
    expect(comChip.arquivo).toBe('ibge_pevs_qualidade_1997-2024.csv');

    const semNada = window.prepareTableCSV({ view: 'quality', summary: {}, database: 'ibge_pevs' });
    expect(semNada.arquivo).toBe('ibge_pevs_qualidade_completo.csv');
  });

  it('o baixar() grava EXATAMENTE o que o descritor descreveu', () => {
    // The point of the confirmation: the window shows one thing and the file is another if the download
    // reassembles. Here the assertion is external to the descriptor — it counts the rows of the written CSV and
    // reads its header, and compares it with what the descriptor promised.
    stubRegistry(FILTRADO);
    const p = window.prepareTableCSV({ view: 'overview', summary: {}, database: 'ibge_pevs' });
    p.baixar();
    const linhas = lastCsv.replace('\uFEFF', '').split('\n');
    expect(lastDownloadName).toBe(p.arquivo);
    expect(linhas[0].split(';')).toEqual(p.colunas);
    expect(linhas.length - 1).toBe(p.linhas);                   // minus the header
  });

  it('a mudança do estado ENTRE preparar e baixar não altera o arquivo', () => {
    // It is what "nada é recalculado no download" means. If `baixar()` reassembled, the
    // file would come out with the new data and the window would have lied.
    stubRegistry(FILTRADO);
    const p = window.prepareTableCSV({ view: 'overview', summary: {}, database: 'ibge_pevs' });
    stubRegistry({ products: PRODUCTS, ts: [{ y: 1999, v: 9, q_mass: 9, q_vol: 9 }] });
    p.baixar();
    const linhas = lastCsv.replace('\uFEFF', '').split('\n');
    expect(linhas.length - 1).toBe(2);            // the 2 prepared years, not the 1 new one
    expect(lastCsv).not.toContain('1999');
  });

  it('devolve o MOTIVO quando não há o que baixar, em vez de só avisar no console', () => {
    // Before this was a console.warn: the button simply did nothing, and whoever used it
    // had no way to know why. The window needs the reason to say what happened.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    stubRegistry({ ts: [], products: PRODUCTS });
    expect(window.prepareTableCSV({ view: 'overview', summary: {}, database: 'ibge_pevs' }))
      .toMatchObject({ erro: true, motivo: 'sem-linhas' });

    window.bancoById = () => ({ short: 'SEFAZ NFe', status: 'pending' });
    expect(window.prepareTableCSV({ view: 'overview', summary: {}, database: 'sefaz_nf' }))
      .toMatchObject({ erro: true, motivo: 'banco-indisponivel', banco: 'SEFAZ NFe' });
    expect(lastDownloadName).toBeUndefined();
    warn.mockRestore();
  });
});

// ── overview / value: annual aggregate series ────────────────────────────────
describe('exportActiveTableCSV — overview/value aggregate series', () => {
  const FILTERED = {
    products: PRODUCTS,
    ts: [
      { y: 2020, v: 1.5, q_mass: 2.0, q_vol: 3.0 },
      { y: 2021, v: 2.5, q_mass: 1.0, q_vol: 0 },
    ],
  };

  it('emits BOM + header + scaled rows, semicolon-delimited', () => {
    stubRegistry(FILTERED);
    window.exportActiveTableCSV({ view: 'overview', summary: {}, database: 'ibge_pevs' });
    expect(lastCsv).toBeTruthy();
    expect(lastCsv.startsWith('﻿')).toBe(true); // Excel UTF-8 BOM
    const lines = lastCsv.replace('﻿', '').split('\n');
    // No count column: this basket counts nothing (one per count group, see the end). Whose
    // series it is closes the row (v1.108.38): with no UF subset, Brazil's; then the PEVS
    // half the series reads, as the grid files write it.
    expect(lines[0]).toBe('ano;valor_BRL;qtd_massa_t;qtd_volume_m3;abrangencia_geografica;tabela_sidra;'
      + 'correcao_monetaria');
    // v*1e9 (applyConv identity) → 1.5e9 ; q_mass*1e3 → 2000 ; q_vol*1e6 → 3e6
    expect(lines[1]).toBe(`2020;1500000000;2000;3000000;Brasil;ambas as metades;${CORRECAO_CSV}`);
    expect(lines[2]).toBe(`2021;2500000000;1000;0;Brasil;ambas as metades;${CORRECAO_CSV}`);
  });

  it('o ano sem valor na convenção escolhida sai com a célula VAZIA, nunca com 0', () => {
    // The CSV is worse than the screen: a zero there is quotable, goes into a spreadsheet and becomes an average
    // without anyone seeing the gap. PAM years and values in production — 1974 with no IPCA
    // (the index starts in 1980), 1980 at R$ 0,4745 bi.
    stubRegistry({
      products: PRODUCTS,
      ts: [
        { y: 1974, v: null, q_mass: 329.2, q_vol: 0 },
        { y: 1980, v: 0.4745, q_mass: 377.2, q_vol: 0 },
      ],
    });
    window.exportActiveTableCSV({ view: 'overview', summary: {}, database: 'ibge_pevs' });
    const lines = lastCsv.replace('\ufeff', '').split('\n');
    expect(lines[1]).toBe(`1974;;329200;0;Brasil;ambas as metades;${CORRECAO_CSV}`);   // valor vazio
    expect(lines[2]).toBe(`1980;474500000;377200;0;Brasil;ambas as metades;${CORRECAO_CSV}`);
    expect(lines[1]).not.toContain(';0;329200');      // o zero fabricado de antes
  });

  it('a quantidade ausente também sai VAZIA, e o zero medido segue 0 (v1.108.26)', () => {
    // The national series sends a family with no row in a year as null (`_measure_scaled` on
    // the server, no longer `_num`), so real data writes an empty cell here. The cell follows
    // the value cell's rule so an absent quantity never becomes a citable 0: `null * 1e3` wrote
    // 0, and a field with no number, "NaN".
    stubRegistry({
      products: PRODUCTS,
      ts: [
        { y: 2020, v: 1.5, q_mass: null, q_vol: 0 },
        { y: 2021, v: 2.5, q_vol: 3.0 },            // without q_mass
      ],
    });
    window.exportActiveTableCSV({ view: 'overview', summary: {}, database: 'ibge_pevs' });
    const lines = lastCsv.replace('﻿', '').split('\n');
    expect(lines[1]).toBe(`2020;1500000000;;0;Brasil;ambas as metades;${CORRECAO_CSV}`);
    expect(lines[2]).toBe(`2021;2500000000;;3000000;Brasil;ambas as metades;${CORRECAO_CSV}`);
    expect(lastCsv).not.toContain('NaN');
  });

  it("'value' view yields the same aggregate subject (shared case)", () => {
    stubRegistry(FILTERED);
    window.exportActiveTableCSV({ view: 'value', summary: {}, database: 'ibge_pevs' });
    expect(lastCsv).toContain('valor_BRL');
  });

  it('o nome carrega o período do ARQUIVO, não o do filtro, quando os dois diferem', () => {
    // Deliberate change (v1.44.1). The filter asks for 2005–2021, but the data only cover
    // 2020–2021: naming the file "2005-2021" would promise a coverage the content does not
    // deliver — the label naming the whole while the number is the part, which is the rule
    // this project already recorded. The filter describes the INTENT; the `ano` column describes
    // what came out, and it is the file the researcher will open six months later.
    stubRegistry(FILTERED);
    window.exportActiveTableCSV({
      view: 'overview',
      summary: { startDate: '2005-01-01', endDate: '2021-12-31' },
      database: 'ibge_pevs',
    });
    const anos = lastCsv.replace('\uFEFF', '').split('\n').slice(1).map((l) => l.split(';')[0]);
    expect(anos[0]).toBe('2020');                          // what the file really has
    expect(anos[anos.length - 1]).toBe('2021');
    expect(lastDownloadName).toBe('ibge_pevs_serie_agregada_2020-2021.csv');
  });

  it("'completo' fica só para quando NENHUMA fonte de período existe", () => {
    // With no filter, no chip and no `ano` column there is nothing to assert — and inventing would be worse
    // than admitting. With an `ano` column, the name starts carrying it (see the period tests).
    stubRegistry({ products: PRODUCTS, qualityFlags: [{ id: 'OK', label: 'Íntegra', count: 1, share: 1 }] });
    window.exportActiveTableCSV({ view: 'quality', summary: {}, database: 'ibge_pevs' });
    expect(lastDownloadName).toBe('ibge_pevs_qualidade_completo.csv');
  });
});

// ── product_profile / product_compare: per-product, per-family unit labelling ─
describe('exportActiveTableCSV — per-product series with per-family units', () => {
  const FILTERED = {
    products: PRODUCTS,
    productTS: {
      // vPriced/qPriced: the value and the quantity of the rows with BOTH measures (v1.108.10).
      P1: [{ y: 2020, v: 1.0, q: 2.0, vPriced: 1.0, qPriced: 2.0 }], // mass → t, mul 1e3
      P2: [{ y: 2020, v: 1.0, q: 2.0, vPriced: 1.0, qPriced: 2.0 }], // volume → m³, mul 1e6
      P3: [{ y: 2020, v: 1.0, q: 2.0 }], // count → ONE of the thing (cabeças), mul 1e6; no pair
      P9: [{ y: 2020, v: 1.0, q: undefined }], // no family → no scale, so no quantity and no unit
    },
  };

  it('labels each family with its correct base unit (mass→t, volume→m³, count→what it counts)', () => {
    stubRegistry(FILTERED);
    window.exportActiveTableCSV({ view: 'product_compare', summary: {}, database: 'ibge_pevs' });
    expect(lastCsv).toBeTruthy();
    const lines = lastCsv.replace('﻿', '').split('\n');
    expect(lines[0]).toBe('ano;codigo;produto;valor_BRL;quantidade;unidade;preco_implicito_BRL;'
      + 'parcela_do_valor_no_preco;familia;abrangencia_geografica;tabela_sidra;correcao_monetaria');
    const body = lines.slice(1);
    // tabela_sidra is each row's own half (v1.108.38); these products carry none, and under both
    // halves the file does not guess one, so the cell is empty.
    // mass row: q*1e3 = 2000 t, price 1e6 ÷ 2000 = 500 per t, on all of the value
    // (a cell with a decimal comma is quoted by toCSV's esc — the same as the share column).
    // The family by the panel's name (until v1.108.14 the internal id: mass, volume, count).
    expect(body).toContain(`2020;P1;Açaí;1000000;2000;t;500;"100,00%";Massa;Brasil;;${CORRECAO_CSV}`);
    // volume row: q*1e6 = 2000000 m³, price 0,5 per m³
    expect(body).toContain(`2020;P2;Madeira;1000000;2000000;m³;"0,5";"100,00%";Volume;Brasil;;${CORRECAO_CSV}`);
    // count row: q*1e6, named by what it counts (until v1.108.7 every count said "un"); with
    // no priced pair the price and its share are empty cells
    expect(body).toContain(`2020;P3;Bovino;1000000;2000000;cabeças;;;Contagem;Brasil;;${CORRECAO_CSV}`);
    // A product with no family keeps its value, and nothing else is known: no quantity (until
    // v1.108.10 `(d.q || 0)` wrote a 0), no unit (until v1.108.14 a fallback to mass wrote `t`)
    // and no family name.
    expect(body).toContain(`2020;P9;Sem família;1000000;;;;;;Brasil;;${CORRECAO_CSV}`);
  });

  // ── v1.108.10: the price in the file is the screen's, over the SAME rows ──────────────
  it('the price divides the value and the quantity of the same rows, and says how much of the value that is', () => {
    // 200919 in 2002 (UN Comtrade, Brazil as reporter) in round numbers: the year's value is
    // 10 mi, the rows with a quantity in t hold 1 mi of it. valor ÷ quantidade would give 5.000.
    stubRegistry({
      products: PRODUCTS,
      productTS: { P1: [{ y: 2002, v: 10.0, q: 2.0, vPriced: 1.0, qPriced: 2.0 }] },
    });
    window.exportActiveTableCSV({ view: 'product_profile', summary: {}, database: 'un_comtrade' });
    const [cabecalho, linha] = lastCsv.replace('﻿', '').split('\n');
    // No cell here holds a ';', so a split is exact; the quotes esc puts around a decimal
    // comma are the CSV's, not the value's.
    const celula = (nome) => linha.split(';')[cabecalho.split(';').indexOf(nome)].replace(/^"(.*)"$/, '$1');
    expect(celula('valor_BRL')).toBe('10000000');
    expect(celula('quantidade')).toBe('2000');
    expect(celula('preco_implicito_BRL')).toBe('500');
    expect(celula('parcela_do_valor_no_preco')).toBe('10,00%');
  });

  it('a year with a value and no quantity in the product’s unit leaves quantity, price and share empty', () => {
    stubRegistry({
      products: PRODUCTS,
      productTS: { P1: [{ y: 2002, v: 10.0, q: null, vPriced: null, qPriced: null }] },
    });
    window.exportActiveTableCSV({ view: 'product_profile', summary: {}, database: 'un_comtrade' });
    const [cabecalho, linha] = lastCsv.replace('﻿', '').split('\n');
    // No cell here holds a ';', so a split is exact; the quotes esc puts around a decimal
    // comma are the CSV's, not the value's.
    const celula = (nome) => linha.split(';')[cabecalho.split(';').indexOf(nome)].replace(/^"(.*)"$/, '$1');
    expect(celula('valor_BRL')).toBe('10000000');
    expect(celula('quantidade')).toBe('');
    expect(celula('preco_implicito_BRL')).toBe('');
    expect(celula('parcela_do_valor_no_preco')).toBe('');
  });

  it('a tiny share keeps its first significant digit, never "0,00%"', () => {
    stubRegistry({
      products: PRODUCTS,
      productTS: { P1: [{ y: 2022, v: 193.3, q: 2.0, vPriced: 0.0058, qPriced: 2.0 }] },
    });
    window.exportActiveTableCSV({ view: 'product_profile', summary: {}, database: 'un_comtrade' });
    const [cabecalho, linha] = lastCsv.replace('﻿', '').split('\n');
    const celula = (nome) => linha.split(';')[cabecalho.split(';').indexOf(nome)].replace(/^"(.*)"$/, '$1');
    expect(celula('parcela_do_valor_no_preco')).toBe('0,003%'); // 0,0058 ÷ 193,3
  });

  it('neutralizes spreadsheet formula injection in editable product names (CWE-1236)', () => {
    stubRegistry({
      products: [{ code: 'PX', name: '=HYPERLINK("http://evil","x")', family: 'mass' }],
      productTS: { PX: [{ y: 2020, v: 1.0, q: 2.0 }] },
    });
    window.exportActiveTableCSV({ view: 'product_profile', summary: {}, database: 'ibge_pevs' });
    // The name is apostrophe-prefixed (so Excel/LibreOffice won't execute it) and quoted
    // because it contains commas/quotes — never an unguarded leading '='.
    expect(lastCsv).toContain('"\'=HYPERLINK(""http://evil"",""x"")"');
    expect(lastCsv).not.toMatch(/;=HYPERLINK/);
  });

  it('product_profile shares the same per-product case', () => {
    stubRegistry(FILTERED);
    window.exportActiveTableCSV({ view: 'product_profile', summary: {}, database: 'ibge_pevs' });
    expect(lastCsv).toContain('series_por_produto'.slice(0, 0) || 'codigo'); // header present
    // The name carries the year of the file (the per-product series has an `ano` column), not "completo".
    expect(lastDownloadName).toBe('ibge_pevs_series_por_produto_2020.csv');
  });

  // ── v1.108.7: a count is named by what it counts, in the file too ──────────────
  // The `quantidade` of a count arrives in ONE of the thing (qty_base: Mil dúzias × 12.000,
  // Mil frutos × 1.000, from the seed unit_family_conversions), so the column names that
  // thing. A unit nobody named says so — never "un", which would claim a thing.
  const CONTAGENS = {
    products: PRODUCTS,
    productTS: {
      P3: [{ y: 2020, v: 0, q: 234 }],
      P4: [{ y: 2020, v: 1.0, q: 1.2 }],
      P5: [{ y: 2020, v: 1.0, q: 1.5 }],
      P6: [{ y: 2020, v: 1.0, q: 3.0 }],
    },
  };

  it('each count names what it counts — cabeças, ovos, frutos — and an unknown one says so', () => {
    stubRegistry(CONTAGENS);
    window.exportActiveTableCSV({ view: 'product_profile', summary: {}, database: 'ibge_ppm' });
    const body = lastCsv.replace('﻿', '').split('\n').slice(1);
    const unidadeDe = (code) => body.find((l) => l.split(';')[1] === code).split(';')[5];
    const quantidadeDe = (code) => body.find((l) => l.split(';')[1] === code).split(';')[4];
    expect(unidadeDe('P3')).toBe('cabeças');
    expect(unidadeDe('P4')).toBe('ovos');
    expect(unidadeDe('P5')).toBe('frutos');
    expect(unidadeDe('P6')).toBe('unidade não identificada');
    // The magnitude is one of the thing, unchanged: 1,2 mi ovos = 1.200.000 eggs.
    expect(quantidadeDe('P4')).toBe('1200000');
    expect(quantidadeDe('P5')).toBe('1500000');
    expect(body.some((l) => l.split(';')[5] === 'un')).toBe(false);
  });

  it('the confirmation descriptor lists the units the rows are in, for this file only', () => {
    stubRegistry(CONTAGENS);
    const porProduto = window.prepareTableCSV({ view: 'product_profile', summary: {}, database: 'ibge_ppm' });
    expect(porProduto.unidades).toEqual(['cabeças', 'ovos', 'frutos', 'unidade não identificada']);
    stubRegistry({ ...CONTAGENS, ts: [{ y: 2020, v: 1.0, q_mass: 2.0, q_vol: 0 }] });
    const agregado = window.prepareTableCSV({ view: 'overview', summary: {}, database: 'ibge_ppm' });
    expect(agregado).not.toHaveProperty('unidades');
  });
});

// ── v1.108.14: the family by the panel's name, and only the unit that is known ──────────────────
// The `familia` column carried the internal ids (mass, volume, count), and the file is read by
// the researcher: it carries the names the panel gives the families (window.UNIT_FAMILIES —
// the REAL registry, loaded by vitest.setup.js). And a product of a family the per-product series
// carries no quantity for fell back to mass and said `t`, a guess. Measured on prod (2026-11-27):
// 1 of the 256 products of the five bancos, UN COMTRADE 440335, published "Sem unidade (N/A)",
// with five years of value (2000–2005) under the world as reporter. The fixture is that code.
describe('exportActiveTableCSV — per-product family names, and the unit that is known (v1.108.14)', () => {
  const TORAS = {
    code: '440335', name: 'Toras de Tiama', family: 'desconhecida', unit: null,
    unit_native: 'Sem unidade (N/A)',
  };
  const exportar = (products, productTS) => {
    stubRegistry({ products, productTS });
    window.exportActiveTableCSV({ view: 'product_profile', summary: {}, database: 'un_comtrade' });
    const [cabecalho, ...corpo] = lastCsv.replace('﻿', '').split('\n');
    const colunas = cabecalho.split(';');
    // No cell in these fixtures holds a ';', so a split is exact; the quotes esc puts around a
    // decimal comma are the CSV's, not the value's.
    return (codigo, nome) => {
      const linha = corpo.find((l) => l.split(';')[1] === codigo);
      return linha.split(';')[colunas.indexOf(nome)].replace(/^"(.*)"$/, '$1');
    };
  };

  it('the family column carries the names the panel shows, never the internal ids', () => {
    const celula = exportar(PRODUCTS, {
      P1: [{ y: 2020, v: 1.0, q: 2.0 }],
      P2: [{ y: 2020, v: 1.0, q: 2.0 }],
      P3: [{ y: 2020, v: 0, q: 234 }],
    });
    expect(celula('P1', 'familia')).toBe('Massa');
    expect(celula('P2', 'familia')).toBe('Volume');
    expect(celula('P3', 'familia')).toBe('Contagem');
    // The registry is where the names come from, so a renamed family renames the column too.
    expect(['P1', 'P2', 'P3'].map((c) => celula(c, 'familia')))
      .toEqual(['mass', 'volume', 'count'].map((id) => window.UNIT_FAMILIES[id].label));
  });

  it('a product the source published without a unit has no quantity, no unit and no family name — never t', () => {
    const celula = exportar([TORAS], {
      440335: [{ y: 2003, v: 1.718325, q: null, vPriced: null, qPriced: null }],
    });
    expect(celula('440335', 'valor_BRL')).toBe('1718325'); // the value is known, and stays
    expect(celula('440335', 'quantidade')).toBe('');
    expect(celula('440335', 'unidade')).toBe('');
    expect(celula('440335', 'preco_implicito_BRL')).toBe('');
    expect(celula('440335', 'parcela_do_valor_no_preco')).toBe('');
    expect(celula('440335', 'familia')).toBe('');
  });

  it('a quantity that arrives for a family with no scale is not written under a guessed one', () => {
    // The serializer sends no quantity for these families today (it has no track for them). If
    // one arrived, the old fallback scaled it as mil t: 5 → "5000" t, priced at 200 per t.
    const celula = exportar([TORAS], {
      440335: [{ y: 2003, v: 1.0, q: 5.0, vPriced: 1.0, qPriced: 5.0 }],
    });
    expect(celula('440335', 'quantidade')).toBe('');
    expect(celula('440335', 'unidade')).toBe('');
    expect(celula('440335', 'preco_implicito_BRL')).toBe('');
    expect(celula('440335', 'parcela_do_valor_no_preco')).toBe('');
  });

  it('a family the panel names but the per-product series carries no quantity for keeps its name and no unit', () => {
    // energia and área pass through the serializer as Gold names them; the panel has a name for
    // both (UNIT_FAMILIES) and the series no scale (serializers._QTY_TRACK).
    const celula = exportar([
      { code: 'E1', name: 'Energia', family: 'energia', unit: 'MWh', unit_native: 'Quilowatt-hora' },
      { code: 'A1', name: 'Área', family: 'area', unit: 'ha', unit_native: 'Hectares' },
    ], {
      E1: [{ y: 2020, v: 1.0, q: null }],
      A1: [{ y: 2020, v: 1.0, q: null }],
    });
    expect(celula('E1', 'familia')).toBe('Energia');
    expect(celula('A1', 'familia')).toBe('Área');
    expect(celula('E1', 'unidade')).toBe('');
    expect(celula('A1', 'unidade')).toBe('');
  });

  it('the confirmation descriptor lists only the units the rows are in', () => {
    stubRegistry({
      products: [...PRODUCTS, TORAS],
      productTS: { P2: [{ y: 2003, v: 1.0, q: 2.0 }], 440335: [{ y: 2003, v: 1.0, q: null }] },
    });
    const p = window.prepareTableCSV({ view: 'product_profile', summary: {}, database: 'un_comtrade' });
    expect(p.unidades).toEqual(['m³']); // until v1.108.14, ['m³', 't']: the guess was listed too
  });
});

// ── geo: single-year snapshot, partial-year + escopo columns ─────────────────
describe('exportActiveTableCSV — geo snapshot', () => {
  const baseUf = [
    { uf: 'PA', name: 'Pará', region: 'Norte', value: 5.0, q_mass: 1.0, q_vol: 2.0 },
    { uf: 'AM', name: 'Amazonas', region: 'Norte', value: 1.0, q_mass: 0, q_vol: 0 },
  ];

  it('flags a partial year and escapes commas/quotes', () => {
    stubRegistry({
      products: PRODUCTS,
      ufData: [
        { uf: 'SP', name: 'São Paulo, "Capital"', region: 'Sudeste', value: 5, q_mass: 1, q_vol: 2 },
      ],
      ufLatestYear: 2022,
      ufYearPartial: true,
      basketGridPending: false,
    });
    window.exportActiveTableCSV({ view: 'geo', summary: {}, database: 'ibge_pevs' });
    const lines = lastCsv.replace('﻿', '').split('\n');
    expect(lines[0]).toBe('ano;uf;nome;regiao;valor_BRL;qtd_massa_t;qtd_volume_m3;escopo_produto;recorte_geografico;tabela_sidra;correcao_monetaria');
    // partial-year string contains a space but no delimiter → not quoted
    expect(lines[1]).toContain('2022 (parcial)');
    // a value containing a comma AND a double-quote must be CSV-escaped
    expect(lines[1]).toContain('"São Paulo, ""Capital"""');
    // No basket here: the rows are every product's, and the escopo says so (2026-12-12). Until
    // then it read "cesta selecionada" in every file, a basket or not.
    expect(lines[1]).toContain('todos os produtos');
  });

  it('non-partial year + cesta selecionada escopo', () => {
    stubRegistry({
      products: PRODUCTS,
      ufData: baseUf,
      ufLatestYear: 2021,
      ufYearPartial: false,
      basketGridPending: false,
      basketNarrows: true,
    });
    window.exportActiveTableCSV({ view: 'geo', summary: { basket: ['P1'] }, database: 'ibge_pevs' });
    const lines = lastCsv.replace('﻿', '').split('\n');
    expect(lines[1].startsWith('2021;PA;')).toBe(true);
    expect(lastCsv).toContain('cesta selecionada');
  });

  it.each([['geo'], ['concentration']])(
    '%s with no basket: the escopo is every product, never a basket nobody chose', (view) => {
      stubRegistry({ products: PRODUCTS, ufData: baseUf, ufLatestYear: 2021, ufYearPartial: false,
        basketGridPending: false, basketNarrows: false });
      window.exportActiveTableCSV({ view, summary: {}, database: 'ibge_pevs' });
      const linhas = lastCsv.replace('﻿', '').split('\n').slice(1).filter(Boolean);
      expect(linhas.length).toBeGreaterThan(0);
      for (const l of linhas) expect(l).toContain(';todos os produtos;');
      expect(lastCsv).not.toContain('cesta');
    });

  it('handles a null ufLatestYear (empty ano string)', () => {
    stubRegistry({
      products: PRODUCTS,
      ufData: baseUf,
      ufLatestYear: null,
      ufYearPartial: false,
      basketGridPending: false,
    });
    window.exportActiveTableCSV({ view: 'geo', summary: {}, database: 'ibge_pevs' });
    const lines = lastCsv.replace('﻿', '').split('\n');
    // empty ano → leading semicolon
    expect(lines[1].startsWith(';PA;')).toBe(true);
  });

  // CONF-4: the export must follow ViewGeography's OWN active Granularidade
  // (mirrored via window.geoExportScope/geoExportMunis), not always the per-UF
  // table — a researcher who narrowed to Região or Município on screen used to
  // download the per-UF table regardless.
  it('exports the região table when geoExportScope=region', () => {
    stubRegistry({
      products: PRODUCTS,
      ufData: baseUf,
      regionData: [
        { id: 'N', label: 'Norte', value: 6, q_mass: 1, q_vol: 2 },
        { id: 'S', label: 'Sul', value: 2, q_mass: 0.5, q_vol: 0 },
      ],
      ufLatestYear: 2021,
      ufYearPartial: false,
      basketGridPending: false,
    });
    window.geoExportScope = 'region';
    window.exportActiveTableCSV({ view: 'geo', summary: {}, database: 'ibge_pevs' });
    const lines = lastCsv.replace('﻿', '').split('\n');
    expect(lines[0]).toBe('ano;regiao;valor_BRL;qtd_massa_t;qtd_volume_m3;escopo_produto;recorte_geografico;tabela_sidra;correcao_monetaria');
    expect(lines[1]).toBe(`2021;Norte;6000000;1000;2000000;todos os produtos;sem recorte sub-UF;ambas as metades;${CORRECAO_CSV}`);
    expect(lines.length).toBe(3); // header + 2 regions, NOT the per-UF table
  });

  it('exports the município table (from geoExportMunis) when geoExportScope=municipio', () => {
    stubRegistry({
      products: PRODUCTS,
      ufData: baseUf,
      ufLatestYear: 2021,
      ufYearPartial: false,
      basketGridPending: false,
    });
    window.geoExportScope = 'municipio';
    window.geoExportMunis = [
      { city: 'Belém', uf: 'PA', value: 4, q_mass: 1, q_vol: 0 },
      { city: 'Santos', uf: 'SP', value: 1, q_mass: 0, q_vol: 0.2 },
    ];
    window.exportActiveTableCSV({ view: 'geo', summary: {}, database: 'ibge_pevs' });
    const lines = lastCsv.replace('﻿', '').split('\n');
    expect(lines[0]).toBe('ano;municipio;uf;valor_BRL;qtd_massa_t;qtd_volume_m3;escopo_produto;recorte_geografico;tabela_sidra;correcao_monetaria');
    expect(lines[1]).toBe(`2021;Belém;PA;4000000;1000;0;todos os produtos;sem recorte sub-UF;ambas as metades;${CORRECAO_CSV}`);
    expect(lines[2]).toBe(`2021;Santos;SP;1000000;0;200000;todos os produtos;sem recorte sub-UF;ambas as metades;${CORRECAO_CSV}`);
  });

  it('uma quantidade ausente, por UF, por região ou por município, sai VAZIA, nunca 0 (v1.108.26)', () => {
    const grade = { products: PRODUCTS, ufLatestYear: 2021, ufYearPartial: false, basketGridPending: false };
    const linha = () => lastCsv.replace('﻿', '').split('\n')[1];
    const resto = `todos os produtos;sem recorte sub-UF;ambas as metades;${CORRECAO_CSV}`;

    stubRegistry({ ...grade, ufData: [{ uf: 'PA', name: 'Pará', region: 'Norte', value: 5, q_mass: null, q_vol: 0 }] });
    window.exportActiveTableCSV({ view: 'geo', summary: {}, database: 'ibge_pevs' });
    expect(linha()).toBe(`2021;PA;Pará;Norte;5000000;;0;${resto}`);

    stubRegistry({ ...grade, ufData: baseUf, regionData: [{ id: 'N', label: 'Norte', value: 6, q_mass: null, q_vol: 2 }] });
    window.geoExportScope = 'region';
    window.exportActiveTableCSV({ view: 'geo', summary: {}, database: 'ibge_pevs' });
    expect(linha()).toBe(`2021;Norte;6000000;;2000000;${resto}`);

    window.geoExportScope = 'municipio';
    window.geoExportMunis = [{ city: 'Belém', uf: 'PA', value: 4, q_mass: null, q_vol: 0 }];
    window.exportActiveTableCSV({ view: 'geo', summary: {}, database: 'ibge_pevs' });
    expect(linha()).toBe(`2021;Belém;PA;4000000;;0;${resto}`);
  });

  it('falls back to the per-UF table when geoExportScope is absent (unchanged default)', () => {
    stubRegistry({
      products: PRODUCTS,
      ufData: baseUf,
      ufLatestYear: 2021,
      ufYearPartial: false,
      basketGridPending: false,
    });
    // no window.geoExportScope set — export triggered before Geografia ever mounted.
    window.exportActiveTableCSV({ view: 'geo', summary: {}, database: 'ibge_pevs' });
    const lines = lastCsv.replace('﻿', '').split('\n');
    expect(lines[0]).toBe('ano;uf;nome;regiao;valor_BRL;qtd_massa_t;qtd_volume_m3;escopo_produto;recorte_geografico;tabela_sidra;correcao_monetaria');
    expect(lines[1].startsWith('2021;PA;')).toBe(true);
  });
});

// ── concentration: sorted by value desc ──────────────────────────────────────
describe('exportActiveTableCSV — concentration (sorted desc by value)', () => {
  it('orders UFs from highest to lowest value', () => {
    stubRegistry({
      products: PRODUCTS,
      ufData: [
        { uf: 'AM', name: 'Amazonas', region: 'Norte', value: 1.0 },
        { uf: 'PA', name: 'Pará', region: 'Norte', value: 9.0 },
      ],
      ufLatestYear: 2021,
      ufYearPartial: false,
      basketGridPending: false,
    });
    window.exportActiveTableCSV({ view: 'concentration', summary: {}, database: 'ibge_pevs' });
    const lines = lastCsv.replace('﻿', '').split('\n');
    expect(lines[0]).toBe('ano;uf;nome;regiao;valor_BRL;escopo_produto;recorte_geografico;tabela_sidra;correcao_monetaria');
    // PA (9) must come before AM (1) after the descending sort
    expect(lines[1]).toContain(';PA;');
    expect(lines[2]).toContain(';AM;');
  });
});

// ── quality: flag share rendered as pt-BR percent ────────────────────────────
describe('exportActiveTableCSV — quality flags', () => {
  it('renders the share as a comma-decimal percentage', () => {
    stubRegistry({
      products: PRODUCTS,
      qualityFlags: [
        { id: 'OK', label: 'Sem ressalva', count: 1234, share: 0.9876 },
        { id: 'INCOMPLETE', label: 'Sem valor nem quantidade', count: 12, share: 0.0124 },
      ],
    });
    window.exportActiveTableCSV({ view: 'quality', summary: {}, database: 'ibge_pevs' });
    const lines = lastCsv.replace('﻿', '').split('\n');
    expect(lines[0]).toBe('marca;descricao;linhas;participacao');
    // 0.9876 * 100 = 98.76 → "98,76%" — the comma-decimal is CSV-escaped (quoted)
    // because the esc() regex /[",\n;]/ matches the comma.
    expect(lines[1]).toBe('OK;Sem ressalva;1234;"98,76%"');
    expect(lines[2]).toBe('INCOMPLETE;Sem valor nem quantidade;12;"1,24%"');
    expect(lastDownloadName).toBe('ibge_pevs_qualidade_completo.csv');
  });
});

// ── conventions fallback: ctx.conventions omitted → DEFAULT_CONVENTIONS ───────
describe('exportActiveTableCSV — conventions default', () => {
  it('uses window.DEFAULT_CONVENTIONS when ctx.conventions is absent', () => {
    stubRegistry({ products: PRODUCTS, ts: [{ y: 2020, v: 1, q_mass: 1, q_vol: 1 }] });
    window.exportActiveTableCSV({ view: 'overview', summary: {}, database: 'ibge_pevs' });
    // header currency comes from DEFAULT_CONVENTIONS.currency = 'BRL'
    expect(lastCsv).toContain('valor_BRL');
  });

  it('honours an explicit ctx.conventions currency in the header', () => {
    stubRegistry({ products: PRODUCTS, ts: [{ y: 2020, v: 1, q_mass: 1, q_vol: 1 }] });
    window.exportActiveTableCSV({
      view: 'overview',
      summary: {},
      database: 'ibge_pevs',
      conventions: { currency: 'USD' },
    });
    expect(lastCsv).toContain('valor_USD');
  });
});

// ── correcao_monetaria: what the number IS travels with the file (v1.105.0) ──────────────
// `valor_BRL` came out the same for nominal and corrected: the header named the currency and was silent about the
// correction, and a loose CSV has no conventions strip beside it. A corrected value is at the
// prices of ONE month, and the file has to say which.
describe('exportActiveTableCSV — a correção monetária viaja com o arquivo', () => {
  const TS = [{ y: 2020, v: 1, q_mass: 1, q_vol: 1 }];
  const OUTUBRO = { column: 'val_real_ipca_brl', month: '2026-10', fxDate: null };
  // The value of the last column of the first data row, without the CSV quotes.
  const correcaoDoArquivo = (conventions) => {
    window.exportActiveTableCSV({ view: 'overview', summary: {}, database: 'ibge_pevs', conventions });
    const [cabecalho, primeira] = lastCsv.replace('﻿', '').split('\n');
    expect(cabecalho.split(';').at(-1)).toBe('correcao_monetaria');
    return primeira.slice(primeira.lastIndexOf(';') + 1).replace(/^"|"$/g, '');
  };
  afterEach(() => { delete window.dataStore; });

  it('nomeia o índice, a economia e o mês a cujos preços estão os valores', () => {
    stubRegistry({ products: PRODUCTS, ts: TS });
    window.dataStore = { get: () => ({ priceBase: OUTUBRO }) };
    expect(correcaoDoArquivo(CONV)).toBe('IPCA · Brasil, a preços de outubro de 2026');
  });

  it('sem mês conhecido, diz a verdade sem nomeá-lo', () => {
    stubRegistry({ products: PRODUCTS, ts: TS });
    expect(correcaoDoArquivo(CONV)).toBe(CORRECAO);
  });

  it('o nominal diz que não há correção — e uma convenção só com a moeda é o nominal', () => {
    stubRegistry({ products: PRODUCTS, ts: TS });
    const semCorrecao = 'Sem correção pela inflação (valores de cada ano)';
    expect(correcaoDoArquivo({ ...CONV, correction: 'Nominal' })).toBe(semCorrecao);
    expect(correcaoDoArquivo({ currency: 'USD' })).toBe(semCorrecao);
  });

  it('dois meses no mesmo arquivo: não nomeia nenhum, em vez de escolher um', () => {
    // The municípios cube (direct analytical base) went back to September prices and the snapshot
    // (pre-aggregated tables) to October prices: a build between the two reads.
    stubRegistry({ products: PRODUCTS, ts: TS, muniPriceBase: { column: null, month: '2026-09', fxDate: null } });
    window.dataStore = { get: () => ({ priceBase: OUTUBRO }) };
    expect(correcaoDoArquivo(CONV)).toBe(CORRECAO);
  });

  it('o mesmo mês dos dois lados continua nomeado', () => {
    stubRegistry({ products: PRODUCTS, ts: TS, muniPriceBase: { column: null, month: '2026-10', fxDate: null } });
    window.dataStore = { get: () => ({ priceBase: OUTUBRO }) };
    expect(correcaoDoArquivo(CONV)).toBe('IPCA · Brasil, a preços de outubro de 2026');
  });

  it('a coluna cruzada (índice brasileiro sob US$) também nomeia o dia do câmbio', () => {
    stubRegistry({ products: PRODUCTS, ts: TS });
    window.dataStore = {
      get: () => ({ priceBase: { column: 'val_real_ipca_usd', month: '2026-10', fxDate: '2026-11-14' } }),
    };
    expect(correcaoDoArquivo({ ...CONV, currency: 'USD' }))
      .toBe('IPCA · Brasil, a preços de outubro de 2026, ao câmbio de 14/11/2026');
  });

  it('a tabela sem coluna de valor (qualidade) não ganha a coluna', () => {
    stubRegistry({ products: PRODUCTS, qualityFlags: [{ id: 'OK', label: 'Sem ressalva', count: 1, share: 1 }] });
    window.exportActiveTableCSV({ view: 'quality', summary: {}, database: 'ibge_pevs' });
    expect(lastCsv).not.toContain('correcao_monetaria');
  });
});

// ---------------------------------------------------------------------------
// A sub-UF recorte narrows the rows WITHOUT removing a UF: a state's row carries a
// fraction of that state and the file used to say nothing. A CSV leaves the product
// for good — no chip, no permalink, no trail beside it — so the recorte has to ride
// along in the table, the way escopo_produto already does for the basket.
// ---------------------------------------------------------------------------
// The half of the survey the file covers. A CSV leaves the product for good: with no
// chip or permalink beside it, a number that sums native and planted forest (far apart in
// value: the planted one was 7.2× the native one in 2025, nominal, measured 2026-12-18)
// has to say so in the table itself.
describe('exportActiveTableCSV — a tabela SIDRA viaja junto com o arquivo', () => {
  const UF_ROW = [{ uf: 'SP', name: 'São Paulo', region: 'Sudeste', value: 5, q_mass: 1, q_vol: 2 }];
  // The REAL registry (filtersSchema.js, imported at the top). Stubbing it with its own values
  // would let the CSV agree with a table vocabulary the product does not have — that is how
  // this test stayed green with 'extrativa'/'silvicultura' after the data
  // started carrying the table id.
  // RESTORES instead of deleting: `delete` removed the resolver that `filtersSchema.js`
  // itself registers, and the following tests in this file lost the column.
  const _real = window.tabelaOptionsFor;
  afterEach(() => { window.tabelaOptionsFor = _real; });

  const run = (summary) => {
    stubRegistry({ products: PRODUCTS, ufData: UF_ROW, ufLatestYear: 2024 });
    window.exportActiveTableCSV({ view: 'geo', summary, database: 'ibge_pevs' });
    return lastCsv.replace('\ufeff', '').split('\n');
  };

  it('nomeia a metade escolhida', () => {
    const lines = run({ tabela: '291' });
    expect(lines[0]).toContain('tabela_sidra');
    expect(lines[1]).toContain('Silvicultura (plantada)');
  });

  it('diz "ambas as metades" por extenso quando não há recorte', () => {
    // An empty cell would be ambiguous, and here the ambiguity is costly: the reader would have no way to
    // know whether the number is native only or native + planted.
    expect(run({}).slice(1)[0]).toContain('ambas as metades');
  });

  it('não acrescenta a coluna num banco sem a dimensão', () => {
    window.tabelaOptionsFor = () => null;
    expect(run({ tabela: '291' })[0]).not.toContain('tabela_sidra');
  });
});

describe('exportActiveTableCSV — o recorte sub-UF viaja junto com o arquivo', () => {
  const MESH = [
    { cityCode: '1', uf: 'PA', meso: { code: '1502', name: 'Marajó' },
      micro: { code: '15003', name: 'Arari' },
      intermediaria: { code: '1502', name: 'Breves' },
      imediata: { code: '150004', name: 'Breves' } },
  ];

  const UF_ROW = [{ uf: 'PA', name: 'Pará', region: 'Norte', value: 5, q_mass: 1, q_vol: 2 }];

  it('nomeia o recorte em cada linha quando há um', () => {
    stubRegistry({ products: PRODUCTS, ufData: UF_ROW, ufLatestYear: 2024 });
    window.geoMesh = () => MESH;
    window.exportActiveTableCSV({ view: 'geo', summary: { mesos: ['1502'] }, database: 'ibge_pevs' });
    const lines = lastCsv.replace('\ufeff', '').split('\n');
    expect(lines[0]).toContain('recorte_geografico');
    expect(lines[1]).toContain('Marajó (PA)');
  });

  it('diz explicitamente que NÃO há recorte, em vez de deixar a coluna vazia', () => {
    // An empty cell is ambiguous: "sem recorte" ou "ninguém preencheu?". The reader of
    // a loose CSV, with no chip or permalink beside it, has no way to break the tie.
    stubRegistry({ products: PRODUCTS, ufData: UF_ROW, ufLatestYear: 2024 });
    window.geoMesh = () => MESH;
    window.exportActiveTableCSV({ view: 'geo', summary: {}, database: 'ibge_pevs' });
    expect(lastCsv.split('\n')[1]).toContain('sem recorte sub-UF');
  });
});

// ── Comparativo entre territórios (v1.94.0) ──────────────────────────────────
describe('exportActiveTableCSV — comparativo entre territórios', () => {
  // Norte = Pará + Amazonas. 2021 has no deflator (value null) but measured tonnes.
  const UF_ROWS = [
    { year: 2020, uf: 'PA', value: 2, q_mass: 3, q_vol: 0.5 },
    { year: 2020, uf: 'AM', value: 1, q_mass: 1, q_vol: 0 },
    { year: 2021, uf: 'PA', value: null, q_mass: 4, q_vol: 0 },
  ];
  const MESH = [{ cityCode: 1501402, cityName: 'Belém', uf: 'PA', region: 'N' }];
  const ctx = (items) => ({
    view: 'territory_compare', database: 'ibge_pevs', summary: {}, conventions: CONV,
    territoryCompare: { items },
  });

  beforeEach(() => {
    stubRegistry({ products: PRODUCTS, yearStart: 2020, yearEnd: 2021 });
    window.dataStore = { get: () => ({ ufYearly: UF_ROWS, products: PRODUCTS }) };
    window.geoLevelFor = () => 'municipio';
    window.geoMesh = () => MESH;
    // The cube's read STATE (v1.108.1): rows, its base, and whether it is loading or failed.
    window.municipioYearly = () => ({
      rows: [{ year: 2021, cityCode: '1501402', uf: 'PA', value: 0.5, q_mass: 1 }],
      priceBase: null, loading: false, loadError: null,
    });
  });
  afterEach(() => {
    for (const k of ['dataStore', 'geoLevelFor', 'geoMesh', 'municipioYearly']) delete window[k];
  });

  it('one row per year and território, every metric in its base unit', () => {
    window.exportActiveTableCSV(ctx([{ level: 'regiao', code: 'N' }, { level: 'municipio', code: '1501402' }]));
    const lines = lastCsv.replace('﻿', '').split('\n');
    // PEVS has two halves, so the file names which one it covers, like every PEVS export.
    expect(lines[0]).toBe('ano;territorio;nivel;codigo;valor_BRL;massa_t;volume_m3;tabela_sidra;correcao_monetaria');
    expect(lines.slice(1)).toEqual([
      `2020;Norte;região;N;3000000;4000;500000;ambas as metades;${CORRECAO_CSV}`,
      // The deflator gap leaves the value cell EMPTY, not 0; the tonnes were measured.
      `2021;Norte;região;N;;4000;0;ambas as metades;${CORRECAO_CSV}`,
      // No row for Belém in 2020: a year with no row is absence, so every metric cell is EMPTY,
      // the quantities too (`celulaQtd` leaves an absent quantity empty).
      `2020;Belém (PA);município;1501402;;;;ambas as metades;${CORRECAO_CSV}`,
      // The 2021 cube row has no q_vol: an absent quantity is written EMPTY, never 0. The live
      // cube sends a family the município has no row of as null too (`_measure_scaled` on the
      // server, no longer `_num`), which is what this row models.
      `2021;Belém (PA);município;1501402;500000;1000;;ambas as metades;${CORRECAO_CSV}`,
    ]);
    expect(lastDownloadName).toBe('ibge_pevs_comparativo_territorios_2020-2021.csv');
  });

  it('names what the file holds in the confirmation', () => {
    const p = window.prepareTableCSV(ctx([{ level: 'uf', code: 'PA' }]));
    expect(p.erro).toBe(false);
    expect(p.assunto).toBe('Série anual por território comparado');
  });

  it('refuses with its own reason when nothing is chosen', () => {
    // The generic "sem linhas" would tell the researcher to widen the geography, which
    // does nothing here: the places are chosen on the screen.
    const p = window.prepareTableCSV(ctx([]));
    expect(p).toMatchObject({ erro: true, motivo: 'sem-territorios' });
  });

  it('refuses while a território is still loading, instead of leaving it out', () => {
    window.municipioYearly = () => ({ rows: null, priceBase: null, loading: true, loadError: null });
    const p = window.prepareTableCSV(ctx([{ level: 'uf', code: 'PA' }, { level: 'municipio', code: '1501402' }]));
    expect(p).toMatchObject({ erro: true, motivo: 'carregando' });
    expect(lastDownloadName).toBeUndefined();
  });

  it('refuses with the failure, not "carregando", when a território failed to load', () => {
    // Until v1.108.1 a failed read stayed "loading" for good, so this said "espere" forever.
    // Leaving the place out would be worse: the file would look complete.
    window.municipioYearly = () => ({ rows: null, priceBase: null, loading: false, loadError: 'HTTP 503' });
    const p = window.prepareTableCSV(ctx([{ level: 'uf', code: 'PA' }, { level: 'municipio', code: '1501402' }]));
    expect(p).toMatchObject({ erro: true, motivo: 'falha-territorios' });
    expect(lastDownloadName).toBeUndefined();
  });

  it('a failed sub-UF narrowing elsewhere does not block it: the comparison ignores the geography filter', () => {
    stubRegistry({ products: PRODUCTS, yearStart: 2020, yearEnd: 2021, subUfLoadError: 'HTTP 503' });
    const p = window.prepareTableCSV(ctx([{ level: 'uf', code: 'PA' }]));
    expect(p.erro).toBe(false);
  });
});

// ── A sub-UF recorte that did not resolve does not become a file (v1.108.1) ────────────────────────
// While the narrowing loads, or after it failed, applyFilters has no numbers for it: the
// series falls back to the national one. The file would carry that series beside its own
// recorte_geografico column naming the mesorregião — a wrong number with a right label.
describe('exportActiveTableCSV — a sub-UF narrowing still loading or failed refuses the file', () => {
  const UF_ROW = [{ uf: 'PA', name: 'Pará', region: 'N', value: 5, q_mass: 1, q_vol: 2, q_count: 3 }];
  const filtered = (extra) => ({
    products: PRODUCTS,
    ts: [{ y: 2021, v: 1, q_mass: 1, q_vol: 0, q_count: 0 }],
    ufData: UF_ROW, ufLatestYear: 2021, ufYearPartial: false, basketGridPending: false,
    subUfLoading: false, subUfLoadError: null, ...extra,
  });
  const VIEWS = ['overview', 'value', 'geo', 'concentration'];

  it.each(VIEWS)('%s: a failed narrowing refuses with the failure', (view) => {
    stubRegistry(filtered({ subUfLoadError: 'HTTP 503' }));
    const p = window.prepareTableCSV({ view, summary: { mesos: ['1502'] }, database: 'ibge_pevs' });
    expect(p).toMatchObject({ erro: true, motivo: 'falha-recorte' });
  });

  it.each(VIEWS)('%s: a narrowing on its way refuses with "carregando"', (view) => {
    stubRegistry(filtered({ subUfLoading: true }));
    const p = window.prepareTableCSV({ view, summary: { mesos: ['1502'] }, database: 'ibge_pevs' });
    expect(p).toMatchObject({ erro: true, motivo: 'carregando-recorte' });
  });

  it.each(VIEWS)('%s: counter-proof — resolved, the same rows export', (view) => {
    stubRegistry(filtered());
    const p = window.prepareTableCSV({ view, summary: { mesos: ['1502'] }, database: 'ibge_pevs' });
    expect(p.erro).toBe(false);
  });

  it('Geografia at município level: its own read refuses while loading or failed, and only a measured empty list is "sem linhas"', () => {
    stubRegistry(filtered());
    window.geoExportScope = 'municipio';
    window.geoExportMunis = [];
    const ask = () => window.prepareTableCSV({ view: 'geo', summary: { states: ['PA'] }, database: 'ibge_pevs' });
    window.geoExportMuniRead = { loading: false, loadError: 'HTTP 503' };
    expect(ask()).toMatchObject({ erro: true, motivo: 'falha-recorte' });
    window.geoExportMuniRead = { loading: true, loadError: null };
    expect(ask()).toMatchObject({ erro: true, motivo: 'carregando-recorte' });
    window.geoExportMuniRead = { loading: false, loadError: null };
    expect(ask()).toMatchObject({ erro: true, motivo: 'sem-linhas' });
  });
});

// ── The UF grid of a basket that has not arrived yet, or failed (v1.108.26) ───────────────
// An active basket owns the UF grid: until its cube lands, or after it failed, the grid is
// EMPTY and the screens hold their maps and rankings. The files drawn from that grid used to
// write the whole banco's grid with "todos os produtos" in escopo_produto, a caveat a
// spreadsheet does not carry along; on screen, PAM's açaí × AP + RS read RS at R$ 51 bi for
// 5 to 15 s (prod, 2026-11-28) before the basket's AP settled at R$ 92 mi.
describe('exportActiveTableCSV — an active basket’s UF grid on its way or failed refuses the file', () => {
  const filtered = (extra) => ({
    products: PRODUCTS,
    ts: [{ y: 2021, v: 1, q_mass: 1, q_vol: 0, q_count: 0 }],
    ufData: [{ uf: 'PA', name: 'Pará', region: 'N', value: 5, q_mass: 1, q_vol: 2 }],
    regionData: [{ id: 'N', label: 'Norte', value: 5, q_mass: 1, q_vol: 2 }],
    ufLatestYear: 2021, ufYearPartial: false,
    subUfLoading: false, subUfLoadError: null, basketGridPending: false, basketGeoLoadError: null,
    basketNarrows: true,
    ...extra,
  });
  const pedir = (view) => window.prepareTableCSV({ view, summary: { basket: ['P1'] }, database: 'ibge_pevs' });
  const SEM_GRADE = { ufData: [], regionData: [] };

  it.each([['geo', 'uf'], ['geo', 'region'], ['concentration', undefined]])(
    '%s (%s): on its way refuses with "carregando", after a failure with the failure', (view, escopo) => {
      if (escopo) window.geoExportScope = escopo;
      stubRegistry(filtered({ ...SEM_GRADE, basketGridPending: true }));
      expect(pedir(view)).toMatchObject({ erro: true, motivo: 'carregando-cesta-por-uf' });
      stubRegistry(filtered({ ...SEM_GRADE, basketGeoLoadError: 'HTTP 503' }));
      expect(pedir(view)).toMatchObject({ erro: true, motivo: 'falha-cesta-por-uf' });
      stubRegistry(filtered());
      expect(pedir(view).erro).toBe(false); // counter-proof: the basket's grid is here
    });

  it('the município file reads the view’s own rows, which carry the basket: it does not wait', () => {
    stubRegistry(filtered({ ...SEM_GRADE, basketGridPending: true }));
    window.geoExportScope = 'municipio';
    window.geoExportMunis = [{ city: 'Belém', uf: 'PA', value: 4, q_mass: 1, q_vol: 0 }];
    window.geoExportMuniRead = { loading: false, loadError: null };
    expect(pedir('geo').erro).toBe(false);
  });

  it('the rows that do export say they are the basket’s', () => {
    stubRegistry(filtered());
    window.exportActiveTableCSV({ view: 'concentration', summary: { basket: ['P1'] }, database: 'ibge_pevs' });
    expect(lastCsv.split('\n')[1]).toContain('cesta selecionada');
    expect(lastCsv).not.toContain('todos os produtos');
  });
});

// ── The per-product series under a sub-UF recorte, and the basket × UF crossing (v1.108.2) ──
// The per-product series are NATIONAL: under a sub-UF recorte the file carried the whole
// country's numbers in rows its recorte_geografico column labelled with the mesorregião. No
// state of the recorte changes that, so the file is refused in all three — waiting would not
// help, and "carregando-recorte" would promise a file that never comes. The aggregate series,
// meanwhile, needs the basket's UF cube beside a UF subset, and had no reason of its own while
// that cube loaded or after it failed.
describe('exportActiveTableCSV — per-product series under a sub-UF recorte, and the basket × UF cross', () => {
  const filtered = (extra) => ({
    products: PRODUCTS,
    productTS: { P1: [{ y: 2020, v: 1.0, q: 2.0 }] },
    ts: [{ y: 2020, v: 1, q_mass: 1, q_vol: 0, q_count: 0 }],
    ufData: [], ufLatestYear: 2020, ufYearPartial: false, basketGridPending: false,
    subUfLoading: false, subUfLoadError: null, geoComboPending: false, geoComboLoadError: null,
    ...extra,
  });
  const pedir = (view, summary = {}) => window.prepareTableCSV({ view, summary, database: 'ibge_ppm' });

  it.each(['product_profile', 'product_compare'])(
    '%s: a sub-UF recorte refuses in every state — the series exist only nationally', (view) => {
      for (const estado of [{ subUfLoading: true }, { subUfLoadError: 'HTTP 503' }, { subUfLoaded: true }]) {
        stubRegistry(filtered({ subUfRequested: true, ...estado }));
        expect(pedir(view, { munis: ['1505809'] }), JSON.stringify(estado))
          .toMatchObject({ erro: true, motivo: 'recorte-nao-se-aplica' });
      }
    });

  it.each(['product_profile', 'product_compare'])('%s: counter-proof — no recorte, the series export', (view) => {
    stubRegistry(filtered({ subUfRequested: false }));
    expect(pedir(view).erro).toBe(false);
  });

  it.each(['overview', 'value'])('%s: the basket × UF cross on its way, or failed, has its own reason', (view) => {
    stubRegistry(filtered({ geoComboPending: true }));
    expect(pedir(view, { basket: ['P1'], states: ['PA'] })).toMatchObject({ erro: true, motivo: 'carregando-cesta-uf' });
    stubRegistry(filtered({ geoComboLoadError: 'HTTP 503' }));
    expect(pedir(view, { basket: ['P1'], states: ['PA'] })).toMatchObject({ erro: true, motivo: 'falha-cesta-uf' });
    stubRegistry(filtered());
    expect(pedir(view, { basket: ['P1'], states: ['PA'] }).erro).toBe(false); // counter-proof
  });

  it('a sub-UF reason comes first: the recorte is what the file waits for', () => {
    stubRegistry(filtered({ subUfLoading: true, geoComboPending: true }));
    expect(pedir('overview', { mesos: ['1502'], basket: ['P1'] })).toMatchObject({ motivo: 'carregando-recorte' });
  });
});

// ── The per-product series of a subset of UFs (v1.108.3) ─────────────────────────────
// Under a UF subset the per-product series are the selected UFs' own (window.productTSByUf).
// Until v1.108.3 they were Brazil's, and a file exported under a UF filter carried them without
// a word: Pará's Leite at R$ 90 bi. While the UFs' read is on its way, or after it failed,
// applyFilters holds the series EMPTY, so there is nothing true to write: the file is refused
// with a reason of its own. Resolved, every row says whose series it is.
describe('exportActiveTableCSV — per-product series of a UF subset', () => {
  const filtered = (extra) => ({
    products: PRODUCTS,
    productTS: { P1: [{ y: 2020, v: 1.0, q: 2.0 }] },
    productUfRequested: true, productUfLoading: false, productUfLoadError: null,
    productUfUnavailable: false, productPriceBase: null,
    ...extra,
  });
  const pedir = (view, summary) => window.prepareTableCSV({ view, summary, database: 'ibge_ppm' });
  const linhas = () => lastCsv.replace('﻿', '').split('\n');
  const VIEWS = ['product_profile', 'product_compare'];
  afterEach(() => { delete window.dataStore; });

  it.each(VIEWS)('%s: the UFs’ series on their way refuse with "carregando-series-uf"', (view) => {
    stubRegistry(filtered({ productUfLoading: true, productTS: {} }));
    expect(pedir(view, { states: ['PA'] })).toMatchObject({ erro: true, motivo: 'carregando-series-uf' });
    expect(lastDownloadName).toBeUndefined();
  });

  it.each(VIEWS)('%s: a failed read refuses with "falha-series-uf", ahead of "loading"', (view) => {
    stubRegistry(filtered({ productUfLoadError: 'HTTP 503', productUfLoading: true, productTS: {} }));
    expect(pedir(view, { states: ['PA'] })).toMatchObject({ erro: true, motivo: 'falha-series-uf' });
  });

  it.each(VIEWS)('%s: resolved, every row names the UFs, sorted', (view) => {
    stubRegistry(filtered());
    window.exportActiveTableCSV({ view, summary: { states: ['PA', 'AM'] }, database: 'ibge_ppm' });
    const [cabecalho, primeira] = linhas();
    expect(cabecalho.split(';')).toContain('abrangencia_geografica');
    // One prose list, as the ABNT citation writes it (v1.108.61; it read "AM, PA", which the
    // comma made the CSV quote). A longer list still has a comma, and is still quoted.
    expect(primeira).toContain(';AM e PA;');
    window.exportActiveTableCSV({ view, summary: { states: ['PA', 'AM', 'AC'] }, database: 'ibge_ppm' });
    expect(linhas()[1]).toContain(';"AC, AM e PA";');
  });

  it('a banco with no series by UF keeps the national ones, and the file says so', () => {
    stubRegistry(filtered({ productUfUnavailable: true }));
    window.exportActiveTableCSV({ view: 'product_compare', summary: { states: ['PA'] }, database: 'un_comtrade' });
    expect(linhas()[1]).toContain(';Brasil (este banco não tem séries por UF);');
  });

  it('no UF subset: the series are Brazil’s, and the file says that too', () => {
    stubRegistry(filtered({ productUfRequested: false }));
    window.exportActiveTableCSV({ view: 'product_compare', summary: {}, database: 'ibge_ppm' });
    expect(linhas()[1]).toContain(';Brasil;');
  });

  it('the UFs’ month joins the file’s: a month apart names none, the same month is named', () => {
    const OUTUBRO = { column: 'val_real_ipca_brl', month: '2026-10', fxDate: null };
    const correcao = () => linhas()[1].slice(linhas()[1].lastIndexOf(';') + 1).replace(/^"|"$/g, '');
    window.dataStore = { get: () => ({ priceBase: OUTUBRO }) };
    stubRegistry(filtered({ productPriceBase: { column: null, month: '2026-09', fxDate: null } }));
    window.exportActiveTableCSV({ view: 'product_compare', summary: { states: ['PA'] }, database: 'ibge_ppm' });
    expect(correcao()).toBe(CORRECAO);
    stubRegistry(filtered({ productPriceBase: { column: null, month: '2026-10', fxDate: null } }));
    window.exportActiveTableCSV({ view: 'product_compare', summary: { states: ['PA'] }, database: 'ibge_ppm' });
    expect(correcao()).toBe('IPCA · Brasil, a preços de outubro de 2026');
  });
});

// ── Whose series, in UN COMTRADE: the reporter (v1.108.38) ─────────────────────────────────
// The per-product series of UN COMTRADE are a REPORTER's: Brasil by default, every reporter
// ("Mundo") under rp=ALL, or the countries chosen. Until v1.108.38 the abrangencia_geografica
// column read only the UF filter, which this banco does not have, so every file said "Brasil":
// with every reporter, over the world's numbers. The column now says what the filter strip says,
// from the same resolver (the REAL chipFmt and scopeChips, imported above); several countries,
// which the chip only counts, go by name, as the UFs do.
describe('exportActiveTableCSV — per-product series of UN COMTRADE name their reporter', () => {
  const COMTRADE = { id: 'un_comtrade', short: 'UN COMTRADE', status: 'live',
    provides: ['product', 'flow', 'partner', 'quality'] };
  const PAM = { id: 'ibge_pam', short: 'IBGE PAM', status: 'live', provides: ['product', 'geo', 'quality'] };
  // A reporter universe as /api/countries serves it, cut to four.
  const UNIVERSE = {
    reporters: [
      { code: '076', iso: 'BRA', name: 'Brasil' },
      { code: '156', iso: 'CHN', name: 'China' },
      { code: '842', iso: 'USA', name: 'Estados Unidos' },
      { code: '032', iso: 'ARG', name: 'Argentina' },
    ],
    partners: [{ code: '156', iso: 'CHN', name: 'China' }],
  };
  const CASTANHA = { code: '080121', name: 'Castanha-do-pará com casca', family: 'mass' };
  const SERIES = {
    products: [CASTANHA],
    productTS: { '080121': [{ y: 2004, v: 12.5, q: 30.1 }, { y: 2005, v: 14.0, q: 28.7 }] },
    productUfRequested: false, productUfLoading: false, productUfLoadError: null,
    productUfUnavailable: false, productPriceBase: null,
  };
  const exportar = (view, summary, banco = COMTRADE, filtered = SERIES) => {
    stubRegistry(filtered);
    window.bancoById = () => banco;
    window.exportActiveTableCSV({ view, summary, database: banco.id });
  };
  // The column, row by row. No cell here holds a ';', so splitting on it is safe.
  const abrangencias = () => {
    const [cabecalho, ...linhas] = lastCsv.replace('﻿', '').split('\n');
    const i = cabecalho.split(';').indexOf('abrangencia_geografica');
    return linhas.map((l) => l.split(';')[i]);
  };
  // What the filter strip writes beside the screen (window.activeFilterChips, the strip's own list).
  const chipDoReporter = (summary) =>
    window.activeFilterChips(summary, COMTRADE).find((c) => c.k === 'País declarante').v;

  beforeEach(() => { window.comtradeCountries = () => UNIVERSE; });
  afterEach(() => { delete window.comtradeCountries; });

  it.each(['product_profile', 'product_compare'])(
    '%s: every reporter — each row says "Mundo", as the chip does, never "Brasil"', (view) => {
      exportar(view, { reporters: '__all__' });
      expect(abrangencias()).toEqual(['Mundo (4)', 'Mundo (4)']);
      expect(chipDoReporter({ reporters: '__all__' })).toBe('Mundo (4)');
    });

  it('one country: its name, as the chip writes it', () => {
    exportar('product_profile', { reporters: ['CHN'] });
    expect(abrangencias()).toEqual(['China', 'China']);
    expect(chipDoReporter({ reporters: ['CHN'] })).toBe('China');
  });

  it('several countries, which the chip only counts: by name, sorted, in one cell', () => {
    exportar('product_compare', { reporters: ['USA', 'ARG'] });
    expect(chipDoReporter({ reporters: ['USA', 'ARG'] })).toBe('2 países');
    // The comma makes the CSV quote the cell.
    expect(abrangencias()).toEqual(['"Argentina, Estados Unidos"', '"Argentina, Estados Unidos"']);
  });

  it('Brasil by default: the one case the old column got right, and still gets', () => {
    exportar('product_profile', {});
    expect(abrangencias()).toEqual(['Brasil', 'Brasil']);
    expect(chipDoReporter({})).toBe('Brasil');
  });

  it('the label the filter menu published wins, as it does on the chip', () => {
    // The apply path hands the strip a ready label (summary.reporter); a restored link carries
    // only the codes, resolved against the universe. The file follows whichever the chip shows.
    exportar('product_profile', { reporters: '__all__', reporter: 'Mundo (203)' });
    expect(abrangencias()[0]).toBe('Mundo (203)');
    expect(chipDoReporter({ reporters: '__all__', reporter: 'Mundo (203)' })).toBe('Mundo (203)');
  });

  it('before the country list arrives, the file says what the chip says then', () => {
    window.comtradeCountries = () => null;
    exportar('product_profile', { reporters: ['CHN'] });
    expect([abrangencias()[0], chipDoReporter({ reporters: ['CHN'] })]).toEqual(['CHN', 'CHN']);
    exportar('product_profile', { reporters: '__all__' });
    expect([abrangencias()[0], chipDoReporter({ reporters: '__all__' })]).toEqual(['Mundo', 'Mundo']);
  });

  it('a banco without the reporter axis ignores one left in the selection: IBGE keeps its rule', () => {
    exportar('product_profile', { reporters: '__all__' }, PAM);
    expect(abrangencias()).toEqual(['Brasil', 'Brasil']);
    exportar('product_profile', { reporters: '__all__', states: ['PA', 'AM'] }, PAM,
      { ...SERIES, productUfRequested: true });
    expect(abrangencias()).toEqual(['AM e PA', 'AM e PA']);
  });
});

// ── Counts (v1.108.0): one column per thing counted ──────────────────────────
// Until v1.108.0 every file had ONE qtd_contagem_un column, and for the PPM it carried the
// herd's heads plus a year's eggs: Mato Grosso 2025 would read 3.883.600.000 "unidades".
describe('exportActiveTableCSV — a count column per thing counted', () => {
  // PPM count products as the API serves them; the groups come from the REAL rule.
  const BOVINO = { code: '2670', name: 'Bovino', family: 'count', measure_kind: 'stock', unit_native: 'Cabeças' };
  const OVOS = { code: '2685', name: 'Ovos de galinha', family: 'count', measure_kind: 'flow', unit_native: 'Mil dúzias' };
  // No banco holds eggs and counted fruits together today; this one proves the refusal.
  const ABACAXI = { code: '40092', name: 'Abacaxi', family: 'count', unit_native: 'Mil frutos' };
  const withCounts = (products, rest = {}) => {
    const codes = products.map((p) => p.code);
    return { products, selectedProducts: codes, countGroups: window.countGroups(products, codes), ...rest };
  };
  // Mato Grosso 2025 as measured on prod, in mi un: 80,4 mi heads, 3,80 bi eggs.
  const MT = {
    uf: 'MT', name: 'Mato Grosso', region: 'Centro-Oeste', value: 900, q_mass: 0, q_vol: 0,
    q_count_stock: 80.4, q_count_flow: 3803.2,
  };
  const GEO = { ufData: [MT], ufLatestYear: 2025, ufYearPartial: false, basketGridPending: false };
  const header = () => lastCsv.replace('﻿', '').split('\n')[0].split(';');
  const firstRow = () => lastCsv.replace('﻿', '').split('\n')[1].split(';');
  const cell = (col) => firstRow()[header().indexOf(col)];

  it('the aggregate series carries the herd and the eggs in two named columns, never their sum', () => {
    stubRegistry(withCounts([BOVINO, OVOS], {
      ts: [{ y: 2025, v: 1, q_mass: 0, q_vol: 0, q_count_stock: 80.4, q_count_flow: 3803.2 }],
    }));
    window.exportActiveTableCSV({ view: 'overview', summary: {}, database: 'ibge_ppm' });
    expect(header()).toEqual(['ano', 'valor_BRL', 'qtd_massa_t', 'qtd_volume_m3',
      'efetivo_cabecas', 'qtd_ovos', 'abrangencia_geografica', 'correcao_monetaria']);
    expect(cell('efetivo_cabecas')).toBe('80400000');     // heads
    expect(cell('qtd_ovos')).toBe('3803200000');          // eggs
    expect(lastCsv).not.toContain('3883600000');          // heads + eggs, the old column
  });

  it('every geography file carries the same two columns: UF, região and município', () => {
    stubRegistry(withCounts([BOVINO, OVOS], {
      ...GEO,
      regionData: [{ id: 'CO', label: 'Centro-Oeste', value: 900, q_mass: 0, q_vol: 0,
        q_count_stock: 80.4, q_count_flow: 3803.2 }],
    }));
    window.exportActiveTableCSV({ view: 'geo', summary: {}, database: 'ibge_ppm' });
    expect([cell('efetivo_cabecas'), cell('qtd_ovos')]).toEqual(['80400000', '3803200000']);

    window.geoExportScope = 'region';
    window.exportActiveTableCSV({ view: 'geo', summary: {}, database: 'ibge_ppm' });
    expect(header()[1]).toBe('regiao');
    expect([cell('efetivo_cabecas'), cell('qtd_ovos')]).toEqual(['80400000', '3803200000']);

    window.geoExportScope = 'municipio';
    window.geoExportMunis = [{ city: 'Cáceres', uf: 'MT', value: 1, q_mass: 0, q_vol: 0,
      q_count_stock: 1.1, q_count_flow: 2.5 }];
    window.exportActiveTableCSV({ view: 'geo', summary: {}, database: 'ibge_ppm' });
    expect(header()[1]).toBe('municipio');
    expect([cell('efetivo_cabecas'), cell('qtd_ovos')]).toEqual(['1100000', '2500000']);
  });

  it('the concentration file too', () => {
    stubRegistry(withCounts([BOVINO, OVOS], GEO));
    window.exportActiveTableCSV({ view: 'concentration', summary: {}, database: 'ibge_ppm' });
    expect([cell('efetivo_cabecas'), cell('qtd_ovos')]).toEqual(['80400000', '3803200000']);
  });

  it('a herd-only basket has the herd column alone', () => {
    stubRegistry(withCounts([BOVINO], GEO));
    window.exportActiveTableCSV({ view: 'geo', summary: {}, database: 'ibge_ppm' });
    expect(header().filter((h) => /^(efetivo|qtd)_/.test(h) && !/massa|volume/.test(h)))
      .toEqual(['efetivo_cabecas']);
  });

  it('products that count different things get no column, as they get no map', () => {
    stubRegistry(withCounts([OVOS, ABACAXI], GEO));
    window.exportActiveTableCSV({ view: 'geo', summary: {}, database: 'ibge_ppm' });
    expect(header().some((h) => /ovos|frutos|unidade/.test(h))).toBe(false);
  });

  it('the territory comparison builds one series per count group, each in its own column', () => {
    const ROWS = [
      { year: 2025, uf: 'MT', value: 900, q_mass: 0, q_vol: 0, q_count_stock: 80.4, q_count_flow: 3803.2 },
    ];
    stubRegistry(withCounts([BOVINO, OVOS], { yearStart: 2025, yearEnd: 2025 }));
    window.UF_DATA = [{ uf: 'MT', name: 'Mato Grosso', region: 'CO' }];
    window.dataStore = { get: () => ({ ufYearly: ROWS, products: [BOVINO, OVOS] }) };
    try {
      window.exportActiveTableCSV({
        view: 'territory_compare', database: 'ibge_ppm', summary: {}, conventions: CONV,
        territoryCompare: { items: [{ level: 'uf', code: 'MT' }] },
      });
      expect(header().slice(0, 9)).toEqual(['ano', 'territorio', 'nivel', 'codigo', 'valor_BRL',
        'massa_t', 'volume_m3', 'efetivo_cabecas', 'qtd_ovos']);
      expect([cell('efetivo_cabecas'), cell('qtd_ovos')]).toEqual(['80400000', '3803200000']);
    } finally {
      for (const k of ['UF_DATA', 'dataStore']) delete window[k];
    }
  });
});

// ── A selection with no product (v1.108.31) ─────────────────────────────────────────────────
// A perspective that reads the selection (views.js `readsBasket`) shows one sentence instead of
// its numbers when the selection holds no product, and its file refuses with the same reason.
// Measured on 2026-11-29 under PPM with `pb=-`, before: Geografia and Concentração wrote the whole
// banco with "cesta selecionada" in every row; Visão geral and Valor × Volume wrote 52 years with
// no value and quantity 0; the per-product files refused with "O recorte atual não deixou nenhuma
// linha", as if the period or the geography had emptied them.
describe('prepareTableCSV — a selection with no product refuses, with the reason', () => {
  const VAZIA = (emptySelection) => ({
    products: PRODUCTS,
    selectedProducts: [],
    emptySelection,
    // What the file would carry without the gate: the whole banco's grid and a series of years
    // with no value — the very rows it wrote before v1.108.31.
    ts: [{ y: 2023, v: null, q_mass: 0, q_vol: 0 }, { y: 2024, v: null, q_mass: 0, q_vol: 0 }],
    ufData: [{ uf: 'MG', name: 'Minas Gerais', region: 'Sudeste', value: 29079, q_mass: 1, q_vol: 0 }],
    ufLatestYear: 2024,
    basketGridPending: false,
    qualityFlags: [{ id: 'OK', label: 'Sem ressalva', count: 5, share: 1 }],
  });
  const comRegistro = (filtered) => {
    stubRegistry(filtered);
    // The registry's own flag (views.js): Qualidade describes the banco's whole acervo by design.
    window.viewById = (id) => ({ id, exportable: true, readsBasket: id !== 'quality' });
  };
  const LEEM_A_SELECAO = ['overview', 'value', 'product_profile', 'product_compare', 'geo',
    'territory_compare', 'concentration'];

  it('each reason has its own motivo, on every exportable perspective that reads the selection', () => {
    const esperado = { none: 'sem-produto', 'not-in-banco': 'produtos-de-outro-banco',
      'outside-origin': 'produtos-fora-da-origem' };
    for (const [emptySelection, motivo] of Object.entries(esperado)) {
      comRegistro(VAZIA(emptySelection));
      for (const view of LEEM_A_SELECAO) {
        expect(window.prepareTableCSV({ view, summary: {}, database: 'ibge_ppm' }), `${emptySelection} ${view}`)
          .toEqual({ erro: true, motivo, banco: 'IBGE PEVS' });
      }
    }
  });

  it('nothing is written: the direct export of the same scene leaves no file', () => {
    comRegistro(VAZIA('none'));
    for (const view of ['geo', 'overview', 'concentration']) {
      window.exportActiveTableCSV({ view, summary: {}, database: 'ibge_ppm' });
    }
    expect(lastCsv).toBeUndefined();
    expect(lastDownloadName).toBeUndefined();
  });

  it('a perspective that does not read the selection exports as before (Qualidade)', () => {
    comRegistro(VAZIA('none'));
    const p = window.prepareTableCSV({ view: 'quality', summary: {}, database: 'ibge_ppm' });
    expect(p.erro).toBeFalsy();
    expect(p.linhas).toBe(1);
  });

  it('with a product selected, nothing changes: the grid is written', () => {
    comRegistro({ ...VAZIA(null), selectedProducts: PRODUCTS });
    const p = window.prepareTableCSV({ view: 'geo', summary: {}, database: 'ibge_ppm' });
    expect(p.erro).toBeFalsy();
    expect(p.linhas).toBe(1);
  });
});

// ── v1.108.38: the CSV says what the chips say, and writes the small numbers ─────────────────
// One column of the file by its header, every data row. The cells read here hold no ';' (a
// cell with a comma is quoted, and none of these has a semicolon), so splitting on it is safe.
const colunaDoCsv = (nome) => {
  const [cabecalho, ...linhas] = lastCsv.replace('\ufeff', '').split('\n');
  const i = cabecalho.split(';').indexOf(nome);
  return i < 0 ? undefined : linhas.map((l) => l.split(';')[i]);
};
const cabecalhoDoCsv = () => lastCsv.replace('\ufeff', '').split('\n')[0].split(';');

// ── A small number keeps four significant digits (v1.108.38) ───────────────────────────────
// In nominal R$, PAM's soja is worth R$ 0,003 to R$ 0,15 a year from 1974 to 1982: the old
// currencies carried to reais (historical_currency_factors). The file wrote whole reais and a
// price with four decimals, so it wrote 0 for that value and 0 for the price up to 1988, a
// measurement the data does not have. The numbers are PAM's as production served them on
// 2026-12-04 (/api/snapshot?banco=ibge_pam&currency=BRL&correction=Nominal: soja 40124, and the
// aggregate series).
describe('exportActiveTableCSV — a small number keeps four significant digits, never 0', () => {
  const SOJA = { code: '40124', name: 'Soja (em grão)', family: 'mass' };
  const NOMINAL = { ...CONV, correction: 'Nominal' };
  const ponto = (y, v, q) => ({ y, v, q, vPriced: v, qPriced: q });   // mi R$, mil t
  const SOJA_TS = [
    ponto(1974, 2.8235770909090913e-9, 7876.527),
    ponto(1982, 1.4895476545454545e-7, 12836.047),
    ponto(1988, 0.0002611324578181818, 18016.17),
    ponto(1996, 4824.633, 23166.874),
  ];

  it('the per-product value and price of the old currencies are written, not rounded to 0', () => {
    stubRegistry({ products: [SOJA], productTS: { 40124: SOJA_TS } });
    window.exportActiveTableCSV({ view: 'product_profile', summary: {}, database: 'ibge_pam', conventions: NOMINAL });
    // R$ 0,0028 in 1974, R$ 0,149 in 1982: the file wrote 0 and 0. 1988 lost its decimal (261).
    expect(colunaDoCsv('valor_BRL')).toEqual(['"0,002824"', '"0,149"', '"261,1"', '4824633000']);
    // R$ por tonelada: "0" up to 1988 with four decimals. 1996 keeps its four, as before.
    expect(colunaDoCsv('preco_implicito_BRL'))
      .toEqual(['"0,0000000003585"', '"0,0000000116"', '"0,00001449"', '"208,2557"']);
    // Millions of tonnes already had their digits: written as before.
    expect(colunaDoCsv('quantidade')).toEqual(['7876527', '12836047', '18016170', '23166874']);
  });

  it('so is the aggregate series: the whole PAM was worth R$ 0,017 in 1974', () => {
    stubRegistry({ products: [SOJA], ts: [{ y: 1974, v: 1.740735018181818e-11, q_mass: 163491.97788, q_vol: 0 }] });
    window.exportActiveTableCSV({ view: 'overview', summary: {}, database: 'ibge_pam', conventions: NOMINAL });
    expect(colunaDoCsv('valor_BRL')).toEqual(['"0,01741"']);
    expect(colunaDoCsv('qtd_massa_t')).toEqual(['163491978']);
    expect(colunaDoCsv('qtd_volume_m3')).toEqual(['0']);       // a measured zero is still 0
  });

  it('a quantity under one unit is written in the geography file, not 0', () => {
    // 0,4 t is 0,0004 mil t in the grid: Math.round wrote 0, which reads "nothing produced".
    stubRegistry({ products: PRODUCTS, ufData: [], ufLatestYear: 2021, ufYearPartial: false, basketGridPending: false });
    window.geoExportScope = 'municipio';
    window.geoExportMunis = [{ city: 'Belém', uf: 'PA', value: 0.0000004, q_mass: 0.0004, q_vol: 0.0000002 }];
    window.exportActiveTableCSV({ view: 'geo', summary: {}, database: 'ibge_pevs' });
    expect(['valor_BRL', 'qtd_massa_t', 'qtd_volume_m3'].map((c) => colunaDoCsv(c)[0]))
      .toEqual(['"0,4"', '"0,4"', '"0,2"']);
  });

  it('Comparativo entre territórios goes through the same cells: its Math.round of its own is gone', () => {
    stubRegistry({ products: PRODUCTS, yearStart: 2021, yearEnd: 2021 });
    window.UF_DATA = [{ uf: 'AP', name: 'Amapá', region: 'N' }];
    window.dataStore = {
      get: () => ({ ufYearly: [{ year: 2021, uf: 'AP', value: 0.0000004, q_mass: 0.0004, q_vol: 0 }], products: PRODUCTS }),
    };
    try {
      window.exportActiveTableCSV({
        view: 'territory_compare', database: 'ibge_pevs', summary: {}, conventions: CONV,
        territoryCompare: { items: [{ level: 'uf', code: 'AP' }] },
      });
      expect(['valor_BRL', 'massa_t', 'volume_m3'].map((c) => colunaDoCsv(c)[0])).toEqual(['"0,4"', '"0,4"', '0']);
    } finally {
      for (const k of ['UF_DATA', 'dataStore']) delete window[k];
    }
  });

  it('a quality share is written as the quality screens write it: never "0,00%", never "100,00%"', () => {
    // fmtPctPart, the screens' rule since v1.108.28. toFixed(2) wrote a marca under 0,005% of the
    // rows as "0,00%" and one above 99,995% as "100,00%" while another marca still had rows.
    stubRegistry({
      products: PRODUCTS,
      qualityFlags: [
        { id: 'OK', label: 'Sem ressalva', count: 99996, share: 0.99996 },
        { id: 'AREA_INCONSISTENT', label: 'Área plantada menor que a colhida', count: 3, share: 0.00003 },
        { id: 'INCOMPLETE', label: 'Sem valor nem quantidade', count: 1, share: 0.00001 },
      ],
    });
    window.exportActiveTableCSV({ view: 'quality', summary: {}, database: 'ibge_pevs' });
    expect(colunaDoCsv('participacao')).toEqual(['"99,996%"', '"0,003%"', '"0,001%"']);
  });
});

// The countries of a /api/countries universe, cut to four reporters and three partners.
const BRA = { code: '076', iso: 'BRA', name: 'Brasil' };
const CHN = { code: '156', iso: 'CHN', name: 'China' };
const USA = { code: '842', iso: 'USA', name: 'Estados Unidos' };
const ARG = { code: '032', iso: 'ARG', name: 'Argentina' };
const PAISES = { reporters: [BRA, CHN, USA, ARG], partners: [CHN, USA, ARG] };
const UN_COMTRADE = { id: 'un_comtrade', short: 'UN COMTRADE', status: 'live',
  provides: ['product', 'flow', 'partner', 'quality'] };
const MDIC_COMEX = { id: 'mdic_comex', short: 'MDIC COMEX', status: 'live',
  provides: ['product', 'geo', 'flow', 'partner', 'monthly', 'quality'] };
const IBGE_PAM = { id: 'ibge_pam', short: 'IBGE PAM', status: 'live', provides: ['product', 'geo', 'quality'] };
// Three municípios of the Pará: two in the Metropolitana de Belém, one in the Marajó.
const MESH_PA = [
  { cityCode: '1501402', cityName: 'Belém', uf: 'PA', meso: { code: '1503', name: 'Metropolitana de Belém' } },
  { cityCode: '1500800', cityName: 'Ananindeua', uf: 'PA', meso: { code: '1503', name: 'Metropolitana de Belém' } },
  { cityCode: '1501808', cityName: 'Breves', uf: 'PA', meso: { code: '1502', name: 'Marajó' } },
];

// ── The aggregate series says whose it is, by the per-product rule (v1.108.38) ───────────────
// Visão geral and Valor × Volume write one series a year with no column saying whose: under UN
// COMTRADE with every reporter it was the world's, under a UF subset the UFs'. The column the
// per-product file carries since v1.108.3 now closes this one too, from ONE rule (abrangenciaDe):
// the reporter in UN COMTRADE, the recorte or the UFs in the IBGE bancos, else Brasil — and
// "Brasil (este banco não tem séries por UF)" when the series could not follow the UFs.
describe('exportActiveTableCSV — the aggregate series says whose it is, by the per-product rule', () => {
  const TS = [{ y: 2024, v: 1, q_mass: 1, q_vol: 0 }];
  const SERIES = { P1: [{ y: 2024, v: 1000, q: 1 }] };
  const abrangenciaDe = (view, summary, banco, filtered = {}) => {
    stubRegistry({ products: PRODUCTS, ts: TS, productTS: SERIES, ...filtered });
    window.bancoById = () => banco;
    window.exportActiveTableCSV({ view, summary, database: banco.id });
    return (colunaDoCsv('abrangencia_geografica') || [])[0];    // undefined: no such column
  };
  // The same scene through both files, which must agree.
  const nosDois = (summary, banco, agregada, porProduto) => [
    abrangenciaDe('overview', summary, banco, agregada),
    abrangenciaDe('product_profile', summary, banco, porProduto),
  ];
  beforeEach(() => { window.comtradeCountries = () => PAISES; });
  afterEach(() => { delete window.comtradeCountries; delete window.geoMesh; });

  it('UN COMTRADE: the reporter, as the chip says it — every reporter is "Mundo", never "Brasil"', () => {
    expect(nosDois({ reporters: '__all__' }, UN_COMTRADE)).toEqual(['Mundo (4)', 'Mundo (4)']);
    expect(nosDois({ reporters: ['CHN'] }, UN_COMTRADE)).toEqual(['China', 'China']);
    expect(nosDois({}, UN_COMTRADE)).toEqual(['Brasil', 'Brasil']);
  });

  it('several reporters, which the chip only counts: by name, in one cell', () => {
    expect(nosDois({ reporters: ['USA', 'ARG'] }, UN_COMTRADE))
      .toEqual(['"Argentina, Estados Unidos"', '"Argentina, Estados Unidos"']);
  });

  it('a UF subset: the UFs, when the series were summed from their grid', () => {
    expect(nosDois({ states: ['PA', 'AM'] }, IBGE_PAM,
      { productUfRequested: true, tsFromGrid: true }, { productUfRequested: true }))
      .toEqual(['AM e PA', 'AM e PA']);
  });

  it('a UF subset the series could not follow: Brazil, said as such, in both files', () => {
    expect(nosDois({ states: ['PA'] }, IBGE_PAM,
      { productUfRequested: true, tsFromGrid: false }, { productUfRequested: true, productUfUnavailable: true }))
      .toEqual(['Brasil (este banco não tem séries por UF)', 'Brasil (este banco não tem séries por UF)']);
  });

  it('no UF subset: Brasil, in both files', () => {
    expect(nosDois({}, IBGE_PAM, { tsFromGrid: true })).toEqual(['Brasil', 'Brasil']);
  });

  it('a sub-UF recorte: the aggregate names it, the municípios included', () => {
    // The per-product files refuse a recorte (their series go no finer than a UF), so only the
    // aggregate reaches this branch.
    window.geoMesh = () => MESH_PA;
    const recortado = { subUfActive: true, tsFromGrid: true, productUfRequested: false };
    expect(abrangenciaDe('overview', { mesos: ['1502'] }, IBGE_PAM, recortado)).toBe('Marajó (PA)');
    // Joined as prose since v1.108.39, as the facets of one level are (no comma, no quotes).
    expect(abrangenciaDe('value', { munis: ['1501808', '1500800'] }, IBGE_PAM, recortado))
      .toBe('Ananindeua (PA) e Breves (PA)');
  });

  // v1.108.61: a whole region goes by the name the filter gives it, with the other UFs beside it
  // by abbreviation (a file never counts). The column listed the nine abbreviations of the
  // Nordeste while the filter, after this version, says "Nordeste". The registry is data.js's
  // own, taken at collection time: tests above stub window.UF_DATA and then delete it.
  const UF_DATA_REAL = window.UF_DATA;
  it('a whole region: its name, as the filter says it, in both files', () => {
    window.UF_DATA = UF_DATA_REAL;
    try {
      const NE = UF_DATA_REAL.filter((u) => u.region === 'NE').map((u) => u.uf);
      const porUf = [{ productUfRequested: true, tsFromGrid: true }, { productUfRequested: true }];
      expect(nosDois({ states: NE }, IBGE_PAM, ...porUf)).toEqual(['Nordeste', 'Nordeste']);
      expect(nosDois({ states: [...NE, 'MG'] }, IBGE_PAM, ...porUf))
        .toEqual(['Nordeste e MG', 'Nordeste e MG']);
      expect(nosDois({ states: ['SP', ...NE, 'MG'] }, IBGE_PAM, ...porUf))
        .toEqual(['"Nordeste, MG e SP"', '"Nordeste, MG e SP"']);
      // No whole region: every abbreviation, in the same prose list (it read "BA, PE").
      expect(nosDois({ states: ['PE', 'BA'] }, IBGE_PAM, ...porUf)).toEqual(['BA e PE', 'BA e PE']);
    } finally {
      delete window.UF_DATA;
    }
  });

  // v1.108.61: the ABNT citation names the UFs as this column does (it counted them, quoting the
  // chip's "1 nação · 3 UFs"), from the same function: filterSummary.ufsLongText, through the
  // geoLongText the two chip paths call. Its text is computed here as those paths compute it, so
  // the column and the citation cannot describe one selection in two texts.
  it('the column says what the ABNT citation says, for every selection of UFs', () => {
    window.UF_DATA = UF_DATA_REAL;
    try {
      const ufsOf = (r) => UF_DATA_REAL.filter((u) => u.region === r).map((u) => u.uf);
      const porUf = [{ productUfRequested: true, tsFromGrid: true }, { productUfRequested: true }];
      const citacao = (ufs) => window.filterSummary.geoLongText({
        hasGeo: true, statesSize: ufs.length, statesTotal: 27,
        munisSize: 0, munisTotal: 0, muniSliceable: false, muniUniverseUnknown: false,
        longa: null, ufs,
      });
      const semAspas = (celula) => celula.replace(/^"(.*)"$/, '$1');
      for (const [ufs, texto] of [
        [['PE'], 'PE'],
        [['PE', 'BA', 'CE'], 'BA, CE e PE'],
        [[...ufsOf('NE'), 'MG'], 'Nordeste e MG'],
        [[...ufsOf('S'), ...ufsOf('NE')], 'Nordeste e Sul'],
      ]) {
        expect(citacao(ufs)).toBe(texto);
        expect(nosDois({ states: ufs }, IBGE_PAM, ...porUf).map(semAspas)).toEqual([texto, texto]);
      }
    } finally {
      delete window.UF_DATA;
    }
  });
});

// ── recorte_geografico names the municípios chosen (v1.108.38) ─────────────────────────────
// subUfChipText names the meso, micro, intermediária and imediata facets and leaves the município
// one to the Geografia chip, which counts it ("1 UF · 2 municípios"). The file took the text
// alone, so a selection of municípios wrote "sem recorte sub-UF" beside those municípios' numbers.
describe('exportActiveTableCSV — recorte_geografico names the municípios chosen', () => {
  const GRADE = { products: PRODUCTS, ufData: [{ uf: 'PA', name: 'Pará', region: 'Norte', value: 5, q_mass: 1, q_vol: 0 }],
    ufLatestYear: 2024, ufYearPartial: false, basketGridPending: false };
  const recorteDe = (summary) => {
    stubRegistry(GRADE);
    window.geoMesh = () => MESH_PA;
    window.exportActiveTableCSV({ view: 'geo', summary, database: 'ibge_pevs' });
    return colunaDoCsv('recorte_geografico')[0];
  };
  afterEach(() => { delete window.geoMesh; });

  it('a selection of municípios alone: their names, each with its UF, sorted', () => {
    // Joined as prose since v1.108.39 (geoDrill.recorteTerritorial).
    expect(recorteDe({ munis: ['1501808', '1500800'] })).toBe('Ananindeua (PA) e Breves (PA)');
  });

  it('beside another facet, after it, as the chip orders the facets', () => {
    expect(recorteDe({ mesos: ['1502'], munis: ['1501808'] })).toBe('Marajó (PA) · Breves (PA)');
    expect(recorteDe({ mesos: ['1502'] })).toBe('Marajó (PA)');     // as before
  });

  it('every município of the mesh does not narrow, and an empty list neither: "sem recorte sub-UF"', () => {
    // The rule applyFilters sums by (dataFilters.geoFacetSets): a proper, non-empty part.
    expect(recorteDe({ munis: ['1501402', '1500800', '1501808'] })).toBe('sem recorte sub-UF');
    expect(recorteDe({ munis: [] })).toBe('sem recorte sub-UF');
  });
});

// ── recorte_geografico never counts, and names only what the data covers (v1.108.39) ──────────
// The file took the facets from the chip, which counts past two: three mesorregiões wrote
// "3 recortes (PA)" here. It takes the long form of geoDrill.recorteTerritorial now, which names
// every one. The municípios it names are the ones the data covers (dataFilters' rule), so a link
// that pairs the Marajó with Belém by hand no longer names a município whose numbers are not in it.
describe('exportActiveTableCSV — recorte_geografico names every facet, and only the municípios covered', () => {
  const GRADE = { products: PRODUCTS, ufData: [{ uf: 'PA', name: 'Pará', region: 'Norte', value: 5, q_mass: 1, q_vol: 0 }],
    ufLatestYear: 2024, ufYearPartial: false, basketGridPending: false };
  // MESH_PA plus a third mesorregião of the Pará and one of the Amazonas, so three mesorregiões
  // are a proper part of the mesh.
  const MALHA = [
    ...MESH_PA,
    { cityCode: '1500107', cityName: 'Abaetetuba', uf: 'PA', meso: { code: '1504', name: 'Nordeste Paraense' } },
    { cityCode: '1302603', cityName: 'Manaus', uf: 'AM', meso: { code: '1303', name: 'Centro Amazonense' } },
  ];
  const recorteDe = (summary) => {
    stubRegistry(GRADE);
    window.geoMesh = () => MALHA;
    window.exportActiveTableCSV({ view: 'geo', summary, database: 'ibge_pevs' });
    return colunaDoCsv('recorte_geografico')[0];
  };
  afterEach(() => { delete window.geoMesh; });

  it('three mesorregiões: each by name, not "3 recortes (PA)"', () => {
    expect(recorteDe({ mesos: ['1503', '1502', '1504'] }))
      .toBe('"Marajó, Metropolitana de Belém e Nordeste Paraense (PA)"');
  });

  it('a mesorregião and municípios in it: all of them', () => {
    expect(recorteDe({ mesos: ['1503'], munis: ['1501402', '1500800'] }))
      .toBe('Metropolitana de Belém (PA) · Ananindeua (PA) e Belém (PA)');
  });

  it('a município outside the chosen mesorregião (a hand-edited link) is not named: "0 municípios"', () => {
    expect(recorteDe({ mesos: ['1502'], munis: ['1501402'] })).toBe('Marajó (PA) · 0 municípios');
  });

  it('the aggregate series says the same in abrangencia_geografica: every facet by name', () => {
    stubRegistry({ products: PRODUCTS, ts: [{ y: 2024, v: 1, q_mass: 1, q_vol: 0 }],
      productTS: { P1: [{ y: 2024, v: 1000, q: 1 }] },
      subUfActive: true, tsFromGrid: true, productUfRequested: false });
    window.geoMesh = () => MALHA;
    window.bancoById = () => IBGE_PAM;
    window.exportActiveTableCSV({ view: 'overview', summary: { mesos: ['1503', '1502', '1504'] }, database: 'ibge_pam' });
    expect(colunaDoCsv('abrangencia_geografica')[0])
      .toBe('"Marajó, Metropolitana de Belém e Nordeste Paraense (PA)"');
  });
});

// ── The trade files say the flow, and UN COMTRADE's the partner (v1.108.38) ────────────────
// No file said either: a file of COMEX's imports read the same as one of its exports, and a
// UN COMTRADE file of Brazil → China the same as one of Brazil → every partner. Both columns come
// from the resolver behind the filter strip (window.axisScopeChips), so each says what its chip
// says; several partners, which the chip only counts ("2 de 3"), go by name. The quality file
// takes neither: its reads are the whole banco's, whatever the flow and the partner.
describe('exportActiveTableCSV — the trade files say the flow, and UN COMTRADE the partner', () => {
  const GRADE = {
    products: PRODUCTS,
    ts: [{ y: 2024, v: 1, q_mass: 1, q_vol: 0 }],
    productTS: { P1: [{ y: 2024, v: 1000, q: 1 }] },
    ufData: [{ uf: 'MT', name: 'Mato Grosso', region: 'Centro-Oeste', value: 5, q_mass: 1, q_vol: 0 }],
    regionData: [{ id: 'CO', label: 'Centro-Oeste', value: 5, q_mass: 1, q_vol: 0 }],
    ufLatestYear: 2024, ufYearPartial: false, basketGridPending: false,
    qualityFlags: [{ id: 'OK', label: 'Sem ressalva', count: 1, share: 1 }],
    yearStart: 2024, yearEnd: 2024,
  };
  const exportar = (view, summary, banco, extra = {}) => {
    stubRegistry(GRADE);
    window.bancoById = () => banco;
    window.exportActiveTableCSV({ view, summary, database: banco.id, ...extra });
  };
  const chip = (summary, banco, k) => (window.activeFilterChips(summary, banco).find((c) => c.k === k) || {}).v;
  beforeEach(() => {
    window.comtradeCountries = () => PAISES;
    window.UF_DATA = [{ uf: 'MT', name: 'Mato Grosso', region: 'CO' }];
    window.dataStore = { get: () => ({ ufYearly: [{ year: 2024, uf: 'MT', value: 5, q_mass: 1, q_vol: 0 }], products: PRODUCTS }) };
  });
  afterEach(() => { for (const k of ['comtradeCountries', 'UF_DATA', 'dataStore']) delete window[k]; });

  // Every COMEX file drawn from flow-scoped reads: the series, the grid, the territories.
  const ARQUIVOS_COMEX = [
    ['overview', {}], ['product_profile', {}], ['geo', {}], ['geo', { scope: 'region' }],
    ['concentration', {}], ['territory_compare', { territoryCompare: { items: [{ level: 'uf', code: 'MT' }] } }],
  ];

  it.each(ARQUIVOS_COMEX)('COMEX %s %j: the flow chosen closes every row, as the chip names it', (view, opts) => {
    const { scope, ...extra } = opts;
    if (scope) window.geoExportScope = scope;
    exportar(view, { flow: 'import' }, MDIC_COMEX, extra);
    expect(cabecalhoDoCsv().slice(-2)).toEqual(['fluxo', 'correcao_monetaria']);
    expect(new Set(colunaDoCsv('fluxo'))).toEqual(new Set(['Importação']));
    expect(chip({ flow: 'import' }, MDIC_COMEX, 'Fluxo')).toBe('Importação');
    // COMEX has no country filter: no partner column.
    expect(colunaDoCsv('parceiro')).toBeUndefined();
  });

  it('every flow, and the label the filter menu published, as the chip shows them', () => {
    exportar('overview', {}, MDIC_COMEX);
    expect(colunaDoCsv('fluxo')).toEqual(['Todos os fluxos']);
    expect(chip({}, MDIC_COMEX, 'Fluxo')).toBe('Todos os fluxos');
    exportar('overview', { flow: 'export', fluxo: 'Exportação' }, MDIC_COMEX);
    expect(colunaDoCsv('fluxo')).toEqual(['Exportação']);
  });

  it('UN COMTRADE: the flow and the partner, in both series files', () => {
    for (const view of ['overview', 'product_compare']) {
      exportar(view, { flow: 'export', partners: ['CHN'] }, UN_COMTRADE);
      expect(cabecalhoDoCsv().slice(-3)).toEqual(['fluxo', 'parceiro', 'correcao_monetaria']);
      expect([colunaDoCsv('fluxo')[0], colunaDoCsv('parceiro')[0]]).toEqual(['Exportação', 'China']);
    }
    expect(chip({ partners: ['CHN'] }, UN_COMTRADE, 'Parceiro')).toBe('China');
  });

  it('several partners, which the chip only counts: by name, sorted; every partner as the chip says it', () => {
    exportar('overview', { partners: ['USA', 'CHN'] }, UN_COMTRADE);
    expect(chip({ partners: ['USA', 'CHN'] }, UN_COMTRADE, 'Parceiro')).toBe('2 de 3');
    expect(colunaDoCsv('parceiro')).toEqual(['"China, Estados Unidos"']);
    exportar('overview', {}, UN_COMTRADE);
    expect(colunaDoCsv('parceiro')).toEqual(['Todos (3)']);
    expect(chip({}, UN_COMTRADE, 'Parceiro')).toBe('Todos (3)');
  });

  it('the quality file takes neither: its reads are the whole banco’s', () => {
    for (const banco of [MDIC_COMEX, UN_COMTRADE]) {
      exportar('quality', { flow: 'export', partners: ['CHN'] }, banco);
      expect(cabecalhoDoCsv()).toEqual(['marca', 'descricao', 'linhas', 'participacao']);
    }
  });

  it('a banco without the axes gets neither column, whatever the selection carries', () => {
    exportar('overview', { flow: 'export', partners: ['CHN'] }, IBGE_PAM);
    expect([colunaDoCsv('fluxo'), colunaDoCsv('parceiro')]).toEqual([undefined, undefined]);
  });
});

// ── The series files say the PEVS half and the industrialization level (v1.108.38) ─────────
// The server narrows every series read by both axes: the half through the series filters, the
// level through the codes it keeps (seam._apply_levels). Until v1.108.38 only the grid files said
// so, and a PEVS series file of the planted half read the same as one of both halves. The series
// files now close their rows with the grid files' columns, from the one list of axes the flow and
// the partner use, in its order: half, level, flow, partner. No test covered the level column
// before this block: it needs a banco in window.BANCOS, which the tests above never set.
describe('exportActiveTableCSV — the series files say the PEVS half and the industrialization level', () => {
  const IBGE_PEVS = { id: 'ibge_pevs', short: 'IBGE PEVS', status: 'live', provides: ['product', 'geo', 'quality'] };
  const GRADE = {
    products: PRODUCTS,
    ts: [{ y: 2024, v: 1, q_mass: 1, q_vol: 0 }],
    productTS: { P1: [{ y: 2024, v: 1000, q: 1 }] },
    ufData: [{ uf: 'PA', name: 'Pará', region: 'Norte', value: 5, q_mass: 1, q_vol: 0 }],
    ufLatestYear: 2024, ufYearPartial: false, basketGridPending: false,
    qualityFlags: [{ id: 'OK', label: 'Sem ressalva', count: 1, share: 1 }],
  };
  const exportar = (view, summary, banco = IBGE_PEVS) => {
    stubRegistry(GRADE);
    window.bancoById = () => banco;
    window.exportActiveTableCSV({ view, summary, database: banco.id });
  };
  // The named columns as [column, first cell] of the file just written.
  const eixos = (...colunas) => colunas.map((c) => [c, (colunaDoCsv(c) || [])[0]]);
  // What closes the header after a given column.
  const cauda = (depoisDe) => {
    const h = cabecalhoDoCsv();
    return h.slice(h.indexOf(depoisDe) + 1);
  };
  beforeEach(() => {
    window.BANCOS = [IBGE_PEVS, IBGE_PAM, MDIC_COMEX, UN_COMTRADE];
    window.comtradeCountries = () => PAISES;
  });
  afterEach(() => { delete window.BANCOS; delete window.comtradeCountries; });

  const SERIES = ['overview', 'value', 'product_profile', 'product_compare'];

  it.each(SERIES)('PEVS %s: the half and the level, after abrangencia_geografica', (view) => {
    exportar(view, { tabela: '289', niveis: ['commodity_pura'] });
    expect(cauda('abrangencia_geografica'))
      .toEqual(['tabela_sidra', 'nivel_industrializacao', 'correcao_monetaria']);
    expect(eixos('tabela_sidra', 'nivel_industrializacao'))
      .toEqual([['tabela_sidra', 'Extração vegetal (nativa)'], ['nivel_industrializacao', 'Commodity Pura']]);
  });

  // tabela_sidra has one definition in every file: the half, or the halves, the row's numbers
  // come from. A row of the aggregate series sums what the filter chose, as a grid row does, so
  // both say the filter; a row of the per-product file is one product, and says its own half.
  it('the files that sum products: the grid file’s names and cells, every half and level by default', () => {
    const TODOS = window.nivelOptionsFor('ibge_pevs').map((o) => o.value);
    const CASOS = [
      [{}, ['ambas as metades', 'todos os níveis']],
      [{ tabela: 'all', niveis: TODOS }, ['ambas as metades', 'todos os níveis']],
      [{ tabela: '291', niveis: ['commodity_pura', 'manufaturado_industrial'] },
        ['Silvicultura (plantada)', 'Commodity Pura + Manufaturado Industrial']],
    ];
    for (const [summary, [metade, nivel]] of CASOS) {
      for (const view of ['geo', 'overview', 'value']) {
        exportar(view, summary);
        expect(eixos('tabela_sidra', 'nivel_industrializacao'), `${view} ${JSON.stringify(summary)}`)
          .toEqual([['tabela_sidra', metade], ['nivel_industrializacao', nivel]]);
      }
    }
  });

  // Madeira em tora, lenha and carvão vegetal exist in BOTH halves under one name (codes 3435/
  // 3457, 3434/3456, 3433/3455). Under both halves the per-product file has two rows a year with
  // the same `produto`, and until this column named each row's half only the code told them
  // apart: "ambas as metades" on every row.
  const MADEIRAS = {
    ...GRADE,
    products: [
      { code: '3435', name: 'Madeira em tora', family: 'volume', tabela: '289' },
      { code: '3457', name: 'Madeira em tora', family: 'volume', tabela: '291' },
    ],
    productTS: { 3435: [{ y: 2024, v: 1, q: 1 }], 3457: [{ y: 2024, v: 5, q: 3 }] },
  };
  // [codigo, produto, tabela_sidra, nivel_industrializacao] of each row of the file just written.
  const linhasDoProduto = () => {
    const [cod, prod, metade, nivel] = ['codigo', 'produto', 'tabela_sidra', 'nivel_industrializacao']
      .map((c) => colunaDoCsv(c));
    return cod.map((c, i) => [c, prod[i], metade[i], nivel[i]]);
  };

  it.each(['product_profile', 'product_compare'])(
    'PEVS %s, both halves: two rows with the same name say different halves', (view) => {
      stubRegistry(MADEIRAS);
      window.bancoById = () => IBGE_PEVS;
      window.exportActiveTableCSV({ view, summary: {}, database: 'ibge_pevs' });
      expect(linhasDoProduto()).toEqual([
        ['3435', 'Madeira em tora', 'Extração vegetal (nativa)', 'todos os níveis'],
        ['3457', 'Madeira em tora', 'Silvicultura (plantada)', 'todos os níveis'],
      ]);
    });

  it('PEVS per product, one half chosen: every row says that half', () => {
    // As the server answers under tb=291: the planted half's series only.
    stubRegistry({ ...MADEIRAS, productTS: { 3457: MADEIRAS.productTS[3457] } });
    window.bancoById = () => IBGE_PEVS;
    window.exportActiveTableCSV({ view: 'product_compare', summary: { tabela: '291' }, database: 'ibge_pevs' });
    expect(linhasDoProduto()).toEqual([['3457', 'Madeira em tora', 'Silvicultura (plantada)', 'todos os níveis']]);
  });

  it('a product whose half the payload does not carry: the chosen half, or nothing under both', () => {
    // GRADE's P1 has no `tabela`. The file does not guess a half for it.
    exportar('product_compare', { tabela: '289' });
    expect(eixos('tabela_sidra')).toEqual([['tabela_sidra', 'Extração vegetal (nativa)']]);
    exportar('product_compare', {});
    expect(eixos('tabela_sidra')).toEqual([['tabela_sidra', '']]);
  });

  it('in the trade bancos, the level before the flow and the partner, in the grid file’s order', () => {
    exportar('geo', { flow: 'import' }, MDIC_COMEX);
    const daGrade = cauda('recorte_geografico');
    expect(daGrade).toEqual(['nivel_industrializacao', 'fluxo', 'correcao_monetaria']);
    exportar('overview', { flow: 'import' }, MDIC_COMEX);
    expect(cauda('abrangencia_geografica')).toEqual(daGrade);
    exportar('product_compare', { flow: 'export', partners: ['CHN'] }, UN_COMTRADE);
    expect(cauda('abrangencia_geografica'))
      .toEqual(['nivel_industrializacao', 'fluxo', 'parceiro', 'correcao_monetaria']);
    expect(eixos('nivel_industrializacao', 'fluxo', 'parceiro'))
      .toEqual([['nivel_industrializacao', 'todos os níveis'], ['fluxo', 'Exportação'], ['parceiro', 'China']]);
  });

  it('PAM has one table: the level, and no half', () => {
    exportar('overview', { tabela: '289' }, IBGE_PAM);
    expect(cauda('abrangencia_geografica')).toEqual(['nivel_industrializacao', 'correcao_monetaria']);
  });

  it('the quality file takes neither: its reads are the whole banco’s', () => {
    exportar('quality', { tabela: '289', niveis: ['commodity_pura'] });
    expect(cabecalhoDoCsv()).toEqual(['marca', 'descricao', 'linhas', 'participacao']);
  });
});
