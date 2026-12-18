// Evidence for different intentions. Times and distances describe these maps,
// never thresholds imposed on unrelated games.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { FIRST_LEVEL, FIRST_EXAMPLE, FIRST_STARTERS } from '../src/act/first-example.js';
import { firstMap, TRIAL_NIGHTS } from '../src/act/first-layout.js';
import { firstGeneration, makeFirst } from '../src/act/first.js';
import { makeScene, run } from '../src/act/sim.js';
import { actorsForMap } from '../src/act/mapview.js';
import { dirWord } from '../src/act/spawns.js';
import { configOf } from '../src/act/config.js';
import { apply, check, hintsOf } from '../src/act/remake.js';
import { checkPets } from '../src/act/crew.js';
import { stageOf } from '../src/act/stage.js';
import { withParts } from '../src/act/parts.js';

await R.init();
const sample = (n) => structuredClone(FIRST_STARTERS[n].data);
const set = (of, k, v, part = '') => ({ op: 'set', of, id: FIRST_LEVEL + part, k, v });
const wild = (k, v) => set('wild', k, v, '|wild-kind2');
const events = (trace) => trace.flatMap((frame) => frame.mods || []);
const interact = (sc) => events(run(sc, 0.15, (t) => ({ talk: t < 0.06 })));
const marks = (sc) => actorsForMap(sc.cb, sc.ch.feet).filter((m) => m.wild).length;
function tryIt(camp, fn, meta) {
  const sc = makeScene(R, camp, { combat: true, meta });
  const mod = (id) => sc.mods.find((m) => m.id === id);
  try { return fn(sc, mod('pets'), mod); }
  finally { sc.cb.nav.dispose(); sc.phys.world.free(); }
}
const generate = (data) => firstGeneration(R, '按给定创作意图试一局', { answer: async () => data, rounds: 0 });
test('a live bearing stays readable across sector boundaries, including north, and changes on a real turn', () => {
  const at = (degrees) => [-30 * Math.sin(degrees * Math.PI / 180), 0, 30 * Math.cos(degrees * Math.PI / 180)];
  const read = (angle, previous) => dirWord([0, 0, 0], at(angle), previous);
  assert.deepEqual([read(67), read(68)], ['东北', '东边']);
  let word = read(90);
  for (const angle of [67, 68, 67.2, 67.8, 69, 64]) {
    word = read(angle, word); assert.equal(word, '东边');
  }
  assert.equal(read(55, word), '东北');
  assert.equal(read(-23, '北边'), '北边');
  assert.equal(read(-32, '北边'), '西北');
  assert.equal(read(0, '近处'), '北边');
});
const preset = async (n) => {
  const r = await makeFirst(R, { sample: sample(n).title, fetchImpl: () => assert.fail('a local example made a network call') });
  assert.equal(r.why, undefined, r.why);
  assert.ok(r.solved.done);
  assert.equal(r.calls, 0);
  return r;
};

test('the same creation path allows an immediate companion and an extended search. Both finish by recruiting and developing a partner', async () => {
  const quick = await preset(1);
  const slow = await preset(2);
  for (const r of [quick, slow]) {
    const { camp } = r.game;
    assert.deepEqual(camp.plays, ['pets']);
    assert.ok(!camp.line && !camp.waves && !camp.grow);
    assert.deepEqual(r.nights, []);
    assert.equal(r.journey.complete, true);
    assert.equal(r.journey.goal, r.journey.caught);
    assert.equal(r.journey.roster[0].skill, 'move2');
    assert.equal(r.report.journey, r.journey);
    assert.ok(r.journey.timeline.every((s) => /入队.*系.*级/.test(s.feedback) && s.choices.some((n) => n.includes('学会'))));
  }
  assert.ok(quick.journey.timeline[0].asleep && quick.journey.timeline[0].joinedAt < 1);
  assert.equal(quick.journey.markers, 3);
  const { timeline, seen, markers } = slow.journey;
  assert.equal(seen + markers, 0);
  assert.ok(timeline[0].walked > 50 && timeline[0].seenAt > 1);
  assert.ok(timeline.every((s) => !s.asleep && s.movement > 0 && s.hits && s.dazedAt <= s.joinedAt));
  assert.ok(timeline.at(-1).joinedAt > quick.journey.timeline.at(-1).joinedAt);
  const s = slow.game.camp;
  const stage = stageOf('pets', [s]).spec;
  assert.deepEqual(stage.pieces.find((p) => p.kind === 'terrain'), s.pieces[0]);
  assert.deepEqual(stage.spawn, s.spawn);
  assert.deepEqual(stage.pieces.filter((p) => p.pet), s.pieces.filter((p) => p.pet));
  tryIt(stage, (sc, pets) => {
    run(sc, 0.1);
    assert.equal(marks(sc), 0);
    assert.ok(!pets.guide().at && pets.chips().some((c) => c.text.includes('栖息地')));
  });
});

