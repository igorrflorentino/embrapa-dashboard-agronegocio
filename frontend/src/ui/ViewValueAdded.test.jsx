// ViewValueAdded.test.jsx — the price per level of industrialization (v1.108.40).
//
// The price of each level divides the value and the weight of the SAME shipments, and the part of the value that
// backs it (`pricedShare`) travels with the point. Below window.PRICED_SHARE_MIN the screen names the
// level and the year, as "Preço: porteira vs. FOB" already did. No COMEX shipment has a value with no
// weight today, so the note does not appear in production: these tests pin the rule for the day it
// does. A level with no shipment in the year has no price (null, a gap in the line), and the
// screen hands it to the chart that way, without swapping in US$ 0/kg.
//
// Counter-proof: against main's ViewCuratedAnalyses.jsx (40edbe3) the first test fails,
// because the note does not exist.

import * as React from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
// The REAL note (window.NominalSeriesNote) that the value chart draws.
import './MonetaryNotes.jsx';
// The REAL resource cache, which the real enrichment store reads the worklist through (v1.108.64).
import { invalidate } from '../data/resource';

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
  window.StackedArea = (props) => {
    (capturado.areas = capturado.areas || []).push(props);
    return <div className="stacked-area" />;
  };
  window.MultiLineChart = ({ series, xLabelAlias }) => {
    capturado.preco = series;
    capturado.precoAlias = xLabelAlias;
    return <div className="multiline" />;
  };
  window.UfScopePicker = () => null;
  window.ENRICH_LEVELS = [
    { id: 'commodity_pura', label: 'Commodity Pura', color: 'var(--viz-3)' },
    { id: 'manufaturado_industrial', label: 'Manufaturado Industrial', color: 'var(--viz-1)' },
  ];
  window.ENRICH_GROUPS = [];
  // The view reads the worklist on every render since v1.108.64 (it fills the chips).
  window.enrichment = { subscribe: () => () => {}, worklist: () => [] };
  window.fmtPct = (n, d = 1) => (n == null ? '—' : (n * 100).toFixed(d).replace('.', ',') + '%');
}

beforeAll(async () => {
  // ViewCuratedAnalyses binds numBR/pctBR and React at module LOAD.
  globalThis.React = React;
  window.React = React;
  window.numBR = (v, d = 0) => (v == null ? '—' : Number(v).toFixed(d));
  window.pctBR = (v) => (v == null ? '—' : `${Number(v).toFixed(1)}%`);
  await import('./ViewCuratedAnalyses.jsx');
});

