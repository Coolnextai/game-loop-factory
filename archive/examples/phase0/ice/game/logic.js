// 冰窟寻宝 (Ice Cave Slide) — deterministic rules module.
// Units: milli-tiles (1 tile = 1000). 1 tick = 1/30 s. Integer math only.
// No imports, no DOM, no Math.random, no Date/performance, no timers.
// All randomness comes from state.rng, seeded in init().

export const meta = {
  id: 'ice-cave-slide',
  contractVersion: 1,
  tickRate: 30,
  actions: { dir: ['none', 'up', 'right', 'down', 'left'], dash: 'boolean' },
};

const UNIT = 1000;
const DX = [0, 0, 1, 0, -1];
const DY = [0, -1, 0, 1, 0];
const OPPOSITE = [0, 3, 4, 1, 2];
const HIT_RANGE = 700;

// ------------------------------------------------------------------ prng

function rngNext(state) {
  // mulberry32; state.rng is a uint32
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

// ----------------------------------------------------------------- level

function parseLevel(level) {
  const rows = level.grid;
  const h = rows.length;
  const w = rows[0].length;
  const walls = new Array(w * h).fill(0);
  let spawn = { x: 1, y: 1 };
  let exit = { x: w - 2, y: h - 2 };
  const crystals = [];
  const dens = [];
  for (let y = 0; y < h; y++) {
    const row = rows[y];
    for (let x = 0; x < w; x++) {
      const ch = row.charAt(x);
      if (ch === '#') walls[y * w + x] = 1;
      else if (ch === 'S') spawn = { x: x, y: y };
      else if (ch === 'E') exit = { x: x, y: y };
      else if (ch === 'c') crystals.push({ x: x, y: y, taken: 0 });
      else if (ch === 'D') dens.push({ x: x, y: y });
    }
  }
  return { w: w, h: h, walls: walls, spawn: spawn, exit: exit, crystals: crystals, dens: dens };
}

function passable(state, x, y) {
  if (x < 0 || y < 0 || x >= state.w || y >= state.h) return false;
  return state.walls[y * state.w + x] === 0;
}

function posOf(e) {
  return {
    x: e.tx * UNIT + (e.nx - e.tx) * e.prog,
    y: e.ty * UNIT + (e.ny - e.ty) * e.prog,
  };
}

// ------------------------------------------------------------------ init

export function init(params, level, seed) {
  const lv = parseLevel(level);
  const p = {
    player_speed: Math.max(1, params.player_speed | 0),
    brake_cooldown_ticks: Math.max(0, params.brake_cooldown_ticks | 0),
    crystals_required: Math.max(0, params.crystals_required | 0),
    player_hp: Math.max(1, params.player_hp | 0),
    invuln_ticks: Math.max(0, params.invuln_ticks | 0),
    monster_count: Math.max(0, params.monster_count | 0),
    monster_speed: Math.max(0, params.monster_speed | 0),
    monster_chase_radius: Math.max(0, params.monster_chase_radius | 0),
    monster_stun_ticks: Math.max(0, params.monster_stun_ticks | 0),
    time_limit_s: Math.max(1, params.time_limit_s | 0),
  };
  const state = {
    tick: 0,
    rng: ((seed >>> 0) ^ 0x9e3779b9) >>> 0,
    status: 'running',
    endReason: '',
    w: lv.w,
    h: lv.h,
    walls: lv.walls,
    exit: lv.exit,
    crystals: lv.crystals,
    collected: 0,
    required: Math.max(0, Math.min(p.crystals_required, lv.crystals.length)),
    timeLimitTicks: p.time_limit_s * meta.tickRate,
    p: p,
    player: {
      tx: lv.spawn.x, ty: lv.spawn.y,
      nx: lv.spawn.x, ny: lv.spawn.y,
      prog: 0, dir: 0, stopNext: 0,
      hp: p.player_hp, invuln: 0, brakeCd: 0,
    },
    monsters: [],
    events: [],
    stats: { hits: 0, brakes: 0, pickups: 0, slides: 0 },
    dist: new Array(lv.w * lv.h).fill(-1),
  };

  // pick monster spawns with the seeded rng
  const dens = lv.dens.slice();
  for (let i = dens.length - 1; i > 0; i--) {
    const j = rngInt(state, i + 1);
    const tmp = dens[i];
    dens[i] = dens[j];
    dens[j] = tmp;
  }
  const count = Math.min(p.monster_count, dens.length);
  for (let i = 0; i < count; i++) {
    const s = dens[i];
    state.monsters.push({
      tx: s.x, ty: s.y, nx: s.x, ny: s.y,
      prog: 0, dir: 0, stun: 15 + i * 10, chasing: 0,
    });
  }
  return state;
}

// ---------------------------------------------------------------- player

function collectAt(state, x, y) {
  const list = state.crystals;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c.taken === 0 && c.x === x && c.y === y) {
      c.taken = 1;
      state.collected++;
      state.stats.pickups++;
      state.events.push('pickup');
    }
  }
}

