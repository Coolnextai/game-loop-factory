// A take is an ordinary, offline asset. No network or character controller
// dependencies. Authoring tools and the renderer use the same source clock.
import { loadLibrary } from './clips.js';

const cache = new WeakMap();
export function motionClip(take, bones) {
  let clip = cache.get(take);
  if (clip && clip.bones === bones) return clip;
  if (take.format !== 'act-motion-1' || take.bones.length !== bones.length ||
    bones.some((b, i) => b.name !== take.bones[i])) throw Error('动作和人物的骨骼不一致');
  clip = loadLibrary({ bones, fps: take.fps, rotScale: 32767, posScale: 10000, rmScale: 1,
    clips: { take: { frames: take.frames, dur: take.dur, rot: take.rot, pel: take.pel, rm: '' } } }).clips.take;
  if (clip.q.length !== take.frames * bones.length * 4 || clip.p.length !== take.frames * 3) throw Error('动作帧不完整');
  clip.bones = bones;
  cache.set(take, clip);
  return clip;
}

export function motionTime(motion, t, duration) {
  const { from = 0, to = motion.take.dur } = motion;
  return from + (to - from) * Math.max(0, Math.min(1, t / duration));
}

const mix = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u);
function pointAt(take, points, time) {
  const frame = Math.min(take.frames - 1, Math.max(0, time * take.fps)), i = Math.floor(frame);
  return mix(points[i], points[Math.min(take.frames - 1, i + 1)], frame - i);
}

// Cumulative metres in the performer's local left/forward axes. Only the
// difference between samples becomes velocity. A blocked metre stays lost.
function pathAt(travel, motion, t, duration) {
  if (travel === 'root') return pointAt(motion.take, motion.take.path, motionTime(motion, t, duration));
  const i = travel.findIndex(k => k[0] > t);
  if (i < 1) return travel[i === 0 ? 0 : travel.length - 1].slice(1);
  const a = travel[i - 1], b = travel[i];
  return mix(a, b, (t - a[0]) / (b[0] - a[0])).slice(1);
}

export function motionDelta({ travel, motion }, start, end, duration, yaw) {
  const a = pathAt(travel, motion, start, duration), b = pathAt(travel, motion, end, duration);
  const x = b[0] - a[0], z = b[1] - a[1], c = Math.cos(yaw), s = Math.sin(yaw);
  return [x * c + z * s, z * c - x * s];
}

// Put the chosen landmarks on the body *after* physical movement, never at
// the position the clip would have reached in empty space.
export function contactSegment({ motion, contact }, time, feet, yaw) {
  const { take } = motion, c = Math.cos(yaw), s = Math.sin(yaw);
  return [contact.from, contact.to].map(name => {
    const [x, y, z] = pointAt(take, take.points[name], time);
    return [feet[0] + c * x + s * z, feet[1] + y, feet[2] + c * z - s * x];
  });
}

// Distance between a segment and a vertical capsule. The minimum is either
// opposite the shaft or nearest one of its two caps. Also handles a single
// moving landmark, and point targets such as a switch.
function touches([a, b], feet, radius, height, width) {
  const [x, y, z] = a.map((v, i) => v - feet[i]);
  const [dx, dy, dz] = b.map((v, i) => v - a[i]);
  const flat = dx * dx + dz * dz, dot = x * dx + z * dz;
  const cap = h => -(dot + (y - h) * dy) / (flat + dy * dy || 1);
  for (const t of [-dot / (flat || 1), cap(radius), cap(height - radius)]) {
    const u = Math.min(1, Math.max(0, t)), h = y + dy * u;
    if (Math.hypot(x + dx * u, z + dz * u, Math.max(0, radius - h, h - height + radius)) <= radius + width) return true;
  }
  return false;
}

export function sweptContact(segment, prev, width, feet, { radius = 0, height = 0 } = {}) {
  if (!prev) return touches(segment, feet, radius, height, width);
  const span = Math.max(...segment.map((p, j) => Math.hypot(...p.map((x, i) => x - prev[j][i]))));
  const n = Math.min(64, Math.max(1, Math.ceil(span / Math.max(.01, (width + radius) / 2))));
  for (let i = 1; i <= n; i++) {
    const at = i === n ? segment : segment.map((p, j) => mix(prev[j], p, i / n));
    if (touches(at, feet, radius, height, width)) return true;
  }
  return false;
}
