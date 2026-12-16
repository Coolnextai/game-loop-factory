// Behaviour (plan SB.3, docs/28 §3: 行为): what anything that walks does, as data. A behaviour is a few states;
// each state does one thing from a fixed list (DOS: stand, go home, keep watch, wander, fight, hunt, run, follow,
// go where it is told) and says when it turns into another (WHENS: it saw the hero, the hero came near, it is
// hurt, it was given an order…). A kind of foe names one (kind.behave: a name in BEHAVES, or its own
// { start, states }); a foe placed in a level can name another (piece.behave). With none, it is what it always
// was: one that can be caught runs from the hero, one on watch keeps watch, any other stands and fights.
//
//   { start: 'home', states: {
//       home:  { do: 'home',  on: { 'aware+healed': 'fight' } },
//       fight: { do: 'fight', on: { 'hurt:0.4': 'flee', calm: 'home' } },
//       flee:  { do: 'flee',  on: { 'far:16': 'home' } } } }
//
// A condition is a name in WHENS, with a number after ':' where it takes one (near:5: the hero within 5 m),
// and several joined by '+' all have to hold. Each step the state's conditions are tried in order; the first
// that holds moves it on (up to three moves a step, never back to a state it was in this step).
//
// The doing (chasing and fighting moved here from combat.js) is told what it can do by the fight (kit):
// walking somewhere goes by the map of where its body can walk (nav.js), round walls and what has been put down;
// what its senses tell it (aware, sus, heard) is still the fight's (combat.js, sense.js).
// Pure logic; no three.js.

export const DOS = {
  still: { name: '站着', about: '站在原地，面朝主角' },
  home: { name: '回位', about: '回到放它的地方，面朝原来的方向；回到了就把血养满' },
  rounds: { name: '守着', about: '守卫：听到动静先看、再过去查、再四处找，找不到就回去；有巡逻路线照着走，没有就站岗' },
  wander: { name: '闲逛', about: '在放它的地方附近随便走走，走一段停一停' },
  fight: { name: '打', about: '追上去打：近战的在出手距离外绕着等空当，射击的保持距离，会包抄的绕到背后' },
  hunt: { name: '搜', about: '看丢了：去最后看见、听见的地方，四下张望' },
  flee: { name: '逃', about: '往离主角远的方向跑' },
  follow: { name: '跟着', about: '跟着主角：离远了追上来，近了就停下' },
  obey: { name: '听令', about: '去被指到的地方，到了就守在那里' },
};

export const WHENS = {
  aware: { name: '发现了主角', test: (f) => !!f.aware },
  calm: { name: '没发现主角，或跟丢了', test: (f) => !f.aware },
  lost: { name: '看丢了（守卫：一会儿没看见）', test: (f) => !!(f.watch && f.unseen > 0.6 && f.heard) },
  seen: { name: '又看见了', test: (f) => !(f.watch && f.unseen > 0.6 && f.heard) },
  near: { name: '主角走近，几米内', arg: '米', test: (f, s, n) => s.dist < (n ?? (f.def.flee || 7)) },
  far: { name: '主角离远，几米外', arg: '米', test: (f, s, n) => s.dist >= (n ?? (f.def.flee || 7)) },
  hurt: { name: '血少于几成', arg: '成（0～1）', test: (f, s, n) => f.hp < f.hpMax * (n ?? 0.35) },
  healed: { name: '血在几成以上', arg: '成（0～1）', test: (f, s, n) => f.hp >= f.hpMax * (n ?? 0.9) },
  ordered: { name: '有了命令', test: (f) => !!f.order },
  free: { name: '没有命令', test: (f) => !f.order },
};

