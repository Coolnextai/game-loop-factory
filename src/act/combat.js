// Whitebox combat: the hero and the foes are fighters on one set of rules.
// Every fighter is a character from controller.js (so slopes, steps, gravity
// and walls are the same for all of them) with an act on top: a swing
// (windup -> active -> recover), a charge, a roll, a flinch, a stagger, a
// parried stun, down. While an act runs it drives the body through the
// controller's hooks (drive / face / speedCap); with no act the body moves as
// the input or the brain says.
//
// The hero: a light combo of three, hold to charge a heavy blow, a running
// slash (attack at a run: it carries the speed), a jump attack, a roll with
// invulnerable frames that carries the speed it starts with, a guard whose
// first moments parry, lock-on (flick left or right to the next foe), and
// soft aim (a swing turns toward the nearest foe in front). What the hero
// fights with is data: a main-hand weapon (WEAPONS: its blows, the clips they
// play, its reach and its guard) and an off hand (OFFHANDS: nothing, or a
// shield that guards wider, cheaper and against arrows, and charges at a run).
// The weapon is sheathed out of a fight: an attack draws it and strikes in one,
// the guard draws it, and a few calm seconds (or climbing, hanging, swimming)
// put it away. A weapon's guard does not stop arrows (they are dodged); a
// shield's does, from in front. Blows do not pass
// through walls, and a lunge stops at a ledge. Stamina pays for rolls, heavy
// blows and blocked hits; sprinting is free. The foes: a training
// dummy, a brute (slow, hard to interrupt), a skirmisher (quick, circles,
// two-hit combo, backs off), an archer (keeps its distance, shoots). At most
// two foes swing at the hero at once. A hit stops both fighters for a few
// hundredths of a second (hit-stop). A foe that cannot walk straight to the
// hero (a wall, a ledge too high for it) goes round by a way that fits its own
// body (nav.js); with no way there, it waits on the nearest floor it can reach.
//
// No rendering here, no randomness but a seeded one: the same inputs give the
// same fight, in Node and in the browser.
//
// cb.equip(main, off) changes the hero's weapon and off hand (not in the middle of an act).
//
// step(input, dt): input = the controller's intent (move, jump, ...) and
//   attack (held), attackPressed, guard (held), rollPressed, lockPressed, camYaw,
//   lockSwitch (-1 / 1: a flick to the foe on the left / right of the screen)
import { createCharacter } from './controller.js';
import { DEG } from './level.js';
import { createNav } from './nav.js';

export const COMBAT = {
  hp: 10, stamina: 100, regen: 45, rest: 0.6, // stamina back per second, after rest s without spending
  // a roll starts at rollSpeed, or rollBoost faster than the speed carried into it (along the
  // roll) if that is more, and eases to the carried speed (at least 0.35 of rollSpeed) by its
  // end: out of a run it comes out running
  rollCost: 20, rollTime: 0.42, rollSpeed: 8, rollBoost: 2.5, rollIFrom: 0.02, rollITo: 0.3,
  dashAt: 4.2, // faster than this on the ground, the first blow is the running slash
  drawTime: 0.06, sheatheAfter: 3, // the blade: drawing adds this to the first blow; put away after this calm
  heavyCost: 25, chargeAfter: 0.2, chargeMin: 0.35, chargeMax: 1.1, chargeSpeed: 1.2,
  // guard: raised within parryWindow s of a blow parries it (only if it was down guardRest s first);
  // otherwise a blocked blow costs guardCost stamina per point of damage; empty, the guard breaks
  parryWindow: 0.18, guardRest: 0.25, guardSpeed: 1.6, guardArc: 120, guardCost: 9,
  hurtTime: 0.32, staggerTime: 0.85, parriedTime: 1.1, breakTime: 1.0, blockTime: 0.18,
  knockTime: 0.35, // a knock-back dies away over this long
  hitstop: 0.06, heavyHitstop: 0.11, parryHitstop: 0.14,
  buffer: 0.25, // a press this early still counts
  softAim: 4.5, softArc: 75, lockRange: 16, lockKeep: 22,
  riposte: 2, // damage times this on a foe that is parried or staggered
  respawn: 2.6, foeVanish: 2.5, foeBack: 8, dummyUp: 1.5,
  foeWindup: 1, // the foes' windups (their warning) times this: below 1 they are quicker to read
};

