// ViewRebanho.test.jsx — render coverage for the herd (efetivo) perspective. It LOCKS
// the keystone contract at the view level: the herd is built from STOCK products only
// (measure_kind='stock'), the composition/evolution are cabeças-only (count family),
// and animal-product FLOWS (eggs/milk) are excluded from the efetivo. We import the
// real data.js + MetricConventions.jsx so countQtyMul/formatCountQty (and UNIT_FAMILIES
// 'count') are the actual code under test, then stub only the composed widgets.
//
// ViewRebanho uses React hooks via the GLOBAL `React` (the prototype convention —
// main.jsx sets window.React in the app). Tests aren't booted through main.jsx, so we
// set it here BEFORE importing the view (the top-level `const { useState } = React`
// runs at import time).

import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

let donutProps, multiLineProps, tileMapProps;

function stubGlobals(filtered) {
  window.applyFilters = () => filtered;
  window.fmtSigned = (x) => (x >= 0 ? '+' : '') + Math.round(x) + '%';
  window.SectionHeader = ({ overline, title }) => (
    <div className="sh"><span className="sh-ov">{overline}</span><span className="sh-title">{title}</span></div>
  );
  window.EmptyCard = ({ children }) => <div className="card subtle">{children}</div>;
  // NotApplicableNote with the real atom's rule (Atoms.jsx): one line per message, nothing
  // when every message is empty — a stub that renders an empty box hides a real "nothing".
  window.NotApplicableNote = ({ note }) => {
    const msgs = note ? Object.values(note).filter(Boolean) : [];
    return msgs.length ? <div className="na-note">{msgs.join(' ')}</div> : null;
  };
  window.UnitFamilyTag = ({ family, unit }) => <span className="uft">{family}{unit ? ` · ${unit}` : ''}</span>;
  window.KpiCardSpark = ({ label, value, sub }) => (
    <div className="kpi"><span className="kpi-label">{label}</span><span className="kpi-value">{value}</span><span className="kpi-sub">{sub}</span></div>
  );
  window.Donut = (props) => { donutProps = props; return <div className="donut" />; };
  window.MultiLineChart = (props) => { multiLineProps = props; return <div className="mlc" />; };
  window.BrazilTileMap = (props) => { tileMapProps = props; return <div className="tilemap" />; };
}

let ViewRebanho;

beforeEach(async () => {
  donutProps = undefined; multiLineProps = undefined; tileMapProps = undefined;
  // The view's `const { useState } = React` runs at import time → React must be global first.
  globalThis.React = React;
  window.React = React;
  await import('./data.js');             // UNIT_FAMILIES['count'], UF_DATA tile grid
  await import('./MetricConventions.jsx'); // DEFAULT_CONVENTIONS, countQtyMul, formatCountQty
  await import('./ViewRebanho.jsx');     // registers window.ViewRebanho
  ViewRebanho = window.ViewRebanho;
  // jsdom has no fetch; the per-UF map effect calls /api/product-uf.
  global.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ uf: [] }) }));
});

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

// Bovino (234 mi cab) + Suíno (42) are STOCK herds; Ovos de galinha is a count FLOW
// (has value) and must NOT count as part of the efetivo. `unit_native` is what the API
// serves (measured on prod 2026-11-18): it is what a count is named by.
const FIXTURE = {
  products: [
    { code: '2670', name: 'Bovino', family: 'count', unit: 'un', measure_kind: 'stock', unit_native: 'Cabeças' },
    { code: '2675', name: 'Suíno', family: 'count', unit: 'un', measure_kind: 'stock', unit_native: 'Cabeças' },
    { code: '2685', name: 'Ovos de galinha', family: 'count', unit: 'un', measure_kind: 'flow', unit_native: 'Mil dúzias' },
  ],
  selectedProducts: ['2670', '2675', '2685'],
  allProductTS: {
    '2670': [{ y: 2020, v: 0, q: 200, family: 'count' }, { y: 2021, v: 0, q: 234, family: 'count' }],
    '2675': [{ y: 2020, v: 0, q: 40, family: 'count' }, { y: 2021, v: 0, q: 42, family: 'count' }],
    '2685': [{ y: 2020, v: 5, q: 50, family: 'count' }, { y: 2021, v: 6, q: 55, family: 'count' }],
  },
  ufDataFull: [{ uf: 'MT', value: 0, real: true }],
  yearStart: 2020,
  yearEnd: 2021,
};

