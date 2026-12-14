// Gear on the body (plan SC.8, src/act/looks.js and gear.js): every gear item in every level shows on a socket;
// what the hero wears is what is drawn, the weapon being the one really in the hand (a throw empties it); a new
// coat is a look in data, not code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { LOOKS, SOCKETS, lookOf, weaponLook, wornLooks, checkLooks } from '../src/act/looks.js';
import { WEAPONS } from '../src/act/combat.js';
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
