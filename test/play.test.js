// The human side: plain-language labels, `glf play` (any accepted version, with
// the rating panel injected into the game page) and `glf status`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate } from '../src/generator/index.js';
import { buildAt } from '../src/producer/edits.js';
import { serveDir } from '../src/core/server.js';
import { playRoutes, PANEL_TAG } from '../src/rating/play-panel.js';
import { loadQuestionnaire, readRatings } from '../src/rating/index.js';
import { goalLabels, metricLabel, verdictText, changesText, stopText, padW, band } from '../src/core/labels.js';
import { makeProject } from './helpers.js';

const GLF = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'glf.js');

test('labels: goals from brief.md, metric and parameter names, verdicts in plain words', () => {
  const goals = goalLabels('# x\n\n## 体验目标\n\n1. **熟练玩家几乎总能得手**：说明\n2. 普通玩家：常输\n\n## 别的\n3. **不算**');
  assert.deepEqual(goals, { 1: '熟练玩家几乎总能得手', 2: '普通玩家' });
  assert.equal(metricLabel('weak.winRate'), '普通玩家胜率');
  assert.equal(metricLabel('stability.crashes'), '崩溃局数');
  assert.equal(metricLabel('reference.chaseStartsMean', { label: '自定义' }), '自定义');
  assert.equal(metricLabel('mystery.metric'), 'mystery.metric');
  assert.equal(band({ min: 0.2, max: 0.5 }), '0.2~0.5');
  assert.equal(changesText({ player_hp: 4 }, { params: { player_hp: { label: '生命值' } } }), '生命值 → 4');
  assert.equal(changesText({}), '（无改动）');
  assert.equal(stopText('all targets met at iteration 4'), '全部目标达成');
  assert.equal(stopText('something new'), 'something new');
  assert.equal(padW('中文', 6).length, 4, 'CJK counts double');

  const evalConfig = { judge: { confidence: 0.95, minImprovement: 0.01, extension: { confidence: 0.97 } }, guardrails: [{ metric: 'reference.chaseStartsMean', label: '熟练玩家被追次数' }] };
  assert.equal(verdictText({ lossBefore: 2, lossAfter: 1.5, version: 3, decision: { accept: true, pImprove: 0.99, improvement: 0.5, stage: 1 } }, { evalConfig }), '接受：差距 2 → 1.5，有 99% 的把握更好，成为 v3');
  assert.match(verdictText({ lossBefore: 2, lossAfter: 1.9, decision: { accept: false, pImprove: 0.96, improvement: 0.1, stage: 2 } }, { evalConfig }), /把握不够（加测到两倍局数后）（96%，要 97%）/);
  assert.match(verdictText({ lossBefore: 2, lossAfter: 2.2, decision: { accept: false, pImprove: 0.1, improvement: -0.2 } }, { evalConfig }), /^拒绝：没有变好/);
  // better on the dev seeds, not on the pooled seeds: say both, not just "not better" next to a smaller gap
  assert.equal(verdictText({ lossBefore: 0.374, lossAfter: 0.262, decision: { accept: false, pImprove: 0.4, improvement: -0.012, seedCount: 192 } }, { evalConfig: { ...evalConfig, seeds: { dev: 48 } } }),
    '拒绝：开发种子上差距 0.374 → 0.262，但加测到 192 个种子后没有变好（合并后差距反而多了 0.012）');
  assert.match(verdictText({ lossBefore: 2, lossAfter: 1, guardrailsBroken: [{ metric: 'reference.chaseStartsMean', value: 0.2 }], decision: { accept: false, guardrailFailures: ['reference.chaseStartsMean'] } }, { evalConfig }), /越过体验底线，熟练玩家被追次数 0.2/);
  assert.match(verdictText({ error: 'bad json' }), /没有候选/);
});

