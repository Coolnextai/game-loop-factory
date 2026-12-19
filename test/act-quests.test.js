// Bounties (src/act/quests.js, docs/21 3.7, plan W2.10; A2, A8, A10): wrong ones are caught; a bounty is
// taken at a board or from a person, counts only what happens after it is taken, is ready once its
// goal holds (and active again if it stops holding), and turned in gives the reward (the things
// brought are handed over); felling, bringing and reaching, each played for real; R keeps them.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { turnInEffects } from '../src/act/quests.js';

await R.init();
const ITEMS = [
  { id: 'potion', name: '回春药', kind: 'consumable', stack: 5, value: 8, use: [{ heal: 5 }] },
  { id: 'pelt', name: '狼皮', kind: 'material', stack: 10, value: 4 },
];
const QUESTS = [
  { id: 'q-pelts', name: '收狼皮', text: '带 3 块狼皮回来。', goal: { has: 'pelt', n: 3 }, reward: [{ earn: 20 }, { give: 'potion' }] },
  { id: 'q-dummy', name: '打木桩', goal: { count: 'foe-down:dummy', n: 1 }, reward: [{ earn: 30 }] },
  { id: 'q-reach', name: '去存档点', goal: { count: 'checkpoint:cp', n: 1 }, reward: [{ earn: 10 }] },
];
const floor = { kind: 'box', at: [0, -1, 5], size: [40, 1, 40] };
const lvl = (pieces, quests = QUESTS) => ({ name: 't', spawn: [0, 0, 0], spawnYaw: 0, killY: -20, items: ITEMS, quests, pieces: [floor, ...pieces] });
const bus = (tr) => tr.flatMap((s) => s.world || []);

test('a carried goal and its matching hand-in cost are charged once, including in an old save', () => {
  for (const repeated of [true,false]) {
    const reward = [...(repeated ? [{take:'pelt', n:3}] : []),{give:'potion'}, {earn:8}];
    const quest = { ...QUESTS[0], reward };
    const sc = makeScene(R,lvl([], [quest]));
    const w = sc.world;
    w.quests.take(quest.id);
    w.bag.give('pelt',3); w.quests.step();
    assert.equal(w.quests.stateOf(quest.id),'ready');
    const s = w.meta();
    const next = makeScene(R,lvl([], [quest]),{meta:s}).world;
    assert.equal(next.quests.turnIn(quest.id),'');
    assert.equal(next.bag.count('pelt'),0);
    assert.equal(next.bag.count('potion'),1);
    assert.equal(next.state.wallet.gold,8);
    assert.ok(next.quests.turnIn(quest.id));
    assert.equal(next.state.wallet.gold,8);
  }
  const cost = {goal:{all:[{has:'a'},{has:'b',n:2}]},reward:[{take:'b',n:2},{take:'c'}, {take:'a'}, {take:'a',n:2}]};
  assert.deepEqual(turnInEffects(cost), [{take:'a',n:1},{take:'b',n:2},{take:'c'},{take:'a',n:2}]);
  assert.equal(cost.reward.length,4);
});
const go = (x, z) => (t, ch) => { const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz); return d < 0.3 ? {} : { move: [dx / d, dz / d], walk: d < 1 }; };
const walk = (sc, x, z, secs = 6) => { const tr = []; for (let t = 0; t < secs && Math.hypot(sc.ch.feet[0] - x, sc.ch.feet[2] - z) > 0.35; t += 1 / 60) tr.push(...run(sc, 1 / 60, go(x, z))); return tr; };
const press = (sc) => [...run(sc, 1 / 60, () => ({ talk: true })), ...run(sc, 1 / 60)];
const q = (sc, id) => sc.world.quests.readout().find((x) => x.id === id);

test('wrong bounties are caught, each with what is wrong', () => {
  assert.throws(() => makeScene(R, lvl([], [{ id: 'a', goal: { has: 'pelt' }, reward: [] }])), /bounty a: needs a name/);
  assert.throws(() => makeScene(R, lvl([], [{ id: 'a', name: 'A', goal: { have: 'pelt' }, reward: [] }])), /bounty a.goal: .* is no condition/);
  assert.throws(() => makeScene(R, lvl([], [{ id: 'a', name: 'A', goal: { has: 'ghost' }, reward: [] }])), /bounty a.goal.*no item ghost/);
  assert.throws(() => makeScene(R, lvl([], [{ id: 'a', name: 'A', goal: { has: 'pelt' }, reward: [{ give: 'elixir' }] }])), /bounty a.reward\[0\]: no item elixir/);
  assert.throws(() => makeScene(R, lvl([], [{ id: 'a', name: 'A', goal: { has: 'pelt' } }, { id: 'a', name: 'B', goal: { has: 'pelt' } }])), /bounty a: two bounties/);
  assert.throws(() => makeScene(R, lvl([{ kind: 'board', id: 'b', at: [0, 0, 3], quests: ['nope'] }])), /board b: no bounty nope/);
  assert.throws(() => makeScene(R, lvl([{ kind: 'person', id: 'p', name: '猎人', say: ['嗯'], at: [0, 0, 3], quests: ['nope'] }])), /person p: no bounty nope/);
});

