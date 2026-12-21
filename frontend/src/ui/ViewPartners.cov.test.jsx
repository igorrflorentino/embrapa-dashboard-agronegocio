// ViewPartners.cov.test.jsx — render coverage for the trading-partner ranking view
// (country/UF, COMEX/COMTRADE). ViewPartners branches on the active ranking metric:
// Capital (value — exp/imp split bars + top-3 concentration), Volume (weight —
// additive single bar), and Preço médio (price — a non-additive ratio → "faixa de
// preço" range KPI). The metric is a window.React.useState toggle that recomputes
// the ranking server-side, so we set window.React BEFORE importing the view (the
// prototype hooks-off-global convention) and stub every window.* dependency.

import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
// A nota e a calibração REAIS. O piso é aplicado no SERVIDOR (o corte top-N mora lá),
// então aqui o alvo é a outra metade da regra: a tela nomear quem ficou de fora, e
// anunciar o MESMO limiar que o servidor usou — a paridade entre os dois números é
// prendida por tests/test_partner_price_floor_parity.py.
import './seriesUtils.js';
import './MaterialityFloorNote.jsx';
import './MonetaryNotes.jsx';

// partnerData captures the metric it was asked for so we can prove the toggle
// drives a server-side recompute (a new partnerData call per metric).
let partnerDataCalls;
// The real fmtPct (data.js, loaded by vitest.setup.js), before stubGlobals swaps in a rounding one.
const REAL_FMT_PCT = window.fmtPct;

function stubGlobals(byMetric) {
  window.React = React;
  globalThis.React = React;
  window.partnerData = (db, summary, metric) => {
    partnerDataCalls.push(metric);
    return byMetric[metric] || byMetric.value;
  };
  window.bancoById = () => ({ scope: 'País', domain: 'Comércio exterior' });
  window.fmtPct = (x) => `${Math.round((x || 0) * 100)}%`;
  window.NotApplicableNote = ({ note }) => (note ? <div className="na">{note}</div> : null);
  window.LoadErrorNote = ({ error }) => (error ? <div className="load-err">{error}</div> : null);
  window.SectionHeader = ({ overline, title, action }) => (
    <div className="sh">
      <span className="sh-ov">{overline}</span>
      <span className="sh-title">{title}</span>
      <span className="sh-action">{action}</span>
    </div>
  );
  window.KpiCardSpark = ({ label, value, sub }) => (
    <div className="kpi" data-label={label}>
      <span className="kpi-value">{String(value)}</span>
      <span className="kpi-sub">{sub}</span>
    </div>
  );
}

let ViewPartners;

beforeEach(async () => {
  partnerDataCalls = [];
  window.React = React;
  globalThis.React = React;
  await import('./ViewPartners.jsx'); // registers window.ViewPartners
  ViewPartners = window.ViewPartners;
});

afterEach(() => cleanup());

// Three partner rankings keyed by metric. Value carries exp/imp split bars; weight is
// a plain additive measure; price is a non-additive US$/kg ratio.
const BY_METRIC = {
  value: {
    unit: 'US$',
    flowLabel: 'destino',
    notApplicable: 'Origem-UF não se aplica a um banco país-origem.',
    partners: [
      { name: 'China', value: 6000, exp: 5000, imp: 1000 }, // bi-scale (>=1000) → "bi"
      { name: 'EUA',   value: 3000, exp: 2500, imp: 500 },
      { name: 'Peru',  value: 1000, exp: 800,  imp: 200 },
      { name: 'Chile', value: 50,   exp: 50,   imp: 0 },     // <10 → 2-decimal "mi"
    ],
  },
  weight: {
    unit: 'US$',
    flowLabel: 'destino',
    notApplicable: null,
    partners: [
      { name: 'China', weight: 12.5 },
      { name: 'EUA',   weight: 8 },
      { name: 'Peru',  weight: 3 },
    ],
  },
  price: {
    unit: 'US$',
    flowLabel: 'destino',
    notApplicable: null,
    partners: [
      // pricedShare = quanto do comércio do parceiro sustenta o preço exibido. O
      // COMTRADE publica linhas com valor e sem peso, e o preço só existe onde as
      // duas metades existem — abaixo de 90% a tela nomeia o parceiro.
      { name: 'Suíça',  price: 42.5, pricedShare: 0.998 },  // cobre tudo → sem nota
      { name: 'Japão',  price: 18,   pricedShare: 0.547 },  // metade sem peso → nota
      { name: 'França', price: 6.25, pricedShare: 0.9 },    // NO limiar → sem nota
      { name: 'Outro',  price: null, pricedShare: null },   // sem base → nunca nomeado
    ],
  },
};

