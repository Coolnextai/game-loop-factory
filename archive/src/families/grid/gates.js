// The checks a grid game passes before a player sees it, cheapest first
// (the phase-0 gates, docs/06 section 10). They ask "does it work", not "is it
// good": that is the evaluator's targets and the judge, which a wish does not
// wait for.
//   build      generator self-check: contract, forbidden APIs, the game's own selfTests
//   structure  one S and one E, every 'c' and the E reachable, the three structure params exist
//   evaluate   bots on the dev seeds: no crash, every game ends, an idle player loses, fast enough
//   browser    the build loads in Chromium without errors and matches Node (optional)
import path from 'node:path';
import { generate } from '../../generator/index.js';
import { evaluate } from '../../evaluator/index.js';
import { probeStructure } from '../../evaluator/structure.js';

export const STAGES = ['build', 'structure', 'evaluate', 'browser'];

const pick = (m) => m && {
  winRate: m.winRate, deathRate: m.deathRate, timeoutRate: m.timeoutRate,
  timeUsedRatio: m.timeUsedRatio, collectedMean: m.collectedMean, pressureShare: m.pressureShare,
};

/**
 * @param {object} project      loadProject() result
 * @param {object} [o]
 * @param {boolean} [o.browser] run the Chromium check (needs playwright)
 * @param {string} [o.screenshot] where the browser check saves a screenshot
 * @param {(stage:string)=>void} [o.onStage]
 * @param {object} [o.origin]   provenance for the build manifest
 * @returns {Promise<{ok:boolean, stage:string, problems:string[], candidate?:object, metrics?:object, browser?:object}>}
 */
export async function checkGame(project, { browser = true, screenshot, onStage = () => {}, origin = {} } = {}) {
  onStage('build');
  let cand;
  try {
    cand = await generate({ project, params: project.params, origin });
  } catch (e) {
    return { ok: false, stage: 'build', problems: [`build: ${e.message}`] };
  }
  if (!cand.ok) {
    return { ok: false, stage: 'build', candidate: cand, problems: cand.selfCheck.checks.filter((c) => !c.pass).map((c) => `${c.name}: ${c.detail}`) };
  }

  onStage('structure');
  const st = probeStructure(cand.level, cand.params, project.evalConfig.structure);
  if (st.problems.length || st.unreachable.length) {
    return {
      ok: false, stage: 'structure', candidate: cand,
      problems: [...st.problems, ...st.unreachable.map((u) => `tile ${u} (a 'c' or the 'E') is not reachable from S`)],
    };
  }

  onStage('evaluate');
  const rep = await evaluate({ candidate: cand, evalConfig: project.evalConfig, seedSet: 'dev', cacheDir: path.join(project.glfDir, 'cache') });
  const m = rep.metrics;
  const metrics = { idle: pick(m.idle), weak: pick(m.weak), reference: pick(m.reference), perf: m.perf, stability: m.stability, tourTimeRatio: st.tourTimeRatio };
  const problems = [];
  if (m.stability.crashes) {
    const crash = rep.runs.find((r) => r.crash);
    problems.push(`${m.stability.crashes} of ${rep.runs.length} bot games crashed, e.g. ${crash.crash}`);
  }
  if (m.stability.noTermination) problems.push(`${m.stability.noTermination} games did not end by timeLimitTicks + 30 ticks`);
  if (m.idle.winRate > 0.02) problems.push(`a player who never presses anything wins ${Math.round(m.idle.winRate * 100)}% of games; idle must lose`);
  if (m.perf.msPerTickP95 > 2) problems.push(`step is too slow: p95 ${m.perf.msPerTickP95.toFixed(2)} ms per tick (limit 2)`);
  if (problems.length) return { ok: false, stage: 'evaluate', candidate: cand, metrics, problems };

  if (!browser) return { ok: true, stage: 'done', candidate: cand, metrics, problems: [] };

  onStage('browser');
  const { browserCheck } = await import('../../evaluator/browser.js');
  let bc;
  try {
    bc = await browserCheck(cand, { screenshot });
  } catch (e) {
    bc = { ok: false, consoleErrors: [String(e.message)], parity: false, failedSelfTests: [] };
  }
  const b = { ok: bc.ok, parity: bc.parity, errors: bc.consoleErrors, failedSelfTests: bc.failedSelfTests };
  if (!bc.ok) {
    return {
      ok: false, stage: 'browser', candidate: cand, metrics, browser: b,
      problems: [
        ...bc.consoleErrors.map((e) => `browser: ${e}`),
        ...(bc.parity ? [] : ['browser and Node give different state hashes for the same inputs (non-determinism)']),
        ...bc.failedSelfTests.map((t) => `selfTest fails in the browser: ${t}`),
      ],
    };
  }
  return { ok: true, stage: 'done', candidate: cand, metrics, browser: b, problems: [] };
}
