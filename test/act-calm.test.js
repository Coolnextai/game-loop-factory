// Letting the hours go by, sleeping it off, and mending what the night broke (SU.61): mods/calm.js, the bed and the
// hands in mods/line.js, the companions on their rounds in mods/pets.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { workshop } from '../scripts/daybreak.mjs';
import { twilight } from '../scripts/twilight.mjs';
import { makeScene, run } from '../src/act/sim.js';
import { startMeta } from '../src/act/world.js';
import { fAction } from '../src/act/mods/index.js';

await R.init();
const spec = twilight(workshop());
const DT = 1 / 60;
function start(fn, crew) {
  const meta = startMeta(spec);
  if (crew) meta.crew = { seen: [], roster: crew };
  const s = makeScene(R, spec, { combat: true, meta });
  const mod = (id) => s.mods.find((m) => m.id === id);
  s.world.state.wallet.gold = 200;
  try { run(s, 0.1); return fn(s, { calm: mod('calm'), w: mod('waves'), l: mod('line'), p: mod('pets') }); }
  finally { s.cb.nav.dispose(); s.phys.world.free(); }
}
const at = (s, x, z) => [x, s.level.groundAt(x, z) + 0.05, z];
const f = (s, more = {}) => run(s, 0.05, (t) => ({ talk: t < 0.02, ...more }));
const sit = (s) => { run(s, 0.3, () => ({ crouch: true })); f(s, { crouch: true }); };
const text = (tr) => tr.flatMap((q) => q.mods).map((e) => e.text).filter(Boolean).join('|');

test('蹲下按互动就坐下，一秒过一分钟；动一下、再按一次都会起身', () => start((s, { calm, w }) => {
  s.ch.teleport(at(s, 3, 9)); run(s, 0.2);
  assert.notEqual(fAction(s.mods), '冥想', '站着不提示');
  run(s, 0.3, () => ({ crouch: true })); assert.equal(fAction(s.mods), '冥想');
  f(s, { crouch: true }); assert.ok(calm.active);
  const t0 = w.clock.elapsed; run(s, 1);
  assert.ok(Math.abs(w.clock.elapsed - t0 - 60) < 1.5, `${w.clock.elapsed - t0}`);
  assert.equal(s.ch.anim.pose, 'calm'); assert.equal(fAction(s.mods), '起身');
  run(s, 0.2, () => ({ move: [0, 1] })); assert.ok(!calm.active, '走一步就起身');
  const t1 = w.clock.elapsed; run(s, 1); assert.ok(w.clock.elapsed - t1 < 1.1, '起身后时间照常');
  // one thumb: crouch, let go, then use; a step in between and it is not offered
  s.ch.teleport(at(s, 3, 9)); run(s, 0.3); run(s, 0.2, () => ({ crouch: true })); run(s, 1); assert.equal(fAction(s.mods), '冥想');
  run(s, 0.2, () => ({ move: [0, 1] })); run(s, 0.5); assert.notEqual(fAction(s.mods), '冥想');
  run(s, 0.2, () => ({ crouch: true })); run(s, 3.5); assert.notEqual(fAction(s.mods), '冥想');
  sit(s); assert.ok(calm.active);
  f(s); assert.ok(!calm.active, '再按一次');
}));

test('打斗和身体不多算：冥想一秒还是六十步，野外的怪走得不比平时快', () => start((s, { calm }) => {
  s.ch.teleport(at(s, 3, 9)); run(s, 0.2);
  const t0 = s.cb.time; sit(s); const n = run(s, 1).length;
  assert.ok(calm.active); assert.equal(n, 60); assert.ok(s.cb.time - t0 < 1.5);
}));

test('伤、出产都跟着这份时间走', () => start((s, { calm, l }) => {
  const g = l.buildAt(at(s, 6.6, -4), 'garden'); assert.ok(g, '星莓圃');
  s.ch.teleport(at(s, 3, 9)); run(s, 0.2);
  const H = s.cb.hero; H.hp = 3; const had = l.industry.held('garden').n;
  sit(s); run(s, 4); assert.ok(calm.active);
  assert.ok(H.hp > 6.5 && H.hp < 8, `四分钟养四点：${H.hp}`);
  assert.ok(l.industry.held('garden').n >= had + 2, '四分钟结两颗');
}));

