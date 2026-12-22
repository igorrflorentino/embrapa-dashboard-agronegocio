// deepLinkCross.test.jsx — a link's Cruzamento entre fontes selection (`?xs=`, `?xm=`) draws only
// what the series picker could have chosen, and the screen names what it left out.
//
// The defect (Notas da v1.107.1, reproduced against production): `?v=cross_source&xs=comex:exp_value|
// ibge_pevs:prod_value` — `comex` is the CATALOG's token for MDIC COMEX, whose banco id is
// `mdic_comex` — went straight from the link to the view. The SPA asked /api/cross/series for banco
// "comex" (200, `null`), and the producer resolved the banco through bancoById, which falls back to
// IBGE PEVS: a nameless series credited to IBGE PEVS, with no point in any year. The base 100 needs
// a year where every series has a measure, so the real series lost its own ("Não há ano em que
// todas as séries tenham medida…"). An unknown `?xm=` matched none of the three charts, and the
// card drew nothing.
//
// The registry (bancos.js), the menu (views.js), the decoder (urlState.js), the view and its rule
// (ViewCrossSource.jsx), the producer (data/producers.js, over the real resource cache) and the
// provenance store (data/dataStore.js, whose /api/source-meta read gives the comparable window
// since v1.108.42) are all the REAL modules. Only the network (fetch) and the drawing atoms are
// stubbed.

import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';

import './bancos.js';
import './views.js';
import './urlState.js';
import './CollapsingNameList.jsx';
import './ViewCrossSource.jsx';

const decode = (search) => window.readStateFromURL(search);

// The REAL registry's pairs: every (banco, metric) the series picker offers.
const offeredPairs = () => window.visibleBancos()
  .flatMap((b) => (b.metrics || []).map((m) => ({ b: b.id, m: m.id })));

