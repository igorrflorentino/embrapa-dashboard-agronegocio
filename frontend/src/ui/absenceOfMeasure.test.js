// absenceOfMeasure.test.js — the ABSENCE of a measure is not ZERO.
//
// The defect these tests lock in (v1.49.0): the deflated /
// converted value series do not cover the whole window of the banco — measured in production 2026-09-06:
//
//   banco      janela    IPCA   IGP-DI   IGP-M   USD    EUR
//   PAM/PPM    1974–     1980   1980     1989    1994   1999
//   PEVS       1986–     1986   1986     1989    1994   1999
//
// The serializer returned NULL→0.0, the chart drew a straight line at zero for 6 to 25
// years, and "Variação acumulada" divided by that zero and printed "+0%" — for a
// pineapple series that went from R$ 0,474 bi (1980) to R$ 4,724 bi (2024), +896% real.
//
// (Values and coverages measured on 2026-09-06 with the DECEMBER index. Since v1.103.0 the annual value
// is corrected by the AVERAGE of the year's index, which changes them — pineapple in 1980 goes from
// R$ 0,4768 bi to R$ 0,6506 bi, measured on 2026-10-21 — and the IGP-M starts in 1990. The
// anchor that matters here is the ABSENCE (years with no value arrive as null), not the value.)
//
// The anchor of these tests is EXTERNAL to the code: the coverage table above came from
// `SELECT MIN(IF(col IS NOT NULL, reference_year, NULL))` on the production marts, and the
// pineapple numbers from `serving_pam_annual`. A test that only compared the function
// with itself would pass with the defect back.

import { beforeAll, describe, expect, it } from 'vitest';

import './data.js';        // the real fmtSigned/numBR — it is the end the user reads
import './seriesUtils.js'; // the primitives under test

// The years the IPCA does NOT reach in PAM arrive as `v: null` (serializers._measure).
// Real values of `serving_pam_annual`, abacaxi, val_real_ipca_brl (R$ bi).
const ABACAXI_IPCA = [
  { y: 1974, v: null }, { y: 1975, v: null }, { y: 1976, v: null },
  { y: 1977, v: null }, { y: 1978, v: null }, { y: 1979, v: null },
  { y: 1980, v: 0.4745 }, { y: 1981, v: 0.5952 },
  { y: 2024, v: 4.7240 },
];

describe('primitivas de ausência — o zero afirmativo não pode voltar', () => {
  it('addPresent/sumPresent somam o que existe e só devolvem null quando NADA existe', () => {
    expect(window.sumPresent([null, null, null])).toBeNull();   // ano inteiro descoberto
    expect(window.sumPresent([])).toBeNull();                   // cesta vazia
    expect(window.sumPresent([null, 2, null, 3])).toBe(5);      // parcial soma o presente
    expect(window.sumPresent([0, 0])).toBe(0);                  // zero MEDIDO continua zero
  });

  it('scalePresent não deixa a aritmética recriar o zero (null * 1e9 === 0 em JS)', () => {
    expect(null * 1e9).toBe(0);                       // the JS behaviour that caused the bug
    expect(window.scalePresent(null, 1e9)).toBeNull(); // ours, which does not
    expect(window.scalePresent(2, 1e9)).toBe(2e9);
  });

  it('ratioPresent recusa denominador ausente ou não-positivo em vez de devolver 0', () => {
    expect(window.ratioPresent(10, 4)).toBe(2.5);
    expect(window.ratioPresent(10, 0)).toBeNull();
    expect(window.ratioPresent(10, null)).toBeNull();
    expect(window.ratioPresent(null, 4)).toBeNull();
  });

  it('deltaPct devolve o número certo quando a base existe, e null quando não', () => {
    const de1980 = ABACAXI_IPCA.find((d) => d.y === 1980).v;
    const de2024 = ABACAXI_IPCA.find((d) => d.y === 2024).v;
    // The honest number of the real series: +896% between 1980 and 2024.
    expect(window.deltaPct(de1980, de2024)).toBeCloseTo(895.6, 0);
    // The base the screen used (1974, with no IPCA) does not answer.
    expect(window.deltaPct(ABACAXI_IPCA[0].v, de2024)).toBeNull();
  });
});