beforeEach(() => {
  stubs();
  delete capturado.preco;
  delete capturado.precoAlias;
  delete capturado.areas;
  delete window.dataStore;
  delete window.bancoById;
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
      // No shipment in 2019: there is no price, and the share beside it qualifies nothing.
      commodity_pura: [
        { y: 2019, v: null, pricedShare: 0.4 },
        { y: 2020, v: 0.11, pricedShare: 1 },
        { y: 2021, v: 0.12, pricedShare: 0.99 },
      ],
      // A payload from before v1.108.40 does not carry the share: `undefined < 0.9` is not "baixa".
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

// COMEX publishes month by month: on 2026-12-18 its latest year, 2026, had 11 months. The
// numbers keep the open year and the screen MARKS it wherever it writes the year (CLAUDE.md, "a
// partial year is not a full year"; v1.108.58): the indicators, the axis and hover of the three
// charts (`xLabelAlias`), the price coverage list and a note under the value chart. In the open
// year a recorte with no export is still drawn at 0, the measured zero of the months published,
// and the note says the rest of the year can change it.
//
// Counter-proof: against main's ViewCuratedAnalyses.jsx (a71f7f3) every test below fails. Main
// writes no mark, hands the charts no alias and has no note; and its premium names no year,
// which the control (a complete latest year, left unmarked) reads too.
describe('ViewValueAdded · the partial latest year of COMEX', () => {
  const nivel = { commodity_pura: { v: 1, w: 1, price: 1 } };
  const ponto = (y, levels = nivel) => ({ y, levels, totalV: Object.keys(levels).length, totalW: 1 });
  const comex = (latest) => {
    window.dataStore = { meta: (id) => (id === 'mdic_comex' ? { latest } : null) };
  };
  const aberto = (meses) => comex({ monthsInLatestYear: meses, yearComplete: false, completeYear: 2025 });
  const sub = (container, rotulo) => container.querySelector(`[data-label="${rotulo}"] .kpi-sub`).textContent;
  const notaParcial = (container) => [...container.querySelectorAll('p.caption')]
    .map((p) => p.textContent).find((t) => t.startsWith('2026 (parcial):')) ?? null;
  const serie = (pontos, extra = {}) => {
    const anos = pontos.map((p) => p.y);
    window.valueAddedAnalysis = () => ({
      ...analise({}),
      years: anos,
      levels: ['commodity_pura'],
      series: pontos,
      byLevel: { commodity_pura: pontos.map((p) => ({ y: p.y, v: Object.keys(p.levels).length ? 1 : 0 })) },
      byLevelWeight: { commodity_pura: pontos.map((p) => ({ y: p.y, v: Object.keys(p.levels).length ? 1 : 0 })) },
      byLevelPrice: { commodity_pura: pontos.map((p) => ({ y: p.y, v: Object.keys(p.levels).length ? 1 : null, pricedShare: 1 })) },
      ...extra,
    });
  };

  it('marks the open year that has exports: the indicators, the three charts and the note', () => {
    aberto(11);
    serie([ponto(2024), ponto(2025), ponto(2026)]);
    const { container } = render(<window.ViewValueAdded />);
    expect(sub(container, 'Nível predominante')).toBe('60.0% do valor em 2026 (parcial)');
    expect(sub(container, 'Prêmio de processamento')).toBe('preço do mais ÷ menos processado em 2026 (parcial)');
    const alias = { 2026: '2026 (parcial)' };
    expect(capturado.areas.map((p) => p.xLabelAlias)).toEqual([alias, alias]);
    expect(capturado.precoAlias).toEqual(alias);
    expect(notaParcial(container)).toBe(
      '2026 (parcial): o ano mais recente cobre apenas 11 meses no MDIC COMEX. O valor, o volume e '
      + 'o preço de 2026 refletem esses meses, e a comparação com os anos completos não é direta.',
    );
  });

  it('keeps the zero of an open year with no export, marked, and says the months left can change it', () => {
    aberto(11);
    serie([ponto(2024), ponto(2025), ponto(2026, {})]);
    const { container } = render(<window.ViewValueAdded />);
    // The indicators read 2025, a complete year: no mark there.
    expect(sub(container, 'Nível predominante')).toBe('60.0% do valor em 2025');
    expect(sub(container, 'Prêmio de processamento')).toBe('preço do mais ÷ menos processado em 2025');
    // The zero stays a point at 0 (drawn, not dropped), and the axis and hover name it partial.
    expect(capturado.areas[0].series[0].data.at(-1)).toEqual({ y: 2026, v: 0 });
    expect(capturado.areas.map((p) => p.xLabelAlias)).toEqual([{ 2026: '2026 (parcial)' }, { 2026: '2026 (parcial)' }]);
    expect(notaParcial(container)).toBe(
      '2026 (parcial): o ano mais recente cobre apenas 11 meses no MDIC COMEX. O valor, o volume e '
      + 'o preço de 2026 refletem esses meses, e a comparação com os anos completos não é direta. '
      + 'Nenhuma exportação do recorte foi registrada nesse período: 2026 aparece em zero, e o mês '
      + 'que falta ainda pode mudar esse número.',
    );
  });

  it('names the months left in the plural, one month in the singular, and an unknown count as part of the year', () => {
    window.bancoById = (id) => ({ id, short: 'COMEX (registro)' });
    const casos = [
      [10, 'cobre apenas 10 meses no COMEX (registro)', 'e os 2 meses que faltam ainda podem mudar esse número.'],
      [1, 'cobre apenas 1 mês no COMEX (registro)', 'e os 11 meses que faltam ainda podem mudar esse número.'],
      [null, 'cobre apenas parte do ano no COMEX (registro)', 'e o restante do ano ainda pode mudar esse número.'],
    ];
    for (const [meses, cobre, falta] of casos) {
      aberto(meses);
      serie([ponto(2025), ponto(2026, {})]);
      const { container, unmount } = render(<window.ViewValueAdded />);
      const texto = notaParcial(container);
      expect(texto).toContain(cobre);
      expect(texto.endsWith(falta)).toBe(true);
      unmount();
    }
  });

  it('marks the open year in the price coverage list too', () => {
    aberto(11);
    serie([ponto(2025), ponto(2026)], {
      byLevelPrice: { commodity_pura: [{ y: 2025, v: 1, pricedShare: 0.5 }, { y: 2026, v: 1, pricedShare: 0.5 }] },
    });
    const { container } = render(<window.ViewValueAdded />);
    expect(nota(container)).toMatch(/^Preço apoiado em parte do valor: 2025 \(Commodity Pura 50,0%\), 2026 \(parcial · Commodity Pura 50,0%\)\./);
  });

  it('leaves a complete latest year, and a series that ends before the open year, unmarked', () => {
    for (const [latest, pontos] of [
      [{ monthsInLatestYear: 12, yearComplete: true, completeYear: 2026 }, [ponto(2025), ponto(2026)]],
      [{ monthsInLatestYear: 11, yearComplete: false, completeYear: 2025 }, [ponto(2024), ponto(2025)]],
    ]) {
      comex(latest);
      serie(pontos);
      delete capturado.areas;
      const { container, unmount } = render(<window.ViewValueAdded />);
      const ultimo = pontos.at(-1).y;
      expect(sub(container, 'Nível predominante')).toBe(`60.0% do valor em ${ultimo}`);
      expect(sub(container, 'Prêmio de processamento')).toBe(`preço do mais ÷ menos processado em ${ultimo}`);
      expect(capturado.areas.map((p) => p.xLabelAlias ?? null)).toEqual([null, null]);
      expect(capturado.precoAlias ?? null).toBeNull();
      expect([...container.querySelectorAll('p.caption')].some((p) => p.textContent.includes('(parcial)'))).toBe(false);
      unmount();
    }
  });
});

// ── The agrupamento chips on a direct open, and the selection main.jsx holds (v1.108.64) ─────────
// The chips are window.ENRICH_GROUPS, which only a read of the classification worklist fills, and
// the view never made that read: opened directly (a link, or the menu) without passing through
// the classification editor, it offered "Todas curadas" alone. Here the REAL enrichment store reads
// a stubbed /api/attributes/worklist through the REAL resource cache, from a cold cache as on a
// direct open.
//
// Counter-proof: against main's ViewCuratedAnalyses.jsx both fail. Main never reads the worklist,
// so no chip arrives; and it ignores `pick` and never calls `onPick`.
describe('ViewValueAdded · the agrupamento chips and the selection (v1.108.64)', () => {
  const WORKLIST = {
    rows: [
      { source: 'comex', code: '08012100', name: 'Castanha-do-pará, com casca', level: 'commodity_pura',
        commodity: 'castanha_do_para', agrupamento_nome: 'Castanha-do-pará' },
      { source: 'comex', code: '20089900', name: 'Açaí, preparado', level: 'manufaturado_industrial',
        commodity: 'acai', agrupamento_nome: 'Açaí' },
    ],
  };
  let enrichmentReal;
  let fetchOriginal;
  let pedidos;

  beforeAll(async () => {
    await import('../data/enrichment.js');
    enrichmentReal = window.enrichment;
  });

  beforeEach(() => {
    invalidate('curation:worklist');
    window.enrichment = enrichmentReal;
    window.ENRICH_GROUPS = [];
    pedidos = [];
    fetchOriginal = globalThis.fetch;
    globalThis.fetch = vi.fn(async (url) => {
      pedidos.push(String(url));
      return { ok: true, status: 200, json: async () => WORKLIST };
    });
  });

  afterEach(() => { globalThis.fetch = fetchOriginal; });

  const chips = (container) => [...container.querySelectorAll('.pp-chip')].map((c) => c.textContent);
  const chip = (container, nome) => [...container.querySelectorAll('.pp-chip')].find((c) => c.textContent === nome);

  it('a direct open reads the worklist and offers its agrupamentos as chips', async () => {
    window.valueAddedAnalysis = () => analise({});
    const { container } = render(<window.ViewValueAdded />);
    await waitFor(() => expect(chips(container)).toEqual(['Todas curadas', 'Castanha-do-pará', 'Açaí']));
    expect(pedidos).toContain('/api/attributes/worklist');
  });

  it('draws the selection it is given, and reports a chosen agrupamento or UF through onPick', async () => {
    const chamadas = [];
    window.valueAddedAnalysis = (...args) => { chamadas.push(args); return analise({}); };
    window.UfScopePicker = ({ value, onChange }) => (
      <select className="uf-picker" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Brasil</option><option value="AM">AM</option><option value="PA">PA</option>
      </select>
    );
    const onPick = vi.fn();
    const pick = { view: 'curated_value_added', ag: 'castanha_do_para', uf: 'PA' };
    const { container } = render(<window.ViewValueAdded pick={pick} onPick={onPick} />);
    expect(chamadas.at(-1)).toEqual(['castanha_do_para', ['PA']]);
    expect(container.querySelector('.uf-picker').value).toBe('PA');
    await waitFor(() => expect(container.querySelector('.pp-chip.on').textContent).toBe('Castanha-do-pará'));
    fireEvent.click(chip(container, 'Açaí'));
    expect(onPick).toHaveBeenLastCalledWith({ ag: 'acai' });
    fireEvent.click(chip(container, 'Todas curadas'));
    expect(onPick).toHaveBeenLastCalledWith({ ag: null });
    fireEvent.change(container.querySelector('.uf-picker'), { target: { value: 'AM' } });
    expect(onPick).toHaveBeenLastCalledWith({ uf: 'AM' });
  });
});
