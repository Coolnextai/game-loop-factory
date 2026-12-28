// What gear looks like on the body (plan SC.8): each thing worn is a look, a few boxes on one socket of the
// body. Data, not code: a new weapon or coat is a new entry here (or a `look` on its item), and the hero shows
// it the moment it is put on. The sockets are named places on a frame (bodies.js FRAMES): `hand` is the right
// fist (+y along the thumb, where the blade points), `back` across the back (hilt over the right shoulder,
// +y toward the left hip), `fist` the left hand (+y out along the fingers, +z along the thumb: a bow, a shield), `chest` the middle of the chest (+y up, +z out front), `hip` the left hip.
// No three.js here: the tests check every look and every gear item in node; gear.js draws them.
//
// An item's look: its own `look` (an id here, or { base: id, color }), else by its slot: a weapon looks like
// its weapon (fight.weapon; with none it is a blade), a body piece like a vest, a charm like a charm. Every gear item shows something.
// grip2: a weapon held in two hands has the left hand this far along it from the right fist (figure.js reaches
// the left arm there while it is drawn); with none it is held in one hand.
// Real models come with the asset call (docs/23 §5); until then these boxes stand in, with the same sockets.

import { WEAPONS } from './weapons.js';

// The part it is in a game (parts.js, SU.18): what the hero holds and wears, and how it looks.
export const PART = {
  id: 'gear', name: '武器和装备', group: 'fight', pick: 'always', stage: 'try', components: ['look'], about: '拿什么打、穿什么、挂在身上哪里、长什么样',
  // on its stage (stage.js): everything this game has to hold and wear in the bag (the wheel, Tab, changes the hand),
  // the base's other weapons beside them (empty hands too), and posts to hit
  show: { keys: ['attack', 'wheel', 'lock'], mine: () => false, bag: gearBag, extra: () => [{ kind: 'foe', type: 'dummy', at: [0, 0, 0] }, { kind: 'foe', type: 'dummy', at: [0, 0, 0], id: 'dummy-2' }] },
};
/** The gear stage's bag: the game's own gear, then each weapon of the base it does not use, named so. */
function gearBag({ items }) {
  const gear = items.filter((i) => i.kind === 'gear');
  const used = new Set(gear.map((i) => i.fight?.weapon).filter(Boolean));
  const base = Object.entries(WEAPONS).filter(([id]) => !used.has(id)).map(([id, w]) => ({ id: `base-${id}`, name: `${w.name}（底座有，这局没用）`, kind: 'gear', slot: 'weapon', value: 0, fight: { weapon: id } }));
  const all = [...gear, ...base];
  const hand = all.find((i) => i.slot === 'weapon')?.id;
  return { items: base, bag: all.map((i) => i.id).filter((id) => id !== hand), equip: { weapon: hand } };
}

export const SOCKETS = {
  biped: { hand: 'hand_r', fist: 'hand_l', back: 'spine_03', chest: 'spine_03', hip: 'pelvis' },
};

const STEEL = '#8d969e'; const DARK = '#3a3f45'; const WOOD = '#6b4a2f'; const BRASS = '#b08d3c';
// a part: a box of `size` [x, y, z] centred at `at` in the socket's space, in `color`
const part = (size, at, color) => ({ size, at, color });

