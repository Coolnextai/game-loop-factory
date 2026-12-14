// 燎原 (Prairie Fire): the example game of the openworld family.
// A dry island of grass and thorn, about a kilometre across. Fire is the only
// tool, and it does not wait for you: it runs downwind, faster in a strong
// wind; what burns turns to ash and grows back in two and a half minutes. The
// heat over a fire lifts a gliding cloak, so every fire is also a ladder.
// Herds of broomhorns flee fire and trample the thorn they run through; ash
// hyenas hunt the herds and stalk you, but will not come near a flame; ember
// finches flock to every fire. A dry storm every few minutes throws lightning
// into the grass. The day turns the wind around.
//
// There is no list of tasks. The island is full of places (herders' camps,
// fire-watch stones, ember wells, burned hamlets) whose carved stones teach
// the island's rules; feathers and fire jars found there make the cloak and
// the ember pouch better. Far to the north, on a mesa you see from the start,
// an old brazier waits to be lit: three grass terraces lead up to it, one
// updraft at a time, or the ember well at its foot does it in one breath.
//
// The player has a body (the engine's hero kit, contract openworld/2): runs,
// sprints, climbs (not the hot black basalt), swims, rolls, guards, swings a
// herder's staff or whatever is found. Ash raiders squat in the burned
// hamlets with bone knives and slings; fire hurts them as it hurts you.
// Verbs: jump / glide (a), strike a fire (b), beat (the attack: every swing
// beats out flames), take / read (use).
import * as E from './engine/index.js';

export const meta = {
  id: 'prairie-fire',
  contract: 'openworld/2',
  engine: '0.4.6',
  hero: true,
  tickRate: E.TICK_RATE,
  verbs: ['glide', 'strike', 'beat', 'take'],
  controls: { a: '跳 / 按住滑翔', b: '点火' },
  heroVerbs: { atk: 'beat', use: 'take' },
  maxTicks: E.TICK_RATE * 60 * 60,
};

// Named states of the world for the tests and the movement probe (none changes how the player moves).
export const phases = [
  { id: 'night', name: '夜', recurs: true },
  { id: 'storm', name: '干雷暴', recurs: true },
];

export function setPhase(state, id) {
  const c = state.cfg;
  if (id === 'night') state.tick = Math.ceil(state.tick / (c.dayTicks)) * c.dayTicks + Math.round(c.dayTicks * 0.75);
  if (id === 'storm') { state.storm = { phase: 'strike', t: c.stormLen, next: 0, strikes: 0 }; }
  return state;
}

const T = E.TICK_RATE;

// things to carry: what the herders, the raiders and the burned hamlets leave
const ITEMS = {
  staff: { id: 'staff', name: '牧杖', kind: 'weapon', type: 'staff', dmg: 1.5, reach: 2.4, color: '#8a6a43', text: '赶牛的长杖，扑火也用它' },
  knife: { id: 'knife', name: '骨刀', kind: 'weapon', type: 'blade', dmg: 2, color: '#e8e0cc', text: '焦匪的刀，快' },
  fork: { id: 'fork', name: '牧叉', kind: 'weapon', type: 'spear', dmg: 2, color: '#b8b2a0', text: '远一步就是安全一步' },
  maul: { id: 'maul', name: '黑石槌', kind: 'weapon', type: 'heavy', dmg: 4, color: '#4b4a52', text: '慢，但一下就让人站不稳' },
  sling: { id: 'sling', name: '投石索', kind: 'weapon', type: 'bow', dmg: 2, color: '#7a5a3a', text: '远处的灰鬣也够得着' },
  hide: { id: 'hide', name: '牛皮甲', kind: 'armor', def: 0.25, color: '#8f6a45', text: '挡掉四分之一的伤' },
  pelt: { id: 'pelt', name: '灰鬣皮披', kind: 'armor', def: 0.15, color: '#6b6f78', mods: { speed: 0.08 }, text: '轻，跑得快一些' },
  flint: { id: 'flint', name: '火石坠', kind: 'charm', color: '#ff9f1c', mods: { stamina: 40 }, text: '贴着胸口发热，气更长' },
  root: { id: 'root', name: '烤块根', kind: 'food', heal: 2, color: '#c58b4a' },
};
const RAIDERS = [
  { type: 'skirmisher', name: '焦匪', kind: 'raider', color: '#5a4636', hp: 4, drops: [{ item: ITEMS.root, chance: 0.6 }, { item: ITEMS.knife, chance: 0.25 }, { item: ITEMS.hide, chance: 0.15 }] },
  { type: 'archer', name: '焦匪投手', kind: 'raider', color: '#6a5040', hp: 3, weapon: 'bow', drops: [{ item: ITEMS.root, chance: 0.5 }, { item: ITEMS.sling, chance: 0.35 }] },
  { type: 'brute', name: '焦匪头子', kind: 'raider', color: '#3e3129', hp: 7, dmg: 1.5, drops: [{ item: ITEMS.maul, chance: 1 }, { item: ITEMS.flint, chance: 0.5 }, { item: ITEMS.root, chance: 1 }] },
];
const num = (p, k, d) => (Number.isFinite(p?.[k]) ? p[k] : d);
const BURNABLE = new Set(['grass', 'scrub']);
const NEAR = 220; // things farther from the player than this are reported to no one and mostly sleep
const SAFE_EVERY = 15;

export function init(params, spec, seed) {
  const world = E.loadWorld(spec);
  const cfg = {
    speed: num(params, 'player_speed', 5.5),
    jump: num(params, 'jump_speed', 8.5),
    glideFall: num(params, 'glide_fall', 3),
    featherGlide: num(params, 'feather_glide', 0.3),
    glideSpeed: num(params, 'glide_speed', 6.5),
    lift: num(params, 'updraft_accel', 30),
    riseMax: num(params, 'updraft_rise_max', 7),
    liftHeight: num(params, 'updraft_height', 30),
    burnTicks: Math.round(num(params, 'burn_s', 4) * T),
    scrubTicks: Math.round(num(params, 'scrub_burn_s', 6) * T),
    spreadBase: num(params, 'spread_base', 0.05),
    spreadWind: num(params, 'spread_wind', 0.16),
    regrowTicks: Math.round(num(params, 'regrow_s', 150) * T),
    thornRegrowTicks: Math.round(num(params, 'thorn_regrow_s', 240) * T),
    maxFire: Math.round(num(params, 'max_fire', 700)),
    fireReach: Math.round(num(params, 'wildfire_reach', 90)),
    strikeReach: Math.round(num(params, 'struck_fire_reach', 40)),
    embers: Math.round(num(params, 'ember_max', 3)),
    jarEmbers: Math.round(num(params, 'jar_embers', 2)),
    dayTicks: Math.round(num(params, 'day_s', 360) * T),
    stormEvery: Math.round(num(params, 'storm_every_s', 300) * T),
    firstStorm: Math.round(num(params, 'first_storm_s', 150) * T),
    stormLen: Math.round(16 * T),
    gatherLen: Math.round(12 * T),
    wellPeriod: Math.round(num(params, 'well_breath_s', 4) * T),
    wellBreath: Math.round(num(params, 'well_exhale_s', 1.5) * T),
    notice: num(params, 'hyena_notice', 18),
    fearFire: 7,
    herds: Math.round(num(params, 'herds', 12)),
    packs: Math.round(num(params, 'packs', 5)),
    flocks: 5,
    maxHp: Math.round(num(params, 'max_hp', 5)),
    raiders: Math.round(num(params, 'raiders_per_hamlet', 3)),
    hardLanding: num(params, 'hard_landing_speed', 20),
  };
  const rng = E.seedRng(seed);
  const state = {
    worldId: world.id,
    rng,
    tick: 0,
    cfg,
    status: 'running',
    endReason: null,
    hero: Object.assign(E.makeHero({ pos: world.spawn, maxHp: cfg.maxHp, speed: cfg.speed, jump: cfg.jump, h: 1.7, items: [ITEMS.staff, { ...ITEMS.root, count: 2 }] }), {
      yaw: Math.PI, embers: 1, emberMax: cfg.embers, feathers: 0, jars: 0, gliding: false,
      safe: world.spawn.slice(), home: world.spawn.slice(), knockouts: 0, downT: 0, swimTicks: 0, beatSwing: 0,
    }),
    foes: [],
    loot: [],
    shots: [],
    fire: {}, // column index -> ticks of burning left
    ash: {}, // column index -> tick it burned out
    fireCount: 0,
    paintVersion: 0,
    paintDirty: false,
    thornFire: {}, // thorn object id -> ticks left
    gone: [],
    goneVer: 0,
    regrow: {}, // object id -> tick it was burned or trampled
    storm: { phase: 'calm', t: cfg.firstStorm, strikes: 0 },
    strikes: [], // { id, pos, until }
    herds: [],
    hyenas: [],
    flocks: [],
    read: [],
    journal: [],
    firsts: [],
    goalLit: false,
    events: [],
  };
  spawnLife(state, world);
  return state;
}

// ---------------------------------------------------------------- the island's life

function landIn(state, world, biome, near, radius, tries = 20) {
  for (let k = 0; k < tries; k++) {
    const x = near ? near[0] + (E.rand(state) * 2 - 1) * radius : 20 + E.rand(state) * (world.sizeM[0] - 40);
    const z = near ? near[1] + (E.rand(state) * 2 - 1) * radius : 20 + E.rand(state) * (world.sizeM[1] - 40);
    if (biome && E.biomeAt(world, x, z) !== biome) continue;
    if (E.columnHeight(world, x, z) < world.waterLevel + 0.5 || E.columnHeight(world, x, z) > 1e3) continue;
    return [x, z];
  }
  return null;
}

function spawnHerd(state, world, id) {
  const sp = world.spawn;
  for (let k = 0; k < 40; k++) {
    const at = landIn(state, world, 'prairie');
    if (!at || Math.hypot(at[0] - sp[0], at[1] - sp[2]) < 60) continue;
    if (state.herds.some((h) => h.alive && Math.hypot(h.center[0] - at[0], h.center[1] - at[1]) < 110)) continue;
    const n = 5 + E.randInt(state, 3);
    const members = [];
    for (let i = 0; i < n; i++) {
      const off = [(E.rand(state) * 2 - 1) * 6, (E.rand(state) * 2 - 1) * 6];
      const x = at[0] + off[0]; const z = at[1] + off[1];
      members.push({ id: `${id}-${i}`, off, alive: true, yaw: 0, body: E.makeBody({ pos: [x, E.topAt(world, x, z), z], r: 0.7, h: 1.5, step: 0.6, mass: 4 }) });
    }
    return { id, alive: true, home: at.slice(), center: at.slice(), goal: at.slice(), flee: 0, fleeDir: [1, 0], members, respawn: 0 };
  }
  return null;
}

