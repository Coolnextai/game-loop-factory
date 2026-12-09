// Crumble Rush - 塌陷地板 (collapsing floor) rules module. Deterministic.
//
// CONTRACT: no imports, no DOM, no Math.random, no Date/performance, no timers,
// no eval/Function, no network, no process/window/document/globalThis.
// The only randomness is state.rng (uint32, seeded in init). Integer math for
// everything that affects gameplay.
// Exports: meta, init, step, observe, status, hashState, selfTests.
// Units: milli-tiles, 1 tile = 1000. Tick rate = 30.

export const meta = {
  id: 'crumble-rush',
  contractVersion: 1,
  tickRate: 30,
  actions: { dir: ['none', 'up', 'right', 'down', 'left'], dash: 'boolean' },
};

const UNIT = 1000;
const DX = [0, 0, 1, 0, -1];
const DY = [0, -1, 0, 1, 0];
const OPPOSITE = [0, 3, 4, 1, 2];
const FALL_GRACE = 20;

function num(v, d) {
  return typeof v === 'number' && isFinite(v) ? Math.round(v) : d;
}

// mulberry32, state.rng is a uint32
function rngNext(state) {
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

// ------------------------------------------------------------------ level

function parseLevel(level) {
  const rows = level.grid;
  const h = rows.length;
  const w = rows[0].length;
  const n = w * h;
  const solidWall = new Array(n).fill(0);
  const fixed = new Array(n).fill(0);
  const stone = new Array(n).fill(0);
  const coins = [];
  let spawn = { x: 1, y: 1 };
  let exit = { x: 1, y: 1 };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = rows[y][x];
      const i = y * w + x;
      if (ch === '#') { solidWall[i] = 1; fixed[i] = 1; }
      else if (ch === 'S') { spawn = { x: x, y: y }; }
      else if (ch === 'E') { exit = { x: x, y: y }; fixed[i] = 1; }
      else if (ch === 'c') { coins.push({ x: x, y: y, taken: 0 }); fixed[i] = 1; }
      else if (ch === '=') { fixed[i] = 1; stone[i] = 1; }
    }
  }
  return { w: w, h: h, solidWall: solidWall, fixed: fixed, stone: stone, coins: coins, spawn: spawn, exit: exit };
}

