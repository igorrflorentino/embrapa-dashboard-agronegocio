// resource.js — generic async resource cache for the sync-over-async gate.
//
// The reused views call data producers SYNCHRONOUSLY during render and use the
// result immediately. API calls are async. This bridges the gap without touching
// the views (see PLANS/react_migration_contract_map.md §3.1):
//   • producers read get(key) synchronously (null until loaded);
//   • ensure(key, urlFactory) fires the fetch once and notify()s subscribers when
//     it resolves; a boundary component subscribes + re-renders → cache is hot →
//     the view's next synchronous get(key) returns real data.

const cache = new Map(); // key -> { state:'pending'|'ready'|'error', data?, error?, attempts? }
const subs = new Set();

// Per-key monotonic fetch generation. A reload/invalidate can start a NEWER fetch
// for the same key while an older one is still in flight; without this token the
// older response (resolving last) could overwrite the newer one. We capture the
// generation at fetch start and ignore a resolution whose token is stale.
const gen = new Map(); // key -> number (latest started generation)

// Producers call ensure() SYNCHRONOUSLY on every render, and each failure
// notify()s subscribers → another render → another ensure(). If ensure() always
// re-fetched on 'error', a persistently-failing endpoint would become an
// unbounded request storm (and, against an uncapped warehouse, a self-inflicted
// cost/DoS). Cap auto-retries: after MAX_ATTEMPTS the key stays errored until a
// user action calls invalidate(key) to reset and retry.
const MAX_ATTEMPTS = 3;

const notify = () => {
  for (const fn of subs) {
    try {
      fn();
    } catch {
      /* a subscriber threw — don't let it break the others */
    }
  }
};

/** The loaded data for a key, or null if not ready (pending/error/absent). */
export function get(key) {
  const e = cache.get(key);
  return e && e.state === 'ready' ? e.data : null;
}

/** The error message for a key whose fetch has SETTLED into failure (errored AND
 *  out of auto-retries), else null. This is the piece get() collapses to null: it
 *  lets a producer surface `loadError` on its shell so a view distinguishes a real
 *  fetch failure from "genuinely no data" (the no-invisible-filtering rule). Gated on
 *  MAX_ATTEMPTS so a transient error mid-retry still reads as loading, not failure. */
export function errorOf(key) {
  const e = cache.get(key);
  return e && e.state === 'error' && (e.attempts || 0) >= MAX_ATTEMPTS
    ? e.error || 'load failed'
    : null;
}

/** Whether a key's fetch is still on its way: in flight, or a transient failure that ensure()
 *  will retry (the complement of errorOf's MAX_ATTEMPTS gate). get() is null both while a
 *  fetch is in flight and after one that ANSWERED null, and the two need different words: the
 *  BFF answers null for a cross series whose banco serves no span, a measurement, while a read
 *  in flight is no answer yet. Reading the in-flight null as data, the Cruzamento wrote "Não há
 *  ano em que todas as séries tenham medida" and offered a ratio "em [unidade vazia]" while its
 *  series loaded (v1.108.42). A producer whose endpoint never answers null can keep inferring
 *  loading from `!errorOf(key)`, as the others do. */
export function isPending(key) {
  const e = cache.get(key);
  if (!e) return false;
  if (e.state === 'pending') return true;
  return e.state === 'error' && (e.attempts || 0) < MAX_ATTEMPTS;
}

/** Kick off a fetch for key (idempotent — no-op if already pending/ready).
 *  urlFactory is a function so the URL is only built when actually fetching. It
 *  returns either a URL string (GET) or a `[url, init]` tuple (e.g. a POST whose
 *  body carries a payload too large for a query string — the município cube). */
export function ensure(key, urlFactory) {
  const e = cache.get(key);
  if (e && (e.state === 'pending' || e.state === 'ready')) return;
  // Stop auto-retrying a key that has already failed MAX_ATTEMPTS times — a
  // persistent backend failure must not loop the dashboard into a request storm.
  // invalidate(key) clears the entry (resetting attempts) for an explicit retry.
  if (e && e.state === 'error' && (e.attempts || 0) >= MAX_ATTEMPTS) return;
  const attempts = (e?.attempts || 0) + 1;
  // Stamp this fetch with a fresh generation; a later ensure() for the same key
  // bumps it, marking any in-flight older fetch's resolution stale.
  const myGen = (gen.get(key) || 0) + 1;
  gen.set(key, myGen);
  cache.set(key, { state: 'pending', attempts });
  const req = urlFactory();
  const [url, init] = Array.isArray(req) ? req : [req];
  fetch(url, init)
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then((data) => {
      if (gen.get(key) !== myGen) return; // a newer fetch superseded this one — drop it
      cache.set(key, { state: 'ready', data });
      notify();
    })
    .catch((error) => {
      if (gen.get(key) !== myGen) return; // stale failure — don't clobber a newer fetch
      cache.set(key, { state: 'error', error: error.message || String(error), attempts });
      notify();
    });
}

/** Drop a cached entry (e.g. after a curation write) so the next ensure refetches.
 *  Bumps the generation too, so a fetch already in flight for this key cannot
 *  repopulate it after the invalidation (its resolution is now stale). */
export function invalidate(key) {
  cache.delete(key);
  gen.set(key, (gen.get(key) || 0) + 1);
}

/** Subscribe to cache changes; returns an unsubscribe fn. */
export function subscribe(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}
