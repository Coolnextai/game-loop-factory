// The UI skeleton (质量 SQ.1, docs/22 质量优先): where things go on the screen, how a key is shown, how
// news reaches the player and how one place gives way to another. A base module: every game gets it,
// its numbers are data (UI below), and a level may change any of them with `ui: { … }` (merged in).
//
// Zones, each with its own place on each kind of screen (desk: a mouse; wide: a phone on its side;
// tall: a phone upright), so nothing crowds anything else:
//   status   top left: health, stamina, gold, the weapon in hand, the alarm, the night's clock
//   task     the next thing to do and the bounties under way
//   menu     a folded button: the places, the levels, sound, the key list, the debug numbers
//   notice   one banner at a time (a bounty taken, spotted, a new day): the weighty news
//   toasts   small lines that stack and fade (picked up, gold, a chest opened): the light news
//   prompt   what F does now (a key chip floats over the thing itself; this is where it goes otherwise)
//   talk     who says what
//   minimap  the map from above
// A key is always shown the same way: a chip with the key on the keyboard, the button's word on a phone,
// the button on a gamepad (chip / keyify). A change of place (night falls, another level, a boat out)
// goes through black with a title card; a building walked into lifts its roof and says its name.

import { BUTTONS } from './actions.js';
export const UI = {
  debug: false, // the debug numbers (pose, speed, height…) shown from the start; the test field shows them
  help: false, // the key list shown from the start
  layout: {
    // a box: left|right|cx (cx: centred, its offset), top|bottom, w (px, or a share of the width < 1), h
    desk: {
      status: { left: 12, top: 12, w: 300, h: 76 },
      menu: { right: 12, top: 12, w: 120, h: 36 },
      task: { right: 12, top: 56, w: 320, h: 120 },
      notice: { cx: 0, top: 186, w: 560, h: 64 },
      toasts: { left: 12, top: 100, w: 210, h: 180 },
      prompt: { cx: 0, bottom: 190, w: 320, h: 40 },
      talk: { cx: 0, bottom: 60, w: 660, h: 120 },
      focus: { right: 12, top: 260, w: 220, h: 190 }, // 对准 a person (SR.3): its name and what can be done
      minimap: { right: 14, bottom: 14, w: 160, h: 160 },
    },
    wide: {
      status: { left: 10, top: 8, w: 180, h: 46 },
      menu: { right: 10, top: 8, w: 116, h: 38 },
      task: { cx: 0, top: 8, w: 0.4, h: 34 }, // w < 1: a share of the width
      notice: { cx: 0, top: 50, w: 0.4, h: 44 },
      toasts: { left: 10, top: 188, w: 124, h: 96 },
      prompt: null, // the yellow button says it
      talk: { cx: 0, top: 96, w: 0.4, h: 120 },
      focus: { left: 10, top: 188, w: 150, h: 180 },
      minimap: { left: 10, top: 60, w: 120, h: 120 },
    },
    tall: {
      status: { left: 10, top: 8, w: 190, h: 46 },
      menu: { right: 10, top: 8, w: 116, h: 38 },
      task: { left: 10, top: 188, w: -20, h: 48 }, // w < 0: the width less that
      notice: { cx: 0, top: 244, w: -40, h: 44 },
      toasts: { left: 10, top: 296, w: 130, h: 110 },
      prompt: null,
      talk: { left: 10, top: 296, w: -84, h: 130 }, // clear of the great powers' buttons up the right edge
      focus: { left: 10, top: 436, w: 130, h: 150 },
      minimap: { left: 10, top: 60, w: 120, h: 120 },
    },
  },
  // seconds on screen: a toast, a banner, an alert banner; at most this many toasts at once
  // zones that step aside while a talk or a focus is open (they may sit over them): the game listens to the person
  quiet: ['task', 'toasts', 'minimap'],
  hold: { toast: 3.2, banner: 2.6, alert: 2.2 },
  toasts: 4,
  // seconds: to black, from black, the title card held; the room's roof fading
  fade: { out: 0.5, in: 0.7, card: 1.2, roof: 0.35 },
  // the red at the screen's edges: spotted (a flash), hurt (by the damage), the alarm (a slow pulse)
  edge: { spotted: 0.85, hurt: 0.5, alarm: 0.28 },
  // over the guards' heads (sense.js): a "?" filling as it grows unsure, a red "!" once sure, what it says;
  // for those within near m. The noise meter: how loud the hero is, in steps (m it carries: up to each)
  marks: { near: 30 },
  noise: { steps: [0.05, 1, 4, 8] },
  // what kind of news each event is (anything else is a toast)
  kinds: {
    quest: 'banner', phase: 'banner', card: 'banner', spotted: 'alert', alarm: 'alert', bark: 'alert', down: 'banner',
    setOn: 'banner', rage: 'banner', dawn: 'banner', boom: 'banner', 'wave-warn': 'alert', parry: 'pop',
    'boss-come': 'alert', 'play-phase': 'banner', 'play-won': 'banner', 'play-lost': 'banner',
  },
};

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const merge = (a, b) => { if (!isObj(b)) return b === undefined ? a : b; const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = isObj(a?.[k]) ? merge(a[k], v) : v; return o; };
/** The UI's numbers for a level: the defaults with the level's ui laid over them. */
export const uiOf = (level = {}) => merge(UI, level.ui || {});