function spawnLife(state, world) {
  const c = state.cfg;
  for (let i = 0; i < c.herds; i++) { const h = spawnHerd(state, world, `herd${i + 1}`); if (h) state.herds.push(h); }
  for (let p = 0; p < c.packs; p++) {
    const at = landIn(state, world, 'thorn', null, 0, 60) || landIn(state, world, 'prairie', null, 0, 60);
    if (!at) continue;
    const n = 2 + E.randInt(state, 2);
    for (let i = 0; i < n; i++) {
      const x = at[0] + i * 2; const z = at[1];
      state.hyenas.push({ id: `hyena${p + 1}-${i}`, pack: p, home: at.slice(), body: E.makeBody({ pos: [x, E.topAt(world, x, z), z], r: 0.45, h: 0.9, step: 0.6 }), yaw: 0, state: 'roam', t: 0, goal: at.slice(), target: null, hits: 0, hunger: E.randInt(state, 60 * T), lunge: [0, 0], hp: 3, downT: 0, bit: false, hurtAt: -999, downAt: -999 });
    }
  }
  // ash raiders squat in the burned hamlets; the hamlets and watch stones keep a find each
  let r = 0;
  for (const place of world.places.filter((p) => p.site === 'hamlet' || String(p.id).startsWith('hamlet'))) {
    for (let i = 0; i < c.raiders; i++) {
      const def = RAIDERS[i === 2 ? 2 : i % 2];
      const a = (i / Math.max(1, c.raiders)) * Math.PI * 2;
      const x = place.pos[0] + Math.sin(a) * 6; const z = place.pos[2] + Math.cos(a) * 6;
      E.addFoe(state, { ...def, roam: 14, respawn: 180 }, [x, E.topAt(world, x, z), z], `raider${++r}`);
    }
  }
  const finds = [ITEMS.fork, ITEMS.hide, ITEMS.pelt, ITEMS.sling, ITEMS.flint];
  world.places.filter((p) => p.site === 'watch' || String(p.id).startsWith('watch')).forEach((place, i) => {
    const it = finds[i % finds.length];
    const x = place.pos[0] + 2.5; const z = place.pos[2] + 1.5;
    E.dropLoot(state, it, [x, E.topAt(world, x, z), z]);
  });
  const wells = E.objectsOfKind(world, 'well');
  for (let i = 0; i < c.flocks; i++) {
    const w = wells[i % Math.max(1, wells.length)];
    const home = w ? [w.pos[0], w.pos[2]] : [world.spawn[0], world.spawn[2]];
    state.flocks.push({ id: `finch${i + 1}`, home, pos: [home[0], (w ? w.pos[1] : 5) + 12, home[1]], target: null, look: E.randInt(state, 90) });
  }
}

// ---------------------------------------------------------------- fire

const emit = (state, e) => { state.events.push(e); };

// removed objects: state.gone is the list the shell reads; a Set mirrors it for the hot paths
const GONE = new WeakMap();
function goneSet(state) {
  let c = GONE.get(state);
  if (!c || c.ver !== state.goneVer) { c = { ver: state.goneVer, set: new Set(state.gone) }; GONE.set(state, c); }
  return c.set;
}
const isGone = (state, id) => goneSet(state).has(id);
function markGone(state, id, regrows = false) {
  const set = goneSet(state);
  if (set.has(id)) return false;
  state.gone.push(id);
  set.add(id);
  state.goneVer++;
  GONE.get(state).ver = state.goneVer;
  if (regrows) state.regrow[id] = state.tick;
  return true;
}
// burned or trampled thorn grows back after a while, out of the player's sight line
function stepRegrowThorn(state, world) {
  if (state.tick % 150 !== 0) return;
  const p = state.hero.body.pos;
  const back = [];
  for (const [id, t] of Object.entries(state.regrow)) {
    if (state.tick - t < state.cfg.thornRegrowTicks) continue;
    const o = E.objectById(world, id);
    if (o && E.distXZ(o.pos, p) < 40) continue;
    back.push(id);
  }
  if (!back.length) return;
  const drop = new Set(back);
  for (const id of back) delete state.regrow[id];
  state.gone = state.gone.filter((id) => !drop.has(id));
  state.goneVer++;
}
const colAt = (world, x, z) => E.cellIndex(world, x, z);
const colPos = (world, i) => [((i % world.W) + 0.5) * world.cell, world.heights[i], (Math.floor(i / world.W) + 0.5) * world.cell];

function burnable(state, world, i) {
  if (i < 0 || state.fire[i] !== undefined || state.ash[i] !== undefined) return false;
  if (world.heights[i] < world.waterLevel + 0.1) return false;
  return BURNABLE.has(world.materialIds[world.mats[i]]);
}

// state.fire[i] = generation * 8192 + ticks left. Each column a fire spreads to is one generation
// older and spreads less (vigor 1 - gen / fireReach): a lightning fire starts at 0 and can run
// about fireReach columns; a struck fire starts older and runs strikeReach.
const fireTicks = (v) => v % 8192;
const fireGen = (v) => Math.floor(v / 8192);
function ignite(state, world, i, gen = state.cfg.fireReach - state.cfg.strikeReach) {
  if (!burnable(state, world, i) || state.fireCount >= state.cfg.maxFire) return false;
  const scrub = world.materialIds[world.mats[i]] === 'scrub';
  state.fire[i] = Math.min(1023, gen) * 8192 + Math.min(8191, scrub ? state.cfg.scrubTicks : state.cfg.burnTicks);
  state.fireCount++;
  state.paintDirty = true;
  return true;
}

function windVec(state) {
  const w = state.wind || windNow(state);
  return [Math.sin(w.dir) * w.strength, Math.cos(w.dir) * w.strength];
}

// the wind turns with the day: from the east at dawn, the south at noon, the west at dusk, the north at night
function windNow(state) {
  const c = state.cfg;
  const day = (state.tick % c.dayTicks) / c.dayTicks;
  const dir = -Math.PI / 2 + day * Math.PI * 2 + 0.3 * Math.sin(state.tick / 900);
  const storm = state.storm.phase !== 'calm' ? 1.2 : 0;
  return { dir, strength: 1.4 + 0.5 * Math.sin(state.tick / 1300) + storm };
}

// the grass is driest in the afternoon; dew at night and dawn damps a fire until it dies down
function dryness(state) {
  if (state.dryOverride !== undefined) return state.dryOverride;
  const dp = dayPart(state);
  return dp < 0.05 ? 0.4 : dp < 0.5 ? 1 : dp < 0.65 ? 0.75 : 0.15;
}

function stepFire(state, world) {
  const c = state.cfg;
  const W = world.W;
  const wind = windVec(state);
  const wl = Math.hypot(wind[0], wind[1]) || 1;
  const spread = state.tick % 5 === 0;
  const dry = dryness(state);
  for (const k of Object.keys(state.fire)) {
    const i = Number(k);
    state.fire[k] -= 1;
    const gen = fireGen(state.fire[k]);
    const vigor = 1 - gen / c.fireReach;
    if (spread && vigor > 0) {
      const cx = i % W; const cz = Math.floor(i / W);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const nx = cx + dx; const nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= W || nz >= world.D) continue;
        const j = nz * W + nx;
        if (!burnable(state, world, j)) continue;
        const along = (dx * wind[0] + dz * wind[1]) / (Math.hypot(dx, dz) * wl);
        const p = vigor * E.clamp(dry * (c.spreadBase + c.spreadWind * along * wl / 1.4) - (dx && dz ? 0.02 : 0), 0.002, 0.7);
        if (E.rand(state) < p) ignite(state, world, j, gen + 1);
      }
    }
    if (fireTicks(state.fire[k]) <= 0) {
      delete state.fire[k];
      state.fireCount--;
      state.ash[k] = state.tick;
      state.paintDirty = true;
    }
  }
  // thorn bushes next to flames catch, burn, and are gone
  if (state.tick % 10 === 0) {
    let n = 0;
    for (const k of Object.keys(state.fire)) {
      if (++n > 300) break;
      const p = colPos(world, Number(k));
      for (const o of E.objectsNear(world, p[0], p[2], 1.8, 'thorn')) {
        if (state.thornFire[o.id] === undefined && !isGone(state, o.id)) state.thornFire[o.id] = 3 * T;
      }
    }
  }
  for (const id of Object.keys(state.thornFire)) {
    if (--state.thornFire[id] <= 0) {
      delete state.thornFire[id];
      markGone(state, id, true);
    }
  }
  // the ash grows back
  if (state.tick % 30 === 0) {
    for (const k of Object.keys(state.ash)) {
      if (state.tick - state.ash[k] >= c.regrowTicks) { delete state.ash[k]; state.paintDirty = true; first(state, 'regrow'); }
    }
  }
  if (state.paintDirty && state.tick % 10 === 0) { state.paintVersion++; state.paintDirty = false; }
}

function fireNear(state, world, x, z, r) {
  const W = world.W; const c = world.cell;
  const cx = Math.floor(x / c); const cz = Math.floor(z / c); const n = Math.ceil(r / c);
  let best = null; let bd = Infinity;
  for (let dz = -n; dz <= n; dz++) {
    for (let dx = -n; dx <= n; dx++) {
      const nx = cx + dx; const nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= W || nz >= world.D) continue;
      const i = nz * W + nx;
      if (state.fire[i] === undefined) continue;
      const d = Math.hypot(dx, dz) * c;
      if (d <= r && d < bd) { bd = d; best = i; }
    }
  }
  return best === null ? null : { i: best, d: bd, pos: colPos(world, best) };
}

const burningAt = (state, world, p) => { const i = colAt(world, p[0], p[2]); return i >= 0 && state.fire[i] !== undefined; };

