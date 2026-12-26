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
//   spotted bark alarm calm { id }                  a guard sees the hero; a dog barks; the alarm goes up (样板关 SP.7/SP.8); calm: it died down
//   takedown    { id }                            a guard taken down from behind
//   phase       { id, text }                      a boss enters its next phase
//   thunder     { hits }                          the hero's lightning strike (mods/powers.js)
//   swept braced { id }                           a wave throws someone; the hero crouched through it (mods/storm.js)
//   raid        { state: 'start'|'out'|'caught' } a night raid starts, ends with the hero out, or caught (mods/raid.js)
//   room-clear  { room }                          every foe of a room is down  counted as room-clear:<room>
//   got         { item, n, id?, from? }           something is taken (a key off the floor, a person's gift)
//   talked      { person, name }                  a talk with a person begins   counted as talked:<person>
//   read        { id, name }                      a sign is read the first time
//   card        { id }                            a card is chosen
//   altar-ready { id }
//   unlock open close press release switch checkpoint goal goalLocked   { id, name, at? } from the mechanisms
//   used        { item }                          a consumable is used (items.js)
//   dropped     { item, n }                       something is thrown out of the bag
//   equipped, unequipped { item, slot }            gear put on, taken off
//   earned      { n, id }                         gold picked up (mods/things.js)
//   chest       { id }                            a chest opened                 counted as chest:<id>
//   board       { id, quests }                    a bounty board looked at
//   travel      { id, to }                        a gate walked into while it is open
//   gateLocked  { id }                            a gate walked into while it is not
//   restart     { id }                            the helm at act 3's end (a gate with restart): sail to the harder sea
//   shop        { person }                        a talk with a merchant ends: its shop (W2.9)
//   bought      { item, gold, from }              bought from a merchant (shop.js)
//   sold        { item, gold, to }                sold to a merchant (shop.js)
//   quests      { person, name, quests }          a talk with a person who has bounties ends (quests.js)
//   quest       { id, state }                     a bounty taken, ready, back to active, turned in (quests.js)
// Anything may also emit its own (emit(type, fields)).
import { cleanAttire } from './attire.js';
import { itemTable, createBag, createEquip } from './items.js';
import { forgedMod } from './forge.js';
import { createModifiers } from './modifiers.js';
import { createLoot } from './loot.js';
import { createQuests, checkQuests } from './quests.js';
import { cleanCrew } from './crew.js';

const THING_EVENTS = new Set(['earned', 'chest', 'board', 'travel', 'gateLocked', 'locked', 'picklock', 'restart']);
// the names an event is counted under: its type, and type:<who> (got counts how many)
export const countsOf = (e) => {
  const k = KEY[e.type] && e[KEY[e.type]];
  return [[e.type, 1], ...(k != null ? [[`${e.type}:${k}`, e.type === 'got' ? e.n || 1 : 1]] : [])];
};
const KEY = { chest: 'id', 'foe-down': 'kind', 'room-clear': 'room', got: 'item', feat: 'id', talked: 'person', read: 'id', card: 'id', open: 'id', checkpoint: 'id' };

export const emptyMeta = () => ({ wallet: { gold: 0 }, bag: [], equip: { weapon: null, off: null, body: null, charm: null }, flags: {}, quests: {}, stats: {}, world: {} });

// Made before the systems (their conditions read its state), then attach()ed to them. items: the
// level's or game's item definitions (items.js); the world's bag holds them in state.bag. With the
// hero (and its fighter), the world keeps the hero's one modifier list (cards and gear) and what it wears.
/**
 * What a fresh game starts with (样板关 SP.4): a level's start { gold?, bag?: [{ item, n }], equip?: { slot: item },
 * flags?, stats? } on an empty meta, so the hero's sword is in its slot from the first second.
 */
