// Gameplay: getting stronger within a run (SB.5b; docs/28 §1.1, the user 12-17: "塔防的核心是不断升级的怪和武器……
// 融合后我们的人物也可以变厉害"). What the user picked of docs/29 §2.5, for any game whose level says grow (not one
// game's: every number is the level's data, and every rule reads what a foe or a kill says of itself):
//   - T3 the hero levels up in a run: whatever the hero brings down gives xp (the foe's xp, else its worth, else 1);
//     at each step of grow.hero.xp the hero is a level up (grow.hero.per laid on once more: a modifier, modifiers.js)
//     and at some levels learns something (grow.hero.learn: a modifier with a name: a weapon, a double jump, more blood;
//     or give: an item for the run, e.g. a relic with a power: lightning on the U key, mods/powers.js)
//   - T5 one purse, three ways: the gold that buys and makes better things put (line.js) also buys the hero a boon for
//     the run (grow.boons: a modifier, or blood back), at the kept thing (F there, or pointed at from above)
//   - T7 a thing put and the hero together: a foe a thing put touched (slowed, shot, burnt) within combo.secs that the
//     hero brings down pays combo.gold more; kills one after another (within streak.gap s of each other, by anyone)
//     pay streak.gold each streak.every kills
//   - T8 the next wave called early (waves.js call): at the same place, between waves, for gold for the seconds saved
// Nothing here is kept after the run but the points: the hero's levels and boons are the run's.
//   - T4 points and a tree that stays: a run held gives points (grow.points: base, and held × the share of the kept
//     thing's blood left: held well, more); between runs they buy nodes of grow.tree, kept from run to run (meta
//     stats.points, stats.tree; world.js newCycle carries them). A node makes things put stronger (builds: { <build id,
//     or *>: changes like { shoots: { dmg: '+0.5' }, hp: 'x1.2' } }, laid on the level's builds: level.js) or the hero
//     (hero: a modifier, laid on at the run's start here); need: a node bought first
//   level.grow: { at?: [x, z] (else the line's kept thing, else the waves' place), r?,
//     chains?: { each?, start?, ids? } (chains.js: a point every so many levels, lit in the bag, kept),
//     hero?: { xp: [8, 20, 36], per: { fight?, move? }, learn?: [{ at: level, name, about?, fight?, move?, give?: item }], share? },
//     boons?: [{ id, name, cost, about?, fight?, move?, heal?: share of blood, max?: times in a run }],
//     combo?: { secs, gold }, streak?: { gap, every, gold },
//     next?: { at: run, to: level, name } (T1: once run `at` is won, the next run is on another map, the level `to`:
//       new ground, new ways in, new foes; the round goes on counting and the points and the tree go along),
//     points?: { base, held }, tree?: [{ id, name, cost, about?, need?, builds?, hero?: { fight?, move? } }] }
import { checkModifier, change } from '../modifiers.js';
import { CHAINS, CHAIN_IDS, howOf, turning, chainRules, chainPoints, lightChain, litChains, ladderOf, openersOf, nameOf } from '../chains.js';

export const GROW = { r: 4, share: 0, combo: { secs: 3, gold: 2 }, streak: { gap: 3, every: 3, gold: 4 }, points: { base: 1, held: 2 } };
const hyp = (x, z) => Math.sqrt(x * x + z * z);

