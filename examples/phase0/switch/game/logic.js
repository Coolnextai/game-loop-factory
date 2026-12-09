// Switch Maze — 开关迷宫 / deterministic rules module.
//
// CONTRACT: no imports, no DOM, no Math.random, no Date/performance, no timers,
// no eval, no I/O. All randomness comes from state.rng (uint32, seeded in init).
// Gameplay math is integer math; positions are in milli-tiles (1 tile = 1000).
//
// Exports: meta, init, step, observe, status, hashState, selfTests.

export const meta = {
  id: 'switch-maze',
  contractVersion: 1,
  tickRate: 30,
  actions: { dir: ['none', 'up', 'right', 'down', 'left'], dash: 'boolean' },
};

const UNIT = 1000;
const DX = [0, 0, 1, 0, -1];
const DY = [0, -1, 0, 1, 0];
const OPP = [0, 3, 4, 1, 2];
const HIT_RANGE = 700; // manhattan distance in milli-tiles that counts as contact
const TICK_RATE = 30;

// ---------------------------------------------------------------- prng

function rngNext(st) {
  // mulberry32; st.rng is a uint32 kept inside the state
  st.rng = (st.rng + 0x6d2b79f5) >>> 0;
  let t = st.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

function rngInt(st, n) {
  return n > 0 ? rngNext(st) % n : 0;
}

// ---------------------------------------------------------------- level

function parseLevel(level) {
  const rows = level.grid;
  const h = rows.length;
  const w = rows[0].length;
  const n = w * h;
  const wallStatic = new Array(n);
  const door = new Array(n);
  for (let i = 0; i < n; i++) { wallStatic[i] = 0; door[i] = -1; }
  const doors = [];
  const cells = [];
  const switches = [];
  const hunterSpawns = [];
  let spawn = null;
  let exit = null;
  for (let y = 0; y < h; y++) {
    const row = rows[y];
    for (let x = 0; x < w; x++) {
      const ch = row.charAt(x);
      const i = y * w + x;
      if (ch === '#') wallStatic[i] = 1;
      else if (ch === 'S') spawn = { x: x, y: y };
      else if (ch === 'E') exit = { x: x, y: y };
      else if (ch === 'c') cells.push({ x: x, y: y, taken: 0 });
      else if (ch === 's') switches.push({ x: x, y: y });
      else if (ch === 'D') hunterSpawns.push({ x: x, y: y });
      else if (ch === 'r') { door[i] = 0; doors.push({ x: x, y: y, g: 0 }); }
      else if (ch === 'g') { door[i] = 1; doors.push({ x: x, y: y, g: 1 }); }
    }
  }
  return {
    w: w, h: h, wallStatic: wallStatic, door: door, doors: doors,
    cells: cells, switches: switches, hunterSpawns: hunterSpawns,
    spawn: spawn, exit: exit,
  };
}

// A tile is blocked when it is a wall, or a door whose group is currently closed.
function isBlocked(st, x, y) {
  if (x < 0 || y < 0 || x >= st.w || y >= st.h) return true;
  const i = y * st.w + x;
  if (st.wallStatic[i]) return true;
  const g = st.door[i];
  if (g === 0) return st.redOpen === 0;
  if (g === 1) return st.greenOpen === 0;
  return false;
}

function posOf(e) {
  return {
    x: e.tx * UNIT + (e.nx - e.tx) * e.prog,
    y: e.ty * UNIT + (e.ny - e.ty) * e.prog,
  };
}

function nearestTile(e) {
  return e.prog >= UNIT / 2 ? { x: e.nx, y: e.ny } : { x: e.tx, y: e.ty };
}

// ---------------------------------------------------------------- init

export function init(params, level, seed) {
  const lv = parseLevel(level);
  const w = lv.w;
  const h = lv.h;
  const spawn = lv.spawn || { x: 1, y: 1 };
  const exit = lv.exit || { x: w - 2, y: h - 2 };
  const st = {
    tick: 0,
    rng: ((seed >>> 0) ^ 0x9e3779b9) >>> 0,
    status: 'running',
    endReason: '',
    w: w,
    h: h,
    wallStatic: lv.wallStatic,
    door: lv.door,
    doors: lv.doors,
    switches: lv.switches,
    cells: lv.cells,
    exit: exit,
    redOpen: 1,
    greenOpen: 0,
    collected: 0,
    required: 0,
    timeLimitTicks: Math.max(1, (params.time_limit_s | 0) * TICK_RATE),
    p: {
      player_speed: params.player_speed | 0,
      dash_tiles: params.dash_tiles | 0,
      dash_cooldown_ticks: params.dash_cooldown_ticks | 0,
      player_hp: params.player_hp | 0,
      invuln_ticks: params.invuln_ticks | 0,
      hunter_speed: params.hunter_speed | 0,
      hunter_chase_radius: params.hunter_chase_radius | 0,
      hunter_stun_ticks: params.hunter_stun_ticks | 0,
    },
    player: {
      tx: spawn.x, ty: spawn.y, nx: spawn.x, ny: spawn.y, prog: 0,
      dir: 0, hp: params.player_hp | 0, invuln: 0, dashCd: 0, lastSwitch: -1,
    },
    hunters: [],
    events: [],
    stats: { hits: 0, dashes: 0, toggles: 0 },
    dist: new Array(w * h).fill(-1),
  };

  // required can never exceed the number of 'c' tiles in the level
  st.required = Math.min(Math.max(0, params.cells_required | 0), lv.cells.length);

  // pick hunter spawns from the level's 'D' tiles using the seeded rng
  const spawns = lv.hunterSpawns.slice();
  for (let i = spawns.length - 1; i > 0; i--) {
    const j = rngInt(st, i + 1);
    const tmp = spawns[i]; spawns[i] = spawns[j]; spawns[j] = tmp;
  }
  const count = Math.min(Math.max(0, params.hunter_count | 0), spawns.length);
  for (let i = 0; i < count; i++) {
    const s = spawns[i];
    st.hunters.push({
      tx: s.x, ty: s.y, nx: s.x, ny: s.y, prog: 0, dir: 0,
      stun: 20 + i * 10, chasing: 0,
    });
  }

  computeDist(st);
  return st;
}

// ---------------------------------------------------------------- helpers

function computeDist(st) {
  const w = st.w;
  const dist = st.dist;
  dist.fill(-1);
  const s = nearestTile(st.player);
  if (isBlocked(st, s.x, s.y)) return;
  const queue = new Array(w * st.h);
  let head = 0;
  let tail = 0;
  const si = s.y * w + s.x;
  dist[si] = 0;
  queue[tail++] = si;
  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    const nd = dist[idx] + 1;
    for (let k = 1; k <= 4; k++) {
      const nx = x + DX[k];
      const ny = y + DY[k];
      if (isBlocked(st, nx, ny)) continue;
      const ni = ny * w + nx;
      if (dist[ni] !== -1) continue;
      dist[ni] = nd;
      queue[tail++] = ni;
    }
  }
}

