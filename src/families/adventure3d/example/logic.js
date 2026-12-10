// 风铃群岛 (Windchime Isles): the example game of the adventure3d family.
// Rules only: the world comes from world.json, physics and queries from the
// engine. Verbs: leap (a), sail (hold a in the air), strike (b), gust (x, after
// the conch). Ring three bells, then board the ferry.
import * as E from './engine/index.js';

export const meta = {
  id: 'windchime-isles',
  contract: 'adventure3d/1',
  engine: '0.1.0',
  tickRate: E.TICK_RATE,
  verbs: ['leap', 'sail', 'strike', 'gust'],
  controls: { a: '跳 · 空中按住张帆', b: '敲', x: '风（找到海螺后）', y: '' },
  maxTicks: E.TICK_RATE * 60 * 12,
};

const num = (params, key, fallback) => (Number.isFinite(params?.[key]) ? params[key] : fallback);

// strike timing (ticks): wind-up, then active, then recovery
const STRIKE_ACTIVE_FROM = 4;
const STRIKE_ACTIVE_TO = 7;
const STRIKE_END = 12;
const INVULN_TICKS = 45;
const SAFE_EVERY = 15;

function makeCrab(state, o) {
  const home = o.pos.slice();
  const patrol = [home];
  for (let i = 0; i < 3; i++) {
    const a = E.rand(state) * Math.PI * 2;
    const r = 2 + E.rand(state) * 3;
    patrol.push([home[0] + Math.sin(a) * r, home[1], home[2] + Math.cos(a) * r]);
  }
  return {
    id: o.id, home, patrol, target: 1,
    body: E.makeBody({ pos: home, r: 0.6, h: 0.8 }),
    yaw: 0, lungeYaw: 0, state: 'wander', timer: 0, hp: 3,
  };
}

export function init(params, spec, seed) {
  const world = E.loadWorld(spec);
  const cfg = {
    speed: num(params, 'player_speed', 5.5),
    jump: num(params, 'jump_speed', 8.5),
    sailSink: num(params, 'sail_sink', 1.3),
    sailSpeed: num(params, 'sail_speed', 7),
    sailDrain: num(params, 'sail_drain', 8),
    gustCost: num(params, 'gust_cost', 30),
    regen: num(params, 'stamina_regen', 35),
    crabSpeed: num(params, 'crab_speed', 2.2),
    crabNotice: num(params, 'crab_notice', 7),
    crabWindup: Math.round(num(params, 'crab_windup_ticks', 18)),
    crabLunge: num(params, 'crab_lunge_speed', 8),
    maxHp: Math.round(num(params, 'max_hp', 5)),
    anger: num(params, 'storm_anger_pct', 15) / 100,
  };
  const state = {
    worldId: world.id,
    rng: E.seedRng(seed),
    tick: 0,
    cfg,
    status: 'running',
    endReason: null,
    player: {
      body: E.makeBody({ pos: world.spawn, r: 0.4, h: 1.7 }),
      yaw: Math.PI, mode: 'walk', hp: cfg.maxHp, stamina: 100, invuln: 0,
      strike: 0, struck: [], safe: world.spawn.slice(), knockouts: 0,
    },
    abilities: { gust: false },
    bells: E.objectsOfKind(world, 'bell').map((o) => ({ id: o.id, label: o.props.label || o.id, pos: o.pos.slice(), rung: false })),
    conchTaken: E.objectsOfKind(world, 'conch').length === 0,
    crabs: [],
    events: [],
  };
  state.crabs = E.objectsOfKind(world, 'crab').map((o) => makeCrab(state, o));
  return state;
}

const bellsRung = (state) => state.bells.filter((b) => b.rung).length;
const emit = (state, e) => { state.events.push(e); };

