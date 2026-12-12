// A dungeon: rooms on a grid and the links between them, written as data
// (what a person or a model writes), checked against what the hero's body
// can do (abilities.json), solved, and built into the level format
// (level.js) with the mechanisms (mechs.js). Pure data in, pure data out.
//
// spec = {
//   name, start: roomId, goal: roomId,
//   rooms: [{ id, name?, at: [gx, gz], size?: [w, d] (cells, default [1, 1]), floor?: m (default 0),
//             items?: [{ kind: 'key', id, name? } | { kind: 'switch', id } | { kind: 'checkpoint' }
//                      | { kind: 'hook', name? } (the hook, mods/hook.js: one a dungeon, its id is hook)
//                      | { kind: 'person', name, say: [lines], then?: [lines], give?: { kind: 'key', id, name? } | { kind: 'hook' },
//                          remember?: { on: 'pickup:keyId' | 'switch:switchId' | 'down' | 'goal', say: [lines] } }
//                        (mods/people.js: talked to, it hands over what it gives: to the solver that is the
//                        key or the hook found in its room)
//                      | { kind: 'sign', text, name? } (read by walking up to it)
//                      | { kind: 'chest', drops?: [{ item, n? } | { gold }], loot?: table } (F opens it: mods/things.js)
//                      | { kind: 'pickup', item, n? } | { kind: 'pickup', gold } (walked over: into the bag)
//                      a person may have shop: { stock: [{ item, n }], buy?, sell? } (a merchant)],
//             foes?: ['skirmisher', ...],
//             reward?: 'card' (an altar in the room, dark until the room's foes are down, one pick:
//                      mods/cards.js; the run's cards come from `cards`, then the base's) }],
//   links: [{ a: roomId, b: roomId, via, key?, switch?, width? }],
// The goal stands in the middle of the goal room; foes in the goal room (a boss) must be down first.
//   loot?: [loot tables] (loot.js), foeLoot?: { foe type: table } (what each kind of foe drops where it falls),
//   items?: [item definitions] (items.js): what chests, pickups and shops name; none of it opens a
//            way (keys are not items), so to the solver chests, pickups and shops are things to have,
//            not steps to take
//   cards?: [{ id, name, text, move?: { key: 'x1.5' | '+1' }, fight?: { ... } }] (the dungeon's own cards,
//            offered first: a card only makes the hero stronger, CARD_KEYS, so the way the solver
//            found stays open; it may make some locks easier to go round),
// }
// A cell is CELL m square. Two linked rooms share a wall; the link is a
// 4 m opening in it. via:
//   open        nothing in the way (same floor)
//   key         a door that opens for the key named (same floor)
//   switch      a door that opens when the switch named is struck (same floor)
//   plate       a door held open by a plate; a crate to push onto it stands in room a (same floor)
//   breakable   a wall in the opening that blows break (same floor)
//   gap         a pit `width` m wide across room a's side of the opening (same floor)
//   ledge       the floors differ by no more than the hero climbs: up by climbing, down by dropping
//   crateLedge  they differ by more, but no more than a crate's height more: a crate in the lower room
//   drop        they differ by more than that: down only
//   hook        (needs the hook) on one floor: a pit `width` m wide across room a's side, wider than a
//               sprint jumps, hooked across by its far edge (room a is 2 cells deep that way); or
//               floors that differ by more than the hero climbs: up by hooking the higher floor's
//               edge, down by dropping
// The hook holds anything (mods/hook.js), so with the hook in a dungeon its walls, the lintels over
// its openings, its doors and breakable walls are made of what the hook does not hold (nohook), and
// its walls stand higher than a fling off a line reaches: no lock is gone round by hooking. With
// the hook, a crate ledge and a drop are gone up by hooking too (the solver knows).
import { MECH_SIZES } from './level.js';
import { checkModifier } from './modifiers.js';
import { CARDS } from './mods/cards.js';
import { itemTable } from './items.js';
import { checkLoot } from './loot.js';

export const CELL = 12;
const OPEN_W = 4; const WALL_T = 0.4; const UNDER = 2; // floors are solid down to UNDER m below the lowest
const VIAS = ['open', 'key', 'switch', 'plate', 'breakable', 'gap', 'ledge', 'crateLedge', 'drop', 'hook'];
const LEVEL_VIAS = new Set(['open', 'key', 'switch', 'plate', 'breakable', 'gap']);
const FOE_TYPES = new Set(['dummy', 'brute', 'skirmisher', 'archer', 'boss']);
// What a dungeon's own card may change, and which way: up (more is better, x1 to x3, or + up to the
// number given) or down (less is better, x0.3 to x1). Nothing a card does takes a way away.
export const CARD_KEYS = {
  move: { jumpHeight: 'up', apexTime: 'up', airAccel: 'up', run: 'up', sprint: 'up', swim: 'up', swimFast: 'up', breath: 'up', airJumps: ['up', 2], hookAir: ['up', 3], fallMul: 'down', maxFall: 'down', runUp: 'down', sprintUp: 'down' },
  fight: { dmgMul: 'up', hpMax: ['up', 100], staminaMax: ['up', 100] },
};
/** Problems with a dungeon's own card; empty when it is fine. */
export function checkCard(c) {
  const out = checkModifier(c);
  if (out.length) return out;
  if (!c.text) out.push(`card ${c.id}: needs a text (what it does, said to the player)`);
  if (!c.move && !c.fight) out.push(`card ${c.id}: changes nothing (give it move or fight)`);
  for (const part of ['move', 'fight']) {
    for (const [k, op] of Object.entries(c[part] || {})) {
      const rule = CARD_KEYS[part][k];
      if (!rule) { out.push(`card ${c.id}: ${part}.${k} cannot be on a card; use one of ${Object.keys(CARD_KEYS[part]).join(', ')}`); continue; }
      const [way, most] = Array.isArray(rule) ? rule : [rule];
      const n = Number(String(op).slice(1)); const kind = String(op)[0];
      const ok = kind === 'x' ? (way === 'up' ? n >= 1 && n <= 3 : n >= 0.3 && n <= 1)
        : kind === '+' ? way === 'up' && most !== undefined && n >= 0 && n <= most : false;
      if (!ok) out.push(`card ${c.id}: ${part}.${k} ${op}: ${way === 'up' ? `x1 to x3${most !== undefined ? ` or +0 to +${most}` : ''}` : 'x0.3 to x1'} (a card only makes the hero stronger)`);
    }
  }
  return out;
}

