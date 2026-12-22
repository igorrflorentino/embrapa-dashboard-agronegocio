// BrazilChoropleth — the paint path. Guards the first-load bug where the map stayed
// grey until the researcher changed a metric.
//
// maplibre needs WebGL, which jsdom has not, so the component would degrade to
// "Mapa indisponível" here. These tests substitute a FAKE map that reproduces the
// ORDERING that made the bug real: the API data lands BEFORE maplibre finishes loading,
// so the layer the paint effect needs does not exist yet when the data arrives.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, waitFor } from '@testing-library/react';

// The map resolves its outline colour with `cssVar` from _base.jsx, which imports the Plotly
// bundle. Nothing here draws a Plotly chart, so it is mocked, as in every other chart test.
vi.mock('./plotlyBundle', () => ({ default: {} }));

const DATA = [
  { uf: 'PA', name: 'Pará', value: 2907738239 },
  { uf: 'MT', name: 'Mato Grosso', value: 1200000000 },
];

let fakeMap;
let BrazilChoropleth;
let calls = []; // ordered record of maplibre entry points the component touched
let workerUrl;
let mapOptions; // what the component passed to `new maplibregl.Map(...)`

// maplibre checks every paint value against its style spec, and a colour has to BE a colour:
// it does not read CSS custom properties. Handed one, `addLayer` fires an 'error' event and
// returns WITHOUT creating the layer, and `setPaintProperty` fires one and keeps the old
// value (maplibre 6: Style.addLayer, StyleLayer.setPaintProperty). This fake used to take any
// value, which is how a `var(--embrapa-green-darker, …)` outline passed every test here while
// no browser ever drew it (CHANGELOG v1.108.16, Notas). It now refuses the same way.
const holdsCssVar = (v) =>
  typeof v === 'string' ? v.includes('var(') : Array.isArray(v) && v.some(holdsCssVar);

// Stand-in for maplibre's Map. 'load' is fired MANUALLY by each test so the ordering
// against the data effect is explicit; 'idle' fires on a later tick, as maplibre's does
// once the style has settled.
class FakeMap {
  constructor({ styleReady = true, autoIdle = true } = {}) {
    this.autoIdle = autoIdle;
    this.idleQueue = [];
    this.paintCalls = 0;
    this.fitCalls = 0;
    this.paintProps = {};
    this.handlers = {};
    this.layers = new Set();
    this.styleReady = styleReady;
    this.loadHandler = null;
    this.idleHandlers = 0;
    this.touchZoomRotate = { disableRotation() {} };
    this.scrollZoom = { disable() {} };
    this.filters = {};
    this.errors = []; // the messages of the 'error' events maplibre would have fired
  }
  isStyleLoaded() {
    return this.styleReady;
  }
  getLayer(id) {
    return this.layers.has(id) ? { id } : undefined;
  }
  getPaintProperty(layer, prop) {
    return this.layers.has(layer) ? this.paintProps[`${layer}.${prop}`] : undefined;
  }
  /** What maplibre does with a paint value it cannot read: an 'error' event, this message. */
  rejectPaint(layer, prop, value) {
    const error = new Error(`layers.${layer}.paint.${prop}: color expected, ${JSON.stringify(value)} found`);
    this.errors.push(error.message);
    if (this.handlers.error) this.handlers.error({ error });
  }
  setPaintProperty(layer, prop, value) {
    this.paintCalls += 1;
    if (holdsCssVar(value)) { this.rejectPaint(layer, prop, value); return; }
    this.paintProps[`${layer}.${prop}`] = value;
  }
  setFilter(layer, filter) {
    this.filters[layer] = filter;
  }
  fitBounds() {
    this.fitCalls += 1;
  }
  get fill() {
    return this.paintProps['uf-fill.fill-color'];
  }
  addSource() {}
  addLayer(spec) {
    const bad = Object.entries(spec.paint || {}).find(([, v]) => holdsCssVar(v));
    if (bad) { this.rejectPaint(spec.id, ...bad); return; } // no layer: maplibre returns here
    this.layers.add(spec.id);
    for (const [prop, v] of Object.entries(spec.paint || {})) this.paintProps[`${spec.id}.${prop}`] = v;
    if (spec.filter) this.filters[spec.id] = spec.filter;
  }
  on(evt, a, b) {
    if (evt === 'load') { this.loadHandler = typeof a === 'function' ? a : b; return; }
    // Layer handlers were dropped here, which made the hover popup untestable — and the
    // popup is where a row's IDENTITY is shown, so nothing guarded it naming the wrong
    // subject. Keyed by `${event}:${layer}` so a test can fire one directly.
    if (typeof b === 'function') this.handlers[`${evt}:${a}`] = b;
    else if (typeof a === 'function') this.handlers[evt] = a;
  }
  once(evt, fn) {
    if (evt !== 'idle') return;
    this.idleHandlers += 1;
    if (!this.autoIdle) { this.idleQueue.push(fn); return; }
    setTimeout(() => {
      this.styleReady = true; // the style finished settling
      fn();
    }, 0);
  }
  /** Settle the style and run every queued 'idle' handler (autoIdle: false). */
  fireIdle() {
    return act(async () => {
      this.styleReady = true;
      const queued = this.idleQueue.splice(0);
      queued.forEach((fn) => fn());
    });
  }
  fireLoad() {
    return act(async () => {
      this.loadHandler();
    });
  }
  addControl() {}
  getCanvas() {
    return { style: {} };
  }
  remove() {}
}

