// Ratings: the playtest panel's answers to the questionnaire (rating.json).
// Human testers and AI raters write the same record; see docs/contracts.md §9.
// Ratings are recorded and reported next to the evaluator's numbers; they do
// not feed the judge (M1). Stored append-only in .glf/ratings.jsonl.
import path from 'node:path';
import { promises as fs, existsSync } from 'node:fs';
import { appendJsonl, readJson, readJsonl, newId, round, GlfError } from '../core/util.js';

const ID = /^[a-z][a-zA-Z0-9_]*$/;

export function ratingsFile(project) {
  return path.join(project.glfDir, 'ratings.jsonl');
}

export function checkQuestionnaire(q) {
  const problems = [];
  if (!Number.isInteger(q.version)) problems.push('version must be an integer');
  if (!Array.isArray(q.scale) || q.scale.length !== 2 || !q.scale.every(Number.isInteger) || q.scale[0] >= q.scale[1]) {
    problems.push('scale must be [low, high] integers with low < high');
  }
  if (!Array.isArray(q.questions) || !q.questions.length) problems.push('questions must be a non-empty list');
  const ids = new Set();
  for (const x of q.questions || []) {
    if (!ID.test(x.id || '')) problems.push(`question id "${x.id}" must match ${ID}`);
    if (ids.has(x.id)) problems.push(`duplicate question id ${x.id}`);
    ids.add(x.id);
    if (!x.text) problems.push(`question ${x.id} has no text`);
  }
  if (!Array.isArray(q.plays) || !q.plays.length || !q.plays.every((p) => typeof p.tier === 'string')) {
    problems.push('plays must list the sessions a rater sees: [{ tier, who }]');
  }
  return problems;
}

export async function loadQuestionnaire(project) {
  const file = path.join(project.root, 'rating.json');
  if (!existsSync(file)) {
    throw new GlfError('NO_QUESTIONNAIRE', `${file} not found: copy rating.json from the project's template (templates/<name>/rating.json) and adapt it`);
  }
  const q = await readJson(file);
  const problems = checkQuestionnaire(q);
  if (problems.length) throw new GlfError('BAD_QUESTIONNAIRE', `rating.json: ${problems.join('; ')}`);
  return q;
}

// Problems with one record; empty means valid.
export function validateRating(rec, q) {
  const problems = [];
  if (!rec || typeof rec !== 'object') return ['not an object'];
  if (rec.questionnaire !== q.version) problems.push(`questionnaire must be ${q.version} (got ${rec.questionnaire})`);
  if (!rec.candidate || typeof rec.candidate.key !== 'string' || !rec.candidate.key) problems.push('candidate.key missing');
  if (!rec.rater || !['ai', 'human'].includes(rec.rater.kind)) problems.push('rater.kind must be "ai" or "human"');
  if (!rec.rater || typeof rec.rater.id !== 'string' || !rec.rater.id) problems.push('rater.id missing');
  if (!rec.source || !['digest', 'play'].includes(rec.source.kind)) problems.push('source.kind must be "digest" or "play"');
  const [lo, hi] = q.scale;
  const answers = rec.answers || {};
  for (const x of q.questions) {
    const v = answers[x.id];
    if (!Number.isInteger(v) || v < lo || v > hi) problems.push(`answers.${x.id} must be an integer ${lo}..${hi} (got ${JSON.stringify(v)})`);
  }
  for (const k of Object.keys(answers)) if (!q.questions.some((x) => x.id === k)) problems.push(`answers.${k}: not in the questionnaire`);
  if (rec.notes !== undefined && (typeof rec.notes !== 'string' || rec.notes.length > 2000)) problems.push('notes must be a string of at most 2000 characters');
  return problems;
}

export async function appendRatings(project, records) {
  for (const r of records) await appendJsonl(ratingsFile(project), r);
}

export async function readRatings(project) {
  return existsSync(ratingsFile(project)) ? readJsonl(ratingsFile(project)) : [];
}

// Map "candidate.version: N" to the accepted version's build key (history/).
async function versionIndex(project) {
  const dir = path.join(project.root, 'history');
  const out = new Map();
  if (!existsSync(dir)) return out;
  for (const f of (await fs.readdir(dir)).filter((x) => x.endsWith('.json'))) {
    const h = await readJson(path.join(dir, f));
    out.set(h.version, { id: h.candidate, key: h.key, version: h.version });
  }
  return out;
}

