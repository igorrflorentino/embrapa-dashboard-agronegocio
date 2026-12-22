// cestaGuard.test.js — "cesta" only where there is a basket (2026-12-12).
//
// The basket (cesta) is the set of products the RESEARCHER chose in the filters (the glossary's
// "Cesta"). With none, the products on screen are the whole banco's, and a text that says "cesta"
// names a choice nobody made. Until 2026-12-12 PEVS opened on "Cesta mista", COMEX on "Todos os
// produtos da cesta compartilham a mesma família de unidade", a banco of counts on "Todos os
// produtos da cesta são contagens", and the Geografia and Concentração CSVs wrote "cesta
// selecionada" in their escopo_produto column with no basket at all. Each text, read alone,
// looked right.
//
// This sweep reads the SYNTAX TREE of every SPA source and requires each on-screen string with
// the word "cesta" or "cestas" ("cestaria", in a product's name, is another word) to sit under a
// condition that holds only with a basket. "Under" means: the consequent of a ternary or `if`
// whose test implies a basket, the alternate of one whose test denies it, the right side of an
// `&&` whose left implies it (of an `||` whose left denies it), or a statement after
// `if (<denies it>) return`. What implies a basket:
//   - applyFilters' flags that exist only with one (BANDEIRAS), and the values that are null
//     without one (NULAS_SEM_CESTA: the summary's own `basket`, the basket grid's load error);
//   - a const bound to such a test, followed through its initializer;
//   - a call to a function every non-null return of which sits under such a test
//     (window.cestaPorUf), checked here, not assumed;
//   - a component prop named in PROPS_DE_CESTA, provided EVERY place that passes it passes such
//     a test and its default is falsy (checked below, by its own test).
//
// Why the tree and not a render of every perspective with no basket: jsdom has no data, so each
// view sits in its loading state, and the texts this sweep exists for appear only under
// particular data (a convention with no value in the year, municípios that record only herds, a
// banco with no monthly series). A render sees the states its fixture builds; the tree sees every
// string. The screen of each perspective with no basket, over real data, was read once by the
// readings kit of this change.
//
// A new finding? Put the text under the basket's condition, with a version for no basket that
// says what it is about (the banco's products, the recorte). If "cesta" is right there with no
// condition the tree can see, register it in PERMITIDOS with the reason. An entry exempts only
// the words inside its snippet: another "cesta" in the same text still fails.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse } from '@babel/parser';
import { describe, expect, it } from 'vitest';

const AQUI = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(AQUI, '..');
const REPO = resolve(SRC, '..', '..');

// The word itself. JavaScript's `\b` is ASCII-only, so the boundary is any non-letter,
// non-digit, in Unicode: "cestaria" does not match, "Cesta mista" does.
export const CESTA = /(?<![\p{L}\p{N}_])cestas?(?![\p{L}\p{N}_])/iu;

// applyFilters' booleans that are true only with a basket that narrows the banco.
const BANDEIRAS = new Set(['basketNarrows', 'basketActive', 'basketGridPending']);
// Values that are null with no basket.
const NULAS_SEM_CESTA = new Set(['basket', 'basketGeoLoadError']);
// Component props that carry the answer from the caller; every caller is held to it.
export const PROPS_DE_CESTA = new Set(['comCesta', 'cesta']);

// ── What is accepted, and WHY ────────────────────────────────────────────────
// Each entry: the file, a literal snippet of the text and the reason. "It has always been like
// that" is NOT a reason; "the tree cannot see the condition, and here it is" is. The snippet
// covers the words "cesta" inside it and no other (`cobre`, below), as in the editorial sweep:
// until v1.108.83 an entry exempted the whole text that contained it, so the 'Cesta' entry let
// through any glossary.js text with the capitalised word, whatever else it said.
const PERMITIDOS = [
  { arquivo: 'frontend/src/ui/glossary.js', trecho: 'Cesta',
    razao: 'The glossary entry that DEFINES the term: its name, shown in the glossary whatever the '
      + 'filters, as every other term is.' },
  { arquivo: 'frontend/src/ui/glossary.js', trecho: 'soma essa cesta',
    razao: 'The definition of the glossary entry Cesta: it says what the term means, which holds '
      + 'with or without a basket in the filters.' },
  { arquivo: 'frontend/src/ui/CsvExportModal.jsx', trecho: 'para o arquivo sair com a cesta aplicada',
    razao: 'The reason carregando-cesta-por-uf, which csvExport.js emits only from basketGridPending '
      + '(true only with a basket): it lives in a dictionary of reasons, away from that condition.' },
];