describe('ViewPartners — preço apoiado em parte do comércio', () => {
  // O preço divide valor por peso, e as duas metades têm de cobrir as MESMAS linhas.
  // Corrigido isso no SQL (v1.70.0), o número fica certo e MUDO: o preço da Suíça
  // descreve 99,8% do que ela comercia e o do Japão, 54,7% — e a tela mostrava os dois
  // do mesmo jeito. Exibir um valor calculado sobre um recorte sem dizer qual é
  // exatamente a filtragem invisível que o projeto proíbe.
  const abrir = () => {
    stubGlobals(BY_METRIC);
    const r = render(<ViewPartners summary={{}} conventions={{}} database="un_comtrade" />);
    fireEvent.click([...r.container.querySelectorAll('.seg-opt')].find(
      (b) => b.textContent === 'Preço médio'));
    return r;
  };

  it('nomeia o parceiro cujo preço se apoia em menos de 90% do comércio', () => {
    const { container } = abrir();
    expect(container.textContent).toContain('Preço apoiado em parte do comércio');
    expect(container.textContent).toContain('Japão');
  });

  it('não nomeia quem tem cobertura suficiente — nem quem está NO limiar', () => {
    const { container } = abrir();
    const nota = [...container.querySelectorAll('p.caption')].find(
      (e) => e.textContent.includes('Preço apoiado em parte'));
    expect(nota).toBeTruthy();
    expect(nota.textContent).not.toContain('Suíça');
    // 0,9 exato NÃO é "abaixo de 0,9": um limiar que engolisse o próprio valor
    // nomearia como ressalva o caso que ele define como aceitável.
    expect(nota.textContent).not.toContain('França');
  });

  it('cobertura AUSENTE não vira cobertura baixa', () => {
    // `c < 0.9` sozinho aceita null (null < 0.9 é true em JS), e a nota passaria a
    // afirmar "o preço deste parceiro cobre pouco" sobre quem não sabemos nada — a
    // ausência renderizada como afirmação, o defeito recorrente desta base.
    const { container } = abrir();
    const nota = [...container.querySelectorAll('p.caption')].find(
      (e) => e.textContent.includes('Preço apoiado em parte'));
    expect(nota.textContent).not.toContain('Outro');
  });

  it('lista longa RECOLHE — 19 nomes num parágrafo enterram a conclusão', () => {
    // O defeito que esta suíte não pegou na v1.70.0: a fixture tinha UM parceiro abaixo
    // do limiar, e um nome inline está certo. Medido em produção depois: no agrupamento
    // madeira a nota alcança 19 dos 30 parceiros exibidos — cinco linhas de nomes, com a
    // nota irmã que JÁ recolhe logo abaixo na mesma tela.
    const muitos = Array.from({ length: 19 }, (_, i) => ({
      name: `País ${i + 1}`, price: 10 - i * 0.1, pricedShare: 0.5 + i * 0.01,
    }));
    stubGlobals({ ...BY_METRIC, price: { ...BY_METRIC.price, partners: muitos } });
    const { container } = render(
      <ViewPartners summary={{}} conventions={{}} database="un_comtrade" />
    );
    fireEvent.click([...container.querySelectorAll('.seg-opt')].find(
      (b) => b.textContent === 'Preço médio'));
    const det = [...container.querySelectorAll('details')].find(
      (e) => e.parentElement.textContent.includes('Preço apoiado em parte'));
    expect(det, 'a nota de cobertura não recolheu').toBeTruthy();
    // A CONTAGEM e a regra ficam à vista, fora do <details>.
    expect(det.parentElement.querySelector('p').textContent).toContain('19 parceiros');
    // E nenhum nome se perde: recolher não é truncar.
    expect(det.textContent.match(/País \d+ /g)).toHaveLength(19);
    expect(container.textContent).not.toMatch(/e mais \d+/);
  });

  it('states the rule every price screen states, and a tiny share keeps a digit', () => {
    // The real fmtPct: the harness stub rounds to whole percentages. With it, the share below
    // 0,05% that Parceiros printed through fmtPct read "0,0%", a price standing on nothing.
    stubGlobals({ ...BY_METRIC, price: { ...BY_METRIC.price, partners: [
      ...BY_METRIC.price.partners, { name: 'Guam', price: 1.25, pricedShare: 0.0004 },
    ] } });
    window.fmtPct = REAL_FMT_PCT;
    const { container } = render(
      <ViewPartners summary={{}} conventions={{}} database="un_comtrade" />
    );
    fireEvent.click([...container.querySelectorAll('.seg-opt')].find(
      (b) => b.textContent === 'Preço médio'));
    const nota = [...container.querySelectorAll('p.caption')].find(
      (e) => e.textContent.startsWith('Preço apoiado em parte do comércio'));
    expect(nota.textContent).toBe(
      'Preço apoiado em parte do comércio: Japão (54,7%), Guam (0,04%). No comércio desses '
      + 'parceiros, o país declarante registrou parte das transações sem quantidade. Um preço só '
      + 'pode ser calculado onde valor e peso existem juntos, e a porcentagem é quanto do comércio '
      + 'de cada um sustenta o preço exibido. O restante entra no ranking de Capital, onde o valor '
      + 'é o próprio dado.');
    expect(nota.querySelector('em').textContent).toBe('sem');
  });

  it('a nota só existe no ranking de PREÇO', () => {
    // Capital e Volume são aditivos: a soma cobre tudo o que o parceiro comercia, e
    // não há parte de fora para enunciar.
    stubGlobals(BY_METRIC);
    const { container } = render(
      <ViewPartners summary={{}} conventions={{}} database="un_comtrade" />
    );
    expect(container.textContent).not.toContain('Preço apoiado em parte do comércio');
  });
});

