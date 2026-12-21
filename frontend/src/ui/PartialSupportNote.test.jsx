// PartialSupportNote.test.jsx — the price / yield coverage note, and the sweep that keeps its rule
// sentence in one place.
//
// The sentence "Um preço só pode ser calculado onde valor e quantidade existem juntos…" was
// written seven times in six screens, in four wordings, and Parceiros printed its shares with
// fmtPct, whose single decimal reads a share below 0,05% as "0,0%". The component owns the
// title, the rule and the item format; the sweep below fails when a screen writes the rule again
// or formats a coverage share with fmtPct.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';

import './PartialSupportNote.jsx';

afterEach(() => cleanup());

const texto = (props) => render(<window.PartialSupportNote {...props} />).container.textContent;

describe('PartialSupportNote — the title and the rule', () => {
  it('a price: the default title, the rule with "quantidade", the context before it', () => {
    expect(texto({
      itens: ['2019 (72,0%)'],
      substantivo: 'anos',
      base: 'do valor do ano',
      contexto: 'Nesses anos, parte do valor está em registros sem quantidade.',
    })).toBe(
      'Preço apoiado em parte do valor: 2019 (72,0%). Nesses anos, parte do valor está em '
      + 'registros sem quantidade. Um preço só pode ser calculado onde valor e quantidade existem '
      + 'juntos, e a porcentagem é quanto do valor do ano sustenta o preço exibido.',
    );
  });

  it('a price over a net weight, with its own title base and a closing sentence', () => {
    expect(texto({
      parteDe: 'do comércio',
      quantidade: 'peso',
      itens: ['Japão (54,7%)'],
      substantivo: 'parceiros',
      base: 'do comércio de cada um',
      contexto: 'Contexto.',
      depois: 'Fecho.',
    })).toBe(
      'Preço apoiado em parte do comércio: Japão (54,7%). Contexto. Um preço só pode ser '
      + 'calculado onde valor e peso existem juntos, e a porcentagem é quanto do comércio de cada '
      + 'um sustenta o preço exibido. Fecho.',
    );
  });

  it('a yield: its own title and rule, in the feminine ("juntas")', () => {
    expect(texto({
      medida: 'rendimento',
      itens: ['PA (60,0%)'],
      substantivo: 'UFs',
      base: 'da produção da UF',
      contexto: 'Nessas UFs, parte da produção do ano está em registros sem área colhida.',
    })).toBe(
      'Rendimento apoiado em parte da produção: PA (60,0%). Nessas UFs, parte da produção do ano '
      + 'está em registros sem área colhida. O rendimento só pode ser calculado onde produção e '
      + 'área existem juntas, e a porcentagem é quanto da produção da UF sustenta o rendimento '
      + 'exibido.',
    );
  });

  it('draws nothing with no name to give', () => {
    expect(texto({ itens: [], base: 'do valor do ano', contexto: 'x' })).toBe('');
    expect(texto({ itens: null, base: 'do valor do ano', contexto: 'x' })).toBe('');
  });

  it('collapses a long list as every name list does, keeping the count and the rule in view', () => {
    const itens = Array.from({ length: 11 }, (_, i) => `${2000 + i} (50,0%)`);
    const { container } = render(
      <window.PartialSupportNote itens={itens} substantivo="anos" base="do valor do ano" contexto="C." />,
    );
    expect(container.querySelector('details')).toBeTruthy();
    expect(container.querySelector('p').textContent).toContain('Preço apoiado em parte do valor: 11 anos.');
    expect(container.querySelector('details').textContent).toContain('2010 (50,0%)');
  });
});

describe('partialSupportItem — the name and its share', () => {
  it('keeps a digit of a share below 1%, where fmtPct would print "0,0%"', () => {
    expect(window.partialSupportItem('Guam', 0.0004)).toBe('Guam (0,04%)');
    expect(window.fmtPct(0.0004)).toBe('0,0%'); // the reading this format exists to avoid
    expect(window.partialSupportItem(2019, 0.72)).toBe('2019 (72,0%)');
  });
});

// ── The sweep ────────────────────────────────────────────────────────────────────────────────
// Every screen file of src/ui (tests excluded), read as text with its whitespace collapsed, so a
// sentence broken across JSX lines is still found. Counter-proof, on main's screens: the rule is
// found in six files besides this component's, and the fmtPct share in ViewPartners.jsx.
const UI = dirname(fileURLToPath(import.meta.url));
const telas = readdirSync(UI)
  .filter((f) => /\.(jsx?|tsx?)$/.test(f) && !/\.test\./.test(f))
  .map((f) => ({ f, t: readFileSync(join(UI, f), 'utf8').replace(/\s+/g, ' ') }));

describe('PartialSupportNote — the sweep', () => {
  it('reads the screens it sweeps', () => {
    expect(telas.map((x) => x.f)).toEqual(expect.arrayContaining([
      'ViewCrossSource.jsx', 'ViewCuratedAnalyses.jsx', 'ViewPartners.jsx',
      'ViewProductProfile.jsx', 'ViewProductivity.jsx', 'ViewsMultiSource.jsx',
    ]));
  });

  it('no screen writes the rule sentence: it lives in PartialSupportNote.jsx', () => {
    const comARegra = telas.filter((x) => /pode ser calculad[oa] onde/.test(x.t)).map((x) => x.f);
    expect(comARegra).toEqual(['PartialSupportNote.jsx']);
  });

  it('no screen formats a coverage share with fmtPct', () => {
    const comFmtPct = telas
      .filter((x) => /fmtPct\(\s*[^)]*(pricedShare|PricedShare|yieldShare)/.test(x.t))
      .map((x) => x.f);
    expect(comFmtPct).toEqual([]);
  });
});
