// The debug panel: what the hero is doing in numbers, the anchors to jump to,
// and the keys. Plain DOM over the canvas.

export const POSE_NAMES = {
  idle: '站立', walk: '走', run: '跑', sprint: '冲刺', skid: '急停转身', push: '顶住', crouch: '蹲', crouchWalk: '蹲走', jump: '起跳', fall: '下落', pull: '钩索拉过去',
  land: '落地', landHard: '重落地', slide: '滑坡', hang: '扒边', shimmy: '扒边横移', climbUp: '爬上去', vault: '翻越',
  climb: '攀爬', climbIdle: '攀住', swim: '游泳', tread: '踩水', dive: '潜水', powerSlide: '滑行',
};

// what the fight is doing, by the act's pose (combat.js)
export const FIGHT_NAMES = {
  swing: '出招', heavy: '重击', charge: '蓄力', roll: '翻滚', guard: '格挡', block: '挡住', hurt: '受击',
  stagger: '踉跄', parried: '被弹开', down: '倒下', draw: '拉弓',
};

const KEYS = [
  ['WASD / 方向键', '移动（镜头方向为前）'], ['鼠标', '转镜头（先点一下画面）'], ['滚轮', '镜头远近'],
  ['空格', '跳；贴着矮墙按是翻越'], ['Shift', '冲刺'], ['Ctrl / C', '蹲（按住）；跑快了按是滑行（能接跳、接钩）；扒边时松手'], ['Z', '慢走'],
  ['J / 左键', '攻击（刀收着时拔刀就砍），连按三连击；按住蓄力，松开重击；跑着按是冲刺斩，空中按是跳劈'], ['K / 右键', '格挡（按住）；刚好挡在出手时是弹开；刀挡不住箭'], ['L / E', '翻滚（朝摇杆方向，带着当前速度）'], ['Q / 中键', '锁定敌人；再按松开；锁定后鼠标左右一甩换目标'], ['X', '钩索（拿到以后）：按住瞄准（准星，空中会慢放），松开射出；点按直接射向画面中间。什么都能钩，深色的面钩不住；点变绿是能钩，14 m 内；空中最多连钩 2 次'], ['拉的途中', '跳：带着速度跳出去　X：松手，准星上能钩就接着钩　蹲：松手　攻：空中劈'],
  ['F', '交谈（走近人物时）；再按是下一句。碑文走近、面朝它就能读'], ['M', '地图：小地图在左下，红圈是下一件事；再按一次关上'], ['V', '换武器：拿起背包里的下一件武器（火枪、长枪、弯刀轮着换）'], ['N', '静音 / 开声音（音乐和音效都是网页自己合成的）'], ['I', '背包：方向键选，按按钮上标的键（E、2…）穿上、用、扔，Esc 关；开着时游戏停住'],
  ['数字键', '传送到锚点'], ['`', '手感面板（滑块、预设、曲线）'], ['R', '回到起点'], ['T', '慢放 ¼'], ['P / N', '暂停 / 暂停时 N 单步'], ['G', '碰撞体线框'], ['B', '标签'], ['H', '收起说明'],
];

const TOUCH_HINT = '左半屏拖动走，推远是冲刺　右半屏拖动转镜头　下蹲：跑快了按是滑行<br>攻击：点按连击，按住蓄力松开重击，跑着按冲刺斩，空中按跳劈　格挡：按住（挡不住箭）　翻滚　锁定：锁定后右半屏左右快划换目标<br>黄色按钮：走近箱子、悬赏板、人物、货郎时出现，字就是它要做的事（开箱、悬赏、说话、买卖），点它　背包、换武器：右上（拿着火枪时攻击键写着“开枪”）<br>右上角：手感面板、选地点（有木桩和几种敌人）';

