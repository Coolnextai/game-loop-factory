import * as E from './engine/index.js';

export const meta = { id: 'ice-tide-heat', contract: 'openworld/1', engine: '0.3.0', tickRate: E.TICK_RATE, verbs: ['skid', 'chip', 'vent', 'tap'], controls: { a: '滑 / 小跳', b: '凿', x: '放热', y: '接管 / 读 / 取' }, maxTicks: E.TICK_RATE * 60 * 60 };

export const phases = [{ id: 'tide', name: '冰潮', recurs: true }, { id: 'whiteout', name: '白毛风', recurs: true }, { id: 'jupiter', name: '木星近点', recurs: true }];

export function setPhase(state, id) {
  if (id === 'tide') state.tide.next = state.tick + 1;
  if (id === 'whiteout') { state.weather.mode = 'warn'; state.weather.next = state.tick + 1; }
  if (id === 'jupiter') state.jupiter.level = Math.min(5, state.jupiter.level + 1);
  return state;
}

const T = E.TICK_RATE;
const DT = E.DT;
const NEAR = 240;
const num = (p, k, d) => (Number.isFinite(p && p[k]) ? p[k] : d);
const BIOME_NAMES = { plain: '白毛原', sea: '蓝冰海', ridge: '管塔岭', wood: '冻林', apron: '发动机脚' };
const RULES = [
  '热是货物，也是工具：放热化路和驱兽，都会让终点少一分热。',
  '冰潮每九十五秒把冰面撕开，缝里涌出温盐水；合拢时还留在里面的一切会被夹住。',
  '蓝冰极滑，风会推着你走；雪慢，但挡风。',
  '蒸汽会推开没固定的东西，也会把你的热信号送到一百二十米外。',
  '化开的雪泥在无风处二十秒、大风里十秒又冻成蓝冰：先浇坡，再踩着它上去。',
];

function colIndex(world, x, z) {
  const cx = Math.floor(x / world.cell);
  const cz = Math.floor(z / world.cell);
  if (cx < 0 || cz < 0 || cx >= world.W || cz >= world.D) return -1;
  return cz * world.W + cx;
}

function colXZ(world, i) {
  return [((i % world.W) + 0.5) * world.cell, (Math.floor(i / world.W) + 0.5) * world.cell];
}

function groundMat(state, world, x, z) {
  const i = colIndex(world, x, z);
  if (i < 0) return null;
  return state.paint[i] || E.materialAt(world, x, z);
}

function setPaint(state, i, mat) {
  if (i < 0) return;
  if (!(i in state.paint)) {
    if ((state.paintCount || 0) >= 12000) return;
    state.paintCount = (state.paintCount || 0) + 1;
  }
  if (state.paint[i] !== mat) { state.paint[i] = mat; state.paintVersion++; }
}

const GONE = new WeakMap();
function goneSet(state) {
  let c = GONE.get(state);
  if (!c || c.ver !== state.goneVer) { c = { ver: state.goneVer, set: new Set(state.gone) }; GONE.set(state, c); }
  return c.set;
}
function isGone(state, id) { return goneSet(state).has(id); }
function markGone(state, id) {
  const s = goneSet(state);
  if (s.has(id)) return false;
  state.gone.push(id);
  s.add(id);
  state.goneVer++;
  return true;
}
function emit(state, e) { state.events.push(e); }
function addJournal(state, id, title, text) {
  if (state.journal.some((j) => j.id === id)) return false;
  state.journal.push({ id, title, text });
  return true;
}
function first(state, key, title, text) {
  if (state.firsts.includes(key)) return false;
  state.firsts.push(key);
  addJournal(state, 'first-' + key, title, text);
  emit(state, 'journal:' + key);
  return true;
}
function windVector(state) {
  const w = state.wind || { dir: 0, strength: 0 };
  return [Math.sin(w.dir) * w.strength, Math.cos(w.dir) * w.strength];
}
function whiteout(state) { return state.weather.mode === 'whiteout'; }
function isNight(state) {
  const dp = (state.tick % state.cfg.dayTicks) / state.cfg.dayTicks;
  return dp > 0.68 || dp < 0.05;
}

function crackDist(c, x, z) {
  const sx = Math.sin(c.dir), sz = Math.cos(c.dir);
  const dx = x - c.x, dz = z - c.z;
  const al = E.clamp(dx * sx + dz * sz, -c.len / 2, c.len / 2);
  const cx = c.x + sx * al, cz = c.z + sz * al;
  return Math.hypot(x - cx, z - cz);
}

function crackInfo(c, x, z) {
  const sx = Math.sin(c.dir), sz = Math.cos(c.dir);
  const dx = x - c.x, dz = z - c.z;
  const along = dx * sx + dz * sz;
  const side = dx * Math.cos(c.dir) - dz * Math.sin(c.dir);
  return { along, side, inside: Math.abs(along) <= c.len / 2 && Math.abs(side) < c.width / 2 };
}

function pushFromCrack(c, body) {
  const info = crackInfo(c, body.pos[0], body.pos[2]);
  const sx = Math.sin(c.dir), sz = Math.cos(c.dir);
  const sign = info.side >= 0 ? 1 : -1;
  const target = c.width / 2 + 0.8;
  const al = E.clamp(info.along, -c.len / 2, c.len / 2);
  body.pos[0] = c.x + sx * al + Math.cos(c.dir) * sign * target;
  body.pos[2] = c.z + sz * al - Math.sin(c.dir) * sign * target;
  body.vel[0] = 0;
  body.vel[2] = 0;
  body.vel[1] = Math.max(body.vel[1], 2);
}

function nearestCrack(state, p, r) {
  let best = null, bd = r;
  for (const c of state.cracks) {
    if (state.tick >= c.closedAt) continue;
    const d = crackDist(c, p[0], p[2]);
    if (d < bd) { bd = d; best = c; }
  }
  return best ? { c: best, d: bd } : null;
}

// never wake up inside a crack: step sideways out of every crack that contains the point
function outOfCracks(state, x, z) {
  let ax = x, az = z;
  for (let k = 0; k < 4; k++) {
    let moved = false;
    for (const c of state.cracks) {
      if (state.tick >= c.closedAt) continue;
      const info = crackInfo(c, ax, az);
      if (!info.inside) continue;
      const sx = Math.sin(c.dir), sz = Math.cos(c.dir);
      const sign = info.side >= 0 ? 1 : -1;
      const al = E.clamp(info.along, -c.len / 2, c.len / 2);
      const off = c.width / 2 + 2.5;
      ax = c.x + sx * al + Math.cos(c.dir) * sign * off;
      az = c.z + sz * al - Math.sin(c.dir) * sign * off;
      moved = true;
    }
    if (!moved) break;
  }
  return [ax, az];
}

function chooseSpot(state, world, biomes, near, radius, minD) {
  const sp = world.spawn;
  for (let k = 0; k < 40; k++) {
    let x, z;
    if (near) { x = near[0] + (E.rand(state) * 2 - 1) * radius; z = near[1] + (E.rand(state) * 2 - 1) * radius; }
    else { x = 20 + E.rand(state) * (world.sizeM[0] - 40); z = 20 + E.rand(state) * (world.sizeM[1] - 40); }
    if (biomes && world.biomeIds && world.biomeIds.length) {
      const b = E.biomeAt(world, x, z);
      if (!b || !biomes.includes(b)) continue;
    }
    const h = E.columnHeight(world, x, z);
    if (!(h > world.waterLevel + 0.2) || h > 1e3) continue;
    if (minD > 0 && sp && sp.length >= 3 && E.distXZ([x, 0, z], [sp[0], 0, sp[2]]) < minD) continue;
    return [x, z];
  }
  return null;
}

function makeHerd(state, world, idx) {
  const at = chooseSpot(state, world, ['plain', 'sea'], null, 0, 70) || chooseSpot(state, world, null, null, 0, 40);
  if (!at) return;
  const n = 8 + E.randInt(state, 5);
  const members = [];
  for (let k = 0; k < n; k++) {
    const off = [(E.rand(state) * 2 - 1) * 6, (E.rand(state) * 2 - 1) * 6];
    const x = at[0] + off[0], z = at[1] + off[1];
    members.push({ id: 'herd' + (idx + 1) + '-' + (k + 1), off, body: E.makeBody({ pos: [x, E.topAt(world, x, z), z], r: 0.7, h: 1.4, mass: 4, step: 0.6 }), yaw: 0 });
  }
  state.herds.push({ id: 'herd' + (idx + 1), home: at.slice(), center: at.slice(), goal: at.slice(), flee: 0, fleeDir: [1, 0], circle: 0, members });
}

function makePack(state, world, idx) {
  const at = chooseSpot(state, world, ['plain', 'wood', 'ridge', 'sea'], null, 0, 80);
  if (!at) return;
  const n = 3 + E.randInt(state, 2);
  for (let k = 0; k < n; k++) {
    const x = at[0] + (E.rand(state) * 2 - 1) * 5, z = at[1] + (E.rand(state) * 2 - 1) * 5;
    state.hounds.push({ id: 'hound' + (idx + 1) + '-' + (k + 1), pack: idx, home: at.slice(), body: E.makeBody({ pos: [x, E.topAt(world, x, z), z], r: 0.45, h: 0.9, step: 0.6 }), yaw: 0, state: 'roam', t: 0, goal: at.slice(), hits: 0, stun: 0, lunge: [0, 0] });
  }
}

function makeTeam(state, world, idx) {
  const at = chooseSpot(state, world, ['ridge', 'apron', 'wood'], null, 0, 90);
  if (!at) return;
  const n = 2 + E.randInt(state, 2);
  for (let k = 0; k < n; k++) {
    const x = at[0] + (E.rand(state) * 2 - 1) * 6, z = at[1] + (E.rand(state) * 2 - 1) * 6;
    state.scavengers.push({ id: 'scav' + (idx + 1) + '-' + (k + 1), team: idx, home: at.slice(), body: E.makeBody({ pos: [x, E.topAt(world, x, z), z], r: 0.4, h: 1.7, step: 0.6 }), yaw: 0, state: 'roam', t: 0, goal: at.slice(), hostileUntil: 0, stun: 0, lunge: [0, 0] });
  }
}

