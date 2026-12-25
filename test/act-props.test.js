// The whitebox standard (src/act/props.js, docs/22, plan SQ.7; F1): every thing standing in a level is a
// kind in a catalogue with a size in metres, its pivot at the middle of its foot on the ground, parts that
// say what they are for (a colour each), named sockets, and a slot for a real model. Walked for real:
// the hero walks into a bush (a volume, drawn, not solid) and not through a rock; a ray goes through the
// bush. The sample tree model in the asset list fits the tree's size exactly, so swapping it changes nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { buildLevel } from '../src/act/level.js';
import { PROPS, FN, propParts, assetFor, fitModel, surfaceAt } from '../src/act/props.js';

await R.init();

test('every kind in the catalogue builds: its parts stand inside its size, on the ground at its pivot, each saying what it is for', () => {
  for (const kind of Object.keys(PROPS)) {
    const { pieces, prop } = propParts({ kind, at: [10, 0, -4] }, () => 2);
    assert.ok(pieces.length > 0 || prop.tags.includes('ambient'), kind);
    assert.deepEqual(prop.at, [10, 2, -4], `${kind}: pivot on the ground`);
    const [w, h, d] = prop.size;
    for (const q of pieces) {
      assert.ok(FN[q.fn], `${kind}/${q.id}: a known use (${q.fn})`);
      const half = q.kind === 'box' ? [q.size[0] / 2, q.size[2] / 2] : [q.r, q.r];
      const top = q.at[1] + (q.kind === 'box' ? q.size[1] : q.h);
      assert.ok(q.at[1] >= 2 - 0.6 && top <= 2 + h + 0.05, `${kind}/${q.id}: within its height (a foot may sink into the ground, never float)`);
      assert.ok(Math.abs(q.at[0] - 10) + Math.min(...half) <= Math.max(w, d) / 2 + 0.6, `${kind}/${q.id}: within its foot (x)`);
      assert.ok(Math.abs(q.at[2] + 4) + Math.min(...half) <= Math.max(w, d) / 2 + 0.6, `${kind}/${q.id}: within its foot (z)`);
    }
    for (const [name, s] of Object.entries(prop.sockets)) assert.ok(s.length === 3 && s.every(Number.isFinite), `${kind}: socket ${name}`);
  }
});

test('a tree: a trunk and a crown, a hook point and a perch at the top; turned with its yaw', () => {
  const { pieces, prop } = propParts({ kind: 'tree', id: 't', at: [0, 0, 0], yaw: 90 });
  assert.deepEqual(pieces.map((q) => q.fn).sort(), ['foliage', 'foliage', 'wall']);
  assert.ok(prop.sockets.hook && prop.sockets.perch);
  assert.ok(prop.sockets.hook[1] > prop.size[1] * 0.8, 'the hook point high in the crown');
  assert.ok(prop.tags.includes('hook'));
});

const YARD = {
  name: 'yard', spawn: [0, 0, -6],
  pieces: [
    { kind: 'box', id: 'floor', at: [0, -1, 0], size: [30, 1, 30], tag: 'ground' },
    { kind: 'bush', id: 'bush', at: [0, 0, 0] },
    { kind: 'rock', id: 'rock', at: [6, 0, 0] },
    { kind: 'barrels', id: 'brl', at: [-6, 0, 0] },
  ],
};
const walk = (x, z) => (t, ch) => { const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz); return d < 0.2 ? {} : { move: [dx / d, dz / d], walk: true }; };

test('a bush is a volume: drawn, the hero walks into it and a ray goes through; a rock is solid', () => {
  const lv = buildLevel(YARD);
  assert.ok(lv.ghosts.some((g) => g.prop === 'bush'), 'the bush is a ghost');
  assert.ok(!lv.solids.some((g) => g.prop === 'bush'), 'not a solid');
  assert.ok(lv.solids.some((g) => g.prop === 'rock'), 'the rock is');
  assert.ok(lv.props.find((p) => p.id === 'bush').tags.includes('hide'));
  const sc = makeScene(R, YARD);
  run(sc, 0.3);
  for (let t = 0; t < 5; t += 1 / 60) run(sc, 1 / 60, walk(0, 0));
  assert.ok(Math.hypot(sc.ch.feet[0], sc.ch.feet[2]) < 0.5, `in the bush (${sc.ch.feet.map((v) => v.toFixed(2))})`);
  const hit = sc.phys.ray([0, 0.8, -3], [0, 0, 1], 6);
  assert.equal(hit, null, 'nothing stops sight through the bush');
  const sc2 = makeScene(R, YARD, { at: [6, 0, -5] });
  run(sc2, 0.3);
  for (let t = 0; t < 5; t += 1 / 60) run(sc2, 1 / 60, walk(6, 0));
  assert.ok(sc2.ch.feet[2] < -0.4, `stopped at the rock (${sc2.ch.feet[2].toFixed(2)})`);
});

