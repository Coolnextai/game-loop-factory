// Comparison table over ds/cmp/<run>/.glf/runs/*/summary.json
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
const rows = [];
for (const name of fs.readdirSync(dir).sort()) {
  const runs = path.join(dir, name, '.glf', 'runs');
  if (!fs.existsSync(runs)) continue;
  for (const r of fs.readdirSync(runs)) {
    const sf = path.join(runs, r, 'summary.json');
    if (!fs.existsSync(sf)) { rows.push({ name, status: 'running' }); continue; }
    const s = JSON.parse(fs.readFileSync(sf, 'utf8'));
    const iters = fs.readFileSync(path.join(runs, r, 'iterations.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
    const firstZero = iters.find((x) => x.decision?.accept && x.lossAfter < 0.02)?.iteration ?? null;
    const ledgerFile = path.join(dir, name, '.glf', 'ledger.jsonl');
    const ledger = fs.existsSync(ledgerFile) ? fs.readFileSync(ledgerFile, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : [];
    const costToDone = firstZero ? +ledger.slice(0, firstZero).reduce((a, e) => a + (e.cost || 0), 0).toFixed(4) : null;
    const llmMs = iters.filter((x) => x.durationMs).map((x) => x.durationMs);
    rows.push({
      name,
      improver: s.improver,
      iters: s.iterations,
      accepted: s.accepted,
      devFinal: s.final.dev.loss,
      heldFinal: s.final.heldout.loss,
      gap: +(s.final.heldout.loss - s.final.dev.loss).toFixed(3),
      firstZero,
      costToDone,
      cost: s.cost.amount !== undefined ? `${s.cost.currency} ${s.cost.amount}` : '-',
      minutes: s.minutes,
      secPerIter: llmMs.length ? +(llmMs.reduce((a, b) => a + b, 0) / llmMs.length / 1000).toFixed(1) : null,
      predAcc: s.scorecard.predictionAccuracy,
      stop: s.stopReason,
      finalParams: s.final.params,
    });
  }
}
if (process.argv[3] === '--json') console.log(JSON.stringify(rows, null, 1));
else console.table(rows.map(({ finalParams, stop, ...r }) => r));
