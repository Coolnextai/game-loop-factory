// 饥饿荒野 Hungry Wilds — 确定性规则模块（game/logic.js）
// 无 import / DOM / Math.random / Date / performance / 计时器 / eval / 网络。
// 随机只来自 state.rng；影响玩法的量都是整数毫格（1 格 = 1000），1 tick = 1/30 秒。
// 体力 hp 同时是饥饿条和血条：每进一格扣 stamina_per_tile，吃果回 berry_restore，
// 被野兽咬扣 beast_damage；体力归零时按死因记 starved 或 caught。

export const meta = {
  id: 'hungry-wilds',
  contractVersion: 1,
  tickRate: 30,
  actions: { dir: ['none', 'up', 'right', 'down', 'left'], dash: 'boolean' },
};

const UNIT = 1000;
const DX = [0, 0, 1, 0, -1];
const DY = [0, -1, 0, 1, 0];
const OPP = [0, 3, 4, 1, 2];
const HIT_RANGE = 700;
const INVULN_TICKS = 30;
const DASH_INVULN = 10;
const BEAST_STUN = 45;

// ---------------- PRNG (mulberry32) ----------------
function rngNext(state) {
  state.rng = (state.rng + 0x6d2b79f5) >>> 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

function rngInt(state, n) {
  if (!(n > 0)) return 0;
  return rngNext(state) % n;
}

// ---------------- level ----------------
function parseLevel(level) {
  const rows = (level && level.grid) ? level.grid : ['#####'];
  const h = rows.length;
  const w = rows[0].length;
  const walls = new Array(w * h).fill(0);
  let spawn = null;
  let exit = null;
  const berries = [];
  const dens = [];
  for (let y = 0; y < h; y++) {
    const row = rows[y];
    for (let x = 0; x < w; x++) {
      const ch = row.charAt(x);
      if (ch === '#') walls[y * w + x] = 1;
      else if (ch === 'S') spawn = { x: x, y: y };
      else if (ch === 'E') exit = { x: x, y: y };
      else if (ch === 'c') berries.push({ x: x, y: y, taken: 0 });
      else if (ch === 'D') dens.push({ x: x, y: y });
    }
  }
  if (!spawn) spawn = { x: 1, y: 1 };
  if (!exit) exit = { x: spawn.x, y: spawn.y };
  return { w: w, h: h, walls: walls, spawn: spawn, exit: exit, berries: berries, dens: dens };
}

function passable(state, x, y) {
  if (x < 0 || y < 0 || x >= state.w || y >= state.h) return false;
  return state.walls[y * state.w + x] === 0;
}

function nearestTile(e) {
  return e.prog >= UNIT / 2 ? { x: e.nx, y: e.ny } : { x: e.tx, y: e.ty };
}

function posOf(e) {
  return {
    x: e.tx * UNIT + (e.nx - e.tx) * e.prog,
    y: e.ty * UNIT + (e.ny - e.ty) * e.prog,
  };
}

// ---------------- init ----------------
function pick(params, key, dflt) {
  const v = params ? params[key] : undefined;
  if (typeof v !== 'number' || !isFinite(v)) return dflt;
  return Math.round(v);
}

export function init(params, level, seed) {
  const lv = parseLevel(level);
  const p = {
    player_speed: pick(params, 'player_speed', 150),
    stamina_max: pick(params, 'stamina_max', 100),
    stamina_per_tile: pick(params, 'stamina_per_tile', 2),
    berry_restore: pick(params, 'berry_restore', 20),
    dash_tiles: pick(params, 'dash_tiles', 2),
    dash_cooldown_ticks: pick(params, 'dash_cooldown_ticks', 45),
    beast_damage: pick(params, 'beast_damage', 20),
    beast_count: pick(params, 'beast_count', 3),
    beast_speed: pick(params, 'beast_speed', 110),
    beast_chase_radius: pick(params, 'beast_chase_radius', 7),
    time_limit_s: pick(params, 'time_limit_s', 45),
    berries_required: pick(params, 'berries_required', 5),
  };
  if (p.stamina_max < 1) p.stamina_max = 1;
  if (p.stamina_per_tile < 0) p.stamina_per_tile = 0;
  if (p.player_speed < 10) p.player_speed = 10;
  if (p.time_limit_s < 1) p.time_limit_s = 1;
  if (p.berry_restore < 0) p.berry_restore = 0;
  if (p.beast_damage < 0) p.beast_damage = 0;
  if (p.beast_speed < 0) p.beast_speed = 0;
  if (p.dash_tiles < 0) p.dash_tiles = 0;
  if (p.dash_cooldown_ticks < 0) p.dash_cooldown_ticks = 0;

  const state = {
    tick: 0,
    rng: ((seed >>> 0) ^ 0x9e3779b9) >>> 0,
    status: 'running',
    endReason: '',
    w: lv.w,
    h: lv.h,
    walls: lv.walls,
    exit: lv.exit,
    berries: lv.berries,
    collected: 0,
    required: Math.min(Math.max(0, p.berries_required), lv.berries.length),
    timeLimitTicks: p.time_limit_s * meta.tickRate,
    p: p,
    player: {
      tx: lv.spawn.x, ty: lv.spawn.y,
      nx: lv.spawn.x, ny: lv.spawn.y,
      prog: 0, dir: 0,
      hp: p.stamina_max, invuln: 0, dashCd: 0,
    },
    beasts: [],
    events: [],
    stats: { hits: 0, dashes: 0, steps: 0, berries: 0 },
    dist: new Array(lv.w * lv.h).fill(-1),
  };

  const dens = lv.dens.slice();
  for (let i = dens.length - 1; i > 0; i--) {
    const j = rngInt(state, i + 1);
    const tmp = dens[i];
    dens[i] = dens[j];
    dens[j] = tmp;
  }
  const count = Math.min(Math.max(0, p.beast_count), dens.length);
  for (let i = 0; i < count; i++) {
    const d = dens[i];
    state.beasts.push({
      tx: d.x, ty: d.y, nx: d.x, ny: d.y,
      prog: 0, dir: 0, stun: 20 + i * 15, chasing: 0,
    });
  }
  return state;
}

// ---------------- movement ----------------
function advanceMover(state, e, speed, onArrive, chooseDir) {
  e.prog += speed;
  let guard = 0;
  while (e.prog >= UNIT && guard < 8) {
    guard++;
    e.prog -= UNIT;
    e.tx = e.nx;
    e.ty = e.ny;
    if (onArrive && onArrive(state, e) === false) {
      e.prog = 0;
      e.dir = 0;
      e.nx = e.tx;
      e.ny = e.ty;
      return;
    }
    const d = chooseDir ? chooseDir(state, e) : 0;
    if (d !== 0 && passable(state, e.tx + DX[d], e.ty + DY[d])) {
      e.dir = d;
      e.nx = e.tx + DX[d];
      e.ny = e.ty + DY[d];
    } else {
      e.dir = 0;
      e.nx = e.tx;
      e.ny = e.ty;
      e.prog = 0;
    }
  }
}

// ---------------- player ----------------
function lose(state, reason) {
  state.status = 'lost';
  state.endReason = reason;
  state.events.push(reason);
  state.events.push('lose');
}

function collectBerryAt(state, x, y) {
  for (let i = 0; i < state.berries.length; i++) {
    const b = state.berries[i];
    if (b.taken === 0 && b.x === x && b.y === y) {
      b.taken = 1;
      state.collected++;
      state.stats.berries++;
      const h = state.player.hp + state.p.berry_restore;
      state.player.hp = h > state.p.stamina_max ? state.p.stamina_max : h;
      state.events.push('berry');
    }
  }
}

function onPlayerArrive(state, e) {
  state.stats.steps++;
  collectBerryAt(state, e.tx, e.ty);
  e.hp -= state.p.stamina_per_tile;
  if (e.hp <= 0) {
    e.hp = 0;
    lose(state, 'starved');
    return false;
  }
  if (state.collected >= state.required && e.tx === state.exit.x && e.ty === state.exit.y) {
    state.status = 'won';
    state.endReason = 'exit';
    state.events.push('win');
    return false;
  }
  return true;
}

function stepPlayer(state, action) {
  const pl = state.player;
  const p = state.p;
  const want = (action && action.dir >= 1 && action.dir <= 4) ? (action.dir | 0) : 0;

  if (pl.invuln > 0) pl.invuln--;
  if (pl.dashCd > 0) pl.dashCd--;

  // 空格：冲刺（沿输入方向连走 dash_tiles 格，照常扣体力，短暂无敌，进入冷却）
  if (action && action.dash && want !== 0 && pl.dashCd === 0 && p.dash_tiles > 0) {
    const from = nearestTile(pl);
    let x = from.x;
    let y = from.y;
    let moved = 0;
    for (let i = 0; i < p.dash_tiles; i++) {
      const nx2 = x + DX[want];
      const ny2 = y + DY[want];
      if (!passable(state, nx2, ny2)) break;
      x = nx2;
      y = ny2;
      moved++;
    }
    if (moved > 0) {
      pl.tx = from.x;
      pl.ty = from.y;
      pl.nx = from.x;
      pl.ny = from.y;
      pl.prog = 0;
      pl.dir = 0;
      for (let i = 1; i <= moved; i++) {
        const cx = from.x + DX[want] * i;
        const cy = from.y + DY[want] * i;
        pl.tx = cx;
        pl.ty = cy;
        pl.nx = cx;
        pl.ny = cy;
        if (onPlayerArrive(state, pl) !== true) break;
      }
      pl.prog = 0;
      pl.dir = 0;
      pl.nx = pl.tx;
      pl.ny = pl.ty;
      pl.dashCd = p.dash_cooldown_ticks;
      if (pl.invuln < DASH_INVULN) pl.invuln = DASH_INVULN;
      state.stats.dashes++;
      state.events.push('dash');
      return;
    }
  }

  if (pl.dir === 0) {
    if (want !== 0 && passable(state, pl.tx + DX[want], pl.ty + DY[want])) {
      pl.dir = want;
      pl.nx = pl.tx + DX[want];
      pl.ny = pl.ty + DY[want];
      pl.prog = 0;
    } else {
      return;
    }
  } else if (want !== 0 && want === OPP[pl.dir]) {
    const ox = pl.tx;
    const oy = pl.ty;
    pl.tx = pl.nx;
    pl.ty = pl.ny;
    pl.nx = ox;
    pl.ny = oy;
    pl.prog = UNIT - pl.prog;
    pl.dir = want;
  }

  advanceMover(state, pl, p.player_speed, onPlayerArrive, function () { return want; });
}

// ---------------- beasts ----------------
function computeDistanceField(state) {
  const w = state.w;
  const dist = state.dist;
  for (let i = 0; i < dist.length; i++) dist[i] = -1;
  const start = nearestTile(state.player);
  if (!passable(state, start.x, start.y)) return;
  const queue = new Array(state.w * state.h);
  let head = 0;
  let tail = 0;
  const sidx = start.y * w + start.x;
  dist[sidx] = 0;
  queue[tail++] = sidx;
  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    for (let d = 1; d <= 4; d++) {
      const nx = x + DX[d];
      const ny = y + DY[d];
      if (!passable(state, nx, ny)) continue;
      const nidx = ny * w + nx;
      if (dist[nidx] !== -1) continue;
      dist[nidx] = dist[idx] + 1;
      queue[tail++] = nidx;
    }
  }
}

