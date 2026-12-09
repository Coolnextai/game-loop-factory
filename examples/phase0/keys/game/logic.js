// Chroma Keys — deterministic top-down grid rules module (contract v1).
// No imports, no DOM, no Math.random, no Date/performance, no timers.
// All randomness comes from state.rng (mulberry32), seeded in init().
// Positions are milli-tiles (1 tile = 1000). 30 ticks per second.

export const meta = {
  id: 'chroma-keys',
  contractVersion: 1,
  tickRate: 30,
  actions: { dir: ['none', 'up', 'right', 'down', 'left'], dash: 'boolean' },
};

const UNIT = 1000;
const DX = [0, 0, 1, 0, -1];
const DY = [0, -1, 0, 1, 0];
const OPP = [0, 3, 4, 1, 2];
const HIT_RANGE = 800;
const RED = 1;
const BLUE = 2;

const DEFAULT_PARAMS = {
  player_speed: 150,
  dash_tiles: 2,
  dash_cooldown_ticks: 45,
  player_hp: 3,
  invuln_ticks: 30,
  guard_count: 4,
  guard_speed: 90,
  guard_chase_radius: 6,
  guard_stun_ticks: 30,
  time_limit_s: 45,
  treasures_required: 5,
};

// ---------------------------------------------------------------- rng

function rngNext(state) {
  state.rng = (state.rng + 0x6d2b79f5) >>> 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

function rngInt(state, n) {
  if (n <= 0) return 0;
  return rngNext(state) % n;
}

// ---------------------------------------------------------------- level parsing

function parseLevel(level) {
  const rows = (level && level.grid) || ['###', '#S#', '###'];
  const h = rows.length;
  const w = rows[0].length;
  const walls = new Array(w * h).fill(0);
  const door = new Array(w * h).fill(0);
  const cells = [];
  const keys = [];
  const doors = [];
  const guardSpawns = [];
  let spawn = null;
  let exit = null;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = rows[y][x];
      const i = y * w + x;
      if (ch === '#') {
        walls[i] = 1;
      } else if (ch === 'S') {
        spawn = { x: x, y: y };
      } else if (ch === 'E') {
        exit = { x: x, y: y };
      } else if (ch === 'c') {
        cells.push({ x: x, y: y, taken: 0 });
      } else if (ch === 'r') {
        keys.push({ x: x, y: y, color: RED, taken: 0 });
      } else if (ch === 'b') {
        keys.push({ x: x, y: y, color: BLUE, taken: 0 });
      } else if (ch === 'R') {
        door[i] = RED;
        doors.push({ x: x, y: y, color: RED });
      } else if (ch === 'B') {
        door[i] = BLUE;
        doors.push({ x: x, y: y, color: BLUE });
      } else if (ch === 'D') {
        guardSpawns.push({ x: x, y: y });
      }
    }
  }
  return {
    w: w, h: h, walls: walls, door: door,
    cells: cells, keys: keys, doors: doors, guardSpawns: guardSpawns,
    spawn: spawn, exit: exit,
  };
}

function canPlayerEnter(state, x, y) {
  if (x < 0 || y < 0 || x >= state.w || y >= state.h) return false;
  const i = y * state.w + x;
  if (state.walls[i]) return false;
  const d = state.door[i];
  if (d === RED) return state.hasRed === 1;
  if (d === BLUE) return state.hasBlue === 1;
  return true;
}

function canGuardEnter(state, x, y) {
  if (x < 0 || y < 0 || x >= state.w || y >= state.h) return false;
  const i = y * state.w + x;
  if (state.walls[i]) return false;
  if (state.door[i]) return false;
  return true;
}

// ---------------------------------------------------------------- init

