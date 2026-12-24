import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as T from 'three';
import { FINISHES, checkFinish, finishOf } from '../src/act/finishes.js';
import { ART_STYLES, DRAWINGS, drawingOf } from '../src/act/direction.js';
import { finishPass, pacer, TIERS } from '../src/act/finish.js';

const kits = DRAWINGS.map(d => d.id).filter(id => id !== 'original');
const LIT = ['onBeforeCompile', 'customProgramCacheKey'];

// A finish nobody has made: numbers only, on a kit the first one does not use.
const poster = () => {
  const f = structuredClone(finishOf('cinema'));
  return Object.assign(f, { id: 'poster', name: '测试海报', kit: kits.find(k => k !== f.kit),
    surface: { ...f.surface, grain: 0, edge: [.05, .08, 1] }, lens: { ...f.lens, rays: 0, ao: 0 }, places: {} });
};

function stage({ weather, packed = true } = {}) {
  const log = { render: 0, compiled: [] }, scene = new T.Scene(), sun = new T.DirectionalLight(), worldText = new T.Group();
  scene.fog = new T.Fog('#123456', 14, 67); sun.position.set(1, 2, 3); sun.shadow.mapSize.set(700, 700); sun.shadow.bias = -.01;
  const terrain = { nx: 21, nz: 21, cell: 2, x0: -20, z0: -20, heightAt: (x, z) => Math.sin(x * .2) + z * .05 };
  const mesh = (m, g = new T.BoxGeometry()) => { const o = new T.Mesh(g, m); scene.add(o); return o; };
  const trail = new T.PlaneGeometry(); trail.setAttribute('trail', new T.Float32BufferAttribute(new Float32Array(8), 2));
  const ground = mesh(new T.MeshLambertMaterial({ color: '#335577' }), trail);
  const solid = mesh(new T.MeshLambertMaterial()), toon = mesh(new T.MeshToonMaterial()), ring = mesh(new T.MeshBasicMaterial({ transparent: true }));
  const block = mesh(new T.ShaderMaterial({ uniforms: { fogNear: { value: 3 }, watch: { value: 2 } }, vertexShader: 'varying vec3 vPos; void main(){}',
    fragmentShader: 'varying vec3 vPos; uniform float fogNear,watch; void main(){ gl_FragColor=vec4(1.); }' }));
  const sky = mesh(new T.ShaderMaterial());
  const bar = new T.Mesh(), foes = [{ bar: { mesh: bar } }]; scene.add(bar, worldText);
  const root = new T.Group(); scene.add(root);
  const land = { root, sky, edition: 'coast' }, level = { terrains: [terrain], solids: [], theme: { weather } };
  const renderer = { domElement: { width: 640, height: 360 }, autoClear: true, shadowMap: {}, info: { autoReset: true, reset() {}, render: { calls: 1, triangles: 1 } },
    extensions: { has: name => packed && name === 'EXT_color_buffer_float' }, setRenderTarget() {}, compile() {}, render() { log.render++; } };
  const camera = new T.PerspectiveCamera(); camera.position.set(0, 3, 6); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  const frame = { camera, land, hero: { root: new T.Group() }, feet: [0, 0, 0], dt: 1 / 60, clock: 1, fromAbove: false, watch: 0 };
  return { log, scene, sun, worldText, foes, bar, land, level, renderer, frame, ground, all: { ground, solid, toon, ring, block, sky } };
}
// Kept small: a failing comparison prints all of it.
const look = s => ({
  objects: Object.fromEntries(Object.entries(s.all).map(([k, o]) => [k, [o.material.uuid, o.castShadow, o.receiveShadow, o.renderOrder, LIT.map(n => Object.hasOwn(o.material, n)), o.material.vertexShader, o.material.fragmentShader, o.material.uniforms && Object.entries(o.material.uniforms).map(([n, u]) => n + ':' + (u.value?.uuid ?? (typeof u.value === 'object' ? 'object' : u.value)))]])),
  children: s.scene.children.map(o => o.uuid).sort(), fog: [s.scene.fog.color.getHexString(), s.scene.fog.near, s.scene.fog.far],
  sun: [...s.sun.position.toArray(), ...s.sun.target.position.toArray()],
  shadow: [s.sun.shadow.mapSize.x, s.sun.shadow.bias, s.sun.shadow.normalBias, s.sun.shadow.radius, s.sun.shadow.autoUpdate, s.sun.shadow.camera.near, s.sun.shadow.camera.far, s.sun.shadow.camera.right],
  auto: [s.renderer.autoClear, s.renderer.info.autoReset],
});

test('every finish is complete, and a gap is named instead of drawn', () => {
  for (const f of FINISHES) assert.deepEqual(checkFinish(f, kits), [], f.id);
  assert.deepEqual(checkFinish(poster(), kits), []);
  const cut = change => { const f = poster(); change(f); return checkFinish(f, kits).join(); };
  assert.match(cut(f => { f.kit = 'nowhere'; }), /kit/);
  assert.match(cut(f => { delete f.lens.bloom; }), /lens\.bloom/);
  assert.match(cut(f => { f.hours.pop(); }), /hours/);
  assert.match(cut(f => { f.hours[1].fog = ['blue', 1]; }), /hours\[1\]\.fog/);
  assert.match(cut(f => { f.hours[2].dir = [0, -1, 0]; }), /上方/);
  assert.match(cut(f => { f.places = { snow: { soil: ['#fff'] } }; }), /places\.snow\.soil/);
});