describe('?xs= — the decoder keeps only a pair the picker offers', () => {
  it.each([
    ['comex:exp_value', 'banco', "the catalog's token for MDIC COMEX (banco id mdic_comex) — the reported link"],
    ['comtrade:world_exp', 'banco', "the catalog's token for UN COMTRADE (banco id un_comtrade)"],
    ['MDIC_COMEX:exp_value', 'banco', 'a banco id is matched exactly, case included'],
    [':prod_value', 'banco', 'no banco at all'],
    ['ibge_pevs:exp_value', 'metrica', 'a real banco, a series it does not offer'],
    ['mdic_comex:prod_value', 'metrica', "a real banco, another banco's series"],
    ['ibge_pam:prod_value', 'metrica', 'a real banco that offers no cross series at all'],
    ['ibge_pevs', 'metrica', 'a banco with no series named'],
    ['ibge_pevs:', 'metrica', 'an empty series id'],
  ])('%s is dropped and named (%s: %s)', (pair, motivo) => {
    const st = decode(`?v=cross_source&xs=${encodeURIComponent(pair)}|ibge_pevs:prod_value`);
    expect(st.crossState.series).toEqual([{ b: 'ibge_pevs', m: 'prod_value' }]);
    expect(st.crossState.ignored).toEqual([expect.objectContaining({ ref: pair, motivo })]);
    expect(st.crossState.fallback).toBe(false);
  });

  it('the reported link: the real series stays, the token is named with its reason', () => {
    const st = decode('?v=cross_source&xs=comex:exp_value|ibge_pevs:prod_value');
    expect(st.view).toBe('cross_source');
    expect(st.crossState.series).toEqual([{ b: 'ibge_pevs', m: 'prod_value' }]);
    expect(st.crossState.ignored).toEqual([
      { ref: 'comex:exp_value', b: 'comex', m: 'exp_value', motivo: 'banco' },
    ]);
  });

  it('keeps every pair the picker offers, exactly as written, beside the token it drops', () => {
    const pairs = offeredPairs();
    // The real registry: the PEVS halves, COMEX and COMTRADE, and the planned SEFAZ.
    expect(pairs.length).toBeGreaterThanOrEqual(13);
    for (const p of pairs) {
      const st = decode(`?v=cross_source&xs=comex:exp_value|${p.b}:${p.m}`);
      expect(st.crossState.series, `${p.b}:${p.m}`).toEqual([p]);
      expect(st.crossState.ignored.map((x) => x.ref), `${p.b}:${p.m}`).toEqual(['comex:exp_value']);
    }
  });

  it('refuses only what the link alone can judge: SEFAZ, whose maturity is still loading, stays', () => {
    // Whether a banco has data comes from /api/source-meta, which has not answered when the link
    // is decoded. The view drops it once that is known (ViewCrossSource.cov.test.jsx), and the
    // screen test below; an unknown token needs no wait.
    const st = decode('?v=cross_source&xs=sefaz_nf:internal_value|comex:exp_value|ibge_pevs:prod_value');
    expect(st.crossState.series).toEqual([
      { b: 'sefaz_nf', m: 'internal_value' }, { b: 'ibge_pevs', m: 'prod_value' },
    ]);
    expect(st.crossState.ignored.map((x) => [x.ref, x.motivo])).toEqual([['comex:exp_value', 'banco']]);
  });

  it('a repeated pair and a pair past the cap of 4 are named too, by reason', () => {
    const st = decode('?v=cross_source&xs=' + [
      'ibge_pevs:prod_value', 'ibge_pevs:prod_value', 'mdic_comex:exp_value',
      'mdic_comex:exp_price', 'un_comtrade:world_exp', 'un_comtrade:exp_value',
    ].join('|'));
    expect(st.crossState.series.map((r) => `${r.b}:${r.m}`)).toEqual([
      'ibge_pevs:prod_value', 'mdic_comex:exp_value', 'mdic_comex:exp_price', 'un_comtrade:world_exp',
    ]);
    expect(st.crossState.ignored.map((x) => [x.ref, x.motivo])).toEqual([
      ['ibge_pevs:prod_value', 'repetida'], ['un_comtrade:exp_value', 'limite'],
    ]);
  });

  it('with no pair left, the default comparison opens and `fallback` says so', () => {
    const st = decode('?v=cross_source&xs=comex:exp_value|pevs:prod_value');
    expect(st.crossState.series).toEqual(window.DEFAULT_CROSS_STATE.series);
    expect(st.crossState.ignored.map((x) => x.ref)).toEqual(['comex:exp_value', 'pevs:prod_value']);
    expect(st.crossState.fallback).toBe(true);
  });

  it('spaces around a pair are not part of it', () => {
    const st = decode('?v=cross_source&xs=' + encodeURIComponent(' ibge_pevs : prod_value | mdic_comex:exp_value '));
    expect(st.crossState.series).toEqual([
      { b: 'ibge_pevs', m: 'prod_value' }, { b: 'mdic_comex', m: 'exp_value' },
    ]);
    expect(st.crossState.ignored).toBeUndefined();
  });
});

describe('?xm= — the mode is one of the three the view draws', () => {
  it('the modes the decoder accepts are the three the view offers, each opening itself', () => {
    expect(window.CROSS_MODES.map((o) => o.id)).toEqual(['base100', 'dual', 'panels']);
    for (const { id } of window.CROSS_MODES) {
      expect(decode(`?v=cross_source&xs=ibge_pevs:prod_value&xm=${id}`).crossState.mode).toBe(id);
    }
  });

  // An absent or empty `?xm=` already opened the base 100 before v1.108.36; the screen test
  // below opens links with no `?xm=` and reads the base 100's caption.
  it.each(['xyz', 'DUAL', 'base-100'])('?xm=%s, which no chart draws, opens the base 100', (xm) => {
    expect(decode(`?v=cross_source&xs=ibge_pevs:prod_value&xm=${xm}`).crossState.mode).toBe('base100');
  });
});

