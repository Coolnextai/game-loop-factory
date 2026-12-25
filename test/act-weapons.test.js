// Weapons (样板关 SP.10, docs/22; P3 "hero stronger, new gear"): gear with fight.weapon changes what the
// hero holds. A spear reaches a foe a blade does not; a flintlock pistol, aimed, puts a ball in a foe far off,
// then reloads. Real blows on a real foe, through the bag and the equip slot.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run, shoot } from '../src/act/sim.js';
import { defender } from '../src/act/hold.js';
import { checkModifier, describeChanges } from '../src/act/modifiers.js';
import { WEAPONS, timeScaleOf, AIR_AIM_SLOW } from '../src/act/combat.js';

await R.init();
const ITEMS = [
  { id: 'cutlass', name: '弯刀', kind: 'gear', slot: 'weapon', fight: { weapon: 'cutlass' } },
  { id: 'spear', name: '长矛', kind: 'gear', slot: 'weapon', fight: { weapon: 'spear' } },
  { id: 'pistol', name: '燧发手枪', kind: 'gear', slot: 'weapon', fight: { weapon: 'pistol', dmgMul: 'x1.1' } },
];
const level = (dz) => ({
  name: 'yard', spawn: [0, 0, 0], items: ITEMS,
  start: { bag: [{ item: 'spear', n: 1 }, { item: 'pistol', n: 1 }], equip: { weapon: 'cutlass' } },
  pieces: [{ kind: 'box', at: [0, -1, 0], size: [60, 1, 60] }, { kind: 'foe', id: 'd', type: 'dummy', at: [0, 0, dz], yaw: 180 }],
});
const dummy = (sc) => sc.cb.foes.find((f) => f.id === 'd');
const hit = (tr) => tr.some((s) => s.events.some((e) => e.type === 'hit' && e.to === 'd'));
const strike = (sc) => run(sc, 1, (t) => ({ attack: t < 0.05 }));

test('a weapon is a name in fight.weapon: known ones pass, others are named', () => {
  assert.deepEqual(checkModifier({ id: 'a', name: 'a', fight: { weapon: 'spear' } }), []);
  assert.match(checkModifier({ id: 'a', name: 'a', fight: { weapon: 'axe' } })[0], /spear, pistol/);
  assert.deepEqual(describeChanges(ITEMS[1]), ['武器 长矛（双手）', '跑速 ×0.95', '跑动转向 ×0.85', '站着转身 ×0.85'], 'a weapon says how it moves you');
  assert.deepEqual(describeChanges(ITEMS[2]), ['武器 燧发手枪（双手）', '伤害 ×1.1']);
});

test('the start gear is worn, and swapping it from the bag changes the weapon in the fight', () => {
  const sc = makeScene(R, level(8), { combat: true });
  assert.equal(sc.world.state.equip.weapon, 'cutlass', 'worn from the start');
  assert.equal(sc.cb.weapon, 'cutlass');
  assert.ok(sc.world.equip.put('spear'));
  assert.equal(sc.cb.weapon, 'spear');
  assert.equal(sc.world.bag.count('cutlass'), 1, 'the cutlass went back into the bag, not lost');
  assert.ok(sc.world.equip.off('weapon'));
  assert.equal(sc.cb.weapon, 'fists', 'nothing worn: bare fists, not a blade');
});

test('the defending player closes before cutting, and a running spear thrust still carries speed', () => {
  for (const weapon of ['cutlass', 'spear']) {
    const sc = makeScene(R, level(6), { combat: true });
    if (weapon === 'spear') assert.ok(sc.world.equip.put('spear'));
    const input = defender(sc, [], { fight: true });
    if (weapon === 'cutlass') assert.equal(input(0).attack, false);
    let z, during;
    const tr = run(sc, 1.6, (t, ch) => {
      if (sc.cb.hero.act?.kind === 'swing') {
        z ??= ch.feet[2];
        during = ch.feet[2] - z;
      }
      return weapon === 'cutlass' ? input(t) : { move: [0, 1], attack: t > 0.6 && t < 0.65 };
    });
    assert.ok(hit(tr));
    if (weapon === 'cutlass') assert.ok(z > 3 && Math.abs(during) < 0.001);
    else assert.ok(during > 0.5);
  }
});

