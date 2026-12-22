// filtersSchema.test.js — locks the capability-gating contract that makes the
// FilterMenu show ONLY the dims the active banco can actually filter on.
//
// The registries are side-effect modules that populate window.*; import them in
// dependency order: bancos (BANCOS/bancoById/isMonetaryBanco) → views
// (CAPABILITIES) → filtersSchema (FILTER_SCHEMAS + dimAppliesTo/bancoFilterDims/
// flowOptionsFor + the drift lint).

import { describe, expect, it, vi } from 'vitest';

// The registry of the 8 levels belongs to the EDITOR (data/enrichment.js); the filter reads them from there so
// that the scale cannot diverge from what the editor writes.
import '../data/enrichment.js';
import './bancos.js';
import './views.js';
import './filtersSchema.js';

describe('dimAppliesTo — capability crossing (requires × provides)', () => {
  it('a universal dim (requires:null) applies to every banco', () => {
    const periodo = { id: 'periodo', requires: null };
    expect(window.dimAppliesTo('ibge_pevs', periodo)).toBe(true);
    expect(window.dimAppliesTo('un_comtrade', periodo)).toBe(true);
  });

  it('a geo dim applies only to bancos that provide geo', () => {
    const geo = { id: 'geografia', requires: 'geo' };
    expect(window.dimAppliesTo('ibge_pevs', geo)).toBe(true); // provides geo
    expect(window.dimAppliesTo('mdic_comex', geo)).toBe(true); // provides geo (uf)
    expect(window.dimAppliesTo('un_comtrade', geo)).toBe(false); // country-only, no geo
  });

  it('a flow dim applies only to trade bancos that provide flow', () => {
    const flow = { id: 'fluxo', requires: 'flow' };
    expect(window.dimAppliesTo('mdic_comex', flow)).toBe(true);
    expect(window.dimAppliesTo('un_comtrade', flow)).toBe(true);
    expect(window.dimAppliesTo('ibge_pevs', flow)).toBe(false); // production, no flow
  });
});

describe('bancoFilterDims — only backed AND applicable dims (everything else hidden)', () => {
  const ids = (banco) => window.bancoFilterDims(banco).map((d) => d.id);

  it('PEVS: the production dims, in order — with `tabela` since the survey has two tables', () => {
    // `origem` (extração nativa | silvicultura plantada) joined in 2026-08-29 when the
    // t291 half was ingested. It sits right after produtos on purpose: it changes WHAT a
    // number covers, so it belongs beside the product choice rather than buried below the
    // period. See PLANS/silvicultura_source.md.
    // `nivel` (industrialização) joined on 2026-08-29: it was the only dimension the
    // dashboard classified but did not let you filter — the axis existed in the editor and in the
    // "Valor agregado" view, but not in the menu.
    expect(ids('ibge_pevs')).toEqual([
      'produtos', 'nivel', 'tabela', 'periodo', 'geografia', 'qualidade',
    ]);
  });

  // PAM and PPM, and the trade bancos below, are held to EXACT lists. With
  // `arrayContaining` these tests could not see a dim the menu renders and the schema does
  // not declare: until v1.108.71 the industrialization level (offered to every banco with
  // products) was declared only by PEVS, and the quality filter not by the trade bancos.
  it('PAM and PPM: the production dims, without the PEVS-only `tabela`', () => {
    for (const banco of ['ibge_pam', 'ibge_ppm']) {
      expect(ids(banco)).toEqual(['produtos', 'nivel', 'periodo', 'geografia', 'qualidade']);
    }
  });

  it('COMEX: the backed dims in order; the data-blocked pais/via/valor stay hidden', () => {
    expect(ids('mdic_comex')).toEqual([
      'periodo', 'ncm', 'nivel', 'fluxo', 'uf_origem', 'qualidade',
    ]); // pais, via and valor are backed:false → hidden
  });

  it('COMTRADE: flow, products and both country filters; valor hidden; no geo dim', () => {
    // reporter/partner are server-side FILTERS (backed:true, serverParam reporters/partners).
    expect(ids('un_comtrade')).toEqual([
      'periodo', 'hs6', 'nivel', 'flow', 'reporter', 'partner', 'qualidade',
    ]); // valor is backed:false → hidden
  });

  it('no banco offers a value-range filter: the cut does not exist (FilterMenu.jsx)', () => {
    // Until v1.108.71 the IBGE `periodo` dims were type 'period-value', labelled "Período &
    // faixa de valor" and backed, a promise of a value cut no reader applies.
    for (const banco of window.BANCOS) {
      const types = window.bancoFilterDims(banco.id).map((d) => d.type);
      expect(types, banco.id).not.toContain('value-range');
      expect(types, banco.id).not.toContain('period-value');
    }
  });

  it('SEFAZ (not yet backed): every dim hidden until the source is ingested', () => {
    expect(ids('sefaz_nf')).toEqual([]);
  });
});