// Until v1.108.42 the mode and the window were read only beside `?xs=`: a link carrying them
// alone opened the default comparison in base 100 over the whole window, whatever it asked.
describe('?xm=, ?xy0= and ?xy1= without ?xs= still open what they ask', () => {
  it('the mode alone: the default series, in that mode, with nothing named as left out', () => {
    const st = decode('?v=cross_source&xm=dual').crossState;
    expect(st.series).toEqual(window.DEFAULT_CROSS_STATE.series);
    expect(st.mode).toBe('dual');
    expect(st.ignored).toBeUndefined();
    expect(st.fallback).toBeUndefined();
  });

  it('the window alone: the default series over those years', () => {
    expect(decode('?v=cross_source&xy0=2010&xy1=2020').crossState).toEqual({
      series: window.DEFAULT_CROSS_STATE.series, mode: 'base100', y0: 2010, y1: 2020,
    });
  });

  it('the same clamp as beside the series: a mode no chart draws opens the base 100', () => {
    expect(decode('?v=cross_source&xm=xyz&xy1=2020').crossState).toMatchObject({ mode: 'base100', y1: 2020 });
  });

  it('control: a link with none of the four opens the default comparison itself', () => {
    expect(decode('?v=cross_source').crossState).toBe(window.DEFAULT_CROSS_STATE);
  });
});

// The UF the series are cut to travels as `?xu=` since v1.108.42. It was the view's own state:
// the reference left it out, and its "Disponível em" reopened a Cruzamento of Pará as national.
// Now the reference names it ("Território: Pará (PA)"), and the link must reopen it.
describe('?xu= — the UF the series are cut to', () => {
  it('alone, it opens the default comparison in that UF', () => {
    expect(decode('?v=cross_source&xu=PA').crossState).toEqual({
      series: window.DEFAULT_CROSS_STATE.series, mode: 'base100', y0: null, y1: null, uf: 'PA',
    });
  });

  it('every UF the picker offers opens itself', () => {
    // The picker lists window.UF_DATA (Atoms.UfScopePicker); the decoder accepts the same list.
    expect(window.UF_DATA).toHaveLength(27);
    for (const { uf } of window.UF_DATA) {
      expect(decode(`?v=cross_source&xs=ibge_pevs:prod_value&xu=${uf}`).crossState.uf, uf).toBe(uf);
    }
  });

  it.each(['XX', 'pa', 'BR', '', 'PA,RS'])('?xu=%s, a UF the picker does not offer, opens Brasil', (xu) => {
    const st = decode(`?v=cross_source&xs=ibge_pevs:prod_value&xu=${encodeURIComponent(xu)}`).crossState;
    expect(st.series).toEqual([{ b: 'ibge_pevs', m: 'prod_value' }]);
    expect(st).not.toHaveProperty('uf');
  });

  it('round trip: buildUrlState writes it on the Cruzamento, and it decodes back', () => {
    const crossState = { series: [{ b: 'ibge_pevs', m: 'prod_value' }], mode: 'dual', y0: 2010, y1: 2020, uf: 'PA' };
    const out = window.buildUrlState({ view: 'cross_source', isCross: true, crossState, summary: {} });
    expect(out.xu).toBe('PA');
    const q = new URLSearchParams(Object.entries(out).filter(([, v]) => v != null && v !== ''));
    expect(decode(`?${q}`).crossState).toEqual(crossState);
  });

  it('`xu` is one of the link\'s keys, left empty for Brasil and on another view', () => {
    const cs = { ...window.DEFAULT_CROSS_STATE, uf: '' };
    expect(window.buildUrlState({ view: 'cross_source', isCross: true, crossState: cs, summary: {} }).xu).toBe('');
    expect(window.buildUrlState({ view: 'overview', isCross: false, crossState: { ...cs, uf: 'PA' }, summary: {} }).xu)
      .toBe('');
    expect(window.URL_STATE_KEYS).toContain('xu');
  });
});

describe('the link the decoder rewrites carries only what is drawn', () => {
  it('buildUrlState writes the kept pairs, never the ignored ones', () => {
    const st = decode('?v=cross_source&xs=comex:exp_value|ibge_pevs:prod_value&xm=xyz');
    const out = window.buildUrlState({ view: st.view, isCross: true, crossState: st.crossState, summary: {} });
    expect(out.xs).toBe('ibge_pevs:prod_value');
    expect(out.xm).toBe('base100');
    // And it decodes back to the same selection, with nothing left to name.
    const again = decode(`?v=cross_source&xs=${out.xs}&xm=${out.xm}`);
    expect(again.crossState.series).toEqual(st.crossState.series);
    expect(again.crossState.ignored).toBeUndefined();
  });
});