const noop = () => {};
let popupHtml = '';
const stubPopup = () => ({
  setLngLat() { return this; },
  setHTML(html) { popupHtml = html; return this; },
  addTo() { return this; },
  remove: noop,
});

// The three modules the loader imports, replaced. Registered again before every test,
// because `vi.resetModules()` drops what the component imported, and once for the warm-up.
function mockMaplibre() {
  // The real worker is a 470 kB bundle; under jsdom we only need the URL string.
  // The CSS too: left real, Vite transformed maplibre's stylesheet again after every
  // resetModules, and under a loaded full-suite run that alone could outlast waitFor's
  // 1 s default. That was the intermittent failure seen in CI-like runs (v1.93.1).
  vi.doMock('maplibre-gl/dist/maplibre-gl.css', () => ({}));
  vi.doMock('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url', () => ({
    default: '/assets/maplibre-gl-worker.js',
  }));
  // NAMED exports, no `default` — this mirrors maplibre 5+, which is pure ESM with no
  // default export. Mocking a `default` here would let a component that reads
  // `(await import(…)).default` pass the suite while breaking against the real library.
  vi.doMock('maplibre-gl', () => ({
    // Plain functions so `new maplibregl.Map(...)` constructs; returning an object from a
    // constructor hands back that object.
    Map: function Map(opts) {
      calls.push('Map');
      mapOptions = opts;
      // An Error stands for a browser without WebGL: maplibre throws from the constructor.
      if (fakeMap instanceof Error) throw fakeMap;
      return fakeMap;
    },
    Popup: function Popup() {
      return stubPopup();
    },
    NavigationControl: function NavigationControl() {},
    setWorkerUrl: (url) => {
      calls.push('setWorkerUrl');
      workerUrl = url;
    },
  }));
}

// The FIRST load of the component's modules is paid here, while the file is collected, where
// no time limit runs. vitest fetches and transforms a module the first time a worker asks for
// it and keeps that copy through every `vi.resetModules()`, so a test only re-runs it. Left to
// the tests, that first load fell on the first test's beforeEach alone, under the 10 s limit of
// hooks, and with 40 workers it took up to 6.7 s there. The first test is still the slowest of
// the file: its body pays the worker's first render, which this load does not do.
// A load that throws is ignored here: each test imports the component again and reports it.
mockMaplibre();
await import('./BrazilChoropleth.jsx').catch(() => {});
await import('./maplibreLoader.js').then((m) => m.loadMaplibre()).catch(() => {});

beforeEach(async () => {
  vi.resetModules();
  calls = [];
  popupHtml = '';
  workerUrl = undefined;
  mockMaplibre();
  ({ BrazilChoropleth } = await import('./BrazilChoropleth.jsx'));
});

