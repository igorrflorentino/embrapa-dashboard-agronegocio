// _base.test.jsx — the Plot wrapper's error boundary. A malformed trace must
// degrade to an inline fallback for THAT chart, not throw out of the effect and
// blank the whole perspective (ViewErrorBoundary). plotlyBundle is mocked so we
// drive Plotly.react to succeed or throw on demand; ResizeObserver is stubbed
// (jsdom has none).

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

// vi.hoisted so the mock factory can reach this mutable impl (vi.mock is hoisted
// above imports). Each test swaps reactState.impl to choose success/throw.
const { reactState } = vi.hoisted(() => ({ reactState: { impl: () => {} } }));
// Plots.resize is recorded and its return value is swappable, so the ResizeObserver
// guard (and the rejection handling) can be driven deliberately.
const { resizeState } = vi.hoisted(() => ({
  resizeState: { calls: [], ret: () => undefined },
}));

// Stand-in for Plotly's graph-div event API: real Plotly augments the element
// with .on/.removeListener/.emit. The default impl wires a tiny listener
// registry onto the element so click-rebinding can be exercised; tests that
// only care about the error boundary swap reactState.impl to a no-op/throw.
vi.mock('./plotlyBundle', () => ({
  default: {
    react: (...args) => reactState.impl(...args),
    purge: () => {},
    Plots: {
      resize: (el) => { resizeState.calls.push(el); return resizeState.ret(); },
    },
  },
}));

// Equip an element with the minimal Plotly event surface used by Plot.
function wirePlotlyEvents(el) {
  if (el.__listeners) return; // idempotent across re-renders
  el.__listeners = {};
  el.on = (evt, fn) => { (el.__listeners[evt] ||= []).push(fn); };
  el.removeListener = (evt, fn) => {
    el.__listeners[evt] = (el.__listeners[evt] || []).filter((f) => f !== fn);
  };
  el.__emit = (evt, payload) => (el.__listeners[evt] || []).forEach((f) => f(payload));
}

import {
  Plot, SHORT_YEAR_SPAN, baseLayout, ptBrHoverNumber, ptBrLinearAxis, ptBrMagnitude, ptBrValueTicks, seriesMax,
  yearAxis,
} from './_base.jsx';

