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
export async function makeProject({ dev = 8, heldout = 4 } = {}) {
  const dir = path.join(await tempDir(), 'game');
  await initProject(dir);
  const cfgFile = path.join(dir, 'eval.config.json');
  const cfg = await readJson(cfgFile);
  cfg.seeds = { dev, heldout };
  cfg.judge.bootstrapSamples = 500;
  await writeJson(cfgFile, cfg);
  const { git } = await import('../src/core/git.js');
  git(dir, ['commit', '-qam', 'test: smaller seed budget']);
  return loadProject(dir);
}