function chooseBeastDir(state, e) {
  const w = state.w;
  const here = state.dist[e.ty * w + e.tx];
  if (e.chasing === 1 && here >= 0) {
    let best = 0;
    let bestDist = here;
    for (let k = 1; k <= 4; k++) {
      const nx = e.tx + DX[k];
      const ny = e.ty + DY[k];
      if (!passable(state, nx, ny)) continue;
      const v = state.dist[ny * w + nx];
      if (v !== -1 && v < bestDist) {
        bestDist = v;
        best = k;
      }
    }
    if (best !== 0) return best;
  }
  const options = [];
  for (let k = 1; k <= 4; k++) {
    if (k === OPP[e.dir]) continue;
    if (passable(state, e.tx + DX[k], e.ty + DY[k])) options.push(k);
  }
  if (options.length === 0) return 0;
  if (e.dir !== 0 && options.indexOf(e.dir) >= 0 && rngInt(state, 5) !== 0) return e.dir;
  return options[rngInt(state, options.length)];
}

function stepBeasts(state) {
  const p = state.p;
  const w = state.w;
  for (let i = 0; i < state.beasts.length; i++) {
    const b = state.beasts[i];
    if (b.stun > 0) {
      b.stun--;
      b.chasing = 0;
      continue;
    }
    const here = state.dist[b.ty * w + b.tx];
    b.chasing = (here >= 0 && here <= p.beast_chase_radius) ? 1 : 0;
    if (b.dir === 0) {
      const d = chooseBeastDir(state, b);
      if (d !== 0 && passable(state, b.tx + DX[d], b.ty + DY[d])) {
        b.dir = d;
        b.nx = b.tx + DX[d];
        b.ny = b.ty + DY[d];
        b.prog = 0;
      }
    }
    if (b.dir !== 0) advanceMover(state, b, p.beast_speed, null, chooseBeastDir);
  }
}

