// Gameplay: the thief's tricks (样板关 SP.16, docs/22; P16 开锁、炸药、下药). Three ways round a guard or a
// wall that a blade does not open, each an item in the bag used at a thing in the level:
//   a lockpick: a chest with lock (mods/things.js) opens with one, used up
//   powder: a breakable wall with bomb: true (mechs.js) only powder breaks. F at it with powder in the
//     bag lays a keg (one powder used); after a fuse it blasts (react.js, SB.1): what the blast reaches
//     reacts by its properties — the wall (only a blast breaks it) is gone and stays gone (its flag), the
//     guards on watch within hear m come to look, whoever stands within hurt m is hurt and, if it stuns,
//     dazed. Nothing here says what a blast does: the reaction table does
//   a sleeping draught: { kind: 'cask', id, at, yaw?, name, guards: [foe ids], item?: 'draught' }
//     F at it with the draught: one used; after a while those guards (still on their feet, not after
//     the hero) drink it: a sleep reaches each (react.js), and any that sleeps falls asleep where it stands
// step(dt, intent): intent.talkPressed (when the module's thing is the nearest, mods/index.js).
// events: { type: 'drugged' | 'asleep' | 'need', id, text } (the keg's fuse and blast are the reactions' events, react.js)
export const TRICKS = { reach: 2.4, fuse: 2.5, hear: 28, hurt: 3.2, hurtDmg: 3, drink: 4, cask: [0.9, 1.1, 0.9] };
const hyp = (x, z) => Math.sqrt(x * x + z * z);

export function createTricks({ phys, level, hero, combat = null, mechs = null, world, react = null, tune = {} }) {
  const T = { ...TRICKS, ...tune };
  if (!react) throw new Error('the tricks need the reactions (react.js): made by createMods');
  const walls = (mechs?.list || []).filter((m) => m.kind === 'breakable' && m.bomb);
  const casks = level.spots.filter((s) => s.kind === 'cask').map((c) => ({ ...c, item: c.item || 'draught', name: c.name || '酒桶', guards: c.guards || [], spiked: false }));
  const ids = new Set(combat?.foes.map((f) => f.id) || []);
  for (const c of casks) {
    if (!world.items.has(c.item)) throw new Error(`cask ${c.id}: no item ${c.item}`);
    for (const g of c.guards) if (combat && !ids.has(g)) throw new Error(`cask ${c.id}: no foe ${g}`);
    phys.addBox({ tag: 'cask', id: c.id, nohook: true }, [c.at[0], c.at[1] + T.cask[1] / 2, c.at[2]], T.cask.map((v) => v / 2), c.yaw || 0);
  }
  for (const w of walls) if (w.flag && world.state.flags[w.flag]) mechs.blast(w.id); // blown on an earlier visit
  const bag = world.bag;
  const events = [];
  const timers = []; // { t, fn }
  const nameOf = (id) => bag.def(id).name;
  const distWall = (w) => { const dx = Math.max(0, Math.abs(hero.feet[0] - w.at[0]) - w.half[0]); const dz = Math.max(0, Math.abs(hero.feet[2] - w.at[2]) - w.half[2]); return hyp(dx, dz); };
  const near = () => {
    let best = null; let d0 = T.reach;
    for (const w of walls) { if (w.broken || w.keg) continue; const d = distWall(w); if (d < d0 && Math.abs(hero.feet[1] - (w.at[1] - (w.half?.[1] || 0))) < 3) { d0 = d; best = { w, d }; } }
    for (const c of casks) { if (c.spiked) continue; const d = hyp(c.at[0] - hero.feet[0], c.at[2] - hero.feet[2]); if (d < d0 && Math.abs(hero.feet[1] - c.at[1]) < 2) { d0 = d; best = { c, d }; } }
    return best;
  };
  function light(w) {
    if (bag.count('powder') < 1) { events.push({ type: 'need', id: w.id, item: 'powder', text: `${w.name}砍不动，要${world.items.has('powder') ? nameOf('powder') : '炸药'}` }); return; }
    bag.take('powder', 1); w.keg = true;
    // laid at the wall's foot, where its keg is drawn
    const at = [w.at[0], w.at[1] - (w.half?.[1] || 0), w.at[2]];
    react.bomb({ at, fuse: T.fuse, r: T.hurt, hear: T.hear, dmg: T.hurtDmg, by: w.id, then: () => { w.keg = false; } });
  }
  function spike(c) {
    if (bag.count(c.item) < 1) { events.push({ type: 'need', id: c.id, item: c.item, text: `${c.name}：要${nameOf(c.item)}才能下药` }); return; }
    bag.take(c.item, 1); c.spiked = true;
    events.push({ type: 'drugged', id: c.id, text: `往${c.name}里倒了${nameOf(c.item)}，等守卫来喝` });
    timers.push({ t: T.drink, fn: () => {
      const awake = combat ? c.guards.filter((id) => { const f = combat.foes.find((x) => x.id === id); return f && !f.aware && f.hp > 0 && !f.gone; }) : [];
      const slept = react.emit({ on: 'sleep', at: c.at, only: awake, by: c.id, text: '' }).sleep || [];
      events.push({ type: 'asleep', id: c.id, guards: slept, text: slept.length ? `${slept.length} 个守卫喝了酒，睡倒了` : '没人喝那桶酒' });
    } });
  }
  return {
    events,
    step(dt, intent) {
      events.length = 0;
      for (let i = timers.length - 1; i >= 0; i--) { timers[i].t -= dt; if (timers[i].t <= 0) { const { fn } = timers.splice(i, 1)[0]; fn(); } }
      if (!intent.talkPressed) return;
      const n = near(); if (!n) return;
      if (n.w) light(n.w); else spike(n.c);
    },
    reach() { const n = near(); return n ? n.d : Infinity; },
    spot() { const n = near(); if (!n) return null; return n.w ? { at: n.w.at, h: (n.w.half?.[1] || 0) + 0.4 } : { at: n.c.at, h: 1.4 }; },
    act() { const n = near(); return n ? (n.w ? '放炸药' : '下药') : null; },
    reset() { timers.length = 0; for (const w of walls) w.keg = false; },
    shapes() {
      return [
        ...casks.map((c) => ({ id: c.id, type: 'cask', at: c.at, yaw: c.yaw, size: T.cask, spiked: c.spiked })),
      ];
    },
    readout() { return { walls: walls.map((w) => ({ id: w.id, broken: !!w.broken })), casks: casks.map((c) => ({ id: c.id, spiked: c.spiked })), fuses: timers.length }; },
    text() { return ''; },
  };
}

