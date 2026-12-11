// Swings and stances made for this game, not taken from the clip library: the
// library has one set of single-handed sword moves and no real two-handed ones,
// and slowing a sword clip down does not make a heavy weapon. Here each blow is
// a few keys of where the weapon is and what the body does; figure.js puts the
// fist (both fists, two-handed) on the weapon by inverse kinematics and turns
// the hips and the chest. Weight comes from the timing: the wind-up rises and
// holds, the blow itself crosses its whole arc inside the active window, and
// the follow-through carries the weapon (and the body) on past the target.
//
// A key:
//   p      when: 0..1 is the windup, 1..2 the active window, 2..3 the recovery
//          (the blow's own timings stretch each part)
//   g      where the right fist grips, in the figure's space: +z ahead, +y up,
//          the hero's right is -x, the feet at 0 (m)
//   a      [yaw, pitch] of the weapon from the grip toward its tip (degrees): yaw
//          0 straight ahead, + to the hero's left; pitch + up
//   hip    the hips turned (degrees, + to the left); the feet stay where they are
//   chest  the chest turned on top of the hips (degrees, + to the left)
//   lean   the trunk leant forward (degrees)
//   drop   how far the hips sink (m)
//   er, el which way the right and left elbows point ([x, y, z], figure space)
//   e      how it gets to this key from the one before: 'in' speeding up, 'out'
//          slowing down, 'lin' at one speed, 'io' (the default) both ends eased
// Between keys the weapon turns along the shortest arc, the rest goes straight.
//
// A weapon class (WEAPONS in combat.js names its blows '@class.blow') has:
//   hands  1 or 2; gap: how far down the haft the left fist is (two-handed)
//   feet   where the feet stand in a fight (moved from the standing pose, [x, z] m each)
//   ready  standing with a fight on; carry: moving, or no fight; guard
//   and its blows.

const R = (g, a, o = {}) => ({ g, a, ...o });

