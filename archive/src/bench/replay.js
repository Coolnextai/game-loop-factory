// Replay (docs/13 section 6): run a recorded job again on today's platform,
// with the model's recorded answers instead of the model. Each time a stage
// asks, it gets that stage's next recorded answer, so today's repairs, checks
// and engine decide again whether the answer passes. Free, and minutes long.
//
// What it measures: with the same model answers, how many tries today's
// platform needs and whether the job still succeeds. Where today's platform
// sends back an answer the first run accepted, the recording has no next
// answer to give: the job ends "diverged" (the model would have been asked
// again with other feedback, which a replay cannot know).
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { getFamily } from '../families/index.js';
import { runWishJob } from '../wish/pipeline.js';
import * as git from '../core/git.js';

export const DIVERGED = 'replay: the recording has no further answer for this stage';

/**
 * A provider that answers each stage with its recorded answers, in order. With `live`
 * (a real provider), a stage in `fresh` ({ stage: n }) takes only its first n answers
 * from the recording and asks the live model for every later one: { code: 1 } keeps
 * the first rules module and asks today's fixes; { code: 0 } asks all the rules (a
 * change then edits the current rules). A stage whose recorded answers ran out asks
 * the live model too.
 */
export function replayProvider(rec, { live = null, fresh = {} } = {}) {
  const queues = {};
  for (const a of [...rec.answers].sort((x, y) => x.attempt - y.attempt)) (queues[a.stage] ||= []).push(a);
  const used = {};
  const recorded = {}; // what each answer cost the first time
  for (const e of rec.events) if (e.type === 'usage') recorded[`${e.stage}#${e.attempt}`] = { seconds: e.seconds || 0, cost: e.cost || 0, currency: e.currency };
  const currency = Object.values(recorded).find((u) => u.currency)?.currency || 'CNY';
  const liveCalls = new Set(); // `${stage}#${n}` answered by the live model
  return {
    name: 'replay',
    model: live ? `replay+${live.model}` : 'replay',
    currency,
    recorded,
    liveCalls,
    // a recording of an offline run (--fake) answered with the example game, which a new game must not copy
    answersWithExample: Boolean(rec.fake),
    async json(request) {
      const { label } = request;
      const n = (used[label] = (used[label] || 0) + 1);
      const a = queues[label]?.[n - 1];
      if (live && ((label in fresh && n > fresh[label]) || !a)) {
        liveCalls.add(`${label}#${n}`);
        return live.json(request);
      }
      const u = recorded[`${label}#${n}`] || { seconds: 0, cost: 0 };
      const usage = { inputTokens: 0, outputTokens: 0, cost: u.cost, currency };
      if (!a) { const e = new Error(DIVERGED); e.usage = { cost: 0, currency }; throw e; }
      if (a.body.error) { const e = new Error(a.body.error); e.usage = usage; throw e; }
      return { data: structuredClone(a.body.answer), usage, model: 'replay' };
    },
  };
}

/**
 * Run one recording again. Returns the job's events as today's platform makes
 * them, with each model call's recorded time and cost.
 * @param {object} rec            a recording (record.js)
 * @param {object} [o]
 * @param {boolean} [o.browser=false]
 * @param {number} [o.attempts=3]
 * @param {object} [o.live]       a real provider for the answers the recording should not give (replayProvider)
 * @param {object} [o.fresh]      { stage: n }: answers after a stage's first n come from `live`
 */
export async function replayRecording(rec, { browser = false, attempts = 3, live = null, fresh = {} } = {}) {
  const family = getFamily(rec.wish.family);
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'glf-replay-'));
  const projectDir = path.join(tmp, 'project');
  const provider = replayProvider(rec, { live, fresh });
  const events = [];
  const push = (e) => events.push({ t: new Date().toISOString(), ...e });
  try {
    await family.initGameProject(projectDir, rec.wish.text);
    let current = null;
    if (rec.current) {
      for (const [f, text] of Object.entries(rec.current)) await fs.writeFile(path.join(projectDir, 'game', f), text);
      git.commitAll(projectDir, 'replay: the version the change started from');
      current = await family.readCurrentAnswer(projectDir);
      current.check = rec.currentCheck || null;
    }
    push({ type: 'wish', kind: rec.job.kind, text: rec.job.text, replay: true });
    const r = await runWishJob({
      family, provider, projectDir, text: rec.job.text, history: rec.job.history || [], current, others: [], attempts, browser,
      // a model call takes the time it took the first time
      // a recorded answer took the time it took the first time; a live one its own
      emit: (e) => push(e.type === 'usage' && !provider.liveCalls.has(`${e.stage}#${e.attempt}`) ? { ...e, seconds: provider.recorded[`${e.stage}#${e.attempt}`]?.seconds ?? 0 } : e),
    });
    if (r.ok) push({ type: 'ready', kind: rec.job.kind, v: null, title: r.answer?.title || null });
    else push({ type: 'failed', kind: rec.job.kind, problems: r.problems });
    return { events, ok: r.ok, diverged: !r.ok && r.problems.some((p) => p.includes(DIVERGED)), check: r.check || null };
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
}
