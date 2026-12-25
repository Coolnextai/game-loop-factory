// The move bench (动作台): every move of the figure on its own, to look at
// closely on a phone. Pick a move from the list; play it at full, half or a
// quarter speed, or pause and drag through it (the bar under the scrubber
// marks the windup, the strike and the recovery); turn the figure with a
// finger, or jump to the side, front or back; 分解 lays the move out as six
// figures side by side. The moves (moves.js) feed the figure the same state
// the game does, so this is what the game plays; the last group is the
// library's clips as recorded.
// ?moves=<id> opens the page on a move (&sheet=1 laid out, &t=<seconds> paused there).
import * as THREE from 'three';
import { createFigure, blowRates } from './figure.js';
import { MOVES, PHASE_NAMES, PHASE_COLORS } from './moves.js';
import { FOES } from './combat.js';
import { dressFigure } from './gear.js';
import { LOOKS as WEAR } from './looks.js';

const DT = 1 / 60;
const LOOKS = {
  hero: { color: undefined, scale: 1, weapon: 'blade' },
  brute: { color: '#cf8f7c', scale: FOES.brute.scale, weapon: 'blade' },
  skirmisher: { color: '#8faed1', scale: FOES.skirmisher.scale, weapon: 'blade' },
  archer: { color: '#a3c48d', scale: FOES.archer.scale, weapon: 'bow' },
};
const VIEWS = [['侧面', -Math.PI / 2], ['斜前', -Math.PI / 4], ['正面', 0], ['背面', Math.PI]];
const flat = () => ({ y: 0, n: [0, 1, 0] });

