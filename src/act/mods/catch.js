// Gameplay: creatures to catch (样板关 SP.19, docs/22 §4 layer 3: "加个捉精灵"). A foe with catch: <item id>
// is a creature: its kind has critter: true (combat.js: it never fights, it runs from the hero, and worn
// down it is never killed but stands dazed for a few seconds). Dazed, F next to it catches it: it is gone
// and the item is in the bag (a bounty can ask for it: goal { has }); asleep counts as dazed. A creature
// that comes to its senses runs again.
//   level: foes [{ kind: 'foe', type: <a kind with critter: true>, catch: <item id>, ... }]
//   events: { type: 'caught', id, item, text }, { type: 'loose', id, text } (F on one still on its feet),
//           { type: 'full', id, item, text } (the bag full: it stays)
export const CATCH = { reach: 1.9 };
const hyp = (x, z) => Math.sqrt(x * x + z * z);

export function createCatch({ level, hero, combat, world, react }) {
  if (!combat || !world) throw new Error('catching needs the fight and the world');
  const ids = new Map(level.foes.filter((f) => f.catch).map((f) => [f.id, f.catch]));
  const bag = world.bag;
  for (const item of new Set(ids.values())) if (!bag.def(item)) throw new Error(`a creature to catch is the item ${item}, which the game has no definition for`);
  const events = [];
  const caught = new Set();
  let partners;
  const live = () => combat.foes.filter((f) => (ids.has(f.id) || f.pet) && !caught.has(f.id)
    && !f.gone && !f.dormant && (!react || react.has(f, 'catchable')));
  const near = () => {
    let best = null; let d0 = CATCH.reach;
    for (const f of live()) {
      if (f.obscured) continue;
      const d = hyp(f.ch.feet[0] - hero.feet[0], f.ch.feet[2] - hero.feet[2]);
      if (d < d0 && Math.abs(f.ch.feet[1] - hero.feet[1]) < 2) { d0 = d; best = f; }
    }
    return best ? { f: best, d: d0 } : null;
  };
  const name = (f) => f.pet ? f.name : bag.def(ids.get(f.id)).name;
  return {
    events,
    join(mods) { partners = mods.find((m) => m.recruit); },
    step(dt, intent) {
      events.length = 0;
      if (!intent.talkPressed) return;
      const n = near(); if (!n) return;
      const f = n.f;
      if (!(f.dazed > 0) && !f.asleep) { events.push({ type: 'loose', id: f.id, text: `${name(f)}还精神着，先打晕它` }); return; }
      const item = ids.get(f.id);
      if (f.pet) {
        if (!partners?.recruit(f)) { events.push({ type: 'cannot', id: f.id, text: '这只伙伴没能入队' }); return; }
      } else if (!bag.give(item, 1, { id: f.id })) { events.push({ type: 'full', id: f.id, item, text: '背包满了，装不下' }); return; }
      caught.add(f.id);
      f.gone = true; f.ch.collider.setEnabled(false);
      if (combat.lock === f) combat.lock = null;
      const result = f.pet ? { id: f.id, partner: f.type } : { id: f.id, item };
      world.emit('caught', result);
      events.push({ type: 'caught', ...result, text: f.pet ? partners.welcome?.(f.id) || `${name(f)}入队了` : `捉住了${name(f)}` });
    },
    reach() { const n = near(); return n ? n.d : Infinity; },
    spot() { const n = near(); return n ? { at: n.f.ch.feet, h: 1.4 } : null; },
    act() { return '捉住'; },
    reset() { caught.clear(); },
    readout() { return { caught: [...caught], left: live().map((f) => ({ id: f.id, dazed: f.dazed > 0 })) }; },
    text() { const l = live(); return l.length ? `还有 ${l.length} 只可以捉` : ''; },
  };
}

export const MOD = {
  id: 'catch', name: '捉精灵',
  // the part it is in a game (parts.js, SU.18): which group, where it is looked at, and, off, the game without it
  // where it hangs on a game's skeleton (design.js HANG, SC.14): which loop, which line, which sorts of resource it moves, the moment's verbs
  hang: { loop: 'moment', verbs: ['fight'], moves: ['goods'], choice: '打晕了捉活的，还是直接打倒', cost: '要追上它、下手要轻', answer: '它们会跑，挨了打会逃' },
  part: { group: 'play', stage: 'try', show: { keys: ['attack', 'use'], onMap: (s) => s.pieces?.some((p) => p.catch || p.pet), mine: (p) => !!(p.catch || p.pet),
    fields: (s) => s.pets ? { pets: s.pets } : {} }, about: '打晕或趁睡着按 F 捉。悬赏猎物进背包，能入队的进伙伴名册' },
  off: (spec) => ({ ...spec, pieces: (spec.pieces || []).filter((p) => !(p.kind === 'foe' && (p.catch || p.pet))) }),
  uses: (level) => level.foes.some((f) => f.catch || f.pet), create: (ctx) => createCatch(ctx),
};
