// The town alive (样板关 SQ.9, docs/22 §13 世界是活的; F1): people go round their day (the fisher mends his
// nets and goes to look at the sea, the porter carries crates to the quay), stop and turn when the hero comes
// up and talk where they are; gulls on the quay take off when the hero runs at them, with a cry a guard can
// hear; the town has enough things standing about to read as a town, places to hide among them. Played for real.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { buildLevel } from '../src/act/level.js';

await R.init();
const HARBOR = JSON.parse(fs.readFileSync('src/act/levels/harbor.json', 'utf8'));
const mod = (sc, id) => sc.mods.find((m) => m.id === id);
const where = (sc, id) => mod(sc, 'people').readout().where[id];
const away = (sc) => sc.ch.teleport([60, 0, -10], 0); // the hero off where nobody is

test('people go round their day: the porter carries to the quay and back, the fisher goes to look at the sea and back to his nets', () => {
  const sc = makeScene(R, HARBOR, { combat: false });
  away(sc); run(sc, 0.2);
  const seen = { porter: [], fisher: [] };
  for (let i = 0; i < 80; i++) { run(sc, 0.5); for (const id of Object.keys(seen)) seen[id].push(where(sc, id)); }
  const near = (list, x, z, doing) => list.some((w) => Math.hypot(w.at[0] - x, w.at[2] - z) < 0.5 && (!doing || w.doing === doing));
  assert.ok(near(seen.porter, 4, -71, 'work'), 'the porter worked on the quay');
  assert.ok(near(seen.porter, 12, -61, 'work'), 'and by the crates');
  assert.ok(seen.porter.some((w) => w.doing === 'walk'), 'walking between');
  assert.ok(near(seen.fisher, -20, -68), 'the fisher went to look at the sea');
  assert.ok(near(seen.fisher, -30, -62, 'work'), 'and mended his nets');
  // the ground under them: they walk on it, not in it or over it
  const L = buildLevel(HARBOR);
  for (const w of seen.porter) assert.ok(Math.abs(w.at[1] - (L.groundAt(w.at[0], w.at[2]) ?? 0)) < 0.05, 'on the ground');
});

test('the hero comes up to one on its rounds: it stops, turns to the hero, and talks there', () => {
  const sc = makeScene(R, HARBOR, { combat: false });
  away(sc); run(sc, 0.2);
  for (let i = 0; i < 40 && where(sc, 'porter').doing !== 'walk'; i++) run(sc, 0.25);
  const w = where(sc, 'porter');
  assert.equal(w.doing, 'walk', 'caught walking');
  sc.ch.teleport([w.at[0] + 1.6, w.at[1], w.at[2]], -Math.PI / 2);
  run(sc, 1);
  const a = where(sc, 'porter').at;
  run(sc, 2);
  const b = where(sc, 'porter');
  assert.ok(Math.hypot(a[0] - b.at[0], a[2] - b.at[2]) < 0.01 && b.doing === 'stand', 'it stopped for the hero');
  const tr = run(sc, 0.1, () => ({ talk: true }));
  assert.ok(tr.some((s) => (s.mods || []).some((e) => e.type === 'talk' && e.id === 'porter')), 'and talks');
  assert.match(mod(sc, 'people').readout().open.line, /搬完/);
});

test('gulls on the quay take off when the hero runs at them, with a cry; walking past further off they stay', () => {
  const sc = makeScene(R, HARBOR, { combat: false });
  const life = mod(sc, 'life');
  const f = life.flocks.find((x) => Math.hypot(x.at[0] + 6, x.at[2] + 71) < 0.5);
  sc.ch.teleport([f.at[0] + 9, f.at[1], f.at[2] + 2], -Math.PI / 2);
  run(sc, 0.3);
  const calm = run(sc, 2, () => ({ move: [0, 1], walk: true }));
  assert.ok(!f.up && !calm.some((s) => (s.mods || []).some((e) => e.type === 'gulls')), 'walking by six steps off: they stay');
  sc.ch.teleport([f.at[0] + 9, f.at[1], f.at[2]], -Math.PI / 2);
  run(sc, 0.2);
  const tr = run(sc, 2, () => ({ move: [-1, 0], sprint: true }));
  assert.ok(tr.some((s) => (s.mods || []).some((e) => e.type === 'gulls')), 'they went up');
  run(sc, 1.5);
  assert.ok(f.birds.some((b) => b.at[1] > f.at[1] + 2), 'up in the air');
  run(sc, 25);
  assert.ok(!f.up && f.birds.every((b) => Math.abs(b.at[1] - f.at[1]) < 0.2), 'and back down after a while');
});

test('a guard on watch hears the gulls go up and turns to look (a cry turns heads; a thrown stone is what draws them over)', () => {
  const spec = { name: 'quay', spawn: [0, 0, 0], killY: -20, pieces: [{ kind: 'box', at: [0, -1, 0], size: [80, 1, 80] }, { kind: 'gulls', at: [0, 0, 6] }, { kind: 'foe', id: 'g', type: 'skirmisher', at: [0, 0, 18], yaw: 0, watch: true }] };
  // the hero creeps up (too quiet for the guard twelve steps off); the gulls go up with a cry it does hear
  const sc = makeScene(R, spec, { combat: true, phase: 'night', at: [0, 0, 2], yaw: 0 });
  const g = sc.cb.foes[0];
  run(sc, 0.2);
  let up = false;
  for (let i = 0; i < 40 && !up; i++) up = run(sc, 0.1, () => ({ move: [0, 1], crouch: true })).some((s) => (s.mods || []).some((e) => e.type === 'gulls'));
  assert.ok(up, 'the gulls went up at the hero creeping close');
  run(sc, 0.4, () => ({ crouch: true }));
  assert.ok(g.sus > 0 && g.heard && Math.hypot(g.heard[0], g.heard[2] - 6) < 1.5, 'it heard the gulls where they rose');
  assert.equal(g.mind, 'look', 'it looks that way');
  const f = [Math.sin(g.ch.yaw), Math.cos(g.ch.yaw)];
  assert.ok(f[1] < -0.9, 'turned round toward the quay');
});

test('the town reads as a town: enough things standing about, each a kind of the catalogue, places to hide among them', () => {
  const L = buildLevel(HARBOR);
  const town = L.props.filter((p) => p.at[2] < -20 && p.at[2] > -80 && Math.abs(p.at[0]) < 50);
  assert.ok(town.length >= 45, `${town.length} things in the town`);
  const kinds = new Set(town.map((p) => p.kind));
  for (const k of ['bush', 'barrels', 'bench', 'nets', 'laundry', 'rowboat', 'flag', 'cart', 'gulls', 'fire', 'well', 'stall', 'crates', 'tree']) assert.ok(kinds.has(k), `a ${k}`);
  assert.ok(town.filter((p) => p.tags.includes('hide')).length >= 8, 'places to hide');
  const night = buildLevel(HARBOR, { phase: 'night' });
  assert.ok(night.props.filter((p) => p.tags.includes('hide') && p.at[2] > 5 && p.at[2] < 50).length >= 5, 'and on the way to the warehouses at night');
  assert.ok(L.spots.filter((s) => s.kind === 'person' && s.routine).length >= 5, 'people on their rounds');
});
