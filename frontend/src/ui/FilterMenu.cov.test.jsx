// FilterMenu.cov.test.jsx — render + interaction coverage for the big filter modal
// (FilterMenu.jsx, ~1100 lines, the produtos/fluxo/período/geografia/qualidade
// sections). FilterMenu is a side-effect module that reads window.QUALITY_FLAGS at
// IMPORT time (the module-level `QUALITY` array), so we seed that BEFORE importing it.
//
// Rather than re-implement the cascade/summary/chip logic, we import the REAL data-
// layer modules it leans on (useGeoCascade.js, filterSummary.js, chipFmt.js) and stub
// only the thin registry globals (bancoById/filterSchemaFor/flowOptionsFor/geoLevelFor/
// bancoTable/dataStore/geoMesh/CURRENCY_FX/TIER_LABEL) with the same minimal shapes the
// sibling tests (FilterTriggerBar.test.jsx, csvExport.cov.test.js) use.
//
// We assert: the closed gate (null), the open render (every gated section + the footer
// buttons), a product + a quality checkbox toggle, a período quick-range chip, the
// Fluxo segment for a trade banco, the apply/clear footer wiring, the Escape-to-close
// listener, and the "soon" banco read-only preview body.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';

// ── REAL quality registry (the 11 flags: 9 Gold + 2 reserved inferred) — set BEFORE
//    importing FilterMenu so the module-level QUALITY array is populated, matching
//    data.js verbatim. ──────────────────────────────────────────────────────────────
const QUALITY_FLAGS = [
  { id: 'OK', label: 'Sem ressalva', color: 'var(--ok)' },
  { id: 'MISSING_VALUE', label: 'Sem valor', color: 'var(--warn)' },
  { id: 'MISSING_QUANTITY', label: 'Sem quantidade', color: 'var(--info)' },
  { id: 'MISSING_WEIGHT', label: 'Sem peso', color: 'var(--viz-4)' },
  { id: 'INCOMPLETE', label: 'Sem valor nem quantidade', color: 'var(--viz-7)' },
  { id: 'OUTLIER_QUANTITY', label: 'Quantidade muito alta', color: 'var(--viz-3)' },
  { id: 'PROBLEMATIC_QUANTITY', label: 'Quantidade provavelmente errada', color: 'var(--viz-9)' },
  { id: 'OUTLIER_VALUE', label: 'Valor muito alto', color: 'var(--viz-5)' },
  { id: 'PROBLEMATIC_VALUE', label: 'Valor provavelmente errado', color: 'var(--err)' },
  { id: 'INFERRED_QUANTITY', label: 'Quantidade estimada', color: 'var(--viz-8)', reserved: true },
  { id: 'INFERRED_VALUE', label: 'Valor estimado', color: 'var(--viz-10)', reserved: true },
];

const PRODUCTS = [
  { code: '001', name: 'Açaí', unit: 't', family: 'mass' },
  { code: '002', name: 'Castanha-do-pará', unit: 't', family: 'mass' },
  { code: '003', name: 'Madeira em tora', unit: 'm³', family: 'volume' },
];

// A tiny 2-município IBGE mesh so the geografia cascade lights up the sub-UF columns
// (both parallel divisions) and the município leaf for a municipio-level banco.
const MESH = [
  {
    cityCode: '1501402', cityName: 'Belém', uf: 'PA',
    meso: { code: '1506', name: 'Metropolitana de Belém' },
    micro: { code: '15014', name: 'Belém' },
    intermediaria: { code: '1501', name: 'Belém (int.)' },
    imediata: { code: '150001', name: 'Belém (imed.)' },
  },
  {
    cityCode: '3550308', cityName: 'São Paulo', uf: 'SP',
    meso: { code: '3515', name: 'Metropolitana de São Paulo' },
    micro: { code: '35061', name: 'São Paulo' },
    intermediaria: { code: '3501', name: 'São Paulo (int.)' },
    imediata: { code: '350001', name: 'São Paulo (imed.)' },
  },
];

// Banco registry shapes (mirrors FilterTriggerBar.test.jsx / csvExport.cov.test.js).
const BANCOS = {
  ibge_pevs: {
    id: 'ibge_pevs', short: 'IBGE PEVS', status: 'live', baseCurrency: 'BRL',
    provides: ['product', 'geo', 'quality'], maturityDate: null,
  },
  mdic_comex: {
    id: 'mdic_comex', short: 'MDIC COMEX', status: 'live', baseCurrency: 'USD',
    provides: ['product', 'flow', 'geo', 'quality'], maturityDate: null,
  },
  sefaz_nf: {
    id: 'sefaz_nf', short: 'SEFAZ NF-e', status: 'pending', baseCurrency: 'BRL',
    provides: ['product', 'geo'], maturityDate: '2026-12',
  },
};

const SCHEMA = {
  ibge_pevs: {
    dims: [{ id: 'prod', type: 'products', label: 'Produtos · PEVS', tier: 'shared' }],
  },
  sefaz_nf: {
    dims: [
      { id: 'prod', type: 'products', label: 'Produtos · NF-e', tier: 'shared',
        column: 'product_code', hint: 'Produtos da nota', type2: 'x' },
      { id: 'uf', type: 'multi', label: 'UF de origem', tier: 'universal',
        column: 'uf_origem', hint: 'Estado emissor', options: ['SP', 'MG'] },
    ],
  },
};

function stubRegistry(opts = {}) {
  // `mesh: null` = still on its way; `meshError` = every retry failed (v1.108.1).
  const { geoLevel = 'municipio', mesh = MESH, meshError = null } = opts;
  window.QUALITY_FLAGS = QUALITY_FLAGS;
  window.PRODUCTS = PRODUCTS;
  window.bancoById = (id) => BANCOS[id] || BANCOS.ibge_pevs;
  window.filterSchemaFor = (id) => SCHEMA[id] || SCHEMA.ibge_pevs;
  window.geoLevelFor = (id) => (id === 'mdic_comex' ? 'uf' : geoLevel);
  window.bancoTable = (id) => `gold_${id}_production`;
  window.flowOptionsFor = (id) =>
    id === 'mdic_comex'
      ? [{ value: 'export', label: 'Exportação' }, { value: 'import', label: 'Importação' }]
      : null;
  // Regime (customs procedure) + tipo-de-mercado options — default null so existing tests
  // render no regime/market section; the specific describes override these.
  window.customsOptionsFor = () => null;
  window.marketOptionsFor = () => null;
  window.geoMeshState = () => (meshError
    ? { municipios: null, loading: false, loadError: meshError }
    : mesh == null
      ? { municipios: null, loading: true, loadError: null }
      : { municipios: mesh, loading: false, loadError: null });
  window.geoMesh = () => window.geoMeshState().municipios;
  window.snapshotFor = () => ({
    products: PRODUCTS,
    overviewTS: [{ y: 1997 }, { y: 2024 }],
  });
  window.dataStore = {
    get: () => ({ products: PRODUCTS, overviewTS: [{ y: 1997 }, { y: 2024 }] }),
    meta: () => ({ table: 'gold_pevs_production' }),
  };
  window.CURRENCY_FX = { BRL: { symbol: 'R$' }, USD: { symbol: 'US$' } };
  window.TIER_LABEL = { universal: 'Universal', shared: 'Compartilhada', specific: 'Específica do banco' };
}

