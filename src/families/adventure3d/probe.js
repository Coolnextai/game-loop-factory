// Movement probe: what can this game's player physically do, measured by
// playing its rules in small test worlds. It knows no verb names: it tries
// button patterns (tap, hold, tap-then-hold, double tap, one button then
// another) while running, keeps the patterns that move the player
// differently, and measures with them:
//   speed   m/s on flat ground
//   climb   the highest ledge the player gets onto (m)
//   gap     the widest pit crossed (m), for drops of 0, 4 and 10 m
//   swim    whether 14 m of water can be crossed
// The reachability check (reach.js) turns this into "which objectives can be
// reached from the spawn". Abilities a game unlocks later are not measured:
// the probe sees the player as the game starts.
import { linkEnds } from './reach.js';
import { topAt } from './engine/world.js';
import { crashText } from './crash.js';

const BUTTONS = ['a', 'b', 'x', 'y'];

/** Button patterns: at(t) -> buttons held t ticks after the pattern starts. */
export function patterns() {
  const list = [{ name: 'run', at: () => ({}) }];
  for (const k of BUTTONS) {
    list.push({ name: `tap ${k}`, at: (t) => (t < 2 ? { [k]: true } : {}) });
    list.push({ name: `hold ${k}`, at: () => ({ [k]: true }) });
    list.push({ name: `tap ${k}, hold ${k} from t8`, at: (t) => (t < 2 || t >= 8 ? { [k]: true } : {}) });
    list.push({ name: `double ${k}`, at: (t) => (t < 2 || (t >= 10 && t < 12) ? { [k]: true } : {}) });
    for (const j of BUTTONS) {
      if (j === k) continue;
      list.push({ name: `hold ${k}, tap ${j} at t10`, at: (t) => ({ [k]: true, ...(t >= 10 && t < 12 ? { [j]: true } : {}) }) });
    }
  }
  return list;
}

function spec(extra) {
  return {
    size: [48, 16], cell: 1, quantize: 0,
    base: { height: 1, material: 'ground' }, materials: { ground: { color: '#888888' } },
    objects: [], regions: [], ...extra,
  };
}

/**
 * Run along +x from the spawn; the pattern starts after `runup` ticks.
 * Returns true once success(obs), false on fail(obs), the end of the game or the tick limit.
 */
function run(logic, params, sp, pat, { runup = 10, after = 75, success = () => false, fail = () => false, trace } = {}) {
  const s = logic.init(params, sp, 1);
  for (let t = 0; t < runup + after; t++) {
    const held = t >= runup ? pat.at(t - runup) : {};
    logic.step(s, { move: [1, 0], ...held });
    const o = logic.observe(s);
    if (trace) trace(o, t - runup);
    if (success(o)) return true;
    if (fail(o) || o.status !== 'running') return false;
  }
  return false;
}

/**
 * @param {object} logic   the game module
 * @param {object} params
 * @param {object} [o]
 * @param {number} [o.gravity]  the game world's gravity (probe worlds use the same)
 * @param {number} [o.budgetMs]
 */