function hurtPlayer(state, from, amount) {
  const pl = state.player;
  if (pl.invuln > 0) return;
  pl.hp -= amount;
  pl.invuln = INVULN_TICKS;
  if (from) {
    const away = E.norm([pl.body.pos[0] - from[0], 0, pl.body.pos[2] - from[2]]);
    pl.body.vel[0] = away[0] * 6;
    pl.body.vel[2] = away[2] * 6;
    pl.body.vel[1] = 4;
  }
  emit(state, 'hit');
}

function knockout(state, world) {
  const pl = state.player;
  pl.knockouts++;
  pl.hp = state.cfg.maxHp;
  pl.stamina = 100;
  pl.body.pos = world.spawn.slice();
  pl.body.vel = [0, 0, 0];
  pl.safe = world.spawn.slice();
  pl.invuln = INVULN_TICKS;
  emit(state, 'knockout');
}

function nearWater(world, p) {
  for (const [dx, dz] of [[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) {
    if (E.isWater(world, p[0] + dx, p[2] + dz)) return true;
  }
  return E.isWater(world, p[0], p[2]);
}

function stepPlayer(state, world, inp) {
  const pl = state.player;
  const b = pl.body;
  const c = state.cfg;
  if (pl.invuln > 0) pl.invuln--;

  // facing follows the stick
  if (inp.moving) {
    const want = Math.atan2(inp.move[0], inp.move[1]);
    pl.yaw = E.turnToward(pl.yaw, want, (pl.mode === 'sail' ? 3 : 12) * E.DT);
  }

  // strike: wind-up, active, recovery; you are slowed while swinging
  if (pl.strike === 0 && inp.pressed.b) {
    pl.strike = 1;
    pl.struck = [];
    emit(state, 'verb:strike');
  } else if (pl.strike > 0) {
    pl.strike++;
    if (pl.strike >= STRIKE_END) pl.strike = 0;
  }
  const committed = pl.strike > 0 ? 0.3 : 1;

  // leap
  if (inp.pressed.a && b.onGround && pl.strike === 0) {
    b.vel[1] = c.jump;
    b.onGround = false;
    emit(state, 'verb:leap');
  }

  // sail: hold a while falling, with stamina left; an updraft keeps a sail open while it lifts
  const canSail = !b.onGround && (b.vel[1] < 0 || pl.mode === 'sail') && inp.held.a && pl.stamina > 0 && !b.inWater;
  if (canSail && pl.mode !== 'sail') emit(state, 'verb:sail');
  pl.mode = canSail ? 'sail' : b.onGround ? 'walk' : 'air';

  if (pl.mode === 'sail') {
    pl.stamina = Math.max(0, pl.stamina - c.sailDrain * E.DT);
    // an updraft over a vent catches the sail: it lifts and holds you in its column
    const draft = E.objectsOfKind(world, 'vent').find((v) => E.distXZ(b.pos, v.pos) < v.size[0] / 2 + 1.5 && b.pos[1] < v.pos[1] + (v.props.lift ?? 12));
    const f = E.forward(pl.yaw);
    const sp = draft ? 1.5 : c.sailSpeed;
    b.vel[0] = E.approach(b.vel[0], f[0] * sp, 10 * E.DT);
    b.vel[2] = E.approach(b.vel[2], f[2] * sp, 10 * E.DT);
    if (b.vel[1] < -c.sailSink) b.vel[1] = -c.sailSink;
    if (draft) {
      if (b.vel[1] <= 0) emit(state, 'updraft');
      b.vel[1] = Math.min(6, b.vel[1] + 30 * E.DT);
    }
  } else {
    const accel = (b.onGround ? 45 : 14) * E.DT;
    const sp = c.speed * committed;
    b.vel[0] = E.approach(b.vel[0], inp.move[0] * sp, accel);
    b.vel[2] = E.approach(b.vel[2], inp.move[1] * sp, accel);
  }

  // gust: needs the conch; pushes crabs ahead; in the air it lifts you
  if (inp.pressed.x && state.abilities.gust && pl.stamina >= c.gustCost) {
    pl.stamina -= c.gustCost;
    emit(state, 'verb:gust');
    const f = E.forward(pl.yaw);
    for (const crab of state.crabs) {
      if (crab.state === 'gone') continue;
      if (E.inCone(b.pos, pl.yaw, Math.PI / 3, 7, crab.body.pos) && Math.abs(crab.body.pos[1] - b.pos[1]) < 3) {
        crab.body.vel = [f[0] * 11, 3, f[2] * 11];
        crab.state = 'stunned';
        crab.timer = 30;
        emit(state, 'crab-pushed');
      }
    }
    if (!b.onGround) b.vel[1] = Math.max(b.vel[1], 7);
  }

  // stomp: falling onto a crab stuns it and bounces you
  if (!b.onGround && b.vel[1] < 0) {
    for (const crab of state.crabs) {
      if (crab.state === 'gone') continue;
      const top = crab.body.pos[1] + crab.body.h;
      if (E.distXZ(b.pos, crab.body.pos) < b.r + crab.body.r && b.pos[1] <= top + 0.4 && b.pos[1] >= top - 0.5) {
        crab.hp -= 1;
        crab.state = 'stunned';
        crab.timer = 40;
        b.vel[1] = c.jump * 1.25;
        emit(state, 'stomp');
      }
    }
  }

  // stamina refills only on the ground
  if (b.onGround) pl.stamina = Math.min(100, pl.stamina + c.regen * E.DT);

  E.moveBody(world, b);

  // the strike's active frames: hit crabs and bells in front
  if (pl.strike >= STRIKE_ACTIVE_FROM && pl.strike <= STRIKE_ACTIVE_TO) {
    const f = E.forward(pl.yaw);
    const hit = [b.pos[0] + f[0] * 1.1, b.pos[1] + 0.9, b.pos[2] + f[2] * 1.1];
    for (const crab of state.crabs) {
      if (crab.state === 'gone' || pl.struck.includes(crab.id)) continue;
      const cc = [crab.body.pos[0], crab.body.pos[1] + 0.4, crab.body.pos[2]];
      if (E.dist(hit, cc) < 1.3) {
        pl.struck.push(crab.id);
        crab.hp -= 1;
        crab.state = 'stunned';
        crab.timer = 30;
        crab.body.vel = [f[0] * 5, 2, f[2] * 5];
        emit(state, 'crab-struck');
      }
    }
    for (const bell of state.bells) {
      if (bell.rung || pl.struck.includes(bell.id)) continue;
      const bc = [bell.pos[0], bell.pos[1] + 1.2, bell.pos[2]];
      if (E.distXZ(hit, bc) < 1.4 && Math.abs(hit[1] - bc[1]) < 1.8) {
        pl.struck.push(bell.id);
        bell.rung = true;
        emit(state, `bell:${bell.id}`);
      }
    }
  }

  // the sea: lose 1 hp, back to the last safe ground
  if (b.inWater) {
    pl.hp -= 1;
    emit(state, 'splash');
    b.pos = pl.safe.slice();
    b.vel = [0, 0, 0];
    pl.invuln = INVULN_TICKS;
  } else if (b.onGround && state.tick % SAFE_EVERY === 0 && !nearWater(world, b.pos)) {
    pl.safe = b.pos.slice();
  }
  if (pl.hp <= 0) knockout(state, world);
}

function stepCrab(state, world, crab) {
  const c = state.cfg;
  const pl = state.player;
  const cb = crab.body;
  if (crab.state === 'gone') {
    crab.timer--;
    if (crab.timer <= 0) {
      cb.pos = crab.home.slice();
      cb.vel = [0, 0, 0];
      crab.hp = 3;
      crab.state = 'wander';
    }
    return;
  }
  const anger = 1 + c.anger * bellsRung(state);
  const d = E.distXZ(cb.pos, pl.body.pos);
  const sees = d < c.crabNotice && Math.abs(cb.pos[1] - pl.body.pos[1]) < 3
    && E.lineOfSight(world, [cb.pos[0], cb.pos[1] + 0.5, cb.pos[2]], [pl.body.pos[0], pl.body.pos[1] + 1.2, pl.body.pos[2]]);
  let move = null;
  let speed = 0;
  switch (crab.state) {
    case 'wander': {
      const t = crab.patrol[crab.target];
      if (E.distXZ(cb.pos, t) < 0.6 || cb.hitWall) crab.target = E.randInt(state, crab.patrol.length);
      move = t;
      speed = c.crabSpeed * 0.6 * anger;
      if (sees) { crab.state = 'notice'; crab.timer = 8; }
      break;
    }
    case 'notice':
      move = pl.body.pos;
      speed = c.crabSpeed * anger;
      if (d < 3.2) { crab.state = 'windup'; crab.timer = c.crabWindup; emit(state, 'crab-windup'); }
      else if (d > c.crabNotice * 1.6) crab.state = 'wander';
      break;
    case 'windup':
      crab.yaw = E.turnToward(crab.yaw, E.yawTo(cb.pos, pl.body.pos), 2 * E.DT);
      if (--crab.timer <= 0) { crab.state = 'lunge'; crab.timer = 10; crab.lungeYaw = crab.yaw; }
      break;
    case 'lunge': {
      const f = E.forward(crab.lungeYaw);
      cb.vel[0] = f[0] * c.crabLunge * anger;
      cb.vel[2] = f[2] * c.crabLunge * anger;
      if (E.touching(cb, pl.body, 0.2)) hurtPlayer(state, cb.pos, 1);
      if (--crab.timer <= 0) { crab.state = 'recover'; crab.timer = 24; }
      break;
    }
    case 'recover':
    case 'stunned':
      if (--crab.timer <= 0) crab.state = sees ? 'notice' : 'wander';
      break;
    default:
      crab.state = 'wander';
  }
  if (move) {
    crab.yaw = E.turnToward(crab.yaw, E.yawTo(cb.pos, move), 6 * E.DT);
    const f = E.forward(crab.yaw);
    cb.vel[0] = f[0] * speed;
    cb.vel[2] = f[2] * speed;
  } else if (crab.state !== 'lunge' && cb.onGround) {
    cb.vel[0] *= 0.8;
    cb.vel[2] *= 0.8;
  }
  E.moveBody(world, cb);
  E.separate(cb, pl.body);
  if (cb.inWater || crab.hp <= 0) {
    emit(state, cb.inWater ? 'crab-washed' : 'crab-beaten');
    crab.state = 'gone';
    crab.timer = 600;
  }
}

export function step(state, action) {
  if (state.status !== 'running') return state;
  const world = E.worldOf(state);
  const inp = E.readInput(state, action);
  state.events = [];
  state.tick++;
  stepPlayer(state, world, inp);
  for (const crab of state.crabs) stepCrab(state, world, crab);

  const pl = state.player;
  if (!state.conchTaken) {
    const conch = E.objectById(world, 'conch');
    if (conch && E.touchingObject(pl.body, conch, 0.5)) {
      state.conchTaken = true;
      state.abilities.gust = true;
      emit(state, 'pickup:conch');
    }
  }
  const ferry = E.objectById(world, 'ferry');
  if (ferry && bellsRung(state) === state.bells.length && E.touchingObject(pl.body, ferry, 1.2)) {
    state.status = 'won';
    state.endReason = 'ferry';
    emit(state, 'win');
  }
  return state;
}

export function observe(state) {
  const world = E.worldOf(state);
  const pl = state.player;
  const b = pl.body;
  const allRung = bellsRung(state) === state.bells.length;
  const entities = [];
  for (const crab of state.crabs) {
    if (crab.state === 'gone') continue;
    entities.push({ id: crab.id, kind: 'crab', pos: crab.body.pos.slice(), yaw: crab.yaw, size: [1.2, 0.8, 1.2], hostile: true, state: crab.state, hp: crab.hp });
  }
  for (const bell of state.bells) {
    entities.push({ id: bell.id, kind: 'bell', pos: bell.pos.slice(), yaw: 0, size: [0.8, 2.4, 0.8], hostile: false, state: bell.rung ? 'rung' : 'silent', color: bell.rung ? '#ffd76a' : '#7a6a4a' });
  }
  if (!state.conchTaken) {
    const conch = E.objectById(world, 'conch');
    if (conch) entities.push({ id: conch.id, kind: 'conch', pos: conch.pos.slice(), yaw: 0, size: conch.size.slice(), hostile: false, state: 'item', color: '#f2b6c6' });
  }
  const ferry = E.objectById(world, 'ferry');
  if (ferry) entities.push({ id: ferry.id, kind: 'ferry', pos: ferry.pos.slice(), yaw: 0, size: ferry.size.slice(), hostile: false, state: allRung ? 'boarding' : 'waiting', color: allRung ? '#e8e0c8' : '#6b5a48' });

  const objectives = state.bells.map((bell) => ({ id: bell.id, label: `敲响${bell.label}`, pos: bell.pos.slice(), done: bell.rung }));
  if (!state.conchTaken) {
    const conch = E.objectById(world, 'conch');
    if (conch) objectives.push({ id: 'conch', label: '可选：找到海螺', pos: conch.pos.slice(), done: false, optional: true });
  }
  if (ferry) objectives.push({ id: 'ferry', label: '登上渡船', pos: ferry.pos.slice(), done: state.status === 'won', locked: !allRung });

  const region = E.regionAt(world, b.pos[0], b.pos[2]);
  const messages = [];
  for (const e of state.events) {
    if (e.startsWith('bell:')) {
      const bell = state.bells.find((x) => `bell:${x.id}` === e);
      messages.push(allRung ? '三座风铃都响了，渡船靠岸了' : `${bell ? bell.label : '风铃'}响了，海上的风更急了`);
    } else if (e === 'pickup:conch') messages.push('拾得海螺：按 K 召来一阵风');
    else if (e === 'splash') messages.push('落水 −1，回到岸上');
    else if (e === 'knockout') messages.push('倒下了，回到归港岛');
  }
  return {
    tick: state.tick,
    tickRate: E.TICK_RATE,
    status: state.status,
    endReason: state.endReason,
    player: {
      pos: b.pos.slice(), vel: b.vel.slice(), yaw: pl.yaw, radius: b.r, height: b.h,
      hp: pl.hp, maxHp: state.cfg.maxHp, onGround: b.onGround, mode: pl.mode, invuln: pl.invuln,
    },
    resources: [{ id: 'stamina', name: '气力', value: Math.round(pl.stamina), max: 100 }],
    abilities: ['leap', 'sail', 'strike', ...(state.abilities.gust ? ['gust'] : [])],
    entities,
    objectives,
    goal: { label: '敲响三座风铃，然后登上渡船', done: state.status === 'won' },
    region: region ? region.name : null,
    events: state.events.slice(),
    messages,
    hud: [{ label: '风铃', value: `${bellsRung(state)}/${state.bells.length}` }, { label: '风暴', value: `+${Math.round(state.cfg.anger * bellsRung(state) * 100)}%` }],
  };
}

export function status(state) {
  return state.status;
}

// for tests: everything the game can grant, granted (the conch's gust)
export function unlockAll(state) {
  state.abilities.gust = true;
  state.conchTaken = true;
  return state;
}

export function hashState(state) {
  return E.hashValue(state);
}

// ---------------------------------------------------------------- self tests

function tinyWorld(extra = {}) {
  return {
    size: [16, 16], cell: 2, waterLevel: -5, quantize: 0.5,
    base: { height: 1, material: 'grass' },
    materials: { grass: { color: '#6aa85a' } },
    ops: [], objects: [], regions: [], spawn: [16, 16],
    ...extra,
  };
}

// Skill moments: small scenes where the timing of the player's acts decides the outcome.
// The sandbox plays each as written, with nothing pressed, and with its timing shifted.
export const moments = [
  {
    id: 'crab-counter', name: '趁螃蟹扑来时出手', core: 'storm', ticks: 100,
    // a crab 5 m ahead has seen you; a far bell keeps the game going
    setup(params) {
      return init(params, tinyWorld({ objects: [{ id: 'c1', kind: 'crab', pos: [16, 21], size: [1.2, 0.8, 1.2], solid: false }, { id: 'b1', kind: 'bell', pos: [4, 4], size: [1, 2, 1] }] }), 2);
    },
    // turn to face it, let it raise its claws, strike as it lunges
    input: (t) => (t < 10 ? { move: [0, 0.1] } : { b: t >= 56 && t < 58 }),
    done: (s) => s.crabs[0].hp < 3 && s.player.hp === s.cfg.maxHp,
  },
];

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

export function selfTests() {
  const params = {};
  return [
    check('leap leaves the ground and lands again', () => {
      const s = run(init(params, tinyWorld(), 1), 5);
      step(s, { a: true });
      run(s, 3);
      const flew = !s.player.body.onGround && s.player.body.pos[1] > 1.3;
      run(s, 40);
      return flew && s.player.body.onGround ? true : `flew ${flew}, landed ${s.player.body.onGround}`;
    }),
    check('holding a while falling sails: slower fall, faster forward', () => {
      const a = init(params, tinyWorld(), 1);
      const b = init(params, tinyWorld(), 1);
      for (const s of [a, b]) { s.player.body.pos[1] = 20; s.player.body.onGround = false; s.player.yaw = 0; }
      run(a, 30, { a: true });
      run(b, 30, {});
      return a.player.body.pos[1] > b.player.body.pos[1] + 3 && a.player.body.pos[2] > b.player.body.pos[2] + 2 && a.player.stamina < 100
        ? true : `sail y ${a.player.body.pos[1].toFixed(2)} z ${a.player.body.pos[2].toFixed(2)}, fall y ${b.player.body.pos[1].toFixed(2)}`;
    }),
    check('a vent lifts a sailing player high', () => {
      const s = init(params, tinyWorld({ objects: [{ id: 'v', kind: 'vent', pos: [16, 16], size: [3, 0.2, 3], solid: false, props: { lift: 14 } }] }), 1);
      step(s, { a: true });
      let top = 0;
      // a sail always moves forward: circle over the vent by steering at its centre
      run(s, 150, (i, st) => {
        const p = st.player.body.pos; const d = Math.hypot(16 - p[0], 16 - p[2]) || 1;
        top = Math.max(top, p[1]);
        return { a: i >= 8, move: [(16 - p[0]) / d, (16 - p[2]) / d] };
      });
      return top > 8 ? true : `rose only to ${top.toFixed(1)} m`;
    }),
    check('a strike rings a bell in front of you', () => {
      const s = init(params, tinyWorld({ objects: [{ id: 'b1', kind: 'bell', pos: [16, 17.5], size: [0.8, 2.4, 0.8] }] }), 1);
      s.player.yaw = 0;
      run(s, 3);
      step(s, { b: true });
      run(s, 12);
      return s.bells[0].rung ? true : 'bell not rung';
    }),
    check('a crab raises its claws before its lunge hurts', () => {
      const s = init({ crab_windup_ticks: 18 }, tinyWorld({ objects: [{ id: 'c1', kind: 'crab', pos: [16, 21], size: [1.2, 0.8, 1.2], solid: false }] }), 2);
      let windup = -1;
      let hurt = -1;
      for (let t = 0; t < 300 && hurt < 0; t++) {
        step(s, {});
        if (windup < 0 && s.crabs[0].state === 'windup') windup = t;
        if (s.player.hp < s.cfg.maxHp) hurt = t;
      }
      return windup >= 0 && hurt > windup + 15 ? true : `windup at ${windup}, hurt at ${hurt}`;
    }),
    check('the sea costs 1 hp and puts you back on land', () => {
      const w = tinyWorld({ waterLevel: 0.5, ops: [{ op: 'rect', min: [22, 0], max: [32, 32], height: -1 }] });
      const s = run(init(params, w, 1), 20);
      let splashed = false;
      for (let t = 0; t < 120 && !splashed; t++) { step(s, { move: [1, 0] }); splashed = s.events.includes('splash'); }
      run(s, 10);
      return splashed && s.player.hp === s.cfg.maxHp - 1 && s.player.body.pos[0] < 22 ? true : `splashed ${splashed}, hp ${s.player.hp}, x ${s.player.body.pos[0].toFixed(1)}`;
    }),
    check('gust needs the conch; then it pushes a crab away', () => {
      const w = tinyWorld({ objects: [{ id: 'conch', kind: 'conch', pos: [10, 10], size: [0.6, 0.5, 0.6], solid: false }, { id: 'c1', kind: 'crab', pos: [16, 19], size: [1.2, 0.8, 1.2], solid: false }] });
      const s = run(init({ crab_notice: 0.1 }, w, 3), 3);
      s.player.yaw = 0;
      step(s, { x: true });
      if (s.events.includes('verb:gust')) return 'gust worked without the conch';
      s.player.body.pos = [10, 1, 10];
      run(s, 2);
      if (!s.abilities.gust) return 'conch not picked up';
      s.player.body.pos = [16, 1, 16];
      s.player.yaw = 0;
      s.crabs[0].body.pos = [16, 1, 19];
      run(s, 2);
      const before = s.crabs[0].body.pos[2];
      step(s, { x: true });
      run(s, 10);
      return s.crabs[0].body.pos[2] > before + 1.5 ? true : `crab moved ${(s.crabs[0].body.pos[2] - before).toFixed(2)} m`;
    }),
    check('gust in the air lifts you; sail and gust share stamina', () => {
      const s = init(params, tinyWorld(), 1);
      s.abilities.gust = true;
      s.player.body.pos[1] = 15;
      s.player.body.onGround = false;
      run(s, 10, { a: true });
      const st = s.player.stamina;
      step(s, { a: true, x: true });
      return s.player.body.vel[1] > 0 && st < 100 && s.player.stamina <= st - s.cfg.gustCost + 1 ? true : `vy ${s.player.body.vel[1].toFixed(2)}, stamina ${st.toFixed(1)} -> ${s.player.stamina.toFixed(1)}`;
    }),
    check('landing on a crab stuns it and bounces you higher than a leap', () => {
      const s = init({ crab_notice: 0.1 }, tinyWorld({ objects: [{ id: 'c1', kind: 'crab', pos: [16, 16], size: [1.2, 0.8, 1.2], solid: false }] }), 1);
      s.player.body.pos = [16, 4, 16];
      s.player.body.onGround = false;
      let stomp = false;
      let vy = 0;
      for (let t = 0; t < 30 && !stomp; t++) { step(s, {}); stomp = s.events.includes('stomp'); vy = s.player.body.vel[1]; }
      return stomp && s.crabs[0].state === 'stunned' && vy > s.cfg.jump ? true : `stomp ${stomp}, crab ${s.crabs[0].state}, vy ${vy.toFixed(2)}`;
    }),
    check('all bells rung, then touching the ferry wins', () => {
      const w = tinyWorld({ objects: [{ id: 'b1', kind: 'bell', pos: [16, 17.5], size: [0.8, 2.4, 0.8] }, { id: 'ferry', kind: 'ferry', pos: [24, 16], size: [3, 1.6, 7] }] });
      const s = run(init(params, w, 1), 3);
      s.player.yaw = 0;
      step(s, { move: [1, 0] });
      run(s, 30, { move: [1, 0] });
      if (s.status === 'won') return 'won before ringing the bell';
      s.player.body.pos = [16, 1, 16];
      s.player.yaw = 0;
      run(s, 2);
      step(s, { b: true });
      run(s, 12);
      run(s, 60, { move: [1, 0] });
      return s.status === 'won' ? true : `status ${s.status}, bell ${s.bells[0].rung}`;
    }),
  ];
}