/** What a dungeon may ask of the hero, from the measured abilities, with room to spare. */
export function limitsFrom(ab) {
  const crate = MECH_SIZES.crate[1];
  const climb = Math.floor((ab.climbOnto - 0.45) * 10) / 10;
  return {
    climb, gap: Math.floor((ab.runGap - 1.25) * 10) / 10, crate, crateClimb: +(crate + climb).toFixed(2),
    // a hook pit is wider than a sprint jumps (with room to spare) and no wider than the hook pulls across
    jump: Math.ceil((ab.sprintGap + 0.5) * 10) / 10, hookGap: Math.floor((ab.hookGap - 2) * 10) / 10, hookUp: Math.floor((ab.hookUp - 2) * 10) / 10,
  };
}
/** limitsFrom(abilities.json) as it is now (a test keeps the two the same). */
export const LIMITS = { climb: 3, gap: 3.5, crate: 1.2, crateClimb: 4.2, jump: 7.3, hookGap: 10.8, hookUp: 13.6 };

const bounds = (r) => ({ x0: r.at[0] * CELL, z0: r.at[1] * CELL, x1: (r.at[0] + r.size[0]) * CELL, z1: (r.at[1] + r.size[1]) * CELL });

/** Where two rooms touch: the wall between them and the opening on it, or null. */
function shared(a, b) {
  const A = bounds(a); const B = bounds(b);
  const overlap = (p0, p1, q0, q1) => [Math.max(p0, q0), Math.min(p1, q1)];
  let wall = null;
  if (A.x1 === B.x0 || A.x0 === B.x1) {
    const [s, e] = overlap(A.z0, A.z1, B.z0, B.z1);
    if (e - s >= CELL) wall = { axis: 'x', pos: A.x1 === B.x0 ? A.x1 : A.x0, s, e, na: [A.x1 === B.x0 ? -1 : 1, 0, 0] };
  } else if (A.z1 === B.z0 || A.z0 === B.z1) {
    const [s, e] = overlap(A.x0, A.x1, B.x0, B.x1);
    if (e - s >= CELL) wall = { axis: 'z', pos: A.z1 === B.z0 ? A.z1 : A.z0, s, e, na: [0, 0, A.z1 === B.z0 ? -1 : 1] };
  }
  if (!wall) return null;
  // the opening: in the middle of the cell of the shared stretch nearest its middle
  const mid = (wall.s + wall.e) / 2;
  const seg = Math.min(wall.e - CELL, Math.max(wall.s, Math.floor((mid - CELL / 2) / CELL + 0.5) * CELL));
  const lat = seg + CELL / 2;
  const O = wall.axis === 'x' ? [wall.pos, 0, lat] : [lat, 0, wall.pos];
  const t = wall.axis === 'x' ? [0, 0, 1] : [1, 0, 0]; // along the wall
  return { ...wall, seg, O, t };
}

