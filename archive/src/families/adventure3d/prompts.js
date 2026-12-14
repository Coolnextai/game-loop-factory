// What the model is told at each of the three stages of an adventure3d game:
//   design  the whole system as data: verbs, combos, resources, actors,
//           interactions, world response, progression, objectives, movement
//   world   the world spec for that design (terrain ops, objects, regions, spawn)
//   code    the rules module on the shared engine, its params and self-tests
// Each stage gets the outputs of the stages before it, the principle library,
// the hand-written example game as a format reference, and on a retry the
// problems the checks found.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { principlesText } from './principles.js';
import { directionsText, DIRECTIONS } from './directions.js';
import { mechanicsIndexText, mechanicsText, mechanicsWorldText } from './mechanics.js';

// Two hand-written games with different cores: 风铃群岛 (example/: spending height
// over a sea) and 冰原点火 (example-ignite/: the world's physics is the clock).
const exampleFiles = (dir) => {
  const EX = (f) => readFileSync(fileURLToPath(new URL(`./${dir}/${f}`, import.meta.url)), 'utf8');
  return {
    design: () => JSON.parse(EX('design.json')),
    world: () => JSON.parse(EX('world.json')),
    logic: () => EX('logic.js'),
    params: () => JSON.parse(EX('params.json')),
    paramsSchema: () => JSON.parse(EX('params.schema.json')),
  };
};
export const example = exampleFiles('example');
export const exampleIgnite = exampleFiles('example-ignite');

const PLATFORM = `## The platform (fixed, shared by every game)
- A small 3D world seen from a third-person camera behind the player, drawn by a generic renderer from data: terrain columns (cell x cell meters, each with a height and a material), water, solid or non-solid boxes (objects), the player, and entities your rules report. No art, no animation, no sound: shapes, colors, motion and text only. Make the game readable through those.
- 30 ticks per second, deterministic. Input each tick: { move: [x, z] (world space, from the stick or WASD relative to the camera, length <= 1), a, b, x, y } where a, b, x, y are buttons held this tick. Keyboard: a = Space, b = J, x = K, y = L. Gamepad: A, B, X, Y.
- y is up. yaw 0 faces +z, yaw PI/2 faces +x. Distances in meters, speeds in m/s, gravity about 24 m/s^2 (snappy).
- A wish makes one complete game for 5 to 15 minutes of play.`;

