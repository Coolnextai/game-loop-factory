// Phase 0a spike: one sentence -> a new grid game, written whole by an LLM.
// For each idea: scaffold a project, ask the model for rules + level + params +
// GAME.md, build it with the normal generator self-check, run the frozen
// evaluator on the dev seeds and the browser check, feed failures back (up to
// --attempts tries). Writes <out>/<id>/result.json and <out>/summary.json.
//
//   DEEPSEEK_API_KEY=... node scripts/phase0/from-idea.mjs --ideas scripts/phase0/ideas.json --out <dir>
//     [--model deepseek-flash] [--attempts 3] [--only a,b] [--jobs 5] [--budget 20 (CNY)]
//     [--fake: use Spark Courier's own files as the answer, to test the pipeline offline]
// Experimental (generator plan phase 0, docs/06): results in docs/06 section 10.
import { promises as fs } from 'node:fs';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..', '..');
const { initProject, loadProject } = await import(`${REPO}/src/project.js`);
const { generate } = await import(`${REPO}/src/generator/index.js`);
const { evaluate } = await import(`${REPO}/src/evaluator/index.js`);
const { browserCheck } = await import(`${REPO}/src/evaluator/browser.js`);
const { probeStructure } = await import(`${REPO}/src/evaluator/structure.js`);
const { createProvider } = await import(`${REPO}/src/providers/index.js`);

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true]);
  return acc;
}, []));
const OUT = path.resolve(args.out || 'runs');
const ATTEMPTS = Number(args.attempts || 3);
const JOBS = Number(args.jobs || 5);
const MODEL = args.model || 'deepseek-flash';
const BUDGET = Number(args.budget || 20); // CNY, whole run
const ideas = JSON.parse(await fs.readFile(path.resolve(args.ideas || 'ideas.json'), 'utf8'))
  .filter((x) => !args.only || String(args.only).split(',').includes(x.id));

const SPARK = path.join(REPO, 'templates', 'spark-courier');
const example = {
  gameMd: await fs.readFile(path.join(SPARK, 'GAME.md'), 'utf8'),
  level: await fs.readFile(path.join(SPARK, 'game', 'level.json'), 'utf8'),
  schema: await fs.readFile(path.join(SPARK, 'game', 'params.schema.json'), 'utf8'),
  params: await fs.readFile(path.join(SPARK, 'params.json'), 'utf8'),
  logic: await fs.readFile(path.join(SPARK, 'game', 'logic.js'), 'utf8'),
};

const SYSTEM = `You design and implement a small, original, real-time, top-down grid game as a deterministic JavaScript rules module, for an automated game-tuning tool. The tool tunes the numbers you expose as parameters, plays the game with bots, and draws it with a generic 2D renderer. You write: the rules module, one level, the parameter schema, default parameter values, and a short design document.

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

const SCHEMA = {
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

function userPrompt(idea, previous, problems) {
  const parts = [
    `## Idea\n${idea}`,
    `## Example of a complete game in this format (Spark Courier)\nUse it for the format, structure and code quality only; build the mechanics the idea asks for.\n### GAME.md\n${example.gameMd}\n### level.json\n${example.level}\n### params.schema.json\n${example.schema}\n### params.json\n${example.params}\n### game/logic.js\n\`\`\`js\n${example.logic}\n\`\`\``,
  ];
  if (previous) {
    parts.push(`## Your previous attempt was rejected\nProblems found by the tool:\n${problems.map((p) => `- ${p}`).join('\n')}\n\nYour previous answer (fix the problems; return the complete answer again, every field):\n\`\`\`json\n${JSON.stringify(previous)}\n\`\`\``);
  }
  return parts.join('\n\n');
}

const generic = Object.fromEntries(await Promise.all(['view.js', 'main.js', 'index.html', 'style.css']
  .map(async (f) => [f, await fs.readFile(path.join(here, 'generic', f), 'utf8')])));
const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let spent = 0;

