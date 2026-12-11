// The feel panel: the numbers that make the hero feel heavy or light, as
// sliders in units a person can judge (seconds to get going, metres to stop,
// one jump height and the time it takes), three presets, what follows from
// them (stopping slide, turning radius, time in the air, running jump), and a
// trace of the last few seconds of speed and height to see the curve. Values
// apply at once, are kept in this browser, and can be copied out as JSON.
import { MOVE, derived } from './controller.js';
import { CAMERA } from './camera.js';
import { COMBAT } from './combat.js';

const DEG = 180 / Math.PI;
// [key, label, unit, min, max, step, on ('T' hero, 'C' camera, 'B' the fight), shown as (v) -> number, stored from (n) -> v]
const PARAMS = [
  ['run', '跑速', 'm/s', 3.5, 8, 0.1, 'T'],
  ['sprint', '冲刺速度', 'm/s', 5, 12, 0.1, 'T'],
  ['runUp', '起步到跑速', 's', 0.06, 0.8, 0.02, 'T'],
  ['stopTime', '从跑到停下', 's', 0.04, 0.8, 0.02, 'T'],
  ['turnRun', '跑动时转向', '°/s', 150, 900, 10, 'T', (v) => v * DEG, (n) => n / DEG],
  ['turnStill', '站着转身', '°/s', 300, 1400, 20, 'T', (v) => v * DEG, (n) => n / DEG],
  ['jumpHeight', '跳高', 'm', 0.5, 2.5, 0.05, 'T'],
  ['apexTime', '跳到最高用时', 's', 0.2, 0.7, 0.01, 'T'],
  ['fallMul', '下落比上升快', '×', 1, 3, 0.05, 'T'],
  ['apexMul', '最高点悬停（1 为不停）', '×', 0.3, 1, 0.05, 'T'],
  ['airAccel', '空中改方向', 'm/s²', 0, 25, 0.5, 'T'],
  ['followXZ', '镜头跟得多紧', '1/s', 3, 25, 0.5, 'C'],
  ['leash', '镜头自动转到身后', '', 0, 1.5, 0.05, 'C'],
  ['hitstop', '打中时的停顿', 's', 0, 0.15, 0.01, 'B'],
  ['rollSpeed', '站着翻滚的初速', 'm/s', 5, 11, 0.1, 'B'],
  ['rollBoost', '翻滚比当前速度快', 'm/s', 0, 5, 0.1, 'B'],
  ['parryWindow', '弹开要多准（窗口）', 's', 0.06, 0.4, 0.01, 'B'],
  ['foeWindup', '敌人出招前摇', '×', 0.5, 2, 0.05, 'B'],
];
const SOURCE = { T: MOVE, C: CAMERA, B: COMBAT };

export const PRESETS = {
  轻快: { run: 6, sprint: 8.6, runUp: 0.2, stopTime: 0.14, turnRun: 8.5, turnStill: 16, jumpHeight: 1.4, apexTime: 0.38, fallMul: 1.45, apexMul: 0.6, airAccel: 10, followXZ: 12, leash: 0.4 },
  均衡: Object.fromEntries(PARAMS.map(([k, , , , , , on]) => [k, SOURCE[on][k]])),
  沉稳: { run: 5, sprint: 7.2, runUp: 0.5, stopTime: 0.34, turnRun: 4.5, turnStill: 10, jumpHeight: 1.0, apexTime: 0.34, fallMul: 2.0, apexMul: 0.85, airAccel: 3, followXZ: 7, leash: 0.6 },
};

const STORE = 'act.feel.v1';
const load = () => { try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { return {}; } };
const save = (v) => { try { localStorage.setItem(STORE, JSON.stringify(v)); } catch { /* not kept */ } };