// the behaviours every game has; a game can write its own the same way (kind.behave = { start, states })
export const BEHAVES = {
  fighter: {
    name: '打手', about: '站在自己的位置，发现主角就追上去打，跟丢了回去',
    start: 'home', states: { home: { do: 'home', on: { aware: 'fight' } }, fight: { do: 'fight', on: { calm: 'home' } } },
  },
  guard: {
    name: '守卫', about: '巡逻或站岗，听到看到可疑的去查；发现了就打、喊人，看丢了去搜',
    start: 'rounds', states: {
      rounds: { do: 'rounds', on: { aware: 'fight' } },
      fight: { do: 'fight', on: { lost: 'hunt', calm: 'rounds' } },
      hunt: { do: 'hunt', on: { seen: 'fight', calm: 'rounds' } },
    },
  },
  critter: {
    name: '小动物', about: '站着看你，走近了就跑，离远了停下',
    start: 'idle', states: { idle: { do: 'still', on: { near: 'flee' } }, flee: { do: 'flee', on: { far: 'idle' } } },
  },
  coward: {
    name: '胆小的打手', about: '发现了就打，血少了就逃，跑远了回去养伤，养好了再来',
    start: 'home', states: {
      home: { do: 'home', on: { 'aware+healed': 'fight' } },
      fight: { do: 'fight', on: { 'hurt:0.4': 'flee', calm: 'home' } },
      flee: { do: 'flee', on: { 'far:16': 'home' } },
    },
  },
  wanderer: {
    name: '闲逛的', about: '在自己那一片随便走，主角走近了就跑开',
    start: 'wander', states: { wander: { do: 'wander', on: { 'near:5': 'flee' } }, flee: { do: 'flee', on: { 'far:9': 'wander' } } },
  },
  pet: {
    name: '跟班', about: '跟在主角身边，主角走它也走',
    start: 'follow', states: { follow: { do: 'follow' } },
  },
  soldier: {
    name: '听令的', stage: false, about: '平时跟着主角；指给它一个地方，它就过去守在那里',
    start: 'follow', states: { follow: { do: 'follow', on: { ordered: 'obey' } }, obey: { do: 'obey', on: { free: 'follow' } } },
  },
};

export const BEHAVE = {
  look: 0.3, // s between looks at whether the straight way is open
  ahead: 10, // m of the straight way looked along (past that, it walks on and looks again)
  budget: 900, // cells all the searches for a way look at in one step, together
  near: 0.7, // m from a point of the way that counts as at it
  crowd: 0.55, // m between two bodies' edges they keep, walking (none: they press into each other)
  push: 1.4, // how hard the others push it aside, against where it walks
  followNear: 2.2, followFar: 4, // m: follow stops this near the hero, runs past this far
  roam: 4, // m round its place a wanderer goes
};

// The part (parts.js): every game whose foes walk has it. Its stage is watched: one of each kind of the game's foes
// (with what it does in the game) and one of each behaviour the game does not use yet (made from a base foe), all
// live; the hero walks up to each, stands guarding a while and walks off, and over each one is what it is doing.
export const PART = {
  id: 'behave', name: '行为和寻路', group: 'world', pick: 'always', stage: 'watch', components: [],
  about: '会走的东西平时做什么、看见主角以后做什么（巡逻、追、打、逃、跟着……），写成几个状态；走路按地图绕开墙和摆下的东西，一群不挤成一团',
  in: (spec) => (spec.pieces || []).some(walks),
  show: {
    live: true, untilDown: false, mine: walks, gap: 26, // far apart: one sees the hero at a time
    extra: ({ camp, levels }) => {
      const used = new Set();
      for (const lv of levels) for (const p of lv.pieces || []) if (walks(p)) used.add(nameOfBehave(p, camp.foeKinds?.[p.type], lv));
      return Object.entries(BEHAVES).filter(([id, b]) => b.stage !== false && !used.has(id))
        .map(([id, b]) => ({ kind: 'foe', type: 'skirmisher', id: `behave-${id}`, behave: id, label: b.name, at: [0, 0, 0] }));
    },
    routine: [{ name: '走过去，挡着看它做什么', guard: true, secs: 3.5 }, { name: '走开', back: true, secs: 2.5 }],
  },
};
function walks(p) { return p.kind === 'foe' && p.type !== 'dummy' && !p.wake && !p.lane; }
/** The behaviour a placed foe has, by name (a game's own written one is 'own'). */
function nameOfBehave(p, kind, spec) {
  const b = p.behave ?? kind?.behave;
  if (b) return typeof b === 'string' ? b : 'own';
  if (kind?.critter || p.catch) return 'critter';
  if (p.watch ?? spec?.phase === 'night') return 'guard';
  return 'fighter';
}