function toggleDoors(st) {
  // the signature mechanic: red and green groups always swap together
  st.redOpen = st.redOpen ? 0 : 1;
  st.greenOpen = st.greenOpen ? 0 : 1;
  st.stats.toggles++;
  st.events.push('toggle');
}

function onPlayerArrive(st) {
  const pl = st.player;
  let idx = -1;
  for (let i = 0; i < st.switches.length; i++) {
    if (st.switches[i].x === pl.tx && st.switches[i].y === pl.ty) { idx = i; break; }
  }
  if (idx < 0) { pl.lastSwitch = -1; return; }
  if (pl.lastSwitch === idx) return;
  pl.lastSwitch = idx;
  toggleDoors(st);
}

// ---------------------------------------------------------------- player

function stepPlayer(st, action) {
  const pl = st.player;
  const p = st.p;
  const want = action && action.dir ? (action.dir | 0) : 0;

  if (pl.invuln > 0) pl.invuln--;
  if (pl.dashCd > 0) pl.dashCd--;

  // Space: dash along the held (or current) direction, with a short invulnerability.
  if (action && action.dash && pl.dashCd === 0 && p.dash_tiles > 0) {
    const from = nearestTile(pl);
    const d = want !== 0 ? want : pl.dir;
    let x = from.x;
    let y = from.y;
    if (d !== 0) {
      for (let i = 0; i < p.dash_tiles; i++) {
        if (isBlocked(st, x + DX[d], y + DY[d])) break;
        x += DX[d];
        y += DY[d];
      }
    }
    if (x !== from.x || y !== from.y) {
      pl.tx = x; pl.ty = y; pl.nx = x; pl.ny = y; pl.prog = 0;
      pl.dir = 0;
      pl.dashCd = p.dash_cooldown_ticks;
      pl.invuln = Math.max(pl.invuln, 8);
      pl.lastSwitch = -1;
      st.stats.dashes++;
      st.events.push('dash');
      return;
    }
  }

  if (pl.dir === 0) {
    if (want !== 0 && !isBlocked(st, pl.tx + DX[want], pl.ty + DY[want])) {
      pl.dir = want;
      pl.nx = pl.tx + DX[want];
      pl.ny = pl.ty + DY[want];
      pl.prog = 0;
    } else {
      return;
    }
  } else if (want !== 0 && want === OPP[pl.dir]) {
    // allow reversing in the middle of a segment
    const tx = pl.tx;
    const ty = pl.ty;
    pl.tx = pl.nx; pl.ty = pl.ny;
    pl.nx = tx; pl.ny = ty;
    pl.prog = UNIT - pl.prog;
    pl.dir = want;
    pl.lastSwitch = -1;
  }

  pl.prog += p.player_speed;
  let guard = 0;
  while (pl.prog >= UNIT && guard++ < 6) {
    pl.prog -= UNIT;
    pl.tx = pl.nx;
    pl.ty = pl.ny;
    onPlayerArrive(st);
    const d = want;
    if (d !== 0 && !isBlocked(st, pl.tx + DX[d], pl.ty + DY[d])) {
      pl.dir = d;
      pl.nx = pl.tx + DX[d];
      pl.ny = pl.ty + DY[d];
    } else {
      pl.dir = 0;
      pl.nx = pl.tx;
      pl.ny = pl.ty;
      pl.prog = 0;
      break;
    }
  }
}

