// Mechanical repairs of open-world answers before the checks (id spelling, a number sent
// as a string, a list where a map belongs). Each returns { value, fixes }. Anything that
// needs a decision stays a problem for the checks. World and code answers are repaired
// as in adventure3d, plus the blueprint parts.
import { normalizeWorld as normalizeAdventureWorld, normalizeCode } from '../adventure3d/normalize.js';
import { normalizeExpect } from '../../core/expect.js';
import { EXPECT_MENU } from './measure.js';

export { normalizeCode };

const slug = (s) => String(s ?? '').trim().toLowerCase().replace(/[\s_]+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/^-+|-+$/g, '').slice(0, 32);
const num = (v) => (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : v);
const arr = (v) => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);

const BUTTON = /^\s*(a|b|x|y|move|atk|guard|dodge|use)\b/i;
// hero games: the keys a player presses, as a model may write them in a verb's input
const KEY_TO_BUTTON = { space: 'a', '空格': 'a', l: 'b', u: 'x', i: 'y', j: 'atk', k: 'guard', shift: 'dodge', e: 'use' };
const KEY_INPUT = /^\s*(?:按住?\s*)?(space|空格|shift|[luijke])(?![a-z])\s*(?:键)?/i;

export function normalizeDesign(raw) {
  const fixes = [];
  const d = raw && typeof raw === 'object' ? structuredClone(raw) : {};
  const revise = d.revise && typeof d.revise === 'object' ? d.revise : null;
  delete d.revise;
  // what the change must move, kept to the numbers the sandbox measures
  if (revise) {
    const ex = normalizeExpect(revise.expect, EXPECT_MENU);
    revise.expect = ex.expect;
    fixes.push(...ex.fixes);
  }
  // an open world has no list; a model used to adventures may still send one
  if (Array.isArray(d.objectives) && d.objectives.length) fixes.push(`dropped ${d.objectives.length} objectives (an open world has none)`);
  delete d.objectives;
  if (Array.isArray(d.actors) && !d.inhabitants) { d.inhabitants = d.actors; fixes.push('actors -> inhabitants'); }
  delete d.actors;
  if (Array.isArray(d.regions) && !d.biomes) { d.biomes = d.regions; fixes.push('regions -> biomes'); }
  delete d.regions;

  // a verb's input names the button (b: press); a model that thinks in the keys the player presses
  // (L: press, 按住 U) gets them mapped back
  for (const v of arr(d.verbs)) {
    if (!v || typeof v.input !== 'string' || BUTTON.test(v.input)) continue;
    const k = KEY_INPUT.exec(v.input);
    if (!k) continue;
    const to = KEY_TO_BUTTON[k[1].toLowerCase()];
    const rest = v.input.slice(k[0].length).replace(/^\s*[:：]?\s*/, '');
    const input = `${to}: ${/按住/.test(k[0]) ? 'hold' : ''}${/按住/.test(k[0]) && rest ? ', ' : ''}${rest || (/按住/.test(k[0]) ? '' : 'press')}`;
    fixes.push(`verb ${v.id || v.name}: input "${v.input}" -> "${input}"`);
    v.input = input;
  }

  const ids = new Map(); // old id -> new id, per list
  const fix = (key, x) => {
    const id = slug(x.id || x.name);
    if (id && id !== x.id) { fixes.push(`${key} id "${x.id}" -> "${id}"`); ids.set(`${key}:${x.id}`, id); x.id = id; }
  };
  for (const key of ['verbs', 'core', 'biomes', 'inhabitants', 'sites', 'finds', 'events', 'materials', 'resources']) {
    d[key] = arr(d[key]).filter((x) => x && typeof x === 'object');
    for (const x of d[key]) fix(key, x);
  }
  const map = (key) => (x) => ids.get(`${key}:${x}`) ?? x;
  const verb = map('verbs');
  const biome = map('biomes');
  d.combos = arr(d.combos).map((c) => ({ ...c, verbs: arr(c?.verbs).map(verb) }));
  for (const r of d.resources) r.spentBy = arr(r.spentBy).map(verb);
  d.interactions = arr(d.interactions).filter((i) => i && typeof i === 'object').map((i) => (i.verb ? { ...i, verb: verb(i.verb) } : i));
  for (const v of d.verbs) if (v.unlockedBy) v.unlockedBy = slug(v.unlockedBy);
  for (const key of ['inhabitants', 'sites']) {
    for (const x of d[key]) {
      if (typeof x.biomes === 'string') x.biomes = x.biomes.split(/[,;，、\s]+/).filter(Boolean);
      x.biomes = arr(x.biomes).map((b) => biome(slug(b)) || slug(b));
    }
  }
  // an inhabitant in a biome the world does not have keeps the biomes it does have (none: anywhere)
  const knownBiomes = new Set(d.biomes.map((b) => b.id));
  for (const a of d.inhabitants) {
    const bad = a.biomes.filter((b) => !knownBiomes.has(b));
    if (!bad.length || !knownBiomes.size) continue;
    a.biomes = a.biomes.filter((b) => knownBiomes.has(b));
    fixes.push(`inhabitant ${a.id}: ${bad.join(', ')} is not a biome of this world: dropped${a.biomes.length ? '' : ' (it lives anywhere)'}`);
  }
  for (const s of d.sites) s.count = num(s.count);
  for (const c of d.core) {
    if (typeof c.changesWhat === 'string') c.changesWhat = c.changesWhat.split(/[,;，、\s]+/).filter(Boolean);
    c.changesWhat = arr(c.changesWhat).map((x) => String(x).trim().toLowerCase());
    if (c.skill === undefined || c.skill === null) c.skill = 'none';
  }
  for (const a of d.inhabitants) if (typeof a.hostile === 'string') a.hostile = a.hostile === 'true';
  d.ecology = arr(d.ecology).filter((e) => e && typeof e === 'object');
  for (const k of ['things', 'landmarks']) d[k] = arr(d[k]).map((x) => (typeof x === 'string' ? x : x?.name || JSON.stringify(x)));
  // the goal: a sentence becomes a label; an object gets an id
  if (typeof d.goal === 'string') {
    d.goal = d.goal.trim() ? { id: 'goal', label: d.goal.trim(), where: '', approaches: [] } : null;
    fixes.push('goal was a sentence: made a goal with id "goal"');
  }
  if (d.goal && typeof d.goal === 'object') {
    const id = slug(d.goal.id || 'goal');
    if (id !== d.goal.id) { fixes.push(`goal id "${d.goal.id}" -> "${id}"`); d.goal.id = id; }
    d.goal.approaches = arr(d.goal.approaches);
  }
  if (d.goal === undefined) d.goal = null;
  d.principles = arr(d.principles).map((p) => (typeof p === 'string' ? { id: p, how: '' } : p)).filter((p) => p && typeof p === 'object');
  for (const p of d.principles) p.id = slug(p.id);

  // the hero kit's gear and the foes' fight: ids slugged, numbers as numbers, kinds and types in its vocabulary
  const KIND = { weapon: 'weapon', weapons: 'weapon', tool: 'weapon', armor: 'armor', armour: 'armor', charm: 'charm', trinket: 'charm', amulet: 'charm', food: 'food', consumable: 'food', potion: 'food', thing: 'thing' };
  const WTYPE = { fist: 'fist', blade: 'blade', sword: 'blade', knife: 'blade', axe: 'blade', dagger: 'blade', spear: 'spear', lance: 'spear', pike: 'spear', staff: 'staff', stick: 'staff', rod: 'staff', cane: 'staff', pole: 'staff', polearm: 'spear', heavy: 'heavy', hammer: 'heavy', maul: 'heavy', club: 'heavy', mace: 'heavy', bow: 'bow', sling: 'bow', crossbow: 'bow', gun: 'bow', ranged: 'bow' };
  const FTYPE = { brute: 'brute', tank: 'brute', heavy: 'brute', skirmisher: 'skirmisher', melee: 'skirmisher', fighter: 'skirmisher', archer: 'archer', ranged: 'archer', shooter: 'archer', beast: 'beast', animal: 'beast', creature: 'beast' };
  d.gear = arr(d.gear).filter((g) => g && typeof g === 'object');
  const gearIds = new Map();
  for (const g of d.gear) {
    const id = slug(g.id || g.name);
    if (id !== g.id) { fixes.push(`gear id "${g.id}" -> "${id}"`); gearIds.set(g.id, id); g.id = id; }
    const k = KIND[String(g.kind || '').toLowerCase()];
    if (k && k !== g.kind) { fixes.push(`gear ${id}: kind "${g.kind}" -> "${k}"`); g.kind = k; }
    if (g.kind === 'weapon') { const t = WTYPE[String(g.type || '').toLowerCase()]; if (t && t !== g.type) { fixes.push(`gear ${id}: type "${g.type}" -> "${t}"`); g.type = t; } }
    for (const n of ['dmg', 'reach', 'def', 'heal']) if (g[n] !== undefined) g[n] = num(g[n]);
  }
  const gear = (x) => gearIds.get(x) ?? slug(x);
  d.start = arr(d.start).map((x) => gear(typeof x === 'string' ? x : x?.id));
  for (const a of d.inhabitants) {
    if (!a.fight || typeof a.fight !== 'object') continue;
    const f = a.fight;
    const t = FTYPE[String(f.type || '').toLowerCase()];
    if (t && t !== f.type) { fixes.push(`inhabitant ${a.id}: fight type "${f.type}" -> "${t}"`); f.type = t; }
    for (const n of ['hp', 'dmg']) if (f[n] !== undefined) f[n] = num(f[n]);
    f.drops = arr(f.drops).map((x) => gear(typeof x === 'string' ? x : x?.id));
    f.also = arr(f.also).filter((x) => x && typeof x === 'object').map((x) => ({ ...x, type: FTYPE[String(x.type || '').toLowerCase()] || x.type, drops: arr(x.drops).map((y) => gear(typeof y === 'string' ? y : y?.id)) }));
    if (typeof f.own === 'string') f.own = f.own === 'true';
    // a drop that names nothing the world has (gear, a resource, a find) is dropped: the foe still
    // drops the rest, and the design does not go back for a name
    const known = new Set([...d.gear.map((g) => g.id), ...arr(d.resources).map((r) => r?.id), ...arr(d.finds).map((x) => x?.id)]);
    const keep = (list, where) => list.filter((g) => {
      if (known.has(g)) return true;
      fixes.push(`inhabitant ${a.id}: ${where} "${g}" is not gear, a resource or a find of this world: dropped`);
      return false;
    });
    f.drops = keep(f.drops, 'drop');
    for (const x of f.also) x.drops = keep(x.drops, 'drop');
  }
  if (typeof d.climb !== 'string') d.climb = d.climb ? JSON.stringify(d.climb) : 'all can be climbed';

  const mv = d.movement && typeof d.movement === 'object' ? d.movement : {};
  for (const k of ['climb', 'gap', 'glide']) mv[k] = num(mv[k]);
  if (mv.glide === undefined) { mv.glide = 0; fixes.push('movement.glide missing: 0'); }
  if (typeof mv.climb === 'number' && mv.climb >= 0 && mv.climb < 0.55) { fixes.push(`movement.climb ${mv.climb} -> 0.55 (every body steps up 0.55 m)`); mv.climb = 0.55; }
  if (typeof mv.swim === 'string') mv.swim = mv.swim === 'true';
  d.movement = mv;
  return { value: d, revise, fixes };
}

