// produto.test.js — the product name has ONE source, and its only copy is pinned here.
//
// Duas garantias:
//   1. Nothing in the user's code repeats the name literally (a future rename that changes
//      only produto.js cannot leave a screen behind).
//   2. The static <title> of index.html — the only unavoidable duplication, because the HTML is
//      served before the JS — agrees with the constant.
//
// The anchor is EXTERNAL to the module: the files are read from disk, not imported. A test
// that only compared window.PRODUTO with itself would pass with the screens out of date.

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import './produto.js';

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = resolve(AQUI, '../..');
const ler = (rel) => readFileSync(resolve(RAIZ, rel), 'utf-8');

describe('window.PRODUTO — a fonte única do nome', () => {
  it('compõe os nomes a partir do escopo, sem repetir o texto', () => {
    const p = window.PRODUTO;
    expect(p.escopo).toBe('produtos agropecuários e florestais');
    expect(p.nome).toBe('Análise histórica de produtos agropecuários e florestais');
    expect(p.tituloCitacao).toBe('Painel de análise histórica de produtos agropecuários e florestais');
    // The three derive from the SAME scope — that is what makes the rename a one-line change.
    for (const s of [p.nome, p.tituloCitacao, p.tituloAba.toLowerCase()]) {
      expect(s.toLowerCase()).toContain(p.escopo.toLowerCase());
    }
  });

  it('o <title> estático do index.html concorda com a constante', () => {
    const html = ler('index.html');
    const m = html.match(/<title>([^<]*)<\/title>/);
    expect(m, 'index.html sem <title>').toBeTruthy();
    expect(m[1]).toBe(window.PRODUTO.tituloAba);
  });

  it('o boot reescreve document.title a partir da constante', () => {
    expect(document.title).toBe(window.PRODUTO.tituloAba);
  });
});

describe('nenhuma tela repete o nome literalmente', () => {
  // The files that displayed the name before v1.50.0. If a future rename leaves one of them
  // behind, this is where it shows up.
  const TELAS = ['src/ui/AppShell.jsx', 'src/ui/ViewAbout.jsx'];

  it.each(TELAS)('%s lê window.PRODUTO em vez de escrever o nome', (rel) => {
    const src = ler(rel);
    expect(src).toContain('window.PRODUTO');
    expect(src).not.toMatch(/An[áa]lise hist[óo]rica d[eo]s? produtos/i);
  });

  it('o nome antigo não sobrevive em nenhuma superfície lida pelo usuário', () => {
    // produto.js is left OUT on purpose: it is the only file allowed to write the
    // old name, because it is the one that documents why the name changed. Excluding it is the price
    // of keeping that memory next to the constant, and not in a doc nobody opens.
    const suspeitos = [...TELAS, 'src/ui/bancos.js', 'index.html'];
    for (const rel of suspeitos) {
      expect(ler(rel), `${rel} ainda chama o acervo de "agrícola"`).not.toMatch(
        /produtos agr[íi]colas/i,
      );
    }
  });
});
