// chipCoverage.wiring.test.js — the chip texts follow a filter patched outside the menu, at the
// places that decide it: main.jsx (window.patchFilter and withChips) and the menu that
// publishes the texts (FilterMenu.buildChipSummary, applyAndClose).
//
// The unit tests next door lock what patchSummary and chipsToCompute DO. They cannot see whether
// main.jsx calls them, and main.jsx mounts the app on import, so no test can run withChips. Until
// v1.108.58 patchFilter merged the patch alone and withChips took any summary with `products`
// and `period` as finished: after an "Aplicar", a click into the Nordeste left the chip, the
// ABNT reference and the CSV window at "Brasil · 27 UFs". So this reads the sources, by syntax
// tree: a comment that mentions the right names cannot satisfy it. The last block holds the
// geography chip to its one formatter, and the three facts that make it always present, and the
// citation's long text to the chip's own arguments.

import { readdirSync, readFileSync } from 'node:fs';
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

// v1.108.58 — withChips wrote the geography chip with filterSummary.geoChipText, or, with no
// window.filterSummary, with chipFmt.geoStates, which only counted UFs: a whole region would
// have read "9 UFs" there. That branch could not run, for the three reasons the second test
// holds; it went, with the formatter, and the second test fails any change that would leave the
// chip without the one formatter it has now.
describe('main.jsx — the geography chip has one formatter, and it is always there (v1.108.58)', () => {
  const main = tree('main.jsx');
  const isWindowMember = (n, prop) => !!n && n.type === 'MemberExpression' && !n.computed
    && n.object.type === 'Identifier' && n.object.name === 'window' && n.property.name === prop;
  // Every source module of the SPA (tests excluded: they may delete the global, and never load
  // main.jsx, which mounts the app on import).
  const sourceFiles = (dir = '') => readdirSync(join(SRC, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = dir ? `${dir}/${e.name}` : e.name;
    if (e.isDirectory()) return sourceFiles(rel);
    return /\.jsx?$/.test(e.name) && !/\.test\.jsx?$/.test(e.name) ? [rel] : [];
  });

  it('withChips writes it with window.filterSummary.geoChipText, with no conditional and no fallback', () => {
    const fn = find(main, (n) => n.type === 'FunctionDeclaration' && n.id && n.id.name === 'withChips');
    const chips = find(fn, (n) => n.type === 'VariableDeclarator' && n.id.name === 'chips');
    const geo = chips.init.properties.find((p) => keyName(p) === 'geo');
    expect(geo.value.type, 'geo: <a local>').toBe('Identifier');
    const { init } = find(fn, (n) => n.type === 'VariableDeclarator' && n.id.name === geo.value.name);
    expect(init.type, `${geo.value.name} is a call, not a conditional`).toBe('CallExpression');
    expect(isWindowMember(init.callee.object, 'filterSummary'), 'window.filterSummary.…').toBe(true);
    expect(init.callee.property.name).toBe('geoChipText');
    expect(findAll(main, (n) => n.type === 'MemberExpression' && !n.computed
      && n.property.name === 'geoStates').length, 'chipFmt.geoStates').toBe(0);
  });

  it('it cannot be missing: a static import sets it at the top level, and no module unsets it', () => {
    // 1. main.jsx imports filterSummary.js statically. Every static import is evaluated before the
    //    importing module's body, and main.jsx's body is what starts the render that calls withChips.
    const imports = findAll(main, (n) => n.type === 'ImportDeclaration').map((n) => n.source.value);
    expect(imports).toContain('./ui/filterSummary.js');
    // 2. filterSummary.js sets window.filterSummary in a statement of its own top level: no condition.
    const setsIt = (s) => s.type === 'ExpressionStatement' && s.expression.type === 'AssignmentExpression'
      && isWindowMember(s.expression.left, 'filterSummary');
    expect(tree('ui/filterSummary.js').program.body.filter(setsIt)).toHaveLength(1);
    // 3. No other module writes it, deletes it or assigns it through Object.assign(window, …).
    const files = sourceFiles();
    expect(files.length, 'the sweep sees the SPA').toBeGreaterThan(100);
    const others = [];
    for (const rel of files.filter((f) => f !== 'ui/filterSummary.js')) {
      walk(tree(rel), (n) => {
        if (n.type === 'AssignmentExpression' && isWindowMember(n.left, 'filterSummary')) others.push(`${rel}: =`);
        if (n.type === 'UnaryExpression' && n.operator === 'delete' && isWindowMember(n.argument, 'filterSummary')) {
          others.push(`${rel}: delete`);
        }
        if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && !n.callee.computed
          && n.callee.object.name === 'Object' && n.callee.property.name === 'assign'
          && n.arguments[0] && n.arguments[0].type === 'Identifier' && n.arguments[0].name === 'window'
          && n.arguments.slice(1).some((a) => a.type === 'ObjectExpression' && objectKeys(a).includes('filterSummary'))) {
          others.push(`${rel}: Object.assign`);
        }
      });
    }
    expect(others).toEqual([]);
  });

  // v1.108.58: the ABNT citation quotes `geoLonga` before the chip, and a selection of UFs, which
  // had no long text, is named there now (filterSummary.geoLongText). Both paths build it from
  // ONE object of arguments, spread into the chip's call and into this one, so the chip and the
  // citation cannot describe two selections. withChips cannot run in a test (main.jsx mounts the
  // app on import), so its wiring is read here; the menu's is held the same way.
  it('the citation’s long text is geoLongText’s, over the very arguments of the chip', () => {
    const callOf = (root, name) => find(root, (n) => n.type === 'CallExpression'
      && n.callee.type === 'MemberExpression' && !n.callee.computed
      && isWindowMember(n.callee.object, 'filterSummary') && n.callee.property.name === name);
    const spreads = (call) => {
      const [arg] = call.arguments;
      return arg && arg.type === 'ObjectExpression'
        ? arg.properties.filter((p) => p.type === 'SpreadElement').map((p) => p.argument.name)
        : [];
    };
    const withChips = find(main, (n) => n.type === 'FunctionDeclaration' && n.id && n.id.name === 'withChips');
    const chips = find(withChips, (n) => n.type === 'VariableDeclarator' && n.id.name === 'chips').init;
    const buildChipSummary = find(tree('ui/FilterMenu.jsx'),
      (n) => n.type === 'VariableDeclarator' && n.id.name === 'buildChipSummary').init;
    const returned = buildChipSummary.body.body.find((n) => n.type === 'ReturnStatement').argument;
    for (const [where, root, published] of [
      ['main.jsx withChips', withChips, chips],
      ['FilterMenu buildChipSummary', buildChipSummary, returned],
    ]) {
      const chip = callOf(root, 'geoChipText');
      const longa = callOf(root, 'geoLongText');
      expect(longa, `${where}: window.filterSummary.geoLongText(…)`).toBeTruthy();
      expect(spreads(chip), `${where}: one object of arguments`).toHaveLength(1);
      expect(spreads(longa), `${where}: the chip's object`).toEqual(spreads(chip));
      // The text published as `geoLonga` is that call's.
      const prop = published.properties.find((p) => keyName(p) === 'geoLonga');
      expect(prop.value.type, `${where}: geoLonga: <a local>`).toBe('Identifier');
      const decl = find(root, (n) => n.type === 'VariableDeclarator' && n.id.name === prop.value.name);
      expect(decl.init, `${where}: ${prop.value.name} = geoLongText(…)`).toBe(longa);
    }
  });
});
