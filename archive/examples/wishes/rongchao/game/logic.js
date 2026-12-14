import * as E from './engine/index.js';

export const meta = {
  id: 'lava-tide-isles-bellcape',
  contract: 'openworld/2',
  engine: '0.4.1',
  hero: true,
  tickRate: E.TICK_RATE,
  verbs: ['pour', 'ditch', 'net', 'sow'],
  controls: {
    a: '跳；这一界没有滑翔，风托不住人',
    b: '引水：花一点水冷却前方热壳、在熔岩边浇出石台、喷出蒸汽',
    x: '按住开渠：在温壳或潮泥上开沟，沟边渗水变冷',
    y: '撒网：先浸湿，再撒出，两秒内再按一次收网拖人',
  },
  heroVerbs: { use: 'sow' },
  maxTicks: E.TICK_RATE * 60 * 60,
};

export const phases = [
  { id: 'low', name: '低潮', recurs: true },
  { id: 'high', name: '高潮', recurs: true },
  { id: 'spring', name: '大潮', recurs: true },
  { id: 'night', name: '夜涌', recurs: true },
];

export function setPhase(state, id) {
  const c = state.cfg;
  const cyc = c.tideCycle;
  if (id === 'low') state.tick = Math.floor(state.tick / cyc) * cyc + 10;
  if (id === 'high') state.tick = Math.floor(state.tick / cyc) * cyc + Math.round(cyc * 0.8);
  if (id === 'spring') state.tick = cyc * 2 + 10;
  if (id === 'night') state.tick = Math.ceil(state.tick / c.dayTicks) * c.dayTicks + Math.round(c.dayTicks * 0.75);
  state.tidePhase = '';
  return state;
}

const T = E.TICK_RATE;
const NEAR = 240;
const PI = Math.PI;
const num = (p, k, d) => (Number.isFinite(p?.[k]) ? p[k] : d);
const idx = (world, x, z) => (typeof E.cellIndex === 'function' ? E.cellIndex(world, x, z) : Math.floor(z / world.cell) * world.W + Math.floor(x / world.cell));
const colPos = (world, i) => [((i % world.W) + 0.5) * world.cell, world.heights ? world.heights[i] : 0, (Math.floor(i / world.W) + 0.5) * world.cell];
const emit = (state, e) => { state.events.push(e); };

const ITEMS = {
  hoe: { id: 'hoe', name: '潮锄', kind: 'weapon', type: 'staff', dmg: 2, reach: 2.6, color: '#8a6a43', text: '挖沟、掀蟹、也打人；一抡扫开一片' },
  fishspear: { id: 'fishspear', name: '鱼叉', kind: 'weapon', type: 'spear', dmg: 2, reach: 3.2, color: '#b8b2a0', text: '退一步就是一条命；叉上的鱼还在跳' },
  hook: { id: 'hook', name: '船钩', kind: 'weapon', type: 'blade', dmg: 2.5, color: '#6a5a4a', text: '弯钩勾船板，也勾人' },
  axe: { id: 'axe', name: '板斧', kind: 'weapon', type: 'heavy', dmg: 4, color: '#4b4a52', text: '砍缆绳的斧，慢，一下就把人打得站不住' },
  crossbow: { id: 'crossbow', name: '弩', kind: 'weapon', type: 'bow', dmg: 2, color: '#7a5a3a', text: '在汽外打你；你在汽里它打不着' },
  bellhammer: { id: 'bellhammer', name: '钟锤', kind: 'weapon', type: 'heavy', dmg: 3, color: '#c9a24a', text: '铸铜的锤，沉；砸得开人，也敲得响钟' },
  fishmail: { id: 'fishmail', name: '鱼皮甲', kind: 'armor', def: 0.2, mods: { swim: 0.1 }, color: '#4a6f8a', text: '挡两成伤，在水里不拖人' },
  shellmail: { id: 'shellmail', name: '硫壳甲', kind: 'armor', def: 0.35, mods: { speed: -0.05 }, color: '#d8cf7a', text: '沉，可它把热气也一起挡在外头' },
  rayhide: { id: 'rayhide', name: '熔鳐皮', kind: 'armor', def: 0.15, mods: { speed: 0.05 }, color: '#b05a4a', text: '薄而有弹性，贴着热气也不烫' },
  saltcharm: { id: 'saltcharm', name: '盐晶坠', kind: 'charm', mods: { stamina: 30 }, color: '#e8e0c0', text: '贴着胸口，气长一截' },
  coldpendant: { id: 'coldpendant', name: '冷石佩', kind: 'charm', mods: { maxHp: 10 }, color: '#6f7378', text: '热九十以下的壳不再烫手：刚露的滩你第一个敢走' },
  grilled: { id: 'grilled', name: '烤潮鱼', kind: 'food', heal: 2, color: '#c58b4a', text: '回两点生命' },
  cake: { id: 'cake', name: '潮谷饼', kind: 'food', heal: 3, color: '#d8b46a', text: '用谷换的，回三点' },
  crabmeat: { id: 'crabmeat', name: '蟹肉', kind: 'food', heal: 1, color: '#d27a6a', text: '生吃也顶一会儿' },
  waterskin: { id: 'waterskin', name: '陶水囊', kind: 'charm', color: '#8a6a4a', text: '水上限加四：渠桥能更长，汽能放更多' },
  longhoe: { id: 'longhoe', name: '长渠铲', kind: 'charm', color: '#6a5a4a', text: '开渠更长，泥里水里都开得动' },
  tidedial: { id: 'tidedial', name: '潮盘', kind: 'charm', color: '#c9a24a', text: '屏幕上一根潮位条和下一次落潮的秒数' },
  sail: { id: 'sail', name: '船帆', kind: 'charm', color: '#d8d0b0', text: '潮舟变帆船：外海快一倍' },
  coldstone: { id: 'coldstone', name: '冷石佩', kind: 'charm', mods: { maxHp: 10 }, color: '#6f7378', text: '热九十以下的壳不再烫手' },
  grain: { id: 'grain', name: '谷', kind: 'food', heal: 0, color: '#9fbf5a', text: '一穗谷' },
};

const RAIDERS = [
  { type: 'skirmisher', name: '掠潮手', kind: 'raider', color: '#6a4a3a', hp: 4, dmg: 1, speed: 5.2, notice: 18, roam: 12, respawn: 180, weapon: 'blade', drops: [{ item: ITEMS.hook, chance: 0.35 }, { item: ITEMS.grain, chance: 0.8 }] },
  { type: 'archer', name: '掠潮弩手', kind: 'raider', color: '#7a5a4a', hp: 3, dmg: 1, speed: 4.8, notice: 16, roam: 10, respawn: 180, weapon: 'bow', drops: [{ item: ITEMS.crossbow, chance: 0.35 }, { item: ITEMS.grain, chance: 0.7 }] },
  { type: 'brute', name: '掠潮头目', kind: 'raider', color: '#4a352a', hp: 8, dmg: 1.5, speed: 4.1, notice: 20, roam: 10, respawn: 220, weapon: 'heavy', drops: [{ item: ITEMS.axe, chance: 0.8 }, { item: ITEMS.saltcharm, chance: 0.35 }, { item: ITEMS.grain, chance: 1 }] },
];

const CRABS = { type: 'beast', name: '潮蟹', kind: 'crab', color: '#b35a4a', hp: 3, dmg: 1, size: [0.9, 0.7, 1.2], notice: 12, roam: 8, respawn: 120, drops: [{ item: ITEMS.crabmeat, chance: 0.7 }] };

const BIOME_NAMES = { tideflat: '潮田滩', highisle: '高岛', caldera: '火海', steamfield: '烟林', outersea: '外海' };

const PLACE_TEXT = {
  field: '一垄垄浅绿的谷立在黑滩上，石堆界标和一道小水沟；涨潮前最后四十秒最热闹，也最招船。',
  village: '石阶、木屋、水窖、晒鱼架，村口一口钟。可以灌水、歇脚（倒下在这里醒来）、用谷换饼。',
  cistern: '半埋的石槽，盖着一块冷石。E 灌满水；在烫滩上它就是一条沟的水源。',
  tideslate: '一根刻着水位刻度的石柱：潮三百秒一轮，热壳四十以下才能种，低潮前一百秒长船靠滩。',
  wreck: '半埋的船骨与货箱：谷、盐晶坠、长渠铲、一张旧潮图，有时里面睡着一窝蟹。',
  spring: '发白的硫坡，泉眼十二秒冲一次四十米高的汽柱。泼水进去会喷呛汽。',
  raft: '一片灰白的浮石在岩浆上慢慢转，边上立着一根撑篙。',
  watchtower: '十二米的石塔，顶上一口铜钟和一张潮表。敲钟把耕潮人叫回高处，也会把抢潮的人引来。',
  heart: '一圈黑石环，环心空着钟座，石上刻着「钟在对岸」。真正的潮钟在火海对岸的钟岬。',
  bellfoundry: '半开的石棚，泥范、铜锭和三排刻痕木牌；守钟人只认三茬与九穗谷。',
  bellcape: '火海对岸的黑石崖，八米青铜钟架；崖脚一道九十米黑滩只在低潮露出。',
};

const MESSAGES = {
  ...E.KIT_MESSAGES,
  'verb:pour': '引水：壳冷了，汽冒起来',
  'verb:ditch': '开渠：沟底渗水，两侧冷下来',
  'verb:net': '撒网',
  'verb:sow': '播下一把谷',
  'verb:ring': '九声钟响压过火海',
  'tide-low': '落潮了，黑滩一层层露出来',
  'tide-pre': '涨潮前的热风来了，壳开始发红',
  'tide-high': '涨潮了，低处的石面都盖回熔岩',
  springtide: '大潮：水位更低，熔心的石环露出六十秒',
  raid: '外海的长船压过来了：掠潮帮来抢收成',
  geyser: '硫泉冲天喷起，汽柱四十米高',
  'field-flood': '一片田被潮盖掉了',
  harvest: '收了一垄谷',
  'harvest-field': '帮着抢收了一把',
  fill: '水囊灌满了',
  bell: '敲响了钟：耕潮人会往高处跑',
  sleep: '在高岛村歇脚：倒下会在这里醒来',
  'no-water': '水囊空了：去水窖、泉或冷海边舀水',
  'net-wet': '网浸湿了',
  'net-throw': '网撒出去，罩住了一个',
  'net-miss': '网落空了',
  'net-pull': '收网，把人拖了过来',
  'net-slip': '网脱手了',
  'ditch-bridge': '沟划到熔岩边，冷海水灌进去，石台硬了',
  'too-hot-ditch': '壳太烫，沟开不动',
  lava: '踩进熔岩！快退出去',
  hot: '烫壳灼脚',
  'steam-hit': '蒸汽里有人被烫得踉跄',
  'ray-windup': '壳下鼓起一个发红的包——熔鳐要扑了',
  'ray-down': '熔鳐干死了',
  'ray-stranded': '熔鳐被引上冷石，搁浅了',
  'raider-burn': '掠潮手被烫得站不住',
  'raider-drown': '一个掠潮手被涨潮吞了，货随退潮漂回滩上',
  revive: '在最近歇过的高岛村醒来：水和兵器都还在，只丢了几穗谷',
  goal: '潮钟响了：整片火海都听见了',
  'farmer-harvest': '耕潮人在抢收',
  'no-grain': '没有谷可播了',
  'not-warm': '这里还太烫，种不下去',
  'place-found': '在手记上记下了这处地方',
  'credit': '木牌上多刻一道：这一茬算你的',
  'hammer-got': '守钟人把钟锤交到你手里：沉甸甸的',
  'need-credits': '守钟人摇头：木牌上还差几道刻痕',
  'need-grain': '守钟人看着谷堆：还差几穗',
  'need-hammer': '钟只认钟锤：先去铸钟棚换锤',
  'foundry-talk': '守钟人：钟在对岸的钟岬，低潮过黑滩',
  'heart-read': '刻石上四个字：钟在对岸',
  'first': '',
};

