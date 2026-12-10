// Generic HUD for adventure3d games: intro card, health, resources, mode,
// the game's own hud items, objectives with distance and direction, region
// names, player-facing messages, the end banner and touch controls.
// Built from observe() and meta only. Big worlds add the compass and map (atlas.js),
// the journal (observe().journal) and the prompt of what can be done here (observe().prompt).
import { createAtlas } from './atlas.js';

// common movement modes in the player's language; any other mode shows as the rules name it
const MODES = { attack: '攻击', heavy: '蓄力', charge: '蓄力', dodge: '翻滚', guard: '格挡', hurt: '受击', down: '倒下', sprint: '疾跑', walk: '步行', run: '奔跑', air: '空中', jump: '空中', glide: '滑翔', swim: '游水', climb: '攀爬', fly: '飞行', fall: '下落', dash: '冲刺', ride: '骑乘', boat: '行船', sled: '滑行' };

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

const BUTTON_KEYS = { a: 'Space', b: 'J', x: 'K', y: 'L' };
const HERO_KEYS = { a: 'Space', b: 'L', x: 'U', y: 'I' };
const HERO_CONTROLS = [['J / 左键', '攻击（按住蓄力重击）'], ['K / 右键', '格挡（刚好挡住会弹开）'], ['Shift', '点按翻滚 · 按住疾跑'], ['Space', '跳 · 贴墙按方向攀爬'], ['E', '互动'], ['Q', '锁定最近的敌人（再按放开）'], ['1-4', '换兵器 / 吃东西'], ['Tab', '背包']];

