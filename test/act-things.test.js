// Things in a level that the world's state reads and changes (src/act/mods/things.js, docs/21 3.5,
// plan W2.6): wrong ones are caught; walked over, a pickup goes into the bag or the wallet, and a
// full bag leaves it lying; a chest opens once and what it holds falls out to be picked up; a board
// and a merchant say so on the bus; F goes to the nearest thing only; a gate takes the hero on only
// while its condition holds.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { checkDungeon, solveDungeon, buildDungeon } from '../src/act/dungeon.js';
import { playPlan } from '../src/act/dungeonbot.js';
import { fAction } from '../src/act/mods/index.js';

await R.init();
const ITEMS = [
  { id: 'potion', name: '回春药', kind: 'consumable', stack: 5, value: 8, use: [{ heal: 5 }] },
  { id: 'pelt', name: '狼皮', kind: 'material', stack: 10, value: 4 },
  { id: 'blade', name: '铁刃', kind: 'gear', slot: 'weapon', value: 30, fight: { dmgMul: 'x1.3' } },
];
const floor = { kind: 'box', at: [0, -1, 5], size: [40, 1, 40] };
const lvl = (pieces) => ({ name: 't', spawn: [0, 0, 0], spawnYaw: 0, killY: -20, items: ITEMS, pieces: [floor, ...pieces] });
const bus = (tr) => tr.flatMap((s) => s.world || []);
const go = (x, z, extra = {}) => (t, ch) => {
  const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz);
  return d < 0.3 ? { ...extra } : { move: [dx / d, dz / d], walk: d < 1, ...extra };
};
const walk = (sc, x, z, secs = 6) => { const tr = []; for (let t = 0; t < secs && Math.hypot(sc.ch.feet[0] - x, sc.ch.feet[2] - z) > 0.35; t += 1 / 60) tr.push(...run(sc, 1 / 60, go(x, z))); return tr; };
const press = (sc) => [...run(sc, 1 / 60, () => ({ talk: true })), ...run(sc, 1 / 60)];
const things = (sc) => sc.mods.find((m) => m.id === 'things');

test('wrong things are caught, each with what is wrong', () => {
  assert.throws(() => makeScene(R, lvl([{ kind: 'pickup', id: 'p', at: [0, 0, 2], item: 'ghost' }])), /pickup p: no item ghost/);
  assert.throws(() => makeScene(R, lvl([{ kind: 'pickup', id: 'p', at: [0, 0, 2], gold: 0 }])), /gold must be/);
  assert.throws(() => makeScene(R, lvl([{ kind: 'chest', id: 'c', at: [0, 0, 2], drops: [{ item: 'potion', n: -1 }] }])), /chest c.drops\[0\]: n must be/);
  assert.throws(() => makeScene(R, lvl([{ kind: 'chest', id: 'c', at: [0, 0, 2] }])), /drops .* or loot .* say what it holds/);
  assert.throws(() => makeScene(R, lvl([{ kind: 'chest', id: 'c', at: [0, 0, 2], drops: 'potion' }])), /drops is a list/);
  assert.throws(() => makeScene(R, lvl([{ kind: 'chest', id: 'c', at: [0, 0, 2], loot: 'nope' }])), /chest c: no loot table nope/);
  assert.throws(() => makeScene(R, lvl([{ kind: 'gate', id: 'g', at: [0, 0, 6] }])), /gate g: where does it go/);
  assert.throws(() => makeScene(R, lvl([{ kind: 'gate', id: 'g', at: [0, 0, 6], to: 'x', when: { down: ['nobody'] } }]), { combat: true }), /gate g: no foe nobody/);
  assert.throws(() => makeScene(R, lvl([{ kind: 'person', id: 'm', name: '商人', say: ['买点什么'], at: [0, 0, 3], shop: { stock: [{ item: 'ghost', n: 1 }] } }])), /stocks ghost/);
});