// an ember well breathes: a strong plume for wellBreath ticks every wellPeriod
const wellExhaling = (state) => state.tick % state.cfg.wellPeriod < state.cfg.wellBreath;

// the plume under a gliding body: heat rises and leans downwind
function plumeUnder(state, world, b) {
  const ground = E.topAt(world, b.pos[0], b.pos[2], b.pos[1] + 0.1, goneSet(state));
  const h = Math.max(0, b.pos[1] - ground);
  const w = windVec(state);
  // a grass fire's heat leans downwind; a well's breath goes straight up
  const x = b.pos[0] - w[0] * h * 0.12; const z = b.pos[2] - w[1] * h * 0.12;
  const f = fireNear(state, world, x, z, 3.2);
  if (f && b.pos[1] - f.pos[1] < state.cfg.liftHeight) return { from: f.pos, strength: 1 };
  for (const o of E.objectsNear(world, b.pos[0], b.pos[2], 3.5, 'well')) {
    if (b.pos[1] - o.pos[1] < state.cfg.liftHeight + 8) return { from: o.pos, strength: wellExhaling(state) ? 1.6 : 0.1 };
  }
  if (state.goalLit) {
    const br = E.objectById(world, 'brazier');
    if (br && Math.hypot(br.pos[0] - x, br.pos[2] - z) < 3.5 && b.pos[1] - br.pos[1] < state.cfg.liftHeight) return { from: br.pos, strength: 1 };
  }
  return null;
}

// ---------------------------------------------------------------- the player

// the world hurts through the hero kit: armor, guard, the roll's safe frames all count
function hurt(state, from, amount, why, opts = {}) {
  const r = E.hurtHero(state, amount, from, opts);
  if (r === 'hit' || r === 'down') { emit(state, why || 'hurt'); return true; }
  return false;
}

function knockout(state) {
  const pl = state.hero;
  pl.knockouts++;
  E.reviveHero(state, pl.home);
  pl.safe = pl.home.slice();
  pl.downT = 0;
  emit(state, 'knockout');
}

function addJournal(state, id, title, text) {
  if (state.journal.some((j) => j.id === id)) return false;
  state.journal.push({ id, title, text });
  return true;
}

const FIRSTS = {
  updraft: ['热气', '火上的热气托住了披风：火就是梯子。'],
  stampede: ['惊群', '帚角牛闻到火就跑，一路踩平刺丛。'],
  lightning: ['干雷', '雷落进草里，远处起了火。'],
  hyena: ['灰鬣', '灰鬣伏低身子才扑；火边七步之内它们不敢近。'],
  regrow: ['返青', '烧过的灰地两分多钟就长回了草。'],
  kill: ['猎', '灰鬣扑倒了一头帚角牛，围着吃起来。'],
};
function first(state, key) {
  if (state.firsts.includes(key)) return;
  state.firsts.push(key);
  const [title, text] = FIRSTS[key];
  addJournal(state, `first-${key}`, title, text);
  emit(state, `journal:${key}`);
}

const STONES = {
  camp: ['逆风点火，火会回头烧你；顺风点，它替你开路。', '火塘边歇过脚，倒下了就在这里醒来。', '帚角牛怕火也怕灰鬣：赶它们去刺林，它们会替你踩出路。', '夜里风从北来，灰鬣也胆大。', '牧人走草原，带三颗火种就够；焦村的陶罐能多装。', '草烧成灰，两分多钟又是一片好草。'],
  watch: ['从这里看：哪里冒烟，哪里就有向上的风。', '火盆台西面三层草阶，一层一层烧上去。', '火眼一呼一吸，呼气时跳进去，能一口气上到高处。', '鸮羽藏在黑石和刺林的高处，多一根，披风就慢一点落。', '雷暴来之前天先变暗，风先变大。'],
  well: ['火眼不灭：在这里取火种。', '火眼每四息呼一次，呼气时热风最猛。', '黑石不烧，火到这里就停。', '台地上的风更大，火苗倒向下风。'],
  hamlet: ['刺丛着了火，烧完就没了。', '村子是被自己放的火烧掉的：没看风向。', '陶火罐在灰里还是好的。'],
};

function nearestInteract(state, world, b) {
  let best = null; let bd = Infinity;
  for (const o of E.objectsNear(world, b.pos[0], b.pos[2], 3)) {
    if (isGone(state, o.id)) continue;
    if (!['stone', 'pit', 'well', 'brazier'].includes(o.kind)) continue;
    if (Math.abs(o.pos[1] - b.pos[1]) > 3) continue;
    const d = Math.hypot(o.pos[0] - b.pos[0], o.pos[2] - b.pos[2]) - Math.max(o.size[0], o.size[2]) / 2;
    if (d < bd && d < 1.6) { bd = d; best = o; }
  }
  return best;
}

function take(state, world, b) {
  const pl = state.hero;
  const o = nearestInteract(state, world, b);
  if (o?.kind === 'stone') {
    const kind = (o.props.site || '').split('-')[0];
    const n = Number((o.props.site || '').split('-')[1] || 1);
    const lines = STONES[kind] || STONES.camp;
    const site = world.places.find((p) => p.id === o.props.site);
    const fresh = addJournal(state, o.id, `${site ? site.name : '刻石'}的刻石`, lines[(n - 1) % lines.length]);
    if (!state.read.includes(o.id)) state.read.push(o.id);
    emit(state, fresh ? 'read' : 'reread');
    return;
  }
  const hot = (o && (o.kind === 'pit' || o.kind === 'well' || (o.kind === 'brazier' && state.goalLit))) || fireNear(state, world, b.pos[0], b.pos[2], 2.2);
  if (hot) {
    if (pl.embers < pl.emberMax) { pl.embers = pl.emberMax; emit(state, 'embers'); } else emit(state, 'embers-full');
    return;
  }
  emit(state, 'nothing');
}

function strike(state, world, b) {
  const pl = state.hero;
  const br = E.objectById(world, 'brazier');
  if (br && !state.goalLit && Math.hypot(br.pos[0] - b.pos[0], br.pos[2] - b.pos[2]) < Math.max(br.size[0], br.size[2]) / 2 + 2 && Math.abs(br.pos[1] - b.pos[1]) < 3) {
    if (pl.embers <= 0) { emit(state, 'no-ember'); return; }
    pl.embers--;
    state.goalLit = true;
    addJournal(state, 'brazier', '古火盆', '火盆燃起来了，整片草原都看得见。它不灭，从此在这里也能取火、乘热风。');
    emit(state, 'goal');
    return;
  }
  if (pl.embers <= 0) { emit(state, 'no-ember'); return; }
  const f = E.forward(pl.yaw);
  const x = b.pos[0] + f[0] * 1.8; const z = b.pos[2] + f[2] * 1.8;
  const bush = E.objectsNear(world, x, z, 1.6, 'thorn').find((o) => !isGone(state, o.id) && state.thornFire[o.id] === undefined);
  if (bush) { state.thornFire[bush.id] = 3 * T; pl.embers--; emit(state, 'strike'); return; }
  if (ignite(state, world, colAt(world, x, z))) { pl.embers--; emit(state, 'strike'); return; }
  emit(state, 'wont-burn');
}

// beat: every swing of whatever the hero holds beats out the flames in front of it
function beat(state, world, b, strike) {
  const f = E.forward(strike.yaw);
  let out = 0;
  const reach = Math.min(2.4, strike.reach) * 0.7;
  const cx = b.pos[0] + f[0] * reach; const cz = b.pos[2] + f[2] * reach;
  const c = world.cell;
  const r = strike.heavy ? 2 : 1;
  for (let dz = -r; dz <= r; dz++) {
    for (let dx = -r; dx <= r; dx++) {
      const i = colAt(world, cx + dx * c, cz + dz * c);
      if (i >= 0 && state.fire[i] !== undefined) { delete state.fire[i]; state.fireCount--; state.ash[i] = state.tick; out++; }
    }
  }
  if (out) { state.paintDirty = true; emit(state, 'beat-out'); }
}

