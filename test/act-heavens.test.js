import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { heavens, checkSkies } from '../src/act/heavens.js';
import { createWatchClock } from '../src/act/watch-clock.js';

const skies = [{ day: 'clear', night: 'aurora' }, { day: 'shower', night: 'stars' }, { day: 'mist', night: 'clouds' }];
const at = (day, u, nth = 1) => heavens({ day, u }, nth, skies);

test('太阳从一边升到另一边，黄昏贴着地平线，夜里换月亮', () => {
  const [dawn, noon, dusk] = [0, .5, 1].map(u => at(true, u).sun);
  assert.ok(dawn[0] < -.5 && dusk[0] > .5 && noon[2] > .9);
  assert.ok(noon[1] > dawn[1] && dusk[1] < .06 && dusk[1] > 0);
  assert.ok(at(false, .5).sun[1] < 0 && at(false, .5).moon[1] > at(false, 0).moon[1]);
  // No jump at sunset: the disc is already on the ridge when the night begins.
  assert.ok(Math.abs(at(true, 1).sun[0] - at(false, 0).sun[0]) < .01);
  let last = at(true, 0).sun;
  for (let u = .01; u <= 1; u += .01) { const s = at(true, u).sun; assert.ok(Math.hypot(...s.map((v, i) => v - last[i])) < .06); last = s; }
});

test('天象按天轮换，同一天同一刻永远一样。没有时钟的关卡保持原来的画面', () => {
  assert.equal(at(false, .5, 1).aurora, 1); assert.equal(at(false, .5, 2).aurora, 0); assert.equal(at(false, .5, 4).aurora, 1);
  assert.deepEqual(at(true, .45, 2), at(true, .45, 5));
  assert.ok(at(true, .45, 2).rain > .9 && at(true, .1, 2).rain === 0 && at(true, .9, 2).rain === 0);
  assert.ok(at(true, 0, 3).mist === 1 && at(true, .4, 3).mist === 0);
  for (const k of ['aurora', 'cloud', 'rain', 'mist', 'live']) assert.equal(heavens(null)[k], 0);
  assert.deepEqual(heavens(null).sun, [.52, .31, 1]);
});

test('回营的最后一段路不下雨也没有雾，写错的天象当场报出来', () => {
  for (let n = 1; n <= 3; n++) for (let u = .85; u <= 1; u += .05) { const h = at(true, u, n); assert.ok(h.rain === 0 && h.mist === 0); }
  assert.deepEqual(checkSkies(skies), []); assert.deepEqual(checkSkies(undefined), []);
  assert.match(checkSkies([{ day: 'hail', night: 'aurora' }])[0], /第 1 天的白天/);
  assert.match(checkSkies([{ day: 'clear', night: '' }])[0], /夜里/); assert.equal(checkSkies([]).length, 1);
});

test('天空只读时钟：进度从零走到一，入夜重新开始', () => {
  const stats = {}, clock = createWatchClock({ config: { day: 100, night: 20, radius: 9, rest: 3 }, world: { state: { stats } }, hero: { feet: [0, 0, 0] }, focus: [0, 0], dusk: 80 });
  assert.deepEqual(clock.phase, { day: true, u: 0 });
  clock.tick(50, []); assert.deepEqual(clock.phase, { day: true, u: .5 });
  clock.tick(55, []); assert.deepEqual(clock.phase, { day: false, u: .25 });
  const src = ['combat', 'mods/waves', 'mods/line', 'mods/pets'].map(f => readFileSync(new URL(`../src/act/${f}.js`, import.meta.url), 'utf8')).join('');
  assert.ok(!/\bheavens\(/.test(src), '规则不能读天象');
});
