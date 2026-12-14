import * as E from './engine/index.js';

export const meta = {
  id: 'spore-road',
  contract: 'openworld/1',
  engine: '0.3.0',
  tickRate: E.TICK_RATE,
  verbs: ['leap', 'sow', 'cut', 'draw'],
  controls: { a: '跳 / 压伞弹起', b: '播孢', x: '割', y: '取 / 读刻皮' },
  maxTicks: E.TICK_RATE * 60 * 60,
};

const T = E.TICK_RATE;
const num = (p, k, d) => (Number.isFinite(p?.[k]) ? p[k] : d);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const BIOME_NAMES = { nursery: '苗圃', colonnade: '高伞廊', rotfen: '腐沼', cliff: '碎伞崖', dustplain: '孢尘原' };
const MAT_LOUD = { mat: 2, rot: 0, stone: 4, water: 0, moss: 1, dust: 0, gills: 1, flesh: 1 };
const WET = { mat: 1, rot: 1, moss: 1 };

export const phases = [
  { id: 'morning', name: '晨', recurs: true },
  { id: 'day', name: '昼', recurs: true },
  { id: 'dusk', name: '昏', recurs: true },
  { id: 'night', name: '夜', recurs: true },
];

export function setPhase(state, id) {
  const seg = state.cfg.windturnTicks;
  const idx = Math.max(0, phases.findIndex((p) => p.id === id));
  const base = Math.floor(state.tick / (seg * 4)) * seg * 4;
  state.tick = base + idx * seg;
  state.phase = idx;
  state.wind = windFor(idx);
  return state;
}

function windFor(phase) {
  if (phase === 0) return { dir: -Math.PI / 2, strength: 6 };
  if (phase === 1) return { dir: Math.PI / 2, strength: 4 };
  if (phase === 2) return { dir: Math.PI, strength: 9 };
  return { dir: 0.35, strength: 1 };
}

function windVec(state) {
  const w = state.wind || windFor(phaseOf(state));
  return [Math.sin(w.dir) * w.strength, Math.cos(w.dir) * w.strength];
}

function phaseOf(state) {
  return Math.floor(state.tick / Math.max(1, state.cfg.windturnTicks)) % 4;
}
const isNight = (state) => phaseOf(state) === 3;

function spawnPos(world) {
  const s = world.spawn || [world.sizeM[0] / 2, 0, world.sizeM[1] / 2];
  const x = s[0];
  const z = s.length >= 3 ? s[2] : s[1];
  let y = s.length >= 3 ? s[1] : E.topAt(world, x, z);
  if (!Number.isFinite(y)) y = E.columnHeight(world, x, z);
  if (!Number.isFinite(y)) y = 0;
  return [x, y, z];
}

function cellIndex(world, x, z) {
  const cx = Math.floor(x / world.cell);
  const cz = Math.floor(z / world.cell);
  if (cx < 0 || cz < 0 || cx >= world.W || cz >= world.D) return -1;
  return cz * world.W + cx;
}

function cellPos(world, i) {
  const cx = i % world.W;
  const cz = Math.floor(i / world.W);
  return [(cx + 0.5) * world.cell, 0, (cz + 0.5) * world.cell];
}

function matAt(state, world, x, z) {
  const i = cellIndex(world, x, z);
  if (i >= 0 && state.paint[i] !== undefined) return state.paint[i];
  return E.materialAt(world, x, z);
}

function setPaint(state, i, mat) {
  if (i < 0) return;
  if (state.paint[i] === mat) return;
  state.paint[i] = mat;
  state.paintVersion++;
  state.paintDirty = true;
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
function isGone(state, id) { return goneSet(state).has(id); }
function markGone(state, id) {
  const set = goneSet(state);
  if (set.has(id)) return false;
  state.gone.push(id);
  set.add(id);
  state.goneVer++;
  GONE.get(state).ver = state.goneVer;
  return true;
}

const emit = (state, e) => { state.events.push(e); };

function addJournal(state, id, title, text) {
  if (state.journal.some((j) => j.id === id)) return false;
  state.journal.push({ id, title, text });
  return true;
}

const FIRSTS = {
  sprout: ['孢子生根', '孢子落到湿处，几息就顶开菌毯，长成一朵能走的伞。'],
  bounce: ['压冠', '按住 Space 压伞，松开把你弹出去；压得越久，弹得越高。'],
  spider: ['缠丝蛛', '缠丝蛛扑前会把前肢抬起、丝线绷紧发光半息。'],
  collapse: ['塌伞', '老伞会软、会塌；塌下的伞砸死下面的东西，并把地面变成腐土。'],
  echo: ['回声', '每一步都沿菌毯发出回声；腐土和孢尘吃掉声音，青岩传得最远。'],
  stampede: ['兽群', '冠角兽群听见响动会先齐齐踏蹄，再整群逃开，把腐土踩回硬毯。'],
  gift: ['拾孢人', '拾孢人走过的地方，路会自己长出来；安静靠近，他会分你一撮厚孢。'],
  sporefall: ['孢雨', '风每八分钟转一次；晨风带孢雨，绿光顺风垂下，落地长成一条新伞带。'],
  'sporefall-grown': ['孢雨成路', '孢雨落下的地方，几十朵小伞同时张开。'],
};
function first(state, key) {
  if (state.firsts.includes(key)) return;
  if (!FIRSTS[key]) return;
  state.firsts.push(key);
  addJournal(state, `first-${key}`, FIRSTS[key][0], FIRSTS[key][1]);
  emit(state, `journal:${key}`);
}

export function init(params, spec, seed) {
  const world = E.loadWorld(spec);
  const cfg = {
    speed: num(params, 'player_speed', 6.2),
    jump: num(params, 'jump_speed', 8),
    bounceMax: num(params, 'bounce_max', 16),
    breathMax: num(params, 'breath_max', 100),
    breathRegen: num(params, 'breath_regen', 18),
    breathStill: num(params, 'breath_still_regen', 26),
    sporeMax: Math.round(num(params, 'spore_max', 5)),
    sacBonus: Math.round(num(params, 'sac_bonus', 3)),
    sowRange: num(params, 'sow_range', 12),
    matGrowTicks: Math.round(num(params, 'mat_grow_s', 10) * T),
    rotGrowTicks: Math.round(num(params, 'rot_grow_s', 6) * T),
    mossGrowTicks: Math.round(num(params, 'mat_grow_s', 10) * 2 * T),
    capSoftTicks: Math.round(num(params, 'cap_soft_s', 150) * T),
    capCollapseTicks: Math.round(num(params, 'cap_collapse_s', 210) * T),
    sporefallEvery: Math.round(num(params, 'sporefall_every_s', 480) * T),
    windturnTicks: Math.round(num(params, 'windturn_s', 480) * T),
    collapseEvery: Math.round(num(params, 'collapse_every_s', 240) * T),
    herdCount: Math.round(num(params, 'herd_count', 10)),
    spiderCount: Math.round(num(params, 'spider_count', 7)),
    jellyCount: Math.round(num(params, 'jelly_count', 6)),
    pickerCount: Math.round(num(params, 'picker_count', 4)),
    cloudCount: Math.round(num(params, 'cloud_count', 6)),
    maxHp: Math.round(num(params, 'max_hp', 3)),
    dayTicks: Math.round(num(params, 'day_s', 1920) * T),
    maxCaps: Math.round(num(params, 'max_caps', 140)),
    leapCost: 10,
    cutCost: 25,
    cutStalkCost: 45,
    hearingDay: 22,
    hearingNight: 30,
  };
  const spawn = spawnPos(world);
  const rng = E.seedRng(seed);
  const state = {
    worldId: world.id,
    rng,
    tick: 0,
    cfg,
    status: 'running',
    endReason: null,
    player: {
      body: E.makeBody({ pos: spawn.slice(), r: 0.4, h: 1.7, step: 0.55 }),
      yaw: Math.PI,
      mode: 'walk',
      hp: cfg.maxHp,
      invuln: 0,
      breath: cfg.breathMax,
      spores: cfg.sporeMax,
      sporeMax: cfg.sporeMax,
      compress: 0,
      lastAction: -999,
      lastEcho: -999,
      safe: spawn.slice(),
      home: spawn.slice(),
      knockouts: 0,
      swing: 0,
      ride: null,
      tiltX: 0,
      tiltZ: 0,
    },
    phase: 0,
    wind: windFor(0),
    caps: [],
    nextCapId: 1,
    clouds: [],
    sporefall: null,
    nextSporefall: Math.min(60 * T, cfg.sporefallEvery),
    nextCollapse: cfg.collapseEvery,
    cutJobs: [],
    bridges: [],
    nextBridgeId: 1,
    dusts: [],
    puffs: [],
    echoRings: [],
    noises: [],
    paint: {},
    paintVersion: 0,
    paintDirty: false,
    trample: {},
    gone: [],
    goneVer: 0,
    drawCd: {},
    read: [],
    journal: [],
    firsts: [],
    blade: false,
    rein: false,
    lightfoot: false,
    goalDone: false,
    events: [],
    marks: [],
    tip: null,
    lastCollapse: null,
    spawnPoint: spawn.slice(),
    herds: [],
    spiders: [],
    jellies: [],
    pickers: [],
  };
  addJournal(state, 'wake', '醒来', '你在苗圃的菌床上醒来。风把孢子吹向哪里，路就长到哪里。按 J 播孢，按 Space 起跳 / 压伞。');
  spawnWorldLife(state, world);
  return state;
}

function findLand(state, world, biome, near, radius, tries = 30) {
  for (let k = 0; k < tries; k++) {
    let x;
    let z;
    if (near) {
      const a = E.rand(state) * Math.PI * 2;
      const r = E.rand(state) * radius;
      x = near[0] + Math.sin(a) * r;
      z = near[1] + Math.cos(a) * r;
    } else {
      x = 10 + E.rand(state) * Math.max(1, world.sizeM[0] - 20);
      z = 10 + E.rand(state) * Math.max(1, world.sizeM[1] - 20);
    }
    if (x < 2 || z < 2 || x > world.sizeM[0] - 2 || z > world.sizeM[1] - 2) continue;
    if (biome && E.biomeAt(world, x, z) !== biome) continue;
    const h = E.columnHeight(world, x, z);
    if (!Number.isFinite(h) || h < world.waterLevel + 0.4 || h > 1e4) continue;
    return [x, z];
  }
  return null;
}

function spawnWorldLife(state, world) {
  const cfg = state.cfg;
  const spawn = [state.spawnPoint[0], state.spawnPoint[2]];
  const herdBiomes = ['nursery', 'colonnade', 'dustplain'];
  for (let i = 0; i < cfg.herdCount; i++) {
    const at = findLand(state, world, herdBiomes[i % herdBiomes.length], i === 0 ? spawn : null, i === 0 ? 100 : 0, 40) || findLand(state, world, null, null, 0, 40);
    if (!at) continue;
    const n = 5 + E.randInt(state, 4);
    const members = [];
    for (let k = 0; k < n; k++) {
      const off = [(E.rand(state) * 2 - 1) * 5, (E.rand(state) * 2 - 1) * 5];
      const x = at[0] + off[0];
      const z = at[1] + off[1];
      const y = E.topAt(world, x, z, Infinity, goneSet(state));
      members.push({ id: `herd${i + 1}-${k}`, off, alive: true, yaw: 0, body: E.makeBody({ pos: [x, Number.isFinite(y) ? y : 1, z], r: 0.8, h: 1.6, step: 0.6, mass: 4 }) });
    }
    state.herds.push({ id: `herd${i + 1}`, home: at.slice(), center: at.slice(), goal: at.slice(), state: 'graze', t: 0, fleeDir: [1, 0], members });
  }
  const silks = [...E.objectsOfKind(world, 'silk'), ...E.objectsOfKind(world, 'silkline')];
  for (let i = 0; i < cfg.spiderCount; i++) {
    let at = null;
    let silkId = null;
    if (silks.length) {
      const o = silks[i % silks.length];
      at = [o.pos[0], o.pos[2]];
      silkId = o.id;
    }
    if (!at) {
      const biome = i % 2 ? 'colonnade' : 'rotfen';
      at = findLand(state, world, biome, null, 0, 30) || findLand(state, world, null, null, 0, 30);
    }
    if (!at) continue;
    const y = E.topAt(world, at[0], at[1], Infinity, goneSet(state));
    const body = E.makeBody({ pos: [at[0], Number.isFinite(y) ? y : 1, at[1]], r: 0.45, h: 0.8, step: 0.5 });
    state.spiders.push({ id: `spider${i + 1}`, body, home: at.slice(), yaw: 0, state: 'idle', t: 0, attention: 0, target: null, hits: 0, stun: 0, dead: false, cooldown: 0, silkId, lastHeard: -999, called: false, wander: at.slice() });
  }
  for (let i = 0; i < cfg.jellyCount; i++) {
    const at = findLand(state, world, i % 2 ? 'cliff' : 'colonnade', null, 0, 30) || findLand(state, world, null, null, 0, 30);
    if (!at) continue;
    const ground = E.topAt(world, at[0], at[1], Infinity, goneSet(state));
    const baseY = (Number.isFinite(ground) ? ground : 1) + 20 + E.rand(state) * 15;
    state.jellies.push({ id: `jelly${i + 1}`, x: at[0], z: at[1], y: baseY, baseY, size: [6, 2, 6], ventOffset: E.randInt(state, 90 * T), dead: false, state: 'drift' });
  }
  for (let i = 0; i < cfg.pickerCount; i++) {
    const at = findLand(state, world, ['nursery', 'dustplain', 'colonnade'][i % 3], null, 0, 30) || findLand(state, world, null, null, 0, 30);
    if (!at) continue;
    const y = E.topAt(world, at[0], at[1], Infinity, goneSet(state));
    const body = E.makeBody({ pos: [at[0], Number.isFinite(y) ? y : 1, at[1]], r: 0.4, h: 1.7, step: 0.55 });
    state.pickers.push({ id: `picker${i + 1}`, body, home: at.slice(), goal: at.slice(), state: 'walk', t: 0, giftAt: 0, yaw: 0, flee: 0, sowAt: state.tick + E.randInt(state, 6 * T) });
  }
  for (let i = 0; i < cfg.cloudCount; i++) {
    const at = findLand(state, world, null, null, 0, 30) || spawn;
    const ground = E.topAt(world, at[0], at[1], Infinity, goneSet(state));
    state.clouds.push({ id: `cloud${i + 1}`, x: at[0], z: at[1], y: (Number.isFinite(ground) ? ground : 1) + 2.5 + E.rand(state) * 4, seedDist: 0 });
  }
}

function capTop(cap) {
  return cap.base + cap.h - (cap.state === 'soft' ? 0.2 : 0);
}

function capUnder(state, pos) {
  let best = null;
  let bd = 0.75;
  for (const cap of state.caps) {
    if (cap.state === 'growing') continue;
    const top = capTop(cap);
    const d = Math.abs(pos[1] - top);
    if (d < bd && Math.hypot(pos[0] - cap.x, pos[2] - cap.z) <= cap.r + 0.25) {
      bd = d;
      best = cap;
    }
  }
  return best;
}

function capBoxesNear(state, pos, radius) {
  const out = [];
  for (const cap of state.caps) {
    if (cap.state === 'growing') continue;
    if (Math.abs(cap.x - pos[0]) > radius + cap.r || Math.abs(cap.z - pos[2]) > radius + cap.r) continue;
    const top = capTop(cap);
    out.push({ min: [cap.x - cap.r, top - 1.2, cap.z - cap.r], max: [cap.x + cap.r, top, cap.z + cap.r] });
  }
  for (const b of state.bridges) {
    if (Math.abs(b.x - pos[0]) > radius + b.hx || Math.abs(b.z - pos[2]) > radius + b.hz) continue;
    out.push({ min: [b.x - b.hx, b.top - 0.8, b.z - b.hz], max: [b.x + b.hx, b.top, b.z + b.hz] });
  }
  return out;
}

function addCap(state, world, x, z, opts = {}) {
  if (state.caps.length >= state.cfg.maxCaps) return null;
  if (state.caps.some((c) => Math.hypot(c.x - x, c.z - z) < 2.0)) return null;
  const base = E.topAt(world, x, z, Infinity, goneSet(state));
  if (!Number.isFinite(base) || base > 1e4) return null;
  const r = opts.r ?? (state.forceCapR ?? (1.8 + E.rand(state) * 1.2));
  const h = opts.h ?? (state.forceCapH ?? (4 + E.rand(state) * 2));
  const grow = opts.growTicks ?? Math.round(4 * T);
  const cap = {
    id: `cap${state.nextCapId++}`,
    x, z, base, h, r,
    born: state.tick,
    growAt: state.tick + grow,
    softAt: state.tick + grow + (opts.softTicks ?? state.cfg.capSoftTicks),
    collapseAt: state.tick + grow + (opts.collapseTicks ?? state.cfg.capCollapseTicks),
    state: 'growing',
    mat: opts.mat ?? matAt(state, world, x, z),
    fromPlayer: !!opts.fromPlayer,
    stalkId: opts.stalkId ?? null,
    color: opts.color ?? '#bfe8c8',
    eaten: 0,
    warn: false,
  };
  if (grow <= 0) cap.state = 'standing';
  state.caps.push(cap);
  return cap;
}

function collapseCap(state, world, cap, index) {
  if (index >= 0) state.caps.splice(index, 1);
  else {
    const j = state.caps.indexOf(cap);
    if (j >= 0) state.caps.splice(j, 1);
  }
  const top = cap.base + cap.h;
  const pl = state.player;
  const b = pl.body;
  if (Math.hypot(b.pos[0] - cap.x, b.pos[2] - cap.z) <= 6 && b.pos[1] < top - 0.2) hurt(state, 3, 'crush');
  for (const sp of state.spiders) {
    if (sp.dead) continue;
    if (Math.hypot(sp.body.pos[0] - cap.x, sp.body.pos[2] - cap.z) <= 6 && sp.body.pos[1] < top) {
      sp.dead = true;
      emit(state, 'spider-crushed');
    }
  }
  for (const h of state.herds) {
    for (const m of h.members) {
      if (!m.alive) continue;
      if (Math.hypot(m.body.pos[0] - cap.x, m.body.pos[2] - cap.z) <= 6 && m.body.pos[1] < top) m.alive = false;
    }
  }
  for (const p of state.pickers) {
    if (Math.hypot(p.body.pos[0] - cap.x, p.body.pos[2] - cap.z) <= 6) p.flee = 4 * T;
  }
  const ci = cellIndex(world, cap.x, cap.z);
  if (ci >= 0) {
    const cx = ci % world.W;
    const cz = Math.floor(ci / world.W);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx >= 0 && nz >= 0 && nx < world.W && nz < world.D) setPaint(state, nz * world.W + nx, 'rot');
      }
    }
  }
  state.dusts.push({ x: cap.x, z: cap.z, y: top - 1, until: state.tick + 5 * T });
  addNoise(state, [cap.x, top, cap.z], 8);
  state.lastCollapse = { x: cap.x, z: cap.z, t: state.tick };
  emit(state, 'collapse');
  first(state, 'collapse');
}

