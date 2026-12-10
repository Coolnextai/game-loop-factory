// 冰原点火 (Ignite the Ice): the second example game of the adventure3d family.
// The Earth is being pushed away from the sun. Its surface is frozen; heat
// lives only around the furnaces that push it. Jupiter is near: its pull
// grows minute by minute (every body falls harder) and every 40 s its tide
// drops gravity for 4 s, lifting loose ice into the air. Light the three dead
// furnaces with the cores you carry before the pull reaches 1.8x.
//
// The world's own physics is the game: the pull is the clock and changes
// where you can climb; the tide is the window for big leaps; each lit furnace
// pushes the pull back, grows a zone you can live in, melts the ice near it
// and shakes the Earth hard enough to drop the bridges it was built over.
// Verbs: leap (a), haul (b), thaw (x, hold), anchor (y, hold).
import * as E from './engine/index.js';

export const meta = {
  id: 'ignite-the-ice',
  contract: 'adventure3d/1',
  engine: '0.2.0',
  tickRate: E.TICK_RATE,
  verbs: ['leap', 'haul', 'thaw', 'anchor'],
  controls: { a: '跳', b: '扛起 / 放下 / 装进炉子', x: '化冰（按住）', y: '锚定（按住）' },
  maxTicks: E.TICK_RATE * 60 * 20,
};

// Named states of the world the tests and the movement probe can put a game in.
// A recurring phase comes back on its own (its moves count for reaching places);
// a one-way phase is where the game drifts to (reported, so the design sees what closes).
export const phases = [
  { id: 'tide', name: '潮汐', recurs: true },
  { id: 'late', name: '引力 1.6 倍', recurs: false },
];

export function setPhase(state, id) {
  if (id === 'tide') state.tide = { phase: 'surge', t: Math.round(state.cfg.tideLen * E.TICK_RATE) };
  if (id === 'late') state.pull = 1.6;
  return state;
}

const num = (p, k, d) => (Number.isFinite(p?.[k]) ? p[k] : d);
const SAFE_EVERY = 15;
const INVULN = 45;
// where Jupiter hangs in the sky, and the way its tide drags things across the ground
const JUPITER = [0.55, 0.2, -0.72];
const DRAG = E.norm([JUPITER[0], 0, JUPITER[2]]);

export function init(params, spec, seed) {
  const world = E.loadWorld(spec);
  const cfg = {
    speed: num(params, 'player_speed', 5.5),
    jump: num(params, 'jump_speed', 9),
    carrySlow: num(params, 'carry_speed_pct', 60) / 100,
    pullPerMin: num(params, 'pull_per_minute', 0.06),
    pullDrop: num(params, 'pull_drop_per_furnace', 0.2),
    pullMin: 0.85,
    pullLose: num(params, 'pull_lose', 1.8),
    tidePeriod: num(params, 'tide_period_s', 40),
    tideWarn: num(params, 'tide_warn_s', 3),
    tideLen: num(params, 'tide_len_s', 4),
    tideGrav: num(params, 'tide_gravity', 0.3),
    tideDrag: num(params, 'tide_drag', 1.5),
    firstTide: num(params, 'first_tide_s', 25),
    cold: num(params, 'cold_per_s', 4),
    warmGain: 30,
    thawCost: num(params, 'thaw_cost', 30),
    thawTicks: Math.round(num(params, 'thaw_s', 1.5) * E.TICK_RATE),
    heatMax: num(params, 'furnace_heat_m', 16),
    heatGrowS: 8,
    iceMeltS: 6,
    blastEvery: 5 * E.TICK_RATE,
    blastWarn: E.TICK_RATE,
    blastLen: Math.round(0.8 * E.TICK_RATE),
    blastR: 4,
    maxHp: Math.round(num(params, 'max_hp', 3)),
  };
  const state = {
    worldId: world.id,
    rng: E.seedRng(seed),
    tick: 0,
    cfg,
    status: 'running',
    endReason: null,
    pull: 1,
    tide: { phase: 'calm', t: Math.round((cfg.firstTide - cfg.tideWarn) * E.TICK_RATE) },
    player: {
      body: E.makeBody({ pos: world.spawn, r: 0.4, h: 1.7 }),
      yaw: Math.PI, mode: 'walk', hp: cfg.maxHp, warmth: 100, invuln: 0,
      carrying: null, anchored: false, thaw: null, coldTicks: 0,
      safe: world.spawn.slice(), warm: world.spawn.slice(), knockouts: 0,
    },
    furnaces: E.objectsOfKind(world, 'furnace').map((o) => ({ id: o.id, label: o.props.label || '推进炉', pos: o.pos.slice(), size: o.size.slice(), lit: false, litAt: 0, heat: 0 })),
    ice: E.objectsOfKind(world, 'ice').map((o) => ({ id: o.id, pos: o.pos.slice(), size: o.size.slice(), holds: o.props.holds || null, melt: 0 })),
    bridges: E.objectsOfKind(world, 'bridge').map((o) => ({ id: o.id, pos: o.pos.slice(), size: o.size.slice(), quake: o.props.quake || null })),
    cells: [],
    shards: [],
    gone: [],
    events: [],
  };
  const frozen = state.ice.map((i) => i.holds).filter(Boolean);
  state.cells = E.objectsOfKind(world, 'cell').map((o) => ({ id: o.id, pos: o.pos.slice(), home: o.pos.slice(), frozen: frozen.includes(o.id), used: false }));
  for (const f of E.objectsOfKind(world, 'shards')) {
    const n = Math.max(1, Math.min(8, Math.round(f.props.count ?? 4)));
    for (let i = 0; i < n; i++) {
      const a = E.rand(state) * Math.PI * 2;
      const r = 0.5 + E.rand(state) * 1.5;
      const x = f.pos[0] + Math.sin(a) * r; const z = f.pos[2] + Math.cos(a) * r;
      const home = [x, E.topAt(world, x, z), z];
      state.shards.push({
        id: `${f.id}-${i}`, field: [f.pos[0], f.pos[1], f.pos[2]], orbit: a, ring: 2 + (i % 3) * 1.5, lift: 3 + (i % 3) * 1.5,
        body: E.makeBody({ pos: home, r: 0.35, h: 0.6, step: 0.3 }), state: 'rest', melted: false,
      });
    }
  }
  return state;
}

