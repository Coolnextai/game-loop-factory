// Static checks of the three generated parts of an open-world game:
//   checkDesign   a living world, not an errand list: core systems, biomes, inhabitants
//                 and how they affect each other, sites, finds, events, an optional far goal
//   checkWorld    the blueprint builds fast into a big, full world that fits the design,
//                 with the movement the design promises: reach, density, horizon
//   checkLogic    the rules use only the engine (as adventure3d), with caches allowed
// Each returns problems written for the model to fix; [] is a pass.
import { PRINCIPLE_IDS } from '../adventure3d/principles.js';
import { specProblems, loadWorld, columnHeight } from '../adventure3d/engine/world.js';
import { SHAPES } from '../adventure3d/engine/gen.js';
import { checkLogic as checkAdventureLogic, envelopeFromDesign } from '../adventure3d/checks.js';
import { LIMITS, sizeOf, measureWorld } from './measure.js';

const ID = /^[a-z][a-z0-9-]{0,31}$/;
const str = (v, min = 1) => typeof v === 'string' && v.trim().length >= min;
// the game's buttons (a jump, b x y its own) and the hero kit's (atk, guard, dodge, use)
const BUTTON = /^\s*(a|b|x|y|move|atk|guard|dodge|use)\b/i;
const list = (v) => (Array.isArray(v) ? v : []);
const KIT_MOVES = new Set(['atk', 'attack', 'heavy', 'guard', 'parry', 'dodge', 'roll', 'sprint', 'jump', 'climb', 'swim', 'use']);

/**
 * @param {object} d        design
 * @param {object} [o]
 * @param {object[]} [o.others]  designs to be different from
 */
