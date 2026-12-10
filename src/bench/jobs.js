// A wish's events.jsonl as jobs (docs/13 section 5, "record"): for each job,
// every attempt of every stage with its model time, cost and sandbox time,
// the rejections and their classes, which attempts were wasted (answers the
// checks sent back, or every answer of a job that failed) and why.
//
// Attempts are numbered per stage (design 1, 2; world 1; code 1, 2, 3). A
// play, build or browser problem belongs to the code attempt it checked. The
// review belongs with the design: a design the review sends back is wasted.
// An attempt that was set aside without problems of its own (the first world
// when a play check rebuilds it) is wasted for the problems that came right
// before the next attempt of its stage.
import { classesOf } from './classify.js';

const GROUP = { design: 'design', review: 'review', world: 'world', code: 'code', build: 'code', play: 'code', browser: 'code' };
const LOCAL = new Set(['build', 'play', 'browser']);
const STOPPED = /^(interrupted|stopped)\b/;

/**
 * @param {object[]} events    parsed lines of one wish's events.jsonl, in order
 * @param {object} [meta]      { wish, source } copied onto each job
 * @returns {object[]} jobs
 */
export function readJobs(events, meta = {}) {
  const jobs = [];
  let j = null;
  let local = null; // the sandbox stage running: { attempt, t }
  const attemptOf = (group, n, t) => {
    let a = j.attempts.find((x) => x.group === group && x.attempt === n);
    if (!a) {
      a = { group, attempt: n, t, modelSeconds: 0, localSeconds: 0, cost: 0, calls: 0, wasted: false, classes: [] };
      j.attempts.push(a);
    }
    return a;
  };
  for (const e of events) {
    const t = Date.parse(e.t);
    if (local && j) { attemptOf('code', local.attempt, local.t).localSeconds += Math.max(0, t - local.t) / 1000; local = null; }
    if (e.type === 'wish') {
      j = { ...meta, kind: e.kind, text: e.text, retry: Boolean(e.retry), at: e.t, attempts: [], rejections: [], outcome: 'open', final: [], v: null, title: null, currency: null };
      jobs.push(j);
      continue;
    }
    if (!j) continue;
    if (e.type === 'stage') {
      if (LOCAL.has(e.stage)) local = { attempt: e.attempt, t };
      else if (GROUP[e.stage]) { const a = attemptOf(GROUP[e.stage], e.attempt, t); if (e.mode) a.mode = e.mode; }
    } else if (e.type === 'usage') {
      const a = attemptOf(GROUP[e.stage] || e.stage, e.attempt, t);
      a.modelSeconds += e.seconds || 0;
      a.cost += e.cost || 0;
      a.calls++;
      j.currency ||= e.currency || null;
    } else if (e.type === 'problems') {
      const group = GROUP[e.stage] || e.stage;
      j.rejections.push({ t, stage: e.stage, group: group === 'review' ? 'design' : group, attempt: e.attempt, problems: e.problems || [], classes: classesOf(e.stage, e.problems) });
    } else if (e.type === 'answer') {
      if (e.whole) attemptOf(GROUP[e.stage] || e.stage, e.attempt, t).whole = true;
    } else if (e.type === 'expect') {
      j.expect = e.results || [];
    } else if (e.type === 'ready') {
      Object.assign(j, { outcome: 'ready', v: e.v ?? null, title: e.title ?? null, endT: t, unmet: e.unmet || [] });
    } else if (e.type === 'failed') {
      const final = e.problems || [];
      Object.assign(j, { outcome: final.some((p) => STOPPED.test(p)) ? 'interrupted' : 'failed', final, endT: t });
    }
  }
  return jobs.map(settle);
}

function settle(j) {
  const groups = ['design', 'world', 'code'];
  const ready = j.outcome === 'ready';
  const end = j.endT ?? Infinity;
  for (const g of groups) {
    const list = j.attempts.filter((a) => a.group === g).sort((a, b) => a.attempt - b.attempt);
    const kept = g === 'code' && ready ? lineage(j, list) : new Set();
    list.forEach((a, i) => {
      const last = i === list.length - 1;
      a.wasted = !ready || !(last || kept.has(a));
      a.rework = ready && !last && kept.has(a);
      if (!a.wasted && !a.rework) return;
      const until = last ? end : list[i + 1].t;
      // its own problems (a design's include the review's); else, for an answer set aside, the
      // problems right before the next try of its stage; else, in a failed job, the last problems
      const own = j.rejections.filter((r) => r.group === g && (g === 'design' ? r.t >= a.t && r.t <= until : r.attempt === a.attempt));
      const before = last ? [] : j.rejections.filter((r) => r.t >= a.t && r.t <= until).slice(-1);
      const why = new Set((own.length ? own : before).flatMap((r) => r.classes));
      if (!why.size) for (const c of classesOf('', j.final)) why.add(c);
      a.classes = [...why];
      if (!a.classes.length) a.classes = ['other'];
    });
  }
  // a review whose design is thrown away, or any call of a failed job, is spent for nothing too
  for (const a of j.attempts.filter((x) => x.group === 'review')) a.wasted = !ready;
  const sum = (list, k) => list.reduce((s, a) => s + a[k], 0);
  const wasted = j.attempts.filter((a) => a.wasted);
  const rework = j.attempts.filter((a) => a.rework);
  const first = {};
  for (const g of groups) {
    const list = j.attempts.filter((a) => a.group === g);
    if (list.length) first[g] = list.length === 1 && !j.rejections.some((r) => r.group === g);
  }
  return {
    ...j,
    seconds: sum(j.attempts, 'modelSeconds') + sum(j.attempts, 'localSeconds'),
    cost: sum(j.attempts, 'cost'),
    calls: sum(j.attempts, 'calls'),
    wastedSeconds: sum(wasted, 'modelSeconds') + sum(wasted, 'localSeconds'),
    wastedCost: sum(wasted, 'cost'),
    reworkSeconds: sum(rework, 'modelSeconds') + sum(rework, 'localSeconds'),
    reworkCost: sum(rework, 'cost'),
    firstPass: ready && !j.rejections.length,
    first,
    tries: Object.fromEntries(groups.map((g) => [g, j.attempts.filter((a) => a.group === g).length])),
  };
}

// The rules tries the final version grew from (patch.js): the last try, and back from it each
// fix's base, the nearest earlier try whose answer was applied, down to a whole module (or, for
// a change's first try, the current version). Those were sent back but not thrown away: rework.
function lineage(j, list) {
  const edits = (a) => (a.mode === 'patch' || a.mode === 'change') && !a.whole;
  const applied = (a) => a.calls > 0 && !j.rejections.some((r) => r.group === 'code' && r.attempt === a.attempt && r.classes.some((c) => c === 'edits' || c === 'provider'));
  const kept = new Set();
  let k = list.length - 1;
  if (k < 0) return kept;
  kept.add(list[k]);
  while (k > 0 && edits(list[k]) && list[k].mode === 'patch') {
    let b = k - 1;
    while (b >= 0 && !applied(list[b])) b--;
    if (b < 0) break;
    kept.add(list[b]);
    k = b;
  }
  return kept;
}

/** The lines of an events.jsonl file's text, parsed (a broken line is skipped). */
export function parseEvents(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch { /* a line cut by a crash */ }
  }
  return out;
}
