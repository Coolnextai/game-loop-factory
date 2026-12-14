import * as E from './engine/index.js';

export const meta = {
  id: 'candle-dragon-refire',
  contract: 'adventure3d/1',
  engine: '0.2.0',
  tickRate: E.TICK_RATE,
  verbs: ['slide', 'pour', 'chisel', 'winch'],
  controls: { a: '滑（蹬冰）', b: '注（按住）', x: '凿（按住）', y: '拖（按住，需绞盘）' },
  maxTicks: E.TICK_RATE * 60 * 20,
};

// 两个会自己回来的世界阶段：风道吹起、木星影落下。
export const phases = [
  { id: 'lane', name: '风道', recurs: true },
  { id: 'shadow', name: '木星影', recurs: true },
];

const T = E.TICK_RATE;
const PI = Math.PI;

// ---- 确定性数学：只用 + - * / % 和 sqrt，任何引擎下结果一致
function dsqrt(x) { return Math.sqrt(x > 0 ? x : 0); }
function hlen(x, z) { return dsqrt(x * x + z * z); }
function dxz(a, b) { const dx = a[0] - b[0]; const dz = a[2] - b[2]; return dsqrt(dx * dx + dz * dz); }
function angWrap(a) {
  let r = a % (2 * PI);
  if (r > PI) r -= 2 * PI;
  else if (r < -PI) r += 2 * PI;
  return r;
}
function atanCore(t) {
  const t2 = t * t;
  let term = t;
  let sum = t;
  for (let n = 3; n <= 35; n += 2) { term *= -t2; sum += term / n; }
  return sum;
}
function atanPos(u) {
  if (u > 1) return PI / 2 - atanPos(1 / u);
  if (u > 0.4142135623730951) return PI / 4 + atanCore((u - 1) / (u + 1));
  return atanCore(u);
}
function atanD(t) { return t < 0 ? -atanPos(-t) : atanPos(t); }
function atan2d(y, x) {
  if (x > 0) return atanD(y / x);
  if (x < 0) return y >= 0 ? atanD(y / x) + PI : atanD(y / x) - PI;
  return y > 0 ? PI / 2 : y < 0 ? -PI / 2 : 0;
}
function sind(x) {
  let r = x % (2 * PI);
  if (r > PI) r -= 2 * PI;
  else if (r < -PI) r += 2 * PI;
  if (r > PI / 2) r = PI - r;
  else if (r < -PI / 2) r = -PI - r;
  const r2 = r * r;
  return r * (1 - r2 / 6 * (1 - r2 / 20 * (1 - r2 / 42 * (1 - r2 / 72 * (1 - r2 / 110 * (1 - r2 / 156 * (1 - r2 / 210)))))));
}
function cosd(x) { return sind(x + PI / 2); }
function fwd(yaw) { return [sind(yaw), 0, cosd(yaw)]; }
function norm3(v) {
  const d = dsqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  return d > 1e-9 ? [v[0] / d, v[1] / d, v[2] / d] : [0, 0, 0];
}
function turnTo(from, target, maxStep) {
  const d = angWrap(target - from);
  if (Math.abs(d) <= maxStep) return angWrap(target);
  return angWrap(from + (d < 0 ? -maxStep : maxStep));
}

const num = (p, k, d) => (Number.isFinite(p?.[k]) ? p[k] : d);
const emit = (s, e) => { s.events.push(e); };
const isShade = (s) => s.shadow.phase !== 'clear' || s.forceShadow > 0;

export function setPhase(state, id) {
  if (id === 'lane') {
    state.forceLane = 10 * T;
    state.forceShadow = 0;
    state.shadow.phase = 'clear';
    state.shadow.t = 999999;
  } else if (id === 'shadow') {
    state.forceShadow = 10 * T;
    state.forceLane = 0;
    state.shadow.phase = 'dark';
    state.shadow.t = 10 * T;
  }
  return state;
}

export function init(params, spec, seed) {
  const world = E.loadWorld(spec);
  const c = {
    speed: num(params, 'player_speed', 5.0),
    jump: num(params, 'jump_speed', 7.4),
    slide: num(params, 'slide_speed', 4.5),
    maxSpeed: 11,
    freezeStart: num(params, 'freeze_start_s', 3),
    freezeFull: num(params, 'freeze_full_s', 6),
    thawSpeed: 6,
    thawTime: 1.5,
    pourRate: num(params, 'pour_rate', 12),
    spillRate: 6,
    chiselRate: num(params, 'chisel_rate', 0.5),
    chiselCost: 20,
    winchCost: num(params, 'winch_cost', 18),
    winchPull: num(params, 'winch_pull_speed', 1.5),
    batteryRegen: num(params, 'battery_regen', 9),
    lanePeriod: num(params, 'lane_period_s', 30),
    lanePush: num(params, 'lane_push', 7),
    shadowPeriod: num(params, 'shadow_period_s', 55),
    shadowFirst: num(params, 'shadow_first_s', 8),
    shellSpeed: 1.7,
    shellWindup: num(params, 'shellback_windup_s', 0.8),
    maxHp: Math.max(1, Math.round(num(params, 'max_hp', 3))),
  };

  const obj = (id) => E.objectById(world, id);
  const spawn = world.spawn.slice();
  const sy = E.topAt(world, spawn[0], spawn[2]);
  const spawnSafe = [spawn[0], Number.isFinite(sy) ? sy : spawn[1], spawn[2]];

  const state = {
    worldId: world.id,
    rng: E.seedRng(seed),
    tick: 0,
    cfg: c,
    status: 'running',
    endReason: null,
    storm: 0,
    lane: { t: Math.round(c.lanePeriod * T), dir: 1, warned: false },
    shadow: { phase: 'clear', t: Math.round(c.shadowPeriod * T), stay: c.shadowFirst, visits: 0, period: c.shadowPeriod },
    forceLane: 0,
    forceShadow: 0,
    gone: [],
    events: [],
    granted: { winch: false },
    intakes: [],
    breaks: [],
    barrels: [],
    shells: [],
    lanes: [],
    vents: [],
    pools: [],
    slicks: [],
    crawler: null,
    floe: null,
    poolOpen: false,
    goalDone: false,
  };

  state.player = {
    body: E.makeBody({ pos: spawnSafe.slice(), r: 0.4, h: 1.7, step: 0.55 }),
    yaw: 0, hp: c.maxHp, fuel: 100, battery: 100,
    solid: 0, freeze: 0, fastT: 0, invuln: 0,
    safe: spawnSafe.slice(), slideCd: 0, launch: 0, mode: 'walk',
    pouring: false, chiseling: false, winching: false, winchTarget: null,
  };

  const crust = obj('crust');
  if (crust) state.breaks.push({ id: 'crust', kind: 'crust', thick: 1.0, prog: 0, pos: crust.pos.slice(), size: crust.size.slice(), color: crust.color || '#b8e2f0' });
  const throat = obj('throat');
  if (throat) state.breaks.push({ id: 'throat', kind: 'throat', thick: 1.5, prog: 0, pos: throat.pos.slice(), size: throat.size.slice(), color: throat.color || '#b8e2f0' });
  for (const r of E.objectsOfKind(world, 'pressure-ridge')) {
    state.breaks.push({ id: r.id, kind: 'ridge', thick: 1.2, prog: 0, pos: r.pos.slice(), size: r.size.slice(), color: r.color || '#b8e2f0' });
  }
  for (const w of E.objectsOfKind(world, 'ice-wall')) {
    state.breaks.push({ id: w.id, kind: 'wall', thick: 1.5, prog: 0, pos: w.pos.slice(), size: w.size.slice(), color: w.color || '#b8e2f0' });
  }
  const cab = obj('winch');
  if (cab) state.breaks.push({ id: 'winch', kind: 'cabinet', thick: 1.0, prog: 0, pos: cab.pos.slice(), size: cab.size.slice(), color: cab.color || '#8b9098' });

  const low = obj('intake-low');
  if (low) state.intakes.push({ id: 'intake-low', pos: low.pos.slice(), size: low.size.slice(), need: low.props?.pour || 45, fill: 0, done: false, ring: 'low' });
  const ign = obj('igniter');
  if (ign) state.intakes.push({ id: 'igniter', pos: ign.pos.slice(), size: ign.size.slice(), need: ign.props?.pour || 20, fill: 0, done: false, ring: 'ignite' });

  const fp = obj('fuel-pool');
  if (fp) state.pools.push({ id: 'fuel-pool', pos: fp.pos.slice() });
  const fw = obj('far-well');
  if (fw) state.pools.push({ id: 'far-well', pos: fw.pos.slice() });

  for (const o of E.objectsOfKind(world, 'fuel-barrel')) {
    state.barrels.push({ id: o.id, pos: o.pos.slice(), attach: -1, offset: [0, 0, 0], fuel: o.props?.fuel || 40, taken: false });
  }

  for (const o of E.objectsOfKind(world, 'shellback')) {
    const x = o.pos[0], z = o.pos[2];
    const ty = E.topAt(world, x, z, Infinity, state.gone);
    const y = Number.isFinite(ty) ? ty : o.pos[1];
    state.shells.push({
      id: o.id,
      body: E.makeBody({ pos: [x, y + 0.06, z], r: 0.9, h: 1.5, step: 0.5 }),
      home: [x, y, z], pi: 0, yaw: 0, state: 'roam', t: 0, plates: 2, alive: true, cool: 0, chisT: 0,
    });
  }

  const cr = obj('crawler');
  if (cr) {
    state.crawler = {
      id: 'crawler',
      pos: cr.pos.slice(),
      path: [cr.pos.slice(), [cr.pos[0], cr.pos[1], cr.pos[2] - 28]],
      pi: 1, yaw: 0, state: 'drive',
    };
    for (let i = 0; i < state.barrels.length; i++) {
      const bar = state.barrels[i];
      if (dxz(bar.pos, cr.pos) < 9) {
        bar.attach = i;
        bar.offset = [(i * 2 - 1) * 0.8, 1.1, 0];
      }
    }
  }

  const fo = obj('floe');
  if (fo) {
    const bx = fo.pos[0], bz = fo.pos[2];
    const ch = E.columnHeight(world, bx, bz);
    state.floe = {
      id: 'floe',
      pos: [bx, (Number.isFinite(ch) ? ch : fo.pos[1]) + 0.05, bz],
      size: [5, 0.45, 5],
      bridge: fo.props?.bridge || null,
    };
    if (!state.gone.includes('floe')) state.gone.push('floe');
  }

  for (const o of E.objectsOfKind(world, 'wind-lane')) {
    state.lanes.push({ id: o.id, pos: o.pos.slice(), size: o.size.slice(), axis: o.props?.axis || 'z', push: o.props?.push || c.lanePush });
  }

  for (const o of E.objectsOfKind(world, 'exhaust-vent')) {
    state.vents.push({ id: o.id, pos: o.pos.slice(), size: o.size.slice(), lift: o.props?.lift || 14, t: 300, t2: 0, state: 'idle' });
  }

  return state;
}

