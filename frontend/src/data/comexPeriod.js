// comexPeriod.js — the single zero rule of COMEX, by the code period (data contract §3.9): the JS
// half. The Python half is src/embrapa_dashboard/webapi/comex_period.py, which serves the views the
// BFF builds (Sazonalidade, Valor agregado, the cross-source views); this one serves the grids and
// series the browser sums from the snapshot and the basket cube. tests/fixtures/
// comex_period_parity.json holds the two to the same answers (comexPeriod.test.js and
// tests/test_comex_period.py).
//
// COMEX registers every operation (bancos.js `recordsEveryOperation`), so a missing row can be a
// measured zero: nothing was exported or imported. It is one only where the code EXISTED, and only
// where no hidden code operated:
//   - the PERIOD of a code runs from the first to the last year in which it has a row in the annual
//     pre-aggregated table, in either flow and from any origin (`codePeriods`); the period of a
//     series is the UNION of the periods of the codes it sums, and that of a quantity family the
//     union over the codes measured in it;
//   - inside the period a missing row is 0, outside it an absence: before its first row the code
//     did not exist yet, and after its last the base cannot say whether it was revoked or only
//     stopped trading, so it never claims the extra zero;
//   - the GUARD: a cell (year, origin) in which a hidden code of an agrupamento the series touches
//     has a row (`hiddenCells`) stays an absence, and a total over several origins is 0 only when
//     none of them is guarded that year. The visibility gate took that operation out of every
//     number; a zero there would deny an operation the source registered.
//
// BOTH fields or neither: a server without them (or with a reader down) leaves comexRule() null,
// and every caller reads COMEX as it did before the rule.

export const FLOWS = ['export', 'import'];

/** The rule a snapshot carries — { periods, hidden } — or null without BOTH fields. */
export function comexRule(snap) {
  if (!snap || typeof snap !== 'object') return null;
  const { codePeriods, hiddenCells } = snap;
  const isMap = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
  if (!isMap(codePeriods) || !isMap(hiddenCells)) return null;
  return { periods: codePeriods, hidden: hiddenCells };
}

/** The years inside the period of a series that sums `codes`: the union of each code's own span.
 *  Null or empty is every code of `periods` (a read with no code filter sums the whole banco); a
 *  code with no period adds nothing. */
export function periodYears(periods, codes) {
  const chosen = codes && codes.length ? codes : Object.keys(periods || {});
  const years = new Set();
  chosen.forEach((code) => {
    const span = (periods || {})[code];
    if (!span) return;
    for (let y = span[0]; y <= span[1]; y += 1) years.add(y);
  });
  return years;
}

/** The (year, origin) cells of `flow` ('export'/'import'; null, '' or 'all' is both) in which a
 *  hidden code of an agrupamento the series touches has a row, as Map(year → Set(origin)). A series
 *  touches an agrupamento when it sums one of its codes, visible or hidden; with no code filter
 *  (null or empty) it sums the whole banco and touches them all. */
export function guardedCells(hidden, codes, flow) {
  const flows = flow == null || flow === '' || flow === 'all' ? FLOWS : [flow];
  const wanted = new Set(codes || []);
  const cells = new Map();
  Object.values(hidden || {}).forEach((slot) => {
    const own = [...(slot.codes || []), ...(slot.hidden || [])];
    if (wanted.size && !own.some((c) => wanted.has(c))) return;
    flows.forEach((f) => (slot[f] || []).forEach(([y, origin]) => {
      if (!cells.has(y)) cells.set(y, new Set());
      cells.get(y).add(String(origin));
    }));
  });
  return cells;
}

/** The years in which a guarded cell falls among `ufCodes` (any origin when null or empty, as a
 *  national total sums the pseudo-origins too). */
export function guardedYears(cells, ufCodes) {
  const ufs = ufCodes && ufCodes.length ? new Set(ufCodes) : null;
  const out = new Set();
  cells.forEach((origins, y) => {
    if (!ufs || [...origins].some((o) => ufs.has(o))) out.add(y);
  });
  return out;
}

/** The years of [y0, y1] in which a series is a measured zero: inside its period, with no row
 *  (`withRows` — a row whose sum is null is a gap of the convention, not a zero), and no guarded
 *  cell among its origins (`ufCodes`; any when empty). Empty without the rule. */
