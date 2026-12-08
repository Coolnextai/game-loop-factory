// Budget and ledger: every paid call and every expensive step is written to
// .glf/ledger.jsonl before the loop moves on, and the loop asks the budget
// before each paid call ("stop and ask when over budget").
import path from 'node:path';
import { appendJsonl, readJsonl } from '../core/util.js';

export async function createBudget({ glfDir, maxUsd = Infinity, maxMinutes = Infinity, maxIterations = Infinity, runId }) {
  const ledgerFile = path.join(glfDir, 'ledger.jsonl');
  const started = Date.now();
  let usd = 0;
  let calls = 0;
  let iterations = 0;

  const prior = (await readJsonl(ledgerFile)).reduce((a, e) => a + (e.usd || 0), 0);

  return {
    ledgerFile,
    async record(event) {
      usd += event.usd || 0;
      if (event.usd) calls++;
      await appendJsonl(ledgerFile, { ts: new Date().toISOString(), runId, ...event });
    },
    countIteration() { iterations++; },
    get spentUsd() { return usd; },
    get allTimeUsd() { return prior + usd; },
    get iterations() { return iterations; },
    get minutes() { return (Date.now() - started) / 60000; },
    // Average cost per paid call so far, or a conservative first guess.
    estimateNextUsd(firstGuess = 0.25) { return calls ? usd / calls : firstGuess; },
    stopReason({ paidCall = false } = {}) {
      if (iterations >= maxIterations) return 'iteration limit reached';
      if (this.minutes >= maxMinutes) return 'time limit reached';
      if (paidCall && usd + this.estimateNextUsd() > maxUsd) {
        return `budget: spent $${usd.toFixed(2)} of $${maxUsd}; next call would exceed it (paused, raise --budget-usd to continue)`;
      }
      return null;
    },
  };
}
