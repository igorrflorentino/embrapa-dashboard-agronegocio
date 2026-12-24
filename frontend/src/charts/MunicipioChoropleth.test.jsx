// MunicipioChoropleth — the intra-UF municipal map. maplibre needs WebGL, which jsdom
// has not, so (like BrazilChoropleth.test.jsx) these substitute a FAKE map and assert
// the two things that actually broke in development and would break silently again:
//
//  1. the fill expression must key on `codarea`, NOT `uf`. fillColorExpression used to
//     hardcode 'uf', so the municipal map compiled a perfectly valid `match` that
//     matched nothing — every município fell through to the no-data grey, with no
//     error to explain it. A test asserting only "it painted" would still pass.
//  2. the grey tally must say WHY the municípios are grey. Under a sub-UF/município
//     facet they are outside the selection, not municípios without production.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, waitFor } from '@testing-library/react';

// The map resolves its outline colour with `cssVar` from _base.jsx, which imports the Plotly
// bundle. Nothing here draws a Plotly chart, so it is mocked, as in every other chart test.
vi.mock('./plotlyBundle', () => ({ default: {} }));

const SQUARE = [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]];
const meshFC = (...codes) => ({
  type: 'FeatureCollection',
  features: codes.map((c) => ({
    type: 'Feature', properties: { codarea: c },
    geometry: { type: 'Polygon', coordinates: SQUARE },
  })),
});

let fakeMap;
let MunicipioChoropleth;
let mapOptions; // what the component passed to new maplibregl.Map(...)

// maplibre does not read CSS custom properties: a paint value holding one makes `addLayer`
// fire an 'error' event and return WITHOUT creating the layer, and `setPaintProperty` fire
// one and keep the old value. The fake refuses the same way — it used to take anything, and
// the selected município's outline, coloured `var(--embrapa-green-darker, …)`, passed here
// while no browser ever drew it (CHANGELOG v1.108.16, Notas; see BrazilChoropleth.test.jsx).
const holdsCssVar = (v) =>
  typeof v === 'string' ? v.includes('var(') : Array.isArray(v) && v.some(holdsCssVar);

class FakeMap {
  constructor() {
    this.paintProps = {};
    this.filters = {};
    this.layers = new Set();
    this.loadHandler = null;
    this.handlers = {};
    this.touchZoomRotate = { disableRotation() {} };
    this.scrollZoom = { disable: vi.fn() };
    this.errors = []; // the messages of the 'error' events maplibre would have fired
  }
  isStyleLoaded() { return true; }
  getLayer(id) { return this.layers.has(id) ? { id } : undefined; }
  getPaintProperty(l, p) { return this.layers.has(l) ? this.paintProps[`${l}.${p}`] : undefined; }
  /** What maplibre does with a paint value it cannot read: an 'error' event, this message. */
  rejectPaint(l, p, v) {
    const error = new Error(`layers.${l}.paint.${p}: color expected, ${JSON.stringify(v)} found`);
    this.errors.push(error.message);
    if (this.handlers.error) this.handlers.error({ error });
  }
  setPaintProperty(l, p, v) {
    this.paintCalls = (this.paintCalls || 0) + 1;
    if (holdsCssVar(v)) { this.rejectPaint(l, p, v); return; }
    this.paintProps[`${l}.${p}`] = v;
  }
  setFilter(l, f) { this.filters[l] = f; }
  get fill() { return this.paintProps['mun-fill.fill-color']; }
  addSource() {}
  addLayer(spec) {
    const bad = Object.entries(spec.paint || {}).find(([, v]) => holdsCssVar(v));
    if (bad) { this.rejectPaint(spec.id, ...bad); return; } // no layer: maplibre returns here
    this.layers.add(spec.id);
    for (const [p, v] of Object.entries(spec.paint || {})) this.paintProps[`${spec.id}.${p}`] = v;
    if (spec.filter) this.filters[spec.id] = spec.filter;
  }
  on(evt, a, b) {
    if (evt === 'load') this.loadHandler = a;
    else if (typeof b === 'function') this.handlers[`${a}:${evt}`] = b;
    // Map-wide handlers ('error', the background click) were dropped, so a refused layer
    // could not even reach the component's own error log.
    else if (typeof a === 'function') this.handlers[evt] = a;
  }
  once() {}
  addControl() {}
  getCanvas() { return { style: {} }; }
  remove() {}
  fireLoad() { return act(async () => { this.loadHandler(); }); }
  /** Drive a registered layer handler, e.g. click on 'mun-fill'. */
  fire(layer, evt, payload) {
    return act(async () => { this.handlers[`${layer}:${evt}`]?.(payload); });
  }
}

