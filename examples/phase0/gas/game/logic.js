// 毒雾实验室 — deterministic rules module.
// All integer math.

export const meta = {
  id: 'toxic-fog-lab',
  contractVersion: 1,
  tickRate: 30,
  actions: { dir: ['none', 'up', 'right', 'down', 'left'], dash: 'boolean' },
};

const UNIT = 1000;
const DX = [0, 0, 1, 0, -1];
const DY = [0, -1, 0, 1, 0];
const OPP = [0, 3, 4, 1, 2];

function parseLevel(level) {
  const rows = level.grid;
  const h = rows.length;
  const w = rows[0].length;
  const walls = new Array(w * h).fill(0);
  let spawn = null;
  let exit = null;
  const cells = [];
  const leaks = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = rows[y][x];
      const idx = y * w + x;
      if (ch === '#') walls[idx] = 1;
      else if (ch === 'S') spawn = { x, y };
      else if (ch === 'E') exit = { x, y };
      else if (ch === 'c') cells.push({ x, y, taken: 0 });
      else if (ch === 'L') leaks.push({ x, y });
    }
  }
  return { w, h, walls, spawn, exit, cells, leaks };
}

function passableStatic(state, x, y) {
  return x >= 0 && y >= 0 && x < state.w && y < state.h && state.walls[y * state.w + x] === 0;
}

function exitOpen(state) {
  return state.collected >= state.required;
}

function passablePlayer(state, x, y) {
  if (!passableStatic(state, x, y)) return false;
  if (x === state.exit.x && y === state.exit.y && !exitOpen(state)) return false;
  return true;
}

function tileOf(e) {
  return e.prog >= UNIT / 2 ? { x: e.nx, y: e.ny } : { x: e.tx, y: e.ty };
}

function posOf(e) {
  return {
    x: e.tx * UNIT + (e.nx - e.tx) * e.prog,
    y: e.ty * UNIT + (e.ny - e.ty) * e.prog,
  };
}

export function init(params, level, seed) {
  const lv = parseLevel(level);
  const w = lv.w;
  const h = lv.h;
  const fog = new Array(w * h).fill(0);
  for (const l of lv.leaks) fog[l.y * w + l.x] = 1;
  const state = {
    tick: 0,
    rng: ((seed >>> 0) ^ 0x9e3779b9) >>> 0,
    status: 'running',
    endReason: '',
    w,
    h,
    walls: lv.walls,
    exit: lv.exit,
    cells: lv.cells,
    leaks: lv.leaks,
    collected: 0,
    required: Math.min(params.samples_required, lv.cells.length),
    timeLimitTicks: params.time_limit_s * meta.tickRate,
    p: { ...params },
    player: {
      tx: lv.spawn.x, ty: lv.spawn.y,
      nx: lv.spawn.x, ny: lv.spawn.y,
      prog: 0, dir: 0,
      hp: params.player_hp,
      invuln: 0,
      purgeCd: 0,
      fogTimer: 0,
    },
    fog,
    fogNextTick: (params.fog_delay_s || 0) * meta.tickRate,
    events: [],
    stats: { purges: 0, poisonHits: 0, collected: 0 },
  };
  return state;
}

function doPurge(state) {
  const pl = state.player;
  if (pl.purgeCd > 0) return;
  const t = tileOf(pl);
  const r = state.p.purge_radius;
  for (let y = t.y - r; y <= t.y + r; y++) {
    for (let x = t.x - r; x <= t.x + r; x++) {
      if (x < 0 || y < 0 || x >= state.w || y >= state.h) continue;
      state.fog[y * state.w + x] = 0;
    }
  }
  pl.purgeCd = state.p.purge_cooldown_ticks;
  pl.invuln = Math.max(pl.invuln, 15);
  state.stats.purges++;
  state.events.push('purge');
}