/** Checks a spec; returns { problems: [text], rooms, links } with the geometry worked out. */
export function checkDungeon(spec, lim = LIMITS) {
  const problems = [];
  const say = (t) => problems.push(t);
  const rooms = (spec.rooms || []).map((r) => ({ ...r, size: r.size || [1, 1], floor: r.floor || 0, items: r.items || [], foes: r.foes || [] }));
  const byId = new Map();
  for (const r of rooms) {
    if (!r.id) say('a room has no id');
    else if (byId.has(r.id)) say(`two rooms are called ${r.id}`);
    else byId.set(r.id, r);
    if (!Array.isArray(r.at) || r.at.length !== 2) say(`room ${r.id}: at should be [gx, gz]`);
    for (const f of r.foes) if (!FOE_TYPES.has(f)) say(`room ${r.id}: no foe called ${f}`);
    if (r.reward !== undefined && r.reward !== 'card') say(`room ${r.id}: reward can only be 'card'`);
  }
  if (rooms.flatMap((r) => r.foes).filter((f) => f === 'boss').length > 1) say('there is more than one boss (one a dungeon)');
  const cardIds = new Set();
  for (const c of spec.cards || []) {
    for (const t of checkCard(c)) say(t);
    if (c.id && (cardIds.has(c.id) || CARDS.some((d) => d.id === c.id))) say(`two cards are called ${c.id}`);
    cardIds.add(c.id);
  }
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      const A = bounds(rooms[i]); const B = bounds(rooms[j]);
      if (A.x0 < B.x1 && B.x0 < A.x1 && A.z0 < B.z1 && B.z0 < A.z1) say(`rooms ${rooms[i].id} and ${rooms[j].id} overlap`);
    }
  }
  let itemIds = new Set();
  try { itemIds = new Set(itemTable(spec.items || []).keys()); } catch (e) { say(`items: ${e.message}`); }
  for (const t of checkLoot(spec.loot || [], itemIds)) say(t);
  const lootIds = new Set((spec.loot || []).map((t) => t.id));
  for (const [type, t] of Object.entries(spec.foeLoot || {})) {
    if (!FOE_TYPES.has(type)) say(`foeLoot: no foe called ${type}`);
    if (!lootIds.has(t)) say(`foeLoot.${type}: no loot table ${t}`);
  }
  const drop = (d, where) => {
    if (d?.gold !== undefined) { if (!(Number.isInteger(d.gold) && d.gold > 0)) say(`${where}: gold must be a whole number above 0`); return; }
    if (!itemIds.has(d?.item)) say(`${where}: no item ${d?.item} (the dungeon's items: ${[...itemIds].join(', ') || 'none'})`);
    else if (d.n !== undefined && !(Number.isInteger(d.n) && d.n > 0)) say(`${where}: n must be a whole number above 0`);
  };
  const items = new Map();
  for (const r of rooms) {
    for (const it of r.items) {
      if (it.kind === 'checkpoint') continue;
      if (it.kind === 'chest') {
        if (it.loot !== undefined && !lootIds.has(it.loot)) say(`room ${r.id}: a chest's loot: no loot table ${it.loot}`);
        if (it.loot === undefined && (!Array.isArray(it.drops) || !it.drops.length)) say(`room ${r.id}: a chest needs drops: [{ item } or { gold }] or loot: a table`);
        else (it.drops || []).forEach((d, k) => drop(d, `room ${r.id}: chest drops[${k}]`));
        continue;
      }
      if (it.kind === 'pickup') { drop(it, `room ${r.id}: pickup`); continue; }
      if (it.kind === 'sign') { if (!it.text) say(`room ${r.id}: a sign has no text`); continue; }
      if (it.kind === 'person') {
        if (!it.name || !it.say?.length) say(`room ${r.id}: a person needs a name and something to say`);
        if (it.shop) {
          if (!Array.isArray(it.shop.stock) || !it.shop.stock.length) say(`room ${r.id}: ${it.name || 'a person'}'s shop needs stock: [{ item, n }]`);
          else it.shop.stock.forEach((x, k) => drop({ item: x.item, n: x.n }, `room ${r.id}: ${it.name || 'a person'}'s shop stock[${k}]`));
        }
        const g = it.give; if (!g) continue;
        if (!['key', 'hook'].includes(g.kind)) { say(`room ${r.id}: ${it.name || 'a person'} can give a key or the hook`); continue; }
        const id = g.kind === 'hook' ? 'hook' : g.id;
        if (!id) { say(`room ${r.id}: the key ${it.name || 'a person'} gives has no id`); continue; }
        if (items.has(id)) say(g.kind === 'hook' ? 'there is more than one hook' : `two things are called ${id}`);
        items.set(id, { ...g, id, room: r.id, by: it.name });
        continue;
      }
      if (!['key', 'switch', 'hook'].includes(it.kind)) { say(`room ${r.id}: no item kind ${it.kind} (key, switch, hook, checkpoint, person, sign, chest, pickup)`); continue; }
      const id = it.kind === 'hook' ? 'hook' : it.id;
      if (!id) { say(`room ${r.id}: a ${it.kind} has no id`); continue; }
      if (items.has(id)) say(it.kind === 'hook' ? 'there is more than one hook' : `two things are called ${id}`);
      items.set(id, { ...it, id, room: r.id });
    }
  }
  for (const k of ['start', 'goal']) if (!byId.has(spec[k])) say(`${k}: no room called ${spec[k]}`);

  const links = [];
  const openings = new Set();
  (spec.links || []).forEach((l, i) => {
    const name = `link ${i + 1} (${l.a} - ${l.b})`;
    const a = byId.get(l.a); const b = byId.get(l.b);
    if (!a || !b) { say(`${name}: no room called ${!a ? l.a : l.b}`); return; }
    if (!VIAS.includes(l.via)) { say(`${name}: via should be one of ${VIAS.join(', ')}`); return; }
    const w = shared(a, b);
    if (!w) { say(`${name}: the rooms do not share a wall`); return; }
    const key = `${w.axis}:${w.pos}:${w.seg}`;
    if (openings.has(key)) say(`${name}: another link already goes through that wall`);
    openings.add(key);
    const diff = b.floor - a.floor; const h = Math.abs(diff);
    if (LEVEL_VIAS.has(l.via) && h > 0.01) say(`${name}: ${l.via} needs both floors at one height (they differ by ${h} m); use ledge, crateLedge or drop`);
    if (l.via === 'ledge' && (h < 0.01 || h > lim.climb)) say(`${name}: a ledge is up to ${lim.climb} m (this is ${h} m)`);
    if (l.via === 'crateLedge' && (h <= lim.climb || h > lim.crateClimb)) say(`${name}: a crate ledge is more than ${lim.climb} m and up to ${lim.crateClimb} m (this is ${h} m)`);
    if (l.via === 'drop' && h <= lim.climb) say(`${name}: a drop is more than ${lim.climb} m (this is ${h} m); use ledge`);
    if (l.via === 'gap' && !((l.width ?? 3) > 0.5 && (l.width ?? 3) <= lim.gap)) say(`${name}: a gap is up to ${lim.gap} m wide (this is ${l.width})`);
    if (l.via === 'key' && items.get(l.key)?.kind !== 'key') say(`${name}: no key called ${l.key}`);
    if (l.via === 'switch' && items.get(l.switch)?.kind !== 'switch') say(`${name}: no switch called ${l.switch}`);
    if (l.via === 'hook') {
      if (items.get('hook')?.kind !== 'hook') say(`${name}: a hook link needs the hook in some room (items: [{ kind: 'hook' }])`);
      if (h < 0.01 && !((l.width ?? 0) >= lim.jump && l.width <= lim.hookGap)) say(`${name}: a hook pit is ${lim.jump} to ${lim.hookGap} m wide (this is ${l.width}): narrower can be jumped, wider is out of the hook's reach`);
      // the pit is cut out of room a: its middle (where things stand) stays clear of it
      const deep = (w.axis === 'x' ? a.size[0] : a.size[1]) * CELL;
      if (h < 0.01 && deep < 2 * (l.width ?? 0) + 3) say(`${name}: room ${a.id} is ${deep} m deep across this link; a hook pit ${l.width} m wide is cut out of it and needs it at least ${2 * l.width + 3} m deep (make it 2 cells deep that way)`);
      if (h >= 0.01 && (h <= lim.climb || h > lim.hookUp)) say(`${name}: a hook wall is more than ${lim.climb} m and up to ${lim.hookUp} m high (this is ${h} m)`);
    }
    // the lower room and the higher (for ledges, crate ledges and drops)
    const [low, high] = diff >= 0 ? [a, b] : [b, a];
    links.push({ ...l, i, name, w, diff, h, low: low.id, high: high.id, width: l.via === 'gap' ? l.width ?? 3 : l.via === 'hook' && h < 0.01 ? l.width : undefined });
  });
  return { problems, rooms, byId, items, links };
}

