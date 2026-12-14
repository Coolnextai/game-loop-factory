// The studio (platform/, plan SU.1): its canvas data comes from the real checks, every project opens a page
// that exists, and the React shell builds.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { studioData } from '../scripts/studio-data.mjs';
import { TRIES } from '../src/act/tries.js';

const d = await studioData({ solve: false });

test('studio: the sample level, every try and the base, each with a page to play and places that exist', () => {
  assert.deepEqual(d.projects.map((p) => p.id), ['harbor', ...TRIES.map((t) => t.id), 'base']);
  for (const p of d.projects) {
    assert.match(p.play, /^act\//, p.name);
    assert.ok(p.wish.length > 10, `${p.name}: no wish`);
    assert.ok(p.modules.length > 0, `${p.name}: no gameplay on`);
    if (p.img) assert.ok(fs.existsSync(new URL(`../docs/img/act/${path.basename(p.img)}`, import.meta.url)), p.img);
  }
});

test('studio: the numbers are the checks\' own: the skeleton, the checkup, where things come from', () => {
  const h = d.projects.find((p) => p.id === 'harbor');
  assert.equal(h.skeleton.loops.length, 3);
  assert.deepEqual(h.checkup.bad, []);
  assert.equal(h.checkup.pass + h.checkup.issues.length, h.checkup.parts.length);
  assert.ok(h.checkup.issues.every((x) => x.gaps.length), 'every part that fails says which gap of the base it is');
  assert.deepEqual(h.sources.homeless, []);
  assert.equal(h.sources.n, h.sources.classes.reduce((a, c) => a + c.items.length, 0) + h.sources.loose.length);
  const w = d.projects.find((p) => p.id === 'waves');
  assert.equal(w.said, '夜里改成守城');
  assert.ok(w.changes.length && w.modules.find((m) => m.main).id === 'waves' && w.modules.find((m) => m.main).added);
  assert.equal(d.projects.find((p) => p.id === 'cards').skeleton, null, 'no skeleton is made up for a level without one');
});

test('studio: a dungeon is proved by its own solver; the test field has nothing to prove', async () => {
  const s = await studioData({ only: ['rogue', 'base'] });
  assert.equal(s.projects[0].solve.done, true);
  assert.ok(s.projects[1].solve.none);
});

test('studio: the React shell builds', async () => {
  const esbuild = await import('esbuild');
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-'));
  const r = await esbuild.build({ entryPoints: [new URL('../platform/src/main.jsx', import.meta.url).pathname], bundle: true, format: 'esm', outfile: path.join(out, 'studio.js'), jsx: 'automatic', loader: { '.woff2': 'file' }, logLevel: 'silent' });
  assert.deepEqual(r.errors, []);
  assert.ok(fs.statSync(path.join(out, 'studio.js')).size > 1000);
  fs.rmSync(out, { recursive: true, force: true });
});