function spawnLife(state, world) {
  const c = state.cfg;
  for (let i = 0; i < c.herdGroups; i++) makeHerd(state, world, i);
  for (let i = 0; i < c.houndPacks; i++) makePack(state, world, i);
  for (let i = 0; i < c.scavTeams; i++) makeTeam(state, world, i);
}

export function init(params, spec, seed) {
  const world = E.loadWorld(spec);
  const cfg = {
    playerSpeed: num(params, 'player_speed', 5.5),
    snowSpeed: num(params, 'snow_speed', 3.2),
    skidSpeed: num(params, 'skid_speed', 12),
    skidAccel: num(params, 'skid_accel', 3),
    jumpHeight: num(params, 'jump_height', 0.6),
    fuelMax: num(params, 'fuel_max', 20),
    bodyMax: num(params, 'body_max', 100),
    ventFuel: num(params, 'vent_fuel_rate', 0.6),
    ventWarm: num(params, 'vent_body_gain', 6),
    exposureLoss: num(params, 'exposure_loss', 0.35),
    leakBase: num(params, 'wind_fuel_leak_base', 0.04),
    leakPer: num(params, 'wind_fuel_leak_per', 0.02),
    tidePeriod: Math.round(num(params, 'tide_period_s', 95) * T),
    tideFirst: Math.round(num(params, 'tide_first_s', 40) * T),
    tideOpenS: num(params, 'tide_open_s', 35),
    whiteoutEvery: Math.round(num(params, 'whiteout_every_s', 240) * T),
    whiteoutFirst: Math.round(num(params, 'whiteout_first_s', 180) * T),
    whiteoutLen: Math.round(num(params, 'whiteout_len_s', 50) * T),
    houndPacks: Math.round(num(params, 'hound_packs', 9)),
    herdGroups: Math.round(num(params, 'herd_groups', 7)),
    scavTeams: Math.round(num(params, 'scavenger_teams', 5)),
    houndTelegraph: Math.round(num(params, 'hound_telegraph_s', 0.8) * T),
    houndNotice: 18,
    houndDamage: 12,
    scavDamage: 10,
    scavTelegraph: Math.round(0.7 * T),
    sledSpeed: 18,
    ventMove: 1.5,
    packedSpeed: 8,
    slushSpeed: 2,
    iceFriction: 0.6,
    slushNoWindS: 20,
    slushWindS: 10,
    maxMelt: 300,
    bridgeFuel: 3,
    bridgeSeconds: 40,
    wellRate: 1,
    portRate: 2,
    valveAmount: 20,
    valveCool: 60 * T,
    respawnBody: 50,
    respawnInvuln: 4,
    hitInvuln: 1.8,
    dayTicks: Math.round(480 * T),
    jupiterTicks: Math.round(num(params, 'jupiter_s', 600) * T),
    breathTicks: Math.round(num(params, 'engine_breath_s', 180) * T),
    migrateTicks: Math.round(num(params, 'migration_s', 360) * T),
  };
  let spawn = world.spawn && world.spawn.length >= 3 ? world.spawn.slice() : [world.sizeM[0] / 2, 0, world.sizeM[1] / 2];
  if (spawn.length < 3 || !Number.isFinite(spawn[1])) spawn = [spawn[0], E.topAt(world, spawn[0], spawn[spawn.length - 1] || spawn[1] || world.sizeM[1] / 2), spawn[spawn.length - 1] || spawn[1] || world.sizeM[1] / 2];
  const rng = E.seedRng(seed);
  const state = {
    worldId: world.id, rng, tick: 0, cfg, status: 'running', endReason: null,
    events: [], messages: [], msgAt: {},
    player: {
      body: E.makeBody({ pos: spawn, r: 0.4, h: 1.7, step: 0.6 }), yaw: Math.PI, mode: 'walk',
      hp: cfg.bodyMax, maxHp: cfg.bodyMax, fuel: cfg.fuelMax, fuelMax: cfg.fuelMax,
      invuln: 0, stun: 0, warm: 0, respawns: 0, still: 0, heatUntil: 0, steamUntil: 0,
      finds: { sled: false, tank: false, meltHead: false, ledger: false },
      mounted: false, sledId: null, safe: spawn.slice(), home: spawn.slice(), lastHurt: -999,
    },
    paint: {}, paintCount: 0, paintVersion: 0, slush: {}, iceHits: {},
    cracks: [], tide: { next: cfg.tideFirst, count: 0 },
    wind: { dir: 0, strength: 6 }, windDir: 0,
    weather: { mode: 'calm', next: cfg.whiteoutFirst, until: 0 },
    jupiter: { level: 0, next: cfg.jupiterTicks }, breathNext: cfg.breathTicks, migrateNext: cfg.migrateTicks,
    breathVisual: null, stolenMark: null, gone: [], goneVer: 0,
    herds: [], hounds: [], scavengers: [],
    journal: [], firsts: [], foundPlaces: {}, biomesSeen: {}, used: {},
    cacheFuel: {}, cacheIds: [], ports: [], engineId: null, goal: { done: false },
  };
  const engines = E.objectsOfKind(world, 'engine');
  state.engineId = engines.length ? engines[0].id : null;
  const ports = E.objectsOfKind(world, 'feedPort');
  state.ports = ports.slice(0, 3).map((o) => ({ id: o.id, capacity: Number(o.props && o.props.capacity) || 20, delivered: 0 }));
  const caches = E.objectsOfKind(world, 'cache');
  for (const o of caches) { state.cacheIds.push(o.id); state.cacheFuel[o.id] = Number(o.props && o.props.fuel) || 0; }
  state.player.safe = spawn.slice();
  state.player.home = spawn.slice();
  spawnLife(state, world);
  return state;
}

function portState(state, id) {
  for (const p of state.ports) if (p.id === id) return p;
  return null;
}

function objectType(o) {
  const pr = o.props || {};
  if (pr.port) return 'port';
  if (pr.tap === 'well' || o.kind === 'well') return 'well';
  if (pr.tap === 'valve' || pr.valve || o.kind === 'valve') return 'valve';
  if (pr.read === 'rule' || o.kind === 'icePillar') return 'read';
  if (pr.sled) return 'sled';
  if (pr.tank) return 'tank';
  if (pr.meltHead) return 'melt';
  if (pr.station || o.kind === 'hut') return 'station';
  if (pr.fuel || o.kind === 'cache') return 'cache';
  return null;
}

function interactionAt(state, world, b) {
  const p = b.pos;
  for (const o of E.objectsNear(world, p[0], p[2], 4)) {
    if (isGone(state, o.id)) continue;
    if (Math.abs(o.pos[1] - p[1]) > 3.5) continue;
    if (o.props && o.props.port) {
      const ps = portState(state, o.id);
      if (ps && ps.delivered < ps.capacity && E.distXZ(o.pos, p) < 3.6) return { type: 'port', obj: o, port: ps };
    }
  }
  const cr = nearestCrack(state, p, 8);
  if (cr && state.tick < cr.c.closeAt && cr.d < cr.c.width / 2 + 2.8) return { type: 'crack', crack: cr.c, dist: cr.d };
  let best = null, bd = 4;
  for (const o of E.objectsNear(world, p[0], p[2], 4)) {
    if (isGone(state, o.id)) continue;
    if (Math.abs(o.pos[1] - p[1]) > 3.5) continue;
    const t = objectType(o);
    if (!t) continue;
    const d = E.distXZ(o.pos, p);
    if (d < bd) { bd = d; best = { type: t, obj: o, dist: d }; }
  }
  return best;
}

function takeCache(state, o, kind) {
  const pl = state.player;
  if (kind === 'tank' && !pl.finds.tank) {
    pl.finds.tank = true;
    pl.fuelMax = state.cfg.fuelMax + 10;
    addJournal(state, 'find-tank', '复式热罐', '燃料上限 20→30，风漏少三成。');
    emit(state, 'find-tank');
  }
  if (kind === 'melt' && !pl.finds.meltHead) {
    pl.finds.meltHead = true;
    addJournal(state, 'find-melt', '熔头管', '放热可以切开蓝冰封盖，也能从任何蓝冰里取一点热。');
    emit(state, 'find-melt');
  }
  let left = state.cacheFuel[o.id];
  if (left === undefined) left = Number(o.props && o.props.fuel) || 0;
  const room = pl.fuelMax - pl.fuel;
  const add = Math.min(left, Math.max(0, room));
  pl.fuel += add;
  left -= add;
  state.cacheFuel[o.id] = left;
  emit(state, 'cache');
  if (left <= 0.01) { delete state.cacheFuel[o.id]; markGone(state, o.id); }
  else { markGone(state, o.id); state.cacheIds = state.cacheIds.filter((id) => id !== o.id); state.stolenMark = { pos: o.pos.slice(), until: state.tick + 60 * T }; }
}

function angerScavengers(state, pos) {
  let best = null, bd = 300;
  for (const s of state.scavengers) {
    const d = E.distXZ(s.body.pos, pos);
    if (d < bd) { bd = d; best = s; }
  }
  if (best) {
    for (const s of state.scavengers) if (s.team === best.team) s.hostileUntil = state.tick + 60 * T;
    emit(state, 'scav-anger');
  }
}

