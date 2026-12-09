import os from 'node:os';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { initProject, loadProject } from '../src/project.js';
import { writeJson, readJson } from '../src/core/util.js';
import { setLogLevel } from '../src/core/log.js';

setLogLevel('error');

export async function tempDir(prefix = 'glf-test-') {
  return fs.mkdtemp(path.join(os.tmpdir(), prefix));
}

// A fresh project with a smaller seed budget so tests stay fast.
// `seeds` and `judge` are merged over the defaults (one look at 0.95: no
// extension, no batches of extra seeds, no rotation).
export async function makeProject({ dev = 8, heldout = 4, seeds = {}, judge = {}, template = 'spark-courier' } = {}) {
  const dir = path.join(await tempDir(), 'game');
  await initProject(dir, template);
  const cfgFile = path.join(dir, 'eval.config.json');
  const cfg = await readJson(cfgFile);
  cfg.seeds = { dev, heldout, ...seeds };
  const { extension, looks, $looks, ...judgeRest } = cfg.judge;
  cfg.judge = { ...judgeRest, confidence: 0.95, bootstrapSamples: 500, ...judge };
  await writeJson(cfgFile, cfg);
  const { git } = await import('../src/core/git.js');
  git(dir, ['commit', '-qam', 'test: smaller seed budget']);
  return loadProject(dir);
}
