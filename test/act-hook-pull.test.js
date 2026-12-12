// The upgraded hook (样板关 SP.11, docs/22; P14): once the foreman is down (a flag in the save), the rope
// drags an ordinary foe to the hero, dazed for a moment; before that, or on a big one, it says why not.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { emptyMeta } from '../src/act/world.js';

await R.init();
const LEVEL = (type) => ({
  name: 'yard', spawn: [0, 0, 0], give: ['hook'], pieces: [
    { kind: 'box', at: [0, -1, 0], size: [60, 1, 60] },
    { kind: 'foe', id: 'f', type, at: [0, 0, 9], yaw: 180 },
  ],
});
const meta = (pull) => { const m = emptyMeta(); if (pull) m.flags['hook-pull'] = true; return m; };
const hook = (sc) => sc.mods.find((m) => m.id === 'hook');
const aimAt = (sc) => { const f = sc.cb.foes[0].ch.feet; return [f[0], f[1] + 1.1, f[2]]; };

test('with the upgraded rope a guard 9 m off is dragged to the hero and stands dazed; one blow then lands', () => {
  const sc = makeScene(R, LEVEL('skirmisher'), { combat: true, meta: meta(true) });
  const f = sc.cb.foes[0];
  run(sc, 0.05, () => ({ aimAt: aimAt(sc) }));
  assert.equal(hook(sc).target()?.kind, 'foe');
  const tr = run(sc, 0.8, (t) => ({ aimAt: aimAt(sc), hook: t < 0.03 }));
  assert.ok(tr.some((s) => s.mods?.some((e) => e.type === 'hooked' && e.end === 'yanked')), 'yanked');
  const d = Math.hypot(f.ch.feet[0] - sc.ch.feet[0], f.ch.feet[2] - sc.ch.feet[2]);
  assert.ok(d < 2.6, `pulled close: ${d.toFixed(2)} m`);
  assert.equal(sc.ch.feet[2] < 0.5, true, 'the hero stayed where it was');
  assert.equal(f.act?.kind, 'stagger', 'dazed');
  const hit = run(sc, 0.6, (t) => ({ attack: t < 0.05 }));
  assert.ok(hit.some((s) => s.events.some((e) => e.type === 'hit' && e.to === 'f')));
});

test('before the foreman is down the rope does not move a man; a boss is too heavy even after', () => {
  const sc = makeScene(R, LEVEL('skirmisher'), { combat: true, meta: meta(false) });
  run(sc, 0.05, () => ({ aimAt: aimAt(sc) }));
  assert.equal(hook(sc).target()?.why, 'weak');
  const boss = makeScene(R, LEVEL('foreman'), { combat: true, meta: meta(true) });
  run(boss, 0.05, () => ({ aimAt: aimAt(boss) }));
  assert.equal(hook(boss).target()?.why, 'big');
});