export function probeMovement(logic, params, { gravity = 24, budgetMs = 12000 } = {}) {
  const t0 = Date.now();
  const left = () => budgetMs - (Date.now() - t0);
  const result = { speed: 0, climb: 0, climbBy: null, gap: {}, gapBy: {}, swim: false, distinct: [], problems: [], ms: 0 };

  // 1. what each pattern does on flat ground; keep one pattern per distinct trajectory
  const flat = spec({ gravity, size: [96, 16], spawn: [4, 8] });
  const seen = new Map();
  try {
    for (const pat of patterns()) {
      let peak = 1; let x0 = null; let air = 0; const sig = [];
      run(logic, params, flat, pat, {
        trace: (o, t) => {
          if (t === 0) x0 = o.player.pos[0];
          if (t < 0) return;
          peak = Math.max(peak, o.player.pos[1]);
          if (!o.player.onGround) air++;
          if (t % 5 === 0) sig.push(o.player.pos.map((v) => Math.round(v * 10)).join(','));
        },
      });
      const key = sig.join(';');
      if (!seen.has(key)) seen.set(key, { pat, rise: peak - 1, air });
      if (pat.name === 'run') {
        const s = logic.init(params, flat, 1);
        for (let t = 0; t < 15; t++) logic.step(s, { move: [1, 0] });
        const a = logic.observe(s).player.pos[0];
        for (let t = 0; t < 30; t++) logic.step(s, { move: [1, 0] });
        result.speed = Math.round((logic.observe(s).player.pos[0] - a) * 100) / 100; // 30 ticks = 1 s
      }
    }
  } catch (e) {
    result.problems.push(`the rules crash in a flat test world with no objects: ${crashText(e)}`);
    result.ms = Date.now() - t0;
    return result;
  }
  const distinct = [...seen.values()];
  result.distinct = distinct.map((d) => ({ pattern: d.pat.name, rise: Math.round(d.rise * 100) / 100, airTicks: d.air }));
  const byRise = distinct.filter((d) => d.rise > 0.05).sort((a, b) => b.rise - a.rise).map((d) => d.pat);
  const byAir = distinct.slice().sort((a, b) => b.air - a.air).map((d) => d.pat);
  const leads = [0.5, 1.2, 2.2, 3.5];

  const tryAll = (pats, make, edge, success, fail, after = 75) => {
    for (const pat of pats) {
      for (const lead of leads) {
        if (left() <= 0) return null;
        // spawn so that the pattern starts `lead` meters before the edge after a 10-tick run-up
        const sp = make(edge - lead - result.speed / 3);
        if (run(logic, params, sp, pat, { success, fail, after })) return pat.name;
      }
    }
    return null;
  };

  // 2. climb: binary search the ledge height above the ground
  let lo = 0; let hi = 16;
  for (let i = 0; i < 7 && left() > 0 && byRise.length; i++) {
    const h = (lo + hi) / 2;
    const by = tryAll(byRise, (x) => spec({ gravity, spawn: [x, 8], ops: [{ op: 'rect', min: [24, 0], max: [48, 16], height: 1 + h }] }), 24,
      (o) => o.player.pos[0] >= 24.3 && o.player.pos[1] >= 1 + h - 0.05 && o.player.onGround, () => false);
    if (by) { lo = h; result.climbBy = by; } else hi = h;
  }
  // without any jump the player still walks up small steps
  if (!result.climbBy) {
    const step = [0.25, 0.5, 0.75, 1].filter((h) => run(logic, params, spec({ gravity, spawn: [20, 8], ops: [{ op: 'rect', min: [24, 0], max: [48, 16], height: 1 + h }] }), { at: () => ({}) },
      { runup: 0, after: 45, success: (o) => o.player.pos[0] >= 24.3 && o.player.pos[1] >= 1 + h - 0.05 }));
    lo = step.length ? step[step.length - 1] : 0;
  }
  result.climb = Math.round(lo * 100) / 100;

  // 3. gaps: a pit between two platforms, the far one `drop` meters lower
  for (const drop of [0, 4, 10]) {
    let glo = 0; let ghi = 64; let by = null;
    for (let i = 0; i < 7 && left() > 0; i++) {
      const g = (glo + ghi) / 2;
      const edge = 24;
      const r = tryAll(byAir, (x) => spec({
        gravity, size: [100, 16], spawn: [x, 8], base: { height: -40, material: 'ground' },
        ops: [
          { op: 'rect', min: [0, 0], max: [edge - 0.5, 16], height: 1 + drop },
          { op: 'rect', min: [edge + g + 0.5, 0], max: [100, 16], height: 1 },
        ],
      }), edge,
      (o) => o.player.pos[0] >= edge + g + 0.8 && o.player.onGround && o.player.pos[1] > 0.9,
      (o) => o.player.pos[1] < -3, 90 + 30 * drop);
      if (r) { glo = g; by = r; } else ghi = g;
    }
    result.gap[drop] = Math.round(glo * 100) / 100;
    result.gapBy[drop] = by;
  }

  // 4. water: 14 m of it between two shores
  if (left() > 0) {
    const sp = spec({ gravity, size: [64, 16], spawn: [16, 8], waterLevel: 0.5, ops: [{ op: 'rect', min: [20, 0], max: [34, 16], height: -2 }] });
    result.swim = byAir.slice(0, 4).concat([{ name: 'run', at: () => ({}) }]).some((pat) => run(logic, params, sp, pat, {
      runup: 0, after: 240, success: (o) => o.player.pos[0] >= 35 && o.player.onGround,
    }));
  }
  result.ms = Date.now() - t0;
  if (left() <= 0) result.problems.push(`movement probe ran out of time after ${result.ms} ms (rules too slow?)`);
  return result;
}

