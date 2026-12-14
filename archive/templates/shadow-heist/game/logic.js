// Shadow Heist — game rules (the deterministic logic module).
//
// CONTRACT (checked by the generator's self-check, see docs/contracts.md):
//   * No imports, no DOM, no Math.random, no Date.now / performance.now.
//   * All randomness comes from state.rng (seeded in init); integer math only.
//   * Exports: meta, init, step, observe, status, hashState, selfTests.
//   * step(state, action) mutates state and must give the same result for the
//     same (params, level, seed, action sequence) in Node and in the browser.
//
// A stealth game: guards walk fixed patrol routes and only see ahead of them
// (a cone that walls block). Shadows hide the player from anything but a
// guard right next to them. A guard that keeps the player in sight long
// enough raises the alarm and hunts them; a guard that touches the player
// catches them: one chance lost, back to the entrance.
//
// Units: positions are in milli-tiles (1 tile = 1000). One tick = 1/30 s.

export const meta = {
  id: 'shadow-heist',
  contractVersion: 1,
  tickRate: 30,
  actions: { dir: ['none', 'up', 'right', 'down', 'left'], dash: 'boolean' },
};

const UNIT = 1000;
const DX = [0, 0, 1, 0, -1];
const DY = [0, -1, 0, 1, 0];
const OPPOSITE = [0, 3, 4, 1, 2];
const CATCH_RANGE = 650;     // manhattan distance in milli-tiles that counts as caught
const RESPAWN_SAFE = 45;     // ticks the player cannot be seen or caught after a respawn
const GUARD_RECOVER = 60;    // ticks a guard stands still after a catch
const SCAN_EVERY = 15;       // a pausing guard turns to look every this many ticks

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
  const shadow = new Array(w * h).fill(0);
  let spawn = null;
  let exit = null;
  const loot = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = rows[y][x];
      if (ch === '#') walls[y * w + x] = 1;
      else if (ch === '~') shadow[y * w + x] = 1;
      else if (ch === 'S') spawn = { x, y };
      else if (ch === 'E') exit = { x, y };
      else if (ch === 'c') loot.push({ x, y, taken: 0 });
    }
  }
  const routes = (level.patrols || []).map((r) => r.map(([x, y]) => ({ x, y })));
  return { w, h, walls, shadow, spawn, exit, loot, routes };
}

function passable(state, x, y) {
  return x >= 0 && y >= 0 && x < state.w && y < state.h && state.walls[y * state.w + x] === 0;
}

function bfsField(state, from) {
  const { w, h } = state;
  const dist = new Array(w * h).fill(-1);
  const queue = new Array(w * h);
  let head = 0;
  let tail = 0;
  dist[from.y * w + from.x] = 0;
  queue[tail++] = from.y * w + from.x;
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
  return dist;
}

// ---------------------------------------------------------------- init