export const LOOKS = {
  blade: { name: '刀', socket: 'hand', sheath: 'back', parts: [
    part([0.035, 0.9, 0.08], [0, 0.57, 0], STEEL), part([0.16, 0.035, 0.035], [0, 0.1, 0], DARK), part([0.035, 0.16, 0.035], [0, 0, 0], DARK)] },
  cutlass: { name: '弯刀', socket: 'hand', sheath: 'back', parts: [
    part([0.04, 0.62, 0.11], [0, 0.45, 0.01], STEEL), part([0.04, 0.2, 0.13], [0, 0.84, 0.04], STEEL),
    part([0.12, 0.06, 0.1], [0, 0.11, 0.02], BRASS), part([0.035, 0.16, 0.035], [0, 0, 0], DARK)] },
  // hold: how it is carried when no blow is on (figure.js); lie: how it lies across the back, turned (radians about x, z)
  // and moved in the back's own space (gear.js): a long shaft with its head up, a bow flat against the back
  spear: { name: '长枪', socket: 'hand', sheath: 'back', grip2: 0.55, hold: 'spear', lie: { turn: [0, Math.PI], at: [0, 1.05, 0] }, parts: [
    part([0.04, 2.4, 0.04], [0, 0.75, 0], WOOD), part([0.07, 0.26, 0.025], [0, 2.07, 0], STEEL), part([0.09, 0.05, 0.05], [0, 1.92, 0], DARK)] },
  // a flintlock pistol (SR.2): held in one fist, the grip through it (+y), the barrel out over the knuckles
  // (the hand bone's length, -z here) the way the forearm points; holstered at the hip
  // a bow, in the left fist: the limbs along the thumb's line, the string on the wrist's side (gear.js strings it and lays
  // the arrow on; figure.js draws it)
  bow: { name: '猎弓', socket: 'fist', sheath: 'back', string: [.66, -.2], hold: 'bow', lie: { turn: [Math.PI / 2, 0], at: [0, .38, .14] }, parts: [
    part([.05, .06, .24], [0, 0, 0], DARK), part([.045, .05, .3], [0, -.03, .26], WOOD), part([.045, .05, .3], [0, -.03, -.26], WOOD),
    part([.035, .05, .28], [0, -.12, .52], WOOD), part([.035, .05, .28], [0, -.12, -.52], WOOD)] },
  shield: { name: '盾', socket: 'fist', sheath: 'back', parts: [
    part([.05, .56, .56], [-.07, -.04, 0], WOOD), part([.055, .62, .1], [-.075, -.04, 0], STEEL), part([.09, .16, .16], [-.1, -.04, 0], BRASS)] },
  crossbow: { name: '猎手弩', socket:'hand', sheath:'hip', parts:[
    part([.076,.09,.61],[0,.06,-.13],WOOD), part([.062,.18,.065],[0,-.023,.023],DARK),
    part([.64,.051,.05],[0,.09,-.32],WOOD), part([.04,.034,.58],[0,.117,-.19],BRASS),
    part([.68,.018,.016],[0,.09,-.27],STEEL)] },
  // a staff: held upright in one fist, a stone set in a ring at its head
  staff: { name: '法杖', socket: 'hand', sheath: 'back', grip2: .3, hold: 'staff', lie: { turn: [0, Math.PI], at: [0, .72, 0] }, parts: [
    part([.045, 1.42, .045], [0, .22, 0], WOOD), part([.2, .04, .05], [0, .93, 0], BRASS), part([.04, .24, .05], [-.1, 1.05, 0], BRASS),
    part([.04, .24, .05], [.1, 1.05, 0], BRASS), part([.11, .17, .11], [0, 1.07, 0], '#7fe6ff')] },
  pistol: { name: '燧发手枪', socket: 'hand', sheath: 'hip', parts: [
    part([0.032, 0.032, 0.3], [0, 0.055, -0.13], '#4a4f55'), part([0.04, 0.13, 0.05], [0, -0.02, 0.02], WOOD),
    part([0.03, 0.045, 0.07], [0, 0.06, 0.03], BRASS)] },
  vest: { name: '背心', socket: 'chest', parts: [
    part([0.42, 0.44, 0.27], [0, 0, 0], WOOD), part([0.07, 0.42, 0.01], [0, 0, 0.14], DARK)] },
  charm: { name: '挂件', socket: 'hip', parts: [part([0.07, 0.1, 0.04], [0, 0, 0], BRASS), part([0.01, 0.08, 0.01], [0, 0.08, 0], DARK)] },
};

const BY_SLOT = { off: 'shield', body: 'vest', charm: 'charm' };

/**
 * The looks as a game has them: the base's, with the game's own changes over each (camp.looks: { id: { name?,
 * sheath?, socket?, grip2?, parts? } }, SU.7: the studio's 配置 page; level.js and trip.js carry it, main.js hands
 * it to what the hero wears).
 */
export function looksOf(own = null, looks = LOOKS) {
  if (!own) return looks;
  const out = { ...looks };
  for (const [id, L] of Object.entries(own)) if (looks[id]) out[id] = { ...looks[id], ...L };
  return out;
}

/** The look of an item ({ id, look, color } resolved), or null when it shows nothing (not gear). */
export function lookOf(item, looks = LOOKS) {
  if (!item || item.kind !== 'gear') return null;
  const own = typeof item.look === 'string' ? { base: item.look } : item.look || {};
  const base = own.base || (item.slot === 'weapon' ? item.fight?.weapon || 'blade' : BY_SLOT[item.slot]);
  const L = looks[base];
  if (!L) return null;
  return { id: base, ...L, ...(own.tint ? { tint: own.tint, ...(base === 'vest' ? { trim: 'copper' } : {}) } : {}), parts: own.color ? L.parts.map((p, i) => (i === 0 ? { ...p, color: own.color } : p)) : L.parts };
}

