// Gameplays (plan SB.5; docs/28 §1: "玩法定下的是这一局为什么玩、怎么算赢、我是谁、从哪看、怎么操作"). The layer above
// the modules: a gameplay is not a module but a declaration of what a game is played for — its goal and how it is won
// and lost, its loop (a run, and the long line), the ways of playing it switches between and when (modes.js), the
// pieces of the base it stands on — and a small runtime that reads the game's modules for the win and the loss, by
// what they say of themselves (readout), and moves the view between its modes as the run goes.
// After a run (SB.5): the run won, what it brought is shown and the next one is played, harder (world.js nextRun, by the
// level's harder: more and stronger foes, a new thing to put or a new foe from a round on); lost, it is played again.
// The first one is tower defence; the next ones (catching, surviving, farming…) are more entries in PLAYS.
//
//   PLAYS[id] = {
//     id, name, about,
//     experiences: choices from the breakdown. "parts" carries them, "first" names
//     draft fields, "edit" names editable components. Empty means unsupported.
//     "design" goes to the authoring model, "ask" to the person playing it.
//     goal:  { win, lose, won: { mod, is }, lost: { mod, is } }   the words, and which module's readout says it
//     loop:  { run, long, unit }                                   a run of it, what is kept from run to run, what a run
//            is called on screen (夜: 第 2 夜)
//     after: { won: { go, say }, lost: { go, say } }               what comes once a run is won, and once it is lost
//            (AFTER: next, again). Every gameplay says it (the user, 12-16: "打完之后就没有后续了，这是一个问题")
//     modes: { join, phases: { <phase>: modeId } }                  how its modes join (switch: any time, the switch
//            key), and the mode each phase of a run starts in (the player may switch away)
//     phase: { mod, of: (readout) => phase }                       which phase the run is in, read from a module
//     needs: [base]                                                the pieces of the base it stands on (BASES)
//     mods:  [modId]                                               the modules that carry it in a game
//     fuse:  { <play or 'action'>: how they meet }                 what it is with another (docs/28 §2's last column)
//     grow:  what keeps getting stronger, run after run (SB.5b; docs/28 §1.1, the user 12-17: "塔防的核心是不断升级的怪
//            和武器……融合后我们的人物也可以变厉害"): every gameplay says it, or it is a skeleton with nothing to play for
//            { enemy: { in?, across? }, ours: { in?, across? }, hero: { in?, across? },   in a run / from run to run
//              money: { from: [where it comes from], to: [what it is spent on, two at least: the choice], keep },
//              web: [how the systems feed one another], by: { <what>: the level data that carries it } }
//   }
//   a game: level.plays = [id]  (checked by level.js: every module it needs is in the game)
// No imports of the modules: the studio's page reads the declarations without the runtime.
import { HARDER } from './world.js';
import { WAVES } from './mods/waves.js';

/** The pieces of the base a gameplay may stand on (docs/28 §4): the plan item that made each, where it is. */
export const BASES = {
  react: { name: '性质和反应', by: 'SB.1', file: 'react.js' },
  modes: { name: '操作模式', by: 'SB.2', file: 'modes.js' },
  nav: { name: '寻路和行为', by: 'SB.3', file: 'nav.js, behave.js' },
  place: { name: '放置', by: 'SB.4', file: 'place.js' },
  spawns: { name: '生成和导演', by: 'SB.4', file: 'spawns.js' },
};

