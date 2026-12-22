// AppShell.cov.test.jsx — coverage for the institutional chrome (AppShell.jsx, 0%
// before this file). AppShell is a side-effect module that registers window.AppShell;
// it reads a swarm of window.* registry helpers (VIEW_GROUPS / viewById / viewLabel /
// BANCOS / bancoById / visibleBancos / metricById / viewAppliesTo / crossViewApplies /
// bancosSupporting / missingCapsLabel / dataStore / urlEncodeState …) and composed
// widgets (Icon / MaturityTag / UsageDot / MaturityTag / FeedbackModal). We stub all of
// those as plain globals (matching the sibling MainScreen/ViewAbout patterns) and drive
// the interactive branches:
//   • chrome render (header band, sidebar items, topnav trigger, footer)
//   • the mobile off-canvas drawer (hamburger → .body.nav-open + .sidebar-backdrop;
//     close via backdrop / nav-item tap / Escape)  ← the PR #180 drawer, untested
//   • sidebar banco selection (setDatabase + setInfoPage(null)) + info-page selection
//   • topnav open + view pick (setView) + single-vs-multi visibleGroups filtering
//   • citation modal: open, render, close via backdrop / Fechar / Escape keydown effect
//   • the SidebarResizer pointer drag + double-click reset (--sidebar-w + localStorage)
//   • cross-fonte indicators: the picker (crossState.series → seriesCountByBanco) and
//     the analytical fixed-sources path
//   • share + cite copy + the window.openFeedback global + the Reportar trigger

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';

// The REAL trade-label resolver — the citation and the chip row read the SAME one, so a
// stub here could make them agree in the test and disagree in the product.
import './chipFmt.js';
import './scopeChips.js';
import './filtersSchema.js';
// The geography texts the reference quotes, as the chip paths write them (v1.108.61).
import './filterSummary.js';
// What the five analytical cross perspectives draw, and their link keys (v1.108.64).
import './crossAnalysis.js';

const BANCOS = [
  { id: 'ibge_pevs', short: 'IBGE PEVS', label: 'Produção · Extração vegetal', maturity: 'estavel', status: 'live' },
  { id: 'comex', short: 'COMEX', label: 'Comércio · Exportações', maturity: 'beta', status: 'live', provides: ['product', 'flow', 'partner'] },
];

const VIEW_GROUPS = [
  {
    id: 'aggregate',
    label: 'Análise agregada',
    hint: 'cesta',
    views: [
      { id: 'overview', label: 'Visão geral', desc: 'Resumo consolidado.', status: 'live' },
      { id: 'soon_view', label: 'Em breve', desc: 'Futuro.', status: 'soon' },
    ],
  },
  {
    id: 'crosssource',
    label: 'Análise cruzada',
    hint: 'entre fontes',
    views: [
      { id: 'cross_source', label: 'Cruzamento entre fontes', desc: 'Monte as séries.', crossBanco: true },
      { id: 'chain_balance', label: 'Balanço da cadeia', desc: 'Cadeia.', crossBanco: true, sources: ['ibge_pevs', 'comex'] },
    ],
  },
];

const VIEW_BY_ID = Object.fromEntries(
  VIEW_GROUPS.flatMap((g) => g.views.map((v) => [v.id, { ...v, group: g }])),
);

function stubGlobals() {
  // Composed widgets — rendered as readable DOM so the chrome mounts in jsdom.
  window.Icon = ({ name }) => <i className="icon" data-icon={name} />;
  window.MaturityTag = ({ banco }) => <span className="mat-tag">{banco?.maturity || '…'}</span>;
  window.UsageDot = ({ active }) => <span className="usage-dot" data-active={!!active} />;
  window.FeedbackModal = ({ open, context }) =>
    open ? <div className="feedback-modal" data-view={context?.view || ''} data-banco={context?.banco || ''} /> : null;

  // Registry helpers.
  window.VIEW_GROUPS = VIEW_GROUPS;
  window.BANCOS = BANCOS;
  window.visibleBancos = () => BANCOS;
  window.viewById = (id) => VIEW_BY_ID[id] || null;
  window.viewLabel = (id) => VIEW_BY_ID[id]?.label || id;
  window.bancoById = (id) => BANCOS.find((b) => b.id === id) || null;
  window.metricById = (b, m) => ({ label: `métrica ${m}` });
  window.viewAppliesTo = () => ({ applies: true, missing: [] });
  window.crossViewApplies = () => ({ usable: true, state: 'ok', reason: '' });
  window.bancosSupporting = () => [BANCOS[1]];
  window.missingCapsLabel = (m) => (m || []).join(', ') || '—';
  window.dataStore = { get: () => null, meta: () => null };
  // urlState codec — present so buildPermalink returns a real URL (share + cite "Disponível em").
  window.urlEncodeArr = (a) => (a == null ? '' : a.length ? a.join(',') : '-');
  window.urlEncodeState = (state) =>
    Object.entries(state)
      .filter(([, v]) => v !== '' && v != null)
      .map(([k, v]) => `${k}=${v}`)
      .join('&');
  // The shared single encoder buildPermalink now delegates to (urlState.buildUrlState);
  // stub the fields it needs so the permalink resolves to a real URL in the test.
  window.MN_URL_CAP = 200;
  window.buildUrlState = ({ view, database, infoPage, summary }) => ({
    v: view, b: database, ip: infoPage,
    pb: window.urlEncodeArr(summary?.basket),
    st: window.urlEncodeArr(summary?.states),
    mn: window.urlEncodeArr(summary?.munis),
  });
}

const baseProps = () => ({
  view: 'overview',
  setView: vi.fn(),
  database: 'ibge_pevs',
  setDatabase: vi.fn(),
  infoPage: null,
  setInfoPage: vi.fn(),
  summary: { startDate: '2010', endDate: '2024', products: 'Açaí', geo: 'PA' },
  conventions: { currency: 'BRL', correction: 'IPCA', units: { mass: 't', volume: 'm³' }, autoScale: true },
  crossState: { series: [], mode: '', y0: '', y1: '' },
  mode: 'single',
  setMode: vi.fn(),
});

let AppShell;

beforeEach(async () => {
  // The CSV confirmation window is mounted BY the AppShell (window.CsvExportModal); without
  // this import it would be `undefined` and clicking the export would open nothing — the test
  // would pass through the absence of a window, not through behaviour.
  await import('./CsvExportModal.jsx');
  await import('./AppShell.jsx'); // registers window.AppShell
  AppShell = window.AppShell;
  stubGlobals();
  // Clipboard stub so onShare / onCopyCite don't throw in jsdom.
  if (!navigator.clipboard) {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    });
  } else {
    navigator.clipboard.writeText = vi.fn().mockResolvedValue(undefined);
  }
});

afterEach(() => {
  cleanup();
  localStorage.removeItem('embrapa:sidebarW');
  delete window.openFeedback;
});

describe('AppShell — chrome render', () => {
  it('renders header band, sidebar bancos, topnav trigger and the footer tríade', () => {
    const { container } = render(
      <AppShell {...baseProps()}>
        <div className="child-content">conteúdo</div>
      </AppShell>,
    );
    // Header band.
    expect(container.querySelector('.topbar')).toBeTruthy();
    expect(container.querySelector('.topbar-hamburger')).toBeTruthy();
    expect(container.querySelector('.product-name')).toBeTruthy();
    // Sidebar single-mode banco items.
    const items = [...container.querySelectorAll('.side-item-l')].map((e) => e.textContent);
    expect(items).toContain('IBGE PEVS');
    expect(items).toContain('COMEX');
    // The active banco gets the 'active' class.
    expect(container.querySelector('.side-item.active')).toBeTruthy();
    // Topnav trigger shows the active group + view labels.
    expect(container.textContent).toContain('Análise agregada');
    expect(container.textContent).toContain('Visão geral');
    // The children render in the content slot.
    expect(container.querySelector('.child-content')).toBeTruthy();
    // Footer.
    expect(container.querySelector('.footer')).toBeTruthy();
    // The resizer handle is present.
    expect(container.querySelector('.sidebar-resizer')).toBeTruthy();
    // The feedback modal is mounted but closed (stub renders nothing).
    expect(container.querySelector('.feedback-modal')).toBeNull();
  });

  it('registers window.openFeedback on mount and removes it on unmount', () => {
    const { unmount } = render(<AppShell {...baseProps()} />);
    expect(typeof window.openFeedback).toBe('function');
    unmount();
    expect(window.openFeedback).toBeUndefined();
  });
});

