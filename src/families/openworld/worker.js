// The checks that run a generated open-world game: started by gates.js in a
// locked-down child process (read the build and the families folder only; no
// writes, no network, no child processes). Input on stdin: { buildDir, design,
// world, params, parityActions }. Output on stdout: one JSON report.
//   contract     exports, meta, observe() shape (no objective list), plain-JSON state
//   selftests    the game's own rule tests
//   determinism  same seed + same inputs = same hash; a JSON copy plays on identically
//   world        big (>= 600 m a side), several biomes, thousands of things, places, landmarks
//   density      from anywhere on reachable land, a place is near (median, 90th percentile)
//   horizon      from most of the land a landmark is in sight
//   reach        the movement the rules deliver at the start reaches most of the land and
//                places in several directions
//   messages     the same message is not repeated over and over while idle
//   alive        left alone for five minutes, the world changes by itself: events, creatures
//                that move, the ground or the sky
//   wanderer     a player who walks long lines finds places; the journal grows
//   straight     (measured, not a gate) walking straight at the nearest landmarks and the far goal
//   random       button-mashing players: no crash, no NaN, no fall out of the world
//   death loop   the player is never hurt or knocked out over and over in a few seconds
//   verbs        every verb shows up as a 'verb:<id>' event in play
//   hero         (openworld/2) the player is the hero kit: its view and bag in observe()
//   fight        (openworld/2) a fighter dropped next to the nearest foe: the foe winds up before
//                it hurts, and falls to swings and rolls within a minute; a skilled fighter
//                (parries, heavy blows) is measured too
//   foes         (openworld/2) the hero can get within a swing of the foes: walls the rules
//                forbid climbing are passed only as high as a jump
//   gear         (openworld/2) at least 3 weapons of 2 types to start with, find or take
//   moments      the rules' skill scenes, with the timing shifted
//   perf         step + observe per tick while wandering
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { probeMovement, probeMoment } from '../adventure3d/probe.js';
import { reachability } from '../adventure3d/reach.js';
import { straightWalks } from './straight.js';
import { LIMITS, terrainSight, sizeOf, measureWorld } from './measure.js';
import { nonPlain, firstDiff } from '../adventure3d/plainstate.js';
import { crashText } from '../adventure3d/crash.js';
import { isWater } from '../adventure3d/engine/world.js';

// where a JSON copy parts from the original: the first difference after 200 ticks, and what the copy changed
const plainWhy = (a, copy, split) => {
  const d = firstDiff(a, copy);
  return `${d ? `; after 200 ticks, original vs copy: ${d}` : ''}${split.length ? `; what the copy changed: ${split.join('; ')}` : ''}`;
};

const REQUIRED = ['meta', 'init', 'step', 'observe', 'status', 'hashState', 'selfTests'];
const STATUSES = new Set(['running', 'won', 'lost']);
export const CONTRACT = 'openworld/2';
// openworld/1: the rules own the player's body; openworld/2: the player is the engine's hero kit
export const CONTRACTS = ['openworld/1', 'openworld/2'];

async function readStdin() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// a button's name where a hero game's player reads a key: 'B 引水', '按住 X 开渠' (they press L, U)
const BUTTON_WORD = /(?:^|[\s，。：；、（(]|按住?)[BXYbxy]\s*(?:键\s*)?[\u4e00-\u9fff]/;
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const vec = (v, n = 3) => Array.isArray(v) && v.length === n && v.every(fin);
const r1 = (v) => Math.round(v * 10) / 10;
const pct = (sorted, q) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] : Infinity);

/** Problems with one observe() result; [] if it follows the openworld/1 contract. */
export function observeProblems(o) {
  const p = [];
  if (!o || typeof o !== 'object') return ['observe() did not return an object'];
  if (!fin(o.tick)) p.push('observe().tick must be a number');
  if (o.tickRate !== 30) p.push('observe().tickRate must be 30');
  if (!STATUSES.has(o.status)) p.push(`observe().status must be running|won|lost, got ${JSON.stringify(o.status)}`);
  const pl = o.player;
  if (!pl || typeof pl !== 'object') p.push('observe().player missing');
  else {
    if (!vec(pl.pos)) p.push('player.pos must be [x, y, z] numbers');
    if (!vec(pl.vel)) p.push('player.vel must be [x, y, z] numbers');
    if (!fin(pl.yaw)) p.push('player.yaw must be a number');
    if (!fin(pl.radius) || pl.radius <= 0 || !fin(pl.height) || pl.height <= 0) p.push('player.radius and player.height must be numbers > 0');
    if (!fin(pl.hp) || !fin(pl.maxHp)) p.push('player.hp and player.maxHp must be numbers');
    if (typeof pl.onGround !== 'boolean') p.push('player.onGround must be a boolean');
    if (typeof pl.mode !== 'string') p.push('player.mode must be a string');
  }
  if (!Array.isArray(o.resources)) p.push('resources must be [{ id, name, value, max }]');
  else {
    // name the entry and the field: a max read from a field the state never had is the usual cause
    const bad = o.resources.map((r, i) => {
      if (typeof r?.id !== 'string') return `resources[${i}] needs a string id`;
      const f = ['value', 'max'].filter((k) => !fin(r[k]));
      return f.length ? `resource ${r.id}: ${f.map((k) => `${k} is ${r[k] === undefined ? 'undefined' : JSON.stringify(r[k])}`).join(', ')} (each must be a number)` : '';
    }).filter(Boolean);
    if (bad.length) p.push(`resources must be [{ id, name, value, max }] with numbers: ${bad.slice(0, 3).join('; ')}`);
  }
  if (!Array.isArray(o.abilities) || o.abilities.some((a) => typeof a !== 'string')) p.push('abilities must be an array of verb ids');
  if (!Array.isArray(o.entities)) p.push('entities must be an array');
  else {
    const ids = new Set();
    for (const e of o.entities) {
      if (typeof e?.id !== 'string' || typeof e.kind !== 'string') { p.push('every entity needs a string id and kind'); break; }
      if (ids.has(e.id)) { p.push(`entity id "${e.id}" appears twice in one observe()`); break; }
      ids.add(e.id);
      if (!vec(e.pos) || !vec(e.size) || e.size.some((s) => s <= 0)) { p.push(`entity ${e.id}: pos and size must be [x, y, z] (size > 0)`); break; }
      if (typeof e.hostile !== 'boolean' || typeof e.state !== 'string') { p.push(`entity ${e.id}: hostile (boolean) and state (string) are required`); break; }
    }
    if (o.entities.length > 500) p.push(`observe() reports ${o.entities.length} entities; report only those near the player (within about ${LIMITS.nearM} m), at most a few hundred`);
    if (pl && vec(pl.pos)) {
      const far = o.entities.filter((e) => vec(e?.pos) && Math.hypot(e.pos[0] - pl.pos[0], e.pos[2] - pl.pos[2]) > 400).length;
      if (far > 40) p.push(`observe() reports ${far} entities more than 400 m from the player; report only what is near (smoke, a beacon or a flock seen from afar is fine, a few dozen at most)`);
    }
  }
  if (Array.isArray(o.objectives) && o.objectives.length) p.push('an open world has no objective list: observe().objectives must be empty or absent (use the journal, marks and the optional goal)');
  if (o.goal !== undefined && o.goal !== null) {
    if (typeof o.goal.label !== 'string' || typeof o.goal.done !== 'boolean') p.push('goal must be null or { label, pos?, done }');
    else if (o.goal.pos !== undefined && o.goal.pos !== null && !vec(o.goal.pos)) p.push('goal.pos must be [x, y, z] or absent');
  }
  const badEntry = Array.isArray(o.journal) ? o.journal.findIndex((j) => typeof j?.id !== 'string' || typeof j.title !== 'string' || typeof j.text !== 'string') : -1;
  if (!Array.isArray(o.journal)) p.push(`journal must be [{ id, title, text }] (everything learned so far; [] at the start is fine); it is ${o.journal === null ? 'null' : typeof o.journal}`);
  else if (badEntry >= 0) {
    const e = o.journal[badEntry];
    const wrong = e && typeof e === 'object' ? ['id', 'title', 'text'].filter((k) => typeof e[k] !== 'string').map((k) => `${k} is ${e[k] === undefined ? 'missing' : JSON.stringify(e[k])}`).join(', ') : `it is ${JSON.stringify(e)}`;
    const shown = JSON.stringify(e) ?? String(e);
    p.push(`journal must be [{ id, title, text }] (everything learned so far; [] at the start is fine); journal[${badEntry}] is ${shown.length > 120 ? `${shown.slice(0, 120)}…` : shown}: ${wrong} (each of id, title and text a string)`);
  }
  if (o.marks !== undefined && (!Array.isArray(o.marks) || o.marks.some((m) => typeof m?.id !== 'string' || !vec(m.pos)))) p.push('marks must be [{ id, label, pos: [x, y, z] }]');
  if (o.prompt !== undefined && o.prompt !== null && typeof o.prompt !== 'string') p.push('prompt must be a string or null');
  if (o.paint !== undefined && o.paint !== null && (!fin(o.paint.version) || !o.paint.cells || typeof o.paint.cells !== 'object')) p.push('paint must be { version: number, cells: { <column index>: <material id> } }');
  if (o.gone !== undefined && (!Array.isArray(o.gone) || o.gone.some((g) => typeof g !== 'string'))) p.push('gone must be an array of world object ids');
  if (o.region !== null && o.region !== undefined && typeof o.region !== 'string') p.push('region must be a string or null');
  if (!Array.isArray(o.events) || o.events.some((e) => typeof e !== 'string')) p.push('events must be an array of strings');
  if (o.messages !== undefined && (!Array.isArray(o.messages) || o.messages.some((m) => typeof m !== 'string'))) p.push('messages must be an array of strings');
  if (o.hud !== undefined && (!Array.isArray(o.hud) || o.hud.some((h) => typeof h?.label !== 'string'))) p.push('hud must be [{ label, value }]');
  return p;
}