const designSystemText = `You are the lead designer of a tool that makes original 3D action-adventure games from one sentence (a "wish"). You design the whole game system as data. Other stages then build the world and write the rules from your design, and automated checks verify it, so be concrete and consistent.

${PLATFORM}

## What makes action-adventure games good (the principle library)
These are principles learned from the best games of the genre. Follow them by inventing your own system. Never copy a feature of an existing game: no glider/paraglider, no stamina wheel, no wanted stars, no mission lists, no shrines, no grappling hook, no car-jacking, unless the wish asks for exactly that. Ask what each principle is for, then invent the mechanic that serves it in this game's fiction.
${principlesText()}

## Directions (pick the one the wish is closest to, or "own")
${directionsText()}

## Start from the world's own rule
The usual skeleton is not a game: a few places to walk to and press a button at, while a meter rises. Every wish names or implies a world that works differently from ours (its physics, climate, time, bodies, society, economy, what is scarce, what is dangerous). Find that difference first and make it the game; design the verbs, actors and objectives after it, to act inside it and against it.
- premise: one or two Chinese sentences: what in this world works differently, in the wish's own terms. A setting is not a premise ("a frozen planet"); a rule is ("heat exists only next to the engines; gravity grows as the planet nears").
- core: 1 to 3 systems that carry the premise. Each { id, name (Chinese), rule (what it does, with numbers), changes (what changes it: time, the player's acts, or both; a core system is never static), changesWhat: [some of "movement", "space", "rules", "actors", "sky"], decision (the choice it forces: where to go, in what order, when to risk it), skill (the moment of timing or position it asks for, or "none"), shows (how the player sees it: sky, colours, the HUD, entities) }.
  At least one core system changes, over time or by the player's acts, what the player can physically do or where they can go (movement or space). At least one asks for a skill moment: a window to act in, a gap to time, a position to hold (action). At least one forces a decision of route, order or risk (adventure).
- reskin: one sentence: swap this theme for a distant one (a fantasy village, an office, a coral reef): which of your rules stop making sense? If none do, the core is a skin; start again.
- Objectives are where the core is felt: each is reached or done differently because of it. Avoid a list of similar errands (deliver N things, light N things) unless the core makes each one a different problem.

## Your design (one JSON object)
- title, pitch (one sentence), fantasy (who the player is and what they carry): Chinese, player-facing.
- premise, core, reskin: as above.
- direction: a direction id or "own".
- verbs: 3 to 6. Each { id (lowercase-dashes), name (Chinese, 1-3 characters), input ("a: press", "a: hold while falling", "b: press near X", "x: hold", "move while ...": start with the button), unlockedBy? (a progression id), does (what it does, with numbers), uses: [{ context: traversal|combat|interaction|world, how }] with at least 2 uses in 2 different contexts }. No two verbs on the same input. At least the first verbs are available from the start. 4 buttons at most (a, b, x, y); one button can serve two verbs if the situation differs (on the ground / in the air, near a thing / not).
- combos: at least one advanced move made only by combining existing verbs, timing and the world. { name, verbs: [ids], how }.
- resources: what verbs spend and how it comes back. { id, name, max, spentBy: [verb ids], regen }.
- materials: { id, name, meaning }: what each ground material means to the rules (the world uses these ids).
- actors: creatures, people or machines. { id (also the world object kind that marks where each one starts), name, hostile, routine (what it does on its own), notices (how it perceives the player), telegraph (what it shows before it attacks; required if hostile), after, weakTo }.
- interactions: verb x material/object/actor rules, at least 3, with at least 2 verbs. { verb (a verb id or "any"), with, result, appliesTo?: ["player", actor ids] }.
- worldResponse (optional; only when it is not already a core system): { description, raises, lowers }: how the world reacts to what the player does; raises and lowers are sentences naming the acts.
- progression: [{ id, name, grants: [verb ids], where, opens }]: what the player finds that changes what they can do and where they can go. May be empty for a game about mastery of a fixed set.
- objectives: 2 to 8. { id (also the id of the world object that marks where it is), label (Chinese, short, imperative), approaches: [ways to reach or solve it], optional?, range? (meters: how far from it the player can complete it when a verb acts at a distance, such as a letter thrown into a slot or a target shot; default: next to it) }. Use "where": "none" only for an objective with no place.
- goal (how to win, one sentence), failure (what happens on a fall or defeat; prefer cheap failure: back to safe ground within seconds).
- regions: 2 to 5. { id, name (Chinese), landmark (something tall or striking seen from afar), feel }.
- movement: what the player physically can do AT THE START, measured later by a probe that plays your rules: { climb: highest ledge they get onto (m; every body steps up 0.55 m without jumping), gap: widest gap crossed on level ground (m; 0 if they cannot jump), glide: extra meters across per meter of drop (0 if nothing slows a fall), swim: can they cross deep water, unlocked: the same four numbers with every ability the game grants (omit when abilities do not change movement), phases: { <phase id>: the same four numbers } for each named state of the world that changes movement (a tide that lowers gravity, a storm, a night), notes }. The world will be built for these numbers and the rules must deliver them: places that need an unlocked ability are how progression opens the map; places that need a recurring phase are reached when it comes back.
- principles: at least 5 of the library ids above, each { id, how this game follows it }.
- distinct: one sentence on what makes this game's system unlike other games.
- look: { sky: "#rrggbb" (sky and fog colour: a night harbour is dark blue, a dusk desert amber), light: 0.3..1 (how bright the sun is: night 0.35, day 1) }.

Keep it small and complete: a world of a few hundred meters, every verb used, every objective reachable, a clear first objective close to the start that teaches the first verbs.
The platform can also: remove world objects while playing (ice that melts, a bridge that falls, a door that opens), change gravity for any body at any time, and draw a sky the rules drive each tick (its colour, its light, and far bodies such as a planet, a moon or a dying sun that can grow or move). Use them when the premise needs them.`;

const MECHANICS_SECTION = `## How-to library (a reference, not a menu)
These entries describe how kinds of mechanics are built and tested well on this engine. They are not ideas to add: first invent your verbs and systems from the principles and the wish, then, for each verb or system you already have, cite the entry that describes how that kind of thing works, if one fits. The rules stage gets the cited entries in full (steps, self-tests, parameter ranges, pitfalls), and the world stage gets what they need from the world.
${mechanicsIndexText()}

- mechanics: up to 6 { id (an entry above), for (the verb id or the system of YOUR design it is the how for) }. Never add a verb or a system because an entry exists. Omit what does not fit.`;

/** The design stage's system prompt; `mechanics: false` leaves the how-to library out. */
export function designSystem({ mechanics = true } = {}) {
  return mechanics ? `${designSystemText}\n\n${MECHANICS_SECTION}` : designSystemText;
}
export const DESIGN_SYSTEM = designSystem();