function resolveContacts(state) {
  const pl = state.player;
  if (pl.invuln > 0) return;
  const pp = posOf(pl);
  for (let i = 0; i < state.beasts.length; i++) {
    const b = state.beasts[i];
    if (b.stun > 0) continue;
    const bp = posOf(b);
    const d = Math.abs(bp.x - pp.x) + Math.abs(bp.y - pp.y);
    if (d < HIT_RANGE) {
      pl.hp -= state.p.beast_damage;
      pl.invuln = INVULN_TICKS;
      b.stun = BEAST_STUN;
      b.chasing = 0;
      state.stats.hits++;
      state.events.push('hit');
      if (pl.hp <= 0) {
        pl.hp = 0;
        lose(state, 'caught');
      }
      return;
    }
  }
}

// ---------------- step ----------------
export function step(state, action) {
  if (!state || state.status !== 'running') return state;
  state.events.length = 0;

  stepPlayer(state, action);

  if (state.status === 'running' && state.beasts.length > 0) {
    computeDistanceField(state);
    stepBeasts(state);
    resolveContacts(state);
  }

  state.tick++;
  if (state.status === 'running' && state.tick >= state.timeLimitTicks) {
    state.status = 'lost';
    state.endReason = 'time';
    state.events.push('timeout');
    state.events.push('lose');
  }
  return state;
}