/**
 * Whether the goal observe() reports at the start stands at the design's goal object. null when there
 * is nothing to compare (no goal in the design, no such object, or no goal.pos), '' when it does, else
 * the problem. A site with the goal's id is another place: rules that look the goal up among the
 * places can put it somewhere the design never meant.
 */
export function goalPlaceProblem(design, world, o, E) {
  const id = design?.goal?.id;
  const obj = id ? E.objectById(world, id) : null;
  const gp = o?.goal?.pos;
  if (!obj || !Array.isArray(obj.pos) || !vec(gp)) return null;
  const [ox, oz] = [obj.pos[0], obj.pos[obj.pos.length - 1]];
  const d = Math.hypot(gp[0] - ox, gp[2] - oz);
  const tol = Math.max(25, Math.max(obj.size?.[0] || 0, obj.size?.[2] || 0) / 2 + 10);
  if (d <= tol) return '';
  const site = (world.places || []).find((p) => p.site === id);
  const fromSpawn = (x, z) => Math.round(Math.hypot(x - world.spawn[0], z - world.spawn[2]));
  return `observe().goal is at [${Math.round(gp[0])}, ${Math.round(gp[2])}] (${fromSpawn(gp[0], gp[2])} m from the spawn), but the design's goal object "${id}" stands at [${Math.round(ox)}, ${Math.round(oz)}] (${fromSpawn(ox, oz)} m from the spawn)`
    + (site ? `; a site also has the id "${id}" and was placed at [${Math.round(site.pos[0])}, ${Math.round(site.pos[2])}]: read the goal with E.objectById(world, '${id}'), not from the places` : ': report the goal where its object is, and make E work there');
}

/**
 * Knock the hero down one tick after the start and stand still until it is up again (at most 15 s):
 * { revived, afterS, fromSpawnM }, or null when the rules keep no hero kit state.
 */
export function wakeAfterFall(logic, E, job) {
  const s = logic.init(job.params, job.world, 1);
  if (!s?.hero?.body) return null;
  logic.step(s, {});
  const sp = s.hero.body.pos.slice();
  s.hero.invuln = 0; s.hero.iframes = 0;
  E.hurtHero(s, 1e6, null, { unblockable: true });
  if (!s.hero.down) return null;
  let t = 0;
  for (; t < 30 * 15 && s.hero.down; t++) logic.step(s, {});
  const p = s.hero.body.pos;
  return { revived: !s.hero.down, afterS: Math.round(t / 3) / 10, fromSpawnM: Math.round(Math.hypot(p[0] - sp[0], p[2] - sp[2])) };
}

/** Problems with the hero part of observe() in an openworld/2 game. */
export function heroProblems(o) {
  const p = [];
  const pl = o?.player || {};
  if (!fin(pl.stamina) || !fin(pl.staminaMax)) p.push('player must be E.heroView(state) (stamina, staminaMax missing)');
  if (!pl.anim || typeof pl.anim.name !== 'string') p.push('player must be E.heroView(state) (anim missing)');
  if (!pl.equip || typeof pl.equip !== 'object') p.push('player must be E.heroView(state) (equip missing)');
  if (!o?.bag || !Array.isArray(o.bag.items) || !Array.isArray(o.bag.hotbar)) p.push('observe().bag must be E.bagView(state)');
  return p;
}

/**
 * A plain fighter: walks to the nearest hostile it sees, rolls sideways when one winds up close by,
 * swings when in reach, guards now and then. Uses only observe().
 */
export function fighterAgent(targetId = null) {
  let rolled = -99;
  return (obs) => {
    const p = obs.player.pos;
    const foes = (obs.entities || []).filter((e) => e.hostile && e.state !== 'down' && (e.hp === undefined || e.hp > 0) && (!targetId || e.id === targetId))
      .map((e) => ({ e, d: Math.hypot(e.pos[0] - p[0], e.pos[2] - p[2]) })).sort((a, b) => a.d - b.d);
    const near = foes[0];
    if (!near || near.d > 40) return {};
    const dir = [(near.e.pos[0] - p[0]) / (near.d || 1), (near.e.pos[2] - p[2]) / (near.d || 1)];
    const warn = /wind|charge|aim|tele|warn|ready/i.test(near.e.state || '');
    // roll just before the blow when the windup's length is known (kit foes report anim t / len), else at once
    const left = near.e.anim && near.e.anim.len > 1 ? near.e.anim.len - near.e.anim.t : 0;
    if (warn && near.d < 6 && left <= 6 && obs.tick - rolled > 20) { rolled = obs.tick; return { move: [-dir[1], dir[0]], dodge: true }; }
    if (warn && near.d < 6 && left > 6) return {};
    if (near.d > 2.2) return { move: dir };
    return { atk: obs.tick % 8 < 2 };
  };
}