describe('ViewRebanho — the herd (efetivo) perspective', () => {
  const conv = () => window.DEFAULT_CONVENTIONS;

  it('lists ONLY stock species in the focus selector (the egg FLOW is excluded)', () => {
    stubGlobals(FIXTURE);
    const { container } = render(<ViewRebanho summary={{}} database="ibge_ppm" conventions={conv()} />);
    const chips = [...container.querySelectorAll('.pp-chip')].map(e => e.textContent);
    expect(chips.some(t => t.includes('Bovino'))).toBe(true);
    expect(chips.some(t => t.includes('Suíno'))).toBe(true);
    expect(chips.some(t => t.includes('Ovos'))).toBe(false); // measure_kind='flow' → not herd
  });

  it('builds the composition donut from the stock species only, shares summing to 1', () => {
    stubGlobals(FIXTURE);
    render(<ViewRebanho summary={{}} database="ibge_ppm" conventions={conv()} />);
    expect(donutProps).toBeTruthy();
    const names = donutProps.data.map(d => d.name);
    expect(names).toEqual(expect.arrayContaining(['Bovino', 'Suíno']));
    expect(names).not.toContain('Ovos de galinha');
    const total = donutProps.data.reduce((s, d) => s + d.share, 0);
    expect(total).toBeCloseTo(1, 5);
    // Bovino (234) dominates Suíno (42)
    expect(donutProps.data[0].name).toBe('Bovino');
  });

  it('the 50-year evolution has ONE line per stock species (never stacked/summed)', () => {
    stubGlobals(FIXTURE);
    render(<ViewRebanho summary={{}} database="ibge_ppm" conventions={conv()} />);
    expect(multiLineProps).toBeTruthy();
    expect(multiLineProps.series.map(s => s.name)).toEqual(['Bovino', 'Suíno']);
    // each series carries absolute cabeças (q × 1e6), e.g. Bovino 2021 = 234e6
    const bov = multiLineProps.series.find(s => s.name === 'Bovino');
    expect(bov.data[bov.data.length - 1].v).toBeCloseTo(234e6, 0);
  });

  // v1.108.26: Plotly's legend sat above the plot in an 18 px margin, and with the eight species
  // of the PPM it wrapped over the start of the lines (157 px of legend, 129 px of it over the
  // plot at 1280 px, with a scroll bar). The legend is a row under the chart now, one item per
  // line in the line's own colour.
  it('the evolution’s legend is a row under the chart, not Plotly’s over the lines', () => {
    stubGlobals(FIXTURE);
    const { container } = render(<ViewRebanho summary={{}} database="ibge_ppm" conventions={conv()} />);
    expect(multiLineProps.showLegend).toBe(false);
    const card = container.querySelector('.mlc').closest('.card');
    const itens = [...card.querySelectorAll('.pc-legend .pc-legend-item')];
    expect(itens.map(i => i.textContent)).toEqual(['Bovino', 'Suíno']);
    // Each dot is its line's colour, so the row reads as the chart's legend.
    expect(itens.map(i => i.querySelector('.pc-legend-dot').style.background))
      .toEqual(multiLineProps.series.map(s => s.color));
  });

  it('defaults focus to the largest herd (Bovino) and shows its efetivo headcount KPI', () => {
    stubGlobals(FIXTURE);
    const { container } = render(<ViewRebanho summary={{}} database="ibge_ppm" conventions={conv()} />);
    expect(container.textContent).toContain('Efetivo · Bovino');
    expect(container.textContent).toMatch(/234/); // 234e6 head, pt-BR formatted
  });

  it('período FORA da cobertura não vira "0 cabeças" nem um pico de zero', () => {
    // Measured on screen on 2026-09-08 with the window at 1950–1960 (PPM starts in 1974):
    // "Efetivo = 0 un", "Pico histórico = 0 un em 1960" and "Espécies no efetivo = 8" —
    // three claims about a period the survey does not cover. The herd is not zero
    // there, it is unknown; and counting species "no efetivo" of a period with no data names
    // one thing and counts another.
    stubGlobals({ ...FIXTURE, yearStart: 1950, yearEnd: 1960 });
    const { container } = render(<ViewRebanho summary={{}} database="ibge_ppm" conventions={conv()} />);
    expect(container.textContent).not.toMatch(/Efetivo · Bovino[\s\S]{0,40}\b0\b/);
    expect(container.textContent).not.toContain('Pico histórico');
    // With no species with a point in the window, the view falls to the honest empty state.
    expect(container.textContent).toContain('Nenhum rebanho');
  });

  it('renders an honest empty state when the basket has no stock species', () => {
    stubGlobals({
      ...FIXTURE,
      products: [{ code: '2685', name: 'Ovos de galinha', family: 'count', unit: 'un', measure_kind: 'flow' }],
      selectedProducts: ['2685'],
    });
    const { container } = render(<ViewRebanho summary={{}} database="ibge_ppm" conventions={conv()} />);
    expect(container.textContent).toContain('Nenhum rebanho');
  });
});

// ── A sub-UF recorte does not apply here — and the screen says so, in every state (v1.108.2) ──────
// This perspective's series exist only for the whole country (or whole UFs): it can apply a
// sub-UF recorte in no state of it. Until v1.108.2 it showed those numbers under the
// recorte's chip without a word — while the recorte loaded, after it failed, and once it had
// loaded alike.
describe('ViewRebanho — a sub-UF recorte does not apply, and the screen says so', () => {
  const conv = () => window.DEFAULT_CONVENTIONS;
  it.each([
    ['on its way', { subUfLoading: true }],
    ['failed', { subUfLoadError: 'HTTP 503' }],
    ['resolved', { subUfLoaded: true }],
  ])('recorte %s → the note', (_estado, extra) => {
    stubGlobals({ ...FIXTURE, subUfRequested: true, ...extra });
    const { container } = render(<ViewRebanho summary={{}} database="ibge_ppm" conventions={conv()} />);
    const nota = container.querySelector('.na-note').textContent;
    expect(nota).toContain('O recorte territorial abaixo da UF não se aplica a esta perspectiva: o efetivo de cada espécie existe aqui por UF inteira, não por município.');
    expect(nota).toContain('Os números abaixo não se limitam aos municípios escolhidos.');
  });

  it('no recorte → no note', () => {
    stubGlobals(FIXTURE);
    const { container } = render(<ViewRebanho summary={{}} database="ibge_ppm" conventions={conv()} />);
    expect(container.querySelector('.na-note')).toBeNull();
  });
});

