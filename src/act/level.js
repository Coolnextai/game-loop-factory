// A whitebox level: a short list of pieces (boxes, ramps, stairs, cylinders,
// water, moving platforms, labels) that the physics and the view both read.
// Pure data in, pure data out: no three.js, no Rapier, runs in Node.
//
// spec = {
//   name, spawn: [x, y, z], spawnYaw: degrees (0 faces +z, 90 faces +x),
//   give?: ['hook']   what the hero has from the start, without picking it up (the test field
//                     gives it the hook: mods/hook.js)
//   pieces: [
//     { kind: 'box',    at: [x, y, z], size: [sx, sy, sz], yaw?, tag?, color?, label?, nohook? }
//        nohook (box, cyl, ramp, stairs, and the mechanisms too): the hook does not hold on it
//        (mods/hook.js; drawn darker). Everything else holds it
//     { kind: 'ramp',   at, size: [width, height, length], yaw? }      rises toward local +z
//     { kind: 'stairs', at, steps, rise, run, width, landing?, yaw? }  rises toward local +z
//     { kind: 'cyl',    at, r, h, tag?, color? }
//     { kind: 'terrain', at, size: [sx, sz], features: [...] }   ground made of a height grid (terrain.js)
//   any piece with ground: true stands on the terrain: its at[1] is added to the ground height under it
//     { kind: 'water',  at, size: [sx, depth, sz], id?, tide? }        surface at at.y + depth
//        tide (a gameplay module, mods/tide.js): the surface moves between two heights
//        { low, high (surface heights), period?: s, hold?: share of the period at each end, phase?: 0..1 }
//        or, with by, it rises while every switch or plate named is on: { low, high, by: [ids], speed?: m/s }
//     { kind: 'mover',  at, size, path: [[dx, dy, dz], ...], period }  goes along the path and back
//     { kind: 'label',  at, text }
//     { kind: 'foe',    at, type: dummy|brute|skirmisher|archer|boss, yaw?, id?, room?, behave? }   (combat.js; room: a dungeon room, world.js;
//                       behave: what it does, a name or states, behave.js)
//   mechanisms (mechs.js), each with an id:
//     { kind: 'door',       id, at, size?: [w, h, d], yaw?, key?: keyId, by?: [switch/plate ids] }
//     { kind: 'key',        id, at, name? }          picked up by walking into it
//     { kind: 'switch',     id, at, yaw? }           a post: a blow turns it on (it stays on)
//     { kind: 'plate',      id, at, size?: [w, d] }  down while the hero or a crate stands on it
//     { kind: 'crate',      id, at, size?: [s, s, s] }   pushed by walking into it, along one axis
//     { kind: 'breakable',  id, at, size?, yaw?, hp?, bomb?, flag? }   a wall that blows break (a heavy one counts 2);
//                                 bomb: only powder breaks it (mods/tricks.js), flag: set when it is blown, so it stays gone
//     { kind: 'checkpoint', id, at, yaw? }           where the hero comes back after falling down
//     { kind: 'goal',       id, at, when?, lockedText? }  the end (when: a condition, rules.js, e.g. a boss down;
//                                                 lockedText: what it says while it does not hold)
//   spots that gameplay modules read (mods/), drawn by them:
//     { kind: 'ring', id?, at }   a ring hanging in the air at `at`: the hook holds on it and the hero
//                                 flies past it with the pull's speed (mods/hook.js)
//     { kind: 'person', id, name, at, yaw?, say: [lines], then?: [lines], give?: { item, name },
//       remember?: { on: 'type:id', say: [lines] } }   a person who talks (mods/people.js); its name
//                                 floats over its head. give: what it hands over at the end of the
//                                 first talk (a key the doors know, or the hook)
//     { kind: 'sign', id, name?, at, yaw?, size?, text }   a stele, a note: read by walking up to it
//       (a person with shop: { stock: [{ item, n }], buy?, sell? } is a merchant: mods/people.js)
//     { kind: 'pickup' | 'chest' | 'board' | 'gate', ... }   things the world's state reads (mods/things.js)
//     { kind: 'cask', id, at, name?, guards: [foe ids], item? }   the guards' drink: a sleeping draught in it (mods/tricks.js)
//   ],
//   items: [item definitions] (items.js), for the bag; loot: [loot tables] (loot.js), seed: what they roll with;
//   quests: [bounties] (quests.js), taken at a board or from a person
//   (a foe may have loot: a table, rolled where it falls: mods/things.js)
//   views: { id: { at: [x, y, z], yaw, pitch?, dist?, camYaw? } }       anchors: teleport and look
//   weather?: 'storm'   the storm (样板关 SP.17): dark, rain, lightning; the foes see less except in a flash
//   storm?: { ... }     what the storm does here (mods/storm.js: flashes, a rolling deck, waves)
//   waves?: { at: [x, z], r?, gap?, flag?, gold?, name?, phase?, table? }   (table: spawns.js — each wave's budget,
//     kinds and spawn points (pieces of kind 'spawner'), its foes made asleep at them; else the foes placed with wave: n)   hold a place (样板关 SP.19): the foes with
//     wave: n come one wave after another once the hero is within r of at; the last one down sets flag, pays gold
//   title?: what the place is called on screen (a one-sentence edit renames it; name stays its id for saves and the guide)
//   theme?: { name?, colors?: { sand, grass, rock, low, path, stone }, sky?, fog?, weather?: 'snow' }   a look:
//     the ground's colours, the daylight and fog, snow falling (a one-sentence edit's world layer)
//   (a foe with catch: an item id is a creature to catch, mods/catch.js: it runs, is never killed but stunned)
//   harder?: { hp, dmg, notice, more, carry, keep, swap: [{ at, from, to }] }   the next round (world.js HARDER): the
//     harder sea after a restart (样板关 SP.17), a gameplay's next run (plays.js after, SB.5: the next night). Each round
//     (meta stats.cycle) the foes have hp and dmg that much more (shares), see notice more, each wave of a table has a
//     share `more` of its budget more; from round `at` on, a foe of kind `from` is one of kind `to` (new mixes); keep:
//     relics taken into the next round; carry: the share of the gold left taken into it
// }
// `at` is the center of a piece's bottom face; yaw is in degrees around +y.

