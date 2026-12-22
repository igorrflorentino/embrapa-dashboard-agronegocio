// filtersSchema.cov.test.js — pushes filtersSchema.js to high coverage by driving
// the remaining branches the contract test (filtersSchema.test.js) leaves: the
// auditFilterSchemaCoverage drift detector (an unknown `requires` capability and a
// serverParam-without-FLOW_OPTIONS both reach the warn path; check 3, a banco that
// provides a filterable capability with no backed dim for it, with its `planned` rules — no
// backed dim, and a previewed dim for each filterable capability — and its
// `unfilteredCapabilities` rules), the once-per-run guard, the document.readyState
// 'complete' immediate-run branch at module load, and the wait while views.js'
// CAPABILITIES or bancos.js' BANCOS is absent (an absent registry is not an empty one).
//
// Side-effect modules populate window.* in dependency order (bancos → views →
// filtersSchema), exactly like filtersSchema.test.js.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import './bancos.js';
import './views.js';
import './filtersSchema.js';

describe('auditFilterSchemaCoverage — drift detector (warn path)', () => {
  let realSchemas;
  let realFlow;
  let realBancos;
  beforeEach(() => {
    realSchemas = window.FILTER_SCHEMAS;
    realFlow = window.FLOW_OPTIONS;
    realBancos = window.BANCOS;
    // These tests drive checks 1 and 2 with synthetic schemas. Check 3 walks BANCOS, and
    // the real bancos have no entry in a synthetic registry, so an empty list keeps each
    // warning down to the check the test is about.
    window.BANCOS = [];
    window.__filterSchemaAudited = false; // reset the once-per-run guard
  });
  afterEach(() => {
    window.FILTER_SCHEMAS = realSchemas;
    window.FLOW_OPTIONS = realFlow;
    window.BANCOS = realBancos;
    window.__filterSchemaAudited = false;
    vi.restoreAllMocks();
  });

  it('warns when a dim requires an unknown capability token (line 308)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    window.FILTER_SCHEMAS = {
      bogus_banco: {
        table: 't',
        dims: [{ id: 'mystery', requires: 'no_such_capability', backed: true }],
      },
    };
    window.auditFilterSchemaCoverage();
    expect(warn).toHaveBeenCalledTimes(1);
    const msg = warn.mock.calls[0][0];
    expect(msg).toContain('coverage drift detected');
    expect(msg).toContain("requires 'no_such_capability' is not a known capability");
  });

  it('warns when a serverParam:flow dim has no FLOW_OPTIONS for its banco (line 311)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // A known capability (so line 308 is skipped) but no FLOW_OPTIONS entry for the banco.
    window.FILTER_SCHEMAS = {
      banco_without_flow_options: {
        table: 't',
        dims: [{ id: 'fluxo', requires: 'flow', backed: true, serverParam: 'flow' }],
      },
    };
    window.FLOW_OPTIONS = {}; // no entry → flowOptionsFor(...) returns null
    window.auditFilterSchemaCoverage();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("serverParam 'flow' but no FLOW_OPTIONS");
  });

  it('is a no-op on a second call (once-per-run guard short-circuits)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    window.FILTER_SCHEMAS = {
      bad: { table: 't', dims: [{ id: 'x', requires: 'unknown_cap', backed: true }] },
    };
    window.auditFilterSchemaCoverage(); // sets the guard + warns once
    expect(warn).toHaveBeenCalledTimes(1);
    window.auditFilterSchemaCoverage(); // guard true → early return, no second warn
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('a dim with no requires never trips the capability check', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    window.FILTER_SCHEMAS = {
      ok_banco: { table: 't', dims: [{ id: 'periodo', requires: null, backed: true }] },
    };
    window.auditFilterSchemaCoverage();
    expect(warn).not.toHaveBeenCalled();
  });

  it('waits, silent and unlatched, while CAPABILITIES is absent, and audits once it is back', () => {
    // Read as `{}`, an absent registry made every `requires` an unknown token: a harness
    // without views.js printed every dim as drift. The token below IS unknown, so the
    // second call, with the registry back, proves the first one skipped instead of passing.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const realCaps = window.CAPABILITIES;
    window.FILTER_SCHEMAS = {
      bad: { table: 't', dims: [{ id: 'x', requires: 'unknown_cap', backed: true }] },
    };
    try {
      window.CAPABILITIES = undefined;
      window.auditFilterSchemaCoverage();
      expect(warn).not.toHaveBeenCalled();
      expect(window.__filterSchemaAudited).toBe(false);
    } finally {
      window.CAPABILITIES = realCaps;
    }
    window.auditFilterSchemaCoverage();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("requires 'unknown_cap' is not a known capability");
    expect(window.__filterSchemaAudited).toBe(true);
  });

  it('waits, silent and unlatched, while BANCOS is absent, and audits once it is back', () => {
    // Check 3 walks BANCOS, so the lint waits for bancos.js as it waits for views.js. The
    // token below IS unknown, so the second call proves the first one skipped.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    window.FILTER_SCHEMAS = {
      bad: { table: 't', dims: [{ id: 'x', requires: 'unknown_cap', backed: true }] },
    };
    window.BANCOS = undefined;
    window.auditFilterSchemaCoverage();
    expect(warn).not.toHaveBeenCalled();
    expect(window.__filterSchemaAudited).toBe(false);
    window.BANCOS = [];
    window.auditFilterSchemaCoverage();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("requires 'unknown_cap' is not a known capability");
  });
});

