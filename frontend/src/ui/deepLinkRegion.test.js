// deepLinkRegion.test.js — a link's `?rg=` (the region) reaches the data through its states.
//
// The defect (seen 2026-12-06 on the main build, served locally against production):
// `/?v=geo&b=mdic_comex&rg=NE` opened the Geografia with the trail "Brasil › Nordeste" while
// every number on the screen was the country's. A region narrows the data only through
// `summary.states` (dataFilters.js), and the link carried no `st`. Every way into a region
// writes both keys (geoDrill.enterRegion; the filter menu's cascade), except one: stepping out
// of a UF back to its region with a click on empty map space cleared the states and kept the
// region, so the panel itself wrote such links.
//
// The registries (data.js), the decoder and the encoder (urlState.js) and the drill trail
// (geoDrill.js) are the REAL modules.

import { describe, expect, it } from 'vitest';

import './data.js';
import './bancos.js';
import './views.js';
import './urlState.js';
import './filterSummary.js'; // the trail names whole regions with the filter's rule (v1.108.58)
import { drillLevel, drillTrail, isRegionExpansion } from './geoDrill.js';

const decode = (search) => window.readStateFromURL(search).summary;
const NE = ['AL', 'BA', 'CE', 'MA', 'PB', 'PE', 'PI', 'RN', 'SE'];
const N = ['AC', 'AM', 'AP', 'PA', 'RO', 'RR', 'TO'];

describe('?rg= without ?st= — the states come from the region', () => {
  it('rg=NE opens the Nordeste: its nine states, not the country', () => {
    const s = decode('?v=geo&b=mdic_comex&rg=NE');
    expect(s.regions).toEqual(['NE']);
    expect(s.states).toEqual(NE);
  });

  it('the trail names exactly what the data covers: the region, as its own expansion', () => {
    const s = decode('?v=geo&b=mdic_comex&rg=NE');
    expect(isRegionExpansion(s, NE)).toBe(true);
    expect(drillLevel(s, false)).toBe('uf');
    expect(drillTrail(s, { regionLabel: 'Nordeste', regionUfs: NE }, false).map((c) => c.label))
      .toEqual(['Brasil', 'Nordeste']);
  });

  it('several regions give the union of their states', () => {
    const s = decode('?v=geo&b=ibge_pam&rg=N,NE');
    expect(s.regions).toEqual(['N', 'NE']);
    expect(s.states).toEqual([...N, ...NE].sort());
  });

  it('several regions: the trail names them, as the filter does, instead of counting 16 UFs', () => {
    const s = decode('?v=geo&b=mdic_comex&rg=N,NE');
    expect(drillTrail(s, {}, false).map((c) => c.label)).toEqual(['Brasil', 'Norte e Nordeste']);
  });

  it('a st beside rg is a narrowing inside the region, and stays as written', () => {
    expect(decode('?v=geo&b=mdic_comex&rg=NE&st=PE')).toMatchObject({ regions: ['NE'], states: ['PE'] });
    expect(decode('?v=geo&b=mdic_comex&rg=NE&st=-')).toMatchObject({ regions: ['NE'], states: [] });
  });

  it('an unknown region is dropped, never asked for as a recorte with no UF', () => {
    expect(decode('?v=geo&b=mdic_comex&rg=XX')).toMatchObject({ regions: null, states: null });
    expect(decode('?v=geo&b=mdic_comex&rg=NE,XX')).toMatchObject({ regions: ['NE'], states: NE });
    expect(decode('?v=geo&b=mdic_comex&rg=-')).toMatchObject({ regions: null, states: null });
  });

  it('the five regions together are Brasil: no narrowing, as the encoder writes them', () => {
    expect(decode('?v=geo&b=mdic_comex&rg=N,NE,CO,SE,S')).toMatchObject({ regions: null, states: null });
    expect(decode('?v=geo&b=mdic_comex&rg=N,NE,CO,SE,S&st=PE')).toMatchObject({ regions: null, states: ['PE'] });
  });

  it('a link with no rg is untouched', () => {
    expect(decode('?v=geo&b=mdic_comex&st=PE')).toMatchObject({ regions: null, states: ['PE'] });
    expect(decode('?v=geo&b=mdic_comex')).toMatchObject({ regions: null, states: null });
  });

  it('the link the panel writes back carries the states, and reads the same again', () => {
    const s = decode('?v=geo&b=mdic_comex&rg=NE');
    const qs = window.urlEncodeState(window.buildUrlState({ view: 'geo', database: 'mdic_comex', summary: s }));
    expect(qs).toContain('rg=NE');
    expect(decodeURIComponent(qs)).toContain(`st=${NE.join(',')}`);
    expect(decode(`?${qs}`)).toMatchObject({ regions: ['NE'], states: NE });
  });
});

describe('resolveUrlRegions — fails closed without the registries', () => {
  it('drops the region rather than leave it with no states', () => {
    const { REGIONS, UF_DATA } = window;
    try {
      window.REGIONS = undefined;
      window.UF_DATA = undefined;
      expect(window.resolveUrlRegions(['NE'], null)).toEqual({ regions: null, states: null });
      expect(window.resolveUrlRegions(['NE'], ['PE'])).toEqual({ regions: null, states: ['PE'] });
    } finally {
      window.REGIONS = REGIONS;
      window.UF_DATA = UF_DATA;
    }
  });
});