/** The looks of a weapon id in the fight (combat.js WEAPONS keys); bare fists show nothing (null). */
export const BARE = 'fists';
export const weaponLook = (id, looks = LOOKS) => (id === BARE ? null : { id: looks[id] ? id : 'blade', ...(looks[id] || looks.blade) });

/**
 * What the hero wears now, one look per slot: the weapon from the fight (what is really in the hand, which a
 * throw empties), the others from the equip slots. equip: { slot: item id }, items: Map id -> item.
 */
export function wornLooks(equip, items, weaponId, looks = LOOKS) {
  const out = {}; const W = weaponLook(weaponId, looks); if (W) out.weapon = W;
  for (const slot of ['off', 'body', 'charm']) { const L = lookOf(items.get(equip?.[slot]), looks); if (L) out[slot] = L; }
  return out;
}

/** What is wrong with the looks and the gear items: [] when nothing (every gear item shows on a socket the frame has). */
export function checkLooks(items = [], weapons = {}, looks = LOOKS, sockets = SOCKETS.biped) {
  const bad = [];
  for (const [id, L] of Object.entries(looks)) {
    if (!sockets[L.socket]) bad.push(`${id}：没有 ${L.socket} 这个挂点`);
    if (L.sheath && !sockets[L.sheath]) bad.push(`${id}：收起来挂的 ${L.sheath} 没有这个挂点`);
    if (!L.parts?.length) bad.push(`${id}：一块也没有`);
    for (const p of L.parts || []) if (p.size?.length !== 3 || p.at?.length !== 3 || p.size.some((v) => !(v > 0))) bad.push(`${id}：有一块的大小或位置不对`);
  }
  for (const [w, d] of Object.entries(weapons)) if (w !== 'blade' && !d?.bare && !looks[w]) bad.push(`武器 ${w} 没有样子`);
  for (const [id, L] of Object.entries(looks)) if (['hand', 'fist'].includes(L.socket) && L.sheath && !['back', 'hip'].includes(L.sheath)) bad.push(`${id}：拿在手里的收起来只能挂背上或腰上`);
  for (const it of items) if (it.kind === 'gear' && !lookOf(it, looks)) bad.push(`${it.id}（${it.name}）穿上看不见：没有样子`);
  return bad;
}

// What of a look a game can set (the studio, SU.7; config.js): its name, where a weapon hangs when put away, where
// a coat or a charm sits, how far along a two-handed weapon the left hand holds, and its boxes (a field of type
// boxes: each box's size, place and colour; the studio shows the look on a figure, in the hand and put away).
const SOCKET_NAMES = [{ id: 'back', name: '背上' }, { id: 'hip', name: '腰上' }, { id: 'chest', name: '胸前' }];
export const CONFIG = {
  id: 'look', name: '装备的样子', base: 'looks', defaults: LOOKS,
  about: '武器和衣服穿在身上什么样：几块方块各多大、在哪、什么颜色；武器收起来挂背上还是腰上。主角穿上就是这样。',
  store: { kinds: 'looks', all: true, plain: true },
  note: (e) => (['hand', 'fist'].includes(e.base.socket) ? '拿在手里' : `挂在${SOCKET_NAMES.find((x) => x.id === e.now.socket)?.name || e.now.socket}`),
  fields: [
    { k: 'name', name: '名字', type: 'text', max: 10, people: true },
    { k: 'sheath', name: '收起来挂', type: 'choice', options: SOCKET_NAMES.slice(0, 2), people: true, about: '武器收起来挂在哪', if: (e) => ['hand', 'fist'].includes(e.base.socket) },
    { k: 'socket', name: '挂在', type: 'choice', options: SOCKET_NAMES, about: '这件装备穿在哪', if: (e) => !['hand', 'fist'].includes(e.base.socket) },
    { k: 'grip2', name: '左手握在', type: 'number', min: 0.1, max: 1.5, step: 0.05, unit: ' 米', about: '长兵器左手握在离右手多远', if: (e) => !!e.base.grip2 },
    { k: 'parts', name: '方块', type: 'boxes', min: 0.005, max: 3, reach: 3, most: 12, about: '几块方块拼成的样子：size 长宽高、at 离挂点的位置（米；武器的 y 是沿着刀身向前），color 颜色' },
  ],
  // what the studio's preview needs to draw an entry (act/preview.html): the whole look, the draft laid over it
  view: (e) => ({ kind: 'look', look: { id: e.id, name: e.now.name, socket: e.now.socket, sheath: e.now.sheath, grip2: e.now.grip2, parts: e.now.parts } }),
  check: (ctx) => checkLooks(Object.values(ctx.levels).flatMap((s) => s.items || []), {}, looksOf(ctx.camp.looks)).map((x) => `装备的样子：${x}`),
};
