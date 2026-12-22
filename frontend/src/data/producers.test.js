// producers.test.js — the crosswalk catalog producer that feeds the multi-source
// commodity picker. The cross/* endpoints key on the agrupamento_id SLUG, so the
// picker must offer slugs (from /api/catalog), not PEVS product codes — this
// guards that mapping + the sync-over-async loading shape (cold → [], hot → list).

import { afterEach, describe, expect, it, vi } from 'vitest';

const tick = () => new Promise((r) => setTimeout(r, 0));

function jsonRes(body) {
  return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
}

// /api/catalog shape: { agrupamento_id -> {id, name, family, pevs[], comex[], comtrade[]} }.
// `family` is the PEVS unit family in pt-BR (the backend emits it raw; agrupamentoCatalog
// normalizes it to the English keys the views use, and null = no single family).
const CATALOG = {
  castanha_caju: { id: 'castanha_caju', name: 'Castanha de caju', family: 'massa', pevs: ['49101'], comex: ['0801'], comtrade: ['0801'] },
  acai: { id: 'acai', name: 'Açaí', family: 'volume', pevs: ['40102'], comex: ['0810'], comtrade: ['0810'] },
};

// Fresh resource+producers modules per load so the module-level resource cache
// (and window.agrupamentoCatalog) start clean; fetch is reassigned directly (matches
// the other data-layer suites — restoreMocks doesn't track a direct assignment).
async function loadProducers(fetchImpl) {
  globalThis.fetch = fetchImpl;
  vi.resetModules();
  await import('./producers.js');
  return window.agrupamentoCatalog;
}

// Reload producers and return the full window surface for the filter tests.
async function loadAll(fetchImpl) {
  globalThis.fetch = fetchImpl;
  vi.resetModules();
  // bancoDim is read by the trade producers for axis labels; stub it minimally so
  // the producers don't depend on the registry module in this unit suite.
  window.bancoDim = () => ({ label: 'X' });
  await import('./producers.js');
  return window;
}

const urlOf = (f, i = 0) => f.mock.calls[i][0];

describe('agrupamentoCatalog', () => {
  it('returns [] while cold and kicks off exactly one /api/catalog fetch', async () => {
    const f = vi.fn(() => jsonRes(CATALOG));
    const agrupamentoCatalog = await loadProducers(f);

    expect(agrupamentoCatalog()).toEqual([]); // cold cache → empty, no crash
    expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0][0]).toContain('/api/catalog');

    agrupamentoCatalog(); // a re-render before the fetch resolves must not re-fetch
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('maps to slug-keyed {code,name,family} options, family normalized, sorted pt-BR', async () => {
    const f = vi.fn(() => jsonRes(CATALOG));
    const agrupamentoCatalog = await loadProducers(f);

    agrupamentoCatalog(); // kick the fetch
    await tick();
    const opts = agrupamentoCatalog(); // cache hot now

    // code is the agrupamento_id SLUG the cross/* endpoints expect (not a PEVS code);
    // family is normalized pt-BR ('massa'/'volume') → the English keys the views gate on.
    // hasCustoms says whether a customs side exists: without it there is no numerator for the
    // export coefficient, and the view needs to know so it does not OPEN on a refusal.
    expect(opts).toEqual([
      { code: 'acai', name: 'Açaí', family: 'volume', hasCustoms: true, hasComtrade: true },
      { code: 'castanha_caju', name: 'Castanha de caju', family: 'mass', hasCustoms: true, hasComtrade: true },
    ]);
  });

  it('family is null when the commodity has no single PEVS family (gated pickers skip it)', async () => {
    // A COMEX/COMTRADE-only commodity (no PEVS side) arrives without a family — the
    // export-coef / price-spread pickers (families:['mass']) must drop it.
    const f = vi.fn(() => jsonRes({
      soja: { id: 'soja', name: 'Soja', family: null, pevs: [], comex: ['1201'], comtrade: ['1201'] },
    }));
    const agrupamentoCatalog = await loadProducers(f);
    agrupamentoCatalog();
    await tick();
    expect(agrupamentoCatalog()).toEqual([
      { code: 'soja', name: 'Soja', family: null, hasCustoms: true, hasComtrade: true },
    ]);
  });

  it('hasCustoms é false quando o agrupamento não tem NCM no cruzamento', async () => {
    // Café and cana-de-açúcar exist only in PAM and have no customs counterpart (abacaxi
    // did not either, until v1.100.0). Since v1.58.0 they reach the mass pickers, and without
    // this flag the view opened on the first in alphabetical order — a refusal as the home
    // screen.
    const f = vi.fn(() => jsonRes({
      cafe: { id: 'cafe', name: 'Café', family: 'massa', pevs: [], pam: ['40139'],
              comex: [], comtrade: [] },
    }));
    const agrupamentoCatalog = await loadProducers(f);
    agrupamentoCatalog();
    await tick();
    expect(agrupamentoCatalog()).toEqual([
      { code: 'cafe', name: 'Café', family: 'mass', hasCustoms: false, hasComtrade: false },
    ]);
  });

  it('hasComtrade é false quando o agrupamento tem NCM e nenhum código SH', async () => {
    // Açaí and cupuaçu, measured in production on 2026-12-21: they have a code in COMEX and none in
    // UN Comtrade. Mercado mundial e Espelho comercial precisam dos dois lados, e o servidor
    // returns the empty series when one is missing; the flag lets the screen say which is missing.
    const f = vi.fn(() => jsonRes({
      cupuacu: { id: 'cupuacu', name: 'Cupuaçu', family: 'massa', pevs: [], pam: [],
                 comex: ['08109090'], comtrade: [] },
    }));
    const agrupamentoCatalog = await loadProducers(f);
    agrupamentoCatalog();
    await tick();
    expect(agrupamentoCatalog()).toEqual([
      { code: 'cupuacu', name: 'Cupuaçu', family: 'mass', hasCustoms: true, hasComtrade: false },
    ]);
  });
});