export function zeroYears(rule, codes, flow, withRows, { y0 = null, y1 = null, ufCodes = null } = {}) {
  if (!rule) return new Set();
  const rows = new Set(withRows || []);
  const guard = guardedYears(guardedCells(rule.hidden, codes, flow), ufCodes);
  const out = new Set();
  periodYears(rule.periods, codes).forEach((y) => {
    if ((y0 == null || y >= y0) && (y1 == null || y <= y1) && !rows.has(y) && !guard.has(y)) {
      out.add(y);
    }
  });
  return out;
}

/** The field a product's quantity lands in, in a grid row or a national point: one per family,
 *  and a count in its two totals (the herd apart). Null for a product with no quantity family. */
export function quantityFieldOf(product) {
  if (!product) return null;
  if (product.family === 'mass') return 'q_mass';
  if (product.family === 'volume') return 'q_vol';
  if (product.family === 'count') {
    return product.measure_kind === 'stock' ? 'q_count_stock' : 'q_count_flow';
  }
  return null;
}

/** The period of each quantity field: Map(field → Set(year)), the union of the periods of the
 *  codes measured in it. `codes` null or empty is every code of the period list. */
export function fieldPeriods(rule, codes, products) {
  const byCode = new Map((products || []).map((p) => [String(p.code), p]));
  const chosen = codes && codes.length ? codes : Object.keys(rule.periods || {});
  const out = new Map();
  chosen.forEach((code) => {
    const field = quantityFieldOf(byCode.get(String(code)));
    if (!field) return;
    if (!out.has(field)) out.set(field, new Set());
    periodYears(rule.periods, [code]).forEach((y) => out.get(field).add(y));
  });
  return out;
}

const QUANTITY_FIELDS = ['q_mass', 'q_vol', 'q_count_stock', 'q_count_flow'];

/** One (UF × year) grid under the rule (rows with `year`), as a new array:
 *  - in a row that exists, a quantity field the row does not carry is 0 inside that field's period,
 *    named in `noOperation`; outside it, it stays null (a family whose codes did not exist then).
 *    In a guarded cell it stays null too: a hidden code operated there, in a family the client
 *    does not know, and a 0 would deny it. A row that exists in a year with a guarded cell carries
 *    `guardedOrigins`, the year's guarded origins, which guardedZeroTotal reads per field;
 *  - each of the 27 UFs with no row in a year of the series' period, and no guarded cell, gets a
 *    created row: value 0 (null in a year the convention values in no row, `gapYears`, which a
 *    total must not turn into a 0), each quantity field 0 inside its own period, `rows: 0` (no Gold
 *    row behind it: the hero's "Linhas" adds it as 0), `noRow: true`, `noOperation` naming the
 *    zeroed fields, and `guardedOrigins`, the year's guarded origins.
 *  The pseudo-origins (MN, ND, RE, ZN) are not places: their rows count, but none is created.
 *  `ctx`: { codes (null = whole banco), flow, products, gapYears (Set), ufs (the UF registry) }. */
export function censusGrid(rows, rule, ctx = {}) {
  const list = Array.isArray(rows) ? rows : [];
  if (!rule) return list;
  const { codes = null, flow = null, products = [], gapYears = new Set(), ufs = [] } = ctx;
  const periods = fieldPeriods(rule, codes, products);
  const cells = guardedCells(rule.hidden, codes, flow);
  const zeroFields = (r) => {
    const guarded = cells.get(r.year);
    const tag = guarded && guarded.size ? { guardedOrigins: [...guarded].sort() } : null;
    const missing = guarded && guarded.has(String(r.uf)) ? []
      : QUANTITY_FIELDS.filter((k) => !Number.isFinite(r[k])
        && periods.has(k) && periods.get(k).has(r.year));
    if (!missing.length && !tag) return r;
    const out = { ...r, ...tag };
    if (missing.length) {
      out.noOperation = [...(r.noOperation || []), ...missing];
      missing.forEach((k) => { out[k] = 0; });
    }
    return out;
  };
  const out = list.map(zeroFields);
  const seen = new Set(list.map((r) => `${r.uf}|${r.year}`));
  [...periodYears(rule.periods, codes)].sort((a, b) => a - b).forEach((y) => {
    const guarded = cells.get(y) || new Set();
    const guardedOrigins = [...guarded].sort();
    (ufs || []).forEach((u) => {
      if (seen.has(`${u.uf}|${y}`) || guarded.has(u.uf)) return;
      const value = gapYears.has(y) ? null : 0;
      const row = { year: y, uf: u.uf, name: u.name, region: u.region, value };
      const zeroed = value === 0 ? ['value'] : [];
      QUANTITY_FIELDS.forEach((k) => {
        const inside = periods.has(k) && periods.get(k).has(y);
        row[k] = inside ? 0 : null;
        if (inside) zeroed.push(k);
      });
      out.push({ ...row, rows: 0, noRow: true, noOperation: zeroed, guardedOrigins });
    });
  });
  return out;
}

