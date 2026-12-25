// Every drawing grows its own trees, and all of them stand in the same place: the crown the
// whitebox gives a tree (props.js CROWN) is solid, it stops arrows and carries a climber.
// hug() eases any model into that outline, so what is seen is what is hit. It works on
// a drawing's trees, a theme's own and any added later.
import * as T from 'three';
import { CROWN } from './props.js';

// A tree model is one metre high and is drawn 1.26 times its footprint wide (artkit.js).
export const SPREAD = 1.26;
export const crownAt = y => (CROWN.find(([a, b]) => y >= a && y <= b) || (y < CROWN[0][0] ? CROWN[0] : CROWN.at(-1)))[2] / SPREAD;

/** A model's points and normals in its own metres, whatever packing it came in. */
export function baked(mesh) {
  mesh.updateWorldMatrix?.(true, false);
  const world = mesh.matrixWorld || new T.Matrix4(), g = new T.BufferGeometry(), v = new T.Vector3(), turn = new T.Matrix3().getNormalMatrix(world);
  for (const name of ['position', 'normal', 'color']) {
    const a = mesh.geometry.attributes[name]; if (!a) continue;
    const out = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i);
      if (name === 'position') v.applyMatrix4(world); else if (name === 'normal') v.applyMatrix3(turn).normalize();
      v.toArray(out, i * 3);
    }
    g.setAttribute(name, new T.BufferAttribute(out, 3));
  }
  return g.setIndex(mesh.geometry.index ? [...mesh.geometry.index.array] : null);
}

const BANDS = 10;
/** Eases a tree's crown into the solid one, in place. `follow` 0 only scales it, 1 follows the outline exactly. */
export function hug(g, follow = .75) {
  const p = g.attributes.position, m = g.attributes.normal, n = new T.Vector3(), n1 = new T.Vector3(), wide = i => Math.hypot(p.getX(i), p.getZ(i));
  // The crown starts where the model first spreads. Roots and a flared trunk are below it.
  let lo = 9, hi = 0;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); hi = Math.max(hi, y); if (y > .22 && wide(i) > .17) lo = Math.min(lo, y); }
  if (!(hi > lo)) return g;
  const at = y => (y - lo) / (hi - lo) * BANDS - .5, rows = Array.from({ length: BANDS }, () => [.02]);
  // Measured over the faces, not the points: a plain model and a fine one of the same shape give the same answer.
  const ix = g.index?.array, corners = ix ? ix.length : p.count, A = new T.Vector3(), B = new T.Vector3(), C = new T.Vector3(), q = new T.Vector3();
  for (let c = 0; c < corners; c += 3) {
    [A, B, C].forEach((v, k) => v.fromBufferAttribute(p, ix ? ix[c + k] : c + k));
    const n = Math.min(24, 1 + Math.ceil(Math.sqrt(q.subVectors(B, A).cross(n1.subVectors(C, A)).length() / 2) * 30));
    for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) {
      q.copy(A).multiplyScalar(n - i - j).addScaledVector(B, i).addScaledVector(C, j).divideScalar(n);
      if (q.y >= lo) rows[Math.max(0, Math.min(BANDS - 1, Math.round(at(q.y))))].push(Math.hypot(q.x, q.z));
    }
  }
  // Where most of the leaves end, not the one longest twig: a few tips may stand out of the solid.
  const reach = rows.map(r => r.sort((a, b) => a - b)[Math.floor((r.length - 1) * .9)]);
  // A shallow crown (a palm) is not dragged down over its whole trunk: it would become another kind of tree.
  const high = CROWN.at(-1)[1], low = Math.max(CROWN[0][0], high - (hi - lo) / hi * 1.4), widest = Math.max(...reach), full = Math.max(...CROWN.map(c => c[2])) / SPREAD * 1.03;
  const scale = reach.map((r, b) => {
    const y = low + (b + .5) / BANDS * (high - low);
    return T.MathUtils.lerp(full / widest, crownAt(y) * 1.03 / Math.max(r, widest * .3), follow);
  });
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < lo) { p.setY(i, y / lo * low); continue; }
    const f = Math.max(0, Math.min(BANDS - 1, at(y))), b = Math.min(BANDS - 2, Math.floor(f)), k = T.MathUtils.lerp(scale[b], scale[b + 1], f - b);
    // Boughs leave the trunk without a step.
    const ease = T.MathUtils.lerp(1, k, T.MathUtils.smoothstep(wide(i), .03, .12));
    // Keep the author's shading: a soft clump stays soft, a cut slab stays cut.
    if (m) { n.fromBufferAttribute(m, i); n.set(n.x / ease, n.y * (hi - lo) / (high - low), n.z / ease).normalize(); m.setXYZ(i, n.x, n.y, n.z); }
    p.setXYZ(i, p.getX(i) * ease, low + (y - lo) / (hi - lo) * (high - low), p.getZ(i) * ease);
  }
  p.needsUpdate = true; if (m) m.needsUpdate = true; else g.computeVertexNormals(); g.boundingBox = g.boundingSphere = null;
  return g;
}

/** The same tree for the treeline: nearby points are merged, so the outline and colours stay and most faces go. */
export function coarse(g, cell = .14) {
  const src = g.index ? g.toNonIndexed() : g, p = src.attributes.position, c = src.attributes.color, sum = new Map(), keys = [];
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v / cell)).join();
    const s = sum.get(key) || [0, 0, 0, 0]; keys.push(key);
    s[0] += p.getX(i); s[1] += p.getY(i); s[2] += p.getZ(i); s[3]++; sum.set(key, s);
  }
  const pos = [], col = [], seen = new Set();
  for (let i = 0; i < p.count; i += 3) {
    const k = [keys[i], keys[i + 1], keys[i + 2]];
    if (k[0] === k[1] || k[1] === k[2] || k[0] === k[2]) continue;
    const id = [...k].sort().join('|'); if (seen.has(id)) continue; seen.add(id);
    for (let j = 0; j < 3; j++) { const s = sum.get(k[j]); pos.push(s[0] / s[3], s[1] / s[3], s[2] / s[3]); if (c) col.push(c.getX(i + j), c.getY(i + j), c.getZ(i + j)); }
  }
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  if (c) out.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  out.computeVertexNormals();
  return out;
}
