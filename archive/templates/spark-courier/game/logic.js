// Spark Courier — game rules (the deterministic logic module).
//
// CONTRACT (checked by the generator's self-check, see docs/contracts.md):
//   * No imports, no DOM, no Math.random, no Date.now / performance.now.
//   * All randomness comes from state.rng (seeded in init); integer math only.
//   * Exports: meta, init, step, observe, status, hashState, selfTests.
//   * step(state, action) mutates state and must give the same result for the
//     same (params, level, seed, action sequence) in Node and in the browser.
//
// Units: positions are in milli-tiles (1 tile = 1000). One tick = 1/30 s.

export const meta = {
  id: 'spark-courier',
  contractVersion: 1,
  tickRate: 30,
  actions: { dir: ['none', 'up', 'right', 'down', 'left'], dash: 'boolean' },
};

const UNIT = 1000;
const DX = [0, 0, 1, 0, -1];
const DY = [0, -1, 0, 1, 0];
const OPPOSITE = [0, 3, 4, 1, 2];
const HIT_RANGE = 700; // manhattan distance in milli-tiles that counts as contact

// ---------------------------------------------------------------- random

function rngNext(state) {
  // mulberry32, state.rng is a uint32
  state.rng = (state.rng + 0x6d2b79f5) >>> 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

function rngInt(state, n) {
  return rngNext(state) % n;
}

// ---------------------------------------------------------------- level

function parseLevel(level) {
  const rows = level.grid;
  const h = rows.length;
  const w = rows[0].length;
  const walls = new Array(w * h).fill(0);
  let spawn = null;
  let exit = null;
  const cells = [];
  const droneSpawns = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = rows[y][x];
      if (ch === '#') walls[y * w + x] = 1;
      else if (ch === 'S') spawn = { x, y };
      else if (ch === 'E') exit = { x, y };
      else if (ch === 'c') cells.push({ x, y, taken: 0 });
      else if (ch === 'D') droneSpawns.push({ x, y });
    }
  }
  return { w, h, walls, spawn, exit, cells, droneSpawns };
}

function passable(state, x, y) {
  return x >= 0 && y >= 0 && x < state.w && y < state.h && state.walls[y * state.w + x] === 0;
}

// ---------------------------------------------------------------- init

export function init(params, level, seed) {
  const lv = parseLevel(level);
  const state = {
    tick: 0,
    rng: (seed >>> 0) ^ 0x9e3779b9,
    status: 'running',
    endReason: '',
    w: lv.w,
    h: lv.h,
    walls: lv.walls,
    exit: lv.exit,
    cells: lv.cells,
    collected: 0,
    required: Math.min(params.cells_required, lv.cells.length),
    timeLimitTicks: params.time_limit_s * meta.tickRate,
    p: { ...params },
    player: {
      tx: lv.spawn.x, ty: lv.spawn.y, nx: lv.spawn.x, ny: lv.spawn.y, prog: 0,
      dir: 0, hp: params.player_hp, invuln: 0, dashCd: 0,
    },
    drones: [],
    events: [],
    stats: { hits: 0, dashes: 0 },
    dist: new Array(lv.w * lv.h).fill(-1),
  };
  // pick drone spawns: shuffle spawn list with the seeded rng, take drone_count
  const spawns = lv.droneSpawns.slice();
  for (let i = spawns.length - 1; i > 0; i--) {
    const j = rngInt(state, i + 1);
    const tmp = spawns[i]; spawns[i] = spawns[j]; spawns[j] = tmp;
  }
  const count = Math.min(params.drone_count, spawns.length);
  for (let i = 0; i < count; i++) {
    const s = spawns[i];
    state.drones.push({ tx: s.x, ty: s.y, nx: s.x, ny: s.y, prog: 0, dir: 0, stun: 30 + i * 15, chasing: 0 });
  }
  return state;
}

// ---------------------------------------------------------------- helpers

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
  const { w, h } = state;
  const dist = state.dist;
  dist.fill(-1);
  const start = nearestTile(state.player);
  const queue = new Array(w * h);
  let head = 0;
  let tail = 0;
  dist[start.y * w + start.x] = 0;
  queue[tail++] = start.y * w + start.x;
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

