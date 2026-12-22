// seriesUtils.test.js — locks the year-aware correlation (M2). The cross-source
// ratio + correlation used to pair series BY ARRAY INDEX, which silently misaligns
// the moment one series has an internal year gap. pearsonByYear aligns by point.y.
//
// seriesUtils.js registers its helpers on `window` (window-global style); importing
// it for side-effects under jsdom populates window.pearson / window.pearsonByYear.

import { describe, expect, it } from 'vitest';

import './seriesUtils.js';

describe('pearsonByYear — aligns two series BY YEAR, not by array index (M2)', () => {
  it('perfectly co-moving, gap-free series → +1', () => {
    // VARYING growth (a constant-growth/geometric series has zero growth variance,
    // for which Pearson is undefined → 0 by convention). Identical varying growth → +1.
    const a = [{ y: 2000, v: 10 }, { y: 2001, v: 20 }, { y: 2002, v: 15 }, { y: 2003, v: 30 }];
    const b = [{ y: 2000, v: 100 }, { y: 2001, v: 200 }, { y: 2002, v: 150 }, { y: 2003, v: 300 }];
    expect(window.pearsonByYear(a, b)).toBeCloseTo(1, 6);
  });

  // The INDEX pairing that `pearsonByYear` replaced. It lived in production as
  // `window.seriesGrowth`, read only by tests; it became a local scaffold in v1.51.0. The contrast
  // with it IS the point of these two tests — without a reference, "aligns by year" cannot be
  // told from "aligns by index" on series that happen to coincide.
  const crescimentoPorIndice = (pts, key = 'v') =>
    (pts || []).slice(1).map((d, i) => (pts[i][key] ? (d[key] - pts[i][key]) / pts[i][key] : 0));

  it('equals the legacy index correlation when years are identical & gap-free', () => {
    const a = [{ y: 2010, v: 5 }, { y: 2011, v: 6 }, { y: 2012, v: 4 }, { y: 2013, v: 9 }];
    const b = [{ y: 2010, v: 50 }, { y: 2011, v: 40 }, { y: 2012, v: 55 }, { y: 2013, v: 30 }];
    const legacy = window.pearson(crescimentoPorIndice(a), crescimentoPorIndice(b));
    expect(window.pearsonByYear(a, b)).toBeCloseTo(legacy, 6);
  });

  it('an internal year gap no longer misaligns the pairing', () => {
    // A is missing 2003 and carries a far-future 2010; B is dense through 2003.
    // The common, calendar-adjacent years are 2000-2002, where the two series move
    // identically → +1. The OLD index path would have paired A[3]=2010 against
    // B[3]=2003 and produced a spurious value.
    const a = [{ y: 2000, v: 10 }, { y: 2001, v: 20 }, { y: 2002, v: 30 }, { y: 2010, v: 5 }];
    const b = [{ y: 2000, v: 10 }, { y: 2001, v: 20 }, { y: 2002, v: 30 }, { y: 2003, v: 99 }];
    expect(window.pearsonByYear(a, b)).toBeCloseTo(1, 6);
    const legacy = window.pearson(crescimentoPorIndice(a), crescimentoPorIndice(b));
    expect(Math.abs(legacy - 1)).toBeGreaterThan(0.01); // the buggy index path diverges
  });

  it('skips growth across a gap and never crashes on sparse overlap', () => {
    const a = [{ y: 2000, v: 100 }, { y: 2001, v: 110 }, { y: 2003, v: 121 }];
    const b = [{ y: 2000, v: 100 }, { y: 2001, v: 90 }, { y: 2002, v: 80 }, { y: 2003, v: 70 }];
    const r = window.pearsonByYear(a, b);
    // The 2001→2003 gap discards that pair, leaving ONE (2000→2001): below the minimum
    // of two, so the honest answer is absence. It used to come out 0 — perfect
    // decorrelation asserted over a single point.
    expect(r).toBeNull();
    // And with enough pairs it exists again, within the interval.
    const c = [{ y: 2000, v: 100 }, { y: 2001, v: 110 }, { y: 2002, v: 121 }];
    const d = [{ y: 2000, v: 100 }, { y: 2001, v: 90 }, { y: 2002, v: 80 }];
    const r2 = window.pearsonByYear(c, d);
    expect(Number.isFinite(r2)).toBe(true);
    expect(r2).toBeGreaterThanOrEqual(-1);
    expect(r2).toBeLessThanOrEqual(1);
  });

  it('correlates on a custom key (q for a value-less herd, not v)', () => {
    // ViewProductCompare passes key="q" for an all-herd basket: v=0 for a stock, so the
    // default key="v" would read zero growth (variance 0 → 0). On "q" (cabeças) the same
    // co-moving growth gives +1 — the measure-aware correlation the audit fix added.
    const a = [{ y: 2000, q: 10, v: 0 }, { y: 2001, q: 20, v: 0 }, { y: 2002, q: 15, v: 0 }, { y: 2003, q: 30, v: 0 }];
    const b = [{ y: 2000, q: 100, v: 0 }, { y: 2001, q: 200, v: 0 }, { y: 2002, q: 150, v: 0 }, { y: 2003, q: 300, v: 0 }];
    expect(window.pearsonByYear(a, b, 'q')).toBeCloseTo(1, 6);
    // All-zero value ⇒ deltaPct refuses every pair (non-positive base) ⇒ no pair
    // is left ⇒ n<2. It is not "zero variance", it is a lack of base — and the answer is null.
    expect(window.pearsonByYear(a, b, 'v')).toBeNull();
  });
});