const FIRSTS = {
  high: ['涨潮', '熔潮盖过黑滩，低处的石面都成了熔岩；下一潮露出来的是新壳。'],
  low: ['落潮', '黑滩退出来还烫，六七十秒后才温到能种。'],
  spring: ['大潮', '每第三潮更低四米，低潮多四十秒，熔心的石脊宽到五米。'],
  raid: ['抢潮', '低潮前一百秒，长船靠滩，专抢立着的谷最多的田。'],
  ditch: ['开渠', '沟底渗水，能把两侧一米冷到二十；沟划到熔岩边会硬出石台。'],
  steam: ['蒸汽', '泼水进热壳会起四米汽云，汽里看不见人。'],
  sow: ['播种', '温壳上播一把谷，四十秒熟；立着的谷越多，来的船越多。'],
  net: ['撒网', '网要先用一点水浸湿；网住后两秒内再按一次收网。'],
  geyser: ['硫喷', '烟林的泉眼每十二秒冲一次，四秒喷、八秒停。'],
  ray: ['熔鳐', '熔鳐跟着潮线游；引上冷石会搁浅、僵住、干死。'],
  goal: ['潮钟', '熔心的潮钟早已搬到火海对岸的钟岬。'],
  place: ['手记', '走过一处地方，手记里就会记下它。'],
  credit: ['三茬', '自己播下、撑过四十秒、亲手收下的谷，才算一茬。木牌上多一道刻痕。'],
  hammer: ['钟锤', '三刻九穗换来的钟锤。趁低潮过钟岬崖脚的黑滩，按 E 敲钟。'],
  bellcape: ['潮钟岬', '火海对岸的钟岬，崖脚九十米黑滩只在低潮露出。钟只认钟锤。'],
  heart: ['空钟座', '熔心的钟座空了，石上刻着四个字：钟在对岸。'],
  ring: ['九声', '九声压过火海，各村的钟一起应和。'],
};

function addJournal(state, id, title, text) {
  if (state.journal.some((j) => j.id === id)) return false;
  state.journal.push({ id, title, text });
  return true;
}

function first(state, key) {
  if (!FIRSTS[key] || state.firsts.includes(key)) return;
  state.firsts.push(key);
  addJournal(state, 'first-' + key, FIRSTS[key][0], FIRSTS[key][1]);
}

const GONE = new WeakMap();
function goneSet(state) {
  let c = GONE.get(state);
  if (!c || c.ver !== state.goneVer) {
    c = { ver: state.goneVer, set: new Set(state.gone) };
    GONE.set(state, c);
  }
  return c.set;
}
function markGone(state, id) {
  const set = goneSet(state);
  if (set.has(id)) return false;
  state.gone.push(id);
  state.goneVer++;
  GONE.set(state, { ver: state.goneVer, set: new Set(state.gone) });
  return true;
}
function isGone(state, id) { return goneSet(state).has(id); }

function tideInfo(state) {
  const c = state.cfg;
  const cyc = c.tideCycle;
  const index = Math.floor(state.tick / cyc);
  const t = state.tick - index * cyc;
  const big = ((index % 3) + 3) % 3 === 2;
  const lowT = Math.round(cyc * 0.5) + (big ? Math.round(cyc * 40 / 300) : 0);
  const preT = Math.round(cyc * 0.1);
  const riseT = Math.round(cyc * 0.066);
  const lowL = c.tideLow - (big ? c.tideBigExtra : 0);
  const highL = c.tideHigh;
  let phase; let level;
  if (t < lowT) { phase = 'low'; level = lowL; }
  else if (t < lowT + preT) { phase = 'pre'; level = lowL; }
  else if (t < lowT + preT + riseT) { phase = 'rise'; level = E.lerp(lowL, highL, (t - lowT - preT) / Math.max(1, riseT)); }
  else { phase = 'high'; level = highL; }
  return { phase, level, big, index, t, cycle: cyc, lowL, highL, lowT, preT, riseT };
}

const isNight = (state) => (state.tick % state.cfg.dayTicks) / state.cfg.dayTicks >= 0.65;

function isTideColumn(state, world, x, z) {
  const b = E.biomeAt(world, x, z);
  const h = E.columnHeight(world, x, z);
  const m = E.materialAt(world, x, z);
  if (!Number.isFinite(h) || h > 1e3) return false;
  if (b === 'tideflat') return h <= state.cfg.tideHigh + 1.8 && h > -30;
  if (!b) return h <= Math.max(2, state.cfg.tideHigh + 1) && (m === 'warm' || m === 'hot' || m === 'mud' || m === 'ash' || m === 'sand' || m === 'lava');
  return false;
}

function updateColumn(state, world, x, z) {
  if (!isTideColumn(state, world, x, z)) return null;
  const i = idx(world, x, z);
  if (i < 0) return null;
  const info = tideInfo(state);
  const h = E.columnHeight(world, x, z);
  if (state.platformUntil[i] > state.tick) {
    const rec = { m: 'cold', h: 0, last: state.tick };
    state.heat[i] = rec;
    return rec;
  }
  if (h <= info.level) {
    const cur = state.heat[i];
    if (!cur || cur.m !== 'lava') { state.heat[i] = { m: 'lava', h: 100, last: state.tick }; state.paintDirty = true; }
    return state.heat[i];
  }
  let rec = state.heat[i];
  if (!rec) { rec = { m: 'hot', h: 100, last: state.tick }; state.heat[i] = rec; state.paintDirty = true; }
  else if (rec.m === 'lava') { rec = { m: 'hot', h: 100, last: state.tick }; state.heat[i] = rec; state.paintDirty = true; }
  let dt = (state.tick - (Number.isFinite(rec.last) ? rec.last : state.tick)) / T;
  if (dt < 0) dt = 0;
  if (dt > 2) dt = 2;
  rec.last = state.tick;
  let ht = rec.h;
  if (state.coldUntil[i] > state.tick) ht = 0;
  else {
    if (info.phase === 'pre') ht = Math.min(100, ht + 2 * dt);
    ht = Math.max(0, ht - (isNight(state) ? state.cfg.coolNight : state.cfg.coolDay) * dt);
  }
  rec.h = ht;
  const m = ht > 60 ? 'hot' : ht > 25 ? 'warm' : 'cold';
  if (m !== rec.m) { rec.m = m; state.paintDirty = true; }
  return rec;
}

function peekColumn(state, world, x, z) {
  const i = idx(world, x, z);
  if (i < 0) return null;
  const rec = state.heat[i];
  if (rec) return rec;
  if (!isTideColumn(state, world, x, z)) return null;
  const info = tideInfo(state);
  const h = E.columnHeight(world, x, z);
  if (state.platformUntil[i] > state.tick) return { m: 'cold', h: 0 };
  if (h <= info.level) return { m: 'lava', h: 100 };
  return { m: 'hot', h: 100 };
}

function refreshTideAround(state, world, pos, radius) {
  const c = world.cell;
  const cx = Math.floor(pos[0] / c);
  const cz = Math.floor(pos[2] / c);
  const n = Math.ceil(radius / c);
  for (let dz = -n; dz <= n; dz++) {
    for (let dx = -n; dx <= n; dx++) {
      const x = (cx + dx + 0.5) * c;
      const z = (cz + dz + 0.5) * c;
      if (x < 0 || z < 0 || x >= world.sizeM[0] || z >= world.sizeM[1]) continue;
      updateColumn(state, world, x, z);
    }
  }
}

function pruneHeat(state, world) {
  const keys = Object.keys(state.heat);
  if (keys.length <= 4500) return;
  const p = state.hero.body.pos;
  const arr = [];
  for (const k of keys) { const q = colPos(world, Number(k)); arr.push([k, E.distXZ(q, p)]); }
  arr.sort((a, b) => a[1] - b[1]);
  const keep = new Set();
  for (let i = 0; i < arr.length && i < 3500; i++) keep.add(arr[i][0]);
  for (const k of keys) if (!keep.has(k) && !(state.platformUntil[k] > state.tick)) delete state.heat[k];
  state.paintDirty = true;
}

function cycleEnd(state) { const info = tideInfo(state); return (info.index + 1) * info.cycle; }

function drySpot(state, world, near, radius, biome) {
  let fallback = null;
  for (let k = 0; k < 60; k++) {
    const px = near ? near[0] + (E.rand(state) * 2 - 1) * radius : 20 + E.rand(state) * (world.sizeM[0] - 40);
    const pz = near ? (near.length > 2 ? near[2] : near[1]) + (E.rand(state) * 2 - 1) * radius : 20 + E.rand(state) * (world.sizeM[1] - 40);
    if (px < 2 || pz < 2 || px > world.sizeM[0] - 2 || pz > world.sizeM[1] - 2) continue;
    if (biome && E.biomeAt(world, px, pz) !== biome) continue;
    const h = E.columnHeight(world, px, pz);
    if (!Number.isFinite(h) || h > 1e3) continue;
    const rec = peekColumn(state, world, px, pz);
    if (rec && rec.m === 'lava') continue;
    if (h < 0) continue;
    const at = [px, h, pz];
    if (h > state.cfg.tideHigh + 0.4 && (!rec || rec.h < 45)) return at;
    if (!fallback && h > state.cfg.tideHigh + 0.4) fallback = at;
    if (!fallback) fallback = at;
  }
  return fallback || [world.spawn[0], world.spawn[1], world.spawn[2]];
}

function farSpot(state, world, near, radius, minFromSpawn) {
  for (let k = 0; k < 40; k++) {
    const at = drySpot(state, world, near, radius, null);
    if (E.distXZ(at, world.spawn) > minFromSpawn) return at;
  }
  for (let k = 0; k < 40; k++) {
    const at = drySpot(state, world, null, 0, null);
    if (E.distXZ(at, world.spawn) > minFromSpawn) return at;
  }
  return drySpot(state, world, near, radius, null);
}

function buildFields(state, world) {
  const places = (world.places || []).filter((p) => p.site === 'field');
  state.fields = places.map((p, i) => ({ id: 'field-' + i, placeId: p.id, pos: [p.pos[0], p.pos[2]], y: p.pos[1], crop: 3, covered: false }));
  if (!state.fields.length) {
    const at = drySpot(state, world, world.spawn, 24, null);
    state.fields.push({ id: 'field-fallback', placeId: null, pos: [at[0], at[2]], y: at[1], crop: 1, covered: false });
  }
}

function dropFind(state, world, place, item, ox, oz) {
  const x = place.pos[0] + (ox || 0);
  const z = place.pos[2] + (oz || 0);
  const y = E.topAt(world, x, z, Infinity, state.gone);
  if (!Number.isFinite(y)) return;
  E.dropLoot(state, { ...item, count: item.count || 1 }, [x, y + 0.2, z]);
}

function buildFinds(state, world) {
  const places = world.places || [];
  let otherWeapon = false;
  for (const p of places) {
    if (p.site === 'wreck') {
      dropFind(state, world, p, ITEMS.waterskin, 2, 0);
      dropFind(state, world, p, ITEMS.longhoe, -2, 1);
      dropFind(state, world, p, ITEMS.saltcharm, 0, -2);
      dropFind(state, world, p, { ...ITEMS.grain, count: 2 }, 1, 2);
    }
    if (p.site === 'spring') { dropFind(state, world, p, ITEMS.coldpendant, 1.5, 0); dropFind(state, world, p, ITEMS.shellmail, -1.5, 1); dropFind(state, world, p, ITEMS.coldstone, 0, 2.2); }
    if (p.site === 'watchtower') { dropFind(state, world, p, ITEMS.tidedial, 2, 0); }
    if (p.site === 'village') { dropFind(state, world, p, ITEMS.fishspear, 4, 0); dropFind(state, world, p, ITEMS.fishmail, -4, 2); dropFind(state, world, p, ITEMS.cake, 0, -4); dropFind(state, world, p, { ...ITEMS.grain, count: 2 }, -3, -3); otherWeapon = true; }
    if (p.site === 'cistern') { dropFind(state, world, p, ITEMS.waterskin, 1.4, 0); }
  }
  if (!otherWeapon) {
    const at = drySpot(state, world, world.spawn, 12, null);
    E.dropLoot(state, { ...ITEMS.fishspear, count: 1 }, [at[0], at[1] + 0.2, at[2]]);
  }
}

function spawnFarmers(state, world) {
  const villages = (world.places || []).filter((p) => p.site === 'village');
  const fields = state.fields;
  for (let i = 0; i < state.cfg.farmerCount; i++) {
    const home = villages.length ? villages[i % villages.length].pos : world.spawn;
    const field = fields.length ? fields[i % fields.length] : null;
    const at = drySpot(state, world, home, 8, null);
    state.farmers.push({
      id: 'farmer-' + i, home: [home[0], home[2]], fieldPos: field ? field.pos.slice() : [home[0], home[2]], fieldId: field ? field.id : null,
      body: E.makeBody({ pos: [at[0], E.topAt(world, at[0], at[2], Infinity, state.gone), at[2]], r: 0.35, h: 1.7, mass: 1 }),
      yaw: E.rand(state) * PI * 2, state: 'home', alive: true, carry: 0, bellAt: -999, respawnAt: 0, workAt: 0,
    });
  }
}

