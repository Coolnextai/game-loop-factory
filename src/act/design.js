// A game's design skeleton as data (docs/24 §2.1, plan SC.5): what the player wants to be, the three loops
// (seconds, a run, the long line), the acts, the resources (where each comes from and goes), the lines the
// hero grows along and how the foes grow with it, the interlocks between loops and resources, the pacing,
// the player's script (P1…), and every part the game is made of (the base's systems and the gameplay
// modules) with where it hangs: which loop, what choice it adds, what it costs, how the foes or the world
// answer it, which growth line, which resources, which script lines; and the four checks of docs/24
// (useful, does not crush another choice, has a cost, is answered), each 好 / 缺 / 待定. The first three are
// marked by hand; 有回应 is worked out (SC.13): the foes and the world answer resources, not features. A part
// that gives the player a choice is answered by its own answer, or else by the answer of a resource it moves
// (raises, lowers or spends); if neither, it fails, and a new module that moves nothing is caught.
//
//   checkDesign(d, { mods, levels, items, used })  -> { bad, loose, issues, flows, foes, sources, parts, content }
//       used: the modules the game's levels use (modsUsed(levels, mods)); every one of them must hang on it
//            (without it: every module there is, the sample's way)
//       bad: the data is wrong (a missing field, an id twice, a reference to nothing, a module or a
//            script line that hangs nowhere); loose: parts in no loop; issues: parts with a check not 好;
//            flows: resources that only come in (SC.12): a flow nothing spends or lowers is a countdown, not a
//            choice; a progress that only rises (story flags) must say what it opens
//       sources: with the game's levels ([{ id, spec }]) and items, where every thing comes from against the
//            design's classes of things (d.items, SC.18, sources.js): its wrongs go into bad
//       parts: the skeleton's parts and those read from the modules' hang (SC.14); content: with the levels, the
//            content that makes stronger no verb of the game's seconds (contentOf)
//   designPage(d)             -> the checkup as a page for the user (docs/25, scripts/design.mjs)
//
// The design is the skeleton new ideas hang on (docs/24 §3). Where a gameplay module hangs is declared in its own
// code (SC.14): MOD.hang { loop, line, moves, verbs, choice, cost, answer, content? }, in the words of HANG below,
// which every game shares; a game's resources and lines say which sort they are (sort, else their id). A module the
// game's levels use but its skeleton does not name gets its part from that declaration (auto: true), with what it
// lacks here (a resource or a line this game has not got) and its first three checks 待定 until the user plays;
// what the skeleton writes of a part wins over the declaration. Content a module offers (cards on an altar) says
// which verbs it makes stronger, and a game whose seconds have none of them is caught (contentOf).

import { checkSources, WAYS } from './sources.js';
import { buildLevel } from './level.js';
import { withParts } from './parts.js';

// The words a module's hang is written in (SC.14), the same in every game: the sorts of resource it moves, the
// line the hero grows along with it, the verbs of the moment it is played with (modifiers.js verbsOf reads a
// card's from what it changes).
export const HANG = {
  sorts: { gold: '钱', goods: '货', time: '时间', risk: '风险', wanted: '通缉', relics: '遗物', cards: '卡', tools: '工具', flags: '故事进度', held: '守住的地方' },
  lines: { gear: '武器装备', relics: '遗物', cards: '选卡', abilities: '本事', town: '镇子', tools: '工具' },
  verbs: { run: '跑', jump: '跳', sneak: '潜行', fight: '打', hook: '钩', climb: '爬', swim: '游', build: '摆' },
};
const sortOf = (x) => x.sort || x.id;

