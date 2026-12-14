// AI rater: a panel member that reads play digests and answers the same
// questionnaire a human tester answers. Until real testers are available
// (M3/M4), this fills the human-rating slot so the pipeline, storage and
// report are exercised; the records say rater.kind = "ai" so they are never
// mistaken for people.
//
// Independence: the rater gets the questionnaire's game description and the
// digests only — no brief targets, metrics, guardrails or parameters — so it
// is a second opinion, not an echo of the evaluator.
import { newId } from '../core/util.js';
import { formatDigest } from './digest.js';
import { validateRating } from './records.js';

const SYSTEM = [
  'You are one member of a playtest panel for a small game.',
  'You cannot play yourself: you read second-by-second records of play sessions by the players described, then answer a fixed questionnaire about how the game felt for them.',
  'Judge only from what happened in the sessions and the game description. Rate as those players would feel, not as a designer optimising numbers.',
  'Use the whole scale; the middle value means neither one end nor the other. Answer every question with an integer on the scale.',
  'For notes, write one or two sentences in the questionnaire\'s language about the most boring or most unfair moment you saw.',
].join(' ');

function schemaFor(q) {
  const ids = q.questions.map((x) => x.id);
  return {
    type: 'object',
    properties: {
      answers: {
        type: 'object',
        properties: Object.fromEntries(ids.map((id) => [id, { type: 'integer' }])),
        required: ids,
        additionalProperties: false,
      },
      notes: { type: 'string' },
    },
    required: ['answers', 'notes'],
    additionalProperties: false,
  };
}

export function buildRaterPrompt({ questionnaire: q, digests }) {
  const [lo, hi] = q.scale;
  const questions = q.questions.map((x) => `- ${x.id}：${x.text}（${lo} = ${x.low || '最低'}，${hi} = ${x.high || '最高'}）`).join('\n');
  return [
    `## 游戏说明\n${q.context || ''}`,
    `## 试玩记录\n${digests.map((d, i) => formatDigest(d, i, q.labels)).join('\n\n')}`,
    `## 问卷（每题 ${lo}..${hi} 的整数）\n${questions}\n- notes：${q.notes || '一两句话的补充'}`,
    'Answer the questionnaire.',
  ].join('\n\n');
}

export async function rateWithAi({ provider, questionnaire: q, candidate, digests, raterIndex = 0, context }) {
  const prompt = buildRaterPrompt({ questionnaire: q, digests });
  const res = await provider.json({ system: SYSTEM, prompt, schema: schemaFor(q), label: 'rater' });
  const record = {
    id: newId('rating'),
    createdAt: new Date().toISOString(),
    questionnaire: q.version,
    candidate: { id: candidate.id, key: candidate.key },
    rater: { kind: 'ai', id: `${provider.name}:${res.model}#${raterIndex}`, model: res.model },
    source: { kind: 'digest', plays: digests.map((d) => ({ tier: d.tier, seed: d.seed })) },
    answers: res.data.answers,
    notes: res.data.notes,
    ...(context && { context }),
    usage: res.usage,
  };
  const problems = validateRating(record, q);
  if (problems.length) {
    const err = new Error(`AI rater answer rejected: ${problems.join('; ')}`);
    err.usage = res.usage;
    throw err;
  }
  return record;
}
