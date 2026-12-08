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