// Every blow keeps one shape: the rise to the top (p 0 to about 0.6), a held top (to 0.85: the
// weight gathering), the cut already moving as the window opens (1), the target crossed in the
// middle of the window (1.5), the follow-through still fast at its end (2), braking to a stop (2.35;
// a heavy weapon stays down a moment), and back to the stance (3).
export const SWINGS = {
  sword: {
    hands: 1,
    // the point up at the foe's throat, the fist by the right hip
    ready: R([-0.17, 1.02, 0.26], [8, 28], { chest: -12, hip: -6, drop: 0.05 }),
    // walking or running: low by the right hip, the point trailing back and out, clear of the legs
    carry: R([-0.3, 0.95, 0.02], [-160, -35], {}),
    // across in front, the point up to the left: a blow from either side meets the blade
    guard: R([-0.14, 1.26, 0.3], [48, 58], { chest: -14, drop: 0.08, er: [-0.8, -0.6, 0] }),
    blows: {
      // from over the right shoulder down across to the left hip
      a: [
        R([-0.17, 1.02, 0.26], [8, 28], { p: 0, chest: -12, hip: -6, drop: 0.05 }),
        R([-0.3, 1.45, 0.0], [-140, 40], { p: 0.65, chest: -36, hip: -15, drop: 0.06, er: [-0.9, -0.2, -0.3] }),
        R([-0.31, 1.47, -0.02], [-148, 44], { p: 0.85, chest: -40, hip: -17, drop: 0.06, er: [-0.9, -0.2, -0.3] }),
        R([-0.27, 1.46, 0.12], [-112, 42], { p: 1, chest: -30, hip: -12, drop: 0.07, e: 'in' }),
        R([-0.08, 1.24, 0.46], [-8, 4], { p: 1.5, chest: 4, hip: 0, lean: 4, drop: 0.08, e: 'lin' }),
        R([0.14, 1.0, 0.36], [60, -28], { p: 2, chest: 28, hip: 13, lean: 8, drop: 0.11, e: 'lin' }),
        R([0.2, 0.93, 0.16], [100, -40], { p: 2.35, chest: 38, hip: 17, lean: 10, drop: 0.13, e: 'out' }),
        R([-0.17, 1.02, 0.26], [8, 28], { p: 3, chest: -12, hip: -6, drop: 0.05 }),
      ],
      // back the other way, level: from the left hip, across, out to the right
      b: [
        R([0.2, 0.96, 0.18], [100, -36], { p: 0, chest: 36, hip: 16, drop: 0.12 }),
        R([0.18, 1.26, 0.06], [140, 8], { p: 0.65, chest: 42, hip: 18, drop: 0.08 }),
        R([0.19, 1.27, 0.04], [148, 10], { p: 0.85, chest: 46, hip: 19, drop: 0.08 }),
        R([0.16, 1.27, 0.2], [110, 8], { p: 1, chest: 34, hip: 14, drop: 0.08, e: 'in' }),
        R([0.0, 1.27, 0.46], [8, 4], { p: 1.5, chest: 0, hip: 2, drop: 0.09, e: 'lin' }),
        R([-0.24, 1.27, 0.32], [-58, 6], { p: 2, chest: -30, hip: -13, drop: 0.1, e: 'lin' }),
        R([-0.32, 1.27, 0.1], [-105, 10], { p: 2.35, chest: -42, hip: -18, drop: 0.1, e: 'out' }),
        R([-0.17, 1.02, 0.26], [8, 28], { p: 3, chest: -12, hip: -6, drop: 0.05 }),
      ],
      // the finisher: up over the head and straight down, the body going down with it
      c: [
        R([-0.17, 1.02, 0.26], [8, 28], { p: 0, chest: -12, hip: -6, drop: 0.05 }),
        R([-0.1, 1.76, 0.0], [-170, 40], { p: 0.65, chest: -14, hip: -8, lean: -10, er: [-0.9, 0.3, 0.2] }),
        R([-0.1, 1.8, -0.05], [-174, 46], { p: 0.85, chest: -15, hip: -8, lean: -12, er: [-0.9, 0.3, 0.2] }),
        R([-0.09, 1.8, 0.12], [-175, 80], { p: 1, chest: -10, hip: -6, lean: -6, er: [-0.9, 0.3, 0.2], e: 'in' }),
        R([-0.07, 1.42, 0.44], [0, 8], { p: 1.5, chest: -4, lean: 8, drop: 0.08, e: 'lin' }),
        R([-0.05, 1.0, 0.48], [0, -36], { p: 2, lean: 22, drop: 0.18, e: 'lin' }),
        R([-0.05, 0.88, 0.44], [0, -48], { p: 2.35, lean: 28, drop: 0.22, e: 'out' }),
        R([-0.05, 0.9, 0.42], [0, -45], { p: 2.6, lean: 24, drop: 0.2 }),
        R([-0.17, 1.02, 0.26], [8, 28], { p: 3, chest: -12, hip: -6, drop: 0.05 }),
      ],
      // the heavy blow (held to charge: the figure holds p 0.9): wound right back, then down across
      heavy: [
        R([-0.17, 1.02, 0.26], [8, 28], { p: 0, chest: -12, hip: -6, drop: 0.05 }),
        R([-0.3, 1.66, -0.1], [-158, 52], { p: 0.6, chest: -42, hip: -20, lean: -6, drop: 0.06, er: [-0.9, 0.1, -0.3] }),
        R([-0.32, 1.72, -0.13], [-164, 58], { p: 0.9, chest: -48, hip: -22, lean: -8, drop: 0.08, er: [-0.9, 0.1, -0.3] }),
        R([-0.26, 1.72, 0.06], [-110, 70], { p: 1, chest: -38, hip: -18, lean: -4, drop: 0.08, e: 'in' }),
        R([0.0, 1.32, 0.5], [0, 8], { p: 1.5, chest: 4, hip: 2, lean: 12, drop: 0.14, e: 'lin' }),
        R([0.12, 0.94, 0.46], [34, -32], { p: 2, chest: 24, hip: 12, lean: 26, drop: 0.24, e: 'lin' }),
        R([0.15, 0.84, 0.4], [48, -46], { p: 2.3, chest: 30, hip: 14, lean: 30, drop: 0.27, e: 'out' }),
        R([0.14, 0.86, 0.4], [45, -43], { p: 2.6, chest: 26, hip: 12, lean: 26, drop: 0.24 }),
        R([-0.17, 1.02, 0.26], [8, 28], { p: 3, chest: -12, hip: -6, drop: 0.05 }),
      ],
      // at a run: from trailing low behind, swept up through the front in a rising cut
      dash: [
        R([-0.3, 0.95, 0.02], [-160, -35], { p: 0 }),
        R([-0.32, 0.92, -0.12], [-170, -30], { p: 0.7, chest: -30, hip: -12, lean: 6 }),
        R([-0.32, 0.92, -0.13], [-172, -30], { p: 0.85, chest: -32, hip: -12, lean: 6 }),
        R([-0.3, 0.95, 0.1], [-100, -35], { p: 1, chest: -20, hip: -8, lean: 8, e: 'in' }),
        R([-0.08, 1.18, 0.48], [0, 10], { p: 1.5, chest: 8, hip: 4, lean: 10, drop: 0.06, e: 'lin' }),
        R([0.1, 1.5, 0.36], [50, 55], { p: 2, chest: 24, hip: 10, lean: 4, e: 'lin' }),
        R([0.14, 1.6, 0.2], [70, 70], { p: 2.35, chest: 30, hip: 12, e: 'out' }),
        R([-0.17, 1.02, 0.26], [8, 28], { p: 3, chest: -12, hip: -6, drop: 0.05 }),
      ],
      // in the air: up and straight down
      air: [
        R([-0.17, 1.1, 0.2], [8, 28], { p: 0 }),
        R([-0.1, 1.8, -0.04], [-172, 44], { p: 0.7, chest: -14, lean: -12, er: [-0.9, 0.3, 0.2] }),
        R([-0.1, 1.82, -0.06], [-175, 48], { p: 0.85, chest: -14, lean: -12, er: [-0.9, 0.3, 0.2] }),
        R([-0.08, 1.82, 0.12], [-176, 82], { p: 1, chest: -10, lean: -6, er: [-0.9, 0.3, 0.2], e: 'in' }),
        R([-0.06, 1.3, 0.44], [0, -4], { p: 1.5, lean: 14, e: 'lin' }),
        R([-0.05, 0.98, 0.44], [0, -40], { p: 2, lean: 26, e: 'lin' }),
        R([-0.05, 0.92, 0.42], [0, -50], { p: 2.4, lean: 24, e: 'out' }),
        R([-0.17, 1.02, 0.26], [8, 28], { p: 3 }),
      ],
    },
  },

  // two-handed axe or hammer: the right fist under the head, the left one gap m down the haft;
  // a wide, low stance (feet: how far each foot moves from where it stands, [x, z] m)
  hammer: {
    hands: 2, gap: 0.36, feet: { l: [0.09, 0.08], r: [-0.09, -0.04] },
    // the head hanging low in front, the haft slanting up across the body to the hips
    ready: R([-0.12, 0.96, 0.34], [-18, -36], { chest: -18, hip: -12, drop: 0.14, el: [0.6, -0.8, -0.2] }),
    // on the right shoulder, the head behind it
    carry: R([-0.2, 1.42, 0.16], [-168, 28], { chest: -8, er: [-0.6, -0.8, 0.2], el: [0.4, -0.9, 0] }),
    // the haft level across the chest, the head out to the right
    guard: R([-0.16, 1.32, 0.3], [-82, 14], { chest: -8, drop: 0.14, er: [-0.5, -0.9, 0], el: [0.5, -0.9, 0] }),
    blows: {
      // the sledgehammer blow: the head swung up and back until it hangs behind the right shoulder,
      // held there, then over the top and down across to the left, into the ground ahead
      a: [
        R([-0.12, 0.96, 0.34], [-18, -36], { p: 0, chest: -18, hip: -12, drop: 0.14 }),
        R([-0.26, 1.5, 0.02], [-150, 30], { p: 0.45, chest: -44, hip: -22, lean: -4, drop: 0.1, er: [-0.8, -0.2, -0.3], el: [0.3, -0.9, 0.3] }),
        R([-0.3, 1.62, -0.06], [-158, -12], { p: 0.7, chest: -52, hip: -26, lean: -10, drop: 0.08, er: [-0.8, 0.2, -0.3], el: [0.4, -0.8, 0.3] }),
        R([-0.3, 1.64, -0.08], [-160, -18], { p: 0.85, chest: -54, hip: -27, lean: -12, drop: 0.08, er: [-0.8, 0.2, -0.3], el: [0.4, -0.8, 0.3] }),
        R([-0.24, 1.76, 0.04], [-150, 66], { p: 1, chest: -40, hip: -20, lean: -6, drop: 0.1, er: [-0.8, 0.3, -0.1], el: [0.6, -0.6, 0.2], e: 'in' }),
        R([-0.06, 1.4, 0.46], [-2, 6], { p: 1.5, chest: -4, lean: 14, drop: 0.18, e: 'lin' }),
        R([0.04, 0.98, 0.5], [16, -30], { p: 2, chest: 16, hip: 8, lean: 30, drop: 0.3, e: 'lin' }),
        R([0.06, 0.8, 0.46], [22, -39], { p: 2.3, chest: 20, hip: 10, lean: 36, drop: 0.34, e: 'out' }),
        R([0.06, 0.82, 0.46], [22, -37], { p: 2.65, chest: 19, hip: 10, lean: 33, drop: 0.32 }),
        R([-0.12, 0.96, 0.34], [-18, -36], { p: 3, chest: -18, hip: -12, drop: 0.14 }),
      ],
      // back the other way, a level sweep round from the left, the whole body turning with it
      b: [
        R([0.06, 0.82, 0.46], [22, -37], { p: 0, chest: 19, hip: 10, lean: 33, drop: 0.32 }),
        R([0.22, 1.2, 0.04], [150, 4], { p: 0.6, chest: 56, hip: 28, drop: 0.14, el: [0.8, -0.6, -0.2] }),
        R([0.23, 1.21, 0.02], [156, 6], { p: 0.85, chest: 58, hip: 29, drop: 0.14, el: [0.8, -0.6, -0.2] }),
        R([0.2, 1.18, 0.22], [112, 2], { p: 1, chest: 44, hip: 22, drop: 0.16, e: 'in' }),
        R([-0.02, 1.14, 0.5], [4, -2], { p: 1.5, chest: 2, hip: 2, lean: 8, drop: 0.18, e: 'lin' }),
        R([-0.26, 1.12, 0.28], [-84, -6], { p: 2, chest: -48, hip: -24, lean: 8, drop: 0.2, e: 'lin' }),
        R([-0.3, 1.08, 0.06], [-130, -12], { p: 2.35, chest: -64, hip: -30, lean: 8, drop: 0.22, e: 'out' }),
        R([-0.28, 1.08, 0.08], [-126, -10], { p: 2.6, chest: -60, hip: -28, lean: 7, drop: 0.2 }),
        R([-0.12, 0.96, 0.34], [-18, -36], { p: 3, chest: -18, hip: -12, drop: 0.14 }),
      ],
      // the heavy blow: up behind the head, the body arched back, then straight down into the ground
      heavy: [
        R([-0.12, 0.96, 0.34], [-18, -36], { p: 0, chest: -18, hip: -12, drop: 0.14 }),
        R([-0.08, 1.8, -0.1], [-176, 10], { p: 0.6, chest: -10, hip: -6, lean: -16, drop: 0.06, er: [-0.9, 0.3, 0.1], el: [0.9, 0.3, 0.1] }),
        R([-0.08, 1.82, -0.14], [-178, -14], { p: 0.9, chest: -10, hip: -6, lean: -20, drop: 0.06, er: [-0.9, 0.3, 0.1], el: [0.9, 0.3, 0.1] }),
        R([-0.07, 1.9, 0.04], [-178, 70], { p: 1, chest: -9, lean: -12, drop: 0.07, er: [-0.9, 0.3, 0.1], el: [0.9, 0.3, 0.1], e: 'in' }),
        R([-0.04, 1.46, 0.5], [0, 10], { p: 1.5, chest: -2, lean: 18, drop: 0.22, e: 'lin' }),
        R([-0.03, 0.96, 0.56], [0, -30], { p: 2, lean: 38, drop: 0.36, e: 'lin' }),
        R([-0.03, 0.78, 0.52], [0, -40], { p: 2.25, lean: 42, drop: 0.4, e: 'out' }),
        R([-0.03, 0.8, 0.52], [0, -38], { p: 2.7, lean: 39, drop: 0.38 }),
        R([-0.12, 0.96, 0.34], [-18, -36], { p: 3, chest: -18, hip: -12, drop: 0.14 }),
      ],
      // at a run: off the shoulder in a level sweep from the right
      dash: [
        R([-0.2, 1.42, 0.16], [-168, 28], { p: 0, chest: -8 }),
        R([-0.26, 1.3, -0.02], [-150, 8], { p: 0.7, chest: -50, hip: -24, drop: 0.08, er: [-0.6, -0.8, -0.2] }),
        R([-0.27, 1.3, -0.04], [-154, 8], { p: 0.85, chest: -52, hip: -25, drop: 0.08, er: [-0.6, -0.8, -0.2] }),
        R([-0.22, 1.26, 0.18], [-110, 4], { p: 1, chest: -38, hip: -18, drop: 0.1, e: 'in' }),
        R([0.0, 1.22, 0.5], [-4, 0], { p: 1.5, lean: 10, drop: 0.14, e: 'lin' }),
        R([0.24, 1.2, 0.28], [84, -6], { p: 2, chest: 44, hip: 22, lean: 8, drop: 0.16, e: 'lin' }),
        R([0.28, 1.16, 0.08], [126, -10], { p: 2.35, chest: 56, hip: 27, lean: 6, drop: 0.16, e: 'out' }),
        R([-0.12, 0.96, 0.34], [-18, -36], { p: 3, chest: -18, hip: -12, drop: 0.14 }),
      ],
      // in the air: up behind the head and down
      air: [
        R([-0.06, 1.2, 0.3], [6, 38], { p: 0 }),
        R([-0.08, 1.82, -0.12], [-176, 10], { p: 0.75, chest: -10, lean: -14, er: [-0.9, 0.3, 0.1], el: [0.9, 0.3, 0.1] }),
        R([-0.08, 1.83, -0.14], [-177, 4], { p: 0.85, chest: -10, lean: -16, er: [-0.9, 0.3, 0.1], el: [0.9, 0.3, 0.1] }),
        R([-0.08, 1.88, -0.06], [-178, 40], { p: 1, lean: -12, er: [-0.9, 0.3, 0.1], el: [0.9, 0.3, 0.1], e: 'in' }),
        R([-0.04, 1.4, 0.48], [0, 6], { p: 1.5, lean: 14, e: 'lin' }),
        R([-0.03, 0.9, 0.5], [0, -50], { p: 2, lean: 30, e: 'lin' }),
        R([-0.03, 0.86, 0.48], [0, -56], { p: 2.4, lean: 28, e: 'out' }),
        R([-0.12, 0.96, 0.34], [-18, -36], { p: 3, chest: -18, hip: -12, drop: 0.14 }),
      ],
    },
  },
};