// ---------------------------------------------------------------- helpers

function laneHere(state, pos) {
  for (const ln of state.lanes) {
    if (Math.abs(pos[0] - ln.pos[0]) <= ln.size[0] / 2 + 0.6 &&
        Math.abs(pos[2] - ln.pos[2]) <= ln.size[2] / 2 + 0.6 &&
        Math.abs(pos[1] - ln.pos[1]) <= 3.5) return ln;
  }
  return null;
}

function applyLanePush(state, world, body, mul) {
  if (isShade(state)) return false;
  let any = false;
  for (const ln of state.lanes) {
    if (Math.abs(body.pos[0] - ln.pos[0]) > ln.size[0] / 2 + 0.6) continue;
    if (Math.abs(body.pos[2] - ln.pos[2]) > ln.size[2] / 2 + 0.6) continue;
    if (Math.abs(body.pos[1] - ln.pos[1]) > 3.5) continue;
    const ax = ln.axis === 'x' ? [1, 0] : [0, 1];
    const want = (ln.push + state.storm * 2) * state.lane.dir * mul;
    const along = body.vel[0] * ax[0] + body.vel[2] * ax[1];
    if ((state.lane.dir > 0 && along < want) || (state.lane.dir < 0 && along > want)) {
      const add = want - along;
      body.vel[0] += ax[0] * add;
      body.vel[2] += ax[1] * add;
    }
    any = true;
  }
  return any;
}

function ventAt(state, b) {
  for (const v of state.vents) {
    if (Math.abs(b.pos[0] - v.pos[0]) <= v.size[0] / 2 + 0.5 &&
        Math.abs(b.pos[2] - v.pos[2]) <= v.size[2] / 2 + 0.5 &&
        b.pos[1] >= v.pos[1] - 0.6 && b.pos[1] <= v.pos[1] + v.size[1] + 1.5) return v;
  }
  return null;
}

function slickAt(state, pos) {
  for (const s of state.slicks) {
    if (hlen(s.x - pos[0], s.z - pos[2]) <= s.r) return s;
  }
  return null;
}

function addSlick(state, pos) {
  for (const s of state.slicks) {
    if (hlen(s.x - pos[0], s.z - pos[2]) < 1.5) { s.t = 12 * T; return; }
  }
  if (state.slicks.length > 24) state.slicks.shift();
  state.slicks.push({ x: pos[0], z: pos[2], r: 2, t: 12 * T });
}

function extraBoxes(state) {
  const list = [];
  if (state.floe) list.push(E.boxOf({ id: state.floe.id, pos: state.floe.pos, size: state.floe.size }));
  return list;
}

function floeBox(state) {
  const f = state.floe;
  if (!f) return null;
  return E.boxOf({ id: f.id, pos: f.pos, size: f.size });
}

function ridingFloe(state) {
  const box = floeBox(state);
  if (!box) return false;
  const b = state.player.body;
  const top = box.max[1];
  if (b.pos[1] < top - 0.6 || b.pos[1] > top + 0.9) return false;
  return b.pos[0] >= box.min[0] - 0.5 && b.pos[0] <= box.max[0] + 0.5 &&
    b.pos[2] >= box.min[2] - 0.5 && b.pos[2] <= box.max[2] + 0.5;
}

function moveFloe(state, dx, dz) {
  const f = state.floe;
  if (!f) return;
  const b = state.player.body;
  const ride = ridingFloe(state);
  f.pos[0] += dx;
  f.pos[2] += dz;
  if (ride) {
    b.pos[0] += dx;
    b.pos[2] += dz;
    const ox = f.pos[0] - b.pos[0];
    const oz = f.pos[2] - b.pos[2];
    const od = hlen(ox, oz);
    if (od > 0.05) {
      const k = Math.min(od, 2.5 * E.DT);
      b.pos[0] += ox / od * k;
      b.pos[2] += oz / od * k;
    }
  }
}

function thawFuel(state) {
  const pl = state.player;
  if (pl.solid === 0) return;
  pl.solid = 0;
  pl.freeze = 0;
  pl.fastT = 0;
  emit(state, 'thaw');
}

function respawn(state) {
  const pl = state.player;
  const s = pl.safe;
  pl.body.pos = [s[0], s[1] + 0.06, s[2]];
  pl.body.vel = [0, 0, 0];
  pl.body.onGround = false;
  pl.invuln = Math.max(pl.invuln, 45);
  emit(state, 'respawn');
}

function ko(state) {
  const pl = state.player;
  pl.hp = state.cfg.maxHp;
  pl.fuel = 0;
  pl.battery = 100;
  pl.body.pos = pl.safe.slice();
  pl.body.vel = [0, 0, 0];
  pl.invuln = 90;
  emit(state, 'knockout');
}

function hurt(state, from, amount) {
  const pl = state.player;
  if (pl.invuln > 0) return false;
  pl.hp -= amount;
  pl.invuln = 60;
  emit(state, 'hit');
  if (pl.hp <= 0) ko(state);
  else respawn(state);
  return true;
}

function fellDown(state) {
  const pl = state.player;
  pl.hp -= 1;
  pl.invuln = Math.max(pl.invuln, 60);
  emit(state, 'fell');
  if (pl.hp <= 0) ko(state);
  else respawn(state);
}

function onIntakeDone(state, it) {
  if (it.done) return;
  it.done = true;
  it.fill = it.need;
  emit(state, 'intake:' + it.id);
  state.storm = Math.min(3, state.storm + 1);
  emit(state, 'storm-up');
  const filled = state.intakes.filter((i) => i.done).length;
  state.shadow.period = Math.max(25, state.cfg.shadowPeriod - 5 * filled);
}