afterEach(() => {
  cleanup();
  vi.doUnmock('maplibre-gl');
  vi.doUnmock('maplibre-gl/dist/maplibre-gl.css');
  vi.doUnmock('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url');
});

// maplibre is imported dynamically, so the map only exists a few microtasks in, and the tests
// wait for it: up to 5 s, room for a busy machine running the whole suite. That wait has to be
// able to run out before the TEST does, so that a map that never comes up fails on the wait's
// assertion, which names what did not happen. Under vitest's default of 5 s per test it never
// could: the test's clock starts at the render, before the wait, and ran out first with the
// generic "Test timed out in 5000ms". So the tests here get 10 s: the wait keeps its full 5 s
// as long as the render before it takes under 5 s.
const MAP_INIT_WAIT = { timeout: 5000 };
vi.setConfig({ testTimeout: 10_000 });

async function waitForMapInit() {
  await waitFor(() => expect(fakeMap.loadHandler).toBeTypeOf('function'), MAP_INIT_WAIT);
}

describe('BrazilChoropleth — first paint', () => {
  it('colours the map when the data arrives before maplibre finishes loading', async () => {
    // THE BUG, in its real order: the API resolves first, so the paint effect runs while
    // 'uf-fill' does not exist yet and used to return silently — permanently. Then the
    // load handler painted from its own closure, frozen at the FIRST render, when data
    // was still empty ⇒ a flat no-data grey. Nothing re-ran paint afterwards, so the map
    // stayed grey until the researcher changed a metric, which re-fired the effect with
    // everything finally in place. That workaround was the only reason it ever coloured.
    fakeMap = new FakeMap();
    const { rerender } = render(<BrazilChoropleth data={[]} valueKey="value" label="R$" />);
    await waitForMapInit();

    rerender(<BrazilChoropleth data={DATA} valueKey="value" label="R$" />);
    expect(fakeMap.fill).toBeUndefined(); // no layer yet — nothing could have painted

    await fakeMap.fireLoad();

    await waitFor(() => {
      const fill = fakeMap.fill;
      expect(Array.isArray(fill)).toBe(true); // a data-driven `match`, not a flat colour
      expect(fill[0]).toBe('match');
      expect(fill).toContain('PA'); // …built from the CURRENT data, not the empty first render
    });
  });

  it('retries instead of giving up when the style is not ready yet', async () => {
    // The other half of the same bug: right after addSource/addLayer the style can still
    // be settling, so isStyleLoaded() is briefly false. Bailing on that made the miss
    // permanent; deferring to the map's 'idle' event lets it self-heal.
    fakeMap = new FakeMap({ styleReady: false });
    render(<BrazilChoropleth data={DATA} valueKey="value" label="R$" />);
    await waitForMapInit();
    await fakeMap.fireLoad();

    await waitFor(() => expect(Array.isArray(fakeMap.fill)).toBe(true));
    expect(fakeMap.idleHandlers).toBeGreaterThan(0); // it really did defer, not luck out
  });
});

describe('BrazilChoropleth — maplibre worker wiring', () => {
  it('points maplibre at the bundled worker BEFORE constructing the map', async () => {
    // maplibre spins up its worker pool on the first `new Map()`, so a setWorkerUrl that
    // lands afterwards is ignored and the library falls back to guessing the URL from its
    // own import.meta.url — the guess that resolves to an asset Vite never emitted, leaving
    // the worker dead, every source unloaded, and the map permanently blank.
    fakeMap = new FakeMap();
    render(<BrazilChoropleth data={DATA} valueKey="value" label="R$" />);
    await waitForMapInit();

    expect(calls).toEqual(['setWorkerUrl', 'Map']);
    expect(workerUrl).toBeTruthy();
  });
});

// ── seamless: hiding the UF divisions inside a group ─────────────────────────
//
// The região grain paints every UF with its macrorregião's total, so the state lines
// inside a block contradict the unit of analysis. `seamless` paints the outline in each
// state's own fill colour: a border between two states of the same region disappears,
// and the step between regions stays exactly where the colours already change. No
// boundary is invented — one is hidden only where both sides are the same colour.