export const designSchema = {
  type: 'object',
  required: ['title', 'pitch', 'direction', 'fantasy', 'premise', 'core', 'reskin', 'verbs', 'combos', 'resources', 'materials', 'actors', 'interactions', 'progression', 'objectives', 'goal', 'failure', 'regions', 'movement', 'principles', 'distinct'],
  properties: {
    title: { type: 'string' }, pitch: { type: 'string' }, direction: { type: 'string' }, fantasy: { type: 'string' },
    premise: { type: 'string' },
    core: { type: 'array', items: { type: 'object', required: ['id', 'name', 'rule', 'changes', 'changesWhat', 'decision', 'skill', 'shows'], properties: { id: { type: 'string' }, name: { type: 'string' }, rule: { type: 'string' }, changes: { type: 'string' }, changesWhat: { type: 'array', items: { type: 'string' } }, decision: { type: 'string' }, skill: { type: 'string' }, shows: { type: 'string' } } } },
    reskin: { type: 'string' },
    verbs: { type: 'array', items: { type: 'object', required: ['id', 'name', 'input', 'does', 'uses'], properties: { id: { type: 'string' }, name: { type: 'string' }, input: { type: 'string' }, does: { type: 'string' }, uses: { type: 'array', items: { type: 'object', properties: { context: { type: 'string' }, how: { type: 'string' } } } } } } },
    combos: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, verbs: { type: 'array', items: { type: 'string' } }, how: { type: 'string' } } } },
    resources: { type: 'array', items: { type: 'object' } },
    materials: { type: 'array', items: { type: 'object' } },
    actors: { type: 'array', items: { type: 'object' } },
    interactions: { type: 'array', items: { type: 'object' } },
    worldResponse: { type: 'object' },
    progression: { type: 'array', items: { type: 'object' } },
    objectives: { type: 'array', items: { type: 'object', required: ['id', 'label', 'approaches'], properties: { id: { type: 'string' }, label: { type: 'string' }, approaches: { type: 'array', items: { type: 'string' } } } } },
    goal: { type: 'string' }, failure: { type: 'string' },
    regions: { type: 'array', items: { type: 'object' } },
    movement: { type: 'object', required: ['climb', 'gap', 'glide', 'swim'], properties: { climb: { type: 'number' }, gap: { type: 'number' }, glide: { type: 'number' }, swim: { type: 'boolean' }, unlocked: { type: 'object', properties: { climb: { type: 'number' }, gap: { type: 'number' }, glide: { type: 'number' }, swim: { type: 'boolean' } } }, phases: { type: 'object' }, notes: { type: 'string' } } },
    principles: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, how: { type: 'string' } } } },
    distinct: { type: 'string' },
    mechanics: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, for: { type: 'string' } } } },
    look: { type: 'object', properties: { sky: { type: 'string' }, light: { type: 'number' } } },
  },
};

const WORLD_FORMAT = `## World spec format (built deterministically by the engine; heights snap to "quantize")
{
  "size": [W, D],                 columns along x and z, 32..120 (a column is "cell" meters wide)
  "cell": 2,
  "gravity": 24,
  "waterLevel": 0.5,              columns below it are water; -100 for no water
  "quantize": 0.5,                heights snap to this step (terraces); 0 = smooth
  "base": { "height": 1, "material": "grass" },
  "materials": { "<id>": { "color": "#rrggbb", "name": "中文" } },     every material the design names, plus any others you use
  "ops": [ terrain operations in order; coordinates and sizes in meters, heights in meters ],
  "objects": [ { "id", "kind", "pos": [x, z] or [x, y, z], "size": [sx, sy, sz], "solid"?: true, "color"?: "#rrggbb", "props"?: {} } ],
  "regions": [ { "id", "name", "center": [x, z], "radius" } ],
  "links"?: [ { "id", "from": object id or [x, z], "to": object id or [x, z], "verb": design verb id, "oneWay"?: true, "note" } ],
  "spawn": [x, z]
}
x runs 0..W*cell, z runs 0..D*cell. pos is the center of the object's bottom face; [x, z] puts it on the ground. Solid objects block bodies and can be stood on (walls, crates, towers, bridges, platforms); non-solid ones are markers, pickups, zones. A solid object the rules can remove while playing (ice that melts, a door that opens, a bridge that falls) is still a world object; give an obstacle the player clears "props": { "clears": "<verb id or what clears it>" }: reachability treats it as passable, so never make one the only floor across a gap.
Links are routes the rules make, not the terrain: a zipline between two anchors, a ferry, a vent that lifts, a grapple point, a raft crossing. A link starts within 3 m of "from" at about its height and lands at "to"; the checks count it as a way to get there, and the rules must make it work (a probe stands the player next to "from", steers toward "to" and presses the verb's button). Two-way unless "oneWay".
Terrain ops:
  noise   { amp, scale, seed }                             rolling unevenness
  hill    { center: [x, z], radius, height, material? }    smooth bump (negative height digs)
  plateau { center: [x, z], radius, height, slope?, material? }   raise to a flat top at "height"; slope 0 = cliff edge, else a ramp that many meters wide
  rect    { min: [x, z], max: [x, z], height, mode?: "set"|"add"|"max"|"min", material? }
  ridge   { from: [x, z], to: [x, z], width, height, material? }   a wall or ridge along a line (sets height to at least "height")
  path    { points: [[x, z], ...], width, material, height? }       paint a path, and level it to "height" if given (bridges over water, causeways)
  lake    { center: [x, z], radius, depth, material? }    dig a basin
  paint   { center: [x, z], radius, material }            material only`;