export const PLAYS = {
  pets: {
    // Keep ordinary catching (e.g. bounties) when removing companions.
    detach: { parts: ['pets'], fields: [], progression: ['pets'] },
    id: 'pets', name: '捉宠养成', alongside: true, breakdown: 'pet',
    world: { role: 'explore', needs: ['habitats', 'return'], action: '循线索到栖息地，收服后带回培养' },
    experiences: [
      { id: 'explore', when: 'field', name: '探索', parts: ['build', 'view', 'moves', 'pets'],
        first: ['terrain', 'partners'], edit: ['field', 'wild', 'species'],
        design: '寻踪时让沿途发现能改变去向，只写场上真实存在的事物', ask: '暂时不追目标，沿路还有什么让你想停下或绕过去？' },
      { id: 'approach', when: 'field', name: '初遇反应', parts: ['pets', 'behave', 'catch'],
        first: ['partners'], edit: ['wild'],
        design: '单独核对出生点能否直接捉到第一只，想追逐时让它实际察觉、逃跑或还击；速战可以直接收服',
        ask: '第一只在你靠近时做了什么？你有机会决定怎么接近它吗？' },
      { id: 'capture', when: 'awake', name: '收服', parts: ['fight', 'behave', 'pets'],
        first: ['partners'], edit: ['foe', 'wild'],
        design: '考虑失手后重新接近要做什么，速战可省略追逐', ask: '第一次放走它，第二次靠近时需要改变做法吗？' },
      { id: 'inventory', when: 'carrying', name: '随身物品', parts: ['gear', 'goods', 'ui'],
        first: [], edit: [],
        design: '区分近身交互与随时管理，无法提供的背包功能如实说明', ask: '离开目标后，从哪里查看、使用身上的东西？' },
      { id: 'profile', name: '查看伙伴', parts: ['pets', 'ui'],
        first: ['partners'], edit: ['species'],
        design: '入队后能重新查看个体状态，不能靠改数值改变界面布局', ask: '关掉入队提示，再找到它。能一眼看清状态、比较同伴吗？画面吸引你吗？' },
      { id: 'petContact', when: 'nearPet', name: '当面下令', parts: ['pets', 'ui'],
        first: ['pets'], edit: ['pets'],
        design: '选当面指挥时用 pets.orders=field，走近看得见的伙伴，对眼前这只下令，离开仍可从队伍查看',
        ask: '走近时知道能对哪只伙伴做什么吗？旁边还有东西时能操作吗？' },
      { id: 'waitHere', when: 'canWait', name: '等候与召回', parts: ['pets', 'behave'],
        first: ['pets'], edit: ['pets'],
        design: 'field 和 menu 都能原地等候并召回，不需要守点。只用原来的跟随攻击可选 basic',
        ask: '让它留下再走远，回来的是同一只吗？加上塔防以后还能在普通地方等你吗？' },
      { id: 'petFight', when: 'opponent', name: '伙伴参战', parts: ['pets', 'fight'],
        first: ['partners'], edit: ['species'],
        design: '需要伙伴互斗时，让可指挥的同伴有机会真正命中另一只野生伙伴',
        ask: '带哪一只、用哪招，改变了你对付下一只的做法吗？' },
      { id: 'training', name: '培养', parts: ['pets', 'ui'],
        first: ['pets', 'startGold'], edit: ['pets'],
        design: '说明花钱培养与只带它出战会怎样影响后续选择', ask: '下次你想主动培养哪一只？为此愿意放弃什么？' },
      { id: 'together', when: 'combined', with: 'td', name: '伙伴与守夜', parts: ['pets', 'line'],
        first: ['partners', 'posts', 'tower'], edit: ['line', 'wild'],
        design: '合玩时考虑带或不带伙伴怎样改变布防', ask: '带伙伴回来以后，你会改动哪处布防？' },
    ],
    about: '去不同地方找伙伴，打晕或趁它睡着捉住。跟随作战、驻守、召回，用属性和技能配合',
    goal: { win: '集齐目标种类并培养一次', lose: '倒地后回到出发处，已经入队的留下', won: { mod: 'pets', is: 'complete' } },
    loop: { run: '探索、观察、捕捉，和伙伴一起打', long: '补齐图鉴，培养同一个体，学招、换招，到新的地方找伙伴', unit: '趟' },
    after: { won: { go: 'stay', say: '继续收集和培养' }, lost: { go: 'stay', say: '回到出发处，保留图鉴和伙伴' } },
    modes: { join: 'switch', phases: { hunt: 'body' } },
    phase: { mod: 'pets', of: (r) => r.complete ? 'done' : 'hunt' },
    needs: ['modes', 'nav', 'react'], mods: ['pets', 'catch'],
    fuse: { action: '用同一份钱学招或升级塔，把伙伴派去空位后仍能召回。合玩时随主玩法结算' },
    grow: {
      enemy: { in: '走到其他栖息地遇上会反击的不同属性，战斗要看对方的技能', across: '和守夜结合时，随波次、地区和夜数改变来敌' },
      ours: { in: '新伙伴、技能克制、减速和范围攻击，打中新的对手会升级', across: '名册、图鉴、培养和已学招式留下，换图重新部署' },
      hero: { in: '收集到新伙伴就能多指挥一种能力', across: '带整队出发，守城的经验和强化树也能让人物变强' },
      money: { from: ['入队奖励', '守夜和击倒敌人'], to: ['培养', '学会招式', '布防'], keep: '学会的招式能反复切换，余钱按主玩法结算' },
      web: ['栖息地引导收集', '收集能补足不同属性', '驻守会占用塔位', '伙伴参战升级，守夜金可以继续投资'],
      by: { enemy: 'pets.kinds、foeKinds', ours: 'pets.kinds 的 skills、xpStep、power', hero: 'crew.roster、grow.hero', money: 'pets.gift、cost、skills.cost 和守夜奖励' },
    },
  },
  td: {
    detach: { parts: ['line', 'waves'], fields: ['grow', 'harder'],
      progression: ['harder', 'upgrades', 'hero', 'boons', 'tree', 'combo', 'streak', 'early', 'next'] },
    id: 'td', name: '塔防', breakdown: 'td',
    world: { role: 'defend', needs: ['guard', 'approaches', 'posts'], action: '看清守点和来路，选择布防与回防路线' },
    experiences: [
      { id: 'defence', name: '布防', parts: ['line', 'waves', 'modes'],
        first: ['roads', 'posts', 'waves', 'startGold'], edit: ['line', 'waves'],
        design: '让来路、可用资源和失守原因能指导下一次布防', ask: '开战前你先守哪里？哪里需要补救？' },
      { id: 'nextNight', when: 'series', name: '下一夜', parts: ['grow', 'fight', 'ui'],
        first: ['harder', 'growth'], edit: ['harder'],
        design: '让首夜结束时有值得重新考虑的下一步', ask: '首夜结束时，有什么让你想再出发或换一种部署？' },
    ],
    about: '守住一样东西：敌人一波波沿路冲过来，开打前从上面看着摆东西挡、射、烧，开打了下场去打',
    goal: { win: '守住每一波', lose: '守的东西被打穿', won: { mod: 'waves', is: 'held' }, lost: { mod: 'line', is: 'lost' } },
    loop: { run: '一夜：布防，一波波来，守住', long: '一夜接一夜：敌人更凶更多、换上新敌人，多出能摆的东西，剩的钱带一半走，记最多守到第几夜', unit: '夜' },
    after: { won: { go: 'next', say: '下一夜' }, lost: { go: 'again', say: '这一夜重来，钱回到这一夜开始时' } },
    modes: { join: 'switch', phases: { prep: 'top', fight: 'body' } },
    // before the first wave: placing; from it on: the fight (between waves the player switches up to place, if they want)
    phase: { mod: 'waves', of: (r) => (r.held ? 'done' : r.wave > 0 ? 'fight' : 'prep') },
    needs: ['modes', 'nav', 'place', 'spawns', 'react'],
    mods: ['line', 'waves'],
    fuse: { action: '开打时下场补刀；开打前潜到敌人出口，偷袭守在那里的' },
    // what keeps growing (SB.5b: the user picked T1~T8 of docs/29 §2.5); the numbers are each game's (level.grow, grow.js)
    grow: {
      enemy: { in: '一波比一波多、最后一波带首领', across: '一夜比一夜血厚、打人疼、来得多；第几夜起换上带甲的、会飞的、躲着的（抗性逼你换搭配）；打完几夜换一张新图，新敌人' },
      ours: { in: '摆下的东西一级级升，到顶二选一分岔', across: '强化树里的点数让摆的东西更强；第几夜起多一样能摆的；新图上有新的' },
      hero: { in: '人物打怪攒经验，一夜里升级，到几级学一样新本事；花钱买一时的强化', across: '强化树里的点数让人物的武器和本事更强' },
      money: { from: ['杀怪', '守住一夜', '连杀、陷阱和人物配合', '提前叫下一波'], to: ['摆新的', '升旧的', '强化人物'], keep: '剩的钱带一部分进下一夜；每夜按守得好坏给强化点数，一直留着' },
      web: ['陷阱减速、点着、射中的敌人人物补刀，多给钱', '杀怪的钱同一份：升塔就少了强化人物的', '带甲的塔射不动，要人物或能穿甲的分岔', '躲着的要照出来或人物走近', '守得好给的点数，强化树一半给塔一半给人物'],
      by: { enemy: 'harder、foeKinds 的 plate / hidden / flies、harder.swap、grow.next', ours: 'line.builds 的 upgrades（分岔 pick）、grow.tree、when', hero: 'grow.hero（经验、等级、学本事）、grow.boons', money: 'foeKinds.worth、waves.gold、grow.streak、grow.combo、waves.early、grow.points' },
    },
  },
};

