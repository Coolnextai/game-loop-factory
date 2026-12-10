import * as E from './engine/index.js';

// 刹海 (Brake the Sea)
// The rotation of the Earth is a four-notch dial. Every notch moves the sea:
// west basin -6/-3/0/+4 m, north wall +18/+12/+5/-4 m, east strait -4/-1/+3/+7 m,
// axis base +2/+5/+8/+12 m (relative to sea level). Pull the three counterweight
// pins, then set the rotation to 0 at the axis wheel. Salt crust grows on the
// sea floor every time the water leaves; thin plates fall after 1.5 s of load.
// Verbs: pole (a: vault / pry / notch / pry pin / punt), dive (x hold: swim down),
// sound (y: knock, reveal thin crust and lure rustbots), throw (b: lead weight).

export const meta = {
  id: 'brake-the-sea',
  contract: 'adventure3d/1',
  engine: '0.2.0',
  tickRate: E.TICK_RATE,
  verbs: ['pole', 'dive', 'sound', 'throw'],
  controls: {
    a: '撑：撑杆跳 / 撬锈机 / 拨档 / 撬销 / 撑筏',
    b: '抛：甩出铅锤',
    x: '潜：在水里按住下潜',
    y: '测：敲杆照出薄壳、引来锈机',
  },
  maxTicks: E.TICK_RATE * 60 * 20,
};

const TICK = E.TICK_RATE;
const INVULN = 45;
const SAFE_EVERY = 20;
const RIDE_TICKS = 70;
const VAULT_UP = 11.6;
const VAULT_FWD = 6.6;

const num = (p, k, d) => (Number.isFinite(p?.[k]) ? p[k] : d);

const BASINS = [
  { id: 'west', region: 'west-yard', levels: [-6, -3, 0, 4] },
  { id: 'north', region: 'sea-wall', levels: [18, 12, 5, -4] },
  { id: 'east', region: 'strait', levels: [-4, -1, 3, 7] },
  { id: 'axis', region: 'axis', levels: [2, 5, 8, 12] },
];
const BASIN_BY_REGION = { 'west-yard': 0, 'sea-wall': 1, strait: 2, axis: 3 };

const LINKS = [
  { id: 'surge-north', from: 'notch-n-base', to: 'pin-n', verb: 'pole' },
  { id: 'dive-west', from: [52, 94], to: 'pin-w', verb: 'dive' },
  { id: 'throw-west', from: 'skybridge-w', to: 'pin-w', verb: 'throw' },
  { id: 'raft-east', from: 'raft-e', to: 'pin-e', verb: 'pole' },
  { id: 'lift-axis', from: 'lift-bucket', to: 'axis', verb: 'pole' },
];

const PIN_IDS = ['pin-w', 'pin-n', 'pin-e'];
const PIN_LABEL = { 'pin-w': '西闸的配重销', 'pin-n': '北墙的配重销', 'pin-e': '东峡的配重销' };

const emit = (s, e) => { s.events.push(e); };
const say = (s, m) => { s.messages.push(m); };
const allPins = (s) => PIN_IDS.every((id) => s.pins[id] !== false);

function objPos(world, o) {
  if (!o || !o.pos) return [0, 0, 0];
  if (o.pos.length >= 3) return [o.pos[0], o.pos[1], o.pos[2]];
  const x = o.pos[0], z = o.pos[1];
  return [x, E.topAt(world, x, z), z];
}

function waterYAt(state, world, x, z) {
  const r = E.regionAt(world, x, z);
  if (r && BASIN_BY_REGION[r.id] !== undefined) return state.water.cur[BASIN_BY_REGION[r.id]];
  return world.waterLevel;
}

function respawnCrust(state) {
  for (const cr of state.crust) { cr.collapsed = false; cr.thin = false; cr.load = 0; cr.reveal = 0; }
  if (state.crust.length) state.crust[E.randInt(state, state.crust.length)].thin = true;
}

export function init(params, spec, seed) {
  const world = E.loadWorld(spec);
  const cfg = {
    speed: num(params, 'player_speed', 4.5),
    poleCost: num(params, 'pole_cost', 10),
    airMax: num(params, 'air_max', 100),
    airMaxPack: num(params, 'air_max_pack', 160),
    airRegen: num(params, 'air_regen', 7),
    diveCost: num(params, 'dive_cost', 8),
    swimSpeed: 3,
    diveSpeed: 2.5,
    hpMax: Math.max(1, Math.round(num(params, 'hp_max', 6))),
    notchHold: Math.round(num(params, 'notch_hold_s', 3) * TICK),
    pinHold: Math.round(num(params, 'pin_hold_s', 3) * TICK),
    botSpeed: num(params, 'rustbot_speed', 2.2),
    botTelegraph: Math.max(6, Math.round(num(params, 'rustbot_telegraph_s', 0.7) * TICK)),
    botReach: 1.8,
    botNotice: 6,
    surgeTicks: Math.max(30, Math.round(num(params, 'surge_seconds', 4) * TICK)),
    soundRange: num(params, 'sound_range_m', 22),
    soundReveal: 4 * TICK,
    soundCd: TICK,
    throwRange: num(params, 'throw_range_m', 18),
    throwCone: Math.PI / 6,
    crustLoad: Math.max(10, Math.round(num(params, 'crust_load_s', 1.5) * TICK)),
    linkRadius: 5.5,
  };
  const seaLevel = world.waterLevel;
  const startWater = BASINS.map((b) => seaLevel + b.levels[0]);
  const body = E.makeBody({ pos: world.spawn, r: 0.45, h: 1.8, step: 0.55 });
  const state = {
    worldId: world.id,
    rng: E.seedRng(seed),
    tick: 0,
    cfg,
    status: 'running',
    endReason: null,
    notch: 0,
    water: { from: startWater.slice(), cur: startWater.slice(), target: startWater.slice(), t: 9999, rate: [0, 0, 0, 0], nextAt: null, next: null },
    player: {
      body,
      yaw: 0,
      hp: cfg.hpMax,
      air: cfg.airMax,
      airMax: cfg.airMax,
      invuln: 0,
      mode: 'walk',
      pack: false,
      diving: false,
      drowning: 0,
      holding: null,
      punting: null,
      onRaft: null,
      pitT: 0,
      pitY: 0,
      soundCd: 0,
      throwCd: 0,
      safe: [body.pos[0], body.pos[1], body.pos[2]],
      knockouts: 0,
      inWater: false,
    },
    pins: { 'pin-w': false, 'pin-n': false, 'pin-e': false },
    axisDone: false,
    ride: null,
    proj: null,
    rustbots: [],
    crust: [],
    rafts: [],
    crane: null,
    keeper: null,
    gone: [],
    events: [],
    messages: [],
  };

  state.gone = ['raft-w', 'raft-e', 'cargo-hang'].filter((id) => !!E.objectById(world, id));

  for (const o of E.objectsOfKind(world, 'rustbot')) {
    const p = objPos(world, o);
    const patrol = ((o.props && o.props.patrol) || []).map((q) => [q[0], E.topAt(world, q[0], q[1]), q[1]]);
    state.rustbots.push({
      id: o.id, pos: p.slice(), home: p.slice(), yaw: 0, hp: 3, size: [1.6, 1.8, 1.6],
      state: 'work', leg: 0, patrol, wait: 0, windupT: 0, slamT: 0, recoverT: 0,
      alertT: 0, lureT: 0, lurePos: null, goal: null, dead: false, color: '#c47a3d',
    });
  }

  for (const o of E.objectsOfKind(world, 'crust')) {
    const p = objPos(world, o);
    state.crust.push({ id: o.id, pos: p.slice(), size: [o.size[0], 0.3, o.size[2]], thin: false, collapsed: false, load: 0, reveal: 0 });
  }

  for (const o of E.objectsOfKind(world, 'raft')) {
    state.rafts.push({ id: o.id, pos: objPos(world, o), size: o.size.slice() });
  }

  const crate = E.objectById(world, 'crane');
  const cargo = E.objectById(world, 'cargo-hang');
  if (crate && cargo) {
    const pivot = objPos(world, crate);
    const hang = objPos(world, cargo);
    state.crane = {
      id: 'crane',
      pivot,
      hangY: hang[1],
      radius: Math.max(1.5, E.distXZ(pivot, hang)),
      angle: Math.atan2(hang[0] - pivot[0], hang[2] - pivot[2]),
      cargo: { pos: hang.slice() },
      latchPos: [hang[0], hang[1] + 1.2, hang[2]],
      dropped: false,
    };
  }

  const kp = E.objectById(world, 'keeper');
  if (kp) {
    const k0 = objPos(world, kp);
    state.keeper = { pos: k0.slice(), a: [k0[0] - 4, k0[2] - 2], b: [k0[0] + 5, k0[2] + 3], t: 0, yaw: 0, color: '#9fb8c8' };
  }

  respawnCrust(state);
  if (state.crust.length) state.crust[0].thin = state.crust[0].thin || false;
  return state;
}