test('a spear reaches a foe at 2.8 m that a cutlass cannot', () => {
  const a = makeScene(R, level(2.8 + 0.3), { combat: true });
  a.cb.C.softAim = 0;
  const cut = strike(a);
  const b = makeScene(R, level(2.8 + 0.3), { combat: true });
  b.world.equip.put('spear');
  const sp = strike(b);
  assert.ok(!hit(cut), 'the cutlass swings short');
  assert.ok(hit(sp), 'the spear lands');
  assert.ok(dummy(b).hp < dummy(b).hpMax);
});

// SC.16: the spear thrusts. Every blow of it is a thrust (no blade clip, no slash), and a thrust hits along its line:
// a foe beside the line, though inside the fan a slash would sweep, is missed; the same foe in line is hit
test('every spear blow is a thrust: no slash, no clip borrowed from the blade', () => {
  const S = WEAPONS.spear;
  for (const [name, b] of [...S.combo.map((b, i) => [`第 ${i + 1} 下`, b]), ['重击', S.heavy], ['冲刺', S.dash], ['空中', S.air]]) {
    assert.equal(b.form, 'thrust', `${name} is a thrust`);
    assert.equal(b.swing, 'thrust', `${name} does not sweep`);
    assert.equal(b.anim, undefined, `${name} plays no blade clip`);
  }
  assert.ok(S.heavy.lift > 0, 'the heavy one lifts (挑)');
  assert.ok(S.air.pitch < -30, 'from the air it stabs down');
});

test('a spear thrust hits along its line: a foe 1.1 m beside it at 3 m is missed, the same foe in line is hit', () => {
  const side = makeScene(R, { ...level(0), pieces: [level(0).pieces[0], { kind: 'foe', id: 'd', type: 'dummy', at: [1.1, 0, 3], yaw: 180 }] }, { combat: true });
  side.cb.C.softAim = 0; // no turning toward it: the thrust goes straight ahead
  side.world.equip.put('spear');
  assert.ok(Math.atan2(1.1, 3) * 180 / Math.PI < WEAPONS.spear.arc / 2, 'inside the fan a slash of the same reach would sweep');
  assert.ok(!hit(strike(side)), 'beside the line: missed');
  const inLine = makeScene(R, { ...level(0), pieces: [level(0).pieces[0], { kind: 'foe', id: 'd', type: 'dummy', at: [0, 0, 3.15], yaw: 180 }] }, { combat: true });
  inLine.cb.C.softAim = 0;
  inLine.world.equip.put('spear');
  assert.ok(hit(strike(inLine)), 'in line: hit');
  // with the soft aim on (as played), the hero turns to the foe beside and the thrust lands
  const aimed = makeScene(R, { ...level(0), pieces: [level(0).pieces[0], { kind: 'foe', id: 'd', type: 'dummy', at: [1.1, 0, 3], yaw: 180 }] }, { combat: true });
  aimed.world.equip.put('spear');
  assert.ok(hit(strike(aimed)), 'turned toward it: hit');
});

// SU.61 (the user 12-23: only what shoots is aimed): the other hand's button held raises the gun, the feet slow, the
// crosshair's line (input.aim: the view's ray) followed; attack fires there. It stays up while held and reloads by
// itself, seen; meanwhile a press only clicks. Not raised, attack is a blow with the fist.
const rayAt = (sc) => { const H = sc.cb.hero; const d = dummy(sc); return () => {
  // from behind the hero's right shoulder through the foe's chest
  const from = [H.ch.feet[0] - 0.6, H.ch.feet[1] + 1.8, H.ch.feet[2] - 2.6]; const to = [d.ch.feet[0], d.ch.feet[1] + 1.2, d.ch.feet[2]];
  return { from, dir: to.map((v, i) => v - from[i]) };
}; };
const fired = (tr) => tr.some((s) => s.events.some((e) => e.type === 'shoot' && e.ball));
const landed = (tr) => tr.some((s) => s.events.some((e) => e.type === 'arrowHit' && e.to === 'd'));
/** Raised for `dur` seconds, attack pressed at `at`; more input by `more`. */
const raised = (sc, at = 0.35, dur = 1, more = () => ({})) => { const ray = rayAt(sc); return run(sc, dur, (t) => ({ guard: true, attack: t >= at && t < at + 0.05, aim: ray(), ...more(t) })); };

