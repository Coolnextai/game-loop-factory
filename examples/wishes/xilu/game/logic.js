import * as E from './engine/index.js';

export const meta = {
  id: 'stove-out',
  contract: 'openworld/2',
  engine: '0.4.1',
  hero: true,
  tickRate: E.TICK_RATE,
  verbs: ['kindle','pick','haul','flat','pour'],
  controls: { a: '跳（潮汐顶点更高）', b: 'L 燃一格燃料', x: 'U 按住拖东西', y: 'I 伏下 / 起身' },
  heroVerbs: { atk: 'pick', use: 'pour' },
  maxTicks: E.TICK_RATE * 60 * 60,
};

const T = E.TICK_RATE;
const num = (p, k, d) => (Number.isFinite(p?.[k]) ? p[k] : d);

const ITEMS = {
  mattock: { id:'mattock', name:'凿冰镐', kind:'weapon', type:'heavy', dmg:2.5, reach:2.4, color:'#9aa5ad', text:'一头凿冰，一头打人；冻在冰里的燃料靠它凿出来' },
  crowbar: { id:'crowbar', name:'撬棍', kind:'weapon', type:'blade', dmg:1.8, reach:2.2, color:'#8a6a43', text:'撬得开冻住的舱门，也撬得开冻住的嘴' },
  harpoon: { id:'harpoon', name:'冰矛', kind:'weapon', type:'spear', dmg:2, reach:3.4, color:'#b8b2a0', text:'掷出去钉在冰上，收回来带钩' },
  airbow: { id:'airbow', name:'气弩', kind:'weapon', type:'bow', dmg:2, color:'#7a5a3a', text:'冷气推钢钉，五十步内打得穿狼皮' },
  heatlance: { id:'heatlance', name:'热枪', kind:'weapon', type:'staff', dmg:2, reach:3.2, color:'#ff8c1a', text:'枪尖一直温着：拿在手里体温掉得慢一半' },
  pelt: { id:'pelt', name:'狼皮披', kind:'armor', def:0.15, mods:{ speed:0.08 }, color:'#6b6f78', text:'轻，跑得动，也有一点暖' },
  suit: { id:'suit', name:'炉衬服', kind:'armor', def:0.25, mods:{ stamina:20 }, color:'#6f7681', text:'里子缝着发热丝：挡掉四分之一伤，气也更长' },
  ember: { id:'ember', name:'炉心坠', kind:'charm', mods:{ stamina:40 }, color:'#ff9f1c', text:'一小块还在发红的炉砖，贴着胸口，气更长' },
  goggles: { id:'goggles', name:'风镜', kind:'charm', mods:{ speed:0.05 }, color:'#9fd7e8', text:'白毛风里看得见 30 米而不是 12 米' },
  crampons: { id:'crampons', name:'爬爪', kind:'charm', mods:{ climb:2.5 }, color:'#4c4238', text:'绑在鞋底：蓝冰也咬得住' },
  sled: { id:'sled', name:'风帆雪橇', kind:'charm', mods:{ speed:0.1 }, color:'#c9d6de', text:'风从背后时能拖着四格油桶走；风一停就滑不动' },
  fatbrick: { id:'fatbrick', name:'脂块', kind:'food', heal:2, color:'#c58b4a', text:'咬一口回两点生命，嚼起来像蜡' },
  broth: { id:'broth', name:'热汤罐', kind:'food', heal:1, color:'#c58b4a', text:'灌下去回一点生命，体温回 40' },
};

const HOUND = { type:'beast', name:'霜犬', kind:'hound', color:'#c9d6de', hp:3, dmg:1, speed:6, notice:20, roam:20, respawn:180, drops:[{ item:ITEMS.pelt, chance:0.7 }, { item:ITEMS.fatbrick, chance:0.25 }] };
const HOUND_HEAD = { type:'beast', name:'头犬', kind:'hound', color:'#aebfc8', hp:5, dmg:1.5, speed:6, notice:22, roam:22, respawn:180, drops:[{ item:ITEMS.pelt, chance:1 }, { item:ITEMS.fatbrick, chance:0.5 }] };
const BORER = { type:'brute', name:'掘冰虫', kind:'borer', color:'#7fb0b8', hp:6, dmg:2, speed:3, notice:12, roam:8, respawn:240, drops:[] };
const SCAV_SKIRM = { type:'skirmisher', name:'撬棍手', kind:'scav', color:'#8a7a6a', hp:4, dmg:1, speed:5.5, notice:22, roam:14, respawn:180, drops:[{ item:ITEMS.crowbar, chance:0.5 }, { item:ITEMS.fatbrick, chance:0.5 }] };
const SCAV_ARCHER = { type:'archer', name:'掷矛手', kind:'scav', color:'#9a8a7a', hp:3, dmg:1, weapon:'bow', speed:4.5, notice:24, roam:14, respawn:180, drops:[{ item:ITEMS.harpoon, chance:0.5 }, { item:ITEMS.airbow, chance:0.3 }] };
const SCAV_BRUTE = { type:'brute', name:'队头', kind:'scav', color:'#6a5a4a', hp:7, dmg:1.5, speed:4, notice:20, roam:16, respawn:180, drops:[{ item:ITEMS.heatlance, chance:0.7 }, { item:ITEMS.broth, chance:0.5 }] };

const HAULABLE = new Set(['barrel','iceplate','skiff']);
const STELE_LINES = {
  depot: ['油站的炉子灌一格燃料就亮：暖窝，也是倒下后醒来的地方。','钢板上的字：热往冷处走，人往火边走。'],
  wreck: ['冻车的罐口凿开能得两格燃料。','这辆车往北送油，没送到。'],
  lee: ['冰檐挡风：白毛风来时体温只掉三分之一。','冰板下压着不化的霜。'],
  derrick: ['冰芯塔的油泵要四格燃料：冻管直通发动机。','塔顶看得见木星和黑塔。'],
  vent: ['汽孔一直热，不花燃料。','潮汐来时汽孔喷二十米高，站上去会被掀开。'],
  den: ['霜犬巢：骨头堆里藏着爬爪和燃料罐。','它们只在冰升起的那八秒过裂缝。'],
  yard: ['钢墟天棚下没有风：风帆雪橇在这里。','拾荒队看见热羽流就出发。'],
  lake: ['薄冰凿得开，也掉得进去。','火融开的洞六十秒后冻回去。'],
  engine: ['六个进油口，每格一份；灌满就点火。','黑塔三百米，冻住的尾焰像挂在天上的瀑布。'],
  generic: ['冰会裂，也会合；热是唯一还在流动的东西。','火让你活，也让三百米内的拾荒队看见你。'],
};
const BIOME_NAMES = { plain:'白原', ridge:'冰脊', yard:'钢墟', flat:'黑滩' };

const MESSAGES = {
  ...E.KIT_MESSAGES,
  'verb:kindle': '燃：一格燃料点着了',
  'verb:pick': '凿：一镐下去，冰碎了',
  'verb:haul': '拖住了东西',
  'verb:flat': '伏进雪里 / 起身',
  'verb:pour': '灌入燃料',
  'no-fuel': '没有燃料了：去油站、冻车或霜犬巢找',
  'cant-prone': '趴着不能点火',
  'pick-break': '冰碎了',
  'fuel': '取到燃料',
  'fuel-full': '燃料已满',
  'port-full': '这个进油口已经满了',
  'pump-need': '油泵要 4 格燃料',
  'pump': '四格燃料打进冻管，直通发动机',
  'furnace-lit': '炉子亮了：这里是暖窝',
  'warm': '炉火边，体温回满',
  'walker-revived': '巡道工站起来了',
  'read': '读了刻字钢板，记进日志',
  'nothing': '这里没有能做的事',
  'tide': '冰原升起：身子发轻，裂缝张开',
  'blizzard': '白毛风来了：体温掉得快，伏下（I）能不被吹走',
  'blizzard-end': '白毛风过去了',
  'foe-burn': '火燎到了它',
  'cold': '体温到零，正在冻僵',
  'knockout': '在暖窝醒来，体温回满',
  'goal': '六个进油口都满了，行星发动机重新点火！',
};

