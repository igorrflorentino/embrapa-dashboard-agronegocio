// sidraTables.test.js — the names of the SIDRA tables, and the guard that keeps them in one place.
//
// Until v1.108.84 every screen that named a SIDRA table held its own copy of the name, and the
// copies drifted: the "Origem da produção" filter wrote "Extração vegetal (nativa)" where the
// Cadastro de produtos wrote "Extração vegetal", and the PPM tables had names only in the
// Cadastro. This file pins the names where they are decided (sidraTables.js) and fails when a
// screen writes one of its own. The ids are held to config.py by
// tests/test_sidra_tables_registry.py.

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '@babel/parser';
import { describe, expect, it } from 'vitest';

import './sidraTables.js';
import './filtersSchema.js'; // window.TABELA_OPTIONS, derived from the registry

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('the registry of the SIDRA table names', () => {
  it('names every table of the three IBGE bancos, in the order the screens list them', () => {
    expect(window.SIDRA_TABLES).toEqual({
      ibge_pevs: [
        { value: '289', label: 'Extração vegetal (nativa)', short: 'extração' },
        { value: '291', label: 'Silvicultura (plantada)', short: 'silvicultura' },
      ],
      ibge_pam: [{ value: '5457', label: 'Lavoura plantada', short: 'lavoura' }],
      ibge_ppm: [
        { value: '3939', label: 'Rebanho (efetivo)', short: 'rebanho' },
        { value: '74', label: 'Produção animal', short: 'produção animal' },
      ],
    });
  });

  it('finds a table by banco and id, and answers null for one it does not name', () => {
    expect(window.sidraTable('ibge_ppm', 74)).toBe(window.SIDRA_TABLES.ibge_ppm[1]);
    expect(window.sidraTable('ibge_pevs', '291')).toBe(window.SIDRA_TABLES.ibge_pevs[1]);
    expect(window.sidraTable('ibge_ppm', '94')).toBeNull();
    expect(window.sidraTable('ibge_pevs', null)).toBeNull();
    expect(window.sidraTable('mdic_comex', 'ncm')).toBeNull();
    expect(window.sidraTablesOf('ibge_pam')).toBe(window.SIDRA_TABLES.ibge_pam);
    expect(window.sidraTablesOf('un_comtrade')).toBeNull();
  });

  it('cannot be changed by a screen that reads it', () => {
    expect(Object.isFrozen(window.SIDRA_TABLES)).toBe(true);
    for (const tables of Object.values(window.SIDRA_TABLES)) {
      expect(Object.isFrozen(tables)).toBe(true);
      tables.forEach((t) => expect(Object.isFrozen(t)).toBe(true));
    }
  });
});

describe('the "Origem da produção" filter takes its options from the registry', () => {
  it('lists "Ambas" and the PEVS tables, and no other banco', () => {
    // A banco listed here gets the table filter (FilterMenu), and the chip, the citation and
    // the CSV name it: the PPM tables are named in the registry and must not switch it on.
    expect(Object.keys(window.TABELA_OPTIONS)).toEqual(['ibge_pevs']);
    expect(window.TABELA_OPTIONS.ibge_pevs).toEqual([
      { value: 'all', label: 'Ambas' },
      ...window.SIDRA_TABLES.ibge_pevs,
    ]);
    expect(window.tabelaOptionsFor('ibge_ppm')).toBeNull();
    expect(window.tabelaOptionsFor('ibge_pam')).toBeNull();
  });

  it('holds copies, so a screen that edits an option cannot reach the registry', () => {
    const [, extracao] = window.TABELA_OPTIONS.ibge_pevs;
    expect(extracao).not.toBe(window.SIDRA_TABLES.ibge_pevs[0]);
    expect(Object.isFrozen(extracao)).toBe(false);
  });
});

