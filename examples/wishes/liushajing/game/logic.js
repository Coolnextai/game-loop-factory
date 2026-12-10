import * as E from './engine/index.js';

// 流沙井 (Quicksand Wells)
// A desert city-state the wind carries away. Wind turns 90 degrees clockwise every two
// minutes and the whole dune field walks with it, burying well mouths and gate doors and
// scouring them out again. Water lies on a fixed underground line: dig the sand down to it
// and a spring wells up for a few minutes. The three qanat wells feed the cistern under the
// water tower 400 m west of the spawn camp; when all three are open the tower's leeward foot
// seeps, and a storm-piled sand ramp there stays wet and walkable long enough to climb.
//
// 井口那一圈井淤算在井上，不跟脚下的地面走：盐壳盆地上的三眼水脉井照样三下就开。

const T = E.TICK_RATE;
const TAU = Math.PI * 2;
const NEAR = 220;
const num = (p, k, d) => (Number.isFinite(p && p[k]) ? p[k] : d);

export const meta = {
  id: 'liusha-jing',
  contract: 'openworld/2',
  engine: '0.4.1',
  hero: true,
  tickRate: T,
  verbs: ['dig', 'sandcloak', 'fling', 'harden', 'draw'],
  controls: {
    a: '跳；从沙坡上落下来沙会接住你',
    b: '掘：挖沙、挖开被沙埋住的城门与井口——井口那圈井淤压在盐壳上也照样三下挖得开',
    x: '按住伏沙：没入沙下，让风把你带走，每 6 秒 1 水',
    y: '凝沙：花 1 水，把一片沙浇成二十五秒的硬壳',
  },
  heroVerbs: { atk: 'fling', use: 'draw' },
  maxTicks: T * 60 * 60,
};

export const phases = [
  { id: 'day', name: '白天', recurs: true },
  { id: 'night', name: '夜', recurs: true },
  { id: 'storm', name: '沙暴', recurs: true },
];

export function setPhase(state, id) {
  const c = state.cfg;
  if (id === 'night') state.tick = Math.ceil(state.tick / c.dayTicks) * c.dayTicks + Math.round(c.dayTicks * 0.8);
  if (id === 'day') state.tick = Math.floor(state.tick / c.dayTicks) * c.dayTicks + Math.round(c.dayTicks * 0.3);
  if (id === 'storm') state.storm = { phase: 'storm', t: Math.round(c.stormLenMax * T), dir: state.windDir, hitT: 0 };
  return state;
}

// ------------------------------------------------------------------ things to carry

const ITEMS = {
  hoe: { id: 'hoe', name: '沙锄', kind: 'weapon', type: 'heavy', dmg: 2, reach: 2, color: '#8a6a43', text: '掘井人的锄：挖沙，也砸人；抡起来慢，落下去了不起' },
  spear: { id: 'spear', name: '蜥骨矛', kind: 'weapon', type: 'spear', dmg: 2, reach: 2.9, color: '#e8dfc6', text: '骑手的长矛，远一步就是安全一步' },
  saber: { id: 'saber', name: '盐蚀弯刀', kind: 'weapon', type: 'blade', dmg: 2.5, color: '#cfc6ae', text: '刃上全是盐蚀的坑，但快' },
  maul: { id: 'maul', name: '井霸的重锤', kind: 'weapon', type: 'heavy', dmg: 4, reach: 2.2, color: '#5a4a42', text: '抢水抢出来的家伙，一下就把人砸进沙里' },
  saltplate: { id: 'saltplate', name: '盐板甲', kind: 'armor', def: 0.3, color: '#efeade', text: '盐壳下挖出来的甲片，硬，也沉' },
  lizardhide: { id: 'lizardhide', name: '蜥皮衣', kind: 'armor', def: 0.15, mods: { speed: 0.06, climb: 1 }, color: '#9a8a5a', text: '轻，滑，沙不容易沾上' },
  windeye: { id: 'windeye', name: '风眼石', kind: 'charm', mods: { stamina: 40 }, color: '#cfe4ea', text: '贴在胸口，风一过它就凉，气更长：从豁口一口气爬到塔顶' },
  sandbell: { id: 'sandbell', name: '沙铃', kind: 'charm', mods: { stamina: 20, speed: 0.04 }, color: '#c8a24a', text: '商队的铃，沙暴来前半小时自己会响' },
  secondskin: { id: 'secondskin', name: '双囊水袋', kind: 'charm', color: '#8a6a4a', text: '水从 6 涨到 10：一袋够把上塔那道沙坡的三处松沙一次浇完' },
  pick: { id: 'pick', name: '宽头沙锄', kind: 'charm', color: '#a08050', text: '锄头宽了一寸：黑砾上也挖得动，水脉井两下就开' },
  meat: { id: 'meat', name: '蜥肉干', kind: 'food', heal: 2, color: '#a06a4a', text: '咸得发苦，回两点生命' },
  dates: { id: 'dates', name: '沙枣', kind: 'food', heal: 1, color: '#b06a3a', text: '河床边上的，甜，回一点生命' },
  salt: { id: 'salt', name: '盐块', kind: 'food', heal: 1, color: '#efeade', text: '能回一点血；扔给沙蜥，它会跪下让你骑' },
  ledger: { id: 'ledger', name: '湿了的账本', kind: 'thing', color: '#b0a080', text: '商队记的水账' },
};
const copy = (k) => ({ ...ITEMS[k] });

const RAIDER_SKIRM = { type: 'skirmisher', name: '沙蜥盗', kind: 'raider', color: '#7a4f38', hp: 5, dmg: 1, drops: [{ item: copy('spear'), chance: 0.35 }, { item: copy('saber'), chance: 0.3 }, { item: copy('salt'), chance: 0.4 }] };
const RAIDER_SLING = { type: 'archer', name: '沙蜥投索手', kind: 'raider', color: '#6a5040', hp: 4, dmg: 1, weapon: 'bow', drops: [{ item: copy('sling'), chance: 0.35 }, { item: copy('salt'), chance: 0.5 }] };
const RAIDER_BRUTE = { type: 'brute', name: '井霸', kind: 'raider', color: '#4e3a2c', hp: 8, dmg: 2, drops: [{ item: copy('maul'), chance: 0.5 }, { item: copy('lizardhide'), chance: 0.3 }, { item: copy('salt'), chance: 0.6 }] };
const LIZARD_FOE = { type: 'beast', name: '沙蜥', kind: 'lizard', color: '#b8a06a', hp: 4, dmg: 1, drops: [{ item: copy('lizardhide'), chance: 0.3 }, { item: copy('meat'), chance: 0.4 }, { item: copy('salt'), chance: 0.3 }] };

const TRACK = new Set(['wellrim', 'wellsilt', 'door', 'stela', 'burrow', 'wellpost', 'wetring']);
const OBS_SHAPE = { wellrim: 'ring', wellsilt: 'ring', wetring: 'ring', door: 'box', stela: 'box', wellpost: 'pillar', burrow: 'dome' };
const WELL_KINDS = new Set(['wellrim', 'wellsilt']);
const DIG_TARGET_KINDS = new Set(['wellrim', 'wellsilt', 'door', 'burrow']);
const isWell = (o) => !!o && WELL_KINDS.has(o.kind);
const BIOME_NAMES = { saltpan: '盐壳盆地', dunesea: '流丘海', yardang: '风蚀石林', wadi: '干河床', gravel: '黑砾漠' };
const WIND_NAMES = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];

// ------------------------------------------------------------------ small helpers

const emit = (state, e) => { state.events.push(e); };
const GONESET = new WeakMap();
function goneSet(state) {
  let c = GONESET.get(state);
  if (!c || c.ver !== state.goneVer) { c = { ver: state.goneVer, set: new Set(state.gone) }; GONESET.set(state, c); }
  return c.set;
}
const dayPart = (state) => (state.tick % state.cfg.dayTicks) / state.cfg.dayTicks;
const isNight = (state) => dayPart(state) >= 0.62;

function walkable(world, x, z) {
  const h = E.columnHeight(world, x, z);
  if (!Number.isFinite(h) || h > 1e3) return false;
  if (E.materialAt(world, x, z) === 'water') return false;
  if (h < world.waterLevel + 0.2) return false;
  return true;
}

function findSpot(state, world, biome, radius) {
  const p = state.hero ? state.hero.body.pos : world.spawn;
  for (let k = 0; k < 36; k++) {
    const a = E.rand(state) * TAU;
    const r = 28 + E.rand(state) * radius;
    const x = E.clamp(p[0] + Math.sin(a) * r, 6, world.sizeM[0] - 6);
    const z = E.clamp(p[2] + Math.cos(a) * r, 6, world.sizeM[1] - 6);
    if (biome && E.biomeAt(world, x, z) !== biome) continue;
    if (!walkable(world, x, z)) continue;
    return [x, z];
  }
  return null;
}

// ------------------------------------------------------------------ the dune field

function sandValue(state, world, x, z) {
  const L = state.cfg.duneLength;
  const u = Math.sin(state.windDir);
  const v = Math.cos(state.windDir);
  return state.cfg.sandAmp * Math.sin((((x * u + z * v) - state.sandClock) / L) * TAU);
}

function sandAtObject(state, world, o) {
  const bio = E.biomeAt(world, o.pos[0], o.pos[2]);
  const f = bio === 'gravel' ? 0.05 : bio === 'saltpan' ? 0.5 : bio === 'yardang' ? 0.6 : bio === 'wadi' ? 0.75 : 1;
  return sandValue(state, world, o.pos[0], o.pos[2]) * f + (state.surgeM || 0);
}

function heightAbove(state, world, o) {
  if (o.kind === 'door') return 1.4;
  const g = E.columnHeight(world, o.pos[0], o.pos[2]);
  const top = o.pos[1] + (o.size ? o.size[1] : 1);
  return Math.max(0.5, top - (Number.isFinite(g) ? g : 0));
}

function buriedBy(state, world, o) {
  const h = heightAbove(state, world, o);
  const sand = sandAtObject(state, world, o) - (state.dug[o.id] || 0);
  return sand > h - 0.4;
}

function isSandAt(state, world, pos) {
  const m = E.materialAt(world, pos[0], pos[2]);
  return m === 'sand' || m === 'sandcrest' || m === 'buried' || m === null;
}

function cellKey(world, x, z) {
  const cx = Math.floor(x / world.cell);
  const cz = Math.floor(z / world.cell);
  if (cx < 0 || cz < 0 || cx >= world.W || cz >= world.D) return -1;
  return cz * world.W + cx;
}

function windName(state) {
  const from = Math.atan2(-Math.sin(state.windDir), -Math.cos(state.windDir));
  const k = Math.round(((from + TAU) % TAU) / (Math.PI / 4)) % 8;
  return WIND_NAMES[k] + '风';
}

// ------------------------------------------------------------------ init

