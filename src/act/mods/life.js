// Gameplay module: a town that is alive (样板关 SQ.9, docs/22 §13 世界是活的). Ambient life on the props of
// the level (props.js), all whitebox: gulls that sit on the quay in a few, take off when the hero runs at
// them (a burst of cries a guard can hear: SENSE.loud.gulls, sense.js), wheel round and settle again; smoke
// that rises off a fire. The people's rounds are the people module's (people.js routine).
//
// On where the level has gulls or a fire among its props. step(dt): after the hero.
// events: { type: 'gulls', id, at } (a flock takes off). shapes(): the birds and the smoke (modview.js).
export const LIFE = {
  birds: 3, // in a flock
  scare: 5, // m: the hero running this near makes them go
  close: 2, // m: walking this near too
  away: 14, // s up in the air before they settle again
  wheel: 7, // m round the place they sat
  puffs: 6, // smoke puffs a fire keeps going
  rise: 1.2, // m/s
};

export function createLife({ level, hero, combat = null, tune = {} }) {
  const L = { ...LIFE, ...tune };
  const flocks = (level.props || []).filter((p) => p.kind === 'gulls').map((p, n) => ({
    id: p.id, at: p.at, up: false, t: 0,
    birds: Array.from({ length: L.birds }, (_, i) => {
      const a = (i / L.birds) * Math.PI * 2 + n; const r = 0.5 + 0.35 * i;
      return { home: [p.at[0] + Math.cos(a) * r, p.at[1], p.at[2] + Math.sin(a) * r], at: [p.at[0] + Math.cos(a) * r, p.at[1], p.at[2] + Math.sin(a) * r], yaw: a, k: i * 1.7 + n };
    }),
  }));
  const fires = (level.props || []).filter((p) => p.kind === 'fire');
  const events = [];
  let time = 0;
  const loud = () => combat?.sense?.loud.gulls ?? 14;

  function lift(f) {
    f.up = true; f.t = 0;
    events.push({ type: 'gulls', id: f.id, at: [...f.at] });
    combat?.noise?.(f.at, loud(), {});
  }

  return {
    events,
    get flocks() { return flocks; },
    step(dt) {
      events.length = 0;
      time += dt;
      const sp = Math.hypot(hero.vel[0], hero.vel[2]);
      for (const f of flocks) {
        const d = Math.hypot(hero.feet[0] - f.at[0], hero.feet[2] - f.at[2]);
        if (!f.up && Math.abs(hero.feet[1] - f.at[1]) < 3 && (d < L.close || (d < L.scare && sp > 3))) lift(f);
        if (f.up) f.t += dt;
        for (const b of f.birds) {
          if (f.up && f.t < L.away) {
            // up and round in a wide ring, each at its own height and pace
            const a = time * (0.6 + 0.07 * b.k) + b.k; const rise = Math.min(1, f.t / 2);
            const want = [f.at[0] + Math.cos(a) * L.wheel, f.at[1] + 6 * rise + Math.sin(b.k + time) * 0.8, f.at[2] + Math.sin(a) * L.wheel];
            b.yaw = Math.atan2(want[0] - b.at[0], want[2] - b.at[2]);
            for (let i = 0; i < 3; i++) b.at[i] += (want[i] - b.at[i]) * Math.min(1, dt * 2.5);
            b.flap = true;
          } else {
            // back down to its place, then sits pecking about
            for (let i = 0; i < 3; i++) b.at[i] += (b.home[i] - b.at[i]) * Math.min(1, dt * 1.5);
            b.flap = Math.hypot(b.home[0] - b.at[0], b.home[1] - b.at[1], b.home[2] - b.at[2]) > 0.15;
            if (!b.flap) b.yaw += Math.sin(time * 0.9 + b.k) * dt * 0.6;
          }
        }
        if (f.up && f.t >= L.away && f.birds.every((b) => !b.flap)) f.up = false;
      }
    },
    reset() { events.length = 0; for (const f of flocks) { f.up = false; f.t = 0; for (const b of f.birds) b.at = [...b.home]; } },
    readout: () => ({ up: flocks.filter((f) => f.up).map((f) => f.id) }),
    text: () => null,
    shapes() {
      const out = [];
      for (const f of flocks) f.birds.forEach((b, i) => out.push({ type: 'gull', id: `${f.id}-${i}`, at: b.at, yaw: b.yaw, flap: b.flap }));
      for (const p of fires) {
        for (let i = 0; i < L.puffs; i++) {
          const u = ((time * L.rise) / 6 + i / L.puffs) % 1; // each puff 0..1 up its column
          out.push({ type: 'puff', id: `${p.id}-${i}`, at: [p.at[0] + Math.sin(i * 2.3 + time * 0.5) * u * 0.8, p.at[1] + 0.6 + u * 6, p.at[2] + Math.cos(i * 1.7) * u * 0.6], k: u });
        }
      }
      return out;
    },
  };
}

export const MOD = {
  id: 'life', name: '地方的生气',
  // the part it is in a game (parts.js, SU.18): which group, where it is looked at, and, off, the game without it
  // where it hangs on a game's skeleton (design.js HANG, SC.14): which loop, which line, which sorts of resource it moves, the moment's verbs
  hang: { loop: null }, // no choice of its own: it makes a place look lived in
  part: { group: 'world', stage: 'look', about: '让地方活起来的东西：飞鸟、篝火炊烟' },
  off: (spec) => ({ ...spec, pieces: (spec.pieces || []).filter((p) => p.kind !== 'gulls' && p.kind !== 'fire') }),
  uses: (level) => (level.props || []).some((p) => p.kind === 'gulls' || p.kind === 'fire'),
  create: (ctx) => createLife(ctx),
  // what a game can set of it (config.js; read as tune over LIFE)
  config: {
    about: '海鸥一群几只、人跑多近它们会飞走、飞起来多久再落下。', defaults: LIFE,
    fields: [
      { k: 'birds', name: '一群几只', type: 'number', min: 0, max: 8, step: 1, int: true },
      { k: 'scare', name: '跑多近会飞走', type: 'number', min: 1, max: 12, step: 0.5, unit: ' 米' },
      { k: 'away', name: '飞多久再落', type: 'number', min: 2, max: 40, step: 1, unit: ' 秒' },
    ],
  },
};