// ── Under a subset of UFs, the herd is the UFs' (v1.108.3) ───────────────────────────
// The species series are applyFilters' per-product ones. Under a UF subset they were Brazil's,
// under a title that said "Rebanho brasileiro" and a chip that said "1 UF". Now they are the
// UFs' own, the title names whose herd it is, and while the read is on its way or after it
// failed nothing is drawn — never "Nenhum rebanho", which would claim the UFs have none.
describe('ViewRebanho — under a UF subset the herd is the UFs’ own', () => {
  const conv = () => window.DEFAULT_CONVENTIONS;
  const UF = { productUfRequested: true, productUfLoading: false, productUfLoadError: null, productUfUnavailable: false };
  const titulos = (c) => [...c.querySelectorAll('.sh-title')].map((e) => e.textContent);
  const renderWith = (extra, states = ['PA']) => {
    stubGlobals({ ...FIXTURE, ...UF, ...extra });
    window.Icon = () => null;
    return render(<ViewRebanho summary={{ states }} database="ibge_ppm" conventions={conv()} />).container;
  };
  afterEach(() => { delete window.Icon; });

  it('resolved, one UF: the title names it, and nothing else is said', () => {
    const c = renderWith({});
    expect(titulos(c)).toContain('Rebanho · Pará · cabeças');
    expect(titulos(c)).not.toContain('Rebanho brasileiro · cabeças');
    expect(donutProps).toBeTruthy();
    expect(c.querySelector('.na-note')).toBeNull();
  });

  it('resolved, several UFs: the title counts them', () => {
    const c = renderWith({}, ['PA', 'AM']);
    expect(titulos(c)).toContain('Rebanho · 2 UFs · cabeças');
  });

  it.each([
    ['on its way', { productUfLoading: true }, 'Carregando as séries por produto das UFs escolhidas…'],
    ['failed', { productUfLoadError: 'HTTP 503' }, 'Não foi possível carregar as séries por produto das UFs escolhidas'],
  ])('%s: no herd drawn, the note says which — never "Nenhum rebanho"', (_estado, extra, texto) => {
    const c = renderWith({ ...extra, allProductTS: {}, productTS: {} });
    expect(donutProps).toBeUndefined();
    expect(multiLineProps).toBeUndefined();
    expect(c.querySelector('.kpi')).toBeNull();
    expect(c.textContent).not.toMatch(/Nenhum rebanho/);
    expect(c.querySelector('.na-note').textContent).toContain(texto);
  });

  it('a banco without series by UF: the national herd, titled as Brazil’s, and a note saying so', () => {
    const c = renderWith({ productUfUnavailable: true });
    expect(titulos(c)).toContain('Rebanho brasileiro · cabeças');
    expect(c.querySelector('.na-note').textContent)
      .toContain('As séries por produto deste banco existem só para o Brasil inteiro');
  });

  it('no UF subset: Brazil’s herd, titled as such, with no note', () => {
    const c = renderWith({ productUfRequested: false }, undefined);
    expect(titulos(c)).toContain('Rebanho brasileiro · cabeças');
    expect(c.querySelector('.na-note')).toBeNull();
  });
});

