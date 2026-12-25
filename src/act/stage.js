// The stages (plan SU.19; the user, 12-15: "打击感不够"能落到对应部件, and each part looked at where only it is):
// a part of a game (parts.js) shown on its own, on flat ground, made from what the part declares and the game's
// own data, never laid out by hand for one game. Three kinds (parts.js STAGES):
//   try    亲手试    the hero and only this part's things; you play
//   watch  旁观演示  the same, but the hero plays itself (a director, below) over and over; slow it, turn round it
//   look   绕着看    the things stand there; the view goes round each one, the hero beside it for scale
//
// What goes on a part's stage is worked out, not listed:
//   - the part's things in the game's data are what turning it off takes away (its off(spec): the pieces that
//     go, and what else of the level it changes: give, weather, waves, items' powers…); a part that is always
//     there says which pieces are its own (show.mine)
//   - what the part needs to be tried with (show.extra: a course to run, a post to hit), what the hero carries
//     (show.bag), at which hour (show.phase), whether its foes fight back (show.live)
//   - one of each kind of thing (two foes of one kind are one exhibit), at most MAX; laid out in rows on flat
//     ground, each with its name over it and a view to go to (keys 1–9, the stage bar)
//   - what the things there use up (sources.js usedOf: a lockpick, powder) is in the hero's bag, and every
//     condition (show, when) is dropped: on a stage everything is there and open
// So a new part that declares a stage kind has its stage at once, in every game.
//
// The runtime opens one as act/?level=<game>&stage=<part> (main.js): the game as it is now (or as the studio's
// draft has it, &as=<name>), so a number changed shows on the stage when it opens again.
// Pure data and pure functions; no three.js.
import { buildLevel } from './level.js';
import { partOf, STAGES } from './parts.js';
import { foeKind } from './combat.js';
import { PROPS } from './props.js';
import { KIT_NAMES } from './kit.js';
import { usedOf } from './sources.js';

export const STAGE = {
  max: 32, // exhibits at most (the rest are counted, not shown)
  gap: 3.5, row: 70, // m between exhibits; how wide a row may get before the next one
  long: 14, pool: 14, // a wall, a pier, a stretch of water cut down to this long (m)
  heroBack: 7, // m in front of the first row the hero starts
  inFar: 16, // m from the place held to a place foes come in (spawns.js), on its side
};
// what hangs in the air by nature, and keeps its height on a stage (a ring to hook to)
const AIR = new Set(['ring']);

const NAMES = {
  chest: '箱子', pickup: '地上的东西', board: '悬赏板', gate: '门', boat: '出发点', altar: '选卡台', invest: '投资',
  cask: '酒桶', ring: '钩环', sign: '告示', door: '门', key: '钥匙', switch: '开关', plate: '压板', crate: '推箱',
  breakable: '碎墙', checkpoint: '存档点', goal: '终点', water: '水', mover: '移动平台', box: '方块', cyl: '柱子',
  ramp: '斜坡', stairs: '台阶',
};
// what a piece is called on the stage
function nameOf(p, ctx) {
  if (p.kind === 'foe') return p.label || foeKind(p.type, ctx)?.name || p.type;
  if (p.kind === 'pickup' && p.item) return ctx.items.find((i) => i.id === p.item)?.name || p.item;
  return p.name || p.label || p.text?.slice?.(0, 8) || PROPS[p.kind]?.name || KIT_NAMES[p.kind] || NAMES[p.kind] || p.kind;
}
// two pieces that are the same thing (a foe by its kind, a prop by what it is; anything else by all it says, wherever it stands)
const PLACE = new Set(['at', 'yaw', 'id', 'ground', 'patrol', 'room', 'show', 'phase', 'from', 'to', 'guards', 'when', 'lockedText', 'drops', 'quests', 'say', 'then', 'routine', 'remember', 'restock', 'view']);
const sameAs = (p) => (p.kind === 'foe' ? `foe:${p.type}` : PROPS[p.kind] ? `prop:${p.kind}` : KIT_NAMES[p.kind] && !p.name ? `kit:${p.kind}` : JSON.stringify(Object.keys(p).sort().filter((k) => !PLACE.has(k)).map((k) => [k, p[k]])));

