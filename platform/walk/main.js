import { clearing } from './scene.js';
import { TARGETS, dist, getTarget, inReach, startTrip } from './trip.js';
import { placeTag } from './anchors.js';
import { renderBook } from './book.js';
import { art } from './art.js';

const $ = (id) => document.getElementById(id);
const all = (selector) => document.querySelectorAll(selector);
const output = (id, title) => { if ($(id).textContent !== title) $(id).textContent = title; };
const visible = (el, on) => { if (el.hidden === !!on) el.hidden = !on; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const canvas = $('meadow');
const tags = { fruit: $('berry'), wind: $('mantle'), deer: $('animal') };
const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
for (const el of all('[data-art]')) el.innerHTML = art(el.dataset.art);
let world;
try { world = clearing(canvas); } catch (err) {
  $('startup').querySelector('span').textContent = '此设备未能打开三维画面，请用支持 WebGL 2 的浏览器。';
  throw err;
}
let run = startTrip(), panel = '', selection, intent, active, walking, pointer;
let yaw = 0, pitch = 0, heading = 0, angle = 0, remaining = 0;
let mode = 'one', policy = 'always', time = 0, toast, lastFocus;
const held = new Set();
const menu = () => ['bag', 'gear', 'friend'].includes(panel);
const studying = () => panel === 'study';
const page = $('manage');
const reset = $('reset');
const frame = $('trip');

function notify(line) {
  clearTimeout(toast);
  visible($('log'), !!line);
  if (!line) return;
  output('log', line);
  toast = setTimeout(() => visible($('log'), false), 2800);
}
function cancel() {
  held.clear(); walking = null; pointer = null;
  visible($('stick'), false);
}
function syncStudy() {
  for (const b of all('[data-bar]')) b.setAttribute('aria-pressed', b.dataset.bar === mode);
  for (const b of all('[data-policy]')) b.setAttribute('aria-pressed', b.dataset.policy === policy);
  output('angle', `${Math.round((angle * 180 / Math.PI % 360 + 360) % 360) % 360}°`);
}
function openPanel(name = '', id, feedback) {
  if (!panel && name) lastFocus = document.activeElement === document.body ? canvas : document.activeElement;
  cancel();
  notify('');
  panel = name;
  frame.dataset.panel = panel;
  visible($('study'), studying());
  visible(page, menu());
  visible($('outside'), !panel);
  $('markers').inert = !!panel;
  if (menu()) {
    const book = renderBook(run, name, id, feedback);
    selection = book.current;
    output('book-title', book.title);
    $('sheet').innerHTML = book.sheet;
    $('portrait').innerHTML = book.portrait;
    $('sheet').scrollTop = 0;
    for (const el of all('.pages button')) el.setAttribute('aria-pressed', name === el.dataset.open);
    const focused = id && $('sheet').querySelector('[aria-pressed="true"]');
    (focused || page.querySelector('.pages [aria-pressed="true"]')).focus({ preventScroll: true });
  } else if (studying()) {
    angle = remaining = 0; mode = 'one'; syncStudy();
    $('study').querySelector('[data-bar="one"]').focus({ preventScroll: true });
  } else {
    remaining = 0;
    if (lastFocus?.isConnected && !lastFocus.closest('[hidden]')) lastFocus.focus({ preventScroll: true });
    else canvas.focus({ preventScroll: true });
  }
  draw(0);
}

const nearby = () => TARGETS.filter((t) => run.present(t.id) && inReach(run.hero, t.id))
  .sort((a, b) => dist(run.hero, a) - dist(run.hero, b));
function interact() {
  const id = nearby().find((t) => t.id === active)?.id;
  if (!id) return;
  cancel();
  if (id === 'deer') return openPanel('friend');
  const result = run.pickup(id);
  if (result.id) intent = undefined;
  notify(result.message || result.error);
  draw(0);
}
function sideView(look) {
  // Leave the subject beside the traveller's shoulder when approaching.
  const diff = Math.atan2(Math.sin(yaw - look), Math.cos(yaw - look));
  return look + (diff < 0 ? -1 : 1) * 1.08;
}
function visit(id) {
  if (!run.present(id)) return;
  if (panel) openPanel();
  intent = id;
  const target = getTarget(id);
  if (inReach(run.hero, id)) {
    heading = Math.atan2(run.hero.x - target.x, run.hero.z - target.z);
    yaw = sideView(heading); pitch = 0;
    draw(0);
    return;
  }
  walking = { ...target };
}
function use(who) {
  const result = run.use(who);
  if (result.error) return openPanel(panel, selection, result.error);
  openPanel();
  notify(result.message);
  const el = who === 'deer' ? $('animal') : $('player');
  if (!motion.matches) el.animate([{ filter: 'brightness(1.9)' }, { filter: 'none' }], { duration: 850 });
}
function restart() {
  run = startTrip();
  yaw = pitch = heading = angle = remaining = 0;
  intent = active = selection = undefined;
  openPanel();
}
const actions = {
  eat: () => use('hero'), feed: () => use('deer'),
  forage: () => visit('fruit'), visit: () => visit('deer'), perch: () => visit('wind'),
  resume: () => openPanel(), act: interact, compare: () => openPanel('study'),
  gear: () => openPanel('gear'), bag: () => openPanel('bag'),
  wear() {
    const replaced = run.state.equip;
    const previous = Object.values(replaced);
    const result = run.wear(selection);
    const old = previous.find((id) => id && !run.worn(id));
    if (result.error) return openPanel(panel, selection, result.error);
    openPanel(old ? 'bag' : 'gear', old || selection, result.message);
  },
  sort() { run.sort(); openPanel('bag', selection, '已整理，食物放在前面'); },
  cycle() {
    const a = nearby();
    if (a.length) intent = a[(a.findIndex((t) => t.id === active) + 1) % a.length].id;
    draw(0);
  },
  spin() { remaining = remaining ? 0 : 2 * Math.PI; },
  restart() { cancel(); reset.showModal(); },
};
reset.addEventListener('close', () => { if (reset.returnValue === 'again') restart(); reset.returnValue = ''; });
frame.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.closest('dialog') || b.closest('[hidden]')) return;
  const data = b.dataset;
  if (data.action) actions[data.action]();
  else if (data.open) openPanel(data.open);
  else if (data.item) openPanel(panel, data.item);
  else if (data.go && !panel) visit(data.go);
  else if (data.bar) mode = data.bar;
  else if (data.policy) policy = data.policy;
  else if (data.yaw) { remaining = 0; angle = Number(data.yaw) * Math.PI / 180; }
  if (studying()) { syncStudy(); draw(0); }
});