// ── A count is named for what it counts (v1.108.7) ──────────────────────────────────────
// Until v1.108.7 the cards, the evolution's axis and the UF map wrote the convention's unit
// beside every herd: "234.000.000 un" for Bovino under the default, "cab" under the other.
// The herd counts heads, and the screen now says so in every convention worth ONE of the
// thing; a multiple the researcher picked ('dz') keeps its own label, since the number is
// in that multiple. A species whose unit nobody named says so, and is never drawn on the
// herd's shared unit.
describe('ViewRebanho — a count is named by what it counts', () => {
  const withCount = (count) => ({
    ...window.DEFAULT_CONVENTIONS,
    units: { ...window.DEFAULT_CONVENTIONS.units, ...(count ? { count } : {}) },
  });
  const kpi = (c, label) => {
    const card = [...c.querySelectorAll('.kpi')]
      .find((k) => k.querySelector('.kpi-label').textContent === label);
    return card && { value: card.querySelector('.kpi-value').textContent, sub: card.querySelector('.kpi-sub').textContent };
  };
  const renderRb = (conv, fixture = FIXTURE) => {
    stubGlobals(fixture);
    return render(<ViewRebanho summary={{}} database="ibge_ppm" conventions={conv} />).container;
  };
  // Each printed string on its own: textContent glues neighbours ("234.000.000 un2021 vs."),
  // and a regex word boundary never falls between two word characters.
  const impressos = (c) => [...c.querySelectorAll('.kpi-value, .kpi-sub, .sh-title, .sh-ov, .uft')]
    .map((e) => e.textContent.trim());
  const UNIDADE_NUA = /(\s|\/)(un|cab)$/;

  // The table holds the unit id, not the convention: it.each runs before beforeEach has
  // imported MetricConventions.jsx, so DEFAULT_CONVENTIONS does not exist yet at that point.
  it.each([
    ['the default (un)', null],
    ['cab', 'cab'],
  ])('under %s the cards, the axis and the tag say "cabeças", never the bare unit', (_nome, count) => {
    const c = renderRb(withCount(count));
    expect(kpi(c, 'Efetivo · Bovino').value).toBe('234.000.000 cabeças');
    expect(kpi(c, 'Pico histórico').value).toBe('234.000.000 cabeças');
    expect(multiLineProps.label).toBe('cabeças');
    expect(c.textContent).toContain('count · cabeças');
    expect(impressos(c).filter((t) => UNIDADE_NUA.test(t))).toEqual([]);
  });

  it('under a multiple the researcher picked (dz), the number is in dúzias and says "dz"', () => {
    const c = renderRb(withCount('dz'));
    expect(kpi(c, 'Efetivo · Bovino').value).toBe('19.500.000 dz'); // 234e6 / 12
    expect(multiLineProps.label).toBe('dz');
  });

  it('the UF map and the UF líder card name the heads too', async () => {
    global.fetch = vi.fn(() => Promise.resolve({
      ok: true, json: () => Promise.resolve({ uf: [{ uf: 'MT', q_count: 30 }, { uf: 'GO', q_count: 20 }] }),
    }));
    const c = renderRb(withCount(null));
    await waitFor(() => expect(tileMapProps).toBeTruthy());
    expect(tileMapProps.label).toBe('cabeças');
    expect(kpi(c, 'UF líder · Bovino').sub).toBe('30.000.000 cabeças');
    expect(impressos(c).filter((t) => UNIDADE_NUA.test(t))).toEqual([]);
  });

  // A species whose unit is not recognised: its own cards say so, and the composition and
  // the evolution — which put every species on one unit — are refused and named, never drawn
  // on "cabeças", which would be a claim about something it may not count.
  const SEM_UNIDADE = {
    ...FIXTURE,
    products: [...FIXTURE.products,
      { code: '2699', name: 'Espécie sem unidade', family: 'count', unit: 'un', measure_kind: 'stock' }],
    selectedProducts: [...FIXTURE.selectedProducts, '2699'],
    allProductTS: { ...FIXTURE.allProductTS,
      '2699': [{ y: 2020, v: 0, q: 400, family: 'count' }, { y: 2021, v: 0, q: 500, family: 'count' }] },
  };

  it('an unrecognised species says "unidade não identificada" and the shared charts are refused', () => {
    const c = renderRb(withCount(null), SEM_UNIDADE);
    expect(kpi(c, 'Efetivo · Espécie sem unidade').value).toBe('500.000.000 unidade não identificada');
    expect(donutProps).toBeUndefined();
    expect(multiLineProps).toBeUndefined();
    expect(c.textContent).toContain('Contagens que não se somam');
    expect(c.textContent).toContain('Espécie sem unidade (unidade não identificada)');
    expect(c.textContent).toContain('Bovino (cabeças)');
  });

  it('under dz an unrecognised species keeps the multiple and still says it is unknown', () => {
    const c = renderRb(withCount('dz'), SEM_UNIDADE);
    expect(kpi(c, 'Efetivo · Espécie sem unidade').value)
      .toBe('41.666.667 dz (unidade não identificada)'); // 500e6 / 12
  });
});

// ── "UF líder" and "3 maiores" are UFs that raise the species (v1.108.22) ─────────────────
// The per-UF reader returns every UF in the selection, a herd of zero included. The ranking
// sorted them all, so a selection where no UF raises the species still named a leader with
// "0 cabeças" and listed zeros among the "3 maiores".
describe('ViewRebanho — the leader and the 3 maiores raise the species', () => {
  const lido = (uf) => () => Promise.resolve({ ok: true, json: () => Promise.resolve({ uf }) });
  const renderRb = (fetchImpl) => {
    stubGlobals(FIXTURE);
    // This block reads the map card's caption, which the shared stub drops.
    window.SectionHeader = ({ overline, title, action }) => (
      <div className="sh">
        <span className="sh-ov">{overline}</span>
        <span className="sh-title">{title}</span>
        <span className="sh-action">{action}</span>
      </div>
    );
    global.fetch = vi.fn(fetchImpl);
    return render(
      <ViewRebanho summary={{}} database="ibge_ppm" conventions={window.DEFAULT_CONVENTIONS} />,
    ).container;
  };
  const legenda = (c) => {
    const sh = [...c.querySelectorAll('.sh')]
      .find((k) => k.querySelector('.sh-title').textContent === 'Onde Bovino é criado');
    return sh && sh.querySelector('.sh-action').textContent;
  };
  const lider = (c) => {
    const card = [...c.querySelectorAll('.kpi')]
      .find((k) => k.querySelector('.kpi-label').textContent.startsWith('UF líder'));
    return card ? card.querySelector('.kpi-value').textContent : null;
  };

  it('no UF raises the species: no leader is named, and the caption says "—"', async () => {
    const c = renderRb(lido([{ uf: 'RS', q_count: 0 }, { uf: 'SC', q_count: 0 }]));
    await waitFor(() => expect(tileMapProps).toBeTruthy());
    expect(lider(c)).toBeNull();
    expect(legenda(c)).toBe('—');
  });

  it('a UF at zero or with no figure is skipped: the leader is the largest herd', async () => {
    const c = renderRb(lido([
      { uf: 'RS', q_count: 0 }, { uf: 'GO', q_count: 20 },
      { uf: 'PA', q_count: null }, { uf: 'MT', q_count: 30 },
    ]));
    await waitFor(() => expect(tileMapProps).toBeTruthy());
    expect(lider(c)).toBe('MT');
    expect(legenda(c)).toBe('3 maiores: MT · GO');
  });

  it('while the per-UF read is on its way the caption says "…", as the card body does', () => {
    const c = renderRb(() => new Promise(() => {}));
    expect(c.textContent).toContain('Carregando distribuição por UF…');
    expect(legenda(c)).toBe('…');
    expect(lider(c)).toBeNull();
  });

  it('the read failed: the caption says "—" and no leader is named', async () => {
    const c = renderRb(() => Promise.reject(new Error('HTTP 503')));
    await waitFor(() => expect(c.textContent).toContain('Não foi possível carregar a distribuição por UF'));
    expect(legenda(c)).toBe('—');
    expect(lider(c)).toBeNull();
  });

  // The map draws every UF; one with no figure is a tile with no number, never a herd of zero
  // (v1.108.25 — `(u.q_count || 0) * qtyMul` made it one).
  it('a UF with no figure is a tile with no number on the map, and one at zero keeps its zero', async () => {
    renderRb(lido([{ uf: 'RS', q_count: 0 }, { uf: 'PA', q_count: null }, { uf: 'MT', q_count: 30 }]));
    await waitFor(() => expect(tileMapProps).toBeTruthy());
    const tile = (sigla) => tileMapProps.data.find((u) => u.uf === sigla);
    expect(tile('PA').value).toBeNull();
    expect(tile('RS').value).toBe(0);
    expect(tile('MT').value).toBe(30000000);
  });
});