function handleTapPress(state, world) {
  const pl = state.player;
  const it = interactionAt(state, world, pl.body);
  if (!it) { emit(state, 'tap-nothing'); return; }
  if (it.type === 'port' || it.type === 'well') return;
  if (it.type === 'crack') {
    if (pl.fuel >= state.cfg.bridgeFuel) {
      pl.fuel -= state.cfg.bridgeFuel;
      it.crack.bridgeUntil = state.tick + Math.round(state.cfg.bridgeSeconds * T);
      emit(state, 'bridge');
      first(state, 'bridge', '冻桥', '把三单位温热盐水浇进缝口，水冻成一条能走四十秒的蓝冰桥。');
    } else emit(state, 'no-fuel');
    return;
  }
  const o = it.obj;
  if (!o) return;
  if (it.type === 'valve') {
    const last = state.used[o.id] || -99999;
    if (state.tick - last < state.cfg.valveCool) { emit(state, 'valve-empty'); return; }
    state.used[o.id] = state.tick;
    pl.fuel = Math.min(pl.fuelMax, pl.fuel + state.cfg.valveAmount);
    emit(state, 'valve');
    addJournal(state, 'valve', '热管阀', '热管阀里还存着一口热：一次二十单位，等一分钟再来。');
    return;
  }
  if (it.type === 'cache' || it.type === 'tank' || it.type === 'melt') {
    takeCache(state, o, it.type);
    if (it.type !== 'tank' && it.type !== 'melt') angerScavengers(state, o.pos);
    return;
  }
  if (it.type === 'read') {
    const idx = state.journal.length % RULES.length;
    addJournal(state, 'rule-' + o.id, '冰刻柱', RULES[idx]);
    addJournal(state, 'ledger', '送热值班簿', '冰刻柱和值班簿把世界的规矩刻在这里。');
    emit(state, 'read');
    return;
  }
  if (it.type === 'station') {
    const last = state.used[o.id] || -99999;
    pl.home = [o.pos[0], E.topAt(world, o.pos[0], o.pos[2]) + 0.2, o.pos[2]];
    if (state.tick - last > 60 * T) { state.used[o.id] = state.tick; pl.fuel = Math.min(pl.fuelMax, pl.fuel + 10); emit(state, 'station'); }
    addJournal(state, 'ledger', '送热值班簿', '送热站是歇脚和补热的地方，也是倒下后最早醒来的地方。');
    emit(state, 'read');
    return;
  }
  if (it.type === 'sled') {
    pl.finds.sled = true;
    if (pl.mounted) { pl.mounted = false; emit(state, 'dismount'); }
    else { pl.mounted = true; pl.sledId = o.id; emit(state, 'mount'); }
    addJournal(state, 'find-sled', '风帆橇', '上橇后不能凿和接管，但风会把你推得很快。');
    return;
  }
}

function handleTapHold(state, world, inp) {
  if (!inp.held.y || state.player.mounted) return;
  const it = interactionAt(state, world, state.player.body);
  if (!it) return;
  const pl = state.player;
  if (it.type === 'port') {
    const ps = it.port;
    if (ps.delivered < ps.capacity && pl.fuel > 0) {
      const d = Math.min(pl.fuel, Math.min(state.cfg.portRate * DT, ps.capacity - ps.delivered));
      pl.fuel -= d;
      ps.delivered += d;
      if (ps.delivered >= ps.capacity - 0.01) { ps.delivered = ps.capacity; emit(state, 'port-full'); first(state, 'port', '进料口', '一管热送进去了。三个进料口都要二十单位。'); }
      checkGoal(state);
    } else if (pl.fuel <= 0 && state.tick % 30 === 0) emit(state, 'no-fuel');
  } else if (it.type === 'well') {
    const add = Math.min(state.cfg.wellRate * DT, pl.fuelMax - pl.fuel);
    if (add > 0) pl.fuel += add;
  }
}

function checkGoal(state) {
  if (state.goal.done || !state.ports.length) return;
  if (state.ports.every((p) => p.delivered >= p.capacity - 0.01)) {
    state.goal.done = true;
    addJournal(state, 'goal', '七号发动机', '六十单位温热盐水都进了三个进料口。锥体还没有点火，但它不再那么冷了。');
    emit(state, 'goal');
  }
}

function meltAt(state, world, p, radius) {
  const c = world.cell;
  const r = Math.ceil(radius / c);
  const cx = Math.floor(p[0] / c), cz = Math.floor(p[2] / c);
  let changed = false;
  const active = Object.keys(state.slush).length;
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (dx * dx + dz * dz > r * r) continue;
    const i = (cz + dz) * world.W + (cx + dx);
    if (i < 0 || i >= world.W * world.D) continue;
    const x = (cx + dx + 0.5) * c, z = (cz + dz + 0.5) * c;
    const mat = state.paint[i] || E.materialAt(world, x, z);
    if (!mat || mat === 'rock' || mat === 'steel' || mat === 'brine') continue;
    if (mat === 'blue-ice' && !state.player.finds.meltHead) continue;
    if (active >= state.cfg.maxMelt && state.paint[i] !== 'slush') continue;
    if (state.paint[i] !== 'slush') { state.paint[i] = 'slush'; changed = true; }
    state.slush[i] = state.tick + Math.round((state.wind.strength > 10 ? state.cfg.slushWindS : state.cfg.slushNoWindS) * T);
  }
  if (changed) state.paintVersion++;
}

function steamPush(state, world, p) {
  let pushed = false;
  for (const h of state.hounds) {
    if (E.distXZ(h.body.pos, p) < 3.6 && Math.abs(h.body.pos[1] - p[1]) < 3) {
      const dx = h.body.pos[0] - p[0], dz = h.body.pos[2] - p[2], l = Math.hypot(dx, dz) || 1;
      h.body.vel[0] += dx / l * 6; h.body.vel[2] += dz / l * 6;
      h.stun = Math.round(0.7 * T); h.state = 'flee'; h.t = 2 * T;
      pushed = true;
    }
  }
  for (const s of state.scavengers) {
    if (E.distXZ(s.body.pos, p) < 3.6 && Math.abs(s.body.pos[1] - p[1]) < 3) {
      const dx = s.body.pos[0] - p[0], dz = s.body.pos[2] - p[2], l = Math.hypot(dx, dz) || 1;
      s.body.vel[0] += dx / l * 6; s.body.vel[2] += dz / l * 6;
      s.stun = Math.round(0.7 * T); s.state = 'flee'; s.t = 2 * T;
      pushed = true;
    }
  }
  for (const h of state.herds) {
    const cp = [h.center[0], 0, h.center[1]];
    if (E.distXZ(cp, p) < 6) {
      const dx = cp[0] - p[0], dz = cp[2] - p[2], l = Math.hypot(dx, dz) || 1;
      h.flee = 3 * T; h.fleeDir = [dx / l, dz / l];
      pushed = true;
    }
  }
  if (pushed && state.tick % 20 === 0) {
    emit(state, 'steam-push');
    first(state, 'steam', '蒸汽', '蒸汽推开没固定的东西，也把你的热信号推得很远。');
  }
}

function chipAt(state, world, b) {
  const pl = state.player;
  const f = E.forward(pl.yaw);
  const x = b.pos[0] + f[0] * 1.4, z = b.pos[2] + f[2] * 1.4;
  for (const h of state.hounds) {
    if (E.distXZ(h.body.pos, b.pos) < 1.8 && Math.abs(h.body.pos[1] - b.pos[1]) < 2) {
      h.hits = (h.hits || 0) + 1;
      h.stun = Math.round(1.2 * T);
      h.state = 'stun';
      h.t = Math.round(1.2 * T);
      emit(state, 'chip-hit');
      if (h.hits >= 3) { h.state = 'flee'; h.t = 5 * T; }
      return;
    }
  }
  for (const o of E.objectsNear(world, x, z, 1.7)) {
    if (isGone(state, o.id)) continue;
    if (o.kind === 'icePillar') { markGone(state, o.id); emit(state, 'chip-break'); return; }
  }
  const i = colIndex(world, x, z);
  if (i < 0) return;
  const mat = state.paint[i] || E.materialAt(world, x, z);
  if (mat === 'white-ice' || mat === 'frost' || mat === 'blue-ice' || mat === 'slush') {
    const hits = (state.iceHits[i] || 0) + 1;
    state.iceHits[i] = hits;
    if (hits >= 3) { state.iceHits[i] = 0; setPaint(state, i, 'slush'); state.slush[i] = state.tick + Math.round(15 * T); emit(state, 'chip-break'); }
    else emit(state, 'chip');
    return;
  }
  if (b.hitWall && b.onGround) b.vel[1] = Math.max(b.vel[1], 4);
  if (nearestCrack(state, b.pos, 8)) emit(state, 'chip-ping');
}

function hurtPlayer(state, world, amount, from, why) {
  const pl = state.player;
  if (pl.invuln > 0) return false;
  if (state.tick - pl.lastHurt < Math.round(0.5 * T)) return false;
  pl.hp = Math.max(0, pl.hp - amount);
  pl.invuln = Math.round(state.cfg.hitInvuln * T);
  pl.lastHurt = state.tick;
  if (from) {
    const away = E.norm([pl.body.pos[0] - from[0], 0, pl.body.pos[2] - from[2]]);
    pl.body.vel[0] = away[0] * 6;
    pl.body.vel[2] = away[2] * 6;
    pl.body.vel[1] = Math.max(pl.body.vel[1], 3);
  }
  emit(state, why);
  if (pl.hp <= 0) failRespawn(state, world, 'freeze');
  return true;
}

function respawnPoint(state, world) {
  const p = state.player.body.pos;
  let best = null, bd = 1e9;
  for (const place of E.placesNear(world, p[0], p[2], 800)) {
    if (place.site !== 'waystation') continue;
    const d = E.distXZ(place.pos, p);
    if (d < bd) { bd = d; best = place; }
  }
  let ax, az;
  if (best) { ax = best.pos[0]; az = best.pos[2]; }
  else {
    const cr = nearestCrack(state, p, 300);
    if (cr) {
      const c = cr.c;
      const sx = Math.sin(c.dir), sz = Math.cos(c.dir);
      const dx = p[0] - c.x, dz = p[2] - c.z;
      const along = E.clamp(dx * sx + dz * sz, -c.len / 2, c.len / 2);
      const side = dx * Math.cos(c.dir) - dz * Math.sin(c.dir);
      const sign = side >= 0 ? 1 : -1;
      const off = c.width / 2 + 3;
      ax = c.x + sx * along + Math.cos(c.dir) * sign * off;
      az = c.z + sz * along - Math.sin(c.dir) * sign * off;
    } else if (world.spawn && world.spawn.length >= 3) { ax = world.spawn[0]; az = world.spawn[2]; }
    else { ax = world.sizeM[0] / 2; az = world.sizeM[1] / 2; }
  }
  const out = outOfCracks(state, ax, az);
  const h = E.columnHeight(world, out[0], out[1]);
  const y = Number.isFinite(h) ? h : 1;
  return [out[0], y + 0.3, out[1]];
}