export function init(params, level, seed) {
  const lv = parseLevel(level);
  const state = {
    tick: 0,
    rng: (seed >>> 0) ^ 0x51ed270b,
    status: 'running',
    endReason: '',
    w: lv.w,
    h: lv.h,
    walls: lv.walls,
    shadow: lv.shadow,
    spawn: lv.spawn,
    exit: lv.exit,
    loot: lv.loot,
    collected: 0,
    required: Math.min(params.loot_required, lv.loot.length),
    timeLimitTicks: params.time_limit_s * meta.tickRate,
    p: { ...params },
    player: {
      tx: lv.spawn.x, ty: lv.spawn.y, nx: lv.spawn.x, ny: lv.spawn.y, prog: 0,
      dir: 0, hp: params.player_hp, invuln: 0, dashCd: 0,
    },
    guards: [],
    fields: [],
    events: [],
    stats: { caught: 0, alarms: 0, dashes: 0 },
    dist: new Array(lv.w * lv.h).fill(-1),
  };
  // which routes are walked depends on the seed; so does where on the route
  // each guard starts and how long it lingers at each stop
  const order = lv.routes.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = rngInt(state, i + 1);
    const tmp = order[i]; order[i] = order[j]; order[j] = tmp;
  }
  const count = Math.min(params.guard_count, order.length);
  for (let i = 0; i < count; i++) {
    const route = lv.routes[order[i]];
    const fields = route.map((wp) => bfsField(state, wp));
    state.fields.push(fields);
    const at = rngInt(state, route.length);
    const start = route[at];
    state.guards.push({
      route: order[i], wps: route, field: i, target: (at + 1) % route.length,
      tx: start.x, ty: start.y, nx: start.x, ny: start.y, prog: 0, dir: 0,
      facing: 1 + rngInt(state, 4), pause: rngInt(state, 30), suspicion: 0, alert: 0, chasing: 0, recover: 0,
    });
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
  const field = bfsField(state, nearestTile(state.player));
  for (let i = 0; i < field.length; i++) state.dist[i] = field[i];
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

// Step down a distance field (toward its source).
function downhill(state, field, e) {
  const w = state.w;
  let best = 0;
  let bestDist = field[e.ty * w + e.tx];
  for (let k = 1; k <= 4; k++) {
    const nx = e.tx + DX[k];
    const ny = e.ty + DY[k];
    if (!passable(state, nx, ny)) continue;
    const v = field[ny * w + nx];
    if (v !== -1 && (bestDist === -1 || v < bestDist)) { bestDist = v; best = k; }
  }
  return best;
}

// Integer line of sight between two tile centres (walls block).
function lineOfSight(state, a, b) {
  let x = a.x;
  let y = a.y;
  const dx = Math.abs(b.x - a.x);
  const dy = -Math.abs(b.y - a.y);
  const sx = a.x < b.x ? 1 : -1;
  const sy = a.y < b.y ? 1 : -1;
  let err = dx + dy;
  while (x !== b.x || y !== b.y) {
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
    if ((x !== b.x || y !== b.y) && !passable(state, x, y)) return false;
  }
  return true;
}

// 0 = not seen, 1 = seen, 2 = seen up close (suspicion rises twice as fast).
function sees(state, g) {
  const pl = state.player;
  if (pl.invuln > 0) return 0;
  const gt = nearestTile(g);
  const pt = nearestTile(pl);
  const dx = pt.x - gt.x;
  const dy = pt.y - gt.y;
  if (Math.abs(dx) + Math.abs(dy) <= 1) return 2;
  if (state.shadow[pt.y * state.w + pt.x]) return 0;
  const f = g.facing;
  const ahead = dx * DX[f] + dy * DY[f];
  const side = Math.abs(dx * DY[f] - dy * DX[f]);
  if (ahead < 1 || ahead > state.p.vision_range) return 0;
  if (side * 4 > ahead * state.p.vision_cone) return 0;
  if (!lineOfSight(state, gt, pt)) return 0;
  return ahead <= 2 ? 2 : 1;
}

// ---------------------------------------------------------------- player

function stepPlayer(state, action) {
  const pl = state.player;
  const p = state.p;
  const want = action && action.dir ? action.dir | 0 : 0;

  if (pl.invuln > 0) pl.invuln--;
  if (pl.dashCd > 0) pl.dashCd--;

  // Sprint ("dash" in the contract): snap to the nearest tile, then move up to
  // dash_tiles in `want`. No protection: a sprint into a guard is a sprint into a guard.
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
  } else if (want !== 0 && want === OPPOSITE[pl.dir]) {
    const tx = pl.tx; const ty = pl.ty;
    pl.tx = pl.nx; pl.ty = pl.ny; pl.nx = tx; pl.ny = ty;
    pl.prog = UNIT - pl.prog;
    pl.dir = want;
  }
  advance(state, pl, p.player_speed, () => want);
}

// ---------------------------------------------------------------- guards

function openDirs(state, e) {
  const out = [];
  for (let k = 1; k <= 4; k++) if (passable(state, e.tx + DX[k], e.ty + DY[k])) out.push(k);
  return out;
}