export function createHud(level, { onView, onSpawn, build, levels = [], current = null, onLevel, onChoose = null, onWipe = null, onChat = null, onMute = null } = {}) {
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
  const fold = (open) => { list.hidden = !open; head.textContent = `${level.title || level.name}　${open ? '▴' : '▾'}`; };
  fold(!coarse && innerWidth > 700);
  head.onclick = (e) => { e.stopPropagation(); fold(list.hidden); };
  const pick = (fn) => (e) => { e.stopPropagation(); fn(); if (coarse || innerWidth <= 700) fold(false); };
  const home = el('button', 'home', list); home.textContent = 'R 回起点'; home.onclick = pick(() => onSpawn?.());
  // a fresh start: the save (gold, bag, gear, bounties) forgotten, the page loaded again (W2.11)
  // one sentence changes the game (a camp's game: chat.js, W2.20)
  if (onChat) { const c = el('button', 'chat', list); c.textContent = '说一句改游戏'; c.onclick = pick(onChat); }
  // sound on and off (a phone has no N key; SP.14)
  if (onMute) { const m = el('button', 'mute', list); m.textContent = '静音 / 开声音'; m.onclick = pick(onMute); }
  // two taps, so it is not done by a slip (a page inside another may not show a confirm box)
  if (onWipe) {
    const w = el('button', 'wipe', list); w.textContent = '清空存档';
    let armed = 0;
    w.onclick = (e) => {
      e.stopPropagation();
      if (Date.now() < armed) { onWipe(); return; }
      armed = Date.now() + 3000; w.textContent = '再点一次：钱、背包、装备、悬赏都从头来';
      setTimeout(() => { w.textContent = '清空存档'; }, 3000);
    };
  }
  ids.forEach((id, i) => {
    const b = el('button', '', list);
    b.textContent = `${(i + 1) % 10} ${level.views[id].name}`;
    b.onclick = pick(() => onView?.(id));
  });
  // other levels to switch to (the camp: main.js)
  for (const lv of levels) {
    if (lv.id === current) continue;
    const b = el('button', 'level', list); b.textContent = `▸ ${lv.name}`; b.dataset.level = lv.id;
    b.onclick = pick(() => onLevel?.(lv.id));
  }
  const help = el('div', 'hud help');
  help.innerHTML = KEYS.map(([k, v]) => `<div><kbd>${k}</kbd>${v}</div>`).join('');
  if (coarse) {
    const hint = el('div', 'hud hint'); hint.innerHTML = TOUCH_HINT;
    const hide = () => { hint.style.opacity = 0; removeEventListener('touchstart', hide); };
    addEventListener('touchstart', hide); setTimeout(hide, 15000);
  }
  const flash = el('div', 'hud flash');
  // a talk (who says what, a line a press) or a sign's text; near someone, what to press
  const talkBox = el('div', 'hud talkbox'); talkBox.hidden = true;
  const talkKey = coarse ? '点黄色按钮' : '按 F ';
  let talkShown = '';
  // a choice (an altar's cards): one button each, also 1/2/3 on a keyboard (main.js)
  const choiceBox = el('div', 'hud choice'); choiceBox.hidden = true;
  let choiceShown = '';
  choiceBox.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) onChoose?.(Number(b.dataset.i)); });
  // the crosshair (the hook, aiming)
  const cross = el('div', 'crosshair'); cross.hidden = true;
  let flashT = 0;
  // the hero's health and stamina, top middle
  const vitals = el('div', 'hud vitals');
  vitals.innerHTML = '<div class="v hp"><i></i></div><div class="v st"><i></i></div>';
  const [hpBar, stBar] = vitals.querySelectorAll('i');

  return {
    ids, bar, fold,
    toggleHelp() { help.classList.toggle('hidden'); },
    flash(text, t = 1.2) { flash.textContent = text; flash.style.opacity = 1; flashT = t; },
    update(r, { fps, flags, dt, fight = null, mechs = null, mods = [], aim = null, talk = null, cards = null }) {
      flashT -= dt; if (flashT <= 0) flash.style.opacity = 0;
      const o = talk?.open;
      const html = o ? `<b>${o.name}</b>${o.line}${o.kind === 'person' ? `<span class="more">${talkKey}${o.i + 1 < o.n ? '继续' : '结束'}　${o.i + 1}/${o.n}</span>` : ''}`
        : talk?.near ? `<span class="prompt">${talkKey}和${talk.near.name}说话</span>`
        : cards?.near?.state === 'ready' ? `<span class="prompt">${talkKey}在${cards.near.name}选一张卡</span>`
        : cards?.near?.state === 'locked' ? `<span class="prompt">打倒这间的敌人，${cards.near.name}才会亮</span>` : '';
      const cc = cards?.choice;
      const cHtml = cc ? `<div class="title">${cc.title}</div>${cc.options.map((o, i) => `<button data-i="${i}"><b>${coarse ? '' : `${i + 1}　`}${o.name}</b><span>${o.text}</span></button>`).join('')}` : '';
      if (cHtml !== choiceShown) { choiceShown = cHtml; choiceBox.innerHTML = cHtml; choiceBox.hidden = !cHtml; }
      if (html !== talkShown) { talkShown = html; talkBox.innerHTML = html; talkBox.hidden = !html; talkBox.classList.toggle('sign', o?.kind === 'sign'); }
      cross.hidden = !aim; if (aim) cross.classList.toggle('ok', !!aim.ok);
      if (fight) {
        hpBar.style.width = `${Math.max(0, fight.hp / fight.hpMax) * 100}%`;
        stBar.style.width = `${Math.max(0, fight.stamina / fight.staminaMax) * 100}%`;
        vitals.classList.toggle('low', fight.stamina < 20);
      }
      const fp = r.fight ? FIGHT_NAMES[r.fight] : null;
      const f = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '—');
      const on = Object.entries(flags).filter(([, v]) => v).map(([k]) => k).join(' · ');
      stats.innerHTML = `
        <div class="pose">${fp || POSE_NAMES[r.pose] || r.pose}<span>${r.mode}</span></div>
        ${fight ? `<div>生命 <b>${f(fight.hp, 0)}</b>/${fight.hpMax}　体力 <b>${f(fight.stamina, 0)}</b>　刀 <b>${fight.armed ? '在手' : '收着'}</b>${fight.lock ? `　锁定 <b>${fight.lockName}</b>` : ''}${fight.act ? `　<b>${fight.act}</b>` : ''}</div>` : ''}
        ${mechs && (mechs.keys.length || mechs.goal) ? `<div>${mechs.keys.length ? `带着 <b>${mechs.keys.join('、')}</b>　` : ''}${mechs.goal ? '<b>已通关</b>' : ''}</div>` : ''}
        ${mods.map((t) => `<div>${coarse ? t.replaceAll('按 F ', '点黄色按钮') : t}</div>`).join('')}
        <div>水平速度 <b>${f(r.speed, 1)}</b> m/s　竖直 <b>${f(r.vy, 1)}</b> m/s</div>
        <div>着地 <b>${r.grounded ? '是' : '否'}</b>　坡度 <b>${f(r.slope, 0)}°</b>　离地 <b>${f(r.below)}</b> m</div>
        <div>上次落差 <b>${f(r.fell, 1)}</b> m　水深 <b>${f(r.depth)}</b> m${r.breath != null ? `　<span class="${r.breath < 3 ? 'warn' : ''}">憋气 <b>${f(r.breath, 1)}</b> s</span>` : ''}</div>
        <div class="dim">位置 ${r.feet.map((v) => v.toFixed(1)).join(', ')}　${fps} fps${on ? `　${on}` : ''}</div>
        <div class="ver">${version}</div>`;
    },
  };
}