function clearBreak(state, world, br) {
  if (br.prog < br.thick) return;
  if (!state.gone.includes(br.id)) state.gone.push(br.id);
  emit(state, 'clear:' + br.id);
  if (br.kind === 'crust') { state.poolOpen = true; emit(state, 'pool-open'); }
  if (br.kind === 'cabinet') { state.granted.winch = true; emit(state, 'winch'); }
  if (br.kind === 'ridge') { state.storm = Math.max(0, state.storm - 1); emit(state, 'vent-storm'); }
  if (br.kind === 'throat') emit(state, 'throat-open');
}

function hitShell(state, world, sh, kind) {
  if (!sh || !sh.alive || sh.cool > 0) return;
  sh.cool = 18;
  sh.plates -= 1;
  emit(state, 'shell-hit:' + sh.id);
  const b = sh.body;
  const pb = state.player.body;
  const dx = b.pos[0] - pb.pos[0];
  const dz = b.pos[2] - pb.pos[2];
  const d = hlen(dx, dz) || 1;
  const kb = kind === 'ram' ? 3 : 1.2;
  b.pos[0] += dx / d * kb;
  b.pos[2] += dz / d * kb;
  const ty = E.topAt(world, b.pos[0], b.pos[2], Infinity, state.gone);
  if (Number.isFinite(ty)) b.pos[1] = ty + 0.06;
  if (sh.state !== 'hunker') { sh.state = 'recover'; sh.t = 24; }
  if (sh.plates <= 0) { sh.alive = false; emit(state, 'shell-down:' + sh.id); }
}

// ---------------------------------------------------------------- systems

function stepClock(state, world) {
  const l = state.lane;
  if (state.forceLane > 0) state.forceLane--;
  l.t -= 1;
  const warnAt = Math.round(2 * T);
  if (!l.warned && l.t <= warnAt && l.t > 0) { l.warned = true; emit(state, 'lane-warn'); }
  if (l.t <= 0) {
    l.dir = -l.dir;
    l.t = Math.round(state.cfg.lanePeriod * T);
    l.warned = false;
    emit(state, 'lane-flip');
    if (!isShade(state)) {
      const pb = state.player.body;
      if (laneHere(state, pb.pos)) pb.vel[1] = Math.max(pb.vel[1], 1.8);
      for (const sh of state.shells) {
        if (sh.alive && laneHere(state, sh.body.pos)) sh.body.vel[1] = Math.max(sh.body.vel[1], 1.6);
      }
    }
  }
  stepShadow(state);
}

function stepShadow(state) {
  const sh = state.shadow;
  if (state.forceShadow > 0) {
    state.forceShadow -= 1;
    if (state.forceShadow === 0) { sh.phase = 'clear'; sh.t = Math.round(sh.period * T); }
    return;
  }
  if (sh.t > 900000) return;
  sh.t -= 1;
  if (sh.t > 0) return;
  if (sh.phase === 'clear') {
    sh.phase = 'sweep';
    sh.t = 4 * T;
    emit(state, 'shadow-sweep');
  } else if (sh.phase === 'sweep') {
    sh.phase = 'dark';
    sh.t = Math.round(sh.stay * T);
    emit(state, 'shadow-dark');
    if (sh.stay >= 30 && state.status === 'running') {
      state.status = 'lost';
      state.endReason = 'jupiter-swallowed';
      emit(state, 'shadow-loss');
    }
  } else {
    sh.phase = 'clear';
    sh.visits += 1;
    sh.stay = Math.min(30, sh.stay + 2);
    const filled = state.intakes.filter((i) => i.done).length;
    sh.period = Math.max(25, state.cfg.shadowPeriod - 5 * filled);
    sh.t = Math.round(sh.period * T);
    emit(state, 'shadow-end');
  }
}

function stepFuel(state) {
  const pl = state.player;
  const c = state.cfg;
  const shade = isShade(state);
  const b = pl.body;
  const sp = hlen(b.vel[0], b.vel[2]);
  if (sp >= c.thawSpeed) pl.fastT += 1;
  else pl.fastT = 0;
  const need = Math.max(8, Math.round(c.thawTime * T * (shade ? 0.5 : 1)));
  if (pl.fastT >= need && pl.solid !== 0) thawFuel(state);
  if (pl.solid === 2) return;
  const fStart = Math.max(10, Math.round(c.freezeStart * T * (shade ? 0.5 : 1)));
  const fFull = Math.max(20, Math.round(c.freezeFull * T * (shade ? 0.5 : 1)));
  if (sp >= 1) pl.freeze = Math.max(0, pl.freeze - 4);
  else pl.freeze += 1;
  pl.solid = pl.freeze >= fFull ? 2 : pl.freeze >= fStart ? 1 : 0;
}

function doSlide(state, world, inp) {
  const pl = state.player;
  const b = pl.body;
  const c = state.cfg;
  const v = ventAt(state, b);
  if (v) {
    emit(state, 'verb:slide');
    launchFromVent(state, world, v);
    return;
  }
  if (!b.onGround || pl.slideCd > 0) return;
  const dir = inp.moving ? norm3([inp.move[0], 0, inp.move[1]]) : fwd(pl.yaw);
  const sp = hlen(b.vel[0], b.vel[2]);
  const ns = Math.min(c.maxSpeed, Math.max(sp + c.slide, c.slide));
  b.vel[0] = dir[0] * ns;
  b.vel[2] = dir[2] * ns;
  b.vel[1] = c.jump;
  b.onGround = false;
  pl.slideCd = 8;
  emit(state, 'verb:slide');
}

function launchFromVent(state, world, v) {
  const pl = state.player;
  const b = pl.body;
  const g = world.gravity || 24;
  b.vel[1] = dsqrt(2 * g * (v.lift || 14));
  const ign = E.objectById(world, 'igniter');
  let dx;
  let dz;
  if (ign) { dx = ign.pos[0] - b.pos[0]; dz = ign.pos[2] - b.pos[2]; }
  else { const f = fwd(pl.yaw); dx = f[0]; dz = f[2]; }
  const d = hlen(dx, dz);
  if (d > 0.1) {
    const hs = Math.min(9, Math.max(1.5, d / 1.7));
    b.vel[0] = dx / d * hs;
    b.vel[2] = dz / d * hs;
  }
  b.onGround = false;
  pl.launch = 100;
  emit(state, 'launch');
}

function doPour(state, world) {
  const pl = state.player;
  const b = pl.body;
  const c = state.cfg;
  if (pl.fuel <= 0) return;
  const mul = pl.solid === 2 ? 0 : pl.solid === 1 ? 0.5 : 1;
  if (mul <= 0) return;
  let best = null;
  let bd = 1e9;
  for (const it of state.intakes) {
    if (it.done) continue;
    const d = dxz(it.pos, b.pos);
    if (d <= 3.5 && Math.abs(it.pos[1] - b.pos[1]) <= 3.5 && d < bd) { bd = d; best = it; }
  }
  if (best) {
    const amt = Math.min(c.pourRate * mul * E.DT, pl.fuel, best.need - best.fill);
    if (amt > 0) {
      pl.fuel -= amt;
      best.fill += amt;
      pl.pouring = true;
    }
    if (best.fill >= best.need - 1e-6) onIntakeDone(state, best);
    return;
  }
  if (b.onGround) {
    const amt = Math.min(c.spillRate * mul * E.DT, pl.fuel);
    if (amt > 0) {
      pl.fuel -= amt;
      pl.pouring = true;
      addSlick(state, b.pos);
    }
  }
}

function doChisel(state, world) {
  const pl = state.player;
  const b = pl.body;
  const c = state.cfg;
  if (pl.battery <= 0.5) return;
  let shell = null;
  let sd = 1e9;
  for (const sh of state.shells) {
    if (!sh.alive) continue;
    const d = dxz(sh.body.pos, b.pos);
    if (d <= 2.6 && Math.abs(sh.body.pos[1] - b.pos[1]) < 2.5 && d < sd) { sd = d; shell = sh; }
  }
  if (shell) {
    pl.chiseling = true;
    pl.battery = Math.max(0, pl.battery - c.chiselCost * E.DT);
    shell.chisT += E.DT;
    if (shell.chisT >= 0.45) { shell.chisT = 0; hitShell(state, world, shell, 'chisel'); }
    return;
  }
  let best = null;
  let bd = 1e9;
  for (const br of state.breaks) {
    if (br.prog >= br.thick || state.gone.includes(br.id)) continue;
    const d = dxz(br.pos, b.pos) - Math.max(br.size[0], br.size[2]) / 2;
    if (d <= 2.5 && Math.abs(br.pos[1] + br.size[1] / 2 - (b.pos[1] + 0.9)) < 3.5 && d < bd) { bd = d; best = br; }
  }
  if (!best) return;
  pl.chiseling = true;
  pl.battery = Math.max(0, pl.battery - c.chiselCost * E.DT);
  const rate = c.chiselRate * (isShade(state) ? 3 : 1);
  best.prog = Math.min(best.thick, best.prog + rate * E.DT);
  clearBreak(state, world, best);
}