function hurt(state, from, amount, cause) {
  const pl = state.player;
  if (pl.invuln > 0) return false;
  const world = E.worldOf(state);
  pl.hp -= amount;
  pl.invuln = INVULN;
  pl.holding = null;
  emit(state, 'hit');
  if (cause === 'slam') say(state, '被锈机的铲臂砸中 −1');
  else if (cause === 'drown') say(state, '呛水 −1，被冲到最近的干地');
  else if (cause === 'cargo') say(state, '被吊臂落下的货箱砸中 −1');
  else if (cause === 'fall') say(state, '摔得太狠 −1');
  else say(state, '受伤 −1');
  if (pl.hp <= 0) { respawn(state, world); return true; }
  if (cause === 'drown') {
    let g = null;
    for (const o of E.objectsOfKind(world, 'gauge')) { const q = objPos(world, o); if (!g || E.distXZ(pl.body.pos, q) < E.distXZ(pl.body.pos, g)) g = q; }
    const p = g ? [g[0] + 2, E.topAt(world, g[0] + 2, g[2], Infinity, state.gone) + 0.2, g[2]] : pl.safe.slice();
    pl.body.pos = p;
    pl.body.vel = [0, 0, 0];
  }
  return true;
}

function respawn(state, world) {
  const pl = state.player;
  pl.knockouts++;
  pl.hp = state.cfg.hpMax;
  pl.airMax = pl.pack ? state.cfg.airMaxPack : state.cfg.airMax;
  pl.air = pl.airMax;
  pl.invuln = 90;
  pl.holding = null;
  pl.punting = null;
  pl.pitT = 0;
  pl.diving = false;
  let g = null;
  for (const o of E.objectsOfKind(world, 'gauge')) { const q = objPos(world, o); if (!g || E.distXZ(pl.body.pos, q) < E.distXZ(pl.body.pos, g)) g = q; }
  let p = [world.spawn[0], E.topAt(world, world.spawn[0], world.spawn[2], Infinity, state.gone) + 0.2, world.spawn[2]];
  if (g) p = [g[0] + 2, E.topAt(world, g[0] + 2, g[2], Infinity, state.gone) + 0.2, g[2]];
  pl.body.pos = p;
  pl.body.vel = [0, 0, 0];
  pl.safe = p.slice();
  emit(state, 'respawn');
  say(state, '在水位柱边醒来：生命与蓄气回满，拔掉的销还在');
}

function applyNotch(state, g) {
  state.notch = g;
  const seaLevel = E.worldOf(state).waterLevel;
  state.water.from = state.water.cur.slice();
  state.water.target = BASINS.map((b) => seaLevel + b.levels[g]);
  state.water.t = 0;
  state.water.nextAt = null;
  state.water.next = null;
  for (const bot of state.rustbots) if (!bot.dead) { bot.alertT = 0; bot.lureT = 0; bot.state = 'work'; }
  respawnCrust(state);
  emit(state, 'notch:' + g);
  say(state, '自转拨到 ' + g + ' 档：四个盆地的水位开始换地方');
}

function completeHold(state, world, h) {
  if (h.kind === 'pin') {
    if (state.pins[h.id]) return;
    state.pins[h.id] = true;
    emit(state, 'pin:' + h.id);
    say(state, PIN_LABEL[h.id] + '拔出来了');
  } else if (h.kind === 'notch') {
    applyNotch(state, (state.notch + 1) % 4);
  } else if (h.kind === 'axis') {
    if (allPins(state)) {
      state.axisDone = true;
      emit(state, 'axis');
      say(state, '主轮拨到零：自转刹住了，海开始退回两极');
    } else say(state, '主轮纹丝不动：三根配重销还没拔完');
  }
}

function pinNear(state, world, pos, r) {
  for (const id of PIN_IDS) {
    if (state.pins[id]) continue;
    const o = E.objectById(world, id);
    if (!o) continue;
    const p = objPos(world, o);
    if (E.distXZ(pos, p) < r && Math.abs(pos[1] - p[1]) < 5) return { id, pos: p };
  }
  return null;
}

function axisNear(state, world, pos, r) {
  const o = E.objectById(world, 'axis');
  if (!o) return null;
  const p = objPos(world, o);
  if (E.distXZ(pos, p) < r && Math.abs(pos[1] - p[1]) < 6) return { pos: p };
  return null;
}

function wheelNear(state, world, pos, r) {
  for (const o of E.objectsOfKind(world, 'notch-wheel')) {
    const p = objPos(world, o);
    if (E.distXZ(pos, p) < r && Math.abs(pos[1] - p[1]) < 5) return { id: o.id, pos: p };
  }
  return null;
}

function linkAt(state, world, verb, pos) {
  for (const L of LINKS) {
    if (L.verb !== verb) continue;
    let from;
    if (typeof L.from === 'string') {
      const o = E.objectById(world, L.from);
      if (!o) continue;
      from = objPos(world, o);
    } else from = [L.from[0], E.topAt(world, L.from[0], L.from[1]), L.from[1]];
    if (E.distXZ(pos, from) < state.cfg.linkRadius && Math.abs(pos[1] - from[1]) < 10) return { L, from };
  }
  return null;
}

function startRide(state, world, link) {
  const o = E.objectById(world, link.L.to);
  let to;
  if (o) { const p = objPos(world, o); to = [p[0], p[1] + 0.1, p[2]]; }
  else to = [link.from[0], link.from[1], link.from[2]];
  state.ride = { id: link.L.id, t: 0, dur: RIDE_TICKS, from: state.player.body.pos.slice(), to };
  state.player.holding = null;
  emit(state, 'ride:' + link.L.id);
  say(state, link.L.id === 'surge-north' ? '水从井口灌进来，把你一路托上去' :
    link.L.id === 'lift-axis' ? '升降斗被水托起来，直上主轴塔顶' :
    link.L.id === 'dive-west' ? '从装货廊道下潜，再从西销平台底下翻上来' :
    link.L.id === 'raft-east' ? '筏被浪头抬过门槛，靠上东浮台' : '铅锤甩出去，你顺着绳子荡过去');
}

