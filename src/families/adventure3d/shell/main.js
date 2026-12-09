// Generic browser entry for adventure3d games: fixed 30 Hz simulation, the
// generic view, keyboard / gamepad / touch input relative to the camera, the
// HUD, and window.__game for tests. Nothing here knows the game.
import * as logic from './logic.js';
import * as E from './engine/index.js';
import config from './config.js';
import { createView } from './view.js';
import { createHud } from './hud.js';

const query = new URLSearchParams(location.search);
const headless = query.has('headless');
let seed = Number(query.get('seed') || 1) >>> 0;
const world = E.loadWorld(config.world);
let state = logic.init(config.params, config.world, seed);
let prev = logic.observe(state);
let cur = prev;

document.title = config.title || logic.meta.id;
const view = createView(document.getElementById('view'), world, { sky: config.sky, light: config.light });
const hud = createHud({ meta: logic.meta, title: config.title, pitch: config.pitch, headless, world });

// ---- camera
const cam = { yaw: 0, pitch: 0.38, dist: 9, touched: -1e9 };
function resetCamera() {
  cam.yaw = cur.player.yaw || 0;
  cam.pitch = 0.38;
}
resetCamera();

// ---- input
const keys = new Set();
const pressedOnce = new Set(); // a press shorter than one tick still counts
const KEY_BUTTON = { Space: 'a', KeyJ: 'b', KeyK: 'x', KeyL: 'y' };
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  hud.dismissIntro();
  if (KEY_BUTTON[e.code]) pressedOnce.add(KEY_BUTTON[e.code]);
  if (e.code === 'KeyR') { reset((seed + 1) >>> 0); return; }
  if (e.code === 'KeyC') resetCamera();
  if (e.code === 'KeyM' && hud.atlas) hud.atlas.toggle();
  keys.add(e.code);
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

const canvas = document.getElementById('view');
let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  hud.dismissIntro();
  if (e.pointerType === 'touch') return;
  drag = { x: e.clientX, y: e.clientY };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  cam.yaw -= (e.clientX - drag.x) * 0.006;
  cam.pitch = E.clamp(cam.pitch + (e.clientY - drag.y) * 0.004, -0.2, 1.3);
  drag = { x: e.clientX, y: e.clientY };
  cam.touched = performance.now();
});
canvas.addEventListener('pointerup', () => { drag = null; });
canvas.addEventListener('wheel', (e) => { cam.dist = E.clamp(cam.dist + Math.sign(e.deltaY) * 0.8, 4, 18); e.preventDefault(); }, { passive: false });

const touch = hud.touchControls(); // { stick: [x, y], buttons: Set, look: [dx, dy] } or null

function gamepad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) if (p && p.connected) return p;
  return null;
}

const dead = (v) => (Math.abs(v) < 0.15 ? 0 : v);

/** Sample input for one tick: camera-relative stick -> world-space move. */
function sampleAction(dt) {
  let ix = 0; let iz = 0;
  if (keys.has('KeyW')) iz += 1;
  if (keys.has('KeyS')) iz -= 1;
  if (keys.has('KeyD')) ix += 1;
  if (keys.has('KeyA')) ix -= 1;
  const held = { a: keys.has('Space'), b: keys.has('KeyJ'), x: keys.has('KeyK'), y: keys.has('KeyL') };
  let turn = (keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0);
  let tilt = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
  const pad = gamepad();
  if (pad) {
    ix += dead(pad.axes[0] || 0);
    iz -= dead(pad.axes[1] || 0);
    turn -= dead(pad.axes[2] || 0);
    tilt -= dead(pad.axes[3] || 0);
    ['a', 'b', 'x', 'y'].forEach((k, i) => { if (pad.buttons[i]?.pressed) held[k] = true; });
  }
  if (touch) {
    ix += touch.stick[0];
    iz += touch.stick[1];
    for (const k of touch.buttons) held[k] = true;
    cam.yaw -= touch.look[0] * 0.006;
    cam.pitch = E.clamp(cam.pitch + touch.look[1] * 0.004, -0.2, 1.3);
    if (touch.look[0] || touch.look[1]) cam.touched = performance.now();
    touch.look[0] = 0; touch.look[1] = 0;
  }
  for (const k of pressedOnce) held[k] = true;
  pressedOnce.clear();
  if (turn || tilt) {
    cam.yaw += turn * 2.4 * dt;
    cam.pitch = E.clamp(cam.pitch + tilt * 1.4 * dt, -0.2, 1.3);
    cam.touched = performance.now();
  }
  const l = Math.hypot(ix, iz);
  if (l > 1) { ix /= l; iz /= l; }
  const f = [Math.sin(cam.yaw), Math.cos(cam.yaw)];
  const r = [-Math.cos(cam.yaw), Math.sin(cam.yaw)];
  return { move: [f[0] * iz + r[0] * ix, f[1] * iz + r[1] * ix], ...held };
}

