// Project layout and loading.
//
//   <project>/
//     brief.md          需求书 (human)                 read-only for workers
//     GAME.md           方案说明                          improvers read it
//     params.json       当前参数 (accepted version)
//     locks.json        锁定项 (human)
//     eval.config.json  评测配置 (human; changing it re-baselines everything)
//     game/             源码: logic.js view.js main.js index.html style.css level.json params.schema.json
//     history/          每个被接受版本的清单 (committed)
//     .glf/             builds/ evals/ runs/ ledger.jsonl secret.json (not committed)
import { promises as fs, existsSync } from 'node:fs';
import path from 'node:path';
import { randomInt } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { copyDir, readJson, writeJson, GlfError } from './core/util.js';
import * as git from './core/git.js';

export const TOOL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const TEMPLATES_DIR = path.join(TOOL_ROOT, 'templates');

export async function listTemplates() {
  return (await fs.readdir(TEMPLATES_DIR, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
}

export async function initProject(dir, template = 'spark-courier') {
  const src = path.join(TEMPLATES_DIR, template);
  if (!existsSync(src)) throw new GlfError('NO_TEMPLATE', `template "${template}" not found (have: ${(await listTemplates()).join(', ')})`);
  if (existsSync(dir) && (await fs.readdir(dir)).length) throw new GlfError('NOT_EMPTY', `${dir} is not empty`);
  await copyDir(src, dir);
  await fs.mkdir(path.join(dir, 'history'), { recursive: true });
  await fs.writeFile(path.join(dir, 'history', '.gitkeep'), '');
  await fs.writeFile(path.join(dir, '.gitignore'), '.glf/\nnode_modules/\n');
  await writeJson(path.join(dir, '.glf', 'secret.json'), { heldoutSeedBase: randomInt(1, 2 ** 31 - 1), note: 'held-out seeds; never shown to improvers' });
  git.initRepo(dir);
  git.commitAll(dir, `glf: init from template ${template}`);
  git.tag(dir, 'glf/v0', 'initial version from template');
  return dir;
}

export async function loadProject(root) {
  root = path.resolve(root);
  const need = ['brief.md', 'GAME.md', 'params.json', 'locks.json', 'eval.config.json', 'game/logic.js'];
  const missing = need.filter((f) => !existsSync(path.join(root, f)));
  if (missing.length) throw new GlfError('NOT_A_PROJECT', `${root} is not a glf project (missing ${missing.join(', ')}); run "glf init <dir>" first`);
  const glfDir = path.join(root, '.glf');
  const secretFile = path.join(glfDir, 'secret.json');
  if (!existsSync(secretFile)) await writeJson(secretFile, { heldoutSeedBase: randomInt(1, 2 ** 31 - 1) });
  return {
    root,
    gameDir: path.join(root, 'game'),
    glfDir,
    brief: await fs.readFile(path.join(root, 'brief.md'), 'utf8'),
    gameMd: await fs.readFile(path.join(root, 'GAME.md'), 'utf8'),
    params: await readJson(path.join(root, 'params.json')),
    locks: await readJson(path.join(root, 'locks.json')),
    evalConfig: await readJson(path.join(root, 'eval.config.json')),
    schema: await readJson(path.join(root, 'game', 'params.schema.json')),
    secret: (await readJson(secretFile)).heldoutSeedBase,
    // ticks per second, read from the meta block of game/logic.js so values in
    // ticks can be shown in seconds (presentation only; null if not found)
    tickRate: Number(/tickRate:\s*(\d+)/.exec(await fs.readFile(path.join(root, 'game', 'logic.js'), 'utf8'))?.[1]) || null,
  };
}

// Build key -> accepted version numbers, from the records in history/.
export async function versionsByKey(project) {
  const dir = path.join(project.root, 'history');
  const out = new Map();
  if (!existsSync(dir)) return out;
  for (const f of (await fs.readdir(dir)).filter((x) => x.endsWith('.json')).sort()) {
    const h = await readJson(path.join(dir, f));
    if (h.key) out.set(h.key, [...(out.get(h.key) || []), h.version]);
  }
  return out;
}

// Only the experience-goal part of the brief goes to model-based improvers.
export function briefForImprover(brief) {
  return brief.split('\n---')[0];
}
