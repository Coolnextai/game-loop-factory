// Evidence for different intentions. Times and distances describe these maps,
// never thresholds imposed on unrelated games.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildLevel } from '../src/act/level.js';
import { createFollowCamera } from '../src/act/camera.js';
import { addModMeshes } from '../src/act/modview.js';
import R from '@dimforge/rapier3d-compat';
import { FIRST_LEVEL, FIRST_EXAMPLE, FIRST_STARTERS } from '../src/act/first-example.js';
import { firstMap, switchFirstAxes, TRIAL_NIGHTS } from '../src/act/first-layout.js';
import { firstGeneration, firstInstructions, firstSummary, makeFirst } from '../src/act/first.js';
import { makeScene, run } from '../src/act/sim.js';
import { actorsForMap } from '../src/act/mapview.js';
import { dirWord } from '../src/act/spawns.js';
import { aiContext, configOf } from '../src/act/config.js';
import { apply, check, hintsOf } from '../src/act/remake.js';
import { checkPets, skillWords } from '../src/act/crew.js';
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
const generate = (data) => firstGeneration(R, '按给定创作意图试一局', { answer: async () => data, rounds: 0, diagnose: true });

test('a neutral field start near the north edge looks inland, without aiming at wild partners or changing the save', () => {
  const raw = sample(2);
  raw.spawn = [42, 38];
  raw.terrain.size = [96, 88];
  raw.terrain.hills = [];
  raw.partners.forEach((p, i) => { p.at = [i * 8, 0]; });
  const spec = firstMap(raw); const snapshot = structuredClone(spec);
  const level = buildLevel(spec);
  const yaw = Math.atan2(-42, -38);
  assert.equal(level.spawnYaw, yaw);
  assert.equal(level.views.start.yaw, yaw);
  assert.deepEqual(spec, snapshot);
  tryIt(spec, (sc) => {
    const cam = createFollowCamera(sc.phys, { exclude: sc.ch.collider });
    cam.reset({ target: sc.ch.feet, yaw: sc.ch.yaw });
    const [x, z] = cam.toWorld([0, 1]);
    assert.ok(x < 0 && z < 0, 'moving forward heads into the field');
    assert.equal(marks(sc), 0);
  });

  const start = spec.views.start;
  start.camYaw = 0;
  assert.equal(buildLevel(spec).spawnYaw, 0, 'an explicit north-facing camera stays north');
  delete start.camYaw;
  spec.spawnYaw = 90;
  assert.equal(buildLevel(spec).spawnYaw, Math.PI / 2);
  spec.spawnYaw = 0;
  spec.pieces.find((p) => p.pet).at = [42, 0, 39];
  assert.equal(buildLevel(spec).spawnYaw, 0, 'do not turn away from an immediate interaction');
  assert.equal(buildLevel(firstMap(sample(2))).spawnYaw, 0, 'the south entrance already faces in');
});

test('the chase camera sees the hero through visual buildings and restores them when clear or placing from above', () => {
  const raw = sample(3);
  raw.guard.at = [0, -2];
  const spec = firstMap(raw);
  tryIt(spec, (sc, pets, mod) => {
    const scene = new THREE.Scene();
    const line = mod('line');
    const hp = line.readout().guard.hp;
    const update = addModMeshes(scene, [line], () => new THREE.MeshBasicMaterial());
    const cam = createFollowCamera(sc.phys, { exclude: sc.ch.collider });
    const feet = sc.ch.feet;
    cam.reset({ target: feet, yaw: sc.ch.yaw });
    const eye = new THREE.Vector3(...cam.pos);
    update(feet, eye);
    const guard = scene.children.find((o) => o.userData.thing);
    const body = guard.userData.thing;
    assert.equal(body.root.visible, false, 'the eye is inside the guard');
    update(feet, new THREE.Vector3(0, 3, -7));
    assert.ok(body.root.visible && body.mats.every((m) => m.transparent && m.opacity < 0.25 && !m.depthWrite));
    update(feet, eye, 0, true);
    assert.ok(body.root.visible && body.mats.every((m) => !m.transparent && m.opacity === 1 && m.depthWrite));
    update(feet, eye);
    update(feet, new THREE.Vector3(5, 3, 2));
    assert.ok(body.root.visible && body.mats.every((m) => m.opacity === 1));
    assert.equal(line.readout().guard.hp, hp);
  });
});

