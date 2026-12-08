// MCP server (stdio, JSON-RPC 2.0, tools only) so Claude Code, Codex or any
// MCP client can drive glf on ONE project, fixed when the server starts:
//   glf mcp --project <dir>
// Tools never take file paths, so a client cannot reach outside the project.
//
// What the agent sees is what an improver sees plus run summaries: the dev
// public view, accepted versions and reports. There is no held-out eval tool:
// held-out seeds stay the human's final check (a run's report shows held-out
// totals only after the run).
//
// Long work does not block a call: glf_loop_start launches `glf loop` as a
// detached process and returns; glf_loop_status / glf_loop_stop / glf_report
// follow it.
import { spawn, spawnSync } from 'node:child_process';
import { promises as fs, existsSync, openSync, readFileSync } from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { loadProject } from '../project.js';
import { generate } from '../generator/index.js';
import { evaluate, publicView, evaluatorFingerprint } from '../evaluator/index.js';
import { buildReport } from '../report/html.js';
import { readJson, readJsonl, round } from '../core/util.js';
import { loadQuestionnaire, readRatings, summarizeRatings, agreement } from '../rating/index.js';
import { judgeEdits, HUMAN_OWNED, EDITABLE } from '../producer/edits.js';

const GLF = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'bin', 'glf.js');
export const SERVER_INFO = { name: 'glf', version: '0.1.0' };
const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

// ------------------------------------------------------------ helpers

const text = (value) => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] });
const fail = (message) => ({ content: [{ type: 'text', text: message }], isError: true });

function pidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

async function runningLoop(project) {
  const lock = path.join(project.glfDir, 'loop.lock');
  if (!existsSync(lock)) return null;
  const { pid, since } = await readJson(lock);
  return pidAlive(pid) ? { pid, since } : null;
}

async function runDirs(project) {
  const dir = path.join(project.glfDir, 'runs');
  if (!existsSync(dir)) return [];
  return (await fs.readdir(dir)).sort().map((d) => path.join(dir, d));
}

function cli(project, args) {
  const r = spawnSync(process.execPath, [GLF, ...args, '--project', project.root], { encoding: 'utf8', timeout: 10 * 60 * 1000 });
  return { ok: r.status === 0, out: `${r.stdout || ''}${r.stderr || ''}`.trim() };
}

function compactSummary(s) {
  const loss = (v) => (v ? round(v.loss) : null);
  return {
    runId: s.runId,
    evaluator: s.evaluatorFingerprint,
    stopReason: s.stopReason,
    improver: s.improver,
    rounds: s.iterations,
    accepted: s.accepted,
    loss: { devInitial: loss(s.initial.dev), devFinal: loss(s.final.dev), heldoutInitial: loss(s.initial.heldout), heldoutFinal: loss(s.final.heldout) },
    targets: s.final.dev.targets.map((t, i) => ({ goal: t.goal, metric: t.metric, initial: s.initial.dev.targets[i].value, final: t.value, heldout: s.final.heldout?.targets?.[i]?.value ?? null, met: t.met, min: t.min, max: t.max })),
    guardrails: s.final.dev.guardrails,
    paramsChanged: Object.fromEntries(Object.entries(s.final.params).filter(([k, v]) => s.initial.params?.[k] !== v).map(([k, v]) => [k, `${s.initial.params?.[k]} -> ${v}`])),
    atBound: s.atBound,
    overfitWarning: s.overfitWarning,
    ratings: s.ratings ? { initial: s.ratings.initial?.mean ?? null, final: s.ratings.final?.mean ?? null, delta: s.ratings.delta, notes: s.ratings.final?.notes, skipped: s.ratings.skipped, error: s.ratings.error } : null,
    cost: s.cost,
    minutes: s.minutes,
  };
}

// ------------------------------------------------------------ tools