let popupHtml = '';
const stubPopup = () => ({
  setLngLat() { return this; }, setHTML(html) { popupHtml = html; return this; },
  addTo() { return this; }, remove() {},
});

// The three modules the loader imports, replaced. Registered again before every test,
// because `vi.resetModules()` drops what the component imported, and once for the warm-up.
function mockMaplibre() {
  // CSS mocked for the same reason as in BrazilChoropleth.test.jsx: transformed afresh
  // after every resetModules, it could outlast waitFor under a loaded full-suite run.
  vi.doMock('maplibre-gl/dist/maplibre-gl.css', () => ({}));
  vi.doMock('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url', () => ({ default: '/w.js' }));
  vi.doMock('maplibre-gl', () => ({
    // An Error stands for a browser without WebGL: maplibre throws from the constructor.
    Map: function Map(opts) { if (fakeMap instanceof Error) throw fakeMap; mapOptions = opts; return fakeMap; },
    Popup: function Popup() { return stubPopup(); },
    NavigationControl: function NavigationControl() {},
    setWorkerUrl: () => {},
  }));
}

// The first load of the component's modules, paid while the file is collected, where no time
// limit runs — the same warm-up as in BrazilChoropleth.test.jsx, for the same reason: left to
// the tests, it fell on the first test's beforeEach alone. A load that throws is ignored here:
// each test imports the component again and reports it.
mockMaplibre();
await import('./MunicipioChoropleth.jsx').catch(() => {});
await import('./maplibreLoader.js').then((m) => m.loadMaplibre()).catch(() => {});

beforeEach(async () => {
  popupHtml = '';
  vi.resetModules();
  fakeMap = new FakeMap();
  window.autoScaleNum = (v) => (Math.abs(v) >= 1e6 ? { factor: 1e6, suffix: 'mi' } : { factor: 1, suffix: '' });
  mockMaplibre();
  global.fetch = vi.fn(() =>
    Promise.resolve({ ok: true, json: () => Promise.resolve(meshFC('1500107', '1500131', '1500206')) }),
  );
  ({ MunicipioChoropleth } = await import('./MunicipioChoropleth.jsx'));
});

afterEach(() => {
  cleanup();
  vi.doUnmock('maplibre-gl');
  vi.doUnmock('maplibre-gl/dist/maplibre-gl.css');
  vi.doUnmock('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url');
  delete window.autoScaleNum;
});

const DATA = [
  { cityCode: '1500107', city: 'Abaetetuba', value: 30e6 },
  { cityCode: '1500131', city: 'Abel Figueiredo', value: 10e6 },
];

// The map exists only once the mesh fetch and maplibre's dynamic import have settled. Same
// limits as in BrazilChoropleth.test.jsx, for the same reason: the wait gets 5 s and the test
// 10 s, so the wait can run out first and fail on its own assertion instead of on the generic
// "Test timed out".
const MAP_INIT_WAIT = { timeout: 5000 };
vi.setConfig({ testTimeout: 10_000 });

