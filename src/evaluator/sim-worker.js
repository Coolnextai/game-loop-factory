// Runs candidate logic inside a locked-down child process.
// Started by sandbox.js with Node's permission model: it may read only the
// evaluator folder and the candidate's game folder; no writes, no child
// processes, no workers. The parent kills it on timeout (infinite loops in
// generated code end here, not in the loop process).
import { pathToFileURL } from 'node:url';
import { createAgent } from './agents.js';

const REQUIRED_EXPORTS = ['meta', 'init', 'step', 'observe', 'status', 'hashState', 'selfTests'];

async function readStdin() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function runOne(logic, job, seed, tier) {
  const state = logic.init(job.params, job.level, seed);
  const agent = createAgent(tier, seed * 31 + tier.length);
  const limit = (state.timeLimitTicks ?? 1e5) + 30;
  let ticks = 0;
  let lastTile = '';
  let lastMoveTick = 0;
  let stuck = false;
  // Experience signals, read from the observation contract only:
  //   pressure   ticks with at least one active enemy chasing the player
  //   active     sum over ticks of the share of enemies that are active
  //   invuln     ticks the player cannot be hurt
  let pressureTicks = 0;
  let activeSum = 0;
  let invulnTicks = 0;
  const t0 = performance.now();
  while (logic.status(state) === 'running' && ticks < limit) {
    const obs = logic.observe(state);
    const enemies = obs.enemies || [];
    if (enemies.some((e) => e.active && e.chasing)) pressureTicks++;
    activeSum += enemies.length ? enemies.filter((e) => e.active).length / enemies.length : 0;
    if (obs.player.invuln > 0) invulnTicks++;
    const action = agent.act(obs);
    logic.step(state, action);
    ticks++;
    if (tier === 'reference') {
      const key = obs.player.tile.join(',');
      if (key !== lastTile) { lastTile = key; lastMoveTick = ticks; }
      if (ticks - lastMoveTick > job.stuckTicks) stuck = true;
    }
  }
  const elapsed = performance.now() - t0;
  const o = logic.observe(state);
  return {
    seed,
    tier,
    status: o.status,
    endReason: o.status === 'running' ? 'no-termination' : o.endReason,
    ticks,
    timeLimitTicks: o.timeLimitTicks,
    hpLost: o.player.maxHp - o.player.hp,
    collected: o.collected,
    required: o.required,
    stuck,
    pressureShare: ticks ? pressureTicks / ticks : 0,
    enemyActiveShare: ticks ? activeSum / ticks : 0,
    invulnShare: ticks ? invulnTicks / ticks : 0,
    msPerTick: ticks ? elapsed / ticks : 0,
    hash: logic.hashState(state),
  };
}

async function main() {
  const job = await readStdin();
  const logic = await import(pathToFileURL(job.logicPath).href);
  const missing = REQUIRED_EXPORTS.filter((k) => !(k in logic));
  if (missing.length) {
    process.stdout.write(JSON.stringify({ ok: false, error: `missing exports: ${missing.join(', ')}` }));
    return;
  }

  if (job.kind === 'runs') {
    const results = [];
    for (const r of job.runs) {
      try {
        results.push(runOne(logic, job, r.seed, r.tier));
      } catch (e) {
        results.push({ seed: r.seed, tier: r.tier, crash: String(e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e) });
      }
    }
    process.stdout.write(JSON.stringify({ ok: true, results }));
    return;
  }

  if (job.kind === 'selfcheck') {
    const report = { ok: true, checks: [] };
    const add = (name, pass, detail = '') => {
      report.checks.push({ name, pass, detail });
      if (!pass) report.ok = false;
    };
    // 1. smoke: 50 ticks with no input, must not throw, must be fast
    try {
      const s = logic.init(job.params, job.level, 1);
      const t0 = performance.now();
      for (let i = 0; i < 50; i++) logic.step(s, { dir: 0 });
      const ms = (performance.now() - t0) / 50;
      add('smoke: 50 idle ticks run', true);
      add('smoke: < 5 ms per tick', ms < 5, `${ms.toFixed(3)} ms`);
    } catch (e) {
      add('smoke: 50 idle ticks run', false, String(e && e.message));
    }
    // 2. determinism: same seed + inputs twice -> same hash
    try {
      const run = () => {
        const s = logic.init(job.params, job.level, 12345);
        for (let i = 0; i < 400; i++) logic.step(s, { dir: 1 + (i % 4), dash: i % 37 === 0 });
        return logic.hashState(s);
      };
      const a = run();
      const b = run();
      add('determinism: identical replay hash', a === b, `${a} vs ${b}`);
    } catch (e) {
      add('determinism: identical replay hash', false, String(e && e.message));
    }
    // 3. the module's own rule tests
    try {
      const tests = logic.selfTests();
      const failed = tests.filter((t) => !t.pass);
      add('selfTests: all pass', failed.length === 0, failed.map((t) => `${t.name}: ${t.detail}`).join('; '));
      report.selfTestsFailed = failed.length;
    } catch (e) {
      add('selfTests: all pass', false, String(e && e.message));
      report.selfTestsFailed = 1;
    }
    process.stdout.write(JSON.stringify(report));
    return;
  }

  if (job.kind === 'trace') {
    const s = logic.init(job.params, job.level, job.seed);
    for (const a of job.actions) logic.step(s, a);
    process.stdout.write(JSON.stringify({ ok: true, hash: logic.hashState(s), status: logic.status(s) }));
    return;
  }

  process.stdout.write(JSON.stringify({ ok: false, error: `unknown job kind ${job.kind}` }));
}

main().catch((e) => {
  process.stdout.write(JSON.stringify({ ok: false, error: String(e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : e) }));
});
