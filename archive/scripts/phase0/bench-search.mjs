// Compare the generic search agent with the hand-written agents on a game.
// Each worker runs in a permission-restricted child process (reads only this
// folder, the game folder and the evaluator's agents).
//   node scripts/phase0/bench-search.mjs --game <dir with logic.js> --params <params.json> --level <level.json> [--seeds 48] [--tiers reference,search] [--opts '{"continuation":"reference","weights":{"margin":500,"chased":800}}'] [--label x] [--save results.jsonl]
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..', '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true]);
  return acc;
}, []));
const gameDir = path.resolve(args.game);
const params = JSON.parse(await fs.readFile(args.params, 'utf8'));
const level = JSON.parse(await fs.readFile(args.level, 'utf8'));
const nSeeds = Number(args.seeds || 48);
const seedBase = Number(args.seedBase || 1);
const tiers = String(args.tiers || 'reference,search').split(',');
const opts = args.opts ? JSON.parse(args.opts) : {};
const workers = Number(args.workers || Math.max(1, os.availableParallelism() - 1));
const seeds = Array.from({ length: nSeeds }, (_, i) => seedBase + i);
const chunks = Array.from({ length: workers }, (_, w) => seeds.filter((_, i) => i % workers === w)).filter((c) => c.length);

function run(chunk) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--permission', `--allow-fs-read=${here}`, `--allow-fs-read=${gameDir}`, `--allow-fs-read=${path.join(REPO, 'src', 'evaluator')}`, path.join(here, 'search-worker.mjs')], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('close', () => { try { resolve(JSON.parse(out)); } catch { reject(new Error(err.slice(0, 500) || 'no output')); } });
    child.stdin.end(JSON.stringify({ logicPath: path.join(gameDir, 'logic.js'), agentsPath: path.join(REPO, 'src', 'evaluator', 'agents.js'), params, level, seeds: chunk, tiers, opts }));
  });
}

const t0 = Date.now();
const results = (await Promise.all(chunks.map(run))).flat();
const median = (xs) => { const s = xs.slice().sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const summary = { game: gameDir, label: args.label || '', seeds: nSeeds, opts, wallSeconds: (Date.now() - t0) / 1000, tiers: {} };
for (const tier of tiers) {
  const rs = results.filter((r) => r.tier === tier);
  const ok = rs.filter((r) => !r.crash);
  const wins = ok.filter((r) => r.status === 'won');
  summary.tiers[tier] = {
    winRate: wins.length / rs.length,
    deathRate: ok.filter((r) => r.status === 'lost' && r.endReason !== 'time').length / rs.length,
    timeoutRate: ok.filter((r) => r.endReason === 'time').length / rs.length,
    timeUsedRatio: median(wins.map((r) => r.ticks / r.timeLimitTicks)),
    collectedMean: ok.reduce((a, r) => a + r.collected, 0) / Math.max(1, ok.length),
    crashes: rs.length - ok.length,
    msPerGame: median(ok.map((r) => r.ms)),
    msPerTick: median(ok.map((r) => r.ms / Math.max(1, r.ticks))),
    crashSample: rs.find((r) => r.crash)?.crash,
  };
}
console.log(JSON.stringify(summary));
if (args.save) await fs.appendFile(args.save, `${JSON.stringify({ ...summary, results })}\n`);
