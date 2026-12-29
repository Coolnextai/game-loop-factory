// Headless driving for tests and measurements: a level, its physics and a
// character, stepped at 60 Hz with scripted input.
import { createDynamics } from './dynamics.js';
import { buildLevel } from './level.js';
import { createPhysics } from './physics.js';
import { createAvatar } from './avatar.js';
import { createCombat } from './combat.js';
import { createMechs } from './mechs.js';
import { createMods, stepMods } from './mods/index.js';
import { createWorld, startMeta } from './world.js';
import { withParts } from './parts.js';
import { createModeState } from './modes.js';
import { createPlays } from './plays.js';
import { shotVelocity } from './ballistics.js';

export const DT = 1 / 60;

/**
 * A level with the hero in it; with combat, its foes too (sc.cb) and run() steps the fight; with
 * mechanisms in the level (doors, keys, crates...), sc.mx and run() steps them.
 */
export function makeScene(R, spec, { at, yaw = 0, view, tune, combat = false, combatTune, meta: given, phase, stage=0 } = {}) {
  if(spec.physics){
    const dynamics=createDynamics(R,spec.physics,stage);
    return {level:spec,dynamics,dispose:dynamics.dispose};
  }
  const meta = given || (spec.start ? startMeta(spec) : null);
  const ph = phase || (meta?.stats?.raid ? 'night' : null);
  const level = buildLevel(withParts(spec), { meta, phase: ph });
  const phys = createPhysics(R, level);
  const v = view ? level.views[view] : null;
  const { body: ch, follow } = createAvatar(phys, { pos: at || v?.at || level.spawn, yaw: at ? yaw * Math.PI / 180 : v ? v.yaw : level.spawnYaw, tune: { ...level.move, ...tune } });
  const cb = combat ? createCombat(phys, level, { hero: ch, tune: combatTune }) : null;
  const world = createWorld({ ...(meta ? { meta } : {}), start: spec.start, items: level.items, loot: level.loot, quests: level.quests, seed: level.seed, hero: ch, combat: cb, forge: level.homes?.forge, place: level.name, phase: level.phase });
  const mx = level.mechs.length || level.gives.length ? createMechs(phys, level, { hero: ch, combat: cb, world }) : null;
  if (cb && mx) cb.strikables = mx.strikables;
  const mods = createMods({ phys, level, hero: ch, combat: cb, mechs: mx, world });
  world.attach({ combat: cb, mechs: mx, mods });
  const modes = createModeState(level, mods, cb, world); // the ways of playing (modes.js): the body, from above…
  // the gameplays (plays.js, SB.5): read the modules for the win, the loss and the phase. Headless, the mode a phase
  // asks for is only noted (sc.plays.wanted): a scripted player drives the body (main.js goes there)
  const plays = createPlays(level, mods, modes);
  return { level, phys, ch, cb, mx, mods, world, modes, plays, follow, prev: { jump: false, crouch: false, attack: false, roll: false, lock: false, hook: false, talk: false, power: false, slow: false } };
}

/**
 * One shot as a player makes it: the other hand's button raises the weapon, attack held draws it to `pull` (0…1), let go
 * it flies. The crosshair is held on `to` (a place, or a body: its middle), above it by the arrow's own fall. Steps on
 * for `after` seconds once it is loosed. Returns the trace; without a shot in `patience` seconds it gives up.
 */
export function shoot(sc, to, { pull = 1, after = 0.8, patience = 5 } = {}) {
  const H = sc.cb.hero; const W = H.wpn; const s = W.combo[0].shot;
  const need = W.draw ? W.draw * pull : 0.01;
  const trace = [];
  const frame = (more) => {
    const p = H.ch.feet; const from = [p[0], p[1] + H.ch.T.height * 0.8, p[2]];
    const f = to.ch?.feet; const at = f ? [f[0], f[1] + (to.ch.T.hover || 0) + to.ch.T.height * 0.55, f[2]] : to;
    const dir = s.free ? shotVelocity(from, at, s.speed, s.grav || 0) : at.map((v, i) => v - from[i]);
    const [q] = run(sc, DT, () => ({ view: 'shoulder', camYaw: Math.atan2(dir[0], dir[2]), aim: { from, dir }, ...more }));
    trace.push(q);
    return q.events.some((e) => e.type === 'shoot' && e.by === H.id);
  };
  for (let i = 0; i < patience / DT; i++) {
    const a = H.act?.kind === 'aim' ? H.act : null;
    const up = !!a && a.t >= sc.cb.C.aimRaise && H.reloadT <= 0;
    if (frame({ guard: true, attack: up && (a.draw || 0) < need })) break;
  }
  for (let i = 0; i < after / DT; i++) frame({});
  return trace;
}

