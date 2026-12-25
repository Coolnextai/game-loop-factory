// A drawing may give a thing any look inside the solid the whitebox gives it. It never moves the solid or a rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import R from '@dimforge/rapier3d-compat';
import { daybreak } from '../scripts/daybreak.mjs';
import { makeScene, run } from '../src/act/sim.js';
import { buildLevel } from '../src/act/level.js';
import { createNav, navProfile, trianglesOf } from '../src/act/nav.js';
import { MOVE } from '../src/act/controller.js';
import { DRAWINGS } from '../src/act/direction.js';
import { GROUNDS, TALLEST, groundOf, groundPaint } from '../src/act/ground-paint.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { partsOf } from '../src/act/artkit.js';
import { baked, coarse, hug } from '../src/act/crown.js';
import { checkCrown, crownFit } from '../scripts/crown-check.mjs';
import { skylight } from '../src/act/light-field.js';
import { digest } from '../scripts/review-receipt.mjs';
await R.init();
const source = name => readFile(new URL('../src/act/' + name, import.meta.url), 'utf8');

test('the same fight plays out in every drawing', () => {
  const play = artStyle => {
    const spec = daybreak(); spec.parts = { ...spec.parts, artStyle };
    const sc = makeScene(R, spec, { combat: true });
    run(sc, 3, t => ({ forward: t > .4 && t < 2, jump: t > 1 && t < 1.05, attack: t % .6 < .03 }));
    const seen = digest(JSON.stringify([sc.ch.feet, sc.ch.yaw, sc.cb.foes?.map(f => [f.id, f.hp, f.ch?.feet]), sc.world.state, sc.level.solids.length]));
    sc.cb.nav.dispose(); sc.phys.world.free(); return seen;
  };
  assert.equal(new Set(DRAWINGS.map(d => play(d.id))).size, 1);
});

test('no rule can ask which drawing is on', async () => {
  const rules = ['sim.js', 'combat.js', 'controller.js', 'level.js', 'nav.js', 'terrain.js', 'world.js', 'spawns.js', 'behave.js',
    ...(await readdir(new URL('../src/act/mods/', import.meta.url))).filter(f => f.endsWith('.js')).map(f => 'mods/' + f)];
  for (const file of rules) {
    const src = await source(file).catch(() => '');
    assert.doesNotMatch(src, /artStyle|dataset\.draw|drawingOf|\bPAINTS\b|from '[./]*(direction|art-set|lighting|light|drawing|ground-paint|artkit)\.js'/, file);
  }
});

test('every tree fills the one solid crown, whoever drew it, and the check refuses one that does not', async () => {
  const load = async name => partsOf((await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(await readFile(new URL('../src/act/assets/' + name + '.glb', import.meta.url))).buffer, '')).scene);
  const looks = new Set();
  for (const { id } of DRAWINGS.slice(1)) {
    const kit = await load('drawing-' + id);
    for (const name of ['broadleaf', 'maple']) checkCrown(baked(kit[name]), id + ' ' + name);
    looks.add(digest([...baked(kit.broadleaf).attributes.position.array].map(v => v.toFixed(3)).join()));
  }
  assert.equal(looks.size, DRAWINGS.length - 1, 'each drawing grows its own');
  // The undrawn valley uses its theme's tree, eased into the crown when it loads (view.js).
  const own = baked((await load('expedition')).broadleaf);
  assert.throws(() => checkCrown(own, '原样'), /对不上/);
  checkCrown(hug(own), '贴合后');
  // So do the shore's palm and the moonlit fir, which stay in every drawing. 
  const shore = crownFit(hug(baked((await load('coast')).broadleaf))), moon = crownFit(hug(baked((await load('lunar')).broadleaf)));
  assert.ok(shore.air < .2 && shore.leaf < .1, JSON.stringify(shore)); assert.ok(moon.air < .2 && moon.leaf < .1, JSON.stringify(moon));
  // However a model shares its points, it is eased the same way.
  const loose = baked((await load('coast')).broadleaf); assert.ok(Math.abs(crownFit(hug(loose.toNonIndexed())).air - shore.air) < .01);
  const far = coarse(own); assert.ok(far.attributes.position.count / 3 < (own.index?.count || own.attributes.position.count) / 3 * .5);
  far.computeBoundingBox(); assert.ok(Math.abs(far.boundingBox.max.y - 1) < .08);
});

test('the crown carries a climber, stops an arrow where leaves are and lets one past where they are not', () => {
  const lv = { name: 'g', spawn: [0, 0, -8], pieces: [{ kind: 'box', id: 'floor', at: [0, -1, 0], size: [40, 1, 40], tag: 'ground' }, { kind: 'tree', id: 't', at: [0, 0, 0], h: 6 }] };
  const sc = makeScene(R, lv, { at: [0, 6.6, 0] });
  run(sc, 1); assert.ok(Math.abs(sc.ch.feet[1] - 6) < .1 && sc.ch.grounded !== false, 'stands on top: ' + sc.ch.feet);
  const hit = (from, dir) => sc.phys.ray(from, dir, 12);
  assert.ok(hit([0, 4, -6], [0, 0, 1])); assert.ok(hit([1.4, 4, -6], [0, 0, 1]));
  assert.equal(hit([1.65, 4, -6], [0, 0, 1]), null, 'past the round side'); assert.equal(hit([1.3, 5.6, -6], [0, 0, 1]), null, 'over the shoulder');
  assert.equal(hit([1, 1, -6], [0, 0, 1]), null, 'under the crown'); assert.ok(hit([0, 1, -6], [0, 0, 1]), 'the trunk');
  sc.phys.world.free();
});