// ---- simulation
function doStep(action) {
  logic.step(state, action);
  prev = cur;
  cur = logic.observe(state);
  hud.onStep(cur);
}

function reset(nextSeed) {
  seed = nextSeed >>> 0;
  state = logic.init(config.params, config.world, seed);
  cur = logic.observe(state);
  prev = cur;
  resetCamera();
  hud.onReset(cur);
  return logic.hashState(state);
}

window.__game = {
  meta: logic.meta,
  build: config.build,
  reset,
  step(actions = {}, n = 1) {
    for (let i = 0; i < n; i++) doStep(Array.isArray(actions) ? (actions[i] || {}) : actions);
    return logic.hashState(state);
  },
  hash: () => logic.hashState(state),
  status: () => logic.status(state),
  observe: () => logic.observe(state),
  getState: () => JSON.parse(JSON.stringify(state)),
  runSelfTests: () => logic.selfTests(),
  camera: cam,
  render() { draw(1); },
  map(open) { if (hud.atlas) { hud.atlas.toggle(open); draw(1); } },
  known: () => (hud.atlas ? hud.atlas.known() : null),
};

function lerpObs(a, b, t) {
  if (t >= 1 || a === b) return b;
  const lp = (p, q) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
  const ly = (p, q) => p + E.angleDiff(p, q) * t;
  const before = new Map((a.entities || []).map((e) => [e.id, e]));
  return {
    ...b,
    player: { ...b.player, pos: lp(a.player.pos, b.player.pos), yaw: ly(a.player.yaw || 0, b.player.yaw || 0) },
    entities: (b.entities || []).map((e) => {
      const o = before.get(e.id);
      return o && E.distXZ(o.pos, e.pos) < 6 ? { ...e, pos: lp(o.pos, e.pos), yaw: ly(o.yaw || 0, e.yaw || 0) } : e;
    }),
  };
}

function draw(alpha) {
  const obs = lerpObs(prev, cur, alpha);
  view.render(obs, cam);
  hud.render(obs, cam);
}

// ---- main loop: fixed ticks, interpolated frames
let last = performance.now();
let acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!headless && !hud.paused()) {
    acc += dt;
    let n = 0;
    while (acc >= E.DT && n < 5) {
      if (logic.status(state) === 'running') doStep(sampleAction(E.DT));
      acc -= E.DT;
      n++;
    }
    if (n === 5) acc = 0;
    // the camera drifts behind a moving player when left alone
    const p = cur.player;
    const speed = Math.hypot(p.vel[0], p.vel[2]);
    if (speed > 1 && now - cam.touched > 1500 && Math.abs(E.angleDiff(cam.yaw, p.yaw)) < 2.2) {
      cam.yaw += E.angleDiff(cam.yaw, p.yaw) * Math.min(1, dt * 0.8);
    }
  }
  draw(headless ? 1 : Math.min(1, acc / E.DT));
  requestAnimationFrame(frame);
}
hud.onReset(cur);
requestAnimationFrame(frame);
