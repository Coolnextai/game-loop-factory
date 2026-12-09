// What the model is told at each stage of an open-world game:
//   design  a living world as data: the premise and the systems that carry it, biomes,
//           inhabitants and how they affect each other, sites, finds, events, the journal,
//           one optional far goal. No objective list.
//   review  a critic: is it this wish's own world, and is it a world rather than an errand list?
//   world   a compact blueprint (biomes, landforms, kinds, sites, scatter) the engine expands
//           into a world about a kilometre across
//   code    the rules on the shared engine (contract openworld/1)
// The hand-written example 燎原 (example/) is the format reference at every stage.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { principlesText } from '../adventure3d/principles.js';
import { ENGINE_API } from '../adventure3d/prompts.js';
import { SHAPES } from '../adventure3d/engine/gen.js';
import { LIMITS } from './measure.js';

const EX = (f) => readFileSync(fileURLToPath(new URL(`./example/${f}`, import.meta.url)), 'utf8');
export const example = {
  design: () => JSON.parse(EX('design.json')),
  world: () => JSON.parse(EX('world.json')),
  logic: () => EX('logic.js'),
  params: () => JSON.parse(EX('params.json')),
  paramsSchema: () => JSON.parse(EX('params.schema.json')),
};

const PLATFORM = `## The platform (fixed, shared by every game)
- A big 3D world, about a kilometre across, seen from a third-person camera behind the player. A generic renderer draws it from data: terrain columns (cell x cell meters, each with a height and a material) in chunks out to the horizon, water, thousands of objects as simple shapes (${SHAPES.join(', ')}), the player, and the entities the rules report. No art, no animation, no sound: shapes, colours, motion, light and text only. Make the world readable through those: tall landmarks, coloured ground, smoke, glow, the sky.
- The screen shows a compass strip (landmarks in sight, the goal, the rules' marks), a map (key M: the explored land, places found, the journal), the journal (new entries pop up), a prompt line ("L 读刻石": what can be done right here), resources, a HUD of short counters, and messages.
- 30 ticks per second, deterministic. Input each tick: { move: [x, z] (world space, from the stick or WASD relative to the camera, length <= 1), a, b, x, y } where a, b, x, y are buttons held this tick. Keyboard: a = Space, b = J, x = K, y = L.
- y is up. yaw 0 faces +z, yaw PI/2 faces +x. Distances in meters, speeds in m/s, gravity about 24 m/s^2.
- One wish makes one world to live in for an hour or more: no level to finish, no list of tasks.`;

