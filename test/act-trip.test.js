// The camp and its dungeons (src/act/trip.js, docs/21 3.8, plan W2.12; F7a, A1 A5 A9 A11), played
// through the way the page does it: a gate walked into in the camp gives the address of the dungeon,
// the save goes along (save.js), the dungeon is built from the start with the game's items and
// bounties, its brute felled for real counts for the bounty and drops by the camp's loot, the goal
// reached or the hero felled goes back to the camp with everything carried; the bounty turned in,
// the second gate opens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { resolveLevel } from '../src/act/dungeon.js';
import { itemTable } from '../src/act/items.js';
import { readSave, createSaver } from '../src/act/save.js';
import { withGame, createTrip, tripHash } from '../src/act/trip.js';

await R.init();
const load = async (n) => JSON.parse(readFileSync(new URL(`../src/act/levels/${n}.json`, import.meta.url)));
const CAMP = await load('camp');
const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const go = (x, z) => (t, ch) => { const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz); return d < 0.3 ? {} : { move: [dx / d, dz / d], walk: d < 1 }; };
const walk = (sc, x, z, secs = 8) => { for (let t = 0; t < secs && Math.hypot(sc.ch.feet[0] - x, sc.ch.feet[2] - z) > 0.35; t += 1 / 60) run(sc, 1 / 60, go(x, z)); };
const bus = (tr) => tr.flatMap((s) => s.world || []);
// the page: open a level of the game from its address, with the save; the trip watching
async function open(store, hash) {
  const q = new URLSearchParams(hash);
  const raw = await load(q.get('level'));
  const home = raw.camp ? null : q.get('home');
  const game = raw.camp ? q.get('level') : q.get('game') || q.get('level');
  const resolved = await resolveLevel(raw, load);
  const spec = home ? withGame(resolved, await load(home)) : resolved;
  const { meta } = readSave(store, game, { items: itemTable(spec.items), quests: (spec.quests || []).map((x) => x.id) });
  const sc = makeScene(R, spec, { combat: true, meta });
  const trip = createTrip({ world: sc.world, level: q.get('level'), game, home });
  const saver = createSaver({ store, game, world: sc.world });
  // a step of the page: the world, then where to go (saved first, as the page does)
  sc.until = (secs, input) => {
    for (let t = 0; t < secs; t += 1 / 60) {
      run(sc, 1 / 60, input);
      const to = trip.step(1 / 60);
      if (to) { saver.now(); return to; }
    }
    return null;
  };
  return sc;
}
const into = (sc, x, z) => sc.until(8, go(x, z)); // walk into a gate (it stands at z 14.4: walk past it)
const q = (sc, id) => sc.world.quests.readout().find((x) => x.id === id);

test('the camp: its dungeons have the game in them; a dungeon opened on its own stays as it was', async () => {
  const d1 = withGame(await resolveLevel(await load('dungeon-1'), load), CAMP);
  assert.deepEqual(d1.items.map((i) => i.id), ['potion', 'pelt', 'blade', 'mail']);
  assert.deepEqual(d1.quests.map((i) => i.id), ['q-brute', 'q-pelts', 'q-out']);
  assert.deepEqual(d1.pieces.filter((p) => p.kind === 'foe').map((p) => `${p.type}:${p.loot}`), ['skirmisher:foe-small', 'brute:foe-big', 'archer:foe-small']);
  assert.equal(tripHash({ level: 'dungeon-1', game: 'camp', home: 'camp' }), 'level=dungeon-1&game=camp&home=camp');
  const alone = makeScene(R, await resolveLevel(await load('dungeon-1'), load), { combat: true });
  const trip = createTrip({ world: alone.world, level: 'dungeon-1', game: 'dungeon-1' });
  alone.cb.hero.hp = 0; alone.world.emit('hero-down', {}); run(alone, 3);
  assert.equal(trip.readout(), null, 'opened on its own (no camp): falling goes back to the checkpoint, as before');
});

