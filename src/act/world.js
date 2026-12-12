// The world's state and its one event bus (docs/21 3.1-3.2; plan W2.2). Every system's step events
// (the fight, the mechanisms, the modules) come out here once, under one name each, with who and
// where; what has happened is counted by name ("foe-down:archer"), so a condition or a bounty asks
// the bus, not each system. The state is what the rest of the substrate keeps:
//   meta (kept between runs, saved later): wallet, bag, equip, flags, quests
//   run  (this run of a level, gone on R): counts, the rooms already cleared
//
// Events on the bus (others from the systems stay with them: blows, swings, the hook's flight):
//   foe-down    { id, kind, room?, at, by }      a foe is felled          counted as foe-down:<kind>
//   hero-down   { at }                            the hero is felled
//   hero-respawn                                  the hero is back on its feet at the last checkpoint
//   rage        { id }                            a boss is enraged
//   room-clear  { room }                          every foe of a room is down  counted as room-clear:<room>
//   got         { item, n, id?, from? }           something is taken (a key off the floor, a person's gift)
//   talked      { person, name }                  a talk with a person begins   counted as talked:<person>
//   read        { id, name }                      a sign is read the first time
//   card        { id }                            a card is chosen
//   altar-ready { id }
//   unlock open close press release switch checkpoint goal goalLocked   { id, name, at? } from the mechanisms
// Anything may also emit its own (emit(type, fields)).
const KEY = { 'foe-down': 'kind', 'room-clear': 'room', got: 'item', talked: 'person', read: 'id', card: 'id', open: 'id', checkpoint: 'id' };

export const emptyMeta = () => ({ wallet: { gold: 0 }, bag: [], equip: { weapon: null, body: null, charm: null }, flags: {}, quests: {} });

// Made before the systems (their conditions read its state), then attach()ed to them.
export function createWorld({ meta = emptyMeta() } = {}) {
  const state = { ...meta, counts: {} };
  const events = []; // this step's
  const listeners = new Map();
  let combat = null; let mechs = null; let mods = [];
  const foeById = new Map();
  const roomFoes = new Map();
  const downed = new Set();
  const cleared = new Set();

  function emit(type, fields = {}) {
    const e = { type, ...fields };
    events.push(e);
    state.counts[type] = (state.counts[type] || 0) + 1;
    const k = KEY[type] && e[KEY[type]];
    if (k != null) state.counts[`${type}:${k}`] = (state.counts[`${type}:${k}`] || 0) + (type === 'got' ? e.n || 1 : 1);
    for (const fn of [...(listeners.get(type) || []), ...(listeners.get('*') || [])]) fn(e);
    return e;
  }

  const fromFight = (e) => {
    if (e.type === 'down' && e.to === 'hero') emit('hero-down', { at: [...combat.hero.ch.feet] });
    else if (e.type === 'down') {
      const f = foeById.get(e.to);
      emit('foe-down', { id: f.id, kind: f.type, ...(f.room ? { room: f.room } : {}), at: [...f.ch.feet], by: e.by });
      downed.add(f.id);
      if (f.room && !cleared.has(f.room) && roomFoes.get(f.room).every((id) => downed.has(id))) { cleared.add(f.room); emit('room-clear', { room: f.room }); }
    } else if (e.type === 'respawn') emit('hero-respawn');
    else if (e.type === 'rage') emit('rage', { id: e.by });
  };
  const MECH = new Set(['unlock', 'open', 'close', 'press', 'release', 'switch', 'checkpoint', 'goal', 'goalLocked']);
  const fromMech = (e) => {
    const at = mechs.byId.get(e.id)?.at;
    const where = at ? { at: [...at] } : {};
    if (e.type === 'pickup') emit('got', { item: 'key', n: 1, id: e.id, ...where });
    else if (MECH.has(e.type)) emit(e.type, { id: e.id, name: e.name, ...where });
  };
  const fromMod = (m, e) => {
    if (m.id === 'people' && e.type === 'talk') emit('talked', { person: e.id, name: e.name });
    else if (m.id === 'people' && e.type === 'give') emit('got', { item: e.item, n: 1, from: e.id });
    else if (m.id === 'people' && e.type === 'read') emit('read', { id: e.id, name: e.name });
    else if (m.id === 'cards' && (e.type === 'card' || e.type === 'altar-ready')) emit(e.type, { id: e.id });
  };

  return {
    state, events, emit,
    /** the systems whose events come onto the bus */
    attach(sys) {
      ({ combat = null, mechs = null, mods = [] } = sys);
      for (const f of combat?.foes || []) {
        foeById.set(f.id, f);
        if (f.room) roomFoes.set(f.room, [...(roomFoes.get(f.room) || []), f.id]);
      }
      return this;
    },
    /** fn(event) for every event of a type ('*' for all); returns a function that stops it */
    on(type, fn) {
      listeners.set(type, [...(listeners.get(type) || []), fn]);
      return () => listeners.set(type, (listeners.get(type) || []).filter((g) => g !== fn));
    },
    /** after the systems have stepped: their events onto the bus */
    step() {
      events.length = 0;
      for (const e of combat?.events || []) fromFight(e);
      for (const e of mechs?.events || []) fromMech(e);
      for (const m of mods) for (const e of m.events) fromMod(m, e);
    },
    /** the level from the start (R): this run's counts and rooms go; meta stays */
    reset() { state.counts = {}; downed.clear(); cleared.clear(); events.length = 0; },
    /** what is kept between runs */
    meta() { const { counts, ...meta } = state; return meta; },
  };
}
