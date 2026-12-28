// The whitebox standard (样板关 SQ.7, docs/22 "白模的基本原则"): every thing that stands in a level
// is a kind in this one catalogue, and every kind keeps the same contract, so that a level is easy to
// read and debug now and easy to dress with real models later — by data alone.
//
//   size      [w, h, d] in metres, the thing's true size (a door 2 m high, a barrel 1 m)
//   pivot     the middle of its footprint, on the ground; it faces local +z; yaw turns it about its pivot
//   parts     what stands there now: plain boxes and cylinders at true size, each with
//               fn       what it means in play, which alone picks its colour (FN, the legend below)
//               collide  false: a volume drawn but walked through (a bush, a sail, a canopy of leaves)
//   tags      what it is for, read by the systems: hide (crouch in it: unseen), cover (crouch behind it),
//             hook (the rope holds), high (a place to look down from), act (something to do there),
//             light, loud (a loud floor), ambient (life: moves, makes a sound, no play)
//   sockets   named points (local, from the pivot): hook, sit, work (where a person stands to work),
//             hide, door, light, smoke, perch … what people, the hook and the senses use
//   asset     a model file for the kind, from the asset list (assets/manifest.json), never from code:
//             the view fits it to the kind's size and pivot and hides the parts; the colliders, the
//             tags and the sockets stay as they were, so the game plays the same with or without it
//
// A generated game uses this same catalogue (specgen, chat edits): its new things carry the contract.
// Pure data and pure functions; no three.js.
import { DEG } from './angles.js';

/** The legend: what a colour means in play (the only thing a colour says in a whitebox). */
export const FN = {
  floor: { color: '#dcdfe2', name: '地面、能走' },
  wall: { color: '#c3c8ce', name: '墙、挡路' },
  roof: { color: '#aeb4bb', name: '屋顶、能站' },
  climb: { color: '#d8c39a', name: '能爬' },
  nohook: { color: '#737c86', name: '钩不住' },
  cover: { color: '#9ca6b1', name: '矮掩体：蹲在后面挡视线' },
  hide: { color: '#7fb27a', name: '能藏：蹲进去看不见' },
  foliage: { color: '#a8c29f', name: '树冠：能钩、能站高处' },
  wood: { color: '#c7ae86', name: '木板地：踩上去响' },
  act: { color: '#5fb8c2', name: '能互动' },
  light: { color: '#f2d36b', name: '灯：照亮一圈' },
  ghost: { color: '#ffffff', name: '只占地方不挡路（布、帆、旗）' },
};

const box = (name, at, size, fn, extra = {}) => ({ name, shape: 'box', at, size, fn, ...extra });
const cyl = (name, at, r, h, fn, extra = {}) => ({ name, shape: 'cyl', at, r, h, fn, ...extra });

/**
 * A tree's solid crown, for every drawing: [from, to] in parts of its height, and the radius in parts of its
 * width. Models are eased into this outline (crown.js); the outline never follows a model.
 */
export const CROWN = [[0.42, 0.82, 0.47], [0.82, 1, 0.3]];

/**
 * The catalogue. size: the default [w, h, d]; build(s, p): the parts for the size s ([w, h, d]) and the
 * piece p; sockets(s, p): its named points; sizeOf(p): the size from a piece's own words (h, size, n).
 */
