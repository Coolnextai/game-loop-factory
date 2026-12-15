// The sample level, act 1 and the way into act 2 (样板关 SP.5–SP.12, docs/22): the real harbor.json and
// harbor-fort.json, played. The hero starts on the quay with the cutlass worn; the island's places are
// all walked to (the quay, the warehouses and the north pier, the lighthouse's cliff, the fortress gate,
// the hidden cove by swimming); the night boat waits for the ledger bounty; the fortress gate opens only
// after the foreman; the town's wanted level puts more guards out at night; the smithy can be paid for
// only once the hook pulls, and then the pistol is on sale; the townspeople's talk follows
// the world. The fortress's first yard: in at its gate, up its tower to the chest, back down to the island.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { withGame } from '../src/act/trip.js';
import { bagPanel } from '../src/act/panel.js';

await R.init();
const HARBOR = JSON.parse(fs.readFileSync(new URL('../src/act/levels/harbor.json', import.meta.url)));
const FORT = withGame(JSON.parse(fs.readFileSync(new URL('../src/act/levels/harbor-fort.json', import.meta.url))), HARBOR);
const go = (x, z) => (t, ch) => { const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz); return d < 0.3 ? {} : { move: [dx / d, dz / d] }; };
// walks the points in order; the first it cannot reach is returned (null: all reached)
function route(sc, pts, near = 0.8) {
  for (const [x, z] of pts) {
    let t = 0; let last = [...sc.ch.feet]; let stuck = 0;
    while (Math.hypot(sc.ch.feet[0] - x, sc.ch.feet[2] - z) > near && t < 40) {
      run(sc, 0.25, go(x, z)); t += 0.25;
      const m = Math.hypot(sc.ch.feet[0] - last[0], sc.ch.feet[2] - last[2]); last = [...sc.ch.feet];
      if (m < 0.05) { if (++stuck > 8) break; } else stuck = 0;
    }
    if (Math.hypot(sc.ch.feet[0] - x, sc.ch.feet[2] - z) > near) return `stuck before ${x},${z} at ${sc.ch.feet.map((v) => v.toFixed(1))}`;
  }
  return null;
}
const day = (meta = null) => makeScene(R, HARBOR, { combat: false, ...(meta ? { meta } : {}) });
const again = (sc, change = () => {}) => { const m = structuredClone(sc.world.meta()); change(m); return makeScene(R, HARBOR, { meta: m, combat: true }); };
const mod = (sc, id) => sc.mods.find((m) => m.id === id);
const spot = (sc, id) => sc.level.spots.find((s) => s.id === id);

test('harbor: a fresh game starts on the quay by day, standing, the cutlass worn', () => {
  const sc = makeScene(R, HARBOR, { combat: true });
  assert.equal(sc.level.phase, 'day');
  run(sc, 1);
  assert.equal(sc.ch.mode, 'ground');
  assert.equal(sc.world.state.equip.weapon, 'cutlass');
  assert.equal(sc.cb.weapon, 'cutlass');
});

test('harbor: every place of the island is walked to by day', () => {
  const routes = {
    quay: [[0, -66], [0, -100]],
    'north pier': [[0, -44], [14, -24], [40, 16], [48, 17], [48, 30], [44, 50], [60, 56], [60, 64], [60, 96], [60, 104]],
    lighthouse: [[-12, -30], [-26, -30], [-58, -8], [-70, 2], [-76, 0]],
    'fortress gate': [[-20, -30], [-34, 30], [-11, 73], [0, 77]],
    'cove (swum to)': [[-12, -30], [-40, -10], [-60, 30], [-90, 26], [-98, 26], [-103, 25]],
  };
  for (const [name, pts] of Object.entries(routes)) assert.equal(route(day(), pts), null, name);
});

