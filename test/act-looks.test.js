// Gear on the body (plan SC.8, src/act/looks.js and gear.js): every gear item in every level shows on a socket;
// what the hero wears is what is drawn, the weapon being the one really in the hand (a throw empties it); a new
// coat is a look in data, not code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { LOOKS, SOCKETS, lookOf, weaponLook, wornLooks, checkLooks } from '../src/act/looks.js';
import { WEAPONS, deepOf } from '../src/act/combat.js';
import { loadLibrary } from '../src/act/clips.js';
import { createFigure } from '../src/act/figure.js';
import { dressFigure } from '../src/act/gear.js';

const dir = new URL('../src/act/levels/', import.meta.url);
const levels = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8')));
const allItems = levels.flatMap((l) => l.items || []);
const lib = loadLibrary(JSON.parse(fs.readFileSync(new URL('../src/act/anim/ual.json', import.meta.url), 'utf8')));

test('every look sits on a socket, every weapon in the fight and every gear item in every level has one', () => {
  assert.ok(allItems.some((i) => i.kind === 'gear'), 'there is gear to check');
  assert.deepEqual(checkLooks(allItems, WEAPONS), []);
});

test('a look missing, a socket missing: the check names them', () => {
  const bad = checkLooks([{ id: 'hat', name: '帽子', kind: 'gear', slot: 'head', look: 'hat' }], { ...WEAPONS, axe: {} },
    { ...LOOKS, belt: { socket: 'waist', parts: [{ size: [1, 1, 1], at: [0, 0, 0], color: '#000' }] } });
  assert.ok(bad.some((b) => /belt.*waist/.test(b)), bad.join('\n'));
  assert.ok(bad.some((b) => /axe/.test(b)));
  assert.ok(bad.some((b) => /帽子/.test(b)));
});

test('an item\'s look: its own, else by its slot; a colour of its own on the first part; not gear shows nothing', () => {
  assert.equal(lookOf({ kind: 'gear', slot: 'weapon', fight: { weapon: 'spear' } }).id, 'spear');
  assert.equal(lookOf({ kind: 'gear', slot: 'body' }).id, 'vest');
  const red = lookOf({ kind: 'gear', slot: 'body', look: { base: 'vest', color: '#a33' } });
  assert.equal(red.parts[0].color, '#a33'); assert.equal(LOOKS.vest.parts[0].color !== '#a33', true, 'the list itself unchanged');
  assert.equal(lookOf({ kind: 'relic' }), null);
  assert.equal(weaponLook('nothing').id, 'blade'); assert.equal(weaponLook('fists'), null, 'bare fists show nothing');
});

test('worn: the weapon from the fight, the coat and charm from the slots', () => {
  const items = new Map(allItems.map((i) => [i.id, i]));
  const w = wornLooks({ weapon: 'spear', body: 'jacket', charm: null }, items, 'spear');
  assert.equal(w.weapon.id, 'spear'); assert.equal(w.body.id, 'vest'); assert.equal(w.charm, undefined);
  // thrown: the slot may still say spear for a moment, the hand is what counts
  assert.equal(wornLooks({ weapon: null }, items, 'blade').weapon.id, 'blade');
});

test('drawn on the figure: what is worn is on its socket, a change swaps it, the hand and the back hold the weapon', () => {
  const fig = createFigure(lib, { weapon: 'blade' });
  const d = dressFigure(fig.rig);
  const items = new Map(allItems.map((i) => [i.id, i]));
  d.wear(wornLooks({ body: 'jacket' }, items, 'cutlass'));
  assert.deepEqual(Object.keys(d.shown()).sort(), ['body', 'weapon']);
  assert.match(d.shown().weapon, /^cutlass/);
  assert.equal(fig.rig.inHand.children.length, 1); assert.equal(fig.rig.onBack.children.length, 1);
  assert.equal(d.sockets.chest.children.length, 1, 'the vest on the chest');
  d.wear(wornLooks({}, items, 'spear'));
  assert.match(d.shown().weapon, /^spear/); assert.equal(d.shown().body, undefined, 'the vest came off');
  assert.equal(d.sockets.chest.children.length, 0);
  // the spear is long: its tip well past the fist
  fig.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(fig.rig.inHand);
  assert.ok(box.getSize(new THREE.Vector3()).length() > 1.8, 'a spear, not a knife');
  // the figure still moves with it on (the rig's own blade is gone, not doubled)
  let blades = 0; fig.root.traverse((o) => { if (o.name === 'blade') blades++; });
  assert.equal(blades, 0);
  fig.update({ pose: 'idle', speed: 0, t: 0, acc: 0, turn: 0, armed: true }, 1 / 60, { pos: [0, 0, 0], yaw: 0, ground: () => ({ y: 0, n: [0, 1, 0] }) });
  assert.equal(SOCKETS.biped.hand, 'hand_r');
});

