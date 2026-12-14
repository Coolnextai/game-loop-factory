// The test console (12-14, the user: "给个命令台，各种状态都可以自定义"; "电脑手机无论什么都是一致的"): every live
// state of the game, seen and changed while it runs. One panel, the same on a computer and a phone: the 台 button
// at the top (or the ` key) opens it. What it shows is not a list written here: main.js hands it sources (the
// save, the hero, the fight's numbers, each foe, each module, the item table…) and inspect.js walks whatever is
// in them, so a new state shows up with no new code. A value typed in is set where it came from at once.
// Actions (give an item, put on gear, full health, night or day, save and reload) are main.js's too.
//
// It is for testing, not for players: consoleOn says when it is there (a build without build.json, the level's
// debug setting, or ?console in the address, which is then remembered in this browser until ?console=0).
import { rows, setAt, addAt } from './inspect.js';

const KEY = 'glf-console';

/** Whether the console is there: { search, hash, build (build.json or null), debug, store (localStorage) }. */
export function consoleOn({ search = '', hash = '', build = null, debug = false, store = null } = {}) {
  const q = new URLSearchParams(search);
  const said = q.has('console') ? q.get('console') : /(^|[#&])console(=1)?($|&)/.test(hash) ? '1' : null;
  if (said === '0' || said === 'off') { try { store?.removeItem(KEY); } catch { /* */ } return false; }
  if (said !== null) { try { store?.setItem(KEY, '1'); } catch { /* */ } return true; }
  let kept = false; try { kept = store?.getItem(KEY) === '1'; } catch { /* */ }
  return kept || !build || !!debug;
}

/**
 * What is worn in a slot, set from the console: an item id puts it on (given first if it is not in the bag), empty
 * takes it off (into the bag, or gone if the bag is full); through the equip, so the fight and the body follow. '' or why not.
 */
export function wearIn(world, slot, text) {
  const id = String(text ?? '').trim();
  if (!(slot in world.state.equip)) return `没有 ${slot} 这个位置`;
  if (!id || id === 'null') { if (!world.state.equip[slot]) return ''; return world.equip.off(slot) || world.equip.lose(slot) ? '' : '脱不下来'; }
  const d = world.items.get(id); if (d?.kind !== 'gear') return `没有叫 ${id} 的装备`;
  if (d.slot !== slot) return `${d.name} 穿在 ${d.slot}`;
  if (world.bag.count(id) < 1 && !world.bag.give(id, 1, { quiet: true })) return '背包满了';
  return world.equip.put(id) ? '' : '穿不上';
}

/** How a path reads: equip.weapon, bag.0.n */
export const pathText = (p) => p.join('.');

/**
 * The rows of one source, filtered: { source, rows } where each row is inspect.js's with `text` (the value as
 * typed) and `edit` (whether it can be typed over). filter: words that must be in the path (any order).
 */
export function sourceRows(src, filter = '') {
  let obj; try { obj = src.get(); } catch { obj = null; }
  const words = String(filter).toLowerCase().split(/\s+/).filter(Boolean);
  const out = rows(obj ?? {}, src.depth ?? 3).filter((r) => !src.skip?.includes(r.path[r.path.length - 1]))
    .filter((r) => words.every((w) => pathText(r.path).toLowerCase().includes(w)))
    .map((r) => ({ ...r, text: r.kind === 'vector' ? r.value.map((v) => +v.toFixed(3)).join(' ') : r.kind === 'number' ? String(+r.value.toFixed(4)) : r.kind === 'null' ? '' : r.kind === 'object' || r.kind === 'array' ? `${r.size} 项` : String(r.value), edit: !src.readOnly && r.kind !== 'object' && r.kind !== 'array' }));
  return out;
}

/** Sets a value of a source: its own set (which may route it through the game, as gear goes on through the equip) or straight in. '' or why not. */
export function setIn(src, path, text) {
  if (src.readOnly) return '这一组只能看';
  if (src.set) { const r = src.set(path, text); if (r !== undefined) return r; }
  let obj; try { obj = src.get(); } catch { return '读不到'; }
  return setAt(obj, path, text);
}

/** Adds a key (or a list entry) under a path of a source. */
export function addIn(src, path, key, text) {
  if (src.readOnly) return '这一组只能看';
  let obj; try { obj = src.get(); } catch { return '读不到'; }
  return addAt(obj, path, key, text);
}

/**
 * The panel (DOM). sources: [{ id, name, get, depth?, readOnly?, set?(path, text), skip? }];
 * actions: [{ id, name, fields?: [{ key, label, options?: () => [[value, label]] }], run(values) -> message }].
 */
export function createConsole({ sources, actions = [], onOpen = null, onClose = null, every = 0.5 }) {
  const el = (tag, cls, parent, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; parent?.appendChild(e); return e; };
  const btn = el('button', 'console-btn', document.body, '台'); btn.title = '控制台（` 键）';
  const panel = el('div', 'console', document.body); panel.hidden = true;
  const head = el('div', 'console-head', panel);
  el('b', '', head, '控制台');
  const find = el('input', 'console-find', head); find.placeholder = '找：比如 hp、gold、weapon'; find.type = 'search';
  const close = el('button', 'console-close', head, '关');
  const tabs = el('div', 'console-tabs', panel);
  const acts = el('div', 'console-acts', panel);
  const say = el('div', 'console-say', panel);
  const list = el('div', 'console-list', panel);
  const add = el('div', 'console-add', panel);
  let cur = sources[0]?.id; let shape = ''; let t = 0;

  const note = (msg, bad = false) => { say.textContent = msg || ''; say.classList.toggle('bad', !!bad); };
  const src = () => sources.find((s) => s.id === cur) || sources[0];

  function drawTabs() {
    tabs.innerHTML = '';
    for (const s of sources) { const b = el('button', s.id === cur ? 'on' : '', tabs, s.name); b.onclick = (e) => { e.stopPropagation(); cur = s.id; shape = ''; drawTabs(); draw(); }; }
  }
  function drawActs() {
    acts.innerHTML = '';
    for (const a of actions) {
      const row = el('div', 'console-act', acts);
      const ins = (a.fields || []).map((f) => {
        if (f.options) { const s = el('select', '', row); for (const [v, l] of f.options()) { const o = el('option', '', s, l); o.value = v; } s.dataset.k = f.key; return s; }
        const i = el('input', '', row); i.placeholder = f.label; i.dataset.k = f.key; if (f.value != null) i.value = f.value; i.size = 5; return i;
      });
      const go = el('button', '', row, a.name);
      go.onclick = (e) => {
        e.stopPropagation();
        let msg; try { msg = a.run(Object.fromEntries(ins.map((i) => [i.dataset.k, i.value]))); } catch (err) { msg = `没成：${err.message}`; }
        note(msg || `${a.name}：好了`, /^没|不/.test(msg || '')); draw(true);
      };
    }
  }
  // the rows: built again when which rows there are changes, otherwise only their values move (not the one being typed in)
  function draw(force = false) {
    const s = src(); const rs = sourceRows(s, find.value);
    const sh = rs.map((r) => pathText(r.path) + r.kind).join('|');
    if (force || sh !== shape) {
      shape = sh; list.innerHTML = '';
      if (!rs.length) el('div', 'console-empty', list, find.value ? '没找到' : '这一组现在是空的');
      for (const r of rs) {
        const line = el('label', `console-row k-${r.kind}`, list);
        line.style.paddingLeft = `${(r.path.length - 1) * 12 + 4}px`;
        el('span', 'console-key', line, String(r.path[r.path.length - 1]));
        if (!r.edit) { el('span', 'console-val', line, r.text).dataset.p = pathText(r.path); continue; }
        const i = el('input', 'console-val', line); i.value = r.text; i.dataset.p = pathText(r.path);
        if (r.kind === 'bool') { i.type = 'checkbox'; i.checked = r.value; i.onchange = () => commit(r.path, String(i.checked)); } else {
          i.enterKeyHint = 'done';
          i.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(r.path, i.value); i.blur(); } if (e.key === 'Escape') { i.blur(); } };
          i.onchange = () => commit(r.path, i.value);
        }
      }
      return;
    }
    for (const r of rs) {
      const v = list.querySelector(`[data-p="${CSS.escape(pathText(r.path))}"]`); if (!v || v === document.activeElement) continue;
      if (v.tagName === 'INPUT') { if (v.type === 'checkbox') v.checked = r.value; else v.value = r.text; } else v.textContent = r.text;
    }
  }
  function commit(path, text) {
    const why = setIn(src(), path, text);
    note(why ? `${pathText(path)}：${why}` : `${pathText(path)} = ${text}`, !!why); draw(true);
  }
  // a new key anywhere in this group: where (a path, empty for the top), its name and its value
  const at = el('input', '', add); at.placeholder = '加在哪（空着是最上面，比如 flags）';
  const k = el('input', '', add); k.placeholder = '名字'; k.size = 8;
  const v = el('input', '', add); v.placeholder = '值'; v.size = 8;
  const go = el('button', '', add, '加一项');
  go.onclick = (e) => {
    e.stopPropagation();
    const path = at.value.trim() ? at.value.trim().split('.') : [];
    const why = addIn(src(), path, k.value, v.value);
    note(why || `加上了 ${[...path, k.value].filter(Boolean).join('.')}`, !!why); if (!why) { k.value = ''; v.value = ''; } draw(true);
  };
  find.oninput = () => draw(true);
  for (const e of [panel, btn]) for (const t2 of ['pointerdown', 'touchstart', 'mousedown', 'wheel']) e.addEventListener(t2, (ev) => ev.stopPropagation(), { passive: true });

  const api = {
    get open() { return !panel.hidden; },
    toggle(open = panel.hidden) {
      panel.hidden = !open; btn.classList.toggle('on', open);
      if (open) { drawTabs(); drawActs(); draw(true); onOpen?.(); } else { document.activeElement?.blur?.(); onClose?.(); }
    },
    /** Each frame: the values follow the game every `every` seconds while it is open. */
    frame(dt) { if (panel.hidden) return; t += dt; if (t >= every) { t = 0; draw(); } },
    note,
  };
  btn.onclick = (e) => { e.stopPropagation(); api.toggle(); };
  close.onclick = (e) => { e.stopPropagation(); api.toggle(false); };
  return api;
}
