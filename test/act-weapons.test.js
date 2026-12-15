// Weapons (样板关 SP.10, docs/22; P3 "hero stronger, new gear"): gear with fight.weapon changes what the
// hero holds. A spear reaches a foe a blade does not; a flintlock pistol, aimed, puts a ball in a foe far off,
// then reloads. Real blows on a real foe, through the bag and the equip slot.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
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
  assert.deepEqual(describeChanges(ITEMS[1]), ['武器 长矛', '跑速 ×0.95', '跑动转向 ×0.85', '站着转身 ×0.85'], 'a weapon says how it moves you');
  assert.deepEqual(describeChanges(ITEMS[2]), ['武器 燧发手枪', '伤害 ×1.1']);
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

// SR.2 (the user 12-14: no button of its own for aiming): attack in two steps. The first press raises the gun,
// the feet slow, the crosshair's line (input.aim: the view's ray) followed; the second fires there. It stays up and
// reloads by itself, seen; meanwhile a press only clicks. Left up and not fired for a while, it comes down.
const rayAt = (sc) => { const H = sc.cb.hero; const d = dummy(sc); return () => {
  // from behind the hero's right shoulder through the foe's chest
  const from = [H.ch.feet[0] - 0.6, H.ch.feet[1] + 1.8, H.ch.feet[2] - 2.6]; const to = [d.ch.feet[0], d.ch.feet[1] + 1.2, d.ch.feet[2]];
  return { from, dir: to.map((v, i) => v - from[i]) };
}; };
const fired = (tr) => tr.some((s) => s.events.some((e) => e.type === 'shoot' && e.ball));
const landed = (tr) => tr.some((s) => s.events.some((e) => e.type === 'arrowHit' && e.to === 'd'));
/** Two presses of attack: one at the start (it comes up), one at `at` seconds (it fires); more input by `more`. */
const twoPress = (sc, at = 0.35, dur = 1, more = () => ({})) => { const ray = rayAt(sc); return run(sc, dur, (t) => ({ attack: t < 0.05 || (t >= at && t < at + 0.05), aim: ray(), ...more(t) })); };

test('a pistol: the first press only raises it (no shot, no blow, the crosshair on); left up 2 s unfired, it comes down', () => {
  for (const dz of [1.4, 9]) {
    const sc = makeScene(R, level(dz), { combat: true });
    sc.world.equip.put('pistol');
    const hp0 = dummy(sc).hp; const ray = rayAt(sc);
    const tr = run(sc, 0.6, (t) => ({ attack: t < 0.05, aim: ray() }));
    assert.ok(!tr.some((s) => s.events.some((e) => ['shoot', 'swing', 'hit', 'dry'].includes(e.type))), `${dz} m: one press, nothing fired`);
    assert.equal(dummy(sc).hp, hp0);
    assert.equal(sc.cb.readout().aiming, true, 'up: the crosshair on');
    run(sc, 2.2, () => ({ aim: ray() }));
    assert.equal(sc.cb.readout().aiming, false, 'left up, it comes down');
  }
});

test('a pistol, two presses: the ball lands 9 m off; it stays up and reloads, seen; a press meanwhile clicks; reloaded it shoots again', () => {
  const sc = makeScene(R, level(9), { combat: true });
  sc.world.equip.put('pistol');
  const quick = twoPress(sc, 0.08, 0.2);
  assert.ok(!fired(quick), 'not yet up: the second press too soon does not fire');
  run(sc, 2.5);
  const tr = twoPress(sc);
  assert.ok(fired(tr), 'it fired'); assert.ok(landed(tr), 'the ball landed');
  assert.ok(dummy(sc).hp <= dummy(sc).hpMax - 6, `a ball hits hard: ${dummy(sc).hpMax - dummy(sc).hp}`);
  assert.ok(sc.cb.hero.reloadT > 0, 'reloading');
  assert.equal(sc.cb.readout().aiming, true, 'still up after the shot');
  assert.equal(sc.ch.anim.fight?.pose, 'reload', 'the reload is seen');
  const hp0 = dummy(sc).hp; const ray = rayAt(sc);
  const empty = run(sc, 0.3, (t) => ({ attack: t < 0.05, aim: ray() }));
  assert.ok(!fired(empty) && empty.some((s) => s.events.some((e) => e.type === 'dry')), 'empty: it clicks, no ball');
  assert.equal(dummy(sc).hp, hp0);
  run(sc, 1.5, () => ({ aim: ray() }));
  assert.equal(sc.cb.hero.reloadT, 0, 'reloaded');
  assert.equal(sc.cb.readout().aiming, true, 'still up: one press now fires');
  assert.ok(fired(run(sc, 0.3, (t) => ({ attack: t < 0.05, aim: ray() }))), 'reloaded: it shoots again');
});

test('the pistol has no blade work: one aimed shot, no heavy, running or air blow; its body is the library\'s pistol clips', () => {
  const M = WEAPONS.pistol;
  assert.equal(M.combo.length, 1); assert.ok(M.combo[0].shot); assert.equal(M.combo[0].form, 'pistol');
  for (const k of ['heavy', 'dash', 'air', 'throw']) assert.equal(M[k], undefined, `no ${k}`);
  assert.ok(M.aim && M.reload > 0);
});

test('a pistol up: slow on the feet, the crosshair on a foe 25 m off to one side, the second press and the ball hits it', () => {
  const far = { ...level(0), pieces: [level(0).pieces[0], { kind: 'foe', id: 'd', type: 'dummy', at: [10, 0, 23], yaw: 180 }] };
  const sc = makeScene(R, far, { combat: true });
  sc.world.equip.put('pistol');
  const H = sc.cb.hero; const ray = rayAt(sc);
  let top = 0; let on = null;
  const held = run(sc, 0.9, (t) => {
    if (t > 0.5) { top = Math.max(top, Math.hypot(H.ch.vel[0], H.ch.vel[2])); on = sc.cb.readout().aimOn ?? on; }
    return { attack: t < 0.05, move: [0, 1], aim: ray() };
  });
  assert.equal(on, 'd', 'the crosshair is on the foe');
  assert.ok(top <= WEAPONS.pistol.aim.speed + 0.15, `slow on the feet: ${top.toFixed(2)} m/s`);
  assert.ok(!fired(held), 'up, not fired yet');
  const go = run(sc, 1.2, (t) => ({ attack: t < 0.05, aim: ray() }));
  assert.ok(fired(go), 'the second press: it fires'); assert.ok(landed(go), 'the ball lands where the crosshair was');
});

test('a pistol from a crouch: it stays crouched, up and fired, and the ball lands', () => {
  const sc = makeScene(R, level(9), { combat: true });
  sc.world.equip.put('pistol');
  run(sc, 0.4, () => ({ crouch: true }));
  let low = true;
  const tr = twoPress(sc, 0.35, 1, () => ({ crouch: true }));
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
    return { jump: t < 0.1, attack: (t > 0.1 && t < 0.15) || (t > 0.4 && t < 0.45), aim: ray() };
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
