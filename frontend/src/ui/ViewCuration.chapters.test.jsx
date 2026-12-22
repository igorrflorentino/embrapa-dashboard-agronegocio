// ViewCuration.chapters.test.jsx — the chapters of the editor's "agrupar por banco" mode.
//
// Until v1.108.84 the editor read a chapter from the CODE in every banco (enrichment.chapterOf):
// the PEVS one by splitting on '.', the prototype's code shape, so each SIDRA code made a
// "Grupo 3403" of its own (10 chapters of one row each over the production catalog, measured
// 2026-12-22), and the PAM and PPM ones by the first two digits, which filed their codes under
// NCM chapters ("40 · Outros", "26 · Outros", "32 · Outros"). Now the SIDRA bancos group by
// TABLE, named by the registry of the SIDRA table names (sidraTables.js), a banco with one
// chapter shows no chapter header, and an NCM/HS chapter takes the name the product picker
// gives it (window.SH_CHAPTERS), "Capítulo NN" when the nomenclature has none.
//
// The REAL store (data/enrichment.js, over a mocked fetch) and the REAL registries: every table
// name below is read from window.SIDRA_TABLES (sidraTables.test.js pins them), and every
// chapter name from window.SH_CHAPTERS, never copied.

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
// The registry the expectations read, loaded here and not only through the modules under test:
// with an older store or editor, the test must still fail on the chapters, not on a lookup.
import './sidraTables.js';
import './shChapters.js';

const row = (source, tabela, code, name, commodity, level = null) => ({
  source, tabela, code, name, commodity, agrupamento_nome: commodity, level,
});

// In each SIDRA banco the first row is NOT of the registry's first table, so the order shown
// is the registry's and not the rows'.
const WORKLIST = {
  rows: [
    row('ibge_pevs', '291', '3455', 'Carvão vegetal', 'Carvão vegetal'),
    row('ibge_pevs', '289', '3403', 'Açaí (fruto)', 'Açaí', 'commodity_pura'),
    row('ibge_pevs', '289', '3433', 'Carvão vegetal', 'Carvão vegetal'),
    row('ibge_pam', '5457', '40124', 'Soja (em grão)', 'Soja'),
    row('ibge_pam', '5457', '40151', 'Milho (em grão)', 'Milho'),
    row('ibge_ppm', '74', '2682', 'Leite', 'Leite'),
    row('ibge_ppm', '3939', '2670', 'Bovino', 'Bovino'),
    // Chapters 08, 15 and 44 have names in the nomenclature. Chapter 77 is reserved in the HS,
    // so no real code falls there and it has no name: the code below is made up.
    row('mdic_comex', 'ncm', '08013200', 'Castanha de caju sem casca', 'Castanha-de-caju'),
    row('mdic_comex', 'ncm', '15079019', 'Outros óleos de soja', 'Soja'),
    row('mdic_comex', 'ncm', '44039900', 'Outras madeiras em bruto', 'Madeira'),
    row('mdic_comex', 'ncm', '77000000', 'Código inventado num capítulo reservado', 'Madeira'),
  ],
};

const jsonRes = (body, { ok = true, status = 200 } = {}) =>
  Promise.resolve({ ok, status, json: () => Promise.resolve(body) });

const name = (banco, tabela) => window.sidraTable(banco, tabela).label;
const sh = (ch) => `${ch} · ${window.SH_CHAPTERS[ch]}`;

beforeAll(async () => {
  window.Icon = () => null;
  window.SectionHeader = ({ action }) => <div>{action}</div>;
  window.KpiCardSpark = ({ label, value }) => <div data-label={label}>{value}</div>;
  window.bancoById = (id) => ({ short: id });
  globalThis.fetch = vi.fn((url) => (String(url).includes('/attributes/worklist')
    ? jsonRes(WORKLIST) : jsonRes({}, { ok: false, status: 404 })));
  await import('../data/enrichment.js');
  await import('./ViewCuration.jsx');
  window.enrichment.worklist(); // starts the read
  await vi.waitFor(() => expect(window.enrichment.worklist()).toHaveLength(WORKLIST.rows.length));
});
afterEach(() => cleanup());

