// The checks that run generated rules: started by gates.js in a locked-down
// child process (Node permission model: read the build and this folder only;
// no writes, no network, no child processes). The parent kills it on timeout.
// Input on stdin: { buildDir, design, options }. Output on stdout: one JSON report.
//   contract     exports, meta, observe() shape, plain-JSON state
//   selftests    the game's own rule tests
//   determinism  same seed + same inputs = same hash; a JSON copy of the state plays on identically
//   idle         a player who does nothing for a minute does not win, nothing crashes
//   random       button-mashing explorers for a minute each: no crash, no NaN, no fall out of the world
//   verbs        every verb of the design shows up as a 'verb:<id>' event when random players play
//   seeker       walks to open objectives, jumping when blocked: how many it completes (reported)
//   perf         step + observe time per tick
//   probe/reach  measured movement, and which objectives that movement reaches from the spawn;
//                in each phase the rules export (a tide): a recurring one's moves count for reach
//   moments      the rules' skill scenes, played as written, idle, and with the timing shifted:
//                the outcome must depend on when the player acts, in a window a person can hit
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { probeMovement, probeLinks, probeMoment, patterns } from './probe.js';
import { reachability } from './reach.js';
import { nonPlain, firstDiff } from './plainstate.js';
import { crashText } from './crash.js';

// where a JSON copy parts from the original: the first difference after 200 ticks, and what the copy changed
const plainWhy = (a, copy, split) => {
  const d = firstDiff(a, copy);
  return `${d ? `; after 200 ticks, original vs copy: ${d}` : ''}${split.length ? `; what the copy changed: ${split.join('; ')}` : ''}`;
};

const REQUIRED = ['meta', 'init', 'step', 'observe', 'status', 'hashState', 'selfTests'];
const STATUSES = new Set(['running', 'won', 'lost']);

async function readStdin() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

// small deterministic RNG for the agents (not the game's)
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

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const vec = (v, n = 3) => Array.isArray(v) && v.length === n && v.every(fin);

/** Problems with one observe() result; [] if it follows the contract. */
function observeProblems(o) {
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
  if (!Array.isArray(o.resources) || o.resources.some((r) => typeof r?.id !== 'string' || !fin(r.value) || !fin(r.max))) p.push('resources must be [{ id, name, value, max }]');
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
  }
  if (!Array.isArray(o.objectives) || !o.objectives.length) p.push('objectives must be a non-empty array');
  else {
    for (const x of o.objectives) {
      if (typeof x?.id !== 'string' || typeof x.label !== 'string' || typeof x.done !== 'boolean') { p.push('every objective needs id, label, done'); break; }
      if (x.pos !== undefined && x.pos !== null && !vec(x.pos)) { p.push(`objective ${x.id}: pos must be [x, y, z] or absent`); break; }
    }
  }
  if (!o.goal || typeof o.goal.label !== 'string' || typeof o.goal.done !== 'boolean') p.push('goal must be { label, done }');
  if (o.region !== null && o.region !== undefined && typeof o.region !== 'string') p.push('region must be a string or null');
  if (!Array.isArray(o.events) || o.events.some((e) => typeof e !== 'string')) p.push('events must be an array of strings');
  if (o.messages !== undefined && (!Array.isArray(o.messages) || o.messages.some((m) => typeof m !== 'string'))) p.push('messages must be an array of strings');
  if (o.hud !== undefined && (!Array.isArray(o.hud) || o.hud.some((h) => typeof h?.label !== 'string'))) p.push('hud must be [{ label, value }]');
  return p;
}

/** A button-mashing explorer: changes direction now and then, taps and holds buttons. */
function randomAgent(seed) {
  const r = rng(seed);
  let dir = [0, 0]; let until = 0;
  const hold = { a: 0, b: 0, x: 0, y: 0 };
  return (obs) => {
    if (obs.tick >= until) {
      const a = r() * Math.PI * 2;
      const m = r() < 0.15 ? 0 : 1;
      dir = [Math.sin(a) * m, Math.cos(a) * m];
      until = obs.tick + 15 + Math.floor(r() * 60);
    }
    const act = { move: dir };
    for (const k of ['a', 'b', 'x', 'y']) {
      if (hold[k] > 0) { hold[k]--; act[k] = true; } else if (r() < 0.04) { hold[k] = r() < 0.5 ? 1 : 2 + Math.floor(r() * 40); act[k] = true; }
    }
    return act;
  };
}