export function status(state) {
  return state.status;
}

// ---------------- observe ----------------
export function observe(state) {
  const pl = state.player;
  const pp = posOf(pl);
  const enemies = [];
  for (let i = 0; i < state.beasts.length; i++) {
    const b = state.beasts[i];
    const bp = posOf(b);
    enemies.push({
      tile: [b.tx, b.ty],
      next: [b.nx, b.ny],
      pos: [bp.x, bp.y],
      active: b.stun === 0,
      chasing: b.chasing === 1,
    });
  }
  const targets = [];
  for (let i = 0; i < state.berries.length; i++) {
    const b = state.berries[i];
    if (b.taken === 0) targets.push({ tile: [b.x, b.y], kind: 'berry' });
  }
  const timeLeft = state.timeLimitTicks - state.tick;
  return {
    w: state.w,
    h: state.h,
    walls: state.walls.slice(),
    tick: state.tick,
    tickRate: meta.tickRate,
    timeLeftTicks: timeLeft > 0 ? timeLeft : 0,
    timeLimitTicks: state.timeLimitTicks,
    status: state.status,
    endReason: state.endReason,
    player: {
      tile: [pl.tx, pl.ty],
      next: [pl.nx, pl.ny],
      pos: [pp.x, pp.y],
      dir: pl.dir,
      hp: pl.hp,
      maxHp: state.p.stamina_max,
      dashReady: pl.dashCd === 0 && state.p.dash_tiles > 0,
      dashTiles: state.p.dash_tiles > 0 ? state.p.dash_tiles : 0,
      invuln: pl.invuln,
    },
    enemies: enemies,
    targets: targets,
    goal: { tile: [state.exit.x, state.exit.y], open: state.collected >= state.required },
    collected: state.collected,
    required: state.required,
    events: state.events.slice(),
    props: [],
  };
}