function passable(state, x, y) {
  if (x < 0 || y < 0 || x >= state.w || y >= state.h) return false;
  const i = y * state.w + x;
  return state.solidWall[i] === 0 && state.pit[i] === 0;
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

// ------------------------------------------------------------------ init

export function init(params, level, seed) {
  const P = params || {};
  const lv = parseLevel(level);
  const w = lv.w;
  const h = lv.h;
  const hp = Math.max(1, num(P.player_hp, 3));
  const state = {
    tick: 0,
    rng: ((seed >>> 0) ^ 0x9e3779b9) >>> 0,
    status: 'running',
    endReason: '',
    w: w,
    h: h,
    solidWall: lv.solidWall,
    fixed: lv.fixed,
    stone: lv.stone,
    pit: new Array(w * h).fill(0),
    crack: new Array(w * h).fill(0),
    coins: lv.coins,
    exit: lv.exit,
    collected: 0,
    required: Math.max(0, Math.min(num(P.coins_required, 6), lv.coins.length)),
    timeLimitTicks: Math.max(1, num(P.time_limit_s, 60)) * meta.tickRate,
    p: {
      player_speed: Math.max(10, num(P.player_speed, 120)),
      dash_tiles: Math.max(0, num(P.dash_tiles, 2)),
      dash_cooldown_ticks: Math.max(0, num(P.dash_cooldown_ticks, 60)),
      player_hp: hp,
      collapse_ticks: Math.max(1, num(P.collapse_ticks, 45)),
    },
    player: {
      tx: lv.spawn.x, ty: lv.spawn.y, nx: lv.spawn.x, ny: lv.spawn.y, prog: 0,
      dir: 0, hp: hp, invuln: 0, dashCd: 0,
    },
    events: [],
    stats: { falls: 0, dashes: 0 },
  };
  crackTile(state, lv.spawn.x, lv.spawn.y);
  return state;
}

// ------------------------------------------------------------------ floor

function crackTile(state, x, y) {
  const i = y * state.w + x;
  if (state.fixed[i]) return;
  if (state.pit[i]) return;
  if (state.crack[i] > 0) return;
  state.crack[i] = state.p.collapse_ticks;
}

function tickCollapse(state) {
  const crack = state.crack;
  const pit = state.pit;
  for (let i = 0; i < crack.length; i++) {
    if (crack[i] > 0) {
      crack[i]--;
      if (crack[i] === 0) {
        pit[i] = 1;
        state.events.push('collapse');
      }
    }
  }
}

// ------------------------------------------------------------------ player

function advancePlayer(state, pl, speed, want) {
  pl.prog += speed;
  let guard = 0;
  while (pl.prog >= UNIT && guard++ < 4) {
    pl.prog -= UNIT;
    pl.tx = pl.nx;
    pl.ty = pl.ny;
    crackTile(state, pl.tx, pl.ty);
    if (want !== 0 && passable(state, pl.tx + DX[want], pl.ty + DY[want])) {
      pl.dir = want;
      pl.nx = pl.tx + DX[want];
      pl.ny = pl.ty + DY[want];
    } else {
      pl.dir = 0;
      pl.nx = pl.tx;
      pl.ny = pl.ty;
      pl.prog = 0;
    }
  }
}

function stepPlayer(state, action) {
  const pl = state.player;
  const p = state.p;
  const want = action && action.dir ? (action.dir | 0) : 0;

  if (pl.invuln > 0) pl.invuln--;
  if (pl.dashCd > 0) pl.dashCd--;

  // Space: dash. Skips over tiles WITHOUT cracking them.
  if (action && action.dash && pl.dashCd === 0 && p.dash_tiles > 0) {
    const d0 = want !== 0 ? want : pl.dir;
    if (d0 !== 0) {
      const start = nearestTile(pl);
      let x = start.x;
      let y = start.y;
      let moved = 0;
      for (let i = 0; i < p.dash_tiles; i++) {
        const tx = x + DX[d0];
        const ty = y + DY[d0];
        if (!passable(state, tx, ty)) break;
        x = tx;
        y = ty;
        moved++;
      }
      if (moved > 0) {
        pl.tx = x; pl.ty = y; pl.nx = x; pl.ny = y; pl.prog = 0; pl.dir = 0;
        pl.dashCd = p.dash_cooldown_ticks;
        state.stats.dashes++;
        state.events.push('dash');
        return;
      }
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
    const tx = pl.tx;
    const ty = pl.ty;
    pl.tx = pl.nx;
    pl.ty = pl.ny;
    pl.nx = tx;
    pl.ny = ty;
    pl.prog = UNIT - pl.prog;
    pl.dir = want;
  }
  advancePlayer(state, pl, p.player_speed, want);
}

// Nearest intact tile, preferring ones that are not already cracking.
function findSafeTile(state, from) {
  const w = state.w;
  const h = state.h;
  const n = w * h;
  const seen = new Array(n).fill(0);
  const startIdx = from.y * w + from.x;
  seen[startIdx] = 1;
  let frontier = [startIdx];
  while (frontier.length > 0) {
    const cand = [];
    const next = [];
    for (let k = 0; k < frontier.length; k++) {
      const idx = frontier[k];
      const x = idx % w;
      const y = (idx - x) / w;
      for (let d = 1; d <= 4; d++) {
        const nx = x + DX[d];
        const ny = y + DY[d];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const ni = ny * w + nx;
        if (seen[ni]) continue;
        if (state.solidWall[ni] || state.pit[ni]) continue;
        seen[ni] = 1;
        cand.push(ni);
        next.push(ni);
      }
    }
    if (cand.length > 0) {
      const safe = [];
      for (let i = 0; i < cand.length; i++) if (state.crack[cand[i]] === 0) safe.push(cand[i]);
      const pool = safe.length > 0 ? safe : cand;
      const pick = pool[rngInt(state, pool.length)];
      return { x: pick % w, y: (pick - (pick % w)) / w };
    }
    frontier = next;
  }
  return null;
}

function checkFall(state) {
  const pl = state.player;
  const t = nearestTile(pl);
  const idx = t.y * state.w + t.x;
  if (state.pit[idx] !== 1) return;
  if (pl.invuln > 0) return;
  pl.hp--;
  pl.invuln = FALL_GRACE;
  state.stats.falls++;
  state.events.push('fall');
  if (pl.hp <= 0) {
    state.status = 'lost';
    state.endReason = 'fell';
    state.events.push('lose');
    return;
  }
  const dest = findSafeTile(state, t);
  if (!dest) {
    state.status = 'lost';
    state.endReason = 'fell';
    state.events.push('lose');
    return;
  }
  pl.tx = dest.x; pl.ty = dest.y; pl.nx = dest.x; pl.ny = dest.y; pl.prog = 0; pl.dir = 0;
  crackTile(state, dest.x, dest.y);
}

// ------------------------------------------------------------------ rules

function resolvePickups(state) {
  const pl = state.player;
  const t = nearestTile(pl);
  for (let i = 0; i < state.coins.length; i++) {
    const c = state.coins[i];
    if (!c.taken && c.x === t.x && c.y === t.y) {
      c.taken = 1;
      state.collected++;
      state.events.push('coin');
    }
  }
  if (state.collected >= state.required && t.x === state.exit.x && t.y === state.exit.y) {
    state.status = 'won';
    state.endReason = 'exit';
    state.events.push('win');
  }
}

function floodFrom(state, sx, sy) {
  const w = state.w;
  const seen = new Array(w * state.h).fill(0);
  const start = sy * w + sx;
  seen[start] = 1;
  const queue = [start];
  let head = 0;
  while (head < queue.length) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    for (let d = 1; d <= 4; d++) {
      const nx = x + DX[d];
      const ny = y + DY[d];
      if (!passable(state, nx, ny)) continue;
      const ni = ny * w + nx;
      if (seen[ni]) continue;
      seen[ni] = 1;
      queue.push(ni);
    }
  }
  return seen;
}

function lose(state, reason) {
  state.status = 'lost';
  state.endReason = reason;
  state.events.push('lose');
}

function checkTrapped(state) {
  const pl = state.player;
  const t = nearestTile(pl);
  const reach = floodFrom(state, t.x, t.y);
  const w = state.w;
  if (!reach[state.exit.y * w + state.exit.x]) {
    lose(state, 'trapped');
    return;
  }
  if (state.collected < state.required) {
    let ok = false;
    for (let i = 0; i < state.coins.length; i++) {
      const c = state.coins[i];
      if (!c.taken && reach[c.y * w + c.x]) { ok = true; break; }
    }
    if (!ok) lose(state, 'trapped');
  }
}

// ------------------------------------------------------------------ step

export function step(state, action) {
  if (state.status !== 'running') return state;
  state.events.length = 0;
  tickCollapse(state);
  stepPlayer(state, action);
  checkFall(state);
  if (state.status === 'running') resolvePickups(state);
  if (state.status === 'running') checkTrapped(state);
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
  const w = state.w;
  const h = state.h;
  const n = w * h;
  const walls = new Array(n);
  const props = [];
  for (let i = 0; i < n; i++) {
    const x = i % w;
    const y = (i - x) / w;
    walls[i] = (state.solidWall[i] === 1 || state.pit[i] === 1) ? 1 : 0;
    if (state.pit[i] === 1) props.push({ tile: [x, y], kind: 'pit' });
    else if (state.crack[i] > 0) props.push({ tile: [x, y], kind: 'crack' });
    else if (state.stone[i] === 1) props.push({ tile: [x, y], kind: 'stone' });
  }
  const targets = [];
  if (state.collected >= state.required) {
    targets.push({ tile: [state.exit.x, state.exit.y], kind: 'exit' });
  } else {
    for (let i = 0; i < state.coins.length; i++) {
      const c = state.coins[i];
      if (!c.taken) targets.push({ tile: [c.x, c.y], kind: 'coin' });
    }
  }
  const pp = posOf(pl);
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
    enemies: [],
    targets: targets,
    goal: { tile: [state.exit.x, state.exit.y], open: state.collected >= state.required },
    collected: state.collected,
    required: state.required,
    events: state.events.slice(),
    props: props,
  };
}

