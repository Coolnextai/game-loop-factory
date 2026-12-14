// An adventure3d game as files in a wish project (a git repo), and back:
//   game/design.json game/world.json game/logic.js game/params.json game/params.schema.json
//   game.json   { family, title, controls }
//   GAME.md     the design in Chinese prose, for people
//   .glf/       builds (not committed)
import { promises as fs, existsSync } from 'node:fs';
import path from 'node:path';
import * as git from '../../core/git.js';

const KEYS = { a: 'Space', b: 'J', x: 'K', y: 'L' };

/** One line of help from the design's verbs: "Space 跳/张帆 · J 敲 · K 风". */
export function controlsLine(design) {
  const by = {};
  for (const v of design.verbs || []) {
    const k = /^\s*(a|b|x|y)\b/i.exec(v.input || '')?.[1]?.toLowerCase();
    if (k) (by[k] ||= []).push(v.name || v.id);
  }
  return ['WASD 移动', ...Object.entries(by).map(([k, names]) => `${KEYS[k]} ${names.join('/')}`)].join(' · ');
}

export function gameMd(design) {
  const lines = [`# ${design.title}`, '', design.pitch || '', '', `${design.fantasy || ''}`, '', '## 动作', ''];
  for (const v of design.verbs || []) lines.push(`- **${v.name}**（${v.input}${v.unlockedBy ? `，${v.unlockedBy} 后获得` : ''}）：${v.does}`);
  if ((design.combos || []).length) { lines.push('', '## 组合', ''); for (const c of design.combos) lines.push(`- **${c.name}**：${c.how}`); }
  lines.push('', '## 目标', '', design.goal || '', '');
  for (const o of design.objectives || []) lines.push(`- ${o.label}${o.optional ? '（可选）' : ''}`);
  lines.push('', '## 失败', '', design.failure || '', '', '## 这个游戏的不同之处', '', design.distinct || '', '');
  return lines.join('\n');
}

const sourcesOf = (ans) => ({
  'logic.js': ans.logic_js,
  'world.json': `${JSON.stringify(ans.world, null, 1)}\n`,
  'design.json': `${JSON.stringify(ans.design, null, 1)}\n`,
  'params.json': `${JSON.stringify(ans.params, null, 1)}\n`,
});
export { sourcesOf };

/** A new, empty project for a wish (dir must not exist or be empty). */
export async function initGameProject(dir, wish, family = 'adventure3d') {
  if (existsSync(dir) && (await fs.readdir(dir)).length) throw new Error(`${dir} is not empty`);
  await fs.mkdir(path.join(dir, 'game'), { recursive: true });
  await fs.writeFile(path.join(dir, '.gitignore'), '.glf/\nnode_modules/\n');
  await fs.writeFile(path.join(dir, 'WISH.md'), `# 愿望\n\n> ${wish.replace(/\n/g, ' ')}\n\n这个目录由 glf 的 ${family} 家族生成：game/ 里是设计、世界、规则和参数，GAME.md 是给人看的说明。\n`);
  git.initRepo(dir);
  git.commitAll(dir, `glf: new ${family} wish project`);
  return dir;
}

/**
 * Write a full answer { design, world, logic_js, params, params_schema } into the project.
 * family and md (design -> GAME.md text) are the family's own.
 */
export async function writeGameFiles(dir, ans, { family = 'adventure3d', md = gameMd, controls = controlsLine } = {}) {
  const g = path.join(dir, 'game');
  await fs.mkdir(g, { recursive: true });
  for (const [f, s] of Object.entries(sourcesOf(ans))) await fs.writeFile(path.join(g, f), s);
  await fs.writeFile(path.join(g, 'params.schema.json'), `${JSON.stringify(ans.params_schema, null, 1)}\n`);
  await fs.writeFile(path.join(dir, 'GAME.md'), md(ans.design));
  await fs.writeFile(path.join(dir, 'game.json'), `${JSON.stringify({ family, title: ans.design.title, controls: controls(ans.design) }, null, 1)}\n`);
  return [];
}

/** The project's current game as an answer (what a change starts from). */
export async function readCurrentAnswer(dir) {
  const g = (f) => path.join(dir, 'game', f);
  const json = async (f) => JSON.parse(await fs.readFile(g(f), 'utf8'));
  const design = await json('design.json');
  return {
    title: design.title,
    controls: controlsLine(design),
    design,
    world: await json('world.json'),
    logic_js: await fs.readFile(g('logic.js'), 'utf8'),
    params: await json('params.json'),
    params_schema: await json('params.schema.json'),
  };
}
