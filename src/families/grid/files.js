// A grid game as files in a glf project, and back.
// The project starts from the spark-courier template (brief, questionnaire,
// eval config); an answer replaces the rules, level, params and GAME.md, adds
// the generic 2D shell, and records title / controls / structure in game.json.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initProject } from '../../project.js';
import { readJson, writeJson } from '../../core/util.js';

const SHELL = fileURLToPath(new URL('./shell/', import.meta.url));
const SHELL_FILES = ['view.js', 'main.js', 'style.css', 'index.html'];

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export async function shellFiles() {
  return Object.fromEntries(await Promise.all(SHELL_FILES.map(async (f) => [f, await fs.readFile(path.join(SHELL, f), 'utf8')])));
}

/** A new, empty project for a wish (dir must not exist or be empty). */
export async function initGameProject(dir, wish) {
  await initProject(dir, 'spark-courier');
  const brief = path.join(dir, 'brief.md');
  const rest = (await fs.readFile(brief, 'utf8')).split('\n').slice(1).join('\n');
  await fs.writeFile(brief, `# Brief — 许愿生成的游戏\n\n> 愿望：${wish.replace(/\n/g, ' ')}\n> 体验目标先沿用网格动作家族的默认值（见 eval.config.json），人确认后再调。\n${rest}`);
}

/**
 * Write an answer into the project. Returns problems with the answer itself
 * (invalid JSON, structure naming a param that does not exist); [] if written.
 */
export async function writeGameFiles(dir, ans) {
  const problems = [];
  let level; let schema; let params;
  try { level = JSON.parse(ans.level_json); } catch (e) { problems.push(`level_json is not valid JSON: ${e.message}`); }
  try { schema = JSON.parse(ans.params_schema_json); } catch (e) { problems.push(`params_schema_json is not valid JSON: ${e.message}`); }
  try { params = JSON.parse(ans.params_json); } catch (e) { problems.push(`params_json is not valid JSON: ${e.message}`); }
  if (typeof ans.logic_js !== 'string' || !ans.logic_js.trim()) problems.push('logic_js is empty');
  if (problems.length) return problems;
  if (schema && !schema.params) schema = { params: schema };
  if (!ans.structure || typeof ans.structure !== 'object') problems.push('structure is missing');
  for (const k of Object.values(ans.structure || {})) {
    if (!(k in schema.params)) problems.push(`structure names param "${k}" but params.schema.json has no such param`);
  }
  if (problems.length) return problems;
  const shell = await shellFiles();
  const g = path.join(dir, 'game');
  await fs.writeFile(path.join(g, 'logic.js'), ans.logic_js);
  await writeJson(path.join(g, 'level.json'), level);
  await writeJson(path.join(g, 'params.schema.json'), schema);
  await writeJson(path.join(dir, 'params.json'), params);
  await fs.writeFile(path.join(dir, 'GAME.md'), ans.game_md || '');
  for (const f of ['view.js', 'main.js', 'style.css']) await fs.writeFile(path.join(g, f), shell[f]);
  await fs.writeFile(path.join(g, 'index.html'), shell['index.html'].replace('__TITLE__', escapeHtml(ans.title)).replace('__HELP__', escapeHtml(ans.controls)));
  await writeJson(path.join(dir, 'locks.json'), { params: [], files: [] });
  const cfgFile = path.join(dir, 'eval.config.json');
  const cfg = await readJson(cfgFile);
  cfg.structure = { ...ans.structure };
  // design guardrails are spark-specific; keep only the contract-level ones
  cfg.guardrails = cfg.guardrails.filter((x) => !x.$why);
  await writeJson(cfgFile, cfg);
  await writeJson(path.join(dir, 'game.json'), {
    family: 'grid', title: ans.title, controls: ans.controls, structure: ans.structure, notes: ans.notes || '',
  });
  return [];
}

/** The project's current game as an answer object (what a change starts from). */
export async function readCurrentAnswer(dir) {
  const read = (f) => fs.readFile(path.join(dir, f), 'utf8');
  const meta = await readJson(path.join(dir, 'game.json'));
  return {
    title: meta.title,
    controls: meta.controls,
    game_md: await read('GAME.md'),
    level_json: await read('game/level.json'),
    params_schema_json: await read('game/params.schema.json'),
    params_json: await read('params.json'),
    structure: meta.structure,
    logic_js: await read('game/logic.js'),
    notes: meta.notes || '',
  };
}