test('standalone defence has no fictitious companion. A combined map with a free starter also checks the next encounter and keeps the first across nights', async () => {
  const td = await preset(3);
  assert.deepEqual(td.game.camp.plays, ['td']);
  assert.ok(!td.game.camp.pets && !td.game.camp.pieces.some((p) => p.pet));
  assert.equal(td.journey, null);
  assert.ok(td.nights.every((n) => !n.pet && n.gold.spent.build));
  const both = sample(0);
  both.plays = ['td', 'pets']; both.pets.sight = 8;
  both.partners[1].behave = 'wanderer';
  const combined = await generate(both);
  assert.equal(combined.why, undefined, combined.why);
  assert.equal(combined.journey.markers, 1);
  assert.equal(combined.journey.timeline.length, 2);
  assert.ok(combined.journey.timeline[1].walked > 0);
  assert.ok(combined.nights[0].hits > 0 && combined.nights.at(-1).pet > 1);
  assert.equal(combined.nights.at(-1).skill, 'move2');
  for (const r of [td, combined]) {
    assert.equal(r.nights.length, TRIAL_NIGHTS);
    assert.ok(r.nights.every((n) => n.held && n.guard > 0 && n.gold.start + n.gold.in === n.gold.out + n.gold.left));
    for (const k of ['enemy', 'ours', 'hero']) assert.ok(r.nights.at(-1)[k] > r.nights[0][k]);
  }
  const off = withParts(combined.game.camp, { pets: false });
  assert.ok(!off.pets && !off.pieces.some((p) => p.pet));
  assert.deepEqual(off.waves, combined.game.camp.waves);
});

test('a missed pursuit is described without rewriting the wish or passing off reachability as a completed run', async () => {
  const data = sample(1);
  data.spawn = [0, -8]; data.pets.goal = 1;
  Object.assign(data.partners[0], { resting: false, foeHp: 9999, behave: 'fighter', notice: 8 });
  const r = await generate(data);
  assert.equal(r.why, undefined, r.why);
  assert.ok(r.solved.done && !r.journey.complete);
  assert.ok(r.journey.timeline[0].stop && r.partial.some((s) => s.includes('没验证到完成收集')));
  assert.equal(r.game.camp.foeKinds.kind1.hp, 9999);
  assert.deepEqual(r.rejected, []);
});