test('a pistol: the aim button only raises it (no shot, no blow, the crosshair on); let go, it comes down; attack alone is a fist', () => {
  for (const dz of [1.4, 9]) {
    const sc = makeScene(R, level(dz), { combat: true });
    sc.world.equip.put('pistol');
    const hp0 = dummy(sc).hp; const ray = rayAt(sc);
    const tr = run(sc, 2.6, () => ({ guard: true, aim: ray() }));
    assert.ok(!tr.some((s) => s.events.some((e) => ['shoot', 'swing', 'hit', 'dry'].includes(e.type))), `${dz} m: raised, nothing fired`);
    assert.equal(dummy(sc).hp, hp0);
    assert.equal(sc.cb.readout().aiming, true, 'up: the crosshair on');
    run(sc, 0.1, () => ({ aim: ray() }));
    assert.equal(sc.cb.readout().aiming, false, 'let go, it comes down');
    const bare = strike(sc);
    assert.ok(!fired(bare), 'attack alone fires nothing');
    assert.equal(hit(bare), dz < 2, `${dz} m: the fist`);
  }
});

test('a pistol, raised and pressed: the ball lands 9 m off; it stays up and reloads, seen; a press meanwhile clicks; reloaded it shoots again', () => {
  const sc = makeScene(R, level(9), { combat: true });
  sc.world.equip.put('pistol');
  const quick = raised(sc, 0.05, 0.12);
  assert.ok(!fired(quick), 'not yet up: a press too soon does not fire');
  run(sc, 0.5);
  const tr = raised(sc);
  assert.ok(fired(tr), 'it fired'); assert.ok(landed(tr), 'the ball landed');
  assert.ok(dummy(sc).hp <= dummy(sc).hpMax - 6, `a ball hits hard: ${dummy(sc).hpMax - dummy(sc).hp}`);
  assert.ok(sc.cb.hero.reloadT > 0, 'reloading');
  assert.equal(sc.cb.readout().aiming, true, 'still up after the shot');
  assert.equal(sc.ch.anim.fight?.pose, 'reload', 'the reload is seen');
  const hp0 = dummy(sc).hp; const ray = rayAt(sc);
  const empty = run(sc, 0.3, (t) => ({ guard: true, attack: t < 0.05, aim: ray() }));
  assert.ok(!fired(empty) && empty.some((s) => s.events.some((e) => e.type === 'dry')), 'empty: it clicks, no ball');
  assert.equal(dummy(sc).hp, hp0);
  run(sc, 1.5, () => ({ guard: true, aim: ray() }));
  assert.equal(sc.cb.hero.reloadT, 0, 'reloaded');
  assert.equal(sc.cb.readout().aiming, true, 'still up: one press now fires');
  assert.ok(fired(run(sc, 0.3, (t) => ({ guard: true, attack: t < 0.05, aim: ray() }))), 'reloaded: it shoots again');
});

test('the pistol has no blade work: one aimed shot, no heavy, running or air blow; its body is the library\'s pistol clips', () => {
  const M = WEAPONS.pistol;
  assert.equal(M.combo.length, 1); assert.ok(M.combo[0].shot); assert.equal(M.combo[0].form, 'pistol');
  for (const k of ['heavy', 'dash', 'air', 'throw']) assert.equal(M[k], undefined, `no ${k}`);
  assert.ok(M.aim && M.reload > 0);
});

test('a pistol up: slow on the feet, the crosshair on a foe 25 m off to one side, a press and the ball hits it', () => {
  const far = { ...level(0), pieces: [level(0).pieces[0], { kind: 'foe', id: 'd', type: 'dummy', at: [10, 0, 23], yaw: 180 }] };
  const sc = makeScene(R, far, { combat: true });
  sc.world.equip.put('pistol');
  const H = sc.cb.hero; const ray = rayAt(sc);
  let top = 0; let on = null;
  const held = run(sc, 0.9, (t) => {
    if (t > 0.5) { top = Math.max(top, Math.hypot(H.ch.vel[0], H.ch.vel[2])); on = sc.cb.readout().aimOn ?? on; }
    return { guard: true, move: [0, 1], aim: ray() };
  });
  assert.equal(on, 'd', 'the crosshair is on the foe');
  assert.ok(top <= WEAPONS.pistol.aim.speed + 0.15, `slow on the feet: ${top.toFixed(2)} m/s`);
  assert.ok(!fired(held), 'up, not fired yet');
  const go = run(sc, 1.2, (t) => ({ guard: true, attack: t < 0.05, aim: ray() }));
  assert.ok(fired(go), 'pressed: it fires'); assert.ok(landed(go), 'the ball lands where the crosshair was');
});

