// The screen over the game (质量 SQ.1: the UI skeleton, ui.js): each thing in its own zone, placed from
// ui.js's numbers for this kind of screen and placed again when the screen turns; one look for every key
// (a chip); news as a banner (weighty, one at a time) or as toasts (light, stacking); the key chip floating
// over what F works on; the curtain (black, a title card) between places; the red at the edges.
// The debug numbers (pose, speed, height…) and the places list are the test field's: in a game they wait
// behind the menu button.
import { BUTTONS } from './actions.js';
import { reading } from './loadout.js';
import { uiOf, screenKind, zones, flowBelow, chip, keyify, promptHtml, promptPoint, createNotices, statusChips, kindOf, KEYS, markOf, noiseStep } from './ui.js';
import { createDefenseView } from './defense-view.js';
import { serviceCard } from './service-card.js';
import { createCollection } from './collection.js';

const fortIcons = {
  stone:'M3 12 14 5l15 5v13l-12 5-14-5ZM3 12l14 5 12-7M17 17v11M10 9l13 5',
  oil:'M9 5h14v5l4 4v13H5V14l4-4ZM9 10h14M12 21l4-6 4 6-4 3Z',
  water:'M16 3C14 9 6 14 6 19a10 10 0 0 0 20 0c0-6-7-11-10-16ZM11 20q1 4 6 4',
  thunder:'M17 3 6 18h9l-3 11 15-18h-9l4-8Z',
  ice:'M16 3v26M5 9l22 14M5 23L27 9M11 6l5 5 5-5M11 26l5-5 5 5M4 15l6-3-2-6M24 26l-2-6 6-3',
  ore:'M5 10L11 4h11l5 6-11 18ZM5 10h22M11 4l5 24 6-24',
  coin:'M16 3a13 13 0 1 1-.01 0M16 10l5 6-5 6-5-6Z',
  sell:'M6 10h20M13 6h6M8 10l2 17h12l2-17M14 15v7m4-7v7',
  scroll:'M7 5h16q4 0 3 5h-4v17H9V9Q9 5 7 5q-4 0-3 5h5M13 12h6m-6 5h6',
  wall:'M4 27V9l4-5 4 5v18M12 27V9l4-5 4 5v18M20 27V9l4-5 4 5v18M2 14h28M2 23h28',
  frost:'M16 3v26M5 9l22 14M5 23L27 9M11 6l5 5 5-5M11 26l5-5 5 5M4 15l6-3-2-6M24 26l-2-6 6-3',
  bolt:'M5 27l21-21m-9 2 10-3-3 10M4 19L13 28M4 7q18 0 21 21M4 7L11 21l14 7',
  pierce:'M3 24L23 4m-6 0h6v6M9 29L29 9m-6 0h6v6M5 17l11 11',
  fire:'M16 29C1 29 4 14 10 11c0 6 2 6 3 6 4-4 5-9 3-15 15 11 15 25 0 27ZM16 29c-6-3-2-8 1-10q6 7-1 10Z',
  bow:'M8 4q28 12 0 24Zm-5 12h26m-4-4 4 4-4 4',
  paw:'M10 26q-5-1 0-7l4-4q2-2 4 0l5 5q4 6-1 6ZM5 10a2 3 0 1 0 .1 0M12 4a2 3 0 1 0 .1 0M20 4a2 3 0 1 0 .1 0M27 10a2 3 0 1 0 .1 0',
};
function fortIcon(mark) {
  if (!Object.hasOwn(fortIcons,mark)) return '';
  return `<svg viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="2"><path d="${fortIcons[mark]}"/></svg>`;
}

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
  [['WASD'], '移动（镜头方向为前）'], [['鼠标'], '转镜头（先点一下画面）'], [['jump'], '跳，贴矮墙翻越，滑坡时再按能跳起'], [['sprint'], '冲刺'],
  [['crouch'], '蹲（按住）；跑快了按是滑行；扒边时松手'], [['Z'], '慢走'],
  [['attack'], '攻击：点是轻招，最后一下按住再松手是收招，点到第几下收成不同的一招。推着哪边就砍哪边，不推就砍镜头正前。中间翻滚、跳、格挡都不断，跑着、跳起、翻滚后、挡住后点，这一下还会换个样子。弓先瞄准，按住拉弓，松手射出，拉得越满越快越疼，箭会往下掉，远处要抬高；法杖按下就放'], [['guard'], '按住格挡，刚好挡在出手时弹开；拿着盾是举盾，能挡箭；拿着弓是瞄准'], [['roll'], '翻滚'],
  [['lock'], '锁定敌人；收起武器对着人按住，出现能对他做的事（滚轮换一项，F 做）'], [['hook'], '钩索：按住瞄准松开射出，点按直接射；深色的面钩不住'],
  [['talk'], '说话、开箱、看悬赏、买卖：走近时那东西头上会出现这个键'], [['wheel'], '武器轮盘，按住选方向，滚轮换同类，松开确认。也可点开，点格预览，再点换同类，点中央确认，点空白取消'], [['bag'], '背包'], [['map'], '地图'], [['swap'], '按背包顺序快换武器'],
  [['thunder', 'slow'], '大招（拿到以后）'], [['N'], '静音 / 开声音'], [['H'], '这张按键表'], [['menu'], '菜单'],
];
const DEBUG_KEYS = [['数字键', '传送到锚点'], ['`', '控制台（测试时；没有就是手感面板）'], ['R', '回到起点'], ['T', '慢放 ¼'], ['P / N', '暂停 / 单步'], ['\\', '碰撞体线框'], ['Y', '白模：名字、用途、挂点和颜色图例'], ["'", '换上素材清单里的模型（碰撞不变）']];

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function createHud(level, { onGuide, onView, onSpawn, build, levels = [], current = null, onLevel, onChoose = null, onBuy = null, onOrder = null, onBrowse, preview, onCollect, reduced, onSkip = null, onFrames = null, onCheckup = null, onPick = null, onLeave = null, onTest = null, onWipe = null, onChat = null, onMute = null, onMode = null, bindOrbit = null, whitebox = null, device = () => 'key' } = {}) {
  const ui = uiOf(level);
  const version = build ? `版本 ${build.commit}${build.dirty ? '+' : ''} · ${build.date}` : '开发版';
  const el = (tag, cls, parent = document.body) => { const e = document.createElement(tag); if (cls) e.className = cls; parent.appendChild(e); return e; };
  const coarse = matchMedia('(pointer: coarse)').matches;

  // ---- the zones
  const status = el('div', 'hud z status');
  status.innerHTML = '<div class="vitals"><div class="v hp"><i></i><b></b></div><div class="v st"><i></i><b></b></div></div><div class="chips"></div>';
  const [hpBar, stBar] = status.querySelectorAll('.v i'); const chipsEl = status.querySelector('.chips');
  if (onGuide) {
    if (level.invention) status.classList.add('authored');
    const goal=level.invention?.goal || level.creation.how;
    const guide=el('button','rules-guide',status);
    guide.textContent=goal;
    guide.setAttribute('aria-label','查看玩法 · '+goal);
    guide.addEventListener('click',onGuide);
  }
  const [hpText, stText] = status.querySelectorAll('.v b');
  // the noise meter (sense.js): how far the hero is heard, shown while guards on watch are about
  const meter = el('div', 'noise', status.querySelector('.vitals')); meter.hidden = true; // beside the stamina bar
  meter.innerHTML = `<span>声</span>${ui.noise.steps.map(() => '<i></i>').join('')}`;
  // the embers on the blade (chains.js TURN), under the bars while such a blade is in the hand
  const embers = el('div', 'embers', status.querySelector('.vitals')); embers.hidden = true; embers.innerHTML = '<span>火候</span><i></i><i></i><i></i><svg class="paw" viewBox="0 0 16 16" aria-label="伙伴合击" hidden><ellipse cx="3" cy="7" rx="1.6" ry="2.1"/><ellipse cx="6.2" cy="3.8" rx="1.6" ry="2.2"/><ellipse cx="9.8" cy="3.8" rx="1.6" ry="2.2"/><ellipse cx="13" cy="7" rx="1.6" ry="2.1"/><path d="M8 7.6c2.4 0 4.4 2.6 4.4 4.6 0 1.6-1.4 2.2-2.6 1.9-1.2-.3-2.4-.3-3.6 0-1.2.3-2.6-.3-2.6-1.9 0-2 2-4.6 4.4-4.6z"/></svg>';
  const paw = embers.querySelector('.paw'); let pawAt = null; // the companion comes in with the next hot turn (chains.js TURN.join)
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
  // What is for testing (the whitebox's looks, going places, a fresh start) is a player's business in no finished game:
  // there it waits in the developer options (playtest.js), which hang it up when they open. The test field keeps it here.
  const tucked = !!onTest && !ui.debug && !!(level.waves?.watch?.chapters || level.waves?.watch?.regroup);
  const tests = tucked ? document.createElement('div') : null; if (tests) tests.className = 'tests';
  const benches = tests ? el('div', 'benches', tests) : bar;
  let shelf = list;
  const item = (cls, text, fn) => { const b = el('button', cls, shelf); b.textContent = text; b.onclick = pick(fn); return b; };
  // one sentence changes the game (chat.js); sound; the key list; the debug numbers; a fresh start
  if (onChat) item('chat', '说一句改游戏', onChat);
  if (onMute) item('mute', '静音 / 开声音', onMute);
  if (whitebox?.art) item('art', level.waves?.watch?.clock ? '画风和光影' : '画风对照', whitebox.art);
  item('keys', level.field && level.waves?.watch?.regroup?'守夜手册':'按键说明', () => toggleHelp());
  if(tests && onTest)item('tester','开发者选项',()=>{fold(false);onTest();});
  if (onCheckup) item('exam', '画面体检 · 约 20 秒', () => { fold(false); onCheckup(); }); // a player's too: only their own machine can tell
  const others = () => {
    for (const lv of levels) {
      if (lv.id === current) continue;
      const b = item('level', `▸ ${lv.name}`, () => onLevel?.(lv.id)); b.dataset.level = lv.id;
    }
  };
  if (build?.only) others(); // a page made with a few games to try: which one is the player's own choice
  shelf = tests || list;
  // the whitebox's debug looks (props.js): names and what each thing is for, the colliders, the models from the asset list
  if (whitebox) {
    const wb = el('div', 'sec', shelf); wb.textContent = '白模';
    item('wb', 'Y 名字、用途和图例', whitebox.tags);
    item('wb', '\\ 碰撞框', whitebox.colliders);
    item('wb', "' 换上素材清单里的模型", whitebox.assets);
  }
  if(onTest && !tests)item('tester','开发者选项',()=>{fold(false);onTest();});
  if (onFrames) item('frames', '帧数 · 显示 / 收起', onFrames);
  item('dbg', '调试信息', () => toggleDebug());
  if (onWipe) {
    // two taps, so it is not done by a slip (a page inside another may not show a confirm box)
    const w = el('button', 'wipe', shelf); w.textContent = '清空存档';
    let armed = 0;
    w.onclick = (e) => {
      e.stopPropagation();
      if (Date.now() < armed) { onWipe(); return; }
      armed = Date.now() + 3000; w.textContent = '再点一次：钱、背包、装备、悬赏都从头来';
      setTimeout(() => { w.textContent = '清空存档'; }, 3000);
    };
  }
  const placesHead = el('div', 'sec', shelf); placesHead.textContent = '传送（测试用）';
  item('home', 'R 回起点', () => onSpawn?.());
  ids.forEach((id, i) => item('', `${(i + 1) % 10} ${level.views[id].name}`, () => onView?.(id)));
  if (!build?.only) others();

  // ---- the key list (H, or the menu), and the debug numbers (the test field shows them from the start)
  const help = el('div', 'hud help'); help.hidden = !ui.help || coarse;
  help.addEventListener('click', () => { help.hidden = true; });
  const drawHelp = () => {
    const d = device();
    const k = (a) => (KEYS[a] ? chip(a, d) : `<kbd class="key ${d}">${esc(a)}</kbd>`);
    if(level.field && level.waves?.watch?.regroup){
      const touch=d==='touch';
      const lines=[
        [touch?'移动':'WASD','移动时可转动视角。贴矮墙跳能翻越，顶住箱子可以推。'],
        [touch?'攻击':'左键',(level.turns?'近战连砍，砍到一半按'+(touch?'格挡':'右键')+'变招。':'近战连击，按住蓄力。')+'法杖按下就放。'],
        [touch?'弓':'弓：右键 + 左键',touch?'按住攻击拉弓，拖动瞄准，松手射出。拉满更快更疼，远处抬高一点。':'右键按住瞄准，左键按住拉弓，松手射出。拉满更快更疼，远处抬高一点。'],
        [touch?'防御':'右键 / E',(touch?'格挡':'按住格挡')+'，抓准时机弹开攻击。单手武器配上盾能挡箭。翻滚躲避。'],
        ...(touch?[]:[['Q / 中键','锁定敌人，再按放开。']]),
        level.waves.watch.clock?['昼夜守营','入夜前回到营火附近。离营只能观战。'+(touch?'点下蹲再点互动就':'按 C 蹲下再按 F ')+'冥想，一秒过一分钟。下一波到时就来。']:['开战','按自己的节奏开始。每波结束可拾取、修整，再点下一波。'],
        [touch?'俯视':'俯视 / 长按 F','点空地布防，点设施升级或搬移。拒马可转向，战时可指定集火。'],
        [touch?'双指拖动':'右键拖动','俯视时左右转方向，上下调俯仰。也可拖「转视角」，点按转 90°。'],
        ...(level.modes?.battle?[
          ['沙盘演练','走近营火整备时可选。拖旗移动全队，拖兵种或士兵在队里挪位，点「分队」再点空地单独成队。点工事集火。不计战损与奖励。'],
          ['军令与截击','交战时按 G 或点军令，选部队或兵种，点地可换位置或绕行。旗手阵亡由同队接替领队。守方点截击，派同行伙伴协攻，驻守者原地迎敌。'],
          ['接手与旁观','进攻时按 Tab 或点换人。J 攻击，贴近设施按住破坏。骑兵和旗手用 K 冲锋或鼓舞。主角旁观随时可以接手。']
        ]:[]),
        ...(level.modes?.assist?[['AI 守卫','自动选用随身武器，远射近战，闲时在附近巡逻。回到主角即接手。']]:[]),
        [touch?'互动':'F','靠近搬起，再按放下。持续顶住可推，方石挡路，飞行敌人能越过。'],
        [touch?'倒水 / 泼油':'搬运时按 '+BUTTONS.power.show,'水箱和油箱能铺一条带。地上的油箱遇火会烧，水箱能灭火。'],
        [touch?'元素':BUTTONS.power.show,'先买卷轴，选中后按互动或俯视点地面施放。箱子和石块可免费标记。'],
        [touch?'武器':'1–5 / 滚轮',touch?'攻击键旁边的武器图标。点选类别，重复点同一格换同类武器，点中央确认。':'数字键直接换，滚轮换下一把，Alt + 滚轮拉近拉远。按住 Tab 也能选，还能用药。'],
        ...(level.turns ? [['左攻右变',(touch?'攻击键':'左键')+'连砍，砍到一半按'+(touch?'格挡':'右键')+'马上变招，第几下按出的招不同。砍中一下刀上多一格火，变招全烧掉，火越多越疼。敌人砍来时变招能顶开他的刀。只有刀能这样打。'],
          ['打一群','脚下的黄条指着要砍你的人，变红就是刀快到了。变红时按'+(touch?'格挡':'右键')+'顶开，或者翻滚躲过，火都会一下满三格，躲过后马上按'+(touch?'格挡':'右键')+'就是满火变招。火越旺扫得越宽。'],
          ...(level.joins ? [['伙伴合击','火候旁边的爪印亮着，带着三格火变招，随身伙伴就会扑到敌人背后一起打，用的是它自己的招，伤害是平时的三倍（一圈圈转的环刃是一倍半）。用过一次要等六秒。']] : []),
          ['架势与硬扛','敌人血条下的细条是架势，变招才能打破，破了马上点攻击处决。普通兵连着被轻招打断三下会发紫光硬扛还手，这时变招、顶刀或翻滚。']] : []),
        ['近战连招',(level.turns?'其他武器：':'')+(touch?'攻击键':'左键')+'点一下出一招，最多连四下。最后一下按住，听到一声再松手是收招，点到第几下收成不同的一招。'],
        ['连招不断',(touch?'摇杆':'方向键')+'推哪边就砍哪边，每一下都能换。中间翻滚、跳、格挡或走两步，回来接着数，停一秒才重来。'],
        ['长矛',(touch?'按住攻击':'按住左键')+'举起，松手朝准星投出，走过去捡回来。敌人贴身时松手是收招。'],
        ...(level.pets?.capture?[
          ['野外收服','打晕再靠近。互动开始，指针进入亮区时再次互动，品质越高需要按准的次数越多。'],
          ['伙伴休整',level.pets.home?'倒地后要走近收回，背包里能看方向与距离。随身的醒来后手动放出，守营的自己归位。':level.pets.care?.rescue?'倒地后必须走近收回。可在背包查看方向与距离。醒来后手动放出。':'收回解除驻守，休整时回血。喂食单独治疗，驿站可为全队疗伤。']
        ]:[]),
        [touch?'背包':'B',level.waves.watch.clock?'管理装备和材料，营建选矿场可锻造装备。':'查看装备、补给和材料。开补给箱时两边都能选。'],
        ...(level.waves.watch.places?[[touch?'地图':'M',level.waves.watch.clock?'点营火引路，野外自由采摘、采矿。':'选短途路线或标记途经点，点营地可以引路回家。']]:[]),
        ['地阵','同一滩水只会被同一座阵触发一次。火融冰后可接雷。两阵重叠时，新泼的水先遇火，化成蒸汽。'],
        ...(level.line?.camp?.cell?[['围墙','俯视点空地选木墙，点两下拉一道，接着点就接着拉。留个口或装营门，自己人能过，敌人得啃。'],
          ...(level.line.camp.builds.some(b=>b.grows)?[['小产出',level.line.camp.builds.filter(b=>b.grows).map(b=>b.name).join('和')+'自己慢慢攒，存满就停，走近自动收。'+(level.pets?'派伙伴去干活会快些。':'')]]:[])]:[]),
        ...(level.field?.arms?[['元素箭和法杖','拿着弓或法杖点“元素”，选它带哪种。一张卷轴附 6 支箭；法杖只耗体力。水克火、冰克风、火克冰雷、雷克岩冰。']]:[]),
        ...(level.quests?.some(q=>q.auto && q.set)?[['套装','背包的“套装”页写着每件要做什么。做到就到手，穿齐两件有加成。']]:[]),
        ...(level.pets?.home?[['伙伴','随身只带一只，其余住营地。巡逻有名额，夜里会迎击，派去驻守就只守那一片。两种都会自己修设施，打完捡战利品。随身的也会捡。住满了先合并、放归或盖兽栏。']]:level.pets?[['伙伴','在伙伴面板选派去驻守。点已驻守的伙伴可召回，白天和波间还可换岗。']]:[])
      ];
      help.innerHTML='<div class="title">守夜手册<button type="button" class="leave">关闭</button></div>'+
        lines.map(([label,text])=>'<div><b>'+esc(label)+'</b><span>'+esc(text)+'</span></div>').join('');
      return;
    }
    help.innerHTML = `<div class="title">按键${d === 'touch' ? '（点一下关上）' : ''}</div>${HELP.filter(([as]) => d !== 'touch' || as.every((a) => KEYS[a]?.touch)).map(([as, v]) => `<div>${as.map(k).join('')}<span>${v}</span></div>`).join('')}${ui.debug && d !== 'touch' ? DEBUG_KEYS.map(([a, v]) => `<div>${k(a)}<span>${v}</span></div>`).join('') : ''}`;
  };
  drawHelp();
  const toggleHelp = () => { drawHelp(); help.hidden = !help.hidden; };
  const stats = el('div', 'hud stats'); stats.hidden = !ui.debug || coarse;
  const toggleDebug = () => { stats.hidden = !stats.hidden; };

  // ---- a choice (an altar's cards): one button each, also 1/2/3 on a keyboard (main.js)
  const choiceBox = el('div', 'hud choice'); choiceBox.hidden = true;
  let choiceShown = '';
  const gauge=el('div','hud bind-gauge');
  gauge.hidden=true;
  gauge.innerHTML='<div><b></b><em></em></div><section><i></i><u></u></section><small></small>';
  const [prey,progress,zone,cursor,verb]=gauge.querySelectorAll('b,em,i,u,small');
  function bindMeter(m){
    gauge.hidden=!m;
    if(!m)return;
    prey.textContent=m.quality+' · '+m.name;
    progress.textContent='◆'.repeat(m.hits)+'◇'.repeat(m.need-m.hits)+(m.seconds?'　'+Math.ceil(m.seconds)+' 秒':'');
    zone.style.left=m.left*100+'%';zone.style.width=m.width*100+'%';
    cursor.style.left=m.x*100+'%';
    gauge.classList.toggle('ready',m.ok);
    verb.textContent=m.ok?(coarse?'点「收紧」':'按互动键收紧'):'指针进入亮区时收紧';
  }
  const campaign=!!(level.waves?.watch?.chapters || level.waves?.watch?.regroup);
  const bossBar=el('div','hud siege-health',status);
  bossBar.hidden=true;
  bossBar.innerHTML='<div><b></b><span></span></div><em><i></i></em><small></small>';
  const [bossName,bossValue,bossFill,bossHint]=bossBar.querySelectorAll('b,span,i,small');
  let lastBoss='';
  if(campaign)status.classList.add('campaign');
  document.body.classList.toggle('watch-story',campaign);
  const deployment = createDefenseView(choiceBox, { esc, icon:fortIcon, preview, coarse, decorated:()=>campaign && !!document.body.dataset.art, ground:level.groundAt });
  const catalogue = createCollection(choiceBox, { esc, preview, onBrowse, onCollect, reduced });
  function scrollCard(op,i) {
    const key=esc(op.spell), label=esc(op.name), price=op.price+' 金';
    const offer=op.unavailable ? esc(op.unavailable) : '买 1';
    return '<div class="scroll-card'+(op.on?' on':'')+'" data-mark="'+key+'">'+
      '<button data-i="'+i+'" data-mark="'+key+'"'+(op.disabled?' disabled':'')+'>'+
        fortIcon(key)+'<b>'+(coarse?'':(i+1)+'　')+label+' ×'+op.n+'</b><span>'+esc(op.text)+'</span></button>'+
      '<div class="order-scrolls"><button data-buy="'+key+'" aria-label="'+offer+' '+label+'卷轴 '+price+'"'+(op.unavailable?' disabled':'')+'>'+
        offer+' · '+price+'</button><button data-bulk="'+key+'" aria-label="购买 5 张'+label+'卷轴 '+op.price*5+' 金"'+
        (op.bulk?'':' disabled')+'>买 5 · '+op.price*5+' 金</button></div></div>';
  }
  choiceBox.addEventListener('click', (e) => {
    const buy=e.target.closest('[data-buy]');
    if(buy){onBuy?.(buy.dataset.buy,1);return;}
    const bulk=e.target.closest('[data-bulk]');
    if(bulk){onBuy?.(bulk.dataset.bulk,5);return;}
    if (e.target.closest('[data-skip]')) { onSkip?.(); return; }
    const order=e.target.closest('[data-order]');
    if(order) { onOrder?.(order.dataset.order); return; }
    const b = e.target.closest('[data-i]'); if (b) onChoose?.(Number(b.dataset.i));
  });
  const cross = el('div', 'crosshair'); cross.innerHTML = '<i></i><i></i><i></i><i></i><u></u>'; cross.hidden = true; // the crosshair (the hook, aiming)

  // ---- placing the zones for this screen (again when it turns or is resized)
  const place = (e, b) => {
    if (!e) return;
    if (!b) { e.style.display = 'none'; return; }
    e.style.display = ''; Object.assign(e.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, right: 'auto', bottom: 'auto', transform: 'none' });
    e.style.maxHeight = `${b.h}px`;
  };
  let kind = null, statusArea = null;
  const adopted = {}; // zones whose element another module makes (the minimap: mapview.js)
  function layout() {
    kind = screenKind({ coarse, W: innerWidth });
    // the zones under the status flow down when it has grown (many chips), so nothing sits over them
    const z = flowBelow(zones(ui, kind, innerWidth, innerHeight), statusH);
    document.body.style.setProperty('--status-bottom', ((z.status?.y || 0) + statusH) + 'px');
    statusArea = z.prompt && z.status && { ...z.status, h: Math.max(z.status.h, statusH) };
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
    ids, bar, benches, tests, fold, ui,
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
      if (!m)return;
      modeGo.onclick = (e) => { e.stopPropagation(); (m.press || onMode)?.(); };
      modeGo.hidden = !m.go;
      // Keep mounted buttons (and their pressed/focus state) through
      // countdowns and changes to the current wave or active order.
      const old = new Map([...modeBar.querySelectorAll('.extra')].map(b=>[b.dataset.key,b]));
      let prev=modeGo;
      for (const [i,x] of (m.extras || []).entries()) {
        const key=x.icon || 'slot-'+i;
        const b=old.get(key) || document.createElement('button');
        old.delete(key);
        b.className='extra'; b.dataset.key=key;
        if(b.textContent!==x.name)b.textContent=x.name;
        if(x.icon)b.dataset.icon=x.icon;
        if(x.icon==='orbit' && !b.isConnected){
          b.title='拖动调角度，点按转 90°';
          bindOrbit?.(b);
        }
        if(x.active!=null)b.setAttribute('aria-pressed',String(x.active));
        else b.removeAttribute('aria-pressed');
        b.onclick=e=>{e.stopPropagation();x.press();};
        if(prev.nextElementSibling!==b)prev.after(b);
        prev=b;
      }
      for(const b of old.values())b.remove();
      modeGo.dataset.icon = 'view'; modeBar.dataset.mode = m.id; modeGo.textContent = m.go; modeLine.textContent = m.line;
    },
    /** The place pointed at from above (modes.js): { at, h, word, name } under the pointer, or null. */
    pointing(p, project) {
      const sp = p && project ? project([p.at[0], p.at[1] + (p.h ?? 1.2), p.at[2]]) : null;
      pchip.hidden = !sp; if (!sp) return;
      // The northern posts project into the upper row. Keep the hover
      // label below the post there, away from the status and dawn banner.
      const topRow = campaign && kind !== 'tall';
      const reserved = topRow ? Math.max(statusH + 18, innerHeight * (kind === 'desk' ? .17 : .22) + 42) : 0;
      const below = topRow && sp[1] < reserved + 32;
      const left = campaign ? Math.max(78, Math.min(innerWidth - 78, sp[0])) : sp[0];
      pchip.style.left = `${left}px`;
      pchip.style.top = `${below ? Math.max(sp[1] + 36, reserved) : sp[1]}px`;
      pchip.style.transform = below ? 'translateX(-50%)' : '';
      const h = `<b>${esc(p.word)}</b>` + (p.name && !p.word?.includes(p.name) ? `<span>${esc(p.name)}</span>` : '');
      if (pchip.dataset.h !== h) { pchip.dataset.h = h; pchip.innerHTML = h; }
    },
    get reading(){return !help.hidden;},
    get arrivalRect(){
      return !choiceBox.hidden && choiceBox.classList.contains('arrival') ? choiceBox.getBoundingClientRect() : null;
    },
    get menuOpen(){return !list.hidden;},
    toggleMenu() { fold(list.hidden); },
    // Controls are specific to the view. Never replay their old instructions
    // after switching, even if an alert put them at the back of the queue.
    modeHint(text, kind = 'toast', group = 'mode') {
      notices.clear('mode');
      notices.clear('pet-search');
      notices.push(text, kind === 'pop' ? 'banner' : kind, group);
    },
    dismiss(group) { notices.clear(group); },
    /** News: kind 'toast' (light), 'banner', 'alert' (jumps the queue), 'pop' (a word in the middle), or an event's type. */
    notify(text, kind = 'toast', group) {
      if (!text) return;
      if (!['toast', 'banner', 'alert', 'pop'].includes(kind)) kind = kindOf(ui, kind); // an event's type: its kind (ui.kinds)
      if (kind === 'pop') { notices.push(text, 'banner', group); return; }
      notices.push(text, kind, group);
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
    curtainUp({ title = '', sub = '', elapsed = 0, ready = null } = {}) {
      cover(title, sub);
      curtain.style.transitionDuration = '0s'; curtain.classList.add('on');
      const hold = (title ? ui.fade.card : 0.15) * 1000;
      const deadline = performance.now() + hold;
      function uncover() {
        // Shorten only after the real frame. Preserve the original
        // whitebox deadline if optional art never arrives.
        if (ready && !ready() && performance.now()<deadline) {
          requestAnimationFrame(uncover);
          return;
        }
        curtain.style.transitionDuration = `${ui.fade.in}s`;
        curtain.classList.remove('on');
      }
      setTimeout(uncover,Math.max(0,hold-elapsed));
    },
    update(r, { fps, flags, dt, fight = null, mechs = null, mods = [], aim = null, talk = null, cards = null, status: st = {}, tasks = [], act = null, spot = null, project = null, fromAbove = false, minds = null, loud = 0 }) {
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
        embers.hidden = fight.embers == null; if (!embers.hidden && embers.dataset.n !== String(fight.embers)) embers.dataset.n = fight.embers;
        const near = fight.joint == null ? null : Math.floor(fight.joint * 20) / 20;
        if (near !== pawAt) { pawAt = near; paw.toggleAttribute('hidden', near == null); paw.classList.toggle('ready', near === 1); paw.style.opacity = near === 1 ? '' : .25 + .35 * (near || 0); }
        // Changing armour preserves the fraction of health. Only lost health flashes red.
        const lost = lastHpMax ? lastHp * fight.hpMax / lastHpMax - fight.hp : 0;
        if (lost > 1e-6) { edgeK = Math.max(edgeK, ui.edge.hurt * Math.min(1, lost / 4 + 0.4)); edgeTone = 'hurt'; }
        lastHp = fight.hp; lastHpMax = fight.hpMax;
      }
      const n = notices.step(dt);
      let shown = statusChips(st);
      if(campaign){
        const entry=st.chips?.find(c=>c?.boss && c.id==='waves-boss');
        const b=entry?.boss;
        bossBar.hidden=!b;
        if(b){
          const key=entry.text+'|'+b.hp;
          if(key!==lastBoss){
            bossName.textContent=b.name;
            bossValue.textContent=Math.ceil(b.hp)+' / '+b.max;
            bossFill.style.transform='scaleX('+Math.max(0,Math.min(1,b.hp/b.max))+')';
            bossHint.textContent=b.ward ? entry.text : '';
            bossBar.classList.toggle('ward',!!b.ward);
            lastBoss=key;
          }
          shown=shown.filter(c=>c.id!=='waves-boss');
        }
        // The field guide lives in the companion panel. Keep changing field
        // hints in sight, including alternate wording of a route banner.
        if(level.waves.watch.regroup && fromAbove) {
          shown=shown.filter(c=>!['weapon','waves-route','grow'].includes(c.id));
        }
        if (spot?.caption && spot.timed) shown=shown.filter(c=>c.id!=='wild');
        shown=shown.filter(c=>c.id!=='crew' && c.text!==n.banner?.text &&
          !(c.id==='waves-route' && (kind==='tall'||n.banner)) && !(kind==='tall' && c.id==='grow'));
      }
      // With the camp's quiet screen (main.js neat): what the hand holds shows elsewhere, advice waits for the view from
      // above, and only what is wrong or running out is said beside the day, the gold and the fire.
      if (document.body.classList.contains('neat') && !fromAbove)
        shown = [...shown].sort((a, b) => !!(a.tone && a.id !== 'guard') - !!(b.tone && b.id !== 'guard')).filter(c => ['gold','waves','guard'].includes(c.id) || c.tone && c.id !== 'grow').map(c => c.id === 'guard' ? { ...c, text: '营火 ' + c.text.split(' ').at(-1) } : c);
      if (document.body.dataset.art === 'valley' && !task.hidden) {
        const active = task.querySelector('.goal:not([hidden]) .text')?.textContent;
        if (active) shown = shown.filter(c => c.text !== active);
      }
      const chips = shown.map((c) => `<span class="c ${c.tone || ''}"${campaign ? ' data-chip="'+esc(c.id || '')+'"' : ''}>${esc(c.text)}</span>`).join('');
      if (chipsEl.dataset.stamp !== chips) { chipsEl.dataset.stamp=chips; chipsEl.innerHTML = chips; }
      // the bounties under way
      const tl = tasks.map((t) => `<div>${keyify(t, d)}</div>`).join('');
      if (taskList.innerHTML !== tl) taskList.innerHTML = tl;
      // news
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
      // Start at the projected top of the actual name and timer, including
      // hovering pets. If it is offscreen, use the normal named prompt.
      const point = !coarse && !o && !fo && act && spot && project ?
        project(spot.caption || [spot.at[0], spot.at[1] + spot.h, spot.at[2]]) : null;
      if (point && spot.actor) point[1] -= spot.caption ? 7 : 34;
      const sp = point && point[1] >= 42 ? promptPoint(point, statusArea, act) : null;
      const nearName = spot?.name || cards?.near?.name || null;
      const ph = !coarse && act && !o && !fo ? promptHtml(act, sp ? null : nearName, d) : ''; // a focus shows its own list
      if (sp) { fchip.hidden = false; fchip.style.left = `${sp[0]}px`; fchip.style.top = `${sp[1]}px`; if (fchip.dataset.h !== ph) { fchip.dataset.h = ph; fchip.innerHTML = ph; } } else fchip.hidden = true;
      const pz = !sp && ph ? ph : '';
      if (prompt.dataset.h !== pz) { prompt.dataset.h = pz; prompt.innerHTML = pz; prompt.hidden = !pz; }
      bindMeter(spot?.capture);
      // A choice may also describe what the player already has.
      const placing = deployment(cards?.choice, project, fromAbove);
      const cc = catalogue(cards?.choice) || placing ? null : cards?.choice;
      choiceBox.classList.toggle('arrival', !!cc?.arrival && document.body.hasAttribute('data-cues'));
      const about = cc?.about ? `<div class="about">${esc(cc.about)}</div>` : '';
      choiceBox.classList.toggle('fort', !!cc?.fort);
      choiceBox.classList.toggle('elements',!!cc?.elemental);
      const loads = cc?.options.map((op,i)=>op.cargo?
        `<button data-i="${i}" data-mark="${op.mark}" class="material">${fortIcon(op.mark)}<b>${esc(op.name)}</b><span>${esc(op.text)}</span></button>`:'').join('');
      const cargo = loads ? '<div class="supplies">标记搬运物 · 靠近搬起，持续顶住可推</div><div class="find">'+loads+'</div>' : '';
      choiceBox.classList.toggle('service',!!cc?.service);
      choiceBox.classList.toggle('rules-book',!!cc?.guide);
      const cHtml = cc?.guide ? `<div class="title">${esc(cc.title)}</div>${about}${cc.options.map(o=>`<div class="rule"><b>${esc(o.name)}</b><span>${esc(o.text)}</span></div>`).join('')}${cc.restart?'<button data-i="-1"><b>从头再来</b><span>清空本局进度</span></button>':''}<button class="skip" data-skip>${esc(cc.skip)}</button>`
        : cc?.service ? serviceCard(cc,esc) : cc ? `<div class="title">${esc(cc.title)}</div>${about}${cc.options.map((op, i) => op.cargo?'':op.spell?scrollCard(op,i):`<button data-i="${i}" class="${op.short ? 'short' : ''}${op.on ? ' on' : ''}" data-mark="${esc(op.mark || '')}">${fortIcon(op.mark)}<b>${coarse ? '' : `${i + 1}　`}${esc(op.name)}</b><span>${esc(op.text)}</span></button>`).join('')}${cargo}${onSkip ? `<button class="skip" data-skip>${coarse ? '' : 'Esc　'}${esc(cc.skip || '先不选')}</button>` : ''}` : '';
      // the way out of a choice: a button, so a phone can leave it too (Esc on a keyboard); a module names it (skip)
      if (placing || cards?.choice?.collection) choiceShown = null;
      else if (cHtml !== choiceShown) {
        const offset=cc?.elemental && choiceShown ? choiceBox.scrollTop : 0;
        choiceShown = cHtml; choiceBox.innerHTML = cHtml; choiceBox.hidden = !cHtml; choiceBox.scrollTop = offset;
        if(preview) cc?.options.forEach((option,i)=>{
          if(!option.model)return;
          const canvas=document.createElement('canvas');
          canvas.className='pet-sample';
          choiceBox.querySelector('[data-i="'+i+'"]').prepend(canvas);
          preview(canvas, option.model, {icon:true,t:0,yaw:.35,pulse:0});
        });
      }
      const missed = !!fight?.lockMiss && !fromAbove && !o && !fo && !cc && !placing;
      cross.hidden = !aim && !missed;
      cross.classList.toggle('missed', missed);
      cross.classList.toggle('ok', !missed && !!aim?.ok);
      // the bow's pull: the ring closes on the point as it is drawn
      const pull = !missed && aim?.draw != null; cross.classList.toggle('bow', pull); cross.classList.toggle('full', pull && aim.draw >= 1);
      cross.classList.toggle('on', pull && !!aim.on); cross.classList.toggle('blocked', pull && !!aim.wall && !aim.on);
      if (pull) { cross.style.setProperty('--gap', (8 - 5.5 * aim.draw).toFixed(1) + 'px'); cross.style.setProperty('--tone', aim.tone || '#fff6da'); }
      if (aim?.struck && aim.struck !== struck) { cross.classList.remove('struck'); void cross.offsetWidth; cross.classList.add('struck'); }
      struck = aim?.struck;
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
  let talkShown = ''; let focusShown = ''; let struck;
  return hud;
}