test('walked over, a pickup goes into the bag or the wallet; a full bag leaves it lying', () => {
  const sc = makeScene(R, lvl([
    { kind: 'pickup', id: 'p1', at: [0, 0, 2], item: 'pelt', n: 3 },
    { kind: 'pickup', id: 'g1', at: [0, 0, 4], gold: 12 },
    { kind: 'pickup', id: 'p2', at: [0, 0, 6], item: 'potion' },
  ]));
  const { world } = sc;
  // the bag holds one slot more than the pelt's: then it is full
  for (let i = 0; i < world.bag.size - 1; i++) world.bag.give('blade', 1, { quiet: true });
  const tr = [...walk(sc, 0, 2.2), ...walk(sc, 0, 4.2), ...walk(sc, 0, 6.2)];
  const ev = bus(tr);
  assert.equal(world.bag.count('pelt'), 3, 'the pelts are in the bag');
  assert.ok(ev.some((e) => e.type === 'got' && e.item === 'pelt' && e.n === 3 && e.id === 'p1'));
  assert.equal(world.state.wallet.gold, 12, 'the gold is in the wallet');
  assert.ok(ev.some((e) => e.type === 'earned' && e.n === 12 && e.id === 'g1'));
  assert.equal(world.bag.count('potion'), 0, 'no room for the potion');
  assert.deepEqual(things(sc).readout().pickups, ['p2'], 'it is still lying there');
  assert.match(things(sc).text(), /背包满了/);
  // make room (taken out, not thrown: a thrown thing would land here too), step off and back on: now it is taken
  world.bag.take('blade');
  walk(sc, 0, 4); walk(sc, 0, 6.2);
  assert.equal(world.bag.count('potion'), 1);
  assert.deepEqual(things(sc).readout().pickups, []);
});

test('a chest opens once at F; what it holds falls out in front and is picked up', () => {
  const sc = makeScene(R, lvl([{ kind: 'chest', id: 'c', at: [0, 0, 3], yaw: 180, drops: [{ item: 'potion', n: 2 }, { gold: 7 }] }]));
  walk(sc, 0, 1.4);
  assert.equal(things(sc).readout().near?.kind, 'chest');
  const ev = bus(press(sc));
  assert.ok(ev.some((e) => e.type === 'chest' && e.id === 'c'));
  assert.equal(sc.world.state.counts['chest:c'], 1);
  assert.deepEqual(things(sc).readout().opened, ['c']);
  // it faces the hero (yaw 180: toward -z): what it held falls out between the two, at the hero's feet,
  // and is picked up as it lands
  ev.push(...bus(run(sc, 0.3)));
  assert.ok(ev.some((e) => e.type === 'got' && e.item === 'potion' && e.n === 2 && e.id === 'c-d0'), 'the potions out of the chest');
  assert.ok(ev.some((e) => e.type === 'earned' && e.n === 7 && e.id === 'c-d1'), 'the gold out of the chest');
  assert.equal(sc.world.bag.count('potion'), 2);
  assert.equal(sc.world.state.wallet.gold, 7);
  // stood off to the side, what falls out stays where it fell: in front of the chest
  const sc2 = makeScene(R, lvl([{ kind: 'chest', id: 'c', at: [0, 0, 3], yaw: 180, drops: [{ item: 'pelt' }] }]));
  walk(sc2, -1.9, 2.4); press(sc2);
  const [d] = things(sc2).shapes().filter((x) => x.type === 'pickup');
  assert.ok(d && d.at[2] < 2.2 && Math.abs(d.at[0]) < 0.5, `fell in front of the chest: ${d?.at.map((v) => v.toFixed(2))}`);
  // pressing again: nothing more
  assert.equal(things(sc).readout().near, null, 'an opened chest is done with');
  assert.ok(!bus(press(sc)).some((e) => e.type === 'chest'));
});

