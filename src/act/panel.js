// The panel kit (docs/21 3.7; plan W2.8; F5): one panel at a time over the game, drawn from a spec.
// While one is open the game waits (main.js: the same rule as an altar's cards).
//   spec = { title, info?() -> a line (the purse...), sections() -> [{ title?, kind: 'grid' | 'list', cols?, cells: [cell] }],
//            detail(cell) -> { name, lines: [text], actions: [{ id, label, confirm?: text }] },
//            act(cell, id) -> a note to show (what went wrong) or nothing }
//   cell = { name, n?, sub?, empty?, ...whatever detail and act need }
// More (SR.4): tabs?() -> [{ id, name }]: pages along the top, sections(tab) gets the page's id (Q / R, LB / RB, or a
// click change it); aside?(tab) -> html: a column on the left (the bag's figure); full: the panel fills the
// screen (the shop's catalogue); a detail's bars: [{ name, v (0..1 or null), was? (0..1: what it is now), text? }]
// are drawn as bars, a was drawn as a mark and the bar green (more) or red (less) against it.
// Keys (main.js hands every key pressed while it is open): arrows / WASD and the d-pad move;
// Enter, Space, E and A do the first action, 1-3 (X, Y) the others; Escape, I, B and Back close.
// A click or a tap on a cell picks it, on the cell already picked does its first action (SC.8: one tap less
// on a phone), on an action does it. An action with confirm asks first:
// yes with Enter / A / the button, no with Escape / B.
import { OUTFITS, SLOTS as SLOTS_OF_LOOK } from './attire.js';
import { SLOTS as ALL_SLOTS } from './items.js';
import { itemIcon } from './loadout.js';
import { turnInEffects } from './quests.js';
import { describeChanges, change } from './modifiers.js';
import { COMBAT, WEAPONS } from './combat.js';
import { MOVE } from './controller.js';
import { barsOf, weaponOf } from './wheel.js';
import { createWardrobe } from './wardrobe.js';