test('a pistol from a crouch: it stays crouched, up and fired, and the ball lands', () => {
  const sc = makeScene(R, level(9), { combat: true });
  sc.world.equip.put('pistol');
  run(sc, 0.4, () => ({ crouch: true }));
  let low = true;
  const tr = raised(sc, 0.35, 1, () => ({ crouch: true }));
  run(sc, 0.2, () => ({ crouch: true }));
  low = sc.ch.anim.pose.startsWith('crouch');
  assert.ok(fired(tr) && landed(tr), 'fired from the crouch, and it hit');
  assert.ok(low, `still crouched (${sc.ch.anim.pose})`);
});

test('a pistol in the air: raised mid-jump, time slows while it is up (no limit), the ball lands; the hook\'s aim is the same rule', () => {
  assert.equal(timeScaleOf({ aiming: true, mode: 'air' }), AIR_AIM_SLOW);
  assert.equal(timeScaleOf({ aiming: true, mode: 'ground' }), 1, 'on the ground: no slowing');
  assert.equal(timeScaleOf({ aiming: false, mode: 'air' }), 1, 'not aiming: no slowing');
  const sc = makeScene(R, { ...level(9), pieces: [level(9).pieces[0], { kind: 'foe', id: 'd', type: 'dummy', at: [0, 1.5, 9], yaw: 180 }] }, { combat: true });
  sc.world.equip.put('pistol');
  const ray = rayAt(sc); let slowed = false;
  const tr = run(sc, 1, (t) => {
    if (sc.ch.mode === 'air' && timeScaleOf({ aiming: sc.cb.readout().aiming, mode: sc.ch.mode }) < 1) slowed = true;
    return { jump: t < 0.1, guard: t > 0.1, attack: t > 0.4 && t < 0.45, aim: ray() };
  });
  assert.ok(slowed, 'up in the air: time slows');
  assert.ok(fired(tr), 'it fired in the air');
});

test('对准 locks on a foe, with a blade and with the pistol', () => {
  const sc = makeScene(R, level(5), { combat: true });
  run(sc, 0.1, (t) => ({ lock: t < 0.05 }));
  assert.equal(sc.cb.readout().lock, 'd', 'the cutlass: locked');
  run(sc, 0.1, (t) => ({ lock: t < 0.05 }));
  sc.world.equip.put('pistol');
  run(sc, 0.1, (t) => ({ lock: t < 0.05 }));
  assert.equal(sc.cb.readout().lock, 'd', 'the pistol: locked too');
});

test('the musketeer\'s body is the pistol clips: raised and aimed, the shot, then the reload', () => {
  const sc = makeScene(R, { ...level(0), pieces: [level(0).pieces[0], { kind: 'foe', id: 'm', type: 'musketeer', at: [0, 0, 10], yaw: 180 }] }, { combat: true });
  const m = sc.cb.foes[0]; const seen = new Set();
  run(sc, 6, () => { const f = m.ch.anim.fight; if (f?.form === 'pistol') seen.add(f.pose); return {}; });
  assert.deepEqual([...seen].sort(), ['aim', 'reload', 'swing'], `seen: ${[...seen]}`);
});

test('the spear\'s heavy thrust throws a guard into the air', () => {
  const sc = makeScene(R, { ...level(0), pieces: [level(0).pieces[0], { kind: 'foe', id: 'b', type: 'brute', at: [0, 0, 3.4], yaw: 180 }] }, { combat: true });
  sc.world.equip.put('spear');
  const b = sc.cb.foes[0];
  let top = 0;
  const tr = run(sc, 2.5, (t) => { top = Math.max(top, b.ch.feet[1]); return { attack: t < 0.8 }; });
  assert.ok(tr.some((s) => s.events.some((e) => e.type === 'launch' && e.to === 'b')), 'launched');
  assert.ok(top > 1.5, `up in the air: ${top.toFixed(2)} m`);
});

test('a relic worn stays worn after the page loads again (it is in the save)', () => {
  const items = [...ITEMS, { id: 'relic', name: '旧钩', kind: 'gear', slot: 'charm', fight: { dmgMul: 'x1.25' } }];
  const spec = { ...level(8), items, start: { bag: [{ item: 'relic', n: 1 }], equip: { weapon: 'spear' } } };
  const a = makeScene(R, spec, { combat: true });
  a.world.equip.put('relic');
  const saved = JSON.parse(JSON.stringify(a.world.state));
  const b = makeScene(R, spec, { combat: true, meta: saved });
  assert.equal(b.world.state.equip.charm, 'relic');
  assert.equal(b.cb.hero.dmgMul, 1.25);
  assert.equal(b.cb.weapon, 'spear');
});

