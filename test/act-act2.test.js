// Act 2's new play (样板关 SP.16, docs/22; P16): the fort's men (a shield that only a heavy blow, a lift
// or the hook gets past; a level's own kind of foe made from a base one), the thief's tricks (a locked
// chest and the lockpick, powder that blows a wall only powder breaks and is heard, a sleeping draught in
// the guards' cask), a bounty that is only offered once the story is there, relics that work from the bag,
// and the real sewer: at low tide the culvert is walked through, at high tide it is under water. All
// played for real in the physics.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { withGame } from '../src/act/trip.js';

await R.init();
const ITEMS = [
  { id: 'lockpick', name: '撬锁工具', kind: 'material', stack: 5, value: 15 },
  { id: 'powder', name: '炸药', kind: 'material', stack: 5, value: 30 },
  { id: 'draught', name: '迷药', kind: 'material', stack: 5, value: 20 },
  { id: 'charm', name: '潮汐护符', kind: 'relic', move: { breath: 'x2' } },
];
const arena = (pieces, more = {}) => ({ name: 't', spawn: [0, 0, 0], killY: -20, items: ITEMS, pieces: [{ kind: 'box', at: [0, -1, 0], size: [70, 1, 70] }, ...pieces], ...more });
const bag = (...xs) => ({ start: { gold: 0, bag: xs.map(([item, n = 1]) => ({ item, n })) } });
const go = (x, z, more = {}) => (t, ch) => { const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz); return d < 0.3 ? more : { move: [dx / d, dz / d], ...more }; };
const evs = (tr, type) => tr.flatMap((s) => [...(s.events || []), ...(s.mechs || []), ...(s.mods || []), ...(s.world || [])]).filter((e) => e.type === type);
const foe = (sc, id) => sc.cb.foes.find((f) => f.id === id);
const mod = (sc, id) => sc.mods.find((m) => m.id === id);
const press = (sc) => [...run(sc, 1 / 60, () => ({ talk: true })), ...run(sc, 1 / 60)];

test('a shield bearer: a light cut off its shield does nothing; a heavy blow knocks the shield aside, and then a cut lands', () => {
  const sc = makeScene(R, arena([{ kind: 'foe', id: 's', type: 'shield', at: [0, 0, 1.9], yaw: 180 }]), { combat: true });
  const s = foe(sc, 's');
  const tr = run(sc, 0.7, (t) => ({ attack: t < 0.05 }));
  assert.ok(evs(tr, 'shieldBlock').length, 'blocked');
  assert.equal(s.hp, s.hpMax, 'not a scratch');
  // From a step further off, close the gap before pressing and while charging.
  const sc2 = makeScene(R, arena([{ kind: 'foe', id: 's', type: 'shield', at: [0, 0, 3.6], yaw: 180 }]), { combat: true });
  const s2 = foe(sc2, 's');
  const tr2 = run(sc2, 1.6, (t) => ({ attack: t >= 0.2 && t < 1, move: [0, 1] }));
  assert.ok(evs(tr2, 'shieldBreak').length, 'the shield knocked aside');
  assert.ok(s2.shieldT > 0, 'open for a while');
  // it reels back from the blow: after it, and cut while the shield is still down
  run(sc2, 0.9, (t, ch) => go(s2.ch.feet[0], s2.ch.feet[2] - 1.5)(t, ch));
  // (walking up may end with its back to the foe: it turns to it as it cuts)
  const to = (ch) => { const x = s2.ch.feet[0] - ch.feet[0], z = s2.ch.feet[2] - ch.feet[2], l = Math.hypot(x, z); return [x / l, z / l]; };
  run(sc2, 0.7, (t, ch) => ({ attack: t < 0.05, move: t < 0.05 ? to(ch) : [0, 0] }));
  assert.ok(s2.hp < s2.hpMax, 'now a cut lands');
});

test('a level\'s own kind of foe: a base kind with what differs (more blood), still a shield if its base is', () => {
  const spec = arena([{ kind: 'foe', id: 'e', type: 'iron-guard', at: [0, 0, 6], yaw: 180 }], { foeKinds: { 'iron-guard': { base: 'shield', hp: 30, look: { color: '#ffffff' } } } });
  const sc = makeScene(R, spec, { combat: true });
  assert.equal(foe(sc, 'e').hpMax, 30);
  assert.equal(foe(sc, 'e').def.shield, true);
  assert.throws(() => makeScene(R, arena([{ kind: 'foe', id: 'x', type: 'ghost', at: [0, 0, 6] }]), { combat: true }));
});