const DESIGN_SYSTEM = `You are the lead designer of a tool that makes original open-world 3D games from one sentence (a "wish"). You design a whole living world as data. Other stages build the terrain from your design, write the rules, and automated checks walk it, wait in it and measure it, so be concrete and consistent.

${PLATFORM}

## What makes a world worth exploring
A big world is not a big map with a task list. People keep walking because:
- they see something interesting from where they stand (a tower, smoke, a strange mountain) and it is worth the walk;
- there is always a place near: something every hundred meters or so, a camp, a ruin, a nest, a spring, a wreck, each with something to find, learn or use;
- the world does things on its own: weather, day and night, animals with routines that hunt and flee, fires, tides, migrations, eruptions, people going about their work. Systems meet each other (a herd flees a fire, hunters follow the herd, rain fills the river) and the player walks into the middle of it;
- the player's few verbs work on everything the same way, so they make their own plans and tricks;
- what they find changes what they can do and where they can go, in any order;
- at most one far goal, visible from the start, that can be reached many ways. Never a list.
These principles are learned from the best games of the genre; follow them by inventing your own system. Never copy a feature of an existing game (no glider/paraglider, stamina wheel, shrines, towers that reveal the map, wanted stars, grappling hook, quest givers with markers) unless the wish asks for exactly that.
${principlesText()}

## Start from the world's own rule
Every wish names or implies a world that works differently from ours (its physics, climate, time, bodies, society, economy, what is scarce, what is dangerous). Find that difference first; it becomes the systems that run the whole world, and the player's verbs act inside them.
- premise: one or two Chinese sentences: what works differently in this world. A setting is not a premise ("a frozen planet"); a rule is ("heat exists only next to the engines; the cold spreads a meter a minute from wherever the heat is gone").
- core: 1 to 3 systems that carry the premise and run over the whole map whether or not the player watches. Each { id, name (Chinese), rule (what it does, with numbers), changes (what changes it: time, the player's acts, the other systems), changesWhat: [some of "movement", "space", "rules", "actors", "sky"], decision (the choice it forces: where to go, when, by which way), skill (the moment of timing or position it asks for, or "none"), shows (how it is seen from afar: smoke, colour, glow, the sky, sound-less signs) }. At least one changes what the player can do or where they can go; at least one asks for a skill moment; at least one can be seen from far away.
- reskin: one sentence: swap this theme for a distant one: which of your rules stop making sense? If none do, the core is a skin; start again.

## Your design (one JSON object)
- title, pitch (one sentence), fantasy (who the player is and what they carry): Chinese, player-facing.
- premise, core, reskin: as above.
- verbs: 3 to 5. Each { id (lowercase-dashes), name (Chinese, 1-3 characters), input ("a: press", "a: hold in the air", "b: press near X", "y: press": start with the button), does (with numbers) }. No two verbs on the same input; one button can serve two verbs when the situation differs. At least the first verbs are available from the start; a verb may be unlockedBy a find.
- combos: at least one advanced move made only by combining verbs, timing and the world. { name, verbs: [ids], how }.
- resources: { id, name, max, spentBy: [verb ids], regen }.
- materials: { id, name, meaning }: every ground material and what it means to the rules (burns, slippery, deep snow, safe...).
- biomes: 3 to 6 regions that look, feel and play differently. { id, name (Chinese), feel, terrain (how the ground is shaped: low rolling grass, jagged ridges, a frozen sea...), core: [core ids felt strongly here], dangers, offers }.
- inhabitants: the creatures, people or machines that live in the world, at least 2 kinds, at least one dangerous. { id, name, biomes: [ids], count ("12 herds of 5-7"), routine (what it does on its own, over the day), wants, fears, reacts (to the player, to the core systems, to the other inhabitants), hostile, telegraph (what it shows before it attacks; required if hostile) }.
- ecology: at least 3 ways the parts of the world affect each other without the player: [{ a, b, how }] (a and b are core systems, inhabitants, events or materials).
- things: what grows or lies around in thousands (trees, rocks, wrecks, crystals...): short phrases.
- sites: kinds of places, stamped many times over the map: at least 3 kinds, ${LIMITS.places}+ places in all (a 1 km world wants 15 to 40). { id, name (Chinese), biomes: [ids] (or [] for anywhere), count, looks (the parts it is built from), holds (what the player finds, learns or does there) }. Some sites are landmarks: tall, seen from far (a tower, a beacon, a great tree).
- landmarks: what is seen from far away (sites, peaks, the goal), short phrases.
- finds: at least 2 things found in places that change what the player can do or carry, in any order: { id, name, where, gives }.
- events: at least 2 things the world does on its own over time: { id, name, every, what }.
- journal: how the player learns the rules (carved stones, logbooks, first sightings written down): one sentence.
- goal: null, or one far goal seen from the start: { id (the id of the world object where it is), label (Chinese, short), where, approaches: [at least 2 different ways] }.
- failure: what happens on a fall or defeat: cheap, back on safe ground within seconds, nothing important lost.
- interactions: at least 5: verb x material/thing/inhabitant ({ verb, with, result }) and system x system ({ system: "fire x herd", result }).
- movement: what the player can physically do AT THE START, measured later by a probe that plays your rules: { climb (highest ledge they get onto without help, m; every body steps up 0.55 m), gap (widest gap crossed on level ground, m), glide (extra meters across per meter of drop; 0 if nothing slows a fall), swim (can they cross deep water), notes }. The world is checked with these numbers: most of the land must be reachable on foot from the start.
- principles: at least 5 of the library ids above, each { id, how this world follows it }.
- distinct: one sentence on what makes this world unlike other games.
- look: { sky: "#rrggbb", light: 0.3..1 }.

The platform can also: remove world objects while playing (a bush burned, a door opened, ice melted), repaint ground columns (ash, snow, flood, frost spreading), report entities near the player (herds, flames, machines, see-through smoke or fog with alpha, glowing things), drive the sky every tick (colour, light, a sun or planet that moves or grows), and put marks on the compass (a fire seen, a signal heard). Use them for the systems.`;

export function designSystem() { return DESIGN_SYSTEM; }