test('camp → dungeon → camp: the brute felled for real counts, its drops are kept, the goal goes home; the bounty turned in opens the second gate', async () => {
  const store = memory();
  let camp = await open(store, 'level=camp');
  camp.world.quests.take('q-brute');
  // the second gate is shut until the brute's bounty is turned in
  const shut = [];
  for (let t = 0; t < 6 && !bus(shut).some((e) => e.type === 'gateLocked'); t += 1 / 60) shut.push(...run(camp, 1 / 60, go(6, 15)));
  assert.ok(bus(shut).some((e) => e.type === 'gateLocked' && e.id === 'camp-gate-2'), 'walked into, the second gate stays shut');
  walk(camp, 0, 9);
  const to = into(camp, -6, 15);
  assert.equal(to?.hash, 'level=dungeon-1&game=camp&home=camp', 'the first gate: into the first dungeon');

  let d1 = await open(store, to.hash);
  assert.equal(q(d1, 'q-brute').state, 'active', 'the bounty came along');
  const brute = d1.cb.foes.find((f) => f.type === 'brute');
  assert.equal(brute.hp, brute.hpMax, 'the dungeon from the start');
  brute.hp = 1;
  d1.ch.teleport([brute.ch.feet[0], 0, brute.ch.feet[2] - 1.3], 0);
  for (let i = 0; i < 10 && brute.hp > 0; i++) { d1.until(1 / 60, () => ({ attack: true })); d1.until(0.6); }
  assert.equal(brute.hp, 0, 'felled');
  d1.until(1);
  assert.equal(q(d1, 'q-brute').state, 'ready', 'counted in the dungeon');
  const drops = d1.mods.map((m) => m.readout?.()?.pickups).find(Boolean) || [];
  assert.ok(drops.length > 0, 'the brute dropped something by the camp\'s loot');
  // the goal: through the dungeon's own goal
  const goal = d1.level.mechs.find((m) => m.kind === 'goal');
  d1.ch.teleport([goal.at[0], goal.at[1] + 0.2, goal.at[2]], 0);
  const back = d1.until(4);
  assert.equal(back?.hash, 'level=camp&game=camp&back=goal', 'the goal reached: back to the camp');

  camp = await open(store, back.hash);
  assert.equal(camp.world.state.flags['cleared:dungeon-1'], true);
  assert.equal(q(camp, 'q-out').state, 'offered');
  assert.equal(camp.world.quests.take('q-out'), '');
  assert.equal(q(camp, 'q-out').state, 'ready', 'the first dungeon was walked out of');
  assert.equal(q(camp, 'q-brute').state, 'ready');
  assert.equal(camp.world.quests.turnIn('q-brute'), '');
  run(camp, 0.1);
  assert.equal(camp.world.state.wallet.gold, 30);
  walk(camp, 0, 9);
  const second = into(camp, 6, 15);
  assert.equal(second?.hash, 'level=rogue-1&game=camp&home=camp', 'the bounty turned in: the second gate opens');
});

test('felled in a dungeon: carried back to the camp with everything carried', async () => {
  const store = memory();
  const camp = await open(store, 'level=camp');
  camp.world.state.wallet.gold = 12; camp.world.bag.give('pelt', 2);
  walk(camp, 0, 9);
  const to = into(camp, -6, 15);
  const d1 = await open(store, to.hash);
  assert.deepEqual([d1.world.state.wallet.gold, d1.world.bag.count('pelt')], [12, 2]);
  const brute = d1.cb.foes.find((f) => f.type === 'brute');
  d1.cb.hero.hp = 1; // weak, next to the brute: it swings for real
  d1.ch.teleport([brute.ch.feet[0], 0, brute.ch.feet[2] - 1.6], 0);
  const back = d1.until(15);
  assert.equal(back?.hash, 'level=camp&game=camp&back=down', 'felled: back to the camp');
  const again = await open(store, back.hash);
  assert.deepEqual([again.world.state.wallet.gold, again.world.bag.count('pelt')], [12, 2], 'everything carried is still there (step 2)');
  const d1b = await open(store, to.hash);
  assert.ok(d1b.cb.foes.every((f) => f.hp === f.hpMax), 'entered again: the dungeon from the start');
});