function stepPlayer(state, world, inp) {
  const pl = state.hero;
  const b = pl.body;
  const c = state.cfg;

  // knocked down: a moment on the ground, then awake at the last camp
  if (pl.down) {
    E.stepHero(state, world, inp, { gone: goneSet(state) });
    if (++pl.downT > 1.5 * T) knockout(state);
    return;
  }

  if (inp.pressed.b) { emit(state, 'verb:strike'); strike(state, world, b); }
  if (inp.pressed.use) { emit(state, 'verb:take'); take(state, world, b); }

  const before = state.events.length;
  E.stepHero(state, world, inp, {
    gone: goneSet(state),
    // the black basalt is too hot and smooth to climb: heights there come from heat
    noClimb: (x, z) => E.materialAt(world, x, z) === 'basalt' || E.biomeAt(world, x, z) === 'basalt',
    beforeMove(hero, input, { swim, climbing }) {
      // holding jump in the air opens the cloak
      hero.gliding = !b.onGround && !swim && !climbing && input.held.a && (b.vel[1] < 1 || hero.gliding) && !hero.act;
      if (!hero.gliding) return;
      const fall = Math.max(1.2, c.glideFall - c.featherGlide * hero.feathers);
      const g = world.gravity * E.DT; // moveBody adds gravity after this: aim for -fall after it
      b.vel[1] = Math.max(b.vel[1], -fall + g);
      const plume = plumeUnder(state, world, b);
      if (plume && plume.strength > 0) {
        b.vel[1] = Math.min(c.riseMax * plume.strength + g, b.vel[1] + c.lift * plume.strength * E.DT);
        if (plume.strength >= 1) first(state, 'updraft');
      }
      const w = windVec(state);
      b.vel[0] = E.approach(b.vel[0], input.move[0] * c.glideSpeed + w[0] * 0.8, 9 * E.DT);
      b.vel[2] = E.approach(b.vel[2], input.move[1] * c.glideSpeed + w[1] * 0.8, 9 * E.DT);
    },
  });
  // every swing is a beat at the flames; a jump is the first half of the glide
  const did = state.events.slice(before);
  if (did.some((e) => e === 'verb:attack' || e === 'verb:heavy')) emit(state, 'verb:beat');
  if (did.includes('verb:jump')) emit(state, 'verb:glide');
  if (pl.strike && pl.beatSwing !== pl.strike.swing) { pl.beatSwing = pl.strike.swing; beat(state, world, b, pl.strike); }
  const swim = pl.mode === 'swim';
  if (pl.gliding) pl.mode = 'glide';

  // too long in the water (a cliff coast): the waves carry you back to the last safe ground
  pl.swimTicks = swim ? (pl.swimTicks || 0) + 1 : 0;
  if (pl.swimTicks > 25 * T) { b.pos = pl.safe.slice(); b.vel = [0, 0, 0]; pl.swimTicks = 0; emit(state, 'washed'); }

  // a hard landing without the cloak hurts
  if (b.landed && b.landSpeed >= c.hardLanding) hurt(state, null, 1, 'hard-landing', { unblockable: true });
  // standing in flames: 1 hp at most every 0.8 s, never a loop
  if (b.onGround && burningAt(state, world, b.pos)) hurt(state, null, 1, 'burn', { unblockable: true });
  // the sea's edge: back to safe ground
  if (b.pos[1] < world.waterLevel - 6) { b.pos = pl.safe.slice(); b.vel = [0, 0, 0]; emit(state, 'washed'); }
  if (b.onGround && !swim && state.tick % SAFE_EVERY === 0 && !fireNear(state, world, b.pos[0], b.pos[2], 6) && !foeNear(state, b.pos, 14)) pl.safe = b.pos.slice();

  // finds: feathers, fire jars, camps
  for (const o of E.objectsNear(world, b.pos[0], b.pos[2], 6)) {
    if (isGone(state, o.id) || Math.abs(o.pos[1] - b.pos[1]) > 2.5) continue;
    const d = E.distXZ(o.pos, b.pos);
    if (o.kind === 'feather' && d < 1.4) {
      markGone(state, o.id); pl.feathers = Math.min(3, pl.feathers + 1); emit(state, 'feather');
      addJournal(state, 'feather', '鸮羽', '缝进披风的鸮羽让人落得更慢。最多三根。');
    }
    if (o.kind === 'jar' && d < 1.6) {
      markGone(state, o.id); pl.jars++; pl.emberMax += c.jarEmbers; pl.embers = pl.emberMax; emit(state, 'jar');
      addJournal(state, 'jar', '陶火罐', `火种能多带 ${c.jarEmbers} 颗。`);
    }
    if (o.kind === 'pit' && d < 5 && E.distXZ(pl.home, o.pos) > 1) { pl.home = [o.pos[0] + 2, o.pos[1], o.pos[2]]; emit(state, 'camp'); }
  }
}

const foeNear = (state, p, r) => state.foes.some((f) => f.state !== 'down' && E.distXZ(f.body.pos, p) < r);

// raiders: fire burns them too (1 hp a second while they stand in it)
function stepRaiders(state, world) {
  E.stepFoes(state, world, { gone: goneSet(state), near: NEAR });
  if (state.tick % T !== 0) return;
  for (const f of state.foes) {
    if (f.state === 'down' || E.distXZ(f.body.pos, state.hero.body.pos) > NEAR) continue;
    if (burningAt(state, world, f.body.pos)) { E.damageFoe(state, f, 1, null, 0); emit(state, 'raider-burn'); }
  }
}

// ---------------------------------------------------------------- herds, hyenas, finches

function stepHerds(state, world) {
  const pl = state.hero;
  const ppos = pl.body.pos;
  for (const [hi, h] of state.herds.entries()) {
    if (!h.alive) {
      if (--h.respawn <= 0) { const fresh = spawnHerd(state, world, h.id); if (fresh) state.herds[hi] = fresh; else h.respawn = 30 * T; }
      continue;
    }
    const awake = E.awake([h.center[0], 0, h.center[1]], ppos, NEAR, state.tick, 10, hi);
    if (!awake) continue;
    const dt = E.distXZ([h.center[0], 0, h.center[1]], ppos) <= NEAR ? 1 : 10;
    // threats: fire, hyenas, a running person close by
    if (state.tick % 10 === hi % 10) {
      const f = fireNear(state, world, h.center[0], h.center[1], 30);
      const hy = state.hyenas.find((y) => y.state === 'hunt' && Math.hypot(y.body.pos[0] - h.center[0], y.body.pos[2] - h.center[1]) < 22);
      const run = Math.hypot(pl.body.vel[0], pl.body.vel[2]) > 4 && Math.hypot(ppos[0] - h.center[0], ppos[2] - h.center[1]) < 7;
      const from = f ? [f.pos[0], f.pos[2]] : hy ? [hy.body.pos[0], hy.body.pos[2]] : run ? [ppos[0], ppos[2]] : null;
      if (from) {
        const d = Math.hypot(h.center[0] - from[0], h.center[1] - from[1]) || 1;
        h.fleeDir = [(h.center[0] - from[0]) / d, (h.center[1] - from[1]) / d];
        if (h.flee <= 0) emit(state, f ? 'stampede' : 'startle');
        h.flee = 4 * T;
        if (f && Math.hypot(ppos[0] - h.center[0], ppos[2] - h.center[1]) < 90) first(state, 'stampede');
      }
    }
    let speed;
    if (h.flee > 0) {
      h.flee -= dt;
      speed = 8;
      h.goal = [h.center[0] + h.fleeDir[0] * 30, h.center[1] + h.fleeDir[1] * 30];
    } else {
      speed = 1.2;
      // grazing: wander within the herd's home range
      if (Math.hypot(h.goal[0] - h.center[0], h.goal[1] - h.center[1]) < 4) h.goal = landIn(state, world, null, h.home || h.center, 80, 8) || h.center.slice();
    }
    const gx = h.goal[0] - h.center[0]; const gz = h.goal[1] - h.center[1]; const gl = Math.hypot(gx, gz) || 1;
    const step = Math.min(gl, speed * E.DT * dt);
    const nx = h.center[0] + (gx / gl) * step; const nz = h.center[1] + (gz / gl) * step;
    const ground = E.columnHeight(world, nx, nz);
    if (ground > world.waterLevel + 0.3 && ground < 1e3) { h.center = [nx, nz]; } else if (h.flee <= 0) h.goal = h.center.slice();
    else h.fleeDir = [-h.fleeDir[1], h.fleeDir[0]];
    let alive = 0;
    for (const m of h.members) {
      if (!m.alive) continue;
      alive++;
      const tx = h.center[0] + m.off[0]; const tz = h.center[1] + m.off[1];
      if (dt > 1) { m.body.pos = [tx, E.topAt(world, tx, tz, Infinity, goneSet(state)), tz]; m.body.vel = [0, 0, 0]; continue; }
      const dx = tx - m.body.pos[0]; const dz = tz - m.body.pos[2]; const dl = Math.hypot(dx, dz);
      const v = Math.min(speed + 1.5, dl * 2);
      m.body.vel[0] = dl > 0.05 ? (dx / dl) * v : 0; m.body.vel[2] = dl > 0.05 ? (dz / dl) * v : 0;
      if (dl > 0.3) m.yaw = Math.atan2(dx, dz);
      E.moveBody(world, m.body, [], E.DT, goneSet(state));
      if (m.body.hitWall && h.flee > 0) m.body.vel[1] = 6;
      if (dl > 25) m.body.pos = [tx, E.topAt(world, tx, tz, Infinity, goneSet(state)), tz];
      // a running herd flattens the thorn it hits
      if (h.flee > 0) {
        for (const o of E.objectsNear(world, m.body.pos[0], m.body.pos[2], 1.8, 'thorn')) {
          if (markGone(state, o.id, true)) emit(state, 'trample');
        }
      }
    }
    if (!alive) { h.alive = false; h.respawn = 120 * T; }
  }
}

function hyenaTarget(state, h) {
  let best = null; let bd = 60;
  for (const herd of state.herds) {
    if (!herd.alive) continue;
    for (const m of herd.members) {
      if (!m.alive) continue;
      const d = E.distXZ(m.body.pos, h.body.pos);
      if (d < bd) { bd = d; best = m; }
    }
  }
  return best;
}

function memberById(state, id) {
  for (const herd of state.herds) for (const m of herd.members) if (m.id === id) return { herd, m };
  return null;
}