function doWinch(state, world) {
  const pl = state.player;
  const b = pl.body;
  const c = state.cfg;
  if (pl.battery <= 0.5) return;
  let best = null;
  let bd = 9.1;
  for (const bar of state.barrels) {
    if (bar.taken) continue;
    const d = dxz(bar.pos, b.pos);
    if (d < bd && Math.abs(bar.pos[1] - b.pos[1]) < 6) { bd = d; best = { t: 'barrel', o: bar, id: bar.id }; }
  }
  if (state.floe) {
    const d = dxz(state.floe.pos, b.pos);
    if (d < bd && Math.abs(state.floe.pos[1] - b.pos[1]) < 6) { bd = d; best = { t: 'floe', o: state.floe, id: state.floe.id }; }
  }
  for (const sh of state.shells) {
    if (!sh.alive) continue;
    const d = dxz(sh.body.pos, b.pos);
    if (d < bd && Math.abs(sh.body.pos[1] - b.pos[1]) < 6) { bd = d; best = { t: 'shell', o: sh, id: sh.id }; }
  }
  if (!best) return;
  pl.winching = true;
  pl.winchTarget = best.id;
  pl.battery = Math.max(0, pl.battery - c.winchCost * E.DT);

  if (best.t === 'barrel') {
    const bar = best.o;
    bar.attach = -1;
    const d = dxz(bar.pos, b.pos);
    if (d > 1.6) {
      const dx = b.pos[0] - bar.pos[0];
      const dz = b.pos[2] - bar.pos[2];
      const n = hlen(dx, dz) || 1;
      bar.pos[0] += dx / n * c.winchPull * E.DT;
      bar.pos[2] += dz / n * c.winchPull * E.DT;
      const ty = E.topAt(world, bar.pos[0], bar.pos[2], Infinity, state.gone);
      if (Number.isFinite(ty)) bar.pos[1] = ty + 0.6;
    } else {
      bar.taken = true;
      pl.fuel = Math.min(100, pl.fuel + bar.fuel);
      emit(state, 'pickup:' + bar.id);
    }
  } else if (best.t === 'floe') {
    const f = state.floe;
    if (ridingFloe(state)) {
      const tgt = f.bridge ? E.objectById(world, f.bridge) : null;
      if (tgt) {
        const dx = tgt.pos[0] - f.pos[0];
        const dz = tgt.pos[2] - f.pos[2];
        const d = hlen(dx, dz);
        if (d > 0.9) moveFloe(state, dx / d * 4.5 * E.DT, dz / d * 4.5 * E.DT);
      }
    } else {
      const d = dxz(f.pos, b.pos);
      if (d > 1.8) {
        const dx = b.pos[0] - f.pos[0];
        const dz = b.pos[2] - f.pos[2];
        const n = hlen(dx, dz) || 1;
        moveFloe(state, dx / n * c.winchPull * E.DT, dz / n * c.winchPull * E.DT);
      }
    }
  } else {
    const sh = best.o;
    if (sh.alive) {
      const dx = b.pos[0] - sh.body.pos[0];
      const dz = b.pos[2] - sh.body.pos[2];
      const n = hlen(dx, dz) || 1;
      sh.body.vel[0] = dx / n * c.winchPull;
      sh.body.vel[2] = dz / n * c.winchPull;
    }
  }
}

function stepPlayer(state, world, inp) {
  const pl = state.player;
  const b = pl.body;
  const c = state.cfg;
  if (pl.invuln > 0) pl.invuln -= 1;
  if (pl.slideCd > 0) pl.slideCd -= 1;
  if (pl.launch > 0) pl.launch -= 1;

  if (inp.moving && pl.launch <= 0) pl.yaw = turnTo(pl.yaw, atan2d(inp.move[0], inp.move[1]), 14 * E.DT);

  if (inp.pressed.a) doSlide(state, world, inp);
  if (inp.pressed.b) {
    emit(state, 'verb:pour');
    if (pl.solid === 2) emit(state, 'fuel-frozen');
    else if (pl.fuel <= 0) emit(state, 'fuel-empty');
  }
  if (inp.pressed.x) {
    emit(state, 'verb:chisel');
    if (pl.battery <= 0.5) emit(state, 'no-battery');
  }
  if (inp.pressed.y && state.granted.winch) emit(state, 'verb:winch');

  pl.pouring = false;
  pl.chiseling = false;
  pl.winching = false;
  pl.winchTarget = null;
  if (inp.held.b) doPour(state, world);
  if (inp.held.x) doChisel(state, world);
  if (inp.held.y && state.granted.winch) doWinch(state, world);

  const holdOn = pl.winching && ridingFloe(state);
  const mat = E.materialAt(world, b.pos[0], b.pos[2]);
  const slick = slickAt(state, b.pos);
  let fri;
  if (!b.onGround) fri = 0.2;
  else if (slick) fri = 0.4;
  else if (mat === 'ice' || mat === 'crust' || mat === 'snow') fri = 1.5;
  else if (mat === 'steel') fri = 22;
  else fri = 12;

  const inLane = laneHere(state, b.pos) !== null;
  const boosted = state.forceLane > 0 || inLane;

  if (holdOn) {
    b.vel[0] = 0;
    b.vel[2] = 0;
  } else if (pl.launch <= 0) {
    if (inp.moving) {
      const sp0 = hlen(b.vel[0], b.vel[2]);
      if (sp0 <= c.speed + 0.3) {
        const accel = (b.onGround ? 34 : 12) * E.DT;
        const tx = inp.move[0] * c.speed;
        const tz = inp.move[1] * c.speed;
        const dx = tx - b.vel[0];
        const dz = tz - b.vel[2];
        const dl = hlen(dx, dz);
        if (dl > 1e-6) {
          const st = Math.min(dl, accel);
          b.vel[0] += dx / dl * st;
          b.vel[2] += dz / dl * st;
        }
      } else {
        const ca = atan2d(b.vel[0], b.vel[2]);
        const wa = atan2d(inp.move[0], inp.move[1]);
        const na = turnTo(ca, wa, (b.onGround ? 3.0 : 1.4) * E.DT);
        b.vel[0] = sind(na) * sp0;
        b.vel[2] = cosd(na) * sp0;
        if (!b.onGround && sp0 < c.maxSpeed) {
          b.vel[0] += inp.move[0] * 8 * E.DT;
          b.vel[2] += inp.move[1] * 8 * E.DT;
        }
      }
    }
    if (inp.held.a && b.onGround) {
      const dir = inp.moving ? norm3([inp.move[0], 0, inp.move[1]]) : fwd(pl.yaw);
      const along = b.vel[0] * dir[0] + b.vel[2] * dir[2];
      if (along < c.maxSpeed) {
        const add = Math.min(20 * E.DT, c.maxSpeed - along);
        b.vel[0] += dir[0] * add;
        b.vel[2] += dir[2] * add;
      }
    }
  }

  const spF = hlen(b.vel[0], b.vel[2]);
  if (spF > 0.001) {
    const dec = fri * E.DT;
    const k = Math.max(0, spF - dec) / spF;
    b.vel[0] *= k;
    b.vel[2] *= k;
  }

  if (!boosted) {
    const sp2 = hlen(b.vel[0], b.vel[2]);
    if (sp2 > c.maxSpeed + 0.01) {
      const k = c.maxSpeed / sp2;
      b.vel[0] *= k;
      b.vel[2] *= k;
    }
  }

  if (state.forceLane > 0 && inp.moving && pl.launch <= 0) {
    const dir = norm3([inp.move[0], 0, inp.move[1]]);
    const sp3 = hlen(b.vel[0], b.vel[2]);
    if (sp3 < 21) {
      const add = Math.min(26 * E.DT, 21 - sp3);
      b.vel[0] += dir[0] * add;
      b.vel[2] += dir[2] * add;
    }
  }

  applyLanePush(state, world, b, 1);

  const preSpeed = hlen(b.vel[0], b.vel[2]);
  b.grav = 1;
  E.moveBody(world, b, extraBoxes(state), E.DT, state.gone);

  if (b.landed && (b.landSpeed || 0) >= 7) thawFuel(state);
  else if (b.hitWall && preSpeed >= 7) thawFuel(state);

  for (const sh of state.shells) {
    if (!sh.alive) continue;
    if (preSpeed >= 7 && E.touching(b, sh.body, 0.35)) {
      hitShell(state, world, sh, 'ram');
      b.vel[0] *= 0.6;
      b.vel[2] *= 0.6;
    }
  }

  const m2 = E.materialAt(world, b.pos[0], b.pos[2]);
  const ride = ridingFloe(state);
  if (b.pos[1] < -2 || (b.onGround && m2 === 'chasm' && !ride)) {
    fellDown(state);
  } else if (b.onGround && !ride && state.tick % 15 === 0 && m2 !== 'chasm' && m2 !== null && Number.isFinite(b.pos[1])) {
    pl.safe = [b.pos[0], b.pos[1] + 0.06, b.pos[2]];
  }

  stepFuel(state);

  const spNow = hlen(b.vel[0], b.vel[2]);
  if (spNow < 1 && !pl.chiseling && !pl.winching) {
    pl.battery = Math.min(100, pl.battery + (isShade(state) ? 3 : c.batteryRegen) * E.DT);
  }

  for (const pool of state.pools) {
    if (pool.id === 'fuel-pool' && !state.poolOpen) continue;
    if (dxz(pool.pos, b.pos) <= 2.6 && Math.abs(pool.pos[1] - b.pos[1]) < 3 && spNow >= 1) {
      pl.fuel = Math.min(100, pl.fuel + 30 * E.DT);
    }
  }

  pl.mode = pl.launch > 0 ? 'ride' : !b.onGround ? 'air' : pl.pouring ? 'pour' : pl.chiseling ? 'chisel' : pl.winching ? 'winch' : 'walk';
}