// The main-hand weapons, by class (as in Skyrim: a class, not each weapon). Each: a light combo
// (tap), a heavy blow (hold), the running blow (attack at a run), the jump attack, the guard (what a
// block costs in stamina per point of damage, how wide it covers, whether it stops arrows) and the
// stance when a fight is on. Every blow names the clip it plays (anim; animFrom: where in it the
// blow starts): an animator's, so the body and the weapon move as one (the UAL's sword and fists,
// KayKit's one- and two-handed blows, figure.js), warped so its strike falls in the active window;
// hold: seconds the weapon is held at the top before the strike (the weight of it). hands: 2
// leaves no hand for a shield. model: what the figure holds (rig.js BARS; none: bare fists).
export const WEAPONS = {
  sword: {
    name: '单手剑', hands: 1, model: 'sword', reach: 2.1, arc: 110,
    combo: [
      { dmg: 2, knock: 3.5, poise: 1, windup: 0.18, active: 0.1, recover: 0.26, lunge: 2.6, swing: 'r2l', anim: 'Sword_Regular_A' },
      { dmg: 2, knock: 3.5, poise: 1, windup: 0.17, active: 0.1, recover: 0.28, lunge: 2.6, swing: 'l2r', anim: 'Sword_Regular_B' },
      { dmg: 3, knock: 6, poise: 2.5, windup: 0.32, active: 0.12, recover: 0.42, lunge: 3.2, swing: 'spin', anim: 'Sword_Regular_C' },
    ],
    // let go from the charge: the last of the raise over the head, then down
    heavy: { dmg: 5, knock: 9, poise: 5, windup: 0.14, active: 0.13, recover: 0.5, lunge: 4.2, swing: 'down', reach: 2.4, arc: 140, anim: 'KK_1H_Chop', animFrom: 0.42 },
    // at a run: the body keeps its speed through the blow (the combo goes on with its second)
    dash: { dmg: 3, knock: 6, poise: 2, windup: 0.14, active: 0.14, recover: 0.36, lunge: 0, swing: 'thrust', reach: 2.4, arc: 120, dash: true, anim: 'Sword_Dash' },
    // in the air: straight down, onto a foe below as well (the upper body of the jumping chop)
    air: { dmg: 3, knock: 5, poise: 2.5, windup: 0.14, active: 0.14, recover: 0.3, lunge: 0, swing: 'down', reach: 2.0, arc: 140, air: true, anim: 'KK_1H_JumpChop', animFrom: 0.5 },
    guard: { cost: 9, arc: 120, anim: 'Sword_Block', at: 0.45 },
    ready: { anim: 'Sword_Idle' },
  },
  // two-handed axe or hammer: slow and heavy, two big blows, a long reach, hard to stand up to; the
  // haft guards a little cheaper. KayKit's two-handed blows (both fists on the haft, figure.js); the
  // weight in the timing: the weapon held at the top of each rise, a long recovery
  hammer: {
    name: '双手斧锤', hands: 2, model: 'hammer', reach: 2.6, arc: 120,
    combo: [
      { dmg: 4, knock: 6, poise: 3, windup: 0.5, hold: 0.15, active: 0.12, recover: 0.6, lunge: 2.2, swing: 'spin', anim: 'KK_2H_Slice' },
      { dmg: 5, knock: 8, poise: 4, windup: 0.6, hold: 0.15, active: 0.13, recover: 0.7, lunge: 2.6, swing: 'down', anim: 'KK_2H_Chop', animFrom: 0.3 },
    ],
    heavy: { dmg: 8, knock: 11, poise: 7, windup: 0.16, active: 0.14, recover: 0.85, lunge: 3.4, swing: 'down', reach: 2.9, arc: 140, anim: 'KK_2H_Chop', animFrom: 0.6 },
    dash: { dmg: 5, knock: 8, poise: 4, windup: 0.22, active: 0.13, recover: 0.55, lunge: 0, swing: 'thrust', reach: 2.8, arc: 120, dash: true, anim: 'KK_2H_Stab', animFrom: 0.12 },
    air: { dmg: 5, knock: 7, poise: 4, windup: 0.18, active: 0.14, recover: 0.5, lunge: 0, swing: 'down', reach: 2.3, arc: 140, air: true, anim: 'KK_2H_Chop', animFrom: 0.55 },
    // the haft held across the chest in both fists (the two-handed thrust's draw-back, held)
    guard: { cost: 7, arc: 120, anim: 'KK_2H_Stab', at: 0.15 },
    ready: { anim: 'KK_2H_Idle' },
  },
  // quick and short: jab, cross, hook; blocking with the forearms is dear
  fists: {
    name: '拳', hands: 2, model: null, reach: 1.5, arc: 100,
    combo: [
      { dmg: 1, knock: 2, poise: 0.7, windup: 0.12, active: 0.08, recover: 0.2, lunge: 2.2, swing: 'jab', anim: 'Punch_Jab' },
      { dmg: 1, knock: 3, poise: 1, windup: 0.13, active: 0.08, recover: 0.24, lunge: 2.4, swing: 'cross', anim: 'Punch_Cross' },
      { dmg: 2, knock: 5, poise: 2.5, windup: 0.18, active: 0.1, recover: 0.36, lunge: 2.8, swing: 'hook', anim: 'Melee_Hook' },
    ],
    heavy: { dmg: 3, knock: 8, poise: 5, windup: 0.16, active: 0.1, recover: 0.45, lunge: 3.6, swing: 'hook', reach: 1.7, arc: 110, anim: 'Melee_Hook' },
    dash: { dmg: 2, knock: 5, poise: 2, windup: 0.13, active: 0.1, recover: 0.3, lunge: 0, swing: 'cross', reach: 1.7, arc: 110, dash: true, anim: 'Punch_Cross' },
    air: { dmg: 2, knock: 4, poise: 2, windup: 0.12, active: 0.12, recover: 0.28, lunge: 0, swing: 'cross', reach: 1.6, arc: 120, air: true, anim: 'Punch_Cross' },
    guard: { cost: 14, arc: 100, anim: 'Punch_Jab', at: 0 },
    ready: { anim: 'Punch_Jab', at: 0 },
  },
};

// The off hand: nothing, or a shield (only with a one-handed weapon). A shield's guard covers more,
// costs much less and stops arrows from in front; at a run the attack is a shield charge.
export const OFFHANDS = {
  none: { name: '空手' },
  shield: {
    name: '盾', model: 'shield',
    guard: { cost: 4, arc: 150, arrows: true, anim: 'Idle_Shield_Loop', loop: true, block: 'Shield_OneShot' },
    dash: { dmg: 1, knock: 9, poise: 4, windup: 0.2, active: 0.14, recover: 0.4, lunge: 0, swing: 'bash', reach: 1.8, arc: 110, dash: true, anim: 'Shield_Dash' },
    ready: { anim: 'Idle_Shield_Loop' },
  },
};

/** The default weapon (the single-handed sword). */
export const WEAPON = WEAPONS.sword;

/** A loadout as it is used: the off hand dropped if the weapon needs both hands. */
export function gearOf(main = 'sword', off = 'none') {
  const W = WEAPONS[main]; if (!W) throw new Error(`unknown weapon ${main}`);
  const o = W.hands === 2 ? 'none' : (OFFHANDS[off] ? off : 'none');
  return { main, off: o, W, O: OFFHANDS[o] };
}

export const FOES = {
  dummy: { name: '木桩', hp: 20, poise: 3, speed: 0, scale: 1, rooted: true, notice: 0 },
  brute: {
    name: '莽汉', hp: 14, poise: 8, speed: 2.6, scale: 1.25, notice: 13, armor: true, cooldown: [1.2, 2.2], weapon: 'hammer',
    attacks: [{ dmg: 3, knock: 8, poise: 4, windup: 0.8, active: 0.13, recover: 0.85, lunge: 2.4, reach: 2.6, arc: 120, swing: 'down', hold: 0.2, anim: 'KK_2H_Chop', animFrom: 0.2 }],
  },
  skirmisher: {
    name: '游击', hp: 6, poise: 1.5, speed: 4.6, scale: 0.95, notice: 15, cooldown: [0.8, 1.6], retreat: 0.7, weapon: 'sword',
    attacks: [
      { dmg: 1, knock: 3, poise: 1, windup: 0.38, active: 0.1, recover: 0.3, lunge: 3.2, reach: 1.9, arc: 100, swing: 'r2l', anim: 'Sword_Regular_A' },
      { dmg: 1, knock: 4, poise: 1, windup: 0.22, active: 0.1, recover: 0.55, lunge: 3.2, reach: 1.9, arc: 100, swing: 'l2r', anim: 'Sword_Regular_B' },
    ],
  },
  archer: {
    name: '射手', hp: 4, poise: 1, speed: 3.6, scale: 0.95, notice: 22, keep: 9, cooldown: [1.4, 2.4], weapon: 'bow',
    shot: { dmg: 1, knock: 3, poise: 1, windup: 0.85, recover: 0.9, speed: 24 },
  },
};

const hyp = (x, z) => Math.hypot(x, z);
const yawTo = (from, to) => Math.atan2(to[0] - from[0], to[2] - from[2]);
const angleTo = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// a small seeded generator (mulberry32): the fights repeat exactly
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Which part of a swing it is in: 'windup', 'active' or 'recover', and how far through it (0..1). */
export function swingPhase(a) {
  const s = a.spec;
  if (a.t < s.windup) return { phase: 'windup', u: a.t / s.windup };
  if (a.t < s.windup + s.active) return { phase: 'active', u: (a.t - s.windup) / s.active };
  return { phase: 'recover', u: Math.min(1, (a.t - s.windup - s.active) / s.recover) };
}

