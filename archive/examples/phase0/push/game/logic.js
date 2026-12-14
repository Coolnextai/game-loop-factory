// Crate Escape — deterministic push-box escape rules.
// Units: milli-tiles (1 tile = 1000), 30 ticks/second.

export const meta = {
  id: 'crate-escape',
  contractVersion: 1,
  tickRate: 30,
  actions: { dir: ['none', 'up', 'right', 'down', 'left'], dash: 'boolean' },
};

const UNIT = 1000;
const DX = [0, 0, 1, 0, -1];
const DY = [0, -1, 0, 1, 0];
const OPPOSITE = [0, 3, 4, 1, 2];
const HIT_RANGE = 700;

function rngNext(state) {
  state.rng = (state.rng + 0x6d2b79f5) >>> 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

function rngInt(state, n) {
  return rngNext(state) % n;
}

function parseLevel(level) {
  const rows = level.grid;
  const h = rows.length;
  const w = rows[0].length;
  const walls = new Array(w * h).fill(0);
  let spawn = null;
  let exit = null;
  const keys = [];
  const boxes = [];
  const enemySpawns = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = rows[y][x];
      if (ch === '#') walls[y * w + x] = 1;
      else if (ch === 'S') spawn = { x: x, y: y };
      else if (ch === 'E') exit = { x: x, y: y };
      else if (ch === 'c') keys.push({ x: x, y: y, taken: 0 });
      else if (ch === 'B') boxes.push({ x: x, y: y });
      else if (ch === 'D') enemySpawns.push({ x: x, y: y });
    }
  }
  if (!spawn) spawn = { x: 1, y: 1 };
  if (!exit) exit = { x: w - 2, y: h - 2 };
  return { w: w, h: h, walls: walls, spawn: spawn, exit: exit, keys: keys, boxes: boxes, enemySpawns: enemySpawns };
}

