// The weapons at hand on a computer: a row at the foot of the screen, one place each, always in the same order, so a
// number is always the same weapon. A number takes it up, the mouse wheel goes to the next (Alt and the wheel: the
// view nearer or further). It is the wheel's own choice made quicker (wheel.js applyChoice), not a second inventory.
import { itemIcon } from './loadout.js';
import { weaponOf } from './wheel.js';

const HINTS = { bow: '右键瞄准 · 按住左键拉弓', spear: '按住左键举矛 · 松手投出', staff: '左键施法 · 不用瞄准' };
export const NOTCH = .14; // s: a turn of the wheel swaps once however many clicks a touchpad makes of it

/** Every weapon carried, worn or in the bag, in the order the game lists its items; one thrown (flung) keeps its place till it is fetched. */
export function armsOf({ bag, equip, items }, flung = []) {
  const worn = equip.slots.weapon;
  return [...items.values()].filter((d) => d.kind === 'gear' && d.slot === 'weapon' && (d.id === worn || bag.count(d.id) > 0 || flung.includes(d.id)))
    .map((d) => ({ kind: 'weapon', item: d.id, name: d.name, weapon: weaponOf(d), worn: d.id === worn, ...(d.id !== worn && !bag.count(d.id) ? { flung: true } : {}) }));
}
/** The next one round (dir 1 or -1); with none in the hand, the first or the last. Null: nothing to change to. */
export function nextArm(all, dir) {
  const list = all.filter((a) => !a.flung);
  if (!list.length || (list.length === 1 && list[0].worn)) return null;
  const at = list.findIndex((a) => a.worn);
  return at < 0 ? list[dir > 0 ? 0 : list.length - 1] : list[(at + dir + list.length) % list.length];
}

export function createArmsBar({ items, onPick }) {
  const root = document.createElement('div'); root.className = 'hud armsbar'; root.hidden = true;
  root.setAttribute('role', 'group'); root.setAttribute('aria-label', '武器');
  const row = document.createElement('div'), line = document.createElement('p'); root.append(line, row); document.body.append(root);
  let shown = '', worn, tell = 0, list = [];
  row.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) { b.blur(); onPick(list[Number(b.dataset.i)]); } });
  return {
    root,
    show(arms, dt = 0) {
      root.hidden = !arms?.length; if (root.hidden) return;
      list = arms;
      const now = arms.find((a) => a.worn), key = JSON.stringify(arms);
      if (worn !== now?.item) { worn = now?.item; tell = 5; line.textContent = now ? now.name + (HINTS[now.weapon] ? ' · ' + HINTS[now.weapon] : '') : '空手'; }
      tell = Math.max(0, tell - dt); line.classList.toggle('on', tell > 0);
      if (key === shown) return;
      shown = key;
      row.replaceChildren(...arms.map((a, i) => {
        const b = document.createElement('button'); b.type = 'button'; b.dataset.i = i; b.title = a.name;
        b.setAttribute('aria-label', a.name); b.setAttribute('aria-pressed', String(a.worn)); if (a.flung) b.dataset.flung = '';
        b.innerHTML = itemIcon(items.get(a.item)) + '<kbd>' + (i + 1) + '</kbd>';
        return b;
      }));
    },
  };
}