const GONE = new WeakMap();
function goneSet(state) {
  let c = GONE.get(state);
  if (!c || c.ver !== state.goneVer) { c = { ver: state.goneVer, set: new Set(state.gone) }; GONE.set(state, c); }
  return c.set;
}
const isGone = (state, id) => goneSet(state).has(id);
function markGone(state, id) {
  const set = goneSet(state);
  if (set.has(id)) return false;
  state.gone.push(id);
  set.add(id);
  state.goneVer++;
  const c = GONE.get(state); if (c) c.ver = state.goneVer;
  return true;
}

const emit = (state, e) => { state.events.push(e); };
const colIndex = (world, x, z) => {
  const cx = Math.floor(x / world.cell), cz = Math.floor(z / world.cell);
  if (cx < 0 || cz < 0 || cx >= world.W || cz >= world.D) return -1;
  return cz * world.W + cx;
};
const dayPart = (state) => (state.tick % state.cfg.dayTicks) / state.cfg.dayTicks;

function addJournal(state, id, title, text) {
  if (state.journal.some(j => j.id === id)) return false;
  state.journal.push({ id, title, text });
  return true;
}
function addMelt(state, i, ttl) {
  state.melted[i] = state.tick + ttl;
  state.paintVersion++;
  const keys = Object.keys(state.melted);
  if (keys.length > 400) delete state.melted[keys[0]];
}
function fireNearPos(state, pos, r) {
  let best = null, bd = r;
  for (const f of state.fires) {
    const d = E.distXZ(f.pos, pos);
    if (d <= bd) { bd = d; best = f; }
  }
  return best;
}
function foeNear(state, p, r) {
  return state.foes.some(f => f.state !== 'down' && E.distXZ(f.body.pos, p) < r);
}

function landIn(state, world, biome, near, radius, tries = 30) {
  for (let k = 0; k < tries; k++) {
    const x = near ? near[0] + (E.rand(state) * 2 - 1) * radius : 20 + E.rand(state) * (world.sizeM[0] - 40);
    const z = near ? near[1] + (E.rand(state) * 2 - 1) * radius : 20 + E.rand(state) * (world.sizeM[1] - 40);
    if (biome && E.biomeAt(world, x, z) !== biome) continue;
    const h = E.columnHeight(world, x, z);
    if (h < world.waterLevel + 0.5 || h > 1e3) continue;
    const m = E.materialAt(world, x, z);
    if (m === 'blueice' || m === 'steel') continue;
    return [x, z];
  }
  return null;
}
function addFoeAt(state, world, def, x, z, id) {
  const y = E.topAt(world, x, z, Infinity, goneSet(state));
  if (!Number.isFinite(y)) return null;
  return E.addFoe(state, def, [x, y, z], id);
}
function dropAt(state, world, pos, item, dx = 0, dz = 0) {
  const x = pos[0] + dx, z = pos[2] + dz;
  const y = E.topAt(world, x, z, Infinity, goneSet(state));
  if (!Number.isFinite(y)) return;
  E.dropLoot(state, item, [x, y, z]);
}

function spawnHounds(state, world) {
  const c = state.cfg;
  if (c.houndPacks <= 0) return;
  const dens = (world.places || []).filter(p => p.site === 'den');
  let packs = 0;
  for (const den of dens) {
    if (packs >= c.houndPacks) break;
    const n = c.houndPackSize + E.randInt(state, 2);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + E.rand(state) * 0.4;
      const r = 3 + E.rand(state) * 5;
      const x = den.pos[0] + Math.sin(a) * r, z = den.pos[2] + Math.cos(a) * r;
      addFoeAt(state, world, i === 0 ? HOUND_HEAD : HOUND, x, z, `hound-${state.spawnSeq++}`);
    }
    packs++;
  }
  while (packs < c.houndPacks) {
    const at = landIn(state, world, null, null, 0, 50);
    if (!at) break;
    const n = c.houndPackSize + E.randInt(state, 2);
    for (let i = 0; i < n; i++) {
      const x = at[0] + (E.rand(state) * 2 - 1) * 5, z = at[1] + (E.rand(state) * 2 - 1) * 5;
      addFoeAt(state, world, i === 0 ? HOUND_HEAD : HOUND, x, z, `hound-${state.spawnSeq++}`);
    }
    packs++;
  }
}
function spawnBorers(state, world) {
  const c = state.cfg;
  if (c.borerCount <= 0) return;
  const vents = (world.places || []).filter(p => p.site === 'vent');
  for (let i = 0; i < c.borerCount; i++) {
    let at = null;
    if (vents.length) {
      const v = vents[i % vents.length];
      const a = E.rand(state) * Math.PI * 2, r = 5 + E.rand(state) * 10;
      at = [v.pos[0] + Math.sin(a) * r, v.pos[2] + Math.cos(a) * r];
    } else at = landIn(state, world, null, null, 0, 50);
    if (!at) continue;
    addFoeAt(state, world, BORER, at[0], at[1], `borer-${state.spawnSeq++}`);
  }
}
function spawnScavs(state, world) {
  const c = state.cfg;
  if (c.scavBands <= 0) return;
  const yards = (world.places || []).filter(p => p.site === 'yard');
  for (let b = 0; b < c.scavBands; b++) {
    let base = null;
    if (yards.length) {
      const y = yards[b % yards.length];
      const a = E.rand(state) * Math.PI * 2, r = 6 + E.rand(state) * 10;
      base = [y.pos[0] + Math.sin(a) * r, y.pos[2] + Math.cos(a) * r];
    } else base = landIn(state, world, null, null, 0, 50);
    if (!base) break;
    const defs = [SCAV_SKIRM, SCAV_ARCHER, SCAV_BRUTE];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      addFoeAt(state, world, defs[i], base[0] + Math.sin(a) * 2, base[1] + Math.cos(a) * 2, `scav-${state.spawnSeq++}`);
    }
  }
}
function seedSites(state, world) {
  const places = world.places || [];
  let depots = 0, wrecks = 0, derricks = 0, dens = 0, yards = 0;
  for (const p of places) {
    if (p.site === 'depot') {
      if (depots === 0) dropAt(state, world, p.pos, ITEMS.suit, 1.5, 1.0);
      dropAt(state, world, p.pos, ITEMS.broth, -1.5, 1.2);
      depots++;
    } else if (p.site === 'wreck') {
      if (wrecks === 0) dropAt(state, world, p.pos, ITEMS.crowbar, 2.0, -1.4);
      if (wrecks === 1) dropAt(state, world, p.pos, ITEMS.goggles, 1.2, 2.0);
      wrecks++;
    } else if (p.site === 'derrick') {
      if (derricks === 0) dropAt(state, world, p.pos, ITEMS.ember, 2.4, 1.0);
      if (derricks === 1) dropAt(state, world, p.pos, ITEMS.goggles, -2.0, 1.5);
      derricks++;
    } else if (p.site === 'den') {
      if (dens === 0) dropAt(state, world, p.pos, ITEMS.crampons, 2.0, 1.2);
      dropAt(state, world, p.pos, ITEMS.pelt, -2.0, 1.5);
      dens++;
    } else if (p.site === 'yard') {
      if (yards === 0) dropAt(state, world, p.pos, ITEMS.sled, 4.0, 4.0);
      if (yards === 1) dropAt(state, world, p.pos, ITEMS.airbow, 2.0, 3.0);
      if (yards === 2) dropAt(state, world, p.pos, ITEMS.heatlance, -2.0, 3.0);
      yards++;
    }
  }
  if (!places.length) {
    dropAt(state, world, world.spawn, ITEMS.crowbar, 2, 0);
    dropAt(state, world, world.spawn, ITEMS.suit, -2, 0);
  }
}
function spawnWalkers(state, world) {
  const c = state.cfg;
  if (c.walkers <= 0) return;
  const depots = (world.places || []).filter(p => p.site === 'depot');
  const lees = (world.places || []).filter(p => p.site === 'lee');
  for (let i = 0; i < c.walkers; i++) {
    let base = depots.length ? depots[i % depots.length].pos : null;
    if (!base) { const at = landIn(state, world, null, null, 0, 30); if (!at) break; base = [at[0], E.topAt(world, at[0], at[1]), at[1]]; }
    const frozen = i === c.walkers - 1 && lees.length > 0;
    const pos = frozen ? [lees[0].pos[0] + 2, lees[0].pos[1], lees[0].pos[2] + 2] : base.slice();
    const next = depots.length ? depots[(i + 1) % depots.length] : null;
    state.walkers.push({ id:`walker-${i+1}`, pos, yaw:0, target: next ? next.pos.slice() : pos.slice(), targetId: next ? next.id : null, frozen, cool:0 });
  }
}
function spawnMoths(state, world) {
  const c = state.cfg;
  if (c.mothGroups <= 0) return;
  const vents = (world.places || []).filter(p => p.site === 'vent');
  for (let i = 0; i < c.mothGroups; i++) {
    let home;
    if (vents.length) home = vents[i % vents.length].pos.slice();
    else { const at = landIn(state, world, null, null, 0, 30); if (!at) continue; home = [at[0], E.topAt(world, at[0], at[1]), at[1]]; }
    state.moths.push({ id:`moth-${i+1}`, home, pos:[home[0], home[1] + 3, home[2]], yaw:E.rand(state) * Math.PI * 2, look:E.randInt(state, 30) });
  }
}