function failRespawn(state, world, why) {
  const pl = state.player;
  pl.respawns++;
  const at = respawnPoint(state, world);
  pl.body.pos = [at[0], at[1], at[2]];
  pl.body.vel = [0, 0, 0];
  pl.hp = state.cfg.respawnBody;
  pl.fuel = Math.floor(pl.fuel * 5) / 10;
  pl.invuln = state.cfg.respawnInvuln * T;
  pl.lastHurt = state.tick;
  pl.warm = 5 * T;
  pl.stun = 0;
  pl.mounted = false;
  pl.heatUntil = 0;
  pl.mode = 'walk';
  emit(state, why);
  addJournal(state, 'respawn', '冻僵', '倒下了，四秒内回到最近的热站或缝边；体温回到五十，燃料只丢一半。已找到的东西和送热进度不会丢。');
}

function nearHeat(state, world, p) {
  for (const o of E.objectsNear(world, p[0], p[2], 5)) {
    if (isGone(state, o.id)) continue;
    if (Math.abs(o.pos[1] - p[1]) > 3.5) continue;
    const pr = o.props || {};
    if (pr.heat || o.kind === 'furnace' || o.kind === 'heatTower' || o.kind === 'well' || o.kind === 'ventPipe' || o.kind === 'engine') return true;
  }
  return groundMat(state, world, p[0], p[2]) === 'steel';
}

function nearShelter(state, world, p) {
  for (const o of E.objectsNear(world, p[0], p[2], 7)) {
    if (isGone(state, o.id)) continue;
    if (Math.abs(o.pos[1] - p[1]) > 4) continue;
    const pr = o.props || {};
    if (pr.shelter || o.kind === 'hut' || o.kind === 'outpost' || o.kind === 'hull' || o.kind === 'den' || o.kind === 'heatTower') return true;
  }
  return false;
}

function herdCircleAround(state, p) {
  for (const h of state.herds) {
    if (h.circle > 0 && E.distXZ([h.center[0], 0, h.center[1]], p) < 9) return true;
  }
  return false;
}

function nearCrackInside(state, p) {
  for (const c of state.cracks) {
    if (state.tick >= c.closedAt) continue;
    const info = crackInfo(c, p[0], p[2]);
    if (info.inside && state.tick < c.closedAt) return true;
  }
  return false;
}

function noteNearby(state, world, p) {
  if (state.tick % 30 !== 0) return;
  for (const place of E.placesNear(world, p[0], p[2], 6)) {
    if (state.foundPlaces[place.id]) continue;
    state.foundPlaces[place.id] = state.tick;
    const text = place.site === 'waystation' ? '冰砖小屋，炉管冒汽：可以歇脚、补十单位热。'
      : place.site === 'tower' ? '四十米热管塔，塔脚有阀，白汽一直冒。'
      : place.site === 'well' ? '琥珀色的裂口井，缝底涌着温盐水。'
      : place.site === 'wreck' ? '半埋的破冰船壳，冰下有货舱和风帆橇。'
      : place.site === 'engine' ? '七号发动机的锥体立在雪线之上，三个进料口在脚下。'
      : '这里刻着冰原的规矩。';
    addJournal(state, 'place-' + place.id, place.name, text);
    emit(state, 'place');
  }
  const b = E.biomeAt(world, p[0], p[2]);
  if (b && !state.biomesSeen[b]) {
    state.biomesSeen[b] = true;
    addJournal(state, 'biome-' + b, BIOME_NAMES[b] || b, BIOME_NAMES[b] ? (BIOME_NAMES[b] + '：能见度、风和热都在这里改路。') : '一片新的冻原。');
    emit(state, 'biome');
  }
}

function stepPlayer(state, world, inp) {
  const pl = state.player, b = pl.body, c = state.cfg;
  if (pl.invuln > 0) pl.invuln--;
  if (pl.stun > 0) pl.stun--;
  if (pl.warm > 0) pl.warm--;
  if (inp.pressed.y) {
    emit(state, 'verb:tap');
    if (pl.mounted) { pl.mounted = false; emit(state, 'dismount'); }
    else handleTapPress(state, world);
  }
  if (inp.held.y && !pl.mounted) handleTapHold(state, world, inp);
  if (inp.pressed.b && !pl.mounted && pl.stun <= 0) {
    emit(state, 'verb:chip');
    chipAt(state, world, b);
    pl.stun = Math.round(0.4 * T);
  }
  const venting = inp.held.x && pl.fuel > 0;
  if (inp.pressed.x) { emit(state, 'verb:vent'); if (pl.fuel <= 0) emit(state, 'no-fuel'); }
  const mat = groundMat(state, world, b.pos[0], b.pos[2]) || 'snow';
  if (inp.pressed.x && pl.fuel > 0 && mat === 'blue-ice') {
    const sp = Math.hypot(b.vel[0], b.vel[2]);
    if (sp > 8) {
      const f = E.forward(pl.yaw);
      b.vel[0] += f[0] * 4;
      b.vel[2] += f[2] * 4;
      b.vel[1] += 3;
      pl.fuel = Math.max(0, pl.fuel - 1);
      pl.steamUntil = state.tick + Math.round(1.2 * T);
      emit(state, 'steam-jump');
      first(state, 'steam-jump', '蒸汽跳', '在蓝冰上滑到八米每秒以上再放热，蒸汽会把你推过裂缝。');
    }
  }
  if (venting) {
    const df = Math.min(pl.fuel, c.ventFuel * DT);
    pl.fuel -= df;
    pl.hp = Math.min(c.bodyMax, pl.hp + c.ventWarm * DT);
    pl.heatUntil = state.tick + 20 * T;
    if (state.tick % 3 === 0) meltAt(state, world, b.pos, 3);
    if (state.tick % 10 === 0) steamPush(state, world, b.pos);
  }
  if (inp.pressed.a && b.onGround) {
    b.vel[1] = Math.sqrt(2 * world.gravity * c.jumpHeight);
    b.onGround = false;
    emit(state, 'verb:skid');
  }
  if (inp.moving) pl.yaw = E.turnToward(pl.yaw, Math.atan2(inp.move[0], inp.move[1]), 12 * DT);
  let speed = c.playerSpeed;
  if (mat === 'snow') speed = Math.min(speed, c.snowSpeed);
  if (mat === 'slush') speed = Math.min(speed, c.slushSpeed);
  if (mat === 'packed') speed = Math.max(speed, c.packedSpeed);
  if (mat === 'blue-ice') speed = inp.held.a ? c.skidSpeed : Math.max(c.playerSpeed, Math.hypot(b.vel[0], b.vel[2]));
  if (venting) speed = Math.min(speed, c.ventMove);
  if (pl.mounted) speed = Math.max(speed, c.sledSpeed);
  if (pl.stun > 0) speed = 0;
  const wv = windVector(state);
  let tx = inp.move[0] * speed, tz = inp.move[1] * speed;
  if (mat === 'blue-ice' && b.onGround) { tx += wv[0] * 2.5; tz += wv[1] * 2.5; }
  if (pl.mounted) { tx += wv[0] * 3; tz += wv[1] * 3; }
  const accel = (mat === 'blue-ice' ? c.skidAccel : b.onGround ? 30 : 6) * DT;
  b.vel[0] = E.approach(b.vel[0], tx, accel);
  b.vel[2] = E.approach(b.vel[2], tz, accel);
  E.moveBody(world, b, [], DT, goneSet(state));
  for (const cr of state.cracks) {
    if (state.tick >= cr.closedAt) continue;
    if (state.tick < pl.steamUntil) continue;
    const info = crackInfo(cr, b.pos[0], b.pos[2]);
    if (!info.inside) continue;
    if (state.tick < cr.bridgeUntil) continue;
    if (state.tick < cr.closeAt) {
      pushFromCrack(cr, b);
      if (state.tick - cr.hurtAt > 2 * T) { cr.hurtAt = state.tick; emit(state, 'crack-push'); }
    } else {
      pushFromCrack(cr, b);
      if (pl.invuln <= 0 && state.tick - cr.hurtAt > 2 * T) {
        cr.hurtAt = state.tick;
        pl.lastHurt = -999;
        hurtPlayer(state, world, 20, null, 'crack-hurt');
        break;
      }
    }
  }
  const heat = nearHeat(state, world, b.pos);
  const shelter = nearShelter(state, world, b.pos);
  if (!venting && !heat) {
    let loss = shelter ? c.exposureLoss * 0.3 : c.exposureLoss;
    if (whiteout(state)) loss *= 1.6;
    if (pl.warm > 0) loss = 0;
    pl.hp = E.clamp(pl.hp - loss * DT, 0, c.bodyMax);
    if (pl.hp <= 0) failRespawn(state, world, 'freeze');
  } else if (heat && !venting) {
    pl.hp = Math.min(c.bodyMax, pl.hp + 4 * DT);
  }
  const wind = state.wind.strength || 0;
  if (wind > 0) {
    let rate = (c.leakBase + c.leakPer * wind) * (whiteout(state) ? 3 : 1) * (pl.finds.tank ? 0.7 : 1);
    if (shelter) rate *= 0.3;
    pl.fuel = Math.max(0, pl.fuel - rate * DT);
  }
  const spd = Math.hypot(b.vel[0], b.vel[2]);
  if (b.onGround && spd < 0.5) pl.still++;
  else pl.still = 0;
  if (pl.still > 3 * T && pl.heatUntil > state.tick) pl.heatUntil = 0;
  noteNearby(state, world, b.pos);
  if (b.onGround && state.tick % 15 === 0 && !nearCrackInside(state, b.pos)) pl.safe = b.pos.slice();
  if (b.pos[1] < -15) failRespawn(state, world, 'fall');
  pl.mode = pl.mounted ? 'ride' : !b.onGround ? 'air' : (mat === 'blue-ice' && spd > 5 ? 'skid' : venting ? 'vent' : 'walk');
}

