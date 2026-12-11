// How the fight looks (src/act/fightlook.js): the real fight drives the real figure frame by frame,
// with each weapon class and the shield, and the weapon does not go through the body: no deeper
// than 5 cm anywhere, deeper than 2 cm in no more than 3% of the frames it is in the fist.
// (06377ff, the made swings, went 13–14 cm into the head and chest in up to 86% of them.)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import * as sim from '../src/act/sim.js';
import { loadLibrary } from '../src/act/clips.js';
import { createFigure } from '../src/act/figure.js';
import { GEARS, sequences, record, weaponDepth, CLIP } from '../src/act/fightlook.js';

await R.init();
const lib = loadLibrary(JSON.parse(fs.readFileSync(new URL('../src/act/anim/ual.json', import.meta.url), 'utf8')));
const flat = () => ({ y: 0, n: [0, 1, 0] });

for (const [main, off, name] of GEARS) {
  test(`${name}: the weapon stays out of the body through every blow, the guard and running with it`, () => {
    const bad = [];
    for (const seq of sequences(main)) {
      const frames = record(R, sim, [main, off], seq);
      const fig = createFigure(lib, { weapon: main, shield: off === 'shield' });
      let worst = 0; let who = ''; let at = 0; let held = 0; let clipped = 0;
      frames.forEach((f, i) => {
        fig.update(f.a, sim.DT, { pos: f.feet, yaw: f.yaw, ground: flat });
        const [d, w] = weaponDepth(fig, main);
        if (!fig.rig.models[main].hand.visible) return;
        held++; if (d > CLIP) clipped++;
        if (d > worst) { worst = d; who = w; at = i * sim.DT; }
      });
      assert.ok(held > 20, `${name} ${seq.name}: the weapon was in the fist for ${held} frames`);
      if (worst > 0.05 || clipped > held * 0.03) bad.push(`${seq.name}: ${Math.round(worst * 100)} cm into the ${who} at ${at.toFixed(2)} s, ${Math.round((100 * clipped) / held)}% of the frames`);
    }
    assert.deepEqual(bad, []);
  });
}