const MOVE_KEYS = { up: ['ArrowUp', 'KeyW', 'Pad12'], down: ['ArrowDown', 'KeyS', 'Pad13'], left: ['ArrowLeft', 'KeyA', 'Pad14'], right: ['ArrowRight', 'KeyD', 'Pad15'] };
const DO_KEYS = ['Enter', 'NumpadEnter', 'Space', 'KeyE', 'Pad0'];
const CLOSE_KEYS = ['Escape', 'KeyI', 'KeyB', 'Pad1', 'Pad8', 'Tab'];
const TAB_KEYS = { KeyQ: -1, Pad4: -1, KeyR: 1, Pad5: 1 };
const NTH_KEYS = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4, Pad2: 1, Pad3: 2 };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function createPanel({ coarse = false } = {}) {
  const box = document.createElement('div'); box.className = 'hud panel'; box.hidden = true;
  document.body.appendChild(box);
  let spec = null; let cells = []; let at = 0; let asking = null; let note = ''; let onClose = null; let tab = 0;
  let layout = []; // per section: [first cell index, count, cols]
  let fresh = false; // it was put there just now
  let held = null; // a slot being looked at beside the page (spec.slotCell), while the page stays where it is
  const current = () => (held ? spec.slotCell(held, fresh) : cells[at]);

  const tabsOf = () => spec.tabs?.() || null;
  const tabId = () => { const t = tabsOf(); return t ? t[Math.min(tab, t.length - 1)]?.id : undefined; };
  const barHtml = (b) => {
    const v = b.v == null ? null : Math.round(b.v * 100); const was = b.was == null ? null : Math.round(b.was * 100);
    const tone = v == null || was == null || v === was ? '' : v > was ? ' up' : ' down';
    return `<div class="bar${tone}"><span>${esc(b.name)}</span>${v == null ? '<em>—</em>' : `<u><s style="width:${v}%"></s>${was != null ? `<q style="left:${was}%"></q>` : ''}</u>`}${b.text ? `<i>${esc(b.text)}</i>` : ''}</div>`;
  };
  function draw(select) {
    if (select?.look) { held = spec.slotCell ? select.look : null; fresh = !!select.fresh; }
    if (select?.tab) {
      const i = tabsOf()?.findIndex(t => t.id === select.tab);
      if (i >= 0) tab = i;
    }
    const secs = spec.sections(tabId());
    if (spec.exchange && select?.source) {
      // Inserting a stack on the left shifts every cell on the right. Keep
      // selecting the source stack, or its neighbour in that same column.
      const side=select.source.left ? 0 : 1;
      const records=secs[side].cells;
      const row=records.findIndex(c=>c.d===select.source.d);
      at=(side ? secs[0].cells.length : 0)+(row<0 ? Math.min(records.length-1,select.row) : row);
    } else if (select) {
      const i = secs.flatMap(s => s.cells).findIndex(c => select.slot ? c.slot === select.slot : c.item === select.item);
      if (i >= 0) at = i;
    }
    // The last stack can disappear on use, sale or equip.
    at = Math.max(0, Math.min(at, secs.reduce((n, s) => n + s.cells.length, 0) - 1));
    cells = []; layout = [];
    const parts = secs.map((s) => {
      const from = cells.length; cells.push(...s.cells);
      const cols = s.kind === 'grid' ? (s.cols || 5) : 1;
      layout.push([from, s.cells.length, cols]);
      const cs = s.cells.map((c, j) => `<button class="cell${c.empty ? ' empty' : ''}${c.look ? ' look' : ''}${c.shown ? ' shown' : ''}${c.tint ? ' graded' : ''}${from + j === at && !held ? ' on' : ''}" data-c="${from + j}"${c.look ? ` aria-pressed="${!!c.shown}"` : ''}${c.tint ? ` style="--grade:${c.tint}"` : ''}>${spec.icon?.(c) || ''}<b>${esc(c.name)}</b>${c.n > 1 ? `<i>×${c.n}</i>` : ''}${c.better ? '<em class="better" title="换上更强">▲</em>' : ''}${c.sub ? `<span>${esc(c.sub)}</span>` : ''}</button>`).join('');
      const space = Math.max(0, Math.min(24, s.capacity || 0) - s.cells.length);
      const free = '<div class="unused" aria-hidden="true"></div>'.repeat(space);
      return `${s.title ? `<div class="sec">${esc(s.title)}</div>` : ''}<div class="${s.kind}" style="--cols:${cols}">${cs}${free}</div>`;
    });
    const seen = current(), d = seen ? spec.detail(seen) : null;
    const acts = d?.actions || [];
    const keyOf = (i) => (coarse ? '' : `<kbd>${i === 0 ? 'E' : i + 1}</kbd>`);
    const detail = asking
      ? `<div class="ask">${esc(asking.text)}<div class="acts"><button data-yes="1">${coarse ? '' : '<kbd>E</kbd>'}是</button><button data-no="1">${coarse ? '' : '<kbd>Esc</kbd>'}否</button></div></div>`
      : d ? `${spec.showcase?.(seen) || ''}<b>${esc(d.name)}</b>${d.bars?.length ? `<div class="bars">${d.bars.map(barHtml).join('')}</div>` : ''}${d.lines.filter(Boolean).map((l) => `<div>${esc(l)}</div>`).join('')}<div class="acts">${acts.map((a, i) => `<button data-a="${i}">${keyOf(i)}${esc(a.label)}</button>`).join('')}</div>` : '';
    const tabs = tabsOf();
    const tabBar = tabs ? `<div class="tabs">${coarse ? '' : '<kbd>Q</kbd>'}${tabs.map((t, i) => `<button class="tab${t.id === tabId() ? ' on' : ''}" data-t="${i}">${esc(t.name)}${t.n ? `<i>${t.n}</i>` : ''}</button>`).join('')}${coarse ? '' : '<kbd>R</kbd>'}</div>` : '';
    const aside = spec.aside?.(tabId(), seen) || '';
    const trail=spec.progress ? '<div class="milestones">'+Array.from({length:spec.progress[1]},(_,i)=>
      '<i class="'+(i<spec.progress[0]?'lit':'')+'"></i>').join('')+'</div>' : '';
    const collect = spec.exchange && spec.available() ? '<button data-all="1">'+(coarse?'':'<kbd>F</kbd>')+'全部拿取</button>' : '';
    const offsets=[...(box.querySelectorAll?.('.cells,.cells .list,.tabs') || [])].map(o=>[o.scrollTop,o.scrollLeft]);
    const remembered = box.contains?.(document.activeElement) && document.activeElement?.dataset;
    box.className = `hud panel${spec.exchange ? ' exchange' : ''}${spec.full ? ' full' : ''}${spec.loadout ? ' loadout' : ''}${spec.fitting ? ' fitting' : ''}${spec.dawn ? ' dawn' : ''}${spec.supplies ? ' supplies' : ''}`;
    box.innerHTML = `<div class="top"><b>${esc(spec.title)}</b><span>${esc(spec.info?.() || '')}</span>${collect}<button class="x" data-x="1">${coarse ? '' : '<kbd>B</kbd>'}${esc(spec.closeText || '关闭')}</button></div>${tabBar}
      <div class="body">${aside ? `<div class="aside">${aside}</div>` : ''}<div class="cells">${parts.join('')}</div><div class="detail">${trail}${detail}${note ? `<div class="note">${esc(note)}</div>` : ''}</div></div>`;
    if (spec.portrait) spec.portrait(box.querySelector('.pack-portrait'), cells[at]);
    spec.mounted?.(box, seen);
    const stack = box.querySelector?.('.cells');
    box.querySelectorAll?.('.cells,.cells .list,.tabs').forEach((o,i)=>{
      if(offsets[i]) [o.scrollTop,o.scrollLeft]=offsets[i];
    });
    if(stack && (spec.exchange || stack.scrollHeight>stack.clientHeight))
      stack.querySelector('.on')?.scrollIntoView?.({block:'nearest',inline:'nearest'});
    const activeTab=box.querySelector?.('.tab.on');
    activeTab?.scrollIntoView?.({block:'nearest',inline:'nearest'});
    if(remembered) {
      // Never transfer focus from a confirmation to an unrelated action.
      const target=asking ? box.querySelector('[data-no]') : remembered.t!=null ? activeTab
        : remembered.a!=null ? box.querySelector('[data-a="'+remembered.a+'"]') : stack?.querySelector('.on');
      target?.focus?.({preventScroll:true});
    }
  }
  function takeAll() {
    if (!spec?.exchange || !spec.available()) return;
    note=spec.collect(); at=0; draw();
  }
  function doAction(i) {
    const c = current(); const a = c && spec.detail(c)?.actions?.[i];
    if (!a) return;
    if (a.confirm) { asking = { text: a.confirm, run: () => spec.act(c, a.id) }; draw(); return; }
    note = spec.act(c, a.id) || '';
    draw(spec.exchange ? {source:c,row:at-layout[c.left ? 0 : 1][0]} : a.select);
  }
  function answer(yes) { const run = asking?.run; asking = null; note = yes && run ? run() || '' : ''; draw(); }
  function move(dir) {
    if (held) { held = null; note = ''; draw(); return; }
    const sec = layout.findIndex(([from, n]) => at >= from && at < from + n);
    if (sec < 0) return;
    const [from, n, cols] = layout[sec];
    if (spec.exchange && (dir==='left' || dir==='right')) {
      const [start,count]=layout[dir==='left'?0:1];
      at=start+Math.min(at-from,count-1);
      note='';draw();return;
    }
    if (dir === 'left') at = Math.max(0, at - 1);
    if (dir === 'right') at = Math.min(cells.length - 1, at + 1);
    if (dir === 'up') at = at - cols >= from ? at - cols : sec > 0 ? layout[sec - 1][0] + Math.min(at - from, layout[sec - 1][1] - 1) : at;
    if (dir === 'down') at = at + cols < from + n ? at + cols : sec < layout.length - 1 ? layout[sec + 1][0] + Math.min((at - from) % cols, layout[sec + 1][1] - 1) : at;
    note = ''; draw();
  }
  box.addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    e.stopPropagation();
    if (t.dataset.all) takeAll();
    else if (t.dataset.turn && spec.turn) { spec.turn(); draw(); }
    else if (t.dataset.x) panel.close();
    else if (t.dataset.slot && !asking) { note = ''; draw({ look: t.dataset.slot }); }
    else if (t.dataset.stat) { spec.tapStat?.(t.dataset.stat); draw(); }
    else if (t.dataset.t !== undefined) panel.toTab(Number(t.dataset.t));
    else if (t.dataset.yes) answer(true);
    else if (t.dataset.no) answer(false);
    else if (t.dataset.a !== undefined) doAction(Number(t.dataset.a));
    else if (t.dataset.c !== undefined) panel.tap(Number(t.dataset.c));
  });
  for (const ev of ['touchstart', 'mousedown', 'wheel']) box.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });

  const panel = {
    el: box,
    isOpen: () => !!spec,
    /** Opens a panel (closing the one open); onClose runs when it is closed. */
    open(s, { onClose: done = null } = {}) {
      spec = s; asking = null; note = ''; onClose = done; box.hidden = false; tab = 0; held = null;
      const all = s.sections(tabId()).flatMap((x) => x.cells); const first = all.findIndex((c) => !c.empty); // the focus starts on the first thing there is
      at = Math.max(0, first); draw();
    },
    /** To page i of the tabs (the focus to its first thing). */
    toTab(i) {
      const t = tabsOf(); if (!spec || !t || asking) return;
      tab = (i + t.length) % t.length; note = ''; held = null;
      const all = spec.sections(tabId()).flatMap((x) => x.cells); at = Math.max(0, all.findIndex((c) => !c.empty)); draw();
    },
    close() { if (!spec) return; spec = null; asking = null; box.hidden = true; box.innerHTML = ''; const f = onClose; onClose = null; f?.(); },
    /** Draws it again (what it shows changed). */
    refresh() { if (spec) draw(); },
    /** One key pressed (a key's code, or Pad<n> for a gamepad button): what the open panel does with it. */
    key(k) {
      if (!spec) return;
      if (asking) { if (DO_KEYS.includes(k) || k === 'KeyY') answer(true); else if (CLOSE_KEYS.includes(k) || k === 'KeyN') answer(false); return; }
      if (spec.exchange && k==='KeyF') { takeAll(); return; }
      if (k in TAB_KEYS && tabsOf()) { panel.toTab(tab + TAB_KEYS[k]); return; }
      for (const [dir, ks] of Object.entries(MOVE_KEYS)) if (ks.includes(k)) { move(dir); return; }
      if (DO_KEYS.includes(k)) doAction(0);
      else if (k in NTH_KEYS) doAction(NTH_KEYS[k]);
      else if (CLOSE_KEYS.includes(k)) panel.close();
    },
    /** A tap or click on cell i (as the page does): picks it, or on the one picked does its first action. */
    tap(i) { if (!spec || asking) return; if (cells[i]?.look) { at = i; held = null; note = ''; doAction(0); if (spec && !cells[i]?.shown) draw(); } else if (i === at && !held && !spec.fitting && !spec.exchange) doAction(0); else { at = i; held = null; note = ''; draw(); } },
    /** What it shows, for scripts and tests: the focused cell, the detail's actions, a question, the note. */
    readout() {
      if (!spec) return null;
      const c = current(); const d = c ? spec.detail(c) : null;
      return { title: spec.title, tab: tabId() ?? null, tabs: (tabsOf() || []).map((t) => t.name), at, cell: c?.name ?? null, actions: (d?.actions || []).map((a) => a.label), bars: d?.bars || null, asking: asking?.text ?? null, note };
    },
  };
  return panel;
}