function stepShells(state, world) {
  const pl = state.player;
  const c = state.cfg;
  const shade = isShade(state);
  for (const sh of state.shells) {
    if (!sh.alive) continue;
    if (sh.cool > 0) sh.cool -= 1;
    const b = sh.body;
    const d = dxz(b.pos, pl.body.pos);
    const dy = Math.abs(b.pos[1] - pl.body.pos[1]);
    const psp = hlen(pl.body.vel[0], pl.body.vel[2]);
    const noticeR = psp > 4 ? 14 : psp > 0.6 ? 6 : 0;
    const pulled = pl.winching && pl.winchTarget === sh.id;
    if (sh.t > 0) sh.t -= 1;

    if (shade && sh.state !== 'hunker') sh.state = 'hunker';

    if (!pulled) {
      if (sh.state === 'hunker') {
        b.vel[0] *= 0.75;
        b.vel[2] *= 0.75;
        if (!shade) sh.state = 'roam';
      } else if (sh.state === 'roam') {
        sh.pi += 0.6 * E.DT;
        const tx = sh.home[0] + sind(sh.pi) * 5;
        const tz = sh.home[2] + cosd(sh.pi) * 5;
        const dx = tx - b.pos[0];
        const dz = tz - b.pos[2];
        const n = hlen(dx, dz) || 1;
        b.vel[0] = E.approach(b.vel[0], dx / n * c.shellSpeed, 14 * E.DT);
        b.vel[2] = E.approach(b.vel[2], dz / n * c.shellSpeed, 14 * E.DT);
        sh.yaw = atan2d(dx, dz);
        if (noticeR > 0 && d <= noticeR && dy < 4) {
          sh.state = 'alert';
          emit(state, 'shell-notice');
        }
      } else if (sh.state === 'alert') {
        if (noticeR === 0 || d > noticeR + 4) {
          sh.state = 'roam';
        } else {
          const dx = pl.body.pos[0] - b.pos[0];
          const dz = pl.body.pos[2] - b.pos[2];
          const n = hlen(dx, dz) || 1;
          b.vel[0] = E.approach(b.vel[0], dx / n * c.shellSpeed * 1.6, 20 * E.DT);
          b.vel[2] = E.approach(b.vel[2], dz / n * c.shellSpeed * 1.6, 20 * E.DT);
          sh.yaw = atan2d(dx, dz);
          if (d <= 4.2 && dy < 2.5) {
            sh.state = 'windup';
            sh.t = Math.max(9, Math.round(c.shellWindup * T));
            emit(state, 'telegraph:' + sh.id);
          }
        }
      } else if (sh.state === 'windup') {
        b.vel[0] = 0;
        b.vel[2] = 0;
        if (sh.t <= 0) {
          const dx = pl.body.pos[0] - b.pos[0];
          const dz = pl.body.pos[2] - b.pos[2];
          const n = hlen(dx, dz) || 1;
          b.vel[0] = dx / n * 17;
          b.vel[2] = dz / n * 17;
          sh.state = 'lunge';
          sh.t = 9;
          emit(state, 'shell-lunge:' + sh.id);
        }
      } else if (sh.state === 'lunge') {
        if (E.touching(b, pl.body, 0.3)) hurt(state, b.pos, 1);
        if (sh.t <= 0) { sh.state = 'recover'; sh.t = 36; }
      } else if (sh.state === 'recover') {
        b.vel[0] *= 0.8;
        b.vel[2] *= 0.8;
        if (sh.t <= 0) sh.state = noticeR > 0 && d <= noticeR + 4 ? 'alert' : 'roam';
      }
    }

    applyLanePush(state, world, b, 1);
    b.grav = 1;
    E.moveBody(world, b, [], E.DT, state.gone);
    if (b.pos[1] < -2 || (b.onGround && E.materialAt(world, b.pos[0], b.pos[2]) === 'chasm')) {
      sh.alive = false;
      emit(state, 'shell-lost:' + sh.id);
    }
  }
}

function stepCrawler(state, world) {
  const cr = state.crawler;
  if (cr) {
    if (isShade(state)) {
      cr.state = 'wait';
    } else {
      cr.state = 'drive';
      const tgt = cr.path[cr.pi];
      const dx = tgt[0] - cr.pos[0];
      const dz = tgt[2] - cr.pos[2];
      const d = hlen(dx, dz);
      if (d < 0.8) {
        cr.pi = (cr.pi + 1) % cr.path.length;
      } else {
        cr.pos[0] += dx / d * 1.6 * E.DT;
        cr.pos[2] += dz / d * 1.6 * E.DT;
        cr.yaw = atan2d(dx, dz);
      }
      const ty = E.topAt(world, cr.pos[0], cr.pos[2], Infinity, state.gone);
      if (Number.isFinite(ty)) cr.pos[1] = ty;
    }
  }
  for (let i = 0; i < state.barrels.length; i++) {
    const bar = state.barrels[i];
    if (bar.taken || bar.attach < 0 || !state.crawler) continue;
    bar.pos = [
      state.crawler.pos[0] + bar.offset[0],
      state.crawler.pos[1] + bar.offset[1],
      state.crawler.pos[2] + bar.offset[2],
    ];
  }
}

function stepVents(state, world) {
  const pl = state.player;
  for (const v of state.vents) {
    if (v.state === 'erupt') {
      v.t2 -= 1;
      if (v.t2 <= 0) { v.state = 'idle'; v.t = 300; }
      continue;
    }
    v.t -= 1;
    if (v.t === 30 && v.state !== 'charge') v.state = 'charge';
    if (v.t <= 0) {
      v.state = 'erupt';
      v.t2 = 15;
      if (ventAt(state, pl.body) === v) launchFromVent(state, world, v);
      emit(state, 'vent-erupt');
    }
  }
}

function stepSlicks(state) {
  for (const s of state.slicks) s.t -= 1;
  state.slicks = state.slicks.filter((s) => s.t > 0);
}