test('a long weapon in two hands: the left hand goes to the spear while it is drawn, and lets go when sheathed', () => {
  const fig = createFigure(lib, { weapon: 'blade' });
  const d = dressFigure(fig.rig);
  const items = new Map(allItems.map((i) => [i.id, i]));
  const flat = () => ({ y: 0, n: [0, 1, 0] });
  const gap = (armed) => {
    for (let t = 0; t < 0.6; t += 1 / 60) fig.update({ pose: 'idle', speed: 0, t, acc: 0, turn: 0, armed, fight: { pose: 'ready' } }, 1 / 60, { pos: [0, 0, 0], yaw: 0, ground: flat });
    const r = fig.joint('hand_r'); const l = fig.joint('hand_l');
    return l.distanceTo(r);
  };
  d.wear(wornLooks({}, items, 'spear'));
  const held = gap(true);
  assert.ok(Math.abs(held - LOOKS.spear.grip2) < 0.12, `left hand on the shaft: ${held.toFixed(2)} m from the right`);
  const away = gap(false);
  assert.ok(away > held + 0.1, `sheathed: the hands apart (${away.toFixed(2)})`);
  d.wear(wornLooks({}, items, 'cutlass'));
  assert.ok(gap(true) > held + 0.1, 'a cutlass in one hand');
});

// SC.16: a spear thrust posed by code. Over the blow the tip goes straight ahead along the line (not across, as a
// slash would), out to the weapon's reach once the step-in is added (攻击距离按枪尖算); the left hand stays on the
// shaft, sliding along it; the heavy one ends with the tip lifted (挑); from the air it goes down
test('a spear thrust: the tip drives straight ahead to the reach, the left hand rides the shaft, the heavy one lifts the tip', () => {
  const fig = createFigure(lib, { weapon: 'blade' });
  const d = dressFigure(fig.rig);
  const items = new Map(allItems.map((i) => [i.id, i]));
  d.wear(wornLooks({}, items, 'spear'));
  const tipAt = Math.max(...LOOKS.spear.parts.map((p) => p.at[1] + p.size[1] / 2));
  const flat = () => ({ y: 0, n: [0, 1, 0] }); const DT = 1 / 60;
  const play = (s) => {
    const W = s.windup; const A = s.active; const R = s.recover; const out = [];
    for (let t = 0; t < W + A + R; t += DT) {
      const [phase, u] = t < W ? ['windup', t / W] : t < W + A ? ['active', (t - W) / A] : ['recover', (t - W - A) / R];
      fig.update({ pose: 'idle', speed: 0, t, acc: 0, turn: 0, armed: true, fight: { pose: 'swing', swing: s.swing, form: s.form, deep: s.air ? 0 : deepOf(s), pitch: s.pitch, lift: !!s.lift, phase, u, step: 0, w: [W, A, R] } }, DT, { pos: [0, 0, 0], yaw: 0, ground: flat });
      fig.root.updateMatrixWorld(true);
      const tip = new THREE.Vector3(0, tipAt, 0).applyMatrix4(d.sockets.hand.matrixWorld);
      const r = fig.joint('hand_r'); const l = fig.joint('hand_l');
      // the left hand's distance from the shaft's line (through the right fist, toward the tip)
      const ax = tip.clone().sub(r).normalize(); const rl = l.clone().sub(r);
      const off = rl.clone().sub(ax.clone().multiplyScalar(rl.dot(ax))).length();
      out.push({ t, phase, tip, off });
    }
    return out;
  };
  const S = WEAPONS.spear;
  // (the running thrust is left out: its step is the run it carries, not a lunge)
  for (const s of [...S.combo, S.heavy]) {
    const tr = play(s);
    const far = tr.reduce((a, b) => (b.tip.z > a.tip.z ? b : a));
    // the step-in the blow takes (combat.js actIntent): the windup's second half at lunge speed, the blow easing off
    const step = s.lunge * s.windup / 2 + s.lunge * s.active * 0.75;
    const reach = s.reach ?? S.reach;
    assert.ok(Math.abs(far.tip.z + step - reach) < 0.4, `the tip out to ${(far.tip.z + step).toFixed(2)} m with the step, reach ${reach}`);
    assert.notEqual(far.phase, 'windup', 'furthest out in the blow, not before');
    for (const x of tr) assert.ok(Math.abs(x.tip.x) < 0.3, `straight ahead: the tip ${x.tip.x.toFixed(2)} m off the line at ${x.t.toFixed(2)} s`);
    const back = tr.filter((x) => x.phase === 'windup').at(-1); const first = tr[0];
    assert.ok(back.tip.z < first.tip.z - 0.05, 'drawn back before it drives');
    for (const x of tr.filter((y) => y.phase === 'active')) assert.ok(x.off < 0.1, `the left hand on the shaft (${x.off.toFixed(2)} m off it)`);
  }
  const lift = play(S.heavy);
  const out = lift.filter((x) => x.phase === 'active').at(-1); const top = lift.reduce((a, b) => (b.tip.y > a.tip.y ? b : a));
  assert.ok(top.tip.y > out.tip.y + 0.8 && top.phase === 'recover', `挑: the tip lifts from ${out.tip.y.toFixed(2)} to ${top.tip.y.toFixed(2)} m`);
  const down = play(S.air).filter((x) => x.phase === 'active').at(-1);
  assert.ok(down.tip.y < 0.4, `from the air the tip goes down (${down.tip.y.toFixed(2)} m)`);
});

