#!/usr/bin/env node
// glf — Game Loop Factory command line.
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { promises as fs } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { initProject, loadProject, listTemplates, TOOL_ROOT } from '../src/project.js';
import { generate, readSources } from '../src/generator/index.js';
import { generateCode, adoptLogic } from '../src/generator/codegen.js';
import { evaluate, evaluatorFingerprint, publicView } from '../src/evaluator/index.js';
import { judge } from '../src/evaluator/judge.js';
import { browserCheck } from '../src/evaluator/browser.js';
import { runLoop } from '../src/producer/loop.js';
import { judgeEdits } from '../src/producer/edits.js';
import { createBudget, money } from '../src/producer/budget.js';
import { createProvider, defaultProviderName } from '../src/providers/index.js';
import { buildReport } from '../src/report/html.js';
import { serveDir } from '../src/core/server.js';
import { log, setLogLevel, logToStderr } from '../src/core/log.js';
import { serveStdio } from '../src/mcp/server.js';
import { writeJson } from '../src/core/util.js';
import { rateCandidate, loadQuestionnaire, readRatings, importRatings, summarizeRatings, agreement } from '../src/rating/index.js';
import * as git from '../src/core/git.js';

const HELP = `glf — Game Loop Factory (M1)

用法: glf <命令> [选项]

  init <dir> [--template spark-courier]   从模板新建项目（含 git 仓库）
  doctor                                  检查环境（Node、git、Playwright、凭据）
  eval [--heldout] [--json]               评测当前版本
  loop [选项]                             运行迭代循环
      --iterations N      最多轮数（默认 20）
      --minutes M         最长分钟（默认 30）
      --improver rule|llm 改进器（默认 rule，无需密钥）
      --provider deepseek|anthropic|claude-cli|mock
                          llm 改进器的模型来源（默认：GLF_PROVIDER；只设了
                          DEEPSEEK_API_KEY 时用 deepseek；否则 anthropic）
      --model ID          deepseek: deepseek-flash(默认) | deepseek-v4-pro
                          anthropic: claude-opus-5-5(默认) 等
      --effort LEVEL      思考强度。deepseek: none|low|high(默认)|max
                          anthropic: low|medium(默认)|high|max
      --budget X          花费上限，按提供方的计费币种（DeepSeek 人民币，Claude 美元）
                          超出前暂停（--budget-usd 为旧写法，等同 --budget）
      --browser           结束时做浏览器检查并截图
      --rate N            结束时请 N 个 AI 评分员给初始和最终版本打分（问卷 rating.json）
  rate [--raters N] [--provider ...]      AI 评分员给当前版本打分（看试玩记录，答问卷）
  rate import <file>                      导入外部评分（真人问卷等，JSONL 或 JSON 数组）
  rate summary                            每个版本的平均分；有真人评分时显示 AI 与真人的一致性
  report [runId]                          生成并打印 HTML 报告路径（默认最近一次）
  play [--port P]                         本地起服务试玩当前版本
  history                                 列出被接受的版本
  baseline [-m 说明]                      手动修改后：作为人类决定提交，并重建基线
  rollback <tag>                          回滚到某个版本（如 glf/v2）
  codegen "<指令>" [--provider ...]       实验：让模型改 logic.js，经契约自检和判定
  judge [--commit] [-m 说明]              判定未提交的修改（如 coding agent 改的代码）是否比上一个版本好；
                                          --commit：判定接受就提交并打标签
  mcp                                     作为 MCP 服务器运行（stdio），供 Claude Code / Codex 等调用

通用选项: --project <dir>（默认当前目录） --quiet --verbose`;

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('-')) args[key] = true;
      else { args[key] = next; i++; }
    } else if (a === '-m') {
      args.m = argv[++i];
    } else args._.push(a);
  }
  return args;
}