describe('cagrPct + spanYears — annualize over the calendar-YEAR span, not array length (NUM-1)', () => {
  it('spanYears returns the calendar span, immune to internal year gaps', () => {
    // A 4-element window covering 2000..2005 spans 5 years, NOT 3 (length-1). This is
    // exactly the case that made the old `win.length - 1` overstate the CAGR.
    expect(window.spanYears([{ y: 2000 }, { y: 2001 }, { y: 2004 }, { y: 2005 }])).toBe(5);
    expect(window.spanYears([{ y: 1995 }, { y: 2024 }])).toBe(29);
  });

  // A single or empty series has NO span (v1.108.25). The 1-year fallback that stood here kept
  // the exponent finite and made the rate up: a one-year window read "CAGR +0,0%". cagrPct and
  // accumPct refuse a span of zero instead.
  it('spanYears is 0 for a single/empty series, and the rates refuse it', () => {
    expect(window.spanYears([{ y: 2010 }])).toBe(0);
    expect(window.spanYears([])).toBe(0);
    expect(window.spanYears(undefined)).toBe(0);
    const um = [{ y: 2024, v: 260 }];
    expect(window.cagrPct(um[0].v, um[0].v, window.spanYears(um))).toBeNull();
    expect(window.accumPct(um[0].v, um[0].v, window.spanYears(um))).toBeNull();
  });

  it('CAGR over a gapped window uses the 5-year span (≈14.87%), not the 3-period count', () => {
    const win = [{ y: 2000, v: 100 }, { y: 2001, v: 110 }, { y: 2004, v: 180 }, { y: 2005, v: 200 }];
    const v0 = win[0].v, vT = win[win.length - 1].v;
    const correct = window.cagrPct(v0, vT, window.spanYears(win));   // (200/100)^(1/5)-1
    const buggy = window.cagrPct(v0, vT, win.length - 1);           // (200/100)^(1/3)-1
    expect(correct).toBeCloseTo((Math.pow(2, 1 / 5) - 1) * 100, 6);
    expect(buggy).toBeGreaterThan(correct + 5); // the old index path materially overstates
  });

  it('returns the analytic CAGR for a clean N-year span and NULL for a base that cannot answer', () => {
    // 100 → 200 over 10 years = 2^(1/10)-1 ≈ 7.18% a.a.
    expect(window.cagrPct(100, 200, 10)).toBeCloseTo((Math.pow(2, 0.1) - 1) * 100, 6);
    // v0 <= 0 or missing endpoint → undefined → null ('—'), NEVER 0 ("cresceu 0% a.a.").
    expect(window.cagrPct(0, 200, 10)).toBeNull();
    expect(window.cagrPct(null, 200, 10)).toBeNull();
    expect(window.cagrPct(100, null, 10)).toBeNull();
    // A span of zero (or none) is no span: null, where it fell back to 1 year and gave +100%
    // for two values in the same year (v1.108.25).
    expect(window.cagrPct(100, 200, 0)).toBeNull();
    expect(window.cagrPct(100, 200, -1)).toBeNull();
    expect(window.cagrPct(100, 200, undefined)).toBeNull();
  });
});

describe('stackYearMax — per-year stacked max across RAGGED layers, by year not index (NUM-2)', () => {
  it('aggregates by .y so a shorter layer never throws or drops tail years', () => {
    const layers = [
      { data: [{ y: 2000, q: 10 }, { y: 2001, q: 20 }, { y: 2002, q: 30 }] }, // full span
      { data: [{ y: 2002, q: 5 }] },                                          // introduced late
    ];
    // 2002 total = 30 + 5 = 35 is the max; the old index path read layers[1].data[1]
    // (undefined) and threw a TypeError that blanked the whole ValueVolume view.
    expect(() => window.stackYearMax(layers, 'q')).not.toThrow();
    expect(window.stackYearMax(layers, 'q')).toBe(35);
  });

  it('ignores non-finite values and returns 0 for empty input', () => {
    expect(window.stackYearMax([{ data: [{ y: 2000, v: NaN }, { y: 2001, v: 7 }] }])).toBe(7);
    expect(window.stackYearMax([])).toBe(0);
    expect(window.stackYearMax(undefined)).toBe(0);
  });
});