describe('BrazilChoropleth — seamless outlines', () => {
  const rows = [
    { uf: 'PA', value: 10 }, { uf: 'AM', value: 10 }, { uf: 'SP', value: 3 },
  ];
  const lineColor = () => fakeMap.paintProps['uf-line.line-color'];

  it('paints the outline with the FILL expression instead of white', async () => {
    fakeMap = new FakeMap();
    render(<BrazilChoropleth data={rows} valueKey="value" label="R$" seamless />);
    await waitForMapInit();
    await fakeMap.fireLoad();
    await waitFor(() => expect(Array.isArray(fakeMap.fill)).toBe(true));
    // Same match expression on both layers ⇒ a border between two same-coloured states
    // is drawn in that colour, i.e. it vanishes.
    expect(lineColor()).toEqual(fakeMap.fill);
  });

  it('keeps the white seam by default — the UF grain still needs its divisions', async () => {
    fakeMap = new FakeMap();
    render(<BrazilChoropleth data={rows} valueKey="value" label="R$" />);
    await waitForMapInit();
    await fakeMap.fireLoad();
    await waitFor(() => expect(Array.isArray(fakeMap.fill)).toBe(true));
    expect(lineColor()).toBe('#ffffff');
  });
});

// ── Drilling in hides the rest of the country ────────────────────────────────
//
// At a given level the map answers "what is inside here". Leaving the neighbours drawn
// invites reading them as part of the answer — and at região level they carry another
// region's colour entirely, so a greyed-out neighbour would be actively misleading.

describe('BrazilChoropleth — focusUfs', () => {
  const rows = [{ uf: 'PA', value: 10 }, { uf: 'AM', value: 6 }, { uf: 'SP', value: 3 }];

  it('filters BOTH the fill and the outline to the focused UFs', async () => {
    fakeMap = new FakeMap();
    render(<BrazilChoropleth data={rows} valueKey="value" label="R$" focusUfs={['PA', 'AM']} />);
    await waitForMapInit();
    await fakeMap.fireLoad();
    await waitFor(() => expect(fakeMap.filters['uf-fill']).toBeTruthy());
    // The outline too: filtering only the fill would leave the neighbours' borders
    // floating over an empty map.
    for (const layer of ['uf-fill', 'uf-line']) {
      expect(fakeMap.filters[layer]).toEqual(['in', ['get', 'uf'], ['literal', ['PA', 'AM']]]);
    }
  });

  it('clears the filter when nothing is focused, so the country comes back', async () => {
    fakeMap = new FakeMap();
    render(<BrazilChoropleth data={rows} valueKey="value" label="R$" />);
    await waitForMapInit();
    await fakeMap.fireLoad();
    await waitFor(() => expect(Array.isArray(fakeMap.fill)).toBe(true));
    expect(fakeMap.filters['uf-fill']).toBeNull();
    expect(fakeMap.filters['uf-line']).toBeNull();
  });

  it('treats an empty focus list as no focus, not as an empty map', async () => {
    // A selection that resolves to zero UFs must not blank the map — that reads as a
    // broken render rather than as "nothing matched".
    fakeMap = new FakeMap();
    render(<BrazilChoropleth data={rows} valueKey="value" label="R$" focusUfs={[]} />);
    await waitForMapInit();
    await fakeMap.fireLoad();
    await waitFor(() => expect(Array.isArray(fakeMap.fill)).toBe(true));
    expect(fakeMap.filters['uf-fill']).toBeNull();
  });
});