// ---------------------------------------------------------------- hunters

function hunterChoose(st, hu) {
  const w = st.w;
  const here = st.dist[hu.ty * w + hu.tx];
  if (here !== -1 && here <= st.p.hunter_chase_radius) {
    let best = 0;
    let bestD = here;
    for (let k = 1; k <= 4; k++) {
      const nx = hu.tx + DX[k];
      const ny = hu.ty + DY[k];
      if (isBlocked(st, nx, ny)) continue;
      const v = st.dist[ny * w + nx];
      if (v !== -1 && v < bestD) { bestD = v; best = k; }
    }
    if (best !== 0) return best;
  }
  const opts = [];
  for (let k = 1; k <= 4; k++) {
    if (k === OPP[hu.dir]) continue;
    if (!isBlocked(st, hu.tx + DX[k], hu.ty + DY[k])) opts.push(k);
  }
  if (opts.length === 0) {
    for (let k = 1; k <= 4; k++) {
      if (!isBlocked(st, hu.tx + DX[k], hu.ty + DY[k])) opts.push(k);
    }
  }
  if (opts.length === 0) return 0;
  if (hu.dir !== 0 && opts.indexOf(hu.dir) >= 0 && rngInt(st, 4) !== 0) return hu.dir;
  return opts[rngInt(st, opts.length)];
}