describe('ViewPartners — smoke + metric-toggle branches', () => {
  it('renders the default Capital ranking with exp/imp bars + top-3 concentration', () => {
    stubGlobals(BY_METRIC);
    const { container } = render(
      <ViewPartners summary={{}} conventions={{}} database="mdic_comex" />
    );
    // Honest country-origin note.
    expect(container.textContent).toContain('Origem-UF não se aplica');
    // Largest destino = China, formatted bi-scale (6000 → 6,0 bi).
    const top = container.querySelector('.kpi[data-label="Maior destino"] .kpi-value');
    expect(top.textContent).toBe('China');
    // Partners mapped = 4.
    const mapped = container.querySelector('.kpi[data-label="Parceiros mapeados"] .kpi-value');
    expect(mapped.textContent).toBe('4');
    // Additive metric → top-3 concentration KPI.
    expect(container.querySelector('.kpi[data-label="Concentração nos 3 maiores"]')).toBeTruthy();
    expect(container.querySelector('.kpi[data-label="Faixa de preço"]')).toBeFalsy();
    // Value metric → exp + imp split bars + the legend.
    expect(container.querySelectorAll('.ptn-bar.exp').length).toBe(4);
    expect(container.querySelectorAll('.ptn-bar.imp').length).toBe(4);
    expect(container.querySelector('.ptn-legend')).toBeTruthy();
    // Four ranked rows, numbered #1..#4.
    expect(container.querySelectorAll('.ptn-row').length).toBe(4);
    expect(container.querySelector('.ptn-rank').textContent).toBe('#1');
  });

  it('switching to Volume recomputes server-side and renders a single additive bar', () => {
    stubGlobals(BY_METRIC);
    const { container } = render(
      <ViewPartners summary={{}} conventions={{}} database="mdic_comex" />
    );
    const volBtn = [...container.querySelectorAll('.seg-opt')].find((b) => b.textContent === 'Volume');
    expect(volBtn).toBeTruthy();
    fireEvent.click(volBtn);
    // The toggle triggered a fresh partnerData('weight') call (server-side re-sort).
    expect(partnerDataCalls).toContain('weight');
    // Volume is additive → still the top-3 concentration KPI, sub now "volume total".
    const kpi3 = container.querySelector('.kpi[data-label="Concentração nos 3 maiores"]');
    expect(kpi3).toBeTruthy();
    expect(kpi3.querySelector('.kpi-sub').textContent).toContain('volume');
    // Weight metric → single (non-exp/imp) bars, no exp/imp split, no value legend.
    expect(container.querySelectorAll('.ptn-bar.imp').length).toBe(0);
    expect(container.querySelector('.ptn-legend')).toBeFalsy();
    // 3 partners in the weight ranking.
    expect(container.querySelectorAll('.ptn-row').length).toBe(3);
  });

  it('um parceiro sem peso líquido mostra "—" no Volume, não "0 t" (v1.93.3)', () => {
    // COMTRADE tem 79 mil linhas com valor e sem peso. `_nf((v || 0) * 1000)` dizia que
    // o parceiro não embarcou nada, quando ele só não declarou quanto.
    stubGlobals({
      ...BY_METRIC,
      weight: { ...BY_METRIC.weight, partners: [
        { name: 'China', weight: 12.5 }, { name: 'Guam', weight: null },
      ] },
    });
    const { container } = render(
      <ViewPartners summary={{}} conventions={{}} database="un_comtrade" />
    );
    fireEvent.click([...container.querySelectorAll('.seg-opt')].find((b) => b.textContent === 'Volume'));
    const guam = [...container.querySelectorAll('.ptn-row')].find((r) => r.textContent.includes('Guam'));
    expect(guam).toBeTruthy();
    expect(guam.textContent).toContain('—');
    expect(guam.textContent).not.toMatch(/0 t/);
  });

  it('shows a LoadErrorNote when the partnerData fetch failed (not a false "0 parceiros")', () => {
    stubGlobals(BY_METRIC);
    // A settled fetch failure surfaces loadError on the shell (resource.errorOf → producers).
    window.partnerData = () => ({ partners: [], flowLabel: 'Parceiro', unit: 'US$', loadError: 'HTTP 500' });
    const { container } = render(
      <ViewPartners summary={{}} conventions={{}} database="mdic_comex" />
    );
    expect(container.querySelector('.load-err')).toBeTruthy();
  });

  it('switching to Preço médio shows the non-additive faixa-de-preço range KPI', () => {
    stubGlobals(BY_METRIC);
    const { container } = render(
      <ViewPartners summary={{}} conventions={{}} database="mdic_comex" />
    );
    const priceBtn = [...container.querySelectorAll('.seg-opt')].find((b) => b.textContent === 'Preço médio');
    fireEvent.click(priceBtn);
    expect(partnerDataCalls).toContain('price');
    // Non-additive → faixa de preço KPI, not top-3 concentration.
    expect(container.querySelector('.kpi[data-label="Faixa de preço"]')).toBeTruthy();
    expect(container.querySelector('.kpi[data-label="Concentração nos 3 maiores"]')).toBeFalsy();
    // Range value spans min–max over the positive prices: 6,25–42,50/kg.
    const faixa = container.querySelector('.kpi[data-label="Faixa de preço"] .kpi-value');
    expect(faixa.textContent).toContain('6,25');
    expect(faixa.textContent).toContain('42,50');
    // The null-price partner renders '—' for its measure.
    const vals = [...container.querySelectorAll('.ptn-val')].map((e) => e.textContent);
    expect(vals).toContain('—');
  });

  it('renders the empty faixa-de-preço KPI gracefully when there are no partners', () => {
    stubGlobals({
      ...BY_METRIC,
      price: { unit: 'US$', flowLabel: 'destino', notApplicable: null, partners: [] },
    });
    const { container } = render(
      <ViewPartners summary={{}} conventions={{}} database="comtrade" />
    );
    const priceBtn = [...container.querySelectorAll('.seg-opt')].find((b) => b.textContent === 'Preço médio');
    fireEvent.click(priceBtn);
    // No partners → faixa value falls back to '—', "Maior destino" is '—', no rows.
    const faixa = container.querySelector('.kpi[data-label="Faixa de preço"] .kpi-value');
    expect(faixa.textContent).toBe('—');
    const top = container.querySelector('.kpi[data-label="Maior destino"] .kpi-value');
    expect(top.textContent).toBe('—');
    expect(container.querySelectorAll('.ptn-row').length).toBe(0);
  });
});