function key(e) {
  if (reset.open || e.altKey || e.ctrlKey || e.metaKey) return;
  const k = e.key.toLowerCase();
  if (k === 'tab') {
    if (!panel && nearby().length > 1 && e.target.tagName !== 'BUTTON') { actions.cycle(); e.preventDefault(); }
    else if (panel) {
      const buttons = [...(menu() ? page : $('study')).querySelectorAll('button:not([disabled])')];
      const end = e.shiftKey ? 0 : buttons.length - 1;
      if (e.target === buttons[end]) { buttons[buttons.length - 1 - end].focus(); e.preventDefault(); }
    }
    return;
  }
  if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's', 'shift'].includes(k)) {
    if (!menu()) { e.preventDefault(); held.add(k); walking = null; remaining = 0; }
    return;
  }
  if (e.repeat) return;
  if (k === 'escape') { if (panel) openPanel(); else cancel(); }
  else if (k === 'b' || k === 'i') { if (!studying()) openPanel(panel === 'bag' ? '' : 'bag'); }
  else if (k === 'f' && !panel) interact();
}
window.addEventListener('keydown', key);
window.addEventListener('keyup', (e) => held.delete(e.key.toLowerCase()));
window.addEventListener('blur', cancel);
window.addEventListener('resize', () => { world.resize(); draw(0); });