const emit = (state, e) => { state.events.push(e); };
const litCount = (state) => state.furnaces.filter((f) => f.lit).length;
const surging = (state) => state.tide.phase === 'surge';
const gravityNow = (state) => (surging(state) ? state.cfg.tideGrav : state.pull);

// heat: the hatch (props.heat m) and every lit furnace (its heat grows to heatMax)
function heatAt(state, world, p) {
  for (const h of E.objectsOfKind(world, 'hatch')) {
    if (E.distXZ(p, h.pos) <= (h.props.heat ?? 9) && Math.abs(p[1] - h.pos[1]) < 8) return true;
  }
  for (const f of state.furnaces) {
    if (f.lit && E.distXZ(p, f.pos) <= f.heat && Math.abs(p[1] - f.pos[1]) < 8) return true;
  }
  return false;
}

function hurt(state, from, amount) {
  const pl = state.player;
  if (pl.invuln > 0) return false;
  pl.hp -= amount;
  pl.invuln = INVULN;
  if (from && !pl.anchored) {
    const away = E.norm([pl.body.pos[0] - from[0], 0, pl.body.pos[2] - from[2]]);
    pl.body.vel[0] = away[0] * 7;
    pl.body.vel[2] = away[2] * 7;
    pl.body.vel[1] = Math.max(pl.body.vel[1], 3);
  }
  emit(state, 'hit');
  return true;
}

function dropCarried(state, world, at) {
  const pl = state.player;
  const cell = state.cells.find((c) => c.id === pl.carrying);
  pl.carrying = null;
  if (!cell) return;
  const safe = at[1] > -2 && E.materialAt(world, at[0], at[2]) !== 'abyss';
  cell.pos = safe ? [at[0], at[1], at[2]] : cell.home.slice();
  if (safe) cell.home = cell.pos.slice();
}

function knockout(state, world) {
  const pl = state.player;
  if (pl.carrying) dropCarried(state, world, pl.body.pos);
  pl.knockouts++;
  pl.hp = state.cfg.maxHp;
  pl.warmth = 100;
  pl.body.pos = pl.warm.slice();
  pl.body.vel = [0, 0, 0];
  pl.safe = pl.warm.slice();
  pl.invuln = INVULN;
  pl.thaw = null;
  state.pull += 0.05;
  emit(state, 'knockout');
}

function nearAbyss(world, p) {
  for (const [dx, dz] of [[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]]) {
    if (E.materialAt(world, p[0] + dx, p[2] + dz) === 'abyss') return true;
  }
  return false;
}

// the ice a worker facing it can reach: its box within 2 m, in front
function iceInFront(state, pl) {
  const b = pl.body; const f = E.forward(pl.yaw);
  let best = null; let bestD = Infinity;
  for (const ice of state.ice) {
    if (state.gone.includes(ice.id)) continue;
    if (!E.touchingObject(b, ice, 2)) continue;
    const cx = E.clamp(b.pos[0], ice.pos[0] - ice.size[0] / 2, ice.pos[0] + ice.size[0] / 2);
    const cz = E.clamp(b.pos[2], ice.pos[2] - ice.size[2] / 2, ice.pos[2] + ice.size[2] / 2);
    const dx = cx - b.pos[0]; const dz = cz - b.pos[2]; const d = Math.hypot(dx, dz);
    if (d > 0.05 && (dx * f[0] + dz * f[2]) / d < 0.3) continue;
    if (d < bestD) { best = ice; bestD = d; }
  }
  return best;
}