describe('ViewPartners — o piso de materialidade do preço médio', () => {
  beforeEach(() => { partnerDataCalls = []; });
  afterEach(() => cleanup());

  // ÂNCORA EXTERNA: o que o servidor devolve depois do piso, medido em produção
  // 2026-09-07 sobre o COMEX. O topo era o Lesoto com 1 kg — US$ 11,00 de comércio em
  // toda a história — e `belowFloor` é o que a tela precisa para NOMEAR quem saiu.
  const COM_PISO = {
    unit: 'US$',
    flowLabel: 'destino',
    notApplicable: null,
    partners: [
      { name: 'Estônia', price: 2.2, weight: 3.604334, value: 7.93 },
      { name: 'Belarus', price: 1.99, weight: 1.279349, value: 2.55 },
    ],
    belowFloor: [
      { name: 'Mônaco', price: 8.22, weight: 0.001522, value: 0.0125 },
      { name: 'Nauru', price: 3.09, weight: 0.0006, value: 0.0019 },
      { name: 'Lesoto', price: 11.0, weight: 0.000001, value: 0.000011 },
    ],
  };

  function renderPreco(over = {}) {
    stubGlobals({ value: COM_PISO, weight: COM_PISO, price: { ...COM_PISO, ...over } });
    const { container } = render(
      <ViewPartners summary={{}} conventions={{}} database="comex" />
    );
    const btn = [...container.querySelectorAll('.seg-opt')].find((b) => b.textContent === 'Preço médio');
    fireEvent.click(btn);
    return container;
  }

  it('o topo passa a ser o mercado de nicho REAL, não o de 1 kg', () => {
    const container = renderPreco();
    const top = container.querySelector('.kpi[data-label="Maior destino"] .kpi-value');
    expect(top.textContent).toBe('Estônia');
    const nomes = [...container.querySelectorAll('.ptn-name')].map((e) => e.textContent);
    expect(nomes).not.toContain('Lesoto');
  });

  it('a tela NOMEIA quem o piso tirou, com o comércio de cada um', () => {
    // Sem isto o piso vira filtragem invisível: o Lesoto sumiria da tela sem que
    // ninguém pudesse saber que ele existiu, nem por que saiu.
    const container = renderPreco();
    expect(container.textContent).toContain('Fora do ranking de preço');
    expect(container.textContent).toContain('Lesoto (1 kg)');
    expect(container.textContent).toContain('Mônaco (1.522 kg)');
    // Em toneladas isso virava "2 t" — o arredondamento apagava justamente a
    // informação pela qual Mônaco saiu do ranking.
    expect(container.textContent).not.toContain('Mônaco (2 t)');
    // E diz que eles continuam existindo nos outros dois rankings, onde o peso deles
    // é o próprio dado — a exclusão é do PREÇO, não do parceiro.
    expect(container.textContent).toContain('Capital e Volume');
  });

  it('anuncia o MESMO limiar que o servidor aplicou', () => {
    // 0,1 mil t = 100 t: o número tem de casar com serializers._PARTNER_PRICE_FLOOR
    // (test_partner_price_floor_parity.py prende a conversão de unidade).
    const container = renderPreco();
    expect(window.PARTNER_PRICE_FLOOR.minAbs).toBe(0.1);
    expect(container.textContent).toContain('100.000 kg no total');
    // E o limiar relativo não pode sumir no arredondamento: 0,001% com duas casas
    // vira "0,00%", que se lê como uma regra que não exclui ninguém.
    expect(container.textContent).toContain('0,001% do peso do recorte');
    expect(container.textContent).not.toContain('0,00% do peso');
  });

  it('sem belowFloor a nota não aparece (nada foi tirado, nada a declarar)', () => {
    const container = renderPreco({ belowFloor: [] });
    expect(container.textContent).not.toContain('Fora do ranking de preço');
  });
});