/** What a foe is doing now, in words (its state's DOS name), or '' before it has thought. */
export function doingOf(f) { const b = f.bmachine; const st = b && b.states[f.bstate]; return st ? DOS[st.do].name : ''; }

/** The behaviour a foe has: its placement's, its kind's, or what it always was (above). */
export function behaveOf(f) {
  const b = f.behave ?? f.def.behave;
  if (b) return typeof b === 'string' ? BEHAVES[b] : b;
  if (f.def.critter) return BEHAVES.critter;
  if (f.watch) return BEHAVES.guard;
  return BEHAVES.fighter;
}

const parse = (c) => c.split('+').map((p) => { const [k, n] = p.split(':'); return { k: k.trim(), n: n == null ? null : Number(n) }; });

/** What is wrong with a behaviour (a name or { start, states }): a list of sentences, empty when it is right. */
export function checkBehave(b, where = '行为') {
  if (typeof b === 'string') return BEHAVES[b] ? [] : [`${where}：没有“${b}”这种，有 ${Object.keys(BEHAVES).join('、')}`];
  const bad = [];
  if (!b || typeof b !== 'object' || !b.states || typeof b.states !== 'object') return [`${where}：要写成名字，或 { start, states }`];
  const names = Object.keys(b.states);
  if (!names.length) bad.push(`${where}：至少一个状态`);
  if (!b.states[b.start]) bad.push(`${where}：开始的状态“${b.start}”不在 states 里`);
  for (const [id, s] of Object.entries(b.states)) {
    if (!DOS[s?.do]) { bad.push(`${where}：状态 ${id} 做的“${s?.do}”不认识，能做的有 ${Object.keys(DOS).join('、')}`); continue; }
    for (const [c, to] of Object.entries(s.on || {})) {
      if (!b.states[to]) bad.push(`${where}：状态 ${id} 要去的“${to}”不在 states 里`);
      for (const { k, n } of parse(c)) {
        if (!WHENS[k]) bad.push(`${where}：条件“${k}”不认识，有 ${Object.keys(WHENS).join('、')}`);
        else if (n != null && (!WHENS[k].arg || !Number.isFinite(n) || n < 0)) bad.push(`${where}：条件“${k}”${WHENS[k].arg ? '后面要一个不小于 0 的数' : '后面不带数'}`);
      }
    }
  }
  return bad;
}

/** The behaviours, what they do and when they change, for the model (remake.js) and the studio. */
export function behaveContext() {
  const lines = ['行为（写在敌人种类的 behave 上，或一个敌人的 behave 上）：'];
  for (const [id, b] of Object.entries(BEHAVES)) lines.push(`- ${id}（${b.name}）：${b.about}`);
  lines.push(`自己写：{"start":"状态名","states":{"状态名":{"do":"做什么","on":{"条件":"去哪个状态"}}}}`);
  lines.push(`做什么：${Object.entries(DOS).map(([k, d]) => `${k}（${d.name}）`).join('、')}`);
  lines.push(`条件：${Object.entries(WHENS).map(([k, w]) => `${k}${w.arg ? `:数` : ''}（${w.name}）`).join('、')}；几个条件用 + 连起来是都要满足`);
  return lines.join('\n');
}

const hyp = (x, z) => Math.hypot(x, z);
const angleTo = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const DEG = Math.PI / 180;

/**
 * The behaviours of one fight's foes. kit (combat.js): { H, foes, alive, canSee, flatDist, startSwing, slow,
 * actIntent, emit, swingPhase, mind (a guard's mind, sense.js), rage, go (a direction, made safe), nav (navs(phys)),
 * bodyOf (f -> the body nav.js maps for) }.
 */
