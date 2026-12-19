// The screen over the game (质量 SQ.1: the UI skeleton, ui.js): each thing in its own zone, placed from
// ui.js's numbers for this kind of screen and placed again when the screen turns; one look for every key
// (a chip); news as a banner (weighty, one at a time) or as toasts (light, stacking); the key chip floating
// over what F works on; the curtain (black, a title card) between places; the red at the edges.
// The debug numbers (pose, speed, height…) and the places list are the test field's: in a game they wait
// behind the menu button.
import { reading } from './loadout.js';
import { uiOf, screenKind, zones, flowBelow, chip, keyify, promptHtml, createNotices, statusChips, kindOf, KEYS, markOf, noiseStep } from './ui.js';

// The part it is in a game (parts.js, SU.18): what is on the screen over the game.
export const PART = { id: 'ui', name: '界面', group: 'screen', pick: 'always', stage: null, components: [], about: '血条、钱、提示、面板、手机按键' }; // seen over every stage and the whole game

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

// the key list: [action or a key's name, what it does] (an action is shown as its chip on the device in use)
const HELP = [
  [['WASD'], '移动（镜头方向为前）'], [['鼠标'], '转镜头（先点一下画面）'], [['jump'], '跳；贴着矮墙按是翻越'], [['sprint'], '冲刺'],
  [['crouch'], '蹲（按住）；跑快了按是滑行；扒边时松手'], [['Z'], '慢走'],
  [['attack'], '攻击，连按三连击；按住蓄力松开重击；跑着冲刺斩，空中跳劈。拿手枪：按一下举枪瞄准，再按一下开枪，打完自己装弹；蹲着、空中都能打，空中瞄准时变慢'], [['guard'], '格挡（按住）；刚好挡在出手时弹开'], [['roll'], '翻滚'],
  [['lock'], '对准：锁定敌人；收起武器对着人按住，出现能对他做的事（滚轮换一项，F 做）'], [['hook'], '钩索：按住瞄准松开射出，点按直接射；深色的面钩不住'],
  [['talk'], '说话、开箱、看悬赏、买卖：走近时那东西头上会出现这个键'], [['wheel'], '武器轮盘：按住，鼠标往哪推选哪一格（中间是收起，物品格是药），滚轮换同一格里的，松开换上；打开时时间变慢'], [['bag'], '背包'], [['map'], '地图'], [['swap'], '换武器'],
  [['thunder', 'slow'], '大招（拿到以后）'], [['N'], '静音 / 开声音'], [['H'], '这张按键表'], [['menu'], '菜单'],
];
const DEBUG_KEYS = [['数字键', '传送到锚点'], ['`', '控制台（测试时；没有就是手感面板）'], ['R', '回到起点'], ['T', '慢放 ¼'], ['P / N', '暂停 / 单步'], ['\\', '碰撞体线框'], ['Y', '白模：名字、用途、挂点和颜色图例'], ["'", '换上素材清单里的模型（碰撞不变）']];

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function createHud(level, { onView, onSpawn, build, levels = [], current = null, onLevel, onChoose = null, onSkip = null, onPick = null, onLeave = null, onWipe = null, onChat = null, onMute = null, onMode = null, whitebox = null, device = () => 'key' } = {}) {
  const ui = uiOf(level);
  const version = build ? `版本 ${build.commit}${build.dirty ? '+' : ''} · ${build.date}` : '开发版';
  const el = (tag, cls, parent = document.body) => { const e = document.createElement(tag); if (cls) e.className = cls; parent.appendChild(e); return e; };
  const coarse = matchMedia('(pointer: coarse)').matches;

  // ---- the zones
  const status = el('div', 'hud z status');
  status.innerHTML = '<div class="vitals"><div class="v hp"><i></i><b></b></div><div class="v st"><i></i><b></b></div></div><div class="chips"></div>';
  const [hpBar, stBar] = status.querySelectorAll('.v i'); const chipsEl = status.querySelector('.chips');
  const [hpText, stText] = status.querySelectorAll('.v b');
  // the noise meter (sense.js): how far the hero is heard, shown while guards on watch are about
  const meter = el('div', 'noise', status.querySelector('.vitals')); meter.hidden = true; // beside the stamina bar
  meter.innerHTML = `<span>声</span>${ui.noise.steps.map(() => '<i></i>').join('')}`;
  const meterBars = [...meter.querySelectorAll('i')]; let meterStep = -1;
  // the marks over the guards' heads: one each, kept for the guard's id
  const marks = new Map();
  const task = el('div', 'hud z task'); const taskList = el('div', 'list', task);
  const notice = el('div', 'hud z notice'); notice.hidden = true;
  const toastsEl = el('div', 'hud z toasts');
  const prompt = el('div', 'hud z prompt'); prompt.hidden = true;
  const talkBox = el('div', 'hud z talkbox'); talkBox.hidden = true;
  // 对准 a person (SR.3, docs/26 §2): its name and what can be done to it, the picked one with F's chip; tap one
  const focusBox = el('div', 'hud z focusbox'); focusBox.hidden = true;
  const pickOption = (e) => {
    const b = e.target.closest('[data-i]'); if (!b) return;
    e.preventDefault(); onPick?.(Number(b.dataset.i));
  };
  // A second finger while holding 对准 does not always send a click. A
  // scroll must not accept an option, even if the list is very short.
  let optionStart = null;
  focusBox.addEventListener('touchstart', e => { optionStart = e.changedTouches[0]; }, { passive: true });
  focusBox.addEventListener('touchend', e => {
    const t = e.changedTouches[0], start = optionStart;
    optionStart = null;
    if (start && start.identifier === t.identifier && Math.hypot(start.clientX - t.clientX, start.clientY - t.clientY) < 10) pickOption(e);
  }, { passive: false });
  focusBox.addEventListener('click', pickOption);
  talkBox.addEventListener('click', (e) => { if (e.target.closest('[data-leave]')) onLeave?.(); });
  const fchip = el('div', 'hud fchip'); fchip.hidden = true; // the key chip over the thing F works on
  // the way of playing (modes.js, SB.2): its name and what does what, and a button to the next one (a phone's way;
  // a keyboard holds F); only in a game with more than one. pchip: the place pointed at from above, with its word
  const modeBar = el('div', 'hud modebar'); modeBar.hidden = true;
  modeBar.innerHTML = '<button class="go"></button><span class="line"></span>';
  const [modeGo, modeLine] = modeBar.children;
  const pchip = el('div', 'hud pchip'); pchip.hidden = true;
  const edge = el('div', 'edge'); // the red at the screen's edges
  const curtain = document.getElementById('curtain') || el('div', ''); curtain.id = 'curtain';
  if (!curtain.innerHTML) curtain.innerHTML = '<div class="card"><b></b><span></span></div>';
  const [cardTitle, cardSub] = curtain.querySelectorAll('.card b, .card span');

  // ---- the menu: a folded button; inside, the places, the levels, the chat, sound, the key list, the debug numbers
  const views = el('div', `hud z views${ui.debug ? ' debug' : ''}`);
  const ids = Object.keys(level.views);
  const bar = el('div', 'bar', views);
  const head = el('button', 'head', bar);
  const list = el('div', 'list', views);
  const fold = (open) => { list.hidden = !open; head.innerHTML = `${open ? '✕' : '☰'} 菜单${coarse ? '' : ` ${chip('menu', device())}`}`; views.classList.toggle('open', open); };
  fold(!!ui.places && !coarse && innerWidth > 700);
  head.onclick = (e) => { e.stopPropagation(); fold(list.hidden); };
  const pick = (fn) => (e) => { e.stopPropagation(); fn(); if (coarse || innerWidth <= 700 || !ui.places) fold(false); };
  const item = (cls, text, fn) => { const b = el('button', cls, list); b.textContent = text; b.onclick = pick(fn); return b; };
  // one sentence changes the game (chat.js); sound; the key list; the debug numbers; a fresh start
  if (onChat) item('chat', '说一句改游戏', onChat);
  if (onMute) item('mute', '静音 / 开声音', onMute);
  item('keys', '按键说明', () => toggleHelp());
  // the whitebox's debug looks (props.js): names and what each thing is for, the colliders, the models from the asset list
  if (whitebox) {
    const wb = el('div', 'sec', list); wb.textContent = '白模';
    item('wb', 'Y 名字、用途和图例', whitebox.tags);
    item('wb', '\\ 碰撞框', whitebox.colliders);
    item('wb', "' 换上素材清单里的模型", whitebox.assets);
  }
  item('dbg', '调试信息', () => toggleDebug());
  if (onWipe) {
    // two taps, so it is not done by a slip (a page inside another may not show a confirm box)
    const w = el('button', 'wipe', list); w.textContent = '清空存档';
    let armed = 0;
    w.onclick = (e) => {
      e.stopPropagation();
      if (Date.now() < armed) { onWipe(); return; }
      armed = Date.now() + 3000; w.textContent = '再点一次：钱、背包、装备、悬赏都从头来';
      setTimeout(() => { w.textContent = '清空存档'; }, 3000);
    };
  }
  const placesHead = el('div', 'sec', list); placesHead.textContent = '传送（测试用）';
  item('home', 'R 回起点', () => onSpawn?.());
  ids.forEach((id, i) => item('', `${(i + 1) % 10} ${level.views[id].name}`, () => onView?.(id)));
  for (const lv of levels) {
    if (lv.id === current) continue;
    const b = item('level', `▸ ${lv.name}`, () => onLevel?.(lv.id)); b.dataset.level = lv.id;
  }

  // ---- the key list (H, or the menu), and the debug numbers (the test field shows them from the start)
  const help = el('div', 'hud help'); help.hidden = !ui.help || coarse;
  help.addEventListener('click', () => { help.hidden = true; });
  const drawHelp = () => {
    const d = device();
    const k = (a) => (KEYS[a] ? chip(a, d) : `<kbd class="key ${d}">${esc(a)}</kbd>`);
    help.innerHTML = `<div class="title">按键${d === 'touch' ? '（点一下关上）' : ''}</div>${HELP.filter(([as]) => d !== 'touch' || as.every((a) => KEYS[a]?.touch)).map(([as, v]) => `<div>${as.map(k).join('')}<span>${v}</span></div>`).join('')}${ui.debug && d !== 'touch' ? DEBUG_KEYS.map(([a, v]) => `<div>${k(a)}<span>${v}</span></div>`).join('') : ''}`;
  };
  drawHelp();
  const toggleHelp = () => { drawHelp(); help.hidden = !help.hidden; };
  const stats = el('div', 'hud stats'); stats.hidden = !ui.debug;
  const toggleDebug = () => { stats.hidden = !stats.hidden; };

  // ---- a choice (an altar's cards): one button each, also 1/2/3 on a keyboard (main.js)
  const choiceBox = el('div', 'hud choice'); choiceBox.hidden = true;
  let choiceShown = '';
  choiceBox.addEventListener('click', (e) => {
    if (e.target.closest('[data-skip]')) { onSkip?.(); return; }
    const b = e.target.closest('[data-i]'); if (b) onChoose?.(Number(b.dataset.i));
  });
  const cross = el('div', 'crosshair'); cross.hidden = true; // the crosshair (the hook, aiming)

  // ---- placing the zones for this screen (again when it turns or is resized)
  const place = (e, b) => {
    if (!e) return;
    if (!b) { e.style.display = 'none'; return; }
    e.style.display = ''; Object.assign(e.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, right: 'auto', bottom: 'auto', transform: 'none' });
    e.style.maxHeight = `${b.h}px`;
  };
  let kind = null;
  const adopted = {}; // zones whose element another module makes (the minimap: mapview.js)
  function layout() {
    kind = screenKind({ coarse, W: innerWidth });
    // the zones under the status flow down when it has grown (many chips), so nothing sits over them
    const z = flowBelow(zones(ui, kind, innerWidth, innerHeight), statusH);
    place(status, z.status); place(task, z.task); place(notice, z.notice); place(toastsEl, z.toasts); place(prompt, z.prompt); place(talkBox, z.talk); place(focusBox, z.focus);
    // the menu hangs from its zone's top right corner: closed, the button; open, the list grows left and down
    if (z.menu) Object.assign(views.style, { left: 'auto', right: `${innerWidth - z.menu.x - z.menu.w}px`, top: `${z.menu.y}px`, width: 'auto', maxHeight: `${innerHeight - z.menu.y - 10}px`, display: '' });
    for (const [k, e] of Object.entries(adopted)) { place(e, z[k]); if (z[k]) { e.style.height = `${z[k].h}px`; e.style.maxHeight = ''; } }
    document.body.dataset.screen = kind;
    // the zones that step aside while a talk is open (ui.quiet)
    const byZone = { task, toasts: toastsEl, ...adopted };
    for (const [k, e] of Object.entries(byZone)) e.classList.toggle('quiet', ui.quiet.includes(k));
  }
  let statusH = 0; // the status zone's real height, as tall as its chips make it
  layout();
  addEventListener('resize', layout);
  // (its box keeps its height: what is in it is watched)
  if (typeof ResizeObserver === 'function') { const ro = new ResizeObserver(() => { const h = status.scrollHeight; if (Math.abs(h - statusH) > 2) { statusH = h; layout(); } }); for (const c of status.children) ro.observe(c); }

  // ---- news
  const notices = createNotices(ui);
  let bannerShown = null; let toastsShown = '';
  // ---- the curtain: black with a title card, between places
  let curtainT = null;
  const cover = (title = '', sub = '') => { cardTitle.textContent = title; cardSub.textContent = sub; curtain.classList.toggle('titled', !!title); };
  let edgeK = 0; let edgeTone = 'hurt'; let alarmOn = false; let lastHp = null; let lastHpMax = 0;
  const talkKey = () => device();

  // the whitebox legend (B): what each colour means in play (props.js FN)
  const legend = el('div', 'hud legend'); legend.hidden = true;
  const hud = {
    ids, bar, fold, ui,
    /** Shows or hides the colour legend: fn = props.js FN ({ key: { color, name } }). */
    setLegend(on, fn = {}) {
      legend.hidden = !on;
      if (on && !legend.childElementCount) for (const { color, name } of Object.values(fn)) { const r = el('div', 'row', legend); const sw = el('i', '', r); sw.style.background = color; el('span', '', r).textContent = name; }
    },
    get screen() { return kind; },
    /** The zone element another module makes (the minimap), placed with the rest. */
    adopt(zone, e) { adopted[zone] = e; layout(); },
    /** A line under the next thing in the task zone: the next-thing line itself (mapview.js) goes first. */
    adoptTask(e) { task.insertBefore(e, taskList); },
    toggleHelp, toggleDebug,
    /** The way of playing now: { id, name, line (what does what), go (the button's word: where it goes) }, or null. */
    setMode(m) {
      modeBar.hidden = !m; document.body.classList.toggle('mode-top', m?.id === 'top');
      if (!m) return;
      modeGo.onclick = (e) => { e.stopPropagation(); (m.press || onMode)?.(); };
      modeGo.hidden = !m.go;
      for (const b of modeBar.querySelectorAll('.extra')) b.remove();
      for (const x of m.extras || []) {
        const b = document.createElement('button');
        b.className = 'extra'; b.textContent = x.name;
        b.onclick = (e) => { e.stopPropagation(); x.press(); };
        modeLine.before(b);
      }
      modeBar.dataset.mode = m.id; modeGo.textContent = m.go; modeLine.textContent = m.line;
    },
    /** The place pointed at from above (modes.js): { at, h, word, name } under the pointer, or null. */
    pointing(p, project) {
      const sp = p && project ? project([p.at[0], p.at[1] + (p.h ?? 1.2), p.at[2]]) : null;
      pchip.hidden = !sp; if (!sp) return;
      pchip.style.left = `${sp[0]}px`; pchip.style.top = `${sp[1]}px`;
      const h = `<b>${esc(p.word)}</b><span>${esc(p.name)}</span>`; if (pchip.dataset.h !== h) { pchip.dataset.h = h; pchip.innerHTML = h; }
    },
    toggleMenu() { fold(list.hidden); },
    // Controls are specific to the view. Never replay their old instructions
    // after switching, even if an alert put them at the back of the queue.
    modeHint(text, kind = 'toast') {
      notices.clear('mode');
      notices.push(text, kind === 'pop' ? 'banner' : kind, 'mode');
    },
    /** News: kind 'toast' (light), 'banner', 'alert' (jumps the queue), 'pop' (a word in the middle), or an event's type. */
    notify(text, kind = 'toast') {
      if (!text) return;
      if (!['toast', 'banner', 'alert', 'pop'].includes(kind)) kind = kindOf(ui, kind); // an event's type: its kind (ui.kinds)
      if (kind === 'pop') { notices.push(text, 'banner'); return; }
      notices.push(text, kind);
      if (kind === 'alert' && /发现|警报/.test(text)) { edgeK = ui.edge.spotted; edgeTone = 'spotted'; }
    },
    /** The old one-line news: a banner. */
    flash(text) { hud.notify(text, 'banner'); },
    /** Black, a title card on it; resolves once it is black (the page may then go). */
    curtainDown({ title = '', sub = '' } = {}) {
      cover(title, sub);
      curtain.style.transitionDuration = `${ui.fade.out}s`;
      curtain.classList.add('on');
      return new Promise((r) => { clearTimeout(curtainT); curtainT = setTimeout(r, (ui.fade.out + (title ? ui.fade.card * 0.6 : 0)) * 1000); });
    },
    /** From black (the page has just come up): the card held a moment, then the game fades in. */
    curtainUp({ title = '', sub = '' } = {}) {
      cover(title, sub);
      curtain.style.transitionDuration = '0s'; curtain.classList.add('on');
      setTimeout(() => { curtain.style.transitionDuration = `${ui.fade.in}s`; curtain.classList.remove('on'); }, (title ? ui.fade.card : 0.15) * 1000);
    },
    update(r, { fps, flags, dt, fight = null, mechs = null, mods = [], aim = null, talk = null, cards = null, status: st = {}, tasks = [], act = null, spot = null, project = null, minds = null, loud = 0 }) {
      const d = device();
      // over the guards' heads: "?" filling, a red "!", what they say; the noise meter while they are about
      const seen = new Set();
      for (const m of minds || []) {
        const k = markOf(m); const p = (k.glyph || k.say) && project ? project(m.at) : null;
        if (!p) continue;
        seen.add(m.id);
        let e = marks.get(m.id);
        if (!e) { e = el('div', 'mark'); e.innerHTML = '<b class="say"></b><i class="g"></i>'; marks.set(m.id, e); }
        e.style.left = `${p[0]}px`; e.style.top = `${p[1]}px`; e.hidden = false;
        const [sayEl, g] = e.children;
        const h = `${k.tone}|${k.glyph}|${k.fill.toFixed(2)}|${k.say}`;
        if (e.dataset.h !== h) {
          e.dataset.h = h; e.className = `mark ${k.tone}`;
          g.textContent = k.glyph; g.style.setProperty('--fill', `${Math.round(k.fill * 100)}%`); g.hidden = !k.glyph;
          if (sayEl.textContent !== (k.say || '')) { sayEl.textContent = k.say || ''; sayEl.style.animation = 'none'; void sayEl.offsetWidth; sayEl.style.animation = ''; }
          sayEl.hidden = !k.say;
        }
      }
      for (const [id, e] of marks) if (!seen.has(id)) e.hidden = true;
      meter.hidden = !minds?.length;
      const ns = noiseStep(loud, ui.noise.steps);
      if (!meter.hidden && ns !== meterStep) { meterStep = ns; meterBars.forEach((b, i) => b.classList.toggle('on', i < ns)); meter.dataset.n = ns; }
      // the hero's health and stamina, and the chips
      if (fight) {
        hpBar.style.width = `${Math.max(0, fight.hp / fight.hpMax) * 100}%`;
        stBar.style.width = `${Math.max(0, fight.stamina / fight.staminaMax) * 100}%`;
        const hp = '生命  ' + reading(fight.hp, fight.hpMax);
        const energy = '体力  ' + reading(fight.stamina, fight.staminaMax);
        if (hpText.textContent !== hp) hpText.textContent = hp;
        if (stText.textContent !== energy) stText.textContent = energy;
        status.classList.toggle('low', fight.stamina < 20);
        // Changing armour preserves the fraction of health. Only lost health flashes red.
        const lost = lastHpMax ? lastHp * fight.hpMax / lastHpMax - fight.hp : 0;
        if (lost > 1e-6) { edgeK = Math.max(edgeK, ui.edge.hurt * Math.min(1, lost / 4 + 0.4)); edgeTone = 'hurt'; }
        lastHp = fight.hp; lastHpMax = fight.hpMax;
      }
      const shown = statusChips(st);
      const chips = shown.map((c) => `<span class="c ${c.tone || ''}">${esc(c.text)}</span>`).join('');
      if (chipsEl.innerHTML !== chips) chipsEl.innerHTML = chips;
      // the bounties under way
      const tl = tasks.map((t) => `<div>${keyify(t, d)}</div>`).join('');
      if (taskList.innerHTML !== tl) taskList.innerHTML = tl;
      // news
      const n = notices.step(dt);
      if (n.banner?.id !== bannerShown?.id || n.banner?.times !== bannerShown?.times) {
        bannerShown = n.banner && { ...n.banner };
        notice.hidden = !n.banner;
        if (n.banner) { notice.className = `hud z notice ${n.banner.kind}`; notice.innerHTML = `<span>${keyify(esc(n.banner.text), d)}${n.banner.times > 1 ? ` ×${n.banner.times}` : ''}</span>`; notice.firstChild.style.animation = 'none'; void notice.offsetWidth; notice.firstChild.style.animation = ''; }
      }
      const news = n.toasts.filter((t) => t.times > 1 || !shown.some((c) => c.text === t.text));
      const th = news.map((t) => `<div class="t" style="opacity:${Math.min(1, (ui.hold.toast - t.age) / 0.6).toFixed(2)}">${keyify(esc(t.text), d)}${t.times > 1 ? ` ×${t.times}` : ''}</div>`).join('');
      if (th !== toastsShown) { toastsShown = th; toastsEl.innerHTML = th; }
      // the red at the edges: a flash when spotted or hurt, a slow pulse while the alarm is up
      alarmOn = !!st.alarm;
      edgeK = Math.max(0, edgeK - dt * 1.6);
      const pulse = alarmOn ? ui.edge.alarm * (0.6 + 0.4 * Math.sin(performance.now() / 260)) : 0;
      const k = Math.max(edgeK, pulse);
      edge.style.opacity = k.toFixed(3); edge.className = `edge ${edgeK > pulse ? edgeTone : 'alarm'}`;
      // the talk (who says what), and what F does now: a chip over the thing itself, else in the prompt zone
      const o = talk?.open;
      const html = o ? `<b>${esc(o.name)}</b>${esc(o.line)}${o.kind === 'person' ? `<span class="more">${chip('talk', talkKey())} ${esc(act || '继续')}　${o.i + 1}/${o.n}${onLeave ? `<button data-leave>${d === 'key' ? 'Esc · ' : ''}离开</button>` : ''}</span>` : ''}`
        : cards?.near?.state === 'locked' ? `<span class="prompt">打倒这间的敌人，${esc(cards.near.name)}才会亮</span>` : '';
      const fo = talk?.focus;
      document.body.classList.toggle('talking', !!o || !!fo);
      const fHtml = fo && !(o?.kind === 'person' && !o.greet) ? `<div class="who">${esc(fo.name)}</div>${fo.options.map((op, i) => `<button data-i="${i}" class="${i === fo.pick ? 'on' : ''}${op.id === 'next' ? ' switch' : ''}">${i === fo.pick && !coarse ? chip('talk', talkKey()) : ''}<span>${esc(op.name)}</span></button>`).join('')}${fo.options.length > 1 && !coarse ? `<div class="hint">${talkKey() === 'pad' ? '右摇杆' : '滚轮'}换一项</div>` : ''}${fo.far && !fo.options.length ? '<div class="hint">走近些</div>' : ''}` : '';
      if (fHtml !== focusShown) {
        focusShown = fHtml; focusBox.innerHTML = fHtml; focusBox.hidden = !fHtml;
        if (fHtml && !coarse) focusBox.querySelector('.on')?.scrollIntoView({block:'nearest'});
      }
      if (html !== talkShown) { talkShown = html; talkBox.innerHTML = html; talkBox.hidden = !html; talkBox.classList.toggle('sign', o?.kind === 'sign'); }
      // On touch the target is named on the button itself. A second floating
      // prompt would compete with the objective when the player approaches it.
      const sp = !coarse && !o && !fo && act && spot && project ? project([spot.at[0], spot.at[1] + spot.h, spot.at[2]]) : null;
      const nearName = spot?.name || cards?.near?.name || null;
      const ph = !coarse && act && !o && !fo ? promptHtml(act, sp ? null : nearName, d) : ''; // a focus shows its own list
      if (sp) { fchip.hidden = false; fchip.style.left = `${sp[0]}px`; fchip.style.top = `${sp[1]}px`; if (fchip.dataset.h !== ph) { fchip.dataset.h = ph; fchip.innerHTML = ph; } } else fchip.hidden = true;
      const pz = !sp && ph ? ph : '';
      if (prompt.dataset.h !== pz) { prompt.dataset.h = pz; prompt.innerHTML = pz; prompt.hidden = !pz; }
      // A choice may also describe what the player already has.
      const cc = cards?.choice;
      const about = cc?.about ? `<div class="about">${esc(cc.about)}</div>` : '';
      const cHtml = cc ? `<div class="title">${esc(cc.title)}</div>${about}${cc.options.map((op, i) => `<button data-i="${i}"><b>${coarse ? '' : `${i + 1}　`}${esc(op.name)}</b><span>${esc(op.text)}</span></button>`).join('')}${onSkip ? `<button class="skip" data-skip>${coarse ? '' : 'Esc　'}${esc(cc.skip || '先不选')}</button>` : ''}` : '';
      // the way out of a choice: a button, so a phone can leave it too (Esc on a keyboard); a module names it (skip)
      if (cHtml !== choiceShown) { choiceShown = cHtml; choiceBox.innerHTML = cHtml; choiceBox.hidden = !cHtml; choiceBox.scrollTop = 0; }
      cross.hidden = !aim; if (aim) cross.classList.toggle('ok', !!aim.ok);
      if (stats.hidden) return;
      const fp = r.fight ? FIGHT_NAMES[r.fight] : null;
      const f = (v, dd = 2) => (Number.isFinite(v) ? v.toFixed(dd) : '—');
      const on = Object.entries(flags).filter(([, v]) => v).map(([kk]) => kk).join(' · ');
      stats.innerHTML = `
        <div class="pose">${fp || POSE_NAMES[r.pose] || r.pose}<span>${r.mode}</span></div>
        ${fight ? `<div>生命 <b>${f(fight.hp, 0)}</b>/${fight.hpMax}　体力 <b>${f(fight.stamina, 0)}</b>　刀 <b>${fight.armed ? '在手' : '收着'}</b>${fight.lock ? `　锁定 <b>${fight.lockName}</b>` : ''}${fight.act ? `　<b>${fight.act}</b>` : ''}</div>` : ''}
        ${mechs && (mechs.keys.length || mechs.goal) ? `<div>${mechs.keys.length ? `带着 <b>${mechs.keys.join('、')}</b>　` : ''}${mechs.goal ? '<b>已通关</b>' : ''}</div>` : ''}
        ${mods.map((t) => `<div>${keyify(t, d)}</div>`).join('')}
        <div>水平速度 <b>${f(r.speed, 1)}</b> m/s　竖直 <b>${f(r.vy, 1)}</b> m/s</div>
        <div>着地 <b>${r.grounded ? '是' : '否'}</b>　坡度 <b>${f(r.slope, 0)}°</b>　离地 <b>${f(r.below)}</b> m</div>
        <div>上次落差 <b>${f(r.fell, 1)}</b> m　水深 <b>${f(r.depth)}</b> m${r.breath != null ? `　<span class="${r.breath < 3 ? 'warn' : ''}">憋气 <b>${f(r.breath, 1)}</b> s</span>` : ''}</div>
        <div class="dim">位置 ${r.feet.map((v) => v.toFixed(1)).join(', ')}　${fps} fps${on ? `　${on}` : ''}</div>
        <div class="ver">${version}</div>`;
    },
  };
  let talkShown = ''; let focusShown = '';
  return hud;
}
