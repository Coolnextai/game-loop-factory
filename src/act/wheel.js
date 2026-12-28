// The weapon wheel (SR.4, docs/26 §3, after the exemplar game): Tab held (a gamepad's LB, the phone's 武器
// button) opens a ring in the middle of the screen and time slows (combat.js timeScaleOf: any choosing on the wheel);
// the mouse or the right stick pushed one way picks the ring's slot there, the middle is 收起 (the weapon away);
// letting go takes it up. A slot holding more than one (two blades) goes round them with the mouse wheel, or a tap
// on it again on a phone. The ring's last slot is 物品: the things in the bag to use (药), used on letting go.
//
// The slots are kinds of weapon worked out from what the weapon does (combat.js WEAPONS), never from which one it
// is: one that aims or casts is ranged, one that is thrown is 投掷, any other is 近战. A new weapon falls into its kind with
// no change here. Each weapon shows bars of its own feel data (伤害, 距离, 出手, 装弹), the exemplar's look.
//
// wheelOf(world, weapons) -> { slots: [{ id, name, entries: [entry] }], center } is the ring as things stand;
// createWheel() keeps the choosing (open, aim, cycle, close -> the choice); applyChoice does it.
import { WEAPONS as ALL } from './weapons.js';
import { itemIcon } from './loadout.js';
import { describeEffects } from './panel.js';

export const KINDS = [
  { id: 'melee', name: '近战', of: (w) => !w.aim && !w.throw && !w.cast },
  { id: 'gun', name: '远程', of: (w) => !!(w.aim || w.cast) },
  { id: 'throw', name: '投掷', of: (w) => !!w.throw },
];
export const DEAD = 0.35; // the pointer nearer the middle than this (of the ring's radius): 收起
const REACH_PX = 140; // px of mouse push that reach the ring's edge

/** The combat weapon a weapon item puts in the hand (an item that names none is a blade). */
export const weaponOf = (d) => d?.fight?.weapon || 'blade';

/** The bars of a weapon's feel, each 0..1 against the strongest of all (null: it has none, e.g. no reload). */
export function barsOf(w, weapons = ALL) {
  const first = (x) => x.combo?.[0] || {};
  const dmg = (x) => first(x).shot?.dmg ?? first(x).dmg ?? 0;
  const reach = (x) => x.aim?.lock ?? x.aim?.range ?? x.cast?.range ?? x.throw?.range ?? x.reach ?? 0;
  const quick = (x) => { const b = first(x); const t = (b.windup || 0) + (b.active || 0) + (b.recover || 0); return t ? 1 / t : 0; };
  const list = Object.values(weapons).filter((x) => x.combo);
  const top = (f) => Math.max(...list.map(f), 1e-6);
  const r = (v, m) => +Math.min(1, Math.sqrt(v / m)).toFixed(2); // a square root: a gun's 40 m does not shrink a blade to nothing
  const reloads = list.filter((x) => x.reload).map((x) => x.reload);
  return [
    { id: 'dmg', name: '伤害', v: r(dmg(w), top(dmg)) },
    { id: 'reach', name: '距离', v: r(reach(w), top(reach)) },
    { id: 'quick', name: '出手', v: r(quick(w), top(quick)) },
    { id: 'reload', name: '装弹', v: w.reload ? +Math.min(1, Math.min(...reloads) / w.reload).toFixed(2) : null },
  ];
}

