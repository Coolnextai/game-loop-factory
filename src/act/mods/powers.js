// Gameplay module: the hero's great powers (样板关 SP.17, act 3's "终极能力"). A relic with `power` (items.js)
// gives one while it is in the bag:
//   thunder  lightning from the sky on every foe within reach (combat.js cb.thunder): shields are no help
//   slow     the foes' time runs at a third for a few seconds (combat.js cb.foeTime): the hero does not slow
// Both draw on one meter, filled by fighting: a blow that lands, more for a takedown or a foe felled. Thunder
// takes it full; slowing time takes most of it. One button for both (actions.js): U, a tap is thunder and a
// hold slows time (a tap, when thunder is not had); on a phone, the 大招 button, shown once the hero has one.
//
// step(dt, intent): intent.powerPressed, intent.slowPressed; events: power { id, hits?, text }, charged { text }
export const POWERS = {
  max: 100, hit: 12, takedown: 30, felled: 10, // the meter, and what fills it
  thunderCost: 100, slowCost: 60, slowTime: 5, slowRate: 0.3,
};
const NAMES = { thunder: '雷击', slow: '放慢时间' };

export function createPowers({ level, combat, world, tune = {} }) {
  const P = { ...POWERS, ...tune };
  const powerOf = new Map((level.items || []).filter((it) => it.power).map((it) => [it.id, it.power]));
  const events = [];
  let meter = 0; let slowLeft = 0; let wasFull = false;
  const has = (p) => !!world && world.state.bag.some((x) => x.n > 0 && powerOf.get(x.item) === p);
  const ready = (p) => has(p) && meter >= (p === 'thunder' ? P.thunderCost : P.slowCost);

  return {
    events,
    has, ready,
    step(dt, intent = {}) {
      events.length = 0;
      // the fight this step fills the meter (the lightning's own blows do not)
      const fight = combat?.events || [];
      if (!fight.some((e) => e.type === 'thunder')) {
        for (const e of fight) {
          if (e.by !== 'hero') continue;
          if (e.type === 'hit') meter += P.hit; else if (e.type === 'takedown') meter += P.takedown; else if (e.type === 'down') meter += P.felled;
        }
      }
      meter = Math.min(P.max, meter);
      const full = has('thunder') && meter >= P.thunderCost;
      if (full && !wasFull) events.push({ type: 'charged', text: '雷击蓄满了：按 U' });
      wasFull = full;
      if (intent.powerPressed && combat) {
        if (ready('thunder')) {
          meter -= P.thunderCost;
          const hits = combat.thunder();
          events.push({ type: 'power', id: 'thunder', hits, text: hits.length ? `雷击：劈中 ${hits.length} 个` : '雷击：附近没有敌人' });
        } else if (has('thunder')) events.push({ type: 'power-low', text: `雷击还没蓄满（${Math.floor(meter)}%）：打中敌人能蓄` });
      }
      if (intent.slowPressed && combat) {
        if (ready('slow') && slowLeft <= 0) {
          meter -= P.slowCost; slowLeft = P.slowTime; combat.foeTime = P.slowRate;
          events.push({ type: 'power', id: 'slow', text: '沙漏一翻：敌人慢下来了' });
        } else if (has('slow') && slowLeft <= 0) events.push({ type: 'power-low', text: `放慢时间还要蓄到 ${P.slowCost}%（现在 ${Math.floor(meter)}%）` });
      }
      if (slowLeft > 0) {
        slowLeft -= dt;
        if (slowLeft <= 0) { slowLeft = 0; if (combat) combat.foeTime = 1; events.push({ type: 'power-end', id: 'slow' }); }
      }
    },
    reset() { meter = 0; slowLeft = 0; wasFull = false; if (combat) combat.foeTime = 1; events.length = 0; },
    /** (scripts, tests) fill the meter */
    fill(n = P.max) { meter = Math.min(P.max, meter + n); },
    readout: () => ({ meter, slowLeft, thunder: has('thunder'), slow: has('slow') }),
    text() {
      const on = ['thunder', 'slow'].filter(has);
      if (!on.length) return null;
      const keys = { thunder: 'U', slow: has('thunder') ? '长按 U' : 'U' };
      return `大招 ${Math.floor(meter)}%：${on.map((p) => `${NAMES[p]}（${keys[p]}${ready(p) ? '，能用' : ''}）`).join('　')}${slowLeft > 0 ? `　敌人变慢 ${slowLeft.toFixed(1)} 秒` : ''}`;
    },
  };
}

export const MOD = {
  id: 'powers', name: '大招',
  // the part it is in a game (parts.js, SU.18): which group, where it is looked at, and, off, the game without it
  // where it hangs on a game's skeleton (design.js HANG, SC.14): which loop, which line, which sorts of resource it moves, the moment's verbs
  hang: { loop: 'moment', line: 'abilities', verbs: ['fight'], moves: ['relics'], choice: '什么时候放大招', cost: '要先拿到那样东西，放完要等' },
  part: { group: 'hero', stage: 'try', about: '大招：雷击、慢时，拿到某样东西才有', show: { keys: ['power', 'attack'], bag: ({ items }) => ({ bag: items.filter((i) => i.power).map((i) => i.id) }), extra: [{ kind: 'foe', type: 'dummy', at: [0, 0, 0] }] } },
  off: (spec) => (!spec.items ? spec : { ...spec, items: spec.items.map((it) => (it.power ? (({ power, ...q }) => q)(it) : it)) }),
  uses: (level) => (level.items || []).some((it) => it.power),
  create: (ctx) => createPowers(ctx),
  // what a game can set of it (config.js; read as tune over POWERS): how fast the meter fills, what each power takes
  config: {
    about: '大招的能量条怎么涨（打中、撂倒、打倒各涨多少）、雷击和放慢时间各要多少、放慢几秒。', defaults: POWERS,
    fields: [
      { k: 'hit', name: '打中一下涨', type: 'number', min: 1, max: 50, step: 1, int: true },
      { k: 'takedown', name: '撂倒一个涨', type: 'number', min: 1, max: 100, step: 1, int: true },
      { k: 'felled', name: '打倒一个涨', type: 'number', min: 0, max: 100, step: 1, int: true },
      { k: 'thunderCost', name: '雷击要', type: 'number', min: 10, max: 100, step: 5, int: true },
      { k: 'slowCost', name: '放慢时间要', type: 'number', min: 10, max: 100, step: 5, int: true },
      { k: 'slowTime', name: '放慢几秒', type: 'number', min: 1, max: 15, step: 0.5, unit: ' 秒' },
    ],
  },
};
