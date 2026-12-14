// Playtest panel (M1-3): the rating contract, AI raters and the import entry
// that human testers will use later.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { generate } from '../src/generator/index.js';
import { seedsFor } from '../src/evaluator/index.js';
import { runLoop } from '../src/producer/loop.js';
import { createMockProvider } from '../src/providers/mock.js';
import { readJsonl } from '../src/core/util.js';
import {
  loadQuestionnaire, playDigests, buildRaterPrompt, rateCandidate, readRatings, importRatings,
  summarizeRatings, agreement, validateRating, ratingSeeds,
} from '../src/rating/index.js';
import { makeProject } from './helpers.js';

const goodAnswer = { answers: { difficulty: 3, tension: 4, fairness: 4, agency: 3, fun: 4 }, notes: '第二局最后几秒被连撞两次。' };

test('rating seeds stay clear of dev, extension and held-out seeds', () => {
  const cfg = { seeds: { dev: 48, extension: 48, heldout: 48 } };
  const used = new Set([...seedsFor(cfg, 'dev', 7), ...seedsFor(cfg, 'dev@9', 7), ...seedsFor(cfg, 'ext@9', 7), ...seedsFor(cfg, 'heldout', 12345)]);
  const rs = ratingSeeds(12345, 30);
  assert.equal(new Set(rs).size, 30);
  assert.ok(rs.every((s) => !used.has(s) && s >= 50000000 && s < 100000000));
  assert.notDeepEqual(ratingSeeds(12345, 3, 3), ratingSeeds(12345, 3, 0), 'each rater watches different sessions');
});

test('the AI rater sees play sessions and the questionnaire, never targets, metrics or parameters', async () => {
  const project = await makeProject();
  const q = await loadQuestionnaire(project);
  const cand = await generate({ project, params: project.params });
  const digests = await playDigests({ candidate: cand, project, plays: q.plays });
  assert.equal(digests.length, q.plays.length);
  for (const d of digests) {
    assert.ok(['won', 'lost'].includes(d.status));
    // one sample per second plus the final state (rating seeds depend on the
    // project secret, so a session can be short)
    assert.equal(d.samples.length, Math.floor((d.ticks - 1) / 30) + 2);
    assert.equal(d.samples.at(-1).tick, d.ticks);
    assert.ok(['win', 'lose'].includes(d.events.at(-1).event));
  }
  const prompt = buildRaterPrompt({ questionnaire: q, digests });
  for (const x of q.questions) assert.ok(prompt.includes(x.text));
  assert.match(prompt, /第 3 局 · 熟练玩家/);
  const forbidden = ['winRate', 'loss', 'guardrail', 'pressureShare', 'invulnShare', 'timeUsedRatio', ...Object.keys(project.params)];
  for (const word of forbidden) assert.ok(!prompt.includes(word), `prompt leaks "${word}"`);
});

test('AI ratings are validated, saved and billed; a bad answer is refused but still billed', async () => {
  const project = await makeProject();
  const cand = await generate({ project, params: project.params });
  const bad = { answers: { ...goodAnswer.answers, fun: 9 }, notes: '' };
  const provider = createMockProvider({ script: [goodAnswer, bad] });
  const billed = [];
  const { records, errors } = await rateCandidate({ project, candidate: cand, provider, raters: 2, onUsage: (u) => billed.push(u) });
  assert.equal(records.length, 1);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /answers\.fun must be an integer 1\.\.5/);
  // raters run in parallel, so either one may get the bad answer
  assert.equal(billed.length, 2);
  assert.equal(billed.filter((u) => u.failed).length, 1);
  const saved = await readRatings(project);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].rater.kind, 'ai');
  assert.equal(saved[0].candidate.key, cand.key);
  assert.deepEqual(saved[0].answers, goodAnswer.answers);
});

