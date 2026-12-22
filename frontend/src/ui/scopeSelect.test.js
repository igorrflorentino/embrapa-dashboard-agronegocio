/**
 * The controls of "Território em análise" form ONE bar, not text with a box in the middle.
 *
 * The defect this guards: the UF `<select>` used `.seg-opt`, a class that is
 * `border: none; background: transparent` because it was made to live INSIDE the box of
 * `.seg` — which is what supplies the border. Loose beside it, the control became text with a
 * little arrow: it did not look clickable and could not be told apart from the label. And `.uf-scope`, the class of the
 * label+field, had NO rule at all in the CSS.
 *
 * The height anchor is `.seg` itself, kept for the segmented control: if someone changes the
 * height of one without the other, the row misaligns and this test flags it.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(join(AQUI, '../../public/assets/dashboard.css'), 'utf8');
const JSX = readFileSync(join(AQUI, 'ViewTerritoryProfile.jsx'), 'utf8');

/** The body of a CSS rule by exact selector (first occurrence). */
function regra(seletor) {
  const re = new RegExp(`(^|\\n)\\s*${seletor.replace('.', '\\.')}\\s*\\{([^}]*)\\}`);
  const m = CSS.match(re);
  return m ? m[2] : null;
}

const alturaDe = (seletor) => {
  const corpo = regra(seletor);
  const m = corpo && corpo.match(/height:\s*(\d+)px/);
  return m ? Number(m[1]) : null;
};

describe('controles do "Território em análise"', () => {
  it('o extrator acha as duas regras (guarda os testes abaixo)', () => {
    expect(regra('.scope-select')).toBeTruthy();
    expect(regra('.seg')).toBeTruthy();
    expect(regra('.uf-scope')).toBeTruthy(); // it was a phantom class, with no rule at all
  });

  it('o select é DELIMITADO — borda e fundo próprios', () => {
    const corpo = regra('.scope-select');
    expect(corpo).toMatch(/border:\s*1px solid/);
    expect(corpo).toMatch(/background:\s*#fff/);
    expect(corpo).not.toMatch(/background:\s*transparent/);
  });

  it('tem a mesma altura do segmentado ao lado — é o que alinha a linha', () => {
    expect(alturaDe('.scope-select')).toBe(alturaDe('.seg'));
  });

  it('tem afordância: hover, foco visível e estado desabilitado', () => {
    // The município select is born disabled ("carregando municípios…") and with no state
    // of its own it invited a click that does nothing.
    expect(CSS).toMatch(/\.scope-select:hover:not\(:disabled\)/);
    expect(CSS).toMatch(/\.scope-select:focus-visible/);
    expect(CSS).toMatch(/\.scope-select:disabled/);
  });

  it('NENHUM select do projeto usa `.seg-opt` — a regra, não a tela', () => {
    // Domain sweep. The previous version looked only at ViewTerritoryProfile, and the SAME
    // defect was in the shared atom `UfScopePicker` (Atoms.jsx), rendered at
    // FIVE points: ViewCrossSource, ViewsMultiSource ×3 and ViewCuratedAnalyses. Fixing
    // the screen where the defect was POINTED OUT and not sweeping the rest is the pattern this
    // repository repeats; the test is now about the class, not about a file.
    const arquivos = readdirSync(AQUI).filter(
      (f) => f.endsWith('.jsx') && !f.includes('.test.'),
    );
    const infratores = [];
    let vistos = 0;
    for (const f of arquivos) {
      const src = readFileSync(join(AQUI, f), 'utf8');
      // `<select …>` up to the `>` that closes it, with className at any position.
      for (const m of src.match(/<select\b[^>]*>/g) || []) {
        vistos += 1;
        if (/\bseg-opt\b/.test(m)) infratores.push(`${f}: ${m.slice(0, 70)}`);
      }
    }
    // Guards the sweeper: a broken regex would see zero selects and pass forever.
    expect(vistos).toBeGreaterThan(5);
    expect(infratores).toEqual([]);
  });

  it('nenhum BOTÃO usa `.seg-opt` nu — a classe só vale dentro de um segmentado', () => {
    // `.seg-opt` is `border: none; background: transparent` because the box comes from `.seg`.
    // A button that uses it LOOSE becomes text: measured in "Estrutura de dados", the four
    // (Exportar CSV, Filtrar, ‹ Anterior, Próxima ›) were 14px tall, with no border or
    // background. The diagnosis and the fix (`btn-secondary`) had already been written in
    // ViewGeography.jsx — for ONE occurrence, with no sweep.
    //
    // What tells legitimate use from a defect: inside a `.seg` the class ALWAYS toggles
    // `on`, because it is the state of the segmented control. A literal `className="seg-opt"`, with no
    // concatenation, is a loose button.
    const arquivos = readdirSync(AQUI).filter(
      (f) => f.endsWith('.jsx') && !f.includes('.test.'),
    );
    const infratores = [];
    let vistos = 0;
    for (const f of arquivos) {
      const src = readFileSync(join(AQUI, f), 'utf8');
      for (const m of src.match(/className=\{?'?"?[^"'}]*seg-opt[^"'}]*"?'?\}?/g) || []) {
        vistos += 1;
        if (/className="seg-opt"/.test(m)) infratores.push(`${f}: ${m}`);
      }
    }
    expect(vistos).toBeGreaterThan(10); // guarda o varredor
    expect(infratores).toEqual([]);
  });

  it('`.btn-secondary` tem estado desabilitado', () => {
    // The 13 migrated buttons ALL have a `disabled` condition; without this state the migration
    // would have swapped one affordance defect for another.
    expect(CSS).toMatch(/\.btn-secondary:disabled/);
    expect(CSS).toMatch(/\.btn-secondary:hover:not\(:disabled\)/);
  });

  it('o átomo compartilhado usa a classe delimitada', () => {
    // `UfScopePicker` is the only select outside the views — an atom, so the defect in it
    // showed up on five screens at once.
    const atoms = readFileSync(join(AQUI, 'Atoms.jsx'), 'utf8');
    expect(atoms).toMatch(/className="scope-select"/);
    expect(atoms).not.toMatch(/className="caption" style=\{\{ marginRight: 6 \}\}/);
  });

  it('o rótulo e o campo são um par, sem margem inline', () => {
    expect(regra('.uf-scope')).toMatch(/display:\s*inline-flex/);
    expect(regra('.uf-scope')).toMatch(/gap:/);
    expect(JSX).not.toMatch(/className="caption" style=\{\{ marginRight: 6 \}\}/);
  });
});
