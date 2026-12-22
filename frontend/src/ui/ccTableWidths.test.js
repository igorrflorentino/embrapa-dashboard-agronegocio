/**
 * The widths of the Cadastro table are POSITIONAL (`nth-child`) and add up to 100%.
 *
 * Inserting a column shifts all the following ones, and the width of each becomes the
 * neighbour's. That is exactly what happened when "Tabela" was added: "Código" inherited the 16%
 * of "Descrição", "Exibição" dropped to 42px and the header broke into "Ex/ib/iç/ão" — visible
 * only by eye, because jsdom does not apply CSS.
 *
 * What can be pinned down is the file: the indices must be contiguous from 1 to N, with no repeats and
 * no gaps, and the sum must close at 100%. A shift breaks at least one of these three.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(join(AQUI, '../../public/assets/dashboard.css'), 'utf8');
const JSX = readFileSync(join(AQUI, 'ViewCadastroProdutos.jsx'), 'utf8');

/** The <th> of the Cadastro table header — the anchor comes from the JSX, not from the CSS. */
function colunasNoJsx() {
  const thead = JSX.match(/<thead>\s*<tr[^>]*>([\s\S]*?)<\/tr>/);
  if (!thead) return [];
  return [...thead[1].matchAll(/<th\b/g)].map((_, k) => k + 1);
}

/** [{i, w}] of the rules `.cc-table thead th:nth-child(i) { width: w% }`. */
function larguras() {
  const re = /\.cc-table thead th:nth-child\((\d+)\)[^{]*\{\s*width:\s*([\d.]+)%/g;
  return [...CSS.matchAll(re)].map((m) => ({ i: Number(m[1]), w: Number(m[2]) }));
}

describe('larguras da tabela do Cadastro', () => {
  it('o varredor acha as regras (guarda o teste, não o código)', () => {
    expect(larguras().length).toBeGreaterThanOrEqual(10);
  });

  it('os índices são contíguos, sem repetição nem furo', () => {
    const is = larguras().map((x) => x.i).sort((a, b) => a - b);
    expect(is).toEqual(Array.from({ length: is.length }, (_, k) => k + 1));
  });

  it('somam exatamente 100%', () => {
    const total = larguras().reduce((s, x) => s + x.w, 0);
    expect(Math.round(total * 10) / 10).toBe(100);
  });

  /* The real failure mode is not the CSS being inconsistent with itself — it is the CSS describing a
        table the JSX no longer has. That is why the anchor comes from the OTHER file: the header is
        maintained by whoever edits the screen, not by whoever edits the widths, and it vanishes from the CSS unnoticed.
        Adding a <th> without adding a rule shifts all the following columns. */
  it('há exatamente uma largura por <th> do cabeçalho no JSX', () => {
    const noJsx = colunasNoJsx();
    expect(noJsx.length).toBeGreaterThan(1);            // guards the scanner, not the code
    expect(larguras().length).toBe(noJsx.length);
  });
});

/**
 * Horizontal scrolling (v1.46.9): the table stops squeezing at a MEASURED floor and the card scrolls.
 *
 * The floor cannot be a loose number — it is the sum of the needs of the 11 columns. If
 * someone rebalances the percentages without touching `min-width`, the table goes back to squeezing
 * (floor too low) or starts scrolling on a screen where it fit (floor too high). The anchor
 * here is the available width declared in the CSS's own comment — measured on the real screen,
 * mantida por outro motivo.
 */
describe('rolagem horizontal da tabela do Cadastro', () => {
  const pisoDeclarado = () => {
    const m = CSS.match(/\.cc-table\s*\{[^}]*min-width:\s*(\d+)px/);
    return m ? Number(m[1]) : null;
  };

  it('o varredor acha as regras (guarda os testes abaixo)', () => {
    expect(pisoDeclarado()).not.toBeNull();
    expect(CSS).toMatch(/\.cc-dt-wrap\s*\{[^}]*overflow-x:\s*auto/);
  });

  it('o cartão rola em vez de esconder o transbordo', () => {
    // `overflow: hidden` era o valor anterior: a tabela apertava e nada rolava.
    const regra = CSS.match(/\.cc-dt-wrap\s*\{([^}]*)\}/)[1];
    expect(regra).toMatch(/overflow-x:\s*auto/);
    expect(regra).not.toMatch(/overflow:\s*hidden/);
  });

  it('sem `max-height`, para nenhuma barra VERTICAL nascer e roubar largura', () => {
    // The defect this prevents has already happened: a 15px vertical bar on 7 of the 31
    // cards measured them at 1074px against 1089px, misaligning the grid the widths create.
    expect(CSS.match(/\.cc-dt-wrap\s*\{([^}]*)\}/)[1]).toMatch(/max-height:\s*none/);
  });

  it('o piso cabe na largura disponível — senão rolaria numa tela onde cabia', () => {
    const disponivel = Number(CSS.match(/come to \d+px against (\d+)px available/)[1]);
    expect(pisoDeclarado()).toBeLessThanOrEqual(disponivel);
  });

  it('o piso é a soma medida das colunas, não um número redondo', () => {
    const somaMedida = Number(CSS.match(/they come to (\d+)px against/)[1]);
    expect(pisoDeclarado()).toBe(somaMedida);
  });

  // The synchronisation between cards is BEHAVIOUR, and it is in ViewCadastroProdutos.test.jsx
  // ('rolar um cartão move os outros'). Asserting it here could only look for the source text
  // of the handler — which passes green with the function body emptied.
});
