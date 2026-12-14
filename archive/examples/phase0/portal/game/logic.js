// 传送门迷宫 / Portal Maze — deterministic rules module for the tuning tool.
//
// Contract: no imports, no DOM, no Math.random, no Date/performance, no timers.
// All randomness comes from state.rng (seeded in init). Gameplay maths are
// integer only. Positions are milli-tiles (1 tile = 1000). One tick = 1/30 s.
//
// Exports: meta, init, step, observe, status, hashState, selfTests.

export const meta = {
  id: 'portal-maze',
  contractVersion: 1,
  tickRate: 30,
  actions: { dir: ['none', 'up', 'right', 'down', 'left'], dash: 'boolean' },
};

const UNIT = 1000;
const DX = [0, 0, 1, 0, -1];
const DY = [0, -1, 0, 1, 0];
const OPPOSITE = [0, 3, 4, 1, 2];
const HIT_RANGE = 700;      // manhattan contact distance (milli-tiles)
const PORTAL_LOCK = 8;      // ticks a portal stays inert after a teleport
const DASH_INVULN = 10;     // free ticks granted by a blink
const PORTAL_PAIRS = { P: 1, p: 1, Q: 2, q: 2, R: 3, r: 3 };

// ------------------------------------------------------------------ random

function rngNext(state) {
  state.rng = (state.rng + 0x6d2b79f5) >>> 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

function rngInt(state, n) {
  return n > 0 ? rngNext(state) % n : 0;
}

// ------------------------------------------------------------------ level

function parseLevel(level) {
  const rows = level.grid;
  const h = rows.length;
  const w = rows[0].length;
  const walls = new Array(w * h).fill(0);
  const portalAt = new Array(w * h).fill(0);
  const portalList = [];
  const pairs = {};
  let spawn = { x: 1, y: 1 };
  let exit = { x: w - 2, y: h - 2 };
  const cells = [];
  const chaserSpawns = [];

  for (let y = 0; y < h; y++) {
    const row = rows[y];
    for (let x = 0; x < w; x++) {
      const ch = row.charAt(x);
      if (ch === '#') { walls[y * w + x] = 1; continue; }
      if (ch === 'S') { spawn = { x, y }; continue; }
      if (ch === 'E') { exit = { x, y }; continue; }
      if (ch === 'c') { cells.push({ x, y, taken: 0 }); continue; }
      if (ch === 'D') { chaserSpawns.push({ x, y }); continue; }
      const pairId = PORTAL_PAIRS[ch];
      if (pairId) {
        const portal = { x, y, pair: pairId, link: null };
        portalList.push(portal);
        if (!pairs[pairId]) pairs[pairId] = [];
        pairs[pairId].push(portal);
      }
      // any other glyph is plain walkable floor
    }
  }

  const live = [];
  for (const key in pairs) {
    const group = pairs[key];
    if (group.length >= 2) {
      group[0].link = group[1];
      group[1].link = group[0];
      live.push(group[0], group[1]);
    }
  }
  for (let i = 0; i < live.length; i++) {
    portalAt[live[i].y * w + live[i].x] = i + 1;
  }
  return { w, h, walls, portalAt, portals: live, spawn, exit, cells, chaserSpawns };
}

// ------------------------------------------------------------------ init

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
    portalAt: lv.portalAt,
    portals: lv.portals,
    exit: lv.exit,
    cells: lv.cells,
    collected: 0,
    required: Math.min(Math.max(0, params.crystals_required | 0), lv.cells.length),
    timeLimitTicks: Math.max(1, (params.time_limit_s | 0) * meta.tickRate),
    p: {
      player_speed: params.player_speed,
      dash_tiles: params.dash_tiles,
      dash_cooldown_ticks: params.dash_cooldown_ticks,
      player_hp: params.player_hp,
      invuln_ticks: params.invuln_ticks,
      chaser_count: params.chaser_count,
      chaser_speed: params.chaser_speed,
      chaser_chase_radius: params.chaser_chase_radius,
      chaser_stun_ticks: params.chaser_stun_ticks,
      time_limit_s: params.time_limit_s,
      crystals_required: params.crystals_required,
    },
    player: {
      tx: lv.spawn.x, ty: lv.spawn.y,
      nx: lv.spawn.x, ny: lv.spawn.y,
      prog: 0, dir: 0,
      hp: params.player_hp, maxHp: params.player_hp,
      invuln: 0, dashCd: 0, portalCd: 0,
    },
    chasers: [],
    events: [],
    stats: { hits: 0, dashes: 0, teleports: 0 },
    dist: new Array(lv.w * lv.h).fill(-1),
  };

  // pick chaser spawns with the seeded prng so runs stay reproducible
  const spawns = lv.chaserSpawns.slice();
  for (let i = spawns.length - 1; i > 0; i--) {
    const j = rngInt(state, i + 1);
    const tmp = spawns[i]; spawns[i] = spawns[j]; spawns[j] = tmp;
  }
  const count = Math.min(Math.max(0, params.chaser_count | 0), spawns.length);
  for (let i = 0; i < count; i++) {
    const s = spawns[i];
    state.chasers.push({
      tx: s.x, ty: s.y, nx: s.x, ny: s.y,
      prog: 0, dir: 0, stun: 0, chasing: 0,
    });
  }
  return state;
}