test('harbor: the night boat is there only once the ledger bounty is taken', () => {
  const b = spot(day(), 'boat-out');
  const board = (sc) => { assert.equal(route(sc, [[0, -66], [0, -94], [b.at[0], b.at[2] + 1.4]], 0.5), null); const ev = []; for (let i = 0; i < 3 && !mod(sc, 'raid').next(); i++) { run(sc, 1 / 60, () => ({ talk: true })); ev.push(...mod(sc, 'raid').events); run(sc, 0.1); } return ev; };
  let sc = day();
  assert.equal(board(sc)[0]?.type, 'boatLocked');
  assert.equal(mod(sc, 'raid').next(), null, 'no raid before the bounty');
  sc = makeScene(R, HARBOR, { combat: false, meta: { ...structuredClone(day().world.meta()), quests: { 'q-ledger': { state: 'active', counts: {} } } } });
  board(sc);
  assert.equal(mod(sc, 'raid').next()?.why, 'start', 'out on the boat after');
});

test('harbor: the fortress gate is shut until the foreman is down; then it leads to the fortress', () => {
  const walkIn = (sc) => { const seen = []; sc.world.on('travel', (e) => seen.push(e)); sc.world.on('gateLocked', (e) => seen.push({ ...e, type: 'gateLocked' })); route(sc, [[-20, -30], [-34, 30], [-11, 73], [0, 76], [0, 78]], 0.5); return seen; };
  let sc = day();
  const shut = walkIn(sc);
  assert.equal(shut[0]?.type, 'gateLocked');
  assert.ok(!shut.some((e) => e.to), 'not through while shut');
  sc = makeScene(R, HARBOR, { combat: false, meta: { ...structuredClone(sc.world.meta()), flags: { 'fort-open': true } } });
  assert.equal(walkIn(sc)[0]?.to, 'harbor-fort');
});

test('harbor: a higher wanted level puts more guards and lamps out at night', () => {
  const night = (wanted) => makeScene(R, HARBOR, { combat: true, phase: 'night', meta: { ...structuredClone(day().world.meta()), stats: { wanted } } });
  const ids = (sc) => sc.cb.foes.map((f) => f.id);
  const n0 = night(0); const n2 = night(2);
  for (const id of ['w1-a', 'w1-b', 'w2-a', 'w2-b']) assert.ok(!ids(n0).includes(id), `${id} not out at wanted 0`);
  for (const id of ['w1-a', 'w1-b', 'w2-a', 'w2-b']) assert.ok(ids(n2).includes(id), `${id} out at wanted 2`);
  assert.ok(n2.level.lamps.length >= n0.level.lamps.length + 2);
});

test('harbor: the smithy is paid for only once the hook pulls; then the pistol is on sale', () => {
  const stockOf = (sc) => mod(sc, 'people').shop('grocer').stock().map((x) => x.item);
  let sc = again(day(), (m) => { m.wallet.gold = 200; });
  assert.deepEqual(stockOf(sc).filter((i) => i === 'pistol'), []);
  assert.equal(route(sc, [[24, -50]], 0.4), null);
  const press = () => { run(sc, 1 / 60, () => ({ talk: true })); const ev = [...mod(sc, 'town').events]; run(sc, 1 / 60); return ev; };
  assert.equal(press()[0]?.type, 'plotLocked');
  assert.equal(sc.world.state.wallet.gold, 200);
  sc = again(sc, (m) => { m.flags['hook-pull'] = true; });
  assert.equal(route(sc, [[24, -50]], 0.4), null);
  press();
  assert.equal(mod(sc, 'town').next()?.why, 'built');
  assert.equal(sc.world.state.wallet.gold, 140);
  sc = again(sc);
  assert.ok(sc.level.solids.some((s) => String(s.id).startsWith('smithy')), 'the smithy stands');
  assert.ok(stockOf(sc).includes('pistol') && !stockOf(sc).includes('spear'));
});

