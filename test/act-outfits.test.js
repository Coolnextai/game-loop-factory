// The hero's clothes (outfits.js, rack.js, wardrobe-view.js): whole and mixed, looks only, and nobody in the training
// ground stands there as a bare body.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import * as T from 'three';
import { loadLibrary } from '../src/act/clips.js';
import { createFigure } from '../src/act/figure.js';
import { OUTFITS, SLOTS, tidyOutfit, wholeOutfit, outfitKey, cutOf } from '../src/act/outfits.js';
import { dressUp } from '../src/act/wardrobe-view.js';
import { suit } from '../src/act/uniform.js';
import { checkRack, createRack } from '../src/act/rack.js';
import { bodiesOf, bodyOf } from '../src/act/bodies.js';
import { makeScene, run } from '../src/act/sim.js';

await R.init();
const read = (p) => JSON.parse(fs.readFileSync(new URL('../src/act/' + p, import.meta.url), 'utf8'));
const lib = loadLibrary(read('anim/ual.json')), yard = read('levels/yard.json');
const still = { pose: 'idle', t: 0, speed: 0, vy: 0, below: 0, acc: 0, turn: 0, armed: false, fight: null };
/** A person of plain blocks, with a hat that sits above the brow. */
function person(rig) {
  const out = {};
  for (const m of rig.bodyMeshes) {
    const boxes = m.parent.name === 'Head' ? [[.4, .25, .4, .1], [.6, .1, .5, .3]] : [[.15, .15, .15, 0]], P = [], C = [];
    for (const [w, h, d, y] of boxes) { const g = new T.BoxGeometry(w, h, d).translate(0, y, 0).toNonIndexed(); P.push(...g.attributes.position.array); }
    for (let i = 0; i < P.length; i++) C.push(.5);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.computeVertexNormals();
    out[m.parent.name] = new T.Mesh(g);
  }
  return out;
}
const count = (root) => { let n = 0; root.traverse((o) => { if (o.isMesh) n++; }); return n; };
const make = () => { const m = createFigure(lib, { weapon: null }), who = person(m.rig); return { m, who, kit: { ...who, drawing: 'cel' }, dress: dressUp(m.rig) }; };

test('四套衣服每一格都有东西，合身，不会比人大出一圈；乱写的选择回到旅人', () => {
  const { m, who } = make();
  for (const o of OUTFITS.slice(1)) {
    const all = wholeOutfit(o.id), bones = m.rig.bodyMeshes.map((x) => x.parent.name);
    for (const b of bones) {
      const g = cutOf(all, b, who[b]); assert.ok(g, `${o.name} ${b} 没有做`);
      assert.ok([...g.attributes.position.array].every(Number.isFinite), `${o.name} ${b}`);
      g.computeBoundingBox(); const { min, max } = g.boundingBox;
      if (b !== 'Head') assert.ok(Math.max(max.x, -min.x, max.z, -min.z) < .45, `${o.name} ${b} 太大`);
      if (/^(ball|foot)/.test(b)) assert.ok(m.rig.rest[b].y + min.y > -.03, `${o.name} ${b} 踩进地里`);
    }
    for (const [slot] of SLOTS) assert.ok(o[slot], `${o.name} ${slot} 没有名字`);
  }
  assert.deepEqual(tidyOutfit({ head: 'nobody', body: 'mage' }), { head: 'own', body: 'mage', legs: 'own' });
  assert.deepEqual(tidyOutfit(null), wholeOutfit('own'));
});

test('换别的帽子时羽毛帽真的摘下来，脸还在；只换腿脚不动头和身', () => {
  const { who } = make(), hat = (g) => { g.computeBoundingBox(); return g.boundingBox.max.y; };
  const bare = cutOf({ ...wholeOutfit('own'), head: 'archer' }, 'Head', who.Head);
  const p = bare.attributes.position; let wide = 0, face = 0;
  for (let i = 0; i < p.count; i++) { if (Math.abs(Math.abs(p.getX(i)) - .3) < 1e-6 && Math.abs(Math.abs(p.getZ(i)) - .25) < 1e-6) wide++; if (Math.abs(Math.abs(p.getX(i)) - .2) < 1e-6 && Math.abs(Math.abs(p.getZ(i)) - .2) < 1e-6) face++; }
  assert.equal(wide, 0, '旧帽子还在'); assert.ok(face > 0, '脸没了'); assert.ok(hat(bare) > .3);
  const legs = { ...wholeOutfit('own'), legs: 'tamer' };
  assert.equal(cutOf(legs, 'Head', who.Head), null); assert.equal(cutOf(legs, 'spine_03', who.spine_03), null); assert.ok(cutOf(legs, 'calf_l', who.calf_l));
});