/**
 * Walks to an open objective (the nearest, or the first listed); when blocked, tries the
 * probe's best climbing pattern; mashes a little.
 */
function seekerAgent(seed, climbPattern, order = 'nearest') {
  const r = rng(seed);
  let lastPos = null; let stuckTicks = 0; let patStart = -1; let detour = 0; let detourDir = [0, 0];
  const pats = patterns();
  const pat = pats.find((p) => p.name === climbPattern) || pats[1];
  return (obs) => {
    const p = obs.player.pos;
    const open = (obs.objectives || []).filter((o) => !o.done && !o.locked && o.pos);
    let target = null; let best = Infinity;
    for (const o of open) {
      const d = Math.hypot(o.pos[0] - p[0], o.pos[2] - p[2]);
      if (order === 'listed' ? !target : d < best) { best = d; target = o; }
    }
    if (lastPos && Math.hypot(p[0] - lastPos[0], p[2] - lastPos[2]) < 0.02) stuckTicks++; else stuckTicks = 0;
    lastPos = p;
    let move = [0, 0];
    if (target) {
      const dx = target.pos[0] - p[0]; const dz = target.pos[2] - p[2]; const l = Math.hypot(dx, dz) || 1;
      move = [dx / l, dz / l];
    }
    if (detour > 0) { detour--; move = detourDir; }
    const act = { move };
    if (stuckTicks > 6 && patStart < 0) patStart = obs.tick;
    if (patStart >= 0) {
      Object.assign(act, pat.at(obs.tick - patStart));
      if (obs.tick - patStart > 40) {
        patStart = -1;
        if (stuckTicks > 30) { const a = r() * Math.PI * 2; detourDir = [Math.sin(a), Math.cos(a)]; detour = 30 + Math.floor(r() * 30); }
      }
    }
    // near the target: try every button now and then; an eager bot works each button in turn
    if (target && best < 4) {
      if (order === 'eager') { const k = ['b', 'x', 'y', 'a'][Math.floor(obs.tick / 30) % 4]; if (obs.tick % 30 < 18) act[k] = true; }
      else for (const k of ['a', 'b', 'x', 'y']) if (r() < 0.08) act[k] = true;
    }
    return act;
  };
}

function play(logic, job, seed, agent, ticks, { unlock = false, onObs } = {}) {
  const s = logic.init(job.params, job.world, seed);
  if (unlock && logic.unlockAll) logic.unlockAll(s);
  const verbs = new Set();
  let maxDone = 0;
  let obs = logic.observe(s);
  const times = [];
  for (let t = 0; t < ticks && logic.status(s) === 'running'; t++) {
    const act = agent(obs);
    const t0 = performance.now();
    logic.step(s, act);
    obs = logic.observe(s);
    times.push(performance.now() - t0);
    for (const e of obs.events || []) if (typeof e === 'string' && e.startsWith('verb:')) verbs.add(e.slice(5));
    maxDone = Math.max(maxDone, obs.objectives.filter((o) => o.done && !o.optional).length);
    const pp = obs.player.pos;
    if (!vec(pp)) throw new Error(`player.pos became ${JSON.stringify(pp)} at tick ${obs.tick}`);
    if (pp[1] < -200) throw new Error(`the player fell out of the world (y ${pp[1].toFixed(1)}) at tick ${obs.tick}`);
    if (onObs) onObs(obs, t);
  }
  const status = logic.status(s);
  // a win while required objectives are open: the objectives or the win condition are wrong
  const winUndone = status === 'won' ? (obs.objectives || []).filter((o) => !o.optional && !o.done).map((o) => o.label || o.id) : [];
  return { status, verbs, maxDone, times, obs, state: s, seconds: Math.round((obs.tick || 0) / 30), winUndone };
}