test('a set worn whole: the cutlass and the jacket together give the pirate set\'s own bonus; one off, it is gone', async () => {
  const fs = await import('node:fs');
  const HARBOR = JSON.parse(fs.readFileSync(new URL('../src/act/levels/harbor.json', import.meta.url)));
  const sc = makeScene(R, HARBOR, { combat: true });
  const H = sc.cb.hero; const st0 = H.staminaMax; const dm0 = H.dmgMul;
  const on = []; sc.world.on('setOn', (e) => on.push(e.set));
  sc.world.bag.give('jacket', 1);
  assert.ok(sc.world.equip.put('jacket'));
  assert.deepEqual(on, ['pirate']);
  assert.deepEqual(sc.world.equip.sets(), ['pirate']);
  assert.equal(H.staminaMax, st0 + 20);
  assert.ok(Math.abs(H.dmgMul - dm0 * 1.1) < 1e-9);
  sc.world.bag.give('pistol', 1);
  assert.ok(sc.world.equip.put('pistol'));
  assert.deepEqual(sc.world.equip.sets(), []);
  assert.equal(H.staminaMax, st0);
});

// SC.7: a weapon that can be thrown (WEAPONS.spear.throw) is thrown by a held attack let go at a foe out of the
// heavy blow's reach; it leaves the hand, lies where it lands, and goes back in the hand when picked up
test('a spear held and let go at a foe 8 m off is thrown: it hits, leaves the hand, and is picked up again into the hand', () => {
  const sc = makeScene(R, level(8), { combat: true });
  sc.world.equip.put('spear');
  const hp0 = dummy(sc).hp;
  const tr = run(sc, 1.5, (t) => ({ attack: t < 0.6 }));
  const ev = tr.flatMap((s) => s.events);
  assert.ok(ev.some((e) => e.type === 'throw' && e.weapon === 'spear'), 'thrown');
  assert.ok(ev.some((e) => e.type === 'arrowHit' && e.to === 'd'), 'it hit the dummy');
  assert.ok(dummy(sc).hp <= hp0 - 7, `a throw hits hard: ${hp0 - dummy(sc).hp}`);
  assert.equal(sc.cb.weapon, 'fists', 'bare-handed now: fists');
  assert.equal(sc.world.state.equip.weapon, null, 'the slot is empty');
  assert.equal(sc.world.bag.count('spear'), 0, 'not in the bag either');
  const landed = tr.flatMap((s) => s.mods || []).find((e) => e.type === 'landed');
  assert.ok(landed, 'it lies somewhere');
  // walk up to the dummy, where it fell: it goes back in the hand
  run(sc, 4, (t, ch) => ({ move: 7 - ch.feet[2] > 0.2 ? [0, 1] : [0, 0] }));
  assert.equal(sc.cb.weapon, 'spear', 'picked up: back in the hand');
  assert.equal(sc.world.state.equip.weapon, 'spear');
});

test('with nobody about a held spear is raised to be thrown, flies at the crosshair, sticks there, and is fetched back', () => {
  const sc = makeScene(R, level(30), { combat: true });
  try {
    sc.world.equip.put('spear');
    // the view looks to the right of where the hero stands facing, at the ground some way off
    const from = [0, 3, -4], spot = [-7, 0, 9], d = spot.map((v, i) => v - from[i]), l = Math.hypot(...d);
    const aim = { from, dir: d.map((v) => v / l) };
    let raised = false;
    const tr = run(sc, 2.2, (t) => { raised ||= !!sc.cb.readout().raised; return { attack: t < 0.9, aim }; });
    assert.ok(raised, 'held up first, with the crosshair shown');
    assert.ok(tr.some((s) => s.events.some((e) => e.type === 'throw')), 'thrown with no foe there');
    const at = tr.flatMap((s) => s.events).find((e) => e.type === 'thrownLanded')?.at;
    assert.ok(at && Math.hypot(at[0] - spot[0], at[2] - spot[2]) < 1, `it came down at ${at}, not ${spot}`);
    assert.equal(sc.cb.weapon, 'fists');
    const things = sc.mods.find((m) => m.id === 'things');
    assert.deepEqual([things.guide().at, things.readout().flung], [at, ['spear']], 'the way to it is shown');
    run(sc, 5, (t, ch) => { const x = at[0] - ch.feet[0], z = at[2] - ch.feet[2], n = Math.hypot(x, z); return { move: n > .3 ? [x / n, z / n] : [0, 0] }; });
    assert.equal(sc.cb.weapon, 'spear', 'back in the hand');
    assert.ok(!things.guide());
  } finally { sc.cb.nav.dispose(); sc.phys.world.free(); }
});