export const PROPS = {
  tree: {
    name: '树', size: [3.4, 6, 3.4], tags: ['hook', 'high'],
    sizeOf: (p) => (p.h ? [3.4 * p.h / 6, p.h, 3.4 * p.h / 6] : null),
    // a trunk you bump into, and a round crown with a narrower top: the rope holds it, you can stand on it up high
    build: ([w, h]) => [cyl('trunk', [0, -0.3, 0], 0.22, h * 0.45 + 0.3, 'wall'),
      ...CROWN.map(([a, b, r], i) => cyl(i ? 'canopy-top' : 'canopy', [0, h * a, 0], w * r, h * (b - a), 'foliage'))],
    sockets: ([, h]) => ({ hook: [0, h, 0], perch: [0, h, 0] }),
  },
  rock: {
    name: '石头', size: [2.5, 1.75, 2], tags: ['cover'],
    sizeOf: (p) => (typeof p.size === 'number' ? [p.size, p.size * 0.7, p.size * 0.8] : null),
    build: ([w, h, d]) => [box('rock', [0, -0.5, 0], [w, h + 0.5, d], h < 1.3 ? 'cover' : 'wall')],
  },
  crates: {
    name: '木箱', size: [2.4, 2.4, 1.2], tags: ['cover'],
    // n crates of 1.2 m: two on the ground, the third on top, then the next row
    build: (s, p) => Array.from({ length: p.n || 3 }, (_, i) => box(`c${i}`, [(i % 2) * 1.3 - 0.6, i % 4 >= 2 ? 1.2 : 0, Math.floor(i / 4) * 1.3], [1.2, 1.2, 1.2], 'cover')),
  },
  barrel: {
    name: '木桶', size: [0.7, 1, 0.7], tags: ['cover'],
    build: ([w, h]) => [cyl('barrel', [0, 0, 0], w / 2, h, 'cover')],
  },
  barrels: {
    name: '一堆木桶', size: [2.2, 1, 1.6], tags: ['cover', 'hide'],
    // three in a triangle; the gap behind them is a place to crouch out of sight
    build: () => [cyl('b0', [-0.7, 0, -0.35], 0.35, 1, 'cover'), cyl('b1', [0.7, 0, -0.35], 0.35, 1, 'cover'), cyl('b2', [0, 0, 0.45], 0.35, 1, 'cover')],
    sockets: () => ({ hide: [0, 0, -1.1] }),
  },
  bush: {
    name: '草丛', size: [2.2, 1.1, 2.2], tags: ['hide'],
    build: ([w, h, d]) => [box('bush', [0, 0, 0], [w, h, d], 'hide', { collide: false })],
    sockets: () => ({ hide: [0, 0, 0] }),
  },
  hay: {
    name: '干草堆', size: [2.4, 1.4, 1.8], tags: ['hide'],
    build: ([w, h, d]) => [box('hay', [0, 0, 0], [w, h, d], 'hide', { collide: false })],
    sockets: () => ({ hide: [0, 0, 0] }),
  },
  bench: {
    name: '长凳', size: [2, 0.45, 0.5], tags: ['act'],
    build: ([w, h, d]) => [box('seat', [0, 0, 0], [w, h, d], 'act')],
    sockets: ([, h]) => ({ sit: [0, h, 0], sit2: [0.6, h, 0] }),
  },
  table: {
    name: '桌子', size: [1.6, 0.8, 1], tags: ['act'],
    build: ([w, h, d]) => [box('table', [0, 0, 0], [w, h, d], 'act')],
    sockets: ([, , d]) => ({ work: [0, 0, -d / 2 - 0.5] }),
  },
  stall: {
    name: '摊子', size: [3.4, 2.75, 2], tags: ['act'],
    build: () => [box('table', [0, 0, 0], [3, 1, 1.2], 'act'), cyl('post-a', [-1.4, 0, 0.8], 0.08, 2.6, 'nohook'), cyl('post-b', [1.4, 0, 0.8], 0.08, 2.6, 'nohook'),
      box('awning', [0, 2.6, 0.3], [3.4, 0.15, 2], 'nohook')],
    sockets: () => ({ work: [0, 0, 1.2] }),
  },
  fence: {
    name: '矮栅栏', size: [4, 1, 0.15], tags: ['cover'],
    sizeOf: (p) => (p.len ? [p.len, 1, 0.15] : null),
    build: ([w, h, d]) => [box('fence', [0, 0, 0], [w, h, d], 'cover')],
  },
  cart: {
    name: '推车', size: [1.6, 1.2, 2.6], tags: ['cover'],
    build: ([w, h, d]) => [box('bed', [0, 0.4, 0], [w, h - 0.4, d], 'cover'), cyl('wheel-a', [-w / 2 - 0.1, 0, 0], 0.4, 0.8, 'cover', { collide: false }), cyl('wheel-b', [w / 2 + 0.1, 0, 0], 0.4, 0.8, 'cover', { collide: false })],
  },
  well: {
    name: '水井', size: [3, 2.8, 2.6], tags: ['act'],
    build: () => [cyl('ring', [0, 0, 0], 1.3, 1, 'act'), cyl('post-a', [-1.1, 0, 0], 0.09, 2.6, 'nohook'), cyl('post-b', [1.1, 0, 0], 0.09, 2.6, 'nohook'), box('roof', [0, 2.6, 0], [3, 0.2, 1.6], 'roof')],
    sockets: () => ({ work: [0, 0, -1.8] }),
  },
  nets: {
    name: '晒网架', size: [4, 2, 0.3], tags: ['ambient'],
    build: ([w, h]) => [cyl('post-a', [-w / 2, 0, 0], 0.08, h, 'nohook'), cyl('post-b', [w / 2, 0, 0], 0.08, h, 'nohook'), box('net', [0, 0.3, 0], [w, h - 0.4, 0.05], 'ghost', { collide: false })],
    sockets: ([w]) => ({ work: [0, 0, -0.9] }),
  },
  laundry: {
    name: '晾衣绳', size: [5, 2.2, 0.3], tags: ['ambient'],
    build: ([w, h]) => [cyl('post-a', [-w / 2, 0, 0], 0.07, h, 'nohook'), cyl('post-b', [w / 2, 0, 0], 0.07, h, 'nohook'),
      ...[-1.5, 0, 1.5].map((x, i) => box(`cloth${i}`, [x, h - 1.1, 0], [1, 1, 0.04], 'ghost', { collide: false, sway: true }))],
  },
  rowboat: {
    name: '小船（搁浅）', size: [1.8, 0.8, 4.2], tags: ['cover'],
    build: ([w, h, d]) => [box('hull', [0, 0, 0], [w, h, d], 'wood')],
  },
  flag: {
    name: '旗子', size: [1.6, 5, 0.2], tags: ['ambient'],
    build: ([w, h]) => [cyl('pole', [0, 0, 0], 0.06, h, 'nohook'), box('cloth', [w / 2 + 0.05, h - 1.1, 0], [w, 1, 0.04], 'ghost', { collide: false, sway: true })],
  },
  lantern: {
    name: '路灯', size: [0.4, 2.9, 0.4], tags: ['light'],
    build: () => [cyl('post', [0, 0, 0], 0.1, 2.4, 'nohook'), box('lamp', [0, 2.4, 0], [0.4, 0.5, 0.4], 'light', { nohook: true })],
    sockets: () => ({ light: [0, 2.6, 0] }),
    lamp: (p) => ({ at: [0, 2.6, 0], r: p.r || 9 }),
  },
  fire: {
    name: '篝火', size: [1.2, 0.4, 1.2], tags: ['light', 'act'],
    build: ([w, h, d]) => [box('logs', [0, 0, 0], [w, h, d], 'light', { nohook: true })],
    sockets: () => ({ light: [0, 1, 0], sit: [0, 0, -1.6], sit2: [1.5, 0, 0.4], smoke: [0, 0.5, 0] }),
    lamp: (p) => ({ at: [0, 1, 0], r: p.r || 11 }),
  },
  gulls: {
    name: '海鸥', size: [1, 0.3, 1], tags: ['ambient'],
    // no parts: birds sit on the spot and take off when someone runs at them (mods/life.js)
    build: () => [],
    sockets: () => ({ perch: [0, 0, 0] }),
  },
};

