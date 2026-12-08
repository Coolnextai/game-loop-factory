import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPrompt, validateProposal } from '../src/improver/llm.js';

const schema = { params: { drone_speed: { min: 40, max: 200, step: 10, unit: 'milli-tiles/tick', module: 'drones' }, cells_required: { min: 3, max: 9, step: 1, unit: 'cells', module: 'rules' } } };
const locks = { params: ['cells_required'] };

test('improver prompt shows each past proposal with its aggregate outcome', () => {
  const prompt = buildPrompt({
    brief: 'brief', gameMd: 'game', schema, locks,
    params: { drone_speed: 140, cells_required: 7 },
    publicReport: { loss: 1.05 },
    history: [
      { iteration: 1, changes: { drone_speed: 120 }, accepted: false, reason: 'improvement not significant',
        outcome: { loss: 0.925, targets: [{ metric: 'weak.winRate', value: 0.04, met: false }] } },
      { iteration: 2, changes: {}, accepted: false, reason: 'improver proposal invalid', outcome: null },
    ],
  });
  assert.match(prompt, /iter 1: \{"drone_speed":120\} -> rejected \(improvement not significant\) \| result: loss 0\.925; weak\.winRate=0\.04/);
  assert.match(prompt, /iter 2: \{\} -> rejected \(improver proposal invalid\)$/m);
  assert.match(prompt, /cells_required: 3\.\.9 .*LOCKED/);
});

test('proposals are clamped to ranges and locked params are refused', () => {
  const { changes, errors } = validateProposal(
    { changes: [{ param: 'drone_speed', value: 999 }, { param: 'cells_required', value: 3 }, { param: 'nope', value: 1 }] },
    { schema, locks, params: { drone_speed: 140, cells_required: 7 } },
  );
  assert.deepEqual(changes, { drone_speed: 200 });
  assert.deepEqual(errors, ['locked param cells_required', 'unknown param nope']);
});