/**
 * A skilled fighter: raises the guard just before a blow lands (a parry), answers a stagger
 * with a charged heavy blow, otherwise swings in reach. Uses only observe(). Measures whether
 * the kit's guard, parry and heavy blow pay off against this world's foes.
 */
export function skilledFighterAgent(targetId = null) {
  let guardUntil = -1; let chargeUntil = -1;
  return (obs) => {
    const p = obs.player.pos;
    const foes = (obs.entities || []).filter((e) => e.hostile && e.state !== 'down' && (e.hp === undefined || e.hp > 0) && (!targetId || e.id === targetId))
      .map((e) => ({ e, d: Math.hypot(e.pos[0] - p[0], e.pos[2] - p[2]) })).sort((a, b) => a.d - b.d);
    const near = foes[0];
    if (obs.tick < guardUntil) return { guard: true };
    if (obs.tick < chargeUntil) return { atk: true };
    if (!near || near.d > 40) return {};
    const dir = [(near.e.pos[0] - p[0]) / (near.d || 1), (near.e.pos[2] - p[2]) / (near.d || 1)];
    const st = near.e.state || '';
    const left = near.e.anim && near.e.anim.len > 1 ? near.e.anim.len - near.e.anim.t : 0;
    const stamina = obs.player.stamina ?? 100;
    if (/wind|charge|aim|tele|warn|ready/i.test(st) && near.d < 7) {
      // the blow lands when the windup runs out: raise the guard 2 ticks before
      if (left > 0 && left <= 2 && stamina > 10) { guardUntil = obs.tick + left + 8; return { guard: true }; }
      if (left === 0 && stamina > 10) { guardUntil = obs.tick + 10; return { guard: true }; }
      return {};
    }
    if (/stagger/i.test(st) && near.d < 2.8 && stamina > 30) { chargeUntil = obs.tick + 16; return { atk: true }; }
    if (near.d > 2.2) return { move: dir };
    return { atk: obs.tick % 8 < 2 };
  };
}

/** A button-mashing explorer. */
function randomAgent(seed) {
  const r = rng(seed);
  let dir = [0, 0]; let until = 0;
  const hold = { a: 0, b: 0, x: 0, y: 0, atk: 0, guard: 0, dodge: 0, use: 0 };
  return (obs) => {
    if (obs.tick >= until) {
      const a = r() * Math.PI * 2;
      const m = r() < 0.15 ? 0 : 1;
      dir = [Math.sin(a) * m, Math.cos(a) * m];
      until = obs.tick + 15 + Math.floor(r() * 60);
    }
    const act = { move: dir };
    for (const k of Object.keys(hold)) {
      if (hold[k] > 0) { hold[k]--; act[k] = true; } else if (r() < 0.04) { hold[k] = r() < 0.5 ? 1 : 2 + Math.floor(r() * 40); act[k] = true; }
    }
    if (r() < 0.01) act.slot = 1 + Math.floor(r() * 4);
    return act;
  };
}

/**
 * A curious walker: heads for a place it can see (within 160 m, terrain not in the way) that it
 * has not been to, else walks long straight lines (10 to 25 s); jumps when stuck, turns back
 * from open water, presses buttons when the game prompts.
 */
/** The heading to the nearest dry ground within 160 m (16 directions), or null. */
export function shoreHeading(world, p) {
  let best = null;
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    for (let d = 6; d <= 160; d += 6) {
      const x = p[0] + Math.sin(a) * d; const z = p[2] + Math.cos(a) * d;
      if (x < 0 || z < 0 || x >= world.W * world.cell || z >= world.D * world.cell) break;
      if (!isWater(world, x, z)) { if (!best || d < best.d) best = { a, d }; break; }
    }
  }
  return best ? best.a : null;
}

export function wanderAgent(seed, world = null) {
  const r = rng(seed);
  let heading = r() * Math.PI * 2; let until = 0; let last = null; let stuck = 0; let swimming = 0;
  const been = new Set(); let target = null; let giveUp = 0;
  return (obs) => {
    const p = obs.player.pos;
    if (world) {
      for (const pl of world.places) if (Math.hypot(pl.pos[0] - p[0], pl.pos[2] - p[2]) <= pl.radius + 12) been.add(pl.id);
      if (target && (been.has(target.id) || obs.tick > giveUp)) { been.add(target.id); target = null; }
      if (!target && obs.tick % 150 === 0) {
        const eye = [p[0], p[1] + 1.7, p[2]];
        const seen = world.places.filter((pl) => !been.has(pl.id) && Math.hypot(pl.pos[0] - p[0], pl.pos[2] - p[2]) < 160
          && terrainSight(world, eye, [pl.pos[0], pl.pos[1] + 3, pl.pos[2]]))
          .sort((a, b) => Math.hypot(a.pos[0] - p[0], a.pos[2] - p[2]) - Math.hypot(b.pos[0] - p[0], b.pos[2] - p[2]));
        if (seen.length) { target = seen[0]; giveUp = obs.tick + 30 * 60; }
      }
      if (target) { heading = Math.atan2(target.pos[0] - p[0], target.pos[2] - p[2]); until = obs.tick + 60; }
    }
    if (obs.tick >= until) { heading += (r() - 0.5) * 2.2; until = obs.tick + 300 + Math.floor(r() * 450); }
    if (last && Math.hypot(p[0] - last[0], p[2] - last[2]) < 0.03) stuck++; else stuck = Math.max(0, stuck - 1);
    last = p;
    if (stuck > 45) { heading += Math.PI * (0.5 + r()); stuck = 0; if (target) { been.add(target.id); target = null; } until = obs.tick + 120; }
    // a person makes for the nearest shore after a few seconds of swimming (turning about alone
    // keeps a walker in a lake for minutes)
    swimming = obs.player.mode === 'swim' ? swimming + 1 : 0;
    if (swimming > 90) {
      const shore = world ? shoreHeading(world, p) : null;
      heading = shore ?? heading + Math.PI * (0.75 + r() * 0.5);
      swimming = 0; until = obs.tick + 300;
      if (target) { been.add(target.id); target = null; }
    }
    const act = { move: [Math.sin(heading), Math.cos(heading)] };
    if (stuck > 6 && obs.tick % 20 < 3) act.a = true;
    if (obs.prompt && obs.tick % 40 < 2) act[['y', 'b', 'x', 'use'][Math.floor(obs.tick / 40) % 4]] = true;
    if (r() < 0.004) act[['b', 'x', 'y', 'use'][Math.floor(r() * 4)]] = true;
    // a person swings at what attacks them
    if ((obs.entities || []).some((e) => e.hostile && e.state !== 'down' && Math.hypot(e.pos[0] - p[0], e.pos[2] - p[2]) < 3) && obs.tick % 12 < 2) act.atk = true;
    return act;
  };
}