/**
 * Link probe: does each world link (a route the rules make: zipline, ferry,
 * vent, grapple point) carry the player? With every ability unlocked, the
 * player starts next to `from` and steers toward `to` while trying the link's
 * verb button (tap, hold, tap then hold, double, with a jump, from standing).
 * A two-way link is tried both ways.
 * @param {object} logic
 * @param {object} params
 * @param {object} spec       the game's world spec (the probe only moves the spawn)
 * @param {object} world      loadWorld(spec)
 * @param {object[]} links    spec.links
 * @param {object} o
 * @param {(verb:string)=>string|null} o.buttonOf   the button a verb is on
 * @param {(state:object)=>object} [o.unlock]       state with every ability
 * @returns {{ id, verb, ok, by, why }[]}
 */
export function probeLinks(logic, params, spec, world, links, { buttonOf = () => null, unlock = (s) => s, budgetMs = 15000, speed = 4 } = {}) {
  const t0 = Date.now();
  const left = () => budgetMs - (Date.now() - t0);
  const out = [];
  for (const l of links) {
    const e = linkEnds(world, l);
    if (e.problem) { out.push({ id: l.id, verb: l.verb, ok: false, why: e.problem }); continue; }
    const k = buttonOf(l.verb);
    const there = carry(e.from, e.fromSize, e.to, e.toSize, k, l.verb);
    const back = l.oneWay || !there.ok ? null : carry(e.to, e.toSize, e.from, e.fromSize, k, l.verb);
    const ok = there.ok && (l.oneWay || back.ok);
    const r1 = (v) => Math.round(v * 10) / 10;
    out.push({
      id: l.id, verb: l.verb, ok, by: there.by, backBy: back?.by || null, near: (!there.ok ? there.near : back?.near) || null,
      span: { across: r1(Math.hypot(e.to[0] - e.from[0], e.to[2] - e.from[2])), rise: r1(e.to[1] - e.from[1]) },
      why: ok ? '' : !there.ok ? `from ${fmt(e.from)} the player does not get to ${fmt(e.to)} (${there.why})` : `the way back from ${fmt(e.to)} to ${fmt(e.from)} does not work (${back.why}); mark the link oneWay if it is one`,
    });
  }
  return out;

  function carry(from, fromSize, to, toSize, k, verb) {
    const sp = startNear(from, fromSize, to);
    if (!sp) return { ok: false, why: 'no ground to stand on next to the start' };
    const keys = k ? [k] : ['a', 'b', 'x', 'y'];
    const pats = [];
    for (const b of keys) {
      pats.push({ name: `hold ${b}`, at: () => ({ [b]: true }) });
      pats.push({ name: `tap ${b}`, at: (t) => (t < 2 ? { [b]: true } : {}) });
      pats.push({ name: `tap ${b} standing, then walk`, still: 20, at: (t) => (t < 2 ? { [b]: true } : {}) });
      pats.push({ name: `tap ${b}, hold ${b} from t8`, at: (t) => (t < 2 || t >= 8 ? { [b]: true } : {}) });
      pats.push({ name: `double ${b}`, at: (t) => (t < 2 || (t >= 10 && t < 12) ? { [b]: true } : {}) });
      if (b !== 'a') {
        pats.push({ name: `jump, then hold ${b}`, at: (t) => ({ ...(t < 2 ? { a: true } : {}), ...(t >= 6 ? { [b]: true } : {}) }) });
        pats.push({ name: `hold ${b}, tap a at t10`, at: (t) => ({ [b]: true, ...(t >= 10 && t < 12 ? { a: true } : {}) }) });
      }
    }
    pats.push({ name: 'walk', at: () => ({}) });
    // routes that build up first (rise on a vent, wind up a winch): stay at the start, then go
    for (const b of keys) {
      for (const dwell of [45, 90]) {
        pats.push({ name: `tap a, hold ${b} from t8 over the start for ${dwell} ticks, then go`, dwell, at: (t) => ({ ...(t < 2 ? { a: true } : {}), ...(t >= 8 ? { [b]: true } : {}) }) });
        pats.push({ name: `hold ${b} at the start for ${dwell} ticks, then go`, dwell, at: () => ({ [b]: true }) });
      }
    }
    const dist = Math.hypot(to[0] - sp.x, to[2] - sp.z);
    const ticks = Math.max(300, Math.min(900, Math.round((dist / Math.max(1, speed)) * 30 * 3 + 150)));
    const reachR = 3 + Math.max(toSize[0], toSize[2]) / 2;
    const tried = `tried ${pats.length} button patterns: ${pats.map((p) => p.name).join(', ')}`;
    // what the tries did, so a failure says why and not only that it failed
    let best = null; let fired = 0; const seen = new Set(); const said = new Set(); let moved = null;
    for (const pat of pats) {
      if (left() <= 0) return { ok: false, why: `out of probe time${best ? `; ${what()}` : ''}` };
      let s;
      try {
        s = logic.init(params, { ...spec, spawn: [sp.x, sp.z] }, 1);
        const u = unlock(s);
        if (u && typeof u === 'object') s = u;
      } catch (err) { return { ok: false, why: `init or unlockAll threw: ${err.message}` }; }
      let prev = logic.observe(s).player.pos; let top = prev[1];
      for (let t = 0; t < ticks; t++) {
        const p = prev;
        const aim = pat.dwell && t < pat.dwell ? from : to;
        const dx = aim[0] - p[0]; const dz = aim[2] - p[2]; const d = Math.hypot(dx, dz);
        const still = (pat.still && t < pat.still) || d < 0.3;
        const tt = pat.still ? (t < pat.still ? t : t - pat.still + 2) : t;
        logic.step(s, { move: still ? [0, 0] : [dx / d, dz / d], ...pat.at(tt) });
        const o = logic.observe(s);
        const q = o.player.pos;
        for (const ev of o.events || []) {
          if (typeof ev !== 'string') continue;
          if (ev === `verb:${verb}`) fired++;
          else if (seen.size < 8) seen.add(ev);
        }
        for (const m of o.messages || []) if (typeof m === 'string' && said.size < 3) said.add(m);
        if (Math.hypot(q[0] - p[0], q[2] - p[2]) > 4 && !moved) moved = { from: p, to: q, t, pat: pat.name };
        top = Math.max(top, q[1]);
        const gap = Math.hypot(q[0] - to[0], q[2] - to[2]);
        if (gap <= reachR && Math.abs(q[1] - to[1]) <= 3) return { ok: true, by: pat.name };
        if (!best || gap < best.gap - 0.05) best = { gap, at: q, pat: pat.name, top };
        else if (best.pat === pat.name) best.top = Math.max(best.top, top);
        prev = q;
        if (o.status !== 'running') break;
      }
    }
    return { ok: false, why: `${what()}; ${tried}`, near: what() };

    function what() {
      const r1 = (v) => Math.round(v * 10) / 10;
      const parts = [`closest: ${r1(best.gap)} m short of the end, at ${fmt3(best.at)} by "${best.pat}" (start ground ${r1(from[1])}, end ground ${r1(to[1])}, highest point on that try ${r1(best.top)})`];
      parts.push(fired ? `verb:${verb} fired ${fired} times` : `verb:${verb} never fired (is it unlocked by unlockAll, on the button meta.controls gives it, and allowed here?)`);
      if (seen.size) parts.push(`other events: ${[...seen].join(', ')}`);
      if (said.size) parts.push(`messages: ${[...said].join(' / ')}`);
      if (moved) parts.push(`on "${moved.pat}" the player jumped from ${fmt3(moved.from)} to ${fmt3(moved.to)} in one tick (a respawn?)`);
      return parts.join('; ');
    }
  }

  // a spot to stand on beside `from`, toward `to` if possible, about at its height
  function startNear(from, size, to) {
    const r = Math.max(size[0], size[2]) / 2 + 0.9;
    const toward = Math.atan2(to[2] - from[2], to[0] - from[0]);
    const tries = [];
    for (let i = 0; i < 8; i++) {
      const a = toward + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * (Math.PI / 4);
      tries.push([from[0] + Math.cos(a) * r, from[2] + Math.sin(a) * r]);
    }
    tries.push([from[0], from[2]]); // the object's own top last
    for (const [x, z] of tries) {
      if (x < 0.5 || z < 0.5 || x > world.sizeM[0] - 0.5 || z > world.sizeM[1] - 0.5) continue;
      const y = topAt(world, x, z);
      if (Math.abs(y - from[1]) > 2.5 || y < world.waterLevel) continue;
      return { x, z };
    }
    return null;
  }
}