describe('enrichment.chaptersOf', () => {
  const chapters = (source, rows) =>
    window.enrichment.chaptersOf(source, rows).map((c) => [c.label, c.rows.map((r) => r.code)]);

  it('groups a SIDRA banco by table, named and ordered by the registry', () => {
    expect(chapters('ibge_pevs', [
      { code: '3455', tabela: '291' }, { code: '3403', tabela: '289' }, { code: '3433', tabela: '289' },
    ])).toEqual([
      [name('ibge_pevs', '289'), ['3403', '3433']],
      [name('ibge_pevs', '291'), ['3455']],
    ]);
    expect(chapters('ibge_ppm', [{ code: '2682', tabela: '74' }, { code: '2670', tabela: '3939' }]))
      .toEqual([[name('ibge_ppm', '3939'), ['2670']], [name('ibge_ppm', '74'), ['2682']]]);
    expect(chapters('ibge_pam', [{ code: '40124', tabela: '5457' }, { code: '40151', tabela: '5457' }]))
      .toEqual([[name('ibge_pam', '5457'), ['40124', '40151']]]);
  });

  it('puts a table the registry does not name after the named ones, by its id', () => {
    expect(chapters('ibge_ppm', [
      { code: '1', tabela: '94' }, { code: '2', tabela: null }, { code: '3', tabela: '3939' },
      { code: '4', tabela: '' }, { code: '5', tabela: 94 },
    ])).toEqual([
      [name('ibge_ppm', '3939'), ['3']],
      ['Tabela 94', ['1', '5']],
      ['Tabela não informada', ['2', '4']],
    ]);
  });

  it('keeps the NCM/HS chapters, in the order the rows reach them, named as the product picker names them', () => {
    expect(chapters('mdic_comex', [
      { code: '44039900' }, { code: '15079019' }, { code: '44071100' }, { code: '08013200' },
    ])).toEqual([
      [sh('44'), ['44039900', '44071100']],
      [sh('15'), ['15079019']],
      [sh('08'), ['08013200']],
    ]);
    expect(chapters('un_comtrade', [{ code: '120190', tabela: 'hs' }]))
      .toEqual([[sh('12'), ['120190']]]);
    // The picker's own text, not a copy: the label is the registry's name after the number.
    expect(sh('44')).toBe('44 · Madeira, carvão vegetal e obras de madeira');
  });

  it('reads "Capítulo NN" for a chapter the nomenclature does not name', () => {
    expect(chapters('mdic_comex', [{ code: '77000000' }])).toEqual([['Capítulo 77', ['77000000']]]);
  });

  it('no rows, no chapters', () => {
    expect(window.enrichment.chaptersOf('ibge_pevs', [])).toEqual([]);
    expect(window.enrichment.chaptersOf('mdic_comex', undefined)).toEqual([]);
  });
});

describe('the editor grouped by banco', () => {
  // What the table shows, top to bottom: banco rows, chapter headers and code rows.
  const shown = (container) => [...container.querySelectorAll('table.cur-table tbody tr')]
    .map((tr) => {
      if (tr.classList.contains('cur-bancorow')) return `banco ${tr.textContent.trim()}`;
      if (tr.classList.contains('cur-chaprow')) return `capítulo ${tr.textContent}`;
      return tr.querySelector('.cur-cell-code').textContent;
    });

  it('heads the SIDRA tables by name, the PAM not at all, and an unnamed NCM chapter by number', () => {
    const { container } = render(<window.ViewEnrichmentIndustrialization />);
    const banco = [...container.querySelectorAll('button.seg-opt')]
      .find((b) => b.textContent.includes('Banco'));
    fireEvent.click(banco);
    expect(shown(container)).toEqual([
      'banco ibge_pevs',
      `capítulo ${name('ibge_pevs', '289')}`, '3403', '3433',
      `capítulo ${name('ibge_pevs', '291')}`, '3455',
      // One table: no header, the rows straight under the banco.
      'banco ibge_pam', '40124', '40151',
      'banco ibge_ppm',
      `capítulo ${name('ibge_ppm', '3939')}`, '2670',
      `capítulo ${name('ibge_ppm', '74')}`, '2682',
      'banco mdic_comex',
      `capítulo ${sh('08')}`, '08013200',
      `capítulo ${sh('15')}`, '15079019',
      `capítulo ${sh('44')}`, '44039900',
      'capítulo Capítulo 77', '77000000',
    ]);
  });
});