/**
 * What kept a walker where it was: how far it got from the start, how long it stood stuck, what
 * hurt it (a foe by name, else the world's event of that moment), how often it went down, how long
 * it swam, and how close it came to the places round the start.
 */
export function walkLog(world) {
  let spawn = null; let prev = null; let prevHp = null; let farthest = 0; let still = 0; let swim = 0; let climb = 0; let downs = 0; let wasDown = false;
  const hurt = new Map(); const closest = new Map();
  const QUIET = new Set(['hit', 'hurt', 'damage']);
  return {
    see(o, t, s) {
      const p = o.player.pos;
      if (!spawn) spawn = p.slice();
      farthest = Math.max(farthest, Math.hypot(p[0] - spawn[0], p[2] - spawn[2]));
      if (prev && Math.hypot(p[0] - prev[0], p[2] - prev[2]) < 0.03) still++;
      if (o.player.mode === 'swim') swim++;
      if (o.player.mode === 'climb') climb++;
      const down = o.player.mode === 'down' || s?.hero?.down === true;
      if (down && !wasDown) downs++;
      wasDown = down;
      const hp = o.player.hp;
      if (Number.isFinite(hp) && Number.isFinite(prevHp) && hp < prevHp) {
        const by = s?.hero?.lastHurtBy ? (s.foes || []).find((f) => f.id === s.hero.lastHurtBy) : null;
        const ev = (o.events || []).find((e) => typeof e === 'string' && !e.startsWith('verb:') && !e.startsWith('hero:') && !QUIET.has(e.split(':')[0]));
        const k = by ? by.name || by.id : ev ? `'${ev}'` : 'the world';
        hurt.set(k, (hurt.get(k) || 0) + (prevHp - hp));
      }
      prevHp = hp; prev = p;
      if (t % 10 === 0) for (const pl of world.places) {
        if (Math.hypot(pl.pos[0] - spawn[0], pl.pos[2] - spawn[2]) > 150) continue;
        const d = Math.hypot(pl.pos[0] - p[0], pl.pos[2] - p[2]) - pl.radius;
        if (!closest.has(pl.id) || d < closest.get(pl.id)) closest.set(pl.id, d);
      }
    },
    sum() {
      const total = [...hurt.values()].reduce((a, b) => a + b, 0);
      return {
        farthestM: Math.round(farthest), stillS: Math.round(still / 30), swimS: Math.round(swim / 30), climbS: Math.round(climb / 30), downs,
        hpLost: Math.round(total * 10) / 10,
        hurtBy: [...hurt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => ({ by: k, hp: Math.round(v * 10) / 10 })),
        near: [...closest.entries()].map(([id, d]) => {
          const pl = world.places.find((q) => q.id === id);
          return { id, fromSpawnM: Math.round(Math.hypot(pl.pos[0] - spawn[0], pl.pos[2] - spawn[2])), closestM: Math.max(0, Math.round(d)) };
        }).sort((a, b) => a.fromSpawnM - b.fromSpawnM).slice(0, 6),
      };
    },
  };
}

function walkWhy(w) {
  const parts = [];
  if (w.hpLost > 0) parts.push(`it lost ${w.hpLost} health (${w.hurtBy.map((h) => `${h.by} ${h.hp}`).join(', ')})`);
  if (w.downs) parts.push(`went down ${w.downs} time(s)`);
  if (w.stillS >= 30) parts.push(`stood stuck ${w.stillS} s of 300`);
  if (w.swimS >= 30) parts.push(`swam ${w.swimS} s`);
  if (w.climbS >= 30) parts.push(`climbed ${w.climbS} s (walls or steps in the way)`);
  return parts.join(', ') || 'nothing hurt or held it';
}

/**
 * Plays one game with an agent. Returns what was seen: verbs, events, places found, the death
 * loop measure, per-tick times.
 */
export function play(logic, job, world, seed, agent, ticks, { unlock = false, onObs } = {}) {
  const s = logic.init(job.params, job.world, seed);
  if (unlock && logic.unlockAll) logic.unlockAll(s);
  const verbs = new Set(); const eventTypes = new Set();
  let obs = logic.observe(s);
  const times = [];
  const found = new Set();
  const drops = []; const jumps = []; let lastDrop = -Infinity; let hurt = 0; let counted = false;
  let worst = { drops: 0, jumps: 0, at: 0 };
  let prev = obs;
  for (let t = 0; t < ticks && logic.status(s) === 'running'; t++) {
    const act = agent(obs);
    const t0 = performance.now();
    logic.step(s, act);
    obs = logic.observe(s);
    times.push(performance.now() - t0);
    for (const e of obs.events || []) {
      if (typeof e !== 'string') continue;
      if (e.startsWith('verb:')) verbs.add(e.slice(5)); else eventTypes.add(e.split(':')[0]);
    }
    const pp = obs.player.pos;
    if (!vec(pp)) throw new Error(`player.pos became ${JSON.stringify(pp)} at tick ${obs.tick}`);
    if (pp[1] < -200) throw new Error(`the player fell out of the world (y ${pp[1].toFixed(1)}) at tick ${obs.tick}`);
    // places found: within the place's radius plus 12 m
    if (t % 10 === 0) for (const pl of world.places) if (!found.has(pl.id) && Math.hypot(pl.pos[0] - pp[0], pl.pos[2] - pp[2]) <= pl.radius + 12) found.add(pl.id);
    // the death loop: hurt or thrown back again and again within moments. A drain (cold, hunger,
    // a burn) is not a string of hurts: drops within 2 ticks of the last one belong to one hurt,
    // and a hurt counts only once it has taken at least 5% of the most health
    if (obs.player.hp < prev.player.hp) {
      if (t - lastDrop > 2) { hurt = 0; counted = false; }
      hurt += prev.player.hp - obs.player.hp;
      lastDrop = t;
      if (!counted && hurt >= 0.05 * Math.max(obs.player.maxHp || 0, prev.player.hp)) { drops.push(t); counted = true; }
    }
    if (Math.hypot(pp[0] - prev.player.pos[0], pp[2] - prev.player.pos[2]) > 15) jumps.push(t);
    while (drops.length && drops[0] < t - 45) drops.shift();
    while (jumps.length && jumps[0] < t - 150) jumps.shift();
    if (drops.length > worst.drops || jumps.length > worst.jumps) worst = { drops: Math.max(worst.drops, drops.length), jumps: Math.max(worst.jumps, jumps.length), at: Math.round(t / 3) / 10 };
    if (onObs) onObs(obs, t, s);
    prev = obs;
  }
  return { status: logic.status(s), verbs, eventTypes, found, times, obs, state: s, seconds: Math.round((obs.tick || 0) / 30), loop: worst };
}

