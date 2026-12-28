#!/usr/bin/env node
// glf — 玩法工坊（Game Loop Factory）的命令行。
// The mainline is the whitebox action runtime (src/act): glf act … runs here. Every other command is the
// archived path (a model writes rule code, docs/存档-许愿玩游戏.md) and is handed to archive/bin/glf.js,
// which still works as it did.
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { promises as fs } from 'node:fs';

const HELP = `glf — 玩法工坊（Game Loop Factory）

用法: glf <命令> [选项]

现在做到哪、在等什么、该读哪几篇：读 docs/现在.md，或运行 node scripts/plan.mjs

主线：动作底座和玩法（src/act，docs/14、docs/20、docs/24）:
  act [--port 4500] [--level gym]         白模动作冒险：在浏览器里跑测试场（角色、镜头、和世界的交互）
  act abilities [--save]                  量出角色的能力表（台阶、坡、跳高、跳远、翻越、扒边）；--save 写进 src/act/abilities.json
  act check [--out 目录]                  按需跑一次完整主线（含 npm test）、能力表、打包、手机和桌面页面、姿势图
  act bundle <目录> [--cdn]               打包成静态页面（--cdn：three.js 和 Rapier 从 jsDelivr 加载，发布成 claude.ai 页面用这个）
  act first "<一句话>" --invent           不选现成玩法，由模型设计规则与结局
  act first "<一句话>" [--out 文件]       基础检查后返回草稿。--sample 离线示例，--diagnose 另查通路、收集或十夜
  act remake "<一句话>" [--level harbor] [--out 文件]   一句话改游戏，基础检查后给草稿。--diagnose 另查通路
  act config [--level harbor] [--game 文件]   这一局能配什么、是什么意思、现在是多少，写成给 AI 读的说明（聊天改游戏的模型读的就是它）；--game 读 act remake --out 写出的改过的游戏
  act feel '<JSON>'                       把手感面板"复制数值"得到的 JSON 写成默认值

  看现状的其他命令（不在 glf 里）:
  node scripts/plan.mjs                  做到哪、正在做什么、在等用户什么、花了多少；--write 重新生成 docs/现在.md 和 docs/21 的表
  node scripts/act-trace.mjs <关卡> [--view=<地点>] [--phase=night] [--map]
                                          不用浏览器画一张图（玩家眼里看到的样子，或俯视全图）
  node scripts/act-shot.mjs <目录> [--level harbor] [--only ...]   用浏览器真截图
  node scripts/platform-build.mjs site --serve                    在本机看平台（http://127.0.0.1:4600）

存档：模型写规则代码那条路（docs/存档-许愿玩游戏.md），代码在 archive/，不再往前推，命令照样能用:
  init doctor eval loop rate report play status history baseline rollback codegen judge mcp
  wish wishes serve bench                 每条的用法：glf help-old

通用选项: --quiet --verbose`;

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (key==='invent' || next === undefined || next.startsWith('-')) args[key] = true;
      else { args[key] = next; i++; }
    } else if (a === '-m') {
      args.m = argv[++i];
    } else args._.push(a);
  }
  return args;
}