// ── Check 3: a banco that provides a filterable capability with no backed dim ──
//
// Described in the lint's comment from its first version and written in v1.108.71.
// "Filterable" is derived from the schemas (a capability some banco has a BACKED dim
// for), so each test builds its own BANCOS × FILTER_SCHEMAS and, where it shows that
// something is NOT reported, also shows the same input reported once the reason is gone:
// a silent lint proves nothing by itself.
describe('auditFilterSchemaCoverage — check 3 (capability with no backed dim)', () => {
  let realSchemas;
  let realBancos;
  let warn;
  const audit = () => {
    window.__filterSchemaAudited = false;
    warn.mockClear();
    window.auditFilterSchemaCoverage();
    return warn.mock.calls.map((c) => c[0]).join('\n');
  };
  const dim = (id, requires, backed) => ({ id, requires, backed });
  beforeEach(() => {
    realSchemas = window.FILTER_SCHEMAS;
    realBancos = window.BANCOS;
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    window.FILTER_SCHEMAS = realSchemas;
    window.BANCOS = realBancos;
    window.__filterSchemaAudited = false;
    vi.restoreAllMocks();
  });

  it('reports a banco whose filterable capability has only an unbacked dim', () => {
    window.BANCOS = [
      { id: 'a', provides: ['product', 'geo'] },
      { id: 'b', provides: ['product', 'geo', 'monthly'] },
    ];
    window.FILTER_SCHEMAS = {
      a: { table: 't', dims: [dim('p', 'product', true), dim('g', 'geo', true)] },
      b: { table: 't', dims: [dim('p', 'product', true), dim('g', 'geo', false)] },
    };
    const msg = audit();
    expect(msg).toContain("b: provides 'geo' but no backed dim requires it");
    expect(msg).not.toContain("'monthly'"); // no dim requires it: it gates views, not filters
    expect(msg).not.toContain('a: provides');
  });

  it('derives "filterable" from backed dims: a capability no banco backs is missing nowhere', () => {
    window.BANCOS = [{ id: 'a', provides: ['product', 'partner'] }];
    window.FILTER_SCHEMAS = {
      a: { table: 't', dims: [dim('p', 'product', true), dim('k', 'partner', false)] },
    };
    expect(audit()).toBe(''); // no filter by 'partner' exists anywhere
    // Once another banco backs a 'partner' filter, the capability becomes filterable and
    // the banco that provides it without one is reported.
    window.BANCOS = [...window.BANCOS, { id: 'c', provides: ['product', 'partner'] }];
    window.FILTER_SCHEMAS = {
      ...window.FILTER_SCHEMAS,
      c: { table: 't', dims: [dim('p', 'product', true), dim('k', 'partner', true)] },
    };
    expect(audit()).toContain("a: provides 'partner' but no backed dim requires it");
  });

  it('reports a banco with no schema at all instead of reading the PEVS fallback', () => {
    window.BANCOS = [
      { id: 'a', provides: ['product'] },
      { id: 'orphan', provides: ['product'] },
    ];
    window.FILTER_SCHEMAS = { a: { table: 't', dims: [dim('p', 'product', true)] } };
    expect(audit()).toContain(
      "orphan: provides 'product' but no backed dim requires it (the banco has no FILTER_SCHEMAS entry)",
    );
  });

  it('does not ask a planned schema for backed dims, and reports a backed dim in one', () => {
    window.BANCOS = [
      { id: 'a', provides: ['product'] },
      { id: 'later', provides: ['product'] },
    ];
    const later = { table: 'x', planned: true, dims: [dim('p', 'product', false)] };
    window.FILTER_SCHEMAS = { a: { table: 't', dims: [dim('p', 'product', true)] }, later };
    expect(audit()).toBe('');
    // The same schema, not planned: its unbacked product dim is drift.
    later.planned = false;
    expect(audit()).toContain("later: provides 'product' but no backed dim requires it");
    // Planned again, with the dim backed: there is no table to filter.
    later.planned = true;
    later.dims = [dim('p', 'product', true)];
    expect(audit()).toContain('later.p: backed, but the schema is planned');
  });

  it('holds a planned schema to its preview: a dim for each filterable capability claimed', () => {
    // Until v1.108.79 the lint skipped a planned schema whole, and SEFAZ claimed 'quality'
    // with no quality dim among the 7 its preview lists.
    window.BANCOS = [
      { id: 'a', provides: ['product', 'quality'] },
      { id: 'later', provides: ['product', 'quality', 'monthly'] },
    ];
    const a = { table: 't', dims: [dim('p', 'product', true), dim('q', 'quality', true)] };
    const later = {
      table: 'x', planned: true, dims: [dim('p', 'product', false), dim('q', 'quality', false)],
    };
    window.FILTER_SCHEMAS = { a, later };
    // Each filterable claim previewed; 'monthly' gates perspectives, no dim requires it.
    expect(audit()).toBe('');
    later.dims = [dim('p', 'product', false)];
    expect(audit()).toContain("later: provides 'quality' but its planned schema previews no dim for it");
    // Filterable is still derived from backed dims: with no banco filtering by quality, no
    // preview is missing it.
    a.dims = [dim('p', 'product', true)];
    expect(audit()).toBe('');
  });

  it('exempts what unfilteredCapabilities lists, and reports each kind of stale entry', () => {
    window.BANCOS = [
      { id: 'a', provides: ['product', 'partner'] },
      { id: 'b', provides: ['product', 'partner', 'monthly'] },
    ];
    const b = {
      table: 't',
      unfilteredCapabilities: ['partner'],
      dims: [dim('p', 'product', true), dim('k', 'partner', false)],
    };
    window.FILTER_SCHEMAS = {
      a: { table: 't', dims: [dim('p', 'product', true), dim('k', 'partner', true)] },
      b,
    };
    expect(audit()).toBe('');
    b.unfilteredCapabilities = [];
    expect(audit()).toContain("b: provides 'partner' but no backed dim requires it");
    b.unfilteredCapabilities = ['partner', 'geo'];
    expect(audit()).toContain("b: unfilteredCapabilities lists 'geo', which the banco does not provide (stale)");
    b.unfilteredCapabilities = ['partner', 'monthly'];
    expect(audit()).toContain("b: unfilteredCapabilities lists 'monthly', which no banco filters by (stale)");
    b.unfilteredCapabilities = ['partner'];
    b.dims = [dim('p', 'product', true), dim('k', 'partner', true)];
    expect(audit()).toContain("b: unfilteredCapabilities lists 'partner', which a backed dim now filters by (stale)");
  });
});

