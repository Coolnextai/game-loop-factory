// Properties and reactions (plan SB.1, docs/28 §4.1): the rule layer the things of every gameplay meet on. Anything
// in a level has a few properties (it stuns, it can be caught, it fears fire, only a blast breaks it...); anything
// done or put gives off a stimulus (a blast, a fire, a draught...); one table says what any thing with a property
// does when a stimulus reaches it. A gameplay writes its things as properties, not as its own special cases, so a
// thing of one gameplay meets the things of another with no line written for the pair: a blast reaches a creature
// that stuns, the creature is dazed, and a dazed creature can be caught (mods/catch.js) — "扔炸弹炸精灵" (the user,
// 12-16) with nothing written for bombs and creatures.
//
//   PROPS      what a thing can be; most are read off what a kind already says (propsOfFoe), a kind can add more
//              with props: [...]
//   STIMULI    what can reach a thing: once (a blast: emit) or for as long as it lasts (a fire: source)
//   DOES       what a reaction does (the runtime below does it)
//   REACTIONS  { on: stimulus, has: property, does, far? }: any thing with `has` that `on` reaches does `does`;
//              far: it reaches as far as the stimulus is heard or seen (a blast's bang, a fire's glow), not just
//              its own reach. A game adds rules of its own in level.react (the same shape, checked).
// No three.js, no Rapier: the check and the words for the model run in node.

export const PROPS = {
  living: { name: '活着', about: '会被炸伤、烧伤' },
  stuns: { name: '会晕', about: '被炸到会晕倒一会儿；首领和钉在原地的不会' },
  catchable: { name: '能捉', about: '晕倒或睡着的时候走过去按 F 就能捉走' },
  ears: { name: '有耳朵', about: '在站岗的守卫：听得见响声，会过来查看' },
  sleeps: { name: '会被迷倒', about: '喝了或闻了迷药会睡着；首领不会' },
  fearsFire: { name: '怕火', about: '离火太近会被烧' },
  seeksFire: { name: '扑火', about: '远远看见火就扑过去（扑火又怕火的，扑过去就被烧）' },
  bombOnly: { name: '只有炸得开', about: '刀砍不动的墙或门，炸药一炸就开' },
  flies: { name: '会飞', about: '从地上挡路的东西上面过去' },
  shield: { name: '带盾', about: '正面挡住打来的和射来的；重击、挑、钩索能掀开' },
  // the foes' resistances (SB.5b, T6 of docs/29 §2.5: the user picked it): each asks for another answer
  plated: { name: '带甲', about: '摆下的东西射它，每一下少掉它的甲（kind 的 plate）；能穿甲的（shoots.pierce）和人物的刀不受影响' },
  hidden: { name: '躲着', about: '摆下的东西看不见它，除非旁边有能照出来的（reveals 几米）或者人物走到跟前' },
};

export const STIMULI = {
  blast: { name: '爆炸', about: '炸药、火药桶，任何会炸的东西：一下子，近的被炸，远的听见' },
  fire: { name: '火', about: '火盆、火把，任何烧着的东西：一直在烧，近的被烧，远的看得见' },
  sleep: { name: '迷药', about: '下进酒里、撒出来的迷药' },
};

export const DOES = {
  daze: { name: '晕倒', about: '站着不动几秒（这时候能捉、能从任何方向一下放倒）' },
  hurt: { name: '受伤', about: '掉血' },
  break: { name: '碎掉', about: '墙、门没了' },
  sleep: { name: '睡着', about: '看不见听不见，一下就能放倒' },
  come: { name: '过来查看', about: '朝响的地方走过来' },
  drawn: { name: '被引过去', about: '朝火走过去，一直到火边' },
};

export const REACTIONS = [
  { on: 'blast', has: 'stuns', does: 'daze' },
  { on: 'blast', has: 'living', does: 'hurt' },
  { on: 'blast', has: 'bombOnly', does: 'break' },
  { on: 'blast', has: 'ears', does: 'come', far: true },
  { on: 'fire', has: 'fearsFire', does: 'hurt' },
  { on: 'fire', has: 'seeksFire', does: 'drawn', far: true },
  { on: 'sleep', has: 'sleeps', does: 'sleep' },
];

// how strong a stimulus is when whoever gives it off says nothing (a game's level.tune.react changes these)
export const REACT = { blastR: 3.2, blastHear: 28, blastDmg: 3, daze: 5, fuse: 2.5, throwTo: 3.5, fireTick: 0.5 };