/** What is wrong with a module's hang (the code layer's list, SC.14); empty when it is fine. */
export function checkHang(m) {
  const h = m.hang; const at = `玩法模块 ${m.id}（${m.name}）`;
  if (!h) return [`${at}没声明挂在骨架哪里：在它的 MOD 里写 hang（哪层循环、动哪些资源、哪条线、玩家多了什么选择）`];
  const out = [];
  if (h.loop !== null && !LOOPS.includes(h.loop)) out.push(`${at}：hang.loop 是 ${LOOPS.join(' / ')}，不在循环里写 null`);
  if (h.line !== undefined && !HANG.lines[h.line]) out.push(`${at}：hang.line ${h.line} 不认识（${Object.keys(HANG.lines).join(' / ')}）`);
  for (const s of h.moves || []) if (!HANG.sorts[s]) out.push(`${at}：hang.moves 里的 ${s} 不认识（${Object.keys(HANG.sorts).join(' / ')}）`);
  for (const v of h.verbs || []) if (!HANG.verbs[v]) out.push(`${at}：hang.verbs 里的 ${v} 不认识（${Object.keys(HANG.verbs).join(' / ')}）`);
  if (h.loop && !h.choice) out.push(`${at}：挂在循环里，要写玩家多了什么选择（hang.choice）`);
  if (h.choice && !h.cost) out.push(`${at}：要写这个选择的代价（hang.cost）`);
  return out;
}

/** A module's part in a game whose skeleton does not name it, read from its hang (SC.14). */
export function hangPart(d, m) {
  const h = m.hang || {};
  const lacks = [];
  const res = d.resources.filter((x) => (h.moves || []).includes(sortOf(x))).map((x) => x.id);
  const noRes = (h.moves || []).filter((s) => !d.resources.some((x) => sortOf(x) === s));
  if (noRes.length) lacks.push(`它动${noRes.map((s) => HANG.sorts[s] || s).join('、')}，这局的骨架里没有这种资源`);
  const line = h.line ? d.growth.find((g) => sortOf(g) === h.line) : null;
  if (h.line && !line) lacks.push(`它在“${HANG.lines[h.line] || h.line}”这条变强的线上，这局没有这条线`);
  return {
    id: m.id, kind: 'mod', name: m.name, loop: h.loop ?? null, choice: h.choice || '', cost: h.cost || '', answer: h.answer || '',
    growth: line?.id || null, resources: res, script: [], checks: { useful: '待定', fair: '待定', cost: '待定' },
    auto: true, lacks, note: ['骨架里没写，从模块的声明读出来的；前三关等用户玩过再标', ...lacks].join('；'), gaps: ['fresh', ...(lacks.length ? ['hang'] : [])],
  };
}

/** The game's parts: the skeleton's, and a part read from its hang for every module it uses and does not name. */
export function partsWith(d, mods = []) {
  return [...d.parts, ...mods.filter((m) => !d.parts.some((p) => p.kind === 'mod' && p.id === m.id)).map((m) => hangPart(d, m))];
}

/** The verbs of the game's seconds: what its moment loop says, and the verbs of the modules hung on it. */
export function momentVerbs(d, parts, mods) {
  const own = d.loops.find((l) => l.id === 'moment')?.verbs || [];
  return [...new Set([...own, ...parts.filter((p) => p.kind === 'mod' && p.loop === 'moment').flatMap((p) => mods.find((m) => m.id === p.id)?.hang?.verbs || [])])];
}

/** Content that hangs nowhere (SC.14): each module's content in each level (its hang.content), held to the verbs of
 *  the game's seconds. [{ mod, id, name, level, loop, verbs, why }] */
export function contentOf(d, levels, parts, mods) {
  const have = momentVerbs(d, parts, mods); const out = [];
  for (const m of mods) {
    if (!m.hang?.content) continue;
    const p = parts.find((q) => q.kind === 'mod' && q.id === m.id);
    for (const { id: level, spec } of levels) for (const c of m.hang.content(spec)) {
      const say = (vs) => vs.map((v) => HANG.verbs[v] || v).join('、');
      const why = !c.verbs.length ? '说不出它让哪种动作变强：它改的数不属于任何动作'
        : !c.verbs.some((v) => have.includes(v)) ? `它让${say(c.verbs)}变强，可这局几秒里玩家做的是${say(have)}` : null;
      if (why) out.push({ mod: m.id, id: c.id, name: c.name, level, loop: p?.loop || null, verbs: c.verbs, why });
    }
  }
  return out;
}

