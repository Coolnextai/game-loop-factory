// Blast Miner — game rules (deterministic logic module, contract v1).
//
// Contract: no imports, no DOM, no Math.random, no Date/performance, no timers,
// no eval/Function, no network, no globals. All randomness comes from state.rng
// (seeded in init). Integer math only. Positions are milli-tiles (1 tile = 1000),
// 1 tick = 1/30 s. Exports: meta, init, step, observe, status, hashState, selfTests.

export const meta = {
  id: 'blast-miner',
  contractVersion: 1,
  tickRate: 30,
  actions: { dir: ['none', 'up', 'right', 'down', 'left'], dash: 'boolean' },
};

const TICK_RATE = 30;
const UNIT = 1000;
const DX = [0, 0, 1, 0, -1];
const DY = [0, -1, 0, 1, 0];
const OPP = [0, 3, 4, 1, 2];
const HIT_RANGE = 620;   // manhattan contact distance in milli-tiles
const BLAST_LIFE = 9;    // ticks an explosion stays visible
const CONTACT_STUN = 20; // chaser freeze after bumping the player

// ------------------------------------------------------------------ helpers

function num(v, d) {
  return Number.isFinite(v) ? Math.round(v) : d;
}

function rngNext(state) {
  // mulberry32; state.rng is a uint32 kept inside the state
  state.rng = (state.rng + 0x6d2b79f5) >>> 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

function rngInt(state, n) {
  if (n <= 1) return 0;
  return rngNext(state) % n;
}

function passable(state, x, y) {
  if (x < 0 || y < 0 || x >= state.w || y >= state.h) return false;
  const i = y * state.w + x;
  return state.hard[i] === 0 && state.crate[i] === 0;
}

function posOf(e) {
  return {
    x: e.tx * UNIT + (e.nx - e.tx) * e.prog,
    y: e.ty * UNIT + (e.ny - e.ty) * e.prog,
  };
}

function nearestTile(e) {
  if (e.prog >= UNIT / 2) return { x: e.nx, y: e.ny };
  return { x: e.tx, y: e.ty };
}

// --------------------------------------------------------------------- init

export function init(params, level, seed) {
  const rows = level.grid;
  const h = rows.length;
  const w = rows[0].length;
  const n = w * h;
  const hard = new Array(n).fill(0);
  const crate = new Array(n).fill(0);
  const gem = new Array(n).fill(0);
  let spawn = { x: 1, y: 1 };
  let exit = { x: w - 2, y: h - 2 };
  const spawns = [];
  let gemCount = 0;
  for (let y = 0; y < h; y++) {
    const row = rows[y];
    for (let x = 0; x < w; x++) {
      const ch = row.charAt(x);
      const i = y * w + x;
      if (ch === '#') {
        hard[i] = 1;
      } else if (ch === 'S') {
        spawn = { x: x, y: y };
      } else if (ch === 'E') {
        exit = { x: x, y: y };
      } else if (ch === 'c') {
        crate[i] = 1;
        gem[i] = 1;
        gemCount += 1;
      } else if (ch === 'D') {
        spawns.push({ x: x, y: y });
      }
    }
  }

  const P = {
    gems_required: num(params.gems_required, 3),
    player_speed: num(params.player_speed, 150),
    time_limit_s: num(params.time_limit_s, 60),
    fuse_ticks: num(params.fuse_ticks, 40),
    blast_radius: num(params.blast_radius, 2),
    max_bombs: num(params.max_bombs, 2),
    player_hp: num(params.player_hp, 3),
    invuln_ticks: num(params.invuln_ticks, 30),
    enemy_count: num(params.enemy_count, 3),
    enemy_speed: num(params.enemy_speed, 85),
    stun_ticks: num(params.stun_ticks, 90),
  };

  let required = P.gems_required < 0 ? 0 : P.gems_required;
  if (required > gemCount) required = gemCount;

  const state = {
    tick: 0,
    rng: ((seed >>> 0) ^ 0x9e3779b9) >>> 0,
    status: 'running',
    endReason: '',
    w: w,
    h: h,
    hard: hard,
    crate: crate,
    gem: gem,
    exit: exit,
    collected: 0,
    required: required,
    timeLimitTicks: Math.max(1, P.time_limit_s) * TICK_RATE,
    p: P,
    player: {
      tx: spawn.x, ty: spawn.y, nx: spawn.x, ny: spawn.y, prog: 0,
      dir: 0, hp: Math.max(1, P.player_hp), invuln: 0,
    },
    bombs: [],
    blasts: [],
    enemies: [],
    dist: new Array(n).fill(-1),
    queue: new Array(n).fill(0),
    events: [],
    stats: { bombs: 0, hits: 0, crates: 0, gems: 0 },
  };

  // seeded shuffle of the chaser spawns, then take enemy_count of them
  const list = spawns.slice();
  for (let i = list.length - 1; i > 0; i--) {
    const j = rngInt(state, i + 1);
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  const count = Math.min(Math.max(0, P.enemy_count), list.length);
  for (let i = 0; i < count; i++) {
    const s = list[i];
    state.enemies.push({
      tx: s.x, ty: s.y, nx: s.x, ny: s.y, prog: 0, dir: 0,
      stun: 15 + i * 10, chasing: 0,
    });
  }
  return state;
}

// ------------------------------------------------------------------- moving

// Advance a mover along its current segment; on every tile arrival chooseDir
// picks the next direction (0 = stop on that tile).
function advance(state, e, speed, chooseDir) {
  if (e.nx === e.tx && e.ny === e.ty) {
    const d0 = chooseDir(e);
    if (d0 !== 0 && passable(state, e.tx + DX[d0], e.ty + DY[d0])) {
      e.dir = d0;
      e.nx = e.tx + DX[d0];
      e.ny = e.ty + DY[d0];
    } else {
      e.dir = 0;
      e.prog = 0;
      return;
    }
  }
  e.prog += speed;
  let guard = 0;
  while (e.prog >= UNIT && guard < 8) {
    guard += 1;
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
      return;
    }
  }
  if (e.prog >= UNIT) e.prog = UNIT - 1;
}

function movePlayer(state, action) {
  const pl = state.player;
  const want = action && action.dir ? (action.dir | 0) : 0;
  const standing = pl.nx === pl.tx && pl.ny === pl.ty;
  if (standing) {
    if (want === 0) return;
    if (!passable(state, pl.tx + DX[want], pl.ty + DY[want])) return;
    pl.dir = want;
    pl.nx = pl.tx + DX[want];
    pl.ny = pl.ty + DY[want];
    pl.prog = 0;
  } else if (want !== 0 && want === OPP[pl.dir]) {
    // reversing mid segment is allowed
    const tx = pl.tx;
    const ty = pl.ty;
    pl.tx = pl.nx;
    pl.ty = pl.ny;
    pl.nx = tx;
    pl.ny = ty;
    pl.prog = UNIT - pl.prog;
    pl.dir = want;
  }
  advance(state, pl, Math.max(0, state.p.player_speed), function () { return want; });
}

// -------------------------------------------------------------------- bombs

function placeBomb(state) {
  const t = nearestTile(state.player);
  if (state.bombs.length >= Math.max(1, state.p.max_bombs)) return;
  for (let i = 0; i < state.bombs.length; i++) {
    if (state.bombs[i].x === t.x && state.bombs[i].y === t.y) return;
  }
  state.bombs.push({ x: t.x, y: t.y, fuse: Math.max(1, state.p.fuse_ticks) });
  state.stats.bombs += 1;
  state.events.push('bomb');
}

function tickBombs(state) {
  if (state.bombs.length === 0) return;
  const boom = [];
  for (let i = state.bombs.length - 1; i >= 0; i--) {
    const b = state.bombs[i];
    b.fuse -= 1;
    if (b.fuse <= 0) {
      boom.push(b);
      state.bombs.splice(i, 1);
    }
  }
  for (let i = 0; i < boom.length; i++) detonate(state, boom[i]);
}

function blastTiles(state, bomb) {
  const w = state.w;
  const radius = Math.max(1, state.p.blast_radius);
  const tiles = [{ x: bomb.x, y: bomb.y }];
  for (let d = 1; d <= 4; d++) {
    for (let r = 1; r <= radius; r++) {
      const x = bomb.x + DX[d] * r;
      const y = bomb.y + DY[d] * r;
      if (x < 0 || y < 0 || x >= w || y >= state.h) break;
      const i = y * w + x;
      if (state.hard[i] === 1) break;
      tiles.push({ x: x, y: y });
      if (state.crate[i] === 1) break; // the crate eats the rest of the arm
    }
  }
  return tiles;
}

function inTiles(tiles, x, y) {
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i].x === x && tiles[i].y === y) return true;
  }
  return false;
}