function addNoise(state, pos, loud) {
  if (!(loud > 0)) return;
  const y = Number.isFinite(pos[1]) ? pos[1] : 0;
  state.noises.push({ x: pos[0], z: pos[2], loud, t: state.tick });
  if (state.noises.length > 60) state.noises.shift();
  state.echoRings.push({ x: pos[0], y, z: pos[2], born: state.tick, loud });
  if (state.echoRings.length > 30) state.echoRings.shift();
}

function stepEchoRings(state) {
  state.echoRings = state.echoRings.filter((r) => state.tick - r.born < 35);
  state.noises = state.noises.filter((n) => state.tick - n.t < 12);
  state.puffs = state.puffs.filter((p) => p.until > state.tick);
  state.dusts = state.dusts.filter((d) => d.until > state.tick);
}

function burstSpore(state, world, x, y, z) {
  state.puffs.push({ x, y: Number.isFinite(y) ? y : 1, z, until: state.tick + 3 * T, r: 4 });
  addNoise(state, [x, Number.isFinite(y) ? y : 1, z], 12);
  emit(state, 'sow-burst');
}

function doSow(state, world, b) {
  const pl = state.player;
  if (pl.spores <= 0) {
    emit(state, 'no-spore');
    return;
  }
  const f = E.forward(pl.yaw);
  const tx = clamp(b.pos[0] + f[0] * state.cfg.sowRange, 2, world.sizeM[0] - 2);
  const tz = clamp(b.pos[2] + f[2] * state.cfg.sowRange, 2, world.sizeM[1] - 2);
  pl.spores--;
  emit(state, 'verb:sow');
  pl.lastAction = state.tick;
  if (isNight(state)) {
    emit(state, 'dew-no-sprout');
    return;
  }
  let hitEnt = false;
  for (const sp of state.spiders) {
    if (!sp.dead && Math.hypot(sp.body.pos[0] - tx, sp.body.pos[2] - tz) < 2.5) hitEnt = true;
  }
  for (const h of state.herds) {
    for (const m of h.members) {
      if (m.alive && Math.hypot(m.body.pos[0] - tx, m.body.pos[2] - tz) < 2.5) hitEnt = true;
    }
  }
  const top = E.topAt(world, tx, tz, Infinity, goneSet(state));
  const ground = Number.isFinite(top) ? top : 0;
  const mat = matAt(state, world, tx, tz);
  const solid = E.objectsNear(world, tx, tz, 1.5).find((o) => o.solid && !isGone(state, o.id));
  if (hitEnt || solid || mat === 'stone' || mat === 'dust' || mat === 'water' || mat === null || ground < world.waterLevel - 0.4) {
    burstSpore(state, world, tx, ground, tz);
    if (mat === 'water') emit(state, 'sow-water');
    return;
  }
  if (!WET[mat]) {
    burstSpore(state, world, tx, ground, tz);
    return;
  }
  const grow = mat === 'rot' ? state.cfg.rotGrowTicks : mat === 'moss' ? state.cfg.mossGrowTicks : state.cfg.matGrowTicks;
  const h = mat === 'rot' ? 6 + E.rand(state) * 3 : 4 + E.rand(state) * 2;
  const stand = mat === 'rot' ? 45 * T : 75 * T;
  const cap = addCap(state, world, tx, tz, { mat, h: state.forceCapH ?? h, growTicks: grow, softTicks: Math.max(1, stand - 5 * T), collapseTicks: stand, fromPlayer: true, color: '#c8f0d0' });
  if (cap) {
    emit(state, 'sow-grow');
    first(state, 'sprout');
  } else burstSpore(state, world, tx, ground, tz);
}

function doDraw(state, world, b) {
  emit(state, 'verb:draw');
  const pl = state.player;
  const o = nearestInteractable(state, world, b, ['gillsfan', 'puff', 'carved', 'bed', 'sac', 'hookblade', 'rein'], 3.5);
  if (!o) {
    emit(state, 'nothing');
    return;
  }
  if (o.kind === 'carved') {
    const rule = o.props?.rule || '风、回声与腐落';
    const text = RULE_TEXT[rule] || '刻皮上写着：风决定孢子去哪，声音决定谁来找你，长出来的东西都会烂。';
    const fresh = addJournal(state, o.id, `刻皮：${rule}`, text);
    if (!state.read.includes(o.id)) state.read.push(o.id);
    emit(state, fresh ? 'read' : 'reread');
    first(state, 'echo');
    return;
  }
  if (o.kind === 'bed') {
    pl.spores = Math.min(pl.sporeMax, pl.spores + 2);
    pl.home = [o.pos[0], o.pos[1] + 0.2, o.pos[2]];
    emit(state, 'rest');
    return;
  }
  if (o.kind === 'gillsfan' || o.kind === 'puff') {
    if ((state.drawCd[o.id] || 0) > state.tick) {
      emit(state, 'empty-gills');
      return;
    }
    pl.spores = Math.min(pl.sporeMax, pl.spores + 2);
    state.drawCd[o.id] = state.tick + 40 * T;
    state.puffs.push({ x: o.pos[0], y: o.pos[1] + 1, z: o.pos[2], until: state.tick + 2 * T, r: 3 });
    addNoise(state, o.pos, 3);
    emit(state, 'draw-spores');
    return;
  }
  if (o.kind === 'sac') {
    pl.sporeMax = Math.min(state.cfg.sporeMax + state.cfg.sacBonus, pl.sporeMax + state.cfg.sacBonus);
    pl.spores = pl.sporeMax;
    markGone(state, o.id);
    addJournal(state, 'find-sac', '厚孢囊', '厚孢囊把孢子上限提高了。');
    emit(state, 'find-sac');
    return;
  }
  emit(state, 'nothing');
}

