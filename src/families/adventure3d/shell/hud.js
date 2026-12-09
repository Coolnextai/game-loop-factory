// Generic HUD for adventure3d games: intro card, health, resources, mode,
// the game's own hud items, objectives with distance and direction, region
// names, player-facing messages, the end banner and touch controls.
// Built from observe() and meta only. Big worlds add the compass and map (atlas.js),
// the journal (observe().journal) and the prompt of what can be done here (observe().prompt).
import { createAtlas } from './atlas.js';

// common movement modes in the player's language; any other mode shows as the rules name it
const MODES = { walk: '步行', run: '奔跑', air: '空中', jump: '空中', glide: '滑翔', swim: '游水', climb: '攀爬', fly: '飞行', fall: '下落', dash: '冲刺', ride: '骑乘', boat: '行船', sled: '滑行' };

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

const BUTTON_KEYS = { a: 'Space', b: 'J', x: 'K', y: 'L' };

export function createHud({ meta, title, pitch, headless, world }) {
  const root = document.getElementById('hud');
  const left = el('div', 'panel left');
  const right = el('div', 'panel right');
  const toasts = el('div', 'toasts');
  const regionName = el('div', 'region');
  const banner = el('div', 'banner');
  banner.hidden = true;
  const legend = el('div', 'legend');
  const prompt = el('div', 'prompt');
  prompt.hidden = true;
  root.append(left, right, toasts, regionName, banner, prompt, legend);
  const atlas = world ? createAtlas(world, root) : null;
  let journalSeen = 0;

  const controls = Object.entries(meta.controls || {}).filter(([, label]) => label);
  legend.textContent = [
    'WASD 移动',
    ...controls.map(([k, label]) => `${BUTTON_KEYS[k] || k} ${label}`),
    '←→ / 拖动 转镜头',
    ...(atlas ? ['M 地图'] : []),
    'R 重来',
  ].join('   ·   ');

  // intro card: also gives the frame keyboard focus with one click
  const intro = el('div', 'intro');
  intro.append(el('h1', '', title || meta.id));
  if (pitch) intro.append(el('p', 'pitch', pitch));
  const list = el('ul', 'keys');
  list.append(el('li', '', 'WASD 移动（相对镜头）'));
  for (const [k, label] of controls) list.append(el('li', '', `${BUTTON_KEYS[k] || k}　${label}`));
  list.append(el('li', '', '←→ ↑↓ 或鼠标拖动 转镜头 · C 镜头回正'));
  if (atlas) list.append(el('li', '', 'M　地图和手记'));
  intro.append(list, el('p', 'start', '点击或按任意键开始'));
  intro.hidden = !!headless;
  document.body.append(intro);
  let introOpen = !headless;
  intro.addEventListener('pointerdown', () => dismissIntro());

  function dismissIntro() {
    if (!introOpen) return;
    introOpen = false;
    intro.hidden = true;
    window.focus();
  }

  let lastRegion = null;
  let regionUntil = 0;
  const toastList = [];

  // a message the rules repeat is shown once with a count, and not again for a while
  const lastSaid = new Map();
  function toast(text, kind = '') {
    const now = performance.now();
    const showing = toastList.find((x) => x.text === text);
    if (showing) {
      showing.n++;
      showing.until = now + 2600;
      showing.node.textContent = `${text} ×${showing.n}`;
      return;
    }
    if (!kind && now - (lastSaid.get(text) ?? -Infinity) < 20000) return;
    lastSaid.set(text, now);
    const t = el('div', `toast ${kind}`, text);
    toasts.append(t);
    toastList.push({ node: t, text, n: 1, until: now + 2600 });
    while (toastList.length > 4) toastList.shift().node.remove();
  }

  function onStep(obs) {
    for (const m of obs.messages || []) toast(String(m));
    const j = Array.isArray(obs.journal) ? obs.journal : [];
    for (let k = journalSeen; k < j.length; k++) toast(`手记：${j[k].title || ''}`, 'journal');
    journalSeen = j.length;
    if (atlas) atlas.track(obs);
    if (obs.region !== lastRegion) {
      if (obs.region) { regionName.textContent = obs.region; regionUntil = performance.now() + 2200; }
      lastRegion = obs.region;
    }
  }

  function onReset(obs) {
    lastSaid.clear();
    journalSeen = Array.isArray(obs.journal) ? obs.journal.length : 0;
    if (atlas) { atlas.reset(); atlas.track(obs); }
    lastRegion = obs.region;
    regionName.textContent = obs.region || '';
    regionUntil = performance.now() + 2200;
    for (const t of toastList) t.node.remove();
    toastList.length = 0;
  }

  function bar(value, max) {
    const outer = el('span', 'bar');
    const inner = el('span', 'fill');
    inner.style.width = `${Math.max(0, Math.min(1, value / (max || 1))) * 100}%`;
    outer.append(inner);
    return outer;
  }

  function render(obs, cam) {
    const p = obs.player;
    left.replaceChildren();
    left.append(el('div', 'title', title || meta.id));
    // a few hearts; health on a bigger scale (warmth out of 100) is a bar, or nothing when a
    // resource already shows the same value
    if ((p.maxHp || 0) <= 10) {
      const hearts = el('div', 'hearts');
      for (let i = 0; i < Math.max(0, p.maxHp || 0); i++) hearts.append(el('span', i < p.hp ? 'heart on' : 'heart', '♥'));
      left.append(hearts);
    } else if (!(obs.resources || []).some((r) => Math.abs(r.value - p.hp) < 0.5 && Math.abs((r.max || 0) - p.maxHp) < 0.5)) {
      const row = el('div', 'res');
      row.append(el('span', 'name', '生命'), bar(p.hp, p.maxHp), el('span', 'num', `${Math.round(p.hp)}`));
      left.append(row);
    }
    for (const r of obs.resources || []) {
      const row = el('div', 'res');
      row.append(el('span', 'name', r.name || r.id), bar(r.value, r.max), el('span', 'num', `${Math.round(r.value)}`));
      left.append(row);
    }
    const info = [];
    if (p.mode) info.push(MODES[p.mode] || p.mode);
    for (const h of obs.hud || []) info.push(`${h.label} ${h.value}`);
    if (info.length) left.append(el('div', 'info', info.join(' · ')));

    right.replaceChildren();
    if (obs.goal?.label) right.append(el('div', 'goal', obs.goal.label));
    for (const o of obs.objectives || []) {
      const row = el('div', `obj${o.done ? ' done' : ''}${o.locked ? ' locked' : ''}${o.optional ? ' optional' : ''}`);
      row.append(el('span', 'mark', o.done ? '✓' : o.locked ? '🔒' : '○'), el('span', 'label', o.label));
      if (!o.done && o.pos) {
        const dx = o.pos[0] - p.pos[0];
        const dz = o.pos[2] - p.pos[2];
        const d = Math.hypot(dx, dz);
        const a = Math.atan2(dx, dz) - cam.yaw; // 0 = straight ahead on screen
        const arrow = el('span', 'arrow', '↑');
        arrow.style.transform = `rotate(${-a}rad)`;
        row.append(arrow, el('span', 'dist', `${Math.round(d)}m`));
      }
      right.append(row);
    }

    right.hidden = !right.childElementCount;
    prompt.hidden = !obs.prompt;
    if (obs.prompt) prompt.textContent = String(obs.prompt);
    if (atlas) atlas.update(obs, cam);

    const now = performance.now();
    regionName.style.opacity = now < regionUntil ? '1' : '0';
    while (toastList.length && toastList[0].until < now) toastList.shift().node.remove();

    banner.hidden = obs.status === 'running';
    if (obs.status !== 'running') {
      banner.textContent = obs.status === 'won' ? '完成！按 R 再玩一局' : `失败（${obs.endReason || ''}）· 按 R 重来`;
      banner.className = `banner ${obs.status}`;
    }
  }

  function touchControls() {
    const query = new URLSearchParams(location.search);
    if (headless || !(matchMedia('(pointer: coarse)').matches || query.has('touch'))) return null;
    document.body.classList.add('touch');
    const t = { stick: [0, 0], buttons: new Set(), look: [0, 0] };
    const pad = el('div', 'stick');
    const knob = el('div', 'knob');
    pad.append(knob);
    const btns = el('div', 'tbuttons');
    for (const k of ['y', 'x', 'b', 'a']) {
      const label = meta.controls?.[k];
      if (!label && k !== 'a') continue;
      const b = el('button', `tb tb-${k}`, (label || k).slice(0, 4));
      b.addEventListener('pointerdown', (e) => { t.buttons.add(k); b.setPointerCapture(e.pointerId); e.preventDefault(); });
      b.addEventListener('pointerup', () => t.buttons.delete(k));
      b.addEventListener('pointercancel', () => t.buttons.delete(k));
      btns.append(b);
    }
    document.body.append(pad, btns);
    let origin = null;
    pad.addEventListener('pointerdown', (e) => { dismissIntro(); origin = [e.clientX, e.clientY]; pad.setPointerCapture(e.pointerId); });
    pad.addEventListener('pointermove', (e) => {
      if (!origin) return;
      let dx = (e.clientX - origin[0]) / 50; let dy = (e.clientY - origin[1]) / 50;
      const l = Math.hypot(dx, dy);
      if (l > 1) { dx /= l; dy /= l; }
      t.stick = [dx, -dy];
      knob.style.transform = `translate(${dx * 30}px, ${dy * 30}px)`;
    });
    const end = () => { origin = null; t.stick = [0, 0]; knob.style.transform = ''; };
    pad.addEventListener('pointerup', end);
    pad.addEventListener('pointercancel', end);
    // drag anywhere else on the view to look around
    const view = document.getElementById('view');
    let look = null;
    view.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') { dismissIntro(); look = [e.clientX, e.clientY]; } });
    view.addEventListener('pointermove', (e) => {
      if (!look || e.pointerType !== 'touch') return;
      t.look[0] += e.clientX - look[0];
      t.look[1] += e.clientY - look[1];
      look = [e.clientX, e.clientY];
    });
    view.addEventListener('pointerup', () => { look = null; });
    return t;
  }

  return { render, onStep, onReset, dismissIntro, touchControls, toast, paused: () => introOpen, atlas };
}
