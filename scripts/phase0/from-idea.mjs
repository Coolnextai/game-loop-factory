// Phase 0a spike: one sentence -> a new grid game, written whole by an LLM.
// For each idea: scaffold a project, ask the model for rules + level + params +
// GAME.md, build it with the normal generator self-check, run the frozen
// evaluator on the dev seeds and the browser check, feed failures back (up to
// --attempts tries). Writes <out>/<id>/result.json and <out>/summary.json.
//
//   DEEPSEEK_API_KEY=... node scripts/phase0/from-idea.mjs --ideas scripts/phase0/ideas.json --out <dir>
//     [--model deepseek-flash] [--effort high] [--attempts 3] [--only a,b] [--jobs 5] [--budget 20 (CNY)]
//     [--fake: use Spark Courier's own files as the answer, to test the pipeline offline]
//     [--normalize: apply the wish pipeline's mechanical repairs before the gates]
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
const EFFORT = args.effort || 'high'; // DeepSeek reasoning_effort; phase 0 used high
const BUDGET = Number(args.budget || 20); // CNY, whole run
const ideas = JSON.parse(await fs.readFile(path.resolve(args.ideas || 'ideas.json'), 'utf8'))
  .filter((x) => !args.only || String(args.only).split(',').includes(x.id));

// prompt, files and gates now live in the grid family (src/families/grid);
// this script keeps phase 0's batch loop and its per-attempt records
const grid = await import(`${REPO}/src/families/grid/index.js`);
const example = await grid.exampleAnswer();

let spent = 0;

const pick = (m) => m && { winRate: m.winRate, deathRate: m.deathRate, timeoutRate: m.timeoutRate, timeUsedRatio: m.timeUsedRatio, collectedMean: m.collectedMean, pressureShare: m.pressureShare };

async function runIdea({ id, idea }) {
  const dir = path.join(OUT, id);
  const resultFile = path.join(dir, 'result.json');
  if (existsSync(resultFile)) return JSON.parse(await fs.readFile(resultFile, 'utf8'));
  if (existsSync(dir)) await fs.rm(dir, { recursive: true, force: true });
  await initProject(dir, 'spark-courier');
  const provider = createProvider('deepseek', { model: MODEL, effort: EFFORT });
  const t0 = Date.now();
  const result = { id, idea, model: MODEL, effort: EFFORT, attempts: [], ok: false, cost: 0, llmSeconds: 0 };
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
        ? { data: { ...example, notes: 'fake' }, usage: { cost: 0 } }
        : await provider.json({ system: grid.system, prompt: await grid.buildPrompt({ wish: idea, previous, problems }), schema: grid.schema, label: 'from-idea' });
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
    if (args.normalize) {
      const norm = grid.normalizeAnswer(ans);
      ans = norm.answer;
      a.fixes = norm.fixes;
    }
    a.outputChars = ans.logic_js.length;
    result.title = ans.title;
    previous = ans;
    await fs.writeFile(path.join(dir, `answer-${attempt}.json`), JSON.stringify(ans, null, 2));

    a.stage = 'files';
    problems = await grid.writeGameFiles(dir, ans);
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