function melt(state, ice) {
  if (state.gone.includes(ice.id)) return;
  state.gone.push(ice.id);
  ice.melt = 1;
  emit(state, `melt:${ice.id}`);
  const cell = state.cells.find((c) => c.id === ice.holds);
  if (cell) { cell.frozen = false; emit(state, `freed:${cell.id}`); }
}

function ignite(state, world, furnace) {
  furnace.lit = true;
  furnace.litAt = state.tick;
  emit(state, `ignite:${furnace.id}`);
  state.pull = Math.max(state.cfg.pullMin, state.pull - state.cfg.pullDrop);
  // the push shakes the Earth: what was built over the gaps it shakes comes down
  for (const br of state.bridges) {
    if (br.quake === furnace.id && !state.gone.includes(br.id)) { state.gone.push(br.id); emit(state, `collapse:${br.id}`); }
  }
  emit(state, 'quake');
}

function stepPlayer(state, world, inp) {
  const pl = state.player;
  const b = pl.body;
  const c = state.cfg;
  if (pl.invuln > 0) pl.invuln--;
  const tide = surging(state);

  // anchor: hold y on the ground; you stay put
  if (inp.pressed.y && b.onGround) emit(state, 'verb:anchor');
  pl.anchored = inp.held.y && b.onGround;

  // haul: lift a core, set it down, or push it into a dead furnace
  if (inp.pressed.b) {
    emit(state, 'verb:haul');
    if (pl.carrying) {
      const furnace = state.furnaces.find((f) => !f.lit && E.touchingObject(b, f, 1.4));
      if (furnace) {
        const cell = state.cells.find((x) => x.id === pl.carrying);
        if (cell) cell.used = true;
        pl.carrying = null;
        ignite(state, world, furnace);
      } else {
        dropCarried(state, world, b.pos);
        emit(state, 'drop');
      }
    } else {
      const cell = state.cells.find((x) => !x.used && !x.frozen && E.distXZ(x.pos, b.pos) < 1.6 && Math.abs(x.pos[1] - b.pos[1]) < 2);
      if (cell) { pl.carrying = cell.id; emit(state, `pickup:${cell.id}`); }
    }
  }
  const carrying = !!pl.carrying;

  // thaw: hold x facing ice; the warmth is paid when the melting starts
  if (inp.pressed.x) emit(state, 'verb:thaw');
  if (inp.held.x) {
    const ice = iceInFront(state, pl);
    if (!ice) pl.thaw = null;
    else if (!pl.thaw || pl.thaw.id !== ice.id) {
      if (pl.warmth >= c.thawCost) { pl.warmth -= c.thawCost; pl.thaw = { id: ice.id, t: 0 }; emit(state, 'thawing'); }
      else if (inp.pressed.x) emit(state, 'too-cold');
    } else if (++pl.thaw.t >= c.thawTicks) {
      melt(state, ice);
      pl.thaw = null;
    }
  } else pl.thaw = null;

  // facing follows the stick
  const still = pl.anchored || !!pl.thaw;
  if (inp.moving && !still) pl.yaw = E.turnToward(pl.yaw, Math.atan2(inp.move[0], inp.move[1]), 12 * E.DT);

  // leap: the pull decides how high; a core is too heavy except in a tide
  if (inp.pressed.a && b.onGround && !still) {
    if (!carrying || tide) {
      b.vel[1] = c.jump;
      b.onGround = false;
      emit(state, 'verb:leap');
    } else emit(state, 'too-heavy');
  }

  // walking, with the tide's drag on anyone standing unanchored
  const sp = still ? 0 : c.speed * (carrying ? c.carrySlow : 1);
  let tx = inp.move[0] * sp; let tz = inp.move[1] * sp;
  if (tide && b.onGround && !pl.anchored) { tx += DRAG[0] * c.tideDrag; tz += DRAG[2] * c.tideDrag; }
  if (pl.anchored) { b.vel[0] = 0; b.vel[2] = 0; } else {
    const accel = (b.onGround ? 45 : 10) * E.DT;
    b.vel[0] = E.approach(b.vel[0], tx, accel);
    b.vel[2] = E.approach(b.vel[2], tz, accel);
  }
  b.grav = gravityNow(state);
  E.moveBody(world, b, [], E.DT, state.gone);
  pl.mode = pl.thaw ? 'thaw' : pl.anchored ? 'anchor' : !b.onGround ? 'air' : carrying ? 'carry' : 'walk';

  // the crevasse: 1 hp, back to the last safe ground
  if (b.onGround && E.materialAt(world, b.pos[0], b.pos[2]) === 'abyss') {
    pl.hp -= 1;
    b.pos = pl.safe.slice();
    b.vel = [0, 0, 0];
    pl.invuln = INVULN;
    emit(state, 'fell');
  } else if (b.onGround && state.tick % SAFE_EVERY === 0 && !nearAbyss(world, b.pos)) pl.safe = b.pos.slice();

  // warmth: heat zones give it, the cold takes it unless you carry a core
  if (heatAt(state, world, b.pos)) {
    pl.warmth = Math.min(100, pl.warmth + c.warmGain * E.DT);
    pl.coldTicks = 0;
    if (b.onGround && state.tick % SAFE_EVERY === 0) pl.warm = b.pos.slice();
  } else if (!carrying) {
    pl.warmth = Math.max(0, pl.warmth - c.cold * E.DT);
    if (pl.warmth <= 0 && ++pl.coldTicks % 60 === 0) { pl.hp -= 1; emit(state, 'frost'); }
  }
  if (pl.hp <= 0) knockout(state, world);
}

