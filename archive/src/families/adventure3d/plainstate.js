// Where a game state stops being plain JSON, and where two states part.
// The sandbox's determinism and plain-JSON checks only see two hashes differ;
// these name the place, so the fix that follows goes to it (docs/13: a rejection
// that says where saves a rewrite).

const show = (v) => {
  if (v === undefined) return 'undefined';
  if (typeof v === 'number' || typeof v === 'boolean' || v === null) return String(v);
  if (typeof v === 'string') return JSON.stringify(v.length > 40 ? `${v.slice(0, 40)}…` : v);
  if (Array.isArray(v)) return `an array of ${v.length}`;
  if (typeof v === 'object') return 'an object';
  return typeof v;
};

const join = (path, k, arr) => (arr ? `${path}[${k}]` : `${path}.${k}`);

/**
 * What a JSON copy of a state changes: values that do not survive it (NaN,
 * Infinity, undefined in an array, functions, Map, Set, class instances) and
 * objects shared by two places (the copy splits them, so a change to one no
 * longer moves the other).
 * @returns {string[]} at most `max` lines
 */
export function nonPlain(state, max = 4) {
  const out = [];
  const seen = new Map(); // object -> first path
  const walk = (v, path, inArray) => {
    if (out.length >= max) return;
    if (v === null) return;
    const t = typeof v;
    if (t === 'number') { if (!Number.isFinite(v)) out.push(`${path} is ${v} (a copy makes it null)`); return; }
    if (t === 'string' || t === 'boolean') return;
    if (t === 'undefined') { if (inArray) out.push(`${path} is undefined (a copy makes it null)`); return; }
    if (t !== 'object') { out.push(`${path} is a ${t}`); return; }
    if (seen.has(v)) { out.push(`${path} is the same ${Array.isArray(v) ? 'array' : 'object'} as ${seen.get(v)} (a copy splits them: change one and the other stays)`); return; }
    seen.set(v, path);
    if (Array.isArray(v)) { for (let i = 0; i < v.length && out.length < max; i++) walk(v[i], join(path, i, true), true); return; }
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) { out.push(`${path} is a ${v.constructor?.name || 'class instance'}`); return; }
    for (const k of Object.keys(v)) { if (out.length >= max) return; walk(v[k], join(path, k, false), false); }
  };
  walk(state, 'state', false);
  return out;
}

/**
 * The first place two states differ, depth first, in key order.
 * @returns {string|null} "state.a.b: 3 vs 5", or null when no value differs
 */
export function firstDiff(a, b, path = 'state') {
  if (Object.is(a, b)) return null;
  const oa = a !== null && typeof a === 'object'; const ob = b !== null && typeof b === 'object';
  if (!oa || !ob) {
    if (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-9) return null;
    return `${path}: ${show(a)} vs ${show(b)}`;
  }
  if (Array.isArray(a) !== Array.isArray(b)) return `${path}: ${show(a)} vs ${show(b)}`;
  if (Array.isArray(a) && a.length !== b.length) {
    const n = Math.min(a.length, b.length);
    for (let i = 0; i < n; i++) { const d = firstDiff(a[i], b[i], join(path, i, true)); if (d) return d; }
    return `${path}: ${show(a)} vs ${show(b)}`;
  }
  const keys = Array.isArray(a) ? a.map((_, i) => i) : [...new Set([...Object.keys(a), ...Object.keys(b)])];
  for (const k of keys) {
    const d = firstDiff(a[k], b[k], join(path, k, Array.isArray(a)));
    if (d) return d;
  }
  return null;
}