// ── The sources ──────────────────────────────────────────────────────────────
function fontes(dir) {
  const saida = [];
  for (const nome of readdirSync(dir)) {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) { saida.push(...fontes(caminho)); continue; }
    if (!/\.jsx?$/.test(nome) || /\.test\./.test(nome) || nome === 'bootstrap-globals.js') continue;
    saida.push(caminho);
  }
  return saida;
}

const IGNORAR = new Set(['loc', 'start', 'end', 'leadingComments', 'trailingComments', 'innerComments',
  'extra', 'range', 'errors', 'comments', 'tokens']);
const FUNCOES = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression',
  'ObjectMethod', 'ClassMethod']);
// Attributes whose value is never read as text.
const ATRIBUTOS_TECNICOS = new Set(['className', 'key', 'id', 'htmlFor', 'ref', 'style', 'href', 'src']);

// One parsed source: the tree, and each node's parent (with the field and index it sits in).
export function analisar(codigo, arquivo) {
  const ast = parse(codigo, { sourceType: 'module', plugins: ['jsx'], errorRecovery: true });
  const pai = new Map();
  const nos = [];
  (function walk(no, p, campo, indice) {
    if (!no || typeof no.type !== 'string') return;
    pai.set(no, { no: p, campo, indice });
    nos.push(no);
    for (const k of Object.keys(no)) {
      if (IGNORAR.has(k)) continue;
      const v = no[k];
      if (Array.isArray(v)) v.forEach((c, i) => walk(c, no, k, i));
      else if (v && typeof v.type === 'string') walk(v, no, k, null);
    }
  })(ast.program, null, null, null);
  return { arquivo, pai, nos };
}

// ── Bindings: what an identifier is, from where it is read ───────────────────
function deDeclaracao(s, nome) {
  if (!s) return null;
  if (s.type === 'ExportNamedDeclaration') return deDeclaracao(s.declaration, nome);
  if (s.type === 'FunctionDeclaration' && s.id && s.id.name === nome) return { tipo: 'funcao', fn: s };
  if (s.type !== 'VariableDeclaration') return null;
  for (const d of s.declarations) {
    if (d.id.type === 'Identifier' && d.id.name === nome) {
      return { tipo: s.kind === 'const' ? 'const' : 'mutavel', init: d.init };
    }
    if (d.id.type === 'ObjectPattern') {
      for (const pr of d.id.properties) {
        if (pr.type !== 'ObjectProperty' || pr.computed) continue;
        const v = pr.value.type === 'AssignmentPattern' ? pr.value.left : pr.value;
        if (v.type === 'Identifier' && v.name === nome) return { tipo: 'desestruturado', chave: pr.key.name || pr.key.value };
      }
    }
  }
  return null;
}

function deParametro(prm, nome) {
  if (prm.type === 'Identifier' && prm.name === nome) return { tipo: 'param' };
  if (prm.type === 'AssignmentPattern') {
    if (prm.left.type === 'Identifier' && prm.left.name === nome) return { tipo: 'param' };
    return deParametro(prm.left, nome);
  }
  if (prm.type !== 'ObjectPattern') return null;
  for (const pr of prm.properties) {
    if (pr.type !== 'ObjectProperty' || pr.computed) continue;
    const comPadrao = pr.value.type === 'AssignmentPattern';
    const v = comPadrao ? pr.value.left : pr.value;
    if (v.type === 'Identifier' && v.name === nome) {
      return { tipo: 'prop', chave: pr.key.name || pr.key.value, padrao: comPadrao ? pr.value.right : null };
    }
  }
  return null;
}