test('the review shows the field, every wild reaction and the time to catch even when the reply reports no gaps', async () => {
  const raw = sample(2);
  raw.partners[2].dazed = 2;
  const r = await generate(raw);
  assert.ok(r.game, r.why);
  const lines = r.said;
  assert.match(lines.join(''), /东西宽 164 米，南北长 188 米/);
  const story = raw.partners.map((p) => lines.find((s) => s.includes(p.name + ' · ' + p.home)));
  assert.match(story[0], /随便走.*走近了就跑开.*3 秒内可捉/);
  assert.match(story[1], /追上去打/);
  assert.match(story[2], /站着.*走近了就跑.*2 秒内可捉/);
  assert.match(firstSummary(firstMap(sample(1))).join(''), /开场睡着，靠近可直接捉/);
  assert.match(firstSummary(firstMap(sample(3))).join(''), /场地东西宽/);
});

test('the compass draft changes every position exactly once and replays legacy games unchanged', () => {
  for (const { data } of FIRST_STARTERS) {
    const old = structuredClone(data);
    const fresh = switchFirstAxes(data);
    assert.equal(fresh.coordinates, 'east-north');
    assert.deepEqual(fresh.terrain.size, old.terrain.size);
    assert.deepEqual(firstMap(fresh), firstMap(old));
    assert.deepEqual(switchFirstAxes(fresh), old);
    assert.deepEqual(data, old);
  }
  const draft = switchFirstAxes(FIRST_EXAMPLE);
  draft.spawn = [0, 0];
  draft.partners[0].at = [-6, 9];
  draft.posts[0].at = [6, 9];
  const camp = firstMap(draft);
  assert.equal(dirWord(camp.spawn, camp.pieces.find((p) => p.pet).at), '西北');
  assert.equal(dirWord(camp.spawn, camp.pieces.find((p) => p.kind === 'post').at), '东北');
  assert.throws(() => firstMap({ ...draft, coordinates: 'other' }), /coordinates/);
});

test('row margins in a repair match the declared compass even for an asymmetric group', () => {
  const raw = structuredClone(FIRST_EXAMPLE);
  raw.waves = [{ budget: 4, from: [raw.roads[0].name], kinds: [raw.partners[0].name] }];
  raw.harder.more = 0;
  raw.roads[0].path[0][0] = 22;
  assert.throws(() => firstMap(raw), /x=22.*\[-21.2, 19.4\]/);
  const fresh = switchFirstAxes(raw);
  assert.throws(() => firstMap(fresh), /x=-22.*\[-19.4, 21.2\]/);
  for (const x of [-19.4, 21.2]) {
    fresh.roads[0].path[0][0] = x;
    assert.equal(firstMap(fresh).line.lanes[0].path[0][0], -x);
  }
});

test('the first-map instructions show actual JSON paths and the repair names missing siblings and misplaced fields together', async () => {
  const prompt = firstInstructions();
  assert.match(prompt, /pets\.sight=.*pets\.tracking=.*pets\.welcome=/);
  assert.match(prompt, /仅单玩捉宠，pets\.goal=/);
  assert.match(prompt, /partners\[\]\.resting=.*true=.*false=/);
  assert.match(prompt, /partners\[\]\.skills\[\]\.splash=/);
  assert.doesNotMatch(prompt, /\b(?:discovery|collection|effects|species)\b/);
  assert.deepEqual(firstMap(JSON.parse(prompt.split('\n').at(-1))).plays, ['td', 'pets']);
  const raw = sample(2);
  raw.pets.discovery = { tracking: 'habitat', sight: 12, welcome: 'choose' };
  raw.collection = { goal: 3 };
  for (const p of raw.partners) delete p.at;
  const r = await generate(raw);
  assert.equal(r.game, undefined);
  assert.equal(r.rejected.length, 1);
  assert.match(r.why, /map\.collection.*pets\.goal/);
  assert.match(r.why, /pets\.discovery.*pets\.tracking.*pets\.sight.*pets\.welcome/);
  for (const [i] of raw.partners.entries()) assert.ok(r.why.includes(`partners[${i}].at`));
  assert.match(r.why, /\[x,z\]/);
});

