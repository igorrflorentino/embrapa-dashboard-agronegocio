// hoverFormatGuard.test.js — a sweep: no Plotly template in the SPA formats a number itself.
//
// A d3 format inside a template (`%{y:,.2f}`, `%{y:.0%}`) fixes the decimals for every point,
// so it writes "0,00", or "0%", for a value that is not zero. Measured on 2026-12-04 in the
// Perfil do produto, PAM soja, nominal R$: after the currency reforms 1974 is R$ 0,0028 of
// value and R$ 3,6·10⁻¹⁰ per t, and the hover read "0,00" in 2 years of the value and 17 of
// the price. Over the acervo's national series, in nominal R$, 60 value points of PAM and 47
// of PPM read "0,00", and 238 price-per-tonne points across PAM, PEVS and PPM.
//
// The figure is the chart's to write: through ptBrHoverNumber (_base.jsx) for a magnitude, or
// window.fmtPctPart (seriesUtils.js) for a share, into `hovertext` or `customdata`; the
// template only inserts it (`%{hovertext}`, `%{customdata[0]}`).
//
// The sweep reads every string the SPA's sources hold, by the syntax tree, so comments are
// not read: string literals, and template literals with each `${…}` read as "…", so a format
// written around an expression is still caught. A number format is `%{name:…}`. A date format,
// `%{x|%Y}`, formats no number and passes.
//
// Counter-proof: over the tree before this fix it fails on 16 formats, in 14 templates of 13
// chart files.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse } from '@babel/parser';
import { describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, '..');
const REPO = resolve(SRC, '..', '..');

/** A number format inside a Plotly template: `%{name:format}`. */
const NUMBER_FORMAT = /%\{[^{}|:]*:[^{}]*\}/g;

/** The SPA's sources: every .js/.jsx under frontend/src but the tests. */
function sources(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) { out.push(...sources(path)); continue; }
    if (/\.jsx?$/.test(name) && !/\.test\./.test(name)) out.push(path);
  }
  return out;
}

/** Every string a source holds, with its line. */
export function stringsOf(code) {
  const ast = parse(code, { sourceType: 'module', plugins: ['jsx'], errorRecovery: true });
  const out = [];
  (function walk(node) {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'StringLiteral') out.push({ line: node.loc.start.line, text: node.value });
    if (node.type === 'TemplateLiteral') {
      out.push({ line: node.loc.start.line, text: node.quasis.map((q) => q.value.cooked ?? q.value.raw).join('…') });
    }
    for (const key of Object.keys(node)) {
      if (['loc', 'start', 'end', 'leadingComments', 'trailingComments', 'innerComments', 'extra'].includes(key)) continue;
      const value = node[key];
      if (Array.isArray(value)) value.forEach(walk);
      else if (value && typeof value.type === 'string') walk(value);
    }
  })(ast.program);
  return out;
}

/** The number formats in one source's strings: `{ line, format }`. */
export function numberFormatsIn(code) {
  return stringsOf(code).flatMap(({ line, text }) => (text.match(NUMBER_FORMAT) || []).map((format) => ({ line, format })));
}

describe('hoverFormatGuard — the detector', () => {
  it('finds a number format in a string literal, a template literal and around an expression', () => {
    const code = [
      "const a = { hovertemplate: '<b>%{x}</b>  %{y:,.2f}<extra></extra>' };",
      'const b = { hovertemplate: `${label}: %{x:.0%}<br>%{customdata[0]:,.0f}` };',
      'const c = { hovertemplate: `%{${key}:,.2f}` };',
    ].join('\n');
    expect(numberFormatsIn(code)).toEqual([
      { line: 1, format: '%{y:,.2f}' },
      { line: 2, format: '%{x:.0%}' },
      { line: 2, format: '%{customdata[0]:,.0f}' },
      { line: 3, format: '%{…:,.2f}' },
    ]);
  });

  it('passes a template that only inserts what the chart wrote, a date format and a comment', () => {
    const code = [
      "// a comment is not read: '%{y:,.2f}'",
      "const a = { hovertemplate: '<b>%{x}</b>  %{hovertext}<extra>%{fullData.name}</extra>' };",
      "const b = { hovertemplate: '%{customdata[0]}<br>%{customdata[1]}' };",
      "const c = { hovertemplate: '%{x|%d/%m/%Y %H:%M}' };",
    ].join('\n');
    expect(numberFormatsIn(code)).toEqual([]);
  });
});

describe('hoverFormatGuard — the SPA', () => {
  const files = sources(SRC);

  it('reads the chart sources (a sweep over nothing would pass)', () => {
    const names = files.map((f) => relative(REPO, f).replaceAll('\\', '/'));
    expect(names).toContain('frontend/src/charts/LineChart.jsx');
    expect(names).toContain('frontend/src/charts/Heatmap.jsx');
    const line = stringsOf(readFileSync(join(SRC, 'charts', 'LineChart.jsx'), 'utf8'));
    expect(line.some(({ text }) => text.includes('%{hovertext}'))).toBe(true);
  });

  it('holds no template that formats a number itself', () => {
    const found = files.flatMap((file) => numberFormatsIn(readFileSync(file, 'utf8'))
      .map(({ line, format }) => `${relative(REPO, file).replaceAll('\\', '/')}:${line} ${format}`));
    expect(found, 'Write the figure with ptBrHoverNumber (_base.jsx) or window.fmtPctPart into '
      + '`hovertext`/`customdata`, and insert it with %{hovertext} or %{customdata}.').toEqual([]);
  });
});
