// The hero kit: the body every openworld/2 game's player has, so a wish never
// starts from a box that walks. The rules own the world and its systems; the
// kit owns what a person in an action game can do with their own body:
//
//   move     run, sprint (hold dodge), jump, climb any wall while stamina lasts,
//            swim, mantle over ledges
//   fight    light attack combos (tap atk), charged heavy attack (hold atk),
//            dodge roll with invulnerable frames (tap dodge), guard (hold guard)
//            with a parry window, hit reactions, knock-back, being knocked down
//   carry    a bag of items: weapons (fist, blade, spear, staff, heavy, bow), armor,
//            charms, food; a hotbar (1-4), equipment you see on the body
//   foes     ready-made enemies (brute, skirmisher, archer, beast) that notice,
//            chase, wind up (a telegraph), strike, recover, stagger, flee, drop loot
//   shots    arrows and thrown stones for both sides
//
// Everything lives in the game state as plain JSON:
//   state.hero   the player (makeHero)       state.foes   [foe]   (addFoe)
//   state.loot   [{ id, item, pos }]         state.shots  [shot]
//   state.events strings pushed this tick    state.rng, state.tick
// so copying, hashing and replaying keep working. A game calls, each tick:
//   const inp = E.readHeroInput(state, action);
//   E.stepHero(state, world, inp, { gone });   // the body moves, attacks start
//   E.stepFoes(state, world, { gone });        // foes act, the hero's strikes land
//   E.stepShots(state, world, { gone });
// and reads E.heroStrike(state) / E.struck(state, id, body) to let its own
// creatures and things (a fire, a bush, a door) be hit by the same swings.
//
// Events (strings in state.events): 'verb:attack' 'verb:heavy' 'verb:dodge'
// 'verb:guard' 'verb:jump' 'verb:climb' 'hero:hit' (the hero was hurt),
// 'hero:blocked' 'hero:parried' 'hero:dodged' 'hero:down' 'hero:equip'
// 'hero:eat' 'hero:loot' 'hero:tired' 'foe:notice' 'foe:windup' 'foe:hit'
// 'foe:stagger' 'foe:down' (within FOE_NEWS_M of the hero; farther: 'foe:stagger:away' 'foe:down:away') 'foe:respawn' 'hit' (any strike landed: the
// screen pauses a moment).
import { DT, TICK_RATE, clamp, approach, turnToward, angleDiff, rand, distXZ } from './core.js';
import { makeBody, moveBody, floorUnder, lineOfSight } from './physics.js';
import { topAt, columnHeight, isGone } from './world.js';

const T = TICK_RATE;
export const HERO_BUTTONS = ['a', 'b', 'x', 'y', 'atk', 'guard', 'dodge', 'use'];

// ---------------------------------------------------------------- items

/**
 * Weapon types. reach (m), arc (radians, full width), dmg, knock (m/s),
 * windup / active / recover (ticks), combo (light swings in a chain),
 * heavy: multiplier for a charged swing; lunge: forward speed while swinging.
 * Ranged types shoot a shot instead of swinging.
 */
export const WEAPONS = {
  fist: { name: '拳', reach: 1.5, arc: 1.4, dmg: 1, knock: 4, windup: 3, active: 3, recover: 7, combo: 3, heavy: 2, lunge: 2.5 },
  blade: { name: '刀', reach: 2.2, arc: 2.0, dmg: 2, knock: 5, windup: 4, active: 4, recover: 8, combo: 3, heavy: 2.2, lunge: 3 },
  spear: { name: '矛', reach: 3.1, arc: 0.8, dmg: 2, knock: 7, windup: 5, active: 4, recover: 9, combo: 2, heavy: 2, lunge: 4 },
  // a long pole swung wide: less damage than a blade, more reach and a bigger shove
  staff: { name: '杖', reach: 2.6, arc: 2.3, dmg: 1.5, knock: 8, windup: 4, active: 4, recover: 9, combo: 3, heavy: 2, lunge: 2.5 },
  heavy: { name: '锤', reach: 2.5, arc: 2.4, dmg: 4, knock: 11, windup: 9, active: 5, recover: 14, combo: 2, heavy: 1.8, lunge: 2 },
  bow: { name: '弓', ranged: true, dmg: 2, speed: 34, windup: 6, active: 1, recover: 10, combo: 1, heavy: 2, lunge: 0 },
};

const KINDS = new Set(['weapon', 'armor', 'charm', 'food', 'thing']);

/**
 * A normalized item. { id, name, kind: weapon|armor|charm|food|thing, type (weapon type),
 * color, dmg?, reach?, def (armor: share of damage taken away, at most 0.6), heal (food),
 * count (food and things stack), mods: { speed, stamina, maxHp, climb, swim } (charms, armor),
 * text (what the bag says about it) }
 */
export function makeItem(it) {
  const kind = KINDS.has(it?.kind) ? it.kind : 'thing';
  const out = { id: String(it?.id || 'item'), name: String(it?.name || it?.id || '东西'), kind, color: typeof it?.color === 'string' ? it.color : '#c9b48a' };
  if (kind === 'weapon') {
    out.type = WEAPONS[it.type] ? it.type : 'blade';
    const w = WEAPONS[out.type];
    out.dmg = Number.isFinite(it.dmg) ? it.dmg : w.dmg;
    if (!w.ranged) out.reach = Number.isFinite(it.reach) ? it.reach : w.reach;
  }
  if (kind === 'armor') out.def = clamp(Number(it.def) || 0.2, 0, 0.6);
  if (kind === 'food') out.heal = Number.isFinite(it.heal) ? it.heal : 1;
  if (kind === 'food' || kind === 'thing') out.count = Math.max(1, Math.round(Number(it.count) || 1));
  if (it?.mods && typeof it.mods === 'object') {
    out.mods = {};
    for (const k of ['speed', 'stamina', 'maxHp', 'climb', 'swim', 'jump']) if (Number.isFinite(it.mods[k])) out.mods[k] = it.mods[k];
  }
  if (typeof it?.text === 'string') out.text = it.text;
  return out;
}

// ---------------------------------------------------------------- the hero

/**
 * A new hero. pos: feet. Options: maxHp (6), stamina (100), speed (5.5 m/s), jump (8.5 m/s),
 * climb (2.4 m/s, 0 = cannot climb), items (given at the start), equip (item ids to wear).
 */
export function makeHero({ pos, maxHp = 6, stamina = 100, speed = 5.5, jump = 8.5, climb = 2.4, r = 0.4, h = 1.75, items = [], equip = [] } = {}) {
  const hero = {
    body: makeBody({ pos, r, h }),
    yaw: 0,
    hp: maxHp, maxHp, baseMaxHp: maxHp,
    stamina, staminaMax: stamina, baseStamina: stamina, rest: 0, tired: false,
    speed, jumpSpeed: jump, climbSpeed: climb,
    mode: 'walk', act: null, combo: 0, comboUntil: 0, swings: 0, strike: null,
    guard: false, guardSince: -99, invuln: 0, iframes: 0, down: false,
    sprinting: false, dodgeHeld: 0, atkBuf: 0, dodgeBuf: 0, climbing: false, stride: 0,
    bag: [], equip: { weapon: null, armor: null, charm: null },
    lastHurt: -999,
    // where the hero has stood safely, oldest first (the start kept): where a fall may wake them
    trail: Array.isArray(pos) ? [pos.slice()] : [],
  };
  for (const it of items) giveItem({ hero, events: [] }, it, true);
  for (const id of equip) equipItem({ hero, events: [] }, id, true);
  return hero;
}