describe('a recusa chega à tela com MOTIVO, não como "+0%"', () => {
  const first = ABACAXI_IPCA[0];                          // 1974, v: null
  const last = ABACAXI_IPCA[ABACAXI_IPCA.length - 1];     // 2024, v: 4.724

  it('deltaTitle nomeia o ano e a convenção quando a base falta', () => {
    const titulo = window.deltaTitle('Variação acumulada', first, last);
    expect(titulo).toContain('—');
    expect(titulo).toContain('1974');
    expect(titulo).not.toMatch(/\+0\s*%/);   // the false claim of the original screenshot
  });

  it('deltaTitle volta a ser só o número quando os extremos respondem', () => {
    const de1980 = ABACAXI_IPCA.find((d) => d.y === 1980);
    expect(window.deltaTitle('Variação acumulada', de1980, last)).toBe('Variação acumulada: +896%');
  });

  it('deltaWhyNot distingue base AUSENTE de base ZERO — motivos diferentes', () => {
    expect(window.deltaWhyNot({ y: 1974, v: null }, last)).toContain('sem valor em 1974');
    expect(window.deltaWhyNot({ y: 1974, v: 0 }, last)).toContain('valor nulo em 1974');
    expect(window.deltaWhyNot({ y: 1980, v: 0.4745 }, last)).toBeNull();
  });

  it('deltaWhyNot nomeia o ano FINAL quando é ele que falta, e recusa a série sem extremos', () => {
    // The symmetric case: the base exists and it is the LAST point the convention does not reach
    // (a window that ends in a year with no deflator published yet).
    const base = { y: 1980, v: 0.4745 };
    expect(window.deltaWhyNot(base, { y: 2025, v: null })).toContain('sem valor em 2025');
    expect(window.deltaWhyNot(null, last)).toBe('série sem extremos');
    expect(window.deltaWhyNot(base, null)).toBe('série sem extremos');
    // Negative base: it exists, it is finite, and yet it does not serve as a denominator.
    expect(window.deltaWhyNot({ y: 1980, v: -3 }, last)).toContain('valor nulo em 1980');
  });
});

describe('estatísticas derivadas não podem consumir o zero fabricado', () => {
  it('cagrPct recusa a base ausente em vez de anunciar "0% ao ano"', () => {
    expect(window.cagrPct(null, 4.724, 50)).toBeNull();
    expect(window.cagrPct(0.4745, 4.724, 44)).toBeCloseTo(5.36, 1);  // real value of the series
  });

  it('linearFit ignora os anos ausentes — a tendência não é puxada para o zero', () => {
    const comAusentes = window.linearFit(ABACAXI_IPCA);
    const semAusentes = window.linearFit(ABACAXI_IPCA.filter((d) => d.v != null));
    expect(comAusentes.slope).toBeCloseTo(semAusentes.slope, 10);
    expect(comAusentes.slope).toBeGreaterThan(0);
  });

  it('pearsonByYear DESCARTA o par sem crescimento definido em vez de injetar 0%', () => {
    // Two series that grow together, but whose first two years have no deflator.
    const a = [{ y: 1978, v: null }, { y: 1979, v: null }, { y: 1980, v: 10 }, { y: 1981, v: 12 }, { y: 1982, v: 15 }];
    const b = [{ y: 1978, v: null }, { y: 1979, v: null }, { y: 1980, v: 20 }, { y: 1981, v: 24 }, { y: 1982, v: 30 }];
    // Identical growth in the covered years ⇒ correlation 1. The zeros injected by the
    // old code diluted this with "0% vs 0%" pairs that nobody measured.
    expect(window.pearsonByYear(a, b)).toBeCloseTo(1, 6);
  });
});

describe('os formatadores pt-BR já sabiam renderizar ausência — era só deixar chegar', () => {
  beforeAll(() => { expect(typeof window.fmtSigned).toBe('function'); });

  it('fmtSigned(null) é o travessão, e fmtSigned(0) continua sendo "+0%"', () => {
    expect(window.fmtSigned(null, 0)).toBe('—');
    expect(window.fmtSigned(0, 0)).toBe('+0%');   // a MEASURED zero still reads as zero
  });
});

// ── Incomensurabilidade: os extremos EXISTEM, mas em moedas diferentes ────────
//
// Second defect of the same pair of KPIs. In NOMINAL the series has no gap at all —
// 1974 is worth R$ 0,00008363 (mil cruzeiros divided by the seed's factor) and 2024 is worth
// R$ 4.380.115.000. The ratio is exact and the reading is garbage: +5.237.412.820.780.295%, which
// is what the screen showed. The cuts below are the seed historical_currency_factors
// READ FROM PRODUCTION (silver.historical_currency_factors), not a list invented here.
const CORTES_BRL_NOMINAL = [1967, 1970, 1986, 1989, 1990, 1993, 1994];