test('bringing: taken at the board, pelts picked up make it ready, dropping one makes it active again, turned in it pays and takes the pelts', () => {
  const sc = makeScene(R, lvl([
    { kind: 'board', id: 'b', name: '悬赏板', at: [0, 0, 2.6], quests: ['q-pelts'] },
    { kind: 'pickup', id: 'p1', at: [3, 0, 0], item: 'pelt', n: 3 },
  ]));
  const qs = sc.world.quests;
  assert.equal(q(sc, 'q-pelts').state, 'offered');
  walk(sc, 0, 1.2);
  const ev = bus(press(sc));
  assert.deepEqual(ev.filter((e) => e.type === 'board').map((e) => e.quests), [['q-pelts']], 'F at the board: its bounties (the page opens the panel)');
  assert.equal(qs.whyNotTurnIn('q-pelts'), '还没接');
  assert.equal(qs.take('q-pelts'), '');
  assert.equal(qs.take('q-pelts'), '已经接了');
  assert.deepEqual([q(sc, 'q-pelts').state, q(sc, 'q-pelts').progress], ['active', '0/3']);
  assert.match(qs.lines()[0], /收狼皮.*0\/3/, 'shown on screen while taken');
  walk(sc, 3, 0); run(sc, 0.1);
  assert.deepEqual([q(sc, 'q-pelts').state, q(sc, 'q-pelts').progress], ['ready', '3/3']);
  assert.match(qs.lines()[0], /可交/);
  sc.world.bag.drop('pelt', 1); walk(sc, 6, 0); run(sc, 0.1); // thrown, and walked away from (it lies at 3, 0)
  assert.deepEqual([q(sc, 'q-pelts').state, q(sc, 'q-pelts').progress], ['active', '2/3'], 'one short again');
  assert.match(qs.whyNotTurnIn('q-pelts'), /还没做完：2\/3/);
  walk(sc, 3, 0); run(sc, 0.1);
  assert.equal(q(sc, 'q-pelts').state, 'ready', 'picked up again');
  const tr = [];
  assert.equal(qs.turnIn('q-pelts'), '');
  tr.push(...run(sc, 1 / 60));
  assert.equal(sc.world.state.wallet.gold, 20);
  assert.equal(sc.world.bag.count('pelt'), 0, 'the pelts are handed over');
  assert.equal(sc.world.bag.count('potion'), 1);
  assert.equal(q(sc, 'q-pelts').state, 'done');
  assert.equal(qs.turnIn('q-pelts'), '已经交过了');
  assert.deepEqual(qs.lines(), [], 'a done bounty leaves the screen');
  assert.ok(bus(tr).some((e) => e.type === 'quest' && e.id === 'q-pelts' && e.state === 'done'), 'on the bus');
});

test('felling: a foe felled before the bounty is taken does not count; one felled after does', () => {
  const sc = makeScene(R, lvl([
    { kind: 'foe', type: 'dummy', id: 'd1', at: [-0.4, 0, 1.4] },
    { kind: 'foe', type: 'dummy', id: 'd2', at: [0.4, 0, 1.4] },
  ]), { combat: true });
  for (const f of sc.cb.foes) f.hp = 1;
  const fell = (id) => { for (let i = 0; i < 8 && sc.cb.foes.find((f) => f.id === id).hp > 0; i++) run(sc, 1 / 60, () => ({ attack: true })), run(sc, 0.7); run(sc, 0.5); };
  sc.cb.foes.find((f) => f.id === 'd2').hp = 99; // only d1 falls first
  fell('d1');
  assert.equal(sc.world.state.counts['foe-down:dummy'], 1);
  sc.world.quests.take('q-dummy'); run(sc, 1 / 60);
  assert.deepEqual([q(sc, 'q-dummy').state, q(sc, 'q-dummy').progress], ['active', '0/1'], 'felled before it was taken: not counted');
  sc.cb.foes.find((f) => f.id === 'd2').hp = 1;
  fell('d2');
  assert.deepEqual([q(sc, 'q-dummy').state, q(sc, 'q-dummy').progress], ['ready', '1/1']);
  assert.equal(sc.world.quests.turnIn('q-dummy'), '');
  assert.equal(sc.world.state.wallet.gold, 30);
});

test('reaching: walked to the checkpoint once taken; R keeps the bounty, its state and its counts', () => {
  const sc = makeScene(R, lvl([{ kind: 'checkpoint', id: 'cp', at: [0, 0, 6], yaw: 0 }]));
  walk(sc, 0, 6); walk(sc, 0, 0);
  sc.world.quests.take('q-reach'); run(sc, 1 / 60);
  assert.equal(q(sc, 'q-reach').state, 'active', 'reached before it was taken: not counted');
  const R_ = () => { sc.mx.reset(); for (const m of sc.mods) m.reset(); sc.world.reset(); }; // what R does (main.js)
  R_();
  assert.equal(q(sc, 'q-reach').state, 'active', 'R keeps a taken bounty');
  walk(sc, 0, 6); run(sc, 0.2);
  assert.equal(q(sc, 'q-reach').state, 'ready');
  R_();
  assert.equal(q(sc, 'q-reach').state, 'ready', 'and a ready one');
});

test('a person with bounties: talked through, the bounties are offered (the page opens the same panel)', () => {
  const sc = makeScene(R, lvl([{ kind: 'person', id: 'hunter', name: '猎人', say: ['林子里狼多。'], at: [0, 0, 2.4], quests: ['q-pelts', 'q-reach'] }]));
  walk(sc, 0, 1);
  const ev = [...bus(press(sc)), ...bus(press(sc))];
  assert.deepEqual(ev.filter((e) => e.type === 'quests').map((e) => [e.name, e.quests]), [['猎人', ['q-pelts', 'q-reach']]]);
});

test('the test field: its board offers three bounties, one of each kind', async () => {
  const gym = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../src/act/levels/gym.json', import.meta.url), 'utf8'));
  const sc = makeScene(R, gym, { combat: true });
  const ids = sc.world.quests.readout().map((x) => x.id);
  assert.deepEqual(ids, ['q-pelts', 'q-archer', 'q-reach']);
  assert.deepEqual(gym.pieces.find((s) => s.id === 'gym-board').quests, ids);
});
