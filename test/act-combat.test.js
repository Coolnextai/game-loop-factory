// Whitebox combat (src/act/combat.js): the hero's blows, roll, guard and
// lock-on against a dummy and the three foes, headless and deterministic.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run, DT } from '../src/act/sim.js';
import { COMBAT, WEAPON, WEAPONS, OFFHANDS, FOES } from '../src/act/combat.js';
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

test('the guard cuts a light blow\'s recovery short', () => {
  const sc = fight([{ kind: 'foe', type: 'dummy', at: [0, 0, 1.8], yaw: 180 }]);
  let guardAt = null;
  run(sc, 1, (t) => {
    const a = sc.cb.hero.act; const rec = a?.kind === 'swing' && a.t > a.spec.windup + a.spec.active + 0.02;
    if (guardAt == null && sc.cb.hero.guard) guardAt = t;
    return { attack: tap(0.05)(t), guard: rec || guardAt != null };
  });
  // the blow (out of the sheath) and its hit-stop, then a little of the recovery and no more
  const c = WEAPON.combo[0]; const struck = 0.05 + c.windup + COMBAT.drawTime + c.active + COMBAT.hitstop;
  assert.ok(guardAt != null && guardAt < struck + 0.1 && guardAt < struck + c.recover - 0.1, `guarding at ${guardAt?.toFixed(2)} s`);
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

test('an archer keeps its distance and shoots; arrows hit, a blade\'s guard does not stop them, a wall does', () => {
  const sc = fight([{ kind: 'foe', type: 'archer', at: [0, 0, 6], yaw: 180, id: 'a' }]);
  let near = Infinity;
  const ev = events(run(sc, 6, (t) => { if (t > 2) near = Math.min(near, Math.hypot(...[0, 2].map((i) => sc.cb.foes[0].ch.feet[i] - sc.ch.feet[i]))); return {}; }));
  assert.ok(near > FOES.archer.keep * 0.6, `it stayed ${near.toFixed(1)} m away`);
  assert.ok(of(ev, 'shoot').length >= 2);
  assert.ok(of(ev, 'arrowHit', 'hero').length >= 1);
  const sc2 = fight([{ kind: 'foe', type: 'archer', at: [0, 0, 10], yaw: 180 }]);
  const ev2 = events(run(sc2, 4, () => ({ guard: true })));
  assert.equal(of(ev2, 'block', 'hero').length, 0, 'a blade does not block an arrow');
  assert.ok(of(ev2, 'arrowHit', 'hero').some((e) => e.result === 'hit'));
  assert.ok(sc2.cb.hero.hp < COMBAT.hp);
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

// ------------------------------------------------------------ batch 1: rules and feel

const speed = (ch) => Math.hypot(ch.vel[0], ch.vel[2]);

test('a roll carries the speed it starts with: longer out of a run, longer still out of a sprint, and it comes out running', () => {
  const rollFrom = (input) => {
    const sc = fight([]);
    run(sc, 1.6, () => ({ move: [0, 1], ...input }));
    const z0 = sc.ch.feet[2]; const v0 = speed(sc.ch);
    let end = null;
    run(sc, 0.8, (t) => {
      if (end == null && t > 0.05 && sc.cb.hero.act?.kind !== 'roll') end = { z: sc.ch.feet[2] - z0, v: speed(sc.ch) };
      return { move: [0, 1], ...input, roll: tap(0)(t) };
    });
    return { before: v0, ...end };
  };
  const still = (() => { const sc = fight([]); run(sc, 0.3); run(sc, 0.5, (t) => ({ roll: tap(0)(t) })); return sc.ch.feet[2]; })();
  const runRoll = rollFrom({}); const sprintRoll = rollFrom({ sprint: true });
  assert.ok(still > 2.0 && still < 2.6, `standing roll ${still.toFixed(2)} m`);
  assert.ok(runRoll.z > still + 0.3, `a roll out of a run goes ${runRoll.z.toFixed(2)} m`);
  assert.ok(sprintRoll.z > runRoll.z + 0.4, `out of a sprint ${sprintRoll.z.toFixed(2)} m`);
  assert.ok(runRoll.v > runRoll.before * 0.85, `it comes out at ${runRoll.v.toFixed(1)} m/s (went in at ${runRoll.before.toFixed(1)})`);
});

test('attacking at a run is a running slash: the body keeps going into the blow and it lands', () => {
  const sc = fight([{ kind: 'foe', type: 'dummy', at: [0, 0, 9], yaw: 180, id: 'd' }]);
  let during = 0;
  const ev = events(run(sc, 2.5, (t, ch) => {
    const a = sc.cb.hero.act; if (a?.kind === 'swing' && a.t < a.spec.windup) during = Math.max(during, speed(ch));
    return { move: sc.cb.hero.act || ch.feet[2] > 6 ? [0, 0] : [0, 1], attack: ch.feet[2] > 5.6 && ch.feet[2] < 6 };
  }));
  const sw = of(ev, 'swing')[0];
  assert.ok(sw, 'a swing');
  assert.ok(during > COMBAT.dashAt, `moving at ${during.toFixed(1)} m/s in its windup`);
  assert.equal(of(ev, 'hit', 'd')[0]?.dmg, WEAPON.dash.dmg);
  // from standing it is the first blow of the combo
  const sc2 = fight([{ kind: 'foe', type: 'dummy', at: [0, 0, 1.8], yaw: 180, id: 'd' }]);
  assert.equal(of(events(run(sc2, 1, (t) => ({ attack: tap(0.05)(t) }))), 'hit', 'd')[0]?.dmg, WEAPON.combo[0].dmg);
});

test('a blow\'s lunge stops at a ledge: swinging at the edge of a platform does not carry the hero off it', () => {
  const plat = [{ kind: 'box', at: [0, 0, -3], size: [4, 1.5, 6] }];
  for (const dash of [false, true]) {
    const sc = makeScene(R, arena([], plat), { combat: true, at: [0, 1.5, dash ? -5.5 : -0.5], yaw: 0 });
    run(sc, 2, (t, ch) => ({ move: dash && t < 0.45 ? [0, 1] : [0, 0], attack: dash ? tap(0.4)(t) : [0.05, 0.4, 0.75].some((p) => tap(p)(t)) }));
    assert.ok(sc.ch.feet[1] > 1.4, `${dash ? 'running slash' : 'combo'}: still on top (y ${sc.ch.feet[1].toFixed(2)}, z ${sc.ch.feet[2].toFixed(2)})`);
  }
});

test('a blow does not pass through a wall, the hero\'s or a foe\'s', () => {
  const wall = [{ kind: 'box', at: [0, 0, 0.95], size: [3, 2.5, 0.2] }];
  const sc = fight([{ kind: 'foe', type: 'dummy', at: [0, 0, 1.75], yaw: 180, id: 'd' }], { extra: wall });
  const ev = events(run(sc, 2, (t) => ({ attack: [0.05, 0.4, 0.75].some((p) => tap(p)(t)) })));
  assert.ok(of(ev, 'swing').length >= 1);
  assert.equal(of(ev, 'hit', 'd').length, 0);
  // without the wall the same blows land
  const sc2 = fight([{ kind: 'foe', type: 'dummy', at: [0, 0, 1.75], yaw: 180, id: 'd' }]);
  assert.ok(of(events(run(sc2, 1, (t) => ({ attack: tap(0.05)(t) }))), 'hit', 'd').length >= 1);
  // a brute on the far side of a wall it can see over swings at nothing (the wall too long to go
  // round in the time: a shorter one it walks round, act-nav.test.js)
  const low = [{ kind: 'box', at: [0, 0, 1.1], size: [40, 1.25, 0.3] }];
  const sc3 = fight([{ kind: 'foe', type: 'brute', at: [0, 0, 2.2], yaw: 180, id: 'b' }], { extra: low });
  const ev3 = events(run(sc3, 4));
  assert.equal(of(ev3, 'hit', 'hero').length, 0);
});

test('the blade: sheathed at first; an attack draws and strikes in one, the guard draws it; a calm spell or a climb puts it away', () => {
  const sc = fight([{ kind: 'foe', type: 'dummy', at: [0, 0, 1.8], yaw: 180, id: 'd' }]);
  assert.equal(sc.cb.hero.armed, false);
  const ev = events(run(sc, 1, (t) => ({ attack: tap(0.05)(t) })));
  assert.equal(of(ev, 'unsheathe').length, 1);
  const hit = of(ev, 'hit', 'd')[0];
  assert.ok(hit, 'the first blow lands');
  assert.ok(hit.t < 0.05 + WEAPON.combo[0].windup + COMBAT.drawTime + 0.05, `out of the sheath and onto the dummy by ${hit.t.toFixed(2)} s`);
  assert.equal(sc.cb.hero.armed, true);
  const ev2 = events(run(sc, COMBAT.sheatheAfter + 0.5));
  assert.equal(of(ev2, 'sheathe').length, 1); assert.equal(sc.cb.hero.armed, false);
  // the guard draws it
  run(sc, 0.3, () => ({ guard: true }));
  assert.equal(sc.cb.hero.armed, true);
  // hanging from a ledge puts it away at once
  const sc2 = makeScene(R, arena([], [{ kind: 'box', at: [0, 0, 3], size: [4, 2.2, 2] }]), { combat: true, at: [0, 0, 0], yaw: 0 });
  run(sc2, 0.2, () => ({ guard: true }));
  assert.equal(sc2.cb.hero.armed, true);
  let hung = false;
  run(sc2, 2, (t, ch) => { if (ch.mode === 'hang') hung = true; return { move: [0, 1], jump: t > 0.3 && t < 0.4 }; });
  assert.ok(hung, 'it grabbed the ledge');
  assert.equal(sc2.cb.hero.armed, false);
});

test('locked on, a flick moves the lock to the next foe on that side of the screen', () => {
  // the view looks along +z: screen right is -x
  const sc = fight([
    { kind: 'foe', type: 'dummy', at: [3, 0, 6], yaw: 180, id: 'left' },
    { kind: 'foe', type: 'dummy', at: [0, 0, 6], yaw: 180, id: 'mid' },
    { kind: 'foe', type: 'dummy', at: [-3, 0, 6], yaw: 180, id: 'right' },
  ]);
  run(sc, 0.1, (t) => ({ lock: tap(0)(t), camYaw: 0 }));
  assert.equal(sc.cb.lock?.id, 'mid');
  run(sc, 0.1, (t) => ({ lockSwitch: t === 0 ? 1 : 0 }));
  assert.equal(sc.cb.lock?.id, 'right');
  run(sc, 0.1, (t) => ({ lockSwitch: t === 0 ? 1 : 0 }));
  assert.equal(sc.cb.lock?.id, 'right', 'nothing further right: it stays');
  run(sc, 0.1, (t) => ({ lockSwitch: t === 0 ? -1 : 0 }));
  assert.equal(sc.cb.lock?.id, 'mid');
  run(sc, 0.1, (t) => ({ lockSwitch: t === 0 ? -1 : 0 }));
  assert.equal(sc.cb.lock?.id, 'left');
});

test('a jump attack: attack in the air strikes once on the way down, onto a foe below as well', () => {
  const sc = fight([{ kind: 'foe', type: 'dummy', at: [0, 0, 1.9], yaw: 180, id: 'd' }]);
  const tr = run(sc, 1.5, (t) => ({ jump: tap(0.05, 0.1)(t), attack: tap(0.3)(t) || tap(0.45)(t) }));
  const ev = events(tr);
  const air = of(ev, 'swing');
  assert.equal(air.length, 1, 'one swing a jump');
  const hitAt = of(ev, 'hit', 'd')[0];
  assert.ok(hitAt, 'it lands');
  assert.equal(hitAt.dmg, WEAPON.air.dmg);
  assert.ok(tr.some((s) => s.t > 0.3 && s.t < hitAt.t && s.mode === 'air'), 'swung in the air');
  // from a ledge onto a dummy standing below
  const sc2 = makeScene(R, arena([{ kind: 'foe', type: 'dummy', at: [0, 0, 2.2], yaw: 180, id: 'd' }], [{ kind: 'box', at: [0, 0, -1], size: [4, 1.2, 2.6] }]), { combat: true, at: [0, 1.2, -0.5], yaw: 0 });
  const ev2 = events(run(sc2, 1.6, (t, ch) => ({ move: t < 0.35 ? [0, 1] : [0, 0], jump: tap(0.18, 0.1)(t), attack: ch.mode === 'air' && ch.vel[1] < 0 })));
  assert.equal(of(ev2, 'hit', 'd').length, 1);
});

// ------------------------------------------------------------ equipment (WEAPONS, OFFHANDS)

test('a shield stops arrows from in front but not from behind; a blade\'s guard stops none', () => {
  const shield = { main: 'sword', off: 'shield' };
  const front = fight([{ kind: 'foe', type: 'archer', at: [0, 0, 10], yaw: 180 }], { gear: shield });
  const ev = events(run(front, 4, () => ({ guard: true })));
  assert.ok(of(ev, 'block', 'hero').length >= 1, 'blocked on the shield');
  assert.equal(front.cb.hero.hp, COMBAT.hp);
  const behind = fight([{ kind: 'foe', type: 'archer', at: [0, 0, -10], yaw: 0 }], { gear: shield });
  run(behind, 4, () => ({ guard: true }));
  assert.ok(behind.cb.hero.hp < COMBAT.hp, 'shot in the back');
  const blade = fight([{ kind: 'foe', type: 'archer', at: [0, 0, 10], yaw: 180 }], { gear: { main: 'sword', off: 'none' } });
  run(blade, 4, () => ({ guard: true }));
  assert.ok(blade.cb.hero.hp < COMBAT.hp, 'a blade does not stop an arrow');
});

test('what a blocked blow costs depends on what guards: a shield least, a blade more, bare fists most', () => {
  const cost = (gear) => {
    const sc = fight([{ kind: 'foe', type: 'brute', at: [0, 0, 2.2], yaw: 180 }], { gear });
    for (let i = 0; i < 400; i++) {
      const tr = run(sc, DT, () => ({ guard: true }));
      if (tr[0].events.some((e) => e.type === 'block' && e.to === 'hero')) return COMBAT.stamina - sc.cb.hero.stamina;
    }
    return null;
  };
  const shield = cost({ main: 'sword', off: 'shield' }); const sword = cost({ main: 'sword' }); const fists = cost({ main: 'fists' });
  assert.ok(shield > 0 && shield < sword && sword < fists, `stamina per block: shield ${shield}, sword ${sword}, fists ${fists}`);
  assert.equal(shield, FOES.brute.attacks[0].dmg * OFFHANDS.shield.guard.cost);
});

test('each weapon lands its first blow on a dummy: the fists soonest, the hammer hardest; the hammer reaches a dummy the fists do not', () => {
  const first = (main) => {
    const sc = fight([{ kind: 'foe', type: 'dummy', at: [0, 0, 1.6], yaw: 180, id: 'd' }], { gear: { main } });
    return of(events(run(sc, 1.2, (t) => ({ attack: tap(0.05)(t) }))), 'hit', 'd')[0];
  };
  const [fists, sword, hammer] = ['fists', 'sword', 'hammer'].map(first);
  assert.ok(fists && sword && hammer, 'every weapon hits');
  assert.ok(fists.t < sword.t && sword.t < hammer.t, `first hit at fists ${fists.t.toFixed(2)}, sword ${sword.t.toFixed(2)}, hammer ${hammer.t.toFixed(2)} s`);
  assert.ok(hammer.dmg > sword.dmg && sword.dmg > fists.dmg, `damage fists ${fists.dmg}, sword ${sword.dmg}, hammer ${hammer.dmg}`);
  const reaches = (main) => {
    const sc = fight([{ kind: 'foe', type: 'dummy', at: [0, 0, 2.7], yaw: 180, id: 'd' }], { gear: { main } });
    return of(events(run(sc, 1.5, (t) => ({ attack: tap(0.05)(t) }))), 'hit', 'd').length > 0;
  };
  assert.equal(reaches('hammer'), true, 'the hammer reaches 2.7 m');
  assert.equal(reaches('fists'), false, 'the fists do not');
});

test('each weapon\'s combo is as long as its table, and every blow lands', () => {
  for (const [main, W] of Object.entries(WEAPONS)) {
    const sc = fight([{ kind: 'foe', type: 'dummy', at: [0, 0, 1.4], yaw: 180, id: 'd' }], { gear: { main } });
    // press again as each blow reaches its recovery
    let n = 0;
    const ev = events(run(sc, 4, () => {
      const a = sc.cb.hero.act;
      const want = !a ? n === 0 : a.kind === 'swing' && a.t > a.spec.windup + a.spec.active && a.step + 1 === n;
      if (want && n < W.combo.length) { n++; return { attack: true }; }
      return { attack: false };
    }));
    // (a blow on a dummy the last one staggered does double: the riposte)
    const hits = of(ev, 'hit', 'd');
    assert.equal(hits.length, W.combo.length, `${W.name}: ${hits.length} hits`);
    hits.forEach((e, i) => assert.ok([W.combo[i].dmg, W.combo[i].dmg * COMBAT.riposte].includes(e.dmg), `${W.name}: blow ${i + 1} did ${e.dmg}`));
  }
});

test('equipment: a two-handed weapon leaves no hand for a shield; no change in the middle of a blow; a change puts the weapon away', () => {
  const sc = fight([{ kind: 'foe', type: 'dummy', at: [0, 0, 1.6], yaw: 180 }], { gear: { main: 'sword', off: 'shield' } });
  assert.deepEqual(sc.cb.gear, { main: 'sword', off: 'shield' });
  assert.equal(sc.cb.equip('hammer', 'shield'), true);
  assert.deepEqual(sc.cb.gear, { main: 'hammer', off: 'none' });
  run(sc, 0.15, (t) => ({ attack: tap(0.02)(t) }));
  assert.equal(sc.cb.hero.act?.kind, 'swing');
  assert.equal(sc.cb.equip('fists'), false, 'not mid-blow');
  run(sc, 2);
  assert.equal(sc.cb.hero.armed, true);
  assert.equal(sc.cb.equip('fists'), true);
  assert.equal(sc.cb.hero.armed, false, 'put away');
  assert.equal(sc.cb.hero.ch.anim.gear?.main, 'hammer', 'the figure is told at the next step');
  run(sc, DT);
  assert.equal(sc.cb.hero.ch.anim.gear?.main, 'fists');
});

test('with a shield, attacking at a run is a shield charge that staggers', () => {
  const sc = fight([{ kind: 'foe', type: 'dummy', at: [0, 0, 9], yaw: 180, id: 'd' }], { gear: { main: 'sword', off: 'shield' } });
  const ev = events(run(sc, 2.5, (t, ch) => ({ move: sc.cb.hero.act || ch.feet[2] > 6 ? [0, 0] : [0, 1], attack: ch.feet[2] > 5.6 && ch.feet[2] < 6 })));
  assert.equal(of(ev, 'hit', 'd')[0]?.dmg, OFFHANDS.shield.dash.dmg);
  assert.equal(of(ev, 'stagger', 'd').length, 1);
});
