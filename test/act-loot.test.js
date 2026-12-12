// Loot tables (src/act/loot.js, docs/21 3.6, plan W2.7): wrong tables are caught with what is wrong;
// the same seed and source drop the same things; a thousand rolls come out as the weights say;
// a chest with a table and a foe felled by real blows drop what their tables roll, and it is picked up.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { checkLoot, createLoot } from '../src/act/loot.js';

await R.init();
const ITEMS = [
  { id: 'potion', name: '回春药', kind: 'consumable', stack: 5, value: 8, use: [{ heal: 5 }] },
  { id: 'pelt', name: '狼皮', kind: 'material', stack: 10, value: 4 },
  { id: 'gem', name: '红宝石', kind: 'material', stack: 10, value: 50 },
];
const ids = new Set(ITEMS.map((i) => i.id));
const TABLES = [
  { id: 'chest-small', rolls: 2, entries: [{ gold: [5, 12], w: 3 }, { item: 'potion', w: 2 }, { table: 'rare', w: 1 }] },
  { id: 'rare', entries: [{ item: 'gem', w: 1 }, { item: 'pelt', n: [2, 4], w: 1 }] },
  { id: 'foe', entries: [{ item: 'pelt', w: 3 }, { gold: 4, w: 2 }, { w: 1 }] },
];

test('wrong tables are caught, each with what is wrong', () => {
  assert.deepEqual(checkLoot(TABLES, ids), []);
  const bad = (t, re) => { const p = checkLoot(t, ids); assert.ok(p.some((x) => re.test(x)), `no problem like ${re} in: ${p.join(' | ')}`); };
  bad([{ entries: [{ w: 1 }] }], /needs an id/);
  bad([{ id: 'a', entries: [{ w: 1 }] }, { id: 'a', entries: [{ w: 1 }] }], /two loot tables are called a/);
  bad([{ id: 'a', rolls: 0, entries: [{ w: 1 }] }], /rolls must be/);
  bad([{ id: 'a', entries: [] }], /entries is a list/);
  bad([{ id: 'a', entries: [{ item: 'potion' }] }], /w \(its weight\)/);
  bad([{ id: 'a', entries: [{ item: 'potion', gold: 3, w: 1 }] }], /one of item, gold or table/);
  bad([{ id: 'a', entries: [{ item: 'ghost', w: 1 }] }], /no item ghost/);
  bad([{ id: 'a', entries: [{ item: 'pelt', n: [3, 1], w: 1 }] }], /n is a whole number/);
  bad([{ id: 'a', entries: [{ gold: -2, w: 1 }] }], /gold is a whole number/);
  bad([{ id: 'a', entries: [{ table: 'b', w: 1 }] }], /no table b/);
  bad([{ id: 'a', entries: [{ table: 'b', w: 1 }] }, { id: 'b', entries: [{ table: 'a', w: 1 }] }], /go round: a > b > a/);
  assert.throws(() => createLoot([{ id: 'a', entries: [{ item: 'ghost', w: 1 }] }], { items: ids }), /no item ghost/);
});

test('the same seed and source drop the same; another source or seed, others', () => {
  const L = createLoot(TABLES, { items: ids, seed: 7 });
  assert.deepEqual(L.roll('chest-small', 'c1'), L.roll('chest-small', 'c1'));
  assert.deepEqual(createLoot(TABLES, { items: ids, seed: 7 }).roll('chest-small', 'c1'), L.roll('chest-small', 'c1'), 'a new run with the seed: the same');
  const many = (seed) => JSON.stringify(Array.from({ length: 20 }, (_, i) => createLoot(TABLES, { items: ids, seed }).roll('chest-small', `c${i}`)));
  assert.notEqual(many(7), many(8), 'another seed: other drops');
  const sources = new Set(Array.from({ length: 20 }, (_, i) => JSON.stringify(L.roll('chest-small', `c${i}`))));
  assert.ok(sources.size > 5, `chests differ from each other (${sources.size} kinds in 20)`);
  assert.throws(() => L.roll('nope'), /no loot table nope/);
});

