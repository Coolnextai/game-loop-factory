// Whitebox combat (src/act/combat.js): the hero's blows, roll, guard and
// lock-on against a dummy and the three foes, headless and deterministic.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run, DT } from '../src/act/sim.js';
import { COMBAT, WEAPON, FOES } from '../src/act/combat.js';
import { MOVE } from '../src/act/controller.js';

await R.init();
const arena = (foes, extra = []) => ({ name: 't', spawn: [0, 0, 0], pieces: [{ kind: 'box', at: [0, -1, 0], size: [80, 1, 80] }, ...extra, ...foes] });
const fight = (foes, opts = {}) => makeScene(R, arena(foes, opts.extra), { combat: true, ...opts });
const events = (tr) => tr.flatMap((s) => s.events.map((e) => ({ ...e, t: s.t })));
const of = (ev, type, to) => ev.filter((e) => e.type === type && (to == null || e.to === to));
const tap = (at, len = 0.06) => (t) => t >= at && t < at + len;

test('a three-blow combo lands on a dummy in reach, its last blow staggers; one out of reach is not touched', () => {
  const sc = fight([{ kind: 'foe', type: 'dummy', at: [0, 0, 1.8], yaw: 180, id: 'near' }, { kind: 'foe', type: 'dummy', at: [6, 0, 0], yaw: 0, id: 'far' }]);
  const presses = [0.05, 0.4, 0.75];
  const ev = events(run(sc, 2, (t) => ({ attack: presses.some((p) => tap(p)(t)) })));
  assert.deepEqual(of(ev, 'swing').map((e) => e.step), [0, 1, 2]);
  assert.deepEqual(of(ev, 'hit', 'near').map((e) => e.dmg), WEAPON.combo.map((c) => c.dmg));
  assert.equal(of(ev, 'stagger', 'near').length, 1, 'the third blow breaks the dummy\'s poise');
  assert.equal(of(ev, 'hit', 'far').length, 0);
  assert.equal(sc.cb.foes[1].hp, FOES.dummy.hp);
});

test('the combo needs the next press in time: a late press starts over from the first blow', () => {
  const sc = fight([{ kind: 'foe', type: 'dummy', at: [0, 0, 1.8], yaw: 180 }]);
  const ev = events(run(sc, 2, (t) => ({ attack: tap(0.05)(t) || tap(1.2)(t) })));
  assert.deepEqual(of(ev, 'swing').map((e) => e.step), [0, 0]);
});

test('holding the attack charges a heavy blow: more damage than a light one, it staggers, it costs stamina', () => {
  const sc = fight([{ kind: 'foe', type: 'dummy', at: [0, 0, 2.2], yaw: 180, id: 'd' }]);
  const ev = events(run(sc, 2.2, (t) => ({ attack: t < 1.1 })));
  const hits = of(ev, 'hit', 'd');
  assert.equal(hits.length, 2, 'the light blow on the press, then the heavy one on the release');
  assert.ok(hits[1].dmg >= WEAPON.heavy.dmg * 1.4, `heavy damage ${hits[1].dmg}`);
  assert.ok(of(ev, 'swing').some((e) => e.heavy));
  assert.equal(of(ev, 'stagger', 'd').length, 1);
  assert.ok(sc.cb.hero.stamina < COMBAT.stamina, 'stamina spent');
  // a short hold is only the light blow
  const sc2 = fight([{ kind: 'foe', type: 'dummy', at: [0, 0, 2.2], yaw: 180, id: 'd' }]);
  const ev2 = events(run(sc2, 1.5, (t) => ({ attack: t < 0.12 })));
  assert.equal(of(ev2, 'hit', 'd').length, 1);
});

test('a roll covers about two and a half metres the way the stick points and costs stamina', () => {
  const sc = fight([]);
  run(sc, 0.3);
  const x0 = sc.ch.feet[0];
  run(sc, 0.3, (t) => ({ move: [1, 0], roll: tap(0)(t) }));
  assert.equal(sc.cb.hero.stamina, COMBAT.stamina - COMBAT.rollCost);
  run(sc, 0.7, () => ({}));
  const d = sc.ch.feet[0] - x0;
  assert.ok(d > 2.0 && d < 2.9, `roll distance ${d.toFixed(2)}`);
  // with no stamina left there is no roll
  sc.cb.hero.stamina = 0; sc.cb.hero.spentT = 0;
  const x1 = sc.ch.feet[0];
  run(sc, 0.5, (t) => ({ roll: tap(0)(t) }));
  assert.ok(Math.abs(sc.ch.feet[0] - x1) < 0.05);
});

