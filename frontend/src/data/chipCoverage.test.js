// chipCoverage.test.js — the filter-chip coverage resolution (FINDING #2).
// On first load / banco switch, before the active banco's snapshot lands,
// applyFilters returns the PEVS synthetic globals (12 products, 1986–2024). The
// chips must instead show the ACTIVE banco's real product count + data range.

import { describe, expect, it } from 'vitest';

import {
  CHIP_SOURCES,
  COMPUTED_CHIPS,
  chipsToCompute,
  patchSummary,
  resolveChipBasket,
  resolveChipCoverage,
} from './chipCoverage.js';

// applyFilters fallback shape when the snapshot is cold (PEVS synthetic globals).
const PEVS_FALLBACK = { productsTotal: 12, yearStart: 1986, yearEnd: 2024 };

describe('resolveChipCoverage', () => {
  it('uses the LIVE source-meta coverage when the snapshot is not loaded yet', () => {
    // COMEX: real catalog = 5 products, range 1997–2026. The chip must NOT show the
    // PEVS default the cold applyFilters returned.
    const out = resolveChipCoverage({
      snapLoaded: false,
      applied: PEVS_FALLBACK,
      meta: { coverage: { productsTotal: 5, yearStart: 1997, yearEnd: 2026 } },
      hasDateSel: false,
    });
    expect(out).toEqual({ total: 5, yearStart: 1997, yearEnd: 2026 });
  });

  it('falls back to the banco registry prov when source-meta has not resolved', () => {
    const out = resolveChipCoverage({
      snapLoaded: false,
      applied: PEVS_FALLBACK,
      meta: { coverage: null, prov: { productsTotal: 5, yearStart: 1997, yearEnd: 2024 } },
      hasDateSel: false,
    });
    expect(out).toEqual({ total: 5, yearStart: 1997, yearEnd: 2024 });
  });

  it('prefers source-meta coverage over the registry prov when both exist', () => {
    const out = resolveChipCoverage({
      snapLoaded: false,
      applied: PEVS_FALLBACK,
      meta: {
        coverage: { productsTotal: 5, yearStart: 1997, yearEnd: 2026 }, // live Gold
        prov: { productsTotal: 5, yearStart: 1997, yearEnd: 2024 }, // frozen registry
      },
      hasDateSel: false,
    });
    expect(out.yearEnd).toBe(2026); // the live value, not the registry 2024
  });

  it('trusts applyFilters once the snapshot IS loaded (real banco values)', () => {
    // Snapshot present → applyFilters already reflects the banco; meta is ignored.
    const out = resolveChipCoverage({
      snapLoaded: true,
      applied: { productsTotal: 3, yearStart: 1986, yearEnd: 2024 }, // real PEVS
      meta: { coverage: { productsTotal: 999, yearStart: 1, yearEnd: 2 } },
      hasDateSel: false,
    });
    expect(out).toEqual({ total: 3, yearStart: 1986, yearEnd: 2024 });
  });

  it('keeps an explicit date selection (deep link) instead of the banco span', () => {
    // hasDateSel → applyFilters already carries the user window; do not override it.
    const out = resolveChipCoverage({
      snapLoaded: false,
      applied: { productsTotal: 12, yearStart: 2000, yearEnd: 2010 }, // user window
      meta: { coverage: { productsTotal: 5, yearStart: 1997, yearEnd: 2026 } },
      hasDateSel: true,
    });
    expect(out.yearStart).toBe(2000); // selection preserved
    expect(out.yearEnd).toBe(2010);
    expect(out.total).toBe(5); // product total still corrected to the banco's
  });

  it('degrades to the applied values when no banco metadata is available', () => {
    const out = resolveChipCoverage({
      snapLoaded: false,
      applied: PEVS_FALLBACK,
      meta: null,
      hasDateSel: false,
    });
    expect(out).toEqual({ total: 12, yearStart: 1986, yearEnd: 2024 });
  });

  // v1.108.5: under a PEVS origin the chip counts over the ORIGIN's products. It read
  // "Todos (10)" under "Extração vegetal", whose picker offers 7.
  it('counts over the origin’s products once the snapshot is loaded', () => {
    const out = resolveChipCoverage({
      snapLoaded: true,
      applied: { productsTotal: 10, productUniverse: EXTRACAO, yearStart: 1986, yearEnd: 2025 },
      meta: null,
      hasDateSel: false,
    });
    expect(out.total).toBe(7);
  });
});

// The PEVS halves (codes from prod): 7 produtos in extração (289), 3 in silvicultura (291).
const EXTRACAO = ['3403', '3404', '3405', '3433', '3434', '3435', '3450']
  .map((code) => ({ code, tabela: '289' }));