const RULE_TEXT = {
  '风与孢雨': '风每八分钟转一次：晨东风带孢雨，白日西风，黄昏南风最急，夜里静而结露，孢子不生根。',
  '风、回声与腐落': '声音沿菌毯传得很远；腐土无声；长出来的伞会软、会塌。',
  '腐落': '伞立两分半就软，三分半塌；塌下的伞把地面变成腐土，腐土上孢子六息生根、长到九米，但只站四十五息。',
};

function nearestInteractable(state, world, b, kinds, reach) {
  let best = null;
  let bd = Infinity;
  for (const o of E.objectsNear(world, b.pos[0], b.pos[2], reach + 2)) {
    if (isGone(state, o.id)) continue;
    if (kinds && !kinds.includes(o.kind)) continue;
    if (Math.abs(o.pos[1] - b.pos[1]) > 4) continue;
    const d = E.distXZ(o.pos, b.pos) - Math.max(o.size[0], o.size[2]) / 2;
    if (d < bd && d <= reach) {
      bd = d;
      best = o;
    }
  }
  return best;
}

function doCut(state, world, b) {
  const pl = state.player;
  emit(state, 'verb:cut');
  const silk = E.objectsNear(world, b.pos[0], b.pos[2], 3.5, 'silkline').find((o) => !isGone(state, o.id) && Math.abs(o.pos[1] - b.pos[1]) < 4);
  if (silk) {
    if (pl.breath < state.cfg.cutCost) {
      emit(state, 'no-breath');
      return;
    }
    pl.breath -= state.cfg.cutCost;
    pl.lastAction = state.tick;
    markGone(state, silk.id);
    addNoise(state, silk.pos, 10);
    for (const sp of state.spiders) {
      if (!sp.dead && Math.hypot(sp.body.pos[0] - silk.pos[0], sp.body.pos[2] - silk.pos[2]) < 8) {
        sp.stun = Math.max(sp.stun, 2 * T);
        sp.state = 'recover';
        sp.t = 2 * T;
      }
    }
    emit(state, 'silk-snap');
    first(state, 'spider');
    return;
  }
  const stalk = E.objectsNear(world, b.pos[0], b.pos[2], 4.5, 'giantstalk').find((o) => !isGone(state, o.id));
  if (stalk) {
    if (state.cutJobs.some((j) => j.id === stalk.id)) return;
    if (pl.breath < state.cfg.cutStalkCost) {
      emit(state, 'no-breath');
      return;
    }
    pl.breath -= state.cfg.cutStalkCost;
    pl.lastAction = state.tick;
    state.cutJobs.push({ id: stalk.id, at: state.tick + Math.round(1.2 * T) });
    addNoise(state, stalk.pos, 10);
    emit(state, 'cut-stalk');
    return;
  }
  const sp = state.spiders.find((s) => !s.dead && E.distXZ(s.body.pos, b.pos) < 3.5 && Math.abs(s.body.pos[1] - b.pos[1]) < 2.5);
  if (sp) {
    if (pl.breath < state.cfg.cutCost) {
      emit(state, 'no-breath');
      return;
    }
    pl.breath -= state.cfg.cutCost;
    pl.lastAction = state.tick;
    sp.hits++;
    sp.stun = Math.max(sp.stun, Math.round(0.4 * T));
    sp.state = 'recover';
    sp.t = Math.round(0.8 * T);
    addNoise(state, sp.body.pos, 10);
    if (sp.hits >= 3) {
      sp.dead = true;
      emit(state, 'spider-kill');
    } else emit(state, 'spider-hit');
    return;
  }
  if (pl.breath < state.cfg.cutCost) {
    emit(state, 'no-breath');
    return;
  }
  pl.breath -= state.cfg.cutCost;
  pl.lastAction = state.tick;
  addNoise(state, b.pos, 10);
}

function hurt(state, amount, why) {
  const pl = state.player;
  if (pl.invuln > 0) return false;
  pl.hp -= amount;
  if (pl.hp < 0) pl.hp = 0;
  pl.invuln = Math.round(0.9 * T);
  emit(state, why);
  return true;
}

function knockout(state, world) {
  const pl = state.player;
  pl.knockouts++;
  const beds = E.objectsNear(world, pl.body.pos[0], pl.body.pos[2], 400, 'bed');
  const at = beds.length ? [beds[0].pos[0], beds[0].pos[1] + 0.5, beds[0].pos[2]] : pl.home;
  pl.body.pos = at.slice();
  pl.body.vel = [0, 0, 0];
  pl.body.onGround = true;
  pl.hp = state.cfg.maxHp;
  pl.invuln = 3 * T;
  pl.spores = pl.sporeMax;
  pl.compress = 0;
  pl.ride = null;
  for (const cap of state.caps) if (cap.fromPlayer) cap.collapseAt = Math.min(cap.collapseAt, state.tick + 2);
  emit(state, 'knockout');
}

function stepPlayer(state, world, inp) {
  const pl = state.player;
  const b = pl.body;
  const cfg = state.cfg;
  if (pl.invuln > 0) pl.invuln--;
  if (pl.swing > 0) pl.swing--;
  if (state.tick - pl.lastAction > T) {
    const rate = (inp.moving ? cfg.breathRegen : cfg.breathStill) / T;
    pl.breath = Math.min(cfg.breathMax, pl.breath + rate);
  }
  if (inp.pressed.b) doSow(state, world, b);
  if (inp.pressed.y) doDraw(state, world, b);
  if (inp.pressed.x && state.blade) doCut(state, world, b);
  if (inp.pressed.x && !state.blade) emit(state, 'no-blade');

  const m = matAt(state, world, b.pos[0], b.pos[2]);
  const cap = capUnder(state, b.pos);
  let flesh = !!cap;
  if (!flesh) flesh = !!fleshAt(state, world, b.pos);
  const soft = cap && cap.state === 'soft';

  if (inp.held.a && b.onGround && flesh) {
    pl.compress = Math.min(28, pl.compress + 1);
  } else if (pl.compress > 0 && !inp.held.a) {
    const c = pl.compress;
    pl.compress = 0;
    if (b.onGround) {
      if (pl.breath >= cfg.leapCost) {
        pl.breath -= cfg.leapCost;
        pl.lastAction = state.tick;
        let v = cfg.jump + (cfg.bounceMax - cfg.jump) * Math.min(1, c / (0.9 * T));
        if (soft) v *= 0.4;
        if (isNight(state) && cap) v *= 0.6;
        b.vel[1] = Math.min(cfg.bounceMax, v);
        b.onGround = false;
        emit(state, 'verb:leap');
        emit(state, 'bounce');
        addNoise(state, b.pos, 6);
        first(state, 'bounce');
      } else emit(state, 'no-breath');
    }
  } else if (inp.pressed.a && !flesh && b.onGround) {
    if (pl.breath >= cfg.leapCost) {
      pl.breath -= cfg.leapCost;
      pl.lastAction = state.tick;
      b.vel[1] = cfg.jump;
      b.onGround = false;
      emit(state, 'verb:leap');
      addNoise(state, b.pos, 6);
    } else emit(state, 'no-breath');
  }
  if (!b.onGround) pl.compress = 0;

  if (pl.ride) {
    const j = state.jellies.find((q) => q.id === pl.ride && !q.dead);
    if (!j) pl.ride = null;
    else {
      const tiltMax = pl.rein ? 5 : 2;
      pl.tiltX = clamp((pl.tiltX || 0) + inp.move[0] * 2 * E.DT, -tiltMax, tiltMax);
      pl.tiltZ = clamp((pl.tiltZ || 0) + inp.move[1] * 2 * E.DT, -tiltMax, tiltMax);
      b.pos = [j.x + pl.tiltX, j.y + 0.15, j.z + pl.tiltZ];
      b.vel = [0, 0, 0];
      b.onGround = true;
      pl.mode = 'ride';
      if (inp.pressed.a) {
        pl.ride = null;
        b.vel[1] = cfg.jump;
        b.onGround = false;
        emit(state, 'verb:leap');
      }
      return;
    }
  }

  if (inp.moving) pl.yaw = E.turnToward(pl.yaw, Math.atan2(inp.move[0], inp.move[1]), 14 * E.DT);
  const floor = E.topAt(world, b.pos[0], b.pos[2], b.pos[1] + 0.6, goneSet(state));
  const depth = world.waterLevel - (Number.isFinite(floor) ? floor : 0);
  const swim = depth > 1.1 && b.pos[1] < world.waterLevel - 0.2;
  let speed = cfg.speed;
  if (m === 'rot') speed *= 0.7;
  else if (m === 'moss') speed *= 0.5;
  if (swim) speed = 2.4;
  if (isNight(state) && cap) speed *= 0.85;
  const tx = inp.move[0] * speed;
  const tz = inp.move[1] * speed;
  const accel = (b.onGround ? 40 : 10) * E.DT;
  b.vel[0] = E.approach(b.vel[0], tx, accel);
  b.vel[2] = E.approach(b.vel[2], tz, accel);
  if (swim) {
    if (inp.pressed.a) b.vel[1] = cfg.jump * 0.8;
    else b.vel[1] = clamp((world.waterLevel - 0.7 - b.pos[1]) * 4, -3, 3) + world.gravity * E.DT;
  }
  E.moveBody(world, b, capBoxesNear(state, b.pos, 45), E.DT, goneSet(state));
  const m2 = matAt(state, world, b.pos[0], b.pos[2]);
  pl.mode = swim ? 'swim' : !b.onGround ? 'air' : 'walk';
  if (b.landed) {
    const softLand = !!capUnder(state, b.pos) || m2 === 'rot' || m2 === 'flesh' || m2 === 'water' || b.submerged;
    let eff = b.fallHeight - (softLand ? 4 : 0);
    if (m2 === 'water' || b.submerged) eff = 0;
    if (eff >= 8) hurt(state, eff >= 20 ? 2 : 1, 'fall');
  }
  const spd = Math.hypot(b.vel[0], b.vel[2]);
  if (b.onGround && !swim && spd > 2.5 && state.tick - pl.lastEcho >= 8) {
    let loud = MAT_LOUD[m2] ?? 1;
    if (pl.lightfoot) loud *= 0.5;
    if (loud > 0) {
      addNoise(state, b.pos, loud);
      first(state, 'echo');
    }
    pl.lastEcho = state.tick;
  }
  if (b.onGround && !swim && state.tick % 15 === 0) pl.safe = b.pos.slice();
  if (b.pos[1] < world.waterLevel - 30) {
    b.pos = pl.safe.slice();
    b.vel = [0, 0, 0];
    emit(state, 'washed');
  }
  if (state.tick % 4 === 0) pickUpFinds(state, world, b);
  if (state.tick % 20 === 0) {
    const bed = E.objectsNear(world, b.pos[0], b.pos[2], 5, 'bed')[0];
    if (bed) pl.home = [bed.pos[0], bed.pos[1] + 0.2, bed.pos[2]];
  }
  if (pl.hp <= 0) knockout(state, world);
}

function fleshAt(state, world, pos) {
  for (const o of E.objectsNear(world, pos[0], pos[2], 4)) {
    if (isGone(state, o.id)) continue;
    if (!['giantstool', 'giantcap', 'smallcap', 'moorcap', 'bridgecap'].includes(o.kind)) continue;
    const top = o.pos[1] + o.size[1];
    if (Math.abs(top - pos[1]) < 0.8 && Math.hypot(o.pos[0] - pos[0], o.pos[2] - pos[2]) < Math.max(o.size[0], o.size[2]) / 2 + 0.5) return o;
  }
  return null;
}

function pickUpFinds(state, world, b) {
  const pl = state.player;
  for (const o of E.objectsNear(world, b.pos[0], b.pos[2], 4.5)) {
    if (isGone(state, o.id)) continue;
    if (Math.abs(o.pos[1] - b.pos[1]) > 3) continue;
    const d = E.distXZ(o.pos, b.pos);
    if (o.kind === 'hookblade' && d < 2) {
      state.blade = true;
      markGone(state, o.id);
      addJournal(state, 'find-blade', '钩刃', '钩刃解锁「割」：砍断巨伞柄、割断丝线，把伞放倒成桥。按 K 割。');
      emit(state, 'find-blade');
      first(state, 'spider');
    } else if (o.kind === 'sac' && d < 2) {
      pl.sporeMax = Math.min(state.cfg.sporeMax + state.cfg.sacBonus, pl.sporeMax + state.cfg.sacBonus);
      pl.spores = pl.sporeMax;
      markGone(state, o.id);
      addJournal(state, 'find-sac', '厚孢囊', '厚孢囊把孢子上限提高了。');
      emit(state, 'find-sac');
    } else if (o.kind === 'rein' && d < 2) {
      pl.rein = true;
      markGone(state, o.id);
      addJournal(state, 'find-rein', '缰丝', '缰丝：骑浮蕈时能偏得更多。');
      emit(state, 'find-rein');
    } else if (o.kind === 'bed' && o.props?.find === 'moss' && !state.lightfoot && d < 3) {
      state.lightfoot = true;
      addJournal(state, 'find-moss', '轻足苔', '轻足苔把走路的回声减半。');
      emit(state, 'find-moss');
    }
  }
}