const itemIn = (hero, id) => hero.bag.find((i) => i.id === id) || null;
/** The equipped weapon (an item), or the bare fist. */
export function weaponOf(hero) {
  const it = hero.equip.weapon && itemIn(hero, hero.equip.weapon);
  return it || { id: 'fist', name: '拳头', kind: 'weapon', type: 'fist', dmg: WEAPONS.fist.dmg, reach: WEAPONS.fist.reach, color: '#e8c9a0' };
}
function mods(hero) {
  const m = { speed: 0, stamina: 0, maxHp: 0, climb: 0, swim: 0, jump: 0 };
  for (const slot of ['armor', 'charm']) {
    const it = hero.equip[slot] && itemIn(hero, hero.equip[slot]);
    if (it?.mods) for (const k of Object.keys(m)) m[k] += it.mods[k] || 0;
  }
  return m;
}
function refreshStats(hero) {
  const m = mods(hero);
  const maxHp = hero.baseMaxHp + m.maxHp;
  if (maxHp !== hero.maxHp) { hero.maxHp = maxHp; hero.hp = Math.min(hero.hp, maxHp); }
  hero.staminaMax = hero.baseStamina + m.stamina;
  hero.stamina = Math.min(hero.stamina, hero.staminaMax);
}

/** Put an item in the bag (food and things stack by id). Returns the bag item. */
export function giveItem(state, item, quiet = false) {
  const hero = state.hero;
  const it = makeItem(item);
  const have = itemIn(hero, it.id);
  if (have && (it.kind === 'food' || it.kind === 'thing')) { have.count += it.count; if (!quiet) emit(state, `hero:loot:${it.id}`); return have; }
  if (have) { let n = 2; while (itemIn(hero, `${it.id}-${n}`)) n++; it.id = `${it.id}-${n}`; }
  hero.bag.push(it);
  // the first weapon or armor found is worn at once
  if (it.kind === 'weapon' && !hero.equip.weapon) equipItem(state, it.id, true);
  if (it.kind === 'armor' && !hero.equip.armor) equipItem(state, it.id, true);
  if (it.kind === 'charm' && !hero.equip.charm) equipItem(state, it.id, true);
  if (!quiet) emit(state, `hero:loot:${it.id}`);
  return it;
}

/** Take n of an item out of the bag (unequips it if it was worn). True if there were enough. */
export function takeItem(state, id, n = 1) {
  const hero = state.hero;
  const it = itemIn(hero, id);
  if (!it) return false;
  if (it.count !== undefined) {
    if (it.count < n) return false;
    it.count -= n;
    if (it.count > 0) return true;
  }
  hero.bag = hero.bag.filter((x) => x !== it);
  for (const s of ['weapon', 'armor', 'charm']) if (hero.equip[s] === id) hero.equip[s] = null;
  refreshStats(hero);
  return true;
}

/** How many of an item (by id) the hero carries. */
export const countItem = (state, id) => { const it = itemIn(state.hero, id); return it ? (it.count ?? 1) : 0; };

/** Wear a weapon, armor or charm, or eat food. Wearing what is worn takes it off (not weapons). */
export function equipItem(state, id, quiet = false) {
  const hero = state.hero;
  const it = itemIn(hero, id);
  if (!it) return false;
  if (it.kind === 'food') {
    if (hero.hp >= hero.maxHp) { if (!quiet) emit(state, 'hero:full'); return false; }
    hero.hp = Math.min(hero.maxHp, hero.hp + it.heal);
    takeItem(state, id, 1);
    if (!quiet) emit(state, 'hero:eat');
    return true;
  }
  if (it.kind === 'thing') return false;
  const slot = it.kind;
  hero.equip[slot] = hero.equip[slot] === id && slot !== 'weapon' ? null : id;
  refreshStats(hero);
  if (!quiet) emit(state, 'hero:equip');
  return true;
}

/** The hotbar: weapons first, then food, in bag order; up to 4 item ids (keys 1-4). */
export function hotbar(hero) {
  const w = hero.bag.filter((i) => i.kind === 'weapon').map((i) => i.id);
  const f = hero.bag.filter((i) => i.kind === 'food').map((i) => i.id);
  return w.concat(f).slice(0, 4);
}

function emit(state, e) { if (Array.isArray(state.events)) state.events.push(e); }

// ---------------------------------------------------------------- input

/**
 * Read one tick of input for a hero game. action: { move: [x, z], a, b, x, y, atk, guard,
 * dodge, use (held booleans), slot (1-4, a hotbar key pressed this tick), equip (an item id
 * chosen in the bag this tick) }. a is jump; b, x, y are the game's own verbs.
 */
export function readHeroInput(state, action) {
  const act = action || {};
  let mx = Number(act.move?.[0]) || 0;
  let mz = Number(act.move?.[1]) || 0;
  const l = Math.sqrt(mx * mx + mz * mz);
  if (l > 1) { mx /= l; mz /= l; }
  if (!state.input) state.input = {};
  const held = {}; const pressed = {}; const released = {};
  for (const k of HERO_BUTTONS) {
    const was = !!state.input[k];
    held[k] = !!act[k];
    pressed[k] = held[k] && !was;
    released[k] = !held[k] && was;
    state.input[k] = held[k];
  }
  const slot = Number.isInteger(act.slot) && act.slot >= 1 && act.slot <= 4 ? act.slot : 0;
  const equip = typeof act.equip === 'string' ? act.equip : null;
  return { move: [mx, mz], moving: l > 0.05, held, pressed, released, slot, equip };
}

// ---------------------------------------------------------------- stepping the hero

const DODGE_COST = 20; const HEAVY_COST = 22; const CLIMB_JUMP_COST = 18;
const SPRINT_DRAIN = 16; const CLIMB_DRAIN = 12; const SWIM_DRAIN = 14;
const DODGE_TICKS = 11; const IFRAMES = 7; const PARRY_TICKS = 6; const HURT_TICKS = 9;
const BUFFER = 6;

function spend(hero, n) {
  hero.stamina = Math.max(0, hero.stamina - n);
  hero.rest = Math.round(0.6 * T);
  if (hero.stamina <= 0) hero.tired = true;
}
const canSpend = (hero, n) => !hero.tired && hero.stamina >= Math.min(n, 1);

/** Height of the surface just ahead of the body (in direction d), or the feet if open. */
function wallAhead(world, b, d, extra, gone) {
  const ax = b.pos[0] + d[0] * (b.r + 0.3); const az = b.pos[2] + d[1] * (b.r + 0.3);
  return floorUnder(world, ax, az, 0.08, b.pos[1] + 60, 60, extra, gone);
}

/** A soft target for a swing: the nearest foe within reach + 2 m, in front if moving, anywhere if standing. */
function softAim(state, hero, reach, cone = 1.2) {
  const b = hero.body;
  let best = null; let bd = Infinity;
  const list = (state.foes || []).filter((f) => f.state !== 'down').map((f) => f.body.pos);
  for (const p of list) {
    const d = distXZ(p, b.pos);
    if (d > reach + 2 || Math.abs(p[1] - b.pos[1]) > 2.5) continue;
    const a = Math.atan2(p[0] - b.pos[0], p[2] - b.pos[2]);
    if (Math.abs(angleDiff(hero.yaw, a)) > cone) continue;
    if (d < bd) { bd = d; best = a; }
  }
  return best;
}

function startSwing(state, hero, heavy, inp) {
  const w = weaponOf(hero);
  const wt = WEAPONS[w.type] || WEAPONS.fist;
  if (inp.moving) hero.yaw = Math.atan2(inp.move[0], inp.move[1]);
  const aim = softAim(state, hero, wt.ranged ? 24 : (w.reach || wt.reach), inp.moving ? 1.2 : Math.PI);
  if (aim !== null) hero.yaw = aim;
  const combo = !heavy && state.tick <= hero.comboUntil ? (hero.combo % wt.combo) + 1 : 1;
  hero.combo = heavy ? 0 : combo;
  hero.swings++;
  hero.act = { kind: heavy ? 'heavy' : 'attack', t: 0, combo, swing: hero.swings, hit: [], held: !heavy && !!inp.held.atk, charge: 0 };
  emit(state, heavy ? 'verb:heavy' : 'verb:attack');
}

