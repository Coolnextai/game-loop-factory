// The whitebox runtime's mechanisms (src/act/mechs.js): keys and doors,
// switches, plates, crates, breakable walls, checkpoints, the goal; and the
// test field's mechanisms corridor walked from its entrance to its goal.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { buildLevel } from '../src/act/level.js';
import { makeScene, run, DT } from '../src/act/sim.js';
import { MECH } from '../src/act/mechs.js';
import { COMBAT } from '../src/act/combat.js';

await R.init();
const gym = JSON.parse(fs.readFileSync(new URL('../src/act/levels/gym.json', import.meta.url), 'utf8'));
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a.toFixed(3)} not within ${eps} of ${b}`);
const types = (tr) => tr.flatMap((s) => (s.mechs || []).map((e) => `${e.type}:${e.id}`));

/** A floor, a corridor 4 m wide along z (walls 5 m high, x 0..4) and the pieces given; the hero at the open end. */
const corridor = (pieces, extra = {}) => ({
  name: 'corridor', spawn: [2, 0, 1], spawnYaw: 0,
  pieces: [
    { kind: 'box', at: [2, -2, 10], size: [30, 2, 40], tag: 'ground' },
    { kind: 'box', at: [-0.2, 0, 10], size: [0.4, 5, 20] },
    { kind: 'box', at: [4.2, 0, 10], size: [0.4, 5, 20] },
    ...pieces,
  ],
  ...extra,
});
/** Steps until the hero's middle is within tol of (x, z), heading straight there; the trace. */
function walkTo(sc, x, z, { tol = 0.2, max = 10, sprint = false } = {}) {
  const out = [];
  for (let t = 0; t < max; t += DT) {
    const dx = x - sc.ch.feet[0]; const dz = z - sc.ch.feet[2]; const l = Math.hypot(dx, dz);
    if (l < tol) break;
    const k = Math.min(1, l / 0.6); // ease in at the end
    out.push(...run(sc, DT, () => ({ move: [dx / l * k, dz / l * k], sprint })));
  }
  return out;
}
/** Turns the hero to face yaw (radians) on the spot: light taps of the stick that way until it does. */
function face(sc, yaw) {
  const off = () => Math.abs(Math.atan2(Math.sin(sc.ch.yaw - yaw), Math.cos(sc.ch.yaw - yaw)));
  for (let t = 0; t < 1.5 && off() > 0.05; t += DT) run(sc, DT, () => ({ move: [Math.sin(yaw) * 0.2, Math.cos(yaw) * 0.2] }));
  run(sc, 0.3);
  assert.ok(off() < 0.06, `faces ${(yaw * 180 / Math.PI).toFixed(0)}°: ${(sc.ch.yaw * 180 / Math.PI).toFixed(0)}°`);
}
const blow = (sc, heavy = false) => run(sc, heavy ? 1.6 : 0.9, (t) => ({ attack: heavy ? t < 0.75 : t < 0.08 }));

test('level: mechanisms need an id, unique, and a door names a key and switches that exist', () => {
  assert.throws(() => buildLevel({ pieces: [{ kind: 'key', at: [0, 0, 0] }] }), /needs an id/);
  assert.throws(() => buildLevel({ pieces: [{ kind: 'key', id: 'a', at: [0, 0, 0] }, { kind: 'crate', id: 'a', at: [2, 0, 0] }] }), /two mechanisms/);
  const lv = buildLevel({ pieces: [{ kind: 'crate', id: 'c', at: [0, 0, 0] }, { kind: 'door', id: 'd', at: [0, 0, 5], yaw: 90 }] });
  assert.deepEqual(lv.mechs.map((m) => m.size), [[1.2, 1.2, 1.2], [4, 5, 0.4]]);
  near(lv.mechs[1].yaw, Math.PI / 2, 1e-9, 'yaw in radians');
  assert.throws(() => makeScene(R, corridor([{ kind: 'door', id: 'd', at: [2, 0, 6], key: 'nope' }])), /no key called nope/);
  assert.throws(() => makeScene(R, corridor([{ kind: 'door', id: 'd', at: [2, 0, 6], by: ['nope'] }])), /no switch or plate called nope/);
});

test('a key door holds without its key; with it the door sinks as the hero comes near, and stays open', () => {
  const door = { kind: 'door', id: 'door', at: [2, 0, 8], key: 'key' };
  // the key behind the hero: walking at the door does not get through
  let sc = makeScene(R, corridor([door, { kind: 'key', id: 'key', at: [2, 0, 0] }], { spawn: [2, 0, 2] }));
  run(sc, 3, () => ({ move: [0, 1] }));
  assert.ok(sc.ch.feet[2] < 7.8 - 0.25, `stopped at the door: ${sc.ch.feet[2].toFixed(2)}`);
  assert.equal(sc.mx.byId.get('door').drop, 0);
  // picking the key up on the way: through
  sc = makeScene(R, corridor([door, { kind: 'key', id: 'key', at: [2, 0, 4] }]));
  const tr = run(sc, 4, () => ({ move: [0, 1] }));
  assert.deepEqual(types(tr), ['pickup:key', 'unlock:door', 'open:door']);
  assert.ok(sc.ch.feet[2] > 12, `through the door: ${sc.ch.feet[2].toFixed(2)}`);
  const unlockAt = tr.find((s) => (s.mechs || []).some((e) => e.type === 'unlock')).feet[2];
  near(8 - 0.2 - unlockAt, MECH.doorReach + 0.3, 0.2, 'it opens this far before the door');
  run(sc, 2, () => ({ move: [0, -1] }));
  assert.ok(sc.mx.byId.get('door').isOpen, 'and stays open');
  assert.deepEqual(sc.mx.readout().keys, ['钥匙']);
});

test('a blow turns a switch on and its door opens; a blow through a wall does not reach it', () => {
  const sc = makeScene(R, corridor([
    { kind: 'switch', id: 'sw', at: [0.8, 0, 4] },
    { kind: 'door', id: 'door', at: [2, 0, 8], by: ['sw'] },
    { kind: 'switch', id: 'hid', at: [0.8, 0, 12] }, { kind: 'box', at: [1.5, 0, 12], size: [0.3, 3, 2] },
    { kind: 'door', id: 'door2', at: [2, 0, 16], by: ['hid'] },
  ]), { combat: true });
  sc.ch.teleport([2.2, 0, 4], -Math.PI / 2);
  let tr = blow(sc);
  assert.deepEqual(types(tr).slice(0, 2), ['switch:sw', 'open:door']);
  assert.ok(tr.some((s) => s.events.some((e) => e.type === 'strike' && e.to === 'sw')));
  run(sc, 1);
  assert.ok(sc.mx.byId.get('door').isOpen && sc.mx.byId.get('sw').on, 'open, and the switch stays on');
  // the second switch is behind a low wall, in reach
  sc.ch.teleport([2.2, 0, 12], -Math.PI / 2);
  tr = blow(sc);
  assert.equal(sc.mx.byId.get('hid').on, false, 'not through the wall');
  assert.ok(!types(tr).includes('switch:hid'));
});

test('a plate is down while the hero or a crate is on it; its door shuts when it lets go, but not on anyone in the doorway', () => {
  const sc = makeScene(R, corridor([
    { kind: 'plate', id: 'plate', at: [1, 0, 4] },
    { kind: 'door', id: 'door', at: [2, 0, 9], by: ['plate'] },
    { kind: 'crate', id: 'c', at: [3, 0, 2] },
  ]));
  const door = sc.mx.byId.get('door');
  // the hero on the plate: open; off it: shut again
  let tr = walkTo(sc, 1, 4);
  tr.push(...run(sc, 1.5));
  assert.deepEqual(types(tr), ['press:plate', 'open:door']);
  assert.ok(door.isOpen);
  tr = walkTo(sc, 1, 1.5); tr.push(...run(sc, 1.5));
  assert.deepEqual(types(tr), ['release:plate', 'close:door']);
  assert.equal(door.drop, 0);
  // a crate on the plate holds it open; the hero goes into the doorway; the crate is taken off:
  // the door waits for the doorway to clear, then shuts behind the hero
  const c = sc.mx.byId.get('c');
  const put = (p) => { c.pos = p; sc.phys.placeBox(c.collider, p, c.half); };
  put([1, 0, 4]); run(sc, 1.5);
  assert.ok(door.isOpen);
  walkTo(sc, 3, 3); walkTo(sc, 2, 9); // (round the crate on the plate)
  put([3, 0, 2]); run(sc, 1);
  assert.equal(door.isOpen, true, 'open around the hero');
  tr = walkTo(sc, 2, 13); tr.push(...run(sc, 1.5));
  assert.ok(types(tr).includes('close:door'));
  assert.equal(door.drop, 0, 'shut behind');
});

test('a crate goes along the axis it is pushed on, at a walk, after a moment; a wall stops it; standing on it does not push it', () => {
  const sc = makeScene(R, corridor([{ kind: 'crate', id: 'c', at: [2, 0, 5] }, { kind: 'box', at: [2, 0, 12.5], size: [4, 2, 1] }]));
  const c = sc.mx.byId.get('c');
  sc.ch.teleport([2, 0, 4.05], 0);
  const tr = run(sc, 4, () => ({ move: [0, 1] }));
  const moved = c.pos[2] - 5;
  assert.ok(moved > 2.5 && moved < MECH.pushSpeed * 4, `moved ${moved.toFixed(2)} m in 4 s`);
  assert.ok(tr.slice(-60).every((s) => s.pose === 'push'), 'the hero leans into it');
  // a slanted push still moves it along z only
  run(sc, 0.5);
  run(sc, 1, () => ({ move: [0.3, 0.95] }));
  near(c.pos[0], 2, 1e-9, 'no sideways');
  assert.ok(c.pos[2] - 5 > moved + 0.5, 'on along z');
  // on to the wall: it stops against it
  run(sc, 6, () => ({ move: [0, 1] }));
  near(c.pos[2] + 0.6, 12, 0.05, 'against the wall');
  // from on top: nothing moves
  sc.ch.teleport([2, 1.2, c.pos[2]], 0);
  const before = [...c.pos];
  run(sc, 2, () => ({ move: [0, 0.4] }));
  assert.deepEqual(c.pos, before);
});

test('a crate pushed off an edge tips over it and falls to the floor below; after the hero falls down it is back home', () => {
  const sc = makeScene(R, {
    name: 'edge', spawn: [0, 1, 0], spawnYaw: 0,
    pieces: [
      { kind: 'box', at: [0, -2, 10], size: [30, 2, 40], tag: 'ground' },
      { kind: 'box', at: [0, 0, 2], size: [6, 1, 8] }, // a 1 m step down at z = 6
      { kind: 'crate', id: 'c', at: [0, 1, 3] },
      { kind: 'foe', type: 'skirmisher', id: 's', at: [0, 0, 14] },
    ],
  }, { combat: true });
  const c = sc.mx.byId.get('c');
  run(sc, 6, (t, ch) => ({ move: ch.feet[2] < 5.5 ? [0, 1] : [0, 0] }));
  near(c.pos[1], 0, 0.01, 'on the lower floor');
  assert.ok(c.pos[2] > 6 + 0.55, `all of it past the edge: ${c.pos[2].toFixed(2)}`);
  // the hero is knocked down; it comes back where it started, and so does the crate
  sc.cb.hero.hp = 0.001;
  for (const f of sc.cb.foes) f.aware = true;
  let back = false;
  for (let i = 0; i < 30 && !back; i++) back = run(sc, 1, () => ({ move: sc.cb.hero.hp > 0.01 ? [0, 0] : [0, 1] })).some((s) => s.events.some((e) => e.type === 'respawn'));
  assert.ok(back, 'knocked down and back');
  assert.deepEqual(c.pos, [0, 1, 3]);
});

test('a crate pushed onto a plate stops on its middle and holds the door; pushing again moves it on', () => {
  const sc = makeScene(R, corridor([
    { kind: 'crate', id: 'c', at: [1, 0, 3] },
    { kind: 'plate', id: 'plate', at: [1, 0, 7] },
    { kind: 'door', id: 'door', at: [2, 0, 14], by: ['plate'] },
  ]));
  const c = sc.mx.byId.get('c');
  sc.ch.teleport([1, 0, 2], 0);
  const tr = run(sc, 8, () => ({ move: [0, 1] }));
  assert.deepEqual(c.pos, [1, 0, 7], 'on the middle, though the stick is still held');
  assert.deepEqual(types(tr), ['press:plate', 'open:door']);
  walkTo(sc, 3, 9); walkTo(sc, 3, 15);
  assert.ok(sc.ch.feet[2] > 14.5, 'through');
  // back round and push it on: it leaves the plate, the door shuts
  walkTo(sc, 3, 4); walkTo(sc, 1, 5.9);
  const tr2 = run(sc, 4, () => ({ move: [0, 1] }));
  assert.ok(c.pos[2] > 8.6, `pushed on: ${c.pos[2].toFixed(2)}`);
  assert.ok(types(tr2).includes('release:plate'));
});

test('a breakable wall takes three light blows, or a heavy and a light; then it is gone and the way is open', () => {
  for (const heavy of [false, true]) {
    const sc = makeScene(R, corridor([{ kind: 'breakable', id: 'w', at: [2, 0, 6], hp: 3 }]), { combat: true });
    sc.ch.teleport([2, 0, 4.7], 0);
    const w = sc.mx.byId.get('w');
    const got = [];
    if (heavy) got.push(...types(blow(sc, true)));
    while (!w.broken && got.length < 10) got.push(...types(blow(sc)));
    assert.deepEqual(got, heavy ? ['crack:w', 'break:w'] : ['crack:w', 'crack:w', 'break:w']);
    run(sc, 2.5, () => ({ move: [0, 1] }));
    assert.ok(sc.ch.feet[2] > 8, `walked through: ${sc.ch.feet[2].toFixed(2)}`);
  }
});

test('a checkpoint is where a knocked-down hero comes back; the goal is reached once', () => {
  const sc = makeScene(R, corridor([
    { kind: 'checkpoint', id: 'cp', at: [2, 0, 6], yaw: 180 },
    { kind: 'goal', id: 'g', at: [2, 0, 12] },
    { kind: 'foe', type: 'brute', id: 'b', at: [2, 0, 16] },
  ]), { combat: true });
  let tr = walkTo(sc, 2, 6);
  assert.ok(types(tr).includes('checkpoint:cp'));
  assert.deepEqual(sc.cb.respawnAt.at, [2, 0, 6]);
  tr = walkTo(sc, 2, 12.3); tr.push(...walkTo(sc, 2, 11.5));
  assert.deepEqual(types(tr).filter((e) => e.startsWith('goal')), ['goal:g'], 'once');
  assert.ok(sc.mx.readout().goal);
  // knocked down by the brute: back at the checkpoint
  sc.cb.hero.hp = 0.001;
  let back = false;
  for (let i = 0; i < 30 && !back; i++) back = run(sc, 1, () => ({ move: sc.cb.hero.hp > 0.01 ? [0, 0] : [0, 1] })).some((s) => s.events.some((e) => e.type === 'respawn'));
  assert.ok(back);
  near(Math.hypot(sc.ch.feet[0] - 2, sc.ch.feet[2] - 6), 0, 0.3, 'at the checkpoint');
});

test('the test field\'s mechanisms corridor: from its entrance to the goal on the 4.2 m ledge', () => {
  const sc = makeScene(R, gym, { view: 'mechs', combat: true });
  const seen = [];
  const go = (x, z, o) => seen.push(...types(walkTo(sc, x, z, o)));
  // the key, through its door, to the switch
  go(50, 7.2); go(49.75, 6.5);
  face(sc, -Math.PI / 2);
  seen.push(...types(blow(sc)));
  // behind crate A, push it onto the plate
  go(49.9, 1.5); go(49.4, 0.2);
  seen.push(...types(run(sc, 6, () => ({ move: [0, -1] }))));
  // round it, through the plate door, three blows on the wall
  go(51.2, -1); go(51.2, -10.6); go(50, -10.8);
  face(sc, Math.PI);
  for (let i = 0; i < 3; i++) seen.push(...types(blow(sc)));
  // past the checkpoint, behind crate B, push it to the ledge, up onto it and up the ledge
  go(50, -16.2);
  seen.push(...types(run(sc, 5, () => ({ move: [0, -1] }))));
  seen.push(...types(run(sc, 3, (t) => ({ move: [0, -1], jump: (t > 0.1 && t < 0.4) || (t > 1.3 && t < 1.6) }))));
  seen.push(...types(run(sc, 1, () => ({ move: [0, -1] }))));
  for (const e of ['pickup:gym-key', 'unlock:gym-keydoor', 'switch:gym-switch', 'press:gym-plate', 'break:gym-wall', 'checkpoint:gym-checkpoint', 'goal:gym-goal']) {
    assert.ok(seen.includes(e), `${e} in ${seen.join(' ')}`);
  }
  near(sc.ch.feet[1], 4.2, 0.03, 'on the ledge');
  // and without crate B under it, the ledge is out of reach
  const sc2 = makeScene(R, gym, { at: [51.2, 0, -19.5], yaw: 180 });
  const top = Math.max(...run(sc2, 4, (t) => ({ move: [0, -1], jump: (t % 1.3) < 0.3 })).map((s) => s.feet[1]));
  run(sc2, 1.5);
  assert.ok(top < 2 && sc2.ch.feet[1] < 0.05, `never up: ${top.toFixed(2)}, ends on the floor`);
});

test('mechanisms reset: doors shut, keys back, switches off, walls whole, crates home', () => {
  const sc = makeScene(R, gym, { view: 'mechs', combat: true });
  walkTo(sc, 50, 7.2);
  for (const m of sc.mx.list) { if (m.kind === 'breakable') { m.hp = 0; m.broken = true; m.collider.setEnabled(false); } if (m.kind === 'switch') m.on = true; }
  sc.mx.byId.get('gym-crate-a').pos = [49.4, 0, -3];
  sc.mx.reset();
  run(sc, 0.2);
  const by = (id) => sc.mx.byId.get(id);
  assert.equal(by('gym-keydoor').drop, 0); assert.equal(by('gym-key').done, false); assert.deepEqual(sc.mx.readout().keys, []);
  assert.equal(by('gym-switch').on, false); assert.equal(by('gym-wall').broken, false); assert.ok(by('gym-wall').collider.isEnabled());
  assert.deepEqual(by('gym-crate-a').pos, [49.4, 0, -1]);
  assert.deepEqual(sc.cb.respawnAt.at, gym.spawn);
  assert.ok(COMBAT.hitstop > 0);
});