// ── The map and the leader name the year they measure (v1.108.25) ─────────────────────────
// /api/product-uf sums ONE year, the latest of the period with data for the species, and the
// card named the period: "Distribuição por UF · Bovino · 2015–2024" over the 2024 herd alone.
describe('ViewRebanho — the map and the leader name the year they measure (v1.108.25)', () => {
  const renderRb = (resposta) => {
    stubGlobals(FIXTURE);
    global.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve(resposta) }));
    return render(
      <ViewRebanho summary={{}} database="ibge_ppm" conventions={window.DEFAULT_CONVENTIONS} />,
    ).container;
  };
  const rotulo = (c) => [...c.querySelectorAll('.sh-ov')]
    .map((e) => e.textContent).find((t) => t.startsWith('Distribuição por UF'));
  const liderSub = (c) => {
    const card = [...c.querySelectorAll('.kpi')]
      .find((k) => k.querySelector('.kpi-label').textContent.startsWith('UF líder'));
    return card ? card.querySelector('.kpi-sub').textContent : null;
  };
  afterEach(() => { delete window.dataStore; });

  it('the card and the leader name the year the reader returns, not the period', async () => {
    const c = renderRb({ uf: [{ uf: 'MT', q_count: 30 }, { uf: 'GO', q_count: 20 }], year: 2021 });
    await waitFor(() => expect(tileMapProps).toBeTruthy());
    expect(rotulo(c)).toBe('Distribuição por UF · Bovino · 2021');
    expect(liderSub(c)).toBe('30.000.000 cabeças em 2021');
  });

  it('a partial latest year is marked, as the Visão geral marks it', async () => {
    window.dataStore = { meta: () => ({ latest: { yearComplete: false, completeYear: 2020, monthsInLatestYear: 8 } }) };
    const c = renderRb({ uf: [{ uf: 'MT', q_count: 30 }], year: 2021 });
    await waitFor(() => expect(tileMapProps).toBeTruthy());
    expect(rotulo(c)).toBe('Distribuição por UF · Bovino · 2021 (parcial)');
  });

  it('a reply with no year: neither the card nor the leader writes one, never the period', async () => {
    const c = renderRb({ uf: [{ uf: 'MT', q_count: 30 }] });
    await waitFor(() => expect(tileMapProps).toBeTruthy());
    expect(rotulo(c)).toBe('Distribuição por UF · Bovino');
    expect(liderSub(c)).toBe('30.000.000 cabeças');
  });

  it('an empty read has no year, and the sentence names the period it covers', async () => {
    const c = renderRb({ uf: [], year: null });
    await waitFor(() => expect(c.textContent).toContain('Sem dados por UF para esta espécie em 2020–2021.'));
    expect(rotulo(c)).toBe('Distribuição por UF · Bovino');
  });
});