async function renderMap(props = {}) {
  const r = render(
    <MunicipioChoropleth uf="PA" data={DATA} valueKey="value" label="R$" {...props} />,
  );
  await waitFor(() => expect(fakeMap.loadHandler).toBeTypeOf('function'), MAP_INIT_WAIT);
  await fakeMap.fireLoad();
  return r;
}

describe('MunicipioChoropleth — paint', () => {
  it('keys the fill match on codarea (not uf) so the municípios actually colour', async () => {
    await renderMap();
    await waitFor(() => expect(Array.isArray(fakeMap.fill)).toBe(true));
    const fill = fakeMap.fill;
    expect(fill[0]).toBe('match');
    // THE regression: hardcoding ['get','uf'] here produced a valid expression that
    // matched nothing, painting the whole state no-data grey.
    expect(fill[1]).toEqual(['get', 'codarea']);
    expect(fill).toContain('1500107');
    expect(fill).toContain('1500131');
  });

  it('fetches the UF mesh once per UF and disables scroll zoom', async () => {
    await renderMap();
    expect(global.fetch).toHaveBeenCalledWith('/geo/municipios/PA.json');
    // Page scroll must win over map zoom (MAPA-1), same as the UF choropleth.
    expect(fakeMap.scrollZoom.disable).toHaveBeenCalled();
  });

  it('highlights the selected município and clears the highlight when none is set', async () => {
    const { rerender } = await renderMap({ selectedCity: '1500107' });
    await waitFor(() => expect(fakeMap.filters['mun-selected']).toEqual(['==', ['get', 'codarea'], '1500107']));
    rerender(<MunicipioChoropleth uf="PA" data={DATA} valueKey="value" label="R$" />);
    await waitFor(() => expect(fakeMap.filters['mun-selected']).toEqual(['==', ['get', 'codarea'], '__none__']));
  });

  it('reports a município click by its código', async () => {
    const onSelect = vi.fn();
    await renderMap({ onSelect });
    await fakeMap.fire('mun-fill', 'click', { features: [{ properties: { codarea: '1500206' } }] });
    expect(onSelect).toHaveBeenCalledWith('1500206');
  });
});

describe('MunicipioChoropleth — honest grey tally', () => {
  it('says "sem produção registrada" when nothing narrows the selection', async () => {
    const { container } = await renderMap();
    // 3 municípios in the mesh, 2 with a value → 1 grey.
    expect(container.textContent).toContain('1 município sem produção registrada');
  });

  it('says "fora do recorte" instead when a sub-UF/município facet is narrowing', async () => {
    // The greys are then EXCLUDED by the filter — calling them "sem produção" would
    // assert something the data never said.
    const { container } = await renderMap({ narrowed: true });
    expect(container.textContent).toContain('1 município fora do recorte');
    expect(container.textContent).not.toContain('sem produção registrada');
  });
});