export function init(params, level, seed) {
  const p = {};
  for (const k in DEFAULT_PARAMS) {
    const v = params && typeof params[k] === 'number' ? params[k] : DEFAULT_PARAMS[k];
    p[k] = Math.round(v);
  }
  const lv = parseLevel(level);
  const spawn = lv.spawn || { x: 1, y: 1 };
  const exit = lv.exit || { x: lv.w - 2, y: lv.h - 2 };
  const state = {
    tick: 0,
    rng: ((seed >>> 0) ^ 0x9e3779b9) >>> 0,
    status: 'running',
    endReason: '',
    w: lv.w,
    h: lv.h,
    walls: lv.walls,
    door: lv.door,
    exit: { x: exit.x, y: exit.y },
    cells: lv.cells,
    keys: lv.keys,
    doors: lv.doors,
    collected: 0,
    required: Math.max(0, Math.min(p.treasures_required, lv.cells.length)),
    hasRed: 0,
    hasBlue: 0,
    timeLimitTicks: Math.max(1, p.time_limit_s * meta.tickRate),
    p: p,
    player: {
      tx: spawn.x, ty: spawn.y, nx: spawn.x, ny: spawn.y, prog: 0,
      dir: 0, hp: Math.max(1, p.player_hp), invuln: 0, dashCd: 0,
    },
    guards: [],
    events: [],
    stats: { hits: 0, dashes: 0 },
    dist: new Array(lv.w * lv.h).fill(-1),
    queue: new Array(lv.w * lv.h).fill(0),
  };
  const spawns = lv.guardSpawns.slice();
  for (let i = spawns.length - 1; i > 0; i--) {
    const j = rngInt(state, i + 1);
    const tmp = spawns[i];
    spawns[i] = spawns[j];
    spawns[j] = tmp;
  }
  const count = Math.max(0, Math.min(p.guard_count, spawns.length));
  for (let i = 0; i < count; i++) {
    const s = spawns[i];
    state.guards.push({
      tx: s.x, ty: s.y, nx: s.x, ny: s.y,
      prog: 0, dir: 0, stun: 20 + i * 10, chasing: 0,
    });
  }
  return state;
}

// ---------------------------------------------------------------- geometry

function posOf(e) {
  return {
    x: e.tx * UNIT + (e.nx - e.tx) * e.prog,
    y: e.ty * UNIT + (e.ny - e.ty) * e.prog,
  };
}

function nearestTile(e) {
  return e.prog >= UNIT / 2 ? { x: e.nx, y: e.ny } : { x: e.tx, y: e.ty };
}

function computeDistanceField(state) {
  const w = state.w;
  const h = state.h;
  const dist = state.dist;
  const queue = state.queue;
  dist.fill(-1);
  const start = nearestTile(state.player);
  if (start.x < 0 || start.y < 0 || start.x >= w || start.y >= h) return;
  let head = 0;
  let tail = 0;
  const si = start.y * w + start.x;
  dist[si] = 0;
  queue[tail++] = si;
  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    for (let d = 1; d <= 4; d++) {
      const nx = x + DX[d];
      const ny = y + DY[d];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nidx = ny * w + nx;
      if (dist[nidx] !== -1) continue;
      if (!canGuardEnter(state, nx, ny)) continue;
      dist[nidx] = dist[idx] + 1;
      queue[tail++] = nidx;
    }
  }
}

// Advance a mover by `speed` milli-tiles; chooseDir is asked at every tile centre.
function advanceMover(state, e, speed, canEnter, chooseDir) {
  if (e.dir === 0) {
    const d0 = chooseDir(e);
    if (d0 !== 0 && canEnter(state, e.tx + DX[d0], e.ty + DY[d0])) {
      e.dir = d0;
      e.nx = e.tx + DX[d0];
      e.ny = e.ty + DY[d0];
      e.prog = 0;
    } else {
      e.nx = e.tx;
      e.ny = e.ty;
      e.prog = 0;
      return;
    }
  }
  e.prog += speed;
  let iter = 0;
  while (e.prog >= UNIT && iter++ < 8) {
    e.prog -= UNIT;
    e.tx = e.nx;
    e.ty = e.ny;
    const d = chooseDir(e);
    if (d !== 0 && canEnter(state, e.tx + DX[d], e.ty + DY[d])) {
      e.dir = d;
      e.nx = e.tx + DX[d];
      e.ny = e.ty + DY[d];
    } else {
      e.dir = 0;
      e.nx = e.tx;
      e.ny = e.ty;
      e.prog = 0;
      break;
    }
  }
}

// ---------------------------------------------------------------- player