function ligacao(nome, no, F) {
  let info = F.pai.get(no);
  while (info && info.no) {
    const p = info.no;
    if (FUNCOES.has(p.type)) {
      for (const prm of p.params) {
        const r = deParametro(prm, nome);
        if (r) return { ...r, F };
      }
    }
    if (p.type === 'BlockStatement' || p.type === 'Program') {
      for (const s of p.body) {
        const r = deDeclaracao(s, nome);
        if (r) return { ...r, F };
      }
    }
    info = F.pai.get(p);
  }
  return null;
}

// ── Functions every non-null return of which needs a basket ──────────────────
// `window.X = function …` and `window.X = X` across the SPA, filled by indexar().
const GLOBAIS = new Map();
const SO_COM_CESTA = new Map();

function indexar(arquivos) {
  for (const F of arquivos) {
    for (const no of F.nos) {
      if (no.type !== 'AssignmentExpression' || no.left.type !== 'MemberExpression') continue;
      const { object, property } = no.left;
      if (object.type !== 'Identifier' || object.name !== 'window' || property.type !== 'Identifier') continue;
      let fn = no.right;
      if (fn.type === 'Identifier') {
        const b = ligacao(fn.name, no, F);
        fn = b && b.tipo === 'funcao' ? b.fn : b && b.tipo === 'const' ? b.init : null;
      }
      if (fn && FUNCOES.has(fn.type)) GLOBAIS.set(property.name, { fn, F });
    }
  }
}

function funcaoDe(callee, F) {
  if (callee.type === 'Identifier') {
    const b = ligacao(callee.name, callee, F);
    if (b && b.tipo === 'funcao') return { fn: b.fn, F };
    if (b && b.tipo === 'const' && b.init && FUNCOES.has(b.init.type)) return { fn: b.init, F };
    return null;
  }
  if ((callee.type === 'MemberExpression' || callee.type === 'OptionalMemberExpression')
    && callee.object.type === 'Identifier' && callee.object.name === 'window'
    && callee.property.type === 'Identifier') {
    return GLOBAIS.get(callee.property.name) || null;
  }
  return null;
}

const ehNulo = (e) => !e || (e.type === 'NullLiteral')
  || (e.type === 'Identifier' && e.name === 'undefined');

// The values a function can return: each return's argument, through ternaries.
function retornos(fn) {
  const saida = [];
  const folhas = (e) => (e && e.type === 'ConditionalExpression'
    ? [...folhas(e.consequent), ...folhas(e.alternate)] : [e]);
  if (fn.body.type !== 'BlockStatement') return folhas(fn.body);
  (function walk(no) {
    if (!no || typeof no.type !== 'string') return;
    if (FUNCOES.has(no.type)) return;
    if (no.type === 'ReturnStatement') { saida.push(...folhas(no.argument)); return; }
    for (const k of Object.keys(no)) {
      if (IGNORAR.has(k)) continue;
      const v = no[k];
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v.type === 'string') walk(v);
    }
  })(fn.body);
  return saida;
}

function soComCesta(chamada, F) {
  const alvo = funcaoDe(chamada.callee, F);
  if (!alvo) return false;
  if (SO_COM_CESTA.has(alvo.fn)) return SO_COM_CESTA.get(alvo.fn);
  SO_COM_CESTA.set(alvo.fn, false);   // a recursive call proves nothing
  const valendo = retornos(alvo.fn).filter((r) => !ehNulo(r));
  const ok = valendo.length > 0 && valendo.every((r) => protegido(r, alvo.F, alvo.fn));
  SO_COM_CESTA.set(alvo.fn, ok);
  return ok;
}

// ── What a test says about the basket ────────────────────────────────────────
const nomePropriedade = (e) => (e.computed
  ? (e.property.type === 'StringLiteral' ? e.property.value : null)
  : e.property.name);
