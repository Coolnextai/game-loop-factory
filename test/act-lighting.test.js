import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as T from 'three';
import { AIR, HANDS, checkHand, handOf } from '../src/act/lighting.js';
import { DRAWINGS } from '../src/act/direction.js';
import { lightWanted } from '../src/act/artbar.js';
import { drawingPass } from '../src/act/drawing.js';
import { lightPass, pacer, TIERS } from '../src/act/light.js';
import { puffs } from '../src/act/sky.js';
import { GRAIN, WEFT, gritMap, gritPicture, softMap, softPicture } from '../src/act/grit.js';
import { inSight, standable } from '../src/act/light-field.js';
import { adopt, ledger, relight, unlit } from '../src/act/light-surface.js';

const LIT = ['onBeforeCompile', 'customProgramCacheKey'];
// 'nobody' stands for every drawing that does not exist yet.
const ids = [...DRAWINGS.map(d => d.id), 'nobody'];

function stage({ weather, packed = true } = {}) {
  const log = { render: 0, seen: [] }, scene = new T.Scene(), sun = new T.DirectionalLight(), worldText = new T.Group();
  scene.fog = new T.Fog('#123456', 14, 67); sun.position.set(1, 2, 3); sun.shadow.mapSize.set(700, 700); sun.shadow.bias = -.01;
  const terrain = { nx: 21, nz: 21, cell: 2, x0: -20, z0: -20, heightAt: (x, z) => Math.sin(x * .2) + z * .05 };
  const mesh = (m, g = new T.BoxGeometry()) => { const o = new T.Mesh(g, m); scene.add(o); return o; };
  const trail = new T.PlaneGeometry(); trail.setAttribute('trail', new T.Float32BufferAttribute(new Float32Array(8), 2));
  const ground = mesh(new T.ShaderMaterial({ defines: { GROUND: 1 }, uniforms: { watch: { value: 2 } }, vertexShader: 'varying vec3 p,norm; void main(){}',
    fragmentShader: 'varying vec3 p, norm; void main(){\n#ifdef LIT\ngl_FragColor=vec4(.5); return;\n#endif\ngl_FragColor=vec4(1.); }' }), trail);
  const solid = mesh(new T.MeshLambertMaterial()), toon = mesh(new T.MeshToonMaterial()), ring = mesh(new T.MeshBasicMaterial({ transparent: true }));
  const block = mesh(new T.ShaderMaterial({ uniforms: { fogNear: { value: 3 }, watch: { value: 2 } }, vertexShader: 'varying vec3 vPos; void main(){}',
    fragmentShader: 'varying vec3 vPos; uniform float fogNear,watch; void main(){ gl_FragColor=vec4(1.); }' }));
  const sky = mesh(new T.ShaderMaterial());
  const bar = new T.Mesh(), foes = [{ bar: { mesh: bar } }]; scene.add(bar, worldText);
  const root = new T.Group(); scene.add(root);
  const land = { root, sky, edition: 'coast' }, level = { terrains: [terrain], solids: [], theme: { weather } };
  const renderer = { domElement: { width: 640, height: 360 }, autoClear: true, shadowMap: {}, info: { autoReset: true, reset() {}, programs: [], render: { calls: 1, triangles: 1 } },
    extensions: { has: name => packed && name === 'EXT_color_buffer_float' }, getPixelRatio: () => 1, getRenderTarget: () => log.target || null, getClearColor: c => c, getClearAlpha: () => 1, setClearColor() {}, clear() {}, setRenderTarget(t) { log.target = t; }, compile() {}, render(s, c) { log.render++; log.seen.push(s); } };
  const camera = new T.PerspectiveCamera(); camera.position.set(0, 3, 6); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  const frame = { camera, land, hero: { root: new T.Group() }, feet: [0, 0, 0], dt: 1 / 60, clock: 1, fromAbove: false, watch: 0, id: 'cel' };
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

const run = (s, light, display, extra = {}) => { const f = { ...s.frame, ...extra }; display.draw(f.id, f.camera, f.hero, light.frame(f)); light.rest(); };
const both = (s, tier, more) => [lightPass(s.renderer, s.scene, { ...s, tier, ...more }), drawingPass(s.renderer, s.scene, tier === 'phone', s.foes, s.worldText)];

test('every drawing has a usable hand, listed or not, and a wrong one is named', () => {
  for (const id of ids) assert.deepEqual(checkHand(HANDS[id]), [], id);
  for (const id of Object.keys(HANDS)) assert.ok(DRAWINGS.some(d => d.id === id), id + ' 不是已有画风');
  assert.deepEqual(handOf('nobody'), handOf('original'));
  assert.equal(handOf('cel', { lens: { blur: 0 } }).lens.bloom, handOf('cel').lens.bloom);
  assert.match(checkHand({ edge: [1, 0, 1] }).join(), /edge/); assert.match(checkHand({ lens: { blom: 1 } }).join(), /lens\.blom/);
  assert.match(checkHand({ tint: { sea: [1, 1, 1] } }).join(), /tint\.sea/); assert.match(checkHand({ turf: [1, 1, 1] }).join(), /turf/); // how grass grows is not a drawing's choice
  assert.equal(AIR.hours.length, 3);
});

test('no drawing is named in the code that lights them', async () => {
  for (const file of ['light.js', 'light-field.js', 'light-surface.js', 'sky.js', 'crowd.js', 'shadows.js', 'load.js']) {
    const src = await readFile(new URL('../src/act/' + file, import.meta.url), 'utf8');
    for (const { id } of DRAWINGS) assert.ok(!src.includes(`'${id}'`), `${file} 里写死了 ${id}`);
  }
});

for (const tier of ['phone', 'desk']) for (const id of ids)
  test(`${id} is lit on ${tier}, keeps its own finish, and gets everything back`, () => {
    const s = stage(), before = look(s), [light, display] = both(s, tier);
    for (let i = 0; i < 20; i++) run(s, light, display, { id });
    assert.equal(light.sample.tier, tier); assert.notDeepEqual(look(s), before);
    // The drawing's own finishing shader still has the last word before the labels: on its own, or put on by the light's last step.
    const hands = s.log.seen.slice(-3).map(x => x.children[0]?.material), worn = hands.find(m => /vec3 stroke\(/.test(m?.fragmentShader) && !m.defines?.STROKE);
    assert.ok(worn || hands.some(m => m?.defines?.[id.toUpperCase()] || m?.uniforms?.colours), id + ' 的收尾没有运行');
    if (id === 'cel') assert.match(worn.fragmentShader, /stoutAt\(uv,dx,depth\)[^]*stroke\(gl_FragColor\.rgb/, '赛璐璐的描边要跟着合成一起画');
    assert.equal(light.hand.cell > 0, light.target.filter === T.NearestFilter);
    assert.equal(s.all.block.material.uniforms.watch.value, 0); assert.equal(s.ground.material.defines.LIT, 1);
    light.release(); display.release();
    assert.deepEqual(look(s), before);
  });

test('changing the drawing while lit changes the hand and nothing is left behind', () => {
  const s = stage(), before = look(s), [light, display] = both(s, 'desk'), cells = [];
  for (const id of ids) { for (let i = 0; i < 3; i++) run(s, light, display, { id }); cells.push(light.hand.cell); }
  assert.deepEqual(cells, ids.map(id => handOf(id).cell));
  // A drawing made of cells has hard edges: it must not keep the smooth one's picture, nor the other way round.
  const looks = id => { const all = [], set = s.renderer.setRenderTarget; s.renderer.setRenderTarget = t => { if (t?.depthTexture) all.push(t.samples || 0); set(t); }; run(s, light, display, { id }); s.renderer.setRenderTarget = set; return Math.max(...all); };
  const cell = ids.find(id => handOf(id).cell), smooth = ids.find(id => !handOf(id).cell);
  assert.deepEqual([smooth, cell, smooth, cell].map(looks), [4, 0, 4, 0]);
  light.release(); display.release(); assert.deepEqual(look(s), before);
});

test('a drawing may already paint its own colour: that code still runs, and runs first', () => {
  const s = stage(), order = [], m = s.all.toon.material; m.onBeforeCompile = shader => { order.push('drawing'); shader.fragmentShader += '//own'; };
  const mine = m.onBeforeCompile, [light, display] = both(s, 'desk'); run(s, light, display);
  const shader = { uniforms: {}, vertexShader: '#include <common>', fragmentShader: '#include <common>\n#include <opaque_fragment>' }; m.onBeforeCompile(shader);
  assert.deepEqual(order, ['drawing']); assert.match(shader.fragmentShader, /lkLight\(lkA/); assert.match(shader.fragmentShader, /\/\/own/);
  light.release(); assert.equal(m.onBeforeCompile, mine);
});

test('a repaint in the middle returns the new material untouched', () => {
  const s = stage(), [light, display] = both(s, 'phone'); run(s, light, display);
  const next = s.ground.material = s.ground.material.clone(); next.fragmentShader = 'varying vec3 p,norm; void main(){ gl_FragColor=vec4(0.); }'; next.defines = {}; const text = next.fragmentShader;
  for (let i = 0; i < 10; i++) run(s, light, display);
  assert.notEqual(next.fragmentShader, text); light.release();
  assert.equal(next.fragmentShader, text); assert.equal(s.ground.renderOrder, 0);
});

test('nothing within reach is out of focus, and the view from above has no blur', () => {
  const s = stage(), actors = [], [light, display] = both(s, 'desk', { actors: () => actors });
  run(s, light, display); const calm = light.sample.keep; assert.ok(calm >= 15);
  actors.push({ x: 0, y: 0, z: -22 }); run(s, light, display); assert.ok(light.sample.keep > 28, '敌人进了虚化区');
  actors.push({ x: 0, y: 0, z: -300 }); run(s, light, display); assert.ok(light.sample.keep < 60, '远处的人不该把整片背景拉清楚');
});

test('no drawing blurs the distance', () => {
  for (const id of [...Object.keys(HANDS), 'someone-new']) assert.equal(handOf(id).lens.blur, 0, id);
});

test('a level without terrain, sky or theme is lit too', () => {
  const s = stage(), before = look(s); s.level = { solids: [] }; const [light, display] = both(s, 'phone');
  for (let i = 0; i < 10; i++) run(s, light, display, { land: null, id: 'original' });
  // A picture nobody hands in reads from wherever the card has it, next to a shadow's: then the card draws nothing at all.
  const m = s.all.solid.material, shader = { uniforms: {}, vertexShader: '#include <common>', fragmentShader: '#include <common>\n#include <opaque_fragment>' }; m.onBeforeCompile(shader);
  const asked = [...(shader.vertexShader + shader.fragmentShader).matchAll(/uniform (?:\w+ )?sampler2D ([^;]+);/g)].flatMap(x => x[1].split(',').map(n => n.trim())); assert.ok(asked.length > 1);
  for (const n of asked) assert.ok(shader.uniforms[n]?.value?.isTexture, `没有地形时没人给 ${n}`);
  assert.ok(light.sample.keep); light.release(); display.release(); assert.deepEqual(look(s), before);
});

test('camera, feet and actors are read only', () => {
  const s = stage(), { camera, feet } = s.frame, held = () => [camera.matrixWorld.toArray(), camera.fov, camera.near, camera.far, [...feet]], was = held();
  const [light, display] = both(s, 'desk');
  for (const watch of [0, .5, 1, 1.5, 2]) run(s, light, display, { watch, fromAbove: watch === 1 });
  assert.deepEqual(held(), was); light.release();
});

test('only a run of slow frames lowers the picture, and a hitch never does', () => {
  const go = (p, dt, seconds) => { for (let t = 0; t < seconds; t += dt) p.tick(dt); return p.step; };
  assert.equal(go(pacer(), 1 / 60, 60), 0); assert.equal(go(pacer(), 1 / 45, 60), 0);
  const hitch = pacer(); for (let i = 0; i < 40; i++) { go(hitch, 1 / 60, 1); hitch.tick(.2); } assert.equal(hitch.step, 0);
  // A weak card: every step down is a little faster, and none is fast enough.
  const weak = (p, seconds) => { for (let t = 0; t < seconds;) { const dt = 1 / (18 + p.step); t += dt; p.tick(dt); } return p.step; };
  const slow = pacer(); assert.equal(weak(slow, 5), 0); assert.ok(weak(slow, 10) >= 1); assert.equal(weak(slow, 90), 5);
  assert.equal(go(slow, 1 / 60, 90), 0, '顺了以后要清楚回来');
  // A device that is slow at step 1 and smooth at step 2 settles there and tries again less and less often.
  const edge = pacer(); let changes = 0, was = 0;
  for (let t = 0; t < 600;) { const dt = edge.step < 2 ? 1 / 30 : 1 / 60; t += dt; edge.tick(dt); if (edge.step !== was) { changes++; was = edge.step; } }
  assert.equal(edge.step, 2); assert.ok(changes <= 8, `十分钟里换了 ${changes} 次`);
  assert.ok(TIERS.phone.tufts[0] < TIERS.desk.tufts[0]);
});

test('the picture is only made softer while that helps', () => {
  const run = (p, seconds, frame) => { let low = 0; for (let t = 0; t < seconds;) { const { dt, ...load } = frame(p.step); t += dt; p.tick(dt, load); low = Math.max(low, p.step); } return low; };
  // The game's own work takes most of every frame, or the system shows thirty pictures a second and nobody is busy.
  assert.equal(run(pacer(), 120, () => ({ dt: 1 / 25, own: 34, gpu: 9 })), 0, '程序慢，不该动画质');
  assert.equal(run(pacer(), 120, () => ({ dt: 1 / 25, own: 34 })), 0, '程序慢，浏览器不报显卡用时，也不该动画质');
  assert.equal(run(pacer(), 120, () => ({ dt: 1 / 30, own: 5, gpu: 6 })), 0, '系统锁 30 帧，不该动画质');
  // A card that needs 30 ms goes straight to the step that fits and stays: one change, not five and not to and fro.
  const cost = [1, .85, .65, .45, .32, .22], card = pacer(); let changes = 0, was = 0;
  run(card, 600, step => { if (step !== was) { changes++; was = step; } const gpu = 30 * cost[step]; return { dt: Math.max(1 / 60, gpu / 1000), own: 5, gpu }; });
  assert.equal(card.step, 3); assert.equal(changes, 1);
  // Nobody tells what holds it up, and nothing it gives up makes it faster: all of it comes back and stays.
  const none = pacer(); assert.equal(run(none, 60, () => ({ dt: 1 / 30, own: 5 })), 5); assert.equal(none.step, 0); assert.equal(run(none, 200, () => ({ dt: 1 / 30, own: 5 })), 0);
});

test('turning light on again uses the new light, and turning it off gives a painted shader its own numbers back', () => {
  // What three.js does: programs stay, but the uniforms belong to whichever was compiled last.
  const kept = new Map(), renderer = { properties: { get: m => kept.get(m) } };
  const book = ledger(renderer), light = n => ({ lkSun: { value: n }, lkShown: { value: n } });
  const lit = new T.MeshLambertMaterial(), mark = new T.MeshBasicMaterial();
  const ground = new T.ShaderMaterial({ uniforms: { watch: { value: 1.5 } }, vertexShader: 'varying vec3 p; void main(){}', fragmentShader: 'varying vec3 p; void main(){ gl_FragColor=vec4(1.); }' });
  for (const m of [lit, mark]) kept.set(m, { uniforms: {}, uniformsList: [] });
  kept.set(ground, { uniforms: ground.uniforms, uniformsList: [] });
  for (const n of [1, 2]) {
    const U = light(n); relight(lit, U, book); unlit(mark, U, book); adopt(ground, U, book);
    assert.equal(kept.get(lit).uniforms.lkSun, U.lkSun); assert.equal(kept.get(mark).uniforms.lkShown, U.lkShown);
    assert.equal(kept.get(ground).uniforms.lkSun, U.lkSun); assert.equal(kept.get(ground).uniforms.watch.value, 0);
    assert.equal(kept.get(lit).uniformsList, null);
    book.revert();
    assert.equal(kept.get(ground).uniforms, ground.uniforms); assert.equal(kept.get(ground).uniforms.watch.value, 1.5);
  }
});

test('a dressed level is lit until this device turns it off, a bare one is not, and a link wins either way', () => {
  const keep = v => ({ getItem: k => k === 'glf-light' ? v : null });
  assert.equal(lightWanted(true), true);
  assert.equal(lightWanted(true, '?level=twilight', keep(null)), true);
  assert.equal(lightWanted(true, '', keep('1')), true);
  assert.equal(lightWanted(true, '', keep('0')), false);
  assert.equal(lightWanted(true, '?light=on', keep('0')), true);
  assert.equal(lightWanted(true, '?light=off', keep('1')), false);
  assert.equal(lightWanted(true, '', { getItem() { throw Error('no storage'); } }), true);
  for (const v of [null, '0', '1']) assert.equal(lightWanted(false, '', keep(v)), false);
  assert.equal(lightWanted(false, '?light=on', keep('0')), true);
});

test('what turns up while playing is lit in its first picture, and its program was made ready before', () => {
  const s = stage(), [light, display] = [lightPass(s.renderer, s.scene, { ...s, tier: 'desk' }), drawingPass(s.renderer, s.scene, false, s.foes, s.worldText, true)];
  const ready = new Set(); s.renderer.compile = o => o.traverse(m => m.material && ready.add([m.material.type, m.material.customProgramCacheKey(), !!m.material.map, m.material.transparent, m.material.side, m.material.vertexColors].join()));
  run(s, light, display, { id: 'pixel' });
  const key = m => [m.type, m.customProgramCacheKey(), !!m.map, m.transparent, m.side, m.vertexColors].join();
  const clear = { transparent: true, depthWrite: false }, B = T.MeshBasicMaterial, L = T.MeshLambertMaterial;
  // a stone, a pot of fire, the ring of dust, its shadow, a stamp on the ground, a tower that fades
  for (const m of [new L(), new B(), new B({ ...clear, side: T.DoubleSide }), new B(clear), new B({ ...clear, map: new T.Texture(), side: T.DoubleSide }), new L({ transparent: true, vertexColors: true })]) {
    const o = new T.Mesh(new T.PlaneGeometry(), m), plain = key(m); s.scene.add(o); run(s, light, display, { id: 'pixel' });
    assert.notEqual(key(m), plain, m.type + ' 第一张画面没打光'); assert.ok(ready.has(key(m)), '没有事先备好：' + key(m));
    // two passes would swap its program twice in every picture
    assert.equal(m.forceSinglePass, m.type === 'MeshBasicMaterial' && m.side === T.DoubleSide);
  }
  display.release(); light.release();
});

test('a card with time to spare draws a finer picture, and gives it back at the first sign of trouble', () => {
  const go = (p, seconds, load, dt = 1 / 60) => { for (let t = 0; t < seconds; t += dt) p.tick(dt, load); return p.spare; };
  assert.equal(go(pacer(), 60), false, '浏览器不报显卡用时，不冒险'); assert.equal(go(pacer(), 60, { own: 5, gpu: 8 }), false, '没有余力');
  const p = pacer(); assert.equal(go(p, 8, { own: 3, gpu: 2 }), false, '先看几秒'); assert.equal(go(p, 8, { own: 3, gpu: 2 }), true); assert.equal(go(p, 60, { own: 3, gpu: 5 }), true, '画细了还顺，就留着');
  assert.equal(go(p, 2, { own: 3, gpu: 20 }, 1 / 30), false); assert.equal(p.step, 0, '先退回平时，不动别的'); assert.equal(go(p, 60, { own: 3, gpu: 2 }), false, '两分钟内不再试');
  assert.equal(go(p, 90, { own: 3, gpu: 2 }), true);
});

test('the clouds leave the places open where the sun comes up and goes down, and the sky is drawn once', () => {
  // Bearings of the sun by the calendar: it comes up around 2.78 and goes down around .52, seen from the camp.
  for (const at of [2.78, .52]) for (const [turn, up, r] of puffs(true)) { const d = Math.abs((turn - at + 3 * Math.PI) % (2 * Math.PI) - Math.PI); assert.ok(d > .1 || up + r < .12, `${at} 前面有一团高云`); }
  assert.deepEqual(puffs(true), puffs(true), '每次开局的云要一样');
  const s = stage(), [light, display] = both(s, 'desk'), after = s.log.render, sky = s.all.sky; run(s, light, display); const one = s.log.render - after; for (let i = 0; i < 5; i++) run(s, light, display);
  assert.ok((s.log.render - after - one) / 5 <= one, '云图不该每张画面重画'); assert.ok(sky.material); light.release(); display.release();
});

test('every hour of every air gives the sky all of its colours', () => {
  for (const hour of AIR.hours) for (const k of ['zenith', 'mid', 'horizon', 'cloud', 'shade', 'orb']) assert.ok(hour[k], `缺 ${k}`);
});

test('the small stuff on the ground is one picture that repeats without a seam and leaves the colours alone from afar', () => {
  const n = GRAIN, a = gritPicture(), at = (x, y, c) => a[(y * n + x) * 4 + c]; assert.deepEqual(a, gritPicture(), '每次开局要一样');
  for (let c = 0; c < 4; c++) {
    let sum = 0, seam = 0, inside = 0; for (let i = c; i < a.length; i += 4) sum += a[i];
    // Far away one look covers the whole picture: it has to come out as the middle, which changes nothing.
    assert.ok(Math.abs(sum / n / n - 128) < 8, `第 ${c} 路平均 ${sum / n / n}`);
    for (let i = 0; i < n; i++) { seam += Math.abs(at(i, 0, c) - at(i, n - 1, c)) + Math.abs(at(0, i, c) - at(n - 1, i, c)); inside += Math.abs(at(i, 300, c) - at(i, 301, c)) + Math.abs(at(300, i, c) - at(301, i, c)); }
    assert.ok(seam < inside * 2.5 + n, `第 ${c} 路有接缝：${seam} 比 ${inside}`);
  }
  assert.equal(gritMap(), gritMap(), '全游戏只要一张');
});

test('the patches of the ground are one picture that repeats without a seam, with every smaller copy of it', () => {
  const all = softPicture(), n = WEFT, a = all[0], at = (x, y, c) => a[(y * n + x) * 4 + c]; assert.deepEqual(a, softPicture()[0], '每次开局要一样');
  assert.deepEqual(all.map(m => m.length), Array.from({ length: Math.log2(n) + 1 }, (_, k) => (n >> k) ** 2 * 4), '小图要一路到一个点');
  for (let c = 0; c < 4; c++) {
    let low = 9, high = -9, sum = 0, seam = 0, inside = 0; for (let i = c; i < a.length; i += 4) { sum += a[i]; low = Math.min(low, a[i]); high = Math.max(high, a[i]); }
    assert.ok(low >= 0 && high <= 1, `第 ${c} 路存不进八位：${low}～${high}`);
    // The thresholds of the ground were set against dice that come out at a half: another middle moves every edge.
    if (c < 3) assert.ok(Math.abs(sum / n / n - .5) < .012, `第 ${c} 路平均 ${sum / n / n}`);
    assert.ok(Math.abs(all.at(-1)[c] - sum / n / n) < 1e-3, '最小的一张就是平均');
    for (let i = 0; i < n; i++) { seam += Math.abs(at(i, 0, c) - at(i, n - 1, c)) + Math.abs(at(0, i, c) - at(n - 1, i, c)); inside += Math.abs(at(i, 301, c) - at(i, 302, c)) + Math.abs(at(301, i, c) - at(302, i, c)); }
    assert.ok(seam < inside * 2.5 + .1, `第 ${c} 路有接缝：${seam} 比 ${inside}`);
  }
  assert.equal(softMap(), softMap(), '全游戏只要一张');
});

test('grass that can be seen is never left out, and most of what cannot be seen is', () => {
  const N = 64, M = 128, W = 80, r = (s => () => (s = s * 48271 % 2147483647) / 2147483647)(4242), clamp = v => Math.max(0, Math.min(1, v)), step = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
  // A made-up level: humps, bare patches, a paved corner, houses.
  const half = new Uint16Array(N * N * 4), high = new Float32Array(N * N), turf = new Float32Array(M * M), F = T.DataUtils.toHalfFloat, G = T.DataUtils.fromHalfFloat;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const o = j * N + i; high[o] = 2 * Math.sin(i * .2) + Math.cos(j * .3); half.set([F(high[o]), 0, F(i < 12 && j < 20 ? 1 : 0), F(r() < .06 ? 1 : 0)], o * 4); }
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) turf[j * M + i] = clamp(.5 + .7 * Math.sin(i * .12) * Math.cos(j * .1));
  const stands = standable(half, N, turf, M), field = { area: new T.Vector4(-W / 2, -W / 2, 1 / W, 1 / W), high, N, stands };
  // What the card reads between spots, as the card reads it.
  const read = (get, n, u, v) => { const x = u * n - .5, y = v * n - .5, a = Math.floor(x), b = Math.floor(y), p = x - a, q = y - b, g = (i, j) => get(Math.max(0, Math.min(n - 1, j)) * n + Math.max(0, Math.min(n - 1, i))); return (g(a, b) * (1 - p) + g(a + 1, b) * p) * (1 - q) + (g(a, b + 1) * (1 - p) + g(a + 1, b + 1) * p) * q; };
  const count = 6000, seeds = Float32Array.from({ length: count * 4 }, r), out = new Float32Array(count * 4), slack = .6, camera = new T.PerspectiveCamera(60, 1.7, .1, 200), planes = new Float64Array(16); let shown = 0, kept = 0;
  for (let turn = 0; turn < 24; turn++) {
    const fine = !!(turn % 2), reach = fine ? 9 : 24, put = (x, y, z, a) => { camera.position.set(x, y, z); camera.lookAt(x + Math.cos(a), y - .3, z + Math.sin(a)); camera.updateMatrixWorld(); };
    const x = 50 * r() - 25, z = 50 * r() - 25, a = 7 * r(); put(x, 4, z, a);
    const m = new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
    for (let i = 0; i < 4; i++) { const k = i >> 1, f = i & 1 ? -1 : 1, v = [0, 4, 8, 12].map(o => m[3 + o] + f * m[k + o]), l = Math.hypot(v[0], v[1], v[2]); planes.set(v.map(t => t / l), i * 4); }
    const n = inSight(seeds, count, reach, x, z, field, planes, slack, out, fine), has = new Set(); for (let i = 0; i < n; i++) has.add(out.slice(i * 4, i * 4 + 4).join()); kept += n;
    // The choice stands until the lens has gone two fifths of the slack: what comes into sight on the way must be there already.
    const go = slack * .39, w = 7 * r(), ex = x + Math.cos(w) * go, ez = z + Math.sin(w) * go; put(ex, 4, ez, a + slack / 61 * (r() < .5 ? 1 : -1));
    const lens = new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), R2 = 2 * reach, wrap = (s, e) => { const v = (s - .5) * R2 - e + reach; return v - R2 * Math.floor(v / R2) - reach + e; };
    for (let i = 0; i < count; i++) {
      const [sx, sz, , sw] = seeds.subarray(i * 4, i * 4 + 4), gx = wrap(sx, ex), gz = wrap(sz, ez), u = (gx + W / 2) / W, v = (gz + W / 2) / W; if (u < 0 || v < 0 || u > 1 || v > 1) continue;
      const full = read(o => turf[o], M, u, v), lush = clamp((full - .3) / .7), grow = (fine ? step(.16, .29, full) * (sw <= .72 + .28 * lush) : step(sw * .8, sw * .8 + .2, lush * .95)) * (1 - step(.1, .5, read(o => G(half[o * 4 + 2]), N, u, v))) * (1 - step(.25, .6, read(o => G(half[o * 4 + 3]), N, u, v))) * (1 - step(.7, 1, Math.hypot(gx - ex, gz - ez) / reach));
      const y = read(o => high[o], N, u, v); if (grow < .02 || ![0, .4].some(h => { const c = new T.Vector4(gx, y + h, gz, 1).applyMatrix4(lens); return c.w > 0 && Math.abs(c.x) < c.w && Math.abs(c.y) < c.w; })) continue;
      shown++; assert.ok(has.has(seeds.slice(i * 4, i * 4 + 4).join()), `${fine ? '草皮' : '草丛'}丢了一丛看得见的：第 ${turn} 个镜头，长势 ${grow.toFixed(2)}`);
    }
  }
  for (const t of Object.values(TIERS)) assert.ok(t.dye >= t.map && t.dye % t.map === 0, '草色图不能比地形图粗，否则会漏格');
  assert.ok(shown > 1000, `只看见 ${shown} 丛，测不出什么`); assert.ok(kept < count * 24 * .5, `留了 ${kept} 丛，等于没剔`);
});
