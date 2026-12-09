// Spawns sim-worker.js in a permission-restricted child process with a hard
// timeout, and fans jobs out over several workers.
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const WORKER = path.join(here, 'sim-worker.js');

export function defaultWorkerCount(requested) {
  if (requested && requested > 0) return requested;
  return Math.max(1, Math.min(8, os.cpus().length - 1));
}

export function runSandboxed(job, { gameDir, timeoutMs = 20000 }) {
  return new Promise((resolve) => {
    const args = [
      '--permission',
      `--allow-fs-read=${here}`,
      `--allow-fs-read=${path.resolve(gameDir)}`,
      WORKER,
    ];
    const child = spawn(process.execPath, args, { stdio: ['pipe', 'pipe', 'pipe'], env: { PATH: process.env.PATH } });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish({ ok: false, error: `timeout after ${timeoutMs} ms (killed)`, timeout: true });
    }, timeoutMs);
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', (e) => finish({ ok: false, error: `spawn failed: ${e.message}` }));
    child.on('close', (code) => {
      if (settled) return;
      try {
        finish(JSON.parse(stdout));
      } catch {
        finish({ ok: false, error: `worker exited ${code} without valid output: ${stderr.slice(0, 400)}` });
      }
    });
    child.stdin.end(JSON.stringify({ ...job, logicPath: path.resolve(gameDir, 'logic.js') }));
  });
}

// Split `runs` across workers; each chunk is its own sandboxed process.
// - All runs of one seed go to the same chunk and seeds are dealt round-robin,
//   so every chunk gets the same mix of player tiers (dealing single runs
//   round-robin put every slow "reference" game in one process).
// - A chunk holds at most `maxRunsPerProcess` runs; extra chunks queue for a
//   free worker. The timeout covers one process, so it must not grow with
//   the number of seeds.
// - Results come back in the order of `runs`, whatever the chunking.
export const MAX_RUNS_PER_PROCESS = 60;

export async function runMany(baseJob, runs, { gameDir, workers, timeoutMs, maxRunsPerProcess = MAX_RUNS_PER_PROCESS }) {
  const n = Math.min(defaultWorkerCount(workers), runs.length || 1);
  const bySeed = new Map();
  runs.forEach((r, i) => {
    if (!bySeed.has(r.seed)) bySeed.set(r.seed, []);
    bySeed.get(r.seed).push(i);
  });
  const perSeed = Math.max(1, Math.round(runs.length / Math.max(1, bySeed.size)));
  const seedsPerChunk = Math.max(1, Math.min(Math.ceil(bySeed.size / n), Math.floor(maxRunsPerProcess / perSeed)));
  const chunkCount = Math.max(1, Math.ceil(bySeed.size / seedsPerChunk));
  const chunks = Array.from({ length: chunkCount }, () => []);
  [...bySeed.values()].forEach((idx, k) => chunks[k % chunkCount].push(...idx));

  const outs = new Array(chunkCount);
  let next = 0;
  const worker = async () => {
    while (next < chunkCount) {
      const c = next++;
      outs[c] = await runSandboxed({ ...baseJob, kind: 'runs', runs: chunks[c].map((i) => runs[i]) }, { gameDir, timeoutMs });
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, chunkCount) }, worker));

  const results = new Array(runs.length);
  const errors = [];
  outs.forEach((o, c) => {
    if (o.ok) chunks[c].forEach((i, j) => { results[i] = o.results[j]; });
    else {
      errors.push(o.error);
      for (const i of chunks[c]) results[i] = { seed: runs[i].seed, tier: runs[i].tier, crash: o.error };
    }
  });
  return { results, errors };
}
