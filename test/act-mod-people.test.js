// Gameplay module: people and words (src/act/mods/people.js). A person talks
// a line a press, hands over what it gives at the end of the first talk (a key
// a door then opens for; the hook), remembers one thing the hero did (a key
// picked up, a foe felled) and says so; walking off ends a talk; a sign reads
// itself while the hero faces it. And the people's yard in the test field.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { buildLevel } from '../src/act/level.js';
import { MODS } from '../src/act/mods/index.js';
import { solveDungeon, buildDungeon } from '../src/act/dungeon.js';
import { playPlan } from '../src/act/dungeonbot.js';

await R.init();
const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const gym = read('../src/act/levels/gym.json');
const peopleOf = (sc) => sc.mods.find((m) => m.id === 'people');
const ro = (sc) => peopleOf(sc).readout();
/** Heads straight for (x, z), then stands. */
const go = (x, z, extra = {}) => (t, ch) => {
  const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz);
  return d < 0.3 ? { ...extra } : { move: [dx / d, dz / d], ...extra };
};
const reach = (sc, x, z, max = 8) => { for (let t = 0; t < max && Math.hypot(sc.ch.feet[0] - x, sc.ch.feet[2] - z) > 0.4; t += 1 / 60) run(sc, 1 / 60, go(x, z)); };
/** One press of talk (pressed, then let go); the events of the press. */
const press = (sc) => { const tr = run(sc, 1 / 60, () => ({ talk: true })); run(sc, 1 / 60); return tr.flatMap((s) => s.mods || []); };
/** Talks to the end: the lines heard and the events. */
const talk = (sc) => {
  const lines = []; const ev = [];
  ev.push(...press(sc));
  for (let i = 0; i < 20 && ro(sc).open?.kind === 'person'; i++) { lines.push(ro(sc).open.line); ev.push(...press(sc)); }
  return { lines, ev };
};

/** A floor; the keeper at z 4 gives the gate key and remembers the key k1 picked up; the gate at z 10. */
const yard = (extra = []) => ({
  name: 'yard', spawn: [0, 0, 0], spawnYaw: 0, killY: -20,
  pieces: [
    { kind: 'box', at: [0, -1, 5], size: [30, 1, 30] },
    { kind: 'person', id: 'keeper', name: '守门人', at: [0, 0, 4], yaw: 180,
      say: ['这扇门只认我的钥匙。', '拿去吧。'], then: ['门开着呢。'],
      give: { item: 'gate-key', name: '院门钥匙' }, remember: { on: 'pickup:k1', say: ['那把旧钥匙是你捡走的吧？'] } },
    { kind: 'door', id: 'gate', at: [0, 0, 10], key: 'gate-key' },
    { kind: 'key', id: 'k1', at: [6, 0, 0], name: '旧钥匙' },
    { kind: 'sign', id: 'stele', name: '石碑', at: [-5, 0, 4], text: '此地无银三百两。' },
    ...extra,
  ],
});

test('people: the module is there for a person or a sign; what people give is listed; a door may want it as its key', () => {
  const lvl = buildLevel(yard());
  assert.deepEqual(MODS.filter((m) => m.uses(lvl)).map((m) => m.id), ['people']);
  assert.deepEqual(lvl.gives, [{ item: 'gate-key', name: '院门钥匙', by: 'keeper' }]);
  assert.ok(lvl.labels.some((l) => l.text === '守门人' && l.at[1] > 2), 'the name over its head');
  assert.deepEqual(MODS.filter((m) => m.uses(buildLevel({ name: 'bare', spawn: [0, 0, 0], pieces: [] }))), []);
  assert.throws(() => buildLevel({ name: 'x', spawn: [0, 0, 0], pieces: [{ kind: 'person', id: 'p', name: '某人', at: [0, 0, 0] }] }), /something to say/);
  assert.throws(() => buildLevel({ name: 'x', spawn: [0, 0, 0], pieces: [{ kind: 'sign', id: 's', at: [0, 0, 0] }] }), /needs a text/);
  // a person giving the hook brings the hook module
  const hooked = buildLevel({ name: 'h', spawn: [0, 0, 0], pieces: [{ kind: 'person', id: 'old', name: '老人', at: [0, 0, 3], say: ['给你。'], give: { item: 'hook', name: '钩索' } }] });
  assert.deepEqual(MODS.filter((m) => m.uses(hooked)).map((m) => m.id).sort(), ['hook', 'people']);
});

test('people: a talk goes a line a press; at its end the key is handed over and the gate opens for it; then it says its then', () => {
  const sc = makeScene(R, yard());
  run(sc, 0.3);
  assert.equal(ro(sc).near, null, 'too far to talk');
  reach(sc, 0, 2);
  assert.deepEqual(ro(sc).near, { id: 'keeper', name: '守门人' });
  assert.match(peopleOf(sc).text(), /守门人在旁边/);
  const first = talk(sc);
  assert.deepEqual(first.lines, ['这扇门只认我的钥匙。', '拿去吧。']);
  assert.deepEqual(first.ev.filter((e) => e.type === 'give').map((e) => e.text), ['守门人给了你院门钥匙']);
  assert.ok(sc.mx.keys.has('gate-key')); assert.deepEqual(sc.mx.readout().keys, ['院门钥匙']);
  assert.deepEqual(ro(sc).talked, ['keeper']);
  assert.deepEqual(talk(sc).lines, ['门开着呢。'], 'after the first talk: then');
  // round the keeper to the gate: it opens for the key
  reach(sc, 2, 4); reach(sc, 0, 8);
  run(sc, 1);
  assert.ok(sc.mx.byId.get('gate').isOpen, 'the gate opened for the key');
  reach(sc, 0, 12);
  assert.ok(sc.ch.feet[2] > 11.5, `through the gate: ${sc.ch.feet[2]}`);
});