export const CHECKS = { useful: '有用', fair: '不碾压', cost: '有代价', answer: '有回应' };
const HAND = ['useful', 'fair', 'cost'];
export const MARKS = ['好', '缺', '待定'];
// A resource (SC.12) is a flow, which something raises and something spends or lowers, or a progress, which
// only rises and opens things. Each way in (from), way out (to) and reader (uses) names the part it goes through.
export const KINDS = { flow: '流动', progress: '进度' };
// the three loops by how long they last: seconds, one run (a night's raid, a day on the ranch), the long line.
// What a run is is the game's own (its loop's name and what); the ids are the same in every game.
const LOOPS = ['moment', 'run', 'long'];
// What a part that fails a check says about the base (docs/24, CLAUDE.md §2): the sample level is a probe, so a
// failed check is first read as a gap in the base, and says which plan item closes it. Only 'sample' is the
// sample level's own business, and its numbers are not put to the user.
export const GAPS = {
  rule: ['规则层还没做到只认性质', 'SC.6~SC.8 的性质表'],
  check: ['策划层少一项检查', '加一项检查补上'],
  answer: ['对手和世界怎么回应，没有通用的规则', '回应挂在资源上补上'],
  hang: ['模块和内容挂不上骨架', '模块在 MOD.hang 里声明（SC.14）；它动的资源、它在的线，这局的骨架里要有'],
  fresh: ['新加进来的，还没人判断过', '骨架里没写它，挂在哪是从模块的声明读的；用户玩过以后在骨架里写上它的四关'],
  sample: ['不是底座的缺口，是样板自己的事', '不拿去问用户'],
};

const ids = (xs = []) => xs.map((x) => x.id);

/** How the foes or the world answer a part (SC.13): { mark: '好'|'缺', text, from } — from is the resource it
 *  is answered through, or null for its own answer; a part that gives no choice needs none. */
export function answerOf(d, p) {
  if (!p.choice) return { mark: '好', text: p.answer || '', from: null, none: !p.answer };
  if (p.answer) return { mark: '好', text: p.answer, from: null };
  // a part read from a module's hang (SC.14) moves the resources of the sorts it declares
  const moved = (d.resources || []).filter((x) => (p.auto ? (p.resources || []).includes(x.id) : [...(x.from || []), ...(x.to || [])].some((e) => e.by === p.id)) && x.answer);
  if (moved.length) return { mark: '好', text: moved.map((x) => x.answer).join('；'), from: moved.map((x) => x.id) };
  return { mark: '缺', text: '', from: null };
}
const marksOf = (d, p) => ({ ...p.checks, answer: answerOf(d, p).mark });
const twice = (xs) => xs.filter((x, i) => xs.indexOf(x) !== i);

/** The gameplay modules a game's levels really use ([{ id, spec }], by day and by night): the ones its skeleton
 *  must hang (SC.10: a game is the base and one or two gameplays, not every module there is). */
export function modsUsed(levels, mods) {
  const on = new Set();
  const camp = levels[0]?.spec || {};
  for (const { spec } of levels) for (const phase of [null, 'night']) {
    let level; try { level = buildLevel(withParts({ ...spec, parts: { ...(camp.parts || {}), ...(spec.parts || {}) }, foeKinds: { ...(camp.foeKinds || {}), ...(spec.foeKinds || {}) }, items: [...(spec === camp ? [] : camp.items || []), ...(spec.items || [])] }), { phase }); } catch { continue; }
    for (const m of mods) if (m.uses(level)) on.add(m.id);
  }
  return mods.filter((m) => on.has(m.id));
}