test('a disconnected spawn reports the common origin, guard, terrain and habitats without changing the layout', async () => {
  const raw = structuredClone(FIRST_EXAMPLE);
  raw.spawn = [-27.8, -22]; raw.terrain.size = [64, 56];
  raw.terrain.hills = [{ at: [-26, -18], size: [8, 8], h: 6 }, { at: [-28, -8], size: [6, 8], h: 5 }];
  const saved = structuredClone(raw);
  const r = await generate(raw);
  assert.deepEqual(raw, saved);
  assert.equal(r.issue.stage, '通路');
  assert.ok(r.game && !r.why);
  assert.match(r.issue.reason, /spawn \[-27\.8,-22\].*坡度.*guard\.at.*partners\[0\]\.at.*partners\[2\]\.at/);
  assert.ok(r.issue.reason.includes('[' + raw.guard.at + ']'));
  const compass = await generate(switchFirstAxes(raw));
  assert.match(compass.issue.reason, /spawn \[27\.8,-22\].*guard\.at \[-10,-9\].*partners\[0\]\.at 电栗 \[-6,-3\]/);
});

test('a blocked wave reports distinct unfinished road segments in the coordinates used by its author', async () => {
  const raw = switchFirstAxes(sample(3));
  raw.terrain.size = [72, 64];
  raw.terrain.hills = [{ at: [-26, 4], size: [10, 14], h: 7 }];
  raw.guard.at = [2, -8];
  raw.roads[0].path = [[-27, 2], [-18, 2], [-8, 4]];
  raw.harder.more = 0;
  raw.posts = [{ name: '左路', at: [-10, 2] }, { name: '灯口', at: [2, 2] },
    { name: '右路', at: [12, 2] }, { name: '南坡', at: [2, -16] }];
  const r = await generate(raw);
  assert.equal(r.issue.stage, '守夜');
  assert.ok(r.game && !r.why);
  assert.match(r.issue.reason, /第 1 夜第 1 波没走完.*燕尾弯 第 2 个路点.*高 7 米.*要去 \[-18,2\].*高 0 米/);
  assert.match(r.issue.reason, /燕尾弯 第 1 个路点.*要去 \[-27,2\].*高 7 米/);
});

test('the first report flags a hill completely off the map but keeps a partial ridge and the real travel facts', async () => {
  const data = sample(1);
  data.terrain.hills = [{ at: [-15, 15], size: [6, 6], h: 3 }, { at: [0, -23], size: [8, 4], h: 4 }];
  const r = await generate(data);
  assert.ok(!r.why, r.why);
  assert.equal(r.game.camp.pieces[0].features.length, 2);
  assert.match(r.partial.join(''), /第 2 处高地完全在地图外/);
  assert.match(r.said.join(''), /按 F 或点「捉住」/);
  const game = { camp: firstMap(sample(2)), dungeons: {} };
  const who = game.camp.pieces.find((p) => p.pet);
  const from = game.camp.spawn;
  const metres = Math.round(Math.hypot(from[0] - who.at[0], from[2] - who.at[2]));
  assert.ok(aiContext(FIRST_LEVEL, game).includes(`出发点的${dirWord(from, who.at)}，直线约 ${metres} 米`));
  const skill = { dmg: 6, r: 11, every: 1, splash: 4, slow: { by: 0.45, secs: 3 } };
  assert.match(skillWords(skill), /波及 4 米.*减速 55%，持续 3 秒/);
});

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
  const r = await makeFirst(R, { sample: sample(n).title, diagnose: true, fetchImpl: () => assert.fail('a local example made a network call') });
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
    assert.equal(r.report.experience, r.experience);
    assert.equal(r.experience.items.some((e) => e.id === 'explore'), r === slow);
    assert.ok(r.experience.items.some((e) => e.id === 'profile' && e.basis === '试跑'));
    assert.ok(!r.experience.items.some((e) => e.id === 'together'));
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
