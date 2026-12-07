// chipFmt.test.js — the COMTRADE país reporter/parceiro chip formatters (chipFmt.reporter /
// chipFmt.partner). Pins the Brasil / Mundo / N-países wording so the trigger-bar chip matches
// the menu across BOTH the apply path (Sets → array) and the URL-restore path (raw arrays).

import { describe, expect, it } from 'vitest';

import './chipFmt.js';

describe('chipFmt.reporter — país reporter chip', () => {
  const nameOf = (iso) => ({ BRA: 'Brasil', CHN: 'China' })[iso] || iso;

  it('null (default) → Brasil; "__all__"/full → Mundo; single → name; subset → N países', () => {
    expect(window.chipFmt.reporter(null, 203, nameOf)).toBe('Brasil');
    expect(window.chipFmt.reporter('__all__', 203, nameOf)).toBe('Mundo (203)');
    expect(window.chipFmt.reporter(new Array(203).fill('X'), 203, nameOf)).toBe('Mundo (203)');
    expect(window.chipFmt.reporter(['CHN'], 203, nameOf)).toBe('China');
    expect(window.chipFmt.reporter(['BRA', 'CHN'], 203, nameOf)).toBe('2 países');
  });
});

// The names behind a label that only counts (v1.108.38): the CSV writes them where the chip says
// "2 países" (the series files' abrangencia_geografica) or "2 de 246" (their parceiro column).
describe('chipFmt.countryNames — the countries a reporter or partner label counts', () => {
  const nameOf = (iso) => ({ BRA: 'Brasil', CHN: 'China', USA: 'Estados Unidos', ARG: 'Argentina' })[iso];

  it('several countries short of the universe → their names, sorted as pt-BR reads them', () => {
    expect(window.chipFmt.countryNames(['USA', 'CHN', 'ARG'], 203, nameOf))
      .toEqual(['Argentina', 'China', 'Estados Unidos']);
    // A name the universe does not know yet stays as its code, as the single-country chip does.
    expect(window.chipFmt.countryNames(['USA', 'XYZ'], 203, nameOf)).toEqual(['Estados Unidos', 'XYZ']);
  });

  it('every case the label already names gets none: Brasil, Mundo, Todos, one country', () => {
    for (const sel of [null, undefined, '__all__', [], ['CHN'], new Array(203).fill('X')]) {
      expect(window.chipFmt.countryNames(sel, 203, nameOf)).toBeNull();
    }
  });

  // One rule for both labels (v1.108.38): "2 países" and "2 de 246" count on the same branch, a
  // list of two or more short of the universe, so the names and the label cannot describe two
  // selections — for the reporter or for the partner.
  it.each([
    ['reporter', /^\d+ países$/],
    ['partner', /^\d+ de \d+$/],
  ])('names exist exactly when the %s label is a count — the two read one selection', (label, conta) => {
    const casos = [null, '__all__', [], ['CHN'], ['BRA', 'CHN'], ['USA', 'CHN', 'ARG'],
      ['BRA', 'CHN', 'USA', 'ARG']];
    for (const total of [4, 203, 0]) {
      for (const sel of casos) {
        const contou = conta.test(window.chipFmt[label](sel, total, nameOf));
        expect(window.chipFmt.countryNames(sel, total, nameOf) !== null, `${label} ${JSON.stringify(sel)} / ${total}`)
          .toBe(contou);
      }
    }
  });
});

describe('chipFmt.partner — país parceiro chip', () => {
  const nameOf = (iso) => ({ CHN: 'China' })[iso] || iso;

  it('null/full → Todos; single → name; subset → N de total', () => {
    expect(window.chipFmt.partner(null, 246, nameOf)).toBe('Todos (246)');
    expect(window.chipFmt.partner(new Array(246).fill('X'), 246, nameOf)).toBe('Todos (246)');
    expect(window.chipFmt.partner(['CHN'], 246, nameOf)).toBe('China');
    expect(window.chipFmt.partner(['CHN', 'USA'], 246, nameOf)).toBe('2 de 246');
  });
});