import { checkWilds, onDay, vanguard } from './wilds.js';
import { fieldHeading } from './field-config.js';
import { makeTerrain, meshOf } from './terrain.js';
import { KIT, expandKit } from './kit.js';
import { isProp, propParts } from './props.js';
import { test as holds } from './rules.js';
import { ARMY, bodiesOf, checkBodies } from './bodies.js';
import { checkField } from './field.js';
import { checkLine } from './mods/line.js';
import { checkPets } from './crew.js';
import { checkGrow, treeBuilds, boughtNodes } from './mods/grow.js';
import { checkHomes } from './mods/homes.js';
import { compileInvention } from './invention.js';
import { checkRack } from './rack.js';
import { checkBehave } from './behave.js';
import { checkReactions } from './react.js';
import { checkModes } from './modes.js';
import { checkTable, fillTable, threatOf } from './spawns.js';
import { checkChains } from './chains.js';
import { checkPlaysOf, checkProgression } from './plays.js';

import { DEG } from './angles.js';
export { DEG };

/** The mechanisms' default sizes ([w, h, d]; a plate [w, d]; null: no size). */
export const MECH_SIZES = {
  door: [4, 5, 0.4], key: null, switch: null, plate: [1.6, 1.6], crate: [1.2, 1.2, 1.2],
  breakable: [4, 5, 0.4], checkpoint: null, goal: null,
};

// Older island plans do not specify a roaming radius. Sample the built
// shoreline once per wild spawn. Stay well inside the dry ground so a
// fleeing animal can turn and still has room for stagger or knockback.
// Never rewrite a saved species or override an explicit habitat limit.
function islandRange(level,at) {
  const [x,y,z]=at;
  const over=(w,u,v)=>u>=w.min[0] && u<=w.max[0] && v>=w.min[2] && v<=w.max[2];
  const water=level.waters.find(w=>over(w,x,z) && y>w.max[1]);
  if(!water)return;
  for(let r=2;r<=16;r++)for(let i=0;i<8;i++){
    const u=x+Math.cos(i*Math.PI/4)*r, v=z+Math.sin(i*Math.PI/4)*r;
    if(!over(water,u,v))continue;
    const ground=level.groundAt(u,v);
    if(ground!=null && ground<water.max[1])return Math.max(1.5,r*.5);
  }
}

/** The kinds of spot the gameplay modules read. */
export const SPOT_KINDS = new Set(['ring', 'person', 'sign', 'altar', 'pickup', 'chest', 'board', 'gate', 'boat', 'invest', 'cask', 'post', 'spawner']);

function rotY([x, y, z], yaw) {
  const c = Math.cos(yaw); const s = Math.sin(yaw);
  return [x * c + z * s, y, -x * s + z * c];
}
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/**
 * Turns a level spec into solids, water volumes, movers and labels. meta: the kept state (world.js) that
 * a piece's show condition reads (rules.js; a smithy there once it is paid for); phase: 'day' or 'night'
 * (a piece with phase is there only then). Kit pieces (kit.js: houses, towers, walls...) become plain ones.
 */
