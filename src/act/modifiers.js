// Modifiers: the base's numbers changed by where they come from (a card picked, later gear worn, a
// potion for a while, a zone stood in). One list for the hero; each modifier names its source and
// what it changes, every change one of 'x1.5' (times), '+1' (plus), '=2' (set):
//   { id: 'feather', name: '羽落', from: 'card', move: { apexTime: 'x1.7' }, fight: { dmgMul: 'x1.5' } }
// move: the hero's tuning (controller.js MOVE, and airJumps, hookAir); fight: the hero's fighter
// (dmgMul, staminaMax, hpMax). The numbers are worked out again from the base whenever the list
// changes, so taking a modifier off gives the base back.
import { MOVE } from './movement.js';
import { WEAPONS, SHIELDS, handsOf } from './weapons.js';

const FIGHT = ['dmgMul', 'staminaMax', 'hpMax', 'rangedMul', 'elementMul', 'castCost', 'stealth', 'ambush', 'petMul', 'patrols'];
// Those that belong to one way of playing: shots, elements, a cast's stamina, how far off a guard sees the hero, a
// blow from behind on something big, the companions' blows, how many of them walk the rounds.
const WAYS = { rangedMul: 1, elementMul: 1, castCost: 1, stealth: 1, ambush: 1, petMul: 1, patrols: 0 };

/** The value after one change ('x1.5', '+1', '=2'). */
export function change(v, op) {
  const n = Number(String(op).slice(1));
  if (!Number.isFinite(n)) throw new Error(`a change should be x<number>, +<number> or =<number>, not ${op}`);
  const k = String(op)[0];
  if (k === 'x') return v * n;
  if (k === '+') return v + n;
  if (k === '=') return n;
  throw new Error(`a change should be x<number>, +<number> or =<number>, not ${op}`);
}

/** Problems with a modifier as data (unknown numbers, bad changes); empty when it is fine. */
export function checkModifier(m, weapons = WEAPONS) {
  const out = [];
  if (!m?.id || !m?.name) out.push('a modifier needs an id and a name');
  for (const [k, op] of Object.entries(m?.move || {})) {
    if (!(k in MOVE)) out.push(`${m.id}: move.${k} is not a number of the hero's movement`);
    try { change(1, op); } catch (e) { out.push(`${m.id}: move.${k}: ${e.message}`); }
  }
  for (const [k, op] of Object.entries(m?.fight || {})) {
    // a weapon is a name, not a change: what the hero holds while this is on (combat.js WEAPONS)
    if (k === 'weapon') { if (!Object.hasOwn(weapons, op)) out.push(`${m.id}: fight.weapon is one of ${Object.keys(weapons).join(', ')}, not ${op}`); continue; }
    if (k === 'shield') { if (!(op in SHIELDS)) out.push(`${m.id}: fight.shield is one of ${Object.keys(SHIELDS).join(', ')}, not ${op}`); continue; }
    if (!FIGHT.includes(k)) out.push(`${m.id}: fight.${k} should be one of weapon, ${FIGHT.join(', ')}`);
    try { change(1, op); } catch (e) { out.push(`${m.id}: fight.${k}: ${e.message}`); }
  }
  return out;
}

// what the numbers are called, in words (gear in the bag panel, panel.js); one not named here shows its key
export const NAMES = {
  rangedMul: '弓箭和法杖伤害', elementMul: '元素伤害', castCost: '法杖体力', stealth: '被看见的距离', ambush: '背刺大怪', petMul: '伙伴伤害', patrols: '巡逻名额',
  dmgMul: '伤害', staminaMax: '体力上限', hpMax: '血量上限', walk: '走速', run: '跑速', sprint: '冲刺速度', crouchSpeed: '蹲走速度',
  jumpHeight: '跳跃高度', apexTime: '滞空', fallMul: '下落加速', maxFall: '最快下落', airJumps: '空中跳跃次数', hookAir: '空中钩索次数',
  airAccel: '空中转向', turnRun: '跑动转向', turnStill: '站着转身', climb: '攀爬速度', swim: '游速', swimFast: '快游速度', dive: '下潜速度', breath: '憋气',
};
// which of the hero's verbs each number belongs to (SC.14): a card is read by what it changes, not by its name,
// so a card that only changes the jump is a jumping card in any game (design.js checks it against the game's
// moment verbs). Every fight number belongs to fighting.
const VERB = {
  walk: 'run', run: 'run', sprint: 'run', runUp: 'run', turnRun: 'run', turnStill: 'run', crouchSpeed: 'sneak',
  jumpHeight: 'jump', apexTime: 'jump', fallMul: 'jump', maxFall: 'jump', airJumps: 'jump', airAccel: 'jump',
  hookAir: 'hook', climb: 'climb', swim: 'swim', swimFast: 'swim', dive: 'swim', breath: 'swim',
};
/** The verbs a modifier (a card) makes stronger: its own `verbs` if it says, else read from what it changes. */
export function verbsOf(m) {
  if (m?.verbs) return m.verbs;
  return [...new Set([...Object.keys(m?.move || {}).map((k) => VERB[k]).filter(Boolean), ...(Object.keys(m?.fight || {}).length ? ['fight'] : [])])];
}

