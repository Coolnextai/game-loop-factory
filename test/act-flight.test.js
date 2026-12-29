import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { MOVE } from '../src/act/controller.js';
import { makeScene, run, DT } from '../src/act/sim.js';

const read = file => JSON.parse(readFileSync(new URL('../' + file, import.meta.url)));
const { source, common } = read('docs/data/acceptance/strike-comparison.json');
const flight = { at: .15, speed: 5, gravity: 20, fallGravity: 30 };
const lock = .4;

// The target is already in reach before takeoff. Only the physical state
// should decide which tick inside the long active window can deal damage.
function trial(when, ceiling) {
  const a1 = {
    flight, landing: { lock, stop: true },
    timing: { windup: .05, active: .65, recover: .05 },
    contact: { when, reach: 2, arc: 90 },
    collision: { ceiling: ceiling ?? 'fall' }
  };
  const level = { ...read('src/act/levels/' + source + '.json'), ...common, strikes: { blade: { a1 } } };
  const [x, y, z] = level.spawn;
  if (ceiling) level.pieces.push({ kind: 'box', id: 'roof', at: [x, y + MOVE.height + .22, z], size: [4, .2, 4] });
  const sc = makeScene(R, level, { combat: true });
  try {
    const trace = run(sc, 1.6, t => ({ attack: t >= .1 && t < .16, move: t > .4 ? [1, 0] : [0, 0], yaw: Math.PI }));
    const up = trace.findIndex(f => f.mode === 'air' && f.vel[1] > 0);
    const down = trace.findIndex((f, i) => i > up && f.mode === 'ground');
    // Rapier can report ground support one tick before snapping to the floor.
    assert.ok(up > 0 && down > up && Math.abs(trace[down + 1].feet[1] - y) < .01, '身体应离地再落回地面');
    const hits = trace.flatMap((f, i) => f.events.filter(e => e.type === 'hit' && e.to === 'dummy-2').map(() => i));
    const peak = Math.max(...trace.map(f => f.feet[1] - y));
    return { trace, up, down, hits, peak };
  } finally {
    sc.cb.nav?.dispose();
    sc.phys.world.free();
  }
}

test('同一击按实际离地或着地命中，落地恢复结束才能横移', async () => {
  await R.init();
  const air = trial('air');
  assert.deepEqual(air.hits, [air.up]);
  const { trace, up, down, hits, peak } = trial('land');
  assert.deepEqual(hits, [down]);
  assert.ok(Math.abs(peak - flight.speed ** 2 / (2 * flight.gravity)) < .03);
  const duration = flight.speed / flight.gravity + Math.sqrt(2 * peak / flight.fallGravity);
  assert.ok(Math.abs((down - up) * DT - duration) < 3 * DT);
  const landedX = trace[down].feet[0];
  assert.ok(Math.abs(trace[down + Math.floor(lock / DT) - 1].feet[0] - landedX) < .02);
  assert.ok(trace.at(-1).feet[0] > landedX + .5);
});

test('同一低顶提前截断起跳，撞顶取消才会阻止落地命中', async () => {
  await R.init();
  const fall = trial('land', 'fall'), cancel = trial('land', 'cancel');
  for (const { peak } of [fall, cancel]) assert.ok(peak > .17 && peak <= .23, '身体不可穿过顶板');
  assert.deepEqual(fall.hits, [fall.down]);
  assert.deepEqual(cancel.hits, []);
});