function stepCaps(state, world) {
  const pl = state.player;
  const b = pl.body;
  for (let k = state.caps.length - 1; k >= 0; k--) {
    const cap = state.caps[k];
    if (cap.state === 'growing' && state.tick >= cap.growAt) {
      cap.state = 'standing';
      const top = capTop(cap);
      if (Math.hypot(b.pos[0] - cap.x, b.pos[2] - cap.z) <= cap.r + 0.3 && b.pos[1] < top - 0.05 && b.pos[1] > cap.base - 1.2) {
        b.pos[1] = top;
        b.vel[1] = 0;
        b.onGround = true;
        emit(state, 'cap-lift');
        first(state, 'sprout');
      }
      if (Math.hypot(cap.x - b.pos[0], cap.z - b.pos[2]) < 60) emit(state, 'cap-grown');
    }
    if (cap.state === 'standing' && state.tick >= cap.softAt) {
      cap.state = 'soft';
      cap.warn = true;
    }
    if (state.tick >= cap.collapseAt) collapseCap(state, world, cap, k);
  }
}

function stepClouds(state, world) {
  if (!state.clouds.length) return;
  const w = windVec(state);
  for (const c of state.clouds) {
    const dx = w[0] * 0.55 * E.DT;
    const dz = w[1] * 0.55 * E.DT;
    c.x += dx;
    c.z += dz;
    c.seedDist += Math.hypot(dx, dz);
    if (c.x < 4) c.x = world.sizeM[0] - 4;
    else if (c.x > world.sizeM[0] - 4) c.x = 4;
    if (c.z < 4) c.z = world.sizeM[1] - 4;
    else if (c.z > world.sizeM[1] - 4) c.z = 4;
    if (state.tick % 15 === 0) {
      const g = E.columnHeight(world, c.x, c.z);
      c.y = (Number.isFinite(g) ? g : 0) + 2.5 + 1.2 * Math.sin(state.tick / 40 + c.x * 0.1);
    }
    if (c.seedDist >= 10) {
      c.seedDist = 0;
      if (state.caps.length < state.cfg.maxCaps && !isNight(state)) {
        const m = matAt(state, world, c.x, c.z);
        if (WET[m] && E.rand(state) < 0.45) {
          const cap = addCap(state, world, c.x, c.z, { growTicks: Math.round(4 * T), softTicks: state.cfg.capSoftTicks, collapseTicks: state.cfg.capCollapseTicks, mat: m });
          if (cap) {
            emit(state, 'sprout-cloud');
            first(state, 'sprout');
          }
        }
      }
    }
  }
}

function stepSporefall(state, world) {
  if (!state.sporefall) return;
  const sf = state.sporefall;
  if (!sf.grown && state.tick >= sf.growAt) {
    sf.grown = true;
    let n = 0;
    if (!isNight(state)) {
      for (const s of sf.seeds) {
        const m = matAt(state, world, s[0], s[1]);
        if (WET[m]) {
          const cap = addCap(state, world, s[0], s[1], { growTicks: Math.round(3 * T), softTicks: state.cfg.capSoftTicks, collapseTicks: state.cfg.capCollapseTicks, mat: m });
          if (cap) n++;
        }
      }
    }
    if (n) {
      emit(state, 'sporefall-grown');
      first(state, 'sporefall-grown');
    }
  }
  if (state.tick >= sf.until) state.sporefall = null;
}

function stepEvents(state, world) {
  if (state.tick >= state.nextSporefall) {
    state.nextSporefall = state.tick + state.cfg.sporefallEvery;
    const w = windVec(state);
    const p = state.player.body.pos;
    const wl = Math.hypot(w[0], w[1]) || 1;
    const cx = clamp(p[0] + w[0] / wl * 60, 8, world.sizeM[0] - 8);
    const cz = clamp(p[2] + w[1] / wl * 60, 8, world.sizeM[1] - 8);
    const seeds = [];
    const perp = [-w[1] / wl, w[0] / wl];
    for (let i = 0; i < 14; i++) {
      const t = (E.rand(state) * 2 - 1) * 60;
      const d = 10 + E.rand(state) * 30;
      seeds.push([clamp(cx + perp[0] * t + w[0] / wl * d, 4, world.sizeM[0] - 4), clamp(cz + perp[1] * t + w[1] / wl * d, 4, world.sizeM[1] - 4)]);
    }
    state.sporefall = { x: cx, z: cz, start: state.tick, until: state.tick + 70 * T, growAt: state.tick + 45 * T, seeds, grown: false };
    emit(state, 'sporefall');
    first(state, 'sporefall');
  }
  if (state.tick >= state.nextCollapse) {
    state.nextCollapse = state.tick + state.cfg.collapseEvery;
    const p = state.player.body.pos;
    let best = null;
    let bd = Infinity;
    for (const cap of state.caps) {
      if (cap.state === 'growing') continue;
      const d = Math.hypot(cap.x - p[0], cap.z - p[2]);
      if (d < bd) {
        bd = d;
        best = cap;
      }
    }
    if (best) {
      best.collapseAt = Math.min(best.collapseAt, state.tick + Math.round(0.5 * T));
      best.warn = true;
      emit(state, 'collapse-warn');
    } else state.nextCollapse = state.tick + 30 * T;
  }
}

function stepCutJobs(state, world) {
  for (let i = state.cutJobs.length - 1; i >= 0; i--) {
    const job = state.cutJobs[i];
    if (state.tick < job.at) continue;
    state.cutJobs.splice(i, 1);
    const stalk = E.objectById(world, job.id);
    if (!stalk) continue;
    markGone(state, job.id);
    emit(state, 'cut-done');
    const caps = state.caps.filter((c) => c.stalkId === job.id);
    for (const c of caps) {
      const idx = state.caps.indexOf(c);
      if (idx >= 0) collapseCap(state, world, c, idx);
    }
    const gc = E.objectsNear(world, stalk.pos[0], stalk.pos[2], 20, 'giantcap')[0];
    if (gc) markGone(state, gc.id);
    const top = E.topAt(world, stalk.pos[0], stalk.pos[2], Infinity, goneSet(state)) + 1.0;
    state.bridges.push({ id: `br${state.nextBridgeId++}`, x: stalk.pos[0], z: stalk.pos[2], top, hx: 12, hz: 4, until: state.tick + 60 * T });
  }
  state.bridges = state.bridges.filter((b) => b.until > state.tick);
}

function stepHerds(state, world) {
  const pl = state.player;
  const ppos = pl.body.pos;
  for (let hi = 0; hi < state.herds.length; hi++) {
    const h = state.herds[hi];
    const centerPos = [h.center[0], 0, h.center[1]];
    const near = E.distXZ(centerPos, ppos) <= 220;
    if (!near && !E.awake(centerPos, ppos, 220, state.tick, 10, hi)) continue;
    const dt = near ? 1 : 10;
    if (state.tick % 5 === hi % 5) {
      let threat = null;
      for (const n of state.noises) {
        if (n.loud >= 6 && state.tick - n.t < 15 && Math.hypot(n.x - h.center[0], n.z - h.center[1]) < 30) {
          threat = [n.x, n.z];
          break;
        }
      }
      if (!threat && state.lastCollapse && state.tick - state.lastCollapse.t < 20 && Math.hypot(state.lastCollapse.x - h.center[0], state.lastCollapse.z - h.center[1]) < 40) threat = [state.lastCollapse.x, state.lastCollapse.z];
      if (threat && h.state !== 'flee' && h.state !== 'warn') {
        h.state = 'warn';
        h.t = 21;
        const dx = h.center[0] - threat[0];
        const dz = h.center[1] - threat[1];
        const l = Math.hypot(dx, dz) || 1;
        h.fleeDir = [dx / l, dz / l];
        emit(state, 'stampede-warn');
      }
    }
    if (h.state === 'warn') {
      h.t -= dt;
      if (h.t <= 0) {
        h.state = 'flee';
        h.t = 5 * T;
        emit(state, 'stampede');
        first(state, 'stampede');
      }
    } else if (h.state === 'flee') {
      h.t -= dt;
      h.goal = [h.center[0] + h.fleeDir[0] * 30, h.center[1] + h.fleeDir[1] * 30];
      if (h.t <= 0) {
        h.state = 'graze';
        h.goal = [h.center[0], h.center[1]];
      }
    } else {
      h.t -= dt;
      if (h.t <= 0 || Math.hypot(h.goal[0] - h.center[0], h.goal[1] - h.center[1]) < 3) {
        h.t = 4 * T;
        let cap = null;
        let bd = 80;
        for (const c of state.caps) {
          if (c.state === 'growing') continue;
          const d = Math.hypot(c.x - h.center[0], c.z - h.center[1]);
          if (d < bd) {
            bd = d;
            cap = c;
          }
        }
        if (cap) h.goal = [cap.x, cap.z];
        else {
          const at = findLand(state, world, null, h.center, 60, 6);
          h.goal = at ? at : [h.center[0], h.center[1]];
        }
      }
    }
    const speed = h.state === 'flee' ? 8 : 1.2;
    const dx = h.goal[0] - h.center[0];
    const dz = h.goal[1] - h.center[1];
    const dl = Math.hypot(dx, dz);
    if (dl > 0.05) {
      const step = Math.min(dl, speed * E.DT * dt);
      const nx = h.center[0] + dx / dl * step;
      const nz = h.center[1] + dz / dl * step;
      const gh = E.columnHeight(world, nx, nz);
      if (Number.isFinite(gh) && gh > world.waterLevel + 0.3 && gh < 1e4) h.center = [nx, nz];
      else h.goal = [h.center[0], h.center[1]];
    }
    for (const m of h.members) {
      if (!m.alive) continue;
      const tx = h.center[0] + m.off[0];
      const tz = h.center[1] + m.off[1];
      if (dt > 1) {
        const y = E.topAt(world, tx, tz, Infinity, goneSet(state));
        m.body.pos = [tx, Number.isFinite(y) ? y : 1, tz];
        m.body.vel = [0, 0, 0];
        continue;
      }
      const mx = tx - m.body.pos[0];
      const mz = tz - m.body.pos[2];
      const ml = Math.hypot(mx, mz);
      const v = Math.min(speed + 1.5, ml * 3);
      m.body.vel[0] = ml > 0.05 ? mx / ml * v : 0;
      m.body.vel[2] = ml > 0.05 ? mz / ml * v : 0;
      if (ml > 0.3) m.yaw = Math.atan2(mx, mz);
      E.moveBody(world, m.body, [], E.DT, goneSet(state));
      if (m.body.hitWall && h.state === 'flee') m.body.vel[1] = 6;
      if (ml > 25) {
        const y = E.topAt(world, tx, tz, Infinity, goneSet(state));
        m.body.pos = [tx, Number.isFinite(y) ? y : 1, tz];
      }
      if (state.tick % 15 === (hi + Math.abs(Math.floor(m.off[0]))) % 15) {
        const ci = cellIndex(world, m.body.pos[0], m.body.pos[2]);
        if (ci >= 0) {
          const mm = matAt(state, world, m.body.pos[0], m.body.pos[2]);
          if (mm === 'rot') {
            setPaint(state, ci, 'mat');
            state.trample[ci] = state.tick + 5 * 60 * T;
            if (E.distXZ(m.body.pos, ppos) < 120) emit(state, 'trample');
          }
        }
      }
      if (state.tick % 30 === hi % 30) {
        for (const c of state.caps) {
          if (state.tick - c.born < 30 * T && Math.hypot(c.x - m.body.pos[0], c.z - m.body.pos[2]) < 2.0) {
            c.eaten = (c.eaten || 0) + 1;
            if (c.eaten >= 8 && c.fromPlayer) c.collapseAt = Math.min(c.collapseAt, state.tick + 2);
          }
        }
      }
    }
  }
}