export const WORLD_SYSTEM = `You build the world of a 3D action-adventure game from its design. Automated checks build your spec, check it against the design and check that every required objective can be reached from the spawn with the design's movement numbers (movement.unlocked: with every ability) and that at least one can be reached with the movement at the start.

${PLATFORM}

${WORLD_FORMAT}

## Rules
- Every design objective (unless "where": "none") has a world object whose id equals the objective id, placed where the objective happens (on top of the spire, inside the ruin...). Its kind says what it is (bell, lever, shrine-stone...).
- Every design actor has at least one object whose kind equals the actor id: one object per individual, where it starts (usually "solid": false). The rules spawn actors from these markers.
- Things the design's interactions name (vents, doors, switches, pickups, hazards) are objects with telling kinds and props the rules can read (for example "props": { "lift": 14 }).
- Every design region is in "regions" with the same id; every design material is in "materials" with the same id.
- Build for the movement numbers: a ledge the player must climb is at most movement.climb high; a gap they must cross is at most movement.gap wide on the level, wider only if they start higher (glide); deep water is a wall unless movement.swim. Every required objective must be reachable with movement.unlocked (every ability) and the links, at least one with the start movement and the links of verbs available at the start: a place that only an unlocked ability reaches is how an ability opens the map. Where a design verb makes a route (zipline, ferry, vent, grapple, vehicle), put a link there rather than a footpath. Heights are absolute: a plateau of height 6 next to ground of height 1.5 is a 4.5 m cliff. Use terraces, ramps (slope), paths and stepping stones to make routes; use cliffs and water to make choices.
- Landmarks: each region has something tall or striking (a plateau, a tower of solid objects, a ridge) seen from afar. Height differences make the world readable from the third-person camera.
- The spawn is on safe, dry ground, not inside an object, and a first objective is within about 40 m of it.
- Small and dense: size 48..100 columns per side with cell 2 is usually right. Leave a margin of water or cliff at the borders (the edge of the world is an invisible wall).
- The world must be fun to cross: routes with choices, shortcuts for the abilities found later, a vantage point from which the player sees where to go.`;

export const worldSchema = {
  type: 'object',
  required: ['world'],
  properties: {
    world: {
      type: 'object',
      required: ['size', 'cell', 'waterLevel', 'base', 'materials', 'ops', 'objects', 'regions', 'spawn'],
      properties: {
        size: { type: 'array', items: { type: 'integer' } }, cell: { type: 'number' }, gravity: { type: 'number' }, waterLevel: { type: 'number' }, quantize: { type: 'number' },
        base: { type: 'object' }, materials: { type: 'object' }, ops: { type: 'array', items: { type: 'object' } },
        objects: { type: 'array', items: { type: 'object' } }, regions: { type: 'array', items: { type: 'object' } }, spawn: { type: 'array', items: { type: 'number' } },
      },
    },
    notes: { type: 'string', description: 'the main routes and where each verb is taught and tested' },
  },
};