function swingTimes(hero, act) {
  const w = weaponOf(hero);
  const wt = WEAPONS[w.type] || WEAPONS.fist;
  const k = act.kind === 'heavy' ? 1.6 : 1;
  const windup = Math.round(wt.windup * (act.kind === 'heavy' ? 1 : (act.combo === 3 ? 1.3 : 1)) * (act.kind === 'heavy' ? 0.7 : 1));
  return { windup, active: Math.round(wt.active * k), recover: Math.round(wt.recover * k), wt, w };
}

// The noClimb the rules gave the last stepHero: the checks ask it which walls are forbidden
// (reach.js). Never read by the game itself and not part of any state.
let climbRule = null;
/** The noClimb option of the last stepHero call (true, a function (x, z) -> bool, or null). */
export function lastClimbRule() { return climbRule; }

/**
 * Advance the hero one tick. opts:
 *   gone      ids of removed world objects (array or Set)
 *   extra     extra solid boxes (doors, platforms)
 *   speed     multiplier on run speed (wind, mud, a cloak), default 1
 *   noClimb   true: no climbing at all; or a function (x, z) -> true for walls that cannot be climbed
 *             (asked about the wall just ahead of the body: ice, hot rock)
 *   swimDepth water deeper than this (m) is swum, default 1.1
 *   beforeMove(hero, inp)  last chance to change velocities before the body moves (glide, lift)
 *   locked    true while the rules take the body over (a cut-scene, being carried)
 * Returns { strike } (the active swing this tick, or null).
 */