function stepHyenas(state, world) {
  const c = state.cfg;
  const pl = state.hero;
  const ppos = pl.body.pos;
  const night = isNight(state);
  for (const [k, h] of state.hyenas.entries()) {
    const near = E.distXZ(h.body.pos, ppos) <= NEAR;
    if (h.state === 'down') {
      if (--h.downT <= 0 && Math.hypot(h.home[0] - ppos[0], h.home[1] - ppos[2]) > 60) {
        h.state = 'roam'; h.hp = 3; h.hits = 0;
        h.body.pos = [h.home[0], E.topAt(world, h.home[0], h.home[1], Infinity, goneSet(state)), h.home[1]]; h.body.vel = [0, 0, 0];
      } else if (h.downT <= 0) h.downT = 5 * T;
      continue;
    }
    // the hero's swing lands: knocked back; two blows and it runs, three and it is down
    if (near) {
      const s = E.struck(state, h.id, h.body);
      if (s) {
        const dir = E.norm([h.body.pos[0] - s.pos[0], 0, h.body.pos[2] - s.pos[2]]);
        h.hits++; h.hp -= s.dmg;
        h.hurtAt = state.tick;
        h.body.vel[0] = dir[0] * (s.knock + 4); h.body.vel[2] = dir[2] * (s.knock + 4); h.body.vel[1] = 4;
        emit(state, 'beat-hit'); emit(state, 'hit');
        if (h.hp <= 0) { h.state = 'down'; h.downT = 90 * T; h.downAt = state.tick; emit(state, 'hyena-down'); continue; }
        h.state = h.hits >= 2 ? 'flee' : 'recover';
        h.t = h.hits >= 2 ? 10 * T : Math.round(1.5 * T);
        h.threat = [s.pos[0], s.pos[2]];
      }
    }
    if (!near && (state.tick + k) % 15 !== 0) continue;
    const dt = near ? 1 : 15;
    if (h.t > 0) h.t -= dt;
    h.hunger += dt;
    const fire = fireNear(state, world, h.body.pos[0], h.body.pos[2], c.fearFire);
    const dPlayer = E.distXZ(h.body.pos, ppos);
    const notice = c.notice * (night ? 1.5 : 1);
    const playerSafe = !!fireNear(state, world, ppos[0], ppos[2], 5);
    let goal = null; let speed = 0;
    if (fire && h.state !== 'flee') { h.state = 'flee'; h.t = 4 * T; h.threat = [fire.pos[0], fire.pos[2]]; emit(state, 'hyena-fear'); }
    switch (h.state) {
      case 'flee': {
        const th = h.threat || [ppos[0], ppos[2]];
        const d = Math.hypot(h.body.pos[0] - th[0], h.body.pos[2] - th[1]) || 1;
        goal = [h.body.pos[0] + ((h.body.pos[0] - th[0]) / d) * 10, h.body.pos[2] + ((h.body.pos[2] - th[1]) / d) * 10];
        speed = 8;
        if (h.t <= 0) { h.state = 'roam'; if (h.hits >= 2) h.hits = 0; }
        break;
      }
      case 'eat':
        if (h.t <= 0) { h.state = 'roam'; h.hunger = 0; }
        break;
      case 'stalk':
        if (playerSafe || dPlayer > notice * 1.5) { h.state = 'roam'; break; }
        goal = [ppos[0], ppos[2]]; speed = 5.5;
        if (dPlayer < 5) { h.state = 'crouch'; h.t = Math.round(0.6 * T); h.lunge = [ppos[0] - h.body.pos[0], ppos[2] - h.body.pos[2]]; emit(state, 'hyena-crouch'); first(state, 'hyena'); }
        break;
      case 'crouch':
        speed = 0;
        h.yaw = Math.atan2(h.lunge[0], h.lunge[1]);
        if (h.t <= 0) {
          const l = Math.hypot(h.lunge[0], h.lunge[1]) || 1;
          h.body.vel[0] = (h.lunge[0] / l) * 9; h.body.vel[2] = (h.lunge[1] / l) * 9; h.body.vel[1] = 2.5;
          h.state = 'lunge'; h.t = Math.round(0.55 * T); h.bit = false;
        }
        break;
      case 'lunge':
        if (E.touching(h.body, pl.body, 0.3) && !h.bit) {
          h.bit = true;
          const r = E.hurtHero(state, 1, h.body.pos, { knock: 6 });
          if (r === 'hit' || r === 'down') emit(state, 'bite');
          // a parry throws it off balance: it runs
          if (r === 'parried') { h.state = 'flee'; h.t = 4 * T; h.threat = [ppos[0], ppos[2]]; break; }
          if (r !== 'dodged') { h.state = 'recover'; h.t = Math.round(1.4 * T); }
        }
        if (h.t <= 0) { h.state = 'recover'; h.t = Math.round(1.2 * T); }
        break;
      case 'recover':
        goal = [h.body.pos[0] - (ppos[0] - h.body.pos[0]), h.body.pos[2] - (ppos[2] - h.body.pos[2])]; speed = 3;
        if (h.t <= 0) h.state = 'roam';
        break;
      case 'hunt': {
        const t = h.target && memberById(state, h.target);
        if (!t || !t.m.alive) { h.state = 'roam'; break; }
        goal = [t.m.body.pos[0], t.m.body.pos[2]]; speed = 7.5;
        if (E.distXZ(t.m.body.pos, h.body.pos) < 1.5) {
          t.m.alive = false;
          for (const o of state.hyenas) if (o.pack === h.pack && o.state === 'hunt') { o.state = 'eat'; o.t = 20 * T; }
          emit(state, 'kill');
          if (E.distXZ(h.body.pos, ppos) < 120) first(state, 'kill');
        }
        break;
      }
      default: { // roam
        if (!playerSafe && dPlayer < notice && near) { h.state = 'stalk'; emit(state, 'hyena-notice'); break; }
        if (h.hunger > 90 * T) {
          const m = hyenaTarget(state, h);
          if (m) { h.state = 'hunt'; h.target = m.id; for (const o of state.hyenas) if (o.pack === h.pack && o.state === 'roam') { o.state = 'hunt'; o.target = m.id; } break; }
        }
        if (Math.hypot(h.goal[0] - h.body.pos[0], h.goal[1] - h.body.pos[2]) < 3) h.goal = landIn(state, world, null, h.home, 60, 6) || h.home.slice();
        goal = h.goal; speed = 3;
      }
    }
    if (!near) {
      if (goal) {
        const dx = goal[0] - h.body.pos[0]; const dz = goal[1] - h.body.pos[2]; const l = Math.hypot(dx, dz) || 1;
        const s = Math.min(l, speed * E.DT * dt);
        const nx = h.body.pos[0] + (dx / l) * s; const nz = h.body.pos[2] + (dz / l) * s;
        if (E.columnHeight(world, nx, nz) > world.waterLevel + 0.3) h.body.pos = [nx, E.topAt(world, nx, nz, Infinity, goneSet(state)), nz];
      }
      continue;
    }
    if (goal && h.state !== 'lunge') {
      const dx = goal[0] - h.body.pos[0]; const dz = goal[1] - h.body.pos[2]; const l = Math.hypot(dx, dz);
      const tx = l > 0.5 ? (dx / l) * speed : 0; const tz = l > 0.5 ? (dz / l) * speed : 0;
      h.body.vel[0] = E.approach(h.body.vel[0], tx, 30 * E.DT); h.body.vel[2] = E.approach(h.body.vel[2], tz, 30 * E.DT);
      if (l > 0.5) h.yaw = Math.atan2(dx, dz);
    } else if (h.state !== 'lunge') { h.body.vel[0] *= 0.7; h.body.vel[2] *= 0.7; }
    E.moveBody(world, h.body, [], E.DT, goneSet(state));
    if (h.body.hitWall && h.body.onGround && speed > 0) h.body.vel[1] = 6;
    if (h.body.pos[1] < world.waterLevel - 3) { h.body.pos = [h.home[0], E.topAt(world, h.home[0], h.home[1]), h.home[1]]; h.body.vel = [0, 0, 0]; }
  }
}

function stepFlocks(state, world) {
  for (const f of state.flocks) {
    if (--f.look <= 0) {
      f.look = 90;
      // fly to a fire within 300 m (the biggest blaze draws them), else home to the well
      let best = null; let n = 0;
      for (const k of Object.keys(state.fire)) {
        if (++n > 400) break;
        const p = colPos(world, Number(k));
        if (Math.hypot(p[0] - f.pos[0], p[2] - f.pos[2]) < 300) { best = [p[0], p[2]]; break; }
      }
      f.target = best;
    }
    const t = f.target || f.home;
    const ground = E.columnHeight(world, t[0], t[1]);
    const ty = (ground > 1e3 ? 10 : ground) + 14;
    const dx = t[0] - f.pos[0]; const dz = t[1] - f.pos[2]; const l = Math.hypot(dx, dz);
    const s = Math.min(l, 11 * E.DT);
    if (l > 0.01) { f.pos[0] += (dx / l) * s; f.pos[2] += (dz / l) * s; }
    f.pos[1] += (ty - f.pos[1]) * 0.03;
  }
}

// ---------------------------------------------------------------- day, wind and storms

const dayPart = (state) => (state.tick % state.cfg.dayTicks) / state.cfg.dayTicks;
const isNight = (state) => dayPart(state) >= 0.65;

function stepStorm(state, world) {
  const c = state.cfg;
  const s = state.storm;
  if (--s.t > 0) return;
  if (s.phase === 'calm') { s.phase = 'gather'; s.t = c.gatherLen; emit(state, 'storm-gather'); return; }
  if (s.phase === 'gather') { s.phase = 'strike'; s.t = c.stormLen; s.strikes = 0; return; }
  if (s.phase === 'strike') { s.phase = 'calm'; s.t = c.stormEvery; emit(state, 'storm-end'); }
}

function stepLightning(state, world) {
  const s = state.storm;
  if (s.phase !== 'strike' || s.strikes >= 3 || s.t % (5 * T) !== 0) return;
  const p = state.hero.body.pos;
  for (let k = 0; k < 30; k++) {
    const a = E.rand(state) * Math.PI * 2; const r = 80 + E.rand(state) * 180;
    const x = p[0] + Math.sin(a) * r; const z = p[2] + Math.cos(a) * r;
    const i = colAt(world, x, z);
    if (!burnable(state, world, i)) continue;
    ignite(state, world, i, 0);
    for (const j of [i + 1, i - 1, i + world.W, i - world.W]) ignite(state, world, j, 0);
    s.strikes++;
    state.strikes.push({ id: `strike${state.tick}`, pos: colPos(world, i), until: state.tick + 60 * T });
    emit(state, 'lightning');
    first(state, 'lightning');
    return;
  }
}

// ---------------------------------------------------------------- step

export function step(state, action) {
  state.events = [];
  if (state.status !== 'running') return state;
  const world = E.worldOf(state);
  const inp = E.readHeroInput(state, action);
  state.tick++;
  state.wind = windNow(state);
  stepStorm(state, world);
  stepLightning(state, world);
  stepFire(state, world);
  stepRegrowThorn(state, world);
  stepPlayer(state, world, inp);
  stepRaiders(state, world);
  E.stepShots(state, world, { gone: goneSet(state) });
  stepHerds(state, world);
  stepHyenas(state, world);
  stepFlocks(state, world);
  state.strikes = state.strikes.filter((s) => s.until > state.tick);
  if (state.tick >= meta.maxTicks) { state.status = 'won'; state.endReason = '一个小时过去了'; }
  return state;
}

// ---------------------------------------------------------------- observe

const MESSAGES = {
  ...E.KIT_MESSAGES,
  strike: '火着了', 'wont-burn': '这里烧不起来：要干草或刺丛', 'no-ember': '没有火种了：去火塘、火眼或火边按 E 取',
  embers: '取了火种', 'embers-full': '火种已经满了', read: '读了刻石，记进手记', reread: '又读了一遍刻石', nothing: '',
  'beat-out': '扑灭了一片火', 'beat-hit': '打中了灰鬣', 'hyena-down': '灰鬣倒下了',
  'raider-burn': '焦匪被火燎了', 'hero:down': '倒下了……',
  burn: '被火燎了 −1', bite: '被灰鬣咬了 −1', 'hard-landing': '摔得太狠 −1（落地前按住 Space 滑翔）',
  knockout: '在最后歇脚的营地醒来', washed: '游得太久，被浪推回了岸上',
  feather: '捡到鸮羽：披风落得更慢', jar: '捡到陶火罐：能多带火种', camp: '在营地歇脚：倒下会在这里醒来',
  'storm-gather': '天暗下来，风大了：干雷暴要来了', 'storm-end': '雷暴过去了', lightning: '一道干雷落进远处的草里',
  stampede: '帚角牛群惊了', 'hyena-crouch': '灰鬣伏低了身子——要扑了', 'hyena-notice': '灰鬣盯上你了',
  goal: '古火盆燃起来了！',
};