export function createCombat(phys, level, { hero, tune = {}, seed = 7, gear = level.gear } = {}) {
  const C = { ...COMBAT, ...tune };
  const fighters = [];
  const events = [];
  const arrows = [];
  let time = 0;

  function makeFighter({ id, side, type, ch, def, home, homeYaw, n }) {
    const f = {
      id, side, type, ch, def, name: def.name,
      hp: def.hp, hpMax: def.hp, poise: def.poise ?? 0, poiseMax: def.poise ?? 0, poiseT: 0,
      stamina: side === 'hero' ? C.stamina : 0, staminaMax: side === 'hero' ? C.stamina : 0, spentT: 9,
      act: null, freeze: 0, guard: false, guardT: 0, guardDown: 9,
      home, homeYaw, aware: false, cool: 0, unseen: 0, orbit: 1, orbitT: 0, retreat: 0,
      gone: false, goneT: 0, rand: rng(seed * 7919 + n * 104729), buf: { attack: 0, roll: 0 }, holdT: 0,
      armed: side === 'foe', calmT: 0, airSwung: false,
      // a foe stands in its weapon's stance when it has seen the hero (the hero's comes with gearUp)
      ready: side === 'foe' ? WEAPONS[def.weapon]?.ready ?? null : null,
    };
    fighters.push(f);
    return f;
  }

  const H = makeFighter({ id: 'hero', side: 'hero', type: 'hero', ch: hero, def: { name: '主角', hp: C.hp }, home: [...hero.feet], homeYaw: hero.yaw, n: 0 });
  /** The hero's weapon and off hand; every blow is filled in with the weapon's reach and arc. */
  function gearUp(main, off) {
    const g = gearOf(main, off);
    const fill = (b) => (b ? { reach: g.W.reach, arc: g.W.arc, ...b } : b);
    H.gear = { main: g.main, off: g.off };
    H.W = { ...g.W, combo: g.W.combo.map(fill), heavy: fill(g.W.heavy), dash: fill(g.O.dash || g.W.dash), air: fill(g.W.air) };
    H.guardSpec = g.O.guard || g.W.guard;
    H.ready = g.O.ready || g.W.ready;
  }
  gearUp(gear?.main || 'sword', gear?.off || 'none');
  (level.foes || []).forEach((s, i) => {
    const def = FOES[s.type];
    if (!def) throw new Error(`unknown foe type ${s.type}`);
    const sc = def.scale || 1;
    const ch = createCharacter(phys, { pos: s.at, yaw: s.yaw || 0, tune: { radius: 0.3 * sc, height: 1.8 * sc, crouchHeight: 1.1 * sc } });
    makeFighter({ id: s.id || `${s.type}-${i}`, side: 'foe', type: s.type, ch, def, home: [...s.at], homeYaw: s.yaw || 0, n: i + 1 });
  });
  const foes = fighters.filter((f) => f.side === 'foe');

  const cb = {
    C, fighters, hero: H, foes, arrows, events, lock: null,
    respawnAt: { at: [...level.spawn], yaw: level.spawnYaw },
    get time() { return time; },
    get gear() { return { ...H.gear }; },
    /** Changes the hero's weapon and off hand; not while an act or the guard is on (false then). Puts it away. */
    equip(main, off = 'none') {
      if (H.act || H.guard) return false;
      gearUp(main, off); H.armed = false;
      emit('equip', { by: H.id, ...H.gear });
      return true;
    },
  };

  // ------------------------------------------------------------ helpers

  const alive = (f) => !f.gone && f.act?.kind !== 'down';
  const eye = (f) => [f.ch.feet[0], f.ch.feet[1] + f.ch.T.height * 0.85, f.ch.feet[2]];
  const chest = (f) => [f.ch.feet[0], f.ch.feet[1] + f.ch.T.height * 0.6, f.ch.feet[2]];
  const flatDist = (a, b) => hyp(b.ch.feet[0] - a.ch.feet[0], b.ch.feet[2] - a.ch.feet[2]);
  function canSee(a, b) {
    const o = eye(a); const t = eye(b);
    const d = [t[0] - o[0], t[1] - o[1], t[2] - o[2]]; const l = Math.hypot(...d);
    if (l < 1e-3) return true;
    const hit = phys.ray(o, [d[0] / l, d[1] / l, d[2] / l], l, a.ch.collider);
    return !hit || hit.dist > l - 0.3;
  }
  /** No wall between the two chests: a blow cannot pass through one. */
  function clearLine(a, b) {
    const o = chest(a); const t = chest(b);
    const d = [t[0] - o[0], t[1] - o[1], t[2] - o[2]]; const l = Math.hypot(...d);
    if (l < 1e-3) return true;
    const hit = phys.ray(o, [d[0] / l, d[1] / l, d[2] / l], l, a.ch.collider);
    return !hit || hit.dist > l - b.ch.T.radius - 0.05;
  }
  /** Ground to step onto `ahead` m past the body's rim along yaw (no drop of more than 0.6 m)? */
  function groundAhead(f, yaw, ahead) {
    const p = f.ch.feet; const r = f.ch.T.radius + ahead;
    const hit = phys.ray([p[0] + Math.sin(yaw) * r, p[1] + 0.5, p[2] + Math.cos(yaw) * r], [0, -1, 0], 1.2, f.ch.collider);
    return !!hit && hit.dist < 1.1 && hit.normal[1] > 0.6;
  }
  const emit = (type, e = {}) => events.push({ type, t: time, ...e });
  const slow = (spec) => (C.foeWindup === 1 ? spec : { ...spec, windup: spec.windup * C.foeWindup });
  const spend = (f, n) => { f.stamina = Math.max(0, f.stamina - n); f.spentT = 0; };

  /** Does a blow from `a` (reach, arc) land on `b`? Measured from a's feet along its facing; low: how far below. */
  function inReach(a, b, reach, arc, low = 1.2) {
    const dx = b.ch.feet[0] - a.ch.feet[0]; const dz = b.ch.feet[2] - a.ch.feet[2];
    const dy = b.ch.feet[1] - a.ch.feet[1];
    const d = hyp(dx, dz);
    if (d - b.ch.T.radius > reach || dy < -low || dy > 1.8) return false;
    if (d < a.ch.T.radius + b.ch.T.radius + 0.15) return true; // body to body: always
    return Math.abs(angleTo(a.ch.yaw, Math.atan2(dx, dz))) <= (arc / 2) * DEG;
  }

  function startSwing(f, spec, step, yaw, target) {
    f.act = { kind: 'swing', spec, step, t: 0, yaw, target, hit: new Set(), heavy: !!spec.heavyBlow };
    f.guard = false;
    emit('swing', { by: f.id, step, heavy: f.act.heavy });
  }

  function knockOf(a, b, blow) {
    const dx = b.ch.feet[0] - a[0]; const dz = b.ch.feet[2] - a[2]; const l = hyp(dx, dz) || 1;
    const k = (b.def.rooted ? 0 : blow.knock);
    return [dx / l * k, dz / l * k];
  }

  /** A blow from `att` (a fighter, or an arrow's shooter) at `from` lands on `def`. */
  function land(att, def, blow, from, { arrow = false } = {}) {
    if (!alive(def)) return 'none';
    const da = def.act;
    def.hitFrom = yawTo(def.ch.feet, from);
    if (da?.kind === 'roll' && da.t >= C.rollIFrom && da.t <= C.rollITo) { emit('dodge', { by: att.id, to: def.id }); return 'dodge'; }
    // a guard facing the blow: as wide as what guards (a shield wider), arrows only on a shield
    const gs = def.guardSpec || {};
    const facingIt = Math.abs(angleTo(def.ch.yaw, yawTo(def.ch.feet, from))) <= ((gs.arc ?? C.guardArc) / 2) * DEG;
    if (def.guard && facingIt && (!arrow || gs.arrows)) {
      if (!arrow && def.guardT <= C.parryWindow && def.parryOk) {
        att.act = { kind: 'parried', t: 0, dur: C.parriedTime };
        att.freeze = def.freeze = C.parryHitstop;
        emit('parry', { by: def.id, to: att.id });
        return 'parry';
      }
      spend(def, blow.dmg * (gs.cost ?? C.guardCost));
      if (def.stamina <= 0) {
        def.guard = false; def.act = { kind: 'stagger', t: 0, dur: C.breakTime, knock: knockOf(from, def, blow) };
        emit('guardBreak', { by: att.id, to: def.id });
      } else {
        def.act = { kind: 'block', t: 0, dur: C.blockTime, knock: knockOf(from, def, { knock: blow.knock * 0.35 }) };
        emit('block', { by: att.id, to: def.id });
      }
      if (!arrow) att.freeze = def.freeze = C.hitstop;
      return 'block';
    }
    const open = da?.kind === 'parried' || da?.kind === 'stagger';
    const dmg = blow.dmg * (open && !arrow ? C.riposte : 1);
    def.hp -= dmg; def.poise -= blow.poise; def.poiseT = 0;
    const stop = blow.heavyBlow ? C.heavyHitstop : C.hitstop;
    if (!arrow) att.freeze = stop;
    def.freeze = stop;
    emit('hit', { by: att.id, to: def.id, dmg, at: [...def.ch.feet] });
    const knock = knockOf(from, def, blow);
    const bodyMode = ['ground', 'air', 'slide'].includes(def.ch.mode);
    if (def.hp <= 0) {
      def.hp = 0; def.act = { kind: 'down', t: 0, knock };
      def.guard = false;
      emit('down', { by: att.id, to: def.id });
      if (cb.lock === def) cb.lock = null;
      return 'down';
    }
    if (!bodyMode) return 'hit';
    const armored = def.def.armor && da?.kind === 'swing';
    if (def.side === 'hero' ? blow.poise >= 4 : def.poise <= 0) {
      def.poise = def.poiseMax; def.guard = false;
      def.act = { kind: 'stagger', t: 0, dur: C.staggerTime, knock };
      emit('stagger', { by: att.id, to: def.id });
    } else if (!armored && !open) {
      def.guard = false;
      def.act = { kind: 'hurt', t: 0, dur: def.def.armor ? C.hurtTime * 0.6 : C.hurtTime, knock };
    }
    return 'hit';
  }

  // ------------------------------------------------------------ acts

  /** Advances the fighter's act by dt; ends it when it is done. */
  function tickAct(f, dt) {
    const a = f.act; if (!a) return;
    a.t += dt;
    switch (a.kind) {
      case 'swing': {
        const s = a.spec;
        // a skirmisher backs off once its combo is over
        if (a.t >= s.windup + s.active + s.recover) { f.act = null; if (f.def.retreat) f.retreat = f.def.retreat; }
        break;
      }
      case 'roll': if (a.t >= C.rollTime) f.act = null; break;
      case 'hurt': case 'stagger': case 'parried': case 'block': if (a.t >= a.dur) f.act = null; break;
      case 'shoot': {
        const s = a.spec;
        if (!a.fired && a.t >= s.windup) { a.fired = true; fire(f, s); }
        if (a.t >= s.windup + s.recover) f.act = null;
        break;
      }
      case 'down':
        if (f.side === 'hero') { if (a.t >= C.respawn) respawnAll(); } else if (f.def.rooted) {
          if (a.t >= C.dummyUp) { f.act = null; f.hp = f.hpMax; f.poise = f.poiseMax; }
        } else if (a.t >= C.foeVanish) {
          f.gone = true; f.goneT = 0; f.ch.collider.setEnabled(false); f.act = null; f.aware = false;
        }
        break;
      default: break;
    }
  }

  /** The body's intent while an act runs (null: the act leaves the body to the input or the brain). */
  function actIntent(f) {
    const a = f.act; const ch = f.ch;
    const still = { drive: { vel: [0, 0] } };
    if (!a) return null;
    switch (a.kind) {
      case 'swing': {
        const s = a.spec; const { phase, u } = swingPhase(a);
        // the lunge: the windup's last half and the blow, easing off; not into the target
        // in the air the body keeps its flight (no steering)
        if (s.air && ch.mode === 'air') return { move: [0, 0] };
        let v = 0;
        if (phase === 'windup' && u > 0.5) v = s.lunge;
        else if (phase === 'active') v = s.lunge * (1 - u * 0.5);
        // the running slash carries the speed it started with into the blow, easing off through it
        // and dying away just after
        if (a.carry) {
          const c = phase === 'windup' ? a.carry : phase === 'active' ? a.carry * (1 - 0.5 * u) : a.carry * 0.5 * Math.max(0, 1 - (a.t - s.windup - s.active) / 0.12);
          v = Math.max(v, c);
        }
        if (v && a.target && alive(a.target)) {
          const d = flatDist(f, a.target) - a.target.ch.T.radius;
          v *= clamp((d - (s.reach || f.W?.reach || WEAPON.reach) * 0.55) / 0.8, 0, 1);
        }
        // a blow does not carry the body off a ledge
        if (v > 0.01 && !groundAhead(f, a.yaw, Math.max(0.2, v * 0.12))) v = 0;
        return { drive: { vel: [Math.sin(a.yaw) * v, Math.cos(a.yaw) * v], yaw: a.yaw } };
      }
      case 'roll': {
        const u = clamp(a.t / C.rollTime, 0, 1); const v = a.v0 + (a.v1 - a.v0) * u;
        return { drive: { vel: [Math.sin(a.yaw) * v, Math.cos(a.yaw) * v], yaw: a.yaw } };
      }
      case 'hurt': case 'stagger': case 'block': case 'down': {
        const k = a.knock ? Math.max(0, 1 - a.t / C.knockTime) ** 2 : 0;
        return { drive: { vel: a.knock ? [a.knock[0] * k, a.knock[1] * k] : [0, 0] } };
      }
      case 'parried': return still;
      case 'charge': return null;
      case 'shoot': return { drive: { vel: [0, 0], yaw: a.yaw } };
      default: return still;
    }
  }

  // ------------------------------------------------------------ the hero

  function pickLock(camYaw) {
    let best = null; let bestScore = Infinity;
    for (const f of foes) {
      if (!alive(f)) continue;
      const d = flatDist(H, f);
      if (d > C.lockRange) continue;
      const off = Math.abs(angleTo(camYaw, yawTo(H.ch.feet, f.ch.feet)));
      if (off > 100 * DEG || !canSee(H, f)) continue;
      const score = off * 2 + d / C.lockRange;
      if (score < bestScore) { bestScore = score; best = f; }
    }
    return best;
  }

  /** Locked on: a flick moves the lock to the nearest foe on that side of the screen (side 1: right). */
  function switchLock(side) {
    const y0 = yawTo(H.ch.feet, cb.lock.ch.feet);
    let best = null; let bestOff = Infinity;
    for (const f of foes) {
      if (f === cb.lock || !alive(f) || flatDist(H, f) > C.lockRange || !canSee(H, f)) continue;
      // + is to the left of the line to the lock (the view looks along it)
      const rel = angleTo(y0, yawTo(H.ch.feet, f.ch.feet));
      if (rel * side >= 0 || Math.abs(rel) > 150 * DEG) continue;
      if (Math.abs(rel) < bestOff) { bestOff = Math.abs(rel); best = f; }
    }
    if (best) { cb.lock = best; emit('lockSwitch', { to: best.id }); }
  }

  /** The foe a swing turns toward with no lock-on: the nearest in front, within reach of a step (in the air: below too). */
  function softTarget(dirYaw, air = false) {
    let best = null; let bestScore = Infinity;
    for (const f of foes) {
      if (!alive(f)) continue;
      const d = flatDist(H, f) - f.ch.T.radius;
      const off = Math.abs(angleTo(dirYaw, yawTo(H.ch.feet, f.ch.feet)));
      const dy = f.ch.feet[1] - H.ch.feet[1];
      if (d > C.softAim || off > (C.softArc) * DEG || dy > 1.5 || dy < (air ? -2.5 : -1.5) || !clearLine(H, f)) continue;
      const score = off + d * 0.15;
      if (score < bestScore) { bestScore = score; best = f; }
    }
    return best;
  }

  function heroThink(input, dt) {
    const ch = H.ch; const mv = input.move || [0, 0]; const mag = hyp(mv[0], mv[1]);
    if (input.attackPressed) { H.buf.attack = C.buffer; H.holdT = 0; }
    if (input.attack) H.holdT += dt;
    if (input.rollPressed) H.buf.roll = C.buffer;
    // lock-on: press to lock the best foe in view, again to let go; a flick moves it along
    if (input.lockPressed) cb.lock = cb.lock ? null : pickLock(input.camYaw ?? ch.yaw);
    if (cb.lock && (!alive(cb.lock) || flatDist(H, cb.lock) > C.lockKeep)) cb.lock = null;
    if (cb.lock && input.lockSwitch) switchLock(Math.sign(input.lockSwitch));
    const lockYaw = cb.lock ? yawTo(ch.feet, cb.lock.ch.feet) : null;

    const a = H.act; const onGround = ch.mode === 'ground'; const inAir = ch.mode === 'air';
    if (!inAir) H.airSwung = false; // one jump attack a jump
    const recover = a?.kind === 'swing' && swingPhase(a).phase === 'recover';
    const free = !a;
    const wantYaw = lockYaw ?? (mag > 0.1 ? Math.atan2(mv[0], mv[1]) : ch.yaw);
    const draw = () => { if (!H.armed) { H.armed = true; emit('unsheathe', { by: H.id }); return true; } return false; };
    const swingAt = (spec, step) => {
      const t = cb.lock || softTarget(mag > 0.1 ? Math.atan2(mv[0], mv[1]) : ch.yaw, !!spec.air);
      // sheathed: the blow draws the weapon on its way (bare fists come up with no reaching back)
      if (draw() && H.W.model) spec = { ...spec, windup: spec.windup + C.drawTime, draw: true };
      startSwing(H, spec, step, t ? yawTo(ch.feet, t.ch.feet) : wantYaw, t);
      if (spec.dash) H.act.carry = hyp(ch.vel[0], ch.vel[2]);
      if (spec.air) ch.yaw = H.act.yaw;
    };
    const W = H.W;
    const lightBlow = (step) => (step === 0 && hyp(ch.vel[0], ch.vel[2]) > C.dashAt ? W.dash : W.combo[step]);
    const chains = (s) => !s.air && !s.heavyBlow;
    if (H.freeze <= 0 && a?.kind !== 'down') {
      if (H.buf.roll > 0 && onGround && H.stamina > 0 && (free || recover || a.kind === 'charge' || a.kind === 'block')) {
        H.buf.roll = 0; H.guard = false; spend(H, C.rollCost);
        // the roll goes where the stick points (with no stick: straight ahead), carrying the speed that way
        const yaw = mag > 0.1 ? Math.atan2(mv[0], mv[1]) : ch.yaw;
        const carried = Math.max(0, ch.vel[0] * Math.sin(yaw) + ch.vel[2] * Math.cos(yaw));
        H.act = { kind: 'roll', t: 0, yaw, v0: Math.max(C.rollSpeed, carried + C.rollBoost), v1: Math.max(C.rollSpeed * 0.35, Math.min(carried, ch.T.sprint)) };
        emit('roll', { by: H.id });
      } else if (recover && H.buf.attack > 0 && chains(a.spec) && a.step + 1 < W.combo.length) {
        H.buf.attack = 0; swingAt(W.combo[a.step + 1], a.step + 1);
      } else if (a?.kind === 'swing' && chains(a.spec) && recover && input.attack && H.holdT >= C.chargeAfter) {
        H.act = { kind: 'charge', t: H.holdT, yaw: ch.yaw };
      } else if (a?.kind === 'charge') {
        a.t = H.holdT;
        if (!input.attack) {
          if (H.holdT >= C.chargeMin && H.stamina > 0) {
            const lvl = clamp((H.holdT - C.chargeMin) / (C.chargeMax - C.chargeMin), 0, 1);
            const hv = W.heavy;
            spend(H, C.heavyCost);
            swingAt({ ...hv, dmg: hv.dmg * (1 + 0.5 * lvl), heavyBlow: true, lvl }, 0);
          } else H.act = null;
        }
      } else if (free && H.buf.attack > 0 && onGround) {
        H.buf.attack = 0; swingAt(lightBlow(0), 0);
      } else if (free && H.buf.attack > 0 && inAir && !H.airSwung) {
        H.buf.attack = 0; H.airSwung = true; swingAt(W.air, 0);
      } else if (free && onGround && input.attack && H.holdT >= C.chargeMin) {
        draw(); H.act = { kind: 'charge', t: H.holdT, yaw: ch.yaw };
      }
    }
    H.buf.attack = Math.max(0, H.buf.attack - dt); H.buf.roll = Math.max(0, H.buf.roll - dt);
    // the guard: held, on the ground, doing nothing else (it cuts a light blow's recovery short); it draws the blade
    const cuts = H.act?.kind === 'swing' && chains(H.act.spec) && swingPhase(H.act).phase === 'recover';
    const guardNow = !!input.guard && onGround && (!H.act || H.act.kind === 'block' || cuts);
    if (guardNow && cuts) H.act = null;
    if (guardNow && !H.guard) { H.guardT = 0; H.parryOk = H.guardDown >= C.guardRest; H.guardYaw = ch.yaw; draw(); }
    if (guardNow) { H.guardT += dt; H.guardDown = 0; } else { H.guardDown += dt; }
    H.guard = guardNow;
    // the blade goes away after a calm spell, and at once for climbing, hanging and swimming
    const fighting = !!cb.lock || foes.some((g) => g.aware && alive(g));
    H.calmT = H.act || H.guard || fighting ? 0 : H.calmT + dt;
    const handsBusy = ch.mode === 'hang' || ch.mode === 'climb' || ch.mode === 'swim' || (ch.mode === 'mantle' && ch.mantle?.kind === 'climbUp');
    if (H.armed && !H.act && (H.calmT > C.sheatheAfter || handsBusy)) { H.armed = false; emit('sheathe', { by: H.id }); }

    const base = {
      move: mv, jump: input.jump, jumpPressed: !!input.jumpPressed && !H.act && !H.guard,
      crouch: !!input.crouch && !H.act && !H.guard, crouchPressed: !!input.crouchPressed && !H.act,
      sprint: !!input.sprint, walk: !!input.walk,
    };
    if (H.freeze > 0) return { ...base, move: [0, 0], jumpPressed: false, drive: { vel: [0, 0] } };
    const ai = actIntent(H);
    if (ai) return { ...base, ...ai, jumpPressed: false };
    if (H.act?.kind === 'charge') return { ...base, speedCap: C.chargeSpeed, face: lockYaw ?? H.act.yaw, jumpPressed: false };
    if (H.guard) return { ...base, speedCap: C.guardSpeed, face: lockYaw ?? H.guardYaw, sprint: false };
    if (lockYaw != null && !input.sprint) return { ...base, face: lockYaw };
    return base;
  }

  // ------------------------------------------------------------ the foes

  /** Ground ahead to step onto (not a drop, not water)? */
  // ------------------------------------------------------------ finding the way
  // each body size has its own map of where it can walk (nav.js), stepping off no more than
  // safeAhead lets it (a metre)
  const navs = new Map();
  function navFor(f) {
    const T = f.ch.T; const k = `${T.radius.toFixed(3)},${T.height.toFixed(3)}`;
    if (!navs.has(k)) navs.set(k, createNav(phys, { radius: T.radius, height: T.height, stepUp: T.stepUp, maxSlope: T.maxSlope }, { drop: 0.95 }));
    return navs.get(k);
  }
  /**
   * Going to `to`: straight there when the body can walk it (checked every 0.3 s), else along a
   * way round, searched a few dozen cells a step and searched again when `to` moves on a metre or
   * the way is 2 s old. At the end of a way that does not get there it waits, facing `to`. A step
   * it gets no nearer to the end of for a second is left out of its map, and it searches again.
   */
  function seek(f, to, dt, go, extra = {}) {
    const nav = navFor(f); const p = f.ch.feet;
    const w = f.way || (f.way = { check: 0, straight: true, to: null, search: null, points: null, i: 0, reached: false, age: 0 });
    w.check -= dt; w.age += dt;
    const moved = !w.to || hyp(to[0] - w.to[0], to[2] - w.to[2]) > 1 || Math.abs(to[1] - w.to[1]) > 0.6;
    if (w.check <= 0 || moved) { w.check = 0.3; w.straight = nav.straight(p, to); w.to = [to[0], to[1], to[2]]; }
    const toward = (q, x) => go([q[0] - p[0], q[2] - p[2]], x);
    if (w.straight) { w.points = null; w.search = null; return toward(to, extra); }
    if (!w.search && (!w.points || moved || w.age > 2)) w.search = nav.find(p, to);
    if (w.search) {
      const res = w.search.step(60);
      if (res) { Object.assign(w, { points: res.points, reached: res.reached, i: 0, age: 0, search: null }); }
    }
    const pts = w.points;
    if (!pts) return w.search ? { move: [0, 0], face: Math.atan2(to[0] - p[0], to[2] - p[2]) } : toward(to, extra);
    // on along the way: past the points it has reached, and those it can cut straight to
    const i0 = w.i;
    while (w.i < pts.length && hyp(pts[w.i][0] - p[0], pts[w.i][2] - p[2]) < 0.4 && Math.abs(pts[w.i][1] - p[1]) < 0.6) w.i++;
    if (w.i + 1 < pts.length && nav.straight(p, pts[w.i + 1])) w.i++;
    if (w.i !== i0 || w.near == null) { w.near = Infinity; w.stall = 0; }
    if (w.i < pts.length) {
      const d = hyp(pts[w.i][0] - p[0], pts[w.i][2] - p[2]);
      if (d < w.near - 0.1) { w.near = d; w.stall = 0; } else if ((w.stall += dt) > 1) {
        nav.forbid(p, pts[w.i]);
        Object.assign(w, { points: null, near: null, search: nav.find(p, to) });
        return { move: [0, 0], face: Math.atan2(to[0] - p[0], to[2] - p[2]) };
      }
    }
    if (w.i >= pts.length) {
      if (w.reached) { w.points = null; return toward(to, extra); }
      return { move: [0, 0], face: Math.atan2(to[0] - p[0], to[2] - p[2]) };
    }
    const { face, ...rest } = extra;
    return toward(pts[w.i], rest);
  }

  function safeAhead(f, dir) {
    const p = f.ch.feet; const r = f.ch.T.radius + 0.45;
    const at = [p[0] + dir[0] * r, p[1] + 0.6, p[2] + dir[1] * r];
    const hit = phys.ray(at, [0, -1, 0], 2.0, f.ch.collider);
    return !!hit && hit.dist < 1.6 && phys.waterAt([at[0], p[1] + 0.2, at[2]]) == null;
  }

  function foeThink(f, dt) {
    const ch = f.ch; const def = f.def;
    f.cool -= dt; f.retreat -= dt;
    const heroUp = alive(H);
    const toHero = [H.ch.feet[0] - ch.feet[0], H.ch.feet[2] - ch.feet[2]];
    const dist = hyp(toHero[0], toHero[1]);
    const homeD = hyp(f.home[0] - ch.feet[0], f.home[2] - ch.feet[2]);
    const heroFromHome = hyp(H.ch.feet[0] - f.home[0], H.ch.feet[2] - f.home[2]);
    // noticing: in range and in sight; a foe that notices wakes those near it
    if (!f.aware && def.notice && heroUp && dist < def.notice && canSee(f, H)) {
      f.aware = true; f.cool = Math.max(f.cool, 0.4 + f.rand() * 0.6);
      for (const g of foes) if (g !== f && !g.aware && alive(g) && g.def.notice && flatDist(f, g) < 10) { g.aware = true; g.cool = 0.6 + g.rand(); }
    }
    if (f.aware) {
      // out of sight it gives up after 5 s, slower while it is going round to the hero
      f.unseen = canSee(f, H) ? 0 : f.unseen + dt * (f.way?.points && f.way.reached ? 0.4 : 1);
      if (!heroUp || heroFromHome > (def.notice || 10) * 2 || f.unseen > 5) f.aware = false;
    }

    const yawH = Math.atan2(toHero[0], toHero[1]);
    const go = (dir, extra = {}) => {
      const l = hyp(dir[0], dir[1]);
      if (l < 1e-3) return { move: [0, 0], ...extra };
      const d = [dir[0] / l, dir[1] / l];
      return { move: safeAhead(f, d) ? d : [0, 0], speedCap: def.speed, ...extra };
    };

    if (f.act) {
      // a swing tracks the hero through most of its windup, then commits
      const a = f.act;
      if (a.kind === 'swing' && swingPhase(a).phase === 'windup' && swingPhase(a).u < 0.7) a.yaw += clamp(angleTo(a.yaw, yawH), -4 * dt, 4 * dt);
      if (a.kind === 'shoot' && !a.fired) a.yaw += clamp(angleTo(a.yaw, yawH), -5 * dt, 5 * dt);
      // a combo goes on into its next blow
      if (a.kind === 'swing' && swingPhase(a).phase === 'recover' && def.attacks && a.step + 1 < def.attacks.length && !a.chained) {
        a.chained = true; startSwing(f, slow(def.attacks[a.step + 1]), a.step + 1, yawH, H);
      }
      return actIntent(f) || { move: [0, 0] };
    }
    if (def.rooted || !def.speed) return { move: [0, 0] };
    if (!f.aware) {
      // home, facing the way it was placed
      if (homeD > 0.6) return seek(f, f.home, dt, go, { speedCap: def.speed * 0.6 });
      if (f.hp < f.hpMax) f.hp = f.hpMax;
      return { move: [0, 0], face: f.homeYaw };
    }

    // circling: now and then it changes direction
    f.orbitT -= dt; if (f.orbitT <= 0) { f.orbit = f.rand() < 0.5 ? -1 : 1; f.orbitT = 1.5 + f.rand() * 1.5; }
    const side = [toHero[1] / (dist || 1) * f.orbit, -toHero[0] / (dist || 1) * f.orbit];
    const away = [-toHero[0], -toHero[1]];

    if (def.shot) {
      const keep = def.keep;
      if (f.cool <= 0 && dist < def.notice && canSee(f, H)) {
        f.act = { kind: 'shoot', spec: slow(def.shot), t: 0, yaw: yawH, fired: false };
        f.cool = def.cooldown[0] + f.rand() * (def.cooldown[1] - def.cooldown[0]) + def.shot.windup;
        emit('draw', { by: f.id });
        return actIntent(f);
      }
      if (dist < keep * 0.6) return go(away, { face: yawH });
      if (dist > keep * 1.4) return seek(f, H.ch.feet, dt, go);
      return go(side, { face: yawH, speedCap: def.speed * 0.5 });
    }

    const atk = def.attacks[0];
    const reach = atk.reach + H.ch.T.radius;
    if (f.retreat > 0) return go(away, { face: yawH, speedCap: def.speed * 0.8 });
    const swinging = foes.filter((g) => g.act?.kind === 'swing' && swingPhase(g.act).phase !== 'recover').length;
    if (f.cool <= 0 && heroUp && dist <= reach * 0.95 && swinging < 2 && Math.abs(angleTo(ch.yaw, yawH)) < 50 * DEG) {
      startSwing(f, slow(atk), 0, yawH, H);
      f.cool = def.cooldown[0] + f.rand() * (def.cooldown[1] - def.cooldown[0]);
      return actIntent(f);
    }
    const ring = reach + 1.2;
    if (dist > ring + 0.5 || (f.cool <= 0 && swinging < 2)) return seek(f, H.ch.feet, dt, go, dist < reach + 1.5 ? { face: yawH } : {});
    // waiting its turn: circle at the edge of reach, facing the hero
    const inOut = dist < ring - 0.5 ? away : [0, 0];
    return go([side[0] * 0.7 + inOut[0] / (dist || 1), side[1] * 0.7 + inOut[1] / (dist || 1)], { face: yawH, speedCap: def.speed * 0.55 });
  }

  // ------------------------------------------------------------ arrows

  function fire(f, s) {
    const o = [f.ch.feet[0] + Math.sin(f.ch.yaw) * 0.4, f.ch.feet[1] + f.ch.T.height * 0.8, f.ch.feet[2] + Math.cos(f.ch.yaw) * 0.4];
    const d0 = hyp(H.ch.feet[0] - o[0], H.ch.feet[2] - o[2]);
    // lead the hero by half the flight
    const lead = (d0 / s.speed) * 0.5;
    const tgt = [H.ch.feet[0] + H.ch.vel[0] * lead, H.ch.feet[1] + 1.15, H.ch.feet[2] + H.ch.vel[2] * lead];
    const d = [tgt[0] - o[0], tgt[1] - o[1], tgt[2] - o[2]]; const l = Math.hypot(...d);
    arrows.push({ pos: o, vel: [d[0] / l * s.speed, d[1] / l * s.speed, d[2] / l * s.speed], t: 0, from: f, spec: s, stuck: -1 });
    emit('shoot', { by: f.id });
  }

  function stepArrows(dt) {
    for (const ar of arrows) {
      ar.t += dt;
      if (ar.stuck >= 0) { ar.stuck += dt; continue; }
      const seg = [ar.vel[0] * dt, ar.vel[1] * dt, ar.vel[2] * dt]; const sl = Math.hypot(...seg);
      // fighters of the other side
      let landed = false;
      for (let i = 1; i <= 4 && !landed; i++) {
        const p = [ar.pos[0] + seg[0] * i / 4, ar.pos[1] + seg[1] * i / 4, ar.pos[2] + seg[2] * i / 4];
        for (const g of fighters) {
          if (g.side === ar.from.side || !alive(g)) continue;
          const f = g.ch.feet;
          if (hyp(p[0] - f[0], p[2] - f[2]) < g.ch.T.radius + 0.1 && p[1] > f[1] && p[1] < f[1] + g.ch.T.height) {
            const r = land(ar.from, g, ar.spec, ar.pos, { arrow: true });
            if (r === 'dodge') continue;
            emit('arrowHit', { to: g.id, result: r });
            ar.done = true; landed = true; break;
          }
        }
      }
      if (landed) continue;
      const hit = phys.ray(ar.pos, [seg[0] / sl, seg[1] / sl, seg[2] / sl], sl, ar.from.ch.collider);
      if (hit) { ar.pos = hit.point; ar.stuck = 0; continue; }
      ar.pos = [ar.pos[0] + seg[0], ar.pos[1] + seg[1], ar.pos[2] + seg[2]];
      if (ar.t > 2.5) ar.done = true;
    }
    for (let i = arrows.length - 1; i >= 0; i--) if (arrows[i].done || arrows[i].stuck > 1.5) arrows.splice(i, 1);
  }

  // ------------------------------------------------------------ respawn

  function respawnAll() {
    const r = cb.respawnAt;
    H.ch.teleport(r.at, r.yaw);
    Object.assign(H, { hp: H.hpMax, stamina: H.staminaMax, act: null, guard: false, freeze: 0, armed: false, calmT: 0 });
    for (const f of foes) resetFoe(f);
    arrows.length = 0; cb.lock = null;
    emit('respawn', { to: H.id });
  }
  function resetFoe(f) {
    f.ch.collider.setEnabled(true);
    f.ch.teleport(f.home, f.homeYaw);
    Object.assign(f, { hp: f.hpMax, poise: f.poiseMax, act: null, freeze: 0, aware: false, gone: false, cool: 0, retreat: 0, way: null });
  }

  // ------------------------------------------------------------ tick

  cb.step = (input, dt) => {
    time += dt; events.length = 0;
    const frozen = new Map(fighters.map((f) => [f, f.freeze > 0]));
    for (const f of fighters) {
      if (frozen.get(f)) f.freeze = Math.max(0, f.freeze - dt);
      else if (!f.gone) tickAct(f, dt);
    }
    // the hero
    H.ch.step(heroThink(input, dt), dt);
    // the foes
    for (const f of foes) {
      if (f.gone) { f.goneT += dt; if (f.goneT >= C.foeBack) resetFoe(f); continue; }
      const it = frozen.get(f) ? { move: [0, 0], drive: { vel: [0, 0] } } : foeThink(f, dt);
      f.ch.step({ move: [0, 0], ...it }, dt);
    }
    // blows land on the bodies where they now are
    for (const f of fighters) {
      const a = f.act;
      if (f.gone || frozen.get(f) || a?.kind !== 'swing' || swingPhase(a).phase !== 'active') continue;
      const reach = a.spec.reach ?? f.W?.reach ?? WEAPON.reach; const arc = a.spec.arc ?? f.W?.arc ?? WEAPON.arc;
      for (const g of fighters) {
        if (g.side === f.side || a.hit.has(g.id) || g.gone) continue;
        if (!inReach(f, g, reach, arc, a.spec.air ? 2.2 : 1.2) || !clearLine(f, g)) continue;
        a.hit.add(g.id);
        if (land(f, g, a.spec, f.ch.feet) === 'parry') break;
      }
    }
    stepArrows(dt);
    // stamina and poise come back
    for (const f of fighters) {
      f.spentT += dt; f.poiseT += dt;
      if (f.staminaMax && f.spentT > C.rest && !f.act) f.stamina = Math.min(f.staminaMax, f.stamina + C.regen * (f.guard ? 0.4 : 1) * dt);
      if (f.poiseT > 2 && f.poise < f.poiseMax) f.poise = f.poiseMax;
      // for the view: what the fight is doing to this body
      f.ch.anim.fight = fightAnim(f);
      f.ch.anim.freeze = f.freeze > 0;
      f.ch.anim.armed = f.armed;
      f.ch.anim.gear = f.gear || null;
    }
  };

  function fightAnim(f) {
    const a = f.act;
    if (f.gone) return { pose: 'gone' };
    const gs = f.guardSpec;
    if (!a) {
      if (f.guard) return { pose: 'guard', t: f.guardT, anim: gs?.anim, at: gs?.at, loop: gs?.loop };
      // ready for a fight: a foe that has noticed the hero, or the hero with one about
      return (f.side === 'hero' ? f.armed && (cb.lock || foes.some((g) => g.aware && alive(g))) : f.aware) ? { pose: 'ready', anim: f.ready?.anim, at: f.ready?.at } : null;
    }
    switch (a.kind) {
      case 'swing': {
        const { phase, u } = swingPhase(a); const s = a.spec;
        // drawing (0..1): the first half of the windup, where the hand goes back for the blade
        const drawing = s.draw && phase === 'windup' && a.t < s.windup * 0.5 ? Math.max(0.001, a.t / (s.windup * 0.5)) : 0;
        return { pose: a.heavy ? 'heavy' : 'swing', swing: s.swing, phase, u, step: a.step, air: !!s.air, dash: !!s.dash, drawing, anim: s.anim, animFrom: s.animFrom, hold: s.hold, w: [s.windup, s.active, s.recover] };
      }
      case 'charge': return { pose: 'charge', k: clamp((a.t - C.chargeMin) / (C.chargeMax - C.chargeMin), 0, 1), anim: f.W?.heavy?.anim, animFrom: f.W?.heavy?.animFrom };
      case 'block': return { pose: 'block', u: a.t / a.dur, anim: gs?.anim, at: gs?.at, loop: gs?.loop, hit: gs?.block, dir: f.hitFrom == null ? null : angleTo(f.ch.yaw, f.hitFrom) };
      case 'roll': return { pose: 'roll', u: a.t / C.rollTime };
      case 'shoot': return { pose: 'draw', u: a.fired ? 1 : a.t / a.spec.windup, fired: a.fired };
      // dir: where the blow came from, against the facing (0 ahead, + to the left)
      default: return { pose: a.kind, u: a.dur ? a.t / a.dur : a.t, dir: f.hitFrom == null ? null : angleTo(f.ch.yaw, f.hitFrom) };
    }
  }

  /** The hero's fight in numbers, for the panel and the tests. */
  const blowName = (a) => (a.heavy ? '重击' : a.spec.dash ? (a.spec.swing === 'bash' ? '盾冲' : '冲刺攻击') : a.spec.air ? '跳劈' : `第 ${a.step + 1} 击`) + (a.spec.draw ? '（拔出武器）' : '');
  cb.readout = () => ({
    hp: H.hp, hpMax: H.hpMax, stamina: H.stamina, staminaMax: H.staminaMax,
    act: H.act?.kind === 'swing' ? `${blowName(H.act)} · ${{ windup: '前摇', active: '出手', recover: '收招' }[swingPhase(H.act).phase]}` : '',
    lock: cb.lock ? cb.lock.id : null, armed: H.armed,
    gear: `${WEAPONS[H.gear.main].name}${H.gear.off !== 'none' ? ` + ${OFFHANDS[H.gear.off].name}` : ''}`,
  });

  cb.resetFoes = () => { for (const f of foes) resetFoe(f); arrows.length = 0; };

  return cb;
}