const SLOT_NAMES = { weapon: '武器', off: '盾', body: '身上', charm: '饰品' };
const KIND_NAMES = { material: '材料', consumable: '消耗品', gear: '装备', quest: '任务物品', relic: '遗物' };

/** What effects do, in words (a consumable's use). */
export function describeEffects(list = [], items = new Map()) {
  const nm = (id) => items.get(id)?.name || id;
  return list.map((e) => (e.heal ? `回血 ${e.heal}` : e.earn ? `得到 ${e.earn} 金` : e.pay ? `花 ${e.pay} 金` : e.give ? `得到${nm(e.give)}${(e.n || 1) > 1 ? ` ×${e.n}` : ''}`
    : e.take ? `交出${nm(e.take)}${(e.n || 1) > 1 ? ` ×${e.n}` : ''}` : e.say ? e.say : e.blast ? '扔出去，几秒后炸开：近的炸伤炸晕，墙炸得开，守卫听得见' : null)).filter(Boolean);
}

// what an item is, in lines: its kind, what it changes or does, its text (worth: the price line or none)
// a set (items.js): what wearing the whole of it adds, and whether it is worn whole now (on: the sets worn)
const setLine = (d, on) => d.set && `${d.set.name}：穿齐 ${d.set.n} 件，${describeChanges(d.set).join('，')}${on?.includes(d.set.id) ? '（已穿齐）' : ''}`;
const itemLines = (d, items, worth = d.value ? `价值 ${d.value} 金` : null, on = null) => [
  KIND_NAMES[d.kind] + (d.slot ? ` · ${SLOT_NAMES[d.slot]}` : ''),
  ...describeChanges(d), ...describeEffects(d.use, items), setLine(d, on), d.text, worth,
].filter(Boolean);

// Two live inventories in the same paused panel. Selection alone never
// transfers anything. A full stack that cannot fit stays in its own chest.
export function chestPanel(world,chest,receipt) {
  const {bag,items,state}=world;
  const cell=(d,left)=>({
    left, d, item:d.item, n:d.n || 1,
    name:d.gold!=null ? d.gold+' 金' : items.get(d.item)?.name || d.item,
    sub:d.stored ? '已寄存' : ''
  });
  const section=(rows,title,left)=>({kind:'list',title,cells:rows.length ? rows.map(d=>cell(d,left)) :
    [{empty:true,name:left?'已取空':'背包为空',left}]});
  const take=(d,n)=>{
    const got=chest.take(d,n);
    if(got && !got.stored && chest.once) receipt?.(chest.id,[got],chest.stock());
    return got;
  };
  return {
    title:chest.name, exchange:true,
    info:()=>state.wallet.gold+' 金',
    available:()=>!!chest.list().length,
    icon:c=>c.empty ? '' : c.d.gold!=null ? '<i class="coin" aria-hidden="true">金</i>' : itemIcon(items.get(c.item)),
    sections:()=>[section(chest.list(),'箱中物品',true), section(bag.slots,'我的背包　'+bag.slots.length+' / '+bag.size,false)],
    detail(c) {
      const d=items.get(c.item);
      const lines=c.empty ? [] : d ? itemLines(d,items).slice(0,3) : ['放入钱袋'];
      const actions=[];
      if(!c.left && d?.kind==='quest') lines.push('任务物品须随身携带');
      else if(!c.empty) {
        const verb=c.left?'拿取':'存入';
        actions.push({id:'stack',label:verb+(c.n>1?' ×'+c.n:'')});
        if(c.n>1) actions.push({id:'one',label:verb+' 1 个'});
      }
      lines.push(chest.once ? '剩余奖品保留在这里' : chest.keepsDeposits
        ? '每日补给 · 寄存物品回营后保留' : '本局有效 · 寄存物品与补给分开存放');
      return {name:c.name,lines,actions};
    },
    act(c,id) {
      const n=id==='one'?1:c.n;
      if(c.left ? !take(c.d,n) : !chest.put(c.item,n)) return c.left ? '背包空间不足，物品留在箱内' : '无法存入';
      return (c.left?'已拿取 ':'已存入 ')+c.name+(n>1?' ×'+n:'');
    },
    collect() {
      for(const d of chest.list()) {
        let n=d.n || 1;
        if(d.item) {
          const stack=bag.def(d.item).stack || 1;
          const room=bag.free()*stack + bag.slots.reduce((n,s)=>n+(s.item===d.item?stack-s.n:0),0);
          n=Math.min(n,room);
        }
        if(n) take(d,n);
      }
      return chest.list().length ? '背包已满，余下物品留在箱内' : '已取出全部物品';
    }
  };
}