function botInFront(state, pos, yaw, reach) {
  const f = E.forward(yaw);
  for (const bot of state.rustbots) {
    if (bot.dead) continue;
    const dx = bot.pos[0] - pos[0], dz = bot.pos[2] - pos[2];
    const d = Math.hypot(dx, dz);
    if (d > reach || d < 0.01) continue;
    if ((dx * f[0] + dz * f[2]) / d < 0.2) continue;
    if (Math.abs(bot.pos[1] - pos[1]) > 2.5) continue;
    return bot;
  }
  return null;
}

function killBot(state, bot, cause) {
  if (bot.dead) return;
  bot.dead = true;
  bot.state = 'dead';
  bot.hp = 0;
  emit(state, 'kill:' + bot.id);
  say(state, cause === 'water' ? '锈机泡进水里，短路沉底' : cause === 'crust' ? '锈机踩塌盐壳，掉进坑里' : cause === 'cargo' ? '货箱砸中锈机，散了' : '锈机散了');
}

function hitBot(state, world, bot, dmg, knock) {
  if (bot.dead) return;
  bot.hp -= dmg;
  if (bot.hp <= 0) { killBot(state, bot, 'smash'); return; }
  const pl = state.player;
  const dx = bot.pos[0] - pl.body.pos[0], dz = bot.pos[2] - pl.body.pos[2];
  const d = Math.hypot(dx, dz) || 1;
  const nx = bot.pos[0] + (dx / d) * knock;
  const nz = bot.pos[2] + (dz / d) * knock;
  const ny = E.topAt(world, nx, nz, Infinity, state.gone);
  if (bot.pos[1] - ny > 3) { killBot(state, bot, 'fall'); return; }
  bot.pos = [nx, ny, nz];
  const wy = waterYAt(state, world, nx, nz);
  if (wy - ny > 0.5) { killBot(state, bot, 'water'); return; }
  emit(state, 'stagger:' + bot.id);
}

function collapseCrust(state, cr, cause) {
  if (cr.collapsed) return;
  cr.collapsed = true;
  cr.reveal = 0;
  cr.load = 0;
  emit(state, 'crust:' + cr.id);
  say(state, '盐壳塌了，白色盐尘腾起来');
  for (const bot of state.rustbots) {
    if (bot.dead) continue;
    if (Math.abs(bot.pos[0] - cr.pos[0]) < cr.size[0] / 2 + 0.6 && Math.abs(bot.pos[2] - cr.pos[2]) < cr.size[2] / 2 + 0.6) killBot(state, bot, 'crust');
  }
  const pl = state.player;
  if (Math.abs(pl.body.pos[0] - cr.pos[0]) < cr.size[0] / 2 && Math.abs(pl.body.pos[2] - cr.pos[2]) < cr.size[2] / 2 && pl.body.pos[1] > cr.pos[1] - 0.8 && pl.body.pos[1] < cr.pos[1] + 1.4) {
    pl.pitT = 60;
    pl.pitY = cr.pos[1] + cr.size[1];
    pl.body.vel = [0, 0, 0];
    emit(state, 'pit');
    say(state, '你掉进盐壳下的坑里，几秒后爬出来');
  }
}

function dropCargo(state, world) {
  const cr = state.crane;
  if (!cr || cr.dropped) return;
  cr.dropped = true;
  const p = cr.cargo.pos.slice();
  const gy = E.topAt(world, p[0], p[2], Infinity, state.gone);
  cr.cargo.pos = [p[0], Math.max(gy, p[1] - 12), p[2]];
  emit(state, 'cargo-drop');
  say(state, '闩被打掉，货箱砸了下来');
  for (const c of state.crust) if (!c.collapsed && E.distXZ(c.pos, p) < 3.2) collapseCrust(state, c, 'cargo');
  for (const bot of state.rustbots) if (!bot.dead && E.distXZ(bot.pos, p) < 3.2) killBot(state, bot, 'cargo');
  const pl = state.player;
  if (E.distXZ(pl.body.pos, p) < 3 && Math.abs(pl.body.pos[1] - p[1]) < 8) hurt(state, p, 1, 'cargo');
}

function stepWater(state) {
  const w = state.water;
  if (w.nextAt !== null && w.nextAt !== undefined && state.tick >= w.nextAt) {
    w.from = w.cur.slice();
    w.target = w.next.slice();
    w.t = 0;
    w.nextAt = null;
    w.next = null;
  }
  const old = w.cur.slice();
  if (w.t < state.cfg.surgeTicks) {
    w.t++;
    const k = E.clamp(w.t / state.cfg.surgeTicks, 0, 1);
    const s = k * k * (3 - 2 * k);
    w.cur = w.target.map((v, i) => E.lerp(w.from[i], v, s));
  }
  w.rate = w.cur.map((v, i) => (v - old[i]) / E.DT);
}

function stepRafts(state, world, inp) {
  const pl = state.player, b = pl.body;
  pl.onRaft = null;
  for (const r of state.rafts) {
    const wy = waterYAt(state, world, r.pos[0], r.pos[2]);
    r.pos[1] = E.approach(r.pos[1], wy + 0.05, 3 * E.DT);
    const top = r.pos[1] + r.size[1] / 2;
    const on = Math.abs(b.pos[0] - r.pos[0]) < r.size[0] / 2 + 0.2 && Math.abs(b.pos[2] - r.pos[2]) < r.size[2] / 2 + 0.2 && b.pos[1] > top - 1.0 && b.pos[1] < top + 1.6;
    if (!on) continue;
    pl.onRaft = r.id;
    b.pos[1] = Math.max(b.pos[1], top);
    if (b.vel[1] < 0) b.vel[1] = 0;
    b.onGround = true;
    b.groundY = top;
    if (pl.punting === r.id && inp.held.a) {
      const f = E.forward(pl.yaw);
      r.pos[0] += f[0] * 4 * E.DT;
      r.pos[2] += f[2] * 4 * E.DT;
      b.pos[0] += f[0] * 4 * E.DT;
      b.pos[2] += f[2] * 4 * E.DT;
      pl.mode = 'raft';
    }
  }
}

function pickThrowTarget(state, world, pos, yaw) {
  const f = E.forward(yaw);
  const c = state.cfg;
  const cands = [];
  if (state.crane && !state.crane.dropped) cands.push({ kind: 'latch', id: 'crane-latch', pos: state.crane.latchPos, pri: 3 });
  for (const bot of state.rustbots) if (!bot.dead) cands.push({ kind: 'bot', id: bot.id, pos: [bot.pos[0], bot.pos[1] + 0.9, bot.pos[2]], pri: 1 });
  for (const id of PIN_IDS) {
    if (state.pins[id]) continue;
    const o = E.objectById(world, id);
    if (!o) continue;
    const p = objPos(world, o);
    cands.push({ kind: 'pin', id, pos: [p[0], p[1] + 1, p[2]], pri: 2 });
  }
  let best = null, bestScore = -1;
  for (const t of cands) {
    const dx = t.pos[0] - pos[0], dz = t.pos[2] - pos[2];
    const d = Math.hypot(dx, dz);
    if (d > c.throwRange || d < 0.4) continue;
    if (Math.abs(t.pos[1] - (pos[1] + 1.2)) > 9) continue;
    const dot = (dx * f[0] + dz * f[2]) / d;
    if (dot < Math.cos(c.throwCone)) continue;
    const score = t.pri * 10 - d * 0.1 + dot;
    if (score > bestScore) { bestScore = score; best = { t, d }; }
  }
  return best;
}