/** The pieces of one level that are the part's own, and what else of the level it changes. */
function ownOf(part, spec) {
  const pieces = spec.pieces || [];
  if (part.show?.mine) return { pieces: pieces.filter((p) => part.show.mine(p, spec)), fields: part.show.fields?.(spec) || {} }; // fields: what of the level they need
  if (!part.off) return { pieces: [], fields: {} };
  const s = { ...spec, pieces };
  const off = part.off(s);
  const kept = new Set(off.pieces || []);
  const fields = {};
  for (const k of new Set([...Object.keys(s), ...Object.keys(off)])) if (k !== 'pieces' && JSON.stringify(s[k]) !== JSON.stringify(off[k])) fields[k] = s[k];
  return { pieces: pieces.filter((p) => !kept.has(p)), fields };
}

/** Where a piece reaches, built on its own: { x: [lo, hi], y, z } (null if it builds nothing to measure). */
function boundsOf(p, ctx) {
  let L;
  // Measure the body by itself. Its capture outcome belongs to the complete exhibit.
  const piece = placed(p, [0, 0, 0], new Set()); delete piece.pet;
  try { L = buildLevel({ pieces: [piece], foeKinds: ctx.foeKinds, items: ctx.items, bodies: ctx.bodies }); } catch { return null; }
  const b = { x: [Infinity, -Infinity], y: [Infinity, -Infinity], z: [Infinity, -Infinity] };
  const add = (x, y, z) => { b.x[0] = Math.min(b.x[0], x); b.x[1] = Math.max(b.x[1], x); b.y[0] = Math.min(b.y[0], y); b.y[1] = Math.max(b.y[1], y); b.z[0] = Math.min(b.z[0], z); b.z[1] = Math.max(b.z[1], z); };
  for (const s of [...L.solids, ...L.ghosts]) {
    const [x, y, z] = s.at;
    if (s.shape === 'box') { const r = Math.hypot(s.half[0], s.half[2]); const c = Math.abs(Math.cos(s.yaw || 0)); const n = Math.abs(Math.sin(s.yaw || 0)); const hx = Math.min(r, s.half[0] * c + s.half[2] * n); const hz = Math.min(r, s.half[0] * n + s.half[2] * c); add(x - hx, y - s.half[1], z - hz); add(x + hx, y + s.half[1], z + hz); }
    else if (s.shape === 'cyl') { add(x - s.r, y - s.h / 2, z - s.r); add(x + s.r, y + s.h / 2, z + s.r); }
    else if (s.shape === 'wedge') { const r = Math.hypot(s.size[0], s.size[2]) / 2; add(x - r, y, z - r); add(x + r, y + s.size[1], z + r); }
  }
  for (const w of L.waters) { add(...w.min); add(...w.max); }
  for (const m of L.movers) { add(m.at[0] - m.half[0], m.at[1] - m.half[1], m.at[2] - m.half[2]); add(m.at[0] + m.half[0], m.at[1] + m.half[1], m.at[2] + m.half[2]); }
  for (const m of L.mechs) { const [sx, sy, sz] = m.size; add(m.at[0] - sx / 2, m.at[1], m.at[2] - sz / 2); add(m.at[0] + sx / 2, m.at[1] + sy, m.at[2] + sz / 2); }
  for (const f of [...L.foes, ...L.spots]) { const k = f.type ? foeKind(f.type, ctx) : null; const s = k?.scale || 1; add(f.at[0] - 0.7 * s, f.at[1], f.at[2] - 0.7 * s); add(f.at[0] + 0.7 * s, f.at[1] + 1.9 * s, f.at[2] + 0.7 * s); }
  for (const l of L.labels) add(l.at[0], l.at[1], l.at[2]);
  if (!Number.isFinite(b.x[0])) { const a = p.at || [0, 0, 0]; return { x: [a[0] - 1, a[0] + 1], y: [a[1], a[1] + 2], z: [a[2] - 1, a[2] + 1] }; } // drawn by its module only (birds): room for it
  return b;
}

