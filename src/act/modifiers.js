// Modifiers: the base's numbers changed by where they come from (a card picked, later gear worn, a
// potion for a while, a zone stood in). One list for the hero; each modifier names its source and
// what it changes, every change one of 'x1.5' (times), '+1' (plus), '=2' (set):
//   { id: 'feather', name: '羽落', from: 'card', move: { apexTime: 'x1.7' }, fight: { dmgMul: 'x1.5' } }
// move: the hero's tuning (controller.js MOVE, and airJumps, hookAir); fight: the hero's fighter
// (dmgMul, staminaMax, hpMax). The numbers are worked out again from the base whenever the list
// changes, so taking a modifier off gives the base back.
import { MOVE } from './controller.js';

const FIGHT = ['dmgMul', 'staminaMax', 'hpMax'];

/** The value after one change ('x1.5', '+1', '=2'). */
function change(v, op) {
  const n = Number(String(op).slice(1));
  if (!Number.isFinite(n)) throw new Error(`a change should be x<number>, +<number> or =<number>, not ${op}`);
  const k = String(op)[0];
  if (k === 'x') return v * n;
  if (k === '+') return v + n;
  if (k === '=') return n;
  throw new Error(`a change should be x<number>, +<number> or =<number>, not ${op}`);
}

/** Problems with a modifier as data (unknown numbers, bad changes); empty when it is fine. */
export function checkModifier(m) {
  const out = [];
  if (!m?.id || !m?.name) out.push('a modifier needs an id and a name');
  for (const [k, op] of Object.entries(m?.move || {})) {
    if (!(k in MOVE)) out.push(`${m.id}: move.${k} is not a number of the hero's movement`);
    try { change(1, op); } catch (e) { out.push(`${m.id}: move.${k}: ${e.message}`); }
  }
  for (const [k, op] of Object.entries(m?.fight || {})) {
    if (!FIGHT.includes(k)) out.push(`${m.id}: fight.${k} should be one of ${FIGHT.join(', ')}`);
    try { change(1, op); } catch (e) { out.push(`${m.id}: fight.${k}: ${e.message}`); }
  }
  return out;
}

export function createModifiers({ hero, combat = null }) {
  const baseMove = { ...hero.T };
  const H = combat?.hero || null;
  const baseFight = H ? { dmgMul: 1, staminaMax: H.staminaMax, hpMax: H.hpMax } : null;
  const list = [];

  function apply() {
    const move = { ...baseMove };
    const fight = baseFight && { ...baseFight };
    for (const m of list) {
      for (const [k, op] of Object.entries(m.move || {})) move[k] = change(move[k], op);
      if (fight) for (const [k, op] of Object.entries(m.fight || {})) fight[k] = change(fight[k], op);
    }
    Object.assign(hero.T, move);
    if (H) {
      // blood keeps its share of the most: armour put on in the middle of a fight brings its share,
      // and taking it off and on again gives none back
      const was = H.hpMax;
      Object.assign(H, fight);
      H.stamina = Math.min(H.stamina, H.staminaMax);
      if (H.hpMax !== was && H.hp > 0) H.hp = Math.min(H.hpMax, H.hp * H.hpMax / was);
    }
  }

  return {
    list,
    /** Adds a modifier (one with the same id is replaced). */
    add(m) {
      const bad = checkModifier(m);
      if (bad.length) throw new Error(bad.join('; '));
      const i = list.findIndex((x) => x.id === m.id);
      if (i >= 0) list.splice(i, 1);
      list.push(m); apply();
    },
    remove(id) { const i = list.findIndex((x) => x.id === id); if (i >= 0) { list.splice(i, 1); apply(); } },
    /** Takes every modifier off, or only those from one source ('card'). */
    clear(from) { for (let i = list.length - 1; i >= 0; i--) if (!from || list[i].from === from) list.splice(i, 1); apply(); },
    has: (id) => list.some((x) => x.id === id),
  };
}