// The audit bug: the trade/productivity producers accepted only bancoId and
// dropped the active filter summary, so a basket/year window changed no chart.
// These lock that the summary is serialized into query params AND folded into the
// resource cache key (so a changed filter refetches scoped data, not the first
// snapshot).
describe('trade producers thread the active filter summary', () => {
  const SUMMARY = { basket: ['0801', '0802'], startDate: '2018-01-01', endDate: '2022-12-01' };

  it.each([
    ['flowData', 'flow'],
    ['partnerData', 'partners'],
    ['monthlyData', 'monthly'],
  ])('%s serializes basket→codes + period→y0/y1 into /api/%s', async (fn, path) => {
    const f = vi.fn(() => jsonRes({}));
    const w = await loadAll(f);

    w[fn]('mdic_comex', SUMMARY);
    const url = urlOf(f);
    expect(url).toContain(`/api/${path}`);
    expect(url).toContain('codes=0801%2C0802');
    expect(url).toContain('y0=2018');
    expect(url).toContain('y1=2022');
  });

  it('partnerData sends the active currency × correction and keys the cache by it', async () => {
    // Until v1.77.0 it sent neither: the ranking stayed nominal US$ under a conventions
    // strip saying "IPCA", and switching the strip re-rendered the same answer.
    const f = vi.fn(() => jsonRes({}));
    const w = await loadAll(f);
    let conv = { currency: 'USD', correction: 'IPCA' };
    w.dataStore = { ...(w.dataStore || {}), conv: () => conv };
    w.CURRENCY_FX = { BRL: { symbol: 'R$' }, USD: { symbol: 'US$' } };

    const cold = w.partnerData('mdic_comex', {}, 'value');
    expect(urlOf(f)).toContain('currency=USD');
    expect(urlOf(f)).toContain('correction=IPCA');
    expect(cold.unit).toBe('US$'); // the loading shell already names the chosen currency

    w.partnerData('mdic_comex', {}, 'value'); // same convention → cache hit
    expect(f).toHaveBeenCalledTimes(1);
    conv = { currency: 'BRL', correction: 'Nominal' };
    w.partnerData('mdic_comex', {}, 'value'); // the strip changed → refetch
    expect(f).toHaveBeenCalledTimes(2);
    expect(urlOf(f, 1)).toContain('currency=BRL');
    expect(urlOf(f, 1)).toContain('correction=Nominal');
  });

  it('flowData sends the active currency × correction and keys the cache by it', async () => {
    // Same defect as partnerData, same fix: the Sankey was nominal US$ under any convention.
    const f = vi.fn(() => jsonRes({}));
    const w = await loadAll(f);
    let conv = { currency: 'EUR', correction: 'IPCA' };
    w.dataStore = { ...(w.dataStore || {}), conv: () => conv };
    w.CURRENCY_FX = { EUR: { symbol: '€' }, USD: { symbol: 'US$' } };

    const cold = w.flowData('mdic_comex', {});
    expect(urlOf(f)).toContain('currency=EUR');
    expect(urlOf(f)).toContain('correction=IPCA');
    expect(cold.unit).toBe('€');

    w.flowData('mdic_comex', {}); // same convention → cache hit
    expect(f).toHaveBeenCalledTimes(1);
    conv = { currency: 'USD', correction: 'Nominal' };
    w.flowData('mdic_comex', {}); // the strip changed → refetch
    expect(f).toHaveBeenCalledTimes(2);
    expect(urlOf(f, 1)).toContain('currency=USD');
  });

  it('monthlyData sends the active currency × correction and keys the cache by it', async () => {
    // The third view of the same defect: Sazonalidade was nominal US$ under any convention.
    const f = vi.fn(() => jsonRes({}));
    const w = await loadAll(f);
    let conv = { currency: 'BRL', correction: 'IGP-M' };
    w.dataStore = { ...(w.dataStore || {}), conv: () => conv };
    w.CURRENCY_FX = { BRL: { symbol: 'R$' } };

    const cold = w.monthlyData('mdic_comex', {});
    expect(urlOf(f)).toContain('currency=BRL');
    expect(urlOf(f)).toContain('correction=IGP-M');
    expect(cold.unit).toBe('R$');

    w.monthlyData('mdic_comex', {}); // same convention → cache hit
    expect(f).toHaveBeenCalledTimes(1);
    conv = { currency: 'BRL', correction: 'IPCA' };
    w.monthlyData('mdic_comex', {}); // the strip changed → refetch
    expect(f).toHaveBeenCalledTimes(2);
    expect(urlOf(f, 1)).toContain('correction=IPCA');
  });

  it('keys the resource by the filter signature so a changed window refetches', async () => {
    const f = vi.fn(() => jsonRes({}));
    const w = await loadAll(f);

    w.flowData('mdic_comex', SUMMARY); // first window
    w.flowData('mdic_comex', SUMMARY); // same → cache hit, no new fetch
    expect(f).toHaveBeenCalledTimes(1);

    w.flowData('mdic_comex', { ...SUMMARY, endDate: '2024-12-01' }); // changed window
    expect(f).toHaveBeenCalledTimes(2);
    expect(urlOf(f, 1)).toContain('y1=2024');
  });

  it('an unfiltered call sends no codes/y0/y1 (the prior default behaviour)', async () => {
    const f = vi.fn(() => jsonRes({}));
    const w = await loadAll(f);

    w.flowData('mdic_comex');
    const url = urlOf(f);
    expect(url).not.toContain('codes=');
    expect(url).not.toContain('y0=');
    expect(url).not.toContain('y1=');
  });
});

describe('exportCoefficient decorates byUf rows with tile coords (F1.2)', () => {
  // The export-coef byUf rows feed BrazilTileMap, which positions each tile by
  // col/row — coords the /api omits. Like snapshot.ufData + productivity byUF, the
  // producer MUST decorate them, or every tile lands at undefined·64 = NaN.
  it('joins col/row/region/name from UF_DATA onto the resolved byUf rows', async () => {
    const payload = {
      preview: false, unit: 'mil t',
      byUf: [{ uf: 'PA', production: 10, exportV: 4, coefPct: 40 }],
      national: { coefPct: 40, production: 10 }, timeseries: [{ y: 2020, v: 40 }],
    };
    const f = vi.fn(() => jsonRes(payload));
    const w = await loadAll(f);
    window.UF_DATA = [{ uf: 'PA', col: 7, row: 2, region: 'Norte', name: 'Pará' }];

    w.exportCoefficient('castanha_caju'); // cold → kicks fetch, shell []
    await tick();
    const data = w.exportCoefficient('castanha_caju'); // hot
    expect(data.byUf[0]).toMatchObject({ uf: 'PA', col: 7, row: 2, region: 'Norte', name: 'Pará' });
  });

  it('keeps the contract `byUf` key and survives the empty loading shell', async () => {
    const f = vi.fn(() => jsonRes(null)); // cold forever → shell
    const w = await loadAll(f);
    window.UF_DATA = [];
    const shell = w.exportCoefficient('castanha_caju');
    expect(Array.isArray(shell.byUf)).toBe(true); // not undefined → no NaN tiles
    expect(shell.byUf).toEqual([]);
  });
});