function stepHunters(st) {
  const w = st.w;
  const p = st.p;
  for (let i = 0; i < st.hunters.length; i++) {
    const hu = st.hunters[i];
    const here = st.dist[hu.ty * w + hu.tx];
    hu.chasing = (here !== -1 && here <= p.hunter_chase_radius) ? 1 : 0;
    if (hu.stun > 0) { hu.stun--; hu.chasing = 0; continue; }
    if (hu.dir === 0) {
      const d0 = hunterChoose(st, hu);
      if (d0 !== 0 && !isBlocked(st, hu.tx + DX[d0], hu.ty + DY[d0])) {
        hu.dir = d0;
        hu.nx = hu.tx + DX[d0];
        hu.ny = hu.ty + DY[d0];
        hu.prog = 0;
      } else {
        continue;
      }
    }
    hu.prog += p.hunter_speed;
    let guard = 0;
    while (hu.prog >= UNIT && guard++ < 6) {
      hu.prog -= UNIT;
      hu.tx = hu.nx;
      hu.ty = hu.ny;
      const d = hunterChoose(st, hu);
      if (d !== 0 && !isBlocked(st, hu.tx + DX[d], hu.ty + DY[d])) {
        hu.dir = d;
        hu.nx = hu.tx + DX[d];
        hu.ny = hu.ty + DY[d];
      } else {
        hu.dir = 0;
        hu.nx = hu.tx;
        hu.ny = hu.ty;
        hu.prog = 0;
        break;
      }
    }
  }
}

// ---------------------------------------------------------------- rules

function resolveTiles(st) {
  const pl = st.player;
  const t = nearestTile(pl);
  for (let i = 0; i < st.cells.length; i++) {
    const c = st.cells[i];
    if (!c.taken && c.x === t.x && c.y === t.y) {
      c.taken = 1;
      st.collected++;
      st.events.push('pickup');
    }
  }
  if (st.status === 'running' && st.collected >= st.required &&
      t.x === st.exit.x && t.y === st.exit.y) {
    st.status = 'won';
    st.endReason = 'exit';
    st.events.push('win');
  }
}

function resolveContacts(st) {
  const pl = st.player;
  if (pl.invuln > 0) return;
  const pp = posOf(pl);
  for (let i = 0; i < st.hunters.length; i++) {
    const hu = st.hunters[i];
    if (hu.stun > 0) continue;
    const hp = posOf(hu);
    if (Math.abs(hp.x - pp.x) + Math.abs(hp.y - pp.y) < HIT_RANGE) {
      pl.hp--;
      pl.invuln = st.p.invuln_ticks;
      hu.stun = st.p.hunter_stun_ticks;
      hu.dir = 0;
      hu.nx = hu.tx;
      hu.ny = hu.ty;
      hu.prog = 0;
      st.stats.hits++;
      st.events.push('hit');
      if (pl.hp <= 0) {
        st.status = 'lost';
        st.endReason = 'caught';
        st.events.push('lose');
      }
      return;
    }
  }
}

export function step(st, action) {
  if (st.status !== 'running') return st;
  st.events.length = 0;
  stepPlayer(st, action);
  computeDist(st);
  stepHunters(st);
  resolveTiles(st);
  if (st.status === 'running') resolveContacts(st);
  st.tick++;
  if (st.status === 'running' && st.tick >= st.timeLimitTicks) {
    st.status = 'lost';
    st.endReason = 'time';
    st.events.push('lose');
  }
  return st;
}

export function status(st) {
  return st.status;
}

// ---------------------------------------------------------------- observe