/** A piece moved by (dx, dy, dz), cut down to the stage's size, with its conditions dropped. */
function placed(p, d, ids) {
  const q = structuredClone(p);
  for (const k of ['show', 'when', 'lockedText', 'phase', 'patrol', 'room', 'wake', 'label', 'quests', 'routine']) delete q[k]; // bounties and rounds are the whole game's
  if (q.at) q.at = [q.at[0] + d[0], q.at[1] + d[1], q.at[2] + d[2]];
  if (q.from) q.from = [q.from[0] + d[0], q.from[1] + d[2]];
  if (q.to) { if (Array.isArray(q.to)) q.to = [q.to[0] + d[0], q.to[1] + d[2]]; }
  if (q.tide) for (const k of ['low', 'high']) if (q.tide[k] != null) q.tide[k] += d[1];
  if (q.guards) q.guards = q.guards.filter((g) => ids.has(g));
  return q;
}
/** A piece made small enough to stand on a stage: a long wall or pier shortened, a sea made a pool. */
function cut(p) {
  const q = structuredClone(p);
  if (q.from && Array.isArray(q.to)) {
    const L = Math.hypot(q.to[0] - q.from[0], q.to[1] - q.from[1]);
    if (L > STAGE.long) { const k = STAGE.long / L; q.to = [q.from[0] + (q.to[0] - q.from[0]) * k, q.from[1] + (q.to[1] - q.from[1]) * k]; }
    if (q.gate) q.gate = { ...q.gate, at: 0.5 };
  }
  if (q.kind === 'water' && q.size) q.size = [Math.min(q.size[0], STAGE.pool), q.size[1], Math.min(q.size[2], STAGE.pool)];
  return q;
}

/**
 * A part's stage in a game: { part, kind, name, about, spec, exhibits: [{ name, n, view }], more, director? }
 * or { none: why } (the part has no stage: it is looked at in the whole game; or nothing of it to show).
 * levels: the game's levels as specs, camp first (dungeons made of rooms already built: dungeon.js resolveLevel).
 */