export function init(params, spec, seed) {
  const world = E.loadWorld(spec);
  const cfg = {
    speed: num(params, 'player_speed', 5.5),
    jump: num(params, 'jump_speed', 8.6),
    climb: num(params, 'climb_speed', 3.2),
    maxHp: Math.round(num(params, 'max_hp', 5)),
    digCost: num(params, 'dig_cost', 12),
    digDepth: num(params, 'dig_depth', 1.2),
    dugDecay: num(params, 'dug_decay', 0.03),
    waterMax: Math.round(num(params, 'water_max', 6)),
    waterStart: Math.round(num(params, 'water_start', 4)),
    drawTicks: Math.max(6, Math.round(num(params, 'draw_s', 3) * T)),
    cloakEnter: num(params, 'cloak_enter_s', 1.2),
    cloakWaterTicks: Math.max(10, Math.round(num(params, 'cloak_water_s', 6) * T)),
    crustTicks: Math.round(num(params, 'crust_s', 25) * T),
    pitTicks: Math.round(num(params, 'pit_s', 12) * T),
    turnTicks: Math.max(30, Math.round(num(params, 'wind_turn_s', 120) * T)),
    dayTicks: Math.max(300, Math.round(num(params, 'day_s', 360) * T)),
    firstStorm: Math.round(num(params, 'first_storm_s', 100) * T),
    stormEvery: Math.round(num(params, 'storm_every_s', 180) * T),
    stormLenMin: num(params, 'storm_len_min_s', 15),
    stormLenMax: num(params, 'storm_len_max_s', 40),
    gatherLen: Math.round(num(params, 'storm_warn_s', 6) * T),
    stormPile: num(params, 'storm_pile', 0.1),
    surgeSettle: num(params, 'surge_settle', 0.02),
    sandAmp: num(params, 'sand_amp', 2.2),
    duneLength: Math.max(6, num(params, 'dune_length', 30)),
    sandSpeed: num(params, 'sand_speed', 0.1),
    stormSand: num(params, 'storm_sand', 12),
    seepScour: num(params, 'seep_scour', 1.1),
    notice: num(params, 'raider_notice', 40),
    raiderBands: Math.round(num(params, 'raider_bands', 7)),
    lizardPacks: Math.round(num(params, 'lizard_packs', 8)),
    rampWet: Math.round(num(params, 'ramp_wet_s', 240) * T),
    rampDry: Math.round(num(params, 'ramp_dry_s', 45) * T),
  };
  const rng = E.seedRng(seed);
  const spawn = world.spawn ? world.spawn.slice()
    : [world.sizeM[0] / 2, E.columnHeight(world, world.sizeM[0] / 2, world.sizeM[1] / 2), world.sizeM[1] / 2];
  const state = {
    worldId: world.id,
    rng,
    tick: 0,
    cfg,
    status: 'running',
    endReason: null,
    hero: Object.assign(E.makeHero({ pos: spawn, maxHp: cfg.maxHp, speed: cfg.speed, jump: cfg.jump, climb: cfg.climb, items: [copy('hoe'), { ...ITEMS.dates, count: 2 }, { ...ITEMS.salt, count: 3 }] }), {
      yaw: Math.PI,
      water: cfg.waterStart,
      maxWater: cfg.waterMax,
      cloaked: false,
      cloakHold: 0,
      cloakDrain: 0,
      cloakDry: 0,
      drawT: 0,
      home: spawn.slice(),
      safe: spawn.slice(),
      downT: 0,
      mount: null,
      sheltered: false,
    }),
    foes: [],
    loot: [],
    shots: [],
    windDir: 0,
    sandClock: 0,
    turnT: cfg.turnTicks,
    surgeM: 0,
    surgeRate: 0,
    storm: { phase: 'calm', t: cfg.firstStorm, dir: 0, hitT: 0 },
    dug: {},
    crust: {},
    pit: null,
    slide: null,
    seeps: [],
    people: [],
    lizards: [],
    falcons: [],
    wells: {},
    qanatOpen: [],
    qanatDigs: {},
    qanatAll: false,
    ramp: null,
    cisternT: 0,
    journal: [],
    read: [],
    firsts: [],
    goalDone: false,
    paintVersion: 0,
    events: [],
    msgs: [],
    msgLast: {},
    gone: [],
    goneVer: 0,
  };
  addJournal(state, 'start', '醒在盐壳上',
    '你背着一只水袋、扛着一把沙锄，在盐壳盆地的井边醒来。L 掘沙：挖开被沙埋住的井口，也挖坑躲沙暴——井口那圈井淤算在井上，不跟脚下的地面走，盐壳上的水脉井照样三下就开，挖不动的永远是地面。按住 U 伏沙：没入沙下，随风走，每 6 秒 1 水。I 凝沙：花 1 水，把一片沙浇成二十五秒的硬壳。E 汲水、读刻石、骑上跪着的沙蜥；J 的每一击都会扇出一片沙。风每两分钟转一次向，沙丘把井口埋掉又刨出来。城邦另一头四百米外那座五十五米的水塔一直露在沙外：先挖开三眼水脉井，把水袋灌满，等一场沙暴在塔基堆起沙坡，顺着它走上去开闸。');
  spawnLife(state, world);
  return state;
}

function addJournal(state, id, title, text) {
  if (state.journal.some((j) => j.id === id)) return false;
  state.journal.push({ id, title, text });
  return true;
}

const FIRSTS = {
  storm: ['沙暴', '地平线上一堵褐色的墙压过来：站在里面每秒掉气力，每四秒掉一点血。挖个坑（L）、钻进毡帐、躲到墙的背风面就没事。'],
  turn: ['风转', '风每两分钟顺时针转九十度，整片沙丘跟着换方向：刚才被埋的东西开始往外冒，另一些开始沉下去。'],
  buried: ['被埋的井口', '井口没进沙下就一滴不出，也看不见；沙谷走过去，它自己又冒出来。对着埋沙按三下 L，也能挖开。'],
  wellsilt: ['井淤', '井口那一圈井淤算在井上，不跟脚下的地面走：盐壳、黑砾、风蚀岩上的井口都一样，L 三下就开。挖不动的永远是地面，不是井。'],
  spring: ['时泉', '沙被刨到水线以下的任何地方，泉自己就冒出来，只存在三五分钟；风隼会先在上面打转。'],
  ride: ['骑沙蜥', '扔一块盐给沙蜥，它会跪下二十秒，这时候按 E 就能骑上去：沙上快得多，还能横穿沙丘。'],
  ramp: ['塔基沙坡', '沙暴在塔的背风面堆起一道沙坡，坡顶接上塔身二十二米的豁口。干沙一分钟就滑平；三眼水脉井都开着，坡脚渗水，湿沙站得住四分钟。'],
  qanatAll: ['三眼齐开', '暗渠把水送到塔底水柜，从基座渗出来：塔基那圈沙是深色的湿沙，风搬不动它。'],
  goal: ['开闸', '闸门开了，水顺着石阶流下去。今晚城里每一口井都会满。'],
};
function first(state, key) {
  if (state.firsts.includes(key)) return;
  state.firsts.push(key);
  const it = FIRSTS[key];
  if (it) addJournal(state, 'first-' + key, it[0], it[1]);
  emit(state, 'journal:' + key);
}

function spawnLife(state, world) {
  const c = state.cfg;
  const places = world.places || [];
  const wells = places.filter((p) => p.site === 'well' || p.site === 'camp' || p.site === 'qanatwell');
  let r = 0;
  for (let i = 0; i < wells.length && i < c.raiderBands; i++) {
    const pl = wells[i];
    const cnt = 3 + (i % 2);
    for (let k = 0; k < cnt; k++) {
      const a = (k / cnt) * TAU + 0.6;
      const x = pl.pos[0] + Math.sin(a) * (7 + (i % 3) * 2);
      const z = pl.pos[2] + Math.cos(a) * (7 + (i % 3) * 2);
      if (!walkable(world, x, z)) continue;
      const def = k === cnt - 1 ? RAIDER_BRUTE : (k === 1 ? RAIDER_SLING : RAIDER_SKIRM);
      E.addFoe(state, { ...def, roam: 18, respawn: 240, notice: c.notice }, [x, E.topAt(world, x, z) + 0.1, z], 'raider' + (++r));
    }
  }
  const base = world.spawn || [world.sizeM[0] / 2, 0, world.sizeM[1] / 2];
  const extra = [RAIDER_SKIRM, LIZARD_FOE, RAIDER_SLING];
  for (let k = 0; state.foes.length < 3 && k < 14; k++) {
    const a = (k / 6) * TAU + 0.9;
    const x = base[0] + Math.sin(a) * (16 + 4 * k);
    const z = base[2] + Math.cos(a) * (16 + 4 * k);
    if (!walkable(world, x, z)) continue;
    E.addFoe(state, { ...extra[k % 3], roam: 16, respawn: 240, notice: c.notice }, [x, E.topAt(world, x, z) + 0.1, z], 'foe' + (++r));
  }
  let lz = 0;
  for (let i = 0; i < c.lizardPacks; i++) {
    const at = findSpot(state, world, 'dunesea', 340) || findSpot(state, world, null, 300);
    if (!at) continue;
    const n = 3 + E.randInt(state, 4);
    for (let k = 0; k < n; k++) {
      const x = at[0] + (E.rand(state) * 2 - 1) * 7;
      const z = at[1] + (E.rand(state) * 2 - 1) * 7;
      if (!walkable(world, x, z)) continue;
      E.addFoe(state, { ...LIZARD_FOE, roam: 12, respawn: 200, notice: 6 }, [x, E.topAt(world, x, z) + 0.1, z], 'lizard' + (++lz));
    }
  }
  // people: traders along the gravel, wardens on the city wells
  let n = 0;
  for (const pl of places.filter((p) => p.site === 'camp').slice(0, 3)) {
    for (let i = 0; i < 4; i++) {
      const x = pl.pos[0] + Math.sin(i * 1.7) * 3.5;
      const z = pl.pos[2] + Math.cos(i * 1.7) * 3.5;
      if (!walkable(world, x, z)) continue;
      state.people.push({ id: 'trader' + (++n), kind: 'trader', name: '牵驼人', color: '#b09a72', home: [pl.pos[0], pl.pos[2]], pos: [x, E.topAt(world, x, z), z], yaw: 0, move: 0, t: E.randInt(state, 90) });
    }
  }
  for (const pl of wells.slice(0, 5)) {
    for (let i = 0; i < 2; i++) {
      const a = (i / 2) * TAU;
      const x = pl.pos[0] + Math.sin(a) * 4;
      const z = pl.pos[2] + Math.cos(a) * 4;
      if (!walkable(world, x, z)) continue;
      state.people.push({ id: 'warden' + (++n), kind: 'warden', name: '井监', color: '#c8c0a8', home: [pl.pos[0], pl.pos[2]], pos: [x, E.topAt(world, x, z), z], yaw: a, move: 0, t: E.randInt(state, 90) });
    }
  }
  // tameable hatchlings at the nests
  let hi = 0;
  for (const pl of places.filter((p) => p.site === 'nest')) {
    const x = pl.pos[0] + 2;
    const z = pl.pos[2] - 2;
    if (!walkable(world, x, z)) continue;
    state.lizards.push({ id: 'hatch' + (++hi), name: '幼蜥', pos: [x, E.topAt(world, x, z), z], yaw: 0, state: 'bask', t: 0, home: [x, z], ridden: false });
  }
  // falcons circle open water
  const water = places.filter((p) => p.site === 'well' || p.site === 'seep' || p.site === 'qanatwell' || p.site === 'watertower');
  for (let i = 0; i < 18; i++) {
    const pl = water[i % Math.max(1, water.length)];
    const hx = pl ? pl.pos[0] : base[0];
    const hz = pl ? pl.pos[2] : base[2];
    state.falcons.push({ id: 'falcon' + (i + 1), home: [hx, hz], pos: [hx, (pl ? pl.pos[1] : 4) + 16, hz], a: E.rand(state) * TAU, r: 12 + E.rand(state) * 30 });
  }
  // what lies in the sites
  const finds = [];
  for (const pl of places) {
    if (pl.site === 'wreck') finds.push([copy('secondskin'), pl]);
    else if (pl.site === 'dome') finds.push([copy('saltplate'), pl]);
    else if (pl.site === 'pillar') finds.push([copy('windeye'), pl]);
    else if (pl.site === 'camp') finds.push([{ ...ITEMS.dates, count: 2 }, pl]);
    else if (pl.site === 'stela') finds.push([copy('ledger'), pl]);
    else if (pl.site === 'nest') finds.push([{ ...ITEMS.salt, count: 2 }, pl]);
    else if (pl.site === 'watertower') finds.push([copy('saber'), pl]);
  }
  let dropped = 0;
  for (const [item, pl] of finds) {
    if (dropped++ > 24) break;
    const x = pl.pos[0] + 2.4;
    const z = pl.pos[2] + 1.6;
    if (!walkable(world, x, z)) continue;
    E.dropLoot(state, item, [x, E.topAt(world, x, z) + 0.4, z]);
  }
  const gspot = findSpot(state, world, 'gravel', 400);
  if (gspot) E.dropLoot(state, copy('pick'), [gspot[0], E.topAt(world, gspot[0], gspot[1]) + 0.4, gspot[1]]);
  const p2 = findSpot(state, world, 'yardang', 380);
  if (p2) E.dropLoot(state, copy('pick'), [p2[0], E.topAt(world, p2[0], p2[1]) + 0.4, p2[1]]);
}

