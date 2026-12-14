// 牧羊犬 / Sheepdog — deterministic rules module (contract v1).
//
// The player is a sheepdog: drive sheep into the pen, then reach the exit.
// Wolves hunt sheep and the dog. A sheep standing on a pen tile is penned
// and counted; pen `sheep_required` of them to open the exit.
//
// Contract: no imports, no DOM, no Math.random, no Date/timers, no eval,
// no network, no globalThis. Randomness only from state.rng (uint32, seeded
// in init). Integer math for everything that affects gameplay.
// Units: milli-tiles (1 tile = 1000), 30 ticks per second.

export const meta = {
  id: 'sheepdog-pen',
  contractVersion: 1,
  tickRate: 30,
  actions: { dir: ['none', 'up', 'right', 'down', 'left'], dash: 'boolean' },
};

const UNIT = 1000;
const DX = [0, 0, 1, 0, -1];
const DY = [0, -1, 0, 1, 0];
const OPPOSITE = [0, 3, 4, 1, 2];
const HIT = 700;            // milli-tile manhattan distance that counts as contact
const WOLF_STUN_TICKS = 24; // the wolf is dazed after biting the dog
const WOLF_BITE_CD = 30;    // ticks between two bites on sheep
const PANIC_TICKS = 60;     // a bitten sheep bolts for this long
const DASH_CD = 45;         // ticks between two lunges
const DASH_INVULN = 6;

// ------------------------------------------------------------------ random