// The part (parts.js): every game whose data has things that react has it; its stage (stage.js) stands one of each
// kind of foe and each wall only a blast opens on flat ground, with three bombs in the hero's bag, so what a blast
// does to each is seen at once: who falls dazed, who is only hurt, what breaks, who comes to look; a dazed creature
// is caught there too. The bomb is the table's own (a consumable whose use is { blast }), not any game's item.
export const BOMB = { id: 'react-bomb', name: '炸药', kind: 'consumable', stack: 9, value: 0, use: [{ blast: true }], about: '扔到身前，过一会儿炸开' };
const reacts = (p) => p.kind === 'foe' || (p.kind === 'breakable' && !!p.bomb);
export const PART = {
  id: 'react', name: '性质和反应', group: 'world', pick: 'always', stage: 'try', components: [],
  about: '任何东西带性质（会晕、能捉、怕火、只有炸得开……），任何动作放出刺激（爆炸、火、迷药）：一张表写碰到了会怎样，新东西写成性质就和已有的发生关系',
  in: (spec) => (spec.pieces || []).some(reacts),
  show: { keys: ['wheel', 'use', 'attack'], mine: reacts, live: true, bag: () => ({ items: [BOMB], bag: [{ item: BOMB.id, n: 3 }] }) },
};

/** The properties of a foe in the fight (combat.js: f.def its kind, f.entry? its place in the level). */
export function propsOfFoe(f) {
  const d = f.def || {};
  const out = new Set(['living', ...(d.props || [])]);
  if (!d.boss && !d.fixed) { out.add('stuns'); out.add('sleeps'); }
  if (d.critter || f.catch || f.pet) out.add('catchable');
  if (d.notice) out.add('ears');
  if (d.fears === 'fire') out.add('fearsFire');
  if (d.seeks === 'fire') out.add('seeksFire');
  if (d.flies) out.add('flies');
  if (d.shield) out.add('shield');
  if (d.plate) out.add('plated');
  if (d.hidden) out.add('hidden');
  for (const p of d.notProps || []) out.delete(p);
  return out;
}

/** The properties of a mechanism (mechs.js): a breakable wall that a blade cannot open only breaks to a blast. */
export function propsOfMech(m) {
  const out = new Set(m.props || []);
  if (m.kind === 'breakable' && m.bomb) out.add('bombOnly');
  return out;
}

/** What is wrong with a game's own rules (level.react) or a kind's props: [] when nothing. */
export function checkReactions(rules = [], kinds = {}) {
  const bad = [];
  for (const r of rules) {
    const w = `反应 ${JSON.stringify(r)}`;
    if (!STIMULI[r.on]) bad.push(`${w}：没有叫 ${r.on} 的刺激（${Object.keys(STIMULI).join('、')}）`);
    if (!PROPS[r.has]) bad.push(`${w}：没有叫 ${r.has} 的性质（${Object.keys(PROPS).join('、')}）`);
    if (!DOES[r.does]) bad.push(`${w}：没有叫 ${r.does} 的反应（${Object.keys(DOES).join('、')}）`);
  }
  for (const [id, k] of Object.entries(kinds)) for (const p of [...(k?.props || []), ...(k?.notProps || [])]) if (!PROPS[p]) bad.push(`${k.name || id}：没有叫 ${p} 的性质`);
  return bad;
}

/** The table in words, for the model and the studio: each rule as "任何……都会……". */
export function reactionWords(rules = REACTIONS) {
  return rules.map((r) => `任何${PROPS[r.has]?.name || r.has}的东西碰到${STIMULI[r.on]?.name || r.on}${r.far ? '（远远地）' : ''}，都会${DOES[r.does]?.name || r.does}`);
}

/** What the model reads about properties and reactions (remake.js puts it in the game's context). */
export function reactContext(level = {}) {
  const own = level.react || [];
  return [
    '性质和反应（任何东西带性质，任何动作放出刺激；一张表写碰到了会怎样。新玩法的东西写成性质，就自动和已有的东西发生关系）：',
    `- 性质：${Object.entries(PROPS).map(([k, p]) => `${k}（${p.name}：${p.about}）`).join('；')}`,
    `- 刺激：${Object.entries(STIMULI).map(([k, s]) => `${k}（${s.name}）`).join('；')}`,
    `- 反应：${Object.entries(DOES).map(([k, d]) => `${k}（${d.name}）`).join('；')}`,
    '- 现在的规则：', ...reactionWords([...REACTIONS, ...own]).map((x) => `  · ${x}`),
    '- 一种敌人可以加性质（kind 的 props: [...]）或去掉（notProps: [...]）；一个游戏可以加自己的规则（level.react: [{ on, has, does, far? }]）。',
  ].join('\n');
}