async function act(args) {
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
    const r = spawnSync(process.execPath, [path.resolve(import.meta.dirname, '../scripts/act-bundle.mjs'), out, ...(args.cdn ? ['--cdn'] : [])], { stdio: 'inherit' });
    process.exitCode = r.status ?? 1;
    return;
  }
  if (sub === 'remake' || sub === 'first') {
    const text = args._[2];
    const sample = sub === 'first' && args.sample === true;
    if (sub === 'first') {
      if (sample ? text : !text?.trim() || args.sample) throw new Error('只选一种用法。glf act first "<一句话>" 或 glf act first --sample，可以加 --out 作品.glf.json');
      if (args.out) {
        if (typeof args.out !== 'string') throw new Error('--out 后面要写新作品的文件名');
        if (await fs.stat(args.out).catch((e) => { if (e.code !== 'ENOENT') throw e; })) throw new Error('输出文件已存在，请换一个文件名');
        await fs.access(path.dirname(path.resolve(args.out)), fs.constants.W_OK);
      }
    }
    if (sub === 'remake' && !text) throw new Error('用法：glf act remake "<一句话>" [--level harbor] [--out 文件] [--diagnose]');
    const key = process.env.DEEPSEEK_API_KEY;
    if (!sample && !key) throw new Error('请先在环境中配置调用密钥。离线体验运行 glf act first --sample');
    const R = (await import('@dimforge/rapier3d-compat')).default; await R.init();
    if (sub === 'first') {
      const { makeFirst } = await import('../src/act/first.js');
      const { workFile } = await import('../platform/src/works.js');
      const r = await makeFirst(R, { text, key, sample, inventRules:args.invent===true, diagnose: args.diagnose === true, onStep: (s) => process.stderr.write(s + '\n') });
      if (r.game && args.out) {
        const file = workFile({ name: r.game.camp.title, id: r.game.camp.name }, r.game);
        if (file.why) throw new Error(file.why);
        await fs.writeFile(path.resolve(args.out), file.body, { flag: 'wx' });
      }
      process.stdout.write(JSON.stringify({ title: r.game?.camp.title, said: r.said, partial: r.partial, cannot: r.cannot, why: r.why, ...r.report }) + '\n');
      process.exitCode = r.why || r.issue ? 1 : 0;
      return;
    }
    const { gameOf, remake, ask, checkRoutes } = await import('../src/act/remake.js');
    const dir = new URL('../src/act/levels/', import.meta.url);
    const name = args.level || 'harbor';
    const game = await gameOf(name, async (n) => JSON.parse(readFileSync(new URL(`${n}.json`, dir), 'utf8')));
    const r = await remake(R, name, game, text, { answer: (m) => ask(key, m), onStep: (t) => process.stdout.write(`${t}\n`) });
    if (r.why) process.stdout.write(`没改：${r.why}\n`);
    else process.stdout.write(`改好了：\n${r.said.map((l) => `- ${l}`).join('\n')}\n`);
    if (r.cannot?.length) process.stdout.write(`还做不出来：\n${r.cannot.map((l) => `- ${l}`).join('\n')}\n`);
    if (!r.why && args.out) { await fs.writeFile(path.resolve(args.out), JSON.stringify({ text, changes: r.changes, game: r.game }, null, 1)); process.stdout.write(`改过的游戏写在 ${args.out}\n`); }
    const issues = r.game && args.diagnose === true ? checkRoutes(R, name, r.game, r.added, {}) : [];
    if (issues.length) process.stderr.write('通路诊断（保留草稿）' + issues.join('，') + '\n');
    process.exitCode = r.why || issues.length ? 1 : 0;
    return;
  }
  if (sub === 'config') {
    const { gameOf } = await import('../src/act/remake.js');
    const { aiContext } = await import('../src/act/config.js');
    const dir = new URL('../src/act/levels/', import.meta.url);
    const name = args.level || 'harbor';
    const game = args.game ? JSON.parse(readFileSync(path.resolve(args.game), 'utf8')).game : await gameOf(name, async (n) => JSON.parse(readFileSync(new URL(`${n}.json`, dir), 'utf8')));
    process.stdout.write(`${aiContext(name, game)}\n`);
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
  process.stdout.write(`白模测试场：${srv.url}${args.level ? `?level=${args.level}` : ''}\nCtrl+C 结束。\n`);
  await new Promise(() => {});
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0];
  if (cmd === 'act' && !args.help) { await act(args); return; }
  if (!cmd || cmd === 'act' || cmd === 'help') { process.stdout.write(`${HELP}\n`); return; }
  await import('../archive/bin/glf.js'); // reads the same process.argv
}

main().catch((e) => {
  process.stderr.write(`glf: ${e.code ? `[${e.code}] ` : ''}${e.message}\n`);
  if (process.env.GLF_DEBUG) process.stderr.write(`${e.stack}\n`);
  process.exitCode = process.exitCode || 1;
});
