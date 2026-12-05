// recorteTerritorial.test.js — the recorte below the UF, every part of it, in two forms (v1.108.43).
//
// One recorte, two narrowings: the aggregate facets and the municípios chosen one by one. Until
// v1.108.43 each surface named a different part of it. The chip and the citation said the
// mesorregião and dropped the municípios beside it; the card and the map popup named nothing
// under municípios alone; and past two facets everything but the file counted ("3 recortes
// (PA)"), the citation included. One helper now gives every surface the same recorte, in the
// form its room allows: the long one names everything (file, citation, card), the short one
// counts (chip, 180-px popup).
//
// The rows are IBGE's own, from the production mesh (GET /api/geo-mesh, 2026-12-04).

import { describe, expect, it } from 'vitest';

import { recorteTerritorial } from './geoDrill.js';
// The municípios a recorte covers are dataFilters' to decide (window.municipiosDoRecorte), by
// the rule the cube is read by. The helper reads that rule; it does not keep a copy.
import './dataFilters.js';

const linha = (cityCode, cityName, uf, meso, micro, inter, imed) => ({
  cityCode, cityName, uf,
  meso: { code: meso[0], name: meso[1] },
  micro: { code: micro[0], name: micro[1] },
  intermediaria: { code: inter[0], name: inter[1] },
  imediata: { code: imed[0], name: imed[1] },
});
const MARAJO = ['1502', 'Marajó'];
const METROPOLITANA = ['1503', 'Metropolitana de Belém'];
const NORDESTE = ['1504', 'Nordeste Paraense'];
const MALHA = [
  linha('1501402', 'Belém', 'PA', METROPOLITANA, ['15007', 'Belém'], ['1501', 'Belém'], ['150001', 'Belém']),
  linha('1500800', 'Ananindeua', 'PA', METROPOLITANA, ['15007', 'Belém'], ['1501', 'Belém'], ['150001', 'Belém']),
  linha('1500107', 'Abaetetuba', 'PA', NORDESTE, ['15011', 'Cametá'], ['1501', 'Belém'], ['150003', 'Abaetetuba']),
  linha('1501808', 'Breves', 'PA', MARAJO, ['15005', 'Furos de Breves'], ['1507', 'Breves'], ['150020', 'Breves']),
  linha('1504505', 'Melgaço', 'PA', MARAJO, ['15004', 'Portel'], ['1507', 'Breves'], ['150020', 'Breves']),
  linha('1500305', 'Afuá', 'PA', MARAJO, ['15005', 'Furos de Breves'], ['1507', 'Breves'], ['150020', 'Breves']),
  linha('1507904', 'Soure', 'PA', MARAJO, ['15006', 'Arari'], ['1507', 'Breves'], ['150021', 'Soure-Salvaterra']),
  linha('1302603', 'Manaus', 'AM', ['1303', 'Centro Amazonense'], ['13007', 'Manaus'], ['1301', 'Manaus'], ['130001', 'Manaus']),
];
const BREVES = '1501808';
const MELGACO = '1504505';
const BELEM = '1501402';

describe('recorteTerritorial — the three selections the forms were agreed on', () => {
  it('a mesorregião and a município in it: the chip counts it, the long form names it', () => {
    expect(recorteTerritorial({ states: ['PA'], mesos: ['1502'], munis: [BREVES] }, MALHA)).toEqual({
      curta: 'Marajó (PA) · 1 município',
      longa: 'Marajó (PA) · Breves (PA)',
      nomes: ['Marajó', 'Breves (PA)'],
    });
  });

  it('municípios alone: counted with their UF in the short form, named in the long one', () => {
    expect(recorteTerritorial({ states: ['PA'], munis: [MELGACO, BREVES] }, MALHA)).toEqual({
      curta: '1 UF · 2 municípios',
      longa: 'Breves (PA) e Melgaço (PA)',
      nomes: ['Breves (PA)', 'Melgaço (PA)'],
    });
  });

  it('three mesorregiões: the short form counts them as the chip always has, the long one names each', () => {
    const r = recorteTerritorial({ mesos: ['1503', '1502', '1504'] }, MALHA);
    expect(r.curta).toBe('3 recortes (PA)');
    expect(r.longa).toBe('Marajó, Metropolitana de Belém e Nordeste Paraense (PA)');
    expect(r.nomes).toEqual(['Marajó', 'Metropolitana de Belém', 'Nordeste Paraense']);
  });
});

describe('recorteTerritorial — the municípios are the ones the data covers', () => {
  it('a hand-edited link that pairs the Marajó with Belém covers none, and both forms say so', () => {
    // The cube sums the intersection (dataFilters' rule), and Belém is not in the Marajó.
    expect(recorteTerritorial({ mesos: ['1502'], munis: [BELEM] }, MALHA)).toEqual({
      curta: 'Marajó (PA) · 0 municípios',
      longa: 'Marajó (PA) · 0 municípios',
      nomes: ['Marajó'],
    });
  });

  it('only the chosen municípios inside the facet are named and counted', () => {
    const r = recorteTerritorial({ mesos: ['1502'], munis: [BREVES, BELEM, MELGACO] }, MALHA);
    expect(r.curta).toBe('Marajó (PA) · 2 municípios');
    expect(r.longa).toBe('Marajó (PA) · Breves (PA) e Melgaço (PA)');
  });

  it('a município outside the chosen UFs is not covered: the UF grid keeps only those UFs', () => {
    expect(recorteTerritorial({ states: ['AM'], munis: [BREVES] }, MALHA)).toEqual({
      curta: '0 municípios', longa: '0 municípios', nomes: [],
    });
  });

  it('municípios across two UFs count both UFs, and sort by name as pt-BR does', () => {
    const r = recorteTerritorial({ munis: ['1302603', '1500800', '1500107'] }, MALHA);
    expect(r.curta).toBe('2 UFs · 3 municípios');
    expect(r.longa).toBe('Abaetetuba (PA), Ananindeua (PA) e Manaus (AM)');
  });

  it('a UF ticked with no município chosen in it adds nothing: the UFs counted are those covered', () => {
    // The município list narrows every UF, so the Amazonas sums nothing here. Until v1.108.43
    // the chip counted the UFs ticked and said "2 UFs · 2 municípios".
    expect(recorteTerritorial({ states: ['PA', 'AM'], munis: [BREVES, MELGACO] }, MALHA)).toEqual({
      curta: '1 UF · 2 municípios',
      longa: 'Breves (PA) e Melgaço (PA)',
      nomes: ['Breves (PA)', 'Melgaço (PA)'],
    });
  });
});

