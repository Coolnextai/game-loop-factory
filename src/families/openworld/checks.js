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
    const bad = list(c?.verbs).filter((v) => !verbIds.has(v));
    if (bad.length || !list(c?.verbs).length) p.push(`combo ${JSON.stringify(c?.name)} must list existing verb ids (unknown: ${bad.join(', ') || 'none listed'})`);
  }
  for (const r of list(d.resources)) {
    const bad = list(r?.spentBy).filter((v) => !verbIds.has(v));
    if (bad.length) p.push(`resource ${r?.id}: spentBy names unknown verbs ${bad.join(', ')}`);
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
  if (life.length < 2) p.push(`have at least 2 kinds of inhabitants (creatures, people or machines that live in the world; now ${life.length})`);
  for (const a of life) {
    if (!a || !ID.test(a.id || '')) { p.push(`inhabitant id ${JSON.stringify(a?.id)} must be lowercase letters, digits, dashes`); continue; }
    if (!str(a.routine, 6)) p.push(`inhabitant ${a.id}: describe its routine (what it does when the player is not involved)`);
    if (!str(a.reacts, 4) && !str(a.fears, 3)) p.push(`inhabitant ${a.id}: say what it reacts to or fears (fire, the player, night, another inhabitant)`);
    if (a.hostile && !str(a.telegraph, 6)) p.push(`inhabitant ${a.id} is hostile: describe the telegraph it shows before it attacks`);
    const bad = list(a.biomes).filter((b) => !biomeIds.has(b));
    if (bad.length) p.push(`inhabitant ${a.id}: unknown biomes ${bad.join(', ')}`);
  }
  if (life.length && !life.some((a) => a?.hostile)) p.push('at least one inhabitant is a danger (hostile, with a telegraph)');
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
    if (placed < want) p.push(`site ${s.id}: ${placed} of ${want} placed (no room on flat, dry ground in its biomes: lower its spacing, raise maxRelief, or widen its biomes)`);
  }
  const matIds = new Set(Object.keys(spec.materials || {}));
  for (const m of list(design.materials)) if (m?.id && !matIds.has(m.id)) p.push(`design material "${m.id}" is missing from the blueprint's materials`);
  const kinds = spec.kinds || {};
  const used = new Set([...world.objects.map((o) => o.kind)]);
  const noLook = [...used].filter((k) => !kinds[k]?.shape && !kinds[k]?.color);
  if (noLook.length) p.push(`give these kinds a look in "kinds" ({ shape (${SHAPES.join(', ')}), color, name }): ${noLook.slice(0, 12).join(', ')}`);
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

/** As adventure3d's, but caches outside the state may use Map, Set and WeakMap (the plain-JSON gate catches one in the state). */
export function checkLogic(src) {
  return checkAdventureLogic(src).filter((x) => !/Map\/Set/.test(x));
}
