// Gameplay module: tides. A water volume with a `tide` (level.js) has a
// surface that moves: by the clock (low, rising, high, falling, round again)
// or, with `by`, up while every switch or plate it names is on and down when
// one goes off (a sluice). The base does the rest: the hero wades, swims, is
// lifted by rising water and climbs out at an edge (controller.js), so high
// water reaches ledges that are too high from below and low water opens ways
// that are under the surface at high water.
//
// Under the surface (a way the water has closed over) the hero holds its
// breath; after TIDE.breath seconds it has drowned and comes back at the last
// checkpoint, as after falling down (combat.js), or at the start.
//
// step(dt), after the hero, the fight and the mechanisms; events (this step):
//   { type: 'tide', id, state: 'rise' | 'high' | 'fall' | 'low', text }
//   { type: 'drown', text }
// text() is a line for the panel: the state, the surface, when it turns.
export const TIDE = {
  period: 40, hold: 0.2, // s for a whole round; share of the round spent at each end
  speed: 0.5, // m/s a sluice moves
  breath: 5, // s the hero can stay under before it has drowned
};
const NAMES = { low: '低潮', rise: '涨潮', high: '满潮', fall: '退潮' };
const ease = (k) => k * k * (3 - 2 * k);

/** Where a clock tide is at time t: { state, k (0 low .. 1 high), left: s until the next state }. */
export function tidePhase(tide, t) {
  const P = tide.period ?? TIDE.period; const h = tide.hold ?? TIDE.hold;
  const u = (((t / P + (tide.phase || 0)) % 1) + 1) % 1;
  const move = 0.5 - h;
  if (u < h) return { state: 'low', k: 0, left: (h - u) * P };
  if (u < 0.5) return { state: 'rise', k: ease((u - h) / move), left: (0.5 - u) * P };
  if (u < 0.5 + h) return { state: 'high', k: 1, left: (0.5 + h - u) * P };
  return { state: 'fall', k: 1 - ease((u - 0.5 - h) / move), left: (1 - u) * P };
}

export function createTides({ phys, level, hero, combat = null, mechs = null, tune = {} }) {
  const T = { ...TIDE, ...tune };
  const list = level.waters.filter((w) => w.tide).map((w) => {
    const t = w.tide;
    if (!(t.high > t.low)) throw new Error(`water ${w.id}: a tide needs high above low`);
    if (t.by) for (const id of t.by) if (!mechs?.byId.get(id)) throw new Error(`water ${w.id}: no switch or plate called ${id}`);
    return { w, t, state: 'low' };
  });
  const events = [];
  let time = 0; let under = 0;
  const isOn = (id) => { const m = mechs.byId.get(id); return m.kind === 'switch' ? m.on : !!m.down; };

  function place(dt) {
    for (const x of list) {
      let state;
      if (x.t.by) {
        const up = x.t.by.every(isOn);
        const target = up ? x.t.high : x.t.low; const cur = x.w.max[1];
        const step = (x.t.speed ?? T.speed) * dt;
        x.w.max[1] = Math.abs(target - cur) <= step ? target : cur + Math.sign(target - cur) * step;
        state = x.w.max[1] === target ? (up ? 'high' : 'low') : (up ? 'rise' : 'fall');
      } else {
        const ph = tidePhase(x.t, time);
        x.w.max[1] = x.t.low + (x.t.high - x.t.low) * ph.k;
        state = ph.state;
      }
      if (state !== x.state) { x.state = state; events.push({ type: 'tide', id: x.w.id, state, text: `${NAMES[state]}了` }); }
    }
  }
  place(0); events.length = 0;

  return {
    list,
    events,
    step(dt) {
      events.length = 0;
      time += dt;
      place(dt);
      // holding its breath: the head under the surface of the water it is in
      const ch = hero;
      const head = ch.feet[1] + (ch.crouch ? ch.T.crouchHeight : ch.T.height);
      if (ch.water != null && head < ch.water - 0.05) under += dt; else under = 0;
      if (under >= T.breath) {
        under = 0;
        if (combat) combat.respawn(); else ch.teleport(level.spawn, level.spawnYaw * Math.PI / 180);
        events.push({ type: 'drown', text: '淹没了' });
      }
    },
    // (scripts: jump the clock to t seconds, e.g. to look at high water)
    setTime(t) { time = t; place(0); events.length = 0; },
    reset() { time = 0; under = 0; for (const x of list) { x.w.max[1] = x.t.low; x.state = null; } place(0); events.length = 0; },
    readout: () => ({ time, under, tides: list.map((x) => ({ id: x.w.id, state: x.state, surface: x.w.max[1], ...(x.t.by ? {} : { left: tidePhase(x.t, time).left }) })) }),
    text() {
      const parts = list.map((x) => `${NAMES[x.state]} <b>${x.w.max[1].toFixed(1)}</b> m${x.t.by ? '' : `，${Math.ceil(tidePhase(x.t, time).left)} 秒后${NAMES[{ low: 'rise', rise: 'high', high: 'fall', fall: 'low' }[x.state]]}`}`);
      return `潮水 ${parts.join('；')}${under > 0 ? `　憋气 <b>${Math.max(0, T.breath - under).toFixed(1)}</b> s` : ''}`;
    },
  };
}

export const MOD = {
  id: 'tide', name: '潮水涨落', level: 'mod-tide',
  uses: (level) => level.waters.some((w) => w.tide),
  create: (ctx) => createTides(ctx),
};