function checkGoal(state) {
  if (state.status !== 'running') return;
  const low = state.intakes.find((i) => i.id === 'intake-low');
  const ign = state.intakes.find((i) => i.id === 'igniter');
  const thr = state.breaks.find((b) => b.kind === 'throat');
  const lowDone = low ? low.done : false;
  const ignDone = ign ? ign.done : false;
  const thrDone = thr ? state.gone.includes('throat') : false;
  state.goalDone = lowDone && ignDone && thrDone;
  if (state.goalDone) {
    state.status = 'won';
    state.endReason = 'ignited';
    emit(state, 'win');
  }
}

export function step(state, action) {
  if (state.status !== 'running') return state;
  const world = E.worldOf(state);
  const inp = E.readInput(state, action);
  state.events = [];
  state.tick += 1;
  stepClock(state, world);
  if (state.status === 'running') stepPlayer(state, world, inp);
  stepShells(state, world);
  stepCrawler(state, world);
  stepVents(state, world);
  stepSlicks(state);
  checkGoal(state);
  return state;
}

// ---------------------------------------------------------------- observe

const MESSAGES = {
  'lane-warn': '风道要换向了：雪在打旋',
  'lane-flip': '风道换向！阵风掀起人和兽',
  'shadow-sweep': '木星的影子扫过冰原',
  'shadow-dark': '影里：冰变脆，燃料冻得更快，风道停吹',
  'shadow-end': '影子过去了，天又亮起来',
  'shadow-loss': '影长 30 秒，太阳被吞掉了',
  thaw: '猛冲把罐里的燃料摇化了',
  hit: '被打倒 −1，回最近的安全地面',
  fell: '掉进裂谷 −1',
  respawn: '回到最近的安全地面',
  knockout: '你倒下了，在营地醒来，罐是空的',
  win: '烛龙点着了！',
  launch: '排气口把你抛上肩台',
  'vent-charge': '排气口在蓄压',
  'vent-erupt': '排气口喷发',
  winch: '撬开钢板柜：拿到绞盘',
  'pool-open': '冻壳破开，液池露出来了',
  'throat-open': '排气喉凿通了',
  'fuel-frozen': '燃料冻实了：先跑起来摇化',
  'fuel-empty': '罐里没有燃料了：去液池舀',
  'no-battery': '电池空了：站住回充（停下会冻燃料）',
  'storm-up': '注料让风暴升了一级',
  'vent-storm': '凿断压力冰脊，风暴泄了一级',
  'shell-notice': '壳兽感到冰下震动',
  'shell-down': '壳兽倒了',
  'shell-lost': '壳兽掉进裂谷',
};

export function observe(state) {
  const world = E.worldOf(state);
  const pl = state.player;
  const b = pl.body;
  const shade = isShade(state);
  const entities = [];

  for (const it of state.intakes) {
    const near = dxz(it.pos, b.pos) <= 3.5;
    entities.push({
      id: it.id, kind: 'intake', pos: it.pos.slice(), yaw: 0, size: it.size.slice(),
      hostile: false,
      state: it.done ? 'full' : pl.pouring && near ? 'filling' : 'idle',
      color: it.done ? '#6ee7ff' : '#8fd8ea',
    });
  }
  for (const br of state.breaks) {
    if (state.gone.includes(br.id)) continue;
    entities.push({
      id: br.id, kind: br.kind, pos: br.pos.slice(), yaw: 0, size: br.size.slice(),
      hostile: false, state: br.prog > 0.02 ? 'cracking' : 'solid', color: br.color,
    });
  }
  for (const bar of state.barrels) {
    if (bar.taken) continue;
    entities.push({
      id: bar.id, kind: 'barrel', pos: bar.pos.slice(), yaw: 0, size: [1.2, 1.2, 1.2],
      hostile: false, state: bar.attach >= 0 ? 'riding' : 'loose', color: '#ffb347',
    });
  }
  for (const sh of state.shells) {
    if (!sh.alive) continue;
    entities.push({
      id: sh.id, kind: 'shellback', pos: sh.body.pos.slice(), yaw: sh.yaw,
      size: [1.8, 1.5, 1.8], hostile: true, state: sh.state, hp: sh.plates, color: '#6f8c9c',
    });
  }
  if (state.crawler) {
    entities.push({
      id: state.crawler.id, kind: 'crawler', pos: state.crawler.pos.slice(), yaw: state.crawler.yaw,
      size: [2, 1.5, 3], hostile: false, state: state.crawler.state, color: '#d59a4a',
    });
  }
  if (state.floe) {
    entities.push({
      id: state.floe.id, kind: 'floe', pos: state.floe.pos.slice(), yaw: 0, size: state.floe.size.slice(),
      hostile: false, state: pl.winching && pl.winchTarget === state.floe.id ? 'hauled' : 'float', color: '#dff6ff',
    });
  }
  for (const v of state.vents) {
    entities.push({
      id: v.id, kind: 'vent', pos: v.pos.slice(), yaw: 0, size: v.size.slice(),
      hostile: false, state: v.state, color: v.state === 'charge' ? '#ffe28a' : '#a8d8ef',
    });
  }
  for (const ln of state.lanes) {
    const d = state.lane.dir;
    let yaw = 0;
    if (ln.axis === 'x') yaw = d > 0 ? PI / 2 : -PI / 2;
    else yaw = d > 0 ? 0 : PI;
    entities.push({
      id: ln.id, kind: 'lane', pos: ln.pos.slice(), yaw, size: ln.size.slice(),
      hostile: false, state: shade ? 'still' : state.lane.warned ? 'warning' : 'blowing', color: '#bfe9ff',
    });
  }

  const objectives = [];
  const crustObj = E.objectById(world, 'crust');
  if (crustObj) objectives.push({ id: 'crust', label: '凿开冰封的油井', pos: crustObj.pos.slice(), done: state.gone.includes('crust') });
  const low = state.intakes.find((i) => i.id === 'intake-low');
  if (low) objectives.push({ id: 'intake-low', label: '注满下环', pos: low.pos.slice(), done: low.done });
  const thr = state.breaks.find((x) => x.kind === 'throat');
  if (thr) objectives.push({ id: 'throat', label: '凿开排气喉', pos: thr.pos.slice(), done: state.gone.includes('throat') });
  const ign = state.intakes.find((i) => i.id === 'igniter');
  if (ign) objectives.push({ id: 'igniter', label: '注满点火环', pos: ign.pos.slice(), done: ign.done });

  const messages = [];
  const seen = {};
  for (const e of state.events) {
    let m = MESSAGES[e];
    if (!m && e.startsWith('pickup:')) m = '料桶到手：燃料 +40';
    if (!m && e.startsWith('clear:')) m = '凿开了';
    if (!m && e.startsWith('intake:')) m = '注满了';
    if (m && !seen[m]) { seen[m] = 1; messages.push(m); }
  }
  if (pl.fuel <= 0 && !seen['罐']) messages.push('罐里没有燃料了：去液池舀');

  const doneCount = objectives.filter((o) => o.done).length;
  const sh = state.shadow;
  const hud = [
    { label: '目标', value: doneCount + '/' + objectives.length },
    { label: '燃料状态', value: pl.solid === 2 ? '冻实' : pl.solid === 1 ? '半凝' : '液态' },
    { label: '风暴', value: state.storm + ' 级' },
    { label: '风道', value: Math.max(0, Math.ceil(state.lane.t / T)) + ' 秒后换向' },
    {
      label: '木星影',
      value: sh.phase === 'dark' ? '暗 ' + Math.ceil(sh.t / T) + ' 秒（影长 ' + sh.stay + ' 秒）'
        : sh.phase === 'sweep' ? '影子扫来'
        : Math.ceil(sh.t / T) + ' 秒',
    },
  ];

  const region = E.regionAt(world, b.pos[0], b.pos[2]);
  return {
    tick: state.tick,
    tickRate: E.TICK_RATE,
    status: state.status,
    endReason: state.endReason,
    player: {
      pos: b.pos.slice(), vel: b.vel.slice(), yaw: pl.yaw, radius: b.r, height: b.h,
      hp: pl.hp, maxHp: state.cfg.maxHp, onGround: b.onGround, mode: pl.mode, invuln: pl.invuln,
    },
    resources: [
      { id: 'fuel', name: '燃料', value: Math.round(pl.fuel), max: 100 },
      { id: 'battery', name: '电池', value: Math.round(pl.battery), max: 100 },
    ],
    abilities: state.granted.winch ? ['slide', 'pour', 'chisel', 'winch'] : ['slide', 'pour', 'chisel'],
    entities,
    objectives,
    goal: { label: '把液态燃料灌满下环、凿开排气喉、灌满点火环，点亮烛龙', done: state.status === 'won' },
    region: region ? region.name : null,
    events: state.events.slice(),
    messages,
    hud,
    sky: {
      color: shade ? '#0d1420' : '#2b3442',
      light: shade ? 0.28 : 0.55,
      bodies: [
        { id: 'jupiter', dir: [0.62, 0.17, -0.77], size: 6 + sh.visits * 2.2 + sh.stay * 0.3, color: '#d9b08c' },
        { id: 'sun', dir: [-0.6, 0.13, 0.78], size: 3.2, color: shade ? '#8a8f9c' : '#fff6d8' },
      ],
    },
  };
}