describe('ViewPartners — a moeda é a que o servidor somou', () => {
  // Até a v1.77.0 o ranking somava sempre US$ nominal sob uma faixa de convenções que
  // dizia "IPCA", e o preço médio e a faixa de preço tinham "US$" escrito à mão — então
  // mesmo com o servidor certo a tela continuaria afirmando dólar.
  const EM_REAIS = {
    unit: 'R$',
    valueLabel: 'Valor real (IPCA) — R$ · FOB',
    flowLabel: 'destino',
    notApplicable: null,
    partners: [
      { name: 'Peru',    value: 400, exp: 400, imp: 0, weight: 30, price: 13.3 },
      { name: 'Bolívia', value: 250, exp: 250, imp: 0, weight: 80, price: 3.1 },
    ],
  };
  const abrir = () => {
    stubGlobals({ value: EM_REAIS, weight: EM_REAIS, price: EM_REAIS });
    return render(<ViewPartners summary={{}} conventions={{}} database="mdic_comex" />).container;
  };
  const clicar = (c, label) =>
    fireEvent.click([...c.querySelectorAll('.seg-opt')].find((b) => b.textContent === label));
  const valores = (c) => [...c.querySelectorAll('.ptn-val')].map((e) => e.textContent);

  it('Capital, preço e faixa de preço usam `unit`, nunca um US$ fixo', () => {
    const container = abrir();
    expect(valores(container)[0]).toBe('R$ 400 mi');
    clicar(container, 'Preço médio');
    expect(valores(container)[0]).toBe('R$ 13,30/kg');
    const faixa = container.querySelector('.kpi[data-label="Faixa de preço"] .kpi-value');
    expect(faixa.textContent).toBe('R$ 3,10–13,30/kg');
  });

  it('a convenção aparece acima do ranking — e some no Volume, que não tem moeda', () => {
    const container = abrir();
    expect(container.querySelector('.ptn-valuation').textContent)
      .toBe('Valor real (IPCA) — R$ · FOB');
    clicar(container, 'Volume');
    expect(container.querySelector('.ptn-valuation')).toBeFalsy();
  });

  it('diz quais anos cada total soma (v1.105.0)', async () => {
    // Cada parceiro é UM número sobre muitos anos, e a tela dizia a moeda e a correção mas
    // não o período. `sumRange` vem do servidor: os anos com valor na convenção.
    await import('./MonetaryNotes.jsx'); // window.periodoDaSoma
    const comPeriodo = {
      ...EM_REAIS,
      valueLabel: 'Valor real (IPCA) — R$ · FOB · a preços de outubro de 2026',
      sumRange: [1997, 2026],
    };
    stubGlobals({ value: comPeriodo, weight: comPeriodo, price: comPeriodo });
    const { container } = render(<ViewPartners summary={{}} conventions={{}} database="mdic_comex" />);
    expect(container.querySelector('.ptn-valuation').textContent)
      .toBe('Valor real (IPCA) — R$ · FOB · a preços de outubro de 2026 · soma de 1997 a 2026');
  });
});