const PAINT = new WeakMap();
function paintOf(state) {
  const hit = PAINT.get(state);
  if (hit && hit.version === state.paintVersion) return hit;
  const cells = {};
  for (const k of Object.keys(state.ash)) cells[k] = 'ash';
  for (const k of Object.keys(state.fire)) cells[k] = 'fire';
  const out = { version: state.paintVersion, cells };
  PAINT.set(state, out);
  return out;
}

// smoke marks a fire from afar (not over your head); flames show on the burning columns near you
function smokeColumns(state, world) {
  const buckets = new Map();
  const me = state.hero.body.pos;
  let n = 0;
  for (const k of Object.keys(state.fire)) {
    if (++n > 1200) break;
    const p = colPos(world, Number(k));
    if (Math.hypot(p[0] - me[0], p[2] - me[2]) < 45) continue;
    const key = `${Math.floor(p[0] / 64)},${Math.floor(p[2] / 64)}`;
    const b = buckets.get(key) || { x: 0, y: 0, z: 0, n: 0 };
    b.x += p[0]; b.y += p[1]; b.z += p[2]; b.n++;
    buckets.set(key, b);
  }
  return [...buckets.entries()].filter(([, b]) => b.n >= 3).sort((a, b) => b[1].n - a[1].n).slice(0, 6)
    .map(([key, b]) => ({ id: `smoke-${key}`, kind: 'smoke', shape: 'cone', pos: [b.x / b.n, b.y / b.n + 2, b.z / b.n], yaw: 0, size: [3 + Math.min(8, b.n / 8), 30 + Math.min(40, b.n / 3), 3 + Math.min(8, b.n / 8)], color: '#5f5f66', alpha: 0.45, hostile: false, state: 'rising' }));
}

function flames(state, world) {
  const me = state.hero.body.pos;
  const near = [];
  const c = world.cell; const W = world.W;
  const cx = Math.floor(me[0] / c); const cz = Math.floor(me[2] / c); const R = 20;
  for (let dz = -R; dz <= R; dz++) {
    for (let dx = -R; dx <= R; dx++) {
      const x = cx + dx; const z = cz + dz;
      if (x < 0 || z < 0 || x >= W || z >= world.D) continue;
      const i = z * W + x;
      if (state.fire[i] !== undefined) near.push([dx * dx + dz * dz, i]);
    }
  }
  near.sort((a, b) => a[0] - b[0]);
  // ids are slots, so the shell keeps at most 60 flame meshes
  return near.slice(0, 60).map(([, i], k) => {
    const p = colPos(world, i);
    const f = 0.7 + 0.3 * Math.sin(state.tick / 3 + i);
    return { id: `flame-${k}`, kind: 'flame', shape: 'cone', pos: [p[0], p[1], p[2]], yaw: i, size: [1.4, 1.6 * f + 0.4, 1.4], color: i % 3 ? '#ff8c1a' : '#ffc23d', glow: true, hostile: false, state: 'burning' };
  });
}