const fmt = (p) => `[${Math.round(p[0])}, ${Math.round(p[2])}]`;
const fmt3 = (p) => `[${p.map((v) => Math.round(v * 10) / 10).join(', ')}]`;

// ---------- skill moments: does the timing of the player's acts decide the outcome?
// The rules export moments: small scenes ({ id, name, core, ticks, setup(params) -> state,
// input(t) -> action: the good play as a script of time, done(state) -> boolean }).
// Each is played as written, with nothing pressed, with the whole script earlier and
// later (timing against the world), and with only the buttons earlier and later (timing
// against the player's own movement). A skill moment passes as written, fails with
// nothing pressed, fails for some shift within 2 s, and survives a shift of 2 ticks.
const WHOLE = [-60, -30, -15, -2, 2, 15, 30, 60];
const PRESS = [-24, -16, -10, -6, -4, -2, 2, 4, 6, 10, 16, 24];

function playMoment(logic, params, m, script) {
  const s = m.setup(params);
  if (!s || typeof s !== 'object') throw new Error('setup(params) did not return a state');
  const ticks = Math.min(900, Math.max(1, Math.round(m.ticks) || 300));
  for (let t = 0; t < ticks; t++) {
    logic.step(s, script(t) || {});
    const st = typeof logic.status === 'function' ? logic.status(s) : s.status;
    if (st && st !== 'running') break;
  }
  return !!m.done(s);
}