function stepProj(state, world) {
  const pr = state.proj;
  if (!pr) return;
  pr.t++;
  if (pr.t < pr.dur) return;
  state.proj = null;
  if (pr.target.kind === 'latch') dropCargo(state, world);
  else if (pr.target.kind === 'pin') {
    const id = pr.target.id;
    if (!state.pins[id]) { state.pins[id] = true; emit(state, 'pin:' + id); say(state, '铅锤打下插销，' + PIN_LABEL[id] + '弹了出来'); }
  } else if (pr.target.kind === 'bot') {
    const bot = state.rustbots.filter((b) => b.id === pr.target.id)[0];
    if (bot && !bot.dead) hitBot(state, world, bot, 1, 2);
  }
}

function stepPlayer(state, world, inp) {
  const pl = state.player, b = pl.body, c = state.cfg;
  if (pl.invuln > 0) pl.invuln--;
  if (pl.soundCd > 0) pl.soundCd--;
  if (pl.throwCd > 0) pl.throwCd--;

  if (state.ride) {
    const r = state.ride;
    r.t++;
    const k = E.clamp(r.t / r.dur, 0, 1);
    const s = k * k * (3 - 2 * k);
    b.pos = [
      E.lerp(r.from[0], r.to[0], s),
      E.lerp(r.from[1], r.to[1], s) + Math.sin(Math.PI * k) * 1.8,
      E.lerp(r.from[2], r.to[2], s),
    ];
    b.vel = [0, 0, 0];
    pl.mode = 'ride';
    if (r.t >= r.dur) { b.pos = r.to.slice(); b.vel = [0, 0, 0]; state.ride = null; pl.mode = 'walk'; }
    return;
  }

  if (pl.pitT > 0) {
    pl.pitT--;
    pl.mode = 'pit';
    b.vel = [0, 0, 0];
    b.pos[1] = pl.pitY - 1.4;
    if (pl.pitT <= 0) b.pos[1] = pl.pitY + 0.15;
    return;
  }

  const wy = waterYAt(state, world, b.pos[0], b.pos[2]);
  const gy = E.columnHeight(world, b.pos[0], b.pos[2]);
  const wet = b.pos[1] + 0.1 < wy && gy < wy - 0.15;
  pl.inWater = wet;

  if (pl.holding) {
    const h = pl.holding;
    if (!inp.held.a || inp.moving) pl.holding = null;
    else {
      h.t++;
      const need = h.kind === 'notch' ? c.notchHold : c.pinHold;
      if (h.t >= need) { const hh = h; pl.holding = null; completeHold(state, world, hh); }
    }
  }

  if (inp.pressed.y && pl.soundCd <= 0) {
    pl.soundCd = c.soundCd;
    emit(state, 'verb:sound');
    const f = E.forward(pl.yaw);
    const kp = [b.pos[0] + f[0] * 2.2, b.pos[1], b.pos[2] + f[2] * 2.2];
    let found = false;
    for (const cr of state.crust) {
      if (cr.collapsed || !cr.thin) continue;
      if (E.distXZ(cr.pos, b.pos) < 6) { cr.reveal = c.soundReveal; found = true; emit(state, 'thin:' + cr.id); }
    }
    for (const bot of state.rustbots) {
      if (bot.dead) continue;
      if (E.distXZ(bot.pos, b.pos) < c.soundRange) { bot.lureT = 6 * TICK; bot.lurePos = kp.slice(); emit(state, 'lure:' + bot.id); }
    }
    say(state, found ? '杆尾一敲：前面的薄壳裂出荧光纹' : '杆尾一敲：这一带没有薄壳在响');
  }

  if (inp.pressed.b && pl.throwCd <= 0) {
    pl.throwCd = TICK;
    emit(state, 'verb:throw');
    const link = linkAt(state, world, 'throw', b.pos);
    if (link) { startRide(state, world, link); return; }
    const pick = pickThrowTarget(state, world, b.pos, pl.yaw);
    const from = [b.pos[0], b.pos[1] + 1.2, b.pos[2]];
    if (pick) {
      state.proj = { from, to: pick.t.pos.slice(), t: 0, dur: Math.max(6, Math.round((pick.d / 18) * TICK)), target: { kind: pick.t.kind, id: pick.t.id } };
      say(state, '铅锤甩了出去');
    } else {
      const f = E.forward(pl.yaw);
      state.proj = { from, to: [from[0] + f[0] * c.throwRange, from[1], from[2] + f[2] * c.throwRange], t: 0, dur: Math.round((c.throwRange / 18) * TICK), target: { kind: 'none', id: '' } };
    }
  }

  if (inp.pressed.x) {
    const link = linkAt(state, world, 'dive', b.pos);
    if (link && pl.pack) { emit(state, 'verb:dive'); startRide(state, world, link); return; }
    if (wet && pl.pack) { emit(state, 'verb:dive'); }
  }
  pl.diving = !!(wet && pl.pack && inp.held.x && pl.air > 0 && !pl.holding);

  if (inp.pressed.a && !pl.holding) {
    const link = linkAt(state, world, 'pole', b.pos);
    if (link) { emit(state, 'verb:pole'); startRide(state, world, link); return; }
    const pin = pinNear(state, world, b.pos, 3.6);
    if (pin) { pl.holding = { kind: 'pin', id: pin.id, t: 0 }; emit(state, 'verb:pole'); say(state, '抵住配重销，别动——三秒'); }
    else {
      const ax = axisNear(state, world, b.pos, 4.6);
      if (ax) { pl.holding = { kind: 'axis', t: 0 }; emit(state, 'verb:pole'); }
      else {
        const wheel = wheelNear(state, world, b.pos, 4.5);
        if (wheel) { pl.holding = { kind: 'notch', id: wheel.id, t: 0 }; emit(state, 'verb:pole'); say(state, '抵住闸轮，站定——三秒拨一档'); }
        else if (pl.onRaft) { pl.punting = pl.onRaft; emit(state, 'verb:pole'); }
        else {
          const bot = botInFront(state, b.pos, pl.yaw, 2.5);
          if (bot && pl.air >= c.poleCost) { pl.air -= c.poleCost; emit(state, 'verb:pole'); hitBot(state, world, bot, 1, 3); say(state, '横杆一撬'); }
          else if (b.onGround && pl.air >= c.poleCost) {
            pl.air -= c.poleCost;
            emit(state, 'verb:pole');
            const f = inp.moving ? E.norm([inp.move[0], 0, inp.move[1]]) : E.forward(pl.yaw);
            const hs = Math.hypot(b.vel[0], b.vel[2]);
            const boost = Math.max(hs, VAULT_FWD);
            b.vel[0] = f[0] * boost;
            b.vel[2] = f[2] * boost;
            b.vel[1] = VAULT_UP;
            b.onGround = false;
          }
        }
      }
    }
  }
  if (!inp.held.a) pl.punting = null;

  if (inp.moving && !pl.holding && !pl.diving) pl.yaw = E.turnToward(pl.yaw, Math.atan2(inp.move[0], inp.move[1]), 14 * E.DT);

  let sp = c.speed;
  if (wet) sp = c.swimSpeed;
  if (pl.diving) sp = c.diveSpeed;
  if (pl.holding) sp = 0;
  if (pl.punting && pl.onRaft) sp = 0;

  if (wet && !pl.diving) {
    b.grav = 0;
    const target = wy - 0.9;
    const rate = state.water.rate[BASIN_BY_REGION[(E.regionAt(world, b.pos[0], b.pos[2]) || {}).id]];
    let vmax = 3.4;
    if (rate > 0.5) vmax = Math.max(vmax, Math.min(rate, 9) + 1.2);
    b.vel[1] = E.approach(b.vel[1], E.clamp((target - b.pos[1]) * 5, -vmax, vmax), 45 * E.DT);
  } else if (wet && pl.diving) {
    b.grav = 0;
    const target = wy - 2.5;
    b.vel[1] = E.approach(b.vel[1], E.clamp((target - b.pos[1]) * 5, -2.5, 2.5), 45 * E.DT);
    pl.air -= c.diveCost * E.DT;
    if (pl.air <= 0) { pl.air = 0; pl.diving = false; hurt(state, null, 1, 'drown'); }
  } else {
    b.grav = 1;
  }

  const accel = (b.onGround || wet ? 40 : 14) * E.DT;
  b.vel[0] = E.approach(b.vel[0], inp.move[0] * sp, accel);
  b.vel[2] = E.approach(b.vel[2], inp.move[1] * sp, accel);

  const extras = [];
  for (const cr of state.crust) {
    if (cr.collapsed) continue;
    extras.push({ min: [cr.pos[0] - cr.size[0] / 2, cr.pos[1], cr.pos[2] - cr.size[2] / 2], max: [cr.pos[0] + cr.size[0] / 2, cr.pos[1] + cr.size[1], cr.pos[2] + cr.size[2] / 2] });
  }

  const wasGround = b.onGround;
  E.moveBody(world, b, extras, E.DT, state.gone);

  if (b.landed && b.fallHeight > 11 && pl.hp > 0) hurt(state, null, 1, 'fall');

  if (wet) {
    const head = b.pos[1] + 1.65;
    if (head < wy - 0.15 && !pl.diving) pl.drowning++;
    else pl.drowning = 0;
    if (pl.drowning > 60) { pl.drowning = 0; hurt(state, null, 1, 'drown'); }
  } else pl.drowning = 0;

  if (!wet && b.onGround) pl.air = Math.min(pl.airMax, pl.air + c.airRegen * E.DT);

  if (b.pos[1] < -40) respawn(state, world);

  if (!wet && b.onGround && !pl.holding && state.tick % SAFE_EVERY === 0) pl.safe = [b.pos[0], b.pos[1], b.pos[2]];

  if (pl.pitT > 0) pl.mode = 'pit';
  else if (pl.holding) pl.mode = 'hold';
  else if (state.ride) pl.mode = 'ride';
  else if (pl.punting && pl.onRaft) pl.mode = 'raft';
  else if (pl.diving) pl.mode = 'dive';
  else if (wet) pl.mode = 'swim';
  else if (!b.onGround) pl.mode = 'air';
  else pl.mode = 'walk';
}