/** A modifier's (or gear's) changes in words: ['伤害 ×1.3', '血量上限 +5']. */
export function describeChanges(m) {
  const say = (k, op) => { const s = String(op); if (k === 'weapon') return `武器 ${WEAPONS[op]?.name || op}${handsOf(WEAPONS[op]) > 1 ? '（双手）' : ''}`; if (k === 'shield') return `挡箭，挡住耗体力 ×${SHIELDS[op]?.cost ?? 1}`; return `${NAMES[k] || k} ${s[0] === 'x' ? '×' : s[0] === '=' ? '= ' : '+'}${s.slice(1)}`; };
  // a weapon brings its feel on the movement with it (SC.8): said right after its name
  const feel = Object.entries(WEAPONS[m?.fight?.weapon]?.feel?.move || {});
  return [...Object.entries(m?.fight || {}).flatMap(([k, op]) => (k === 'weapon' ? [[k, op], ...feel] : [[k, op]])), ...Object.entries(m?.move || {})].map(([k, op]) => say(k, op));
}

export function createModifiers({ hero, combat = null }) {
  const weapons = combat?.weapons || WEAPONS;
  const baseMove = { ...hero.T };
  const H = combat?.hero || null;
  const baseFight = H ? { ...WAYS, dmgMul: 1, staminaMax: H.staminaMax, hpMax: H.hpMax } : null;
  const list = [];

  function values(active) {
    const move = { ...baseMove };
    const fight = baseFight && { ...baseFight };
    for (const m of active) {
      for (const [k, op] of Object.entries(m.move || {})) move[k] = change(move[k], op);
      if (fight) for (const [k, op] of Object.entries(m.fight || {})) fight[k] = k === 'weapon' || k === 'shield' ? op : change(fight[k], op);
    }
    const weapon = fight?.weapon ?? combat?.bare ?? 'blade';
    const shield = fight?.shield ?? null;
    if (fight) {
      delete fight.weapon; delete fight.shield;
      for (const [k, op] of Object.entries(weapons[weapon]?.feel?.move || {})) move[k] = change(move[k], op);
    }
    return { move, fight, weapon, shield };
  }

  function apply() {
    const { move, fight, weapon, shield } = values(list);
    Object.assign(hero.T, move);
    if (H) {
      // blood keeps its share of the most: armour put on in the middle of a fight brings its share,
      // and taking it off and on again gives none back
      const was = H.hpMax;
      combat.setWeapon(weapon); combat.setShield?.(shield);
      Object.assign(H, fight);
      H.stamina = Math.min(H.stamina, H.staminaMax);
      if (H.hpMax !== was && H.hp > 0) H.hp = Math.min(H.hpMax, H.hp * H.hpMax / was);
    }
  }

  return {
    list,
    // Read the result of a prospective loadout without changing the hero, ammo or event stream.
    preview: values,
    /** Adds a modifier (one with the same id is replaced). */
    add(m) {
      const bad = checkModifier(m, weapons);
      if (bad.length) throw new Error(bad.join('; '));
      const i = list.findIndex((x) => x.id === m.id);
      if (i >= 0) list.splice(i, 1);
      list.push(m); apply();
    },
    remove(id) { const i = list.findIndex((x) => x.id === id); if (i >= 0) { list.splice(i, 1); apply(); } },
    /** Takes every modifier off, or only those from one source ('card'). */
    clear(from) { for (let i = list.length - 1; i >= 0; i--) if (!from || list[i].from === from) list.splice(i, 1); apply(); },
    has: (id) => list.some((x) => x.id === id),
    /** Applies the list again (after what it reads changed: the bare hand, world.js). */
    refresh: apply,
  };
}