// ── The popup names the SUBJECT of the number, not the polygon ─────────────
// The região has no geometry of its own: each UF is painted with the total of ITS região, and five
// blocks appear. But the row kept carrying the UF's identity, so the hover read
// "AM · Amazonas / 3,8 bi" when 3,8 bi was the whole Norte — the label naming a set
// smaller than the number. Whoever builds the row declares what it represents; the popup obeys.
describe('BrazilChoropleth — o popup nomeia o sujeito do valor', () => {
  const hover = async (rows, feature) => {
    fakeMap = new FakeMap();
    render(<BrazilChoropleth data={rows} valueKey="value" label="R$" />);
    await waitForMapInit();   // maplibre is lazy-imported; handlers exist only after this
    await fakeMap.fireLoad();
    await act(async () => {
      fakeMap.handlers['mousemove:uf-fill']({ features: [feature], lngLat: { lng: 0, lat: 0 } });
    });
    return popupHtml;
  };

  it('nomeia a REGIÃO quando a linha carrega o valor da região', async () => {
    const html = await hover(
      [{ uf: 'AM', name: 'Amazonas', region: 'N', value: 3.8e9,
         displayCode: 'N', displayName: 'Norte' }],
      { properties: { uf: 'AM', name: 'Amazonas' } },
    );
    expect(html).toContain('Norte');
    expect(html).not.toContain('Amazonas');   // the number is not Amazonas's
  });

  it('nomeia a UF quando a linha É da UF (modo estado, sem identidade declarada)', async () => {
    const html = await hover(
      [{ uf: 'AM', name: 'Amazonas', region: 'N', value: 1.2e9 }],
      { properties: { uf: 'AM', name: 'Amazonas' } },
    );
    expect(html).toContain('Amazonas');
    expect(html).toContain('AM');
  });

  it('nenhuma linha com identidade declarada pode exibir o nome do polígono', async () => {
    // The invariant, not the case: if the row says it represents something else, the underlying
    // UF name must NEVER appear — that is what misled the reader.
    const regioes = [['N', 'Norte'], ['NE', 'Nordeste'], ['CO', 'Centro-Oeste'],
                     ['SE', 'Sudeste'], ['S', 'Sul']];
    const ufs = [['AM', 'Amazonas'], ['BA', 'Bahia'], ['MT', 'Mato Grosso'],
                 ['SP', 'São Paulo'], ['RS', 'Rio Grande do Sul']];
    const falhas = [];
    for (const [i, [code, nome]] of regioes.entries()) {
      const [uf, ufNome] = ufs[i];
      const html = await hover(
        [{ uf, name: ufNome, region: code, value: 1e9, displayCode: code, displayName: nome }],
        { properties: { uf, name: ufNome } },
      );
      if (!html.includes(nome) || html.includes(ufNome)) falhas.push(`${code}: ${html}`);
      cleanup();
    }
    expect(falhas).toEqual([]);
  });
});

// Under a sub-UF recorte the popup's number is a FRACTION of the state it names. The
// chip and the ABNT citation say so for the panel; the popup is where ONE state's number
// is read on its own, so it has to say so there too.
describe('BrazilChoropleth — o popup declara o recorte sub-UF', () => {
  const hoverWith = async (props) => {
    fakeMap = new FakeMap();
    render(<BrazilChoropleth data={[{ uf: 'PA', name: 'Pará', value: 6.55e8 }]}
                             valueKey="value" label="R$" {...props} />);
    await waitForMapInit();
    await fakeMap.fireLoad();
    await act(async () => {
      fakeMap.handlers['mousemove:uf-fill'](
        { features: [{ properties: { uf: 'PA', name: 'Pará' } }], lngLat: { lng: 0, lat: 0 } });
    });
    return popupHtml;
  };

  it('acrescenta a linha do recorte quando há um', async () => {
    const html = await hoverWith({ recorte: 'Marajó (PA)' });
    expect(html).toContain('Pará');
    expect(html).toContain('recorte: Marajó (PA)');
  });

  it('não inventa a linha quando não há recorte', async () => {
    const html = await hoverWith({});
    expect(html).toContain('Pará');
    expect(html).not.toContain('recorte');
  });
});