test('people: walking off ends a talk and nothing is handed over; a person stands in the way and turns to the hero', () => {
  const sc = makeScene(R, yard());
  reach(sc, 0, 2);
  press(sc);
  assert.equal(ro(sc).open.line, '这扇门只认我的钥匙。');
  reach(sc, 0, -3);
  assert.equal(ro(sc).open, null, 'walked off');
  assert.ok(!sc.mx.keys.has('gate-key')); assert.deepEqual(ro(sc).talked, []);
  // The old observation point (2.69 m away) is now outside automatic
  // greeting range. Come closer to make the same positive observation.
  reach(sc, 2.5, 3);
  run(sc, 1);
  const facing = () => peopleOf(sc).shapes().find((s) => s.id === 'keeper').yaw;
  assert.ok(Math.cos(facing() - Math.PI) > 0.99, 'still working at a distance');
  reach(sc, 1.2, 3);
  run(sc, 1);
  const target = Math.atan2(sc.ch.feet[0], sc.ch.feet[2] - 4);
  assert.ok(Math.cos(facing() - target) > 0.99, `turned to the hero: ${facing()}`);
  // walking at it: stopped in front of it
  const sc2 = makeScene(R, yard());
  run(sc2, 3, () => ({ move: [0, 1] }));
  assert.ok(sc2.ch.feet[2] < 4 - 0.3 - 0.25, `stopped by the keeper: ${sc2.ch.feet[2]}`);
});

test('people: it remembers the key picked up, before the first talk or after it, and says so once', () => {
  // before: the first talk says its lines and then the remark
  const sc = makeScene(R, yard());
  reach(sc, 6, 0);
  assert.ok(sc.mx.keys.has('k1'));
  assert.deepEqual(ro(sc).seen, ['keeper']);
  reach(sc, 0, 2);
  assert.deepEqual(talk(sc).lines, ['这扇门只认我的钥匙。', '拿去吧。', '那把旧钥匙是你捡走的吧？']);
  assert.deepEqual(talk(sc).lines, ['门开着呢。']);
  // after: the next talk is the remark, the one after that its then
  const sc2 = makeScene(R, yard());
  reach(sc2, 0, 2); talk(sc2);
  const tr = []; for (let t = 0; t < 8 && !sc2.mx.keys.has('k1'); t += 1 / 60) tr.push(...run(sc2, 1 / 60, go(6, 0)));
  assert.ok(tr.flatMap((s) => s.mods || []).some((e) => e.type === 'remember' && e.on === 'pickup:k1'));
  reach(sc2, 0, 2);
  assert.deepEqual(talk(sc2).lines, ['那把旧钥匙是你捡走的吧？']);
  assert.deepEqual(talk(sc2).lines, ['门开着呢。']);
});

test('people: it remembers a foe felled in a fight', () => {
  const spec = yard([{ kind: 'foe', id: 'post', type: 'dummy', at: [4, 0, 2], yaw: 180 }]);
  spec.pieces[1] = { ...spec.pieces[1], remember: { on: 'down:post', say: ['那个木桩是你打倒的。'] } };
  const sc = makeScene(R, spec, { combat: true });
  reach(sc, 4, 0.8);
  for (let i = 0; i < 40 && !ro(sc).seen.length; i++) run(sc, 0.25, (t) => ({ attack: t < 0.05 }));
  assert.deepEqual(ro(sc).seen, ['keeper'], 'it saw the post go down');
  reach(sc, 0, 2);
  assert.ok(talk(sc).lines.includes('那个木桩是你打倒的。'));
});

test('people: a sign reads itself while the hero stands at it facing it, and is marked read once', () => {
  const sc = makeScene(R, yard());
  // walking past it facing away: nothing
  reach(sc, -5, 1.6);
  run(sc, 0.3, () => ({ move: [0, -0.01] }));
  assert.equal(ro(sc).open, null, 'facing away');
  // turned to it
  run(sc, 0.4, () => ({ move: [0, 0.3] }));
  run(sc, 0.1);
  assert.deepEqual(ro(sc).open && { kind: ro(sc).open.kind, name: ro(sc).open.name, line: ro(sc).open.line }, { kind: 'sign', name: '石碑', line: '此地无银三百两。' });
  assert.deepEqual(ro(sc).read, ['stele']);
  reach(sc, -5, -3);
  assert.equal(ro(sc).open, null, 'walked off');
});

