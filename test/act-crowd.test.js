// What a picture costs. A body is one draw however many pieces it has, what stands still is not drawn into the shadow
// map again, and neither may change anything a player or the rest of the game can see.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { crowd, simple, weave } from '../src/act/crowd.js';
import { AGAIN, CALM, keepShadows, MOVING, sorter, STILL } from '../src/act/shadows.js';

const box = new T.BoxGeometry(1, 2, 3), ball = new T.SphereGeometry(.5, 6, 4);
function body(scene, x = 0, pieces = 18) {
  const root = new T.Group(); let at = root; root.position.x = x;
  for (let i = 0; i < pieces; i++) {
    const bone = new T.Group(); bone.position.set(.1, .2, 0); bone.rotation.z = .1 * i; at.add(bone); if (i % 3) at = bone;
    const o = new T.Mesh(i % 2 ? box : ball, i % 2 ? new T.MeshLambertMaterial({ color: '#c04020' }) : new T.MeshToonMaterial({ color: '#2040c0', emissive: '#ffffff', emissiveIntensity: .25 }));
    o.castShadow = true; o.scale.set(i === 5 ? -1 : 1, 1, 1 + i * .1); bone.add(o);
  }
  scene.add(root); return root;
}
const pieces = root => { const all = []; root.traverse(o => { if (o.isMesh) all.push(o); }); return all; };
// Where a corner ends up: its place through the row its piece has in the table.
function corner(people, mesh, v, k = 0) {
  const { data, width } = people.table.value.image, n = mesh.geometry.attributes.part.getX(v), w = (Math.floor(n / 64) * width + (n % 64) * 5) * 4;
  const p = new T.Vector4(...new T.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, v), 1);
  return k ? [...data.subarray(w + 12, w + 15), ...data.subarray(w + 16, w + 19)] : [0, 4, 8].map(r => new T.Vector4(...data.subarray(w + r, w + r + 4)).dot(p));
}

test('a body of many pieces is one draw, and every corner is where its piece has it', () => {
  const scene = new T.Scene(), people = crowd(scene), root = body(scene, 3); scene.updateMatrixWorld(); people.gather([root]);
  assert.deepEqual([people.sample.bodies, people.sample.pieces, people.group.children.length], [1, 18, 1]);
  const mesh = people.group.children[0]; let v = 0;
  for (const o of pieces(root)) for (let i = 0; i < o.geometry.attributes.position.count; i++, v++) {
    const want = new T.Vector3().fromBufferAttribute(o.geometry.attributes.position, i).applyMatrix4(o.matrixWorld), got = corner(people, mesh, v);
    assert.ok(want.distanceTo(new T.Vector3(...got)) < 1e-5, `第 ${v} 个点偏了`);
    assert.ok(want.distanceTo(mesh.boundingSphere.center) <= mesh.boundingSphere.radius + 1e-5, '画面边上会被误删');
  }
  assert.equal(v, mesh.geometry.attributes.position.count);
});

test('a mirrored piece keeps its outside out', () => {
  const g = weave([{ geo: box, mat: {}, flip: false }, { geo: box, mat: {}, flip: true }]), I = g.index.array, n = box.index.count, c = box.attributes.position.count;
  for (let i = 0; i < n; i += 3) {
    assert.deepEqual([...I.slice(i, i + 3)], [...box.index.array.slice(i, i + 3)]);
    const [a, b, d] = box.index.array.slice(i, i + 3); assert.deepEqual([...I.slice(n + i, n + i + 3)], [a + c, d + c, b + c]);
  }
});

test('a blow, a dye and a hidden piece show in the same picture, without weaving again', () => {
  const scene = new T.Scene(), people = crowd(scene), root = body(scene), all = pieces(root), look = () => { scene.updateMatrixWorld(); people.gather([root]); };
  look(); const mesh = people.group.children[0], woven = people.sample.woven, at = all[0].geometry.attributes.position.count; // the first corner of the second piece
  all[1].material.color.setRGB(.25, .5, .75); all[1].material.emissive.setRGB(1, .5, 0); all[1].material.emissiveIntensity = 2; look();
  assert.deepEqual(corner(people, mesh, at, 1), [.25, .5, .75, 2, 1, 0]);
  all[1].visible = false; look(); assert.deepEqual(corner(people, mesh, at), [0, 0, 0]);
  all[1].visible = true; look(); assert.notDeepEqual(corner(people, mesh, at), [0, 0, 0]); assert.equal(people.sample.woven, woven);
  // Another coat is other pieces: this one is woven anew, in the same picture.
  all[1].geometry = ball; look(); assert.equal(people.sample.woven, woven + 1); assert.equal(people.sample.bodies, 1);
});