describe('linearFit — OLS trend line (the "linha de tendência" overlay)', () => {
  it('recovers the slope/intercept of a perfectly linear series', () => {
    // v = 2·y - 4000 over 2000..2003
    const pts = [{ y: 2000, v: 0 }, { y: 2001, v: 2 }, { y: 2002, v: 4 }, { y: 2003, v: 6 }];
    const fit = window.linearFit(pts);
    expect(fit.slope).toBeCloseTo(2, 6);
    expect(fit.predict(2004)).toBeCloseTo(8, 6);
    // line endpoints span the x-range and lie on the fit
    expect(fit.line[0]).toMatchObject({ y: 2000 });
    expect(fit.line[1].y).toBe(2003);
    expect(fit.line[1].v).toBeCloseTo(6, 6);
  });

  it('fits a least-squares slope through noisy points', () => {
    const pts = [{ y: 1, v: 1 }, { y: 2, v: 3 }, { y: 3, v: 2 }, { y: 4, v: 5 }, { y: 5, v: 4 }];
    const fit = window.linearFit(pts);
    expect(fit.slope).toBeCloseTo(0.8, 6); // classic textbook OLS result
  });

  it('returns null on fewer than 2 finite points or zero x-variance', () => {
    expect(window.linearFit([])).toBeNull();
    expect(window.linearFit([{ y: 2000, v: 5 }])).toBeNull();
    expect(window.linearFit([{ y: 2000, v: 1 }, { y: 2000, v: 9 }])).toBeNull(); // all x equal
    expect(window.linearFit([{ y: 2000, v: NaN }, { y: 2001, v: 3 }])).toBeNull();
  });

  it('honours a custom value key', () => {
    const pts = [{ y: 2000, q: 10 }, { y: 2001, q: 20 }];
    const fit = window.linearFit(pts, 'q');
    expect(fit.slope).toBeCloseTo(10, 6);
    expect(fit.line[0].q).toBeDefined();
  });
});