export function init(params, level, seed) {
  const lv = parseLevel(level);
  const p = {
    keys_required: params.keys_required | 0,
    player_speed: params.player_speed | 0,
    time_limit_s: params.time_limit_s | 0,
    shove_cooldown_ticks: params.shove_cooldown_ticks | 0,
    player_hp: params.player_hp | 0,
    invuln_ticks: params.invuln_ticks | 0,
    enemy_count: params.enemy_count | 0,
    enemy_speed: params.enemy_speed | 0,
    enemy_chase_radius: params.enemy_chase_radius | 0,
    enemy_stun_ticks: params.enemy_stun_ticks | 0,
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
    keys: lv.keys,
    boxes: lv.boxes.map((b) => ({ x: b.x, y: b.y })),
    collected: 0,
    required: Math.max(0, Math.min(p.keys_required, lv.keys.length)),
    timeLimitTicks: p.time_limit_s * meta.tickRate,
    p: p,
    player: {
      tx: lv.spawn.x, ty: lv.spawn.y, nx: lv.spawn.x, ny: lv.spawn.y,
      prog: 0, dir: 0, hp: p.player_hp, invuln: 0, shoveCd: 0,
    },
    enemies: [],
    events: [],
    stats: { hits: 0, pushes: 0, shoves: 0 },
    dist: new Array(lv.w * lv.h).fill(-1),
    queue: new Array(lv.w * lv.h),
  };
  const spawns = lv.enemySpawns.slice();
  for (let i = spawns.length - 1; i > 0; i--) {
    const j = rngInt(state, i + 1);
    const tmp = spawns[i];
    spawns[i] = spawns[j];
    spawns[j] = tmp;
  }
  const count = Math.min(p.enemy_count, spawns.length);
  for (let i = 0; i < count; i++) {
    const s = spawns[i];
    state.enemies.push({
      tx: s.x, ty: s.y, nx: s.x, ny: s.y, prog: 0, dir: 0,
      stun: 15 + i * 15, chasing: 0,
    });
  }
  return state;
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

function passableBase(state, x, y) {
  return x >= 0 && y >= 0 && x < state.w && y < state.h && state.walls[y * state.w + x] === 0;
}

function isExitTile(state, x, y) {
  return state.exit.x === x && state.exit.y === y;
}

function exitOpen(state) {
  return state.collected >= state.required;
}

function boxAt(state, x, y) {
  for (const b of state.boxes) {
    if (b.x === x && b.y === y) return b;
  }
  return null;
}

function keyAt(state, x, y) {
  for (const k of state.keys) {
    if (!k.taken && k.x === x && k.y === y) return k;
  }
  return null;
}

function enemyOccupies(state, x, y) {
  for (const e of state.enemies) {
    if ((e.tx === x && e.ty === y) || (e.nx === x && e.ny === y)) return true;
  }
  return false;
}

function boxCanMoveTo(state, x, y) {
  if (!passableBase(state, x, y)) return false;
  if (isExitTile(state, x, y)) return false;
  if (boxAt(state, x, y)) return false;
  if (enemyOccupies(state, x, y)) return false;
  if (keyAt(state, x, y)) return false;
  return true;
}

function tryPushBox(state, bx, by, dir, eventName) {
  const b = boxAt(state, bx, by);
  if (!b) return false;
  const nx = bx + DX[dir];
  const ny = by + DY[dir];
  if (!boxCanMoveTo(state, nx, ny)) return false;
  b.x = nx;
  b.y = ny;
  state.stats.pushes++;
  state.events.push(eventName || 'push');
  return true;
}

function canEnemyEnter(state, x, y) {
  if (!passableBase(state, x, y)) return false;
  if (isExitTile(state, x, y)) return false;
  if (boxAt(state, x, y)) return false;
  return true;
}

function tryMove(state, actor, dir, isPlayer) {
  const tx = actor.tx + DX[dir];
  const ty = actor.ty + DY[dir];
  if (!passableBase(state, tx, ty)) return false;
  if (isExitTile(state, tx, ty)) {
    if (!isPlayer) return false;
    if (!exitOpen(state)) return false;
  }
  if (boxAt(state, tx, ty)) {
    if (!isPlayer) return false;
    if (!tryPushBox(state, tx, ty, dir, 'push')) return false;
  }
  actor.dir = dir;
  actor.nx = tx;
  actor.ny = ty;
  return true;
}

function advanceMover(state, e, speed, isPlayer, chooseDir) {
  if (e.dir === 0) return;
  if (e.nx === e.tx && e.ny === e.ty) {
    e.dir = 0;
    e.prog = 0;
    return;
  }
  e.prog += speed;
  let guard = 0;
  while (e.prog >= UNIT && guard++ < 8) {
    e.prog -= UNIT;
    e.tx = e.nx;
    e.ty = e.ny;
    const d = chooseDir(e);
    if (d !== 0 && tryMove(state, e, d, isPlayer)) {
      // keep the leftover prog for the next segment
    } else {
      e.dir = 0;
      e.nx = e.tx;
      e.ny = e.ty;
      e.prog = 0;
      break;
    }
  }
}

function stepPlayer(state, action) {
  const pl = state.player;
  const p = state.p;
  const want = action && action.dir ? action.dir | 0 : 0;

  if (pl.invuln > 0) pl.invuln--;
  if (pl.shoveCd > 0) pl.shoveCd--;

  if (action && action.dash && pl.shoveCd === 0 && pl.dir === 0 && want !== 0) {
    const bx = pl.tx + DX[want];
    const by = pl.ty + DY[want];
    const b = boxAt(state, bx, by);
    if (b && tryPushBox(state, bx, by, want, 'shove')) {
      pl.shoveCd = p.shove_cooldown_ticks;
      state.stats.shoves++;
      return;
    }
  }

  if (pl.dir !== 0 && want === OPPOSITE[pl.dir]) {
    const tx = pl.tx;
    const ty = pl.ty;
    pl.tx = pl.nx;
    pl.ty = pl.ny;
    pl.nx = tx;
    pl.ny = ty;
    pl.prog = UNIT - pl.prog;
    pl.dir = want;
  } else if (pl.dir === 0 && want !== 0) {
    tryMove(state, pl, want, true);
  }

  advanceMover(state, pl, p.player_speed, true, () => want);
}

function computeDistanceField(state) {
  const w = state.w;
  const dist = state.dist;
  const queue = state.queue;
  dist.fill(-1);
  const start = nearestTile(state.player);
  if (!passableBase(state, start.x, start.y)) return;
  const startIdx = start.y * w + start.x;
  dist[startIdx] = 0;
  let head = 0;
  let tail = 0;
  queue[tail++] = startIdx;
  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    for (let k = 1; k <= 4; k++) {
      const nx = x + DX[k];
      const ny = y + DY[k];
      if (!canEnemyEnter(state, nx, ny)) continue;
      const ni = ny * w + nx;
      if (dist[ni] !== -1) continue;
      dist[ni] = dist[idx] + 1;
      queue[tail++] = ni;
    }
  }
}