function detonate(state, bomb) {
  const tiles = blastTiles(state, bomb);
  const w = state.w;
  for (let i = 0; i < tiles.length; i++) {
    const idx = tiles[i].y * w + tiles[i].x;
    if (state.crate[idx] === 1) {
      state.crate[idx] = 0;
      state.stats.crates += 1;
      state.events.push('crate');
    }
    state.blasts.push({ x: tiles[i].x, y: tiles[i].y, life: BLAST_LIFE });
  }
  state.events.push('boom');
  // chain reaction: other bombs inside the blast light up next tick
  for (let i = 0; i < state.bombs.length; i++) {
    const b = state.bombs[i];
    if (inTiles(tiles, b.x, b.y) && b.fuse > 1) b.fuse = 1;
  }
  // chasers inside the blast are stunned
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    const t = nearestTile(e);
    if (inTiles(tiles, t.x, t.y)) {
      e.stun = Math.max(e.stun, Math.max(1, state.p.stun_ticks));
      state.events.push('stun');
    }
  }
  // and so is the player, if they lingered
  const pt = nearestTile(state.player);
  if (inTiles(tiles, pt.x, pt.y)) hurtPlayer(state);
}

function decayBlasts(state) {
  const list = state.blasts;
  let k = 0;
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    b.life -= 1;
    if (b.life > 0) {
      list[k] = b;
      k += 1;
    }
  }
  list.length = k;
}