test('a spear that strikes a wall above the head lies at its foot, in reach', () => {
  const spec = level(30); spec.pieces.push({ kind: 'box', at: [0, 3, 8], size: [8, 6, 1] });
  const sc = makeScene(R, spec, { combat: true });
  try {
    sc.world.equip.put('spear');
    const from = [0, 2, -4], d = [0, 2.6, 11.5], l = Math.hypot(...d);
    const tr = run(sc, 1.6, (t) => ({ attack: t < 0.8, aim: { from, dir: d.map((v) => v / l) } }));
    const at = tr.flatMap((s) => s.events).find((e) => e.type === 'thrownLanded')?.at;
    assert.ok(at && at[1] < .3 && at[2] < 7.4, `on the floor before the wall: ${at}`);
  } finally { sc.cb.nav.dispose(); sc.phys.world.free(); }
});

test('near a foe, the same held attack with a spear is still the heavy thrust, not a throw', () => {
  const sc = makeScene(R, level(3), { combat: true });
  sc.world.equip.put('spear');
  const tr = run(sc, 1.5, (t) => ({ attack: t < 0.6 }));
  assert.ok(!tr.some((s) => s.events.some((e) => e.type === 'throw')), 'not thrown');
  assert.equal(sc.cb.weapon, 'spear');
});

test('a weapon with no throw (the cutlass) never throws, far foe or not', () => {
  const sc = makeScene(R, level(8), { combat: true });
  const tr = run(sc, 1.5, (t) => ({ attack: t < 0.6 }));
  assert.ok(!tr.some((s) => s.events.some((e) => e.type === 'throw')));
  assert.equal(sc.cb.weapon, 'cutlass');
});

// SC.8: a weapon's feel is data on it (WEAPONS feel): how it moves the hero while held, how long a hit holds
test('a weapon\'s feel: the spear slows the hero while held, back to the base when put away; a heavier weapon holds a hit longer', () => {
  const sc = makeScene(R, level(8), { combat: true });
  sc.world.equip.off('weapon');
  const run0 = sc.ch.T.run; const turn0 = sc.ch.T.turnRun;
  sc.world.equip.put('spear');
  assert.ok(Math.abs(sc.ch.T.run - run0 * 0.95) < 1e-9 && sc.ch.T.turnRun < turn0, 'the spear: slower, turns wider');
  sc.world.equip.put('pistol');
  assert.ok(Math.abs(sc.ch.T.run - run0) < 1e-9 && Math.abs(sc.ch.T.turnRun - turn0) < 1e-9, 'the pistol: light on the feet, the spear\'s feel gone');
  sc.world.equip.off('weapon');
  assert.equal(sc.ch.T.run, run0, 'bare: the base back');
  // the pause on a hit: the spear (it bites) against the cutlass (light); the pistol has no blow of its own
  const pause = (id) => {
    const s2 = makeScene(R, level(1.6), { combat: true }); if (id !== 'cutlass') s2.world.equip.put(id);
    let top = 0; run(s2, 0.8, (t) => { top = Math.max(top, s2.cb.hero.freeze); return { attack: t < 0.05 }; });
    return top;
  };
  assert.ok(WEAPONS.cutlass.combo.every((b, i) => b.windup < WEAPONS.blade.combo[i].windup), 'the cutlass swings quicker than the plain blade');
  assert.ok(pause('spear') > pause('cutlass') * 1.3, `spear ${pause('spear')} cutlass ${pause('cutlass')}`);
});

test('held up it stays up however long, the crosshair moved to a second target, then a single press fires', () => {
  const sc = makeScene(R, level(9), { combat:true });
  try {
    sc.world.equip.put('pistol');
    const ray = rayAt(sc);
    run(sc, 2.6, t => {
      const aim = ray();
      aim.dir[0] += Math.max(0,1.9-Math.max(1.65,t))*12;
      return {guard:true,aim};
    });
    assert.ok(sc.cb.readout().aiming,'held, it stays up');
    const tr=run(sc,.7,t=>({guard:true,attack:t<.05,aim:ray()}));
    assert.ok(fired(tr) && landed(tr));
  } finally { sc.cb.nav.dispose(); sc.phys.world.free(); }
});