const D = Math.PI / 180;
const EASE = {
  in: (u) => u * u,
  out: (u) => 1 - (1 - u) * (1 - u),
  lin: (u) => u,
  io: (u) => u * u * (3 - 2 * u),
};

/** The unit vector of [yaw, pitch] degrees. */
export function aimOf([yaw, pitch]) {
  const cp = Math.cos(pitch * D);
  return [Math.sin(yaw * D) * cp, Math.sin(pitch * D), Math.cos(yaw * D) * cp];
}

function slerpDir(a, b, u) {
  const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const th = Math.acos(dot);
  if (th < 1e-4) return [...a];
  const s = Math.sin(th);
  if (s < 1e-4) { // opposite: through up
    const k = u < 0.5 ? u * 2 : (u - 0.5) * 2;
    return u < 0.5 ? slerpDir(a, [0, 1, 0], k) : slerpDir([0, 1, 0], b, k);
  }
  const w1 = Math.sin((1 - u) * th) / s; const w2 = Math.sin(u * th) / s;
  return [a[0] * w1 + b[0] * w2, a[1] * w1 + b[1] * w2, a[2] * w1 + b[2] * w2];
}

const NUM = ['hip', 'chest', 'lean', 'drop'];
/** A key as the solver takes it: g, a (unit vector), hip/chest/lean in radians, drop, er/el (or null). */
export function solved(k) {
  return { g: [...k.g], a: aimOf(k.a), hip: (k.hip || 0) * D, chest: (k.chest || 0) * D, lean: (k.lean || 0) * D, drop: k.drop || 0, er: k.er || null, el: k.el || null };
}

