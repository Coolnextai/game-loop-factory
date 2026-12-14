import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { runSandboxed } from '../src/evaluator/sandbox.js';
import { tempDir } from './helpers.js';

const level = { grid: ['#####', '#S.E#', '#####'] };

async function gameWith(logicSource) {
  const dir = await tempDir('glf-sbx-');
  await fs.writeFile(path.join(dir, 'logic.js'), logicSource);
  return dir;
}

test('an infinite loop in candidate code is killed by the timeout', async () => {
  const dir = await gameWith(`
    export const meta = {}; export function init() { return {}; }
    export function step() { for (;;) {} }
    export function observe() { return {}; } export function status() { return 'running'; }
    export function hashState() { return '0'; } export function selfTests() { return []; }`);
  const t0 = Date.now();
  const r = await runSandboxed({ kind: 'selfcheck', params: {}, level }, { gameDir: dir, timeoutMs: 1500 });
  assert.equal(r.ok, false);
  assert.equal(r.timeout, true);
  assert.ok(Date.now() - t0 < 6000);
});

test('candidate code cannot read files outside its folder', async () => {
  const dir = await gameWith(`
    import { readFileSync } from 'node:fs';
    export const leaked = (() => { try { return readFileSync('/etc/hostname', 'utf8'); } catch (e) { return 'DENIED:' + e.code; } })();
    export const meta = {}; export function init() { return {}; } export function step() {}
    export function observe() { return {}; } export function status() { return 'won'; }
    export function hashState() { return leaked; } export function selfTests() { return []; }`);
  const r = await runSandboxed({ kind: 'trace', params: {}, level, seed: 1, actions: [] }, { gameDir: dir });
  assert.equal(r.ok, true);
  assert.match(r.hash, /^DENIED:ERR_ACCESS_DENIED/);
});

test('candidate code cannot write files', async () => {
  const dir = await gameWith(`
    import { writeFileSync } from 'node:fs';
    let res = 'WROTE'; try { writeFileSync(new URL('./pwned.txt', import.meta.url), 'x'); } catch (e) { res = 'DENIED:' + e.code; }
    export const meta = {}; export function init() { return {}; } export function step() {}
    export function observe() { return {}; } export function status() { return 'won'; }
    export function hashState() { return res; } export function selfTests() { return []; }`);
  const r = await runSandboxed({ kind: 'trace', params: {}, level, seed: 1, actions: [] }, { gameDir: dir });
  assert.match(r.hash, /^DENIED:/);
});

test('runMany: same results whatever the chunking, in input order, never one huge process', { timeout: 120000 }, async () => {
  const { makeProject } = await import('./helpers.js');
  const { generate } = await import('../src/generator/index.js');
  const { runMany } = await import('../src/evaluator/sandbox.js');
  const project = await makeProject();
  const cand = await generate({ project, params: project.params });
  const runs = [];
  for (let s = 1; s <= 40; s++) for (const tier of ['idle', 'weak', 'reference']) runs.push({ seed: 7000 + s, tier });
  const job = { params: cand.params, level: cand.level, stuckTicks: 300 };
  const a = await runMany(job, runs, { gameDir: cand.dir, workers: 3, timeoutMs: 20000 });
  // 120 runs, at most 9 per process: 14 processes of 3 seeds each, queued over 2 workers
  const b = await runMany(job, runs, { gameDir: cand.dir, workers: 2, timeoutMs: 20000, maxRunsPerProcess: 9 });
  assert.equal(a.errors.length + b.errors.length, 0);
  for (const out of [a, b]) out.results.forEach((r, i) => { assert.equal(r.seed, runs[i].seed); assert.equal(r.tier, runs[i].tier); });
  assert.deepEqual(b.results.map((r) => r.hash), a.results.map((r) => r.hash));
});