function stepGuards(state) {
  const p = state.p;
  for (const g of state.guards) {
    if (g.recover > 0) { g.recover--; continue; }

    // perception
    const seen = sees(state, g);
    if (seen) g.suspicion = Math.min(p.suspicion_ticks, g.suspicion + seen);
    else if (g.suspicion > 0) g.suspicion--;
    if (seen && g.suspicion >= p.suspicion_ticks) {
      if (g.alert === 0) {
        state.stats.alarms++;
        state.events.push('spotted');
      }
      g.alert = p.alert_ticks;
    } else if (g.alert > 0) {
      g.alert--;
    }
    g.chasing = g.alert > 0 ? 1 : 0;

    // movement
    if (g.chasing) {
      g.pause = 0;
      advance(state, g, p.chase_speed, (e) => downhill(state, state.dist, e));
    } else if (g.pause > 0) {
      g.pause--;
      if (g.pause % SCAN_EVERY === 0) {
        const dirs = openDirs(state, g);
        if (dirs.length) g.facing = dirs[rngInt(state, dirs.length)];
      }
      continue;
    } else {
      const fields = state.fields[g.field];
      advance(state, g, p.guard_speed, (e) => {
        if (fields[g.target][e.ty * state.w + e.tx] === 0) {
          // reached a stop: linger and look around, then head for the next one
          g.target = (g.target + 1) % g.wps.length;
          g.pause = 15 + rngInt(state, 45);
          return 0;
        }
        return downhill(state, fields[g.target], e);
      });
    }
    if (g.dir !== 0) g.facing = g.dir;
    if (g.dir === 0 && g.prog === 0 && g.pause === 0) {
      // standing on a tile with somewhere to go: start moving next tick
      g.prog = UNIT;
      g.nx = g.tx; g.ny = g.ty;
    }
  }
}

// ---------------------------------------------------------------- rules

function resolvePickups(state) {
  const t = nearestTile(state.player);
  for (const c of state.loot) {
    if (!c.taken && c.x === t.x && c.y === t.y) {
      c.taken = 1;
      state.collected++;
      state.events.push('loot');
    }
  }
  if (state.collected >= state.required && t.x === state.exit.x && t.y === state.exit.y) {
    state.status = 'won';
    state.endReason = 'exit';
    state.events.push('win');
  }
}

function resolveCatches(state) {
  const pl = state.player;
  if (pl.invuln > 0 || state.status !== 'running') return;
  const pp = posOf(pl);
  for (const g of state.guards) {
    if (g.recover > 0) continue;
    const gp = posOf(g);
    if (Math.abs(gp.x - pp.x) + Math.abs(gp.y - pp.y) >= CATCH_RANGE) continue;
    pl.hp--;
    state.stats.caught++;
    state.events.push('caught');
    if (pl.hp <= 0) {
      state.status = 'lost';
      state.endReason = 'caught';
      state.events.push('lose');
      return;
    }
    // back to the entrance; the alarm dies down
    pl.tx = state.spawn.x; pl.ty = state.spawn.y; pl.nx = pl.tx; pl.ny = pl.ty; pl.prog = 0; pl.dir = 0;
    pl.invuln = RESPAWN_SAFE;
    for (const o of state.guards) { o.alert = 0; o.chasing = 0; o.suspicion = 0; }
    g.recover = GUARD_RECOVER;
    return;
  }
}

// ---------------------------------------------------------------- API

export function step(state, action) {
  if (state.status !== 'running') return state;
  state.events.length = 0;
  stepPlayer(state, action);
  computeDistanceField(state);
  stepGuards(state);
  resolvePickups(state);
  if (state.status === 'running') resolveCatches(state);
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

// Generic observation used by the evaluator's playtest agents (docs/contracts.md §2).
export function observe(state) {
  const pl = state.player;
  const pt = nearestTile(pl);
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
      hidden: state.shadow[pt.y * state.w + pt.x] === 1,
    },
    enemies: state.guards.map((g) => ({
      tile: [g.tx, g.ty],
      next: [g.nx, g.ny],
      pos: [posOf(g).x, posOf(g).y],
      active: g.recover === 0,
      chasing: g.chasing === 1,
      facing: g.facing,
    })),
    targets: state.loot.filter((c) => !c.taken).map((c) => ({ tile: [c.x, c.y], kind: 'loot' })),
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
  for (const g of state.guards) {
    mix(g.tx); mix(g.ty); mix(g.nx); mix(g.ny); mix(g.prog); mix(g.facing);
    mix(g.pause); mix(g.suspicion); mix(g.alert); mix(g.recover); mix(g.target);
  }
  for (const c of state.loot) mix(c.taken);
  mix(state.collected);
  return (h >>> 0).toString(16).padStart(8, '0');
}