function enemyChooseDir(state, e) {
  const w = state.w;
  const here = state.dist[e.ty * w + e.tx];
  if (here !== -1 && here <= state.p.enemy_chase_radius) {
    e.chasing = 1;
    let best = 0;
    let bestDist = here;
    for (let k = 1; k <= 4; k++) {
      const nx = e.tx + DX[k];
      const ny = e.ty + DY[k];
      if (!canEnemyEnter(state, nx, ny)) continue;
      const v = state.dist[ny * w + nx];
      if (v !== -1 && v < bestDist) {
        bestDist = v;
        best = k;
      }
    }
    return best;
  }
  e.chasing = 0;
  const options = [];
  for (let k = 1; k <= 4; k++) {
    if (k === OPPOSITE[e.dir]) continue;
    if (canEnemyEnter(state, e.tx + DX[k], e.ty + DY[k])) options.push(k);
  }
  if (options.length === 0) {
    for (let k = 1; k <= 4; k++) {
      if (canEnemyEnter(state, e.tx + DX[k], e.ty + DY[k])) return k;
    }
    return 0;
  }
  if (e.dir !== 0 && options.indexOf(e.dir) !== -1 && rngInt(state, 4) !== 0) return e.dir;
  return options[rngInt(state, options.length)];
}

function stepEnemies(state) {
  for (const e of state.enemies) {
    if (e.stun > 0) {
      e.stun--;
      e.chasing = 0;
      continue;
    }
    if (e.dir === 0) {
      const d = enemyChooseDir(state, e);
      if (d !== 0) tryMove(state, e, d, false);
    }
    advanceMover(state, e, state.p.enemy_speed, false, (ee) => enemyChooseDir(state, ee));
  }
}

function resolvePickups(state) {
  const t = nearestTile(state.player);
  for (const k of state.keys) {
    if (!k.taken && k.x === t.x && k.y === t.y) {
      k.taken = 1;
      state.collected++;
      state.events.push('pickup');
    }
  }
  if (state.collected >= state.required && isExitTile(state, t.x, t.y)) {
    state.status = 'won';
    state.endReason = 'exit';
    state.events.push('win');
  }
}