const arrOf = (items) => ({ type: 'array', items });
const obj = { type: 'object' };
export const designSchema = {
  type: 'object',
  required: ['title', 'pitch', 'fantasy', 'premise', 'core', 'reskin', 'verbs', 'combos', 'resources', 'materials', 'biomes', 'inhabitants', 'ecology', 'sites', 'landmarks', 'finds', 'events', 'journal', 'goal', 'failure', 'interactions', 'movement', 'principles', 'distinct', 'look'],
  properties: {
    title: { type: 'string' }, pitch: { type: 'string' }, fantasy: { type: 'string' }, premise: { type: 'string' }, reskin: { type: 'string' },
    core: arrOf({ type: 'object', required: ['id', 'name', 'rule', 'changes', 'changesWhat', 'decision', 'skill', 'shows'], properties: { id: { type: 'string' }, name: { type: 'string' }, rule: { type: 'string' }, changes: { type: 'string' }, changesWhat: arrOf({ type: 'string' }), decision: { type: 'string' }, skill: { type: 'string' }, shows: { type: 'string' } } }),
    verbs: arrOf({ type: 'object', required: ['id', 'name', 'input', 'does'], properties: { id: { type: 'string' }, name: { type: 'string' }, input: { type: 'string' }, does: { type: 'string' }, unlockedBy: { type: 'string' } } }),
    combos: arrOf({ type: 'object', properties: { name: { type: 'string' }, verbs: arrOf({ type: 'string' }), how: { type: 'string' } } }),
    resources: arrOf(obj), materials: arrOf(obj),
    biomes: arrOf({ type: 'object', required: ['id', 'name', 'feel', 'offers'], properties: { id: { type: 'string' }, name: { type: 'string' }, feel: { type: 'string' }, terrain: { type: 'string' }, offers: { type: 'string' } } }),
    inhabitants: arrOf({ type: 'object', required: ['id', 'name', 'routine', 'hostile'], properties: { id: { type: 'string' }, name: { type: 'string' }, routine: { type: 'string' }, hostile: { type: 'boolean' }, telegraph: { type: 'string' } } }),
    ecology: arrOf({ type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' }, how: { type: 'string' } } }),
    things: arrOf({ type: 'string' }),
    sites: arrOf({ type: 'object', required: ['id', 'name', 'count', 'holds'], properties: { id: { type: 'string' }, name: { type: 'string' }, biomes: arrOf({ type: 'string' }), count: { type: 'number' }, looks: { type: 'string' }, holds: { type: 'string' } } }),
    landmarks: arrOf({ type: 'string' }),
    finds: arrOf(obj), events: arrOf(obj),
    journal: { type: 'string' },
    goal: { type: ['object', 'null'] },
    failure: { type: 'string' },
    interactions: arrOf(obj),
    movement: { type: 'object', required: ['climb', 'gap', 'glide', 'swim'], properties: { climb: { type: 'number' }, gap: { type: 'number' }, glide: { type: 'number' }, swim: { type: 'boolean' }, notes: { type: 'string' } } },
    principles: arrOf({ type: 'object', properties: { id: { type: 'string' }, how: { type: 'string' } } }),
    distinct: { type: 'string' },
    look: { type: 'object', properties: { sky: { type: 'string' }, light: { type: 'number' } } },
  },
};

// ---------- world: the blueprint
const WORLD_FORMAT = `## Blueprint format (the engine expands it deterministically; heights snap to "quantize")
{
  "size": [W, D],            columns along x and z, ${Math.ceil(LIMITS.sideM / 2)}..512 with "cell": 2 (a ${LIMITS.sideM} to 1024 m square; about 480 is right)
  "cell": 2, "gravity": 24, "quantize": 0.5,
  "waterLevel": 0,           columns below it are water (sea, rivers, lakes); -100 for no water
  "seed": 1,                 the randomness of biomes, sites and scatter
  "base": { "height": 4, "material": "<id>" },
  "materials": { "<id>": { "color": "#rrggbb", "name": "中文" } },   every material the design names, plus the ones the blueprint paints
  "biomes": [ { "id", "name", "at": [[x, z], ...] (1 to 4 seed points: each column belongs to the nearest one, so biomes are big patches), "height" (base ground, m), "amp" (relief, m), "scale" (size of the hills, m: 40 bumpy .. 120 broad), "ridged"?: true (sharp crests), "material", "rock"?: material on steep slopes, "top"?: { "material", "above": m } (snow or lichen up high), "shore"?: material near the water } ],
  "borders": { "warp": 80, "blend": 26 },     how much the biome borders wobble and blend (m)
  "ops": [ landforms in order, meters ],
  "kinds": { "<kind>": { "shape": one of ${SHAPES.join('|')}, "color": "#rrggbb", "name": "中文" } },   the look of every kind of object used anywhere
  "sites": [ { "id", "name", "count", "biomes"?: [ids], "spacing"?: m between two of this site (default 80), "maxRelief"?: m of slope its ground may flatten (default 8), "landmark"?: true (seen from afar), "rotate"?: false,
               "parts": [ { "kind", "at": [dx, dz] or [dx, dy, dz] (relative to the site's center; dy = meters above its flattened ground), "size": [sx, sy, sz], "solid"?: false (default solid), "props"?: {} } ] } ],
  "scatter": [ { "kind", "density" (per hectare of matching land) or "count", "biomes"?: [ids], "size": [sx, sy, sz] or { "min": [..], "max": [..] }, "solid"?: false, "spacing"?: m, "clump"?: { "count", "radius" }, "minHeight"?, "maxHeight"?, "maxSlope"?: m per m, "water"?: "avoid"|"only"|"any", "props"?: {} } ],
  "objects": [ { "id", "kind", "pos": [x, z] or [x, y, z], "size": [sx, sy, sz], "solid"?: true, "props"?: { "landmark": true, "name": "中文" } } ],   a few hand-placed things: the goal, a unique landmark
  "regions": [],
  "spawn": [x, z]
}
x runs 0..W*cell, z runs 0..D*cell. Build order: base, biomes, ops, quantize, biome paint, sites (their ground is flattened), objects, scatter.
Landform ops (besides the small ones: hill, plateau, rect, ridge, path, lake, paint, noise):
  mountain { center: [x, z], radius, height, material?, ridged?: false }   a rough peak rising height above the ground
  range    { points: [[x, z], ...], width, height, material? }            a mountain chain along a line
  river    { points: [[x, z], ...], width, bank, depth, material?, bankMaterial? }   a channel cut below the water level, with sloping banks
  coast    { width, depth, wobble?, beach? }                               sink the borders into the sea: an island (or the world ends at an invisible wall)
  crater   { center, radius, rim, depth, material? }                       a ring wall around a bowl
  plateau  { center, radius, height, slope?, material? }                   a flat top at "height"; slope 0 = cliffs (mesas, terraces)
  paintBy  { material, above?, below?, slopeAbove?, slopeBelow?, biome?, noise?: { scale, seed, above } }   paint by rule
Place ids: the n-th instance of site "camp" is the place "camp-n"; its parts are the objects "camp-n-1", "camp-n-2"... in the order of "parts". Scattered things have generated ids; read them by kind.`;

export const WORLD_SYSTEM = `You build the world of an open-world 3D game from its design, as a compact blueprint the engine expands into hundreds of thousands of ground columns and thousands of objects. Automated checks build it and measure it.

${PLATFORM}

${WORLD_FORMAT}

## What the checks measure (all must hold)
- big: at least ${LIMITS.sideM} m a side, at least ${LIMITS.biomes} biomes, at least ${LIMITS.objects} objects of at least ${LIMITS.kinds} kinds, at least ${LIMITS.places} places (site instances), at least ${LIMITS.landmarks} landmarks (sites with "landmark": true, or objects with props.landmark), built in under ${LIMITS.buildMs / 1000} s. Scatter at most about 12 000 things in all.
- reach: with the design's movement at the start (climb, gap, glide, swim), from the spawn the player walks to at least ${Math.round(LIMITS.landShare * 100)}% of the dry land and ${Math.round(LIMITS.placesAtStart * 100)}% of the places, in at least ${LIMITS.directions} directions. Steep relief is a wall: a slope steeper than the climb across one 2 m column stops a walker. Keep most biomes walkable (amp a few meters over a broad scale); make cliffs, ridges and deep water the exception that shapes routes, not the rule. When swim is false, rivers need fords or shallows ("depth" small or a "path" with "height" across) or the land beyond is cut off.
- density: from anywhere on the reachable land the nearest place is within ${LIMITS.placeMedianM} m for half of the land and within ${LIMITS.placeP90M} m for 90% of it. Spread the sites over every biome.
- horizon: from ${Math.round(LIMITS.horizonShare * 100)}% of the land a landmark is in sight within ${LIMITS.horizonM} m (terrain does not hide it). Make landmarks tall (20 m and more: a tower part with a big sy, a site on a hill) and spread them out.
- fit: every design biome, site and material id appears here with the same id; every kind used has a look in "kinds"; the goal (if any) is a hand-placed object whose id is the goal's id, with props.landmark; the spawn is on dry land, with something to see and a place within about 100 m, and within about 60 m the ground a core rule needs to show itself the first time (a drop to act from, a gap to cross, a crack, a slope): a newcomer meets the core in the first minute.

## How to make it good
- Shape first: where the sea, the mountains, the rivers and the flat lands are; then the biomes on that shape; then sites where the design says; then scatter to fill the land (trees, rocks, bushes: 5 to 60 per hectare is lush; leave open land too).
- Give every biome its own colour and relief, so the player always knows where they are from the ground alone.
- Put things the core systems use where they matter (what burns, what melts, what shelters), as materials and kinds with props the rules can read ("props": { "lift": 14 }).
- Leave a margin of sea or cliff at the borders (the edge of the world is an invisible wall).`;

export const worldSchema = {
  type: 'object',
  required: ['world'],
  properties: {
    world: {
      type: 'object',
      required: ['size', 'cell', 'waterLevel', 'base', 'materials', 'biomes', 'ops', 'kinds', 'sites', 'scatter', 'objects', 'spawn'],
      properties: {
        size: arrOf({ type: 'integer' }), cell: { type: 'number' }, gravity: { type: 'number' }, waterLevel: { type: 'number' }, quantize: { type: 'number' }, seed: { type: 'number' },
        base: obj, materials: obj, biomes: arrOf(obj), borders: obj, ops: arrOf(obj), kinds: obj, sites: arrOf(obj), scatter: arrOf(obj), objects: arrOf(obj), regions: arrOf(obj), spawn: arrOf({ type: 'number' }),
      },
    },
    notes: { type: 'string', description: 'the shape of the land, where each biome and site is, what is seen from the spawn' },
  },
};

// ---------- code
const BIG_API = `## Big-world API (also on E)
  world.biomeIds: [ids], E.biomeAt(world, x, z) -> biome id or null.
  world.places: [{ id ("camp-3"), site ("camp"), name, pos: [x, y, z], radius, landmark, parts: [object ids] }]; E.placesNear(world, x, z, pad) -> places within pad of (x, z), nearest first.
  world.landmarks: [{ id, name, pos, height }].
  E.objectsNear(world, x, z, r, kind?) -> world objects within r, nearest first (fast: a spatial index). Never loop over world.objects every tick: there are thousands.
  E.boxesIn(world, x0, z0, x1, z1) -> solid boxes there.
  E.gridOf(items, cell) -> { near(pos, r, filter?) }: a spatial hash for your own moving things, built when a tick needs it (not kept in the state).
  E.awake(pos, playerPos, radius, tick, every, index) -> true if a thing should be simulated this tick: always near the player, every "every" ticks far away. Things far from the player run coarse.
  E.isGone(gone, id): gone may be an array or a Set. state.gone is an array (plain JSON); keep a Set of it in a cache outside the state (a WeakMap keyed by the state) when it grows past a few hundred.
  Columns: index i = cz * world.W + cx (cx = Math.floor(x / world.cell)). Ground the rules change (ash, snow, flood) is kept in the state as a map { "<i>": ... } and reported in observe().paint.`;

const CONTRACT = `## The rules module logic.js (contract openworld/1; checked automatically)
- First line of code: import * as E from './engine/index.js';  No other imports, no DOM, no Math.random, no Date or performance time, no timers, no eval, no network.
- The state is plain JSON (objects, arrays, numbers, strings, booleans, null): never the world, functions, Map, Set or class instances in it. Caches outside the state are allowed (a module-level WeakMap keyed by the state, rebuilt when missing), as long as a JSON copy of the state plays on identically.
- export const meta = { id, contract: 'openworld/1', engine: '0.3.0', tickRate: 30, verbs: [the design's verb ids], controls: { a: '中文 label', b: '...', x: '...', y: '...' }, maxTicks: 30 * 60 * 60 };
- export function init(params, spec, seed) -> state. Read every tunable number from params with a fallback (const num = (p, k, d) => Number.isFinite(p?.[k]) ? p[k] : d). Spawn the inhabitants from the world: herds and packs spread over their biomes (pick spots from world.places, E.objectsNear or random dry columns), never from a list of markers you assume exists.
- export function step(state, action) -> state: one tick, mutating state. Clear state.events = [] and read E.readInput(state, action) once. Do nothing once status is not 'running'.
- export function observe(state) -> this shape (the renderer, HUD and test bots read it):
  { tick, tickRate: 30, status, endReason,
    player: { pos, vel, yaw, radius, height, hp, maxHp, onGround, mode (walk, air, glide, swim, climb, ride...), invuln },
    resources: [{ id, name (中文), value, max }],
    abilities: [verb ids usable now],
    entities: [{ id, kind, pos: [x, y, z] (bottom center), yaw, size: [sx, sy, sz], hostile, state (short English word; a hostile about to attack uses a state containing "windup", "charge", "aim", "warn" or "tele": the renderer flashes it), color?, shape? (${SHAPES.join(', ')}), alpha? (< 1: see-through, for smoke, fog, light), glow? (true: lit from inside: flames, lamps, crystals), plain? (true: no face) }]
      only what is near the player (within about ${LIMITS.nearM} m; at most a few hundred), plus a few dozen far signs (smoke columns, beacons). An entity with the id of a world object is drawn instead of it.
    objectives: [] (always empty: an open world has no list),
    goal: null or { label (中文), pos?: [x, y, z], done },
    journal: [{ id, title (中文), text (中文) }] (everything learned so far, oldest first; grows as the player reads, finds and sees things; the first entry, there from the start, says in a sentence or two how to use the core verbs where the player wakes, with their keys and what to look for: 'from a ledge, J sows a cap you can walk on'),
    marks?: [{ id, label (中文), pos }] (things worth a look the compass shows: a fire, a wreck, a signal; a few at most),
    prompt: '中文' or null (what the player can do right here, with its key: 'L 读刻石', 'J 点燃'; when the button must be held, say so: '按住 L 取热'),
    region: the name of the place or biome the player is in, or null,
    events: state.events (strings: 'verb:<id>' each time a verb is used, once per use; plus your own world events: 'storm', 'stampede', 'lightning', ...),
    messages: [中文 short sentences, only on the ticks something happens near the player or to them; never a ticker of what the world does far away; the same sentence at most every 15 s],
    hud: [{ label (中文), value }] (the time of day, the weather, counts that matter),
    gone?: [ids of world objects removed while playing],
    paint?: { version (bump it whenever cells change), cells: { "<column index>": material id } } (ground the rules changed; build it only when version changes),
    sky?: { color: '#rrggbb', light: 0.05..1.2, bodies: [{ id, dir: [x, y, z], size (degrees), color }] } }
- export function status(state) -> 'running' | 'won' | 'lost'. Reaching the goal may set 'won' (the world can also keep running after it: then keep 'running' and set goal.done). Never 'lost': failure is cheap (back on safe ground, nothing important lost).
- export function hashState(state) { return E.hashValue(state); }
- export function unlockAll(state) -> state: grant every find and ability (used by tests).
- Optional: export const phases = [{ id, name, recurs }] and export function setPhase(state, id) for named states of the world (night, storm) the tests can jump to.
- export const moments = [{ id, name (中文), core: '<core id>', ticks (<= 900), setup(params) -> state, input(t) -> action, done(state) -> boolean }]: at least one per core system that asks for a skill: a small scene (init on a tiny world) where the timing of the player's acts decides the outcome. input(t) is the good play as a script of time only; done says whether it worked. The sandbox plays it as written (must succeed), with nothing pressed (must fail), shifted up to 2 s and with only the buttons shifted up to 0.8 s (some shift must fail), and shifted by 2 ticks (must still succeed).
- export function selfTests() -> [{ name, pass, detail }]: at least 8: one per verb, one per core system (its rule and what changes it), the inhabitants' routine and their reaction, a world event, a find. Build tiny worlds inside the tests (size [32, 32] or more, cell 2, with the biomes, materials, objects and sites the test needs); never read world.json. Do not test movement numbers (the probe measures them). All must pass.
- The rules must work on any valid world, including a flat one with no objects, no biomes, no places and no water: never assume an object, a site or a biome exists (guard every lookup).
- What the checks do with your rules: build the real world; idle for 5 minutes (the world must change by itself: world events, inhabitants moving, ground or sky changing, and the player not winning by waiting); send curious walkers who head to the places they see for 5 minutes each (they must find places, with no death loop: not hurt again and again within seconds, not sent back over and over); button-mashing players; the movement probe; every verb seen in play; speed.
- Fast: step + observe under ${LIMITS.msPerTick} ms per tick at the 95th percentile with every inhabitant of the world alive. Simulate near the player every tick and the rest coarsely (E.awake); never loop over all columns or all objects in a tick; a system that spreads over the ground (fire, frost, water) keeps a map of its active columns and caps them.`;

export const CODE_SYSTEM = `You write the rules of an open-world 3D game as one deterministic JavaScript module on a shared engine, from its design and world. The design is the specification: implement every core system over the whole map, every verb, combo, resource, inhabitant (routine, reactions, telegraph, attack, recovery), the ecology between them, the events, the sites' uses, the finds, the journal, the optional goal and cheap failure. Automated checks run your module in a sandbox on the real world.

${PLATFORM}

${ENGINE_API.replace(/^## Engine API.*\n/, '## Engine API (import * as E from \'./engine/index.js\'; the only import allowed)\n')}

${BIG_API}

${CONTRACT}

## Parameters
params_schema = { "params": { "<snake_case>": { "label": "中文", "type": "number", "min", "max", "step", "unit" } } } with 10 to 20 knobs (speeds, jump, costs, how fast the systems run, counts of inhabitants, the length of the day, telegraph lengths). params holds a default inside each range: fair and playable.

Reply with one JSON object: { "logic_js": the whole module as normal multi-line code in a string, "params_schema": {...}, "params": {...}, "notes": "anything the next person should know" }.`;

export const codeSchema = {
  type: 'object',
  required: ['logic_js', 'params_schema', 'params'],
  properties: {
    logic_js: { type: 'string', description: 'the whole logic.js module, as normal multi-line code (newlines escaped as \\n in the JSON string)' },
    params_schema: obj,
    params: obj,
    notes: { type: 'string' },
  },
};

// ---------- prompts
const block = (title, value) => `## ${title}\n${typeof value === 'string' ? value : JSON.stringify(value, null, 1)}`;
const problemsBlock = (problems) => (problems?.length ? block('Problems the checks found in your previous answer (fix every one; keep what was fine)', problems.map((p) => `- ${p}`).join('\n')) : '');

/** One line per game already made: its premise, core and verbs, so a new one is built on something else. */
export function otherLine(o) {
  const verbs = (o.verbs || []).map((v) => (typeof v === 'string' ? v : v.id)).join(', ');
  const core = (o.core || []).map((c) => c?.name || c?.id).filter(Boolean).join(', ');
  return `- ${o.title}: verbs ${verbs}${core ? `; core ${core}` : ''}${o.premise ? `; premise ${String(o.premise).slice(0, 120)}` : ''}`;
}

/** Compact view of a blueprint for the code stage: no terrain ops, scatter by kind. */
export function worldSummary(spec, facts = null) {
  return {
    size: spec.size, cell: spec.cell ?? 2, sizeM: [spec.size[0] * (spec.cell ?? 2), spec.size[1] * (spec.cell ?? 2)], gravity: spec.gravity ?? 24,
    waterLevel: spec.waterLevel, seed: spec.seed, materials: spec.materials,
    biomes: (spec.biomes || []).map((b) => ({ id: b.id, name: b.name, at: b.at, height: b.height, material: b.material, rock: b.rock, top: b.top, shore: b.shore })),
    kinds: spec.kinds, sites: spec.sites,
    scatter: (spec.scatter || []).map((s) => ({ kind: s.kind, biomes: s.biomes, density: s.density, count: s.count, solid: s.solid, props: s.props })),
    objects: spec.objects, spawn: spec.spawn,
    ...(facts ? { built: facts } : {}),
  };
}

export function designPrompt({ wish, history = [], current, previous, problems, others = [] }) {
  const parts = [block('The wish', wish)];
  if (current) {
    parts.push(block('This is a change to an existing world. Earlier wishes, oldest first', history.map((h) => `- ${h}`).join('\n') || '(none)'));
    parts.push(block('The current design (change only what the wish needs; keep ids stable so the world and rules can follow)', current.design));
    parts.push('Also return "revise": { "world": true if the terrain, biomes or sites must change for this wish, else false }.');
  } else {
    parts.push(block('A finished design of a DIFFERENT world ("燎原"), for the format and the level of detail only. Do not reuse its premise (fire, wind, grass), systems, verbs, inhabitants, sites or fiction', example.design()));
    if (others.length) parts.push(block('Worlds already made (yours must differ in premise, core and verbs)', others.map(otherLine).join('\n')));
  }
  if (previous) parts.push(block('Your previous answer', previous));
  parts.push(problemsBlock(problems));
  return parts.filter(Boolean).join('\n\n');
}

export function worldPrompt({ wish, design, current, previous, problems }) {
  const parts = [block('The wish', wish), block('The design', design)];
  if (current?.world) parts.push(block('The current world (change only what the new design needs)', current.world));
  else parts.push(block('A finished blueprint of a DIFFERENT world ("燎原"), for the format, the numbers and the level of detail only (do not reuse its layout)', example.world()));
  if (previous) parts.push(block('Your previous answer', previous));
  parts.push(problemsBlock(problems));
  return parts.filter(Boolean).join('\n\n');
}

export function codePrompt({ wish, design, world, facts, current, previous, problems, passed = [] }) {
  const parts = [block('The wish', wish), block('The design (the specification)', design), block('The world (terrain ops omitted; "built" is what the engine made of the blueprint; query heights through the engine)', worldSummary(world, facts))];
  if (current?.logic_js) {
    parts.push(block('The current rules (change what the new design needs, keep the rest working)', current.logic_js));
    parts.push(block('The current params schema', current.params_schema));
  } else {
    parts.push(block('A finished rules module of a DIFFERENT world ("燎原"), for the structure, the contract, how a big world is simulated near and far, and the self-test and moment style only (do not reuse its rules)', example.logic()));
  }
  if (previous) parts.push(block('Your previous answer (fix it; do not start over unless it is unsalvageable)', previous));
  parts.push(problemsBlock(problems));
  if (previous && problems?.length) {
    parts.push(block('How to fix', [
      '- Change only what the problems name. Keep every other rule and self-test as it is.',
      '- When a self-test fails, decide first whether the rule or the test is wrong (a test that walks from a spot that cannot reach the target, reads a value after the player moved on, or expects a number the rules never promised is wrong). Fix whichever is wrong.',
      '- A slow tick: find the loop over all columns, all objects or all inhabitants and make it local (E.objectsNear, E.awake, a map of active columns).',
      '- Nothing happens while idle: the world\'s events and inhabitants must run on their own from the first minutes (an event within 2 minutes, inhabitants that move).',
      '- Messages that repeat: say a thing only when it happens near the player or to them, and the same thing at most every 15 s; show the rest with entities, the sky, the HUD or the journal.',
      '- A death loop: the player is hurt or sent back over and over in a few seconds. Give invulnerability after a hit, respawn on safe ground away from the danger, make hostiles back off after an attack.',
      ...(passed.length ? ['- These self-tests passed; they must still pass: ' + passed.map((n) => JSON.stringify(n)).join(', ')] : []),
    ].join('\n')));
  }
  return parts.filter(Boolean).join('\n\n');
}

// ---------- review
export const REVIEW_SYSTEM = `You are a hard, fair critic of open-world game designs for a tool that makes 3D worlds from one sentence (a "wish"). You get the wish and a design. Decide two things.

1. Is it this wish's own world, or a generic world with the theme painted on? Do the swap test: swap the theme for two distant ones (a fantasy forest, a coral reef) and ask, for each core system, verb and inhabitant, whether it would still work unchanged with only its names changed. What survives unchanged is generic. What does the wish name or imply that the design ignores or turns into decoration?

2. Is it a living world, or an errand list on a big map? Look for:
- systems that run on their own and meet each other (weather, creatures with routines, spreading things), so the player walks into situations nobody scripted;
- places worth walking to, with something to find, learn or use, and landmarks that pull;
- verbs that work on everything the same way, so the player makes plans;
- an errand list in disguise: "collect N", "visit every X", "activate the K towers", a chain of tasks, a meter that only rises. That is a task list, not a world.
- action: a moment of timing or position the player must master; adventure: a choice of route, time or risk the world forces.

Be specific: name the systems, verbs, inhabitants and sites. Answer "reskin" when the core survives the swap, when the wish's own rule is missing or decoration, when the world is an errand list, or when there is no skill moment or no forced decision; otherwise "own". "fix" says what to change.`;

export const reviewSchema = {
  type: 'object',
  required: ['verdict', 'generic', 'missing', 'errands', 'action', 'adventure', 'fix'],
  properties: {
    verdict: { type: 'string', enum: ['own', 'reskin'] },
    generic: arrOf({ type: 'string' }),
    missing: arrOf({ type: 'string' }),
    errands: arrOf({ type: 'string' }),
    sameAs: { type: 'string' },
    action: { type: 'string' },
    adventure: { type: 'string' },
    fix: { type: 'string' },
  },
};

export function reviewPrompt({ wish, design, others = [] }) {
  const parts = [block('The wish', wish), block('The design', design)];
  if (others.length) parts.push(block('Worlds already made', others.map(otherLine).join('\n')));
  return parts.join('\n\n');
}

export function reviewProblems(r) {
  const p = ['A review found this design is not yet this wish\'s own living world. Rework the premise and core first, then what hangs on them.'];
  if (r.generic?.length) p.push(`Survives a theme swap unchanged: ${r.generic.join('; ')}`);
  if (r.missing?.length) p.push(`The wish has, the design ignores or leaves as decoration: ${r.missing.join('; ')}`);
  if (r.errands?.length) p.push(`An errand list in disguise: ${r.errands.join('; ')}. Replace it with systems and places the player discovers.`);
  if (r.sameAs) p.push(`Same skeleton as a world already made: ${r.sameAs}`);
  if (/^none\b/i.test(String(r.action || '').trim())) p.push('No skill moment: add a window to act in, a gap to time, or a position to hold, made by the core');
  if (/^none\b/i.test(String(r.adventure || '').trim())) p.push('No forced decision: the core should make route, time or risk a real choice');
  if (r.fix) p.push(`What to change: ${r.fix}`);
  return p;
}