/**
 * The bag (A4, A7; SC.8; redone SR.4 after the exemplar game, docs/26 §4): pages along the top. 身上 first: the
 * figure on the left, the slots worn on the right, each with its bars; then one page per class of thing in the bag
 * (BAG_CLASSES: by what a thing is, never which one: kind, slot, and used, whether something in the game uses it
 * up, worked out from the game's levels: sources.js usedOf). A piece of gear picked shows its bars against what is
 * worn there now: green where it is more, red where less. A tap on the cell already picked does its first action.
 * world: world.js; used: the ids something uses (a lockpick, powder).
 */
export const BAG_CLASSES = [
  { id: 'weapons', name: '武器', match: { kind: 'gear', slot: ['weapon', 'off'] } },
  { id: 'clothes', name: '衣服', match: { kind: 'gear' } },
  { id: 'potions', name: '药', match: { kind: 'consumable' } },
  { id: 'tools', name: '工具', match: { kind: 'material', used: true } },
  { id: 'goods', name: '货物', match: { kind: 'material' } },
  { id: 'relics', name: '遗物', match: { kind: 'relic' } },
  { id: 'quest', name: '任务物', match: { kind: 'quest' } },
];
export const bagClassOf = (d, used = new Set(), classes = BAG_CLASSES) => {
  const has = { ...d, used: used.has(d?.id) };
  return classes.find((c) => Object.entries(c.match).every(([k, v]) => (Array.isArray(v) ? v.includes(has[k]) : has[k] === v))) || null;
};

// what a piece of gear changes, as bars against the hero as it starts (a weapon: its feel, wheel.js barsOf)
const STATS = { hpMax: ['生命', COMBAT.hp], staminaMax: ['体力', COMBAT.stamina], dmgMul: ['伤害', 1], run: ['跑速', MOVE.run] };
const statOf = (d, k) => { const op = d?.fight?.[k] ?? d?.move?.[k]; return op == null ? STATS[k][1] : change(STATS[k][1], op); };
const fmt = (k, v) => (k === 'dmgMul' ? `×${+v.toFixed(2)}` : k === 'run' ? `${+v.toFixed(1)}` : `${Math.round(v)}`);
/** The bars of gear d against now (the gear worn in its slot, or null: nothing; left out: d alone), for the detail: [{ name, v, was?, text }]. */
export function gearBars(d, now, current, preview) {
  if (d.slot === 'weapon') {
    // the item's own damage change counts on its weapon's (barsOf is a square root of the damage: so is this)
    const of = (x) => barsOf(x ? WEAPONS[weaponOf(x)] || WEAPONS.blade : WEAPONS.fists).map((bar) => (bar.id === 'dmg' ? { ...bar, v: +Math.min(1, bar.v * Math.sqrt(statOf(x, 'dmgMul'))).toFixed(2) } : bar));
    const mine = of(d);
    const was = now === undefined ? null : of(now);
    return mine.map((b, i) => ({ name: b.name, v: b.v, ...(was ? { was: was[i].v } : {}) }));
  }
  const before = (k) => (k === 'run' ? current?.ch?.T?.run : current?.[k]) ?? statOf(now, k);
  const after = (k) => preview?.fight?.[k] ?? preview?.move?.[k] ?? statOf(d, k);
  const keys = Object.keys(STATS).filter((k) => d?.fight?.[k] != null || d?.move?.[k] != null ||
    now?.fight?.[k] != null || now?.move?.[k] != null || (preview && after(k) !== before(k)));
  return keys.map((k) => {
    const alone = now === undefined; const v = after(k); const w = before(k);
    const top = Math.max(STATS[k][1] * 2, v, w);
    const diff = v - w; const say = alone || !diff ? fmt(k, v) : `${fmt(k, v)}（${diff > 0 ? '+' : ''}${k === 'dmgMul' ? +diff.toFixed(2) : k === 'run' ? +diff.toFixed(1) : Math.round(diff)}）`;
    return { name: STATS[k][0], v: +Math.min(1, v / top).toFixed(2), ...(alone ? {} : { was: +Math.min(1, w / top).toFixed(2) }), text: say };
  });
}

// the figure on 身上: a plain white figure, what is worn named by where it is worn
const figure = (names) => `<svg viewBox="0 0 120 210" class="fig"><circle cx="60" cy="24" r="14"/><rect x="40" y="42" width="40" height="66" rx="9"/><rect x="24" y="46" width="13" height="58" rx="6"/><rect x="83" y="46" width="13" height="58" rx="6"/><rect x="42" y="110" width="15" height="80" rx="7"/><rect x="63" y="110" width="15" height="80" rx="7"/>
  <line x1="89" y1="104" x2="104" y2="128"/><line x1="60" y1="74" x2="104" y2="76"/><line x1="60" y1="40" x2="104" y2="24"/></svg>
  <div class="tags"><span style="top:4%">${esc(names.charm || '饰品：空')}</span><span style="top:30%">${esc(names.body || '身上：空')}</span><span style="top:56%">${esc(names.weapon || '武器：空手')}</span></div>`;