function advancePlayer(state, want) {
  const pl = state.player;
  const speed = state.p.player_speed;
  if (pl.dir === 0) {
    if (want !== 0 && passablePlayer(state, pl.tx + DX[want], pl.ty + DY[want])) {
      pl.dir = want;
      pl.nx = pl.tx + DX[want];
      pl.ny = pl.ty + DY[want];
      pl.prog = 0;
    } else {
      return;
    }
  } else if (want !== 0 && want === OPP[pl.dir]) {
    const tx = pl.tx;
    const ty = pl.ty;
    pl.tx = pl.nx;
    pl.ty = pl.ny;
    pl.nx = tx;
    pl.ny = ty;
    pl.prog = UNIT - pl.prog;
    pl.dir = want;
  }
  pl.prog += speed;
  if (pl.prog >= UNIT) {
    pl.prog -= UNIT;
    pl.tx = pl.nx;
    pl.ty = pl.ny;
    if (want !== 0 && passablePlayer(state, pl.tx + DX[want], pl.ty + DY[want])) {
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

function resolvePickups(state) {
  const t = tileOf(state.player);
  for (const c of state.cells) {
    if (!c.taken && c.x === t.x && c.y === t.y) {
      c.taken = 1;
      state.collected++;
      state.stats.collected++;
      state.events.push('pickup');
    }
  }
  if (state.collected >= state.required && t.x === state.exit.x && t.y === state.exit.y) {
    state.status = 'won';
    state.endReason = 'exit';
    state.events.push('win');
  }
}

function resolveFogDamage(state) {
  const pl = state.player;
  const t = tileOf(pl);
  const idx = t.y * state.w + t.x;
  if (state.fog[idx] === 1 && pl.invuln === 0) {
    pl.fogTimer++;
    if (pl.fogTimer >= state.p.fog_damage_interval) {
      pl.hp--;
      pl.fogTimer = 0;
      pl.invuln = state.p.invuln_ticks;
      state.stats.poisonHits++;
      state.events.push('poison');
      if (pl.hp <= 0) {
        state.status = 'lost';
        state.endReason = 'poison';
        state.events.push('lose');
      }
    }
  } else {
    pl.fogTimer = 0;
  }
}

function spreadFog(state) {
  const w = state.w;
  const h = state.h;
  const snapshot = state.fog.slice();
  let changed = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (snapshot[idx] !== 1) continue;
      for (let d = 1; d <= 4; d++) {
        const nx = x + DX[d];
        const ny = y + DY[d];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const nidx = ny * w + nx;
        if (state.walls[nidx] === 1) continue;
        if (state.fog[nidx] === 0) {
          state.fog[nidx] = 1;
          changed++;
        }
      }
    }
  }
  if (changed > 0) state.events.push('fog');
}

export function step(state, action) {
  if (state.status !== 'running') return state;
  state.events.length = 0;
  const pl = state.player;
  if (pl.invuln > 0) pl.invuln--;
  if (pl.purgeCd > 0) pl.purgeCd--;
  const want = action && action.dir ? action.dir | 0 : 0;
  if (action && action.dash) {
    doPurge(state);
  }
  advancePlayer(state, want);
  resolvePickups(state);
  if (state.status === 'running') resolveFogDamage(state);
  state.tick++;
  if (state.status === 'running' && state.tick >= state.fogNextTick) {
    spreadFog(state);
    state.fogNextTick += state.p.fog_interval_ticks;
  }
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
  if (state.collected < state.required) {
    walls[state.exit.y * state.w + state.exit.x] = 1;
  }
  const pp = posOf(pl);
  const props = [];
  for (const l of state.leaks) {
    props.push({ tile: [l.x, l.y], kind: 'leak' });
  }
  for (let y = 0; y < state.h; y++) {
    for (let x = 0; x < state.w; x++) {
      if (state.fog[y * state.w + x] === 1) {
        props.push({ tile: [x, y], kind: 'fog' });
      }
    }
  }
  return {
    w: state.w,
    h: state.h,
    walls,
    tick: state.tick,
    tickRate: meta.tickRate,
    timeLeftTicks: Math.max(0, state.timeLimitTicks - state.tick),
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
      dashReady: pl.purgeCd === 0,
      dashTiles: 0,
      invuln: pl.invuln,
    },
    enemies: [],
    targets: state.cells.filter((c) => !c.taken).map((c) => ({ tile: [c.x, c.y], kind: 'sample' })),
    goal: { tile: [state.exit.x, state.exit.y], open: state.collected >= state.required },
    collected: state.collected,
    required: state.required,
    events: state.events.slice(),
    props,
  };
}