function printTargets(view) {
  for (const t of view.targets) {
    const bandTxt = t.min !== undefined && t.max !== undefined ? `${t.min}–${t.max}` : t.min !== undefined ? `≥${t.min}` : `≤${t.max}`;
    log.info(`  ${t.met ? '✓' : '✗'} #${t.goal} ${t.metric.padEnd(26)} ${String(t.value).padEnd(7)} target ${bandTxt}`);
  }
  for (const g of view.guardrails) {
    const limit = g.min !== undefined ? ` (≥ ${g.min})` : g.max !== undefined && g.max !== 0 ? ` (≤ ${g.max})` : '';
    log.info(`  ${g.ok ? '✓' : '✗'} guardrail ${g.metric} = ${g.value}${limit}`);
  }
  log.info(`  loss = ${view.loss}`);
}

async function latestRunDir(project) {
  const runs = path.join(project.glfDir, 'runs');
  if (!existsSync(runs)) return null;
  const all = (await fs.readdir(runs)).filter((d) => existsSync(path.join(runs, d, 'summary.json'))).sort();
  return all.length ? path.join(runs, all[all.length - 1]) : null;
}

const budgetArg = (args) => {
  const v = args.budget ?? args['budget-usd'];
  return v !== undefined && v !== true ? Number(v) : Infinity;
};

function providerFrom(args) {
  return createProvider(args.provider || defaultProviderName(), {
    model: args.model || undefined,
    effort: args.effort || undefined,
  });
}

