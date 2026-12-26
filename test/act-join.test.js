// 合击 (src/act/chains.js TURN.join, mods/pets.js): a turn with the blade at its hottest brings the companion in.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { TURN } from '../src/act/chains.js';
import { WAYS } from '../src/act/ways.js';

await R.init();
const post = (id, x, z, type = 'straw') => ({ kind: 'foe', type, id, at: [x, 0, z], yaw: 180 });
function field({ skill = { way: 'pounce', r: 8 }, foes = [post('a', 0, 4)], extra = [], joins = true, turns = true, own = false } = {}) {
  const sc = makeScene(R, { name: 'join', spawn: [0, 0, 0], start: { gold: 80 }, plays: ['pets'], chains: true, turns, joins,
    foeKinds: { cub: { base: 'dog', name: '石团', hp: 2, speed: 5, notice: 0 }, straw: { base: 'dummy', name: '草靶', hp: 900 },
      wall: { base: 'skirmisher', name: '盾兵', hp: 300, poise: 300, shield: true, speed: 0, notice: 0, attacks: [] }, hulk: { base: 'brute', name: '大块头', hp: 300, poise: 8, steadfast: true, speed: 0, notice: 0, attacks: [] } },
    pets: { goal: 1, cost: 25, rest: 1, assist: own ? { range: 40, secs: 9 } : null, kinds: { cub: { hp: 30, home: '坡上', element: '岩', speed: 5, skills: [{ id: 'm', name: '招', dmg: 3, every: 60, ...skill }] } } },
    pieces: [{ kind: 'box', id: 'floor', at: [0, -1, 0], size: [60, 1, 60] }, { kind: 'foe', type: 'cub', pet: true, resting: true, at: [0, 0, 1.3], id: 'x' }, ...foes, ...extra] }, { combat: true });
  const pets = sc.mods.find((m) => m.id === 'pets');
  run(sc, .1); for (let i = 0; i < 30; i++) run(sc, 1 / 60, () => ({ talk: i > 2 && i < 6 }));
  assert.equal(pets.readout().roster.length, 1, JSON.stringify([pets.readout(), pets.chips?.(), sc.cb.foes.map((f) => [f.id, f.asleep, f.dazed, f.ch.feet])]).slice(0, 900));
  for (const u of sc.cb.allies) u.def.speed = 5;
  return { sc, pets, H: sc.cb.hero, cub: sc.cb.allies[0], foe: (id) => sc.cb.foes.find((f) => f.id === id) };
}
/** Strikes with so many embers on the blade, then watches for secs. */
function turn(s, embers = 3, secs = 1.4) {
  const { sc, H } = s, ev = [], at = [];
  H.string = { n: 1, t: 0, age: 0, off: 0 }; H.embers = embers; H.emberT = 0; H.turnT = TURN.wait; H.act = null;
  for (let i = 0; i < secs * 60; i++) {
    run(sc, 1 / 60, () => ({ guard: i < 2, camYaw: 0 }));
    ev.push(...sc.cb.events.map((e) => ({ ...e, t: i / 60 })), ...s.pets.events.map((e) => ({ ...e, t: i / 60 })));
    at.push([...s.cub.ch.feet]);
  }
  return { ev, at, joins: ev.filter((e) => e.type === 'join') };
}
const near = (sc, z) => { sc.ch.teleport([0, 0, z]); run(sc, .05); };

test('三格火变招，身边的伙伴扑到敌人背后，用自己的招一起打，伤害是平时的三倍；火没满、没开这套就不来', () => {
  const s = field(); near(s.sc, 2.2); const { ev, at, joins } = turn(s);
  assert.equal(joins.length, 1); assert.equal(joins[0].to, 'a');
  assert.ok(Math.max(...at.map((p) => p[2])) > 5.2, '到了敌人背后 ' + Math.max(...at.map((p) => p[2])));
  const bite = ev.find((e) => e.type === 'skill' && e.to === 'a'), cut = ev.find((e) => e.type === 'hit' && e.by === 'hero');
  assert.ok(Math.abs(bite.dmg - 3 * WAYS.pounce.share * TURN.join.by) < .01, String(bite.dmg));
  assert.ok(bite.t - cut.t < .7 && bite.t >= cut.t - .1, `主角 ${cut.t} 伙伴 ${bite.t}`);
  for (const [opts, embers] of [[{}, 2], [{ joins: false }, 3]]) { const o = field(opts); near(o.sc, 2.2); assert.equal(turn(o, embers).joins.length, 0); if (opts.joins === false) assert.equal(o.pets.joint(), null); }
});