test('play: the server injects the panel into the page and records a human rating', { timeout: 60000 }, async () => {
  const project = await makeProject();
  const q = await loadQuestionnaire(project);
  const cand = await generate({ project, params: project.params });
  const server = await serveDir(cand.dir, { port: 0, inject: PANEL_TAG, routes: playRoutes({ project, candidate: cand, version: 'glf/v0', questionnaire: q }) });
  try {
    const page = await (await fetch(server.url)).text();
    assert.ok(page.includes(PANEL_TAG), 'panel tag injected into index.html');
    assert.equal((await fs.readFile(path.join(cand.dir, 'index.html'), 'utf8')).includes(PANEL_TAG), false, 'the build itself is untouched');
    assert.match(await (await fetch(new URL('/__glf/panel.js', server.url))).text(), /__game/);
    const form = await (await fetch(new URL('/__glf/questionnaire', server.url))).json();
    assert.equal(form.rated, 0);
    assert.equal(form.questions.length, q.questions.length);
    assert.ok(form.questions.every((x) => x.short), 'each question has a short name');

    const post = (body, headers = {}) => fetch(new URL('/__glf/rate', server.url), { method: 'POST', headers: { 'content-type': 'application/json', origin: server.url.replace(/\/$/, ''), ...headers }, body: JSON.stringify(body) });
    const answers = Object.fromEntries(q.questions.map((x) => [x.id, 3]));
    const bad = await post({ answers: { ...answers, [q.questions[0].id]: 9 } });
    assert.equal(bad.status, 400);
    assert.ok((await bad.json()).problems.length);
    assert.equal((await post({ answers }, { origin: 'http://evil.example' })).status, 403, 'other sites cannot post ratings');

    const ok = await post({ answers, notes: ' 最后几秒太挤 ', rater: '小林', play: { result: 'lost', seconds: 41.6 } });
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { ok: true, rated: 1 });
    const [r] = await readRatings(project);
    assert.equal(r.rater.kind, 'human');
    assert.equal(r.rater.id, '小林');
    assert.equal(r.source.kind, 'play');
    assert.deepEqual(r.source.plays, [{ result: 'lost', seconds: 42 }]);
    assert.equal(r.candidate.key, cand.key);
    assert.equal(r.candidate.version, 0);
    assert.equal(r.notes, '最后几秒太挤');
    assert.equal((await (await fetch(new URL('/__glf/questionnaire', server.url))).json()).rated, 1);
    const summary = execFileSync(process.execPath, [GLF, 'rate', 'summary', '--project', project.root], { encoding: 'utf8' });
    assert.match(summary, /v0 +真人 1 份/);
    assert.match(summary, /v0 真人 小林，输了 42 秒：最后几秒太挤/);
  } finally {
    await server.close();
  }
});

test('play: buildAt rebuilds an accepted version byte for byte, and refuses anything else', async () => {
  const project = await makeProject();
  const now = await generate({ project, params: project.params });
  const { cand } = await buildAt(project, 'glf/v0');
  assert.equal(cand.key, now.key, 'glf/v0 is the template as initialised');
  await assert.rejects(buildAt(project, 'glf/v9'), (e) => e.code === 'NO_SUCH_VERSION');
  await assert.rejects(buildAt(project, 'main~1; rm -rf /'), (e) => e.code === 'BAD_REF');
});

test('status: one screen with version, loop, ratings and where the targets stand', { timeout: 60000 }, async () => {
  const project = await makeProject();
  const out = execFileSync(process.execPath, [GLF, 'status', '--project', project.root], { encoding: 'utf8' });
  assert.match(out, /glf\/v0/);
  assert.match(out, /体验目标/);
  assert.match(out, /差距/);
});

test('verdict text names the seed count of a deeper look and a futility stop', () => {
  const evalConfig = { seeds: { dev: 48 }, judge: { minImprovement: 0.02, looks: [{ seeds: 48, futility: 0.2 }, { seeds: 192, confidence: 0.975 }] }, guardrails: [] };
  assert.match(verdictText({ lossBefore: 2, lossAfter: 1.5, decision: { accept: true, pImprove: 0.99, improvement: 0.5, stage: 2, seedCount: 192, confidence: 0.975, stopped: 'accepted' } }, { evalConfig }), /^接受（加测到 192 个种子后）：差距 2 → 1.5/);
  assert.match(verdictText({ lossBefore: 2, lossAfter: 2.1, decision: { accept: false, pImprove: 0.05, improvement: 0.05, stage: 1, seedCount: 48, confidence: 0.975, stopped: 'futility' } }, { evalConfig }), /^拒绝：看起来不会更好，先停（5% 把握更好，接受要 98%）/);
  assert.match(verdictText({ lossBefore: 2, lossAfter: 1.9, decision: { accept: false, pImprove: 0.9, improvement: 0.1, stage: 3, seeds: 480, confidence: 0.97, stopped: 'final' } }, { evalConfig }), /把握不够（加测到 480 个种子后）（90%，要 97%）/);
});
