// Recordings (docs/13 section 6, "replay"): everything a job needs to be run
// again without the model. One gzipped JSON per job:
//   wish    { id, family, text }         the wish the job belongs to
//   case    the bench case id, if any
//   job     { index, kind, text, history }
//   events  the job's lines of events.jsonl (what happened the first time)
//   answers [{ stage, attempt, body }]    every model answer as it came, before repairs
//   current the game files the change started from (null for a new game)
//   currentCheck  what that version measured (its check summary), or null
// A job that was interrupted, or whose answers were not kept, is left out.
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { parseEvents } from './jobs.js';
import { git } from '../core/git.js';

export const RECORDING_FORMAT = 'glf-bench-recording/1';
const GAME_FILES = ['design.json', 'world.json', 'logic.js', 'params.json', 'params.schema.json'];

/** The events of one wish split by job (each starts at its 'wish' line). */
export function splitJobs(events) {
  const out = [];
  for (const e of events) {
    if (e.type === 'wish') out.push([e]);
    else if (out.length) out.at(-1).push(e);
  }
  return out;
}

async function answersOf(projectDir, from, to) {
  const root = path.join(projectDir, '.glf', 'answers');
  let dirs = [];
  try { dirs = await fs.readdir(root); } catch { return null; }
  // each job keeps its answers in a folder named by the time it started
  const dir = dirs.map(Number).filter((t) => t >= from - 1000 && t <= to).sort((a, b) => a - b)[0];
  if (!dir) return null;
  const files = (await fs.readdir(path.join(root, String(dir)))).filter((f) => /^\d+-[a-z]+-\d+\.json$/.test(f)).sort();
  const out = [];
  for (const f of files) {
    const [, stage, attempt] = f.match(/^\d+-([a-z]+)-(\d+)\.json$/);
    out.push({ stage, attempt: Number(attempt), body: JSON.parse(await fs.readFile(path.join(root, String(dir), f), 'utf8')) });
  }
  return out;
}

function filesAt(projectDir, v) {
  const out = {};
  for (const f of GAME_FILES) out[f] = git(projectDir, ['show', `wish/v${v}:game/${f}`]);
  return out;
}

/**
 * Record every finished job of one wish folder (wish.json, events.jsonl, project/).
 * @returns {Promise<object[]>} the recordings
 */
export async function recordWish(wishDir, { caseId = null } = {}) {
  const wish = JSON.parse(await fs.readFile(path.join(wishDir, 'wish.json'), 'utf8'));
  const events = parseEvents(await fs.readFile(path.join(wishDir, 'events.jsonl'), 'utf8'));
  const projectDir = path.join(wishDir, 'project');
  const out = [];
  let made = 0; // versions made before this job
  const texts = [];
  for (const [i, evs] of splitJobs(events).entries()) {
    const head = evs[0];
    const end = evs.find((e) => e.type === 'ready' || e.type === 'failed');
    const stopped = end?.type === 'failed' && (end.problems || []).some((p) => /^(interrupted|stopped)\b/.test(p));
    const before = made;
    if (end?.type === 'ready') { made++; texts.push(head.text); }
    if (!end || stopped || !existsSync(projectDir)) continue;
    const answers = await answersOf(projectDir, Date.parse(head.t), Date.parse(end.t));
    if (!answers?.length) continue;
    out.push({
      format: RECORDING_FORMAT,
      wish: { id: wish.id, family: wish.family, text: wish.text },
      case: caseId,
      job: { index: i + 1, kind: head.kind, text: head.text, history: texts.slice(0, before) },
      events: evs,
      answers,
      current: head.kind === 'revise' && before ? filesAt(projectDir, before) : null,
      // what that version measured, so a replayed change is judged as the service judges it
      currentCheck: head.kind === 'revise' && before ? wish.versions?.find((v) => v.v === before)?.check || null : null,
    });
  }
  return out;
}

/** Write recordings as <out>/<case or wish>-<job>.json.gz; returns the file names. */
export async function writeRecordings(out, recordings) {
  await fs.mkdir(out, { recursive: true });
  const names = [];
  for (const r of recordings) {
    const name = `${r.case || r.wish.id}-${String(r.job.index).padStart(2, '0')}.json.gz`;
    await fs.writeFile(path.join(out, name), zlib.gzipSync(JSON.stringify(r)));
    names.push(name);
  }
  return names;
}

/** Every recording in a folder, in file order. */
export async function readRecordings(dir) {
  const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.json.gz')).sort();
  const out = [];
  for (const f of files) {
    const r = JSON.parse(zlib.gunzipSync(await fs.readFile(path.join(dir, f))).toString('utf8'));
    if (r.format !== RECORDING_FORMAT) throw new Error(`bench: ${f} is not a recording (${r.format})`);
    out.push({ ...r, file: f });
  }
  return out;
}

/** The wish folders under a wish home or a bench run home, with their case ids. */
export async function wishFolders(home) {
  let run = null;
  try { run = JSON.parse(await fs.readFile(path.join(home, 'run.json'), 'utf8')); } catch { /* a plain wish home */ }
  const out = [];
  const walk = async (dir, depth) => {
    if (existsSync(path.join(dir, 'wish.json'))) {
      const id = path.basename(dir);
      out.push({ dir, caseId: run?.cases.find((c) => c.wish === id)?.id || null });
      return;
    }
    if (depth <= 0) return;
    let entries = [];
    try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) if (e.isDirectory() && !e.name.startsWith('.')) await walk(path.join(dir, e.name), depth - 1);
  };
  await walk(home, 2);
  return out.sort((a, b) => a.dir.localeCompare(b.dir));
}