export const isProp = (kind) => Object.hasOwn(PROPS, kind);

const turn = (x, z, yaw) => { const c = Math.cos(yaw); const s = Math.sin(yaw); return [x * c + z * s, -x * s + z * c]; };

/**
 * A prop piece of a level as level pieces (box, cyl: each with fn and prop; collide false for a volume),
 * its lamps, and the instance: { id, kind, at, yaw (deg), size, tags, sockets (world points), parts (ids) }.
 * ground(x, z): the terrain's height under a point (or null).
 */
export function propParts(p, ground = () => 0) {
  const def = PROPS[p.kind];
  if (!def) throw new Error(`unknown prop ${p.kind}`);
  const size = (Array.isArray(p.size) && p.size.length === 3 ? p.size : null) || def.sizeOf?.(p) || def.size;
  const yawD = p.yaw || 0; const yaw = yawD * DEG; const o = p.at || [0, 0, 0];
  const id = p.id || `${p.kind}${Math.round(o[0])}_${Math.round(o[2])}`;
  const base = o[1] + (ground(o[0], o[2]) ?? 0);
  const world = ([x, y, z]) => { const [rx, rz] = turn(x, z, yaw); return [o[0] + rx, base + y, o[2] + rz]; };
  const keep = { ...(p.show ? { show: p.show } : {}), ...(p.phase ? { phase: p.phase } : {}) };
  const pieces = def.build(size, p).map((q) => {
    const piece = q.shape === 'box'
      ? { kind: 'box', id: `${id}-${q.name}`, at: world(q.at), size: q.size, yaw: yawD }
      : { kind: 'cyl', id: `${id}-${q.name}`, at: world(q.at), r: q.r, h: q.h };
    return { ...piece, fn: q.fn, prop: id, ...(q.collide === false ? { collide: false } : {}), ...(q.fn === 'nohook' || q.nohook ? { nohook: true } : {}),
      ...(q.fn === 'wood' ? { surface: 'wood' } : {}), ...(q.sway ? { sway: true } : {}), ...keep };
  });
  const sockets = Object.fromEntries(Object.entries(def.sockets?.(size, p) || {}).map(([k, v]) => [k, world(v)]));
  const lamp = def.lamp?.(p);
  const lamps = lamp ? [{ at: world(lamp.at), r: lamp.r, ...keep }] : [];
  const prop = { id, kind: p.kind, name: p.name || def.name, at: [o[0], base, o[2]], yaw: yawD, size, tags: [...def.tags, ...(p.tags || [])], sockets, parts: pieces.map((q) => q.id), ...keep };
  return { pieces, lamps, prop };
}

