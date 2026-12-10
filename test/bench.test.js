// The bench (docs/13): judging a change's condition, and running a set of cases.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { judge, at, runBench } from '../src/bench/run.js';
import { tempDir } from './tmp.js';

test('a change\'s condition is judged on the check summary, against a number or the version before', () => {
  const prev = { density: { medianM: 90 }, foes: { types: ['brute'] }, movement: { swim: false } };
  const now = { density: { medianM: 60 }, foes: { types: ['brute', 'archer'] }, movement: { swim: true }, straight: { goal: { distM: 420 } } };
  assert.equal(at(now, 'straight.goal.distM'), 420);
  assert.deepEqual(judge({ path: 'density.medianM', op: '<', value: 'prev' }, now, prev), { pass: true, got: 60, want: 90 });
  assert.equal(judge({ path: 'foes.types', op: 'includes', value: 'archer' }, now, prev).pass, true);
  assert.equal(judge({ path: 'foes.types', op: 'includes', value: 'archer' }, prev, null).pass, false);
  assert.equal(judge({ path: 'movement.swim', op: '==', value: true }, now, prev).pass, true);
  assert.equal(judge({ path: 'straight.goal.distM', op: '>=', value: 400 }, now, prev).pass, true);
  // no goal at all does not meet "the goal at least 400 m away"
  assert.deepEqual(judge({ path: 'straight.goal.distM', op: '>=', value: 400 }, prev, null), { pass: false, got: null, want: 400 });
});

test('the bench set is well formed: unique ids, every condition names an op the judge knows', () => {
  const set = JSON.parse(readFileSync(path.join(import.meta.dirname, '..', 'bench', 'set.json'), 'utf8'));
  const ids = set.cases.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const c of set.cases) {
    assert.ok(c.text && c.text.length <= 500, c.id);
    for (const ch of c.then || []) {
      assert.ok(ch.text, c.id);
      if (ch.accept) assert.doesNotThrow(() => judge(ch.accept, {}, {}), `${c.id}: ${ch.accept.op}`);
    }
  }
});

test('a bench run wishes each case in its own home and changes it with its sentences', async () => {
  const home = await tempDir('glf-bench-');
  const homes = [];
  // a stand-in wish service: a change raises the places by 2 unless its sentence says "坏"
  const makeService = (h) => {
    homes.push(path.basename(h));
    let w;
    return {
      async create(text) { w = { id: `w-${path.basename(h)}`, text, current: 1, versions: [{ v: 1, title: 'T', seconds: 1, cost: 0.1, attempts: 1, check: { world: { places: 10 } } }] }; return w; },
      async revise(id, text) {
        if (text.includes('坏')) return w;
        const prev = w.versions.at(-1);
        w.versions.push({ v: prev.v + 1, title: 'T', seconds: 1, cost: 0.1, attempts: 2, check: { world: { places: prev.check.world.places + 2 } } });
        w.current = prev.v + 1;
        return w;
      },
      async wait() { return w; },
    };
  };
  const set = { version: 1, cases: [
    { id: 'a', text: '一', then: [{ text: '多些地方', accept: { path: 'world.places', op: '>', value: 'prev' } }, { text: '改坏', accept: { path: 'world.places', op: '>=', value: 11 } }] },
    { id: 'b', text: '二' },
    { id: 'c', text: '三' },
  ] };
  const run = await runBench({ set, home, makeService, jobs: 2, only: ['a', 'b'] });
  assert.deepEqual(homes.sort(), ['a', 'b']);
  const a = run.cases.find((c) => c.id === 'a');
  assert.equal(a.steps.length, 3);
  assert.deepEqual(a.steps[1].accept, { pass: true, got: 12, want: 10 });
  assert.equal(a.steps[2].ok, false);
  assert.equal(a.steps[2].accept, null);
  assert.ok(a.steps[2].before.pass, 'the version before already met the condition');
  assert.ok(run.endedAt);
  assert.deepEqual(JSON.parse(readFileSync(path.join(home, 'run.json'), 'utf8')).cases.length, 2);
});