function stepFurnaces(state, world) {
  const c = state.cfg;
  const pl = state.player;
  for (const f of state.furnaces) {
    if (!f.lit) continue;
    f.heat = Math.min(c.heatMax, f.heat + c.heatMax / (c.heatGrowS * E.TICK_RATE));
    const k = (state.tick - f.litAt) % c.blastEvery;
    if (k === c.blastEvery - c.blastLen) emit(state, `blast:${f.id}`);
    if (k >= c.blastEvery - c.blastLen && E.distXZ(pl.body.pos, f.pos) < c.blastR && Math.abs(pl.body.pos[1] - f.pos[1]) < 6) hurt(state, f.pos, 1);
  }
  // heat melts the ice it reaches
  for (const ice of state.ice) {
    if (state.gone.includes(ice.id)) continue;
    if (state.furnaces.some((f) => f.lit && E.distXZ(ice.pos, f.pos) <= f.heat)) {
      ice.melt += 1 / (c.iceMeltS * E.TICK_RATE);
      if (ice.melt >= 1) melt(state, ice);
    }
  }
}

function stepShards(state, world) {
  const pl = state.player;
  const phase = state.tide.phase;
  for (const s of state.shards) {
    if (s.melted) continue;
    const sb = s.body;
    if (phase === 'surge') {
      // lifted: they circle their drift in the air
      s.state = 'fly';
      s.orbit += 1.4 * E.DT;
      const goal = [s.field[0] + Math.sin(s.orbit) * s.ring, s.field[1] + s.lift, s.field[2] + Math.cos(s.orbit) * s.ring];
      sb.grav = 0;
      sb.vel = [(goal[0] - sb.pos[0]) * 3, (goal[1] - sb.pos[1]) * 3, (goal[2] - sb.pos[2]) * 3];
    } else {
      if (s.state === 'fly') s.state = 'fall';
      sb.grav = 1.5;
      sb.vel[0] *= 0.9; sb.vel[2] *= 0.9;
      if (s.state === 'fall' && sb.onGround) { s.state = 'rest'; emit(state, 'shards-land'); }
      if (s.state === 'rest' || s.state === 'warn') s.state = phase === 'warn' ? 'warn' : 'rest';
    }
    E.moveBody(world, sb, [], E.DT, state.gone);
    const flying = s.state === 'fly' || (s.state === 'fall' && sb.vel[1] < -2);
    if (flying && E.touching(sb, pl.body, 0.15)) {
      if (pl.anchored) { if (s.state === 'fall') emit(state, 'bounce'); }
      else if (hurt(state, sb.pos, 1)) emit(state, 'shard-hit');
    }
    if (heatAt(state, world, sb.pos)) { s.melted = true; emit(state, 'shard-melt'); }
  }
}

function stepTide(state) {
  const c = state.cfg;
  const t = state.tide;
  if (--t.t > 0) return;
  if (t.phase === 'calm') { t.phase = 'warn'; t.t = Math.round(c.tideWarn * E.TICK_RATE); emit(state, 'tide-warn'); }
  else if (t.phase === 'warn') { t.phase = 'surge'; t.t = Math.round(c.tideLen * E.TICK_RATE); emit(state, 'tide'); }
  else { t.phase = 'calm'; t.t = Math.round((c.tidePeriod - c.tideWarn - c.tideLen) * E.TICK_RATE); emit(state, 'tide-end'); }
}

export function step(state, action) {
  if (state.status !== 'running') return state;
  const world = E.worldOf(state);
  const inp = E.readInput(state, action);
  state.events = [];
  state.tick++;
  state.pull += state.cfg.pullPerMin / (60 * E.TICK_RATE);
  stepTide(state);
  stepPlayer(state, world, inp);
  stepFurnaces(state, world);
  stepShards(state, world);
  // a carried core rides on your shoulder
  const pl = state.player;
  const carried = state.cells.find((x) => x.id === pl.carrying);
  if (carried) carried.pos = [pl.body.pos[0], pl.body.pos[1] + 1.75, pl.body.pos[2]];

  if (state.furnaces.length && litCount(state) === state.furnaces.length) {
    state.status = 'won';
    state.endReason = 'escaped';
    emit(state, 'win');
  } else if (state.pull >= state.cfg.pullLose) {
    state.status = 'lost';
    state.endReason = 'captured';
    emit(state, 'captured');
  }
  return state;
}