const TOOLS = [
  {
    name: 'glf_status',
    description: 'Overview of the glf project this server is bound to: current parameters and ranges, locks, the brief, accepted versions, whether a loop is running, and the latest run.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(project) {
      const runs = await runDirs(project);
      const last = [...runs].reverse().find((d) => existsSync(path.join(d, 'summary.json')));
      const lastSummary = last ? await readJson(path.join(last, 'summary.json')) : null;
      // the evaluator code and eval.config.json are the human's: a change
      // between runs should be one the human made
      const fingerprint = await evaluatorFingerprint(project.evalConfig);
      const evaluator = { fingerprint, lastRun: lastSummary?.evaluatorFingerprint ?? null };
      if (evaluator.lastRun && evaluator.lastRun !== fingerprint) evaluator.warning = 'the evaluator or eval.config.json changed since the last run: tell the human; only they should change these';
      return text({
        project: project.root,
        params: project.params,
        ranges: Object.fromEntries(Object.entries(project.schema.params).map(([k, s]) => [k, `${s.min}..${s.max} step ${s.step} (${s.unit})`])),
        locked: project.locks.params || [],
        brief: project.brief,
        acceptedVersions: (await history(project)).length,
        loopRunning: await runningLoop(project),
        evaluator,
        latestRun: lastSummary ? compactSummary(lastSummary) : null,
      });
    },
  },
  {
    name: 'glf_eval',
    description: 'Evaluate the current version on the development seeds: the scripted players play it in the sandbox. Returns each experience target (value, band, met), each guardrail (value, limit, ok) and the loss (0 = all targets met). Held-out seeds are not available here.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(project) {
      const cand = await generate({ project, params: project.params, origin: { by: 'human', note: 'mcp eval' } });
      if (!cand.ok) return fail(`the current version fails its self-check: ${cand.selfCheck.checks.filter((c) => !c.pass).map((c) => `${c.name}: ${c.detail}`).join('; ')}`);
      const report = await evaluate({ candidate: cand, evalConfig: project.evalConfig, seedSet: 'dev', secret: project.secret, cacheDir: path.join(project.glfDir, 'evals') });
      return text({ build: cand.id, ...publicView(report) });
    },
  },
  {
    name: 'glf_loop_start',
    description: 'Start an improvement loop in the background (improver -> build -> scripted playtest -> paired judge; accepted versions are committed and tagged). Returns at once; follow it with glf_loop_status and read the result with glf_report. The llm improver spends money: always pass a budget the human agreed to (in the provider\'s currency, e.g. CNY for DeepSeek).',
    inputSchema: {
      type: 'object',
      properties: {
        iterations: { type: 'integer', minimum: 1, maximum: 200, description: 'max rounds (default 20)' },
        minutes: { type: 'integer', minimum: 1, maximum: 600, description: 'max minutes (default 30)' },
        improver: { type: 'string', enum: ['rule', 'llm'], description: 'rule needs no key; llm uses the provider' },
        provider: { type: 'string', enum: ['deepseek', 'anthropic', 'claude-cli', 'mock'] },
        model: { type: 'string' },
        effort: { type: 'string' },
        budget: { type: 'number', minimum: 0, description: 'spending cap for paid calls; required for improver llm or rate > 0' },
        rate: { type: 'integer', minimum: 0, maximum: 5, description: 'AI raters scoring the initial and final versions (default 0)' },
      },
      additionalProperties: false,
    },
    async run(project, a) {
      const running = await runningLoop(project);
      if (running) return fail(`a loop is already running (pid ${running.pid}, since ${running.since}); use glf_loop_status or glf_loop_stop`);
      const paid = a.improver === 'llm' || (a.rate || 0) > 0;
      if (paid && !(a.budget > 0)) return fail('this loop makes paid model calls: pass a budget the human agreed to');
      const args = ['loop', '--iterations', String(a.iterations || 20), '--minutes', String(a.minutes || 30), '--improver', a.improver || 'rule'];
      for (const k of ['provider', 'model', 'effort']) if (a[k]) args.push(`--${k}`, a[k]);
      if (a.budget !== undefined) args.push('--budget', String(a.budget));
      if (a.rate) args.push('--rate', String(a.rate));
      const logDir = path.join(project.glfDir, 'mcp');
      await fs.mkdir(logDir, { recursive: true });
      const logFile = path.join(logDir, `loop-${Date.now()}.log`);
      const fd = openSync(logFile, 'a');
      const child = spawn(process.execPath, [GLF, ...args, '--project', project.root], { detached: true, stdio: ['ignore', fd, fd], env: process.env });
      child.unref();
      // Wait until the loop holds its lock, so a bad key, a budget that is too
      // small or a locked project is reported here rather than found later.
      const started = await new Promise((resolve) => {
        let done = false;
        const finish = (v) => { if (!done) { done = true; clearInterval(timer); resolve(v); } };
        child.once('exit', (code) => finish({ exited: code }));
        const timer = setInterval(async () => {
          const lock = await runningLoop(project).catch(() => null);
          if (lock?.pid === child.pid) finish({ ok: true });
        }, 100);
        setTimeout(() => finish({ ok: true, unconfirmed: true }), 15000);
      });
      const rel = path.relative(project.root, logFile);
      if (started.exited === 0) return text({ started: true, finished: true, pid: child.pid, command: `glf ${args.join(' ')}`, log: rel, next: 'read glf_report' });
      if (started.exited !== undefined) return fail(`the loop exited at once (code ${started.exited}):\n${readFileSync(logFile, 'utf8').trim().split('\n').slice(-10).join('\n')}`);
      return text({ started: true, pid: child.pid, command: `glf ${args.join(' ')}`, log: rel, next: 'poll glf_loop_status; when running is false, read glf_report' });
    },
  },
  {
    name: 'glf_loop_status',
    description: 'Is a loop running, and what has it done so far: each round\'s proposed change, verdict and loss, plus the last log lines.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(project) {
      const running = await runningLoop(project);
      const runs = await runDirs(project);
      const current = runs[runs.length - 1];
      const rounds = current && existsSync(path.join(current, 'iterations.jsonl')) ? await readJsonl(path.join(current, 'iterations.jsonl')) : [];
      const logs = existsSync(path.join(project.glfDir, 'mcp')) ? (await fs.readdir(path.join(project.glfDir, 'mcp'))).sort() : [];
      const lastLog = logs.length ? readFileSync(path.join(project.glfDir, 'mcp', logs[logs.length - 1]), 'utf8').trim().split('\n').slice(-8) : [];
      return text({
        running: !!running,
        pid: running?.pid ?? null,
        run: current ? path.basename(current) : null,
        finished: current ? existsSync(path.join(current, 'summary.json')) : null,
        rounds: rounds.map((r) => ({
          round: r.iteration, changes: r.proposal?.changes ?? null, accepted: !!r.decision?.accept,
          reason: r.error || r.decision?.reason, lossBefore: round(r.lossBefore), lossAfter: r.lossAfter === undefined ? null : round(r.lossAfter),
        })),
        log: lastLog,
      });
    },
  },
  {
    name: 'glf_loop_stop',
    description: 'Ask the running loop to stop after its current round (like Ctrl+C). The summary and report are still written.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(project) {
      const running = await runningLoop(project);
      if (!running) return fail('no loop is running');
      process.kill(running.pid, 'SIGINT');
      return text({ stopping: true, pid: running.pid });
    },
  },
  {
    name: 'glf_report',
    description: 'Result of a finished loop run (default: the latest): stop reason, loss on dev and held-out seeds, each target before/after, guardrails, changed parameters, parameters pushed to a range bound (review these), AI panel ratings, cost; plus the path of the HTML report for the human.',
    inputSchema: { type: 'object', properties: { runId: { type: 'string', pattern: '^run-[0-9a-z-]+$' } }, additionalProperties: false },
    async run(project, a) {
      const runs = (await runDirs(project)).filter((d) => existsSync(path.join(d, 'summary.json')));
      const dir = a.runId ? runs.find((d) => path.basename(d) === a.runId) : runs[runs.length - 1];
      if (!dir) return fail(a.runId ? `no finished run ${a.runId}` : 'no finished runs yet');
      const html = await buildReport(dir);
      return text({ ...compactSummary(await readJson(path.join(dir, 'summary.json'))), reportHtml: path.relative(project.root, html) });
    },
  },
  {
    name: 'glf_judge_edits',
    description: `Judge your uncommitted edits to the game (${EDITABLE.join(', ')}) against the last committed version, with the same frozen evaluator and paired judge the loop uses: accept or reject, with targets and guardrails before and after. With commit: true an accepted edit is committed and tagged as a new version; a rejected one is left in the working tree for you to revise or undo. Edits to the human's files (${HUMAN_OWNED.join(', ')}) and to locked parameters or files are refused.`,
    inputSchema: {
      type: 'object',
      properties: {
        commit: { type: 'boolean', description: 'commit and tag if the judge accepts (default false)' },
        message: { type: 'string', maxLength: 200, description: 'what the edit does, for the history' },
      },
      additionalProperties: false,
    },
    async run(project, a) {
      if (await runningLoop(project)) return fail('a loop is running; stop it or wait for it to finish');
      const r = await judgeEdits(project, { commit: !!a.commit, message: a.message || '' });
      if (!r.before) return text(r);
      const pair = r.after.targets.map((t, i) => ({ metric: t.metric, before: r.before.targets[i].value, after: t.value, min: t.min, max: t.max, met: t.met }));
      return text({ accept: r.accept, reason: r.reason, stage: r.stage, committed: r.committed, version: r.version, changed: r.changed, loss: { before: round(r.before.loss), after: round(r.after.loss) }, targets: pair, guardrails: r.after.guardrails, guardrailFailures: r.guardrailFailures });
    },
  },
  {
    name: 'glf_history',
    description: 'Accepted versions (git tags glf/vN): who or what accepted each and why.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(project) {
      return text(await history(project));
    },
  },
  {
    name: 'glf_baseline',
    description: 'Accept the human\'s manual edits to params.json or game/ as a new version (a human decision, not judged) and re-baseline. Call only when the human asks for it.',
    inputSchema: { type: 'object', properties: { message: { type: 'string', minLength: 1, maxLength: 200 } }, required: ['message'], additionalProperties: false },
    async run(project, a) {
      if (await runningLoop(project)) return fail('a loop is running; stop it first');
      const r = cli(project, ['baseline', '-m', a.message]);
      return r.ok ? text(r.out) : fail(r.out);
    },
  },
  {
    name: 'glf_rollback',
    description: 'Restore params.json and game/ from an accepted version (tag like glf/v3) and commit. Call only when the human asks for it.',
    inputSchema: { type: 'object', properties: { tag: { type: 'string', pattern: '^glf/v[0-9]+$' } }, required: ['tag'], additionalProperties: false },
    async run(project, a) {
      if (await runningLoop(project)) return fail('a loop is running; stop it first');
      const r = cli(project, ['rollback', a.tag]);
      return r.ok ? text(r.out) : fail(r.out);
    },
  },
  {
    name: 'glf_rate_summary',
    description: 'Playtest panel ratings per version (AI raters and, once imported, human testers) and how well AI and human ratings agree.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(project) {
      const q = await loadQuestionnaire(project);
      const all = await readRatings(project);
      return text({ questionnaire: q.version, questions: q.questions.map((x) => ({ id: x.id, text: x.text })), builds: summarizeRatings(all, q), agreement: agreement(all, q) });
    },
  },
];