/** Which kind of screen: desk (a fine pointer), wide (a phone on its side), tall (a phone upright). */
export const screenKind = ({ coarse, W }) => (!coarse ? 'desk' : W > 600 ? 'wide' : 'tall');

/** A zone's box on a W x H screen, { x, y, w, h } in px, or null (none on this screen). */
export function zoneBox(z, W, H) {
  if (!z) return null;
  const w = z.w < 0 ? W + z.w : z.w < 1 ? Math.round(W * z.w) : z.w; const h = z.h;
  const x = z.cx != null ? Math.round(W / 2 - w / 2 + z.cx) : z.right != null ? W - z.right - w : z.left;
  const y = z.top != null ? z.top : H - z.bottom - h;
  return { x, y, w, h };
}
/** Every zone's box on that screen. */
export const zones = (ui, kind, W, H) => Object.fromEntries(Object.entries(ui.layout[kind]).map(([k, z]) => [k, zoneBox(z, W, H)]));
/**
 * The zones under the status zone in its column, moved down by as much as the status has grown past its box (a game
 * with many chips: the night's clock, what comes next): on a phone the minimap and the next thing sat over them.
 * statusH: the status zone's real height (px).
 */
export function flowBelow(zs, statusH, gap = 6) {
  const s = zs.status; if (!s || !(statusH > s.h)) return zs;
  const under = Object.entries(zs).filter(([k, b]) => b && k !== 'status' && b.y >= s.y + s.h && b.x < s.x + s.w && b.x + b.w > s.x);
  if (!under.length) return zs;
  const d = s.y + statusH + gap - Math.min(...under.map(([, b]) => b.y));
  if (d <= 0) return zs;
  return { ...zs, ...Object.fromEntries(under.map(([k, b]) => [k, { ...b, y: b.y + d }])) };
}

