// Turn a generated game from examples/phase0/<id> into a normal glf project,
// so `glf play`, `glf eval` and `glf loop` work on it.
//   node scripts/phase0/make-project.mjs <id> <new project dir>
// The project starts from the spark-courier template (brief, questionnaire,
// eval config), swaps in the generated rules, level and params, the generic
// 2D view, the game's own structure names, and drops spark's design
// guardrails (they name spark's feel; a human sets this game's own).
import { promises as fs } from 'node:fs';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..', '..');
const { initProject } = await import(`${REPO}/src/project.js`);
const git = await import(`${REPO}/src/core/git.js`);

const [id, dirArg] = process.argv.slice(2);
if (!id || !dirArg) {
  console.error('usage: node scripts/phase0/make-project.mjs <id> <new project dir>');
  process.exit(2);
}
const src = path.join(REPO, 'examples', 'phase0', id);
if (!existsSync(src)) {
  console.error(`no generated game "${id}" in examples/phase0`);
  process.exit(2);
}
const dir = path.resolve(dirArg);
const gen = JSON.parse(await fs.readFile(path.join(src, 'generation.json'), 'utf8'));
await initProject(dir, 'spark-courier');

const g = path.join(dir, 'game');
for (const f of ['logic.js', 'level.json', 'params.schema.json']) await fs.copyFile(path.join(src, 'game', f), path.join(g, f));
await fs.copyFile(path.join(src, 'params.json'), path.join(dir, 'params.json'));
await fs.copyFile(path.join(src, 'GAME.md'), path.join(dir, 'GAME.md'));
const shell = path.join(REPO, 'src', 'families', 'grid', 'shell');
for (const f of ['view.js', 'main.js', 'style.css']) await fs.copyFile(path.join(shell, f), path.join(g, f));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const html = await fs.readFile(path.join(shell, 'index.html'), 'utf8');
await fs.writeFile(path.join(g, 'index.html'), html.replace('__TITLE__', esc(gen.title)).replace('__HELP__', esc(gen.controls)));
await fs.writeFile(path.join(dir, 'locks.json'), `${JSON.stringify({ params: [], files: [] }, null, 2)}\n`);
const cfgFile = path.join(dir, 'eval.config.json');
const cfg = JSON.parse(await fs.readFile(cfgFile, 'utf8'));
cfg.structure = gen.structure;
cfg.guardrails = cfg.guardrails.filter((x) => !x.$why);
await fs.writeFile(cfgFile, `${JSON.stringify(cfg, null, 2)}\n`);
const brief = path.join(dir, 'brief.md');
await fs.writeFile(brief, `# Brief — ${gen.title}\n\n> 由一句话生成（${gen.model}）：${gen.idea}\n> 体验目标先沿用网格动作家族的默认值（见 eval.config.json），人确认后再调。\n\n${(await fs.readFile(brief, 'utf8')).split('\n').slice(1).join('\n')}`);
git.commitAll(dir, `glf: generated game "${id}" from one sentence`);
console.log(`project ready: ${dir}\n  cd ${dir} && node ${path.join(REPO, 'bin', 'glf.js')} play`);
