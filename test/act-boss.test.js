// The dock foreman (样板关 SP.11, docs/22; P8): a boss in phases. Struck down to two thirds it whistles
// and the men hidden behind the crates (wake: 'foreman-call') come out, already after the hero; at a
// third it sweeps wide and quick. Its men are not there before (not "down" either). Real blows.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';

await R.init();
const LEVEL = {
  name: 'pier', spawn: [0, 0, 0], pieces: [
    { kind: 'box', at: [0, -1, 0], size: [60, 1, 60] },
    { kind: 'foe', id: 'boss', type: 'foreman', at: [0, 0, 3], yaw: 180 },
    { kind: 'foe', id: 'm1', type: 'skirmisher', at: [-8, 0, 10], yaw: 180, wake: 'foreman-call' },
    { kind: 'foe', id: 'm2', type: 'skirmisher', at: [8, 0, 10], yaw: 180, wake: 'foreman-call' },
  ],
};
const foe = (sc, id) => sc.cb.foes.find((f) => f.id === id);

test('the foreman in three phases: its men come out at two thirds, it sweeps wide at a third', () => {
  const sc = makeScene(R, LEVEL, { combat: true, at: [0, 0, 0] });
  assert.equal(foe(sc, 'm1').gone, true, 'its men are not there yet');
  assert.equal(sc.cb.isDown('m1'), false, 'and not down either');
  sc.cb.hero.dmgMul = 4; // a strong hero: each light blow 8, so the fight is short
  const seen = []; let out = false;
  for (let i = 0; i < 120 && !sc.cb.isDown('boss'); i++) {
    sc.cb.hero.hp = sc.cb.hero.hpMax; // the test is about the boss, not about surviving it
    const tr = run(sc, 0.5, (t, ch) => {
      const b = foe(sc, 'boss').ch.feet; const dx = b[0] - ch.feet[0]; const dz = b[2] - ch.feet[2]; const d = Math.hypot(dx, dz);
      return { move: d > 1.5 ? [dx / d, dz / d] : [0, 0], attack: d < 2 && t < 0.05 };
    });
    for (const s of tr) for (const e of s.events) if (e.type === 'phase' || e.type === 'wake') seen.push(e.type === 'phase' ? `phase${e.n}` : `wake:${e.to}`);
    out ||= foe(sc, 'm1').gone === false;
  }
  assert.ok(sc.cb.isDown('boss'), 'felled');
  assert.deepEqual(seen.filter((x) => x.startsWith('phase')), ['phase1', 'phase2']);
  assert.ok(seen.includes('wake:m1') && seen.includes('wake:m2'), 'its men woke');
  assert.ok(seen.indexOf('wake:m1') > seen.indexOf('phase1') - 1);
  assert.equal(out, true, 'and stood there (the sweeps meant for the foreman may fell them too)');
});