function stepHerds(state, world) {
  const ppos = state.player.body.pos;
  for (let i = 0; i < state.herds.length; i++) {
    const h = state.herds[i];
    if (!h || !h.center) continue;
    const c3 = [h.center[0], 0, h.center[1]];
    if (!E.awake(c3, ppos, NEAR, state.tick, 15, i)) continue;
    const near = E.distXZ(c3, ppos) <= NEAR;
    const dt = near ? 1 : 15;
    if (h.flee > 0) h.flee -= dt;
    if (h.circle > 0) h.circle -= dt;
    if (h.circle <= 0 && state.tick % 15 === i % 15) {
      for (const hd of state.hounds) {
        if (E.distXZ(hd.body.pos, c3) < 20) { h.circle = 5 * T; break; }
      }
    }
    let speed = 1.8;
    if (h.flee > 0) { speed = 8; h.goal = [h.center[0] + h.fleeDir[0] * 40, h.center[1] + h.fleeDir[1] * 40]; }
    else if (h.circle > 0) speed = 0.4;
    else if (Math.hypot(h.goal[0] - h.center[0], h.goal[1] - h.center[1]) < 4) {
      h.goal = [E.clamp(h.home[0] + (E.rand(state) * 2 - 1) * 60, 20, world.sizeM[0] - 20), E.clamp(h.home[1] + (E.rand(state) * 2 - 1) * 60, 20, world.sizeM[1] - 20)];
    }
    const dx = h.goal[0] - h.center[0], dz = h.goal[1] - h.center[1], dl = Math.hypot(dx, dz) || 1;
    const s = Math.min(dl, speed * DT * dt);
    const nx = h.center[0] + dx / dl * s, nz = h.center[1] + dz / dl * s;
    if (E.columnHeight(world, nx, nz) > world.waterLevel + 0.2) h.center = [nx, nz];
    for (let k = 0; k < h.members.length; k++) {
      const m = h.members[k];
      if (!m || !m.body) continue;
      let tx, tz;
      if (h.circle > 0) { const a = (k / h.members.length) * Math.PI * 2; tx = h.center[0] + Math.sin(a) * 8; tz = h.center[1] + Math.cos(a) * 8; }
      else { tx = h.center[0] + m.off[0]; tz = h.center[1] + m.off[1]; }
      if (!near) { const y = E.topAt(world, tx, tz); m.body.pos = [tx, y, tz]; m.body.vel = [0, 0, 0]; continue; }
      const ddx = tx - m.body.pos[0], ddz = tz - m.body.pos[2], dd = Math.hypot(ddx, ddz);
      const v = Math.min(speed + 2, dd * 2);
      m.body.vel[0] = dd > 0.05 ? ddx / dd * v : 0;
      m.body.vel[2] = dd > 0.05 ? ddz / dd * v : 0;
      if (dd > 0.3) m.yaw = Math.atan2(ddx, ddz);
      E.moveBody(world, m.body, [], DT, goneSet(state));
      if (m.body.hitWall && h.flee > 0) m.body.vel[1] = 5;
    }
    if (near && state.tick % 10 === 0) {
      let budget = 24;
      for (const m of h.members) {
        if (!m || !m.body || budget-- <= 0) break;
        const ii = colIndex(world, m.body.pos[0], m.body.pos[2]);
        if (ii < 0) continue;
        const mmat = state.paint[ii] || E.materialAt(world, m.body.pos[0], m.body.pos[2]);
        if (mmat === 'snow' || mmat === 'frost') setPaint(state, ii, 'packed');
      }
    }
  }
}

function stepHounds(state, world) {
  const pl = state.player, ppos = pl.body.pos, c = state.cfg;
  for (let i = 0; i < state.hounds.length; i++) {
    const h = state.hounds[i];
    if (!h || !h.body) continue;
    const d = E.distXZ(h.body.pos, ppos);
    const near = d <= NEAR;
    if (!E.awake(h.body.pos, ppos, NEAR, state.tick, 15, i)) continue;
    const dt = near ? 1 : 15;
    if (h.t > 0) h.t -= dt;
    if (h.stun > 0) h.stun -= dt;
    const safe = herdCircleAround(state, ppos);
    const heat = pl.heatUntil > state.tick;
    const notice = c.houndNotice + (isNight(state) ? 30 : 0) + (heat ? 30 : 0);
    if (h.stun > 0) {
      h.state = 'stun';
      h.body.vel[0] *= 0.8; h.body.vel[2] *= 0.8;
    } else if (h.state === 'windup') {
      h.body.vel[0] *= 0.7; h.body.vel[2] *= 0.7;
      h.yaw = Math.atan2(ppos[0] - h.body.pos[0], ppos[2] - h.body.pos[2]);
      if (h.t <= 0) {
        h.state = 'lunge'; h.t = Math.round(0.4 * T);
        const dx = ppos[0] - h.body.pos[0], dz = ppos[2] - h.body.pos[2], l = Math.hypot(dx, dz) || 1;
        h.lunge = [dx / l, dz / l];
      }
    } else if (h.state === 'lunge') {
      h.body.vel[0] = h.lunge[0] * 8;
      h.body.vel[2] = h.lunge[1] * 8;
      if (E.touching(h.body, pl.body, 0.3) && hurtPlayer(state, world, c.houndDamage, h.body.pos, 'hound-bite')) { h.state = 'flee'; h.t = 4 * T; }
      if (h.t <= 0) { h.state = 'recover'; h.t = Math.round(1.2 * T); }
    } else if (h.state === 'recover' || h.state === 'flee' || h.state === 'stun') {
      if (h.t <= 0) h.state = 'roam';
    } else {
      if (!safe && near && (d < notice || heat)) {
        if (d < 4) {
          h.state = 'windup'; h.t = c.houndTelegraph;
          h.body.vel[0] = 0; h.body.vel[2] = 0;
          emit(state, 'hound-telegraph');
          first(state, 'hound', '霜獠', '霜獠颈上的冰鬃亮零点八秒才扑：看见亮就凿它，或跑开。');
        } else h.state = 'stalk';
      } else h.state = 'roam';
    }
    let goal = null, speed = 0;
    if (h.state === 'stalk') { goal = [ppos[0], ppos[2]]; speed = 5.5; }
    else if (h.state === 'roam') {
      if (!h.goal || Math.hypot(h.goal[0] - h.body.pos[0], h.goal[1] - h.body.pos[2]) < 3) {
        h.goal = [E.clamp(h.home[0] + (E.rand(state) * 2 - 1) * 50, 20, world.sizeM[0] - 20), E.clamp(h.home[1] + (E.rand(state) * 2 - 1) * 50, 20, world.sizeM[1] - 20)];
      }
      goal = h.goal; speed = 2;
    } else if (h.state === 'recover') { goal = [h.body.pos[0] * 2 - ppos[0], h.body.pos[2] * 2 - ppos[2]]; speed = 2; }
    else if (h.state === 'flee') {
      const dx = h.body.pos[0] - ppos[0], dz = h.body.pos[2] - ppos[2], l = Math.hypot(dx, dz) || 1;
      goal = [h.body.pos[0] + dx / l * 10, h.body.pos[2] + dz / l * 10]; speed = 7;
    }
    if (goal && h.state !== 'lunge' && h.state !== 'windup') {
      const dx = goal[0] - h.body.pos[0], dz = goal[1] - h.body.pos[2], l = Math.hypot(dx, dz);
      const tvx = l > 0.5 ? dx / l * speed : 0, tvz = l > 0.5 ? dz / l * speed : 0;
      h.body.vel[0] = E.approach(h.body.vel[0], tvx, 20 * DT);
      h.body.vel[2] = E.approach(h.body.vel[2], tvz, 20 * DT);
      if (l > 0.5) h.yaw = Math.atan2(dx, dz);
    }
    if (near) {
      E.moveBody(world, h.body, [], DT, goneSet(state));
    } else if (goal) {
      const dx = goal[0] - h.body.pos[0], dz = goal[1] - h.body.pos[2], l = Math.hypot(dx, dz) || 1;
      const step = Math.min(l, speed * DT * dt);
      const nx = h.body.pos[0] + dx / l * step, nz = h.body.pos[2] + dz / l * step;
      if (E.columnHeight(world, nx, nz) > world.waterLevel + 0.2) h.body.pos = [nx, E.topAt(world, nx, nz), nz];
    }
    for (const cr of state.cracks) {
      if (state.tick >= cr.closeAt && state.tick < cr.closedAt) {
        const info = crackInfo(cr, h.body.pos[0], h.body.pos[2]);
        if (info.inside) { pushFromCrack(cr, h.body); h.stun = 3 * T; emit(state, 'hound-pinned'); }
      }
    }
  }
}

function stepScavengers(state, world) {
  const pl = state.player, ppos = pl.body.pos, c = state.cfg;
  for (let i = 0; i < state.scavengers.length; i++) {
    const s = state.scavengers[i];
    if (!s || !s.body) continue;
    const d = E.distXZ(s.body.pos, ppos);
    const near = d <= NEAR;
    if (!E.awake(s.body.pos, ppos, NEAR, state.tick, 15, i)) continue;
    const dt = near ? 1 : 15;
    if (s.t > 0) s.t -= dt;
    if (s.stun > 0) s.stun -= dt;
    const hostile = s.hostileUntil > state.tick;
    if (s.stun > 0) s.state = 'stun';
    else if (s.state === 'windup') {
      s.body.vel[0] *= 0.7; s.body.vel[2] *= 0.7;
      s.yaw = Math.atan2(ppos[0] - s.body.pos[0], ppos[2] - s.body.pos[2]);
      if (s.t <= 0) {
        s.state = 'sweep'; s.t = Math.round(0.4 * T);
        const dx = ppos[0] - s.body.pos[0], dz = ppos[2] - s.body.pos[2], l = Math.hypot(dx, dz) || 1;
        s.lunge = [dx / l, dz / l];
      }
    } else if (s.state === 'sweep') {
      if (E.touching(s.body, pl.body, 0.35) && hurtPlayer(state, world, c.scavDamage, s.body.pos, 'scav-hit')) { s.state = 'flee'; s.t = 3 * T; }
      if (s.t <= 0) { s.state = 'recover'; s.t = 2 * T; }
    } else if (s.state === 'recover' || s.state === 'flee' || s.state === 'stun') {
      if (s.t <= 0) s.state = 'roam';
    } else if (hostile && near && d < 30) {
      if (d < 2.5) { s.state = 'windup'; s.t = c.scavTelegraph; emit(state, 'scav-telegraph'); first(state, 'scav', '拾热人', '拾热人举起带钩长杆、吹一声哨，零点七秒后才横扫。'); }
      else s.state = 'stalk';
    } else s.state = 'roam';
    let goal = null, speed = 0;
    if (s.state === 'stalk') { goal = [ppos[0], ppos[2]]; speed = 4.5; }
    else if (s.state === 'roam') {
      if (!s.goal || Math.hypot(s.goal[0] - s.body.pos[0], s.goal[1] - s.body.pos[2]) < 3) {
        s.goal = [E.clamp(s.home[0] + (E.rand(state) * 2 - 1) * 50, 20, world.sizeM[0] - 20), E.clamp(s.home[1] + (E.rand(state) * 2 - 1) * 50, 20, world.sizeM[1] - 20)];
      }
      goal = s.goal; speed = 2;
    } else if (s.state === 'flee') {
      const dx = s.body.pos[0] - ppos[0], dz = s.body.pos[2] - ppos[2], l = Math.hypot(dx, dz) || 1;
      goal = [s.body.pos[0] + dx / l * 10, s.body.pos[2] + dz / l * 10]; speed = 6;
    }
    if (goal && s.state !== 'sweep' && s.state !== 'windup') {
      const dx = goal[0] - s.body.pos[0], dz = goal[1] - s.body.pos[2], l = Math.hypot(dx, dz);
      const tvx = l > 0.5 ? dx / l * speed : 0, tvz = l > 0.5 ? dz / l * speed : 0;
      s.body.vel[0] = E.approach(s.body.vel[0], tvx, 20 * DT);
      s.body.vel[2] = E.approach(s.body.vel[2], tvz, 20 * DT);
      if (l > 0.5) s.yaw = Math.atan2(dx, dz);
    }
    if (near) {
      E.moveBody(world, s.body, [], DT, goneSet(state));
    } else if (goal) {
      const dx = goal[0] - s.body.pos[0], dz = goal[1] - s.body.pos[2], l = Math.hypot(dx, dz) || 1;
      const step = Math.min(l, speed * DT * dt);
      const nx = s.body.pos[0] + dx / l * step, nz = s.body.pos[2] + dz / l * step;
      if (E.columnHeight(world, nx, nz) > world.waterLevel + 0.2) s.body.pos = [nx, E.topAt(world, nx, nz), nz];
    }
  }
}

