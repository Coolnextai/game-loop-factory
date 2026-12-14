// Runs games for one job (stdin JSON) with the hand-written reference agent
// or the generic search agent; prints per-game results as JSON.
import { pathToFileURL } from 'node:url';
import { createSearchAgent } from './search-agent.mjs';

const chunks = [];
for await (const c of process.stdin) chunks.push(c);
const job = JSON.parse(Buffer.concat(chunks).toString('utf8'));
const logic = await import(pathToFileURL(job.logicPath).href);
const { createAgent } = await import(pathToFileURL(job.agentsPath).href);
const out = [];
for (const seed of job.seeds) {
  for (const tier of job.tiers) {
    try {
      const state = logic.init(job.params, job.level, seed);
      const agent = tier === 'search' ? createSearchAgent(logic, { ...job.opts, seed, continuation: job.opts.continuation === 'reference' ? () => createAgent('reference', seed) : null }) : createAgent(tier, seed * 31 + tier.length);
      const limit = (state.timeLimitTicks ?? 1e5) + 30;
      let ticks = 0;
      const t0 = performance.now();
      while (logic.status(state) === 'running' && ticks < limit) {
        const obs = logic.observe(state);
        logic.step(state, agent.act(obs, state));
        ticks++;
      }
      const o = logic.observe(state);
      out.push({ seed, tier, status: o.status, endReason: o.status === 'running' ? 'no-termination' : o.endReason, ticks, timeLimitTicks: o.timeLimitTicks, collected: o.collected, required: o.required, hpLost: o.player.maxHp - o.player.hp, ms: performance.now() - t0, steps: agent.stats?.steps ?? 0 });
    } catch (e) {
      out.push({ seed, tier, crash: String(e && e.message) });
    }
  }
}
process.stdout.write(JSON.stringify(out));