export function createBehave(kit) {
  const { H, foes, emit } = kit;
  let budget = BEHAVE.budget;

  /** Walks to a point: straight when the way there is open, else along a way found on the map (nav.js). */
  function goTo(f, target, extra = {}, dt = 1 / 60) {
    const feet = f.ch.feet;
    const goal = [target[0], target.length > 2 ? target[1] : feet[1], target.length > 2 ? target[2] : target[1]];
    const to = [goal[0] - feet[0], goal[2] - feet[2]];
    if (!kit.nav || f.ch.overBodies || f.ch.mode === 'swim') return kit.go(f, to, extra); // a flier, a swimmer: straight
    const nav = kit.nav.for(kit.bodyOf(f));
    const w = f.way || (f.way = { goal: null, ver: -1, t: 0, open: true, search: null, points: null, i: 0, reached: true });
    if (!w.goal || hyp(w.goal[0] - goal[0], w.goal[2] - goal[2]) > 1.5 || Math.abs(w.goal[1] - goal[1]) > 0.6 || w.ver !== kit.nav.version) {
      w.goal = goal; w.ver = kit.nav.version; w.t = 0; w.points = null; w.search = null;
    }
    w.t -= dt;
    if (w.t <= 0) {
      w.t = BEHAVE.look;
      const d = hyp(to[0], to[1]); const u = Math.min(1, BEHAVE.ahead / Math.max(d, 1e-3));
      const end = u < 1 ? [feet[0] + to[0] * u, feet[1], feet[2] + to[1] * u] : goal;
      w.open = nav.straight(feet, end);
      if (w.open) { w.points = null; w.search = null; }
      else if (!w.points && !w.search) w.search = nav.find(feet, goal);
    }
    if (w.open || (!w.points && !w.search)) return kit.go(f, to, extra);
    if (w.search) {
      const n = Math.min(budget, 300); budget -= n;
      const res = n > 0 ? w.search.step(n) : null;
      if (!res) return kit.go(f, to, extra); // still looking: on toward it meanwhile
      w.search = null; w.points = res.points; w.reached = res.reached; w.i = 0;
    }
    const pts = w.points;
    while (w.i < pts.length - 1 && hyp(pts[w.i][0] - feet[0], pts[w.i][2] - feet[2]) < BEHAVE.near) w.i++;
    const p = pts[w.i];
    if (w.i >= pts.length - 1 && hyp(p[0] - feet[0], p[2] - feet[2]) < BEHAVE.near) {
      if (!w.reached) return { move: [0, 0], face: Math.atan2(to[0], to[1]) }; // no way there: it waits as near as it gets
      return kit.go(f, to, extra);
    }
    return kit.go(f, [p[0] - feet[0], p[2] - feet[2]], extra);
  }

  // ---------------------------------------------------------------- what each state does
  const DO = {
    still: (f, s) => ({ move: [0, 0], face: s.yawH }),
    home(f) {
      const ch = f.ch;
      if (f.homeD > 0.6) return goTo(f, f.home, { speedCap: f.def.speed * 0.6 });
      if (f.hp < f.hpMax) { f.hp = f.hpMax; kit.rage(f, false); f.phaseN = 0; f.def = f.base; }
      return { move: [0, 0], face: f.homeYaw ?? ch.yaw };
    },
    rounds(f, s, dt) {
      if (f.watch) { const it = kit.mind(f, dt, (dir, extra) => kit.go(f, dir, extra), f.homeD, (at, extra) => goTo(f, at, extra, dt)); if (it) return it; }
      if (f.watch && f.patrol?.length) {
        // its rounds: from point to point, at a walk
        const ch = f.ch;
        const p = f.patrol[f.pi % f.patrol.length];
        const to = [p[0] - ch.feet[0], (p.length > 2 ? p[2] : p[1]) - ch.feet[2]];
        if (hyp(to[0], to[1]) < 0.8) { f.pi++; f.lookT = 0; }
        if (f.lookT < 1.2 && hyp(to[0], to[1]) < 0.8) { f.lookT += dt; return { move: [0, 0] }; }
        return goTo(f, p, { speedCap: f.def.speed * 0.38 }, dt);
      }
      return DO.home(f, s, dt);
    },
    wander(f, s, dt) {
      const ch = f.ch;
      if (!f.roamTo || f.roamT <= 0) {
        if (f.roamTo && f.roamT > -1.5 - f.rand()) { f.roamT -= dt; return { move: [0, 0] }; } // a pause between
        const a = f.rand() * Math.PI * 2; const r = (f.def.roam || BEHAVE.roam) * Math.sqrt(f.rand());
        f.roamTo = [f.home[0] + Math.sin(a) * r, f.home[1], f.home[2] + Math.cos(a) * r]; f.roamT = 6;
      }
      f.roamT -= dt;
      if (hyp(f.roamTo[0] - ch.feet[0], f.roamTo[2] - ch.feet[2]) < 0.6) { f.roamT = Math.min(f.roamT, 0); return { move: [0, 0] }; }
      return goTo(f, f.roamTo, { speedCap: f.def.speed * 0.35 }, dt);
    },
    flee: (f, s) => kit.go(f, [-s.toHero[0], -s.toHero[1]], { speedCap: f.def.speed }),
    follow(f, s, dt) {
      if (s.dist > BEHAVE.followFar) return goTo(f, H.ch.feet, { speedCap: f.def.speed }, dt);
      if (s.dist > BEHAVE.followNear) return goTo(f, H.ch.feet, { speedCap: f.def.speed * 0.45 }, dt);
      return { move: [0, 0], face: s.yawH };
    },
    obey(f, s, dt) {
      const o = f.order; if (!o) return { move: [0, 0] };
      const d = hyp(o[0] - f.ch.feet[0], o[2] - f.ch.feet[2]);
      if (d > 0.8) return goTo(f, o, { speedCap: f.def.speed }, dt);
      return { move: [0, 0], face: s.yawH };
    },
    // a guard that has lost sight of the hero does not know where it went: it goes to where it last saw or heard
    // it, and looks about there (the hunt in a stealth game, not a homing chase)
    hunt(f, s, dt) {
      const ch = f.ch;
      const to = [f.heard[0] - ch.feet[0], f.heard[2] - ch.feet[2]];
      if (hyp(to[0], to[1]) > 1.2) return goTo(f, f.heard, { speedCap: f.def.speed * 0.8 }, dt);
      f.lookT += dt;
      return { move: [0, 0], face: Math.atan2(to[0], to[1]) + Math.sin(f.lookT * 1.3) * 1.6 };
    },
    fight(f, s, dt) {
      const ch = f.ch; const def = f.def;
      const { toHero, dist, yawH, heroUp } = s;
      const go = (dir, extra) => kit.go(f, dir, extra);
      const chase = (extra = {}) => goTo(f, H.ch.feet, extra, dt);
      // circling: now and then it changes direction
      f.orbitT -= dt; if (f.orbitT <= 0) { f.orbit = f.rand() < 0.5 ? -1 : 1; f.orbitT = 1.5 + f.rand() * 1.5; }
      const side = [toHero[1] / (dist || 1) * f.orbit, -toHero[0] / (dist || 1) * f.orbit];
      const away = [-toHero[0], -toHero[1]];
      // one with a blade and a gun (the black-sail captain): it shoots while the hero is off, cuts when close
      if (def.shot && def.attacks && f.cool <= 0 && dist > (def.keep || 6) && dist < def.notice && kit.canSee(f, H)) {
        f.act = { kind: 'shoot', spec: kit.slow(def.shot), t: 0, yaw: yawH, fired: false };
        f.cool = def.cooldown[0] + f.rand() * (def.cooldown[1] - def.cooldown[0]) + def.shot.windup;
        emit('draw', { by: f.id });
        return kit.actIntent(f);
      }
      if (def.shot && !def.attacks) {
        const keep = def.keep;
        if (f.cool <= 0 && dist < def.notice && kit.canSee(f, H)) {
          f.act = { kind: 'shoot', spec: kit.slow(def.shot), t: 0, yaw: yawH, fired: false };
          f.cool = def.cooldown[0] + f.rand() * (def.cooldown[1] - def.cooldown[0]) + def.shot.windup;
          emit('draw', { by: f.id });
          return kit.actIntent(f);
        }
        if (dist < keep * 0.6) return go(away, { face: yawH });
        if (dist > keep * 1.4) return chase();
        return go(side, { face: yawH, speedCap: def.speed * 0.5 });
      }
      if (!def.attacks) return { move: [0, 0], face: yawH };
      const atk = def.attacks[0];
      const reach = atk.reach + H.ch.T.radius;
      if (f.retreat > 0) return go(away, { face: yawH, speedCap: def.speed * 0.8 });
      const swinging = foes.filter((g) => g.act?.kind === 'swing' && kit.swingPhase(g.act).phase !== 'recover').length;
      if (f.cool <= 0 && heroUp && dist <= reach * 0.95 && swinging < 2 && Math.abs(angleTo(ch.yaw, yawH)) < 50 * DEG) {
        kit.startSwing(f, kit.slow(atk), 0, yawH, H);
        f.cool = def.cooldown[0] + f.rand() * (def.cooldown[1] - def.cooldown[0]);
        return kit.actIntent(f);
      }
      // fixed in place (the sea monster): it only turns to the hero and waits for it to come in reach
      if (!def.speed) return { move: [0, 0], face: yawH };
      // a flanker (样板关 SP.17: boarders, the captain's bodyguards): with a mate already at the hero, it goes
      // round to the hero's back (round the side it is on, not through the hero) and strikes from there
      if (def.flank && heroUp) {
        const mate = foes.find((g) => g !== f && kit.alive(g) && g.aware && !g.asleep && !g.gone && kit.flatDist(g, H) < 4.5);
        if (mate) {
          const bx = H.ch.feet[0] - mate.ch.feet[0]; const bz = H.ch.feet[2] - mate.ch.feet[2]; const bl = hyp(bx, bz) || 1;
          const back = [bx / bl, bz / bl];
          const rel = [ch.feet[0] - H.ch.feet[0], ch.feet[2] - H.ch.feet[2]]; const rl = hyp(rel[0], rel[1]) || 1;
          const behind = (rel[0] * back[0] + rel[1] * back[1]) / rl;
          let spot = [H.ch.feet[0] + back[0] * reach * 0.8, H.ch.feet[2] + back[1] * reach * 0.8];
          if (behind < 0.3) {
            let o = [rel[0] - back[0] * behind * rl, rel[1] - back[1] * behind * rl]; let ol = hyp(o[0], o[1]);
            if (ol < 0.1) { o = [back[1], -back[0]]; ol = 1; }
            spot = [H.ch.feet[0] + (o[0] / ol + back[0]) * (reach + 1), H.ch.feet[2] + (o[1] / ol + back[1]) * (reach + 1)]; // out to the side and well past
          }
          const to = [spot[0] - ch.feet[0], spot[1] - ch.feet[2]];
          if (hyp(to[0], to[1]) > 0.9) {
            if (!f.flanking) { f.flanking = true; emit('flank', { by: f.id }); }
            return go(to, { speedCap: def.speed });
          }
          return { move: [0, 0], face: yawH };
        }
        f.flanking = false;
      }
      const ring = reach + 1.2;
      if (dist > ring + 0.5 || (f.cool <= 0 && swinging < 2)) return chase(dist < reach + 1.5 ? { face: yawH } : {});
      // waiting its turn: circle at the edge of reach, facing the hero
      const inOut = dist < ring - 0.5 ? away : [0, 0];
      return go([side[0] * 0.7 + inOut[0] / (dist || 1), side[1] * 0.7 + inOut[1] / (dist || 1)], { face: yawH, speedCap: def.speed * 0.55 });
    },
  };

  /** The state it is in after this step's conditions, and what it does there. */
  function think(f, s, dt) {
    const b = behaveOf(f);
    if (!b) return { move: [0, 0] };
    if (f.bstate == null || f.bmachine !== b || !b.states[f.bstate]) { f.bmachine = b; f.bstate = b.start; }
    const seen = new Set([f.bstate]);
    for (let hop = 0; hop < 3; hop++) {
      const st = b.states[f.bstate];
      let next = null;
      for (const [c, to] of Object.entries(st.on || {})) {
        if (parse(c).every(({ k, n }) => WHENS[k]?.test(f, s, n))) { next = to; break; }
      }
      if (!next || seen.has(next)) break;
      emit('state', { by: f.id, from: f.bstate, to: next });
      f.bstate = next; seen.add(next);
      if (kit.showStates) f.say = { text: DOS[b.states[next].do].name, t: kit.now() }; // on its stage: what it does now, over it
    }
    return DO[b.states[f.bstate].do](f, s, dt);
  }

  return {
    think, goTo,
    /** A new step: the searches for a way share this step's budget. */
    begin() { budget = BEHAVE.budget; },
    /** Orders foes (ids) to a point (null: no order): one that obeys goes there and keeps it. */
    order(ids, at) { for (const f of foes) if (ids.includes(f.id)) f.order = at ? [at[0], at[1] ?? f.ch.feet[1], at[2]] : null; },
  };
}

export { clamp };
