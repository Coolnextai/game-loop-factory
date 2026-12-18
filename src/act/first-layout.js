// One playable map, no catalogue lookup. Authors refer to roads and species by
// name. Stable, local identifiers are assigned once, before any version is saved.
import { COMPONENTS } from './config.js';
import { FIELD, onLand as inside } from './field-config.js';
import { MOVES } from './bodies.js';
import { fillTable } from './spawns.js';
import { FIRST_LEVEL } from './first-example.js';

export const TRIAL_NIGHTS = 10;
export const EAST_NORTH = 'east-north';
class LayoutError extends Error {}
const fail = (key, why) => { throw new LayoutError(`${key} ${why}`); };
const rule = (test, why) => (value, key) => { if (!test(value)) fail(key, why); };
const num = (min, max, int = false) => rule((v) => (int ? Number.isSafeInteger(v) : Number.isFinite(v)) && v >= min && v <= max,
  `要写 ${min} 到 ${max} 的${int ? '整数' : '数'}`);
const words = (max) => rule((s) => typeof s === 'string' && s.trim() === s && s.length > 0 && s.length <= max && !/[<>\x00-\x1f]/.test(s), `要写 1 到 ${max} 字的纯文本`);
const name = words(24);
const color = rule((v) => typeof v === 'string' && /^#[\da-f]{6}$/i.test(v), '用 # 加六位色值');
const flag = rule((v) => typeof v === 'boolean', '写 true 或 false');
const oneOf = (...names) => rule((v) => names.includes(v), '可用 ' + names.join('、'));
// A retry should be able to fix related mistakes together, e.g. a group
// at the wrong depth and three habitats missing their coordinates.
function validateEach(entries, validate) {
  const problems = [];
  for (const entry of entries) {
    try { validate(entry); } catch (e) {
      if (!(e instanceof LayoutError)) throw e;
      problems.push(e.message);
      if (problems.length >= 6) break;
    }
  }
  if (problems.length) throw new LayoutError(problems.join('；').slice(0, 460));
}
const list = (min, max, item) => (xs, key) => {
  if (!Array.isArray(xs) || xs.length < min || xs.length > max) fail(key, `要写 ${min} 到 ${max} 项`);
  validateEach(xs.keys(), (i) => item(xs[i], key + '[' + i + ']'));
};
const record = (required, optional = {}) => {
  const allowed = { ...required, ...optional };
  return (data, where) => {
    if (!data || typeof data !== 'object' || Array.isArray(data)) fail(where, '要写对象');
    const unknown = Object.keys(data).filter((k) => !Object.hasOwn(allowed, k));
    validateEach([...unknown, ...Object.keys(allowed)], (k) => {
      const key = where + '.' + k.slice(0, 48);
      if (!Object.hasOwn(allowed, k)) fail(key, '没有这个字段' + misplaced(data[k]));
      if (Object.hasOwn(data, k)) allowed[k](data[k], key);
      else if (Object.hasOwn(required, k)) fail(key, '没有写' + (allowed[k] === at ? '，需要 [x,z] 坐标' : ''));
    });
  };
};

// These are the same sliders and text fields an author can change after playing.
const fields = (id, keys) => {
  const c = COMPONENTS.find((x) => x.id === id);
  return keys.split(' ').map((k) => c.fields.find((f) => f.k === k));
};
const common = {
  pets: fields('pets', 'cost gift xpStep power advantage rest'),
  discovery: fields('pets', 'sight tracking welcome'),
  collection: fields('pets', 'goal'),
  wild: fields('wild', 'behave resting wildSpeed notice dazed'),
  species: fields('species', 'home element hp speed'),
  skill: fields('skill', 'name dmg every r color'),
  effects: fields('skill', 'cost beats splash pierce slow seconds'),
  harder: fields('harder', 'hp dmg more carry'),
  waves: fields('waves', 'gap gold'),
};
// Identity matters. A field called "speed" on a partner need not govern a wild animal.
export function firstUses(field) {
  return Object.keys(common).filter((group) => common[group].includes(field));
}
const flagOf = (group, field) => {
  const opts = group.find((f) => f.k === field).options;
  return (v) => opts.find((o) => o.id === v)?.value ?? v;
};
const asFlag = flagOf(common.effects, 'pierce');
const asResting = flagOf(common.wild, 'resting');
const pierce = (v, key) => flag(asFlag(v), key);
// Config groups are an internal index. Only expose paths accepted by firstMap.
const locations = [
  ['pets', [...common.pets, ...common.discovery]],
  ['pets', common.collection, '仅单玩捉宠'],
  ['partners[]', [...common.species, ...common.wild]],
  ['partners[].skills[]', [...common.skill, ...common.effects]],
  ['harder', common.harder],
  ['', common.waves, '仅有塔防时'],
];
function misplaced(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '';
  const keys = Object.keys(value);
  if (!keys.length) return '';
  const matches = locations.filter(([, fs]) => keys.every((k) => fs.some((f) => f.k === k)));
  if (matches.length !== 1) return '';
  const [path, , when] = matches[0];
  return `，${when || ''}直接写 ${keys.map((k) => path ? path + '.' + k : k).join('、')}，去掉外层分组`;
}
export function firstFieldWords() {
  const describe = (f) => {
    if (f.type === 'choice') return '(' + f.options.map((o) => (o.value ?? o.id) + '=' + o.name).join(' / ') + ')';
    return f.min == null ? '' : `(${f.min}~${f.max}${f.unit || ''})`;
  };
  return locations.map(([path, fs, when]) => (when ? when + '，' : '') + fs.map((f) =>
    `${path ? path + '.' : ''}${f.k}=${f.name}${describe(f)}`).join('，')).join('\n');
}
const validators = (fs) => Object.fromEntries(fs.map((f) => [f.k, f.type === 'number' ? num(f.min, f.max, f.int)
  : f.type === 'choice' ? oneOf(...f.options.flatMap((o) => o.value == null ? [o.id] : [o.id, o.value])) : f.type === 'color' ? color : words(f.max || 24)]));
const at = list(2, 2, num(-FIELD.max / 2, FIELD.max / 2));
const shape = oneOf('box', 'cyl', 'cone', 'ball');
const cost = num(1, 9999, true);
const dmg = num(0.1, 9999);
const limits = list(0, 12, words(180));
const animal = {
  name, move: oneOf(...Object.keys(MOVES)), shape, color, accent: color,
  foeHp: cost, worth: cost, plate: num(0, 99),
};
const partnerFields = {
  ...animal, at, ...validators(common.species),
  skills: list(2, 4, record(validators(common.skill), validators(common.effects))),
};
const partner = record(partnerFields, validators(common.wild));
export const firstAnimalKeys = (isPartner) => Object.keys(isPartner ? partnerFields : animal).join('、');
const defend = {
  guard: record({ name, at, hp: cost, shape, color }),
  roads: list(1, 4, record({ name, path: list(1, 7, at) })),
  posts: list(2, 10, record({ name, at })), free: flag,
  tower: record({ name, shape, color, cost, hp: cost, dmg, every: num(0.05, 60), r: num(0.1, 150),
    upgrade: record({ name, cost, dmg, pierce }) }),
  waves: list(1, 4, record({ budget: num(1, 12, true), kinds: list(1, 6, name), from: list(1, 4, name) })),
  ...validators(common.waves), harder: record(validators(common.harder)),
  growth: record({ heroHp: cost, towerDmg: cost, heroName: name, towerName: name, boon: name, boonCost: cost }),
};
const base = {
  title: words(36), startGold: num(0, 9999, true),
  terrain: record({ size: list(2, 2, num(FIELD.min, FIELD.max, true)), sky: color, tint: color, grass: color, rock: color, path: color,
    hills: list(0, 24, record({ at, size: list(2, 2, num(2, 72)), h: num(0.1, 15) })) }),
};
const playsOf = list(1, 2, oneOf('td', 'pets'));
function layout(data) {
  const plays = data?.plays === undefined ? ['td', 'pets'] : data.plays;
  playsOf(plays, 'map.plays');
  if (new Set(plays).size !== plays.length) fail('map.plays', '玩法重复');
  const td = plays.includes('td'); const pets = plays.includes('pets');
  const enemyList = list(1, 6, record(animal));
  record({
    ...base, ...(td ? defend : {}),
    ...(pets ? { partners: list(1, 6, partner), pets: record(validators(common.pets),
      { ...validators(common.discovery), ...(!td ? validators(common.collection) : {}) }) } : { enemies: enemyList }),
  }, {
    plays: playsOf, coordinates: oneOf(EAST_NORTH), spawn: at, partial: limits, cannot: limits,
    ...(td ? { wall: record({ name, color, cost, hp: cost, way: oneOf('chew', 'around') }) } : {}),
    ...(td && pets ? { enemies: enemyList } : {}),
  })(data, 'map');
  if (pets && !td && data.pets.goal > data.partners.length) fail('pets.goal', '目标种数不能超过 partners 的种数');
  return { plays, td, pets };
}

const xyz = ([x, z]) => [x, 0, z];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function byName(xs, prefix, field) {
  const ids = new Map();
  xs.forEach((o, i) => {
    if (ids.has(o.name)) fail(field, '名字重复了 ' + o.name);
    ids.set(o.name, prefix + (i + 1));
  });
  return (key) => ids.get(key) || fail(field, '找不到 ' + key);
}
// A missing species can break both a skill and several waves. Return the related errors together.
function checkReferences({ partners = [], enemies = [], waves = [], roads = [], terrain, harder, coordinates }) {
  const problems = [];
  function check(field, refs, source, choices) {
    const missing = [...new Set(refs)].filter((value) => !choices.includes(value));
    if (missing.length) problems.push(`${field} 找不到 ${missing.join('、')}，可用 ${source} 中的 ${choices.join('、')}`);
  }
  check('waves[].kinds', waves.flatMap((w) => w.kinds), enemies.length ? 'enemies[].name 或 partners[].name' : 'partners[].name', [...partners, ...enemies].map((p) => p.name));
  check('waves[].from', waves.flatMap((w) => w.from), 'roads[].name', roads.map((r) => r.name));
  const canSpawn = !problems.length;
  const beats = partners.flatMap((p) => p.skills.map((s) => s.beats)).filter((v) => v && v !== '无');
  check('partners[].skills[].beats', beats, 'partners[].element', partners.map((p) => p.element));
  // First maps have unit-cost enemies. Use the director with the real names and a
  // zero origin to measure the widest row on each road, including asymmetric rows.
  if (canSpawn && waves.length) {
    const mouths = roads.map((r) => ({ id: r.name, at: [0, 0, 0] }));
    const row = fillTable(waves, mouths, () => null, undefined, { more: 1 + (TRIAL_NIGHTS - 1) * harder.more });
    const edge = terrain.size[0] / 2 - 1;
    roads.forEach(({ name, path }, i) => {
      // The first off-centre arrival is always on the same side in the
      // runtime. The two endpoint margins need not be equal.
      const offsets = row.filter((f) => f.from === name).map((f) => firstX(f.at[0], coordinates));
      const min = +(-edge - Math.min(0, ...offsets)).toFixed(6);
      const max = +(edge - Math.max(0, ...offsets)).toFixed(6);
      const x = path[0][0];
      if (x >= min && x <= max) return;
      const fix = min > max ? '这排比地图宽，请分路或加宽地图' : `入口 x=${x}，请改到 [${min}, ${max}] 内`;
      problems.push(`roads[${i}].path[0] ${name} 第${TRIAL_NIGHTS}夜展开后越界，${fix}`);
    });
  }
  if (problems.length) throw new Error(problems.join('；'));
}
function skill(s, i, p) {
  const { slow, seconds, splash, beats, ...base } = s;
  if (s.pierce != null) base.pierce = asFlag(s.pierce);
  const key = `partners.${p.name}.skills[${i}]`;
  if (!!i !== !!s.cost) fail(key + '.cost', '首招免费省略 cost，其他招必须有学习费用');
  if (seconds && !slow) fail(key + '.seconds', '只有写了减速幅度 slow 才需要持续时间');
  return { ...base, id: 'move' + (i + 1), ...(beats && beats !== '无' ? { beats } : {}), ...(splash ? { splash } : {}),
    ...(slow ? { slow: { by: 1 - slow / 100, secs: seconds || 2 } } : {}) };
}
function part(shape, size, at, color, more = {}) { return { shape, size, at, color, ...more }; }
function solid({ shape, color }, w, h, y) {
  return part(shape, shape === 'ball' ? [w] : shape === 'box' ? [w, h, w] : [w, h], [0, y, 0], color);
}
function body(p) {
  const { name, move, accent, color } = p;
  const parts = [solid(p, 0.88, 0.78, 0.53), part('ball', [0.67], [0, 0.48, 0.21], '#ffedd0')];
  for (const d of [-1, 1]) {
    parts.push(part('ball', [0.135], [d * 0.146, 0.53, 0.513], '#202032'),
      part('ball', [0.052], [d * 0.132, 0.556, 0.565], '#fffdf1'));
    if (move === 'fly') {
      parts.push(part('box', [0.82, 0.13, 0.52], [d * 0.31, 0.56, 0], accent, { role: 'wing', off: [d * 0.35, 0, 0] }),
        part('cone', [0.31, 0.78], [d * 0.17, 0.57, -0.5], color, { turn: [-102, 0, 0] }));
    } else if (move === 'scuttle') {
      for (const z of [-0.32, 0, 0.32]) parts.push(part('box', [0.14, 0.55, 0.14], [d * 0.49, 0.26, z], accent, { role: 'leg', turn: [0, 0, d * 22] }));
    } else {
      parts.push(part('cone', [0.28, 0.46], [d * 0.24, 0.96, 0], accent, { turn: [0, 0, -d * 26] }),
        part('ball', [0.33], [d * 0.39, 0.54, 0], accent));
    }
  }
  return { name, move, frame: 'made', ...(move === 'fly' ? { hover: 0.52 } : {}), parts, collider: { radius: 0.4, height: 1.15, crouch: 1.1 } };
}
function structures({ guard: g, tower: t, wall, free }, lanes) {
  const guard = { name: g.name, at: g.at, hp: g.hp, r: 2.2, parts: [
    part('cyl', [2.9, 0.4], [0, 0.2, 0], '#615360'), part('cyl', [2.35, 0.34], [0, 0.56, 0], g.color),
    solid(g, 2.15, 2.15, 1.8), part('ball', [0.7], [0, 3, 0], '#fff2a8', { role: 'flame' }),
    ...[-1, 1].map((d) => part('box', [0.29, 3.5, 0.4], [1.32 * d, 1.75, 0], '#654041')),
    part('box', [3.42, 0.34, 0.6], [0, 3.55, 0], g.color),
  ] };
  const u = t.upgrade;
  const builds = [{ id: 'turret', name: t.name, cost: t.cost, hp: t.hp,
    about: `每 ${t.every} 秒射击一次，能升为${u.name}`, shoots: { dmg: t.dmg, every: t.every, r: t.r },
    upgrades: [{ name: u.name, cost: u.cost, shoots: { dmg: u.dmg, pierce: asFlag(u.pierce) } }],
    parts: [part('cyl', [1.35, 0.42], [0, 0.21, 0], '#705567'), solid(t, 1.15, 1.18, 0.97),
      part('ball', [0.68], [0, 1.56, 0], '#ffdf82'), part('box', [0.35, 0.34, 1.18], [0, 1.55, 0], t.color, { role: 'aim', off: [0, 0, 0.45] })] }];
  if (wall) builds.push({ id: 'barricade', name: wall.name, cost: wall.cost, hp: wall.hp, way: wall.way, blocks: 0.82,
    about: wall.way === 'around' ? '让来敌绕路，不能封死通路' : '挡住来敌，能被咬坏',
    parts: [part('box', [1.72, 0.68, 0.38], [0, 0.62, 0], wall.color),
      ...[-0.62, 0, 0.62].map((x) => part('cone', [0.32, 1.5], [x, 0.75, 0], wall.color))] });
  return { guard, lanes, free, builds };
}
function grow(g) {
  return {
    hero: { xp: [8, 20, 45, 85, 150, 260], per: { fight: { dmgMul: 'x1.1', hpMax: '+2' } }, share: 0.5 },
    boons: [{ id: 'boost', name: g.boon, cost: g.boonCost, fight: { dmgMul: 'x1.2' }, max: 4 }],
    points: { base: 1, held: 1 },
    tree: [{ id: 'forge', name: g.towerName, cost: 2, about: `塔每击多 ${g.towerDmg} 点伤害`, builds: { turret: { shoots: { dmg: '+' + g.towerDmg } } } },
      { id: 'heart', name: g.heroName, cost: 1, about: `生命上限多 ${g.heroHp} 点`, hero: { fight: { hpMax: '+' + g.heroHp } } }],
  };
}

// New drafts can use the compass a player sees. The runtime and older
// drafts put east on negative X. This reflection works in both directions.
export const firstX = (x, coordinates) => coordinates === EAST_NORTH && x ? -x : x;
export function switchFirstAxes(draft) {
  const d = structuredClone(draft);
  const points = new Set([d.spawn, d.guard?.at, ...d.terrain.hills.map((h) => h.at),
    ...(d.posts || []).map((p) => p.at), ...(d.partners || []).map((p) => p.at),
    ...(d.roads || []).flatMap((r) => r.path)]);
  for (const a of points) if (a) a[0] = firstX(a[0], EAST_NORTH);
  if (d.coordinates === EAST_NORTH) delete d.coordinates;
  else d.coordinates = EAST_NORTH;
  return d;
}

export function firstMap(draft) {
  const { plays, td, pets } = layout(draft);
  const data = draft.coordinates === EAST_NORTH ? switchFirstAxes(draft) : draft;
  const { terrain: t, guard: g, roads = [], partners = [], enemies = [], posts = [] } = data;
  const species = byName([...partners, ...enemies], 'kind', enemies.length ? 'partners/enemies' : 'partners');
  const lane = byName(roads, 'road', 'roads');
  const post = byName(posts, 'post', 'posts');
  checkReferences(draft);
  const onLand = (a, key) => {
    if (!inside(t.size, a)) fail(key, `坐标 [${firstX(a[0], draft.coordinates)},${a[1]}] 要在地图 ${t.size.join('×')} 内，离边缘至少 1 米`);
    return a;
  };
  if (g) onLand(g.at, 'guard.at');
  const features = t.hills.map((h) => ({ ...h, type: 'plateau', edge: 3 }));
  const pieces = [{ kind: 'terrain', id: 'field', at: [0, 0, 0], size: t.size, cell: 1, base: 0, features }];
  const lanes = roads.map((r) => {
    const path = r.path.map((a) => onLand(a, 'roads.' + r.name + '.path'));
    if (dist(path[0], g.at) < 8) fail(r.name, '进攻起点离守点至少 8 米');
    if (dist(path.at(-1), g.at) > 0.01) path.push(g.at);
    for (let i = 1; i < path.length; i++) {
      if (dist(path[i - 1], path[i]) < 0.01) fail(r.name + '.path', '相邻路点重复');
      features.push({ type: 'road', from: path[i - 1], to: path[i], w: 3.6, edge: 1.5 });
    }
    const id = lane(r.name);
    pieces.push({ kind: 'spawner', id: 'gate-' + id, name: r.name, lane: id, at: xyz(path[0]), ground: true });
    return { id, name: r.name, path };
  });
  for (const [i, p] of posts.entries()) {
    if (dist(p.at, g.at) < 3 || posts.slice(0, i).some((q) => dist(p.at, q.at) < 2)) fail('posts.' + p.name, '离守点至少 3 米，布防位之间至少 2 米');
    pieces.push({ kind: 'post', id: post(p.name), name: p.name, at: xyz(onLand(p.at, 'posts.' + p.name + '.at')), ground: true });
  }
  const kinds = {}; const bodies = {}; const foeKinds = {};
  for (const [i, p] of [...partners, ...enemies].entries()) {
    const type = species(p.name);
    const wild = i < partners.length;
    if (wild) {
      if (partners.slice(0, i).some((q) => dist(q.at, p.at) < 3)) fail('partners.' + p.name, '不同栖息地要分开至少 3 米');
      const local = Object.fromEntries(common.wild.filter((f) => p[f.k] != null).map(({ k }) => [k, p[k]]));
      const resting = p.resting == null ? i === 0 && !data.spawn : asResting(p.resting);
      pieces.push({ kind: 'foe', id: 'wild-' + type, type, at: xyz(onLand(p.at, 'partners.' + p.name + '.at')), ground: true,
        pet: true, ...local, resting, yaw: 180 });
    }
    bodies[type] = body(p);
    foeKinds[type] = { name: p.name, base: 'dog', body: type, hp: p.foeHp, notice: 3, speed: 4, gnaw: 2, worth: p.worth,
      plate: p.plate, dazed: 9, flies: p.move === 'fly', look: { color: p.color } };
    if (wild) kinds[type] = { home: p.home, element: p.element, hp: p.hp, speed: p.speed, skills: p.skills.map((s, i) => skill(s, i, p)) };
  }
  const first = partners[0];
  const [x, z] = (first || g).at;
  // Old works put a sleeping starter just off the camera axis.
  const side = g && x < g.at[0] ? -1 : 1;
  const spawn = xyz(onLand(data.spawn || (first ? [x + side * 1.05, z - 1.24] : [x, z + (z > 0 ? -4 : 4)]),
    data.spawn ? 'spawn' : first ? 'partners[0].at 出发点' : 'guard.at 出发点'));
  const table = data.waves?.map((w) => ({ budget: w.budget, kinds: w.kinds.map(species), from: w.from.map((n) => 'gate-' + lane(n)) }));
  const where = data.spawn ? '出发点' : first?.home || g.name;
  const intro = pets ? (data.spawn ? '按图鉴线索寻找伙伴' : '在' + first.home + '捉' + first.name) : '';
  const about = [intro, td && '沿路布防，守住' + g.name, !td && '培养或学招'].filter(Boolean).join('，') + '。';
  return {
    name: FIRST_LEVEL, title: data.title, camp: true, chat: 'model', keep: true, plays: [...plays], modes: { start: 'body' },
    about, spawn, spawnGround: true, spawnYaw: 0, killY: -20, views: { start: { at: [...spawn], name: where, yaw: 0, ground: true } },
    theme: { sky: t.sky, tint: t.tint, colors: { grass: t.grass, sand: t.grass, rock: t.rock, path: t.path } },
    start: { gold: data.startGold }, items: [], bodies, foeKinds,
    ...(pets ? { pets: { ...(data.plays ? { tracking: 'habitat', welcome: 'choose' } : {}), ...data.pets, kinds } } : {}), pieces,
    ...(td ? { line: structures(data, lanes),
      waves: { at: g.at, r: 24, manual: true, gap: data.gap, gold: data.gold, name: g.name, flag: 'held:' + FIRST_LEVEL, table },
      harder: { ...data.harder, notice: 0 }, grow: grow(data.growth) } : {}),
    progression: [...(pets ? ['pets'] : []), ...(td ? ['harder', 'upgrades', 'hero', 'boons', 'tree'] : [])],
  };
}