export const ENGINE_API = `## Engine API (import * as E from './engine/index.js'; the only import allowed)
Constants: E.TICK_RATE = 30, E.DT = 1/30, E.BUTTONS = ['a', 'b', 'x', 'y'].
Randomness (deterministic, the generator lives in the state): in init state.rng = E.seedRng(seed); then E.rand(state) -> [0, 1), E.randInt(state, n), E.randRange(state, lo, hi), E.pick(state, list).
Vectors are plain arrays [x, y, z]: E.v3(x, y, z), E.add, E.sub, E.scale(a, k), E.len, E.dist, E.distXZ, E.norm, E.forward(yaw) -> [sin(yaw), 0, cos(yaw)], E.yawTo(a, b), E.angleDiff(a, b) (signed b - a), E.turnToward(from, to, maxStep), E.clamp(v, lo, hi), E.lerp, E.approach(v, target, step).
Input: const inp = E.readInput(state, action) -> { move: [x, z], moving, held: { a, b, x, y }, pressed: { ... } (down this tick only), released: { ... } }. Call it exactly once per step (it remembers last tick's buttons in state.input).
World (built from the world spec, frozen and shared, never stored in the state):
  in init:  const world = E.loadWorld(spec); state.worldId = world.id;
  elsewhere: const world = E.worldOf(state);
  world = { W, D, cell, sizeM: [x, z], gravity, waterLevel, objects: [{ id, kind, pos: [x, y, z], size, solid, color, props }], regions: [{ id, name, center, radius }], spawn: [x, y, z] }
  E.columnHeight(world, x, z), E.topAt(world, x, z) (terrain or top of a solid object), E.materialAt(world, x, z) -> material id or null, E.isWater(world, x, z), E.regionAt(world, x, z) -> region or null, E.objectById(world, id) -> object or null, E.objectsOfKind(world, kind) -> [], E.boxOf({ id, pos, size }) -> { id, min, max }.
Bodies (the rules set velocities, the engine moves and collides):
  E.makeBody({ pos, r = 0.4, h = 1.8, grav = 1, step = 0.55, mass = 1 }) -> { pos, vel, r, h, grav, step, mass, onGround, inWater, submerged, hitWall, landed, landSpeed, fallHeight, airPeak, groundY }
  E.moveBody(world, body, extra = [], dt = E.DT, gone = null): one tick. Applies gravity * grav, moves by vel with collision against terrain columns and solid objects (and the extra boxes [{ min, max }] you pass: opened gates, raised bridges, moving platforms), steps up ledges <= step, lands, stops at ceilings; sets onGround, landed (this tick), landSpeed, fallHeight (m fallen at landing), hitWall, inWater (feet below water level), submerged. gone: ids of solid world objects the rules removed (melted, opened, fallen): keep state.gone = [] and pass it, and bodies pass and fall through them; E.topAt(world, x, z, Infinity, state.gone) agrees.
  Gravity per body: body.grav multiplies the world's gravity; change it any tick (a tide, a lift, a heavy load).
  A jump: if (body.onGround) body.vel[1] = jumpSpeed. Peak height = jumpSpeed^2 / (2 * gravity) minus about 0.15 m; a ledge counts as climbed when the feet get within 0.27 m of its top. A glide or float: cap body.vel[1] from below. A dash: set horizontal vel for a few ticks. A mount or vehicle: its own body; the player's pos follows it.
  E.separate(a, b) pushes two bodies apart; E.touching(a, b, extra = 0); E.touchingObject(body, object, extra = 0).
  E.raycast(world, from, dir, maxDist) -> { hit, dist, point, objectId }; E.lineOfSight(world, a, b) -> boolean.
  E.within(list, pos, radius, filter?) -> items with .pos, nearest first; E.nearest(list, pos, maxDist?, filter?); E.inCone(from, yaw, halfAngle, range, target) -> boolean.
Hash: E.hashValue(value) (FNV-1a over the whole value; keys starting with "_" are skipped).
Errors: E.errorWhere(e) -> the message and the line of the rules it came from; a self-test that catches reports \`threw: \${E.errorWhere(e)}\`.`;