describe('MunicipioChoropleth — degraded paths', () => {
  it('shows a pt-BR notice when the UF mesh cannot be fetched', async () => {
    global.fetch = vi.fn(() => Promise.resolve({ ok: false, status: 404 }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { container } = render(
      <MunicipioChoropleth uf="ZZ" data={DATA} valueKey="value" label="R$" />,
    );
    await waitFor(() => expect(container.textContent).toContain('Malha municipal indisponível'));
  });

  it('shows a loading notice until the mesh lands', () => {
    let resolve;
    global.fetch = vi.fn(() => new Promise((r) => { resolve = r; }));
    const { container } = render(
      <MunicipioChoropleth uf="PA" data={DATA} valueKey="value" label="R$" />,
    );
    expect(container.textContent).toContain('Carregando a malha municipal');
    expect(resolve).toBeTypeOf('function'); // never resolved — the pending state is the assertion
  });
});

// ── Tally invariants over the mesh × data space ──────────────────────────────
//
// The grey tally is an ACCOUNTING claim made to a researcher: "N municípios sem
// produção registrada". It is computed by subtracting what the data covers from what
// the mesh draws, and the two sets do not always agree — IBGE's Localidades roster
// lists at least one município (Boa Esperança do Norte/MT, created 2023) whose geometry
// the malhas API does not publish, so a município can carry data and have no polygon.
// Subtracting lengths blindly folded it into the grey count, over-claiming "sem
// produção" and, with enough of them, going negative.
//
// The per-case tests above sample two or three shapes of that overlap. These sweep it,
// because the failure mode is a wrong NUMBER on screen — the kind nobody notices.

describe('MunicipioChoropleth — tally invariants over mesh × data', () => {
  const codes = (n, from = 0) =>
    Array.from({ length: n }, (_, i) => String(1500107 + from + i));
  const rowsFor = (cs, value = 10e6) => cs.map((c) => ({ cityCode: c, city: `M${c}`, value }));
  const withMesh = (cs) => {
    global.fetch = vi.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve(meshFC(...cs)) }));
  };
  // The tally as the researcher reads it: the number in the grey caption, or 0 when the
  // caption is absent (nothing grey to report).
  const greyCount = (container) => {
    const m = container.textContent.match(/(\d+)\s+municípios?\s+(?:sem produção|fora do recorte)/);
    return m ? Number(m[1]) : 0;
  };
  const noMeshCount = (container) => {
    const m = container.textContent.match(/(\d+)\s+municípios têm dado/);
    if (m) return Number(m[1]);
    return /tem dado no período mas o IBGE/.test(container.textContent) ? 1 : 0;
  };

  // A DISTINCT uf per case, deliberately: MESH_CACHE is module-level and keyed by UF, so
  // reusing "PA" across iterations serves the FIRST mesh to every later one — the loop
  // would then assert against data it is not actually rendering, and pass by accident.
  let ufSeq = 0;
  const render1 = async (props) => {
    const uf = `U${ufSeq++}`;
    const r = render(<MunicipioChoropleth uf={uf} valueKey="value" label="R$" {...props} />);
    await waitFor(() => expect(fakeMap.loadHandler).toBeTypeOf('function'), MAP_INIT_WAIT);
    await fakeMap.fireLoad();
    return r;
  };

  it('never reports more greys than the mesh has polygons, nor fewer than zero', async () => {
    for (const meshN of [1, 3, 8]) {
      for (const dataN of [0, 1, 3, 8]) {
        const mesh = codes(meshN);
        withMesh(mesh);
        const { container, unmount } = await render1({ data: rowsFor(codes(dataN)) });
        const g = greyCount(container);
        expect(`mesh${meshN}/data${dataN}: ${g >= 0 && g <= meshN}`).toBe(`mesh${meshN}/data${dataN}: true`);
        unmount();
      }
    }
  });

  it('the greys and the drawn-with-data always add up to the mesh', async () => {
    // The accounting identity behind the sentence. If it ever fails, the number on
    // screen is describing a set that does not exist.
    for (const [meshN, dataN] of [[3, 0], [3, 1], [3, 3], [8, 2], [8, 8], [1, 1]]) {
      const mesh = codes(meshN);
      withMesh(mesh);
      const data = rowsFor(codes(dataN));
      const drawnWithData = data.filter((d) => mesh.includes(d.cityCode)).length;
      const { container, unmount } = await render1({ data });
      expect(`${meshN}/${dataN}: ${greyCount(container) + drawnWithData}`).toBe(`${meshN}/${dataN}: ${meshN}`);
      unmount();
    }
  });

  it('a município with data but NO polygon is reported apart, never folded into the greys', async () => {
    // The Boa Esperança case. Two of the three data rows are outside the mesh.
    const mesh = codes(3);                       // 1500107, 1500108, 1500109
    withMesh(mesh);
    const data = rowsFor([...mesh.slice(0, 1), '9999901', '9999902']);
    const { container } = await render1({ data });
    expect(noMeshCount(container)).toBe(2);
    // Mesh has 3 polygons, 1 of them has data ⇒ 2 grey. The two orphans must NOT inflate it.
    expect(greyCount(container)).toBe(2);
  });

  it('a zero value counts as grey, not as data', async () => {
    // `> 0` is the filter; a row that exists with no production is exactly what the
    // grey is FOR, and counting it as covered would understate the tally.
    const mesh = codes(3);
    withMesh(mesh);
    const { container } = await render1({ data: rowsFor(mesh, 0) });
    expect(greyCount(container)).toBe(3);
  });

  it('narrowed changes the WORDING and never the number', async () => {
    // With a sub-UF facet the greys are outside the selection, not unproductive —
    // a different claim about the same municípios.
    const mesh = codes(5);
    for (const narrowed of [false, true]) {
      withMesh(mesh);
      const { container, unmount } = await render1({ data: rowsFor(codes(2)), narrowed });
      expect(`${narrowed}: ${greyCount(container)}`).toBe(`${narrowed}: 3`);
      expect(container.textContent).toContain(narrowed ? 'fora do recorte' : 'sem produção registrada');
      expect(container.textContent).not.toContain(narrowed ? 'sem produção registrada' : 'fora do recorte');
      unmount();
    }
  });

  it('agrees in number: one município is singular, several are plural', async () => {
    for (const [meshN, dataN, singular] of [[1, 0, true], [2, 0, false], [4, 3, true]]) {
      withMesh(codes(meshN));
      const { container, unmount } = await render1({ data: rowsFor(codes(dataN)) });
      const txt = container.textContent;
      expect(`${meshN}/${dataN}: ${/\d+ município sem/.test(txt)}`).toBe(`${meshN}/${dataN}: ${singular}`);
      unmount();
    }
  });

  it('says nothing at all when every drawn município has data', async () => {
    // A caption reading "0 municípios sem produção" would be noise dressed as a finding.
    const mesh = codes(3);
    withMesh(mesh);
    const { container } = await render1({ data: rowsFor(mesh) });
    expect(container.textContent).not.toMatch(/sem produção|fora do recorte/);
  });
});