/** The sides that must grow (a gameplay's grow): what is against us, what is ours, the hero (who fights in every play). */
export const GROW_SIDES = { enemy: '敌方', ours: '我方', hero: '人物' };

/** What may come after a run (a gameplay's after.won, after.lost). */
export const AFTER = {
  stay: '留在这个世界继续探索，保留图鉴和成长',
  next: '接着下一趟：从头再来但更难（敌人更厚更多、换新敌人），可能多一样能摆的，带走一部分钱（level.harder）',
  again: '这一趟重来',
};

// what a phase asks of the player, said when it comes (how to switch is on the mode chip: modes.js modeWords, by device)
const PHASE_SAY = {
  prep: { top: '布防：敌人来之前，从上面看着把东西摆好', body: '布防：敌人来之前，走到地方把东西摆好' },
  fight: { body: '敌人来了：下场去打', top: '敌人来了：从上面盯着' },
};

/** What is wrong with a gameplay's declaration: [] when nothing. modes: mode ids; mods: module ids. */
export function checkPlay(p, { modes = [], mods = [] } = {}) {
  const bad = []; const n = p?.name || p?.id || '玩法';
  if (!p?.id || !p.name) bad.push('玩法要有编号和名字');
  if (!p?.goal?.win || !p.goal.lose) bad.push(`${n}：要写怎么算赢、怎么算输`);
  for (const k of ['won', 'lost']) if (p?.goal?.[k] && !mods.includes(p.goal[k].mod)) bad.push(`${n}：${k === 'won' ? '赢' : '输'}由 ${p.goal[k].mod} 说，没有这个模块`);
  if (!p?.loop?.run) bad.push(`${n}：要写一趟是什么`);
  if (!p?.breakdown || !Array.isArray(p?.experiences) || !p.experiences.length) bad.push(n + '：缺少玩家经历或范本拆解');
  else {
    const ids = new Set();
    for (const e of p.experiences) {
      if (['id', 'name', 'design', 'ask'].some((k) => typeof e?.[k] !== 'string' || !e[k].trim())
        || ids.has(e.id) || (e.when && !Object.hasOwn(SITUATION, e.when))) bad.push(n + '：经历需有独立编号、适用情形、设计和试玩问题');
      if (!e?.parts?.length || ['parts', 'first', 'edit'].some((k) => !Array.isArray(e[k]) || e[k].some((x) => typeof x !== 'string' || !x)))
        bad.push(n + '：需说明每段经历的部件、首版字段和修改能力');
      if (e?.when === 'combined' && (!e.with || !Object.hasOwn(PLAYS, e.with) || e.with === p.id))
        bad.push(n + '：组合经历要声明另一种玩法');
      ids.add(e?.id);
    }
  }
  for (const k of ['won', 'lost']) if (!AFTER[p?.after?.[k]?.go]) bad.push(`${n}：要写${k === 'won' ? '赢' : '输'}了以后接着是什么（${Object.keys(AFTER).join('、')}）`);
  for (const [ph, m] of Object.entries(p?.modes?.phases || {})) if (!modes.includes(m)) bad.push(`${n}：${ph} 时的操作模式 ${m} 没有`);
  for (const b of p?.needs || []) if (!BASES[b]) bad.push(`${n}：没有叫 ${b} 的底座`);
  for (const m of p?.mods || []) if (!mods.includes(m)) bad.push(`${n}：没有 ${m} 这个模块`);
  bad.push(...checkGrowOf(p, n));
  return bad;
}