test('what a foot is on: wood on a pier, sand by the sea, ankle-deep water', () => {
  const H = buildLevel({ name: 'h', spawn: [0, 0, 0], pieces: [{ kind: 'box', id: 'pier', at: [0, 0, 0], size: [4, 1, 10], fn: 'wood', surface: 'wood' }] });
  assert.equal(H.solids.find((s) => s.id === 'pier').surface, 'wood');
  assert.equal(surfaceAt(H, [0, 1, 0], { tag: 'solid', surface: 'wood' }), 'wood');
  assert.equal(surfaceAt(H, [0, 1, 0], { tag: 'solid' }), 'stone');
  const W = { waters: [{ min: [-5, -1, -5], max: [5, 0.5, 5] }] };
  assert.equal(surfaceAt(W, [0, 0, 0], null), 'shallow');
  const T = { terrains: [{ paintAt: () => ({ stone: 0, path: 0 }) }] };
  assert.equal(surfaceAt(T, [0, 0.4, 0], { tag: 'ground', normal: [0, 1, 0] }), 'sand');
  assert.equal(surfaceAt(T, [0, 4, 0], { tag: 'ground', normal: [0, 1, 0] }), 'grass');
});

test('a model for a kind comes from the asset list and is fitted to its size and pivot', () => {
  const fit = fitModel({ min: [-1, 0.5, -2], max: [1, 2.5, 2] }, [4, 6, 2]);
  assert.deepEqual(fit.scale, [2, 3, 0.5]);
  // the model's lowest point lands on the ground, its foot's middle on the pivot
  assert.deepEqual([-1 * 2 + fit.offset[0], 0.5 * 3 + fit.offset[1], -2 * 0.5 + fit.offset[2]], [-2, 0, -1]);
  const keep = fitModel({ min: [0, 0, 0], max: [1, 2, 1] }, [4, 6, 4], 'height');
  assert.deepEqual(keep.scale, [3, 3, 3]);
  const tree = propParts({ kind: 'tree', at: [3, 0, 3], yaw: 30 }).prop;
  assert.equal(assetFor({}, tree), null, 'not in the list: the whitebox');
  assert.equal(assetFor({ tree: { model: 'assets/x.glb', yaw: 10 } }, tree).yaw, 40);
});

test('the sample tree in the asset list: a real glTF file, fitted it is exactly the tree, so collision and play stay', () => {
  const manifest = JSON.parse(fs.readFileSync('src/act/assets/manifest.json', 'utf8'));
  assert.ok(manifest.tree?.model);
  const gltf = JSON.parse(fs.readFileSync(`src/act/${manifest.tree.model}`, 'utf8'));
  const pos = gltf.accessors[gltf.meshes[0].primitives[0].attributes.POSITION];
  assert.ok(pos.min && pos.max, 'its bounds are in the file');
  const tree = propParts({ kind: 'tree', at: [0, 0, 0] }).prop;
  const { scale, offset } = fitModel({ min: pos.min, max: pos.max }, tree.size, manifest.tree.fit);
  const lo = [0, 1, 2].map((i) => pos.min[i] * scale[i] + offset[i]);
  const hi = [0, 1, 2].map((i) => pos.max[i] * scale[i] + offset[i]);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(hi[i] - lo[i] - tree.size[i]) < 1e-6, `axis ${i}: the tree's size`);
  assert.ok(Math.abs(lo[1]) < 1e-6 && Math.abs(lo[0] + hi[0]) < 1e-6 && Math.abs(lo[2] + hi[2]) < 1e-6, 'on the pivot');
});
