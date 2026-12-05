// isolatedPoints.test.js — which points a line chart cannot draw, and the traces that draw
// them. Plotly joins consecutive present entries of the ARRAY and draws a run of one point as
// nothing; these tests pin that reading (a null breaks the run, zero does not, a missing
// array entry is not a gap to Plotly) and what the charts add to it: a null for every year
// the array skips, a fill per run where one fill would cross a gap, and the marker trace.

import { describe, expect, it } from 'vitest';

import {
  ISOLATED_MARKER_SIZE,
  drawnRuns,
  isPresent,
  isolatedIndices,
  withIsolatedPoints,
  withMissingYears,
  yearOf,
} from './isolatedPoints.js';

const line = (x, y, extra = {}) => ({
  x,
  y,
  type: 'scatter',
  mode: 'lines',
  line: { color: '#123456', width: 2 },
  name: 'Série',
  ...extra,
});

describe('isPresent — what Plotly plots', () => {
  it('reads a finite number as present, zero included', () => {
    expect(isPresent(177.4)).toBe(true);
    expect(isPresent(0)).toBe(true);
    expect(isPresent(-3)).toBe(true);
  });

  it('reads null, undefined, NaN, infinities and blanks as a gap', () => {
    for (const v of [null, undefined, NaN, Infinity, -Infinity, '', '   ', 'abc', {}, true]) {
      expect(isPresent(v), String(v)).toBe(false);
    }
  });

  it('reads a numeric string as present, as Plotly does', () => {
    expect(isPresent('12')).toBe(true);
    expect(isPresent('0')).toBe(true);
  });
});

describe('yearOf — the calendar year an x value names', () => {
  it('reads a whole year, as a number or as the string Plotly reads as one', () => {
    expect(yearOf(2001)).toBe(2001);
    expect(yearOf('2001')).toBe(2001);
    expect(yearOf(1000)).toBe(1000);
    expect(yearOf(9999)).toBe(9999);
  });

  it('reads no year in a month label, a date, a fraction, a small number or a gap', () => {
    for (const v of ['Jan', 'Dez', '2001-01', 2001.5, 12, 0, 999, 10000, null, undefined, '', NaN]) {
      expect(yearOf(v), String(v)).toBeNull();
    }
  });
});