// ------------------------------------------------------------------ chasing

function computeDistanceField(state) {
  const w = state.w;
  const dist = state.dist;
  const queue = state.queue;
  dist.fill(-1);
  const start = nearestTile(state.player);
  let head = 0;
  let tail = 0;
  const si = start.y * w + start.x;
  dist[si] = 0;
  queue[tail] = si;
  tail += 1;
  while (head < tail) {
    const idx = queue[head];
    head += 1;
    const x = idx % w;
    const y = (idx - x) / w;
    for (let d = 1; d <= 4; d++) {
      const nx = x + DX[d];
      const ny = y + DY[d];
      if (!passable(state, nx, ny)) continue;
      const ni = ny * w + nx;
      if (dist[ni] !== -1) continue;
      dist[ni] = dist[idx] + 1;
      queue[tail] = ni;
      tail += 1;
    }
  }
}

function stepEnemies(state) {
  const w = state.w;
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (e.stun > 0) {
      e.stun -= 1;
      e.chasing = 0;
      continue;
    }
    advance(state, e, Math.max(0, state.p.enemy_speed), function (m) {
      const here = state.dist[m.ty * w + m.tx];
      m.chasing = here === -1 ? 0 : 1;
      let best = 0;
      let bestD = here === -1 ? 1000000 : here;
      for (let k = 1; k <= 4; k++) {
        const nx = m.tx + DX[k];
        const ny = m.ty + DY[k];
        if (!passable(state, nx, ny)) continue;
        const v = state.dist[ny * w + nx];
        if (v !== -1 && v < bestD) {
          bestD = v;
          best = k;
        }
      }
      if (best !== 0) return best;
      const opts = [];
      for (let k = 1; k <= 4; k++) {
        if (passable(state, m.tx + DX[k], m.ty + DY[k])) opts.push(k);
      }
      if (opts.length === 0) return 0;
      return opts[rngInt(state, opts.length)];
    });
  }
}

// ------------------------------------------------------------------- damage