function foeDef(def) {
  return { ...def, drops: (def.drops || []).map((d) => ({ ...d, item: { ...d.item } })) };
}

function spawnFoes(state, world) {
  const fields = state.fields;
  const fieldPlaces = fields.map((f) => [f.pos[0], f.y, f.pos[1]]);
  const base = (i) => (fieldPlaces.length ? fieldPlaces[i % fieldPlaces.length] : world.spawn);
  let n = 0;
  for (let i = 0; i < state.cfg.raiderCount; i++) {
    const at = farSpot(state, world, base(i), 16, 90);
    E.addFoe(state, foeDef(RAIDERS[i % RAIDERS.length]), [at[0], at[1], at[2]], 'raider-' + i);
    n++;
  }
  for (let i = 0; i < state.cfg.crabCount; i++) {
    const at = farSpot(state, world, base(i + 1), 20, 90);
    E.addFoe(state, foeDef(CRABS), [at[0], at[1], at[2]], 'crab-' + i);
    n++;
  }
  let guard = 0;
  while (n > 0 && n < 3 && guard++ < 6) {
    const at = farSpot(state, world, world.spawn, 60, 90);
    const def = RAIDERS[n % RAIDERS.length];
    E.addFoe(state, foeDef(def), [at[0], at[1], at[2]], 'extra-raider-' + guard);
    n++;
  }
}

function spawnGulls(state, world) {
  const springs = (world.places || []).filter((p) => p.site === 'spring');
  const heart = (world.places || []).find((p) => p.site === 'heart');
  const homes = springs.length ? springs.map((p) => p.pos) : heart ? [heart.pos] : [world.spawn];
  for (let i = 0; i < state.cfg.gullCount; i++) {
    const h = homes[i % homes.length];
    state.gulls.push({ id: 'gull-' + i, home: [h[0], h[2]], pos: [h[0], h[1] + 14, h[2]], look: E.randInt(state, 90) });
  }
}

function spawnRays(state, world) {
  const caldera = (world.places || []).filter((p) => p.site === 'heart' || p.site === 'raft');
  if (!caldera.length) return;
  for (let i = 0; i < state.cfg.rayCount; i++) {
    const base = caldera[i % caldera.length].pos;
    let at = null;
    for (let k = 0; k < 30; k++) {
      const q = drySpot(state, world, base, 30, 'caldera');
      if (E.distXZ(q, world.spawn) > 80) { at = q; break; }
    }
    if (!at) continue;
    state.rays.push({ id: 'ray-' + i, body: E.makeBody({ pos: [at[0], Math.max(at[1], state.cfg.tideLow) + 0.5, at[2]], r: 0.6, h: 0.7, grav: 0, mass: 3 }), yaw: E.rand(state) * PI * 2, hp: 5, maxHp: 5, state: 'swim', t: 0, home: [at[0], at[2]], downAt: -999, hurtAt: -999, bit: false });
  }
}

export function init(params, spec, seed) {
  const world = E.loadWorld(spec);
  const cfg = {
    speed: num(params, 'player_speed', 5.5),
    jump: num(params, 'jump_speed', 8.2),
    maxHp: Math.round(num(params, 'max_hp', 12)),
    tideCycle: Math.round(num(params, 'tide_cycle_s', 300) * T),
    tideLow: num(params, 'tide_low_level', -6),
    tideHigh: num(params, 'tide_high_level', 2),
    tideBigExtra: num(params, 'tide_big_extra', 4),
    coolDay: num(params, 'heat_cool_per_s', 1),
    coolNight: num(params, 'heat_night_cool', 0.5),
    lavaDps: num(params, 'lava_damage', 3),
    growTicks: Math.round(num(params, 'sow_grow_s', 40) * T),
    waterMax: Math.round(num(params, 'water_max', 6)),
    waterskinBonus: Math.round(num(params, 'waterskin_bonus', 4)),
    grainMax: Math.round(num(params, 'grain_max', 30)),
    startGrain: Math.round(num(params, 'start_grain', 5)),
    ditchMax: num(params, 'ditch_max_m', 8),
    netRange: num(params, 'net_range', 8),
    dayTicks: Math.round(num(params, 'day_s', 600) * T),
    farmerCount: Math.round(num(params, 'farmer_count', 12)),
    raiderCount: Math.round(num(params, 'raider_count', 4)),
    crabCount: Math.round(num(params, 'crab_count', 4)),
    gullCount: Math.round(num(params, 'gull_count', 6)),
    rayCount: Math.round(num(params, 'ray_count', 3)),
    raidBoats: Math.round(num(params, 'raid_boats', 2)),
    maxFoes: Math.round(num(params, 'max_foes', 18)),
    geyserEvery: Math.round(num(params, 'geyser_every_s', 12) * T),
    geyserOn: Math.round(num(params, 'geyser_on_s', 4) * T),
    reviveWait: Math.round(num(params, 'revive_wait_s', 1.6) * T),
    calmTicks: Math.round(num(params, 'start_calm_s', 10) * T),
    marksNeeded: Math.round(num(params, 'marks_needed', 3)),
    hammerCost: Math.round(num(params, 'hammer_grain_cost', 9)),
  };
  const rng = E.seedRng(seed);
  const state = {
    worldId: world.id, rng, tick: 0, cfg, status: 'running', endReason: null,
    hero: null, foes: [], loot: [], shots: [], gone: [], goneVer: 0,
    events: [], msgs: [], said: {}, journal: [], firsts: [], read: [], found: [],
    heat: {}, coldUntil: {}, platformUntil: {}, platforms: [], ditches: {}, ditch: null,
    net: { wet: false, target: null, thrownAt: -999, pulledAt: 0, caughtUntil: 0 },
    steams: [], fields: [], plots: [], farmers: [], gulls: [], rays: [],
    tidePhase: '', tideLevel: cfg.tideLow, bigTide: false, tideIndex: 0,
    raidCycle: -1, raid: { active: false, start: -1 }, bells: 0, goalDone: false, seq: 0,
    paintVersion: 0, paintDirty: false, momentCalm: false,
    waterTimer: 0, geyserOn: false, heatPain: 0, msgAt: {}, calmUntil: cfg.calmTicks,
    harvestCredits: 0, hammerGiven: false, bellRung: false, foundryPos: null, bellPos: null, keeper: null,
  };
  state.hero = Object.assign(E.makeHero({ pos: world.spawn, maxHp: cfg.maxHp, speed: cfg.speed, jump: cfg.jump, climb: 5, items: [ITEMS.hoe, { ...ITEMS.grilled, count: 2 }] }), {
    yaw: 0, water: cfg.waterMax, waterMax: cfg.waterMax, grain: cfg.startGrain,
    safe: world.spawn.slice(), home: world.spawn.slice(), downT: 0, knockouts: 0,
    hasColdstone: false, hasLonghoe: false, hasWaterskin: false, hasDial: false, hasSail: false, hasHammer: false, swimTicks: 0,
  });
  buildFields(state, world);
  const villages = (world.places || []).filter((p) => p.site === 'village');
  if (villages.length) state.hero.home = [villages[0].pos[0] + 2, villages[0].pos[1], villages[0].pos[2] + 2];
  const foundryPlace = (world.places || []).find((p) => p.site === 'bellfoundry');
  if (foundryPlace) {
    state.foundryPos = foundryPlace.pos.slice();
    const kx = foundryPlace.pos[0] + 2;
    const kz = foundryPlace.pos[2] + 2;
    const ky = E.topAt(world, kx, kz, Infinity, state.gone);
    state.keeper = { id: 'bellkeeper', name: '守钟人', pos: [kx, Number.isFinite(ky) ? ky : foundryPlace.pos[1], kz], home: [kx, kz], yaw: 0, state: 'work' };
  }
  const bellPlace = (world.places || []).find((p) => p.site === 'bellcape');
  if (bellPlace) state.bellPos = bellPlace.pos.slice();
  else {
    const bellObj = E.objectById(world, 'bellcape');
    if (bellObj) state.bellPos = bellObj.pos.slice();
  }
  buildFinds(state, world);
  spawnFarmers(state, world);
  spawnFoes(state, world);
  spawnGulls(state, world);
  spawnRays(state, world);
  addJournal(state, 'start', '潮耕人', 'Space 跳，J 挥锄，K 格挡，Shift 滚。L 引水，U 开渠，I 撒网。E 在温壳上播种，熟了再按 E 收；自己种熟三茬，去火海对岸村尾的铸钟棚交九穗谷换钟锤，再趁低潮过钟岬崖脚的黑滩，按 E 敲响潮钟。潮钟在出生村约五百六十米外的火海对岸。');
  return state;
}

function syncGear(state) {
  const has = (id) => E.countItem(state, id) > 0;
  state.hero.hasColdstone = has('coldstone') || has('coldpendant');
  state.hero.hasLonghoe = has('longhoe');
  state.hero.hasWaterskin = has('waterskin');
  state.hero.hasDial = has('tidedial');
  state.hero.hasSail = has('sail');
  state.hero.hasHammer = has('bellhammer');
  state.hero.waterMax = state.cfg.waterMax + (state.hero.hasWaterskin ? state.cfg.waterskinBonus : 0);
  if (state.hero.water > state.hero.waterMax) state.hero.water = state.hero.waterMax;
}

function addPlot(state, x, z) {
  const y = E.topAt(E.worldOf(state), x, z, Infinity, state.gone);
  state.seq++;
  state.plots.push({ id: 'plot-' + state.tick + '-' + state.seq, pos: [x, z], y: Number.isFinite(y) ? y : 1, alive: true, matureAt: state.tick + state.cfg.growTicks, watered: 0, harvestedAt: 0, mine: true, credited: false });
}

function harvestPlot(state, p) {
  p.alive = false;
  p.harvestedAt = state.tick;
  const n = 3 + E.randInt(state, 2);
  state.hero.grain = Math.min(state.cfg.grainMax, state.hero.grain + n);
  if (p.mine && !p.credited) {
    p.credited = true;
    state.harvestCredits = Math.min(state.cfg.marksNeeded, state.harvestCredits + 1);
    first(state, 'credit');
    emit(state, 'credit');
  }
  emit(state, 'harvest');
}

