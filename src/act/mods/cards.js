// Gameplay: picking cards (肉鸽选卡, docs/19). An altar (a spot { kind: 'altar' }) offers `offer`
// cards from its pool when the hero stands by it and presses talk (F, the 说 button); one is picked
// (1/2/3, a click or a tap) and becomes a modifier on the hero (modifiers.js) for the rest of the run.
// The page waits while the choice is open. A card is data, so a level (and later the model) can
// bring its own in level.cards: { id, name, text, move?, fight? }.
//   altar { kind: 'altar', id, at, yaw, pool?: [card ids], reset?: true (offers "clear all"),
//           when?: a condition (rules.js; dark until it holds: a room's reward is { down: [its foes] }),
//           once?: true (one pick, then spent) }
import { createModifiers, verbsOf } from '../modifiers.js';
import { checkCond, test, envOf } from '../rules.js';

export const CARDS = [
  { id: 'feather', name: '羽落', text: '跳起来更慢、落下更慢，像羽毛', move: { apexTime: 'x1.7', fallMul: 'x0.6', maxFall: 'x0.45' } },
  { id: 'moon', name: '月面', text: '重力只剩三分之一，一跳很高很久', move: { jumpHeight: 'x1.5', apexTime: 'x2.2', fallMul: 'x0.5', airAccel: 'x1.6' } },
  { id: 'spring', name: '弹簧腿', text: '跳得高八成', move: { jumpHeight: 'x1.8' } },
  { id: 'double', name: '二段跳', text: '空中能再跳一次', move: { airJumps: '+1' } },
  { id: 'wind', name: '疾风', text: '跑和冲刺快三成，起步更快', move: { run: 'x1.3', sprint: 'x1.3', runUp: 'x0.7' } },
  { id: 'rope', name: '飞索', text: '空中多钩两次', move: { hookAir: '+2' } },
  { id: 'heavy', name: '重手', text: '每一下伤害多六成', fight: { dmgMul: 'x1.6' } },
  { id: 'stout', name: '体魄', text: '体力多六十', fight: { staminaMax: '+60' } },
];
export const CARD_RULES = { reach: 2.4, offer: 3, size: [1.2, 1, 1.2] };