// ── A maximum of zeros is no maximum (v1.108.23) ──────────────────────────────────────────
// The "Pico histórico" took the window's largest headcount starting from its first point, so
// a window of zeros named its first year: codornas × AP, 2015–2024, read "0 cabeças em 2015".
describe('ViewRebanho — the Pico histórico is a year with a herd above zero', () => {
  const pico = (qs) => {
    stubGlobals({
      ...FIXTURE,
      products: [FIXTURE.products[0]],
      selectedProducts: ['2670'],
      allProductTS: { '2670': qs.map((q, i) => ({ y: 2015 + i, v: 0, q, family: 'count' })) },
      yearStart: 2015,
      yearEnd: 2015 + qs.length - 1,
    });
    const c = render(
      <ViewRebanho summary={{}} database="ibge_ppm" conventions={window.DEFAULT_CONVENTIONS} />,
    ).container;
    const card = [...c.querySelectorAll('.kpi')]
      .find((k) => k.querySelector('.kpi-label').textContent === 'Pico histórico');
    return { value: card.querySelector('.kpi-value').textContent, sub: card.querySelector('.kpi-sub').textContent };
  };

  it('a herd of zero in every year: no peak is named, and the card says why', () => {
    expect(pico([0, 0, 0, 0])).toEqual({ value: '—', sub: 'nenhum ano acima de zero' });
  });

  it('years with no figure at all are a different reason', () => {
    expect(pico([null, null])).toEqual({ value: '—', sub: 'sem dados na janela' });
  });

  it('zeros and absences are skipped: the peak is the largest herd', () => {
    expect(pico([0, null, 30, 10])).toEqual({ value: '30.000.000 cabeças', sub: 'em 2017' });
  });

  it('a tie names the earliest year, as before', () => {
    expect(pico([0, 30, 30, 10])).toEqual({ value: '30.000.000 cabeças', sub: 'em 2016' });
  });
});

// ── A species with no head is no part of the efetivo (v1.108.24) ──────────────────────────
// PPM publishes a zeroed row for every município, so a species can have points in the window
// and no head in any of them. Measured 2026-11-28 on prod, Amapá 2015–2024: "Espécies no
// efetivo: 8" counted codornas (0 heads in every year), and the donut's legend listed them at
// "0%" — a part of a total it adds nothing to.
describe('ViewRebanho — a species with no head is out of the count and the composition', () => {
  const CODORNAS = { code: '32794', name: 'Codornas', family: 'count', unit: 'un', measure_kind: 'stock', unit_native: 'Cabeças' };
  const BUBALINO = { code: '2672', name: 'Bubalino', family: 'count', unit: 'un', measure_kind: 'stock', unit_native: 'Cabeças' };
  const serie = (qs) => qs.map((q, i) => ({ y: 2020 + i, v: 0, q, family: 'count' }));
  // The donut card's caption is read here, which the shared SectionHeader stub drops.
  const comLegenda = () => {
    window.SectionHeader = ({ overline, title, action }) => (
      <div className="sh">
        <span className="sh-ov">{overline}</span>
        <span className="sh-title">{title}</span>
        <span className="sh-action">{action}</span>
      </div>
    );
  };
  const renderCom = (products, extraTs) => {
    stubGlobals({
      ...FIXTURE,
      products,
      selectedProducts: products.map((p) => p.code),
      allProductTS: { ...FIXTURE.allProductTS, ...extraTs },
    });
    comLegenda();
    return render(
      <ViewRebanho summary={{}} database="ibge_ppm" conventions={window.DEFAULT_CONVENTIONS} />,
    ).container;
  };
  // The fixture's herds (Bovino, Suíno) plus the given species, each with its series.
  const renderRb = (extra) => renderCom(
    [...FIXTURE.products, ...extra.map(([p]) => p)],
    Object.fromEntries(extra.map(([p, qs]) => [p.code, serie(qs)])),
  );
  const card = (c, label) => {
    const k = [...c.querySelectorAll('.kpi')].find((e) => e.querySelector('.kpi-label').textContent === label);
    return { value: k.querySelector('.kpi-value').textContent, sub: k.querySelector('.kpi-sub').textContent };
  };
  const legenda = (c) => [...c.querySelectorAll('.sh')]
    .find((e) => e.querySelector('.sh-title').textContent === 'Participação por espécie (cabeças)')
    .querySelector('.sh-action').textContent;

  beforeEach(async () => { await import('./CollapsingNameList.jsx'); });

  it('codornas at zero in every year are not counted, and the card names them', () => {
    const c = renderRb([[CODORNAS, [0, 0]]]);
    expect(card(c, 'Espécies no efetivo')).toEqual({ value: '2', sub: '2020–2021 · sem cabeças: Codornas' });
  });

  it('a species with no figure in the window is a different reason', () => {
    const c = renderRb([[CODORNAS, [0, 0]], [BUBALINO, [null, null]]]);
    expect(card(c, 'Espécies no efetivo'))
      .toEqual({ value: '2', sub: '2020–2021 · sem cabeças: Codornas · sem dado: Bubalino' });
  });

  it('a species with heads in one year of the window is in the efetivo', () => {
    const c = renderRb([[CODORNAS, [5, 0]]]);
    expect(card(c, 'Espécies no efetivo')).toEqual({ value: '3', sub: '2020–2021' });
  });

  it('the donut draws only the species with heads, and names the others below it', () => {
    const c = renderRb([[CODORNAS, [0, 0]], [BUBALINO, [3, null]]]);
    expect(donutProps.data.map((d) => d.name)).toEqual(['Bovino', 'Suíno']);
    expect(legenda(c)).toBe('2 espécies');
    // One name each: the rule speaks of one species.
    expect(c.textContent).toContain('Sem cabeças em 2021: Codornas. O efetivo dessa espécie é zero nesse ano, por isso não entra na composição.');
    expect(c.textContent).toContain('Sem dado em 2021: Bubalino. A fonte não traz o efetivo dessa espécie nesse ano, por isso não entra na composição.');
  });

  it('a species keeps the colour of its line in the evolution chart beside the donut', () => {
    // Codornas sit between Bovino and Suíno in the basket, and leave the donut only.
    renderCom([FIXTURE.products[0], CODORNAS, FIXTURE.products[1]], { [CODORNAS.code]: serie([0, 0]) });
    const cores = Object.fromEntries(multiLineProps.series.map((s) => [s.name, s.color]));
    expect(multiLineProps.series.map((s) => s.name)).toEqual(['Bovino', 'Codornas', 'Suíno']);
    expect(donutProps.data.map((d) => [d.name, d.color]))
      .toEqual([['Bovino', cores.Bovino], ['Suíno', cores['Suíno']]]);
  });

  it('one species with heads: the caption says "1 espécie"', () => {
    const c = renderCom([FIXTURE.products[0], CODORNAS], { [CODORNAS.code]: serie([0, 0]) });
    expect(legenda(c)).toBe('1 espécie');
  });
});

