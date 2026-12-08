import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { generate, readSources, policyViolations, validateParams } from '../src/generator/index.js';
import { makeProject } from './helpers.js';

test('policy check rejects nondeterminism and host access, ignores comments', () => {
  assert.deepEqual(policyViolations('// no Math.random here\nconst x = 1;'), []);
  assert.ok(policyViolations('const r = Math.random();').some((v) => v.includes('Math.random')));
  assert.ok(policyViolations('const t = Date.now();').length > 0);
  assert.ok(policyViolations("import fs from 'node:fs';").length > 0);
  assert.ok(policyViolations('fetch("x")').length > 0);
});

test('param validation enforces schema ranges and integers', () => {
  const schema = { params: { a: { type: 'int', min: 0, max: 10 } } };
  assert.deepEqual(validateParams({ a: 5 }, schema), []);
  assert.equal(validateParams({ a: 11 }, schema).length, 1);
  assert.equal(validateParams({ a: 2.5 }, schema).length, 1);
  assert.equal(validateParams({ a: 1, b: 2 }, schema).length, 1);
});

test('builds are content-addressed and cached', async () => {
  const project = await makeProject();
  const a = await generate({ project, params: project.params });
  const b = await generate({ project, params: project.params });
  assert.equal(a.ok, true);
  assert.equal(a.id, b.id);
  assert.equal(b.cacheHit, true);
  const c = await generate({ project, params: { ...project.params, drone_speed: project.params.drone_speed - 10 } });
  assert.notEqual(c.id, a.id);
  const manifest = JSON.parse(await fs.readFile(path.join(a.dir, 'manifest.json'), 'utf8'));
  assert.ok(manifest.provenance.some((p) => p.path === 'vendor/three.module.js' && p.license === 'MIT'));
});

test('locked params and forbidden code fail the self-check', async () => {
  const project = await makeProject();
  const baseline = { params: project.params, files: await readSources(project.gameDir) };
  const locked = await generate({ project, params: { ...project.params, cells_required: 3 }, baseline });
  assert.equal(locked.ok, false);
  assert.ok(locked.selfCheck.checks.some((c) => c.detail.includes('locked param cells_required')));

  const src = baseline.files['logic.js'].replace('return rngNext(state) % n;', 'return Math.floor(Math.random() * n);');
  const bad = await generate({ project, params: project.params, overrides: { 'logic.js': src }, baseline });
  assert.equal(bad.ok, false);
  assert.ok(bad.selfCheck.checks.some((c) => c.detail.includes('Math.random')));
});

test('a logic change that breaks its own rule tests is rejected', async () => {
  const project = await makeProject();
  const files = await readSources(project.gameDir);
  const src = files['logic.js'].replace('pl.hp--;', 'pl.hp -= 0;');
  const cand = await generate({ project, params: project.params, overrides: { 'logic.js': src } });
  assert.equal(cand.ok, false);
  assert.ok(cand.selfCheck.checks.some((c) => c.name.startsWith('selfTests') && !c.pass));
});
