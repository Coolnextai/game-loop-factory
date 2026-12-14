// Gameplay module: a thrown stone (样板关 SQ.8; A: 引开守卫). The hero picks a pebble off the ground and
// throws it where the crosshair is (G, the 扔石 button); where it lands it clacks, as loud as
// SENSE.loud.stone (sense.js), and every guard that hears it turns, comes to look at that spot and searches
// there (combat.js hearAt, go): a way past a guard who stands in the way. Pebbles are everywhere, so there
// is no count; a short wait between throws.
//
// On in a level whose data says stones: true. step(dt, intent): intent.throwPressed, with intent.aim
// ({ from, dir }: the crosshair's line) or intent.aimAt (a point, for the headless player).
// events: { type: 'stone', at } where one lands. shapes(): the stones in the air.
export const STONE = {
  cool: 0.7, // s between throws
  reach: 24, // m: no further than this
  g: 18, // m/s² it falls with
  speed: 13, // m/s along the ground at most
};

const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };

export function createStones({ phys, level, hero, combat, tune = {} }) {
  const S = { ...STONE, ...tune };
  const flying = [];
  const events = [];
  let cool = 0; let n = 0; let thrown = 0;
  const loud = () => combat?.sense?.loud.stone ?? 11;

  function aimPoint(intent, from) {
    if (intent.aimAt) return intent.aimAt;
    let o = from; let d = [Math.sin(hero.yaw), -0.15, Math.cos(hero.yaw)];
    if (intent.aim) { o = intent.aim.from; d = norm(intent.aim.dir); }
    const hit = phys.ray(o, d, S.reach + 8, hero.collider);
    return hit ? hit.point : o.map((v, i) => v + d[i] * S.reach);
  }

  function toss(intent) {
    const from = [hero.feet[0], hero.feet[1] + 1.5, hero.feet[2]];
    let at = aimPoint(intent, from);
    const flat = Math.hypot(at[0] - from[0], at[2] - from[2]);
    if (flat > S.reach) { const k = S.reach / flat; at = [from[0] + (at[0] - from[0]) * k, at[1], from[2] + (at[2] - from[2]) * k]; }
    // the time in the air: longer the further it goes, so the arc is a throw and not a shot
    const t = Math.max(0.35, Math.min(1.6, Math.hypot(at[0] - from[0], at[2] - from[2]) / S.speed));
    const vel = [(at[0] - from[0]) / t, (at[1] - from[1] + 0.5 * S.g * t * t) / t, (at[2] - from[2]) / t];
    flying.push({ id: `s${n++}`, at: from, vel, t: 0 });
    thrown++;
    if (Math.hypot(at[0] - from[0], at[2] - from[2]) > 0.3) hero.yaw = Math.atan2(at[0] - from[0], at[2] - from[2]);
  }

  function land(s, at) {
    combat?.noise?.(at, loud(), { go: true });
    events.push({ type: 'stone', at: [...at] });
  }

  return {
    events,
    get thrown() { return thrown; },
    step(dt, intent = {}) {
      events.length = 0;
      cool = Math.max(0, cool - dt);
      const free = hero.mode === 'ground' || hero.mode === 'slide';
      if (intent.throwPressed && cool <= 0 && free) { toss(intent); cool = S.cool; }
      for (let i = flying.length - 1; i >= 0; i--) {
        const s = flying[i];
        s.vel[1] -= S.g * dt;
        const step = s.vel.map((v) => v * dt);
        const len = Math.hypot(...step);
        const hit = len > 1e-6 ? phys.ray(s.at, step.map((v) => v / len), len, hero.collider) : null;
        s.t += dt;
        if (hit) { land(s, hit.point); flying.splice(i, 1); continue; }
        s.at = s.at.map((v, k) => v + step[k]);
        if (s.at[1] < (level.killY ?? -30) || s.t > 5) flying.splice(i, 1);
      }
    },
    reset() { flying.length = 0; events.length = 0; cool = 0; },
    readout: () => ({ flying: flying.length, thrown }),
    text: () => (flying.length ? '石头飞出去了' : 'G 扔石头引开守卫'),
    shapes: () => flying.map((s) => ({ type: 'mark', id: s.id, at: s.at, ok: true })),
  };
}

export const MOD = {
  id: 'stone', name: '扔石头',
  uses: (level) => !!level.stones,
  create: (ctx) => createStones(ctx),
};
