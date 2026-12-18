// filterSummary.test.js — locks the geo-scope summary strings extracted out of
// FilterMenu's two inline ternary chains. These pin the EXACT pt-BR wording (and
// the deliberate header-vs-chip differences) so the two summaries can't silently
// drift again. Behaviour is the verbatim original logic.

import { describe, expect, it } from 'vitest';

import filterSummary from './filterSummary.js';

const { geoHeaderText, geoChipText } = filterSummary;

// A fully-selected Brasil-wide cube: 3 nations all chosen, 5 regions, 27 UFs,
// 10/10 municípios, muni-sliceable. Override fields per case.
const ALL = {
  hasGeo: true,
  nationsSize: 3,
  nationsTotal: 3,
  hasOnlyBR: false,
  regionsSize: 5,
  regionsTotal: 5,
  statesSize: 27,
  statesTotal: 27,
  munisSize: 10,
  munisTotal: 10,
  muniSliceable: true,
};
const BRASIL_ALL = { ...ALL, nationsSize: 1, hasOnlyBR: true };

describe('geoHeaderText (live header line, lowercase)', () => {
  it('no geo → sem recorte', () => {
    expect(geoHeaderText({ ...ALL, hasGeo: false })).toBe('sem recorte geográfico');
  });
  it('everything selected → todo o território', () => {
    expect(geoHeaderText(ALL)).toBe('todo o território');
  });
  it('only Brasil, all UFs, all munis → Brasil · todos os estados', () => {
    expect(geoHeaderText(BRASIL_ALL)).toBe('Brasil · todos os estados');
  });
  it('partial + muni-sliceable → counts incl. municípios, pluralised', () => {
    expect(
      geoHeaderText({ ...ALL, nationsSize: 1, statesSize: 5, munisSize: 3 }),
    ).toBe('1 nação(ões), 5 UFs, 3 municípios');
    expect(
      geoHeaderText({ ...ALL, nationsSize: 1, statesSize: 1, munisSize: 1 }),
    ).toBe('1 nação(ões), 1 UF, 1 município');
    // all munis selected within a partial UF set → "todos os municípios"
    expect(geoHeaderText({ ...ALL, nationsSize: 1, statesSize: 5, munisSize: 10 })).toBe(
      '1 nação(ões), 5 UFs, todos os municípios',
    );
  });
  it('partial + NOT muni-sliceable → no município segment, pluralised', () => {
    expect(
      geoHeaderText({ ...ALL, nationsSize: 2, statesSize: 5, muniSliceable: false }),
    ).toBe('2 nação(ões), 5 UFs');
  });
  it('cleared municípios (0) = no narrowing → "todos os", never "0 municípios"', () => {
    // dataFilters treats an emptied geo facet as NO constraint (shows all), so the summary
    // must say "todos os municípios" — not "0 municípios" while every município is shown.
    expect(geoHeaderText({ ...ALL, nationsSize: 1, statesSize: 5, munisSize: 0 })).toBe(
      '1 nação(ões), 5 UFs, todos os municípios',
    );
    // everything else full + munis cleared → still the whole territory
    expect(geoHeaderText({ ...ALL, munisSize: 0 })).toBe('todo o território');
  });
  // FILT-4: with zero UFs selected, the header used to still claim "todos os
  // municípios" — contradicting the section summary's own "0 municípios" built from
  // the very same selection a few lines below in FilterMenu. No UF selected means no
  // município segment at all, matching what geoChipText already did.
  it('zero UFs selected → no município segment (never "todos os municípios")', () => {
    expect(geoHeaderText({ ...ALL, nationsSize: 1, statesSize: 0, munisSize: 0 })).toBe(
      '1 nação(ões), 0 UFs',
    );
  });
});