export function status(state) {
  return state.status;
}

export function unlockAll(state) {
  state.granted.winch = true;
  const br = state.breaks.find((b) => b.kind === 'cabinet');
  if (br) {
    br.prog = br.thick;
    if (!state.gone.includes(br.id)) state.gone.push(br.id);
  }
  return state;
}

export function hashState(state) {
  return E.hashValue(state);
}

// ---------------------------------------------------------------- self tests

function tinyWorld(extra = {}) {
  return {
    size: [40, 40], cell: 2, waterLevel: -100, quantize: 0.5,
    base: { height: 1, material: 'ice' },
    materials: {
      ice: { color: '#cfe0ea' }, rock: { color: '#6c727c' }, steel: { color: '#8b9098' },
      crust: { color: '#b8e2f0' }, chasm: { color: '#18202c' },
    },
    ops: [], objects: [], regions: [], spawn: [40, 40],
    ...extra,
  };
}

function run(s, n, action = {}) {
  for (let i = 0; i < n; i += 1) step(s, typeof action === 'function' ? action(i, s) : action);
  return s;
}

function check(name, fn) {
  try {
    const d = fn();
    return { name, pass: d === true, detail: d === true ? '' : String(d) };
  } catch (e) {
    return { name, pass: false, detail: 'threw: ' + (e && e.message ? e.message : e) };
  }
}

export function selfTests() {
  const p = {};
  return [
    check('滑：地面按 a 蹬冰，立刻加速离地并发出 verb:slide', () => {
      const s = init(p, tinyWorld(), 1);
      run(s, 5, {});
      step(s, { a: true });
      const v = hlen(s.player.body.vel[0], s.player.body.vel[2]);
      return s.events.includes('verb:slide') && v > 3 && !s.player.body.onGround
        ? true : 'events ' + s.events.join(',') + ' v ' + v.toFixed(2) + ' ground ' + s.player.body.onGround;
    }),
    check('注：液态灌得进注料口，冻实一滴不进', () => {
      const w = tinyWorld({ objects: [{ id: 'intake-low', kind: 'intake', pos: [40, 40], size: [1.2, 1.2, 1.2], solid: false, props: { pour: 20, ring: 'low' } }] });
      const s = init(p, w, 1);
      s.player.body.pos = [40, 1.06, 42];
      s.player.fuel = 100;
      s.player.solid = 2;
      s.player.freeze = 300;
      run(s, 40, { b: true });
      const frozen = s.intakes[0].fill;
      s.player.solid = 0;
      s.player.freeze = 0;
      s.player.body.pos = [40, 1.06, 42];
      run(s, 30, { b: true });
      return frozen === 0 && s.intakes[0].fill > 5 ? true : 'frozen ' + frozen + ' liquid ' + s.intakes[0].fill.toFixed(1);
    }),
    check('凿：按住 x 凿开冻壳、耗电池；电池空了凿不动', () => {
      const w = tinyWorld({ objects: [{ id: 'crust', kind: 'well-crust', pos: [40, 40], size: [5, 0.8, 5], solid: true, props: { clears: 'chisel' } }] });
      const s = init(p, w, 1);
      s.player.body.pos = [40, 1.06, 44];
      s.player.battery = 100;
      run(s, 120, { x: true });
      const ok = s.gone.includes('crust') && s.player.battery < 100;
      const t = init(p, w, 2);
      t.player.body.pos = [40, 1.06, 44];
      t.player.battery = 0;
      run(t, 120, { x: true });
      return ok && !t.gone.includes('crust') ? true : 'ok ' + ok + ' battery ' + s.player.battery.toFixed(1) + ' tGone ' + t.gone.join(',');
    }),
    check('拖：未解锁按 y 无效；解锁后把料桶拖到身边 +40 燃料', () => {
      const w = tinyWorld({ objects: [
        { id: 'winch', kind: 'tool-cabinet', pos: [30, 40], size: [2, 2.5, 1.5], solid: true, props: { grants: 'winch' } },
        { id: 'barrel-a', kind: 'fuel-barrel', pos: [44, 40], size: [1.2, 1.2, 1.2], solid: false, props: { fuel: 40 } },
      ] });
      const s = init(p, w, 1);
      s.player.body.pos = [38, 1.06, 40];
      s.player.fuel = 20;
      const x0 = s.barrels[0].pos[0];
      run(s, 30, { y: true });
      const locked = Math.abs(s.barrels[0].pos[0] - x0) < 0.01;
      unlockAll(s);
      run(s, 120, { y: true });
      return locked && s.player.fuel > 50 ? true : 'locked ' + locked + ' fuel ' + s.player.fuel.toFixed(1);
    }),
    check('活流：站住 3 秒开始凝固、6 秒冻实；以 6 m/s 跑 1.5 秒摇化', () => {
      const s = init(p, tinyWorld(), 1);
      run(s, 100, {});
      const slush = s.player.solid;
      run(s, 100, {});
      const frozen = s.player.solid;
      run(s, 90, { move: [1, 0], a: true });
      return slush === 1 && frozen === 2 && s.player.solid === 0
        ? true : 'slush ' + slush + ' frozen ' + frozen + ' after ' + s.player.solid;
    }),
    check('风道：站进道里被沿道推走；到点换向；影里停吹', () => {
      const w = tinyWorld({ objects: [{ id: 'lane-1', kind: 'wind-lane', pos: [40, 1, 40], size: [6, 0.2, 30], solid: false, props: { axis: 'z', push: 7, period: 30 } }] });
      const s = init(p, w, 1);
      s.player.body.pos = [40, 1.1, 40];
      run(s, 10, {});
      const a = s.player.body.vel[2];
      s.player.body.pos = [40, 1.1, 40];
      s.player.body.vel = [0, 0, 0];
      s.lane.t = 1;
      run(s, 12, {});
      const b = s.player.body.vel[2];
      setPhase(s, 'shadow');
      s.player.body.pos = [40, 1.1, 40];
      s.player.body.vel = [0, 0, 0];
      run(s, 10, {});
      const c = Math.abs(s.player.body.vel[2]);
      return a > 4 && b < -4 && c < 1 ? true : 'a ' + a.toFixed(2) + ' b ' + b.toFixed(2) + ' c ' + c.toFixed(2);
    }),
    check('木星影：先扫过再变暗，影里冰脆三倍，影长每次 +2 s，30 s 则失败', () => {
      const s = init(p, tinyWorld(), 1);
      const seen = [s.shadow.phase];
      s.shadow.t = 2;
      run(s, 600, (i, st) => {
        if (seen[seen.length - 1] !== st.shadow.phase) seen.push(st.shadow.phase);
        return {};
      });
      const stay = s.shadow.stay;
      const w = tinyWorld({ objects: [{ id: 'throat', kind: 'exhaust-throat', pos: [40, 40], size: [4, 3, 4], solid: true, props: { clears: 'chisel' } }] });
      const a = init(p, w, 1);
      a.player.body.pos = [40, 1.06, 44];
      a.player.battery = 100;
      run(a, 20, { x: true });
      const pa = a.breaks[0].prog;
      const b = init(p, w, 1);
      b.player.body.pos = [40, 1.06, 44];
      b.player.battery = 100;
      setPhase(b, 'shadow');
      run(b, 20, { x: true });
      const pb = b.breaks[0].prog;
      const l = init(p, tinyWorld(), 1);
      l.shadow.stay = 30;
      l.shadow.t = 2;
      run(l, 200, {});
      const ok = seen[0] === 'clear' && seen.indexOf('sweep') > 0 && seen.indexOf('dark') > seen.indexOf('sweep') && stay === 10 && pb > pa * 2.5 && l.status === 'lost';
      return ok ? true : 'seen ' + seen.join(',') + ' stay ' + stay + ' pa ' + pa.toFixed(2) + ' pb ' + pb.toFixed(2) + ' l ' + l.status;
    }),
    check('壳兽：先张壳 0.8 s（telegraph）再扑，扑中 −1；两片壳破即倒', () => {
      const w = tinyWorld({ objects: [{ id: 'shellback-1', kind: 'shellback', pos: [44, 40], size: [2, 1.5, 2], solid: false, props: { patrol: 'yard' } }] });
      const s = init(p, w, 1);
      s.player.body.pos = [40, 1.06, 40];
      let tele = false;
      let hurt = false;
      run(s, 400, (i, st) => {
        const e = observe(st).entities.find((x) => x.id === 'shellback-1');
        if (e && /windup/.test(e.state)) tele = true;
        if (st.player.hp < st.cfg.maxHp) hurt = true;
        return i % 20 < 10 ? { move: [1, 0] } : { move: [-1, 0] };
      });
      const t = init(p, w, 2);
      const sh = t.shells[0];
      hitShell(t, E.worldOf(t), sh, 'chisel');
      sh.cool = 0;
      hitShell(t, E.worldOf(t), sh, 'chisel');
      return tele && hurt && !sh.alive ? true : 'tele ' + tele + ' hurt ' + hurt + ' alive ' + sh.alive;
    }),
    check('裂谷：掉下去 −1 hp 并回到安全地面', () => {
      const w = tinyWorld({ ops: [{ op: 'rect', min: [24, 0], max: [48, 64], height: -6, mode: 'set', material: 'chasm' }] });
      const s = init(p, w, 1);
      const world = E.worldOf(s);
      s.player.body.pos = [62, E.topAt(world, 62, 30) + 0.06, 30];
      s.player.body.vel = [0, 0, 0];
      s.player.safe = s.player.body.pos.slice();
      let fell = false;
      for (let i = 0; i < 300 && !fell; i += 1) {
        step(s, { move: [-1, 0] });
        fell = s.events.includes('fell');
      }
      const m = E.materialAt(world, s.player.body.pos[0], s.player.body.pos[2]);
      return fell && s.player.hp === s.cfg.maxHp - 1 && m !== 'chasm'
        ? true : 'fell ' + fell + ' hp ' + s.player.hp + ' x ' + s.player.body.pos[0].toFixed(1) + ' mat ' + m;
    }),
    check('排气口：站在上面按 a 被弹上 14 m（通往肩台的链接）', () => {
      const w = tinyWorld({ objects: [
        { id: 'vent', kind: 'exhaust-vent', pos: [40, 40], size: [3, 0.5, 3], solid: true, props: { lift: 14, verb: 'slide' } },
        { id: 'igniter', kind: 'igniter-ring', pos: [40, 46], size: [1.5, 0.6, 1.5], solid: false, props: { pour: 20 } },
      ] });
      const s = init(p, w, 1);
      s.player.body.pos = [40, 1.6, 40];
      step(s, { a: true });
      const up = s.player.body.vel[1];
      let peak = 0;
      run(s, 90, (i, st) => { peak = Math.max(peak, st.player.body.pos[1]); return { move: [0, 1] }; });
      return up > 15 && peak > 8 ? true : 'up ' + up.toFixed(1) + ' peak ' + peak.toFixed(1);
    }),
    check('风暴：注满下环升一级，凿断压力冰脊降一级', () => {
      const w = tinyWorld({ objects: [
        { id: 'intake-low', kind: 'intake', pos: [36, 36], size: [1.2, 1.2, 1.2], solid: false, props: { pour: 5, ring: 'low' } },
        { id: 'ridge-n', kind: 'pressure-ridge', pos: [44, 36], size: [4, 3, 2], solid: true, props: { clears: 'chisel', storm: -1 } },
      ] });
      const s = init(p, w, 1);
      s.player.body.pos = [36, 1.06, 38];
      s.player.fuel = 100;
      const s0 = s.storm;
      run(s, 60, { b: true });
      const s1 = s.storm;
      const br = s.breaks.find((x) => x.kind === 'ridge');
      br.prog = br.thick;
      clearBreak(s, E.worldOf(s), br);
      return s0 === 0 && s1 === 1 && s.storm === 0 ? true : 'storm ' + s0 + ' -> ' + s1 + ' -> ' + s.storm;
    }),
    check('目标链：灌满下环、凿开排气喉、灌满点火环 → 点亮烛龙', () => {
      const w = tinyWorld({ objects: [
        { id: 'intake-low', kind: 'intake', pos: [36, 36], size: [1.2, 1.2, 1.2], solid: false, props: { pour: 45, ring: 'low' } },
        { id: 'throat', kind: 'exhaust-throat', pos: [44, 36], size: [4, 3, 4], solid: true, props: { clears: 'chisel' } },
        { id: 'igniter', kind: 'igniter-ring', pos: [36, 44], size: [1.5, 0.6, 1.5], solid: false, props: { pour: 20, ring: 'ignite' } },
      ] });
      const s = init(p, w, 1);
      s.player.body.pos = [36, 1.06, 39];
      s.player.fuel = 100;
      run(s, 240, { b: true });
      const lowDone = s.intakes[0].done;
      s.player.body.pos = [44, 1.06, 40];
      s.player.battery = 100;
      run(s, 160, { x: true });
      const throatDone = s.gone.includes('throat');
      s.player.body.pos = [36, 1.06, 44];
      s.player.fuel = 60;
      s.player.solid = 0;
      s.player.freeze = 0;
      run(s, 100, { b: true });
      return lowDone && throatDone && s.status === 'won' ? true : 'low ' + lowDone + ' throat ' + throatDone + ' status ' + s.status;
    }),
  ];
}