// ---------------------------------------------------------------- solving

// The links that lock the way: something has to be found or done before going through.
const LOCKS = new Set(['key', 'switch', 'plate', 'breakable', 'crateLedge', 'hook']);

/**
 * Searches (room × what has been done) for the shortest way from the start to the goal, in steps:
 * { do: 'take' | 'talk' | 'strike' | 'plate' | 'crate' | 'break', id?, link?, room } and { do: 'go', link, from, to }
 * (talk: to the person in the room who gives the key or the hook called id).
 * Everything done stays done (keys are not used up, switches stay on), so a state is a room and a
 * set of flags. softlocks: states that can be reached from which the goal cannot. bypassed: the
 * locks (LOCKS) the goal can be reached without going through: the dungeon does not need them.
 */
export function solveDungeon(spec, lim = LIMITS) {
  const c = checkDungeon(spec, lim);
  if (c.problems.length) return { ok: false, problems: c.problems, plan: null, softlocks: [] };
  const flags = new Map(); // name -> bit
  const flag = (n) => { if (!flags.has(n)) flags.set(n, flags.size); return 1n << BigInt(flags.get(n)); };
  for (const it of c.items.values()) flag(`${it.kind}:${it.id}`);
  for (const l of c.links) if (['plate', 'crateLedge', 'breakable'].includes(l.via)) flag(`${l.via}:${l.i}`);

  /** What can be done in room r with flags F: [{ step, to (room), F }]; the links in `shut` are not gone through. */
  function moves(r, F, shut = null) {
    const out = [];
    const room = c.byId.get(r);
    for (const it of room.items) {
      if (['checkpoint', 'sign', 'chest', 'pickup'].includes(it.kind) || (it.kind === 'person' && !it.give)) continue;
      if (it.kind === 'person') {
        const id = it.give.kind === 'hook' ? 'hook' : it.give.id; const f = flag(`${it.give.kind}:${id}`);
        if (!(F & f)) out.push({ step: { do: 'talk', id, room: r }, to: r, F: F | f });
        continue;
      }
      const f = flag(`${it.kind}:${it.kind === 'hook' ? 'hook' : it.id}`);
      const id = it.kind === 'hook' ? 'hook' : it.id;
      if (!(F & f)) out.push({ step: { do: it.kind === 'switch' ? 'strike' : 'take', id, room: r }, to: r, F: F | f });
    }
    for (const l of c.links) {
      if (l.a !== r && l.b !== r) continue;
      const o = l.a === r ? l.b : l.a;
      // puzzles worked on this side
      if (l.via === 'plate' && l.a === r && !(F & flag(`plate:${l.i}`))) out.push({ step: { do: 'plate', link: l.i, room: r }, to: r, F: F | flag(`plate:${l.i}`) });
      if (l.via === 'crateLedge' && l.low === r && !(F & flag(`crateLedge:${l.i}`))) out.push({ step: { do: 'crate', link: l.i, room: r }, to: r, F: F | flag(`crateLedge:${l.i}`) });
      if (l.via === 'breakable' && !(F & flag(`breakable:${l.i}`))) out.push({ step: { do: 'break', link: l.i, room: r }, to: r, F: F | flag(`breakable:${l.i}`) });
      // through
      const up = o === l.high && l.h > 0.01;
      const can = {
        open: true, gap: true,
        key: () => !!(F & flag(`key:${l.key}`)),
        switch: () => !!(F & flag(`switch:${l.switch}`)),
        plate: () => !!(F & flag(`plate:${l.i}`)),
        breakable: () => !!(F & flag(`breakable:${l.i}`)),
        ledge: true,
        crateLedge: () => !up || !!(F & flag(`crateLedge:${l.i}`)) || (!!(F & flag('hook:hook')) && l.h <= lim.hookUp),
        drop: () => !up || (!!(F & flag('hook:hook')) && l.h <= lim.hookUp),
        hook: () => (l.h > 0.01 && !up) || !!(F & flag('hook:hook')),
      }[l.via];
      if (shut?.has(l.i)) continue;
      if (can === true || can()) out.push({ step: { do: 'go', link: l.i, from: r, to: o }, to: o, F });
    }
    return out;
  }

  // breadth first over every state that can be reached
  const keyOf = (r, F) => `${r}|${F}`;
  const start = { r: spec.start, F: 0n };
  const seen = new Map([[keyOf(start.r, start.F), { ...start, prev: null, step: null }]]);
  const edges = new Map(); // state -> next states (for the softlocks)
  const queue = [start];
  while (queue.length) {
    const s = queue.shift(); const k = keyOf(s.r, s.F);
    const next = [];
    for (const m of moves(s.r, s.F)) {
      const nk = keyOf(m.to, m.F); next.push(nk);
      if (!seen.has(nk)) { seen.set(nk, { r: m.to, F: m.F, prev: k, step: m.step }); queue.push({ r: m.to, F: m.F }); }
    }
    edges.set(k, next);
  }
  const goals = [...seen.entries()].filter(([, s]) => s.r === spec.goal).map(([k]) => k);
  let plan = null;
  if (goals.length) {
    plan = [];
    for (let k = goals[0]; seen.get(k).prev; k = seen.get(k).prev) plan.unshift(seen.get(k).step);
  }
  // the states the goal can be reached from: backward from the goal states
  const back = new Map();
  for (const [k, ns] of edges) for (const n of ns) { if (!back.has(n)) back.set(n, []); back.get(n).push(k); }
  const fine = new Set(goals); const todo = [...goals];
  while (todo.length) for (const p of back.get(todo.pop()) || []) if (!fine.has(p)) { fine.add(p); todo.push(p); }
  const names = [...flags.keys()];
  const softlocks = [...seen.entries()].filter(([k]) => !fine.has(k)).map(([, s]) => ({
    room: s.r, done: names.filter((n, i) => s.F & (1n << BigInt(i))),
  }));
  const reached = new Set([...seen.values()].map((s) => s.r));
  // a lock is needed when the goal cannot be reached with that link shut
  const goalWithout = (i) => {
    const shut = new Set([i]); const seen2 = new Set([keyOf(spec.start, 0n)]); const q = [{ r: spec.start, F: 0n }];
    while (q.length) {
      const s = q.shift();
      if (s.r === spec.goal) return true;
      for (const m of moves(s.r, s.F, shut)) { const k = keyOf(m.to, m.F); if (!seen2.has(k)) { seen2.add(k); q.push({ r: m.to, F: m.F }); } }
    }
    return false;
  };
  const bypassed = plan ? c.links.filter((l) => LOCKS.has(l.via) && goalWithout(l.i)).map((l) => ({ link: l.i, via: l.via, a: l.a, b: l.b })) : [];
  const problems = [];
  if (!plan) problems.push(`the goal (${spec.goal}) cannot be reached from the start (${spec.start})`);
  for (const r of c.rooms) if (!reached.has(r.id)) problems.push(`room ${r.id} cannot be reached`);
  for (const s of softlocks.slice(0, 5)) problems.push(`stuck in ${s.room} after ${s.done.join(', ') || 'nothing'}: the goal can no longer be reached`);
  return { ok: !!plan && softlocks.length === 0 && problems.length === 0, problems, plan, softlocks, bypassed, states: seen.size };
}