// ── Focusing one município hides the rest of the state ───────────────────────

describe('MunicipioChoropleth — focusCity', () => {
  it('filters both layers down to the focused município', async () => {
    render(<MunicipioChoropleth uf="PA" data={DATA} valueKey="value" label="R$"
                                focusCity="1500107" />);
    await waitFor(() => expect(fakeMap.loadHandler).toBeTypeOf('function'), MAP_INIT_WAIT);
    await fakeMap.fireLoad();
    await waitFor(() => expect(fakeMap.filters['mun-fill']).toBeTruthy());
    for (const layer of ['mun-fill', 'mun-line']) {
      expect(fakeMap.filters[layer]).toEqual(['==', ['get', 'codarea'], '1500107']);
    }
  });

  it('brings the whole state back when the focus clears', async () => {
    render(<MunicipioChoropleth uf="PA" data={DATA} valueKey="value" label="R$" />);
    await waitFor(() => expect(fakeMap.loadHandler).toBeTypeOf('function'), MAP_INIT_WAIT);
    await fakeMap.fireLoad();
    await waitFor(() => expect(fakeMap.paintProps['mun-fill.fill-color']).toBeTruthy());
    expect(fakeMap.filters['mun-fill']).toBeNull();
    expect(fakeMap.filters['mun-line']).toBeNull();
  });

  it('coerces a numeric code — the cube and the mesh disagree on type', async () => {
    // cityCode arrives as a string from /geo-mesh but a caller may hold a number; a
    // strict maplibre comparison against the wrong type silently matches nothing,
    // which looks exactly like "this município has no polygon".
    render(<MunicipioChoropleth uf="PA" data={DATA} valueKey="value" label="R$"
                                focusCity={1500107} />);
    await waitFor(() => expect(fakeMap.loadHandler).toBeTypeOf('function'), MAP_INIT_WAIT);
    await fakeMap.fireLoad();
    await waitFor(() => expect(fakeMap.filters['mun-fill']).toBeTruthy());
    expect(fakeMap.filters['mun-fill'][2]).toBe('1500107');
  });
});