/**
 * @returns {{ id, name, core, ok, plays, idle, timing: { whole: {shift: bool}, press: {shift: bool} },
 *             window: number|null (s: contiguous button shifts around 0 that still work), why }}
 */
export function probeMoment(logic, params, m) {
  const out = { id: String(m?.id), name: m?.name, core: m?.core, ok: false, plays: false, idle: null, timing: { whole: {}, press: {} }, window: null, why: '' };
  if (!m || typeof m.setup !== 'function' || typeof m.input !== 'function' || typeof m.done !== 'function') {
    out.why = 'a moment needs setup(params), input(t) and done(state) functions';
    return out;
  }
  try {
    const good = (t) => (t >= 0 ? m.input(t) : {});
    out.plays = playMoment(logic, params, m, good);
    out.idle = playMoment(logic, params, m, () => ({}));
    for (const k of WHOLE) out.timing.whole[k] = playMoment(logic, params, m, (t) => good(t - k));
    for (const k of PRESS) {
      out.timing.press[k] = playMoment(logic, params, m, (t) => {
        const a = { ...(good(t) || {}) };
        const b = good(t - k) || {};
        for (const btn of BUTTONS) { if (b[btn]) a[btn] = b[btn]; else delete a[btn]; }
        return a;
      });
    }
  } catch (e) {
    out.why = `crashed: ${e.message}`;
    return out;
  }
  let lo = 0; let hi = 0;
  const press = out.timing.press;
  for (const k of PRESS.filter((x) => x < 0).sort((x, y) => y - x)) { if (press[k]) lo = k; else break; }
  for (const k of PRESS.filter((x) => x > 0).sort((x, y) => x - y)) { if (press[k]) hi = k; else break; }
  const shifts = [...Object.entries(out.timing.whole), ...Object.entries(press)];
  const failsAt = shifts.filter(([k, v]) => !v && Math.abs(k) > 2).map(([k]) => Number(k));
  out.window = out.plays ? Math.round(((hi - lo) / 30) * 100) / 100 : null;
  const tight = !out.timing.whole[-2] || !out.timing.whole[2];
  if (!out.plays) out.why = 'the good play as written does not succeed (done(state) is false after it)';
  else if (out.idle) out.why = 'pressing nothing succeeds too: nothing here asks for the player';
  else if (!failsAt.length) out.why = 'every shift of the timing up to 2 s still succeeds: the outcome does not depend on when the player acts';
  else if (tight) out.why = 'a shift of 2 ticks (0.07 s) already fails: the window is too tight to play';
  else out.ok = true;
  return out;
}