canvas.addEventListener('pointerdown', (e) => {
  if (panel && !studying() || e.button !== 0 || pointer || reset.open) return;
  const stick = !panel && e.pointerType === 'touch' && e.clientX < innerWidth * .4 && e.clientY > innerHeight * .53;
  pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, yaw: studying() ? angle : yaw, pitch, stick };
  canvas.setPointerCapture(e.pointerId);
  remaining = 0;
});
canvas.addEventListener('pointermove', (e) => {
  const p = pointer;
  if (p?.id !== e.pointerId) return;
  p.dx = e.clientX - p.x; p.dy = e.clientY - p.y;
  p.drag ||= Math.hypot(p.dx, p.dy) > 6;
  if (!p.drag) return;
  if (p.stick) {
    walking = null;
    const k = Math.max(1, Math.hypot(p.dx, p.dy) / 32);
    const stick = $('stick');
    visible(stick, true);
    stick.style.transform = `translate(${p.x - 40}px,${p.y - 40}px)`;
    stick.firstElementChild.style.transform = `translate(${p.dx / k}px,${p.dy / k}px)`;
  } else {
    const offset = p.dx * 4.9 / Math.min(innerWidth, 870);
    if (studying()) angle = p.yaw - offset;
    else { yaw = p.yaw - offset; pitch = clamp(p.pitch + p.dy * .007, -.85, 2.25); }
  }
});
canvas.addEventListener('pointerup', (e) => {
  if (pointer?.id !== e.pointerId) return;
  if (!pointer.drag && !panel) {
    const x = e.clientX, y = e.clientY;
    const object = TARGETS.filter((t) => run.present(t.id)).map((t) => {
      const p = world.project({ ...t, h: t.h * .49 });
      return { id: t.id, d: Math.hypot(x - p.x, (y - p.y) * .72) / Math.max(26, p.px * t.h * .39), z: p.z };
    }).filter((o) => o.z > -1 && o.z < 1 && o.d < 1).sort((a, b) => a.d - b.d)[0];
    if (object) visit(object.id);
    else walking = world.floor(x, y);
  }
  pointer = null; visible($('stick'), false);
});
canvas.addEventListener('pointercancel', cancel);
const axis = (pos, neg) => Number(held.has(pos)) - Number(held.has(neg));
function move(dt) {
  const turn = axis('arrowleft', 'arrowright') * dt * 2.5;
  if (studying()) {
    const step = Math.min(remaining, dt * 1.78);
    remaining -= step; angle += step + turn;
    outputSpin(); syncStudy(); return 0;
  }
  if (menu() || reset.open) return 0;
  yaw += turn;
  const p = run.hero;
  let x = axis('d', 'a'), z = axis('s', 'w') + axis('arrowdown', 'arrowup');
  let sprint = held.has('shift');
  if (pointer?.stick && pointer.drag) {
    x = pointer.dx; z = pointer.dy; sprint = Math.hypot(x, z) > 48;
  }
  let limit = Infinity;
  if (walking) {
    x = walking.x - p.x; z = walking.z - p.z;
    limit = Math.max(0, Math.hypot(x, z) - (walking.id ? 1.58 : 0));
    if (walking.id && limit < 1.35) {
      const desired = sideView(Math.atan2(-x, -z));
      yaw += Math.atan2(Math.sin(desired - yaw), Math.cos(desired - yaw)) * Math.min(1, dt * 7);
    }
  } else {
    [x, z] = [x * Math.cos(yaw) + z * Math.sin(yaw), z * Math.cos(yaw) - x * Math.sin(yaw)];
  }
  const norm = Math.hypot(x, z);
  const running = sprint && p.stamina > 0 && norm > 0;
  const n = Math.min(limit, dt * (running ? 5.6 : 3.34));
  const { x: oldX, z: oldZ } = p;
  if (norm > .001 && n > 0) {
    heading = Math.atan2(-x, -z);
    p.x += n * x / norm; p.z += n * z / norm;
    for (const t of TARGETS) {
      const r = t.id === 'deer' ? .9 : t.id === 'wind' ? .76 : .48;
      const d = dist(t, p);
      if (d < r && d > 0) { p.x = t.x + (p.x - t.x) * r / d; p.z = t.z + (p.z - t.z) * r / d; }
    }
    p.x = clamp(p.x, -5.18, 5.16); p.z = clamp(p.z, -4.67, 6.55);
  }
  const ds = Math.hypot(p.x - oldX, p.z - oldZ);
  if (walking && (n >= limit || ds < .0001)) {
    const target = walking.id;
    walking = null;
    if (target && inReach(p, target)) visit(target);
    else if (target) notify('前面被挡住了，换个方向靠近');
  }
  p.stamina = clamp(p.stamina + (running && ds ? -16 : !sprint || !norm ? 18 : 0) * dt, 0, p.staminaMax);
  return ds;
}
function outputSpin() {
  const txt = remaining > 0 ? '暂停' : '转一圈';
  const el = $('study').querySelector('[data-action="spin"]');
  if (el.textContent !== txt) el.textContent = txt;
}