test('a board and a merchant say so on the bus; F goes to the nearest thing only', () => {
  const sc = makeScene(R, { ...lvl([
    { kind: 'board', id: 'b', at: [-1.2, 0, 2.6], quests: ['q-archers'] },
    { kind: 'person', id: 'smith', name: '老铁匠', say: ['要点什么？'], at: [1.4, 0, 2.6], shop: { stock: [{ item: 'potion', n: 5 }], sell: 0.5 } },
  ]), quests: [{ id: 'q-archers', name: '射手', goal: { count: 'foe-down:archer', n: 3 }, reward: [] }] });
  // nearer the board: F looks at the board, the merchant says nothing
  walk(sc, -1.1, 1.1);
  let ev = bus(press(sc));
  assert.deepEqual(ev.filter((e) => e.type === 'board').map((e) => e.quests), [['q-archers']]);
  assert.ok(!ev.some((e) => e.type === 'talked'), 'not both at one press');
  // nearer the merchant: a talk, and at its end the shop
  walk(sc, 1.3, 1.1);
  ev = [...bus(press(sc)), ...bus(press(sc))];
  assert.ok(ev.some((e) => e.type === 'talked' && e.person === 'smith'));
  assert.ok(ev.some((e) => e.type === 'shop' && e.person === 'smith'), 'the talk ends in the shop');
  assert.ok(!ev.some((e) => e.type === 'board'));
});

test('the phone\'s F button is named for what F does: 开箱, 悬赏, 买卖 then 继续…, 说话; hidden with nothing in reach', () => {
  const sc = makeScene(R, lvl([
    { kind: 'chest', id: 'c', at: [-3, 0, 3], drops: [{ item: 'potion' }] },
    { kind: 'board', id: 'b', at: [0, 0, 3], quests: [] },
    { kind: 'person', id: 'smith', name: '老铁匠', say: ['要点什么？', '刀不错'], at: [3, 0, 3], shop: { stock: [{ item: 'potion', n: 5 }] } },
    { kind: 'person', id: 'kid', name: '小孩', say: ['你好'], at: [3, 0, 9] },
  ]));
  assert.equal(fAction(sc.mods), null, 'nothing in reach: no button');
  walk(sc, -3, 1.5);
  assert.equal(fAction(sc.mods), '开箱');
  bus(press(sc));
  assert.ok(things(sc).readout().opened.includes('c'), 'the tap does what the button says');
  assert.notEqual(fAction(sc.mods), '开箱', 'an opened chest is done with');
  walk(sc, 0, 1.5);
  assert.equal(fAction(sc.mods), '悬赏');
  walk(sc, 3, 1.5);
  assert.equal(fAction(sc.mods), '买卖');
  bus(press(sc));
  assert.equal(fAction(sc.mods), '继续', 'in a talk, the next line');
  bus(press(sc));
  assert.equal(fAction(sc.mods), '买卖', 'the last line ends in the shop');
  const ev = bus(press(sc));
  assert.ok(ev.some((e) => e.type === 'shop'));
  walk(sc, 6, 3); walk(sc, 3, 7.5);
  assert.equal(fAction(sc.mods), '说话');
});

test('a gate takes the hero on only while its condition holds, once a walk in', () => {
  const sc = makeScene(R, lvl([{ kind: 'gate', id: 'g', at: [0, 0, 5], yaw: 180, to: 'dungeon-2', when: { flag: 'cleared-1' }, lockedText: '先打完第一座' }]));
  assert.equal(things(sc).readout().gates.g, 'locked');
  // its front faces -z (yaw 180): walked into from the hero's side
  let ev = bus(walk(sc, 0, 5));
  assert.deepEqual(ev.filter((e) => e.type === 'gateLocked').map((e) => e.id), ['g']);
  assert.ok(!ev.some((e) => e.type === 'travel'));
  assert.ok(sc.ch.feet[2] < 5.2, 'the wall behind the opening stops the hero');
  ev = bus(run(sc, 0.5));
  assert.ok(!ev.some((e) => e.type === 'gateLocked'), 'said once a walk in');
  walk(sc, 0, 2);
  sc.world.state.flags['cleared-1'] = true;
  assert.equal(things(sc).readout().gates.g, 'open');
  ev = bus(walk(sc, 0, 5));
  assert.deepEqual(ev.filter((e) => e.type === 'travel').map((e) => e.to), ['dungeon-2']);
});