export function createFeelPanel({ T, C, B = { ...COMBAT }, bar, onOpen }) {
  const target = (on) => ({ T, C, B })[on];
  const values = () => Object.fromEntries(PARAMS.map(([k, , , , , , on]) => [k, +target(on)[k].toFixed(4)]));
  const apply = (v) => { for (const [k, , , , , , on] of PARAMS) if (Number.isFinite(v[k])) target(on)[k] = v[k]; };
  apply(load());

  const btn = document.createElement('button'); btn.className = 'feel-btn'; btn.textContent = '手感';
  bar.prepend(btn);
  const panel = document.createElement('div'); panel.className = 'hud feel'; panel.hidden = true;
  document.body.appendChild(panel);
  panel.innerHTML = `
    <div class="row presets">${Object.keys(PRESETS).map((n) => `<button data-p="${n}">${n}</button>`).join('')}</div>
    <canvas class="trace" width="600" height="200"></canvas>
    <div class="legend"><span class="sp">速度</span><span class="ht">离地高度</span><span class="dim">最近 4 秒</span></div>
    <div class="facts"></div>
    <div class="sliders">${PARAMS.map(([k, label, unit, min, max, step]) => `
      <label><span class="name">${label}</span><b data-v="${k}"></b><span class="unit">${unit}</span>
      <input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}"></label>`).join('')}</div>
    <div class="row"><button data-a="copy">复制数值</button><button data-a="reset">恢复默认</button></div>
    <textarea class="out" readonly hidden></textarea>`;
  const facts = panel.querySelector('.facts'); const out = panel.querySelector('.out');

  function refresh() {
    for (const [k, , , , , step, on, show = (v) => v] of PARAMS) {
      const n = show(target(on)[k]);
      const digits = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
      panel.querySelector(`[data-k="${k}"]`).value = n;
      panel.querySelector(`[data-v="${k}"]`).textContent = n.toFixed(digits);
    }
    const D = derived(T);
    const slide = (T.run * T.run) / (2 * D.decel);
    facts.innerHTML = [
      ['停步滑行', `${slide.toFixed(2)} m`], ['跑动转弯半径', `${(T.run / T.turnRun).toFixed(2)} m`],
      ['一跳滞空', `${D.airTime.toFixed(2)} s`], ['平地跑跳约', `${(T.run * D.airTime).toFixed(1)} m`],
      ['上升重力', `${D.gravity.toFixed(1)} m/s²`], ['下落重力', `${(D.gravity * T.fallMul).toFixed(1)} m/s²`],
    ].map(([a, b]) => `<div>${a}<b>${b}</b></div>`).join('');
  }

  panel.addEventListener('input', (e) => {
    const k = e.target.dataset?.k; if (!k) return;
    const [, , , , , , on, , store = (n) => n] = PARAMS.find((p) => p[0] === k);
    target(on)[k] = store(Number(e.target.value));
    save(values()); refresh();
  });
  panel.addEventListener('click', async (e) => {
    e.stopPropagation();
    const p = e.target.dataset?.p; const a = e.target.dataset?.a;
    if (p) { apply(PRESETS[p]); save(values()); refresh(); }
    if (a === 'reset') { apply(PRESETS.均衡); save({}); refresh(); }
    if (a === 'copy') {
      const text = JSON.stringify(values());
      try { await navigator.clipboard.writeText(text); e.target.textContent = '已复制'; setTimeout(() => { e.target.textContent = '复制数值'; }, 1500); } catch {
        out.hidden = false; out.value = text; out.focus(); out.select();
      }
    }
  });
  const toggle = (open = panel.hidden) => { panel.hidden = !open; btn.classList.toggle('on', open); if (open) { refresh(); onOpen?.(); } };
  btn.onclick = (e) => { e.stopPropagation(); toggle(); };

  // trace: speed and height over the last few seconds
  const canvas = panel.querySelector('.trace'); const g = canvas.getContext('2d');
  const span = 4; const samples = []; let clock = 0;
  function draw() {
    const W = canvas.width; const H = canvas.height; g.clearRect(0, 0, W, H);
    g.strokeStyle = '#d5dbe1'; g.lineWidth = 1;
    for (let i = 1; i < 4; i++) { const y = (H * i) / 4; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    const vMax = Math.max(T.sprint, 6) + 1; const hMax = Math.max(T.jumpHeight * 1.6, 1.5);
    const line = (color, f, max) => {
      g.strokeStyle = color; g.lineWidth = 3; g.beginPath();
      samples.forEach((s, i) => { const x = W - ((clock - s.t) / span) * W; const y = H - 4 - (Math.min(max, f(s)) / max) * (H - 8); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
      g.stroke();
    };
    line('#2f6fb3', (s) => s.v, vMax); line('#c4621d', (s) => s.h, hMax);
  }

  return {
    toggle,
    get open() { return !panel.hidden; },
    /** One frame of the hero's motion, for the trace. */
    sample(dt, ch) {
      clock += dt;
      samples.push({ t: clock, v: ch.anim.speed, h: ch.grounded || !Number.isFinite(ch.below) ? 0 : ch.below });
      while (samples.length && clock - samples[0].t > span) samples.shift();
      if (!panel.hidden) draw();
    },
  };
}