test('rolling through a brute\'s blow dodges it; standing there is a hit that staggers', () => {
  const foe = [{ kind: 'foe', type: 'brute', at: [0, 0, 2.2], yaw: 180, id: 'b' }];
  const sc = fight(foe); const b = sc.cb.foes[0];
  const late = () => b.act?.kind === 'swing' && b.act.t > b.act.spec.windup - 0.06;
  const ev = events(run(sc, 3, () => ({ roll: late() })));
  assert.ok(of(ev, 'dodge', 'hero').length >= 1, 'the roll dodged');
  assert.equal(of(ev, 'hit', 'hero').length, 0);
  const sc2 = fight(foe);
  const ev2 = events(run(sc2, 3));
  assert.ok(of(ev2, 'hit', 'hero').length >= 1);
  assert.ok(of(ev2, 'stagger', 'hero').length >= 1, 'a brute\'s blow staggers the hero');
});

test('the guard: held early it blocks for stamina; raised just in time it parries and opens the brute up', () => {
  const foe = [{ kind: 'foe', type: 'brute', at: [0, 0, 2.2], yaw: 180, id: 'b' }];
  // held all along: a block
  let sc = fight(foe);
  let ev = events(run(sc, 3, () => ({ guard: true })));
  assert.ok(of(ev, 'block', 'hero').length >= 1);
  assert.equal(sc.cb.hero.hp, COMBAT.hp);
  assert.ok(sc.cb.hero.stamina < COMBAT.stamina);
  // raised as the blow comes: a parry; the brute is stunned and a blow on it does double
  sc = fight(foe); const b = sc.cb.foes[0];
  const timing = () => b.act?.kind === 'swing' && b.act.t > b.act.spec.windup - 0.08;
  let parried = -1;
  ev = events(run(sc, 3, (t) => {
    if (parried < 0 && b.act?.kind === 'parried') parried = t;
    return { guard: parried < 0 && timing(), attack: parried >= 0 && tap(parried + 0.1)(t) };
  }));
  assert.equal(of(ev, 'parry').length, 1);
  assert.equal(sc.cb.hero.hp, COMBAT.hp);
  const riposte = of(ev, 'hit', 'b')[0];
  assert.equal(riposte.dmg, WEAPON.combo[0].dmg * COMBAT.riposte);
});

test('lock-on: the hero keeps facing the foe and strafes round it no faster than the strafe speed', () => {
  const sc = fight([{ kind: 'foe', type: 'dummy', at: [0, 0, 6], yaw: 180, id: 'd' }]);
  run(sc, 0.2, (t) => ({ lock: tap(0)(t), camYaw: 0 }));
  assert.equal(sc.cb.lock?.id, 'd');
  let top = 0;
  run(sc, 1.5, () => { top = Math.max(top, Math.hypot(sc.ch.vel[0], sc.ch.vel[2])); return { move: [1, 0] }; });
  assert.ok(sc.ch.feet[0] > 2.5, `strafed to x ${sc.ch.feet[0].toFixed(2)}`);
  assert.ok(top <= MOVE.strafe + 0.01, `top speed ${top.toFixed(2)}`);
  const toFoe = Math.atan2(0 - sc.ch.feet[0], 6 - sc.ch.feet[2]);
  assert.ok(Math.abs(sc.ch.yaw - toFoe) < 0.1, 'still facing it');
  // press again: free
  run(sc, 0.1, (t) => ({ lock: tap(0)(t) }));
  assert.equal(sc.cb.lock, null);
});

test('a brute walks up to a hero who stands still and hits; a skirmisher circles and backs off', () => {
  const sc = fight([{ kind: 'foe', type: 'brute', at: [0, 0, 9], yaw: 180, id: 'b' }]);
  const ev = events(run(sc, 6));
  assert.ok(of(ev, 'hit', 'hero').length >= 1);
  assert.ok(sc.cb.foes[0].ch.feet[2] < 4, 'it came over');
  const sc2 = fight([{ kind: 'foe', type: 'skirmisher', at: [0, 0, 9], yaw: 180, id: 's' }]);
  let far = 0; let hits = 0; const sk = sc2.cb.foes[0];
  run(sc2, 8, (t) => { if (t > 3) far = Math.max(far, Math.hypot(sk.ch.feet[0] - sc2.ch.feet[0], sk.ch.feet[2] - sc2.ch.feet[2])); return {}; })
    .forEach((s) => { hits += s.events.filter((e) => e.type === 'hit' && e.to === 'hero').length; });
  assert.ok(hits >= 2, `skirmisher hits ${hits}`);
  assert.ok(far > 3.5, `it backs off after its combo (to ${far.toFixed(1)} m)`);
});

