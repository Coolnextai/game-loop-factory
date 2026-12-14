// Mechanical repairs of model answers, before the checks: things a person
// would fix without thinking (id spelling, a missing default, a number sent
// as a string, code fences around code). Each returns { value, fixes }.
// Anything that needs a decision stays a problem for the checks.
import { MECHANIC_IDS } from './mechanics.js';
import * as ENGINE from './engine/index.js';

const slug = (s) => String(s ?? '').trim().toLowerCase().replace(/[\s_]+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/^-+|-+$/g, '').slice(0, 32);
const num = (v) => (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : v);
const arr = (v) => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);

export function normalizeDesign(raw) {
  const fixes = [];
  const d = raw && typeof raw === 'object' ? structuredClone(raw) : {};
  const revise = d.revise && typeof d.revise === 'object' ? d.revise : null;
  delete d.revise;
  const verbMap = new Map();
  d.verbs = arr(d.verbs).filter((v) => v && typeof v === 'object');
  for (const v of d.verbs) {
    const id = slug(v.id || v.name);
    if (id !== v.id) { fixes.push(`verb id "${v.id}" -> "${id}"`); verbMap.set(v.id, id); }
    v.id = id;
    v.uses = arr(v.uses);
  }
  const mapVerb = (x) => (verbMap.has(x) ? verbMap.get(x) : x);
  d.combos = arr(d.combos).map((c) => ({ ...c, verbs: arr(c?.verbs).map(mapVerb) }));
  d.resources = arr(d.resources).map((r) => ({ ...r, spentBy: arr(r?.spentBy).map(mapVerb) }));
  d.interactions = arr(d.interactions).map((i) => ({ ...i, verb: mapVerb(i?.verb) }));
  d.progression = arr(d.progression).map((p) => ({ ...p, id: slug(p?.id || p?.name), grants: arr(p?.grants).map(mapVerb) }));
  for (const v of d.verbs) if (v.unlockedBy) v.unlockedBy = slug(v.unlockedBy);
  for (const key of ['actors', 'objectives', 'regions', 'materials']) {
    d[key] = arr(d[key]).filter((x) => x && typeof x === 'object');
    for (const x of d[key]) {
      const id = slug(x.id || x.name);
      if (id && id !== x.id) { fixes.push(`${key} id "${x.id}" -> "${id}"`); x.id = id; }
    }
  }
  for (const o of d.objectives) {
    o.approaches = arr(o.approaches);
    if (o.range !== undefined) o.range = num(o.range);
    // the checks measure up to 30 m from afar; a longer reach is the same thing at the limit
    if (typeof o.range === 'number' && o.range > 30) { fixes.push(`objective ${o.id}: range ${o.range} -> 30 (the limit)`); o.range = 30; }
  }
  // core systems: a single object is a list of one; changesWhat as a sentence becomes a list
  d.core = arr(d.core).filter((c) => c && typeof c === 'object');
  for (const c of d.core) {
    const id = slug(c.id || c.name);
    if (id && id !== c.id) { fixes.push(`core id "${c.id}" -> "${id}"`); c.id = id; }
    if (typeof c.changesWhat === 'string') c.changesWhat = c.changesWhat.split(/[,;，、\s]+/).filter(Boolean);
    c.changesWhat = arr(c.changesWhat).map((x) => String(x).trim().toLowerCase());
    if (c.skill === undefined || c.skill === null) c.skill = 'none';
  }
  const ph = d.movement?.phases;
  if (ph && typeof ph === 'object') {
    for (const [k, v] of Object.entries(ph)) {
      const id = slug(k);
      if (id !== k) { delete ph[k]; ph[id] = v; fixes.push(`movement phase "${k}" -> "${id}"`); }
      for (const n of ['climb', 'gap', 'glide']) if (v && typeof v === 'object') v[n] = num(v[n]);
    }
  }
  d.principles = arr(d.principles).map((p) => (typeof p === 'string' ? { id: p, how: '' } : p));
  // a how-to entry listed among the principles belongs to mechanics
  const misplaced = d.principles.filter((p) => p && MECHANIC_IDS.has(slug(p.id)));
  if (misplaced.length) {
    d.principles = d.principles.filter((p) => !misplaced.includes(p));
    d.mechanics = [...arr(d.mechanics), ...misplaced.map((p) => ({ id: slug(p.id), for: String(p.how ?? '') }))];
    fixes.push(`moved from principles to mechanics: ${misplaced.map((p) => p.id).join(', ')}`);
  }
  const mv = d.movement && typeof d.movement === 'object' ? d.movement : {};
  for (const k of ['climb', 'gap', 'glide']) mv[k] = num(mv[k]);
  if (mv.glide === undefined) { mv.glide = 0; fixes.push('movement.glide missing: 0'); }
  // every body walks up a small step (engine makeBody step 0.55): less is not a design choice
  if (typeof mv.climb === 'number' && mv.climb >= 0 && mv.climb < 0.55) { fixes.push(`movement.climb ${mv.climb} -> 0.55 (every body steps up 0.55 m)`); mv.climb = 0.55; }
  if (typeof mv.swim === 'string') mv.swim = mv.swim === 'true';
  const un = mv.unlocked && typeof mv.unlocked === 'object' ? mv.unlocked : {};
  for (const k of ['climb', 'gap', 'glide']) un[k] = num(un[k]);
  if (typeof un.swim === 'string') un.swim = un.swim === 'true';
  // with every ability the player does at least what they did at the start
  mv.unlocked = {
    climb: Math.max(Number(un.climb) || 0, Number(mv.climb) || 0),
    gap: Math.max(Number(un.gap) || 0, Number(mv.gap) || 0),
    glide: Math.max(Number(un.glide) || 0, Number(mv.glide) || 0),
    swim: un.swim === true || mv.swim === true,
  };
  d.movement = mv;
  if (!d.worldResponse || typeof d.worldResponse !== 'object') d.worldResponse = { description: String(d.worldResponse || '') };
  // cited how-to entries: { id, for }; a bare id is accepted; unknown ids are dropped
  if (d.mechanics !== undefined) {
    const seen = new Set();
    d.mechanics = arr(d.mechanics).map((m) => (typeof m === 'string' ? { id: m, for: '' } : m)).filter((m) => {
      if (!m || typeof m !== 'object') return false;
      const id = slug(m.id);
      if (!MECHANIC_IDS.has(id)) { fixes.push(`mechanic "${m.id}" is not in the library; dropped`); return false; }
      if (seen.has(id)) return false;
      seen.add(id); m.id = id; m.for = String(m.for ?? '');
      return true;
    }).slice(0, 8);
  }
  for (const k of ['raises', 'lowers']) {
    // a list of acts is as good as one sentence
    if (Array.isArray(d.worldResponse[k])) { d.worldResponse[k] = d.worldResponse[k].map(String).join('; '); fixes.push(`worldResponse.${k}: list joined`); }
  }
  return { value: d, revise, fixes };
}

