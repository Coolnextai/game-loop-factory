// The debug panel: what the hero is doing in numbers, the anchors to jump to,
// and the keys. Plain DOM over the canvas.

export const POSE_NAMES = {
  idle: '站立', walk: '走', run: '跑', sprint: '冲刺', skid: '急停转身', push: '顶住', crouch: '蹲', crouchWalk: '蹲走', jump: '起跳', fall: '下落',
  land: '落地', landHard: '重落地', slide: '滑坡', hang: '扒边', shimmy: '扒边横移', climbUp: '爬上去', vault: '翻越',
  climb: '攀爬', climbIdle: '攀住', swim: '游泳', tread: '踩水',
};

const KEYS = [
  ['WASD / 方向键', '移动（镜头方向为前）'], ['鼠标', '转镜头（先点一下画面）'], ['滚轮', '镜头远近'],
  ['空格', '跳；贴着矮墙按是翻越'], ['Shift', '冲刺'], ['Ctrl / C', '蹲（按住）；扒边时松手'], ['Z', '慢走'],
  ['数字键', '传送到锚点'], ['K', '手感面板（滑块、预设、曲线）'], ['R', '回到起点'], ['T', '慢放 ¼'], ['P / N', '暂停 / 单步'], ['G', '碰撞体线框'], ['L', '标签'], ['H', '收起说明'],
];

const TOUCH_HINT = '左半屏拖动走，推远是冲刺　右半屏拖动转镜头<br>右下角跳、蹲；贴着矮墙跳是翻越，扒边时按蹲松手<br>右上角：手感面板、选地点';

export function createHud(level, { onView, onSpawn, build } = {}) {
  const version = build ? `版本 ${build.commit}${build.dirty ? '+' : ''} · ${build.date}` : '开发版';
  const el = (tag, cls, parent = document.body) => { const e = document.createElement(tag); if (cls) e.className = cls; parent.appendChild(e); return e; };
  const coarse = matchMedia('(pointer: coarse)').matches;
  const stats = el('div', 'hud stats');
  const views = el('div', 'hud views');
  const ids = Object.keys(level.views);
  // the anchor list folds away; on a phone it starts folded
  const bar = el('div', 'bar', views);
  const head = el('button', 'head', bar);
  const list = el('div', 'list', views);
  const fold = (open) => { list.hidden = !open; head.textContent = `${level.name}　${open ? '▴' : '▾'}`; };
  fold(!coarse && innerWidth > 700);
  head.onclick = (e) => { e.stopPropagation(); fold(list.hidden); };
  const pick = (fn) => (e) => { e.stopPropagation(); fn(); if (coarse || innerWidth <= 700) fold(false); };
  const home = el('button', 'home', list); home.textContent = 'R 回起点'; home.onclick = pick(() => onSpawn?.());
  ids.forEach((id, i) => {
    const b = el('button', '', list);
    b.textContent = `${(i + 1) % 10} ${level.views[id].name}`;
    b.onclick = pick(() => onView?.(id));
  });
  const help = el('div', 'hud help');
  help.innerHTML = KEYS.map(([k, v]) => `<div><kbd>${k}</kbd>${v}</div>`).join('');
  if (coarse) {
    const hint = el('div', 'hud hint'); hint.innerHTML = TOUCH_HINT;
    const hide = () => { hint.style.opacity = 0; removeEventListener('touchstart', hide); };
    addEventListener('touchstart', hide); setTimeout(hide, 15000);
  }
  const flash = el('div', 'hud flash');
  let flashT = 0;

  return {
    ids, bar, fold,
    toggleHelp() { help.classList.toggle('hidden'); },
    flash(text) { flash.textContent = text; flash.style.opacity = 1; flashT = 1.2; },
    update(r, { fps, flags, dt }) {
      flashT -= dt; if (flashT <= 0) flash.style.opacity = 0;
      const f = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '—');
      const on = Object.entries(flags).filter(([, v]) => v).map(([k]) => k).join(' · ');
      stats.innerHTML = `
        <div class="pose">${POSE_NAMES[r.pose] || r.pose}<span>${r.mode}</span></div>
        <div>水平速度 <b>${f(r.speed, 1)}</b> m/s　竖直 <b>${f(r.vy, 1)}</b> m/s</div>
        <div>着地 <b>${r.grounded ? '是' : '否'}</b>　坡度 <b>${f(r.slope, 0)}°</b>　离地 <b>${f(r.below)}</b> m</div>
        <div>上次落差 <b>${f(r.fell, 1)}</b> m　水深 <b>${f(r.depth)}</b> m</div>
        <div class="dim">位置 ${r.feet.map((v) => v.toFixed(1)).join(', ')}　${fps} fps${on ? `　${on}` : ''}</div>
        <div class="ver">${version}</div>`;
    },
  };
}
