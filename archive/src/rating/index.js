// Playtest panel: rate a build with AI raters now, human testers later
// (same questionnaire, same records). See docs/contracts.md §9.
import { log } from '../core/log.js';
import { round } from '../core/util.js';
import { playDigests } from './digest.js';
import { rateWithAi } from './ai-rater.js';
import { loadQuestionnaire, appendRatings, summarizeRatings } from './records.js';

export { loadQuestionnaire, readRatings, importRatings, summarizeRatings, agreement, validateRating, ratingsFile } from './records.js';
export { playDigests, formatDigest, ratingSeeds } from './digest.js';
export { buildRaterPrompt } from './ai-rater.js';

// `raters` independent AI raters, run in parallel, each watching its own
// sessions (different seeds). Usage of every call, failed ones included, goes
// to onUsage. A failed rater is logged and skipped; the others still count.
export async function rateCandidate({ project, candidate, provider, raters = 1, questionnaire, onUsage, context }) {
  const q = questionnaire || (await loadQuestionnaire(project));
  const one = async (j) => {
    const digests = await playDigests({ candidate, project, plays: q.plays, offset: j * q.plays.length });
    try {
      return { rec: await rateWithAi({ provider, questionnaire: q, candidate, digests, raterIndex: j, context }) };
    } catch (e) {
      return { err: e };
    }
  };
  const results = await Promise.all(Array.from({ length: raters }, (_, j) => one(j)));
  const records = [];
  const errors = [];
  let fatal = null;
  for (const [j, { rec, err }] of results.entries()) {
    if (rec) {
      if (onUsage) await onUsage(rec.usage, provider.model);
      records.push(rec);
      continue;
    }
    if (err.usage && onUsage) await onUsage({ ...err.usage, failed: true }, provider.model);
    if (err.fatal) fatal = fatal || err;
    errors.push(err.message);
    log.warn(`[glf] AI rater ${j} failed: ${err.message}`);
  }
  await appendRatings(project, records);
  if (fatal) throw fatal;
  return { records, errors, questionnaire: q };
}

// Compact view for a run summary: mean answers of a set of records.
export function panelView(records, q) {
  if (!records.length) return { n: 0, mean: null };
  const [row] = summarizeRatings(records, q);
  return { n: records.length, mean: row.ai.n ? row.ai.mean : row.human.mean };
}

export function panelDelta(a, b, q) {
  if (!a?.mean || !b?.mean) return null;
  return Object.fromEntries(q.questions.map((x) => [x.id, round(b.mean[x.id] - a.mean[x.id], 2)]));
}
