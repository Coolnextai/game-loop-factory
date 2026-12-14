// Writes src/act/assets/tree.gltf: a small low-poly tree made here (no outside art, no licence
// to worry about), the sample model for the whitebox's asset slot (props.js, docs/22 白模的基本原则).
// It is drawn at its own scale on purpose (2 units tall): the view fits any model to the prop's
// true size and pivot, so a model from anywhere works without being re-scaled by hand.
//   node scripts/make-sample-tree.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pos = []; const nrm = []; const col = [];
const tri = (a, b, c, color) => {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(...n) || 1; n = n.map((x) => x / l);
  for (const p of [a, b, c]) { pos.push(...p); nrm.push(...n); col.push(...color); }
};
// a ring-to-ring band (a cone when r1 is 0), sides around the y axis, wound outward
const band = (y0, r0, y1, r1, sides, color, twist = 0) => {
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2; const a1 = ((i + 1) / sides) * Math.PI * 2;
    const p = (r, y, a) => [Math.cos(a + twist) * r, y, Math.sin(a + twist) * r];
    const b0 = p(r0, y0, a0); const b1 = p(r0, y0, a1); const t0 = p(r1, y1, a0); const t1 = p(r1, y1, a1);
    tri(b0, t1, b1, color); if (r1 > 0) tri(b0, t0, t1, color);
  }
};
const disc = (y, r, sides, color, twist = 0) => { for (let i = 0; i < sides; i++) { const a0 = (i / sides) * Math.PI * 2 + twist; const a1 = ((i + 1) / sides) * Math.PI * 2 + twist; tri([0, y, 0], [Math.cos(a0) * r, y, Math.sin(a0) * r], [Math.cos(a1) * r, y, Math.sin(a1) * r], color); } };
const bark = [0.36, 0.25, 0.16]; const leaf = [[0.22, 0.42, 0.2], [0.27, 0.5, 0.23], [0.33, 0.58, 0.27]];
band(0, 0.09, 0.9, 0.06, 7, bark);
// three tiers of leaves, each a cone with its underside closed
[[0.55, 0.56, 1.25], [0.95, 0.45, 1.6], [1.3, 0.32, 2.0]].forEach(([y, r, top], i) => { band(y, r, top, 0, 8, leaf[i], i * 0.4); disc(y, r, 8, leaf[i].map((c) => c * 0.7), i * 0.4); });

const f32 = (a) => Buffer.from(new Float32Array(a).buffer);
const P = f32(pos); const N = f32(nrm); const C = f32(col);
const buf = Buffer.concat([P, N, C]);
const count = pos.length / 3;
const min = [0, 1, 2].map((k) => Math.min(...pos.filter((_, i) => i % 3 === k)));
const max = [0, 1, 2].map((k) => Math.max(...pos.filter((_, i) => i % 3 === k)));
const gltf = {
  asset: { version: '2.0', generator: 'game-loop-factory scripts/make-sample-tree.mjs' },
  scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'tree' }],
  meshes: [{ name: 'tree', primitives: [{ attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 }, material: 0 }] }],
  materials: [{ name: 'flat', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 } }],
  buffers: [{ byteLength: buf.length, uri: `data:application/octet-stream;base64,${buf.toString('base64')}` }],
  bufferViews: [P, N, C].map((b, i) => ({ buffer: 0, byteOffset: [0, P.length, P.length + N.length][i], byteLength: b.length, target: 34962 })),
  accessors: [
    { bufferView: 0, componentType: 5126, count, type: 'VEC3', min, max },
    { bufferView: 1, componentType: 5126, count, type: 'VEC3' },
    { bufferView: 2, componentType: 5126, count, type: 'VEC3' },
  ],
};
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'act', 'assets', 'tree.gltf');
fs.writeFileSync(out, `${JSON.stringify(gltf)}\n`);
console.log(`${out}: ${count / 3} triangles, bounds ${min.map((v) => v.toFixed(2))} .. ${max.map((v) => v.toFixed(2))}`);
