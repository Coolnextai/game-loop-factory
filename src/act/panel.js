// The panel kit (docs/21 3.7; plan W2.8; F5): one panel at a time over the game, drawn from a spec.
// While one is open the game waits (main.js: the same rule as an altar's cards).
//   spec = { title, info?() -> a line (the purse...), sections() -> [{ title?, kind: 'grid' | 'list', cols?, cells: [cell] }],
//            detail(cell) -> { name, lines: [text], actions: [{ id, label, confirm?: text }] },
//            act(cell, id) -> a note to show (what went wrong) or nothing }
//   cell = { name, n?, sub?, empty?, ...whatever detail and act need }
// Keys (main.js hands every key pressed while it is open): arrows / WASD and the d-pad move;
// Enter, Space, E and A do the first action, 1-3 (X, Y) the others; Escape, I, B and Back close.
// A click or a tap on a cell picks it, on the cell already picked does its first action (SC.8: one tap less
// on a phone), on an action does it. An action with confirm asks first:
// yes with Enter / A / the button, no with Escape / B.
import { SLOTS } from './items.js';
import { describeChanges } from './modifiers.js';

const MOVE_KEYS = { up: ['ArrowUp', 'KeyW', 'Pad12'], down: ['ArrowDown', 'KeyS', 'Pad13'], left: ['ArrowLeft', 'KeyA', 'Pad14'], right: ['ArrowRight', 'KeyD', 'Pad15'] };
const DO_KEYS = ['Enter', 'NumpadEnter', 'Space', 'KeyE', 'Pad0'];
const CLOSE_KEYS = ['Escape', 'KeyI', 'KeyB', 'Pad1', 'Pad8', 'Tab'];
const NTH_KEYS = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4, Pad2: 1, Pad3: 2 };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function createPanel({ coarse = false } = {}) {
  const box = document.createElement('div'); box.className = 'hud panel'; box.hidden = true;
  document.body.appendChild(box);
  let spec = null; let cells = []; let at = 0; let asking = null; let note = ''; let onClose = null;
  let layout = []; // per section: [first cell index, count, cols]

  function draw() {
    const secs = spec.sections();
    cells = []; layout = [];
    const parts = secs.map((s) => {
      const from = cells.length; cells.push(...s.cells);
      const cols = s.kind === 'grid' ? (s.cols || 5) : 1;
      layout.push([from, s.cells.length, cols]);
      const cs = s.cells.map((c, j) => `<button class="cell${c.empty ? ' empty' : ''}${from + j === at ? ' on' : ''}" data-c="${from + j}"><b>${esc(c.name)}</b>${c.n > 1 ? `<i>×${c.n}</i>` : ''}${c.sub ? `<span>${esc(c.sub)}</span>` : ''}</button>`).join('');
      return `${s.title ? `<div class="sec">${esc(s.title)}</div>` : ''}<div class="${s.kind}" style="--cols:${cols}">${cs}</div>`;
    });
    at = Math.max(0, Math.min(at, cells.length - 1));
    const d = cells[at] ? spec.detail(cells[at]) : null;
    const acts = d?.actions || [];
    const keyOf = (i) => (coarse ? '' : `<kbd>${i === 0 ? 'E' : i + 1}</kbd>`);
    const detail = asking
      ? `<div class="ask">${esc(asking.text)}<div class="acts"><button data-yes="1">${coarse ? '' : '<kbd>E</kbd>'}是</button><button data-no="1">${coarse ? '' : '<kbd>Esc</kbd>'}否</button></div></div>`
      : d ? `<b>${esc(d.name)}</b>${d.lines.filter(Boolean).map((l) => `<div>${esc(l)}</div>`).join('')}<div class="acts">${acts.map((a, i) => `<button data-a="${i}">${keyOf(i)}${esc(a.label)}</button>`).join('')}</div>` : '';
    box.innerHTML = `<div class="top"><b>${esc(spec.title)}</b><span>${esc(spec.info?.() || '')}</span><button class="x" data-x="1">${coarse ? '' : '<kbd>I</kbd>'}关</button></div>
      <div class="body"><div class="cells">${parts.join('')}</div><div class="detail">${detail}${note ? `<div class="note">${esc(note)}</div>` : ''}</div></div>`;
  }
  function doAction(i) {
    const c = cells[at]; const a = c && spec.detail(c)?.actions?.[i];
    if (!a) return;
    if (a.confirm) { asking = { text: a.confirm, run: () => spec.act(c, a.id) }; draw(); return; }
    note = spec.act(c, a.id) || ''; draw();
  }
  function answer(yes) { const run = asking?.run; asking = null; note = yes && run ? run() || '' : ''; draw(); }
  function move(dir) {
    const sec = layout.findIndex(([from, n]) => at >= from && at < from + n);
    const [from, n, cols] = layout[sec];
    if (dir === 'left') at = Math.max(0, at - 1);
    if (dir === 'right') at = Math.min(cells.length - 1, at + 1);
    if (dir === 'up') at = at - cols >= from ? at - cols : sec > 0 ? layout[sec - 1][0] + Math.min(at - from, layout[sec - 1][1] - 1) : at;
    if (dir === 'down') at = at + cols < from + n ? at + cols : sec < layout.length - 1 ? layout[sec + 1][0] + Math.min((at - from) % cols, layout[sec + 1][1] - 1) : at;
    note = ''; draw();
  }
  box.addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    e.stopPropagation();
    if (t.dataset.x) panel.close();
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
      spec = s; asking = null; note = ''; onClose = done; box.hidden = false;
      const all = s.sections().flatMap((x) => x.cells); const first = all.findIndex((c) => !c.empty); // the focus starts on the first thing there is
      at = Math.max(0, first); draw();
    },
    close() { if (!spec) return; spec = null; asking = null; box.hidden = true; box.innerHTML = ''; const f = onClose; onClose = null; f?.(); },
    /** Draws it again (what it shows changed). */
    refresh() { if (spec) draw(); },
    /** One key pressed (a key's code, or Pad<n> for a gamepad button): what the open panel does with it. */
    key(k) {
      if (!spec) return;
      if (asking) { if (DO_KEYS.includes(k) || k === 'KeyY') answer(true); else if (CLOSE_KEYS.includes(k) || k === 'KeyN') answer(false); return; }
      for (const [dir, ks] of Object.entries(MOVE_KEYS)) if (ks.includes(k)) { move(dir); return; }
      if (DO_KEYS.includes(k)) doAction(0);
      else if (k in NTH_KEYS) doAction(NTH_KEYS[k]);
      else if (CLOSE_KEYS.includes(k)) panel.close();
    },
    /** A tap or click on cell i (as the page does): picks it, or on the one picked does its first action. */
    tap(i) { if (!spec || asking) return; if (i === at) doAction(0); else { at = i; note = ''; draw(); } },
    /** What it shows, for scripts and tests: the focused cell, the detail's actions, a question, the note. */
    readout() {
      if (!spec) return null;
      const c = cells[at]; const d = c ? spec.detail(c) : null;
      return { title: spec.title, at, cell: c?.name ?? null, actions: (d?.actions || []).map((a) => a.label), asking: asking?.text ?? null, note };
    },
  };
  return panel;
}

