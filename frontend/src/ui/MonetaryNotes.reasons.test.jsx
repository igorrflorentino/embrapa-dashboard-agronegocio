// MonetaryNotes.reasons.test.jsx — the note says WHY the convention has no value (v1.80.0).
//
// Three holes exist, each with its own cause, and the note names the cause only when the
// facts it has settle it: the euro before 1999; an index series that begins after the
// history does (a hole at the START — PAM/PPM have no IPCA in 1974–1979, and IPCA is the
// first index offered for R$); an index not ingested yet (a hole at the END — the
// latest COMEX month, measured 2026-09-13).

import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';

beforeAll(async () => {
  await import('./data.js');        // the real fmtSigned/fmtPct — it is the end the user reads
  await import('./seriesUtils.js'); // deltaTitle
  await import('./MonetaryNotes.jsx');
});

afterEach(() => cleanup());

const texto = (props) => render(<window.ValueGapNote alvo="somas" {...props} />).container.textContent;

describe('ValueGapNote — o motivo', () => {
  it('lacuna no INÍCIO numa correção: a série do índice não alcança esses anos', () => {
    // EXTERNAL ANCHOR, measured in production 2026-09-13: PAM in R$ · IPCA, 1974–2024.
    const gap = { years: [1974, 1975, 1976, 1977, 1978, 1979], partial: [], months: {},
      valuedRange: [1980, 2024], share: null };
    const t = texto({ gap, unit: 'R$', correcao: 'IPCA' });
    expect(t).toContain('Sem valor nesta convenção em 1974–1979.');
    expect(t).toContain('A série do IPCA não alcança esses anos.');
    expect(t).toContain('Esses anos ficam fora das somas.');
  });

  it('NENHUM ano valorado: o índice inteiro ainda não foi ingerido', () => {
    // The case of a newly declared deflator whose series does not yet exist in the base — the CPI
    // and the HICP, between v1.82.0 and the first `embrapa ingest foreign-inflation`. Without this
    // sentence the warning said "sem valor em 1997–2026" and kept quiet about the reason, which here is the only
    // actionable one: it is not a source limit, it is a missing operations step.
    const gap = { years: [1997, 1998, 1999], partial: [], months: {}, valuedRange: null, share: null };
    const t = texto({ gap, unit: 'US$', correcao: 'CPI' });
    expect(t).toContain('A série do CPI ainda não entrou na base');
    expect(t).toContain('nenhum ano tem valor nesta convenção');
    // And it must not be confused with "a série começa depois", which is another fact.
    expect(t).not.toContain('não alcança');
  });

  it('o mesmo motivo, por ano, na recusa da variação acumulada', () => {
    const gap = { years: [1997, 1998], partial: [], months: {}, valuedRange: null, share: null };
    const motivo = window.valueGapMotivo(gap, { currency: 'USD', correction: 'CPI' });
    expect(motivo(1997)).toBe('a série do CPI ainda não entrou na base');
  });

  it('lacuna no FIM numa correção: o índice ainda não entrou na base', () => {
    const gap = { years: [2026], partial: [2026], months: { 2026: [8] },
      valuedRange: [1997, 2026], share: null };
    const t = texto({ gap, unit: 'R$', correcao: 'IPCA' });
    expect(t).toContain('Parte do comércio de 2026 (agosto)');
    expect(t).toContain('O IPCA desse período ainda não entrou na base.');
  });

  it('o ano inteiro depois do último com valor (o COMTRADE incompleto) também é "ainda não entrou"', () => {
    const gap = { years: [2026], partial: [], months: {}, valuedRange: [2000, 2025], share: null };
    expect(texto({ gap, unit: 'US$', correcao: 'IGP-DI' }))
      .toContain('O IGP-DI desse período ainda não entrou na base.');
  });

  it('o euro sem correção antes de 1999 é o nascimento do euro, não um índice', () => {
    const gap = { years: [1986, 1987, 1988], partial: [], months: {}, valuedRange: [1989, 2024], share: null };
    const t = texto({ gap, unit: '€', correcao: 'Nominal' });
    expect(t).toContain('O euro só existe desde 1999');
    expect(t).not.toContain('série do');
  });

  it('sem fatos para o motivo, a nota não inventa um', () => {
    // Without valuedRange, nor the correction: it says WHAT is missing and where, without claiming why.
    const t = texto({ gap: { years: [1990], partial: [], share: null }, unit: 'R$' });
    expect(t).toContain('Sem valor nesta convenção em 1990.');
    expect(t).not.toMatch(/série do|ainda não entrou|euro/);
  });
});