/** The ring as things stand: each kind's weapons (worn first, then the bag's), the things to use; the middle. */
export function wheelOf(world, weapons = ALL) {
  const { bag, equip, items } = world;
  const worn = equip.slots.weapon;
  const ids = [...(worn ? [worn] : []), ...bag.slots.filter((x) => x.n > 0 && x.item !== worn && items.get(x.item)?.kind === 'gear' && items.get(x.item).slot === 'weapon').map((x) => x.item)];
  const entry = (id) => { const d = items.get(id); const w = weapons[weaponOf(d)] || weapons.blade; return { kind: 'weapon', item: id, name: d.name, weapon: weaponOf(d), worn: id === worn, bars: barsOf(w, weapons), w }; };
  const all = [...new Set(ids)].map(entry);
  const slots = KINDS.map((k) => ({ id: k.id, name: k.name, entries: all.filter((e) => k.of(e.w)).map(({ w, ...e }) => e) }));
  const use = bag.slots.filter((x) => x.n > 0 && items.get(x.item)?.kind === 'consumable')
    .map((x) => ({ kind: 'use', item: x.item, name: items.get(x.item).name, n: x.n, lines: describeEffects(items.get(x.item).use, items) }));
  slots.push({ id: 'items', name: '物品', entries: use });
  return { slots, center: { kind: 'away', name: '收起' } };
}

/** The slot a pointer at (x, y) picks (x right, y down; 1 = the ring's edge): -1 the middle, else the slot's index (the first at the top, then clockwise). */
export function slotAt(x, y, n) {
  if (Math.hypot(x, y) < DEAD) return -1;
  const a = (Math.atan2(x, -y) + Math.PI * 2) % (Math.PI * 2);
  return Math.round(a / (Math.PI * 2 / n)) % n;
}

/** The choosing: open, the pointer pushed (aim), the pick within a slot gone round (cycle), close -> the choice or null. */
export function createWheel() {
  let ring = null; let p = [0, 0]; let at = -1; const sub = {};
  const clamp = () => { const l = Math.hypot(p[0], p[1]); if (l > 1) p = [p[0] / l, p[1] / l]; };
  const pick = () => {
    if (!ring) return null;
    if (at < 0) return ring.center;
    const s = ring.slots[at]; if (!s.entries.length) return null;
    return s.entries[(sub[s.id] || 0) % s.entries.length];
  };
  const w = {
    get isOpen() { return !!ring; },
    /** Opens on the ring as things stand (wheelOf); the pointer starts in the middle, on the slot of the weapon in hand. */
    open(r) {
      ring = r; p = [0, 0]; at = -1;
      for (const s of r.slots) { const i = s.entries.findIndex((e) => e.worn); if (i >= 0) sub[s.id] = i; else if ((sub[s.id] || 0) >= s.entries.length) sub[s.id] = 0; }
    },
    /** The mouse moved (px; x right, y down) or the stick pushed: the pointer, and with it the slot. */
    aim(dx, dy) { if (!ring) return; p = [p[0] + dx / REACH_PX, p[1] + dy / REACH_PX]; clamp(); at = slotAt(p[0], p[1], ring.slots.length); },
    /** Points straight at slot i (a tap on it); again on the slot already picked goes round it. */
    point(i, { round = true } = {}) {
      if (!ring) return;
      if (i < 0) { at = -1; p = [0, 0]; return; }
      if (i === at) { if (round) w.cycle(1); return; }
      at = i; const a = i * (Math.PI * 2 / ring.slots.length); p = [Math.sin(a) * 0.8, -Math.cos(a) * 0.8];
    },
    /** The next (1) or the last (-1) within the slot picked. */
    cycle(dir) { if (!ring || at < 0) return; const s = ring.slots[at]; if (s.entries.length > 1) sub[s.id] = ((sub[s.id] || 0) + dir + s.entries.length) % s.entries.length; },
    /** What it shows: the ring, the slot picked (-1 the middle), each slot's pick, the thing picked. */
    readout() { return ring ? { slots: ring.slots, at, sub: { ...sub }, pick: pick(), pointer: [...p] } : null; },
    /** Closes: the thing picked (null: an empty slot, nothing to do). */
    close() { const c = pick(); ring = null; at = -1; return c; },
  };
  return w;
}

/** Does the choice: a weapon taken up (out of the bag; the one in hand goes back) and drawn, the weapon away, a thing used. A word to show. */
export function applyChoice(c, { world, hero }) {
  if (!c) return null;
  if (c.kind === 'away') { if (hero?.armed) { hero.armed = false; return '收起武器'; } return null; }
  if (c.kind === 'use') return world.bag.use(c.item) ? `用了${c.name}` : `现在用不了${c.name}`;
  if (c.kind === 'weapon') {
    if (!c.worn && !world.equip.put(c.item)) return `拿不起${c.name}`;
    if (hero) { hero.armed = true; hero.calmT = 0; }
    return c.worn ? null : `拿起${c.name}`;
  }
  return null;
}

