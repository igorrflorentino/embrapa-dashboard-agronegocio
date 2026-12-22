// crossViews.test.js — the multi-fonte usability gate (window.crossViewApplies),
// which lets the perspective picker show ONLY the cross perspectives the user can
// actually use. Three axes: data-blocked (authored), source-availability, and the
// ≥2-comparable-series rule for the free-form comparator.

import { describe, expect, it } from 'vitest';

import './bancos.js';
import './views.js';

describe('crossViewApplies — multi-fonte perspective usability', () => {
  it('data-blocked perspectives are not usable (state=preview)', () => {
    for (const id of ['cross_chain', 'cross_lag']) {
      const r = window.crossViewApplies(id);
      expect(r.usable).toBe(false);
      expect(r.state).toBe('preview');
      expect(r.reason).toMatch(/[Dd]emonstra/);
    }
  });

  it('working cross perspectives are usable (live sources)', () => {
    for (const id of ['cross_export_coef', 'cross_market_share', 'cross_price_spread', 'cross_mirror']) {
      expect(window.crossViewApplies(id).usable).toBe(true);
    }
  });

  it('the free-form comparator (cross_source) is usable while ≥2 comparable series exist', () => {
    // allMetricRefs spans PEVS(3)+COMEX(4)+COMTRADE(3) — well over 2.
    expect(window.allMetricRefs().length).toBeGreaterThanOrEqual(2);
    expect(window.crossViewApplies('cross_source').usable).toBe(true);
  });

  it('curated perspectives open while their sources load (needs-activation is a separate state)', () => {
    expect(window.crossViewApplies('curated_value_added').usable).toBe(true);
    expect(window.crossViewApplies('curated_market_nature').usable).toBe(true);
  });

  it('a non-cross view short-circuits to usable (this gate is cross-only)', () => {
    expect(window.crossViewApplies('overview').usable).toBe(true);
  });

  it('source-availability: a cross view becomes Indisponível when a source has no data', () => {
    // Temporarily mark a live source as a no-data maturity stage and confirm the
    // perspective that depends on it flips to state=na. Restore afterward.
    const comtrade = window.bancoById('un_comtrade');
    const prev = comtrade.maturity;
    try {
      comtrade.maturity = 'planejado'; // MATURITY.planejado.hasData === false
      const r = window.crossViewApplies('cross_market_share'); // sources: comex + comtrade
      expect(r.usable).toBe(false);
      expect(r.state).toBe('na');
      expect(r.reason).toMatch(/Fonte indispon/);
    } finally {
      comtrade.maturity = prev;
    }
  });
});

// ── The declared sources are the bancos the server reads (v1.108.77) ──────────────────────────
// `sources` is what the gate above checks, and what the sidebar, the hero and the citation's
// "(fontes: …)" print. Coeficiente de exportação and Preço: porteira vs. FOB divide by BOTH IBGE
// surveys, PEVS + PAM (since v1.58.0 and v1.60.0), and declared PEVS alone; Valor agregado reads
// COMEX alone and declared COMTRADE too. Whether each list is what its server reads is
// tests/test_view_sources_match_reads.py; that this registry and the Python one agree is
// tests/test_view_registry_parity.py. These pin what the lists DO here.
describe('crossViewApplies — the declared sources (v1.108.77)', () => {
  // Sets the maturity stages for the test and restores the registry afterwards (an absent stage
  // is the LOADING state: no /api/source-meta row overlaid yet).
  const comEstagios = (estagios, fn) => {
    const antes = Object.keys(estagios).map((id) => [window.bancoById(id), window.bancoById(id).maturity]);
    try {
      for (const [id, m] of Object.entries(estagios)) window.bancoById(id).maturity = m;
      fn();
    } finally {
      for (const [b, m] of antes) { if (m === undefined) delete b.maturity; else b.maturity = m; }
    }
  };
  const PAM_E_PEVS = ['cross_export_coef', 'cross_price_spread'];

  it('every declared source is a banco of the registry, matched exactly', () => {
    // bancoById falls back to IBGE PEVS for an unknown id: a misspelt source would be checked,
    // and cited, as IBGE PEVS.
    const ids = new Set(window.BANCOS.map((b) => b.id));
    const fontes = window.VIEW_GROUPS.flatMap((g) => g.views)
      .flatMap((v) => (v.sources || []).map((id) => [v.id, id]));
    expect(fontes.length).toBeGreaterThanOrEqual(15);
    for (const [view, id] of fontes) expect(ids.has(id), `${view}: ${id}`).toBe(true);
  });

  it.each(PAM_E_PEVS)('%s reads IBGE PAM: with no data there, it is unavailable and names it', (id) => {
    comEstagios({ ibge_pevs: 'estavel', ibge_pam: 'planejado', mdic_comex: 'estavel' }, () => {
      expect(window.crossViewApplies(id)).toEqual({
        usable: false, state: 'na', reason: 'Fonte indisponível: IBGE PAM.',
      });
    });
  });

  it.each(PAM_E_PEVS)('%s stays usable with IBGE PAM in production, and while its stage loads', (id) => {
    comEstagios({ ibge_pevs: 'estavel', ibge_pam: 'estavel', mdic_comex: 'estavel' }, () => {
      expect(window.crossViewApplies(id).usable).toBe(true);
    });
    comEstagios({ ibge_pevs: 'estavel', ibge_pam: undefined, mdic_comex: 'estavel' }, () => {
      expect(window.crossViewApplies(id).usable).toBe(true);
    });
  });

  it('Valor agregado reads COMEX alone: COMTRADE with no data no longer switches it off', () => {
    comEstagios({ mdic_comex: 'estavel', un_comtrade: 'planejado' }, () => {
      expect(window.crossViewApplies('curated_value_added').usable).toBe(true);
      // Control: the two perspectives that DO read COMTRADE go off with it.
      expect(window.crossViewApplies('cross_market_share').state).toBe('na');
      expect(window.crossViewApplies('cross_mirror').state).toBe('na');
    });
  });

  it('…and when it is off, the reason names COMEX alone', () => {
    comEstagios({ mdic_comex: 'planejado', un_comtrade: 'planejado' }, () => {
      expect(window.crossViewApplies('curated_value_added').reason).toBe('Fonte indisponível: MDIC COMEX.');
    });
  });
});