export function stepHero(state, world, inp, opts = {}) {
  climbRule = opts.noClimb ?? null;
  const hero = state.hero;
  const b = hero.body;
  const gone = opts.gone || null; const extra = opts.extra || [];
  const m = mods(hero);
  hero.strike = null;
  if (hero.invuln > 0) hero.invuln--;
  if (hero.iframes > 0) hero.iframes--;

  if (hero.down) {
    b.vel[0] *= 0.8; b.vel[2] *= 0.8;
    moveBody(world, b, extra, DT, gone);
    hero.mode = 'down';
    return { strike: null };
  }

  // bag and hotbar
  if (inp.equip) equipItem(state, inp.equip);
  if (inp.slot) { const id = hotbar(hero)[inp.slot - 1]; if (id) equipItem(state, id); }

  // water: deep water is swum, the feet 0.7 m under the surface
  const floor = topAt(world, b.pos[0], b.pos[2], b.pos[1] + 0.6, gone);
  const swim = world.waterLevel - floor > (opts.swimDepth ?? 1.1) && b.pos[1] < world.waterLevel - 0.2;
  noteSafe(state, hero, swim);

  // buffered presses
  if (inp.pressed.atk) hero.atkBuf = BUFFER;
  else if (hero.atkBuf > 0) hero.atkBuf--;
  // a tap of dodge rolls (on release); holding it sprints
  if (inp.released.dodge && hero.dodgeHeld <= 8) hero.dodgeBuf = BUFFER;
  else if (hero.dodgeBuf > 0) hero.dodgeBuf--;
  hero.dodgeHeld = inp.held.dodge ? hero.dodgeHeld + 1 : 0;

  // the current action
  let act = hero.act;
  if (act) {
    act.t++;
    if (act.kind === 'attack' || act.kind === 'heavy') {
      const { windup, active, recover, wt, w } = swingTimes(hero, act);
      if (act.kind === 'attack' && act.held && !inp.held.atk) act.held = false;
      // holding the button through the windup turns a light swing into a charge
      if (act.kind === 'attack' && act.combo === 1 && act.held && act.t >= windup && canSpend(hero, HEAVY_COST)) {
        hero.act = act = { kind: 'charge', t: 0, swing: act.swing, hit: [], charge: 0 };
      } else if (act.t > windup && act.t <= windup + active) {
        if (wt.ranged) {
          if (act.t === windup + 1) shoot(state, hero, w, act.kind === 'heavy');
        } else {
          const reach = (w.reach || wt.reach) * (act.kind === 'heavy' ? 1.15 : 1);
          const dmg = (w.dmg ?? wt.dmg) * (act.kind === 'heavy' ? wt.heavy : act.combo === 3 ? 1.5 : 1);
          hero.strike = { swing: act.swing, pos: b.pos.slice(), yaw: hero.yaw, reach, arc: (act.kind === 'heavy' ? Math.max(wt.arc, 2.4) : wt.arc), dmg, knock: wt.knock * (act.kind === 'heavy' ? 1.6 : 1), heavy: act.kind === 'heavy', type: w.type };
        }
      } else if (act.t > windup + active + recover) {
        hero.act = act = null;
        hero.comboUntil = state.tick + 10;
      }
      // the next light swing can start during the recovery (a combo)
      if (act && (act.kind === 'attack') && act.t > windup + active + 2 && hero.atkBuf > 0 && act.combo < wt.combo) {
        hero.atkBuf = 0; hero.comboUntil = state.tick + 1; startSwing(state, hero, false, inp); act = hero.act;
      }
    } else if (act.kind === 'charge') {
      act.charge++;
      if (act.charge % 6 === 0) spend(hero, 2);
      if (inp.moving) hero.yaw = turnToward(hero.yaw, Math.atan2(inp.move[0], inp.move[1]), 6 * DT);
      if (!inp.held.atk || act.charge > 3 * T) {
        spend(hero, HEAVY_COST);
        startSwing(state, hero, true, { ...inp, moving: false });
        act = hero.act;
      }
    } else if (act.kind === 'dodge') {
      if (act.t >= DODGE_TICKS) hero.act = act = null;
    } else if (act.kind === 'hurt') {
      if (act.t >= act.len) hero.act = act = null;
    }
  }

  // dodge: can cancel the recovery of a swing; holding the button after it sprints
  const inRecovery = act && (act.kind === 'attack' || act.kind === 'heavy') && act.t > swingTimes(hero, act).windup + swingTimes(hero, act).active;
  if (hero.dodgeBuf > 0 && (!act || inRecovery) && b.onGround && !swim && canSpend(hero, DODGE_COST)) {
    hero.dodgeBuf = 0;
    const d = inp.moving ? [inp.move[0], inp.move[1]] : [-Math.sin(hero.yaw), -Math.cos(hero.yaw)];
    const l = Math.hypot(d[0], d[1]) || 1;
    if (inp.moving) hero.yaw = Math.atan2(d[0], d[1]);
    hero.act = act = { kind: 'dodge', t: 0, dir: [d[0] / l, d[1] / l], back: !inp.moving };
    hero.iframes = IFRAMES;
    spend(hero, DODGE_COST);
    emit(state, 'verb:dodge');
  }

  // attack
  if (hero.atkBuf > 0 && !act && !hero.climbing) {
    hero.atkBuf = 0;
    startSwing(state, hero, false, inp);
    act = hero.act;
  }

  // guard
  const wasGuard = hero.guard;
  hero.guard = !!inp.held.guard && !act && b.onGround && !swim && !hero.tired;
  if (hero.guard && !wasGuard) { hero.guardSince = state.tick; emit(state, 'verb:guard'); }

  // facing and speed
  const run = hero.speed * (1 + m.speed) * (opts.speed ?? 1);
  hero.sprinting = !act && !hero.guard && inp.moving && hero.dodgeHeld > 8 && canSpend(hero, 1) && (b.onGround || swim);
  let tx = 0; let tz = 0; let accel = (b.onGround ? 40 : swim ? 20 : 10) * DT;
  if (opts.locked) {
    // the rules have the body
  } else if (act && act.kind === 'dodge') {
    const k = act.t < DODGE_TICKS - 3 ? 9.5 : 3;
    tx = act.dir[0] * k; tz = act.dir[1] * k; accel = 80 * DT;
  } else if (act && (act.kind === 'attack' || act.kind === 'heavy')) {
    const { windup, active, wt } = swingTimes(hero, act);
    const lunge = act.t <= windup + active ? wt.lunge * (act.kind === 'heavy' ? 1.3 : 1) : 0;
    tx = Math.sin(hero.yaw) * lunge; tz = Math.cos(hero.yaw) * lunge; accel = 60 * DT;
    if (!b.onGround) { tx = b.vel[0]; tz = b.vel[2]; }
  } else if (act && act.kind === 'charge') {
    tx = inp.move[0] * run * 0.25; tz = inp.move[1] * run * 0.25;
  } else if (act && act.kind === 'hurt') {
    tx = b.vel[0]; tz = b.vel[2]; accel = 12 * DT;
  } else {
    const sp = swim ? (hero.sprinting ? 5 : 3) * (1 + m.swim) : hero.guard ? run * 0.4 : hero.sprinting ? run * 1.55 : run;
    tx = inp.move[0] * sp; tz = inp.move[1] * sp;
    if (inp.moving && !hero.climbing) hero.yaw = turnToward(hero.yaw, Math.atan2(inp.move[0], inp.move[1]), (hero.guard ? 5 : 12) * DT);
  }
  if (hero.sprinting) spend(hero, (swim ? SWIM_DRAIN : SPRINT_DRAIN) * DT);

  // climbing: push into a wall taller than a step; stamina drains; at the top, mantle over
  const free = !act && !opts.locked && !swim;
  const climbSpeed = hero.climbSpeed * (1 + m.climb);
  let climbing = false;
  if (free && inp.moving && climbSpeed > 0 && opts.noClimb !== true && !hero.guard) {
    const d = [inp.move[0], inp.move[1]];
    const l = Math.hypot(d[0], d[1]) || 1;
    const dir = [d[0] / l, d[1] / l];
    const top = wallAhead(world, b, dir, extra, gone);
    // noClimb(x, z) is asked about the wall itself, just ahead of the body
    const banned = typeof opts.noClimb === 'function' && opts.noClimb(b.pos[0] + dir[0] * (b.r + 0.3), b.pos[2] + dir[1] * (b.r + 0.3));
    const tall = top - b.pos[1] > b.step + 0.05;
    const into = !banned && (hero.climbing || b.hitWall || !b.onGround) && tall;
    // pushing against a wall the rules forbid: say so once, after half a second
    if (banned && b.hitWall && tall) { hero.pushT = (hero.pushT || 0) + 1; if (hero.pushT === 15) emit(state, 'hero:noclimb'); } else hero.pushT = 0;
    if (into && canSpend(hero, 1)) {
      climbing = true;
      hero.yaw = Math.atan2(dir[0], dir[1]);
      if (top - b.pos[1] < 0.9) {
        // mantle: over the edge
        b.vel[1] = Math.max(b.vel[1], 5.5);
        tx = dir[0] * 3; tz = dir[1] * 3;
        climbing = false;
      } else {
        tx = dir[0] * 1.2; tz = dir[1] * 1.2; accel = 60 * DT;
        b.vel[1] = climbSpeed + world.gravity * b.grav * DT;
        spend(hero, CLIMB_DRAIN * DT);
        if (!hero.climbing) emit(state, 'verb:climb');
      }
    } else if (into && !hero.tired) {
      // too little breath for a climb: rest until a third is back, or every try ends a hand's width up
      hero.tired = true;
      if (!hero.climbing) emit(state, 'hero:tired');
    }
  }
  if (hero.climbing && !climbing && hero.tired) emit(state, 'hero:tired');
  hero.climbing = climbing;

  // jump (and the climbing jump: a burst up the wall)
  if (inp.pressed.a && !opts.locked && (!act || act.kind === 'charge')) {
    if (climbing && canSpend(hero, CLIMB_JUMP_COST)) {
      b.vel[1] = climbSpeed * 3.2; spend(hero, CLIMB_JUMP_COST); emit(state, 'verb:jump');
    } else if (b.onGround || swim) {
      b.vel[1] = hero.jumpSpeed * (1 + m.jump) + (swim ? 2 : 0); b.onGround = false; emit(state, 'verb:jump');
      if (act && act.kind === 'charge') hero.act = act = null;
    }
  }

  b.vel[0] = approach(b.vel[0], tx, accel);
  b.vel[2] = approach(b.vel[2], tz, accel);
  if (swim && !inp.pressed.a && b.vel[1] < 4) b.vel[1] = clamp((world.waterLevel - 0.7 - b.pos[1]) * 4, -3, 3) + world.gravity * DT;
  if (opts.beforeMove) opts.beforeMove(hero, inp, { swim, climbing });
  moveBody(world, b, extra, DT, gone);
  if (swim && b.hitWall && inp.moving) b.vel[1] = Math.max(b.vel[1], 10);

  // stamina comes back after a short rest; tired until a third is back
  if (hero.rest > 0) hero.rest--;
  else if (!climbing && !hero.sprinting && !(act && act.kind === 'charge')) hero.stamina = Math.min(hero.staminaMax, hero.stamina + (b.onGround || swim ? 34 : 12) * DT);
  if (hero.tired && hero.stamina >= hero.staminaMax * 0.33) hero.tired = false;

  // the stride drives the walk cycle in the view
  hero.stride = (hero.stride + Math.hypot(b.vel[0], b.vel[2]) * DT) % 1000;

  // loot within reach is picked up
  if (state.loot && state.loot.length) {
    const keep = [];
    for (const l of state.loot) {
      if (Math.hypot(l.pos[0] - b.pos[0], l.pos[2] - b.pos[2]) < 1.4 && Math.abs(l.pos[1] - b.pos[1]) < 2) giveItem(state, l.item);
      else keep.push(l);
    }
    if (keep.length !== state.loot.length) state.loot = keep;
  }

  hero.mode = hero.down ? 'down' : act ? (act.kind === 'charge' ? 'heavy' : act.kind) : climbing ? 'climb' : swim ? 'swim' : !b.onGround ? 'air' : hero.guard ? 'guard' : hero.sprinting ? 'sprint' : Math.hypot(b.vel[0], b.vel[2]) > 0.5 ? 'run' : 'walk';
  return { strike: hero.strike };
}

// ---------------------------------------------------------------- strikes

/** The hero's active swing this tick ({ swing, pos, yaw, reach, arc, dmg, knock, heavy, type }) or null. */
export const heroStrike = (state) => state.hero?.strike || null;

/** True if a point is inside a strike's area (height within 2.2 m of the hero's feet). */
export function inStrike(strike, p, r = 0.4) {
  if (!strike) return false;
  const dx = p[0] - strike.pos[0]; const dz = p[2] - strike.pos[2];
  const d = Math.hypot(dx, dz);
  if (d > strike.reach + r || p[1] > strike.pos[1] + 2.4 || p[1] < strike.pos[1] - 2.2) return false;
  if (d < r + 0.3) return true;
  return Math.abs(angleDiff(strike.yaw, Math.atan2(dx, dz))) <= strike.arc / 2 + Math.atan2(r, d);
}

/**
 * Let anything be hit by the hero's swing: true once per swing for a given id when its body
 * (or { pos, r }) is inside the strike. Returns the strike or null.
 */
export function struck(state, id, body) {
  const s = state.hero?.strike;
  const act = state.hero?.act;
  if (!s || !act || act.hit.includes(id)) return null;
  if (!inStrike(s, body.pos, body.r ?? 0.4)) return null;
  act.hit.push(id);
  return s;
}