// ── The composition is ONE year of the window (v1.108.25) ──────────────────────────────────
// Each species took its own last point up to the window's end, under a card labelled with
// that END: a window past the survey's latest year named a year with no herd, and a species
// whose series stops earlier entered with an older year beside the others.
describe('ViewRebanho — the composition is one year of the window (v1.108.25)', () => {
  const renderJanela = (yearStart, yearEnd, ts = {}) => {
    stubGlobals({ ...FIXTURE, yearStart, yearEnd, allProductTS: { ...FIXTURE.allProductTS, ...ts } });
    return render(
      <ViewRebanho summary={{}} database="ibge_ppm" conventions={window.DEFAULT_CONVENTIONS} />,
    ).container;
  };
  const rotulo = (c) => [...c.querySelectorAll('.sh-ov')]
    .map((e) => e.textContent).find((t) => t.startsWith('Composição do efetivo'));
  const ponto = (y, q) => ({ y, v: 0, q, family: 'count' });

  beforeEach(async () => { await import('./CollapsingNameList.jsx'); });

  it('a species whose series stops earlier does not enter with its older year', () => {
    // Suíno stops in 2020: it entered the 2021 composition with its 2020 herd.
    const c = renderJanela(2020, 2021, { '2675': [ponto(2020, 40)] });
    expect(rotulo(c)).toBe('Composição do efetivo · 2021');
    expect(donutProps.data.map((d) => d.name)).toEqual(['Bovino']);
    expect(c.textContent).toContain('Sem dado em 2021: Suíno. A fonte não traz o efetivo dessa espécie nesse ano');
  });

  it('a window past the data names the year of the herd it draws, not the window’s end', () => {
    const c = renderJanela(2020, 2023);
    expect(rotulo(c)).toBe('Composição do efetivo · 2021');
    expect(donutProps.data.map((d) => [d.name, d.q])).toEqual([['Bovino', 234000000], ['Suíno', 42000000]]);
  });

  it('a year whose herds are all at zero: a sentence instead of an empty donut, and the list names them', () => {
    const c = renderJanela(2020, 2021, {
      '2670': [ponto(2020, 200), ponto(2021, 0)], '2675': [ponto(2020, 40), ponto(2021, 0)],
    });
    expect(donutProps).toBeUndefined();
    expect(c.textContent).toContain('Nenhuma espécie tem cabeças em 2021.');
    expect(c.textContent).toContain('Sem cabeças em 2021: Bovino, Suíno. O efetivo dessas espécies é zero nesse ano');
  });
});