// ---------------- hash ----------------
export function hashState(state) {
  let h = 0x811c9dc5;
  const mix = function (v) {
    const x = v | 0;
    for (let i = 0; i < 4; i++) {
      h ^= (x >>> (i * 8)) & 0xff;
      h = Math.imul(h, 0x01000193);
    }
  };
  if (!state || !state.player) return '00000000';
  const pl = state.player;
  const p = state.p;
  mix(state.tick);
  mix(state.rng);
  mix(state.status === 'running' ? 0 : (state.status === 'won' ? 1 : 2));
  mix(state.endReason === '' ? 0 : (state.endReason === 'exit' ? 1 : (state.endReason === 'time' ? 2 : (state.endReason === 'starved' ? 3 : 4))));
  mix(p.player_speed);
  mix(p.stamina_max);
  mix(p.stamina_per_tile);
  mix(p.berry_restore);
  mix(p.dash_tiles);
  mix(p.dash_cooldown_ticks);
  mix(p.beast_damage);
  mix(p.beast_speed);
  mix(p.beast_chase_radius);
  mix(state.timeLimitTicks);
  mix(pl.tx); mix(pl.ty); mix(pl.nx); mix(pl.ny); mix(pl.prog); mix(pl.dir);
  mix(pl.hp); mix(pl.invuln); mix(pl.dashCd);
  for (let i = 0; i < state.beasts.length; i++) {
    const b = state.beasts[i];
    mix(b.tx); mix(b.ty); mix(b.nx); mix(b.ny); mix(b.prog); mix(b.dir);
    mix(b.stun); mix(b.chasing);
  }
  for (let i = 0; i < state.berries.length; i++) mix(state.berries[i].taken);
  mix(state.collected);
  mix(state.required);
  mix(state.stats.hits);
  mix(state.stats.berries);
  mix(state.stats.steps);
  mix(state.stats.dashes);
  return (h >>> 0).toString(16).padStart(8, '0');
}