function stepSpiders(state, world) {
  const pl = state.player;
  const ppos = pl.body.pos;
  const hearing = isNight(state) ? state.cfg.hearingNight : state.cfg.hearingDay;
  for (let i = 0; i < state.spiders.length; i++) {
    const sp = state.spiders[i];
    if (sp.dead) continue;
    const near = E.distXZ(sp.body.pos, ppos) <= 120;
    if (!near && !E.awake(sp.body.pos, ppos, 120, state.tick, 10, i)) continue;
    const dt = near ? 1 : 10;
    if (sp.stun > 0) {
      sp.stun -= dt;
      sp.body.vel[0] *= 0.7;
      sp.body.vel[2] *= 0.7;
      if (near) E.moveBody(world, sp.body, [], E.DT, goneSet(state));
      continue;
    }
    if (sp.state === 'script') {
      if (!sp.script) {
        sp.state = 'idle';
        continue;
      }
      if (state.tick >= sp.script.start) {
        const t = (state.tick - sp.script.start) / T;
        sp.body.pos[0] = sp.script.x0 + sp.script.vx * t;
        sp.body.pos[2] = sp.script.z;
        const y = E.topAt(world, sp.body.pos[0], sp.body.pos[2], Infinity, goneSet(state));
        sp.body.pos[1] = Number.isFinite(y) ? y : 1;
      }
      continue;
    }
    if (sp.cooldown > 0) sp.cooldown -= dt;
    if (state.tick % 180 === (i * 13) % 180) sp.attention = Math.max(0, sp.attention - 1);
    if (state.tick % 6 === i % 6) {
      let best = null;
      let bl = -1;
      for (const n of state.noises) {
        if (state.tick - n.t > 10) continue;
        const d = Math.hypot(n.x - sp.body.pos[0], n.z - sp.body.pos[2]);
        if (d <= hearing && n.loud > bl) {
          bl = n.loud;
          best = n;
        }
      }
      if (best && best.loud >= 2) {
        sp.attention = Math.min(6, sp.attention + 1);
        sp.target = [best.x, best.z];
        sp.lastHeard = state.tick;
        if (sp.attention >= 3 && sp.state !== 'hunt' && sp.state !== 'windup' && sp.state !== 'lunge' && sp.state !== 'recover') {
          sp.state = 'hunt';
          sp.t = 6 * T;
          emit(state, 'spider-hunt');
          if (!sp.called) {
            sp.called = true;
            let other = null;
            let od = 60;
            for (const o of state.spiders) {
              if (o === sp || o.dead) continue;
              const d = Math.hypot(o.body.pos[0] - sp.body.pos[0], o.body.pos[2] - sp.body.pos[2]);
              if (d < od) {
                od = d;
                other = o;
              }
            }
            if (other) {
              other.state = 'hunt';
              other.t = 6 * T;
              other.target = sp.target.slice();
              emit(state, 'spider-call');
            }
          }
        }
      }
    }
    let goal = null;
    let speed = 0;
    const dPlayer = E.distXZ(sp.body.pos, ppos);
    if (sp.state === 'windup') {
      sp.t -= dt;
      const dx = ppos[0] - sp.body.pos[0];
      const dz = ppos[2] - sp.body.pos[2];
      sp.yaw = Math.atan2(dx, dz);
      if (sp.t <= 0) {
        sp.state = 'lunge';
        sp.t = Math.round(0.45 * T);
        const l = Math.hypot(dx, dz) || 1;
        sp.lungeDir = [dx / l, dz / l];
        sp.body.vel[0] = dx / l * 12;
        sp.body.vel[2] = dz / l * 12;
        sp.body.vel[1] = 3;
        emit(state, 'spider-lunge');
      }
    } else if (sp.state === 'lunge') {
      sp.t -= dt;
      if (E.touching(sp.body, pl.body, 0.6) || (dPlayer < 1.8 && Math.abs(sp.body.pos[1] - ppos[1]) < 2)) {
        if (hurt(state, 1, 'bite')) {
          sp.state = 'recover';
          sp.t = Math.round(1.6 * T);
          sp.cooldown = 3 * T;
        }
      }
      if (sp.t <= 0) {
        sp.state = 'recover';
        sp.t = Math.round(1.2 * T);
      }
    } else if (sp.state === 'recover') {
      sp.t -= dt;
      speed = 1.5;
      const d = sp.lungeDir || [0, 1];
      goal = [sp.body.pos[0] - d[0] * 3, sp.body.pos[2] - d[1] * 3];
      if (sp.t <= 0) {
        sp.state = sp.attention >= 3 ? 'hunt' : 'idle';
        sp.t = 4 * T;
      }
    } else if (sp.state === 'hunt') {
      sp.t -= dt;
      if (sp.t <= 0 && state.tick - sp.lastHeard > 3 * T) {
        sp.state = 'idle';
        sp.attention = Math.max(0, sp.attention - 1);
      }
      if (dPlayer < 5.5 && Math.abs(sp.body.pos[1] - ppos[1]) < 4 && sp.cooldown <= 0) {
        sp.state = 'windup';
        sp.t = Math.round(0.7 * T);
        sp.yaw = Math.atan2(ppos[0] - sp.body.pos[0], ppos[2] - sp.body.pos[2]);
        emit(state, 'spider-windup');
        first(state, 'spider');
      } else if (sp.target) {
        goal = sp.target;
        speed = 4;
      }
    } else if (sp.state === 'idle') {
      if (dPlayer < 4.5 && sp.cooldown <= 0) {
        sp.state = 'windup';
        sp.t = Math.round(0.7 * T);
        sp.cooldown = 4 * T;
        emit(state, 'spider-windup');
        first(state, 'spider');
      } else if (dPlayer < 12) {
        goal = [ppos[0], ppos[2]];
        speed = 1.2;
      } else {
        if (sp.t <= 0) {
          sp.t = 4 * T;
          sp.wander = [sp.home[0] + (E.rand(state) * 2 - 1) * 10, sp.home[1] + (E.rand(state) * 2 - 1) * 10];
        }
        goal = sp.wander || sp.home;
        speed = 0.8;
      }
    } else if (sp.state === 'alert') {
      sp.t -= dt;
      if (sp.t <= 0) sp.state = 'idle';
    }
    if (goal && speed > 0) {
      const dx = goal[0] - sp.body.pos[0];
      const dz = goal[1] - sp.body.pos[2];
      const l = Math.hypot(dx, dz);
      const tx = l > 0.4 ? dx / l * speed : 0;
      const tz = l > 0.4 ? dz / l * speed : 0;
      sp.body.vel[0] = E.approach(sp.body.vel[0], tx, 30 * E.DT);
      sp.body.vel[2] = E.approach(sp.body.vel[2], tz, 30 * E.DT);
      if (l > 0.4) sp.yaw = Math.atan2(dx, dz);
    } else if (sp.state !== 'lunge') {
      sp.body.vel[0] *= 0.8;
      sp.body.vel[2] *= 0.8;
    }
    E.moveBody(world, sp.body, [], E.DT, goneSet(state));
    if (sp.body.hitWall && sp.body.onGround && speed > 0) sp.body.vel[1] = 5;
    if (sp.body.pos[1] < world.waterLevel - 5) {
      const y = E.topAt(world, sp.home[0], sp.home[1], Infinity, goneSet(state));
      sp.body.pos = [sp.home[0], Number.isFinite(y) ? y : 1, sp.home[1]];
      sp.body.vel = [0, 0, 0];
    }
  }
}

function stepJellies(state, world) {
  const pl = state.player;
  const b = pl.body;
  const p = b.pos;
  for (let i = 0; i < state.jellies.length; i++) {
    const j = state.jellies[i];
    if (j.dead) continue;
    const near = E.distXZ([j.x, 0, j.z], p) <= 220;
    if (!near && !E.awake([j.x, 0, j.z], p, 220, state.tick, 15, i)) continue;
    const dt = near ? 1 : 15;
    const cycle = 90 * T;
    const ph = (state.tick + j.ventOffset) % cycle;
    let y;
    if (ph < 3 * T) {
      y = j.baseY;
      j.state = 'warn';
    } else if (ph < 6 * T) {
      y = j.baseY - 20 * ((ph - 3 * T) / (3 * T));
      j.state = 'vent';
    } else {
      j.state = 'drift';
      y = j.y + 0.5 * E.DT * dt;
      if (y > j.baseY) y = j.baseY;
    }
    j.y = y;
    const w = windVec(state);
    j.x = clamp(j.x + w[0] * 0.55 * E.DT * dt, 4, world.sizeM[0] - 4);
    j.z = clamp(j.z + w[1] * 0.55 * E.DT * dt, 4, world.sizeM[1] - 4);
    if (!pl.ride && near && b.vel[1] <= 1) {
      const d = Math.hypot(b.pos[0] - j.x, b.pos[2] - j.z);
      if (d < 4 && Math.abs(b.pos[1] - j.y) < 2.5) {
        pl.ride = j.id;
        pl.tiltX = 0;
        pl.tiltZ = 0;
        emit(state, 'ride');
      }
    }
  }
}

function stepPickers(state, world) {
  const pl = state.player;
  const ppos = pl.body.pos;
  for (let i = 0; i < state.pickers.length; i++) {
    const pk = state.pickers[i];
    const near = E.distXZ(pk.body.pos, ppos) <= 220;
    if (!near && !E.awake(pk.body.pos, ppos, 220, state.tick, 15, i)) continue;
    const dt = near ? 1 : 15;
    if (pk.flee > 0) pk.flee -= dt;
    if (state.tick % 10 === i % 10) {
      for (const n of state.noises) {
        if (n.loud >= 8 && state.tick - n.t < 10 && Math.hypot(n.x - pk.body.pos[0], n.z - pk.body.pos[2]) < 15) {
          pk.flee = 4 * T;
          emit(state, 'picker-flee');
          break;
        }
      }
    }
    const dPlayer = E.distXZ(pk.body.pos, ppos);
    const pSpeed = Math.hypot(pl.body.vel[0], pl.body.vel[2]);
    if (dPlayer < 3.5 && pSpeed < 2.2 && pk.flee <= 0 && state.tick > pk.giftAt) {
      pk.giftAt = state.tick + 60 * T;
      pl.spores = Math.min(pl.sporeMax, pl.spores + 1);
      emit(state, 'gift');
      first(state, 'gift');
      const vs = E.placesNear(world, pk.body.pos[0], pk.body.pos[2], 500).filter((q) => q.site === 'village');
      if (vs.length) state.tip = { x: vs[0].pos[0], z: vs[0].pos[2], until: state.tick + 60 * T };
      addJournal(state, 'picker', '拾孢人', '拾孢人走过的地方，路会自己长出来；安静靠近，他会分你一撮厚孢。');
    }
    let goal = pk.goal;
    let speed = 1.4;
    if (isNight(state)) {
      const beds = E.objectsNear(world, pk.body.pos[0], pk.body.pos[2], 300, 'bed');
      if (beds.length) goal = [beds[0].pos[0], beds[0].pos[2]];
    }
    if (pk.flee > 0) {
      const dx = pk.body.pos[0] - ppos[0];
      const dz = pk.body.pos[2] - ppos[2];
      const l = Math.hypot(dx, dz) || 1;
      goal = [pk.body.pos[0] + dx / l * 20, pk.body.pos[2] + dz / l * 20];
      speed = 5;
    } else if (Math.hypot(goal[0] - pk.body.pos[0], goal[1] - pk.body.pos[2]) < 3) {
      const at = findLand(state, world, null, pk.home, 70, 8);
      pk.goal = at || pk.home;
      goal = pk.goal;
    }
    if (dt > 1) {
      const y = E.topAt(world, goal[0], goal[1], Infinity, goneSet(state));
      pk.body.pos = [goal[0], Number.isFinite(y) ? y : 1, goal[1]];
    } else {
      const dx = goal[0] - pk.body.pos[0];
      const dz = goal[1] - pk.body.pos[2];
      const l = Math.hypot(dx, dz);
      const v = Math.min(speed, l * 3);
      pk.body.vel[0] = l > 0.1 ? dx / l * v : 0;
      pk.body.vel[2] = l > 0.1 ? dz / l * v : 0;
      if (l > 0.3) pk.yaw = Math.atan2(dx, dz);
      E.moveBody(world, pk.body, [], E.DT, goneSet(state));
      if (pk.body.hitWall && pk.body.onGround) pk.body.vel[1] = 5;
    }
    if (state.tick >= pk.sowAt && state.caps.length < state.cfg.maxCaps) {
      pk.sowAt = state.tick + 6 * T;
      const m = matAt(state, world, pk.body.pos[0], pk.body.pos[2]);
      if (WET[m] && !isNight(state)) {
        addCap(state, world, pk.body.pos[0], pk.body.pos[2], { growTicks: Math.round(5 * T), softTicks: 55 * T, collapseTicks: 75 * T, mat: m, color: '#b8e8c8' });
        emit(state, 'picker-sow');
      }
    }
  }
}