function nearestObject(state, world, pos, kinds, r) {
  let best = null;
  let bd = Infinity;
  for (const o of E.objectsNear(world, pos[0], pos[2], r)) {
    if (isGone(state, o.id)) continue;
    if (kinds && !kinds.includes(o.kind)) continue;
    const d = E.distXZ(o.pos, pos);
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}

function nearestFoe(state, pos, r) {
  let best = null;
  let bd = r;
  for (const f of state.foes) {
    if (f.state === 'down') continue;
    if (!f.body) continue;
    const d = E.distXZ(f.body.pos, pos);
    if (d < bd) { bd = d; best = f; }
  }
  return best;
}

function canSowAt(state, world, x, z) {
  const rec = updateColumn(state, world, x, z);
  if (rec) return rec.m !== 'lava' && rec.h < 40;
  const m = E.materialAt(world, x, z);
  const h = E.columnHeight(world, x, z);
  return Number.isFinite(h) && h > tideInfo(state).level && (m === 'warm' || m === 'mud' || m === 'ash' || m === 'cold' || m === 'moss' || m === 'sand');
}

function heartAt(state, world, p) {
  const place = (world.places || []).find((pl) => pl.site === 'heart');
  const obj = E.objectById(world, 'heart') || nearestObject(state, world, p, ['heartcone'], 18);
  return { place, obj };
}

function doUse(state, world) {
  const hero = state.hero;
  const p = hero.body.pos;
  if (state.bellPos && E.distXZ(state.bellPos, p) < 12) {
    if (state.goalDone) { emit(state, 'bell'); return; }
    if (E.countItem(state, 'bellhammer') > 0 || hero.hasHammer) {
      state.goalDone = true;
      state.bellRung = true;
      state.status = 'won';
      state.endReason = '九声压过火海';
      first(state, 'bellcape');
      first(state, 'ring');
      emit(state, 'goal');
      emit(state, 'verb:ring');
      return;
    }
    first(state, 'bellcape');
    emit(state, 'need-hammer');
    return;
  }
  if (state.foundryPos && E.distXZ(state.foundryPos, p) < 9) {
    if (E.countItem(state, 'bellhammer') > 0 || hero.hasHammer) { emit(state, 'foundry-talk'); return; }
    if (state.harvestCredits < state.cfg.marksNeeded) { emit(state, 'need-credits'); return; }
    if (hero.grain < state.cfg.hammerCost) { emit(state, 'need-grain'); return; }
    hero.grain -= state.cfg.hammerCost;
    E.giveItem(state, { ...ITEMS.bellhammer, count: 1 });
    state.hammerGiven = true;
    first(state, 'hammer');
    emit(state, 'hammer-got');
    return;
  }
  const heart = heartAt(state, world, p);
  if ((heart.place && E.distXZ(heart.place.pos, p) < 16) || (heart.obj && E.distXZ(heart.obj.pos, p) < 16)) {
    first(state, 'heart');
    emit(state, 'heart-read');
    return;
  }
  const slate = nearestObject(state, world, p, ['slate'], 3.2);
  if (slate) {
    const lines = [
      '潮水三百秒一轮：低一百五十秒，涨前三十秒发烫，高九十秒。',
      '新露的壳一百热，六十秒后才温到能种；四十以下才安全。',
      '低潮前一百秒长船靠滩，专抢立着的谷最多的田。',
      '大潮每第三潮：再低四米，低潮多四十秒，石脊宽到五米。',
      '潮钟在火海对岸的钟岬：自己种熟三茬、交九穗谷换钟锤，趁低潮过黑滩。',
    ];
    const sid = String(slate.id);
    const parts = sid.split('-');
    const n = Number(parts[parts.length - 1]) || 1;
    const fresh = addJournal(state, 'slate-' + slate.id, '潮表石', lines[(n - 1) % lines.length]);
    if (!state.read.includes(slate.id)) state.read.push(slate.id);
    emit(state, fresh ? 'verb:read' : 'reread');
    return;
  }
  const bell = nearestObject(state, world, p, ['bell', 'tower'], 5);
  if (bell) {
    state.bells++;
    emit(state, 'bell');
    first(state, 'raid');
    for (const f of state.farmers) if (f.alive) f.state = 'flee';
    return;
  }
  const waterO = nearestObject(state, world, p, ['dome', 'spring', 'pool'], 4);
  if (waterO) { hero.water = hero.waterMax; emit(state, 'fill'); return; }
  for (const plot of state.plots) {
    if (plot.alive && plot.matureAt <= state.tick && Math.hypot(plot.pos[0] - p[0], plot.pos[1] - p[2]) < 2.4) {
      harvestPlot(state, plot);
      return;
    }
  }
  if (tideInfo(state).phase === 'low' && nearestObject(state, world, p, ['grain'], 3.2)) {
    for (const f of state.fields) {
      if (f.crop > 0 && Math.hypot(f.pos[0] - p[0], f.pos[1] - p[2]) < 6) {
        f.crop = Math.max(0, f.crop - 1);
        hero.grain = Math.min(state.cfg.grainMax, hero.grain + 1 + E.randInt(state, 2));
        emit(state, 'harvest-field');
        return;
      }
    }
  }
  if (canSowAt(state, world, p[0], p[2])) {
    if (hero.grain <= 0) { emit(state, 'no-grain'); return; }
    hero.grain--;
    const f = E.forward(hero.yaw);
    addPlot(state, p[0] + f[0] * 1.5, p[2] + f[2] * 1.5);
    emit(state, 'verb:sow');
    first(state, 'sow');
    return;
  }
  const hut = nearestObject(state, world, p, ['hut'], 4);
  if (hut) {
    hero.home = [p[0], p[1], p[2]];
    hero.safe = p.slice();
    emit(state, 'sleep');
    return;
  }
  emit(state, 'nothing');
}

function doPour(state, world) {
  const hero = state.hero;
  if (hero.water <= 0) { emit(state, 'no-water'); return; }
  hero.water--;
  emit(state, 'verb:pour');
  const p = hero.body.pos;
  const f = E.forward(hero.yaw);
  const cx = p[0] + f[0] * 2;
  const cz = p[2] + f[2] * 2;
  const end = cycleEnd(state);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = cx + dx * world.cell;
      const z = cz + dz * world.cell;
      const rec = updateColumn(state, world, x, z);
      if (!rec) continue;
      const i = idx(world, x, z);
      if (i < 0) continue;
      if (rec.m === 'lava') {
        state.heat[i] = { m: 'cold', h: 0, last: state.tick };
        state.coldUntil[i] = state.tick + 25 * T;
        state.platformUntil[i] = state.tick + 25 * T;
        state.platforms.push({ id: 'plat-' + i + '-' + state.tick, i, pos: [x, E.topAt(world, x, z, Infinity, state.gone), z], t: state.tick });
        state.paintDirty = true;
      } else {
        state.heat[i] = { m: 'cold', h: 0, last: state.tick };
        state.coldUntil[i] = Math.max(state.coldUntil[i] || 0, end);
        state.paintDirty = true;
      }
    }
  }
  const y = E.topAt(world, cx, cz, Infinity, state.gone);
  state.steams.push({ id: 'steam-' + state.tick, pos: [cx, Number.isFinite(y) ? y + 1 : p[1] + 1, cz], r: 4, until: state.tick + 4 * T });
  if (state.steams.length > 16) state.steams.shift();
  first(state, 'steam');
  for (const foe of state.foes) {
    if (foe.state === 'down' || !foe.body) continue;
    if (E.distXZ(foe.body.pos, p) < 3.2 && E.inCone(p, hero.yaw, 0.95, 3.2, foe.body.pos)) {
      E.damageFoe(state, foe, 1, p, 3);
      foe.staggerUntil = state.tick + 1.5 * T;
      emit(state, 'steam-hit');
    }
  }
  for (const plot of state.plots) {
    if (plot.alive && Math.hypot(plot.pos[0] - cx, plot.pos[1] - cz) < 3 && plot.watered < 2) {
      plot.matureAt -= Math.round(state.cfg.growTicks * 0.4);
      plot.watered++;
    }
  }
  const spring = nearestObject(state, world, [cx, p[1], cz], ['spring'], 4);
  if (spring) {
    state.steams.push({ id: 'springsteam-' + state.tick, pos: [spring.pos[0], spring.pos[1] + 2, spring.pos[2]], r: 6, until: state.tick + 5 * T });
    for (const foe of state.foes) if (foe.state !== 'down' && foe.body && E.distXZ(foe.body.pos, spring.pos) < 6) E.damageFoe(state, foe, 1, spring.pos, 3);
    emit(state, 'geyser');
  }
}

function doNet(state, world) {
  const hero = state.hero;
  const p = hero.body.pos;
  emit(state, 'verb:net');
  if (state.net.target) {
    const f = state.foes.find((x) => x.id === state.net.target);
    if (f && f.state !== 'down' && f.body && state.tick - state.net.thrownAt <= 2 * T) {
      const d = E.distXZ(f.body.pos, p) || 1;
      const dx = (p[0] - f.body.pos[0]) / d;
      const dz = (p[2] - f.body.pos[2]) / d;
      const move = Math.min(4, Math.max(0, d - 0.8));
      f.body.pos[0] += dx * move;
      f.body.pos[2] += dz * move;
      const gy = E.topAt(world, f.body.pos[0], f.body.pos[2], Infinity, state.gone);
      if (Number.isFinite(gy)) f.body.pos[1] = gy;
      E.damageFoe(state, f, 1, p, 3);
      f.staggerUntil = state.tick + 1.5 * T;
      state.net.pulledAt = state.tick;
      state.net.target = null;
      state.net.wet = false;
      emit(state, 'net-pull');
      emit(state, 'hit');
      first(state, 'net');
      const rec = peekColumn(state, world, f.body.pos[0], f.body.pos[2]);
      if (rec && rec.h > 70) E.damageFoe(state, f, 2, p, 2);
    } else {
      state.net.target = null;
      state.net.wet = false;
      emit(state, 'net-slip');
    }
    return;
  }
  if (!state.net.wet) {
    if (hero.water <= 0) { emit(state, 'no-water'); return; }
    hero.water--;
    state.net.wet = true;
    emit(state, 'net-wet');
    first(state, 'net');
    return;
  }
  const f = nearestFoe(state, p, state.cfg.netRange);
  if (!f) { state.net.wet = false; emit(state, 'net-miss'); return; }
  state.net.target = f.id;
  state.net.thrownAt = state.tick;
  state.net.caughtUntil = state.tick + 1.5 * T;
  f.staggerUntil = state.tick + 1.5 * T;
  emit(state, 'net-throw');
  first(state, 'net');
}

function stepDitch(state, world, inp) {
  const hero = state.hero;
  if (hero.down || !inp.held.x) { state.ditch = null; return; }
  if (!state.ditch) {
    state.ditch = { last: [hero.body.pos[0], hero.body.pos[2]], len: 0, start: state.tick, hitLava: false };
    emit(state, 'verb:ditch');
    first(state, 'ditch');
    return;
  }
  if ((state.tick - state.ditch.start) % 4 !== 0) return;
  const max = state.cfg.ditchMax * (hero.hasLonghoe ? 1.5 : 1);
  state.ditch.len += 0.6;
  if (state.ditch.len > max) { state.ditch = null; return; }
  const f = E.forward(hero.yaw);
  const x = state.ditch.last[0] + f[0] * 0.6;
  const z = state.ditch.last[1] + f[2] * 0.6;
  state.ditch.last = [x, z];
  const rec = updateColumn(state, world, x, z);
  if (!rec) return;
  const i = idx(world, x, z);
  if (i < 0) return;
  if (rec.m === 'lava') {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const j = idx(world, x + dx * world.cell, z + dz * world.cell);
        if (j < 0) continue;
        state.heat[j] = { m: 'cold', h: 0, last: state.tick };
        state.platformUntil[j] = state.tick + 999999 * T;
        state.coldUntil[j] = state.tick + 999999 * T;
        state.platforms.push({ id: 'ditchplat-' + j, i: j, pos: colPos(world, j), t: state.tick });
      }
    }
    state.ditch.hitLava = true;
    state.paintDirty = true;
    emit(state, 'ditch-bridge');
    return;
  }
  if (rec.h > 60) { emit(state, 'too-hot-ditch'); return; }
  rec.h = 20;
  rec.m = 'warm';
  rec.last = state.tick;
  state.heat[i] = rec;
  state.ditches[i] = { t: state.tick };
  state.coldUntil[i] = cycleEnd(state);
  state.paintDirty = true;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const j = idx(world, x + dx * 1.2, z + dz * 1.2);
    const r2 = state.heat[j];
    if (j >= 0 && r2 && r2.m !== 'lava') { r2.h = Math.min(r2.h, 20); r2.m = 'warm'; r2.last = state.tick; state.ditches[j] = { t: state.tick }; }
  }
}

function stepHeroHazards(state, world) {
  const hero = state.hero;
  if (hero.down) {
    hero.downT = (hero.downT || 0) + 1;
    if (hero.downT > state.cfg.reviveWait) {
      hero.knockouts = (hero.knockouts || 0) + 1;
      hero.grain = Math.max(0, hero.grain - 1);
      E.reviveHero(state, hero.home);
      hero.water = hero.waterMax;
      hero.safe = hero.home.slice();
      hero.downT = 0;
      hero.heatPain = 0;
      state.calmUntil = state.tick + state.cfg.calmTicks;
      emit(state, 'revive');
    }
    return;
  }
  const p = hero.body.pos;
  const rec = updateColumn(state, world, p[0], p[2]);
  let dps = 0;
  if (rec && rec.m === 'lava') dps = state.cfg.lavaDps;
  else if (rec && rec.m === 'hot' && (!hero.hasColdstone || rec.h > 90)) dps = 1.2;
  if (dps > 0) {
    hero.heatPain = (hero.heatPain || 0) + dps * E.DT;
    if (hero.heatPain >= 1) {
      const n = Math.floor(hero.heatPain);
      hero.heatPain -= n;
      E.hurtHero(state, n, null, { unblockable: true });
      emit(state, rec && rec.m === 'lava' ? 'lava' : 'hot');
    }
  } else hero.heatPain = 0;
  if (hero.body.pos[1] < world.waterLevel - 18) {
    hero.body.pos = hero.safe.slice();
    hero.body.vel = [0, 0, 0];
    emit(state, 'washed');
  }
  const recSafe = peekColumn(state, world, p[0], p[2]);
  if (hero.body.onGround && state.tick % 20 === 0 && (!recSafe || recSafe.m === 'cold') && !foeIsNear(state, p, 14)) hero.safe = p.slice();
}