// ── Robustness and efficiency (v1.93.1) ──────────────────────────────────────
describe('BrazilChoropleth — robustez e eficiência', () => {
  const settle = async (ui) => {
    const r = render(ui);
    await waitForMapInit();
    await fakeMap.fireLoad();
    await waitFor(() => expect(Array.isArray(fakeMap.fill)).toBe(true));
    return r;
  };

  it('mostra o aviso quando o navegador não cria o mapa (sem WebGL)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fakeMap = new Error('Failed to initialize WebGL');
    const { container } = render(<BrazilChoropleth data={DATA} valueKey="value" label="R$" />);
    await waitFor(() => expect(container.textContent).toContain('Mapa indisponível neste navegador.'),
      MAP_INIT_WAIT);
    console.error.mockRestore();
  });

  it('um valor ausente aparece como "sem dado" no popup, nunca como 0', async () => {
    // Number(null) || 0 made the popup claim "0 R$" for a UF nobody measured.
    fakeMap = new FakeMap();
    await settle(<BrazilChoropleth data={[{ uf: 'PA', name: 'Pará', value: null }]}
                                   valueKey="value" label="R$" />);
    await act(async () => {
      fakeMap.handlers['mousemove:uf-fill'](
        { features: [{ properties: { uf: 'PA', name: 'Pará' } }], lngLat: { lng: 0, lat: 0 } });
    });
    expect(popupHtml).toContain('sem dado');
    expect(popupHtml).not.toMatch(/>0 R\$/);
  });

  it('não repinta quando a view reconstrói o MESMO dado num array novo', async () => {
    // Geografia passes `scaledMunis.filter(…)` and the like: a new array on every render.
    fakeMap = new FakeMap();
    const { rerender } = await settle(<BrazilChoropleth data={DATA} valueKey="value" label="R$" />);
    const before = fakeMap.paintCalls;
    rerender(<BrazilChoropleth data={DATA.map((d) => ({ ...d }))} valueKey="value" label="R$" />);
    expect(fakeMap.paintCalls).toBe(before);
    // …and repaints when the CONTENT changes.
    rerender(<BrazilChoropleth data={[{ uf: 'SP', name: 'São Paulo', value: 5 }]}
                               valueKey="value" label="R$" />);
    expect(fakeMap.paintCalls).toBeGreaterThan(before);
    expect(fakeMap.fill).toContain('SP');
  });

  it('não reinicia o enquadramento quando o foco chega num array novo com as mesmas UFs', async () => {
    fakeMap = new FakeMap();
    const { rerender } = await settle(
      <BrazilChoropleth data={DATA} valueKey="value" label="R$" focusUfs={['PA', 'AM']} />);
    const before = fakeMap.fitCalls;
    rerender(<BrazilChoropleth data={DATA} valueKey="value" label="R$" focusUfs={['PA', 'AM']} />);
    expect(fakeMap.fitCalls).toBe(before);
    rerender(<BrazilChoropleth data={DATA} valueKey="value" label="R$" focusUfs={['SP']} />);
    expect(fakeMap.fitCalls).toBe(before + 1);
  });

  it('com o estilo ainda assentando, uma rajada de renders deixa UMA espera, e ela pinta o dado atual', async () => {
    fakeMap = new FakeMap({ styleReady: false, autoIdle: false });
    const { rerender } = render(<BrazilChoropleth data={DATA} valueKey="value" label="R$" />);
    await waitForMapInit();
    await fakeMap.fireLoad();
    rerender(<BrazilChoropleth data={[{ uf: 'AM', value: 1 }]} valueKey="value" label="R$" />);
    rerender(<BrazilChoropleth data={[{ uf: 'SP', value: 2 }]} valueKey="value" label="R$" />);
    expect(fakeMap.idleHandlers).toBe(1);
    await fakeMap.fireIdle();
    expect(fakeMap.fill).toContain('SP'); // the LATEST data, not the first render's
    expect(fakeMap.fill).not.toContain('PA');
  });

  it('carrega o maplibre uma vez para vários mapas na mesma sessão', async () => {
    fakeMap = new FakeMap();
    render(<>
      <BrazilChoropleth data={DATA} valueKey="value" label="R$" />
      <BrazilChoropleth data={DATA} valueKey="value" label="R$" />
    </>);
    await waitFor(() => expect(calls.filter((c) => c === 'Map')).toHaveLength(2), MAP_INIT_WAIT);
    expect(calls.filter((c) => c === 'setWorkerUrl')).toHaveLength(1);
    expect(calls[0]).toBe('setWorkerUrl'); // still wired BEFORE the first map
  });

  it('deixa o maplibre acompanhar o tamanho do contêiner (trackResize no padrão)', async () => {
    // maplibre 6 observes its own container. v1.93.1 added a second observer on the wrong
    // premise that it only listened to the window, and every card resize ran twice; v1.93.5
    // removed it after a browser check. What the maps now rely on is maplibre's default,
    // so turning it off here would bring back the stretched canvas silently.
    fakeMap = new FakeMap();
    render(<BrazilChoropleth data={DATA} valueKey="value" label="R$" />);
    await waitForMapInit();
    expect(mapOptions).toBeTruthy();
    expect(mapOptions.trackResize).not.toBe(false);
  });
});