export function init(params, spec, seed) {
  const world = E.loadWorld(spec);
  const cfg = {
    speed: num(params, 'player_speed', 6),
    jump: num(params, 'jump_speed', 8.5),
    maxHp: Math.round(num(params, 'max_hp', 8)),
    startFuel: Math.round(num(params, 'start_fuel', 2)),
    fuelMax: Math.round(num(params, 'fuel_max', 4)),
    tidePeriod: num(params, 'tide_period_s', 100),
    tideApex: num(params, 'tide_apex_s', 8),
    tideLight: num(params, 'tide_light', 0.7),
    firstBlizzard: num(params, 'first_blizzard_s', 60),
    blizzardEvery: num(params, 'blizzard_every_s', 110),
    blizzardLen: num(params, 'blizzard_len_s', 40),
    blizzardAccel: num(params, 'blizzard_wind_accel', 6),
    warmthOutdoor: num(params, 'warmth_outdoor', 1.2),
    warmthBlizzard: num(params, 'warmth_blizzard', 4),
    warmthFireGain: num(params, 'warmth_fire_gain', 3),
    warmthVentGain: num(params, 'warmth_vent_gain', 2),
    proneWarmthFactor: num(params, 'prone_warmth_factor', 0.33),
    carryWarmPer: num(params, 'carry_warmth', 0.6),
    fuelSlow: num(params, 'fuel_slow', 0.06),
    kindleS: num(params, 'kindle_s', 45),
    fireRadius: num(params, 'fire_radius', 4),
    maxFires: Math.round(num(params, 'max_fires', 5)),
    houndPacks: Math.round(num(params, 'hound_packs', 6)),
    houndPackSize: Math.round(num(params, 'hound_pack_size', 3)),
    borerCount: Math.round(num(params, 'borer_count', 5)),
    scavBands: Math.round(num(params, 'scav_bands', 4)),
    walkers: Math.round(num(params, 'linewalkers', 4)),
    mothGroups: Math.round(num(params, 'moth_groups', 9)),
    dayTicks: Math.max(30, Math.round(num(params, 'day_s', 480) * T)),
  };
  cfg.tidePeriodTicks = Math.max(30, Math.round(cfg.tidePeriod * T));
  cfg.tideApexTicks = Math.max(1, Math.round(cfg.tideApex * T));
  cfg.firstBlizzardTicks = Math.max(1, Math.round(cfg.firstBlizzard * T));
  cfg.blizzardEveryTicks = Math.max(30, Math.round(cfg.blizzardEvery * T));
  cfg.blizzardLenTicks = Math.max(1, Math.round(cfg.blizzardLen * T));
  cfg.kindleTicks = Math.max(1, Math.round(cfg.kindleS * T));
  cfg.fuelStopsDrain = true;
  const rng = E.seedRng(seed);
  const state = {
    worldId: world.id,
    rng,
    tick: 0,
    cfg,
    status: 'running',
    endReason: null,
    hero: Object.assign(E.makeHero({ pos: world.spawn, maxHp: cfg.maxHp, speed: cfg.speed, jump: cfg.jump, h: 1.7, items: [ITEMS.mattock, { ...ITEMS.fatbrick, count: 2 }] }), {
      yaw: Math.PI, warmth: 100, fuel: cfg.startFuel, fuelMax: cfg.fuelMax, prone: false, proneT: 0,
      safe: world.spawn.slice(), home: world.spawn.slice(), downT: 0, lastSwing: -1, haulHeld: false,
    }),
    foes: [], loot: [], shots: [], fires: [], melted: {}, iceHits: {}, paintVersion: 0,
    gone: [], goneVer: 0, portsFilled: [], goalDone: false, litFurnaces: {},
    walkers: [], moths: [], journal: [], firsts: [], read: [], said: {}, currentMessages: [], events: [],
    front: { active: false, t: Math.max(1, Math.round(cfg.firstBlizzard * T)), dir: 0 },
    tideCount: 0, blizzardCount: 0, heatPlume: null, spawnSeq: 0, downs: 0, haulId: null, warmSpot: null,
  };
  addJournal(state, 'start', '熄炉', '你在白原上醒来。L 燃一格燃料取暖、开路；J 凿冰；U 按住拖东西；I 伏进雪里躲风；E 灌燃料或读钢板。北方黑滩尽头的三百米黑塔是行星发动机。');
  spawnHounds(state, world);
  spawnBorers(state, world);
  spawnScavs(state, world);
  seedSites(state, world);
  spawnWalkers(state, world);
  spawnMoths(state, world);
  return state;
}

function updateTide(state) {
  const c = state.cfg;
  const t = state.tick % c.tidePeriodTicks;
  if (t === 0 && state.tick > 1) {
    state.tideCount++;
    emit(state, 'tide');
    addJournal(state, 'first-tide', '潮汐', '冰原每百秒升起一次；顶端八秒身子发轻，能跳得更远。');
  }
  state.tideApex = t < c.tideApexTicks;
}
function updateFront(state) {
  const c = state.cfg;
  const f = state.front;
  if (!f.active) {
    f.t -= 1;
    if (f.t <= 0) {
      f.active = true;
      f.t = c.blizzardLenTicks;
      f.dir = E.rand(state) * Math.PI * 2;
      state.blizzardCount++;
      emit(state, 'blizzard');
      addJournal(state, 'first-blizzard', '白毛风', '一道白墙横扫冰原，风里体温掉得快，伏下（I）能不被吹走。');
    }
  } else {
    f.t -= 1;
    if (f.t <= 0) {
      f.active = false;
      f.t = c.blizzardEveryTicks;
      emit(state, 'blizzard-end');
    }
  }
}
function updateFires(state, world) {
  const c = state.cfg;
  if (state.fires.length) {
    state.fires = state.fires.filter(f => f.until > state.tick);
    if (state.tick % 15 === 0) {
      for (const f of state.fires) {
        const cx = Math.floor(f.pos[0] / world.cell), cz = Math.floor(f.pos[2] / world.cell);
        for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
          const x = (cx + dx + 0.5) * world.cell, z = (cz + dz + 0.5) * world.cell;
          const m = E.materialAt(world, x, z);
          if (!m || m === 'permafrost' || m === 'ashsand' || m === 'steel' || m === 'ventrock') continue;
          const i = colIndex(world, x, z);
          if (i >= 0) addMelt(state, i, 60 * T);
        }
      }
    }
  }
  if (state.tick % 30 === 0) {
    let changed = false;
    for (const k of Object.keys(state.melted)) {
      if (state.melted[k] <= state.tick) { delete state.melted[k]; changed = true; }
    }
    if (changed) state.paintVersion++;
  }
}
function updateWalkers(state, world) {
  const depots = (world.places || []).filter(p => p.site === 'depot');
  for (const w of state.walkers) {
    if (w.frozen) continue;
    if (!w.target || E.distXZ(w.pos, w.target) < 3) {
      if (depots.length > 1) {
        const cur = depots.find(p => p.id === w.targetId);
        let ni = depots.indexOf(cur) + 1;
        if (ni < 0 || ni >= depots.length) ni = 0;
        const p = depots[ni];
        w.target = p.pos.slice();
        w.targetId = p.id;
      } else if (depots.length === 1) {
        w.target = depots[0].pos.slice();
        w.targetId = depots[0].id;
      }
    }
    const t = w.target;
    if (t) {
      const dx = t[0] - w.pos[0], dz = t[2] - w.pos[2], l = Math.hypot(dx, dz);
      if (l > 0.5) { w.pos[0] += (dx / l) * 2 * E.DT; w.pos[2] += (dz / l) * 2 * E.DT; w.yaw = Math.atan2(dx, dz); }
      const yy = E.topAt(world, w.pos[0], w.pos[2], Infinity, goneSet(state));
      if (Number.isFinite(yy)) w.pos[1] = yy;
    }
    if (state.tick % 30 === 0) {
      for (const o of E.objectsNear(world, w.pos[0], w.pos[2], 6, 'furnace')) {
        if (!state.litFurnaces[o.id]) { state.litFurnaces[o.id] = true; emit(state, 'furnace-lit'); }
      }
    }
  }
}
function updateMoths(state, world) {
  if (state.tick % 15 !== 0) return;
  for (const m of state.moths) {
    let target = null;
    for (const f of state.fires) { if (E.distXZ(f.pos, m.pos) < 400) { target = f.pos; break; } }
    if (!target) target = m.home;
    const dx = target[0] - m.pos[0], dz = target[2] - m.pos[2], l = Math.hypot(dx, dz);
    if (l > 1) { m.pos[0] += (dx / l) * 3; m.pos[2] += (dz / l) * 3; }
    m.pos[1] = target[1] + 3 + Math.sin((state.tick + m.look) / 20) * 1.5;
    m.yaw += 0.1;
  }
}