function foeIsNear(state, p, r) {
  for (const f of state.foes) if (f.state !== 'down' && f.body && E.distXZ(f.body.pos, p) < r) return true;
  return false;
}

function stepWater(state, world) {
  if (state.tick % 45 !== 0) return;
  const p = state.hero.body.pos;
  let near = false;
  for (const o of E.objectsNear(world, p[0], p[2], 4)) {
    if (o.kind === 'dome' || o.kind === 'spring' || o.kind === 'pool') { near = true; break; }
  }
  if (!near && E.materialAt(world, p[0], p[2]) === 'sea') near = true;
  if (near) state.hero.water = Math.min(state.hero.waterMax, state.hero.water + 1);
}

function stepPlots(state, world) {
  const info = tideInfo(state);
  for (const p of state.plots) {
    if (!p.alive) continue;
    const rec = peekColumn(state, world, p.pos[0], p.pos[1]);
    if ((rec && rec.m === 'lava') || p.y < info.level - 0.2) {
      p.alive = false;
      emit(state, 'field-flood');
    }
  }
  if (state.tick % 10 === 0) {
    for (const f of state.fields) {
      const covered = info.level > f.y + 0.2;
      if (covered && !f.covered) { f.covered = true; f.crop = 0; emit(state, 'field-flood'); first(state, 'high'); }
      if (!covered && f.covered) { f.covered = false; f.crop = 3; }
      if (!covered && f.crop <= 0) f.crop = 3;
    }
  }
}

function stepFarmers(state, world) {
  const info = tideInfo(state);
  const p = state.hero.body.pos;
  for (const f of state.farmers) {
    if (!f.alive) {
      if (state.tick > f.respawnAt) { f.alive = true; f.body.pos = [f.home[0], E.topAt(world, f.home[0], f.home[1], Infinity, state.gone), f.home[1]]; }
      continue;
    }
    const near = E.distXZ(f.body.pos, p) < NEAR;
    if (!near && state.tick % 15 !== 0) continue;
    const threat = state.foes.some((foe) => foe.state !== 'down' && foe.body && E.distXZ(foe.body.pos, f.body.pos) < 18);
    if (threat) {
      f.state = 'flee';
      if (state.tick > f.bellAt) { f.bellAt = state.tick + 15 * T; state.bells++; emit(state, 'bell'); }
    } else if (info.phase !== 'low') f.state = 'home';
    else f.state = 'field';
    const target = f.state === 'field' ? f.fieldPos : f.home;
    if (f.state === 'field' && info.phase === 'low' && info.t > info.lowT - 40 * T) {
      const field = state.fields.find((x) => x.id === f.fieldId);
      if (field && field.crop > 0 && Math.hypot(field.pos[0] - f.body.pos[0], field.pos[1] - f.body.pos[2]) < 5) {
        if (state.tick > f.workAt) { field.crop = Math.max(0, field.crop - 1); f.carry++; f.workAt = state.tick + 5 * T; emit(state, 'farmer-harvest'); }
      }
    }
    const dx = target[0] - f.body.pos[0];
    const dz = target[1] - f.body.pos[2];
    const l = Math.hypot(dx, dz) || 1;
    const speed = f.state === 'flee' ? 6 : f.state === 'home' ? 4.5 : 2.2;
    f.body.vel[0] = E.approach(f.body.vel[0], l > 1 ? (dx / l) * speed : 0, 18 * E.DT);
    f.body.vel[2] = E.approach(f.body.vel[2], l > 1 ? (dz / l) * speed : 0, 18 * E.DT);
    if (l > 0.5) f.yaw = Math.atan2(dx, dz);
    E.moveBody(world, f.body, [], near ? E.DT : E.DT * 5, goneSet(state));
    if (!Number.isFinite(f.body.pos[1]) || f.body.pos[1] < world.waterLevel - 8) f.body.pos = [f.home[0], E.topAt(world, f.home[0], f.home[1]), f.home[1]];
  }
}

function stepKeeper(state, world) {
  const k = state.keeper;
  if (!k) return;
  const info = tideInfo(state);
  k.state = info.phase === 'low' ? 'watch' : 'work';
  const p = state.hero.body.pos;
  const near = E.distXZ(k.pos, p) < NEAR;
  if (!near && state.tick % 30 !== 0) return;
  const target = info.phase === 'low' ? [k.home[0] + Math.sin(state.tick / 300) * 3, k.home[1] + Math.cos(state.tick / 300) * 3] : k.home;
  const dx = target[0] - k.pos[0];
  const dz = target[1] - k.pos[2];
  const l = Math.hypot(dx, dz);
  if (l > 0.5) {
    const sp = Math.min(l, 1.4 * E.DT * (near ? 1 : 5));
    k.pos[0] += (dx / l) * sp;
    k.pos[2] += (dz / l) * sp;
    k.yaw = Math.atan2(dx, dz);
  }
  const y = E.topAt(world, k.pos[0], k.pos[2], Infinity, state.gone);
  if (Number.isFinite(y)) k.pos[1] = y;
}

function stepGulls(state, world) {
  for (const g of state.gulls) {
    if (--g.look <= 0) {
      g.look = 90;
      let target = null;
      for (const s of state.steams) if (E.distXZ(s.pos, g.pos) < 300) { target = [s.pos[0], s.pos[2]]; break; }
      if (!target) target = g.home;
      g.target = target;
    }
    const t = g.target || g.home;
    const dx = t[0] - g.pos[0];
    const dz = t[1] - g.pos[2];
    const l = Math.hypot(dx, dz);
    if (l > 0.1) { const s = Math.min(l, 11 * E.DT); g.pos[0] += (dx / l) * s; g.pos[2] += (dz / l) * s; }
    const gy = E.columnHeight(world, g.pos[0], g.pos[2]);
    const ty = (Number.isFinite(gy) ? gy : 4) + 14;
    g.pos[1] += (ty - g.pos[1]) * 0.03;
  }
}

function stepRays(state, world) {
  const p = state.hero.body.pos;
  for (const r of state.rays) {
    if (r.hp <= 0) {
      if (state.tick - r.downAt > 30 * T) {
        r.hp = r.maxHp;
        r.state = 'swim';
        r.body.pos = [r.home[0], E.topAt(world, r.home[0], r.home[1], Infinity, state.gone) + 0.5, r.home[1]];
      }
      continue;
    }
    const near = E.distXZ(r.body.pos, p) < NEAR;
    if (!near && state.tick % 30 !== 0) continue;
    const s = E.struck(state, r.id, r.body);
    if (s) {
      r.hp -= s.dmg;
      r.hurtAt = state.tick;
      if (r.hp <= 0) { r.downAt = state.tick; E.dropLoot(state, { ...ITEMS.rayhide, count: 1 }, r.body.pos); emit(state, 'ray-down'); continue; }
    }
    const calm = state.tick < state.calmUntil || state.momentCalm === true || E.distXZ(r.body.pos, state.hero.safe) < 80;
    r.body.grav = 0;
    const info = tideInfo(state);
    r.body.pos[1] = Math.max(E.topAt(world, r.body.pos[0], r.body.pos[2], Infinity, state.gone), info.level + 0.4);
    if (calm) {
      const tx = r.home[0];
      const tz = r.home[1];
      const dx = tx - r.body.pos[0];
      const dz = tz - r.body.pos[2];
      const l = Math.hypot(dx, dz);
      if (l > 1) { r.body.pos[0] += (dx / l) * 2 * E.DT; r.body.pos[2] += (dz / l) * 2 * E.DT; }
      r.state = 'swim';
      r.t = 0;
      continue;
    }
    const d = E.distXZ(r.body.pos, p);
    const rec = peekColumn(state, world, r.body.pos[0], r.body.pos[2]);
    const stranded = rec && (rec.m === 'cold' || rec.h < 30);
    if (r.state === 'stranded') {
      r.t--;
      if (r.t <= 0) { r.hp = 0; r.downAt = state.tick; E.dropLoot(state, { ...ITEMS.rayhide, count: 1 }, r.body.pos); emit(state, 'ray-down'); }
      continue;
    }
    if (stranded && d < 10) { r.state = 'stranded'; r.t = 6 * T; emit(state, 'ray-stranded'); first(state, 'ray'); continue; }
    if (r.state === 'windup') {
      r.t--;
      if (r.t <= 0) { r.state = 'lunge'; r.t = Math.round(0.4 * T); r.bit = false; }
    } else if (r.state === 'lunge') {
      if (d < 2.8 && !r.bit) {
        r.bit = true;
        const res = E.hurtHero(state, 2, r.body.pos, { knock: 6 });
        if (res === 'hit' || res === 'down') emit(state, 'hit');
      }
      r.t--;
      if (r.t <= 0) { r.state = 'recover'; r.t = Math.round(1.5 * T); }
    } else if (r.state === 'recover') {
      r.t--;
      if (r.t <= 0) r.state = 'swim';
    } else {
      if (d < 7 && !stranded) { r.state = 'windup'; r.t = Math.round(1 * T); emit(state, 'ray-windup'); first(state, 'ray'); }
    }
    if (r.state === 'swim' || r.state === 'windup' || r.state === 'lunge') {
      const dx = p[0] - r.body.pos[0];
      const dz = p[2] - r.body.pos[2];
      const l = Math.hypot(dx, dz) || 1;
      const sp = r.state === 'lunge' ? 8 : 2.5;
      r.body.pos[0] += (dx / l) * sp * E.DT;
      r.body.pos[2] += (dz / l) * sp * E.DT;
      r.yaw = Math.atan2(dx, dz);
    }
  }
}

function stepFoeTide(state, world) {
  if (state.tick % 15 !== 0) return;
  const p = state.hero.body.pos;
  for (const f of state.foes) {
    if (f.state === 'down' || !f.body) continue;
    if (E.distXZ(f.body.pos, p) > NEAR) continue;
    const rec = peekColumn(state, world, f.body.pos[0], f.body.pos[2]);
    if (!rec) continue;
    if (rec.m === 'lava') { E.damageFoe(state, f, 3, null, 1); emit(state, 'raider-drown'); }
    else if (rec.h > 70) { E.damageFoe(state, f, 1, null, 1); emit(state, 'raider-burn'); }
  }
}

function stepNetHold(state) {
  if (!state.net.target) return;
  const f = state.foes.find((x) => x.id === state.net.target);
  if (!f || f.state === 'down' || state.tick > state.net.caughtUntil) { state.net.target = null; return; }
  f.body.vel[0] = 0;
  f.body.vel[2] = 0;
}

function startRaid(state, world, info) {
  state.raidCycle = info.index;
  state.raid = { active: true, start: state.tick, index: info.index };
  emit(state, 'raid');
  first(state, 'raid');
  const field = state.fields.slice().sort((a, b) => b.crop - a.crop)[0];
  const base = field ? [field.pos[0], field.y, field.pos[1]] : world.spawn;
  let added = 0;
  for (let boat = 0; boat < state.cfg.raidBoats; boat++) {
    for (let k = 0; k < 3; k++) {
      if (state.foes.length >= state.cfg.maxFoes) break;
      const at = farSpot(state, world, base, 16, 90);
      const def = RAIDERS[added % RAIDERS.length];
      E.addFoe(state, foeDef(def), [at[0], at[1], at[2]], 'raid-' + info.index + '-' + added);
      added++;
    }
  }
}

function updateTide(state, world) {
  const info = tideInfo(state);
  state.tideLevel = info.level;
  state.bigTide = info.big;
  state.tideIndex = info.index;
  if (info.phase !== state.tidePhase) {
    state.tidePhase = info.phase;
    if (info.phase === 'low') {
      emit(state, info.big ? 'springtide' : 'tide-low');
      first(state, 'low');
      if (info.big) first(state, 'spring');
      for (const f of state.fields) { f.covered = false; f.crop = 3; }
    } else if (info.phase === 'pre') emit(state, 'tide-pre');
    else if (info.phase === 'high') { emit(state, 'tide-high'); first(state, 'high'); }
  }
  if (info.phase === 'low' && info.t < 100 * T && state.raidCycle !== info.index) startRaid(state, world, info);
}

