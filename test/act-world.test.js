// The world's state and its one event bus (src/act/world.js, docs/21 3.1-3.2, plan W2.2): what really
// happens in the fight, the mechanisms and with people comes out once on the bus, with who and where,
// and is counted by name; a room is cleared once its foes are all down; R forgets the run, not the rest.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';

await R.init();
const floor = { kind: 'box', at: [0, -1, 5], size: [30, 1, 30] };
const lvl = (pieces) => ({ name: 'w', spawn: [0, 0, 0], spawnYaw: 0, killY: -20, pieces: [floor, ...pieces] });
const bus = (tr) => tr.flatMap((s) => s.world || []);
const go = (x, z, extra = {}) => (t, ch) => {
  const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz);
  return d < 0.3 ? { ...extra } : { move: [dx / d, dz / d], ...extra };
};
const reach = (sc, x, z) => { const tr = []; for (let t = 0; t < 8 && Math.hypot(sc.ch.feet[0] - x, sc.ch.feet[2] - z) > 0.4; t += 1 / 60) tr.push(...run(sc, 1 / 60, go(x, z))); return tr; };

test('foes felled by real blows come out with their kind, room and place; the room is cleared once', () => {
  const sc = makeScene(R, lvl([
    { kind: 'foe', type: 'dummy', id: 'd1', room: 'yard', at: [-0.4, 0, 1.4] },
    { kind: 'foe', type: 'dummy', id: 'd2', room: 'yard', at: [0.4, 0, 1.4] },
    { kind: 'foe', type: 'dummy', id: 'far', room: 'hall', at: [0, 0, 12] },
  ]), { combat: true });
  for (const f of sc.cb.foes) f.hp = 1; // one blow each, but the blow and the fall are the fight's own
  const tr = [];
  for (let i = 0; i < 6 && sc.cb.foes.filter((f) => f.room === 'yard').some((f) => f.hp > 0); i++) {
    tr.push(...run(sc, 1 / 60, () => ({ attack: true })), ...run(sc, 0.7));
  }
  tr.push(...run(sc, 1));
  const ev = bus(tr);
  const downs = ev.filter((e) => e.type === 'foe-down');
  assert.deepEqual(downs.map((e) => e.id).sort(), ['d1', 'd2']);
  for (const e of downs) {
    assert.equal(e.kind, 'dummy'); assert.equal(e.room, 'yard'); assert.equal(e.by, 'hero');
    const f = sc.cb.foes.find((x) => x.id === e.id);
    assert.ok(Math.hypot(e.at[0] - f.home[0], e.at[2] - f.home[2]) < 1.5, `${e.id} fell where it stood`);
  }
  assert.deepEqual(ev.filter((e) => e.type === 'room-clear'), [{ type: 'room-clear', room: 'yard' }], 'yard cleared once; hall not');
  assert.ok(ev.findIndex((e) => e.type === 'room-clear') > ev.findLastIndex((e) => e.type === 'foe-down'), 'cleared after the last one fell');
  assert.equal(sc.world.state.counts['foe-down:dummy'], 2);
  assert.equal(sc.world.state.counts['room-clear:yard'], 1);
  assert.equal(sc.world.state.counts['room-clear:hall'], undefined);
});

test('a key off the floor, a talk, a gift and a sign come out as got, talked and read', () => {
  const sc = makeScene(R, lvl([
    { kind: 'key', id: 'k1', at: [0, 0, 2], name: '旧钥匙' },
    { kind: 'person', id: 'keeper', name: '守门人', at: [0, 0, 6], yaw: 180, say: ['拿去吧。'], give: { item: 'gate-key', name: '院门钥匙' } },
    { kind: 'door', id: 'gate', at: [0, 0, 14], key: 'gate-key' },
    { kind: 'sign', id: 'stele', name: '石碑', at: [-5, 0, 6], text: '此地无银三百两。' },
  ]));
  const tr = reach(sc, 0, 2);
  tr.push(...run(sc, 0.3), ...reach(sc, 0, 4.6));
  for (let i = 0; i < 2; i++) tr.push(...run(sc, 1 / 60, () => ({ talk: true })), ...run(sc, 1 / 60)); // open the talk, then past its one line
  tr.push(...reach(sc, -3.6, 6), ...run(sc, 0.3, () => ({ move: [-1, 0] })), ...run(sc, 0.3));
  const ev = bus(tr);
  const got = ev.filter((e) => e.type === 'got');
  assert.deepEqual(got.map((e) => [e.item, e.id || e.from]), [['key', 'k1'], ['gate-key', 'keeper']]);
  assert.ok(Math.hypot(got[0].at[0], got[0].at[2] - 2) < 0.01, 'the key says where it lay');
  assert.deepEqual(ev.filter((e) => e.type === 'talked').map((e) => [e.person, e.name]), [['keeper', '守门人']]);
  assert.deepEqual(ev.filter((e) => e.type === 'read').map((e) => e.id), ['stele']);
  assert.equal(sc.world.state.counts['talked:keeper'], 1);
  assert.equal(sc.world.state.counts['got:gate-key'], 1);
});

test('the hero felled comes out, then back on its feet; R forgets the run and keeps the rest; listeners', () => {
  const sc = makeScene(R, lvl([{ kind: 'foe', type: 'brute', id: 'b', at: [0, 0, 1.6], yaw: 180 }]), { combat: true });
  sc.cb.hero.hp = 1;
  const seen = [];
  const off = sc.world.on('hero-down', (e) => seen.push(e.type));
  const ev = bus(run(sc, 12));
  const i = ev.findIndex((e) => e.type === 'hero-down');
  assert.ok(i >= 0, 'the brute fells the hero');
  assert.ok(ev.slice(i).some((e) => e.type === 'hero-respawn'), 'and the hero gets up again');
  assert.deepEqual(seen.slice(0, 1), ['hero-down']);
  off(); sc.world.emit('hero-down'); assert.equal(seen.length, ev.filter((e) => e.type === 'hero-down').length, 'off stops a listener');
  sc.world.state.wallet.gold = 7; sc.world.state.flags.met = true;
  sc.world.emit('got', { item: 'pelt', n: 3 });
  assert.equal(sc.world.state.counts['got:pelt'], 3, 'got counts how many');
  sc.world.reset();
  assert.deepEqual(sc.world.state.counts, {});
  assert.deepEqual(sc.world.meta().wallet, { gold: 7 }); assert.equal(sc.world.meta().flags.met, true);
  assert.equal(sc.world.meta().counts, undefined, 'the run is not kept');
});

test('a dungeon\'s foes know their room, so its rooms can be cleared', async () => {
  const fs = await import('node:fs');
  const { buildDungeon } = await import('../src/act/dungeon.js');
  const spec = JSON.parse(fs.readFileSync(new URL('../src/act/levels/rogue-1.json', import.meta.url), 'utf8'));
  const sc = makeScene(R, buildDungeon(spec).level, { combat: true });
  assert.ok(sc.cb.foes.length >= 4);
  for (const f of sc.cb.foes) assert.ok(spec.rooms.some((r) => r.id === f.room && r.foes.includes(f.type)), `${f.id} in ${f.room}`);
});