describe('productivityData honours the period window but not the basket', () => {
  it('serializes only y0/y1 (no codes) and flags the basket as not-applicable', async () => {
    const f = vi.fn(() => jsonRes(null)); // cold → loading shell
    const w = await loadAll(f);

    const shell = w.productivityData('ibge_pam', '2713', {
      basket: ['9999'],
      startDate: '2010-01-01',
      endDate: '2020-12-01',
    });
    const url = urlOf(f);
    expect(url).toContain('y0=2010');
    expect(url).toContain('y1=2020');
    expect(url).not.toContain('codes='); // the basket is N/A for this view's grain
    // The basket can't apply here — surfaced honestly, not silently dropped.
    expect(shell.notApplicable).toBeTruthy();
    expect(shell.notApplicable.basket).toContain('lavoura');
  });

  it('omits notApplicable when no basket is active', async () => {
    const f = vi.fn(() => jsonRes(null));
    const w = await loadAll(f);

    const shell = w.productivityData('ibge_pam', '2713', { startDate: '2010-01-01' });
    expect(shell.notApplicable).toBeUndefined();
  });

  it('the shell of a read on its way says so, and has no growth rate (v1.108.25)', async () => {
    const f = vi.fn(() => jsonRes(null));
    const w = await loadAll(f);

    const shell = w.productivityData('ibge_pam', '2713', { startDate: '2024-01-01', endDate: '2024-12-01' });
    // The view tells "carregando a série…" from "não foi possível carregar a série" by this.
    expect(shell.loading).toBe(true);
    expect(shell.loadError).toBeFalsy();
    // `yieldCagr: 0` stood here, and the strip read "CAGR +0,0%" beside "0 kg/ha · 0 vs. 0"
    // until the series arrived.
    expect(shell.national.yieldCagr).toBeNull();
    expect(shell.series).toEqual([]);
  });

  // v1.108.26: a click on a chip opened a read with no crop in its frame — the selector lost
  // every chip and the titles read " · produtividade nacional" and "Onde  rende mais" until the
  // series arrived. The crop list is the banco's (the seam reads it from the product list,
  // whatever the window), so the last list a read brought back stands for the next one.
  it('the frame of a later read keeps the banco’s crop list and names the crop it will bring', async () => {
    const PAYLOAD = {
      crop: { code: 'C1', name: 'Soja' },
      crops: [
        { code: 'C1', name: 'Soja', family: 'massa' },
        { code: 'C9', name: 'Abacaxi', family: 'contagem' },
      ],
      yieldUnit: 'kg/ha', prodUnit: 't', areaUnit: 'ha',
      series: [{ y: 2024, yieldKgHa: 3147, areaHa: 1, prodT: 1 }],
      national: { yieldCagr: null }, states: [], byUF: [],
    };
    // The first read answers; every later one stays on its way.
    let n = 0;
    const f = vi.fn(() => (n++ === 0 ? jsonRes(PAYLOAD) : new Promise(() => {})));
    const w = await loadAll(f);
    window.UF_DATA = [];

    // Before any read of the banco has come back there is no list to remember.
    const cold = w.productivityData('ibge_pam', null, {});
    expect(cold.crops).toEqual([]);
    expect(cold.crop).toEqual({ code: '', name: '' });
    await tick();
    expect(w.productivityData('ibge_pam', null, {}).crop.name).toBe('Soja'); // resolved

    // A click on Abacaxi: the read is on its way, and its frame keeps the chips and names it,
    // with the units of a COUNTED crop (it is not weighed).
    const clicked = w.productivityData('ibge_pam', 'C9', {});
    expect(clicked.loading).toBe(true);
    expect(clicked.crops.map((c) => c.code)).toEqual(['C1', 'C9']);
    expect(clicked.crop).toEqual({ code: 'C9', name: 'Abacaxi' });
    expect([clicked.yieldUnit, clicked.prodUnit]).toEqual(['frutos/ha', 'mil frutos']);

    // A new window with no crop asked: the seam brings the first of the list.
    const window2 = w.productivityData('ibge_pam', null, { startDate: '2010-01-01', states: ['PA'] });
    expect(window2.crop).toEqual({ code: 'C1', name: 'Soja' });
    expect([window2.yieldUnit, window2.prodUnit]).toEqual(['kg/ha', 't']);
    // And the UFs the read is scoped to, as the payload will echo them: the titles keep their
    // scope word ("no PA") instead of reading "nacional" until the series lands.
    expect(window2.states).toEqual(['PA']);

    // Another banco has a list of its own, and none has come back.
    expect(w.productivityData('outro_banco', null, {}).crops).toEqual([]);
  });
});

// The audit gap (deferred item 2): the origin-UF dimension was dropped on the
// trade flow/partner readers. The producers must serialize summary.states into
// the `states` param for the COMEX-origin readers, and — for grains that cannot
// honour it (COMTRADE's country origin; the UF-less seasonality mart) — surface an
// honest notApplicable note instead of silently sending or dropping the filter.
describe('trade producers thread the origin-UF (states) filter', () => {
  // Origin kind drives applicability: COMEX origin = uf (filterable), COMTRADE =
  // country (not). UF_DATA gives the 27-UF universe so a proper-subset selection
  // counts as a genuine narrowing (all-selected default does not).
  const stubRegistry = (w) => {
    w.bancoDim = (id, dim) => {
      const kind = id === 'mdic_comex' && dim === 'origin' ? 'uf' : 'country';
      return { label: 'X', kind };
    };
    w.UF_DATA = Array.from({ length: 27 }, (_, i) => ({ uf: `U${i}` }));
  };

  it.each([
    ['flowData', 'flow'],
    ['partnerData', 'partners'],
  ])('%s serializes states→states param for COMEX origin', async (fn, path) => {
    const f = vi.fn(() => jsonRes({}));
    const w = await loadAll(f);
    stubRegistry(w);

    const data = w[fn]('mdic_comex', { states: ['PA', 'SP'] });
    const url = urlOf(f);
    expect(url).toContain(`/api/${path}`);
    expect(url).toContain('states=PA%2CSP');
    expect(data.notApplicable).toBeUndefined(); // COMEX honours it → no note
  });

  it('keys the resource by the states selection so a changed UF filter refetches', async () => {
    const f = vi.fn(() => jsonRes({}));
    const w = await loadAll(f);
    stubRegistry(w);

    w.flowData('mdic_comex', { states: ['PA'] });
    w.flowData('mdic_comex', { states: ['PA'] }); // same → cache hit
    expect(f).toHaveBeenCalledTimes(1);
    w.flowData('mdic_comex', { states: ['PA', 'SP'] }); // changed → refetch
    expect(f).toHaveBeenCalledTimes(2);
    expect(urlOf(f, 1)).toContain('states=PA%2CSP');
  });

  it.each([
    ['flowData', 'flow'],
    ['partnerData', 'partners'],
  ])('%s drops states + surfaces notApplicable for COMTRADE (country origin)', async (fn, path) => {
    const f = vi.fn(() => jsonRes({}));
    const w = await loadAll(f);
    stubRegistry(w);

    const data = w[fn]('un_comtrade', { states: ['PA', 'SP'] });
    const url = urlOf(f);
    expect(url).toContain(`/api/${path}`);
    expect(url).not.toContain('states='); // never sent to a grain that can't honour it
    expect(data.notApplicable).toBeTruthy();
    expect(data.notApplicable.states).toContain('UF');
  });

  it('monthlyData now sends states (P6: the seasonality mart keeps state_acronym)', async () => {
    const f = vi.fn(() => jsonRes({}));
    const w = await loadAll(f);
    stubRegistry(w);

    // The seasonality mart now keeps state_acronym in its grain, so a UF selection
    // narrows the seasonal profile — the producer sends it (no more "não se aplica").
    const data = w.monthlyData('mdic_comex', { states: ['PA'] });
    const url = urlOf(f);
    expect(url).toContain('/api/monthly');
    expect(url).toContain('states=PA');
    expect(data.notApplicable).toBeUndefined();
  });

  it('the all-UFs-selected default is not a narrowing → no note', async () => {
    const f = vi.fn(() => jsonRes({}));
    const w = await loadAll(f);
    stubRegistry(w);

    // states = all 27 (the FilterMenu default): not a genuine narrowing.
    const allUfs = w.UF_DATA.map((u) => u.uf);
    const data = w.flowData('un_comtrade', { states: allUfs });
    expect(data.notApplicable).toBeUndefined();
  });
});

