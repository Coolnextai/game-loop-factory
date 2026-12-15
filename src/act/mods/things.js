// Gameplay module: things in a level that the world's state reads and changes (docs/21 3.5; plan W2.6).
// They are spots in the level (level.js):
//   { kind: 'pickup', id, at, item, n? } or { kind: 'pickup', id, at, gold }
//        walked over: into the bag (gold: the wallet); a full bag leaves it lying there
//   what the hero throws out of the bag lands at its feet as a pickup (taken again once the hero has
//        stepped away and comes back); like what chests and foes drop, R clears it
//   { kind: 'chest', id, at, yaw?, drops?: [{ item, n? } | { gold }], loot?: table, lock?: item }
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

export function createThings({ phys, level, hero, combat = null, world, tune = {} }) {
  if (!world) throw new Error('things need the world (its bag and wallet)');
  const T = { ...THINGS, ...tune };
  const spots = (k) => level.spots.filter((s) => s.kind === k).map((s) => ({ ...s }));
  const pickups = spots('pickup').map((p) => ({ ...p, taken: false, placed: true }));
  const chests = spots('chest').map((c) => ({ ...c, opened: false }));
  const boards = spots('board').map((b) => ({ ...b, name: b.name || '悬赏板', quests: b.quests || [] }));
  const gates = spots('gate').map((g) => ({ ...g, name: g.name || `通往${g.to}`, inside: false }));
  const env = envOf({ world, combat });
  const foes = combat ? new Set(combat.foes.map((f) => f.id)) : undefined;
  const items = new Set(world.items.keys());
  const bad = [
    ...pickups.flatMap((p) => checkDrop(p, items, `pickup ${p.id}`)),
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
    for (const p of pickups) if (K.taken[p.id] && (p.restock !== 'period' || K.taken[p.id] === now)) p.taken = true;
    for (const g of K.ground) pickups.push({ ...g, kind: 'pickup', taken: false, placed: false });
  }
  const lie = (p) => { if (K) K.ground.push({ id: p.id, at: p.at, ...(p.gold !== undefined ? { gold: p.gold } : { item: p.item, n: p.n || 1 }) }); };
  const gone = (p) => { if (!K) return; if (p.placed) K.taken[p.id] = now; else K.ground = K.ground.filter((g) => g.id !== p.id); };

  const mid = () => [hero.feet[0], hero.feet[1] + hero.T.height / 2, hero.feet[2]];
  const dist = (x, up = 0.5) => { const m = mid(); return Math.abs(m[1] - (x.at[1] + up)) > 1.6 ? Infinity : hyp(x.at[0] - m[0], x.at[2] - m[2]); };
  // a chest or a board in reach (an opened chest is done with)
  const usable = () => [...chests.filter((c) => !c.opened), ...boards];
  const nearest = () => {
    let best = null; let bd = T.reach;
    for (const x of usable()) { const d = dist(x); if (d <= bd) { best = x; bd = d; } }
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

  function take(p) {
    if (p.gold !== undefined) {
      apply([{ earn: p.gold }], env); p.taken = true; gone(p);
      events.push({ type: 'earned', n: p.gold, id: p.id, text: `捡到 ${p.gold} 金` });
      return;
    }
    if (bag.give(p.item, p.n || 1, { id: p.id })) {
      p.taken = true; gone(p);
      if (p.wield && !world.equip.slots.weapon) world.equip.put(p.item); // the thrown weapon back in the empty hand
      events.push({ type: 'picked', id: p.id, item: p.item, n: p.n || 1, text: `捡到${bag.def(p.item).name}${(p.n || 1) > 1 ? ` ×${p.n}` : ''}` });
    } else if (full !== p.id) { full = p.id; events.push({ type: 'full', id: p.id, item: p.item, text: '背包满了，捡不起来' }); }
  }
  // what falls out: in a row across `at` (facing yaw), `ahead` m in front
  const fall = (id, drops, at, yaw, ahead) => drops.forEach((d, i) => {
    const x = (i - (drops.length - 1) / 2) * 0.6;
    const p = { ...d, kind: 'pickup', id: `${id}-d${i}${K ? `-${now}` : ''}`, at: local({ at, yaw }, x, ahead), taken: false, placed: false };
    pickups.push(p); lie(p);
  });
  function open(c) {
    c.opened = true;
    if (K) K.chests[c.id] = now;
    const drops = [...(c.drops || []), ...(c.loot !== undefined ? world.loot.roll(c.loot, c.id) : [])];
    events.push({ type: 'chest', id: c.id, text: drops.length ? '箱子打开了' : '箱子是空的' });
    // the lid creaks: guards near enough hear it (sense.js)
    combat?.noise?.(c.at, combat.sense?.loud.chest ?? 0, { hero: true });
    combat?.clue?.({ id: `chest:${c.id}`, at: c.at, kind: 'chest' }); // a chest left open: a guard that sees it grows sure
    fall(c.id, drops, c.at, c.yaw, T.spread);
  }
  // foes with loot: what their table rolls lies where they fell
  const lootOf = new Map(level.foes.filter((f) => f.loot !== undefined).map((f) => [f.id, f.loot]));
  const looted = new Set();

  function readout() {
    const n = nearest();
    return {
      near: n ? { id: n.id, kind: n.kind, name: n.kind === 'board' ? n.name : '箱子' } : null,
      pickups: pickups.filter((p) => !p.taken).map((p) => p.id),
      opened: chests.filter((c) => c.opened).map((c) => c.id),
      gates: Object.fromEntries(gates.map((g) => [g.id, !g.when || test(g.when, env) ? 'open' : 'locked'])),
      gold: world.state.wallet.gold, bag: bag.slots.length, size: bag.size,
    };
  }

  return {
    events, readout,
    /** How near the hero is to what F would work on here (0: something is open), Infinity: nothing. */
    reach() { const n = nearest(); return n ? dist(n) : Infinity; },
    spot() { const n = nearest(); return n ? { at: n.at, h: n.kind === 'board' ? 2.3 : 1.3 } : null; },
    /** F's word for the touch button: 开箱 by a chest, 悬赏 by a board (mods/index.js fAction). */
    act() { const n = nearest(); return n ? (n.kind === 'board' ? '悬赏' : n.lock ? '撬锁' : '开箱') : null; },
    step(dt, intent = {}) {
      events.splice(0, handed); // what came between steps (a throw from the bag panel) is this step's too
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
        if (e.type !== 'down' || !lootOf.has(e.to) || looted.has(e.to)) continue;
        looted.add(e.to);
        const f = combat.foes.find((x) => x.id === e.to);
        fall(e.to, world.loot.roll(lootOf.get(e.to), e.to), f.ch.feet, f.ch.yaw ?? 0, 0);
      }
      for (const p of pickups) {
        if (p.taken) continue;
        const d = dist(p, 0.2);
        if (p.away) { if (d > T.pick + 0.6) p.away = false; continue; }
        if (d <= T.pick) take(p);
      }
      if (full && !pickups.some((p) => p.id === full && !p.taken && dist(p, 0.2) <= T.pick)) full = null;
      if (intent.talkPressed) {
        const n = nearest();
        if (n?.kind === 'chest' && n.lock && !n.opened) {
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
      events.length = 0; handed = 0; full = null;
      if (K) return; // a kept world stays as it was left
      looted.clear();
      for (let i = pickups.length - 1; i >= 0; i--) if (!pickups[i].placed) pickups.splice(i, 1);
      for (const p of pickups) p.taken = false;
      for (const c of chests) c.opened = false;
      for (const g of gates) g.inside = false;
    },
    text() {
      const r = readout();
      const purse = `钱 <b>${r.gold}</b> · 背包 ${r.bag}/${r.size}`;
      if (full) return `${purse} · 背包满了，捡不起来`;
      if (r.near) return `${purse} · ${r.near.name}：按 F ${r.near.kind === 'board' ? '看悬赏' : '打开'}`;
      return purse;
    },
    /** What the view draws: pickups (bobbing), chests (lid up once opened), boards, gates (lit while open). */
    shapes() {
      const st = readout().gates;
      return [
        ...pickups.filter((p) => !p.taken).map((p) => ({ id: p.id, type: 'pickup', at: p.at, gold: p.gold !== undefined, kind: p.item && bag.has(p.item) ? bag.def(p.item).kind : null })),
        ...chests.map((c) => ({ id: c.id, type: 'chest', at: c.at, yaw: c.yaw, size: T.chest, opened: c.opened })),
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
