// Writes src/act/assets/dog.gltf: a small sample dog made here (no outside art, no licence to worry about),
// to show the character slot working end to end (charmodel.js, kinds.js, 样板关 SQ.10): its own parts, its own
// clips (Idle, Walk, Run, Sniff, Bark), drawn at its own size (1 unit at the back) on purpose: the view scales
// any model to the height the asset list gives, and plays its clips by the role's states. A real dog model
// goes in the same way: drop the file in assets/ and write its line in manifest.json.
//   node scripts/make-sample-dog.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// one box (unit cube, flat normals), coloured by each node's material
const pos = []; const nrm = [];
const faces = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]];
for (const [n, u, v] of faces) {
  const c = n.map((x) => x * 0.5); const p = (a, b) => c.map((x, i) => x + u[i] * a * 0.5 + v[i] * b * 0.5);
  for (const q of [p(-1, -1), p(1, -1), p(1, 1), p(-1, -1), p(1, 1), p(-1, 1)]) { pos.push(...q); nrm.push(...n); }
}
const f32 = (a) => Buffer.from(new Float32Array(a).buffer);
const bufs = [f32(pos), f32(nrm)];
const views = []; const accessors = []; let off = 0;
const addView = (b, target) => { views.push({ buffer: 0, byteOffset: off, byteLength: b.length, ...(target ? { target } : {}) }); off += b.length; bufs.length > views.length - 1 || bufs.push(b); return views.length - 1; };
// the box's two arrays
addView(bufs[0], 34962); addView(bufs[1], 34962);
accessors.push({ bufferView: 0, componentType: 5126, count: pos.length / 3, type: 'VEC3', min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] });
accessors.push({ bufferView: 1, componentType: 5126, count: pos.length / 3, type: 'VEC3' });
const mats = [['coat', [0.6, 0.42, 0.27]], ['pale', [0.85, 0.82, 0.76]], ['dark', [0.2, 0.2, 0.22]]];
const materials = mats.map(([name, c]) => ({ name, pbrMetallicRoughness: { baseColorFactor: [...c, 1], metallicFactor: 0, roughnessFactor: 1 } }));
const meshes = mats.map(([name], i) => ({ name, primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, material: i }] }));

// the parts: a joint node (it turns) holding a box node (it is scaled)
const nodes = [];
const node = (name, t, children = []) => { nodes.push({ name, translation: t, children }); return nodes.length - 1; };
const part = (name, size, at, mat) => { nodes.push({ name, mesh: mat, scale: size, translation: at }); return nodes.length - 1; };
const H = 0.58; // the legs' tops
const leg = (name, x, z) => {
  const shin = node(`${name}_knee`, [0, -0.3, 0], [part(`${name}_shin`, [0.08, 0.3, 0.08], [0, -0.15, 0], 1), part(`${name}_paw`, [0.1, 0.04, 0.13], [0, -0.29, 0.02], 2)]);
  return node(name, [x, -0.03, z], [part(`${name}_thigh`, [0.1, 0.3, 0.1], [0, -0.15, 0], 1), shin]);
};
const legs = [leg('leg_lf', 0.1, 0.3), leg('leg_rf', -0.1, 0.3), leg('leg_lh', 0.1, -0.3), leg('leg_rh', -0.1, -0.3)];
const jaw = node('jaw', [0, -0.07, 0.17], [part('jaw_box', [0.1, 0.035, 0.16], [0, 0, 0.08], 1)]);
const head = node('head', [0, 0.05, 0.22], [part('skull', [0.19, 0.18, 0.22], [0, 0.02, 0.1], 0), part('snout', [0.11, 0.09, 0.15], [0, -0.02, 0.26], 0),
  part('nose', [0.05, 0.04, 0.03], [0, 0, 0.34], 2), part('ear_l', [0.05, 0.1, 0.03], [0.07, 0.14, 0.05], 2), part('ear_r', [0.05, 0.1, 0.03], [-0.07, 0.14, 0.05], 2), jaw]);
const neck = node('neck', [0, 0.1, 0.36], [part('neck_box', [0.12, 0.12, 0.24], [0, 0, 0.11], 1), head]);
const tail = node('tail', [0, 0.12, -0.4], [part('tail_box', [0.05, 0.05, 0.38], [0, 0, -0.19], 0)]);
const body = node('body', [0, H, 0], [part('torso', [0.26, 0.28, 0.8], [0, 0.04, 0], 0), neck, tail, ...legs]);
const root = node('dog', [0, 0, 0], [body]);

// the clips: rotations about x (legs, neck, jaw) and y (tail) as keyframes
const qx = (a) => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
const qy = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
const animations = [];
const clip = (name, len, tracks) => {
  const channels = []; const samplers = [];
  for (const [n, path2, fn] of tracks) {
    const steps = 16; const times = []; const vals = [];
    for (let i = 0; i <= steps; i++) { const t = (i / steps) * len; times.push(t); vals.push(...fn(i / steps)); }
    const ti = accessors.length; accessors.push({ bufferView: addView(f32(times)), componentType: 5126, count: times.length, type: 'SCALAR', min: [0], max: [len] });
    const vi = accessors.length; accessors.push({ bufferView: addView(f32(vals)), componentType: 5126, count: times.length, type: path2 === 'rotation' ? 'VEC4' : 'VEC3' });
    samplers.push({ input: ti, output: vi, interpolation: 'LINEAR' });
    channels.push({ sampler: samplers.length - 1, target: { node: n, path: path2 } });
  }
  animations.push({ name, channels, samplers });
};
const T = Math.PI * 2;
const gait = (len, swing, off) => legs.map((l, i) => [l, 'rotation', (u) => qx(-swing * Math.sin(T * (u + off[i])))]);
clip('Idle', 2, [[tail, 'rotation', (u) => qy(0.5 * Math.sin(T * u * 6))], [neck, 'rotation', (u) => qx(-0.35 - 0.04 * Math.sin(T * u))]]);
clip('Walk', 0.9, [...gait(0.9, 0.35, [0.25, 0.75, 0, 0.5]), [neck, 'rotation', () => qx(-0.3)]]);
clip('Run', 0.45, [...gait(0.45, 0.7, [0, 0.12, 0.55, 0.65]), [body, 'rotation', (u) => qx(-0.12 * Math.sin(T * u))], [neck, 'rotation', () => qx(-0.15)]]);
clip('Sniff', 1, [[neck, 'rotation', (u) => qx(0.9 - 0.06 * Math.sin(T * u * 7))], [tail, 'rotation', (u) => qy(0.25 * Math.sin(T * u * 2))]]);
clip('Bark', 0.36, [[neck, 'rotation', (u) => qx(-0.7 - 0.15 * Math.sin(Math.PI * Math.min(1, u / 0.35)))], [jaw, 'rotation', (u) => qx(u < 0.35 ? 0.6 * Math.sin(Math.PI * u / 0.35) : 0)]]);

const buf = Buffer.concat(bufs);
const gltf = {
  asset: { version: '2.0', generator: 'game-loop-factory scripts/make-sample-dog.mjs' },
  scene: 0, scenes: [{ nodes: [root] }], nodes, meshes, materials, animations,
  buffers: [{ byteLength: buf.length, uri: `data:application/octet-stream;base64,${buf.toString('base64')}` }],
  bufferViews: views, accessors,
};
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'act', 'assets', 'dog.gltf');
fs.writeFileSync(out, `${JSON.stringify(gltf)}\n`);
console.log(`${out}: ${nodes.length} nodes, clips ${animations.map((a) => a.name).join(' ')}`);