// ── The screen, end to end ─────────────────────────────────────────────────────────────────────
// The real producer over the real resource cache, with only fetch stubbed: what /api/cross/series
// answers for each (banco, metric), and a record of every request the screen made.
const API_SERIES = {
  'ibge_pevs:prod_value': {
    banco: 'ibge_pevs', metric: 'prod_value', key: 'ibge_pevs:prod_value',
    label: 'Valor da extração vegetal', unit: 'R$ bi', family: 'currency', coverage: [1986, 2025],
    points: [{ y: 2022, v: 4.1 }, { y: 2023, v: 4.4 }, { y: 2024, v: 4.0 }],
  },
  'mdic_comex:exp_price': {
    banco: 'mdic_comex', metric: 'exp_price', key: 'mdic_comex:exp_price',
    label: 'Preço médio (US$/kg)', unit: 'US$/kg', family: 'ratio', coverage: [1997, 2024],
    points: [
      { y: 2022, v: 2.1, pricedShare: 1 }, { y: 2023, v: 2.4, pricedShare: 0.61 }, { y: 2024, v: 2.2, pricedShare: 1 },
    ],
  },
  // The other two series of the landing comparison (v1.108.77).
  'ibge_pevs:silv_value': {
    banco: 'ibge_pevs', metric: 'silv_value', key: 'ibge_pevs:silv_value',
    label: 'Valor da silvicultura', unit: 'R$ bi', family: 'currency', coverage: [1986, 2025],
    points: [{ y: 2022, v: 26.5 }, { y: 2023, v: 29.0 }, { y: 2024, v: 27.6 }],
  },
  'mdic_comex:exp_value': {
    banco: 'mdic_comex', metric: 'exp_value', key: 'mdic_comex:exp_value',
    label: 'Valor exportado (FOB)', unit: 'US$ bi', family: 'currency', coverage: [1997, 2024],
    points: [{ y: 2022, v: 1.5 }, { y: 2023, v: 1.7 }, { y: 2024, v: 1.6 }],
  },
};

// …and what /api/source-meta answers: since v1.108.42 the comparable window is the span each
// selected banco serves (gold_source_metadata), not a year pair written in the registry. The
// spans match the coverage of the series above.
const SOURCE_META = {
  ibge_pevs: { yearStart: 1986, yearEnd: 2025 },
  mdic_comex: { yearStart: 1997, yearEnd: 2024 },
};

let requests;
let multiLineProps;
let subscribeResource;

function stubAtoms() {
  window.KpiCardSpark = ({ label, value, sub }) => (
    <div className="kpi" data-label={label}><span className="kpi-value">{value}</span><span>{sub}</span></div>
  );
  window.LoadErrorNote = ({ error }) => (error ? <div className="load-err">{String(error)}</div> : null);
  window.SectionHeader = ({ overline, title, action }) => (<div>{overline}{title}{action}</div>);
  window.Icon = () => null;
  window.UfScopePicker = () => null;
  window.MultiLineChart = (props) => { multiLineProps = props; return <div className="mlc" />; };
  window.DualAxisLineChart = () => <div className="dual" />;
  window.StackedPanels = () => <div className="panels" />;
}

// The selection lives in React state, as in main.jsx, and the tree re-renders when a fetch
// lands, as the CrossBoundary does, and when a banco's served span lands, as main.jsx does.
function Harness({ initial }) {
  const [cs, setCs] = React.useState(initial);
  const [, tick] = React.useState(0);
  React.useEffect(() => subscribeResource(() => tick((t) => t + 1)), []);
  React.useEffect(() => window.dataStore.subscribe(() => tick((t) => t + 1)), []);
  return <window.ViewCrossSource value={cs} onChange={setCs} />;
}