describe('withMissingYears — a year the array skips becomes a null', () => {
  it('puts a null at the skipped year (440392, every reporter: no 2022 in the vector)', () => {
    const a = line([2020, 2021, 2023, 2024], [5, null, null, 54]);
    expect(withMissingYears(a)).toEqual({ ...a, x: [2020, 2021, 2022, 2023, 2024], y: [5, null, null, null, 54] });
  });

  it('fills every year of a longer gap, and every gap', () => {
    const out = withMissingYears(line([2000, 2003, 2004, 2006], [1, 2, 3, 4]));
    expect(out.x).toEqual([2000, 2001, 2002, 2003, 2004, 2005, 2006]);
    expect(out.y).toEqual([1, null, null, 2, 3, null, 4]);
  });

  it('keeps the type of the years: a string year gets string years beside it', () => {
    expect(withMissingYears(line(['2000', '2002'], [1, 2])).x).toEqual(['2000', '2001', '2002']);
  });

  it('never extends the ends: the first and the last year stay the first and the last', () => {
    const out = withMissingYears(line([2001, 2003], [7, 8]));
    expect(out.x[0]).toBe(2001);
    expect(out.x[out.x.length - 1]).toBe(2003);
  });

  it('keeps every other property and leaves the caller’s line untouched', () => {
    const a = line([2000, 2002], [1, 2], { hovertemplate: 'h', fill: 'tozeroy', yaxis: 'y2' });
    const out = withMissingYears(a);
    expect(out).not.toBe(a);
    expect(out).toMatchObject({ hovertemplate: 'h', fill: 'tozeroy', yaxis: 'y2', name: 'Série' });
    expect(a.x).toEqual([2000, 2002]);
    expect(a.y).toEqual([1, 2]);
  });

  it('returns the very same line when no year is missing', () => {
    const a = line([2000, 2001, 2002], [1, null, 3]);
    expect(withMissingYears(a)).toBe(a);
  });

  it('leaves alone what is not a run of years in ascending order', () => {
    const cases = [
      line(['Jan', 'Fev', 'Abr'], [1, 2, 3]), // month labels (Sazonalidade)
      line([2003, 2001], [1, 2]), // descending
      line([2001, 2001, 2003], [1, 2, 3]), // a repeated year
      line([2001, null, 2004], [1, 2, 3]), // a null x
      line([1, 2, 5], [1, 2, 3]), // positions, not years
      line([2001], [1]), // a single point
      line([], []),
    ];
    for (const c of cases) expect(withMissingYears(c), JSON.stringify(c.x)).toBe(c);
  });

  it('reads only as far as the shorter of x and y, as Plotly does', () => {
    // 2010 lies past the end of y: it is neither padded towards nor kept.
    const out = withMissingYears(line([2000, 2002, 2010], [1, 2]));
    expect(out.x).toEqual([2000, 2001, 2002]);
    expect(out.y).toEqual([1, null, 2]);
  });

  it('pads the hover text and the other per-point arrays with the years, so each label stays at its year', () => {
    // Plotly reads hovertext[i] for the point at x[i]: padding x and y alone would have
    // handed 2023 the label written for 2021.
    const a = line([2021, 2023], [1, 0.0028], {
      hovertext: ['1,00', '0,003'],
      customdata: [[1, 'a'], [2, 'b']],
      text: ['um', 'dois'],
    });
    const out = withMissingYears(a);
    expect(out.x).toEqual([2021, 2022, 2023]);
    expect(out.hovertext).toEqual(['1,00', null, '0,003']);
    expect(out.customdata).toEqual([[1, 'a'], null, [2, 'b']]);
    expect(out.text).toEqual(['um', null, 'dois']);
    expect(a.hovertext).toEqual(['1,00', '0,003']);
  });

  it('pads only the per-point arrays the line carries, as far as x and y go', () => {
    // A single text for every point is not per point: it stays as it is. An array longer
    // than x and y is read only as far as they go, as Plotly does.
    const out = withMissingYears(line([2000, 2002], [1, 2], { text: 'Soja', hovertext: ['a', 'b', 'c'] }));
    expect(out.text).toBe('Soja');
    expect(out.hovertext).toEqual(['a', null, 'b']);
    expect(out).not.toHaveProperty('customdata');
  });
});

describe('drawnRuns — the stretches Plotly draws as one path', () => {
  it('finds no run in an empty series', () => {
    expect(drawnRuns([], [])).toEqual([]);
    expect(drawnRuns()).toEqual([]);
  });

  it('gives each stretch of present points as [first, last], a lone point as [i, i]', () => {
    const xs = [2000, 2001, 2002, 2003, 2004, 2005, 2006, 2007];
    expect(drawnRuns(xs, [4, null, 3, 3, null, 5, 6, null])).toEqual([[0, 0], [2, 3], [5, 6]]);
  });

  it('treats zero as a value and breaks a run at a null x', () => {
    expect(drawnRuns([1, 2, 3], [0, 0, 0])).toEqual([[0, 2]]);
    expect(drawnRuns([2000, null, 2002], [5, 6, 7])).toEqual([[0, 0], [2, 2]]);
  });
});

describe('isolatedIndices — present, with no present neighbour in the array', () => {
  it('finds nothing in an empty series', () => {
    expect(isolatedIndices([], [])).toEqual([]);
    expect(isolatedIndices()).toEqual([]);
  });

  it('marks the only point of a one-point series', () => {
    expect(isolatedIndices([2001], [177.4])).toEqual([0]);
  });

  it('marks the point whose only neighbour is absent (440333: the price exists only in 2001)', () => {
    expect(isolatedIndices([2000, 2001], [null, 177.4])).toEqual([1]);
    expect(isolatedIndices([2000, 2001], [177.4, null])).toEqual([0]);
  });

  it('marks a point between two gaps and at either end, never one the line joins', () => {
    //                     0     1     2     3     4     5     6     7
    const ys = [4, null, 3, null, 5, 6, null, 8];
    const xs = [2000, 2001, 2002, 2003, 2004, 2005, 2006, 2007];
    expect(isolatedIndices(xs, ys)).toEqual([0, 2, 7]);
  });

  it('treats zero as a value: a zero is marked when alone and joins its neighbour otherwise', () => {
    expect(isolatedIndices([1, 2, 3], [null, 0, null])).toEqual([1]);
    expect(isolatedIndices([1, 2], [0, 5])).toEqual([]);
  });

  it('follows the array, not the calendar: a year missing from the array is bridged', () => {
    // 2001 is not in the array at all, so Plotly draws 2000 → 2002 as one segment.
    expect(isolatedIndices([2000, 2002], [5, 7])).toEqual([]);
  });

  it('breaks the run at a null x as well', () => {
    expect(isolatedIndices([2000, null, 2002], [5, 6, 7])).toEqual([0, 2]);
  });

  it('reads only as far as the shorter of x and y, as Plotly does', () => {
    expect(isolatedIndices([2000, 2001, 2002], [5])).toEqual([0]);
    expect(isolatedIndices([2000], [5, 6, 7])).toEqual([0]);
  });
});