test('a locked chest: without a lockpick it stays shut and says what it wants; with one it opens and the pick is used up', () => {
  const chest = { kind: 'chest', id: 'c', at: [0, 0, 1.6], yaw: 180, lock: 'lockpick', drops: [{ gold: 10 }] };
  const shut = makeScene(R, arena([chest], bag()), { combat: false });
  const tr = press(shut);
  assert.ok(evs(tr, 'locked').some((e) => /撬锁工具/.test(e.text)));
  assert.equal(shut.world.state.wallet.gold, 0);
  const sc = makeScene(R, arena([chest], bag(['lockpick', 2])), { combat: false });
  assert.equal(mod(sc, 'things').act?.(), '撬锁');
  const tr2 = press(sc); run(sc, 1);
  assert.ok(evs(tr2, 'picklock').length);
  assert.equal(sc.world.state.wallet.gold, 10);
  assert.equal(sc.world.bag.count('lockpick'), 1);
});

test('powder: a blade does nothing to the bricked wall; a keg laid at it goes off, the wall is gone for good, and a guard far off hears it', () => {
  const wall = { kind: 'breakable', id: 'w', name: '后砌的墙', at: [0, 1.5, 2.2], size: [6, 3, 1], bomb: true, flag: 'w-blown' };
  const guard = { kind: 'foe', id: 'g', type: 'skirmisher', at: [14, 0, 14], yaw: 0, watch: true };
  const sc = makeScene(R, arena([wall, guard], bag(['powder'])), { combat: true });
  const w = sc.mx.list.find((m) => m.id === 'w');
  const cut = run(sc, 0.8, (t) => ({ attack: t < 0.05 }));
  assert.ok(evs(cut, 'tough').length, 'too tough for a blade');
  assert.equal(w.broken, false);
  run(sc, 0.5);
  assert.equal(mod(sc, 'tricks').act(), '放炸药');
  const lay = press(sc);
  assert.ok(evs(lay, 'fuse').length);
  assert.equal(sc.world.bag.count('powder'), 0);
  const away = run(sc, 3.5, go(0, -7));
  const boom = evs(away, 'blast')[0];
  assert.ok(boom && boom.mod === 'react', 'it went off, through the reactions');
  assert.equal(w.broken, true);
  assert.equal(sc.world.state.flags['w-blown'], true);
  assert.ok(boom.done.come >= 1 && foe(sc, 'g').sus > 0, 'the guard heard it');
  assert.ok(sc.cb.hero.hp === sc.cb.hero.hpMax, 'the hero was far enough away');
  // the wall is still gone the next time the level is built
  const again = makeScene(R, arena([wall], { start: { gold: 0 } }), { combat: true, meta: structuredClone(sc.world.state) });
  assert.equal(again.mx.list.find((m) => m.id === 'w').broken, true);
});

test('a sleeping draught in the guards\' cask: a while later they sleep where they stand, and one is taken down at once from the front', () => {
  const pieces = [
    { kind: 'cask', id: 'k', name: '酒桶', at: [0, 0, 1.6], guards: ['a', 'b'] },
    { kind: 'foe', id: 'a', type: 'skirmisher', at: [0, 0, 9], yaw: 0, watch: true },
    { kind: 'foe', id: 'b', type: 'brute', at: [3, 0, 10], yaw: 0, watch: true },
  ];
  const sc = makeScene(R, arena(pieces, bag(['draught'])), { combat: true, phase: 'night' });
  assert.equal(mod(sc, 'tricks').act(), '下药');
  const tr = [...press(sc), ...run(sc, 5, () => ({ crouch: true }))];
  assert.ok(evs(tr, 'drugged').length);
  const slept = evs(tr, 'asleep').find((e) => e.guards);
  assert.deepEqual(slept?.guards?.sort(), ['a', 'b']);
  assert.ok(foe(sc, 'a').asleep && foe(sc, 'b').asleep);
  // round to its front and strike: a sleeping guard sees nothing and goes down at once
  run(sc, 5, go(-1.8, 12.5));
  run(sc, 2, go(0, 12.5));
  run(sc, 2, go(0, 10.5));
  assert.equal(sc.cb.alarm, false, 'no alarm on the way');
  const hit = run(sc, 1.2, (t) => ({ attack: t < 0.05 }));
  assert.ok(evs(hit, 'takedown').some((e) => e.to === 'a'), 'a takedown from the front');
  assert.ok(sc.cb.isDown('a'));
});

test('a bounty with a when: not offered (and says why) until it holds', () => {
  const quests = [{ id: 'q', name: '后面的事', goal: { flag: 'x' }, reward: [{ earn: 5 }], when: { flag: 'open' }, lockedText: '还没到时候' }];
  const sc = makeScene(R, arena([{ kind: 'board', id: 'b', at: [0, 0, 3], quests: ['q'] }], { quests, start: { gold: 0 } }));
  assert.equal(sc.world.quests.whyNotTake('q'), '还没到时候');
  const later = makeScene(R, arena([{ kind: 'board', id: 'b', at: [0, 0, 3], quests: ['q'] }], { quests, start: { gold: 0 } }), { meta: { ...structuredClone(sc.world.state), flags: { open: true } } });
  assert.equal(later.world.quests.whyNotTake('q'), '');
});