/**
 * What is wrong with a gameplay's grow (SB.5b): none written; a side that does not grow (in a run or from run to run);
 * nothing growing from run to run at all; money with fewer than two uses (no choice) or nowhere it comes from.
 */
export function checkGrowOf(p, n = p?.name || p?.id || '玩法') {
  const g = p?.grow; const bad = [];
  if (!g) return [`${n}：要写什么在涨（grow：敌方、我方、人物，一趟之内和一趟接一趟；钱从哪来、花在哪）`];
  const written = (x) => typeof x === 'string' && !!x.trim();
  const uses = (xs) => Array.isArray(xs) && xs.every(written) ? new Set(xs.map((x) => x.trim())).size : 0;
  for (const [k, name] of Object.entries(GROW_SIDES)) if (!written(g[k]?.in) && !written(g[k]?.across)) bad.push(`${n}：${name}不涨（grow.${k} 写一趟之内 in 或一趟接一趟 across）`);
  if (!Object.keys(GROW_SIDES).some((k) => written(g[k]?.across))) bad.push(`${n}：一趟接一趟什么都不涨（至少一边写 across）`);
  if (!uses(g.money?.from)) bad.push(`${n}：钱从哪来（grow.money.from）`);
  if (uses(g.money?.to) < 2) bad.push(`${n}：钱至少要有两个去处，才有取舍（grow.money.to，去掉重复项）`);
  return bad;
}