export function normalizeWorld(raw) {
  const fixes = [];
  const w = raw && typeof raw === 'object' ? structuredClone(raw) : {};
  if (Array.isArray(w.size)) w.size = w.size.map((v) => Math.round(Number(v)));
  if (w.cell === undefined) { w.cell = 2; fixes.push('world.cell missing: 2'); }
  if (w.gravity === undefined) w.gravity = 24;
  if (w.quantize === undefined) w.quantize = 0.5;
  if (w.waterLevel === undefined) { w.waterLevel = -100; fixes.push('world.waterLevel missing: no water'); }
  if (Array.isArray(w.materials)) {
    w.materials = Object.fromEntries(w.materials.filter((m) => m?.id).map((m) => [m.id, { color: m.color || '#888888', name: m.name || m.id }]));
    fixes.push('world.materials was a list: made a map');
  }
  w.ops = arr(w.ops);
  w.objects = arr(w.objects);
  for (const o of w.objects) {
    if (Array.isArray(o.pos)) o.pos = o.pos.map(num);
    if (Array.isArray(o.size)) o.size = o.size.map(num);
    else if (Number.isFinite(num(o.size))) { const s = num(o.size); o.size = [s, s, s]; fixes.push(`object ${o.id}: size ${s} -> [${s}, ${s}, ${s}]`); }
  }
  w.regions = arr(w.regions);
  if (w.links !== undefined) w.links = arr(w.links).filter((l) => l && typeof l === 'object');
  if (Array.isArray(w.spawn) && w.spawn.length === 3) { w.spawn = [w.spawn[0], w.spawn[2]]; fixes.push('spawn [x, y, z] -> [x, z]'); }
  return { value: w, fixes };
}

