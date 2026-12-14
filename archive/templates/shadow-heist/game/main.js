// Shadow Heist — browser entry. Wires logic + view + input and exposes the
// window.__game bridge that the evaluator drives in headless runs.
import * as logic from './logic.js';
import config from './config.js';
import { createView } from './view.js';

const query = new URLSearchParams(location.search);
const headless = query.has('headless');
let seed = Number(query.get('seed') || 1) >>> 0;
let state = logic.init(config.params, config.level, seed);

const canvas = document.getElementById('view');
const view = createView(canvas, state);

const hud = {
  hp: document.getElementById('hud-hp'),
  loot: document.getElementById('hud-loot'),
  alarm: document.getElementById('hud-alarm'),
  time: document.getElementById('hud-time'),
  dash: document.getElementById('hud-dash'),
  banner: document.getElementById('banner'),
};

function updateHud() {
  const o = logic.observe(state);
  hud.hp.textContent = `${o.player.hp}/${o.player.maxHp}`;
  hud.loot.textContent = `${o.collected}/${o.required}`;
  hud.alarm.textContent = o.enemies.some((e) => e.chasing) ? 'ALARM' : o.player.hidden ? 'hidden' : 'quiet';
  hud.time.textContent = `${Math.ceil(o.timeLeftTicks / o.tickRate)}s`;
  hud.dash.textContent = o.player.dashReady ? 'ready' : '…';
  if (o.status === 'running') {
    hud.banner.hidden = true;
  } else {
    hud.banner.hidden = false;
    hud.banner.textContent = o.status === 'won'
      ? 'Clean getaway! Press R to play again'
      : (o.endReason === 'time' ? 'Dawn broke — press R' : 'Caught for good — press R');
  }
}

window.__game = {
  meta: logic.meta,
  build: config.build,
  reset(nextSeed = 1) {
    seed = nextSeed >>> 0;
    state = logic.init(config.params, config.level, seed);
    view.rebuild(state);
    return logic.hashState(state);
  },
  // step(actions, n): actions is one action or an array (index i used for tick i)
  step(actions = { dir: 0 }, n = 1) {
    for (let i = 0; i < n; i++) {
      const a = Array.isArray(actions) ? (actions[i] || { dir: 0 }) : actions;
      logic.step(state, a);
    }
    return logic.hashState(state);
  },
  hash: () => logic.hashState(state),
  status: () => logic.status(state),
  observe: () => logic.observe(state),
  getState: () => JSON.parse(JSON.stringify(state)),
  runSelfTests: () => logic.selfTests(),
  render(timeMs = 0) { view.render(state, timeMs); updateHud(); },
};

// ------------------------------------------------------------ live play

const keys = new Set();
let dashQueued = false;
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') { dashQueued = true; e.preventDefault(); }
  if (e.code === 'KeyR') window.__game.reset((seed + 1) >>> 0);
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

function currentAction() {
  let dir = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) dir = 1;
  else if (keys.has('KeyD') || keys.has('ArrowRight')) dir = 2;
  else if (keys.has('KeyS') || keys.has('ArrowDown')) dir = 3;
  else if (keys.has('KeyA') || keys.has('ArrowLeft')) dir = 4;
  const a = { dir, dash: dashQueued };
  dashQueued = false;
  return a;
}

if (!headless) {
  const stepMs = 1000 / logic.meta.tickRate;
  let last = performance.now();
  let acc = 0;
  const frame = (now) => {
    acc += Math.min(250, now - last);
    last = now;
    while (acc >= stepMs) {
      logic.step(state, currentAction());
      acc -= stepMs;
    }
    view.render(state, now);
    updateHud();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
} else {
  window.__game.render(0);
}