export function checkDesign(d, { others = [] } = {}) {
  const p = [];
  if (!d || typeof d !== 'object') return ['design is not an object'];
  for (const k of ['title', 'pitch', 'fantasy', 'failure', 'distinct']) if (!str(d[k], 2)) p.push(`${k} is missing or empty`);

  const verbs = list(d.verbs);
  const verbIds = new Set(verbs.map((v) => v?.id));
  if (verbs.length < 3 || verbs.length > 6) p.push(`have 3 to 6 verbs (now ${verbs.length})`);
  const inputs = new Map();
  for (const v of verbs) {
    if (!v || !ID.test(v.id || '')) { p.push(`verb id ${JSON.stringify(v?.id)} must be lowercase letters, digits, dashes`); continue; }
    if (!str(v.name) || !str(v.does, 8)) p.push(`verb ${v.id}: name and does are required`);
    if (!str(v.input) || !BUTTON.test(v.input)) p.push(`verb ${v.id}: input must start with the button it uses (a, b, x, y, move, or the hero kit's atk, guard, dodge, use), e.g. "b: press"`);
    else {
      const key = v.input.trim().toLowerCase();
      if (inputs.has(key)) p.push(`verbs ${inputs.get(key)} and ${v.id} have the same input "${v.input}"`);
      inputs.set(key, v.id);
    }
  }
  if (verbIds.size !== verbs.length) p.push('verb ids must be unique');
  if (verbs.length && verbs.every((v) => v?.unlockedBy)) p.push('at least the first verbs must be available from the start');

  if (!str(d.premise, 10)) p.push('premise: what in this world works differently from ours (a rule, not a setting)');
  const core = list(d.core);
  if (core.length < 1 || core.length > 3) p.push(`core: 1 to 3 systems that carry the premise (now ${core.length})`);
  for (const c of core) {
    if (!c || !ID.test(c.id || '') || !str(c.name)) { p.push(`core system ${JSON.stringify(c?.id)}: id (lowercase) and name are required`); continue; }
    if (!str(c.rule, 20)) p.push(`core ${c.id}: give its rule with numbers`);
  }
  if (core.length && !core.some((c) => str(c?.skill, 10) && !/^none\b/i.test(String(c.skill).trim()))) p.push('at least one core system must ask for a skill moment (a window to act in, a gap to time, a position to hold)');
  if (!str(d.reskin, 20)) p.push('reskin: which of your rules would stop making sense if the theme were swapped for a distant one');

  const combos = list(d.combos);
  if (!combos.length) p.push('name at least one combo built from the existing verbs and the world');
  for (const c of combos) {
    // a combo may use the hero kit's moves too
    const bad = list(c?.verbs).filter((v) => !verbIds.has(v) && !KIT_MOVES.has(v));
    if (bad.length || !list(c?.verbs).length) p.push(`combo ${JSON.stringify(c?.name)} must list existing verb ids or the kit's moves (${[...KIT_MOVES].join(', ')}) (unknown: ${bad.join(', ') || 'none listed'})`);
  }
  for (const r of list(d.resources)) {
    const bad = list(r?.spentBy).filter((v) => !verbIds.has(v) && !KIT_MOVES.has(v));
    if (bad.length) p.push(`resource ${r?.id}: spentBy names unknown verbs ${bad.join(', ')} (the world's verbs or the kit's moves: ${[...KIT_MOVES].join(', ')})`);
  }

  // the world: biomes, the life in them, how they affect each other
  const biomes = list(d.biomes);
  const biomeIds = new Set(biomes.map((b) => b?.id));
  if (biomes.length < 3 || biomes.length > 7) p.push(`have 3 to 7 biomes (now ${biomes.length}): regions that look, feel and play differently`);
  for (const b of biomes) {
    if (!b || !ID.test(b.id || '') || !str(b.name)) { p.push(`biome ${JSON.stringify(b?.id)}: id (lowercase) and name are required`); continue; }
    if (!str(b.feel, 4) || !str(b.offers, 4)) p.push(`biome ${b.id}: say how it feels and what it offers the player`);
  }
  const life = list(d.inhabitants);
  if (life.length < 3) p.push(`have at least 3 kinds of inhabitants (creatures, people or machines that live in the world; now ${life.length})`);
  for (const a of life) {
    if (!a || !ID.test(a.id || '')) { p.push(`inhabitant id ${JSON.stringify(a?.id)} must be lowercase letters, digits, dashes`); continue; }
    if (!str(a.routine, 6)) p.push(`inhabitant ${a.id}: describe its routine (what it does when the player is not involved)`);
    if (!str(a.reacts, 4) && !str(a.fears, 3)) p.push(`inhabitant ${a.id}: say what it reacts to or fears (fire, the player, night, another inhabitant)`);
    if (a.hostile && !str(a.telegraph, 6)) p.push(`inhabitant ${a.id} is hostile: describe the telegraph it shows before it attacks`);
    const bad = list(a.biomes).filter((b) => !biomeIds.has(b));
    if (bad.length) p.push(`inhabitant ${a.id}: unknown biomes ${bad.join(', ')}`);
  }
  if (life.length && !life.some((a) => a?.hostile)) p.push('at least one inhabitant is a danger (hostile, with a telegraph)');
  // the hero kit: foes to fight, gear to carry and find
  const FIGHT = new Set(['brute', 'skirmisher', 'archer', 'beast']);
  const gearList = list(d.gear);
  const gearIds = new Set(gearList.map((g) => g?.id));
  const fighters = life.filter((a) => a?.hostile);
  for (const a of fighters) {
    const f = a.fight;
    if (!f || typeof f !== 'object') { p.push(`inhabitant ${a.id} is hostile: give it a fight { type (brute|skirmisher|archer|beast), hp, dmg, drops: [gear ids] }`); continue; }
    if (!FIGHT.has(f.type)) p.push(`inhabitant ${a.id}: fight.type must be brute, skirmisher, archer or beast (got ${JSON.stringify(f.type)})`);
    if (!(f.hp >= 1 && f.hp <= 15) || !(f.dmg > 0 && f.dmg <= 4)) p.push(`inhabitant ${a.id}: fight.hp 1..15 and fight.dmg 0.5..4`);
    // a foe may drop gear, or one of the world's own things (a resource, a find): fuel, embers
    const things = new Set([...list(d.resources).map((r) => r?.id), ...list(d.finds).map((x) => x?.id)]);
    const bad = [...list(f.drops), ...list(f.also).flatMap((x) => list(x?.drops))].filter((g) => !gearIds.has(g) && !things.has(g));
    if (bad.length) p.push(`inhabitant ${a.id}: drops name unknown gear ${bad.join(', ')} (gear ids, or the ids of the world's resources and finds)`);
  }
  if (life.length && fighters.length < 2) p.push(`at least two kinds of inhabitants are dangerous and fight (now ${fighters.length}): a fight is part of the adventure`);
  const fightTypes = new Set(fighters.flatMap((a) => [a.fight?.type, ...list(a.fight?.also).map((x) => x?.type)]).filter((t) => FIGHT.has(t)));
  if (fighters.length && fightTypes.size < 2) p.push('the foes fight in at least 2 different ways (fight types brute, skirmisher, archer, beast; a band can mix them with fight.also)');
  if (fighters.length && !fighters.some((a) => a.fight && !a.fight.own && a.fight.type !== 'beast')) p.push('at least one fighting inhabitant is people or machines with weapons the kit runs (fight.type brute, skirmisher or archer, not own)');
  const weapons = gearList.filter((g) => g?.kind === 'weapon');
  const wTypes = new Set(weapons.map((g) => g.type));
  for (const g of gearList) {
    if (!g || !ID.test(g.id || '') || !str(g.name)) { p.push(`gear ${JSON.stringify(g?.id)}: id (lowercase) and name are required`); continue; }
    if (!['weapon', 'armor', 'charm', 'food'].includes(g.kind)) p.push(`gear ${g.id}: kind must be weapon, armor, charm or food`);
    if (g.kind === 'weapon' && !['fist', 'blade', 'spear', 'staff', 'heavy', 'bow'].includes(g.type)) p.push(`gear ${g.id}: a weapon's type is fist, blade, spear, staff, heavy or bow`);
    if (!str(g.where)) p.push(`gear ${g.id}: say where it is (start, a site id, or the inhabitant that drops it)`);
  }
  if (gearList.length < 5) p.push(`gear: 6 to 12 things to carry and find, made for this world (now ${gearList.length})`);
  if (weapons.length < 3 || wTypes.size < 2) p.push(`gear: at least 3 weapons of at least 2 types (now ${weapons.length} of ${wTypes.size})`);
  if (!gearList.some((g) => g?.kind === 'armor')) p.push('gear: at least one armor');
  if (!gearList.some((g) => g?.kind === 'food')) p.push('gear: at least one food');
  const start = list(d.start);
  const badStart = start.filter((g) => !gearIds.has(g));
  if (badStart.length) p.push(`start names unknown gear ${badStart.join(', ')}`);
  if (!start.some((g) => gearList.find((x) => x?.id === g)?.kind === 'weapon')) p.push('start: the player wakes with at least one weapon (a tool of this world is fine)');
  if (!str(d.climb, 3)) p.push('climb: say which walls cannot be climbed and why, or "all can be climbed"');

  const eco = list(d.ecology);
  if (eco.length < 3) p.push(`ecology: list at least 3 ways the world's parts affect each other without the player ({ a, b, how }: a herd flees fire, wolves follow the herd, rain fills the river...); now ${eco.length}`);

  const sites = list(d.sites);
  if (sites.length < 3) p.push(`have at least 3 kinds of sites (now ${sites.length}): camps, ruins, towers, wells...`);
  for (const s of sites) {
    if (!s || !ID.test(s.id || '') || !str(s.name)) { p.push(`site ${JSON.stringify(s?.id)}: id (lowercase) and name are required`); continue; }
    if (!str(s.holds, 4)) p.push(`site ${s.id}: say what the player finds or does there (holds)`);
    const bad = list(s.biomes).filter((b) => !biomeIds.has(b));
    if (bad.length) p.push(`site ${s.id}: unknown biomes ${bad.join(', ')}`);
  }
  if (sites.reduce((n, s) => n + (Number(s?.count) || 0), 0) < LIMITS.places) p.push(`the sites' counts add up to less than ${LIMITS.places} places; a big world needs a place every hundred meters or so`);
  if (list(d.finds).length < 2) p.push('finds: at least 2 things found in the world that change what the player can do or carry (in any order)');
  const events = list(d.events);
  if (events.length < 2) p.push('events: at least 2 things the world does on its own over time (weather, day and night, migrations, eruptions, tides)');
  for (const e of events) if (!str(e?.what, 8)) p.push(`event ${JSON.stringify(e?.id || e?.name)}: say what happens`);
  if (Array.isArray(d.objectives) && d.objectives.length) p.push('an open world has no objective list: remove objectives (motivation comes from landmarks, places, finds, the journal and the world\'s systems; one optional far goal at most)');
  if (d.goal !== undefined && d.goal !== null) {
    if (typeof d.goal !== 'object' || !str(d.goal.label) || !ID.test(d.goal.id || '')) p.push('goal: null, or { id (the world object it is at), label (Chinese), where, approaches }');
  }

  const inter = list(d.interactions);
  const interVerbs = new Set(inter.map((i) => i?.verb).filter((v) => verbIds.has(v)));
  if (inter.length < 5) p.push(`list at least 5 interactions (now ${inter.length}): verb x thing, and system x system`);
  if (interVerbs.size < 2) p.push('the interactions must involve at least 2 different verbs');
  if (!inter.some((i) => str(i?.system, 3))) p.push('at least one interaction between two systems of the world ({ system: "fire x herd", result })');

  const mv = d.movement || {};
  if (!(mv.climb >= 0.5 && mv.climb <= 8)) p.push('movement.climb (highest ledge the player gets onto at the start, m) must be 0.5..8');
  if (!(mv.gap >= 0 && mv.gap <= 30)) p.push('movement.gap (widest gap crossed on level ground, m) must be 0..30');
  if (!(mv.glide >= 0 && mv.glide <= 10)) p.push('movement.glide (extra meters across per meter of drop) must be 0..10');
  if (typeof mv.swim !== 'boolean') p.push('movement.swim must be true or false');

  const claimed = new Map(list(d.principles).map((x) => [x?.id, x]));
  const unknown = [...claimed.keys()].filter((k) => !PRINCIPLE_IDS.has(k));
  if (unknown.length) p.push(`unknown principle ids: ${unknown.join(', ')}`);
  if (claimed.size < 4) p.push(`follow at least 4 principles and say how (now ${claimed.size})`);

  const mine = new Set(verbs.map((v) => String(v?.id)));
  for (const o of others) {
    const theirs = new Set((o.verbs || []).map((v) => (typeof v === 'string' ? v : v.id)));
    const same = [...mine].filter((v) => theirs.has(v));
    if (mine.size && same.length / mine.size > 0.5) p.push(`too close to "${o.title}": it shares the verbs ${same.join(', ')}; invent a different system`);
    if (o.title && o.title === d.title) p.push(`the title "${d.title}" is taken`);
  }
  return p;
}

