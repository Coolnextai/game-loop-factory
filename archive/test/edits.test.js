// M1-5: edits made outside the loop (by a coding agent such as Claude Code or
// Codex, or by hand) are judged against the last committed version by the
// same frozen evaluator and paired judge. The human's files cannot be edited
// past it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { judgeEdits } from '../src/producer/edits.js';
import { loadProject } from '../src/project.js';
import { generate } from '../src/generator/index.js';
import { writeJson, readJson } from '../src/core/util.js';
import * as git from '../src/core/git.js';
import { makeProject } from './helpers.js';

const editParams = async (project, changes) => {
  await writeJson(path.join(project.root, 'params.json'), { ...project.params, ...changes });
  return loadProject(project.root);
};
const restore = (project) => git.git(project.root, ['checkout', '--', '.']);

test('judge edits: a better edit is accepted and, with commit, becomes a tagged version', async () => {
  const project = await makeProject();
  await assert.rejects(judgeEdits(project), /no uncommitted edits/);

  const p = await editParams(project, { drone_count: 3, drone_speed: 110 });
  const dry = await judgeEdits(p);
  assert.equal(dry.accept, true, dry.reason);
  assert.equal(dry.committed, false);
  assert.deepEqual(dry.changed, ['params.json']);
  assert.ok(dry.after.loss < dry.before.loss);
  assert.equal(git.dirtyFiles(project.root).length, 1, 'a dry run commits nothing');

  const r = await judgeEdits(p, { commit: true, message: 'fewer, slower drones' });
  assert.equal(r.committed, true);
  assert.equal(r.version, 1);
  assert.deepEqual(git.listTags(project.root), ['glf/v0', 'glf/v1']);
  assert.deepEqual(git.dirtyFiles(project.root), []);
  const [h] = (await fs.readdir(path.join(project.root, 'history'))).filter((f) => f.endsWith('.json'));
  const rec = await readJson(path.join(project.root, 'history', h));
  assert.equal(rec.by, 'edits');
  assert.equal(rec.note, 'fewer, slower drones');
  assert.equal(rec.params.drone_count, 3);
});

test('judge edits: worse, gaming and broken edits are rejected and never committed', async () => {
  const project = await makeProject();
  // meets more targets, but only by keeping the player invulnerable
  const gamed = await judgeEdits(await editParams(project, { player_hp: 9, invuln_ticks: 90 }), { commit: true });
  assert.equal(gamed.accept, false);
  assert.deepEqual(gamed.guardrailFailures, ['weak.invulnShare']);
  assert.equal(gamed.committed, false);
  restore(project);

  const no = await judgeEdits(await editParams(project, { time_limit_s: 60 }), { commit: true });
  assert.equal(no.accept, false);
  assert.match(no.reason, /not better/);
  restore(project);

  const logicFile = path.join(project.root, 'game', 'logic.js');
  await fs.appendFile(logicFile, '\nexport const noise = () => Math.random();\n');
  const broken = await judgeEdits(project, { commit: true });
  assert.equal(broken.accept, false);
  assert.match(broken.problems.join(), /Math\.random/);
  assert.deepEqual(git.listTags(project.root), ['glf/v0']);
});

test('judge edits: the human\'s files, locked params and locked files are refused', async () => {
  const project = await makeProject();
  const cfgFile = path.join(project.root, 'eval.config.json');
  const cfg = await readJson(cfgFile);
  cfg.targets[0].min = 0;
  await writeJson(cfgFile, cfg);
  await assert.rejects(judgeEdits(project), /eval\.config\.json are the human's decision/);
  restore(project);

  const schemaFile = path.join(project.root, 'game', 'params.schema.json');
  const schema = await readJson(schemaFile);
  schema.params.player_hp.max = 99;
  await writeJson(schemaFile, schema);
  await assert.rejects(judgeEdits(project), /params\.schema\.json are the human's decision/);
  restore(project);

  await assert.rejects(judgeEdits(await editParams(project, { cells_required: 3 })), /locked param cells_required/);
  restore(project);

  // level.json is locked in this template; a cached build from an earlier
  // `glf eval` of the same edit must not slip past the lock
  const levelFile = path.join(project.root, 'game', 'level.json');
  const level = await readJson(levelFile);
  level.grid[1] = level.grid[1].replace('.', '#');
  await writeJson(levelFile, level);
  const warmed = await generate({ project, params: project.params });
  assert.equal(warmed.ok, true);
  await assert.rejects(judgeEdits(project), /locked file game\/level\.json/);
  restore(project);

  await fs.writeFile(path.join(project.root, 'notes.txt'), 'hi');
  await assert.rejects(judgeEdits(project), /also changed: notes\.txt/);
});
