// Gameplay module: the hook. Anything holds it (but a surface marked nohook,
// drawn darker: level.js) and rings hanging in the air (`ring` spots). The hook
// itself is a thing picked up like a key (a key called `hook`, mechs.js).
//
// Aiming: the aim line is the view's (the crosshair in the middle of the screen,
// intent.aim = { from, dir }), or, for the headless player, a point (intent.aimAt).
// What it meets first, if the rope from the chest reaches it (reach m, nothing in
// the way: else what is in the way), is the target; this step's `target()` says
// what and whether it holds, so the page marks it. Holding the hook button aims
// (the page brings the view over the shoulder, slows time in the air); letting
// go shoots, a tap shoots at once.
//
// Where the pull ends follows from what was hit:
//   a ring          the hands to it, flown past with all the speed
//   a wall's face   with a top it can stand on just above: up onto it (a hop off the line);
//                   without: against the wall, holding a ledge within reach, else dropping
//                   (a jump just after kicks off it)
//   the ground      there, with the speed, level (a dash)
//   a ceiling       up under it, on with the speed it had across (it drops from there)
// Something in the way on the line stops it there (a ledge within reach is held).
//
// On the line, at any time: the hook button again lets go with all the speed and
// shoots at what the crosshair is on if that holds (so they chain); jump lets go
// with a jump on top (a fast pull flings the hero far); crouch lets go; attack lets
// go into the jump attack (combat.js). Off the line it is in the air with its speed.
// At most airMax ropes are shot before the feet are back on something (ground, a
// ledge, a climbable wall, the water): the highest and farthest it gets has a bound.
//
// step(dt, intent): intent.hookHeld, hookPressed, hookReleased (a tap: pressed and released),
// intent.aim | intent.aimAt. Events (this step):
//   { type: 'hook', id, kind, at }            the rope is out (id: what it holds; kind: ring|ledge|wall|ground|ceiling)
//   { type: 'hooked', id, end, arrived }      the pull is over: end arrived|ledge|stopped|released
//   { type: 'miss', why, text }               a shot with nothing that holds under the crosshair
export const HOOK = {
  item: 'hook', // the key that is the hook
  reach: 14, // m from the chest to where it holds
  view: 60, // m the aim line looks along
  chest: 1.45, // m: where the rope leaves the hero, above the feet
  shoot: 0.12, // s the rope flies before the pull
  speed: 18, // m/s the pull
  accel: 90, // m/s^2 the pull's speed builds at (from what the hero had along the line)
  hop: [4, 4.5], // m/s on, and up, off the line onto a top
  stand: 0.45, // m off a wall's face the pull onto its top ends (the body clear of the face)
  lip: 1.4, // m: a face hit this close under a top to stand on is pulled up onto it
  hands: 2.05, // m above the feet the hands are on the line (a ring, a wall's face, a ceiling)
  ringR: 0.7, // m: the aim line passing this close to a ring is on it
  airMax: 2, // ropes shot off the ground before the feet are back on something
  again: 0.5, // s a ring just left is not picked again
  pullFlag: 'hook-pull', // set in the save (the foreman's down, 样板关 SP.11): the rope drags a foe to the hero
};
const KIND_NAMES = { foe: '敌人（拽过来）', ring: '环', ledge: '墙沿（拉上去）', wall: '墙面', ground: '地面', ceiling: '顶上' };
const WHY = { far: '太远', nohook: '这个面钩不住', air: '空中连钩用完了，落地再钩', none: '准星上没有东西', near: '太近', behind: '在背后', big: '太重，拽不动', weak: '钩索还拽不动人' };

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (v) => Math.hypot(v[0], v[1], v[2]);
const norm = (v) => { const l = len(v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Where along a ray (unit dir) it passes within r of c, or null. */
function raySphere(o, d, c, r) {
  const oc = sub(c, o); const t = dot(oc, d);
  if (t < 0) return null;
  const miss = len(sub(oc, [d[0] * t, d[1] * t, d[2] * t]));
  return miss <= r ? t : null;
}

export function createHook({ phys, level, hero, combat = null, mechs = null, world = null, tune = {}, given = false }) {
  const H = { ...HOOK, ...tune };
  const airMax = () => H.airMax + (hero.T.hookAir || 0); // more ropes in the air: a modifier (modifiers.js)
  const rings = level.spots.filter((s) => s.kind === 'ring').map((s) => ({ id: s.id, at: s.at }));
  const events = [];
  let aim = null; let shot = null; let pulling = null; let left = null; let air = 0; let aiming = false;
  const has = () => given || !!mechs?.keys.has(H.item);
  const chest = () => [hero.feet[0], hero.feet[1] + H.chest, hero.feet[2]];
  const free = () => ['ground', 'air', 'swim'].includes(hero.mode) && (!combat || (!combat.hero.act && combat.hero.hp > 0));
  const footed = () => ['ground', 'swim', 'hang', 'climb', 'mantle'].includes(hero.mode);

  /** What the aim line holds: { ok, kind, id, point, to, exit, dist } or { ok: false, why, point? }. */
  function find(intent) {
    const c = chest();
    let from; let dir;
    if (intent.aim) { from = intent.aim.from; dir = norm(intent.aim.dir); } else {
      from = c; dir = intent.aimAt ? norm(sub(intent.aimAt, c)) : [Math.sin(hero.yaw), 0, Math.cos(hero.yaw)];
    }
    let hit = phys.ray(from, dir, H.view, hero.collider);
    let ring = null; let best = hit ? hit.dist : H.view;
    for (const r of rings) {
      if (r.id === left?.id) continue;
      const t = raySphere(from, dir, r.at, H.ringR);
      if (t != null && t < best) { best = t; ring = r; }
    }
    // a foe on the line, nearer than what else it meets: with the upgraded rope, dragged over
    const foe = combat?.foesOnLine?.(from, dir, Math.min(best, H.view))[0];
    if (foe && !ring) {
      const dist = len(sub(foe.point, c));
      if (dist > H.reach) return { ok: false, why: 'far', point: foe.point, dist };
      if (!world?.state?.flags?.[H.pullFlag]) return { ok: false, why: 'weak', point: foe.point, dist };
      if (foe.big) return { ok: false, why: 'big', point: foe.point, dist };
      if (dist > 2) return { ok: true, kind: 'foe', id: foe.id, point: foe.point, dist };
    }
    if (!ring && !hit) return { ok: false, why: 'none' };
    let point = ring ? ring.at : hit.point;
    // from the chest: the rope holds what it meets first on its way there
    let d = sub(point, c); let dist = len(d);
    if (dot(d, dir) < 0 && intent.aim) return { ok: false, why: 'behind', point };
    if (dist < 1.2) return { ok: false, why: 'near', point };
    const block = phys.ray(c, norm(d), dist - 0.05, hero.collider);
    if (block && (ring || block.dist < dist - 0.2)) { hit = block; ring = null; point = block.point; d = sub(point, c); dist = block.dist; }
    if (dist > H.reach) return { ok: false, why: 'far', point, dist };
    if (!ring && hit.nohook) return { ok: false, why: 'nohook', point, dist };
    if (!footed() && air >= airMax()) return { ok: false, why: 'air', point, dist };
    if (ring) return { ok: true, kind: 'ring', id: ring.id, point, dist, to: [point[0], point[1] - H.hands, point[2]], exit: 'carry' };
    const n = hit.normal; const id = hit.id ?? hit.tag;
    if (n[1] > 0.6) return { ok: true, kind: 'ground', id, point, dist, to: [point[0], point[1] + 0.02, point[2]], exit: 'flat' };
    if (n[1] < -0.6) return { ok: true, kind: 'ceiling', id, point, dist, to: [point[0], point[1] - H.hands, point[2]], exit: 'flat' };
    // a wall's face: is there a top to stand on just above?
    const nl = Math.hypot(n[0], n[2]) || 1; const nf = [n[0] / nl, 0, n[2] / nl];
    const probe = [point[0] - nf[0] * 0.3, point[1] + H.lip + 0.3, point[2] - nf[2] * 0.3];
    const top = phys.ray(probe, [0, -1, 0], H.lip + 0.4, hero.collider);
    if (top && top.dist > 0.05 && top.normal[1] > 0.75 && !phys.bodyBlocked([probe[0], top.point[1] + 0.02, probe[2]], hero.T.radius, hero.T.crouchHeight, hero.collider)) {
      const y = top.point[1];
      return { ok: true, kind: 'ledge', id, point, dist, to: [point[0] + nf[0] * H.stand, y + 0.35, point[2] + nf[2] * H.stand], exit: [-nf[0] * H.hop[0], H.hop[1], -nf[2] * H.hop[0]], face: nf };
    }
    return { ok: true, kind: 'wall', id, point, dist, to: [point[0] + nf[0] * (hero.T.radius + 0.12), point[1] - H.hands, point[2] + nf[2] * (hero.T.radius + 0.12)], exit: 'wall', face: nf };
  }

  function fire(t) {
    if (!footed()) air += 1;
    shot = { t: 0, plan: t };
    events.push({ type: 'hook', id: t.id, kind: t.kind, at: [...t.point] });
  }

  function startPull(t) {
    const fl = Math.hypot(t.to[0] - hero.feet[0], t.to[2] - hero.feet[2]);
    if (t.face) hero.yaw = Math.atan2(-t.face[0], -t.face[2]);
    else if (fl > 0.2) hero.yaw = Math.atan2(t.to[0] - hero.feet[0], t.to[2] - hero.feet[2]);
    hero.pullTo(t.to, { speed: H.speed, accel: H.accel, exit: t.exit });
    pulling = t;
  }

  return {
    rings,
    events,
    step(dt, intent = {}) {
      events.length = 0;
      if (left && (left.t -= dt) <= 0) left = null;
      if (footed() && !pulling && !shot) air = 0;
      aiming = has() && !!intent.hookHeld;
      aim = has() && !shot ? find(intent) : null;
      const release = intent.hookReleased || (intent.hookPressed && !intent.hookHeld);
      if (shot) {
        shot.t += dt;
        if (!free() && hero.mode !== 'pull') shot = null; // knocked about, or took hold of something, while the rope flew
        else if (shot.t >= H.shoot) {
          const p = shot.plan; shot = null;
          if (p.kind === 'foe') { const got = combat.yank(p.id); events.push({ type: 'hooked', id: p.id, kind: 'foe', end: got ? 'yanked' : 'stopped', arrived: got }); } else startPull(p);
        }
      } else if (pulling && hero.mode !== 'pull') {
        // over: there, holding a ledge, stopped on the way, or let go (jump, crouch, attack)
        const end = hero.pullEnd || 'stopped';
        events.push({ type: 'hooked', id: pulling.id, kind: pulling.kind, end, arrived: end === 'arrived' || end === 'ledge' });
        if (pulling.kind === 'ring') left = { id: pulling.id, t: H.again };
        pulling = null;
      } else if (release && pulling) {
        // the button again on the line: let go with the speed, and on to what the crosshair holds
        hero.letGo();
        events.push({ type: 'hooked', id: pulling.id, kind: pulling.kind, end: 'released', arrived: false });
        if (pulling.kind === 'ring') left = { id: pulling.id, t: H.again };
        pulling = null;
        if (aim?.ok) fire(aim); else events.push({ type: 'miss', why: aim?.why || 'none', text: WHY[aim?.why || 'none'] });
      } else if (release && has() && free()) {
        if (aim?.ok) fire(aim);
        else events.push({ type: 'miss', why: aim?.why || 'none', text: WHY[aim?.why || 'none'] });
      }
    },
    reset() { shot = null; pulling = null; aim = null; left = null; air = 0; },
    /** This step's target under the crosshair (null without the hook). */
    target: () => aim,
    readout: () => ({
      has: has(), aiming, target: aim?.ok ? aim.id : null, kind: aim?.ok ? aim.kind : null, why: aim && !aim.ok ? aim.why : null,
      dist: aim?.dist ?? null, shot: !!shot, pulling: pulling?.id ?? null, airLeft: airMax() - air,
    }),
    text() {
      if (!has()) return '钩索：还没拿到';
      if (shot) return '钩索：射出去…';
      const airNote = footed() ? '' : `　空中还能钩 <b>${airMax() - air}</b> 次`;
      if (pulling) return `钩索：拉过去…　跳：甩出去　X：松手${aim?.ok ? '，接着钩准星上的' : ''}　蹲：松手${airNote}`;
      if (!aim) return '钩索：准星上没有东西';
      if (aim.ok) return `钩索：${KIND_NAMES[aim.kind]} <b>${aim.dist.toFixed(1)}</b> m，按 X 射出（按住瞄准）${airNote}`;
      return `钩索：${WHY[aim.why]}${aim.why === 'far' ? `（${aim.dist.toFixed(1)} m，最远 ${H.reach} m）` : ''}${airNote}`;
    },
    /** What the view draws: the rings, the mark where the crosshair holds (ok: green), the rope. */
    shapes() {
      const out = rings.map((r) => ({ id: r.id, type: 'ring', at: r.at, ring: r.at, air: true, hot: aim?.ok && aim.kind === 'ring' && aim.id === r.id }));
      if (has() && aim?.point && !shot) out.push({ id: 'mark', type: 'mark', at: aim.point, ok: !!aim.ok });
      const p = shot?.plan || pulling;
      if (p) {
        const c = chest(); const k = shot ? Math.min(1, shot.t / H.shoot) : 1;
        out.push({ id: 'rope', type: 'rope', chest: H.chest, at: c, to: [c[0] + (p.point[0] - c[0]) * k, c[1] + (p.point[1] - c[1]) * k, c[2] + (p.point[2] - c[2]) * k] });
      }
      return out;
    },
  };
}

export const MOD = {
  id: 'hook', name: '钩索',
  // the part it is in a game (parts.js, SU.18): which group, where it is looked at, and, off, the game without it
  // where it hangs on a game's skeleton (design.js HANG, SC.14): which loop, which line, which sorts of resource it moves, the moment's verbs
  hang: { loop: 'moment', line: 'abilities', verbs: ['hook'], choice: '走哪条路：钩上高处、飞过沟、绕到背后', cost: '要有钩得住的地方，空中连钩有次数' },
  part: {
    group: 'hero', stage: 'try', about: '钩索：对准什么都能钩上去、飞过去，空中能连钩；哪里钩不住、给不给主角',
    // on its stage (stage.js): the hook in hand, a ring, something tall to pull up to, and one it does not hold on
    show: { keys: ['hook', 'jump'], give: [HOOK.item], extra: [{ kind: 'ring', at: [0, 6, 0], label: '钩环：飞过去' }, { kind: 'box', at: [0, 5, 0], size: [3, 10, 3], label: '高台：钩上去' }, { kind: 'cyl', at: [0, 7, 0], r: 1, h: 14, label: '柱子' }, { kind: 'box', at: [0, 4, 0], size: [3, 8, 3], nohook: true, label: '钩不住' }] },
  },
  off: (spec) => ({ ...spec, ...(spec.give ? { give: spec.give.filter((x) => x !== HOOK.item) } : {}), pieces: (spec.pieces || []).filter((p) => !(p.kind === 'key' && p.id === HOOK.item)).map((p) => (p.give?.item === HOOK.item ? (({ give, ...q }) => q)(p) : p)) }),
  // a level that gives the hero the hook from the start (the test field), has it to pick up (a key
  // called hook) or has a ring
  uses: (level) => level.give.includes(HOOK.item) || level.mechs.some((m) => m.kind === 'key' && m.id === HOOK.item)
    || level.gives.some((g) => g.item === HOOK.item) || level.spots.some((s) => s.kind === 'ring'),
  create: (ctx) => createHook({ ...ctx, given: ctx.level.give.includes(HOOK.item) }),
  // what a game can set of it (config.js; read as tune over HOOK). Only how it feels: how far it reaches and how
  // many ropes in the air decide where the hero can get, and the solver proves that with the base's numbers
  config: {
    about: '钩索拉人多快、绳子飞出去要多久。钩多远、空中连钩几次决定能到哪里，求解器按底座的数证明，这里不放出来改。', defaults: HOOK,
    fields: [
      { k: 'speed', name: '拉的速度', type: 'number', min: 8, max: 40, step: 1, unit: ' 米/秒' },
      { k: 'shoot', name: '绳子飞出去', type: 'number', min: 0.02, max: 0.5, step: 0.02, unit: ' 秒' },
    ],
  },
};