// ── materialityFloor — the materiality floor ─────────────────────────────
//
// EXTERNAL ANCHOR: the numbers below are PAM 2024 in production (measured on
// 2026-09-07 over serving_pam_annual), not an invented fixture. The question the
// test asks is the one the defect answered wrongly on screen: with 205 ha of cana, 0,002%
// of the national area, the DF topped the ranking of "UFs mais produtivas".
describe('materialityFloor — quem não tem base não compete pelo topo', () => {
  // The 8 UFs of HIGHEST yield in cana-de-açúcar in the 2024 harvest, in the order in which the
  // source returns them. Note that the order by yield is almost the INVERSE of the order
  // by area: that is what makes the floor necessary rather than decorative.
  const CANA_2024 = [
    { uf: 'DF', areaHa: 205, yieldKgHa: 85000 },
    { uf: 'TO', areaHa: 36105, yieldKgHa: 81663 },
    { uf: 'MT', areaHa: 241946, yieldKgHa: 81479 },
    { uf: 'GO', areaHa: 1015810, yieldKgHa: 79735 },
    { uf: 'MS', areaHa: 672523, yieldKgHa: 78063 },
    { uf: 'SP', areaHa: 5398676, yieldKgHa: 77532 },
    { uf: 'MG', areaHa: 1118810, yieldKgHa: 74869 },
    { uf: 'BA', areaHa: 74564, yieldKgHa: 74768 },
  ];

  it('tira do topo a UF de área desprezível e promove a primeira UF comparável', () => {
    const { kept, dropped } = window.materialityFloor(CANA_2024, 'areaHa', window.AREA_FLOOR);
    const lider = kept.slice().sort((a, b) => b.yieldKgHa - a.yieldKgHa)[0];
    // TO is the leader that the query over the 27 REAL UFs also returns with the floor
    // on — the 8-row fixture reproduces the conclusion of the whole set.
    expect(lider.uf).toBe('TO');
    expect(dropped.map((u) => u.uf)).toEqual(['DF']);
  });

  it('a metade ABSOLUTA salva quem é coadjuvante nacional mas tem base sólida', () => {
    // TO has 36.105 ha of cana: 0,42% of the recorte, BELOW the relative floor. A
    // relative-only floor would erase it — and it is the real leader of the crop. This test is what
    // separates the delivered rule from the one discarded by measurement.
    const { kept, shareOf } = window.materialityFloor(CANA_2024, 'areaHa', window.AREA_FLOOR);
    const to = CANA_2024[1];
    expect(shareOf(to)).toBeLessThan(window.AREA_FLOOR.minShare); // fails the relative one
    expect(to.areaHa).toBeGreaterThanOrEqual(window.AREA_FLOOR.minAbs); // passes the absolute one
    expect(kept.map((u) => u.uf)).toContain('TO');
    // And it disappears as soon as the absolute half is turned off — proof that it is THAT which saves it.
    const soRelativo = window.materialityFloor(CANA_2024, 'areaHa', { minShare: 0.005 });
    expect(soRelativo.kept.map((u) => u.uf)).not.toContain('TO');
  });

  it('a metade RELATIVA salva quem pesa na lavoura mesmo com pouca área absoluta', () => {
    // In a small crop, 400 ha can be 10% of the country. The absolute floor alone
    // (1.000 ha) would erase the most relevant UF that exists for that product.
    const LAVOURA_PEQUENA = [
      { uf: 'CE', areaHa: 2600, yieldKgHa: 700 },
      { uf: 'PI', areaHa: 900, yieldKgHa: 650 },
      { uf: 'RN', areaHa: 400, yieldKgHa: 600 },
    ];
    const { kept, dropped } = window.materialityFloor(LAVOURA_PEQUENA, 'areaHa', window.AREA_FLOOR);
    expect(kept.map((u) => u.uf).sort()).toEqual(['CE', 'PI', 'RN']); // 900 and 400 ha stay
    expect(dropped).toEqual([]);
    const soAbsoluto = window.materialityFloor(LAVOURA_PEQUENA, 'areaHa', { minAbs: 1000 });
    expect(soAbsoluto.dropped.map((u) => u.uf).sort()).toEqual(['PI', 'RN']);
  });

  it('com allowEmpty, o piso pode tirar todos: o veredito de um recorte é o do mapa (v1.108.41)', () => {
    // Castanha-do-pará in MG, weighed against the COUNTRY's production (936,1 mil t): 0,005 mil t is
    // 0,0005%, below 0,01%. Without the option, the floor "não discrimina" and returns the whole of MG,
    // and the recorte showed the 825,58% that the Brazil recorte's map leaves out.
    const MG = [{ uf: 'MG', production: 0.005 }];
    const base = { ...window.PRODUCAO_FLOOR, base: 936.1 };
    expect(window.materialityFloor(MG, 'production', base).kept).toEqual(MG);
    const recorte = window.materialityFloor(MG, 'production', { ...base, allowEmpty: true });
    expect(recorte.kept).toEqual([]);
    expect(recorte.dropped).toEqual(MG);
    expect(recorte.total).toBe(936.1);
  });

  it('devolve os descartados para que a tela possa NOMEÁ-LOS (nada some em silêncio)', () => {
    const { kept, dropped } = window.materialityFloor(CANA_2024, 'areaHa', window.AREA_FLOOR);
    // The project rule: filtering without saying so is forbidden. The helper's contract is
    // to return both halves, and kept ∪ dropped must be the WHOLE input.
    expect(kept.length + dropped.length).toBe(CANA_2024.length);
    expect([...kept, ...dropped].map((u) => u.uf).sort())
      .toEqual(CANA_2024.map((u) => u.uf).sort());
  });

  it('shareOf devolve a fração real de cada linha', () => {
    const total = CANA_2024.reduce((a, u) => a + u.areaHa, 0);
    const { shareOf } = window.materialityFloor(CANA_2024, 'areaHa', window.AREA_FLOOR);
    expect(shareOf(CANA_2024[0])).toBeCloseTo(205 / total, 12);
    expect(shareOf(CANA_2024[0])).toBeLessThan(0.0001); // the DF is 0,002% of the recorte
  });

  it('não discrimina quando não há base: sem a coluna, ou com total zero, tudo passa', () => {
    // A banco that does not report area must not have its ranking silently emptied.
    const semArea = [{ uf: 'MT', yieldKgHa: 8 }, { uf: 'GO', yieldKgHa: 7 }];
    expect(window.materialityFloor(semArea, 'areaHa', window.AREA_FLOOR).kept).toHaveLength(2);
    expect(window.materialityFloor(semArea, 'areaHa', window.AREA_FLOOR).total).toBeNull();
    const zerada = [{ uf: 'MT', areaHa: 0 }, { uf: 'GO', areaHa: 0 }];
    expect(window.materialityFloor(zerada, 'areaHa', window.AREA_FLOOR).kept).toHaveLength(2);
  });

  it('um piso que derrubaria TODO mundo não derruba ninguém — melhor sem piso que em branco', () => {
    const { kept, dropped } = window.materialityFloor(CANA_2024, 'areaHa', { minShare: 0.99, minAbs: 1e12 });
    expect(kept).toHaveLength(CANA_2024.length);
    expect(dropped).toHaveLength(0);
  });

  it('a área AUSENTE é descartada, não tratada como zero comparável', () => {
    const comBuraco = [...CANA_2024, { uf: 'ZZ', areaHa: null, yieldKgHa: 999999 }];
    const { kept, dropped } = window.materialityFloor(comBuraco, 'areaHa', window.AREA_FLOOR);
    expect(kept.map((u) => u.uf)).not.toContain('ZZ');
    expect(dropped.map((u) => u.uf)).toContain('ZZ');
  });

  it('sem opções não filtra nada (os dois pisos default são 0)', () => {
    expect(window.materialityFloor(CANA_2024, 'areaHa').dropped).toEqual([]);
  });

  it('entrada não-array não quebra', () => {
    expect(window.materialityFloor(null, 'areaHa', window.AREA_FLOOR).kept).toEqual([]);
    expect(window.materialityFloor(undefined, 'areaHa', window.AREA_FLOOR).dropped).toEqual([]);
  });

  // The base (v1.108.41): the export coefficient drops the refused UFs from the ranking, but the
  // floor note speaks of "% da produção do país" — and the country also sums what they produced.
  it('com base, a fração é da base e não da soma das linhas — e a decisão muda', () => {
    const UFS = [
      { uf: 'PA', production: 900 },
      { uf: 'BA', production: 91 },
      { uf: 'MG', production: 12 },
    ];
    const piso = { minShare: 0.01 };
    // Against the sum of the rows (1,003), MG weighs 1.2% and stays.
    const semBase = window.materialityFloor(UFS, 'production', piso);
    expect(semBase.total).toBe(1003);
    expect(semBase.dropped).toEqual([]);
    // The country produced 1,803, 800 of it in UFs that are not in the rows: MG weighs 0.67%
    // and is dropped.
    const comBase = window.materialityFloor(UFS, 'production', { ...piso, base: 1803 });
    expect(comBase.total).toBe(1803);
    expect(comBase.shareOf(UFS[2])).toBeCloseTo(12 / 1803, 12);
    expect(comBase.dropped.map((u) => u.uf)).toEqual(['MG']);
    expect(comBase.kept.length + comBase.dropped.length).toBe(UFS.length);
  });

  it('base ausente, zero, negativa ou não finita: a fração volta a ser da soma', () => {
    const UFS = [{ uf: 'PA', production: 900 }, { uf: 'MG', production: 100 }];
    for (const base of [null, undefined, 0, -5, Number.NaN, Infinity]) {
      const r = window.materialityFloor(UFS, 'production', { minShare: 0.01, base });
      expect(r.total).toBe(1000);
      expect(r.shareOf(UFS[1])).toBeCloseTo(0.1, 12);
    }
  });
});

