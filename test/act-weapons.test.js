// Weapons (样板关 SP.10, docs/22; P3 "hero stronger, new gear"): gear with fight.weapon changes what the
// hero holds. A spear reaches a foe a blade does not; a musket's ball lands far off, then it reloads and
// strikes with its butt. Real blows on a real foe, through the bag and the equip slot.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { checkModifier, describeChanges } from '../src/act/modifiers.js';
import { WEAPONS } from '../src/act/combat.js';

await R.init();
const ITEMS = [
  { id: 'cutlass', name: '弯刀', kind: 'gear', slot: 'weapon', fight: { weapon: 'cutlass' } },
  { id: 'spear', name: '长矛', kind: 'gear', slot: 'weapon', fight: { weapon: 'spear' } },
  { id: 'musket', name: '火枪', kind: 'gear', slot: 'weapon', fight: { weapon: 'musket', dmgMul: 'x1.1' } },
];
const level = (dz) => ({
  name: 'yard', spawn: [0, 0, 0], items: ITEMS,
  start: { bag: [{ item: 'spear', n: 1 }, { item: 'musket', n: 1 }], equip: { weapon: 'cutlass' } },
  pieces: [{ kind: 'box', at: [0, -1, 0], size: [60, 1, 60] }, { kind: 'foe', id: 'd', type: 'dummy', at: [0, 0, dz], yaw: 180 }],
});
const dummy = (sc) => sc.cb.foes.find((f) => f.id === 'd');
const hit = (tr) => tr.some((s) => s.events.some((e) => e.type === 'hit' && e.to === 'd'));
const strike = (sc) => run(sc, 1, (t) => ({ attack: t < 0.05 }));

