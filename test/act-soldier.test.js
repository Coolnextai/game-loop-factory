// The army's whiteboxes (soldier.js): on the hero's skeleton, as big as what is hit, every hand on what it holds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import { loadLibrary } from '../src/act/clips.js';
import { createSoldier, drill, SOLDIERS } from '../src/act/soldier.js';
import { armour } from '../src/act/host-art.js';
import { ARMY, bodiesOf, checkBodies, colliderOf } from '../src/act/bodies.js';

const read = (p) => JSON.parse(fs.readFileSync(new URL('../src/act/' + p, import.meta.url), 'utf8'));
const lib = loadLibrary(read('anim/ual.json')), yard = read('levels/yard.json'), list = bodiesOf(yard.bodies);
const idle = { pose: 'idle', speed: 0, vy: 0, below: 0, acc: 0, turn: 0, fight: null };
const make = (id, dress = null) => { const b = list['army-' + id]; return createSoldier(lib, id, { height: b.collider.height, dress }); };
const env = (motion = {}) => ({ pos: [0, 0, 0], yaw: 0, ground: () => ({ y: 0, n: [0, 1, 0] }), motion });
const run = (s, anim, secs, motion) => { for (let t = 0; t < secs; t += 1 / 30) s.update(anim, 1 / 30, env(typeof motion === 'function' ? motion(t) : motion)); s.root.updateMatrixWorld(true); };
/** Where the drawn vertices are now, of the bones `of` passes. */
function points(s, of = () => true) {
  const { mesh } = s, G = mesh.geometry.attributes, S = mesh.skeleton, M = new T.Matrix4(), out = [];
  for (let i = 0; i < G.position.count; i++) {
    const k = G.skinIndex.getX(i); if (!of(S.bones[k].name)) continue;
    out.push(new T.Vector3().fromBufferAttribute(G.position, i).applyMatrix4(M.multiplyMatrices(S.bones[k].matrixWorld, S.boneInverses[k])));
  }
  return out;
}
const top = (p) => Math.max(...p.map((v) => v.y)), low = (p) => Math.min(...p.map((v) => v.y));

test('八种兵都有白模，训练场里的身体表没有写错', () => {
  assert.deepEqual(Object.keys(SOLDIERS).sort(), [...ARMY].sort());
  assert.deepEqual(checkBodies(list, Object.keys(lib.clips)), []);
  assert.match(checkBodies(bodiesOf({ x: { name: '错', frame: 'soldier', soldier: 'nobody', collider: { radius: 1, height: 1, crouch: 1 } } })).join(), /没有这种兵/);
});

test('看到多大就打到多大：头顶和碰撞一样高，身子不比碰撞宽出一只手，脚踩在地上，六头身', () => {
  for (const id of ARMY) {
    const s = make(id), c = list['army-' + id].collider; run(s, idle, .6);
    const cart = id === 'engine' || id === 'mortar', held = new Set(['tool', 'flag', 'cape', 'bolt', 'gun']);
    const body = points(s, (n) => !held.has(n)), crown = top(points(s, (n) => (id === 'mortar' ? n === 'bed' || n === 'gun' : n === 'Head')));
    assert.ok(Math.abs(crown - c.height) < .16, `${id} 高 ${crown.toFixed(2)}，碰撞 ${c.height}`);
    assert.ok(Math.abs(low(body)) < .05, `${id} 脚底 ${low(body).toFixed(3)}`);
    if (!cart) assert.ok(Math.max(...points(s, (n) => /pelvis|spine|Head|trunk/.test(n)).map((v) => Math.abs(v.x))) < c.radius + .1, id);
    const head = points(s, (n) => n === 'Head').filter((v) => v.y > 0), feet = id === 'lancer' ? 0 : low(points(s, (n) => /foot|ball/.test(n)));
    if (['standard', 'shooter', 'sapper', 'pavise'].includes(id)) { const h = top(head) - feet, k = h / (.3 * s.rig.root.scale.x); assert.ok(k > 5.7 && k < 6.8, `${id} ${k.toFixed(1)} 头身`); }
  }
  assert.ok(colliderOf(yard.foeKinds['m-king'], list).height > 2.7);
});

test('手一直握着手里的东西：站、走、打、举旗、上弦、绞盘，哪一刻都不脱手', () => {
  const holds = { standard: [['r', 'tool'], ['l', 'flag']], king: [['r', 'tool'], ['l', 'flag']], pavise: [['l', 'tool'], ['r', 'tool']], sapper: [['r', 'tool'], ['l', 'tool']], shooter: [['r', 'tool'], ['l', 'tool']], lancer: [['r', 'tool']], engine: [['r', 'gun'], ['l', 'gun']], mortar: [['r', 'winch'], ['l', 'winch']] };
  for (const id of ARMY) for (const speed of [0, 3]) {
    const s = make(id), m = {}; let worst = 0;
    for (let t = 0; t < 7; t += 1 / 30) {
      drill(id, t, m); s.update({ ...idle, pose: speed ? 'walk' : 'idle', speed }, 1 / 30, env(m));
      if (Math.round(t * 30) % 6) continue; s.root.updateMatrixWorld(true);
      for (const [h, prop] of holds[id]) {
        const palm = new T.Vector3(0, .08, 0).applyMatrix4(s.rig.B('hand_' + h).matrixWorld);
        const at = s.props[prop].worldToLocal(palm.clone()), shaft = prop === 'flag' || prop === 'tool' && ['standard', 'king', 'sapper', 'lancer'].includes(id);
        worst = Math.max(worst, id === 'shooter' ? Math.hypot(at.x, at.y) + Math.max(0, Math.abs(at.z) - .5) : shaft ? Math.hypot(at.x, at.z) + Math.max(0, Math.abs(at.y) - .6) : Math.min(...points(s, (n) => n === prop).map((v) => v.distanceTo(palm))));
      }
    }
    assert.ok(worst < .2, `${id} 走 ${speed}：离手最远 ${worst.toFixed(2)} 米`);
  }
});