function hurtPlayer(state) {
  const pl = state.player;
  if (state.status !== 'running') return;
  if (pl.invuln > 0) return;
  pl.hp -= 1;
  pl.invuln = Math.max(0, state.p.invuln_ticks);
  state.stats.hits += 1;
  state.events.push('hit');
  if (pl.hp <= 0) {
    state.status = 'lost';
    state.endReason = 'hp';
    state.events.push('lose');
  }
}

function resolveContacts(state) {
  const pl = state.player;
  if (pl.invuln > 0 || state.status !== 'running') return;
  const pp = posOf(pl);
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (e.stun > 0) continue;
    const ep = posOf(e);
    const d = Math.abs(ep.x - pp.x) + Math.abs(ep.y - pp.y);
    if (d < HIT_RANGE) {
      e.stun = Math.max(e.stun, CONTACT_STUN);
      hurtPlayer(state);
      return;
    }
  }
}

// ------------------------------------------------------------------ scoring

function collectGems(state) {
  const w = state.w;
  const t = nearestTile(state.player);
  const i = t.y * w + t.x;
  if (state.gem[i] === 1 && state.crate[i] === 0) {
    state.gem[i] = 0;
    state.collected += 1;
    state.stats.gems += 1;
    state.events.push('gem');
  }
}

function checkWin(state) {
  if (state.status !== 'running') return;
  if (state.collected < state.required) return;
  const t = nearestTile(state.player);
  if (t.x === state.exit.x && t.y === state.exit.y) {
    state.status = 'won';
    state.endReason = 'exit';
    state.events.push('win');
  }
}

// --------------------------------------------------------------------- tick

export function step(state, action) {
  if (state.status !== 'running') return state;
  state.events.length = 0;
  const pl = state.player;
  if (pl.invuln > 0) pl.invuln -= 1;
  decayBlasts(state);
  if (action && action.dash) placeBomb(state);
  movePlayer(state, action);
  tickBombs(state);
  computeDistanceField(state);
  stepEnemies(state);
  collectGems(state);
  checkWin(state);
  resolveContacts(state);
  state.tick += 1;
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

// ---------------------------------------------------------------- observation

// Walkable neighbour of a crate that is currently easiest to reach.
function approachTile(state, x, y) {
  let bestScore = -1;
  let bx = x;
  let by = y;
  for (let d = 1; d <= 4; d++) {
    const nx = x + DX[d];
    const ny = y + DY[d];
    if (!passable(state, nx, ny)) continue;
    const v = state.dist[ny * state.w + nx];
    const score = v >= 0 ? v * 16 + d : 100000 + d;
    if (bestScore < 0 || score < bestScore) {
      bestScore = score;
      bx = nx;
      by = ny;
    }
  }
  return { x: bx, y: by };
}

export function observe(state) {
  const pl = state.player;
  const w = state.w;
  const h = state.h;
  const walls = new Array(w * h);
  const targets = [];
  const props = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      walls[i] = (state.hard[i] === 1 || state.crate[i] === 1) ? 1 : 0;
      if (state.crate[i] === 1) props.push({ tile: [x, y], kind: 'crate' });
      else if (state.gem[i] === 1) props.push({ tile: [x, y], kind: 'gem' });
    }
  }
  const open = state.collected >= state.required;
  if (open) {
    targets.push({ tile: [state.exit.x, state.exit.y], kind: 'exit' });
  } else {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (state.gem[i] !== 1) continue;
        if (state.crate[i] === 1) {
          const a = approachTile(state, x, y);
          targets.push({ tile: [a.x, a.y], kind: 'crate' });
        } else {
          targets.push({ tile: [x, y], kind: 'gem' });
        }
      }
    }
  }
  for (let i = 0; i < state.bombs.length; i++) {
    props.push({ tile: [state.bombs[i].x, state.bombs[i].y], kind: 'bomb' });
  }
  for (let i = 0; i < state.blasts.length; i++) {
    props.push({ tile: [state.blasts[i].x, state.blasts[i].y], kind: 'blast' });
  }
  const pp = posOf(pl);
  const enemies = [];
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    const ep = posOf(e);
    enemies.push({
      tile: [e.tx, e.ty],
      next: [e.nx, e.ny],
      pos: [ep.x, ep.y],
      active: e.stun <= 0,
      chasing: e.chasing === 1,
    });
  }
  return {
    w: w,
    h: h,
    walls: walls,
    tick: state.tick,
    tickRate: TICK_RATE,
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
      dashReady: state.status === 'running' && state.bombs.length < Math.max(1, state.p.max_bombs),
      dashTiles: 0,
      invuln: pl.invuln,
    },
    enemies: enemies,
    targets: targets,
    goal: { tile: [state.exit.x, state.exit.y], open: open },
    collected: state.collected,
    required: state.required,
    events: state.events.slice(),
    props: props,
  };
}