// ---------------- self tests ----------------
export function selfTests() {
  const out = [];
  const check = function (name, fn) {
    try {
      const r = fn();
      out.push({ name: name, pass: r === true, detail: r === true ? 'ok' : String(r) });
    } catch (err) {
      out.push({ name: name, pass: false, detail: String(err && err.message ? err.message : err) });
    }
  };

  const base = {
    player_speed: 500,
    stamina_max: 100,
    stamina_per_tile: 2,
    berry_restore: 20,
    dash_tiles: 2,
    dash_cooldown_ticks: 45,
    beast_damage: 20,
    beast_count: 0,
    beast_speed: 100,
    beast_chase_radius: 6,
    time_limit_s: 5,
    berries_required: 1,
  };

  check('收够果子后走到出口获胜', function () {
    const s = init(base, { grid: ['#######', '#S.c.E#', '#######'] }, 1);
    for (let i = 0; i < 80 && s.status === 'running'; i++) step(s, { dir: 2, dash: false });
    if (s.status !== 'won') return 'status=' + s.status;
    if (s.endReason !== 'exit') return 'reason=' + s.endReason;
    if (s.collected < 1) return 'collected=' + s.collected;
    return true;
  });

  check('果子不够时出口不开', function () {
    const s = init({ ...base, berries_required: 1 }, { grid: ['#######', '#S.E.c#', '#######'] }, 1);
    let stood = false;
    for (let i = 0; i < 20 && s.status === 'running'; i++) {
      step(s, { dir: 2, dash: false });
      const t = nearestTile(s.player);
      if (t.x === 3 && t.y === 1 && s.collected < s.required) stood = true;
    }
    if (!stood) return 'never stood on a closed exit';
    if (s.status !== 'running') return 'status=' + s.status;
    return true;
  });

  check('站着不动会超时判负', function () {
    const s = init({ ...base, time_limit_s: 2, berries_required: 0 }, { grid: ['#######', '#S...E#', '#######'] }, 1);
    for (let i = 0; i < 300 && s.status === 'running'; i++) step(s, { dir: 0, dash: false });
    if (s.status !== 'lost') return 'status=' + s.status;
    if (s.endReason !== 'time') return 'reason=' + s.endReason;
    return true;
  });

  check('被野兽咬到会掉体力', function () {
    const s = init({ ...base, player_speed: 100, beast_count: 1, beast_speed: 0, beast_damage: 20 },
      { grid: ['#######', '#S.D.E#', '#######'] }, 1);
    if (s.beasts.length !== 1) return 'beasts=' + s.beasts.length;
    s.beasts[0].stun = 0;
    for (let i = 0; i < 40; i++) {
      if (s.status !== 'running') break;
      const hpBefore = s.player.hp;
      const hitsBefore = s.stats.hits;
      step(s, { dir: 2, dash: false });
      if (s.stats.hits > hitsBefore) {
        if (s.player.hp !== hpBefore - 20) return 'hp ' + hpBefore + ' -> ' + s.player.hp;
        if (s.player.invuln <= 0) return 'no invuln window';
        return true;
      }
    }
    return 'never hit, hp=' + s.player.hp;
  });

  check('空格冲刺：沿方向连走 dash_tiles 格并进入冷却', function () {
    const s = init(base, { grid: ['#######', '#S...E#', '#######'] }, 1);
    const hp0 = s.player.hp;
    step(s, { dir: 2, dash: true });
    if (s.player.tx !== 3) return 'tx=' + s.player.tx;
    if (s.player.dashCd !== base.dash_cooldown_ticks) return 'cd=' + s.player.dashCd;
    if (s.player.hp !== hp0 - base.stamina_per_tile * base.dash_tiles) return 'hp=' + s.player.hp;
    if (s.player.invuln <= 0) return 'no invuln';
    return true;
  });

  check('每走一格扣体力，体力耗尽饿死', function () {
    const s = init({ ...base, stamina_max: 10, stamina_per_tile: 2 },
      { grid: ['#############', '#S.........E#', '#############'] }, 1);
    for (let i = 0; i < 80 && s.status === 'running'; i++) step(s, { dir: 2, dash: false });
    if (s.status !== 'lost') return 'status=' + s.status;
    if (s.endReason !== 'starved') return 'reason=' + s.endReason;
    if (s.player.hp !== 0) return 'hp=' + s.player.hp;
    return true;
  });

  check('吃果子回体力', function () {
    const s = init({ ...base, stamina_max: 60, stamina_per_tile: 2, berry_restore: 20 },
      { grid: ['#########', '#S..c..E#', '#########'] }, 1);
    for (let i = 0; i < 60 && s.status === 'running'; i++) {
      const before = s.player.hp;
      const col = s.collected;
      step(s, { dir: 2, dash: false });
      if (s.collected > col) {
        const expect = Math.min(60, before + 20) - 2;
        if (s.player.hp !== expect) return 'hp ' + before + ' -> ' + s.player.hp + ' expect ' + expect;
        return true;
      }
    }
    return 'never collected';
  });

  check('同种子同输入哈希一致', function () {
    const lv = { grid: ['#########', '#S..D..E#', '#.##.##.#', '#c.....D#', '#########'] };
    const run = function () {
      const s = init({ ...base, beast_count: 2, time_limit_s: 5 }, lv, 42);
      for (let i = 0; i < 120; i++) step(s, { dir: 1 + (i % 4), dash: (i % 17 === 0) });
      return hashState(s);
    };
    const a = run();
    const b = run();
    if (a !== b) return a + ' != ' + b;
    return true;
  });

  return out;
}
