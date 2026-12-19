// FilterTriggerBar.test.jsx — the active-filter chip row is now CAPABILITY-DRIVEN:
// only the dimensions the active banco actually exposes get a chip, so the user is
// never shown a filter it can't use. Also locks the Fluxo chip (server-side filter)
// and the deliberate absence of the unbacked "Faixa de valor" chip.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';

// The REAL trade-label resolver, registered on window exactly as main.jsx loads it.
// Stubbing it would let the chip row and the ABNT citation — which now read the SAME
// resolver — disagree in a test while agreeing in the product, or the reverse.
import './scopeChips.js';

let FilterTriggerBar;

beforeEach(async () => {
  await import('./FilterTriggerBar.jsx'); // registers window.FilterTriggerBar
  FilterTriggerBar = window.FilterTriggerBar;
  window.flowOptionsFor = (id) =>
    id === 'mdic_comex'
      ? [{ value: 'export', label: 'Exportação' }, { value: 'import', label: 'Importação' }]
      : null;
});

afterEach(() => cleanup());

const SUMMARY = {
  products: 'Todos (5)',
  period: '1997–2024',
  valueRange: '—',
  geo: 'Brasil · 27 UFs',
  quality: 'Todas (5)',
  fluxo: 'Exportação',
};

const chipKeys = (container) =>
  [...container.querySelectorAll('.fm-chip-k')].map((n) => n.textContent);

describe('FilterTriggerBar — capability-driven chips', () => {
  it('production banco (no flow): product/period/geo/quality — never Fluxo or Faixa de valor', () => {
    const banco = { id: 'ibge_pevs', short: 'IBGE PEVS', provides: ['product', 'geo', 'quality'] };
    const { container } = render(<FilterTriggerBar summary={SUMMARY} banco={banco} live />);
    expect(chipKeys(container)).toEqual(['Produtos', 'Período', 'Geografia', 'Qualidade']);
  });

  it('trade banco with flow but no geo (COMTRADE): shows Fluxo, hides Geografia', () => {
    const banco = { id: 'un_comtrade', short: 'UN COMTRADE', provides: ['product', 'flow', 'quality'] };
    const { container } = render(<FilterTriggerBar summary={SUMMARY} banco={banco} live />);
    expect(chipKeys(container)).toEqual(['Produtos', 'Período', 'Fluxo', 'Qualidade']);
  });

  it('never renders a "Faixa de valor" chip (no backed filter path → hidden, not inert)', () => {
    const banco = { id: 'mdic_comex', short: 'MDIC COMEX', provides: ['product', 'flow', 'geo', 'quality'] };
    const { container } = render(<FilterTriggerBar summary={SUMMARY} banco={banco} live />);
    expect(chipKeys(container)).not.toContain('Faixa de valor');
  });

  it('resolves the Fluxo chip from the raw summary.flow on a restored deep-link', () => {
    const banco = { id: 'mdic_comex', short: 'MDIC COMEX', provides: ['product', 'flow', 'geo', 'quality'] };
    const restored = { ...SUMMARY, fluxo: undefined, flow: 'import' }; // no chip string, only raw flow
    const { container } = render(<FilterTriggerBar summary={restored} banco={banco} live />);
    expect(container.textContent).toContain('Importação'); // resolved via window.flowOptionsFor
  });

  // v1.108.58: the menu stopped writing `summary.origem`, which nothing read, and the resolver
  // stopped reading `summary.tabelaLabel`, which nothing wrote. The PEVS half's chip comes from
  // the raw `tabela` alone, so it has no stored text that a patch of `tabela` ("Ver raio-x")
  // could leave stale.
  it('the Origem chip is the raw tabela resolved, never a text stored beside it', () => {
    const real = window.tabelaOptionsFor;
    window.tabelaOptionsFor = (id) => (id === 'ibge_pevs'
      ? [{ value: 'all', label: 'Ambas' }, { value: '289', label: 'Extração vegetal (nativa)' },
         { value: '291', label: 'Silvicultura (plantada)' }]
      : null);
    const banco = { id: 'ibge_pevs', short: 'IBGE PEVS', provides: ['product', 'geo', 'quality'] };
    const origem = (summary) => {
      const { container } = render(<FilterTriggerBar summary={summary} banco={banco} live />);
      const chip = [...container.querySelectorAll('.fm-chip-filter')]
        .find((c) => c.querySelector('.fm-chip-k').textContent === 'Origem');
      const v = chip ? chip.textContent.slice('Origem'.length) : null;
      cleanup();
      return v;
    };
    try {
      expect(origem({ ...SUMMARY, tabela: '289' })).toBe('Extração vegetal (nativa)');
      expect(origem({ ...SUMMARY, tabela: null })).toBe('Ambas');
      const velho = 'Extração vegetal (nativa)';
      expect(origem({ ...SUMMARY, tabela: '291', origem: velho, tabelaLabel: velho }))
        .toBe('Silvicultura (plantada)');
    } finally {
      window.tabelaOptionsFor = real;
    }
  });

  // ── a ação fica FIXA à direita, não importa quantos chips o banco expõe ──────────────
  //
  // O jsdom não aplica CSS, então o que prende o comportamento aqui é a ESTRUTURA que o
  // produz: chips num contêiner que quebra, ação em outro que não. Enquanto os dois eram
  // irmãos numa `flex-wrap`, o botão descia de linha junto com o último chip — logo a
  // posição do "Editar filtros" dependia do banco (10 chips no PEVS, 4 no COMTRADE).
  it('a ação vive numa área própria, sempre a última, com QUALQUER número de chips', () => {
    const bancos = [
      { id: 'ibge_pevs',   short: 'IBGE PEVS',   provides: ['product', 'geo', 'quality'] },
      { id: 'un_comtrade', short: 'UN COMTRADE', provides: ['product', 'flow', 'quality'] },
      { id: 'mdic_comex',  short: 'MDIC COMEX',  provides: ['product', 'flow', 'geo', 'quality'] },
    ];
    const vistos = new Set();
    for (const banco of bancos) {
      const { container } = render(<FilterTriggerBar summary={SUMMARY} banco={banco} live />);
      const bar = container.querySelector('.fm-trigger-bar');
      // A barra tem exatamente duas áreas, nessa ordem — nenhum chip solto entre elas.
      const areas = [...bar.children].map((n) => n.className);
      expect(areas, `banco ${banco.id}`).toEqual(['fm-tb-chips', 'fm-tb-acoes']);
      // O botão está DENTRO da área de ações, não na fila dos chips.
      expect(bar.querySelector('.fm-tb-acoes .fm-edit-btn')).toBeTruthy();
      expect(bar.querySelector('.fm-tb-chips .fm-edit-btn')).toBeNull();
      vistos.add(bar.querySelectorAll('.fm-chip-filter').length);
      cleanup();
    }
    // Guarda o próprio teste: se os três bancos rendessem o mesmo número de chips, ele não
    // estaria provando "com qualquer número".
    expect(vistos.size).toBeGreaterThan(1);
  });

  it('a faixa e a janela do CSV leem o recorte do MESMO resolvedor', () => {
    // A lista de chips morava dentro desta faixa, o que fazia dela o único lugar capaz de
    // dizer qual é o recorte. A confirmação do CSV precisa dizer a MESMA coisa; com duas
    // cópias da regra, tela e arquivo passariam a descrever uma seleção só de dois jeitos —
    // o modo de falha que `scopeChips.js` existe para evitar.
    //
    // A âncora é externa às duas: `window.activeFilterChips`. Se a faixa voltar a montar a
    // lista por conta própria, o que ela desenha deixa de acompanhar o resolvedor e isto
    // falha — é por isso que o teste TROCA o resolvedor em vez de comparar dois textos.
    const banco = { id: 'mdic_comex', short: 'MDIC COMEX', provides: ['product', 'flow', 'geo', 'quality'] };
    const real = window.activeFilterChips;
    window.activeFilterChips = () => [{ k: 'Marcador', v: 'só-do-resolvedor' }];
    try {
      const { container } = render(<FilterTriggerBar summary={SUMMARY} banco={banco} live />);
      expect(chipKeys(container)).toEqual(['Marcador']);
      expect(container.textContent).toContain('só-do-resolvedor');
    } finally { window.activeFilterChips = real; }
  });

  it('não desenha mais o "Exportar CSV" — ele foi para o topbar', () => {
    // Sair da faixa foi a decisão: aqui ele era o único botão sólido de um bloco que só
    // descreve estado, e o export é montado de {view, banco, filtros, convenções}. Se
    // alguém o trouxer de volta, isto avisa antes de a faixa ter duas ações de novo.
    const banco = { id: 'mdic_comex', short: 'MDIC COMEX', provides: ['product', 'flow', 'geo', 'quality'] };
    const { container } = render(<FilterTriggerBar summary={SUMMARY} banco={banco} live />);
    expect(container.textContent).not.toContain('Exportar');
    expect(container.querySelectorAll('.fm-tb-acoes button')).toHaveLength(1);
  });
});

