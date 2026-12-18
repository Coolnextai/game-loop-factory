// SU.32, a disposable design trial. Only the actors, pickups and the choice of
// whom to help are local. Inventory transactions and stat changes use the game.
import { createBag, createEquip, itemTable } from '../../src/act/items.js';
import { createModifiers } from '../../src/act/modifiers.js';
import { MOVE } from '../../src/act/controller.js';

export const ITEMS = itemTable([
  { id: 'fruit', name: '灯果', kind: 'consumable', use: [{ heal: 24 }], stack: 4,
    info: '溪边只剩这一枚。你可以吃掉它，也可以走到小鹿身边喂给它。' },
  { id: 'wind', name: '渡风披肩', kind: 'gear', slot: 'body', fight: { staminaMax: '+20' },
    info: '渡口人缝的轻披肩。穿上后能跑得更久。' },
  { id: 'sun', name: '日暮短篷', kind: 'gear', slot: 'body',
    info: '旧篷角还留着松脂的味道。最初穿着的那件。' },
  { id: 'blade', name: '护林短刀', kind: 'gear', slot: 'weapon', fight: { weapon: 'blade' },
    info: '随行的短刀。佩在腰侧，可以卸下收入行囊。' },
]);
export const TARGETS = [
  { id: 'fruit', x: -1.15, z: 1.75, h: 1.05, title: ITEMS.get('fruit').name, verb: '摘下灯果' },
  { id: 'deer', x: 1.82, z: 0.32, h: 2.1, title: '苔角鹿', verb: '照看苔角鹿' },
  { id: 'wind', x: 3.8, z: -3.64, h: 1.68, title: ITEMS.get('wind').name, verb: '拿取披肩' },
];
export const getTarget = (id) => TARGETS.find((it) => it.id === id);
export const REACH = 2.15;
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const inReach = (p, id) => dist(p, getTarget(id)) <= REACH;
export const healAmount = ITEMS.get('fruit').use[0].heal;
export const gain = (unit) => Math.min(healAmount, unit.hpMax - unit.hp);

export function startTrip({ capacity = 4 } = {}) {
  const hero = { hp: 64, hpMax: 100, stamina: 80, staminaMax: 80, x: 0, z: 3.35 };
  const deer = { hp: 18, hpMax: 40 };
  const state = { bag: [], equip: { weapon: 'blade', body: 'sun', charm: null } };
  const taken = new Set();
  let patient = hero;
  const bag = createBag({
    state, items: ITEMS, size: capacity,
    env: () => ({ heal: (n) => { patient.hp = Math.min(patient.hpMax, patient.hp + n); } }),
  });
  const modifiers = createModifiers({
    hero: { T: { ...MOVE } },
    combat: { hero, bare: 'fists', setWeapon(id) { this.weapon = id; } },
  });
  const equip = createEquip({ state, bag, items: ITEMS, modifiers });
  const present = (id) => !!getTarget(id) && !taken.has(id);
  const count = (id) => bag.count(id);
  const worn = (id) => Object.values(equip.slots).includes(id);
  const outcome = () => !taken.has('fruit') ? 'tree' : count('fruit') ? 'held' : deer.hp > 18 ? 'deer' : 'hero';

  function pickup(id) {
    const item = ITEMS.get(id);
    if (!item || !present(id)) return { error: '这里已经没有可拿的东西了' };
    if (!inReach(hero, id)) return { error: '再靠近一些' };
    if (!bag.give(id)) return { error: '行囊已满，先腾出一格' };
    taken.add(id);
    return { message: `${item.name} × 1　已放入行囊`, id };
  }

  function use(who) {
    if (!count('fruit')) return { error: '身上没有灯果' };
    if (who === 'deer' && !inReach(hero, 'deer')) return { error: '需要走到小鹿身边' };
    const target = who === 'deer' ? deer : hero;
    if (!gain(target)) return { error: '生命已满，留着下次用吧' };
    const before = target.hp;
    patient = target;
    try {
      if (!bag.use('fruit')) return { error: '未能使用灯果' };
    } finally { patient = hero; }
    const name = who === 'deer' ? '苔角鹿' : '你';
    return { message: `${name}恢复了 ${target.hp - before} 点生命　灯果已用完`, who, before, after: target.hp };
  }

  function wear(id) {
    const item = ITEMS.get(id);
    if (item?.kind !== 'gear') return { error: '无法穿戴' };
    const old = equip.slots[item.slot];
    if (old === id) {
      if (!equip.off(item.slot)) return { error: '行囊已满，先腾出一格' };
      return { message: `${item.name} 已放回行囊`, id };
    }
    if (old && !bag.fits([[id, -1], [old, 1]])) return { error: '行囊里没有这件装备' };
    if (!equip.put(id)) return { error: '行囊里没有这件装备' };
    return { message: `已装备 ${item.name}${old ? '　' + ITEMS.get(old).name + ' 已放回行囊' : ''}`, id };
  }
  function sort() {
    bag.slots.sort((a, b) => Number(ITEMS.get(b.item).kind === 'consumable') - Number(ITEMS.get(a.item).kind === 'consumable')
      || a.item.localeCompare(b.item, 'en'));
  }
  return { hero, deer, present, count, worn, outcome, state, pickup, use, wear, sort, capacity };
}