export function checkDesign(d, { mods = [], levels = null, items = null, used = null } = {}) {
  const bad = [];
  for (const k of ['game', 'name', 'fantasy', 'loops', 'acts', 'resources', 'growth', 'interlocks', 'pacing', 'script', 'parts']) {
    if (d?.[k] === undefined || (Array.isArray(d[k]) && !d[k].length)) bad.push(`缺 ${k}`);
  }
  if (bad.length) return { bad, loose: [], issues: [] };
  const loops = ids(d.loops); const res = ids(d.resources); const growth = ids(d.growth); const script = ids(d.script); const parts = ids(d.parts);
  if (loops.join() !== LOOPS.join()) bad.push(`循环要三层：${LOOPS.join('、')}（现在是 ${loops.join('、')}）`);
  const own = d.loops.find((l) => l.id === 'moment')?.verbs;
  if (!Array.isArray(own) || !own.length) bad.push(`几秒那层要写 verbs：玩家这几秒用哪几种动作（${Object.keys(HANG.verbs).join(' / ')}）`);
  for (const v of own || []) if (!HANG.verbs[v]) bad.push(`几秒那层的动作 ${v} 不认识（${Object.keys(HANG.verbs).join(' / ')}）`);
  for (const x of [...d.resources, ...d.growth]) if (x.sort !== undefined && !HANG.sorts[x.sort] && !HANG.lines[x.sort]) bad.push(`${x.id}：sort ${x.sort} 不认识`);
  for (const [what, xs] of [['循环', loops], ['资源', res], ['变强的线', growth], ['咬合', ids(d.interlocks)], ['玩家脚本', script], ['部件', parts], ['幕', ids(d.acts)]]) {
    for (const x of twice(xs)) bad.push(`${what} ${x} 写了两次`);
  }
  for (const g of d.growth) if (!g.hero || typeof g.foe !== 'string') bad.push(`变强的线 ${g.id}：要写玩家怎么变强（hero）和对手怎么跟着变（foe，没有就写空的，检查会查出来）`);
  for (const x of d.resources) if (x.answer !== undefined && typeof x.answer !== 'string') bad.push(`资源 ${x.id}：answer 写这种资源涨了，对手和世界怎么回应`);
  for (const x of d.resources) {
    const at = `资源 ${x.id}`;
    if (!KINDS[x.kind]) bad.push(`${at}：种类要写 ${Object.keys(KINDS).join(' / ')}`);
    for (const k of ['from', 'to', 'uses']) {
      if (!Array.isArray(x[k])) { bad.push(`${at}：${k} 要写成 [{ by: 部件, what }]`); continue; }
      for (const e of x[k]) {
        const p = d.parts.find((q) => q.id === e.by);
        if (!p) bad.push(`${at}：${k} 里的 ${e.by} 不是部件`);
        else if (!(p.resources || []).includes(x.id)) bad.push(`${at}：说经过 ${e.by}，可部件 ${e.by} 的资源里没有它`);
        if (!e.what) bad.push(`${at}：${k} 里经过 ${e.by} 的那条要写怎么来、怎么去（what）`);
      }
    }
  }
  for (const p of d.parts) for (const r of p.resources || []) {
    const x = d.resources.find((y) => y.id === r);
    if (x && !['from', 'to', 'uses'].some((k) => (x[k] || []).some((e) => e.by === p.id))) bad.push(`部件 ${p.id} 说接到资源 ${r}，可资源 ${r} 的来处、去处、读它的都没写它`);
  }
  const known = new Set([...loops, ...res, ...growth, ...parts]);
  for (const k of d.interlocks) {
    if ((k.links || []).length < 2) bad.push(`咬合 ${k.id}：至少连两样`);
    for (const l of k.links || []) if (!known.has(l)) bad.push(`咬合 ${k.id} 连到 ${l}：没有这个循环、资源、线或部件`);
  }
  for (const p of d.parts) {
    const at = `部件 ${p.id}`;
    if (p.loop !== null && !loops.includes(p.loop)) bad.push(`${at}：循环 ${p.loop} 不存在（不在循环里写 null）`);
    if (p.growth !== null && p.growth !== undefined && !growth.includes(p.growth)) bad.push(`${at}：变强的线 ${p.growth} 不存在`);
    for (const r of p.resources || []) if (!res.includes(r)) bad.push(`${at}：资源 ${r} 不存在`);
    for (const s of p.script || []) if (!script.includes(s)) bad.push(`${at}：玩家脚本 ${s} 不存在`);
    for (const c of HAND) {
      const m = p.checks?.[c];
      if (!MARKS.includes(m)) bad.push(`${at}：${CHECKS[c]}要写 ${MARKS.join(' / ')}`);
    }
    if (p.checks && 'answer' in p.checks) bad.push(`${at}：有回应不手标，由检查从它自己的回应和它动的资源算出来（SC.13）`);
    const fails = Object.values(marksOf(d, p)).some((m) => m !== '好');
    if (fails && !p.note) bad.push(`${at}：有没过的关，要在 note 里说为什么`);
    if (fails && !(p.gaps || []).length) bad.push(`${at}：有没过的关，要在 gaps 里写它是底座缺哪一项（${Object.keys(GAPS).join(' / ')}）`);
    for (const g of p.gaps || []) if (!GAPS[g]) bad.push(`${at}：缺口 ${g} 不认识（${Object.keys(GAPS).join(' / ')}）`);
  }
  // every gameplay module declares where it hangs (SC.14); one the game uses and its skeleton does not name hangs by
  // that declaration (partsWith). used: the modules this game's levels use (modsUsed); a game need not hang one it never opens
  for (const m of mods) bad.push(...checkHang(m));
  const all = partsWith(d, used || mods);
  for (const p of d.parts) if (p.kind === 'mod' && mods.length && !mods.some((m) => m.id === p.id)) bad.push(`部件 ${p.id} 说是玩法模块，可没有这个模块`);
  for (const s of script) if (!d.parts.some((p) => (p.script || []).includes(s))) bad.push(`玩家脚本 ${s} 没有部件负责`);
  const loose = all.filter((p) => p.loop === null).map((p) => p.id);
  const issues = all.map((p) => [p, marksOf(d, p)]).filter(([, m]) => Object.values(m).some((x) => x !== '好')).map(([p, m]) => ({
    id: p.id, name: p.name, fails: Object.keys(CHECKS).filter((c) => m[c] !== '好').map((c) => `${CHECKS[c]}${m[c]}`), note: p.note, gaps: p.gaps || [], auto: !!p.auto,
  }));
  const flows = [];
  for (const x of d.resources) {
    if (!(x.from || []).length) flows.push({ id: x.id, name: x.name, what: '没有来处：没有部件让它涨' });
    if (x.kind === 'flow' && !(x.to || []).length) flows.push({ id: x.id, name: x.name, what: '只进不出：没有部件让它降或把它用掉，玩家没法拿它做选择，它只是一个倒计时' });
    if (x.kind === 'progress' && !x.opens) flows.push({ id: x.id, name: x.name, what: '只升的进度，没写它打开什么' });
  }
  const foes = d.growth.filter((g) => !g.foe).map((g) => ({ id: g.id, name: g.name, what: '玩家沿这条线变强，对手和世界不跟着变' }));
  // where things come from (SC.18): read from the levels, held to what the design says of each class
  const sources = levels ? checkSources(d, levels, items || levels.flatMap((l) => l.spec.items || [])) : null;
  if (sources) bad.push(...sources.bad);
  const content = levels ? contentOf(d, levels, all, mods) : [];
  return { bad, loose, issues, flows, foes, sources, parts: all, content };
}

