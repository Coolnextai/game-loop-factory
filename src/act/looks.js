// What gear looks like on the body (plan SC.8): each thing worn is a look, a few boxes on one socket of the
// body. Data, not code: a new weapon or coat is a new entry here (or a `look` on its item), and the hero shows
// it the moment it is put on. The sockets are named places on a frame (bodies.js FRAMES): `hand` is the right
// fist (+y along the thumb, where the blade points), `back` across the back (hilt over the right shoulder,
// +y toward the left hip), `chest` the middle of the chest (+y up, +z out front), `hip` the left hip.
// No three.js here: the tests check every look and every gear item in node; gear.js draws them.
//
// An item's look: its own `look` (an id here, or { base: id, color }), else by its slot: a weapon looks like
// its weapon (fight.weapon; with none it is a blade), a body piece like a vest, a charm like a charm. Every gear item shows something.
// grip2: a weapon held in two hands has the left hand this far along it from the right fist (figure.js reaches
// the left arm there while it is drawn); with none it is held in one hand.
// Real models come with the asset call (docs/23 §5); until then these boxes stand in, with the same sockets.

export const SOCKETS = {
  biped: { hand: 'hand_r', back: 'spine_03', chest: 'spine_03', hip: 'pelvis' },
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
  spear: { name: '长枪', socket: 'hand', sheath: 'back', grip2: 0.55, parts: [
    part([0.04, 2.4, 0.04], [0, 0.75, 0], WOOD), part([0.07, 0.26, 0.025], [0, 2.07, 0], STEEL), part([0.09, 0.05, 0.05], [0, 1.92, 0], DARK)] },
  // a flintlock pistol (SR.2): held in one fist, the grip through it (+y), the barrel out over the knuckles
  // (the hand bone's length, -z here) the way the forearm points; holstered at the hip
  pistol: { name: '燧发手枪', socket: 'hand', sheath: 'hip', parts: [
    part([0.032, 0.032, 0.3], [0, 0.055, -0.13], '#4a4f55'), part([0.04, 0.13, 0.05], [0, -0.02, 0.02], WOOD),
    part([0.03, 0.045, 0.07], [0, 0.06, 0.03], BRASS)] },
  vest: { name: '背心', socket: 'chest', parts: [
    part([0.42, 0.44, 0.27], [0, 0, 0], WOOD), part([0.07, 0.42, 0.01], [0, 0, 0.14], DARK)] },
  charm: { name: '挂件', socket: 'hip', parts: [part([0.07, 0.1, 0.04], [0, 0, 0], BRASS), part([0.01, 0.08, 0.01], [0, 0.08, 0], DARK)] },
};

const BY_SLOT = { body: 'vest', charm: 'charm' };

/** The look of an item ({ id, look, color } resolved), or null when it shows nothing (not gear). */
export function lookOf(item) {
  if (!item || item.kind !== 'gear') return null;
  const own = typeof item.look === 'string' ? { base: item.look } : item.look || {};
  const base = own.base || (item.slot === 'weapon' ? item.fight?.weapon || 'blade' : BY_SLOT[item.slot]);
  const L = LOOKS[base];
  if (!L) return null;
  return { id: base, ...L, parts: own.color ? L.parts.map((p, i) => (i === 0 ? { ...p, color: own.color } : p)) : L.parts };
}

/** The looks of a weapon id in the fight (combat.js WEAPONS keys); bare fists show nothing (null). */
export const BARE = 'fists';
export const weaponLook = (id) => (id === BARE ? null : { id: LOOKS[id] ? id : 'blade', ...(LOOKS[id] || LOOKS.blade) });

/**
 * What the hero wears now, one look per slot: the weapon from the fight (what is really in the hand, which a
 * throw empties), the others from the equip slots. equip: { slot: item id }, items: Map id -> item.
 */
export function wornLooks(equip, items, weaponId) {
  const out = {}; const W = weaponLook(weaponId); if (W) out.weapon = W;
  for (const slot of ['body', 'charm']) { const L = lookOf(items.get(equip?.[slot])); if (L) out[slot] = L; }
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
  for (const it of items) if (it.kind === 'gear' && !lookOf(it)) bad.push(`${it.id}（${it.name}）穿上看不见：没有样子`);
  return bad;
}
