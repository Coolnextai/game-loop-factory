import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as logic from '../templates/spark-courier/game/logic.js';

const level = JSON.parse(readFileSync(new URL('../templates/spark-courier/game/level.json', import.meta.url)));
const params = JSON.parse(readFileSync(new URL('../templates/spark-courier/params.json', import.meta.url)));

function play(seed, n = 600) {
  const s = logic.init(params, level, seed);
  for (let i = 0; i < n; i++) logic.step(s, { dir: 1 + (Math.floor(i / 17) % 4), dash: i % 61 === 0 });
  return logic.hashState(s);
}

test('template rule self-tests pass', () => {
  const failed = logic.selfTests().filter((t) => !t.pass);
  assert.deepEqual(failed, []);
});

test('same seed and inputs replay to the same hash', () => {
  assert.equal(play(5), play(5));
});

test('different seeds give different games', () => {
  const hashes = new Set([1, 2, 3, 4, 5].map((s) => play(s)));
  assert.ok(hashes.size >= 4, `only ${hashes.size} distinct outcomes`);
});

test('observe() exposes the agent contract fields', () => {
  const o = logic.observe(logic.init(params, level, 1));
  for (const k of ['w', 'h', 'walls', 'player', 'enemies', 'targets', 'goal', 'collected', 'required', 'timeLeftTicks']) {
    assert.ok(k in o, `missing ${k}`);
  }
});