export function createMoveBench({ lib, bar, onOpen, onClose }) {
  const btn = document.createElement('button'); btn.className = 'bench-btn'; btn.textContent = '动作台';
  bar.prepend(btn);
  const raw = Object.keys(lib.clips).map((name) => ({ id: `clip:${name}`, group: '原始片段（CC0 动画库）', name, dur: lib.clips[name].dur, loop: true, raw: name }));
  const all = [...MOVES, ...raw];
  const S = { open: false, move: MOVES[0], t: 0, playing: true, speed: 1, sheet: false, yaw: VIEWS[0][1], pitch: 0.1, dist: 3.6, hold: 0 };
  let ui = null; let gl = null;

  function build() {
    const el = document.createElement('div'); el.className = 'bench'; el.hidden = true;
    const groups = [...new Set(all.map((m) => m.group))];
    el.innerHTML = `
      <canvas class="bench-view"></canvas>
      <div class="hud bench-top"><button class="close">← 回到测试场</button><div class="title"></div><div class="info"></div></div>
      <div class="hud bench-list">${groups.map((g) => `<div class="g">${g}</div>${all.filter((m) => m.group === g).map((m) => `<button data-id="${m.id}">${m.name}</button>`).join('')}`).join('')}</div>
      <div class="hud bench-ctl">
        <div class="row">
          <button class="play"></button>
          ${[1, 0.5, 0.25].map((k) => `<button class="sp" data-k="${k}">${k === 1 ? '1×' : k === 0.5 ? '½' : '¼'}</button>`).join('')}
          <button class="sheet">分解</button>
          ${VIEWS.map(([n], i) => `<button class="vw" data-i="${i}">${n}</button>`).join('')}
        </div>
        <div class="scrub"><div class="bands"></div><input type="range" min="0" max="1000" value="0"></div>
        <div class="time"></div>
      </div>`;
    document.body.appendChild(el);
    const $ = (s) => el.querySelector(s);
    const canvas = $('.bench-view');
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    const scene = new THREE.Scene(); scene.background = new THREE.Color('#c9d1d9');
    scene.add(new THREE.HemisphereLight('#ffffff', '#8a939c', 2.2));
    const sun = new THREE.DirectionalLight('#ffffff', 1.4); sun.position.set(0.45, 0.8, 0.35); scene.add(sun);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshLambertMaterial({ color: '#dfe3e7' }));
    floor.rotation.x = -Math.PI / 2; scene.add(floor);
    const grid = new THREE.GridHelper(40, 40, '#9aa4ae', '#b8c0c8'); grid.position.y = 0.002; scene.add(grid);
    const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 200);
    gl = { renderer, scene, camera, canvas, figs: [], labels: [] };
    ui = { el, $, list: $('.bench-list'), range: $('.scrub input'), bands: $('.bands') };

    $('.close').onclick = () => setOpen(false);
    ui.list.onclick = (e) => { const id = e.target.dataset?.id; if (id) choose(id); };
    $('.play').onclick = () => { S.playing = !S.playing; if (S.playing && !S.move.loop && S.t >= S.move.dur) restart(); sync(); };
    el.querySelectorAll('.sp').forEach((b) => { b.onclick = () => { S.speed = Number(b.dataset.k); sync(); }; });
    $('.sheet').onclick = () => { S.sheet = !S.sheet; layout(); sync(); };
    el.querySelectorAll('.vw').forEach((b) => { b.onclick = () => { S.yaw = VIEWS[Number(b.dataset.i)][1]; S.pitch = 0.1; }; });
    ui.range.oninput = () => { S.playing = false; seek(Number(ui.range.value) / 1000 * S.move.dur); sync(); };
    // turn the figure with a drag, zoom with the wheel or two fingers
    const pts = new Map(); let pinch = 0;
    canvas.addEventListener('pointerdown', (e) => { pts.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId); if (!p) return;
      if (pts.size === 1) { S.yaw -= (e.clientX - p[0]) * 0.008; S.pitch = Math.max(-0.3, Math.min(1.2, S.pitch + (e.clientY - p[1]) * 0.006)); }
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) {
        const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) S.dist = Math.max(1.5, Math.min(14, S.dist * pinch / d));
        pinch = d;
      }
    });
    const up = (e) => { pts.delete(e.pointerId); pinch = 0; };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); S.dist = Math.max(1.5, Math.min(14, S.dist * Math.exp(e.deltaY * 0.001))); }, { passive: false });
  }

  function lookOf(m) { return LOOKS[m.look || 'hero']; }
  function figure(m) {
    const L = lookOf(m);
    const f = createFigure(lib, { color: L.color, scale: L.scale, weapon: m.raw ? 'blade' : m.wear === 'fists' ? null : L.weapon });
    // a move made for a weapon of the gear (wear: a look of looks.js) shows it in the hand
    if (m.wear && WEAR[m.wear]) dressFigure(f.rig).wear({ weapon: { id: m.wear, ...WEAR[m.wear] } });
    gl.scene.add(f.root);
    return f;
  }
  function clearFigs() {
    for (const f of gl.figs) { gl.scene.remove(f.root); f.root.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); }); }
    for (const s of gl.labels) { gl.scene.remove(s); s.material.map.dispose(); s.material.dispose(); }
    gl.figs = []; gl.labels = [];
  }
  // the figure at time t, played from the start (fades and springs depend on what came before)
  function poseAt(f, m, t) {
    if (m.raw) { f.showClip(m.raw, t); return; }
    f.reset();
    const env = { pos: [0, 0, 0], yaw: 0, ground: flat };
    let s = 0;
    for (; s + DT <= t + 1e-9; s += DT) f.update(m.at(s), DT, env);
    f.update(m.at(t), Math.max(0, t - s), env);
  }
  function layout() {
    clearFigs();
    const m = S.move;
    if (!S.sheet) { gl.figs.push(figure(m)); poseAt(gl.figs[0], m, S.t); return; }
    const n = innerWidth < innerHeight ? 4 : 6; const gap = 1.6 * lookOf(m).scale;
    // a move with phases: from its first phase to a little after its last, evenly
    const ph = m.phases || [];
    const t0 = ph.length ? Math.max(0, ph[0][0] - 0.05) : 0;
    const t1 = ph.length ? Math.min(m.dur, ph[ph.length - 1][1] + 0.25) : m.loop ? m.dur * (n - 1) / n : m.dur * 0.85;
    for (let i = 0; i < n; i++) {
      const t = t0 + (t1 - t0) * i / (n - 1);
      const f = figure(m); f.root.position.z = (i - (n - 1) / 2) * gap; poseAt(f, m, t);
      gl.figs.push(f);
      const s = label(`${t.toFixed(2)} 秒${phaseAt(m, t) ? ` · ${PHASE_NAMES[phaseAt(m, t)]}` : ''}`);
      s.position.set(0, 2.15 * lookOf(m).scale, f.root.position.z); gl.scene.add(s); gl.labels.push(s);
    }
  }
  function label(text) {
    const c = document.createElement('canvas'); const x = c.getContext('2d'); x.font = '600 40px system-ui, sans-serif';
    const w = Math.ceil(x.measureText(text).width) + 24; c.width = w; c.height = 56;
    x.font = '600 40px system-ui, sans-serif'; x.fillStyle = 'rgba(30,34,40,0.78)'; x.beginPath(); x.roundRect(0, 0, w, 56, 10); x.fill();
    x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.fillText(text, 12, 30);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex })); s.scale.set(0.17 * w / 56, 0.17, 1);
    return s;
  }
  const phaseAt = (m, t) => (m.phases || []).find(([a, b]) => t >= a && t < b)?.[2];

  function choose(id) {
    S.move = all.find((m) => m.id === id) || MOVES[0];
    S.t = 0; S.hold = 0; S.playing = true;
    ui.list.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.id === S.move.id));
    // the phases under the scrubber
    ui.bands.innerHTML = (S.move.phases || []).map(([a, b, k]) => `<i style="left:${a / S.move.dur * 100}%;width:${(b - a) / S.move.dur * 100}%;background:${PHASE_COLORS[k]}" title="${PHASE_NAMES[k]}"></i>`).join('');
    ui.$('.title').textContent = S.move.name;
    ui.$('.info').textContent = info(S.move);
    layout(); sync();
  }
  function info(m) {
    if (m.raw) { const c = lib.clips[m.raw]; return `原始片段 · ${c.dur.toFixed(2)} 秒${Math.abs(c.travel) > 0.05 ? ` · 录的时候往前走了 ${c.travel.toFixed(2)} 米` : ''}`; }
    const s = m.spec;
    if (s?.anim) {
      const r = blowRates(lib, s);
      return `前摇 ${s.windup.toFixed(2)} 秒 · 出手 ${s.active.toFixed(2)} · 收招 ${s.recover.toFixed(2)}；片段 ${s.anim}，前摇按 ${r.windup.toFixed(2)} 倍速放`;
    }
    const legend = [...new Set((m.phases || []).map((p) => p[2]))].map((k) => PHASE_NAMES[k]).join('、');
    return legend ? `进度条上标了：${legend}` : '';
  }
  function restart() { S.t = 0; S.hold = 0; if (!S.sheet) poseAt(gl.figs[0], S.move, 0); }
  function seek(t) { S.t = Math.max(0, Math.min(S.move.dur, t)); if (!S.sheet) poseAt(gl.figs[0], S.move, S.t); }
  function sync() {
    if (!ui) return;
    ui.$('.play').textContent = S.playing ? '❚❚ 暂停' : '▶ 播放';
    ui.el.querySelectorAll('.sp').forEach((b) => b.classList.toggle('on', Number(b.dataset.k) === S.speed));
    ui.$('.sheet').classList.toggle('on', S.sheet);
    ui.range.value = String(Math.round(S.t / S.move.dur * 1000));
    const ph = phaseAt(S.move, S.t);
    ui.$('.time').textContent = `${S.t.toFixed(2)} / ${S.move.dur.toFixed(2)} 秒${ph ? ` · ${PHASE_NAMES[ph]}` : ''}`;
  }

  function setOpen(on) {
    if (on && !ui) { build(); choose(S.move.id); }
    S.open = on; ui.el.hidden = !on; btn.classList.toggle('on', on);
    (on ? onOpen : onClose)?.();
  }
  btn.onclick = () => setOpen(!S.open);

  return {
    get open() { return S.open; },
    /** Opens the bench on a move (for links and screenshots). */
    show(id, { sheet = false, t = null } = {}) {
      if (!ui) { build(); }
      S.sheet = sheet; setOpen(true); choose(id);
      if (t != null) { S.playing = false; seek(t); sync(); }
    },
    frame(dt) {
      if (!S.open) return;
      const m = S.move;
      if (S.playing && !S.sheet) {
        const f = gl.figs[0];
        if (S.t >= m.dur && !m.loop) {
          S.hold += dt; if (S.hold > 0.7) restart();
        } else {
          let left = dt * S.speed;
          const env = { pos: [0, 0, 0], yaw: 0, ground: flat };
          while (left > 1e-6) {
            const h = Math.min(DT, left); left -= h;
            S.t += h;
            if (m.loop && S.t >= m.dur) S.t -= m.dur;
            if (!m.loop && S.t >= m.dur) { S.t = m.dur; break; }
            if (m.raw) f.showClip(m.raw, S.t); else f.update(m.at(S.t), h, env);
          }
        }
        sync();
      }
      // the camera: round the figure (the whole row, laid out)
      const sc = lookOf(m).scale;
      const w = gl.canvas.clientWidth; const h = gl.canvas.clientHeight;
      if (gl.canvas.width !== Math.floor(w * gl.renderer.getPixelRatio()) || gl.canvas.height !== Math.floor(h * gl.renderer.getPixelRatio())) {
        gl.renderer.setSize(w, h, false); gl.camera.aspect = w / h; gl.camera.updateProjectionMatrix();
      }
      // laid out: back far enough for the whole row in the part of the screen the list leaves free
      const free = Math.max(0.4, (w - (w > 600 ? 250 : 0)) / w);
      const rowDist = S.sheet ? (gl.figs.length * 1.6 * sc + 0.2) / 2 / Math.tan(THREE.MathUtils.degToRad(gl.camera.fov / 2)) / gl.camera.aspect / free : 0;
      const d = Math.max(S.dist * sc, rowDist);
      const tgt = new THREE.Vector3(0, 0.95 * sc, 0);
      // the list covers the right of a wide screen: the figure goes in the middle of what is left
      if (w > 600) {
        const vw = 2 * d * Math.tan(THREE.MathUtils.degToRad(gl.camera.fov / 2)) * gl.camera.aspect;
        tgt.addScaledVector(new THREE.Vector3(Math.cos(S.yaw), 0, -Math.sin(S.yaw)), vw * 125 / w);
      }
      // the panels cover the top and bottom (most of a tall screen): the figure goes in the middle of the band between them
      const top = ui.$('.bench-top').getBoundingClientRect().bottom;
      const ctlTop = ui.$('.bench-ctl').getBoundingClientRect().top;
      const low = w > 600 ? ctlTop : Math.min(ui.list.getBoundingClientRect().top, ctlTop);
      if (low - top > 80) tgt.y += ((top + low) / 2 - h / 2) / h * 2 * d * Math.tan(THREE.MathUtils.degToRad(gl.camera.fov / 2));
      gl.camera.position.set(tgt.x + d * Math.sin(S.yaw) * Math.cos(S.pitch), tgt.y + d * Math.sin(S.pitch), tgt.z + d * Math.cos(S.yaw) * Math.cos(S.pitch));
      gl.camera.lookAt(tgt);
      gl.renderer.render(gl.scene, gl.camera);
    },
  };
}