/**
 * The blueprint builds (fast) into a big, full world fitting the design, and the movement the
 * design promises reaches most of it, with places near and landmarks in sight.
 * @returns {{ problems: string[], measure?: object }}
 */
export function checkWorld(spec, design) {
  const p = specProblems(spec);
  if (p.length) return { problems: p };
  let world;
  const t0 = Date.now();
  try { world = loadWorld(spec); } catch (e) { return { problems: [`the world does not build: ${e.message}`] }; }
  const ms = Date.now() - t0;
  if (ms > LIMITS.buildMs) p.push(`the world takes ${ms} ms to build; keep it under ${LIMITS.buildMs} ms (fewer scattered things, fewer ops)`);
  p.push(...sizeOf(world).problems);

  const [sx, , sz] = world.spawn;
  if (columnHeight(world, sx, sz) < world.waterLevel) p.push('the spawn is under water');
  // the blueprint fits the design
  const bIds = new Set((spec.biomes || []).map((b) => b.id));
  for (const b of list(design.biomes)) if (b?.id && !bIds.has(b.id)) p.push(`design biome "${b.id}" is missing from the blueprint's biomes`);
  const siteIds = new Set((spec.sites || []).map((s) => s.id));
  for (const s of list(design.sites)) if (s?.id && !siteIds.has(s.id)) p.push(`design site "${s.id}" is missing from the blueprint's sites`);
  for (const s of spec.sites || []) {
    const placed = world.places.filter((x) => x.site === s.id).length;
    const want = s.at?.length || s.count || 1;
    // a site or two short is fine (the world still needs its total of places, checked by size); most short is not
    if (placed < Math.ceil(want * 0.75)) p.push(`site ${s.id}: ${placed} of ${want} placed (no room on flat, dry ground in its biomes: lower its spacing, raise maxRelief, or widen its biomes)`);
  }
  const matIds = new Set(Object.keys(spec.materials || {}));
  for (const m of list(design.materials)) if (m?.id && !matIds.has(m.id)) p.push(`design material "${m.id}" is missing from the blueprint's materials`);
  const kinds = spec.kinds || {};
  const used = new Set([...world.objects.map((o) => o.kind)]);
  const noLook = [...used].filter((k) => !kinds[k]?.shape && !kinds[k]?.color);
  if (noLook.length) p.push(`give these kinds a look in "kinds" ({ shape (${SHAPES.join(', ')}), color, name }): ${noLook.slice(0, 12).join(', ')}`);
  const objIds = new Set((spec.objects || []).map((o) => o?.id).filter(Boolean));
  const both = (spec.sites || []).map((s) => s?.id).filter((id) => objIds.has(id));
  if (both.length) p.push(`these ids name both a site and a hand-placed object: ${both.join(', ')}; the site is placed somewhere else than the object, so the rules may find the wrong one: give the site and the object different ids`);
  if (design.goal?.id && !world.objects.some((o) => o.id === design.goal.id)) p.push(`the goal "${design.goal.label}" needs a world object with id "${design.goal.id}" where it is (in "objects", with props.landmark so it is seen from afar)`);
  if (p.length) return { problems: p };

  const env = envelopeFromDesign(design.movement || {});
  const goalObj = design.goal?.id ? world.objects.find((o) => o.id === design.goal.id) : null;
  const m = measureWorld(world, env, { goal: goalObj?.pos || null, how: 'the movement the design promises' });
  // what the engine made of the blueprint, for the rules stage
  const count = (xs, key) => xs.reduce((o, x) => { o[x[key]] = (o[x[key]] || 0) + 1; return o; }, {});
  const built = {
    places: count(world.places, 'site'),
    objects: count(world.objects, 'kind'),
    landmarks: world.landmarks.map((l) => `${l.name} (${l.id})`),
    spawn: world.spawn,
    note: 'place ids are <site>-<n>, their parts <site>-<n>-<k>; scattered things have generated ids (read them by kind with E.objectsNear)',
  };
  return { problems: m.problems, measure: { ...m, buildMs: ms, size: sizeOf(world).numbers, built } };
}

