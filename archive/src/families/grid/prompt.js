// What the model is told when it writes or changes a grid game.
// SYSTEM and SCHEMA are the phase-0 ones (docs/06 section 10); buildPrompt adds
// the wish, and for a change the current game and the earlier wishes.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SPARK = fileURLToPath(new URL('../../../templates/spark-courier/', import.meta.url));

export const system = `You design and implement a small, original, real-time, top-down grid game as a deterministic JavaScript rules module, for an automated game-tuning tool. The tool tunes the numbers you expose as parameters, plays the game with bots, and draws it with a generic 2D renderer. You write: the rules module, one level, the parameter schema, default parameter values, and a short design document.

## Platform (fixed)
- 30 ticks per second. The player's input each tick is action = { dir: 0..4, dash: boolean } (0 none, 1 up, 2 right, 3 down, 4 left; held keys repeat every tick). "dash" is the game's single action button: use it for whatever the idea needs (dash, drop a bomb, toggle...). It is true for one tick per press.
- Positions in observe() are in milli-tiles (1 tile = 1000). Integer math for anything that affects gameplay.
- level.json = { "id", "legend": { glyph: meaning }, "grid": [equal-length strings] }. '#' wall, 'S' player spawn (exactly one), 'E' exit (exactly one), 'c' the collectible the win condition counts. Any other glyph is walkable floor for the tool's static checks; give it a meaning in your rules and legend (for example 'D' enemy spawn). Size 15-25 columns, 11-17 rows, a border of walls. Every 'c' and the 'E' must be reachable from 'S' through non-'#' tiles.
- Winning: collect at least "required" of the counted things, then reach the exit: status 'won', endReason 'exit'. Running out of time: status 'lost', endReason 'time' (reserved). Other losses: name them yourself ('hp', 'caught', 'starved'...). Every game must end by the time limit.
- An idle player (never pressing anything) must lose. A skilled player must be able to win most games with the default parameters.

## Rules module game/logic.js (a build that breaks any rule is rejected automatically)
- No imports, no DOM, no Math.random, no Date/performance time, no timers, no eval/Function, no network, no process/window/document/globalThis.
- All randomness from a seeded PRNG kept in the state (state.rng, uint32) and seeded in init from seed.
- Exports exactly: meta, init(params, level, seed) -> state, step(state, action) -> state (mutates in place), observe(state), status(state) -> 'running'|'won'|'lost', hashState(state) -> string, selfTests() -> [{ name, pass, detail }].
- meta = { id, contractVersion: 1, tickRate: 30, actions: { dir: ['none','up','right','down','left'], dash: 'boolean' } }.
- The state must have a numeric field timeLimitTicks (bots use it as a hard stop).
- hashState covers every gameplay-relevant value (same inputs -> same hash). FNV-1a over integers is fine.
- step must be fast: well under 0.5 ms per tick on a 25x17 grid (one BFS per tick is fine).
- selfTests: at least 5 rule tests on tiny levels written inside the function: the win path, exit closed before enough are collected, timeout loses, the main hazard hurts, the action button does what GAME.md says, and the idea's signature mechanic. All must pass. Make them robust: give enough ticks, check outcomes, not exact tick counts.
- init must clamp required to the number of 'c' tiles in the level.
- observe(state) MUST return exactly this structure (bots and the renderer read it):
  { w, h, walls: number[w*h] (1 = the player cannot enter this tile right now, else 0; include closed doors, boxes, pits),
    tick, tickRate, timeLeftTicks, timeLimitTicks, status, endReason,
    player: { tile: [x,y], next: [x,y], pos: [mx,my], dir: 0..4, hp, maxHp, dashReady: bool (action button usable now), dashTiles: int (tiles the action button moves the player; 0 if it does not move the player), invuln: ticks of invulnerability left },
    enemies: [{ tile, next, pos, active: bool (can hurt now), chasing: bool (pursuing the player now) }],
    targets: [{ tile, kind }] (where the player should go next to make progress: uncollected collectibles or whatever the objective needs; kind is a short word),
    goal: { tile, open: bool },
    collected, required,
    events: string[] (what happened this tick, e.g. 'hit', 'pickup', 'win'),
    props: [{ tile, kind }] (other visible things for the renderer: doors, keys, boxes, gas, switches, pits...; kind is a short English word) }
  tile = the tile a mover last stood on, next = the tile it is moving into (same as tile when standing), pos = interpolated position in milli-tiles.

## Parameters
- params.schema.json = { "params": { name: { "label": short Chinese label, "type": "int", "min", "max", "step", "module", "unit" } } } with 6 to 12 integer params: the knobs that change difficulty and feel. params.json holds defaults inside the ranges: a fair, playable starting point, not trivially easy.
- Three params must be: how many collectibles are required, the player's speed (milli-tiles per tick, range around 60-260), and the time limit in seconds. Name them in "structure".

## GAME.md
Chinese, short. Sections: 一句话, 模块 (table: module, what it does, params), 操作 (WASD/arrows move, Space = the action button), 设计意图.

Return everything as one JSON object. The JSON files go in as strings that contain valid JSON.`;