let FilterMenu;

beforeAll(async () => {
  // QUALITY_FLAGS must exist before the module body runs (line 68 reads it once).
  window.QUALITY_FLAGS = QUALITY_FLAGS;
  await import('./chipFmt.js'); // window.chipFmt + window.fmtCompactValue
  await import('./filterSummary.js'); // window.filterSummary
  await import('./useGeoCascade.js'); // window.useGeoCascade
  await import('./FilterMenu.jsx'); // window.FilterMenu
  FilterMenu = window.FilterMenu;
});

beforeEach(() => {
  stubRegistry();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('FilterMenu — visibility gate', () => {
  it('renders nothing when closed', () => {
    const { container } = render(
      <FilterMenu open={false} banco="ibge_pevs" value={null} onClose={() => {}} onApply={() => {}} />
    );
    expect(container.querySelector('.fm-backdrop')).toBeNull();
  });
});

describe('FilterMenu — live render (ibge_pevs: product + geo + quality)', () => {
  it('renders the header, every gated section and the three footer buttons', () => {
    const { container } = render(
      <FilterMenu open banco="ibge_pevs" value={null} onClose={() => {}} onApply={() => {}} />
    );
    // Modal chrome.
    expect(container.querySelector('.fm-modal')).toBeTruthy();
    expect(container.querySelector('#fm-title').textContent).toBe('Editar filtros');
    expect(container.textContent).toContain('IBGE PEVS');

    // Sections: produtos (01), período (02), geografia (03), qualidade (04).
    const labels = [...container.querySelectorAll('.fm-section-label')].map((n) => n.textContent);
    expect(labels.some((l) => l.includes('Produtos'))).toBe(true);
    expect(labels.some((l) => l.includes('Período'))).toBe(true);
    expect(labels.some((l) => l.includes('Geografia'))).toBe(true);
    expect(labels.some((l) => l.includes('Qualidade'))).toBe(true);

    // Production banco → NO Fluxo section.
    expect(container.textContent).not.toContain('todos os fluxos');

    // The footer's three actions.
    expect(container.querySelector('.btn-ghost').textContent).toContain('Redefinir campos');
    expect(container.querySelector('.btn-secondary').textContent).toContain('Cancelar');
    expect(container.querySelector('.btn-primary').textContent).toContain('Aplicar filtros');
  });

  it('lists every product as a checkbox, defaulting all selected', () => {
    const { container } = render(
      <FilterMenu open banco="ibge_pevs" value={null} onClose={() => {}} onApply={() => {}} />
    );
    expect(container.textContent).toContain('Açaí');
    expect(container.textContent).toContain('Castanha-do-pará');
    // "3 de 3 selecionados" in the produtos section header.
    expect(container.textContent).toContain('de 3 selecionados');
  });

  it('renders nação/região/UF open, with sub-UF collapsed behind a disclosure by default (FILT-1)', () => {
    const { container } = render(
      <FilterMenu open banco="ibge_pevs" value={null} onClose={() => {}} onApply={() => {}} />
    );
    const titles = [...container.querySelectorAll('.fm-geo-title')].map((n) => n.textContent);
    expect(titles).toContain('Nações');
    expect(titles).toContain('Regiões');
    expect(titles).toContain('Estados');
    // Sub-UF columns are NOT in the DOM until the disclosure is opened — collapsed
    // by default (no applied filter narrows any of them).
    expect(titles).not.toContain('Mesorregiões');
    expect(titles).not.toContain('Municípios');
    const toggle = container.querySelector('.fm-subuf-toggle');
    expect(toggle).toBeTruthy();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.querySelector('.fm-subuf-badge')).toBeFalsy(); // nothing narrowed → no badge
  });

  it('the sub-UF disclosure reveals meso/micro/inter/imediata/município on click (nação ▸ região ▸ UF ▸ sub-UF ▸ município)', () => {
    const { container } = render(
      <FilterMenu open banco="ibge_pevs" value={null} onClose={() => {}} onApply={() => {}} />
    );
    fireEvent.click(container.querySelector('.fm-subuf-toggle'));
    const titles = [...container.querySelectorAll('.fm-geo-title')].map((n) => n.textContent);
    expect(titles).toContain('Mesorregiões');
    expect(titles).toContain('Microrregiões');
    expect(titles).toContain('Reg. intermediárias');
    expect(titles).toContain('Reg. imediatas');
    expect(titles).toContain('Municípios');
    // The mesh footer reports the município universe (2 in the fixture).
    expect(container.textContent).toContain('Malha IBGE: 2 municípios');
  });

  it('auto-expands the sub-UF disclosure when the applied filter already narrows one (never hides a live narrowing)', () => {
    const { container } = render(
      <FilterMenu open banco="ibge_pevs" value={{ mesos: ['1506'] }} onClose={() => {}} onApply={() => {}} />
    );
    const toggle = container.querySelector('.fm-subuf-toggle');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const titles = [...container.querySelectorAll('.fm-geo-title')].map((n) => n.textContent);
    expect(titles).toContain('Mesorregiões');
  });

  it('renders the 11 quality flags with their pt-BR labels', () => {
    const { container } = render(
      <FilterMenu open banco="ibge_pevs" value={null} onClose={() => {}} onApply={() => {}} />
    );
    expect(container.textContent).toContain('Sem ressalva');
    expect(container.textContent).toContain('Sem valor nem quantidade');
    expect(container.textContent).toContain('Quantidade provavelmente errada');
    expect(container.textContent).toContain('de 11 selecionadas');
  });
});

describe('FilterMenu — checkbox toggles', () => {
  it('unchecks a product → the selected count drops, and apply emits the narrowed basket', () => {
    const onApply = vi.fn();
    const { container } = render(
      <FilterMenu open banco="ibge_pevs" value={null} onClose={() => {}} onApply={onApply} />
    );
    // The first checkbox inside the produtos grid.
    const grid = container.querySelector('.fm-grid');
    const firstBox = grid.querySelector('input[type="checkbox"]');
    expect(firstBox.checked).toBe(true);
    fireEvent.click(firstBox);
    expect(firstBox.checked).toBe(false);
    expect(container.textContent).toContain('2 de 3 selecionados');

    fireEvent.click(container.querySelector('.btn-primary'));
    expect(onApply).toHaveBeenCalledTimes(1);
    const payload = onApply.mock.calls[0][0];
    expect(payload.basket).toHaveLength(2); // one product dropped (proper subset → array)
    expect(payload.flags).toBeNull(); // quality untouched (all 9) → null = "all" (L2)
  });

  it('"Limpar" in the produtos bulk row clears the (search-filtered) selection', () => {
    const { container } = render(
      <FilterMenu open banco="ibge_pevs" value={null} onClose={() => {}} onApply={() => {}} />
    );
    // The produtos section is the first .fm-section with a .fm-grid.
    const prodSection = container.querySelector('.fm-section');
    const limpar = [...prodSection.querySelectorAll('.fm-bulk button')].find(
      (b) => b.textContent === 'Limpar'
    );
    fireEvent.click(limpar);
    expect(container.textContent).toContain('0 de 3 selecionados');
  });

  it('toggles a quality flag off', () => {
    const { container } = render(
      <FilterMenu open banco="ibge_pevs" value={null} onClose={() => {}} onApply={() => {}} />
    );
    // The quality section is the one mentioning data_quality_flag.
    const qualSection = [...container.querySelectorAll('.fm-section')].find((s) =>
      s.textContent.includes('data_quality_flag')
    );
    const box = qualSection.querySelector('.fm-grid input[type="checkbox"]');
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    expect(box.checked).toBe(false);
    expect(qualSection.textContent).toContain('de 11 selecionadas');
  });
});

describe('FilterMenu — período', () => {
  it('clicking a quick-range chip activates it and updates the dates', () => {
    const { container } = render(
      <FilterMenu open banco="ibge_pevs" value={null} onClose={() => {}} onApply={() => {}} />
    );
    const quick = container.querySelector('.fm-quick');
    const tenYears = [...quick.querySelectorAll('button')].find((b) =>
      b.textContent.includes('10 anos')
    );
    expect(tenYears).toBeTruthy();
    fireEvent.click(tenYears);
    expect(tenYears.classList.contains('on')).toBe(true);
    // 10-year window off the 2024 upper bound → 2015-01 in the start input.
    const start = container.querySelector('#fm-start');
    expect(start.value).toBe('2015-01');
  });

  it('typing a start date later than the end clamps the end forward', () => {
    const { container } = render(
      <FilterMenu open banco="ibge_pevs" value={null} onClose={() => {}} onApply={() => {}} />
    );
    const start = container.querySelector('#fm-start');
    const end = container.querySelector('#fm-end');
    fireEvent.change(start, { target: { value: '2030-06' } });
    expect(end.value).toBe('2030-06'); // clamped to keep start ≤ end
  });
});

describe('FilterMenu — fluxo (trade banco)', () => {
  it('renders the Fluxo segment for a trade banco and lets the user pick a direction', () => {
    const onApply = vi.fn();
    const { container } = render(
      <FilterMenu open banco="mdic_comex" value={null} onClose={() => {}} onApply={onApply} />
    );
    // COMEX provides flow → the segmented control is present.
    const seg = container.querySelector('.seg');
    expect(seg).toBeTruthy();
    const exportBtn = [...seg.querySelectorAll('.seg-opt')].find((b) => b.textContent === 'Exportação');
    expect(exportBtn).toBeTruthy();
    fireEvent.click(exportBtn);
    expect(exportBtn.classList.contains('on')).toBe(true);

    // COMEX is a UF-level banco (geoLevel='uf') → no Municípios column.
    const titles = [...container.querySelectorAll('.fm-geo-title')].map((n) => n.textContent);
    expect(titles).not.toContain('Municípios');

    fireEvent.click(container.querySelector('.btn-primary'));
    expect(onApply.mock.calls[0][0].flow).toBe('export');
  });
});

describe('FilterMenu — footer actions', () => {
  it('"Aplicar filtros" emits a chip summary + raw filter and closes', () => {
    const onApply = vi.fn();
    const onClose = vi.fn();
    const { container } = render(
      <FilterMenu open banco="ibge_pevs" value={null} onClose={onClose} onApply={onApply} />
    );
    fireEvent.click(container.querySelector('.btn-primary'));
    expect(onApply).toHaveBeenCalledTimes(1);
    const payload = onApply.mock.calls[0][0];
    // Display chips.
    expect(payload.products).toContain('Todos (3)');
    expect(payload.quality).toContain('Todas (11)');
    expect(payload.period).toBe('1997–2024');
    // Raw filter dims: a FULL selection now normalizes to null = "all" (no narrowing),
    // so the share URL/data layer treat it identically to "untouched" (L2).
    expect(payload.basket).toBeNull();
    expect(payload.startDate).toBeTruthy();
    expect(onClose).toHaveBeenCalled();
  });

  it('"Cancelar" closes without applying', () => {
    const onApply = vi.fn();
    const onClose = vi.fn();
    const { container } = render(
      <FilterMenu open banco="ibge_pevs" value={null} onClose={onClose} onApply={onApply} />
    );
    fireEvent.click(container.querySelector('.btn-secondary'));
    expect(onClose).toHaveBeenCalled();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('"Redefinir campos" resets a narrowed selection back to all-selected', () => {
    const { container } = render(
      <FilterMenu open banco="ibge_pevs" value={null} onClose={() => {}} onApply={() => {}} />
    );
    // Narrow the basket first.
    const firstBox = container.querySelector('.fm-grid input[type="checkbox"]');
    fireEvent.click(firstBox);
    expect(container.textContent).toContain('2 de 3 selecionados');
    // Restore.
    fireEvent.click(container.querySelector('.btn-ghost'));
    expect(container.textContent).toContain('3 de 3 selecionados');
  });

  it('clicking the backdrop and the × close the modal', () => {
    const onClose = vi.fn();
    const { container } = render(
      <FilterMenu open banco="ibge_pevs" value={null} onClose={onClose} onApply={() => {}} />
    );
    fireEvent.click(container.querySelector('.fm-close'));
    fireEvent.click(container.querySelector('.fm-backdrop'));
    expect(onClose.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('does NOT close when the modal body itself is clicked (stopPropagation)', () => {
    const onClose = vi.fn();
    const { container } = render(
      <FilterMenu open banco="ibge_pevs" value={null} onClose={onClose} onApply={() => {}} />
    );
    fireEvent.click(container.querySelector('.fm-modal'));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on the Escape key', () => {
    const onClose = vi.fn();
    render(<FilterMenu open banco="ibge_pevs" value={null} onClose={onClose} onApply={() => {}} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});

describe('FilterMenu — seeding from an applied value (deep link / prior apply)', () => {
  it('seeds the draft from value.basket / value.flags so it mirrors the live filter', () => {
    const { container } = render(
      <FilterMenu
        open
        banco="ibge_pevs"
        value={{ basket: ['001'], flags: ['OK', 'INCOMPLETE'], startDate: '2010-01', endDate: '2020-12' }}
        onClose={() => {}}
        onApply={() => {}}
      />
    );
    // Only one product pre-selected.
    expect(container.textContent).toContain('1 de 3 selecionados');
    // Two flags pre-selected.
    expect(container.textContent).toContain('2 de 11 selecionadas');
    // Custom date range restored.
    expect(container.querySelector('#fm-start').value).toBe('2010-01');
    expect(container.querySelector('#fm-end').value).toBe('2020-12');
  });
});

describe('FilterMenu — "soon" banco preview', () => {
  it('renders the read-only dimension preview (no functional filter sections)', () => {
    const { container } = render(
      <FilterMenu open banco="sefaz_nf" value={null} onClose={() => {}} onApply={() => {}} />
    );
    expect(container.querySelector('#fm-title').textContent).toBe('Dimensões filtráveis');
    expect(container.querySelector('.fm-preview')).toBeTruthy();
    // The stub banco has no maturity yet, so the badge keeps the old text.
    expect(container.querySelector('.fm-preview-badge').textContent).toBe('Em breve');
    // The schema dims surface read-only (label + column).
    expect(container.textContent).toContain('UF de origem');
    expect(container.textContent).toContain('uf_origem');
    // Not a planned schema: no claim that the names are provisional.
    expect(container.textContent).not.toContain('provisórios');
    // The preview footer has a single "Entendi" action, not the apply/cancel trio.
    expect(container.querySelector('.fm-preview .btn-primary').textContent).toContain('Entendi');
    expect(container.querySelector('.fm-foot .btn-ghost')).toBeNull();
  });

  it("speaks the researcher's words: availability, pt-BR types, provisional columns", () => {
    // Until v1.108.71 the preview printed the raw type tokens ('multi', 'products'), a fixed
    // "Em breve" badge for a banco the other screens call "Sem previsão" (bancoAvailability),
    // and the sentences "ainda não foi liberado no backend" and "dimensões previstas · scoped
    // a <table>".
    const realSchema = SCHEMA.sefaz_nf;
    const realBanco = BANCOS.sefaz_nf;
    SCHEMA.sefaz_nf = { ...realSchema, planned: true };
    BANCOS.sefaz_nf = { ...realBanco, maturity: 'planejado' };
    window.DIM_TYPE_LABEL = { products: 'lista de produtos', multi: 'seleção múltipla' };
    window.bancoAvailability = (b) => (b.maturity === 'ingestao' ? 'Em breve' : 'Sem previsão');
    try {
      const { container } = render(
        <FilterMenu open banco="sefaz_nf" value={null} onClose={() => {}} onApply={() => {}} />
      );
      const text = container.querySelector('.fm-preview').textContent;
      expect(container.querySelector('.fm-preview-badge').textContent).toBe('Sem previsão');
      // Grouped by tier: the universal 'uf' (multi) before the shared 'prod' (products).
      const types = [...container.querySelectorAll('.fm-preview-dim-type')].map((n) => n.textContent);
      expect(types).toEqual(['seleção múltipla', 'lista de produtos']);
      expect(text).toContain('Este banco ainda não tem dados no painel.');
      expect(text).toContain('Os nomes da tabela e das colunas são provisórios: a tabela ainda não existe.');
      expect(text).toContain('2 dimensões previstas na tabela gold_sefaz_nf_production');
      expect(text).not.toMatch(/\b(scoped|backend)\b/i);
    } finally {
      SCHEMA.sefaz_nf = realSchema;
      BANCOS.sefaz_nf = realBanco;
      delete window.DIM_TYPE_LABEL;
      delete window.bancoAvailability;
    }
  });

  it('the "Entendi" button closes the preview', () => {
    const onClose = vi.fn();
    const { container } = render(
      <FilterMenu open banco="sefaz_nf" value={null} onClose={onClose} onApply={() => {}} />
    );
    fireEvent.click(container.querySelector('.fm-preview .btn-primary'));
    expect(onClose).toHaveBeenCalled();
  });
});

// ── Product tree (multi-tree NCM / HS pickers) ────────────────────────────────
const NCM = [
  { code: '08012100', name: 'Castanha-do-pará com casca', unit: 'kg', family: 'mass' },
  { code: '08012200', name: 'Castanha-do-pará sem casca', unit: 'kg', family: 'mass' },
  { code: '10051000', name: 'Milho para semeadura', unit: 'kg', family: 'mass' },
];

describe('buildProductTree — SH-prefix grouping', () => {
  it('nests 8-digit NCM as SH2 ▸ SH4 ▸ SH6 ▸ leaf and aggregates leafCodes up the path', () => {
    const tree = window.buildProductTree(NCM);
    expect(tree.map((n) => n.id)).toEqual(['08', '10']); // two chapters, sorted
    const ch08 = tree[0];
    expect(ch08.isLeaf).toBe(false);
    expect([...ch08.leafCodes].sort()).toEqual(['08012100', '08012200']);
    const sh4 = ch08.children[0]; // '0801'
    expect(sh4.id).toBe('0801');
    expect(sh4.children.map((n) => n.id)).toEqual(['080121', '080122']); // two SH6 groups
    const leaf = sh4.children[0].children[0];
    expect(leaf.isLeaf).toBe(true);
    expect(leaf.code).toBe('08012100');
    expect(leaf.name).toBe('Castanha-do-pará com casca');
  });

  it('6-digit HS6 codes bottom out as leaves at the SH6 level (2 parent levels)', () => {
    const tree = window.buildProductTree([
      { code: '080121', name: 'com casca' },
      { code: '080122', name: 'sem casca' },
    ]);
    expect(tree[0].id).toBe('08');
    const sh4 = tree[0].children[0]; // '0801'
    expect(sh4.id).toBe('0801');
    expect(sh4.children.every((n) => n.isLeaf)).toBe(true);
    expect(sh4.children.map((n) => n.code)).toEqual(['080121', '080122']);
  });
});

describe('FilterMenu — product tree (multi-tree banco)', () => {
  function stubComexTree() {
    stubRegistry();
    window.bancoById = () => ({
      id: 'mdic_comex', short: 'MDIC COMEX', status: 'live', baseCurrency: 'USD',
      provides: ['product'], maturityDate: null,
    });
    window.filterSchemaFor = () => ({
      dims: [{ id: 'ncm', type: 'multi-tree', tier: 'shared', label: 'Produto · NCM / SH',
               column: 'ncm', hint: 'Hierarquia SH2 ▸ SH4 ▸ SH6 ▸ NCM 8 dígitos.' }],
    });
    window.dataStore = {
      get: () => ({ products: NCM, overviewTS: [{ y: 1997 }, { y: 2024 }] }),
      meta: () => ({ table: 'gold_comex_flows' }),
    };
    window.snapshotFor = () => ({ products: NCM, overviewTS: [{ y: 1997 }, { y: 2024 }] });
    window.geoLevelFor = () => 'uf';
  }

  it('renders a tree (not the flat grid) with collapsed SH2 chapters; leaves hidden', () => {
    stubComexTree();
    const { container } = render(
      <FilterMenu open banco="mdic_comex" value={null} onClose={() => {}} onApply={() => {}} />
    );
    expect(container.querySelector('.fm-tree')).toBeTruthy();
    const names = [...container.querySelectorAll('.fm-tree-row .fm-name')].map((e) => e.textContent);
    // startsWith (not exact) so the assertion survives whether or not SH2 chapter names
    // are loaded (the row label is "08" bare, or "08 · Frutas…" when SH_CHAPTERS is set).
    expect(names.some((n) => n.startsWith('08'))).toBe(true);
    expect(names.some((n) => n.startsWith('10'))).toBe(true);
    // Collapsed → leaf names not yet in the DOM.
    expect(container.textContent).not.toContain('Castanha-do-pará com casca');
    // The hierarchy hint shows in the live menu.
    expect(container.textContent).toContain('Hierarquia SH2');
  });

  it('expanding a chapter reveals its SH4 descendants', () => {
    stubComexTree();
    const { container } = render(
      <FilterMenu open banco="mdic_comex" value={null} onClose={() => {}} onApply={() => {}} />
    );
    const firstToggle = container.querySelector('.fm-tree-tog:not(.spacer)');
    fireEvent.click(firstToggle); // expand '08'
    const names = [...container.querySelectorAll('.fm-tree-row .fm-name')].map((e) => e.textContent);
    expect(names).toContain('0801');
  });

  it('toggling a chapter selects ALL its leaf codes; apply emits the leaf basket', () => {
    stubComexTree();
    const onApply = vi.fn();
    const { container } = render(
      <FilterMenu open banco="mdic_comex" value={{ basket: [] }} onClose={() => {}} onApply={onApply} />
    );
    // Nothing selected (value.basket === []). Click the first chapter's checkbox ('08').
    const firstBox = container.querySelector('.fm-tree-row .fm-check.tree input');
    fireEvent.click(firstBox);
    fireEvent.click(container.querySelector('.btn-primary'));
    const payload = onApply.mock.calls[0][0];
    // '08' expands to its two leaf NCMs (proper subset of the 3 → an array, not null).
    expect([...payload.basket].sort()).toEqual(['08012100', '08012200']);
  });

  it('a search filters the tree to matching branches (auto-expanded)', () => {
    stubComexTree();
    const { container } = render(
      <FilterMenu open banco="mdic_comex" value={null} onClose={() => {}} onApply={() => {}} />
    );
    const search = container.querySelector('.fm-section .fm-search input');
    fireEvent.change(search, { target: { value: 'Milho' } });
    // Only chapter 10's branch remains, auto-expanded down to the leaf.
    expect(container.textContent).toContain('Milho para semeadura');
    const names = [...container.querySelectorAll('.fm-tree-row .fm-name')].map((e) => e.textContent);
    expect(names.some((n) => n.startsWith('10'))).toBe(true);
    expect(names.some((n) => n.startsWith('08'))).toBe(false);
  });

  it('renders the Regime aduaneiro segment + apply emits the customs code (COMTRADE)', () => {
    stubComexTree();
    // COMTRADE-like: carries a regime universe (customs_code); a segment renders.
    window.customsOptionsFor = (id) =>
      id === 'mdic_comex'
        ? [{ value: 'all', label: 'Todos os regimes' }, { value: 'C00', label: 'C00 · Total' },
           { value: 'C03', label: 'C03' }]
        : null;
    const onApply = vi.fn();
    const { container } = render(
      <FilterMenu open banco="mdic_comex" value={null} onClose={() => {}} onApply={onApply} />
    );
    // The Regime section renders with its segment options.
    expect(container.textContent).toContain('Regime aduaneiro');
    const seg = [...container.querySelectorAll('.seg-opt')].find((b) => b.textContent.trim() === 'C03');
    expect(seg).toBeTruthy();
    fireEvent.click(seg);
    fireEvent.click(container.querySelector('.btn-primary'));
    const payload = onApply.mock.calls[0][0];
    expect(payload.customs).toBe('C03'); // server-side regime emitted
    // 'all' (default) would be omitted; a specific regime travels.
  });

  it('renders the Tipo de mercado segment + apply emits the market (COMTRADE)', () => {
    stubComexTree();
    window.marketOptionsFor = (id) =>
      id === 'mdic_comex'
        ? [{ value: 'all', label: 'Todos' }, { value: 'consumo', label: 'Consumo' },
           { value: 'processamento', label: 'Processamento' }]
        : null;
    const onApply = vi.fn();
    const { container } = render(
      <FilterMenu open banco="mdic_comex" value={null} onClose={() => {}} onApply={onApply} />
    );
    expect(container.textContent).toContain('Tipo de mercado');
    const seg = [...container.querySelectorAll('.seg-opt')].find((b) => b.textContent.trim() === 'Processamento');
    expect(seg).toBeTruthy();
    fireEvent.click(seg);
    fireEvent.click(container.querySelector('.btn-primary'));
    expect(onApply.mock.calls[0][0].market).toBe('processamento'); // server-side market emitted
  });

  it('labels SH2 chapters with their pt-BR name when SH_CHAPTERS is loaded', () => {
    stubComexTree();
    window.SH_CHAPTERS = { '08': 'Frutas; cascas de cítricos e melões', '10': 'Cereais' };
    try {
      const { container } = render(
        <FilterMenu open banco="mdic_comex" value={null} onClose={() => {}} onApply={() => {}} />
      );
      const names = [...container.querySelectorAll('.fm-tree-row .fm-name')].map((e) => e.textContent);
      expect(names).toContain('08 · Frutas; cascas de cítricos e melões');
      expect(names).toContain('10 · Cereais');
    } finally {
      delete window.SH_CHAPTERS; // don't leak into sibling tests
    }
  });
});

// ── "Aplicar" with no change at all must not touch the geography (v1.93.7) ───────────
// A sub-UF facet was judged against the whole of Brazil, so every mesorregião of the
// selected state looked like a narrowing: in production "Editar filtros → Aplicar" turned
// "Brasil › Norte › Pará" into "… › 56 recortes › 144 municípios". In this 2-município mesh
// Pará's one mesorregião is 1 of 2, the same shape.
describe('FilterMenu — Aplicar sem mudanças devolve a mesma geografia', () => {
  const apply = (value, banco = 'ibge_pevs') => {
    const onApply = vi.fn();
    const { container } = render(
      <FilterMenu open banco={banco} value={value} onClose={() => {}} onApply={onApply} />,
    );
    fireEvent.click(container.querySelector('.btn-primary'));
    return onApply.mock.calls[0][0];
  };

  it('Brasil › Norte › Pará volta igual, sem recortes nem municípios explícitos', () => {
    const out = apply({ regions: ['N'], states: ['PA'] });
    expect(out.regions).toEqual(['N']);
    expect(out.states).toEqual(['PA']);
    for (const k of ['mesos', 'micros', 'inters', 'imediatas', 'munis']) {
      expect(out[k], k).toBeNull();
    }
  });

  it('no Brasil, sem nada escolhido, devolve "sem recorte de região" e não as cinco (v1.93.8)', () => {
    // The five regions came back as a list, and Geografia read "a region is selected" and
    // dropped from the regions map to the states map.
    const out = apply(null);
    expect(out.regions).toBeNull();
    expect(out.states).toBeNull();
  });

  it('um recorte de regiões continua sendo gravado', () => {
    const out = apply({ regions: ['N', 'NE'] });
    expect(out.regions).toEqual(['N', 'NE']);
  });

  it('um recorte de verdade continua sendo gravado', () => {
    // Pará and São Paulo selected, only Pará's mesorregião kept: that excludes São Paulo's,
    // so it IS a narrowing and must travel.
    const out = apply({ states: ['PA', 'SP'], mesos: ['1506'] });
    expect(out.mesos).toEqual(['1506']);
  });

  it('não inventa "mundo" no país reporter de um banco que não tem esse eixo', () => {
    // An IBGE banco has no reporter universe; the draft's default {Brasil} is 1 >= 0 and
    // used to come out as '__all__', writing rp=ALL into every URL after an "Aplicar".
    const out = apply({ regions: ['N'], states: ['PA'] });
    expect(out.reporters).toBeUndefined();
    expect(out.partners).toBeNull();
  });
});

// ── "País declarante" (v1.108.52) ──────────────────────────────────────────────────────────
// The UN COMTRADE country filter said "País reporter" and counted "2 reporters" until
// v1.108.52, when Igor chose "país declarante", one term everywhere. The count is a template
// literal with no Portuguese marker, which the editorial sweep's extraction skips: this
// group is what keeps it in Portuguese.
describe('FilterMenu — o país declarante do UN COMTRADE', () => {
  const PAISES = [
    { code: '76', iso: 'BRA', name: 'Brasil' },
    { code: '32', iso: 'ARG', name: 'Argentina' },
    { code: '156', iso: 'CHN', name: 'China' },
  ];
  beforeEach(() => {
    window.hasCountryFilters = (b) => b === 'un_comtrade';
    window.comtradeCountries = () => ({ reporters: PAISES, partners: PAISES });
  });
  afterEach(() => {
    delete window.hasCountryFilters;
    delete window.comtradeCountries;
  });

  const secaoPaises = (value) => {
    const r = render(<FilterMenu open banco="un_comtrade" value={value} onClose={() => {}} onApply={() => {}} />);
    return [...r.container.querySelectorAll('.fm-section')]
      .find((s) => s.querySelector('.fm-section-label')?.textContent === 'Países');
  };

  it.each([
    [{ reporters: ['BRA', 'ARG'] }, '2 países declarantes · todos os parceiros'],
    [{ reporters: ['ARG'] }, '1 país declarante · todos os parceiros'],
    // Control: the whole world already called itself "mundo".
    [{ reporters: '__all__' }, 'mundo · todos os parceiros'],
  ])('conta o que foi escolhido: %j → “%s”', (value, meta) => {
    expect(secaoPaises(value).querySelector('.fm-section-meta').textContent).toBe(meta);
  });

  it('a dica e a lista dizem "país declarante", e nada na seção diz "reporter"', () => {
    const s = secaoPaises({});
    expect(s.querySelector('.fm-cascade-hint').textContent)
      .toBe('País declarante = de quem é o comércio (padrão Brasil) · Parceiro = contraparte (padrão todos)');
    expect(s.textContent).toContain('País declarante');
    expect(s.textContent).not.toMatch(/reporter/i);
  });
});

// ── The IBGE mesh in three states (v1.108.1) ───────────────────────────────────────────
// Until v1.108.1 the mesh came back null both in flight and after it failed, so the sub-UF
// columns said "Carregando malha do IBGE…" for good after a failure, and the section header
// said "municípios em breve" in all three cases.
describe('FilterMenu — the IBGE mesh loading, failed or empty', () => {
  const openSubUf = (value = { states: ['PA'] }) => {
    const r = render(<FilterMenu open banco="ibge_pevs" value={value} onClose={() => {}} onApply={() => {}} />);
    fireEvent.click(r.container.querySelector('.fm-subuf-toggle'));
    return r.container;
  };

  it('while it loads, every column and the footer say so', () => {
    stubRegistry({ mesh: null });
    const c = openSubUf();
    expect(c.textContent).toContain('carregando municípios…');
    expect(c.textContent).toContain('Carregando malha do IBGE…');
    expect(c.textContent).toContain('Carregando a malha municipal do IBGE…');
    expect(c.textContent).not.toMatch(/falha|não trouxe/);
  });

  it('when it failed, the failure is named instead of an eternal "carregando"', () => {
    stubRegistry({ meshError: 'HTTP 503' });
    const c = openSubUf();
    expect(c.textContent).toContain('municípios indisponíveis');
    expect(c.textContent).toContain('Malha do IBGE indisponível: falha ao carregar.');
    expect(c.textContent).toContain('Não foi possível carregar a malha municipal do IBGE (falha de rede ou do servidor).');
    expect(c.textContent).not.toMatch(/[Cc]arregando/);
  });

  it('only a mesh that answered with nothing says there is nothing', () => {
    stubRegistry({ mesh: [] });
    const c = openSubUf();
    expect(c.textContent).toContain('nenhum município');
    expect(c.textContent).toContain('A malha municipal do IBGE não trouxe municípios.');
    expect(c.textContent).not.toMatch(/[Cc]arregando|falha/);
  });

  it('an applied sub-UF narrowing survives "Aplicar" while the mesh is failed (nothing is dropped)', () => {
    stubRegistry({ meshError: 'HTTP 503' });
    const onApply = vi.fn();
    const { container } = render(
      <FilterMenu open banco="ibge_pevs" value={{ states: ['PA', 'SP'], mesos: ['1506'] }}
                  onClose={() => {}} onApply={onApply} />,
    );
    fireEvent.click(container.querySelector('.btn-primary'));
    expect(onApply.mock.calls[0][0].mesos).toEqual(['1506']);
  });

  // The data keeps a deep-linked município list through "Aplicar" (above); the chip and the
  // menu's own line must keep saying it. Without the mesh the local Set is never seeded, and
  // until v1.108.1 both read it as no narrowing: "1 nação · 1 UF" over two municípios.
  it.each([
    ['failed', { meshError: 'HTTP 503' }],
    ['on its way', { mesh: null }],
  ])('a deep-linked município list is still named while the mesh is %s', (_, mesh) => {
    stubRegistry(mesh);
    const onApply = vi.fn();
    const { container } = render(
      <FilterMenu open banco="ibge_pevs" value={{ states: ['PA'], munis: ['1505809', '1501808'] }}
                  onClose={() => {}} onApply={onApply} />,
    );
    expect(container.querySelector('.fm-summary').textContent).toContain('1 UF, 2 municípios');
    fireEvent.click(container.querySelector('.btn-primary'));
    const payload = onApply.mock.calls[0][0];
    expect(payload.munis).toEqual(['1505809', '1501808']);
    expect(payload.geo).toBe('1 UF · 2 municípios');
  });
});

// ── Under a PEVS origin, the picker offers only its own products (v1.108.5) ─────────────────
// Until v1.108.4 the picker listed the 10 products under either half and the summary said "10
// produtos (todos)", beside numbers that were already the chosen half's. A product is
// (banco, tabela, código): the origin narrows the LIST, not just the numbers.
describe('FilterMenu — sob uma origem, o seletor oferece só os produtos dela', () => {
  const EXTRACAO = [
    ['3403', 'Açaí (fruto)'], ['3404', 'Castanha-de-caju'], ['3405', 'Castanha-do-pará'],
    ['3433', 'Carvão vegetal'], ['3434', 'Lenha'], ['3435', 'Madeira em tora'],
    ['3450', 'Pinheiro brasileiro (madeira em tora)'],
  ].map(([code, name]) => ({ code, name, unit: 't', family: 'mass', tabela: '289' }));
  const SILVICULTURA = [['3455', 'Carvão vegetal'], ['3456', 'Lenha'], ['3457', 'Madeira em tora']]
    .map(([code, name]) => ({ code, name, unit: 't', family: 'mass', tabela: '291' }));
  const PEVS = [...EXTRACAO, ...SILVICULTURA];
  const codigos = (lista) => lista.map((p) => p.code);

  beforeEach(() => {
    window.TABELA_OPTIONS = {
      ibge_pevs: [
        { value: 'all', label: 'Ambas' },
        { value: '289', label: 'Extração vegetal (nativa)', short: 'extração' },
        { value: '291', label: 'Silvicultura (plantada)', short: 'silvicultura' },
      ],
    };
    window.tabelaOptionsFor = (id) => window.TABELA_OPTIONS[id] || null;
    window.dataStore = {
      get: () => ({ products: PEVS, overviewTS: [{ y: 1986 }, { y: 2025 }] }),
      meta: () => ({ table: 'gold_pevs_production' }),
    };
  });
  afterEach(() => {
    delete window.tabelaOptionsFor;
    delete window.TABELA_OPTIONS;
  });

  const secaoProdutos = (c) => [...c.querySelectorAll('.fm-section')]
    .find((s) => (s.querySelector('.fm-section-label') || {}).textContent?.includes('Produtos'));
  const listados = (c) => [...secaoProdutos(c).querySelectorAll('.fm-grid .fm-code')]
    .map((n) => n.textContent);
  const origem = (c, label) => fireEvent.click(
    [...c.querySelectorAll('.seg-opt')].find((b) => b.textContent === label));
  const caixa = (c, code) => [...secaoProdutos(c).querySelectorAll('.fm-grid .fm-check')]
    .find((l) => l.querySelector('.fm-code').textContent === code).querySelector('input');

  it('Extração vegetal: lista os 7, conta sobre eles, e "todos eles" é aplicado sem recorte', () => {
    const onApply = vi.fn();
    const { container } = render(
      <FilterMenu open banco="ibge_pevs" value={{ tabela: '289' }} onClose={() => {}} onApply={onApply} />,
    );
    expect(listados(container)).toEqual(codigos(EXTRACAO));
    expect(container.textContent).toContain('7 de 7 selecionados');
    expect(container.querySelector('.fm-summary').textContent).toContain('7 produtos (todos)');
    fireEvent.click(container.querySelector('.btn-primary'));
    const payload = onApply.mock.calls[0][0];
    expect(payload.products).toBe('Todos (7)');
    expect(payload.basket).toBeNull();
    expect(payload.tabela).toBe('289');
  });

  it('uma escolha dentro da origem é aplicada como tal, contada sobre a origem', () => {
    const onApply = vi.fn();
    const { container } = render(
      <FilterMenu open banco="ibge_pevs" value={{ tabela: '289' }} onClose={() => {}} onApply={onApply} />,
    );
    fireEvent.click(caixa(container, '3403'));
    expect(container.textContent).toContain('6 de 7 selecionados');
    fireEvent.click(container.querySelector('.btn-primary'));
    const payload = onApply.mock.calls[0][0];
    expect(payload.products).toBe('6 de 7');
    // Extração codes only: the 3 silvicultura ones, ticked in the state, do not come along.
    expect(payload.basket).toEqual(codigos(EXTRACAO).filter((c) => c !== '3403'));
  });

  it('trocar a origem dentro do menu refaz a lista sem perder nenhuma escolha', () => {
    const onApply = vi.fn();
    const { container } = render(
      <FilterMenu open banco="ibge_pevs" value={null} onClose={() => {}} onApply={onApply} />,
    );
    expect(listados(container)).toEqual(codigos(PEVS));
    fireEvent.click(caixa(container, '3456'));               // Lenha, silvicultura
    expect(container.textContent).toContain('9 de 10 selecionados');

    origem(container, 'Extração vegetal (nativa)');
    expect(listados(container)).toEqual(codigos(EXTRACAO));
    expect(container.textContent).toContain('7 de 7 selecionados');

    origem(container, 'Ambas');                               // a Lenha desmarcada segue desmarcada
    expect(container.textContent).toContain('9 de 10 selecionados');

    origem(container, 'Silvicultura (plantada)');
    expect(listados(container)).toEqual(codigos(SILVICULTURA));
    expect(container.textContent).toContain('2 de 3 selecionados');
    fireEvent.click(container.querySelector('.btn-primary'));
    const payload = onApply.mock.calls[0][0];
    expect(payload.tabela).toBe('291');
    expect(payload.basket).toEqual(['3455', '3457']);
    expect(payload.products).toBe('2 de 3');
  });

  it('contraprova: sem origem, a lista e as contagens são as do banco inteiro', () => {
    const onApply = vi.fn();
    const { container } = render(
      <FilterMenu open banco="ibge_pevs" value={null} onClose={() => {}} onApply={onApply} />,
    );
    expect(container.textContent).toContain('10 de 10 selecionados');
    fireEvent.click(container.querySelector('.btn-primary'));
    expect(onApply.mock.calls[0][0].products).toBe('Todos (10)');
    expect(onApply.mock.calls[0][0].basket).toBeNull();
  });
});

// ── The chip states the whole recorte, and publishes it in full for the citation (v1.108.39) ──
// The chip took the facets' text alone: with a mesorregião and a município in it, it said the
// mesorregião and dropped the município, and the citation quoted that. It takes the short form
// of geoDrill.recorteTerritorial now, which counts the municípios the data covers, and publishes
// the long form beside it (`geoLonga`), which the citation quotes. The menu's own line states the
// short form over a facet; under municípios alone it keeps its own count.
describe('FilterMenu — o chip diz o recorte inteiro, e publica a forma longa', () => {
  const linha = (cityCode, cityName, uf, meso) => ({
    cityCode, cityName, uf, meso: { code: meso[0], name: meso[1] },
    micro: { code: `${meso[0]}0`, name: `Micro ${meso[1]}` },
    intermediaria: { code: `${meso[0]}1`, name: `Int ${meso[1]}` },
    imediata: { code: `${meso[0]}2`, name: `Ime ${meso[1]}` },
  });
  // IBGE's own codes and names (production mesh, 2026-12-04); four mesorregiões of the Pará.
  const MALHA = [
    linha('1501402', 'Belém', 'PA', ['1503', 'Metropolitana de Belém']),
    linha('1500800', 'Ananindeua', 'PA', ['1503', 'Metropolitana de Belém']),
    linha('1501808', 'Breves', 'PA', ['1502', 'Marajó']),
    linha('1504505', 'Melgaço', 'PA', ['1502', 'Marajó']),
    linha('1500107', 'Abaetetuba', 'PA', ['1504', 'Nordeste Paraense']),
    linha('1500602', 'Altamira', 'PA', ['1505', 'Sudoeste Paraense']),
    linha('3550308', 'São Paulo', 'SP', ['3515', 'Metropolitana de São Paulo']),
  ];
  beforeAll(async () => {
    await import('./geoDrill.js');     // window.recorteTerritorial
    await import('./dataFilters.js');  // window.municipiosDoRecorte
  });
  const aplicar = (value) => {
    stubRegistry({ mesh: MALHA });
    const onApply = vi.fn();
    const { container } = render(
      <FilterMenu open banco="ibge_pevs" value={value} onClose={() => {}} onApply={onApply} />,
    );
    const linhaDoMenu = container.querySelector('.fm-summary').textContent;
    fireEvent.click(container.querySelector('.btn-primary'));
    return { aplicado: onApply.mock.calls[0][0], linhaDoMenu };
  };

  it('mesorregião e município: o chip conta o município, a forma longa o nomeia', () => {
    const { aplicado, linhaDoMenu } = aplicar({ states: ['PA'], mesos: ['1503'], munis: ['1501402'] });
    expect(aplicado.geo).toBe('Metropolitana de Belém (PA) · 1 município');
    expect(aplicado.geoLonga).toBe('Metropolitana de Belém (PA) · Belém (PA)');
    expect(linhaDoMenu).toContain('Metropolitana de Belém (PA) · 1 município');
  });

  it('só municípios: "1 UF · 2 municípios" no chip, os nomes na forma longa', () => {
    const { aplicado, linhaDoMenu } = aplicar({ states: ['PA'], munis: ['1501808', '1504505'] });
    expect(aplicado.geo).toBe('1 UF · 2 municípios');
    expect(aplicado.geoLonga).toBe('Breves (PA) e Melgaço (PA)');
    // The menu's line keeps its own wording for municípios alone.
    expect(linhaDoMenu).toContain('1 nação(ões), 1 UF, 2 municípios');
  });

  it('três mesorregiões: o chip conta como sempre, a forma longa nomeia cada uma', () => {
    const { aplicado } = aplicar({ states: ['PA'], mesos: ['1503', '1502', '1504'] });
    expect(aplicado.geo).toBe('3 recortes (PA)');
    expect(aplicado.geoLonga).toBe('Marajó, Metropolitana de Belém e Nordeste Paraense (PA)');
  });

  // Until v1.108.61 a selection of UFs had no long form either, and the citation quoted the
  // chip's count. It names the UFs now (filterSummary.geoLongText).
  it('sem recorte abaixo da UF, a forma longa diz a UF que o chip conta', () => {
    const { aplicado } = aplicar({ states: ['PA'] });
    expect(aplicado.geo).toBe('1 nação · 1 UF');
    expect(aplicado.geoLonga).toBe('PA');
  });

  // v1.108.61: the município list follows the chosen UFs (useGeoCascade), so a UF alone holds its
  // own municípios, fewer than the mesh's. The menu measured that list against the whole mesh, and
  // a UF with no município chosen read as a município recorte: "1 UF · 6 municípios" on the chip
  // after "Aplicar" (in production, the Pará's 144), and on the menu's line, while a link to the
  // same UF said "1 nação · 1 UF". The universe is what the chosen UFs can show, the rule
  // facetNarrows already followed (v1.93.7), and the selection publishes no município.
  it('uma UF sem município escolhido não vira recorte de municípios, no chip nem na linha', () => {
    const { aplicado, linhaDoMenu } = aplicar({ states: ['PA'] });
    expect(aplicado.geo).toBe('1 nação · 1 UF');
    expect(linhaDoMenu).toContain('1 nação(ões), 1 UF, todos os municípios');
    expect(aplicado.munis).toBeNull();
    // A município left out is still a recorte, counted against the Pará's six.
    const dois = aplicar({ states: ['PA'], munis: ['1501808', '1504505'] });
    expect(dois.aplicado.geo).toBe('1 UF · 2 municípios');
  });

  it('sem recorte e com todas as UFs não há forma longa: a citação cita o chip', () => {
    const { aplicado } = aplicar(null);
    expect(aplicado.geo).toBe('Brasil · 27 UFs');
    expect(aplicado.geoLonga).toBeNull();
  });
});

// ── A whole region is named on the chip and on the menu's line (v1.108.61) ────────────────
// The menu counted the UFs ("1 nação · 9 UFs") however they were chosen, and the citation quotes
// the chip it publishes. The text reads the selected UFs, never the region boxes, so the
// Nordeste is named whether it came as a region (the map, a link with `rg=NE`) or as its nine
// UFs chosen one by one. The registries and the prose list are the real ones (vitest.setup.js).
describe('FilterMenu — a whole region is named on the chip and on the menu line (v1.108.61)', () => {
  const ufsOf = (region) => window.UF_DATA.filter((u) => u.region === region).map((u) => u.uf);
  const aplicar = (value) => {
    const onApply = vi.fn();
    const { container } = render(
      <FilterMenu open banco="mdic_comex" value={value} onClose={() => {}} onApply={onApply} />,
    );
    const linhaDoMenu = container.querySelector('.fm-summary').textContent;
    fireEvent.click(container.querySelector('.btn-primary'));
    return { aplicado: onApply.mock.calls[0][0], linhaDoMenu };
  };

  it('the Nordeste as the map and a link write it, region and states: "Nordeste"', () => {
    const { aplicado, linhaDoMenu } = aplicar({ regions: ['NE'], states: ufsOf('NE') });
    expect(aplicado.geo).toBe('Nordeste');
    expect(linhaDoMenu).toMatch(/ · Nordeste$/);
    // The citation's long form names it too (filterSummary.geoLongText).
    expect(aplicado.geoLonga).toBe('Nordeste');
    expect(aplicado.states).toHaveLength(9);
  });

  it('its nine UFs with no region given: still "Nordeste"', () => {
    expect(aplicar({ states: ufsOf('NE') }).aplicado.geo).toBe('Nordeste');
  });

  it('two whole regions: "Nordeste e Sul"; one more UF: counted beside them', () => {
    expect(aplicar({ states: [...ufsOf('S'), ...ufsOf('NE')] }).aplicado.geo).toBe('Nordeste e Sul');
    const { aplicado, linhaDoMenu } = aplicar({ states: [...ufsOf('NE'), 'MG'] });
    expect(aplicado.geo).toBe('Nordeste e mais 1 UF');
    expect(linhaDoMenu).toMatch(/ · Nordeste e mais 1 UF$/);
  });

  it('a partial selection keeps the count, on the chip and on the line', () => {
    const { aplicado, linhaDoMenu } = aplicar({ states: ['BA', 'CE', 'PE'] });
    expect(aplicado.geo).toBe('1 nação · 3 UFs');
    expect(linhaDoMenu).toMatch(/ · 1 nação\(ões\), 3 UFs$/);
  });

  // v1.108.61: the ABNT citation quotes `geoLonga` before the chip, and it names what the chip
  // counts: every UF by abbreviation, a whole region by its name (filterSummary.geoLongText).
  it('the citation names what the chip counts: one UF, several, a region with a loose UF', () => {
    const casos = [
      [['PE'], '1 nação · 1 UF', 'PE'],
      [['BA', 'CE', 'PE'], '1 nação · 3 UFs', 'BA, CE e PE'],
      [[...ufsOf('NE'), 'MG'], 'Nordeste e mais 1 UF', 'Nordeste e MG'],
      [[...ufsOf('S'), ...ufsOf('NE')], 'Nordeste e Sul', 'Nordeste e Sul'],
    ];
    for (const [states, chip, longa] of casos) {
      const { aplicado } = aplicar({ states });
      expect([aplicado.geo, aplicado.geoLonga]).toEqual([chip, longa]);
    }
  });

  it('every UF: no long form, and the citation quotes the chip, as before', () => {
    const { aplicado } = aplicar(null);
    expect([aplicado.geo, aplicado.geoLonga]).toEqual(['Brasil · 27 UFs', null]);
  });
});