test('a finish borrows its kit; the drawings, their order and their ids stay as they were', () => {
  for (const f of FINISHES) { assert.equal(drawingOf(f.id).id, f.kit); assert.ok(!DRAWINGS.some(d => d.id === f.id)); }
  for (const d of DRAWINGS) { assert.equal(drawingOf(d.id), d); assert.equal(finishOf(d.id), null); }
  assert.equal(drawingOf('nobody'), DRAWINGS[0]);
  assert.deepEqual(ART_STYLES.map(s => s.id), [...DRAWINGS, ...FINISHES].map(s => s.id));
  assert.equal(new Set(ART_STYLES.map(s => s.id)).size, ART_STYLES.length);
});

test('no finish is named in the code that draws it', async () => {
  for (const file of ['finish.js', 'finish-field.js', 'finish-surface.js', 'view.js']) {
    const src = await readFile(new URL('../src/act/' + file, import.meta.url), 'utf8');
    for (const f of FINISHES) assert.ok(!src.includes(`'${f.id}'`), `${file} 里写死了 ${f.id}`);
  }
});

for (const tier of ['phone', 'desk']) for (const make of [() => finishOf('cinema'), poster])
  test(`${make().id} draws on ${tier} and hands everything back`, () => {
    const s = stage(), before = look(s), pass = finishPass(s.renderer, s.scene, make(), { ...s, tier });
    for (let i = 0; i < 20; i++) pass.draw(s.frame);
    assert.ok(s.log.render > 20); assert.equal(pass.sample.tier, tier);
    assert.notDeepEqual(look(s), before);
    assert.notEqual(s.ground.material.uuid, before.objects.ground[0]);
    assert.equal(s.all.block.material.uniforms.watch.value, 0);
    assert.notEqual(s.bar.parent, s.scene);
    pass.release();
    assert.deepEqual(look(s), before);
  });

test('a repaint in the middle still returns the first shadow switches and the new material', () => {
  const s = stage(); s.ground.castShadow = true;
  const pass = finishPass(s.renderer, s.scene, finishOf('cinema'), { ...s, tier: 'phone' }); pass.draw(s.frame);
  const next = s.ground.material = new T.MeshLambertMaterial();
  for (let i = 0; i < 10; i++) pass.draw(s.frame);
  assert.notEqual(s.ground.material, next); pass.release();
  assert.equal(s.ground.material, next); assert.equal(s.ground.castShadow, true); assert.equal(s.ground.receiveShadow, false);
});

test('a copy made while the finish is on does not inherit a false "already done" mark', () => {
  const s = stage(), pass = finishPass(s.renderer, s.scene, finishOf('cinema'), { ...s, tier: 'phone' }); pass.draw(s.frame);
  const twin = new T.Mesh(new T.BoxGeometry(), s.all.solid.material.clone()); s.scene.add(twin);
  for (let i = 0; i < 10; i++) pass.draw(s.frame);
  assert.equal(twin.material.customProgramCacheKey(), s.all.solid.material.customProgramCacheKey()); pass.release();
  assert.ok(!Object.hasOwn(twin.material, 'onBeforeCompile'));
});

test('camera, feet and actors are read only', () => {
  const s = stage(), { camera, feet } = s.frame, held = [camera.matrixWorld.toArray(), camera.fov, camera.near, camera.far, [...feet]];
  const pass = finishPass(s.renderer, s.scene, finishOf('cinema'), { ...s, tier: 'desk' });
  for (const watch of [0, .5, 1, 1.5, 2]) pass.draw({ ...s.frame, watch, fromAbove: watch === 1 });
  assert.deepEqual([camera.matrixWorld.toArray(), camera.fov, camera.near, camera.far, [...feet]], held); pass.release();
});

test('only a run of slow frames lowers the picture, and a hitch never does', () => {
  const run = (p, dt, seconds) => { for (let t = 0; t < seconds; t += dt) p.tick(dt); return p.step; };
  assert.equal(run(pacer(), 1 / 60, 60), 0); assert.equal(run(pacer(), 1 / 45, 60), 0);
  const hitch = pacer(); for (let i = 0; i < 40; i++) { run(hitch, 1 / 60, 1); hitch.tick(.2); } assert.equal(hitch.step, 0);
  const slow = pacer(); assert.equal(run(slow, 1 / 25, 5), 0); assert.ok(run(slow, 1 / 25, 10) >= 1); assert.equal(run(slow, 1 / 25, 90), 3);
  assert.equal(run(slow, 1 / 60, 60), 3);
  assert.ok(TIERS.phone.blades.flat()[0] < TIERS.desk.blades.flat()[0]);
});