export function buildLevel(spec, { meta = null, phase = null, terrains = null } = {}) {
  const out = {
    name: spec.name || 'level', title: spec.title || null, spawn: spec.spawn || [0, 0, 0], spawnYaw: (spec.spawnYaw || 0) * DEG,
    solids: [], waters: [], movers: [], objects: [], labels: [], foes: [], mechs: [], spots: [], views: {}, killY: spec.killY ?? -30,
    give: [...(spec.give || [])], keep: !!spec.keep, // keep: the level keeps its world (样板关 SP.4: mods/things.js, shop.js)
    gives: [], // what people hand over: { item, name, by } (a door may want one of these as its key)
    cards: [...(spec.cards || [])], // the level's own cards, beside the base's (mods/cards.js)
    items: [...(spec.items || [])], // the level's item definitions (items.js), for the world's bag
    loot: [...(spec.loot || [])], quests: [...(spec.quests || [])], seed: spec.seed ?? 1, // its loot tables (loot.js) and the seed they roll with
    foeKinds: { ...(spec.foeKinds || {}) }, // the level's own kinds of foe: { name: { base, ...what differs, look? } } (combat.js foeKind)
    weather: spec.weather || null, storm: spec.storm || null, // the storm (样板关 SP.17: mods/storm.js)
    cycle: meta?.stats?.cycle || 0, harder: spec.harder || null, // which round of the sea this is, and what each round adds
    modes: spec.modes || null, // the ways of playing it keeps out, the one it starts in (modes.js, SB.2): { off?, start?, assist? }
    plays: spec.plays || null, // the gameplays it is (plays.js, SB.5): [id], e.g. ['td']: what it is won and lost by, its modes by phase
    actionSets: spec.actionSets ?? null, // named moves independent of equipment
    strikes: spec.strikes ?? null, // by weapon id: an action set name, or patches by move id
    invention: spec.invention || null,
    creation: spec.creation || null, responses: spec.responses || null,
    field: spec.field || null,
    react: spec.react || null, // the game's own reactions over the table's (react.js, SB.1): [{ on, has, does, far? }]
    grow: spec.grow || null, // getting stronger in a run: the hero's levels, boons, combos and streaks (mods/grow.js, SB.5b)
    chains: spec.chains || null, // the chains the hero knows from the start (chains.js): true or a list
    joins: !!spec.joins, // a turn at its hottest brings the companion in (chains.js TURN.join)
    turns: !!spec.turns, // the guard button in a string turns the blow into its finisher (chains.js TURN)
    pets: spec.pets || null,
    wardrobe: !!spec.wardrobe, // the hero's clothes are picked in the bag (attire.js)
    folk: !!spec.folk, // its people each have a build of their own (folk.js)
    rack: spec.rack || null, // clothes stands: [{ set, at, yaw }] (rack.js)
    homes: spec.homes || null, // houses to mend and who comes to live in them (mods/homes.js)
    // a line to hold: a kept thing, the ways to it, what can be put (mods/line.js); what can be put with the tree's nodes
    // bought between runs laid on (mods/grow.js treeBuilds, SB.5b T4)
    line: spec.line ? (spec.grow?.tree && meta?.stats?.tree?.length ? { ...spec.line, builds: treeBuilds(spec.line.builds, boughtNodes(spec.grow, meta.stats)) } : spec.line) : null,
    waves: spec.waves && meta?.stats?.prepare && spec.plays?.includes('td')
      ? { ...spec.waves, manual: true } : spec.waves || null, theme: spec.theme || null, // holding a place against waves (mods/waves.js); a look (view.js: colours, snow)
    sense: spec.sense || null, // how its guards see and hear (sense.js)
    bodies: spec.bodies || null, looks: spec.looks || null, // a game's own clips per body and looks (bodies.js, looks.js: SU.7)
    tune: spec.tune || null, // a game's own numbers for its modules: { modId: { key: value } } over their defaults (config.js, mods/index.js)
    stage: spec.stage ? { part: spec.stage.part, kind: spec.stage.kind } : null, // a part's stage (stage.js)
    lit: !!spec.lit, // lit enough at night to see (a stage, stage.js: view.js)
    move: spec.move || null, // the hero's own movement numbers over the base's (controller.js MOVE)
    ui: spec.ui || null, // the screen's own settings (ui.js uiOf: the test field shows the debug numbers, the key list, the places)
  };
  // a game's own bodies (bodies.js, SG.1: one made of parts) are checked, and every kind's body is one there is
  if (spec.bodies) {
    const bad = checkBodies(Object.fromEntries(Object.entries(bodiesOf(spec.bodies)).filter(([id]) => spec.bodies[id])));
    if (bad.length) throw new Error(`身体：${bad.join('；')}`);
  }
  const bodyIds = bodiesOf(spec.bodies);
  for (const [k, v] of Object.entries(out.foeKinds)) if (v.body && !bodyIds[v.body]) throw new Error(`${v.name || k}：没有叫 ${v.body} 的身体`);
  { const bad = checkModes(spec.modes); if (bad.length) throw new Error(`操作模式：${bad.join('；')}`); }
  { const bad = [...checkPlaysOf(spec.plays || []), ...checkProgression(spec)]; if (bad.length) throw new Error(`玩法：${bad.join('；')}`); }
  for (const [k, v] of Object.entries(out.foeKinds)) if (v.uniform && !ARMY.includes(v.uniform)) throw new Error(`${v.name || k}：没有叫 ${v.uniform} 的盔甲`);
  { const bad = checkReactions(spec.react || [], out.foeKinds); if (bad.length) throw new Error(`性质和反应：${bad.join('；')}`); }
  // what the foes do (behave.js): a kind's behaviour, a placed one's
  for (const [k, v] of Object.entries(out.foeKinds)) if (v.behave != null) { const bad = checkBehave(v.behave, `${v.name || k}的行为`); if (bad.length) throw new Error(bad.join('；')); }
  for (const p of spec.pieces || []) if (p.kind === 'foe' && p.behave != null) { const bad = checkBehave(p.behave, `${p.id || p.type}的行为`); if (bad.length) throw new Error(bad.join('；')); }
  if (spec.grow) { const bad = checkGrow(spec.grow, spec.items || []); if (bad.length) throw new Error(`越打越强：${bad.join('；')}`); }
  { const bad = checkChains(spec.chains); if (bad.length) throw new Error(bad.join('；')); }
  { const bad = checkPets(spec); if (bad.length) throw new Error(`伙伴：${bad.join('；')}`); }
  if (spec.homes) { const bad = checkHomes(spec); if (bad.length) throw new Error(`住家：${bad.join('；')}`); }
  if (spec.rack) { const bad = checkRack(spec.rack); if (bad.length) throw new Error(bad.join('；')); }
  if (spec.invention) {
    if (spec.plays?.length) throw Error('自创规则有自己的结局，不能同时套用玩法卡');
    compileInvention(spec.invention);
  }
  if (spec.field) checkField(spec.field,spec.items,spec.pieces);
  if (spec.line) { const bad = checkLine(spec.line, (spec.pieces || []).filter((p) => p.kind === 'post'),spec.items || []); if (bad.length) throw new Error(`守线：${bad.join('；')}`); }
  // the harder sea: from its round on, a kind of foe is another
  const swaps = (out.harder?.swap || []).filter((w) => out.cycle >= (w.at ?? 1));
  const swapType = (t) => swaps.reduce((k, w) => (w.from === k ? w.to : k), t);
  // the terrain first: the pieces standing on it need its heights
  out.terrains = terrains || (spec.pieces || []).filter((p) => p.kind === 'terrain').map(makeTerrain);
  // Land with slopes to walk up has no cliffs to stop anyone at its edge (controller.js stops them).
  const land = (spec.pieces || []).find((p) => p.kind === 'terrain' && p.repose);
  if (land) {
    const [x, , z] = land.at || [0, 0, 0], [w, d] = land.size, rim = land.rim ?? 5;
    out.bounds = [x - w / 2 + rim, x + w / 2 - rim, z - d / 2 + rim, z + d / 2 - rim];
  }
  out.groundAt = (x, z) => groundAt(out, x, z);
  out.phase = phase || spec.phase || 'day';
  const chapter=out.waves?.watch?.chapters?.[out.cycle];
  const opening=out.cycle===0 && out.waves?.watch?.clock?.opening;
  const table=opening?.table ?? chapter?.table;
  if (table?.length) out.waves={...out.waves, table};
  if (out.waves?.phase && out.waves.phase !== out.phase) out.waves = null; // waves held only at their hour
  out.lamps = []; out.rooms = []; out.props = []; out.ghosts = []; // props: the things standing there (props.js); ghosts: volumes drawn, walked through
  // The day's places (wilds.js): what is there today, by the calendar where there is one.
  const today = out.today = meta?.stats?.calendar ?? out.cycle;
  if (spec.wilds) {
    const bad = checkWilds(spec.wilds, spec.pieces, (out.line?.lanes || []).map((l) => l.id));
    if (bad.length) throw new Error(`野外去处：${bad.join('；')}`);
    out.wilds = { ...spec.wilds, sites: spec.wilds.sites.filter((s) => onDay(s, out.cycle, today)) };
  }
  const away = (p) => p.site != null && out.wilds && !out.wilds.sites.some((s) => s.id === p.site);
  // One of a kind already lives at the camp: another of them is about today, itself and not that one (pets.home).
  const again = (p) => p.pet && spec.pets?.home && (meta?.crew?.roster || []).some((r) => r.id === p.id && r.day !== today) ? { ...p, id: `${p.id}-${today}` } : p;
  const here = (p) => (!p.phase || p.phase === out.phase) && onDay(p, out.cycle, today) && !away(p) && (!p.show || holds(p.show, { state: meta || { flags: {}, wallet: { gold: 0 }, bag: [], quests: {}, stats: {} } }));
  const flat = [];
  for (const piece of spec.pieces || []) {
    const p = again(piece);
    if (!here(p)) continue;
    if (isProp(p.kind)) {
      const k = propParts(p, out.groundAt);
      flat.push(...k.pieces.filter(here)); out.lamps.push(...k.lamps.filter(here)); out.props.push(k.prop);
      continue;
    }
    if (!KIT.has(p.kind)) { flat.push(p); continue; }
    const k = expandKit(p, out.groundAt);
    flat.push(...k.pieces.filter(here));
    out.lamps.push(...k.lamps.filter(here));
    out.rooms.push(...k.rooms.filter(here));
  }
  const onGround = (p) => (p.ground && p.at ? { ...p, at: [p.at[0], p.at[1] + (out.groundAt(p.at[0], p.at[2]) ?? 0), p.at[2]] } : p);
  // a wave table (spawns.js, SB.4): its foes made now, asleep at the spawn points, woken wave by wave (mods/waves.js)
  if (out.waves?.table) {
    // fillTable copies the height offset and ground flag to the whole row. Each
    // body gets the ground at its own feet once, in the same pass as the mouth.
    const spawners = flat.filter((p) => p.kind === 'spawner');
    const kindOf = (id) => out.foeKinds[id] || null;
    const bad = checkTable(out.waves.table, spawners, { kindOf });
    if (bad.length) throw new Error(`波次表：${bad.join('；')}`);
    // a later round brings more of each wave (harder.more)
    const more = 1 + (out.harder?.more || 0) * Math.min(out.cycle,out.harder?.cap ?? Infinity);
    const pool=fillTable(out.waves.table, spawners, kindOf, out.seed, { more, draws: out.waves.draws });
    // A column replaces equal-cost slots in entrance order. Keep wave,
    // spawn, reward identity and deterministic draws for the other waves.
    const columns=opening?.columns ?? out.line?.squad?.columns;
    if(columns) {
      for(const [lane,orders] of Object.entries(columns)){
        if(!out.line.lanes.some(l=>l.id===lane) || !Array.isArray(orders))
          throw new Error('编队没有对应的路线或波次 '+lane);
        for(const ranks of orders) {
          if(!Array.isArray(ranks))throw new Error(lane+'：编队需要兵种列表');
          for(const id of ranks) {
            const rank=kindOf(id)?.rank;
            if(!rank || (rank==='battery' && !out.line.squad.battery) || (rank==='mortar' && !out.line.squad.mortar) || (rank==='rider' && !out.line.squad.charge))
              throw new Error(lane+'：编队兵种或战术缺失 '+id);
          }
        }
      }
      const counts=new Map();
      for(const f of pool) {
        if(f.boss)continue;
        const roles=columns[f.lane]?.[f.wave-1];
        if(!roles?.length)continue;
        const key=f.wave+'/'+f.from, n=counts.get(key) || 0;
        const id=roles[n%roles.length];
        if(threatOf(kindOf(id))!==threatOf(kindOf(f.type)))
          throw new Error(f.lane+'：编队兵种缺失或开销不一致 '+id);
        counts.set(key,n+1);
        f.type=id;
      }
    }
    // Only actual troops receive training. Never change the species table,
    // a wild encounter, another chapter, or an adjacent replay.
    if(opening?.drill) {
      const {hp=0,brace,dmgMul=1}=opening.drill;
      if(!Number.isFinite(hp) || !Number.isFinite(dmgMul) || dmgMul<=0 ||
         (brace!=null && !(Number.isFinite(brace) && brace>0)))
        throw new Error('首夜新兵需要有效的生命调整、伤害倍率和盾牌耐久');
      for(const f of pool)if(!f.boss && kindOf(f.type)?.rank) {
        if(kindOf(f.type).hp+hp<=0)throw new Error('首夜新兵的生命应大于零');
        f.drill={hp,brace,dmgMul};
      }
    }
    if(out.harder?.drills)for(const f of pool) {
      for(const d of out.harder.drills)if(out.cycle>=d.at && d.types.includes(f.type)){
        const boost=f.drill ??= {};
        for(const k of ['hp','poise','gnaw'])if(d[k])boost[k]=(boost[k]||0)+d[k];
      }
    }
    flat.push(...pool);
    // Some of them wait by the road by day (mods/wilds.js).
    if (out.wilds?.front && out.line) {
      const ahead = vanguard(out.wilds.front, pool, out.line.lanes);
      out.wilds = { ...out.wilds, sites: [...out.wilds.sites, ...ahead.sites] };
      flat.push(...ahead.pieces);
    }
  }
  if (out.line) {
    const routes = new Set(out.line.lanes.map((l) => l.id));
    for (const p of flat) {
      const feeds = p.kind === 'spawner' && out.waves?.table?.some((w) => !w.from?.length || w.from.includes(p.id));
      const walks = p.kind === 'foe' && (p.lane || (p.wave && out.waves));
      if ((feeds || walks) && !routes.has(p.lane)) {
        throw new Error(`${p.from || p.id}：走不到守点，${p.lane ? '没有路线 ' + p.lane : '缺少路线 lane'}`);
      }
    }
  }
  // at night the hero starts where the night's way in is (样板关 SP.9: a raid starts at the boat)
  if (out.phase === 'night' && spec.night?.spawn) { out.spawn = [...spec.night.spawn]; out.spawnYaw = (spec.night.spawnYaw || 0) * DEG; }
  out.night = spec.night || null;
  if (spec.spawnGround) out.spawn = [out.spawn[0], out.spawn[1] + (out.groundAt(out.spawn[0], out.spawn[2]) ?? 0), out.spawn[2]];
  let n = 0;
  let nohook = false; let marks = {}; let ghost = false; // the piece being read
  // marks (props.js): fn (what it means in play: its colour), surface (a floor's sound), prop (the thing it is part of), sway
  const solid = (s) => { (ghost ? out.ghosts : out.solids).push({ tag: 'solid', yaw: 0, ...s, ...marks, id: s.id || `p${n++}`, ...(nohook ? { nohook: true } : {}) }); };

  for (const p0 of flat) {
    const p = onGround(p0);
    nohook = !!p.nohook; ghost = p.collide === false && (p.kind === 'box' || p.kind === 'cyl');
    marks = Object.fromEntries(['fn', 'surface', 'prop', 'sway'].filter((k) => p[k] != null).map((k) => [k, p[k]]));
    const yaw = (p.yaw || 0) * DEG;
    const at = p.at || [0, 0, 0];
    if (p.kind === 'object') {
      out.objects.push(p);
    } else if (p.kind === 'box') {
      const [sx, sy, sz] = p.size;
      solid({ id: p.id, shape: 'box', at, half: [sx / 2, sy / 2, sz / 2], yaw, tag: p.tag || 'solid', color: p.color });
    } else if (p.kind === 'terrain') {
      const t = out.terrains.find((x) => x.id === (p.id || 'terrain'));
      solid({ id: t.id, shape: 'mesh', at: [0, 0, 0], terrain: t, ...meshOf(t), tag: p.tag || 'ground' });
    } else if (p.kind === 'cyl') {
      solid({ id: p.id, shape: 'cyl', at, r: p.r, h: p.h, tag: p.tag || 'solid', color: p.color });
    } else if (p.kind === 'ramp') {
      const [w, h, l] = p.size;
      // a wedge: flat bottom, slope rising from local z = -l/2 (height 0) to z = +l/2 (height h)
      const points = [
        [-w / 2, 0, -l / 2], [w / 2, 0, -l / 2], [-w / 2, 0, l / 2], [w / 2, 0, l / 2],
        [-w / 2, h, l / 2], [w / 2, h, l / 2],
      ];
      solid({ id: p.id, shape: 'wedge', at, points, size: [w, h, l], yaw, tag: p.tag || 'solid', color: p.color });
    } else if (p.kind === 'stairs') {
      const { steps = 4, rise = 0.2, run = 0.4, width = 2, landing = 0 } = p;
      // solid steps: step i spans from the ground to (i + 1) * rise
      for (let i = 0; i < steps; i++) {
        const top = (i + 1) * rise;
        const len = i === steps - 1 ? run + landing : run;
        const local = [0, 0, i * run + len / 2];
        solid({ shape: 'box', at: add(at, rotY(local, yaw)), half: [width / 2, top / 2, len / 2], yaw, tag: p.tag || 'solid', color: p.color });
      }
    } else if (p.kind === 'water') {
      const [sx, depth, sz] = p.size;
      // max[1] is the surface; a tide moves it (mods/tide.js), the physics and the view read it as it is
      out.waters.push({ id: p.id || `w${out.waters.length}`, min: [at[0] - sx / 2, at[1], at[2] - sz / 2], max: [at[0] + sx / 2, at[1] + depth, at[2] + sz / 2], tide: p.tide || null });
    } else if (p.kind === 'mover') {
      const [sx, sy, sz] = p.size;
      const pts = [[0, 0, 0], ...(p.path || [])];
      out.movers.push({ id: p.id || `m${out.movers.length}`, at, half: [sx / 2, sy / 2, sz / 2], points: pts, period: p.period || 6, tag: 'mover', color: p.color });
    } else if (p.kind === 'foe') {
      // patrol: [[x, z]...] walked round while unaware; wake: asleep (not there) until a boss's phase
      // wakes it (combat.js); watch: on guard (stealth: sight cones, suspicion, alarms), at night by default
      out.foes.push({ id: p.id, type: p.pet ? p.type : swapType(p.type), at, yaw, ...(p.pet ? { pet: true, resting: !!p.resting,
        wild: { ...(p.wildSpeed != null ? { speed: p.wildSpeed } : {}),
          ...(p.notice != null ? { notice: p.notice, flee: p.notice } : {}), ...(p.dazed != null ? { dazed: p.dazed } : {}),
          ...(p.wakeHpPct != null ? { wakeHpPct: p.wakeHpPct } : {}) },
      } : {}), ...(p.room ? { room: p.room } : {}), ...(p.loot || spec.foeLoot?.[p.type] ? { loot: p.loot || spec.foeLoot[p.type] } : {}),
        ...(p.site ? { site: p.site } : {}), ...(p.stands ? { stands: p.stands } : {}), ...(p.front ? { front: true } : {}), ...(p.worth != null ? { worth: p.worth } : {}), ...(!p.wave && p.drill ? { drill: p.drill } : {}),
        ...(p.patrol ? { patrol: p.patrol } : {}), ...(p.wake || p.wave ? { wake: p.wake || `wave-${p.wave}` } : {}), ...(p.watch != null ? { watch: p.watch } : {}),
        ...(p.wave ? { wave: p.wave, ...(p.drill?{drill:p.drill}:{}) } : {}), ...(p.boss ? { boss: true } : {}), ...(p.from ? { from: p.from } : {}), ...(p.catch ? { catch: p.catch } : {}), ...(p.lane ? { lane: p.lane } : {}), ...(p.behave ? { behave: p.behave } : {}) }); // lane: the way it walks (mods/line.js) // wave: comes in that wave (mods/waves.js); catch: caught into the bag as that item (mods/catch.js)
    } else if (p.kind === 'label') {
      out.labels.push({ at, text: p.text });
    } else if (SPOT_KINDS.has(p.kind)) {
      const s = { ...p, id: p.id || `${p.kind}${out.spots.length}`, at, yaw };
      out.spots.push(s);
      if (p.kind === 'person') {
        if (!p.name || !p.say?.length) throw new Error(`person ${s.id}: needs a name and something to say`);
        if (!p.routine) out.labels.push({ at: [at[0], at[1] + 2.25, at[2]], text: p.name, ...(p.attire ? {resident:s.id} : {}), ...(p.attire && spec.folk ? {attire:p.attire} : {}) }); // one on its rounds carries its own (modview.js)
        if (p.give) out.gives.push({ item: p.give.item, name: p.give.name || p.give.item, by: s.id });
      }
      if (p.kind === 'sign' && !p.text) throw new Error(`sign ${s.id}: needs a text`);
      if (p.kind === 'altar') out.labels.push({ at: [at[0], at[1] + 1.9, at[2]], text: p.name || '选卡台' });
      if (p.kind === 'board') out.labels.push({ at: [at[0], at[1] + 2.7, at[2]], text: p.name || '悬赏板' });
      if (p.kind === 'invest') out.labels.push({ at: [at[0], at[1] + 2.2, at[2]], text: meta?.flags?.[p.flag] ? p.name : `${p.name}（${p.cost} 金）` });
      if (p.kind === 'spawner' && !p.id) throw new Error('刷怪点（spawner）要有 id');
      if (p.kind === 'post') out.labels.push({ post: p.id, at: [at[0], at[1] + 1.1, at[2]], text: p.name || '布防位' });
      if (p.kind === 'boat') out.labels.push({ at: [at[0], at[1] + 2.6, at[2]], text: p.name || '出发点' });
      if (p.kind === 'gate') out.labels.push({ at: [at[0], at[1] + 4.1, at[2]], text: p.name || `通往${p.to}` });
    } else if (MECH_SIZES[p.kind] !== undefined) {
      if (!p.id) throw new Error(`a ${p.kind} needs an id`);
      if (out.mechs.some((m) => m.id === p.id)) throw new Error(`two mechanisms are called ${p.id}`);
      out.mechs.push({ ...p, at, yaw, size: p.size || MECH_SIZES[p.kind] });
    } else {
      throw new Error(`unknown piece kind: ${p.kind}`);
    }
    if (p.label && p.kind !== 'label') {
      const top = p.size ? p.size[1] : p.h || (p.steps || 0) * (p.rise || 0);
      out.labels.push({ at: [at[0], at[1] + top + 0.7, at[2]], text: p.label });
    }
  }
  if(out.waters.length)for(const f of out.foes){
    if(!f.pet || out.foeKinds[f.type]?.rangeHome!=null)continue;
    const range=islandRange(out,f.at);
    if(range)f.wild.rangeHome=range;
  }
  // A patch belongs to the day. The same harvest has a stable id and
  // position on reload, even if the player has already gathered it.
  for(const p of out.spots)if(p.kind==='pickup' && p.patch>0){
    const [x,y,z]=p.at;
    const phase=[...p.id].reduce((h,c)=>(h*31+c.charCodeAt(0))%997,0);
    const day=meta?.stats?.calendar ?? out.cycle;
    for(let j=0;j<14;j++){
      const a=(phase+day+j*7)*2.399963, d=p.patch*(.55+((phase+day+j)%6)*.09);
      const X=x+Math.cos(a)*d,Z=z+Math.sin(a)*d,Y=out.groundAt(X,Z);
      if(Y==null || Math.abs(Y-y)>1.9 || [[1,0],[-1,0],[0,1],[0,-1]].some(([u,v])=>
        !(Math.abs((out.groundAt(X+u,Z+v)??Infinity)-Y)<.64)))continue;
      if(out.waters.some(w=>X>=w.min[0] && X<=w.max[0] && Z>=w.min[2] && Z<=w.max[2] && Y<w.max[1]))continue;
      if(out.solids.some(s=>s.shape!=='mesh' && Math.hypot(X-s.at[0],Z-s.at[2]) <
        1.1+(s.half?Math.hypot(s.half[0],s.half[2]):s.r || 0)))continue;
      p.at=[X,Y,Z];break;
    }
  }
  for (const [id, v0] of Object.entries(spec.views || {})) {
    const v = onGround(v0);
    out.views[id] = { at: v.at, yaw: (v.yaw || 0) * DEG, pitch: v.pitch != null ? v.pitch * DEG : null, dist: v.dist ?? null, camYaw: v.camYaw != null ? v.camYaw * DEG : null, name: v.name || id };
  }
  if (spec.spawnGround && spec.views?.start?.ground) {
    const yaw = fieldHeading(out);
    if (yaw != null) out.spawnYaw = out.views.start.yaw = yaw;
  }
  return out;
}