function stepPlayer(state, action) {
  const pl = state.player;
  const p = state.p;
  const want = action && action.dir ? (action.dir | 0) : 0;
  const press = !!(action && action.dash);

  if (pl.invuln > 0) pl.invuln--;
  if (pl.brakeCd > 0) pl.brakeCd--;

  // Space = ice-pick brake: the current slide ends on the next tile we enter.
  if (press && pl.brakeCd === 0 && pl.dir !== 0 && pl.stopNext === 0) {
    pl.stopNext = 1;
    pl.brakeCd = p.brake_cooldown_ticks;
    state.stats.brakes++;
    state.events.push('brake');
  }

  if (pl.dir === 0) {
    pl.stopNext = 0;
    collectAt(state, pl.tx, pl.ty);
    if (want === 0) return;
    if (!passable(state, pl.tx + DX[want], pl.ty + DY[want])) return;
    pl.dir = want;
    pl.nx = pl.tx + DX[want];
    pl.ny = pl.ty + DY[want];
    pl.prog = 0;
    state.stats.slides++;
  }

  // On ice we keep sliding in pl.dir; only a wall or the brake stops us.
  pl.prog += p.player_speed;
  let guard = 0;
  while (pl.prog >= UNIT && guard++ < 8) {
    pl.prog -= UNIT;
    pl.tx = pl.nx;
    pl.ty = pl.ny;
    pl.nx = pl.tx;
    pl.ny = pl.ty;
    collectAt(state, pl.tx, pl.ty);
    if (pl.stopNext === 1) {
      pl.stopNext = 0;
      pl.dir = 0;
      pl.prog = 0;
      break;
    }
    const d = pl.dir;
    if (passable(state, pl.tx + DX[d], pl.ty + DY[d])) {
      pl.nx = pl.tx + DX[d];
      pl.ny = pl.ty + DY[d];
    } else {
      pl.dir = 0;
      pl.prog = 0;
      break;
    }
  }
}

// -------------------------------------------------------------- monsters

