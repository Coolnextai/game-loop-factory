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
// Keep the same four metres between bolting and resuming a walk when a
// placement supplies its own warning radius.
const wander = (radius) => ({
  start: 'wander', states: { wander: { do: 'wander', on: { ['near:' + radius]: 'flee' } }, flee: { do: 'flee', on: { ['far:' + (radius + 4)]: 'wander' } } },
});
// Resolve once when placing it. Changing a state machine's identity during
// think() would reset it to the start state every frame.
export function localBehaviour(b, radius) {
  return b === 'wanderer' && radius ? wander(radius) : b;
}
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
    ...wander(5),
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
  recheck: 1.5, // m the goal moves before it looks again whether the way goes all the way there
  near: 0.7, // m from the goal that counts as there
  crowd: 0.55, // m between two bodies' edges they keep, walking (none: they press into each other)
  apart: 2, // how hard a crowd's agents keep apart (DetourCrowd's separation)
  push: 1.4, // how hard the others push one aside that walks without a map (a flier, one off it)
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

  // The crowd (DetourCrowd, nav.js): every body that walks somewhere on a map is an agent of the map's crowd. The
  // crowd finds its way (a corridor along the mesh, mended as it goes and when a thing is put down) and steers it
  // round the others (separation and avoidance), as the crowds of Unity, Unreal and Godot do; only the direction
  // is taken from it: the body walks by the physics (its speed, its steps, a push), and where the body is goes back
  // to its agent every step, so the two never part.
  const agents = new Set();
  function dropAgent(f) { const A = f.agent; if (!A) return; A.crowd.removeAgent(A.a); f.agent = null; agents.delete(f); }
  function agentOf(f, nav) {
    if (f.agent?.nav === nav) return f.agent;
    dropAgent(f);
    const at = nav.crowd && nav.nodeAt(f.ch.feet);
    if (!at) return null;
    const r = f.ch.T.radius + BEHAVE.crowd / 2;
    const a = nav.crowd.addAgent(at, {
      radius: r, height: f.ch.T.height, maxAcceleration: 60, maxSpeed: Math.max(0.3, f.def.speed || 1),
      collisionQueryRange: r * 10, pathOptimizationRange: r * 30, separationWeight: BEHAVE.apart,
      updateFlags: 1 | 2 | 4 | 8 | 16, // turns ahead, avoidance, separation, a straighter corridor (seen, and by the map)
    });
    if (!(a.agentIndex >= 0)) return null; // the crowd is full: it walks straight
    f.agent = { nav, crowd: nav.crowd, a, goal: null, ver: -1, cap: null, reached: true, used: true };
    agents.add(f);
    return f.agent;
  }

  // A pilot can hand back a body pressed against a convex corner. The
  // crowd's preferred velocity can then point into the edge indefinitely.
  // Only after sustained effort without actual travel, steer briefly toward
  // the next usable corner. The normal ledge and collision checks still run.
  function unstuck(A,p,dt){
    if(A.turn){
      const dx=A.turn[0]-p[0],dz=A.turn[2]-p[2];
      A.remaining-=dt;
      if(A.remaining>0 && hyp(dx,dz)>.4)return [dx,dz];
      A.turn=null;A.still=0;
    }
    if(!A.still || hyp(p[0]-A.x,p[2]-A.z)>.16){
      A.x=p[0];A.z=p[2];A.still=0;
    }
    A.still+=dt;
    if(A.still<.65)return;
    A.still=0;
    const route=A.nav.path(p,A.goal);
    A.turn=route?.points.find(q=>hyp(q[0]-p[0],q[2]-p[2])>1);
    if(A.turn){
      A.remaining=.45;
      // The navmesh can round off a steep bank. If we already tried
      // this corner and are still here, skirt it instead of repeatedly
      // pushing into the same slope. Keep steering through kit.go so
      // cliff checks and body collisions still decide how far we get.
      if(A.stallAt && hyp(p[0]-A.stallAt[0],p[2]-A.stallAt[2])<1.5){
        const angle=Math.atan2(A.turn[0]-p[0],A.turn[2]-p[2]);
        const side=A.detours++%2?1:-1;
        const d=Math.min(6,3+.75*A.detours);
        for(const delta of [side*1.65,-side*1.65,side*2.1,-side*2.1]){
          const q=A.nav.closest([p[0]+Math.sin(angle+delta)*d,p[1],p[2]+Math.cos(angle+delta)*d]);
          if(!q || !A.nav.straight(p,q) || Math.abs(q[1]-p[1])>d*.45)continue;
          A.turn=q;A.remaining=2;
          break;
        }
      }else {A.stallAt=[...p];A.detours=0;}
      return [A.turn[0]-p[0],A.turn[2]-p[2]];
    }
  }

  /** Walks to a point: its agent's way and steering (the crowd above); straight where there is no map. */
  function goTo(f, target, extra = {}, dt = 0) {
    const feet = f.ch.feet;
    const goal = [target[0], target.length > 2 ? target[1] : feet[1], target.length > 2 ? target[2] : target[1]];
    const to = [goal[0] - feet[0], goal[2] - feet[2]];
    if (!kit.nav || f.ch.mode === 'swim') return kit.go(f, to, extra);
    const nav = kit.nav.for(kit.bodyOf(f), { overBodies: f.ch.overBodies });
    const A = agentOf(f, nav);
    if (!A) return kit.go(f, to, extra); // not on the map (a crate, a mover): straight
    A.used = true;
    const cap = Math.max(0.3, extra.speedCap ?? f.def.speed ?? 1);
    if (A.cap !== cap) { A.a.updateParameters({ maxSpeed: cap }); A.cap = cap; }
    if (!A.goal || hyp(A.goal[0] - goal[0], A.goal[2] - goal[2]) > 0.5 || Math.abs(A.goal[1] - goal[1]) > 0.6 || A.ver !== kit.nav.version) {
      // a new goal (or the map changed): is there a way all the way (else it goes as near as there is one)?
      if (!A.goal || hyp(A.goal[0] - goal[0], A.goal[2] - goal[2]) > BEHAVE.recheck || A.ver !== kit.nav.version) A.reached = nav.path(feet, goal)?.reached ?? true;
      const end = nav.closest(goal);
      if (end) A.a.requestMoveTarget({ x: end[0], y: end[1], z: end[2] });
      A.goal = goal; A.ver = kit.nav.version;
      A.still=0;A.turn=null;
    }
    const v = A.a.desiredVelocityObstacleAdjusted();
    if (hyp(v.x, v.z) > 0.05) {
      const corner=(f.lane || f.site || f.pet) && dt>0 && hyp(...to)>1.6 && unstuck(A,feet,dt);
      return kit.go(f, corner || [v.x, v.z], extra);
    }
    A.still=0;A.turn=null;
    // it stands: there (the last bit straight: the goal is a body, off the middle of the map), or as near as it gets
    if (!A.reached && hyp(to[0], to[1]) > BEHAVE.near) return { move: [0, 0], face: Math.atan2(to[0], to[1]) };
    return kit.go(f, to, extra);
  }

  const volley = (f) => foes.filter((g) => g !== f && g.site === f.site && g.act?.kind === 'shoot').length;

  // ---------------------------------------------------------------- what each state does
  const DO = {
    still: (f, s) => ({ move: [0, 0], face: s.yawH }),
    home(f) {
      const ch = f.ch;
      if (f.homeD > 0.6) return goTo(f, f.home, { speedCap: f.def.speed * 0.6 });
      // A ranged attacker may never enter notice distance. Reaching home
      // alone must not undo every bolt or companion hit on the next tick.
      if (f.hp < f.hpMax && kit.now() >= (f.recoverAt ?? 0)) {
        f.hp = f.hpMax; kit.rage(f, false); f.phaseN = 0; f.def = f.base;
      }
      return { move: [0, 0], face: f.homeYaw ?? ch.yaw };
    },
    rounds(f, s, dt) {
      if (f.watch) { const it = kit.mind(f, dt, (dir, extra) => kit.go(f, dir, extra), f.homeD, (at, extra) => goTo(f, at, extra, dt)); if (it) return it; }
      if (f.watch && f.patrol?.length) {
        // its rounds: from point to point, at a walk
        const ch = f.ch;
        if (f.hp < f.hpMax && f.homeD < 7 && kit.now() >= (f.recoverAt ?? 0)) f.hp = f.hpMax; // back on its rounds: mended
        const p = f.patrol[f.pi % f.patrol.length];
        const to = [p[0] - ch.feet[0], (p.length > 2 ? p[2] : p[1]) - ch.feet[2]];
        // (def.graze: [least, most] seconds a beast stands at each point, its back to somebody)
        const graze = f.def.graze;
        if (graze && f.grazeT == null) f.grazeT = f.rand() * graze[1];
        if (graze && f.grazeT > 0) { f.grazeT -= dt; return { move: [0, 0] }; }
        if (hyp(to[0], to[1]) < 0.8) { f.pi++; f.lookT = 0; if (graze) f.grazeT = graze[0] + f.rand() * (graze[1] - graze[0]); }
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
    flee: (f, s) => {
      let dir=[-s.toHero[0],-s.toHero[1]];
      // A territorial animal doubles back at its habitat boundary instead
      // of leading every chase into the water or out of the playable space.
      if(f.def.rangeHome && f.homeD>=f.def.rangeHome) {
        const x=f.home[0]-f.ch.feet[0], z=f.home[2]-f.ch.feet[2];
        const sign=x*dir[1]-z*dir[0]>=0?1:-1;
        dir=[x-z*sign*1.8,z+x*sign*1.8];
      }
      return kit.go(f,dir,{speedCap:f.def.speed});
    },
    follow(f, s, dt) {
      if (s.dist > BEHAVE.followFar) return goTo(f, H.ch.feet, { speedCap: f.def.speed }, dt);
      if(f.followSlot) {
        const [x,z]=f.followSlot;
        const [hx,hy,hz]=H.ch.feet, c=Math.cos(H.ch.yaw), sn=Math.sin(H.ch.yaw);
        const tx=hx-x*c+z*sn, tz=hz+x*sn+z*c;
        if(hyp(tx-f.ch.feet[0],tz-f.ch.feet[2])>.47){
          return goTo(f,[tx,hy,tz],{speedCap:f.def.speed*.72},dt);
        }
        return {move:[0,0],face:s.yawH};
      }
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
      const T = s.prey || H; // whom it is after (combat.js preyOf): all below is about that one
      const go = (dir, extra) => kit.go(f, dir, extra);
      const chase = (extra = {}) => goTo(f, T.ch.feet, extra, dt);
      // circling: now and then it changes direction
      f.orbitT -= dt; if (f.orbitT <= 0) { f.orbit = f.rand() < 0.5 ? -1 : 1; f.orbitT = 1.5 + f.rand() * 1.5; }
      const side = [toHero[1] / (dist || 1) * f.orbit, -toHero[0] / (dist || 1) * f.orbit];
      const away = [-toHero[0], -toHero[1]];
      // one with a blade and a gun (the black-sail captain): it shoots while the hero is off, cuts when close
      if (def.shot && def.attacks && f.cool <= 0 && dist > (def.keep || 6) && dist < (def.shot.r || def.notice) && kit.canSee(f, T) && !(def.shot.turns && volley(f) >= def.shot.turns)) {
        f.act = { kind: 'shoot', spec: kit.slow(def.shot), t: 0, yaw: yawH, fired: false, target: T };
        f.cool = def.cooldown[0] + f.rand() * (def.cooldown[1] - def.cooldown[0]) + def.shot.windup;
        emit('draw', { by: f.id });
        return kit.actIntent(f);
      }
      if (def.shot && !def.attacks) {
        const keep = def.keep;
        if (f.cool <= 0 && dist < def.notice && kit.canSee(f, T)) {
          f.act = { kind: 'shoot', spec: kit.slow(def.shot), t: 0, yaw: yawH, fired: false, target: T };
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
      const reach = atk.reach + T.ch.T.radius;
      if (f.retreat > 0) return go(away, { face: yawH, speedCap: def.speed * 0.8 });
      const swinging = foes.filter((g) => g.act?.kind === 'swing' && kit.swingPhase(g.act).phase !== 'recover').length;
      const most = kit.atOnce?.(f) ?? 2;
      if (f.cool <= 0 && heroUp && dist <= reach * 0.95 && (swinging < most || f.grit > 0) && Math.abs(angleTo(ch.yaw, yawH)) < 50 * DEG) {
        kit.startSwing(f, kit.slow(atk), 0, yawH, T);
        f.cool = def.cooldown[0] + f.rand() * (def.cooldown[1] - def.cooldown[0]);
        return kit.actIntent(f);
      }
      // a leap (def.pounce: an attack with from, to: the metres it is thrown over): it closes the gap in one
      // bound, along the line it faced when it left the ground, so a step aside lets it by
      const leap = def.pounce;
      if (leap && f.cool <= 0 && heroUp && dist > leap.from && dist < leap.to && swinging < most && Math.abs(angleTo(ch.yaw, yawH)) < 40 * DEG && kit.canSee(f, T)) {
        kit.startSwing(f, kit.slow(leap), 0, yawH, T);
        f.act.leap = true;
        f.cool = def.cooldown[0] + f.rand() * (def.cooldown[1] - def.cooldown[0]) + 0.5;
        return kit.actIntent(f);
      }
      // fixed in place (the sea monster): it only turns to the hero and waits for it to come in reach
      if (!def.speed) return { move: [0, 0], face: yawH };
      // a flanker (样板关 SP.17: boarders, the captain's bodyguards): with a mate already at the hero, it goes
      // round to the hero's back (round the side it is on, not through the hero) and strikes from there
      if (def.flank && heroUp) {
        const mate = foes.find((g) => g !== f && kit.alive(g) && g.aware && !g.asleep && !g.gone && kit.flatDist(g, T) < 4.5);
        if (mate) {
          const bx = T.ch.feet[0] - mate.ch.feet[0]; const bz = T.ch.feet[2] - mate.ch.feet[2]; const bl = hyp(bx, bz) || 1;
          const back = [bx / bl, bz / bl];
          const rel = [ch.feet[0] - T.ch.feet[0], ch.feet[2] - T.ch.feet[2]]; const rl = hyp(rel[0], rel[1]) || 1;
          const behind = (rel[0] * back[0] + rel[1] * back[1]) / rl;
          let spot = [T.ch.feet[0] + back[0] * reach * 0.8, T.ch.feet[2] + back[1] * reach * 0.8];
          if (behind < 0.3) {
            let o = [rel[0] - back[0] * behind * rl, rel[1] - back[1] * behind * rl]; let ol = hyp(o[0], o[1]);
            if (ol < 0.1) { o = [back[1], -back[0]]; ol = 1; }
            spot = [T.ch.feet[0] + (o[0] / ol + back[0]) * (reach + 1), T.ch.feet[2] + (o[1] / ol + back[1]) * (reach + 1)]; // out to the side and well past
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
      // one that fights from off (def.kite): it keeps its distance and works round, coming no closer than it must
      if (def.kite && def.shot && dist > reach + 0.6) {
        if (dist < def.keep * 0.75) return go([away[0] + side[0] * dist * 0.5, away[1] + side[1] * dist * 0.5], { face: yawH, speedCap: def.speed * 0.8 });
        if (dist > (def.shot.r || def.notice) * 0.85 || !kit.canSee(f, T)) return chase();
        return go(side, { face: yawH, speedCap: def.speed * 0.6 });
      }
      const ring = reach + 1.2;
      if (dist > ring + 0.5 || (f.cool <= 0 && swinging < most)) return chase(dist < reach + 1.5 ? { face: yawH } : {});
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
    /** A new step: each agent is put where its body is (an unused one stands), and the crowds step once. */
    begin(dt = 1 / 60) {
      const crowds = new Set();
      for (const f of agents) {
        const A = f.agent;
        if (f.gone || !kit.alive(f)) { dropAgent(f); continue; }
        if (!A.used && A.goal) { A.a.resetMoveTarget(); A.goal = null; }
        A.used = false;
        const p = f.ch.feet; const q = A.a.position();
        if (hyp(p[0] - q.x, p[2] - q.z) > 1 || Math.abs(p[1] - q.y) > 1.5) {
          // knocked, carried, fallen: put back on the map (its way is found again)
          const n = A.nav.nodeAt(p); if (n) { A.a.teleport(n); A.goal = null; }
        } else { A.a.raw.set_npos(0, p[0]); A.a.raw.set_npos(2, p[2]); } // (the height stays the map's)
        crowds.add(A.crowd);
      }
      for (const c of crowds) c.update(dt);
    },
    /** Orders foes (ids) to a point (null: no order): one that obeys goes there and keeps it. */
    order(ids, at, allies = []) { for (const f of [...foes, ...allies]) if (ids.includes(f.id)) f.order = at ? [at[0], at[1] ?? f.ch.feet[1], at[2]] : null; },
  };
}

export { clamp };
