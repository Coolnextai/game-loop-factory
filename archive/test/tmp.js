// Temp folders for tests, removed when the test file's process ends.
// Set GLF_KEEP_TMP=1 to keep them for a look after a failure.
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, rmSync, promises as fs } from 'node:fs';

const made = [];
process.on('exit', () => {
  if (process.env.GLF_KEEP_TMP) return;
  for (const d of made) {
    try { rmSync(d, { recursive: true, force: true }); } catch { /* still in use: leave it */ }
  }
});

export async function tempDir(prefix = 'glf-test-') {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  made.push(d);
  return d;
}

export function tempDirSync(prefix = 'glf-test-') {
  const d = mkdtempSync(path.join(os.tmpdir(), prefix));
  made.push(d);
  return d;
}
