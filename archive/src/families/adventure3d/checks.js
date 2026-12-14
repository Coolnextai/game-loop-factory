// Static checks of the three generated parts, before anything runs:
//   checkDesign   the design follows the principle library (the mechanical part of it)
//   checkWorld    the world spec builds, fits the design, and its objectives can be
//                 reached with the movement the design promises
//   checkLogic    the rules use only the engine: no other imports, no clock,
//                 no Math.random, no host globals
// Each returns a list of problems written for the model to fix; [] is a pass.
import vm from 'node:vm';
import { PRINCIPLE_IDS } from './principles.js';
import { DIRECTION_IDS } from './directions.js';
import { specProblems, loadWorld, columnHeight, topAt } from './engine/world.js';
import { reachability, linkEnds } from './reach.js';

const ID = /^[a-z][a-z0-9-]{0,31}$/;
const str = (v, min = 1) => typeof v === 'string' && v.trim().length >= min;
const BUTTON = /^\s*(a|b|x|y|move)\b/i;

/**
 * @param {object} d        design
 * @param {object} [o]
 * @param {object[]} [o.others]  designs to be different from ({ title, verbs })
 */
export function checkDesign(d, { others = [] } = {}) {
  const p = [];
  if (!d || typeof d !== 'object') return ['design is not an object'];
  for (const k of ['title', 'pitch', 'fantasy', 'goal', 'failure', 'distinct']) if (!str(d[k], 2)) p.push(`${k} is missing or empty`);
  if (!DIRECTION_IDS.has(d.direction) && d.direction !== 'own') p.push(`direction must be one of ${[...DIRECTION_IDS].join(', ')} or "own"`);

  const verbs = Array.isArray(d.verbs) ? d.verbs : [];
  const verbIds = new Set(verbs.map((v) => v?.id));
  if (verbs.length < 3 || verbs.length > 6) p.push(`have 3 to 6 verbs (now ${verbs.length})`);
  const inputs = new Map();
  for (const v of verbs) {
    if (!v || !ID.test(v.id || '')) { p.push(`verb id ${JSON.stringify(v?.id)} must be lowercase letters, digits, dashes`); continue; }
    if (!str(v.name) || !str(v.does, 8)) p.push(`verb ${v.id}: name and does are required`);
    if (!str(v.input) || !BUTTON.test(v.input)) p.push(`verb ${v.id}: input must start with the button it uses (a, b, x, y or move), e.g. "b: press" or "a: hold while falling"`);
    else {
      const key = v.input.trim().toLowerCase();
      if (inputs.has(key)) p.push(`verbs ${inputs.get(key)} and ${v.id} have the same input "${v.input}"`);
      inputs.set(key, v.id);
    }
    const uses = Array.isArray(v.uses) ? v.uses : [];
    const contexts = new Set(uses.map((u) => String(u?.context || '').toLowerCase()).filter(Boolean));
    if (uses.length < 2 || contexts.size < 2) p.push(`verb ${v.id}: give at least 2 uses in 2 different contexts (traversal, combat, interaction, world); a verb with one use is decoration`);
  }
  if (verbIds.size !== verbs.length) p.push('verb ids must be unique');

  // the world's own rule: a premise and the systems that carry it
  if (!str(d.premise, 10)) p.push('premise: say in one or two sentences what in this world works differently from ours (a rule, not a setting)');
  const core = Array.isArray(d.core) ? d.core : [];
  if (core.length < 1 || core.length > 3) p.push(`core: 1 to 3 systems that carry the premise (now ${core.length})`);
  const AREAS = ['movement', 'space', 'rules', 'actors', 'sky'];
  for (const c of core) {
    if (!c || !ID.test(c.id || '') || !str(c.name)) { p.push(`core system ${JSON.stringify(c?.id)}: id (lowercase) and name are required`); continue; }
    if (!str(c.rule, 20)) p.push(`core ${c.id}: give its rule with numbers`);
    if (!str(c.changes, 3) || /^(none|nothing|never|static|无)$/i.test(String(c.changes).trim())) p.push(`core ${c.id}: say what changes it (time, the player's acts); a core system is never static`);
    const what = (Array.isArray(c.changesWhat) ? c.changesWhat : []).map((x) => String(x).toLowerCase());
    if (!what.some((x) => AREAS.includes(x))) p.push(`core ${c.id}: changesWhat must name what it changes (${AREAS.join(', ')})`);
    if (!str(c.decision, 10)) p.push(`core ${c.id}: say what decision it forces (route, order, risk)`);
  }
  if (core.length && !core.some((c) => (c?.changesWhat || []).some((x) => ['movement', 'space'].includes(String(x).toLowerCase())))) p.push('at least one core system must change what the player can physically do or where they can go (changesWhat: movement or space)');
  if (core.length && !core.some((c) => str(c?.skill, 10) && !/^none\b/i.test(String(c.skill).trim()))) p.push('at least one core system must ask for a skill moment (a window to act in, a gap to time, a position to hold)');
  if (!str(d.reskin, 20)) p.push('reskin: say which of your rules would stop making sense if the theme were swapped for a distant one');

  const combos = Array.isArray(d.combos) ? d.combos : [];
  if (!combos.length) p.push('name at least one combo built from the existing verbs and the world (combos-not-buttons)');
  for (const c of combos) {
    const bad = (c?.verbs || []).filter((v) => !verbIds.has(v));
    if (bad.length || !(c?.verbs || []).length) p.push(`combo ${JSON.stringify(c?.name)} must list existing verb ids (unknown: ${bad.join(', ') || 'none listed'})`);
  }

  const resources = Array.isArray(d.resources) ? d.resources : [];
  for (const r of resources) {
    const bad = (r?.spentBy || []).filter((v) => !verbIds.has(v));
    if (bad.length) p.push(`resource ${r?.id}: spentBy names unknown verbs ${bad.join(', ')}`);
  }

  const actors = Array.isArray(d.actors) ? d.actors : [];
  if (!actors.length) p.push('add at least one actor (a creature, person or machine with its own behaviour)');
  for (const a of actors) {
    if (!a || !ID.test(a.id || '')) { p.push(`actor id ${JSON.stringify(a?.id)} must be lowercase letters, digits, dashes`); continue; }
    if (!str(a.routine, 6)) p.push(`actor ${a.id}: describe its routine (what it does when the player is not involved)`);
    if (a.hostile && !str(a.telegraph, 6)) p.push(`actor ${a.id} is hostile: describe the telegraph it shows before it attacks (commit-and-telegraph)`);
  }

  const inter = Array.isArray(d.interactions) ? d.interactions : [];
  const interVerbs = new Set(inter.map((i) => i?.verb).filter((v) => verbIds.has(v)));
  for (const i of inter) if (i && i.verb !== 'any' && !verbIds.has(i.verb)) p.push(`interaction with ${JSON.stringify(i.with)} names unknown verb ${JSON.stringify(i.verb)}`);
  if (inter.length < 3 || interVerbs.size < 2) p.push('list at least 3 interactions (verb x material, object or actor) involving at least 2 different verbs');

  const objectives = Array.isArray(d.objectives) ? d.objectives : [];
  if (objectives.length < 2) p.push('have at least 2 objectives');
  for (const o of objectives) {
    if (!o || !ID.test(o.id || '') || !str(o.label)) p.push(`objective ${JSON.stringify(o?.id)}: id (lowercase) and label are required`);
    else if (!Array.isArray(o.approaches) || !o.approaches.length) p.push(`objective ${o.id}: list how it can be reached (approaches)`);
    if (o?.range !== undefined && !(o.range >= 0 && o.range <= 30)) p.push(`objective ${o.id}: range (m) must be 0..30`);
  }

  const regions = Array.isArray(d.regions) ? d.regions : [];
  if (regions.length < 2) p.push('have at least 2 regions');

  const mv = d.movement || {};
  if (!(mv.climb >= 0.5 && mv.climb <= 8)) p.push('movement.climb (highest ledge the player gets onto at the start, m) must be 0.5..8');
  if (!(mv.gap >= 0 && mv.gap <= 30)) p.push('movement.gap (widest gap crossed on level ground at the start, m; 0 if the player cannot jump) must be 0..30');
  if (!(mv.glide >= 0 && mv.glide <= 10)) p.push('movement.glide (extra meters across per meter of drop; 0 if no glide) must be 0..10');
  if (typeof mv.swim !== 'boolean') p.push('movement.swim must be true or false');
  const un = { ...mv, ...(mv.unlocked || {}) };
  if (!(un.climb <= 12 && un.gap <= 40 && un.glide <= 12)) p.push('movement.unlocked (with every ability) must stay within climb 12, gap 40, glide 12');
  for (const [k, ph] of Object.entries(mv.phases && typeof mv.phases === 'object' ? mv.phases : {})) {
    if (!ID.test(k)) p.push(`movement.phases: phase id ${JSON.stringify(k)} must be lowercase letters, digits, dashes`);
    const q = { ...mv, ...(ph || {}) };
    if (!(q.climb >= 0 && q.climb <= 12 && q.gap >= 0 && q.gap <= 40 && q.glide >= 0 && q.glide <= 12)) p.push(`movement.phases.${k} must stay within climb 12, gap 40, glide 12`);
  }

  // the principles the design claims, and the mechanical part of each
  const claimed = new Map((Array.isArray(d.principles) ? d.principles : []).map((x) => [x?.id, x]));
  const unknown = [...claimed.keys()].filter((k) => !PRINCIPLE_IDS.has(k));
  if (unknown.length) p.push(`unknown principle ids: ${unknown.join(', ')}`);
  if (claimed.size < 5) p.push(`follow at least 5 principles and say how (now ${claimed.size})`);
  for (const [k, x] of claimed) if (PRINCIPLE_IDS.has(k) && !str(x?.how, 8)) p.push(`principle ${k}: say how this game follows it`);
  const has = (k) => claimed.has(k);
  if (has('shared-budget') && !resources.some((r) => (r?.spentBy || []).filter((v) => verbIds.has(v)).length >= 2)) p.push('shared-budget is claimed but no resource is spent by 2 or more verbs');
  if (has('living-world') && !actors.some((a) => str(a?.routine, 6))) p.push('living-world is claimed but no actor has a routine');
  if (has('player-sets-the-heat') && !(str(d.worldResponse?.raises) && str(d.worldResponse?.lowers))) p.push('player-sets-the-heat is claimed: worldResponse needs raises and lowers');
  if (has('landmarks-pull') && regions.some((r) => !str(r?.landmark))) p.push('landmarks-pull is claimed: every region needs a landmark');
  if (has('abilities-open-the-map') && !(Array.isArray(d.progression) && d.progression.some((x) => str(x?.opens)))) p.push('abilities-open-the-map is claimed: a progression step must say what it opens');
  if (has('more-than-one-way') && !objectives.some((o) => (o?.approaches || []).length >= 2)) p.push('more-than-one-way is claimed: an objective needs at least 2 approaches');
  for (const v of verbs) if (v?.unlockedBy && !(d.progression || []).some((x) => x?.id === v.unlockedBy)) p.push(`verb ${v.id} is unlocked by "${v.unlockedBy}", which is not a progression id`);
  if (verbs.every((v) => v?.unlockedBy)) p.push('at least the first verbs must be available from the start');

  // different from the games it must not repeat
  const mine = new Set(verbs.map((v) => String(v?.id)));
  for (const o of others) {
    const theirs = new Set((o.verbs || []).map((v) => (typeof v === 'string' ? v : v.id)));
    const same = [...mine].filter((v) => theirs.has(v));
    if (mine.size && same.length / mine.size > 0.5) p.push(`too close to "${o.title}": it shares the verbs ${same.join(', ')}; invent a different system`);
    if (o.title && o.title === d.title) p.push(`the title "${d.title}" is taken`);
  }
  return p;
}