export function normalizeWorld(raw) {
  const { value: w, fixes } = normalizeAdventureWorld(raw);
  // kinds as a list -> a map
  if (Array.isArray(w.kinds)) {
    w.kinds = Object.fromEntries(w.kinds.filter((k) => k?.id || k?.kind).map((k) => [k.id || k.kind, { shape: k.shape, color: k.color, name: k.name }]));
    fixes.push('world.kinds was a list: made a map');
  }
  for (const key of ['biomes', 'sites', 'scatter']) w[key] = arr(w[key]).filter((x) => x && typeof x === 'object');
  for (const b of w.biomes) {
    for (const k of ['height', 'amp', 'scale']) b[k] = num(b[k]);
    // a single point is a list of one
    if (Array.isArray(b.at) && b.at.length === 2 && typeof b.at[0] === 'number') { b.at = [b.at]; fixes.push(`biome ${b.id}: at [x, z] -> [[x, z]]`); }
  }
  for (const s of w.sites) {
    s.count = num(s.count);
    s.parts = arr(s.parts).filter((p) => p && typeof p === 'object');
    for (const p of s.parts) if (!Array.isArray(p.size) && Number.isFinite(num(p.size))) { const v = num(p.size); p.size = [v, v, v]; }
  }
  for (const s of w.scatter) { s.density = num(s.density); s.count = num(s.count); }
  if (w.seed === undefined) w.seed = 1;
  return { value: w, fixes };
}