// what each action is on each device, shown as chips: from the action table's buttons (actions.js, which
// input.js reads too); an action done by holding a button reads 长按; a phone's word is its button's
const on = (b, pre = '') => { const d = BUTTONS[b]; return { key: pre + d.show, pad: d.padShow ? pre + d.padShow : null, touch: d.touch ? pre + d.touch : null }; };
export const KEYS = {
  talk: { ...on('use'), touch: '黄色按钮' },
  bag: on('bag'),
  map: { key: 'M', pad: null, touch: '小地图' },
  jump: on('jump'), attack: on('attack'), guard: on('guard'), roll: on('roll'), crouch: on('crouch'), lock: on('lock'), hook: on('hook'), sprint: on('sprint'),
  swap: on('bag', '长按 '),
  wheel: on('wheel'),
  thunder: on('power'),
  slow: on('power', '长按 '),
  close: { key: 'Esc', pad: 'B', touch: '关' },
  menu: { key: 'Esc', pad: 'Start', touch: '菜单' },
};
// a key's letter as text writes it, to the action
const BY_KEY = Object.fromEntries(Object.entries(KEYS).map(([a, k]) => [k.key, a]));
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** The chip for an action on a device ('key' | 'touch' | 'pad'): one look everywhere. */
export function chip(action, device = 'key') {
  const k = KEYS[action]; if (!k) return '';
  // on a phone the F button is the yellow one: a yellow dot says "that button" without words
  if (device === 'touch' && action === 'talk') return '<kbd class="key touch talk"></kbd>';
  const label = device === 'touch' ? k.touch : device === 'pad' ? k.pad ?? k.key : k.key;
  return `<kbd class="key ${device}">${esc(label)}</kbd>`;
}
/** Text with "按 F …" in it, as the device shows it: the key becomes its chip ("按 F 打开" → [F] 打开). */
export const keyify = (text, device = 'key') => String(text ?? '').replace(/按\s*([A-Z]|Esc|Tab|空格|Ctrl|Shift)\s*/g, (m, k) => (BY_KEY[k] ? `${chip(BY_KEY[k], device)} ` : m));

// A projected key chip is anchored at bottom centre. Reserve the expanded
// status column without forcing a synchronous DOM measurement on every pan.
// If it would cover the bars, keep the action in the named prompt zone.
export function promptPoint(point, status, action) {
  if (!point || !status) return point;
  const [x,y]=point;
  const half=(52+16*action.length)/2;
  return x+half>status.x && x-half<status.x+status.w &&
    y>status.y && y-34<status.y+status.h ? null : point;
}

/** A prompt: the chip, then what it does ("[F] 说话 · 镇长"). */
export const promptHtml = (word, name, device = 'key') => `${chip('talk', device)}<span>${esc(word)}${name ? ` · ${esc(name)}` : ''}</span>`;

/**
 * The news queue: weighty news one banner at a time (an alert jumps the queue and cuts the banner on
 * screen short), light news as toasts that stack (the oldest goes when there are too many) and fade.
 * The same line again while it is up is counted (×2), not shown twice. Pure: step(dt) says what is up.
 */
export function createNotices(ui = UI) {
  const queue = []; let banner = null; let toasts = []; let n = 0;
  return {
    push(text, kind = 'toast', group) {
      if (!text) return;
      if (kind === 'toast') {
        const same = toasts.find((t) => t.text === text && t.group === group);
        if (same) { same.times++; same.age = 0; return; }
        toasts.push({ id: ++n, text, group, times: 1, age: 0 });
        if (toasts.length > ui.toasts) toasts = toasts.slice(-ui.toasts);
        return;
      }
      if (banner?.text === text && banner.group === group) { banner.times++; banner.age = 0; return; }
      if (queue.some((q) => q.text === text && q.group === group)) return;
      const b = { id: ++n, text, kind, group, times: 1, age: 0 };
      if (kind === 'alert') {
        queue.unshift(b);
        if (banner && banner.kind !== 'alert') banner.age = Math.max(banner.age, (ui.hold[banner.kind] ?? ui.hold.banner) - 0.25); // make way
      } else queue.push(b);
    },
    step(dt) {
      for (const t of toasts) t.age += dt;
      toasts = toasts.filter((t) => t.age < ui.hold.toast);
      if (banner) { banner.age += dt; if (banner.age >= (ui.hold[banner.kind] ?? ui.hold.banner)) banner = null; }
      if (!banner && queue.length) banner = queue.shift();
      return { banner, toasts };
    },
    clear(group) {
      if (group === undefined) { queue.length = 0; banner = null; toasts = []; return; }
      if (banner?.group === group) banner = null;
      for (let i = queue.length - 1; i >= 0; i--) if (queue[i].group === group) queue.splice(i, 1);
      toasts = toasts.filter(t => t.group !== group);
    },
  };
}
/** What kind of news an event is. */
export const kindOf = (ui, type) => ui.kinds[type] || 'toast';

