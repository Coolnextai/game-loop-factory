// Gameplay: hold the line (SG.1, the first game made with it: 《雪夜驿站》). Something the hero keeps (a fire,
// a well, a gate) stands at the end of the ways in; foes come down those ways at it; the hero puts things
// on the places beside the ways with gold and fights too. Nothing here names a game: what is kept, the ways,
// the places and what can be put on them are the level's data (level.line, posts in the pieces), and every
// rule reads a property, not a kind:
//   - any foe given a way (a piece's lane) walks it to the kept thing once it is up, and turns on the hero
//     only when the hero is close (turn m); at the end it gnaws the kept thing (its gnaw per second)
//   - any thing put that blocks stops every foe that walks (not one that flies) and is gnawed by it
//   - any thing put that shoots looses at the nearest foe up within its reach, every so often; a foe with a
//     shield (combat.js) stops what comes at its front, so where a thing stands matters
//   - any thing put with fire is a fire (react.js, SB.1): the reaction table burns what fears fire near it and
//     draws what seeks fire from farther off (a moth to a flame: one that seeks and fears it comes and burns);
//     nothing here says what a fire does
//   - a foe that flies (its property) goes over what blocks
//   - any foe that grows grows as it goes; one that bursts breaks on the first thing it runs into (the kept
//     thing, a thing put, the hero) and hits it as hard as it is big
//   - any foe with worth pays it when the hero or a thing put brings it down (not when it bursts itself)
//   - the kept thing's health gone: the night is lost and played again from its start, with the gold it began with
//   level.line: { guard: { name, at: [x, z], hp, r?, parts? }, lanes: [{ id, path: [[x, z], ...] }],
//                 builds: [{ id, name, cost, hp, parts?, shoots?: { r, every, dmg }, fire?: { r, dps, lure? }, blocks?: r }],
//                 lose?: text }
//   { kind: 'post', id, at, name? }   a place to put a thing on: F there picks what (the game waits)
//   foe kind: { flies?, seeks?: 'fire', fears?: 'fire', grows?: per m, growMax?, bursts?: dmg, gnaw?: per s, worth? }
import { test as holds } from '../rules.js';
import { createReact } from '../react.js';

export const LINE = { reach: 2.2, turn: 3.5, gnaw: 1, tick: 0.5, guardR: 2.5, growMax: 2.2, burstR: 1.2, lose: '守的东西没了。这一夜重来' };
const hyp = (x, z) => Math.sqrt(x * x + z * z);
const PROPS = ['shoots', 'fire', 'blocks'];

/** What is wrong with a level's line: [] when nothing (level.js build, the studio's check). */
export function checkLine(line, posts = []) {
  const bad = [];
  if (!line.guard?.at || !(line.guard.hp > 0) || !line.guard.name) bad.push('守的东西要写名字、在哪、多少血');
  if (!line.lanes?.length) bad.push('至少要有一条路');
  for (const l of line.lanes || []) if (!(l.path?.length >= 1)) bad.push(`路 ${l.id} 要写经过哪些点`);
  for (const b of line.builds || []) {
    if (!b.id || !b.name || !(b.cost > 0) || !(b.hp > 0)) bad.push(`能摆的东西 ${b.id || '?'} 要写名字、价钱、血`);
    if (!PROPS.some((k) => b[k])) bad.push(`${b.name || b.id}：会射（shoots）、带火（fire）、挡路（blocks）至少要有一样`);
  }
  if ((line.builds || []).length && !posts.length) bad.push('有能摆的东西，但没有布防位（kind: post）');
  return bad;
}