export function bagPanel(world, { used = new Set(), classes = BAG_CLASSES, hero = null, portrait = null, progress = null, ...stage } = {}) {
  const { bag, equip, items } = world;
  // a game with no shield has no place for one
  const SLOTS = ALL_SLOTS.filter((s) => s !== 'off' || [...items.values()].some((d) => d.slot === 'off'));
  const pages = hero && classes === BAG_CLASSES ? classes.flatMap(c => {
    if (c.id === 'clothes') return [{ id: 'charms', name: '饰品', match: { kind: 'gear', slot: 'charm' } }, c];
    return [c.id === 'potions' ? { ...c, name: '消耗品' } : c];
  }) : classes;
  // What the smith did to it (forge.js).
  const lines = (d) => { const m = equip.forged?.(d), out = itemLines(d, items, undefined, equip.sets?.());
    if (room && d.kind === 'gear') return [describeChanges(d).filter((x) => !/转/.test(x)).join('，').replace(/^武器 /, ''), m && `${m.name}　${describeChanges(m).join('，')}`,
      ...(stage.grade?.(d)?.words || []).map((w) => `「${w.name}」${w.about}`), setLine(d, equip.sets?.()), d.text, d.value ? `价值 ${d.value} 金` : null].filter(Boolean);
    if (m) out.splice(1, 0, `锻到${m.name}：${describeChanges(m).join('，')}`);
    return out; };
  const gist = (d) => describeChanges(d).slice(0, 2).join(' ') || describeEffects(d.use, items)[0] || '';
  const fits = (slot) => bag.slots.filter((x) => { const d = items.get(x.item); return d?.kind === 'gear' && d.slot === slot; }).map((x) => x.item);
  const classOf = (id) => bagClassOf(items.get(id), used, pages);
  const MAX = 4; // actions a panel shows (keys E, 2, 3, 4)
  const worn = (slot) => (equip.slots[slot] ? items.get(equip.slots[slot]) : null);
  // The sets earned by playing (quests.js auto): each with its pieces, what each asks, and how far that is.
  const kits = [];
  if (hero) for (const q of world.quests?.defs?.values() || []) if (q.auto && q.set) {
    const d = items.get(q.reward[0].give); let k = kits.find((x) => x.set.id === q.set);
    if (!k) kits.push(k = { set: d.set, pieces: [] });
    k.pieces.push({ d, q });
  }
  const has = (p) => bag.count(p.d.id) > 0 || equip.slots[p.d.slot] === p.d.id;
  const left = (p) => (world.quests.stateOf(p.q.id) === 'done' ? '（已卖或丢了）' : Math.min(world.state.quests[p.q.id]?.counts?.[p.q.goal.count] || 0, p.q.goal.n) + '/' + p.q.goal.n);
  // The chains (chains.js), lit with the points of a level: a page of their own.
  const moves = () => stage.chains?.() || null;
  // The map of the weapon in hand: a rung a press, its finisher beside it; under them, what the first press is otherwise.
  const ladder = (c) => {
    const m = moves(); if (!m?.ladder?.length) return '';
    const cls = (x) => (x.chain && x.chain === c?.chain ? ' at' : '') + (x.lit ? '' : ' off');
    return `<div class="moves"><small>${esc(m.weapon)}　${m.turns ? '点攻击是轻招，砍到第几下按格挡键（右键）就变成那一招' : '点是轻招，最后一下按住再松手是收招'}</small>
      ${m.ladder.map((x, i) => `<p><i>${i + 1}</i><b>点<span>${esc(x.tap)}</span></b><q></q><b class="end${cls(x)}">${m.turns ? '变招' : '按住'}<span>${esc(x.lit ? x.hold : m.ladder[0].hold)}</span></b></p>`).join('')}
      <small>当时在做什么，这一下就换个样子，照样算一下</small><div>${m.openers.map((x) => `<b class="${cls(x).trim()}">${esc(x.when)}<span>${esc(x.lit ? x.name : '未点亮')}</span></b>`).join('')}</div></div>`;
  };
  // The hero on a stage, what is worn in frames round them, and what it all comes to (wardrobe.js).
  const room = hero && world.modifiers ? createWardrobe({ world, hero, slots: SLOTS, names: SLOT_NAMES, esc, portrait, progress, ...stage }) : null;
  const slotCell = (slot, fresh = false) => {
    const id = equip.slots[slot], n = fits(slot).length;
    return id ? { name: items.get(id).name, sub: [SLOT_NAMES[slot], gist(items.get(id))].filter(Boolean).join(' · '), slot, item: id, worn: true, ...(fresh === true && { fresh }), ...(room && { tint: room.tint(items.get(id)) }) }
      : { name: '空', sub: SLOT_NAMES[slot] + (n ? ` · 背包里有 ${n} 件能穿` : ''), slot, empty: true };
  };
  // The clothes, apart from what is worn for its numbers (attire.js): the whole sets, then each slot.
  const lookRows = () => {
    const picked = stage.attire.picked() || {}, slots = SLOTS_OF_LOOK.map(([k]) => k);
    const row = (slot, title) => ({ title, kind: 'grid', cols: 3, cells: [null, ...OUTFITS.map((o) => o.id)].map((id) => {
      const o = OUTFITS.find((x) => x.id === id);
      return { name: !o ? '跟着装备' : slot === 'all' ? o.name : o[slot], look: { slot, id }, shown: (slot === 'all' ? slots : [slot]).every((k) => (picked[k] || null) === id) };
    }) });
    return [row('all', '整套'), ...SLOTS_OF_LOOK.map(([k, name]) => row(k, name))];
  };
  const drawn = (d) => (room && d?.kind === 'gear' ? room.icon(d) : itemIcon(d));
  return {
    title: '背包', loadout: !!hero, showcase: room?.showcase, mounted: room?.mounted, tapStat: room?.tapStat, slotCell,
    icon: hero ? (c) => c.chain || c.look ? '' : c.kit ? drawn(c.kit.pieces[0].d) : c.item || c.slot ? drawn(items.get(c.item) || c) : '' : null,
    info: () => `钱 ${world.state.wallet.gold}　背包 ${bag.slots.length}/${bag.size} 格`,
    tabs: () => [...(hero ? [{ id:'all', name:'全部' }] : []), { id: 'worn', name: hero ? '穿戴' : '身上' }, ...(kits.length ? [{ id: 'sets', name: '套装' }] : []), ...(stage.attire ? [{ id: 'looks', name: '外观' }] : []), ...(moves() ? [{ id: 'chains', name: '连招', n: moves().points }] : []), ...pages.map((c) => ({ id: c.id, name: c.name, n: bag.slots.filter((x) => classOf(x.item)?.id === c.id).length })).filter((t) => t.n)],
    aside: (tab, c) => tab === 'chains' && ladder(c) || (room ? room.aside(tab, c) : (tab === 'worn' ? figure(Object.fromEntries(SLOTS.map((sl) => [sl, worn(sl) ? `${SLOT_NAMES[sl]}：${worn(sl).name}` : null]))) : '')),
    sections: (tab) => {
      if (tab === 'looks') return lookRows();
      if (tab === 'chains') { const m = moves(); return [{ title: m.all ? '一开始就全会，靠练熟' : m.points ? `有 ${m.points} 点招式点，升一级得一点` : '升一级得一点招式点', kind: 'list', cells: m.list.map((x) => ({ chain: x.id, item: 'chain:' + x.id, name: x.name, sub: x.how.join(' → '), ...(x.lit ? { worn: true, slot: 'chain', tint: '#f3c65c' } : {}) })) }]; }
      if (tab === 'sets') return [{ title: '做到就到手，穿齐两件有加成', kind: 'list', cells: kits.map((k) => {
        const mine = k.pieces.filter(has), next = k.pieces.find((p) => !has(p));
        return { kit: k, name: k.set.name, sub: equip.sets?.().includes(k.set.id) ? '已穿齐' : mine.length + '/' + k.pieces.length + (next ? ' · ' + next.q.text + ' ' + left(next) : ' · 可以穿了') };
      }) }];
      if (tab === 'worn') {
        return [{ title: '穿戴', kind: 'list', cells: SLOTS.map((s) => slotCell(s)) }];
      }
      const cells = bag.slots.filter((x) => tab === 'all' || classOf(x.item)?.id === tab).map((x) => {
        const d = items.get(x.item);
        return { name: d.name, n: x.n, item: x.item, ...(room && d.kind === 'gear' && { tint: room.tint(d), better: room.gain(d) > 0 }), sub: d.kind === 'gear' ? SLOT_NAMES[d.slot] : d.kind === 'consumable' ? gist(d) : '' };
      });
      return [{ kind: 'grid', cols: 4, capacity: tab === 'all' ? bag.size : 0, cells: cells.length ? cells : [{ name: '这一类没有东西', empty: true }] }];
    },
    detail(c) {
      if (c.look) {
        const o = OUTFITS.find((x) => x.id === c.look.id), whole = c.look.slot === 'all';
        return { name: o ? whole ? o.name + '这一身' : o[c.look.slot] : '跟着装备', lines: [o ? whole ? o.about : `${o.name}这一身的` : '身上的衣服是哪一套，就显示哪一套', '只换样子，数值不变'],
          actions: c.shown ? [] : [{ id: 'look', label: '换上' }] };
      }
      if (c.chain) {
        const m = moves(), x = m.list.find((q) => q.id === c.chain);
        return { name: x.name, lines: [x.how.join(' → '), x.about, x.own ? `手上的${m.weapon}：${x.own}` : `手上的${m.weapon}用不了这招`, x.lit ? (m.all ? '' : '已点亮，一直会') : m.points ? '' : '还没有招式点，升一级得一点'],
          actions: x.lit || !m.points ? [] : [{ id: 'light', label: '点亮（1 点）', select: { item: 'chain:' + x.id } }] };
      }
      if (c.kit) {
        const own = c.kit.pieces.filter(has), on = equip.sets?.().includes(c.kit.set.id);
        return { name: c.kit.set.name, lines: ['穿齐：' + describeChanges(c.kit.set).join('，') + (on ? '（已穿齐）' : ''),
          ...c.kit.pieces.map((p) => p.d.name + (has(p) ? ' · 已有' : ' · ' + p.q.text + ' ' + left(p)) + '　' + describeChanges(p.d).join('，'))],
        actions: own.length && !on ? [{ id: 'kit', label: own.length > 1 ? '穿上整套' : '穿上' + own[0].d.name }] : [] };
      }
      if (c.slot && !c.worn) {
        const can = fits(c.slot);
        return { name: `${SLOT_NAMES[c.slot]}：空`, lines: [can.length ? '' : '背包里没有能穿在这里的'], actions: can.slice(0, MAX).map((id) => ({ id: `wear:${id}`, label: `穿上${items.get(id).name}` })) };
      }
      if (c.empty) return null;
      const d = items.get(c.item);
      if (c.worn) {
        const swap = (c.fresh ? [] : [...new Set(fits(c.slot))]).slice(0, MAX - 1).map((id) => ({ id: `wear:${id}`, label: `换上${items.get(id).name}` }));
        const total = hero && { fight: hero, move: hero.ch?.T };
        return { name: d.name, bars: gearBars(d, undefined, hero, total).filter((b) => !room || b.v != null), lines: lines(d), actions: [...swap, { id: 'off', label: '脱下' }] };
      }
      const acts = [];
      let bars = null;
      if (d.kind === 'gear') {
        const old = worn(d.slot);
        // what was just put on is what is looked at next, the page left where it was
        const select = room ? { look: d.slot, fresh: true } : hero && (old ? { item: old.id } : { tab: 'worn', slot: d.slot });
        acts.push({ id: 'wear', label: old ? room ? '换上' : `换上（换下${old.name}）` : '穿上', ...(select ? { select } : {}) });
        bars = gearBars(d, old, hero, hero && equip.preview?.(d));
        if (room) bars = bars.filter((b) => b.v != null);
      }
      if (d.kind === 'consumable') {
        const full = hero && hero.hp >= hero.hpMax && d.use?.length && d.use.every(e => e.heal > 0);
        acts.push({ id: 'use', label: hero ? '使用' : '用', ...(full ? { confirm: `生命已满，无法再回血。仍要用掉一份${d.name}吗？` } : {}) });
      }
      if (d.kind !== 'quest' && d.kind !== 'relic') acts.push({ id: 'drop', label: '扔', confirm: `扔掉${d.name}${c.n > 1 ? ` ×${c.n}` : ''}？会扔在脚边，走开再回来能捡起` });
      const vs = d.kind === 'gear' && worn(d.slot) ? (hero ? null : `比身上的${worn(d.slot).name}：绿的是强了，红的是弱了`) : null;
      return { name: d.name, bars, lines: d.kind === 'quest' ? [...lines(d), '任务要用，扔不掉'] : [...lines(d), vs], actions: acts };
    },
    act(c, id) {
      if (id === 'look') { stage.attire.pick(c.look.slot, c.look.id); return ''; }
      if (id === 'light') { const why = stage.light(c.chain); if (!why) stage.sound?.('levelup'); return why || `会了「${moves().list.find((x) => x.id === c.chain).name}」`; }
      if (id === 'kit') return c.kit.pieces.filter(has).every((p) => equip.slots[p.d.slot] === p.d.id || equip.put(p.d.id)) ? '已穿上' + c.kit.set.name : '背包满了，换不下来';
      if (id.startsWith('wear:')) {
        const it = id.slice(5), name = items.get(it)?.name || it;
        return equip.put(it) ? (hero ? `已换上${name}` : '') : `穿不上${name}`;
      }
      const d = items.get(c.item);
      if (id === 'off') return equip.off(c.slot) ? (hero ? `${d.name}已放回背包` : '') : '背包满了，脱不下来';
      if (id === 'wear') {
        const old = worn(d.slot);
        return equip.put(c.item) ? (hero ? `已穿上${d.name}${old ? '，' + old.name + '放回背包' : ''}` : '') : `穿不上${d.name}`;
      }
      if (id === 'use') return bag.use(c.item) ? (hero ? `已使用${d.name}，还剩 ${bag.count(c.item)}` : '') : `现在用不了${d.name}`;
      if (id === 'drop') return bag.drop(c.item, c.n) ? '' : `扔不掉${d.name}`;
      return '';
    },
  };
}