export function stageOf(partId, levels, { kind: want, name: called, map } = {}) {
  const found = partOf(partId);
  // what this game calls the part (its skeleton's name, as the studio shows it), else the base's
  const part = found && called ? { ...found, name: called } : found;
  if (!part) return { none: `没有“${partId}”这个部件` };
  const kind = want || part.stage;
  if (!kind || !STAGES[kind]) return { none: `「${part.name}」没有自己的展台：在整局里看` };
  const camp = levels[0] || {};
  const show = part.show || {};
  // A guard, its lanes and its spawns (or any other map-bound part) must come from one
  // map. A collection such as weapons or characters can still show the whole game.
  const maps = show.onMap ? levels.filter(show.onMap) : [];
  const here = maps.find((s) => s.name === map) || maps[0];
  if (show.onMap) levels = here ? [here] : [];
  const sources = here && here !== camp ? [camp, here] : levels;
  const ctx = {
    foeKinds: structuredClone(Object.assign({}, ...sources.map((s) => s.foeKinds || {}))),
    items: [...new Map(sources.flatMap((s) => s.items || []).map((i) => [i.id, i])).values()],
    // the game's own bodies (bodies.js made: a snowball, a moth), so its foes are measured as they are
    bodies: Object.assign({}, ...sources.map((s) => s.bodies || {})),
  };
  // the part's things in every level of the game, one of each; what else of the levels it changes
  const groups = new Map(); const fields = {};
  for (const spec of levels) {
    const own = ownOf(part, spec);
    Object.assign(fields, own.fields);
    for (const p of own.pieces) {
      const k = show.all ? `${groups.size}` : sameAs(p);
      const g = groups.get(k);
      if (g) g.n++; else groups.set(k, { p, n: 1 });
    }
  }
  const extra = (typeof show.extra === 'function' ? show.extra({ camp, levels, items: ctx.items }) : show.extra) || [];
  for (const p of extra) groups.set(`extra:${groups.size}`, { p, n: 1, extra: true });
  // each kind of thing once before any kind twice (a town of named houses still shows its wall, its pier, its ship)
  const seen = new Set();
  const all = [...groups.values()].map((g, i) => { const first = !seen.has(g.p.kind); seen.add(g.p.kind); return { g, i, first }; })
    .sort((a, b) => (show.all ? a.i - b.i : (b.first - a.first) || a.i - b.i)).map((x) => x.g);
  const shown = all.slice(0, show.all ? Infinity : STAGE.max);
  const more = all.length - shown.length;
  // laid out in rows from z = 0 on, across x
  const ids = new Set(shown.map((g) => g.p.id).filter(Boolean));
  const gap = show.gap ?? STAGE.gap; // a part whose things act on each other keeps them apart (behave.js: one reacts at a time)
  const rows = []; let row = []; let w = 0;
  // the places foes come in (spawns.js) are points, not things: they keep their side of the place held, set round it below
  // Some parts depend on where everything stands relative to a route. Preserve that
  // layout on the flat stage, including its waypoints. Other parts keep the gallery.
  // Discovery depends on walking the real distances and seeing around the
  // original hills. Keep the terrain but leave other modules and actors out.
  const land = here && kind === 'try' && show.landscape?.(here) && here.pieces.find((p) => p.kind === 'terrain');
  const layout = land ? { hold: [here.spawn[0], here.spawn[2]], points: [] } : here && show.layout?.(here);
  const gallery = layout ? [] : shown;
  const ins = gallery.filter((g) => g.p.kind === 'spawner');
  for (const g of gallery) {
    if (g.p.kind === 'spawner') continue;
    const p = cut(g.p); const b = boundsOf(p, ctx);
    if (!b) continue;
    const width = b.x[1] - b.x[0];
    if (row.length && w + width > STAGE.row) { rows.push(row); row = []; w = 0; }
    row.push({ g, p, b, width }); w += width + gap;
  }
  if (row.length) rows.push(row);
  const pieces = []; const exhibits = []; const views = {};
  let z0 = 0; let xMin = -10; let xMax = 10; let tall = 0;
  if (layout) for (const { p } of shown) {
    const q = land ? structuredClone(p) : placed(p, [0, -(p.at?.[1] || 0), 0], ids);
    if (!land) delete q.ground;
    pieces.push(q);
    if (!q.at || !q.name || q.kind === 'foe') continue;
    const [x, , z] = q.at; const view = `x${exhibits.length + 1}`;
    views[view] = { at: [x, 0, z - 2.5], yaw: 0, dist: 6, pitch: 14, name: q.name };
    exhibits.push({ name: q.name, n: 1, view, kind: q.kind, center: [x, 1, z], dist: 6 });
  }
  for (const r of rows) {
    const total = r.reduce((s, e) => s + e.width, 0) + gap * (r.length - 1);
    let x = -total / 2; const depth = Math.max(...r.map((e) => e.b.z[1] - e.b.z[0]));
    for (const e of r) {
      const cx = x + e.width / 2; const cz = z0 + depth / 2;
      // stood on the floor; what hangs in the air by nature (a ring to hook to) keeps its height
      const d = [cx - (e.b.x[0] + e.b.x[1]) / 2, AIR.has(e.p.kind) ? 0 : -e.b.y[0], cz - (e.b.z[0] + e.b.z[1]) / 2];
      pieces.push(placed(e.p, d, ids));
      const name = nameOf(e.p, ctx); const top = e.b.y[1] - e.b.y[0];
      // its name over it, short (how many the game has is on the bar's button: ×n)
      if (!e.p.name && !['person', 'altar', 'board', 'invest', 'boat', 'gate'].includes(e.p.kind)) pieces.push({ kind: 'label', at: [cx, (AIR.has(e.p.kind) ? e.b.y[1] : top) + 0.8, cz], text: name });
      const id = `x${exhibits.length + 1}`; const size = Math.max(e.width, top, e.b.z[1] - e.b.z[0]);
      views[id] = { at: [cx + Math.min(2.2, e.width / 2 + 1.2), 0, z0 - 2.5], yaw: 0, dist: Math.min(26, Math.max(5, size * 1.4)), pitch: 14, name };
      exhibits.push({ name, n: e.g.n, view: id, kind: e.p.kind, extra: !!e.g.extra, center: [cx, top / 2, cz], dist: views[id].dist });
      x += e.width + gap; xMin = Math.min(xMin, x - e.width - 4); xMax = Math.max(xMax, x + 4);
    }
    z0 += depth + Math.max(6, gap);
    tall = Math.max(tall, ...r.map((e) => e.b.y[1] - e.b.y[0]));
  }
  // a foe that comes in a wave stands there from the start, unless the stage is the waves' own
  if (!('waves' in fields)) for (const q of pieces) if (q.kind === 'foe') delete q.wave;
  if (!fields.pets) for (const q of pieces) if (q.pet) { delete q.pet; delete q.resting; }
  if (fields.waves?.manual && kind === 'watch') fields.waves = { ...fields.waves, manual: false };
  // a stage always has its floor; the hero starts in front of the first row
  // the hero starts far enough back that the tallest thing is seen whole (SU.23: a tall one filled the view)
  const back = Math.max(STAGE.heroBack, Math.round(tall * 0.9));
  const zMax = Math.max(z0, 10);
  // (things kept far apart also run far: the floor reaches as far round them as they stand apart)
  const room = Math.max(0, gap - STAGE.gap) * 2;
  pieces.unshift({ kind: 'box', id: 'stage-floor', at: [(xMin + xMax) / 2, -0.5, (zMax - back - 8) / 2 + room / 2], size: [xMax - xMin + 24 + room * 2, 1, zMax + back + 20 + room], fn: 'floor', nohook: false });
  // what the level as a whole had of the part (weather, a place held against waves…): a place it names is the stage's middle
  const mid = layout?.hold || [0, Math.max(4, z0 / 2)];
  const moved = layout ? fields : Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v && typeof v === 'object' && Array.isArray(v.at) && v.at.length === 2 ? { ...v, at: mid } : v]));
  if (layout) {
    const pts = [mid, ...layout.points, ...pieces.filter((p) => p.at).map((p) => [p.at[0], p.at[2]])];
    const lo = [0, 1].map((i) => Math.min(...pts.map((p) => p[i])) - 10);
    const hi = [0, 1].map((i) => Math.max(...pts.map((p) => p[i])) + 10);
    pieces[0].at = [(lo[0] + hi[0]) / 2, -0.5, (lo[1] + hi[1]) / 2];
    pieces[0].size = [hi[0] - lo[0], 1, hi[1] - lo[1]];
  }
  // each place foes come in: on its side of the place held, STAGE.inFar off, so the next wave is told from the side it is
  const held = Object.values(fields).find((v) => v && typeof v === 'object' && Array.isArray(v.at) && v.at.length === 2)?.at;
  for (const g of ins) {
    const dx = g.p.at[0] - (held?.[0] ?? 0); const dz = g.p.at[2] - (held?.[1] ?? 0); const d = Math.hypot(dx, dz) || 1;
    const q = placed(g.p, [0, 0, 0], ids); q.at = [mid[0] + (dx / d) * STAGE.inFar, 0, mid[1] + (dz / d) * STAGE.inFar]; delete q.ground;
    pieces.push(q);
    // the floor reaches it
    const f = pieces.find((x) => x.id === 'stage-floor');
    const lo = [Math.min(f.at[0] - f.size[0] / 2, q.at[0] - 4), Math.min(f.at[2] - f.size[2] / 2, q.at[2] - 4)];
    const hi = [Math.max(f.at[0] + f.size[0] / 2, q.at[0] + 4), Math.max(f.at[2] + f.size[2] / 2, q.at[2] + 4)];
    f.at = [(lo[0] + hi[0]) / 2, f.at[1], (lo[1] + hi[1]) / 2]; f.size = [hi[0] - lo[0], f.size[1], hi[1] - lo[1]];
  }
  // what the hero carries: what the things here use up, and what the part says
  const spec0 = {
    name: `stage-${part.id}`, title: `展台：${part.name}`, about: part.about,
    ...(kind === 'try' && camp.parts?.view ? { parts: { view: camp.parts.view } } : {}),
    spawn: [0, 0, -back], spawnYaw: 0, killY: -20, lit: true,
    foeKinds: ctx.foeKinds, items: ctx.items, loot: levels.flatMap((s) => s.loot || []), cards: camp.cards, sense: camp.sense,
    bodies: Object.keys(ctx.bodies).length ? ctx.bodies : camp.bodies, looks: camp.looks, tune: camp.tune, theme: camp.theme ? { ...camp.theme, weather: undefined } : undefined,
    ...moved, pieces, views,
    stage: { part: part.id, kind, live: !!show.live, untilDown: show.untilDown ?? !!show.live, routine: show.routine || null, hold: layout || Object.values(moved).some((v) => v?.at === mid) ? mid : null },
  };
  // at the hour the part is: its own (show.phase), or that of what it brought (waves held at night)
  const hour = show.phase || Object.values(moved).find((v) => v && typeof v === 'object' && v.phase)?.phase;
  if (hour) spec0.phase = hour;
  // watched, the foes stand and take it (combat.js still: they do not move or strike, they reel and get up again)
  if (kind === 'watch' && !show.live) {
    for (const p of pieces) if (p.kind === 'foe') spec0.foeKinds[p.type] = { ...(spec0.foeKinds[p.type] || { base: p.type }), still: true };
  }
  const bag = [...usedOf([{ spec: spec0 }])].filter((id) => ctx.items.some((i) => i.id === id)).map((item) => ({ item, n: 3 }));
  const carry = typeof show.bag === 'function' ? show.bag({ items: ctx.items, camp }) : null;
  if (carry?.items?.length) spec0.items = [...spec0.items, ...carry.items.filter((i) => !spec0.items.some((j) => j.id === i.id))];
  for (const x of carry?.bag || []) { const b = typeof x === 'string' ? { item: x, n: 1 } : x; if (!bag.some((y) => y.item === b.item)) bag.push(b); }
  spec0.start = { ...(show.start || {}), bag, ...(carry?.equip ? { equip: carry.equip } : {}) };
  if (show.give) spec0.give = [...new Set([...(spec0.give || []), ...show.give])];
  if (show.mode) spec0.modes = { start: show.mode }; // the way of playing it opens in (modes.js)
  if (kind !== 'try') { spec0.spawn = [0, 0, -back]; }
  if (layout) spec0.spawn = [mid[0], 0, mid[1] + 3];
  if (land) {
    pieces[0] = structuredClone(land);
    Object.assign(spec0, { spawn: [...here.spawn], spawnGround: here.spawnGround, spawnYaw: here.spawnYaw || 0 });
  }
  if (!exhibits.length && !Object.keys(fields).length) return { none: `这个游戏里没有「${part.name}」的东西`, part: part.id };
  // keys: the buttons (actions.js BUTTONS) the part is tried with, from its declaration (show.keys): the bar says them
  return { part: part.id, name: part.name, kind, kindName: STAGES[kind].name, about: STAGES[kind].about, spec: spec0, exhibits, more, keys: show.keys || [], ...(show.keyNames ? { keyNames: show.keyNames } : {}),
    ...(here ? { map: here.name, maps: maps.map((s) => ({ id: s.name, name: s.title || s.name })) } : {}) };
}

