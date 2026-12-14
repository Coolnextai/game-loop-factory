#!/usr/bin/env node
// glf — Game Loop Factory command line.
import path from 'node:path';
import os from 'node:os';
import { existsSync, readFileSync } from 'node:fs';
import { promises as fs } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { initProject, loadProject, listTemplates, versionsByKey, TOOL_ROOT } from '../src/project.js';
import { generate, readSources } from '../src/generator/index.js';
import { generateCode, adoptLogic } from '../src/generator/codegen.js';
import { evaluate, evaluatorFingerprint, publicView } from '../src/evaluator/index.js';
import { judge } from '../src/evaluator/judge.js';
import { browserCheck } from '../src/evaluator/browser.js';
import { runLoop } from '../src/producer/loop.js';
import { judgeEdits, buildAt } from '../src/producer/edits.js';
import { playRoutes, PANEL_TAG } from '../src/rating/play-panel.js';
import { goalLabels, targetLabel, metricLabel, paramLabel, band, padW, verdictText, stopText } from '../src/core/labels.js';
import { createBudget, money } from '../src/producer/budget.js';
import { createProvider, defaultProviderName } from '../src/providers/index.js';
import { buildReport } from '../src/report/html.js';
import { serveDir } from '../src/core/server.js';
import { log, setLogLevel, logToStderr } from '../src/core/log.js';
import { serveStdio } from '../src/mcp/server.js';
import { writeJson } from '../src/core/util.js';
import { rateCandidate, loadQuestionnaire, readRatings, importRatings, summarizeRatings, agreement } from '../src/rating/index.js';
import * as git from '../src/core/git.js';
import { createWishService } from '../src/wish/index.js';
import { startWishServer } from '../src/web/server.js';
import { getFamily, DEFAULT_FAMILY } from '../src/families/index.js';
import { createMockProvider } from '../src/providers/mock.js';
import { runBench } from '../src/bench/run.js';
import { loadJobs } from '../src/bench/sources.js';
import { recordWish, writeRecordings, readRecordings, wishFolders } from '../src/bench/record.js';
import { replayRecording } from '../src/bench/replay.js';
import { readJobs } from '../src/bench/jobs.js';
import { scorecard, formatScorecard, compareScorecards, acceptSummary } from '../src/bench/score.js';
import { ENGINE_VERSION } from '../src/families/adventure3d/engine/index.js';

