// The implementation plan (docs/plan.json, docs/21): check that it holds together, say where we are,
// and keep the table in docs/21 in step with it.
//   node scripts/plan.mjs          where we are: the stage, the item being done, what is ready next
//   node scripts/plan.mjs --factory  capability map and evidence for each work
//   node scripts/plan.mjs --write  rewrite the table in docs/21 and the entry page docs/现在.md from docs/plan.json
//   node scripts/plan.mjs --log W2.6 [分钟] [美元]
//                                  write what an item took into docs/plan.json (spent); with no minutes they
//                                  come from its commits, with no dollars from the minutes at plan.rate
// test/plan.test.js runs checkPlan() in npm test, so a plan that drifts fails the tests.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { priorities, factorySummary } from './factory.mjs';
import { qualification, reviewSummary } from './plan-review.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (p) => path.join(ROOT, p);
// a commit names the items its subject starts with: "W2.3: ...", "W2.3 ...", or several "SP.2/SP.3: ..."
const names = (subject, id) => (subject.match(/^([A-Z][\w.]*(?:\/[A-Z][\w.]*)*)[: ]/)?.[1] || '').split('/').includes(id);
export const DOC = 'docs/21-实施计划.md';
const BEGIN = '<!-- plan:begin（由 node scripts/plan.mjs --write 生成，不要手改） -->';
const END = '<!-- plan:end -->';
// closed (12-15): no longer done on its own; its note says where it went (merged into another item, or dropped and why)
const STATUS = { todo: '未开始', doing: '**进行中**', done: '完成', closed: '收起' };
const over = (it) => it.status === 'done' || it.status === 'closed';
// who put an item in the plan (from plan.fromSince on): the user, or me (and then whether the user agreed)
export const FROM = ['用户', '我提的', '我提的，用户同意'];
const money = (usd) => `${usd < 10 ? usd.toFixed(1) : Math.round(usd)} 美元`;
const span = (min) => (min < 90 ? `${Math.round(min)} 分钟` : `${(min / 60).toFixed(1)} 小时`);
/** What an item took, as the table shows it: "47 分钟，约 12 美元（估）". */
export const spentText = (sp) => (sp ? `${span(sp.min)}，约 ${money(sp.usd)}${sp.est ? '（估）' : ''}` : '');

export const readPlan = () => JSON.parse(fs.readFileSync(at('docs/plan.json'), 'utf8'));