/**
 * Steps the scene for `seconds`; input(t, ch) returns { move: [x, z], jump, crouch, sprint, walk } and,
 * in a fight, attack, guard, roll, lock; for the modules, hook (held: aiming; let go: the shot) and
 * aimAt (the point the crosshair is on) or aim ({ from, dir }), talk (a press talks, or goes to the next line), power and slow (U / O, powers.js);
 * mode (a press: the next way of playing, modes.js) and point ({ mod, id }: a place pointed at from above). The presses are worked out here. Returns a trace.
 */
export function run(sc, seconds, input = () => ({})) {
  const trace = [];
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    if(sc.dynamics){
      const event=input(i*DT,sc.dynamics);
      for(const e of Array.isArray(event)?event:[event])sc.dynamics.input(e);
      trace.push({t:i*DT,events:sc.dynamics.advance(DT)});
      continue;
    }
    const given = input(i * DT, sc.ch);
    // the switch (modes.js): a press goes to the next mode; out of the body, the hero gets nothing of the input
    if (given.mode && !sc.prev.mode) sc.modes.next();
    const it = { move: [0, 0], jump: false, crouch: false, sprint: false, walk: false, ...sc.modes.body(given), point: sc.modes.battle?.delegated ? null : given.point || null };
    it.jumpPressed = it.jump && !sc.prev.jump; it.crouchPressed = it.crouch && !sc.prev.crouch;
    it.attackPressed = !!it.attackPressed || (!!it.attack && !sc.prev.attack); it.rollPressed = !!it.roll && !sc.prev.roll; it.lockPressed = !!it.lock && !sc.prev.lock;
    it.hookPressed = !!it.hook && !sc.prev.hook; it.hookHeld = !!it.hook; it.hookReleased = !it.hook && sc.prev.hook;
    it.talkPressed = !!it.talk && !sc.prev.talk;
    it.powerPressed = !!it.power && !sc.prev.power; it.slowPressed = !!it.slow && !sc.prev.slow;
    sc.prev = { mode: !!given.mode, jump: it.jump, crouch: it.crouch, attack: !!it.attack, roll: !!it.roll, lock: !!it.lock, hook: !!it.hook, talk: !!it.talk, power: !!it.power, slow: !!it.slow };
    sc.phys.step(DT);
    if (sc.cb) sc.cb.step(it, DT); else sc.ch.step(it, DT);
    if (sc.mx) sc.mx.step(DT);
    stepMods(sc.mods, DT, it);
    sc.modes.battle?.settle();
    sc.plays.step(); if (sc.plays.wantMode) sc.plays.wanted = sc.plays.wantMode;
    sc.world.step();
    trace.push({
      t: i * DT, mode: sc.ch.mode, pose: sc.ch.anim.pose, feet: [...sc.ch.feet], vel: [...sc.ch.vel],
      events: sc.cb ? sc.cb.events.map((e) => ({ ...e })) : undefined, mechs: sc.mx ? sc.mx.events.map((e) => ({ ...e })) : undefined,
      mods: sc.mods.length ? sc.mods.flatMap((m) => m.events.map((e) => ({ mod: m.id, ...e }))) : undefined,
      world: sc.world.events.length ? sc.world.events.map((e) => ({ ...e })) : undefined,
      plays: sc.plays.events.length ? sc.plays.events.map((e) => ({ ...e })) : undefined,
    });
  }
  return trace;
}