async function history(project) {
  const dir = path.join(project.root, 'history');
  if (!existsSync(dir)) return [];
  const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.json')).sort();
  const out = [];
  for (const f of files) {
    const h = await readJson(path.join(dir, f));
    out.push({ tag: `glf/v${h.version}`, build: h.candidate, by: h.runId ? `loop ${h.runId} round ${h.iteration}` : h.by === 'edits' ? 'judged edits' : 'human', reason: h.decision?.reason || h.note || '' });
  }
  return out;
}

// The subset of JSON Schema the tool inputs use: object of scalars.
export function checkArgs(schema, args) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return ['arguments must be an object'];
  const out = [];
  const props = schema.properties || {};
  for (const k of schema.required || []) if (args[k] === undefined) out.push(`${k} is required`);
  for (const [k, v] of Object.entries(args)) {
    const p = props[k];
    if (!p) { if (schema.additionalProperties === false) out.push(`unknown argument ${k}`); continue; }
    const type = p.type === 'integer' ? (Number.isInteger(v) ? 'integer' : typeof v) : typeof v;
    if (type !== p.type) { out.push(`${k} must be ${p.type}`); continue; }
    if (p.enum && !p.enum.includes(v)) out.push(`${k} must be one of ${p.enum.join(', ')}`);
    if (p.minimum !== undefined && v < p.minimum) out.push(`${k} must be >= ${p.minimum}`);
    if (p.maximum !== undefined && v > p.maximum) out.push(`${k} must be <= ${p.maximum}`);
    if (p.minLength !== undefined && v.length < p.minLength) out.push(`${k} is too short`);
    if (p.maxLength !== undefined && v.length > p.maxLength) out.push(`${k} is too long`);
    if (p.pattern && !new RegExp(p.pattern).test(v)) out.push(`${k} must match ${p.pattern}`);
  }
  return out;
}