function stepGeyser(state, world) {
  const on = state.tick % state.cfg.geyserEvery < state.cfg.geyserOn;
  if (on && !state.geyserOn) {
    let near = false;
    const p = state.hero.body.pos;
    for (const pl of world.places || []) {
      if (pl.site !== 'spring') continue;
      const d = E.distXZ(pl.pos, p);
      if (d < 260) near = true;
      if (d < 8 && !state.hero.down) {
        E.hurtHero(state, 1, pl.pos, { knock: 3 });
        const dx = p[0] - pl.pos[0];
        const dz = p[2] - pl.pos[2];
        const l = Math.hypot(dx, dz) || 1;
        state.hero.body.vel[0] += (dx / l) * 3;
        state.hero.body.vel[2] += (dz / l) * 3;
      }
    }
    if (near) { emit(state, 'geyser'); first(state, 'geyser'); }
  }
  state.geyserOn = on;
}

function stepPlatforms(state) {
  for (const k of Object.keys(state.platformUntil)) {
    if (state.platformUntil[k] > state.tick) continue;
    delete state.platformUntil[k];
    state.paintDirty = true;
  }
  state.platforms = state.platforms.filter((p) => state.platformUntil[p.i] > state.tick);
  if (state.platforms.length > 60) state.platforms = state.platforms.slice(-60);
  for (const k of Object.keys(state.coldUntil)) if (state.coldUntil[k] <= state.tick) delete state.coldUntil[k];
  const dk = Object.keys(state.ditches);
  if (dk.length > 400) for (const k of dk.slice(0, dk.length - 400)) delete state.ditches[k];
}

function stepPlaces(state, world) {
  if (state.tick % 20 !== 0) return;
  const p = state.hero.body.pos;
  for (const pl of E.placesNear(world, p[0], p[2], 12)) {
    if (state.found.includes(pl.id)) continue;
    state.found.push(pl.id);
    const name = pl.name || '一处地方';
    addJournal(state, 'place-' + pl.id, '发现' + name, PLACE_TEXT[pl.site] || '这里有些什么。');
    emit(state, 'place-found');
    first(state, 'place');
    if (state.found.length > 300) state.found.shift();
  }
}

function convertGrain(state) {
  const n = E.countItem(state, 'grain');
  if (n > 0) {
    state.hero.grain = Math.min(state.cfg.grainMax, state.hero.grain + n);
    E.takeItem(state, 'grain', n);
  }
}

function collectMessages(state) {
  state.msgs = [];
  const now = state.tick;
  for (const e of state.events) {
    let text = MESSAGES[e];
    if (!text && e.startsWith('hero:loot:')) {
      const id = e.slice(10);
      const it = state.hero.bag.find((x) => x.id === id);
      if (it) text = '捡到' + it.name;
    }
    if (!text) continue;
    const last = state.msgAt[e] === undefined ? -99999 : state.msgAt[e];
    if (now - last < 15 * T) continue;
    state.msgAt[e] = now;
    if (!state.msgs.includes(text)) state.msgs.push(text);
    if (state.msgs.length >= 3) break;
  }
}

export function step(state, action) {
  state.events = [];
  if (state.status !== 'running') { state.msgs = []; return state; }
  const world = E.worldOf(state);
  const inp = E.readHeroInput(state, action);
  state.tick++;
  updateTide(state, world);
  const hero = state.hero;
  refreshTideAround(state, world, hero.body.pos, 12);
  if (state.tick % 10 === 0) refreshTideAround(state, world, hero.body.pos, 30);
  if (state.tick % 300 === 0) pruneHeat(state, world);
  syncGear(state);
  if (!hero.down) {
    if (inp.pressed.b) doPour(state, world);
    if (inp.pressed.y) doNet(state, world);
    if (inp.pressed.use) doUse(state, world);
  }
  const heatRec = peekColumn(state, world, hero.body.pos[0], hero.body.pos[2]);
  const hotFeet = heatRec && heatRec.m !== 'lava' && heatRec.h > 70 && !hero.hasColdstone;
  E.stepHero(state, world, inp, {
    gone: goneSet(state),
    speed: hotFeet ? 0.85 : 1,
    noClimb: (x, z) => {
      const m = E.materialAt(world, x, z);
      const b = E.biomeAt(world, x, z);
      const rec = peekColumn(state, world, x, z);
      if (rec) {
        if (rec.m === 'lava') return true;
        if (rec.h > 70 && !state.hero.hasColdstone) return true;
      }
      if (b === 'outersea' && (m === 'basalt' || m === 'obsidian')) return true;
      return false;
    },
  });
  stepDitch(state, world, inp);
  stepHeroHazards(state, world);
  stepWater(state, world);
  E.stepFoes(state, world, { gone: goneSet(state), near: NEAR, calm: (foe) => state.tick < state.calmUntil || state.momentCalm === true || (foe.body && E.distXZ(foe.body.pos, state.hero.safe) < 80) });
  E.stepShots(state, world, { gone: goneSet(state) });
  stepNetHold(state);
  stepFoeTide(state, world);
  stepPlots(state, world);
  stepFarmers(state, world);
  stepKeeper(state, world);
  stepGulls(state, world);
  stepRays(state, world);
  stepGeyser(state, world);
  stepPlatforms(state);
  stepPlaces(state, world);
  if (state.paintDirty && state.tick % 10 === 0) { state.paintVersion++; state.paintDirty = false; }
  convertGrain(state);
  collectMessages(state);
  if (state.tick >= meta.maxTicks) { state.status = 'won'; state.endReason = '一个小时过去了'; }
  return state;
}

const PAINT = new WeakMap();
function paintOf(state) {
  const hit = PAINT.get(state);
  if (hit && hit.version === state.paintVersion) return hit;
  const cells = {};
  for (const k of Object.keys(state.heat)) {
    const rec = state.heat[k];
    if (!rec || !rec.m) continue;
    if (rec.m === 'warm') continue;
    cells[k] = rec.m;
  }
  const out = { version: state.paintVersion, cells };
  PAINT.set(state, out);
  return out;
}

function promptFor(state, world) {
  const hero = state.hero;
  const p = hero.body.pos;
  if (state.bellPos && E.distXZ(state.bellPos, p) < 12) {
    return E.countItem(state, 'bellhammer') > 0 || hero.hasHammer ? 'E 敲响潮钟' : 'E 敲钟（需钟锤）';
  }
  if (state.foundryPos && E.distXZ(state.foundryPos, p) < 9) {
    if (E.countItem(state, 'bellhammer') > 0 || hero.hasHammer) return 'E 与守钟人说话';
    if (state.harvestCredits >= state.cfg.marksNeeded && hero.grain >= state.cfg.hammerCost) return 'E 交三刻九穗换钟锤';
    return 'E 见守钟人';
  }
  const heart = heartAt(state, world, p);
  if ((heart.place && E.distXZ(heart.place.pos, p) < 16) || (heart.obj && E.distXZ(heart.obj.pos, p) < 16)) return 'E 读刻石「钟在对岸」';
  if (nearestObject(state, world, p, ['slate'], 3.2)) return state.read.length ? 'E 再读潮表石' : 'E 读潮表石';
  if (nearestObject(state, world, p, ['bell', 'tower'], 5)) return 'E 敲钟';
  if (nearestObject(state, world, p, ['dome', 'spring', 'pool'], 4)) return 'E 灌水';
  for (const plot of state.plots) if (plot.alive && plot.matureAt <= state.tick && Math.hypot(plot.pos[0] - p[0], plot.pos[1] - p[2]) < 2.4) return 'E 收谷';
  if (tideInfo(state).phase === 'low' && nearestObject(state, world, p, ['grain'], 3.2)) return 'E 抢收田里的谷';
  const rec = peekColumn(state, world, p[0], p[2]);
  if (rec && rec.m !== 'lava' && rec.h < 40) return hero.grain > 0 ? 'E 播种' : '没有谷可播';
  if (nearestObject(state, world, p, ['hut'], 4)) return 'E 歇脚';
  if (hero.water > 0) return 'L 引水 · U 开渠 · I 撒网';
  return 'U 开渠 · I 撒网 · 去水窖取水';
}