// ---------------------------------------------------------------- building

const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

/** A rectangle [x0, z0, x1, z1] minus another: up to four rectangles. */
function cut(r, h) {
  const [x0, z0, x1, z1] = r; const [hx0, hz0, hx1, hz1] = [Math.max(x0, h[0]), Math.max(z0, h[1]), Math.min(x1, h[2]), Math.min(z1, h[3])];
  if (hx0 >= hx1 || hz0 >= hz1) return [r];
  return [[x0, z0, x1, hz0], [x0, hz1, x1, z1], [x0, hz0, hx0, hz1], [hx1, hz0, x1, hz1]].filter((q) => q[2] - q[0] > 1e-6 && q[3] - q[1] > 1e-6);
}

/**
 * Builds the level spec (level.js format) of a checked dungeon, at offset `at` ([x, y, z]); also the
 * geometry the headless player needs: rooms (centre, floor), links (opening, which way is in, where
 * the crate and plate are), items (where). Throws on a spec with problems.
 */
export function buildDungeon(spec, { at = [0, 0, 0], foes = true, lim = LIMITS } = {}) {
  const c = checkDungeon(spec, lim);
  if (c.problems.length) throw new Error(`dungeon ${spec.name || ''}: ${c.problems.join('; ')}`);
  const P = (p) => add3(p, at);
  const pieces = []; const views = {};
  const maxFloor = Math.max(...c.rooms.map((r) => r.floor));
  // with the hook in it, sealed against it: higher than a fling off a line goes (the head about 14.3 m
  // over the highest edge it holds: a test), and walls, lintels, doors and breakable walls the hook
  // does not hold
  const sealed = c.items.has('hook');
  const top = maxFloor + (sealed ? 18 : 6);
  const seal = sealed ? { nohook: true } : {};
  const BASE = Math.min(0, ...c.rooms.map((r) => r.floor)) - UNDER;
  const geo = { rooms: {}, links: [], items: {}, things: [], at };
  const reserved = new Map(c.rooms.map((r) => [r.id, []])); // [x, z, radius] kept clear in each room

  // rooms: their centres, and the floor rectangles (pits are cut out of them below)
  const floors = new Map();
  for (const r of c.rooms) {
    const B = bounds(r);
    geo.rooms[r.id] = { id: r.id, name: r.name || r.id, floor: r.floor, b: B, c: [(B.x0 + B.x1) / 2, r.floor, (B.z0 + B.z1) / 2] };
    floors.set(r.id, [[B.x0, B.z0, B.x1, B.z1]]);
    reserved.get(r.id).push([geo.rooms[r.id].c[0], geo.rooms[r.id].c[2], 1.5]);
  }

  // links: the openings and what stands in them
  for (const l of c.links) {
    const { w } = l; const a = c.byId.get(l.a); const b = c.byId.get(l.b);
    const nA = w.na; const nB = mul3(nA, -1);
    const n = { [l.a]: nA, [l.b]: nB };
    const O = [w.O[0], 0, w.O[2]];
    const g = { i: l.i, via: l.via, a: l.a, b: l.b, low: l.low, high: l.high, h: l.h, O, t: w.t, n, width: l.width };
    // the lanes into the opening from both sides are kept clear
    for (const [rid, nn] of [[l.a, nA], [l.b, nB]]) {
      for (const d of [1.5, 3]) reserved.get(rid).push([O[0] + nn[0] * d, O[2] + nn[2] * d, 1.6]);
      const q = add3(add3(O, mul3(nn, 2)), mul3(w.t, -2.8));
      reserved.get(rid).push([q[0], q[2], 1.2]);
      // and the ways on from there to the room's middle (the player walks them: nothing solid on them)
      const cen = geo.rooms[rid].c;
      for (const s0 of [add3(O, mul3(nn, 3)), q]) for (let k = 1; k < 4; k++) reserved.get(rid).push([s0[0] + (cen[0] - s0[0]) * k / 4, s0[2] + (cen[2] - s0[2]) * k / 4, 1.3]);
    }
    const yaw = w.axis === 'x' ? 90 : 0; // a door's width along the wall
    const id = `${spec.id || 'dg'}-${l.i}`;
    if (l.via === 'key') pieces.push({ kind: 'door', id: `${id}-door`, at: P([O[0], a.floor, O[2]]), yaw, key: l.key, ...seal });
    if (l.via === 'switch') pieces.push({ kind: 'door', id: `${id}-door`, at: P([O[0], a.floor, O[2]]), yaw, by: [l.switch], ...seal });
    if (l.via === 'breakable') { g.wall = `${id}-wall`; pieces.push({ kind: 'breakable', id: g.wall, at: P([O[0], a.floor, O[2]]), yaw, hp: 3, ...seal }); }
    if (l.via === 'plate') {
      // in room a, to one side of the lane: the plate near the wall, the crate further in
      const plate = add3(add3(O, mul3(nA, 2.2)), mul3(w.t, 3));
      const crate = add3(add3(O, mul3(nA, 4.6)), mul3(w.t, 3));
      g.plate = `${id}-plate`; g.crate = `${id}-crate`; g.plateAt = [plate[0], a.floor, plate[2]]; g.crateAt = [crate[0], a.floor, crate[2]];
      pieces.push({ kind: 'plate', id: g.plate, at: P(g.plateAt) }, { kind: 'crate', id: g.crate, at: P(g.crateAt) });
      pieces.push({ kind: 'door', id: `${id}-door`, at: P([O[0], a.floor, O[2]]), yaw, by: [g.plate], ...seal });
      for (const p of [plate, crate]) reserved.get(l.a).push([p[0], p[2], 1.8]);
    }
    if (l.via === 'crateLedge') {
      // in the lower room, on the lane: pushed straight in, it ends against the higher floor's face
      const low = c.byId.get(l.low); const nl = n[l.low];
      const crate = add3(O, mul3(nl, 4.2));
      g.crate = `${id}-crate`; g.crateAt = [crate[0], low.floor, crate[2]];
      pieces.push({ kind: 'crate', id: g.crate, at: P(g.crateAt) });
      reserved.get(l.low).push([crate[0], crate[2], 1.8]);
    }
    if (l.via === 'hook') {
      // where the headless player aims from each side: the face of the far edge, 0.3 m under its top
      // (the pit's far edges: the wall line on b's side, the pit's end on a's; or the higher floor's edge)
      const face = (p, floor) => P([p[0], floor - 0.3, p[2]]);
      g.aim = l.h < 0.01 ? { [l.a]: face(O, b.floor), [l.b]: face(add3(O, mul3(nA, l.width)), a.floor) } : { [l.low]: face(O, c.byId.get(l.high).floor) };
    }
    if (l.via === 'gap' || (l.via === 'hook' && l.h < 0.01)) {
      // a pit on room a's side, across the lane, 6 m wide
      const wd = l.width; const half = 3;
      const p0 = add3(O, mul3(w.t, -half)); const p1 = add3(add3(O, mul3(w.t, half)), mul3(nA, wd));
      const hole = [Math.min(p0[0], p1[0]), Math.min(p0[2], p1[2]), Math.max(p0[0], p1[0]), Math.max(p0[2], p1[2])];
      floors.set(l.a, floors.get(l.a).flatMap((rc) => cut(rc, hole)));
      const pc = add3(O, mul3(nA, wd / 2));
      reserved.get(l.a).push([pc[0], pc[2], Math.hypot(half, wd / 2) + 0.6]);
    }
    geo.links.push(g);
  }

  // floors
  for (const r of c.rooms) {
    for (const [x0, z0, x1, z1] of floors.get(r.id)) {
      pieces.push({ kind: 'box', at: P([(x0 + x1) / 2, BASE, (z0 + z1) / 2]), size: [x1 - x0, r.floor - BASE, z1 - z0], tag: 'ground' });
    }
  }
  // walls: every cell of every room's sides, once; an opening leaves 4 m out of the middle
  const done = new Set();
  const opening = new Map(c.links.map((l) => [`${l.w.axis}:${l.w.pos}:${l.w.seg}`, l]));
  const wallPiece = (axis, pos, s, e, y0 = BASE) => {
    const len = e - s; const mid = (s + e) / 2;
    pieces.push({
      kind: 'box', at: P(axis === 'x' ? [pos, y0, mid] : [mid, y0, pos]),
      size: axis === 'x' ? [WALL_T, top - y0, len] : [len, top - y0, WALL_T],
      ...seal,
    });
  };
  for (const r of c.rooms) {
    const B = bounds(r);
    const sides = [['x', B.x0, B.z0, B.z1], ['x', B.x1, B.z0, B.z1], ['z', B.z0, B.x0, B.x1], ['z', B.z1, B.x0, B.x1]];
    for (const [axis, pos, s0, s1] of sides) {
      for (let s = s0; s < s1; s += CELL) {
        const k = `${axis}:${pos}:${s}`;
        if (done.has(k)) continue;
        done.add(k);
        if (opening.has(k)) {
          wallPiece(axis, pos, s - WALL_T / 2, s + (CELL - OPEN_W) / 2);
          wallPiece(axis, pos, s + (CELL + OPEN_W) / 2, s + CELL + WALL_T / 2);
          // sealed: a lintel from the top of what stands in the opening (a door, 5 m) or 5 m over the
          // higher floor, up to the top, so nothing is flung over a door
          if (sealed) {
            const l = opening.get(k); const fa = c.byId.get(l.a).floor; const fb = c.byId.get(l.b).floor;
            const shut = ['key', 'switch', 'plate', 'breakable'].includes(l.via);
            wallPiece(axis, pos, s + (CELL - OPEN_W) / 2 - 0.01, s + (CELL + OPEN_W) / 2 + 0.01, (shut ? fa : Math.max(fa, fb)) + MECH_SIZES.door[1]);
          }
        } else wallPiece(axis, pos, s - WALL_T / 2, s + CELL + WALL_T / 2);
      }
    }
  }

  // items, foes, checkpoints in each room: on free spots away from the lanes and the puzzles
  // the run's cards: the dungeon's own first, then the base's (the hook's only with the hook)
  const cardPool = [...(spec.cards || []), ...CARDS].filter((x) => !(x.move?.hookAir && !c.items.has('hook'))).map((x) => x.id);
  const SPOTS = [[-3.5, -3.5], [3.5, 3.5], [-3.5, 3.5], [3.5, -3.5], [-4.5, 0], [4.5, 0], [0, 4.5], [0, -4.5], [-2, -2], [2, 2], [-2, 2], [2, -2], [-4.6, -4.6], [4.6, 4.6], [-4.6, 4.6], [4.6, -4.6]];
  for (const r of c.rooms) {
    const G = geo.rooms[r.id];
    let free = SPOTS.map(([dx, dz]) => [G.c[0] + dx, G.c[2] + dz]).filter(([x, z]) => reserved.get(r.id).every(([rx, rz, rr]) => Math.hypot(x - rx, z - rz) > rr));
    // the player walks from the middle to what it takes, strikes or talks to: nothing solid goes on that line
    const keepOff = (p) => {
      const [ax, az] = [G.c[0], G.c[2]]; const [dx, dz] = [p[0] - ax, p[2] - az]; const l2 = dx * dx + dz * dz || 1;
      free = free.filter(([x, z]) => { const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); return Math.hypot(x - ax - dx * u, z - az - dz * u) > 1.3; });
    };
    const take = (what) => {
      if (!free.length) throw new Error(`dungeon ${spec.name || ''}: room ${r.id} has no room left for ${what}`);
      const [x, z] = free.shift(); return [x, r.floor, z];
    };
    let cp = 0; let np = 0; let ns = 0; let nc = 0; let nu = 0;
    const yawTo = (p) => Math.atan2(G.c[0] - p[0], G.c[2] - p[2]) * 180 / Math.PI; // facing the room's middle
    // what is walked to first (keys, switches, the hook, checkpoints), then people (talked to), then signs
    const order = { person: 1, sign: 2 };
    for (const it of [...r.items].sort((x, y) => (order[x.kind] || 0) - (order[y.kind] || 0))) {
      const p = take(it.kind);
      if (it.kind !== 'sign') keepOff(p);
      if (it.kind === 'checkpoint') { pieces.push({ kind: 'checkpoint', id: `${spec.id || 'dg'}-${r.id}-cp${cp++}`, at: P(p) }); continue; }
      if (it.kind === 'sign') { pieces.push({ kind: 'sign', id: `${spec.id || 'dg'}-${r.id}-sign${ns++}`, ...(it.name ? { name: it.name } : {}), at: P(p), yaw: yawTo(p), text: it.text }); continue; }
      if (it.kind === 'chest' || it.kind === 'pickup') {
        const id = `${spec.id || 'dg'}-${r.id}-${it.kind}${it.kind === 'chest' ? nc++ : nu++}`;
        const { kind, ...what } = it;
        geo.things.push({ id, kind, room: r.id, at: p });
        pieces.push(kind === 'chest' ? { kind, id, at: P(p), yaw: yawTo(p), ...what } : { kind, id, at: P(p), ...what });
        continue;
      }
      if (it.kind === 'person') {
        const pid = `${spec.id || 'dg'}-${r.id}-person${np++}`; const g = it.give;
        const gid = g ? (g.kind === 'hook' ? 'hook' : g.id) : null;
        if (g) geo.items[gid] = { ...g, id: gid, room: r.id, at: p, by: pid };
        pieces.push({
          kind: 'person', id: pid, name: it.name, at: P(p), yaw: yawTo(p), say: it.say, ...(it.then ? { then: it.then } : {}),
          ...(g ? { give: { item: gid, name: g.name || (g.kind === 'hook' ? '钩索' : '钥匙') } } : {}), ...(it.remember ? { remember: it.remember } : {}),
          ...(it.shop ? { shop: it.shop } : {}),
        });
        continue;
      }
      // (the hook is a key called hook: mods/hook.js)
      const id = it.kind === 'hook' ? 'hook' : it.id;
      geo.items[id] = { ...it, id, room: r.id, at: p };
      pieces.push({ kind: it.kind === 'hook' ? 'key' : it.kind, id, at: P(p), ...(it.name || it.kind === 'hook' ? { name: it.name || '钩索' } : {}) });
    }
    if (r.reward === 'card') {
      const p = take('an altar');
      pieces.push({
        kind: 'altar', id: `${spec.id || 'dg'}-${r.id}-altar`, at: P(p), yaw: yawTo(p), once: true, pool: cardPool,
        ...(foes && r.foes.length ? { when: { down: r.foes.map((_, k) => `${spec.id || 'dg'}-${r.id}-foe${k}`) } } : {}),
      });
    }
    if (foes) r.foes.forEach((type, k) => pieces.push({ kind: 'foe', type, id: `${spec.id || 'dg'}-${r.id}-foe${k}`, room: r.id, at: P(take(type)), yaw: 0, ...(spec.foeLoot?.[type] ? { loot: spec.foeLoot[type] } : {}) }));
    pieces.push({ kind: 'label', at: P([G.c[0], r.floor + 3.4, G.c[2]]), text: G.name });
    views[`${spec.id || 'dg'}-${r.id}`] = { at: P(G.c), yaw: 0, name: G.name };
  }
  const goalRoom = geo.rooms[spec.goal];
  // in a room with foes (a boss's), the goal waits for them to be down
  const goalFoes = foes ? c.byId.get(spec.goal).foes.map((_, k) => `${spec.id || 'dg'}-${spec.goal}-foe${k}`) : [];
  pieces.push({ kind: 'goal', id: `${spec.id || 'dg'}-goal`, at: P(goalRoom.c), ...(goalFoes.length ? { when: { down: goalFoes } } : {}) });
  const start = geo.rooms[spec.start];
  return {
    level: { name: spec.name || '地牢', spawn: P(start.c), spawnYaw: 0, killY: BASE - 20 + at[1], pieces, views, ...(spec.cards?.length ? { cards: spec.cards } : {}), ...(spec.items?.length ? { items: spec.items } : {}), ...(spec.loot?.length ? { loot: spec.loot } : {}) },
    geo,
  };
}