export function startMeta(spec = {}) {
  const m = emptyMeta(); const s = spec.start || {};
  m.wallet.gold = s.gold || 0;
  m.bag = (s.bag || []).map((x) => ({ item: x.item, n: x.n || 1 }));
  Object.assign(m.equip, s.equip || {}); Object.assign(m.flags, s.flags || {}); Object.assign(m.stats, s.stats || {});
  return m;
}

/**
 * The next round (样板关 SP.17's harder sea; SB.5: a gameplay's next run, plays.js after): what each round adds, by the
 * game's level.harder over these. hp, dmg, notice: shares more of a foe's health, blow and sight each round (combat.js);
 * more: a share more of each wave's budget each round (level.js, a wave table); carry: the share of the gold left at the
 * end taken into the next round; keep: relics carried (the harder sea's helm); swap: [{ at, from, to }] new kinds from
 * round `at` (level.js). A thing with when: { stat: 'cycle', n } (a build of a line) is there from round n on.
 */
export const HARDER = { hp: 0.5, dmg: 0.25, notice: 0.1, more: 0, carry: 0, keep: 3 };

/** What of the next round can be set (config.js): the level's harder, over HARDER. */
export const CONFIG = {
  id: 'harder', name: '打完以后', about: '打完一趟接着下一趟（下一夜、下一轮）时，每一趟比上一趟多什么：敌人更厚更疼、每波多来几个、上一趟剩的钱带走多少。第几趟起多一样能摆的、换上新敌人，写在那样东西上（第几趟起有）。',
  defaults: HARDER, store: { levelKey: 'harder' },
  fields: [
    { k: 'hp', name: '敌人血每趟多', type: 'number', min: 0, max: 2, step: 0.05, unit: ' 倍', about: '每过一趟，敌人的血多这么多（0.2 是多两成）' },
    { k: 'dmg', name: '敌人伤害每趟多', type: 'number', min: 0, max: 2, step: 0.05, unit: ' 倍', about: '每过一趟，敌人打人多疼这么多' },
    { k: 'more', name: '每波敌人每趟多', type: 'number', min: 0, max: 2, step: 0.05, unit: ' 倍', about: '每过一趟，波次表里每一波的份数多这么多（0.25 是多四分之一，四舍五入）' },
    { k: 'carry', name: '剩的钱带走', type: 'number', min: 0, max: 1, step: 0.1, unit: '', about: '上一趟打完剩的钱，带进下一趟的比例（0.5 是一半），加在开局的钱上' },
  ],
};

/**
 * The harder sea (样板关 SP.17, act 3's end): the game again from its start, with the relics the player chose
 * to carry (up to the game's harder.keep, only ones in the bag) and the cycle one higher, which makes the
 * foes stronger and changes who they are (level.js harder). Gold, flags, bounties and the world start again.
 */
export function newCycle(meta, spec, keep = []) {
  const m = startMeta(spec);
  const max = spec.harder?.keep ?? 3;
  const held = new Set((meta.bag || []).filter((x) => x.n > 0).map((x) => x.item));
  const relic = new Set((spec.items || []).filter((it) => it.kind === 'relic').map((it) => it.id));
  for (const id of [...new Set(keep)].filter((id) => held.has(id) && relic.has(id)).slice(0, max)) m.bag.push({ item: id, n: 1 });
  m.stats.cycle = (meta.stats?.cycle || 0) + 1;
  m.stats.best = Math.max(meta.stats?.best || 0, m.stats.cycle); // the most rounds won
  // what grows from run to run and stays (SB.5b T4, mods/grow.js): the points not spent and the tree's nodes bought
  if (spec.grow?.hero?.persistent && meta.stats?.heroXp>0) m.stats.heroXp=meta.stats.heroXp;
  if (spec.line?.guard?.upkeep && meta.stats?.campTier>0) m.stats.campTier=meta.stats.campTier;
  for (const q of spec.quests || []) if (q.auto && meta.quests?.[q.id]) m.quests[q.id] = structuredClone(meta.quests[q.id]);
  if (spec.field?.arms) for (const k of ['rod', 'tip', 'tipN']) if (meta.stats?.[k] > 0) m.stats[k] = meta.stats[k]; // what the bow and the staff carry
  if (meta.stats?.points) m.stats.points = meta.stats.points;
  if (meta.stats?.chains?.length) m.stats.chains = [...meta.stats.chains];
  if (meta.stats?.tree?.length) m.stats.tree = [...meta.stats.tree];
  if (cleanAttire(meta.attire)) m.attire = cleanAttire(meta.attire); // the clothes picked (attire.js)
  if (meta.crew) m.crew = cleanCrew({ seen: meta.crew.seen, roster: meta.crew.roster });
  return m;
}