const shortLabel = (label) => {
  const head = String(label).split(/[：:（(，,；;。]/)[0].trim();
  return head.length > 10 ? `${head.slice(0, 10)}…` : head;
};

// rules sometimes put the key in the label ('L 燃一格燃料'): the HUD adds the key itself
const dropKey = (label, key) => String(label).replace(new RegExp(`^\\s*${key}\\s*[：:·、]?\\s+|^\\s*${key}\\s*[：:·、]\\s*`, 'i'), '');

export function createHud({ meta, title, pitch, headless, world, heroMode = false, onEquip = () => {} }) {
  const KEYS = heroMode ? HERO_KEYS : BUTTON_KEYS;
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

  // in hero games 'a' is the kit's jump: the game's own label for it is kept, the rest come from the kit
  const controls = Object.entries(meta.controls || {}).filter(([k, label]) => label && (!heroMode || k !== 'a'))
    .map(([k, label]) => [k, dropKey(label, KEYS[k] || k)]);
  legend.textContent = [
    'WASD 移动',
    ...(heroMode ? ['J 攻击', 'K 格挡', 'Shift 翻滚/疾跑', 'E 互动', 'Q 锁定', 'Tab 背包'] : []),
    // the legend keeps the name of each action (rules sometimes write a sentence: '按住 推 / 拖：油桶、雪橇……')
    ...controls.map(([k, label]) => `${KEYS[k] || k} ${shortLabel(label)}`),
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
  if (heroMode) for (const [k, label] of HERO_CONTROLS) list.append(el('li', '', `${k}　${label}`));
  for (const [k, label] of controls) list.append(el('li', '', `${KEYS[k] || k}　${label}`));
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

  // ---- hero games: stamina wheel by the body, health bars over hurt foes, hotbar, bag
  const wheel = el('div', 'stamina');
  wheel.innerHTML = '<svg viewBox="0 0 40 40"><circle class="track" cx="20" cy="20" r="15"/><circle class="fill" cx="20" cy="20" r="15"/></svg>';
  wheel.hidden = true;
  const bars = el('div', 'foebars');
  const hot = el('div', 'hotbar');
  hot.hidden = !heroMode;
  const bag = el('div', 'bag');
  bag.hidden = true;
  if (heroMode) root.append(wheel, bars, hot, bag);
  let bagOpen = false; let bagKey = '';
  function toggleBag(open) {
    bagOpen = open === undefined ? !bagOpen : !!open;
    bag.hidden = !bagOpen;
    bagKey = '';
  }
  const KIND_NAMES = { weapon: '兵器', armor: '护甲', charm: '饰物', food: '吃的', thing: '东西' };
  function renderBag(b) {
    const key = JSON.stringify(b);
    if (key === bagKey) return;
    bagKey = key;
    bag.replaceChildren(el('div', 'bag-title', '背包 · 点一下穿上 / 吃掉 · Tab 关上'));
    if (!b.items.length) bag.append(el('div', 'bag-empty', '还是空的'));
    for (const it of b.items) {
      const row = el('button', `bag-item${it.worn ? ' worn' : ''}`);
      const sw = el('span', 'swatch'); sw.style.background = it.color || '#999';
      row.append(sw, el('span', 'bag-name', `${it.name}${it.count > 1 ? ` ×${it.count}` : ''}`), el('span', 'bag-kind', `${KIND_NAMES[it.kind] || ''}${it.worn ? ' · 穿着' : ''}`), el('span', 'bag-text', it.text || ''));
      row.addEventListener('click', () => onEquip(it.id));
      bag.append(row);
    }
  }
  let hotKey = '';
  function renderHotbar(b) {
    const key = JSON.stringify([b.hotbar, b.items.map((i) => [i.id, i.count, i.worn])]);
    if (key === hotKey) return;
    hotKey = key;
    hot.replaceChildren();
    for (let i = 0; i < 4; i++) {
      const it = b.items.find((x) => x.id === b.hotbar[i]);
      const slot = el('div', `slot${it?.worn ? ' worn' : ''}${it ? '' : ' empty'}`);
      slot.append(el('span', 'key', String(i + 1)));
      if (it) { const sw = el('span', 'swatch'); sw.style.background = it.color || '#999'; slot.append(sw, el('span', 'name', `${it.name}${it.count > 1 ? ` ×${it.count}` : ''}`)); }
      hot.append(slot);
    }
  }
  function renderHero(obs, project, lock = null) {
    const p = obs.player;
    if (obs.bag) { renderHotbar(obs.bag); if (bagOpen) renderBag(obs.bag); }
    // stamina: shown while it is not full, next to the body
    const showW = Number.isFinite(p.stamina) && Number.isFinite(p.staminaMax) && p.stamina < p.staminaMax - 0.5 && project;
    wheel.hidden = !showW;
    if (showW) {
      const at = project([p.pos[0], p.pos[1] + (p.height || 1.8) * 0.9, p.pos[2]]);
      if (at) {
        wheel.style.transform = `translate(${at[0] + 34}px, ${at[1] - 30}px)`;
        const f = Math.max(0, p.stamina / p.staminaMax);
        wheel.querySelector('.fill').style.strokeDasharray = `${(f * 94.25).toFixed(1)} 94.25`;
        wheel.classList.toggle('tired', !!p.tired);
      }
    }
    // health bars over foes that were hurt lately
    bars.replaceChildren();
    if (!project) return;
    let n = 0;
    for (const e of obs.entities || []) {
      if (!e.hostile || !Number.isFinite(e.hp) || !Number.isFinite(e.maxHp) || n >= 10) continue;
      if (!(e.hurt || e.hp < e.maxHp || e.id === lock) || e.state === 'down') continue;
      if (Math.hypot(e.pos[0] - p.pos[0], e.pos[2] - p.pos[2]) > 40) continue;
      const at = project([e.pos[0], e.pos[1] + (e.size?.[1] || 1.8) + 0.45, e.pos[2]]);
      if (!at) continue;
      const b = el('div', e.id === lock ? 'foebar locked' : 'foebar');
      b.style.transform = `translate(${at[0] - 28}px, ${at[1]}px)`;
      if (e.id === lock) b.append(el('span', 'lockmark', '▼'));
      if (e.name) b.append(el('span', 'fname', e.name));
      const fill = el('span', 'ffill'); fill.style.width = `${Math.max(0, e.hp / e.maxHp) * 100}%`;
      const track = el('span', 'ftrack'); track.append(fill);
      b.append(track);
      bars.append(b);
      n++;
    }
  }

  function render(obs, cam, project) {
    const p = obs.player;
    if (heroMode) renderHero(obs, project, cam?.lock || null);
    left.replaceChildren();
    left.append(el('div', 'title', title || meta.id));
    // a few hearts; health on a bigger scale (warmth out of 100) is a bar, or nothing when a
    // resource already shows the same value
    if ((p.maxHp || 0) <= 10) {
      const hearts = el('div', 'hearts');
      for (let i = 0; i < Math.max(0, Math.ceil(p.maxHp || 0)); i++) hearts.append(el('span', p.hp >= i + 1 ? 'heart on' : p.hp > i ? 'heart half' : 'heart', '♥'));
      left.append(hearts);
    } else if (!(obs.resources || []).some((r) => Math.abs(r.value - p.hp) < 0.5 && Math.abs((r.max || 0) - p.maxHp) < 0.5)) {
      const row = el('div', 'res');
      row.append(el('span', 'name', '生命'), bar(p.hp, p.maxHp), el('span', 'num', `${Math.round(p.hp)}`));
      left.append(row);
    }
    for (const r of obs.resources || []) {
      // the hero kit shows stamina by the body; a resource that repeats it is left out
      if (heroMode && Number.isFinite(p.staminaMax) && (/^(stamina|气|体力)$/i.test(String(r.id)) || /^(气|体力)$/.test(String(r.name || ''))) && Math.abs((r.max || 0) - p.staminaMax) < 0.5) continue;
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
    const HERO_TOUCH = { atk: '攻', guard: '挡', dodge: '滚', use: '用', a: '跳' };
    const order = heroMode ? ['y', 'x', 'b', 'use', 'guard', 'dodge', 'atk', 'a'] : ['y', 'x', 'b', 'a'];
    for (const k of order) {
      const label = heroMode && HERO_TOUCH[k] ? HERO_TOUCH[k] : meta.controls?.[k];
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

  return { render, onStep, onReset, dismissIntro, touchControls, toast, toggleBag, paused: () => introOpen, atlas };
}