// ------------------------------------------------------------------ helpers

function posOf(e) {
  return {
    x: e.tx * UNIT + (e.nx - e.tx) * e.prog,
    y: e.ty * UNIT + (e.ny - e.ty) * e.prog,
  };
}

function nearestTile(e) {
  return e.prog * 2 >= UNIT ? { x: e.nx, y: e.ny } : { x: e.tx, y: e.ty };
}

function passable(state, x, y) {
  return x >= 0 && y >= 0 && x < state.w && y < state.h && state.walls[y * state.w + x] === 0;
}

// Advance a mover along its current segment; at every tile arrival chooseDir()
// picks the next segment. onArrive() may return true to freeze the mover there
// (used by the player's portal teleport).
function advance(state, e, speed, chooseDir, onArrive) {
  e.prog += speed;
  let guard = 0;
  while (e.prog >= UNIT && guard++ < 4) {
    e.prog -= UNIT;
    e.tx = e.nx;
    e.ty = e.ny;
    if (onArrive && onArrive(state, e) === true) {
      e.prog = 0;
      e.dir = 0;
      e.nx = e.tx;
      e.ny = e.ty;
      return;
    }
    const d = chooseDir ? chooseDir(e) : 0;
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

// ------------------------------------------------------------------ player

function playerArrive(state, pl) {
  const tag = state.portalAt[pl.ty * state.w + pl.tx];
  if (!tag || pl.portalCd > 0) return false;
  const link = state.portals[tag - 1].link;
  if (!link) return false;
  pl.tx = link.x;
  pl.ty = link.y;
  pl.nx = link.x;
  pl.ny = link.y;
  pl.prog = 0;
  pl.portalCd = PORTAL_LOCK;
  state.stats.teleports++;
  state.events.push('portal');
  return true;
}

function stepPlayer(state, action) {
  const pl = state.player;
  const p = state.p;

  if (pl.invuln > 0) pl.invuln--;
  if (pl.dashCd > 0) pl.dashCd--;
  if (pl.portalCd > 0) pl.portalCd--;

  let want = action && action.dir ? action.dir | 0 : 0;
  if (want < 0 || want > 4) want = 0;

  // Space: blink up to dash_tiles straight ahead, then re-check portals.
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
      pl.tx = x; pl.ty = y;
      pl.nx = x; pl.ny = y;
      pl.prog = 0; pl.dir = 0;
      pl.dashCd = p.dash_cooldown_ticks;
      pl.invuln = Math.max(pl.invuln, DASH_INVULN);
      state.stats.dashes++;
      state.events.push('dash');
      playerArrive(state, pl);
      return;
    }
  }

  const standing = pl.dir === 0 && pl.nx === pl.tx && pl.ny === pl.ty;
  if (standing) {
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
    pl.tx = pl.nx; pl.ty = pl.ny;
    pl.nx = tx; pl.ny = ty;
    pl.prog = UNIT - pl.prog;
    pl.dir = want;
  }

  advance(state, pl, p.player_speed, () => want, playerArrive);
}

// ------------------------------------------------------------------ chasers

// Distance field from the player. Chasers cannot enter portal tiles, so the
// field treats them as walls: a chaser next to a portal has to walk around.
function computeDistanceField(state) {
  const w = state.w;
  const h = state.h;
  const dist = state.dist;
  dist.fill(-1);
  const start = nearestTile(state.player);
  const startIdx = start.y * w + start.x;
  if (state.walls[startIdx]) return;
  dist[startIdx] = 0;
  const queue = new Array(w * h);
  let head = 0;
  let tail = 0;
  queue[tail++] = startIdx;
  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    for (let d = 1; d <= 4; d++) {
      const nx = x + DX[d];
      const ny = y + DY[d];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nidx = ny * w + nx;
      if (state.walls[nidx]) continue;
      if (state.portalAt[nidx]) continue;
      if (dist[nidx] !== -1) continue;
      dist[nidx] = dist[idx] + 1;
      queue[tail++] = nidx;
    }
  }
}