function stepRustbots(state, world, inp) {
  const pl = state.player, c = state.cfg;
  const noisy = inp.moving || state.events.some((e) => e.indexOf('verb:') === 0);
  for (const bot of state.rustbots) {
    if (bot.dead) continue;
    const wy = waterYAt(state, world, bot.pos[0], bot.pos[2]);
    const gy = E.columnHeight(world, bot.pos[0], bot.pos[2]);
    if (wy - bot.pos[1] > 0.5 && gy < wy - 0.2) { killBot(state, bot, 'water'); continue; }

    const d = E.distXZ(bot.pos, pl.body.pos);
    const dy = Math.abs(bot.pos[1] - pl.body.pos[1]);

    if (bot.state === 'windup') {
      bot.windupT--;
      bot.yaw = E.yawTo(bot.pos, pl.body.pos);
      if (bot.windupT <= 0) {
        bot.state = 'slam';
        bot.slamT = 6;
        emit(state, 'slam:' + bot.id);
        if (d < c.botReach + 0.8 && dy < 2.6) hurt(state, bot.pos, 1, 'slam');
      }
      continue;
    }
    if (bot.state === 'slam') { if (--bot.slamT <= 0) { bot.state = 'recover'; bot.recoverT = 45; } continue; }
    if (bot.state === 'recover') { if (--bot.recoverT <= 0) bot.state = 'work'; continue; }

    if (d < c.botNotice && dy < 2.5 && noisy) { bot.alertT = 90; bot.goal = [pl.body.pos[0], bot.pos[1], pl.body.pos[2]]; }
    if (bot.lureT > 0) { bot.lureT--; bot.goal = bot.lurePos.slice(); }
    else if (bot.alertT > 0) { bot.alertT--; bot.goal = [pl.body.pos[0], bot.pos[1], pl.body.pos[2]]; }
    else bot.goal = null;

    if (bot.goal) {
      const gd = E.distXZ(bot.pos, bot.goal);
      if (d < c.botReach + 0.4 && dy < 2.5 && bot.alertT > 0) {
        bot.state = 'windup';
        bot.windupT = c.botTelegraph;
        emit(state, 'windup:' + bot.id);
        say(state, '锈机停住，铲臂抬起空转——要砸了');
        continue;
      }
      if (gd > 0.5) {
        const dx = bot.goal[0] - bot.pos[0], dz = bot.goal[2] - bot.pos[2];
        const len = Math.hypot(dx, dz) || 1;
        const step = Math.min(gd, c.botSpeed * E.DT);
        bot.pos[0] += (dx / len) * step;
        bot.pos[2] += (dz / len) * step;
        bot.yaw = Math.atan2(dx, dz);
        bot.state = 'chase';
      } else bot.state = 'search';
    } else if (bot.patrol.length > 1) {
      const tgt = bot.patrol[bot.leg % bot.patrol.length];
      const dx = tgt[0] - bot.pos[0], dz = tgt[2] - bot.pos[2];
      const gd = Math.hypot(dx, dz);
      if (gd < 0.6) { bot.leg = (bot.leg + 1) % bot.patrol.length; }
      else {
        const step = Math.min(gd, c.botSpeed * E.DT);
        bot.pos[0] += (dx / gd) * step;
        bot.pos[2] += (dz / gd) * step;
        bot.yaw = Math.atan2(dx, dz);
      }
      bot.state = 'work';
    } else bot.state = 'work';

    const ny = E.topAt(world, bot.pos[0], bot.pos[2], Infinity, state.gone);
    if (bot.pos[1] - ny > 3) { killBot(state, bot, 'fall'); continue; }
    bot.pos[1] = ny;
  }
}

function stepCrane(state, world) {
  const cr = state.crane;
  if (!cr || cr.dropped) return;
  cr.angle += (Math.PI * 2) / (8 * TICK);
  const p = [cr.pivot[0] + Math.sin(cr.angle) * cr.radius, cr.hangY, cr.pivot[2] + Math.cos(cr.angle) * cr.radius];
  cr.cargo.pos = p;
  cr.latchPos = [p[0], p[1] + 1.2, p[2]];
}

function stepCrust(state, world) {
  const bodies = [{ pos: state.player.body.pos }];
  for (const bot of state.rustbots) if (!bot.dead) bodies.push({ pos: bot.pos });
  for (const cr of state.crust) {
    if (cr.reveal > 0) cr.reveal--;
    if (cr.collapsed || !cr.thin) continue;
    let loaded = false;
    for (const bd of bodies) {
      if (Math.abs(bd.pos[0] - cr.pos[0]) < cr.size[0] / 2 && Math.abs(bd.pos[2] - cr.pos[2]) < cr.size[2] / 2 && bd.pos[1] > cr.pos[1] - 0.8 && bd.pos[1] < cr.pos[1] + cr.size[1] + 0.8) loaded = true;
    }
    if (loaded) { cr.load++; if (cr.load >= state.cfg.crustLoad) collapseCrust(state, cr, 'load'); }
    else cr.load = Math.max(0, cr.load - 1);
  }
}

function stepKeeper(state, world) {
  const k = state.keeper;
  if (!k) return;
  k.t++;
  const t = (Math.sin(k.t * 0.008) + 1) / 2;
  k.pos = [E.lerp(k.a[0], k.b[0], t), 0, E.lerp(k.a[1], k.b[1], t)];
  k.pos[1] = E.topAt(world, k.pos[0], k.pos[2], Infinity, state.gone);
  k.yaw = Math.atan2(k.b[0] - k.a[0], k.b[1] - k.a[1]);
  const pl = state.player;
  if (E.distXZ(pl.body.pos, k.pos) < 3 && state.tick % 120 === 0) say(state, '老闸抬杆指了指水位柱：先拨档，再出门');
}