function stepCaches(state, world) {
  if (state.tick % Math.round(60 * T) !== 0 || !state.scavengers.length) return;
  for (const id of state.cacheIds) {
    const o = E.objectById(world, id);
    if (!o || isGone(state, id)) continue;
    if (E.distXZ(o.pos, state.player.body.pos) > 60) {
      markGone(state, id);
      delete state.cacheFuel[id];
      state.stolenMark = { pos: o.pos.slice(), until: state.tick + 60 * T };
      emit(state, 'cache-stolen');
      return;
    }
  }
}

function createCrack(state, world) {
  const c = state.cfg;
  const p = state.player.body.pos;
  const ang = E.rand(state) * Math.PI * 2;
  const dist = 90 + E.rand(state) * 140;
  let x = p[0] + Math.sin(ang) * dist, z = p[2] + Math.cos(ang) * dist;
  x = E.clamp(x, 20, world.sizeM[0] - 20);
  z = E.clamp(z, 20, world.sizeM[1] - 20);
  const width = Math.min(9, 2 + E.rand(state) * 5 + state.jupiter.level * 0.5);
  const len = 60 + E.rand(state) * 80;
  const openTicks = Math.round((c.tideOpenS + state.jupiter.level * 8) * T);
  const dir = E.rand(state) * Math.PI;
  const closeAt = state.tick + openTicks;
  for (const old of state.cracks) old.bridgeUntil = 0;
  state.cracks.push({ id: 'crack' + (++state.tide.count), x, z, dir, len, width, openAt: state.tick, closeAt, closedAt: closeAt + Math.round(8 * T), goneAt: closeAt + Math.round(18 * T), bridgeUntil: 0, tapUntil: closeAt, hurtAt: -999 });
  if (state.cracks.length > 8) state.cracks.shift();
  emit(state, 'tide');
  if (E.distXZ([x, 0, z], p) < 350) first(state, 'tide', '冰潮', '木星把冰面抬起，撕开一条涌着温盐水的缝；它开三十五秒，再用八秒冻死。');
}

function stepSlush(state, world) {
  if (state.tick % 5 !== 0) return;
  let changed = false;
  for (const k of Object.keys(state.slush)) {
    if (state.tick >= state.slush[k]) { state.paint[k] = 'blue-ice'; delete state.slush[k]; changed = true; }
  }
  if (changed) state.paintVersion++;
}

function stepClock(state, world) {
  const c = state.cfg;
  if (state.tick % Math.round(10 * T) === 0) state.windDir += Math.PI / 12;
  const base = 4 + 14 * (0.5 + 0.5 * Math.sin(state.tick / (T * 37) + 1.1));
  let strength = base;
  if (state.weather.mode === 'warn') strength = Math.min(18, base + 4);
  if (state.weather.mode === 'whiteout') strength = 18;
  state.wind = { dir: state.windDir, strength };
  if (state.weather.mode === 'calm') {
    if (state.tick >= state.weather.next - Math.round(10 * T)) { state.weather.mode = 'warn'; emit(state, 'whiteout-warning'); }
  } else if (state.weather.mode === 'warn') {
    if (state.tick >= state.weather.next) {
      state.weather.mode = 'whiteout';
      state.weather.until = state.tick + c.whiteoutLen;
      emit(state, 'whiteout');
      first(state, 'whiteout', '白毛风', '风把雪横着吹，能见度掉到二十米，热罐漏得更快。');
    }
  } else if (state.weather.mode === 'whiteout') {
    if (state.tick >= state.weather.until) { state.weather.mode = 'calm'; state.weather.next += c.whiteoutEvery; emit(state, 'whiteout-end'); }
  }
  if (state.tick >= state.tide.next) { createCrack(state, world); state.tide.next += c.tidePeriod; }
  if (state.tick >= state.jupiter.next) {
    state.jupiter.level = Math.min(5, state.jupiter.level + 1);
    state.jupiter.next += c.jupiterTicks;
    emit(state, 'jupiter');
    first(state, 'jupiter', '木星近点', '木星在天上大了一圈，冰潮抬得更高、开得更久，霜獠也更早察觉你。');
  }
  if (state.tick >= state.breathNext) {
    state.breathNext += c.breathTicks;
    state.breathVisual = { until: state.tick + Math.round(3 * T) };
    const eng = state.engineId ? E.objectById(world, state.engineId) : null;
    if (eng && E.distXZ(eng.pos, state.player.body.pos) < 400) {
      emit(state, 'engine-breath');
      first(state, 'engine-breath', '发动机余喘', '熄火的七号发动机每隔几分钟从锥底喷一口热汽：它还没死透。');
    }
  }
  if (state.tick >= state.migrateNext) {
    state.migrateNext += c.migrateTicks;
    for (const h of state.herds) {
      h.goal = [E.clamp(h.center[0] + (E.rand(state) * 2 - 1) * 150, 20, world.sizeM[0] - 20), E.clamp(h.center[1] + (E.rand(state) * 2 - 1) * 150, 20, world.sizeM[1] - 20)];
    }
    emit(state, 'migration');
  }
}

const MESSAGES = {
  tide: '冰潮裂开了，缝里涌出温盐水',
  'whiteout-warning': '天边发灰绿：白毛风要来了',
  whiteout: '白毛风到了，能见度只剩十几米',
  'whiteout-end': '白毛风过去了',
  freeze: '冻僵了，回到最近的热站或缝边',
  'crack-push': '冰潮把你推到了缝边',
  'crack-hurt': '冰潮夹住了你',
  fall: '你掉出了冰面，被送回了安全处',
  bridge: '冻桥搭好了',
  'steam-jump': '蒸汽把你推过了裂缝',
  'hound-telegraph': '霜獠颈上的冰鬃亮了',
  'hound-bite': '霜獠咬中了你',
  'scav-telegraph': '拾热人举起了长杆',
  'scav-hit': '长杆扫中了你',
  'chip-break': '凿穿了冰面',
  cache: '取了燃料',
  'cache-stolen': '远处的燃料窖被拾热人搬走了',
  station: '在送热站歇脚，补了十单位热',
  valve: '热管阀开了，热涌进来',
  'port-full': '一管热送进了发动机',
  goal: '七号发动机收到了六十单位温热盐水',
  'engine-breath': '发动机又喘了一口热汽',
  jupiter: '木星更近了',
  migration: '兽群换道了',
  'steam-push': '蒸汽推开了它们',
  'hound-pinned': '冰缝合拢，夹住了霜獠',
  'scav-anger': '你动了拾热人的窖，他们记恨上你了',
  place: '发现了新地方',
  'no-fuel': '没有温热盐水了',
};

function buildMessages(state) {
  const out = [];
  for (const e of state.events) {
    const m = MESSAGES[e];
    if (!m) continue;
    const last = state.msgAt[m] || -99999;
    if (state.tick - last < 15 * T) continue;
    state.msgAt[m] = state.tick;
    out.push(m);
  }
  state.messages = out;
}

export function step(state, action) {
  state.events = [];
  if (state.status !== 'running') return state;
  const world = E.worldOf(state);
  const inp = E.readInput(state, action);
  state.tick++;
  stepClock(state, world);
  stepSlush(state, world);
  stepPlayer(state, world, inp);
  stepHerds(state, world);
  stepHounds(state, world);
  stepScavengers(state, world);
  stepCaches(state, world);
  state.cracks = state.cracks.filter((c) => state.tick < c.goneAt);
  if (state.player.hp > state.player.maxHp) state.player.hp = state.player.maxHp;
  if (state.tick >= meta.maxTicks) { state.status = 'won'; state.endReason = '一个小时过去了'; }
  buildMessages(state);
  return state;
}

const PAINT = new WeakMap();
function paintOf(state) {
  const hit = PAINT.get(state);
  if (hit && hit.version === state.paintVersion) return hit;
  const cells = {};
  for (const k of Object.keys(state.paint)) cells[k] = state.paint[k];
  const out = { version: state.paintVersion, cells };
  PAINT.set(state, out);
  return out;
}