test('human ratings come in through import: by version, all or nothing', async () => {
  const project = await makeProject();
  const q = await loadQuestionnaire(project);
  // one accepted version so "candidate.version" can be resolved
  const { summary } = await runLoop(project, { iterations: 3 });
  const [hist] = (await fs.readdir(path.join(project.root, 'history'))).filter((f) => f.endsWith('.json'));
  assert.ok(hist, `loop accepted nothing: ${summary.stopReason}`);
  const human = (tester, fun) => JSON.stringify({ candidate: { version: 1 }, rater: { kind: 'human', id: tester }, answers: { ...goodAnswer.answers, fun } });

  const bad = path.join(project.root, 'bad.jsonl');
  await fs.writeFile(bad, `${human('t1', 4)}\n${human('t2', 0)}\nnot json\n`);
  await assert.rejects(importRatings(project, bad, q), (e) => e.code === 'BAD_RATINGS' && /line 2: answers\.fun/.test(e.message) && /line 3: invalid JSON/.test(e.message));
  assert.equal((await readRatings(project)).length, 0, 'nothing written when any record is bad');

  const good = path.join(project.root, 'good.jsonl');
  await fs.writeFile(good, `${human('t1', 4)}\n${human('t2', 2)}\n`);
  const recs = await importRatings(project, good, q);
  assert.equal(recs.length, 2);
  assert.ok(recs.every((r) => r.candidate.key && r.candidate.version === 1 && r.source.kind === 'play'));
  const [row] = summarizeRatings(await readRatings(project), q);
  assert.equal(row.human.n, 2);
  assert.equal(row.human.mean.fun, 3);
  assert.equal(row.ai.n, 0);
});

test('agreement: rank correlation of AI and human means over builds rated by both', () => {
  const q = { version: 1, scale: [1, 5], questions: [{ id: 'fun', text: 'f' }], plays: [{ tier: 'weak' }] };
  const rec = (key, kind, fun) => ({ questionnaire: 1, candidate: { key }, rater: { kind, id: kind }, source: { kind: kind === 'ai' ? 'digest' : 'play' }, answers: { fun } });
  for (const r of [rec('a', 'ai', 2), rec('a', 'human', 1)]) assert.deepEqual(validateRating(r, q), []);
  const same = [rec('a', 'ai', 2), rec('a', 'human', 1), rec('b', 'ai', 3), rec('b', 'human', 3), rec('c', 'ai', 4), rec('c', 'human', 5)];
  assert.deepEqual(agreement(same, q).perQuestion.fun, { spearman: 1, meanAbsGap: 0.67 });
  const reversed = [rec('a', 'ai', 2), rec('a', 'human', 5), rec('b', 'ai', 3), rec('b', 'human', 3), rec('c', 'ai', 4), rec('c', 'human', 1)];
  assert.equal(agreement(reversed, q).perQuestion.fun.spearman, -1);
  assert.equal(agreement(same.slice(0, 4), q).perQuestion.fun.spearman, null, 'two builds are not enough');
});

test('loop --rate: the panel rates the initial and final versions, billed to the run', async () => {
  const project = await makeProject();
  const provider = createMockProvider({ script: [goodAnswer, { ...goodAnswer, answers: { ...goodAnswer.answers, fun: 2 } }], currency: 'CNY', costPerCall: 0.002 });
  const { summary, runDir } = await runLoop(project, { iterations: 3, rate: 1, raterProvider: provider });
  assert.ok(summary.accepted > 0, summary.stopReason);
  assert.equal(summary.ratings.raters, 1);
  assert.equal(summary.ratings.initial.n, 1);
  assert.equal(summary.ratings.final.n, 1);
  assert.equal(summary.ratings.delta.fun, -2);
  assert.equal(summary.cost.currency, 'CNY');
  assert.equal(summary.cost.amount, 0.004);
  const ledger = await readJsonl(path.join(project.glfDir, 'ledger.jsonl'));
  assert.deepEqual(ledger.map((e) => e.worker), ['rater', 'rater']);
  const saved = await readRatings(project);
  assert.deepEqual(saved.map((r) => r.context.role), ['initial', 'final']);
  const { buildReport } = await import('../src/report/html.js');
  const html = await fs.readFile(await buildReport(runDir), 'utf8');
  assert.match(html, /试玩评分/);
  assert.match(html, /第二局最后几秒/);
});