const ehMembro = (e) => e.type === 'MemberExpression' || e.type === 'OptionalMemberExpression';
const literal = (e) => ['StringLiteral', 'NumericLiteral', 'BooleanLiteral', 'NullLiteral'].includes(e.type)
  || (e.type === 'Identifier' && e.name === 'undefined');
const verdadeiro = (e) => (e.type === 'StringLiteral' && e.value !== '')
  || (e.type === 'NumericLiteral' && e.value !== 0) || (e.type === 'BooleanLiteral' && e.value);
function comparacao(e) {
  if (literal(e.right) && !literal(e.left)) return [e.left, e.right];
  if (literal(e.left) && !literal(e.right)) return [e.right, e.left];
  return [null, null];
}

// `e` is neither null nor undefined ⇒ there is a basket.
function naoNulo(e, F, vistos) {
  if (!e || vistos.has(e)) return false;
  vistos = new Set(vistos).add(e);
  if (e.type === 'Identifier') {
    const b = ligacao(e.name, e, F);
    if (!b) return false;
    if (b.tipo === 'const') return naoNulo(b.init, b.F, vistos);
    if (b.tipo === 'desestruturado') return NULAS_SEM_CESTA.has(b.chave);
    return false;
  }
  if (ehMembro(e)) return NULAS_SEM_CESTA.has(nomePropriedade(e)) || naoNulo(e.object, F, vistos);
  if (e.type === 'CallExpression' || e.type === 'OptionalCallExpression') return soComCesta(e, F);
  return false;
}

// `e` is truthy ⇒ there is a basket.
export function pos(e, F, vistosAntes = new Set()) {
  if (!e || vistosAntes.has(e)) return false;
  const vistos = new Set(vistosAntes).add(e);
  switch (e.type) {
    case 'UnaryExpression': return e.operator === '!' && neg(e.argument, F, vistos);
    case 'LogicalExpression':
      if (e.operator === '&&') return pos(e.left, F, vistos) || pos(e.right, F, vistos);
      if (e.operator === '||') return pos(e.left, F, vistos) && pos(e.right, F, vistos);
      return false;
    case 'ConditionalExpression': return pos(e.consequent, F, vistos) && pos(e.alternate, F, vistos);
    case 'BinaryExpression': {
      const [x, lit] = comparacao(e);
      if (!x) return false;
      if (e.operator === '!=' && ehNulo(lit)) return naoNulo(x, F, vistos);
      if ((e.operator === '===' || e.operator === '==') && !ehNulo(lit)) {
        return naoNulo(x, F, vistos) || (verdadeiro(lit) && pos(x, F, vistos));
      }
      return false;
    }
    case 'Identifier': {
      const b = ligacao(e.name, e, F);
      if (!b) return false;
      if (b.tipo === 'const') return pos(b.init, b.F, vistos);
      if (b.tipo === 'prop') return PROPS_DE_CESTA.has(b.chave);
      if (b.tipo === 'desestruturado') return BANDEIRAS.has(b.chave) || NULAS_SEM_CESTA.has(b.chave);
      return false;
    }
    default:
      if (ehMembro(e) && BANDEIRAS.has(nomePropriedade(e))) return true;
      // Truthy ⇒ neither null nor undefined. The same node: the set from before it was added.
      return naoNulo(e, F, vistosAntes);
  }
}

// `e` is falsy ⇒ there is a basket.
export function neg(e, F, vistos = new Set()) {
  if (!e || vistos.has(e)) return false;
  vistos = new Set(vistos).add(e);
  switch (e.type) {
    case 'UnaryExpression': return e.operator === '!' && pos(e.argument, F, vistos);
    case 'LogicalExpression':
      if (e.operator === '&&') return neg(e.left, F, vistos) && neg(e.right, F, vistos);
      if (e.operator === '||') return neg(e.left, F, vistos) || neg(e.right, F, vistos);
      return false;
    case 'ConditionalExpression': return neg(e.consequent, F, vistos) && neg(e.alternate, F, vistos);
    case 'BinaryExpression': {
      const [x, lit] = comparacao(e);
      if (!x) return false;
      if (e.operator === '==' && ehNulo(lit)) return naoNulo(x, F, vistos);
      if ((e.operator === '!==' || e.operator === '!=') && !ehNulo(lit)) {
        return naoNulo(x, F, vistos) || (verdadeiro(lit) && pos(x, F, vistos));
      }
      return false;
    }
    case 'Identifier': {
      const b = ligacao(e.name, e, F);
      return !!b && b.tipo === 'const' && neg(b.init, b.F, vistos);
    }
    default: return false;
  }
}