function kindle(state, world) {
  const pl = state.hero;
  if (pl.prone) { emit(state, 'cant-prone'); return; }
  if (pl.fuel <= 0) { emit(state, 'no-fuel'); return; }
  pl.fuel--;
  const f = E.forward(pl.yaw);
  const x = pl.body.pos[0] + f[0] * 2, z = pl.body.pos[2] + f[2] * 2;
  const y = E.topAt(world, x, z, Infinity, goneSet(state));
  const pos = [x, Number.isFinite(y) ? y : pl.body.pos[1], z];
  const fire = { id:`fire-${state.tick}-${state.fires.length}`, pos, until: state.tick + state.cfg.kindleTicks, radius: state.cfg.fireRadius };
  state.fires.push(fire);
  if (state.fires.length > state.cfg.maxFires) state.fires.shift();
  state.heatPlume = { pos: pos.slice(), until: fire.until };
  emit(state, 'verb:kindle');
  addJournal(state, 'first-kindle', '燃', '一格燃料烧四十五秒：火里体温回满，霜犬不敢近，冰会慢慢融。');
}
function doUse(state, world) {
  const pl = state.hero;
  const b = pl.body;
  const near = E.objectsNear(world, b.pos[0], b.pos[2], 4);
  const ports = near.filter(o => o.kind === 'port');
  if (ports.length) {
    const o = ports.find(p => !state.portsFilled.includes(p.id));
    if (!o) { emit(state, 'port-full'); return; }
    if (pl.fuel <= 0) { emit(state, 'no-fuel'); return; }
    pl.fuel--;
    state.portsFilled.push(o.id);
    emit(state, 'pour');
    if (state.portsFilled.length >= 6) {
      state.goalDone = true; emit(state, 'goal');
      addJournal(state, 'engine-lit', '点火', '六个进油口都满了，行星发动机重新点火。');
    }
    return;
  }
  const pump = near.find(o => o.kind === 'pump');
  if (pump) {
    if (pl.fuel < 4) { emit(state, 'pump-need'); return; }
    pl.fuel -= 4;
    for (const p of E.objectsOfKind(world, 'port')) {
      if (state.portsFilled.length >= 6) break;
      if (!state.portsFilled.includes(p.id)) state.portsFilled.push(p.id);
    }
    emit(state, 'pump');
    if (state.portsFilled.length >= 6) {
      state.goalDone = true; emit(state, 'goal');
      addJournal(state, 'engine-lit', '点火', '六个进油口都满了，行星发动机重新点火。');
    }
    return;
  }
  const furn = near.find(o => o.kind === 'furnace');
  if (furn) {
    if (state.litFurnaces[furn.id]) { emit(state, 'warm'); return; }
    if (pl.fuel <= 0) { emit(state, 'no-fuel'); return; }
    pl.fuel--;
    state.litFurnaces[furn.id] = true;
    const yy = E.topAt(world, furn.pos[0], furn.pos[2] + 2, Infinity, goneSet(state));
    pl.home = [furn.pos[0], Number.isFinite(yy) ? yy : furn.pos[1], furn.pos[2] + 2];
    emit(state, 'furnace-lit');
    addJournal(state, 'first-furnace', '油站', '炉子点亮了：四米内暖，倒下会在这里醒来。');
    return;
  }
  const w = state.walkers.find(w => w.frozen && E.distXZ(w.pos, b.pos) < 4);
  if (w) {
    if (pl.fuel <= 0) { emit(state, 'no-fuel'); return; }
    pl.fuel--;
    w.frozen = false;
    emit(state, 'walker-revived');
    addJournal(state, 'walker', '巡道工', '冻僵的巡道工站起来了：他会去点亮下一个油站。');
    return;
  }
  const stele = near.find(o => o.kind === 'stele');
  if (stele) {
    const site = stele.props && stele.props.site;
    const place = site ? (world.places || []).find(p => p.id === site) : null;
    const key = site ? String(site).split('-')[0] : '';
    const lines = STELE_LINES[key] || STELE_LINES.generic;
    const n = state.read.length % lines.length;
    addJournal(state, `stele-${stele.id}`, `${place ? place.name : '刻字钢板'}`, lines[n]);
    state.read.push(stele.id);
    emit(state, 'read');
    return;
  }
  const fuelObj = near.find(o => o.props && Number(o.props.fuel) > 0);
  if (fuelObj) {
    const can = pl.fuelMax - pl.fuel;
    if (can <= 0) { emit(state, 'fuel-full'); return; }
    const take = Math.min(can, Number(fuelObj.props.fuel) || 1);
    pl.fuel += take;
    markGone(state, fuelObj.id);
    emit(state, 'fuel');
    addJournal(state, 'first-fuel', '燃料', '燃料既是命也是货：每带一格更暖也更慢，灌进发动机才算数。');
    return;
  }
  emit(state, 'nothing');
}
function pickAction(state, world, pl) {
  const heavy = !!(pl.strike && pl.strike.heavy);
  const f = E.forward(pl.yaw);
  const cx = pl.body.pos[0] + f[0] * 2, cz = pl.body.pos[2] + f[2] * 2;
  const c = world.cell;
  const r = heavy ? 2 : 1;
  let changed = false;
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    const x = cx + dx * c, z = cz + dz * c;
    const m = E.materialAt(world, x, z);
    if (!m) continue;
    if (m === 'snow' || m === 'packed' || m === 'whiteice' || m === 'rime' || m === 'blueice') {
      const i = colIndex(world, x, z);
      if (i < 0) continue;
      const n = (state.iceHits[i] || 0) + 1;
      state.iceHits[i] = n;
      if (m === 'blueice' && n < 3) continue;
      addMelt(state, i, m === 'blueice' ? 30 * T : 60 * T);
      changed = true;
    }
  }
  for (const o of E.objectsNear(world, cx, cz, 2.6)) {
    if (isGone(state, o.id)) continue;
    if (o.kind === 'icepillar' || o.kind === 'rimepatch' || o.kind === 'icecore') { markGone(state, o.id); changed = true; }
  }
  if (changed) emit(state, 'pick-break');
}
function updateHaul(state, world, inp) {
  const pl = state.hero;
  if (!inp.held.x) {
    if (state.haulId) { state.haulId = null; emit(state, 'haul-drop'); }
    return;
  }
  if (state.haulId) {
    const o = E.objectById(world, state.haulId);
    if (!o || isGone(state, o.id) || E.distXZ(o.pos, pl.body.pos) > 8) state.haulId = null;
    return;
  }
  const o = E.objectsNear(world, pl.body.pos[0], pl.body.pos[2], 3.5).find(o => !isGone(state, o.id) && HAULABLE.has(o.kind));
  if (o) state.haulId = o.id;
}
function stepHeat(state, world) {
  const pl = state.hero;
  if (pl.down) return;
  const b = pl.body;
  const fire = fireNearPos(state, b.pos, state.cfg.fireRadius);
  let nearWarm = null;
  if (fire) nearWarm = 'fire';
  else if (state.tick % 10 === 0) {
    const furn = E.objectsNear(world, b.pos[0], b.pos[2], 5, 'furnace').find(o => state.litFurnaces[o.id]);
    if (furn) nearWarm = 'furnace';
    else if (E.objectsNear(world, b.pos[0], b.pos[2], 5, 'ventring').length) nearWarm = 'vent';
    else if (E.materialAt(world, b.pos[0], b.pos[2]) === 'ventrock') nearWarm = 'vent';
    state.warmSpot = nearWarm;
  } else nearWarm = state.warmSpot || null;
  let rate = 0;
  if (nearWarm === 'fire' || nearWarm === 'furnace') rate = state.cfg.warmthFireGain;
  else if (nearWarm === 'vent') rate = state.cfg.warmthVentGain;
  else if (state.cfg.fuelStopsDrain && pl.fuel > 0) rate = state.cfg.carryWarmPer * pl.fuel;
  else {
    let drain = state.front.active ? state.cfg.warmthBlizzard : state.cfg.warmthOutdoor;
    if (pl.prone) drain *= state.cfg.proneWarmthFactor;
    rate = -drain;
  }
  pl.warmth = E.clamp(pl.warmth + rate * E.DT, 0, 100);
  if (pl.warmth <= 0) {
    if (state.tick % T === 0) E.hurtHero(state, 1, null, { unblockable: true });
    if (state.tick % (5 * T) === 0) emit(state, 'cold');
  }
}
function stepPlayer(state, world, inp) {
  const pl = state.hero;
  const b = pl.body;
  const c = state.cfg;
  b.grav = state.tideApex ? c.tideLight : 1;
  if (pl.down) {
    E.stepHero(state, world, inp, { gone: goneSet(state) });
    pl.downT = (pl.downT || 0) + 1;
    if (pl.downT > Math.round(1.5 * T)) {
      E.reviveHero(state, pl.home);
      pl.hp = pl.maxHp;
      pl.warmth = 100;
      pl.downT = 0;
      pl.prone = false;
      pl.safe = pl.home.slice();
      state.downs++;
      emit(state, 'knockout');
    }
    return;
  }
  // the free world verbs: each press is the verb (what it finds to act on is read below)
  if (inp.pressed.y) {
    if (pl.prone) { pl.prone = false; pl.proneT = Math.round(0.4 * T); }
    else { pl.prone = true; pl.proneT = 0; }
    emit(state, 'verb:flat');
  }
  if (pl.proneT > 0) pl.proneT--;
  if (inp.pressed.b) kindle(state, world);
  if (inp.pressed.use) { emit(state, 'verb:pour'); doUse(state, world); }
  if (inp.held.x && !pl.haulHeld) emit(state, 'verb:haul');
  pl.haulHeld = !!inp.held.x;
  updateHaul(state, world, inp);
  let speedMult = 1 - c.fuelSlow * pl.fuel;
  if (pl.warmth <= 0) speedMult *= 0.6;
  if (pl.prone) speedMult *= 0.35;
  if (state.haulId) speedMult *= 0.6;
  if (speedMult < 0.2) speedMult = 0.2;
  const hasCrampons = E.countItem(state, 'crampons') > 0;
  const heroInp = { ...inp, move: inp.move.slice(), held: { ...inp.held }, pressed: { ...inp.pressed }, released: { ...inp.released } };
  if (pl.prone) {
    heroInp.a = false; heroInp.pressed.a = false;
    heroInp.atk = false; heroInp.pressed.atk = false;
  }
  const before = state.events.length;
  E.stepHero(state, world, heroInp, {
    gone: goneSet(state),
    noClimb: (x, z) => {
      const m = E.materialAt(world, x, z);
      if (m === 'steel') return true;
      if (m === 'blueice' && !hasCrampons) return true;
      return false;
    },
    speed: speedMult,
    beforeMove(hero, input, ctx) {
      if (state.front.active && !pl.prone) {
        const a = c.blizzardAccel * (state.haulId ? 1.5 : 1);
        hero.body.vel[0] += Math.sin(state.front.dir) * a * E.DT;
        hero.body.vel[2] += Math.cos(state.front.dir) * a * E.DT;
      }
    },
  });
  const did = state.events.slice(before);
  if (did.some(e => e === 'verb:attack' || e === 'verb:heavy')) {
    emit(state, 'verb:pick');
    pickAction(state, world, pl);
  }
  if (pl.prone && b.onGround && !pl.act) pl.mode = 'prone';
  if (b.onGround && state.tick % 15 === 0) {
    if (!foeNear(state, b.pos, 14)) pl.safe = b.pos.slice();
    if (state.tick % 60 === 0) {
      for (const o of E.objectsNear(world, b.pos[0], b.pos[2], 6, 'furnace')) {
        if (state.litFurnaces[o.id]) {
          const yy = E.topAt(world, o.pos[0], o.pos[2] + 2, Infinity, goneSet(state));
          pl.home = [o.pos[0], Number.isFinite(yy) ? yy : o.pos[1], o.pos[2] + 2];
        }
      }
      const lee = E.placesNear(world, b.pos[0], b.pos[2], 6).find(p => p.site === 'lee');
      if (lee) pl.home = lee.pos.slice();
    }
  }
  stepHeat(state, world);
  if (pl.hp <= 0 && !pl.down) { pl.down = true; pl.downT = 0; }
}
function stepFoesCustom(state, world) {
  const pl = state.hero;
  const fear = (foe) => {
    if (foe.kind === 'hound') {
      const f = fireNearPos(state, foe.body.pos, 7);
      if (f) return [f.pos[0], f.pos[2]];
    }
    return null;
  };
  const calm = (foe) => {
    if (pl.down) return true;
    if (foe.kind === 'hound') {
      if (fireNearPos(state, foe.body.pos, 5)) return true;
      if (pl.prone && E.distXZ(foe.body.pos, pl.body.pos) > 12) return true;
    }
    return false;
  };
  E.stepFoes(state, world, { gone: goneSet(state), near: 220, fear, calm });
  if (state.tick % 15 === 0) {
    for (const f of state.foes) {
      if (f.state === 'down') continue;
      const fire = fireNearPos(state, f.body.pos, state.cfg.fireRadius);
      if (fire) { E.damageFoe(state, f, 1, fire.pos, 0); emit(state, 'foe-burn'); }
    }
  }
}
function messageFor(state, e) {
  if (e.startsWith('hero:loot:')) {
    const id = e.slice(10);
    const it = (state.hero.bag || []).find(i => i.id === id);
    return it ? `捡到${it.name}` : '捡到东西';
  }
  return MESSAGES[e] || null;
}
function buildMessages(state) {
  if (!state.events || !state.events.length) return;
  for (const e of state.events) {
    const msg = messageFor(state, e);
    if (!msg) continue;
    const last = state.said[e] === undefined ? -99999 : state.said[e];
    if (state.tick - last < 15 * T) continue;
    state.said[e] = state.tick;
    state.currentMessages.push(msg);
  }
}

