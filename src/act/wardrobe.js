// The bag's stage: the hero as they stand, turned by hand, with what is worn in frames round them; one number for how
// strong that makes them; every number that counts, what adds to it, and what it would become with the piece picked.
// The numbers are read from the modifiers (modifiers.js), nothing is kept here. The rest of the bag is panel.js.
import { WEAPONS, SHIELDS, COMBAT } from './combat.js';
import { MOVE } from './controller.js';
import { change, NAMES } from './modifiers.js';
import { itemIcon, reading } from './loadout.js';

const round = (v, n = 1) => +(+v).toFixed(n);
const first = (w) => w?.combo?.[0] || {};
const plainOf = (id) => first(WEAPONS[id]).shot?.dmg ?? first(WEAPONS[id]).dmg ?? 0;
const shoots = (id) => !!first(WEAPONS[id]).shot;

/** What one plain blow (or shot) does, with all that is on. values: modifiers.js preview. */
export function attackOf({ weapon, fight }) {
  return plainOf(weapon) * (fight.dmgMul || 1) * (shoots(weapon) ? fight.rangedMul || 1 : 1) * (weapon === 'staff' ? fight.elementMul || 1 : 1);
}

/**
 * One number for the whole outfit: 100 with nothing on. Any gain in any number raises it. Which kind of weapon it is does
 * not count (a bow is not worth more than a blade, it is another way to fight): what it adds does.
 */
export function powerOf(v) {
  const f = v.fight, r = shoots(v.weapon);
  const main = 100 * Math.sqrt(attackOf(v) / (plainOf(v.weapon) || 1) * (f.hpMax / COMBAT.hp));
  const side = (f.staminaMax / COMBAT.stamina - 1) + 2 * (v.move.run / MOVE.run - 1) + (r ? 0 : .5 * (f.rangedMul - 1)) + (v.weapon === 'staff' ? 0 : .5 * (f.elementMul - 1))
    + 1.5 * (f.petMul - 1) + .5 * (f.ambush - 1) + (1 - f.stealth) + .5 * (1 - f.castCost) + .2 * f.patrols + (v.shield ? .6 * (1 - (SHIELDS[v.shield]?.cost ?? 1)) : 0);
  return Math.round(main + 20 * side);
}

const MAIN = ['attack', 'hpMax', 'staminaMax', 'run'];
const FEEL = new Set(['turnRun', 'turnStill', 'airAccel']); // how a weapon handles: not a number to collect
const LESS = new Set(['castCost', 'stealth']); // where less is better
const show = (k, v) => (MAIN.includes(k) ? (k === 'run' || k === 'attack' ? round(v) : Math.round(v)) : k === 'patrols' || k === 'airJumps' || k === 'hookAir' ? round(v) : Math.round(v * 100) + '%');
const LABEL = { attack: '伤害', hpMax: '生命', staminaMax: '体力', run: '跑速' };

/**
 * The numbers as rows: { id, name, now, plus (over the bare hero), next (with the piece picked), better, from: [{ name, op }] }.
 * list: the modifiers on; base, now, next: values (modifiers.js preview) with nothing on, as it is, with the piece picked.
 */
export function statRows({ list, base, now, next = null }) {
  const get = (v, k) => (k === 'attack' ? attackOf(v) : v.fight[k] ?? v.move[k]);
  const share = (k) => (k in MOVE && !MAIN.includes(k) ? (v) => get(v, k) / (MOVE[k] || 1) : (v) => get(v, k));
  const feeds = (k) => (k === 'attack' ? ['dmgMul', ...(shoots(now.weapon) ? ['rangedMul'] : []), ...(now.weapon === 'staff' ? ['elementMul'] : [])] : [k]);
  const touched = new Set(list.flatMap((m) => [...Object.keys(m.fight || {}), ...Object.keys(m.move || {})]));
  for (const k of ['fight', 'move']) for (const id of Object.keys(next?.[k] || {})) if (next[k][id] !== now[k][id]) touched.add(id);
  const used = feeds('attack');
  const keys = [...MAIN, ...[...touched].filter((k) => !MAIN.includes(k) && k !== 'dmgMul' && !used.includes(k) && !FEEL.has(k) && NAMES[k] && (k in now.fight || k in now.move))];
  return keys.map((k) => {
    const of = share(k), v = of(now), was = k === 'attack' ? plainOf(now.weapon) : of(base), then = next ? of(next) : v, from = new Map();
    for (const m of list) for (const id of feeds(k)) {
      const op = m.fight?.[id] ?? m.move?.[id]; if (op == null || id === 'weapon') continue;
      const name = m.from === 'grow' ? '等级' : m.id === 'forge:weapon' ? '锻造' : m.name, had = from.get(name), s = String(op);
      from.set(name, had && had[0] === s[0] && s[0] !== '=' ? s[0] + round(s[0] === 'x' ? had.slice(1) * s.slice(1) : +had.slice(1) + +s.slice(1), 3) : s);
    }
    const said = show(k, v), plus = show(k, v) === show(k, was) ? '' : MAIN.includes(k) ? (v > was ? '+' : '') + round(v - was) : '';
    return { id: k, name: LABEL[k] || NAMES[k], now: said, plus, next: show(k, then) === said ? null : show(k, then), better: LESS.has(k) ? then < v : then > v,
      from: [...(from.size && MAIN.includes(k) ? [{ name: k === 'attack' ? WEAPONS[now.weapon]?.name || '空手' : '基础', op: show(k, was) }] : []), ...[...from].map(([name, op]) => ({ name, op: op[0] === 'x' ? (op.slice(1) >= 1 ? '+' : '') + Math.round((op.slice(1) - 1) * 100) + '%' : op[0] === '=' ? op.slice(1) : '+' + round(op.slice(1)) }))] };
  });
}

