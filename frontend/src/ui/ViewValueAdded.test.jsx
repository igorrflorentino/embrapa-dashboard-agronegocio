// ViewValueAdded.test.jsx — o preço por nível de industrialização (v1.108.40).
//
// O preço de cada nível divide o valor e o peso dos MESMOS embarques, e a parte do valor que o
// sustenta (`pricedShare`) viaja com o ponto. Abaixo de window.PRICED_SHARE_MIN a tela nomeia o
// nível e o ano, como "Preço: porteira vs. FOB" já fazia. Nenhum embarque do COMEX tem valor sem
// peso hoje, então a nota não aparece na produção: estes testes prendem a regra para o dia em
// que aparecer. Um nível sem embarque no ano não tem preço (null, uma lacuna na linha), e a
// tela o entrega ao gráfico assim, sem trocar por US$ 0/kg.
//
// Contraprova: contra o ViewCuratedAnalyses.jsx do main (40edbe3) o primeiro teste falha,
// porque a nota não existe.

import * as React from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
// A nota REAL (window.NominalSeriesNote) que o gráfico de valor desenha.
import './MonetaryNotes.jsx';

const capturado = {};

function stubs() {
  window.LoadErrorNote = ({ error }) => (error ? <div className="load-err">{error}</div> : null);
  window.SectionHeader = ({ overline, title, action }) => (
    <div className="sh">
      <span className="sh-overline">{overline}</span>
      <span className="sh-title">{title}</span>
      <span className="sh-action">{action}</span>
    </div>
  );
  window.KpiCardSpark = ({ label, value, sub }) => (
    <div className="kpi" data-label={label}>
      <span className="kpi-value">{value}</span>
      <span className="kpi-sub">{sub}</span>
    </div>
  );
  window.StackedArea = () => <div className="stacked-area" />;
  window.MultiLineChart = ({ series }) => {
    capturado.preco = series;
    return <div className="multiline" />;
  };
  window.UfScopePicker = () => null;
  window.ENRICH_LEVELS = [
    { id: 'commodity_pura', label: 'Commodity Pura', color: 'var(--viz-3)' },
    { id: 'manufaturado_industrial', label: 'Manufaturado Industrial', color: 'var(--viz-1)' },
  ];
  window.ENRICH_GROUPS = [];
  window.enrichment = { subscribe: () => () => {} };
  window.fmtPct = (n, d = 1) => (n == null ? '—' : (n * 100).toFixed(d).replace('.', ',') + '%');
}

beforeAll(async () => {
  // ViewCuratedAnalyses liga numBR/pctBR e o React na CARGA do módulo.
  globalThis.React = React;
  window.React = React;
  window.numBR = (v, d = 0) => (v == null ? '—' : Number(v).toFixed(d));
  window.pctBR = (v) => (v == null ? '—' : `${Number(v).toFixed(1)}%`);
  await import('./ViewCuratedAnalyses.jsx');
});

beforeEach(() => {
  stubs();
  delete capturado.preco;
});

afterEach(() => cleanup());

const NIVEIS = ['commodity_pura', 'manufaturado_industrial'];

function analise(precos) {
  const anos = [2019, 2020, 2021];
  return {
    preview: false,
    years: anos,
    levels: NIVEIS,
    series: anos.map((y) => ({ y, levels: {}, totalV: 1, totalW: 1 })),
    byLevel: Object.fromEntries(NIVEIS.map((id) => [id, anos.map((y) => ({ y, v: 1 }))])),
    byLevelWeight: Object.fromEntries(NIVEIS.map((id) => [id, anos.map((y) => ({ y, v: 1 }))])),
    byLevelPrice: precos,
    premium: 3.3,
    predominant: { level: 'commodity_pura', shareV: 60 },
    nCodes: 4,
  };
}

function nota(container) {
  return [...container.querySelectorAll('p.caption')]
    .map((p) => p.textContent)
    .find((t) => t.startsWith('Preço apoiado em parte do valor')) ?? null;
}