function stepPaintRevert(state, world) {
  if (state.tick % 30 !== 0) return;
  for (const k of Object.keys(state.trample)) {
    if (state.tick > state.trample[k]) {
      delete state.trample[k];
      setPaint(state, Number(k), 'rot');
    }
  }
}

function stepWind(state) {
  const ph = phaseOf(state);
  const base = windFor(ph);
  state.wind = { dir: base.dir + 0.05 * Math.sin(state.tick / 700), strength: base.strength + 0.3 * Math.sin(state.tick / 500) };
  if (ph !== state.phase) {
    state.phase = ph;
    emit(state, 'windturn');
    addJournal(state, 'wind-turn', '风转向', '风每八分钟转一次：晨东风带孢雨，白日西风，黄昏南风最急，夜里静而结露，孢子不生根。');
  }
}

function stepGoal(state, world) {
  if (state.goalDone) return;
  const er = E.objectById(world, 'elderring');
  if (!er) return;
  const p = state.player.body.pos;
  if (E.distXZ(er.pos, p) < 20 && Math.abs(p[1] - er.pos[1]) < 6) {
    state.goalDone = true;
    addJournal(state, 'goal-elder', '祖蕈菌褶环', '你站上了祖蕈的菌褶环。风从脚下穿过整片孢子林。');
    emit(state, 'goal');
  }
}

export function step(state, action) {
  state.events = [];
  if (state.status !== 'running') return state;
  const world = E.worldOf(state);
  const inp = E.readInput(state, action);
  state.tick++;
  stepWind(state);
  stepEvents(state, world);
  stepSporefall(state, world);
  stepClouds(state, world);
  stepCaps(state, world);
  stepCutJobs(state, world);
  stepPlayer(state, world, inp);
  stepHerds(state, world);
  stepSpiders(state, world);
  stepJellies(state, world);
  stepPickers(state, world);
  stepPaintRevert(state, world);
  stepEchoRings(state);
  stepGoal(state, world);
  if (state.tick >= meta.maxTicks) {
    state.status = 'won';
    state.endReason = '孢子林的风停了';
  }
  return state;
}

const MESSAGES = {
  'no-spore': '没有孢子了：去菌褶扇、马勃或苗床取（L）',
  'sow-burst': '孢子在硬处炸开，回声传得很远',
  'sow-water': '孢子沉进黑水里，什么也没长',
  'sow-grow': '孢子落进湿处，开始生根',
  'cap-lift': '新伞顶着你长了起来',
  'cap-grown': '一朵伞张开了',
  collapse: '一柄巨伞塌了，腾起一团孢尘',
  'collapse-warn': '一柄老伞的边缘发褐、滴下黑水：要塌了',
  windturn: '风转向了',
  sporefall: '孢雨落下来了：绿光顺着风垂下',
  'sporefall-grown': '孢雨落地处，一片新伞同时长起',
  'dew-no-sprout': '夜露太重，孢子不生根',
  bite: '被缠丝蛛咬了 −1 心',
  fall: '摔掉了心',
  crush: '被塌下的伞砸中',
  knockout: '你倒下了，在最近的苗床醒来；孢子补满',
  'find-blade': '拾到钩刃：按 K 割',
  'find-sac': '拾到厚孢囊：孢子上限提高',
  'find-rein': '拾到缰丝：骑浮蕈时能多偏一些',
  'find-moss': '拾到轻足苔：脚步声减半',
  read: '把刻皮上的话记进了手记',
  reread: '又读了一遍刻皮',
  gift: '拾孢人塞给你一撮厚孢',
  goal: '你登上了祖蕈菌褶环',
  'no-breath': '气力不够，喘一口',
  'cut-stalk': '你割向巨伞柄',
  'cut-done': '巨伞柄断了，伞盖横倒下来',
  'silk-snap': '白丝线断了，蛛摔了下来',
  'spider-kill': '缠丝蛛倒下了',
  'spider-crushed': '塌下的伞把缠丝蛛砸死了',
  'spider-windup': '缠丝蛛前肢抬起，丝线绷紧发光',
  'spider-lunge': '缠丝蛛扑了过来',
  'spider-hunt': '缠丝蛛朝声音的方向去了',
  'spider-call': '另一只缠丝蛛也靠了过来',
  stampede: '冠角兽群惊了，齐齐踏蹄',
  'stampede-warn': '冠角兽群齐齐抬头、踏了两下前蹄',
  trample: '兽群把腐土踩回了硬毯',
  'jelly-warn': '浮蕈的伞面收缩发白：要排气下沉了',
  ride: '你站上了浮蕈',
  'picker-flee': '拾孢人跑开了',
  'picker-sow': '拾孢人边走边撒路孢',
  'draw-spores': '取了两撮孢子，喷出一团遮视线的孢云',
  'empty-gills': '这里刚取过，要等一会儿',
  rest: '在苗床上歇脚：孢子补了一些',
  'no-blade': '还没有钩刃：去缠丝巢或采孢架找',
  washed: '被水推回了安全的地方',
};

function windName(state) {
  const w = state.wind || windFor(0);
  const fx = -Math.sin(w.dir);
  const fz = -Math.cos(w.dir);
  let name = '北风';
  if (Math.abs(fx) > Math.abs(fz)) name = fx > 0 ? '东风' : '西风';
  else name = fz > 0 ? '南风' : '北风';
  return `${name} ${w.strength.toFixed(1)}`;
}

const PAINT = new WeakMap();
function paintOf(state) {
  const hit = PAINT.get(state);
  if (hit && hit.version === state.paintVersion) return hit.obj;
  const cells = {};
  for (const k of Object.keys(state.paint)) cells[k] = state.paint[k];
  const obj = { version: state.paintVersion, cells };
  PAINT.set(state, { version: state.paintVersion, obj });
  return obj;
}

function promptFor(state, world) {
  const pl = state.player;
  const b = pl.body;
  const carved = nearestInteractable(state, world, b, ['carved'], 2.5);
  if (carved) return state.read.includes(carved.id) ? 'L 再读刻皮' : 'L 读刻皮';
  const bed = nearestInteractable(state, world, b, ['bed'], 3);
  if (bed) return 'L 在苗床歇脚';
  const draw = nearestInteractable(state, world, b, ['gillsfan', 'puff', 'sac'], 3.2);
  if (draw) return draw.kind === 'sac' ? 'L 拾厚孢囊' : 'L 取孢';
  if (state.blade) {
    const stalk = nearestInteractable(state, world, b, ['giantstalk'], 4.2);
    if (stalk) return 'K 割断巨伞柄';
    const silk = nearestInteractable(state, world, b, ['silkline'], 3.2);
    if (silk) return 'K 割断丝线';
  }
  if (pl.spores > 0) return 'J 播孢';
  return null;
}

export function observe(state) {
  const world = E.worldOf(state);
  const pl = state.player;
  const b = pl.body;
  const p = b.pos;
  const entities = [];
  for (const cap of state.caps) {
    if (E.distXZ([cap.x, 0, cap.z], p) > 260) continue;
    if (cap.state === 'growing') {
      entities.push({ id: cap.id, kind: 'sporecap', shape: 'dome', pos: [cap.x, cap.base + cap.h * 0.45, cap.z], yaw: 0, size: [cap.r * 2, 1.5, cap.r * 2], color: '#9fe0b8', alpha: 0.5, glow: true, hostile: false, state: 'growing' });
    } else {
      const top = capTop(cap);
      const col = cap.state === 'soft' || cap.warn ? '#b8a878' : cap.fromPlayer ? '#c8f0d0' : '#a8e0b8';
      entities.push({ id: cap.id, kind: 'sporecap', shape: 'dome', pos: [cap.x, top - 2, cap.z], yaw: 0, size: [cap.r * 2, 2, cap.r * 2], color: col, glow: cap.fromPlayer && cap.state !== 'soft', hostile: false, state: cap.state });
      if (E.distXZ([cap.x, 0, cap.z], p) < 160) entities.push({ id: `${cap.id}-s`, kind: 'capstalk', shape: 'pillar', pos: [cap.x, cap.base, cap.z], yaw: 0, size: [0.5, Math.max(0.5, cap.h - 2), 0.5], color: '#c9d6a8', alpha: 0.7, hostile: false, state: 'stalk', plain: true });
    }
  }
  for (const br of state.bridges) {
    if (E.distXZ([br.x, 0, br.z], p) > 260) continue;
    entities.push({ id: br.id, kind: 'bridge', shape: 'flat', pos: [br.x, br.top - 0.4, br.z], yaw: 0, size: [br.hx * 2, 0.8, br.hz * 2], color: '#a8d8a5', hostile: false, state: 'bridge' });
  }
  for (const c of state.clouds) {
    if (E.distXZ([c.x, 0, c.z], p) > 260) continue;
    entities.push({ id: c.id, kind: 'sporecloud', shape: 'dome', pos: [c.x, c.y, c.z], yaw: 0, size: [6, 2.5, 6], color: '#a8e8c0', alpha: 0.35, glow: true, hostile: false, state: 'drift' });
  }
  for (const pf of state.puffs) {
    if (E.distXZ([pf.x, 0, pf.z], p) > 260) continue;
    entities.push({ id: `puff-${Math.round(pf.x)}-${Math.round(pf.z)}`, kind: 'sporepuff', shape: 'dome', pos: [pf.x, pf.y, pf.z], yaw: 0, size: [pf.r * 2, 2.4, pf.r * 2], color: '#d8f0d0', alpha: 0.5, hostile: false, state: 'puff' });
  }
  for (const d of state.dusts) {
    if (E.distXZ([d.x, 0, d.z], p) > 260) continue;
    entities.push({ id: `dust-${Math.round(d.x)}-${Math.round(d.z)}`, kind: 'dust', shape: 'dome', pos: [d.x, d.y, d.z], yaw: 0, size: [8, 4, 8], color: '#d8c8a8', alpha: 0.5, hostile: false, state: 'dust' });
  }
  for (const h of state.herds) {
    for (const m of h.members) {
      if (!m.alive || E.distXZ(m.body.pos, p) > 260) continue;
      entities.push({ id: m.id, kind: 'guanjiao', pos: m.body.pos.slice(), yaw: m.yaw, size: [1.6, 1.6, 2.4], color: '#c9b98a', hostile: false, state: h.state === 'warn' ? 'warn' : h.state === 'flee' ? 'flee' : 'graze' });
    }
  }
  for (const sp of state.spiders) {
    if (sp.dead || E.distXZ(sp.body.pos, p) > 260) continue;
    const st = sp.state === 'windup' ? 'windup' : sp.state === 'lunge' ? 'lunge' : sp.stun > 0 ? 'stunned' : sp.state === 'script' ? 'charge' : sp.state;
    entities.push({ id: sp.id, kind: 'spider', pos: sp.body.pos.slice(), yaw: sp.yaw, size: [1.0, 0.8, 1.4], color: '#e8f4e8', hostile: true, state: st, glow: sp.state === 'windup' });
  }
  for (const j of state.jellies) {
    if (j.dead || E.distXZ([j.x, 0, j.z], p) > 260) continue;
    entities.push({ id: j.id, kind: 'jelly', shape: 'dome', pos: [j.x, j.y - 2, j.z], yaw: 0, size: [6, 2, 6], color: j.state === 'warn' ? '#f0fff4' : '#9fe8c0', alpha: 0.85, glow: true, hostile: false, state: j.state });
  }
  for (const pk of state.pickers) {
    if (E.distXZ(pk.body.pos, p) > 260) continue;
    entities.push({ id: pk.id, kind: 'picker', pos: pk.body.pos.slice(), yaw: pk.yaw, size: [0.8, 1.7, 0.8], color: '#b8a0d0', hostile: false, state: pk.flee > 0 ? 'flee' : 'walk' });
  }
  for (const r of state.echoRings) {
    const rad = (state.tick - r.born) * 28 / T;
    if (rad > 25 || rad < 0.2 || E.distXZ([r.x, 0, r.z], p) > 260) continue;
    entities.push({ id: `echo-${r.born}-${Math.round(r.x)}-${Math.round(r.z)}`, kind: 'echo', shape: 'ring', pos: [r.x, r.y + 0.15, r.z], yaw: 0, size: [rad * 2, 0.2, rad * 2], color: '#8cf0b0', alpha: 0.55 * (1 - rad / 25), glow: true, hostile: false, state: 'echo' });
  }
  if (state.sporefall && state.tick - state.sporefall.start < 12 * T) {
    for (let i = 0; i < Math.min(12, state.sporefall.seeds.length); i++) {
      const s = state.sporefall.seeds[i];
      const y = E.topAt(world, s[0], s[1], Infinity, goneSet(state));
      entities.push({ id: `sfall-${i}`, kind: 'sporefall', shape: 'cone', pos: [s[0], Number.isFinite(y) ? y + 7 : 8, s[1]], yaw: 0, size: [0.6, 14, 0.6], color: '#7dffb0', alpha: 0.45, glow: true, hostile: false, state: 'falling' });
    }
  }
  const er = E.objectById(world, 'elderring');
  if (er && E.distXZ(er.pos, p) < 900) entities.push({ id: 'elderring', kind: 'elderring', shape: 'ring', pos: er.pos.slice(), yaw: 0, size: [44, 3, 44], color: '#6dffb0', alpha: 0.85, glow: true, hostile: false, state: state.goalDone ? 'done' : 'glow' });

  const marks = [];
  if (!state.goalDone && er) marks.push({ id: 'goal-elder', label: '祖蕈菌褶环', pos: er.pos.slice() });
  if (state.sporefall) marks.push({ id: 'sporefall-mark', label: '孢雨', pos: [state.sporefall.x, 20, state.sporefall.z] });
  for (const d of state.dusts.slice(-2)) marks.push({ id: `dustmark-${Math.round(d.x)}-${Math.round(d.z)}`, label: '塌伞的尘', pos: [d.x, d.y + 2, d.z] });
  if (state.tip && state.tick < state.tip.until) marks.push({ id: 'village-tip', label: '沉村的方向', pos: [state.tip.x, 10, state.tip.z] });

  const messages = [];
  for (const e of state.events) if (MESSAGES[e]) messages.push(MESSAGES[e]);
  const ph = phaseOf(state);
  const place = E.placesNear(world, p[0], p[2], 4)[0];
  const biome = E.biomeAt(world, p[0], p[2]);
  const daylight = ph === 0 ? 0.9 : ph === 1 ? 1 : ph === 2 ? 0.65 : 0.25;
  const skyCol = ph === 0 ? '#c9e2d6' : ph === 1 ? '#cfe8dd' : ph === 2 ? '#e8c9a8' : '#1d2a30';
  const wind = state.wind || windFor(ph);
  return {
    tick: state.tick,
    tickRate: T,
    status: state.status,
    endReason: state.endReason,
    player: {
      pos: p.slice(),
      vel: b.vel.slice(),
      yaw: pl.yaw,
      radius: b.r,
      height: b.h,
      hp: pl.hp,
      maxHp: state.cfg.maxHp,
      onGround: b.onGround,
      mode: pl.mode,
      invuln: pl.invuln,
    },
    resources: [
      { id: 'breath', name: '气力', value: Math.round(pl.breath), max: state.cfg.breathMax },
      { id: 'spores', name: '孢子', value: pl.spores, max: pl.sporeMax },
    ],
    abilities: ['leap', 'sow', ...(state.blade ? ['cut'] : []), 'draw'],
    entities,
    objectives: [],
    goal: er ? { label: state.goalDone ? '祖蕈菌褶环已登上' : '登上祖蕈菌褶环', pos: er.pos.slice(), done: state.goalDone } : null,
    marks: marks.slice(0, 4),
    journal: state.journal.map((j) => ({ ...j })),
    prompt: promptFor(state, world),
    region: place ? place.name : biome ? BIOME_NAMES[biome] || biome : null,
    events: state.events.slice(),
    messages,
    hud: [
      { label: '时辰', value: ['晨', '昼', '昏', '夜'][ph] },
      { label: '风', value: windName(state) },
      { label: '心', value: `${pl.hp}/${state.cfg.maxHp}` },
      { label: '孢路', value: String(state.caps.filter((c) => c.state !== 'growing').length) },
      ...(ph === 3 ? [{ label: '露', value: '夜露' }] : []),
    ],
    gone: state.gone.slice(),
    paint: paintOf(state),
    sky: {
      color: skyCol,
      light: daylight,
      bodies: [
        { id: 'sun', dir: [Math.cos((ph / 4) * Math.PI * 2), Math.max(0.15, Math.sin((ph / 4) * Math.PI * 2 + 0.4)), 0.3], size: 4, color: '#fff1c4' },
        ...(ph === 3 ? [{ id: 'moon', dir: [-0.4, 0.6, -0.5], size: 3, color: '#dfe6f2' }] : []),
      ],
    },
  };
}