/**
 * Hurt the hero. from: where the blow comes from ([x, y, z] or null); options: knock (m/s),
 * unblockable (fire, falls, poison), by (a foe, which a parry staggers).
 * Returns 'dodged' | 'immune' | 'parried' | 'blocked' | 'hit' | 'down'.
 */
export function hurtHero(state, amount, from = null, { knock = 6, unblockable = false, by = null, byId = null } = {}) {
  const hero = state.hero;
  const b = hero.body;
  if (hero.down) return 'immune';
  if (hero.iframes > 0 && !unblockable) { emit(state, 'hero:dodged'); return 'dodged'; }
  if (hero.invuln > 0) return 'immune';
  const facing = from ? Math.abs(angleDiff(hero.yaw, Math.atan2(from[0] - b.pos[0], from[2] - b.pos[2]))) < 1.1 : false;
  const away = from ? (() => { const dx = b.pos[0] - from[0]; const dz = b.pos[2] - from[2]; const l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; })() : [0, 0];
  if (hero.guard && facing && !unblockable) {
    if (state.tick - hero.guardSince <= PARRY_TICKS) {
      emit(state, 'hero:parried'); emit(state, 'hit');
      if (by) staggerFoe(state, by, Math.round(1.4 * T));
      return 'parried';
    }
    spend(hero, 14 * amount);
    b.vel[0] = away[0] * knock * 0.4; b.vel[2] = away[1] * knock * 0.4;
    if (hero.stamina > 0) { emit(state, 'hero:blocked'); return 'blocked'; }
    // guard broken: half the blow gets through
    amount *= 0.5;
  }
  const armor = hero.equip.armor && itemIn(hero, hero.equip.armor);
  const dmg = Math.max(0.25, Math.round(amount * (1 - (armor?.def || 0)) * 4) / 4);
  hero.hp = Math.max(0, hero.hp - dmg);
  // who it was (a kit foe's id, a shot's owner), null for the world's own hurts: the checks read it
  hero.lastHurtBy = by?.id ?? byId ?? null;
  hero.invuln = Math.round(0.8 * T);
  hero.lastHurt = state.tick;
  hero.climbing = false;
  hero.act = { kind: 'hurt', t: 0, len: HURT_TICKS, hit: [] };
  if (from) { b.vel[0] = away[0] * knock; b.vel[2] = away[1] * knock; b.vel[1] = Math.max(b.vel[1], 3); }
  emit(state, 'hero:hit'); emit(state, 'hit');
  if (hero.hp <= 0) { hero.down = true; hero.act = null; hero.mode = 'down'; emit(state, 'hero:down'); return 'down'; }
  return 'hit';
}

// ---- where a fall wakes the hero: somewhere they have been (docs/13: the engine guarantees it)
const TRAIL_STEP_M = 25; const TRAIL_MAX = 48; const WAKE_FAR_M = 100;
function noteSafe(state, hero, swim) {
  const b = hero.body;
  if (!Array.isArray(hero.trail)) hero.trail = [];
  if (!hero.trail.length) { hero.trail.push(b.pos.slice()); return; }
  if (swim || !b.onGround || hero.down || (state.tick ?? 0) - (hero.lastHurt ?? -999) < 3 * T) return;
  const last = hero.trail[hero.trail.length - 1];
  if (Math.hypot(b.pos[0] - last[0], b.pos[2] - last[2]) < TRAIL_STEP_M) return;
  hero.trail.push(b.pos.map((v) => Math.round(v * 10) / 10));
  if (hero.trail.length > TRAIL_MAX) hero.trail.splice(1, 1);
}
/** The rules' wake point, unless it is far (100 m) from everywhere the hero has stood: then the nearest such place to it. */
export function wakeAt(hero, pos) {
  const trail = Array.isArray(hero.trail) ? hero.trail : [];
  if (!trail.length) return pos;
  const d = (p) => Math.hypot(p[0] - pos[0], p[2] - pos[2]);
  if (trail.some((p) => d(p) <= WAKE_FAR_M)) return pos;
  return trail.reduce((best, p) => (d(p) < d(best) ? p : best));
}

/**
 * Stand the hero up again at pos (after being knocked down): full health, a moment of safety.
 * A pos far from everywhere the hero has stood is taken as the nearest place they have been (wakeAt).
 */
export function reviveHero(state, pos, hp = null) {
  const hero = state.hero;
  hero.down = false;
  hero.hp = hp ?? hero.maxHp;
  hero.body.pos = wakeAt(hero, pos).slice();
  hero.body.vel = [0, 0, 0];
  hero.act = null; hero.climbing = false; hero.guard = false;
  hero.stamina = hero.staminaMax; hero.tired = false;
  hero.invuln = 3 * T;
}

// ---------------------------------------------------------------- what the player reads