function stepProgress(state, world) {
  const pl = state.player;
  if (!pl.pack) {
    const o = E.objectById(world, 'dive-pack');
    if (o) {
      const p = objPos(world, o);
      if (E.distXZ(pl.body.pos, p) < 1.9 && Math.abs(pl.body.pos[1] - p[1]) < 2.6) {
        pl.pack = true;
        pl.airMax = Math.max(pl.airMax, state.cfg.airMaxPack);
        pl.air = pl.airMax;
        emit(state, 'pickup:dive-pack');
        say(state, '拿到潜行囊：按住在水里下潜，蓄气上限 160');
      }
    }
  }
  if (state.axisDone) { state.status = 'won'; state.endReason = 'braked'; }
}

export function step(state, action) {
  if (state.status !== 'running') return state;
  const world = E.worldOf(state);
  const inp = E.readInput(state, action);
  state.events = [];
  state.messages = [];
  state.tick++;
  stepWater(state);
  stepRafts(state, world, inp);
  stepPlayer(state, world, inp);
  stepProj(state, world);
  stepRustbots(state, world, inp);
  stepCrane(state, world);
  stepCrust(state, world);
  stepKeeper(state, world);
  stepProgress(state, world);
  return state;
}

export function observe(state) {
  const world = E.worldOf(state);
  const pl = state.player, b = pl.body;
  const entities = [];

  const regions = world.regions || [];
  for (let i = 0; i < BASINS.length; i++) {
    const reg = regions.filter((r) => r.id === BASINS[i].region)[0];
    if (!reg) continue;
    const lvl = state.water.cur[i];
    const rising = state.water.rate && state.water.rate[i] > 0.05;
    entities.push({
      id: 'sea-' + BASINS[i].id, kind: 'sea',
      pos: [reg.center[0], lvl, reg.center[1]], yaw: 0,
      size: [reg.radius * 1.6, 0.12, reg.radius * 1.6],
      hostile: false, state: rising ? 'surge' : 'calm', color: '#2f6f8f',
    });
  }

  for (const id of PIN_IDS) {
    const o = E.objectById(world, id);
    if (!o) continue;
    entities.push({ id, kind: 'pin', pos: objPos(world, o), yaw: 0, size: o.size ? o.size.slice() : [0.9, 2, 0.9], hostile: false, state: state.pins[id] ? 'pulled' : 'sealed', color: state.pins[id] ? '#7f8b96' : '#e3b341' });
  }
  const ax = E.objectById(world, 'axis');
  if (ax) entities.push({ id: 'axis', kind: 'axis', pos: objPos(world, ax), yaw: state.tick * 0.01 * (state.notch + 1), size: ax.size ? ax.size.slice() : [2, 3, 2], hostile: false, state: state.axisDone ? 'zero' : allPins(state) ? 'ready' : 'locked', color: state.axisDone ? '#9ef2c4' : '#7fd1ff' });
  const packObj = E.objectById(world, 'dive-pack');
  if (packObj && !pl.pack) entities.push({ id: 'dive-pack', kind: 'dive-pack', pos: objPos(world, packObj), yaw: 0, size: packObj.size ? packObj.size.slice() : [0.8, 0.7, 0.8], hostile: false, state: 'idle', color: '#6ee7b7' });

  for (const o of E.objectsOfKind(world, 'notch-wheel')) {
    entities.push({ id: o.id, kind: 'notch-wheel', pos: objPos(world, o), yaw: state.notch * Math.PI / 2, size: o.size ? o.size.slice() : [1.2, 1.8, 1.2], hostile: false, state: 'gear-' + state.notch, color: '#e8a33d' });
  }

  for (const bot of state.rustbots) {
    if (bot.dead) { entities.push({ id: bot.id, kind: 'rustbot', pos: [bot.pos[0], bot.pos[1] - 0.6, bot.pos[2]], yaw: bot.yaw, size: [1.6, 0.6, 1.6], hostile: false, state: 'dead', hp: 0, color: '#5c4a3a' }); continue; }
    entities.push({ id: bot.id, kind: 'rustbot', pos: bot.pos.slice(), yaw: bot.yaw, size: bot.size.slice(), hostile: true, state: bot.state, hp: bot.hp, color: bot.state === 'windup' ? '#ff6a4a' : bot.state === 'slam' ? '#ffd166' : '#c47a3d' });
  }

  for (const cr of state.crust) {
    entities.push({
      id: cr.id, kind: 'crust',
      pos: [cr.pos[0], cr.collapsed ? cr.pos[1] - 1.5 : cr.pos[1], cr.pos[2]],
      yaw: 0, size: cr.size.slice(), hostile: false,
      state: cr.collapsed ? 'collapsed' : (cr.reveal > 0 && cr.thin) ? 'cracked' : 'solid',
      color: cr.collapsed ? '#8a8578' : (cr.reveal > 0 && cr.thin) ? '#a8f0d0' : '#eae7d8',
    });
  }

  for (const r of state.rafts) entities.push({ id: r.id, kind: 'raft', pos: [r.pos[0], r.pos[1] - r.size[1] / 2, r.pos[2]], yaw: 0, size: r.size.slice(), hostile: false, state: pl.onRaft === r.id ? 'manned' : 'float', color: '#8a6b4a' });

  if (state.crane) {
    entities.push({ id: 'cargo-hang', kind: 'cargo', pos: [state.crane.cargo.pos[0], state.crane.cargo.pos[1] - 1.1, state.crane.cargo.pos[2]], yaw: state.crane.angle, size: [2.2, 2.2, 2.2], hostile: false, state: state.crane.dropped ? 'dropped' : 'swinging', color: '#a3713b' });
    if (!state.crane.dropped) entities.push({ id: 'crane-latch', kind: 'latch', pos: [state.crane.latchPos[0] - 0.3, state.crane.latchPos[1] - 0.3, state.crane.latchPos[2] - 0.3], yaw: 0, size: [0.6, 0.6, 0.6], hostile: false, state: 'hanging', color: '#ffcc33' });
  }

  if (state.keeper) entities.push({ id: 'keeper', kind: 'keeper', pos: state.keeper.pos.slice(), yaw: state.keeper.yaw, size: [1.4, 1.8, 1.4], hostile: false, state: 'walk', color: '#9fb8c8' });

  if (state.proj) {
    const pr = state.proj;
    const k = E.clamp(pr.t / pr.dur, 0, 1);
    const pos = [E.lerp(pr.from[0], pr.to[0], k), E.lerp(pr.from[1], pr.to[1], k) + Math.sin(Math.PI * k) * 1.2, E.lerp(pr.from[2], pr.to[2], k)];
    entities.push({ id: 'weight', kind: 'weight', pos, yaw: 0, size: [0.3, 0.3, 0.3], hostile: false, state: 'flying', color: '#d9d9d9' });
  }

  const objectives = [];
  for (const id of PIN_IDS) {
    const o = E.objectById(world, id);
    if (!o) continue;
    objectives.push({ id, label: '拔掉' + (id === 'pin-w' ? '西闸' : id === 'pin-n' ? '北墙' : '东峡') + '的配重销', pos: objPos(world, o), done: !!state.pins[id] });
  }
  if (ax) objectives.push({ id: 'axis', label: '在主轴塔把自转刹到零', pos: objPos(world, ax), done: state.axisDone, locked: !allPins(state) });

  const pulled = PIN_IDS.filter((id) => state.pins[id]).length;
  const region = E.regionAt(world, b.pos[0], b.pos[2]);

  const abilities = ['pole', 'sound', 'throw'];
  if (pl.pack) abilities.push('dive');

  const sounds = [];
  for (const e of state.events) {
    if (e.indexOf('notch:') === 0) sounds.push('自转拨到 ' + e.slice(6) + ' 档');
    else if (e.indexOf('pin:') === 0) sounds.push('配重销拔出来了');
  }

  return {
    tick: state.tick,
    tickRate: E.TICK_RATE,
    status: state.status,
    endReason: state.endReason,
    player: {
      pos: b.pos.slice(), vel: b.vel.slice(), yaw: pl.yaw, radius: b.r, height: b.h,
      hp: pl.hp, maxHp: state.cfg.hpMax, onGround: b.onGround, mode: pl.mode, invuln: pl.invuln,
    },
    resources: [{ id: 'air', name: '蓄气', value: Math.round(pl.air), max: pl.airMax }],
    abilities,
    entities,
    objectives,
    goal: { label: '拔掉西、北、东三根配重销，再在主轴塔把自转拨回 0 档', done: state.status === 'won' },
    region: region ? region.name : null,
    events: state.events.slice(),
    messages: state.messages.slice(),
    hud: [
      { label: '自转', value: state.notch + ' 档' },
      { label: '配重销', value: pulled + '/3' },
      { label: '蓄气', value: Math.round(pl.air) + '/' + pl.airMax },
      { label: '生命', value: pl.hp + '/' + state.cfg.hpMax },
    ],
    sky: {
      color: '#33404b',
      light: 0.68 - 0.08 * state.notch,
      bodies: [
        { id: 'engine', dir: [0.32, 0.22, -0.92], size: 6 + state.notch * 2, color: '#7fd1ff' },
        { id: 'sun', dir: [-0.62, 0.16, 0.72], size: 2, color: '#ffe9b0' },
      ],
    },
  };
}