describe('withIsolatedPoints — the marker trace', () => {
  it('returns the very same lines and no marker when every point has a neighbour', () => {
    const a = line([2000, 2001], [1, 2]);
    const b = line([2000, 2001, 2002], [null, 2, 3]);
    const out = withIsolatedPoints([a, b], { linkLegend: true });
    expect(out.lines[0]).toBe(a);
    expect(out.lines[1]).toBe(b);
    expect(out.markers).toEqual([]);
    expect(out.legend).toEqual({});
    expect(out.xaxis).toEqual({});
  });

  it('draws only the isolated points, in the line colour, without hover or legend entry', () => {
    const a = line([2000, 2001, 2002, 2003], [4, null, 3, null]);
    const { lines, markers } = withIsolatedPoints([a]);
    expect(lines[0]).toBe(a); // the line itself is untouched
    expect(markers).toEqual([
      {
        x: [2000, 2002],
        y: [4, 3],
        type: 'scatter',
        mode: 'markers',
        marker: { color: '#123456', size: ISOLATED_MARKER_SIZE },
        cliponaxis: false,
        name: 'Série',
        showlegend: false,
        hoverinfo: 'skip',
      },
    ]);
  });

  it('puts the marker on its line’s y axis', () => {
    const { markers } = withIsolatedPoints([line([2001], [9], { yaxis: 'y2' })]);
    expect(markers[0].yaxis).toBe('y2');
  });

  it('puts the marker on its line’s x axis too, so it lands in that line’s panel', () => {
    // StackedPanels: the second panel's line lives on x2/y2.
    const { markers } = withIsolatedPoints([line([2020], [44.317], { xaxis: 'x2', yaxis: 'y2' })]);
    expect(markers[0]).toMatchObject({ xaxis: 'x2', yaxis: 'y2', x: [2020], y: [44.317] });
  });

  it('marks a point that only the skipped year left alone', () => {
    // 2021 is not in the array: Plotly would join 2020 to 2022 and draw 2022 as part of the
    // line. With the year back as a null, 2022 has no present neighbour.
    const { lines, markers } = withIsolatedPoints([line([2019, 2020, 2022, 2023], [1, 2, 3, null])]);
    expect(lines[0].x).toEqual([2019, 2020, 2021, 2022, 2023]);
    expect(lines[0].y).toEqual([1, 2, null, 3, null]);
    expect(markers.map((m) => m.x)).toEqual([[2022]]);
  });

  it('leaves a month-label line as it is: labels are not years', () => {
    const a = line(['Jan', 'Fev', 'Mar'], [1, null, 3]);
    const out = withIsolatedPoints([a]);
    expect(out.lines[0]).toBe(a);
    expect(out.fills).toEqual([]);
  });

  it('without a legend, leaves the lines ungrouped and asks nothing of the legend', () => {
    const a = line([2001], [9]);
    const out = withIsolatedPoints([a]);
    expect(out.lines[0]).toBe(a);
    expect(out.lines[0].legendgroup).toBeUndefined();
    expect(out.markers[0].legendgroup).toBeUndefined();
    expect(out.legend).toEqual({});
  });

  it('with a legend, groups each line with its own markers and keeps the legend order normal', () => {
    const a = line([2000, 2001], [1, 2], { name: 'A' }); // nothing isolated
    const b = line([2001], [9], { name: 'B' });
    const c = line([2000, 2001, 2002], [7, null, 8], { name: 'C' });
    const out = withIsolatedPoints([a, b, c], { linkLegend: true });
    // A stays the same object, with no group; B and C come back as grouped COPIES.
    expect(out.lines[0]).toBe(a);
    expect(out.lines[0].legendgroup).toBeUndefined();
    expect(out.lines[1]).not.toBe(b);
    expect(b.legendgroup).toBeUndefined(); // the caller's object is not mutated
    expect(out.lines[1]).toEqual({ ...b, legendgroup: out.markers[0].legendgroup });
    expect(out.lines[2].legendgroup).toBe(out.markers[1].legendgroup);
    expect(out.markers[0].legendgroup).not.toBe(out.markers[1].legendgroup);
    expect(out.markers.map((m) => m.name)).toEqual(['B', 'C']);
    expect(out.legend).toEqual({ traceorder: 'normal' });
  });

  it('keeps a legend group the line already had', () => {
    const out = withIsolatedPoints([line([2001], [9], { legendgroup: 'g' })], { linkLegend: true });
    expect(out.lines[0].legendgroup).toBe('g');
    expect(out.markers[0].legendgroup).toBe('g');
  });

  it('handles no lines at all', () => {
    const none = { lines: [], fills: [], markers: [], legend: {}, xaxis: {} };
    expect(withIsolatedPoints([])).toEqual(none);
    expect(withIsolatedPoints(undefined)).toEqual(none);
  });
});

