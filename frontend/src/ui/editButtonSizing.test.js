/**
 * "Editar filtros" and "Editar métricas" must have the SAME dimensions.
 *
 * They sit in the same corner of two stacked blocks, and different widths make them read
 * as two distinct controls when they are the same control of two blocks. The height was already
 * equal (the class is shared); the width came from the text, and so it differed — 122px
 * against 138px, measured in the browser.
 *
 * The equality comes from a fixed `min-width` in px on the shared class. jsdom does not apply
 * CSS, so it cannot be measured here — but the two things the measurement
 * depends on can be pinned:
 *
 *   1. the rule exists and is ONE only (if each button gets its own, they diverge silently);
 *   2. the SET of labels that uses the class is the one that was measured. A px does not know what the
 *      text measures: renaming "Editar métricas" to something longer overflows the min-width and the
 *      widths diverge again, with no error at all. This test fails in that case and forces
 *      measuring again in the browser.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const ler = (f) => readFileSync(join(AQUI, f), 'utf8');
const CSS = readFileSync(join(AQUI, '../../public/assets/filter-menu.css'), 'utf8');
const FONTES = ['FilterTriggerBar.jsx', 'MetricConventions.jsx'];

/** The labels of every <button className="fm-edit-btn"> — the anchor comes from the JSX, not the CSS. */
function rotulos() {
  const achados = [];
  for (const f of FONTES) {
    const src = ler(f);
    for (const m of src.matchAll(/className="fm-edit-btn"[^>]*>([\s\S]*?)<\/button>/g)) {
      const texto = m[1]
        .replace(/<svg[\s\S]*?<\/svg>/g, '')   // the icon is not a label
        .replace(/\{[\s\S]*?\}/g, '')          // JSX expressions
        .replace(/<[^>]*>/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (texto) achados.push(texto);
    }
  }
  return achados.sort();
}

/** The body of the `.fm-edit-btn { … }` rule (the declaration, not the `:hover`/` svg`). */
function regraDoBotao() {
  const m = CSS.match(/^\.fm-edit-btn\s*\{([^}]*)\}/m);
  return m ? m[1] : null;
}

describe('as duas ações de bloco têm as mesmas dimensões', () => {
  it('há UMA regra dimensionando .fm-edit-btn, não uma por botão', () => {
    expect(regraDoBotao()).toBeTruthy();                       // guards the sweep
    // No more specific selector redefines width/height for either of the two.
    const especificos = [...CSS.matchAll(/([^\n{}]*\.fm-edit-btn[^\n{}]*)\{([^}]*)\}/g)]
      .filter(([, sel]) => sel.trim() !== '.fm-edit-btn')
      .filter(([, , corpo]) => /(^|;|\s)(min-)?width\s*:|(^|;|\s)height\s*:/.test(corpo));
    expect(especificos.map(([, sel]) => sel.trim())).toEqual([]);
    // And neither of the two components passes width via an inline style.
    for (const f of FONTES) {
      expect(ler(f), f).not.toMatch(/className="fm-edit-btn"[^>]*style=/);
    }
  });

  it('a regra fixa min-width — é ela que iguala as larguras', () => {
    const corpo = regraDoBotao();
    expect(corpo).toMatch(/min-width:\s*\d+px/);
    // Without centering, the smaller label hugs the left and leaves a gap on the right.
    expect(corpo).toMatch(/justify-content:\s*center/);
  });

  it('os rótulos são os que foram medidos — renomear obriga a remedir', () => {
    // Alphabetical order: what matters is the set, not where each appears in the file.
    expect(rotulos()).toEqual([
      'Editar filtros',            // 122px
      'Editar métricas',           // 138px ← this is the one that defines the min-width
      'Recolher',                  // 102px
      'Ver dimensões previstas',   // 194px, naturally larger; lives alone in the preview bar
    ]);
  });
});