describe('AppShell — mobile off-canvas drawer (PR #180)', () => {
  it('opens the drawer on the hamburger and adds the nav-open class + backdrop', () => {
    const { container } = render(<AppShell {...baseProps()} />);
    expect(container.querySelector('.body.nav-open')).toBeNull();
    expect(container.querySelector('.sidebar-backdrop')).toBeNull();

    fireEvent.click(container.querySelector('.topbar-hamburger'));
    expect(container.querySelector('.body.nav-open')).toBeTruthy();
    expect(container.querySelector('.sidebar-backdrop')).toBeTruthy();
    expect(container.querySelector('.topbar-hamburger').getAttribute('aria-expanded')).toBe('true');
  });

  it('closes the drawer when the backdrop is clicked', () => {
    const { container } = render(<AppShell {...baseProps()} />);
    fireEvent.click(container.querySelector('.topbar-hamburger'));
    fireEvent.click(container.querySelector('.sidebar-backdrop'));
    expect(container.querySelector('.body.nav-open')).toBeNull();
  });

  it('closes the drawer when a sidebar item is tapped (.side-item delegate)', () => {
    const { container } = render(<AppShell {...baseProps()} />);
    fireEvent.click(container.querySelector('.topbar-hamburger'));
    expect(container.querySelector('.body.nav-open')).toBeTruthy();
    // Click inside a .side-item — the aside's onClick closest('.side-item') closes it.
    fireEvent.click(container.querySelector('.side-item'));
    expect(container.querySelector('.body.nav-open')).toBeNull();
  });

  it('closes the drawer on the Escape key (sideNavOpen effect)', () => {
    const { container } = render(<AppShell {...baseProps()} />);
    fireEvent.click(container.querySelector('.topbar-hamburger'));
    expect(container.querySelector('.body.nav-open')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(container.querySelector('.body.nav-open')).toBeNull();
  });

  it('clicking a non-side-item region of the aside does NOT close the drawer', () => {
    const { container } = render(<AppShell {...baseProps()} />);
    fireEvent.click(container.querySelector('.topbar-hamburger'));
    // .side-section is not a .side-item → closest returns null → stays open.
    fireEvent.click(container.querySelector('.side-section'));
    expect(container.querySelector('.body.nav-open')).toBeTruthy();
  });
});

describe('AppShell — sidebar + topnav selection', () => {
  it('selecting a banco calls setDatabase and clears the info page', () => {
    const props = baseProps();
    const { container } = render(<AppShell {...props} />);
    const comex = [...container.querySelectorAll('.side-item')].find((el) =>
      el.textContent.includes('COMEX'),
    );
    fireEvent.click(comex);
    expect(props.setDatabase).toHaveBeenCalledWith('comex');
    expect(props.setInfoPage).toHaveBeenCalledWith(null);
  });

  it('Enter on a banco item activates it via the clickable() keyboard handler', () => {
    const props = baseProps();
    const { container } = render(<AppShell {...props} />);
    const comex = [...container.querySelectorAll('.side-item')].find((el) =>
      el.textContent.includes('COMEX'),
    );
    fireEvent.keyDown(comex, { key: 'Enter' });
    expect(props.setDatabase).toHaveBeenCalledWith('comex');
    // Space also activates.
    props.setDatabase.mockClear();
    fireEvent.keyDown(comex, { key: ' ' });
    expect(props.setDatabase).toHaveBeenCalledWith('comex');
    // A non-activating key is ignored.
    props.setDatabase.mockClear();
    fireEvent.keyDown(comex, { key: 'a' });
    expect(props.setDatabase).not.toHaveBeenCalled();
  });

  it('selecting an info page (Sobre / Glossário / Cadastro) calls setInfoPage', () => {
    const props = baseProps();
    const { container } = render(<AppShell {...props} />);
    const cadastro = [...container.querySelectorAll('.side-item')].find((el) =>
      el.textContent.includes('Cadastro de produtos'),
    );
    fireEvent.click(cadastro);
    expect(props.setInfoPage).toHaveBeenCalledWith('cadastro_produtos');

    const glossary = [...container.querySelectorAll('.side-item')].find((el) =>
      el.textContent.includes('Glossário global'),
    );
    fireEvent.click(glossary);
    expect(props.setInfoPage).toHaveBeenCalledWith('glossary');
  });

  it('clicking the brand logo routes to the "about" info page', () => {
    const props = baseProps();
    const { container } = render(<AppShell {...props} />);
    fireEvent.click(container.querySelector('.brand-btn'));
    expect(props.setInfoPage).toHaveBeenCalledWith('about');
  });

  it('opens the topnav and picks a view → setView + setInfoPage(null) + closes the menu', () => {
    const props = baseProps();
    const { container } = render(<AppShell {...props} />);
    fireEvent.click(container.querySelector('.topnav-trigger'));
    expect(container.querySelector('.topnav-menu')).toBeTruthy();
    // The single-mode menu lists the aggregate group's views (overview + soon).
    const overviewOpt = [...container.querySelectorAll('.topnav-opt')].find((b) =>
      b.textContent.includes('Visão geral'),
    );
    fireEvent.click(overviewOpt);
    expect(props.setView).toHaveBeenCalledWith('overview');
    expect(props.setInfoPage).toHaveBeenCalledWith(null);
    // Menu closed after pick.
    expect(container.querySelector('.topnav-menu')).toBeNull();
  });

  it('clicking the topnav scrim closes the menu', () => {
    const { container } = render(<AppShell {...baseProps()} />);
    fireEvent.click(container.querySelector('.topnav-trigger'));
    fireEvent.click(container.querySelector('.topnav-scrim'));
    expect(container.querySelector('.topnav-menu')).toBeNull();
  });

  it('a disabled cross-source option does not fire pickView', () => {
    // Make the cross picker non-usable so it renders disabled in multi mode.
    window.crossViewApplies = () => ({ usable: false, state: 'na', reason: 'precisa de ≥2 séries' });
    const props = baseProps();
    props.mode = 'multi';
    props.view = 'cross_source';
    const { container } = render(<AppShell {...props} />);
    fireEvent.click(container.querySelector('.topnav-trigger'));
    const disabledOpt = container.querySelector('.topnav-opt[disabled]');
    expect(disabledOpt).toBeTruthy();
    fireEvent.click(disabledOpt);
    expect(props.setView).not.toHaveBeenCalled();
  });

  it('a single-mode "não se aplica" view stays clickable and lists supporting bancos', () => {
    window.viewAppliesTo = () => ({ applies: false, missing: ['flow'] });
    const props = baseProps();
    const { container } = render(<AppShell {...props} />);
    fireEvent.click(container.querySelector('.topnav-trigger'));
    // The supporters line ("disponível em …") renders for an N/A single-mode view.
    expect(container.textContent).toContain('disponível em');
    const naOpt = [...container.querySelectorAll('.topnav-opt')].find((b) =>
      b.textContent.includes('Visão geral'),
    );
    fireEvent.click(naOpt);
    expect(props.setView).toHaveBeenCalledWith('overview');
  });
});

describe('AppShell — mode filtering (single vs multi)', () => {
  it('single mode shows the non-cross group; the mode switch toggles to multi', () => {
    const props = baseProps();
    const { container } = render(<AppShell {...props} />);
    fireEvent.click(container.querySelector('.topnav-trigger'));
    // Single mode → aggregate group visible, cross group filtered out.
    expect(container.textContent).toContain('Análise agregada');
    expect(container.textContent).not.toContain('Cruzamento entre fontes');

    // Click the "Multi-fonte" mode tab.
    const multiTab = [...container.querySelectorAll('.mode-opt')].find((b) =>
      b.textContent.includes('Multi-fonte'),
    );
    fireEvent.click(multiTab);
    expect(props.setMode).toHaveBeenCalledWith('multi');
  });

  it('multi mode renders the cross group + the "Fontes no cruzamento" sidebar header', () => {
    const props = baseProps();
    props.mode = 'multi';
    props.view = 'cross_source';
    const { container } = render(<AppShell {...props} />);
    expect(container.textContent).toContain('Fontes no cruzamento');
    fireEvent.click(container.querySelector('.topnav-trigger'));
    expect(container.textContent).toContain('Análise cruzada');
  });
});

describe('AppShell — cross-fonte sidebar indicators', () => {
  it('the picker (cross_source) reflects the assembled series counts', () => {
    const props = baseProps();
    props.mode = 'multi';
    props.view = 'cross_source';
    props.crossState = {
      series: [
        { b: 'ibge_pevs', m: 'prod_value' },
        { b: 'ibge_pevs', m: 'prod_qty' },
      ],
      mode: 'overlay',
      y0: '2010',
      y1: '2024',
    };
    const { container } = render(<AppShell {...props} />);
    // ibge_pevs is included with a count of 2; comex is excluded.
    const counts = [...container.querySelectorAll('.side-src-count')].map((e) => e.textContent);
    expect(counts).toContain('2');
    expect(container.querySelector('.side-src.incl')).toBeTruthy();
    expect(container.querySelector('.side-src.excl')).toBeTruthy();
  });

  it('an analytical fixed-sources cross view marks its declared sources as included', () => {
    const props = baseProps();
    props.mode = 'multi';
    props.view = 'chain_balance'; // sources: ibge_pevs + comex
    props.crossState = { series: [] };
    const { container } = render(<AppShell {...props} />);
    // Both declared sources are included → no .excl row.
    const incl = container.querySelectorAll('.side-src.incl');
    expect(incl.length).toBe(2);
    expect(container.querySelector('.side-src.excl')).toBeNull();
    // "incluída" label shows when included but with no per-banco count.
    expect(container.textContent).toContain('incluída');
  });
});

describe('AppShell — citation modal', () => {
  it('opens the modal, renders the in-text + reference blocks, and copies', () => {
    const props = baseProps();
    const { container } = render(<AppShell {...props} />);
    fireEvent.click([...container.querySelectorAll('.util-action')].find((b) => b.textContent.includes('Citar painel')));
    expect(container.querySelector('.cite-modal')).toBeTruthy();
    // In-text ABNT 10520 call + full reference both present. The in-text call uses an
    // INITIAL CAPITAL while the reference head is ALL CAPS — that is 10520:2023 and
    // 6023:2025 respectively, not an inconsistency. Briefly "unified" to caps in
    // v1.31.0 and reverted in v1.31.1; this assertion is the guard against a third
    // round trip.
    expect(container.textContent).toContain('(Embrapa,');
    expect(container.textContent).not.toContain('(EMBRAPA,');
    expect(container.textContent).toContain('EMPRESA BRASILEIRA DE PESQUISA AGROPECUÁRIA');
    // Disponível em: present because urlEncodeState is stubbed.
    expect(container.textContent).toContain('Disponível em:');
    // Copy buttons invoke the clipboard.
    fireEvent.click(container.querySelector('.cite-copy-mini'));
    expect(navigator.clipboard.writeText).toHaveBeenCalled();
  });

  it('closes via the Fechar secondary button', () => {
    const { container } = render(<AppShell {...baseProps()} />);
    fireEvent.click([...container.querySelectorAll('.util-action')].find((b) => b.textContent.includes('Citar painel')));
    const fechar = [...container.querySelectorAll('.btn-secondary')].find((b) => b.textContent.includes('Fechar'));
    fireEvent.click(fechar);
    expect(container.querySelector('.cite-modal')).toBeNull();
  });

  it('closes via a backdrop click (and stays open on a modal-body click)', () => {
    const { container } = render(<AppShell {...baseProps()} />);
    fireEvent.click([...container.querySelectorAll('.util-action')].find((b) => b.textContent.includes('Citar painel')));
    // Body click is stopPropagation → stays open.
    fireEvent.click(container.querySelector('.cite-modal'));
    expect(container.querySelector('.cite-modal')).toBeTruthy();
    // Backdrop click → closes.
    fireEvent.click(container.querySelector('.cite-backdrop'));
    expect(container.querySelector('.cite-modal')).toBeNull();
  });

  it('closes on the Escape keydown effect', () => {
    const { container } = render(<AppShell {...baseProps()} />);
    fireEvent.click([...container.querySelectorAll('.util-action')].find((b) => b.textContent.includes('Citar painel')));
    expect(container.querySelector('.cite-modal')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(container.querySelector('.cite-modal')).toBeNull();
  });

  it('builds the cross-source picker citation when on the cross_source view', () => {
    const props = baseProps();
    props.mode = 'multi';
    props.view = 'cross_source';
    props.crossState = { series: [{ b: 'ibge_pevs', m: 'prod_value' }], mode: 'overlay', y0: '2010', y1: '2024' };
    const { container } = render(<AppShell {...props} />);
    fireEvent.click([...container.querySelectorAll('.util-action')].find((b) => b.textContent.includes('Citar painel')));
    expect(container.textContent).toContain('Cruzamento entre fontes');
  });

  it('builds the fixed cross-analysis citation for a fixed-sources cross view', () => {
    const props = baseProps();
    props.mode = 'multi';
    props.view = 'chain_balance';
    props.crossState = { series: [] };
    const { container } = render(<AppShell {...props} />);
    fireEvent.click([...container.querySelectorAll('.util-action')].find((b) => b.textContent.includes('Citar painel')));
    expect(container.textContent).toContain('Análise cruzada');
  });
});

describe('AppShell — share + feedback', () => {
  it('Share copies the permalink and flips the label to "Link copiado"', async () => {
    const { container } = render(<AppShell {...baseProps()} />);
    const share = [...container.querySelectorAll('.util-action')].find((b) =>
      b.textContent.includes('Compartilhar'),
    );
    await act(async () => {
      fireEvent.click(share);
    });
    expect(navigator.clipboard.writeText).toHaveBeenCalled();
    expect(container.textContent).toContain('Link copiado');
  });

  it('Enviar feedback opens the FeedbackModal with the current view/banco context', () => {
    const props = baseProps();
    const { container } = render(<AppShell {...props} />);
    fireEvent.click([...container.querySelectorAll('.util-action')].find((b) => b.textContent.includes('Enviar feedback')));
    const modal = container.querySelector('.feedback-modal');
    expect(modal).toBeTruthy();
    expect(modal.dataset.view).toBe('overview');
    expect(modal.dataset.banco).toBe('ibge_pevs');
  });

  it('window.openFeedback(prefill) opens the modal with the prefilled context', () => {
    const props = baseProps();
    const { container } = render(<AppShell {...props} />);
    act(() => {
      window.openFeedback({ view: 'Referências', category: 'sugestao' });
    });
    const modal = container.querySelector('.feedback-modal');
    expect(modal).toBeTruthy();
    expect(modal.dataset.view).toBe('Referências');
  });
});

describe('AppShell — SidebarResizer', () => {
  it('drags the handle to widen the sidebar and persists --sidebar-w to localStorage', () => {
    const { container } = render(<AppShell {...baseProps()} />);
    const handle = container.querySelector('.sidebar-resizer');
    // pointerdown begins the resize (startX captured); body gets sb-resizing.
    fireEvent.pointerDown(handle, { clientX: 260 });
    expect(document.body.classList.contains('sb-resizing')).toBe(true);
    // pointermove on window widens by +40px → 300px (within [200, 460]).
    fireEvent.pointerMove(window, { clientX: 300 });
    expect(document.documentElement.style.getPropertyValue('--sidebar-w')).toBe('300px');
    // pointerup ends the drag, clears the class and persists.
    fireEvent.pointerUp(window);
    expect(document.body.classList.contains('sb-resizing')).toBe(false);
    expect(localStorage.getItem('embrapa:sidebarW')).toBe('300px');
  });

  it('clamps the width to the max bound', () => {
    const { container } = render(<AppShell {...baseProps()} />);
    const handle = container.querySelector('.sidebar-resizer');
    fireEvent.pointerDown(handle, { clientX: 0 });
    fireEvent.pointerMove(window, { clientX: 9999 }); // way past max
    expect(document.documentElement.style.getPropertyValue('--sidebar-w')).toBe('460px');
    fireEvent.pointerUp(window);
  });

  it('double-click resets the width to the 260px default', () => {
    const { container } = render(<AppShell {...baseProps()} />);
    const handle = container.querySelector('.sidebar-resizer');
    // Pre-set a non-default width.
    document.documentElement.style.setProperty('--sidebar-w', '400px');
    fireEvent.doubleClick(handle);
    expect(document.documentElement.style.getPropertyValue('--sidebar-w')).toBe('260px');
    expect(localStorage.getItem('embrapa:sidebarW')).toBe('260px');
  });
});

describe('AppShell — mobile topbar: util overflow menu (⋯)', () => {
  it('opens the overflow menu with the util actions on the "⋯" button', () => {
    const { container } = render(<AppShell {...baseProps()} />);
    expect(container.querySelector('.util-menu')).toBeNull();
    fireEvent.click(container.querySelector('.util-more'));
    const menu = container.querySelector('.util-menu');
    expect(menu).toBeTruthy();
    const labels = [...menu.querySelectorAll('.util-menu-item')].map((b) => b.textContent.trim());
    // "Exportar CSV" comes FIRST and separate: it is conditional, and in the middle of the group it pushed
    // "Enviar feedback" out of place at every change of screen.
    expect(labels).toEqual(['Exportar CSV', 'Citar painel', 'Compartilhar', 'Enviar feedback']);
    expect(menu.querySelector('.util-menu-sep')).toBeTruthy();
    expect(container.querySelector('.util-more').getAttribute('aria-expanded')).toBe('true');
  });

  it('a menu item fires its action and closes the menu (Enviar feedback → feedback modal)', () => {
    const { container } = render(<AppShell {...baseProps()} />);
    fireEvent.click(container.querySelector('.util-more'));
    const reportItem = [...container.querySelectorAll('.util-menu-item')].find((b) =>
      b.textContent.includes('Enviar feedback'),
    );
    fireEvent.click(reportItem);
    expect(container.querySelector('.util-menu')).toBeNull(); // menu closed
    expect(container.querySelector('.feedback-modal')).toBeTruthy(); // Enviar feedback opened the modal
  });

  it('esconde "Exportar CSV" (topbar e menu) numa view que não exporta', () => {
    // The gate is `window.canExportView`, the SAME one the filter strip used before — a view
    // with no table behind it has nothing to download, and a button that fails is worse than an absent one.
    // The anchor comes from outside: the global function decides, not a list repeated here.
    window.canExportView = (v) => v !== 'overview';
    try {
      const { container } = render(<AppShell {...baseProps()} />);   // view: 'overview'
      expect([...container.querySelectorAll('.util-action')]
        .map((b) => b.textContent.trim())).not.toContain('Exportar CSV');
      fireEvent.click(container.querySelector('.util-more'));
      expect([...container.querySelectorAll('.util-menu-item')]
        .map((b) => b.textContent.trim())).not.toContain('Exportar CSV');
    } finally { delete window.canExportView; }
  });

  it('esconde "Exportar CSV" numa página de INFORMAÇÃO (não há dado em tela)', () => {
    // A real regression when moving the button to the topbar: the filter strip only existed in data
    // views, which hid the export on the information pages without anyone having to
    // think about it. In the topbar — which is always visible — the gate became explicit, and
    // comes from `isDataView`, computed once in main.jsx.
    const { container } = render(<AppShell {...baseProps()} dataView={false} infoPage="about" />);
    expect([...container.querySelectorAll('.util-action')]
      .map((b) => b.textContent.trim())).not.toContain('Exportar CSV');
    fireEvent.click(container.querySelector('.util-more'));
    expect([...container.querySelectorAll('.util-menu-item')]
      .map((b) => b.textContent.trim())).not.toContain('Exportar CSV');
    // The other three stay: they apply on any page, the export does not.
    expect([...container.querySelectorAll('.util-menu-item')].map((b) => b.textContent.trim()))
      .toEqual(['Citar painel', 'Compartilhar', 'Enviar feedback']);
  });

  it('"Exportar CSV" fica FORA do trio fixo, na primeira posição e com separador', () => {
    // The request: the button BESIDE the three, not in the middle of them. Since `.util` is aligned to
    // the right (`margin-left: auto`), an item at the start grows to the left and the three
    // do not move when the export appears or goes away — which is the whole point.
    const { container } = render(<AppShell {...baseProps()} />);
    const rotulos = [...container.querySelectorAll('.util .util-action')].map((b) => b.textContent.trim());
    expect(rotulos).toEqual(['Exportar CSV', 'Citar painel', 'Compartilhar', 'Enviar feedback']);
    // The separator sits BETWEEN the export and the trio, not anywhere else.
    const filhos = [...container.querySelector('.util').children];
    const iSep = filhos.findIndex((n) => n.classList.contains('util-sep'));
    const iCitar = filhos.findIndex((n) => n.textContent.trim() === 'Citar painel');
    expect(iSep).toBeGreaterThan(0);
    expect(iSep).toBeLessThan(iCitar);
  });

  it('o clique MONTA e confirma — não baixa direto', () => {
    // The confirmation exists so the researcher can check BEFORE the download. If the click
    // downloaded and only then showed the window, it would not be a confirmation.
    const montagens = [];
    let baixou = 0;
    window.prepareTableCSV = (arg) => {
      montagens.push(arg);
      return { erro: false, arquivo: 'x.csv', banco: 'IBGE PEVS', assunto: 'Série anual agregada',
               colunas: ['ano', 'valor_BRL'], linhas: 39, bytes: 1499, baixar: () => { baixou++; } };
    };
    try {
      const { container } = render(<AppShell {...baseProps()} />);
      fireEvent.click([...container.querySelectorAll('.util-action')]
        .find((b) => b.textContent.includes('Exportar CSV')));

      // It mounted with the SAME four inputs that the "Compartilhar" permalink encodes —
      // it is by carrying exactly that state that the button belongs to this group.
      expect(montagens).toEqual([{
        view: 'overview', database: 'ibge_pevs',
        summary: baseProps().summary, conventions: baseProps().conventions,
      }]);
      expect(baixou, 'o clique não pode baixar nada por si').toBe(0);

      // The window opened with the descriptor's numbers.
      const janela = container.querySelector('.csv-modal');
      expect(janela).toBeTruthy();
      expect(janela.textContent).toContain('39');

      // Only "Baixar" writes — and it writes the file ALREADY BUILT, not a new one.
      fireEvent.click(janela.querySelector('.csv-baixar'));
      expect(baixou).toBe(1);
      expect(montagens).toHaveLength(1);          // it did not remount on download
      expect(container.querySelector('.csv-modal')).toBeNull();   // e fechou
    } finally { delete window.prepareTableCSV; }
  });

  it('no comparativo entre territórios, o arquivo leva os lugares escolhidos — e só lá', () => {
    // The places are chosen on the screen, not in the filter: without them the CSV would not know what to
    // compare. The permalink writes tc/tm/tx only in that view, and the file follows the same rule.
    const montagens = [];
    window.prepareTableCSV = (arg) => {
      montagens.push(arg);
      return { erro: false, arquivo: 'x.csv', banco: 'B', assunto: 'A', colunas: ['ano'], linhas: 1,
               bytes: 10, baixar: () => {} };
    };
    const escolha = { items: [{ level: 'regiao', code: 'N' }], metric: 'value', mode: 'abs' };
    const exportar = (c) => fireEvent.click([...c.querySelectorAll('.util-action')]
      .find((b) => b.textContent.includes('Exportar CSV')));
    try {
      const { container, unmount } = render(
        <AppShell {...baseProps()} view="territory_compare" territoryCompare={escolha} />);
      exportar(container);
      expect(montagens[0].territoryCompare).toBe(escolha);
      unmount();

      render(<AppShell {...baseProps()} territoryCompare={escolha} />);   // overview
      exportar(document.body);
      expect(montagens[1]).not.toHaveProperty('territoryCompare');
    } finally { delete window.prepareTableCSV; }
  });

  it('"Cancelar" fecha sem baixar nada', () => {
    let baixou = 0;
    window.prepareTableCSV = () => ({ erro: false, arquivo: 'x.csv', banco: 'B', assunto: 'A',
      colunas: ['ano'], linhas: 1, bytes: 10, baixar: () => { baixou++; } });
    try {
      const { container } = render(<AppShell {...baseProps()} />);
      fireEvent.click([...container.querySelectorAll('.util-action')]
        .find((b) => b.textContent.includes('Exportar CSV')));
      fireEvent.click(container.querySelector('.csv-modal .btn-secondary'));
      expect(container.querySelector('.csv-modal')).toBeNull();
      expect(baixou).toBe(0);
    } finally { delete window.prepareTableCSV; }
  });

  it('closes the overflow menu via the scrim and via Escape', () => {
    const { container } = render(<AppShell {...baseProps()} />);
    fireEvent.click(container.querySelector('.util-more'));
    fireEvent.click(container.querySelector('.util-scrim'));
    expect(container.querySelector('.util-menu')).toBeNull();
    // reopen, then close with Escape (the utilOpen keydown effect)
    fireEvent.click(container.querySelector('.util-more'));
    expect(container.querySelector('.util-menu')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(container.querySelector('.util-menu')).toBeNull();
  });
});

describe('AppShell — mobile topbar: mode toggle relocated to the drawer', () => {
  it('renders the single/multi toggle inside the sidebar with both labels', () => {
    const { container } = render(<AppShell {...baseProps()} />);
    const sw = container.querySelector('.side-mode-switch');
    expect(sw).toBeTruthy();
    const labels = [...sw.querySelectorAll('.mode-opt')].map((b) => b.textContent.trim());
    expect(labels).toContain('Banco único');
    expect(labels).toContain('Multi-fonte');
  });

  it('the drawer mode toggle calls setMode for both options', () => {
    const props = baseProps();
    const { container } = render(<AppShell {...props} />);
    const opts = container.querySelectorAll('.side-mode-switch .mode-opt');
    fireEvent.click(opts[1]); // Multi-fonte
    expect(props.setMode).toHaveBeenCalledWith('multi');
    fireEvent.click(opts[0]); // Single banco
    expect(props.setMode).toHaveBeenCalledWith('single');
  });
});

// ── Reference detail levels (ABNT NBR 6023:2025) ─────────────────────────────
//
// The reference was one fixed string concatenating the banco AND every active filter.
// That is right for "I analysed exactly this slice" and wrong for "I used this tool":
// a methods section citing the dashboard should not send the reader through a UF list.

describe('AppShell — reference detail levels', () => {
  const openCite = (container) => {
    fireEvent.click([...container.querySelectorAll('.util-action')]
      .find((b) => b.textContent.includes('Citar painel')));
  };
  const pick = (container, label) => {
    const lv = [...container.querySelectorAll('.cite-level')].find((l) => l.textContent.includes(label));
    fireEvent.click(lv.querySelector('input'));
    return lv;
  };
  const refText = (container) =>
    [...container.querySelectorAll('.cite-text')].find((n) => !n.classList.contains('cite-text-inline')).textContent;

  it('offers exactly three levels, in a radiogroup', () => {
    const { container } = render(<AppShell {...baseProps()} />);
    openCite(container);
    const group = container.querySelector('[role="radiogroup"]');
    expect(group).toBeTruthy();
    expect([...group.querySelectorAll('input[type="radio"]')]).toHaveLength(3);
  });

  it('defaults to the general-tool level', () => {
    // Citing the dashboard AS A TOOL is the common case in a methods section, and the
    // one a reader can act on without a filtered permalink in front of them.
    const { container } = render(<AppShell {...baseProps()} />);
    openCite(container);
    const on = container.querySelector('.cite-level.on');
    expect(on.textContent).toContain('Ferramenta geral');
    expect(refText(container)).not.toContain('Recorte:');
  });

  it('gives all three levels the SAME title of the work', () => {
    // The detailed level used to carry a title-cased variant of its own, so the three
    // references disagreed on the name of the thing they cite. Sentence case is also
    // the NBR 6023:2025 form.
    const { container } = render(<AppShell {...baseProps()} />);
    openCite(container);
    for (const label of ['Ferramenta geral', 'Por banco de dados', 'Consulta detalhada']) {
      pick(container, label);
      const txt = refText(container);
      expect(txt).toContain(window.PRODUTO.tituloCitacao);
      expect(txt).not.toContain('Dashboard de Análise Histórica');
    }
  });

  it('"Ferramenta geral" drops the banco AND every filter', () => {
    const { container } = render(<AppShell {...baseProps()} />);
    openCite(container);
    pick(container, 'Ferramenta geral');
    const txt = refText(container);
    expect(txt).toContain('EMPRESA BRASILEIRA DE PESQUISA AGROPECUÁRIA (EMBRAPA).');
    expect(txt).toContain(`${window.PRODUTO.tituloCitacao}.`);
    // The whole point of this level: no source, no scope.
    expect(txt).not.toContain('IBGE PEVS');
    expect(txt).not.toContain('Recorte:');
    expect(txt).not.toContain('Convenções métricas:');
    // The publication tail survives — it is what makes it a reference at all.
    expect(txt).toContain('Brasília, DF: Embrapa,');
    expect(txt).toContain('Acesso em:');
  });

  it('"Por banco de dados" names the source and nothing else', () => {
    const { container } = render(<AppShell {...baseProps()} />);
    openCite(container);
    pick(container, 'Por banco de dados');
    const txt = refText(container);
    // Subtitle after a colon, per the requested format.
    expect(txt).toContain(`${window.PRODUTO.tituloCitacao}: IBGE PEVS.`);
    expect(txt).not.toContain('Recorte:');
    expect(txt).not.toContain('Convenções métricas:');
  });

  it('copies the SELECTED level, not the detailed one', () => {
    // The requirement that ties the feature together: the button under a chosen radio
    // has to copy what the box above it shows.
    const { container } = render(<AppShell {...baseProps()} />);
    openCite(container);
    pick(container, 'Ferramenta geral');
    navigator.clipboard.writeText.mockClear();
    fireEvent.click([...container.querySelectorAll('.btn-primary')]
      .find((b) => b.textContent.includes('Copiar referência')));
    const copied = navigator.clipboard.writeText.mock.calls.at(-1)[0];
    expect(copied).toBe(refText(container));
    expect(copied).not.toContain('Recorte:');
  });

  it('keeps the three levels on one author and one publication tail', () => {
    // They may differ ONLY in how much of the panel they describe; a divergent author
    // or access date between levels would be three different references.
    const { container } = render(<AppShell {...baseProps()} />);
    openCite(container);
    const seen = ['Ferramenta geral', 'Por banco de dados', 'Consulta detalhada'].map((l) => {
      pick(container, l);
      return refText(container);
    });
    for (const txt of seen) {
      expect(txt.startsWith('EMPRESA BRASILEIRA DE PESQUISA AGROPECUÁRIA (EMBRAPA).')).toBe(true);
      expect(txt).toContain('Brasília, DF: Embrapa,');
      expect(txt).toContain('Acesso em:');
    }
    expect(new Set(seen).size).toBe(3);   // and they really are three different texts
  });

  // ── The base month in the detailed reference (v1.105.0) ──────────────────────────────
  // A corrected value is at the prices of ONE month, which moves with each build of the base. A
  // reference pasted into an article has to date the money it cites.
  describe('o mês-base na consulta detalhada', () => {
    const OUTUBRO = { column: 'val_real_ipca_brl', month: '2026-10', fxDate: null };
    const comSnapshot = (pb) => {
      window.dataStore = { get: () => ({ priceBase: pb }), meta: () => null };
    };
    beforeEach(async () => {
      await import('./MonetaryNotes.jsx'); // window.mesBase
      await import('./seriesUtils.js'); // window.priceBaseFor
    });

    it('nomeia o mês a cujos preços estão os valores', () => {
      comSnapshot(OUTUBRO);
      const { container } = render(<AppShell {...baseProps()} />);
      openCite(container);
      pick(container, 'Consulta detalhada');
      expect(refText(container)).toContain(
        'Convenções métricas: BRL · IPCA (a preços de outubro de 2026) · t · m³.');
    });

    it('sem mês conhecido, omite o parêntese — nunca um mês adivinhado', () => {
      comSnapshot(null);
      const { container } = render(<AppShell {...baseProps()} />);
      openCite(container);
      pick(container, 'Consulta detalhada');
      expect(refText(container)).toContain('Convenções métricas: BRL · IPCA · t · m³.');
    });

    it('não empresta o mês de outra correção', () => {
      // The snapshot dates the IPCA; the active convention is IGP-M (a stale snapshot).
      comSnapshot(OUTUBRO);
      const props = baseProps();
      const { container } = render(
        <AppShell {...props} conventions={{ ...props.conventions, correction: 'IGP-M' }} />);
      openCite(container);
      pick(container, 'Consulta detalhada');
      expect(refText(container)).toContain('Convenções métricas: BRL · IGP-M · t · m³.');
    });

    it('nominal não tem mês-base', () => {
      comSnapshot(OUTUBRO);
      const props = baseProps();
      const { container } = render(
        <AppShell {...props} conventions={{ ...props.conventions, correction: 'Nominal' }} />);
      openCite(container);
      pick(container, 'Consulta detalhada');
      expect(refText(container)).not.toContain('a preços de');
    });

    it('numa perspectiva cruzada, cujas séries têm convenções próprias, não data nada', () => {
      comSnapshot(OUTUBRO);
      const { container } = render(<AppShell {...baseProps()} view="chain_balance" />);
      openCite(container);
      pick(container, 'Consulta detalhada');
      expect(refText(container)).not.toContain('a preços de');
    });
  });
});

// ── The title is bold, the subtitle is not (ABNT NBR 6023:2025) ──────────────
//
// The norm highlights the TÍTULO of the work and NOT its subtítulo. That distinction is
// why the reference is built as head/title/rest parts instead of one string: a single
// string could only be re-split by guessing where the title ends.

describe('AppShell — bold title in the reference', () => {
  const openCite = (container) => {
    fireEvent.click([...container.querySelectorAll('.util-action')]
      .find((b) => b.textContent.includes('Citar painel')));
  };
  const pick = (container, label) => {
    [...container.querySelectorAll('.cite-level')]
      .find((l) => l.textContent.includes(label)).querySelector('input').click();
  };
  const refBox = (container) =>
    [...container.querySelectorAll('.cite-text')].find((n) => !n.classList.contains('cite-text-inline'));

  it('bolds exactly the title — not the author, not the tail', () => {
    const { container } = render(<AppShell {...baseProps()} />);
    openCite(container);
    const strongs = [...refBox(container).querySelectorAll('strong')];
    expect(strongs).toHaveLength(1);
    expect(strongs[0].textContent).toBe(window.PRODUTO.tituloCitacao);
  });

  it('leaves the SUBTITLE outside the bold on "Por banco de dados"', () => {
    // The source comes after a colon, so it is a subtítulo — highlighting it would be
    // the one thing 6023 explicitly does not do.
    const { container } = render(<AppShell {...baseProps()} />);
    openCite(container);
    pick(container, 'Por banco de dados');
    const box = refBox(container);
    expect(box.querySelector('strong').textContent).not.toContain('IBGE PEVS');
    expect(box.textContent).toContain(': IBGE PEVS.');
  });

  it('keeps the rendered text character-identical to what gets copied', () => {
    // Splitting the string into parts must not introduce or drop a space; the box and
    // the clipboard have to agree exactly.
    const { container } = render(<AppShell {...baseProps()} />);
    openCite(container);
    navigator.clipboard.writeText.mockClear();
    fireEvent.click([...container.querySelectorAll('.btn-primary')]
      .find((b) => b.textContent.includes('Copiar referência')));
    expect(navigator.clipboard.writeText.mock.calls.at(-1)[0]).toBe(refBox(container).textContent);
  });
});

describe('AppShell — rich clipboard for the reference', () => {
  const openCite = (container) => {
    fireEvent.click([...container.querySelectorAll('.util-action')]
      .find((b) => b.textContent.includes('Citar painel')));
  };
  const copy = (container) => {
    fireEvent.click([...container.querySelectorAll('.btn-primary')]
      .find((b) => b.textContent.includes('Copiar referência')));
  };

  afterEach(() => { delete globalThis.ClipboardItem; delete navigator.clipboard.write; });

  it('writes text/html with the title bolded, plus a plain-text twin', async () => {
    // A word processor takes the formatted run; a .bib or a terminal still gets the same
    // characters. Without this the researcher re-bolds the title by hand every time.
    const items = [];
    globalThis.ClipboardItem = function ClipboardItemStub(payload) { this.payload = payload; };
    navigator.clipboard.write = vi.fn((arr) => { items.push(arr[0].payload); return Promise.resolve(); });

    const { container } = render(<AppShell {...baseProps()} />);
    openCite(container);
    navigator.clipboard.writeText.mockClear();
    copy(container);
    await Promise.resolve();

    expect(navigator.clipboard.write).toHaveBeenCalled();
    const payload = items.at(-1);
    expect(Object.keys(payload).sort()).toEqual(['text/html', 'text/plain']);
    // writeText must NOT also fire — a double write can leave the two formats disagreeing.
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
  });

  it('escapes the permalink ampersands so the pasted URL stays followable', async () => {
    // The reference carries a query string full of `&`; unescaped, the paste target
    // parses them as entities and silently corrupts the link a reader is meant to open.
    let html = '';
    globalThis.ClipboardItem = function ClipboardItemStub(payload) { this.payload = payload; };
    navigator.clipboard.write = vi.fn(async (arr) => {
      html = await arr[0].payload['text/html'].text();
    });

    const { container } = render(<AppShell {...baseProps()} />);
    openCite(container);
    pick2(container, 'Consulta detalhada');
    copy(container);
    // Blob.text() is async — a couple of microtasks are not enough to read it back.
    await waitFor(() => expect(html).not.toBe(''));

    expect(html).toContain(`<b>${window.PRODUTO.tituloCitacao}</b>`);
    if (html.includes('Disponível em:')) expect(html).not.toMatch(/[^&]&(?!amp;|lt;|gt;)/);
  });

  it('falls back to plain text where ClipboardItem is unavailable', () => {
    // A reference without bold beats no reference.
    const { container } = render(<AppShell {...baseProps()} />);
    openCite(container);
    navigator.clipboard.writeText.mockClear();
    copy(container);
    expect(navigator.clipboard.writeText).toHaveBeenCalled();
  });
});

function pick2(container, label) {
  [...container.querySelectorAll('.cite-level')]
    .find((l) => l.textContent.includes(label)).querySelector('input').click();
}

// ── "Por banco de dados" on the cross-source PICKER ──────────────────────────
//
// The picker view has no fixed `sources` — the researcher assembles the series — so the
// bancos must be derived from that choice. Reading the series label here instead named
// the METRICS under a level called "por banco de dados": "Valor da produção (IBGE PEVS)
// × Valor exportado (FOB) (MDIC COMEX)". The metric detail belongs to the detailed
// level, where it already appears.

describe('AppShell — the banco level on a cross-source picker', () => {
  const pickerProps = () => {
    const props = baseProps();
    props.mode = 'multi';               // the cross branch only applies in multi-fonte
    props.view = 'cross_source';
    props.crossState = {
      series: [
        { b: 'ibge_pevs', m: 'prod_value' },
        { b: 'comex', m: 'exp_value' },
        { b: 'ibge_pevs', m: 'prod_mass' },   // same banco twice → must dedupe
      ],
      mode: 'overlay', y0: '2010', y1: '2024',
    };
    return props;
  };
  const openAndPick = (container, label) => {
    fireEvent.click([...container.querySelectorAll('.util-action')]
      .find((b) => b.textContent.includes('Citar painel')));
    [...container.querySelectorAll('.cite-level')]
      .find((l) => l.textContent.includes(label)).querySelector('input').click();
    return [...container.querySelectorAll('.cite-text')]
      .find((n) => !n.classList.contains('cite-text-inline')).textContent;
  };

  it('names the BANCOS behind the chosen series, deduped — not the metrics', () => {
    const { container } = render(<AppShell {...pickerProps()} />);
    const txt = openAndPick(container, 'Por banco de dados');
    expect(txt).toContain(': IBGE PEVS · COMEX.');
    // The metric names are the detailed level's job (the harness labels them
    // "métrica <id>"), so they must not leak into this level.
    expect(txt).not.toContain('métrica');
    // Two series from IBGE PEVS must not list it twice.
    expect(txt.match(/IBGE PEVS/g)).toHaveLength(1);
  });

  it('still spells the metrics out at the detailed level', () => {
    const { container } = render(<AppShell {...pickerProps()} />);
    const txt = openAndPick(container, 'Consulta detalhada');
    expect(txt).toContain('Cruzamento entre fontes');
    expect(txt).toContain('métrica prod_value');
  });
});

// ── The Cruzamento's detailed reference describes what the screen draws (v1.108.42) ─────────
// It wrote the ACTIVE banco's period (another screen's summary) and the global convention
// ("BRL · IPCA (…) · t · m³") over series the BFF serves in conventions of their own: the PEVS
// value always corrected by the IPCA, the trade in dollars corrected by the US CPI (declared
// dollars until v1.108.44) and thousands of tonnes.
// And it named no UF, so a Cruzamento of Pará was cited as national. It now reads
// window.crossReading, the same call the view draws with, so the reference names the window on
// screen, the UF, and what each series is, from each series' own response.
describe('AppShell — the Cruzamento reference reads what the screen draws (v1.108.42)', () => {
  const PEVS = {
    banco: 'ibge_pevs', label: 'Valor da extração vegetal', unit: 'R$ bi', bancoMeta: { short: 'IBGE PEVS' },
    loading: false, valueColumn: 'val_real_ipca_brl',
    priceBase: { column: 'val_real_ipca_brl', month: '2026-10', fxDate: null },
  };
  const COMEX = {
    banco: 'comex', label: 'Valor exportado (FOB)', unit: 'US$ bi', bancoMeta: { short: 'COMEX' },
    loading: false, valueColumn: 'val_real_cpi_usd',
    priceBase: { column: 'val_real_cpi_usd', month: '2026-10', fxDate: null },
  };
  const leitura = (over = {}) => ({
    refs: [{ b: 'ibge_pevs', m: 'prod_value' }, { b: 'comex', m: 'exp_value' }],
    janela: true, y0: 1997, y1: 2025, uf: '', series: [PEVS, COMEX], ...over,
  });
  const picker = () => ({
    ...baseProps(), mode: 'multi', view: 'cross_source',
    crossState: { series: leitura().refs, mode: 'base100', y0: null, y1: null },
  });
  const detalhada = () => {
    const { container, unmount } = render(<AppShell {...picker()} />);
    fireEvent.click([...container.querySelectorAll('.util-action')].find((b) => b.textContent.includes('Citar painel')));
    [...container.querySelectorAll('.cite-level')]
      .find((l) => l.textContent.includes('Consulta detalhada')).querySelector('input').click();
    const txt = container.querySelector('.cite-text:not(.cite-text-inline)').textContent;
    unmount();
    return txt;
  };
  const real = {};
  beforeEach(async () => {
    await import('./MonetaryNotes.jsx');
    Object.assign(real, { anoParcial: window.anoParcial, UF_DATA: window.UF_DATA });
  });
  afterEach(() => {
    delete window.crossReading;
    window.anoParcial = real.anoParcial;
    window.UF_DATA = real.UF_DATA;
  });

  it('the window on screen and what each series is, not the active banco’s period nor the global convention', () => {
    window.crossReading = vi.fn(() => leitura());
    const txt = detalhada();
    expect(txt).toContain('Recorte: 1997–2025.');
    expect(txt).toContain('Convenções métricas: Valor da extração vegetal (IBGE PEVS) em R$ bi, corrigido pelo '
      + 'IPCA, a preços de outubro de 2026; Valor exportado (FOB) (COMEX) em US$ bi, corrigido pelo CPI, '
      + 'a preços de outubro de 2026.');
    expect(txt).not.toContain('2010–2024');   // the summary of the single-banco screens
    expect(txt).not.toContain('BRL');
  });

  it('a series served in declared dollars is still cited as nominal: the phrase reads the column', () => {
    // No Cruzamento series is served this way since v1.108.44; the reference still says what
    // the response says, never a correction the series does not carry.
    window.crossReading = vi.fn(() => leitura({
      series: [PEVS, { ...COMEX, valueColumn: 'val_yearfx_usd', priceBase: null }],
    }));
    expect(detalhada()).toContain('Valor exportado (FOB) (COMEX) em US$ bi, valores nominais.');
  });

  it('a window reaching a partial year says so', () => {
    window.crossReading = vi.fn(() => leitura({ y1: 2026 }));
    window.anoParcial = (b, y) => (b === 'comex' && y === 2026 ? { meses: 10 } : null);
    expect(detalhada()).toContain('Recorte: 1997–2026 (parcial).');
  });

  it('names the UF the series are cut to, and the COMTRADE series that stay national', () => {
    window.UF_DATA = [{ uf: 'PA', name: 'Pará' }];
    window.crossReading = vi.fn(() => leitura({ uf: 'PA' }));
    expect(detalhada()).toContain('Recorte: 1997–2025. Território: Pará (PA). Convenções métricas:');
    window.crossReading = vi.fn(() => leitura({
      uf: 'PA', refs: [{ b: 'ibge_pevs', m: 'prod_value' }, { b: 'un_comtrade', m: 'exp_value' }],
    }));
    expect(detalhada()).toContain('Território: Pará (PA), exceto as séries do UN Comtrade, que são nacionais.');
  });

  it('a series still on its way claims nothing, and with none landed the conventions are left out', () => {
    window.crossReading = vi.fn(() => leitura({ series: [PEVS, { ...COMEX, loading: true, unit: '' }] }));
    expect(detalhada()).toContain('Convenções métricas: Valor da extração vegetal (IBGE PEVS) em R$ bi, '
      + 'corrigido pelo IPCA, a preços de outubro de 2026. Brasília');
    window.crossReading = vi.fn(() => leitura({ series: [{ ...PEVS, loading: true, unit: '' }] }));
    expect(detalhada()).not.toContain('Convenções métricas');
  });

  it('the window not known: "Recorte: —", never another screen’s period', () => {
    window.crossReading = vi.fn(() => leitura({ janela: false, y0: null, y1: null, series: [] }));
    expect(detalhada()).toContain('Recorte: —. Brasília');
  });

  it('read only while the reference is open: the call asks for the series', () => {
    window.crossReading = vi.fn(() => leitura());
    const { unmount } = render(<AppShell {...picker()} />);
    expect(window.crossReading).not.toHaveBeenCalled();
    unmount();
  });
});

// ---------------------------------------------------------------------------------
// The reference against the STANDARD, swept — not a single case.
//
// The citation is the only artifact of the panel that leaves here and enters someone else's
// work: a defect here does not misalign a chart, it publishes an error. And the form has already
// oscillated twice (uppercase in the text, v1.31.0 → reverted in v1.31.1), which says
// that the team's memory is not the right mechanism to hold it.
//
// We sweep the matrix of app states × the three levels of detail, because the defects
// of this family appear when an EMPTY field is concatenated — not on the happy path.
const CITE_STATES = [
  ['padrão', {}],
  ['sem summary', { summary: null }],
  ['sem filtros no summary', { summary: {} }],
  ['convenções sem `units`', { conventions: { currency: 'BRL', correction: 'IPCA' } }],
  ['sem convenções', { conventions: null }],
  ['banco desconhecido', { database: 'nao_existe' }],
  ['cruzamento (picker) sem séries', { view: 'cross_source', crossState: { series: [], mode: '', y0: '', y1: '' } }],
  ['cruzamento (picker) com séries', { view: 'cross_source', crossState: { series: [{ b: 'ibge_pevs', m: 'x' }, { b: 'comex', m: 'y' }], mode: 'a', y0: '2010', y1: '2020' } }],
  ['cruzamento de fontes fixas', { view: 'chain_balance' }],
];
const CITE_NIVEIS = ['Ferramenta geral', 'Por banco de dados', 'Consulta detalhada'];
// One test per case (state × level), not one test for the whole matrix. Each case renders the
// AppShell, opens the citation and picks the level. With the 27 cases inside one test, N1 to N5
// each did that work 27 times within the 5 s time limit of a single test, and under load they
// were the ones that ran out: 64 of the file's 65 failures in the 48 runs measured for
// v1.108.11. The cases and the assertions are the same; each case gets its own time limit, and
// a failure names the state and the level in the test's title.
const CITE_CASOS = CITE_STATES.flatMap(([nome, over]) => CITE_NIVEIS.map((nivel) => [nome, nivel, over]));

describe('AppShell — a referência ABNT, varrida sobre a matriz de estados', () => {
  // Opens the modal and returns the reference text at the requested level.
  const referencia = (over, nivel) => {
    const { container, unmount } = render(<AppShell {...baseProps()} {...over} />);
    fireEvent.click([...container.querySelectorAll('.util-action')]
      .find((b) => b.textContent.includes('Citar painel')));
    const alvo = [...container.querySelectorAll('.cite-level')]
      .find((l) => l.textContent.includes(nivel));
    fireEvent.click(alvo.querySelector('input'));
    const pre = container.querySelector('.cite-text:not(.cite-text-inline)');
    const out = {
      texto: pre.textContent,
      negrito: [...pre.querySelectorAll('strong')].map((b) => b.textContent),
      noTexto: container.querySelector('.cite-text-inline').textContent,
    };
    unmount();
    return out;
  };

  it.each(CITE_CASOS)('N1: nenhum valor ausente vaza para dentro da referência (%s / %s)', (nome, nivel, over) => {
    const { texto } = referencia(over, nivel);
    const vazados = ['undefined', 'null', 'NaN', '[object Object]'].filter((lixo) => texto.includes(lixo));
    expect(vazados, texto.slice(0, 140)).toEqual([]);
  });

  it.each(CITE_CASOS)('N2: pontuação bem formada — sem ponto duplo, espaço duplo ou separador órfão (%s / %s)', (nome, nivel, over) => {
    const { texto } = referencia(over, nivel);
    // `..` (an empty field between two periods), ` .`, `  `, `: .`, and a scope dash
    // with nothing between it and the next one — all are the same failure: an empty field
    // concatenated as if it were filled in.
    const falhas = [['ponto duplo', /\.\./], ['espaço antes de ponto', / \./],
                    ['espaço duplo', /\s\s/], ['dois-pontos vazio', /:\s*\./],
                    ['travessão órfão', /—\s*—/]]
      .filter(([, re]) => re.test(texto))
      .map(([rot]) => rot);
    expect(falhas, texto.slice(0, 160)).toEqual([]);
  });

  it.each(CITE_CASOS)('N3: a entrada é sempre a entidade em CAIXA ALTA (NBR 6023:2025) (%s / %s)', (nome, nivel, over) => {
    expect(referencia(over, nivel).texto)
      .toMatch(/^EMPRESA BRASILEIRA DE PESQUISA AGROPECUÁRIA \(EMBRAPA\)\./);
  });

  it.each(CITE_STATES)('N4: o negrito cobre exatamente o título, e o título é o MESMO nos três níveis (%s)', (nome, over) => {
    const titulos = CITE_NIVEIS.map((nivel) => {
      const { negrito } = referencia(over, nivel);
      // Exactly one bold stretch: the subtitle (the source, after the colon)
      // stays out — it is the distinction that 6023:2025 makes between title and subtitle.
      expect(`${nivel}: ${negrito.length}`).toBe(`${nivel}: 1`);
      return negrito[0];
    });
    // A single title. The detailed level had already carried a variant of its own, and the three
    // references disagreed about the name of the work they cite.
    expect([...new Set(titulos)]).toEqual([titulos[0]]);
    // Sentence case, not title case.
    const t = titulos[0];
    expect(t).toBe(t.charAt(0).toUpperCase() + t.slice(1).toLowerCase());
  });

  it.each(CITE_CASOS)('N5: toda referência fecha com a data de acesso (%s / %s)', (nome, nivel, over) => {
    expect(referencia(over, nivel).texto).toMatch(/Acesso em: \d{1,2} \S+ \d{4}\.$/);
  });

  it.each(CITE_STATES)('N6: a citação no texto usa inicial maiúscula, nunca caixa alta (NBR 10520:2023) (%s)', (nome, over) => {
    // The two standards diverge ON PURPOSE. It was once "unificado" to uppercase
    // (v1.31.0) and reverted (v1.31.1); the sweep closes the door on a third time.
    const { noTexto } = referencia(over, CITE_NIVEIS[0]);
    expect(noTexto).toBe(`(Embrapa, ${new Date().getFullYear()})`);
  });
});

// ---------------------------------------------------------------------------------
// The "consulta detalhada" reference describes the RECORTE. For a trade banco,
// the recorte is defined by flow, regime, market, reporter and partner — and the scope list
// mentioned none of the five: a Brasil→China panel was cited as
// "Produtos: Todos (89). Território: Não se aplica.", beside a permalink that
// carried rp=BRA&pt=CHN. The prose contradicted its own link by omission.
// ---------------------------------------------------------------------------------
// ---------------------------------------------------------------------------------
// `tabela`: which half of PEVS the panel covers. The survey has two (extraction from
// native forest and planted silviculture), far apart in value (the planted one was 7.2×
// the native one in 2025, nominal, measured 2026-12-18), so a total that sums them
// without saying so is the #349 defect under another name. The axis has to appear in the
// citation the way the trade axes do.
// ---------------------------------------------------------------------------------
describe('citação — o eixo origem da PEVS', () => {
  const openAndPick = (container, label) => {
    fireEvent.click([...container.querySelectorAll('.util-action')]
      .find((b) => b.textContent.includes('Citar painel')));
    [...container.querySelectorAll('.cite-level')]
      .find((l) => l.textContent.includes(label)).querySelector('input').click();
    return [...container.querySelectorAll('.cite-text')]
      .find((n) => !n.classList.contains('cite-text-inline')).textContent;
  };
  const pevsProps = (over = {}) => ({
    ...baseProps(),
    database: 'ibge_pevs',
    summary: { startDate: '2010', endDate: '2024', products: 'Todos (7)', ...over },
  });

  // No stub: the REAL registry comes from `filtersSchema.js`, imported at the top. Stubbing it
  // would let the citation agree with a table vocabulary the product does not have —
  // and that is exactly how this test stayed green with the old values
  // ('extrativa'/'silvicultura') after the data started carrying the table id.

  it('nomeia a metade escolhida', () => {
    const { container } = render(<AppShell {...pevsProps({ tabela: '291' })} />);
    expect(openAndPick(container, 'Consulta detalhada')).toContain('Origem: Silvicultura (plantada)');
  });

  it('cala quando o painel cobre as duas — mas só porque "ambas" É o total da pesquisa', () => {
    const { container } = render(<AppShell {...pevsProps({ tabela: 'all' })} />);
    expect(openAndPick(container, 'Consulta detalhada')).not.toContain('Origem:');
  });

  it('não aparece num banco que não tem a dimensão', () => {
    window.tabelaOptionsFor = () => null;  // banco without the dimension
    const { container } = render(<AppShell {...pevsProps({ tabela: '291' })} />);
    expect(openAndPick(container, 'Consulta detalhada')).not.toContain('Origem');
  });
});

// ---------------------------------------------------------------------------------
// The recorte below the UF goes in WHOLE in the reference (v1.108.39). The reference cited the chip,
// and the chip counts from two names: three mesorregiões came out as "3 recortes (PA)" in a text
// of methods, where the reader has nothing else. The chip publishes beside itself the long form
// (`geoLonga`), and that is what the reference cites.
// ---------------------------------------------------------------------------------
describe('citação — o recorte abaixo da UF por inteiro', () => {
  const openAndPick = (container, label) => {
    fireEvent.click([...container.querySelectorAll('.util-action')]
      .find((b) => b.textContent.includes('Citar painel')));
    [...container.querySelectorAll('.cite-level')]
      .find((l) => l.textContent.includes(label)).querySelector('input').click();
    return [...container.querySelectorAll('.cite-text')]
      .find((n) => !n.classList.contains('cite-text-inline')).textContent;
  };
  const pevsProps = (over = {}) => ({
    ...baseProps(),
    database: 'ibge_pevs',
    summary: { startDate: '2010', endDate: '2024', products: 'Todos (7)', geoApplies: true, ...over },
  });

  it('três mesorregiões: cada uma pelo nome, não "3 recortes"', () => {
    const { container } = render(<AppShell {...pevsProps({
      geo: '3 recortes (PA)',
      geoLonga: 'Marajó, Metropolitana de Belém e Nordeste Paraense (PA)',
    })} />);
    const txt = openAndPick(container, 'Consulta detalhada');
    expect(txt).toContain('Território: Marajó, Metropolitana de Belém e Nordeste Paraense (PA).');
    expect(txt).not.toContain('3 recortes');
  });

  it('mesorregião e municípios: os municípios por nome, não só a mesorregião', () => {
    const { container } = render(<AppShell {...pevsProps({
      geo: 'Marajó (PA) · 1 município', geoLonga: 'Marajó (PA) · Breves (PA)',
    })} />);
    expect(openAndPick(container, 'Consulta detalhada')).toContain('Território: Marajó (PA) · Breves (PA).');
  });

  it('sem recorte abaixo da UF, cita o chip como antes', () => {
    const { container } = render(<AppShell {...pevsProps({ geo: 'Brasil · 27 UFs', geoLonga: null })} />);
    expect(openAndPick(container, 'Consulta detalhada')).toContain('Território: Brasil · 27 UFs.');
  });

  it('a forma longa não fala por uma dimensão que não se aplica', () => {
    const { container } = render(<AppShell {...pevsProps({
      geo: 'Não se aplica', geoApplies: false, geoLonga: 'Marajó (PA)',
    })} />);
    expect(openAndPick(container, 'Consulta detalhada')).not.toContain('Território');
  });
});

// ---------------------------------------------------------------------------------
// A selection of UFs goes by its abbreviations in the reference (v1.108.61). The reference cited the chip,
// which counts: "Território: 1 nação · 3 UFs", without saying which. It now says the abbreviations, as the
// file already does, with the whole region by name. With all the UFs, nothing changes. The summary is
// built the way the chip's two paths build it (filterSummary.geoChipText beside
// geoLongText, with a single set of arguments), and the reference is read on the screen.
// ---------------------------------------------------------------------------------
describe('citação — uma seleção de UFs pelas siglas (v1.108.61)', () => {
  const openAndPick = (container, label) => {
    fireEvent.click([...container.querySelectorAll('.util-action')]
      .find((b) => b.textContent.includes('Citar painel')));
    [...container.querySelectorAll('.cite-level')]
      .find((l) => l.textContent.includes(label)).querySelector('input').click();
    return [...container.querySelectorAll('.cite-text')]
      .find((n) => !n.classList.contains('cite-text-inline')).textContent;
  };
  const ufsOf = (regiao) => window.UF_DATA.filter((u) => u.region === regiao).map((u) => u.uf);
  // The chip and the long text from ONE set of arguments, as main.jsx and the menu call them.
  const comoOPainel = (ufs) => {
    const args = {
      hasGeo: true, nationsSize: 1, nationsTotal: 1, hasOnlyBR: true,
      regionsSize: 5, regionsTotal: 5, statesSize: ufs.length, statesTotal: 27,
      munisSize: 0, munisTotal: 0, muniSliceable: false, muniUniverseUnknown: false, ufs,
    };
    return {
      geo: window.filterSummary.geoChipText({ ...args, subUf: null }),
      geoLonga: window.filterSummary.geoLongText({ ...args, longa: null }),
    };
  };
  const citar = (ufs) => {
    const { container } = render(<AppShell {...baseProps()} summary={{
      startDate: '2010', endDate: '2024', products: 'Todos (7)', geoApplies: true,
      states: ufs, ...comoOPainel(ufs),
    }} />);
    return openAndPick(container, 'Consulta detalhada');
  };

  it('uma UF: a sigla, onde o chip diz "1 nação · 1 UF"', () => {
    expect(comoOPainel(['PE']).geo).toBe('1 nação · 1 UF');
    expect(citar(['PE'])).toContain('Território: PE.');
  });

  it('várias UFs: todas as siglas, em ordem, numa lista corrida', () => {
    const txt = citar(['PE', 'BA', 'CE']);
    expect(txt).toContain('Território: BA, CE e PE.');
    expect(txt).not.toContain('3 UFs');
  });

  it('região inteira e UF avulsa: a região pelo nome, a UF pela sigla', () => {
    expect(comoOPainel([...ufsOf('NE'), 'MG']).geo).toBe('Nordeste e mais 1 UF');
    expect(citar([...ufsOf('NE'), 'MG'])).toContain('Território: Nordeste e MG.');
    expect(citar(ufsOf('NE'))).toContain('Território: Nordeste.');
  });

  it('todas as UFs: o texto de sempre', () => {
    const todas = window.UF_DATA.map((u) => u.uf);
    expect(comoOPainel(todas).geoLonga).toBeNull();
    expect(citar(todas)).toContain('Território: Brasil · 27 UFs.');
  });
});

describe('citação — o eixo comércio faz parte do recorte', () => {
  const openAndPick = (container, label) => {
    fireEvent.click([...container.querySelectorAll('.util-action')]
      .find((b) => b.textContent.includes('Citar painel')));
    [...container.querySelectorAll('.cite-level')]
      .find((l) => l.textContent.includes(label)).querySelector('input').click();
    return [...container.querySelectorAll('.cite-text')]
      .find((n) => !n.classList.contains('cite-text-inline')).textContent;
  };
  const tradeProps = (over = {}) => ({
    ...baseProps(),
    database: 'comex',
    summary: { startDate: '2010', endDate: '2024', products: 'Todos (89)', ...over },
  });

  beforeEach(() => {
    window.hasCountryFilters = (id) => id === 'comex';
    window.comtradeCountries = () => ({
      reporters: [{ iso: 'BRA', name: 'Brasil' }, { iso: 'ARG', name: 'Argentina' }],
      partners: [{ iso: 'CHN', name: 'China' }, { iso: 'USA', name: 'Estados Unidos' }],
    });
    window.flowOptionsFor = () => ([{ value: 'export', label: 'Exportação' }]);
  });

  it('nomeia reporter e parceiro — as facetas que DEFINEM o recorte', () => {
    const { container } = render(<AppShell {...tradeProps({ reporters: ['BRA'], partners: ['CHN'] })} />);
    const txt = openAndPick(container, 'Consulta detalhada');
    expect(txt).toContain('País declarante: Brasil');
    expect(txt).toContain('Parceiro: China');
  });

  it('nomeia o fluxo quando ele restringe, e cala quando está em "todos"', () => {
    const restrito = openAndPick(
      render(<AppShell {...tradeProps({ flow: 'export' })} />).container, 'Consulta detalhada');
    expect(restrito).toContain('Fluxo: Exportação');

    cleanup();
    const solto = openAndPick(
      render(<AppShell {...tradeProps({ flow: 'all' })} />).container, 'Consulta detalhada');
    expect(solto).not.toContain('Fluxo:');
  });

  it('um parceiro completo não vira recorte na referência', () => {
    // "Todos (2)" is the whole universe — declaring it as a recorte would be noise, and the
    // list's rule is already "só o que define ou restringe".
    const { container } = render(<AppShell {...tradeProps({ partners: ['CHN', 'USA'] })} />);
    expect(openAndPick(container, 'Consulta detalhada')).not.toContain('Parceiro:');
  });

  // The territory: saying "Não se aplica" is an ASSERTION about the banco, and it was
  // wrong both ways — in a banco with no geography it was noise beside a pair of
  // countries, and in a banco still loading it turned a transient state into fact.
  it('cala sobre território quando a dimensão não se aplica (ou ainda não se sabe)', () => {
    const { container } = render(
      <AppShell {...tradeProps({ geo: 'Não se aplica', geoApplies: false, reporters: ['BRA'] })} />);
    const txt = openAndPick(container, 'Consulta detalhada');
    expect(txt).not.toContain('Território');
    expect(txt).toContain('País declarante: Brasil');   // the rest of the recorte is still there
  });

  it('declara território quando a dimensão realmente se aplica', () => {
    const { container } = render(
      <AppShell {...tradeProps({ geo: 'Brasil · 27 UFs', geoApplies: true })} />);
    expect(openAndPick(container, 'Consulta detalhada')).toContain('Território: Brasil · 27 UFs');
  });
});

// ---------------------------------------------------------------------------------
// Comparativo entre territórios: the geography FILTER does not apply there (the places
// are chosen on the screen), so the reference names the places compared, never the
// filter's "Território: Brasil · 27 UFs" beside a file holding Norte and Pará.
describe('AppShell — citação do comparativo entre territórios', () => {
  beforeEach(async () => { await import('./territoryCompare.js'); });

  const openAndPick = (container, label) => {
    fireEvent.click([...container.querySelectorAll('.util-action')]
      .find((b) => b.textContent.includes('Citar painel')));
    [...container.querySelectorAll('.cite-level')]
      .find((l) => l.textContent.includes(label)).querySelector('input').click();
    return [...container.querySelectorAll('.cite-text')]
      .find((n) => !n.classList.contains('cite-text-inline')).textContent;
  };
  const props = (view, territoryCompare) => ({
    ...baseProps(),
    view,
    territoryCompare,
    summary: { startDate: '2010', endDate: '2024', products: 'Todos (7)', geo: 'Brasil · 27 UFs', geoApplies: true },
  });
  const escolha = { items: [{ level: 'regiao', code: 'N' }, { level: 'uf', code: 'PA' }] };

  it('nomeia os territórios comparados, e não o filtro de geografia', () => {
    const { container } = render(<AppShell {...props('territory_compare', escolha)} />);
    const txt = openAndPick(container, 'Consulta detalhada');
    expect(txt).toContain('Territórios comparados: Norte, Pará');
    expect(txt).not.toContain('Território: Brasil');
  });

  it('com nenhum território escolhido, não afirma recorte algum', () => {
    const { container } = render(<AppShell {...props('territory_compare', { items: [] })} />);
    const txt = openAndPick(container, 'Consulta detalhada');
    expect(txt).not.toContain('Territórios comparados');
    expect(txt).not.toContain('Território:');
  });

  it('as outras telas seguem citando o filtro de geografia', () => {
    const { container } = render(<AppShell {...props('overview', escolha)} />);
    expect(openAndPick(container, 'Consulta detalhada')).toContain('Território: Brasil · 27 UFs');
  });
});

// ---------------------------------------------------------------------------------
// The five analytical cross perspectives (v1.108.64). Their detailed reference wrote the ACTIVE
// banco's period and the global convention ("Recorte: 2010–2024. Convenções métricas: BRL · IPCA
// · t · m³" in this harness, whose summary and conventions are a PEVS panel's) over screens that
// draw COMEX exports in declared dollars, and named neither the agrupamento nor the UF; its
// "Disponível em" reopened the perspective at its default. Each one is now described from the
// read it draws (window.crossAnalysis.reference), through the same producer call with the same
// arguments, made only while the reference is open.
//
// Counter-proof: against main's AppShell.jsx every test here fails.
// ---------------------------------------------------------------------------------
describe('the reference of the five analytical cross perspectives (v1.108.64)', () => {
  // The `sources` of views.js, copied: this harness stubs the registry. The copy is pinned to the
  // truth one step away: views.js ↔ registries.py by tests/test_view_registry_parity.py, and
  // registries.py ↔ what the server reads by tests/test_view_sources_match_reads.py. Until
  // v1.108.77 the citation named PEVS alone for the two perspectives that divide by PEVS + PAM,
  // and COMTRADE for Valor agregado, which reads COMEX alone.
  const ANALISES = [
    { id: 'cross_export_coef', label: 'Coeficiente de exportação', sources: ['ibge_pevs', 'ibge_pam', 'mdic_comex'] },
    { id: 'cross_market_share', label: 'Brasil no mercado mundial', sources: ['mdic_comex', 'un_comtrade'] },
    { id: 'cross_price_spread', label: 'Preço: porteira vs. FOB', sources: ['ibge_pevs', 'ibge_pam', 'mdic_comex'] },
    { id: 'cross_mirror', label: 'Espelho comercial', sources: ['mdic_comex', 'un_comtrade'] },
    { id: 'curated_value_added', label: 'Valor agregado', sources: ['mdic_comex'] },
  ];
  const IDS = ANALISES.map((v) => v.id);
  const FONTES = [
    ...BANCOS,
    { id: 'ibge_pam', short: 'IBGE PAM', label: 'Produção · Lavouras', maturity: 'estavel', status: 'live' },
    { id: 'mdic_comex', short: 'MDIC COMEX', label: 'Comércio · Exportações', maturity: 'estavel', status: 'live' },
    { id: 'un_comtrade', short: 'UN Comtrade', label: 'Comércio · Mundo', maturity: 'estavel', status: 'live' },
  ];
  // Açaí comes first alphabetically and has no NCM: the mass-only perspectives open on Castanha.
  const CATALOGO = [
    { code: 'acai', name: 'Açaí', family: 'mass', hasCustoms: false },
    { code: 'castanha_do_para', name: 'Castanha-do-pará', family: 'mass', hasCustoms: true },
    { code: 'madeira', name: 'Madeira em tora', family: 'volume', hasCustoms: true },
  ];
  // Per perspective: its producer, a selection, the call it draws that selection with, a landed
  // response, the producer's empty shell (a read on its way), and what the reference then writes.
  const CASOS = {
    cross_export_coef: {
      produtor: 'exportCoefficient',
      pick: { view: 'cross_export_coef', ag: 'castanha_do_para', uf: 'PA' },
      args: ['castanha_do_para', ['PA']],
      dados: {
        byUf: [], national: { coefPct: 30 }, states: ['PA'],
        timeseries: [{ y: 1997, v: 20 }, { y: 2025, v: 31 }], window: { y0: 1997, y1: 2024 },
      },
      vazio: { preview: false, unit: 'mil t', byUf: [], national: {}, timeseries: [], states: [] },
      texto: 'Coeficiente de exportação (fontes: IBGE PEVS · IBGE PAM · MDIC COMEX). '
        + 'Recorte: 1997–2025 (acumulado 1997–2024). Agrupamento: Castanha-do-pará. Território: Pará (PA). '
        + 'Convenções métricas: coeficiente em % da massa produzida; produção e exportação em mil t. ',
      escopo: 'Agrupamento: Castanha-do-pará. Território: Pará (PA). ',
    },
    cross_market_share: {
      produtor: 'marketShare',
      pick: null,
      args: [null],
      dados: { series: [{ y: 2000, share: 3 }, { y: 2024, share: 4 }], byProduct: [] },
      vazio: { preview: false, unit: 'US$ bi', series: [], byProduct: [] },
      texto: 'Brasil no mercado mundial (fontes: MDIC COMEX · UN Comtrade). Recorte: 2000–2024. '
        + 'Agrupamento: Todos os agrupamentos. '
        + 'Convenções métricas: participação em % da exportação mundial; exportações em US$ bi nominais. ',
      escopo: 'Agrupamento: Todos os agrupamentos. ',
    },
    cross_price_spread: {
      produtor: 'priceSpread',
      pick: { view: 'cross_price_spread', ag: 'acai', uf: '' },
      args: ['acai', undefined],
      dados: { incompatible: false, series: [{ y: 1997, fob: 2 }, { y: 2025, fob: 3 }] },
      vazio: { preview: false, unit: 'US$/kg', series: [] },
      texto: 'Preço: porteira vs. FOB (fontes: IBGE PEVS · IBGE PAM · MDIC COMEX). Recorte: 1997–2025. Agrupamento: Açaí. '
        + 'Convenções métricas: preços em US$/kg nominais; multiplicador de preço (FOB ÷ porteira). ',
      escopo: 'Agrupamento: Açaí. ',
    },
    cross_mirror: {
      produtor: 'tradeMirror',
      pick: { view: 'cross_mirror', ag: 'madeira', uf: '' },
      args: ['madeira'],
      dados: { series: [{ y: 1997, mdic: 1 }, { y: 2026, mdic: 2 }], discrepancy: [] },
      vazio: { preview: false, unit: 'US$ bi', series: [], discrepancy: [] },
      texto: 'Espelho comercial (fontes: MDIC COMEX · UN Comtrade). Recorte: 1997–2026 (parcial). '
        + 'Agrupamento: Madeira em tora. '
        + 'Convenções métricas: exportações em US$ bi nominais; divergência em % da média das duas fontes. ',
      escopo: 'Agrupamento: Madeira em tora. ',
    },
    curated_value_added: {
      produtor: 'valueAddedAnalysis',
      pick: { view: 'curated_value_added', ag: 'castanha_do_para', uf: 'AM' },
      args: ['castanha_do_para', ['AM']],
      dados: { nCodes: 4, years: [1997, 2026], levels: [], series: [{ y: 1997, levels: {} }, { y: 2026, levels: {} }] },
      vazio: {
        preview: false, years: [], levels: [], byLevel: {}, byLevelWeight: {}, byLevelPrice: {},
        series: [], premium: 0, predominant: null, nCodes: 0,
      },
      texto: 'Valor agregado (fontes: MDIC COMEX). Recorte: 1997–2026 (parcial). '
        + 'Agrupamento: Castanha-do-pará. Território: Amazonas (AM). '
        + 'Convenções métricas: valor em US$ bi nominais; volume em mil t; preço médio em US$/kg nominais. ',
      escopo: 'Agrupamento: Castanha-do-pará. Território: Amazonas (AM). ',
    },
  };

  let salvo;
  beforeEach(() => {
    salvo = Object.fromEntries(['UF_DATA', 'anoParcial', 'ENRICH_GROUPS', 'enrichment', 'agrupamentoCatalog']
      .map((k) => [k, window[k]]));
    window.VIEW_GROUPS = [...VIEW_GROUPS, {
      id: 'analises', label: 'Análises cruzadas', hint: 'fontes fixas',
      views: ANALISES.map((v) => ({ ...v, desc: 'Análise.', crossBanco: true })),
    }];
    const porId = Object.fromEntries(window.VIEW_GROUPS.flatMap((g) => g.views.map((v) => [v.id, { ...v, group: g }])));
    window.viewById = (id) => porId[id] || null;
    window.viewLabel = (id) => porId[id]?.label || id;
    window.bancoById = (id) => FONTES.find((b) => b.id === id) || null;
    window.UF_DATA = [{ uf: 'AM', name: 'Amazonas', region: 'N' }, { uf: 'PA', name: 'Pará', region: 'N' }];
    // COMEX's 2026 is open (11 months); every other year is closed.
    window.anoParcial = (b, y) => (b === 'mdic_comex' && y === 2026 ? { ano: 2026, meses: 11 } : null);
    window.agrupamentoCatalog = () => CATALOGO;
    window.ENRICH_GROUPS = [{ id: 'castanha_do_para', label: 'Castanha-do-pará' }, { id: 'acai', label: 'Açaí' }];
    window.enrichment = { worklist: vi.fn(() => []) };
    // The harness's encoder, plus the keys of the real one for these perspectives.
    const stub = window.buildUrlState;
    window.buildUrlState = (args) => ({ ...stub(args), ...window.crossAnalysis.encode(args.view, args.analysisPick) });
  });

  afterEach(() => {
    Object.assign(window, salvo);
    for (const c of Object.values(CASOS)) delete window[c.produtor];
  });

  const abreReferencia = (container) => {
    fireEvent.click([...container.querySelectorAll('.util-action')].find((b) => b.textContent.includes('Citar painel')));
    [...container.querySelectorAll('.cite-level')]
      .find((l) => l.textContent.includes('Consulta detalhada')).querySelector('input').click();
    return container.querySelector('.cite-text:not(.cite-text-inline)').textContent;
  };
  const detalhada = (props) => {
    const { container, unmount } = render(<AppShell {...baseProps()} mode="multi" {...props} />);
    const txt = abreReferencia(container);
    unmount();
    return txt;
  };
  // The sweep's rules (N1, N2, N5 above), for each reference below.
  const bemFormada = (txt) => {
    expect(['undefined', 'null', 'NaN', '[object Object]'].filter((x) => txt.includes(x)), txt).toEqual([]);
    expect([/\.\./, / \./, /\s\s/, /:\s*\./, /—\s*—/].filter((re) => re.test(txt)).map(String), txt).toEqual([]);
    expect(txt).toMatch(/Acesso em: \d{1,2} \S+ \d{4}\.$/);
  };

  it.each(IDS)('%s: names the agrupamento, the UF, the years drawn and the units of its charts', (view) => {
    const c = CASOS[view];
    window[c.produtor] = vi.fn(() => c.dados);
    const txt = detalhada({ view, analysisPick: c.pick });
    expect(txt).toContain(` — Análise cruzada — ${c.texto}Brasília, DF: Embrapa`);
    expect(window[c.produtor].mock.calls.at(-1)).toStrictEqual(c.args);
    // Never the active banco's period nor the global convention: they describe another screen.
    expect(txt).not.toContain('2010–2024');
    expect(txt).not.toContain('BRL');
    bemFormada(txt);
  });

  it.each(IDS)('%s: claims no period and no units while the read is on its way', (view) => {
    const c = CASOS[view];
    window[c.produtor] = vi.fn(() => ({ ...c.vazio, loadError: null }));
    const txt = detalhada({ view, analysisPick: c.pick });
    expect(txt).toContain(`. Recorte: —. ${c.escopo}Brasília, DF: Embrapa`);
    expect(txt).not.toContain('Convenções métricas');
    bemFormada(txt);
  });

  it.each(IDS)('%s: claims no period and no units when the read failed', (view) => {
    const c = CASOS[view];
    window[c.produtor] = vi.fn(() => ({ ...c.vazio, loadError: 'HTTP 500' }));
    const txt = detalhada({ view, analysisPick: c.pick });
    expect(txt).toContain(`. Recorte: —. ${c.escopo}Brasília, DF: Embrapa`);
    expect(txt).not.toContain('Convenções métricas');
    bemFormada(txt);
  });

  it.each(IDS)('%s: reads nothing until the reference is open, then the call the screen draws', (view) => {
    const c = CASOS[view];
    window[c.produtor] = vi.fn(() => c.dados);
    const { container, unmount } = render(<AppShell {...baseProps()} mode="multi" view={view} analysisPick={c.pick} />);
    expect(window[c.produtor]).not.toHaveBeenCalled();
    abreReferencia(container);
    expect(window[c.produtor]).toHaveBeenCalled();
    expect(window[c.produtor].mock.calls.at(-1)).toStrictEqual(c.args);
    unmount();
  });

  it.each([
    ['cross_export_coef', 'exportCoefficient'],
    ['cross_price_spread', 'priceSpread'],
  ])('%s with no choice names the agrupamento it opens on, the first it can compute', (view, produtor) => {
    window[produtor] = vi.fn(() => CASOS[view].dados);
    const txt = detalhada({ view, analysisPick: null });
    expect(window[produtor].mock.calls.at(-1)).toStrictEqual(['castanha_do_para', undefined]);
    expect(txt).toContain('. Agrupamento: Castanha-do-pará. Convenções métricas: ');
    expect(txt).not.toContain('Território:');
  });

  it.each([
    ['cross_export_coef', { incompatible: true, incompatibleReason: 'sem-ncm', byUf: [], national: {}, timeseries: [{ y: 1997, v: null }] }],
    ['cross_price_spread', { incompatible: true, series: [{ y: 1997, fob: 2 }] }],
    ['curated_value_added', { nCodes: 0, series: [{ y: 1997, levels: {} }] }],
  ])('%s: a screen that refuses the selection or draws no chart claims no period', (view, dados) => {
    const c = CASOS[view];
    window[c.produtor] = vi.fn(() => dados);
    const txt = detalhada({ view, analysisPick: c.pick });
    expect(txt).toContain(`. Recorte: —. ${c.escopo}Brasília, DF: Embrapa`);
    expect(txt).not.toContain('Convenções métricas');
  });

  it.each([
    ['cross_export_coef', { ag: 'castanha_do_para', uf: 'PA' }, 'ag=castanha_do_para&au=PA'],
    ['cross_market_share', { ag: 'acai', uf: '' }, 'ag=acai'],
    ['cross_price_spread', { ag: 'acai', uf: 'AM' }, 'ag=acai&au=AM'],
    ['cross_mirror', { ag: 'madeira', uf: '' }, 'ag=madeira'],
    ['curated_value_added', { ag: 'castanha_do_para', uf: 'AM' }, 'ag=castanha_do_para&au=AM'],
  ])('%s: its "Disponível em" reopens the selection the reference names', (view, sel, query) => {
    window[CASOS[view].produtor] = vi.fn(() => CASOS[view].dados);
    const txt = detalhada({ view, analysisPick: { view, ...sel } });
    expect(txt.match(/Disponível em: (\S+)\. Acesso em/)[1]).toContain(query);
  });
});