// Plotly fills `tozeroy` with ONE polygon over every run of a line, joining the end of one run
// to the start of the next: the area crossed the gap under a straight line.
describe('withIsolatedPoints — a fill per run, never across a gap', () => {
  const filled = (x, y, extra = {}) => line(x, y, { fill: 'tozeroy', fillcolor: 'rgba(1,2,3,0.1)', ...extra });

  it('returns the very same filled line when it has a single run', () => {
    const a = filled([2000, 2001, 2002], [null, 2, 3]);
    const out = withIsolatedPoints([a]);
    expect(out.lines[0]).toBe(a);
    expect(out.fills).toEqual([]);
  });

  it('takes the fill off a line with a gap and gives each run of two points its own', () => {
    const a = filled([2000, 2001, 2002, 2003, 2004, 2005], [1, 2, null, 4, 5, 6]);
    const { lines, fills, markers } = withIsolatedPoints([a]);
    expect(lines[0].fill).toBeUndefined();
    expect(lines[0].fillcolor).toBeUndefined();
    expect(lines[0]).toMatchObject({ x: a.x, y: a.y, mode: 'lines', line: a.line, name: 'Série' });
    expect(a.fill).toBe('tozeroy'); // the caller's object is not mutated
    const area = {
      type: 'scatter',
      mode: 'none',
      fill: 'tozeroy',
      fillcolor: 'rgba(1,2,3,0.1)',
      name: 'Série',
      showlegend: false,
      hoverinfo: 'skip',
    };
    expect(fills).toEqual([
      { x: [2000, 2001], y: [1, 2], ...area },
      { x: [2003, 2004, 2005], y: [4, 5, 6], ...area },
    ]);
    expect(markers).toEqual([]);
  });

  it('fills no lone point: it has no area, and gets its marker instead', () => {
    const { fills, markers } = withIsolatedPoints([filled([2000, 2001, 2002, 2003], [1, 2, null, 4])]);
    expect(fills.map((f) => f.x)).toEqual([[2000, 2001]]);
    expect(markers.map((m) => m.x)).toEqual([[2003]]);
  });

  it('splits at a year the array skips (440392, every reporter: the price, 2017 → 2024)', () => {
    // No value 2018–2021 and 2023, and no 2022 in the vector: one fill shaded the six years
    // under a ramp from 585 to 557 R$/m³.
    const a = filled([2015, 2016, 2017, 2018, 2019, 2020, 2021, 2023, 2024],
      [600, 590, 585.41, null, null, null, null, null, 556.62]);
    const { lines, fills, markers } = withIsolatedPoints([a]);
    expect(lines[0].x).toEqual([2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024]);
    expect(lines[0].fill).toBeUndefined();
    expect(fills.map((f) => f.x)).toEqual([[2015, 2016, 2017]]);
    expect(markers.map((m) => m.x)).toEqual([[2024]]);
  });

  it('puts each fill on its line’s axes', () => {
    const { fills } = withIsolatedPoints([filled([2000, 2001, 2002, 2003, 2004], [1, 2, null, 4, 5], {
      xaxis: 'x2', yaxis: 'y2',
    })]);
    expect(fills).toHaveLength(2);
    for (const f of fills) expect(f).toMatchObject({ xaxis: 'x2', yaxis: 'y2' });
  });

  it('with a legend, groups a line’s fills with it, even with no isolated point', () => {
    const a = filled([2000, 2001, 2002, 2003, 2004], [1, 2, null, 4, 5]);
    const out = withIsolatedPoints([a], { linkLegend: true });
    expect(out.lines[0].legendgroup).toBe('linha-0');
    expect(out.fills.map((f) => f.legendgroup)).toEqual(['linha-0', 'linha-0']);
    expect(out.legend).toEqual({ traceorder: 'normal' });
  });

  it('leaves a line that does not fill alone, gaps and all', () => {
    for (const extra of [{}, { fill: 'none' }]) {
      const a = line([2000, 2001, 2002, 2003, 2004], [1, 2, null, 4, 5], extra);
      const out = withIsolatedPoints([a]);
      expect(out.lines[0]).toBe(a);
      expect(out.fills).toEqual([]);
    }
  });

  it('asks nothing of the year axis for a fill: Plotly pads no axis around one', () => {
    expect(withIsolatedPoints([filled([2000, 2001, 2002, 2003, 2004], [1, 2, null, 4, 5])]).xaxis).toEqual({});
  });
});