function stepPlayer(state, action) {
  const pl = state.player;
  const p = state.p;
  const raw = action && action.dir ? action.dir | 0 : 0;
  const want = raw >= 1 && raw <= 4 ? raw : 0;

  if (pl.invuln > 0) pl.invuln--;
  if (pl.dashCd > 0) pl.dashCd--;

  // Space: dash along the pressed direction (or the current facing).
  const dashDir = want !== 0 ? want : pl.dir;
  if (action && action.dash && dashDir !== 0 && pl.dashCd === 0 && p.dash_tiles > 0) {
    const from = nearestTile(pl);
    let x = from.x;
    let y = from.y;
    for (let i = 0; i < p.dash_tiles; i++) {
      const nx = x + DX[dashDir];
      const ny = y + DY[dashDir];
      if (!canPlayerEnter(state, nx, ny)) break;
      x = nx;
      y = ny;
    }
    if (x !== from.x || y !== from.y) {
      pl.tx = x;
      pl.ty = y;
      pl.nx = x;
      pl.ny = y;
      pl.prog = 0;
      pl.dir = 0;
      pl.dashCd = p.dash_cooldown_ticks;
      pl.invuln = Math.max(pl.invuln, 8);
      state.stats.dashes++;
      state.events.push('dash');
      return;
    }
  }

  if (pl.dir === 0) {
    if (want !== 0 && canPlayerEnter(state, pl.tx + DX[want], pl.ty + DY[want])) {
      pl.dir = want;
      pl.nx = pl.tx + DX[want];
      pl.ny = pl.ty + DY[want];
      pl.prog = 0;
    } else {
      return;
    }
  } else if (want !== 0 && want === OPP[pl.dir]) {
    // Reversing mid-segment is allowed and instantaneous.
    const tx = pl.tx;
    const ty = pl.ty;
    pl.tx = pl.nx;
    pl.ty = pl.ny;
    pl.nx = tx;
    pl.ny = ty;
    pl.prog = UNIT - pl.prog;
    pl.dir = want;
  }

  advanceMover(state, pl, p.player_speed, canPlayerEnter, function () { return want; });
}

// ---------------------------------------------------------------- guards

function chooseGuardDir(state, e, radius) {
  const w = state.w;
  const here = state.dist[e.ty * w + e.tx];
  const chasing = here !== -1 && here <= radius;
  e.chasing = chasing ? 1 : 0;
  if (chasing) {
    let best = 0;
    let bestD = here;
    for (let k = 1; k <= 4; k++) {
      const nx = e.tx + DX[k];
      const ny = e.ty + DY[k];
      if (nx < 0 || ny < 0 || nx >= w || ny >= state.h) continue;
      const v = state.dist[ny * w + nx];
      if (v !== -1 && v < bestD) {
        bestD = v;
        best = k;
      }
    }
    return best;
  }
  const opts = [];
  for (let k = 1; k <= 4; k++) {
    if (k === OPP[e.dir]) continue;
    if (canGuardEnter(state, e.tx + DX[k], e.ty + DY[k])) opts.push(k);
  }
  if (opts.length === 0) return OPP[e.dir];
  if (e.dir !== 0 && opts.indexOf(e.dir) >= 0 && rngInt(state, 4) !== 0) return e.dir;
  return opts[rngInt(state, opts.length)];
}

function stepGuards(state) {
  const p = state.p;
  const radius = p.guard_chase_radius;
  const w = state.w;
  for (let i = 0; i < state.guards.length; i++) {
    const g = state.guards[i];
    if (g.stun > 0) {
      g.stun--;
      g.chasing = 0;
      continue;
    }
    const here = state.dist[g.ty * w + g.tx];
    g.chasing = here !== -1 && here <= radius ? 1 : 0;
    advanceMover(state, g, p.guard_speed, canGuardEnter, function (e) {
      return chooseGuardDir(state, e, radius);
    });
  }
}

// ---------------------------------------------------------------- rules

function resolvePickups(state) {
  const t = nearestTile(state.player);
  for (let i = 0; i < state.cells.length; i++) {
    const c = state.cells[i];
    if (!c.taken && c.x === t.x && c.y === t.y) {
      c.taken = 1;
      state.collected++;
      state.events.push('treasure');
    }
  }
  for (let i = 0; i < state.keys.length; i++) {
    const k = state.keys[i];
    if (!k.taken && k.x === t.x && k.y === t.y) {
      k.taken = 1;
      if (k.color === RED) state.hasRed = 1;
      else state.hasBlue = 1;
      state.events.push(k.color === RED ? 'redkey' : 'bluekey');
    }
  }
  if (state.status === 'running' && state.collected >= state.required &&
      t.x === state.exit.x && t.y === state.exit.y) {
    state.status = 'won';
    state.endReason = 'exit';
    state.events.push('win');
  }
}

function resolveContacts(state) {
  const pl = state.player;
  if (pl.invuln > 0) return;
  const pp = posOf(pl);
  for (let i = 0; i < state.guards.length; i++) {
    const g = state.guards[i];
    if (g.stun > 0) continue;
    const gp = posOf(g);
    if (Math.abs(gp.x - pp.x) + Math.abs(gp.y - pp.y) < HIT_RANGE) {
      pl.hp--;
      pl.invuln = state.p.invuln_ticks;
      g.stun = state.p.guard_stun_ticks;
      state.stats.hits++;
      state.events.push('hit');
      if (pl.hp <= 0) {
        state.status = 'lost';
        state.endReason = 'hp';
        state.events.push('lose');
      }
      return;
    }
  }
}