test('an archer keeps its distance and shoots; arrows hit, a guard blocks them, a wall stops them', () => {
  const sc = fight([{ kind: 'foe', type: 'archer', at: [0, 0, 6], yaw: 180, id: 'a' }]);
  let near = Infinity;
  const ev = events(run(sc, 6, (t) => { if (t > 2) near = Math.min(near, Math.hypot(...[0, 2].map((i) => sc.cb.foes[0].ch.feet[i] - sc.ch.feet[i]))); return {}; }));
  assert.ok(near > FOES.archer.keep * 0.6, `it stayed ${near.toFixed(1)} m away`);
  assert.ok(of(ev, 'shoot').length >= 2);
  assert.ok(of(ev, 'arrowHit', 'hero').length >= 1);
  const sc2 = fight([{ kind: 'foe', type: 'archer', at: [0, 0, 10], yaw: 180 }]);
  const ev2 = events(run(sc2, 4, () => ({ guard: true })));
  assert.ok(of(ev2, 'block', 'hero').length >= 1); assert.equal(sc2.cb.hero.hp, COMBAT.hp);
  // behind a wall it does not see the hero, so it does not shoot
  const sc3 = fight([{ kind: 'foe', type: 'archer', at: [0, 0, 10], yaw: 180 }], { extra: [{ kind: 'box', at: [0, 0, 5], size: [8, 4, 0.5] }] });
  assert.equal(of(events(run(sc3, 4)), 'shoot').length, 0);
});

test('no more than two foes swing at the hero at once', () => {
  const ring = [0, 1, 2, 3].map((i) => ({ kind: 'foe', type: 'skirmisher', at: [Math.sin(i * 1.57) * 5, 0, Math.cos(i * 1.57) * 5], yaw: 0 }));
  const sc = fight(ring);
  let most = 0;
  run(sc, 8, () => {
    most = Math.max(most, sc.cb.foes.filter((f) => f.act?.kind === 'swing' && f.act.t < f.act.spec.windup + f.act.spec.active).length);
    sc.cb.hero.hp = COMBAT.hp; // keep the hero up
    return {};
  });
  assert.ok(most >= 1 && most <= 2, `at most ${most} at once`);
});

test('down: the hero gets back up at the respawn point with everything full, and the foes go home', () => {
  const sc = fight([{ kind: 'foe', type: 'brute', at: [0, 0, 2.2], yaw: 180, id: 'b' }]);
  sc.cb.hero.hp = 1;
  const ev = events(run(sc, 3 + COMBAT.respawn));
  assert.equal(of(ev, 'down', 'hero').length, 1);
  assert.equal(of(ev, 'respawn').length, 1);
  assert.equal(sc.cb.hero.hp, COMBAT.hp);
  assert.ok(Math.hypot(sc.ch.feet[0], sc.ch.feet[2]) < 0.6, 'back at the spawn');
  assert.ok(Math.hypot(sc.cb.foes[0].ch.feet[0], sc.cb.foes[0].ch.feet[2] - 2.2) < 1.5, 'the brute is home');
});

test('a felled foe goes, then comes back home', () => {
  const sc = fight([{ kind: 'foe', type: 'archer', at: [0, 0, 1.6], yaw: 180, id: 'a' }]);
  sc.cb.foes[0].hp = 1;
  run(sc, 0.6, (t) => ({ attack: tap(0.02)(t) }));
  assert.equal(sc.cb.foes[0].act?.kind, 'down');
  run(sc, COMBAT.foeVanish);
  assert.ok(sc.cb.foes[0].gone);
  run(sc, COMBAT.foeBack + 0.2);
  assert.ok(!sc.cb.foes[0].gone); assert.equal(sc.cb.foes[0].hp, FOES.archer.hp);
});

test('bodies: the hero cannot walk through a foe, but the ground under it and the camera look through', () => {
  const sc = fight([{ kind: 'foe', type: 'dummy', at: [0, 0, 3], yaw: 180 }]);
  // straight into it: stopped at its body (pressing on, the hero slides round it)
  let closest = Infinity;
  run(sc, 2, () => { closest = Math.min(closest, Math.hypot(sc.ch.feet[0], sc.ch.feet[2] - 3)); return { move: [0, 1] }; });
  assert.ok(closest > 0.58, `came within ${closest.toFixed(2)} m of its middle`);
  const down = sc.phys.ray([0, 4, 3], [0, -1, 0], 10);
  assert.ok(Math.abs(down.point[1]) < 1e-3, 'a ray down through the dummy finds the ground');
});

test('the same inputs give the same fight', () => {
  const play = () => {
    const sc = fight([{ kind: 'foe', type: 'skirmisher', at: [3, 0, 6], yaw: 180 }, { kind: 'foe', type: 'archer', at: [-4, 0, 10], yaw: 180 }, { kind: 'foe', type: 'brute', at: [0, 0, 8], yaw: 180 }]);
    const tr = run(sc, 6, (t) => ({ move: [Math.sin(t), Math.cos(t * 0.7)], attack: Math.floor(t / 0.3) % 3 === 0, roll: Math.floor(t / 1.1) % 4 === 1, guard: t > 4 && t < 4.6 }));
    return JSON.stringify({ ev: events(tr), at: sc.cb.fighters.map((f) => f.ch.feet.map((v) => +v.toFixed(6))), hp: sc.cb.fighters.map((f) => f.hp) });
  };
  assert.equal(play(), play());
  assert.ok(DT > 0);
});