const SLOT_NAMES = { weapon: '武器', body: '身上', charm: '饰品' };
const KIND_NAMES = { material: '材料', consumable: '消耗品', gear: '装备', quest: '任务物品' };

/** What effects do, in words (a consumable's use). */
export function describeEffects(list = [], items = new Map()) {
  const nm = (id) => items.get(id)?.name || id;
  return list.map((e) => (e.heal ? `回血 ${e.heal}` : e.earn ? `得到 ${e.earn} 金` : e.pay ? `花 ${e.pay} 金` : e.give ? `得到${nm(e.give)}${(e.n || 1) > 1 ? ` ×${e.n}` : ''}`
    : e.take ? `交出${nm(e.take)}${(e.n || 1) > 1 ? ` ×${e.n}` : ''}` : e.say ? e.say : null)).filter(Boolean);
}

// what an item is, in lines: its kind, what it changes or does, its text (worth: the price line or none)
// a set (items.js): what wearing the whole of it adds, and whether it is worn whole now (on: the sets worn)
const setLine = (d, on) => d.set && `${d.set.name}：穿齐 ${d.set.n} 件，${describeChanges(d.set).join('，')}${on?.includes(d.set.id) ? '（已穿齐）' : ''}`;
const itemLines = (d, items, worth = d.value ? `价值 ${d.value} 金` : null, on = null) => [
  KIND_NAMES[d.kind] + (d.slot ? ` · ${SLOT_NAMES[d.slot]}` : ''),
  ...describeChanges(d), ...describeEffects(d.use, items), setLine(d, on), d.text, worth,
].filter(Boolean);