export function step(state, action) {
  if (state.status !== 'running') return state;
  state.events.length = 0;
  stepPlayer(state, action);
  computeDistanceField(state);
  stepGuards(state);
  resolvePickups(state);
  if (state.status === 'running') resolveContacts(state);
  state.tick++;
  if (state.status === 'running' && state.tick >= state.timeLimitTicks) {
    state.status = 'lost';
    state.endReason = 'time';
    state.events.push('lose');
  }
  return state;
}

export function status(state) {
  return state.status;
}

// ---------------------------------------------------------------- observe

export function observe(state) {
  const pl = state.player;
  const w = state.w;
  const h = state.h;
  const walls = new Array(w * h);
  for (let i = 0; i < w * h; i++) {
    let b = state.walls[i];
    const d = state.door[i];
    if (d === RED && state.hasRed !== 1) b = 1;
    else if (d === BLUE && state.hasBlue !== 1) b = 1;
    walls[i] = b ? 1 : 0;
  }
  const pp = posOf(pl);
  const targets = [];
  for (let i = 0; i < state.cells.length; i++) {
    const c = state.cells[i];
    if (!c.taken) targets.push({ tile: [c.x, c.y], kind: 'treasure' });
  }
  for (let i = 0; i < state.keys.length; i++) {
    const k = state.keys[i];
    if (!k.taken) targets.push({ tile: [k.x, k.y], kind: k.color === RED ? 'redkey' : 'bluekey' });
  }
  const props = [];
  for (let i = 0; i < state.doors.length; i++) {
    const d = state.doors[i];
    props.push({ tile: [d.x, d.y], kind: d.color === RED ? 'reddoor' : 'bluedoor' });
  }
  const enemies = [];
  for (let i = 0; i < state.guards.length; i++) {
    const g = state.guards[i];
    const gp = posOf(g);
    enemies.push({
      tile: [g.tx, g.ty],
      next: [g.nx, g.ny],
      pos: [gp.x, gp.y],
      active: g.stun === 0,
      chasing: g.chasing === 1,
    });
  }
  return {
    w: w,
    h: h,
    walls: walls,
    tick: state.tick,
    tickRate: meta.tickRate,
    timeLeftTicks: state.timeLimitTicks - state.tick,
    timeLimitTicks: state.timeLimitTicks,
    status: state.status,
    endReason: state.endReason,
    player: {
      tile: [pl.tx, pl.ty],
      next: [pl.nx, pl.ny],
      pos: [pp.x, pp.y],
      dir: pl.dir,
      hp: pl.hp,
      maxHp: state.p.player_hp,
      dashReady: pl.dashCd === 0 && state.p.dash_tiles > 0,
      dashTiles: state.p.dash_tiles,
      invuln: pl.invuln,
    },
    enemies: enemies,
    targets: targets,
    goal: { tile: [state.exit.x, state.exit.y], open: state.collected >= state.required },
    collected: state.collected,
    required: state.required,
    events: state.events.slice(),
    props: props,
  };
}

// ---------------------------------------------------------------- hash

export function hashState(state) {
  let h = 0x811c9dc5;
  const mix = function (v) {
    v |= 0;
    for (let i = 0; i < 4; i++) {
      h ^= (v >>> (i * 8)) & 0xff;
      h = Math.imul(h, 0x01000193);
    }
  };
  mix(state.tick);
  mix(state.rng);
  mix(state.status === 'running' ? 0 : state.status === 'won' ? 1 : 2);
  mix(state.collected);
  mix(state.required);
  mix(state.hasRed);
  mix(state.hasBlue);
  const pl = state.player;
  mix(pl.tx); mix(pl.ty); mix(pl.nx); mix(pl.ny);
  mix(pl.prog); mix(pl.dir); mix(pl.hp); mix(pl.invuln); mix(pl.dashCd);
  for (let i = 0; i < state.guards.length; i++) {
    const g = state.guards[i];
    mix(g.tx); mix(g.ty); mix(g.nx); mix(g.ny);
    mix(g.prog); mix(g.dir); mix(g.stun);
  }
  for (let i = 0; i < state.cells.length; i++) mix(state.cells[i].taken);
  for (let i = 0; i < state.keys.length; i++) mix(state.keys[i].taken);
  return (h >>> 0).toString(16).padStart(8, '0');
}