describe('MunicipioChoropleth — the tally goes quiet when one município is focused', () => {
  it('does not claim greys that are no longer drawn', async () => {
    // Focusing HIDES the others rather than greying them. "143 municípios fora do
    // recorte — em cinza" would then describe a map that is not on screen — the tally
    // is an accounting claim, and it has to be about what the researcher can see.
    global.fetch = vi.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve(meshFC('1500107', '1500131', '1500206')) }));
    const { container } = render(
      <MunicipioChoropleth uf="PA" data={DATA} valueKey="value" label="R$" focusCity="1500107" />,
    );
    await waitFor(() => expect(fakeMap.loadHandler).toBeTypeOf('function'), MAP_INIT_WAIT);
    await fakeMap.fireLoad();
    expect(container.textContent).not.toMatch(/em cinza/);
  });

  it('still reports them when the whole state is on screen', async () => {
    // The guard must be the FOCUS, not a blanket silence: with the state drawn, the
    // grey municípios are visible and the count is the honest thing to say.
    global.fetch = vi.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve(meshFC('1500107', '1500131', '1500206')) }));
    const { container } = render(
      <MunicipioChoropleth uf="PA" data={DATA} valueKey="value" label="R$" />,
    );
    await waitFor(() => expect(fakeMap.loadHandler).toBeTypeOf('function'), MAP_INIT_WAIT);
    await fakeMap.fireLoad();
    expect(container.textContent).toMatch(/em cinza/);
  });
});

// ── The popup text ──────────────────────────────────────────────────────────
// There was no assertion at all on what the hover WRITES — the stub discarded the HTML. That
// very absence let the Brazil map show "AM · Amazonas" beside the value of the whole North
// for weeks (v1.33.25). Here the data does not mix grains (the row is the município's and the
// value is its own), so what gets pinned is exactly that: the displayed name is the one of
// the polygon under the cursor, and the number is that município's.
describe('MunicipioChoropleth — o popup nomeia o município do próprio polígono', () => {
  const hover = async (cityCode, props = {}) => {
    await renderMap(props);
    await fakeMap.fire('mun-fill', 'mousemove', {
      features: [{ properties: { codarea: cityCode } }], lngLat: { lng: 0, lat: 0 },
    });
    return popupHtml;
  };

  it('mostra o nome e o valor do município sob o cursor', async () => {
    const html = await hover('1500107');
    expect(html).toContain('Abaetetuba');
    expect(html).not.toContain('Abel Figueiredo');   // the neighbour must not appear
    expect(html).toMatch(/30\s*mi/);
  });

  it('cada município mostra o SEU valor, nunca o do outro', async () => {
    // The invariant, swept: for each row, that polygon's popup must carry its own
    // name and no other name of the set.
    const falhas = [];
    for (const alvo of DATA) {
      const html = await hover(alvo.cityCode);
      const outros = DATA.filter((d) => d.cityCode !== alvo.cityCode).map((d) => d.city);
      if (!html.includes(alvo.city)) falhas.push(`${alvo.city}: não se nomeia`);
      for (const o of outros) if (html.includes(o)) falhas.push(`${alvo.city}: mostra ${o}`);
      cleanup();
    }
    expect(falhas).toEqual([]);
  });

  it('um município sem linha diz "sem produção registrada", não um traço mudo', async () => {
    const html = await hover('9999999');
    expect(html).toContain('sem produção registrada');
    expect(html).not.toMatch(/\bmi\b|\bbi\b/);   // no number attributed to it
  });

  // The rows name only the municípios that have one, so until v1.108.101 a município with no
  // row showed its bare 7-digit code: in the PEVS map of PA (2025), 10 of them, one being
  // "1507755 — sem produção registrada", which is Sapucaia. The IBGE roster names them now.
  const ROSTER = { '1500107': 'Abaetetuba', '1500131': 'Abel Figueiredo', '1500206': 'Acará' };

  it('um município sem linha é nomeado pelo cadastro do IBGE, não pelo código', async () => {
    const html = await hover('1500206', { names: ROSTER });
    expect(html).toContain('Acará');
    expect(html).not.toContain('1500206');
    expect(html).toContain('sem produção registrada');
  });

  it('com o cadastro em mãos, nenhum polígono mostra um código no lugar do nome', async () => {
    // Swept over every polygon of the mesh, with a row (two) and without (one).
    const falhas = [];
    for (const [code, nome] of Object.entries(ROSTER)) {
      const html = await hover(code, { names: ROSTER });
      if (!html.includes(nome)) falhas.push(`${code}: não se nomeia`);
      if (/\b\d{7}\b/.test(html)) falhas.push(`${code}: mostra um código`);
      cleanup();
    }
    expect(falhas).toEqual([]);
  });

  it('o cadastro que chega depois do mapa vale no balão seguinte', async () => {
    // The hover handler is registered once, when the map loads. Reading `names` from its
    // closure would keep the roster of that moment, and one arriving later would never count.
    const { rerender } = await renderMap();
    rerender(<MunicipioChoropleth uf="PA" data={DATA} valueKey="value" label="R$" names={ROSTER} />);
    await fakeMap.fire('mun-fill', 'mousemove',
      { features: [{ properties: { codarea: '1500206' } }], lngLat: { lng: 0, lat: 0 } });
    expect(popupHtml).toContain('Acará');
  });

  it('sem cadastro, o código fica como último recurso', async () => {
    const html = await hover('1500206');
    expect(html).toContain('1500206');
    expect(html).toContain('sem produção registrada');
  });
});