beforeEach(async () => {
  requests = [];
  multiLineProps = undefined;
  // A fresh resource cache and provenance store per test, so every request is seen.
  vi.resetModules();
  ({ subscribe: subscribeResource } = await import('../data/resource.js'));
  await import('../data/dataStore.js');
  await import('../data/producers.js');
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    const u = new URL(String(url), 'http://painel.test');
    requests.push(`${u.pathname}?${u.searchParams}`);
    if (u.pathname.endsWith('/source-meta')) {
      return { ok: true, json: async () => SOURCE_META[u.searchParams.get('banco')] ?? null };
    }
    const key = `${u.searchParams.get('banco')}:${u.searchParams.get('metric')}`;
    // The real API: 200 with `null` for a pair it does not serve.
    return { ok: true, json: async () => API_SERIES[key] ?? null };
  }));
  stubAtoms();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const b of window.BANCOS) delete b.maturity;
});

describe('the Cruzamento opened from the reported link', () => {
  const abre = (search) => render(<Harness initial={decode(search).crossState} />);
  // The real series has landed when its first year's value is in the metrics table.
  const carregou = (container) => waitFor(() => expect(container.textContent).toContain('4,1 R$ bi'));

  it('asks nothing for banco "comex", keeps the base 100 of the real series, and names the pair', async () => {
    const { container } = abre('?v=cross_source&xs=comex:exp_value|ibge_pevs:prod_value');
    await carregou(container);
    expect(requests.filter((r) => r.includes('banco=comex&'))).toEqual([]);
    expect(multiLineProps.series.map((s) => s.name)).toEqual(['Valor da extração vegetal · IBGE PEVS']);
    expect(container.textContent).toContain('Cada série reindexada a 100 em 2022');
    expect(container.textContent).not.toContain('Não há ano em que');
    expect(container.textContent).toContain('Séries do link que ficaram de fora: comex:exp_value (nenhum banco com esse nome).');
  });

  it('a banco whose maturity says it has no data leaves the selection once that is known', async () => {
    window.BANCOS.find((b) => b.id === 'sefaz_nf').maturity = 'planejado';
    window.BANCOS.find((b) => b.id === 'ibge_pevs').maturity = 'estavel';
    const { container } = abre('?v=cross_source&xs=sefaz_nf:internal_value|ibge_pevs:prod_value');
    await carregou(container);
    expect(requests.filter((r) => r.includes('banco=sefaz_nf'))).toEqual([]);
    expect(multiLineProps.series.map((s) => s.name)).toEqual(['Valor da extração vegetal · IBGE PEVS']);
    expect(container.textContent).not.toContain('Não há ano em que');
    expect(container.textContent).toContain('Séries do link que ficaram de fora: '
      + 'Valor das operações · SEFAZ NFe (banco ainda sem dados).');
  });

  it('an export price over part of the value says so under the chart', async () => {
    const { container } = abre('?v=cross_source&xs=ibge_pevs:prod_value|mdic_comex:exp_price');
    await carregou(container);
    await waitFor(() => expect(container.textContent).toContain('Preço apoiado em parte do valor: 2023 (61,0%).'));
  });

  it('an unknown mode draws the base 100', async () => {
    const { container } = abre('?v=cross_source&xs=ibge_pevs:prod_value&xm=xyz');
    await carregou(container);
    expect(multiLineProps, 'no chart was drawn').toBeTruthy();
  });

  it('a link cut to a UF asks every series in it (v1.108.42)', async () => {
    const { container } = abre('?v=cross_source&xs=ibge_pevs:prod_value|mdic_comex:exp_price&xu=PA');
    await carregou(container);
    const series = requests.filter((r) => r.startsWith('/api/cross/series?') && r.includes('y0='));
    expect(series).toHaveLength(2);
    for (const r of series) expect(new URLSearchParams(r.split('?')[1]).get('states'), r).toBe('PA');
  });
});