/** Where a mover's bottom-center is at time t (seconds): along its points and back, easing at the ends. */
export function moverAt(m, t) {
  const pts = m.points;
  if (pts.length < 2) return add(m.at, pts[0] || [0, 0, 0]);
  const legs = []; let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
    legs.push(d); total += d;
  }
  // 0..1..0 over one period, with a short rest at each end
  const ph = ((t / m.period) % 1 + 1) % 1;
  const tri = ph < 0.5 ? ph * 2 : 2 - ph * 2;
  const rest = 0.12;
  const u = Math.min(1, Math.max(0, (tri - rest / 2) / (1 - rest)));
  const e = u * u * (3 - 2 * u);
  let along = e * total;
  for (let i = 0; i < legs.length; i++) {
    if (along <= legs[i] || i === legs.length - 1) {
      const k = legs[i] ? Math.min(1, along / legs[i]) : 0;
      const a = pts[i]; const b = pts[i + 1];
      return add(m.at, [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]);
    }
    along -= legs[i];
  }
  return add(m.at, pts[pts.length - 1]);
}

/** The water surface above p, or null: p is inside a water volume's footprint and below its surface. */
export function waterAt(level, p) {
  for (const w of level.waters) {
    if (p[0] >= w.min[0] && p[0] <= w.max[0] && p[2] >= w.min[2] && p[2] <= w.max[2] && p[1] < w.max[1] && p[1] > w.min[1] - 0.5) return w.max[1];
  }
  return null;
}