// ── deltaUp — the direction of the KPI arrow ────────────────────────────────────────
describe('deltaUp — a ausência não aponta direção', () => {
  it('true quando subiu, false quando caiu, null quando não há variação', () => {
    expect(window.deltaUp(4.2)).toBe(true);
    expect(window.deltaUp(0)).toBe(true);   // did not fall
    expect(window.deltaUp(-3)).toBe(false);
    expect(window.deltaUp(null)).toBeNull();
    expect(window.deltaUp(undefined)).toBeNull();
    expect(window.deltaUp(NaN)).toBeNull();
  });

  it('recusa null EM VEZ de deixar o JS respondê-lo — as três formas erradas', () => {
    // Each row is one of the answers that were scattered across the call sites. All of them
    // agree with deltaUp on the present number and diverge exactly on absence,
    // which is the only place where the answer mattered.
    const d = null;
    expect(d >= 0).toBe(true);                                  // turned GREEN ↑
    expect(d != null && d >= 0).toBe(false);                    // turned RED ↓
    expect(window.deltaUp(d)).toBeNull();                       // points at nothing
    // And the most treacherous case: colouring by the RAW MEASURE instead of the change.
    const [prev, last] = [{ q: null }, { q: null }];
    expect(last.q >= prev.q).toBe(true);                        // two absences "went up"
    expect(window.deltaUp(window.deltaPct(prev.q, last.q))).toBeNull();
  });

  it('encadeia com deltaPct sem que a ausência vire direção', () => {
    expect(window.deltaUp(window.deltaPct(100, 120))).toBe(true);
    expect(window.deltaUp(window.deltaPct(120, 100))).toBe(false);
    expect(window.deltaUp(window.deltaPct(0, 100))).toBeNull();    // non-positive base
    expect(window.deltaUp(window.deltaPct(null, 100))).toBeNull(); // absent base
  });
});

// ── roundPresent — rounding without re-fabricating zero ──────────────────────────
describe('roundPresent — Math.round(null) é 0, e isso apagava a ausência', () => {
  it('arredonda o que existe e devolve null para o que não existe', () => {
    expect(window.roundPresent(3500.6)).toBe(3501);
    expect(window.roundPresent(0)).toBe(0);      // a MEASURED zero stays zero
    expect(window.roundPresent(null)).toBeNull();
    expect(window.roundPresent(undefined)).toBeNull();
    expect(window.roundPresent(NaN)).toBeNull();
  });

  it('é o contraste com Math.round que dá sentido ao helper', () => {
    // Without this line, "rounds preserving absence" cannot be told from Math.round
    // in any case a naive test would cover.
    expect(Math.round(null)).toBe(0);
    expect(window.roundPresent(null)).toBeNull();
  });

  it('encadeia com numBR: a ausência chega à tela como travessão, não como zero', () => {
    expect(window.numBR(window.roundPresent(null), 0)).toBe('—');
    expect(window.numBR(Math.round(null), 0)).toBe('0'); // what the screen showed before
  });
});