/**
 * The bag panel (A4, A7; redone SC.8): the three slots worn, each saying what it gives; then the bag by kind
 * (gear, things to use, materials, quest things), each saying what it is for. A slot picked offers what in the
 * bag fits it (换上…), so a weapon goes on from its slot in one step; a piece of gear picked says what is worn
 * there now, to compare. A tap on the cell already picked does its first action. world: world.js.
 */
const GROUPS = [['gear', '装备'], ['consumable', '用的东西'], ['material', '材料'], ['quest', '任务物品']];
export function bagPanel(world) {
  const { bag, equip, items } = world;
  const lines = (d) => itemLines(d, items, undefined, equip.sets?.());
  const gist = (d) => describeChanges(d).slice(0, 2).join(' ') || describeEffects(d.use, items)[0] || '';
  const fits = (slot) => bag.slots.filter((x) => { const d = items.get(x.item); return d?.kind === 'gear' && d.slot === slot; }).map((x) => x.item);
  const MAX = 4; // actions a panel shows (keys E, 2, 3, 4)
  return {
    title: '背包',
    info: () => `钱 ${world.state.wallet.gold}　背包 ${bag.slots.length}/${bag.size} 格`,
    sections: () => {
      const out = [{ title: '穿戴', kind: 'grid', cols: 3, cells: SLOTS.map((slot) => {
        const id = equip.slots[slot]; const n = fits(slot).length;
        return id ? { name: items.get(id).name, sub: [SLOT_NAMES[slot], gist(items.get(id))].filter(Boolean).join(' · '), slot, item: id, worn: true }
          : { name: '空', sub: SLOT_NAMES[slot] + (n ? ` · 背包里有 ${n} 件能穿` : ''), slot, empty: true };
      }) }];
      for (const [kind, title] of GROUPS) {
        const cells = bag.slots.filter((x) => items.get(x.item)?.kind === kind).map((x) => {
          const d = items.get(x.item);
          return { name: d.name, n: x.n, item: x.item, sub: kind === 'gear' ? SLOT_NAMES[d.slot] : kind === 'consumable' ? gist(d) : '' };
        });
        if (cells.length) out.push({ title, kind: 'grid', cols: 4, cells });
      }
      if (out.length === 1) out.push({ title: '背包', kind: 'grid', cols: 4, cells: [{ name: '背包是空的', empty: true }] });
      return out;
    },
    detail(c) {
      if (c.slot && !c.worn) {
        const can = fits(c.slot);
        return { name: `${SLOT_NAMES[c.slot]}：空`, lines: [can.length ? '' : '背包里没有能穿在这里的'], actions: can.slice(0, MAX).map((id) => ({ id: `wear:${id}`, label: `穿上${items.get(id).name}` })) };
      }
      if (c.empty) return null;
      const d = items.get(c.item);
      if (c.worn) {
        const swap = fits(c.slot).slice(0, MAX - 1).map((id) => ({ id: `wear:${id}`, label: `换上${items.get(id).name}` }));
        return { name: d.name, lines: lines(d), actions: [...swap, { id: 'off', label: '脱下' }] };
      }
      const acts = [];
      let now = null;
      if (d.kind === 'gear') {
        const old = equip.slots[d.slot];
        acts.push({ id: 'wear', label: old ? `穿上（换下${items.get(old).name}）` : '穿上' });
        if (old) { const o = items.get(old); now = `身上的${o.name}：${describeChanges(o).join('，') || '没有加成'}`; }
      }
      if (d.kind === 'consumable') acts.push({ id: 'use', label: '用' });
      if (d.kind !== 'quest') acts.push({ id: 'drop', label: '扔', confirm: `扔掉${d.name}${c.n > 1 ? ` ×${c.n}` : ''}？会扔在脚边，走开再回来能捡起` });
      return { name: d.name, lines: d.kind === 'quest' ? [...lines(d), '任务要用，扔不掉'] : [...lines(d), now], actions: acts };
    },
    act(c, id) {
      if (id.startsWith('wear:')) { const it = id.slice(5); return equip.put(it) ? '' : `穿不上${items.get(it)?.name || it}`; }
      const d = items.get(c.item);
      if (id === 'off') return equip.off(c.slot) ? '' : '背包满了，脱不下来';
      if (id === 'wear') return equip.put(c.item) ? '' : `穿不上${d.name}`;
      if (id === 'use') return bag.use(c.item) ? '' : `现在用不了${d.name}`;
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
export function shopPanel(world, shop, mode = null) {
  const { bag, items } = world;
  // mode (SR.3, after the exemplar game): 'buy' the catalogue alone, 'sell' the bag alone; none: both
  return {
    title: mode === 'sell' ? `卖给${shop.name}` : `${shop.name}的店`,
    info: () => `钱 ${world.state.wallet.gold}　背包 ${bag.slots.length}/${bag.size} 格`,
    sections: () => {
      const mine = bag.slots.map((s) => { const p = shop.sellPrice(s.item); return { name: items.get(s.item).name, n: s.n, sub: p ? `卖 ${p} 金` : '不收', item: s.item, sell: true }; });
      const buy = { title: '买', kind: 'grid', cols: 3, cells: shop.stock().map((x) => ({ name: items.get(x.item).name, sub: x.n ? `${x.price} 金 · 剩 ${x.n}` : '卖完了', item: x.item, buy: true })) };
      const sell = { title: '卖', kind: 'grid', cols: 5, cells: mine.length ? mine : [{ name: '背包是空的', empty: true }] };
      return mode === 'buy' ? [buy] : mode === 'sell' ? [sell] : [buy, sell];
    },
    detail(c) {
      if (c.empty) return null;
      const d = items.get(c.item);
      if (c.buy) {
        const x = shop.stock().find((y) => y.item === c.item);
        return { name: d.name, lines: [...itemLines(d, items, `买价 ${x.price} 金`), x.n ? `还剩 ${x.n}` : '卖完了'], actions: [{ id: 'buy', label: `买（${x.price} 金）` }] };
      }
      const no = shop.whyNotSell(c.item); const p = shop.sellPrice(c.item);
      return { name: d.name, lines: [...itemLines(d, items, p ? `卖价 ${p} 金` : null), no], actions: no ? [] : [{ id: 'sell', label: `卖（${p} 金）` }] };
    },
    act(c, id) {
      if (id === 'buy') return shop.buy(c.item);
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
      const reward = describeEffects(d.reward, items);
      const lines = [d.text, reward.length ? `奖励：${reward.join('，')}` : null, st === 'active' ? `进度 ${qs.progress(c.quest)}` : null, st === 'done' ? '已经交过了' : null];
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