// ── BLOCKED producers: absence, not zero ────────────────────────────────
describe('produtores data-blocked devolvem AUSÊNCIA nas medidas', () => {
  it('chainBalance e harvestShipmentLag não fabricam zeros', async () => {
    // Neither has a source (inter-UF SEFAZ; monthly PEVS, which IBGE does not publish) and the
    // view carries a banner saying it is a demonstration. But returning 0 made the screen
    // assert "Produção = 0 mil t" and "Exportado = 0,0%" — zero is an ASSERTION, and here
    // there is not even a source to assert from. The LISTS stay empty: a nonexistent series is
    // an empty series, not a series of nulls.
    await loadProducers(vi.fn(() => jsonRes({})));
    const b = window.chainBalance('acai', 2024);
    for (const k of ['produced', 'exported', 'internal', 'domestic',
                     'expFrac', 'intFrac', 'domFrac', 'worldShare', 'worldTotal', 'exportUsd']) {
      expect(b[k], `chainBalance.${k} afirmou um número`).toBeNull();
    }
    expect(b.sankey.nodes).toEqual([]);
    expect(b.preview).toBe(true);

    const l = window.harvestShipmentLag();
    for (const k of ['peakHarvest', 'peakShip', 'lagMonths', 'corrAtLag']) {
      expect(l[k], `harvestShipmentLag.${k} afirmou um número`).toBeNull();
    }
    expect(l.months).toEqual([]);
    expect(l.preview).toBe(true);
  });
});

// The cubes' rows and the month their corrected values are at come from ONE response: the
// price-base producers reuse the cube's request helper, so they never cost a second fetch and
// can never describe a different read than the rows on screen (v1.105.0).
describe('the cubes and their price base read one response', () => {
  const OUTUBRO = { column: null, month: '2026-10', fxDate: null };

  it('geoYearly carries its base in the same state object, from one fetch', async () => {
    const f = vi.fn(() => jsonRes({ ufYearly: [{ year: 2024, uf: 'PA', value: 1 }], priceBase: OUTUBRO }));
    const w = await loadAll(f);
    w.bancoById = () => ({ provides: ['geo'] });
    expect(w.geoYearly('ibge_pevs', {}))                         // cold
      .toEqual({ rows: null, priceBase: null, loading: true, loadError: null });
    expect(f).toHaveBeenCalledTimes(1);
    expect(urlOf(f)).toContain('/api/geo-yearly');
    await tick();
    expect(w.geoYearly('ibge_pevs', {})).toEqual({
      rows: [{ year: 2024, uf: 'PA', value: 1 }], priceBase: OUTUBRO, loading: false, loadError: null,
    });
    expect(f).toHaveBeenCalledTimes(1);
    // The separate accessor is gone (v1.108.2), like municipioYearly's in v1.108.1.
    expect(w.geoYearlyPriceBase).toBeUndefined();
  });

  it('a payload without the base (an app ahead of the build) reads as unknown', async () => {
    const f = vi.fn(() => jsonRes({ ufYearly: [] }));
    const w = await loadAll(f);
    w.bancoById = () => ({ provides: ['geo'] });
    w.geoYearly('ibge_pevs', {});
    await tick();
    expect(w.geoYearly('ibge_pevs', {}).priceBase).toBeNull();
  });

  it('municipioYearly carries its base in the same state object, from one POST', async () => {
    const f = vi.fn(() => jsonRes({
      municipioYearly: [{ year: 2021, cityCode: '1500107', uf: 'PA', value: 9 }], priceBase: OUTUBRO,
    }));
    const w = await loadAll(f);
    w.bancoById = () => ({ provides: ['geo'] });
    expect(w.municipioYearly('ibge_pevs', {}, ['1500107'], [2019, 2021]))
      .toEqual({ rows: null, priceBase: null, loading: true, loadError: null });
    expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0][1].method).toBe('POST');
    await tick();
    const r = w.municipioYearly('ibge_pevs', {}, ['1500107'], [2019, 2021]);
    expect(r.priceBase).toEqual(OUTUBRO);
    expect(r.rows).toHaveLength(1);
    expect(r).toMatchObject({ loading: false, loadError: null });
    expect(f).toHaveBeenCalledTimes(1);
    // The separate accessor is gone (v1.108.1): rows, base and state are one response.
    expect(w.municipioYearlyPriceBase).toBeUndefined();
  });

  it('a banco without the geo grain asks nothing and has no base', async () => {
    const f = vi.fn(() => jsonRes({}));
    const w = await loadAll(f);
    w.bancoById = () => ({ provides: [] });
    expect(w.geoYearly('un_comtrade', {}))
      .toEqual({ rows: [], priceBase: null, loading: false, loadError: null });
    expect(w.municipioYearly('un_comtrade', {}, ['1500107']))
      .toEqual({ rows: [], priceBase: null, loading: false, loadError: null });
    expect(f).not.toHaveBeenCalled();
  });
});