// The author chooses which parts to promise. Older holds and one-off challenges need not promise any.
const PROGRESSION = {
  pets: ['培养伙伴', (s) => !!s.pets && !!s.pieces?.some((p) => p.pet)],
  harder: ['后续敌人变化', (s) => !!s.harder && (s.harder.swap?.length || ['hp', 'dmg', 'notice', 'more'].some((k) => (s.harder[k] ?? HARDER[k]) > 0))],
  upgrades: ['升级设施', (s) => s.line?.builds?.some((b) => b.upgrades?.length)],
  hero: ['人物升级', (s) => s.grow?.hero?.xp?.length],
  boons: ['花钱强化人物', (s) => s.grow?.boons?.length],
  tree: ['局外强化树', (s) => s.grow?.tree?.length],
  next: ['换图', (s) => s.grow?.next?.to],
  combo: ['配合补刀', (s) => s.grow?.combo],
  streak: ['连杀', (s) => s.grow?.streak],
  early: ['提前叫波', (s) => {
    const w = s.waves;
    if (!s.grow || !w) return false;
    const reward = w.early ?? WAVES.early;
    const prep = w.prep ?? WAVES.prep;
    const gap = w.gap ?? WAVES.gap;
    const waves = new Set((s.pieces || []).map((p) => p.wave).filter(Boolean));
    const between = w.table?.length > 1 || waves.size > 1;
    // canCall requires a whole second left. The payout is rounded to whole gold.
    const canPay = (t) => Number.isFinite(t) && t >= 1 && Math.round(t * reward) > 0;
    return Number.isFinite(reward) && (canPay(prep) || (between && canPay(gap)));
  }],
};

