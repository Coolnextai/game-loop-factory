// Swapping a state's clip and a weapon's look (plan SU.7): the game's own table over the base's, read by the
// figure and the gear, carried into every level of the game; the check refuses a clip the pack does not have and a
// look on a socket the body has not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { CLIPS } from '../src/act/anim/names.js';
import { loadLibrary } from '../src/act/clips.js';
import { createFigure, clipsOf } from '../src/act/figure.js';
import { dressFigure } from '../src/act/gear.js';
import { BODIES, bodiesOf } from '../src/act/bodies.js';
import { LOOKS, looksOf, wornLooks } from '../src/act/looks.js';
import { buildLevel } from '../src/act/level.js';
import { withGame } from '../src/act/trip.js';
import { configOf, contextOf, setValue, checksOf } from '../src/act/config.js';

const raw = JSON.parse(fs.readFileSync(new URL('../src/act/anim/ual.json', import.meta.url), 'utf8'));
const lib = loadLibrary(raw);
const level = (n) => JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${n}.json`, import.meta.url), 'utf8'));
const flat = () => 0;

test('the clip names the studio offers are the pack\'s, every one (names.js made from ual.json)', () => {
  assert.deepEqual(CLIPS, Object.fromEntries(Object.entries(raw.clips).map(([k, c]) => [k, c.dur])));
});

test('a state\'s clip: the game\'s if the pack has it, else the base\'s (a stand-in its stand-in)', () => {
  const base = clipsOf(lib);
  assert.equal(base.idle, BODIES.man.states.idle);
  assert.equal(clipsOf(lib, { idle: 'Idle_Talking_Loop' }).idle, 'Idle_Talking_Loop');
  assert.equal(clipsOf(lib, { idle: 'Moonwalk' }).idle, base.idle, 'not in the pack: the base one');
  assert.equal(clipsOf(lib, { idle: { standin: 'Sitting_Idle_Loop', want: 'x' } }).idle, 'Sitting_Idle_Loop');
  for (const k of Object.keys(BODIES.man.states)) assert.ok(lib.clips[base[k]], `${k}: ${base[k]} is in the pack`);
});

test('the figure plays the swapped clip: standing still with another idle, the head is where that clip has it', () => {
  const stand = (states) => {
    const fig = createFigure(lib, { states });
    for (let t = 0; t < 1.5; t += 1 / 60) fig.update({ pose: 'idle', speed: 0, t, acc: 0, turn: 0 }, 1 / 60, { pos: [0, 0, 0], yaw: 0, ground: flat });
    return fig.joint('Head');
  };
  const a = stand(null); const same = stand({ idle: BODIES.man.states.idle }); const b = stand({ idle: 'Sitting_Idle_Loop' });
  assert.ok(a.distanceTo(same) < 1e-6, 'the base clip named again: no change');
  assert.ok(a.y - b.y > 0.3, `sitting for idle lowers the head (${a.y.toFixed(2)} → ${b.y.toFixed(2)})`);
});

test('a weapon\'s look changed: its boxes are what is drawn, put away at the hip when the game says so', () => {
  const long = { sheath: 'hip', parts: [{ size: [0.04, 1.2, 0.11], at: [0, 0.6, 0], color: '#123456' }] };
  const looks = looksOf({ cutlass: long });
  assert.equal(LOOKS.cutlass.sheath !== 'hip' || LOOKS.cutlass.parts.length !== 1, true, 'the base list itself is not changed');
  const worn = wornLooks({}, new Map(), 'cutlass', looks);
  assert.deepEqual(worn.weapon.parts, long.parts);
  const fig = createFigure(lib, { weapon: 'blade' });
  const d = dressFigure(fig.rig); d.wear({ weapon: worn.weapon });
  const boxes = (g) => { const out = []; g.traverse((o) => o.geometry && out.push(o.geometry.parameters.height)); return out; };
  assert.deepEqual(boxes(fig.rig.inHand), [1.2], 'in the hand');
  assert.deepEqual(boxes(fig.rig.onHip), [1.2], 'put away: at the hip');
  assert.deepEqual(boxes(fig.rig.onBack), [], 'not on the back');
  // changed again (only the colour): drawn again
  const red = { ...worn.weapon, parts: [{ ...long.parts[0], color: '#aa0000' }] };
  d.wear({ weapon: red });
  let col = null; fig.rig.inHand.traverse((o) => { if (o.material) col = '#' + o.material.color.getHexString(); });
  assert.equal(col, '#aa0000');
});

test('the game\'s tables reach the level and every dungeon of the game; the dungeon\'s own over them', () => {
  const camp = level('harbor');
  const game = { camp: { ...camp, bodies: { man: { states: { idle: 'Idle_Talking_Loop' } } }, looks: { cutlass: { sheath: 'hip' } } } };
  const L = buildLevel(game.camp);
  assert.deepEqual(L.bodies, game.camp.bodies); assert.deepEqual(L.looks, game.camp.looks);
  assert.equal(bodiesOf(L.bodies).man.states.idle, 'Idle_Talking_Loop');
  assert.equal(bodiesOf(L.bodies).man.states.walk, BODIES.man.states.walk, 'the rest from the base');
  assert.equal(looksOf(L.looks).cutlass.sheath, 'hip'); assert.deepEqual(looksOf(L.looks).cutlass.parts, LOOKS.cutlass.parts);
  const d = withGame({ name: 'cave', pieces: [], looks: { cutlass: { name: '洞里的刀' } } }, game.camp);
  assert.deepEqual(d.bodies, game.camp.bodies);
  assert.deepEqual(d.looks.cutlass, { sheath: 'hip', name: '洞里的刀' });
  assert.equal(withGame({ name: 'cave', pieces: [] }, camp).bodies, undefined, 'nothing changed: nothing carried');
});

test('the studio\'s way in: a clip and boxes set through the config; the check refuses a clip not in the pack and a bad socket', () => {
  const camp = level('harbor'); const game = { camp, dungeons: {} };
  const cfg = configOf('harbor', game);
  const body = cfg.find((c) => c.id === 'body'); const look = cfg.find((c) => c.id === 'look');
  assert.equal(body.sources.clips, CLIPS, 'a clip field comes with the pack\'s names');
  assert.ok(body.entries[0].standins, 'stand-ins are marked');
  assert.ok(look.entries.every((e) => e.view?.kind === 'look'), 'every look can be shown');
  const ctx = contextOf('harbor', game);
  assert.ok(!setValue(ctx, { op: 'set', of: 'body', id: 'man', k: 'idle', v: 'Idle_Talking_Loop' }).why);
  assert.match(setValue(ctx, { op: 'set', of: 'body', id: 'man', k: 'idle', v: 'Moonwalk' }).why, /动作库里没有/);
  assert.ok(setValue(ctx, { op: 'set', of: 'look', id: 'cutlass', k: 'sheath', v: 'chest' }).why, 'a blade is not put away on the chest');
  assert.deepEqual(checksOf('harbor', game), []);
  // written by hand into the data (the chat, a file): the check still finds them
  const bad = { camp: { ...camp, bodies: { man: { states: { idle: 'Moonwalk' } } }, looks: { cutlass: { sheath: 'chest' } } }, dungeons: {} };
  const said = checksOf('harbor', bad).join('\n');
  assert.match(said, /Moonwalk/); assert.match(said, /cutlass|弯刀/);
});