describe('module-load immediate-run branch (document.readyState complete)', () => {
  afterEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it('runs auditFilterSchemaCoverage immediately when the document is already complete', async () => {
    // jsdom default readyState is 'complete', so a FRESH import of the module (after
    // resetModules) takes the `if (document.readyState === 'complete')` branch (line 327)
    // and runs the audit synchronously, instead of registering the 'load' listener.
    vi.resetModules();
    expect(document.readyState).toBe('complete');
    const auditSpy = vi.fn();
    // Pre-seed the global the fresh module will assign over; spy via a getter trap is
    // brittle, so instead assert the module DID run by checking the audited guard flips.
    window.__filterSchemaAudited = false;
    await import('./bancos.js');
    await import('./views.js');
    await import('./filtersSchema.js');
    // The immediate run set the once-per-run guard true.
    expect(window.__filterSchemaAudited).toBe(true);
    expect(auditSpy).not.toHaveBeenCalled(); // (sanity: our local spy was never wired in)
  });

  it('a fresh load without views.js prints no drift and leaves the audit for later', async () => {
    // The harness of labelProductRows.test.js and of eleven other test files: this module
    // loaded on its own. Each of them printed a 24-line drift warning, none of it real.
    vi.resetModules();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const realCaps = window.CAPABILITIES;
    window.CAPABILITIES = undefined;
    try {
      window.__filterSchemaAudited = false;
      await import('./filtersSchema.js');
      expect(warn).not.toHaveBeenCalled();
      expect(window.__filterSchemaAudited).toBe(false);
    } finally {
      window.CAPABILITIES = realCaps;
    }
  });
});