/** The ring drawn over the game (a browser): show(readout, { coarse }) each frame; onTap(i) a slot tapped (-1 the middle, null outside); onHover(i) the mouse over one. */
export function createWheelView({ items, onTap = () => {}, onHover = () => {}, onCycle = () => {} } = {}) {
  const box = document.createElement('div'); box.className = 'hud wheel'; box.hidden = true;
  document.body.appendChild(box);
  let shown = '';
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  // a mouse not held by the page (an embedded frame) points by hovering
  box.addEventListener('mouseover', (e) => { const t = e.target.closest('[data-i]'); if (t) onHover(Number(t.dataset.i)); });
  box.addEventListener('click', (e) => { const t = e.target.closest('[data-i]'); e.stopPropagation(); onTap(t ? Number(t.dataset.i) : null); });
  // A free cursor is over the wheel, outside the canvas that handles pointer lock.
  box.addEventListener('wheel', e => {
    e.preventDefault();
    e.stopPropagation();
    if (e.deltaY) onCycle(Math.sign(e.deltaY));
  }, { passive: false });
  for (const ev of ['touchstart', 'mousedown']) box.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  return {
    el: box,
    show(r, { coarse = false, pinned = false, spare = false } = {}) {
      if (!r) { if (!box.hidden) { box.hidden = true; shown = ''; } return; }
      const n = r.slots.length; const R = 128;
      const slots = r.slots.map((s, i) => {
        const a = i * (Math.PI * 2 / n); const x = Math.sin(a) * R; const y = -Math.cos(a) * R;
        const e = s.entries.length ? s.entries[(r.sub[s.id] || 0) % s.entries.length] : null;
        const more = s.entries.length > 1 ? `<i>${(r.sub[s.id] || 0) % s.entries.length + 1}/${s.entries.length}</i>` : '';
        return `<button class="slot${i === r.at ? ' on' : ''}${e ? '' : ' empty'}${e?.worn ? ' worn' : ''}" data-i="${i}" style="transform:translate(${x.toFixed(0)}px,${y.toFixed(0)}px)" title="${esc(e?.name || s.name)}">${e && items ? itemIcon(items.get(e.item)) : ''}<small>${esc(s.name)}${e?.worn?' · 已装备':''}</small><b>${esc(e ? e.name : '空')}</b>${e?.n > 1 ? `<i>×${e.n}</i>` : more}</button>`;
      }).join('');
      const c = r.pick;
      const bars = c?.bars ? c.bars.map((b) => `<div class="bar"><span>${b.name}</span>${b.v == null ? '<em>—</em>' : `<u><s style="width:${Math.round(b.v * 100)}%"></s></u>`}</div>`).join('') : '';
      const mid = c ? `<b>${esc(c.name)}</b>${c.kind === 'use' ? `<div>${esc(c.lines.join('，'))}</div>` : ''}${c.kind === 'away' ? '<div>手里空着</div>' : ''}${bars}` : '<b>这一格是空的</b>';
      const hint = coarse || pinned
        ? '点选 · 再点换同类 · 点中央确认'+(spare ? (coarse?' · 长按背包快换':' · 长按 B 快换'):'')
        : '松开确认 · 滚轮换同类'+(spare ? ' · 长按 B 快换':'');
      const html = `<div class="ring">${slots}<button class="mid${r.at < 0 ? ' on' : ''}" data-i="-1">${mid}${pinned && c ? '<strong>'+(c.kind==='weapon'?'装备':c.kind==='use'?'使用':'收起')+'</strong>':''}</button></div><div class="hint">${hint}</div>`;
      if (html !== shown) { shown = html; box.innerHTML = html; }
      box.hidden = false;
    },
  };
}
