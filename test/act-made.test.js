// A body made of parts (bodies.js 'made', made.js; SG.1): a game says in its own data what a creature the base
// has no frame for is made of and how it moves, and gets it: checked, in the game's body list beside the base's,
// with the collider it asked for, drawn and moved by code. Bodies here are made up for the test (no game's).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BODIES, bodiesOf, checkBodies, colliderOf, MADE_STATES } from '../src/act/bodies.js';
import { createMade, madeState } from '../src/act/made.js';
import { buildLevel } from '../src/act/level.js';

const DT = 1 / 60;
const roller = { name: '滚石', frame: 'made', move: 'roll', collider: { radius: 0.5, height: 1, crouch: 1 },
  parts: [{ shape: 'ball', size: [1], at: [0, 0.5, 0], color: '#888' }, { shape: 'box', size: [0.2, 0.1, 0.05], at: [0, 0.7, 0.5], role: 'keep' }] };
const bat = { name: '蝙蝠', frame: 'made', move: 'fly', hover: 1.5, collider: { radius: 0.3, height: 0.6, crouch: 0.6 },
  parts: [{ shape: 'ball', size: [0.3], at: [0, 0.3, 0] }, { shape: 'box', size: [0.5, 0.02, 0.3], at: [0.15, 0.3, 0], off: [0.25, 0, 0], role: 'wing' }, { shape: 'box', size: [0.5, 0.02, 0.3], at: [-0.15, 0.3, 0], off: [-0.25, 0, 0], role: 'wing' }] };
const bug = { name: '甲虫', frame: 'made', move: 'scuttle', collider: { radius: 0.4, height: 0.5, crouch: 0.5 },
  parts: [{ shape: 'box', size: [0.6, 0.25, 0.8], at: [0, 0.3, 0] }, ...[-1, 1].flatMap((s) => [-0.25, 0, 0.25].map((z) => ({ shape: 'cyl', size: [0.05, 0.4], at: [s * 0.3, 0.3, z], turn: [0, 0, s * 60], off: [0, -0.2, 0], role: 'leg' })))] };

test('a game\'s own bodies join the list, checked; the base stays as it was', () => {
  const list = bodiesOf({ roller, bat, bug });
  assert.deepEqual(checkBodies(list), []);
  assert.deepEqual(Object.keys(list.bat.states), MADE_STATES);
  assert.equal(list.man, BODIES.man);
  assert.equal(BODIES.roller, undefined);
  assert.deepEqual(colliderOf({ body: 'roller', scale: 2 }, list), { radius: 1, height: 2, crouchHeight: 2 });
});

test('what is wrong with a made body is said in words', () => {
  const bad = (b) => checkBodies(bodiesOf({ x: { ...roller, ...b } })).join('；');
  assert.match(bad({ move: 'swim' }), /动法 swim 不认识/);
  assert.match(bad({ parts: [] }), /没写由哪些零件/);
  assert.match(bad({ parts: [{ shape: 'star', size: [1], at: [0, 0, 0] }] }), /形状 star 不认识/);
  assert.match(bad({ parts: [{ shape: 'box', size: [1], at: [0, 0, 0] }] }), /box 的大小要 3 个正数/);
  assert.match(bad({ move: 'fly' }), /飞多高.*；.*翅膀|翅膀.*飞多高|飞多高/);
  assert.match(bad({ move: 'scuttle' }), /要有腿/);
});

test('a level with a body that is wrong does not build; a right one does, and its foe has the body\'s collider', () => {
  const spec = (b) => ({ bodies: { roller: b }, foeKinds: { rock: { base: 'dog', body: 'roller' } }, pieces: [{ kind: 'box', id: 'f', at: [0, -0.5, 0], size: [20, 1, 20] }, { kind: 'foe', id: 'r1', type: 'rock', at: [0, 0, 5] }] });
  assert.throws(() => buildLevel(spec({ ...roller, move: 'swim' })), /身体.*swim/);
  assert.throws(() => buildLevel({ ...spec(roller), foeKinds: { rock: { base: 'dog', body: 'nothing' } } }), /没有叫 nothing 的身体/);
  const L = buildLevel(spec(roller));
  assert.equal(L.foes.length, 1);
});

test('it moves the way it says: a roller turns over, a flier hangs up and beats its wings, legs step', () => {
  const r = createMade(bodiesOf({ roller }).roller);
  for (let t = 0; t < 1; t += DT) r.update({ speed: 3 }, DT);
  assert.equal(r.state(), 'move');
  const ball = r.root.children[0].children[0].children[0].children[0]; // inner > lift > spinAt > spin
  assert.ok(Math.abs(ball.rotation.x - 3 / 0.5) < 0.2, `rolled ${ball.rotation.x}`);
  const b = createMade(bodiesOf({ bat }).bat);
  const wing = b.rig.wings[0].joint; const zs = new Set();
  for (let t = 0; t < 1; t += DT) { b.update({ speed: 0 }, DT); zs.add(wing.rotation.z.toFixed(2)); }
  assert.ok(b.root.children[0].children[0].position.y > 1.3, 'hangs in the air');
  assert.ok(zs.size > 10, 'the wings beat');
  b.update({ fight: { pose: 'down' } }, DT);
  for (let t = 0; t < 2; t += DT) b.update({ fight: { pose: 'down' } }, DT);
  assert.ok(b.root.children[0].children[0].position.y < 0.3, 'down: on the ground');
  const g = createMade(bodiesOf({ bug }).bug);
  const leg = g.rig.legs[0].joint; const ys = [];
  for (let t = 0; t < 1; t += DT) { g.update({ speed: 2 }, DT); ys.push(leg.rotation.y); }
  assert.ok(Math.max(...ys) - Math.min(...ys) > 0.5, 'the legs step');
  assert.equal(madeState({ fight: { pose: 'swing' } }), 'attack');
  assert.equal(madeState({ fight: { pose: 'gone' } }), 'gone');
});