/**
 * A merchant's shop panel (A3, A10): what it sells, with the price and how many are left; the bag's
 * things, with what it pays; buy one, sell one. shop: shop.js. What cannot be done says why
 * (not enough gold, the bag full, sold out, a quest item).
 */
export function shopPanel(world, shop, mode = null, { used = new Set(), classes = BAG_CLASSES, preview = null, supplies = false } = {}) {
  const { bag, items, equip } = world;
  // mode (SR.3, after the exemplar game): 'buy' the catalogue alone, 'sell' the bag alone; none: both. The catalogue
  // (SR.4) fills the screen, a page per class of thing (as the bag's), a list on the left, the one picked on the right
  const classOf = (id) => bagClassOf(items.get(id), used, classes)?.id || 'other';
  const pages = (ids) => classes.map((c) => ({ id: c.id, name: c.name, n: ids.filter((id) => classOf(id) === c.id).length })).filter((t) => t.n);
  const paged = mode === 'buy' || mode === 'sell';
  const fitting = !!preview && mode !== 'sell';
  let back = false;
  const selected = c => c?.item && items.get(c.item);
  const wearing = d => d?.kind === 'gear' && equip.slots[d.slot] === d.id;
  return {
    fitting,
    supplies: supplies && !fitting,
    icon: fitting || supplies ? c => selected(c) ? itemIcon(selected(c)) : '' : null,
    aside: fitting ? (_, c) => {
      const d = selected(c);
      const title = d?.kind !== 'gear' ? '当前穿戴' : (wearing(d) ? '已穿戴' : '试穿') + ' · ' + d.name;
      return `<b>${esc(title)}</b><canvas class="pack-portrait" role="img" aria-label="${esc(title)}"></canvas>
        <button data-turn="1">↻　${back ? '看正面' : '看背面'}</button>`;
    } : null,
    turn() { back = !back; },
    portrait: fitting ? (out, c) => preview(out, selected(c), back) : null,
    title: fitting ? shop.name : mode === 'sell' ? `卖给${shop.name}` : mode === 'buy' ? `${shop.name}的货` : `${shop.name}的店`,
    full: mode === 'buy',
    info: () => `钱 ${world.state.wallet.gold}　背包 ${bag.slots.length}/${bag.size} 格`,
    tabs: paged ? () => {
      const t = pages(mode === 'buy' ? shop.stock().map((x) => x.item) : bag.slots.map((x) => x.item));
      return t.length ? t : [{ id: 'none', name: mode === 'buy' ? '没有货' : '背包是空的' }];
    } : undefined,
    sections: (tab) => {
      const on = (id) => !paged || classOf(id) === tab;
      const mine = bag.slots.filter((x) => on(x.item)).map((s) => { const p = shop.sellPrice(s.item); return { name: items.get(s.item).name, n: s.n, sub: p ? `卖 ${p} 金` : '不收', item: s.item, sell: true }; });
      const stock = shop.stock().filter((x) => on(x.item));
      const buy = { title: mode === 'buy' ? '' : '买', kind: fitting || mode === 'buy' ? 'list' : 'grid', cols: 3, cells: stock.length ? stock.map((x) => ({ name: items.get(x.item).name, sub: x.n ? `${x.price} 金 · 剩 ${x.n}` : '卖完了', item: x.item, buy: true })) : [{ name: '没有货', empty: true }] };
      const sell = { title: mode === 'sell' ? '' : '卖', kind: fitting ? 'list' : 'grid', cols: mode === 'sell' ? 4 : 5, cells: mine.length ? mine : [{ name: '背包是空的', empty: true }] };
      return mode === 'buy' ? [buy] : mode === 'sell' ? [sell] : [buy, sell];
    },
    detail(c) {
      if (c.empty) return null;
      const d = items.get(c.item);
      if (c.buy) {
        const x = shop.stock().find((y) => y.item === c.item);
        const now = d.kind === 'gear' ? (equip.slots[d.slot] ? items.get(equip.slots[d.slot]) : null) : undefined;
        if (fitting && d.kind === 'gear') {
          const owned = bag.count(d.id) > 0;
          const actions = [];
          if (owned && !wearing(d)) actions.push({ id:'wear', label:'换上' + d.name });
          if (x.n) actions.push({ id:'buy', label:`购买 · ${x.price} 金` });
          return { name:d.name, actions,
            bars:gearBars(d,now).filter(b => b.v != null),
            lines:[now ? '当前 · ' + now.name : '当前未穿戴', ...itemLines(d, items),
              owned ? '已放入背包' : wearing(d) ? '已穿戴' : !x.n ? '已售罄' : '试穿不会扣款'] };
        }
        const vs = d.kind === 'gear' ? `比身上的${now ? now.name : '空着'}：绿的是强了，红的是弱了` : null;
        return { name: d.name, bars: d.kind === 'gear' ? gearBars(d, now) : null, lines: [...itemLines(d, items, `买价 ${x.price} 金`), x.n ? `还剩 ${x.n}` : '卖完了', vs], actions: [{ id: 'buy', label: `买（${x.price} 金）` }] };
      }
      const no = shop.whyNotSell(c.item); const p = shop.sellPrice(c.item);
      return { name: d.name, lines: [...itemLines(d, items, p ? `卖价 ${p} 金` : null), no], actions: no ? [] : [{ id: 'sell', label: `卖（${p} 金）` }] };
    },
    act(c, id) {
      if (id === 'wear' && fitting) return equip.put(c.item) ? '已换上' + c.name : '暂时穿不上';
      if (id === 'buy') return shop.buy(c.item) || (fitting ? '已买下' + c.name : '');
      if (id === 'sell') return shop.sell(c.item);
      return '';
    },
  };
}