const CONTRACT = `## The rules module logic.js (contract adventure3d/1; checked automatically)
- First line of code: import * as E from './engine/index.js';  No other imports, no DOM, no Math.random, no Date or performance time, no timers, no eval, no network, no Map or Set (the state must be plain JSON).
- export const meta = { id, contract: 'adventure3d/1', engine: '0.2.0', tickRate: 30, verbs: [the design's verb ids], controls: { a: '中文 label', b: '...', x: '...', y: '' }, maxTicks: 30 * 60 * 20 };
- export function init(params, spec, seed) -> state. Read every tunable number from params with a fallback (const num = (p, k, d) => Number.isFinite(p?.[k]) ? p[k] : d). The state is plain JSON (objects, arrays, numbers, strings, booleans, null): never put the world, functions, Map, Set or class instances in it.
- export function step(state, action) -> state: one tick, mutating state. Start by clearing state.events = [] and reading E.readInput(state, action). Do nothing once status is not 'running'.
- export function observe(state) -> exactly this shape (the renderer, HUD and test bots read it):
  { tick, tickRate: 30, status, endReason,
    player: { pos, vel, yaw, radius, height, hp, maxHp, onGround, mode (short English word: walk, air, glide, swim, ride...), invuln (ticks) },
    resources: [{ id, name (中文), value, max }],
    abilities: [verb ids usable now],
    entities: [{ id, kind, pos: [x, y, z] (bottom center), yaw, size: [sx, sy, sz], hostile, state (short English word; a hostile actor about to attack uses a state containing "windup", "charge", "aim" or "warn": the renderer flashes it), hp?, color?: '#rrggbb' }]  (every actor, pickup, door, platform or vehicle whose state can change; an entity with the same id as a world object is drawn instead of that object, and the object stays hidden after the entity is gone, so a pickup disappears when taken),
    objectives: [{ id (the design objective id), label (中文), pos: [x, y, z] (from the world object with that id), done, optional?, locked? }],
    goal: { label (中文), done },
    region: name of E.regionAt(...) or null,
    events: state.events (strings: 'verb:<id>' each time a verb's button is pressed, once per use, not per tick held, also when nothing comes of it there (never only when it works); plus your own: 'hit', 'pickup:<id>', ...),
    messages: [中文 short sentences for the player, only on the ticks something important happens],
    hud: [{ label (中文), value }] (counters the player needs),
    sky?: { color: '#rrggbb', light: 0.05..1.2, bodies: [{ id, dir: [x, y, z] (toward it; y up, keep y about 0.1..0.4 to be seen), size (degrees across), color }] } (optional: the sky the rules drive each tick; a planet that grows as it nears, a sun that dims, a storm's colour) }
- export function status(state) -> 'running' | 'won' | 'lost'. Winning sets status 'won' and endReason. Prefer cheap failure (respawn on safe ground) over 'lost'.
- export function hashState(state) { return E.hashValue(state); }
- export function unlockAll(state) -> state: grant every ability and item the game can grant (used by tests and the movement probe).
- Optional, for a world that changes how the player moves (a tide, a storm, night, a growing pull): export const phases = [{ id, name (中文), recurs: true if it comes back on its own, false if the game drifts into it for good }] and export function setPhase(state, id) -> state that puts the game into that phase now (for at least 4 seconds). The movement probe measures each phase; places a recurring phase opens count as reachable. The ids must match design.movement.phases.
- export const moments = [{ id, name (中文), core: '<core system id>', ticks (<= 900), setup(params) -> state, input(t) -> action, done(state) -> boolean }]: at least one per core system that asks for a skill, each a small scene where the timing of the player's acts decides the outcome. setup builds the scene (init on a tiny world, the hazard or the phase about to come); input(t) is the good play as a script of time only (do not read the state); done says whether it worked (crossed, unhurt, the thing hit). The sandbox plays each as written (must succeed), with nothing pressed (must fail), with the whole script shifted up to 2 s earlier and later and with only the buttons shifted up to 0.8 s (some shift must fail: timing matters), and shifted by 2 ticks (must still succeed: a window a person can hit).
- export function selfTests() -> [{ name, pass, detail }]: at least 6 tests: one per verb, one per core system of the design (its rule, and what changes it), and one per key interaction (the hazard, an actor's telegraph before its attack hurts, the win). Do not test movement numbers (how high the player climbs, how wide a gap a jump or dash crosses, how far a glide goes): the movement probe measures those by playing your rules and the checks compare them with the world; your own geometry for them is easy to get wrong. For a movement verb, test its rule instead: what it costs, when it is allowed, what unlocks it, what it does to other things. Build tiny worlds inside the tests ({ size: [16, 16], cell: 2, quantize: 0.5, base: { height: 1, material: 'grass' }, materials: { grass: { color: '#6aa85a' } }, ops: [], objects: [...], regions: [], spawn: [16, 16] }); never read world.json. state.events is cleared at the start of every step: a test that runs several ticks collects each tick's events as it goes (seen.push(...state.events) after every step) and checks those, never state.events after the last tick alone. Check outcomes with enough ticks, not exact tick counts. All must pass.
- The rules must work on any valid world, including a flat one with no objects at all (tests and the movement probe use such worlds): never assume an object exists.
- Movement must deliver the design's movement numbers when the player runs at a ledge or gap and presses buttons (a probe tries taps, holds, double taps and two-button patterns): climb, gap on the level, extra distance per meter of drop, swimming; at the start, and movement.unlocked after unlockAll.
- Every world link must carry the player: with every ability unlocked, a player standing next to "from" who steers toward "to" and taps or holds the link verb's button gets to "to" (within 3 m, about its height) in a few seconds. A probe checks each link this way.
- Fast: step + observe well under 1 ms per tick with 30 actors (no per-tick loops over all terrain columns).
- Emit 'verb:<id>' for every verb of the design, when it starts.`;

export const CODE_SYSTEM = `You write the rules of a 3D action-adventure game as one deterministic JavaScript module on a shared engine, from its design and world. The design is the specification: implement every verb, combo, resource, actor (routine, notice, telegraph, attack, recovery), interaction, the world response, progression, objectives, the goal and failure. Automated checks run your module: the contract, your self-tests, determinism, random players for minutes, a movement probe, reachability of the objectives, a browser check.

${PLATFORM}

${ENGINE_API}

${CONTRACT}

## Parameters
params_schema = { "params": { "<snake_case>": { "label": "中文", "type": "number", "min", "max", "step", "unit" } } } with 8 to 16 knobs that change feel and difficulty (speeds, jump, costs, telegraph lengths, actor counts or speeds...). params holds a default inside each range: fair and playable, not trivially easy.

Reply with one JSON object: { "logic_js": the whole module as normal multi-line code in a string, "params_schema": {...}, "params": {...}, "notes": "anything the next person should know" }.`;

export const codeSchema = {
  type: 'object',
  required: ['logic_js', 'params_schema', 'params'],
  properties: {
    logic_js: { type: 'string', description: 'the whole logic.js module, as normal multi-line code (newlines escaped as \\n in the JSON string)' },
    params_schema: { type: 'object' },
    params: { type: 'object' },
    notes: { type: 'string' },
  },
};