// ── The selected UF's outline ────────────────────────────────────────────────
//
// Its colour was the string 'var(--embrapa-green-darker, #003c1d)'. maplibre does not read
// CSS custom properties, so it refused the layer: the selected UF was framed but never
// outlined, and every visit to Geografia logged "color expected" (CHANGELOG v1.108.16, Notas).
// The fake refuses such a value the same way, so each test below fails on that code.
describe('BrazilChoropleth — the selected UF outline', () => {
  const settle = async (props = {}) => {
    fakeMap = new FakeMap();
    render(<BrazilChoropleth data={DATA} valueKey="value" label="R$" {...props} />);
    await waitForMapInit();
    await fakeMap.fireLoad();
    await waitFor(() => expect(Array.isArray(fakeMap.fill)).toBe(true));
  };
  const maplibreWarnings = (spy) =>
    spy.mock.calls.filter(([msg]) => String(msg).includes('maplibre error'));

  it('exists, in a colour maplibre accepts, and outlines the selected UF', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await settle({ selectedUf: 'PA' });
      expect(fakeMap.getLayer('uf-selected')).toBeDefined();
      // jsdom loads no stylesheet, so the token is undefined and its fallback is used.
      expect(fakeMap.getPaintProperty('uf-selected', 'line-color')).toBe('#003c1d');
      expect(fakeMap.filters['uf-selected']).toEqual(['==', ['get', 'uf'], 'PA']);
      expect(fakeMap.errors).toEqual([]);
      expect(maplibreWarnings(warn)).toEqual([]);
    } finally {
      warn.mockRestore();
    }
  });

  it('takes its colour from the design-system token when the page defines it', async () => {
    // The token, not a copy of its value: a palette change in colors_and_type.css reaches the
    // map. Set inline on :root, which getComputedStyle reads the same way as a stylesheet.
    document.documentElement.style.setProperty('--embrapa-green-darker', '#123456');
    try {
      await settle({ selectedUf: 'PA' });
      expect(fakeMap.getPaintProperty('uf-selected', 'line-color')).toBe('#123456');
    } finally {
      document.documentElement.style.removeProperty('--embrapa-green-darker');
    }
  });

  it('logs no maplibre error on a visit with no UF selected', async () => {
    // The landing of Geografia (the região map). The layer is created on every load,
    // selection or not, so the refused colour logged the error on every visit.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await settle({ seamless: true });
      expect(fakeMap.getLayer('uf-selected')).toBeDefined();
      expect(fakeMap.filters['uf-selected']).toEqual(['==', ['get', 'uf'], '__none__']);
      expect(fakeMap.errors).toEqual([]);
      expect(maplibreWarnings(warn)).toEqual([]);
    } finally {
      warn.mockRestore();
    }
  });
});

// The fake has to refuse what maplibre refuses, or the tests above prove nothing.
describe('the maplibre fake refuses a CSS variable, as maplibre does', () => {
  it('addLayer creates nothing and fires the error maplibre fires', () => {
    const m = new FakeMap();
    const seen = [];
    m.on('error', (e) => seen.push(e.error.message));
    m.addLayer({ id: 'x', type: 'line', paint: { 'line-color': 'var(--a, #000)' } });
    expect(m.getLayer('x')).toBeUndefined();
    expect(seen).toEqual(['layers.x.paint.line-color: color expected, "var(--a, #000)" found']);
  });

  it('setPaintProperty keeps the old value, inside an expression too', () => {
    const m = new FakeMap();
    m.addLayer({ id: 'x', type: 'line', paint: { 'line-color': '#ffffff' } });
    m.setPaintProperty('x', 'line-color', ['match', ['get', 'uf'], 'PA', 'var(--a)', '#ffffff']);
    expect(m.getPaintProperty('x', 'line-color')).toBe('#ffffff');
    expect(m.errors).toHaveLength(1);
  });
});