export function createLine({ level, hero, combat, world, react = null, tune = {} }) {
  if (!combat) throw new Error('holding the line needs the fight');
  const own = !react; // made alone (a test): its own reactions, stepped here
  react ||= createReact({ level, combat, world, hero });
  const L = level.line;
  const N = { ...LINE, ...Object.fromEntries(Object.keys(LINE).filter((k) => L[k] != null).map((k) => [k, L[k]])), ...tune };
  const gy = (x, z) => level.groundAt?.(x, z) ?? 0;
  const guard = { ...L.guard, at: [L.guard.at[0], gy(L.guard.at[0], L.guard.at[1]), L.guard.at[1]], hp: L.guard.hp, hpMax: L.guard.hp, hitT: 0 };
  const lanes = new Map((L.lanes || []).map((l) => [l.id, l]));
  const builds = new Map((L.builds || []).map((b) => [b.id, b]));
  const posts = level.spots.filter((s) => s.kind === 'post').map((p) => ({ ...p, put: null }));
  const events = [];
  const gold0 = world ? world.state.wallet.gold : 0;
  let lost = null; let picking = null; // the post whose choice is open
  const C = combat;
  const up = (f) => !f.dormant && f.hp > 0 && f.act?.kind !== 'down';
  const put = () => posts.filter((p) => p.put && p.put.hp > 0).map((p) => p.put);

  // the foes with a way: they walk it (combat.js foeThink asks f.steer first)
  const walkers = [];
  for (const f of C.foes) {
    const entry = level.foes.find((x) => x.id === f.id);
    if (!entry?.lane) continue;
    const lane = lanes.get(entry.lane);
    if (!lane) throw new Error(`${f.id}：没有叫 ${entry.lane} 的路`);
    Object.assign(f, { lane, li: 0, grow: 1, walked: 0, gnawT: 0, lastAt: null });
    f.steer = (ff, dt, go, heroDist) => { const it = steer(ff, dt, go, heroDist); ff.steerOut = it; return it; };
    walkers.push(f);
  }

  function blockerAhead(f) {
    if (react.has(f, 'flies')) return null;
    for (const b of put()) if (b.def.blocks && hyp(b.at[0] - f.ch.feet[0], b.at[2] - f.ch.feet[2]) < b.def.blocks + 0.4) return b;
    return null;
  }

  function steer(f, dt, go, heroDist) {
    f.home = [...f.ch.feet]; // never walks back: where it is now is home (combat.js's lost-the-hero rule)
    const feet = f.ch.feet;
    // fire first, for one that seeks it
    {
      const fire = react.lure(f, 'fire');
      if (fire) {
        const to = [fire.at[0] - feet[0], fire.at[2] - feet[2]];
        return hyp(...to) < 0.8 ? { move: [0, 0], face: Math.atan2(to[0], to[1]) } : go(to, { speedCap: f.def.speed });
      }
    }
    // the hero close: a fight, as any foe fights (null: combat.js goes on as usual)
    if (heroDist < N.turn && C.hero.hp > 0 && !f.def.bursts) { f.aware = true; return null; }
    // a thing put in the way: it stops and gnaws
    const b = blockerAhead(f);
    if (b) return { move: [0, 0], face: Math.atan2(b.at[0] - feet[0], b.at[2] - feet[2]), gnaw: b };
    // the kept thing reached: it gnaws that
    const toG = [guard.at[0] - feet[0], guard.at[2] - feet[2]];
    if (hyp(...toG) < (guard.r || N.guardR) + 0.5) return { move: [0, 0], face: Math.atan2(toG[0], toG[1]), gnaw: guard };
    // the way: the next point, then the kept thing
    const path = f.lane.path;
    while (f.li < path.length && hyp(path[f.li][0] - feet[0], path[f.li][1] - feet[2]) < 1.2) f.li++;
    const to = f.li < path.length ? [path[f.li][0] - feet[0], path[f.li][1] - feet[2]] : toG;
    return go(to, { speedCap: f.def.speed });
  }

  const hurtThing = (t, dmg, by) => {
    t.hp = Math.max(0, t.hp - dmg); t.hitT = 0.2;
    if (t === guard) { if (t.hp <= 0 && !lost) lose(); return; }
    if (t.hp <= 0) { events.push({ type: 'broken', id: t.id, text: `${t.def.name}被${by}毁了` }); t.fire?.off(); const p = posts.find((pp) => pp.put === t); if (p) p.put = null; }
  };

  function lose() {
    lost = { why: 'lost', say: L.lose || N.lose };
    if (world) world.state.wallet.gold = gold0; // the night again, with the gold it began with
    events.push({ type: 'lost', text: lost.say });
  }

  function stepWalker(f, dt) {
    if (!up(f)) return;
    const feet = f.ch.feet;
    // it grows as it goes
    if (f.def.grows) {
      if (f.lastAt) f.walked += hyp(feet[0] - f.lastAt[0], feet[2] - f.lastAt[2]);
      f.grow = Math.min(f.def.growMax || N.growMax, 1 + f.def.grows * f.walked);
    }
    f.lastAt = [...feet];
    // it bursts on the first thing it runs into
    if (f.def.bursts) {
      const R = N.burstR * f.grow;
      const near = (at, r = 0) => hyp(at[0] - feet[0], at[2] - feet[2]) < R + r;
      const hit = near(guard.at, guard.r || N.guardR) ? guard : put().find((b) => near(b.at, b.def.blocks || 0.6)) || null;
      const heroHit = C.hero.hp > 0 && near(C.hero.ch.feet, 0.3);
      if (hit || heroHit) {
        const dmg = Math.round(f.def.bursts * f.grow * 10) / 10;
        if (heroHit) C.strike('hero', { dmg, knock: 6, poise: 4 }, feet, f.id);
        else hurtThing(hit, dmg, f.def.name || '');
        f.burst = true;
        C.strike(f.id, { dmg: f.hp + 99 }, feet, f.id);
        events.push({ type: 'burst', by: f.id, dmg, text: '' });
        return;
      }
    }
    // gnawing what it stands at
    const it = f.steerOut;
    if (it?.gnaw) {
      f.gnawT += dt;
      if (f.gnawT >= 1) { f.gnawT = 0; hurtThing(it.gnaw, (f.def.gnaw ?? N.gnaw) * (f.dmgMul || 1), f.def.name); }
    } else f.gnawT = 0;
  }

  function stepBuild(b, dt) {
    b.hitT = Math.max(0, b.hitT - dt); b.shotT = Math.max(0, (b.shotT || 0) - dt);
    const D = b.def;
    if (D.shoots) {
      b.cool -= dt;
      if (b.cool <= 0) {
        const t = C.foes.filter((f) => up(f) && hyp(f.ch.feet[0] - b.at[0], f.ch.feet[2] - b.at[2]) < D.shoots.r)
          .sort((p, q) => hyp(p.ch.feet[0] - b.at[0], p.ch.feet[2] - b.at[2]) - hyp(q.ch.feet[0] - b.at[0], q.ch.feet[2] - b.at[2]))[0];
        if (t) {
          b.cool = D.shoots.every; b.aim = Math.atan2(t.ch.feet[0] - b.at[0], t.ch.feet[2] - b.at[2]);
          b.shot = [...t.ch.feet]; b.shotT = 0.15;
          const res = C.strike(t.id, { dmg: D.shoots.dmg, knock: 2, poise: 1 }, [b.at[0], b.at[1] + 1, b.at[2]], b.id);
          events.push({ type: 'shot', by: b.id, to: t.id, res });
        }
      }
    }
  }

  const nearPost = () => {
    let best = null; let d0 = N.reach;
    for (const p of posts) { const d = hyp(p.at[0] - hero.feet[0], p.at[2] - hero.feet[2]); if (d < d0) { d0 = d; best = p; } }
    return best;
  };
  const wallet = () => world?.state.wallet.gold ?? 0;
  // F at a post, or the post pointed at from above (modes.js): an empty one opens the choice; one with a thing says so
  const open = (p) => { if (p && !p.put) picking = p; else if (p?.put) events.push({ type: 'busy', text: `这里已经有${p.put.def.name}了` }); };
  const offer = () => [...builds.values()].filter((b) => !b.when || holds(b.when, { world }));

  return {
    events,
    step(dt, intent = {}) {
      events.length = 0;
      if (lost) return;
      guard.hitT = Math.max(0, guard.hitT - dt);
      // pay for what the hero or a thing put brought down
      for (const f of C.foes) {
        if (!f.def.worth || f.paid || f.burst || f.dormant || f.hp > 0 || !world) continue;
        f.paid = true; world.state.wallet.gold += f.def.worth; world.emit('earned', { gold: f.def.worth, by: f.id });
      }
      for (const f of walkers) stepWalker(f, dt);
      for (const b of put()) stepBuild(b, dt);
      if (own) react.step(dt);
      if (intent.talkPressed && !picking) open(nearPost());
    },
    /** The posts, to be pointed at from above (modes.js): an empty one says what pointing does. */
    targets() { return lost ? [] : posts.map((p) => ({ id: p.id, at: p.at, name: p.name || '布防位', word: p.put ? p.put.def.name : '布防' })); },
    /** Pointed at from above: what F at it does (the choice of what to put opens). */
    point(id) { if (!lost && !picking) open(posts.find((p) => p.id === id)); },
    /** A choice open (the game waits): { title, options: [{ name, text }] } or null (main.js, hud.js). */
    choice() {
      if (!picking) return null;
      return { title: `${picking.name || '布防位'}：摆什么（有 ${wallet()} 金）`, options: offer().map((b) => ({ name: `${b.name}　${b.cost} 金`, text: b.about || '' })), skip: '先不摆' };
    },
    choose(i) {
      const p = picking; const b = offer()[i]; if (!p || !b) return;
      if (wallet() < b.cost) { events.push({ type: 'poor', text: `${b.name}要 ${b.cost} 金，还差 ${b.cost - wallet()} 金` }); picking = null; return; }
      world.state.wallet.gold -= b.cost;
      p.put = { id: `${p.id}-${b.id}`, def: b, at: [...p.at], hp: b.hp, hpMax: b.hp, cool: 0, hitT: 0, aim: 0, shot: null, shotT: 0 };
      // a thing with fire is a fire on the reaction table for as long as it stands
      if (b.fire) p.put.fire = react.source({ id: p.put.id, on: 'fire', at: p.put.at, r: b.fire.r, far: b.fire.lure || b.fire.r * 3, dps: b.fire.dps, by: p.put.id });
      world.emit('spent', { gold: b.cost, on: b.id });
      events.push({ type: 'put', id: p.put.id, text: `摆好了${b.name}` });
      picking = null;
    },
    cancel() { picking = null; },
    /** Put a thing on a post at once (the tests, the headless player): true when it stood. */
    build(postId, buildId) { picking = posts.find((p) => p.id === postId) || null; const i = offer().findIndex((b) => b.id === buildId); this.choose(i); return !!posts.find((p) => p.id === postId)?.put; },
    reach() { const p = nearPost(); return p ? hyp(p.at[0] - hero.feet[0], p.at[2] - hero.feet[2]) : Infinity; },
    act() { const p = nearPost(); return p && !p.put ? '布防' : '看看'; },
    spot() { const p = nearPost(); return p ? { at: p.at, h: 1.2 } : null; },
    next() { return lost; },
    reset() {},
    shapes() {
      const out = [{ id: 'guard', type: 'parts', at: guard.at, parts: guard.parts || DEFAULT_GUARD, hp: guard.hp, hpMax: guard.hpMax, hit: guard.hitT > 0, lit: true }];
      for (const p of posts) {
        if (!p.put) out.push({ id: `post:${p.id}`, type: 'post', at: p.at });
        else out.push({ id: p.put.id, type: 'parts', at: p.put.at, parts: p.put.def.parts || DEFAULT_PUT[PROPS.find((k) => p.put.def[k])], hp: p.put.hp, hpMax: p.put.hpMax, hit: p.put.hitT > 0, aim: p.put.aim, lit: !!p.put.def.fire, shot: p.put.shotT > 0 ? p.put.shot : null });
      }
      return out;
    },
    readout() { return { guard: { hp: guard.hp, hpMax: guard.hpMax }, put: put().map((b) => ({ id: b.id, kind: b.def.id, hp: b.hp })), lost: !!lost, picking: picking?.id || null, walkers: walkers.map((f) => ({ id: f.id, up: up(f), li: f.li, grow: f.grow })) }; },
    text() { return lost ? '' : `${guard.name}：${Math.ceil(guard.hp)}/${guard.hpMax}`; },
    // the thing kept, on the player's status line: red when it is near out
    chips() { return lost ? [] : [{ id: 'guard', text: `${guard.name} ${Math.ceil(guard.hp)}/${guard.hpMax}`, tone: guard.hp < guard.hpMax * 0.35 ? 'alert' : guard.hp < guard.hpMax * 0.7 ? 'warn' : null }]; },
  };
}

