// The fight from the game's camera, on contact sheets: each weapon class (and the sword with the
// shield) through the sequences of src/act/fightlook.js (combo, charged blow, dash, jump attack,
// running with the weapon out, guard, blows while running), played by the real fight and drawn by
// the real figure. One row a sequence, eight frames across it, always with its worst frame; a
// frame where the weapon goes into the body is drawn red and says how deep and where.
// Look at these before showing a change to the fight to anyone.
//   node scripts/act-fightsheet.mjs <out dir> [--side]   -> <out dir>/fight-sword.png, fight-sword-shield.png, fight-hammer.png
//   (--side: from the hero's right side instead, -side.png; a weapon pointed ahead is foreshortened from behind)
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import R from '@dimforge/rapier3d-compat';
import * as sim from '../src/act/sim.js';
import { loadLibrary } from '../src/act/clips.js';
import { createFigure } from '../src/act/figure.js';
import { GEARS, sequences, record, weaponDepth, CLIP } from '../src/act/fightlook.js';
import { serveAct } from '../src/act/serve.js';

async function loadPlaywright() {
  try { return await import('playwright'); } catch { /* fall through */ }
  return createRequire(import.meta.url)(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
}
const args = process.argv.slice(2);
const SIDE = args.includes('--side');
const out = path.resolve(args.find((a) => !a.startsWith('--')) || 'act-fight');
await fs.mkdir(out, { recursive: true });
await R.init();
const lib = loadLibrary(JSON.parse(await fs.readFile(new URL('../src/act/anim/ual.json', import.meta.url), 'utf8')));
const flat = () => ({ y: 0, n: [0, 1, 0] });
const COLS = 8;

// record every sequence and pick its frames: COLS across what happens, the worst one among them
const sheets = [];
for (const [main, off, name] of GEARS) {
  const rows = [];
  for (const seq of sequences(main)) {
    const frames = record(R, sim, [main, off], seq);
    const fig = createFigure(lib, { weapon: main, shield: off === 'shield' });
    let worst = -1; let wi = 0; let s = -1; let e = 0;
    frames.forEach((f, i) => {
      fig.update(f.a, sim.DT, { pos: f.feet, yaw: f.yaw, ground: flat });
      const [d] = weaponDepth(fig, main);
      if (d > worst) { worst = d; wi = i; }
      const busy = (f.a.fight && f.a.fight.pose !== 'ready') || (f.a.speed || 0) > 0.3 || !['idle'].includes(f.a.pose);
      if (busy) { if (s < 0) s = i; e = i; }
    });
    if (s < 0) { s = 0; e = frames.length - 1; }
    const pick = Array.from({ length: COLS }, (_, k) => Math.round(s + ((e - s) * k) / (COLS - 1)));
    if (worst > CLIP) { let near = 0; pick.forEach((p, k) => { if (Math.abs(p - wi) < Math.abs(pick[near] - wi)) near = k; }); pick[near] = wi; }
    rows.push({ name: seq.name, frames, pick: [...new Set(pick)].sort((a, b) => a - b) });
  }
  sheets.push({ file: `fight-${main}${off === 'none' ? '' : `-${off}`}${SIDE ? '-side' : ''}.png`, title: name, main, off, rows, view: SIDE ? 90 : 30 });
}

const PAGE = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;background:#fff}</style>
<script type="importmap">{ "imports": { "three": "/vendor/three/three.module.js" } }</script></head><body><script type="module">
import * as THREE from 'three';
import { loadLibrary } from '/clips.js';
import { createFigure } from '/figure.js';
import { weaponDepth, CLIP } from '/fightlook.js';
const lib = loadLibrary(await (await fetch('/anim/ual.json')).json());
const sheet = await (await fetch('/__sheet.json')).json();
const COLS = ${COLS}; const CW = 220; const CH = 260; const TOP = 34;
const W = COLS * CW; const H = TOP + sheet.rows.length * CH;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(W, H); renderer.setClearColor('#ffffff'); document.body.appendChild(renderer.domElement); renderer.setScissorTest(true);
const flat = () => ({ y: 0, n: [0, 1, 0] }); const DT = 1 / 60;
const labels = [{ x: 8, y: 6, text: sheet.title + '：' + (sheet.view === 90 ? '右侧面' : '游戏镜头（身后偏右 30°）') + '，每行一个动作，红色是武器穿进身体的帧', head: true }];
sheet.rows.forEach((row, r) => {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#eef1f4');
  scene.add(new THREE.HemisphereLight('#ffffff', '#8a8f96', 2.2)); const sun = new THREE.DirectionalLight('#ffffff', 1.6); sun.position.set(-3, 6, 4); scene.add(sun);
  scene.add(new THREE.GridHelper(80, 80, '#b8c0c8', '#cdd3d9'));
  const fig = createFigure(lib, { weapon: sheet.main, shield: sheet.off === 'shield' }); scene.add(fig.root);
  const bar = fig.rig.models[sheet.main].hand.children.find((o) => o.isMesh); const grey = bar.material.color.clone();
  let c = 0;
  row.frames.forEach((f, i) => {
    fig.update(f.a, DT, { pos: f.feet, yaw: f.yaw, ground: flat });
    if (i !== row.pick[c]) return;
    fig.root.position.set(f.feet[0], f.feet[1], f.feet[2]); fig.root.rotation.y = f.yaw;
    const [d, who] = weaponDepth(fig, sheet.main); const bad = d > CLIP;
    bar.material.color.set(bad ? '#e0301e' : grey);
    const yaw = f.yaw + sheet.view * Math.PI / 180; const focus = new THREE.Vector3(f.feet[0], f.feet[1] + 1.15, f.feet[2]);
    const cam = new THREE.PerspectiveCamera(50, CW / CH, 0.05, 100);
    cam.position.set(focus.x - Math.sin(yaw) * 3.4, focus.y + 0.9, focus.z - Math.cos(yaw) * 3.4); cam.lookAt(focus);
    const x = c * CW; const y = H - TOP - (r + 1) * CH;
    renderer.setViewport(x, y, CW, CH); renderer.setScissor(x, y, CW, CH); renderer.render(scene, cam);
    const ph = f.a.fight ? ({ windup: '前摇', active: '出手', recover: '收招' }[f.a.fight.phase] || { guard: '格挡', charge: '蓄力', ready: '持械', draw: '拔出' }[f.a.fight.pose] || f.a.fight.pose) : ({ run: '跑', sprint: '冲刺', idle: '站', jump: '跳', fall: '落', land: '落地', walk: '走', push: '顶住' }[f.a.pose] || f.a.pose);
    labels.push({ x: x + 4, y: TOP + r * CH + 4, text: (c === 0 ? row.name + ' · ' : '') + (i / 60).toFixed(2) + 's ' + ph + (bad ? ' · 穿进' + who + ' ' + Math.round(d * 100) + 'cm' : ''), bad });
    c++;
  });
});
const ov = document.createElement('div'); ov.style.cssText = 'position:absolute;left:0;top:0;width:' + W + 'px;height:' + H + 'px;pointer-events:none';
for (const l of labels) { const e = document.createElement('div'); e.textContent = l.text; e.style.cssText = 'position:absolute;left:' + l.x + 'px;top:' + l.y + 'px;font:' + (l.head ? 'bold 16px' : 'bold 12px') + ' sans-serif;color:' + (l.bad ? '#b00' : '#222') + ';background:#fffd;padding:2px 5px;border-radius:4px'; ov.appendChild(e); }
for (let r = 1; r < sheet.rows.length; r++) { const e = document.createElement('div'); e.style.cssText = 'position:absolute;left:0;width:' + W + 'px;top:' + (TOP + r * CH) + 'px;height:1px;background:#c9ced4'; ov.appendChild(e); }
document.body.appendChild(ov);
window.__done = true;
</script></body></html>`;

const { chromium } = await loadPlaywright();
const srv = await serveAct({ port: 0 });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
try {
  for (const sheet of sheets) {
    const p = await browser.newPage({ viewport: { width: COLS * 220, height: 400 } });
    p.on('pageerror', (e) => errors.push(e.stack || String(e)));
    await p.route('**/__sheet.html', (r) => r.fulfill({ contentType: 'text/html', body: PAGE }));
    await p.route('**/__sheet.json', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(sheet) }));
    await p.goto(`${srv.url}__sheet.html`);
    await p.waitForFunction(() => window.__done, null, { timeout: 120000 });
    await p.screenshot({ path: path.join(out, sheet.file), fullPage: true });
    await p.close();
    console.log(path.join(out, sheet.file));
  }
} finally {
  await browser.close(); await srv.close();
}
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
