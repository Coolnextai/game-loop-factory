// Gameplay module: things in a level that the world's state reads and changes (docs/21 3.5; plan W2.6).
// They are spots in the level (level.js):
//   { kind: 'pickup', id, at, item, n? } or { kind: 'pickup', id, at, gold }
//        walked over: into the bag (gold: the wallet); a full bag leaves it lying there
//   what the hero throws out of the bag lands at its feet as a pickup (taken again once the hero has
//        stepped away and comes back); like what chests and foes drop, R clears it
//   { kind: 'chest', id, at, yaw?, drops?: [{ item, n? } | { gold }], loot?: table, lock?: item, inventory?: true }
//     inventory: inspect alongside the bag. Keep the rolled stock separate from player deposits.
//        lock (样板关 SP.16): it opens only with that item in the bag (a lockpick), used up as it opens
//        F in reach: opens, once; what it holds (drops, and what its loot table rolls: loot.js) falls out
//        in front of it as pickups
// A foe with loot (level.js) drops what its table rolls where it falls.
//   { kind: 'board', id, name?, at, yaw?, quests: [ids] }
//        F in reach: the bounties posted there (the panel and the bounties: W2.10)
//   { kind: 'gate', id, name?, at, yaw?, to, view?, when?, lockedText? }   view: where in `to` the hero comes out (one of its views)
//   { kind: 'gate', id, restart: true, ... } (样板关 SP.17) the helm at the game's end: walked into while open, it asks
//        to sail to the harder sea (world.js newCycle; the page asks which relics to carry)
//        a doorway into a dark wall: walked into while its condition (rules.js) holds, it takes the hero
//        to `to` (another level: W2.12); while it does not, it says lockedText or 还进不去
// A merchant is a person with a shop (mods/people.js).
//
// step(dt, intent), after the hero; intent.talkPressed (given to the module whose thing is nearest:
// mods/index.js). events (this step): { type: 'earned', n, id } (gold picked up; items picked up are the
// bag's got), { type: 'full', id, item } (left lying: the bag is full), { type: 'chest', id },
// { type: 'board', id, quests }, { type: 'travel', id, to }, { type: 'gateLocked', id, text }, { type: 'restart', id }.
import { apply, checkCond, test, envOf } from '../rules.js';

export const THINGS = {
  reach: 2.2, // m between the hero's middle and a chest or a board: F works
  pick: 1.1, // m: walked this near, a pickup is taken
  chest: [1.0, 0.8, 0.7], board: [2.0, 2.2, 0.2], // m: what stands in the way
  gate: { w: 2.4, h: 3.2, post: 0.4, deep: 0.6, zone: 0.9 }, // the opening's width and height, the posts, the wall behind, the trigger in front
  spread: 1.1, // m in front of a chest its drops land
};
const hyp = (x, z) => Math.sqrt(x * x + z * z);
const checkDrop = (d, items, where) => {
  if (d.gold !== undefined) return Number.isInteger(d.gold) && d.gold > 0 ? [] : [`${where}: gold must be a whole number above 0`];
  if (!items.has(d.item)) return [`${where}: no item ${d.item}`];
  if (d.n !== undefined && !(Number.isInteger(d.n) && d.n > 0)) return [`${where}: n must be a whole number above 0`];
  return [];
};

import { createOutings } from '../outings.js';