export function hashState(state) {
  let h = 0x811c9dc5;
  const mix = (v) => {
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
  mix(state.status === 'running' ? 0 : state.status === 'won' ? 1 : 2);
  const pl = state.player;
  mix(pl.tx); mix(pl.ty); mix(pl.nx); mix(pl.ny); mix(pl.prog); mix(pl.dir);
  mix(pl.hp); mix(pl.invuln); mix(pl.purgeCd); mix(pl.fogTimer);
  mix(state.collected); mix(state.required); mix(state.fogNextTick);
  const p = state.p;
  mix(p.samples_required); mix(p.player_speed); mix(p.player_hp); mix(p.invuln_ticks);
  mix(p.fog_interval_ticks); mix(p.fog_damage_interval); mix(p.purge_radius);
  mix(p.purge_cooldown_ticks); mix(p.fog_delay_s); mix(p.time_limit_s);
  for (const c of state.cells) mix(c.taken);
  for (let i = 0; i < state.fog.length; i++) mix(state.fog[i]);
  for (let i = 0; i < state.endReason.length; i++) mix(state.endReason.charCodeAt(i));
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function selfTests() {
  const base = {
    samples_required: 1,
    player_speed: 500,
    player_hp: 5,
    invuln_ticks: 0,
    fog_interval_ticks: 120,
    fog_damage_interval: 6,
    purge_radius: 1,
    purge_cooldown_ticks: 30,
    fog_delay_s: 100,
    time_limit_s: 10,
  };
  const results = [];
  const check = (name, fn) => {
    try {
      const detail = fn();
      results.push({ name, pass: detail === true, detail: detail === true ? '' : String(detail) });
    } catch (e) {
      results.push({ name, pass: false, detail: String(e && e.message ? e.message : e) });
    }
  };
  check('win path: collect then reach exit', () => {
    const lv = { grid: ['#######', '#S.c.E#', '#######'] };
    const s = init({ ...base, samples_required: 1, time_limit_s: 10 }, lv, 1);
    for (let i = 0; i < 60 && s.status === 'running'; i++) step(s, { dir: 2 });
    return s.status === 'won' && s.endReason === 'exit' ? true : 'status=' + s.status + '/' + s.endReason;
  });
  check('exit closed before enough samples', () => {
    const lv = { grid: ['#######', '#S.E.c#', '#######'] };
    const s = init({ ...base, samples_required: 1, time_limit_s: 10 }, lv, 1);
    for (let i = 0; i < 6; i++) step(s, { dir: 2 });
    return s.status === 'running' && s.collected === 0 ? true : 'status=' + s.status + ' collected=' + s.collected;
  });
  check('timeout loses', () => {
    const lv = { grid: ['#######', '#S.c.E#', '#######'] };
    const s = init({ ...base, time_limit_s: 1 }, lv, 1);
    for (let i = 0; i < 60 && s.status === 'running'; i++) step(s, { dir: 0 });
    return s.status === 'lost' && s.endReason === 'time' ? true : 'status=' + s.status + '/' + s.endReason;
  });
  check('fog damages the player', () => {
    const lv = { grid: ['########', '#SL.c.E#', '########'] };
    const s = init({ ...base, samples_required: 1, player_hp: 5, player_speed: 100, fog_damage_interval: 6, invuln_ticks: 0, fog_delay_s: 100 }, lv, 1);
    for (let i = 0; i < 20; i++) step(s, { dir: 2 });
    return s.player.hp < 5 ? true : 'hp=' + s.player.hp;
  });
  check('action button purges fog and grants invulnerability', () => {
    const lv = { grid: ['########', '#SL.c.E#', '########'] };
    const s = init({ ...base, purge_radius: 1, purge_cooldown_ticks: 30 }, lv, 1);
    const idx = s.player.ty * s.w + s.player.tx;
    s.fog[idx] = 1;
    step(s, { dir: 0, dash: true });
    return s.fog[idx] === 0 && s.player.invuln > 0 && s.player.purgeCd > 0 ? true : 'fog=' + s.fog[idx] + ' inv=' + s.player.invuln + ' cd=' + s.player.purgeCd;
  });
  check('signature mechanic: fog spreads over time', () => {
    const lv = { grid: ['########', '#SL.c.E#', '########'] };
    const s = init({ ...base, fog_delay_s: 0, fog_interval_ticks: 5, player_hp: 9, fog_damage_interval: 60, time_limit_s: 10 }, lv, 1);
    let before = 0;
    for (let i = 0; i < s.fog.length; i++) before += s.fog[i];
    for (let i = 0; i < 12 && s.status === 'running'; i++) step(s, { dir: 0 });
    let after = 0;
    for (let i = 0; i < s.fog.length; i++) after += s.fog[i];
    return after > before ? true : 'before=' + before + ' after=' + after;
  });
  return results;
}