test('有敌人不能坐，坐着敌人来了、挨了打就起身', () => start((s, { calm }) => {
  const foe = s.cb.foes.find((o) => o.id === 'orchard-kind5-0');
  Object.assign(foe, { dormant: false, obscured: false }); foe.def = { ...foe.def, speed: 0, attacks: [], shot: null, pounce: null };
  s.ch.teleport(at(s, 3, 9)); foe.ch.teleport(at(s, 3, 14)); run(s, 0.2);
  run(s, 0.3, () => ({ crouch: true })); assert.notEqual(fAction(s.mods), '冥想');
  foe.ch.teleport(at(s, 3, 40)); foe.aware = false; run(s, 0.1); sit(s); assert.ok(calm.active);
  foe.ch.teleport(at(s, 3, 14)); assert.match(text(run(s, 0.1)), /附近有动静/); assert.ok(!calm.active);
  foe.ch.teleport(at(s, 3, 60)); foe.aware = false; s.cb.alarm = false; run(s, 0.4); sit(s); assert.ok(calm.active);
  s.cb.strike('hero', { dmg: 1, poise: 1, knock: 0 }, [0, 1, 0], 'test'); run(s, 0.05); assert.ok(!calm.active);
}));

test('日落先停一次提醒回营，再坐到入夜，敌人照常来，夜里打着不能坐', () => start((s, { calm, w }) => {
  s.ch.teleport(at(s, 3, 9)); run(s, 0.2); sit(s);
  const said = text(run(s, 9)); assert.match(said, /日落将至/); assert.ok(!calm.active); assert.equal(w.hour, 'dusk');
  sit(s); run(s, 3); assert.equal(w.hour, 'night'); assert.ok(!calm.active && !w.spectating); assert.equal(w.readout().wave, 1);
  sit(s); assert.ok(!calm.active);
  // the last of them beaten: the rest of the night can be sat out
  for (let i = 0; i < 3; i++) { for (const o of s.cb.foes) if (o.lane) { o.hp = 0; o.gone = true; } run(s, 0.1); w.step(w.clock.every); }
  for (const o of s.cb.foes) if (o.lane) { o.hp = 0; o.gone = true; }
  run(s, 0.2); s.cb.alarm = false; assert.ok(w.quiet); sit(s); assert.ok(calm.active); run(s, 2.2); assert.ok(w.clock.ready);
}));

test('床：走近按一下，生命体力全满，养伤的伙伴立刻好，不花时间；打仗时睡不着', () => start((s, { w, l, p }) => {
  const bed = l.buildAt(at(s, 5.5, 4.5), 'bed'); assert.ok(bed);
  s.ch.teleport(at(s, bed.at[0] + 1.5, bed.at[2])); run(s, 0.2);
  assert.equal(fAction(s.mods), '睡一觉');
  const H = s.cb.hero; H.hp = 2; H.stamina = 5;
  const u = p.actor('a'); u.hp = 3; run(s, 0.05);
  const t0 = w.clock.elapsed; const tr = f(s);
  assert.equal(H.hp, H.hpMax); assert.ok(H.stamina > H.staminaMax - 1); assert.equal(u.hp, u.hpMax);
  assert.match(text(tr), /睡足了.*1 只伙伴/); assert.ok(w.clock.elapsed - t0 < 0.2, '白天还在');
  assert.equal(l.choice(), null);
  // laid up: up again at once
  p.assign?.('a', 'patrol'); u.hp = 0; run(s, 0.3);
  const row = () => p.readout().roster.find((r) => r.id === 'a');
  if (row().fallen) { s.ch.teleport([...u.ch.feet]); run(s, 0.2); f(s); assert.ok(row().recover > 5); s.ch.teleport(at(s, bed.at[0] + 1.5, bed.at[2])); run(s, 0.2); H.hp = 9; f(s); }
  run(s, 0.1); assert.ok(!row().recover, '不用再等'); assert.equal(u.hp, u.hpMax);
  w.clock.sleep(); run(s, 0.2); H.hp = 4; assert.notEqual(fAction(s.mods), '睡一觉'); f(s); assert.ok(H.hp < 5);
}, [{ type: 'kind1', id: 'a', day: 0, duty: 'carry' }]));

