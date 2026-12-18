// chipCoverage.wiring.test.js — the chip texts follow a filter patched outside the menu, at the
// places that decide it: main.jsx (window.patchFilter and withChips) and the menu that
// publishes the texts (FilterMenu.buildChipSummary, applyAndClose).
//
// The unit tests next door lock what patchSummary and chipsToCompute DO. They cannot see whether
// main.jsx calls them, and main.jsx mounts the app on import, so no test can run withChips. Until
// v1.108.58 patchFilter merged the patch alone and withChips took any summary with `products`
// and `period` as finished: after an "Aplicar", a click into the Nordeste left the chip, the
// ABNT reference and the CSV window at "Brasil · 27 UFs". So this reads the sources, by syntax
// tree: a comment that mentions the right names cannot satisfy it.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse } from '@babel/parser';
import { describe, expect, it } from 'vitest';

import { CHIP_SOURCES, COMPUTED_CHIPS } from './chipCoverage.js';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const tree = (rel) => parse(readFileSync(join(SRC, rel), 'utf8'), { sourceType: 'module', plugins: ['jsx'] });

const SKIP = new Set(['loc', 'start', 'end', 'extra', 'leadingComments', 'trailingComments', 'innerComments']);
function walk(node, visit) {
  if (!node || typeof node.type !== 'string') return;
  visit(node);
  for (const [key, value] of Object.entries(node)) {
    if (SKIP.has(key)) continue;
    if (Array.isArray(value)) value.forEach((child) => walk(child, visit));
    else if (value && typeof value.type === 'string') walk(value, visit);
  }
}
const findAll = (root, test) => {
  const hits = [];
  walk(root, (n) => { if (test(n)) hits.push(n); });
  return hits;
};
const find = (root, test) => findAll(root, test)[0] || null;
const keyName = (prop) => prop.key && (prop.key.name ?? prop.key.value);
const objectKeys = (obj) => obj.properties.filter((p) => p.type === 'ObjectProperty').map(keyName);
const isCall = (n, name) => n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === name;
const sorted = (xs) => [...xs].sort();

describe('main.jsx — a patched filter gets its chip texts computed again (v1.108.58)', () => {
  const main = tree('main.jsx');

  it('window.patchFilter goes through patchSummary, not a bare merge', () => {
    const assign = find(main, (n) => n.type === 'AssignmentExpression'
      && n.left.type === 'MemberExpression'
      && n.left.object.name === 'window' && n.left.property.name === 'patchFilter');
    expect(assign, 'window.patchFilter = …').toBeTruthy();
    const setter = assign.right.body;
    expect(isCall(setter, 'setSummary'), 'patchFilter calls setSummary').toBe(true);
    const updater = setter.arguments[0];
    expect(updater.type).toBe('ArrowFunctionExpression');
    expect(isCall(updater.body, 'patchSummary'), 'the updater is patchSummary(s, patch)').toBe(true);
    expect(updater.body.arguments.map((a) => a.name))
      .toEqual([updater.params[0].name, assign.right.params[0].name]);
  });

  it('withChips asks chipsToCompute, computes the COMPUTED_CHIPS, and returns only the missing ones', () => {
    const fn = find(main, (n) => n.type === 'FunctionDeclaration' && n.id && n.id.name === 'withChips');
    expect(fn, 'function withChips').toBeTruthy();
    expect(find(fn, (n) => isCall(n, 'chipsToCompute')), 'chipsToCompute(…) inside withChips').toBeTruthy();
    const chips = find(fn, (n) => n.type === 'VariableDeclarator' && n.id.name === 'chips');
    expect(chips && chips.init.type, 'const chips = { … }').toBe('ObjectExpression');
    expect(sorted(objectKeys(chips.init))).toEqual(sorted(COMPUTED_CHIPS));
    // No return that writes a chip text itself: that is the "every chip, every time" shape, which
    // would overwrite the menu's texts or, on the old early return, none of them.
    const literal = findAll(fn, (n) => n.type === 'ReturnStatement' && n.argument
      && n.argument.type === 'ObjectExpression' && n.argument.properties.some((p) => p.type !== 'SpreadElement'));
    expect(literal.map((r) => objectKeys(r.argument))).toEqual([]);
  });
});

describe('FilterMenu.jsx — every chip text it publishes has its filter keys in CHIP_SOURCES', () => {
  const menu = tree('ui/FilterMenu.jsx');

  it('buildChipSummary returns exactly the texts CHIP_SOURCES maps', () => {
    const decl = find(menu, (n) => n.type === 'VariableDeclarator' && n.id.name === 'buildChipSummary');
    expect(decl, 'const buildChipSummary = …').toBeTruthy();
    const body = decl.init.body.body;
    const ret = body.find((n) => n.type === 'ReturnStatement');
    expect(ret && ret.argument.type).toBe('ObjectExpression');
    // A text added here without a row in CHIP_SOURCES would survive every patch.
    expect(sorted(objectKeys(ret.argument))).toEqual(sorted(Object.keys(CHIP_SOURCES)));
  });

  it('the filter keys CHIP_SOURCES names are the ones "Aplicar" publishes', () => {
    const apply = find(menu, (n) => isCall(n, 'onApply') && n.arguments[0]
      && n.arguments[0].type === 'ObjectExpression'
      && n.arguments[0].properties.some((p) => p.type === 'SpreadElement' && isCall(p.argument, 'buildChipSummary')));
    expect(apply, 'onApply({ ...buildChipSummary(), … })').toBeTruthy();
    const published = new Set(objectKeys(apply.arguments[0]));
    // A misspelt key (`regime` for `customs`) would never match a patch, and the text would stay.
    const named = [...new Set(Object.values(CHIP_SOURCES).flat())];
    expect(named.filter((k) => !published.has(k))).toEqual([]);
  });
});