function windName(state) {
  const w = state.wind;
  const from = Math.atan2(-Math.sin(w.dir), Math.cos(w.dir));
  const k = Math.round(((from + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8;
  return ['南', '西南', '西', '西北', '北', '东北', '东', '东南'][k] + '风 ' + w.strength.toFixed(1);
}

function promptFor(state, world) {
  const it = interactionAt(state, world, state.player.body);
  if (!it) return null;
  if (it.type === 'port') return 'L 送热 ' + Math.floor(it.port.delivered) + '/' + it.port.capacity;
  if (it.type === 'crack') return state.player.fuel >= state.cfg.bridgeFuel ? 'L 冻桥' : '需要 3 单位温热盐水';
  if (it.type === 'well') return 'L 取热';
  if (it.type === 'valve') return state.tick - (state.used[it.obj.id] || -99999) >= state.cfg.valveCool ? 'L 开阀' : '阀刚关过';
  if (it.type === 'cache') return 'L 取燃料';
  if (it.type === 'tank') return 'L 取复式热罐';
  if (it.type === 'melt') return 'L 取熔头管';
  if (it.type === 'read') return 'L 读刻石';
  if (it.type === 'sled') return state.player.mounted ? 'L 下橇' : 'L 上橇';
  if (it.type === 'station') return 'L 歇脚';
  return null;
}

export function observe(state) {
  const world = E.worldOf(state);
  const pl = state.player, b = pl.body, p = b.pos;
  const entities = [];
  for (const h of state.herds) {
    if (!h.members) continue;
    for (const m of h.members) {
      if (!m || !m.body || E.distXZ(m.body.pos, p) > NEAR) continue;
      entities.push({ id: m.id, kind: 'herd', pos: m.body.pos.slice(), yaw: m.yaw, size: [1.4, 1.4, 2.2], color: '#a7834f', hostile: false, state: h.flee > 0 ? 'flee' : h.circle > 0 ? 'circle' : 'graze' });
    }
  }
  for (const h of state.hounds) {
    if (E.distXZ(h.body.pos, p) > NEAR) continue;
    entities.push({ id: h.id, kind: 'hound', pos: h.body.pos.slice(), yaw: h.yaw, size: [0.9, 1.0, 1.6], color: '#8ab0c8', hostile: true, state: h.state });
  }
  for (const s of state.scavengers) {
    if (E.distXZ(s.body.pos, p) > NEAR) continue;
    entities.push({ id: s.id, kind: 'scavenger', pos: s.body.pos.slice(), yaw: s.yaw, size: [0.8, 1.7, 0.8], color: '#8a6a4a', hostile: s.hostileUntil > state.tick, state: s.state });
  }
  for (const cr of state.cracks) {
    if (state.tick >= cr.closedAt) continue;
    if (E.distXZ([cr.x, 0, cr.z], p) > NEAR + 120) continue;
    const y = E.columnHeight(world, cr.x, cr.z) + 0.05;
    const open = state.tick < cr.closeAt;
    entities.push({ id: 'crack-' + cr.id, kind: 'crack', shape: 'flat', pos: [cr.x, y, cr.z], yaw: cr.dir, size: [cr.width, 0.15, cr.len], color: '#d99a3a', glow: open, alpha: 0.88, hostile: false, state: open ? 'open' : 'closing' });
    if (open) entities.push({ id: 'steam-' + cr.id, kind: 'steam', shape: 'cone', pos: [cr.x, y + 2, cr.z], yaw: cr.dir, size: [cr.width + 2, 6, cr.len * 0.8], color: '#e8eef2', alpha: 0.18, hostile: false, state: 'steam' });
    if (state.tick < cr.bridgeUntil) entities.push({ id: 'bridge-' + cr.id, kind: 'bridge', shape: 'flat', pos: [cr.x, y + 0.2, cr.z], yaw: cr.dir + Math.PI / 2, size: [4, 0.2, cr.width + 1], color: '#2d6f9e', hostile: false, state: 'bridge' });
  }
  if (state.breathVisual && state.tick < state.breathVisual.until && state.engineId) {
    const eng = E.objectById(world, state.engineId);
    if (eng && E.distXZ(eng.pos, p) < NEAR + 120) entities.push({ id: 'engine-breath', kind: 'steam', shape: 'cone', pos: [eng.pos[0], eng.pos[1] + 2, eng.pos[2]], yaw: 0, size: [20, 80, 20], color: '#e8eef2', alpha: 0.22, glow: true, hostile: false, state: 'breath' });
  }
  if (pl.mounted) entities.push({ id: 'player-sled', kind: 'sled', shape: 'box', pos: [p[0], Math.max(0, p[1] - 0.2), p[2]], yaw: pl.yaw, size: [3, 0.6, 1.2], color: '#8a6a4a', hostile: false, state: 'ride' });
  const lms = world.landmarks || [];
  for (const l of lms) {
    const d = E.distXZ(l.pos, p);
    if (d > NEAR && d < 900) entities.push({ id: 'sign-' + l.id, kind: 'sign', shape: 'cone', pos: [l.pos[0], l.pos[1] + (l.height || 10) * 0.5, l.pos[2]], yaw: 0, size: [3, (l.height || 10) * 0.5, 3], color: '#9fb0ba', alpha: 0.25, hostile: false, state: 'steam' });
  }
  const marks = [];
  for (const place of E.placesNear(world, p[0], p[2], 260).slice(0, 3)) marks.push({ id: 'm-' + place.id, label: place.name, pos: place.pos.slice() });
  for (const cr of state.cracks) {
    if (state.tick < cr.closeAt && E.distXZ([cr.x, 0, cr.z], p) < 400) marks.push({ id: 'm-' + cr.id, label: '冰潮缝', pos: [cr.x, E.columnHeight(world, cr.x, cr.z), cr.z] });
  }
  if (state.stolenMark && state.tick < state.stolenMark.until) marks.push({ id: 'm-stolen', label: '被搬走的燃料窖', pos: state.stolenMark.pos.slice() });
  const eng = state.engineId ? E.objectById(world, state.engineId) : null;
  const place = E.placesNear(world, p[0], p[2], 4)[0];
  const bid = E.biomeAt(world, p[0], p[2]);
  const dp = (state.tick % state.cfg.dayTicks) / state.cfg.dayTicks;
  const timeName = dp < 0.08 ? '黎明' : dp < 0.5 ? '白昼' : dp < 0.65 ? '黄昏' : '夜';
  const weatherName = state.weather.mode === 'whiteout' ? '白毛风' : state.weather.mode === 'warn' ? '天边发灰' : '晴';
  const delivered = state.ports.reduce((a, q) => a + Math.min(q.capacity, q.delivered), 0);
  const total = state.ports.reduce((a, q) => a + q.capacity, 0) || 60;
  let skyColor = dp > 0.68 || dp < 0.05 ? '#18212c' : '#31404f';
  let light = 0.52;
  if (state.weather.mode === 'warn') { skyColor = '#465a56'; light = 0.46; }
  if (whiteout(state)) { skyColor = '#5b6670'; light = 0.38; }
  return {
    tick: state.tick, tickRate: T, status: state.status, endReason: state.endReason,
    player: { pos: p.slice(), vel: b.vel.slice(), yaw: pl.yaw, radius: b.r, height: b.h, hp: Math.round(pl.hp * 10) / 10, maxHp: state.cfg.bodyMax, onGround: b.onGround, mode: pl.mode, invuln: pl.invuln },
    resources: [
      { id: 'fuel', name: '温热盐水', value: Math.round(pl.fuel * 10) / 10, max: pl.fuelMax },
      { id: 'body', name: '体温', value: Math.round(pl.hp), max: state.cfg.bodyMax },
    ],
    abilities: ['skid', 'chip', 'vent', 'tap'],
    entities,
    objectives: [],
    goal: eng ? { label: state.goal.done ? '七号发动机已收到六十单位温热盐水' : '把 60 单位温热盐水送进七号发动机的三个进料口', pos: eng.pos.slice(), done: state.goal.done } : null,
    marks: marks.slice(0, 5),
    journal: state.journal.map((j) => ({ id: j.id, title: j.title, text: j.text })),
    prompt: promptFor(state, world),
    region: place ? place.name : (bid ? (BIOME_NAMES[bid] || bid) : null),
    events: state.events.slice(),
    messages: state.messages.slice(),
    hud: [
      { label: '时辰', value: timeName },
      { label: '风', value: windName(state) },
      { label: '天气', value: weatherName },
      { label: '体温', value: String(Math.round(pl.hp)) },
      { label: '温热盐水', value: Math.round(pl.fuel * 10) / 10 + '/' + pl.fuelMax },
      { label: '已送热', value: Math.round(delivered) + '/' + Math.round(total) },
    ],
    gone: state.gone.slice(),
    paint: paintOf(state),
    sky: {
      color: skyColor,
      light,
      bodies: [
        { id: 'jupiter', dir: [0.25 + state.jupiter.level * 0.05, 0.55, -0.78], size: 4 + state.jupiter.level * 1.2, color: '#c9b48a' },
        { id: 'sun', dir: [0.2, 0.6, -0.7], size: 3, color: '#dbe6ee' },
      ],
    },
  };
}

export function status(state) { return state.status; }

export function unlockAll(state) {
  const pl = state.player;
  pl.finds = { sled: true, tank: true, meltHead: true, ledger: true };
  pl.fuelMax = state.cfg.fuelMax + 10;
  pl.fuel = pl.fuelMax;
  addJournal(state, 'unlock', '全部找到', '风帆橇、复式热罐、熔头管和值班簿都已在手。');
  return state;
}

export function hashState(state) { return E.hashValue(state); }

function tinyWorld(extra = {}) {
  return {
    size: [24, 24], cell: 2, waterLevel: -100, quantize: 0.5,
    base: { height: 1, material: 'snow' },
    materials: { snow: { color: '#e8eef2' }, 'white-ice': { color: '#d8e6ec' }, 'blue-ice': { color: '#2d6f9e' }, brine: { color: '#d99a3a' }, slush: { color: '#8aa0a8' }, packed: { color: '#6b6256' }, steel: { color: '#59616a' }, rock: { color: '#2f3034' }, frost: { color: '#b9d4df' } },
    ops: [], objects: [], sites: [], scatter: [], regions: [], spawn: [24, 24],
    ...extra,
  };
}
const quiet = { herd_groups: 0, hound_packs: 0, scavenger_teams: 0, tide_first_s: 9999, whiteout_first_s: 9999, whiteout_every_s: 9999, engine_breath_s: 9999, migration_s: 9999, jupiter_s: 9999 };

function run(state, n, action = {}) {
  for (let i = 0; i < n; i++) step(state, typeof action === 'function' ? action(i, state) : action);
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

export const moments = [
  {
    id: 'tide-bridge', name: '趁冰潮开着把缝冻成桥', core: 'tide', ticks: 90,
    setup(params) {
      const s = init({ ...quiet, ...params }, tinyWorld(), 1);
      s.cracks.push({ id: 'c0', x: 24, z: 24, dir: 0, len: 40, width: 8, openAt: 0, closeAt: 80, closedAt: 90, goneAt: 9999, bridgeUntil: 0, tapUntil: 3, hurtAt: -999 });
      s.player.body.pos = [19, 1, 24];
      s.player.yaw = Math.PI / 2;
      s.player.fuel = 6;
      s.wind = { dir: 0, strength: 0 };
      return s;
    },
    input(t) { return t < 2 ? { y: true } : { move: [1, 0] }; },
    done(s) { return s.player.body.pos[0] > 30 && s.player.hp > 20; },
  },
  {
    id: 'whiteout-warmth', name: '白毛风里放热保温', core: 'wind', ticks: 120,
    setup(params) {
      const s = init({ ...quiet, ...params, exposure_loss: 3 }, tinyWorld(), 1);
      s.weather = { mode: 'whiteout', next: 99999, until: s.tick + 200 };
      s.wind = { dir: 0, strength: 18 };
      s.player.hp = 1.5;
      s.player.fuel = 20;
      s.player.warm = 0;
      s.player.invuln = 0;
      return s;
    },
    input(t) { return t < 120 ? { x: true } : {}; },
    done(s) { return s.player.respawns === 0 && s.player.hp > 0.1 && s.player.fuel < 20; },
  },
  {
    id: 'steam-jump', name: '蓝冰上借蒸汽跳过裂缝', core: 'heat-sculpt', ticks: 100,
    setup(params) {
      const s = init({ ...quiet, ...params }, tinyWorld({ base: { height: 1, material: 'blue-ice' }, spawn: [20, 24] }), 1);
      s.cracks.push({ id: 'c0', x: 30, z: 24, dir: 0, len: 80, width: 6, openAt: 0, closeAt: 200, closedAt: 210, goneAt: 9999, bridgeUntil: 0, tapUntil: 9999, hurtAt: -999 });
      s.player.body.pos = [20, 1, 24];
      s.player.body.vel = [10, 0, 0];
      s.player.yaw = Math.PI / 2;
      s.player.fuel = 10;
      s.player.hp = 100;
      s.wind = { dir: 0, strength: 0 };
      return s;
    },
    input(t) { return t < 80 ? { move: [1, 0], ...(t >= 12 && t < 22 ? { x: true } : {}) } : {}; },
    done(s) { return s.player.body.pos[0] > 35 && s.player.hp > 50 && s.player.respawns === 0; },
  },
];

export function selfTests() {
  return [
    check('skid: a hop leaves the ground and reports the verb', () => {
      const s = init({ ...quiet }, tinyWorld(), 1);
      run(s, 2);
      step(s, { a: true });
      return s.events.includes('verb:skid') && !s.player.body.onGround ? true : ('events ' + s.events.join(',') + ' y ' + s.player.body.pos[1]);
    }),
    check('chip: three hits break white ice into slush', () => {
      const s = init({ ...quiet }, tinyWorld(), 1);
      const W = E.worldOf(s);
      const i = colIndex(W, 24, 25.2);
      s.paint[i] = 'white-ice';
      s.paintVersion++;
      s.player.yaw = 0;
      run(s, 2);
      for (let k = 0; k < 3; k++) { step(s, { b: true }); run(s, 14); }
      return s.paint[i] === 'slush' ? true : ('mat ' + s.paint[i] + ' hits ' + s.iceHits[i]);
    }),
    check('vent: melts snow, spends fuel and warms the body', () => {
      const s = init({ ...quiet }, tinyWorld(), 1);
      const W = E.worldOf(s);
      const i = colIndex(W, 24, 24);
      s.player.fuel = 10;
      s.player.hp = 50;
      run(s, 2);
      run(s, 30, { x: true });
      return s.paint[i] === 'slush' && s.player.fuel < 10 && s.player.hp > 50 ? true : ('paint ' + s.paint[i] + ' fuel ' + s.player.fuel + ' hp ' + s.player.hp);
    }),
    check('tap: a crack well fills the tank while held', () => {
      const s = init({ ...quiet }, tinyWorld({ objects: [{ id: 'w1', kind: 'well', pos: [26, 24], size: [2, 1, 2], solid: false, props: { tap: 'well', brine: true } }], spawn: [24, 24] }), 1);
      s.player.fuel = 0;
      run(s, 2);
      run(s, 30, { y: true });
      return s.player.fuel > 0.2 ? true : ('fuel ' + s.player.fuel);
    }),
    check('tide: the clock opens a crack by itself', () => {
      const s = init({ ...quiet, tide_first_s: 1, tide_period_s: 9999 }, tinyWorld(), 1);
      run(s, 3 * T);
      return s.cracks.length > 0 && s.tide.count > 0 ? true : ('cracks ' + s.cracks.length + ' count ' + s.tide.count);
    }),
    check('wind and whiteout: exposed fuel and body fall, the event fires', () => {
      const s = init({ ...quiet, whiteout_first_s: 1, whiteout_len_s: 2, whiteout_every_s: 9999, wind_fuel_leak_base: 0.5, wind_fuel_leak_per: 0.1 }, tinyWorld(), 1);
      s.player.fuel = 10;
      s.player.hp = 100;
      run(s, 60);
      return s.player.fuel < 10 && s.player.hp < 100 ? true : ('fuel ' + s.player.fuel + ' hp ' + s.player.hp + ' weather ' + s.weather.mode);
    }),
    check('heat sculpt: slush freezes into blue ice after its time', () => {
      const s = init({ ...quiet }, tinyWorld(), 1);
      const W = E.worldOf(s);
      const i = colIndex(W, 24, 24);
      s.paint[i] = 'slush';
      s.slush[i] = s.tick + 5;
      s.paintVersion++;
      run(s, 12);
      return s.paint[i] === 'blue-ice' ? true : ('mat ' + s.paint[i]);
    }),
    check('hound: it telegraphs with windup and then bites', () => {
      const s = init({ ...quiet }, tinyWorld(), 1);
      s.hounds.push({ id: 'h', pack: 0, home: [24, 28], body: E.makeBody({ pos: [24, 1, 28], r: 0.45, h: 0.9, step: 0.6 }), yaw: Math.PI, state: 'roam', t: 0, goal: [24, 28], hits: 0, stun: 0, lunge: [0, 0] });
      let saw = false;
      for (let k = 0; k < 150; k++) { step(s, {}); if (s.hounds[0].state === 'windup') saw = true; }
      return saw && s.player.hp < s.cfg.bodyMax ? true : ('saw ' + saw + ' hp ' + s.player.hp);
    }),
    check('herd: members walk and press a hard trail', () => {
      const s = init({ ...quiet }, tinyWorld(), 1);
      s.herds.push({ id: 'h', home: [24, 24], center: [24, 24], goal: [24, 24], flee: 0, fleeDir: [1, 0], circle: 0, members: [0, 1].map((k) => ({ id: 'm' + k, off: [k * 2, 0], body: E.makeBody({ pos: [24 + k * 2, 1, 24], r: 0.7, h: 1.4 }), yaw: 0 })) });
      run(s, 30);
      return Object.values(s.paint).includes('packed') ? true : ('paint ' + Object.values(s.paint).join(','));
    }),
    check('find: a cache with the compound tank raises fuel max', () => {
      const s = init({ ...quiet }, tinyWorld({ objects: [{ id: 'c1', kind: 'cache', pos: [26, 24], size: [1.5, 1.5, 1.5], solid: false, props: { tank: true, fuel: 10 } }], spawn: [24, 24] }), 1);
      s.player.fuel = 5;
      run(s, 2);
      step(s, { y: true });
      return s.player.finds.tank && s.player.fuelMax === 30 && s.player.fuel > 5 ? true : ('tank ' + s.player.finds.tank + ' max ' + s.player.fuelMax + ' fuel ' + s.player.fuel);
    }),
    check('cheap failure: freezing returns you with half fuel and keeps progress', () => {
      const s = init({ ...quiet }, tinyWorld(), 1);
      s.player.hp = 1;
      s.player.fuel = 10;
      s.player.warm = 0;
      s.player.invuln = 0;
      run(s, 180);
      return s.player.respawns >= 1 && s.player.hp > 1 && s.player.fuel <= 5 ? true : ('respawns ' + s.player.respawns + ' hp ' + s.player.hp + ' fuel ' + s.player.fuel);
    }),
    check('port: holding tap feeds the engine and spends fuel', () => {
      const s = init({ ...quiet }, tinyWorld({ objects: [{ id: 'p1', kind: 'feedPort', pos: [25, 24], size: [2, 1.5, 2], solid: false, props: { port: true, capacity: 20 } }], spawn: [24, 24] }), 1);
      s.player.fuel = 10;
      run(s, 2);
      run(s, 60, { y: true });
      return s.ports[0].delivered > 0 && s.player.fuel < 10 ? true : ('delivered ' + s.ports[0].delivered + ' fuel ' + s.player.fuel);
    }),
    check('no hurt loop: standing in a freezing crack costs at most one hit per two seconds', () => {
      const s = init({ ...quiet }, tinyWorld(), 1);
      s.cracks.push({ id: 'c0', x: 24, z: 24, dir: 0, len: 40, width: 8, openAt: 0, closeAt: 0, closedAt: 300, goneAt: 9999, bridgeUntil: 0, tapUntil: 0, hurtAt: -999 });
      s.player.body.pos = [24, 1, 24];
      let drops = 0;
      let last = s.player.hp;
      for (let k = 0; k < 90; k++) { step(s, {}); if (s.player.hp < last - 15) drops++; last = s.player.hp; }
      return drops <= 1 ? true : ('drops ' + drops);
    }),
  ];
}