// SR.2: a flintlock pistol on the library's own clips. Aimed, the barrel is on the aim's line (level, up, down),
// the gun at the height of the chest held out before it in both hands; reloading plays the reload clip; holstered,
// it hangs at the right hip
test('a pistol: aimed, the barrel along the aim, held out in both hands; reloading moves the hands; holstered at the right hip', () => {
  const fig = createFigure(lib, { weapon: 'blade' });
  const d = dressFigure(fig.rig);
  const items = new Map(allItems.map((i) => [i.id, i]));
  d.wear(wornLooks({}, items, 'pistol'));
  assert.deepEqual(d.shown(), { weapon: 'pistol:#4a4f55' });
  const flat = () => ({ y: 0, n: [0, 1, 0] }); const DT = 1 / 60;
  const pose = (fight, t, armed = true) => { fig.update({ pose: 'idle', speed: 0, t, acc: 0, turn: 0, armed, fight }, DT, { pos: [0, 0, 0], yaw: 0, ground: flat }); fig.root.updateMatrixWorld(true); };
  const barrel = () => { const m = d.sockets.hand.matrixWorld; const o = new THREE.Vector3(0, 0, 0).applyMatrix4(m); return new THREE.Vector3(0, 0, -1).applyMatrix4(m).sub(o).normalize(); };
  for (const deg of [0, 20, -20]) {
    for (let t = 0; t < 0.6; t += DT) pose({ pose: 'aim', form: 'pistol', k: 1, pitch: deg }, t);
    const ax = barrel(); const want = new THREE.Vector3(0, Math.sin(deg * Math.PI / 180), Math.cos(deg * Math.PI / 180));
    assert.ok(ax.angleTo(want) < 0.07, `aimed ${deg}°: the barrel ${(ax.angleTo(want) * 180 / Math.PI).toFixed(1)}° off the aim`);
    const r = fig.joint('hand_r'); const l = fig.joint('hand_l'); const neck = fig.joint('neck_01');
    assert.ok(r.z > neck.z + 0.3 && r.y > 1.0 && r.y < neck.y + 0.2, `held out before the chest (${r.y.toFixed(2)} m up, ${r.z.toFixed(2)} m out)`);
    assert.ok(l.distanceTo(r) < 0.2, `the left hand on it too (${l.distanceTo(r).toFixed(2)} m)`);
  }
  const at = [];
  for (let t = 0; t < 1.67; t += DT) { pose({ pose: 'reload', form: 'pistol', u: t / 1.67 }, t); at.push(fig.joint('hand_l')); }
  const far = Math.max(...at.map((p) => p.distanceTo(at[0])));
  assert.ok(far > 0.15, `reloading: the left hand works (${far.toFixed(2)} m)`);
  for (let t = 0; t < 0.6; t += DT) pose(null, t, false);
  assert.ok(!fig.rig.inHand.visible && fig.rig.onHip.visible && fig.rig.onHip.children.length === 1, 'away: in the holster');
  const hip = new THREE.Vector3().applyMatrix4(fig.rig.onHip.matrixWorld);
  assert.ok(hip.x < -0.1 && hip.y > 0.6 && hip.y < 1.1, `at the right hip (${hip.x.toFixed(2)}, ${hip.y.toFixed(2)})`);
});


// SR.2: crouched, the gun is still on the aim: the trunk keeps the clip's bearing over the crouched legs
test('a pistol aimed from a crouch: the barrel level on the aim, the trunk upright over the crouch', () => {
  const fig = createFigure(lib, { weapon: 'blade' });
  const d = dressFigure(fig.rig);
  d.wear(wornLooks({}, new Map(allItems.map((i) => [i.id, i])), 'pistol'));
  const flat = () => ({ y: 0, n: [0, 1, 0] }); const DT = 1 / 60;
  for (let t = 0; t < 0.8; t += DT) { fig.update({ pose: 'crouch', speed: 0, t, acc: 0, turn: 0, armed: true, fight: { pose: 'aim', form: 'pistol', k: 1, pitch: 0 } }, DT, { pos: [0, 0, 0], yaw: 0, ground: flat }); fig.root.updateMatrixWorld(true); }
  const m = d.sockets.hand.matrixWorld; const o = new THREE.Vector3().applyMatrix4(m);
  const ax = new THREE.Vector3(0, 0, -1).applyMatrix4(m).sub(o).normalize();
  assert.ok(ax.angleTo(new THREE.Vector3(0, 0, 1)) < 0.1, `crouched: the barrel ${(ax.angleTo(new THREE.Vector3(0, 0, 1)) * 180 / Math.PI).toFixed(1)}° off level`);
  const up = fig.joint('neck_01').sub(fig.joint('pelvis'));
  assert.ok(up.y / up.length() > 0.85, `the trunk upright (${(Math.acos(up.y / up.length()) * 180 / Math.PI).toFixed(0)}° from upright)`);
});