export function checkProgression(s) {
  const bad = [];
  if (s.progression != null && !Array.isArray(s.progression)) return ['progression 要列出选择的成长项'];
  for (const k of s.progression || []) {
    if (!Object.hasOwn(PROGRESSION, k)) bad.push(`不认识成长项 ${k}`);
    else if (!PROGRESSION[k][1](s)) bad.push(`选了${PROGRESSION[k][0]}，但缺少 ${k} 配置`);
  }
  const h = s.harder;
  if (h != null) {
    if (typeof h !== 'object' || Array.isArray(h)) return ['harder 要写每趟的变化'];
    for (const k of Object.keys(HARDER)) if (k in h && (!Number.isFinite(h[k]) || h[k] < 0 || (k === 'carry' && h[k] > 1) || (k === 'keep' && !Number.isInteger(h[k])))) bad.push(`harder.${k} 有误`);
    if(h.cap!=null && (!Number.isSafeInteger(h.cap)||h.cap<0))bad.push('后续难度上限需要非负整数');
    if(h.drills!=null && (!Array.isArray(h.drills)||h.drills.some(d=>!Number.isSafeInteger(d?.at)||d.at<1||
      !Array.isArray(d.types)||!d.types.length||d.types.some(id=>!s.foeKinds?.[id])||
      ['hp','poise','gnaw'].some(k=>d[k]!=null&&(!Number.isFinite(d[k])||d[k]<0)))))
      bad.push('后续编队训练需要夜次、现有兵种和非负提升量');
    if (h.swap != null && !Array.isArray(h.swap)) bad.push('harder.swap 要写成列表');
    else for (const w of h.swap || []) if (!w?.from || !w.to || (w.at != null && (!Number.isInteger(w.at) || w.at < 1))) bad.push('harder.swap 要写从哪一趟起把谁换成谁');
  }
  return bad;
}

/** The gameplays a level says it is: [declaration]; what is wrong with that ([] when nothing) is in checkPlaysOf. */
export const playsOf = (level) => (level?.plays || []).map((id) => PLAYS[id]).filter(Boolean);

/** What is wrong with a level's gameplays: an unknown one; one whose modules the level does not have. used: module ids on. */
export function checkPlaysOf(ids = [], used = null) {
  const bad = [];
  for (const id of ids) {
    const p = PLAYS[id];
    if (!p) { bad.push(`没有叫 ${id} 的玩法（有：${Object.keys(PLAYS).join('、')}）`); continue; }
    if (used) for (const m of p.mods) if (!used.includes(m)) bad.push(`${p.name}要有模块 ${m}，这个游戏没有`);
  }
  return bad;
}

const SITUATION = {
  nearPet: (s) => s.pets?.orders === 'field',
  canWait: (s) => ['field', 'menu'].includes(s.pets?.orders),
  opponent: (s) => s.pieces?.filter((p) => p.pet).length > 1 && s.pieces.some((p) => p.pet && !p.resting),
  // A change of directions must not drop a real backpack from the audit.
  carrying: (s) => !!s.items?.length || s.pets?.tracking === 'habitat',
  field: (s) => s.pets?.tracking === 'habitat',
  awake: (s) => s.pieces?.some((p) => p.pet && !p.resting),
  combined: (s, e) => s.plays?.includes(e.with),
  series: (s) => s.grow?.next || (s.harder && (!s.progression || s.progression.includes('harder'))),
};

export function experiencesOf(play, spec) {
  return play.experiences.filter((e) => !spec || ((!e.when || SITUATION[e.when](spec, e))
    && !e.parts.some((part) => spec.parts?.[part] === false)));
}

// Use the declared owners, never the generated map, to decide what must
// survive. Only the interaction between two plays leaves with either owner.
export function experiencesFor(plays, selected) {
  const wanted = selected && new Set(selected);
  return [...new Set(plays.flatMap((id) => PLAYS[id]?.experiences.filter((e) =>
    (!wanted || wanted.has(e.id)) && (!e.with || plays.includes(e.with))).map((e) => e.id) || []))];
}

export const allExperiences = () => Object.values(PLAYS).flatMap((p) => p.experiences);
export const selectedExperiences = (s) => playsOf(s).flatMap((p) => experiencesOf(p, s));
export function requestedExperiences(edits) {
  const ids = edits?.firstReport?.expected || edits?.expected;
  return Array.isArray(ids) ? allExperiences().filter((e) => ids.includes(e.id)) : [];
}