function stepChasers(state) {
  const p = state.p;
  const w = state.w;
  for (const c of state.chasers) {
    if (c.stun > 0) { c.stun--; continue; }
    if (c.dir === 0 && c.prog === 0 && c.nx === c.tx && c.ny === c.ty) {
      // standing still: force a direction choice on this tick
      c.prog = UNIT;
    }
    advance(state, c, p.chaser_speed, (e) => {
      const here = state.dist[e.ty * w + e.tx];
      e.chasing = here !== -1 && here <= p.chaser_chase_radius ? 1 : 0;

      const options = [];
      let best = 0;
      let bestDist = 0x7fffffff;
      for (let k = 1; k <= 4; k++) {
        const nx = e.tx + DX[k];
        const ny = e.ty + DY[k];
        if (!passable(state, nx, ny)) continue;
        const nidx = ny * w + nx;
        if (state.portalAt[nidx]) continue; // chasers never use portals
        options.push(k);
        const v = state.dist[nidx];
        if (v !== -1 && v < bestDist) { bestDist = v; best = k; }
      }
      if (e.chasing && best !== 0) return best;
      if (options.length === 0) return 0;

      // patrol: wander, keep going straight, avoid reversing when possible
      const forward = options.filter((k) => k !== OPPOSITE[e.dir]);
      const pool = forward.length > 0 ? forward : options;
      if (e.dir !== 0 && pool.indexOf(e.dir) !== -1 && rngInt(state, 4) !== 0) return e.dir;
      return pool[rngInt(state, pool.length)];
    });
  }
}

// ------------------------------------------------------------------ rules