// ------------------------------------------------------------ protocol

// One JSON-RPC message in, one response (or null for notifications) out.
// The project is reloaded for every tool call, so edits and accepted
// versions made outside the server are always seen.
export function createMcpServer({ projectDir }) {
  const tools = new Map(TOOLS.map((t) => [t.name, t]));
  return {
    async handle(msg) {
      const { id, method, params } = msg || {};
      const isRequest = id !== undefined && id !== null;
      const reply = (result) => (isRequest ? { jsonrpc: '2.0', id, result } : null);
      const error = (code, message) => (isRequest ? { jsonrpc: '2.0', id, error: { code, message } } : null);
      if (!msg || msg.jsonrpc !== '2.0' || typeof method !== 'string') return error(-32600, 'invalid request');
      switch (method) {
        case 'initialize': {
          const asked = params?.protocolVersion;
          return reply({
            protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
            capabilities: { tools: { listChanged: false } },
            serverInfo: SERVER_INFO,
            instructions: 'glf tunes a web game toward the experience goals in the project brief. Start with glf_status and glf_eval; run glf_loop_start (with a budget the human agreed to for paid models), poll glf_loop_status, then explain glf_report in plain words. To change the game\'s code or level yourself, edit the files and call glf_judge_edits: the judge, not you, decides whether the edit is better. Parameters pushed to a range bound and guardrail failures deserve the human\'s attention. Do not call glf_baseline or glf_rollback unless the human asks.',
          });
        }
        case 'notifications/initialized':
        case 'notifications/cancelled':
          return null;
        case 'ping':
          return reply({});
        case 'tools/list':
          return reply({ tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
        case 'tools/call': {
          const tool = tools.get(params?.name);
          if (!tool) return error(-32602, `unknown tool ${params?.name}`);
          const args = params.arguments || {};
          const problems = checkArgs(tool.inputSchema, args);
          if (problems.length) return reply(fail(`invalid arguments: ${problems.join('; ')}`));
          try {
            const project = await loadProject(projectDir);
            return reply(await tool.run(project, args));
          } catch (e) {
            return reply(fail(`${e.code ? `[${e.code}] ` : ''}${e.message}`));
          }
        }
        default:
          return error(-32601, `method not found: ${method}`);
      }
    },
  };
}

// Newline-delimited JSON-RPC over stdin/stdout. Requests are answered in
// order of completion; stdout carries protocol messages only.
export async function serveStdio({ projectDir }) {
  const server = createMcpServer({ projectDir });
  const rl = readline.createInterface({ input: process.stdin });
  const send = (m) => process.stdout.write(`${JSON.stringify(m)}\n`);
  const pending = new Set();
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }); return; }
    const p = server.handle(msg).then((res) => { if (res) send(res); });
    pending.add(p);
    p.finally(() => pending.delete(p));
  });
  await new Promise((resolve) => rl.on('close', resolve));
  await Promise.allSettled([...pending]);
}