// ── the guard: no screen writes a table name of its own ─────────────────────────────────────
//
// Every string a source file holds (string literals, template chunks and JSX text, read from
// its syntax tree, so comments are not strings) is checked in two ways:
//
//   - in EVERY file of src/ but the registry and the tests, no string may contain a registry
//     label as written ("Extração vegetal (nativa)", "Lavoura plantada"…);
//   - in the files that held a copy until v1.108.84, no string may BE, case aside, a label's
//     stem ("Extração vegetal", "Silvicultura", the Cadastro's drifted copy) or a short name
//     ("lavoura", the export coefficient's copy).
//
// The second test stays in those files because, everywhere else, the same words name other
// things: "Rebanho" is also a perspective (views.js) and a glossary category (glossary.js).
// What neither test sees is a table named in the middle of a sentence, in lower case: the
// PEVS "Origem da produção" hint in filtersSchema.js ("t291 silvicultura (plantada)") and the
// Cadastro's help text ("o PPM (rebanho e produção animal)") stay as prose on purpose, and a
// word in a sentence ("o valor da produção animal") cannot be told apart from a name there.
const MIGRATED = [
  'ui/filtersSchema.js',
  'ui/ViewCadastroProdutos.jsx',
  'ui/ViewsMultiSource.jsx',
  'ui/ViewCuration.jsx',
  'data/enrichment.js',
];

function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.jsx?$/.test(entry.name) && !/\.test\./.test(entry.name) ? [path] : [];
  });
}

// The strings of one file, from its syntax tree. Parse errors fail: a file read as nothing
// would pass the guard.
function stringsOf(code, file) {
  const ast = parse(code, { sourceType: 'module', plugins: ['jsx'], errorRecovery: true });
  expect(ast.errors.map((e) => `${file}: ${e.message}`)).toEqual([]);
  const out = [];
  const visit = (node) => {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'StringLiteral' || node.type === 'JSXText') out.push(node.value);
    if (node.type === 'TemplateElement') out.push(node.value.cooked ?? node.value.raw);
    for (const [key, child] of Object.entries(node)) {
      if (key === 'loc' || key === 'extra' || /comments$/i.test(key)) continue;
      if (Array.isArray(child)) child.forEach(visit);
      else if (child && typeof child === 'object') visit(child);
    }
  };
  visit(ast.program);
  return out;
}

const TABLES = Object.values(window.SIDRA_TABLES).flat();
const LABELS = TABLES.map((t) => t.label);
const fold = (s) => s.trim().toLocaleLowerCase('pt-BR');
const NAMES = new Set(TABLES.flatMap((t) => [t.label.split(' (')[0], t.short]).map(fold));

function copiesIn(code, file, { strict }) {
  return stringsOf(code, file)
    .filter((s) => LABELS.some((label) => s.includes(label)) || (strict && NAMES.has(fold(s))))
    .map((s) => `${file}: ${JSON.stringify(s)}`);
}

describe('no screen writes a SIDRA table name of its own', () => {
  const files = sourceFiles(SRC)
    .map((path) => relative(SRC, path).split('\\').join('/'))
    .filter((file) => file !== 'ui/sidraTables.js');

  it('reads the files it guards (a guard over nothing passes anything)', () => {
    expect(files.length).toBeGreaterThan(100);
    expect(files).toEqual(expect.arrayContaining(MIGRATED));
    // Every migrated file is read into strings, and the extractor sees JSX text too.
    for (const file of MIGRATED) {
      expect(stringsOf(readFileSync(join(SRC, file), 'utf8'), file).length).toBeGreaterThan(10);
    }
    expect(stringsOf('const a = <b title="x">texto</b>;', 'x.jsx')).toEqual(['x', 'texto']);
  });

  it('catches a copy in each form, and leaves comments and prose alone', () => {
    const copy = [
      "const a = { label: 'Extração vegetal (nativa)' };",
      'const b = <option>Silvicultura</option>;',
      'const c = `lavoura`;',
      "const d = 'Produção animal';",
    ].join('\n');
    expect(copiesIn(copy, 'x.jsx', { strict: true })).toEqual([
      'x.jsx: "Extração vegetal (nativa)"',
      'x.jsx: "Silvicultura"',
      'x.jsx: "lavoura"',
      'x.jsx: "Produção animal"',
    ]);
    // Outside the migrated files only the whole label counts.
    expect(copiesIn(copy, 'x.jsx', { strict: false })).toEqual([
      'x.jsx: "Extração vegetal (nativa)"',
      'x.jsx: "Produção animal"',
    ]);
    const prose = [
      '// Rebanho (efetivo) is the herd table.',
      "const e = 'Tipos de rebanho e produtos de origem animal.';",
      "const f = { label: 'Rebanho' };",
    ].join('\n');
    expect(copiesIn(prose, 'x.jsx', { strict: false })).toEqual([]);
  });

  it('finds no copy in any file', () => {
    const found = files.flatMap((file) =>
      copiesIn(readFileSync(join(SRC, file), 'utf8'), file, { strict: MIGRATED.includes(file) }));
    expect(found).toEqual([]);
  });
});