const SILVICULTURA = ['3455', '3456', '3457'].map((code) => ({ code, tabela: '291' }));
const PEVS = [...EXTRACAO, ...SILVICULTURA];

describe('resolveChipBasket — the basket the products chip counts', () => {
  const sob = (productUniverse) => ({ products: PEVS, productUniverse });

  it('no basket stays null ("Todos"), loaded or not', () => {
    expect(resolveChipBasket({ snapLoaded: true, basket: null, applied: sob(EXTRACAO) })).toBeNull();
    expect(resolveChipBasket({ snapLoaded: false, basket: undefined, applied: null })).toBeNull();
  });

  it('before the snapshot loads, the basket is left as it came', () => {
    // applied.products is the empty fallback then: clamping to it would erase the basket.
    const basket = ['3403', '9999'];
    expect(resolveChipBasket({ snapLoaded: false, basket, applied: { products: [] } })).toBe(basket);
  });

  it('a code the banco no longer has is dropped, and a basket of only such codes is EMPTY ("Nenhum")', () => {
    expect(resolveChipBasket({ snapLoaded: true, basket: ['3403', '9999'], applied: sob(PEVS) }))
      .toEqual(['3403']);
    // v1.108.31: the screen draws nothing for it (applyFilters' emptySelection 'not-in-banco'),
    // so "Todos" — what null writes — was the wrong claim. Until then this returned null.
    expect(resolveChipBasket({ snapLoaded: true, basket: ['9999'], applied: sob(PEVS) })).toEqual([]);
  });

  it('the menu’s "Nenhum" (an empty basket, `pb=-`) stays EMPTY before and after the snapshot', () => {
    // Until v1.108.31 the chip read "Nenhum" until the snapshot landed and "Todos (N)" after.
    expect(resolveChipBasket({ snapLoaded: false, basket: [], applied: { products: [] } })).toEqual([]);
    expect(resolveChipBasket({ snapLoaded: true, basket: [], applied: sob(PEVS) })).toEqual([]);
    expect(resolveChipBasket({ snapLoaded: true, basket: [], applied: sob(EXTRACAO) })).toEqual([]);
  });

  it('under an origin, keeps only the origin’s produtos', () => {
    expect(resolveChipBasket({ snapLoaded: true, basket: ['3403', '3456'], applied: sob(EXTRACAO) }))
      .toEqual(['3403']);
  });

  it('a basket with none of the origin’s produtos is EMPTY ("Nenhum"), never "Todos"', () => {
    // The screen draws nothing for it (applyFilters' selectedProducts is empty).
    expect(resolveChipBasket({ snapLoaded: true, basket: ['3455', '3456'], applied: sob(EXTRACAO) }))
      .toEqual([]);
  });

  it('without an origin the universe is the banco’s, and nothing else changes', () => {
    expect(resolveChipBasket({ snapLoaded: true, basket: ['3403', '3456'], applied: sob(PEVS) }))
      .toEqual(['3403', '3456']);
    // An applyFilters result without the field (older shape) clamps to the banco alone.
    expect(resolveChipBasket({ snapLoaded: true, basket: ['3403', '3456'], applied: { products: PEVS } }))
      .toEqual(['3403', '3456']);
  });
});