test('用过一次要等，等好了又能来；面前没有人就不算用掉', () => {
  const s = field(); assert.equal(s.pets.joint(), 1);
  s.sc.ch.teleport([0, 0, -9]); run(s.sc, 1.6); assert.equal(turn(s).joins.length, 0); assert.equal(s.pets.joint(), 1, '没人可打，留着');
  near(s.sc, 2.2); run(s.sc, .8); near(s.sc, 2.2);
  assert.equal(turn(s).joins.length, 1); assert.ok(s.pets.joint() < .5);
  near(s.sc, 2.2); assert.equal(turn(s).joins.length, 0);
  run(s.sc, TURN.join.cool); near(s.sc, 2.2); assert.equal(s.pets.joint(), 1); assert.equal(turn(s).joins.length, 1);
});

test('十种招和普通的招都能合击，打得中，打完身体正常', () => {
  for (const skill of [...Object.keys(WAYS).map((way) => ({ way, r: way === 'orbit' ? 3 : 8 })), { r: 9 }]) {
    const s = field({ skill }); near(s.sc, 2.2); const { ev, joins } = turn(s, 3, 4), name = skill.way || '普通';
    assert.equal(joins.length, 1, name); assert.ok(ev.some((e) => e.type === 'skill' && e.to === 'a' && e.dmg > 0), name + ' 没打中');
    assert.ok(!s.cub.act && !s.cub.ch.passBodies && s.cub.ch.feet[1] > -.2, name); assert.equal(s.pets.shapes().some((x) => x.type === 'way' && x.way === 'join'), false, name);
  }
});

test('盾兵从背后挨打挡不住；大块头的架势被合击一起打掉', () => {
  const s = field({ foes: [post('a', 0, 4, 'wall')] }); near(s.sc, 2.2); const w = turn(s);
  assert.ok(w.ev.some((e) => e.type === 'skill' && e.dmg > 0), JSON.stringify(w.ev.filter((e) => e.type === 'skill')));
  const b = field({ foes: [post('a', 0, 4, 'hulk')] }); near(b.sc, 2.2); assert.ok(turn(b).ev.some((e) => e.type === 'stagger' && e.to === 'a'));
});

test('敌人背后是墙或悬崖，伙伴落在旁边，不穿墙不掉下去；派去驻守的、倒下的不来', () => {
  const s = field({ extra: [{ kind: 'box', id: 'wall', at: [0, 0, 5.6], size: [9, 3, .5] }] }); near(s.sc, 2.2);
  const { at, joins } = turn(s); assert.equal(joins.length, 1); assert.ok(at.every((p) => p[2] < 5.4 && p[1] > -.2));
  const edge = field({ foes: [post('a', 0, 28.6)] }); near(edge.sc, 27); run(edge.sc, 1.2); near(edge.sc, 27); // the floor ends at 30
  const e = turn(edge); assert.equal(e.joins.length, 1); assert.ok(e.at.every((p) => p[1] > -.2), '没掉下去');
  const down = field(); near(down.sc, 2.2); down.cub.hp = 0; run(down.sc, .1); assert.equal(down.pets.joint(), null); assert.equal(turn(down).joins.length, 0);
});

test('一圈圈转的环刃，合击只加一倍半：同一个人要挨好几下', () => {
  assert.equal(WAYS.orbit.joined, 1.5);
  const s = field({ skill: { way: 'orbit', r: 3 } }); near(s.sc, 2.2); const { ev, joins } = turn(s, 3, 4);
  assert.equal(joins.length, 1); const cuts = ev.filter((e) => e.type === 'skill' && e.to === 'a');
  assert.ok(cuts.length > 1); for (const e of cuts) assert.ok(e.dmg <= 3 * 1.5 + .01, e.dmg);
});