function stats() {
  const p = run.hero;
  output('life', `${p.hp}/${p.hpMax}`);
  output('energy', `${Math.round(p.stamina)}/${p.staminaMax}`);
  for (const [el, value] of [['.life', p.hp / p.hpMax], ['.energy', p.stamina / p.staminaMax]]) {
    $('player').querySelector(el + ' i').style.width = value * 100 + '%';
  }
  output('bearing', ['北', '西北', '西', '西南', '南', '东南', '东', '东北'][(Math.round(yaw * 4 / Math.PI) % 8 + 8) % 8]);
  const close = nearby();
  const pick = close.find((t) => t.id === intent) || (walking?.id ? null : close[0]);
  active = pick?.id;
  visible($('cycle'), !!pick && close.length > 1);
  const where = run.outcome();
  const cue = {
    tree: ['最后一枚灯果', '你和小鹿都受了伤，灯果只有一枚。'],
    held: ['给谁恢复生命？', '打开行囊自己吃，或走到小鹿身边。'],
    deer: ['小鹿抬起了头', '你把灯果留给了它。'],
    hero: ['你恢复了一些生命', '灯果用完了，小鹿还需要休息。'],
  };
  output('cue', cue[where][0]);
  const decided = where === 'hero' || where === 'deer';
  const next = run.present('wind') ? '帐篷前的蓝披肩能让你跑得更久。' :
    run.worn('wind') ? '蓝披肩已穿好。重来可以试另一种选择。' : '打开行囊，比比两件披肩。';
  output('goal', decided ? next : cue[where][1]);
  const act = $('act');
  visible($('context'), !!pick || !!walking?.id);
  visible(act, !!pick);
  if (pick) {
    const title = pick.verb;
    if (act.lastElementChild.textContent !== title) act.lastElementChild.textContent = title;
  }
}

function markers() {
  const study = studying();
  const old = study && mode === 'old';
  visible($('old'), old);
  const ratio = run.deer.hp / run.deer.hpMax;
  if (old) {
    const { back, fill } = world.bar(ratio);
    for (const [el, rect] of [[$('old').firstElementChild, back], [$('old').lastElementChild, fill]]) {
      for (const [k, v] of Object.entries(rect)) el.style[k] = v + 'px';
    }
  }
  const avoid = study ? ['bar-tools', 'angle'] : ['player', 'location', 'tools', 'task', 'context', 'log', 'tips', 'home'];
  const rects = avoid.map((s) => $(s) || document.querySelector('.' + s))
    .filter((el) => !el.hidden && el.offsetWidth).map((el) => el.getBoundingClientRect());
  const ranks = ['deer', 'fruit', 'wind'];
  for (const id of ranks) {
    const el = tags[id];
    const t = getTarget(id);
    const unit = id === 'deer';
    const seen = study ? unit && !old : !menu() && run.present(id) &&
      (unit ? policy === 'always' || inReach(run.hero, id) : dist(run.hero, t) < 5.9 ||
        (run.outcome() !== 'tree' && run.outcome() !== 'held'));
    if (!seen) { visible(el, false); continue; }
    if (unit) {
      output('deer-life', `${run.deer.hp}/${run.deer.hpMax}`);
      $('deer-hp').firstChild.style.width = (ratio * 100) + '%';
    }
    el.classList.toggle('ready', !study && active === id);
    visible(el, true);
    const point = world.project(t);
    const area = placeTag(point, el.offsetWidth, el.offsetHeight, { w: innerWidth, h: innerHeight }, rects);
    if (!area) { visible(el, false); continue; }
    rects.push(area);
    el.style.transform = `translate3d(${Math.round(area.left)}px,${Math.round(area.top)}px,0)`;
  }
}

function draw(step) {
  const stacked = menu() && innerHeight > 540 && (innerWidth <= 760 || innerWidth / innerHeight <= 1.15);
  const windowBox = stacked ? {
    top: $('portrait').getBoundingClientRect().bottom, bottom: page.querySelector('.folio').getBoundingClientRect().top,
  } : null;
  world.draw(run, { yaw: studying() ? angle : yaw, heading, pitch, step, clock: time, trial: studying(), windowBox,
    preview: menu() ? (panel === 'friend' ? 'deer' : 'hero') : '' });
  if (!panel) stats();
  markers();
}
let last = 0;
function frameAt(now) {
  requestAnimationFrame(frameAt);
  if (document.hidden || now - last < 1000 / (menu() || motion.matches ? 24 : 60) - 1) return;
  const dt = Math.min(.1, Math.max(.001, (now - last) / 1000));
  last = now;
  if (!motion.matches) time += dt;
  const step = move(dt);
  draw(step);
}
draw(0);
visible($('startup'), false);
requestAnimationFrame(frameAt);