describe('pricedShareLow / fmtPctSig — the share of the value behind a price (v1.108.10)', () => {
  it('names a share below 0,9, never one at it, and never one nobody knows', () => {
    expect(window.pricedShareLow(0.8999)).toBe(true);
    expect(window.pricedShareLow(0.9)).toBe(false);
    // `null < 0.9` is true in JS: an UNKNOWN share must not read as a low one.
    expect(window.pricedShareLow(null)).toBe(false);
    expect(window.pricedShareLow(undefined)).toBe(false);
    expect(window.pricedShareLow(NaN)).toBe(false);
  });

  it('keeps one significant digit below 1%: 0,03% is not "0,0%"', () => {
    // 440310 in 2022, every reporter (prod, 2026-11-23): 0.03% of the value behind the price.
    expect(window.fmtPct(0.0003)).toBe('0,0%'); // what fmtPct alone would print
    expect(window.fmtPctSig(0.0003)).toBe('0,03%');
    expect(window.fmtPctSig(0.0027)).toBe('0,3%');
    expect(window.fmtPctSig(0.00004)).toBe('0,004%');
    // At and above 1% it is fmtPct: one decimal on screen, the floor the caller asks for.
    expect(window.fmtPctSig(0.1)).toBe('10,0%');
    expect(window.fmtPctSig(0.1, 2)).toBe('10,00%');
    expect(window.fmtPctSig(0.0003, 2)).toBe('0,03%');
    expect(window.fmtPctSig(0)).toBe('0,0%');
    expect(window.fmtPctSig(null)).toBe('—');
  });
});

// ── A cumulative share short of the whole never reads the whole (v1.108.27) ──────────────
// Concentração, PAM · açaí, 2025 (prod, 2026-11-29): the running total down the UF ranking read
// "100,0%" at #9 of 16, with seven UFs still to add. fmtPct's one decimal rounds 99,97% up.
describe('fmtPctCum — a running total or the N largest’s share', () => {
  it('short of the whole, adds the decimals that keep it below 100%', () => {
    expect(window.fmtPct(0.99968)).toBe('100,0%'); // what fmtPct alone prints
    expect(window.fmtPctCum(0.99968, false)).toBe('99,97%');
    expect(window.fmtPctCum(0.99995, false)).toBe('99,995%');
    expect(window.fmtPctCum(0.9999997, false)).toBe('99,99997%');
  });

  it('a share that does not round to the whole is printed as fmtPct prints it', () => {
    expect(window.fmtPctCum(0.6789, false)).toBe('67,9%');
    expect(window.fmtPctCum(0.9994, false)).toBe('99,9%');
    expect(window.fmtPctCum(0.0003, false)).toBe('0,0%'); // the small end is fmtPctSig's job
  });

  it('every unit added: the whole, as it is', () => {
    expect(window.fmtPctCum(1, true)).toBe('100,0%');
    expect(window.fmtPctCum(0.75, true)).toBe('75,0%');
  });

  it('never "100" short of the whole, over remainders from 0,05% down to 10⁻⁹ %', () => {
    for (let e = 3.3; e <= 11; e += 0.1) {
      const x = 1 - 10 ** -e;
      expect(window.fmtPctCum(x, false)).not.toMatch(/^100/);
    }
  });

  it('absence is a dash, never a share', () => {
    expect(window.fmtPctCum(null, false)).toBe('—');
    expect(window.fmtPctCum(undefined, true)).toBe('—');
    expect(window.fmtPctCum(NaN, false)).toBe('—');
  });
});

// ── A part of a whole rounds neither to zero nor to the whole (v1.108.28) ──────────────────
// The Visão geral quality card read "0k 0,0%" for 12 marcas in four bancos (prod, 2026-11-29):
// PEVS's "Valor provavelmente errado", 17 rows, is 0,0012% of the acervo. And a product at
// 99,98% "Sem ressalva" read "100,0%" through fmtPctSig, beside a segment above zero.
describe('fmtPctPart — a part of a whole', () => {
  it('near zero, keeps the first significant digit (fmtPctSig)', () => {
    expect(window.fmtPctPart(0.00001229)).toBe('0,001%');
    expect(window.fmtPctPart(0.0002)).toBe('0,02%');
    expect(window.fmtPctPart(0.2258701)).toBe('22,6%');
  });

  it('near the whole, keeps it short of 100% (fmtPctCum)', () => {
    expect(window.fmtPctSig(0.9998)).toBe('100,0%'); // what the near-zero guard alone prints
    expect(window.fmtPctPart(0.9998)).toBe('99,98%');
    expect(window.fmtPctPart(0.77288859)).toBe('77,3%');
  });

  it('the whole, the half and the zero, as they are', () => {
    expect(window.fmtPctPart(1)).toBe('100,0%');
    expect(window.fmtPctPart(0.5)).toBe('50,0%');
    expect(window.fmtPctPart(0)).toBe('0,0%');
  });

  it('never "0,0%" above zero nor "100" short of the whole, from 10⁻⁹ to 1 − 10⁻⁹', () => {
    for (let e = 1; e <= 9; e += 0.1) {
      expect(window.fmtPctPart(10 ** -e)).not.toBe('0,0%');
      expect(window.fmtPctPart(1 - 10 ** -e)).not.toMatch(/^100/);
    }
  });

  it('absence is a dash, never a share', () => {
    expect(window.fmtPctPart(null)).toBe('—');
    expect(window.fmtPctPart(undefined)).toBe('—');
    expect(window.fmtPctPart(NaN)).toBe('—');
  });
});

