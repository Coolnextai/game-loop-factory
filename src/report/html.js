// Static HTML report for one loop run (the creator's "看对比" view).
import { money } from '../producer/budget.js';
import { promises as fs, existsSync } from 'node:fs';
import path from 'node:path';
import { readJson, readJsonl, round } from '../core/util.js';
import { goalLabels, targetLabel, metricLabel, paramLabel, verdictText, changesText, stopText, valueText } from '../core/labels.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (v) => (typeof v === 'number' ? String(round(v, 3)) : esc(v));
const band = (t) => (t.min !== undefined && t.max !== undefined ? `${t.min} – ${t.max}` : t.min !== undefined ? `≥ ${t.min}` : `≤ ${t.max}`);

// Old summaries stored cost.usd; new ones store amount + currency.
const costText = (c) => (c.amount !== undefined ? money(c.amount, c.currency) : money(c.usd || 0, 'USD'));
const balanceText = (c) => {
  const b = c.balance;
  if (!b) return '';
  const after = b.after == null ? '?' : money(b.after, b.currency);
  return `<div class="muted">账户余额 ${esc(money(b.before, b.currency))} → ${esc(after)}（扣费可能延迟入账）</div>`;
};

// `project` (optional) supplies the brief and parameter schema for names in
// Chinese; without it the report falls back to metric and parameter ids.
export async function buildReport(runDir, { project } = {}) {
  const summary = existsSync(path.join(runDir, 'summary.json')) ? await readJson(path.join(runDir, 'summary.json')) : null;
  const iters = await readJsonl(path.join(runDir, 'iterations.jsonl'));
  if (!summary) throw new Error('run has no summary yet (still running or crashed)');
  const run = existsSync(path.join(runDir, 'run.json')) ? await readJson(path.join(runDir, 'run.json')) : {};
  const evalConfig = run.evalConfig || project?.evalConfig;
  const schema = project?.schema;
  const tickRate = project?.tickRate;
  const pv = (k, v) => (v === undefined ? fmt(v) : esc(valueText(k, v, schema, tickRate)));
  const goals = goalLabels(project?.brief);
  const rule = (m) => (evalConfig?.guardrails || []).find((g) => g.metric === m) || {};
  const batch = (set) => { const m = /@(\d+)$/.exec(set || ''); return m ? `第 ${Number(m[1]) + 1} 批` : '第 1 批'; };
  const metDev = summary.final.dev.targets.filter((t) => t.met).length;
  const metHeld = summary.final.heldout.targets.filter((t) => t.met).length;
  const nT = summary.final.dev.targets.length;
  const ratingFile = project ? path.join(project.root, 'rating.json') : null;
  const shortOf = ratingFile && existsSync(ratingFile) ? Object.fromEntries((await readJson(ratingFile)).questions.map((q) => [q.id, q.short || q.id])) : {};

  const tgtRows = summary.final.dev.targets.map((t, i) => {
    const init = summary.initial.dev.targets[i];
    const ho = summary.final.heldout.targets[i];
    return `<tr><td>${t.goal}</td><td>${esc(targetLabel(t, goals))}<br><small><code>${esc(t.metric)}</code></small></td><td>${band(t)}</td>
      <td>${fmt(init.value)}</td><td class="${t.met ? 'ok' : 'bad'}">${fmt(t.value)}</td><td class="${ho.met ? 'ok' : 'bad'}">${fmt(ho.value)}</td>
      <td>${t.met ? '达成' : '未达成'}</td></tr>`;
  }).join('');

  const limit = (g) => (g.min !== undefined ? `≥ ${g.min}` : g.max !== undefined ? `≤ ${g.max}` : g.equals !== undefined ? `= ${g.equals}` : '');
  const grRows = summary.final.dev.guardrails.map((g) => `<tr><td>${esc(metricLabel(g.metric, rule(g.metric)))}<br><small><code>${esc(g.metric)}</code></small></td><td>${esc(limit(g))}</td><td>${fmt(g.value)}</td><td class="${g.ok ? 'ok' : 'bad'}">${g.ok ? '守住' : '越线'}</td></tr>`).join('');

  const keys = Object.keys(summary.final.params);
  const bounds = new Map((summary.atBound || []).map((b) => [b.param, b.bound]));
  const paramRows = keys.map((k) => {
    const a = summary.initial.params?.[k];
    const z = summary.final.params[k];
    const flag = bounds.has(k) ? ` <span class="bad">⚠ 推到了${bounds.get(k) === 'max' ? '上限' : '下限'}，请人工确认是否合理</span>` : '';
    return `<tr><td>${esc(paramLabel(k, schema))}${paramLabel(k, schema) !== k ? `<br><small><code>${esc(k)}</code></small>` : ''}</td><td>${pv(k, a)}</td><td class="${a !== z ? 'ok' : ''}">${pv(k, z)}${flag}</td></tr>`;
  }).join('');

  const iterRows = iters.map((r, i) => {
    const d = r.decision || {};
    const changes = r.proposal ? changesText(r.proposal.changes, schema, tickRate) : '';
    const cls = d.accept ? 'ok' : r.error ? 'bad' : '';
    const newBatch = i > 0 && iters[i - 1].seedSet !== r.seedSet;
    return `${newBatch ? `<tr><td colspan="5" class="muted">从这一轮起换成${batch(r.seedSet)}开发种子：差距在新种子上重测为 ${fmt(r.lossBefore)}（不是版本变了）</td></tr>` : ''}<tr><td>${r.iteration}</td><td>${esc(changes)}</td>
      <td>${fmt(r.lossBefore)} → ${r.lossAfter !== undefined ? fmt(r.lossAfter) : '–'}</td>
      <td class="${cls}">${esc(verdictText(r, { schema, evalConfig }))}</td>
      <td class="reason"><small>${esc(r.error || d.reason || '')}${r.proposal?.rationale ? `<br>${esc(r.proposal.rationale)}` : ''}${r.candidate?.id ? `<br>候选 ${esc(r.candidate.id)}` : ''}</small></td></tr>`;
  }).join('');

  const rt = summary.ratings;
  const rq = rt?.initial?.mean ? Object.keys(rt.initial.mean) : [];
  const ratingRows = rq.map((k) => {
    const d = rt.delta?.[k];
    const qShort = shortOf[k] || k;
    return `<tr><td>${esc(qShort)}</td><td>${fmt(rt.initial.mean[k])}</td><td>${rt.final?.mean ? fmt(rt.final.mean[k]) : '–'}</td>
      <td class="${d > 0 ? 'ok' : d < 0 ? 'bad' : ''}">${d === undefined || d === null ? '–' : `${d > 0 ? '+' : ''}${fmt(d)}`}</td></tr>`;
  }).join('');
  const ratingNotes = rt ? ['initial', 'final'].flatMap((role) => (rt[role]?.notes || []).map((n) => `<li><b>${role === 'initial' ? '初始' : '最终'}</b>：${esc(n)}</li>`)).join('') : '';
  const ratingHtml = !rt ? '<p class="muted">本次未评分（加 --rate N 开启，N 个 AI 评分员各看 3 局试玩记录）。</p>'
    : rt.error && !rq.length ? `<p class="bad">评分失败：${esc(rt.error)}</p>`
      : `<p class="muted">评分员 ${esc(rt.rater)} × ${rt.raters}，问卷 v${rt.questionnaire}。AI 评分员只看试玩记录，看不到目标和指标；它们代替真人试玩，直到有真人评分（rater.kind = human）为止。分数只用于参考和发现"指标好但体验差"，不参与判定。</p>
<table><tr><th>问题</th><th>初始</th><th>最终</th><th>变化</th></tr>${ratingRows}</table>
${ratingNotes ? `<ul>${ratingNotes}</ul>` : ''}${rt.skipped ? `<p class="muted">${esc(rt.skipped)}</p>` : ''}`;

  const b = summary.browser;
  const shot = b?.screenshot && existsSync(b.screenshot) ? path.basename(b.screenshot) : null;
  const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>glf 迭代报告 ${esc(summary.runId)}</title>
<style>
  :root { color-scheme: light dark; --fg:#1d2433; --muted:#5b6478; --bg:#f6f7fb; --card:#fff; --line:#dde1ea; --ok:#127a46; --bad:#b42318; }
  @media (prefers-color-scheme: dark) { :root { --fg:#e6eaf3; --muted:#98a2b8; --bg:#0f131b; --card:#171c27; --line:#2a3242; --ok:#4fd18b; --bad:#ff8a80; } }
  body { margin:0; font:14px/1.55 system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif; background:var(--bg); color:var(--fg); }
  main { max-width:1100px; margin:0 auto; padding:24px 20px 48px; }
  h1 { font-size:22px; margin:0 0 4px; } h2 { font-size:16px; margin:28px 0 10px; }
  .muted { color:var(--muted); }
  .cards { display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:12px; margin-top:16px; }
  .card { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:12px 14px; }
  .card .k { color:var(--muted); font-size:12px; } .card .v { font-size:20px; font-variant-numeric:tabular-nums; }
  table { width:100%; border-collapse:collapse; background:var(--card); border:1px solid var(--line); border-radius:10px; overflow:hidden; }
  th, td { text-align:left; padding:7px 10px; border-bottom:1px solid var(--line); vertical-align:top; font-variant-numeric:tabular-nums; }
  th { font-size:12px; color:var(--muted); font-weight:600; }
  td.ok { color:var(--ok); font-weight:600; } td.bad { color:var(--bad); font-weight:600; }
  td.reason { max-width:420px; } small { color:var(--muted); }
  code { font-size:12px; }
  .warn { border-left:4px solid var(--bad); padding:8px 12px; background:var(--card); margin-top:12px; }
  img { max-width:100%; border-radius:10px; border:1px solid var(--line); }
  pre { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:12px; overflow:auto; }
</style></head><body><main>
<h1>迭代报告</h1>
<div class="muted">${esc(summary.runId)} · 改进器 ${esc(summary.improver)} · 评测器指纹 ${esc(summary.evaluatorFingerprint)} · 结束原因：${esc(stopText(summary.stopReason))}</div>
<div class="cards">
  <div class="card"><div class="k">目标达成（开发 / 留出种子）</div><div class="v">${metDev}/${nT} · ${metHeld}/${nT}</div></div>
  <div class="card"><div class="k">差距（开发种子，0 = 全部达成）</div><div class="v">${fmt(summary.initial.dev.loss)} → ${fmt(summary.final.dev.loss)}</div></div>
  <div class="card"><div class="k">差距（留出种子：改进器从没见过的局面）</div><div class="v">${fmt(summary.initial.heldout.loss)} → ${fmt(summary.final.heldout.loss)}</div></div>
  <div class="card"><div class="k">接受 / 轮数</div><div class="v">${summary.accepted} / ${summary.iterations}</div></div>
  <div class="card"><div class="k">花费 · 用时</div><div class="v">${esc(costText(summary.cost))} · ${fmt(summary.minutes)} 分钟</div>${balanceText(summary.cost)}</div>
</div>
${summary.overfitWarning ? '<div class="warn">留出种子上的结果变差了：开发种子上的提升可能是过拟合，请人工复核。</div>' : ''}

<h2>体验目标（brief.md，按优先级）</h2>
<p class="muted">"初始"和"最终（开发）"在同一批开发种子上测${summary.seeds?.epochs > 1 ? `（本次换过种子，用的是最后一批，所以"初始"和开始时显示的数可能不同）` : ''}。数字在区间边缘时，换一批种子可能落在另一边，留出种子那一列更能说明问题。</p>
<table><tr><th>#</th><th>目标</th><th>区间</th><th>初始</th><th>最终（开发）</th><th>最终（留出）</th><th>状态</th></tr>${tgtRows}</table>

<h2>体验底线和硬性要求（最终版本）</h2>
<table><tr><th>项目</th><th>要求</th><th>值</th><th>结果</th></tr>${grRows}</table>

<h2>参数变化</h2>
<table><tr><th>参数</th><th>初始</th><th>最终</th></tr>${paramRows}</table>

<h2>每一轮</h2>
<table><tr><th>轮</th><th>提议</th><th>差距</th><th>判定</th><th>原始记录</th></tr>${iterRows}</table>

<h2>试玩评分</h2>
${ratingHtml}

<h2>改进器记分卡</h2>
<table><tr><th>接受率</th><th>预测准确率</th><th>预测条数</th></tr>
<tr><td>${fmt(summary.scorecard.acceptanceRate)}</td><td>${summary.scorecard.predictionAccuracy ?? '–（规则改进器不做预测）'}</td><td>${summary.scorecard.predictions}</td></tr></table>

<h2>浏览器检查（最终版本 ${esc(summary.final.id)}）</h2>
${b ? `<table><tr><th>结果</th><th>Node/浏览器哈希一致</th><th>控制台错误</th><th>浏览器单步耗时</th></tr>
<tr><td class="${b.ok ? 'ok' : 'bad'}">${b.ok ? '通过' : '失败'}</td><td>${b.parity ? '一致' : `不一致 ${esc(b.nodeHash)} / ${esc(b.browserHash)}`}</td><td>${(b.consoleErrors || []).length}</td><td>${fmt(b.msPerTick)} ms</td></tr></table>
${shot ? `<p><img src="${esc(shot)}" alt="最终版本截图"></p>` : ''}` : '<p class="muted">本次未运行（加 --browser 开启）。</p>'}

<h2>下一步</h2>
<pre>glf play                 # 在浏览器里试玩当前版本，玩完可以直接在页面上打分
glf play glf/v1          # 试玩某个旧版本，和现在的对比
${metDev < nT ? `glf loop                 # 接着调
glf loop --improver llm --budget 1   # 换大模型改进器
` : ''}glf history              # 查看所有被接受的版本
glf rollback glf/v3      # 回滚到某个版本
glf baseline -m "原因"   # 你手改了参数或代码：作为你的决定接受，并以它为新起点</pre>
</main></body></html>`;
  const out = path.join(runDir, 'report.html');
  await fs.writeFile(out, html);
  return out;
}