// ── Is this node under a basket? ─────────────────────────────────────────────
const sai = (s) => s && (s.type === 'ReturnStatement' || s.type === 'ThrowStatement'
  || (s.type === 'BlockStatement' && s.body.length > 0 && sai(s.body[s.body.length - 1])));

export function protegido(no, F, ate = null) {
  let info = F.pai.get(no);
  while (info && info.no && info.no !== ate) {
    const p = info.no;
    if (p.type === 'ConditionalExpression' || p.type === 'IfStatement') {
      if (info.campo === 'consequent' && pos(p.test, F)) return true;
      if (info.campo === 'alternate' && neg(p.test, F)) return true;
    } else if (p.type === 'LogicalExpression' && info.campo === 'right') {
      if (p.operator === '&&' && pos(p.left, F)) return true;
      if (p.operator === '||' && neg(p.left, F)) return true;
    } else if ((p.type === 'BlockStatement' || p.type === 'Program') && info.campo === 'body') {
      for (let i = 0; i < info.indice; i++) {
        const s = p.body[i];
        if (s.type === 'IfStatement' && !s.alternate && sai(s.consequent) && neg(s.test, F)) return true;
      }
    }
    info = F.pai.get(p);
  }
  return false;
}

// ── The texts with the word ──────────────────────────────────────────────────
// A string, a template's text or JSX text the researcher reads. Not: an object key, an import, a
// technical attribute, an identifier-shaped id ('falha-cesta-uf', a reason's key).
function ehTecnico(no, F) {
  const info = F.pai.get(no);
  const p = info && info.no;
  if (!p) return false;
  if (p.type === 'ObjectProperty' && info.campo === 'key') return true;
  if (p.type === 'ImportDeclaration' || p.type === 'ExportAllDeclaration' || p.type === 'ExportNamedDeclaration') return true;
  if (p.type === 'JSXAttribute') {
    const n = p.name && p.name.name;
    return ATRIBUTOS_TECNICOS.has(n) || String(n).startsWith('data-');
  }
  return false;
}

export function textosComCesta(F) {
  const saida = [];
  for (const no of F.nos) {
    let texto = null;
    if (no.type === 'StringLiteral') texto = no.value;
    else if (no.type === 'TemplateLiteral') texto = no.quasis.map((q) => q.value.cooked || '').join(' ');
    else if (no.type === 'JSXText') texto = no.value;
    if (texto == null || !CESTA.test(texto) || ehTecnico(no, F)) continue;
    const limpo = texto.replace(/\s+/g, ' ').trim();
    // An id ('falha-cesta-por-uf'), never prose. A lone word is checked: it could be a label.
    if (/^[a-z0-9]+([-_][a-z0-9]+)+$/.test(limpo)) continue;
    saida.push({ arquivo: F.arquivo, linha: no.loc.start.line, texto: limpo, no });
  }
  return saida;
}

export const achados = (F) => textosComCesta(F).filter((t) => !protegido(t.no, F));