// ── The landing comparison: both halves of the PEVS, apart (v1.108.77) ─────────────────────────
// Since v1.106.0 each half of the PEVS is a series of its own: `prod_value` the native extraction
// (SIDRA 289), `silv_value` the planted forest (SIDRA 291). The landing drew the extraction alone,
// and the silviculture, the larger half (R$ 41,17 bi against R$ 6,50 bi in 2024, as measured for
// v1.106.0), was one click away. It now draws the two side by side, never summed, after the
// headline pair. Every link the panel writes carries `xs=`, so a link or a citation made before
// reopens its own two series.
describe('the landing comparison: both halves of the PEVS, never summed (v1.108.77)', () => {
  const ANTES = [{ b: 'ibge_pevs', m: 'prod_value' }, { b: 'mdic_comex', m: 'exp_value' }];
  const PADRAO = [...ANTES, { b: 'ibge_pevs', m: 'silv_value' }];

  it('is the headline pair, then the silviculture: each a pair the picker offers, each half its table', () => {
    expect(window.DEFAULT_CROSS_STATE.series).toEqual(PADRAO);
    const ofertados = offeredPairs().map((p) => `${p.b}:${p.m}`);
    for (const r of PADRAO) expect(ofertados, `${r.b}:${r.m}`).toContain(`${r.b}:${r.m}`);
    const tabela = (m) => window.bancoById('ibge_pevs').metrics.find((x) => x.id === m).tabela;
    expect([tabela('prod_value'), tabela('silv_value')]).toEqual(['289', '291']);
  });

  it('a link made before v1.108.77 reopens exactly its two series, with nothing named as left out', () => {
    // The old default, as every link and citation of the landing carried it.
    const st = decode('?v=cross_source&xs=ibge_pevs:prod_value|mdic_comex:exp_value').crossState;
    expect(st.series).toEqual(ANTES);
    expect(st.ignored).toBeUndefined();
  });

  it('the panel writes the default into the link as its three pairs, and the link reopens it', () => {
    const out = window.buildUrlState({
      view: 'cross_source', isCross: true, crossState: window.DEFAULT_CROSS_STATE, summary: {},
    });
    expect(out.xs).toBe('ibge_pevs:prod_value|mdic_comex:exp_value|ibge_pevs:silv_value');
    const q = new URLSearchParams(Object.entries(out).filter(([, v]) => v != null && v !== ''));
    expect(decode(`?${q}`).crossState.series).toEqual(PADRAO);
  });

  it('on screen: three lines, each half of the PEVS asked for as its own series', async () => {
    const { container } = render(<Harness initial={decode('?v=cross_source').crossState} />);
    await waitFor(() => {
      for (const v of ['4,1 R$ bi', '26,5 R$ bi', '1,5 US$ bi']) expect(container.textContent).toContain(v);
    });
    expect(multiLineProps.series.map((s) => s.name)).toEqual([
      'Valor da extração vegetal · IBGE PEVS',
      'Valor exportado (FOB) · MDIC COMEX',
      'Valor da silvicultura · IBGE PEVS',
    ]);
    const pedidas = requests
      .filter((r) => r.startsWith('/api/cross/series?') && r.includes('y0='))
      .map((r) => new URLSearchParams(r.split('?')[1]))
      .map((p) => `${p.get('banco')}:${p.get('metric')}`);
    expect(pedidas.sort()).toEqual(['ibge_pevs:prod_value', 'ibge_pevs:silv_value', 'mdic_comex:exp_value']);
    expect(container.querySelector('.kpi[data-label="Séries comparadas"] .kpi-value').textContent).toBe('3 / 4');
  });
});