test('outside the picture the pieces are exactly as the game left them', () => {
  const scene = new T.Scene(), people = crowd(scene), root = body(scene), all = pieces(root); all[2].layers.set(4); all[3].material.transparent = true; scene.updateMatrixWorld();
  const held = () => all.map(o => [o.layers.mask, o.visible, o.material.uuid, o.geometry.uuid, o.castShadow]), was = held(), eye = new T.Layers();
  people.gather([root]); assert.deepEqual(held(), was); assert.equal(people.group.visible, false);
  people.on(); assert.ok(people.group.visible); assert.deepEqual(all.filter(o => o.layers.test(eye)), [all[3]], '看得透的那块要自己画，其余都不再单独画');
  people.off(); assert.deepEqual(held(), was); assert.equal(people.group.visible, false);
  people.release(); assert.deepEqual(held(), was); assert.ok(!scene.children.includes(people.group));
});

test('a crowd arriving at once is woven over a few pictures, and one that has gone is dropped', () => {
  const scene = new T.Scene(), people = crowd(scene), all = Array.from({ length: 10 }, (_, i) => body(scene, i * 2)), look = roots => { scene.updateMatrixWorld(); people.gather(roots); return people.sample.bodies; };
  assert.deepEqual([1, 2, 3, 4, 5].map(() => look(all)), [3, 6, 9, 10, 10]);
  // Everyone has a stretch of the table alone, also after some have left and others came.
  const spans = () => people.group.children.map(m => { const p = m.geometry.attributes.part.array; return [p[0], p.at(-1)]; }).sort((a, b) => a[0] - b[0]);
  for (let i = 0; i < 700; i++) look(all.slice(3)); assert.equal(people.group.children.length, 7);
  const more = [...all.slice(3), body(scene, 40, 30), body(scene, 44, 5)]; for (let i = 0; i < 3; i++) look(more);
  const s = spans(); assert.equal(s.length, 9); for (let i = 1; i < s.length; i++) assert.ok(s[i][0] > s[i - 1][1], '两个人用了同一段');
});

test('only a plain coloured material is woven in', () => {
  const m = o => new T.MeshLambertMaterial(o); assert.ok(simple(m()));
  for (const o of [{ transparent: true }, { map: new T.Texture() }, { side: T.DoubleSide }, { alphaTest: .5 }, { visible: false }, { depthWrite: false }]) assert.ok(!simple(m(o)), Object.keys(o)[0]);
  assert.ok(!simple(new T.MeshBasicMaterial())); const mine = m(); assert.ok(!simple(mine, new WeakSet([mine])));
});

test('what stands still is not drawn into the shadow map again', () => {
  const scene = new T.Scene(), sort = sorter(), house = new T.Mesh(box), door = new T.Mesh(box), cat = new T.Mesh(box); for (const o of [house, door, cat]) { o.castShadow = true; scene.add(o); }
  let turn = 0; const go = (n, f = () => {}) => { let again = 0; while (n--) { turn++; cat.position.x = Math.sin(turn); f(); scene.updateMatrixWorld(); if (sort(scene)) again++; } return again; };
  assert.ok(go(10) <= 3); assert.equal(go(300), 0, '没有东西变，静止的影子不该重画');
  assert.ok(house.layers.mask & STILL && door.layers.mask & STILL); assert.ok(cat.layers.mask & MOVING);
  // A door swings: its shadow leaves the still map once, and comes back once it has been calm.
  assert.ok(go(AGAIN, () => { door.rotation.y += .1; }) <= 2); assert.ok(door.layers.mask & MOVING); assert.equal(go(CALM - 5), 0); assert.equal(go(20), 1); assert.ok(door.layers.mask & STILL);
  scene.remove(house); assert.equal(go(1), 1, '拆掉的东西不能留下影子'); scene.add(house); assert.equal(go(1), 1); assert.equal(go(30), 0);
});

test('the kept shadows are used while the light is still, and the renderer gets its own drawing back', () => {
  const scene = new T.Scene(), sun = new T.DirectionalLight(), house = new T.Mesh(box), log = []; house.castShadow = true; scene.add(house, sun); scene.updateMatrixWorld();
  const own = { render() { sun.shadow.map ??= { width: 8, height: 8, dispose() {} }; log.push(sun.shadow.camera.layers.mask); renderer.clear(); sun.shadow.needsUpdate = false; } }, clear = () => log.push('清空');
  const gl = { blitFramebuffer() { log.push('抄静止的'); } }, draw = own.render, mask = sun.shadow.camera.layers.mask;
  const renderer = { shadowMap: own, clear, getContext: () => gl, properties: { get: () => ({}) }, state: { bindFramebuffer() {} } }, shades = keepShadows(renderer, scene, sun);
  const go = () => { log.length = 0; sun.shadow.needsUpdate = true; own.render([sun], scene, null); return [...log]; };
  assert.deepEqual(go(), [STILL, '清空', MOVING, '抄静止的']); assert.deepEqual(go(), [MOVING, '抄静止的']);
  shades.stale(); assert.deepEqual(go(), [STILL, '清空', MOVING, '抄静止的']);
  assert.equal(sun.shadow.camera.layers.mask, mask); assert.equal(renderer.clear, clear);
  // Another scene, a portrait for one, is none of its business.
  log.length = 0; own.render([sun], new T.Scene(), null); assert.deepEqual(log, [mask, '清空']);
  shades.release(); assert.equal(own.render, draw); assert.equal(house.layers.mask, 1);
});
