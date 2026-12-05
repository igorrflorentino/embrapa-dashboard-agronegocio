// MonetaryNotes.seriesGap.test.jsx — SeriesValueGapNote (v1.108.45).
//
// The Cruzamento entre fontes corrects the trade by the US CPI, and a COMEX month can land
// before the CPI of that month: Gold leaves its corrected value NULL, and the year's corrected
// sum skipped it in silence. The note names, per series, the years, the share of each year's
// DECLARED value left out (each year is a point of the series, not a slice of one sum), the
// reason when the facts settle it, and what that does to the point: a sum falls with what is
// missing, a price does not, but stands on the rest only.

import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';

beforeAll(async () => {
  // The real formatters (ui/data.js, ui/seriesUtils.js), inlined: this suite must not depend on
  // the data layer.
  window.fmtPct = (n, digits = 1) => (n == null ? '—' : (n * 100).toFixed(digits).replace('.', ',') + '%');
  window.fmtPctSig = (x, minDigits = 1) => {
    if (!Number.isFinite(x)) return '—';
    const pct = Math.abs(x * 100);
    const digits = pct > 0 && pct < 1 ? Math.max(minDigits, Math.ceil(-Math.log10(pct))) : minDigits;
    return window.fmtPct(x, digits);
  };
  await import('./MonetaryNotes.jsx');
});

afterEach(() => cleanup());

const nota = (props) => render(<window.SeriesValueGapNote nome="Valor exportado (FOB) · COMEX" correcao="CPI" {...props} />)
  .container.textContent;

describe('SeriesValueGapNote', () => {
  it('no gap says nothing: nothing was left out', () => {
    expect(nota({ gap: null })).toBe('');
    expect(nota({ gap: { years: [], partial: [], shares: {}, valuedRange: [1997, 2026] } })).toBe('');
  });

  it('two partial years: each with its own share, and the values of both sum only the rest', () => {
    const texto = nota({
      gap: { years: [2025, 2026], partial: [2025, 2026], shares: { 2025: 0.03, 2026: 0.12 }, valuedRange: [1997, 2026] },
    });
    expect(texto).toBe('Valor exportado (FOB) · COMEX: parte do valor declarado não tem correção pelo CPI: '
      + '3,0% em 2025 e 12,0% em 2026. O CPI desse período ainda não entrou na base. '
      + 'Os valores de 2025–2026 somam só o restante.');
  });

  it('a whole year and a partial one: the series has no point in one, and sums the rest in the other', () => {
    const texto = nota({
      gap: { years: [2026, 2027], partial: [2026], shares: { 2026: 0.5, 2027: 1 }, valuedRange: [1997, 2026] },
    });
    expect(texto).toBe('Valor exportado (FOB) · COMEX: não há valor corrigido pelo CPI em 2027, e parte do '
      + 'valor declarado não tem correção: 50,0% em 2026. O CPI desse período ainda não entrou na base. '
      + 'A série não tem ponto em 2027, e o valor de 2026 soma só o restante.');
  });

  it('a price stands on the rest: it does not fall with the month left out', () => {
    const texto = nota({
      nome: 'Preço médio (US$/kg) · COMEX',
      preco: true,
      gap: { years: [2025, 2026], partial: [2025, 2026], shares: { 2025: 0.1, 2026: 0.2 }, valuedRange: [1997, 2026] },
    });
    expect(texto).toContain('Os preços de 2025–2026 se apoiam só no restante.');
    expect(texto).not.toContain('soma');
  });

  it('the index not in the base at all: says so, the only actionable reason', () => {
    const texto = nota({
      gap: { years: [2024, 2025], partial: [], shares: { 2024: 1, 2025: 1 }, valuedRange: [null, null] },
    });
    expect(texto).toContain('não há valor corrigido pelo CPI em 2024–2025.');
    expect(texto).toContain('A série do CPI ainda não entrou na base — nenhum ano tem valor nesta convenção.');
    expect(texto).toContain('A série não tem ponto em 2024–2025.');
  });

  it('a share the server did not send is never invented: the year alone', () => {
    const texto = nota({ gap: { years: [2026], partial: [2026], valuedRange: [1997, 2026] } });
    expect(texto).toContain('parte do valor declarado de 2026 não tem correção pelo CPI.');
    expect(texto).not.toMatch(/\d%/);
  });
});