export function createCards({ phys, level, hero, combat = null, world = null, tune = {} }) {
  const R = { ...CARD_RULES, ...tune };
  const modifiers = world?.modifiers || createModifiers({ hero, combat }); // the hero's one list: cards and gear (world.js)
  const held = () => modifiers.list.filter((m) => m.from === 'card');
  const pool = new Map([...CARDS, ...(level.cards || [])].map((c) => [c.id, c]));
  const altars = level.spots.filter((s) => s.kind === 'altar').map((s, n) => ({ ...s, used: 0, n }));
  for (const a of altars) phys.addBox({ tag: 'altar', id: a.id, nohook: true }, a.at, R.size.map((v) => v / 2), a.yaw);
  for (const a of altars) for (const id of a.pool || []) if (!pool.has(id)) throw new Error(`altar ${a.id}: no card ${id}`);
  const foes = combat ? new Set(combat.foes.map((f) => f.id)) : undefined;
  for (const a of altars) if (a.when) { const bad = checkCond(a.when, { foes, items: world && new Set(world.items.keys()) }, `altar ${a.id}`); if (bad.length) throw new Error(bad.join('; ')); }
  const env = envOf({ world, combat });
  // ready, locked (its condition does not hold yet: foes of its room still standing) or spent (a once altar picked from)
  const stateOf = (a) => (a.once && a.used > 0 ? 'spent' : a.when && !test(a.when, env) ? 'locked' : 'ready');
  for (const a of altars) a.was = stateOf(a);
  let open = null; // { altar, options: [card], reset }
  const events = [];

  const dist = (a) => (Math.abs(hero.feet[1] - a.at[1]) > 1.6 ? Infinity : Math.hypot(hero.feet[0] - a.at[0], hero.feet[2] - a.at[2]));
  const near = () => altars.find((a) => dist(a) <= R.reach) || null;
  // the next `offer` cards of the pool not held yet, going round it: each visit, and each altar
  // after the first, shows others
  function offerOf(a) {
    const ids = (a.pool || [...pool.keys()]).filter((id) => !modifiers.has(id));
    const k = ids.length ? ((a.used + a.n) * R.offer) % ids.length : 0;
    return [...ids.slice(k), ...ids.slice(0, k)].slice(0, R.offer).map((id) => pool.get(id));
  }

  function readout() {
    const a = near();
    return {
      near: a && !open ? { id: a.id, name: a.name || '选卡台', state: stateOf(a) } : null,
      choice: open && {
        title: open.altar.name || '选一张卡',
        options: [...open.options.map((c) => ({ id: c.id, name: c.name, text: c.text })), ...(open.reset ? [{ id: 'clear', name: '清掉所有卡', text: '回到底座本来的样子' }] : [])],
      },
      cards: held().map((m) => ({ id: m.id, name: m.name })),
    };
  }

  return {
    modifiers, events, readout,
    /** How near the hero is to an altar F would open (0 while a choice is open), Infinity: none (mods/index.js). */
    spot() { const a = near(); return a ? { at: a.at, h: 1.8 } : null; },
    reach() { if (open) return 0; const a = near(); return a && stateOf(a) === 'ready' ? dist(a) : Infinity; },
    /** F's word for the touch button (mods/index.js fAction). */
    act() { return '选卡'; },
    step(dt, { talkPressed = false } = {}) {
      events.length = 0;
      for (const b of altars) {
        const st = stateOf(b);
        if (b.was === 'locked' && st === 'ready') events.push({ type: 'altar-ready', id: b.id, text: `${b.name || '选卡台'}亮了` });
        b.was = st;
      }
      if (open) { if (dist(open.altar) > R.reach * 2) open = null; return; }
      const a = near();
      if (a && talkPressed && stateOf(a) === 'ready') {
        const options = offerOf(a);
        if (options.length) open = { altar: a, options, reset: !!a.reset && held().length > 0 };
      }
    },
    /** Picks option i of the open choice; false when there is none. */
    choose(i) {
      if (!open) return false;
      const n = open.options.length;
      if (i >= 0 && i < n) {
        const c = open.options[i];
        modifiers.add({ ...c, from: 'card' });
        events.push({ type: 'card', id: c.id, text: `拿到卡：${c.name}` });
      } else if (open.reset && i === n) {
        modifiers.clear('card');
        events.push({ type: 'cards-cleared', text: '卡都清掉了' });
      } else return false;
      open.altar.used += 1; open = null;
      return true;
    },
    cancel() { open = null; },
    /** The level as it starts: no cards held (gear stays on), every altar unused. */
    reset() { modifiers.clear('card'); open = null; events.length = 0; for (const a of altars) { a.used = 0; a.was = stateOf(a); } },
    text() {
      const names = held().map((m) => m.name).join('、');
      return names ? `卡：<b>${names}</b>` : near() ? '卡：走到选卡台前按 F 选一张' : '';
    },
    /** Each altar's state, for checks and the player: { id: 'ready' | 'locked' | 'spent' }. */
    states() { return Object.fromEntries(altars.map((a) => [a.id, stateOf(a)])); 
    },
    shapes: () => altars.map((a) => ({ type: 'altar', id: a.id, at: a.at, yaw: a.yaw, size: R.size, open: open?.altar === a, state: stateOf(a) })),
  };
}

export const MOD = {
  id: 'cards', name: '选卡',
  // the part it is in a game (parts.js, SU.18): which group, where it is looked at, and, off, the game without it
  // where it hangs on a game's skeleton (design.js HANG, SC.14): which loop, which line, which sorts of resource it moves, the moment's verbs
  hang: {
    loop: 'run', line: 'cards', moves: ['cards'], choice: '这一回带哪张卡：换一种打法', cost: '一次只能挑一张；这一回过完就清空',
    // the verbs its cards make stronger, read from what the base's cards change (a game's own cards say theirs: content)
    grows: [...new Set(CARDS.flatMap((c) => verbsOf(c)))],
    // its content (SC.14): the cards its altars in a level offer, each with the verbs it makes stronger (read from what it changes)
    content: (spec) => {
      const pool = new Map([...CARDS, ...(spec.cards || [])].map((c) => [c.id, c]));
      const ids = [...new Set((spec.pieces || []).filter((p) => p.kind === 'altar').flatMap((a) => a.pool || [...pool.keys()]))];
      return ids.filter((id) => pool.has(id)).map((id) => ({ id, name: pool.get(id).name, verbs: verbsOf(pool.get(id)) }));
    },
  },
  part: { group: 'play', stage: 'try', show: { keys: ['use'] }, about: '选卡台：打完一处挑一张卡，让主角变强' },
  off: (spec) => ({ ...spec, pieces: (spec.pieces || []).filter((p) => p.kind !== 'altar') }),
  uses: (level) => level.spots.some((s) => s.kind === 'altar'),
  create: (ctx) => createCards(ctx),
  // what a game can set of it (config.js; read as tune over CARD_RULES)
  config: {
    about: '祭坛一次给你几张卡选、离多近能选。', defaults: CARD_RULES,
    fields: [
      { k: 'offer', name: '一次给几张', type: 'number', min: 1, max: 5, step: 1, int: true },
      { k: 'reach', name: '多近能选', type: 'number', min: 1.2, max: 4, step: 0.1, unit: ' 米' },
    ],
  },
};