test('a drawing covers the ground its own way, but a road, laid stone and a cliff stay where the level puts them', () => {
  const ids = [...DRAWINGS.map(d => d.id), 'nobody', undefined], code = id => groundPaint(groundOf(id));
  // These four lines decide what is road, stone and cliff. They sit outside every #if.
  for (const id of ids) {
    let depth = 0; const shared = code(id).split('\n').filter(l => { const t = l.trim(); if (/^#if/.test(t)) depth++; const keep = !depth; if (/^#endif/.test(t)) depth--; return keep; }).join('\n');
    for (const line of ['float edge=worn.x+', 'g.road=cut(.5,edge,w)', 'if(worn.y>.02)', 'g.steep=cut(.32,']) assert.ok(shared.includes(line), id + ' ' + line);
  }
  assert.deepEqual(Object.keys(GROUNDS), DRAWINGS.map(d => d.id));
  // Each drawing has its own marks and its own blades; a new one without a row still gets a whole ground.
  const mark = id => code(id).match(/#define MARK (\d)/)[1];
  assert.equal(new Set([...DRAWINGS.map(d => d.id), 'nobody'].map(mark)).size, DRAWINGS.length + 1);
  assert.equal(new Set(DRAWINGS.map(d => JSON.stringify(groundOf(d.id).blade))).size, DRAWINGS.length);
  assert.equal(code(undefined), code('original'));
  for (const edition of ['', 'coast', 'lunar']) for (const snow of [false, true]) for (const id of ids) {
    const g = groundOf(id, edition, snow);
    assert.deepEqual([g.grass.length, g.path.length, g.rock.length], [3, 2, 2]);
    for (const c of [...g.grass, ...g.path, ...g.rock]) assert.ok(c.length === 3 && c.every(v => v >= 0 && v <= 1), id);
    // A road has to read as a road: lighter than the ground beside it, whatever the palette. Snow is the brighter one.
    const lum = c => c[0] * .3 + c[1] * .59 + c[2] * .11;
    if (!snow) assert.ok(lum(g.path[1]) > lum(g.grass[1]) + .06, id + ' ' + edition);
    const b = g.blade;
    assert.ok(Object.values(b).every(Number.isFinite) && b.high > .1 && b.high <= TALLEST && b.wide > 0 && b.wide < .15 && b.thick > 0 && b.thick <= 1, id + ' 的草');
  }
});

test('hollows, the foot of a wall and the ground under a crown see less sky', () => {
  const N = 64, W = 64, t = { x0: 0, z0: 0 }, H = new Float32Array(N * N), at = (x, z) => z * N + x;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (Math.hypot(i - 12, j - 12) < 4) H[at(i, j)] = -4;
  const before = digest(H.join());
  const level = { props: [{ kind: 'tree', at: [45, 0, 12], size: [6, 6, 6] }], solids: [{ shape: 'box', at: [30, 0, 45], half: [4, 3, 1] }, { shape: 'box', at: [50, 5, 45], half: [3, .3, 3] }], rooms: [] };
  const kept = JSON.stringify(level), sky = skylight(level, H, N, W, W, t);
  const open = sky[at(30, 25)];
  assert.ok(open > .97);
  for (const [name, x, z] of [['pit', 12, 12], ['wall', 30, 47], ['tree', 45, 12], ['deck', 50, 45]]) assert.ok(sky[at(x, z)] < open - .15, name + ' ' + sky[at(x, z)]);
  assert.ok(sky.every(v => v >= 0 && v <= 1));
  assert.equal(digest(H.join()), before); assert.equal(JSON.stringify(level), kept);
});

test('a body on the ground goes round a tree and may pass under the crown, never through the trunk', () => {
  const pieces = [{ kind: 'box', id: 'floor', at: [0, -1, 0], size: [40, 1, 40], tag: 'ground' }];
  for (let i = -2; i < 3; i++) pieces.push({ kind: 'tree', id: 't' + i, at: [i * 4, 0, 0], h: 6 });
  const level = buildLevel({ name: 'g', spawn: [0, 0, -8], pieces }), map = createNav(trianglesOf(level), level, navProfile(MOVE).size);
  try {
    assert.equal(map.straight([0, 0, -6], [0, 0, 6]), false, 'the trunk is in the way');
    assert.equal(map.straight([1.4, 0, -6], [1.4, 0, 6]), true, 'under the leaves is open');
    const way = map.path([0, 0, -6], [0, 0, 6]); assert.ok(way.reached);
    let long = 0; for (let i = 1; i < way.points.length; i++) {
      const [a, b] = [way.points[i - 1], way.points[i]], n = 40; long += Math.hypot(b[0] - a[0], b[2] - a[2]);
      for (let k = 0; k <= n; k++) assert.ok(Math.hypot(a[0] + (b[0] - a[0]) * k / n, a[2] + (b[2] - a[2]) * k / n) > .4, 'cuts the trunk');
    }
    assert.ok(long < 13.5, 'a small detour: ' + long);
  } finally { map.dispose(); }
});