// ── The herd is the selection's (v1.108.30) ────────────────────────────────────────────────
// The species came from `filtered.products`, the whole banco. Measured on prod 2026-11-29: a
// basket of galináceos and bubalinos, under a chip that said "Produtos 2 de 14", drew "Espécies
// no efetivo: 8", eight chips, eight lines and an eight-slice donut. The species are now the
// selection's stock products, in the banco's order, and an empty screen says which reason it is.
describe('ViewRebanho — the herd is the selection’s (v1.108.30)', () => {
  const GALINACEOS = { code: '32796', name: 'Galináceos - total', family: 'count', unit: 'un', measure_kind: 'stock', unit_native: 'Cabeças' };
  // The fixture's banco (Bovino, Suíno, Ovos de galinha) plus a third herd, so a basket of two
  // species is a proper part of it.
  const BANCO = {
    ...FIXTURE,
    products: [...FIXTURE.products, GALINACEOS],
    allProductTS: { ...FIXTURE.allProductTS,
      '32796': [{ y: 2020, v: 0, q: 1500, family: 'count' }, { y: 2021, v: 0, q: 1600, family: 'count' }] },
  };
  const UF = { productUfRequested: true, productUfLoading: false, productUfLoadError: null, productUfUnavailable: false };
  const visao = (summary = {}) => (
    <ViewRebanho summary={summary} database="ibge_ppm" conventions={window.DEFAULT_CONVENTIONS} />
  );
  const renderCesta = (selectedProducts, extra = {}, summary = {}) => {
    stubGlobals({ ...BANCO, selectedProducts, ...extra });
    return render(visao(summary));
  };
  const chips = (c) => [...c.querySelectorAll('.pp-chip')].map((e) => e.textContent);
  const card = (c, label) => {
    const k = [...c.querySelectorAll('.kpi')].find((e) => e.querySelector('.kpi-label').textContent === label);
    return k && { value: k.querySelector('.kpi-value').textContent, sub: k.querySelector('.kpi-sub').textContent };
  };

  beforeEach(async () => { await import('./CollapsingNameList.jsx'); });

  it('a basket of two species: two chips, two lines, two slices, and the count says 2', () => {
    // Built in the other order: the chips and the lines keep the banco's.
    const { container: c } = renderCesta(['32796', '2675']);
    expect(chips(c)).toEqual(['Suíno', 'Galináceos - total']);
    expect(multiLineProps.series.map((s) => s.name)).toEqual(['Suíno', 'Galináceos - total']);
    expect(donutProps.data.map((d) => d.name)).toEqual(['Galináceos - total', 'Suíno']);
    expect(card(c, 'Espécies no efetivo')).toEqual({ value: '2', sub: '2020–2021' });
    expect(c.textContent).not.toContain('Bovino');
  });

  it('the shares are of the basket’s herd, and the focus opens on its largest species', () => {
    const { container: c } = renderCesta(['32796', '2675']);
    // 1.600 and 42 million heads in 2021: 97,4% and 2,6% of the basket's herd. Over the whole
    // banco (with Bovino's 234) they would be 85% and 2,2%.
    const [gal, sui] = donutProps.data.map((d) => d.share);
    expect(gal).toBeCloseTo(1600 / 1642, 12);
    expect(sui).toBeCloseTo(42 / 1642, 12);
    expect(c.textContent).toContain('Efetivo · Galináceos - total');
  });

  it('the whole banco selected: every species, as before (control)', () => {
    const { container: c } = renderCesta(['2670', '2675', '2685', '32796']);
    expect(chips(c)).toEqual(['Bovino', 'Suíno', 'Galináceos - total']);
    expect(card(c, 'Espécies no efetivo').value).toBe('3');
  });

  it('a focused species the new basket leaves out: the focus moves to the basket’s largest', () => {
    const { container: c, rerender } = renderCesta(['2670', '2675']);
    fireEvent.click([...c.querySelectorAll('.pp-chip')].find((e) => e.textContent === 'Suíno'));
    expect(c.textContent).toContain('Efetivo · Suíno');
    window.applyFilters = () => ({ ...BANCO, selectedProducts: ['2670', '32796'] });
    rerender(visao());
    expect(chips(c)).toEqual(['Bovino', 'Galináceos - total']);
    expect(c.textContent).toContain('Efetivo · Galináceos - total');
  });

  it('a basket with only an animal product: the selection has no herd, and the screen says so', () => {
    const { container: c } = renderCesta(['2685']);
    expect(c.textContent).toBe('Nenhum rebanho (estoque) na seleção atual. Ajuste os filtros para incluir espécies do efetivo dos rebanhos.');
    expect(donutProps).toBeUndefined();
  });

  it('an empty basket: nothing selected, as the Visão geral says it', () => {
    const { container: c } = renderCesta([]);
    expect(c.textContent).toBe('Nenhum produto selecionado nos filtros.');
  });

  // The window case shared the sentence above, whose advice (include species) was wrong for a
  // selection that held every species: the period is what to change.
  it('herd species with no point in the window: the period is the reason, and the years are named', () => {
    const { container: c } = renderCesta(['2670', '2675'], { yearStart: 1950, yearEnd: 1960 });
    expect(c.textContent).toBe('Nenhum rebanho da seleção tem dado em 1950–1960. A fonte registra o efetivo dessas espécies de 2020 a 2021.');
  });

  it('one species past the records: the sentence speaks of one, and names a one-year window as a year', () => {
    const { container: c } = renderCesta(['2670'], { yearStart: 2030, yearEnd: 2030 });
    expect(c.textContent).toBe('Nenhum rebanho da seleção tem dado em 2030. A fonte registra o efetivo dessa espécie de 2020 a 2021.');
  });

  it('a window in a gap between the records: the years are not named, as they would read as covering it', () => {
    const { container: c } = renderCesta(['2670'], {
      yearStart: 2014, yearEnd: 2016,
      allProductTS: { ...BANCO.allProductTS,
        '2670': [{ y: 2010, v: 0, q: 100, family: 'count' }, { y: 2020, v: 0, q: 200, family: 'count' }] },
    });
    expect(c.textContent).toBe('Nenhum rebanho da seleção tem dado em 2014–2016.');
  });

  it('under a UF subset the years are the UFs’, and the sentence says so, for one UF or several', () => {
    const { container: c, rerender } = renderCesta(['2670', '2675'], { ...UF, yearStart: 1950, yearEnd: 1960 }, { states: ['PA'] });
    expect(c.textContent).toBe('Nenhum rebanho da seleção tem dado na UF escolhida em 1950–1960. A fonte registra o efetivo dessas espécies na UF escolhida de 2020 a 2021.');
    rerender(visao({ states: ['PA', 'SC'] }));
    expect(c.textContent).toBe('Nenhum rebanho da seleção tem dado nas UFs escolhidas em 1950–1960. A fonte registra o efetivo dessas espécies nas UFs escolhidas de 2020 a 2021.');
  });

  it('an empty UF selection is said like an empty basket, never as UFs nobody chose', () => {
    // An empty UF selection reads no series: "none", measured (dataFilters.js).
    const { container: c } = renderCesta(['2670'], { ...UF, allProductTS: {} }, { states: [] });
    expect(c.textContent).toBe('Nenhuma UF selecionada nos filtros.');
  });
});