function promptFor(state, world) {
  const pl = state.hero, b = pl.body;
  const near = E.objectsNear(world, b.pos[0], b.pos[2], 4);
  const ports = near.filter(o => o.kind === 'port');
  if (ports.length) {
    const o = ports.find(p => !state.portsFilled.includes(p.id));
    if (!o) return '这个进油口已经满了';
    return pl.fuel > 0 ? 'E 灌 1 格燃料进进油口' : '需要燃料才能灌进油口';
  }
  const pump = near.find(o => o.kind === 'pump');
  if (pump) return pl.fuel >= 4 ? 'E 灌 4 格燃料进油泵' : `油泵要 4 格燃料（${pl.fuel}/4）`;
  const furn = near.find(o => o.kind === 'furnace');
  if (furn) return state.litFurnaces[furn.id] ? 'E 在炉边烤火' : (pl.fuel > 0 ? 'E 点燃炉子' : '需要燃料才能点炉子');
  const w = state.walkers.find(w => w.frozen && E.distXZ(w.pos, b.pos) < 4);
  if (w) return pl.fuel > 0 ? 'E 用手炉救醒巡道工' : '需要燃料才能救醒巡道工';
  const stele = near.find(o => o.kind === 'stele');
  if (stele) return 'E 读刻字钢板';
  const fuelObj = near.find(o => o.props && Number(o.props.fuel) > 0);
  if (fuelObj) return pl.fuel < pl.fuelMax ? 'E 取燃料' : '燃料已满';
  if (pl.prone) return 'I 起身';
  const f = E.forward(pl.yaw);
  const m = E.materialAt(world, b.pos[0] + f[0] * 2, b.pos[2] + f[2] * 2);
  if (m && (m === 'whiteice' || m === 'blueice' || m === 'rime' || m === 'packed')) return 'J 凿冰';
  const haulable = E.objectsNear(world, b.pos[0], b.pos[2], 3.5).find(o => !isGone(state, o.id) && HAULABLE.has(o.kind));
  if (haulable) return '按住 U 拖';
  if (pl.fuel > 0 && !pl.prone) return 'L 燃 1 格燃料';
  return null;
}
const PAINT = new WeakMap();
function paintOf(state) {
  const hit = PAINT.get(state);
  if (hit && hit.version === state.paintVersion) return hit;
  const cells = {};
  for (const k of Object.keys(state.melted)) cells[k] = 'melt';
  const out = { version: state.paintVersion, cells };
  PAINT.set(state, out);
  return out;
}