/** What is wrong with a level's grow: [] when nothing (level.js build). */
export function checkGrow(g = {}, items = null) {
  const bad = [];
  if (!g || typeof g !== 'object' || Array.isArray(g)) return ['grow 要写成长配置'];
  for (const k of ['boons', 'tree']) {
    if (g[k] == null) continue;
    if (!Array.isArray(g[k]) || g[k].some((x) => !x || typeof x !== 'object')) return [`grow.${k} 要写成列表`];
    if (new Set(g[k].map((x) => x.id)).size !== g[k].length) bad.push(`grow.${k} 的编号不能重复`);
  }
  if (g.points && ['base', 'held'].some((k) => k in g.points && (!Number.isInteger(g.points[k]) || g.points[k] < 0))) bad.push('每趟的强化点数要写非负整数');
  const mod = (m, w) => checkModifier({ id: 'x', name: w, fight: m.fight, move: m.move }).map((b) => `${w}：${b}`);
  const h = g.hero;
  if (h) {
    if (!Array.isArray(h.xp) || !h.xp.length || h.xp.some((x, i) => !Number.isFinite(x) || !(x > (h.xp[i - 1] ?? 0)))) bad.push('人物升级要写每一级要多少经验（hero.xp：一级比一级多）');
    if (!h.per?.fight && !h.per?.move) bad.push('人物每升一级变强什么（hero.per：fight 或 move）');
    else bad.push(...mod(h.per, '每升一级'));
    for (const l of h.learn || []) {
      if (!l.name || !Number.isInteger(l.at) || !(l.at > 1) || l.at > h.xp?.length + 1) bad.push('学的本事要有名字和能升到的等级（at 大于 1）');
      if (!l.fight && !l.move && !l.give) bad.push(`${l.name || '学的本事'}：要写它让人物多了什么（fight、move 或给一样东西 give）`);
      if (l.fight || l.move) bad.push(...mod(l, l.name || '学的本事'));
      if (l.give && items && !items.some((it) => it.id === l.give)) bad.push(`${l.name || '学的本事'}：给的 ${l.give} 不在这个游戏的东西里（items）`);
    }
  }
  for (const b of g.boons || []) {
    if (!b.id || !b.name || !Number.isFinite(b.cost) || !(b.cost > 0)) bad.push('给人物买的强化要有编号、名字、价钱');
    if (!b.fight && !b.move && !b.heal) bad.push(`${b.name || b.id}：要写它给人物什么（fight、move 或回血 heal）`);
    if (b.fight || b.move) bad.push(...mod(b, b.name || b.id));
  }
  if (g.combo && !(g.combo.gold >= 0 && g.combo.secs > 0)) bad.push('配合补刀要写几秒内（secs）、多给多少钱（gold）');
  if (g.chains && !(typeof g.chains === 'object' && (g.chains.start ?? 1) >= 0 && (g.chains.each ?? 1) >= 1 && (g.chains.ids || []).every((x) => Object.hasOwn(CHAINS, x)))) bad.push('连招（grow.chains）要写几级得一点（each）、开局几点（start）和招式编号（ids）');
  if (g.streak && !(g.streak.every >= 2 && g.streak.gap > 0 && g.streak.gold >= 0)) bad.push('连杀要写隔几秒内算连着（gap）、每几个（every，至少 2）、给多少钱（gold）');
  if (g.next && !(Number.isInteger(g.next.at) && g.next.at >= 1 && g.next.to && g.next.name)) bad.push('换图要写第几趟打完换（next.at）、换到哪一关（next.to）、叫什么（next.name）');
  const ids = new Map((g.tree || []).map((n) => [n.id, n]));
  for (const n of g.tree || []) {
    const w = n.name || n.id || '强化树的一格';
    if (!n.id || !n.name || !Number.isInteger(n.cost) || !(n.cost > 0)) bad.push(`${w}：强化树的一格要有编号、名字、要几点（cost）`);
    if (!n.builds && !n.hero) bad.push(`${w}：要写它强化什么（摆的东西 builds 或人物 hero）`);
    if (n.need && !ids.has(n.need)) bad.push(`${w}：要先点的 ${n.need} 不在树上`);
    const path = new Set([n.id]);
    for (let prev = n.need; prev; prev = ids.get(prev)?.need) {
      if (path.has(prev)) { bad.push(`${w}：强化树的前置条件循环了`); break; }
      path.add(prev);
    }
    if (n.hero) bad.push(...mod(n.hero, w));
    for (const [b, ch] of Object.entries(n.builds || {})) try { opsOn({}, ch, true); } catch (e) { bad.push(`${w}：${b} ${e.message}`); }
  }
  return bad;
}