describe('geoChipText (apply-time chip, title case)', () => {
  it('no geo → Não se aplica', () => {
    expect(geoChipText({ ...ALL, hasGeo: false })).toBe('Não se aplica');
  });
  it('only Brasil, all UFs → Brasil · N UFs (statesTotal)', () => {
    expect(geoChipText(BRASIL_ALL)).toBe('Brasil · 27 UFs');
  });
  it('everything selected → Todo o território', () => {
    expect(geoChipText(ALL)).toBe('Todo o território');
  });
  it('partial muni selection (not full) → UFs · municípios, pluralised', () => {
    expect(geoChipText({ ...ALL, nationsSize: 1, statesSize: 5, munisSize: 3 })).toBe(
      '5 UFs · 3 municípios',
    );
    expect(geoChipText({ ...ALL, nationsSize: 1, statesSize: 1, munisSize: 1 })).toBe(
      '1 UF · 1 município',
    );
  });
  it('muni full but not all-territory → nações · UFs, pluralised', () => {
    expect(geoChipText({ ...ALL, nationsSize: 2, statesSize: 5 })).toBe('2 nações · 5 UFs');
    expect(geoChipText({ ...ALL, nationsSize: 1, statesSize: 1 })).toBe('1 nação · 1 UF');
  });
  it('cleared municípios (0) = no narrowing → never "0 municípios" in the chip', () => {
    expect(geoChipText({ ...ALL, nationsSize: 2, statesSize: 5, munisSize: 0 })).toBe(
      '2 nações · 5 UFs',
    );
  });
});

// ---------------------------------------------------------------------------
// A sub-UF recorte deselects no UF, so every count these functions receive stays at
// its total and both answered with the WHOLE country — "todo o território" /
// "Brasil · 27 UFs" — for a 16-município slice of the Pará. The chip is the header's
// one-line statement of the active filter, and the ABNT "consulta detalhada"
// reference quotes it verbatim into a methods section, beside a permalink that DOES
// carry the recorte: the reference contradicted its own link.
// ---------------------------------------------------------------------------
describe('recorte sub-UF — nenhuma das duas resumidoras pode reivindicar o todo', () => {
  const RECORTE = 'Marajó (PA)';

  it('o chip diz o recorte, não "Brasil · 27 UFs"', () => {
    expect(geoChipText(BRASIL_ALL)).toBe('Brasil · 27 UFs');          // sem recorte
    expect(geoChipText({ ...BRASIL_ALL, subUf: RECORTE })).toBe(RECORTE);
  });

  it('a linha do menu diz o recorte, não "todo o território"', () => {
    expect(geoHeaderText(ALL)).toBe('todo o território');             // sem recorte
    expect(geoHeaderText({ ...ALL, subUf: RECORTE })).toBe(RECORTE);
  });

  // INVARIANTE: com um recorte ativo, nenhuma das duas pode produzir uma frase que
  // nomeie o todo — em nenhuma combinação de contagens.
  it('INVARIANTE: com recorte ativo, nenhuma das duas nomeia o todo', () => {
    const TODO = /Brasil|todo o território|todos os estados|todos os munic/i;
    const combos = [
      ALL, BRASIL_ALL,
      { ...ALL, statesSize: 1 },
      { ...ALL, nationsSize: 1, statesSize: 5, munisSize: 3 },
      { ...BRASIL_ALL, munisSize: 10 },
    ];
    for (const base of combos) {
      expect(geoChipText({ ...base, subUf: RECORTE })).not.toMatch(TODO);
      expect(geoHeaderText({ ...base, subUf: RECORTE })).not.toMatch(TODO);
    }
  });

  it('sem recorte, o texto antigo fica exatamente como era', () => {
    for (const fn of [geoChipText, geoHeaderText]) {
      expect(fn({ ...ALL, subUf: null })).toBe(fn(ALL));
      expect(fn({ ...BRASIL_ALL, subUf: undefined })).toBe(fn(BRASIL_ALL));
    }
  });
});