// --------------------------------------------------------------------- hash

export function hashState(state) {
  let h = 0x811c9dc5;
  const mix = function (v) {
    const x = v | 0;
    h ^= x & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (x >>> 8) & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (x >>> 16) & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (x >>> 24) & 0xff;
    h = Math.imul(h, 0x01000193);
  };
  mix(state.tick);
  mix(state.rng);
  mix(state.status === 'running' ? 0 : state.status === 'won' ? 1 : 2);
  mix(state.endReason === 'exit' ? 1 : state.endReason === 'hp' ? 2 : state.endReason === 'time' ? 3 : 0);
  const pl = state.player;
  mix(pl.tx); mix(pl.ty); mix(pl.nx); mix(pl.ny); mix(pl.prog); mix(pl.dir);
  mix(pl.hp); mix(pl.invuln);
  mix(state.collected);
  mix(state.required);
  const n = state.w * state.h;
  for (let i = 0; i < n; i++) mix(state.crate[i] * 2 + state.gem[i]);
  for (let i = 0; i < state.bombs.length; i++) {
    mix(state.bombs[i].x * 131 + state.bombs[i].y);
    mix(state.bombs[i].fuse);
  }
  for (let i = 0; i < state.blasts.length; i++) {
    mix(state.blasts[i].x * 131 + state.blasts[i].y);
    mix(state.blasts[i].life);
  }
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    mix(e.tx); mix(e.ty); mix(e.nx); mix(e.ny); mix(e.prog); mix(e.dir); mix(e.stun);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

// ---------------------------------------------------------------- self tests

export function selfTests() {
  const results = [];
  const check = function (name, fn) {
    try {
      const d = fn();
      results.push({ name: name, pass: d === true, detail: d === true ? '' : String(d) });
    } catch (err) {
      results.push({ name: name, pass: false, detail: String((err && err.message) || err) });
    }
  };
  const run = function (s, ticks, action) {
    for (let i = 0; i < ticks && s.status === 'running'; i++) step(s, action);
  };
  const base = {
    gems_required: 1, player_speed: 250, time_limit_s: 20, fuse_ticks: 40,
    blast_radius: 1, max_bombs: 1, player_hp: 3, invuln_ticks: 10,
    enemy_count: 0, enemy_speed: 0, stun_ticks: 60,
  };

  check('win path: bomb a gem crate, pick the gem up, reach the exit', function () {
    const lv = { grid: ['############', '#S..c....E.#', '############'] };
    const s = init({ ...base }, lv, 5);
    run(s, 12, { dir: 2 });            // walk right until the crate blocks
    step(s, { dir: 0, dash: true });   // drop the bomb at our feet
    run(s, 12, { dir: 4 });            // step out of the blast
    run(s, 80, { dir: 0 });            // let the fuse burn
    run(s, 200, { dir: 2 });           // grab the gem and go to the exit
    if (s.status !== 'won') return 'status=' + s.status + '/' + s.endReason;
    if (s.collected !== 1) return 'collected=' + s.collected;
    return true;
  });

  check('the exit stays closed until enough gems are collected', function () {
    const lv = { grid: ['#########', '#S.E...c#', '#########'] };
    const s = init({ ...base, gems_required: 1 }, lv, 3);
    run(s, 30, { dir: 2 });
    if (s.status !== 'running') return 'status=' + s.status + '/' + s.endReason;
    return s.collected === 0 ? true : 'collected=' + s.collected;
  });

  check('running out of time loses', function () {
    const lv = { grid: ['#######', '#S...E#', '#######'] };
    const s = init({ ...base, time_limit_s: 1 }, lv, 9);
    run(s, 200, { dir: 0 });
    if (s.status !== 'lost') return 'status=' + s.status;
    return s.endReason === 'time' ? true : 'reason=' + s.endReason;
  });

  check('a chaser costs a hit point on contact', function () {
    const lv = { grid: ['#########', '#S.D...E#', '#########'] };
    const s = init({ ...base, enemy_count: 1, enemy_speed: 0, player_hp: 3, invuln_ticks: 20, time_limit_s: 10 }, lv, 11);
    // clear the spawn grace stun so this test checks the contact rule itself
    s.enemies[0].stun = 0;
    for (let i = 0; i < 60 && s.stats.hits === 0 && s.status === 'running'; i++) step(s, { dir: 2 });
    if (s.stats.hits < 1) return 'hits=' + s.stats.hits;
    return s.player.hp === 2 ? true : 'hp=' + s.player.hp;
  });

  check('standing in your own blast costs a hit point', function () {
    const lv = { grid: ['#######', '#S...E#', '#######'] };
    const s = init({ ...base, fuse_ticks: 20, blast_radius: 1, player_hp: 3, invuln_ticks: 10 }, lv, 13);
    step(s, { dir: 0, dash: true });
    if (s.bombs.length !== 1) return 'bombs=' + s.bombs.length;
    run(s, 60, { dir: 0 });
    if (s.stats.hits < 1) return 'hits=' + s.stats.hits;
    return s.player.hp === 2 ? true : 'hp=' + s.player.hp;
  });

  check('the action button drops a bomb at the player tile', function () {
    const lv = { grid: ['#######', '#S...E#', '#######'] };
    const s = init({ ...base, max_bombs: 1, fuse_ticks: 60 }, lv, 17);
    step(s, { dir: 0 });
    if (s.bombs.length !== 0) return 'bomb without the button';
    step(s, { dir: 2, dash: true });
    if (s.bombs.length !== 1) return 'bombs=' + s.bombs.length;
    const b = s.bombs[0];
    step(s, { dir: 0, dash: true });
    if (s.bombs.length !== 1) return 'max_bombs broken: ' + s.bombs.length;
    return b.x === 1 && b.y === 1 ? true : 'bomb at ' + b.x + ',' + b.y;
  });

  check('signature: a gem crate is solid until blasted, then the gem drops', function () {
    const lv = { grid: ['##########', '#S.c...E.#', '##########'] };
    const s = init({ ...base, player_speed: 250, blast_radius: 1, fuse_ticks: 20, max_bombs: 1 }, lv, 23);
    const w = s.w;
    const at = function (x, y) { return y * w + x; };
    run(s, 12, { dir: 2 });
    if (s.crate[at(3, 1)] !== 1) return 'crate missing';
    if (s.collected !== 0) return 'gem collected through the crate';
    step(s, { dir: 0, dash: true });
    run(s, 12, { dir: 4 });
    run(s, 50, { dir: 0 });
    if (s.crate[at(3, 1)] !== 0) return 'crate survived the blast';
    if (s.gem[at(3, 1)] !== 1) return 'gem disappeared';
    if (s.collected !== 0) return 'gem collected from afar: ' + s.collected;
    run(s, 24, { dir: 2 });
    return s.collected === 1 ? true : 'collected=' + s.collected;
  });

  check('same seed and inputs give the same hash', function () {
    const lv = { grid: ['#########', '#S..D..E#', '#.##.##.#', '#c.....D#', '#########'] };
    const runOnce = function () {
      const s = init({ ...base, enemy_count: 2, time_limit_s: 5 }, lv, 42);
      for (let i = 0; i < 120; i++) step(s, { dir: 1 + (i % 4), dash: i % 17 === 0 });
      return hashState(s);
    };
    const a = runOnce();
    const b = runOnce();
    return a === b ? true : a + ' != ' + b;
  });

  return results;
}