function computeDist(state) {
  const w = state.w;
  const dist = state.dist;
  dist.fill(-1);
  const pl = state.player;
  const si = pl.ty * w + pl.tx;
  if (si < 0 || si >= dist.length) return;
  dist[si] = 0;
  const queue = new Array(dist.length);
  let head = 0;
  let tail = 0;
  queue[tail++] = si;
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

function chooseMonsterDir(state, m) {
  const w = state.w;
  const here = state.dist[m.ty * w + m.tx];
  const chase = here !== -1 && here <= state.p.monster_chase_radius;
  m.chasing = chase ? 1 : 0;
  if (chase) {
    let best = 0;
    let bestDist = here;
    for (let k = 1; k <= 4; k++) {
      const nx = m.tx + DX[k];
      const ny = m.ty + DY[k];
      if (!passable(state, nx, ny)) continue;
      const v = state.dist[ny * w + nx];
      if (v !== -1 && v < bestDist) {
        bestDist = v;
        best = k;
      }
    }
    if (best !== 0) return best;
  }
  // patrol: keep going straight most of the time, never reverse unless stuck
  const opts = [];
  for (let k = 1; k <= 4; k++) {
    if (k === OPPOSITE[m.dir]) continue;
    if (passable(state, m.tx + DX[k], m.ty + DY[k])) opts.push(k);
  }
  if (opts.length === 0) return m.dir !== 0 ? OPPOSITE[m.dir] : 0;
  if (m.dir !== 0 && opts.indexOf(m.dir) >= 0 && rngInt(state, 5) !== 0) return m.dir;
  return opts[rngInt(state, opts.length)];
}

function stepMonsters(state) {
  const speed = state.p.monster_speed;
  for (let i = 0; i < state.monsters.length; i++) {
    const m = state.monsters[i];
    if (m.stun > 0) {
      m.stun--;
      m.chasing = 0;
      continue;
    }
    if (speed <= 0) {
      m.chasing = 0;
      continue;
    }
    if (m.dir === 0) {
      const d0 = chooseMonsterDir(state, m);
      if (d0 === 0) continue;
      m.dir = d0;
      m.nx = m.tx + DX[d0];
      m.ny = m.ty + DY[d0];
      m.prog = 0;
    }
    m.prog += speed;
    let guard = 0;
    while (m.prog >= UNIT && guard++ < 4) {
      m.prog -= UNIT;
      m.tx = m.nx;
      m.ty = m.ny;
      const d = chooseMonsterDir(state, m);
      if (d !== 0 && passable(state, m.tx + DX[d], m.ty + DY[d])) {
        m.dir = d;
        m.nx = m.tx + DX[d];
        m.ny = m.ty + DY[d];
      } else {
        m.dir = 0;
        m.prog = 0;
        m.nx = m.tx;
        m.ny = m.ty;
        break;
      }
    }
  }
}

// ----------------------------------------------------------------- rules

function resolveObjective(state) {
  const pl = state.player;
  if (state.collected >= state.required && pl.tx === state.exit.x && pl.ty === state.exit.y) {
    state.status = 'won';
    state.endReason = 'exit';
    state.events.push('win');
  }
}

function resolveContacts(state) {
  const pl = state.player;
  if (pl.invuln > 0) return;
  const pp = posOf(pl);
  for (let i = 0; i < state.monsters.length; i++) {
    const m = state.monsters[i];
    if (m.stun > 0) continue;
    const mp = posOf(m);
    if (Math.abs(mp.x - pp.x) + Math.abs(mp.y - pp.y) < HIT_RANGE) {
      pl.hp--;
      pl.invuln = state.p.invuln_ticks;
      m.stun = state.p.monster_stun_ticks;
      m.prog = 0;
      m.dir = 0;
      m.nx = m.tx;
      m.ny = m.ty;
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
  computeDist(state);
  stepMonsters(state);
  resolveObjective(state);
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

// --------------------------------------------------------------- observe

export function observe(state) {
  const pl = state.player;
  const pp = posOf(pl);
  const targets = [];
  for (let i = 0; i < state.crystals.length; i++) {
    const c = state.crystals[i];
    if (c.taken === 0) targets.push({ tile: [c.x, c.y], kind: 'crystal' });
  }
  if (state.collected >= state.required) {
    targets.push({ tile: [state.exit.x, state.exit.y], kind: 'exit' });
  }
  const enemies = [];
  for (let i = 0; i < state.monsters.length; i++) {
    const m = state.monsters[i];
    const mp = posOf(m);
    enemies.push({
      tile: [m.tx, m.ty],
      next: [m.nx, m.ny],
      pos: [mp.x, mp.y],
      active: m.stun === 0,
      chasing: m.chasing === 1,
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
      dashReady: pl.brakeCd === 0,
      dashTiles: 0,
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

// ------------------------------------------------------------------ hash

export function hashState(state) {
  let h = 0x811c9dc5;
  const mix = function (v) {
    v = v | 0;
    h ^= v & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (v >>> 8) & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (v >>> 16) & 0xff;
    h = Math.imul(h, 0x01000193);
    h ^= (v >>> 24) & 0xff;
    h = Math.imul(h, 0x01000193);
  };
  mix(state.tick);
  mix(state.rng);
  mix(state.status === 'running' ? 0 : (state.status === 'won' ? 1 : 2));
  mix(state.endReason === 'exit' ? 1 : (state.endReason === 'time' ? 2 : (state.endReason === 'hp' ? 3 : 0)));
  const pl = state.player;
  mix(pl.tx); mix(pl.ty); mix(pl.nx); mix(pl.ny); mix(pl.prog); mix(pl.dir);
  mix(pl.hp); mix(pl.invuln); mix(pl.brakeCd); mix(pl.stopNext);
  for (let i = 0; i < state.monsters.length; i++) {
    const m = state.monsters[i];
    mix(m.tx); mix(m.ty); mix(m.nx); mix(m.ny); mix(m.prog); mix(m.dir); mix(m.stun); mix(m.chasing);
  }
  for (let i = 0; i < state.crystals.length; i++) mix(state.crystals[i].taken);
  mix(state.collected);
  mix(state.required);
  return (h >>> 0).toString(16).padStart(8, '0');
}

// -------------------------------------------------------------- selfTests

export function selfTests() {
  const base = {
    player_speed: 200,
    brake_cooldown_ticks: 45,
    crystals_required: 1,
    player_hp: 3,
    invuln_ticks: 20,
    monster_count: 0,
    monster_speed: 70,
    monster_chase_radius: 6,
    monster_stun_ticks: 30,
    time_limit_s: 4,
  };
  const results = [];
  const check = function (name, fn) {
    try {
      const r = fn();
      results.push({ name: name, pass: r === true, detail: r === true ? '' : String(r) });
    } catch (e) {
      results.push({ name: name, pass: false, detail: String(e && e.message) });
    }
  };

  check('collect a crystal then reach the exit wins', function () {
    const s = init(base, { grid: ['#######', '#S.c.E#', '#######'] }, 7);
    for (let i = 0; i < 300 && s.status === 'running'; i++) step(s, { dir: 2, dash: false });
    return (s.status === 'won' && s.endReason === 'exit' && s.collected >= 1)
      ? true
      : 'status=' + s.status + '/' + s.endReason + ' collected=' + s.collected;
  });

  check('the exit stays closed before enough crystals are collected', function () {
    const s = init(base, { grid: ['########', '#S.E..c#', '########'] }, 7);
    for (let i = 0; i < 80 && s.status === 'running'; i++) step(s, { dir: 2, dash: false });
    return (s.status === 'running' && s.collected === 1)
      ? true
      : 'status=' + s.status + '/' + s.endReason + ' collected=' + s.collected;
  });

  check('running out of time loses', function () {
    const s = init({ ...base, time_limit_s: 2 }, { grid: ['#######', '#S.c.E#', '#######'] }, 3);
    for (let i = 0; i < 400 && s.status === 'running'; i++) step(s, { dir: 0, dash: false });
    return (s.status === 'lost' && s.endReason === 'time')
      ? true
      : 'status=' + s.status + '/' + s.endReason;
  });

  check('a snow monster costs 1 hp on contact', function () {
    const s = init({ ...base, monster_count: 1, monster_speed: 0, invuln_ticks: 10 },
      { grid: ['#######', '#S.D.E#', '#######'] }, 5);
    s.monsters[0].stun = 0;
    for (let i = 0; i < 60 && s.stats.hits === 0; i++) step(s, { dir: 2, dash: false });
    return (s.stats.hits === 1 && s.player.hp === 2)
      ? true
      : 'hits=' + s.stats.hits + ' hp=' + s.player.hp;
  });

  check('the action button brakes the slide and starts the cooldown', function () {
    const s = init({ ...base, player_speed: 200, brake_cooldown_ticks: 45 },
      { grid: ['#######', '#S....#', '#######'] }, 9);
    step(s, { dir: 2, dash: false });
    const slideStarted = s.player.dir === 2;
    step(s, { dir: 2, dash: true });
    const cdSet = s.player.brakeCd === 45;
    let n = 0;
    while (n++ < 60 && s.player.dir !== 0) step(s, { dir: 2, dash: false });
    const stopped = s.player.dir === 0 && s.player.tx === 2 && s.player.ty === 1;
    return (slideStarted && cdSet && stopped)
      ? true
      : 'slide=' + slideStarted + ' cd=' + cdSet + ' tx=' + s.player.tx + ' dir=' + s.player.dir;
  });

  check('a slide keeps going the same way until a wall stops it', function () {
    const s = init({ ...base, player_speed: 200 }, { grid: ['#######', '#S....#', '#######'] }, 11);
    step(s, { dir: 2, dash: false });
    step(s, { dir: 1, dash: false });
    const stillRight = s.player.dir === 2;
    for (let i = 0; i < 300; i++) step(s, { dir: 1, dash: false });
    const atWall = s.player.dir === 0 && s.player.tx === 5 && s.player.ty === 1;
    return (stillRight && atWall)
      ? true
      : 'stillRight=' + stillRight + ' tx=' + s.player.tx + ' ty=' + s.player.ty + ' dir=' + s.player.dir;
  });

  check('required is clamped to the number of crystal tiles', function () {
    const s = init({ ...base, crystals_required: 9 }, { grid: ['#######', '#S.c.E#', '#######'] }, 1);
    return s.required === 1 ? true : 'required=' + s.required;
  });

  check('same seed and inputs give the same hash', function () {
    const lv = { grid: ['#########', '#S..D..E#', '#.##.##.#', '#c...D..#', '#########'] };
    const run = function () {
      const s = init({
        player_speed: 170, brake_cooldown_ticks: 30, crystals_required: 1, player_hp: 3,
        invuln_ticks: 20, monster_count: 2, monster_speed: 80, monster_chase_radius: 8,
        monster_stun_ticks: 30, time_limit_s: 8,
      }, lv, 42);
      for (let i = 0; i < 150; i++) step(s, { dir: 1 + (i % 4), dash: i % 37 === 0 });
      return hashState(s);
    };
    const a = run();
    const b = run();
    return a === b ? true : a + ' != ' + b;
  });

  return results;
}