// ---------------------------------------------------------------------------
// The IBGE mesh SIZES the município universe. While it loads — and for good when it
// failed — that universe is unknown, but the selection is not: a deep link to two
// municípios of the Pará carries them as codes, and a full selection is stored as null.
// Until v1.108.1 both summaries read the list as no narrowing at all, so under a failed
// mesh the chip said "1 nação · 1 UF" and the ABNT citation quoted it.
// ---------------------------------------------------------------------------
describe('malha do IBGE ausente — a lista de municípios continua sendo um recorte', () => {
  const SEM_MALHA = { ...BRASIL_ALL, statesSize: 1, munisTotal: 0, muniSliceable: false };

  it('o chip conta os municípios da seleção', () => {
    expect(geoChipText({ ...SEM_MALHA, munisSize: 2, muniUniverseUnknown: true }))
      .toBe('1 UF · 2 municípios');
    // Counter-proof: the very same counts, without the flag, read as no narrowing.
    expect(geoChipText({ ...SEM_MALHA, munisSize: 2 })).toBe('1 nação · 1 UF');
  });

  it('a linha do menu também', () => {
    expect(geoHeaderText({ ...SEM_MALHA, munisSize: 2, muniUniverseUnknown: true }))
      .toBe('1 nação(ões), 1 UF, 2 municípios');
    expect(geoHeaderText({ ...SEM_MALHA, munisSize: 2 })).toBe('1 nação(ões), 1 UF');
  });

  it('sem município na seleção, nada muda: não há recorte a dizer', () => {
    for (const fn of [geoChipText, geoHeaderText]) {
      expect(fn({ ...SEM_MALHA, munisSize: 0, muniUniverseUnknown: true }))
        .toBe(fn({ ...SEM_MALHA, munisSize: 0 }));
    }
  });

  it('com a malha carregada o universo é conhecido, e a seleção cheia segue sem recorte', () => {
    const cheia = { ...ALL, nationsSize: 1, statesSize: 5, munisSize: 10 };
    for (const fn of [geoChipText, geoHeaderText]) {
      expect(fn({ ...cheia, muniUniverseUnknown: true })).toBe(fn(cheia));
    }
  });
});

