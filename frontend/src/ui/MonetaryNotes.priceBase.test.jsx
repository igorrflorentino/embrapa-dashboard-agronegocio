// MonetaryNotes.priceBase.test.jsx — the base month on the screen (v1.105.0).
//
// A corrected value is at the prices of ONE month — the latest of the index when the analytical
// base was built —, and that month moves with every build that brings a new index. These
// helpers write that month (and the period of a sum over several years) and warn when two
// readings of the same screen arrived at different months. What they must never do: guess a
// month, pick one of two, or state a period that includes years with no value.

import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';

beforeAll(async () => {
  await import('./MonetaryNotes.jsx');
});

afterEach(() => {
  cleanup();
  delete window.dataStore;
});

const IPCA_BRL = { currency: 'BRL', correction: 'IPCA' };
const OUTUBRO = { column: 'val_real_ipca_brl', month: '2026-10', fxDate: null };

describe('mesBase / precosDe — o mês por extenso, ou a frase que não o nomeia', () => {
  it('nomeia o mês em português', () => {
    expect(window.mesBase(OUTUBRO)).toBe('outubro de 2026');
    expect(window.mesBase({ month: '2026-01' })).toBe('janeiro de 2026');
    expect(window.mesBase({ month: '2025-12' })).toBe('dezembro de 2025');
    expect(window.precosDe(OUTUBRO)).toBe('a preços de outubro de 2026');
  });

  it('sem base, ou com uma que não é um mês, não adivinha', () => {
    for (const pb of [null, undefined, {}, { month: null }, { month: '2026-13' }, { month: '2026-00' }, { month: 'outubro' }]) {
      expect(window.mesBase(pb)).toBeNull();
      expect(window.precosDe(pb)).toBe('a preços do mês mais recente do índice');
    }
  });
});

describe('cambioDe — o dia de PTAX de uma coluna cruzada', () => {
  it('escreve a data no formato brasileiro', () => {
    expect(window.cambioDe({ ...OUTUBRO, fxDate: '2026-11-14' })).toBe('ao câmbio de 14/11/2026');
  });

  it('sem o dia, não inventa um', () => {
    expect(window.cambioDe(OUTUBRO)).toBe('ao câmbio mais recente');
    expect(window.cambioDe(null)).toBe('ao câmbio mais recente');
  });
});

describe('periodoDaSoma — os anos que uma soma soma', () => {
  it('um ano, ou o primeiro e o último', () => {
    expect(window.periodoDaSoma([2024, 2024])).toBe('soma de 2024');
    expect(window.periodoDaSoma([1997, 2026])).toBe('soma de 1997 a 2026');
    expect(window.periodoDaSoma(['1997', '2026'])).toBe('soma de 1997 a 2026');
  });

  it('sem período conhecido, nada — nunca "soma de null"', () => {
    for (const r of [null, undefined, [], [2024], [null, 2024], [2024, undefined], 'x']) {
      expect(window.periodoDaSoma(r)).toBeNull();
    }
  });
});

describe('faixaComValor — o período sai das linhas somadas, não da janela pedida', () => {
  const linhas = [
    { year: 2018, value: null },   // the correction does not reach it: outside the sum
    { year: 2019, value: 0 },      // present zero: it is a measurement, it counts
    { year: 2020, value: 5 },
    { year: 2021, value: NaN },
    { year: 2022, value: 7 },      // fora da janela
  ];

  it('o primeiro e o último ano COM valor dentro da janela', () => {
    expect(window.faixaComValor(linhas, 'year', 'value', 2018, 2021)).toEqual([2019, 2020]);
    expect(window.faixaComValor(linhas, 'year', 'value')).toEqual([2019, 2022]);
  });

  it('sem nenhum ano com valor, null', () => {
    expect(window.faixaComValor(linhas, 'year', 'value', 2018, 2018)).toBeNull();
    expect(window.faixaComValor([], 'year', 'value')).toBeNull();
    expect(window.faixaComValor(null, 'year', 'value')).toBeNull();
    // An absent year does not become year 0 (Number(null) === 0).
    expect(window.faixaComValor([{ year: null, value: 1 }], 'year', 'value')).toBeNull();
  });
});

describe('valueColumnFor — a coluna corrigida que a convenção pede', () => {
  it('índice e moeda, inclusive as colunas cruzadas', () => {
    expect(window.valueColumnFor(IPCA_BRL)).toBe('val_real_ipca_brl');
    expect(window.valueColumnFor({ currency: 'USD', correction: 'CPI' })).toBe('val_real_cpi_usd');
    expect(window.valueColumnFor({ currency: 'USD', correction: 'IPCA' })).toBe('val_real_ipca_usd');
    expect(window.valueColumnFor({ currency: 'EUR', correction: 'HICP' })).toBe('val_real_hicp_eur');
  });

  it('nominal (a preços do próprio ano) e o desconhecido não têm mês-base', () => {
    expect(window.valueColumnFor({ currency: 'BRL', correction: 'Nominal' })).toBeNull();
    expect(window.valueColumnFor({ currency: 'XYZ', correction: 'IPCA' })).toBeNull();
    expect(window.valueColumnFor(null)).toBeNull();
  });
});