test('a thousand rolls come out as the weights say, nested tables and ranges too', () => {
  const L = createLoot(TABLES, { items: ids, seed: 3 });
  const N = 1000;
  const foe = { pelt: 0, gold: 0, none: 0 };
  for (let i = 0; i < N; i++) {
    const d = L.roll('foe', `f${i}`);
    if (!d.length) foe.none++; else if (d[0].gold !== undefined) { foe.gold++; assert.equal(d[0].gold, 4); } else foe.pelt++;
  }
  const near = (got, want, what) => assert.ok(Math.abs(got / N - want) < 0.05, `${what}: ${(got / N).toFixed(3)} against ${want.toFixed(3)}`);
  near(foe.pelt, 3 / 6, 'pelt'); near(foe.gold, 2 / 6, 'gold'); near(foe.none, 1 / 6, 'nothing');
  // two rolls of chest-small: a roll is gold 1/2, a potion 1/3, the rare table 1/6 (a gem or 2-4 pelts, half each)
  let golds = 0; let gem = 0; let pelts = 0; let gold = []; const peltN = new Set();
  for (let i = 0; i < N; i++) {
    for (const d of L.roll('chest-small', `c${i}`)) {
      if (d.gold !== undefined) golds++;
      if (d.item === 'gem') gem += d.n;
      if (d.item === 'pelt') { pelts++; peltN.add(d.n); }
    }
    // gold of one roll alone, to see its range
    const one = createLoot([{ id: 'g', entries: [{ gold: [5, 12], w: 1 }] }], { seed: 3 }).roll('g', `g${i}`)[0].gold;
    gold.push(one);
  }
  // a chest with gold in either roll: 1 - (1/2)^2
  near(golds, 3 / 4, 'chests with gold');
  near(gem, 2 * (1 / 6) * (1 / 2), 'gems a chest');
  assert.ok([...peltN].every((n) => n >= 2 && n <= 8), `pelts from the rare table: ${[...peltN]}`);
  assert.equal(Math.min(...gold), 5); assert.equal(Math.max(...gold), 12);
  const mean = gold.reduce((a, b) => a + b, 0) / N;
  assert.ok(Math.abs(mean - 8.5) < 0.3, `gold's mean ${mean.toFixed(2)}`);
  assert.ok(pelts > 0);
});

const floor = { kind: 'box', at: [0, -1, 5], size: [40, 1, 40] };
const go = (x, z) => (t, ch) => { const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz); return d < 0.3 ? {} : { move: [dx / d, dz / d], walk: d < 1 }; };
const walk = (sc, x, z) => { const tr = []; for (let t = 0; t < 6 && Math.hypot(sc.ch.feet[0] - x, sc.ch.feet[2] - z) > 0.35; t += 1 / 60) tr.push(...run(sc, 1 / 60, go(x, z))); return tr; };

test('a chest with a table holds what it rolls for this run; a felled foe drops its table\'s where it fell', () => {
  const lvl = (seed) => ({
    name: 'l', spawn: [0, 0, 0], spawnYaw: 0, killY: -20, items: ITEMS, loot: TABLES, seed,
    pieces: [floor, { kind: 'chest', id: 'box', at: [0, 0, 2.6], yaw: 180, loot: 'chest-small' }, { kind: 'foe', type: 'dummy', id: 'd', at: [4, 0, 1.8], loot: 'rare' }],
  });
  const opened = (seed) => {
    const sc = makeScene(R, lvl(seed), { combat: true });
    walk(sc, 0, 1.2);
    run(sc, 1 / 60, () => ({ talk: true })); run(sc, 0.6);
    return sc;
  };
  const sc = opened(11);
  const want = sc.world.loot.roll('chest-small', 'box');
  const gold = want.filter((d) => d.gold !== undefined).reduce((a, d) => a + d.gold, 0);
  assert.equal(sc.world.state.wallet.gold, gold, 'the gold rolled is in the wallet');
  for (const d of want.filter((x) => x.item)) assert.equal(sc.world.bag.count(d.item), d.n, `${d.item} in the bag`);
  // the same seed: the same chest; across seeds the chest is not always the same
  assert.deepEqual(opened(11).world.state.bag, sc.world.state.bag);
  const kinds = new Set([11, 12, 13, 14, 15, 16].map((s) => JSON.stringify([opened(s).world.state.bag, opened(s).world.state.wallet])));
  assert.ok(kinds.size > 1, 'other runs, other things in it');
  // the dummy: felled by a real blow (one blow's worth of blood), its drop lies where it stood
  const f = sc.cb.foes.find((x) => x.id === 'd'); f.hp = 1;
  walk(sc, 4, -1); walk(sc, 4, 0.5); // up to it from the front, facing it
  const th = sc.mods.find((m) => m.id === 'things');
  let down = false; const heard = [];
  for (let i = 0; i < 6 && !down; i++) {
    for (const s of [...run(sc, 1 / 60, () => ({ attack: true })), ...run(sc, 0.5)]) { heard.push(...(s.world || [])); down ||= (s.world || []).some((e) => e.type === 'foe-down' && e.id === 'd'); }
  }
  assert.ok(down, 'the dummy is down');
  const drop = sc.world.loot.roll('rare', 'd')[0];
  // what it dropped lies where it stood, until the hero comes for it (it may be at the hero's feet already)
  const lying = th.shapes().find((x) => x.type === 'pickup' && x.id === 'd-d0');
  if (lying) assert.ok(Math.hypot(lying.at[0] - 4, lying.at[2] - 1.8) < 1.2, `it lies where the dummy stood: ${lying.at}`);
  for (const p of [[3.4, 1.2], [4.6, 1.2]]) for (const s of [...walk(sc, ...p), ...run(sc, 0.1)]) heard.push(...(s.world || []));
  const got = heard.find((e) => e.type === 'got' && e.id === 'd-d0');
  assert.ok(got, 'the drop was picked up');
  assert.equal(got.item, drop.item); assert.equal(got.n, drop.n);
  assert.ok(sc.world.bag.count(drop.item) >= drop.n);
});