/** Where a model goes for a prop: the asset list's entry for its kind, fitted to the prop's size and pivot. */
export function assetFor(manifest, prop) {
  const a = manifest?.[prop.kind];
  if (!a?.model) return null;
  return { model: a.model, size: prop.size, at: prop.at, yaw: prop.yaw + (a.yaw || 0), fit: a.fit || 'box' };
}

/**
 * How to scale a model whose bounds are { min, max } (its own units) to a prop's size: fit 'box' stretches
 * each axis to the size, 'height' keeps its shape and matches the height. The model's footprint middle
 * goes on the pivot, its lowest point on the ground. Returns { scale: [x, y, z], offset: [x, y, z] }
 * (offset: added after scaling, in the prop's own frame).
 */
export function fitModel(bounds, size, fit = 'box') {
  const ext = [0, 1, 2].map((i) => Math.max(1e-6, bounds.max[i] - bounds.min[i]));
  const want = [size[0], size[1], size[2]];
  const k = want[1] / ext[1];
  const scale = fit === 'height' ? [k, k, k] : [want[0] / ext[0], want[1] / ext[1], want[2] / ext[2]];
  const offset = [-(bounds.min[0] + ext[0] / 2) * scale[0], -bounds.min[1] * scale[1], -(bounds.min[2] + ext[2] / 2) * scale[2]];
  return { scale, offset };
}

/**
 * What a foot is on, for its sound (sense.js SENSE.surface): a piece's own surface (wood: a pier, a deck,
 * a floor upstairs), else the terrain's look at that point (sand by the sea, grass inland, stone on a paved
 * place or bare rock), shallow when the water is up to the ankles, stone for anything else built.
 */
export function surfaceAt(level, p, hit) {
  if (level?.waters?.length) {
    for (const w of level.waters) {
      if (p[0] < w.min[0] || p[0] > w.max[0] || p[2] < w.min[2] || p[2] > w.max[2]) continue;
      const depth = w.max[1] - p[1];
      if (depth > 0.05 && depth < 0.9) return 'shallow';
    }
  }
  if (hit?.surface) return hit.surface;
  if (hit && hit.tag !== 'ground') return 'stone';
  const t = level?.terrains?.[0];
  if (!t) return 'stone';
  const pt = t.paintAt?.(p[0], p[2]);
  if (pt && pt.stone > 0.5) return 'stone';
  if (pt && pt.path > 0.5) return 'path';
  const up = hit?.normal?.[1] ?? 1;
  if (up < 0.75) return 'stone';
  return p[1] < 1.0 ? 'sand' : 'grass';
}