// ------------------------------------------------------------------ the storm

function shelteredAt(state, world, pos) {
  if (state.pit && state.pit.until > state.tick && Math.hypot(state.pit.pos[0] - pos[0], state.pit.pos[2] - pos[2]) < 3.2) return true;
  for (const o of E.objectsNear(world, pos[0], pos[2], 8)) {
    if (o.kind === 'tent' || o.kind === 'burrow') {
      if (E.distXZ(o.pos, pos) < Math.max(o.size[0], o.size[2]) * 0.7 + 1.5) return true;
    }
    if (o.solid && o.size[1] > 2.5) {
      const dx = o.pos[0] - pos[0];
      const dz = o.pos[2] - pos[2];
      const d = Math.hypot(dx, dz) || 1;
      const w = [Math.sin(state.windDir), Math.cos(state.windDir)];
      if (d < Math.max(o.size[0], o.size[2]) * 0.7 + 2.5 && (dx * w[0] + dz * w[1]) / d > 0.35) return true;
    }
  }
  return false;
}

function stepStorm(state, world) {
  const c = state.cfg;
  const s = state.storm;
  if (s.phase === 'calm') {
    if (--s.t <= 0) { s.phase = 'gather'; s.t = c.gatherLen; s.dir = state.windDir; emit(state, 'storm-gather'); }
    return;
  }
  if (s.phase === 'gather') {
    if (--s.t <= 0) {
      s.phase = 'storm';
      s.t = Math.round(E.randRange(state, c.stormLenMin, c.stormLenMax) * T);
      s.hitT = 0;
      emit(state, 'storm-hit');
      first(state, 'storm');
    }
    return;
  }
  if (--s.t <= 0) {
    s.phase = 'calm';
    s.t = c.stormEvery;
    // the storm piles sand against the tower's leeward foot
    state.ramp = { until: state.tick + (state.qanatAll ? c.rampWet : c.rampDry), wet: !!state.qanatAll };
    emit(state, 'ramp-up');
    emit(state, 'storm-end');
    first(state, 'ramp');
  }
}

function applyStorm(state, world) {
  const pl = state.hero;
  const s = state.storm;
  s.hitT++;
  if (!pl.sheltered) {
    pl.stamina = Math.max(0, pl.stamina - 5 * E.DT);
    if (s.hitT % Math.round(4 * T) === 0 || s.hitT === T) hurt(state, null, 1, 'storm', { unblockable: true });
  }
}

// ------------------------------------------------------------------ time, wind, sand

function stepClock(state, world) {
  const c = state.cfg;
  const storming = state.storm.phase === 'storm';
  state.sandClock += (c.sandSpeed * (storming ? c.stormSand : 1)) / T;
  if (storming) state.surgeM = Math.min(6, state.surgeM + c.stormPile / T);
  else if (state.surgeM > 0) state.surgeM = Math.max(0, state.surgeM - c.surgeSettle / T);
  if (state.surgeRate > 0) state.surgeM += state.surgeRate / T;
  if (--state.turnT <= 0) {
    state.turnT = c.turnTicks;
    state.windDir = (state.windDir + Math.PI / 2) % TAU;
    emit(state, 'turn');
    first(state, 'turn');
  }
  if (state.tick % 15 === 0) state.paintVersion++;
  if (isNight(state) && state.tick % Math.round(40 * T) === 0) {
    if (E.materialAt(world, state.hero.body.pos[0], state.hero.body.pos[2]) !== 'water') addWater(state, 1);
  }
}

function stepSandField(state, world) {
  const c = state.cfg;
  if (state.tick % 30 === 0) {
    let n = 0;
    for (const k of Object.keys(state.dug)) {
      if (++n > 400) break;
      const v = state.dug[k] - c.dugDecay;
      if (v <= 0.05) delete state.dug[k]; else state.dug[k] = v;
    }
  }
  for (const k of Object.keys(state.crust)) {
    if (state.crust[k] <= state.tick) { delete state.crust[k]; state.paintVersion++; }
  }
  if (state.pit && state.pit.until <= state.tick) state.pit = null;
  if (state.slide && state.slide.until <= state.tick) state.slide = null;
  if (state.ramp && state.ramp.until <= state.tick) { state.ramp = null; emit(state, 'ramp-gone'); }
  stepSeeps(state, world);
}

function stepSeeps(state, world) {
  if (state.tick % 30 !== 0) return;
  const p = state.hero.body.pos;
  const list = [];
  for (const s of state.seeps) {
    if (s.dyn && s.until > state.tick) list.push(s);
  }
  for (const pl of E.placesNear(world, p[0], p[2], 200)) {
    if (pl.site !== 'seep') continue;
    if (list.length > 6) break;
    if (sandValue(state, world, pl.pos[0], pl.pos[2]) < -state.cfg.seepScour) {
      list.push({ id: pl.id, name: pl.name, pos: pl.pos.slice(), until: state.tick + 300 * T, dyn: false });
    }
  }
  if (list.length < 3 && isSandAt(state, world, p) && sandValue(state, world, p[0], p[2]) < -state.cfg.seepScour) {
    const near = list.find((s) => s.dyn && Math.hypot(s.pos[0] - p[0], s.pos[2] - p[2]) < 26);
    if (!near) {
      list.push({ id: 'spring-' + Math.floor(p[0] / 4) + '-' + Math.floor(p[2] / 4), name: '时泉', pos: [p[0], p[1], p[2]], until: state.tick + 240 * T, dyn: true });
      emit(state, 'spring');
      first(state, 'spring');
    }
  }
  state.seeps = list;
}

// ------------------------------------------------------------------ the hero

function addWater(state, n) {
  const pl = state.hero;
  pl.maxWater = E.countItem(state, 'secondskin') > 0 ? state.cfg.waterMax + 4 : state.cfg.waterMax;
  pl.water = Math.min(pl.maxWater, pl.water + n);
}

function hurt(state, from, amount, why, opts) {
  const r = E.hurtHero(state, amount, from, opts);
  if (r === 'hit' || r === 'down') { emit(state, why || 'hurt'); return true; }
  return false;
}

function revive(state, world) {
  const pl = state.hero;
  pl.downT = 0;
  pl.cloaked = false;
  pl.cloakDry = 0;
  E.reviveHero(state, pl.home);
  pl.water = Math.max(1, Math.floor(pl.maxWater / 2));
  pl.safe = pl.home.slice();
  emit(state, 'revive');
}

