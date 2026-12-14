// The implementation plan (docs/plan.json, docs/21): check that it holds together, say where we are,
// and keep the table in docs/21 in step with it.
//   node scripts/plan.mjs          where we are: the stage, the item being done, what is ready next
//   node scripts/plan.mjs --write  rewrite the table in docs/21 from docs/plan.json
//   node scripts/plan.mjs --log W2.6 [分钟] [美元]
//                                  write what an item took into docs/plan.json (spent); with no minutes they
//                                  come from its commits, with no dollars from the minutes at plan.rate
// test/plan.test.js runs checkPlan() in npm test, so a plan that drifts fails the tests.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (p) => path.join(ROOT, p);
// a commit names the items its subject starts with: "W2.3: ...", "W2.3 ...", or several "SP.2/SP.3: ..."
const names = (subject, id) => (subject.match(/^([A-Z][\w.]*(?:\/[A-Z][\w.]*)*)[: ]/)?.[1] || '').split('/').includes(id);
export const DOC = 'docs/21-实施计划.md';
const BEGIN = '<!-- plan:begin（由 node scripts/plan.mjs --write 生成，不要手改） -->';
const END = '<!-- plan:end -->';
const STATUS = { todo: '未开始', doing: '**进行中**', done: '完成' };
// who put an item in the plan (from plan.fromSince on): the user, or me (and then whether the user agreed)
export const FROM = ['用户', '我提的', '我提的，用户同意'];
const money = (usd) => `${usd < 10 ? usd.toFixed(1) : Math.round(usd)} 美元`;
const span = (min) => (min < 90 ? `${Math.round(min)} 分钟` : `${(min / 60).toFixed(1)} 小时`);
/** What an item took, as the table shows it: "47 分钟，约 12 美元（估）". */
export const spentText = (sp) => (sp ? `${span(sp.min)}，约 ${money(sp.usd)}${sp.est ? '（估）' : ''}` : '');

export const readPlan = () => JSON.parse(fs.readFileSync(at('docs/plan.json'), 'utf8'));

// every problem with the plan, as plain sentences; [] when it holds together
export function checkPlan(plan = readPlan(), { git = true } = {}) {
  const bad = [];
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
    for (const d of it.deps ?? []) {
      const dep = items.get(d);
      if (!dep) { bad.push(`${it.id}：依赖的 ${d} 不存在`); continue; }
      if (order.indexOf(dep.stage) > order.indexOf(it.stage)) bad.push(`${it.id}：依赖更后面一步的 ${d}`);
      if (it.status !== 'todo' && dep.status !== 'done') bad.push(`${it.id} 已开始，但它依赖的 ${d} 还没做完`);
    }
  }
  // who put an item in (12-14, docs/24): from the stage plan.fromSince on, each item says whether the user asked
  // for it or I proposed it; what I proposed does not start until the user has agreed to it
  const since = order.indexOf(plan.fromSince);
  for (const it of plan.items) {
    if (since < 0 || order.indexOf(it.stage) < since) continue;
    if (!FROM.includes(it.from)) bad.push(`${it.id}：写明谁提的（from：${FROM.join(' / ')}）`);
    else if (it.from === '我提的' && it.status !== 'todo') bad.push(`${it.id} 是我提的、用户还没同意，不能开始：先问用户`);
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
    if (st.status === 'done' && mine.some((it) => it.status !== 'done')) bad.push(`${st.id} 标成完成，但还有没做完的工作项`);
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
      lines.push(`| ${it.id} | ${it.title} | ${it.from || '—'} | ${it.serves.join(' ')} | ${it.deps.join(' ') || '—'} | ${it.done.join('；')} | ${STATUS[it.status]}${spent}${wait}${note} |`);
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
  const left = mine.filter((it) => it.status !== 'done').length;
  const per = { min: here.min / spent.length, usd: here.usd / spent.length };
  const all = sum(plan.items.filter((it) => it.spent));
  return [
    `花了：这一步 ${spent.length} 项共 ${spentText(here)}；全部记下的共 ${spentText(all)}`,
    ...(left ? [`照这个速度：剩下 ${left} 项还要约 ${spentText({ min: per.min * left, usd: per.usd * left, est: true })}（按已完成项的平均数外推，是下限：后面的项更大，返工和试玩不在里面）`] : []),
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
export const waiting = (plan) => plan.items.filter((it) => it.wait && it.status !== 'done');

export function where(plan = readPlan()) {
  const items = new Map(plan.items.map((it) => [it.id, it]));
  const stage = plan.stages.find((s) => s.status === 'doing') ?? plan.stages.find((s) => s.status === 'todo');
  const doing = plan.items.find((it) => it.status === 'doing');
  const paused = new Set(plan.stages.filter((s) => s.status === 'paused').map((s) => s.id));
  const ready = plan.items.filter((it) => it.status === 'todo' && !paused.has(it.stage) && it.deps.every((d) => items.get(d)?.status === 'done'));
  const mine = plan.items.filter((it) => it.stage === stage?.id);
  return [
    `这一步：${stage ? `${stage.id} ${stage.name}` : '全部做完'}（${mine.filter((it) => it.status === 'done').length}/${mine.length} 项完成）`,
    `正在做：${doing ? `${doing.id} ${doing.title}${doing.note ? `（${doing.note}）` : ''}` : '无'}`,
    `可以开始：${ready.length ? ready.map((it) => `${it.id} ${it.title}`).join('\n          ') : '无（先做完正在做的）'}`,
    `等用户：${waiting(plan).map((it) => `${it.id} ${it.wait}`).join('\n        ') || '无'}`,
    ...costLines(plan, mine),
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
  }
  console.log(where(plan));
  const bad = checkPlan(plan);
  if (bad.length) { console.log(`\n计划有 ${bad.length} 处不自洽：\n- ${bad.join('\n- ')}`); process.exitCode = 1; } else console.log('\n计划自洽。');
}