/** The generation prompt, the edit prompt and the audit share the selected moments. */
export function playWords(p, spec = null) {
  const design = experiencesOf(p, spec).map((e) => {
    const fields = spec ? e.edit : e.first;
    return e.design + '（' + (fields.length ? fields.join('、') : '不能直接配置，保留缺口') + '）';
  }).join('。');
  return describePlay(p, spec) + (design ? design + '。' : '');
}

const winText=(p,s)=>p.id==='pets'&&s?.pets?.collectOnly?'集齐目标种类':p.goal.win;
function describePlay(p, spec) {
  if (spec) {
    if (p.alongside && playsOf(spec).some((x) => !x.alongside)) return `${p.name}：${p.about}。${p.fuse.action}。`;
    const on = Object.values(PROGRESSION).filter(([, has]) => has(spec)).map(([label]) => label);
    const next = spec.grow?.next;
    return `${p.name}：${p.about}。赢：${winText(p,spec)}；输：${p.goal.lose}。一趟：${p.loop.run}。`
      + `赢了以后：${AFTER[p.after.won.go]}；输了：${p.after.lost.say || AFTER[p.after.lost.go]}。`
      + `本关配了：${on.join('、') || '没有额外成长'}。` + (next ? `第 ${next.at} 趟后去 ${next.to}（${next.name}）。` : '');
  }
  return `${p.name}：${p.about}。赢：${p.goal.win}；输：${p.goal.lose}。一趟：${p.loop.run}；长线：${p.loop.long}。`
    + `赢了以后：${AFTER[p.after.won.go]}；输了：${p.after.lost.say || AFTER[p.after.lost.go]}。`
    + `底座：${p.needs.map((b) => BASES[b].name).join('、')}。和动作冒险：${p.fuse.action || '—'}。`
    + (p.grow ? `越打越强：敌方 ${[p.grow.enemy?.in, p.grow.enemy?.across].filter(Boolean).join('；')}；我方 ${[p.grow.ours?.in, p.grow.ours?.across].filter(Boolean).join('；')}；人物 ${[p.grow.hero?.in, p.grow.hero?.across].filter(Boolean).join('；')}。钱从${p.grow.money.from.join('、')}来，花在${p.grow.money.to.join('、')}。` : '');
}

const runName = (p, n) => `第 ${n} ${p.loop.unit || '趟'}`;

/**
 * What the next run brings, in words, from the game's own data (a run won, before the next; the result panel): the
 * foes' growth (spec.harder over world.js HARDER's defaults), the kinds that come in (harder.swap at the next round),
 * and anything named that is there from the next round on (when: { stat: 'cycle', n }, a build of a line).
 * spec: the level as written; cycle: this run's round (0 the first); unit: what a run is called (plays' loop.unit). [line].
 */
export function nextWords(spec, cycle = 0, { unit = '趟', D = HARDER } = {}) {
  const h = { ...D, ...(spec?.harder || {}) }; const n = cycle + 1; const out = [];
  const pct = (x) => `${Math.round(x * 100)}%`;
  const factor=Math.min(n,h.cap??Infinity);
  const grow = [h.hp ? `血多 ${pct(h.hp * factor)}` : '', h.dmg ? `打人疼 ${pct(h.dmg * factor)}` : '', h.more ? `每波多来 ${pct(h.more * factor)}` : ''].filter(Boolean);
  if (grow.length) out.push(`敌人比第一${unit}${grow.join('、')}`);
  const kind = (id) => spec?.foeKinds?.[id]?.name || id;
  const swaps = (h.swap || []).filter((w) => (w.at ?? 1) === n);
  if (swaps.length) out.push(`新敌人：${swaps.map((w) => `${kind(w.to)}（替下${kind(w.from)}）`).join('、')}`);
  // anything with a name that waits for the next round
  const fresh = [];
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach(walk); return; }
    if (o.when?.stat === 'cycle' && (o.when.n ?? 1) === n && o.name) fresh.push(o.name);
    for (const v of Object.values(o)) if (v && typeof v === 'object' && v !== o.when) walk(v);
  };
  walk(spec);
  if (fresh.length) out.push(`能用上新的：${fresh.join('、')}`);
  return out;
}