export function createThings({ phys, level, hero, combat = null, world, tune = {} }) {
  if (!world) throw new Error('things need the world (its bag and wallet)');
  const T = { ...THINGS, ...tune };
  const spots = (k) => level.spots.filter((s) => s.kind === k).map((s) => ({ ...s }));
  const pickups = spots('pickup').map((p) => ({ ...p, taken: false, placed: true }));
  const deposits = pickups.filter(p=>p.gather!==undefined);
  const chests = spots('chest').map((c) => ({ ...c, opened: false }));
  const boards = spots('board').map((b) => ({ ...b, name: b.name || '悬赏板', quests: b.quests || [] }));
  const gates = spots('gate').map((g) => ({ ...g, name: g.name || `通往${g.to}`, inside: false }));
  // A fire must be visited on foot the first time. This is a journey
  // within the current field, independent of the town's return ticket.
  const fires = (level.waves?.watch?.beacons || []).map(b => ({ ...b, kind:'beacon',
    at:[b.at[0], level.groundAt(...b.at), b.at[1]] }));
  const lit = b => b.home || !!world.state.flags[b.id];
  let journey = null, waves, pets;
  // A lit beacon has no action while travel is closed. It must not win
  // the same interaction over a repair, chest or pickup beside it.
  const resting=b=>!!waves && lit(b) && !waves.canExplore();
  const env = envOf({ world, combat });
  const foes = combat ? new Set(combat.foes.map((f) => f.id)) : undefined;
  const items = new Set(world.items.keys());
  const bad = [
    ...pickups.flatMap((p) => checkDrop(p, items, `pickup ${p.id}`)),
    ...deposits.filter(p=>typeof p.gather!=='string' || !p.gather.trim() || (p.gold!==undefined && !(Number.isInteger(p.hits) && p.hits>0)))
      .map(p=>'pickup '+p.id+': gathering needs an item and a verb (a vein of gold also says how many blows: hits)'),
    ...chests.flatMap((c) => [
      ...(c.drops === undefined && c.loot === undefined ? [`chest ${c.id}: drops ([{ "item": "potion" }, { "gold": 10 }]) or loot (a table) say what it holds`] : []),
      ...(c.drops !== undefined && !Array.isArray(c.drops) ? [`chest ${c.id}: drops is a list like [{ "item": "potion" }, { "gold": 10 }]`] : (c.drops || []).flatMap((d, i) => checkDrop(d, items, `chest ${c.id}.drops[${i}]`))),
      ...(c.loot !== undefined && !world.loot.has(c.loot) ? [`chest ${c.id}: no loot table ${c.loot}`] : []),
      ...(c.lock !== undefined && !items.has(c.lock) ? [`chest ${c.id}: lock: no item ${c.lock}`] : []),
    ]),
    ...level.foes.filter((f) => f.loot !== undefined && !world.loot.has(f.loot)).map((f) => `foe ${f.id}: no loot table ${f.loot}`),
    ...gates.flatMap((g) => [...(g.to || g.restart ? [] : [`gate ${g.id}: where does it go (to)?`]), ...(g.when ? checkCond(g.when, { foes, items }, `gate ${g.id}`) : [])]),
    ...boards.flatMap((b) => (Array.isArray(b.quests) ? b.quests.filter((q) => !world?.quests.has(q)).map((q) => `board ${b.id}: no bounty ${q}`) : [`board ${b.id}: quests is a list of bounty ids`])),
  ];
  if (bad.length) throw new Error(bad.join('; '));
  const box = (tag, id, at, size, yaw, up = 0) => phys.addBox({ tag, id, nohook: true }, [at[0], at[1] + up, at[2]], [size[0] / 2, size[1] / 2, size[2] / 2], yaw);
  for (const c of chests) box('chest', c.id, c.at, T.chest, c.yaw);
  for (const b of boards) box('board', b.id, b.at, T.board, b.yaw);
  // a gate: two posts, a lintel and a dark wall behind the opening; the opening is walked into
  const G = T.gate;
  const local = (g, x, z) => [g.at[0] + Math.cos(g.yaw) * x + Math.sin(g.yaw) * z, g.at[1], g.at[2] - Math.sin(g.yaw) * x + Math.cos(g.yaw) * z];
  for (const g of gates) {
    for (const s of [-1, 1]) box('gate', g.id, local(g, s * (G.w + G.post) / 2, 0), [G.post, G.h + 0.4, G.deep + 0.2], g.yaw);
    box('gate', g.id, local(g, 0, 0), [G.w + 2 * G.post, 0.4, G.deep + 0.2], g.yaw, G.h);
    box('gate', g.id, local(g, 0, -G.deep / 2), [G.w, G.h, 0.1], g.yaw);
  }
  const events = [];
  const bag = world.bag;
  // a level that keeps its world (level.keep, 样板关 SP.4): what was opened, taken and left lying stays so
  // across a refresh or a trip away and back. A chest refills once the day or night it was opened in is
  // over (restock: 'never' for a secret one); a pickup placed in the level is gone for good once taken
  // (restock: 'period' brings it back with the next one); what fell or was thrown lies where it fell.
  const K = level.keep ? world.kept() : null;
  const now = world.period();
  if (K) {
    K.chests ||= {}; K.taken ||= {}; K.ground ||= []; K.thrown ||= 0;
    for (const c of chests) if (K.chests[c.id] && (c.restock === 'never' || K.chests[c.id] === now)) c.opened = true;
    for (const c of chests) if (c.inventory) {
      if(c.opened) c.stock=K.contents?.[c.id] || [];
      c.stored=K.stored?.[c.id] || [];
    }
    for (const p of pickups) if (K.taken[p.id] && (p.restock !== 'period' || K.taken[p.id] === now)) p.taken = true;
    for (const g of K.ground) pickups.push({ ...g, kind: 'pickup', taken: false, placed: false });
  }
  // A vein is worked a chip at a time, by hand or with whatever is swung.
  // Half a vein is still half a vein after a reload the same day.
  const veins = deposits.filter((p) => p.gold !== undefined);
  for (const p of veins) p.left = p.taken ? 0 : K?.chips?.[p.id]?.[0] === now ? K.chips[p.id][1] : p.hits;
  const lie = (p) => { if (K) K.ground.push({ id: p.id, at: p.at, ...(p.spoil ? {spoil:true} : {}), ...(p.gold !== undefined ? { gold: p.gold } : { item: p.item, n: p.n || 1 }) }); };
  const gone = (p) => { if (!K) return; if (p.placed) K.taken[p.id] = now; else K.ground = K.ground.filter((g) => g.id !== p.id); };

  const travel = to => {
    const [x,z] = to.land;
    hero.teleport([x,level.groundAt(x,z)+.08,z],Math.atan2(x-to.at[0],z-to.at[2]));
    pets?.travelWithHero?.();
    journey = null;
    events.push({type:'ride',text:to.home?'已回营 · 可以布防或开战':'抵达'+to.name+' · 驿火已接通',beacon:to.id});
  };
  const [sx,,sz]=level.spawn;
  const camp = fires.find(b=>b.home) || {home:true,land:[sx,sz],at:level.spawn};
  const trips = combat && level.waves?.watch?.outings?.length ? createOutings({
    level, hero, combat, world, events, waiting:()=>waves?.canExplore(), home:()=>travel(camp),
  }) : null;
  const mid = () => [hero.feet[0], hero.feet[1] + hero.T.height / 2, hero.feet[2]];
  const dist = (x, up = 0.5) => { const m = mid(); return Math.abs(m[1] - (x.at[1] + up)) > 1.6 ? Infinity : hyp(x.at[0] - m[0], x.at[2] - m[2]); };
  // A daily storage chest remains usable when empty. A one-off reward
  // is retired only after both the stock and all deposits are taken.
  // An intentional harvest is an ordinary contextual action. Keep the
  // interaction on the player's side of a wall and below a high ledge.
  const canGather = p => {
    if (p.taken || dist(p)>T.reach || Math.abs(hero.feet[1]-p.at[1])>1.25) return false;
    const from=mid(), ray=p.at.map((v,i)=>v-from[i]+(i===1 ? .55 : 0));
    const len=Math.hypot(...ray);
    return len<.15 || !phys.ray(from,ray.map(v=>v/len),len-.1,hero.collider);
  };
  const claimed=c=>c.opened && !c.stock?.length;
  const cleared=c=>claimed(c) && !c.stored?.length;
  const usable = () => [...deposits.filter(canGather), ...chests.filter(c=>!cleared(c) || (c.inventory && c.restock!=='never')), ...boards, ...fires, ...(trips?.nearby() || [])];
  const nearest = () => {
    let best = null; let bd = T.reach;
    for (const x of usable()) {
      if(x.kind==='beacon' && resting(x))continue;
      const d = dist(x);
      if (d <= bd) { best = x; bd = d; }
    }
    return best;
  };
  // the hero's feet in a gate's opening (in front of its wall, between its posts)
  const inGate = (g) => {
    const dx = hero.feet[0] - g.at[0]; const dz = hero.feet[2] - g.at[2];
    const x = Math.cos(g.yaw) * dx - Math.sin(g.yaw) * dz; const z = Math.sin(g.yaw) * dx + Math.cos(g.yaw) * dz;
    return Math.abs(x) <= G.w / 2 && z >= -G.deep / 2 && z <= -G.deep / 2 + G.zone && Math.abs(hero.feet[1] - g.at[1]) < 1;
  };
  let full = null; // the pickup left lying, for the text
  // what is thrown out of the bag (items.js drop) lands at the hero's feet as a pickup; it is not
  // taken again until the hero has stepped away from it (else it would go straight back in)
  let thrown = 0; let handed = 0;
  const inFlight = new Map(); // a thrown weapon's throw number -> the item, until it lands
  world.on('dropped', (e) => {
    const k = K ? K.thrown++ : thrown++;
    const a = (k % 6) * (Math.PI / 3); const r = k ? 0.35 : 0;
    const p = { kind: 'pickup', id: `thrown-${k}`, item: e.item, n: e.n || 1, at: [hero.feet[0] + Math.sin(a) * r, hero.feet[1], hero.feet[2] + Math.cos(a) * r], taken: false, placed: false, away: true };
    pickups.push(p); lie(p);
    events.push({ type: 'thrown', id: `thrown-${k}`, item: e.item, n: e.n || 1, text: `${bag.def(e.item).name}扔在脚边了` });
  });

  function chip(p, n = 1) {
    n = Math.min(n, p.left);
    if (p.taken || n <= 0) return;
    p.left -= n;
    const gold = p.gold * n + (p.left ? 0 : p.last || 0);
    apply([{ earn: gold }], env);
    if (!p.left) { p.taken = true; gone(p); }
    if (K) (K.chips ??= {})[p.id] = [now, p.left];
    world.emit('earned', { n: gold, id: p.id });
    events.push({ type: 'chip', id: p.id, n: gold, at: p.at, left: p.left, text: p.left ? `+${gold} 金` : `+${gold} 金 · 这处挖空了，明天再来` });
  }
  if (combat && veins.length) {
    const others = combat.strikables;
    combat.strikables = () => [...(others?.() || []), ...veins.filter((p) => !p.taken).map((p) => ({
      id: p.id, point: () => [p.at[0], p.at[1] + .6, p.at[2]], hit: ({ heavy }) => chip(p, heavy ? 2 : 1) }))];
  }

  function take(p, by = '') {
    if (p.hits) return chip(p);
    if (p.gold !== undefined) {
      apply([{ earn: p.gold }], env); p.taken = true; gone(p);
      events.push({ type: 'earned', n: p.gold, id: p.id, text: by ? `${by}捡回 ${p.gold} 金` : `捡到 ${p.gold} 金` });
      return;
    }
    if (bag.give(p.item, p.n || 1, { id: p.id })) {
      p.taken = true; gone(p);
      if (p.wield && !world.equip.slots.weapon) world.equip.put(p.item); // the thrown weapon back in the empty hand
      events.push({ type: 'picked', id: p.id, item: p.item, n: p.n || 1, text: `${p.gather ? p.gather+'获得' : by ? by+'捡回' : '捡到'}${bag.def(p.item).name}${(p.n || 1) > 1 ? ` ×${p.n}` : ''}` });
    } else if (p.gather || full !== p.id) { full = p.id; events.push({ type: 'full', id: p.id, item: p.item, text: p.gather ? '背包已满，腾出空位后再来' : '背包满了，捡不起来' }); }
  }
  // what falls out: in a row across `at` (facing yaw), `ahead` m in front
  const fall = (id, drops, at, yaw, ahead, collect = false, receipt = null) => drops.forEach((d, i) => {
    const x = (i - (drops.length - 1) / 2) * 0.6;
    const p = { ...d, spoil: lootOf.has(id), kind: 'pickup', id: `${id}-d${i}${K ? `-${now}` : ''}`, at: local({ at, yaw }, x, ahead), taken: false, placed: false };
    pickups.push(p); lie(p);
    if (receipt) receipt.push({ id:p.id, at:p.at, ...d });
    // Keep overflow on the ground, including across a save and reload.
    if (collect) take(p);
  });
  // The chest owns the rolled contents until taken. Keep player deposits
  // separate so daily restocking can't eat or multiply the player's gear.
  function inventory(c) {
    c.stored ??= [];
    c.stock ??= [];
    if(K) {
      (K.contents ??= {})[c.id]=c.stock;
      (K.stored ??= {})[c.id]=c.stored;
    }
    const list=()=>[...c.stock,...c.stored];
    return {
      name:c.name || '物资箱', id:c.id, at:c.at, once:c.restock==='never', keepsDeposits:!!(K && level.line?.keepSupplies),
      list, stock:()=>c.stock,
      put(item,n) {
        if(!Number.isSafeInteger(n) || n<=0 || !bag.has(item) || bag.def(item).kind==='quest' || !bag.take(item,n)) return false;
        const held=c.stored.find(p=>p.item===item);
        if(held) held.n+=n;
        else c.stored.push({item,n,stored:true});
        return true;
      },
      take(d,n) {
        const source=c.stock.includes(d) ? c.stock : c.stored;
        if(!source.includes(d)) return null;
        const count=d.n || 1;
        if(!Number.isSafeInteger(n) || n<=0 || n>count) return null;
        if(d.gold!=null) apply([{earn:d.gold}],env);
        else if(!bag.give(d.item,n,{id:c.id,quiet:source===c.stored})) return null;
        if(n<count) d.n=count-n;
        else source.splice(source.indexOf(d),1);
        return d.gold!=null ? {gold:d.gold} : {item:d.item,n,stored:source===c.stored};
      }
    };
  }
  function open(c) {
    if(c.opened && c.inventory) {
      events.push({type:'inspect-chest',id:c.id});
      return;
    }
    c.opened = true;
    if (K) K.chests[c.id] = now;
    const drops = [...(c.drops || []), ...(c.loot !== undefined ? world.loot.roll(c.loot, c.id) : [])];
    if (c.inventory) c.stock=structuredClone(drops);
    const receipt=K && !c.inventory && c.collectOnOpen && c.restock==='never' && level.line?.keepSupplies && level.waves?.watch ? [] : null;
    events.push({ type: 'chest', id: c.id, ...(receipt ? {receipt} : {}), text: c.inventory ? '' : drops.length
      ? (c.collectOnOpen && c.name ? c.name+' · 已开启' : '箱子打开了') : '箱子是空的' });
    // the lid creaks: guards near enough hear it (sense.js)
    combat?.noise?.(c.at, combat.sense?.loud.chest ?? 0, { hero: true });
    combat?.clue?.({ id: `chest:${c.id}`, at: c.at, kind: 'chest' }); // a chest left open: a guard that sees it grows sure
    if (c.inventory) {
      inventory(c);
      events.push({type:'inspect-chest',id:c.id});
    } else fall(c.id, drops, c.at, c.yaw, T.spread, c.collectOnOpen, receipt);
  }
  // foes with loot: what their table rolls lies where they fell
  const lootOf = new Map(level.foes.filter((f) => f.loot !== undefined).map((f) => [f.id, f.loot]));
  const looted = new Set();
  // Some blows land later in a frame than the pickup step (towers, allies).
  // Both paths use the same id so the hero never gets a second roll.
  function dropFor(id) {
    if (!lootOf.has(id) || looted.has(id)) return;
    const f = combat.foes.find(x => x.id === id);
    if (!f) return;
    looted.add(id);
    fall(id, world.loot.roll(lootOf.get(id), id), f.ch.feet, f.ch.yaw ?? 0, 0);
  }
  if (lootOf.size) world.on('foe-down', e => dropFor(e.id));
  if (level.line?.keepSupplies && !level.waves?.watch?.regroup) world.on('held', () => {
    // Sweep only battle spoils, never unopened caches or dropped gear.
    for (const p of pickups) if (!p.taken && p.spoil) take(p);
  });

  // Find a real source, even if the author edits the map's display text.
  // Prefer a repeatable gathering site, then a still-stocked supply chest.
  function supplyPlace(item) {
    const {places=[],outings=[]}=level.waves?.watch || {};
    const source=deposits.find(p=>p.item===item && !p.taken);
    if(source && places.length) {
      const distance=p=>hyp(source.at[0]-p[1],source.at[2]-p[2]);
      return places.reduce((a,b)=>distance(a)<=distance(b)?a:b)[0];
    }
    const cache=places.find(p=>p[4] && chests.some(c=>c.id===p[4] && !cleared(c) && (c.stock || c.drops)?.some(d=>d.item===item)));
    if(cache)return cache[0];
    const available=trips?.status();
    return outings.find(o=>o.item===item && available?.some(a=>a.id===o.id && !a.taken))?.name;
  }

  function readout() {
    const n = nearest();
    return {
      ...(trips ? { outings:trips.status() } : {}),
      ...(fires.length ? { lit:fires.filter(lit).map(b => b.id) } : {}),
      near: n ? { id: n.id, kind: n.kind, name: n.hits ? n.name || '金脉' : n.gather ? bag.def(n.item).name : n.kind === 'chest' ? '箱子' : n.name } : null,
      pickups: pickups.filter((p) => !p.taken).map((p) => p.id),
      flung: [...inFlight.values(), ...pickups.filter((p) => p.wield && !p.taken).map((p) => p.item)],
      opened: chests.filter(claimed).map((c) => c.id),
      gates: Object.fromEntries(gates.map((g) => [g.id, !g.when || test(g.when, env) ? 'open' : 'locked'])),
      gold: world.state.wallet.gold, bag: bag.slots.length, size: bag.size,
    };
  }

  return {
    events, readout, supplyPlace,
    /** Gathered already today? */
    spent: (id) => !!pickups.find((p) => p.id === id)?.taken,
    /** A companion at one of the spoils: into the bag it goes. False: no room. */
    bring(p, by) { if (!p.taken) take(p, by); return p.taken; },
    get spoils(){ return pickups.filter(p=>p.spoil && !p.taken); },
    chest(id) {
      const c=chests.find(c=>c.id===id && c.inventory && c.opened);
      return c && inventory(c);
    },
    // the weapon thrown away comes before any other errand
    guide() { const p = pickups.find((p) => p.wield && !p.taken); return p ? { text: '捡回' + bag.def(p.item).name, at: p.at } : trips?.guide(); },
    ...(fires.length || trips ? {
      join(mods) { waves = mods.find(m => m.id === 'waves'); pets = mods.find(m => m.id === 'pets'); },
      choice() {
        if (trips?.choice()) return trips.choice();
        if (!journey) return null;
        const from = journey;
        const others = fires.filter(b => b !== from && lit(b));
        const danger = !waves?.canExplore();
        const about = danger ? '守夜中不能借火远行。' : others.length
          ? '带跟随中的伙伴同行。驻守和原地等候的伙伴会留在原处。'
          : fires.length>1 ? '先到'+fires.filter(b=>b!==from).map(b=>b.name).join('或')+'点亮驿火，以后就能从这里往返。' : '附近还没有其他驿火。';
        return {title:from.name + ' · 已点亮',about,skip:'留在这里',
          options:danger ? [] : others.map(b=>({name:'前往'+b.name,text:'驿火相连 · 免费'}))};
      },
      cancel() { journey = null; trips?.cancel(); },
      choose(i) {
        if (trips?.choose(i)) return;
        const to = fires.filter(b=>b!==journey && lit(b))[i];
        if (!journey || !to || !waves?.canExplore() || dist(journey)>T.reach) return;
        travel(to);
      },
    } : {}),
    /** How near the hero is to what F would work on here (0: something is open), Infinity: nothing. */
    reach() { const n = nearest(); return n ? dist(n) : Infinity; },
    spot() { const n = nearest(); return n ? { at: n.at, h: n.kind === 'board' ? 2.3 : 1.3, ...((n.inventory || n.collectOnOpen || n.kind==='beacon' || n.kind==='stash') && n.name ? { name:n.name } : {}) } : null; },
    /** F's word for the touch button: 开箱 by a chest, 悬赏 by a board (mods/index.js fAction). */
    act() {
      const n = nearest();
      if (n?.hits) return n.gather;
      if (n?.gather) return n.gather+bag.def(n.item).name+(n.n>1?' ×'+n.n:'');
      return n ? (n.kind === 'stash' ? '领取'+world.bag.def(n.area.item).name : n.kind === 'beacon' ? lit(n) ? '借火远行' : '点亮驿火' : n.kind === 'board' ? '悬赏' : n.lock && !n.opened ? '撬锁' : n.inventory && cleared(n) ? '存放物品' : (n.inventory || n.collectOnOpen) && n.name ? '打开'+n.name : '开箱') : null; },
    step(dt, intent = {}) {
      events.splice(0, handed); // what came between steps (a throw from the bag panel) is this step's too
      trips?.step();
      for (const e of combat?.events || []) {
        // a weapon thrown (SC.7): it leaves the slot, and lies where it lands; taken up again it goes back in the hand
        if (e.type === 'throw') { const id = world.equip.slots.weapon; if (id) { world.equip.lose('weapon'); inFlight.set(e.n, id); } continue; }
        if (e.type === 'thrownLanded' && inFlight.has(e.n)) {
          const item = inFlight.get(e.n); inFlight.delete(e.n);
          const p = { kind: 'pickup', id: K ? `thrown-${K.thrown++}` : `flung-${e.n}`, item, n: 1, at: e.at, taken: false, placed: false, wield: true };
          pickups.push(p); lie(p);
          events.push({ type: 'landed', id: p.id, item, text: `${bag.def(item).name}落在那边了` });
          continue;
        }
        if (e.type === 'down') dropFor(e.to);
      }
      for (const p of pickups) {
        if (p.taken || p.gather) continue;
        const d = dist(p, 0.2);
        if (p.away) { if (d > T.pick + 0.6) p.away = false; continue; }
        if (d <= T.pick) take(p);
      }
      if (full && !pickups.some((p) => p.id === full && !p.taken && dist(p, 0.2) <= T.pick)) full = null;
      if (intent.talkPressed) {
        const n = nearest();
        if (n?.gather) take(n);
        else if (n?.kind === 'stash') trips.take(n);
        else if (n?.kind === 'beacon') {
          if (!lit(n)) {
            world.state.flags[n.id] = true;
            events.push({type:'lit',id:n.id,text:n.name+'已点亮'+(camp.name && waves?.canExplore()?' · 可往返'+camp.name:'')});
          } else journey=n;
        } else if (n?.kind === 'chest' && n.lock && !n.opened) {
          if (bag.count(n.lock) < 1) events.push({ type: 'locked', id: n.id, item: n.lock, text: `箱子锁着，要${bag.def(n.lock).name}` });
          else { bag.take(n.lock, 1); events.push({ type: 'picklock', id: n.id, item: n.lock, text: `用掉一个${bag.def(n.lock).name}，锁开了` }); open(n); }
        } else if (n?.kind === 'chest') open(n);
        else if (n?.kind === 'board') events.push({ type: 'board', id: n.id, name: n.name, quests: [...n.quests] });
      }
      for (const g of gates) {
        const was = g.inside; g.inside = inGate(g);
        if (!g.inside || was) continue;
        if ((!g.when || test(g.when, env)) && g.restart) events.push({ type: 'restart', id: g.id, text: g.name });
        else if (!g.when || test(g.when, env)) events.push({ type: 'travel', id: g.id, to: g.to, text: `${g.name}`, ...(g.view ? { view: g.view } : {}) });
        else events.push({ type: 'gateLocked', id: g.id, text: g.lockedText || '还进不去' });
      }
      handed = events.length;
    },
    reset() {
      events.length = 0; handed = 0; full = journey = null; trips?.cancel();
      if (K) return; // a kept world stays as it was left
      looted.clear();
      for (let i = pickups.length - 1; i >= 0; i--) if (!pickups[i].placed) pickups.splice(i, 1);
      for (const p of pickups) { p.taken = false; if (p.hits) p.left = p.hits; }
      for (const c of chests) { c.opened = false; delete c.stock; delete c.stored; }
      for (const g of gates) g.inside = false;
    },
    text() {
      const r = readout();
      const purse = `钱 <b>${r.gold}</b> · 背包 ${r.bag}/${r.size}`;
      if (full) return `${purse} · 背包满了，捡不起来`;
      if (r.near) return `${purse} · ${r.near.name}：按 F ${r.near.kind === 'board' ? '看悬赏' : r.near.kind === 'beacon' ? this.act() : '打开'}`;
      return purse;
    },
    /** What the view draws: pickups (bobbing), chests (lid up once opened), boards, gates (lit while open). */
    shapes() {
      const st = readout().gates;
      return [
        ...pickups.filter((p) => p.wield && !p.taken).map((p) => ({ id: p.id, type: 'stuck', at: p.at, look: bag.def(p.item).fight?.weapon })),
        ...pickups.filter((p) => !p.wield && (!p.taken || p.gather && p.form)).map((p) => ({ id: p.id, ...(p.taken ? { spent:true } : {}), type: 'pickup', at: p.at, form: p.form, gold: p.gold !== undefined && !p.hits, ...(p.hits ? { left: p.left, hits: p.hits } : {}), kind: p.item && bag.has(p.item) ? bag.def(p.item).kind : null })),
        ...chests.map((c) => ({ id: c.id, type: 'chest', at: c.at, yaw: c.yaw, size: T.chest, opened: cleared(c) })),
        ...(trips?.shapes() || []),
        ...fires.map(b=>({id:b.id,type:'beacon',at:b.at,lit:lit(b),resting:resting(b)})),
        ...boards.map((b) => ({ id: b.id, type: 'board', at: b.at, yaw: b.yaw, size: T.board })),
        ...gates.map((g) => ({ id: g.id, type: 'gate', at: g.at, yaw: g.yaw, gate: G, open: st[g.id] === 'open' })),
      ];
    },
  };
}