export function step(state, action) {
  if (state.status !== 'running') return state;
  state.events = [];
  state.currentMessages = [];
  const world = E.worldOf(state);
  const inp = E.readHeroInput(state, action);
  state.tick++;
  updateTide(state);
  updateFront(state);
  updateFires(state, world);
  updateWalkers(state, world);
  updateMoths(state, world);
  stepPlayer(state, world, inp);
  stepFoesCustom(state, world);
  E.stepShots(state, world, { gone: goneSet(state) });
  buildMessages(state);
  if (state.tick >= meta.maxTicks) { state.status = 'won'; state.endReason = '一个小时过去了'; }
  return state;
}

export function observe(state) {
  const world = E.worldOf(state);
  const pl = state.hero, b = pl.body, p = b.pos;
  const entities = [];
  for (const f of state.fires) {
    if (E.distXZ(f.pos, p) > 260) continue;
    const fl = 0.8 + 0.2 * Math.sin(state.tick / 3 + f.pos[0]);
    entities.push({ id:f.id, kind:'fire', shape:'cone', pos:f.pos.slice(), yaw:0, size:[1.6, 2.2 * fl, 1.6], color:'#ff8c1a', glow:true, hostile:false, state:'burning' });
  }
  for (const w of state.walkers) {
    if (E.distXZ(w.pos, p) > 260) continue;
    entities.push({ id:w.id, kind:'linewalker', name:'巡道工', shape:'humanoid', pos:w.pos.slice(), yaw:w.yaw, size:[0.6,1.7,0.6], color:w.frozen ? '#9fb3c8' : '#c8b48a', hostile:false, state:w.frozen ? 'frozen' : 'walk' });
  }
  for (const m of state.moths) {
    if (E.distXZ(m.pos, p) > 260) continue;
    entities.push({ id:m.id, kind:'moth', name:'热蛾', shape:'crystal', pos:m.pos.slice(), yaw:m.yaw, size:[0.7,0.4,0.7], color:'#ffe9a8', glow:true, hostile:false, state:'fly' });
  }
  if (state.tideApex) {
    for (const o of E.objectsNear(world, p[0], p[2], 80, 'cracklight')) {
      if (entities.length > 80) break;
      entities.push({ id:`tide-${o.id}`, kind:'crack', shape:'flat', pos:[o.pos[0], o.pos[1] + 0.15, o.pos[2]], yaw:0, size:[Math.max(2,o.size[0]), 0.3, Math.max(2,o.size[2])], color:'#3fe0c8', glow:true, alpha:0.75, hostile:false, state:'glow' });
    }
  }
  if (state.front.active) {
    const d = state.front.dir;
    entities.push({ id:'blizzard-wall', kind:'blizzard', name:'白毛风', shape:'flat', pos:[p[0] + Math.sin(d) * 70, p[1] + 12, p[2] + Math.cos(d) * 70], yaw:d, size:[400, 30, 2], color:'#eef4fa', alpha:0.35, hostile:false, state:'wall' });
  }
  entities.push(...E.kitEntities(state, p, 220));
  const messages = (state.currentMessages || []).slice();
  const dp = dayPart(state);
  const jt = Math.min(1, state.tick / (50 * 60 * T));
  const jsize = 8 + 22 * jt;
  const jdir = E.norm([0.35, 0.25 + 0.25 * jt, -0.7]);
  const storm = state.front.active;
  const night = dp >= 0.7;
  const place = E.placesNear(world, p[0], p[2], 8)[0];
  const biome = E.biomeAt(world, p[0], p[2]);
  const region = place ? place.name : (biome ? (BIOME_NAMES[biome] || biome) : null);
  const engine = E.objectById(world, 'engine');
  const goal = { label: state.goalDone ? '行星发动机已点火' : '把六格燃料灌进熄火的行星发动机', pos: engine ? engine.pos.slice() : null, done: state.goalDone };
  const marks = state.fires.slice(-3).map(f => ({ id:`mark-${f.id}`, label:'火光', pos:f.pos.slice() }));
  const view = E.heroView(state);
  if (pl.prone) view.mode = 'prone';
  return {
    tick: state.tick,
    tickRate: T,
    status: state.status,
    endReason: state.endReason,
    player: view,
    bag: E.bagView(state),
    resources: [
      { id:'fuel', name:'燃料', value:pl.fuel, max:pl.fuelMax },
      { id:'warmth', name:'体温', value:Math.round(pl.warmth), max:100 },
    ],
    abilities: ['kindle','pick','haul','flat','pour'],
    entities,
    objectives: [],
    goal,
    marks,
    journal: state.journal.map(j => ({ ...j })),
    prompt: promptFor(state, world),
    region,
    events: state.events.slice(),
    messages,
    gone: state.gone.slice(),
    paint: paintOf(state),
    hud: [
      { label:'时辰', value: dp < 0.05 ? '清晨' : dp < 0.5 ? '白天' : dp < 0.7 ? '黄昏' : '夜' },
      { label:'天象', value: storm ? '白毛风' : state.tideApex ? '潮汐顶点' : '冰原' },
      { label:'木星', value: `${jsize.toFixed(0)}°` },
      { label:'进油口', value: `${state.portsFilled.length}/6` },
    ],
    sky: {
      color: storm ? '#c8d4de' : night ? '#1d2a3a' : '#93a9c0',
      light: storm ? 0.55 : night ? 0.28 : 0.8,
      bodies: [
        { id:'jupiter', dir:jdir, size:jsize, color:'#d9a07a' },
        ...(night ? [{ id:'moon', dir:[-0.4,0.6,-0.5], size:3, color:'#dfe6f2' }] : []),
      ],
    },
  };
}

export function status(state) { return state.status; }
export function hashState(state) { return E.hashValue(state); }
export function unlockAll(state) {
  for (const id of Object.keys(ITEMS)) {
    if (!E.countItem(state, id)) E.giveItem(state, ITEMS[id]);
  }
  state.hero.fuel = state.hero.fuelMax;
  state.hero.warmth = 100;
  return state;
}

export const phases = [
  { id:'tide', name:'潮汐顶点', recurs:true },
  { id:'blizzard', name:'白毛风', recurs:true },
  { id:'night', name:'夜', recurs:true },
];
export function setPhase(state, id) {
  if (id === 'tide') state.tick = Math.ceil(state.tick / state.cfg.tidePeriodTicks) * state.cfg.tidePeriodTicks;
  if (id === 'blizzard') { state.front.active = true; state.front.t = state.cfg.blizzardLenTicks; state.front.dir = 0; }
  if (id === 'night') state.tick = Math.ceil(state.tick / state.cfg.dayTicks) * state.cfg.dayTicks + Math.round(state.cfg.dayTicks * 0.75);
  return state;
}

const QUIET = { hound_packs:0, borer_count:0, scav_bands:0, linewalkers:0, moth_groups:0, first_blizzard_s:9999, blizzard_every_s:99999, tide_period_s:1000, day_s:1000 };
function tinyWorld(extra = {}) {
  return {
    size:[24,24], cell:2, waterLevel:-100, quantize:0.5,
    base:{ height:1, material:'snow' },
    materials:{ snow:{color:'#e6edf5'}, packed:{color:'#b6c4d2'}, whiteice:{color:'#dbe7f0'}, blueice:{color:'#4a7fa6'}, rime:{color:'#cde8ec'}, permafrost:{color:'#6a6052'}, ashsand:{color:'#2e2a27'}, melt:{color:'#123039'}, steel:{color:'#6b6e74'}, ventrock:{color:'#4c4238'} },
    ops:[], objects:[], regions:[], spawn:[24,24],
    ...extra,
  };
}
function run(state, n, action = {}) {
  for (let i = 0; i < n; i++) step(state, typeof action === 'function' ? action(i, state) : action);
  return state;
}
function check(name, fn) {
  try {
    const detail = fn();
    return { name, pass: detail === true, detail: detail === true ? '' : String(detail) };
  } catch (e) {
    return { name, pass: false, detail: `threw: ${e.message}` };
  }
}