/** The terrain's height at (x, z) (the highest, where terrains overlap), or null off every terrain. */
export function groundAt(level, x, z) {
  let best = null;
  for (const t of level.terrains || []) {
    if (x < t.x0 || z < t.z0 || x > t.x0 + (t.nx - 1) * t.cell || z > t.z0 + (t.nz - 1) * t.cell) continue;
    const y = t.heightAt(x, z);
    if (best == null || y > best) best = y;
  }
  return best;
}

// Share the same clearance against actual building footprints and water
// between an isolated placement and a whole incoming lane.
// Placement checks tolerate low trim. A continuous walking route can
// request stricter clearance for props that stop a ground-level stride.
export function groundBlocked(level, x, z, minObstacleHeight = 0.4, clearance = null) {
  // Placement treats the full footprint as occupied. When checking an
  // indoor walk only solids intersecting the character can block the way.
  const pad = clearance?.radius ?? .8;
  const gy = (x, z) => level.groundAt?.(x, z) ?? 0;
  for (const s of level.solids) {
    if (clearance && s.at[1] >= clearance.top) continue;
    if (s.shape === 'box') {
      const c = Math.cos(-(s.yaw || 0)); const sn = Math.sin(-(s.yaw || 0));
      const dx = x - s.at[0]; const dz = z - s.at[2];
      const lx = dx * c + dz * sn; const lz = -dx * sn + dz * c;
      if (Math.abs(lx) < s.half[0] + pad && Math.abs(lz) < s.half[2] + pad && s.at[1] + s.half[1] * 2 > gy(x, z) + minObstacleHeight) return true;
    } else if (s.shape === 'cyl' && Math.hypot(x - s.at[0], z - s.at[2]) < s.r + pad) return true;
  }
  for (const w of level.waters) if (x > w.min[0] && x < w.max[0] && z > w.min[2] && z < w.max[2] && w.max[1] > gy(x, z)) return true;
  return false;
}