async function writeGame(dir, ans) {
  const problems = [];
  let level; let schema; let params;
  try { level = JSON.parse(ans.level_json); } catch (e) { problems.push(`level_json is not valid JSON: ${e.message}`); }
  try { schema = JSON.parse(ans.params_schema_json); } catch (e) { problems.push(`params_schema_json is not valid JSON: ${e.message}`); }
  try { params = JSON.parse(ans.params_json); } catch (e) { problems.push(`params_json is not valid JSON: ${e.message}`); }
  if (problems.length) return problems;
  if (schema && !schema.params) schema = { params: schema };
  const g = path.join(dir, 'game');
  await fs.writeFile(path.join(g, 'logic.js'), ans.logic_js);
  await fs.writeFile(path.join(g, 'level.json'), `${JSON.stringify(level, null, 2)}\n`);
  await fs.writeFile(path.join(g, 'params.schema.json'), `${JSON.stringify(schema, null, 2)}\n`);
  await fs.writeFile(path.join(dir, 'params.json'), `${JSON.stringify(params, null, 2)}\n`);
  await fs.writeFile(path.join(dir, 'GAME.md'), ans.game_md);
  await fs.writeFile(path.join(g, 'view.js'), generic['view.js']);
  await fs.writeFile(path.join(g, 'main.js'), generic['main.js']);
  await fs.writeFile(path.join(g, 'style.css'), generic['style.css']);
  await fs.writeFile(path.join(g, 'index.html'), generic['index.html'].replace('__TITLE__', escapeHtml(ans.title)).replace('__HELP__', escapeHtml(ans.controls)));
  await fs.writeFile(path.join(dir, 'locks.json'), `${JSON.stringify({ params: [], files: [] }, null, 2)}\n`);
  const cfgFile = path.join(dir, 'eval.config.json');
  const cfg = JSON.parse(await fs.readFile(cfgFile, 'utf8'));
  cfg.structure = { ...ans.structure };
  // design guardrails are spark-specific; keep only the contract-level ones
  cfg.guardrails = cfg.guardrails.filter((x) => !x.$why);
  await fs.writeFile(cfgFile, `${JSON.stringify(cfg, null, 2)}\n`);
  for (const k of Object.values(ans.structure)) if (!(k in (schema.params || {}))) problems.push(`structure names param "${k}" but params.schema.json has no such param`);
  return problems;
}

const pick = (m) => m && { winRate: m.winRate, deathRate: m.deathRate, timeoutRate: m.timeoutRate, timeUsedRatio: m.timeUsedRatio, collectedMean: m.collectedMean, pressureShare: m.pressureShare };