/** Between two solved keys (u 0..1). */
export function mix(A, B, u) {
  const o = { g: A.g.map((v, i) => v + (B.g[i] - v) * u), a: slerpDir(A.a, B.a, u), er: u < 0.5 ? A.er : B.er, el: u < 0.5 ? A.el : B.el };
  for (const k of NUM) o[k] = A[k] + (B[k] - A[k]) * u;
  return o;
}

const cache = new Map();
function keysOf(cls, blow) {
  const id = `${cls}.${blow}`;
  if (!cache.has(id)) {
    const keys = SWINGS[cls]?.blows[blow];
    cache.set(id, keys ? keys.map((k) => ({ p: k.p, e: k.e || 'io', s: solved(k) })) : null);
  }
  return cache.get(id);
}

/** '@sword.a' -> ['sword', 'a'], or null for a clip's name. */
export function swingName(anim) {
  if (typeof anim !== 'string' || anim[0] !== '@') return null;
  const [cls, blow] = anim.slice(1).split('.');
  return SWINGS[cls] ? [cls, blow] : null;
}

/** The blow '@class.blow' at p (0..3), or null if there is no such blow. */
export function swingAt(anim, p) {
  const n = swingName(anim); if (!n) return null;
  const keys = keysOf(n[0], n[1]); if (!keys) return null;
  if (p <= keys[0].p) return keys[0].s;
  for (let i = 1; i < keys.length; i++) {
    if (p <= keys[i].p) {
      const u = (p - keys[i - 1].p) / (keys[i].p - keys[i - 1].p);
      return mix(keys[i - 1].s, keys[i].s, EASE[keys[i].e](u));
    }
  }
  return keys[keys.length - 1].s;
}

/** A stance of a class ('ready', 'carry', 'guard'), solved; null if the class has none. */
export function stanceOf(cls, kind) {
  const id = `${cls}:${kind}`;
  if (!cache.has(id)) cache.set(id, SWINGS[cls]?.[kind] ? solved(SWINGS[cls][kind]) : null);
  return cache.get(id);
}

/** Where a phase of a blow is on the key scale: windup 0..1, active 1..2, recover 2..3. */
export const phaseP = (phase, u) => (phase === 'windup' ? 0 : phase === 'active' ? 1 : 2) + Math.max(0, Math.min(1, u ?? 0));