test('current visibility gates the map, guide, book and orders even after a saved discovery. A hill also hides a nearby wild animal', () => {
  const data = sample(1); data.pets.tracking = 'habitat'; data.pets.sight = 6;
  data.partners[2].foeHp = 30; // survive the first double-damage cast, so we can still order an attack
  const s = firstMap(data);
  const meta = tryIt(s, (sc, p) => {
    run(sc, 0.2);
    assert.equal(marks(sc), 1);
    assert.match(interact(sc).find((e) => e.type === 'caught').text, /电栗.*雷系.*1 级.*小电弧/);
    const c = p.choice();
    assert.match(c.title, /新伙伴.*雷系.*1 级/);
    assert.match(c.about, /小电弧.*伤害.*米.*秒/);
    assert.ok(!c.options.some((o) => /攻击/.test(o.name)));
    assert.ok(p.targets().length === 0 && !p.focus('wild-kind1', 'wild-kind3'));
    p.choose(c.options.findIndex((o) => o.name.includes('学会跳电')));
    assert.equal(p.readout().roster[0].skill, 'move2');
    assert.equal(sc.world.state.wallet.gold, data.startGold + data.pets.gift - 30);
    assert.equal(marks(sc), 0);
    const f = sc.cb.foes.find((f) => f.id === 'wild-kind3');
    sc.ch.teleport([-8, 0, -3]); run(sc, 0.1);
    assert.ok(p.readout().seen.includes(f.type) && marks(sc) === 1);
    assert.ok(p.focus('wild-kind1', f.id));
    sc.ch.teleport(s.spawn); run(sc, 0.1);
    assert.equal(p.readout().roster[0].target, null);
    return sc.world.meta();
  });
  tryIt(s, (sc, p) => {
    run(sc, 0.1);
    assert.ok(p.readout().seen.includes('kind3'));
    assert.equal(p.readout().roster[0].skill, 'move2');
    assert.equal(marks(sc), 0);
    assert.ok(!p.guide().at && !p.targets().length);
    p.open();
    const o = p.choice().options.find((o) => o.name.includes('矿甲虫'));
    assert.match(o.text, /附近观察/); assert.doesNotMatch(o.text, /米/);
  }, meta);
  data.spawn = [0, -9]; data.pets.sight = 22;
  data.partners[0].at = [0, 9];
  data.terrain.hills = [{ at: [0, 0], size: [9, 9], h: 6 }];
  const blocked = firstMap(data);
  tryIt(blocked, (sc, p) => {
    run(sc, 0.2);
    assert.ok(!p.readout().seen.includes('kind1'));
    assert.ok(sc.cb.foes.find((f) => f.id === 'wild-kind1').obscured);
  });
});

test('early capture, expiry, a second chance, training and brief feedback are distinct outcomes', () => {
  const data = sample(1); data.partners[0].resting = false; data.partners[0].dazed = 1;
  tryIt(firstMap(data), (sc, p) => {
    run(sc, 0.1);
    assert.ok(interact(sc).some((e) => e.type === 'loose'));
    const f = sc.cb.foes.find((f) => f.id === 'wild-kind1');
    const stun = () => sc.cb.strike(f.id, { dmg: 100 }, sc.ch.feet);
    stun(); run(sc, 0.1);
    assert.ok(p.chips().some((c) => c.text.includes('快捉')));
    assert.ok(events(run(sc, 1.3)).some((e) => e.type === 'escaped' && e.text.includes('醒了')));
    assert.ok(!p.readout().roster.length && !p.choice());
    stun();
    assert.ok(!interact(sc).some((e) => e.type === 'caught'), 'it moved beyond reach');
    run(sc, 0.35, () => {
      const dx = f.ch.feet[0] - sc.ch.feet[0]; const dz = f.ch.feet[2] - sc.ch.feet[2];
      const dist = Math.hypot(dx, dz);
      return { move: dist > 1.3 ? [dx / dist, dz / dist] : [0, 0] };
    });
    assert.ok(interact(sc).some((e) => e.type === 'caught'));
    const c = p.choice();
    p.choose(c.options.findIndex((o) => o.name.startsWith('培养一级')));
    assert.equal(p.readout().roster[0].lv, 2);
    assert.equal(sc.world.state.wallet.gold, data.startGold + data.pets.gift - data.pets.cost);
  });
  const s = firstMap(FIRST_EXAMPLE);
  tryIt(s, (sc, p) => {
    const e = interact(sc).find((e) => e.type === 'caught');
    assert.ok(e.text.includes('小电弧') && !p.choice(), 'legacy works continue immediately');
  });
});