test('普通瞄准射击都受远程护盾阻挡，换成短铳也不能绕开', t=>{
  const sc=makeScene(R,level(9),{combat:true});
  t.after(()=>{sc.cb.nav.dispose();sc.phys.world.free();});
  sc.world.equip.put('pistol');
  const foe=dummy(sc), hp=foe.hp;
  foe.arrowWard='挡远程';
  const tr=raised(sc);
  assert.ok(fired(tr) && landed(tr));
  assert.equal(foe.hp,hp);
  assert.equal(foe.arrowWard,'挡远程');
  assert.ok(tr.some(s=>s.events.some(e=>e.type==='bounced' && e.to===foe.id)));
});

// ---- SU.61: the bow, the staff, the shield, and how many hands a thing takes ----
const KIT = [
  ...ITEMS,
  { id: 'bow', name: '猎弓', kind: 'gear', slot: 'weapon', fight: { weapon: 'bow' } },
  { id: 'staff', name: '法杖', kind: 'gear', slot: 'weapon', fight: { weapon: 'staff' } },
  { id: 'board', name: '木盾', kind: 'gear', slot: 'off', fight: { shield: 'wood' } },
];
const armed = (t, id, dz = 12, foes = [{ kind: 'foe', id: 'd', type: 'dummy', at: [0, 0, dz], yaw: 180 }], more = []) => {
  const ground = { ...level(0).pieces[0], size: [160, 1, 160] };
  const sc = makeScene(R, { ...level(0), items: KIT, start: { bag: ['bow', 'staff', 'spear', 'board'].map((item) => ({ item, n: 1 })), equip: { weapon: 'cutlass' } }, pieces: [ground, ...foes, ...more] }, { combat: true });
  t.after(() => { sc.cb.nav.dispose(); sc.phys.world.free(); });
  if (id !== 'cutlass') assert.ok(sc.world.equip.put(id));
  run(sc, 0.1);
  return sc;
};
const of = (tr, type) => tr.flatMap((s) => s.events).filter((e) => e.type === type);

test('the bow: how long it is drawn is how fast and how hard it flies; hardly drawn, it is only lowered', (t) => {
  const far = {}, dmg = {};
  for (const pull of [0.3, 0.6, 1]) {
    const open = armed(t, 'bow', 60);
    const flat = [0, open.ch.T.height * 0.8, 30]; // level with the hand: no lead for the fall
    const tr = [];
    const H = open.cb.hero;
    for (let i = 0; i < 400 && !of(tr, 'arrowStuck').length; i++) {
      const up = H.act?.kind === 'aim' && H.act.t >= open.cb.C.aimRaise;
      const loosed = of(tr, 'shoot').length > 0;
      tr.push(...run(open, 1 / 60, () => ({ aim: { from: [0, flat[1], 0], dir: [0, 0, 1] }, guard: !loosed, attack: up && !loosed && (H.act.draw || 0) < WEAPONS.bow.draw * pull })));
    }
    far[pull] = of(tr, 'arrowStuck')[0].at[2];
    const near = armed(t, 'bow', 8); shoot(near, dummy(near), { pull }); dmg[pull] = dummy(near).hpMax - dummy(near).hp;
  }
  assert.ok(far[0.3] < far[0.6] - 3 && far[0.6] < far[1] - 5, JSON.stringify(far));
  assert.ok(far[1] < 40, `level, even the full draw comes to the ground: ${far[1]}`);
  assert.ok(dmg[0.3] < dmg[0.6] && dmg[0.6] < dmg[1] && dmg[1] === WEAPONS.bow.combo[0].shot.dmg, JSON.stringify(dmg));
  const slack = armed(t, 'bow', 8);
  const tr = run(slack, 1, (u) => ({ guard: u < 0.6, attack: u > 0.4 && u < 0.45 }));
  assert.equal(of(tr, 'shoot').length, 0); assert.equal(slack.cb.hero.act, null);
});

test('the crosshair on a far foe lands short; held above it, it lands: nothing corrects the fall', (t) => {
  const straight = armed(t, 'bow', 45);
  const f = dummy(straight); const H = straight.cb.hero;
  const tr = [];
  for (let i = 0; i < 260; i++) {
    const p = H.ch.feet; const from = [p[0], p[1] + H.ch.T.height * 0.8, p[2]]; const to = [f.ch.feet[0], f.ch.feet[1] + 0.9, f.ch.feet[2]];
    const loosed = of(tr, 'shoot').length > 0;
    tr.push(...run(straight, 1 / 60, () => ({ aim: { from, dir: to.map((v, k) => v - from[k]) }, guard: !loosed, attack: !loosed && H.act?.kind === 'aim' && H.act.t > 0.2 && (H.act.draw || 0) < WEAPONS.bow.draw })));
  }
  assert.equal(f.hp, f.hpMax); assert.ok(of(tr, 'arrowStuck')[0].at[2] < 40);
  const held = armed(t, 'bow', 45);
  shoot(held, dummy(held), { after: 1.6 });
  assert.equal(dummy(held).hp, dummy(held).hpMax - 5);
});