/** Reachability "envelope" from the design's promised movement. */
export function envelopeFromDesign(mv = {}) {
  const gap0 = Number(mv.gap) || 0; const glide = Number(mv.glide) || 0;
  return { climb: Number(mv.climb) || 0, gap: { 0: gap0, 4: gap0 + glide * 4 * 0.7, 10: gap0 + glide * 10 * 0.7 }, swim: !!mv.swim };
}

/**
 * @param {object} spec    world spec
 * @param {object} design
 * @returns {{ problems: string[], reach?: object }}
 */
export function checkWorld(spec, design) {
  const p = specProblems(spec);
  if (p.length) return { problems: p };
  const [W, D] = spec.size;
  if (W * D > 120 * 120) p.push(`the world is ${W}x${D} columns; keep it at most 120x120 (small and dense beats big and empty)`);
  let world;
  try { world = loadWorld(spec); } catch (e) { return { problems: [`the world does not build: ${e.message}`] }; }
  const [sx, , sz] = world.spawn;
  if (columnHeight(world, sx, sz) < world.waterLevel && topAt(world, sx, sz) < world.waterLevel) p.push('the spawn is under water');
  if (sx < 0 || sz < 0 || sx > world.sizeM[0] || sz > world.sizeM[1]) p.push('the spawn is outside the world');
  for (const b of world.boxes) {
    if (sx >= b.min[0] - 0.4 && sx <= b.max[0] + 0.4 && sz >= b.min[2] - 0.4 && sz <= b.max[2] + 0.4 && b.min[1] < world.spawn[1] + 1.7 && b.max[1] > world.spawn[1] + 0.6) {
      p.push(`the spawn is inside the solid object ${b.id}`);
    }
  }
  for (const o of world.objects) {
    if (o.pos[0] < 0 || o.pos[2] < 0 || o.pos[0] > world.sizeM[0] || o.pos[2] > world.sizeM[1]) p.push(`object ${o.id} is outside the world (${world.sizeM.join(' x ')} m)`);
  }
  const ids = new Set(world.objects.map((o) => o.id));
  const kinds = new Set(world.objects.map((o) => o.kind));
  for (const a of design.actors || []) if (!kinds.has(a.id)) p.push(`place at least one object of kind "${a.id}" (where the ${a.name || a.id} lives or starts)`);
  const objectives = [];
  for (const o of design.objectives || []) {
    if (o.where === 'none') continue;
    const obj = world.objects.find((x) => x.id === o.id);
    if (!obj) p.push(`objective "${o.id}" needs a world object with the same id that marks where it is (or "where": "none" in the design)`);
    else objectives.push({ id: o.id, label: o.label, pos: obj.pos, size: obj.size, range: o.range, optional: !!o.optional });
  }
  const regionIds = new Set((spec.regions || []).map((r) => r.id));
  for (const r of design.regions || []) if (!regionIds.has(r.id)) p.push(`design region "${r.id}" is missing from world.regions`);
  const matIds = new Set(Object.keys(spec.materials || {}));
  for (const m of design.materials || []) if (m?.id && !matIds.has(m.id)) p.push(`design material "${m.id}" is missing from world.materials`);
  if (p.length) return { problems: p };

  // can the promised movement reach every required objective (with every ability),
  // and a first one with the movement at the start?
  // routes the rules make: a known verb, ends that exist
  if (spec.links !== undefined && !Array.isArray(spec.links)) return { problems: ['links must be a list'] };
  const links = spec.links || [];
  if (links.length > 12) p.push(`${links.length} links; keep at most 12 (most routes should be terrain)`);
  const verbs = design.verbs || [];
  const linkIds = new Set();
  for (const l of links) {
    if (!l || typeof l.id !== 'string') { p.push('every link needs a string id'); continue; }
    if (linkIds.has(l.id)) p.push(`link id "${l.id}" is used twice`);
    linkIds.add(l.id);
    if (!verbs.some((v) => v.id === l.verb)) p.push(`link ${l.id}: verb "${l.verb}" is not one of the design's verbs (${verbs.map((v) => v.id).join(', ')})`);
    const e = linkEnds(world, l);
    if (e.problem) p.push(e.problem);
  }
  if (p.length) return { problems: p };
  const startVerbs = new Set(verbs.filter((v) => !v.unlockedBy).map((v) => v.id));
  const mv = design.movement || {};
  const env = { ...envelopeFromDesign({ ...mv, ...(mv.unlocked || {}) }), links };
  const envStart = { ...envelopeFromDesign(mv), links: links.filter((l) => startVerbs.has(l.verb)) };
  const how = (e) => `climb ${e.climb} m, gap ${e.gap[0]} m on level ground${e.swim ? ', swimming' : ', no swimming'}`;
  const reach = reachability(world, env, objectives);
  const required = objectives.filter((o) => !o.optional);
  for (const u of reach.unreachable) {
    if (required.some((o) => o.id === u.id)) {
      p.push(`objective "${u.label}" at [${u.pos.map((v) => Math.round(v)).join(', ')}] cannot be reached from the spawn even with every ability (${how(env)}${links.length ? ` and the ${links.length} links` : ''}); nearest reachable ground is ${u.nearestReachableM} m away${whereStuck(u, env)}. Lower the ledges, close the gaps, add a path, bridge or stepping stones, or a link where a verb makes a route.`);
    }
  }
  const atStart = reachability(world, envStart, objectives);
  if (required.length && !required.some((o) => atStart.reachable.includes(o.id))) {
    p.push(`no required objective can be reached with the movement at the start (${how(envStart)}); nearest: ${atStart.unreachable.map((u) => `"${u.label}" ${u.nearestReachableM} m from reachable ground`).slice(0, 3).join(', ')}. Put a first objective on ground the player reaches without abilities.`);
  }
  return { problems: p, reach: { reachable: reach.reachable, atStart: atStart.reachable, landShare: reach.landShare } };
}