/**
 * A gameplay's next run (plays.js after.won: next; SB.5): the round after this one, from the start again but harder
 * (newCycle), with a share of the gold left (harder.carry) on the start's; on another map (to: its level), from that
 * map's start. { meta, carried }.
 */
export function nextRun(meta, spec, { to = null, rest = false } = {}) {
  const m = newCycle(meta, to || spec, []); // to: the next run on another map (SB.5b T1, mods/grow.js nextMapOf): its start
  const cleanup=!to && spec.line?.keepSupplies && spec.waves?.watch?.regroup;
  const spoils=cleanup ? (meta.world?.[spec.name]?.ground || []).filter(p=>p.spoil) : [];
  // A coin is carried at the same rate whether picked up by hand or at dawn.
  const purse=spoils.reduce((sum,p)=>sum+(p.gold ?? 0),meta.wallet?.gold || 0);
  const carried = Math.floor(purse * (spec.harder?.carry ?? HARDER.carry));
  m.wallet.gold += carried;
  if (rest) m.stats.prepare = 1;
  // Opt-in shared supplies. Carry actual ownership instead of granting the
  // starter kit twice. A new battlefield never inherits the old posts.
  if (spec.line?.keepSupplies) {
    const known = new Set(((to || spec).items || []).map(it => it.id));
    m.bag = structuredClone((meta.bag || []).filter(x => known.has(x.item)));
    if (!to) m.equip = {};
    for (const [slot, id] of Object.entries(meta.equip || {})) if (known.has(id)) m.equip[slot] = id;
  }
  if (!to && spec.line?.keepPosts && meta.world?.[spec.name]?.forts)
    m.world[spec.name] = { forts: structuredClone(meta.world[spec.name].forts) };
  // The houses mended, who lives in them, and what was done to the weapons (mods/homes.js).
  if (!to && spec.homes && meta.world?.[spec.name]?.homes)
    (m.world[spec.name] ??= {}).homes = structuredClone(meta.world[spec.name].homes);
  // A watch carrying its supplies into another night must also carry
  // receipts for one-off chests. Ordinary daily caches still refill.
  if (!to && spec.line?.keepSupplies && spec.waves?.watch) {
    const opened=meta.world?.[spec.name]?.chests;
    if (opened) for (const p of spec.pieces || []) {
      if (p.kind!=='chest' || p.restock!=='never' || !p.id || !Object.hasOwn(opened,p.id)) continue;
      const place=m.world[spec.name] ??= {};
      (place.chests ??= {})[p.id]=opened[p.id];
      const stock=meta.world[spec.name].contents?.[p.id];
      if(stock?.length) (place.contents ??= {})[p.id]=structuredClone(stock);
    }
  }
  if (cleanup) {
    const before=meta.world?.[spec.name] || {};
    const place=m.world[spec.name] ??= {};
    if(spec.line.camp && before.industry?.traded)
      place.industry={traded:before.industry.traded};
    // Picked loot is already in the pack. Only sweep outstanding enemy
    // drops at the explicit end of the watch. Overflow remains recoverable.
    const bag=createBag({state:m,items:itemTable(spec.items || [])});
    for(const p of spoils) {
      if(p.gold==null && !bag.give(p.item,p.n || 1,{quiet:true}))
        (place.ground ??= []).push({...p,id:'carry-'+m.stats.cycle+'-'+place.ground.length});
    }
    for(const [id,rows] of Object.entries(before.stored || {}))
      if(rows?.length) (place.stored ??= {})[id]=structuredClone(rows);
  }
  // Only visited fires survive dawn on this same watch. Do not carry
  // objective flags or export a shortcut to a different battlefield.
  if (!to) for (const b of spec.waves?.watch?.beacons || [])
    if (!b.home && meta.flags?.[b.id] === true) m.flags[b.id] = true;
  return { meta: m, carried };
}