export const MOD = {
  id: 'tricks', name: '撬锁炸药迷药',
  // the part it is in a game (parts.js, SU.18): which group, where it is looked at, and, off, the game without it
  // where it hangs on a game's skeleton (design.js HANG, SC.14): which loop, which line, which sorts of resource it moves, the moment's verbs
  hang: { loop: 'moment', line: 'tools', verbs: ['sneak'], moves: ['tools', 'risk'], choice: '撬锁、炸开还是下药', cost: '工具用一件少一件，炸药会响' },
  part: { group: 'play', stage: 'try', show: { keys: ['use'] }, about: '撬锁、炸药炸墙、往守卫的酒里下迷药' },
  off: (spec) => ({ ...spec, pieces: (spec.pieces || []).filter((p) => p.kind !== 'cask').map((p) => (p.kind === 'breakable' && p.bomb ? (({ bomb, ...q }) => q)(p) : p)) }),
  uses: (level) => level.spots.some((s) => s.kind === 'cask') || level.mechs.some((m) => m.kind === 'breakable' && m.bomb),
  create: (ctx) => createTricks(ctx),
  // what a game can set of it (config.js; read as tune over TRICKS)
  config: {
    about: '炸药的引线多长、炸响多远的守卫听得见、离太近炸掉几点血；迷药下进酒桶以后多久守卫睡着。', defaults: TRICKS,
    fields: [
      { k: 'fuse', name: '引线', type: 'number', min: 1, max: 8, step: 0.5, unit: ' 秒' },
      { k: 'hear', name: '炸响多远听得见', type: 'number', min: 5, max: 60, step: 1, unit: ' 米' },
      { k: 'hurtDmg', name: '炸到自己掉血', type: 'number', min: 0, max: 10, step: 1, int: true },
      { k: 'drink', name: '迷药多久生效', type: 'number', min: 1, max: 15, step: 0.5, unit: ' 秒' },
    ],
  },
};