// ------------------------------------------------------------------ hash

export function hashState(state) {
  let h = 0x811c9dc5;
  const mix = (v) => {
    v = v | 0;
    for (let i = 0; i < 4; i++) {
      h ^= (v >>> (i * 8)) & 0xff;
      h = Math.imul(h, 0x01000193);
    }
  };
  const pl = state.player;
  mix(state.tick);
  mix(state.rng);
  mix(state.status === 'running' ? 0 : (state.status === 'won' ? 1 : 2));
  mix(state.collected);
  mix(state.required);
  mix(pl.tx); mix(pl.ty); mix(pl.nx); mix(pl.ny);
  mix(pl.prog); mix(pl.dir); mix(pl.hp); mix(pl.invuln); mix(pl.dashCd);
  let acc = 0;
  for (let i = 0; i < state.pit.length; i++) {
    acc = (Math.imul(acc, 131) + state.pit[i] * 7 + state.crack[i]) | 0;
  }
  mix(acc);
  let cacc = 0;
  for (let i = 0; i < state.coins.length; i++) {
    cacc = (cacc * 2 + state.coins[i].taken) | 0;
  }
  mix(cacc);
  return (h >>> 0).toString(16).padStart(8, '0');
}

// ------------------------------------------------------------------ tests

export function selfTests() {
  const base = {
    player_speed: 125,
    dash_tiles: 2,
    dash_cooldown_ticks: 30,
    player_hp: 3,
    collapse_ticks: 60,
    time_limit_s: 10,
    coins_required: 1,
  };
  const out = [];
  const check = (name, fn) => {
    try {
      const r = fn();
      if (r === true) out.push({ name: name, pass: true, detail: '' });
      else out.push({ name: name, pass: false, detail: String(r) });
    } catch (e) {
      out.push({ name: name, pass: false, detail: String(e && e.message ? e.message : e) });
    }
  };

  check('collect a coin then reach the exit wins', () => {
    const s = init(base, { grid: ['#########', '#S..c..E#', '#########'] }, 7);
    for (let i = 0; i < 300 && s.status === 'running'; i++) step(s, { dir: 2, dash: false });
    return (s.status === 'won' && s.endReason === 'exit') ? true : ('status=' + s.status + '/' + s.endReason);
  });

  check('exit is closed until enough coins are collected', () => {
    const s = init(base, { grid: ['#########', '#S.E..c.#', '#########'] }, 3);
    for (let i = 0; i < 20; i++) step(s, { dir: 2, dash: false });
    return (s.status === 'running' && s.collected === 0) ? true : ('status=' + s.status + ' collected=' + s.collected);
  });

  check('running out of time loses', () => {
    const p = Object.assign({}, base, { collapse_ticks: 300, time_limit_s: 1 });
    const s = init(p, { grid: ['#########', '#S.....E#', '#########'] }, 5);
    for (let i = 0; i < 200 && s.status === 'running'; i++) step(s, { dir: 0, dash: false });
    return (s.status === 'lost' && s.endReason === 'time') ? true : ('status=' + s.status + '/' + s.endReason);
  });

  check('the floor collapses under a camper and costs 1 hp', () => {
    const p = Object.assign({}, base, { collapse_ticks: 20, player_hp: 3, time_limit_s: 20 });
    const s = init(p, { grid: ['#########', '#S.....E#', '#########'] }, 5);
    const hp0 = s.player.hp;
    for (let i = 0; i < 40 && s.player.hp === hp0 && s.status === 'running'; i++) step(s, { dir: 0, dash: false });
    return (s.player.hp === hp0 - 1 && s.stats.falls === 1) ? true : ('hp=' + s.player.hp + ' falls=' + s.stats.falls);
  });

  check('stepping on a floor tile starts its collapse timer and it becomes a pit', () => {
    const p = Object.assign({}, base, { collapse_ticks: 20, player_hp: 5, time_limit_s: 20 });
    const s = init(p, { grid: ['#########', '#S.....E#', '#########'] }, 5);
    const idx = 1 * s.w + 1;
    const cracked = s.crack[idx] > 0;
    let becamePit = false;
    step(s, { dir: 2, dash: false });
    for (let i = 0; i < 40; i++) {
      step(s, { dir: 0, dash: false });
      if (s.pit[idx] === 1) { becamePit = true; break; }
    }
    return (cracked && becamePit) ? true : ('cracked=' + cracked + ' pit=' + becamePit);
  });

  check('space dashes dash_tiles and does not crack the crossed tiles', () => {
    const p = Object.assign({}, base, { dash_tiles: 2, dash_cooldown_ticks: 60 });
    const s = init(p, { grid: ['#########', '#S.....E#', '#########'] }, 5);
    const x0 = s.player.tx;
    step(s, { dir: 2, dash: true });
    const crossed = s.crack[1 * s.w + 2] === 0 && s.crack[1 * s.w + 3] === 0;
    const ok = s.player.tx === x0 + 2 && s.player.dashCd === 60 && crossed;
    return ok ? true : ('x=' + s.player.tx + ' cd=' + s.player.dashCd + ' crossed=' + crossed);
  });

  check('getting cut off from the exit loses with trapped', () => {
    const lv = { grid: ['##########', '#S..c....#', '#.########', '#E.......#', '##########'] };
    const p = Object.assign({}, base, { player_speed: 100, collapse_ticks: 20, player_hp: 5, time_limit_s: 30 });
    const s = init(p, lv, 5);
    for (let i = 0; i < 80 && s.status === 'running'; i++) step(s, { dir: 2, dash: false });
    return (s.status === 'lost' && s.endReason === 'trapped') ? true : ('status=' + s.status + '/' + s.endReason);
  });

  check('same seed and inputs give the same hash', () => {
    const run = () => {
      const p = Object.assign({}, base, { collapse_ticks: 25, time_limit_s: 5 });
      const s = init(p, { grid: ['#########', '#S..c..E#', '#########'] }, 42);
      for (let i = 0; i < 120; i++) step(s, { dir: 1 + (i % 4), dash: (i % 30 === 0) });
      return hashState(s);
    };
    const a = run();
    const b = run();
    return a === b ? true : (a + ' != ' + b);
  });

  return out;
}