const FORBIDDEN = [
  [/\bMath\.random\b/, 'Math.random (use E.rand(state))'],
  [/\bDate\.now\b|\bnew Date\b/, 'wall-clock time'],
  [/\bperformance\.now\b/, 'performance.now'],
  [/\bimport\s*\(/, 'dynamic import'],
  [/\brequire\s*\(/, 'require'],
  [/\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b/, 'network access'],
  [/\beval\s*\(|\bnew\s+Function\b/, 'eval / Function'],
  [/\bprocess\.|\bglobalThis\b|\bwindow\.|\bdocument\./, 'host globals'],
  [/\bsetTimeout\b|\bsetInterval\b|\brequestAnimationFrame\b/, 'timers'],
  [/\bnew\s+(Map|Set|WeakMap|WeakSet)\b/, 'Map/Set in a place that may end up in the state (state must be plain JSON; use objects and arrays)'],
];

function stripComments(code) {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/** Problems with the rules' source text. */
export function checkLogic(src) {
  if (typeof src !== 'string' || src.trim().length < 200) return ['logic.js is empty or too short'];
  const p = [];
  const lines = src.split('\n').length;
  // the repairs (normalize.js MAX_LINES) first drop blank and comment lines of a module just over this
  if (lines > 2500) p.push(`logic.js has ${lines} lines; keep it under 2500`);
  const code = stripComments(src);
  for (const m of code.matchAll(/^\s*import\s[^;]*?from\s*['"]([^'"]+)['"]/gm)) {
    if (!/^\.\/engine\/[a-z]+\.js$/.test(m[1])) p.push(`logic.js may import only from ./engine/index.js (imports ${m[1]})`);
  }
  if (/^\s*import\s+['"]/m.test(code)) p.push('logic.js may not import modules for their side effects');
  for (const [re, what] of FORBIDDEN) if (re.test(code)) p.push(`logic.js uses ${what}`);
  for (const name of ['meta', 'init', 'step', 'observe', 'status', 'hashState', 'selfTests']) {
    if (!new RegExp(`export\\s+(const|function|let)\\s+${name}\\b`).test(code)) p.push(`logic.js must export ${name}`);
  }
  const syntax = syntaxProblem(src);
  if (syntax) p.push(syntax);
  return p;
}

// Where the nearest reachable ground is and what separates it from the objective.
function whereStuck(u, env) {
  if (!u.nearest) return '';
  const r1 = (v) => Math.round(v * 10) / 10;
  const rise = r1(u.pos[1] - u.nearest[1]);
  const at = ` at [${u.nearest.join(', ')}], ground height ${u.nearest[1]} m`;
  if (rise > env.climb) return `${at}; the objective stands at ${r1(u.pos[1])} m, so the way up must rise ${rise} m in steps of at most ${Math.round(env.climb * 100) / 100} m (an object's pos y is its bottom: a stair block must start at the ground it stands on)`;
  if (rise < -3) return `${at}; the objective stands ${-rise} m BELOW that ground: it is buried in the terrain or under a floor. Give its pos as [x, z] to put it on the ground, or lower the terrain there`;
  return `${at}; the objective is at about the same height, so a gap wider than the movement crosses, water or a wall is in the way`;
}

// A syntax error with its line, found without loading the module: imports
// blanked (line count kept), `export` dropped, compiled as a strict script.
export function syntaxProblem(src) {
  const blank = (m) => m.replace(/[^\n]/g, ' ');
  const body = src
    .replace(/(^|[;}\s])import\s[^;'"]*?from\s*['"][^'"]+['"]\s*;?/g, (m, pre) => pre + blank(m.slice(pre.length)))
    .replace(/(^|[;}\s])export\s*\{[^}]*\}\s*;?/g, (m, pre) => pre + blank(m.slice(pre.length)))
    .replace(/(^|[;}\s])export\s+(default\s+)?(?=(const|let|var|function|class|async)\b)/g, '$1');
  try {
    new vm.Script(`'use strict';${body}`, { filename: 'logic.js' });
    return null;
  } catch (e) {
    if (!(e instanceof SyntaxError)) return null;
    const head = String(e.stack).split('\n');
    const line = Number((head[0].match(/^logic\.js:(\d+)/) || [])[1]);
    const text = line ? src.split('\n')[line - 1] : '';
    return `logic.js does not parse: ${e.message}${line ? ` at line ${line}: ${JSON.stringify(text.trim().slice(0, 160))}` : ''}`;
  }
}