// Plotly pads the autorange around markers and not around a bare line, so a marker on the
// first or last year would widen that end of the year axis; the clip restores the lines' span.
describe('withIsolatedPoints — the year axis keeps the lines’ range', () => {
  it('clips the autorange to the lines’ first and last year when it adds a marker', () => {
    // 440392, every reporter: the quantity's last point, 2024, has no neighbour; the vector
    // has no 2022, and no value 2018–2021 or 2023.
    const out = withIsolatedPoints([line([2015, 2016, 2017, 2018, 2019, 2020, 2021, 2023, 2024],
      [1, 2, 15.01, null, null, null, null, null, 54])]);
    expect(out.markers[0].x).toEqual([2024]);
    expect(out.xaxis).toEqual({ autorangeoptions: { clipmin: 2015, clipmax: 2024 } });
  });

  it('counts a year the line spans without a value, as Plotly does', () => {
    // 440333: 2000 has no value, and the axis already started there.
    expect(withIsolatedPoints([line([2000, 2001], [null, 177.4])]).xaxis).toEqual({
      autorangeoptions: { clipmin: 2000, clipmax: 2001 },
    });
  });

  it('spans every line, not only the one with the marker', () => {
    const out = withIsolatedPoints([line([1995, 1996], [1, 2]), line([2000, 2001, 2002], [3, null, 4])]);
    expect(out.xaxis).toEqual({ autorangeoptions: { clipmin: 1995, clipmax: 2002 } });
  });

  it('skips a null year and reads only as far as the shorter of x and y', () => {
    // x[0] is no year, and 2004 lies beyond the end of y: the span is 2001–2003.
    const out = withIsolatedPoints([line([null, 2001, 2002, 2003, 2004], [1, 2, null, 4])]);
    expect(out.markers[0].x).toEqual([2001, 2003]);
    expect(out.xaxis).toEqual({ autorangeoptions: { clipmin: 2001, clipmax: 2003 } });
  });

  it('leaves a single year to Plotly, which centres the axis on it', () => {
    expect(withIsolatedPoints([line([2001], [9])]).xaxis).toEqual({});
  });

  it('draws the marker unclipped, so a point on the edge of the axis is drawn whole', () => {
    expect(withIsolatedPoints([line([2000, 2001], [null, 9])]).markers[0].cliponaxis).toBe(false);
  });
});
