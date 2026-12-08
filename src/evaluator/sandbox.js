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
export async function runMany(baseJob, runs, { gameDir, workers, timeoutMs }) {
  const n = Math.min(defaultWorkerCount(workers), runs.length || 1);
  const chunks = Array.from({ length: n }, () => []);
  runs.forEach((r, i) => chunks[i % n].push(r));
  const outs = await Promise.all(
    chunks.map((chunk) => runSandboxed({ ...baseJob, kind: 'runs', runs: chunk }, { gameDir, timeoutMs })),
  );
  const results = [];
  const errors = [];
  outs.forEach((o, i) => {
    if (o.ok) results.push(...o.results);
    else {
      errors.push(o.error);
      for (const r of chunks[i]) results.push({ seed: r.seed, tier: r.tier, crash: o.error });
    }
  });
  return { results, errors };
}