/**
 * A bounty panel (A2, A8, A10), at a board or from a person: each bounty with its state and progress;
 * take one, turn in a ready one (the reward said in words). title: whose; ids: the bounties there.
 */
export function questPanel(world, { title, ids }) {
  const qs = world.quests; const { items } = world;
  const SUB = { offered: '可接', active: '进行中', ready: '可交', done: '完成' };
  return {
    title,
    info: () => `钱 ${world.state.wallet.gold}　背包 ${world.bag.slots.length}/${world.bag.size} 格`,
    sections: () => [{ title: '悬赏', kind: 'list', cells: ids.filter((id) => qs.has(id) && qs.open(id)).map((id) => {
      const st = qs.stateOf(id); const p = qs.progress(id);
      return { name: qs.defs.get(id).name, sub: `${SUB[st]}${p && st !== 'done' ? ` · ${p}` : ''}`, quest: id };
    }) }],
    detail(c) {
      const d = qs.defs.get(c.quest); const st = qs.stateOf(c.quest);
      const reward = describeEffects(turnInEffects(d), items);
      const lines = [d.text, reward.length ? `交付后  ${reward.join('，')}` : null, st === 'active' ? `进度 ${qs.progress(c.quest)}` : null, st === 'done' ? '已经交过了' : null];
      const acts = st === 'offered' ? [{ id: 'take', label: '接' }] : st === 'ready' ? [{ id: 'turnIn', label: '交' }] : [];
      return { name: d.name, lines, actions: acts };
    },
    act(c, id) {
      if (id === 'take') return world.quests.take(c.quest);
      if (id === 'turnIn') return world.quests.turnIn(c.quest);
      return '';
    },
  };
}