test('坏了的设施走近按一下就动手修，不要钱，修完接着修旁边的；走开就停', () => start((s, { l }) => {
  const gun = l.buildAt(at(s, 6.6, -4), 'turret'); assert.ok(gun);
  gun.hp = gun.hpMax * 0.3; const gold = s.world.state.wallet.gold; const amber = s.world.bag.count('amber');
  s.ch.teleport(at(s, gun.at[0] - 1.4, gun.at[2])); run(s, 0.2);
  assert.match(fAction(s.mods), /^修松木连弩/); f(s);
  assert.equal(l.choice(), null); assert.ok(l.mending === gun);
  run(s, 1); assert.ok(gun.hp > gun.hpMax * 0.4 && gun.hp < gun.hpMax * 0.5, `${gun.hp}`); assert.equal(s.ch.anim.pose, 'work');
  run(s, 0.4, () => ({ move: [-1, 0] })); assert.equal(l.mending, null); const hp = gun.hp; run(s, 0.5); assert.equal(gun.hp, hp);
  s.ch.teleport(at(s, gun.at[0] - 1.4, gun.at[2])); run(s, 0.2); f(s);
  assert.match(text(run(s, 5)), /松木连弩修好了/); assert.equal(gun.hp, gun.hpMax); assert.equal(l.mending, null);
  assert.equal(s.world.state.wallet.gold, gold); assert.equal(s.world.bag.count('amber'), amber);
  assert.match(fAction(s.mods), /查看/);
}));

test('夜里也能动手修，慢一些，修着再按一下用琥珀晶立刻补一截', () => start((s, { l, w }) => {
  const gun = l.buildAt(at(s, 6.6, -4), 'turret'); s.cb.testing = { hero: true, fort: true };
  s.ch.teleport(at(s, gun.at[0] - 1.4, gun.at[2])); run(s, 0.2); w.clock.sleep(); run(s, 0.2);
  assert.equal(w.hour, 'night'); gun.hp = gun.hpMax * 0.2;
  assert.match(fAction(s.mods), /^修/); f(s); const h0 = gun.hp; run(s, 1);
  assert.ok(gun.hp - h0 > gun.hpMax * 0.04 && gun.hp - h0 < gun.hpMax * 0.08, '战时慢');
  s.world.bag.give('amber', 1); assert.match(fAction(s.mods), /抢修.*琥珀晶/);
  const h1 = gun.hp; f(s); assert.ok(gun.hp - h1 >= Math.ceil(gun.hpMax * 0.4)); assert.equal(s.world.bag.count('amber'), 0);
}));

test('巡逻的伙伴看见坏的自己去修，两只不挤一处；冥想时修得更快；没事了接着巡逻', () => start((s, { l, p, calm }) => {
  const gun = l.buildAt(at(s, 6.6, -4), 'turret'); const two = l.buildAt(at(s, -6.6, -4), 'turret'); assert.ok(gun && two);
  s.ch.teleport(at(s, 3, 9)); run(s, 0.3);
  gun.hp = 1; two.hp = 1; let fixing = new Set();
  const row = (id) => p.readout().roster.find((r) => r.id === id);
  for (let i = 0; i < 40; i++) { run(s, 0.25); fixing.add(['a', 'b'].map((id) => row(id).status || '').join()); }
  assert.ok(gun.hp > 1.5 && two.hp > 1.5, `${gun.hp} ${two.hp}`);
  const rate = (secs) => { const h = gun.hp + two.hp; run(s, secs); return (gun.hp + two.hp - h) / secs; };
  const plain = rate(1); sit(s); assert.ok(calm.active); const quick = rate(0.2);
  assert.ok(plain > 0.5 && quick > plain * 20, `${plain} ${quick}`);
  run(s, 1.5); assert.equal(gun.hp, gun.hpMax); assert.equal(two.hp, two.hpMax);
}, [{ type: 'kind1', id: 'a', day: 0, duty: 'patrol' }, { type: 'kind2', id: 'b', day: 0, duty: 'patrol' }]));

test('营火主角不能空手修，巡逻的伙伴白天会慢慢修，打仗时先管设施', () => start((s, { l, w }) => {
  const fire = l.heart;
  s.ch.teleport(at(s, 3, 9)); run(s, 0.2); fire.hp = fire.hpMax * 0.5;
  assert.equal(l.mendable(at(s, 0, 3)).t, fire);
  s.ch.teleport(at(s, 0, (fire.r || 1) + 1)); run(s, 0.2); assert.doesNotMatch(fAction(s.mods) || '', /^修/);
  s.ch.teleport(at(s, 3, 9)); run(s, 8); assert.ok(fire.hp > fire.hpMax * 0.55, `${fire.hp}/${fire.hpMax}`);
  w.clock.sleep(); run(s, 0.2); assert.equal(l.mendable(at(s, 0, 3)), null);
}, [{ type: 'kind1', id: 'a', day: 0, duty: 'patrol' }]));