// ── Robustness and efficiency (v1.93.1) ──────────────────────────────────────
describe('MunicipioChoropleth — robustez e eficiência', () => {
  it('mostra o aviso quando o navegador não cria o mapa (sem WebGL)', async () => {
    // The catch blocks called `setFailed`, which this component never declared: the
    // ReferenceError escaped as an unhandled rejection and the map area stayed BLANK.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fakeMap = new Error('Failed to initialize WebGL');
    const { container } = render(
      <MunicipioChoropleth uf="PA" data={DATA} valueKey="value" label="R$" />,
    );
    await waitFor(() => expect(container.textContent).toContain('Mapa indisponível neste navegador.'),
      MAP_INIT_WAIT);
    console.error.mockRestore();
  });

  it('uma linha com valor ausente diz "sem dado", não "0"', async () => {
    await renderMap({ data: [{ cityCode: '1500107', city: 'Abaetetuba', value: null }] });
    await fakeMap.fire('mun-fill', 'mousemove',
      { features: [{ properties: { codarea: '1500107' } }], lngLat: { lng: 0, lat: 0 } });
    expect(popupHtml).toContain('Abaetetuba');
    expect(popupHtml).toContain('sem dado');
    expect(popupHtml).not.toContain('sem produção registrada'); // there IS a record
  });

  it('não repinta quando o mesmo dado chega num array novo', async () => {
    // Geografia passes `scaledMunis.filter(…)`, fresh every render. Keyed on identity, each
    // re-render re-sent maplibre a match with one entry per município (853 in MG).
    const { rerender } = await renderMap();
    await waitFor(() => expect(Array.isArray(fakeMap.fill)).toBe(true));
    const before = fakeMap.paintCalls;
    rerender(<MunicipioChoropleth uf="PA" data={DATA.map((d) => ({ ...d }))} valueKey="value" label="R$" />);
    expect(fakeMap.paintCalls).toBe(before);
    rerender(<MunicipioChoropleth uf="PA" data={[{ cityCode: '1500206', city: 'X', value: 1 }]}
                                  valueKey="value" label="R$" />);
    expect(fakeMap.paintCalls).toBeGreaterThan(before);
    expect(fakeMap.fill).toContain('1500206');
  });

  it('escapa o nome no popup', async () => {
    await renderMap({ data: [{ cityCode: '1500107', city: 'A & <B>', value: 1 }] });
    await fakeMap.fire('mun-fill', 'mousemove',
      { features: [{ properties: { codarea: '1500107' } }], lngLat: { lng: 0, lat: 0 } });
    expect(popupHtml).toContain('A &amp; &lt;B&gt;');
  });
});