// Rule-level self tests on tiny isolated levels. Written alongside the rules;
// the evaluator does not trust these, they only gate obviously broken builds.
export function selfTests() {
  const base = {
    player_speed: 500, dash_tiles: 2, dash_cooldown_ticks: 30, player_hp: 2,
    guard_count: 0, guard_speed: 100, chase_speed: 100, vision_range: 6, vision_cone: 2,
    suspicion_ticks: 4, alert_ticks: 60, time_limit_s: 2, loot_required: 1,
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
  // a guard parked at the far end of a long hall, looking at the entrance
  const hall = (row) => ({ grid: ['###########', row, '###########'], patrols: [[[8, 1], [8, 1]]] });
  const watcher = (s) => { s.guards[0].pause = 1000; s.guards[0].facing = 4; return s; };

  check('collecting loot opens the exit and reaching it wins', () => {
    const s = init(base, corridor, 1);
    for (let i = 0; i < 60 && s.status === 'running'; i++) step(s, { dir: 2 });
    return s.status === 'won' && s.collected === 1 ? true : `status=${s.status} collected=${s.collected}`;
  });
  check('exit stays closed until enough loot is collected', () => {
    const s = init(base, { grid: ['#######', '#S.E.c#', '#######'] }, 1);
    for (let i = 0; i < 6; i++) step(s, { dir: 2 });
    return s.status === 'running' ? true : `status=${s.status}`;
  });
  check('running out of time loses', () => {
    const s = init(base, corridor, 1);
    for (let i = 0; i < 200 && s.status === 'running'; i++) step(s, { dir: 0 });
    return s.status === 'lost' && s.endReason === 'time' ? true : `status=${s.status}/${s.endReason}`;
  });
  check('a guard that keeps the player in sight raises the alarm', () => {
    const s = watcher(init({ ...base, guard_count: 1, vision_range: 8, time_limit_s: 9 }, hall('#S.......E#'), 1));
    for (let i = 0; i < 8; i++) step(s, { dir: 0 });
    return s.guards[0].chasing === 1 && s.stats.alarms === 1 ? true : `chasing=${s.guards[0].chasing} suspicion=${s.guards[0].suspicion}`;
  });
  check('shadow hides the player from a distant guard', () => {
    const s = watcher(init({ ...base, guard_count: 1, time_limit_s: 9 }, hall('#S~......E#'), 1));
    step(s, { dir: 2 });
    for (let i = 0; i < 30; i++) step(s, { dir: 0 });
    return s.guards[0].suspicion === 0 && s.player.tx === 2 ? true : `suspicion=${s.guards[0].suspicion} x=${s.player.tx}`;
  });
  check('a wall blocks the line of sight', () => {
    const s = init({ ...base, guard_count: 1, time_limit_s: 9 },
      { grid: ['###########', '#S...#..E.#', '#.........#', '###########'], patrols: [[[8, 1], [8, 1]]] }, 1);
    watcher(s);
    for (let i = 0; i < 20; i++) step(s, { dir: 0 });
    return s.guards[0].suspicion === 0 ? true : `suspicion=${s.guards[0].suspicion}`;
  });
  check('being caught costs 1 hp and sends the player back to the entrance', () => {
    const s = watcher(init({ ...base, guard_count: 1, player_hp: 2, time_limit_s: 9 }, hall('#S.......E#'), 1));
    for (let i = 0; i < 120 && s.stats.caught === 0; i++) step(s, { dir: 2 });
    return s.player.hp === 1 && s.player.tx === 1 && s.player.invuln > 0 ? true : `hp=${s.player.hp} x=${s.player.tx}`;
  });
  check('same seed and inputs give the same hash', () => {
    const lv = { grid: ['#########', '#S..~..E#', '#.##.##.#', '#c.....c#', '#########'], patrols: [[[1, 3], [7, 3]], [[7, 1], [4, 1]]] };
    const run = () => {
      const s = init({ ...base, guard_count: 2, time_limit_s: 5 }, lv, 42);
      for (let i = 0; i < 100; i++) step(s, { dir: 1 + (i % 4) });
      return hashState(s);
    };
    const a = run();
    const b = run();
    return a === b ? true : `${a} != ${b}`;
  });
  return results;
}