/** The keys the browser shell gives the hero's buttons (and the kit's own: J attack, K guard, Shift dodge, E use). */
export const HERO_KEYS = { a: 'Space', b: 'L', x: 'U', y: 'I' };
// a button letter standing as a word before Chinese: "B 花一点水", "按住 X 开渠", "（Y 键吹）"
const BUTTON_IN_TEXT = /(^|[\s，。：；、（(]|按住?)([BXYbxy])(\s*(?:键\s*)?)(?=[\u4e00-\u9fff])/g;

/** A text the player reads with the button names (B, X, Y) written as the keys they press. */
export function keysInText(text, keys = HERO_KEYS) {
  return typeof text === 'string' ? text.replace(BUTTON_IN_TEXT, (m, pre, b, gap) => `${pre}${keys[b.toLowerCase()] || b}${gap}`) : text;
}

/** observe() with its prompt, messages and journal written in the keys the player presses. */
export function keysInObs(obs, keys = HERO_KEYS) {
  if (!obs || typeof obs !== 'object') return obs;
  const t = (x) => keysInText(x, keys);
  return {
    ...obs,
    prompt: t(obs.prompt),
    messages: Array.isArray(obs.messages) ? obs.messages.map(t) : obs.messages,
    journal: Array.isArray(obs.journal) ? obs.journal.map((j) => (j && typeof j === 'object' ? { ...j, title: t(j.title), text: t(j.text) } : j)) : obs.journal,
  };
}

// ---------------------------------------------------------------- shots

function shoot(state, hero, w, heavy) {
  if (!state.shots) state.shots = [];
  const b = hero.body;
  const sp = (WEAPONS[w.type]?.speed || 30) * (heavy ? 1.3 : 1);
  state.shots.push({
    id: `shot-${state.tick}-${state.shots.length}`, from: 'hero', pos: [b.pos[0] + Math.sin(hero.yaw) * 0.6, b.pos[1] + 1.35, b.pos[2] + Math.cos(hero.yaw) * 0.6],
    vel: [Math.sin(hero.yaw) * sp, 1.5, Math.cos(hero.yaw) * sp], dmg: (w.dmg ?? 2) * (heavy ? 2 : 1), knock: heavy ? 8 : 4, ttl: Math.round(1.6 * T), color: w.color, swing: hero.swings,
  });
}

/** A shot from a foe (or a trap) toward a point. */
export function fireShot(state, from, to, { speed = 22, dmg = 1, owner = null, color = '#d8cfb8', arc = true } = {}) {
  if (!state.shots) state.shots = [];
  const dx = to[0] - from[0]; const dy = to[1] - from[1]; const dz = to[2] - from[2];
  const d = Math.hypot(dx, dz) || 1;
  const t = d / speed;
  state.shots.push({ id: `shot-${state.tick}-${state.shots.length}-${owner || 'x'}`, from: 'foe', owner, pos: from.slice(), vel: [dx / t, arc ? dy / t + 0.5 * 6 * t : dy / t, dz / t], dmg, knock: 4, ttl: Math.round(Math.min(3, t + 0.6) * T), color });
}

/** Move shots; a hero shot hits foes (and whatever `hits(shot)` says), a foe shot hits the hero. */
export function stepShots(state, world, opts = {}) {
  if (!state.shots || !state.shots.length) return;
  const keep = [];
  for (const s of state.shots) {
    s.ttl--;
    s.vel[1] -= 6 * DT;
    const n = [s.pos[0] + s.vel[0] * DT, s.pos[1] + s.vel[1] * DT, s.pos[2] + s.vel[2] * DT];
    let dead = s.ttl <= 0 || n[1] < columnHeight(world, n[0], n[2]) || !lineOfSight(world, s.pos, n);
    if (!dead && s.from === 'hero') {
      for (const f of state.foes || []) {
        if (f.state === 'down') continue;
        const c = [f.body.pos[0], f.body.pos[1] + f.body.h / 2, f.body.pos[2]];
        if (Math.hypot(c[0] - n[0], c[2] - n[2]) < f.body.r + 0.35 && Math.abs(c[1] - n[1]) < f.body.h / 2 + 0.3) {
          damageFoe(state, f, s.dmg, s.pos, s.knock); dead = true; break;
        }
      }
      if (!dead && opts.hits && opts.hits(s, n)) dead = true;
    } else if (!dead && s.from === 'foe') {
      const hb = state.hero.body;
      if (Math.hypot(hb.pos[0] - n[0], hb.pos[2] - n[2]) < hb.r + 0.35 && n[1] > hb.pos[1] - 0.2 && n[1] < hb.pos[1] + hb.h + 0.2) {
        hurtHero(state, s.dmg, s.pos, { knock: s.knock, byId: s.owner ?? null });
        dead = true;
      }
    }
    s.pos = n;
    if (!dead) keep.push(s);
  }
  state.shots = keep;
}

// ---------------------------------------------------------------- foes

/**
 * Foe types: how a ready-made enemy behaves. A game names its own foes (a name, colour,
 * size, numbers) on top of one of these.
 */
export const FOES = {
  brute: { hp: 8, dmg: 2, speed: 3.2, reach: 2.4, windup: 16, active: 5, recover: 22, notice: 16, knock: 9, lunge: 3, poise: 3, shape: 'humanoid', size: [1.1, 2.2, 1.1], weapon: 'heavy' },
  skirmisher: { hp: 4, dmg: 1, speed: 5.0, reach: 1.9, windup: 10, active: 4, recover: 14, notice: 18, knock: 5, lunge: 5, poise: 1, shape: 'humanoid', size: [0.8, 1.8, 0.8], weapon: 'blade' },
  archer: { hp: 3, dmg: 1, speed: 3.8, reach: 20, windup: 22, active: 1, recover: 30, notice: 24, knock: 4, lunge: 0, poise: 1, keep: 11, ranged: true, shape: 'humanoid', size: [0.8, 1.8, 0.8], weapon: 'bow' },
  beast: { hp: 3, dmg: 1, speed: 6.2, reach: 1.7, windup: 12, active: 8, recover: 18, notice: 18, knock: 5, lunge: 9, poise: 1, flee: 0.34, shape: 'beast', size: [0.8, 1.0, 1.5] },
};

// each foe owns its drops: foes made from one def must not share an object, or a JSON copy of the
// state (which splits them) plays on differently
const plainCopy = (v) => JSON.parse(JSON.stringify(v));

/**
 * Add a foe. def: { type: brute|skirmisher|archer|beast, name, color, size, hp, dmg, speed,
 * notice, drops: [{ item, chance }], respawn (seconds; 0 = stays down), roam (m around home),
 * tags }. Returns the foe.
 */
export function addFoe(state, def, pos, id) {
  if (!state.foes) state.foes = [];
  const base = FOES[def?.type] || FOES.skirmisher;
  const size = Array.isArray(def?.size) && def.size.length === 3 ? def.size : base.size;
  const f = {
    id: id || `foe-${state.foes.length}`, type: FOES[def?.type] ? def.type : 'skirmisher', name: def?.name || '敌人', kind: def?.kind || def?.type || 'foe',
    color: def?.color || '#7a5c4f', size: size.slice(), shape: base.shape, weapon: def?.weapon ?? base.weapon ?? null,
    hp: def?.hp ?? base.hp, maxHp: def?.hp ?? base.hp, dmg: def?.dmg ?? base.dmg, speed: def?.speed ?? base.speed, notice: def?.notice ?? base.notice,
    reach: def?.reach ?? base.reach, drops: Array.isArray(def?.drops) ? plainCopy(def.drops) : [], respawn: Number.isFinite(def?.respawn) ? def.respawn : 120,
    roam: def?.roam ?? 22, tags: Array.isArray(def?.tags) ? def.tags.slice() : [],
    body: makeBody({ pos, r: Math.max(0.3, Math.min(size[0], size[2]) / 2), h: size[1] }),
    yaw: 0, home: [pos[0], pos[1], pos[2]], goal: null, state: 'idle', t: 0, hit: false, poise: base.poise, flinch: 0, hurtAt: -999, downAt: -999, threat: null,
  };
  state.foes.push(f);
  return f;
}

// a foe's stagger and fall are news only near the hero: farther away (the world's fire, the tide) they
// carry ':away', which no message table names, so the player is not told of things out of sight
export const FOE_NEWS_M = 40;
function foeNews(state, f, name) {
  const h = state.hero?.body?.pos;
  emit(state, h && distXZ(f.body.pos, h) > FOE_NEWS_M ? `${name}:away` : name);
}

function staggerFoe(state, f, ticks) {
  if (f.state === 'down') return;
  f.state = 'stagger'; f.t = ticks;
  foeNews(state, f, 'foe:stagger');
}

/** Hurt a foe (by the hero or the world: fire, a falling rock). Returns true if it went down. */
export function damageFoe(state, f, dmg, from = null, knock = 5, { heavy = false } = {}) {
  if (f.state === 'down') return false;
  const base = FOES[f.type] || FOES.skirmisher;
  const mult = f.state === 'stagger' ? 1.5 : 1;
  f.hp = Math.max(0, f.hp - dmg * mult);
  f.hurtAt = state.tick;
  if (from) {
    const dx = f.body.pos[0] - from[0]; const dz = f.body.pos[2] - from[2]; const l = Math.hypot(dx, dz) || 1;
    const k = knock / Math.max(0.6, f.size[1] / 1.8);
    f.body.vel[0] = (dx / l) * k; f.body.vel[2] = (dz / l) * k; f.body.vel[1] = Math.max(f.body.vel[1], heavy ? 4 : 2);
  }
  emit(state, 'foe:hit'); emit(state, 'hit');
  if (f.hp <= 0) {
    f.state = 'down'; f.t = Math.round(f.respawn * T); f.downAt = state.tick;
    foeNews(state, f, 'foe:down');
    for (const d of f.drops) {
      if (rand(state) < (d.chance ?? 1)) {
        if (!state.loot) state.loot = [];
        const a = rand(state) * Math.PI * 2;
        state.loot.push({ id: `loot-${state.tick}-${state.loot.length}`, item: makeItem(d.item), pos: [f.body.pos[0] + Math.sin(a) * 0.8, f.body.pos[1], f.body.pos[2] + Math.cos(a) * 0.8] });
      }
    }
    return true;
  }
  // a hit stops a weak foe's windup; a heavy blow or enough hits stagger anyone
  f.flinch += heavy ? 3 : 1;
  if (heavy || f.flinch >= base.poise + 1) { f.flinch = 0; staggerFoe(state, f, heavy ? 24 : 14); }
  else if (f.state === 'windup' && base.poise <= 1) { f.state = 'recover'; f.t = 8; }
  if (f.state === 'idle' || f.state === 'roam') { f.state = 'chase'; emit(state, 'foe:notice'); }
  return false;
}

/** Drop an item on the ground (rules: a chest opened, a find). */
export function dropLoot(state, item, pos) {
  if (!state.loot) state.loot = [];
  const l = { id: `loot-${state.tick}-${state.loot.length}`, item: makeItem(item), pos: pos.slice() };
  state.loot.push(l);
  return l;
}

const toward = (f, p) => Math.atan2(p[0] - f.body.pos[0], p[2] - f.body.pos[2]);

/**
 * Advance every foe one tick and land the hero's swing on them. opts:
 *   gone, extra   as for stepHero
 *   near          foes farther than this from the hero sleep (default 220 m)
 *   fear(foe)     [x, z] of something this foe runs from now (fire, light), or null
 *   calm(foe)     true if this foe must not attack now (a truce, the hero in a safe place)
 */
export function stepFoes(state, world, opts = {}) {
  if (!state.foes || !state.foes.length) return;
  const hero = state.hero; const hb = hero.body;
  const near = opts.near ?? 220; const gone = opts.gone || null; const extra = opts.extra || [];
  const strike = hero.strike;
  for (const [k, f] of state.foes.entries()) {
    const base = FOES[f.type] || FOES.skirmisher;
    // rules that move a foe's home often write it as [x, z]: the kit keeps [x, y, z]
    if (!Array.isArray(f.home) || !(f.home.length === 3 && f.home.every(Number.isFinite))) {
      const h = Array.isArray(f.home) ? f.home : [];
      f.home = h.length === 2 && h.every(Number.isFinite) ? [h[0], f.body.pos[1], h[1]] : f.body.pos.slice();
    }
    const dHero = distXZ(f.body.pos, hb.pos);
    if (f.state === 'down') {
      if (f.respawn > 0 && --f.t <= 0) {
        if (distXZ(f.home, hb.pos) > 60) {
          f.state = 'idle'; f.hp = f.maxHp; f.body.pos = [f.home[0], topAt(world, f.home[0], f.home[2], Infinity, gone), f.home[2]]; f.body.vel = [0, 0, 0];
          emit(state, 'foe:respawn');
        } else f.t = 5 * T;
      }
      continue;
    }
    if (dHero > near) {
      if ((state.tick + k) % 30 === 0 && distXZ(f.body.pos, f.home) > 3) { f.body.pos = [f.home[0], topAt(world, f.home[0], f.home[2], Infinity, gone), f.home[2]]; f.state = 'idle'; }
      continue;
    }
    // the hero's swing
    if (strike) { const s = struck(state, f.id, f.body); if (s) damageFoe(state, f, s.dmg, s.pos, s.knock, { heavy: s.heavy }); }
    if (f.state === 'down') continue;
    if (f.t > 0) f.t--;
    const fear = opts.fear ? opts.fear(f) : null;
    const calm = (opts.calm && opts.calm(f)) || hero.down;
    let goal = null; let speed = 0;
    if (fear && f.state !== 'stagger') { f.state = 'flee'; f.t = Math.max(f.t, 2 * T); f.threat = [fear[0], fear[1]]; }
    const sees = dHero < f.notice && Math.abs(hb.pos[1] - f.body.pos[1]) < 8 && lineOfSight(world, [f.body.pos[0], f.body.pos[1] + f.body.h * 0.8, f.body.pos[2]], [hb.pos[0], hb.pos[1] + 1.4, hb.pos[2]]);
    switch (f.state) {
      case 'stagger':
        f.body.vel[0] *= 0.85; f.body.vel[2] *= 0.85;
        if (f.t <= 0) { f.state = 'recover'; f.t = 6; }
        break;
      case 'flee': {
        const th = f.threat || [hb.pos[0], hb.pos[2]];
        const dx = f.body.pos[0] - th[0]; const dz = f.body.pos[2] - th[1]; const l = Math.hypot(dx, dz) || 1;
        goal = [f.body.pos[0] + (dx / l) * 10, f.body.pos[2] + (dz / l) * 10]; speed = f.speed * 1.1;
        if (f.t <= 0) { f.state = 'roam'; f.threat = null; }
        break;
      }
      case 'chase': {
        if (calm || dHero > f.notice * 2.2 || distXZ(f.body.pos, f.home) > 90) { f.state = 'roam'; f.goal = null; break; }
        if (base.flee && f.hp <= f.maxHp * base.flee) { f.state = 'flee'; f.t = 6 * T; f.threat = [hb.pos[0], hb.pos[2]]; break; }
        f.yaw = toward(f, hb.pos);
        const reach = f.reach + hb.r;
        if (base.ranged) {
          if (dHero < base.keep * 0.6) { goal = [f.body.pos[0] - (hb.pos[0] - f.body.pos[0]), f.body.pos[2] - (hb.pos[2] - f.body.pos[2])]; speed = f.speed; }
          else if (dHero > reach * 0.9) { goal = [hb.pos[0], hb.pos[2]]; speed = f.speed; }
          if (dHero <= reach && sees && f.t <= 0) { f.state = 'windup'; f.t = base.windup; emit(state, 'foe:windup'); }
        } else {
          goal = [hb.pos[0], hb.pos[2]]; speed = f.speed;
          if (dHero <= reach + 0.3 && f.t <= 0) { f.state = 'windup'; f.t = base.windup; emit(state, 'foe:windup'); }
        }
        break;
      }
      case 'windup':
        f.yaw = turnToward(f.yaw, toward(f, hb.pos), 4 * DT);
        if (f.t <= 0) {
          if (base.ranged) {
            fireShot(state, [f.body.pos[0], f.body.pos[1] + f.body.h * 0.75, f.body.pos[2]], [hb.pos[0] + hb.vel[0] * 0.3, hb.pos[1] + 1, hb.pos[2] + hb.vel[2] * 0.3], { dmg: f.dmg, owner: f.id, speed: 24 });
            f.state = 'recover'; f.t = base.recover;
          } else {
            f.state = 'strike'; f.t = base.active; f.hit = false;
            f.body.vel[0] = Math.sin(f.yaw) * base.lunge; f.body.vel[2] = Math.cos(f.yaw) * base.lunge;
            if (f.shape === 'beast') f.body.vel[1] = 2.5;
          }
        }
        break;
      case 'strike': {
        if (!f.hit) {
          const dx = hb.pos[0] - f.body.pos[0]; const dz = hb.pos[2] - f.body.pos[2];
          const d = Math.hypot(dx, dz);
          const inArc = d <= f.reach + hb.r + 0.2 && Math.abs(angleDiff(f.yaw, Math.atan2(dx, dz))) < 1.0 && Math.abs(hb.pos[1] - f.body.pos[1]) < 2;
          if (inArc) { f.hit = true; hurtHero(state, f.dmg, f.body.pos, { knock: base.knock, by: f }); }
        }
        if (f.state === 'strike' && f.t <= 0) { f.state = 'recover'; f.t = base.recover; }
        break;
      }
      case 'recover':
        f.body.vel[0] *= 0.8; f.body.vel[2] *= 0.8;
        if (f.t <= 0) f.state = sees && !calm ? 'chase' : 'roam';
        break;
      default: { // idle, roam
        if (sees && !calm) { f.state = 'chase'; f.t = 12; emit(state, 'foe:notice'); break; }
        if (!f.goal || Math.hypot(f.goal[0] - f.body.pos[0], f.goal[1] - f.body.pos[2]) < 1.5 || (state.tick + k) % 300 === 0) {
          const a = rand(state) * Math.PI * 2; const r = rand(state) * f.roam;
          f.goal = [f.home[0] + Math.sin(a) * r, f.home[2] + Math.cos(a) * r];
          f.state = rand(state) < 0.4 ? 'idle' : 'roam';
        }
        if (f.state === 'roam') { goal = f.goal; speed = f.speed * 0.4; }
      }
    }
    if (goal && f.state !== 'strike' && f.state !== 'stagger') {
      const dx = goal[0] - f.body.pos[0]; const dz = goal[1] - f.body.pos[2]; const l = Math.hypot(dx, dz);
      const tx = l > 0.6 ? (dx / l) * speed : 0; const tz = l > 0.6 ? (dz / l) * speed : 0;
      f.body.vel[0] = approach(f.body.vel[0], tx, 30 * DT); f.body.vel[2] = approach(f.body.vel[2], tz, 30 * DT);
      if (l > 0.6 && f.state !== 'chase' && f.state !== 'windup') f.yaw = Math.atan2(dx, dz);
    } else if (f.state !== 'strike' && f.state !== 'stagger') { f.body.vel[0] *= 0.7; f.body.vel[2] *= 0.7; }
    moveBody(world, f.body, extra, DT, gone);
    if (f.body.hitWall && f.body.onGround && speed > 0) f.body.vel[1] = 6.5;
    // the sea or a fall out of the world: home again
    if (f.body.pos[1] < world.waterLevel - 3 || f.body.pos[1] < -50) { f.body.pos = [f.home[0], topAt(world, f.home[0], f.home[2], Infinity, gone), f.home[2]]; f.body.vel = [0, 0, 0]; f.state = 'idle'; }
    // foes do not stand inside the hero
    const dx = f.body.pos[0] - hb.pos[0]; const dz = f.body.pos[2] - hb.pos[2]; const dd = Math.hypot(dx, dz); const min = f.body.r + hb.r;
    if (dd < min && dd > 1e-6 && Math.abs(f.body.pos[1] - hb.pos[1]) < 1.6) { f.body.pos[0] = hb.pos[0] + (dx / dd) * min; f.body.pos[2] = hb.pos[2] + (dz / dd) * min; }
  }
}

// ---------------------------------------------------------------- what the screen needs

/** How long the hero's current action is, for the view's animation. */
function animOf(hero) {
  const a = hero.act;
  if (hero.down) return { name: 'down', t: 0, len: 1 };
  if (!a) return { name: hero.mode, t: 0, len: 1 };
  if (a.kind === 'attack' || a.kind === 'heavy') {
    const { windup, active, recover, w } = swingTimes(hero, a);
    return { name: a.kind, t: a.t, len: windup + active + recover, hitAt: windup, combo: a.combo || 1, weapon: w.type };
  }
  if (a.kind === 'charge') return { name: 'charge', t: a.charge, len: 3 * T, weapon: weaponOf(hero).type };
  if (a.kind === 'dodge') return { name: 'dodge', t: a.t, len: DODGE_TICKS, back: !!a.back };
  if (a.kind === 'hurt') return { name: 'hurt', t: a.t, len: a.len };
  return { name: hero.mode, t: a.t || 0, len: 1 };
}

const look = (it) => (it ? { id: it.id, name: it.name, color: it.color, ...(it.type ? { type: it.type } : {}) } : null);

/** The player part of observe() for a hero game. */
export function heroView(state) {
  const hero = state.hero; const b = hero.body;
  return {
    pos: b.pos.slice(), vel: b.vel.slice(), yaw: hero.yaw, radius: b.r, height: b.h,
    hp: hero.hp, maxHp: hero.maxHp, onGround: b.onGround, mode: hero.mode, invuln: hero.invuln,
    stamina: Math.round(hero.stamina * 10) / 10, staminaMax: hero.staminaMax, tired: hero.tired,
    guard: hero.guard, down: hero.down, stride: hero.stride, anim: animOf(hero),
    equip: { weapon: look(weaponOf(hero)), armor: look(hero.equip.armor && itemIn(hero, hero.equip.armor)), charm: look(hero.equip.charm && itemIn(hero, hero.equip.charm)) },
  };
}

/** The bag part of observe(): what the bag panel and the hotbar show. */
export function bagView(state) {
  const hero = state.hero;
  const worn = new Set(Object.values(hero.equip).filter(Boolean));
  return {
    items: hero.bag.map((i) => ({ id: i.id, name: i.name, kind: i.kind, ...(i.type ? { type: i.type } : {}), color: i.color, ...(i.count !== undefined ? { count: i.count } : {}), worn: worn.has(i.id), text: describe(i) })),
    hotbar: hotbar(hero),
  };
}

function describe(i) {
  const parts = [];
  if (i.kind === 'weapon') parts.push(`${WEAPONS[i.type]?.name || '兵器'} · 伤害 ${i.dmg}${i.reach ? ` · 距离 ${i.reach} m` : ''}`);
  if (i.kind === 'armor') parts.push(`护甲 · 挡掉 ${Math.round(i.def * 100)}% 伤害`);
  if (i.kind === 'food') parts.push(`吃了回 ${i.heal} 点生命`);
  if (i.mods) {
    const names = { speed: '跑速', stamina: '体力', maxHp: '生命上限', climb: '攀爬', swim: '游泳', jump: '跳跃' };
    for (const [k, v] of Object.entries(i.mods)) parts.push(`${names[k]} ${v > 0 ? '+' : ''}${k === 'stamina' || k === 'maxHp' ? v : `${Math.round(v * 100)}%`}`);
  }
  if (i.text) parts.push(i.text);
  return parts.join(' · ');
}

/** Entities for foes near pos (within `near` m), loot and shots, ready for observe().entities. */
export function kitEntities(state, pos, near = 220) {
  const out = [];
  for (const f of state.foes || []) {
    if (distXZ(f.body.pos, pos) > near) continue;
    if (f.state === 'down' && state.tick - (f.downAt ?? 0) > 3 * T) continue; // lies there 3 s, then gone
    const base = FOES[f.type] || FOES.skirmisher;
    out.push({
      id: f.id, kind: f.kind, name: f.name, shape: f.shape, pos: f.body.pos.slice(), yaw: f.yaw, size: f.size.slice(), color: f.color,
      hostile: true, state: f.state, hp: Math.round(f.hp * 10) / 10, maxHp: f.maxHp, hurt: state.tick - f.hurtAt < 6 * T,
      weapon: f.weapon, anim: { name: f.state, t: (f.state === 'windup' ? base.windup - f.t : f.state === 'strike' ? base.active - f.t : f.state === 'recover' ? base.recover - f.t : 0), len: f.state === 'windup' ? base.windup : f.state === 'strike' ? base.active : f.state === 'recover' ? base.recover : 1 },
    });
  }
  for (const l of state.loot || []) {
    if (distXZ(l.pos, pos) > near) continue;
    out.push({ id: l.id, kind: 'loot', shape: 'loot', name: l.item.name, item: { kind: l.item.kind, type: l.item.type || null }, pos: l.pos.slice(), yaw: state.tick / 12, size: [0.6, 0.6, 0.6], color: l.item.color, glow: true, hostile: false, state: 'lying' });
  }
  for (const s of state.shots || []) {
    out.push({ id: s.id, kind: 'shot', shape: 'shot', pos: s.pos.slice(), yaw: Math.atan2(s.vel[0], s.vel[2]), size: [0.12, 0.12, 0.8], color: s.color || '#d8cfb8', hostile: s.from === 'foe', state: 'flying' });
  }
  return out;
}

/** Messages for the kit's own events (Chinese), for a game's MESSAGES table. */
export const KIT_MESSAGES = {
  'hero:blocked': '挡住了', 'hero:parried': '弹开了！它露出了破绽', 'hero:dodged': '闪开了', 'hero:tired': '没力气了，先歇一口气',
  'hero:noclimb': '这面墙爬不上去，绕路或另想办法', 'hero:equip': '换上了', 'hero:eat': '吃了，回了些生命', 'hero:full': '现在不饿', 'foe:down': '打倒了', 'foe:stagger': '它站不稳了',
};