describe('ValueGapNote — a correção que alcança (v1.81.0)', () => {
  const PAM_IPCA_COM_IGPDI = { years: [1974, 1975, 1976, 1977, 1978, 1979], partial: [], months: {},
    valuedRange: [1980, 2024], coveredBy: ['IGP-DI'], share: null };

  it('nomeia a correção que o servidor viu alcançar os anos', () => {
    const t = texto({ gap: PAM_IPCA_COM_IGPDI, unit: 'R$', correcao: 'IPCA' });
    expect(t).toContain('A série do IPCA não alcança esses anos.');
    expect(t).toContain('Esses anos ficam fora das somas. IGP-DI alcança esses anos.');
  });

  it('sem alternativa (antes do backfill), a nota fica como na v1.80.0', () => {
    const t = texto({ gap: { ...PAM_IPCA_COM_IGPDI, coveredBy: [] }, unit: 'R$', correcao: 'IPCA' });
    expect(t).toBe(
      'Sem valor nesta convenção em 1974–1979. A série do IPCA não alcança esses anos. '
      + 'Esses anos ficam fora das somas.',
    );
    expect(t).not.toContain('IGP-DI');
  });

  it('a variação acumulada também aponta a alternativa', () => {
    const motivo = window.valueGapMotivo(PAM_IPCA_COM_IGPDI, { currency: 'BRL', correction: 'IPCA' });
    expect(motivo(1974)).toBe('a série do IPCA não alcança esse ano (o IGP-DI alcança)');
  });

  it('duas alternativas concordam no plural, na nota e na variação', () => {
    // EXTERNAL ANCHOR, measured in dev against production on 2026-10-21 (year-average rule,
    // v1.103.0): PEVS in R$ · IGP-M has no 1986–1989 — IGP-M starts in June 1989 and a year
    // is only corrected when the index covers all twelve months (until v1.102.0 it was 1986–1988);
    // IPCA and IGP-DI do have it.
    const gap = { years: [1986, 1987, 1988, 1989], partial: [], months: {}, valuedRange: [1990, 2024],
      coveredBy: ['IPCA', 'IGP-DI'], share: null };
    expect(texto({ gap, unit: 'R$', correcao: 'IGP-M' })).toContain('IPCA e IGP-DI alcançam esses anos.');
    const motivo = window.valueGapMotivo(gap, { currency: 'BRL', correction: 'IGP-M' });
    expect(motivo(1986)).toBe('a série do IGP-M não alcança esse ano (o IPCA e o IGP-DI alcançam)');
  });
});

describe('Variação acumulada — o motivo da recusa', () => {
  // EXTERNAL ANCHOR: abacaxi in PAM, R$ · IPCA, serving_pam_annual (R$ bi) — 1974 has no value.
  const p1974 = { y: 1974, v: null };
  const p2024 = { y: 2024, v: 4.724 };
  const PAM_IPCA = { years: [1974, 1975, 1976, 1977, 1978, 1979], partial: [], months: {},
    valuedRange: [1980, 2024], share: null };

  it('diz que a série do índice não alcança o ano inicial', () => {
    const motivo = window.valueGapMotivo(PAM_IPCA, { currency: 'BRL', correction: 'IPCA' });
    expect(window.deltaTitle('Variação acumulada', p1974, p2024, { motivo }))
      .toBe('Variação acumulada: — · sem valor em 1974 nesta convenção — a série do IPCA não alcança esse ano');
  });

  it('o ano final sem índice ainda é "ainda não entrou na base"', () => {
    const gap = { years: [2026], partial: [2026], months: { 2026: [8] }, valuedRange: [1997, 2026], share: null };
    const motivo = window.valueGapMotivo(gap, { currency: 'USD', correction: 'IPCA' });
    expect(window.deltaWhyNot({ y: 1997, v: 1 }, { y: 2026, v: null }, null, motivo))
      .toBe('sem valor em 2026 nesta convenção — o IPCA desse período ainda não entrou na base');
  });

  it('o euro sem correção antes de 1999', () => {
    const gap = { years: [1986, 1998], partial: [], months: {}, valuedRange: [1999, 2024], share: null };
    const motivo = window.valueGapMotivo(gap, { currency: 'EUR', correction: 'Nominal' });
    expect(motivo(1986)).toBe('o euro só existe desde 1999');
    expect(window.valueGapMotivo(gap, { currency: 'BRL', correction: 'Nominal' })(1986)).toBeNull();
  });

  it('um ano fora da lacuna, ou sem lacuna nenhuma, fica sem motivo — nunca inventado', () => {
    const motivo = window.valueGapMotivo(PAM_IPCA, { currency: 'BRL', correction: 'IPCA' });
    expect(motivo(1990)).toBeNull();
    expect(window.valueGapMotivo(null, { currency: 'BRL', correction: 'IPCA' })).toBeNull();
    // Without a reason, the refusal goes back to the v1.49.0 form.
    expect(window.deltaWhyNot(p1974, p2024, null, null)).toBe('sem valor em 1974 nesta convenção');
    // A year in the middle of the series that the correction does not explain (neither start nor end).
    const meio = { years: [1990], partial: [], months: {}, valuedRange: [1980, 2024], share: null };
    expect(window.valueGapMotivo(meio, { currency: 'BRL', correction: 'IPCA' })(1990)).toBeNull();
  });
});