describe('ViewValueAdded · o preço por nível', () => {
  it('nomeia o nível e o ano cujo preço se apoia em menos de 90% do valor', () => {
    window.valueAddedAnalysis = () => analise({
      commodity_pura: [
        { y: 2019, v: 0.1, pricedShare: 1 },
        { y: 2020, v: 0.11, pricedShare: 0.72 },
        { y: 2021, v: 0.12, pricedShare: 0.9 },
      ],
      manufaturado_industrial: [
        { y: 2019, v: 0.3, pricedShare: 0.5 },
        { y: 2020, v: 0.36, pricedShare: 0.85 },
        { y: 2021, v: 0.4, pricedShare: 0.95 },
      ],
    });
    const { container } = render(<window.ViewValueAdded />);
    expect(nota(container)).toBe(
      'Preço apoiado em parte do valor: 2019 (Manufaturado Industrial 50,0%), '
      + '2020 (Commodity Pura 72,0% · Manufaturado Industrial 85,0%). '
      + 'Nesses anos, parte do valor exportado no nível está em embarques sem peso líquido. Um '
      + 'preço só pode ser calculado onde valor e peso existem juntos, e a porcentagem é quanto '
      + 'do valor do nível no ano sustenta o preço exibido.',
    );
  });

  it('não nomeia um ano sem preço, nem uma parcela desconhecida', () => {
    window.valueAddedAnalysis = () => analise({
      // Sem embarque em 2019: não há preço, e a parcela ao lado dele não qualifica nada.
      commodity_pura: [
        { y: 2019, v: null, pricedShare: 0.4 },
        { y: 2020, v: 0.11, pricedShare: 1 },
        { y: 2021, v: 0.12, pricedShare: 0.99 },
      ],
      // Um payload de antes da v1.108.40 não traz a parcela: `undefined < 0.9` não é "baixa".
      manufaturado_industrial: [
        { y: 2019, v: 0.3 }, { y: 2020, v: 0.36 }, { y: 2021, v: 0.4 },
      ],
    });
    const { container } = render(<window.ViewValueAdded />);
    expect(nota(container)).toBeNull();
  });

  it('entrega ao gráfico o ano sem embarque como lacuna, não como US$ 0/kg', () => {
    window.valueAddedAnalysis = () => analise({
      commodity_pura: [
        { y: 2019, v: 0.1, pricedShare: 1 },
        { y: 2020, v: 0.11, pricedShare: 1 },
        { y: 2021, v: 0.12, pricedShare: 1 },
      ],
      manufaturado_industrial: [
        { y: 2019, v: null, pricedShare: null },
        { y: 2020, v: 0.36, pricedShare: 1 },
        { y: 2021, v: 0.4, pricedShare: 1 },
      ],
    });
    render(<window.ViewValueAdded />);
    const linha = capturado.preco.find((s) => s.name === 'Manufaturado Industrial');
    expect(linha.data.map((p) => p.v)).toEqual([null, 0.36, 0.4]);
  });
});

// COMEX's single zero rule (data contract §3.9): a year of the classified codes' period with no
// export of any level is a point with every level at 0. The indicators read the latest year WITH
// exports, and the card names that year, never the zero after it.
describe('ViewValueAdded · o ano dos indicadores', () => {
  it('names the latest year with exports, not a year of zeros after it', () => {
    const nivel = { commodity_pura: { v: 1, w: 1, price: 1 } };
    window.valueAddedAnalysis = () => ({
      ...analise({}),
      series: [
        { y: 2019, levels: nivel, totalV: 1, totalW: 1 },
        { y: 2020, levels: nivel, totalV: 1, totalW: 1 },
        { y: 2021, levels: {}, totalV: 0, totalW: 0 },
      ],
    });
    const { container } = render(<window.ViewValueAdded />);
    const sub = container.querySelector('[data-label="Nível predominante"] .kpi-sub').textContent;
    expect(sub).toMatch(/do valor em 2020$/);
  });
});