/**
 * The status line's chips from what the game says: [{ id, text, tone? }]. tone: 'alert' | 'warn' | 'good'.
 * readouts: { gold, wanted, night: { left }, alarm, sus, weapon, power: { meter, ready } }
 */
export function statusChips(r = {}) {
  const out = [];
  if (r.gold != null) out.push({ id: 'gold', text: `◆ ${r.gold}` });
  if (r.weapon) out.push({ id: 'weapon', text: r.weapon });
  if (r.night) out.push({ id: 'night', text: `离天亮 ${Math.floor(r.night.left / 60)}:${String(Math.floor(r.night.left % 60)).padStart(2, '0')}`, tone: r.night.left < 30 ? 'warn' : null });
  if (r.alarm) out.push({ id: 'alarm', text: '警报', tone: 'alert' });
  else if (r.seen) out.push({ id: 'seen', text: '被看见了', tone: 'warn' });
  else if (r.sus > 0.35) out.push({ id: 'sus', text: '有人起疑', tone: 'warn' });
  if (r.wanted) out.push({ id: 'wanted', text: `通缉 ${'★'.repeat(r.wanted)}`, tone: 'warn' });
  if (r.power) out.push({ id: 'power', text: `大招 ${Math.floor(r.power.meter)}%`, tone: r.power.ready ? 'good' : null });
  // what a gameplay module says the player should always see (its chips(): a wave count, a thing's health…)
  for (const c of r.chips || []) if (c?.text) out.push({ id: c.id, text: c.text, tone: c.tone || null });
  return out;
}

/**
 * The mark over a guard's head (sense.js's minds): glyph '!' (sure, red), '?' (unsure: fill 0..1 is how
 * near to sure), 'z' (asleep) or '' (calm); say: its line, if it said one just now.
 */
export function markOf(m) {
  if (m.asleep) return { glyph: 'z', fill: 0, tone: 'sleep', say: '' };
  if (m.open) return { glyph: '背刺', fill: 1, tone: 'open', say: '' };
  if (m.aware) return { glyph: '!', fill: 1, tone: 'alert', say: m.say };
  if (['look', 'check', 'search'].includes(m.mind)) return { glyph: '?', fill: Math.max(0, Math.min(1, m.sus)), tone: m.mind === 'look' ? 'look' : 'sus', say: m.say };
  return { glyph: '', fill: 0, tone: '', say: m.say };
}
/** How loud the hero is on the meter: 0 (silent) to steps.length (a sprint, a landing, a blow). */
export const noiseStep = (loud, steps = UI.noise.steps) => steps.filter((s) => loud > s).length;

/** The room (a house, a tower) p stands in, or null. A room: { id, name, at, yaw (deg), w, d, h }. */
export function roomAt(rooms = [], p) {
  for (const r of rooms) {
    const yaw = (r.yaw || 0) * Math.PI / 180; const dx = p[0] - r.at[0]; const dz = p[2] - r.at[2];
    // into the house's own frame (kit.js turns a local (x, z) by yaw: x' = x cos + z sin, z' = -x sin + z cos)
    const c = Math.cos(yaw); const s = Math.sin(yaw);
    const lx = dx * c - dz * s; const lz = dx * s + dz * c;
    if (Math.abs(lx) < r.w / 2 - 0.2 && Math.abs(lz) < r.d / 2 - 0.2 && p[1] > r.at[1] - 0.5 && p[1] < r.at[1] + r.h) return r;
  }
  return null;
}

/** The title card for a change of place: { title, sub }. why: 'start' | 'night' | 'day' | 'level' | 'restart'… */
export function titleCard({ why, place, say, night, cycle, nightName = null }) {
  if (why === 'night') return { title: `第 ${(cycle || 0) + 1} 夜${nightName ? ` · ${nightName}` : ''}`, sub: say || place || '' };
  if (why === 'day') return { title: place ? `${place} · 白天` : '天亮了', sub: say || '' };
  return { title: place ? `${place}${night ? ' · 夜里' : ''}` : '', sub: say || '' };
}