export function observe(state) {
  const world = E.worldOf(state);
  const hero = state.hero;
  const p = hero.body.pos;
  const entities = [];
  for (const f of state.farmers) {
    if (!f.alive || E.distXZ(f.body.pos, p) > NEAR) continue;
    entities.push({ id: f.id, kind: 'farmer', name: '耕潮人', shape: 'humanoid', pos: f.body.pos.slice(), yaw: f.yaw, size: [0.7, 1.7, 0.7], color: '#8a9a6a', hostile: false, state: f.state === 'flee' ? 'flee' : f.state === 'field' ? 'work' : 'walk' });
  }
  if (state.keeper && E.distXZ(state.keeper.pos, p) <= NEAR) {
    entities.push({ id: 'bellkeeper', kind: 'keeper', name: '守钟人', shape: 'humanoid', pos: state.keeper.pos.slice(), yaw: state.keeper.yaw, size: [0.75, 1.8, 0.75], color: '#c9a24a', hostile: false, state: state.keeper.state });
  }
  for (const f of state.fields) {
    if (f.covered || f.crop <= 0 || E.distXZ([f.pos[0], f.y, f.pos[1]], p) > NEAR) continue;
    for (let k = -1; k <= 1; k++) entities.push({ id: f.id + '-g' + k, kind: 'grain', shape: 'bush', pos: [f.pos[0] + k * 3, f.y, f.pos[1]], yaw: 0, size: [2.4, 1.1, 0.8], color: '#9fbf5a', hostile: false, state: 'grow' });
  }
  for (const plot of state.plots) {
    if (!plot.alive || E.distXZ([plot.pos[0], plot.y, plot.pos[1]], p) > NEAR) continue;
    entities.push({ id: plot.id, kind: 'plot', shape: 'bush', pos: [plot.pos[0], plot.y, plot.pos[1]], yaw: 0, size: [1.6, 1.0, 1.0], color: plot.matureAt <= state.tick ? '#d8e06a' : '#7a9a4a', hostile: false, state: plot.matureAt <= state.tick ? 'ripe' : 'grow' });
  }
  for (const s of state.steams) {
    if (s.until <= state.tick) continue;
    if (E.distXZ(s.pos, p) > NEAR) continue;
    entities.push({ id: s.id, kind: 'steam', shape: 'dome', pos: s.pos.slice(), yaw: 0, size: [s.r, s.r * 0.8, s.r], color: '#d7e0df', alpha: 0.45, hostile: false, state: 'steam' });
  }
  for (const pl of world.places || []) {
    if (pl.site !== 'spring' || E.distXZ(pl.pos, p) > NEAR) continue;
    const phase = state.tick % state.cfg.geyserEvery;
    const on = phase < state.cfg.geyserOn;
    const soon = phase >= state.cfg.geyserEvery - 16;
    if (on) entities.push({ id: 'geyser-' + pl.id, kind: 'geyser', shape: 'cone', pos: [pl.pos[0], pl.pos[1] + 2, pl.pos[2]], yaw: 0, size: [3, 38, 3], color: '#e8eeee', alpha: 0.5, hostile: true, state: 'spout' });
    else if (soon) entities.push({ id: 'geyser-' + pl.id, kind: 'geyser', shape: 'cone', pos: [pl.pos[0], pl.pos[1] + 2, pl.pos[2]], yaw: 0, size: [1.6, 5, 1.6], color: '#f0f4f0', alpha: 0.35, hostile: true, state: 'warn' });
  }
  for (const r of state.rays) {
    if (r.hp <= 0 || E.distXZ(r.body.pos, p) > NEAR) continue;
    entities.push({ id: r.id, kind: 'lavaray', name: '熔鳐', shape: 'beast', pos: r.body.pos.slice(), yaw: r.yaw, size: [1.4, 0.5, 1.8], color: '#c04a2a', hostile: true, state: r.state === 'windup' ? 'windup' : r.state, hp: Math.max(0, r.hp), maxHp: r.maxHp, hurt: state.tick - r.hurtAt < 6 * T });
  }
  for (const g of state.gulls) {
    if (E.distXZ(g.pos, p) > NEAR * 1.4) continue;
    for (let i = 0; i < 5; i++) {
      const a = state.tick / 20 + (i * PI * 2) / 5;
      entities.push({ id: g.id + '-' + i, kind: 'gull', shape: 'cone', pos: [g.pos[0] + Math.sin(a) * 4, g.pos[1] + (i % 3) * 0.6, g.pos[2] + Math.cos(a) * 4], yaw: a + PI / 2, size: [0.35, 0.35, 0.55], color: '#e8e0d0', hostile: false, state: 'fly' });
    }
  }
  for (const plat of state.platforms) {
    if (!(state.platformUntil[plat.i] > state.tick)) continue;
    if (E.distXZ(plat.pos, p) > NEAR) continue;
    entities.push({ id: plat.id, kind: 'platform', shape: 'flat', pos: plat.pos.slice(), yaw: 0, size: [2, 0.35, 2], color: '#6f7378', hostile: false, state: 'cold' });
  }
  const dk = Object.keys(state.ditches);
  for (let n = 0; n < dk.length && n < 40; n++) {
    const i = Number(dk[n]);
    const q = colPos(world, i);
    if (E.distXZ(q, p) > NEAR) continue;
    entities.push({ id: 'ditch-' + dk[n], kind: 'ditch', shape: 'flat', pos: [q[0], q[1] + 0.05, q[2]], yaw: 0, size: [1.8, 0.12, 1.8], color: '#4a6f8a', hostile: false, state: 'water' });
  }
  entities.push(...E.kitEntities(state, p, NEAR));
  const info = tideInfo(state);
  const heat = peekColumn(state, world, p[0], p[2]);
  if (heat && !hero.down) {
    const harmful = heat.m === 'lava' || (heat.m === 'hot' && (heat.h > 90 || !hero.hasColdstone));
    if (harmful) entities.push({ id: 'hazard-heat', kind: 'hazard', name: heat.m === 'lava' ? '熔岩' : '烫壳', shape: 'flat', pos: [p[0], p[1] + 0.05, p[2]], yaw: 0, size: [2.2, 0.2, 2.2], color: heat.m === 'lava' ? '#ff3d12' : '#c2410f', glow: true, hostile: true, state: 'warn' });
  }
  const biome = E.biomeAt(world, p[0], p[2]);
  const place = E.placesNear(world, p[0], p[2], 6)[0];
  const heart = heartAt(state, world, p);
  const marks = [];
  if (state.bellPos) marks.push({ id: 'mark-bell', label: '潮钟岬', pos: state.bellPos.slice() });
  if (heart.place) marks.push({ id: 'mark-heart', label: '熔心红柱', pos: heart.place.pos.slice() });
  else if (heart.obj) marks.push({ id: 'mark-heart', label: '熔心红柱', pos: heart.obj.pos.slice() });
  if (state.foundryPos) marks.push({ id: 'mark-foundry', label: '铸钟棚', pos: state.foundryPos.slice() });
  for (const pl of E.placesNear(world, p[0], p[2], 300)) {
    if (marks.length >= 4) break;
    if (marks.some((m) => m.id === 'mark-' + pl.id)) continue;
    marks.push({ id: 'mark-' + pl.id, label: pl.name, pos: pl.pos.slice() });
  }
  const next = info.phase === 'low' ? info.lowT - info.t : info.phase === 'pre' ? info.lowT + info.preT - info.t : info.phase === 'rise' ? info.lowT + info.preT + info.riseT - info.t : info.cycle - info.t;
  const dp = (state.tick % state.cfg.dayTicks) / state.cfg.dayTicks;
  const dawn = dp < 0.08;
  const day = dp < 0.55;
  const dusk = dp < 0.68;
  const light = (dawn || dusk) ? 0.55 : day ? 1 : 0.3;
  const skyColor = info.phase === 'pre' || info.phase === 'rise' ? '#b64a32' : info.phase === 'high' ? '#5a3a36' : dawn ? '#d59a72' : day ? '#9b7f70' : '#1e1c2a';
  const sunA = dp * PI * 2 - PI / 2;
  return {
    tick: state.tick, tickRate: T, status: state.status, endReason: state.endReason,
    player: E.heroView(state), bag: E.bagView(state),
    resources: [
      { id: 'water', name: '水', value: hero.water, max: hero.waterMax },
      { id: 'grain', name: '谷', value: hero.grain, max: state.cfg.grainMax },
    ],
    abilities: ['pour', 'ditch', 'net', 'sow'],
    entities,
    objectives: [],
    goal: state.bellPos ? { label: state.goalDone ? '潮钟已响（九声压过火海）' : '种熟三茬谷，换钟锤，过黑滩，敲响潮钟', pos: state.bellPos.slice(), done: state.goalDone } : null,
    marks: marks.slice(0, 4),
    journal: state.journal.map((j) => ({ ...j })),
    prompt: promptFor(state, world),
    region: place ? place.name : biome && BIOME_NAMES[biome] ? BIOME_NAMES[biome] : biome || null,
    events: state.events.slice(),
    messages: state.msgs.slice(),
    gone: state.gone.slice(),
    paint: paintOf(state),
    hud: [
      { label: '时辰', value: dp < 0.08 ? '清晨' : dp < 0.55 ? '白天' : dp < 0.68 ? '黄昏' : '夜' },
      { label: '潮', value: info.big ? '大潮' : info.phase === 'low' ? '低潮' : info.phase === 'pre' ? '涨前' : info.phase === 'rise' ? '涨潮' : '高潮' },
      { label: '水位', value: info.level.toFixed(1) + 'm' },
      { label: '下一次', value: Math.max(0, Math.ceil(next / T)) + 's' },
      { label: '脚下', value: heat ? heat.m === 'lava' ? '熔岩' : heat.h > 60 ? '热' + Math.round(heat.h) : heat.h > 25 ? '温' + Math.round(heat.h) : '冷' : '老岩' },
      { label: '田', value: String(state.fields.reduce((n, f) => n + (f.covered ? 0 : f.crop), 0) + state.plots.filter((x) => x.alive).length) },
      { label: '刻痕', value: state.harvestCredits + '/' + state.cfg.marksNeeded },
      { label: '钟锤', value: hero.hasHammer ? '有' : '无' },
    ],
    sky: {
      color: skyColor, light,
      bodies: [
        { id: 'sun', dir: [Math.cos(sunA), Math.max(-0.2, Math.sin(PI * Math.min(1, dp / 0.7))) * 0.8 + 0.05, 0.3], size: 4, color: '#fff1c4' },
        ...(isNight(state) ? [{ id: 'moon', dir: [-0.4, 0.6, -0.5], size: 3, color: '#dfe6f2' }] : []),
      ],
    },
  };
}

export function status(state) { return state.status; }
export function hashState(state) { return E.hashValue(state); }

export function unlockAll(state) {
  for (const id of ['fishspear', 'hook', 'axe', 'crossbow', 'fishmail', 'shellmail', 'rayhide', 'saltcharm', 'coldpendant', 'waterskin', 'longhoe', 'tidedial', 'sail', 'coldstone', 'cake', 'bellhammer']) {
    if (!E.countItem(state, id)) E.giveItem(state, ITEMS[id]);
  }
  state.harvestCredits = state.cfg.marksNeeded;
  state.hero.grain = state.cfg.grainMax;
  state.hero.water = state.cfg.waterMax + state.cfg.waterskinBonus;
  return state;
}

function check(name, fn) {
  try {
    const detail = fn();
    return { name, pass: detail === true, detail: detail === true ? '' : String(detail) };
  } catch (e) {
    return { name, pass: false, detail: 'threw: ' + e.message };
  }
}

function testWorld(extra) {
  return Object.assign({
    size: [32, 32], cell: 2, waterLevel: -100, quantize: 0.5, gravity: 24,
    base: { height: 1, material: 'warm' },
    materials: { warm: { color: '#2a2528' }, hot: { color: '#7a1f12' }, lava: { color: '#ff3d12' }, cold: { color: '#6f7378' }, basalt: { color: '#3b3a42' }, sea: { color: '#234c5c' }, mud: { color: '#3f3a30' }, moss: { color: '#6f8a5a' }, sulfur: { color: '#d8cf7a' }, pumice: { color: '#b0a89c' } },
    biomes: [{ id: 'tideflat', name: '潮田滩', at: [[16, 16]], height: 1, material: 'warm' }],
    ops: [], objects: [], sites: [], regions: [], spawn: [16, 16],
  }, extra || {});
}

const quiet = { farmer_count: 0, raider_count: 0, crab_count: 0, gull_count: 0, ray_count: 0, raid_boats: 0, geyser_every_s: 9999, start_grain: 3 };

function run(state, n, action) {
  for (let i = 0; i < n; i++) step(state, typeof action === 'function' ? action(i, state) : action || {});
  return state;
}

export const moments = [
  {
    id: 'harvest-before-flood', name: '涨潮前抢收一垄谷', core: 'tide', ticks: 140,
    setup(params) {
      const s = init({ ...quiet, ...params }, testWorld(), 2);
      s.hero.body.pos = [16, 1, 16];
      s.hero.yaw = 0;
      s.hero.grain = 3;
      s.momentStartGrain = 3;
      s.plots = [{ id: 'moment-plot', pos: [16, 16], y: 1, alive: true, matureAt: 0, watered: 0, harvestedAt: 0, mine: true, credited: false }];
      const w = E.worldOf(s);
      const hi = idx(w, 16, 16);
      s.heat[hi] = { m: 'cold', h: 0, last: s.tick };
      s.coldUntil[hi] = s.tick + 999999;
      return s;
    },
    input(t) { return t >= 58 && t <= 62 ? { use: true } : {}; },
    done(s) { const p = s.plots[0]; return !!(p && !p.alive && p.harvestedAt >= 50 && p.harvestedAt <= 80 && s.hero.grain >= s.momentStartGrain + 2); },
  },
  {
    id: 'pour-before-deadline', name: '在潮头漫上来的那几秒把熔岩浇成石台', core: 'crust', ticks: 120,
    setup(params) {
      const s = init({ ...quiet, tide_high_level: 3, ...params }, testWorld(), 3);
      s.tick = Math.round(s.cfg.tideCycle * 0.8);
      s.hero.body.pos = [16, 1, 16];
      s.hero.yaw = 0;
      s.hero.water = 6;
      const world = E.worldOf(s);
      const hi = idx(world, 16, 16);
      s.heat[hi] = { m: 'cold', h: 0, last: s.tick };
      s.coldUntil[hi] = s.tick + 9999 * T;
      s.platformUntil[hi] = s.tick + 9999 * T;
      return s;
    },
    input(t) { return t >= 40 && t <= 44 ? { b: true } : {}; },
    done(s) { return s.platforms.some((p) => p.t >= 30 && p.t <= 52) && s.hero.hp === s.hero.maxHp; },
  },
  {
    id: 'net-before-deadline', name: '在涨潮线合上前把掠潮手拖过来', core: 'raid', ticks: 160,
    setup(params) {
      const s = init({ ...quiet, ...params }, testWorld(), 4);
      s.hero.body.pos = [16, 1, 16];
      s.hero.yaw = 0;
      s.hero.water = 3;
      s.momentCalm = true;
      const w = E.worldOf(s);
      const hi = idx(w, 16, 16);
      s.heat[hi] = { m: 'cold', h: 0, last: s.tick };
      s.coldUntil[hi] = s.tick + 999999;
      const fi = idx(w, 16, 22);
      s.heat[fi] = { m: 'warm', h: 20, last: s.tick };
      s.coldUntil[fi] = s.tick + 999999;
      const f = E.addFoe(s, { ...RAIDERS[0], hp: 20, dmg: 0, speed: 0.1, notice: 0, roam: 0, drops: [], weapon: 'blade' }, [16, 1, 22], 'moment-raider');
      s.momentFoe = f.id;
      s.momentStartDist = E.distXZ(f.body.pos, s.hero.body.pos);
      return s;
    },
    input(t) { return (t >= 20 && t <= 24) || (t >= 50 && t <= 54) || (t >= 100 && t <= 104) ? { y: true } : {}; },
    done(s) {
      const f = s.foes.find((x) => x.id === s.momentFoe);
      return !!(s.net.pulledAt > 0 && s.net.pulledAt <= 120 && f && f.state !== 'down' && E.distXZ(f.body.pos, s.hero.body.pos) < s.momentStartDist - 2);
    },
  },
];