export const moments = [
  {
    id:'tide-leap', name:'趁潮汐升起跳上蓝冰崖', core:'tide', ticks:80,
    setup(params) {
      const w = tinyWorld({ size:[32,16], base:{ height:1, material:'snow' }, ops:[{ op:'rect', min:[22,0], max:[64,32], height:2.8, mode:'set', material:'blueice' }], spawn:[20,8] });
      const s = init({ ...params, ...QUIET }, w, 1);
      s.cfg.tidePeriodTicks = 120;
      s.cfg.tideApexTicks = 12;
      s.cfg.tideLight = 0.7;
      s.tick = 118;
      s.hero.body.pos = [20, E.topAt(E.worldOf(s), 20, 8, Infinity, goneSet(s)), 8];
      s.hero.body.vel = [0,0,0];
      s.hero.yaw = Math.PI / 2;
      return s;
    },
    input: (t) => (t >= 2 ? { a:true, move:[1,0] } : {}),
    done: (s) => s.hero.body.pos[1] > 2.6 && s.hero.body.pos[0] > 21.5,
  },
  {
    id:'heat-kindling', name:'在体温耗尽前点燃最后一格燃料', core:'heat', ticks:60,
    setup(params) {
      const s = init({ ...params, ...QUIET }, tinyWorld({ spawn:[24,24] }), 1);
      s.hero.fuel = 1;
      s.hero.warmth = 1;
      s.cfg.fuelStopsDrain = false;
      s.cfg.carryWarmPer = 0;
      s.cfg.warmthOutdoor = 2.4;
      s.cfg.warmthBlizzard = 2.4;
      s.hero.yaw = 0;
      s.front.active = false;
      s.front.t = 9999;
      return s;
    },
    input: (t) => (t >= 3 && t < 5 ? { b:true } : {}),
    done: (s) => s.hero.warmth > 5 && s.hero.hp === s.cfg.maxHp,
  },
  {
    id:'front-prone', name:'白毛风里伏下，不被吹下冰崖', core:'front', ticks:60,
    setup(params) {
      const w = tinyWorld({ size:[32,16], base:{ height:1, material:'snow' }, ops:[{ op:'rect', min:[22,0], max:[64,32], height:-10, mode:'set', material:'snow' }], spawn:[20.5,8] });
      const s = init({ ...params, ...QUIET }, w, 1);
      s.hero.body.pos = [20.5, E.topAt(E.worldOf(s), 20.5, 8, Infinity, goneSet(s)), 8];
      s.hero.body.vel = [0,0,0];
      s.hero.fuel = 1;
      s.hero.warmth = 100;
      s.front = { active:true, t:120, dir:Math.PI / 2 };
      s.cfg.blizzardAccel = 20;
      s.cfg.warmthOutdoor = 0;
      s.cfg.warmthBlizzard = 0;
      return s;
    },
    input: (t) => (t >= 2 && t < 4 ? { y:true } : {}),
    done: (s) => s.hero.body.pos[1] > 0.5 && s.hero.body.pos[0] < 22.5,
  },
];