// ── The floor of decimals, for a display of whole percentages (v1.108.29) ─────────────────
// The donut's legend prints whole percentages, so its high end is 99,5%, not 99,95%: in the
// Visão geral, a basket of soja and castanha de caju read "100%" and "0,2%" (PAM, Brasil, 2025,
// prod, 2026-11-29). Soja holds 99,819% of the basket's value.
describe('fmtPctCum and fmtPctPart — minDigits, the floor of decimals', () => {
  it('fmtPctCum from 0 decimals: whole percentages, and the decimals short of the whole', () => {
    expect(window.fmtPctSig(0.99819, 0)).toBe('100%'); // what the legend printed
    expect(window.fmtPctCum(0.99819, false, 0)).toBe('99,8%');
    expect(window.fmtPctCum(0.99996, false, 0)).toBe('99,996%');
    expect(window.fmtPctCum(0.6789, false, 0)).toBe('68%');
  });

  it('fmtPctCum with every unit added: the whole, with the floor of decimals', () => {
    expect(window.fmtPctCum(1, true, 0)).toBe('100%');
    expect(window.fmtPctCum(0.75, true, 0)).toBe('75%');
  });

  it('fmtPctPart from 0 decimals guards both ends, and is whole between them', () => {
    expect(window.fmtPctPart(0.0003782, 0)).toBe('0,04%');
    expect(window.fmtPctPart(0.004, 0)).toBe('0,4%');
    expect(window.fmtPctPart(0.6537, 0)).toBe('65%');
    expect(window.fmtPctPart(0.994, 0)).toBe('99%');
    expect(window.fmtPctPart(0.99819, 0)).toBe('99,8%');
  });

  it('the whole, the half and the zero, as they are, with no decimal', () => {
    expect(window.fmtPctPart(1, 0)).toBe('100%');
    expect(window.fmtPctPart(0.5, 0)).toBe('50%');
    expect(window.fmtPctPart(0, 0)).toBe('0%');
  });

  it('never "0%" above zero nor "100" short of the whole, from 10⁻⁹ to 1 − 10⁻⁹', () => {
    for (let e = 1; e <= 9; e += 0.1) {
      expect(window.fmtPctPart(10 ** -e, 0)).not.toBe('0%');
      expect(window.fmtPctPart(1 - 10 ** -e, 0)).not.toMatch(/^100/);
    }
  });

  it('absence is a dash, never a share', () => {
    expect(window.fmtPctCum(null, false, 0)).toBe('—');
    expect(window.fmtPctPart(NaN, 0)).toBe('—');
  });
});

// ── A ranking holds only rows that produced (v1.108.22) ──────────────────────────────────
// Visão geral and Rebanho sorted every UF row, and PAM publishes a zeroed row for every
// município: açaí × RS read "3 maiores: RS" with RS at R$ 0 in every year.
describe('topPositive — only rows with a positive measure are ranked', () => {
  const v = (r) => r.v;

  it('drops zero, negative, null, undefined and NaN, and sorts the rest largest first', () => {
    const rows = [
      { k: 'a', v: 0 }, { k: 'b', v: 5 }, { k: 'c', v: null }, { k: 'd', v: -2 },
      { k: 'e', v: undefined }, { k: 'f', v: NaN }, { k: 'g', v: 9 },
    ];
    expect(window.topPositive(rows, v, 3).map((r) => r.k)).toEqual(['g', 'b']);
  });

  it('keeps at most n rows', () => {
    const rows = [1, 4, 2, 8, 3].map((x) => ({ v: x }));
    expect(window.topPositive(rows, v, 3).map(v)).toEqual([8, 4, 3]);
  });

  it('nothing produced, or no rows at all: an empty list, which the screen writes as "—"', () => {
    expect(window.topPositive([{ v: 0 }, { v: null }], v, 3)).toEqual([]);
    expect(window.topPositive(undefined, v, 3)).toEqual([]);
  });

  it('does not reorder the array it was given', () => {
    const rows = [{ v: 1 }, { v: 3 }];
    window.topPositive(rows, v, 3);
    expect(rows.map(v)).toEqual([1, 3]);
  });
});