describe('recorteTerritorial — how the long form joins the facets', () => {
  it('one level: a list, because a município is in ONE of them', () => {
    const r = recorteTerritorial({ mesos: ['1503', '1502'] }, MALHA);
    expect(r.longa).toBe('Marajó e Metropolitana de Belém (PA)');
    // The short form is the chip as it was, in the selection's order.
    expect(r.curta).toBe('Metropolitana de Belém · Marajó (PA)');
  });

  it('two levels: " · ", because a município must be in BOTH (subUfLabel)', () => {
    const r = recorteTerritorial({ mesos: ['1504'], inters: ['1501'] }, MALHA);
    expect(r.longa).toBe('Nordeste Paraense · Belém (PA)');
    expect(r.curta).toBe('Nordeste Paraense · Belém (PA)');
  });

  it('a list per level, levels joined: "A e B · C"', () => {
    expect(recorteTerritorial({ mesos: ['1502', '1503'], imediatas: ['150001'] }, MALHA).longa)
      .toBe('Marajó e Metropolitana de Belém · Belém (PA)');
  });

  it('every UF the facets resolve to', () => {
    expect(recorteTerritorial({ mesos: ['1502', '1303'] }, MALHA).longa)
      .toBe('Centro Amazonense e Marajó (AM, PA)');
  });

  it('one facet: both forms are the chip as it was', () => {
    expect(recorteTerritorial({ mesos: ['1502'] }, MALHA))
      .toEqual({ curta: 'Marajó (PA)', longa: 'Marajó (PA)', nomes: ['Marajó'] });
  });

  it('the names the long form carries, facets first, for the card to know when to collapse', () => {
    const r = recorteTerritorial({ mesos: ['1502', '1503', '1504'], munis: [BREVES, BELEM] }, MALHA);
    expect(r.nomes).toEqual(['Marajó', 'Metropolitana de Belém', 'Nordeste Paraense', 'Belém (PA)', 'Breves (PA)']);
    expect(r.curta).toBe('3 recortes (PA) · 2 municípios');
    expect(r.longa).toBe('Marajó, Metropolitana de Belém e Nordeste Paraense (PA) · Belém (PA) e Breves (PA)');
  });

  it('the municípios join as the facets of one level do, because the citation is prose: "A e B", "A, B e C"', () => {
    expect(recorteTerritorial({ munis: [MELGACO, BREVES] }, MALHA).longa).toBe('Breves (PA) e Melgaço (PA)');
    expect(recorteTerritorial({ munis: [MELGACO, BREVES, '1500305'] }, MALHA).longa)
      .toBe('Afuá (PA), Breves (PA) e Melgaço (PA)');
    // After a facet, the " · " of the levels, then the same prose list.
    expect(recorteTerritorial({ mesos: ['1502'], munis: [MELGACO, BREVES] }, MALHA).longa)
      .toBe('Marajó (PA) · Breves (PA) e Melgaço (PA)');
  });
});

describe('recorteTerritorial — nothing narrows, or nothing can be resolved', () => {
  it('null when nothing narrows: no facet, and no município list short of the whole mesh', () => {
    expect(recorteTerritorial({}, MALHA)).toBeNull();
    expect(recorteTerritorial(null, MALHA)).toBeNull();
    expect(recorteTerritorial({ munis: [] }, MALHA)).toBeNull();
    expect(recorteTerritorial({ munis: MALHA.map((m) => m.cityCode) }, MALHA)).toBeNull();
  });

  it('without the mesh, a facet is named by its code and the município list is counted as it stands', () => {
    for (const semMalha of [null, []]) {
      expect(recorteTerritorial({ mesos: ['1502'], munis: [BREVES, MELGACO] }, semMalha)).toEqual({
        curta: '1502 · 2 municípios', longa: '1502 · 2 municípios', nomes: ['1502'],
      });
    }
  });

  it('without the mesh, municípios alone have neither a name nor a covered count: null', () => {
    // Each caller then keeps its own unknown-universe wording (filterSummary.muniNarrowing).
    expect(recorteTerritorial({ munis: [BREVES] }, null)).toBeNull();
    expect(recorteTerritorial({ munis: [BREVES] }, [])).toBeNull();
  });

  it('a code the mesh does not resolve is said as a code, with no UF invented', () => {
    expect(recorteTerritorial({ mesos: ['9999'] }, MALHA))
      .toEqual({ curta: '9999', longa: '9999', nomes: ['9999'] });
  });
});