/** The page's part on where things come from (SC.18): the four ways, then each class, its ways and why, and
 *  what the levels really hand out. */
function itemsPage(d, r) {
  if (!d.items) return [];
  const rows = r.sources?.rows || [];
  const found = (c) => rows.find((x) => x.class.id === c.id)?.items || [];
  const how = (ways) => [...new Set(ways.map((s) => `${WAYS[s.way].name}${s.random ? '（随机）' : ''}`))].join('、');
  const marks = (c) => Object.entries(c.checks || {}).filter(([, m]) => m !== '好').map(([k, m]) => `${CHECKS[k]}${m}`).join('、') || '四关都过';
  return [
    '## 东西从哪来（SC.18）', '',
    '拿东西有四条路，每条给玩家一种选择、也要付一种代价；每类东西走哪几条路、为什么，在骨架里定（`src/act/design/' + d.game + '.json` 的 items），检查从关卡数据里查出每件东西真从哪来，对不上就不过：每件东西都要有来处；一类东西不能从它没写的路来；写了“不靠运气”的不能随机给；推进要用的东西（开路的悬赏要交的、炸墙的、开那个锁着的箱子的）不能只靠随机拿到。掉率不一件件调，以后用模拟定（`src/act/sources.js`）。', '',
    '| 路 | 给玩家什么选择 | 代价 |', '|---|---|---|',
    ...Object.entries(WAYS).filter(([k]) => k !== 'start').map(([, w]) => `| ${w.name} | ${cell(w.choice)} | ${cell(w.cost)} |`), '',
    '| 类 | 按什么认 | 走哪几条路 | 为什么 | 对手和世界怎么回应 | 四关 | 关卡里真从哪来 |', '|---|---|---|---|---|---|---|',
    ...d.items.map((c) => `| ${cell(c.name)} | ${cell(Object.entries(c.match || {}).map(([k, v]) => `${k}=${v}`).join('，'))} | ${cell(c.ways.map((w) => WAYS[w]?.name || w).join('、'))}${c.random === false ? '，不靠运气' : ''} | ${cell(c.why)} | ${cell(c.answer)} | ${cell(marks(c))} | ${cell(found(c).map((x) => `${x.item.name}${x.need ? '（推进要）' : ''}：${how(x.ways)}`).join('；'))} |`), '',
  ];
}