/** Whether a total of `field` over these rows (all of ONE year) must stay a gap under the guard: a
 *  guarded origin of that year is among the origins the total covers (`covers(origin)`; any origin
 *  when it is null), and no row measures what the total sums.
 *  - The value ('value', the default): every row is one the rule created (`noRow`). A total with a
 *    real row sums as before: the gate took the hidden code out of every number, and the rows that
 *    remain are what they are.
 *  - A quantity field: no row carries it as a measure, every one a 0 the rule wrote (`noOperation`)
 *    or empty. A family is guarded on its own: a basket's real rows of one family do not make the
 *    others' written zeros a measure. The client does not know a hidden code's family, so it guards
 *    every family (conservative, like a basket of only the visible codes). */
export function guardedZeroTotal(rows, covers = null, field = 'value') {
  if (!rows || !rows.length) return false;
  if (field === 'value') {
    if (!rows.every((r) => r && r.noRow)) return false;
    return (rows[0].guardedOrigins || []).some((o) => !covers || covers(o));
  }
  const tagged = rows.find((r) => r && Array.isArray(r.guardedOrigins) && r.guardedOrigins.length);
  if (!tagged || !tagged.guardedOrigins.some((o) => !covers || covers(o))) return false;
  return !rows.some((r) => r && Number.isFinite(r[field])
    && !(Array.isArray(r.noOperation) && r.noOperation.includes(field)));
}

/** Per-product series ({code: [{y, v, q, vPriced, qPriced, family, rows}]}) under the rule: each
 *  product of `products` gets, in every year of ITS OWN code's period with no point, a created
 *  point — v 0 (null in a `gapYears` year), q 0 when the product has a quantity family, no price
 *  halves (0 kg sold has no price), `rows: 0`, `noRow: true` and `noOperation`. A product line
 *  answers only for its own code, so no guard applies: a hidden code is never one of them. A
 *  product with no series at all (nothing in this flow) gets a series of its period's zeros. */
export function censusProductSeries(series, rule, ctx = {}) {
  const src = series && typeof series === 'object' ? series : {};
  if (!rule) return src;
  const { products = [], gapYears = new Set() } = ctx;
  const out = { ...src };
  (products || []).forEach((p) => {
    const code = String(p.code);
    const span = (rule.periods || {})[code];
    if (!span) return;
    const points = Array.isArray(src[code]) ? src[code] : [];
    const have = new Set(points.map((pt) => pt.y));
    const hasQuantity = quantityFieldOf(p) != null;
    const created = [];
    for (let y = span[0]; y <= span[1]; y += 1) {
      if (have.has(y)) continue;
      const v = gapYears.has(y) ? null : 0;
      const q = hasQuantity ? 0 : null;
      const noOperation = [...(v === 0 ? ['v'] : []), ...(q === 0 ? ['q'] : [])];
      created.push({ y, v, q, vPriced: null, qPriced: null, family: p.family, rows: 0,
        noRow: true, noOperation });
    }
    if (created.length) out[code] = [...points, ...created].sort((a, b) => a.y - b.y);
  });
  return out;
}

/** The years a snapshot's convention values in no row: `valueGap.years` without the partial ones
 *  (a year with some valued month sums what is valued, and a 0 adds to it as a 0). */
export function wholeGapYears(snap) {
  const gap = snap && snap.valueGap;
  if (!gap || !Array.isArray(gap.years)) return new Set();
  const partial = new Set(gap.partial || []);
  return new Set(gap.years.filter((y) => !partial.has(y)));
}

// Exposed for the UI modules, which call window.* helpers at render time.
if (typeof window !== 'undefined') {
  window.comexRule = comexRule;
  window.comexPeriodYears = periodYears;
  window.comexGuardedCells = guardedCells;
  window.comexGuardedYears = guardedYears;
  window.comexZeroYears = zeroYears;
  window.guardedZeroTotal = guardedZeroTotal;
}