const HELP = `glf — 玩法工坊（Game Loop Factory）

用法: glf <命令> [选项]

现在做到哪、在等什么、该读哪几篇：读 docs/现在.md，或运行 node scripts/plan.mjs

主线：动作底座和玩法（src/act，docs/14、docs/20、docs/24）:
  act [--port 4500] [--level gym]         白模动作冒险：在浏览器里跑测试场（角色、镜头、和世界的交互）
  act abilities [--save]                  量出角色的能力表（台阶、坡、跳高、跳远、翻越、扒边）；--save 写进 src/act/abilities.json
  act check [--out 目录]                  改完白模后跑一遍：测试、能力表、打包、手机和桌面上的页面检查、姿势侧视图
  act bundle <目录> [--cdn]               打包成静态页面（--cdn：three.js 和 Rapier 从 jsDelivr 加载，发布成 claude.ai 页面用这个）
  act remake "<一句话>" [--level harbor] [--out 文件]   一句话改游戏（模型改四层：数值、机制、玩法、世界），改前用求解器验证能通关；要 DEEPSEEK_API_KEY
  act feel '<JSON>'                       把手感面板"复制数值"得到的 JSON 写成默认值

  看现状的其他命令（不在 glf 里）:
  node scripts/plan.mjs                  做到哪、正在做什么、在等用户什么、花了多少；--write 重新生成 docs/现在.md 和 docs/21 的表
  node scripts/act-trace.mjs <关卡> [--view=<地点>] [--phase=night] [--map]
                                          不用浏览器画一张图（玩家眼里看到的样子，或俯视全图）
  node scripts/act-shot.mjs <目录> [--level harbor] [--only ...]   用浏览器真截图
  node scripts/platform-build.mjs site --serve                    在本机看平台（http://127.0.0.1:4600）

存档：模型写规则代码那条路（docs/存档-许愿玩游戏.md），不再往前推，命令照样能用:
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
  play [glf/vN] [--port P]                浏览器里试玩当前版本（或某个旧版本）；玩完在页面上打分，记为真人评分
  status                                  现在什么情况：当前版本、未提交的修改、循环在不在跑、离目标多远
  history                                 列出被接受的版本
  baseline [-m 说明]                      手动修改后：作为人类决定提交，并重建基线
  rollback <tag>                          回滚到某个版本（如 glf/v2）
  codegen "<指令>" [--provider ...]       实验：让模型改 logic.js，经契约自检和判定
  judge [--commit] [-m 说明]              判定未提交的修改（如 coding agent 改的代码）是否比上一个版本好；
                                          --commit：判定接受就提交并打标签
  mcp                                     作为 MCP 服务器运行（stdio），供 Claude Code / Codex 等调用

许愿（玩家用，不需要项目目录）:
  wish "<一句话>"                         许愿：生成一个能玩的小游戏（版本 v1）
  wish revise <愿望id> "<一句话>"         再许一个愿来改这个游戏（v2、v3…）；没改成就保持原样
  wish retry <愿望id>                     没做出来的愿望再试一次
  wishes                                  列出所有愿望和状态
  serve [--port 4400] [--host 127.0.0.1]  许愿网页：许愿、看进度、在浏览器里玩、再许愿改它
      --home DIR          愿望存放目录（默认 GLF_WISH_HOME 或 ~/.glf/wishes）
      --attempts N        每个愿望最多让模型写几次（默认 3）
      --no-browser        跳过浏览器检查（没装 Playwright 时自动跳过）
      --family F          游戏家族：openworld（开放世界，默认）、adventure3d（3D 动作冒险）或 grid（网格小游戏）
      --fake              不调模型，直接用家族的示例游戏当答案（离线演示、调试流程）
      --provider/--model/--effort 同 loop

基准（工程用，docs/13）:
  bench run [--set bench/set.json] [--home DIR] [--jobs 4] [--only id,id] [--resume]
                                          重新生成：基准集的每个愿望重新许一遍、按句改，记下每步和验收
                                          --resume：同一个 --home 里上次跑完的愿望留着，没跑完的重跑
                                          （--fake / --provider / --attempts / --no-browser 同 wish）
  bench stats <目录或文件…> [--save F]   成绩单：读愿望目录、基准目录、events.jsonl 或录音目录，
                                          算做成率、一次过率、浪费的时间和钱、各类退回原因
  bench compare <成绩单 A> <成绩单 B>     两份成绩单并排比，标出变好变差
  bench record <愿望目录或基准目录> --out DIR
                                          录音：把每次生成的模型回答、事件和起点版本存成 .json.gz
  bench replay [录音目录] [--jobs 2] [--browser] [--save F] [--events DIR]
                                          重放：不调模型，用录下的回答在今天的平台上再走一遍，
                                          看要退回几次、还做不做得成（默认 bench/recordings）
              [--live-fixes | --live-rules] [--provider deepseek]
                                          --live-fixes：规则只用录下的第一份，之后的修改问真模型（花钱），
                                          同样的起点看今天的改法要几次、多久；--live-rules：规则全问真模型
                                          （改一句时改的是现有规则）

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

function printTargets(view, project) {
  const goals = goalLabels(project?.brief);
  const met = view.targets.filter((t) => t.met).length;
  log.info(`  体验目标（brief.md，按优先级）：达成 ${met}/${view.targets.length}`);
  for (const t of view.targets) {
    log.info(`  ${t.met ? '✓' : '✗'} ${t.goal}. ${padW(targetLabel(t, goals), 30)} ${padW(fmtValue(t.value), 7)} 要求 ${padW(band(t), 10)} ${t.metric}`);
  }
  const broken = view.guardrails.filter((g) => !g.ok);
  log.info(`  体验底线和硬性要求：${broken.length ? `${broken.length} 条没守住` : `${view.guardrails.length} 条全部守住`}`);
  for (const g of view.guardrails) {
    const rule = project?.evalConfig?.guardrails?.find((x) => x.metric === g.metric) || g;
    log.info(`  ${g.ok ? '✓' : '✗'} ${padW(metricLabel(g.metric, rule), 32)} ${padW(fmtValue(g.value), 7)} ${band(g)}`);
  }
  log.info(`  差距 ${view.loss}（0 表示目标全部达成）`);
}

const fmtValue = (v) => (typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : String(v));

async function historyRows(project) {
  const dir = path.join(project.root, 'history');
  const files = existsSync(dir) ? (await fs.readdir(dir)).filter((f) => f.endsWith('.json')).sort() : [];
  return files.map((f) => {
    const r = JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
    const by = r.runId ? `循环 第 ${r.iteration} 轮` : r.by === 'edits' ? '判定过的修改' : '人的决定';
    const d = r.decision;
    let what = r.note || '';
    if (d && typeof r.lossBefore === 'number' && typeof d.improvement === 'number') {
      // stage 2 judges on more seeds than lossBefore was measured on: older
      // records have no lossAfter, so read both numbers from the judge's reason
      const m = /loss (-?[\d.]+) -> (-?[\d.]+)/.exec(d.reason || '');
      const [a, b] = typeof r.lossAfter === 'number' ? [r.lossBefore, r.lossAfter] : m ? [Number(m[1]), Number(m[2])] : [r.lossBefore, r.lossBefore - d.improvement];
      const more = /^with (\d+) seeds/.exec(d.reason || '');
      const sure = d.pImprove !== undefined ? `（${more ? `加测到 ${more[1]} 个种子后，` : ''}${Math.round(d.pImprove * 100)}% 把握更好）` : '';
      what = `差距 ${fmtValue(a)} → ${fmtValue(b)}${sure}${r.by === 'edits' && r.note ? `：${r.note}` : ''}`;
    } else if (what.startsWith('human: ')) what = what.slice(7);
    return { tag: `glf/v${r.version}`, by, what };
  });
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

function wishHome(args) {
  return path.resolve(args.home || process.env.GLF_WISH_HOME || path.join(os.homedir(), '.glf', 'wishes'));
}

async function wishService(args) {
  let provider;
  if (args.fake) {
    // the family's example game, by the stage that asks (staged families: design, review, world, code; grid: one answer)
    const grid = { ...(await getFamily('grid').exampleAnswer()), notes: 'fake: the example game, no model call' };
    const staged = getFamily(typeof args.family === 'string' ? args.family : DEFAULT_FAMILY);
    const adv = staged.fakeStageAnswer ? staged : getFamily('adventure3d');
    const parts = {};
    for (const stage of ['design', 'review', 'world', 'code']) parts[stage] = await adv.fakeStageAnswer(stage);
    provider = createMockProvider({ script: (req) => parts[req.label] || grid, costPerCall: 0, currency: 'CNY' });
    provider.answersWithExample = true;
  } else {
    provider = providerFrom(args);
  }
  let browser = !args['no-browser'];
  if (browser) {
    try {
      const { createRequire } = await import('node:module');
      createRequire(import.meta.url)('playwright');
    } catch {
      browser = false;
      log.warn('没装 Playwright：跳过浏览器检查（npm i -D playwright && npx playwright install chromium 可以补上）');
    }
  }
  return createWishService({
    home: wishHome(args),
    provider,
    attempts: Number(args.attempts || 3),
    browser,
    concurrency: Number(args.jobs || 2),
    family: typeof args.family === 'string' ? args.family : undefined,
  });
}

const WISH_STAGE = {
  queued: '排队', generating: '模型在写游戏', files: '整理文件', build: '构建',
  structure: '检查关卡能走通', evaluate: '机器人试玩', browser: '浏览器检查',
  design: '设计玩法系统', review: '换皮检查', world: '搭建世界', code: '写规则代码', play: '沙箱试玩检查',
};

function printWishEvent(e) {
  const t = new Date(e.t).toTimeString().slice(0, 8);
  if (e.type === 'stage') log.info(`  ${t} ${WISH_STAGE[e.stage] || e.stage}${e.attempt > 1 ? `（第 ${e.attempt} 次）` : ''}`);
  else if (e.type === 'fixes') log.info(`  ${t} 自动修正：${e.fixes.join('；')}`);
  else if (e.type === 'problems') log.info(`  ${t} 第 ${e.attempt} 次没通过（${WISH_STAGE[e.stage] || e.stage}）：${e.problems.slice(0, 3).join(' | ').slice(0, 400)}`);
}

function wishLine(w) {
  const cur = w.versions.find((v) => v.v === w.current);
  const status = { queued: '排队中', working: '生成中', ready: '可以玩', failed: '没做出来' }[w.status] || w.status;
  return `${w.id}  ${padW(status, 8)}  ${cur ? `v${cur.v} 《${cur.title}》` : '—'}  ${w.text.slice(0, 50)}`;
}

const commands = {
  async init(args) {
    const dir = args._[1];
    if (!dir) throw new Error('usage: glf init <dir> [--template name]');
    await initProject(path.resolve(dir), args.template || 'spark-courier');
    log.info(`已创建 ${path.resolve(dir)}\n下一步：\n  cd ${dir}\n  glf eval        看当前版本离 brief.md 里的体验目标有多远\n  glf loop        自动调（规则改进器，不花钱）\n  glf play        浏览器里试玩，玩完可以打分\n目标的文字在 brief.md，数字区间在 eval.config.json（两处都归你，改了用 glf baseline 记下来）。`);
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
    log.info(`版本 ${cand.id} · ${seedSet === 'dev' ? '开发' : '留出'}种子 ${report.seedCount} 个 × 试玩 AI ${project.evalConfig.tiers.length} 档 · ${report.durationMs} ms${report.cached ? '（缓存）' : ''}`);
    printTargets(view, project);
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
    const report = await buildReport(runDir, { project });
    const goals = goalLabels(project.brief);
    const t = summary.final.dev.targets;
    const missed = t.filter((x) => !x.met);
    const heldMet = summary.final.heldout.targets.filter((x) => x.met).length;
    log.info(`\n目标达成：开发种子 ${t.length - missed.length}/${t.length}，留出种子 ${heldMet}/${t.length}${heldMet !== t.length - missed.length ? '（两批局面结果不同，说明有的目标正卡在区间边缘）' : ''}`);
    if (missed.length) log.info(`还差：${missed.map((x) => `${targetLabel(x, goals)}（现在 ${fmtValue(x.value)}，要求 ${band(x)}）`).join('；')}`);
    if (summary.atBound.length) log.warn(`注意：${summary.atBound.map((b) => `${paramLabel(b.param, project.schema)} 到了${b.bound === 'max' ? '上限' : '下限'} ${b.value}`).join('，')}。这常是"刷分"的信号，建议试玩确认。`);
    if (summary.overfitWarning) log.warn('注意：留出种子上的差距变大了，可能只是对开发种子调得好。上线前请复核。');
    log.info(`报告：${report}`);
    log.info('下一步：');
    log.info('  glf play                    试玩最终版本（玩完可以直接在页面上打分）');
    if (missed.length) {
      log.info('  glf loop                    接着调');
      if (args.improver !== 'llm') log.info('  glf loop --improver llm --budget 1   换大模型改进器（DeepSeek 一般 ¥0.1~0.5 达成）');
    }
    log.info('  glf history / glf rollback glf/vN   看版本、回滚');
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
      const versionsOf = await versionsByKey(project);
      const rows = summarizeRatings(all, q, { versionsOf });
      if (!rows.length) { log.info(`问卷 v${q.version} 还没有评分：glf play 自己玩着打分，或 glf rate 请 AI 评审`); return; }
      const ids = q.questions.map((x) => x.id);
      const name = (x) => x.short || x.id;
      const nameOf = (r) => (r.candidate.version !== undefined ? `v${r.candidate.version}` : versionsOf.get(r.candidate.key)?.map((v) => `v${v}`).join(',') || r.candidate.id);
      log.info(`问卷 v${q.version}，${q.scale[0]}~${q.scale[1]} 分。每题两端：${q.questions.map((x) => `${name(x)}（${x.low} → ${x.high}）`).join('；')}`);
      log.info(`  ${padW('版本', 18)}${padW('谁', 10)}${q.questions.map((x) => padW(name(x), 9)).join('')}`);
      for (const row of rows) {
        const label = row.versions.length ? `v${row.versions.join(',v')}` : `${row.ids[0] || row.key.slice(0, 12)}（未成版本）`;
        for (const kind of ['ai', 'human']) {
          if (row[kind].n) log.info(`  ${padW(label, 18)}${padW(`${kind === 'ai' ? 'AI' : '真人'} ${row[kind].n} 份`, 10)}${ids.map((id) => padW(String(row[kind].mean[id]), 9)).join('')}`);
        }
      }
      const notes = all.filter((r) => r.notes && r.questionnaire === q.version).slice(-8);
      if (notes.length) {
        log.info('最近的留言：');
        for (const r of notes) {
          const game = r.source?.kind === 'play' && r.source.plays?.[0] ? `，${{ won: '赢了', lost: '输了' }[r.source.plays[0].result] || '没玩完'}${r.source.plays[0].seconds != null ? ` ${r.source.plays[0].seconds} 秒` : ''}` : '';
          log.info(`  ${nameOf(r)} ${r.rater.kind === 'ai' ? 'AI' : '真人'} ${r.rater.id}${game}：${r.notes}`);
        }
      }
      const ag = agreement(all, q);
      if (ag.builds) {
        log.info(`AI 和真人的一致性（${ag.builds} 个版本两边都评过）：`);
        for (const x of q.questions) { const a = ag.perQuestion[x.id]; log.info(`  ${padW(name(x), 10)}排序相关 ${a.spearman ?? `–（要至少 ${ag.minBuilds} 个版本）`}  平均差 ${a.meanAbsGap}`); }
      } else log.info('还没有哪个版本同时有 AI 和真人评分，暂时比不了两者是否一致');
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
    log.info(await buildReport(dir, { project }));
  },

  async play(args, project) {
    const ref = args._[1];
    const cand = ref ? (await buildAt(project, ref)).cand : await generate({ project, params: project.params, origin: { by: 'human' } });
    if (!cand.ok) throw new Error(`${ref || '当前版本'}没通过自检：${cand.selfCheck.checks.filter((c) => !c.pass).map((c) => `${c.name}: ${c.detail}`).join('; ')}`);
    const q = existsSync(path.join(project.root, 'rating.json')) ? await loadQuestionnaire(project) : null;
    const opts = q ? { inject: PANEL_TAG, routes: playRoutes({ project, candidate: cand, version: ref || null, questionnaire: q }) } : {};
    const want = Number(args.port ?? 5180);
    let server;
    try {
      server = await serveDir(cand.dir, { ...opts, port: want });
    } catch (e) {
      if (e.code !== 'EADDRINUSE') throw e;
      server = await serveDir(cand.dir, { ...opts, port: 0 });
    }
    log.info(`试玩 ${ref || '当前版本'}（构建 ${cand.id}）：${server.url}`);
    log.info(q ? '玩完一局会弹出问卷，也可以随时点右下角的按钮打分；答案记为真人评分（glf rate summary 查看）。Ctrl+C 结束。' : 'Ctrl+C 结束。');
    await new Promise(() => {});
  },

  async history(args, project) {
    const rows = await historyRows(project);
    if (!rows.length) { log.info('还没有被接受的版本（glf/v0 是模板原样）'); return; }
    for (const r of rows) log.info(`${padW(r.tag, 8)} ${padW(r.by, 22)} ${r.what}`);
  },

  async status(args, project) {
    const tags = git.listTags(project.root);
    const dirty = git.dirtyFiles(project.root);
    const rows = await historyRows(project);
    log.info(`项目 ${project.root}`);
    log.info(`当前版本 ${tags[tags.length - 1] || '（无标签）'}${rows.length ? `，最近一次接受：${rows[rows.length - 1].by}` : ''}`);
    log.info(dirty.length ? `未提交的修改：${dirty.join('，')}（glf judge 看判定结论，glf baseline 作为你的决定接受）` : '没有未提交的修改');
    const lockFile = path.join(project.glfDir, 'loop.lock');
    let running = null;
    if (existsSync(lockFile)) {
      const { pid, since } = JSON.parse(readFileSync(lockFile, 'utf8'));
      try { process.kill(pid, 0); running = { pid, since }; } catch { running = null; }
    }
    log.info(running ? `循环正在跑（进程 ${running.pid}，开始于 ${running.since}）` : '没有循环在跑');
    const dir = await latestRunDir(project);
    if (dir) {
      const s = JSON.parse(readFileSync(path.join(dir, 'summary.json'), 'utf8'));
      log.info(`最近一次运行 ${s.runId}：${stopText(s.stopReason)}，${s.iterations} 轮里接受 ${s.accepted} 个，报告 ${path.join(dir, 'report.html')}`);
    }
    const ratings = existsSync(path.join(project.glfDir, 'ratings.jsonl')) ? readFileSync(path.join(project.glfDir, 'ratings.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
    if (ratings.length) log.info(`试玩评分：AI ${ratings.filter((r) => r.rater.kind === 'ai').length} 条，真人 ${ratings.filter((r) => r.rater.kind === 'human').length} 条（glf rate summary）`);
    log.info('');
    printTargets(publicView(await evaluate({ candidate: await generate({ project, params: project.params, origin: { by: 'human' } }), evalConfig: project.evalConfig, seedSet: 'dev', secret: project.secret, cacheDir: path.join(project.glfDir, 'evals') })), project);
  },

  async baseline(args, project) {
    const cand = await generate({ project, params: project.params, origin: { by: 'human', note: args.m || 'manual edit' } });
    if (!cand.ok) {
      log.error(`这个版本没通过自检，先修好：\n${cand.selfCheck.checks.filter((c) => !c.pass).map((c) => `  - ${c.name}: ${c.detail}`).join('\n')}`);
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
    log.info(`已记为 glf/v${n}（人的决定，不经裁判；history 里标为人的决定）。从这里重新开始，现在的情况：`);
    printTargets(publicView(report), project);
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
    log.info(`改了：${r.changed.join('，')}`);
    if (!r.before) {
      log.info(`拒绝：构建没通过自检\n${(r.problems || []).map((p) => `  - ${p}`).join('\n')}`);
      process.exitCode = 2;
      return;
    }
    const rec = { decision: r, lossBefore: r.before.loss, lossAfter: r.after.loss, guardrailsBroken: r.after.guardrails.filter((g) => !g.ok), version: r.version };
    log.info(`判定：${verdictText(rec, { schema: project.schema, evalConfig: project.evalConfig })}`);
    printTargets(r.after, project);
    if (r.committed) log.info(`已提交并打标签 glf/v${r.version}`);
    else if (r.accept) log.info('还没提交：要保留它，运行 glf judge --commit -m "说明"');
    else {
      log.info('没提交，修改还在工作区。如果这是你有意的设计决定（比如为了公平宁可让目标变差），运行 glf baseline -m "原因" 直接接受，再用 glf loop 把目标调回来。');
      process.exitCode = 2;
    }
  },

  // stdout is the protocol channel from here on: every log line goes to stderr
  async wish(args) {
    const sub = args._[1];
    const service = await wishService(args);
    let w;
    let off = () => {};
    const follow = (id) => { off = service.on((eid, e) => { if (eid === id) printWishEvent(e); }); };
    if (sub === 'revise') {
      const [id, ...rest] = args._.slice(2);
      if (!id || !rest.length) throw new Error('usage: glf wish revise <愿望id> "<一句话>"');
      w = await service.revise(id, rest.join(' '));
      log.info(`改 ${w.id}：${rest.join(' ')}`);
    } else if (sub === 'retry') {
      const id = args._[2];
      if (!id) throw new Error('usage: glf wish retry <愿望id>');
      w = await service.retry(id);
      log.info(`再试一次 ${w.id}：${w.text}`);
    } else {
      const text = args._.slice(1).join(' ');
      if (!text) throw new Error('usage: glf wish "<一句话>"');
      w = await service.create(text);
      log.info(`许愿 ${w.id}：${w.text}`);
    }
    follow(w.id);
    const done = await service.wait(w.id);
    off();
    const cur = done.versions.find((v) => v.v === done.current);
    const ok = done.status === 'ready' && !done.error;
    if (ok) {
      log.info(`\n好了：v${cur.v}《${cur.title}》，${cur.attempts} 次尝试，${cur.seconds} 秒，花费 ${money(cur.cost, cur.currency)}`);
      log.info(`操作：${cur.controls}`);
      const playHint = done.family === 'grid' ? `；或者 glf play --project ${path.join(service.store.projectDir(done.id))}` : '';
      log.info(`玩：glf serve${args.home ? ` --home ${args.home}` : ''} 然后打开网页${playHint}`);
      log.info(`再改：glf wish revise ${done.id} "<一句话>"`);
    } else {
      log.info(`\n${done.error?.kind === 'revise' ? '这次没改成，游戏保持原样' : '没做出来'}（${done.error?.attempts ?? '?'} 次尝试）。最后的问题：`);
      for (const p of done.error?.problems || []) log.info(`  - ${p.slice(0, 300)}`);
      if (!done.current) log.info(`再试：glf wish retry ${done.id}`);
      process.exitCode = 1;
    }
  },

  async wishes(args) {
    const service = await wishService({ ...args, 'no-browser': true });
    const all = await service.list();
    if (!all.length) { log.info(`还没有愿望（${service.home}）。许一个：glf wish "<一句话>"`); return; }
    log.info(`愿望（${service.home}）：`);
    for (const w of all) log.info(`  ${wishLine(w)}`);
  },

  async serve(args) {
    const service = await wishService(args);
    const want = Number(args.port ?? 4400);
    const host = args.host || '127.0.0.1';
    let server;
    try {
      server = await startWishServer({ service, port: want, host });
    } catch (e) {
      if (e.code !== 'EADDRINUSE') throw e;
      server = await startWishServer({ service, port: 0, host });
    }
    service.on((id, e) => { if (e.type === 'ready' || e.type === 'failed') log.info(`${id} ${e.type === 'ready' ? `好了 v${e.v}《${e.title}》` : '没成'}`); });
    log.info(`许愿网页：${server.url}\n愿望存放在 ${service.home}。Ctrl+C 结束（正在做的愿望下次打开会标成中断）。`);
    await new Promise(() => {});
  },

  async act(args) {
    const sub = args._[1];
    if (sub === 'check') {
      const { runActCheck } = await import('../src/act/check.js');
      const ok = await runActCheck({ log: (t) => process.stdout.write(`${t}\n`), ...(args.out ? { out: path.resolve(args.out) } : {}) });
      process.exitCode = ok ? 0 : 1;
      return;
    }
    if (sub === 'bundle') {
      const out = args._[2];
      if (!out) throw new Error('用法：glf act bundle <目录> [--cdn]');
      const { spawnSync } = await import('node:child_process');
      const r = spawnSync(process.execPath, [new URL('../scripts/act-bundle.mjs', import.meta.url).pathname, out, ...(args.cdn ? ['--cdn'] : [])], { stdio: 'inherit' });
      process.exitCode = r.status ?? 1;
      return;
    }
    if (sub === 'remake') {
      const text = args._[2];
      if (!text) throw new Error('用法：glf act remake "<一句话>" [--level harbor] [--out 文件]');
      const key = process.env.DEEPSEEK_API_KEY;
      if (!key) throw new Error('要先设环境变量 DEEPSEEK_API_KEY（key 不写进任何文件）');
      const R = (await import('@dimforge/rapier3d-compat')).default; await R.init();
      const { gameOf, remake, ask } = await import('../src/act/remake.js');
      const dir = new URL('../src/act/levels/', import.meta.url);
      const name = args.level || 'harbor';
      const game = await gameOf(name, async (n) => JSON.parse(readFileSync(new URL(`${n}.json`, dir), 'utf8')));
      const r = await remake(R, name, game, text, { answer: (m) => ask(key, m), onStep: (t) => process.stdout.write(`${t}\n`) });
      if (r.why) process.stdout.write(`没改：${r.why}\n`);
      else process.stdout.write(`改好了：\n${r.said.map((l) => `- ${l}`).join('\n')}\n`);
      if (r.cannot?.length) process.stdout.write(`还做不出来：\n${r.cannot.map((l) => `- ${l}`).join('\n')}\n`);
      if (!r.why && args.out) { await fs.writeFile(path.resolve(args.out), JSON.stringify({ text, changes: r.changes, game: r.game }, null, 1)); process.stdout.write(`改过的游戏写在 ${args.out}\n`); }
      process.exitCode = r.why ? 1 : 0;
      return;
    }
    if (sub === 'feel') {
      const src = args._[2];
      if (!src) throw new Error("用法：glf act feel '<手感面板复制的 JSON>'（或一个 .json 文件）");
      const fsm = await import('node:fs/promises');
      const values = JSON.parse(src.trim().startsWith('{') ? src : await fsm.readFile(src, 'utf8'));
      const { setDefaults } = await import('../src/act/tune.js');
      const used = new Set();
      for (const [file, name] of [['controller.js', 'MOVE'], ['camera.js', 'CAMERA'], ['combat.js', 'COMBAT']]) {
        const p = new URL(`../src/act/${file}`, import.meta.url);
        const r = setDefaults(await fsm.readFile(p, 'utf8'), name, values);
        r.used.forEach((k) => used.add(k));
        if (r.changed.length) await fsm.writeFile(p, r.text);
        for (const [k, a, b] of r.changed) process.stdout.write(`${name}.${k}: ${a} → ${b}\n`);
      }
      const unknown = Object.keys(values).filter((k) => !used.has(k));
      if (unknown.length) process.stdout.write(`没有这些参数，没改：${unknown.join(', ')}\n`);
      process.stdout.write('改好了。接着跑 glf act check，再打包发布。\n');
      return;
    }
    if (sub === 'abilities') {
      const { default: R } = await import('@dimforge/rapier3d-compat');
      const { measureAbilities, ABILITY_NAMES } = await import('../src/act/measure.js');
      await R.init();
      const a = measureAbilities(R);
      for (const [k, [name, unit]] of Object.entries(ABILITY_NAMES)) process.stdout.write(`${name}：${a[k] == null ? '—' : a[k].toFixed(2)} ${unit}\n`);
      if (args.save) {
        // what levels are built to, to the centimetre (down: a reach is never overstated)
        const keep = Object.fromEntries(Object.keys(ABILITY_NAMES).map((k) => [k, a[k] == null ? null : Math.floor(a[k] * 100) / 100]));
        const { writeFile } = await import('node:fs/promises');
        await writeFile(new URL('../src/act/abilities.json', import.meta.url), `${JSON.stringify({ ...keep, speeds: a.speeds }, null, 2)}\n`);
        process.stdout.write('已写入 src/act/abilities.json\n');
      }
      return;
    }
    const { serveAct } = await import('../src/act/serve.js');
    const host = args.host || '127.0.0.1';
    let srv;
    try { srv = await serveAct({ port: Number(args.port ?? 4500), host }); } catch (e) {
      if (e.code !== 'EADDRINUSE') throw e;
      srv = await serveAct({ port: 0, host });
    }
    log.info(`白模测试场：${srv.url}${args.level ? `?level=${args.level}` : ''}\nCtrl+C 结束。`);
    await new Promise(() => {});
  },

  async bench(args) {
    const sub = args._[1];
    if (sub === 'run') {
      const set = JSON.parse(await fs.readFile(path.resolve(args.set || path.join(TOOL_ROOT, 'bench', 'set.json')), 'utf8'));
      const home = path.resolve(args.home || path.join(os.homedir(), '.glf', 'bench', new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)));
      let commit = null;
      try { commit = execFileSync('git', ['-C', TOOL_ROOT, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { /* not a checkout */ }
      const probe = args.fake ? null : providerFrom(args);
      const platform = { commit, engine: ENGINE_VERSION, provider: args.fake ? 'fake' : probe.name, model: args.fake ? null : probe.model || null };
      const only = typeof args.only === 'string' ? args.only.split(',') : undefined;
      log.info(`基准：${set.cases.filter((c) => !only || only.includes(c.id)).length} 个愿望，放在 ${home}`);
      const run = await runBench({
        set, home, platform,
        jobs: Number(args.jobs || 4),
        only,
        resume: Boolean(args.resume),
        makeService: (h) => wishService({ ...args, home: h, jobs: 1 }),
        log: (l) => log.info(`  ${new Date().toTimeString().slice(0, 5)} ${l}`),
      });
      const steps = run.cases.flatMap((c) => c.steps);
      const judged = steps.filter((x) => x.accept);
      log.info(`\n完成：新做 ${steps.filter((x) => x.kind === 'create' && x.ok).length}/${steps.filter((x) => x.kind === 'create').length}，改成 ${steps.filter((x) => x.kind === 'revise' && x.ok).length}/${steps.filter((x) => x.kind === 'revise').length}，验收过 ${judged.filter((x) => x.accept.pass).length}/${judged.length}`);
      log.info(`记录在 ${path.join(home, 'run.json')}`);
      return;
    }
    if (sub === 'stats') {
      const paths = args._.slice(2);
      if (!paths.length) throw new Error('usage: glf bench stats <愿望目录 | 基准目录 | events.jsonl | 录音目录>… [--save 成绩单.json]');
      const { jobs, runs, sources } = await loadJobs(paths);
      const accept = runs.length ? acceptSummary({ cases: runs.flatMap((r) => r.cases) }) : null;
      const card = scorecard(jobs, { mode: runs.length ? 'run' : 'records', platform: runs[0]?.platform || null, sources, accept });
      process.stdout.write(`${formatScorecard(card)}\n`);
      if (args.json) process.stdout.write(`${JSON.stringify(card, null, 1)}\n`);
      if (args.save) { await writeJson(path.resolve(args.save), card); log.info(`存在 ${args.save}`); }
      return;
    }
    if (sub === 'record') {
      const home = args._[2];
      if (!home || !args.out) throw new Error('usage: glf bench record <愿望目录 | 基准目录> --out <录音目录>');
      let n = 0;
      for (const { dir, caseId } of await wishFolders(path.resolve(home))) {
        const recs = await recordWish(dir, { caseId });
        const names = await writeRecordings(path.resolve(args.out), recs);
        n += names.length;
        log.info(`  ${caseId || path.basename(dir)}：${names.length} 次生成`);
      }
      log.info(`录了 ${n} 次生成，放在 ${args.out}`);
      return;
    }
    if (sub === 'replay') {
      const dir = path.resolve(args._[2] || path.join(TOOL_ROOT, 'bench', 'recordings'));
      const recs = await readRecordings(dir);
      if (!recs.length) throw new Error(`bench: ${dir} 里没有录音（glf bench record 先录）`);
      const live = args['live-fixes'] || args['live-rules'] ? providerFrom(args) : null;
      log.info(`重放 ${recs.length} 次生成（${dir}）${live ? `，${args['live-rules'] ? '规则全部' : '规则的修改'}问 ${live.name}` : ''}`);
      const before = []; const after = [];
      let i = 0;
      const one = async () => {
        while (i < recs.length) {
          const rec = recs[i++];
          const meta = { wish: rec.wish.id, case: rec.case };
          const was = readJobs(rec.events, meta)[0];
          const r = await replayRecording(rec, { browser: Boolean(args.browser), attempts: Number(args.attempts || 3), ...(live ? { live, fresh: { code: args['live-rules'] ? 0 : 1 } } : {}) });
          const now = readJobs(r.events, meta)[0];
          if (args.events) {
            await fs.mkdir(path.resolve(args.events), { recursive: true });
            await fs.writeFile(path.join(path.resolve(args.events), `${rec.file.replace(/\.json\.gz$/, '')}.events.jsonl`), r.events.map((e) => JSON.stringify(e)).join('\n') + '\n');
          }
          if (r.diverged) now.outcome = 'diverged';
          before.push(was); after.push(now);
          const tries = (j) => `设计 ${j.tries.design} 世界 ${j.tries.world} 规则 ${j.tries.code}`;
          const out = { ready: '做成', failed: '没成', diverged: '会多退回一次，录音里没有下一个回答' };
          // what today sends back that the first run did not
          const said = new Set(was.rejections.flatMap((x) => x.problems.map((q) => q.slice(0, 60))));
          const fresh = now.rejections.flatMap((x) => x.problems).find((q) => !q.startsWith('model: replay') && !said.has(q.slice(0, 60)));
          log.info(`  ${rec.file}：原来${out[was.outcome] || was.outcome}（${tries(was)}）→ 今天${out[now.outcome] || now.outcome}（${tries(now)}）${fresh && now.outcome !== was.outcome ? `\n      今天多出的退回：${fresh.slice(0, 160)}` : ''}`);
        }
      };
      await Promise.all(Array.from({ length: Math.max(1, Number(args.jobs || 2)) }, one));
      let commit = null;
      try { commit = execFileSync('git', ['-C', TOOL_ROOT, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { /* not a checkout */ }
      const sources = [path.basename(dir)];
      // the same jobs on both sides: those the replay could run to the end
      const kept = new Set(after.filter((j) => j.outcome !== 'diverged').map((j) => `${j.wish}|${j.text}`));
      const was = scorecard(before.filter((j) => kept.has(`${j.wish}|${j.text}`)), { mode: 'records', sources });
      const now = scorecard(after.filter((j) => j.outcome !== 'diverged'), { mode: 'replay', sources, platform: { commit, engine: ENGINE_VERSION } });
      now.excluded.diverged = after.filter((j) => j.outcome === 'diverged').length;
      process.stdout.write(`${formatScorecard(now)}\n${now.excluded.diverged ? `  另有 ${now.excluded.diverged} 次今天会多退回，录音里没有下一个回答，不算\n` : ''}\n${compareScorecards(was, now)}\n`);
      if (args.save) { await writeJson(path.resolve(args.save), now); log.info(`存在 ${args.save}`); }
      return;
    }
    if (sub === 'compare') {
      const [a, b] = args._.slice(2);
      if (!a || !b) throw new Error('usage: glf bench compare <成绩单 A.json> <成绩单 B.json>');
      const read = async (f) => JSON.parse(await fs.readFile(path.resolve(f), 'utf8'));
      process.stdout.write(`${compareScorecards(await read(a), await read(b))}\n`);
      return;
    }
    throw new Error('usage: glf bench run | stats | compare（glf --help 看选项）');
  },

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
    printTargets(publicView(report), project);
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
  const needsProject = !['init', 'doctor', 'wish', 'wishes', 'serve', 'bench', 'act'].includes(cmd);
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