export function status(state) {
  return state.status;
}

export function unlockAll(state) {
  state.blade = true;
  state.rein = true;
  state.lightfoot = true;
  const pl = state.player;
  pl.sporeMax = state.cfg.sporeMax + state.cfg.sacBonus;
  pl.spores = pl.sporeMax;
  return state;
}

export function hashState(state) {
  return E.hashValue(state);
}

function tinyWorld(extra = {}) {
  return {
    size: [24, 24],
    cell: 2,
    waterLevel: -100,
    quantize: 0.5,
    base: { height: 1, material: 'mat' },
    materials: {
      mat: { color: '#6f9e68' },
      rot: { color: '#2f2238' },
      stone: { color: '#5e7f76' },
      water: { color: '#0e1a20' },
      moss: { color: '#497a55' },
      dust: { color: '#d6cda9' },
      gills: { color: '#7dff9e' },
      flesh: { color: '#c8e6b0' },
    },
    ops: [],
    objects: [],
    regions: [],
    biomes: [],
    spawn: [24, 24],
    ...extra,
  };
}

const quiet = { herd_count: 0, spider_count: 0, jelly_count: 0, picker_count: 0, cloud_count: 0, sporefall_every_s: 99999, collapse_every_s: 99999, windturn_s: 99999 };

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

const MOMENT_WORLD = () => ({
  size: [24, 24], cell: 2, waterLevel: -1, quantize: 0.5,
  base: { height: 0, material: 'mat' },
  materials: { mat: { color: '#6f9e68' }, rot: { color: '#2f2238' }, stone: { color: '#5e7f76' }, water: { color: '#0e1a20' }, moss: { color: '#497a55' }, dust: { color: '#d6cda9' } },
  ops: [
    { op: 'rect', min: [26, 16], max: [32, 32], height: -6, mode: 'set', material: 'water' },
    { op: 'rect', min: [36, 16], max: [44, 32], height: 0.5, mode: 'set', material: 'mat' },
  ],
  objects: [], regions: [], biomes: [], spawn: [24, 24],
});

export const moments = [
  {
    id: 'spore-bridge', name: '落孢成路', core: 'spore-road', ticks: 420,
    setup(params) {
      const s = init({ ...(params || {}), ...quiet, sow_range: 10 }, MOMENT_WORLD(), 7);
      s.player.body.pos = [24, 5.2, 24];
      s.player.body.vel = [0, 0, 0];
      s.player.yaw = Math.PI / 2;
      s.forceCapH = 4.5;
      s.forceCapR = 2.5;
      s.caps.push({ id: 'cap-start', x: 24, z: 24, base: 0, h: 5, r: 4.5, born: 0, growAt: -1, softAt: 999999, collapseAt: 999999, state: 'standing', mat: 'mat', fromPlayer: false, stalkId: null, color: '#bfe8c8', eaten: 0, warn: false });
      return s;
    },
    input: (t) => {
      if (t === 0) return { b: true };
      if (t >= 300 && t < 318) return { a: true, move: [1, 0] };
      if (t >= 318) return { move: [1, 0] };
      return {};
    },
    done: (s) => s.player.body.pos[0] > 37 && s.player.body.onGround && s.player.hp === s.cfg.maxHp,
  },
  {
    id: 'silent-rot', name: '停步于腐土', core: 'echo', ticks: 240,
    setup(params) {
      const w = tinyWorld({
        ops: [{ op: 'rect', min: [16, 23], max: [32, 30], height: 1, mode: 'set', material: 'rot' }],
        spawn: [24, 20],
      });
      const s = init({ ...(params || {}), ...quiet }, w, 8);
      s.player.body.pos = [24, 1.1, 20];
      s.player.body.vel = [0, 0, 0];
      const y = E.topAt(E.worldOf(s), 24, 40, Infinity, goneSet(s));
      s.spiders.push({ id: 'sp-m', body: E.makeBody({ pos: [24, Number.isFinite(y) ? y : 1, 40], r: 0.45, h: 0.8, step: 0.5 }), home: [24, 40], yaw: 0, state: 'idle', t: 0, attention: 0, target: null, hits: 0, stun: 0, dead: false, cooldown: 0, silkId: null, lastHeard: -999, called: false, wander: [24, 40] });
      return s;
    },
    input: (t) => (t >= 0 && t < 20 ? { move: [0, 1] } : {}),
    done: (s) => s.player.hp === s.cfg.maxHp && matAt(s, E.worldOf(s), s.player.body.pos[0], s.player.body.pos[2]) === 'rot' && s.spiders[0].attention < 3,
  },
  {
    id: 'falling-cap', name: '落冠砸蛛', core: 'rot', ticks: 200,
    setup(params) {
      const w = tinyWorld({
        objects: [{ id: 's1', kind: 'giantstalk', pos: [25, 0, 24], size: [1.5, 8, 1.5], solid: true, props: {} }],
        spawn: [22, 24],
      });
      const s = init({ ...(params || {}), ...quiet }, w, 9);
      s.blade = true;
      s.player.body.pos = [22, 1, 24];
      s.player.body.vel = [0, 0, 0];
      s.caps.push({ id: 'cap-m', x: 25, z: 24, base: 0, h: 8, r: 5, born: 0, growAt: -1, softAt: 999999, collapseAt: 999999, state: 'standing', mat: 'mat', fromPlayer: false, stalkId: 's1', color: '#bfe8c8', eaten: 0, warn: false });
      const y = E.topAt(E.worldOf(s), 40, 24, Infinity, goneSet(s));
      s.spiders.push({ id: 'sp-m', body: E.makeBody({ pos: [40, Number.isFinite(y) ? y : 1, 24], r: 0.5, h: 0.9, step: 0.5 }), home: [40, 24], yaw: 0, state: 'script', t: 0, attention: 0, target: null, hits: 0, stun: 0, dead: false, cooldown: 0, silkId: null, lastHeard: -999, called: false, wander: [40, 24], script: { x0: 40, vx: -10, z: 24, start: 60 } });
      return s;
    },
    input: (t) => {
      if (t === 69) return { x: true };
      if (t >= 70 && t < 100) return { move: [-1, 0] };
      return {};
    },
    done: (s) => s.spiders[0].dead && s.player.hp === s.cfg.maxHp,
  },
];