export const schema = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'short game title' },
    controls: { type: 'string', description: 'one Chinese line of help: what WASD and Space do and how to win' },
    game_md: { type: 'string', description: 'GAME.md' },
    level_json: { type: 'string', description: 'level.json as a JSON string' },
    params_schema_json: { type: 'string', description: 'params.schema.json as a JSON string' },
    params_json: { type: 'string', description: 'params.json (defaults) as a JSON string' },
    structure: {
      type: 'object',
      properties: { requiredParam: { type: 'string' }, speedParam: { type: 'string' }, timeLimitParam: { type: 'string' } },
      required: ['requiredParam', 'speedParam', 'timeLimitParam'],
      additionalProperties: false,
    },
    logic_js: { type: 'string', description: 'complete game/logic.js' },
    notes: { type: 'string' },
  },
  required: ['title', 'controls', 'game_md', 'level_json', 'params_schema_json', 'params_json', 'structure', 'logic_js', 'notes'],
  additionalProperties: false,
};

let exampleCache = null;

// Spark Courier written out as an answer: the format example in the prompt,
// and the canned answer of the offline provider (glf wish --fake, tests).
export async function exampleAnswer() {
  if (!exampleCache) {
    const read = (f) => fs.readFile(path.join(SPARK, f), 'utf8');
    exampleCache = {
      title: '火花信使',
      controls: 'WASD/方向键移动 · 空格冲刺 · 收集够能量块后走到出口',
      game_md: await read('GAME.md'),
      level_json: await read('game/level.json'),
      params_schema_json: await read('game/params.schema.json'),
      params_json: await read('params.json'),
      structure: { requiredParam: 'cells_required', speedParam: 'player_speed', timeLimitParam: 'time_limit_s' },
      logic_js: await read('game/logic.js'),
      notes: 'example',
    };
  }
  return structuredClone(exampleCache);
}

/**
 * The user message for one attempt.
 * @param {object} o
 * @param {string} o.wish         the wish this job is for
 * @param {string[]} [o.history]  earlier wishes that shaped the current game, oldest first
 * @param {object} [o.current]    the current game as an answer object (a change); null for a new game
 * @param {object} [o.previous]   this job's last rejected answer
 * @param {string[]} [o.problems] why it was rejected
 */
export async function buildPrompt({ wish, history = [], current = null, previous = null, problems = [] }) {
  const parts = [];
  if (!current) {
    const ex = await exampleAnswer();
    parts.push(`## Idea\n${wish}`);
    parts.push(`## Example of a complete game in this format (Spark Courier)\nUse it for the format, structure and code quality only; build the mechanics the idea asks for.\n### GAME.md\n${ex.game_md}\n### level.json\n${ex.level_json}\n### params.schema.json\n${ex.params_schema_json}\n### params.json\n${ex.params_json}\n### game/logic.js\n\`\`\`js\n${ex.logic_js}\n\`\`\``);
  } else {
    if (history.length) parts.push(`## What the player asked for so far, oldest first\n${history.map((h, i) => `${i + 1}. ${h}`).join('\n')}`);
    parts.push(`## The current game (the player is playing this version)\n\`\`\`json\n${JSON.stringify(current)}\n\`\`\``);
    parts.push(`## The player's new wish\n${wish}\n\nChange the current game so it does what the new wish asks. Keep everything the wish does not ask to change: the same rules, level, parameters and feel where possible. Return the complete answer, every field, including the files you did not change.`);
  }
  if (previous) {
    parts.push(`## Your previous attempt was rejected\nProblems found by the tool:\n${problems.map((p) => `- ${p}`).join('\n')}\n\nYour previous answer (fix the problems; return the complete answer again, every field):\n\`\`\`json\n${JSON.stringify(previous)}\n\`\`\``);
  }
  return parts.join('\n\n');
}