export function selfTests() {
  return [
    check('kindle: L spends a fuel cell, lights a fire, and the fire warms', () => {
      const s = init({ ...QUIET, start_fuel:1, fuel_max:2 }, tinyWorld(), 1);
      s.hero.fuel = 1; s.hero.warmth = 30; s.hero.yaw = 0;
      run(s, 2);
      step(s, { b:true });
      const lit = s.fires.length === 1 && s.hero.fuel === 0 && s.events.includes('verb:kindle');
      const w0 = s.hero.warmth;
      s.hero.body.pos = s.fires[0].pos.slice();
      s.hero.body.pos[1] = E.topAt(E.worldOf(s), s.hero.body.pos[0], s.hero.body.pos[2], Infinity, goneSet(s));
      run(s, 30);
      return lit && s.hero.warmth > w0 ? true : `lit ${lit}, fuel ${s.hero.fuel}, warmth ${w0}->${s.hero.warmth}`;
    }),
    check('pick: a swing digs into ice and leaves a melt hole', () => {
      const w = tinyWorld({ base:{ height:1, material:'whiteice' }, spawn:[24,24] });
      const s = init(QUIET, w, 1);
      s.hero.yaw = 0; run(s, 2);
      const seen = [];
      step(s, { atk:true }); seen.push(...s.events);
      run(s, 10, (i, st) => { seen.push(...st.events); return {}; });
      const melted = Object.keys(s.melted).length > 0;
      return seen.includes('verb:pick') && melted ? true : `events ${seen.join(',')}, melted ${Object.keys(s.melted).length}`;
    }),
    check('haul: holding U hooks a barrel and slows you', () => {
      const w = tinyWorld({ objects:[{ id:'b1', kind:'barrel', pos:[24,1,26], size:[1,1.4,1], solid:true, props:{ fuel:1 } }], spawn:[24,24] });
      const s = init(QUIET, w, 1);
      run(s, 2);
      step(s, { x:true });
      const started = s.haulId === 'b1' && s.events.includes('verb:haul');
      step(s, {});
      return started && s.haulId === null ? true : `haulId ${s.haulId}, events ${s.events.join(',')}`;
    }),
    check('flat: I lies down; the cold drains much slower', () => {
      const s = init(QUIET, tinyWorld({ spawn:[24,24] }), 1);
      s.hero.fuel = 0; run(s, 3); s.hero.warmth = 50;
      run(s, 30, {});
      const lossOut = 50 - s.hero.warmth;
      const s2 = init(QUIET, tinyWorld({ spawn:[24,24] }), 1);
      s2.hero.fuel = 0; run(s2, 3);
      step(s2, { y:true });
      const engaged = s2.hero.prone === true;
      s2.hero.warmth = 50;
      run(s2, 30, {});
      const lossProne = 50 - s2.hero.warmth;
      return engaged && lossProne < lossOut * 0.8 ? true : `out ${lossOut.toFixed(2)}, prone ${lossProne.toFixed(2)}, engaged ${engaged}`;
    }),
    check('pour: E fills an engine port and spends a fuel cell', () => {
      const w = tinyWorld({ objects:[{ id:'p1', kind:'port', pos:[24,1,26], size:[2,1.2,2], solid:false, props:{ port:true } }], spawn:[24,24] });
      const s = init(QUIET, w, 1);
      s.hero.fuel = 1; run(s, 2);
      step(s, { use:true });
      return s.hero.fuel === 0 && s.portsFilled.includes('p1') && s.events.includes('verb:pour') ? true : `fuel ${s.hero.fuel}, ports ${s.portsFilled.join(',')}, events ${s.events.join(',')}`;
    }),
    check('heat: carrying fuel keeps warmth up; empty and exposed it drains', () => {
      const s = init(QUIET, tinyWorld({ spawn:[24,24] }), 1);
      s.hero.fuel = 1; s.hero.warmth = 50; s.hero.prone = false;
      run(s, 30, {});
      const kept = s.hero.warmth >= 50;
      const s2 = init(QUIET, tinyWorld({ spawn:[24,24] }), 1);
      s2.hero.fuel = 0; s2.hero.warmth = 50; s2.hero.prone = false;
      run(s2, 30, {});
      return kept && s2.hero.warmth < 50 ? true : `fuel warmth ${s.hero.warmth.toFixed(1)}, empty ${s2.hero.warmth.toFixed(1)}`;
    }),
    check('tide: during the apex a jump reaches higher than between tides', () => {
      const peak = (apex) => {
        const s = init({ ...QUIET, tide_period_s:10, tide_apex_s:2, tide_light:0.7 }, tinyWorld({ spawn:[24,24] }), 1);
        s.cfg.tidePeriodTicks = 300; s.cfg.tideApexTicks = 60;
        s.tick = apex ? 0 : 150;
        s.hero.body.pos = [24, E.topAt(E.worldOf(s), 24, 24, Infinity, goneSet(s)), 24];
        s.hero.body.vel = [0,0,0];
        run(s, 2);
        let maxY = -1e9;
        run(s, 40, (i, st) => { maxY = Math.max(maxY, st.hero.body.pos[1]); return i === 0 ? { a:true } : {}; });
        return maxY;
      };
      const a = peak(true), b = peak(false);
      return a > b + 0.25 ? true : `apex peak ${a.toFixed(2)}, normal ${b.toFixed(2)}`;
    }),
    check('front: the white wind pushes you; lying flat stops it', () => {
      const w = tinyWorld({ spawn:[24,24] });
      const s = init({ ...QUIET, blizzard_wind_accel:20 }, w, 1);
      s.hero.fuel = 1; s.hero.warmth = 100;
      s.front = { active:true, t:120, dir:Math.PI / 2 };
      const x0 = s.hero.body.pos[0];
      run(s, 30, {});
      const pushed = s.hero.body.pos[0] - x0;
      const s2 = init({ ...QUIET, blizzard_wind_accel:20 }, w, 1);
      s2.hero.fuel = 1; s2.hero.warmth = 100; s2.hero.prone = true;
      s2.front = { active:true, t:120, dir:Math.PI / 2 };
      const x1 = s2.hero.body.pos[0];
      run(s2, 30, {});
      const pronePush = s2.hero.body.pos[0] - x1;
      return pushed > 0.5 && pronePush < 0.2 ? true : `pushed ${pushed.toFixed(2)}, prone ${pronePush.toFixed(2)}`;
    }),
    check('a hound winds up before it bites; a fire keeps it off', () => {
      const s = init(QUIET, tinyWorld({ spawn:[24,24] }), 1);
      s.hero.yaw = 0;
      E.addFoe(s, { ...HOUND, drops:[{ item:ITEMS.pelt, chance:1 }] }, [24,1,30], 'h1');
      let windup = -1, hurt = -1;
      run(s, 120, (i, st) => {
        const stt = (st.foes[0] && st.foes[0].state) || '';
        if (windup < 0 && /windup|charge|aim|warn|tele/.test(stt)) windup = i;
        if (hurt < 0 && st.hero.hp < st.cfg.maxHp) hurt = i;
        return {};
      });
      const telegraph = windup >= 0 && hurt > windup + 4;
      const s2 = init(QUIET, tinyWorld({ spawn:[24,24] }), 1);
      s2.hero.yaw = 0; s2.hero.fuel = 1; s2.hero.warmth = 100;
      E.addFoe(s2, { ...HOUND, drops:[] }, [24,1,30], 'h1');
      step(s2, { b:true });
      run(s2, 120, {});
      const safe = s2.hero.hp === s2.cfg.maxHp;
      return telegraph && safe ? true : `windup ${windup}, hurt ${hurt}, hp ${s2.hero.hp}`;
    }),
    check('world event: the first white wind arrives on time', () => {
      const s = init({ ...QUIET, first_blizzard_s:0.1, blizzard_len_s:1, blizzard_every_s:999 }, tinyWorld(), 1);
      let seen = false;
      run(s, 60, (i, st) => { if (st.events.includes('blizzard')) seen = true; return {}; });
      return seen && s.blizzardCount >= 1 ? true : `seen ${seen}, count ${s.blizzardCount}`;
    }),
    check('find: a carved plate writes the journal and loose gear is picked up', () => {
      const w = tinyWorld({ objects:[{ id:'st1', kind:'stele', pos:[24,1,26], size:[1,1.8,0.3], solid:true, props:{ read:true } }], spawn:[24,24] });
      const s = init(QUIET, w, 1);
      run(s, 2);
      step(s, { use:true });
      const read = s.journal.some(j => j.id === 'stele-st1');
      E.dropLoot(s, ITEMS.crowbar, [24,1,24]);
      run(s, 2);
      return read && E.countItem(s, 'crowbar') === 1 ? true : `read ${read}, crowbar ${E.countItem(s,'crowbar')}`;
    }),
    check('fight: a scav winds up, falls to the mattock, and drops its crowbar', () => {
      const s = init(QUIET, tinyWorld({ spawn:[24,24] }), 1);
      s.hero.yaw = 0;
      E.addFoe(s, { ...SCAV_SKIRM, drops:[{ item:ITEMS.crowbar, chance:1 }] }, [24,1,26], 'r1');
      let windup = -1, hurt = -1;
      run(s, 90, (i, st) => {
        const stt = (st.foes[0] && st.foes[0].state) || '';
        if (windup < 0 && /windup|charge|aim|warn|tele/.test(stt)) windup = i;
        if (hurt < 0 && st.hero.hp < st.cfg.maxHp) hurt = i;
        return {};
      });
      const telegraph = windup >= 0 && hurt > windup + 4;
      const s2 = init(QUIET, tinyWorld({ spawn:[24,24] }), 1);
      s2.hero.yaw = 0;
      E.addFoe(s2, { ...SCAV_SKIRM, hp:2, dmg:0.5, drops:[{ item:ITEMS.crowbar, chance:1 }] }, [24,1,26], 'r1');
      run(s2, 150, (i, st) => ({ atk:i % 14 < 2, move: st.foes[0].state === 'down' && st.loot.length ? [st.loot[0].pos[0] - st.hero.body.pos[0], st.loot[0].pos[2] - st.hero.body.pos[2]] : [0,0] }));
      const down = s2.foes[0].state === 'down';
      return telegraph && down && E.countItem(s2, 'crowbar') === 1 ? true : `windup ${windup}, hurt ${hurt}, down ${down}, crowbar ${E.countItem(s2,'crowbar')}`;
    }),
    check('core meets fight: fire burns a foe standing in it', () => {
      const s = init({ ...QUIET, start_fuel:1 }, tinyWorld({ spawn:[24,24] }), 1);
      const f = E.addFoe(s, { ...HOUND, hp:5, dmg:0, notice:0, roam:0, speed:0 }, [24,1,28], 'h1');
      s.fires.push({ id:'testfire', pos:[24,1,28], until:s.tick + 60 * T, radius:4 });
      run(s, 20);
      return f.hp < f.maxHp ? true : `hp ${f.hp}/${f.maxHp}`;
    }),
    check('food: key 2 eats a fatbrick and heals', () => {
      const s = init(QUIET, tinyWorld({ spawn:[24,24] }), 1);
      s.hero.hp = 2;
      const before = E.countItem(s, 'fatbrick');
      step(s, { slot:2 });
      return s.hero.hp > 2 && E.countItem(s, 'fatbrick') === before - 1 ? true : `hp ${s.hero.hp}, count ${E.countItem(s,'fatbrick')}`;
    }),
    check('cheap failure: freezing down wakes you warm at home with your fuel', () => {
      const s = init({ ...QUIET, max_hp:2 }, tinyWorld({ spawn:[24,24] }), 1);
      s.hero.hp = 1; s.hero.warmth = 0; s.hero.fuel = 2;
      s.cfg.fuelStopsDrain = false; s.cfg.carryWarmPer = 0;
      s.hero.home = [10,1,10]; s.hero.safe = [10,1,10];
      run(s, 150);
      return s.hero.warmth > 90 && s.hero.hp === s.cfg.maxHp && s.downs >= 1 && E.distXZ(s.hero.body.pos, [10,1,10]) < 5 ? true : `warmth ${s.hero.warmth}, hp ${s.hero.hp}, downs ${s.downs}, at ${s.hero.body.pos.map(v => v.toFixed(1))}`;
    }),
    check('goal: filling the sixth port lights the engine', () => {
      const objs = [];
      for (let i = 0; i < 6; i++) objs.push({ id:`p${i+1}`, kind:'port', pos:[24 + (i % 3) * 1.5, 1, 26 + Math.floor(i / 3) * 1.5], size:[1,1,1], solid:false, props:{ port:true } });
      const s = init(QUIET, tinyWorld({ objects:objs, spawn:[24,24] }), 1);
      s.portsFilled = ['p1','p2','p3','p4','p5'];
      s.hero.fuel = 1;
      s.hero.body.pos = [27, 1, 27.5];
      run(s, 2);
      step(s, { use:true });
      return s.goalDone && s.events.includes('goal') ? true : `goal ${s.goalDone}, ports ${s.portsFilled.length}`;
    }),
  ];
}