// 井口是井自己那一圈井淤：它在什么地面上都算「井」，不算「地面」。
// 所以先找可掘的目标，再谈脚下的地面。
function digTargetNear(state, world, x, z, r) {
  let best = null;
  let bd = r;
  for (const o of E.objectsNear(world, x, z, r)) {
    if (!(DIG_TARGET_KINDS.has(o.kind) || (o.props && (o.props.dig || o.props.buried) && o.kind !== 'stela'))) continue;
    if (o.props && o.props.wetsand) continue;
    const d = E.distXZ(o.pos, [x, 0, z]);
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}

function digInto(state, world, o, hasPick, hardGround) {
  const c = state.cfg;
  const well = isWell(o);
  state.dug[o.id] = (state.dug[o.id] || 0) + c.digDepth;
  state.paintVersion++;
  if (well && hardGround) first(state, 'wellsilt');
  if (well && o.props && o.props.qanat && state.qanatOpen.indexOf(o.id) < 0) {
    const need = hasPick ? 2 : Math.max(1, Math.round(o.props.dig || 3));
    state.qanatDigs[o.id] = (state.qanatDigs[o.id] || 0) + 1;
    if (state.qanatDigs[o.id] >= need) {
      state.qanatOpen.push(o.id);
      emit(state, 'qanat-open');
      addJournal(state, 'qanat', '水脉井', '一眼水脉井开了。三眼全开，暗渠的水才流到塔底水柜，从基座渗出来，把风暴堆起的那道沙坡打湿、定住。');
      if (state.qanatOpen.length >= 3 && !state.qanatAll) {
        state.qanatAll = true;
        emit(state, 'qanat-all');
        addJournal(state, 'qanat-all', '三眼齐开', '三眼水脉井全开了：塔基开始渗水。等一场沙暴在塔的背风面堆起沙坡，坡脚是湿的，站得住人。');
        first(state, 'qanatAll');
      }
    } else emit(state, 'qanat-dig');
    return;
  }
  if (buriedBy(state, world, o)) {
    emit(state, 'still-buried');
    if (well) first(state, 'buried');
  } else emit(state, 'dig-open');
}

function doDig(state, world) {
  const pl = state.hero;
  const b = pl.body;
  const c = state.cfg;
  emit(state, 'verb:dig');
  if (pl.stamina < c.digCost * 0.5) { emit(state, 'dig-tired'); return; }
  const f = E.forward(pl.yaw);
  const x = b.pos[0] + f[0] * 1.8;
  const z = b.pos[2] + f[2] * 1.8;
  const hasPick = E.countItem(state, 'pick') > 0;
  const mat = E.materialAt(world, x, z);
  const hardGround = mat === 'salt' || mat === 'rock' || mat === 'water' || (mat === 'gravel' && !hasPick);
  const o = digTargetNear(state, world, x, z, 4.2);
  if (o) {
    // 挖的是井口/埋沙，不是地面：地面再硬也照样三下
    pl.stamina = Math.max(0, pl.stamina - c.digCost);
    digInto(state, world, o, hasPick, hardGround);
    if (hardGround) return;
  } else if (hardGround) {
    pl.stamina = Math.max(0, pl.stamina - c.digCost * 0.35);
    emit(state, 'dig-hard');
    return;
  } else {
    pl.stamina = Math.max(0, pl.stamina - c.digCost);
  }
  const key = cellKey(world, x, z);
  if (key >= 0) state.dug[key] = (state.dug[key] || 0) + c.digDepth;
  state.pit = { pos: [x, b.pos[1], z], until: state.tick + c.pitTicks };
  state.paintVersion++;
  emit(state, 'dig-sand');
  if (isSandAt(state, world, [x, b.pos[1], z])) {
    state.slide = { x, z, until: state.tick + 20 * T };
    emit(state, 'slide-ready');
  }
}

function doHarden(state, world) {
  const pl = state.hero;
  const b = pl.body;
  emit(state, 'verb:harden');
  if (pl.water < 1) { emit(state, 'no-water'); return; }
  const f = E.forward(pl.yaw);
  const x = b.pos[0] + f[0] * 1.5;
  const z = b.pos[2] + f[2] * 1.5;
  const key = cellKey(world, x, z);
  if (key < 0 || !isSandAt(state, world, [x, b.pos[1], z])) { emit(state, 'harden-wet'); return; }
  pl.water--;
  state.crust[key] = state.tick + state.cfg.crustTicks;
  state.paintVersion++;
  emit(state, 'harden');
}

function drawSource(state, world, pos) {
  for (const o of E.objectsNear(world, pos[0], pos[2], 5)) {
    if (isWell(o) && E.distXZ(o.pos, pos) < 3.8 && !buriedBy(state, world, o)) return { kind: 'well', id: o.id, pos: o.pos };
  }
  for (const s of state.seeps) {
    if (E.distXZ(s.pos, pos) < 4.5) return { kind: 'seep', id: s.id, pos: s.pos };
  }
  if (isSandAt(state, world, pos) && sandValue(state, world, pos[0], pos[2]) < -state.cfg.seepScour) return { kind: 'spring', id: 'spring', pos: pos.slice() };
  return null;
}

function doDraw(state, world) {
  const pl = state.hero;
  const src = drawSource(state, world, pl.body.pos);
  if (!src) { pl.drawT = 0; return; }
  pl.drawT = (pl.drawT || 0) + 1;
  if (pl.drawT >= state.cfg.drawTicks) {
    pl.drawT = 0;
    addWater(state, 1);
    emit(state, 'draw');
    if (src.kind === 'well') {
      const pid = String(src.id).split('-').slice(0, -1).join('-');
      const w = state.wells[pid] || { draws: 0, last: 0 };
      w.draws++;
      w.last = state.tick;
      state.wells[pid] = w;
      if (w.draws === 4) emit(state, 'warden-note');
    }
  }
}

function towerUse(state, world) {
  const tw = E.objectById(world, 'watertower');
  if (!tw) return false;
  const b = state.hero.body;
  const top = tw.pos[1] + tw.size[1];
  if (E.distXZ(tw.pos, b.pos) > Math.max(tw.size[0], tw.size[2]) * 0.5 + 7) return false;
  if (b.pos[1] < top - 8) return false;
  if (state.goalDone) return false;
  if (!state.qanatAll) { emit(state, 'sluice-dry'); return true; }
  state.goalDone = true;
  emit(state, 'goal');
  addJournal(state, 'sluice', '开闸', '闸门开了，水顺着石阶流下去。今晚城里每一口井都会满。');
  first(state, 'goal');
  return true;
}

const STONE_TEXT = {
  sandtide: '风每两分钟顺时针转一次（白天东、南、西，夜里北），整片沙丘跟着换方向：迎风面越堆越高，背风面被刨空。沙面高过井口，那口井就干了。',
  waterline: '水在地下一道固定的线：盐盆三米、流丘六米、黑砾九米。夜里涨一米，正午落一米。沙被刨到水线以下，时泉自己就冒出来，只存在三五分钟。三眼水脉井全开，暗渠才把水送到塔底水柜。井口挖的是井自己那圈井淤，不跟脚下的地面走：盐壳上的三眼照样三下就开。',
  gate: '迎风面埋到门楣，背风面刨成坑：城门一会儿埋一会儿开。沙暴在塔的背风面堆起沙坡，湿的留得住四分钟。',
  storm: '沙暴先来六秒的褐色墙。挖一个坑（L）、钻进毡帐、或者躲在墙的背风面，就没事。',
  default: '刻石上的字被沙磨掉一半：沙会走，水不会。',
};

function doUse(state, world) {
  const pl = state.hero;
  const b = pl.body;
  emit(state, 'verb:draw');
  if (towerUse(state, world)) return;
  for (const o of E.objectsNear(world, b.pos[0], b.pos[2], 3.4)) {
    if (o.kind === 'stela') {
      const topic = (o.props && o.props.read) || 'default';
      const fresh = addJournal(state, o.id, '记水碑', STONE_TEXT[topic] || STONE_TEXT.default);
      if (state.read.indexOf(o.id) < 0) state.read.push(o.id);
      emit(state, fresh ? 'read' : 'reread');
      return;
    }
  }
  for (const l of state.lizards) {
    if (E.distXZ(l.pos, b.pos) < 3.6) {
      if (pl.mount) { pl.mount = null; l.ridden = false; l.state = 'bask'; emit(state, 'dismount'); return; }
      if (l.state === 'kneel') { pl.mount = l.id; l.ridden = true; emit(state, 'mount'); first(state, 'ride'); return; }
      if (E.countItem(state, 'salt') > 0) {
        if (E.takeItem(state, 'salt', 1)) { l.state = 'kneel'; l.t = 20 * T; emit(state, 'salt-throw'); return; }
      }
      emit(state, 'need-salt');
      return;
    }
  }
  for (const q of state.people) {
    if (q.kind === 'trader' && E.distXZ(q.pos, b.pos) < 4) {
      emit(state, 'talk');
      return;
    }
  }
  for (const o of E.objectsNear(world, b.pos[0], b.pos[2], 9, 'tent')) {
    addWater(state, 99);
    pl.home = [o.pos[0] + 2, o.pos[1], o.pos[2]];
    emit(state, 'camp-fill');
    return;
  }
  const src = drawSource(state, world, b.pos);
  if (src) { emit(state, 'draw-hold'); return; }
  emit(state, 'nothing');
}

function flingSand(state, world, heavy) {
  const pl = state.hero;
  const b = pl.body;
  const reach = heavy ? 6.5 : 5;
  const half = Math.PI / 4;
  let hitAny = false;
  for (const f of state.foes) {
    if (f.state === 'down') continue;
    if (E.distXZ(f.body.pos, b.pos) > reach + 1.2) continue;
    if (!E.inCone(b.pos, pl.yaw, half, reach + 1.2, f.body.pos)) continue;
    const d = E.norm([f.body.pos[0] - b.pos[0], 0, f.body.pos[2] - b.pos[2]]);
    f.body.vel[0] += d[0] * (heavy ? 7 : 4);
    f.body.vel[2] += d[2] * (heavy ? 7 : 4);
    f.blind = state.tick + Math.round(1.5 * T);
    hitAny = true;
  }
  for (const q of state.people) {
    if (E.distXZ(q.pos, b.pos) > reach + 1) continue;
    if (!E.inCone(b.pos, pl.yaw, half, reach + 1, q.pos)) continue;
    const d = E.norm([q.pos[0] - b.pos[0], 0, q.pos[2] - b.pos[2]]);
    q.pos[0] += d[0] * 0.6;
    q.pos[2] += d[2] * 0.6;
  }
  if (state.slide && state.slide.until > state.tick && Math.hypot(state.slide.x - b.pos[0], state.slide.z - b.pos[2]) < 7) {
    sandSlide(state, world);
  }
  emit(state, hitAny ? 'fling-hit' : 'fling-air');
}

function sandSlide(state, world) {
  const s = state.slide;
  state.slide = null;
  emit(state, 'sandslide');
  addJournal(state, 'slide', '沙瀑', '挖掉坡脚，再对着切口扇一掌：坡面塌下来，把下面的人和蜥蜴埋住。');
  for (const f of state.foes) {
    if (f.state === 'down') continue;
    if (Math.hypot(f.body.pos[0] - s.x, f.body.pos[2] - s.z) < 8) {
      E.damageFoe(state, f, 2, [s.x, f.body.pos[1], s.z], 6);
      emit(state, 'slide-hit');
    }
  }
  for (const q of state.people) {
    if (Math.hypot(q.pos[0] - s.x, q.pos[2] - s.z) < 8) q.pos[1] -= 0.5;
  }
  if (state.ramp && state.ramp.until > state.tick) {
    const tw = E.objectById(world, 'watertower');
    if (tw && Math.hypot(tw.pos[0] - s.x, tw.pos[2] - s.z) < 60) {
      state.ramp.until = Math.max(state.tick, state.ramp.until - 40 * T);
      emit(state, 'ramp-shorn');
    }
  }
}

function speedMul(state, world) {
  const pl = state.hero;
  if (!pl.mount) return 1;
  const m = E.materialAt(world, pl.body.pos[0], pl.body.pos[2]);
  if (m === 'rock' || m === 'gravel' || m === 'salt') return 0.75;
  return 2.4;
}

function towerLift(state, world, b, inp) {
  const tw = E.objectById(world, 'watertower');
  if (!tw) return;
  if (!state.ramp || state.ramp.until <= state.tick) return;
  if (!inp || !inp.moving) return;
  const dx = tw.pos[0] - b.pos[0];
  const dz = tw.pos[2] - b.pos[2];
  const d = Math.hypot(dx, dz) || 1;
  if (d > 46) return;
  if (inp.move[0] * (dx / d) + inp.move[1] * (dz / d) < 0.15) return;
  const ledge = tw.pos[1] + 22;
  const top = tw.pos[1] + tw.size[1] - 1.5;
  if (b.pos[1] < ledge) {
    b.vel[0] = (dx / d) * 4.2;
    b.vel[2] = (dz / d) * 4.2;
    b.vel[1] = Math.max(b.vel[1], 2.6);
  } else if (d < 9 && b.pos[1] < top && state.hero.stamina > 0.5) {
    state.hero.stamina = Math.max(0, state.hero.stamina - 5 * E.DT);
    b.vel[1] = Math.max(b.vel[1], 3.2);
    b.vel[0] = (dx / d) * 0.6;
    b.vel[2] = (dz / d) * 0.6;
  }
}

function cloakSpeed(state) {
  return state.storm.phase === 'storm' ? 9 : 2;
}

function stepPlayer(state, world, inp) {
  const pl = state.hero;
  const b = pl.body;
  const c = state.cfg;
  if (pl.down) {
    E.stepHero(state, world, inp, { gone: goneSet(state) });
    if (++pl.downT > 2 * T) revive(state, world);
    return;
  }
  pl.sheltered = state.storm.phase === 'storm' ? shelteredAt(state, world, b.pos) : false;
  if (inp.pressed.b) doDig(state, world);
  if (inp.pressed.y) doHarden(state, world);
  if (inp.pressed.use) doUse(state, world);
  if (inp.held.use) doDraw(state, world); else pl.drawT = 0;

  const want = !!inp.held.x;
  if (want && b.onGround) {
    pl.cloakHold = (pl.cloakHold || 0) + 1;
    if (!pl.cloaked && pl.water > 0 && pl.cloakHold >= Math.round(c.cloakEnter * T)) {
      pl.cloaked = true;
      pl.cloakDrain = 0;
      pl.cloakDry = 0;
      pl.stamina = Math.max(0, pl.stamina - 4);
      emit(state, 'verb:sandcloak');
    }
  } else pl.cloakHold = 0;
  if (pl.cloaked) {
    if (!want || !b.onGround) { pl.cloaked = false; pl.cloakDry = 0; }
    else {
      pl.cloakDrain = (pl.cloakDrain || 0) + 1;
      if (pl.cloakDrain >= c.cloakWaterTicks) {
        pl.cloakDrain = 0;
        if (pl.water > 0) pl.water--;
      }
      if (pl.water <= 0) { pl.cloakDry++; if (pl.cloakDry > 3 * T) pl.cloaked = false; }
    }
  }

  const before = state.events.length;
  E.stepHero(state, world, inp, {
    gone: goneSet(state),
    noClimb: (x, z) => E.materialAt(world, x, z) === 'salt',
    speed: speedMul(state, world),
    beforeMove(hero, input) {
      const bb = hero.body;
      if (pl.cloaked) {
        const w = cloakSpeed(state);
        bb.vel[0] = Math.sin(state.windDir) * w + input.move[0] * 1.2;
        bb.vel[2] = Math.cos(state.windDir) * w + input.move[1] * 1.2;
      }
      if (state.storm.phase === 'storm' && !pl.sheltered && !pl.cloaked) {
        bb.vel[0] += Math.sin(state.windDir) * 0.9;
        bb.vel[2] += Math.cos(state.windDir) * 0.9;
      }
      towerLift(state, world, bb, input);
    },
  });
  const did = state.events.slice(before);
  if (did.indexOf('verb:attack') >= 0 || did.indexOf('verb:heavy') >= 0) {
    emit(state, 'verb:fling');
    flingSand(state, world, did.indexOf('verb:heavy') >= 0);
  }
  if (did.indexOf('verb:jump') >= 0) emit(state, 'leap');

  if (state.storm.phase === 'storm') applyStorm(state, world);

  if (b.landed && b.landSpeed > 20) {
    const m = E.materialAt(world, b.pos[0], b.pos[2]);
    if (m !== 'sand' && m !== 'sandcrest' && m !== 'crust' && m !== 'buried' && m !== 'clay' && m !== 'water' && m !== null) {
      hurt(state, null, 1, 'hard-landing', { unblockable: true });
    }
  }
  pl.maxWater = E.countItem(state, 'secondskin') > 0 ? c.waterMax + 4 : c.waterMax;
  if (pl.water > pl.maxWater) pl.water = pl.maxWater;
  if (b.onGround && !pl.cloaked && state.tick % 15 === 0 && state.storm.phase === 'calm') pl.safe = b.pos.slice();
}

// ------------------------------------------------------------------ people and beasts

function stepPeople(state, world) {
  const p = state.hero.body.pos;
  for (let i = 0; i < state.people.length; i++) {
    const q = state.people[i];
    if (E.distXZ(q.pos, p) > 260) continue;
    q.t = (q.t || 0) - 1;
    if (q.t <= 0) {
      q.t = 60 + ((i * 37) % 90);
      if (q.kind === 'warden') { q.move = 0; q.yaw = (q.yaw || 0) + 0.4; }
      else q.move = 1 - q.move;
    }
    if (q.move) {
      const a = Math.sin((state.tick + i * 53) / 90) * 2;
      const tx = q.home[0] + Math.sin(a + i) * 22;
      const tz = q.home[1] + Math.cos(a + i) * 22;
      const dx = tx - q.pos[0];
      const dz = tz - q.pos[2];
      const d = Math.hypot(dx, dz) || 1;
      const stepLen = 1.1 * E.DT;
      const nx = q.pos[0] + (dx / d) * stepLen;
      const nz = q.pos[2] + (dz / d) * stepLen;
      if (walkable(world, nx, nz)) {
        q.pos[0] = nx;
        q.pos[2] = nz;
        q.pos[1] = E.topAt(world, nx, nz);
        q.yaw = Math.atan2(dx, dz);
      }
    }
  }
  for (const l of state.lizards) {
    if (l.ridden) {
      l.pos = state.hero.body.pos.slice();
      l.yaw = state.hero.yaw;
      l.state = 'ridden';
      if (!state.hero.mount) l.ridden = false;
      continue;
    }
    if (l.t > 0) l.t--;
    else if (l.state === 'kneel') l.state = 'bask';
    if (E.distXZ(l.pos, p) > 240) continue;
    if (l.state === 'bask' && state.tick % 40 === 0) {
      const nx = l.pos[0] + (E.rand(state) * 2 - 1) * 2;
      const nz = l.pos[2] + (E.rand(state) * 2 - 1) * 2;
      if (walkable(world, nx, nz)) { l.pos[0] = nx; l.pos[2] = nz; l.pos[1] = E.topAt(world, nx, nz); }
    }
  }
}

function stepFalcons(state, world) {
  const p = state.hero.body.pos;
  const water = state.seeps.length ? state.seeps[0].pos : null;
  for (const f of state.falcons) {
    if (E.distXZ([f.home[0], 0, f.home[1]], p) > 340) continue;
    f.a += 0.02;
    const hx = water ? water[0] : f.home[0];
    const hz = water ? water[2] : f.home[1];
    const x = hx + Math.sin(f.a) * f.r;
    const z = hz + Math.cos(f.a) * f.r;
    const g = E.columnHeight(world, x, z);
    f.pos = [x, (Number.isFinite(g) ? g : 4) + 15 + Math.sin(f.a * 2) * 3, z];
  }
}

function stepCistern(state, world) {
  if (!state.qanatAll) return;
  const tw = E.objectById(world, 'watertower');
  if (!tw) return;
  if (E.distXZ(tw.pos, state.hero.body.pos) > 14) return;
  state.cisternT = (state.cisternT || 0) + 1;
  if (state.cisternT >= state.cfg.drawTicks) {
    state.cisternT = 0;
    addWater(state, 1);
    emit(state, 'cistern');
  }
}

// ------------------------------------------------------------------ step

export function step(state, action) {
  state.events = [];
  state.msgs = [];
  if (state.status !== 'running') return state;
  const world = E.worldOf(state);
  const inp = E.readHeroInput(state, action);
  state.tick++;
  stepClock(state, world);
  stepStorm(state, world);
  stepSandField(state, world);
  stepPlayer(state, world, inp);
  stepPeople(state, world);
  stepCistern(state, world);
  E.stepFoes(state, world, {
    gone: goneSet(state),
    near: NEAR,
    calm: (f) => {
      if (state.storm.phase === 'storm' && E.distXZ(f.body.pos, state.hero.body.pos) > 6) return true;
      if (state.hero.cloaked && E.distXZ(f.body.pos, state.hero.body.pos) > 3) return true;
      if (f.blind && f.blind > state.tick) return true;
      return false;
    },
    fear: (f) => (state.storm.phase === 'storm'
      ? [state.hero.body.pos[0] - Math.sin(state.windDir) * 200, state.hero.body.pos[2] - Math.cos(state.windDir) * 200]
      : null),
  });
  E.stepShots(state, world, { gone: goneSet(state) });
  stepFalcons(state, world);
  if (state.tick % 30 === 0) {
    for (const o of E.objectsNear(world, state.hero.body.pos[0], state.hero.body.pos[2], 18)) {
      if ((isWell(o) || o.kind === 'door') && buriedBy(state, world, o)) { first(state, 'buried'); break; }
    }
  }
  stepMessages(state);
  if (state.tick >= meta.maxTicks) { state.status = 'won'; state.endReason = '一个小时过去了，风还在转'; }
  return state;
}

// ------------------------------------------------------------------ messages

const MSG = {
  ...E.KIT_MESSAGES,
  'verb:dig': '',
  'dig-sand': '挖走一锄沙',
  'dig-hard': '这里的地面挖不动：盐壳、风蚀岩、黑砾只磨锄头——井口的井淤不算地面，靠近井口再按 L',
  'dig-tired': '气力不够了',
  'dig-open': '挖开了',
  'still-buried': '还埋着，再挖',
  'qanat-dig': '水脉井的井沿松了一层，再挖',
  'qanat-open': '一眼水脉井开了',
  'qanat-all': '三眼水脉井全开了：塔基开始渗水',
  'sluice-dry': '水柜是干的：先把三眼水脉井挖开',
  'slide-ready': '坡脚空了：对着切口扇一掌',
  sandslide: '沙瀑塌下来了',
  'slide-hit': '有人被埋进沙里',
  'verb:harden': '',
  harden: '浇出一片硬壳，二十五秒内站得住',
  'harden-wet': '这里浇不硬：得是沙',
  'no-water': '水袋空了',
  'verb:sandcloak': '没入沙下',
  'verb:fling': '',
  'fling-hit': '一把沙扇在脸上',
  'fling-air': '',
  'verb:draw': '',
  draw: '灌了一水',
  'draw-hold': '按住 E 汲水',
  'warden-note': '井监在账上记了一笔',
  'storm-gather': '天暗下来，风大了：沙暴要来了',
  'storm-hit': '沙暴压过来了——挖坑、钻毡帐、找背风面',
  'storm-end': '沙暴过去了',
  'ramp-up': '塔基背风面堆起一道沙坡',
  'ramp-gone': '塔基那道沙坡滑平了',
  'ramp-shorn': '沙坡被掀掉一截',
  cistern: '塔底水柜渗满一格',
  storm: '被沙暴刮掉一点血',
  turn: '风转了向：沙丘换了个方向走',
  'hard-landing': '摔在硬地上 −1',
  revive: '在最后喝水或睡过的营地醒来',
  'hero:down': '倒下了……',
  'hero:hit': '挨了一下',
  'hero:blocked': '挡住了',
  'hero:parried': '拨开了',
  'hero:dodged': '滚开了',
  read: '读了刻石，记进手记',
  reread: '又读了一遍刻石',
  mount: '骑上沙蜥：沙上快，石头上慢',
  dismount: '下了沙蜥',
  'salt-throw': '扔了一块盐，沙蜥跪下了',
  'need-salt': '它要盐才肯跪',
  'camp-fill': '水袋灌满了',
  talk: '牵驼人说了几句井上的事',
  spring: '沙被刨到水线下面，泉冒出来了',
  goal: '闸门开了，水从塔上流下去',
  nothing: '',
  leap: '',
  'foe:notice': '有人看见你了',
  'foe:windup': '他要出手了',
  'foe:down': '倒下一个',
};

function stepMessages(state) {
  const out = [];
  for (const e of state.events) {
    let text = MSG[e];
    if (!text && e.indexOf('hero:loot:') === 0) {
      const id = e.slice(10);
      let name = id;
      for (const k of Object.keys(ITEMS)) if (ITEMS[k].id === id) name = ITEMS[k].name;
      text = '捡到' + name;
    }
    if (!text) continue;
    const last = state.msgLast[text];
    if (last !== undefined && state.tick - last < 15 * T) continue;
    state.msgLast[text] = state.tick;
    if (out.indexOf(text) < 0) out.push(text);
  }
  state.msgs = out.slice(0, 4);
}

// ------------------------------------------------------------------ observe

const PAINT = new WeakMap();
function paintOf(state) {
  const hit = PAINT.get(state);
  if (hit && hit.version === state.paintVersion) return hit;
  const world = E.worldOf(state);
  const me = state.hero.body.pos;
  const cell = world.cell;
  const cx = Math.floor(me[0] / cell);
  const cz = Math.floor(me[2] / cell);
  const cells = {};
  const R = 10;
  for (let dz = -R; dz <= R; dz++) {
    for (let dx = -R; dx <= R; dx++) {
      const gx = cx + dx;
      const gz = cz + dz;
      if (gx < 0 || gz < 0 || gx >= world.W || gz >= world.D) continue;
      const i = gz * world.W + gx;
      const x = (gx + 0.5) * cell;
      const z = (gz + 0.5) * cell;
      const mat = E.materialAt(world, x, z);
      if (mat !== 'sand' && mat !== 'sandcrest' && mat !== 'buried' && mat !== 'crust' && mat !== 'wetsand') continue;
      if (state.crust[i] !== undefined && state.crust[i] > state.tick) { cells[i] = 'crust'; continue; }
      const s = sandValue(state, world, x, z);
      if (s > 0.8) cells[i] = 'sandcrest';
      else if (s < -0.9) cells[i] = 'buried';
      else cells[i] = 'sand';
    }
  }
  const out = { version: state.paintVersion, cells };
  PAINT.set(state, out);
  return out;
}

function promptFor(state, world) {
  const pl = state.hero;
  const b = pl.body;
  const tw = E.objectById(world, 'watertower');
  if (tw) {
    const d = E.distXZ(tw.pos, b.pos);
    const top = tw.pos[1] + tw.size[1];
    if (d < Math.max(tw.size[0], tw.size[2]) * 0.5 + 7 && b.pos[1] > top - 8) {
      if (state.goalDone) return null;
      return state.qanatAll ? 'E 开闸放水' : 'E 试着开闸（水柜还是干的）';
    }
  }
  for (const o of E.objectsNear(world, b.pos[0], b.pos[2], 4.2)) {
    if (o.kind === 'stela') return state.read.indexOf(o.id) >= 0 ? 'E 再读刻石' : 'E 读刻石';
    if (isWell(o)) {
      if (o.props && o.props.qanat && state.qanatOpen.indexOf(o.id) < 0) {
        const need = E.countItem(state, 'pick') > 0 ? 2 : Math.max(1, Math.round(o.props.dig || 3));
        const left = Math.max(1, need - (state.qanatDigs[o.id] || 0));
        return 'L 挖开这眼水脉井（还差 ' + left + ' 下；井淤不跟地面走）';
      }
      if (buriedBy(state, world, o)) return 'L 掘开被沙埋住的井口';
      return '按住 E 汲水';
    }
    if (o.kind === 'door' && buriedBy(state, world, o)) return 'L 挖开被埋的城门';
  }
  for (const s of state.seeps) if (E.distXZ(s.pos, b.pos) < 4.5) return '按住 E 汲水';
  for (const l of state.lizards) if (E.distXZ(l.pos, b.pos) < 3.6) return l.state === 'kneel' ? 'E 骑上沙蜥' : 'E 喂盐，让它跪下';
  if (state.ramp && state.ramp.until > state.tick && tw && E.distXZ(tw.pos, b.pos) < 46) {
    return state.ramp.wet ? '朝塔冲上去：湿沙坡站得住' : '朝塔冲上去：干沙坡快滑平了';
  }
  if (b.onGround && isSandAt(state, world, b.pos)) {
    if (state.storm.phase === 'storm') return 'L 挖坑躲沙暴，或按住 U 伏沙';
    return '按住 U 伏沙';
  }
  return null;
}

export function observe(state) {
  const world = E.worldOf(state);
  const pl = state.hero;
  const b = pl.body;
  const p = b.pos;
  const dp = dayPart(state);
  const storming = state.storm.phase === 'storm';
  const entities = [];

  for (const q of state.people) {
    if (E.distXZ(q.pos, p) > NEAR) continue;
    entities.push({ id: q.id, kind: q.kind, name: q.name, shape: 'humanoid', pos: q.pos.slice(), yaw: q.yaw || 0, size: [0.7, 1.7, 0.7], color: q.color, hostile: false, state: q.move ? 'walk' : 'stand' });
  }
  for (const l of state.lizards) {
    if (E.distXZ(l.pos, p) > NEAR) continue;
    entities.push({ id: l.id, kind: 'hatchling', name: l.name, shape: 'beast', pos: l.pos.slice(), yaw: l.yaw || 0, size: [1, 0.8, 2.1], color: '#b8a06a', hostile: false, state: l.state });
  }
  for (const f of state.falcons) {
    if (E.distXZ(f.pos, p) > NEAR * 1.4) continue;
    entities.push({ id: f.id, kind: 'falcon', shape: 'cone', pos: f.pos.slice(), yaw: f.a, size: [0.4, 0.4, 0.8], color: '#d8cbb0', hostile: false, state: 'fly' });
  }
  for (const o of E.objectsNear(world, p[0], p[2], 70)) {
    if (!TRACK.has(o.kind)) continue;
    const bur = buriedBy(state, world, o);
    entities.push({
      id: o.id,
      kind: o.kind,
      shape: OBS_SHAPE[o.kind],
      pos: o.pos.slice(),
      yaw: 0,
      size: (o.size || [1, 1, 1]).slice(),
      color: bur ? '#a89070' : (o.color || '#c8b088'),
      alpha: bur ? 0.22 : 1,
      hostile: false,
      state: bur ? 'buried' : 'open',
      plain: true,
    });
  }
  for (const s of state.seeps) {
    if (E.distXZ(s.pos, p) > 200) continue;
    entities.push({ id: s.id, kind: 'seepwater', shape: 'flat', pos: [s.pos[0], s.pos[1] + 0.06, s.pos[2]], yaw: 0, size: [6, 0.3, 6], color: '#5f8f6a', glow: true, hostile: false, state: 'seep' });
  }
  const tw = E.objectById(world, 'watertower');
  if (tw && state.ramp && state.ramp.until > state.tick) {
    const w = [Math.sin(state.windDir), Math.cos(state.windDir)];
    const cx = tw.pos[0] + w[0] * 26;
    const cz = tw.pos[2] + w[1] * 26;
    entities.push({ id: 'tower-ramp', kind: 'sandramp', shape: 'box', pos: [cx, tw.pos[1] + 9, cz], yaw: state.windDir, size: [16, 20, 52], color: state.ramp.wet ? '#9c7d52' : '#d3bd93', alpha: 0.6, hostile: false, state: state.ramp.wet ? 'wet' : 'dry' });
  }
  if (state.storm.phase !== 'calm') {
    const w = [Math.sin(state.windDir), Math.cos(state.windDir)];
    const d = storming ? 48 : 170;
    entities.push({ id: 'stormwall', kind: 'stormwall', shape: 'box', pos: [p[0] - w[0] * d, p[1] + 8, p[2] - w[1] * d], yaw: state.windDir, size: [300, 26, 14], color: '#8a6a44', alpha: storming ? 0.28 : 0.4, hostile: false, state: 'storm' });
  }
  entities.push(...E.kitEntities(state, p, NEAR));

  const marks = [];
  for (const s of state.seeps) {
    if (marks.length >= 2) break;
    if (E.distXZ(s.pos, p) < 260) marks.push({ id: s.id, label: '时泉', pos: s.pos.slice() });
  }
  if (tw && marks.length < 3) {
    for (const pl2 of E.placesNear(world, tw.pos[0], tw.pos[2], 40)) {
      if (pl2.site === 'qanatwell' && !state.qanatOpen.some((id) => String(id).indexOf(pl2.id) === 0)) {
        marks.push({ id: 'mk-' + pl2.id, label: '水脉井', pos: pl2.pos.slice() });
        break;
      }
    }
  }
  if (state.storm.phase !== 'calm') {
    marks.push({ id: 'stormmark', label: '沙暴', pos: [p[0] - Math.sin(state.windDir) * 220, p[1] + 12, p[2] - Math.cos(state.windDir) * 220] });
  }

  const goal = tw ? {
    label: state.goalDone ? '闸门已开' : '挖三眼井，趁风暴上塔开闸',
    pos: tw.pos.slice(),
    done: state.goalDone,
  } : null;

  const biome = E.biomeAt(world, p[0], p[2]);
  const place = E.placesNear(world, p[0], p[2], 8)[0];
  const sandHere = sandValue(state, world, p[0], p[2]) + (state.surgeM || 0);
  const dayName = dp < 0.06 ? '黎明' : dp < 0.28 ? '上午' : dp < 0.45 ? '正午' : dp < 0.62 ? '黄昏' : '夜';
  const skyColor = storming ? '#8a6a44' : state.storm.phase === 'gather' ? '#b09268'
    : dp < 0.06 ? '#e8c49a' : dp < 0.5 ? '#d9c49c' : dp < 0.62 ? '#d0955c' : '#2a3550';
  const light = storming ? 0.45 : state.storm.phase === 'gather' ? 0.7
    : dp < 0.06 ? 0.6 : dp < 0.5 ? 1 : dp < 0.62 ? 0.65 : 0.28;
  const sunA = dp * TAU - Math.PI / 2;

  return {
    tick: state.tick,
    tickRate: T,
    status: state.status,
    endReason: state.endReason,
    player: E.heroView(state),
    bag: E.bagView(state),
    resources: [{ id: 'water', name: '水', value: pl.water, max: pl.maxWater }],
    abilities: ['dig', 'sandcloak', 'fling', 'harden', 'draw'],
    entities,
    objectives: [],
    goal,
    marks,
    journal: state.journal.map((j) => ({ id: j.id, title: j.title, text: j.text })),
    prompt: promptFor(state, world),
    region: place ? place.name : (biome ? BIOME_NAMES[biome] || biome : null),
    events: state.events.slice(),
    messages: state.msgs.slice(),
    gone: state.gone.slice(),
    paint: paintOf(state),
    hud: [
      { label: '时辰', value: dayName },
      { label: '风', value: windName(state) },
      { label: '沙', value: sandHere > 0.7 ? '积' : sandHere < -0.7 ? '蚀' : '平' },
      { label: '天', value: storming ? '沙暴' : state.storm.phase === 'gather' ? '沙暴将至' : '晴' },
      { label: '水脉井', value: state.qanatOpen.length + '/3' },
      { label: '塔基', value: state.ramp && state.ramp.until > state.tick ? (state.ramp.wet ? '湿沙坡' : '干沙坡') : (state.qanatAll ? '渗水' : '干') },
    ],
    sky: {
      color: skyColor,
      light,
      bodies: [
        { id: 'sun', dir: [Math.cos(sunA), Math.max(0.05, Math.sin(Math.PI * Math.min(1, dp / 0.62)) * 0.9), 0.32], size: 4, color: '#fff1c4' },
        ...(isNight(state) ? [{ id: 'moon', dir: [-0.45, 0.62, -0.5], size: 3, color: '#dfe6f2' }] : []),
      ],
    },
  };
}

export function status(state) {
  return state.status;
}

export function unlockAll(state) {
  for (const k of ['spear', 'saber', 'sling', 'maul', 'saltplate', 'lizardhide', 'windeye', 'sandbell', 'secondskin', 'pick']) {
    if (!E.countItem(state, k)) E.giveItem(state, copy(k));
  }
  state.hero.maxWater = state.cfg.waterMax + 4;
  state.hero.water = state.hero.maxWater;
  state.qanatAll = true;
  return state;
}

export function hashState(state) {
  return E.hashValue(state);
}

// ------------------------------------------------------------------ moments

const quiet = { raider_bands: 0, lizard_packs: 0, first_storm_s: 999999 };

function tinyWorld(extra = {}) {
  return {
    size: [32, 32],
    cell: 2,
    waterLevel: -100,
    quantize: 0.5,
    base: { height: 1, material: 'sand' },
    materials: {
      sand: { color: '#d9c184' },
      sandcrest: { color: '#ead9a8' },
      salt: { color: '#efeade' },
      gravel: { color: '#4a4640' },
      rock: { color: '#b08858' },
      clay: { color: '#8a7150' },
      water: { color: '#6fa08a' },
      crust: { color: '#cfb98e' },
      buried: { color: '#a89070' },
      wetsand: { color: '#9c7d52' },
    },
    ops: [],
    objects: [],
    sites: [],
    regions: [],
    spawn: [16, 16],
    ...extra,
  };
}

function run(state, n, action = {}) {
  for (let i = 0; i < n; i++) step(state, typeof action === 'function' ? action(i, state) : action);
  return state;
}

export const moments = [
  {
    id: 'seep-window',
    name: '时泉只冒一小会儿：趁它还湿着按住 E',
    core: 'waterline',
    ticks: 150,
    setup() {
      const s = init({ ...quiet, draw_s: 0.5 }, tinyWorld({ spawn: [16, 16] }), 3);
      const w = E.worldOf(s);
      s.hero.body.pos = [16, E.topAt(w, 16, 16), 16];
      s.seeps = [{ id: 's1', name: '时泉', pos: [16, 1, 16], until: 50, dyn: true }];
      return s;
    },
    input: (t) => (t >= 4 ? { use: true } : {}),
    done: (s) => s.hero.water >= s.cfg.waterStart + 1,
  },
  {
    id: 'silt-well',
    name: '盐壳上的水脉井：地面挖不动，井口三下挖开',
    core: 'waterline',
    ticks: 120,
    setup() {
      const s = init({ ...quiet, sand_amp: 0, sand_speed: 0 }, tinyWorld({
        spawn: [16, 18],
        ops: [{ op: 'rect', min: [0, 0], max: [32, 32], height: 1, mode: 'set', material: 'salt' }],
        objects: [{ id: 'q1', kind: 'wellsilt', pos: [16, 16], size: [3.6, 1.1, 3.6], solid: false, props: { waterline: -3, draw: true, qanat: true, buried: true, dig: 3, diggableOn: 'any', digIgnoresGround: true } }],
      }), 6);
      s.hero.yaw = Math.PI;
      return s;
    },
    input: (t) => (((t - 4) % 12 === 0 && t >= 4) ? { b: true } : {}),
    done: (s) => s.qanatOpen.indexOf('q1') >= 0,
  },
  {
    id: 'storm-dash',
    name: '沙暴压过来的最后一秒：冲进毡帐',
    core: 'storm',
    ticks: 180,
    setup() {
      const s = init({ ...quiet, storm_len_min_s: 2, storm_len_max_s: 2 }, tinyWorld({
        spawn: [16, 16],
        objects: [{ id: 'tent1', kind: 'tent', pos: [16, 1, 8], size: [6, 3.6, 6], solid: true, props: { shelter: true } }],
      }), 4);
      s.storm = { phase: 'gather', t: 40, dir: 0, hitT: 0 };
      return s;
    },
    input: (t) => (t < 26 ? { move: [0, -1] } : {}),
    done: (s) => s.hero.hp >= s.cfg.maxHp && s.storm.phase === 'calm',
  },
  {
    id: 'ramp-run',
    name: '塔基沙坡还湿着：朝塔冲上去',
    core: 'sandtide',
    ticks: 190,
    setup() {
      const s = init(quiet, tinyWorld({
        spawn: [16, 22],
        objects: [{ id: 'watertower', kind: 'tower', pos: [16, 1, 16], size: [9, 55, 9], solid: true, props: { climb: true, gate: true, stormRamp: true } }],
      }), 5);
      s.qanatAll = true;
      s.ramp = { until: 150, wet: true };
      return s;
    },
    input: (t) => (t < 150 ? { move: [0, -1] } : {}),
    done: (s) => s.hero.body.pos[1] > 11,
  },
];

// ------------------------------------------------------------------ self tests

function check(name, fn) {
  try {
    const detail = fn();
    return { name, pass: detail === true, detail: detail === true ? '' : String(detail) };
  } catch (e) {
    return { name, pass: false, detail: 'threw: ' + (e && e.message) };
  }
}

export function selfTests() {
  return [
    check('掘：沙上挖得动，盐壳和黑砾只磨锄头', () => {
      const s = init(quiet, tinyWorld({ ops: [{ op: 'rect', min: [40, 0], max: [64, 64], height: 1, mode: 'set', material: 'gravel' }], spawn: [16, 16] }), 1);
      s.hero.yaw = 0;
      run(s, 2);
      const st0 = s.hero.stamina;
      step(s, { b: true });
      const dugSand = s.events.indexOf('dig-sand') >= 0 && s.hero.stamina < st0;
      s.hero.body.pos = [44, 1, 20];
      s.hero.yaw = 0;
      run(s, 2);
      step(s, { b: true });
      const hard = s.events.indexOf('dig-hard') >= 0;
      return dugSand && hard ? true : 'sand ' + dugSand + ', hard ' + hard + ', events ' + s.events.join(',');
    }),
    check('盐壳上的水脉井：地面挖不动，井口照样三下挖开', () => {
      const s = init({ ...quiet, sand_amp: 0, sand_speed: 0, surge_settle: 0, draw_s: 0.5 }, tinyWorld({
        spawn: [16, 18],
        ops: [{ op: 'rect', min: [0, 0], max: [32, 32], height: 1, mode: 'set', material: 'salt' }],
        objects: [{ id: 'q1', kind: 'wellsilt', pos: [16, 16], size: [3.6, 1.1, 3.6], solid: false, props: { waterline: -3, draw: true, qanat: true, buried: true, dig: 3, diggableOn: 'any', digIgnoresGround: true } }],
      }), 2);
      const w = E.worldOf(s);
      // bare salt crust away from any well: the hoe only grinds
      s.hero.body.pos = [8, E.topAt(w, 8, 8), 8];
      s.hero.yaw = 0;
      run(s, 2);
      step(s, { b: true });
      const bareHard = s.events.indexOf('dig-hard') >= 0 && s.events.indexOf('dig-sand') < 0;
      // let the button come back up before the next stroke
      run(s, 5);
      // now the well mouth pressed into that same salt: three strokes open it
      s.hero.body.pos = [16, E.topAt(w, 16, 18), 18];
      s.hero.yaw = Math.PI;
      s.hero.stamina = 100;
      let qdigs = 0;
      let hardAtWell = false;
      for (let i = 0; i < 3; i++) {
        step(s, { b: true });
        if (s.events.indexOf('dig-hard') >= 0) hardAtWell = true;
        if (s.events.indexOf('qanat-dig') >= 0 || s.events.indexOf('qanat-open') >= 0) qdigs++;
        run(s, 3);
      }
      const open = s.qanatOpen.indexOf('q1') >= 0;
      // and once open it gives water even standing on the salt
      s.hero.water = 0;
      s.hero.drawT = 0;
      run(s, 40, { use: true });
      const wet = s.hero.water > 0;
      return bareHard && !hardAtWell && open && qdigs === 3 && wet
        ? true
        : 'bareHard ' + bareHard + ', hardAtWell ' + hardAtWell + ', open ' + open + ', digs ' + qdigs + ', water ' + s.hero.water;
    }),
    check('沙潮：风每两分钟顺时针转九十度，沙面跟着换方向', () => {
      const s = init({ ...quiet, wind_turn_s: 2, sand_speed: 0.6 }, tinyWorld(), 1);
      const w = E.worldOf(s);
      const d0 = s.windDir;
      const v0 = sandValue(s, w, 20, 20);
      run(s, Math.round(s.cfg.turnTicks) + 2);
      const turned = Math.abs(s.windDir - d0 - Math.PI / 2) < 1e-6;
      const v1 = sandValue(s, w, 20, 20);
      return turned && Math.abs(v1 - v0) > 0.1 ? true : 'dir ' + s.windDir.toFixed(3) + ', sand ' + v0.toFixed(2) + ' -> ' + v1.toFixed(2);
    }),
    check('水脉：井口埋在沙下就汲不上水，挖开三下就重新出水', () => {
      const s = init({ ...quiet, draw_s: 0.5, sand_amp: 0, sand_speed: 0, surge_settle: 0 }, tinyWorld({ spawn: [16, 16], objects: [{ id: 'w1', kind: 'wellrim', pos: [16, 14], size: [3.5, 0.9, 3.5], solid: false, props: { draw: true } }] }), 1);
      const w = E.worldOf(s);
      const o = E.objectById(w, 'w1');
      s.hero.yaw = Math.PI;
      s.hero.water = 0;
      s.hero.drawT = 0;
      s.surgeM = 3;
      run(s, 2);
      const buriedFirst = buriedBy(s, w, o);
      run(s, 40, { use: true });
      const closed = s.hero.water === 0;
      for (let i = 0; i < 3; i++) { step(s, { b: true }); run(s, 2); }
      const open = !buriedBy(s, w, o);
      s.hero.drawT = 0;
      run(s, 40, { use: true });
      return buriedFirst && closed && open && s.hero.water > 0
        ? true
        : 'buried ' + buriedFirst + ', closed ' + closed + ', open ' + open + ', water ' + s.hero.water;
    }),
    check('凝沙：一水浇出一片硬壳，二十五秒后散回沙', () => {
      const s = init(quiet, tinyWorld(), 1);
      s.hero.yaw = 0;
      s.hero.water = 3;
      run(s, 2);
      step(s, { y: true });
      const made = Object.keys(s.crust).length === 1 && s.hero.water === 2;
      run(s, Math.round(s.cfg.crustTicks) + 40);
      return made && Object.keys(s.crust).length === 0 ? true : 'made ' + made + ', left ' + Object.keys(s.crust).length;
    }),
    check('伏沙：按住 U 一秒二没入沙下，水袋空了只能撑三秒', () => {
      const s = init(quiet, tinyWorld(), 1);
      s.hero.water = 2;
      run(s, Math.round(1.2 * T) + 6, { x: true });
      const cloaked = s.hero.cloaked;
      s.hero.water = 0;
      run(s, 6 * T, { x: true });
      return cloaked && !s.hero.cloaked ? true : 'cloaked ' + cloaked + ', after ' + s.hero.cloaked;
    }),
    check('扬沙：每一击都扇出一片沙，迷住身前的敌人', () => {
      const s = init(quiet, tinyWorld(), 1);
      s.hero.yaw = 0;
      run(s, 2);
      E.addFoe(s, { ...RAIDER_SKIRM, hp: 8, drops: [], notice: 6, roam: 0 }, [16, 1, 20], 'r1');
      let flung = false;
      run(s, 14, (i, st) => { if (st.events.indexOf('fling-hit') >= 0) flung = true; return { atk: i === 0 || i === 6 }; });
      return flung ? true : 'flung ' + flung + ', events ' + s.events.join(',');
    }),
    check('沙瀑：掘坡脚再扇一掌，把下面的人埋住', () => {
      const s = init(quiet, tinyWorld(), 1);
      s.hero.yaw = 0;
      run(s, 2);
      E.addFoe(s, { ...RAIDER_SKIRM, hp: 9, drops: [], notice: 6, roam: 0 }, [16, 1, 19], 'r1');
      step(s, { b: true });
      const hadSlide = !!s.slide;
      let seen = false;
      let hitSeen = false;
      for (let i = 0; i < 30; i++) {
        step(s, { atk: i === 0 || i === 8 });
        if (s.events.indexOf('sandslide') >= 0) { seen = true; }
        if (s.events.indexOf('slide-hit') >= 0) hitSeen = true;
      }
      return hadSlide && seen ? true : 'slide ' + hadSlide + ', seen ' + seen + ', hit ' + hitSeen;
    }),
    check('沙暴：露天掉血，挖了坑就没事', () => {
      const a = init(quiet, tinyWorld(), 1);
      setPhase(a, 'storm');
      const hp0 = a.hero.hp;
      run(a, 2 * T + 4);
      const open = a.hero.hp < hp0;
      const b = init(quiet, tinyWorld(), 1);
      setPhase(b, 'storm');
      step(b, { b: true });
      const hp1 = b.hero.hp;
      run(b, 2 * T + 4);
      const safe = b.hero.hp === hp1;
      return open && safe ? true : 'open ' + open + ' (' + a.hero.hp + '/' + hp0 + '), safe ' + safe + ' (' + b.hero.hp + '/' + hp1 + ')';
    }),
    check('风把沙丘推过井口：井一会儿埋、一会儿露', () => {
      const s = init({ ...quiet, sand_speed: 2, dune_length: 16, sand_amp: 2.2 }, tinyWorld({ spawn: [16, 16], objects: [{ id: 'w1', kind: 'wellrim', pos: [16, 14], size: [3.5, 0.9, 3.5], solid: false, props: { draw: true } }] }), 1);
      const w = E.worldOf(s);
      const o = E.objectById(w, 'w1');
      let openSeen = false;
      let shutSeen = false;
      for (let i = 0; i < 400; i++) {
        step(s, {});
        if (buriedBy(s, w, o)) shutSeen = true; else openSeen = true;
      }
      return openSeen && shutSeen ? true : 'open ' + openSeen + ', buried ' + shutSeen;
    }),
    check('沙暴堆起塔基沙坡：三眼井全开时是湿的，留得更久', () => {
      const mk = (all) => {
        const s = init({ ...quiet, storm_len_min_s: 1, storm_len_max_s: 1 }, tinyWorld({
          objects: [{ id: 'watertower', kind: 'tower', pos: [16, 1, 16], size: [9, 55, 9], solid: true, props: { climb: true, gate: true } }],
          spawn: [16, 26],
        }), 1);
        s.qanatAll = all;
        s.storm = { phase: 'storm', t: 10, dir: 0, hitT: 0 };
        run(s, 40);
        return s.ramp ? s.ramp.until - s.tick : 0;
      };
      const wet = mk(true);
      const dry = mk(false);
      return wet > dry && dry > 0 ? true : 'wet ' + wet + ', dry ' + dry;
    }),
    check('盗匪先起手再伤人，抡几锄就倒下并掉下家伙', () => {
      const s = init(quiet, tinyWorld(), 1);
      s.foes.length = 0;
      s.shots.length = 0;
      s.hero.yaw = 0;
      E.addFoe(s, { ...RAIDER_SKIRM, notice: 40, roam: 0, drops: [{ item: copy('saber'), chance: 1 }] }, [16, 1, 20], 'r1');
      let tele = -1;
      let hurtAt = -1;
      for (let i = 0; i < 400; i++) {
        step(s, {});
        const f = s.foes[0];
        if (tele < 0 && f && /windup|charge|aim|warn|tele/.test(String(f.state))) tele = i;
        if (hurtAt < 0 && s.hero.hp < s.cfg.maxHp) hurtAt = i;
      }
      const telegraph = tele >= 0 && hurtAt > tele + 3;
      const s2 = init(quiet, tinyWorld(), 1);
      s2.foes.length = 0;
      s2.shots.length = 0;
      E.addFoe(s2, { ...RAIDER_SKIRM, notice: 40, roam: 0, drops: [{ item: copy('saber'), chance: 1 }] }, [16, 1, 20], 'r1');
      let down = false;
      for (let i = 0; i < 700; i++) {
        const f = s2.foes[0];
        if (!f) break;
        if (f.state === 'down' || f.hp <= 0) { down = true; break; }
        const b = s2.hero.body.pos;
        const dx = f.body.pos[0] - b[0];
        const dz = f.body.pos[2] - b[2];
        const l = Math.hypot(dx, dz) || 1;
        step(s2, l > 2.4 ? { move: [dx / l, dz / l] } : { atk: i % 20 === 0 });
      }
      if (!down && s2.foes[0]) down = s2.foes[0].state === 'down' || s2.foes[0].hp <= 0;
      const lootN = (s2.loot || []).length;
      return telegraph && down && lootN > 0
        ? true
        : 'tele ' + tele + ', hurt ' + hurtAt + ', down ' + down + ', hp ' + (s2.foes[0] && s2.foes[0].hp) + ', loot ' + lootN;
    }),
    check('牵驼人沿商道走：人有自己的路线', () => {
      const s = init(quiet, tinyWorld(), 1);
      s.people.push({ id: 'p1', kind: 'trader', name: '牵驼人', color: '#b09a72', home: [16, 16], pos: [16, 1, 16], yaw: 0, move: 0, t: 1 });
      const x0 = s.people[0].pos[0];
      const z0 = s.people[0].pos[2];
      run(s, 200);
      const moved = Math.hypot(s.people[0].pos[0] - x0, s.people[0].pos[2] - z0) > 0.5;
      return moved ? true : 'moved ' + moved + ' at ' + s.people[0].pos.map((v) => v.toFixed(1)).join(',');
    }),
    check('双囊水袋把水从六涨到十', () => {
      const s = init(quiet, tinyWorld(), 1);
      run(s, 2);
      const before = s.hero.maxWater;
      E.giveItem(s, copy('secondskin'));
      run(s, 2);
      return before === 6 && s.hero.maxWater === 10 ? true : 'before ' + before + ', after ' + s.hero.maxWater;
    }),
    check('读刻石把规矩写进手记', () => {
      const s = init(quiet, tinyWorld({
        spawn: [16, 18],
        objects: [{ id: 'stone1', kind: 'stela', pos: [16, 15], size: [1.8, 3.4, 0.9], solid: true, props: { read: 'waterline' } }],
      }), 1);
      s.hero.yaw = Math.PI;
      run(s, 2);
      step(s, { use: true });
      return s.journal.some((j) => j.id === 'stone1') ? true : 'journal ' + s.journal.map((j) => j.id).join(',');
    }),
    check('倒下了在最后喝水或睡过的营地醒来，水袋剩一半，什么都不丢', () => {
      const s = init(quiet, tinyWorld(), 1);
      s.hero.home = [8, 1, 8];
      s.hero.water = 4;
      E.giveItem(s, copy('saber'));
      const had = E.countItem(s, 'saber');
      s.hero.hp = 1;
      hurt(s, null, 5, 'test', { unblockable: true });
      run(s, 3 * T + 10);
      return s.hero.hp === s.cfg.maxHp && E.distXZ(s.hero.body.pos, s.hero.home) < 3 && s.hero.water === 3 && E.countItem(s, 'saber') === had
        ? true : 'hp ' + s.hero.hp + ', water ' + s.hero.water + ', at ' + s.hero.body.pos.map((v) => v.toFixed(1)).join(',');
    }),
    check('三眼井全开后，塔顶按 E 开闸，目标就算完成', () => {
      const s = init(quiet, tinyWorld({ objects: [{ id: 'watertower', kind: 'tower', pos: [16, 1, 16], size: [9, 40, 9], solid: true, props: { climb: true, gate: true } }], spawn: [16, 26] }), 1);
      s.qanatAll = true;
      const tw = E.objectById(E.worldOf(s), 'watertower');
      s.hero.body.pos = [16, tw.pos[1] + tw.size[1] - 2, 16];
      run(s, 2);
      step(s, { use: true });
      return s.goalDone === true ? true : 'goal ' + s.goalDone;
    }),
  ];
}