test('people: an old man hands over the hook, and the hook is the hero\'s', () => {
  const sc = makeScene(R, { name: 'h', spawn: [0, 0, 0], killY: -20, pieces: [
    { kind: 'box', at: [0, -1, 5], size: [20, 1, 20] },
    { kind: 'person', id: 'old', name: '老人', at: [0, 0, 3], yaw: 180, say: ['这个给你。'], give: { item: 'hook', name: '钩索' } },
  ] });
  const hook = sc.mods.find((m) => m.id === 'hook');
  assert.equal(hook.readout().has, false);
  reach(sc, 0, 1.2);
  const { ev } = talk(sc);
  assert.ok(ev.some((e) => e.type === 'give' && e.text === '老人给了你钩索'));
  assert.equal(hook.readout().has, true);
});

test('people: in the test field, the keeper\'s key opens the yard gate; it remembers the cracked wall broken; the stele inside reads', () => {
  const sc = makeScene(R, gym, { view: 'people', combat: true });
  const keeper = sc.level.spots.find((s) => s.id === 'gym-keeper');
  const gate = sc.mx.byId.get('gym-gate');
  const stele = sc.level.spots.find((s) => s.id === 'gym-stele');
  assert.ok(keeper && gate && stele, 'the keeper, the gate and the stele are there');
  assert.equal(gate.key, 'gym-gate-key'); assert.equal(keeper.give.item, 'gym-gate-key');
  assert.equal(keeper.remember.on, 'break:gym-wall');
  assert.ok(sc.level.solids.filter((s) => s.id?.startsWith('people-wall')).every((s) => s.nohook), 'the yard\'s walls cannot be hooked over');
  // up to the keeper, talk to the end
  reach(sc, keeper.at[0], keeper.at[2] - 1.5);
  const first = talk(sc);
  assert.ok(first.lines.length >= 2 && first.ev.some((e) => e.type === 'give'));
  // the gate opens for the key, and inside the stele reads itself
  reach(sc, gate.at[0], gate.at[2] - 2); run(sc, 1);
  assert.ok(gate.isOpen, 'the gate opened');
  reach(sc, stele.at[0], stele.at[2] - 1.5, 10);
  run(sc, 0.3, () => ({ move: [0, 0.2] })); run(sc, 0.1);
  assert.equal(ro(sc).open?.id, 'gym-stele');
  // the cracked wall in the mechanisms' corridor broken (as blows would): next talk, the keeper says so
  const wall = sc.mx.byId.get('gym-wall');
  for (let i = 0; i < 2; i++) sc.mx.strikables().find((x) => x.id === 'gym-wall')?.hit({ heavy: true });
  run(sc, 0.1);
  assert.ok(wall.broken, 'the wall is broken');
  assert.deepEqual(ro(sc).seen, ['gym-keeper']);
  reach(sc, keeper.at[0], keeper.at[2] - 1.5, 12);
  assert.deepEqual(talk(sc).lines, keeper.remember.say);
});

test('people in a dungeon: the key a person gives opens its door (to the solver it is found in the person\'s room); the bot talks it out of them', () => {
  const spec = {
    id: 'pd', name: '问路', start: 'gate', goal: 'vault',
    rooms: [
      { id: 'gate', at: [0, 0], items: [{ kind: 'sign', name: '路牌', text: '守库人在隔壁。' }] },
      { id: 'hall', at: [1, 0], items: [{ kind: 'person', name: '守库人', say: ['你要进库房？', '钥匙给你。'], give: { kind: 'key', id: 'vault-key', name: '库房钥匙' } }] },
      { id: 'vault', at: [2, 0] },
    ],
    links: [{ a: 'gate', b: 'hall', via: 'open' }, { a: 'hall', b: 'vault', via: 'key', key: 'vault-key' }],
  };
  const s = solveDungeon(spec);
  assert.ok(s.ok, s.problems.join(' | '));
  assert.deepEqual(s.plan.map((x) => x.do), ['go', 'talk', 'go']);
  assert.deepEqual(s.bypassed, []);
  // without the person the key is nowhere
  const none = structuredClone(spec); none.rooms[1].items = [{ kind: 'person', name: '守库人', say: ['……'] }];
  assert.ok(solveDungeon(none).problems.some((p) => /no key called vault-key/.test(p)));
  const bad = structuredClone(spec); bad.rooms[1].items = [{ kind: 'person', name: '守库人', give: { kind: 'key', id: 'vault-key' } }, { kind: 'sign' }];
  const bp = solveDungeon(bad).problems;
  assert.ok(bp.some((p) => /needs a name and something to say/.test(p)) && bp.some((p) => /a sign has no text/.test(p)), bp.join(' | '));
  // built and played: up to the keeper, talked to the end, through the door
  const { level, geo } = buildDungeon(spec);
  assert.equal(level.pieces.filter((p) => p.kind === 'person').length, 1);
  assert.equal(level.pieces.filter((p) => p.kind === 'sign').length, 1);
  const sc = makeScene(R, level);
  const res = playPlan(sc, geo, s.plan);
  assert.ok(res.ok, JSON.stringify(res.steps));
  assert.deepEqual(sc.mx.readout().keys, ['库房钥匙']);
});