describe('PriceBaseSkewNote — duas leituras, dois meses', () => {
  const snapshotEm = (pb) => {
    window.dataStore = { get: () => ({ priceBase: pb }), conv: () => IPCA_BRL };
  };
  const nota = (props) => render(
    <window.PriceBaseSkewNote database="ibge_pevs" conventions={IPCA_BRL} {...props} />,
  ).container.textContent;

  it('com um mês só, ou nenhum, não diz nada', () => {
    snapshotEm(OUTUBRO);
    expect(nota({ bases: [{ month: '2026-10' }, null] })).toBe('');
    expect(nota({ bases: [] })).toBe('');
  });

  it('nomeia os meses em ordem de data, não na ordem em que as leituras chegaram', () => {
    snapshotEm({ ...OUTUBRO, month: '2026-11' });
    expect(nota({ bases: [{ month: '2026-09' }, { month: '2026-10' }] }))
      .toContain('a preços de meses diferentes: setembro de 2026, outubro de 2026 e novembro de 2026.');
  });

  it('a base de um snapshot de OUTRA convenção não entra na conta', () => {
    snapshotEm({ ...OUTUBRO, column: 'val_real_igpm_brl', month: '2026-11' });
    expect(nota({ bases: [{ month: '2026-10' }] })).toBe('');
  });

  it('não repete o aviso que outra nota da mesma tela já dá', () => {
    snapshotEm(OUTUBRO);
    // The other note (snapshot × September) is already on the screen: this one stays silent.
    expect(nota({ bases: [{ month: '2026-11' }], jaComparadas: [{ month: '2026-09' }] })).toBe('');
    // A outra calada (tudo em outubro): as bases dela entram na conta desta.
    expect(nota({ bases: [{ month: '2026-11' }], jaComparadas: [{ month: '2026-10' }] }))
      .toContain('outubro de 2026 e novembro de 2026');
  });
});

// ── What the value of a Cruzamento series is (v1.108.42) ──────────────────────────────────
// The Cruzamento does not follow the strip: the server fixes each series' convention and says the column it
// read (`valueColumn`). The sentences come from it, and from nothing else: a null `priceBase` alone is both that
// of a nominal series and of a corrected one whose tables do not yet have the month columns.
describe('convencaoDaColuna — o inverso de valueColumnFor', () => {
  beforeAll(async () => {
    await import('./data.js');
    await import('./bancos.js');
    await import('./MetricConventions.jsx');   // window.CORRECTIONS
  });

  it('volta à convenção de toda coluna corrigida que a faixa pode pedir', () => {
    const pares = [];
    for (const { id: correction } of window.CORRECTIONS) {
      for (const currency of ['BRL', 'USD', 'EUR']) {
        const coluna = window.valueColumnFor({ currency, correction });
        if (coluna) pares.push([coluna, window.convencaoDaColuna(coluna), { currency, correction }]);
      }
    }
    // 5 indices × 3 currencies, the crossed columns included (the BFF still serves them by URL).
    expect(pares).toHaveLength(15);
    for (const [coluna, volta, ida] of pares) expect(volta, coluna).toEqual(ida);
  });

  it('o que não é uma coluna corrigida não vira convenção', () => {
    for (const c of ['val_yearfx_usd', 'val_yearfx_brl', 'val_real_xyz_brl', 'val_real_ipca_jpy',
      'val_real_ipca', 'xval_real_ipca_brl', 'val_real_ipca_brl_x', '', null, undefined, 42]) {
      expect(window.convencaoDaColuna(c), String(c)).toBeNull();
    }
  });
});

describe('serieNominal / correcaoDaSerie — a frase sai da coluna que o servidor leu', () => {
  it('a série corrigida diz o índice e o mês', () => {
    expect(window.correcaoDaSerie({ valueColumn: 'val_real_ipca_brl', priceBase: OUTUBRO }))
      .toBe('corrigido pelo IPCA, a preços de outubro de 2026');
    expect(window.correcaoDaSerie({ valueColumn: 'val_real_igpdi_brl', priceBase: { ...OUTUBRO, column: 'val_real_igpdi_brl' } }))
      .toBe('corrigido pelo IGP-DI, a preços de outubro de 2026');
  });

  it('corrigida, sem o mês (tabelas sem as colunas de base): o índice, nunca um mês adivinhado', () => {
    expect(window.correcaoDaSerie({ valueColumn: 'val_real_ipca_brl', priceBase: null }))
      .toBe('corrigido pelo IPCA, a preços do mês mais recente do índice');
  });

  it('a moeda declarada é nominal — e só quando o servidor diz a coluna', () => {
    const declarada = { valueColumn: 'val_yearfx_usd', priceBase: null };
    expect(window.serieNominal(declarada)).toBe(true);
    expect(window.correcaoDaSerie(declarada)).toBe('valores nominais');
    // With no column, a null priceBase is not enough to call it nominal: it would be the
    // reference error in reverse, over a corrected series served without the base columns.
    expect(window.serieNominal({ priceBase: null })).toBe(false);
    expect(window.correcaoDaSerie({ priceBase: null })).toBeNull();
  });

  it('um servidor anterior à coluna: a base, quando há, ainda diz o índice', () => {
    expect(window.correcaoDaSerie({ priceBase: OUTUBRO })).toBe('corrigido pelo IPCA, a preços de outubro de 2026');
    // A column base that is not recognised says only the month.
    expect(window.correcaoDaSerie({ priceBase: { ...OUTUBRO, column: 'val_outra' } })).toBe('a preços de outubro de 2026');
  });

  it('uma quantidade, uma série a caminho, ou nada: nenhuma frase', () => {
    expect(window.correcaoDaSerie({ valueColumn: null, priceBase: null })).toBeNull();
    expect(window.correcaoDaSerie({ loading: true, valueColumn: 'val_yearfx_usd' })).toBeNull();
    expect(window.correcaoDaSerie({ loading: true, valueColumn: 'val_real_ipca_brl', priceBase: OUTUBRO })).toBeNull();
    expect(window.correcaoDaSerie(null)).toBeNull();
    expect(window.serieNominal(null)).toBe(false);
  });
});