function rngNext(state) {
  // mulberry32, state.rng is a uint32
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

// ------------------------------------------------------------------- level

function parseLevel(level) {
  const rows = level.grid;
  const h = rows.length;
  const w = rows[0].length;
  const walls = new Array(w * h).fill(0);
  const pen = new Array(w * h).fill(0);
  let spawn = null;
  let exit = null;
  const sheepSpawns = [];
  const wolfSpawns = [];
  for (let y = 0; y < h; y++) {
    const row = rows[y];
    for (let x = 0; x < w; x++) {
      const ch = row[x];
      const i = y * w + x;
      if (ch === '#') walls[i] = 1;
      else if (ch === 'S') spawn = { x, y };
      else if (ch === 'E') exit = { x, y };
      else if (ch === 'c') sheepSpawns.push({ x, y });
      else if (ch === 'p') pen[i] = 1;
      else if (ch === 'W') wolfSpawns.push({ x, y });
    }
  }
  if (!spawn) spawn = { x: 1, y: 1 };
  if (!exit) exit = { x: spawn.x, y: spawn.y };
  return { w, h, walls, pen, spawn, exit, sheepSpawns, wolfSpawns };
}

function passable(state, x, y) {
  return x >= 0 && y >= 0 && x < state.w && y < state.h && state.walls[y * state.w + x] === 0;
}

function normParams(raw) {
  const p = raw || {};
  const g = (k, d) => (typeof p[k] === 'number' && Number.isFinite(p[k]) ? Math.round(p[k]) : d);
  return {
    sheep_required: g('sheep_required', 3),
    player_speed: g('player_speed', 170),
    time_limit_s: g('time_limit_s', 90),
    sheep_speed: g('sheep_speed', 105),
    flee_radius: g('flee_radius', 6),
    wolf_count: g('wolf_count', 2),
    wolf_speed: g('wolf_speed', 115),
    wolf_chase_radius: g('wolf_chase_radius', 8),
    player_hp: g('player_hp', 3),
    invuln_ticks: g('invuln_ticks', 30),
    dash_tiles: g('dash_tiles', 2),
  };
}

// -------------------------------------------------------------------- init

export function init(params, level, seed) {
  const p = normParams(params);
  const lv = parseLevel(level);
  const w = lv.w;
  const h = lv.h;
  const state = {
    tick: 0,
    rng: (((seed >>> 0) ^ 0x9e3779b9) >>> 0),
    status: 'running',
    endReason: '',
    w,
    h,
    walls: lv.walls,
    pen: lv.pen,
    exit: lv.exit,
    player: {
      tx: lv.spawn.x, ty: lv.spawn.y,
      nx: lv.spawn.x, ny: lv.spawn.y,
      prog: 0, dir: 0,
      hp: p.player_hp, invuln: 0, dashCd: 0,
    },
    sheep: [],
    wolves: [],
    penned: [],
    collected: 0,
    required: Math.min(p.sheep_required, lv.sheepSpawns.length),
    timeLimitTicks: p.time_limit_s * meta.tickRate,
    p,
    events: [],
    distP: new Array(w * h).fill(-1),
    distS: new Array(w * h).fill(-1),
    queue: new Int32Array(w * h),
    stats: { hits: 0, dashes: 0 },
  };
  for (let i = 0; i < lv.sheepSpawns.length; i++) {
    const s = lv.sheepSpawns[i];
    state.sheep.push({ tx: s.x, ty: s.y, nx: s.x, ny: s.y, prog: 0, dir: 0, panic: 0 });
  }
  // wolves: shuffle the spawn list with the seeded rng, take wolf_count
  const spawns = lv.wolfSpawns.slice();
  for (let i = spawns.length - 1; i > 0; i--) {
    const j = rngInt(state, i + 1);
    const tmp = spawns[i];
    spawns[i] = spawns[j];
    spawns[j] = tmp;
  }
  const n = Math.max(0, Math.min(p.wolf_count, spawns.length));
  for (let i = 0; i < n; i++) {
    const s = spawns[i];
    state.wolves.push({
      tx: s.x, ty: s.y, nx: s.x, ny: s.y, prog: 0, dir: 0,
      stun: 20 + i * 10, biteCd: 0, chasing: 0,
    });
  }
  return state;
}

// ----------------------------------------------------------------- helpers

function posOf(e) {
  return {
    x: e.tx * UNIT + (e.nx - e.tx) * e.prog,
    y: e.ty * UNIT + (e.ny - e.ty) * e.prog,
  };
}

function nearestTile(e) {
  return e.prog >= UNIT / 2 ? { x: e.nx, y: e.ny } : { x: e.tx, y: e.ty };
}

function bfs(state, dist, sources) {
  const w = state.w;
  const h = state.h;
  dist.fill(-1);
  const q = state.queue;
  let head = 0;
  let tail = 0;
  for (let i = 0; i < sources.length; i++) {
    const s = sources[i];
    if (s.x < 0 || s.y < 0 || s.x >= w || s.y >= h) continue;
    const idx = s.y * w + s.x;
    if (dist[idx] !== -1) continue;
    dist[idx] = 0;
    q[tail++] = idx;
  }
  while (head < tail) {
    const idx = q[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    for (let d = 1; d <= 4; d++) {
      const nx = x + DX[d];
      const ny = y + DY[d];
      if (!passable(state, nx, ny)) continue;
      const ni = ny * w + nx;
      if (dist[ni] !== -1) continue;
      dist[ni] = dist[idx] + 1;
      q[tail++] = ni;
    }
  }
}

// Advance a mover along its current segment; at every tile arrival chooseDir
// is asked for a new direction (0 = stop).
function advance(state, e, speed, chooseDir) {
  if (speed <= 0) return;
  if (e.dir === 0 && e.prog === 0 && e.nx === e.tx && e.ny === e.ty) e.prog = UNIT;
  e.prog += speed;
  let guard = 0;
  while (e.prog >= UNIT && guard++ < 8) {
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

// Step down a distance field (wolves chasing).
function descend(state, dist, e) {
  const w = state.w;
  let best = 0;
  let bestScore = 1e9;
  for (let k = 1; k <= 4; k++) {
    const nx = e.tx + DX[k];
    const ny = e.ty + DY[k];
    if (!passable(state, nx, ny)) continue;
    const v = dist[ny * w + nx];
    if (v < 0) continue;
    const score = v * 2 + (k === e.dir ? 0 : 1);
    if (score < bestScore) {
      bestScore = score;
      best = k;
    }
  }
  return best;
}

// ------------------------------------------------------------------ player

function stepPlayer(state, action) {
  const pl = state.player;
  const p = state.p;
  let want = action && action.dir ? (action.dir | 0) : 0;
  if (want < 0 || want > 4) want = 0;

  if (pl.invuln > 0) pl.invuln--;
  if (pl.dashCd > 0) pl.dashCd--;

  // action button: lunge up to dash_tiles in the wanted direction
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
      pl.dashCd = DASH_CD;
      pl.invuln = pl.invuln > DASH_INVULN ? pl.invuln : DASH_INVULN;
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
    // reversing is allowed mid-segment
    const tx = pl.tx;
    const ty = pl.ty;
    pl.tx = pl.nx;
    pl.ty = pl.ny;
    pl.nx = tx;
    pl.ny = ty;
    pl.prog = UNIT - pl.prog;
    pl.dir = want;
  }
  advance(state, pl, p.player_speed, () => want);
}

// ------------------------------------------------------------------- sheep

function stepSheep(state) {
  const p = state.p;
  const w = state.w;
  const pt = nearestTile(state.player);
  const fleeR = p.flee_radius;
  for (let i = 0; i < state.sheep.length; i++) {
    const s = state.sheep[i];
    if (s.panic > 0) s.panic--;
    const speed = s.panic > 0 ? ((p.sheep_speed * 3) >> 1) : p.sheep_speed;
    if (speed <= 0) continue;
    advance(state, s, speed, (e) => {
      // panicked sheep bolt in a mostly straight line, ignoring the dog
      if (e.panic > 0) {
        if (e.dir !== 0 && rngInt(state, 3) !== 0 && passable(state, e.tx + DX[e.dir], e.ty + DY[e.dir])) return e.dir;
        const opts = [];
        for (let k = 1; k <= 4; k++) if (passable(state, e.tx + DX[k], e.ty + DY[k])) opts.push(k);
        if (opts.length === 0) return 0;
        return opts[rngInt(state, opts.length)];
      }
      const here = state.distP[e.ty * w + e.tx];
      if (here < 0 || here > fleeR) {
        // calm: wander, keep going straight most of the time
        if (e.dir !== 0 && rngInt(state, 5) !== 0 && passable(state, e.tx + DX[e.dir], e.ty + DY[e.dir])) return e.dir;
        const opts = [];
        for (let k = 1; k <= 4; k++) {
          if (k === OPPOSITE[e.dir]) continue;
          if (passable(state, e.tx + DX[k], e.ty + DY[k])) opts.push(k);
        }
        if (opts.length === 0) return 0;
        return opts[rngInt(state, opts.length)];
      }
      // frightened: run away from the dog (path gradient + straight-away bias)
      const dx = e.tx - pt.x;
      const dy = e.ty - pt.y;
      let bestD = 0;
      let bestV = 0;
      let bestScore = -2147483648;
      let ties = [];
      for (let k = 1; k <= 4; k++) {
        const nx = e.tx + DX[k];
        const ny = e.ty + DY[k];
        if (!passable(state, nx, ny)) continue;
        const dv = state.distP[ny * w + nx];
        const v = dv < 0 ? 999 : dv;
        const dot = dx * DX[k] + dy * DY[k];
        const score = v * 32 + dot * 8 + (k === e.dir ? 1 : 0);
        if (score > bestScore) {
          bestScore = score;
          bestV = v;
          bestD = k;
          ties = [k];
        } else if (score === bestScore) {
          ties.push(k);
        }
      }
      if (bestD === 0) return 0;
      const pick = ties[rngInt(state, ties.length)];
      if (bestV > here) return pick;
      if (bestV === here) return rngInt(state, 4) === 0 ? 0 : pick;
      // walled in: usually freeze, sometimes bolt past the dog
      return rngInt(state, 3) === 0 ? pick : 0;
    });
  }
}

// ------------------------------------------------------------------ wolves

function stepWolves(state) {
  const p = state.p;
  const w = state.w;
  for (let i = 0; i < state.wolves.length; i++) {
    const wl = state.wolves[i];
    if (wl.stun > 0) {
      wl.stun--;
      wl.chasing = 0;
      continue;
    }
    if (wl.biteCd > 0) wl.biteCd--;
    advance(state, wl, p.wolf_speed, (e) => {
      const dp = state.distP[e.ty * w + e.tx];
      if (dp >= 0 && dp <= p.wolf_chase_radius) {
        e.chasing = 1;
        const d = descend(state, state.distP, e);
        if (d !== 0) return d;
      }
      const ds = state.distS[e.ty * w + e.tx];
      if (ds >= 0 && ds <= p.wolf_chase_radius) {
        e.chasing = 0;
        const d = descend(state, state.distS, e);
        if (d !== 0) return d;
      }
      e.chasing = 0;
      // patrol: keep going straight most of the time, never reverse unless stuck
      const opts = [];
      for (let k = 1; k <= 4; k++) {
        if (k === OPPOSITE[e.dir]) continue;
        if (passable(state, e.tx + DX[k], e.ty + DY[k])) opts.push(k);
      }
      if (opts.length === 0) return e.dir !== 0 ? OPPOSITE[e.dir] : 0;
      if (e.dir !== 0 && opts.indexOf(e.dir) >= 0 && rngInt(state, 4) !== 0) return e.dir;
      return opts[rngInt(state, opts.length)];
    });
  }
}

// ------------------------------------------------------------------- rules

function resolvePen(state) {
  const w = state.w;
  for (let i = state.sheep.length - 1; i >= 0; i--) {
    const t = nearestTile(state.sheep[i]);
    if (state.pen[t.y * w + t.x] === 1) {
      state.sheep.splice(i, 1);
      state.penned.push({ x: t.x, y: t.y });
      state.collected++;
      state.events.push('pen');
    }
  }
}

function resolveContacts(state) {
  const pl = state.player;
  const pp = posOf(pl);
  // wolves bite the dog
  if (pl.invuln === 0) {
    for (let i = 0; i < state.wolves.length; i++) {
      const wl = state.wolves[i];
      if (wl.stun > 0) continue;
      const wp = posOf(wl);
      if (Math.abs(wp.x - pp.x) + Math.abs(wp.y - pp.y) < HIT) {
        pl.hp--;
        pl.invuln = state.p.invuln_ticks;
        wl.stun = WOLF_STUN_TICKS;
        wl.chasing = 0;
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
  if (state.status !== 'running') return;
  // wolves bite sheep -> the sheep panics and bolts
  for (let i = 0; i < state.wolves.length; i++) {
    const wl = state.wolves[i];
    if (wl.stun > 0 || wl.biteCd > 0) continue;
    const wp = posOf(wl);
    for (let j = 0; j < state.sheep.length; j++) {
      const s = state.sheep[j];
      const sp = posOf(s);
      if (Math.abs(sp.x - wp.x) + Math.abs(sp.y - wp.y) < HIT) {
        s.panic = PANIC_TICKS;
        wl.biteCd = WOLF_BITE_CD;
        state.events.push('baa');
        break;
      }
    }
  }
}

function resolveExit(state) {
  if (state.status !== 'running') return;
  if (state.collected < state.required) return;
  const t = nearestTile(state.player);
  if (t.x === state.exit.x && t.y === state.exit.y) {
    state.status = 'won';
    state.endReason = 'exit';
    state.events.push('win');
  }
}

// -------------------------------------------------------------------- step

export function step(state, action) {
  if (state.status !== 'running') return state;
  state.events.length = 0;

  stepPlayer(state, action);

  // two breadth-first distance fields per tick: from the dog, from all sheep
  bfs(state, state.distP, [nearestTile(state.player)]);
  const sources = [];
  for (let i = 0; i < state.sheep.length; i++) sources.push(nearestTile(state.sheep[i]));
  bfs(state, state.distS, sources);

  stepSheep(state);
  stepWolves(state);
  resolvePen(state);
  resolveContacts(state);
  resolveExit(state);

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
  const pp = posOf(pl);
  const targets = [];
  for (let i = 0; i < state.sheep.length; i++) {
    const s = state.sheep[i];
    const t = nearestTile(s);
    targets.push({ tile: [t.x, t.y], kind: s.panic > 0 ? 'panicked' : 'sheep' });
  }
  const props = [];
  const w = state.w;
  for (let i = 0; i < state.pen.length; i++) {
    if (state.pen[i] === 1) {
      const x = i % w;
      props.push({ tile: [x, (i - x) / w], kind: 'pen' });
    }
  }
  for (let i = 0; i < state.penned.length; i++) {
    props.push({ tile: [state.penned[i].x, state.penned[i].y], kind: 'penned' });
  }
  const enemies = [];
  for (let i = 0; i < state.wolves.length; i++) {
    const wl = state.wolves[i];
    const wp = posOf(wl);
    enemies.push({
      tile: [wl.tx, wl.ty],
      next: [wl.nx, wl.ny],
      pos: [wp.x, wp.y],
      active: wl.stun === 0,
      chasing: wl.chasing === 1,
    });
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
      maxHp: state.p.player_hp,
      dashReady: pl.dashCd === 0 && state.p.dash_tiles > 0,
      dashTiles: state.p.dash_tiles,
      invuln: pl.invuln,
    },
    enemies,
    targets,
    goal: { tile: [state.exit.x, state.exit.y], open: state.collected >= state.required },
    collected: state.collected,
    required: state.required,
    events: state.events.slice(),
    props,
  };
}

// --------------------------------------------------------------- hashState

export function hashState(state) {
  let h = 0x811c9dc5;
  const mix = (v) => {
    v = v | 0;
    for (let i = 0; i < 4; i++) {
      h ^= (v >>> (i * 8)) & 0xff;
      h = Math.imul(h, 0x01000193);
    }
  };
  mix(state.tick);
  mix(state.rng);
  mix(state.status === 'running' ? 0 : state.status === 'won' ? 1 : 2);
  mix(state.endReason === 'exit' ? 1 : state.endReason === 'time' ? 2 : state.endReason === 'hp' ? 3 : 0);
  mix(state.collected);
  mix(state.required);
  const pl = state.player;
  mix(pl.tx); mix(pl.ty); mix(pl.nx); mix(pl.ny);
  mix(pl.prog); mix(pl.dir); mix(pl.hp); mix(pl.invuln); mix(pl.dashCd);
  mix(state.sheep.length);
  for (let i = 0; i < state.sheep.length; i++) {
    const s = state.sheep[i];
    mix(s.tx); mix(s.ty); mix(s.nx); mix(s.ny); mix(s.prog); mix(s.dir); mix(s.panic);
  }
  mix(state.wolves.length);
  for (let i = 0; i < state.wolves.length; i++) {
    const wl = state.wolves[i];
    mix(wl.tx); mix(wl.ty); mix(wl.nx); mix(wl.ny);
    mix(wl.prog); mix(wl.dir); mix(wl.stun); mix(wl.biteCd); mix(wl.chasing);
  }
  mix(state.penned.length);
  return (h >>> 0).toString(16).padStart(8, '0');
}

// --------------------------------------------------------------- selfTests

export function selfTests() {
  const base = {
    sheep_required: 1,
    player_speed: 60,
    time_limit_s: 10,
    sheep_speed: 60,
    flee_radius: 6,
    wolf_count: 0,
    wolf_speed: 120,
    wolf_chase_radius: 8,
    player_hp: 3,
    invuln_ticks: 20,
    dash_tiles: 2,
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

  check('penning enough sheep opens the exit and reaching it wins', () => {
    const lv = { grid: ['#########', '#Sc..p.E#', '#########'] };
    const s = init(base, lv, 7);
    for (let i = 0; i < 400 && s.status === 'running'; i++) step(s, { dir: 2 });
    return s.status === 'won' && s.endReason === 'exit' && s.collected === 1
      ? true
      : 'status=' + s.status + '/' + s.endReason + ' collected=' + s.collected;
  });

  check('the exit stays closed until enough sheep are penned', () => {
    const lv = { grid: ['#########', '#S....cE#', '#########'] };
    const s = init(Object.assign({}, base, { player_speed: 300 }), lv, 3);
    for (let i = 0; i < 60; i++) step(s, { dir: 2 });
    return s.status === 'running' && s.player.tx === 7 && s.collected === 0
      ? true
      : 'status=' + s.status + ' tx=' + s.player.tx + ' collected=' + s.collected;
  });

  check('running out of time loses', () => {
    const lv = { grid: ['#########', '#S..c..E#', '#########'] };
    const s = init(Object.assign({}, base, { time_limit_s: 1 }), lv, 1);
    for (let i = 0; i < 90 && s.status === 'running'; i++) step(s, { dir: 0 });
    return s.status === 'lost' && s.endReason === 'time'
      ? true
      : 'status=' + s.status + '/' + s.endReason;
  });

  check('a wolf bite costs one hp', () => {
    const lv = { grid: ['#########', '#S.W..cE#', '#########'] };
    const s = init(Object.assign({}, base, { wolf_count: 1, wolf_speed: 200, player_hp: 3 }), lv, 5);
    for (let i = 0; i < 150 && s.stats.hits === 0; i++) step(s, { dir: 0 });
    return s.stats.hits >= 1 && s.player.hp === 2
      ? true
      : 'hits=' + s.stats.hits + ' hp=' + s.player.hp;
  });

  check('the dash button moves the player and starts its cooldown', () => {
    const lv = { grid: ['#########', '#S.....E#', '#########'] };
    const s = init(Object.assign({}, base, { player_speed: 100, dash_tiles: 2 }), lv, 9);
    step(s, { dir: 2, dash: true });
    const o = observe(s);
    return s.player.tx === 3 && s.player.ty === 1 && o.player.dashReady === false && o.player.dashTiles === 2
      ? true
      : 'tx=' + s.player.tx + ' ready=' + o.player.dashReady + ' tiles=' + o.player.dashTiles;
  });

  check('sheep flee the dog and a sheep driven into the pen counts', () => {
    const lv = { grid: ['##########', '#S..c..pE#', '##########'] };
    const s = init(base, lv, 11);
    const startX = s.sheep[0].tx;
    for (let i = 0; i < 30; i++) step(s, { dir: 2 });
    const fled = s.sheep.length > 0 ? s.sheep[0].tx > startX : true;
    for (let i = 0; i < 400 && s.collected === 0; i++) step(s, { dir: 2 });
    return fled && s.collected === 1 && s.sheep.length === 0
      ? true
      : 'fled=' + fled + ' collected=' + s.collected + ' sheep=' + s.sheep.length;
  });

  check('same seed and inputs give the same hash', () => {
    const lv = {
      grid: [
        '###########',
        '#S..c.W..E#',
        '#..#..#...#',
        '#c...W...c#',
        '###########',
      ],
    };
    const run = () => {
      const s = init(Object.assign({}, base, { wolf_count: 2, time_limit_s: 5 }), lv, 42);
      for (let i = 0; i < 120; i++) step(s, { dir: 1 + (i % 4), dash: i % 17 === 0 });
      return hashState(s);
    };
    const a = run();
    const b = run();
    return a === b ? true : a + ' != ' + b;
  });

  return results;
}