const hyp = (x, z) => Math.sqrt(x * x + z * z);

/** A captured creature still has health, but is no longer on the field. */
export const activeActor = (f) => !!f && !f.gone && !f.dormant && f.hp > 0 && f.act?.kind !== 'down';
export const activeFoe = (f) => activeActor(f) && (!f.side || f.side === 'foe');

/**
 * The reactions running in a scene. One per scene (mods/index.js createMods makes it and hands it to every module):
 *   emit(stim)       a stimulus once: { on, at, r?, far?, dmg?, secs?, by?, text?, only? }; does every reaction it
 *                    reaches (only: these foes by id, wherever they stand: a draught drunk by the guards of one cask)
 *   source(src)      a stimulus that lasts (a fire): { id, on, at, r, far?, dps? }; returns a handle with off()
 *   lure(f, on)      the nearest lasting stimulus `on` that draws f (within its far), or null (a walk asks it)
 *   bomb(o)          something that blasts after a fuse: thrown in front of the hero (a consumable's effect
 *                    { blast }) or laid at a point (o.at): a keg on the ground until it goes off
 *   has(thing, p)    whether a foe (or a mechanism) has a property
 * It is stepped like a module (step, events, shapes), so the view draws its kegs and the page hears what it says.
 */
export function createReact({ level = {}, combat = null, mechs = null, world = null, hero = null, tune = {} } = {}) {
  const N = { ...REACT, ...(level.tune?.react || {}), ...tune };
  const rules = [...REACTIONS, ...(level.react || [])];
  const bad = checkReactions(level.react || []);
  if (bad.length) throw new Error(bad.join('；'));
  const events = [];
  const sources = new Map();
  const kegs = []; // { id, at, t, o }
  let kegN = 0; let tick = 0;
  const foeProps = new WeakMap();
  // by kind (a boss's last phase is a kind of its own), and what is caught by its place in the level
  const propsOf = (f) => { const k = f.catch || f.pet ? 1 : 0; let by = foeProps.get(f.def); if (!by) foeProps.set(f.def, by = {}); return by[k] ||= propsOfFoe(f); };
  const H = () => combat?.hero || null;

  const doers = {
    daze(f, s) {
      if (!f.side || f.side !== 'foe') return false;
      f.dazed = Math.max(f.dazed || 0, s.secs ?? N.daze); f.act = null; f.guard = false; f.asleep = false;
      return true;
    },
    hurt(f, s, per) {
      const dmg = per ?? s.dmg ?? N.blastDmg;
      if (!(dmg > 0)) return false;
      if (f === H()) { // the hero is hurt but never felled by the world's own blasts and fires: a stage, a test field
        if (f.hp <= 0) return false;
        f.hp = Math.max(1, f.hp - dmg); return true;
      }
      combat?.strike(f.id, { dmg, knock: s.on === 'blast' ? 4 : 0, poise: s.on === 'blast' ? 3 : 0 }, s.at, s.by || s.on);
      return true;
    },
    break(m) {
      if (m.broken) return false;
      mechs?.blast(m.id);
      if (m.flag && world) world.state.flags[m.flag] = true; // stays gone (the piece shows with { not: { flag } })
      return true;
    },
    sleep(f) { return !!combat?.sleep([f.id]).length; },
  };

  function inReach(at, s, r) { return hyp(at[0] - s.at[0], at[2] - s.at[2]) <= r && Math.abs(at[1] - s.at[1]) < Math.max(3, r); }
  // how far a stimulus is from a mechanism's nearest face (a wall is long: its middle may be far)
  const mechDist = (m, s) => { const dx = Math.max(0, Math.abs(s.at[0] - m.at[0]) - (m.half?.[0] || 0)); const dz = Math.max(0, Math.abs(s.at[2] - m.at[2]) - (m.half?.[2] || 0)); return hyp(dx, dz); };

  /** Every reaction one stimulus sets off. Returns { by: { does: [ids] } } of what happened. */
  function emit(stim, per = null) {
    const s = { r: N.blastR, far: N.blastHear, ...stim };
    const done = {};
    const note = (does, id) => { (done[does] ||= []).push(id); };
    const mine = rules.filter((r) => r.on === s.on);
    // once for the stimulus (not per thing): the guards that hear it come (combat.js noise does who hears)
    if (mine.some((r) => r.does === 'come' && r.has === 'ears') && combat) { const n = combat.noise(s.at, s.far, { go: true }); if (n) done.come = n; }
    for (const f of [...(combat?.foes || []), H()].filter(Boolean)) {
      if (f !== H() && !activeFoe(f)) continue;
      if (f === H() && (f.hp <= 0)) continue;
      const props = f === H() ? new Set(['living']) : propsOf(f);
      for (const r of mine) {
        if (r.does === 'come' || r.does === 'drawn' || !props.has(r.has)) continue;
        if (s.only) { if (f === H() || !s.only.includes(f.id)) continue; } else if (!inReach(f.ch.feet, s, r.far ? s.far : s.r)) continue;
        const fn = doers[r.does];
        if (fn && fn(f, s, per)) note(r.does, f === H() ? 'hero' : f.id);
      }
    }
    for (const m of s.only ? [] : mechs?.list || []) {
      const props = propsOfMech(m);
      for (const r of mine) {
        if (!props.has(r.has) || !doers[r.does] || r.does === 'hurt' || r.does === 'daze' || r.does === 'sleep') continue;
        if (mechDist(m, s) > (r.far ? s.far : s.r)) continue;
        if (doers[r.does](m, s)) note(r.does, m.id);
      }
    }
    if (s.on !== 'fire') events.push({ type: s.on, at: s.at, by: s.by, done, text: s.text ?? words(s, done) });
    return done;
  }

  function words(s, done) {
    if (s.on !== 'blast') return '';
    const bits = [];
    if (done.break?.length) bits.push(`${done.break.map((id) => mechs?.list.find((m) => m.id === id)?.name || '墙').join('、')}炸开了`);
    const dazed = (done.daze || []).length; if (dazed) bits.push(`${dazed} 个被炸晕了`);
    if (done.hurt?.includes('hero')) bits.push('自己也被炸到了');
    if (done.come) bits.push(`${done.come} 个守卫听见了，往这边来`);
    return `轰！${bits.join('，')}`;
  }

  function source(src) {
    const s = { r: 2, far: (src.r || 2) * 3, dps: 0, ...src };
    sources.set(s.id, s);
    return { off: () => sources.delete(s.id), set: (at) => { s.at = at; } };
  }

  function lure(f, on = 'fire') {
    const rule = rules.find((r) => r.on === on && r.does === 'drawn' && propsOf(f).has(r.has));
    if (!rule) return null;
    let best = null; let d0 = Infinity;
    for (const s of sources.values()) {
      if (s.on !== on) continue;
      const d = hyp(s.at[0] - f.ch.feet[0], s.at[2] - f.ch.feet[2]);
      if (d < (s.far ?? s.r * 3) && d < d0) { d0 = d; best = s; }
    }
    return best;
  }

  function bomb(o = {}) {
    const h = hero || H()?.ch;
    let at = o.at;
    if (!at && h) { const y = h.yaw ?? 0; const d = o.throwTo ?? N.throwTo; at = [h.feet[0] + Math.sin(y) * d, h.feet[1], h.feet[2] + Math.cos(y) * d]; }
    if (!at) return false;
    const k = { id: `keg-${++kegN}`, at: [...at], t: o.fuse ?? N.fuse, o };
    kegs.push(k);
    events.push({ type: 'fuse', id: k.id, text: o.lit || '点着了引线，快跑开' });
    return k;
  }

  return {
    events, rules, emit, source, lure, bomb,
    has: (thing, p) => (thing.kind ? propsOfMech(thing) : propsOf(thing)).has(p),
    step(dt) {
      events.length = 0;
      for (let i = kegs.length - 1; i >= 0; i--) {
        const k = kegs[i]; k.t -= dt;
        if (k.t > 0) continue;
        kegs.splice(i, 1);
        const o = k.o;
        const done = emit({ on: 'blast', at: k.at, r: o.r ?? N.blastR, far: o.hear ?? N.blastHear, dmg: o.dmg ?? N.blastDmg, secs: o.daze ?? N.daze, by: o.by || k.id, text: o.text });
        o.then?.(done);
      }
      tick += dt;
      if (tick >= N.fireTick) {
        for (const s of sources.values()) if (s.dps > 0) emit({ on: s.on, at: s.at, r: s.r, far: s.far, by: s.by || s.id }, s.dps * tick);
        tick = 0;
      }
    },
    reach: () => Infinity,
    shapes: () => kegs.map((k) => ({ id: k.id, type: 'keg', at: k.at })),
    readout: () => ({ kegs: kegs.map((k) => ({ id: k.id, t: Math.round(k.t * 10) / 10 })), fires: [...sources.keys()], rules: rules.length }),
    text: () => '',
    reset() { kegs.length = 0; },
  };
}