// ── A maximum of zeros is no maximum (v1.108.23) ─────────────────────────────────────────
// Each "Pico histórico" took its own maximum, which named the FIRST year of a window of
// zeros: codornas × AP read "0 cabeças em 2015", açaí × RS "R$ 0 em 2015".
describe('peakOf — the largest year above zero, or why there is none', () => {
  const q = (d) => d.q;

  it('names the largest point above zero, skipping zeros and absences', () => {
    const rows = [{ y: 2015, q: 0 }, { y: 2016, q: 30 }, { y: 2017, q: null }, { y: 2018, q: 10 }];
    expect(window.peakOf(rows, q)).toEqual({ peak: { y: 2016, q: 30 }, why: null });
  });

  it('a tie names the earliest year, as the old maximum did', () => {
    const rows = [{ y: 2015, q: 5 }, { y: 2016, q: 9 }, { y: 2017, q: 9 }];
    expect(window.peakOf(rows, q).peak.y).toBe(2016);
  });

  it('every figure at zero: no peak, and the card says so', () => {
    const rows = [{ y: 2015, q: 0 }, { y: 2016, q: 0 }, { y: 2017, q: null }];
    expect(window.peakOf(rows, q)).toEqual({ peak: null, why: 'nenhum ano acima de zero' });
  });

  it('no figure at all is a different reason, kept apart from the zeros', () => {
    expect(window.peakOf([{ y: 2015, q: null }, { y: 2016, q: undefined }], q))
      .toEqual({ peak: null, why: 'sem dados na janela' });
    expect(window.peakOf([], q)).toEqual({ peak: null, why: 'sem dados na janela' });
    expect(window.peakOf(undefined, q)).toEqual({ peak: null, why: 'sem dados na janela' });
  });

  it('a negative or NaN figure never becomes the peak', () => {
    const rows = [{ y: 2015, q: -4 }, { y: 2016, q: NaN }, { y: 2017, q: 0 }];
    expect(window.peakOf(rows, q)).toEqual({ peak: null, why: 'nenhum ano acima de zero' });
  });
});

describe('listaComE — names in a sentence', () => {
  it('joins with commas and a final "e"', () => {
    expect(window.listaComE([])).toBe('');
    expect(window.listaComE(['Pará'])).toBe('Pará');
    expect(window.listaComE(['Pará', 'Amazonas'])).toBe('Pará e Amazonas');
    expect(window.listaComE(['Pará', 'Amazonas', 'Acre'])).toBe('Pará, Amazonas e Acre');
  });
});

// A one-year window read "Nenhum ano de 2024 …", as if 2024 held several years.
describe('nenhumAnoDe — a sentence about the years of a window, in the form its length asks for', () => {
  it('over a range: "Nenhum ano de A–B …"', () => {
    expect(window.nenhumAnoDe(2015, 2024, 'tem dados.', 'não tem dados.')).toBe('Nenhum ano de 2015–2024 tem dados.');
  });

  it('over a single year: "O ano de A não …"', () => {
    expect(window.nenhumAnoDe(2024, 2024, 'tem dados.', 'não tem dados.')).toBe('O ano de 2024 não tem dados.');
  });
});

// Why the common base year is the window's last one. "é o único ano da série na janela" stood for
// every cause, and it was false for two of them: Mato Grosso has soja in each of the nine years of
// 1985–1993, and the base is 1993 because the cruzeiro real starts there (read on the screen).
describe('baseNoUltimoAno — the cause of a base year in the last year, in its own words', () => {
  it('a window of one year: the sentence of v1.108.25, which is true there', () => {
    expect(window.baseNoUltimoAno(2024, { inicio: 2024 })).toBe('é o único ano da série na janela');
  });

  it('a currency reform in the last year: the one year of the current currency', () => {
    expect(window.baseNoUltimoAno(1993, { inicio: 1985, era: 1993, nomes: ['Mato Grosso'] }))
      .toBe('é o único ano da janela na moeda atual');
  });

  it('places above zero together only in the last year: who, and that it is the last', () => {
    // Paraíso das Águas (MS) beside Mato Grosso do Sul, PAM, 2005–2013: the município was
    // installed in 2013 and has no row before it (measured on prod).
    expect(window.baseNoUltimoAno(2013, { inicio: 2005, nomes: ['Mato Grosso do Sul', 'Paraíso das Águas (MS)'] }))
      .toBe('é o primeiro ano em que Mato Grosso do Sul e Paraíso das Águas (MS) estão acima de zero ao mesmo tempo, '
        + 'e o último da janela');
    expect(window.baseNoUltimoAno(2013, { inicio: 2005, nomes: ['Paraíso das Águas (MS)'] }))
      .toBe('é o primeiro ano em que Paraíso das Águas (MS) está acima de zero, e o último da janela');
  });

  it('with a cut before the last year, "primeiro" counts from the cut: the years before it are another currency', () => {
    expect(window.baseNoUltimoAno(1995, { inicio: 1985, era: 1994, nomes: ['Roraima', 'Mato Grosso'] }))
      .toBe('é o primeiro ano desde 1994 em que Roraima e Mato Grosso estão acima de zero ao mesmo tempo, '
        + 'e o último da janela');
  });
});