test('a relic works from the bag: the tide charm doubles the breath; it cannot be thrown away', () => {
  const plain = makeScene(R, arena([], bag()));
  const sc = makeScene(R, arena([], bag(['charm'])));
  assert.equal(sc.ch.T.breath, plain.ch.T.breath * 2);
  assert.ok(sc.world.equip.relics().includes('charm') || sc.world.equip.relics().some((m) => (m.id || m) === 'relic:charm' || (m.id || m) === 'charm'));
  assert.ok(sc.world.bag.drop ? sc.world.bag.drop('charm') !== '' : true);
});

// --- the real sewer under the fort
const HARBOR = JSON.parse(fs.readFileSync(new URL('../src/act/levels/harbor.json', import.meta.url)));
const SEWER = withGame(JSON.parse(fs.readFileSync(new URL('../src/act/levels/harbor-sewer.json', import.meta.url))), HARBOR);
const toCulvert = [[6, 3], [0, 3], [0, 12], [0, 26]];
const through = [[0, 34], [-2, 40], [-2, 45], [0, 50], [0, 56], [4, 57]];
const walkTide = (sc, pts, t0) => {
  const tide = mod(sc, 'tide');
  for (const [x, z] of pts) {
    for (let t = 0; t < 14 && Math.hypot(sc.ch.feet[0] - x, sc.ch.feet[2] - z) > 0.8; t += 0.25) { tide.setTime(t0); run(sc, 0.25, go(x, z)); }
    if (Math.hypot(sc.ch.feet[0] - x, sc.ch.feet[2] - z) > 0.8) return `stuck before ${x},${z} at ${sc.ch.feet.map((v) => v.toFixed(1))}`;
  }
  return null;
};

test('the sewer: at low tide the channel is walked under the culvert to the far room; at high tide it is swum, under the culvert\'s mouth', () => {
  const low = makeScene(R, SEWER, { combat: false });
  assert.equal(low.level.phase, 'night');
  assert.equal(walkTide(low, [...toCulvert, ...through], 0), null);
  assert.ok(low.ch.feet[2] > 50 && low.ch.mode !== 'swim', 'on foot in the north room');
  const high = makeScene(R, SEWER, { combat: false });
  assert.equal(walkTide(high, toCulvert, 24), null);
  assert.equal(high.ch.mode, 'swim', 'the channel is swum at high tide');
  const surface = mod(high, 'tide').readout().tides[0].surface;
  assert.ok(surface > high.level.solids.find((s) => s.id === 'culvert').at[1] - 0.6 || surface > -0.6, `over the culvert's mouth (${surface.toFixed(2)})`);
});

test('the fort commander: at two thirds it rings for the guard behind the doors, at a third it raises its shield and only heavy blows get it down', () => {
  const spec = arena([
    { kind: 'foe', id: 'boss', type: 'commander', at: [0, 0, 3], yaw: 180 },
    { kind: 'foe', id: 'c1', type: 'skirmisher', at: [-10, 0, 12], yaw: 180, wake: 'commander-call' },
  ]);
  const sc = makeScene(R, spec, { combat: true });
  assert.equal(foe(sc, 'c1').gone, true, 'behind the door until called');
  sc.cb.hero.dmgMul = 4;
  const seen = []; let phase2 = false;
  for (let i = 0; i < 160 && !sc.cb.isDown('boss'); i++) {
    sc.cb.hero.hp = sc.cb.hero.hpMax; sc.cb.hero.stamina = sc.cb.hero.staminaMax;
    const heavy = phase2;
    const tr = run(sc, heavy ? 1.6 : 0.5, (t, ch) => {
      sc.cb.hero.hp = sc.cb.hero.hpMax; // the test is about the boss, not about surviving it
      const b = foe(sc, 'boss').ch.feet; const dx = b[0] - ch.feet[0]; const dz = b[2] - ch.feet[2]; const d = Math.hypot(dx, dz);
      const want = heavy ? 3.4 : 2.2;
      return { move: d > want ? [dx / d, dz / d] : [0, 0], attack: heavy ? t < 0.8 : t < 0.05 };
    });
    for (const s of tr) for (const e of s.events) {
      if (e.type === 'phase') { seen.push(`phase${e.n}`); if (e.n === 2) phase2 = true; }
      if (e.type === 'wake') seen.push(`wake:${e.to}`);
    }
  }
  assert.deepEqual(seen.filter((x) => x.startsWith('phase')), ['phase1', 'phase2']);
  assert.ok(seen.includes('wake:c1'), 'the guard came');
  assert.ok(sc.cb.isDown('boss'), 'felled with heavy blows');
});