async function main() {
  const job = await readStdin();
  const checks = [];
  const metrics = {};
  const add = (name, pass, detail = '') => checks.push({ name, pass: !!pass, detail: String(detail) });
  const logic = await import(pathToFileURL(path.join(job.buildDir, 'logic.js')).href);
  const E = await import(pathToFileURL(path.join(job.buildDir, 'engine', 'index.js')).href);
  const designVerbs = (job.design?.verbs || []).map((v) => ({ id: v.id, locked: !!v.unlockedBy }));

  // the state hash after the scripted parity inputs (the browser check compares)
  const parityHash = () => {
    const s = logic.init(job.params, job.world, 1);
    // as the browser plays: observe() after every step (a rule that keeps bookkeeping in observe still matches)
    for (const a of job.parityActions || []) { logic.step(s, a); logic.observe(s); }
    return logic.hashState(s);
  };

  // contract
  const missing = REQUIRED.filter((k) => !(k in logic));
  const m = logic.meta || {};
  const metaProblems = [];
  if (m.contract !== 'adventure3d/1') metaProblems.push("meta.contract must be 'adventure3d/1'");
  if (m.tickRate !== 30) metaProblems.push('meta.tickRate must be 30');
  if (!m.controls || typeof m.controls !== 'object') metaProblems.push('meta.controls must be { a, b, x, y } labels');
  if (!Array.isArray(m.verbs)) metaProblems.push('meta.verbs must list the verb ids');
  add('contract: exports', !missing.length, missing.length ? `missing exports: ${missing.join(', ')}` : '');
  add('contract: meta', !metaProblems.length, metaProblems.join('; '));
  if (missing.length) return { checks, metrics };

  const world = E.loadWorld(job.world);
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
  // the world object an objective is at gives its size (reached from its edge, not its centre)
  const sizeOf = (id) => world.objects.find((x) => x.id === id)?.size || null;
  const rangeOf = (id) => (job.design?.objectives || []).find((x) => x.id === id)?.range;
  metrics.objectives = (o0.objectives || []).map((o) => ({ id: o.id, label: o.label, optional: !!o.optional, pos: o.pos || null, size: sizeOf(o.id), range: rangeOf(o.id) }));

  // the game's own tests
  try {
    const tests = logic.selfTests();
    const failed = tests.filter((t) => !t.pass);
    metrics.selfTests = { total: tests.length, failed: failed.map((t) => `${t.name}: ${t.detail}`), passed: tests.filter((t) => t.pass).map((t) => String(t.name)) };
    add('selftests', tests.length >= 5 && !failed.length,
      tests.length < 5 ? `only ${tests.length} self-tests; write at least 5 (one per verb, one per interaction that matters)` : failed.map((t) => `${t.name}: ${t.detail}`).slice(0, 6).join('; '));
  } catch (e) {
    add('selftests', false, `selfTests threw: ${crashText(e)}`);
  }

  // determinism and plain-JSON state
  try {
    const agent = () => randomAgent(99);
    const a = logic.init(job.params, job.world, 7); const b = logic.init(job.params, job.world, 7);
    const ga = agent(); const gb = agent();
    for (let t = 0; t < 400; t++) {
      logic.step(a, ga(logic.observe(a)));
      logic.step(b, gb(logic.observe(b)));
    }
    const same = logic.hashState(a) === logic.hashState(b);
    const where = same ? null : firstDiff(a, b);
    add('determinism', same, same ? '' : `two runs with the same seed and inputs ended in different states (randomness or time outside state.rng?)${where ? `; first difference after 400 ticks: ${where}` : ''}`);
    const split = nonPlain(a);
    const copy = JSON.parse(JSON.stringify(a));
    const sameCopy = logic.hashState(copy) === logic.hashState(a);
    const g1 = randomAgent(5); const g2 = randomAgent(5);
    for (let t = 0; t < 200; t++) {
      logic.step(a, g1(logic.observe(a)));
      logic.step(copy, g2(logic.observe(copy)));
    }
    const plays = logic.hashState(copy) === logic.hashState(a);
    add('state is plain JSON', sameCopy && plays,
      !sameCopy ? `hashState of a JSON copy of the state differs (Map, Set, class or function in the state?)${split.length ? `: ${split.join('; ')}` : ''}`
        : !plays ? `a JSON copy of the state plays on differently (keep everything in plain objects and arrays)${plainWhy(a, copy, split)}` : '');
  } catch (e) {
    add('determinism', false, `crashed: ${crashText(e)}`);
  }

  // idle, random, unlocked random
  const verbsSeen = new Set(); const verbsSeenUnlocked = new Set();
  let times = [];
  const wins = []; // every bot win: { who, seconds, undone }
  const won = (who, r) => { if (r.status === 'won') wins.push({ who, seconds: r.seconds, undone: r.winUndone }); };
  try {
    const idle = play(logic, job, 3, () => ({}), 1800);
    add('idle does not win', idle.status !== 'won', idle.status === 'won' ? 'a player who presses nothing wins within a minute' : '');
    metrics.idle = { status: idle.status };
    const runs = [];
    for (const seed of [1, 2, 3]) {
      const r = play(logic, job, seed, randomAgent(seed * 7919), 1800);
      won('a random player', r);
      r.verbs.forEach((v) => verbsSeen.add(v));
      times = times.concat(r.times);
      runs.push({ status: r.status, done: r.maxDone });
      const shapeEnd = observeProblems(r.obs);
      if (shapeEnd.length) { add('contract: observe during play', false, shapeEnd.slice(0, 4).join('; ')); break; }
    }
    metrics.random = runs;
    const randomWin = wins.find((w) => w.who === 'a random player');
    add('random play does not win', !randomWin, randomWin ? `a player pressing random buttons won after ${randomWin.seconds} s: the goal must need the player's decisions, not happen by itself` : '');
    const u = play(logic, job, 4, randomAgent(4242), 1800, { unlock: true });
    won('a random player with every ability', u);
    u.verbs.forEach((v) => verbsSeenUnlocked.add(v));
    add('random players: no crash', true);
  } catch (e) {
    add('random players: no crash', false, crashText(e));
  }

  // movement probe and reachability
  let envStart = null; let envAll = null;
  try {
    envStart = probeMovement(logic, job.params, { gravity: world.gravity, budgetMs: 10000 });
    envAll = logic.unlockAll ? probeMovementUnlocked(logic, job.params, world.gravity) : envStart;
    metrics.movement = { start: strip(envStart), unlocked: strip(envAll) };
    for (const p of [...envStart.problems, ...envAll.problems]) add('movement probe', false, p);
    // states of the world that change how the player moves (a tide, a storm, a growing pull):
    // a phase that comes back on its own opens what it reaches; one the game drifts into for
    // good is measured and reported only
    const phases = probePhases(logic, job.params, world.gravity);
    if (phases.list.length) metrics.movement.phases = Object.fromEntries(phases.list.map((p) => [p.id, { name: p.name, recurs: p.recurs, start: strip(p.start), unlocked: strip(p.unlocked) }]));
    for (const p of phases.problems) add('movement probe', false, p);
    const recurring = phases.list.filter((p) => p.recurs);
    envStart = union(envStart, recurring.map((p) => p.start));
    envAll = union(envAll, recurring.map((p) => p.unlocked));
    // routes the rules make (world links): count only the ones that carry the player
    const links = Array.isArray(job.world.links) ? job.world.links : [];
    const verbs = Array.isArray(job.design?.verbs) ? job.design.verbs : [];
    const buttonOf = (id) => { const m = /^\s*([abxy])\b/.exec(verbs.find((v) => v.id === id)?.input || ''); return m ? m[1] : null; };
    const unlock = (s) => { if (!logic.unlockAll) return s; const r = logic.unlockAll(s); return r && typeof r === 'object' ? r : s; };
    const linkRes = links.length ? probeLinks(logic, job.params, job.world, world, links, { buttonOf, unlock, speed: envAll.speed || 4 }) : [];
    metrics.links = linkRes;
    const broken = linkRes.filter((r) => !r.ok);
    if (links.length) add('links carry the player', !broken.length, broken.map((r) => `link ${r.id} (${r.verb}): ${r.why}`).join('; '));
    const working = links.filter((l) => linkRes.some((r) => r.id === l.id && r.ok));
    const atStart = new Set(verbs.filter((v) => !v.unlockedBy).map((v) => v.id));
    const objectives = metrics.objectives.filter((o) => o.pos);
    const required = objectives.filter((o) => !o.optional);
    const rAll = reachability(world, { ...envAll, links: working }, objectives);
    const rStart = reachability(world, { ...envStart, links: working.filter((l) => atStart.has(l.verb)) }, objectives);
    metrics.reach = { start: rStart.reachable, unlocked: rAll.reachable, unreachable: rAll.unreachable, landShare: rAll.landShare };
    const blocked = rAll.unreachable.filter((u) => required.some((o) => o.id === u.id));
    const mvText = (e) => `climb ${e.climb} m, gap ${e.gap?.[0] ?? 0} m on level ground${e.swim ? ', swims' : ''}`;
    const promised = job.design?.movement ? { ...job.design.movement, ...(job.design.movement.unlocked || {}) } : null;
    const promisedPhases = Object.entries(job.design?.movement?.phases && typeof job.design.movement.phases === 'object' ? job.design.movement.phases : {});
    const phaseText = [
      ...recurring.map((p) => `in phase "${p.id}" ${mvText(p.unlocked)}`),
      ...promisedPhases.filter(([id]) => !phases.list.some((p) => p.id === id)).map(([id]) => `the design names phase "${id}" but the rules do not export it (export phases and setPhase so the probe can measure it)`),
    ].join('; ');
    add('objectives reachable', !blocked.length,
      blocked.map((u) => `"${u.label}" at [${u.pos.map((v) => Math.round(v)).join(', ')}] (nearest reachable ground ${u.nearestReachableM} m away)`).join('; ')
      + (blocked.length ? `. The probe measured the rules with every ability at ${mvText(envAll)}${phaseText ? ` (best of: ${phaseText})` : ''}${promised ? `; the design promises climb ${promised.climb} m, gap ${promised.gap} m${promised.swim ? ', swims' : ''}` : ''}` : ''));
    const firstOk = required.length === 0 || required.some((o) => rStart.reachable.includes(o.id));
    add('a first objective is reachable at the start', firstOk, firstOk ? '' : 'no required objective can be reached with the moves the player has at the start');
  } catch (e) {
    add('movement probe', false, `crashed: ${crashText(e)}`);
  }

  // the seeker: completes objectives on its own? (reported, not gated)
  try {
    const climb = envStart?.climbBy || 'tap a';
    const sk = play(logic, job, 5, seekerAgent(5, climb), 30 * 180);
    won('a bot walking to the nearest objective', sk);
    sk.verbs.forEach((v) => verbsSeen.add(v));
    const sk2 = play(logic, job, 6, seekerAgent(6, climb, 'listed'), 30 * 120);
    won('a bot walking to the objectives in their listed order', sk2);
    sk2.verbs.forEach((v) => verbsSeen.add(v));
    // a plain player: taps a when stuck instead of the probe's best climbing pattern
    const sk3 = play(logic, job, 1, seekerAgent(7, 'tap a', 'eager'), 30 * 120);
    won('a bot that works each button at the nearest objective', sk3);
    sk3.verbs.forEach((v) => verbsSeen.add(v));
    metrics.seeker = {
      status: sk.status, objectivesDone: sk.maxDone, seconds: sk.seconds,
      listed: { status: sk2.status, objectivesDone: sk2.maxDone }, eager: { status: sk3.status, objectivesDone: sk3.maxDone },
    };
  } catch (e) {
    add('seeker: no crash', false, crashText(e));
  }

  // skill moments: the rules show scenes where the timing of the player's acts decides
  // the outcome; each is played with its timing shifted (required when a core system of
  // the design asks for a skill)
  try {
    const moments = Array.isArray(logic.moments) ? logic.moments.slice(0, 4) : [];
    const asks = (job.design?.core || []).filter((c) => c && typeof c.skill === 'string' && c.skill.trim() && !/^none\b/i.test(c.skill.trim()));
    if (moments.length || asks.length) {
      const res = moments.map((m) => probeMoment(logic, job.params, m));
      metrics.moments = res.map((r) => ({ id: r.id, name: r.name, core: r.core, ok: r.ok, window: r.window, idle: r.idle, why: r.why }));
      const good = res.filter((r) => r.ok);
      add('skill moments', good.length > 0,
        !moments.length ? `the design's core asks for skill (${asks.map((c) => `${c.id}: ${c.skill}`).join('; ')}) but the rules export no moments. Export moments: small scenes where the timing of the player's acts decides the outcome`
          : good.length ? '' : res.map((r) => `moment ${r.id}: ${r.why}`).join('; '));
    }
  } catch (e) {
    add('skill moments', false, `crashed: ${crashText(e)}`);
  }

  // a win means the required objectives are done
  const early = wins.find((w) => w.undone.length);
  add('a win needs the required objectives', !early, early ? `${early.who} won after ${early.seconds} s while these required objectives were not done: ${early.undone.join(', ')}. Make the win need them, or mark them optional` : '');
  metrics.wins = wins;

  // every design verb is used
  if (designVerbs.length) {
    const missingStart = designVerbs.filter((v) => !v.locked && !verbsSeen.has(v.id)).map((v) => v.id);
    const missingLocked = designVerbs.filter((v) => v.locked && !verbsSeen.has(v.id) && !verbsSeenUnlocked.has(v.id)).map((v) => v.id);
    metrics.verbs = { seen: [...verbsSeen], seenUnlocked: [...verbsSeenUnlocked] };
    add('verbs are used', !missingStart.length && !missingLocked.length,
      [...missingStart, ...missingLocked].length ? `no 'verb:<id>' event for ${[...missingStart, ...missingLocked].join(', ')} in 4 random minutes of play: emit 'verb:<id>' on every press of the verb's button (a hold: when it starts), also when nothing comes of it there (the message then says why), not only when it works` : '');
  }

  try { metrics.parityHash = parityHash(); } catch (e) { add('parity run', false, crashText(e)); }

  // perf
  if (times.length) {
    times.sort((x, y) => x - y);
    const p95 = times[Math.floor(times.length * 0.95)];
    metrics.perf = { msPerTickP95: Math.round(p95 * 1000) / 1000, msPerTickMax: Math.round(times[times.length - 1] * 1000) / 1000 };
    add('perf', p95 <= 3, p95 > 3 ? `step + observe takes ${p95.toFixed(2)} ms per tick (p95; limit 3)` : '');
  }
  return { checks, metrics };
}