// a free spot near a place: not inside a building, not under water, about level with the place
export function spotsNear(spec, phase, at, n, [r0, r1] = [2.5, 6]) {
  let level;
  try { level = buildLevel(spec, { phase }); } catch { return []; }
  const gy = (x, z) => level.groundAt?.(x, z) ?? 0;
  const y0 = gy(at[0], at[2]);
  const blocked = (x, z) => groundBlocked(level, x, z) || Math.abs(gy(x, z) - y0) > 1.2 || gy(x, z) < -0.3;
  const out = [];
  for (let r = r0; r <= r1 && out.length < n; r += 1.5) {
    for (let i = 0; i < 12 && out.length < n; i++) {
      const a = (i / 12) * Math.PI * 2 + r;
      const x = at[0] + Math.cos(a) * r; const z = at[2] + Math.sin(a) * r;
      if (!blocked(x, z) && out.every((p) => Math.hypot(p[0] - x, p[2] - z) > 1.6)) out.push([+x.toFixed(2), 0, +z.toFixed(2)]);
    }
  }
  return out;
}

// What of a place a game can set (the studio, SU.12; config.js): how many foes of each kind stand there, at
// every hour or at one. More are put on free ground by those of their kind there (or by any foe there); fewer:
// the last ones put go. The waves of a hold and the creatures to catch are their modules', not here.
const plain = (p) => p.kind === 'foe' && !p.wave && !p.catch && !p.pet;
export const CONFIG = {
  id: 'place', name: '各地的敌人', about: '每个地方（白天、夜里各算一处，一直都在的算一处）每种敌人有几个。加的放在同种敌人旁边的空地上，改成 0 就没有了；也能加一种这里还没有的。',
  store: { places: true },
  fields: [{
    k: 'foes', name: '敌人', type: 'counts', of: 'foe', min: 0, max: 30, about: '这处每种敌人几个；加的站在同种敌人旁边的空地上，0 是拿掉', addIf: (k) => !k.critter,
    if: (e) => e.spec.pieces.some((p) => plain(p) && (p.phase || null) === e.phase),
    get: (e) => { const n = {}; for (const p of e.spec.pieces || []) if (plain(p) && (p.phase || null) === e.phase) n[p.type] = (n[p.type] || 0) + 1; return n; },
    set: (e, v, ctx, type) => {
      const spec = e.spec; const here = (p) => plain(p) && p.type === type && (p.phase || null) === e.phase;
      const now = spec.pieces.filter(here);
      if (v < now.length) { const gone = new Set(now.slice(v).map((p) => p.id)); spec.pieces = spec.pieces.filter((p) => !gone.has(p.id)); return undefined; }
      const by = now[0] || spec.pieces.find((p) => plain(p) && (p.phase || null) === e.phase);
      if (!by) return { why: `${e.name}没有敌人，不知道放在哪` };
      const want = v - now.length;
      const spots = spotsNear(spec, e.phase || spec.phase || 'day', by.at, want, [2.5, 9]);
      if (spots.length < want) return { why: `${e.name}那里放不下 ${want} 个${ctx.nameOf('foe', type)}` };
      for (const s of spots) {
        let i = 1; while (spec.pieces.some((p) => p.id === `add-${type}-${i}`)) i++;
        const id = `add-${type}-${i}`;
        spec.pieces.push({ ...by, id, type, at: [s[0], by.at[1], s[2]] }); ctx.added.foes.push({ lv: e.lv, id });
      }
      return undefined;
    },
  }],
};
