import test from 'node:test';
import assert from 'node:assert/strict';
import { createPulse, sayPulse, PULSE } from '../src/act/pulse.js';
import { cardOf, gpuClock, heldBy } from '../src/act/load.js';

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

test('while it is slow the corner says who is slow, and names the card', () => {
  const card = { name: 'Intel UHD Graphics 620', none: false };
  assert.equal(sayPulse(60, null, 1, { own: 5, gpu: 9, card }), '60 帧');
  assert.equal(sayPulse(28, null, .72, { own: 6, gpu: 31.4, card }), '28 帧 · 清晰度 72% · 慢在显卡 31 毫秒（Intel UHD Graphics 620）');
  assert.equal(sayPulse(25, null, 1, { own: 33, gpu: 8, card }), '25 帧 · 慢在程序 33 毫秒');
  assert.equal(sayPulse(30, null, 1, { own: 4, gpu: 6, card }), '30 帧 · 显卡和程序都不忙，像是系统限了帧');
  assert.equal(sayPulse(30, null, 1, { own: 4, gpu: null, card }), '30 帧');
  assert.match(sayPulse(12, null, 1, { own: 4, gpu: 60, card: { name: 'x', none: true } }), /没用上显卡/);
  assert.equal(heldBy(40, { own: 30, gpu: 29 }), 'game'); assert.equal(heldBy(40, { own: 10, gpu: 29 }), 'card');
  const r = rig(); steady(r, 200); assert.ok(Math.abs(r.p.load.own - 7) < .1); assert.ok(Math.abs(r.p.load.gap - 1 / 60) < .001);
});

test('the card is called by its name, whatever the browser wraps round it', () => {
  const of = text => cardOf({ getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 1 }), getParameter: () => text });
  assert.deepEqual(of('ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)'), { name: 'Intel UHD Graphics 620', none: false });
  assert.deepEqual(of('ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)'), { name: 'Apple M2', none: false });
  assert.deepEqual(of('Adreno (TM) 650'), { name: 'Adreno 650', none: false });
  assert.equal(of('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)').none, true);
  assert.equal(of('ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)').none, true);
  assert.deepEqual(cardOf({ getExtension() { throw new Error('no'); } }), { name: '', none: false });
});

test('the clock of the card asks once a picture, leaves out broken answers and is silent where there is none', () => {
  let ready = false, broken = false, ns = 8e6, live = 0; const ext = { TIME_ELAPSED_EXT: 1, GPU_DISJOINT_EXT: 2 };
  const gl = { QUERY_RESULT_AVAILABLE: 3, QUERY_RESULT: 4, getExtension: () => ext, isContextLost: () => false, createQuery: () => { live++; return {}; },
    beginQuery() {}, endQuery() {}, getQueryParameter: (q, k) => k === 3 ? ready : ns, getParameter: () => broken };
  const c = gpuClock(gl), go = n => { while (n--) { c.begin(); c.end(); } };
  go(20); assert.equal(c.ms, null); assert.equal(live, 4, '没有回音时不再多问');
  ready = true; go(5); assert.equal(c.ms, 8); broken = true; ns = 9e9; go(5); assert.equal(c.ms, 8); assert.ok(live <= 5);
  const none = gpuClock({ getExtension: () => null }); none.begin(); none.end(); assert.equal(none.ms, null);
});