test('the test field\'s things area: pick up, open the chest for the blade, the gate opens, the board, the peddler', async () => {
  const gym = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../src/act/levels/gym.json', import.meta.url), 'utf8'));
  const sc = makeScene(R, gym, { view: 'things' });
  const at = (id) => gym.pieces.find((p) => p.id === id).at;
  const ev = [];
  for (const id of ['gym-pelts', 'gym-gold', 'gym-potion']) ev.push(...bus(walk(sc, at(id)[0], at(id)[2])));
  assert.equal(sc.world.bag.count('pelt'), 3); assert.equal(sc.world.bag.count('potion'), 1); assert.equal(sc.world.state.wallet.gold, 10);
  // the gate wants the blade: not yet
  const gate = at('gym-gate-out');
  ev.push(...bus(walk(sc, gate[0], gate[2] - 2.5)), ...bus(walk(sc, gate[0], gate[2])));
  assert.ok(ev.some((e) => e.type === 'gateLocked'));
  // the chest holds it
  const chest = at('gym-chest');
  walk(sc, gate[0], gate[2] - 3); walk(sc, chest[0], chest[2] - 1.6);
  ev.push(...bus(press(sc)), ...bus(run(sc, 0.5)));
  assert.equal(sc.world.bag.count('blade'), 1, 'the blade out of the chest');
  // now the gate takes the hero on
  walk(sc, gate[0], gate[2] - 2.5);
  ev.push(...bus(walk(sc, gate[0], gate[2])));
  assert.deepEqual(ev.filter((e) => e.type === 'travel').map((e) => e.to), ['camp']);
  // the board, then the peddler's shop
  const board = at('gym-board');
  walk(sc, board[0], board[2] - 3); walk(sc, board[0], board[2] - 1.4);
  ev.push(...bus(press(sc)));
  assert.ok(ev.some((e) => e.type === 'board' && e.id === 'gym-board'));
  const peddler = at('gym-peddler');
  walk(sc, peddler[0], peddler[2] - 1.5);
  ev.push(...bus(press(sc)), ...bus(press(sc)));
  assert.ok(ev.some((e) => e.type === 'shop' && e.person === 'gym-peddler'));
});