/**
 * A level spec with `include: [{ dungeon: <spec>, at }]` (the specs already loaded): the pieces merged
 * in, and one anchor per dungeon, at its start.
 */
export function withDungeons(spec, opts = {}) {
  if (!spec.include?.length) return spec;
  const out = { ...spec, pieces: [...(spec.pieces || [])], views: { ...(spec.views || {}) } };
  for (const inc of spec.include) {
    const d = inc.dungeon;
    const { level } = buildDungeon(d, { ...opts, at: inc.at || [0, 0, 0] });
    out.pieces.push(...level.pieces);
    if (level.cards) out.cards = [...(out.cards || []), ...level.cards];
    for (const it of level.items || []) if (!(out.items || []).some((x) => x.id === it.id)) out.items = [...(out.items || []), it];
    for (const t of level.loot || []) if (!(out.loot || []).some((x) => x.id === t.id)) out.loot = [...(out.loot || []), t];
    out.views[`${d.id || 'dg'}-${d.start}`] = { ...level.views[`${d.id || 'dg'}-${d.start}`], name: `地牢：${d.name || d.id}` };
  }
  delete out.include;
  return out;
}

/**
 * A level as the page and the tests load it: a dungeon spec (with rooms) is built; a level's included
 * dungeons, named, are loaded with load(name) and merged in.
 */
export async function resolveLevel(spec, load, opts = {}) {
  if (spec.rooms) return buildDungeon(spec, opts).level;
  if (!spec.include?.length) return spec;
  const include = await Promise.all(spec.include.map(async (i) => ({ ...i, dungeon: typeof i.dungeon === 'string' ? await load(i.dungeon) : i.dungeon })));
  return withDungeons({ ...spec, include }, opts);
}