// ── The selection of an analytical cross perspective (?ag= / ?au=, v1.108.64) ──────────────────
// The agrupamento and the UF of Coeficiente de exportação, Brasil no mercado mundial, Preço:
// porteira vs. FOB, Espelho comercial and Valor agregado were each view's own state: the detailed
// reference could not name them, and "Disponível em", Compartilhar and a reload reopened the
// perspective at its default. They travel as `ag` and `au` (window.crossAnalysis), written only on
// the perspective they were chosen on. A link without them opens the default, and the default
// writes neither.
//
// Counter-proof: against main's urlState.js every test here fails: main writes neither key, reads
// neither, and returns no `analysisPick`.
describe('?ag= / ?au= — the selection of an analytical cross perspective (v1.108.64)', () => {
  const COM_UF = ['cross_export_coef', 'cross_price_spread', 'curated_value_added'];
  const SEM_UF = ['cross_market_share', 'cross_mirror'];
  const estado = (view, analysisPick) => ({ view, isCross: true, summary: {}, analysisPick });
  const link = (view, analysisPick) => `?${window.urlEncodeState(window.buildUrlState(estado(view, analysisPick)))}`;

  it.each(COM_UF)('%s: the agrupamento and the UF go into the link and come back', (view) => {
    const analysisPick = { view, ag: 'castanha_do_para', uf: 'PA' };
    expect(window.buildUrlState(estado(view, analysisPick))).toMatchObject({ ag: 'castanha_do_para', au: 'PA' });
    expect(decode(link(view, analysisPick)).analysisPick).toEqual(analysisPick);
  });

  it.each(SEM_UF)('%s: the agrupamento goes into the link and comes back, and no UF is written or read', (view) => {
    expect(window.buildUrlState(estado(view, { view, ag: 'madeira', uf: 'PA' }))).toMatchObject({ ag: 'madeira', au: '' });
    expect(decode(`?v=${view}&ag=madeira&au=PA`).analysisPick).toEqual({ view, ag: 'madeira', uf: '' });
  });

  it.each(COM_UF)('%s: a UF alone (the default agrupamento) travels too', (view) => {
    expect(decode(link(view, { view, ag: null, uf: 'AM' })).analysisPick).toEqual({ view, ag: null, uf: 'AM' });
  });

  it.each([...COM_UF, ...SEM_UF])('%s: with no key the perspective opens at its default, and the default writes no key', (view) => {
    expect(decode(`?v=${view}`).analysisPick).toBeNull();
    expect(window.buildUrlState(estado(view, null))).toMatchObject({ ag: '', au: '' });
    // Choosing "Todos os agrupamentos" / "Todas curadas" or "Brasil" is the default again.
    expect(window.buildUrlState(estado(view, { view, ag: null, uf: '' }))).toMatchObject({ ag: '', au: '' });
    expect(link(view, null)).not.toMatch(/[?&](ag|au)=/);
  });

  it("a selection belongs to its perspective: another one neither writes nor reads it", () => {
    const analysisPick = { view: 'cross_export_coef', ag: 'acai', uf: 'PA' };
    expect(window.buildUrlState(estado('cross_mirror', analysisPick))).toMatchObject({ ag: '', au: '' });
    expect(window.buildUrlState(estado('cross_source', analysisPick))).toMatchObject({ ag: '', au: '' });
    expect(window.buildUrlState({ ...estado('overview', analysisPick), isCross: false })).toMatchObject({ ag: '', au: '' });
    expect(decode('?v=cross_source&ag=acai&au=PA').analysisPick).toBeNull();
    expect(decode('?v=overview&ag=acai&au=PA').analysisPick).toBeNull();
  });

  it.each(['XX', 'pa', 'BR', 'PA,RS'])('?au=%s, a UF the picker does not offer, opens Brasil', (au) => {
    expect(decode(`?v=cross_export_coef&ag=acai&au=${encodeURIComponent(au)}`).analysisPick)
      .toEqual({ view: 'cross_export_coef', ag: 'acai', uf: '' });
  });

  it('an id longer than the curation writer accepts names no agrupamento and is dropped', () => {
    expect(decode(`?v=cross_mirror&ag=${'a'.repeat(201)}`).analysisPick).toBeNull();
    expect(decode(`?v=cross_mirror&ag=${'a'.repeat(200)}`).analysisPick)
      .toEqual({ view: 'cross_mirror', ag: 'a'.repeat(200), uf: '' });
  });

  it('`ag` and `au` are keys of the link', () => {
    expect(window.URL_STATE_KEYS).toEqual(expect.arrayContaining(['ag', 'au']));
  });
});
