// Where the bench reads jobs from: a wish home (folders with events.jsonl),
// a bench run's home (run.json + one wish home per case), an events.jsonl file,
// or a folder of recordings (record.js). The same job found twice (an example
// copied from a wish home) counts once.
import fs from 'node:fs/promises';
import path from 'node:path';
import { readJobs, parseEvents } from './jobs.js';

async function exists(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

async function eventFiles(dir, depth = 3) {
  const out = [];
  let entries = [];
  try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isFile() && e.name === 'events.jsonl') out.push(p);
    else if (e.isDirectory() && depth > 0 && !['project', 'node_modules', '.git', '.glf', '.partial'].includes(e.name)) out.push(...await eventFiles(p, depth - 1));
  }
  return out.sort();
}

/**
 * @param {string[]} paths
 * @returns {Promise<{ jobs: object[], runs: object[], sources: string[] }>}
 */
export async function loadJobs(paths) {
  const jobs = []; const runs = []; const sources = [];
  const seen = new Set();
  const add = (list) => {
    for (const j of list) {
      const key = `${j.at}|${j.text}`;
      if (seen.has(key)) continue;
      seen.add(key);
      jobs.push(j);
    }
  };
  for (const raw of paths) {
    const p = path.resolve(raw);
    const stat = await fs.stat(p).catch(() => null);
    if (!stat) throw new Error(`bench: no such file or folder: ${raw}`);
    sources.push(path.basename(p));
    if (stat.isDirectory() && (await readdirSafe(p)).some((n) => n.endsWith('.json.gz'))) {
      const { readRecordings } = await import('./record.js');
      for (const rec of await readRecordings(p)) add(readJobs(rec.events, { wish: rec.wish.id, case: rec.case || null, source: rec.file }));
      continue;
    }
    let run = null;
    if (stat.isDirectory() && await exists(path.join(p, 'run.json'))) {
      run = JSON.parse(await fs.readFile(path.join(p, 'run.json'), 'utf8'));
      runs.push(run);
    }
    const files = stat.isDirectory() ? await eventFiles(p) : [p];
    for (const f of files) {
      const wish = path.basename(path.dirname(f));
      const kase = run?.cases.find((c) => c.wish === wish)?.id || null;
      add(readJobs(parseEvents(await fs.readFile(f, 'utf8')), { wish, case: kase, source: f }));
    }
  }
  return { jobs, runs, sources };
}

async function readdirSafe(p) {
  try { return await fs.readdir(p); } catch { return []; }
}