const block = (title, value) => `## ${title}\n${typeof value === 'string' ? value : JSON.stringify(value, null, 1)}`;
const problemsBlock = (problems) => (problems?.length ? block('Problems the checks found in your previous answer (fix every one; keep what was fine)', problems.map((p) => `- ${p}`).join('\n')) : '');

// one line per game already made: what it is built on, so a new one can be built on something else
export function otherLine(o) {
  const verbs = (o.verbs || []).map((v) => (typeof v === 'string' ? v : v.id)).join(', ');
  const core = (o.core || []).map((c) => c?.name || c?.id).filter(Boolean).join(', ');
  const objectives = (o.objectives || []).map((x) => x?.label).filter(Boolean).slice(0, 6).join('；');
  return `- ${o.title}: verbs ${verbs}${core ? `; core ${core}` : ''}${objectives ? `; objectives ${objectives}` : ''}`;
}

const citedMechanics = (design) => (Array.isArray(design?.mechanics) ? design.mechanics.map((m) => m?.id).filter(Boolean) : []);

/** Compact view of a world for the code stage: everything but the terrain ops. */
export function worldSummary(spec) {
  return {
    size: spec.size, cell: spec.cell, sizeM: [spec.size[0] * (spec.cell ?? 2), spec.size[1] * (spec.cell ?? 2)], gravity: spec.gravity ?? 24,
    waterLevel: spec.waterLevel, materials: spec.materials, objects: spec.objects, regions: spec.regions, links: spec.links || [], spawn: spec.spawn,
  };
}

/**
 * @param {object} o
 * @param {string} o.wish
 * @param {string[]} [o.history]    earlier wishes for this game
 * @param {object} [o.current]      { design } of the current version, for a change
 * @param {object} [o.previous]     this stage's previous answer, on a retry
 * @param {string[]} [o.problems]
 * @param {object[]} [o.others]     designs to be different from
 */
export function designPrompt({ wish, history = [], current, previous, problems, others = [], mechanics = true }) {
  const parts = [block('The wish', wish)];
  if (current) {
    parts.push(block('This is a change to an existing game. Earlier wishes, oldest first', history.map((h) => `- ${h}`).join('\n') || '(none)'));
    parts.push(block('The current design (change only what the wish needs; keep ids stable so the world and rules can follow)', current.design));
    parts.push('Also return "revise": { "world": true if the world must change for this wish, else false }.');
  } else {
    const exs = [exampleIgnite.design(), example.design()];
    if (!mechanics) for (const ex of exs) delete ex.mechanics;
    parts.push(block('Two finished designs of DIFFERENT games, for the format and the level of detail only. Their cores differ on purpose: one is the world\'s physics (a planet\'s pull, a tide, heat), the other the player\'s own height over a sea. Do not reuse their premises, systems, verbs, fiction, objects or objectives', exs));
    if (others.length) parts.push(block('Games already made (yours must differ in premise, core, verbs and the shape of its objectives)', others.map(otherLine).join('\n')));
    parts.push(`If the wish is vague, choose the direction that fits it best (${DIRECTIONS.map((d) => d.id).join(', ')}) and invent the rest boldly.`);
  }
  if (previous) parts.push(block('Your previous answer', previous));
  parts.push(problemsBlock(problems));
  return parts.filter(Boolean).join('\n\n');
}

export function worldPrompt({ wish, design, current, previous, problems, measured }) {
  const parts = [block('The wish', wish), block('The design', design)];
  if (current?.world) parts.push(block('The current world (change only what the new design needs)', current.world));
  else parts.push(block('A finished world of a DIFFERENT game ("冰原点火"), for the format and the level of detail only', exampleIgnite.world()));
  if (measured) parts.push(block('The rules as written measure this movement, at the start and with every ability (build for it)', measured));
  const needs = mechanicsWorldText(citedMechanics(design));
  if (needs) parts.push(block('What the mechanics this design builds on need from the world', needs));
  if (previous) parts.push(block('Your previous answer', previous));
  parts.push(problemsBlock(problems));
  return parts.filter(Boolean).join('\n\n');
}