// place: the level's name (what is kept of it: chests opened, things on the ground, stock sold, under
// state.world[place]); phase: day or night, whose count (stats.day, stats.night) says which day or night
// it is, so a chest opened tonight is open until tomorrow night (样板关 SP.4)
export function createWorld({ meta = emptyMeta(), start = null, items = [], loot = [], quests: bounties = [], seed = 1, hero = null, combat: fight = null, place = 'level', phase = 'day', forge = null } = {}) {
  // Replaying a night must not start with the purchases or captures of a failed attempt.
  const state = { ...emptyMeta(), ...structuredClone(meta), counts: {} };
  if (meta.crew) state.crew = cleanCrew(meta.crew);
  const table = itemTable(items);
  const wrong = checkQuests(bounties, { items: new Set(table.keys()) });
  if (wrong.length) throw new Error(wrong.join('; '));
  const tables = createLoot(loot, { items: new Set(table.keys()), seed });
  const events = []; // this step's, and what was emitted since the last step (a potion drunk from the bag)
  let handed = 0; // how many of them the last step handed out
  const listeners = new Map();
  let combat = null; let mechs = null; let mods = [];
  const foeById = new Map();
  const roomFoes = new Map();
  const downed = new Set();
  const cleared = new Set();

  function emit(type, fields = {}) {
    const e = { type, ...fields };
    events.push(e);
    for (const [name, n] of countsOf(e)) state.counts[name] = (state.counts[name] || 0) + n;
    for (const fn of [...(listeners.get(type) || []), ...(listeners.get('*') || [])]) fn(e);
    return e;
  }

  // How something was done, for what asks for a way of doing it (a set's pieces): feat { id }.
  const feats = (list) => {
    const shot = new Set(list.filter((e) => e.type === 'arrowHit' && e.by === 'hero').map((e) => e.to));
    for (const e of list) {
      if (e.type === 'takedown' && !e.open) emit('feat', { id: 'backstab' });
      else if (e.type === 'counter' && e.by === 'hero') emit('feat', { id: e.orb ? 'counter-staff' : 'counter-bow' });
      else if (e.type === 'down' && foeById.has(e.to)) {
        if (e.by === 'hero' && shot.has(e.to)) emit('feat', { id: 'shot' });
        else if (combat.allies.some((a) => a.id === e.by)) emit('feat', { id: 'pet' });
      }
    }
  };
  const fromFight = (e) => {
    if (e.type === 'down' && e.to === 'hero') emit('hero-down', { at: [...combat.hero.ch.feet] });
    else if (e.type === 'down') {
      const f = foeById.get(e.to);
      if (!f) { emit('ally-down', { id: e.to, by: e.by }); return; }
      emit('foe-down', { id: f.id, kind: f.type, ...(f.room ? { room: f.room } : {}), at: [...f.ch.feet], by: e.by });
      downed.add(f.id);
      if (f.room && !cleared.has(f.room) && roomFoes.get(f.room).every((id) => downed.has(id))) { cleared.add(f.room); emit('room-clear', { room: f.room }); }
    } else if (e.type === 'respawn') emit('hero-respawn');
    else if (e.type === 'rage') emit('rage', { id: e.by });
    // sneaking (样板关 SP.7/SP.8) and a boss's phases (SP.11)
    else if (e.type === 'alarm' || e.type === 'spotted' || e.type === 'bark' || e.type === 'phase' || e.type === 'calm') emit(e.type, { id: e.by, ...(e.text ? { text: e.text } : {}) });
    else if (e.type === 'takedown') emit('takedown', { id: e.to });
    // act 2 (样板关 SP.16): a shield knocked aside, a guard drugged asleep or woken
    else if (e.type === 'shieldBreak' || e.type === 'asleep' || e.type === 'woke') emit(e.type, { id: e.to });
    // act 3 (样板关 SP.17): the hero's lightning; a wave sweeping someone off its feet, or the hero braced against it
    else if (e.type === 'thunder') emit('thunder', { hits: e.hits });
    else if (e.type === 'swept' || e.type === 'braced') emit(e.type, { id: e.to });
  };
  const MECH = new Set(['unlock', 'open', 'close', 'press', 'release', 'switch', 'checkpoint', 'goal', 'goalLocked', 'break']);
  const fromMech = (e) => {
    const at = mechs.byId.get(e.id)?.at;
    const where = at ? { at: [...at] } : {};
    if (e.type === 'pickup') emit('got', { item: 'key', n: 1, id: e.id, ...where });
    else if (MECH.has(e.type)) emit(e.type, { id: e.id, name: e.name, ...where });
  };
  const fromMod = (m, e) => {
    if (e.feat) emit('feat', { id: e.feat });
    if (m.id === 'people' && e.type === 'talk') emit('talked', { person: e.id, name: e.name });
    else if (m.id === 'people' && e.type === 'give') emit('got', { item: e.item, n: 1, from: e.id });
    else if (m.id === 'people' && e.type === 'read') emit('read', { id: e.id, name: e.name });
    else if (m.id === 'people' && e.type === 'shop') emit('shop', { person: e.id });
    else if (m.id === 'people' && e.type === 'quests') emit('quests', { person: e.id, name: e.name, quests: e.quests });
    else if (m.id === 'cards' && (e.type === 'card' || e.type === 'altar-ready')) emit(e.type, { id: e.id });
    // things: what is picked up is already the bag's got
    else if (m.id === 'things' && THING_EVENTS.has(e.type)) { const { text, ...rest } = e; emit(e.type, rest); }
  };

  // what a consumable's effects need: the state, the bus, healing the hero
  const heal = (n) => { const h = combat?.hero; if (h && h.hp > 0) h.hp = Math.min(h.hpMax, h.hp + n); };
  const extra = {}; // what systems made after the world give a consumable's effects (provide: a blast, react.js)
  const bag = createBag({ state, items: table, emit, env: () => ({ state, emit, heal, ...extra }) });
  // Only explicitly marked, non-tradeable starter tools are restored on
  // load. A dropped tool belongs to the ground. A full pack defers delivery
  // until a slot opens, without charging, overwriting or emitting loot.
  const missing = (start?.bag || []).filter(({item,restore})=>{
    const d=table.get(item);
    return restore && d?.kind==='gear' && !d.value && state.equip[d.slot]!==item && !bag.count(item)
      && !state.world[place]?.ground?.some(p=>p.item===item)
      && !Object.values(state.world[place]?.stored || {}).some(rows=>Array.isArray(rows) && rows.some(p=>p?.item===item));
  });
  const restoreGear=()=>{
    for(let i=missing.length-1;i>=0;i--) {
      const id=missing[i].item;
      if (state.equip[table.get(id).slot]===id || bag.count(id) || bag.give(id,1,{quiet:true})) missing.splice(i,1);
    }
  };
  restoreGear();
  const modifiers = hero ? createModifiers({ hero, combat: fight }) : null;
  const equip = createEquip({ state, bag, items: table, modifiers, emit,
    forged: (d) => forgedMod(forge, d, state.world[place]?.homes?.forge?.[d.id]) });
  // a level with weapons to wear: the hand holds only what is worn, nothing worn is bare fists (not a blade);
  // a level with nothing to wear keeps the hero's blade (combat.js setBare)
  if (modifiers && fight?.setBare && [...table.values()].some((d) => d.kind === 'gear' && d.slot === 'weapon')) { fight.setBare('fists'); modifiers.refresh(); }
  // a relic picked up is on at once (items.js: relics)
  (listeners.get('got') || listeners.set('got', []).get('got')).push((e) => { if (table.get(e.item)?.kind === 'relic') equip.syncRelics(); });

  const world = {
    state, events, emit, bag, equip, modifiers, heal, items: table, loot: tables, countsOf, place, phase,
    /** what systems made after the world give a consumable's effects: { blast } (react.js, mods/index.js) */
    provide(o) { Object.assign(extra, o); },
    /** what is kept of this level between visits (state.world[place]), made on first use */
    kept() { return (state.world[place] ||= {}); },
    /** which day or night this is: 'night:3' (a chest opened in it stays open until the next) */
    period() { return `${phase}:${state.stats[phase] || 0}`; },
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
      events.splice(0, handed);
      if (missing.length && bag.slots.length < bag.size) restoreGear();
      for (const e of combat?.events || []) fromFight(e);
      if (bounties.length && combat) feats(combat.events);
      for (const e of mechs?.events || []) fromMech(e);
      for (const m of mods) for (const e of m.events) fromMod(m, e);
      world.quests.step();
      handed = events.length;
    },
    /** the level from the start (R): this run's counts and rooms go; meta stays */
    reset() { state.counts = {}; downed.clear(); cleared.clear(); events.length = 0; handed = 0; },
    /** what is kept between runs */
    meta() { const { counts, ...meta } = state; return meta; },
    /** Puts a whole new meta in place (newCycle: the harder sea); the page then loads the camp again. */
    replace(meta) {
      for (const k of ['wallet', 'bag', 'equip', 'flags', 'quests', 'stats', 'world']) state[k] = structuredClone(meta[k] ?? (k === 'bag' ? [] : {}));
      if (meta.crew) state.crew = cleanCrew(meta.crew); else delete state.crew;
      if (cleanAttire(meta.attire)) state.attire = cleanAttire(meta.attire); else delete state.attire;
    },
  };
  world.quests = createQuests({ list: bounties, world });
  return world;
}