const COMPASS = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
function windName(state) {
  const w = state.wind || windNow(state);
  // the wind blows toward dir; its name is where it comes from (z+ is south on the map)
  const from = Math.atan2(-Math.sin(w.dir), Math.cos(w.dir));
  const k = Math.round(((from + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8;
  return `${['南', '西南', '西', '西北', '北', '东北', '东', '东南'][k]}风 ${w.strength.toFixed(1)}`;
}
void COMPASS;

function wallIsBasalt(world, b) {
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const x = b.pos[0] + dx * (b.r + 0.4); const z = b.pos[2] + dz * (b.r + 0.4);
    if (E.columnHeight(world, x, z) > b.pos[1] + 1 && E.materialAt(world, x, z) === 'basalt') return true;
  }
  return false;
}

function promptFor(state, world) {
  const pl = state.hero; const b = pl.body;
  const o = nearestInteract(state, world, b);
  if (o?.kind === 'stone') return state.read.includes(o.id) ? 'E 再读刻石' : 'E 读刻石';
  if (o?.kind === 'brazier' && !state.goalLit) return pl.embers > 0 ? 'L 点燃古火盆' : '要火种才能点燃古火盆';
  if ((o && (o.kind === 'pit' || o.kind === 'well' || (o.kind === 'brazier' && state.goalLit))) || fireNear(state, world, b.pos[0], b.pos[2], 2.2)) {
    return pl.embers < pl.emberMax ? 'E 取火种' : null;
  }
  // the basalt will not be climbed: say so when the player pushes against it
  if (pl.body.hitWall && E.materialAt(world, b.pos[0], b.pos[2]) !== 'basalt' && wallIsBasalt(world, b)) return '黑石烫手爬不上去：找火或火眼的热气';
  return null;
}

export function observe(state) {
  const world = E.worldOf(state);
  const pl = state.hero;
  const b = pl.body;
  const p = b.pos;
  const entities = [];
  for (const h of state.herds) {
    if (!h.alive) continue;
    for (const m of h.members) {
      if (!m.alive || E.distXZ(m.body.pos, p) > NEAR) continue;
      entities.push({ id: m.id, kind: 'broomhorn', pos: m.body.pos.slice(), yaw: m.yaw, size: [1.4, 1.5, 2.2], color: '#a7834f', hostile: false, state: h.flee > 0 ? 'flee' : 'graze' });
    }
  }
  for (const h of state.hyenas) {
    if (E.distXZ(h.body.pos, p) > NEAR) continue;
    if (h.state === 'down' && state.tick - h.downAt > 3 * T) continue;
    entities.push({ id: h.id, kind: 'hyena', name: '灰鬣', shape: 'beast', pos: h.body.pos.slice(), yaw: h.yaw, size: [0.8, 0.9, 1.5], color: '#6b6f78', hostile: true, state: h.state === 'crouch' ? 'tele' : h.state, hp: Math.max(0, h.hp), maxHp: 3, hurt: state.tick - h.hurtAt < 6 * T });
  }
  entities.push(...E.kitEntities(state, p, NEAR));
  for (const f of state.flocks) {
    if (E.distXZ(f.pos, p) > NEAR * 1.5) continue;
    for (let i = 0; i < 7; i++) {
      const a = state.tick / 18 + (i * Math.PI * 2) / 7;
      entities.push({ id: `${f.id}-${i}`, kind: 'finch', shape: 'cone', pos: [f.pos[0] + Math.sin(a) * 5, f.pos[1] + (i % 3) * 0.8, f.pos[2] + Math.cos(a) * 5], yaw: a + Math.PI / 2, size: [0.35, 0.35, 0.6], color: '#ff9f1c', hostile: false, state: 'fly' });
    }
  }
  for (const id of Object.keys(state.thornFire)) {
    const o = E.objectById(world, id);
    if (o && E.distXZ(o.pos, p) <= NEAR) entities.push({ id, kind: 'thorn', shape: 'bush', pos: o.pos.slice(), yaw: 0, size: o.size.slice(), color: '#ff6b1a', glow: true, hostile: false, state: 'burning' });
  }
  entities.push(...smokeColumns(state, world), ...flames(state, world));
  if (state.goalLit && E.objectById(world, 'brazier')) {
    const br = E.objectById(world, 'brazier');
    entities.push({ id: 'brazier-flame', kind: 'flame', shape: 'cone', glow: true, pos: [br.pos[0], br.pos[1] + 1.5, br.pos[2]], yaw: 0, size: [2.6, 5 + Math.sin(state.tick / 4), 2.6], color: '#ffb703', hostile: false, state: 'lit' });
  }
  const messages = [];
  for (const e of state.events) {
    if (MESSAGES[e]) messages.push(MESSAGES[e]);
    else if (e.startsWith('hero:loot:')) { const it = pl.bag.find((i) => i.id === e.slice(10)); if (it) messages.push(`捡到${it.name}`); }
  }
  const dp = dayPart(state);
  const storm = state.storm.phase !== 'calm';
  const daylight = dp < 0.05 ? 0.55 : dp < 0.5 ? 1 : dp < 0.65 ? 0.6 : 0.3;
  const sunA = dp * Math.PI * 2 - Math.PI / 2;
  const biome = E.biomeAt(world, p[0], p[2]);
  const place = E.placesNear(world, p[0], p[2], 4)[0];
  return {
    tick: state.tick,
    tickRate: T,
    status: state.status,
    endReason: state.endReason,
    player: E.heroView(state),
    bag: E.bagView(state),
    resources: [{ id: 'embers', name: '火种', value: pl.embers, max: pl.emberMax }],
    abilities: ['glide', 'strike', 'beat', 'take'],
    entities,
    objectives: [],
    goal: E.objectById(world, 'brazier') ? { label: state.goalLit ? '古火盆已燃' : '点燃火盆台上的古火盆', pos: E.objectById(world, 'brazier').pos.slice(), done: state.goalLit } : null,
    marks: state.strikes.map((s) => ({ id: s.id, label: '雷火', pos: s.pos.slice() })),
    journal: state.journal.map((j) => ({ ...j })),
    prompt: promptFor(state, world),
    region: place ? place.name : biome ? (world.biomeIds.includes(biome) ? BIOME_NAMES[biome] || biome : null) : null,
    events: state.events.slice(),
    messages,
    gone: state.gone.slice(),
    paint: paintOf(state),
    hud: [
      { label: '时辰', value: dp < 0.05 ? '清晨' : dp < 0.5 ? '白天' : dp < 0.65 ? '黄昏' : '夜' },
      { label: '风', value: windName(state) },
      { label: '鸮羽', value: `${pl.feathers}/3` },
      ...(storm ? [{ label: '天', value: state.storm.phase === 'gather' ? '雷暴将至' : '干雷暴' }] : []),
    ],
    sky: {
      color: storm ? '#4b4f5a' : dp < 0.05 ? '#e8b48a' : dp < 0.5 ? '#a9cfe6' : dp < 0.65 ? '#e39a63' : '#1d2338',
      light: storm ? Math.min(0.55, daylight) : daylight,
      bodies: [
        { id: 'sun', dir: [Math.cos(sunA), Math.max(-0.2, Math.sin(Math.PI * Math.min(1, dp / 0.65))) * 0.8 + 0.05, 0.3], size: 4, color: '#fff1c4' },
        ...(isNight(state) ? [{ id: 'moon', dir: [-0.4, 0.6, -0.5], size: 3, color: '#dfe6f2' }] : []),
      ],
    },
  };
}

const BIOME_NAMES = { prairie: '长草原', thorn: '刺林', basalt: '黑石台地', fen: '苇沼' };

export function status(state) {
  return state.status;
}

export function unlockAll(state) {
  const pl = state.hero;
  for (const k of ['knife', 'fork', 'maul', 'sling', 'hide', 'flint']) if (!E.countItem(state, k)) E.giveItem(state, ITEMS[k], true);
  pl.feathers = 3;
  pl.emberMax = state.cfg.embers + 3 * state.cfg.jarEmbers;
  pl.embers = pl.emberMax;
  return state;
}

export function hashState(state) {
  return E.hashValue(state);
}

// ---------------------------------------------------------------- self tests and skill moments

function tinyWorld(extra = {}) {
  return {
    size: [24, 24], cell: 2, waterLevel: -100, quantize: 0.5,
    base: { height: 1, material: 'grass' },
    materials: { grass: { color: '#a9bd5e' }, basalt: { color: '#4b4a52' }, ash: { color: '#333' }, fire: { color: '#f70' } },
    ops: [], objects: [], regions: [], spawn: [24, 24],
    ...extra,
  };
}
const quiet = { herds: 0, packs: 0, first_storm_s: 9999 };

function run(state, n, action = {}) {
  for (let i = 0; i < n; i++) step(state, typeof action === 'function' ? action(i, state) : action);
  return state;
}

function check(name, fn) {
  try {
    const detail = fn();
    return { name, pass: detail === true, detail: detail === true ? '' : String(detail) };
  } catch (e) {
    return { name, pass: false, detail: `threw: ${E.errorWhere(e)}` };
  }
}

function hyenaScene(params, at) {
  const s = init({ ...quiet, ...params }, tinyWorld(), 1);
  s.hyenas.push({ id: 'hy', pack: 0, home: [at[0], at[1]], body: E.makeBody({ pos: [at[0], 1, at[1]], r: 0.45, h: 0.9 }), yaw: 0, state: 'stalk', t: 0, goal: [at[0], at[1]], target: null, hits: 0, hunger: 0, lunge: [0, 0], hp: 3, downT: 0, bit: false, hurtAt: -999, downAt: -999 });
  return s;
}

const WELL_WORLD = () => tinyWorld({
  size: [32, 16],
  ops: [{ op: 'rect', min: [36, 0], max: [64, 32], height: 12, mode: 'set', material: 'basalt' }],
  objects: [{ id: 'w', kind: 'well', pos: [30, 16], size: [3, 1.5, 3], solid: false }],
  spawn: [29, 16],
});

export const moments = [
  {
    id: 'well-breath', name: '趁火眼呼气跳进去，一口气上高台', core: 'fire-lift', ticks: 300,
    // an 11 m cliff behind an ember well that breathes every 4 s; the exhale comes at tick 60
    setup(params) {
      const s = init({ ...quiet, ...params }, WELL_WORLD(), 1);
      s.tick = s.cfg.wellPeriod - 60;
      return s;
    },
    // stand on the well, jump just before the breath, hold the glide up the plume, then drift onto the cliff
    input: (t) => (t < 44 ? {} : t < 82 ? { a: true } : { a: true, move: [1, 0] }),
    done: (s) => s.hero.body.pos[0] > 37 && s.hero.body.pos[1] > 11.5 && s.hero.hp === s.cfg.maxHp,
  },
  {
    id: 'beat-lunge', name: '在灰鬣扑起的一刻扑打', core: 'wild', ticks: 60,
    setup(params) { return hyenaScene(params, [24, 31]); },
    // stand facing it; swing as it leaps (it crouches for 0.6 s once within 5 m, leaps at tick 30, would bite at 42)
    input: (t) => (t < 3 ? { move: [0, 1] } : { atk: t >= 33 && t < 35 }),
    done: (s) => s.hero.hp === s.cfg.maxHp && s.hyenas[0].hits >= 1,
  },
];

export function selfTests() {
  return [
    check('strike: lights dry grass in front and spends an ember; black rock will not burn', () => {
      const s = init({ ...quiet, spread_base: 0, spread_wind: 0 }, tinyWorld({ ops: [{ op: 'rect', min: [0, 24.5], max: [48, 48], height: 1, material: 'basalt' }] }), 1);
      s.hero.yaw = Math.PI; run(s, 2);
      step(s, { b: true });
      const lit = s.fireCount > 0 && s.hero.embers === 0;
      s.hero.embers = 1; s.hero.yaw = 0; run(s, 2);
      const before = s.fireCount;
      step(s, { b: true });
      return lit && s.hero.embers === 1 && s.events.includes('wont-burn') && s.fireCount <= before ? true : `lit ${lit}, embers ${s.hero.embers}, events ${s.events.join(',')}`;
    }),
    check('fire runs downwind much faster than upwind', () => {
      const s = init({ ...quiet, spread_base: 0.02, spread_wind: 0.3 }, tinyWorld({ size: [80, 16], spawn: [10, 4] }), 1);
      const W = E.worldOf(s);
      ignite(s, W, E.cellIndex(W, 80, 12), 0);
      let down = 0; let up = 0;
      s.dryOverride = 1;
      for (let i = 0; i < 200; i++) {
        s.wind = { dir: Math.PI / 2, strength: 2 };
        stepFire(s, W); s.tick++;
      }
      for (const k of [...Object.keys(s.fire), ...Object.keys(s.ash)]) { const x = colPos(W, Number(k))[0]; if (x > 81) down++; if (x < 79) up++; }
      return down > up * 2 + 2 ? true : `downwind ${down}, upwind ${up}`;
    }),
    check('dew: the same fire spreads far less at night than in the afternoon', () => {
      const burnt = (night) => {
        const s = init(quiet, tinyWorld({ size: [64, 64], spawn: [4, 4] }), 3);
        const W = E.worldOf(s);
        s.tick = Math.round(s.cfg.dayTicks * (night ? 0.75 : 0.2));
        for (const [x, z] of [[64, 64], [66, 64], [64, 66], [66, 66]]) ignite(s, W, E.cellIndex(W, x, z), 0);
        for (let i = 0; i < 600; i++) { s.wind = { dir: 0, strength: 1.4 }; stepFire(s, W); s.tick++; }
        return Object.keys(s.ash).length + s.fireCount;
      };
      const day = burnt(false); const night = burnt(true);
      return day > night * 3 ? true : `afternoon ${day} columns, night ${night}`;
    }),
    check('a burned column turns to ash and grows back', () => {
      const s = init({ ...quiet, regrow_s: 5, burn_s: 1, spread_base: 0, spread_wind: 0 }, tinyWorld(), 1);
      const W = E.worldOf(s);
      const i = E.cellIndex(W, 10, 10);
      ignite(s, W, i);
      run(s, 40);
      const ash = s.ash[i] !== undefined && s.fire[i] === undefined;
      run(s, 200);
      return ash && s.ash[i] === undefined && burnable(s, W, i) ? true : `ash ${ash}, after ${s.ash[i]}`;
    }),
    check('gliding caps the fall; feathers slow it more; over a fire the heat lifts the glider', () => {
      const w = tinyWorld({ spawn: [24, 24] });
      const a = init(quiet, w, 1); a.hero.body.pos = [24, 30, 24];
      run(a, 40, { a: true });
      const fall = -a.hero.body.vel[1];
      const b = init(quiet, w, 1); b.hero.body.pos = [24, 30, 24]; b.hero.feathers = 3;
      run(b, 40, { a: true });
      const c = init({ ...quiet, burn_s: 60, spread_base: 0, spread_wind: 0 }, w, 1); c.hero.body.pos = [24, 12, 24];
      const W = E.worldOf(c);
      for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) ignite(c, W, E.cellIndex(W, 24 + dx * 2, 24 + dz * 2));
      c.wind = { dir: 0, strength: 0 };
      const y0 = c.hero.body.pos[1];
      run(c, 30, (i, st) => { st.wind = { dir: 0, strength: 0 }; return { a: true }; });
      return fall <= 3.01 && -b.hero.body.vel[1] < fall - 0.5 && c.hero.body.pos[1] > y0 ? true : `fall ${fall.toFixed(2)}, feathered ${(-b.hero.body.vel[1]).toFixed(2)}, lifted ${y0} -> ${c.hero.body.pos[1].toFixed(2)}`;
    }),
    check('an ember well lifts strongly only while it breathes out', () => {
      const lift = (offset) => {
        const s = init(quiet, WELL_WORLD(), 1);
        s.tick = s.cfg.wellPeriod * 3 + offset;
        s.hero.body.pos = [30, 6, 16];
        const y0 = s.hero.body.pos[1];
        run(s, 20, { a: true });
        return s.hero.body.pos[1] - y0;
      };
      const out = lift(-2); const inn = lift(60);
      return out > 1 && inn < out - 1 ? true : `exhale ${out.toFixed(2)} m, between ${inn.toFixed(2)} m`;
    }),
    check('beat: a swing of the staff puts out the fire in front', () => {
      const s = init({ ...quiet, burn_s: 60, spread_base: 0, spread_wind: 0 }, tinyWorld(), 1);
      const W = E.worldOf(s);
      s.hero.yaw = 0; s.hero.body.pos = [24, 1, 22.6]; run(s, 2);
      const i = E.cellIndex(W, 24, 25.6);
      ignite(s, W, i);
      const seen = [];
      step(s, { atk: true }); seen.push(...s.events);
      run(s, 8, (k, st) => { seen.push(...st.events); return {}; });
      seen.push(...s.events);
      return s.fire[i] === undefined && seen.includes('beat-out') && seen.includes('verb:beat') ? true : `fire ${s.fire[i]}, events ${seen.join(',')}`;
    }),
    check('a hyena crouches before it leaps (a telegraph), and its bite hurts', () => {
      const s = hyenaScene({}, [24, 31]);
      let crouchAt = -1; let hurtAt = -1;
      run(s, 120, (i, st) => { if (crouchAt < 0 && st.hyenas[0].state === 'crouch') crouchAt = i; if (hurtAt < 0 && st.hero.hp < st.cfg.maxHp) hurtAt = i; return {}; });
      return crouchAt >= 0 && hurtAt > crouchAt + 12 ? true : `crouch at ${crouchAt}, hurt at ${hurtAt}`;
    }),
    check('a hyena will not come near a fire: a flame beside you keeps it off', () => {
      const s = hyenaScene({ burn_s: 60, spread_base: 0, spread_wind: 0 }, [24, 31]);
      const W = E.worldOf(s);
      ignite(s, W, E.cellIndex(W, 24, 28));
      run(s, 150);
      return s.hero.hp === s.cfg.maxHp && s.hyenas[0].state === 'flee' || (s.hero.hp === s.cfg.maxHp && s.hyenas[0].state !== 'lunge') ? true : `hp ${s.hero.hp}, hyena ${s.hyenas[0].state}`;
    }),
    check('a herd smells fire, stampedes away from it, and flattens thorn on the way', () => {
      const w = tinyWorld({ size: [64, 24], spawn: [10, 24], objects: [] });
      const s = init({ ...quiet, burn_s: 60, spread_base: 0, spread_wind: 0 }, { ...w, scatter: [{ kind: 'thorn', count: 30, spacing: 2.5, size: [2, 1.5, 2] }] }, 1);
      const W = E.worldOf(s);
      const at = [60, 24];
      s.herds.push({ id: 'h', alive: true, center: at.slice(), goal: at.slice(), flee: 0, fleeDir: [1, 0], respawn: 0, members: [0, 1, 2].map((k) => ({ id: `m${k}`, off: [k * 2 - 2, 0], alive: true, yaw: 0, body: E.makeBody({ pos: [at[0] + k * 2 - 2, 1, at[1]], r: 0.7, h: 1.5, mass: 4 }) })) });
      ignite(s, W, E.cellIndex(W, 40, 24));
      run(s, 150);
      const h = s.herds[0];
      return s.events.length >= 0 && h.center[0] > 70 && s.gone.some((id) => id.startsWith('thorn')) ? true : `herd x ${h.center[0].toFixed(1)}, trampled ${s.gone.length}`;
    }),
    check('take: embers at a camp fire pit; reading a carved stone writes the journal', () => {
      const w = tinyWorld({ sites: [{ id: 'camp', name: '牧人营地', at: [[24, 24]], rotate: false, parts: [{ kind: 'pit', at: [0, 2], size: [2, 1, 2], solid: false }, { kind: 'stone', at: [4, 0], size: [0.8, 1.8, 0.8] }] }], spawn: [10, 10] });
      const s = init(quiet, w, 1);
      s.hero.embers = 0;
      s.hero.body.pos = [24, 1, 24.6]; run(s, 2);
      step(s, { use: true });
      const got = s.hero.embers === s.hero.emberMax;
      s.hero.body.pos = [26.8, 1, 24]; run(s, 2);
      step(s, { use: true });
      return got && s.journal.some((j) => j.id === 'camp-1-2') ? true : `embers ${s.hero.embers}, journal ${s.journal.map((j) => j.id).join(',')}`;
    }),
    check('a knockout wakes you at the last camp with full health; flames cost at most 1 hp per 0.8 s', () => {
      const s = init({ ...quiet, burn_s: 60, spread_base: 0, spread_wind: 0 }, tinyWorld(), 1);
      const W = E.worldOf(s);
      s.hero.home = [8, 1, 8];
      ignite(s, W, E.cellIndex(W, 24, 24));
      run(s, 24);
      const after24 = s.cfg.maxHp - s.hero.hp;
      run(s, 200);
      return after24 <= 1 && s.hero.knockouts >= 1 && E.distXZ(s.hero.body.pos, [8, 1, 8]) < 3 ? true : `lost in 24 ticks ${after24}, knockouts ${s.hero.knockouts}, at ${s.hero.body.pos.map((v) => v.toFixed(1))}`;
    }),
    check('deep water: the player floats, and swimming into a bank climbs out', () => {
      const w = tinyWorld({ waterLevel: 0, base: { height: -3, material: 'grass' }, ops: [{ op: 'rect', min: [30, 0], max: [48, 48], height: 1, mode: 'set', material: 'grass' }], spawn: [20, 24] });
      const s = init(quiet, w, 1);
      run(s, 60);
      const floats = s.hero.mode === 'swim' && Math.abs(s.hero.body.pos[1] + 0.7) < 0.2;
      run(s, 150, { move: [1, 0] });
      return floats && s.hero.body.onGround && s.hero.body.pos[0] > 30 ? true : `floats ${floats} (y ${s.hero.body.pos[1].toFixed(2)}, ${s.hero.mode}), then at x ${s.hero.body.pos[0].toFixed(1)} on ground ${s.hero.body.onGround}`;
    }),
    check('a long drop hurts without the cloak; gliding down does not', () => {
      const a = init(quiet, tinyWorld(), 1); a.hero.body.pos = [24, 16, 24]; run(a, 60);
      const b = init(quiet, tinyWorld(), 1); b.hero.body.pos = [24, 16, 24]; run(b, 120, { a: true });
      return a.hero.hp === a.cfg.maxHp - 1 && b.hero.hp === b.cfg.maxHp ? true : `free fall hp ${a.hero.hp}, glide hp ${b.hero.hp}`;
    }),
    check('a dry storm darkens first, then lightning lights grass far from the player', () => {
      const s = init({ ...quiet, first_storm_s: 1 }, tinyWorld({ size: [200, 200], spawn: [200, 200] }), 1);
      run(s, 40 * T);
      const far = s.strikes.length ? E.distXZ(s.strikes[0].pos, s.hero.body.pos) : 0;
      return s.firsts.includes('lightning') && far > 60 ? true : `strikes ${s.strikes.length}, distance ${far.toFixed(0)}`;
    }),
    check('a raider winds up before it strikes; staff swings knock it down and it drops what it carried', () => {
      const s = init(quiet, tinyWorld(), 1);
      E.addFoe(s, { ...RAIDERS[0], drops: [{ item: ITEMS.knife, chance: 1 }] }, [24, 1, 27], 'r1');
      let windup = -1; let hurtAt = -1;
      run(s, 90, (i, st) => { if (windup < 0 && st.foes[0].state === 'windup') windup = i; if (hurtAt < 0 && st.hero.hp < st.cfg.maxHp) hurtAt = i; return {}; });
      const telegraph = windup >= 0 && hurtAt > windup + 6;
      // now fight back: face it and swing until it is down, then walk over the drop
      const s2 = init(quiet, tinyWorld(), 1);
      E.addFoe(s2, { ...RAIDERS[0], drops: [{ item: ITEMS.knife, chance: 1 }] }, [24, 1, 26.5], 'r1');
      run(s2, 150, (i, st) => ({ atk: i % 14 < 2, move: st.foes[0].state === 'down' && st.loot.length ? [st.loot[0].pos[0] - st.hero.body.pos[0], st.loot[0].pos[2] - st.hero.body.pos[2]] : [0, 0] }));
      const down = s2.foes[0].state === 'down';
      return telegraph && down && E.countItem(s2, 'knife') === 1 ? true : `windup at ${windup}, hurt at ${hurtAt}, raider ${s2.foes[0].state} hp ${s2.foes[0].hp}, knife ${E.countItem(s2, 'knife')}`;
    }),
    check('fire burns a raider standing in it', () => {
      const s = init({ ...quiet, burn_s: 60, spread_base: 0, spread_wind: 0 }, tinyWorld({ spawn: [6, 6] }), 1);
      const W = E.worldOf(s);
      const f = E.addFoe(s, { ...RAIDERS[2], notice: 1, roam: 0 }, [30, 1, 30], 'r1');
      ignite(s, W, E.cellIndex(W, 30, 30));
      run(s, 3 * T + 2);
      return f.hp < f.maxHp ? true : `hp ${f.hp}/${f.maxHp}`;
    }),
    check('the body climbs a grass cliff while stamina lasts, but not the hot basalt', () => {
      const climbTo = (material) => {
        const s = init(quiet, tinyWorld({ size: [24, 16], spawn: [20, 16], ops: [{ op: 'rect', min: [24, 0], max: [48, 32], height: 7, mode: 'set', material }] }), 1);
        let top = 0;
        run(s, 150, (i, st) => { top = Math.max(top, st.hero.body.pos[1]); return { move: [1, 0] }; });
        return top;
      };
      const grass = climbTo('grass'); const basalt = climbTo('basalt');
      return grass >= 6.9 && basalt < 2 ? true : `grass cliff reached ${grass.toFixed(1)} m, basalt ${basalt.toFixed(1)} m`;
    }),
    check('eating a roasted root (key 2) heals; armor found takes part of a bite', () => {
      const s = init(quiet, tinyWorld(), 1);
      s.hero.hp = 2;
      step(s, { slot: 2 });
      const healed = s.hero.hp === 4 && E.countItem(s, 'root') === 1;
      E.giveItem(s, ITEMS.hide);
      s.hero.hp = 5; s.hero.invuln = 0;
      E.hurtHero(s, 2, null);
      return healed && s.hero.hp === 3.5 ? true : `healed ${healed} (hp ${s.hero.hp})`;
    }),
    check('lighting the old brazier: the goal is done, its flame lifts and gives embers', () => {
      const s = init(quiet, tinyWorld({ objects: [{ id: 'brazier', kind: 'brazier', pos: [24, 1, 27], size: [3, 2, 3], solid: false }] }), 1);
      s.hero.yaw = 0; run(s, 2);
      step(s, { b: true });
      s.hero.embers = 0;
      step(s, {}); step(s, { use: true });
      return s.goalLit && observe(s).goal.done && s.hero.embers > 0 ? true : `lit ${s.goalLit}, embers ${s.hero.embers}`;
    }),
  ];
}