/**
 * The helm at act 3's end (样板关 SP.17): sail to the harder sea. The relics in the bag, each picked to carry or
 * left; at most `keep` of them go along (world.js newCycle). go(ids) is called on 启航.
 */
export function restartPanel(world, { keep = 3, go }) {
  const { items } = world;
  const held = () => world.state.bag.filter((x) => x.n > 0 && items.get(x.item)?.kind === 'relic').map((x) => x.item);
  const chosen = new Set(held().slice(0, keep));
  return {
    title: '驶向更远的海',
    info: () => `带走的遗物 ${chosen.size}/${keep}　钱、悬赏和镇子都重来；敌人更强，换了人马`,
    sections: () => [
      { title: '遗物', kind: 'list', cells: held().map((id) => ({ name: items.get(id).name, sub: chosen.has(id) ? '带走' : '留下', relic: id })) },
      { title: '', kind: 'list', cells: [{ name: '启航', sub: `带 ${chosen.size} 件遗物重开`, go: true }] },
    ],
    detail(c) {
      if (c.go) return { name: '启航：重开一轮', lines: ['回到外港镇，一切从头开始：钱、背包、悬赏、镇子都重来。', '敌人血更厚、打得更疼、看得更远，换成登船手和盾兵。', `带走的遗物：${[...chosen].map((id) => items.get(id).name).join('、') || '没有'}`], actions: [{ id: 'go', label: '启航', confirm: '真的重开吗？这一轮的钱和东西都不在了' }] };
      const on = chosen.has(c.relic);
      return { name: items.get(c.relic).name, lines: [on ? '这件会带走' : '这件会留下'], actions: [{ id: 'toggle', label: on ? '留下' : '带走' }] };
    },
    act(c, id) {
      if (id === 'toggle') {
        if (chosen.has(c.relic)) chosen.delete(c.relic);
        else if (chosen.size >= keep) return `最多带 ${keep} 件`;
        else chosen.add(c.relic);
        return '';
      }
      if (id === 'go') { go([...chosen]); return ''; }
      return '';
    },
  };
}

/**
 * A run won (plays.js after.won: next; SB.5): what it brought, and the next one — harder, what is new in it — one
 * press away. title: '守住了第 1 夜'; info: a line under it (the best so far); next: the next run's name ('第 2 夜');
 * lines: what the next one brings (plays.js nextWords) after what is carried; go(): play it.
 */
export function runPanel({ title, info = '', next, lines = [], go, tree = null, rest = false, chapter = null, finale = false, progress = null, gathering = false }) {
  // tree (SB.5b T4, mods/grow.js): the points a run held gave, spent here on nodes that stay from run to run
  const cell = { name: next, sub: chapter ? (finale ? '山道的信灯全部点亮' : '返回白昼 · 自由整备') : lines[0] || '', go: true };
  const nodeCell = (n) => { const why = tree.why(n.id); return { name: n.name, sub: tree.has(n.id) ? '已点' : `${n.cost} 点${why && !/还差/.test(why) ? ` · ${why}` : ''}`, node: n.id }; };
  return {
    title,
    dawn: !!chapter, progress,
    closeText: gathering ? '继续探索' : rest ? '关闭并整备' : '关闭',
    info: () => (tree ? `${info}　强化点数 ${tree.points()}` : info),
    sections: () => [{ title: rest ? '白昼整备' : '接着打', kind: 'list', cells: [cell] }, ...(tree?.nodes().length ? [{ title: '强化树（点数一直留着）', kind: 'list', cells: tree.nodes().map(nodeCell) }] : [])],
    detail: (c) => {
      if (c?.node) {
        const n = tree.nodes().find((x) => x.id === c.node); const why = tree.has(n.id) ? null : tree.why(n.id);
        return { name: n.name, lines: [n.about || '', tree.has(n.id) ? '已经点了，一直有效' : why || `点它要 ${n.cost} 点（有 ${tree.points()} 点）`].filter(Boolean), actions: tree.has(n.id) || why ? [] : [{ id: 'buy', label: `点这一格（${n.cost} 点）` }] };
      }
      return { name: `${next}`, lines, actions: [{ id: 'go', label: rest ? '回营整备' : `开始${next}` }] };
    },
    act(c, id) { if (id === 'go') go(); if (id === 'buy' && c?.node) return tree.buy(c.node) || ''; return ''; },
  };
}