// ---------------------------------------------------------------- moments

export const moments = [
  {
    id: 'dash-pour',
    name: '疾行注料',
    core: 'live-fuel',
    ticks: 300,
    setup(params) {
      const s = init(params, tinyWorld({
        size: [32, 16], spawn: [16, 16],
        objects: [{ id: 'intake-low', kind: 'intake', pos: [40, 16], size: [1.2, 1.2, 1.2], solid: false, props: { pour: 10, ring: 'low' } }],
      }), 11);
      s.player.body.pos = [16, 1.06, 16];
      s.player.fuel = 100;
      return s;
    },
    input: (t) => ({ move: t < 240 ? [1, 0] : [0, 0], b: t >= 130 && t < 175 }),
    done: (s) => s.intakes.length > 0 && s.intakes[0].done === true,
  },
  {
    id: 'lane-step-off',
    name: '风道下车',
    core: 'lanes',
    ticks: 200,
    setup(params) {
      const s = init(params, tinyWorld({
        size: [32, 16], spawn: [14, 16],
        base: { height: 1, material: 'rock' },
        objects: [{ id: 'lane-1', kind: 'wind-lane', pos: [28, 1, 16], size: [48, 0.2, 6], solid: false, props: { axis: 'x', push: 7, period: 30 } }],
        ops: [{ op: 'rect', min: [22, 6], max: [32, 11], height: -6, mode: 'set', material: 'chasm' }],
      }), 5);
      s.player.body.pos = [14, 1.1, 16];
      return s;
    },
    input: (t) => (t < 75 ? {} : t < 110 ? { move: [0, -1] } : {}),
    done: (s) => s.player.hp === s.cfg.maxHp && s.player.body.pos[2] < 12.8 &&
      s.player.body.pos[0] > 30 && s.player.body.pos[0] < 45 && s.player.body.pos[1] > 0.2,
  },
  {
    id: 'shadow-chisel',
    name: '影里凿喉',
    core: 'shadow',
    ticks: 260,
    setup(params) {
      const s = init(params, tinyWorld({
        objects: [{ id: 'throat', kind: 'exhaust-throat', pos: [40, 40], size: [4, 3, 4], solid: true, props: { clears: 'chisel' } }],
      }), 3);
      const br = s.breaks.find((b) => b.kind === 'throat');
      if (br) br.thick = 2.0;
      s.player.body.pos = [40, 1.06, 44];
      s.player.battery = 34;
      s.shadow.phase = 'clear';
      s.shadow.t = 90;
      s.shadow.stay = 8;
      return s;
    },
    input: (t) => ({ x: t >= 100 && t < 200 }),
    done: (s) => s.gone.includes('throat'),
  },
];