// Every place that passes a prop of PROPS_DE_CESTA must pass a basket test, and a component's
// default for one must be falsy: a caller that leaves the prop out gets no basket.
export function propsSemCesta(F) {
  const saida = [];
  const em = (no, motivo) => saida.push({ arquivo: F.arquivo, linha: no.loc.start.line, motivo });
  for (const no of F.nos) {
    if (no.type === 'JSXAttribute' && PROPS_DE_CESTA.has(no.name && no.name.name)) {
      const v = no.value;
      const expr = v && v.type === 'JSXExpressionContainer' ? v.expression : null;
      if (!expr || !pos(expr, F)) em(no, `${no.name.name}= passes something that does not imply a basket`);
    }
    if (no.type === 'ObjectProperty' && !no.computed && PROPS_DE_CESTA.has(no.key.name)) {
      const info = F.pai.get(no);
      if (info && info.no && info.no.type === 'ObjectPattern') {
        if (no.value.type === 'AssignmentPattern') {
          const d = no.value.right;
          const falsy = ehNulo(d) || (literal(d) && !verdadeiro(d));
          if (!falsy) em(no, `${no.key.name}'s default is not falsy`);
        }
      } else if (!pos(no.value, F)) {
        em(no, `${no.key.name}: passes something that does not imply a basket`);
      }
    }
  }
  return saida;
}

// ── The sweep over the SPA ───────────────────────────────────────────────────
const ARQUIVOS = [join(SRC, 'ui'), join(SRC, 'charts'), join(SRC, 'data')]
  .flatMap(fontes)
  .map((f) => analisar(readFileSync(f, 'utf-8'), relative(REPO, f).replace(/\\/g, '/')));
indexar(ARQUIVOS);

// ── The permissions: one word at a time ──────────────────────────────────────
// Each "cesta" of a flagged text, with where it starts (`inicio`): the span an entry is matched
// against, so that an entry for one word leaves the others standing.
const CESTA_TODAS = new RegExp(CESTA.source, 'giu');
const palavras = (a) => [...a.texto.matchAll(CESTA_TODAS)]
  .map((m) => ({ ...a, achado: m[0], inicio: m.index }));

// Every offset at which `trecho` starts in `texto`, overlapping occurrences included.
function ocorrencias(texto, trecho) {
  const out = [];
  if (!trecho) return out;
  for (let i = texto.indexOf(trecho); i !== -1; i = texto.indexOf(trecho, i + 1)) out.push(i);
  return out;
}

// Whether entry `p` exempts word `v`: same file, and the word inside one occurrence of the
// trecho. A trecho that merely occurs in the text, or cuts the word, covers nothing.
const cobre = (p, v) => p.arquivo === v.arquivo && ocorrencias(v.texto, p.trecho)
  .some((i) => i <= v.inicio && v.inicio + v.achado.length <= i + p.trecho.length);
// The words of the flagged texts that no entry covers. A text passes when none of its is here.
const naoCobertas = (entradas, as) => as.flatMap(palavras)
  .filter((v) => !entradas.some((p) => cobre(p, v)));
// An entry is live while it covers a word of a flagged text, not while its trecho merely occurs.
const viva = (p, as) => as.flatMap(palavras).some((v) => cobre(p, v));
const relatorio = (as) => as.map((a) => `${a.arquivo}:${a.linha} — ${a.achado ? `[${a.achado}] ` : ''}`
  + `“${(a.texto || a.motivo).slice(0, 110)}”`);

describe('"cesta" only where there is a basket — the SPA', () => {
  it('the sweep sees the texts with the word (sanity: without them every check passes empty)', () => {
    const todos = ARQUIVOS.flatMap(textosComCesta);
    expect(todos.length).toBeGreaterThan(20);
    // The protected ones are seen too: the banner's label with a basket.
    expect(todos.some((t) => t.arquivo.endsWith('UnitFamily.jsx') && t.texto === 'Cesta mista')).toBe(true);
    expect(GLOBAIS.has('cestaPorUf')).toBe(true);
  });

  it('every text with "cesta" sits under a condition that holds only with a basket', () => {
    expect(relatorio(naoCobertas(PERMITIDOS, ARQUIVOS.flatMap(achados)))).toEqual([]);
  });

  it('every prop that carries the basket is passed a basket test, and defaults to none', () => {
    expect(relatorio(ARQUIVOS.flatMap(propsSemCesta))).toEqual([]);
  });

  it('PERMITIDOS: each entry has a reason and still matches a text the sweep flags', () => {
    const todos = ARQUIVOS.flatMap(achados);
    for (const p of PERMITIDOS) {
      expect(p.razao.length, `reason too short for ${p.trecho}`).toBeGreaterThanOrEqual(60);
      expect(viva(p, todos),
        `stale PERMITIDO (no word inside the trecho any more): ${p.arquivo} — ${p.trecho}`).toBe(true);
    }
  });
});