/**
 * A game's gameplays at play (sim.js, main.js): each step reads its modules; when a run's phase changes, the mode that
 * phase starts in is asked for (wantMode) and what to do now is said; the win and the loss are said once.
 * mods: the scene's modules; modes: the mode state (modes.js).
 */
export function createPlays(level, mods, modes) {
  // A work can declare its own terminal predicates without registering a card.
  const authored = mods.find(m=>m.id==='invention' || m.id==='responses');
  let previousEnd=null;
  const list = playsOf(level).filter((p) => p.mods.every((m) => mods.some((x) => x.id === m)));
  const primary = list.find((p) => !p.alongside);
  const runs = primary ? list.filter((p) => !p.alongside) : list;
  const events = [];
  const at = new Map(list.map((p) => [p.id, { phase: null, end: null }]));
  // A collection goal can be reached halfway through another game. Its outcome and
  // checkpoints follow the primary game, regardless of the order in the declaration.
  if (primary) for (const p of list) if (p.alongside) at.set(p.id, at.get(primary.id));
  const run = level.cycle || 0; // which run this is (0 the first: world.js nextRun counts them)
  const read = (w) => { const m = mods.find((x) => x.id === w?.mod); return m ? !!m.readout?.()?.[w.is] : false; };
  return {
    list, events,
    // A run replayed from its opening also restores its opening wallet and temporary skills.
    // Saving their mid-run state without the placed defences would charge for towers that vanish.
    get canSave() {
      return runs.every((p) => p.after.lost.go !== 'again' || at.get(p.id).end === 'won');
    },
    wantMode: null, // a mode to go to (the runtime does it: main.js enterMode; sim.js just sets it)
    step() {
      events.length = 0; this.wantMode = null;
      if (authored && previousEnd!==authored.end) {
        previousEnd=authored.end;
        if (previousEnd) events.push({type:'play-'+previousEnd, play:authored.id, after:'again'});
      }
      for (const p of runs) {
        const s = at.get(p.id);
        if (s.end) continue;
        if (read(p.goal.lost)) { s.end = 'lost'; events.push({ type: 'play-lost', play: p.id, after: p.after.lost.go, text: `${p.name}输了：${p.goal.lose}` }); continue; }
        const m = mods.find((x) => x.id === p.phase.mod);
        const ph = m ? p.phase.of(m.readout()) : null;
        if (read(p.goal.won)) {
          s.phase = ph; s.end = 'won';
          events.push({ type: 'play-won', play: p.id, after: p.after.won.go, run: run + 1, text: `${runName(p, run + 1)}赢了：${winText(p,level)}` });
          continue;
        }
        if (ph && ph !== s.phase) {
          s.phase = ph;
          // Calling a wave from a regroupable field is an order in the
          // player's current view. Keep their pan, zoom and facing intact.
          const keep = ph === 'fight' && level.waves?.watch?.regroup && modes?.now;
          const want = keep ? modes.now.id : ph === 'prep' && level.modes?.start || p.modes.phases[ph];
          if (want && modes?.list.some((x) => x.id === want)) this.wantMode = want;
          const mode = want && modes?.list.some((x) => x.id === want) ? want : 'body';
          const say = mods.map((m) => m.phaseHint?.(ph, mode)).find(Boolean) || PHASE_SAY[ph]?.[mode];
          if (say) events.push({ type: 'play-phase', play: p.id, phase: ph, text: say });
        }
      }
    },
    // after a fall the run goes on where it was (the modules keep their own state)
    reset() {},
    readout() {
      if (authored && !list.length) return {[authored.id]:authored.readout()};
      return Object.fromEntries(list.map((p) => [p.id, { ...at.get(p.id), run: run + 1 }]));
    },
    // on the status line: which run it is, once there has been one before (第 2 夜)
    chips() { return run ? runs.map((p) => ({ id: `play-${p.id}`, text: runName(p, run + 1) })) : []; },
  };
}
