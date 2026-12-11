// The animation clips (src/act/anim/ual.json, from the Universal Animation
// Library 1 and 2 by Quaternius, CC0; built by scripts/act-anims.mjs): decoded
// once, then sampled into poses and blended. A pose is the local rotation of
// every bone (x, y, z, w) and the pelvis position, in the skeleton's own space
// (its root turns it Z-up to Y-up; the figure faces +z).
// Pure numbers: no three.js here, so the tests run it as they are.

function b64i16(s) {
  const bin = atob(s); const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Int16Array(u8.buffer);
}

/** The skeleton and the clips of ual.json, ready to sample. */
export function loadLibrary(data) {
  const B = data.bones.length;
  const clips = {};
  for (const [name, c] of Object.entries(data.clips)) {
    const r = b64i16(c.rot); const q = new Float32Array(r.length);
    for (let i = 0; i < r.length; i += 4) {
      const x = r[i] / data.rotScale; const y = r[i + 1] / data.rotScale; const z = r[i + 2] / data.rotScale; const w = r[i + 3] / data.rotScale;
      const l = Math.hypot(x, y, z, w) || 1;
      q[i] = x / l; q[i + 1] = y / l; q[i + 2] = z / l; q[i + 3] = w / l;
    }
    const pi = b64i16(c.pel); const p = Float32Array.from(pi, (v) => v / data.posScale);
    const ri = b64i16(c.rm); const rm = Float32Array.from(ri, (v) => v / data.rmScale);
    clips[name] = { name, frames: c.frames, dur: c.dur, fps: data.fps, q, p, rm, travel: c.travel, strike: c.strike || null, foot: c.foot ?? 0 };
  }
  const index = Object.fromEntries(data.bones.map((b, i) => [b.name, i]));
  return { bones: data.bones, clips, B, index, source: data.source };
}

export function newPose(B) { return { q: new Float32Array(B * 4), p: new Float32Array(3) }; }

export function copyPose(out, a) { out.q.set(a.q); out.p.set(a.p); return out; }

/** The skeleton's own rest pose. */
export function restPose(lib, out = newPose(lib.B)) {
  lib.bones.forEach((b, i) => out.q.set(b.r, i * 4));
  out.p.set(lib.bones[lib.index.pelvis].t);
  return out;
}

function nlerpInto(out, o, a, ao, b, bo, u) {
  let bx = b[bo]; let by = b[bo + 1]; let bz = b[bo + 2]; let bw = b[bo + 3];
  if (a[ao] * bx + a[ao + 1] * by + a[ao + 2] * bz + a[ao + 3] * bw < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; }
  const x = a[ao] + (bx - a[ao]) * u; const y = a[ao + 1] + (by - a[ao + 1]) * u;
  const z = a[ao + 2] + (bz - a[ao + 2]) * u; const w = a[ao + 3] + (bw - a[ao + 3]) * u;
  const l = Math.hypot(x, y, z, w) || 1;
  out[o] = x / l; out[o + 1] = y / l; out[o + 2] = z / l; out[o + 3] = w / l;
}

/** Clip `clip` at time t (seconds) into out; loop wraps, otherwise t is held at the ends. */
export function sample(clip, t, out, loop = false) {
  const last = clip.frames - 1;
  let f;
  if (loop) { const d = clip.dur || 1e-6; f = (((t % d) + d) % d) * clip.fps; } else f = Math.max(0, Math.min(clip.dur, t)) * clip.fps;
  f = Math.min(f, last);
  const i = Math.floor(f); const j = Math.min(last, i + 1); const u = f - i;
  const n = clip.q.length / clip.frames;
  for (let k = 0; k < n; k += 4) nlerpInto(out.q, k, clip.q, i * n + k, clip.q, j * n + k, u);
  for (let c = 0; c < 3; c++) out.p[c] = clip.p[i * 3 + c] + (clip.p[j * 3 + c] - clip.p[i * 3 + c]) * u;
  return out;
}

/** out = a toward b by w (per bone w times mask[bone] when a mask is given; the pelvis by w). */
export function blend(out, a, b, w, mask = null) {
  const n = a.q.length;
  for (let k = 0, i = 0; k < n; k += 4, i++) {
    const u = mask ? w * mask[i] : w;
    if (u <= 0) { if (out !== a) for (let c = 0; c < 4; c++) out.q[k + c] = a.q[k + c]; } else if (u >= 1) { if (out !== b) for (let c = 0; c < 4; c++) out.q[k + c] = b.q[k + c]; } else nlerpInto(out.q, k, a.q, k, b.q, k, u);
  }
  const pw = mask ? w * mask[1] : w;
  for (let c = 0; c < 3; c++) out.p[c] = a.p[c] + (b.p[c] - a.p[c]) * pw;
  return out;
}

/** A mask over the bones: 1 on `names` and everything under them, 0 elsewhere. */
export function maskOf(lib, names) {
  const m = new Float32Array(lib.B);
  const on = new Set(names.map((n) => lib.index[n]));
  lib.bones.forEach((b, i) => { if (on.has(i) || (b.parent >= 0 && m[b.parent] === 1)) m[i] = 1; });
  return m;
}
