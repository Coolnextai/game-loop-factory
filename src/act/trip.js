// A game's camp and its dungeons, and the walk between them (docs/21 3.8; plan W2.12; F7a, A1 A5 A9 A11).
//
// A camp is a level marked "camp": true. It is the game: its items, loot tables and bounties are the
// game's, and the save is the camp's (save.js, glf-save:<camp>). Its gates (mods/things.js) go to
// dungeons; a gate's when keeps one shut until it holds (the second dungeon: a bounty turned in).
//   foeLoot?: { <foe kind>: <loot table> }   what a dungeon's foes drop, by kind (a foe's own loot wins)
//
// The trip is in the page's address: #level=<dungeon>&game=<camp>&home=<camp>. Each time a gate is
// walked into, the dungeon is built from the start (foes up, doors shut); the meta goes along in the
// save. In a dungeon entered that way:
//   - the goal reached: the flag cleared:<dungeon> is set, and the hero walks back to the camp
//   - the hero felled: carried back to the camp; on this step everything carried is kept
//     (step 3, search-fight-escape, changes that to losing what was carried)
// A level opened on its own (no home) behaves as before: falling goes back to the checkpoint.

const tuneOf = (game, mine) => {
  if (!game && !mine) return undefined;
  const out = { ...(game || {}) };
  for (const [m, v] of Object.entries(mine || {})) out[m] = { ...(out[m] || {}), ...v };
  return out;
};

/** The dungeon as part of the camp's game: the game's items, loot and bounties, its foes' drops, its gifts. */
export function withGame(spec, camp) {
  const merge = (mine = [], game = []) => [...game, ...mine.filter((x) => !game.some((g) => g.id === x.id))];
  const drop = camp.foeLoot || {};
  return {
    ...spec,
    items: merge(spec.items, camp.items),
    loot: merge(spec.loot, camp.loot),
    quests: merge(spec.quests, camp.quests),
    foeKinds: { ...(camp.foeKinds || {}), ...(spec.foeKinds || {}) },
    ...(camp.tune || spec.tune ? { tune: tuneOf(camp.tune, spec.tune) } : {}), // the game's numbers for its modules, the level's own over them (config.js)
    ...(camp.bodies || spec.bodies ? { bodies: tuneOf(camp.bodies, spec.bodies) } : {}), // the game's clips and looks (SU.7)
    ...(camp.looks || spec.looks ? { looks: tuneOf(camp.looks, spec.looks) } : {}),
    ...(camp.parts || spec.parts ? { parts: { ...(camp.parts || {}), ...(spec.parts || {}) } } : {}), // what the game turned off or picked (parts.js, SU.18)
    harder: spec.harder || camp.harder, // the harder sea is the game's (样板关 SP.17)
    give: [...new Set([...(camp.give || []), ...(spec.give || [])])],
    pieces: (spec.pieces || []).map((p) => (p.kind === 'foe' && p.loot === undefined && drop[p.type] ? { ...p, loot: drop[p.type] } : p)),
  };
}

/** The address of a level on a trip: #level=...&game=...&home=... (only what is set) */
export function tripHash({ level, game = null, home = null, back = null, view = null }) {
  const q = new URLSearchParams({ level });
  if (game) q.set('game', game);
  if (home) q.set('home', home);
  if (back) q.set('back', back);
  if (view) q.set('view', view);
  return q.toString();
}

/** What the camp says when the hero comes back (#back=...) */
export const BACK_TEXT = { gate: '回来了', goal: '走出了地牢，回到营地', down: '倒下了，被抬回营地；身上的东西都还在', restart: '新的一轮：海更凶了' };

/**
 * Watches the bus for where the hero goes next. level: this level's name; game: the save's name;
 * home: the camp when this level was entered from one. step(dt) returns null, or once it is time to
 * go, { hash, why } (the page saves and opens it).
 */
export function createTrip({ world, level, game, home = null, waits = { travel: 0.3, goal: 1.6, down: 2.2 } }) {
  let next = null; // { hash, why, t }
  const go = (hash, why) => { if (!next) next = { hash, why, t: waits[why] }; };
  world.on('travel', (e) => {
    // a gate that names a view comes out there (a gate back from the fortress comes out at its door, not at the start)
    if (e.to === home) go(tripHash({ level: home, game, back: e.view ? 'gate' : 'goal', view: e.view }), 'travel');
    else go(tripHash({ level: e.to, game, home: home || level, view: e.view }), 'travel');
  });
  if (home) {
    world.on('goal', () => { world.state.flags[`cleared:${level}`] = true; go(tripHash({ level: home, game, back: 'goal' }), 'goal'); });
    world.on('hero-down', () => go(tripHash({ level: home, game, back: 'down' }), 'down'));
  }
  return {
    step(dt) {
      if (!next) return null;
      next.t -= dt;
      return next.t <= 0 ? { hash: next.hash, why: next.why } : null;
    },
    /** where the hero is on its way to (for the screen and the tests) */
    readout: () => (next ? { hash: next.hash, why: next.why } : null),
  };
}