// Calendar days and successful defences are different counters. A defeat
// must commit its costs even if the player closes the page during the fade.
export function campMorning(meta,spec,{lost,peaceful,forts,garrison=[]}) {
  const m=nextRun(meta,spec,{rest:true}).meta;
  const prior=meta.stats || {};
  m.stats.calendar=(prior.calendar ?? prior.cycle ?? 0)+1;
  if(lost || peaceful){
    m.stats.cycle=prior.cycle || 0;
    m.stats.best=prior.best || 0;
  }
  if(lost)m.stats.truce=1;
  // Nights lost in a row: those who came paid for it too, and fewer come next time (mods/waves.js, watch.mercy).
  if(lost)m.stats.falls=(prior.falls || 0)+1;
  else if(!peaceful)delete m.stats.falls;
  if(lost || prior.ruined)m.stats.ruined=1;
  const prev=meta.world?.[spec.name];
  const saved=m.world[spec.name]??={};
  saved.forts=structuredClone(forts);
  saved.garrison=structuredClone(garrison);
  // What was laid down lies there in the morning too (the raid's leavings are swept up by nextRun).
  const laid=(prev?.ground || []).filter(p=>!p.spoil).slice(-24);
  if(laid.length)saved.ground=[...(saved.ground || []),...structuredClone(laid)];
  // No first-day stipend or new kit every time somebody sleeps. The
  // resources on an unfinished battlefield don't pay a victory bonus.
  m.wallet.gold=meta.wallet.gold+(prev?.ground || []).reduce((n,p)=>n+(p.spoil?p.gold || 0:0),0);
  return m;
}
