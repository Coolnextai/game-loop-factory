// Generic browser entry for generated grid games: wires logic + the generic
// view + keyboard input and exposes window.__game (docs/contracts.md section 3).
import * as logic from './logic.js';
import config from './config.js';
import { createView } from './view.js';

const query = new URLSearchParams(location.search);
const headless = query.has('headless');
let seed = Number(query.get('seed') || 1) >>> 0;
let state = logic.init(config.params, config.level, seed);
const view = createView(document.getElementById('view'));
const hud = document.getElementById('hud');
const banner = document.getElementById('banner');
let lastEvents = [];

function updateHud() {
  const o = logic.observe(state);
  if (o.events && o.events.length) lastEvents = o.events.slice(-3);
  hud.textContent = `HP ${o.player.hp}/${o.player.maxHp} · ${o.collected}/${o.required} · ${Math.ceil(o.timeLeftTicks / o.tickRate)}s · action ${o.player.dashReady ? 'ready' : '…'}${lastEvents.length ? ' · ' + lastEvents.join(', ') : ''}`;
  banner.hidden = o.status === 'running';
  if (o.status !== 'running') banner.textContent = `${o.status === 'won' ? 'Won' : 'Lost (' + o.endReason + ')'} — press R`;
}

window.__game = {
  meta: logic.meta,
  build: config.build,
  reset(nextSeed = 1) {
    seed = nextSeed >>> 0;
    state = logic.init(config.params, config.level, seed);
    return logic.hashState(state);
  },
  step(actions = { dir: 0 }, n = 1) {
    for (let i = 0; i < n; i++) logic.step(state, Array.isArray(actions) ? (actions[i] || { dir: 0 }) : actions);
    return logic.hashState(state);
  },
  hash: () => logic.hashState(state),
  status: () => logic.status(state),
  observe: () => logic.observe(state),
  getState: () => JSON.parse(JSON.stringify(state)),
  runSelfTests: () => logic.selfTests(),
  render() { view.render(state); updateHud(); },
};

const keys = new Set();
let actionQueued = false;
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') { actionQueued = true; e.preventDefault(); }
  if (e.code === 'KeyR') window.__game.reset((seed + 1) >>> 0);
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

// touch: an on-screen pad (shown on touch screens, or with ?touch=1)
const touchDirs = new Set();
if (!headless && (matchMedia('(pointer: coarse)').matches || query.has('touch'))) {
  const pad = document.createElement('div');
  pad.className = 'pad';
  document.body.classList.add('touch');
  pad.innerHTML = '<button data-d="1" aria-label="up">▲</button><button data-d="4" aria-label="left">◀</button><button data-d="2" aria-label="right">▶</button><button data-d="3" aria-label="down">▼</button><button data-a="1" class="act" aria-label="action">●</button><button data-r="1" class="rst" aria-label="restart">R</button>';
  document.body.appendChild(pad);
  for (const b of pad.querySelectorAll('button')) {
    const down = (e) => {
      e.preventDefault();
      if (b.dataset.d) touchDirs.add(Number(b.dataset.d));
      if (b.dataset.a) actionQueued = true;
      if (b.dataset.r) window.__game.reset((seed + 1) >>> 0);
    };
    const up = () => { if (b.dataset.d) touchDirs.delete(Number(b.dataset.d)); };
    b.addEventListener('pointerdown', down);
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, up);
  }
}

function currentAction() {
  let dir = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) dir = 1;
  else if (keys.has('KeyD') || keys.has('ArrowRight')) dir = 2;
  else if (keys.has('KeyS') || keys.has('ArrowDown')) dir = 3;
  else if (keys.has('KeyA') || keys.has('ArrowLeft')) dir = 4;
  if (!dir && touchDirs.size) dir = [...touchDirs].at(-1);
  const a = { dir, dash: actionQueued };
  actionQueued = false;
  return a;
}

if (!headless) {
  const stepMs = 1000 / logic.meta.tickRate;
  let last = performance.now();
  let acc = 0;
  const frame = (now) => {
    acc += Math.min(250, now - last);
    last = now;
    while (acc >= stepMs) { logic.step(state, currentAction()); acc -= stepMs; }
    window.__game.render();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
} else {
  window.__game.render();
}