// every problem with the plan, as plain sentences; [] when it holds together
export function checkPlan(plan = readPlan(), { git = true } = {}) {
  const { errors: bad, blocked } = qualification(plan);
  const stages = new Map(plan.stages.map((s) => [s.id, s]));
  const order = plan.stages.map((s) => s.id);
  const items = new Map();
  for (const it of plan.items) {
    if (items.has(it.id)) bad.push(`${it.id} 出现了两次`);
    items.set(it.id, it);
  }
  // each stage planned in detail has its own player script (docs/21 the camp's, docs/22 the sample level's)
  const loops = plan.loops ?? [plan.loop];
  const actions = new Set(loops.flatMap((l) => l.actions.map((a) => a.id)));
  const subs = new Map(plan.substrate.map((f) => [f.id, f]));
  const cap = JSON.parse(fs.readFileSync(at('docs/data/capability-map.json'), 'utf8'));
  for (const it of plan.items) {
    if (!stages.has(it.stage)) bad.push(`${it.id}：没有 ${it.stage} 这一步`);
    if (!STATUS[it.status]) bad.push(`${it.id}：状态 ${it.status} 不认识`);
    if (!it.serves?.length) bad.push(`${it.id}：不服务于任何玩家动作或地基（看到什么做什么）`);
    for (const s of it.serves ?? []) if (!actions.has(s) && !subs.has(s)) bad.push(`${it.id}：服务的 ${s} 不存在`);
    for (const s of it.systems ?? []) if (!cap.systems[s]) bad.push(`${it.id}：系统 ${s} 不在 capability-map 里`);
    if (!it.done?.length) bad.push(`${it.id}：没写怎样才算做完`);
    if (it.status === 'done' && !it.spent) bad.push(`${it.id} 完成了，但没记用时和用量：跑 node scripts/plan.mjs --log ${it.id}`);
    if (it.spent && !(it.spent.min >= 0 && it.spent.usd >= 0)) bad.push(`${it.id}：用时和用量要写成 { min, usd }`);
    if (it.status === 'closed' && !it.note?.trim()) bad.push(`${it.id} 收起了，但 note 没写并到哪里或为什么不做`);
    if (it.status === 'closed' && it.wait) bad.push(`${it.id} 收起了，就不再等用户：去掉 wait`);
    for (const d of it.deps ?? []) {
      const dep = items.get(d);
      if (!dep) { bad.push(`${it.id}：依赖的 ${d} 不存在`); continue; }
      if (it.status === 'closed') continue;
      if (!over(it) && dep.status === 'closed') bad.push(`${it.id}：依赖的 ${d} 已收起，改接承担验收的工作项`);
      if (order.indexOf(dep.stage) > order.indexOf(it.stage)) bad.push(`${it.id}：依赖更后面一步的 ${d}`);
      if (it.status !== 'todo' && dep.status !== 'done') bad.push(`${it.id} 已开始，但它依赖的 ${d} 还没做完`);
      if (it.status !== 'todo' && blocked.has(d)) bad.push(`${it.id} 已开始，但 ${d} 验收无效`);
    }
  }
  // who put an item in (12-14, docs/24): from the stage plan.fromSince on, each item says whether the user asked
  // for it or I proposed it; what I proposed does not start until the user has agreed to it
  const since = order.indexOf(plan.fromSince);
  for (const it of plan.items) {
    if (since < 0 || order.indexOf(it.stage) < since) continue;
    if (!FROM.includes(it.from)) bad.push(`${it.id}：写明谁提的（from：${FROM.join(' / ')}）`);
    else if (it.from === '我提的' && !['todo', 'closed'].includes(it.status)) bad.push(`${it.id} 是我提的、用户还没同意，不能开始：先问用户`);
  }
  // every item not yet done says why (CLAUDE.md §5): why it is done, which gameplay (docs/20 §4.1) and which
  // foundation (docs/20 §5, or a layer of docs/24) it serves, and what was dropped; a new session reads the
  // reasons here, not in a conversation it cannot see
  const why = plan.why ?? { gameplays: [], foundations: [] };
  const founds = new Set([...plan.substrate.map((f) => f.id), ...why.foundations]);
  for (const it of plan.items.filter((x) => !over(x))) {
    const w = it.why;
    if (!w) { bad.push(`${it.id}：没写 why（为什么做、服务哪个玩法、补哪项地基、放弃了什么）`); continue; }
    if (!w.reason?.trim()) bad.push(`${it.id}：why.reason 没写为什么做`);
    if (!w.gameplay?.length) bad.push(`${it.id}：why.gameplay 没写服务哪个玩法`);
    for (const g of w.gameplay ?? []) if (!why.gameplays.includes(g)) bad.push(`${it.id}：玩法"${g}"不在 plan.why.gameplays 里`);
    if (!w.foundation?.length) bad.push(`${it.id}：why.foundation 没写补哪项地基`);
    for (const f of w.foundation ?? []) if (!founds.has(f)) bad.push(`${it.id}：地基"${f}"不是 F 编号，也不在 plan.why.foundations 里`);
    if (typeof w.dropped !== 'string' || !w.dropped.trim()) bad.push(`${it.id}：why.dropped 没写放弃了什么（没有就写"无"）`);
  }
  // no loops among the deps
  const seen = new Map();
  const visit = (id, trail) => {
    if (seen.get(id) === 'done') return;
    if (seen.get(id) === 'open') { bad.push(`依赖绕成了圈：${[...trail, id].join(' → ')}`); return; }
    seen.set(id, 'open');
    for (const d of items.get(id)?.deps ?? []) if (items.has(d)) visit(d, [...trail, id]);
    seen.set(id, 'done');
  };
  for (const id of items.keys()) visit(id, []);
  const doing = plan.items.filter((it) => it.status === 'doing');
  if (doing.length > 1) bad.push(`同时在做 ${doing.map((it) => it.id).join('、')}：一次只做一项`);
  // a stage planned in detail covers its whole loop, its substrate and the systems docs/20 gives it
  for (const st of plan.stages.filter((s) => s.detail)) {
    const mine = plan.items.filter((it) => it.stage === st.id);
    for (const l of loops.filter((l) => l.stage === st.id)) {
      for (const a of l.actions.map((x) => x.id)) if (!mine.some((it) => it.serves.includes(a))) bad.push(`${st.id}：玩家动作 ${a} 没有工作项负责`);
    }
    for (const f of plan.substrate.filter((f) => f.stage === st.id)) {
      if (!mine.some((it) => it.serves.includes(f.id))) bad.push(`${st.id}：地基 ${f.id} ${f.name} 没有工作项负责`);
    }
    for (const [sys, v] of Object.entries(cap.systems)) {
      if (v.stage === st.capStage && !mine.some((it) => it.systems.includes(sys))) bad.push(`${st.id}：docs/20 给这一步的系统 ${sys}（${v.name}）没有工作项负责`);
    }
  }
  for (const st of plan.stages) {
    const mine = plan.items.filter((it) => it.stage === st.id);
    if ((st.status === 'done' || st.status === 'closed') && mine.some((it) => !over(it))) bad.push(`${st.id} 标成${STAGE[st.status]}，但还有没做完也没收起的工作项`);
    if (!STAGE[st.status]) bad.push(`${st.id}：状态 ${st.status} 不认识`);
  }
  // the route (docs/20 §1.1, 12-15): the steps of making one game, each with the items that build it; every item of
  // the route's stage sits in a step (but the last one, the user walking the whole route), and every item a step names is there
  if (plan.route) {
    const routeStage = plan.stages.find((s) => s.status === 'doing');
    const inSteps = plan.route.flatMap((r) => r.items);
    for (const id of inSteps) if (!items.has(id)) bad.push(`路线第 ${plan.route.find((r) => r.items.includes(id)).step} 步的 ${id} 不存在`);
    for (const it of plan.items.filter((x) => x.stage === routeStage?.id && !over(x))) {
      if (!inSteps.includes(it.id) && it.id !== plan.routeEnd) bad.push(`${it.id} 不在路线的任何一步里：写进 plan.json 的 route`);
    }
  }
  // an item already committed as finished has at least one commit whose message starts with its id
  // ("W2.3: ..."); one finished in the working tree gets it with the commit being made
  if (git) {
    let log = null; let committed = null;
    const sh = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    try { log = sh('log', '--format=%s'); committed = JSON.parse(sh('show', 'HEAD:docs/plan.json')); } catch { /* no git here, or no plan in HEAD yet */ }
    if (log && committed) {
      const subjects = log.split('\n');
      const doneInHead = new Set(committed.items.filter((x) => x.status === 'done').map((x) => x.id));
      for (const it of plan.items.filter((x) => x.status === 'done' && doneInHead.has(x.id))) {
        if (!subjects.some((s) => names(s, it.id))) bad.push(`${it.id} 标成完成，但找不到以"${it.id}:"开头的提交`);
      }
    }
  }
  // the entry page (SC.2): every doc is either read now or history, every listed path is there, every folder
  // of src/ and at the top is said to be the main line or the archive (and what it is), and docs/现在.md is the
  // page this plan makes
  if (plan.entry) {
    const listed = [...plan.entry.read, ...(plan.entry.ref || []), ...plan.entry.history, ...plan.entry.code].map((x) => x.path);
    for (const pth of listed) if (!fs.existsSync(at(pth))) bad.push(`${NOW}：列出的 ${pth} 不存在`);
    for (const d of fs.readdirSync(at('docs')).filter((x) => x.endsWith('.md') && `docs/${x}` !== NOW)) {
      if (!listed.includes(`docs/${d}`)) bad.push(`docs/${d} 没有归类：写进 plan.json 的 entry.read（现行）或 entry.history（历史）`);
    }
    for (const d of fs.readdirSync(at('src'))) if (!listed.includes(`src/${d}`)) bad.push(`src/${d} 没说是主线还是存档：写进 plan.json 的 entry.code`);
    const top = fs.readdirSync(at('.'), { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.') && !['node_modules', 'src', 'docs'].includes(d.name));
    for (const d of top) if (!listed.includes(d.name)) bad.push(`${d.name}/ 没说是什么：写进 plan.json 的 entry.code`);
    // what everyone reads first stays short enough to be read (SU.63): the rest belongs in entry.ref
    const size = plan.entry.read.reduce((n, x) => n + (fs.existsSync(at(x.path)) ? fs.readFileSync(at(x.path), 'utf8').length : 0), 0);
    if (size > READ_LIMIT) bad.push(`先读的几篇共 ${size} 字符，超过 ${READ_LIMIT}：把细节移到 entry.ref 里的文档`);
    const cur = fs.existsSync(at(NOW)) ? fs.readFileSync(at(NOW), 'utf8') : '';
    if (cur !== nowPage(plan)) bad.push(`${NOW} 和 docs/plan.json 不一致：跑 node scripts/plan.mjs --write`);
  }
  // the table in docs/21 is the one this plan makes
  const doc = fs.readFileSync(at(DOC), 'utf8');
  const a = doc.indexOf(BEGIN), b = doc.indexOf(END);
  if (a < 0 || b < a) bad.push(`${DOC} 里找不到计划表的标记`);
  else if (doc.slice(a + BEGIN.length, b).trim() !== table(plan).trim()) bad.push(`${DOC} 的计划表和 docs/plan.json 不一致：跑 node scripts/plan.mjs --write`);
  return bad;
}

export function table(plan) {
  const lines = [];
  for (const st of plan.stages.filter((s) => s.detail)) {
    lines.push(`**${st.id} ${st.name}**`, '', '| 项 | 做什么 | 谁提的 | 服务于 | 依赖 | 怎样算做完 | 状态 |', '|---|---|---|---|---|---|---|');
    for (const it of plan.items.filter((x) => x.stage === st.id)) {
      const note = it.note ? `<br>${it.note}` : '';
      const wait = it.wait && it.status !== 'done' ? `<br>等用户：${it.wait}` : '';
      const spent = it.spent ? `<br>用了 ${spentText(it.spent)}` : '';
      const target = it.factory ? `<br>创作收益　${it.factory.gain}<br>停手条件　${it.factory.stop}` : '';
      lines.push(`| ${it.id} | ${it.title}${target} | ${it.from || '—'} | ${it.serves.join(' ')} | ${it.deps.join(' ') || '—'} | ${it.done.join('；')} | ${STATUS[it.status]}${spent}${wait}${note} |`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

// what the stage has cost so far, and what its items left would cost at the same pace
function costLines(plan, mine) {
  const sum = (xs) => xs.reduce((a, it) => ({ min: a.min + it.spent.min, usd: a.usd + it.spent.usd, est: a.est || !!it.spent.est }), { min: 0, usd: 0, est: false });
  const spent = mine.filter((it) => it.spent);
  if (!spent.length) return [];
  const here = sum(spent);
  const left = mine.filter((it) => !over(it)).length;
  const finished = spent.filter((it) => it.status === 'done');
  const used = sum(finished);
  const per = { min: used.min / finished.length, usd: used.usd / finished.length };
  const all = sum(plan.items.filter((it) => it.spent));
  return [
    `花了：这一步 ${spent.length} 项共 ${spentText(here)}；全部记下的共 ${spentText(all)}`,
    ...(left && finished.length && !plan.factory?.current ? [`照这个速度：剩下 ${left} 项还要约 ${spentText({ min: per.min * left, usd: per.usd * left, est: true })}（按已完成项的平均数外推，是下限：后面的项更大，返工和试玩不在里面）`] : []),
  ];
}

/** Minutes an item took by its commits: from the commit before its first to its last ("W2.3: ..."). */
export function minutesFromGit(id) {
  const out = execFileSync('git', ['log', '--reverse', '--date-order', '--no-merges', '--format=%ct %s'], { cwd: ROOT, encoding: 'utf8' }).trim().split('\n');
  const rows = out.map((l) => ({ t: Number(l.slice(0, l.indexOf(' '))), s: l.slice(l.indexOf(' ') + 1) })).sort((a, b) => a.t - b.t);
  const mine = rows.map((r, i) => [r, i]).filter(([r]) => names(r.s, id));
  if (!mine.length) return null;
  const first = mine[0][1];
  const start = first > 0 ? rows[first - 1].t : mine[0][0].t;
  return Math.max(1, Math.round((mine.at(-1)[0].t - start) / 60));
}

/** The items waiting on the user (a decision, something to send, a play), not yet done. */
// what waits on the user, outside paused stages (a paused stage's playtests are not asked for while it is paused)
export function waiting(plan) {
  const priority = priorities(plan);
  return plan.items.filter((it) => it.wait && !over(it) && ((!priority.length && !plan.factory?.current) || priority.includes(it.id))
    && !['paused', 'closed'].includes(plan.stages.find((s) => s.id === it.stage)?.status));
}

// the stage being done, the item being done, and the items that can start (their deps done, their stage not paused)
function state(plan) {
  const items = new Map(plan.items.map((it) => [it.id, it]));
  const stage = plan.stages.find((s) => s.status === 'doing') ?? plan.stages.find((s) => s.status === 'todo');
  const doing = plan.items.find((it) => it.status === 'doing');
  const paused = new Set(plan.stages.filter((s) => s.status === 'paused' || s.status === 'closed').map((s) => s.id));
  const { blocked } = qualification(plan);
  const priority = priorities(plan);
  const available = plan.items.filter((it) => it.status === 'todo' && it.from !== '我提的' && !paused.has(it.stage) && !blocked.has(it.id)
    && it.deps.every((d) => items.get(d)?.status === 'done' && !blocked.has(d)));
  const ready = doing ? [] : available.filter((it) => (!priority.length && !plan.factory?.current) || priority.includes(it.id));
  const later = available.filter((it) => !ready.includes(it));
  return { stage, doing, ready, later, mine: plan.items.filter((it) => it.stage === stage?.id) };
}

export const NOW = 'docs/现在.md';
const READ_LIMIT = 30000;
const STAGE = { done: '完成', doing: '**正在做**', paused: '暂停', todo: '未开始', closed: '收起' };

/** An item's why in one line: the reason, then which gameplay and foundation it serves, then what was dropped. */
export const whyText = (it) => (it.why ? `${it.why.reason}（玩法：${it.why.gameplay.join(' / ')}；地基：${it.why.foundation.join(' / ')}${it.why.dropped && it.why.dropped !== '无' ? `；放弃了：${it.why.dropped}` : ''}）` : '');
const link = (p) => `[${p}](${p.startsWith('docs/') ? p.slice(5) : `../${p}`})`;
/** docs/现在.md: the one page anyone (a person, a new session) reads first; made from docs/plan.json. */
function focus(plan, doing, ready) {
  const active = doing ? [doing] : ready;
  const { reviews } = qualification(plan);
  return active.flatMap((it) => {
    if (!it.factory) return [];
    const { layer, gain, stop, followUp } = it.factory;
    const mine = reviews.filter((r) => r.id === it.id);
    const after = plan.items.filter((next) => next.acceptance && next.status === 'todo' && next.deps.includes(it.id)
      && next.deps.every((id) => id === it.id || plan.items.find((i) => i.id === id)?.status === 'done'));
    const waitingOnly = mine.some((r) => r.gaps.length) && mine.every((r) => r.gaps.every((g) => g === '待本人确认这版'));
    return ['- **' + it.id + ' · ' + layer + '**　' + gain, '  - 停手条件　' + stop,
      ...(waitingOnly ? ['  - 工程证据齐全，等本人确认这版。只处理新反馈或可复现的问题。'] : []),
      ...(after.length ? ['  - 通过后可选　' + after.map((i) => i.id + ' ' + Object.keys(i.acceptance).join('、')).join(' / ')] : []),
      ...(followUp ? ['  - 后续验证　' + followUp] : [])];
  });
}

export function factoryPage(plan) {
  return ['## 从底座到创作', '',
    '按玩法声明列出创作入口。字段仅说明能表达的范围。实测和本人结论限于对应作品，未选择的经历不要求补齐。', '',
    factorySummary(qualification(plan).reviews), '',
    '跨作品复查用 `node scripts/factory-check.mjs`。它不会调用模型或给作品判定好玩。详见[工厂验收](31-工厂验收.md)。', ''].join('\n');
}

export function nowPage(plan) {
  const { doing, ready, later } = state(plan);
  const e = plan.entry;
  const count = (st) => { const m = plan.items.filter((it) => it.stage === st.id); const shut = m.filter((it) => it.status === 'closed').length; return m.length ? `${m.filter((it) => it.status === 'done').length}/${m.length - shut}${shut ? `（另收起 ${shut}）` : ''}` : '—'; };
  const list = (xs, f) => (xs.length ? xs.map((x) => `- ${f(x)}`) : ['- 无']);
  return [
    '# 现在',
    '',
    '> 由 `node scripts/plan.mjs --write` 从 `docs/plan.json` 生成，不要手改；和计划不一致时 `npm test` 不过。想知道方向和来路，先读[主线](00-主线.md)。这一页只说今天做到哪。',
    '',
    '## 一句话', '', e.now, '',
    '## 当前优先项', '', ...focus(plan, doing, ready), '',
    ...(plan.route ? [
      '## 路线：做一个游戏的八步（docs/20 第 1.1 节）', '',
      '每一步先定“要不要、选哪种”，再调“好不好”。', '',
      '| 步 | 是什么 | 做什么 | 工作项 |', '|---|---|---|---|',
      ...plan.route.map((r) => `| ${r.step} | ${r.name} | ${r.what} | ${r.items.map((id) => { const it = plan.items.find((x) => x.id === id); return `${id}（${STATUS[it?.status]?.replace(/\*/g, '') ?? '?'}）`; }).join('、') || '—'} |`),
      '',
      ...(plan.route_note ? [plan.route_note, ''] : []),
      ...qualification(plan).notices.map((s) => '> ' + s + '\n'),
    ] : []),
    '## 进度', '', '| 步 | 做什么 | 状态 | 完成的项 |', '|---|---|---|---|',
    ...plan.stages.filter((st) => st.status !== 'closed').map((st) => `| ${st.id} | ${st.name} | ${STAGE[st.status]} | ${count(st)} |`),
    '',
    ...plan.stages.filter((st) => st.note && st.status === 'doing').map((st) => `- ${st.id}：${st.note}`),
    ...(plan.stages.some((st) => st.status === 'closed') ? [`- 收起的旧步（不再往前推，每项去了哪里写在 docs/21 计划表的备注里）：${plan.stages.filter((st) => st.status === 'closed').map((st) => `${st.id} ${st.name.split('：')[0].split('（')[0]}`).join('；')}`] : []),
    '',
    '## 正在做', '', ...list(doing ? [doing] : [], (it) => `${it.id} ${it.title}${it.why ? `\n  - 为什么：${whyText(it)}` : ''}${it.note ? `\n  - 写到哪了：${it.note}` : ''}`), '',
    '## 可以开始', '', ...list(ready, (it) => `${it.id} ${it.title}`), '',
    '## 已有前提，当前不排入主线', '', later.map((it) => it.id).join('、') || '无', '',
    factoryPage(plan),
    '## 等用户', '', ...list(waiting(plan), (it) => `${it.id}：${it.wait}`), '',
    '## 先读这些（现行）', '', '| 文件 | 讲什么 |', '|---|---|', ...e.read.map((x) => `| ${link(x.path)} | ${x.what} |`), '',
    ...(e.ref?.length ? ['## 用到时再读', '', '| 文件 | 讲什么 |', '|---|---|', ...e.ref.map((x) => `| ${link(x.path)} | ${x.what} |`), ''] : []),
    '## 历史（不用读，查来由时再看）', '', '| 文件 | 讲什么 |', '|---|---|', ...e.history.map((x) => `| ${link(x.path)} | ${x.what} |`), '',
    '## 代码在哪', '', '| 位置 | 现在 | 是什么 |', '|---|---|---|', ...e.code.map((x) => `| \`${x.path}\` | ${x.live === true ? '主线' : x.live === false ? '存档' : x.live} | ${x.what} |`), '',
    '## 看现状的命令', '',
    '| 想知道 | 用什么 |', '|---|---|',
    '| 做到哪、正在做什么、在等用户什么、花了多少 | `node scripts/plan.mjs` |',
    '| 首版和追改能表达什么、还缺哪段实测 | `node scripts/plan.mjs --factory` |',
    '| 哪版作品通过了哪些验收，具体卡在哪里 | `node scripts/plan.mjs --review`，重放三版《雾原守灯》用 `node scripts/experience-audit.mjs` |',
    '| 一个游戏的策划骨架，每个部件挂在哪、过没过四关 | `node scripts/design.mjs`（`--write` 重新生成 docs/25） |',
    '| 开发中按影响选测 | 计划用 `node --test test/plan.test.js test/factory.test.js`，翻滚用 `npm run test:roll`，跨局成长用 `npm run test:growth`。见 [开发检查](14-白模运行时.md#11-怎么接着做) |',
    '| 组合完成多久能玩 | 基础运行通过即给线上草稿，保留原档。玩法检查按反馈和风险选做 |',
    '| 需要完整回归时 | 底座用下方 `act check`。其他按需用 `npm test`，两条不叠跑 |',
    '| 存档那条路（archive/）有没有坏 | `npm run test:archive`（约 2 分钟） |',
    '| 需要完整底座验证时 | `node bin/glf.js act check`（已含完整主线，不另跑 `npm test`） |',
    '| 一张图在玩家眼里是什么样（不用浏览器） | `node scripts/act-trace.mjs harbor --view=square`（`--map` 俯视全图，`--phase=night` 夜里） |',
    '| 真截图（一个地点一张） | `node scripts/act-shot.mjs <目录> --level harbor` |',
    '| 在浏览器里玩 | `node bin/glf.js act --level harbor`，或按 [暮光营地试玩](../README.md#暮光营地试玩) 运行当前仓库的版本 |',
    '| 主角能跳多高多远 | `node bin/glf.js act abilities`（结果在 `src/act/abilities.json`） |',
    '| 游戏里每样东西是什么、怎么撞 | 页面里按 B（名字和用途）、\\（碰撞）、\'（换模型） |',
    '',
  ].join('\n');
}

export function where(plan = readPlan()) {
  const { stage, doing, ready, mine } = state(plan);
  return [
    `这一步：${stage ? `${stage.id} ${stage.name}` : '全部做完'}（${mine.filter((it) => it.status === 'done').length}/${mine.filter((it) => it.status !== 'closed').length} 项完成）`,
    `正在做：${doing ? `${doing.id} ${doing.title}${doing.note ? `（${doing.note}）` : ''}` : '无'}`,
    ...focus(plan, doing, ready),
    ...(doing?.why ? [`为什么：${whyText(doing)}`] : []),
    `可以开始：${ready.length ? ready.map((it) => `${it.id} ${it.title}`).join('\n          ') : doing ? '无（先做完正在做的）' : '无'}`,
    `等用户：${waiting(plan).map((it) => `${it.id} ${it.wait}`).join('\n        ') || '无'}`,
    ...qualification(plan).notices, ...costLines(plan, mine),
  ].join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const plan = readPlan();
  const log = process.argv.indexOf('--log');
  if (log > 0) {
    const [id, minArg, usdArg] = process.argv.slice(log + 1);
    const it = plan.items.find((x) => x.id === id);
    if (!it) throw new Error(`--log: no item ${id}`);
    const min = minArg != null ? Number(minArg) : minutesFromGit(id);
    if (min == null || !(min >= 0)) throw new Error(`--log ${id}: no minutes given and no commits starting with "${id}:" to count them from`);
    const usd = usdArg != null ? Number(usdArg) : Math.round(min / 60 * plan.rate.usdPerHour * 10) / 10;
    it.spent = { min, usd, ...(minArg == null || usdArg == null ? { est: true, how: [minArg == null && '分钟按提交时间', usdArg == null && `美元按每小时 ${plan.rate.usdPerHour}`].filter(Boolean).join('，') } : {}) };
    fs.writeFileSync(at('docs/plan.json'), `${JSON.stringify(plan, null, 2)}\n`);
    console.log(`${id}：${spentText(it.spent)}\n`);
  }
  if (process.argv.includes('--write') || log > 0) {
    const doc = fs.readFileSync(at(DOC), 'utf8');
    const a = doc.indexOf(BEGIN), b = doc.indexOf(END);
    if (a < 0 || b < a) throw new Error(`${DOC}: no plan markers`);
    fs.writeFileSync(at(DOC), `${doc.slice(0, a + BEGIN.length)}\n\n${table(plan)}\n${doc.slice(b)}`);
    if (plan.entry) fs.writeFileSync(at(NOW), nowPage(plan));
  }
  console.log(process.argv.includes('--factory') ? factoryPage(plan)
    : process.argv.includes('--review') ? reviewSummary(plan) : where(plan));
  const bad = checkPlan(plan);
  if (bad.length) { console.log(`\n计划有 ${bad.length} 处不自洽：\n- ${bad.join('\n- ')}`); process.exitCode = 1; } else console.log('\n计划自洽。');
}
