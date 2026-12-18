import test from 'node:test';
import assert from 'node:assert/strict';
import { forPublication } from '../scripts/studio-data.mjs';
import { published } from '../src/act/release.js';

test('a release reuses the solve, never the previous commit or the preview mark', () => {
  const cached = { commit: 'last+', projects: [{ solve: { done: true } }], deck: [] };
  const stamp = { commit: 'next', dirty: false, built: 'now' };
  const clean = forPublication(cached, stamp, 'next');
  assert.equal(clean.data.commit, 'next');
  assert.equal(clean.data.projects[0].solve.done, true);
  assert.deepEqual(clean.build, stamp);
  const draft = forPublication(clean.data, stamp, 'next+');
  assert.equal(draft.build.dirty, true);
  assert.equal(draft.data.commit, 'next+');
  assert.equal(stamp.dirty, false);
  assert.throws(() => forPublication(cached, stamp, 'changed'), /提交发生变化/);
});

test('release URLs leave standalone, inlined and external content alone and preserve fragments', async () => {
  const rev = 'next-2026-12-17T21:00:00Z';
  const path = 'levels/野外.json?a=1#place';
  assert.equal(published(path), path);
  assert.equal(published(path, rev), 'levels/野外.json?a=1&v=' + encodeURIComponent(rev) + '#place');
  for (const file of ['https://example.org/game', 'data:image/png,xyz', 'blob:temp', '//example.org/a', '#here']) {
    assert.equal(published(file, rev), file);
  }
  const { published: active } = await import('../src/act/release.js?v=' + encodeURIComponent(rev));
  for (const path of ['studio-remake.js', 'levels/home.json', 'studio/data.json', 'assets/tree.gltf']) {
    assert.equal(active(path), path + '?v=' + encodeURIComponent(rev));
  }
});