test('two edits move a habitat, change local flight and resize in either order. Neither attack waves nor allied stats inherit those edits', () => {
  const src = { camp: firstMap(FIRST_EXAMPLE), dungeons: {} };
  assert.ok(hintsOf(src.camp).some((s) => s.includes('电栗') && s.includes('游走')));
  assert.match(configOf(FIRST_LEVEL, src).find((c) => c.id === 'field').entries[0].note, /高地中心.*燕尾弯/);
  assert.ok(!configOf(FIRST_LEVEL, src).some((c) => c.id === 'place'), 'no ordinary enemy to use as a reference');
  const a = apply(FIRST_LEVEL, src, [wild('x', 43), set('field', 'width', 108), set('field', 'startX', 34),
    set('field', 'startZ', 16), set('pets', 'tracking', 'habitat'), set('pets', 'welcome', 'choose')]);
  assert.equal(a.why, undefined, a.why);
  assert.equal(a.added.critters.length, 3);
  assert.deepEqual(a.added.waves, [FIRST_LEVEL]);
  assert.deepEqual(check(R, FIRST_LEVEL, a.game, a.added), []);
  const b = apply(FIRST_LEVEL, a.game, [wild('behave', 'wanderer'), wild('resting', false), wild('notice', 11),
    wild('wildSpeed', 2.5), wild('dazed', 1.5), set('species', 'home', '西北边', '|kind2')]);
  assert.equal(b.why, undefined, b.why);
  const s = b.game.camp;
  assert.deepEqual(check(R, FIRST_LEVEL, b.game, b.added), []);
  assert.deepEqual(s.spawn, [34, 0, 16]); assert.deepEqual(s.views.start.at, s.spawn);
  assert.deepEqual(src.camp.waves, s.waves); assert.deepEqual(src.camp.foeKinds, s.foeKinds);
  assert.equal(s.pets.kinds.kind2.speed, src.camp.pets.kinds.kind2.speed);
  assert.equal(src.camp.pieces[0].size[0], 48);
  tryIt(s, (sc) => {
    const wild = sc.cb.foes.find((f) => f.pet && f.type === 'kind2');
    const foe = sc.cb.foes.find((f) => f.wake && f.type === 'kind2');
    const ally = sc.cb.allies.find((f) => f.type === 'kind2');
    assert.deepEqual([wild.def.notice, wild.def.speed, wild.def.dazed], [11, 2.5, 1.5]);
    assert.deepEqual([foe.def.notice, foe.def.speed, foe.def.dazed], [3, 4, 9]);
    assert.equal(ally.def.speed, 7);
    run(sc, 0.2);
    assert.equal(wild.bstate, 'flee', 'at 9m it would ordinarily be wandering');
    run(sc, 0.9);
    assert.ok(wild.ch.feet[0] > 44 && wild.bstate === 'flee', 'does not reset to the start state after crossing 11m');
  });
  const small = apply(FIRST_LEVEL, b.game, [set('field', 'width', 30)]);
  assert.ok(check(R, FIRST_LEVEL, small.game, small.added).some((s) => s.includes('超出地形')));
  const off = apply(FIRST_LEVEL, src, [set('field', 'width', 100), { op: 'part', id: 'pets', v: false }]);
  assert.deepEqual(off.added.critters, []);
  assert.deepEqual(check(R, FIRST_LEVEL, off.game, off.added), []);
  assert.ok(apply(FIRST_LEVEL, b.game, [set('pets', 'goal', 2)]).why);
});

test('invalid encounter values are rejected before play, including values in imported saves', () => {
  const data = sample(2);
  for (const [key, v] of [['tracking', 'all'], ['welcome', false], ['goal', 8]]) {
    const d = structuredClone(data); d.pets[key] = v;
    assert.throws(() => firstMap(d), new RegExp(key));
  }
  for (const [key, v] of [['dazed', 0], ['wildSpeed', -2], ['resting', 'false'], ['notice', 900], ['behave', 'unknown']]) {
    const d = structuredClone(data); d.partners[0][key] = v;
    assert.throws(() => firstMap(d), new RegExp(key));
  }
  const s = firstMap(data);
  s.pets.tracking = 'wrong'; s.pets.welcome = true;
  Object.assign(s.pieces.find((p) => p.pet), { resting: 'no', wildSpeed: '4', notice: -1, dazed: 999 });
  assert.equal(checkPets(s).length, 6);
  assert.throws(() => firstMap({ ...data, plays: ['pets', 'pets'] }), /重复/);
  assert.throws(() => firstMap({ ...data, tower: FIRST_EXAMPLE.tower }), /tower/);
});