// ── The rules themselves (counter-proof) ─────────────────────────────────────
describe('"cesta" only where there is a basket — the rules', () => {
  const um = (codigo) => {
    const F = analisar(codigo, 'x.jsx');
    indexar([F]);
    return { achados: achados(F).map((a) => a.texto), props: propsSemCesta(F).map((p) => p.motivo) };
  };

  it('the word, not a prefix: a product named for basketry is not a basket', () => {
    expect(CESTA.test('Bambus para cestaria')).toBe(false);
    expect(CESTA.test('Obras de espartaria ou de cestaria')).toBe(false);
    expect(CESTA.test('Cesta mista')).toBe(true);
    expect(CESTA.test('produtos das cestas')).toBe(true);
  });

  it('flags a text with no condition, in each of its three forms', () => {
    expect(um("const a = 'Todos os produtos da cesta são contagens.';").achados).toHaveLength(1);
    expect(um('const a = `Nenhum produto da cesta em ${ano}.`;').achados).toHaveLength(1);
    expect(um('const A = () => <span>Cesta mista</span>;').achados).toHaveLength(1);
  });

  it('flags a condition that does not imply a basket: a product list, a sub-UF flag', () => {
    // basketProducts gives every product with no basket: a list is no basket.
    expect(um("const cesta = window.basketProducts(f); const t = cesta.length ? 'da cesta' : '';").achados)
      .toHaveLength(1);
    expect(um("const t = f.subUfLoading ? 'carregando a cesta' : '';").achados).toHaveLength(1);
    // The alternate of a basket test is the case with NO basket.
    expect(um("const t = f.basketNarrows ? 'do recorte' : 'da cesta';").achados).toHaveLength(1);
  });

  it('accepts the four shapes of "under a basket"', () => {
    expect(um("const t = f.basketNarrows ? 'da cesta' : 'do banco';").achados).toEqual([]);
    expect(um("const t = f.basketGridPending && 'carregando a cesta';").achados).toEqual([]);
    expect(um("const t = !f.basketNarrows ? 'do banco' : 'da cesta';").achados).toEqual([]);
    expect(um("function g(f) { if (!f.basketNarrows) return null; return 'da cesta'; }").achados).toEqual([]);
    expect(um("function g(f) { if (f.basketGeoLoadError) { return 'a cesta falhou'; } return null; }").achados)
      .toEqual([]);
  });

  it('follows a const to its initializer, and the summary\'s own basket', () => {
    expect(um("const c = !!(s && s.basket != null); const t = c ? 'da cesta' : '';").achados).toEqual([]);
    expect(um("const w = !!(f && (f.basketGridPending || f.basketGeoLoadError)); const t = w ? 'da cesta' : '';").achados)
      .toEqual([]);
    // `||` needs BOTH sides to imply a basket.
    expect(um("const w = f.basketGridPending || f.subUfLoading; const t = w ? 'da cesta' : '';").achados)
      .toHaveLength(1);
    // A boolean flag is never null: `!= null` on it says nothing.
    expect(um("const t = f.basketNarrows != null ? 'da cesta' : '';").achados).toHaveLength(1);
  });

  it('a function counts only when EVERY non-null return needs a basket', () => {
    const so = 'window.cp = function cp(f) { if (f.basketGridPending) return { t: 1 }; return null; };';
    expect(um(`${so} const c = window.cp(f); const t = c ? 'a cesta' : '';`).achados).toEqual([]);
    expect(um(`${so} const c = window.cp(f); const t = c && c.t === 1 ? 'a cesta' : '';`).achados).toEqual([]);
    const nem = 'window.cp = function cp(f) { if (f.subUfLoading) return { t: 2 }; if (f.basketGridPending) return { t: 1 }; return null; };';
    expect(um(`${nem} const c = window.cp(f); const t = c ? 'a cesta' : '';`).achados).toHaveLength(1);
  });

  it('a prop counts only when every caller passes a basket test and its default is falsy', () => {
    const comp = "function B({ comCesta = false }) { return comCesta ? 'da cesta' : 'do banco'; }";
    expect(um(`${comp} const x = <B comCesta={!!f.basketNarrows} />;`)).toEqual({ achados: [], props: [] });
    expect(um(`${comp} const x = <B comCesta />;`).props).toHaveLength(1);
    expect(um(`${comp} const x = <B comCesta={f.products.length > 0} />;`).props).toHaveLength(1);
    expect(um("function B({ comCesta = true }) { return comCesta ? 'da cesta' : ''; }").props).toHaveLength(1);
    expect(um(`${comp} const y = B({ comCesta: true });`).props).toHaveLength(1);
    // A prop by any other name is no basket test.
    expect(um("function B({ marcado }) { return marcado ? 'da cesta' : ''; }").achados).toHaveLength(1);
  });

  it('ids and object keys are not text; a lone word is', () => {
    expect(um("const m = f.basketGeoLoadError ? 'falha-cesta-por-uf' : null;").achados).toEqual([]);
    expect(um("const m = { 'carregando-cesta-uf': 'Texto sem a palavra.' };").achados).toEqual([]);
    expect(um("const m = 'falha-cesta-uf';").achados).toEqual([]);
    expect(um("const g = { hint: 'cesta' };").achados).toHaveLength(1);
  });
});