test('a weapon is a name in fight.weapon: known ones pass, others are named', () => {
  assert.deepEqual(checkModifier({ id: 'a', name: 'a', fight: { weapon: 'spear' } }), []);
  assert.match(checkModifier({ id: 'a', name: 'a', fight: { weapon: 'axe' } })[0], /spear, musket/);
  assert.deepEqual(describeChanges(ITEMS[2]), ['武器 火枪', '跑速 ×0.92', '冲刺速度 ×0.92', '伤害 ×1.1'], 'a weapon says how it moves you');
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

// SC.17: the musket shoots and reloads; nothing else. A tap fires from the hip; empty, a press fires nothing and
// strikes nothing (no butt); reloaded, it fires again. The reload is seen: the hero's pose is reloading meanwhile.
test('a musket ball lands 9 m off; then it reloads, seen, and a press meanwhile does nothing (no butt); reloaded it shoots again', () => {
  const sc = makeScene(R, level(9), { combat: true });
  sc.world.equip.put('musket');
  const tr = strike(sc);
  assert.ok(tr.some((s) => s.events.some((e) => e.type === 'shoot' && e.ball)), 'it fired');
  assert.ok(tr.some((s) => s.events.some((e) => e.type === 'arrowHit' && e.to === 'd')), 'the ball landed');
  const after = dummy(sc).hp;
  assert.ok(after <= dummy(sc).hpMax - 6, `a ball hits hard: ${dummy(sc).hpMax - after}`);
  assert.ok(sc.cb.hero.reloadT > 0, 'reloading');
  assert.equal(sc.ch.anim.fight?.pose, 'reload', 'the reload is seen');
  // a foe up close while it reloads: a press neither fires nor strikes
  const near = makeScene(R, level(1.4), { combat: true });
  near.world.equip.put('musket');
  near.cb.hero.reloadT = WEAPONS.musket.reload;
  const hp0 = dummy(near).hp;
  const empty = strike(near);
  assert.ok(!empty.some((s) => s.events.some((e) => e.type === 'shoot' || e.type === 'swing' || e.type === 'hit')), 'empty: no shot, no blow');
  assert.ok(empty.some((s) => s.events.some((e) => e.type === 'dry')), 'the empty gun clicks');
  assert.equal(dummy(near).hp, hp0);
  run(sc, 1.5);
  assert.equal(sc.cb.hero.reloadT, 0, 'reloaded');
  const again = strike(sc);
  assert.ok(again.some((s) => s.events.some((e) => e.type === 'shoot' && e.ball)), 'reloaded: it shoots again');
});

test('the musket has no blade work: one shot, aimed or from the hip, and no butt, heavy, running or air blow', () => {
  const M = WEAPONS.musket;
  assert.equal(M.combo.length, 1); assert.ok(M.combo[0].shot);
  for (const k of ['butt', 'heavy', 'dash', 'air']) assert.equal(M[k], undefined, `no ${k}`);
  assert.ok(M.aim && M.reload > 0);
  assert.ok(!JSON.stringify(M).includes('Sword_'), 'no sword clip');
});

// held, the gun is aimed: the crosshair's line (input.aim, the view's ray) is where the ball goes; a foe 25 m off to
// one side, out of the hip shot's reach, is hit only aimed; while aiming the feet are slow
test('the musket held is aimed: slow on the feet, the crosshair on a foe 25 m off, let go and the ball hits it; a tap does not reach it', () => {
  const far = { ...level(0), pieces: [level(0).pieces[0], { kind: 'foe', id: 'd', type: 'dummy', at: [10, 0, 23], yaw: 180 }] };
  const tap = makeScene(R, far, { combat: true });
  tap.world.equip.put('musket');
  assert.ok(!strike(tap).some((s) => s.events.some((e) => e.type === 'arrowHit' && e.to === 'd')), 'from the hip it does not reach');
  const sc = makeScene(R, far, { combat: true });
  sc.world.equip.put('musket');
  const H = sc.cb.hero; const d = dummy(sc);
  // the view's ray: from behind the hero's right shoulder through the foe's chest
  const ray = () => { const from = [H.ch.feet[0] + 0.6, H.ch.feet[1] + 1.8, H.ch.feet[2] - 2.6]; const to = [d.ch.feet[0], d.ch.feet[1] + 1.2, d.ch.feet[2]]; return { from, dir: to.map((v, i) => v - from[i]) }; };
  let top = 0; let aiming = false; let on = null;
  const held = run(sc, 0.9, (t) => {
    if (t > 0.5) { top = Math.max(top, Math.hypot(H.ch.vel[0], H.ch.vel[2])); const r = sc.cb.readout(); aiming ||= r.aiming; on = r.aimOn ?? on; }
    return { attack: true, attackPressed: t < 0.02, move: [0, 1], aim: ray() };
  });
  assert.ok(aiming, 'aimed'); assert.equal(on, 'd', 'the crosshair is on the foe');
  assert.ok(top <= WEAPONS.musket.aim.speed + 0.15, `slow on the feet: ${top.toFixed(2)} m/s`);
  assert.ok(!held.some((s) => s.events.some((e) => e.type === 'shoot')), 'held: not yet');
  const go = run(sc, 1.2, () => ({ attack: false, aim: ray() }));
  assert.ok(go.some((s) => s.events.some((e) => e.type === 'shoot' && e.ball)), 'let go: it fires');
  assert.ok(go.some((s) => s.events.some((e) => e.type === 'arrowHit' && e.to === 'd')), 'the ball lands where the crosshair was');
});

test('a loaded musket turns toward a foe 12 m off to one side and hits it', () => {
  const sc = makeScene(R, { ...level(0), pieces: [level(0).pieces[0], { kind: 'foe', id: 'd', type: 'dummy', at: [5, 0, 11], yaw: 180 }] }, { combat: true });
  sc.world.equip.put('musket');
  const tr = strike(sc);
  assert.ok(tr.some((s) => s.events.some((e) => e.type === 'arrowHit' && e.to === 'd')), 'soft aim found it');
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
  sc.world.bag.give('spear', 1);
  assert.ok(sc.world.equip.put('spear'));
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
test('a weapon\'s feel: the spear and the musket slow the hero while held, back to the base when put away; a heavier weapon holds a hit longer', () => {
  const sc = makeScene(R, level(8), { combat: true });
  sc.world.equip.off('weapon');
  const run0 = sc.ch.T.run; const turn0 = sc.ch.T.turnRun;
  sc.world.equip.put('spear');
  assert.ok(Math.abs(sc.ch.T.run - run0 * 0.95) < 1e-9 && sc.ch.T.turnRun < turn0, 'the spear: slower, turns wider');
  sc.world.equip.put('musket');
  assert.ok(Math.abs(sc.ch.T.run - run0 * 0.92) < 1e-9 && Math.abs(sc.ch.T.turnRun - turn0) < 1e-9, 'the musket: its own feel, the spear\'s gone');
  sc.world.equip.off('weapon');
  assert.equal(sc.ch.T.run, run0, 'bare: the base back');
  // the pause on a hit: the spear (it bites) against the cutlass (light); the musket has no blow of its own (SC.17)
  const pause = (id) => {
    const s2 = makeScene(R, level(1.6), { combat: true }); if (id !== 'cutlass') s2.world.equip.put(id);
    let top = 0; run(s2, 0.8, (t) => { top = Math.max(top, s2.cb.hero.freeze); return { attack: t < 0.05 }; });
    return top;
  };
  assert.ok(WEAPONS.cutlass.combo.every((b, i) => b.windup < WEAPONS.blade.combo[i].windup), 'the cutlass swings quicker than the plain blade');
  assert.ok(pause('spear') > pause('cutlass') * 1.3, `spear ${pause('spear')} cutlass ${pause('cutlass')}`);
});