/** Values now, bare, and with d on. */
export function outfitValues(world, d = null) {
  const M = world.modifiers, list = M.list;
  return { list, base: M.preview([]), now: M.preview(list), next: d?.kind === 'gear' && world.equip.slots[d.slot] !== d.id ? world.equip.preview(d) : null };
}

/**
 * hero: the fighter; slots: [id]; names: { slot: name }; portrait(canvas, { looks, yaw, armed, t }), piece(canvas, d, how), tryOn(d):
 * { looks, outfit } with d on; tryLook({ slot, id }): the same with those clothes picked (attire.js); grade(d): { name, color, t, of, words } or null; sound(id, o).
 */
export function createWardrobe({ world, hero, slots, names, esc, portrait = null, piece = null, tryOn = null, tryLook = null, grade = () => null, progress = null, sound = () => {}, reduced = false }) {
  const { equip, items } = world, worn = (s) => (equip.slots[s] ? items.get(equip.slots[s]) : null);
  const tintOf = (d) => grade(d)?.color || (/^#[0-9a-f]{6}$/i.test(d?.look?.tint?.[1]) ? d.look.tint[1] : '#9fc6d0');
  const thumbs = new Map();
  let yaw = .35, spin = 0, gem = .5, shown = null, power = 0, wasWorn = null, box = null, cell = null, raf = 0, last = 0, lit = -9, open = null, lastPaint = 0;
  const now = () => performance.now() / 1000;
  const picked = (c) => (c?.item && items.get(c.item)?.kind === 'gear' ? items.get(c.item) : null);
  const pips = (g) => (g ? `<u class="pips">${'<i class="on"></i>'.repeat(g.t)}${'<i></i>'.repeat(Math.max(0, g.of - g.t))}</u>` : '');
  const art = (d, cls = '') => (piece && d ? `<canvas class="pack-icon piece ${cls}" data-piece="${esc(d.id)}" aria-hidden="true"></canvas>` : itemIcon(d));

  function aside(tab, c) {
    const d = picked(c), v = outfitValues(world, d), rows = statRows(v), at = powerOf(v.now), then = v.next && powerOf(v.next);
    const frame = (s) => { const it = worn(s), g = it && grade(it); return `<button class="socket at-${s}${c?.slot === s ? ' on' : ''}${it ? '' : ' bare'}" data-slot="${s}" style="--grade:${it ? tintOf(it) : '#55768a'}" aria-label="${esc(names[s] + '：' + (it?.name || '空'))}">${it ? art(it) : itemIcon({ slot: s })}${g?.t ? pips(g) : ''}<small>${esc(it?.name || names[s])}</small></button>`; };
    return `<div class="doll">${portrait ? `<canvas class="pack-portrait" role="img" aria-label="${v.next ? '试穿' + esc(d.name) : '当前穿戴'}"></canvas>` : ''}${slots.map(frame).join('')}${v.next && portrait ? '<em class="trying">试穿</em>' : ''}</div>
      <div class="might"><small>战力</small><strong>${shown ?? at}</strong>${then != null && then !== at ? `<b class="${then > at ? 'up' : 'down'}">${then > at ? '▲' : '▼'} ${Math.abs(then - at)}</b>` : ''}${progress ? `<span>${progress.lv} 级${progress.need ? `<i style="--k:${Math.min(1, progress.xp / progress.need)}" title="${esc(reading(progress.xp, progress.need))}"></i>` : ''}</span>` : ''}</div>
      <div class="pack-stats">${rows.map((r) => `<button class="stat${r.next != null ? r.better ? ' up' : ' down' : ''}${open === r.id ? ' open' : ''}" data-stat="${r.id}"><span>${esc(r.name)}</span><strong>${r.next != null ? `${r.now} <q>▸</q> ${r.next}` : r.now}</strong>${r.plus && r.next == null ? `<em>${r.plus}</em>` : ''}${r.from.length ? `<small>${r.from.map((f) => `<i>${esc(f.name)} ${f.op}</i>`).join('')}</small>` : ''}</button>`).join('')}</div>`;
  }
  /** The piece picked, large, to be looked at. */
  function showcase(c) {
    const d = picked(c); if (!d || !piece) return '';
    const g = grade(d);
    return `<div class="exhibit-case" style="--grade:${tintOf(d)}"><canvas class="gem" role="img" aria-label="${esc(d.name)}"></canvas>${g ? `<p><b>${esc(g.name)}</b>${pips(g)}</p>` : d.set ? `<p><b>${esc(d.set.name)}</b></p>` : ''}</div>`;
  }
  const icon = (d) => art(d);
  /** How much more (or less) the whole would be worth with d on. */
  function gain(d) { if (d?.kind !== 'gear') return 0; const v = outfitValues(world, d); return v.next ? powerOf(v.next) - powerOf(v.now) : 0; }

  function drag(el, turn) {
    let x = null;
    el.onpointerdown = (e) => { x = e.clientX; el.setPointerCapture?.(e.pointerId); };
    el.onpointermove = (e) => { if (x == null || !(e.buttons || e.pointerType === 'touch')) return; turn((e.clientX - x) * .014); x = e.clientX; };
    el.onpointerup = el.onpointercancel = () => { x = null; };
  }
  /** The page was drawn again: its canvases are new. */
  function mounted(el, c) {
    if (!el.querySelectorAll) return; // (a page with no drawing: the tests')
    box = el; cell = c;
    for (const o of el.querySelectorAll('canvas.piece')) {
      const d = items.get(o.dataset.piece), key = d.id + ':' + (grade(d)?.t ?? '');
      if (!thumbs.has(key)) { const t = document.createElement('canvas'); piece(t, d, { w: 48, h: 48, tilt: d.slot === 'weapon' ? -.7 : 0, turn: d.slot === 'weapon' ? 0 : .5 }); thumbs.set(key, t); }
      const t = thumbs.get(key); o.width = t.width; o.height = t.height; o.getContext('2d').drawImage(t, 0, 0);
    }
    const stage = el.querySelector('.pack-portrait'), big = el.querySelector('.gem');
    if (stage) drag(stage, (k) => { yaw += k; });
    if (big) drag(big, (k) => { gem += k; });
    power = powerOf(outfitValues(world).now);
    const sig = JSON.stringify([equip.slots, world.state.attire]);
    if (wasWorn != null && sig !== wasWorn) { lit = now(); spin = reduced ? 0 : 1; sound('dress', { up: power >= (shown ?? power) }); }
    wasWorn = sig; shown ??= power;
    paint(true); if (!raf) { last = now(); raf = requestAnimationFrame(loop); }
  }
  function paint(force) {
    const t = now(); if (!force && t - lastPaint < 1 / 20) return; lastPaint = t;
    const d = picked(cell), stage = box.querySelector('.pack-portrait'), big = box.querySelector('.gem');
    const trying = d && equip.slots[d.slot] !== d.id;
    if (stage && portrait) portrait(stage, { ...(cell?.look && tryLook ? tryLook(cell.look) : trying && tryOn ? tryOn(d) : null), yaw: yaw + (1 - (1 - spin) ** 3) * -Math.PI * 2, armed: !d || d.slot === 'weapon' || d.slot === 'off', t: reduced ? 0 : t });
    if (big && d) piece(big, d, { w: 132, h: 112, turn: d.slot === 'weapon' ? Math.sin(gem) * 1.05 : Math.sin(gem) * .8, tilt: d.slot === 'weapon' ? -.72 : 0, fill: .9 });
  }
  function loop() {
    if (!box?.isConnected || box.hidden || !box.querySelector('.might')) { raf = 0; return; }
    raf = requestAnimationFrame(loop);
    const t = now(), dt = Math.min(.05, t - last); last = t;
    if (spin > 0) spin = Math.max(0, spin - dt * 1.5);
    if (!reduced) gem += dt * .7;
    if (shown !== power) {
      const step = Math.max(1, Math.ceil(Math.abs(power - shown) * Math.min(1, dt * 9))); shown = reduced ? power : shown + Math.sign(power - shown) * Math.min(step, Math.abs(power - shown));
      const n = box.querySelector('.might strong'); if (n) n.textContent = shown;
    }
    box.querySelector('.doll')?.classList.toggle('lit', t - lit < .8);
    if (spin > 0 || !reduced) paint(spin > 0);
  }
  return { aside, showcase, icon, gain, mounted, tint: tintOf,
    /** Which number's sources are open (where there is no room for all). */
    tapStat(id) { open = open === id ? null : id; } };
}
