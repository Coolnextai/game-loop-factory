import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { generate } from '../src/generator/index.js';
import { browserCheck } from '../src/evaluator/browser.js';
import { makeProject } from './helpers.js';

let hasPlaywright = true;
try { createRequire(import.meta.url)('playwright'); } catch { hasPlaywright = false; }

test('browser build loads cleanly and matches the Node simulation hash', { skip: !hasPlaywright && 'playwright not installed' }, async () => {
  const project = await makeProject();
  const cand = await generate({ project, params: project.params });
  const r = await browserCheck(cand, {});
  assert.deepEqual(r.consoleErrors, []);
  assert.equal(r.parity, true, `node ${r.nodeHash} vs browser ${r.browserHash}`);
  assert.equal(r.ok, true);
});