export function selfTests() {
  return [
    check('pour: water cools the hot shell ahead and raises steam', () => {
      const s = init({ ...quiet }, testWorld(), 1);
      const world = E.worldOf(s);
      s.hero.body.pos = [16, 1, 16]; s.hero.yaw = 0; s.hero.water = 6;
      const i = idx(world, 16, 18);
      s.heat[i] = { m: 'hot', h: 100, last: 0 };
      step(s, { b: true });
      const rec = s.heat[i];
      return s.events.includes('verb:pour') && s.hero.water === 5 && rec && rec.h <= 5 && s.steams.length > 0 ? true : 'water ' + s.hero.water + ', rec ' + (rec && rec.h) + ', steam ' + s.steams.length + ', events ' + s.events.join(',');
    }),
    check('ditch: holding U on warm ground cuts a ditch and emits the verb once', () => {
      const s = init({ ...quiet }, testWorld(), 1);
      s.hero.body.pos = [16, 1, 16]; s.hero.yaw = 0;
      const world = E.worldOf(s);
      const i = idx(world, 16, 16);
      s.heat[i] = { m: 'warm', h: 20, last: 0 };
      step(s, { x: true });
      const got = s.events.includes('verb:ditch');
      run(s, 20, { x: true });
      return got && Object.keys(s.ditches).length > 0 ? true : 'event ' + got + ', ditches ' + Object.keys(s.ditches).length;
    }),
    check('net: wet, throw, pull; it spends water and pulls a target closer', () => {
      const s = init({ ...quiet }, testWorld(), 1);
      s.hero.body.pos = [16, 1, 16]; s.hero.yaw = 0; s.hero.water = 3;
      const foe = E.addFoe(s, { ...RAIDERS[0], hp: 8, dmg: 0, speed: 0.1, notice: 0, roam: 0, drops: [], weapon: 'blade' }, [16, 1, 22], 'net-target');
      const start = E.distXZ(foe.body.pos, s.hero.body.pos);
      step(s, { y: true });
      const wet = s.net.wet && s.hero.water === 2;
      step(s, {});
      step(s, { y: true });
      const target = !!s.net.target;
      step(s, {});
      step(s, { y: true });
      return wet && target && s.net.pulledAt > 0 && E.distXZ(foe.body.pos, s.hero.body.pos) < start - 2 ? true : 'wet ' + wet + ', target ' + target + ', pull ' + s.net.pulledAt + ', d ' + E.distXZ(foe.body.pos, s.hero.body.pos).toFixed(2);
    }),
    check('sow: E on warm ground spends grain and makes a growing row', () => {
      const s = init({ ...quiet }, testWorld(), 1);
      const world = E.worldOf(s);
      s.hero.body.pos = [16, 1, 16]; s.hero.yaw = 0; s.hero.grain = 3;
      const i = idx(world, 16, 16);
      s.heat[i] = { m: 'warm', h: 20, last: 0 };
      step(s, { use: true });
      return s.events.includes('verb:sow') && s.hero.grain === 2 && s.plots.length === 1 ? true : 'grain ' + s.hero.grain + ', plots ' + s.plots.length + ', events ' + s.events.join(',');
    }),
    check('tide: high is above low, and every third low drops deeper', () => {
      const s = init({ ...quiet }, testWorld(), 1);
      s.tick = 10; const a = tideInfo(s);
      s.tick = Math.round(s.cfg.tideCycle * 0.9); const b = tideInfo(s);
      s.tick = s.cfg.tideCycle * 2 + 10; const c = tideInfo(s);
      return a.phase === 'low' && a.level < b.level && c.big && c.level < a.level ? true : 'low ' + a.level + ' ' + a.phase + ', high ' + b.level + ' ' + b.phase + ', spring ' + c.level + ' big ' + c.big;
    }),
    check('crust: hot column cools to cold when the tide pours over it', () => {
      const s = init({ ...quiet }, testWorld(), 1);
      const world = E.worldOf(s);
      s.hero.body.pos = [16, 1, 16]; s.hero.yaw = 0; s.hero.water = 6;
      const i = idx(world, 16, 18);
      s.heat[i] = { m: 'hot', h: 90, last: 0 };
      step(s, { b: true });
      const rec = s.heat[i];
      return rec && rec.m === 'cold' && rec.h === 0 ? true : 'rec ' + (rec && rec.m) + '/' + (rec && rec.h);
    }),
    check('raid: the low tide brings boats, and the world event is reported', () => {
      const s = init({ ...quiet, raid_boats: 1 }, testWorld(), 1);
      const world = E.worldOf(s);
      s.tick = s.cfg.tideCycle + 10;
      const before = s.foes.length;
      startRaid(s, world, tideInfo(s));
      return s.events.includes('raid') && s.foes.length > before ? true : 'events ' + s.events.join(',') + ', foes ' + before + '->' + s.foes.length;
    }),
    check('inhabitants: a farmer works the field at low tide and flees a raider with the bell', () => {
      const s = init({ ...quiet }, testWorld(), 1);
      const world = E.worldOf(s);
      s.tick = 10;
      s.farmers.push({ id: 'f', home: [16, 1, 16], fieldPos: [20, 16], fieldId: null, body: E.makeBody({ pos: [20, 1, 16], r: 0.35, h: 1.7 }), yaw: 0, state: 'home', alive: true, carry: 0, bellAt: -999, respawnAt: 0, workAt: 0 });
      stepFarmers(s, world);
      const work = s.farmers[0].state === 'field';
      E.addFoe(s, { ...RAIDERS[0], hp: 4, dmg: 0, notice: 20, roam: 0, drops: [] }, [20, 1, 18], 'threat');
      s.events = [];
      stepFarmers(s, world);
      return work && s.farmers[0].state === 'flee' && s.events.includes('bell') ? true : 'work ' + work + ', state ' + s.farmers[0].state + ', events ' + s.events.join(',');
    }),
    check('world event: every third tide rings the spring tide event', () => {
      const s = init({ ...quiet }, testWorld(), 1);
      const world = E.worldOf(s);
      s.tick = s.cfg.tideCycle * 2 + 10;
      s.tidePhase = '';
      updateTide(s, world);
      return s.events.includes('springtide') && s.bigTide ? true : 'events ' + s.events.join(',') + ', big ' + s.bigTide;
    }),
    check('find: a dropped fish spear is picked up from the ground', () => {
      const s = init({ ...quiet }, testWorld(), 1);
      const p = s.hero.body.pos;
      E.dropLoot(s, { ...ITEMS.fishspear, count: 1 }, [p[0], p[1] + 0.1, p[2]]);
      step(s, {});
      return E.countItem(s, 'fishspear') === 1 ? true : 'count ' + E.countItem(s, 'fishspear');
    }),
    check('fight: a raider winds up, falls to swings, and leaves a weapon on the ground', () => {
      const s = init({ ...quiet, max_hp: 30 }, testWorld(), 1);
      s.calmUntil = 0;
      s.hero.safe = [100, 1, 100];
      s.hero.body.pos = [16, 1, 16]; s.hero.yaw = 0;
      const w = E.worldOf(s);
      const hi = idx(w, 16, 16);
      s.heat[hi] = { m: 'cold', h: 0, last: s.tick };
      s.coldUntil[hi] = s.tick + 999999;
      const f = E.addFoe(s, { ...RAIDERS[0], hp: 6, dmg: 1, speed: 4, notice: 20, roam: 0, drops: [{ item: ITEMS.hook, chance: 1 }], weapon: 'blade' }, [16, 1, 20], 'fight-target');
      let windup = false;
      let hurt = false;
      for (let i = 0; i < 120; i++) {
        step(s, {});
        if (String(f.state).includes('windup')) windup = true;
        if (s.hero.hp < s.hero.maxHp) { hurt = true; break; }
      }
      for (let i = 0; i < 260 && f.state !== 'down'; i++) {
        s.hero.yaw = E.yawTo(s.hero.body.pos, f.body.pos);
        step(s, { atk: i % 12 < 2 });
      }
      return windup && f.state === 'down' && s.loot.some((l) => l.item && l.item.id === 'hook') ? true : 'windup ' + windup + ', hurt ' + hurt + ', state ' + f.state + ', loot ' + s.loot.map((l) => l.item && l.item.id).join(',');
    }),
    check('core meets fight: a pour burns and staggers a raider in the steam', () => {
      const s = init({ ...quiet }, testWorld(), 1);
      s.calmUntil = 0;
      s.hero.safe = [100, 1, 100];
      s.hero.body.pos = [16, 1, 16]; s.hero.yaw = 0; s.hero.water = 6;
      const f = E.addFoe(s, { ...RAIDERS[0], hp: 5, dmg: 0, speed: 0.1, notice: 0, roam: 0, drops: [], weapon: 'blade' }, [16, 1, 18], 'steam-target');
      step(s, { b: true });
      return f.hp < f.maxHp && s.events.includes('steam-hit') ? true : 'hp ' + f.hp + '/' + f.maxHp + ', events ' + s.events.join(',');
    }),
    check('places write themselves into the journal as the player walks past', () => {
      const w = testWorld({ sites: [{ id: 'cistern', name: '水窖', at: [[16, 16]], rotate: false, parts: [{ kind: 'dome', at: [0, 0], size: [3, 1.6, 3], solid: false }] }] });
      const s = init({ ...quiet }, w, 1);
      s.hero.body.pos = [16, 1, 16];
      run(s, 40);
      return s.journal.some((j) => j.id.startsWith('place-')) ? true : 'journal ' + s.journal.map((j) => j.id).join(',') + ', places ' + (E.placesNear(E.worldOf(s), 16, 16, 8) || []).length;
    }),
    check('start: the first ten seconds are calm and no ray waits at spawn', () => {
      const s = init({ ...quiet }, testWorld(), 1);
      return s.calmUntil >= 10 * T && s.rays.every((r) => E.distXZ(r.body.pos, s.hero.safe) > 80) ? true : 'calm ' + s.calmUntil + ', rays ' + s.rays.length;
    }),
    check('credits: a personally sown mature row adds one notch and grain', () => {
      const s = init({ ...quiet }, testWorld(), 1);
      s.hero.body.pos = [16, 1, 16]; s.hero.yaw = 0; s.hero.grain = 2;
      const w = E.worldOf(s);
      const i = idx(w, 16, 16);
      s.heat[i] = { m: 'cold', h: 0, last: s.tick };
      s.coldUntil[i] = s.tick + 999999;
      s.plots = [{ id: 'plot-credit', pos: [16, 16], y: 1, alive: true, matureAt: 0, watered: 0, harvestedAt: 0, mine: true, credited: false }];
      step(s, { use: true });
      return s.harvestCredits === 1 && s.hero.grain >= 4 ? true : 'credits ' + s.harvestCredits + ', grain ' + s.hero.grain;
    }),
    check('foundry: three notches and nine grain buy the bellhammer', () => {
      const w = testWorld({ sites: [{ id: 'bellfoundry', name: '铸钟棚', at: [[10, 10]], rotate: false, parts: [{ kind: 'hut', at: [0, 0], size: [4, 3, 4] }] }], spawn: [10, 10] });
      const s = init({ ...quiet }, w, 1);
      s.hero.body.pos = [10, 1, 10]; s.hero.yaw = 0; s.hero.grain = 9; s.harvestCredits = 3;
      step(s, { use: true });
      return E.countItem(s, 'bellhammer') > 0 && s.hero.grain === 0 && s.events.includes('hammer-got') ? true : 'hammer ' + E.countItem(s, 'bellhammer') + ', grain ' + s.hero.grain + ', events ' + s.events.join(',');
    }),
    check('bell: without hammer it only rings wind; with hammer the goal is done', () => {
      const w = testWorld({ sites: [
        { id: 'bellfoundry', name: '铸钟棚', at: [[10, 10]], rotate: false, parts: [{ kind: 'hut', at: [0, 0], size: [4, 3, 4] }] },
        { id: 'bellcape', name: '潮钟岬', at: [[40, 40]], rotate: false, parts: [{ kind: 'bell', at: [0, 0], size: [4, 4, 4] }] },
      ], spawn: [10, 10] });
      const s = init({ ...quiet }, w, 1);
      s.hero.body.pos = [40, 1, 40]; s.hero.yaw = 0;
      step(s, { use: true });
      const noHammer = s.events.includes('need-hammer') && !s.goalDone;
      step(s, {});
      E.giveItem(s, { ...ITEMS.bellhammer, count: 1 });
      step(s, { use: true });
      return noHammer && s.goalDone && s.events.includes('verb:ring') ? true : 'noHammer ' + noHammer + ', goal ' + s.goalDone + ', events ' + s.events.join(',');
    }),
  ];
}