describe('isMonetaryBanco — gates the currency/correction conventions', () => {
  it('every current banco is monetary', () => {
    ['ibge_pevs', 'ibge_pam', 'ibge_ppm', 'mdic_comex', 'un_comtrade', 'sefaz_nf'].forEach((id) =>
      expect(window.isMonetaryBanco(id)).toBe(true),
    );
  });

  it('a physical-only banco (no baseCurrency, no currency metric) is NOT monetary', () => {
    expect(window.isMonetaryBanco({ id: 'x', metrics: [{ family: 'mass' }] })).toBe(false);
  });
});

describe('flowOptionsFor — server-side flow universe', () => {
  it('returns the direction options for trade bancos, null for production bancos', () => {
    expect(window.flowOptionsFor('mdic_comex').map((o) => o.value)).toContain('export');
    // TOTALS-ONLY (2026-07): COMTRADE ingests only the two direction totals (export/import).
    // The sub-flows (re-export/re-import) are subsets of X/M — no longer ingested nor offered.
    const comtradeFlows = window.flowOptionsFor('un_comtrade').map((o) => o.value);
    expect(comtradeFlows).toEqual(['all', 'export', 'import']);
    expect(comtradeFlows).not.toContain('re-export');
    expect(window.flowOptionsFor('ibge_pevs')).toBeNull();
  });
});

describe('customsOptionsFor — server-side regime (customs procedure) universe', () => {
  it('is FROZEN (2026-07): null for every banco under the totals-only base', () => {
    // Totals-only ingests only customsCode=C00, so customs_code is a constant → the
    // "Regime aduaneiro" filter is hidden (FilterMenu gates on non-null options).
    expect(window.customsOptionsFor('un_comtrade')).toBeNull();
    expect(window.customsOptionsFor('mdic_comex')).toBeNull(); // COMEX has no customs_code
    expect(window.customsOptionsFor('ibge_pevs')).toBeNull();
  });
});

describe('marketOptionsFor — server-side tipo-de-mercado universe', () => {
  it('is FROZEN (2026-07): null for every banco (Tipo de mercado hidden)', () => {
    // Needs the customs-procedure detail the totals-only base no longer carries.
    expect(window.marketOptionsFor('un_comtrade')).toBeNull();
    expect(window.marketOptionsFor('mdic_comex')).toBeNull(); // no market_nature
    expect(window.marketOptionsFor('ibge_pevs')).toBeNull();
  });
});