function probeMovementUnlocked(logic, params, gravity) {
  const wrapped = { ...logic, init: (p, spec, seed) => { const s = logic.init(p, spec, seed); logic.unlockAll(s); return s; } };
  return probeMovement(wrapped, params, { gravity, budgetMs: 10000 });
}

/** Movement in each phase the rules export (logic.phases + logic.setPhase), at the start and with every ability. */
function probePhases(logic, params, gravity) {
  const out = { list: [], problems: [] };
  if (!Array.isArray(logic.phases) || typeof logic.setPhase !== 'function') return out;
  const ret = (s, r) => (r && typeof r === 'object' ? r : s);
  for (const ph of logic.phases.filter((p) => p && typeof p.id === 'string').slice(0, 3)) {
    const at = (unlock) => ({ ...logic, init: (p, spec, seed) => {
      let s = logic.init(p, spec, seed);
      if (unlock && logic.unlockAll) s = ret(s, logic.unlockAll(s));
      return ret(s, logic.setPhase(s, ph.id));
    } });
    try {
      const start = probeMovement(at(false), params, { gravity, budgetMs: 5000 });
      const unlocked = logic.unlockAll ? probeMovement(at(true), params, { gravity, budgetMs: 5000 }) : start;
      for (const p of [...start.problems, ...unlocked.problems]) out.problems.push(`phase ${ph.id}: ${p}`);
      out.list.push({ id: ph.id, name: ph.name, recurs: ph.recurs !== false, start, unlocked });
    } catch (e) {
      out.problems.push(`phase ${ph.id}: setPhase or the rules crash in it: ${crashText(e)}`);
    }
  }
  return out;
}

/** The best of several measured movements: what the player can do in at least one of them. */
function union(env, more) {
  let u = env;
  for (const m of more) {
    if (!m) continue;
    const gap = {};
    for (const k of new Set([...Object.keys(u.gap || {}), ...Object.keys(m.gap || {})])) gap[k] = Math.max(u.gap?.[k] ?? 0, m.gap?.[k] ?? 0);
    u = { ...u, climb: Math.max(u.climb || 0, m.climb || 0), gap, swim: !!(u.swim || m.swim), speed: Math.max(u.speed || 0, m.speed || 0) };
  }
  return u;
}

function strip(env) {
  return { speed: env.speed, climb: env.climb, gap: env.gap, swim: env.swim, climbBy: env.climbBy, gapBy: env.gapBy, ms: env.ms };
}

main().then(
  (r) => process.stdout.write(JSON.stringify({ ok: r.checks.every((c) => c.pass), ...r })),
  (e) => process.stdout.write(JSON.stringify({ ok: false, checks: [{ name: 'worker', pass: false, detail: e.stack || e.message }], metrics: {} })),
);