/**
 * As adventure3d's, but caches outside the state may use Map, Set and WeakMap (the plain-JSON gate
 * catches one in the state); and the player is the engine's hero kit (openworld/2).
 */
export function checkLogic(src) {
  const p = checkAdventureLogic(src).filter((x) => !/Map\/Set/.test(x));
  if (typeof src !== 'string') return p;
  const need = { 'E.makeHero': 'make the player with E.makeHero', 'E.readHeroInput': 'read input with E.readHeroInput', 'E.stepHero': 'move the player with E.stepHero', 'E.stepFoes': 'run the foes with E.stepFoes', 'E.heroView': 'report the player with E.heroView', 'E.kitEntities': 'report foes, loot and shots with E.kitEntities' };
  const missing = Object.entries(need).filter(([k]) => !src.includes(k)).map(([, v]) => v);
  if (missing.length) p.push(`the player is the engine's hero kit (contract openworld/2): ${missing.join('; ')}`);
  if (!/openworld\/2/.test(src)) p.push("meta.contract must be 'openworld/2'");
  p.push(...unreadParams(src));
  return p;
}

/**
 * Param-like keys (snake_case) that the module sets in an object literal (a self-test's params)
 * but never reads by name: a test that tunes a knob the rules do not have can never pass.
 */
export function unreadParams(src) {
  if (typeof src !== 'string') return [];
  const read = new Set([...src.matchAll(/['"`]([a-z][a-z0-9]*(?:_[a-z0-9]+)+)['"`]/g)].map((m) => m[1]));
  const set = new Set([...src.matchAll(/[{,]\s*([a-z][a-z0-9]*(?:_[a-z0-9]+)+)\s*:/g)].map((m) => m[1]));
  const unread = [...set].filter((k) => !read.has(k));
  return unread.length ? [`these params are set (in self-tests or moments) but the rules never read them, so they change nothing: ${unread.slice(0, 8).join(', ')}; read each with num(params, '<key>', default) in init, or change the test to use a knob the rules have`] : [];
}