describe('"cesta" only where there is a basket — the permissions', () => {
  const texto = (t) => ({ arquivo: 'x.jsx', linha: 1, texto: t });
  const fora = (entradas, t) => naoCobertas(entradas, [texto(t)]).map((v) => [v.achado, v.inicio]);

  it('an entry exempts the words inside its snippet, not another "cesta" of the same text', () => {
    const t = 'Cesta: o que soma essa cesta, e não outra cesta';
    const [a, b, c] = [0, t.indexOf('cesta'), t.lastIndexOf('cesta')];
    expect(fora([], t)).toEqual([['Cesta', a], ['cesta', b], ['cesta', c]]);
    expect(fora([{ arquivo: 'x.jsx', trecho: 'soma essa cesta' }], t)).toEqual([['Cesta', a], ['cesta', c]]);
  });

  it("the measured case: an entry 'Cesta' covers that word, never a lowercase one beside it", () => {
    // Until v1.108.83 the glossary's 'Cesta' entry exempted every glossary.js text that had it.
    const t = 'Cesta mista: a cesta não soma quantidades';
    expect(fora([{ arquivo: 'x.jsx', trecho: 'Cesta' }], t)).toEqual([['cesta', t.indexOf('cesta')]]);
    expect(fora([{ arquivo: 'x.jsx', trecho: 'Cesta' }], 'Cesta')).toEqual([]);
  });

  it('an entry for another file, or a trecho that cuts the word, covers nothing', () => {
    const t = 'o valor da cesta';
    const w = [['cesta', t.indexOf('cesta')]];
    expect(fora([{ arquivo: 'y.jsx', trecho: 'o valor da cesta' }], t)).toEqual(w);
    expect(fora([{ arquivo: 'x.jsx', trecho: 'o valor da ces' }], t)).toEqual(w);
    expect(fora([{ arquivo: 'x.jsx', trecho: 'da cesta' }], t)).toEqual([]);
  });

  it('an entry whose trecho holds no word covers nothing, and the stale check calls it stale', () => {
    const t = 'Todos os produtos da cesta';
    const p = { arquivo: 'x.jsx', trecho: 'Todos os produtos' };
    expect(fora([p], t)).toEqual([['cesta', t.indexOf('cesta')]]);
    expect(viva(p, [texto(t)])).toBe(false);
    expect(viva({ arquivo: 'x.jsx', trecho: 'da cesta' }, [texto(t)])).toBe(true);
  });
});