/** A thing's numbers with changes laid on ('+0.5', 'x1.2', '=3'; an object goes one level in): a new object. */
export function opsOn(def, ops, dry = false, presentOnly = false) {
  const out = { ...def };
  for (const [k, op] of Object.entries(ops)) {
    if (presentOnly && !Object.hasOwn(def, k)) continue;
    if (op && typeof op === 'object') {
      // A wildcard (all ranged buildings, for example) must not add the ability to other kinds.
      if (!dry && (!def?.[k] || typeof def[k] !== 'object')) continue;
      out[k] = opsOn(def?.[k] || {}, op, dry, presentOnly);
    }
    else if (dry) change(1, op);
    else if (def?.[k] != null || String(op)[0] === '=') out[k] = Math.round(change(def?.[k] ?? 0, op) * 100) / 100;
  }
  return out;
}

/** The points a run held gives (T4): base, and held × the share of the kept thing's blood left (rounded). */
export const pointsFor = (g = {}, share = 1) => { const P = { ...GROW.points, ...(g.points || {}) }; return P.base + Math.round(P.held * Math.max(0, Math.min(1, share))); };

/** The tree's nodes bought (meta stats.tree), as nodes of the game's tree. */
export const boughtNodes = (g = {}, stats = {}) => (g.tree || []).filter((n) => (stats.tree || []).includes(n.id));

/** Why a node cannot be bought now, or null. stats: the kept stats (points, tree). */
export function whyNotNode(g = {}, stats = {}, id) {
  const n = (g.tree || []).find((x) => x.id === id);
  if (!n) return '树上没有这一格';
  if ((stats.tree || []).includes(id)) return '已经点了';
  if (n.need && !(stats.tree || []).includes(n.need)) return `要先点${(g.tree.find((x) => x.id === n.need) || {}).name || n.need}`;
  if ((stats.points || 0) < n.cost) return `要 ${n.cost} 点，还差 ${n.cost - (stats.points || 0)} 点`;
  return null;
}

/** Buy a node (between runs: the result panel, the headless player): stats changed in place; null, or why not. */
export function buyNode(g, stats, id) {
  const why = whyNotNode(g, stats, id); if (why) return why;
  const n = g.tree.find((x) => x.id === id);
  stats.points = (stats.points || 0) - n.cost; stats.tree = [...(stats.tree || []), id];
  return null;
}

/** The builds of a line with the tree's nodes laid on (level.js): [build]. */
export function treeBuilds(builds = [], nodes = []) {
  return builds.map((b) => nodes.reduce((d, n) => {
    const ch = n.builds?.[b.id] || n.builds?.['*'];
    if (!ch) return d;
    const out = opsOn(d, ch);
    // Upgrades are partial replacements. Apply a permanent bonus to explicitly replaced fields
    // too, and leave omitted ones alone: those already inherit the improved base.
    const boost = (u) => opsOn(u, ch, false, true);
    if (d.upgrades) out.upgrades = d.upgrades.map((u) => u.pick ? { ...u, pick: u.pick.map(boost) } : boost(u));
    return out;
  }, b));
}

/** The map the next run is on (T1), once run `won` (1 the first) is won: { at, to, name } or null (the same map). */
export const nextMapOf = (g = {}, won = 0) => (g?.next && won >= g.next.at ? g.next : null);

/** The tree in words (the result panel, the model): one line a node. */
export const nodeWords = (n) => `${n.name}（${n.cost} 点）${n.about ? `：${n.about}` : ''}`;

/** The hero's level for an xp (1 the first) and the xp to the next ({ lv, need }: need null at the top). */
export function levelOf(xp, steps = []) {
  let lv = 1; while (lv - 1 < steps.length && xp >= steps[lv - 1]) lv++;
  return { lv, need: steps[lv - 1] ?? null };
}

