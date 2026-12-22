// ViewCuration.half.test.jsx — the industrialization editor names the TABLE of each row.
//
// A produto is (banco, tabela, código). The editor keeps one row, one draft and one write
// per produto since v1.108.65 (data/enrichment.js keys them by the trio), but it never SHOWED
// the table: two halves of one PEVS code read as two identical rows, each writing to its own
// table. No classified code is in both halves today, so the case is built here.
//
// The half's name must come from the vocabulary the other screens use (window.tabelaOptionsFor,
// in filtersSchema.js), so this file loads that module for real instead of stubbing it: a
// renamed half then shows up here, and the test holds no second copy of the names.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import './filtersSchema.js';

const ROWS = [
  // ONE code in both halves of the PEVS, under the same name.
  { id: 'ibge_pevs:289:4403', group: 'madeira', source: 'ibge_pevs', tabela: '289',
    code: '4403', desc: 'Madeira em tora', level: 'commodity_pura' },
  { id: 'ibge_pevs:291:4403', group: 'madeira', source: 'ibge_pevs', tabela: '291',
    code: '4403', desc: 'Madeira em tora', level: null },
  // PPM's tables have no name in the vocabulary: a code in both shows the id; one in a single
  // table is not ambiguous and shows nothing.
  { id: 'ibge_ppm:3939:2670', group: 'bovino', source: 'ibge_ppm', tabela: '3939',
    code: '2670', desc: 'Bovino', level: null },
  { id: 'ibge_ppm:74:2670', group: 'bovino', source: 'ibge_ppm', tabela: '74',
    code: '2670', desc: 'Bovino', level: null },
  { id: 'ibge_ppm:74:2682', group: 'leite', source: 'ibge_ppm', tabela: '74',
    code: '2682', desc: 'Leite', level: null },
  // A single-table banco, with the PEVS code: another banco, so no ambiguity either.
  { id: 'mdic_comex:ncm:4403', group: 'madeira', source: 'mdic_comex', tabela: 'ncm',
    code: '4403', desc: 'Madeira em bruto', level: null },
];

function stubWidgets() {
  window.Icon = ({ name }) => <i data-icon={name} />;
  window.SectionHeader = ({ overline, title, action }) => (
    <div className="sh">
      <span>{overline}</span>
      <span>{title}</span>
      <span>{action}</span>
    </div>
  );
  window.KpiCardSpark = ({ label, value }) => <div data-label={label}>{value}</div>;
  window.bancoById = (id) => ({ short: id });
  window.ENRICH_LEVELS = [
    { id: 'commodity_pura', label: 'Commodity Pura', color: 'var(--viz-3)', description: 'Bruto.' },
    { id: 'manufaturado_industrial', label: 'Manufaturado Industrial', color: 'var(--viz-1)',
      description: 'Industrial.' },
  ];
  window.ENRICH_GROUPS = [
    { id: 'madeira', label: 'Madeira' },
    { id: 'bovino', label: 'Bovino' },
    { id: 'leite', label: 'Leite' },
  ];
}

function fakeEnrichment(setCode) {
  window.enrichment = {
    codes: () => ROWS,
    worklist: () => ROWS,
    stats: () => ({ codesTotal: ROWS.length, unclassified: 5, byLevel: { commodity_pura: 1 } }),
    levelDesc: () => '',
    chapterOf: (src) => (src === 'ibge_pevs' ? 'Produtos madeireiros' : 'Outros'),
    setCode,
    apply: vi.fn(),
    discard: vi.fn(),
    isCommitting: () => false,
    pendingCount: () => 0,
    lastError: () => null,
    subscribe: () => () => {},
  };
}

const halfName = (tabela) =>
  window.tabelaOptionsFor('ibge_pevs').find((o) => o.value === tabela).label;
const rowOf = (select) => select.closest('tr');
const halfOf = (select) => rowOf(select).querySelector('.cur-half');

let setCode;
beforeEach(async () => {
  stubWidgets();
  setCode = vi.fn();
  fakeEnrichment(setCode);
  await import('./ViewCuration.jsx');
});
afterEach(() => cleanup());

describe('the industrialization editor names the table of each row', () => {
  it('two halves of one PEVS code read apart, by the vocabulary the other screens use', () => {
    render(<window.ViewEnrichmentIndustrialization />);
    const native = screen.getByLabelText(`Nível de industrialização de 4403, ${halfName('289')}`);
    const planted = screen.getByLabelText(`Nível de industrialização de 4403, ${halfName('291')}`);

    expect(halfName('289')).not.toBe(halfName('291'));
    expect(halfOf(native).textContent).toBe(` · ${halfName('289')}`);
    expect(halfOf(planted).textContent).toBe(` · ${halfName('291')}`);
    expect(rowOf(native).textContent).not.toBe(rowOf(planted).textContent);
    // The visible name; the id, the identity's third component, on hover.
    expect(halfOf(native).title).toBe('Tabela 289');

    // Each select stages the level of ITS produto.
    fireEvent.change(planted, { target: { value: 'manufaturado_industrial' } });
    fireEvent.change(native, { target: { value: 'manufaturado_industrial' } });
    expect(setCode.mock.calls.map((c) => c[0])).toEqual([
      'ibge_pevs:291:4403',
      'ibge_pevs:289:4403',
    ]);
  });

  it('a table the vocabulary does not name shows its id, and only where the code repeats', () => {
    render(<window.ViewEnrichmentIndustrialization />);
    const herd = screen.getByLabelText('Nível de industrialização de 2670, tabela 3939');
    const animal = screen.getByLabelText('Nível de industrialização de 2670, tabela 74');
    expect(halfOf(herd).textContent).toBe(' · tabela 3939');
    expect(halfOf(animal).textContent).toBe(' · tabela 74');

    // Leite is in one table only, and COMEX has one table: nothing to tell apart.
    expect(halfOf(screen.getByLabelText('Nível de industrialização de 2682'))).toBeNull();
    const comex = screen.getByLabelText('Nível de industrialização de 4403');
    expect(rowOf(comex).textContent).toContain('Madeira em bruto');
    expect(halfOf(comex)).toBeNull();
  });

  it('grouped by banco, the nested rows (no banco chip) still name their half', () => {
    const { container } = render(<window.ViewEnrichmentIndustrialization />);
    const bancoBtn = [...container.querySelectorAll('button.seg-opt')].find((b) =>
      b.textContent.includes('Banco'),
    );
    fireEvent.click(bancoBtn);
    const native = screen.getByLabelText(`Nível de industrialização de 4403, ${halfName('289')}`);
    expect(rowOf(native).classList.contains('cur-coderow-nested')).toBe(true);
    expect(rowOf(native).querySelector('.cur-src')).toBeNull();
    expect(halfOf(native).textContent).toBe(` · ${halfName('289')}`);
    expect(
      halfOf(screen.getByLabelText(`Nível de industrialização de 4403, ${halfName('291')}`))
        .textContent,
    ).toBe(` · ${halfName('291')}`);
  });
});