test('一个兵只画一次；倒地时人和手里的东西都落到地上', () => {
  for (const id of ARMY) {
    const s = make(id); let meshes = 0; s.root.traverse((o) => { meshes += !!o.isMesh; }); assert.equal(meshes, 1, id);
    run(s, idle, .5); run(s, { ...idle, fight: { pose: 'down', t: 1, u: 1 } }, 2);
    const man = points(s, (n) => n === 'Head'); assert.ok(top(man) < (id === 'lancer' ? 1.1 : .75), `${id} 头还在 ${top(man).toFixed(2)}`);
    if (s.props.tool) assert.ok(top(points(s, (n) => n === 'tool')) < 1.2, id);
    run(s, { ...idle, fight: { pose: 'gone' } }, .1); assert.equal(s.root.visible, false);
  }
});

test('砍下去的那一下，家伙真的到了面前；抛石车的长臂往上甩，不往地里钻', () => {
  for (const id of ['standard', 'king', 'sapper', 'lancer', 'pavise']) {
    const s = make(id); run(s, idle, .4, { stroke: -1 }); const far = () => Math.max(...points(s, (n) => n === 'tool').map((v) => v.z)), was = far();
    run(s, idle, .1, { stroke: 1 }); assert.ok(far() > was + .15 && far() > .7, `${id} ${was.toFixed(2)} → ${far().toFixed(2)}`);
  }
  const s = make('mortar'); let deep = 9, high = 0;
  for (let t = 0; t < 7; t += 1 / 30) { s.update(idle, 1 / 30, env(drill('mortar', t))); s.root.updateMatrixWorld(true); const p = points(s, (n) => n === 'gun'); deep = Math.min(deep, low(p)); high = Math.max(high, top(p)); }
  assert.ok(deep > .3 && high > 2.9, `${deep.toFixed(2)} ${high.toFixed(2)}`);
});

test('穿上盔甲还是那副身子：同一副骨架、只画一次、每种兵的家伙都在、不比光身子矮', () => {
  for (const id of ARMY) {
    const plain = make(id), s = make(id, armour); let meshes = 0; s.root.traverse((o) => { meshes += !!o.isMesh; }); assert.equal(meshes, 1);
    assert.deepEqual(s.mesh.skeleton.bones.map((b) => b.name), plain.mesh.skeleton.bones.map((b) => b.name));
    const used = (x) => { const G = x.mesh.geometry.attributes.skinIndex, on = new Set(); for (let i = 0; i < G.count; i++) on.add(x.mesh.skeleton.bones[G.getX(i)].name); return on; };
    for (const name of Object.keys(s.props)) if (name !== 'cape') assert.ok(used(s).has(name), `${id} 少了 ${name}`);
    run(s, idle, .6); run(plain, idle, .6); const head = (x) => top(points(x, (n) => n === 'Head'));
    assert.ok(head(s) > head(plain) - .05, `${id} ${head(s).toFixed(2)} ${head(plain).toFixed(2)}`);
    assert.ok(Math.abs(low(points(s, (n) => /foot|w\d|2$/.test(n)))) < .09, `${id} 脚底 ${low(points(s, (n) => /foot|w\d|2$/.test(n))).toFixed(2)}`);
  }
});

test('远处的兵隔帧动，走的路和时间不少；出手换姿势那一下不拖', () => {
  const near = make('sapper', armour), far = make('sapper', armour); far.detail(50);
  const walk = { ...idle, pose: 'walk', speed: 2 };
  for (let i = 0; i < 91; i++) { near.update(walk, 1 / 30, env()); far.update(walk, 1 / 30, env()); }
  near.root.updateMatrixWorld(true); far.root.updateMatrixWorld(true);
  const foot = (s) => new T.Vector3().setFromMatrixPosition(s.rig.B('foot_l').matrixWorld);
  assert.ok(foot(near).distanceTo(foot(far)) < .12, foot(near).distanceTo(foot(far)).toFixed(2));
  far.update({ ...walk, fight: { pose: 'gone' } }, 1 / 30, env()); assert.equal(far.root.visible, false);
  let moved = 0, was = null; far.reset(); for (let i = 0; i < 30; i++) { far.update(walk, 1 / 30, env()); const q = far.rig.B('calf_l').quaternion.clone(); if (was && !q.equals(was)) moved++; was = q; }
  assert.ok(moved < 12 && moved > 6, `三十帧里动了 ${moved} 次`);
});