// ---------------------------------------------------------------- self tests

export function selfTests() {
  const base = {
    player_speed: 500,
    dash_tiles: 2,
    dash_cooldown_ticks: 30,
    player_hp: 3,
    invuln_ticks: 10,
    guard_count: 0,
    guard_speed: 100,
    guard_chase_radius: 6,
    guard_stun_ticks: 30,
    time_limit_s: 2,
    treasures_required: 1,
  };
  const results = [];
  const check = function (name, fn) {
    try {
      const d = fn();
      results.push({ name: name, pass: d === true, detail: d === true ? '' : String(d) });
    } catch (err) {
      results.push({ name: name, pass: false, detail: String(err && err.message ? err.message : err) });
    }
  };

  check('collect enough treasures then reach the exit to win', function () {
    const s = init(base, { grid: ['#######', '#S.c.E#', '#######'] }, 1);
    for (let i = 0; i < 60 && s.status === 'running'; i++) step(s, { dir: 2 });
    return s.status === 'won' && s.endReason === 'exit' ? true : 'status=' + s.status + '/' + s.endReason;
  });

  check('the exit does nothing until enough treasures are collected', function () {
    const s = init(base, { grid: ['#########', '#S.E..c.#', '#########'] }, 1);
    for (let i = 0; i < 6; i++) step(s, { dir: 2 });
    return s.status === 'running' ? true : 'status=' + s.status + '/' + s.endReason;
  });

  check('running out of time loses', function () {
    const s = init(base, { grid: ['#########', '#S.c...E#', '#########'] }, 1);
    for (let i = 0; i < 300 && s.status === 'running'; i++) step(s, { dir: 0 });
    return s.status === 'lost' && s.endReason === 'time' ? true : 'status=' + s.status + '/' + s.endReason;
  });

  check('a guarding guard hurts the player on contact', function () {
    const s = init(
      Object.assign({}, base, { guard_count: 1, guard_speed: 0, guard_chase_radius: 10, player_hp: 3 }),
      { grid: ['#######', '#S.D.E#', '#######'] },
      1
    );
    s.guards[0].stun = 0;
    for (let i = 0; i < 6 && s.stats.hits === 0; i++) step(s, { dir: 2 });
    return s.player.hp === 2 ? true : 'hp=' + s.player.hp + ' hits=' + s.stats.hits;
  });

  check('the action button dashes the player and starts its cooldown', function () {
    const s = init(base, { grid: ['#######', '#S...E#', '#######'] }, 1);
    step(s, { dir: 2, dash: true });
    return s.player.tx === 3 && s.player.dashCd === 30
      ? true
      : 'tx=' + s.player.tx + ' cd=' + s.player.dashCd;
  });

  check('a red door blocks until the red key has been picked up', function () {
    const noKey = init(base, { grid: ['#########', '#S.R..E.#', '#########'] }, 1);
    for (let i = 0; i < 40; i++) step(noKey, { dir: 2 });
    const withKey = init(base, { grid: ['#########', '#S.rR..E#', '#########'] }, 1);
    for (let i = 0; i < 40; i++) step(withKey, { dir: 2 });
    if (noKey.player.tx > 2) return 'walked through a locked door: tx=' + noKey.player.tx;
    if (withKey.player.tx < 5) return 'red key did not open the door: tx=' + withKey.player.tx;
    return true;
  });

  check('guards cannot walk through doors', function () {
    const s = init(
      Object.assign({}, base, { guard_count: 1, guard_speed: 200, guard_chase_radius: 12 }),
      { grid: ['#########', '#S.R.D.E#', '#########'] },
      1
    );
    s.guards[0].stun = 0;
    for (let i = 0; i < 100; i++) step(s, { dir: 0 });
    return s.player.hp === 3 ? true : 'a guard leaked through the door, hp=' + s.player.hp;
  });

  check('same seed and inputs give the same hash', function () {
    const lv = { grid: ['#########', '#S..D..E#', '#.##.##.#', '#c.....c#', '#########'] };
    const run = function () {
      const s = init(Object.assign({}, base, { guard_count: 1, time_limit_s: 5 }), lv, 42);
      for (let i = 0; i < 100; i++) step(s, { dir: 1 + (i % 4), dash: i % 13 === 0 });
      return hashState(s);
    };
    const a = run();
    const b = run();
    return a === b ? true : a + ' != ' + b;
  });

  return results;
}