// ── The município-level loaders: loading, failed and empty are three answers ──────────
// Until v1.108.1 window.geoMesh and window.municipioYearly returned null both in flight and
// after every retry failed, so a failed fetch read as "carregando municípios…" forever (the
// sub-UF selector) or as "Sem série" (Perfil do território). The shape is the one
// productsByUf established in v1.107.0; only a response with no error is a measurement.
describe('geoMeshState / municipioYearly tell loading, failed and empty apart', () => {
  const MESH = [{ cityCode: '1500107', cityName: 'Abaetetuba', uf: 'PA' }];
  // 503, not the 500 the products suite uses: the message must come from the response.
  const failing = () => vi.fn(() => Promise.resolve({ ok: false, status: 503 }));

  it('the mesh in flight is loading with no list yet, not an empty mesh', async () => {
    const f = vi.fn(() => jsonRes({ municipios: MESH }));
    const w = await loadAll(f);
    expect(w.geoMeshState()).toEqual({ municipios: null, loading: true, loadError: null });
    expect(urlOf(f)).toContain('/api/geo-mesh');
    await tick();
    expect(w.geoMeshState()).toEqual({ municipios: MESH, loading: false, loadError: null });
    expect(w.geoMesh()).toEqual(MESH); // the lookup accessor reads the same response
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('a measured empty mesh is the only "no município"', async () => {
    const w = await loadAll(vi.fn(() => jsonRes({ municipios: [] })));
    w.geoMeshState();
    await tick();
    expect(w.geoMeshState()).toEqual({ municipios: [], loading: false, loadError: null });
  });

  it('the mesh is loading while retrying and failed once the retries run out', async () => {
    const f = failing();
    const w = await loadAll(f);
    // A transient failure is not announced: errorOf answers only after MAX_ATTEMPTS.
    for (let i = 0; i < 3; i++) {
      expect(w.geoMeshState()).toEqual({ municipios: null, loading: true, loadError: null });
      await tick();
    }
    expect(w.geoMeshState()).toEqual({ municipios: null, loading: false, loadError: 'HTTP 503' });
    expect(w.geoMesh()).toBeNull(); // a label falls back to the code; never [] (that is "measured")
    expect(f).toHaveBeenCalledTimes(3);
  });

  it('the cube is loading while retrying and failed once the retries run out', async () => {
    const f = failing();
    const w = await loadAll(f);
    w.bancoById = () => ({ provides: ['geo'] });
    const read = () => w.municipioYearly('ibge_pam', {}, ['1500107']);
    for (let i = 0; i < 3; i++) {
      expect(read()).toEqual({ rows: null, priceBase: null, loading: true, loadError: null });
      await tick();
    }
    expect(read()).toEqual({ rows: null, priceBase: null, loading: false, loadError: 'HTTP 503' });
    expect(f).toHaveBeenCalledTimes(3);
  });

  // The basket's (UF × year) cube had the same defect one grain up (v1.108.2): a failed
  // read pended forever, and beside a UF subset VALOR TOTAL said "…" until a reload.
  it('the basket UF cube is loading while retrying and failed once the retries run out', async () => {
    const f = failing();
    const w = await loadAll(f);
    w.bancoById = () => ({ provides: ['geo'] });
    const read = () => w.geoYearly('ibge_pam', { basket: ['40124'] });
    for (let i = 0; i < 3; i++) {
      expect(read()).toEqual({ rows: null, priceBase: null, loading: true, loadError: null });
      await tick();
    }
    expect(read()).toEqual({ rows: null, priceBase: null, loading: false, loadError: 'HTTP 503' });
    expect(f).toHaveBeenCalledTimes(3);
  });

  it('a measured empty basket UF cube is rows [] with no error', async () => {
    const w = await loadAll(vi.fn(() => jsonRes({ ufYearly: [], priceBase: null })));
    w.bancoById = () => ({ provides: ['geo'] });
    w.geoYearly('ibge_pam', { basket: ['40124'] });
    await tick();
    expect(w.geoYearly('ibge_pam', { basket: ['40124'] }))
      .toEqual({ rows: [], priceBase: null, loading: false, loadError: null });
  });

  it('a measured empty cube is rows [] with no error', async () => {
    const w = await loadAll(vi.fn(() => jsonRes({ municipioYearly: [], priceBase: null })));
    w.bancoById = () => ({ provides: ['geo'] });
    w.municipioYearly('ibge_pam', {}, ['1500107']);
    await tick();
    expect(w.municipioYearly('ibge_pam', {}, ['1500107']))
      .toEqual({ rows: [], priceBase: null, loading: false, loadError: null });
  });

  it('no city set asks nothing and answers "nothing" (the caller knows why it is empty)', async () => {
    const f = vi.fn(() => jsonRes({ municipioYearly: [] }));
    const w = await loadAll(f);
    w.bancoById = () => ({ provides: ['geo'] });
    expect(w.municipioYearly('ibge_pam', {}, []))
      .toEqual({ rows: [], priceBase: null, loading: false, loadError: null });
    expect(f).not.toHaveBeenCalled();
  });
});

// ── Composição por produto: four states, only one is a measurement ──────────────────
// Until v1.107.0, loading, failed and "sem leitor" all came back as `{ products: [] }`
// — the same shape as "medi e não há nada" — and Perfil do território said "Sem produtos
// registrados" in all three.
describe('productsByUf / productsByMunicipio distinguem carregando, erro, indisponível e vazio', () => {
  const CONV = { currency: 'BRL', correction: 'Nominal' };
  const PA = { states: ['PA'] };

  it('com o pedido a caminho, está carregando — não vazio', async () => {
    const w = await loadAll(vi.fn(() => jsonRes({ products: [], available: true })));
    expect(w.productsByUf('ibge_pam', PA, CONV))
      .toEqual({ products: [], loading: true, unavailable: false, loadError: null });
  });

  it('respondido e vazio é a única resposta medida sem produtos', async () => {
    const w = await loadAll(vi.fn(() => jsonRes({ products: [], available: true })));
    w.productsByUf('ibge_pam', PA, CONV);
    await tick();
    expect(w.productsByUf('ibge_pam', PA, CONV)).toEqual({
      products: [], available: true, loading: false, unavailable: false, loadError: null,
    });
  });

  it('o servidor dizendo que não há leitor vira "indisponível", não vazio', async () => {
    const w = await loadAll(vi.fn(() => jsonRes({ products: [], available: false })));
    w.productsByUf('un_comtrade', PA, CONV);
    await tick();
    expect(w.productsByUf('un_comtrade', PA, CONV)).toMatchObject({
      products: [], loading: false, unavailable: true, loadError: null,
    });
  });

  it('os produtos chegam com os campos que o servidor mandou', async () => {
    // `...data` is spread: a new payload field reaches the screen without touching the producer.
    const linha = { code: '2670', name: 'Bovino', tabela: '3939', measure_kind: 'stock', value: null };
    const w = await loadAll(vi.fn(() => jsonRes({ products: [linha], available: true, extra: 1 })));
    w.productsByUf('ibge_ppm', PA, CONV);
    await tick();
    const r = w.productsByUf('ibge_ppm', PA, CONV);
    expect(r.products).toEqual([linha]);
    expect(r.extra).toBe(1);
    expect(r.loading).toBe(false);
  });

  it('enquanto tenta de novo está carregando; esgotadas as tentativas, é erro', async () => {
    const f = vi.fn(() => Promise.resolve({ ok: false, status: 500 }));
    const w = await loadAll(f);
    const pedir = () => w.productsByUf('ibge_pam', PA, CONV);
    // A transient failure is not announced: errorOf only answers after MAX_ATTEMPTS.
    for (let i = 0; i < 3; i++) {
      expect(pedir()).toMatchObject({ loading: true, loadError: null });
      await tick();
    }
    expect(pedir()).toEqual({ products: [], loading: false, unavailable: false, loadError: 'HTTP 500' });
    expect(f).toHaveBeenCalledTimes(3);
  });

  it('por município: mesmo formato, e um conjunto vazio de cidades não vai ao servidor', async () => {
    const f = vi.fn(() => jsonRes({ products: [{ code: '1', name: 'Leite', value: 2 }], available: true }));
    const w = await loadAll(f);
    expect(w.productsByMunicipio('ibge_ppm', {}, CONV, []))
      .toEqual({ products: [], loading: false, unavailable: false, loadError: null });
    expect(f).not.toHaveBeenCalled();

    expect(w.productsByMunicipio('ibge_ppm', {}, CONV, ['1500107']))
      .toMatchObject({ products: [], loading: true, loadError: null });
    await tick();
    expect(w.productsByMunicipio('ibge_ppm', {}, CONV, ['1500107'])).toMatchObject({
      products: [{ code: '1', name: 'Leite', value: 2 }], loading: false, unavailable: false,
    });
    expect(f.mock.calls[0][1].method).toBe('POST');
  });
});

// ── The per-product series of a subset of UFs (v1.108.3) ─────────────────────────────
// The snapshot's productTS is national; under a UF subset this read is the per-product answer.
// Four states, and only a response is a measurement: until it lands the series are UNKNOWN
// (null), never {} — applyFilters would otherwise draw "no product" in Pará while it loads.
describe('productTSByUf — the selected UFs’ per-product series, in four states', () => {
  const OUTUBRO = { column: null, month: '2026-10', fxDate: null };
  const LEITE = { 2682: [{ y: 2025, v: 1600, q: 600, family: 'volume' }] };
  const failing = () => vi.fn(() => Promise.resolve({ ok: false, status: 503 }));
  const geo = (w) => { w.bancoById = () => ({ provides: ['geo'] }); return w; };
  afterEach(() => { delete window.dataStore; });

  it('no UF selection asks nothing: the snapshot’s series is that answer', async () => {
    const f = vi.fn(() => jsonRes({}));
    const w = geo(await loadAll(f));
    expect(w.productTSByUf('ibge_ppm', {})).toBeNull();
    expect(w.productTSByUf('ibge_ppm', { states: null })).toBeNull();
    expect(w.productTSByUf('ibge_ppm', null)).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  it('in flight it is loading with no series yet; landed, the series and their month', async () => {
    const f = vi.fn(() => jsonRes({ productTS: LEITE, priceBase: OUTUBRO, available: true }));
    const w = geo(await loadAll(f));
    expect(w.productTSByUf('ibge_ppm', { states: ['PA'] })).toEqual({
      productTS: null, priceBase: null, loading: true, loadError: null, unavailable: false,
    });
    expect(urlOf(f)).toMatch(/\/api\/product-ts\?/);
    expect(urlOf(f)).toContain('banco=ibge_ppm');
    expect(urlOf(f)).toContain('states=PA');
    await tick();
    expect(w.productTSByUf('ibge_ppm', { states: ['PA'] })).toEqual({
      productTS: LEITE, priceBase: OUTUBRO, loading: false, loadError: null, unavailable: false,
    });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('a measured "nothing" is {} with no error — the only empty answer', async () => {
    const w = geo(await loadAll(vi.fn(() => jsonRes({ productTS: {}, priceBase: null, available: true }))));
    w.productTSByUf('ibge_ppm', { states: ['AP'] });
    await tick();
    expect(w.productTSByUf('ibge_ppm', { states: ['AP'] })).toEqual({
      productTS: {}, priceBase: null, loading: false, loadError: null, unavailable: false,
    });
  });

  it('loading while retrying, failed once the retries run out — never empty', async () => {
    const f = failing();
    const w = geo(await loadAll(f));
    const read = () => w.productTSByUf('ibge_ppm', { states: ['PA'] });
    for (let i = 0; i < 3; i++) {
      expect(read()).toEqual({ productTS: null, priceBase: null, loading: true, loadError: null, unavailable: false });
      await tick();
    }
    expect(read()).toEqual({ productTS: null, priceBase: null, loading: false, loadError: 'HTTP 503', unavailable: false });
    expect(f).toHaveBeenCalledTimes(3);
  });

  it('a banco with no UF grain asks nothing and is unavailable — never loading', async () => {
    const f = vi.fn(() => jsonRes({}));
    const w = await loadAll(f);
    w.bancoById = () => ({ provides: [] });
    expect(w.productTSByUf('un_comtrade', { states: ['PA'] })).toEqual({
      productTS: null, priceBase: null, loading: false, loadError: null, unavailable: true,
    });
    expect(f).not.toHaveBeenCalled();
  });

  it('the server saying it has no reader is unavailable, with no series to draw', async () => {
    const w = geo(await loadAll(vi.fn(() => jsonRes({ productTS: {}, priceBase: null, available: false }))));
    w.productTSByUf('ibge_ppm', { states: ['PA'] });
    await tick();
    expect(w.productTSByUf('ibge_ppm', { states: ['PA'] })).toMatchObject({
      productTS: null, loading: false, loadError: null, unavailable: true,
    });
  });

  it('an EMPTY UF selection asks nothing and answers "nothing" — the API reads [] as no filter', async () => {
    const f = vi.fn(() => jsonRes({ productTS: LEITE, available: true }));
    const w = geo(await loadAll(f));
    expect(w.productTSByUf('ibge_ppm', { states: [] })).toEqual({
      productTS: {}, priceBase: null, loading: false, loadError: null, unavailable: false,
    });
    expect(f).not.toHaveBeenCalled();
  });

  it('one set of UFs is one request, whatever order it was picked in', async () => {
    const f = vi.fn(() => jsonRes({ productTS: LEITE, available: true }));
    const w = geo(await loadAll(f));
    w.productTSByUf('ibge_ppm', { states: ['PA', 'AM'] });
    w.productTSByUf('ibge_ppm', { states: ['AM', 'PA'] });
    expect(f).toHaveBeenCalledTimes(1);
    expect(decodeURIComponent(urlOf(f))).toContain('states=AM,PA');
  });

  it('the convention and the axes are in the request AND the key', async () => {
    const f = vi.fn(() => jsonRes({ productTS: LEITE, available: true }));
    const w = geo(await loadAll(f));
    let flow = 'export';
    w.dataStore = { conv: () => ({ currency: 'USD', correction: 'CPI' }), flow: () => flow };
    w.productTSByUf('mdic_comex', { states: ['PA'] });
    expect(urlOf(f)).toContain('currency=USD');
    expect(urlOf(f)).toContain('correction=CPI');
    expect(urlOf(f)).toContain('flow=export');
    // Another flow is another answer, never the previous one from memory.
    flow = 'import';
    w.productTSByUf('mdic_comex', { states: ['PA'] });
    expect(f).toHaveBeenCalledTimes(2);
    expect(urlOf(f, 1)).toContain('flow=import');
  });

  it('the basket and the period are NOT in the key: applyFilters slices them client-side', async () => {
    const f = vi.fn(() => jsonRes({ productTS: LEITE, available: true }));
    const w = geo(await loadAll(f));
    w.productTSByUf('ibge_ppm', { states: ['PA'], basket: ['2682'], startDate: '2020-01-01' });
    w.productTSByUf('ibge_ppm', { states: ['PA'], basket: ['2685'], endDate: '2022-12-01' });
    expect(f).toHaveBeenCalledTimes(1);
    expect(urlOf(f)).not.toMatch(/codes=|y0=|y1=/);
  });
});

// ── An empty basket asks nothing (v1.108.31) ─────────────────────────────────────────────────
// The API reads an empty code list as no filter (routes._csv_param('') → [] → every product), so
// until v1.108.31 the menu's "Nenhum" (`pb=-`) answered with the whole banco wherever a reader took
// the basket: under COMEX, Fluxos summed R$ 3.794 bi and Parceiros put China at R$ 1.729 bi. The
// screens no longer draw it (MainScreen), and the readers refuse at their own level too: a
// selection with no product has no row anywhere, and that is known without a request.
describe('an empty basket asks nothing, and answers measured-empty (v1.108.31)', () => {
  const VAZIA = { basket: [] };
  const CONV = { currency: 'BRL', correction: 'Nominal' };

  it('the two cubes', async () => {
    const f = vi.fn(() => jsonRes({ ufYearly: [{ year: 2024, uf: 'PA', value: 1 }] }));
    const w = await loadAll(f);
    w.bancoById = () => ({ provides: ['geo'] });
    expect(w.geoYearly('ibge_pevs', VAZIA))
      .toEqual({ rows: [], priceBase: null, loading: false, loadError: null });
    expect(w.municipioYearly('ibge_pevs', VAZIA, ['1500107']))
      .toEqual({ rows: [], priceBase: null, loading: false, loadError: null });
    expect(f).not.toHaveBeenCalled();
  });

  it('the trade readers: Fluxos, Parceiros and Sazonalidade', async () => {
    const f = vi.fn(() => jsonRes({ nodes: [{ id: 'x' }], links: [{ v: 1 }], partners: [{ name: 'China' }] }));
    const w = await loadAll(f);
    expect(w.flowData('mdic_comex', VAZIA))
      .toMatchObject({ preview: false, nodes: [], links: [], loadError: null });
    expect(w.partnerData('mdic_comex', VAZIA, 'value'))
      .toMatchObject({ preview: false, partners: [], loadError: null });
    expect(w.monthlyData('mdic_comex', VAZIA))
      .toMatchObject({ preview: false, loadError: null, years: [], series: [] });
    expect(f).not.toHaveBeenCalled();
  });

  it('the per-product breakdowns of a UF and of municípios', async () => {
    const f = vi.fn(() => jsonRes({ products: [{ code: '40124' }], available: true }));
    const w = await loadAll(f);
    const nada = { products: [], loading: false, unavailable: false, loadError: null };
    expect(w.productsByUf('ibge_pam', { ...VAZIA, states: ['PA'] }, CONV)).toEqual(nada);
    expect(w.productsByMunicipio('ibge_pam', VAZIA, CONV, ['1500107'])).toEqual(nada);
    expect(f).not.toHaveBeenCalled();
  });

  it('no basket is every product, and still asks', async () => {
    const f = vi.fn(() => jsonRes({}));
    const w = await loadAll(f);
    w.flowData('mdic_comex', { basket: null });
    expect(f).toHaveBeenCalledTimes(1);
    expect(urlOf(f)).not.toContain('codes=');
  });
});

// ── The Cruzamento's window is the SERVED coverage (v1.108.42) ───────────────────────────────
// Until v1.108.42 crossCommonWindow intersected a literal `years` pair per metric in bancos.js,
// and the literals froze where they were typed: COMEX closed at 2024 with 2025 complete in Gold,
// so the landing pair (PEVS × COMEX) lost a whole year, and the BFF's own copy disagreed
// (COMTRADE 1989–2024 there, 2000–2025 here). The window now comes from /api/source-meta.
// FROZEN is exactly the pairs main's bancos.js carried (the 1989 lived only in the BFF's copy,
// which test_webapi_seam.py covers), kept on the stub so the tests fail on main's code for the
// right reason: it reads these literals instead of what the source serves.
describe('crossCommonWindow reads the served coverage (v1.108.42)', () => {
  const FROZEN = {
    ibge_pevs: [1986, 2025], mdic_comex: [1997, 2024], un_comtrade: [2000, 2025], sefaz_nf: [2010, 2024],
  };
  const SERVED = { ibge_pevs: [1986, 2025], mdic_comex: [1997, 2026], un_comtrade: [2000, 2025] };
  const METRICS = ['prod_value', 'exp_value', 'imp_value', 'world_exp', 'internal_value'];
  const ref = (banco, metric) => ({ banco, metric });

  // The dataStore surface crossCommonWindow reads: hasMeta, loadMeta and meta(id).coverage.
  // A pending banco has no meta yet (coverage null); a resolved one with no Gold row has a
  // coverage without years, as the real dataStore gives for SEFAZ.
  const store = (served, { pending = [] } = {}) => ({
    hasMeta: (id) => !pending.includes(id),
    loadMeta: vi.fn(() => new Promise(() => {})),
    meta: (id) => {
      if (pending.includes(id)) return { coverage: null };
      const c = served[id];
      return { coverage: c ? { yearStart: c[0], yearEnd: c[1] } : { yearStart: undefined, yearEnd: undefined } };
    },
  });
  const load = async (served = SERVED, opts) => {
    const w = await loadAll(vi.fn(() => new Promise(() => {})));
    // Every metric id the tests ask for, each with its banco's frozen pair — so main's code
    // reads the literals, and not its empty-registry fallback (the current year).
    w.bancoById = (id) => ({ id, short: id, metrics: METRICS.map((m) => ({ id: m, years: FROZEN[id] })) });
    // …and through metricById, where main's series shell read its coverage.
    w.metricById = (b, m) => ({ id: m, label: m, family: 'currency', years: FROZEN[b] });
    w.dataStore = store(served, opts);
    return w;
  };
  afterEach(() => { delete window.dataStore; delete window.bancoById; delete window.metricById; });

  it('the landing pair reaches 2025, the last year both sources serve', async () => {
    const w = await load();
    expect(w.crossCommonWindow([ref('ibge_pevs', 'prod_value'), ref('mdic_comex', 'exp_value')]))
      .toEqual({ y0: 1997, y1: 2025, union: [1986, 2026], pending: false });
  });

  it('control: COMTRADE × PEVS stays 2000–2025, where the SPA pair was already right', async () => {
    // Served and frozen agree here, so this passes on main too: the served read changes
    // nothing where the literal happened to be right. It compares the window only (main's
    // result has no `pending` flag).
    const w = await load();
    expect(w.crossCommonWindow([ref('un_comtrade', 'exp_value'), ref('ibge_pevs', 'prod_value')]))
      .toMatchObject({ y0: 2000, y1: 2025, union: [1986, 2025] });
  });

  it('one banco twice keeps its whole span, the partial current year included', async () => {
    // COMEX exp × imp: the window reaches 2026 (10 months in prod on 2026-11-29); the view
    // marks it partial, the window does not hide it.
    const w = await load();
    expect(w.crossCommonWindow([ref('mdic_comex', 'exp_value'), ref('mdic_comex', 'imp_value')]))
      .toEqual({ y0: 1997, y1: 2026, union: [1997, 2026], pending: false });
  });

  it('the window moves with the data, with no code change', async () => {
    const w = await load({ ...SERVED, ibge_pevs: [1986, 2026], mdic_comex: [1997, 2027] });
    expect(w.crossCommonWindow([ref('ibge_pevs', 'prod_value'), ref('mdic_comex', 'exp_value')]).y1)
      .toBe(2026);
  });

  it('a banco whose coverage has not arrived: pending, no window, and its read is kicked', async () => {
    const w = await load(SERVED, { pending: ['mdic_comex'] });
    const out = w.crossCommonWindow([ref('ibge_pevs', 'prod_value'), ref('mdic_comex', 'exp_value')]);
    expect(out).toEqual({ y0: null, y1: null, union: null, pending: true });
    expect(w.dataStore.loadMeta).toHaveBeenCalledWith('mdic_comex');
    expect(w.dataStore.loadMeta).not.toHaveBeenCalledWith('ibge_pevs');
  });

  it('a banco with no served span is left out; none at all is no window, and says so', async () => {
    const w = await load({ ibge_pevs: [1986, 2025] });
    expect(w.crossCommonWindow([ref('ibge_pevs', 'prod_value'), ref('sefaz_nf', 'internal_value')]))
      .toEqual({ y0: 1986, y1: 2025, union: [1986, 2025], pending: false });
    expect(w.crossCommonWindow([ref('sefaz_nf', 'internal_value')]))
      .toEqual({ y0: null, y1: null, union: null, pending: false });
  });

  it('disjoint spans fall back to the union, as before', async () => {
    const w = await load({ ibge_pevs: [1986, 1990], mdic_comex: [1997, 2026] });
    expect(w.crossCommonWindow([ref('ibge_pevs', 'prod_value'), ref('mdic_comex', 'exp_value')]))
      .toEqual({ y0: 1986, y1: 2026, union: [1986, 2026], pending: false });
  });

  it("the series shell carries the banco's served span until its read lands", async () => {
    const w = await load();
    expect(w.crossSeries('mdic_comex', 'exp_value', {}).coverage).toEqual([1997, 2026]);
    delete w.dataStore;
    expect(w.crossSeries('un_comtrade', 'world_exp', {}).coverage).toEqual([0, 0]);
  });
});

// ── A series on its way is not a series without data (v1.108.42) ─────────────────────────────
// The cache's get() is null in flight AND after the BFF answers null (a banco with no served
// span). The view took the in-flight shell for data: "Não há ano em que todas as séries tenham
// medida", and a ratio panel "em [unidade vazia]". The shell now says which it is.
describe('crossSeries tells a read on its way from an answer (v1.108.42)', () => {
  it('in flight: loading, no error, nothing to read off it', async () => {
    const w = await loadAll(vi.fn(() => new Promise(() => {})));
    expect(w.crossSeries('ibge_pevs', 'prod_value', {}))
      .toMatchObject({ loading: true, loadError: null, unit: '', points: [] });
  });

  it('answered null (a banco with no served span): neither loading nor failed — measured, nothing', async () => {
    const w = await loadAll(vi.fn(() => jsonRes(null)));
    w.crossSeries('sefaz_nf', 'internal_value', {});
    await tick();
    expect(w.crossSeries('sefaz_nf', 'internal_value', {}))
      .toMatchObject({ loading: false, loadError: null, points: [] });
  });

  it('answered with the series: not loading', async () => {
    const serie = { banco: 'ibge_pevs', metric: 'prod_value', unit: 'R$ bi', points: [{ y: 2024, v: 4.1 }] };
    const w = await loadAll(vi.fn(() => jsonRes(serie)));
    w.crossSeries('ibge_pevs', 'prod_value', {});
    await tick();
    expect(w.crossSeries('ibge_pevs', 'prod_value', {})).toMatchObject({ ...serie, loading: false });
  });

  it('a failure being retried still reads as loading; out of retries it is an error', async () => {
    const w = await loadAll(vi.fn(() => Promise.reject(new Error('HTTP 500'))));
    w.crossSeries('mdic_comex', 'exp_value', {});
    await tick();
    expect(w.crossSeries('mdic_comex', 'exp_value', {})).toMatchObject({ loading: true, loadError: null });
    for (let i = 0; i < 3; i++) {
      w.crossSeries('mdic_comex', 'exp_value', {});
      await tick();
    }
    expect(w.crossSeries('mdic_comex', 'exp_value', {})).toMatchObject({ loading: false, loadError: 'HTTP 500' });
  });
});
