import test from 'node:test';
import assert from 'node:assert/strict';
import { createPulse, sayPulse, PULSE } from '../src/act/pulse.js';

// A clock the test moves by hand; one frame is its parts, then the time the machine takes to show it.
const rig = () => {
  let t = 1000; const p = createPulse({ now: () => t });
  const frame = (parts, gap) => { p.open(t); const at = t; for (const [n, ms] of Object.entries(parts)) { p.part(n); t += ms; } p.close(); t = at + gap; };
  return { p, frame, at: () => t, wait: (ms) => { t += ms; } };
};
const steady = (r, n, gap = 1000 / 60) => { for (let i = 0; i < n; i++) r.frame({ 计算: 2, 画面: 4, 界面: 1 }, gap); };

test('the number is the pictures shown in a second, and a steady game has no hitch', () => {
  const r = rig(); steady(r, 90);
  assert.equal(r.p.fps, 60); assert.equal(r.p.hitch(), null); assert.equal(r.p.low, false);
  steady(r, 60, 1000 / 30); assert.equal(r.p.fps, 30); assert.equal(r.p.low, true); assert.equal(r.p.hitches, 0);
});

test('a hitch names the part of the work that took it, or the machine when the work was done in time', () => {
  const r = rig(); steady(r, 60);
  r.frame({ 计算: 3, 画面: 130, 界面: 2 }, 140); r.p.open(r.at());
  assert.deepEqual([r.p.hitch().ms, r.p.hitch().why], [140, '画面']);
  assert.equal(sayPulse(58, r.p.hitch()), '58 帧 · 卡 140 毫秒 · 画面');
  assert.equal(sayPulse(40, null, .72), '40 帧 · 清晰度 72%'); assert.equal(sayPulse(60, null, 1), '60 帧');
  const m = rig(); steady(m, 60); m.frame({ 计算: 3, 画面: 6, 界面: 1 }, 180); m.p.open(m.at());
  assert.equal(m.p.hitch().why, '显卡或系统');
});

test('the worst one stays to be read, then goes', () => {
  const r = rig(); steady(r, 60);
  r.frame({ 计算: 150 }, 160); steady(r, 20); r.frame({ 画面: 60 }, 66); steady(r, 5);
  assert.deepEqual([r.p.hitches, r.p.hitch().ms, r.p.hitch().why], [2, 160, '计算']);
  r.wait(PULSE.hold * 1000 + 1); assert.equal(r.p.hitch(), null);
});

test('a slow machine is slow and not one long hitch, and a page that was away did not stutter', () => {
  const r = rig(); steady(r, 200, 70); const n = r.p.hitches; steady(r, 200, 70);
  assert.equal(r.p.hitches, n); assert.equal(r.p.fps, 14);
  const a = rig(); steady(a, 60); a.wait(60000); steady(a, 60); assert.equal(a.p.hitches, 0);
  a.p.skip(); a.wait(900); steady(a, 3); assert.equal(a.p.hitches, 0);
});
