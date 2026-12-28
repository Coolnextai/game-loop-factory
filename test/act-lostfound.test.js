import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeBlueprintPair } from '../scripts/write-sample.mjs';
import { createWorld, startMeta } from '../src/act/world.js';

test('失物夜班：分开保存夜袭蓝图和柜台版，交还同一件失物只能结算一次', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'night-shift-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  await writeBlueprintPair(dir, 'nightwatch', 'lostfound', 'SU.64');
  const load = id => JSON.parse(fs.readFileSync(path.join(dir, 'act/levels', id + '.json')));
  const raw = load('nightwatch'), game = load('lostfound');
  assert.notEqual(raw.name, game.name);
  assert.equal(raw.pieces.some(p => p.kind === 'board'), false);
  assert.deepEqual(game.waves, raw.waves);
  assert.deepEqual(game.line, raw.line);
  const board = game.pieces.find(p => p.kind === 'board');
  for (const bell of ['claim1', 'claim2']) for (const rain of ['claim3', 'claim4']) {
    const world = createWorld({ ...game, meta: startMeta(game) });
    const q = world.quests;
    world.step();
    for (const id of [bell, rain]) {
      assert.ok(board.quests.includes(id));
      assert.equal(q.take(id), '');
      assert.equal(q.turnIn(id), '');
      assert.notEqual(q.turnIn(id), '');
    }
    world.step();
    world.step();
    const correct = Number(bell === 'claim2') + Number(rain === 'claim3');
    assert.equal(world.state.wallet.gold, 30 + 30 * correct);
    assert.equal(Math.floor(world.state.wallet.gold / game.line.builds[0].cost), 1 + correct);
    assert.equal(world.bag.count('bell') + world.bag.count('umbrella'), 0);
    assert.equal(world.bag.count(bell === 'claim2' ? 'chime' : 'fakebell'), 1);
    assert.equal(world.bag.count(rain === 'claim3' ? 'cape' : 'fakecape'), 1);
    for (const id of board.quests) assert.notEqual(q.take(id), '');
  }
});
