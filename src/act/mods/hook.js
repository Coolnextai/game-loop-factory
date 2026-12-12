// Gameplay module: the hook. Hook points (a ring on a pole at a ledge's edge,
// or a ring in the air: `air: true`; level.js spots) and the hook itself, a
// thing picked up like a key (a key called `hook`, mechs.js). With it, pressing
// the hook button (X; touch 钩) while a hook point is in reach, in view and in
// front of where the player looks shoots the rope; the base pulls the hero up
// the line (ch.pullTo), the speed building from what it had. A pole's pull ends
// just short of it, hopping off onto the ledge; a ring in the air is flown past
// with all the speed. Something in the way on the line stops the pull there.
//
// On the line, at any time: hook again lets go with all the speed, and shoots
// at another hook point in sight if there is one (so they chain); jump lets go
// with a jump on top (a fast pull flings the hero far); crouch lets go; attack
// lets go into the jump attack (combat.js). Off the line it is in the air with
// its speed: a ledge, a wall, the water, a jump just after (coyote) all follow.
//
// So the hook is a key that opens every gap too wide to jump and every wall
// too high to climb that has a hook point across it: the ability table has
// how wide and how high (hookGap, hookUp, measure.js), the dungeon solver
// treats a `hook` link as locked until the hook is taken (dungeon.js).
//
// step(dt, intent): intent.hookPressed, intent.aimYaw (where the player looks; the hero's facing
// if absent). Events (this step):
//   { type: 'hook', id }                     the rope is out to hook point id
//   { type: 'hooked', id, arrived, text? }   the pull is over: there, or stopped on the way
export const HOOK = {
  item: 'hook', // the key that is the hook
  reach: 14, // m from the chest to the ring
  cone: 55, // degrees either side of where the player looks
  ring: 2.2, // m: the ring above the pole's foot
  chest: 1.45, // m: where the rope leaves the hero, above the feet
  shoot: 0.12, // s the rope flies before the pull
  speed: 18, // m/s the pull
  accel: 90, // m/s^2 the pull's speed builds at (from what the hero had along the line)
  hop: [4, 4.5], // m/s on, and up, when it arrives: onto the ledge
  stand: 0.45, // m short of the pole the pull ends (the body clear of the ledge's face)
  hands: 2.05, // m above the feet the hands are on the line (a ring in the air: the feet go under it)
  again: 0.5, // s a hook point just left is not picked again
};
const DEG = Math.PI / 180;
const angleTo = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