test('harbor: what the townspeople say follows the world', () => {
  const lines = (sc, id) => mod(sc, 'people').lines(id).join('');
  let sc = day();
  assert.ok(!/画像/.test(lines(sc, 'keeper')));
  sc = again(sc, (m) => { m.stats.wanted = 2; });
  assert.match(lines(sc, 'keeper'), /画像/);
  sc = again(sc, (m) => { m.flags['fort-open'] = true; });
  assert.match(lines(sc, 'keeper'), /要塞的门/);
  sc = again(sc, (m) => { m.flags.smithy = true; });
  assert.match(lines(sc, 'grocer'), /铁匠铺开张/);
});

test('the fortress yard: in at the gate, round the yard, up the tower to its chest, onto the gun deck, back to the gate', () => {
  const sc = () => { const s = makeScene(R, FORT, { combat: false }); run(s, 0.5); return s; };
  assert.equal(sc().ch.mode, 'ground');
  assert.equal(route(sc(), [[0, -20], [0, 0], [0, 30]]), null, 'the yard');
  assert.equal(route(sc(), [[0, -20], [-22, -8], [-22, -11], [-22, -13], [-24.8, -13.2], [-24.8, -19.2], [-19.2, -19.2], [-19.2, -13], [-24.8, -13], [-24.8, -19.2], [-19.2, -19.2], [-19.2, -13]], 0.5), null, 'the tower');
  const top = sc(); route(top, [[0, -20], [-22, -8], [-22, -11], [-22, -13], [-24.8, -13.2], [-24.8, -19.2], [-19.2, -19.2], [-19.2, -13], [-24.8, -13], [-24.8, -19.2], [-19.2, -19.2], [-19.2, -13]], 0.5);
  assert.ok(top.ch.feet[1] > 19, 'at the top');
  assert.equal(route(sc(), [[0, -20], [11, -12], [22, -12]], 0.5), null, 'the gun deck');
  assert.equal(route(sc(), [[0, -34]]), null, 'back to the gate down');
  const g = sc().level.spots.find((s) => s.id === 'back');
  assert.equal(g.to, 'harbor'); assert.equal(g.view, 'fort');
  assert.equal(sc().level.spots.find((s) => s.id === 'keep-door').when.flag, 'keep-key');
});

test('harbor: what the player reads: the bag shows the cutlass worn and the potions, the purse line, a chest\'s prompt, the pirate set', () => {
  const sc = makeScene(R, HARBOR, { combat: true });
  run(sc, 0.5);
  const panel = bagPanel(sc.world);
  const [worn] = panel.sections('worn'); const [bag] = panel.sections('potions');
  assert.deepEqual(worn.cells.map((c) => c.name), ['弯刀', '空', '空']);
  assert.equal(worn.cells[0].name, '弯刀', 'the cutlass shows as worn, not just set in the state');
  assert.ok(bag.cells.some((c) => c.name && c.n === 2 && c.item === 'potion'), 'two potions in the bag');
  assert.match(panel.info(), /钱 20/);
  const things = mod(sc, 'things');
  assert.match(things.text(), /钱 <b>20<\/b> · 背包 1\//);
  // walked up to the hidden cove's chest, the line says what F does
  const chest = spot(sc, 'cove-chest');
  sc.ch.teleport([chest.at[0] + 1.2, chest.at[1] + 0.5, chest.at[2]], -Math.PI / 2); run(sc, 0.5);
  assert.match(things.text(), /箱子：按 F 打开/);
  // the jacket put on: the set is told on the flash and in the bag's lines
  const told = []; sc.world.on('setOn', (e) => told.push(e.name));
  sc.world.bag.give('jacket', 1, { quiet: true });
  assert.ok(sc.world.equip.put('jacket'));
  assert.deepEqual(told, ['海盗行头（弯刀加皮甲）']);
  const jacket = panel.sections('worn')[0].cells.find((c) => c.item === 'jacket');
  assert.ok(panel.detail(jacket).lines.some((l) => /海盗行头.*穿齐 2 件.*（已穿齐）/.test(l)), panel.detail(jacket).lines.join(' / '));
});
