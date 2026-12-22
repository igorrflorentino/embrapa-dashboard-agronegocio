/**
 * Two halves of PEVS, the same name, a single bar.
 *
 * Madeira em tora, lenha and carvão vegetal exist both in extração vegetal (t289) and in
 * silvicultura (t291), with the SAME name and different codes. The BarChart uses the name
 * as the axis category, and Plotly merges same-named categories into one position: ONE bar
 * appeared (the larger) with BOTH labels printed on top of each other, which the
 * researcher saw as "números borrados" in "O que <lugar> produz".
 *
 * Summing the two would be worse than blurring: the halves are far apart in value (the
 * planted one was 7.2× the native one in 2025, nominal, measured 2026-12-18), and a total
 * that mixes them silently is "a wrong number wearing a right label" (CLAUDE.md).
 */
import { beforeEach, describe, expect, it } from 'vitest';

import './filtersSchema.js'; // registra window.TABELA_OPTIONS + window.labelProductRows

const CARVAO_SILV = { code: '3455', name: 'Carvão vegetal', tabela: '291', value: 114564 };
const CARVAO_EXTR = { code: '3433', name: 'Carvão vegetal', tabela: '289', value: 13745 };
const ACAI = { code: '3403', name: 'Açaí (fruto)', tabela: '289', value: 1 };

const nomes = (rows) => window.labelProductRows(rows, 'ibge_pevs').map((r) => r.name);

describe('labelProductRows — desambiguar só quando é preciso', () => {
  beforeEach(() => expect(typeof window.labelProductRows).toBe('function'));

  it('um nome repetido ganha a metade; um nome único não', () => {
    // The assertion that matters is that the SET of categories is unique — it is what Plotly
    // requires and what was missing. The suffix goes in the middle, not at the end.
    const out = nomes([CARVAO_SILV, CARVAO_EXTR, ACAI]);
    expect(out).toEqual(['Carvão vegetal · silvicultura', 'Carvão vegetal · extração', 'Açaí (fruto)']);
    expect(new Set(out).size, 'categorias homônimas voltariam a fundir no gráfico').toBe(out.length);
  });

  it('filtrado a UMA metade, os nomes ficam limpos', () => {
    // Each name is unique, and the Origem chip already says which half is on screen — repeating it
    // on every bar would be noise.
    expect(nomes([CARVAO_SILV, ACAI])).toEqual(['Carvão vegetal', 'Açaí (fruto)']);
  });

  it('linha sem origem nunca ganha sufixo, mesmo com nome repetido', () => {
    // Bancos with no halves (COMEX): there is nothing to say about the row, and inventing a suffix
    // would be worse than the merge. They remain homonyms on purpose — the defect there, if it
    // existed, would be another one (two NCMs with the same description).
    const semOrigem = [
      { code: '4403', name: 'Madeira em tora', value: 9 },
      { code: '4407', name: 'Madeira em tora', value: 3 },
    ];
    expect(window.labelProductRows(semOrigem, 'mdic_comex').map((r) => r.name))
      .toEqual(['Madeira em tora', 'Madeira em tora']);
  });

  it('não muta as linhas recebidas', () => {
    // The caller sorts/slices the same list; mutating `name` at the source would make the label
    // leak into other reads of the same reference.
    const entrada = [{ ...CARVAO_SILV }, { ...CARVAO_EXTR }];
    window.labelProductRows(entrada, 'ibge_pevs');
    expect(entrada.map((r) => r.name)).toEqual(['Carvão vegetal', 'Carvão vegetal']);
  });

  it('o rótulo curto vem do MESMO registro que o filtro usa', () => {
    // External anchor: if someone renames a half in TABELA_OPTIONS, the chart suffix
    // follows. Without it a second vocabulary for the PEVS half would be born.
    const opts = window.TABELA_OPTIONS.ibge_pevs.filter((o) => o.short);
    expect(opts.length).toBe(2);
    for (const o of opts) {
      const out = window.labelProductRows(
        [{ name: 'X', tabela: o.value }, { name: 'X', tabela: 'outra' }], 'ibge_pevs',
      );
      expect(out[0].name).toBe(`X · ${o.short}`);
    }
  });

  it('lista vazia e banco sem metades não quebram', () => {
    expect(window.labelProductRows([], 'ibge_pevs')).toEqual([]);
    expect(window.labelProductRows(undefined, 'ibge_pevs')).toEqual([]);
    expect(window.labelProductRows([{ name: 'X' }], 'banco_inexistente').map((r) => r.name))
      .toEqual(['X']);
  });
});