test('a dungeon can hold chests, pickups and a merchant: checked, not in the way of the plan, there to open', () => {
  const spec = {
    id: 'tt', name: '小地牢', start: 'a', goal: 'c', items: ITEMS,
    rooms: [
      { id: 'a', at: [0, 0], items: [{ kind: 'chest', drops: [{ item: 'potion' }, { gold: 5 }] }, { kind: 'pickup', item: 'pelt', n: 2 }, { kind: 'key', id: 'k' }] },
      { id: 'b', at: [1, 0], items: [{ kind: 'person', name: '货郎', say: ['来看看'], shop: { stock: [{ item: 'blade', n: 1 }] } }, { kind: 'pickup', gold: 9 }] },
      { id: 'c', at: [2, 0] },
    ],
    links: [{ a: 'a', b: 'b', via: 'key', key: 'k' }, { a: 'b', b: 'c', via: 'open' }],
  };
  const has = (spec2, re) => { const p = checkDungeon(spec2).problems; assert.ok(p.some((x) => re.test(x)), `no problem like ${re} in: ${p.join(' | ')}`); };
  assert.deepEqual(checkDungeon(spec).problems, []);
  const room = (i, items) => ({ ...spec, rooms: spec.rooms.map((r, k) => (k === i ? { ...r, items } : r)) });
  has(room(2, [{ kind: 'pickup', item: 'ghost' }]), /room c: pickup: no item ghost/);
  has(room(2, [{ kind: 'pickup', gold: 0 }]), /gold must be/);
  has(room(2, [{ kind: 'chest' }]), /a chest needs drops/);
  has(room(2, [{ kind: 'person', name: '甲', say: ['嗯'], shop: { stock: [{ item: 'ghost' }] } }]), /shop stock\[0\]: no item ghost/);
  has({ ...spec, items: [{ id: 'x', name: 'x', kind: 'food' }] }, /items: .*kind is one of/);
  // to the solver they are no steps: the same plan as without them
  const bare = { ...spec, rooms: spec.rooms.map((r) => ({ ...r, items: (r.items || []).filter((it) => it.kind === 'key') })) };
  const s = solveDungeon(spec);
  assert.ok(s.ok, s.problems.join('; '));
  assert.deepEqual(s.plan, solveDungeon(bare).plan);
  // built: the things are in the level and the plan is played to the goal past them
  const { level, geo } = buildDungeon(spec);
  assert.deepEqual(geo.things.map((t) => t.kind).sort(), ['chest', 'pickup', 'pickup']);
  assert.deepEqual(level.items.map((i) => i.id), ITEMS.map((i) => i.id));
  const sc = makeScene(R, level, { combat: true });
  assert.ok(sc.mods.some((m) => m.id === 'things'));
  assert.ok(playPlan(sc, geo, s.plan).ok, 'the plan still reaches the goal');
  // and the chest is there to open: walk to it from the start, F
  const sc2 = makeScene(R, level, { combat: true });
  const chest = geo.things.find((t) => t.kind === 'chest').at;
  const st = geo.rooms.a.c;
  const dx = chest[0] - st[0]; const dz = chest[2] - st[2]; const l = Math.hypot(dx, dz);
  walk(sc2, chest[0] - dx / l * 1.5, chest[2] - dz / l * 1.5, 8);
  const ev = [...bus(press(sc2)), ...bus(run(sc2, 0.5))];
  assert.ok(ev.some((e) => e.type === 'chest'), 'the chest opened');
});

test('thrown out of the bag, a thing lands at the hero\'s feet; stepped away from and come back to, it goes back in', () => {
  const sc = makeScene(R, { name: 't', spawn: [0, 0, 0], spawnYaw: 0, killY: -20, items: ITEMS, pieces: [floor] });
  const { world } = sc;
  assert.ok(things(sc), 'a level with a bag has somewhere for thrown things to land');
  world.bag.give('pelt', 3, { quiet: true });
  run(sc, 0.3);
  const at = [...sc.ch.feet];
  assert.ok(world.bag.drop('pelt', 3), 'thrown away (the bag panel\'s 扔)');
  assert.equal(world.bag.count('pelt'), 0);
  const tr = run(sc, 1);
  const lying = things(sc).readout().pickups;
  assert.equal(lying.length, 1, 'it lies on the floor');
  const shape = things(sc).shapes().find((s) => s.id === lying[0]);
  assert.ok(Math.hypot(shape.at[0] - at[0], shape.at[2] - at[2]) < 0.5, 'at the hero\'s feet');
  assert.ok(tr.flatMap((s) => s.mods || []).some((e) => e.type === 'thrown' && e.item === 'pelt' && e.n === 3), 'and says so');
  assert.equal(world.bag.count('pelt'), 0, 'standing on it does not take it straight back');
  // walk off, then back over it
  walk(sc, 0, 4); run(sc, 0.2);
  assert.equal(world.bag.count('pelt'), 0, 'still lying there while the hero is away');
  walk(sc, at[0], at[2]); run(sc, 0.3);
  assert.equal(world.bag.count('pelt'), 3, 'walked back over: all three pelts back in the bag');
  assert.deepEqual(things(sc).readout().pickups, []);
  // a second throw lands too, and R clears what lies on the floor
  world.bag.drop('pelt', 1); run(sc, 0.1);
  assert.equal(things(sc).readout().pickups.length, 1);
  things(sc).reset();
  assert.equal(things(sc).readout().pickups.length, 0);
});