// what a thing looks like when the game says nothing (plain parts; a game says its own: parts)
const DEFAULT_GUARD = [{ shape: 'cyl', size: [1.6, 0.5], at: [0, 0.25, 0], color: '#6d6a66' }, { shape: 'cone', size: [1, 1.2], at: [0, 1.1, 0], color: '#ff9a3c', role: 'flame' }];
const DEFAULT_PUT = {
  shoots: [{ shape: 'box', size: [0.8, 1.4, 0.8], at: [0, 0.7, 0], color: '#7a5a3a' }, { shape: 'box', size: [0.2, 0.2, 1.1], at: [0, 1.55, 0], color: '#3a2c22', role: 'aim' }],
  fire: [{ shape: 'cyl', size: [0.9, 0.7], at: [0, 0.35, 0], color: '#4a4440' }, { shape: 'cone', size: [0.6, 0.8], at: [0, 1.1, 0], color: '#ff8a2a', role: 'flame' }],
  blocks: [{ shape: 'box', size: [2.6, 1.1, 0.25], at: [0, 0.55, 0], color: '#8a6a44' }],
};

export const MOD = {
  id: 'line', name: '守线',
  hang: { loop: 'run', verbs: ['fight', 'build'], moves: ['gold', 'held'], choice: '钱花在哪个布防位、摆什么', cost: '摆了这个就买不了那个；摆的东西会被啃坏', answer: '各种敌人各有各的走法：会飞的越过栅栏、扑火的被火引走、带盾的正面挡箭' },
  // from above (modes.js): its posts are pointed at; what of the level they need to work on a stage
  point: { kinds: ['post'], level: ['line'] },
  part: { group: 'play', stage: 'watch', needs: ['fight'], about: '守住一样东西：敌人沿路冲过来，在布防位上花钱摆东西挡、射、烧，自己也上去打', show: { all: true, live: true } },
  off: (spec) => { const { line, ...out } = spec; return { ...out, pieces: (spec.pieces || []).filter((p) => p.kind !== 'post').map((p) => (p.lane ? { ...p, lane: undefined } : p)) }; },
  uses: (level) => !!level.line,
  create: (ctx) => createLine(ctx),
  config: {
    about: '守线的手感：敌人离主角多近转过来打主角、守的东西多大一圈、雪团这类越滚越大的最大能到几倍。', defaults: LINE, store: { levelKey: 'line' },
    fields: [
      { k: 'turn', name: '多近转身打人', type: 'number', min: 1, max: 10, step: 0.5, unit: ' 米' },
      { k: 'growMax', name: '最多长到', type: 'number', min: 1, max: 4, step: 0.1, unit: ' 倍' },
    ],
  },
};