describe('auditFilterSchemaCoverage — the shipped schema has no drift', () => {
  it('does not warn: known capabilities, flow options, a backed dim for each filterable one', () => {
    // Check 3 (v1.108.71) fired 8 times over the registries of v1.108.67: COMEX partner and
    // quality, COMTRADE quality, and all five of SEFAZ's. Quality was drift (the menu
    // renders it for every banco that provides it), SEFAZ is `planned`, and COMEX partner
    // is view-only by decision (`unfilteredCapabilities` in its schema says why). The
    // planned rule (v1.108.79) fired once over the registries of v1.108.75: SEFAZ claimed
    // 'quality' with no dim for it in its preview.
    window.__filterSchemaAudited = false; // reset the once-per-run guard
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    window.auditFilterSchemaCoverage();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

// The FilterMenu does not read the schema to decide which sections to draw: it gates each
// one on a capability or on its own options helper (FilterMenu.jsx, hasNivel/hasOrigem/
// hasFlow/hasCountries/hasGeo/hasQuality). The schema is what documents those sections, so
// for every banco with a table each gate must agree with a backed dim. A gate with no dim
// is a filter the registry does not know; a backed dim with no gate is a filter the menu
// never draws.
describe('the menu gates agree with the backed dims of each schema', () => {
  const live = () => window.BANCOS.filter((b) => !window.FILTER_SCHEMAS[b.id].planned);
  const backedBy = (bancoId, pred) =>
    (window.FILTER_SCHEMAS[bancoId].dims || []).some((d) => d.backed && pred(d));
  const byParam = (param) => (d) => d.serverParam === param;
  const byCapability = (cap) => (d) => d.requires === cap;

  it('covers the five bancos with data, and SEFAZ is the planned one', () => {
    expect(live().map((b) => b.id)).toEqual([
      'ibge_pevs', 'ibge_pam', 'ibge_ppm', 'mdic_comex', 'un_comtrade',
    ]);
    expect(window.FILTER_SCHEMAS.sefaz_nf.planned).toBe(true);
  });

  it.each([
    ['industrialization level', (id) => !!window.nivelOptionsFor(id), byParam('niveis')],
    ['flow', (id) => !!window.flowOptionsFor(id), byParam('flow')],
    ['tabela', (id) => !!window.tabelaOptionsFor(id), byParam('tabela')],
    ['reporting country', (id) => window.hasCountryFilters(id), byParam('reporters')],
    ['partner country', (id) => window.hasCountryFilters(id), byParam('partners')],
    // Frozen today (no options, dims commented out); un-freezing one side alone fails here.
    ['customs regime', (id) => !!window.customsOptionsFor(id), byParam('customs')],
    ['market type', (id) => !!window.marketOptionsFor(id), byParam('market')],
  ])('%s: offered by the menu exactly where a backed dim declares it', (_name, gate, pred) => {
    for (const b of live()) {
      expect(backedBy(b.id, pred), b.id).toBe(gate(b.id));
    }
  });

  it.each(['product', 'geo', 'quality'])(
    "'%s': provided by the banco exactly where a backed dim requires it",
    (cap) => {
      for (const b of live()) {
        expect(backedBy(b.id, byCapability(cap)), b.id).toBe(b.provides.includes(cap));
      }
    },
  );
});

describe('DIM_TYPE_LABEL — every dim type in the researcher\'s words', () => {
  it('names each type the schemas use, and only those', () => {
    // The preview of a banco with no data printed the tokens ('multi-tree',
    // 'geo-cascade'…) until v1.108.71. A type without a label would print its token again.
    const used = new Set(
      Object.values(window.FILTER_SCHEMAS).flatMap((s) => s.dims.map((d) => d.type)),
    );
    expect(new Set(Object.keys(window.DIM_TYPE_LABEL))).toEqual(used);
    for (const label of Object.values(window.DIM_TYPE_LABEL)) {
      expect(label).toMatch(/^[a-zà-ú][a-zà-ú ]+$/); // pt-BR words, no token punctuation
    }
  });
});

// ── nivelOptionsFor ──────────────────────────────────────────────────────────
//
// The first version gated on a hand-written LIST of bancos, and it went up without
// IBGE PAM: I built it from a query whose result I truncated, and `ibge_pam`
// sorts right before `ibge_pevs` — the line that would include it was exactly the one cut.
// Deriving from the capability makes that mistake impossible to repeat.
describe('nivelOptionsFor — derivado da capacidade, não de uma lista', () => {
  it('oferece os níveis para TODO banco que tem produtos, PAM incluído', () => {
    for (const id of ['ibge_pevs', 'ibge_pam', 'ibge_ppm', 'mdic_comex', 'un_comtrade']) {
      const opts = window.nivelOptionsFor(id);
      expect(opts, `${id} ficou sem o filtro de industrialização`).toBeTruthy();
      expect(opts.length).toBe((window.ENRICH_LEVELS || []).length + 1); // +1 = no classification
    }
  });

  it('a escala vem de ENRICH_LEVELS, que é o registro do editor', () => {
    // A copy of the scale here could diverge from what the editor writes; the filter
    // would offer levels nobody can assign, or omit those that exist.
    const ids = window.nivelOptionsFor('ibge_pevs').map((o) => o.value);
    for (const l of window.ENRICH_LEVELS) expect(ids).toContain(l.id);
    expect(ids).toContain('sem_classificacao');
  });

  it('é null para um banco sem produtos', () => {
    expect(window.nivelOptionsFor('__inexistente__')).toBeNull();
  });
});