export function status(state) {
  return state.status;
}

export function unlockAll(state) {
  state.player.pack = true;
  state.player.airMax = Math.max(state.cfg.airMax, state.cfg.airMaxPack);
  state.player.air = state.player.airMax;
  return state;
}

export function hashState(state) {
  return E.hashValue(state);
}

// ------------------------------------------------------------------ moments
export const moments = [
  {
    id: 'surge-lift', name: '等涌浪把你托上高台', core: 'notch', ticks: 320,
    setup(params) {
      const w = tinyWorld({
        waterLevel: -100,
        regions: [{ id: 'west-yard', name: '西盆', center: [16, 16], radius: 20 }],
        ops: [{ op: 'rect', min: [20, 12], max: [24, 20], height: 10, mode: 'set', material: 'rock' }],
        spawn: [12, 16],
      });
      const s = init(params, w, 7);
      s.player.body.pos = [12, 1, 16];
      s.player.body.vel = [0, 0, 0];
      s.player.yaw = Math.PI / 2;
      s.water.cur = [-6, 0, 0, 0];
      s.water.from = [-6, 0, 0, 0];
      s.water.target = [12, 0, 0, 0];
      s.water.t = 0;
      s.water.nextAt = 200;
      s.water.next = [-6, 0, 0, 0];
      return s;
    },
    input: (t) => (t < 90 ? { move: [1, 0] } : t < 170 ? {} : t < 196 ? { move: [1, 0] } : {}),
    done: (s) => s.player.body.pos[1] > 9.4 && s.player.body.pos[0] > 20 && s.player.hp === s.cfg.hpMax,
  },
  {
    id: 'crust-lure', name: '敲杆把锈机引上薄壳', core: 'crust', ticks: 340,
    setup(params) {
      const w = tinyWorld({
        objects: [
          { id: 'thin', kind: 'crust', pos: [19, 16], size: [6, 0.3, 6], solid: false },
          { id: 'rb', kind: 'rustbot', pos: [44, 16], size: [1.6, 1.8, 1.6], solid: false, props: { patrol: [[34, 16], [46, 16]] } },
        ],
        spawn: [15, 16],
      });
      const s = init(params, w, 3);
      s.player.body.pos = [15, 1, 16];
      s.player.body.vel = [0, 0, 0];
      s.player.yaw = Math.PI / 2;
      s.crust[0].thin = true;
      s.cfg.botSpeed = 4;
      const rb = s.rustbots[0];
      rb.pos = [46, 1, 16];
      rb.leg = 1;
      return s;
    },
    input: (t) => (t === 90 ? { y: true } : {}),
    done: (s) => s.rustbots.length > 0 && s.rustbots[0].dead && s.player.hp === s.cfg.hpMax,
  },
];

// --------------------------------------------------------------- self tests
function tinyWorld(extra) {
  return {
    size: [16, 16], cell: 2, waterLevel: -100, quantize: 0.5,
    base: { height: 1, material: 'grass' },
    materials: { grass: { color: '#6aa85a' }, rock: { color: '#6b7079' }, water: { color: '#2f6f8f' } },
    ops: [], objects: [], regions: [], spawn: [16, 16],
    ...(extra || {}),
  };
}

function run(state, n, action) {
  for (let i = 0; i < n; i++) step(state, typeof action === 'function' ? action(i, state) : (action || {}));
  return state;
}

function check(name, fn) {
  try {
    const d = fn();
    return { name, pass: d === true, detail: d === true ? '' : String(d) };
  } catch (e) {
    return { name, pass: false, detail: 'threw: ' + (e && e.message) };
  }
}