test('来回换不会越换越多：换一百次后身上的件数和材质不变，换回旅人就是原来的样子', () => {
  const { m, who, kit, dress } = make(); dress.wear(kit, who, wholeOutfit('own')); const first = count(m.root), mats = m.rig.mats.length;
  const ids = OUTFITS.map((o) => o.id);
  for (let i = 0; i < 100; i++) assert.ok(dress.wear(kit, who, { head: ids[i % 5], body: ids[(i * 2) % 5], legs: ids[(i * 3) % 5] }));
  dress.wear(kit, who, wholeOutfit('own'));
  assert.equal(count(m.root), first); assert.equal(m.rig.mats.length, mats); assert.equal(dress.worn, 'own.own.own');
  assert.equal(dress.wear(null, who, wholeOutfit('mage')), null, '画没装好时不穿'); assert.equal(dress.worn, '');
});

test('斗篷跑起来往后扬，停下来落回去，哪一刻都不穿到身子前面，也不会翻成一块板', () => {
  const { m, who, kit, dress } = make(); dress.wear(kit, who, wholeOutfit('night'));
  const cape = dress.cloak, lift = () => { const v = new T.Vector3(0, -.2, 0).applyMatrix4(cape[3].matrixWorld), top = new T.Vector3().applyMatrix4(cape[0].matrixWorld); return Math.atan2(top.z - v.z, top.y - v.y); };
  const go = (speed, secs) => { let most = -9, least = 9; for (let t = 0; t < secs; t += 1 / 60) { m.root.position.z += speed / 60; m.update({ ...still, pose: speed ? 'run' : 'idle', speed, fwd: 1, t }, 1 / 60); m.root.updateMatrixWorld(true); dress.step(1 / 60); m.root.updateMatrixWorld(true); const a = lift(); if (t > .4) { most = Math.max(most, a); least = Math.min(least, a); } } return [least, most]; };
  const rest = go(0, 1.5), fast = go(5.2, 1.5), dash = go(12, .8), after = go(0, 2.5);
  assert.ok(rest[0] > -.05 && rest[1] < .35, `站着 ${rest}`); assert.ok(fast[1] > rest[1] + .15, `跑 ${fast}`);
  assert.ok(dash[1] < 1.35, `猛冲 ${dash}`); assert.ok(lift() < rest[1] + .08, `停下 ${after}`);
  dress.wear(kit, who, wholeOutfit('mage')); let left = 0; m.root.traverse((o) => { if (cape.includes(o)) left++; }); assert.equal(left, 0, '换下来的斗篷还挂着');
});

test('衣架：走近按互动整套换上，再按换回来；只是样子，人和血量一点不变', () => {
  const hero = { feet: [0, 0, 0] }, rack = createRack({ level: { rack: [{ set: 'night', at: [0, 1] }, { set: 'mage', at: [5, 0] }] }, hero });
  assert.equal(rack.act(), '换上夜行'); rack.step(.016, { talkPressed: true }); assert.equal(outfitKey(rack.outfit), 'night.night.night'); assert.equal(rack.act(), '换回旅人');
  rack.step(.016, { talkPressed: true }); assert.equal(outfitKey(rack.outfit), 'own.own.own');
  hero.feet = [20, 0, 0]; assert.equal(rack.reach(), Infinity); rack.step(.016, { talkPressed: true }); assert.equal(outfitKey(rack.outfit), 'own.own.own');
  assert.equal(checkRack([{ set: 'nobody', at: [0, 0] }, { set: 'mage' }]).length, 2); assert.deepEqual(checkRack(yard.rack), []);
  const spot = yard.views.wardrobe.at, trace = (set) => {
    const sc = makeScene(R, yard, { at: spot, combat: true }); const r = sc.mods.find((x) => x.id === 'rack'); r.put(wholeOutfit(set)); const out = [];
    run(sc, 2, (t) => ({ move: t < 1 ? [.6, -.4] : [0, 0], attack: t > 1.2 && t < 1.3 })); const H = sc.cb.hero; out.push(...H.ch.feet, H.hp, H.hpMax, H.ch.T.radius, H.ch.T.height); return out;
  };
  assert.deepEqual(trace('mage'), trace('own'));
});

test('训练场默认就是赛璐璐，里面没有一个光身子的人', () => {
  assert.equal(yard.parts.artStyle, 'cel');
  const bodies = bodiesOf(yard.bodies), sc = makeScene(R, yard, { combat: true });
  for (const f of sc.cb.foes) {
    const b = bodyOf(f.def, bodies); if (['quad', 'made', 'soldier'].includes(b.frame)) continue;
    assert.ok(yard.foeKinds[f.type]?.uniform, `${f.id}（${f.def.name}）光着身子`);
  }
  for (const id of new Set(Object.values(yard.foeKinds).map((k) => k.uniform).filter(Boolean))) for (const scale of [1, 1.4]) {
    const m = createFigure(lib, { scale }), worn = suit(m.rig, id); m.root.updateMatrixWorld(true);
    assert.ok(worn.length >= 14, `${id} 只有 ${worn.length} 件`); assert.ok(m.rig.bodyMeshes.every((x) => !x.visible));
    const box = new T.Box3(); for (const w of worn) box.union(new T.Box3().setFromObject(w));
    assert.ok(box.min.y > -.12 * scale && box.max.y < 2.6 * scale && box.max.y > 1.75 * scale, `${id} ×${scale}：${box.min.y.toFixed(2)} 到 ${box.max.y.toFixed(2)}`);
  }
});