const commands = {
  async init(args) {
    const dir = args._[1];
    if (!dir) throw new Error('usage: glf init <dir> [--template name]');
    await initProject(path.resolve(dir), args.template || 'spark-courier');
    log.info(`created ${path.resolve(dir)}\nnext:\n  cd ${dir}\n  glf eval\n  glf loop --iterations 12 --browser`);
  },

  async doctor() {
    const out = [];
    const major = Number(process.versions.node.split('.')[0]);
    out.push([major >= 22, `node ${process.versions.node} (need >= 22.13 for --permission sandbox)`]);
    try { execFileSync('git', ['--version'], { stdio: 'pipe' }); out.push([true, 'git found']); } catch { out.push([false, 'git missing']); }
    try {
      const { createRequire } = await import('node:module');
      createRequire(import.meta.url)('playwright');
      out.push([true, 'playwright found (browser checks available)']);
    } catch { out.push([false, 'playwright missing: npm i -D playwright && npx playwright install chromium (only needed for --browser)']); }
    const env = process.env;
    if ((env.HTTPS_PROXY || env.https_proxy) && env.NODE_USE_ENV_PROXY !== '1') {
      out.push([true, 'HTTPS_PROXY is set but NODE_USE_ENV_PROXY is not: set NODE_USE_ENV_PROXY=1 so API calls go through the proxy']);
    }
    if (env.DEEPSEEK_API_KEY) {
      try {
        const b = await createProvider('deepseek').balance();
        out.push([b.available, `DeepSeek key works; balance ${money(b.total, b.currency)}${b.available ? '' : ' (account not available for API calls)'}`]);
      } catch (e) {
        out.push([false, `DEEPSEEK_API_KEY set but the balance check failed: ${e.message}`]);
      }
    } else {
      out.push([true, 'no DEEPSEEK_API_KEY (optional: llm improver via DeepSeek)']);
    }
    out.push([true, env.ANTHROPIC_API_KEY ? 'ANTHROPIC_API_KEY set' : 'no ANTHROPIC_API_KEY (optional: llm improver via Claude; or `ant auth login`)']);
    out.push([true, `llm provider when --provider is omitted: ${defaultProviderName()}`]);
    out.push([true, `templates: ${(await listTemplates()).join(', ')}`]);
    for (const [ok, msg] of out) log.info(`${ok ? '✓' : '✗'} ${msg}`);
    if (out.some(([ok]) => !ok)) process.exitCode = 1;
  },

  async eval(args, project) {
    const cand = await generate({ project, params: project.params, origin: { by: 'human' } });
    if (!cand.ok) {
      log.error(`self-check failed:\n${cand.selfCheck.checks.filter((c) => !c.pass).map((c) => `  - ${c.name}: ${c.detail}`).join('\n')}`);
      process.exitCode = 2;
      return;
    }
    const seedSet = args.heldout ? 'heldout' : 'dev';
    const report = await evaluate({ candidate: cand, evalConfig: project.evalConfig, seedSet, secret: project.secret, cacheDir: path.join(project.glfDir, 'evals') });
    const view = publicView(report);
    if (args.json) { process.stdout.write(`${JSON.stringify(view, null, 2)}\n`); return; }
    log.info(`build ${cand.id} · ${seedSet} seeds × ${project.evalConfig.tiers.length} agents · ${report.durationMs} ms${report.cached ? ' (cached)' : ''}`);
    printTargets(view);
  },

  async loop(args, project) {
    const { summary, runDir } = await runLoop(project, {
      iterations: Number(args.iterations || 20),
      minutes: Number(args.minutes || 30),
      budget: budgetArg(args),
      improver: args.improver || 'rule',
      provider: args.provider || defaultProviderName(),
      providerOptions: { model: args.model || undefined, effort: args.effort || undefined },
      browser: !!args.browser,
      browserCheck,
      rate: Number(args.rate || 0),
    });
    const report = await buildReport(runDir);
    log.info(`report: ${report}`);
    if (summary.overfitWarning) log.warn('warning: held-out loss got worse — possible overfitting to dev seeds; review before shipping');
  },

  async rate(args, project) {
    const q = await loadQuestionnaire(project);
    const sub = args._[1];
    if (sub === 'import') {
      const file = args._[2];
      if (!file) throw new Error('usage: glf rate import <ratings.jsonl>');
      const recs = await importRatings(project, path.resolve(file), q);
      log.info(`imported ${recs.length} rating(s) (${[...new Set(recs.map((r) => r.rater.kind))].join(', ')})`);
      return;
    }
    if (sub === 'summary') {
      const all = await readRatings(project);
      const rows = summarizeRatings(all, q);
      if (!rows.length) { log.info(`no ratings for questionnaire v${q.version} yet; run "glf rate"`); return; }
      const ids = q.questions.map((x) => x.id);
      log.info(`questionnaire v${q.version}; columns: ${ids.join(' ')}`);
      for (const row of rows) {
        const label = row.versions.length ? `v${row.versions.join(',v')}` : row.ids[0] || row.key.slice(0, 12);
        for (const kind of ['ai', 'human']) {
          if (row[kind].n) log.info(`  ${label.padEnd(16)} ${kind.padEnd(5)} n=${String(row[kind].n).padEnd(3)} ${ids.map((id) => String(row[kind].mean[id]).padEnd(5)).join(' ')}`);
        }
      }
      const ag = agreement(all, q);
      if (ag.builds) {
        log.info(`AI vs human over ${ag.builds} build(s) rated by both:`);
        for (const [id, a] of Object.entries(ag.perQuestion)) log.info(`  ${id.padEnd(12)} spearman ${a.spearman ?? `– (need ${ag.minBuilds} builds)`}  mean gap ${a.meanAbsGap}`);
      } else log.info('no build has both AI and human ratings yet: agreement unknown');
      return;
    }
    const provider = providerFrom(args);
    if (provider.balance) await provider.balance();
    const budget = await createBudget({ glfDir: project.glfDir, maxCost: budgetArg(args), currency: provider.currency, firstCallEstimate: provider.typicalCallCost, runId: 'rate' });
    const raters = Number(args.raters || 1);
    if (budget.spent + raters * budget.estimateNext() > budgetArg(args)) throw new Error('budget too small for this many raters');
    const cand = await generate({ project, params: project.params, origin: { by: 'human' } });
    const { records, errors } = await rateCandidate({
      project, candidate: cand, provider, raters, questionnaire: q,
      onUsage: (u, model) => budget.record({ worker: 'rater', model, kind: 'llm', ...u }),
    });
    for (const r of records) {
      log.info(`${r.rater.id}: ${q.questions.map((x) => `${x.id}=${r.answers[x.id]}`).join(' ')}`);
      if (r.notes) log.info(`  “${r.notes}”`);
    }
    if (errors.length) process.exitCode = 1;
    log.info(`build ${cand.id}: ${records.length} rating(s) saved to .glf/ratings.jsonl · spent ${money(budget.spent, budget.currency)}`);
  },

  async report(args, project) {
    const dir = args._[1] ? path.join(project.glfDir, 'runs', args._[1]) : await latestRunDir(project);
    if (!dir) throw new Error('no finished runs yet; run "glf loop" first');
    log.info(await buildReport(dir));
  },

  async play(args, project) {
    const cand = await generate({ project, params: project.params, origin: { by: 'human' } });
    const server = await serveDir(cand.dir, { port: Number(args.port || 5180) });
    log.info(`playing build ${cand.id}: ${server.url}  (Ctrl+C to stop)`);
    await new Promise(() => {});
  },

  async history(args, project) {
    const files = existsSync(path.join(project.root, 'history')) ? (await fs.readdir(path.join(project.root, 'history'))).filter((f) => f.endsWith('.json')).sort() : [];
    if (!files.length) { log.info('no accepted versions yet'); return; }
    for (const f of files) {
      const r = JSON.parse(readFileSync(path.join(project.root, 'history', f), 'utf8'));
      log.info(`glf/v${r.version}  ${r.candidate}  ${r.decision?.reason || r.note || ''}`);
    }
  },

  async baseline(args, project) {
    const cand = await generate({ project, params: project.params, origin: { by: 'human', note: args.m || 'manual edit' } });
    if (!cand.ok) {
      log.error(`your version fails the contract self-check, fix it first:\n${cand.selfCheck.checks.filter((c) => !c.pass).map((c) => `  - ${c.name}: ${c.detail}`).join('\n')}`);
      process.exitCode = 2;
      return;
    }
    const tags = git.listTags(project.root).map((t) => Number(t.split('/v')[1])).filter(Number.isFinite);
    const n = tags.length ? Math.max(...tags) + 1 : 1;
    await writeJson(path.join(project.root, 'history', `v${String(n).padStart(3, '0')}-${cand.id}.json`), {
      version: n, candidate: cand.id, key: cand.key, note: `human: ${args.m || 'manual edit'}`, params: project.params, manifest: cand.manifest,
    });
    git.commitAll(project.root, `glf: human baseline v${n} — ${args.m || 'manual edit'}`);
    git.tag(project.root, `glf/v${n}`, `human baseline: ${args.m || 'manual edit'}`);
    const report = await evaluate({ candidate: cand, evalConfig: project.evalConfig, seedSet: 'dev', secret: project.secret, cacheDir: path.join(project.glfDir, 'evals') });
    log.info(`accepted your edit as glf/v${n} (human decisions are not judged). new baseline:`);
    printTargets(publicView(report));
  },

  async rollback(args, project) {
    const tag = args._[1];
    if (!tag) throw new Error('usage: glf rollback glf/vN');
    if (git.dirtyFiles(project.root).length) throw new Error('uncommitted changes; commit or discard them first');
    git.git(project.root, ['checkout', tag, '--', 'params.json', 'game']);
    git.commitAll(project.root, `glf: rollback to ${tag}`);
    log.info(`restored params.json and game/ from ${tag} (committed). run "glf eval" to see its scores.`);
  },

  async judge(args, project) {
    const r = await judgeEdits(project, { commit: !!args.commit, message: args.m || '' });
    log.info(`changed: ${r.changed.join(', ')}`);
    if (!r.before) {
      log.info(`reject: ${r.reason}\n${(r.problems || []).map((p) => `  - ${p}`).join('\n')}`);
      process.exitCode = 2;
      return;
    }
    log.info(`judge: ${r.accept ? 'ACCEPT' : 'reject'} — ${r.reason}`);
    printTargets(r.after);
    if (r.committed) log.info(`committed and tagged glf/v${r.version}`);
    else if (r.accept) log.info('not committed: run "glf judge --commit -m ..." to keep it as a version');
    else process.exitCode = 2;
  },

  // stdout is the protocol channel from here on: every log line goes to stderr
  async mcp(args, project) {
    logToStderr();
    log.info(`glf mcp: serving ${project.root} on stdio`);
    await serveStdio({ projectDir: project.root });
  },

  async codegen(args, project) {
    const instruction = args._[1];
    if (!instruction) throw new Error('usage: glf codegen "<instruction>" [--provider deepseek|anthropic|claude-cli|mock]');
    const provider = providerFrom(args);
    if (provider.balance) await provider.balance(); // fail fast on a bad key; picks the account's currency
    const budget = await createBudget({ glfDir: project.glfDir, maxCost: budgetArg(args), currency: provider.currency, firstCallEstimate: provider.typicalCallCost, runId: 'codegen' });
    const over = budget.stopReason({ paidCall: true });
    if (over) throw new Error(over);
    const baselineFiles = await readSources(project.gameDir);
    const result = await generateCode({
      project, provider, instruction,
      baseline: { params: project.params, files: baselineFiles },
      onUsage: (u, model) => budget.record({ worker: 'codegen', model, kind: 'llm', ...u }),
    });
    const { cand } = result;
    log.info(`candidate ${cand.id} after ${result.attempts} attempt(s): self-check ${cand.ok ? 'passed' : 'FAILED'}`);
    if (!cand.ok) {
      for (const c of cand.selfCheck.checks.filter((x) => !x.pass)) log.info(`  - ${c.name}: ${c.detail}`);
      process.exitCode = 2;
      return;
    }
    const fp = await evaluatorFingerprint(project.evalConfig);
    const evalCache = path.join(project.glfDir, 'evals');
    const base = await generate({ project, params: project.params, origin: { by: 'human' } });
    const baseReport = await evaluate({ candidate: base, evalConfig: project.evalConfig, secret: project.secret, cacheDir: evalCache, expectFingerprint: fp });
    const report = await evaluate({ candidate: cand, evalConfig: project.evalConfig, secret: project.secret, cacheDir: evalCache, expectFingerprint: fp });
    const decision = judge(baseReport, report, project.evalConfig);
    log.info(`judge: ${decision.accept ? 'ACCEPT' : 'reject'} — ${decision.reason}`);
    printTargets(publicView(report));
    if (decision.accept || args.adopt) {
      await adoptLogic(project, cand);
      log.info(`wrote game/logic.js from ${cand.id}. review the diff, then run: glf baseline -m "codegen: ${instruction.slice(0, 40)}"`);
    } else {
      log.info(`not adopted. inspect ${cand.dir} or pass --adopt to take it anyway as a human decision`);
    }
    log.info(`spent ${money(budget.spent, budget.currency)}`);
  },
};

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.quiet) setLogLevel('warn');
  if (args.verbose) setLogLevel('debug');
  const cmd = args._[0];
  if (!cmd || args.help || !commands[cmd]) {
    process.stdout.write(`${HELP}\n`);
    if (cmd && !commands[cmd]) process.exitCode = 1;
    return;
  }
  const needsProject = !['init', 'doctor'].includes(cmd);
  // Claude Code sets CLAUDE_PROJECT_DIR for the MCP servers it starts
  const dir = args.project || (cmd === 'mcp' && process.env.CLAUDE_PROJECT_DIR) || process.cwd();
  const project = needsProject ? await loadProject(dir) : null;
  await commands[cmd](args, project);
}

main().catch((e) => {
  log.error(`glf: ${e.code ? `[${e.code}] ` : ''}${e.message}`);
  if (process.env.GLF_DEBUG) log.error(e.stack);
  process.exitCode = process.exitCode || 1;
});

void TOOL_ROOT;