const MESSAGES = {
  'tide-warn': '冰屑在颤：潮汐要来了',
  tide: '潮汐！重力只剩三成，跳！',
  'tide-end': '重力回来了',
  'too-heavy': '扛着炉芯跳不起来，等潮汐',
  'too-cold': '体温不够化冰（要 30）',
  fell: '掉进裂谷 −1，回到崖边',
  frost: '冻伤 −1',
  knockout: '倒下了，在最后的暖处醒来；木星又近了一点',
  quake: '推进炉点着了，大地一震',
  'shard-hit': '被冰屑砸中 −1',
  bounce: '冰屑从锚定的靴子上弹开',
};

export function observe(state) {
  const world = E.worldOf(state);
  const pl = state.player;
  const b = pl.body;
  const entities = [];
  for (const s of state.shards) {
    if (s.melted) continue;
    entities.push({ id: s.id, kind: 'shards', pos: s.body.pos.slice(), yaw: s.orbit, size: [0.7, 0.6, 0.7], hostile: true, state: s.state, color: '#e4f4ff' });
  }
  for (const cell of state.cells) {
    if (cell.used) continue;
    entities.push({ id: cell.id, kind: 'cell', pos: cell.pos.slice(), yaw: 0, size: [0.8, 1, 0.8], hostile: false, state: cell.id === pl.carrying ? 'carried' : cell.frozen ? 'frozen' : 'free', color: '#ffb347' });
  }
  for (const ice of state.ice) {
    if (state.gone.includes(ice.id)) continue;
    entities.push({ id: ice.id, kind: 'ice', pos: ice.pos.slice(), yaw: 0, size: ice.size.slice(), hostile: false, state: ice.melt > 0 || pl.thaw?.id === ice.id ? 'melting' : 'solid', color: ice.melt > 0.5 ? '#d6eef9' : '#a8d8ef' });
  }
  for (const br of state.bridges) {
    if (state.gone.includes(br.id)) continue;
    entities.push({ id: br.id, kind: 'bridge', pos: br.pos.slice(), yaw: 0, size: br.size.slice(), hostile: false, state: 'standing', color: '#9fb4c4' });
  }
  for (const f of state.furnaces) {
    const k = f.lit ? (state.tick - f.litAt) % state.cfg.blastEvery : 0;
    const blast = f.lit && k >= state.cfg.blastEvery - state.cfg.blastLen;
    const warn = f.lit && !blast && k >= state.cfg.blastEvery - state.cfg.blastLen - state.cfg.blastWarn;
    entities.push({ id: f.id, kind: 'furnace', pos: f.pos.slice(), yaw: 0, size: f.size.slice(), hostile: f.lit, state: blast ? 'blast' : warn ? 'warn' : f.lit ? 'lit' : 'dead', color: blast ? '#fff1c1' : f.lit ? '#ff8c42' : '#4b5563' });
  }
  const objectives = state.furnaces.map((f) => ({ id: f.id, label: `点着${f.label}`, pos: f.pos.slice(), done: f.lit }));
  const messages = [];
  for (const e of state.events) {
    if (MESSAGES[e]) messages.push(MESSAGES[e]);
    else if (e.startsWith('freed:')) messages.push('冰化了，里面的炉芯能扛了');
    else if (e.startsWith('collapse:')) messages.push('冰桥塌进了裂谷');
    else if (e.startsWith('pickup:')) messages.push('扛起炉芯：走得慢，但不怕冷');
  }
  const t = state.tide;
  const region = E.regionAt(world, b.pos[0], b.pos[2]);
  return {
    tick: state.tick,
    tickRate: E.TICK_RATE,
    status: state.status,
    endReason: state.endReason,
    player: {
      pos: b.pos.slice(), vel: b.vel.slice(), yaw: pl.yaw, radius: b.r, height: b.h,
      hp: pl.hp, maxHp: state.cfg.maxHp, onGround: b.onGround, mode: pl.mode, invuln: pl.invuln,
    },
    resources: [{ id: 'warmth', name: '体温', value: Math.round(pl.warmth), max: 100 }],
    abilities: ['leap', 'haul', 'thaw', 'anchor'],
    entities,
    objectives,
    goal: { label: '点着全部推进炉，挣脱木星', done: state.status === 'won' },
    region: region ? region.name : null,
    events: state.events.slice(),
    messages,
    hud: [
      { label: '引力', value: `×${state.pull.toFixed(2)}` },
      { label: '潮汐', value: t.phase === 'surge' ? '现在！' : t.phase === 'warn' ? '将至' : `${Math.ceil(t.t / E.TICK_RATE)} 秒` },
      { label: '推进炉', value: `${litCount(state)}/${state.furnaces.length}` },
    ],
    // Jupiter grows as it nears; the sky turns violet in a tide
    sky: {
      color: t.phase === 'surge' ? '#4a2f5c' : t.phase === 'warn' ? '#2c2540' : '#1b2230',
      light: t.phase === 'surge' ? 0.45 : 0.6,
      bodies: [
        { id: 'jupiter', dir: JUPITER, size: 10 + (state.pull - 0.85) * 28 + (t.phase === 'surge' ? 2 : 0), color: '#d4a373' },
        { id: 'sun', dir: [-0.6, 0.12, 0.75], size: 1.5, color: '#fff6d8' },
      ],
    },
  };
}