export function codePrompt({ wish, design, world, current, previous, problems, passed = [] }) {
  const parts = [block('The wish', wish), block('The design (the specification)', design), block('The world (terrain ops omitted; query heights through the engine)', worldSummary(world))];
  const how = mechanicsText(citedMechanics(design));
  if (how) parts.push(block('How to build the mechanics the design cites (a reference: follow the steps, write self-tests like these, keep params inside these ranges unless the design says otherwise)', how));
  if (current?.logic_js) {
    parts.push(block('The current rules (change what the new design needs, keep the rest working)', current.logic_js));
    parts.push(block('The current params schema', current.params_schema));
  } else {
    parts.push(block('A finished rules module of a DIFFERENT game ("冰原点火"), for the structure, the contract and the self-test style only (do not reuse its rules)', exampleIgnite.logic()));
  }
  if (previous) parts.push(block('Your previous answer (fix it; do not start over unless it is unsalvageable)', { ...previous, logic_js: previous.logic_js }));
  parts.push(problemsBlock(problems));
  if (previous && problems?.length) {
    parts.push(block('How to fix', [
      '- Change only what the problems name. Keep every other rule and self-test as it is.',
      '- When a self-test fails, decide first whether the rule or the test is wrong. A test is wrong when it throws or walks from a spot that cannot reach the target, reads a value after the player has moved on, or expects a number the rules never promised. Fix whichever is wrong.',
      '- Add no new self-tests in a fix unless a problem asks for one: a new test that fails costs a whole try.',
      ...(problems.some((p) => /^links carry the player/.test(p)) ? ['- A link that does not carry the player: read what playing it did. If its verb never fired, the verb is not unlocked by unlockAll, not on its button, or not allowed at that spot. If it fired and the player came up short or dropped back (a respawn), the rule ends the ride too early or too low for that span: make it carry the player the whole way the world declares (from start ground to end ground), still with the rule\'s cost and conditions.'] : []),
      ...(passed.length ? ['- These self-tests passed; they must still pass: ' + passed.map((n) => JSON.stringify(n)).join(', ')] : []),
    ].join('\n')));
  }
  return parts.filter(Boolean).join('\n\n');
}

// ---------- review: is this the wish's own game, or a skin on the usual skeleton?
export const REVIEW_SYSTEM = `You are a hard, fair critic of game designs for a tool that makes small 3D action-adventure games from one sentence (a "wish"). You get the wish and a design. Decide whether the design's game comes from this wish's world, or is a generic adventure skeleton with the theme painted on (walk to a few places, press a button at each, while a meter rises).

Do the swap test: swap the theme for two distant ones (say, a fantasy village and a coral reef) and, for each core system, verb and objective, ask whether it would still work unchanged with only its names changed. What survives the swap unchanged is generic. Then look for:
- the wish: what does the wish name or imply that the design ignores or turns into decoration (a backdrop, a sentence in the pitch)?
- action: a moment of timing or position the player must master (a window, a gap, a hold), not a button that just does a thing.
- adventure: a choice of route, order or risk that the world forces and that changes over the game.
- the games already made, if any are listed: is this the same skeleton (the same kind of objectives, the same kind of pressure) with new names?

Be specific: name the systems, verbs and objectives. Answer "reskin" when the core survives the swap, when the wish's own rule is missing or decoration, or when there is no skill moment or no forced decision; otherwise "own". "fix" says what to change so that the game could only be this wish: which rule of the wish's world to make the core, and what it should do to movement, space or the rules over time.`;

export const reviewSchema = {
  type: 'object',
  required: ['verdict', 'generic', 'missing', 'action', 'adventure', 'fix'],
  properties: {
    verdict: { type: 'string', enum: ['own', 'reskin'] },
    generic: { type: 'array', items: { type: 'string' }, description: 'systems, verbs and objectives that survive the swap unchanged' },
    missing: { type: 'array', items: { type: 'string' }, description: 'what the wish names or implies that the design ignores or makes decoration' },
    sameAs: { type: 'string', description: 'a game already made with the same skeleton, if any' },
    action: { type: 'string', description: 'the skill moment, or "none"' },
    adventure: { type: 'string', description: 'the forced decision, or "none"' },
    fix: { type: 'string' },
  },
};

export function reviewPrompt({ wish, design, others = [] }) {
  const parts = [block('The wish', wish), block('The design', design)];
  if (others.length) parts.push(block('Games already made', others.map(otherLine).join('\n')));
  return parts.join('\n\n');
}

/** A reskin verdict as problems for the design stage. */
export function reviewProblems(r) {
  const p = ['A review found this design is a skin on the usual skeleton, not this wish\'s own game. Rework the premise and core first, then what hangs on them.'];
  if (r.generic?.length) p.push(`Survives a theme swap unchanged: ${r.generic.join('; ')}`);
  if (r.missing?.length) p.push(`The wish has, the design ignores or leaves as decoration: ${r.missing.join('; ')}`);
  if (r.sameAs) p.push(`Same skeleton as a game already made: ${r.sameAs}`);
  if (/^none\b/i.test(String(r.action || '').trim())) p.push('No skill moment: add a window to act in, a gap to time, or a position to hold, made by the core');
  if (/^none\b/i.test(String(r.adventure || '').trim())) p.push('No forced decision: the core should make route, order or risk a real choice that changes over the game');
  if (r.fix) p.push(`What to change: ${r.fix}`);
  return p;
}