// ------------------------------------------------------------------ the director: a watched stage plays itself

/** What the fight's stage does at each foe, in order (combat.js's PART can say otherwise: show.routine). */
export const ROUTINE = [
  { name: '连点四下', attack: 'tap', n: 4, secs: 2 },
  { name: '按住再松手：收招', attack: 'hold', secs: 1.4, hold: 0.75 },
  { name: '翻滚', roll: true, secs: 0.9 },
  { name: '格挡', guard: true, secs: 1.0 },
];

/**
 * The hero's input on a watched stage, step by step: it goes up to each foe standing there and does the routine
 * at it, then back to the start, and again. step(dt, { feet, foes }) → { input, say } (say: what it is doing now,
 * once, when that starts). foes: [{ id, at, up, asleep? }] (up: standing, can be struck; asleep: not come yet, a wave).
 */
export function createDirector({ routine = ROUTINE, reach = 1.7, hold = null, untilDown = false } = {}) {
  const S = { step: -1, t: 0, target: null, done: new Set(), lap: 0 };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const near = (feet, foes) => foes.filter((f) => f.up && !S.done.has(f.id)).sort((a, b) => dist(a.at, feet) - dist(b.at, feet))[0] || null;
  return {
    get lap() { return S.lap; },
    step(dt, { feet, foes }) {
      let say = null;
      if (!S.target || !foes.some((f) => f.id === S.target.id && (f.up || S.step >= 0))) { // one reeling mid-routine is still the one
        S.target = near(feet, foes); S.step = -1; S.t = 0;
        if (!S.target) {
          // every one done: round again; none to go to yet (a wave not come): wait where the stage says
          const coming = foes.some((x) => x.asleep);
          if (S.done.size && !coming) { S.done.clear(); S.lap++; return { input: {}, say: null, again: true }; }
          if (hold) { const d = Math.hypot(hold[0] - feet[0], hold[1] - feet[2]); if (d > 1) return { input: { move: [(hold[0] - feet[0]) / d, (hold[1] - feet[2]) / d] }, say: null }; }
          return { input: {}, say: null };
        }
        say = `走到${S.target.name || '敌人'}面前`;
      }
      const f = foes.find((x) => x.id === S.target.id); S.target = f;
      const dx = f.at[0] - feet[0]; const dz = f.at[2] - feet[2]; const d = Math.hypot(dx, dz);
      if (S.step >= 0 && d > reach * 1.8 && !routine[S.step]?.back) { S.step = -1; S.t = 0; } // it moved off (one that fights back): after it
      if (S.step < 0) {
        // up to it (one that runs off is given up on after a while: the routine starts where the hero is)
        S.t += dt;
        if (d > reach && S.t < 8) return { input: { move: [dx / d, dz / d], walk: d < 3 }, say };
        S.step = 0; S.t = 0; say = routine[0].name;
      }
      const r = routine[S.step]; S.t += dt;
      const input = {};
      if (r.attack === 'tap') { const per = r.secs / r.n; input.attack = S.t < per * r.n && S.t % per < 0.1; }
      if (r.attack === 'hold') input.attack = S.t < r.hold;
      if (r.roll) input.roll = S.t < 0.1;
      if (r.guard) input.guard = true;
      if (r.back && d > 0.01) input.move = [-dx / d, -dz / d]; // away from it (to see what it does then)
      if (S.t >= r.secs) {
        S.step++; S.t = 0;
        if (S.step >= routine.length && untilDown && f.up) { S.step = 0; say = routine[0].name; } // one that fights back: until it is down
        else if (S.step >= routine.length) { S.done.add(f.id); S.target = null; S.step = -1; }
        else say = routine[S.step].name;
      }
      return { input, say };
    },
  };
}