export const MOD = {
  id: 'things', name: '物件',
  // the part it is in a game (parts.js, SU.18): which group, where it is looked at, and, off, the game without it
  // where it hangs on a game's skeleton (design.js HANG, SC.14): which loop, which line, which sorts of resource it moves, the moment's verbs
  hang: { loop: 'moment', moves: ['gold', 'goods', 'tools', 'relics', 'risk'], choice: '开不开这个箱子、走哪道门', cost: '开箱会响、要花时间' },
  part: { group: 'world', stage: 'look', about: '箱子、地上捡的东西、告示板、通往别处的门：东西从哪来、路通到哪', show: { mine: (p) => ['pickup', 'chest', 'board', 'gate'].includes(p.kind) } },
  // a level with a bag has it too: what is thrown out of the bag lands somewhere
  uses: (level) => level.spots.some((s) => ['pickup', 'chest', 'board', 'gate'].includes(s.kind)) || level.foes.some((f) => f.loot !== undefined) || (level.items || []).length > 0,
  create: (ctx) => createThings(ctx),
  // what a game can set of it (config.js; read as tune over THINGS)
  config: {
    about: '离箱子、告示板多近能按 F，走多近会捡起地上的东西。', defaults: THINGS,
    fields: [
      { k: 'reach', name: '多近能开', type: 'number', min: 1.2, max: 4, step: 0.1, unit: ' 米' },
      { k: 'pick', name: '多近捡起来', type: 'number', min: 0.5, max: 3, step: 0.1, unit: ' 米' },
    ],
  },
};