export function status(state) {
  return state.status;
}

// nothing is granted along the way: the world changes instead
export function unlockAll(state) {
  return state;
}

export function hashState(state) {
  return E.hashValue(state);
}

// ---------------------------------------------------------------- self tests

function tinyWorld(extra = {}) {
  return {
    size: [16, 16], cell: 2, waterLevel: -100, quantize: 0.5,
    base: { height: 1, material: 'ice' },
    materials: { ice: { color: '#cfe0ea' }, abyss: { color: '#18202c' } },
    ops: [], objects: [], regions: [], spawn: [16, 16],
    ...extra,
  };
}

function run(state, n, action = {}) {
  for (let i = 0; i < n; i++) step(state, typeof action === 'function' ? action(i, state) : action);
  return state;
}

function check(name, fn) {
  try {
    const detail = fn();
    return { name, pass: detail === true, detail: detail === true ? '' : String(detail) };
  } catch (e) {
    return { name, pass: false, detail: `threw: ${E.errorWhere(e)}` };
  }
}

// Skill moments: small scenes where the timing of the player's acts decides the outcome.
// The sandbox plays each as written, with nothing pressed, and with its timing shifted.
export const moments = [
  {
    id: 'tide-leap', name: '趁潮汐跳过冰裂', core: 'tide', ticks: 240,
    // a 10 m crevasse, too wide for a jump at the normal pull; the tide comes in 1 s
    setup(params) {
      const s = init(params, tinyWorld({ size: [32, 16], spawn: [12, 16], objects: [FURNACE('far', 60, 28)], ops: [{ op: 'rect', min: [24, 0], max: [34, 32], height: -6, mode: 'set', material: 'abyss' }] }), 1);
      s.tide = { phase: 'warn', t: 30 };
      return s;
    },
    // wait out the warning, run for the edge, leap at it while gravity is low
    input: (t) => (t < 20 ? {} : { move: [1, 0], a: t >= 66 && t < 69 }),
    done: (s) => s.player.body.pos[0] > 34 && s.player.hp === s.cfg.maxHp,
  },
  {
    id: 'anchor-shards', name: '锚定躲过飞冰，再走出冰群', core: 'tide', ticks: 270,
    // standing where the loose ice circles when the tide lifts it; get out the far side unhurt
    setup(params) {
      const s = init(params, tinyWorld({ objects: [{ id: 'sh', kind: 'shards', pos: [16, 16], size: [3, 0.3, 3], solid: false, props: { count: 6 } }, FURNACE('far', 28, 4)] }), 1);
      s.player.body.pos = [16 + s.shards[0].ring, 1, 16];
      s.tide = { phase: 'warn', t: 30 };
      return s;
    },
    // anchor before the lift, hold through the fall, then walk out
    input: (t) => (t < 175 ? { y: t >= 20 } : { move: [1, 0] }),
    done: (s) => s.player.hp === s.cfg.maxHp && s.player.body.pos[0] > 26,
  },
];

const FURNACE = (id, x, z) => ({ id, kind: 'furnace', pos: [x, z], size: [4, 5, 4] });
const CELL = (id, x, z) => ({ id, kind: 'cell', pos: [x, z], size: [0.8, 1, 0.8], solid: false });
const calm = (s) => { s.tide = { phase: 'calm', t: 99999 }; return s; };