test('an arrow that hits an archer does not take the drawn string out of the fingers', (t) => {
  const sc = armed(t, 'bow', 0, [{ kind: 'foe', id: 'm', type: 'musketeer', at: [0, 0, 12], yaw: 180 }]);
  let drawn = 0, hurt = 0;
  for (let i = 0; i < 420 && !hurt; i++) {
    const H = sc.cb.hero; const [q] = run(sc, 1 / 60, () => ({ guard: true, attack: true }));
    if (q.events.some((e) => e.type === 'hit' && e.to === 'hero')) { hurt++; drawn = H.act?.kind === 'aim' ? H.act.draw : -1; }
  }
  assert.ok(hurt && drawn > 0, `hurt ${hurt}, drawn ${drawn}`);
});

test('the bow not raised is a fist; it cannot guard, and the shield goes to the back with it, the staff and the spear', (t) => {
  const sc = armed(t, 'bow', 1.3);
  assert.ok(sc.world.equip.put('board')); run(sc, 0.05);
  const H = sc.cb.hero;
  assert.ok(!H.shield && H.slung, 'both hands taken: slung');
  assert.ok(hit(strike(sc)), 'the fist'); assert.ok(dummy(sc).hpMax - dummy(sc).hp < 3);
  run(sc, 0.4, () => ({ guard: true })); assert.equal(H.guard, false);
  for (const id of ['staff', 'spear']) { assert.ok(sc.world.equip.put(id)); run(sc, 0.05); assert.ok(!H.shield && H.slung, id); }
  assert.ok(sc.world.equip.put('cutlass')); run(sc, 0.05);
  assert.ok(H.shield && !H.slung, 'one hand free: on the arm');
  assert.ok(sc.world.equip.off('off')); run(sc, 0.05);
  assert.ok(!H.shield && !H.slung);
});

test('the shield stops what the blade cannot: an arrow from the front, for a little stamina; from behind it does not', (t) => {
  const took = (board, yaw) => {
    const sc = armed(t, 'cutlass', 0, [{ kind: 'foe', id: 'm', type: 'musketeer', at: [0, 0, 10], yaw: 180 }]);
    if (board) assert.ok(sc.world.equip.put('board'));
    const H = sc.cb.hero; H.ch.yaw = yaw; const hp = H.hp; const wind = H.stamina; let low = wind; let blocks = 0;
    for (let i = 0; i < 420; i++) {
      const [q] = run(sc, 1 / 60, () => ({ guard: true }));
      low = Math.min(low, H.stamina); blocks += q.events.filter((e) => e.type === 'block' && e.board && e.arrow).length;
      if (blocks || H.hp < hp) break;
    }
    return { lost: hp - H.hp, blocks, spent: wind - low };
  };
  const up = took(true, 0); assert.equal(up.lost, 0); assert.equal(up.blocks, 1); assert.ok(up.spent > 0 && up.spent < 60, JSON.stringify(up));
  assert.ok(took(false, 0).lost > 0, 'a blade alone does not stop it');
  assert.ok(took(true, Math.PI).lost > 0, 'nor does a shield turned away');
});

test('the staff needs no aiming: attack looses it at once, at whoever is ahead; held, it goes on', (t) => {
  const sc = armed(t, 'staff', 9);
  const one = run(sc, 0.5, (u) => ({ attack: u < 0.03 }));
  assert.equal(of(one, 'shoot').length, 1); assert.equal(sc.cb.readout().aiming, false);
  run(sc, 0.8); assert.ok(dummy(sc).hp < dummy(sc).hpMax, 'it found the one ahead');
  sc.cb.hero.stamina = sc.cb.hero.staminaMax;
  const many = run(sc, 2.2, () => ({ attack: true }));
  assert.ok(of(many, 'shoot').length >= 2, 'held: again and again'); assert.equal(of(many, 'swing').filter((e) => e.heavy).length, 0);
});