// Advance a mover along its current segment; at each tile arrival ask chooseDir.
function advance(state, e, speed, chooseDir) {
  e.prog += speed;
  let guard = 0;
  while (e.prog >= UNIT && guard++ < 4) {
    e.prog -= UNIT;
    e.tx = e.nx;
    e.ty = e.ny;
    const d = chooseDir(e);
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

// ---------------------------------------------------------------- player

function stepPlayer(state, action) {
  const pl = state.player;
  const p = state.p;
  const want = action && action.dir ? action.dir | 0 : 0;

  if (pl.invuln > 0) pl.invuln--;
  if (pl.dashCd > 0) pl.dashCd--;

  // Dash: snap to the nearest tile, then travel up to dash_tiles in `want`.
  if (action && action.dash && want !== 0 && pl.dashCd === 0 && p.dash_tiles > 0) {
    const from = nearestTile(pl);
    let x = from.x;
    let y = from.y;
    for (let i = 0; i < p.dash_tiles; i++) {
      if (!passable(state, x + DX[want], y + DY[want])) break;
      x += DX[want];
      y += DY[want];
    }
    if (x !== from.x || y !== from.y) {
      pl.tx = x; pl.ty = y; pl.nx = x; pl.ny = y; pl.prog = 0; pl.dir = 0;
      pl.dashCd = p.dash_cooldown_ticks;
      pl.invuln = Math.max(pl.invuln, 8);
      state.stats.dashes++;
      state.events.push('dash');
      return;
    }
  }

  const idle = pl.dir === 0;
  if (idle) {
    if (want !== 0 && passable(state, pl.tx + DX[want], pl.ty + DY[want])) {
      pl.dir = want;
      pl.nx = pl.tx + DX[want];
      pl.ny = pl.ty + DY[want];
      pl.prog = 0;
    } else {
      return;
    }
  } else if (want !== 0 && want === OPPOSITE[pl.dir]) {
    // reversing is allowed mid-segment
    const tx = pl.tx; const ty = pl.ty;
    pl.tx = pl.nx; pl.ty = pl.ny; pl.nx = tx; pl.ny = ty;
    pl.prog = UNIT - pl.prog;
    pl.dir = want;
  }
  advance(state, pl, p.player_speed, () => want);
}

// ---------------------------------------------------------------- drones

function stepDrones(state) {
  const p = state.p;
  const w = state.w;
  for (const d of state.drones) {
    if (d.stun > 0) { d.stun--; continue; }
    advance(state, d, p.drone_speed, (e) => {
      const here = state.dist[e.ty * w + e.tx];
      e.chasing = here !== -1 && here <= p.drone_chase_radius ? 1 : 0;
      if (e.chasing) {
        let best = 0;
        let bestDist = here;
        for (let k = 1; k <= 4; k++) {
          const nx = e.tx + DX[k];
          const ny = e.ty + DY[k];
          if (!passable(state, nx, ny)) continue;
          const v = state.dist[ny * w + nx];
          if (v !== -1 && v < bestDist) { bestDist = v; best = k; }
        }
        return best;
      }
      // patrol: keep going straight most of the time, never reverse unless stuck
      const options = [];
      for (let k = 1; k <= 4; k++) {
        if (k === OPPOSITE[e.dir]) continue;
        if (passable(state, e.tx + DX[k], e.ty + DY[k])) options.push(k);
      }
      if (options.length === 0) return OPPOSITE[e.dir] || 0;
      if (e.dir !== 0 && options.includes(e.dir) && rngInt(state, 4) !== 0) return e.dir;
      return options[rngInt(state, options.length)];
    });
    if (d.dir === 0 && d.prog === 0) {
      // standing still at a tile: start moving next tick by faking an arrival
      d.prog = UNIT;
      d.nx = d.tx; d.ny = d.ty;
    }
  }
}

// ---------------------------------------------------------------- rules

function resolvePickups(state) {
  const t = nearestTile(state.player);
  for (const c of state.cells) {
    if (!c.taken && c.x === t.x && c.y === t.y) {
      c.taken = 1;
      state.collected++;
      state.events.push('cell');
    }
  }
  if (state.collected >= state.required && t.x === state.exit.x && t.y === state.exit.y) {
    state.status = 'won';
    state.endReason = 'exit';
    state.events.push('win');
  }
}

function resolveContacts(state) {
  const pl = state.player;
  if (pl.invuln > 0 || state.status !== 'running') return;
  const pp = posOf(pl);
  for (const d of state.drones) {
    if (d.stun > 0) continue;
    const dp = posOf(d);
    if (Math.abs(dp.x - pp.x) + Math.abs(dp.y - pp.y) < HIT_RANGE) {
      pl.hp--;
      pl.invuln = state.p.invuln_ticks;
      d.stun = state.p.drone_stun_ticks;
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
  stepDrones(state);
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

// Generic observation used by the evaluator's playtest agents. Agents only
// see this, never the internal state shape.
export function observe(state) {
  const pl = state.player;
  return {
    w: state.w,
    h: state.h,
    walls: state.walls,
    tick: state.tick,
    tickRate: meta.tickRate,
    timeLeftTicks: state.timeLimitTicks - state.tick,
    timeLimitTicks: state.timeLimitTicks,
    status: state.status,
    endReason: state.endReason,
    player: {
      tile: [pl.tx, pl.ty],
      next: [pl.nx, pl.ny],
      pos: [posOf(pl).x, posOf(pl).y],
      dir: pl.dir,
      hp: pl.hp,
      maxHp: state.p.player_hp,
      dashReady: pl.dashCd === 0 && state.p.dash_tiles > 0,
      dashTiles: state.p.dash_tiles,
      invuln: pl.invuln,
    },
    enemies: state.drones.map((d) => ({
      tile: [d.tx, d.ty],
      next: [d.nx, d.ny],
      pos: [posOf(d).x, posOf(d).y],
      active: d.stun === 0,
      chasing: d.chasing === 1,
    })),
    targets: state.cells.filter((c) => !c.taken).map((c) => ({ tile: [c.x, c.y], kind: 'cell' })),
    goal: { tile: [state.exit.x, state.exit.y], open: state.collected >= state.required },
    collected: state.collected,
    required: state.required,
    events: state.events.slice(),
  };
}

// FNV-1a over the gameplay-relevant numbers. Same inputs -> same hash.
export function hashState(state) {
  let h = 0x811c9dc5;
  const mix = (v) => {
    v |= 0;
    for (let i = 0; i < 4; i++) {
      h ^= (v >>> (i * 8)) & 0xff;
      h = Math.imul(h, 0x01000193);
    }
  };
  const pl = state.player;
  mix(state.tick); mix(state.rng);
  mix(state.status === 'running' ? 0 : state.status === 'won' ? 1 : 2);
  mix(pl.tx); mix(pl.ty); mix(pl.nx); mix(pl.ny); mix(pl.prog); mix(pl.hp); mix(pl.invuln); mix(pl.dashCd);
  for (const d of state.drones) { mix(d.tx); mix(d.ty); mix(d.nx); mix(d.ny); mix(d.prog); mix(d.stun); }
  for (const c of state.cells) mix(c.taken);
  mix(state.collected);
  return (h >>> 0).toString(16).padStart(8, '0');
}

// Rule-level self tests on tiny isolated levels. Written alongside the rules;
// the evaluator does not trust these, they only gate obviously broken builds.
export function selfTests() {
  const base = {
    player_speed: 500, drone_speed: 100, drone_count: 0, drone_chase_radius: 5,
    player_hp: 2, invuln_ticks: 10, dash_tiles: 2, dash_cooldown_ticks: 30,
    time_limit_s: 2, cells_required: 1, drone_stun_ticks: 10,
  };
  const results = [];
  const check = (name, fn) => {
    try {
      const detail = fn();
      results.push({ name, pass: detail === true, detail: detail === true ? '' : String(detail) });
    } catch (e) {
      results.push({ name, pass: false, detail: String(e && e.message) });
    }
  };
  const corridor = { grid: ['#######', '#S.c.E#', '#######'] };

  check('collecting a cell opens the exit and reaching it wins', () => {
    const s = init(base, corridor, 1);
    for (let i = 0; i < 60 && s.status === 'running'; i++) step(s, { dir: 2 });
    return s.status === 'won' && s.collected === 1 ? true : `status=${s.status} collected=${s.collected}`;
  });
  check('exit stays closed until enough cells are collected', () => {
    const s = init({ ...base, cells_required: 1 }, { grid: ['#######', '#S.E.c#', '#######'] }, 1);
    for (let i = 0; i < 6; i++) step(s, { dir: 2 });
    return s.status === 'running' ? true : `status=${s.status}`;
  });
  check('running out of time loses', () => {
    const s = init(base, corridor, 1);
    for (let i = 0; i < 200 && s.status === 'running'; i++) step(s, { dir: 0 });
    return s.status === 'lost' && s.endReason === 'time' ? true : `status=${s.status}/${s.endReason}`;
  });
  check('touching an active drone costs 1 hp', () => {
    const s = init({ ...base, drone_count: 1, drone_speed: 0 }, { grid: ['#######', '#S.D.E#', '#######'] }, 1);
    s.drones[0].stun = 0;
    for (let i = 0; i < 12 && s.stats.hits === 0; i++) step(s, { dir: 2 });
    return s.player.hp === 1 ? true : `hp=${s.player.hp}`;
  });
  check('dash moves up to dash_tiles and starts the cooldown', () => {
    const s = init(base, corridor, 1);
    step(s, { dir: 2, dash: true });
    return s.player.tx === 3 && s.player.dashCd === 30 ? true : `tx=${s.player.tx} cd=${s.player.dashCd}`;
  });
  check('same seed and inputs give the same hash', () => {
    const lv = { grid: ['#########', '#S..D..E#', '#.##.##.#', '#c.....D#', '#########'] };
    const run = () => {
      const s = init({ ...base, drone_count: 2, time_limit_s: 5 }, lv, 42);
      for (let i = 0; i < 100; i++) step(s, { dir: 1 + (i % 4) });
      return hashState(s);
    };
    const a = run();
    const b = run();
    return a === b ? true : `${a} != ${b}`;
  });
  return results;
}