// v1.108.58 — a filter changed outside the menu (Geografia's map and trail, a UF click, "Ver
// raio-x") goes through window.patchFilter. Until then the patch was merged alone, and every
// chip text the menu had published survived the change: after an "Aplicar", a click into the
// Nordeste kept "Geografia: Brasil · 27 UFs" on the chip, the ABNT reference and the CSV window,
// over a file of the nine UFs (read on main a71f7f3b, kit_regiao r03).
describe('patchSummary + chipsToCompute — the chip texts follow a filter patched outside the menu', () => {
  const NE = ['AL', 'BA', 'CE', 'MA', 'PB', 'PE', 'PI', 'RN', 'SE'];
  // What "Aplicar filtros" leaves in the summary: the raw keys AND every chip text.
  const MENU = Object.freeze({
    basket: ['a', 'b'], flags: null, nations: ['BR'], regions: null, states: null,
    mesos: null, micros: null, inters: null, imediatas: null, munis: null,
    startDate: '1997-01', endDate: '2026-12', tabela: 'extracao', niveis: ['1'],
    products: '2 de 5', period: '1997–2026', geo: 'Brasil · 27 UFs', geoApplies: true,
    geoLonga: null, quality: 'Todas (14)', nivel: 'Bruto',
    fluxo: null, regime: null, mercado: null, reporter: null, parceiro: null,
  });
  // geoDrill.enterRegion's shape: the region, its UFs, and everything below cleared.
  const ENTRA_NE = Object.freeze({
    regions: ['NE'], states: NE, mesos: null, micros: null, inters: null, imediatas: null, munis: null,
  });

  it('a click into a região drops the geography texts and keeps the rest of the menu', () => {
    const s = patchSummary(MENU, ENTRA_NE);
    expect(s.regions).toEqual(['NE']);
    expect(s.states).toEqual(NE);
    for (const k of ['geo', 'geoApplies', 'geoLonga']) expect(s).not.toHaveProperty(k);
    expect(s).toMatchObject({ products: '2 de 5', period: '1997–2026', quality: 'Todas (14)', nivel: 'Bruto' });
    expect(chipsToCompute(s)).toEqual(['geo', 'geoApplies', 'geoLonga']);
  });

  it('a UF click, a município click and a trail step are geography patches too', () => {
    // geoSelect.ufClickHandler and the trail's "Brasil" crumb.
    expect(chipsToCompute(patchSummary(MENU, { states: ['PE'], mesos: null, munis: null })))
      .toEqual(['geo', 'geoApplies', 'geoLonga']);
    const brasil = { regions: null, states: null, nations: null, mesos: null, micros: null, inters: null, imediatas: null, munis: null };
    expect(chipsToCompute(patchSummary(MENU, brasil))).toEqual(['geo', 'geoApplies', 'geoLonga']);
    // ViewGeography's click on a município of the map patches the munis key alone (Breves, PA).
    expect(chipsToCompute(patchSummary(MENU, { munis: ['1501808'] })))
      .toEqual(['geo', 'geoApplies', 'geoLonga']);
  });

  it('"Ver raio-x" drops the produtos and nível texts and keeps the geography', () => {
    const s = patchSummary(MENU, { basket: null, tabela: null, niveis: null });
    expect(s.basket).toBeNull();
    for (const k of ['products', 'nivel']) expect(s).not.toHaveProperty(k);
    expect(s).toMatchObject({ geo: 'Brasil · 27 UFs', geoApplies: true, period: '1997–2026', quality: 'Todas (14)' });
    expect(chipsToCompute(s)).toEqual(['products', 'nivel']);
  });

  it('every trade axis drops its own text, and only its own', () => {
    const pares = { flow: 'fluxo', customs: 'regime', market: 'mercado', reporters: 'reporter', partners: 'parceiro', flags: 'quality', startDate: 'period', endDate: 'period' };
    for (const [chave, texto] of Object.entries(pares)) {
      const s = patchSummary(MENU, { [chave]: 'x' });
      expect(s, chave).not.toHaveProperty(texto);
      const resto = Object.keys(CHIP_SOURCES).filter((k) => k !== texto);
      for (const k of resto) expect(s, `${chave} → ${k}`).toHaveProperty(k);
    }
  });

  it('the PEVS half has no text of its own: a patch of `tabela` drops none', () => {
    // The Origem chip reads the raw key (scopeChips.axisScopeChips), so no text can go stale.
    expect(Object.values(CHIP_SOURCES).flat()).not.toContain('tabela');
    const s = patchSummary(MENU, { tabela: 'silvicultura' });
    expect(s.tabela).toBe('silvicultura');
    for (const k of Object.keys(CHIP_SOURCES)) expect(s, k).toHaveProperty(k);
  });

  it('an empty or missing patch drops nothing, and neither argument is changed', () => {
    expect(patchSummary(MENU, {})).toEqual(MENU);
    expect(patchSummary(MENU, null)).toEqual(MENU);
    expect(patchSummary(null, ENTRA_NE)).toEqual(ENTRA_NE);
    const patch = { ...ENTRA_NE };
    const antes = JSON.stringify(MENU);
    patchSummary(MENU, patch); // MENU is frozen: a write would throw
    expect(JSON.stringify(MENU)).toBe(antes);
    expect(patch).toEqual(ENTRA_NE);
  });

  it('chipsToCompute: every text on a restored link, none after "Aplicar", and null is a value', () => {
    expect(chipsToCompute({ states: NE, regions: ['NE'] })).toEqual([...COMPUTED_CHIPS]);
    expect(chipsToCompute(null)).toEqual([...COMPUTED_CHIPS]);
    expect(chipsToCompute(MENU)).toEqual([]);
    // A banco without the nível axis: the menu publishes nivel: null, and it stays the menu's.
    expect(chipsToCompute({ ...MENU, nivel: null, geoLonga: null })).toEqual([]);
  });

  it('every text withChips computes can be dropped by a patch', () => {
    for (const k of COMPUTED_CHIPS) expect(CHIP_SOURCES[k], k).toBeTruthy();
  });
});