async function main() {
  const job = await readStdin();
  const checks = [];
  const metrics = {};
  const add = (name, pass, detail = '') => checks.push({ name, pass: !!pass, detail: String(detail) });
  const logic = await import(pathToFileURL(path.join(job.buildDir, 'logic.js')).href);
  const E = await import(pathToFileURL(path.join(job.buildDir, 'engine', 'index.js')).href);
  const designVerbs = (job.design?.verbs || []).map((v) => ({ id: v.id, locked: !!v.unlockedBy }));

  const parityHash = () => {
    const s = logic.init(job.params, job.world, 1);
    // as the browser plays: observe() after every step (a rule that keeps bookkeeping in observe still matches)
    for (const a of job.parityActions || []) { logic.step(s, a); logic.observe(s); }
    return logic.hashState(s);
  };

  // contract
  const missing = REQUIRED.filter((k) => !(k in logic));
  const m = logic.meta || {};
  const heroGame = m.hero === true;
  const metaProblems = [];
  if (!CONTRACTS.includes(m.contract)) metaProblems.push(`meta.contract must be '${CONTRACT}'`);
  if (m.tickRate !== 30) metaProblems.push('meta.tickRate must be 30');
  if (!m.controls || typeof m.controls !== 'object') metaProblems.push('meta.controls must be { a, b, x, y } labels');
  if (!Array.isArray(m.verbs)) metaProblems.push('meta.verbs must list the verb ids');
  add('contract: exports', !missing.length, missing.length ? `missing exports: ${missing.join(', ')}` : '');
  add('contract: meta', !metaProblems.length, metaProblems.join('; '));
  if (missing.length) return { checks, metrics };

  const tb = performance.now();
  const world = E.loadWorld(job.world);
  metrics.buildMs = Math.round(performance.now() - tb);
  let s;
  try {
    s = logic.init(job.params, job.world, 1);
  } catch (e) {
    add('contract: init', false, `init threw: ${crashText(e)}`);
    return { checks, metrics };
  }
  const o0 = logic.observe(s);
  const shape = observeProblems(o0);
  add('contract: observe at start', !shape.length, shape.slice(0, 6).join('; '));

  // the goal the rules report is the one the world put up (a site with the goal's id is another place)
  const gp = goalPlaceProblem(job.design, world, o0, E);
  if (gp !== null) add('goal: where the world put it', !gp, gp);

  // the game's own tests
  try {
    const tests = logic.selfTests();
    const failed = tests.filter((t) => !t.pass);
    metrics.selfTests = { total: tests.length, failed: failed.map((t) => `${t.name}: ${t.detail}`), passed: tests.filter((t) => t.pass).map((t) => String(t.name)) };
    add('selftests', tests.length >= 8 && !failed.length,
      tests.length < 8 ? `only ${tests.length} self-tests; write at least 8 (one per verb, one per core system, the creatures' behaviour, a world event)` : failed.map((t) => `${t.name}: ${t.detail}`).slice(0, 6).join('; '));
  } catch (e) {
    add('selftests', false, `selfTests threw: ${crashText(e)}`);
  }

  // determinism and plain-JSON state
  try {
    const a = logic.init(job.params, job.world, 7); const b = logic.init(job.params, job.world, 7);
    const ga = randomAgent(99); const gb = randomAgent(99);
    for (let t = 0; t < 400; t++) { logic.step(a, ga(logic.observe(a))); logic.step(b, gb(logic.observe(b))); }
    const same = logic.hashState(a) === logic.hashState(b);
    const where = same ? null : firstDiff(a, b);
    add('determinism', same, same ? '' : `two runs with the same seed and inputs ended in different states (randomness or time outside state.rng?)${where ? `; first difference after 400 ticks: ${where}` : ''}`);
    const split = nonPlain(a);
    const copy = JSON.parse(JSON.stringify(a));
    const sameCopy = logic.hashState(copy) === logic.hashState(a);
    const g1 = randomAgent(5); const g2 = randomAgent(5);
    for (let t = 0; t < 200; t++) { logic.step(a, g1(logic.observe(a))); logic.step(copy, g2(logic.observe(copy))); }
    const plays = logic.hashState(copy) === logic.hashState(a);
    add('state is plain JSON', sameCopy && plays,
      !sameCopy ? `hashState of a JSON copy of the state differs (Map, Set, class or function in the state?)${split.length ? `: ${split.join('; ')}` : ''}`
        : !plays ? `a JSON copy of the state plays on differently (keep everything in plain objects and arrays; caches outside the state must be rebuilt from it)${plainWhy(a, copy, split)}` : '');
  } catch (e) {
    add('determinism', false, `crashed: ${crashText(e)}`);
  }

  // the world: big, varied, full; then reach, density and horizon with the measured movement
  const size = sizeOf(world);
  metrics.world = { ...size.numbers, buildMs: metrics.buildMs };
  add('world: big and full', !size.problems.length, size.problems.join('; '));
  let env = null;
  try {
    env = probeMovement(logic, job.params, { gravity: world.gravity, budgetMs: 10000 });
    for (const p of env.problems) add('movement probe', false, p);
    metrics.movement = { speed: env.speed, climb: env.climb, gap: env.gap, swim: env.swim };
    const ms = measureWorld(world, env, { goal: o0.goal?.pos || null, how: 'the movement the rules deliver at the start' });
    Object.assign(metrics, { reach: ms.reach, density: ms.density, horizon: ms.horizon });
    const reachP = ms.problems.filter((x) => !/nearest place|landmark is in sight/.test(x));
    const want = job.design?.movement || {};
    const short = env.climb < (want.climb ?? 0) - 0.15 || (env.gap?.[0] ?? 0) < (want.gap ?? 0) * 0.85 || (want.swim && !env.swim);
    if (reachP.length && short) reachP.push(`the rules deliver climb ${env.climb} m, gap ${env.gap?.[0] ?? 0} m, swim ${env.swim}, but the design promises climb ${want.climb} m, gap ${want.gap} m, swim ${want.swim}: make the jump, climb or swim deliver it`);
    add('reach: the land is open', !reachP.length, reachP.join('; '));
    const dens = ms.problems.filter((x) => /nearest place/.test(x));
    add('density: places are near', !dens.length, dens.join('; '));
    const hor = ms.problems.filter((x) => /landmark is in sight/.test(x));
    add('horizon: a landmark is in sight', !hor.length, hor.join('; '));
  } catch (e) {
    add('movement probe', false, `crashed: ${crashText(e)}`);
  }

  // alive: five minutes alone at the spawn
  let times = [];
  const verbsSeen = new Set(); const verbsSeenUnlocked = new Set();
  let loop = { drops: 0, jumps: 0, at: 0, who: '' };
  const loopOf = (who, r) => { if (r.loop.drops > loop.drops || r.loop.jumps > loop.jumps) loop = { ...r.loop, who }; };
  try {
    const seenPos = new Map(); let moved = new Set();
    let paints = 0; let gones = 0; let skies = 0; let markN = 0;
    let lastPaint = null; let lastGone = null; let lastSky = null;
    const said = new Map();
    let hp0 = null; let firstHurt = null; const keyText = new Set();
    const idle = play(logic, job, world, 3, () => ({}), 30 * 300, {
      onObs: (o, t) => {
        // hurt: a real loss (half a point and 5% of the most), not a slow drain the world is about
        const hp = o.player?.hp;
        if (Number.isFinite(hp) && hp0 === null) hp0 = hp;
        const most = Number.isFinite(o.player?.maxHp) ? o.player.maxHp : hp0;
        if (firstHurt === null && Number.isFinite(hp) && hp0 !== null && hp0 - hp >= Math.max(0.5, 0.05 * most)) firstHurt = t;
        if (heroGame) for (const x of [o.prompt, ...(o.messages || []), ...(o.journal || []).map((j) => j?.text)]) if (typeof x === 'string' && BUTTON_WORD.test(E.keysInText ? E.keysInText(x) : x)) keyText.add(x);
        if (o.paint && o.paint.version !== lastPaint) { if (lastPaint !== null) paints++; lastPaint = o.paint.version; }
        const g = Array.isArray(o.gone) ? o.gone.length : 0; if (lastGone !== null && g !== lastGone) gones++; lastGone = g;
        const sk = o.sky ? `${o.sky.color}|${Math.round((o.sky.light ?? 1) * 20)}` : ''; if (lastSky !== null && sk !== lastSky) skies++; lastSky = sk;
        markN = Math.max(markN, (o.marks || []).length);
        for (const m of o.messages || []) said.set(m, (said.get(m) || 0) + 1);
        if (t % 150 === 0) {
          for (const e of o.entities || []) {
            const q = seenPos.get(e.id);
            if (q && Math.hypot(e.pos[0] - q[0], e.pos[2] - q[2]) >= 3) moved.add(e.id);
            seenPos.set(e.id, e.pos);
          }
        }
      },
    });
    loopOf('a player standing still', idle);
    const signs = [...idle.eventTypes].length + (paints ? 1 : 0) + (gones ? 1 : 0) + (skies ? 1 : 0) + (markN ? 1 : 0);
    metrics.alive = { eventTypes: [...idle.eventTypes].slice(0, 20), paintChanges: paints, goneChanges: gones, skyChanges: skies, marks: markN, entitiesMoved: moved.size, status: idle.status, firstHurtS: firstHurt === null ? null : Math.round(firstHurt / 3) / 10 };
    // the first look at the world is the player's: nothing hurts them while they read the start card's world
    add('start: the first ten seconds are safe', firstHurt === null || firstHurt >= 30 * 10,
      firstHurt === null ? '' : `a player standing still at the spawn loses health ${Math.round(firstHurt / 3) / 10} s in; nothing should hurt the player in the first ten seconds: start foes, hazards and storms at least 20 m from the spawn, or later`);
    if (heroGame) add('text: keys as the player presses them', !keyText.size,
      keyText.size ? `the text the player reads names the input buttons, not the keys: ${[...keyText].slice(0, 3).map((t) => JSON.stringify(t.length > 60 ? `${t.slice(0, 60)}…` : t)).join('; ')}; the player presses Space, L, U, I (for a, b, x, y), J, K, E, Shift: write those` : '');
    // falling is cheap, not a free journey: knocked down at the start, the hero wakes near where it has been
    if (heroGame) {
      const wk = wakeAfterFall(logic, E, job);
      if (wk) {
        metrics.wake = wk;
        add('failure: wake where you have been', wk.revived && wk.fromSpawnM <= LIMITS.wakeM,
          !wk.revived ? `knocked down at the spawn, the hero is still down ${wk.afterS} s later: when state.hero.down, wait a second or two and E.reviveHero(state, homePos)`
            : wk.fromSpawnM > LIMITS.wakeM ? `knocked down at the spawn before going anywhere, the hero wakes ${wk.fromSpawnM} m away; wake at the spawn or the last place the player rested at or passed, never a place they have not been (waking there is a free journey)` : '');
      }
    }
    const ap = [];
    if (idle.status === 'won') ap.push('a player who presses nothing wins within five minutes');
    if (signs < 3) ap.push(`left alone at the spawn for five minutes, the world shows ${signs} kind(s) of change (events: ${[...idle.eventTypes].join(', ') || 'none'}${paints ? ', the ground changes' : ''}${skies ? ', the sky changes' : ''}${gones ? ', things vanish' : ''}); a living world changes by itself: weather, day and night, creatures that act, things that grow or burn, events with their own 'event' strings`);
    if (moved.size < 3) ap.push(`left alone at the spawn, ${moved.size} creature(s) within sight moved; put life near the start and keep the creatures within ${LIMITS.nearM} m of the player acting (graze, patrol, flock, hunt)`);
    add('alive: the world runs without you', !ap.length, ap.join('; '));
    // messages are for what matters to the player now, not a ticker of everything the world does
    const loud = [...said.entries()].filter(([, n]) => n > LIMITS.messageRepeats).sort((a, b) => b[1] - a[1]);
    metrics.messages = { kinds: said.size, total: [...said.values()].reduce((a, b) => a + b, 0), loudest: loud.slice(0, 3).map(([m, n]) => `${n}x ${m}`) };
    add('messages: not a stream', !loud.length, loud.length ? `left alone for five minutes, the player is told ${loud.slice(0, 3).map(([m, n]) => `"${m}" ${n} times`).join(', ')}; show a message only when something happens near the player or to them, and the same one at most every ${Math.round(300 / LIMITS.messageRepeats)} s (show the rest through entities, the sky, the HUD, marks or the journal)` : '');
  } catch (e) {
    add('alive', false, `crashed: ${crashText(e)}`);
  }

  // wanderers and random players
  let playRan = false; // a crash in these runs is reported once; the verbs they did not see say nothing more
  try {
    const finds = []; let journal = 0; let prompts = 0; const walks = [];
    for (const seed of [1, 2]) {
      const walk = walkLog(world);
      const w = play(logic, job, world, seed, wanderAgent(seed * 31, world), 30 * 300, { onObs: (o, t, st) => { if (o.prompt) prompts++; walk.see(o, t, st); } });
      walks.push(walk.sum());
      loopOf('a wandering player', w);
      times = times.concat(w.times);
      w.verbs.forEach((v) => verbsSeen.add(v));
      finds.push(w.found.size);
      journal = Math.max(journal, (w.obs.journal || []).length);
      const shapeEnd = observeProblems(w.obs);
      if (shapeEnd.length) { add('contract: observe during play', false, shapeEnd.slice(0, 4).join('; ')); break; }
    }
    metrics.wanderer = { placesFound: finds, journal, promptTicks: prompts, walks };
    // a newcomer walks straight at what they see: report how far that gets (not a gate)
    try {
      const sw = straightWalks(logic, job, world, { speed: env?.speed || 5 });
      metrics.straight = { tried: sw.tried, reached: sw.reached, goal: sw.goal, walks: sw.walks };
    } catch (e) {
      metrics.straight = { error: e.message };
    }
    // the far goal is the end of an hour in the world, not of the first minutes
    const sg = metrics.straight?.goal;
    if (sg) add('goal: not done on arrival', !(sg.doneS !== null && sg.doneS < 180),
      sg.doneS !== null && sg.doneS < 180 ? `a newcomer who walks straight at the far goal (${sg.distM} m away) and presses E is done ${sg.doneS} s after the start; the far goal ends an hour in this world: put it far from the spawn (several hundred meters) and behind what the world's rules ask (the design's approaches: things to get, open or wait for first)` : '');
    // too few places found: kept near the start by the rules (hurt, holes, stuck), or a world too
    // sparse round the start. The first is the rules' to fix, the second the world's
    const few = Math.max(...finds) < LIMITS.wandererPlaces;
    const best = walks[finds.indexOf(Math.max(...finds))] || walks[0];
    const pinned = few && walks.length && walks.every((w) => w.farthestM < LIMITS.pinnedM);
    metrics.wanderer.pinned = pinned;
    if (pinned) add('start: a newcomer walks out', false, `a curious player (walking to places it can see, else in long straight lines) found ${Math.max(...finds)} place(s) in five minutes and never got farther than ${Math.max(...walks.map((w) => w.farthestM))} m from the spawn: ${walkWhy(best)}; a newcomer must be able to walk out of the start: keep what hurts, holds or blocks them (holes, hazards, foes, walls) sparse in the first ${LIMITS.pinnedM} m, seen before it bites and easy to step round`);
    else add('wanderer: places on the way', !few, few ? `a curious player (walking to places it can see, else in long straight lines) found ${Math.max(...finds)} place(s) in five minutes; need ${LIMITS.wandererPlaces}. It got as far as ${best.farthestM} m from the spawn (${walkWhy(best)}); places within 150 m of the spawn: ${best.near.length ? best.near.map((n) => `${n.id} ${n.fromSpawnM} m away (came within ${n.closestM} m)`).join(', ') : 'none'}: more places, closer together, on open ground seen from afar, and land that lets a walker through` : '');
    for (const seed of [1, 2, 3]) {
      const r = play(logic, job, world, seed, randomAgent(seed * 7919), 1800);
      loopOf('a random player', r);
      r.verbs.forEach((v) => verbsSeen.add(v));
      if (r.status === 'won') { add('random play does not win', false, `a player pressing random buttons won after ${r.seconds} s`); break; }
    }
    const u = play(logic, job, world, 4, randomAgent(4242), 1800, { unlock: true });
    loopOf('a random player with every ability', u);
    u.verbs.forEach((v) => verbsSeenUnlocked.add(v));
    playRan = true;
    add('random players: no crash', true);
  } catch (e) {
    add('random players: no crash', false, crashText(e));
  }
  metrics.deathLoop = loop;
  add('no death loop', loop.drops < 4 && loop.jumps < 3,
    loop.drops >= 4 ? `${loop.who} lost health ${loop.drops} times within 1.5 s (at ${loop.at} s): give invulnerability after a hit, and respawn away from the hazard`
      : loop.jumps >= 3 ? `${loop.who} was thrown back or respawned ${loop.jumps} times within 5 s (at ${loop.at} s): a safe point or respawn that sends the player back into the danger again and again; record safe points only on safe ground and give a moment of invulnerability after a respawn` : '');

  // skill moments
  try {
    const moments = Array.isArray(logic.moments) ? logic.moments.slice(0, 4) : [];
    const asks = (job.design?.core || []).filter((c) => c && typeof c.skill === 'string' && c.skill.trim() && !/^none\b/i.test(c.skill.trim()));
    if (moments.length || asks.length) {
      const res = moments.map((mm) => probeMoment(logic, job.params, mm));
      metrics.moments = res.map((r) => ({ id: r.id, name: r.name, core: r.core, ok: r.ok, window: r.window, idle: r.idle, why: r.why }));
      const good = res.filter((r) => r.ok);
      add('skill moments', good.length > 0,
        !moments.length ? `the design's core asks for skill (${asks.map((c) => `${c.id}: ${c.skill}`).join('; ')}) but the rules export no moments` : good.length ? '' : res.map((r) => `moment ${r.id}: ${r.why}`).join('; '));
    }
  } catch (e) {
    add('skill moments', false, `crashed: ${crashText(e)}`);
  }

  // the hero kit: its view, a fair fight, gear to find
  if (m.contract === 'openworld/2') {
    try {
      const hp = heroProblems(o0);
      add('hero: the player is the kit', !hp.length, hp.join('; '));
      const s0 = logic.init(job.params, job.world, 5);
      const foes = Array.isArray(s0.foes) ? s0.foes : [];
      const types = new Set(foes.map((f) => f.type));
      metrics.foes = { count: foes.length, types: [...types] };
      if (foes.length < 3 || types.size < 2) add('fight: foes to fight', false, `the world has ${foes.length} foe(s) of ${types.size} type(s) from E.addFoe; spawn the design's fighting inhabitants with E.addFoe: at least 3, of at least 2 types`);
      else {
        // a fighter is dropped 7 m from the foe nearest the spawn; one on one: the rest of its band
        // (kit foes within 60 m) is set aside. Each fighter gets a fresh copy of the same start.
        const sp = s0.hero.body.pos;
        const nearest = foes.map((f, i) => ({ i, d: Math.hypot(f.body.pos[0] - sp[0], f.body.pos[2] - sp[2]) })).sort((x, y) => x.d - y.d)[0].i;
        const duel = (makeAgent) => {
          const st = JSON.parse(JSON.stringify(s0));
          const target = st.foes[nearest];
          let at = null;
          for (const a of [0, 1, 2, 3, 4, 5, 6, 7]) {
            const x = target.body.pos[0] + Math.sin(a * Math.PI / 4) * 7; const z = target.body.pos[2] + Math.cos(a * Math.PI / 4) * 7;
            const y = E.topAt(world, x, z);
            if (y > world.waterLevel + 0.3 && y < 1e3 && Math.abs(y - target.body.pos[1]) < 2.5) { at = [x, y, z]; break; }
          }
          if (!at) at = [target.body.pos[0], target.body.pos[1] + 0.2, target.body.pos[2] + 3];
          st.hero.body.pos = at; st.hero.body.vel = [0, 0, 0];
          for (const f of st.foes) if (f !== target && Math.hypot(f.body.pos[0] - target.body.pos[0], f.body.pos[2] - target.body.pos[2]) < 60) { f.state = 'down'; f.t = 1e9; f.downAt = -1e9; }
          const agent = makeAgent(target.id);
          let warnSeen = -999; let firstHit = -1; let unwarned = 0; let downAt = -1; let knocked = 0;
          const n = { parried: 0, blocked: 0, heavy: 0, hits: 0, byTarget: 0 };
          for (let t = 0; t < 60 * 30 && downAt < 0; t++) {
            const o = logic.observe(st);
            if ((o.entities || []).some((e) => e.hostile && /wind|charge|aim|tele|warn|ready/i.test(e.state || '') && Math.hypot(e.pos[0] - o.player.pos[0], e.pos[2] - o.player.pos[2]) < 25)) warnSeen = t;
            logic.step(st, agent(o));
            const ev = st.events || [];
            if (ev.includes('hero:parried')) n.parried++;
            if (ev.includes('hero:blocked')) n.blocked++;
            if (ev.includes('verb:heavy')) n.heavy++;
            if (ev.includes('hero:hit')) {
              n.hits++;
              // the world's own hurts (hot ground, the rules' creatures) are not the target's doing
              if (st.hero.lastHurtBy === target.id) { n.byTarget++; if (firstHit < 0) firstHit = t; if (t - warnSeen > 45) unwarned++; }
            }
            if (ev.includes('hero:down')) { knocked++; break; }
            if (target.state === 'down') downAt = t;
          }
          // a fall mostly to other things says nothing about this foe
          const byOthers = knocked && n.byTarget * 2 < n.hits;
          return { target, downAt, firstHit, unwarned, knocked: byOthers ? 0 : knocked, downByOthers: byOthers ? 1 : 0, n, hpLeft: Math.round(st.hero.hp * 10) / 10 };
        };
        const plain = duel(fighterAgent);
        const skilled = duel(skilledFighterAgent);
        const target = plain.target;
        const secs = (t) => (t < 0 ? null : Math.round(t / 3) / 10);
        metrics.fight = {
          target: `${target.name} (${target.type})`, downAfterS: secs(plain.downAt), heroHitFirstS: secs(plain.firstHit), unwarnedHits: plain.unwarned, knockedDown: plain.knocked, hitsTaken: plain.n.hits, hitsByTarget: plain.n.byTarget, downByOthers: plain.downByOthers, hpLeft: plain.hpLeft,
          skilled: { downAfterS: secs(skilled.downAt), knockedDown: skilled.knocked, parries: skilled.n.parried, blocks: skilled.n.blocked, heavyBlows: skilled.n.heavy, hitsTaken: skilled.n.hits, hpLeft: skilled.hpLeft },
        };
        const fp = [];
        if (plain.downAt < 0 && !plain.knocked && !plain.downByOthers) fp.push(`a fighter who rolls when it winds up and swings in reach did not bring down ${target.name} (${target.type}, hp ${target.maxHp}) within a minute (its hp is now ${Math.round(target.hp * 10) / 10}): lower its hp or make the start weapon land`);
        if (plain.unwarned) fp.push(`the hero was hurt ${plain.unwarned} time(s) with no foe in a windup state within 1.5 s before; foes must wind up (a state with "windup") before they hurt`);
        if (plain.knocked) fp.push(`one on one, ${target.name} (${target.type}, dmg ${target.dmg}) knocked down a fighter who rolls when it winds up and swings in reach, before it fell (its hp ${Math.round(target.hp * 10) / 10} of ${target.maxHp}); a foe near the start must be beatable: lower its dmg or hp, lengthen its windup, or give the start weapon more damage`);
        add('fight: a fair fight', !fp.length, fp.join('; '));
      }
      // foes the hero can get at: within a swing of ground it reaches, walls the rules forbid
      // climbing passed only as high as a jump (the probe climbs a plain wall; the rules' noClimb
      // is what the hero meets in this world)
      if (env && foes.length) {
        const sr = logic.init(job.params, job.world, 5);
        logic.step(sr, {});
        const rule = typeof E.lastClimbRule === 'function' ? E.lastClimbRule() : null;
        const jump = Math.max(0, ...(env.distinct || []).map((d) => d.rise || 0));
        const renv = { ...env, noClimb: rule, step: Math.max(0.55, jump - 0.1) };
        const targets = foes.map((f) => ({ id: f.id, label: f.name, pos: f.body.pos, size: f.size || [1, 2, 1], rise: 2.2 }));
        const r = reachability(world, renv, targets);
        const out = r.unreachable;
        // bands: unreachable foes within 40 m of each other are one band
        const bands = [];
        for (const u of out) {
          const b = bands.find((x) => Math.hypot(x.pos[0] - u.pos[0], x.pos[2] - u.pos[2]) < 40);
          if (b) b.n++; else bands.push({ pos: u.pos, n: 1, label: u.label, nearest: u.nearest, gap: u.nearestReachableM });
        }
        metrics.foeReach = { foes: foes.length, unreachable: out.length, bands: bands.length, climbRule: rule === true ? 'none' : typeof rule === 'function' ? 'some walls' : 'all', jumpM: Math.round(jump * 100) / 100 };
        const share = out.length / foes.length;
        add('foes: the hero can reach them', share <= 0.1,
          share <= 0.1 ? '' : `${out.length} of ${foes.length} foes stand where the hero cannot get within a swing of them (walls the rules forbid climbing are passed only as high as a jump, ${Math.round(jump * 10) / 10} m): ${bands.slice(0, 4).map((b) => `${b.n} x ${b.label} at [${Math.round(b.pos[0])}, ${Math.round(b.pos[1])}, ${Math.round(b.pos[2])}] (nearest reachable ground ${b.gap} m away${b.nearest ? ` at height ${b.nearest[1]}` : ''})`).join('; ')}; spawn those foes on ground the hero can walk or climb to, or let those walls be climbed`);
      }
      // gear: weapons to carry, find or take
      const weap = [];
      for (const i of s0.hero.bag || []) if (i.kind === 'weapon') weap.push(i);
      for (const l of s0.loot || []) if (l.item?.kind === 'weapon') weap.push(l.item);
      for (const f of foes) for (const d of f.drops || []) if (d.item?.kind === 'weapon') weap.push(d.item);
      const byId = new Map(weap.map((w) => [w.id, w]));
      const wt = new Set([...byId.values()].map((w) => w.type));
      metrics.gear = { weapons: [...byId.keys()], types: [...wt], loot: (s0.loot || []).length };
      add('gear: weapons to find', byId.size >= 3 && wt.size >= 2, byId.size >= 3 && wt.size >= 2 ? '' : `the hero can carry, find or take ${byId.size} weapon(s) of ${wt.size} type(s) (start items, E.dropLoot in places, foes' drops); need 3 of 2 types`);
    } catch (e) {
      add('fight: a fair fight', false, `crashed: ${crashText(e)}`);
    }
  }

  if (designVerbs.length && playRan) {
    const missingVerbs = designVerbs.filter((v) => !verbsSeen.has(v.id) && !verbsSeenUnlocked.has(v.id)).map((v) => v.id);
    metrics.verbs = { seen: [...verbsSeen], seenUnlocked: [...verbsSeenUnlocked] };
    // the usual cause: the event is sent only when the verb works (next to a stone, with water in the pouch)
    add('verbs are used', !missingVerbs.length, missingVerbs.length ? `no 'verb:<id>' event for ${missingVerbs.join(', ')} while test players pressed and held every button (and the prompted key wherever a prompt showed) for minutes: emit 'verb:<id>' on every press of the verb's button (a hold: when it starts; atk: every swing), also when nothing comes of it there (the message then says why), not only when it works` : '');
  }

  try { metrics.parityHash = parityHash(); } catch (e) { add('parity run', false, crashText(e)); }

  if (times.length) {
    times.sort((x, y) => x - y);
    const p95 = pct(times, 0.95);
    metrics.perf = { msPerTickP95: Math.round(p95 * 1000) / 1000, msPerTickMax: Math.round(times[times.length - 1] * 1000) / 1000 };
    add('perf', p95 <= LIMITS.msPerTick, p95 > LIMITS.msPerTick ? `step + observe takes ${p95.toFixed(2)} ms per tick while wandering (p95; limit ${LIMITS.msPerTick}): let things far from the player sleep (E.awake), query with E.objectsNear / E.gridOf instead of scanning every object, and cache observe() output that rarely changes` : '');
  }
  return { checks, metrics };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(
    (r) => process.stdout.write(JSON.stringify({ ok: r.checks.every((c) => c.pass), ...r })),
    (e) => process.stdout.write(JSON.stringify({ ok: false, checks: [{ name: 'worker', pass: false, detail: e.stack || e.message }], metrics: {} })),
  );
}