describe('ViewPartners — a convenção que não alcança parte da janela', () => {
  // € sem correção só existe desde 1999 e o COMEX começa em 1997 (v1.78.0): a soma cobria
  // 1999–2026 sob um período que dizia 1997–2026, e um parceiro só daqueles anos saía como
  // "€ 0,00 mi".
  const COM_LACUNA = {
    unit: '€',
    valueLabel: 'Valor nominal — € · FOB',
    valueGap: { years: [1997, 1998], share: 0.0054 },
    flowLabel: 'destino',
    notApplicable: null,
    partners: [
      { name: 'Peru',   value: 67.75, exp: 67.75, imp: 0, weight: 26,    price: 2.6 },
      { name: 'Antigo', value: null,  exp: 0,     imp: 0, weight: 0.005, price: null },
    ],
  };
  const abrir = () => {
    stubGlobals({ value: COM_LACUNA, weight: COM_LACUNA, price: COM_LACUNA });
    window.fmtPct = (n, d = 1) => (n * 100).toFixed(d).replace('.', ',') + '%';
    return render(<ViewPartners summary={{}} conventions={{}} database="mdic_comex" />).container;
  };

  it('a tela nomeia os anos fora da soma, e quanto comércio eles são', () => {
    const nota = abrir().querySelector('.value-gap-note').textContent;
    expect(nota).toContain('Sem valor nesta convenção em 1997–1998');
    expect(nota).toContain('0,5% do comércio do recorte');
  });

  it('o parceiro sem valor na convenção mostra "—", nunca "0,00 mi"', () => {
    const vals = [...abrir().querySelectorAll('.ptn-val')].map((e) => e.textContent);
    expect(vals).toEqual(['€ 68 mi', '—']);
  });

  it('no Volume a nota some — o peso não depende da moeda', () => {
    const c = abrir();
    fireEvent.click([...c.querySelectorAll('.seg-opt')].find((b) => b.textContent === 'Volume'));
    expect(c.querySelector('.value-gap-note')).toBeFalsy();
  });
});