// ---------------------------------------------------------------------------
// A whole region is named (v1.108.58). A region reaches the data only through its states, and
// the two functions never looked at the states: the filter, the menu's line and the ABNT
// citation said "1 nação · 9 UFs" for the Nordeste, under a map trail that said
// "Brasil › Nordeste". The rule, case by case, over the REAL registries (data.js, loaded by
// vitest.setup.js) and the panel's one prose list (seriesUtils.js, same):
//   - a whole region → its name; several → the names, in the registry's (IBGE's) order;
//   - whole regions plus loose UFs → the regions named, the rest counted;
//   - a partial selection (no whole region) → the count, as before;
//   - municípios, or a recorte below the UF → the recorte, never the region;
//   - all five regions → Brasil.
// ---------------------------------------------------------------------------
describe('a whole region is named, the other UFs counted (v1.108.58)', () => {
  const ufsOf = (region) => window.UF_DATA.filter((u) => u.region === region).map((u) => u.uf);
  const NE = ufsOf('NE');
  const SUL = ufsOf('S');
  const NORTE = ufsOf('N');
  // As main.jsx and the menu call them: one nation (Brasil), the menu's region count, and the
  // UF count of the selection, beside the selection itself.
  const chip = (ufs, over = {}) =>
    geoChipText({ ...BRASIL_ALL, statesSize: ufs.length, ufs, ...over });
  const linha = (ufs, over = {}) =>
    geoHeaderText({ ...BRASIL_ALL, statesSize: ufs.length, ufs, ...over });

  it('the registry the rule reads: the 9 UFs of the Nordeste, 3 of the Sul, 7 of the Norte', () => {
    expect(NE).toEqual(['MA', 'CE', 'RN', 'PI', 'PB', 'BA', 'PE', 'AL', 'SE']);
    expect([SUL.length, NORTE.length]).toEqual([3, 7]);
  });

  it('one whole region: its name, on the chip and on the menu line alike', () => {
    expect(chip(NE)).toBe('Nordeste');
    expect(linha(NE)).toBe('Nordeste');
    expect(chip(SUL)).toBe('Sul');
  });

  it('the UFs in any order, or repeated, are still the region', () => {
    expect(chip([...NE].sort())).toBe('Nordeste');
    expect(chip([...NE].reverse())).toBe('Nordeste');
    expect(chip([...NE, 'BA'], { statesSize: 9 })).toBe('Nordeste');
  });

  it('several whole regions: the names, in IBGE order, whatever the order of the UFs', () => {
    expect(chip([...SUL, ...NE])).toBe('Nordeste e Sul');
    expect(linha([...SUL, ...NE])).toBe('Nordeste e Sul');
    expect(chip([...SUL, ...NORTE, ...NE])).toBe('Norte, Nordeste e Sul');
  });

  it('whole regions plus loose UFs: the regions named, the loose UFs counted', () => {
    expect(chip([...NE, 'MG'])).toBe('Nordeste e mais 1 UF');
    expect(linha([...NE, 'MG'])).toBe('Nordeste e mais 1 UF');
    expect(chip([...NE, ...SUL, 'MG', 'SP'])).toBe('Nordeste, Sul e mais 2 UFs');
    // A loose UF of a region already partly chosen: still loose, still counted.
    expect(chip([...SUL, 'BA', 'PE'])).toBe('Sul e mais 2 UFs');
  });

  it('a partial selection keeps its count: part of a region is never the region', () => {
    expect(chip(['BA', 'CE', 'PE'])).toBe('1 nação · 3 UFs');
    expect(linha(['BA', 'CE', 'PE'])).toBe('1 nação(ões), 3 UFs, todos os municípios');
    // Eight of the nine: one short of the Nordeste is not the Nordeste.
    const oito = NE.filter((uf) => uf !== 'SE');
    expect(chip(oito)).toBe('1 nação · 8 UFs');
    expect(linha(oito)).toBe('1 nação(ões), 8 UFs, todos os municípios');
    expect(chip(['PA'])).toBe('1 nação · 1 UF');
  });

  it('municípios, or a recorte below the UF: the recorte, never the region holding it', () => {
    // A recorte (the apply path and main.jsx pass its short form as subUf).
    expect(chip(NE, { subUf: 'Recôncavo Baiano (BA)' })).toBe('Recôncavo Baiano (BA)');
    expect(linha(NE, { subUf: 'Recôncavo Baiano (BA)' })).toBe('Recôncavo Baiano (BA)');
    // Municípios alone with the mesh known: the menu's line counts them.
    expect(linha(NE, { munisSize: 3 })).toBe('1 nação(ões), 9 UFs, 3 municípios');
    // Municípios alone with the mesh unknown: still a narrowing, still counted.
    const semMalha = { munisSize: 2, munisTotal: 0, muniSliceable: false, muniUniverseUnknown: true };
    expect(chip(NE, semMalha)).toBe('9 UFs · 2 municípios');
    expect(linha(NE, semMalha)).toBe('1 nação(ões), 9 UFs, 2 municípios');
  });

  it('all five regions are Brasil, and keep Brasil’s text', () => {
    const todas = window.UF_DATA.map((u) => u.uf);
    expect(chip(todas)).toBe('Brasil · 27 UFs');
    expect(linha(todas)).toBe('Brasil · todos os estados');
    expect(filterSummary.wholeRegions(todas)).toBeNull();
  });

  it('a code the registry does not know completes no region and is counted beside it', () => {
    // COMEX's pseudo-origins (ND, EX…) carry no region in the registry.
    expect(chip([...NE, 'ND'])).toBe('Nordeste e mais 1 UF');
    expect(chip(['ND'])).toBe('1 nação · 1 UF');
  });

  it('no UF list, or no registry, or no prose list: nothing is named, the count stays', () => {
    expect(chip([], { ufs: undefined, statesSize: 9 })).toBe('1 nação · 9 UFs');
    const { REGIONS, UF_DATA, listaComE } = window;
    try {
      window.REGIONS = [];
      expect(chip(NE)).toBe('1 nação · 9 UFs');
      window.REGIONS = REGIONS;
      window.UF_DATA = undefined;
      expect(chip(NE)).toBe('1 nação · 9 UFs');
      window.UF_DATA = UF_DATA;
      window.listaComE = undefined;
      expect(chip(NE)).toBe('1 nação · 9 UFs');
      expect(filterSummary.regionsFileText(NE)).toBeNull();
    } finally {
      Object.assign(window, { REGIONS, UF_DATA, listaComE });
    }
    expect(chip(NE)).toBe('Nordeste');
  });

  it('a file never counts: the regions named, the loose UFs by abbreviation', () => {
    const { regionsFileText } = filterSummary;
    expect(regionsFileText(NE)).toBe('Nordeste');
    expect(regionsFileText([...SUL, ...NE])).toBe('Nordeste e Sul');
    expect(regionsFileText([...NE, 'SP', 'MG'])).toBe('Nordeste, MG e SP');
    // No whole region: null, and the file keeps its own list.
    expect(regionsFileText(['BA', 'CE'])).toBeNull();
  });
});