function resolveContacts(state) {
  const pl = state.player;
  if (pl.invuln > 0 || state.status !== 'running') return;
  const pp = posOf(pl);
  for (const e of state.enemies) {
    if (e.stun > 0) continue;
    const ep = posOf(e);
    if (Math.abs(ep.x - pp.x) + Math.abs(ep.y - pp.y) < HIT_RANGE) {
      pl.hp--;
      pl.invuln = state.p.invuln_ticks;
      e.stun = state.p.enemy_stun_ticks;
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
  stepEnemies(state);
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

export function observe(state) {
  const pl = state.player;
  const walls = state.walls.slice();
  for (const b of state.boxes) walls[b.y * state.w + b.x] = 1;
  if (state.collected < state.required) walls[state.exit.y * state.w + state.exit.x] = 1;
  const ppos = posOf(pl);
  return {
    w: state.w,
    h: state.h,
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
      pos: [ppos.x, ppos.y],
      dir: pl.dir,
      hp: pl.hp,
      maxHp: state.p.player_hp,
      dashReady: pl.shoveCd === 0 && pl.dir === 0,
      dashTiles: 0,
      invuln: pl.invuln,
    },
    enemies: state.enemies.map((e) => {
      const ep = posOf(e);
      return {
        tile: [e.tx, e.ty],
        next: [e.nx, e.ny],
        pos: [ep.x, ep.y],
        active: e.stun === 0,
        chasing: e.chasing === 1,
      };
    }),
    targets: state.keys.filter((k) => !k.taken).map((k) => ({ tile: [k.x, k.y], kind: 'key' })),
    goal: { tile: [state.exit.x, state.exit.y], open: state.collected >= state.required },
    collected: state.collected,
    required: state.required,
    events: state.events.slice(),
    props: state.boxes.map((b) => ({ tile: [b.x, b.y], kind: 'box' })),
  };
}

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
  mix(state.tick);
  mix(state.rng);
  mix(state.timeLimitTicks);
  mix(state.status === 'running' ? 0 : state.status === 'won' ? 1 : 2);
  mix(state.endReason === 'exit' ? 1 : state.endReason === 'time' ? 2 : state.endReason === 'hp' ? 3 : 0);
  mix(pl.tx); mix(pl.ty); mix(pl.nx); mix(pl.ny); mix(pl.prog); mix(pl.dir);
  mix(pl.hp); mix(pl.invuln); mix(pl.shoveCd);
  for (const e of state.enemies) {
    mix(e.tx); mix(e.ty); mix(e.nx); mix(e.ny); mix(e.prog); mix(e.dir); mix(e.stun); mix(e.chasing);
  }
  for (const b of state.boxes) { mix(b.x); mix(b.y); }
  for (const k of state.keys) mix(k.taken);
  mix(state.collected); mix(state.required);
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function selfTests() {
  const results = [];
  const check = (name, fn) => {
    try {
      const detail = fn();
      results.push({ name: name, pass: detail === true, detail: detail === true ? '' : String(detail) });
    } catch (e) {
      results.push({ name: name, pass: false, detail: String(e && e.message) });
    }
  };
  const baseParams = () => ({
    keys_required: 1,
    player_speed: 500,
    time_limit_s: 3,
    shove_cooldown_ticks: 20,
    player_hp: 2,
    invuln_ticks: 10,
    enemy_count: 0,
    enemy_speed: 100,
    enemy_chase_radius: 8,
    enemy_stun_ticks: 20,
  });

  check('collecting a key opens the exit and reaching it wins', () => {
    const p = baseParams();
    p.keys_required = 1;
    const s = init(p, { grid: ['#######', '#S.c.E#', '#######'] }, 1);
    for (let i = 0; i < 80 && s.status === 'running'; i++) step(s, { dir: 2 });
    return s.status === 'won' && s.endReason === 'exit' && s.collected === 1 ? true : `status=${s.status}/${s.endReason} collected=${s.collected}`;
  });

  check('exit stays closed until enough keys are collected', () => {
    const p = baseParams();
    p.keys_required = 1;
    const s = init(p, { grid: ['#######', '#S.E.c#', '#######'] }, 1);
    for (let i = 0; i < 20 && s.status === 'running'; i++) step(s, { dir: 2 });
    return s.status === 'running' ? true : `status=${s.status}/${s.endReason}`;
  });

  check('running out of time loses', () => {
    const p = baseParams();
    p.time_limit_s = 1;
    const s = init(p, { grid: ['#######', '#S.c.E#', '#######'] }, 1);
    for (let i = 0; i < 100 && s.status === 'running'; i++) step(s, { dir: 0 });
    return s.status === 'lost' && s.endReason === 'time' ? true : `status=${s.status}/${s.endReason}`;
  });

  check('touching an active enemy costs 1 hp', () => {
    const p = baseParams();
    p.enemy_count = 1;
    p.enemy_speed = 0;
    p.player_hp = 2;
    p.invuln_ticks = 0;
    const s = init(p, { grid: ['#######', '#S.D.E#', '#######'] }, 1);
    if (s.enemies.length > 0) s.enemies[0].stun = 0;
    for (let i = 0; i < 20 && s.player.hp === 2 && s.status === 'running'; i++) step(s, { dir: 2 });
    return s.player.hp < 2 ? true : `hp=${s.player.hp}`;
  });

  check('Space shoves the box ahead without moving the player', () => {
    const p = baseParams();
    p.keys_required = 0;
    p.shove_cooldown_ticks = 20;
    const s = init(p, { grid: ['#######', '#SB..E#', '#######'] }, 1);
    step(s, { dir: 2, dash: true });
    return s.boxes[0].x === 3 && s.player.tx === 1 && s.player.shoveCd === 20 ? true : `box=${s.boxes[0].x} px=${s.player.tx} cd=${s.player.shoveCd}`;
  });

  check('walking into a box pushes it exactly one tile until blocked', () => {
    const p = baseParams();
    p.keys_required = 0;
    p.player_speed = 500;
    const s = init(p, { grid: ['########', '#SB.#.E#', '########'] }, 1);
    for (let i = 0; i < 20; i++) step(s, { dir: 2 });
    return s.boxes[0].x === 3 && s.player.tx === 2 ? true : `box=${s.boxes[0].x} px=${s.player.tx}`;
  });

  check('enemies cannot pass through boxes', () => {
    const p = baseParams();
    p.enemy_count = 1;
    p.enemy_speed = 100;
    p.player_hp = 2;
    p.invuln_ticks = 0;
    const s = init(p, { grid: ['########', '#S.B.DE#', '########'] }, 1);
    if (s.enemies.length > 0) s.enemies[0].stun = 0;
    for (let i = 0; i < 60 && s.status === 'running'; i++) step(s, { dir: 0 });
    return s.player.hp === 2 ? true : `hp=${s.player.hp}`;
  });

  return results;
}
