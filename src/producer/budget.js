// Budget and ledger: every paid call and every expensive step is written to
// .glf/ledger.jsonl before the loop moves on, and the loop asks the budget
// before each paid call ("stop and ask when over budget").
//
// Amounts are in the provider's billing currency (USD for Claude, CNY or USD
// for DeepSeek). A budget only counts ledger entries in its own currency;
// entries from older versions that carry `usd` count as USD.
import path from 'node:path';
import { appendJsonl, readJsonl } from '../core/util.js';

const SYMBOL = { USD: '$', CNY: '¥' };
export const money = (amount, currency = 'USD') => `${SYMBOL[currency] ?? `${currency} `}${Number(amount).toFixed(currency === 'CNY' ? 3 : 4)}`;

const costIn = (e, currency) => {
  if (e.cost !== undefined) return (e.currency || 'USD') === currency ? e.cost : 0;
  return currency === 'USD' ? e.usd || 0 : 0;
};

export async function createBudget({
  glfDir, maxCost = Infinity, currency = 'USD', firstCallEstimate = 0.25,
  maxMinutes = Infinity, maxIterations = Infinity, runId,
}) {
  const ledgerFile = path.join(glfDir, 'ledger.jsonl');
  const started = Date.now();
  let spent = 0;
  let calls = 0;
  let iterations = 0;

  const prior = (await readJsonl(ledgerFile)).reduce((a, e) => a + costIn(e, currency), 0);

  return {
    ledgerFile,
    currency,
    async record(event) {
      const c = costIn(event, currency);
      spent += c;
      if (c) calls++;
      await appendJsonl(ledgerFile, { ts: new Date().toISOString(), runId, ...event });
    },
    countIteration() { iterations++; },
    get spent() { return spent; },
    get allTime() { return prior + spent; },
    get iterations() { return iterations; },
    get minutes() { return (Date.now() - started) / 60000; },
    // Average cost per paid call so far, or the provider's first guess.
    estimateNext() { return calls ? spent / calls : firstCallEstimate; },
    stopReason({ paidCall = false } = {}) {
      if (iterations >= maxIterations) return 'iteration limit reached';
      if (this.minutes >= maxMinutes) return 'time limit reached';
      if (paidCall && spent + this.estimateNext() > maxCost) {
        return `budget: spent ${money(spent, currency)} of ${money(maxCost, currency)}; next call would exceed it (paused, raise --budget to continue)`;
      }
      return null;
    },
  };
}