async function runIdea({ id, idea }) {
  const dir = path.join(OUT, id);
  const resultFile = path.join(dir, 'result.json');
  if (existsSync(resultFile)) return JSON.parse(await fs.readFile(resultFile, 'utf8'));
  if (existsSync(dir)) await fs.rm(dir, { recursive: true, force: true });
  await initProject(dir, 'spark-courier');
  const provider = createProvider('deepseek', { model: MODEL });
  const t0 = Date.now();
  const result = { id, idea, model: MODEL, attempts: [], ok: false, cost: 0, llmSeconds: 0 };
  let previous = null;
  let problems = [];
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    if (spent > BUDGET) { result.stopped = 'budget'; break; }
    const a = { attempt, stage: 'llm', problems: [] };
    result.attempts.push(a);
    const tl = Date.now();
    let ans;
    try {
      const res = args.fake
        ? { data: { title: 'Spark Courier', controls: 'WASD 移动 · 空格冲刺', game_md: example.gameMd, level_json: example.level, params_schema_json: example.schema, params_json: example.params, structure: { requiredParam: 'cells_required', speedParam: 'player_speed', timeLimitParam: 'time_limit_s' }, logic_js: example.logic, notes: 'fake' }, usage: { cost: 0 } }
        : await provider.json({ system: SYSTEM, prompt: userPrompt(idea, previous, problems), schema: SCHEMA, label: 'from-idea' });
      ans = res.data;
      a.usage = res.usage;
      result.cost += res.usage.cost;
      spent += res.usage.cost;
    } catch (e) {
      a.problems.push(`llm: ${e.message}`);
      if (e.usage) { a.usage = e.usage; result.cost += e.usage.cost; spent += e.usage.cost; }
      a.llmSeconds = (Date.now() - tl) / 1000;
      result.llmSeconds += a.llmSeconds;
      continue;
    }
    a.llmSeconds = (Date.now() - tl) / 1000;
    result.llmSeconds += a.llmSeconds;
    a.outputChars = ans.logic_js.length;
    result.title = ans.title;
    previous = ans;
    await fs.writeFile(path.join(dir, `answer-${attempt}.json`), JSON.stringify(ans, null, 2));

    a.stage = 'files';
    problems = await writeGame(dir, ans);
    if (problems.length) { a.problems = problems; continue; }

    a.stage = 'build';
    const project = await loadProject(dir);
    let cand;
    try {
      cand = await generate({ project, params: project.params, origin: { by: 'from-idea', worker: MODEL, note: idea } });
    } catch (e) {
      problems = [`build: ${e.message}`];
      a.problems = problems;
      continue;
    }
    if (!cand.ok) {
      problems = cand.selfCheck.checks.filter((c) => !c.pass).map((c) => `${c.name}: ${c.detail}`);
      a.problems = problems;
      continue;
    }

    a.stage = 'structure';
    const st = probeStructure(cand.level, cand.params, project.evalConfig.structure);
    if (st.problems.length || st.unreachable.length) {
      problems = [...st.problems, ...st.unreachable.map((u) => `tile ${u} (a 'c' or the 'E') is not reachable from S`)];
      a.problems = problems;
      continue;
    }

    a.stage = 'evaluate';
    const rep = await evaluate({ candidate: cand, evalConfig: project.evalConfig, seedSet: 'dev', cacheDir: path.join(project.glfDir, 'cache') });
    const m = rep.metrics;
    a.metrics = { idle: pick(m.idle), weak: pick(m.weak), reference: pick(m.reference), perf: m.perf, stability: m.stability, tourTimeRatio: st.tourTimeRatio };
    problems = [];
    if (m.stability.crashes) {
      const crash = rep.runs.find((r) => r.crash);
      problems.push(`${m.stability.crashes} of ${rep.runs.length} bot games crashed, e.g. ${crash.crash}`);
    }
    if (m.stability.noTermination) problems.push(`${m.stability.noTermination} games did not end by timeLimitTicks + 30 ticks`);
    if (m.idle.winRate > 0.02) problems.push(`a player who never presses anything wins ${Math.round(m.idle.winRate * 100)}% of games; idle must lose`);
    if (m.perf.msPerTickP95 > 2) problems.push(`step is too slow: p95 ${m.perf.msPerTickP95.toFixed(2)} ms per tick (limit 2)`);
    if (problems.length) { a.problems = problems; continue; }

    a.stage = 'browser';
    let bc;
    try {
      bc = await browserCheck(cand, { screenshot: path.join(dir, 'screenshot.png') });
    } catch (e) {
      bc = { ok: false, consoleErrors: [String(e.message)], parity: false, failedSelfTests: [] };
    }
    a.browser = { ok: bc.ok, parity: bc.parity, errors: bc.consoleErrors, failedSelfTests: bc.failedSelfTests };
    if (!bc.ok) {
      problems = [
        ...bc.consoleErrors.map((e) => `browser: ${e}`),
        ...(bc.parity ? [] : ['browser and Node give different state hashes for the same inputs (non-determinism)']),
        ...bc.failedSelfTests.map((t) => `selfTest fails in the browser: ${t}`),
      ];
      a.problems = problems;
      continue;
    }
    a.stage = 'done';
    result.ok = true;
    result.buildDir = cand.dir;
    result.metrics = a.metrics;
    break;
  }
  result.seconds = (Date.now() - t0) / 1000;
  await fs.writeFile(resultFile, JSON.stringify(result, null, 2));
  const last = result.attempts.at(-1);
  console.log(`${id}: ${result.ok ? 'OK' : 'FAIL'} after ${result.attempts.length} attempt(s), ${result.cost.toFixed(3)} CNY, ${Math.round(result.seconds)} s${result.ok ? ` ref ${result.metrics.reference.winRate} weak ${result.metrics.weak.winRate}` : ` (${last?.stage}: ${(last?.problems || []).slice(0, 2).join(' | ').slice(0, 300)})`}`);
  return result;
}

await fs.mkdir(OUT, { recursive: true });
const queue = ideas.slice();
const results = [];
await Promise.all(Array.from({ length: Math.min(JOBS, queue.length) }, async () => {
  while (queue.length) {
    const it = queue.shift();
    try { results.push(await runIdea(it)); } catch (e) { console.log(`${it.id}: ERROR ${e.stack}`); results.push({ id: it.id, ok: false, error: String(e.message) }); }
  }
}));
const summary = {
  model: MODEL,
  ideas: results.length,
  ok: results.filter((r) => r.ok).length,
  firstTry: results.filter((r) => r.ok && r.attempts.length === 1).length,
  cost: results.reduce((a, r) => a + (r.cost || 0), 0),
  medianSeconds: results.map((r) => r.seconds || 0).sort((a, b) => a - b)[Math.floor(results.length / 2)],
  results: results.map((r) => ({ id: r.id, ok: r.ok, title: r.title, attempts: r.attempts?.length, cost: r.cost, seconds: r.seconds, stages: r.attempts?.map((a) => a.stage), reference: r.metrics?.reference?.winRate, weak: r.metrics?.weak?.winRate, idle: r.metrics?.idle?.winRate })),
};
await fs.writeFile(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 2));
console.log(JSON.stringify({ ...summary, results: undefined }));