/** Code answer: strip fences, make params numbers inside the schema ranges. */
/** The longest rules module the checks take (checks.js says the same number). */
export const MAX_LINES = 2500;

const ENGINE_FNS = Object.keys(ENGINE).filter((k) => typeof ENGINE[k] === 'function');
const escRe = (t) => t.replace(/[$]/g, '\\$');

/**
 * An engine helper called bare (isGone(gone, id) for E.isGone(gone, id)) that the module neither
 * declares nor binds throws "isGone is not defined" in play; the bench saw it in all three runs. It
 * is bound from E right after the engine import. A name the module declares anywhere is left alone.
 */
export function bindBareEngine(src, fixes = []) {
  const imp = /^import \* as E from '\.\/engine\/index\.js';?[ \t]*$/m.exec(src);
  if (!imp) return src;
  const bare = ENGINE_FNS.filter((n) => {
    const e = escRe(n);
    if (!new RegExp(`(?<![.\\w$])${e}\\s*\\(`).test(src)) return false;
    const declared = new RegExp(`(function\\s*\\*?\\s+${e}\\b|\\b(const|let|var|class)\\s+${e}\\b|\\b(const|let|var)\\s*\\{[^}]*\\b${e}\\b[^}]*\\}\\s*=|,\\s*${e}\\s*(=|,|;)|\\b${e}\\s*(=>|\\)\\s*=>))`);
    return !declared.test(src);
  });
  if (!bare.length) return src;
  const at = imp.index + imp[0].length;
  fixes.push(`engine helpers called without E.: ${bare.join(', ')}; bound from E after the import`);
  return `${src.slice(0, at)}\nconst { ${bare.join(', ')} } = E;${src.slice(at)}`;
}

export function normalizeCode(raw) {
  const fixes = [];
  const a = raw && typeof raw === 'object' ? { ...raw } : {};
  let src = typeof a.logic_js === 'string' ? a.logic_js : '';
  const fenced = /^\s*```[a-z]*\n([\s\S]*?)\n```\s*$/.exec(src);
  if (fenced) { src = fenced[1]; fixes.push('removed code fences around logic_js'); }
  // a module a little over the line limit (checks.js) loses its blank lines, then its
  // whole-line // comments, before it would be sent back for a whole new one
  if (src.split('\n').length > MAX_LINES) {
    const was = src.split('\n').length;
    src = src.split('\n').filter((l) => l.trim()).join('\n');
    if (src.split('\n').length > MAX_LINES) src = src.split('\n').filter((l) => !/^\s*\/\/(?!\s*@)/.test(l)).join('\n');
    fixes.push(`logic.js had ${was} lines: dropped blank and comment lines (${src.split('\n').length} now)`);
  }
  src = bindBareEngine(src, fixes);
  a.logic_js = src;
  let schema = a.params_schema && typeof a.params_schema === 'object' ? a.params_schema : {};
  if (!schema.params) { schema = { params: schema }; }
  a.params_schema = schema;
  const params = {};
  const given = a.params && typeof a.params === 'object' ? a.params : {};
  for (const [k, spec] of Object.entries(schema.params)) {
    let v = num(given[k]);
    const lo = Number(spec?.min); const hi = Number(spec?.max);
    if (!Number.isFinite(v)) {
      v = Number.isFinite(lo) && Number.isFinite(hi) ? (lo + hi) / 2 : 0;
      fixes.push(`param ${k} had no default: ${v}`);
    }
    if (Number.isFinite(lo) && v < lo) { fixes.push(`param ${k} ${v} below its min: ${lo}`); v = lo; }
    if (Number.isFinite(hi) && v > hi) { fixes.push(`param ${k} ${v} above its max: ${hi}`); v = hi; }
    params[k] = v;
  }
  a.params = params;
  return { value: a, fixes };
}