export function createGrow({ level, hero, combat, world, tune = {} }) {
  const g = level.grow || {};
  const N = { ...GROW, ...tune };
  const H = combat?.hero;
  const M = world?.modifiers;
  const events = [];
  const gy = (x, z) => level.groundAt?.(x, z) ?? 0;
  const at2 = g.at || level.line?.guard?.at || level.waves?.at || null;
  const spot = at2 ? [at2[0], gy(at2[0], at2[1]), at2[1]] : null;
  const R = g.r ?? N.r;
  const combo = g.combo ? { ...N.combo, ...g.combo } : null;
  const streak = g.streak ? { ...N.streak, ...g.streak } : null;
  let mods = []; // the scene's other modules (join): the waves to call early
  let xp = 0; let lv = 1; let clock = 0; let open = false;
  let chain = 0; let lastKill = -99;
  const bought = new Map(); // boon id -> times
  const touched = new Map(); // foe id -> when a thing put last touched it
  const paid = new Set();
  const gold = () => world?.state.wallet.gold ?? 0;
  const earn = (n, by) => { if (!world || !n) return; world.state.wallet.gold += n; world.emit('earned', { gold: n, by }); };
  const spend = (n, on) => { world.state.wallet.gold -= n; world.emit('spent', { gold: n, on, use: 'hero' }); };
  const waves = () => mods.find((m) => m.id === 'waves');
  const line = () => mods.find((m) => m.id === 'line');
  const finished = () => !!(level.plays?.includes('td') && (scored || line()?.lost));
  // what the tree makes of the hero, from the run's start (T4: the nodes bought between runs)
  for (const n of boughtNodes(g, world?.state.stats)) if (n.hero) M?.add({ id: `grow-tree-${n.id}`, name: n.name, from: 'tree', ...(n.hero.fight ? { fight: n.hero.fight } : {}), ...(n.hero.move ? { move: n.hero.move } : {}) });
  // The chains (chains.js): a point a level, lit in the bag, kept from day to day.
  const rules = chainRules(g), lit = () => litChains(world?.state.stats);
  if (rules && combat) for (const id of lit()) combat.chains.add(id);
  // A save reopened on the results screen already contains this night's points.
  let scored = !!(level.waves?.flag && world?.state.flags[level.waves.flag]);

  const camp=()=>line()?.upkeep;
  const accessible=()=>camp()?camp().available():!finished();
  const contributed=new Map();
  // Restore modifiers only. Never pay a second reward or replay a level-up.
  function gain(n,restoring=false) {
    const h = g.hero; if (!h || !n) return;
    xp += n;
    if(h.persistent)world.state.stats.heroXp=xp;
    const now = levelOf(xp, h.xp).lv;
    while (lv < now) {
      lv++;
      M?.add({ id: `grow-lv-${lv}`, name: `${lv} 级`, from: 'grow', ...(h.per.fight ? { fight: h.per.fight } : {}), ...(h.per.move ? { move: h.per.move } : {}) });
      const learnt = (h.learn || []).filter((l) => l.at === lv);
      for (const l of learnt) {
        if (l.fight || l.move) M?.add({ id: `grow-learn-${l.name}`, name: l.name, from: 'grow', ...(l.fight ? { fight: l.fight } : {}), ...(l.move ? { move: l.move } : {}) });
        if (!restoring && l.give) world?.bag.give(l.give, 1, { from: 'grow' });
      }
      if(!restoring)events.push({ type: 'level-up', lv, learnt: learnt.map((l) => l.name), text: `升到 ${lv} 级${learnt.length ? `，学会了${learnt.map((l) => l.name).join('、')}` : ''}${rules && lit().length < rules.ids.length && (lv - 1) % rules.each === 0 ? ' · 得一点招式点，背包「连招」里点亮' : ''}` });
    }
  }

  if(g.hero?.persistent)gain(Math.max(0,world.state.stats.heroXp || 0),true);
  function step(dt, intent = {}) {
    events.length = 0; clock += dt;
    if (finished() && !camp()?.available()) { open = false; return; }
    if(g.hero?.persistent)for(const e of combat?.events || [])if(e.type==='hit' && e.by==='hero')contributed.set(e.to,clock);
    // who touched whom: a blow by anything but the hero and the foes (a thing put, its fire), or a slow (line.js touched)
    for (const e of combat?.events || []) if (e.type === 'hit' && e.by !== 'hero' && !combat.foes.some((f) => f.id === e.by)) touched.set(e.to, clock);
    // what went down since (combat.js downBy: who brought it down)
    for (const f of combat?.foes || []) {
      if (f.hp > 0 || f.dormant || paid.has(f.id) || !f.downBy) continue;
      paid.add(f.id);
      if (f.touchedAt != null) touched.set(f.id, Math.max(touched.get(f.id) ?? -99, f.touchedAt)); // slowed or shot (line.js: the same clock, both stepped from the scene's start)
      const byHero = f.downBy === 'hero';
      const worth = f.def.xp ?? f.def.worth ?? 1;
      if(!g.hero?.persistent || byHero || clock-(contributed.get(f.id) ?? -99)<=8)
        gain(byHero ? worth : worth * (g.hero?.share ?? N.share));
      // T7: the hero finishing what a thing put touched
      if (combo && byHero && clock - (touched.get(f.id) ?? -99) <= combo.secs) { earn(combo.gold, 'combo'); events.push({ type: 'combo', to: f.id, gold: combo.gold, text: `配合补刀 +${combo.gold} 金` }); }
      // T7: one after another
      if (streak) {
        chain = clock - lastKill <= streak.gap ? chain + 1 : 1; lastKill = clock;
        if (chain >= streak.every && chain % streak.every === 0) { earn(streak.gold, 'streak'); events.push({ type: 'streak', n: chain, gold: streak.gold, text: `${chain} 连杀 +${streak.gold} 金` }); }
      }
    }
    // T4: the run held: points, by how well
    if (!scored && waves()?.held && !line()?.lost) {
      scored = true;
      const gd = line()?.readout().guard; const pts = pointsFor(g, gd ? gd.hp / (gd.hpMax || 1) : 1);
      if (world) world.state.stats.points = (world.state.stats.points || 0) + pts;
      events.push({ type: 'points', n: pts, text: `守得${pts >= pointsFor(g, 1) ? '很好' : '还行'}：得 ${pts} 点强化点数` });
    }
    if (accessible() && intent.talkPressed && !open && near()) {camp()?.clear();open=true;}
  }

  const near = () => spot && hyp(spot[0] - hero.feet[0], spot[2] - hero.feet[2]) < R;
  /** What can be bought or done here now: [{ do, id?, name, cost?, gold?, text }]. */
  function offers() {
    if (finished()) return [];
    const out = (g.boons || []).filter((b) => !(b.max && (bought.get(b.id) || 0) >= b.max)).map((b) => ({ do: 'boon', id: b.id, name: b.name, cost: b.cost, text: b.about || '' }));
    const W = waves(); const c = W?.canCall?.();
    if (c?.regroup) out.push({do:'call',name:'下一波',gold:0,text:'整备完毕，继续守夜'});
    else if (c?.manual) out.push({ do: 'call', name: '开始守夜', gold: 0, text: '叫来第一波' });
    else if (c) out.push({ do: 'call', name: `提前叫下一波`, gold: c.gold, text: `早来 ${Math.round(c.secs)} 秒，多给 ${c.gold} 金` });
    return out;
  }
  function boon(b) {
    if (finished()) return false;
    if (gold() < b.cost) { events.push({ type: 'poor', text: `${b.name}要 ${b.cost} 金，还差 ${b.cost - gold()} 金` }); return false; }
    spend(b.cost, b.id);
    const n = (bought.get(b.id) || 0) + 1; bought.set(b.id, n);
    if (b.fight || b.move) M?.add({ id: `grow-boon-${b.id}-${n}`, name: b.name, from: 'grow', ...(b.fight ? { fight: b.fight } : {}), ...(b.move ? { move: b.move } : {}) });
    if (b.heal && H) H.hp = Math.min(H.hpMax, H.hp + H.hpMax * b.heal);
    events.push({ type: 'boon', id: b.id, text: `买了${b.name}` });
    return true;
  }

  return {
    events, step,
    join(list) { mods = list; },
    reset() {},
    /** Buy a boon at once, call the next wave (the tests, the headless player): true when it was done. */
    buy(id) { const b = (g.boons || []).find((x) => x.id === id); return !!(b && !(b.max && (bought.get(id) || 0) >= b.max) && boon(b)); },
    call() { const W = waves(); const r = W?.requestCall?.(); if (r && !r.manual && !r.regroup) events.push({ type: 'called', gold: r.gold, text: `提前叫来下一波，多给 ${r.gold} 金` }); return r || null; },
    reach() { return open ? 0 : accessible() && near() ? hyp(spot[0] - hero.feet[0], spot[2] - hero.feet[2]) : Infinity; },
    act() { return camp()?.ruined?'重建营火':camp()?'整备营火':'强化'; },
    spot() { return spot ? { at: spot, h: 2.6 } : null; },
    targets() {
      if(camp())return spot && accessible()?[{id:'grow',at:spot,name:level.line.guard.name,word:camp()?.ruined?'重建营火':'整备营火'}]:[];
      return spot && offers().length ? [{ id: 'grow', at: spot, name: '强化人物', word: '强化' }] : []; },
    point() {
      if(camp()){if(accessible()){camp().clear();open=true;}return;}
      if (offers().length) open = true;
    },
    choice() {
      if (!open) return null;
      if(camp())return camp().choice();
      return { title: `强化人物（${lv} 级，有 ${gold()} 金）`, options: offers().map((o) => ({ name: o.cost ? `${o.name}　${o.cost} 金` : `${o.name}　+${o.gold} 金`, text: o.text })), skip: '先不买' };
    },
    choose(i) {
      if(camp()){
        const ask=open && camp().choose(i);
        if(ask)open=false;
        return ask || undefined;
      }
      open = false; const o = offers()[i]; if (!o) return; if (o.do === 'call') this.call(); else boon(g.boons.find((b) => b.id === o.id)); },
    cancel() { open = false; },
    progress() {
      if(!g.hero?.persistent)return null;
      const h=g.hero;
      return {lv,xp,need:levelOf(xp,h.xp).need,next:h.learn?.find(l=>l.at>lv)};
    },
    /** The chains, for the bag's page: { points, list: [{ id, name, how, about, own, lit }], ladder, openers }, or null. own: what the weapon in hand calls it. */
    chains() {
      if (!rules) return null;
      const now = combat.hero.wpn, turns = turning(level, now);
      return { all: !rules.ids.length, points: chainPoints(rules, lv, lit()), weapon: now?.name, turns, list: CHAIN_IDS.filter((id) => rules.ids.includes(id) || combat.chains.has(id)).map((id) => ({ id, ...CHAINS[id], how: howOf(id, turns), own: nameOf(now, id), lit: combat.chains.has(id) })), ladder: ladderOf(now, combat.chains), openers: openersOf(now, combat.chains) };
    },
    light(id) {
      const why = lightChain(rules, lv, world.state.stats, id);
      if (!why) { combat.chains.add(id); events.push({ type: 'chain-lit', id, text: `会了「${CHAINS[id].name}」：${howOf(id, turning(level, combat.hero.wpn)).join(' → ')}` }); }
      return why;
    },
    readout() { return { lv, xp, need: g.hero ? levelOf(xp, g.hero.xp).need : null, boons: Object.fromEntries(bought), chain, open, points: world?.state.stats.points || 0 }; },
    text() { return g.hero ? `${lv} 级` : ''; },
    chips() { return g.hero ? [{ id: 'grow', text: `${level.waves?.watch?.chapters && !g.hero.persistent ? '本夜' : '人物'} ${lv} 级${levelOf(xp, g.hero.xp).need ? `（${Math.floor(xp)}/${levelOf(xp, g.hero.xp).need}）` : ''}` }] : []; },
  };
}

export const MOD = {
  id: 'grow', name: '越打越强',
  hang: { loop: 'run', line: 'abilities', verbs: ['fight'], moves: ['gold'], choice: '杀怪的钱摆新的、升旧的，还是强化人物', cost: '钱给了人物就少摆一样', answer: '人物越打越强：一夜里升级学新本事；陷阱和人物配合、连着杀多给钱' },
  point: { kinds: [], level: ['grow'] },
  part: { group: 'play', stage: 'watch', needs: ['fight'], about: '一趟之内越打越强：人物打怪攒经验升级、学新本事；杀怪的钱也能给人物买强化；陷阱和人物配合、连着杀多给钱',
    show: { all: true, live: true, onMap: (s) => !!s.grow,
      mine: (p, s) => p.kind === 'spawner' || (p.kind === 'foe' && (!s.waves || p.wave)),
      fields: (s) => ({ grow: s.grow, ...(s.waves ? { waves: s.waves } : {}) }) } },
  uses: (level) => !!level.grow,
  create: (ctx) => createGrow(ctx),
};