beforeAll(() => {
  // Capture the callback so a resize can be SIMULATED — jsdom has no layout, so the
  // real observer would never fire and the guard under test would never run.
  globalThis.__roCallbacks = [];
  globalThis.ResizeObserver = class {
    constructor(cb) { globalThis.__roCallbacks.push(cb); }
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(() => cleanup());

const FALLBACK = /Não foi possível renderizar este gráfico/;

describe('Plot error boundary', () => {
  it('renders the chart host and no fallback when Plotly succeeds', () => {
    const ok = vi.fn();
    reactState.impl = ok;

    render(<Plot traces={[{ x: [1, 2], y: [3, 4] }]} />);

    expect(ok).toHaveBeenCalled();
    expect(screen.queryByText(FALLBACK)).toBeNull();
  });

  it('shows an inline fallback when Plotly.react throws (the view survives)', async () => {
    reactState.impl = () => {
      throw new Error('malformed trace');
    };

    render(<Plot traces={[{ bogus: true }]} />);

    // The throw is caught in the effect → fallback rendered, no error propagates.
    expect(await screen.findByText(FALLBACK)).toBeTruthy();
  });
});

describe('Plot click handler rebinding', () => {
  // Regression: the plotly_click listener is bound once on mount. It must call
  // the CURRENT onClick (which closes over the current data) — not the stale
  // first-render one — when the parent re-renders with a new handler/data.
  it('invokes the latest onClick after the prop changes, not the first one', () => {
    reactState.impl = (el) => wirePlotlyEvents(el);

    const first = vi.fn();
    const second = vi.fn();
    const { container, rerender } = render(
      <Plot traces={[{ x: [1], y: [1] }]} onClick={first} />,
    );
    // The chart host is the inner div the ref attaches to — it's the element
    // Plotly.react was called with, so it carries the wired .on/.emit surface.
    const host = [...container.querySelectorAll('div')].find((d) => typeof d.__emit === 'function');
    expect(host, 'chart host should have the Plotly event surface wired').toBeTruthy();

    host.__emit('plotly_click', { points: [{ x: 1 }] });
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();

    // Re-render with a different handler (as a parent would when data changes).
    rerender(<Plot traces={[{ x: [2], y: [2] }]} onClick={second} />);
    host.__emit('plotly_click', { points: [{ x: 2 }] });

    // The latest handler fires; the stale one is NOT called again.
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledTimes(1);
  });
});

describe('ptBrMagnitude / ptBrValueTicks (FINDING #9)', () => {
  // The value axis must read pt-BR magnitude words ("15 bi") to match the
  // dashboard's "R$ bi/mi/mil" labels, never the SI letters ("15G") d3-format's
  // `~s` emits — that mismatch made the SAME R$ series read "15G" on one card and
  // "150"(bi) on another.
  it('labels magnitudes in pt-BR words, not SI letters', () => {
    expect(ptBrMagnitude(15e9)).toBe('15 bi');
    expect(ptBrMagnitude(3.4e6)).toBe('3,4 mi');
    expect(ptBrMagnitude(5000)).toBe('5 mil');
    expect(ptBrMagnitude(150)).toBe('150');
    // No SI letters leak through.
    expect(ptBrMagnitude(15e9)).not.toMatch(/[GMk]/);
  });

  it('builds nice ascending ticks with pt-BR labels over [0, max]', () => {
    const t = ptBrValueTicks(15e9);
    expect(t.tickvals[0]).toBe(0);
    // Strictly ascending.
    for (let i = 1; i < t.tickvals.length; i++) {
      expect(t.tickvals[i]).toBeGreaterThan(t.tickvals[i - 1]);
    }
    // Top tick covers the data max, labelled in "bi".
    expect(t.tickvals[t.tickvals.length - 1]).toBeGreaterThanOrEqual(15e9);
    expect(t.ticktext.some((s) => s.includes('bi'))).toBe(true);
    expect(t.ticktext.join(' ')).not.toMatch(/[GMk]/);
  });

  it('returns null for a non-positive / unusable max (let Plotly auto-tick)', () => {
    expect(ptBrValueTicks(0)).toBe(null);
    expect(ptBrValueTicks(-5)).toBe(null);
    expect(ptBrValueTicks(NaN)).toBe(null);
  });
});

describe('ptBrHoverNumber — the figure a hover label writes', () => {
  // `%{y:,.2f}` in a hovertemplate wrote "0,00" for a value that is not zero. Measured on
  // 2026-12-04, Perfil do produto, PAM soja, nominal R$: 1974 is R$ 0,0028 of value and
  // R$ 3,6·10⁻¹⁰ per t, after the currency reforms.
  it('never writes a value that is not zero as zero: it keeps the first significant digit', () => {
    expect(ptBrHoverNumber(0.0028235770909090913)).toBe('0,003');
    expect(ptBrHoverNumber(0.004187727636363636)).toBe('0,004');
    // d3 rounded this one up to "0,01", 67% above the value.
    expect(ptBrHoverNumber(0.005997801454545453)).toBe('0,006');
    expect(ptBrHoverNumber(3.584799608900079e-10)).toBe('0,0000000004');
    expect(ptBrHoverNumber(1e-12)).toBe('0,000000000001');
    expect(ptBrHoverNumber(0.0099999)).toBe('0,010');
    // A negative keeps its sign once it is not written as zero.
    expect(ptBrHoverNumber(-0.0028)).toBe('-0,003');
  });

  it('writes, from 0,01 up, the very text d3 wrote for `,.2f` (Plotly\'s hover)', () => {
    // The right-hand side is d3-format 1.4.5's output with Plotly's pt-BR locale, taken on
    // 2026-12-04. The rounding cases are the point: d3 rounds the BINARY value with toFixed
    // (2,675 is 2,67499…), and toLocaleString, which rounds the decimal, would write the
    // number in brackets. A probe over 58.040 values, either sign, from 0,01 to 10¹⁶, found no
    // difference.
    const d3 = [
      [0.01, '0,01'],
      [0.015, '0,01'], // [0,02]
      [0.025, '0,03'],
      [0.995, '0,99'], // [1,00]
      [1.005, '1,00'], // [1,01]
      [2.675, '2,67'], // [2,68]
      [9.995, '9,99'], // [10,00]
      [99.995, '100,00'],
      [999.995, '1.000,00'],
      [1234.5, '1.234,50'],
      [3.69, '3,69'],
      [1907.2783103982456, '1.907,28'],
      [64071.2, '64.071,20'],
      [315194933000, '315.194.933.000,00'],
      [673692536354.065, '673.692.536.354,06'], // [...354,07]
      [-2.675, '-2,67'], // [-2,68]
      [-1234.567, '-1.234,57'],
    ];
    for (const [v, text] of d3) expect(ptBrHoverNumber(v), String(v)).toBe(text);
  });

  it('writes zero as zero, without a sign, and an absence as "—"', () => {
    expect(ptBrHoverNumber(0)).toBe('0,00');
    expect(ptBrHoverNumber(-0)).toBe('0,00');
    for (const v of [null, undefined, NaN, Infinity, '', 'x']) expect(ptBrHoverNumber(v)).toBe('—');
    expect(ptBrHoverNumber('12.5')).toBe('12,50');
  });

  it('takes `minDigits` as the floor: 0 for a count or an area, as `,.0f` wrote it', () => {
    // d3's `,.0f` on the same values: "1.235", "1.000.000", "4".
    expect(ptBrHoverNumber(1234.5, 0)).toBe('1.235');
    expect(ptBrHoverNumber(1000000.4, 0)).toBe('1.000.000');
    expect(ptBrHoverNumber(3.5, 0)).toBe('4');
    expect(ptBrHoverNumber(0, 0)).toBe('0');
    // Below one it still keeps the first significant digit: `,.0f` wrote "0" for 0,4 ha.
    expect(ptBrHoverNumber(0.4, 0)).toBe('0,4');
    expect(ptBrHoverNumber(0.004, 0)).toBe('0,004');
  });
});

describe('ptBrLinearAxis / seriesMax (FINDING #9 — shared across charts)', () => {
  // The single value-axis contract every chart spreads. For an absolute-magnitude
  // series it emits FIXED pt-BR array ticks (no SI letter can leak); for an
  // unusable max it falls back to Plotly's `~s` so loading/empty axes still tick.
  it('emits pt-BR array ticks (never `~s`) for an absolute-magnitude max', () => {
    const ax = ptBrLinearAxis(15e9);
    expect(ax.tickmode).toBe('array');
    expect(ax.tickformat).toBeUndefined(); // no SI fallback when array ticks apply
    expect(ax.ticktext.some((s) => s.includes('bi'))).toBe(true);
    expect(ax.ticktext.join(' ')).not.toMatch(/[GMk]/);
  });

  it('falls back to the SI `~s` tickformat for a negative / unusable max', () => {
    for (const bad of [-5, NaN, undefined]) {
      const ax = ptBrLinearAxis(bad);
      expect(ax).toEqual({ tickformat: '~s' });
    }
  });

  it('seriesMax reads the max absolute value from numbers or rows', () => {
    expect(seriesMax([1, 9, 4])).toBe(9);
    expect(seriesMax([{ v: 2 }, { v: 7 }, { v: 3 }], (d) => d.v)).toBe(7);
    // No present value → NaN (→ ptBrLinearAxis falls back to `~s`, never a "0" axis).
    expect(seriesMax([{ v: NaN }, { v: -5 }], (d) => d.v)).toBeNaN();
    expect(seriesMax([])).toBeNaN();
    expect(seriesMax(null)).toBeNaN();
  });
});

// v1.108.24. A series that is zero wherever it was measured got the `~s` fallback, and
// Plotly ranged it 0 to 1 in fifths: "200m … 800m cabeças" under codornas × AP, "R$ 500m"
// under açaí × RS (measured 2026-11-28). "200m" is 0,2 written with the SI milli prefix.
describe('ptBrLinearAxis / seriesMax — a series that is zero everywhere it was measured', () => {
  it('gives a max of 0 its own axis: one tick, "0", with the range starting at zero', () => {
    expect(ptBrLinearAxis(0)).toEqual({
      tickmode: 'array', tickvals: [0], ticktext: ['0'], rangemode: 'tozero',
    });
  });

  it('seriesMax answers 0 only for a MEASURED zero', () => {
    expect(seriesMax([0, 0, 0])).toBe(0);
    expect(seriesMax([{ v: null }, { v: 0 }, { v: undefined }], (d) => d.v)).toBe(0);
  });

  it('seriesMax answers NaN for a series with no figure: absence is not zero', () => {
    // Number(null) is 0. Without the null check, an all-absent series is a "measured" zero
    // and its chart would get an axis reading "0".
    expect(seriesMax([null, null])).toBeNaN();
    expect(seriesMax([{ v: null }, { v: undefined }, { v: NaN }], (d) => d.v)).toBeNaN();
  });

  it('seriesMax answers NaN when zeros sit beside negatives, so Plotly ticks the negative side', () => {
    expect(seriesMax([0, -5, -3])).toBeNaN();
    expect(ptBrLinearAxis(seriesMax([0, -5, -3]))).toEqual({ tickformat: '~s' });
  });

  it('a single positive value still decides the axis, zeros and negatives around it', () => {
    expect(seriesMax([0, -5, 3, null])).toBe(3);
    expect(ptBrLinearAxis(seriesMax([0, 0, 3])).ticktext).toEqual(['0', '1', '2', '3']);
  });
});

describe('yearAxis (width-adaptive year x-axis — audit AXIS-1)', () => {
  // The shared annual x-axis contract. It must NOT pin a tick on every year: it
  // leaves dtick/nticks UNSET so Plotly's tickmode 'auto' scales the tick count to
  // the rendered width (the old `dtick:'auto'` coerced to dtick:1 → all ~39 years
  // crushed in a narrow card). Integer year labels via tickformat 'd'.
  it('emits integer year ticks with NO dtick/nticks (lets Plotly thin by width)', () => {
    const ax = yearAxis();
    expect(ax.tickformat).toBe('d');
    expect(ax.dtick).toBeUndefined();
    expect(ax.nticks).toBeUndefined();
    expect(ax.tickmode).toBeUndefined(); // unset → Plotly defaults to 'auto'
  });

  it('spreads caller overrides last (subplot panels add showticklabels / matches)', () => {
    const ax = yearAxis({ showticklabels: false, matches: 'x' });
    expect(ax.tickformat).toBe('d');
    expect(ax.showticklabels).toBe(false);
    expect(ax.matches).toBe('x');
    expect(ax.dtick).toBeUndefined();
  });

  // v1.108.25: given the years a chart draws, the two spans where the auto ticks lie get
  // ticks of their own. One year autoranged to ±1 with a tick every half year, which
  // `tickformat 'd'` rounded into "2023 2024 2024 2025 2025"; an empty axis read "0, 2, 4, 6".
  describe('with the years the chart draws (v1.108.25)', () => {
    it('one year is its own only tick', () => {
      expect(yearAxis({}, [2024, 2024])).toEqual({
        tickformat: 'd', tickmode: 'array', tickvals: [2024], ticktext: ['2024'],
      });
    });

    it(`a span of up to ${SHORT_YEAR_SPAN} years ticks once per year, from its first`, () => {
      expect(yearAxis({}, [2021, 2020, 2022])).toEqual({ tickformat: 'd', tickmode: 'linear', tick0: 2020, dtick: 1 });
      expect(yearAxis({}, [2015, 2015 + SHORT_YEAR_SPAN])).toMatchObject({ tickmode: 'linear', dtick: 1 });
    });

    it('a longer span keeps the auto ticks, which thin by width', () => {
      expect(yearAxis({}, [2014, 2015 + SHORT_YEAR_SPAN])).toEqual({ tickformat: 'd' });
    });

    it('no year at all: no tick labels, and a missing year is no year 0', () => {
      expect(yearAxis({}, [])).toEqual({ tickformat: 'd', showticklabels: false });
      expect(yearAxis({}, [null, undefined, '', NaN])).toEqual({ tickformat: 'd', showticklabels: false });
      expect(yearAxis({}, [null, 2020])).toMatchObject({ tickvals: [2020] });
    });

    it('the caller still has the last word', () => {
      expect(yearAxis({ showticklabels: false }, [2020, 2021])).toMatchObject({ showticklabels: false, dtick: 1 });
    });

    // v1.108.58: every chart with a year axis calls yearAxis (LineChart, MultiLineChart,
    // StackedArea, StackedPanels, DualAxisLineChart, YoYBars, Heatmap), and only the Valor
    // agregado's two charts ever pass a labelalias. A labelalias changes the output in exactly two
    // places: the key itself, which Plotly applies to the ticks it formats and to the hover, and
    // the ticktext of a one-year axis, which Plotly takes as given, before the alias, on the axis
    // and in the hover alike (plots/cartesian/axes.js, tickText). Without one, the axis is the one
    // it was: no key, and a one-year tick still reads String(year).
    describe('a labelalias (v1.108.58)', () => {
      const ALIAS = { 2026: '2026 (parcial)' };
      it.each([
        ['no years given', {}, null],
        ['caller overrides, no years', { showticklabels: false, matches: 'x' }, null],
        ['one year, named by the alias', {}, [2026, 2026]],
        ['one year as a string, named by the alias', {}, ['2026']],
        ['one year the alias does not name', {}, [2025]],
        ['a stacked-panel row of one year', { showticklabels: false, matches: 'x' }, [2026]],
        ['a short span', {}, [2022, 2026]],
        ['a long span', {}, [1997, 2026]],
        ["the isolated points' clip", { autorangeoptions: { clipmin: 1997, clipmax: 2026 } }, [1997, 2026]],
        ['no year at all', {}, [null, '']],
        ['month labels (a category axis)', {}, ['Jan', 'Fev']],
      ])('%s: nothing changes without it; with it, only the key and a one-year tick', (_caso, over, years) => {
        const sem = yearAxis(over, years);
        expect('labelalias' in sem).toBe(false);
        if (sem.tickmode === 'array') expect(sem.ticktext).toEqual(sem.tickvals.map(String));
        const esperado = { ...sem, labelalias: ALIAS };
        if (sem.tickmode === 'array') esperado.ticktext = sem.tickvals.map((y) => ALIAS[y] ?? String(y));
        expect(yearAxis({ ...over, labelalias: ALIAS }, years)).toEqual(esperado);
      });
    });

    // The Perfil sazonal médio draws 'Jan' … 'Dez' on a category axis. Read as years, the
    // labels were no year, and the rule for an empty axis hid all twelve (measured on
    // 2026-12-04, Sazonalidade of MDIC COMEX: range [0, 11], no tick label).
    it('labels are not years: the axis keeps the labels Plotly gives them', () => {
      const meses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
      expect(yearAxis({}, meses)).toEqual({ tickformat: 'd' });
      expect(yearAxis({}, [null, ...meses])).toEqual({ tickformat: 'd' });
      expect(yearAxis({ autorangeoptions: { clipmin: 0 } }, meses))
        .toEqual({ tickformat: 'd', autorangeoptions: { clipmin: 0 } });
    });

    it('a year written as a string is still a year, and an empty string is no label', () => {
      expect(yearAxis({}, ['2020', '2021'])).toEqual({ tickformat: 'd', tickmode: 'linear', tick0: 2020, dtick: 1 });
      expect(yearAxis({}, ['', 2020])).toMatchObject({ tickvals: [2020] });
    });
  });
});

describe('baseLayout hover tooltip (audit HOVER-1 — solid, never transparent)', () => {
  // Every chart's tooltip must have an OPAQUE background so the chart never bleeds
  // through the text. jsdom has no CSS vars, so cssVar falls back to the literal
  // '#ffffff' — the assertion proves the contract regardless of theme resolution.
  it('pins an opaque hoverlabel bgcolor + border + font', () => {
    const lay = baseLayout();
    expect(lay.hoverlabel).toBeDefined();
    expect(lay.hoverlabel.bgcolor).toBe('#ffffff'); // cssVar fallback in jsdom
    expect(lay.hoverlabel.bgcolor).not.toMatch(/rgba?\([^)]*,\s*0\s*\)/); // not transparent
    expect(lay.hoverlabel.bordercolor).toBeTruthy();
    expect(lay.hoverlabel.font).toBeDefined();
  });

  it('lets a caller override the whole layout hoverlabel via `over`', () => {
    const lay = baseLayout({ hoverlabel: { bgcolor: '#222' } });
    expect(lay.hoverlabel.bgcolor).toBe('#222');
  });
});

// ── The ResizeObserver must not fire a resize Plotly will refuse ─────────────
//
// Plotly.Plots.resize REJECTS A PROMISE when the div is hidden — from
// plotly.js/src/plots/plots.js:
//
//     plots.resize = function(gd) {
//         var p = new Promise(function(resolve, reject) {
//             if(!gd || Lib.isHidden(gd)) {
//                 reject(new Error('Resize must be passed a displayed plot div element.'));
//
// A synchronous try/catch around the call cannot see that rejection, so it escapes as
// an "Uncaught (in promise)". A ResizeObserver fires exactly when an element collapses
// — a perspective torn down, a card hidden — so the reject path is reachable in normal
// use, and the console it pollutes is the cheapest regression detector the project has.

describe('Plot — the resize guard', () => {
  const fireResize = () => globalThis.__roCallbacks.forEach((cb) => cb());

  beforeEach(() => {
    globalThis.__roCallbacks = [];
    resizeState.calls = [];
    resizeState.ret = () => undefined;
    reactState.impl = (el) => wirePlotlyEvents(el);
  });

  it('resizes a displayed plot', () => {
    render(<Plot traces={[]} layout={{}} />);
    fireResize();
    expect(resizeState.calls).toHaveLength(1);
  });

  it('skips a HIDDEN plot — mirroring Plotly\'s own Lib.isHidden', () => {
    // Lib.isHidden is `getComputedStyle(gd).display` empty or 'none'; skipping exactly
    // that means never issuing the call Plotly is going to refuse.
    // Set it on the OBSERVED div itself: jsdom's getComputedStyle does not cascade an
    // ancestor's display, and the guard reads the same element Plotly would.
    // firstChild.firstChild is the REF'D div. `querySelector('div > div')` matches the
    // outer wrapper first (container is itself a div), so it hid the wrong element.
    const { container } = render(<Plot traces={[]} layout={{}} />);
    container.firstChild.firstChild.style.display = 'none';
    fireResize();
    expect(resizeState.calls).toHaveLength(0);
  });

  it('skips a DISCONNECTED plot', () => {
    const { container, unmount } = render(<Plot traces={[]} layout={{}} />);
    const el = container.firstChild.firstChild;
    unmount();
    expect(el.isConnected).toBe(false);
    fireResize();
    expect(resizeState.calls).toHaveLength(0);
  });

  it('attaches a rejection handler, so a refused resize cannot escape', () => {
    // THE point of the fix: the pre-existing try/catch is synchronous and can never
    // catch a rejected promise. Without a .catch the refusal surfaces as an unhandled
    // rejection in every browser console.
    const caught = vi.fn();
    resizeState.ret = () => ({ catch: caught });
    render(<Plot traces={[]} layout={{}} />);
    fireResize();
    expect(caught).toHaveBeenCalled();
  });

  it('survives a resize implementation that throws synchronously', () => {
    resizeState.ret = () => { throw new Error('detached mid-resize'); };
    render(<Plot traces={[]} layout={{}} />);
    expect(() => fireResize()).not.toThrow();
  });
});