// ── Comparativo entre territórios: the geography filter does not apply there ─────────
describe('FilterTriggerBar — on the territory comparison, the chip names the places compared', () => {
  // The places are chosen on the screen, so "Geografia: Brasil" would describe a cut the
  // numbers do not have. The CSV confirmation reads the same resolver.
  const banco = { id: 'ibge_pevs', short: 'IBGE PEVS', provides: ['product', 'geo', 'quality'] };

  beforeEach(async () => { await import('./territoryCompare.js'); });

  it('replaces Geografia with the territories, in the order chosen', () => {
    const territoryCompare = { items: [{ level: 'regiao', code: 'N' }, { level: 'uf', code: 'PA' }] };
    const { container } = render(<FilterTriggerBar summary={SUMMARY} banco={banco} live
                                                   view="territory_compare" territoryCompare={territoryCompare} />);
    expect(chipKeys(container)).toEqual(['Produtos', 'Período', 'Territórios', 'Qualidade']);
    expect(container.textContent).toContain('Norte, Pará');
  });

  it('says when none is chosen, instead of falling back to the filter', () => {
    const { container } = render(<FilterTriggerBar summary={SUMMARY} banco={banco} live
                                                   view="territory_compare" territoryCompare={{ items: [] }} />);
    expect(container.textContent).toContain('nenhum escolhido');
    expect(chipKeys(container)).not.toContain('Geografia');
  });

  it('every other view keeps the Geografia chip', () => {
    const { container } = render(<FilterTriggerBar summary={SUMMARY} banco={banco} live view="geo"
                                                   territoryCompare={{ items: [{ level: 'uf', code: 'PA' }] }} />);
    expect(chipKeys(container)).toContain('Geografia');
  });
});
