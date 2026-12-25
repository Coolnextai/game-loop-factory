// Slopes are for walking: the camp's hills and banks, and the limit in the terrain that makes them so.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { buildLevel } from '../src/act/level.js';
import { createPhysics } from '../src/act/physics.js';
import { createCharacter } from '../src/act/controller.js';
import { makeTerrain } from '../src/act/terrain.js';
import { twilight } from '../scripts/twilight.mjs';
import { workshop } from '../scripts/daybreak.mjs';

await R.init();
const spec = twilight(workshop());
const steepest = t => {
  let top = 0;
  for (let j = 0; j < t.nz - 1; j++) for (let i = 0; i < t.nx - 1; i++) {
    const h = t.h[j * t.nx + i];
    top = Math.max(top, Math.hypot(t.h[j * t.nx + i + 1] - h, t.h[(j + 1) * t.nx + i] - h) / t.cell);
  }
  return Math.atan(top) * 180 / Math.PI;
};

test('repose: no slope steeper than it says; a road and a flat keep their height; without it nothing changes', () => {
  const p = { kind: 'terrain', at: [0, 0, 0], size: [80, 80], cell: 1, base: 0, features: [
    { type: 'plateau', at: [-14, 0], r: 12, h: 9, edge: 2 }, { type: 'dig', at: [20, 0], r: 9, h: -5, edge: 1 },
    { type: 'flat', at: [0, 28], size: [10, 6], h: 1, edge: 2 }, { type: 'road', from: [-36, -30], to: [36, -30], w: 4 }] };
  const steep = makeTerrain(p), eased = makeTerrain({ ...p, repose: 32 });
  assert.ok(steepest(steep) > 70);
  // (each way is held to it, so along the diagonal of the grid it can come to a little more)
  assert.ok(steepest(eased) < 42, 'steepest ' + steepest(eased));
  assert.ok(eased.heightAt(-14, 0) > 4, 'still a hill');
  assert.ok(eased.heightAt(20, 0) < -3.5, 'still a pond');
  for (const at of [[0, 28], [0, -30], [30, -30]]) assert.equal(eased.heightAt(...at), steep.heightAt(...at));
});

test('营地的山从八面都走得上去，一路不会被迫滑下来；下水以后往哪边都能上岸；走不出地图', () => {
  const level = buildLevel(spec), phys = createPhysics(R, level), hero = createCharacter(phys, { pos: level.spawn, tune: level.move });
  const go = (from, to, seconds, y = level.groundAt(...from) + .05) => {
    hero.teleport([from[0], y, from[1]], 0);
    const seen = { slid: 0, top: -99 };
    for (let i = 0; i < seconds * 60; i++) {
      const dx = to[0] - hero.feet[0], dz = to[1] - hero.feet[2], d = Math.hypot(dx, dz);
      if (d < .8) break;
      phys.step(1 / 60); hero.step({ move: [dx / d, dz / d] }, 1 / 60);
      seen.slid += hero.mode === 'slide'; seen.top = Math.max(seen.top, hero.feet[1]);
    }
    return seen;
  };
  // Two roads close together at different heights can leave a step between them, a few metres of it in the whole map.
  const t = level.terrains[0]; let steep = 0;
  for (let j = 0; j < t.nz - 1; j++) for (let i = 0; i < t.nx - 1; i++) {
    const h = t.h[j * t.nx + i];
    steep += Math.hypot(t.h[j * t.nx + i + 1] - h, t.h[(j + 1) * t.nx + i] - h) / t.cell > Math.tan(54 * Math.PI / 180);
  }
  assert.ok(steep < 30, steep + ' 处陡过 54 度');
  try {
    for (const hill of [[-15, 46], [-53, 24], [-17, -45], [47, -14], [32, -12], [33, 12], [-14, -23]]) for (let a = 0; a < 8; a++) {
      const from = [hill[0] + Math.sin(a * Math.PI / 4) * 11, hill[1] + Math.cos(a * Math.PI / 4) * 11];
      const { slid } = go(from, hill, 9), back = go(hill, from, 9).slid;
      assert.ok(slid + back < 6, `${hill} 第 ${a} 面滑了 ${slid + back} 帧`);
    }
    // The road crosses the pond on a bank: a pool on either side of it.
    const water = level.waters[0], deep = (x, z) => water.max[1] - level.terrains[0].heightAt(x, z);
    const deepest = (x0, x1) => {
      let best = [x0, water.min[2]];
      for (let x = x0; x <= x1; x++) for (let z = water.min[2]; z <= water.max[2]; z++) if (deep(x, z) > deep(...best)) best = [x, z];
      return best;
    };
    for (const middle of [deepest(water.min[0], -45), deepest(-38, water.max[0])]) for (let a = 0; a < 12; a++) {
      assert.ok(deep(...middle) > 1.4, `${middle} 水深 ${deep(...middle)}`);
      const out = [middle[0] + Math.sin(a * Math.PI / 6) * 13, middle[1] + Math.cos(a * Math.PI / 6) * 13];
      const { slid } = go(middle, out, 12, water.max[1] - 1.38);
      assert.ok(hero.mode !== 'swim' && hero.depth < .3, `${middle} 往第 ${a} 个方向没上岸：${hero.mode} ${hero.feet}`);
      assert.ok(slid < 6, `第 ${a} 个方向上岸滑了 ${slid} 帧`);
    }
    for (const [x, z] of [[-200, 3], [200, 3], [-4, -200], [-4, 200]]) {
      go([Math.max(-70, Math.min(62, x)), Math.max(-62, Math.min(68, z))], [x, z], 6);
      const [x0, x1, z0, z1] = level.bounds;
      assert.ok(hero.feet[0] >= x0 && hero.feet[0] <= x1 && hero.feet[2] >= z0 && hero.feet[2] <= z1, '' + hero.feet);
      assert.equal(hero.mode, 'ground');
    }
  } finally { phys.free?.(); }
});