export function selfTests() {
  return [
    check('leap: jumps from flat ground, and a compressed cap bounces much higher', () => {
      const s = init({ ...quiet }, tinyWorld(), 1);
      s.player.body.pos = [24, 1.1, 24];
      s.player.body.vel = [0, 0, 0];
      s.player.body.onGround = true;
      run(s, 3, {});
      const b0 = s.player.breath;
      step(s, { a: true });
      const jumped = s.player.body.vel[1] > 6 && s.events.includes('verb:leap') && s.player.breath < b0;
      const s2 = init({ ...quiet }, tinyWorld(), 2);
      const W = E.worldOf(s2);
      const cap = addCap(s2, W, 24, 24, { h: 5, r: 3, growTicks: 0, softTicks: 999999, collapseTicks: 999999 });
      cap.state = 'standing';
      s2.player.body.pos = [24, 6, 24];
      s2.player.body.vel = [0, 0, 0];
      s2.player.body.onGround = true;
      s2.player.breath = 100;
      run(s2, 27, { a: true });
      step(s2, {});
      const bounced = s2.player.body.vel[1] > 12;
      return jumped && bounced ? true : `jump ${s.player.body.vel[1].toFixed(2)}, bounce ${s2.player.body.vel[1].toFixed(2)}`;
    }),
    check('sow: spores root in wet ground and make a walkable cap; stone bursts', () => {
      const s = init({ ...quiet }, tinyWorld(), 3);
      s.player.yaw = 0;
      s.player.body.pos = [24, 1.1, 24];
      run(s, 2, {});
      step(s, { b: true });
      const cap = s.caps[0];
      const spent = s.player.spores === 4 && cap && s.events.includes('verb:sow');
      run(s, 320, {});
      const standing = cap && cap.state !== 'growing' && cap.h >= 4;
      const w = tinyWorld({ ops: [{ op: 'rect', min: [20, 30], max: [40, 48], height: 1, mode: 'set', material: 'stone' }] });
      const s2 = init({ ...quiet }, w, 4);
      s2.player.yaw = 0;
      s2.player.body.pos = [24, 1.1, 24];
      run(s2, 2, {});
      step(s2, { b: true });
      const burst = s2.caps.length === 0 && s2.noises.some((n) => n.loud === 12);
      return spent && standing && burst ? true : `spent ${spent}, standing ${standing}, burst ${burst}`;
    }),
    check('cut: fells a stalk into a bridge; cuts a silk line and stuns the spider', () => {
      const w = tinyWorld({ objects: [{ id: 'st1', kind: 'giantstalk', pos: [26, 1, 24], size: [1.5, 8, 1.5], solid: true, props: {} }] });
      const s = init({ ...quiet }, w, 5);
      s.blade = true;
      s.player.body.pos = [24, 1.1, 24];
      s.player.yaw = Math.PI / 2;
      run(s, 2, {});
      step(s, { x: true });
      const started = s.events.includes('verb:cut') && s.cutJobs.length === 1;
      run(s, 40, {});
      const felled = isGone(s, 'st1') && s.bridges.length > 0;
      const s2 = init({ ...quiet }, tinyWorld({ objects: [{ id: 'sl1', kind: 'silkline', pos: [26, 1, 24], size: [0.15, 8, 0.15], solid: false, props: { web: true } }] }), 6);
      s2.blade = true;
      s2.player.body.pos = [24, 1.1, 24];
      s2.player.yaw = Math.PI / 2;
      const y = E.topAt(E.worldOf(s2), 26, 24, Infinity, goneSet(s2));
      s2.spiders.push({ id: 'sp', body: E.makeBody({ pos: [26, y, 24], r: 0.45, h: 0.8 }), home: [26, 24], yaw: 0, state: 'idle', t: 0, attention: 0, target: null, hits: 0, stun: 0, dead: false, cooldown: 0, silkId: 'sl1', lastHeard: -999, called: false, wander: [26, 24] });
      step(s2, { x: true });
      const silk = isGone(s2, 'sl1') && s2.spiders[0].stun > 0;
      return started && felled && silk ? true : `started ${started}, felled ${felled}, silk ${silk}`;
    }),
    check('draw: takes spores from a gills fan and reads a carved skin', () => {
      const w = tinyWorld({ objects: [
        { id: 'gf', kind: 'gillsfan', pos: [26, 1, 24], size: [4, 1.6, 0.3], solid: false, props: { spores: 2, sound: 3 } },
        { id: 'cv', kind: 'carved', pos: [24, 1, 28], size: [0.6, 1.8, 0.6], solid: true, props: { rule: '腐落' } },
      ] });
      const s = init({ ...quiet }, w, 7);
      s.player.body.pos = [24, 1.1, 25];
      s.player.spores = 1;
      step(s, { y: true });
      const got = s.player.spores === 3;
      step(s, {});
      step(s, { y: true });
      const cooled = s.player.spores === 3 && s.events.includes('empty-gills');
      s.player.body.pos = [24, 1.1, 27.6];
      step(s, {});
      step(s, { y: true });
      const read = s.journal.some((j) => j.id === 'cv');
      return got && cooled && read ? true : `got ${got}, cooled ${cooled}, read ${read}`;
    }),
    check('spore-road system: a drifting cloud seeds caps; sporefall writes the journal', () => {
      const s = init({ ...quiet, cloud_count: 1, sporefall_every_s: 1 }, tinyWorld(), 8);
      const c = s.clouds[0];
      c.x = 24;
      c.z = 24;
      c.y = 4;
      run(s, 900, {});
      const cloudGrew = s.caps.length > 0;
      const s2 = init({ ...quiet, sporefall_every_s: 1 }, tinyWorld(), 9);
      run(s2, 45, {});
      return cloudGrew && s2.firsts.includes('sporefall') ? true : `cloud ${cloudGrew}, firsts ${s2.firsts.join(',')}`;
    }),
    check('echo: stone rings loud, rot is silent, and a spider turns to the sound', () => {
      const w = tinyWorld({ ops: [
        { op: 'rect', min: [20, 20], max: [28, 28], height: 1, mode: 'set', material: 'stone' },
        { op: 'rect', min: [8, 8], max: [16, 16], height: 1, mode: 'set', material: 'rot' },
      ] });
      const s = init({ ...quiet }, w, 10);
      s.player.body.pos = [24, 1.1, 24];
      s.player.body.vel = [0, 0, 0];
      run(s, 2, {});
      const t0 = s.tick;
      run(s, 24, { move: [1, 0] });
      const loud = s.noises.some((n) => n.t >= t0 && n.loud === 4);
      s.player.body.pos = [10, 1.1, 10];
      s.player.body.vel = [0, 0, 0];
      run(s, 20, {});
      const t1 = s.tick;
      run(s, 24, { move: [1, 0] });
      const silent = !s.noises.some((n) => n.t >= t1 && n.loud > 0);
      const s2 = init({ ...quiet }, tinyWorld(), 11);
      const y = E.topAt(E.worldOf(s2), 24, 34, Infinity, goneSet(s2));
      s2.spiders.push({ id: 'sp', body: E.makeBody({ pos: [24, y, 34], r: 0.45, h: 0.8 }), home: [24, 34], yaw: 0, state: 'idle', t: 0, attention: 0, target: null, hits: 0, stun: 0, dead: false, cooldown: 0, silkId: null, lastHeard: -999, called: false, wander: [24, 34] });
      s2.tick = 5;
      addNoise(s2, [24, 1, 24], 5);
      run(s2, 7, {});
      const heard = s2.spiders[0].attention > 0;
      return loud && silent && heard ? true : `loud ${loud}, silent ${silent}, heard ${heard}`;
    }),
    check('rot: a cap softens, collapses, turns the ground to rot and crushes what is under it', () => {
      const s = init({ ...quiet }, tinyWorld(), 12);
      const W = E.worldOf(s);
      const cap = addCap(s, W, 24, 24, { h: 8, r: 4, growTicks: 0, softTicks: 999999, collapseTicks: 5 });
      cap.state = 'standing';
      s.player.body.pos = [24, 9, 24];
      s.player.body.vel = [0, 0, 0];
      const y = E.topAt(W, 24, 24, Infinity, goneSet(s));
      s.spiders.push({ id: 'sp', body: E.makeBody({ pos: [24, y, 24], r: 0.45, h: 0.8 }), home: [24, 24], yaw: 0, state: 'idle', t: 0, attention: 0, target: null, hits: 0, stun: 0, dead: false, cooldown: 0, silkId: null, lastHeard: -999, called: false, wander: [24, 24] });
      run(s, 10, {});
      const collapsed = !s.caps.includes(cap);
      const painted = Object.values(s.paint).includes('rot');
      const dead = s.spiders[0].dead;
      const safe = s.player.hp === s.cfg.maxHp;
      const s2 = init({ ...quiet }, tinyWorld(), 13);
      const W2 = E.worldOf(s2);
      const softCap = addCap(s2, W2, 24, 24, { h: 5, r: 3, growTicks: 0, softTicks: 2, collapseTicks: 999999 });
      softCap.state = 'standing';
      run(s2, 5, {});
      const soft = softCap.state === 'soft';
      return collapsed && painted && dead && safe && soft ? true : `collapsed ${collapsed}, painted ${painted}, dead ${dead}, safe ${safe}, soft ${soft}`;
    }),
    check('inhabitants: a herd warns, flees and tramples rot; a spider telegraphs before it bites', () => {
      const s = init({ ...quiet }, tinyWorld(), 14);
      const W = E.worldOf(s);
      const y = E.topAt(W, 24, 24, Infinity, goneSet(s));
      s.herds.push({ id: 'h', home: [24, 24], center: [24, 24], goal: [24, 24], state: 'graze', t: 0, fleeDir: [1, 0], members: [{ id: 'm', off: [0, 0], alive: true, yaw: 0, body: E.makeBody({ pos: [24, y, 24], r: 0.8, h: 1.6, mass: 4 }) }] });
      addNoise(s, [24, y, 30], 8);
      run(s, 5, {});
      const warned = s.herds[0].state === 'warn';
      run(s, 30, {});
      const fled = s.herds[0].state === 'flee';
      const s2 = init({ ...quiet }, tinyWorld(), 15);
      const W2 = E.worldOf(s2);
      const y2 = E.topAt(W2, 24, 24, Infinity, goneSet(s2));
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          const i = cellIndex(W2, 24 + dx * 2, 24 + dz * 2);
          if (i >= 0) setPaint(s2, i, 'rot');
        }
      }
      s2.herds.push({ id: 'h2', home: [24, 24], center: [24, 24], goal: [24, 24], state: 'graze', t: 0, fleeDir: [1, 0], members: [{ id: 'm2', off: [0, 0], alive: true, yaw: 0, body: E.makeBody({ pos: [24, y2, 24], r: 0.8, h: 1.6, mass: 4 }) }] });
      run(s2, 45, {});
      const keys = Object.keys(s2.trample);
      const trampled = keys.length > 0 && keys.every((k) => s2.paint[k] === 'mat');
      const s3 = init({ ...quiet }, tinyWorld(), 16);
      const y3 = E.topAt(E.worldOf(s3), 24, 27, Infinity, goneSet(s3));
      s3.spiders.push({ id: 'sp', body: E.makeBody({ pos: [24, y3, 27], r: 0.45, h: 0.8 }), home: [24, 27], yaw: 0, state: 'hunt', t: 6 * T, attention: 4, target: [24, 24], hits: 0, stun: 0, dead: false, cooldown: 0, silkId: null, lastHeard: 0, called: false, wander: [24, 27] });
      s3.player.body.pos = [24, 1.1, 24];
      step(s3, {});
      const telegraph = s3.spiders[0].state === 'windup';
      run(s3, 25, {});
      const bitten = s3.player.hp < s3.cfg.maxHp;
      return warned && fled && trampled && telegraph && bitten ? true : `warn ${warned}, flee ${fled}, trample ${trampled}, tele ${telegraph}, bite ${bitten}`;
    }),
    check('world events: wind turns and a cap collapses on schedule', () => {
      const s = init({ ...quiet, windturn_s: 1 }, tinyWorld(), 16);
      run(s, 40, {});
      const turned = s.phase === 1 && Math.abs(s.wind.strength - 4) < 1.5;
      const s2 = init({ ...quiet, collapse_every_s: 1 }, tinyWorld(), 17);
      addCap(s2, E.worldOf(s2), 36, 36, { h: 5, r: 3, growTicks: 0, softTicks: 999999, collapseTicks: 999999 });
      run(s2, 60, {});
      const collapsed = s2.caps.length === 0;
      return turned && collapsed ? true : `turned ${turned}, collapsed ${collapsed}`;
    }),
    check('find: the hook blade unlocks cut and writes the journal', () => {
      const w = tinyWorld({ objects: [{ id: 'blade1', kind: 'hookblade', pos: [25, 1, 25], size: [0.35, 0.8, 0.35], solid: false, props: { find: 'blade' } }] });
      const s = init({ ...quiet }, w, 18);
      s.player.body.pos = [24, 1.1, 24];
      run(s, 6, {});
      return s.blade && s.journal.some((j) => j.id === 'find-blade') ? true : `blade ${s.blade}, journal ${s.journal.map((j) => j.id).join(',')}`;
    }),
    check('cheap failure: at zero hearts you wake at a bed with full spores; a long fall hurts', () => {
      const s = init({ ...quiet }, tinyWorld(), 19);
      s.player.hp = 1;
      hurt(s, 1, 'fall');
      step(s, {});
      const woke = s.player.knockouts > 0 && s.player.hp === s.cfg.maxHp && s.player.spores === s.player.sporeMax;
      const s2 = init({ ...quiet }, tinyWorld(), 20);
      s2.player.body.pos = [24, 22, 24];
      s2.player.body.vel = [0, 0, 0];
      run(s2, 120, {});
      const hurtFall = s2.player.hp < s2.cfg.maxHp;
      return woke && hurtFall ? true : `woke ${woke}, fall ${hurtFall}`;
    }),
    check('goal: standing at the elder ring marks it done', () => {
      const w = tinyWorld({ objects: [{ id: 'elderring', kind: 'elderring', pos: [24, 10, 24], size: [20, 2, 20], solid: false, props: { goal: 'elder' } }] });
      const s = init({ ...quiet }, w, 21);
      s.player.body.pos = [24, 10, 24];
      step(s, {});
      return s.goalDone ? true : `goal ${s.goalDone}`;
    }),
  ];
}