describe('reforma monetária — o número existe e mesmo assim não responde', () => {
  const p1974 = { y: 1974, v: 8.363127272727273e-5 };   // R$, nominal, valor real da mart
  const p2024 = { y: 2024, v: 4.380115e9 };             // R$, nominal, valor real da mart

  it('a razão crua é exatamente a que apareceu na tela — o defeito não era aritmético', () => {
    expect(window.deltaPct(p1974.v, p2024.v)).toBeCloseTo(5.237412820780295e15, -3);
  });

  it('deltaPctIn recusa o par quando uma reforma cai dentro da janela', () => {
    expect(window.deltaPctIn(p1974, p2024, CORTES_BRL_NOMINAL)).toBeNull();
  });

  it('o motivo nomeia a reforma, não a ausência — os dois valores existem', () => {
    const titulo = window.deltaTitle('Variação acumulada', p1974, p2024, { breaks: CORTES_BRL_NOMINAL });
    expect(titulo).toContain('moeda mudou');
    expect(titulo).not.toContain('sem valor');
    expect(titulo).not.toContain('5237412820780295');
  });

  it('o YoY também é recusado quando os DOIS anos adjacentes cruzam a reforma', () => {
    // 1993 (Cruzeiro Real) → 1994 (Real): +5359% that is no growth at all.
    const p1993 = { y: 1993, v: 5470683.27 }, p1994 = { y: 1994, v: 2.98659e8 };
    expect(window.deltaPct(p1993.v, p1994.v)).toBeGreaterThan(5000);          // the raw ratio
    expect(window.deltaPctIn(p1993, p1994, CORTES_BRL_NOMINAL)).toBeNull();   // refused
  });

  it('dentro da MESMA era o nominal volta a responder normalmente', () => {
    const p1995 = { y: 1995, v: 3.77171e8 };
    expect(window.deltaPctIn(p1995, p2024, CORTES_BRL_NOMINAL)).toBeCloseTo(1061.4, 0);
  });

  it('em convenção deflacionada os cortes vêm VAZIOS e nada é recusado por moeda', () => {
    // The seam only emits breaks for val_yearfx_brl; IPCA/IGP-M/USD/EUR arrive with [].
    const de1980 = { y: 1980, v: 0.4745 }, de2024 = { y: 2024, v: 4.724 };
    expect(window.deltaPctIn(de1980, de2024, [])).toBeCloseTo(895.6, 0);
    expect(window.spanComparable(1980, 2024, [])).toBeNull();
  });

  it('um corte na BORDA da janela: o ano inicial já está na era nova, então vale', () => {
    // (1994, 2024] does not contain 1994 — the window starts AFTER the switch.
    expect(window.spanComparable(1994, 2024, CORTES_BRL_NOMINAL)).toBeNull();
    // (1993, 2024] contains 1994 — the window crosses the switch.
    expect(window.spanComparable(1993, 2024, CORTES_BRL_NOMINAL)).toContain('1994');
  });

  it('currentEraStart: o ano-base possível é o primeiro da moeda ATUAL, com a mesma borda', () => {
    // PEVS in nominal, 1986–2024: five cuts inside the window, and the last is the one that counts.
    expect(window.currentEraStart(1986, 2024, CORTES_BRL_NOMINAL)).toBe(1994);
    expect(window.currentEraStart(1993, 2024, CORTES_BRL_NOMINAL)).toBe(1994);
    // Same edge as spanComparable: a window that already starts in the new era is not cut.
    expect(window.currentEraStart(1994, 2024, CORTES_BRL_NOMINAL)).toBeNull();
    expect(window.currentEraStart(1974, 1985, CORTES_BRL_NOMINAL)).toBeNull();
    // Deflated or in a foreign currency: no cuts, no cut-off.
    expect(window.currentEraStart(1974, 2024, [])).toBeNull();
    expect(window.currentEraStart(null, 2024, CORTES_BRL_NOMINAL)).toBeNull();
  });

  it('anoParcial: só o ano incompleto do banco mensal é parcial, com os meses que tem', () => {
    const antes = window.dataStore;
    try {
      // COMEX in September 2026: 2025 is the last complete year, 2026 has 8 months.
      window.dataStore = { meta: () => ({ latest: { yearComplete: false, completeYear: 2025, monthsInLatestYear: 8 } }) };
      expect(window.anoParcial('mdic_comex', 2026)).toEqual({ ano: 2026, meses: 8 });
      expect(window.anoParcial('mdic_comex', 2025)).toBeNull();   // the complete year is not marked
      expect(window.anoParcial('mdic_comex', null)).toBeNull();
      // Without the number of months, the year stays partial: the screen says "parte do ano".
      window.dataStore = { meta: () => ({ latest: { yearComplete: false, completeYear: 2025 } }) };
      expect(window.anoParcial('mdic_comex', 2026)).toEqual({ ano: 2026, meses: null });
      // An annual banco (IBGE) has the last year complete.
      window.dataStore = { meta: () => ({ latest: { yearComplete: true, completeYear: 2024 } }) };
      expect(window.anoParcial('ibge_pevs', 2024)).toBeNull();
      // With no metadata loaded, nothing is claimed.
      window.dataStore = {};
      expect(window.anoParcial('ibge_pevs', 2024)).toBeNull();
    } finally { window.dataStore = antes; }
  });

  it('rotuloDoAno: o ano que o leitor por UF mede, marcado se parcial, e nada sem ano (v1.108.25)', () => {
    const antes = window.dataStore;
    try {
      window.dataStore = { meta: () => ({ latest: { yearComplete: false, completeYear: 2025, monthsInLatestYear: 8 } }) };
      expect(window.rotuloDoAno('mdic_comex', 2026)).toBe('2026 (parcial)');
      expect(window.rotuloDoAno('mdic_comex', 2025)).toBe('2025');
      // No year in the response (empty read, server older than the field): no year, never "null".
      expect(window.rotuloDoAno('mdic_comex', null)).toBeNull();
      expect(window.rotuloDoAno('mdic_comex', undefined)).toBeNull();
      expect(window.rotuloDoAno('mdic_comex', NaN)).toBeNull();
      window.dataStore = {};
      expect(window.rotuloDoAno('ibge_ppm', 2024)).toBe('2024');
    } finally { window.dataStore = antes; }
  });
});