export function selfTests() {
  const p = {};
  return [
    check('the pull grows with time, a lit furnace pushes it back, and at its limit the game is lost', () => {
      const s = calm(init({ pull_per_minute: 0.6 }, tinyWorld({ objects: [FURNACE('f1', 24, 16), FURNACE('f2', 8, 8)] }), 1));
      run(s, 600);
      const grown = s.pull;
      ignite(s, E.worldOf(s), s.furnaces[0]);
      const pushed = s.pull;
      s.pull = 1.799;
      run(s, 30);
      return grown > 1.15 && Math.abs(pushed - (grown - 0.2)) < 1e-6 && s.status === 'lost' ? true : `grown ${grown.toFixed(3)}, pushed ${pushed.toFixed(3)}, status ${s.status}`;
    }),
    check('a tide warns first, then drops gravity, then gravity comes back', () => {
      const s = init(p, tinyWorld(), 1);
      s.tide = { phase: 'calm', t: 2 };
      const seen = [];
      run(s, 300, (i, st) => { if (seen.at(-1) !== st.tide.phase) seen.push(st.tide.phase); return {}; });
      const t = init(p, tinyWorld(), 1);
      setPhase(t, 'tide');
      step(t, {});
      return seen.join(',') === 'calm,warn,surge,calm' && t.player.body.grav === t.cfg.tideGrav ? true : `phases ${seen.join(',')}, grav in tide ${t.player.body.grav}`;
    }),
    check('carrying a core: slower, no jump outside a tide, no cold; in a tide the jump works', () => {
      const w = tinyWorld({ objects: [CELL('c1', 16, 16)] });
      const s = calm(run(init(p, w, 1), 3));
      step(s, { b: true });
      if (s.player.carrying !== 'c1') return 'core not lifted';
      const warm = s.player.warmth;
      run(s, 60, { move: [1, 0] });
      const slowSpeed = Math.abs(s.player.body.vel[0]);
      step(s, { a: true });
      const jumpedCalm = s.events.includes('verb:leap');
      run(s, 2);
      setPhase(s, 'tide');
      step(s, { a: true });
      const jumpedTide = s.events.includes('verb:leap');
      return slowSpeed < s.cfg.speed * 0.7 && !jumpedCalm && jumpedTide && s.player.warmth >= warm ? true : `speed ${slowSpeed.toFixed(2)}, jump calm ${jumpedCalm}, jump tide ${jumpedTide}, warmth ${warm} -> ${s.player.warmth}`;
    }),
    check('a core pushed into a dead furnace lights it; its heat grows and warms the worker', () => {
      const w = tinyWorld({ objects: [CELL('c1', 16, 16), FURNACE('f1', 16, 20), FURNACE('far', 4, 4)] });
      const s = calm(run(init(p, w, 1), 3));
      step(s, { b: true });
      s.player.yaw = 0;
      run(s, 20, { move: [0, 1] });
      step(s, { b: true });
      if (!s.furnaces[0].lit) return 'furnace not lit';
      s.player.warmth = 10;
      s.player.body.pos = [16, 1, 9];
      run(s, 300, {});
      return s.furnaces[0].heat > 10 && s.player.warmth > 50 ? true : `heat ${s.furnaces[0].heat.toFixed(1)}, warmth ${s.player.warmth.toFixed(1)}`;
    }),
    check('the cold takes warmth; at zero warmth hp falls; a knockout costs time', () => {
      const s = calm(init({ cold_per_s: 50 }, tinyWorld(), 1));
      run(s, 60);
      const cold = s.player.warmth;
      const pull = s.pull;
      run(s, 400);
      return cold === 0 && s.player.knockouts >= 1 && s.pull > pull + 0.04 ? true : `warmth ${cold}, knockouts ${s.player.knockouts}, pull ${pull.toFixed(3)} -> ${s.pull.toFixed(3)}`;
    }),
    check('thaw: holding x at ice costs warmth, melts it and frees the core inside; too cold, nothing', () => {
      const w = tinyWorld({ objects: [{ id: 'ice1', kind: 'ice', pos: [16, 18], size: [2.4, 2.2, 2.4], props: { holds: 'c1' } }, CELL('c1', 16, 18)] });
      const s = calm(run(init(p, w, 1), 3));
      s.player.yaw = 0;
      s.player.warmth = 20;
      run(s, 60, { x: true });
      if (s.gone.includes('ice1')) return 'melted without enough warmth';
      s.player.warmth = 100;
      run(s, 2);
      run(s, 60, { x: true });
      const cell = s.cells[0];
      return s.gone.includes('ice1') && !cell.frozen && s.player.warmth <= 71 ? true : `gone ${s.gone.join(',')}, frozen ${cell.frozen}, warmth ${s.player.warmth.toFixed(1)}`;
    }),
    check('a lit furnace melts the ice within its heat', () => {
      const w = tinyWorld({ objects: [FURNACE('f1', 8, 16), FURNACE('far', 28, 4), { id: 'ice1', kind: 'ice', pos: [20, 16], size: [2, 2, 2] }] });
      const s = calm(init(p, w, 1));
      ignite(s, E.worldOf(s), s.furnaces[0]);
      run(s, 30 * 16);
      return s.gone.includes('ice1') ? true : `ice melt ${s.ice[0].melt.toFixed(2)}, heat ${s.furnaces[0].heat.toFixed(1)}`;
    }),
    check('lighting a furnace drops the bridges it shakes; the worker falls through', () => {
      const w = tinyWorld({
        ops: [{ op: 'rect', min: [12, 0], max: [20, 32], height: -6, material: 'abyss' }],
        objects: [FURNACE('f1', 4, 4), { id: 'br', kind: 'bridge', pos: [16, 1, 16], size: [12, 0.5, 3], props: { quake: 'f1' } }],
        spawn: [16, 16],
      });
      const s = calm(run(init(p, w, 1), 10));
      const stood = s.player.body.onGround && s.player.body.pos[1] > 1;
      ignite(s, E.worldOf(s), s.furnaces[0]);
      run(s, 40);
      return stood && s.gone.includes('br') && s.events.length >= 0 && s.player.hp === s.cfg.maxHp - 1 ? true : `stood ${stood}, gone ${s.gone.join(',')}, hp ${s.player.hp}`;
    }),
    check('shards shiver before a tide and hurt when they fly into you; anchored, they bounce off', () => {
      const w = tinyWorld({ objects: [{ id: 'sh', kind: 'shards', pos: [16, 16], size: [3, 0.3, 3], solid: false, props: { count: 6 } }] });
      const s = init(p, w, 1);
      s.tide = { phase: 'calm', t: 2 };
      let warned = false;
      run(s, 4, (i, st) => { warned ||= st.shards.some((x) => x.state === 'warn'); return {}; });
      // stand where the shards will circle; one worker anchored before the tide comes
      const a = calm(init(p, w, 1));
      const b = calm(init(p, w, 1));
      for (const st of [a, b]) st.player.body.pos = [16 + a.shards[0].ring, 1, 16];
      run(a, 5, {});
      run(b, 5, { y: true });
      setPhase(a, 'tide');
      setPhase(b, 'tide');
      run(a, 110, {});
      run(b, 110, { y: true });
      return warned && a.player.hp < a.cfg.maxHp && b.player.hp === b.cfg.maxHp ? true : `warned ${warned}, hp free ${a.player.hp}, hp anchored ${b.player.hp}`;
    }),
    check('the tide drags a standing worker; anchored, they stay', () => {
      const a = setPhase(init(p, tinyWorld(), 1), 'tide');
      const b = setPhase(init(p, tinyWorld(), 1), 'tide');
      run(a, 60, {});
      run(b, 60, { y: true });
      const da = E.distXZ(a.player.body.pos, [16, 0, 16]);
      const db = E.distXZ(b.player.body.pos, [16, 0, 16]);
      return da > 1.5 && db < 0.1 && b.events.length >= 0 ? true : `dragged ${da.toFixed(2)} m, anchored ${db.toFixed(2)} m`;
    }),
    check('a lit furnace blasts on a cycle with a warning first', () => {
      const w = tinyWorld({ objects: [FURNACE('f1', 16, 20), FURNACE('far', 4, 4)] });
      const s = calm(init(p, w, 1));
      s.player.body.pos = [16, 1, 16.5]; // 3.5 m from the furnace's centre, inside its blast
      ignite(s, E.worldOf(s), s.furnaces[0]);
      let warnAt = -1; let hurtAt = -1;
      run(s, 200, (i, st) => {
        const f = observe(st).entities.find((e) => e.id === 'f1');
        if (warnAt < 0 && f.state === 'warn') warnAt = i;
        if (hurtAt < 0 && st.player.hp < st.cfg.maxHp) hurtAt = i;
        return {};
      });
      return warnAt >= 0 && hurtAt > warnAt + 20 ? true : `warn at ${warnAt}, hurt at ${hurtAt}`;
    }),
    check('the crevasse costs 1 hp and puts you back on safe ground', () => {
      const w = tinyWorld({ ops: [{ op: 'rect', min: [22, 0], max: [32, 32], height: -6, material: 'abyss' }] });
      const s = calm(run(init(p, w, 1), 20));
      let fell = false;
      for (let t = 0; t < 120 && !fell; t++) { step(s, { move: [1, 0] }); fell = s.events.includes('fell'); }
      return fell && s.player.hp === s.cfg.maxHp - 1 && s.player.body.pos[0] < 22 ? true : `fell ${fell}, hp ${s.player.hp}, x ${s.player.body.pos[0].toFixed(1)}`;
    }),
    check('every furnace lit wins; one short does not', () => {
      const w = tinyWorld({ objects: [FURNACE('f1', 4, 4), FURNACE('f2', 28, 28)] });
      const s = calm(init(p, w, 1));
      ignite(s, E.worldOf(s), s.furnaces[0]);
      run(s, 5);
      if (s.status !== 'running') return `status ${s.status} with one furnace`;
      ignite(s, E.worldOf(s), s.furnaces[1]);
      run(s, 1);
      return s.status === 'won' ? true : `status ${s.status}`;
    }),
  ];
}