export function createHook({ phys, level, hero, combat = null, mechs = null, tune = {}, given = false }) {
  const H = { ...HOOK, ...tune };
  const points = level.spots.filter((s) => s.kind === 'hookpoint')
    .map((s) => ({ id: s.id, at: s.at, air: !!s.air, ring: s.air ? [...s.at] : [s.at[0], s.at[1] + H.ring, s.at[2]] }));
  const events = [];
  let target = null; let shot = null; let pulling = null; let left = null; // left: { id, t } just let go of
  const has = () => given || !!mechs?.keys.has(H.item);
  const chest = () => [hero.feet[0], hero.feet[1] + H.chest, hero.feet[2]];
  const free = () => ['ground', 'air', 'swim'].includes(hero.mode) && (!combat || (!combat.hero.act && combat.hero.hp > 0));

  /** The best hook point from here, looking along yaw: in reach, in front, nothing in the way. */
  function pick(yaw, skip = null) {
    const c = chest(); let best = null;
    for (const p of points) {
      if (p.id === skip || p.id === left?.id) continue;
      const d = [p.ring[0] - c[0], p.ring[1] - c[1], p.ring[2] - c[2]];
      const dist = Math.hypot(d[0], d[1], d[2]); const flat = Math.hypot(d[0], d[2]);
      if (dist > H.reach || dist < (p.air ? 2.5 : 1)) continue;
      // already there: standing by its pole, at its height or above
      const footFlat = Math.hypot(p.at[0] - hero.feet[0], p.at[2] - hero.feet[2]);
      if (!p.air && footFlat < 4 && hero.feet[1] > p.at[1] - 0.5) continue;
      // right under one up a wall it may be behind the line of sight's cone
      const off = flat < 1.5 ? 0 : Math.abs(angleTo(yaw, Math.atan2(d[0], d[2])));
      if (off > H.cone * DEG) continue;
      const hit = phys.ray(c, [d[0] / dist, d[1] / dist, d[2] / dist], dist, hero.collider);
      if (hit && hit.dist < dist - 0.25) continue;
      const score = dist + off * 6;
      if (!best || score < best.score) best = { p, dist, score };
    }
    return best;
  }

  function startPull(p) {
    if (p.air) {
      // the hands to the ring, the feet under it; past it with all the speed
      const to = [p.ring[0], p.ring[1] - H.hands, p.ring[2]];
      const fl = Math.hypot(to[0] - hero.feet[0], to[2] - hero.feet[2]);
      if (fl > 0.2) hero.yaw = Math.atan2(to[0] - hero.feet[0], to[2] - hero.feet[2]);
      hero.pullTo(to, { speed: H.speed, accel: H.accel, exit: 'carry' });
      pulling = p; return;
    }
    // to just short of the pole on the hero's side of it, a little above its foot; off it onto the ledge
    let away = [hero.feet[0] - p.at[0], 0, hero.feet[2] - p.at[2]]; let l = Math.hypot(away[0], away[2]);
    if (l < 0.2) { away = [-Math.sin(hero.yaw), 0, -Math.cos(hero.yaw)]; l = 1; }
    away = [away[0] / l, 0, away[2] / l];
    const to = [p.at[0] + away[0] * H.stand, p.at[1] + 0.35, p.at[2] + away[2] * H.stand];
    hero.yaw = Math.atan2(-away[0], -away[2]);
    hero.pullTo(to, { speed: H.speed, accel: H.accel, exit: [-away[0] * H.hop[0], H.hop[1], -away[2] * H.hop[0]] });
    pulling = p;
  }
  const leave = (p) => { left = { id: p.id, t: H.again }; };

  return {
    points,
    events,
    step(dt, intent = {}) {
      events.length = 0;
      if (left && (left.t -= dt) <= 0) left = null;
      // on the line too: another hook point to go on to
      const aiming = has() && !shot && (pulling ? hero.mode === 'pull' : free());
      const pk = aiming ? pick(intent.aimYaw ?? hero.yaw, pulling?.id) : null;
      target = pk ? { id: pk.p.id, dist: pk.dist, p: pk.p } : null;
      if (shot) {
        shot.t += dt;
        if (!free()) shot = null; // knocked about, or grabbed something, while the rope flew
        else if (shot.t >= H.shoot) { startPull(shot.p); shot = null; }
      } else if (pulling && hero.mode !== 'pull') {
        // over: there, stopped on the way, or let go (jump, crouch, attack)
        const end = hero.pullEnd || 'stopped';
        events.push({ type: 'hooked', id: pulling.id, arrived: end === 'arrived', end, ...(end === 'stopped' ? { text: '钩索被挡住了' } : {}) });
        leave(pulling); pulling = null;
      } else if (intent.hookPressed && pulling) {
        // hook again on the line: let go with the speed, and on to the next hook point if there is one
        hero.letGo();
        events.push({ type: 'hooked', id: pulling.id, arrived: false, end: 'released' });
        leave(pulling); pulling = null;
        if (target) { shot = { p: target.p, t: 0 }; events.push({ type: 'hook', id: target.id }); }
      } else if (intent.hookPressed && target) {
        shot = { p: target.p, t: 0 };
        events.push({ type: 'hook', id: target.id });
      }
    },
    reset() { shot = null; pulling = null; target = null; left = null; },
    readout: () => ({ has: has(), target: target?.id ?? null, dist: target?.dist ?? null, shot: !!shot, pulling: pulling?.id ?? null }),
    text() {
      if (!has()) return '钩索：还没拿到';
      if (shot) return '钩索：射出去…';
      if (pulling) return target ? `钩索：拉过去…　钩：换到下一个钩点　跳：甩出去` : '钩索：拉过去…　跳：甩出去　钩、蹲：松手';
      return target ? `钩索：钩点 <b>${target.dist.toFixed(1)}</b> m，按 X（触屏：钩）` : '钩索：没有够得着的钩点（对准钩点，在 14 m 内）';
    },
    /** What the view draws: the rings on their poles (hot: the one a press would shoot at), the rope. */
    shapes() {
      const out = points.map((p) => ({ id: p.id, type: 'ring', at: p.at, ring: p.ring, air: p.air, hot: target?.id === p.id }));
      const to = shot?.p || pulling;
      if (to) {
        const c = chest(); const k = shot ? Math.min(1, shot.t / H.shoot) : 1;
        out.push({ id: 'rope', type: 'rope', chest: H.chest, at: c, to: [c[0] + (to.ring[0] - c[0]) * k, c[1] + (to.ring[1] - c[1]) * k, c[2] + (to.ring[2] - c[2]) * k] });
      }
      return out;
    },
  };
}

export const MOD = {
  id: 'hook', name: '钩索', level: 'mod-hook',
  uses: (level) => level.spots.some((s) => s.kind === 'hookpoint'),
  create: (ctx) => createHook(ctx),
};