it('deixa o maplibre acompanhar o tamanho do contêiner (trackResize no padrão)', async () => {
  // Same contract as BrazilChoropleth: maplibre 6 resizes the canvas on its own; v1.93.5
  // removed the duplicate observer, so the default must stay on.
  await renderMap();
  expect(mapOptions).toBeTruthy();
  expect(mapOptions.trackResize).not.toBe(false);
});

// ── The selected município's outline ─────────────────────────────────────────
//
// Coloured 'var(--embrapa-green-darker, #003c1d)', the layer was refused by maplibre: the
// município chosen on the map (or by the filter) was drawn with no outline, and the error
// was logged on every município map. The fake refuses such a value the same way, so each
// test below — and 'highlights the selected município…' above — fails on that code.
describe('MunicipioChoropleth — the selected município outline', () => {
  const maplibreWarnings = (spy) =>
    spy.mock.calls.filter(([msg]) => String(msg).includes('maplibre error'));

  it('exists, in a colour maplibre accepts, and outlines the selected município', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await renderMap({ selectedCity: '1500107' });
      await waitFor(() => expect(Array.isArray(fakeMap.fill)).toBe(true));
      expect(fakeMap.getLayer('mun-selected')).toBeDefined();
      // jsdom loads no stylesheet, so the token is undefined and its fallback is used.
      expect(fakeMap.getPaintProperty('mun-selected', 'line-color')).toBe('#003c1d');
      expect(fakeMap.filters['mun-selected']).toEqual(['==', ['get', 'codarea'], '1500107']);
      expect(fakeMap.errors).toEqual([]);
      expect(maplibreWarnings(warn)).toEqual([]);
    } finally {
      warn.mockRestore();
    }
  });

  it('takes its colour from the design-system token when the page defines it', async () => {
    document.documentElement.style.setProperty('--embrapa-green-darker', '#123456');
    try {
      await renderMap({ selectedCity: '1500107' });
      await waitFor(() => expect(Array.isArray(fakeMap.fill)).toBe(true));
      expect(fakeMap.getPaintProperty('mun-selected', 'line-color')).toBe('#123456');
    } finally {
      document.documentElement.style.removeProperty('--embrapa-green-darker');
    }
  });

  it('logs no maplibre error with no município selected', async () => {
    // The layer is created on every load, so the refused colour was logged on every
    // município map, selection or not.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await renderMap();
      await waitFor(() => expect(Array.isArray(fakeMap.fill)).toBe(true));
      expect(fakeMap.getLayer('mun-selected')).toBeDefined();
      expect(fakeMap.errors).toEqual([]);
      expect(maplibreWarnings(warn)).toEqual([]);
    } finally {
      warn.mockRestore();
    }
  });

  it('the fake refuses a CSS variable as maplibre does: no layer, and the error it fires', () => {
    const m = new FakeMap();
    const seen = [];
    m.on('error', (e) => seen.push(e.error.message));
    m.addLayer({ id: 'x', type: 'line', paint: { 'line-color': 'var(--a, #000)' } });
    expect(m.getLayer('x')).toBeUndefined();
    expect(seen).toEqual(['layers.x.paint.line-color: color expected, "var(--a, #000)" found']);
  });
});
