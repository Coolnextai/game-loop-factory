// Engine core: constants, seeded randomness, small vector helpers, input
// edges and the state hash. No gameplay lives in the engine: it is the
// "physics of the medium" every generated game shares.
//
// Units: meters, seconds, radians. Axes: x east, y up, z south.
// Facing (yaw) 0 looks along +z; forward(yaw) = [sin(yaw), 0, cos(yaw)].
// The game runs at TICK_RATE fixed steps per second; one step is DT seconds.

export const TICK_RATE = 30;
export const DT = 1 / TICK_RATE;
export const BUTTONS = ['a', 'b', 'x', 'y'];

// ---------- randomness: everything random comes from state.rng (uint32)

export function seedRng(seed) {
  let s = (Math.imul((seed >>> 0) ^ 0x9e3779b9, 0x85ebca6b) ^ 0x2545f491) >>> 0;
  if (s === 0) s = 1;
  return s;
}

/** A number in [0, 1) from state.rng (mulberry32); advances state.rng. */
export function rand(state) {
  state.rng = (state.rng + 0x6d2b79f5) >>> 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const randInt = (state, n) => Math.floor(rand(state) * n);
export const randRange = (state, lo, hi) => lo + rand(state) * (hi - lo);
export const pick = (state, list) => list[randInt(state, list.length)];

// ---------- vectors are plain arrays [x, y, z]

export const v3 = (x = 0, y = 0, z = 0) => [x, y, z];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const len = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const dist = (a, b) => len(sub(a, b));
/** Horizontal (x, z) distance, ignoring height. */
export const distXZ = (a, b) => Math.sqrt((a[0] - b[0]) ** 2 + (a[2] - b[2]) ** 2);
export function norm(a) {
  const l = len(a);
  return l > 1e-9 ? scale(a, 1 / l) : [0, 0, 0];
}
export const forward = (yaw) => [Math.sin(yaw), 0, Math.cos(yaw)];
/** The yaw that looks from a to b (horizontal). */
export const yawTo = (a, b) => Math.atan2(b[0] - a[0], b[2] - a[2]);
/** Signed smallest difference b - a, in (-PI, PI]. */
export function angleDiff(a, b) {
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d <= -Math.PI) d += 2 * Math.PI;
  return d;
}
/** Turn yaw `from` toward `to` by at most `maxStep` radians. */
export function turnToward(from, to, maxStep) {
  const d = angleDiff(from, to);
  return from + Math.max(-maxStep, Math.min(maxStep, d));
}
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
/** Move v toward target by at most step. */
export function approach(v, target, step) {
  return v < target ? Math.min(target, v + step) : Math.max(target, v - step);
}

// ---------- input
// An action is { move: [x, z] (world space, length <= 1), a, b, x, y } where
// the four buttons are booleans meaning "held this tick". readInput keeps the
// previous buttons in state.input and returns which were pressed or released
// this tick. Missing fields mean "not held".

export function readInput(state, action) {
  const act = action || {};
  let mx = Number(act.move?.[0]) || 0;
  let mz = Number(act.move?.[1]) || 0;
  const l = Math.sqrt(mx * mx + mz * mz);
  if (l > 1) { mx /= l; mz /= l; }
  if (!state.input) state.input = { a: false, b: false, x: false, y: false };
  const held = {}; const pressed = {}; const released = {};
  for (const k of BUTTONS) {
    held[k] = !!act[k];
    pressed[k] = held[k] && !state.input[k];
    released[k] = !held[k] && state.input[k];
    state.input[k] = held[k];
  }
  return { move: [mx, mz], moving: l > 0.05, held, pressed, released };
}

// ---------- hash: FNV-1a over a canonical walk of a value.
// Object keys are sorted; numbers are rounded to 1/1000; keys starting with
// '_' are skipped (use them for caches that do not affect play).

export function hashValue(value) {
  let h = 0x811c9dc5;
  const mix = (n) => { h ^= n & 0xff; h = Math.imul(h, 0x01000193) >>> 0; };
  const str = (s) => { for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); mix(c); mix(c >>> 8); } mix(0); };
  const walk = (v) => {
    if (v === null || v === undefined) { mix(1); return; }
    if (typeof v === 'number') {
      mix(2);
      const q = Number.isFinite(v) ? Math.round(v * 1000) : (Number.isNaN(v) ? 7777777 : (v > 0 ? 8888888 : -8888888));
      str(String(q));
      return;
    }
    if (typeof v === 'boolean') { mix(v ? 3 : 4); return; }
    if (typeof v === 'string') { mix(5); str(v); return; }
    if (Array.isArray(v)) { mix(6); for (const x of v) walk(x); mix(7); return; }
    if (typeof v === 'object') {
      mix(8);
      for (const k of Object.keys(v).sort()) {
        if (k.startsWith('_')) continue;
        str(k);
        walk(v[k]);
      }
      mix(9);
    }
  };
  walk(value);
  return h.toString(16).padStart(8, '0');
}

/**
 * An error as a self-test reports it: the message and where in the rules it came from
 * ("TypeError: Cannot read properties of undefined (reading '0') at logic.js line 583 in doCast"),
 * so a fix need not guess among two thousand lines.
 */
export function errorWhere(e) {
  const msg = `${e?.name && e.name !== 'Error' ? `${e.name}: ` : ''}${e?.message ?? String(e)}`;
  const frame = String(e?.stack || '').split('\n').find((l) => /logic\.js:\d+:\d+/.test(l));
  if (!frame) return msg;
  const line = frame.match(/logic\.js:(\d+):\d+/)[1];
  const fn = frame.trim().match(/^at (?:async )?([\w$.<>]+) \(/)?.[1];
  return `${msg} at logic.js line ${line}${fn ? ` in ${fn}` : ''}`;
}