function resolvePickups(state) {
  const t = nearestTile(state.player);
  for (const c of state.cells) {
    if (!c.taken && c.x === t.x && c.y === t.y) {
      c.taken = 1;
      state.collected++;
      state.events.push('pickup');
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
  for (const c of state.chasers) {
    if (c.stun > 0) continue;
    const cp = posOf(c);
    if (Math.abs(cp.x - pp.x) + Math.abs(cp.y - pp.y) < HIT_RANGE) {
      pl.hp--;
      pl.invuln = state.p.invuln_ticks;
      c.stun = state.p.chaser_stun_ticks;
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
  stepChasers(state);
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

// ------------------------------------------------------------------ observe

export function observe(state) {
  const pl = state.player;
  const pp = posOf(pl);

  const targets = [];
  if (state.collected >= state.required) {
    targets.push({ tile: [state.exit.x, state.exit.y], kind: 'exit' });
  } else {
    for (const c of state.cells) {
      if (!c.taken) targets.push({ tile: [c.x, c.y], kind: 'crystal' });
    }
  }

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
      pos: [pp.x, pp.y],
      dir: pl.dir,
      hp: pl.hp,
      maxHp: pl.maxHp,
      dashReady: pl.dashCd === 0 && state.p.dash_tiles > 0,
      dashTiles: state.p.dash_tiles,
      invuln: pl.invuln,
    },
    enemies: state.chasers.map((c) => {
      const cp = posOf(c);
      return {
        tile: [c.tx, c.ty],
        next: [c.nx, c.ny],
        pos: [cp.x, cp.y],
        active: c.stun === 0,
        chasing: c.chasing === 1,
      };
    }),
    targets: targets,
    goal: { tile: [state.exit.x, state.exit.y], open: state.collected >= state.required },
    collected: state.collected,
    required: state.required,
    events: state.events.slice(),
    props: state.portals.map((p) => ({ tile: [p.x, p.y], kind: 'portal' })),
  };
}

// ------------------------------------------------------------------ hash

export function hashState(state) {
  let h = 0x811c9dc5;
  const mix = (v) => {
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
  mix(state.timeLimitTicks);
  const pl = state.player;
  mix(pl.tx); mix(pl.ty); mix(pl.nx); mix(pl.ny); mix(pl.prog);
  mix(pl.dir); mix(pl.hp); mix(pl.invuln); mix(pl.dashCd); mix(pl.portalCd);
  for (const c of state.chasers) {
    mix(c.tx); mix(c.ty); mix(c.nx); mix(c.ny); mix(c.prog);
    mix(c.dir); mix(c.stun); mix(c.chasing);
  }
  for (const c of state.cells) mix(c.taken);
  for (const p of state.portals) mix(p.x * 1000 + p.y);
  return (h >>> 0).toString(16).padStart(8, '0');
}

// ------------------------------------------------------------------ tests

export function selfTests() {
  const results = [];
  const check = (name, fn) => {
    try {
      const r = fn();
      results.push({ name, pass: r === true, detail: r === true ? '' : String(r) });
    } catch (err) {
      results.push({ name, pass: false, detail: String(err && err.message ? err.message : err) });
    }
  };

  const base = {
    player_speed: 250,
    dash_tiles: 2,
    dash_cooldown_ticks: 30,
    player_hp: 3,
    invuln_ticks: 10,
    chaser_count: 0,
    chaser_speed: 100,
    chaser_chase_radius: 6,
    chaser_stun_ticks: 10,
    time_limit_s: 3,
    crystals_required: 1,
  };

  check('win path: collect the crystal, then walk onto the open exit', () => {
    const s = init({ ...base }, { grid: ['#######', '#Sc..E#', '#######'] }, 1);
    for (let i = 0; i < 90 && s.status === 'running'; i++) step(s, { dir: 2 });
    return s.status === 'won' && s.endReason === 'exit' && s.collected === 1
      ? true
      : 'status=' + s.status + '/' + s.endReason + ' collected=' + s.collected;
  });

  check('exit stays closed until enough crystals are collected', () => {
    const s = init({ ...base }, { grid: ['#######', '#S.Ec.#', '#######'] }, 1);
    for (let i = 0; i < 20; i++) step(s, { dir: 2 });
    const passedClosed = s.status === 'running' && s.collected === 1;
    for (let i = 0; i < 30 && s.status === 'running'; i++) step(s, { dir: 4 });
    return passedClosed && s.status === 'won'
      ? true
      : 'passed=' + passedClosed + ' status=' + s.status + '/' + s.endReason;
  });

  check('running out of time loses with endReason time', () => {
    const s = init({ ...base, time_limit_s: 1 }, { grid: ['#######', '#S...E#', '#######'] }, 1);
    for (let i = 0; i < 90 && s.status === 'running'; i++) step(s, { dir: 0 });
    return s.status === 'lost' && s.endReason === 'time'
      ? true
      : 'status=' + s.status + '/' + s.endReason;
  });

  check('a chasing enemy that touches the player costs 1 hp', () => {
    const s = init({ ...base, chaser_count: 1 }, { grid: ['#######', '#SD.cE#', '#######'] }, 1);
    if (s.chasers.length !== 1) return 'no chaser spawned';
    s.chasers[0].stun = 0;
    for (let i = 0; i < 40 && s.stats.hits === 0; i++) step(s, { dir: 0 });
    return s.stats.hits >= 1 && s.player.hp < s.player.maxHp
      ? true
      : 'hits=' + s.stats.hits + ' hp=' + s.player.hp;
  });

  check('the action button blinks forward dash_tiles and starts its cooldown', () => {
    const s = init({ ...base }, { grid: ['#######', '#S.c.E#', '#######'] }, 1);
    const before = s.player.tx;
    step(s, { dir: 2, dash: true });
    const moved = s.player.tx - before;
    return moved === base.dash_tiles && s.player.dashCd === base.dash_cooldown_ticks
      ? true
      : 'moved=' + moved + ' cd=' + s.player.dashCd;
  });

  check('portals teleport the player to the paired tile', () => {
    const s = init({ ...base }, { grid: ['#########', '#ScP.p.E#', '#########'] }, 1);
    let teleported = false;
    for (let i = 0; i < 120 && s.status === 'running'; i++) {
      step(s, { dir: 2 });
      if (s.stats.teleports > 0) teleported = true;
    }
    return teleported && s.status === 'won'
      ? true
      : 'teleports=' + s.stats.teleports + ' status=' + s.status + '/' + s.endReason;
  });

  check('chasers never walk onto portal tiles, they go around', () => {
    const s = init({ ...base, chaser_count: 1, chaser_chase_radius: 20, time_limit_s: 4 },
      { grid: ['#########', '#S..P.pD#', '#.......#', '#########'] }, 7);
    if (s.chasers.length !== 1) return 'no chaser spawned';
    s.chasers[0].stun = 0;
    let moved = false;
    for (let i = 0; i < 120 && s.status === 'running'; i++) {
      step(s, { dir: 0 });
      for (const c of s.chasers) {
        if (s.portalAt[c.ty * s.w + c.tx]) return 'chaser stood on a portal at tick ' + s.tick;
        if (c.tx !== 7 || c.ty !== 1) moved = true;
      }
    }
    return moved ? true : 'chaser never moved';
  });

  check('same seed and same inputs give the same hash', () => {
    const lv = { grid: ['#########', '#S..P.pD#', '#.......#', '#c.....E#', '#########'] };
    const run = () => {
      const s = init({ ...base, chaser_count: 1, time_limit_s: 4 }, lv, 42);
      for (let i = 0; i < 90; i++) step(s, { dir: 1 + (i % 4), dash: i % 17 === 0 });
      return hashState(s);
    };
    const a = run();
    const b = run();
    return a === b ? true : a + ' != ' + b;
  });

  return results;
}