// The entry point for ratings collected outside glf (a form, a spreadsheet,
// a future web page): JSONL, or a JSON array, of records. A record may name
// the build by `candidate.version` (glf/vN) instead of its key. All or
// nothing: one invalid record and nothing is written.
export async function importRatings(project, file, q) {
  const text = await fs.readFile(file, 'utf8');
  const trimmed = text.trim();
  let items;
  if (trimmed.startsWith('[')) items = JSON.parse(trimmed).map((r, i) => ({ r, where: `item ${i + 1}` }));
  else {
    items = trimmed.split('\n').map((line, i) => ({ line: line.trim(), where: `line ${i + 1}` })).filter((x) => x.line)
      .map(({ line, where }) => {
        try { return { r: JSON.parse(line), where }; } catch (e) { return { r: null, where, parseError: e.message }; }
      });
  }
  const versions = await versionIndex(project);
  const errors = [];
  const records = [];
  for (const { r, where, parseError } of items) {
    if (parseError) { errors.push(`${where}: invalid JSON (${parseError})`); continue; }
    const rec = { id: newId('rating'), createdAt: new Date().toISOString(), questionnaire: q.version, source: { kind: 'play' }, ...r };
    if (rec.candidate && !rec.candidate.key && rec.candidate.version !== undefined) {
      const v = versions.get(Number(rec.candidate.version));
      if (v) rec.candidate = { ...v, ...rec.candidate, key: v.key, id: rec.candidate.id || v.id };
      else { errors.push(`${where}: no accepted version ${rec.candidate.version} in history/`); continue; }
    }
    const problems = validateRating(rec, q);
    if (problems.length) errors.push(`${where}: ${problems.join('; ')}`);
    else records.push(rec);
  }
  if (errors.length) throw new GlfError('BAD_RATINGS', `nothing imported, fix these first:\n  ${errors.join('\n  ')}`);
  await appendRatings(project, records);
  return records;
}

function means(records, q) {
  const out = {};
  for (const x of q.questions) {
    const vals = records.map((r) => r.answers[x.id]);
    out[x.id] = vals.length ? round(vals.reduce((a, b) => a + b, 0) / vals.length, 2) : null;
  }
  return out;
}

// Mean answers per build and per rater kind (only records of this questionnaire version).
// versionsOf: Map build key -> accepted version numbers (from history/), so
// ratings given before a build became a version are still shown under it
export function summarizeRatings(ratings, q, { keys, versionsOf } = {}) {
  const rows = new Map();
  for (const r of ratings) {
    if (r.questionnaire !== q.version) continue;
    if (keys && !keys.includes(r.candidate.key)) continue;
    if (!rows.has(r.candidate.key)) rows.set(r.candidate.key, { key: r.candidate.key, ids: new Set(), versions: new Set(), ai: [], human: [] });
    const row = rows.get(r.candidate.key);
    row.ids.add(r.candidate.id);
    if (r.candidate.version !== undefined) row.versions.add(r.candidate.version);
    for (const v of versionsOf?.get(r.candidate.key) || []) row.versions.add(v);
    row[r.rater.kind].push(r);
  }
  return [...rows.values()].map((row) => ({
    key: row.key,
    ids: [...row.ids].filter(Boolean),
    versions: [...row.versions].sort((a, b) => a - b),
    ai: { n: row.ai.length, mean: row.ai.length ? means(row.ai, q) : null },
    human: { n: row.human.length, mean: row.human.length ? means(row.human, q) : null },
  }));
}

function ranks(xs) {
  const order = xs.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const r = new Array(xs.length);
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
    for (let k = i; k <= j; k++) r[order[k][1]] = (i + j) / 2 + 1; // ties share the mean rank
    i = j + 1;
  }
  return r;
}

function pearson(a, b) {
  const n = a.length;
  const ma = a.reduce((x, y) => x + y, 0) / n;
  const mb = b.reduce((x, y) => x + y, 0) / n;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
  return da && db ? num / Math.sqrt(da * db) : null;
}

// How well the AI panel agrees with human testers, over builds rated by both:
// Spearman rank correlation of the per-build means, and the mean absolute gap.
// Needs at least `minBuilds` builds rated by both, otherwise null per question.
export function agreement(ratings, q, { minBuilds = 3 } = {}) {
  const both = summarizeRatings(ratings, q).filter((row) => row.ai.n && row.human.n);
  const perQuestion = {};
  for (const x of q.questions) {
    const ai = both.map((row) => row.ai.mean[x.id]);
    const hu = both.map((row) => row.human.mean[x.id]);
    const gap = both.length ? round(ai.reduce((s, v, i) => s + Math.abs(v - hu[i]), 0) / both.length, 2) : null;
    const rho = both.length >= minBuilds ? pearson(ranks(ai), ranks(hu)) : null;
    perQuestion[x.id] = { spearman: rho === null ? null : round(rho, 3), meanAbsGap: gap };
  }
  return { builds: both.length, minBuilds, perQuestion };
}