export function observe(st) {
  const w = st.w;
  const h = st.h;
  const n = w * h;
  const walls = new Array(n);
  for (let i = 0; i < n; i++) {
    let v = st.wallStatic[i] ? 1 : 0;
    if (!v) {
      const g = st.door[i];
      if (g === 0 && !st.redOpen) v = 1;
      else if (g === 1 && !st.greenOpen) v = 1;
    }
    walls[i] = v;
  }

  const targets = [];
  if (st.collected < st.required) {
    let gated = false;
    for (let i = 0; i < st.cells.length; i++) {
      const c = st.cells[i];
      if (c.taken) continue;
      if (st.dist[c.y * w + c.x] !== -1) targets.push({ tile: [c.x, c.y], kind: 'cell' });
      else gated = true;
    }
    if (gated) {
      for (let i = 0; i < st.switches.length; i++) {
        const s = st.switches[i];
        if (st.dist[s.y * w + s.x] !== -1) targets.push({ tile: [s.x, s.y], kind: 'switch' });
      }
    }
  }

  const props = [];
  for (let i = 0; i < st.doors.length; i++) {
    const d = st.doors[i];
    props.push({ tile: [d.x, d.y], kind: d.g === 0 ? 'redDoor' : 'greenDoor' });
  }
  for (let i = 0; i < st.switches.length; i++) {
    props.push({ tile: [st.switches[i].x, st.switches[i].y], kind: 'switch' });
  }

  const pl = st.player;
  const pp = posOf(pl);
  const enemies = [];
  for (let i = 0; i < st.hunters.length; i++) {
    const hu = st.hunters[i];
    const q = posOf(hu);
    enemies.push({
      tile: [hu.tx, hu.ty],
      next: [hu.nx, hu.ny],
      pos: [q.x, q.y],
      active: hu.stun === 0,
      chasing: hu.chasing === 1,
    });
  }

  return {
    w: w,
    h: h,
    walls: walls,
    tick: st.tick,
    tickRate: TICK_RATE,
    timeLeftTicks: Math.max(0, st.timeLimitTicks - st.tick),
    timeLimitTicks: st.timeLimitTicks,
    status: st.status,
    endReason: st.endReason,
    player: {
      tile: [pl.tx, pl.ty],
      next: [pl.nx, pl.ny],
      pos: [pp.x, pp.y],
      dir: pl.dir,
      hp: pl.hp,
      maxHp: st.p.player_hp,
      dashReady: pl.dashCd === 0 && st.p.dash_tiles > 0,
      dashTiles: st.p.dash_tiles,
      invuln: pl.invuln,
    },
    enemies: enemies,
    targets: targets,
    goal: { tile: [st.exit.x, st.exit.y], open: st.collected >= st.required },
    collected: st.collected,
    required: st.required,
    events: st.events.slice(),
    props: props,
  };
}

// ---------------------------------------------------------------- hash

export function hashState(st) {
  let h = 0x811c9dc5;
  const mix = (v) => {
    v = v | 0;
    h ^= v & 0xff; h = Math.imul(h, 0x01000193);
    h ^= (v >>> 8) & 0xff; h = Math.imul(h, 0x01000193);
    h ^= (v >>> 16) & 0xff; h = Math.imul(h, 0x01000193);
    h ^= (v >>> 24) & 0xff; h = Math.imul(h, 0x01000193);
  };
  mix(st.tick);
  mix(st.rng);
  mix(st.status === 'running' ? 0 : st.status === 'won' ? 1 : 2);
  mix(st.redOpen);
  mix(st.greenOpen);
  mix(st.collected);
  mix(st.required);
  const pl = st.player;
  mix(pl.tx); mix(pl.ty); mix(pl.nx); mix(pl.ny); mix(pl.prog); mix(pl.dir);
  mix(pl.hp); mix(pl.invuln); mix(pl.dashCd); mix(pl.lastSwitch);
  for (let i = 0; i < st.hunters.length; i++) {
    const hu = st.hunters[i];
    mix(hu.tx); mix(hu.ty); mix(hu.nx); mix(hu.ny);
    mix(hu.prog); mix(hu.dir); mix(hu.stun); mix(hu.chasing);
  }
  for (let i = 0; i < st.cells.length; i++) mix(st.cells[i].taken);
  return (h >>> 0).toString(16).padStart(8, '0');
}

// ---------------------------------------------------------------- tests