const cell = (s) => String(s ?? '').replace(/\|/g, '／').replace(/\n/g, ' ') || '—';

/** The skeleton and the checkup as a page (docs/25). */
export function designPage(d, { mods = [], levels = null, items = null } = {}) {
  const r = checkDesign(d, { mods, levels, items });
  const loopName = Object.fromEntries(d.loops.map((l) => [l.id, l.name.split('：')[0]]));
  const growthName = Object.fromEntries(d.growth.map((g) => [g.id, g.name]));
  const resName = Object.fromEntries(d.resources.map((x) => [x.id, x.name]));
  const partName = Object.fromEntries(r.parts.map((p) => [p.id, p.name.split('（')[0]]));
  const via = (es = []) => es.map((e) => `${e.what}（${partName[e.by] || e.by}）`).join('；');
  const mark = (p) => { const m = marksOf(d, p); return Object.keys(CHECKS).map((c) => (m[c] === '好' ? '' : `${CHECKS[c]}${m[c]}`)).filter(Boolean).join('、') || '四关都过'; };
  const answerText = (p) => { const a = answerOf(d, p); return a.from ? `（接自${a.from.map((x) => resName[x]).join('、')}）${a.text}` : a.text; };
  const L = [
    `# 25 ${d.name}：策划骨架和体检`, '',
    `> 由 \`node scripts/design.mjs --write\` 从 \`src/act/design/${d.game}.json\` 生成，别手改；改骨架改那份数据。做法见 docs/24 第 2.1 节，计划 SC.5。`,
    `> 来源：${d.source}`, '',
    '## 玩家想当什么', '', d.fantasy, '',
    '## 三层循环', '', '| 层 | 在做什么 | 玩家在权衡什么 |', '|---|---|---|',
    ...d.loops.map((l) => `| ${cell(l.name)} | ${cell(l.what)} | ${cell((l.choices || []).join('；'))} |`), '',
    `几秒里玩家用的动作：${momentVerbs(d, r.parts, mods).map((v) => HANG.verbs[v] || v).join('、')}（这一层自己写的，加上挂在这一层的玩法模块声明的；卡牌这些内容要让其中一种变强，SC.14）`, '',
    '## 三幕', '', '| 幕 | 地方 | 头目 | 打完开了什么 |', '|---|---|---|---|',
    ...d.acts.map((a) => `| ${cell(a.name)} | ${cell(a.levels.join('、'))} | ${cell(a.boss)} | ${cell(a.opens)} |`), '',
    '## 资源：从哪来，到哪去', '',
    '流动的资源要有部件让它涨、有部件让它降或用掉；只升的进度要写它打开什么（SC.12，检查拦着）。括号里是经过哪个部件。', '',
    '| 资源 | 种类 | 从哪来 | 到哪去 | 还有谁读它 | 它动了，对手和世界怎么回应 |', '|---|---|---|---|---|---|',
    ...d.resources.map((x) => `| ${cell(x.name)} | ${KINDS[x.kind] || x.kind} | ${cell(via(x.from))} | ${cell(x.kind === 'progress' ? `打开${x.opens || '？'}` : via(x.to))} | ${cell(via(x.uses))} | ${cell(x.answer)} |`), '',
    '## 变强的线（玩家怎么变强，对手怎么跟着变）', '', '| 线 | 玩家 | 对手 |', '|---|---|---|',
    ...d.growth.map((g) => `| ${cell(g.name)}${g.restored ? '（还原的）' : ''} | ${cell(g.hero)} | ${cell(g.foe)} |`), '',
    `对手整体：${d.foeGrowth || '—'}`, '',
    '## 咬合（循环和资源怎么互相喂）', '',
    ...d.interlocks.map((k, i) => `${i + 1}. ${k.what}${k.restored ? '（还原的）' : ''}`), '',
    '## 节奏和教学', '', ...d.pacing.map((p) => `- ${p}`), '',
    ...itemsPage(d, r),
    '## 体检：每个部件挂在哪，过没过四关', '',
    '四关（docs/24）：有用（多了选择）、不碾压（别的选择没变得没必要）、有代价、有回应（对手或世界会反应）。前三关"好"是我的判断；有回应由检查算：部件自己写了回应，或者它动了某种资源、那种资源有回应（"接自……"），给玩家选择的部件两样都没有就是"缺"（SC.13）。"缺""待定"是没过，没过的先读作底座缺哪一项（下一节）。', '',
    '| 部件 | 挂在哪层 | 多了什么选择 | 代价 | 对手怎么回应 | 变强的线 | 资源 | 玩家脚本 | 四关 |', '|---|---|---|---|---|---|---|---|---|',
    ...r.parts.map((p) => `| ${cell(p.name)}${p.kind === 'mod' ? '（玩法模块）' : ''}${p.auto ? '（骨架没写，读的模块声明）' : ''} | ${cell(p.loop ? loopName[p.loop] : '不在循环里')} | ${cell(p.choice)} | ${cell(p.cost)} | ${cell(answerText(p))} | ${cell(p.growth ? growthName[p.growth] : '')} | ${cell((p.resources || []).map((x) => resName[x]).join('、'))} | ${cell((p.script || []).join(' '))} | ${cell(mark(p))} |`), '',
    '## 资源检查查出来的', '',
    ...(r.flows.length ? r.flows.map((x) => `- **${x.name}**：${x.what}`) : ['- 没有']), '',
    '## 内容挂不上的', '',
    '玩法模块给的内容（选卡台上的卡……）从它改的数读出让哪种动作变强，这局几秒里没有这种动作的，挂不上（SC.14）。', '',
    ...(r.content.length ? r.content.map((x) => `- **${x.name}**（${x.level}）：${x.why}`) : ['- 没有']), '',
    '## 对手不跟着变的线', '',
    ...(r.foes.length ? r.foes.map((x) => `- **${x.name}**：${x.what}`) : ['- 没有']), '',
    '## 体检出来的：底座缺哪一项', '',
    '海盗岛是探针：没过关的地方先问底座缺什么，不拿样板自己的数值去问用户（CLAUDE.md 第 2 节）。', '',
    ...(r.issues.length ? Object.entries(GAPS).flatMap(([g, [name, fix]]) => {
      const xs = r.issues.filter((x) => x.gaps.includes(g));
      return xs.length ? [`### ${name}（${fix}）`, '', ...xs.map((x) => `- **${x.name}**（${x.fails.join('、')}）：${x.note}`), ''] : [];
    }) : ['没有没过关的。', '']),
    `不在循环里的（是地基或入口，不是玩法）：${r.loose.length ? r.loose.map((id) => r.parts.find((p) => p.id === id).name).join('、') : '没有'}`, '',
    '## 还原的部分', '',
    '写着"还原的"的变强的线和咬合，是我从 docs/22 推出来的：docs/22 说用户定稿里有"六条变强的线""六条咬合"，但没写是哪六条。用户的原文在的话，照原文改 `src/act/design/harbor.json`。', '',
  ];
  if (r.bad.length) L.push('## 数据有错', '', ...r.bad.map((b) => `- ${b}`), '');
  return L.join('\n');
}