export function selfTests() {
  return [
    check('pole: a vault costs 10 air and emits the verb; with too little air it cannot be used', () => {
      const s = init({}, tinyWorld(), 1);
      run(s, 10);
      const air0 = s.player.air;
      step(s, { a: true });
      const e1 = s.events.indexOf('verb:pole') >= 0;
      const air1 = s.player.air;
      run(s, 70);
      s.player.air = 3;
      step(s, { a: true });
      const e2 = s.events.indexOf('verb:pole') >= 0;
      return e1 && Math.abs(air0 - air1 - 10) < 0.01 && !e2 ? true : 'e1 ' + e1 + ', air ' + air0 + '->' + air1 + ', e2 ' + e2;
    }),
    check('dive: without the pack x does nothing; with the pack the diver sinks below the surface and air drains', () => {
      const w = tinyWorld({ waterLevel: 4, base: { height: -2, material: 'grass' } });
      const s = init({}, w, 1);
      run(s, 70);
      const y0 = s.player.body.pos[1];
      run(s, 60, { x: true });
      if (Math.abs(s.player.body.pos[1] - y0) > 0.6) return 'dived without the pack: ' + y0 + ' -> ' + s.player.body.pos[1];
      unlockAll(s);
      run(s, 3);
      const air0 = s.player.air;
      run(s, 60, { x: true });
      return s.player.body.pos[1] < y0 - 1.2 && s.player.air < air0 - 6 ? true : 'y ' + y0.toFixed(2) + '->' + s.player.body.pos[1].toFixed(2) + ', air ' + air0 + '->' + s.player.air;
    }),
    check('sound: a knock reveals thin crust within 6 m and lures a rustbot within 22 m; one second between knocks', () => {
      const w = tinyWorld({ objects: [
        { id: 'cr', kind: 'crust', pos: [20, 16], size: [4, 0.3, 4], solid: false },
        { id: 'rb', kind: 'rustbot', pos: [32, 16], size: [1.6, 1.8, 1.6], solid: false, props: { patrol: [[32, 16], [32, 16]] } },
      ] });
      const s = init({}, w, 1);
      run(s, 5);
      s.crust[0].thin = true;
      step(s, { y: true });
      const ev = s.events.indexOf('verb:sound') >= 0;
      const rev = s.crust[0].reveal > 0;
      const lure = s.rustbots[0].lureT > 0;
      step(s, {});
      step(s, { y: true });
      const second = s.events.indexOf('verb:sound') >= 0;
      return ev && rev && lure && !second ? true : 'ev ' + ev + ' rev ' + rev + ' lure ' + lure + ' second ' + second;
    }),
    check('throw: a weight hits a rustbot 6 m ahead in the cone and not one behind', () => {
      const w = tinyWorld({ objects: [
        { id: 'front', kind: 'rustbot', pos: [16, 22], size: [1.6, 1.8, 1.6], solid: false, props: { patrol: [[16, 22], [16, 22]] } },
        { id: 'back', kind: 'rustbot', pos: [16, 10], size: [1.6, 1.8, 1.6], solid: false, props: { patrol: [[16, 10], [16, 10]] } },
      ] });
      const s = init({}, w, 1);
      run(s, 5);
      s.player.yaw = 0;
      step(s, { b: true });
      run(s, 90);
      const front = s.rustbots.filter((x) => x.id === 'front')[0];
      const back = s.rustbots.filter((x) => x.id === 'back')[0];
      return (front.dead || front.hp < 3) && back.hp === 3 ? true : 'front hp ' + front.hp + ' dead ' + front.dead + ', back hp ' + back.hp;
    }),
    check('notch: standing still at a wheel for 3 s shifts the gear and the basin targets follow the design', () => {
      const w = tinyWorld({ waterLevel: 0.5, objects: [{ id: 'notch-w', kind: 'notch-wheel', pos: [16, 20], size: [1.2, 1.8, 1.2], solid: false, props: { gears: [0, 1, 2, 3] } }] });
      const s = init({}, w, 1);
      run(s, 3);
      const g0 = s.notch;
      run(s, 110, { a: true });
      const g1 = s.notch;
      const want = 0.5 + [-6, -3, 0, 4][g1];
      const targetOk = Math.abs(s.water.target[0] - want) < 0.001;
      run(s, 130);
      const curOk = Math.abs(s.water.cur[0] - want) < 0.2;
      return g1 === (g0 + 1) % 4 && targetOk && curOk ? true : 'gear ' + g0 + '->' + g1 + ', target ' + s.water.target[0] + ' want ' + want + ', cur ' + s.water.cur[0];
    }),
    check('crust: a thin plate collapses under a standing body after about 1.5 s; a thick one never does', () => {
      const w = tinyWorld({ objects: [{ id: 'p1', kind: 'crust', pos: [16, 16], size: [4, 0.3, 4], solid: false }] });
      const a = init({}, w, 1);
      a.crust[0].thin = true;
      run(a, 20);
      const early = a.crust[0].collapsed;
      run(a, 40);
      const late = a.crust[0].collapsed;
      const b = init({}, w, 2);
      b.crust[0].thin = false;
      run(b, 200);
      return !early && late && !b.crust[0].collapsed ? true : 'early ' + early + ', late ' + late + ', thick ' + b.crust[0].collapsed;
    }),
    check('water: a rustbot standing in water deeper than 0.5 m short-circuits', () => {
      const w = tinyWorld({ waterLevel: 3, base: { height: -1, material: 'grass' }, objects: [{ id: 'rb', kind: 'rustbot', pos: [20, 20], size: [1.6, 1.8, 1.6], solid: false, props: { patrol: [[20, 20], [20, 20]] } }] });
      const s = init({}, w, 1);
      run(s, 10);
      return s.rustbots[0].dead ? true : 'hp ' + s.rustbots[0].hp + ' state ' + s.rustbots[0].state;
    }),
    check('rustbot: it winds up (telegraph) before the slam hurts, then has a recovery window', () => {
      const w = tinyWorld({ objects: [{ id: 'rb', kind: 'rustbot', pos: [16, 19], size: [1.6, 1.8, 1.6], solid: false, props: { patrol: [[16, 19], [16, 19]] } }] });
      const s = init({}, w, 1);
      s.cfg.botSpeed = 3;
      run(s, 5);
      step(s, { y: true });
      let windup = -1, hurtAt = -1, recover = -1;
      const hp0 = s.player.hp;
      run(s, 220, (i, st) => {
        const b = st.rustbots[0];
        if (windup < 0 && b.state === 'windup') windup = i;
        if (hurtAt < 0 && st.player.hp < hp0) hurtAt = i;
        if (recover < 0 && b.state === 'recover') recover = i;
        return {};
      });
      return windup >= 0 && hurtAt > windup + 8 && recover > hurtAt ? true : 'windup ' + windup + ', hurt ' + hurtAt + ', recover ' + recover;
    }),
    check('the goal: the axis only turns with all three pins out, then it is won', () => {
      const w = tinyWorld({ objects: [{ id: 'axis', kind: 'axis', pos: [16, 20], size: [2, 3, 2], solid: false, props: { verb: 'pole' } }] });
      const s = init({}, w, 1);
      run(s, 5);
      run(s, 110, { a: true });
      const before = s.status;
      s.pins['pin-w'] = true;
      s.pins['pin-n'] = true;
      s.pins['pin-e'] = true;
      run(s, 5);
      run(s, 110, { a: true });
      return before === 'running' && s.status === 'won' ? true : 'before ' + before + ', after ' + s.status;
    }),
    check('failure: at 0 hp you wake at the water column with hp full and the pins stay pulled', () => {
      const w = tinyWorld({
        waterLevel: -100,
        objects: [
          { id: 'gauge', kind: 'gauge', pos: [8, 8], size: [1.6, 40, 1.6], solid: false },
          { id: 'rb', kind: 'rustbot', pos: [16, 18], size: [1.6, 1.8, 1.6], solid: false, props: { patrol: [[16, 18], [16, 18]] } },
        ],
      });
      const s = init({}, w, 1);
      s.pins['pin-w'] = true;
      s.player.hp = 1;
      run(s, 5);
      step(s, { y: true });
      run(s, 260, (i, st) => (i % 3 === 0 ? { move: [0.2, 0] } : {}));
      return s.player.knockouts >= 1 && s.player.hp === s.cfg.hpMax && s.pins['pin-w'] === true ? true : 'knockouts ' + s.player.knockouts + ', hp ' + s.player.hp;
    }),
    check('the dive pack is picked up at the west pin and raises the air ceiling', () => {
      const w = tinyWorld({ objects: [{ id: 'dive-pack', kind: 'dive-pack', pos: [16, 18], size: [0.8, 0.7, 0.8], solid: false, props: { grants: 'dive' } }] });
      const s = init({}, w, 1);
      run(s, 5);
      if (s.player.pack) return 'pack from the start';
      run(s, 60, { move: [0, 1] });
      return s.player.pack && s.player.airMax === s.cfg.airMaxPack ? true : 'pack ' + s.player.pack + ', airMax ' + s.player.airMax;
    }),
    check('air: it regenerates only on dry ground, never in water', () => {
      const dry = init({}, tinyWorld(), 1);
      run(dry, 5);
      dry.player.air = 20;
      run(dry, 60);
      const wetW = tinyWorld({ waterLevel: 4, base: { height: -2, material: 'grass' } });
      const wet = init({}, wetW, 1);
      run(wet, 60);
      wet.player.air = 20;
      run(wet, 60);
      return dry.player.air > 25 && wet.player.air <= 20.1 ? true : 'dry ' + dry.player.air + ', wet ' + wet.player.air;
    }),
  ];
}