export function selfTests() {
  const out = [];
  const check = (name, fn) => {
    try {
      const d = fn();
      out.push({ name: name, pass: d === true, detail: d === true ? 'ok' : String(d) });
    } catch (e) {
      out.push({ name: name, pass: false, detail: 'threw: ' + String(e && e.message) });
    }
  };

  const base = {
    player_speed: 250,
    dash_tiles: 2,
    dash_cooldown_ticks: 40,
    player_hp: 3,
    invuln_ticks: 20,
    hunter_count: 1,
    hunter_speed: 100,
    hunter_chase_radius: 12,
    hunter_stun_ticks: 20,
    time_limit_s: 5,
    cells_required: 1,
  };
  const corridor = { id: 't', legend: {}, grid: ['#######', '#S.c.E#', '#######'] };

  check('win: collect enough, then reach the exit', () => {
    const s = init(base, corridor, 7);
    for (let i = 0; i < 120 && s.status === 'running'; i++) step(s, { dir: 2, dash: false });
    if (s.status !== 'won') return 'status=' + s.status + '/' + s.endReason;
    if (s.endReason !== 'exit') return 'endReason=' + s.endReason;
    return s.collected >= 1 ? true : 'collected=' + s.collected;
  });

  check('exit stays closed until enough collectibles', () => {
    const lv = { grid: ['#########', '#S.E.c..#', '#########'] };
    const s = init(base, lv, 3);
    for (let i = 0; i < 40 && s.status === 'running'; i++) step(s, { dir: 2, dash: false });
    return s.status === 'running' ? true : 'status=' + s.status + '/' + s.endReason;
  });

  check('running out of time loses with endReason time', () => {
    const s = init({ ...base, time_limit_s: 1 }, corridor, 5);
    for (let i = 0; i < 300 && s.status === 'running'; i++) step(s, { dir: 0, dash: false });
    return (s.status === 'lost' && s.endReason === 'time') ? true : 'status=' + s.status + '/' + s.endReason;
  });

  check('an active hunter costs the player one hp', () => {
    const lv = { grid: ['#########', '#S..D..E#', '#########'] };
    const s = init({ ...base, hunter_count: 1, hunter_speed: 0, hunter_chase_radius: 20 }, lv, 11);
    s.hunters[0].stun = 0;
    for (let i = 0; i < 30 && s.stats.hits === 0; i++) step(s, { dir: 2, dash: false });
    return (s.stats.hits >= 1 && s.player.hp < 3) ? true : 'hits=' + s.stats.hits + ' hp=' + s.player.hp;
  });

  check('space dashes dash_tiles forward and starts the cooldown', () => {
    const s = init(base, corridor, 13);
    const before = s.player.tx;
    step(s, { dir: 2, dash: true });
    const o = observe(s);
    if (s.player.tx !== before + 2) return 'tx=' + s.player.tx;
    if (s.player.dashCd !== 40) return 'cd=' + s.player.dashCd;
    if (o.player.dashTiles !== 2) return 'dashTiles=' + o.player.dashTiles;
    if (o.player.dashReady !== false) return 'dashReady=' + o.player.dashReady;
    return true;
  });

  check('stepping on a switch swaps the red and green door states', () => {
    const lv = { grid: ['##########', '#S.s.g.cE#', '##########'] };
    const s = init({ ...base, hunter_count: 0, cells_required: 1 }, lv, 17);
    if (s.redOpen !== 1 || s.greenOpen !== 0) return 'initial ' + s.redOpen + '/' + s.greenOpen;
    let swapped = false;
    for (let i = 0; i < 60 && s.status === 'running'; i++) {
      step(s, { dir: 2, dash: false });
      if (s.redOpen === 0 && s.greenOpen === 1) swapped = true;
    }
    if (!swapped) return 'doors never swapped';
    return s.status === 'won' ? true : 'status=' + s.status + '/' + s.endReason;
  });

  check('a closed door blocks both the player and the hunters', () => {
    const lv = { grid: ['###########', '#S..g..D.E#', '###########'] };
    const s = init({ ...base, hunter_count: 1, hunter_speed: 120, hunter_chase_radius: 20 }, lv, 23);
    for (let i = 0; i < 90 && s.status === 'running'; i++) step(s, { dir: 2, dash: false });
    if (s.player.tx > 3) return 'player crossed the closed door: tx=' + s.player.tx;
    const hu = s.hunters[0];
    if (hu.tx <= 4) return 'hunter crossed the closed door: tx=' + hu.tx;
    return true;
  });

  check('same seed and inputs give the same hash', () => {
    const lv = { grid: ['#########', '#S..#..D#', '#.#.#.#.#', '#c.....E#', '#########'] };
    const run = () => {
      const s = init({ ...base, hunter_count: 1, time_limit_s: 8 }, lv, 99);
      for (let i = 0; i < 120; i++) step(s, { dir: 1 + (i % 4), dash: (i % 37) === 0 });
      return hashState(s);
    };
    const a = run();
    const b = run();
    return a === b ? true : a + ' != ' + b;
  });

  return out;
}
