// The bench (docs/13): judging a change's condition, and running a set of cases.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { judge, at, runBench } from '../src/bench/run.js';
import { tempDir } from './tmp.js';

test('a change\'s condition is judged on the check summary, against a number or the version before', () => {
  const prev = { density: { medianM: 90 }, foes: { types: ['brute'] }, movement: { swim: false } };
  const now = { density: { medianM: 60 }, foes: { types: ['brute', 'archer'] }, movement: { swim: true }, straight: { goal: { distM: 420 } } };
  assert.equal(at(now, 'straight.goal.distM'), 420);
  assert.deepEqual(judge({ path: 'density.medianM', op: '<', value: 'prev' }, now, prev), { pass: true, got: 60, want: 90 });
  assert.equal(judge({ path: 'foes.types', op: 'includes', value: 'archer' }, now, prev).pass, true);
  assert.equal(judge({ path: 'foes.types', op: 'includes', value: 'archer' }, prev, null).pass, false);
  assert.equal(judge({ path: 'movement.swim', op: '==', value: true }, now, prev).pass, true);
  assert.equal(judge({ path: 'straight.goal.distM', op: '>=', value: 400 }, now, prev).pass, true);
  // no goal at all does not meet "the goal at least 400 m away"
  assert.deepEqual(judge({ path: 'straight.goal.distM', op: '>=', value: 400 }, prev, null), { pass: false, got: null, want: 400 });
});

test('the bench set is well formed: unique ids, every condition names an op the judge knows', () => {
  const set = JSON.parse(readFileSync(path.join(import.meta.dirname, '..', 'bench', 'set.json'), 'utf8'));
  const ids = set.cases.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const c of set.cases) {
    assert.ok(c.text && c.text.length <= 500, c.id);
    for (const ch of c.then || []) {
      assert.ok(ch.text, c.id);
      if (ch.accept) assert.doesNotThrow(() => judge(ch.accept, {}, {}), `${c.id}: ${ch.accept.op}`);
    }
  }
});

test('a bench run wishes each case in its own home and changes it with its sentences', async () => {
  const home = await tempDir('glf-bench-');
  const homes = [];
  // a stand-in wish service: a change raises the places by 2 unless its sentence says "坏"
  const makeService = (h) => {
    homes.push(path.basename(h));
    let w;
    return {
      async create(text) { w = { id: `w-${path.basename(h)}`, text, current: 1, versions: [{ v: 1, title: 'T', seconds: 1, cost: 0.1, attempts: 1, check: { world: { places: 10 } } }] }; return w; },
      async revise(id, text) {
        if (text.includes('坏')) return w;
        const prev = w.versions.at(-1);
        w.versions.push({ v: prev.v + 1, title: 'T', seconds: 1, cost: 0.1, attempts: 2, check: { world: { places: prev.check.world.places + 2 } } });
        w.current = prev.v + 1;
        return w;
      },
      async wait() { return w; },
    };
  };
  const set = { version: 1, cases: [
    { id: 'a', text: '一', then: [{ text: '多些地方', accept: { path: 'world.places', op: '>', value: 'prev' } }, { text: '改坏', accept: { path: 'world.places', op: '>=', value: 11 } }] },
    { id: 'b', text: '二' },
    { id: 'c', text: '三' },
  ] };
  const run = await runBench({ set, home, makeService, jobs: 2, only: ['a', 'b'] });
  assert.deepEqual(homes.sort(), ['a', 'b']);
  const a = run.cases.find((c) => c.id === 'a');
  assert.equal(a.steps.length, 3);
  assert.deepEqual(a.steps[1].accept, { pass: true, got: 12, want: 10 });
  assert.equal(a.steps[2].ok, false);
  assert.equal(a.steps[2].accept, null);
  assert.ok(a.steps[2].before.pass, 'the version before already met the condition');
  assert.ok(run.endedAt);
  assert.deepEqual(JSON.parse(readFileSync(path.join(home, 'run.json'), 'utf8')).cases.length, 2);
});

// ---------- jobs, classes, scorecard
import { readJobs } from '../src/bench/jobs.js';
import { classify, classesOf } from '../src/bench/classify.js';
import { scorecard, formatScorecard, compareScorecards } from '../src/bench/score.js';

const T0 = Date.parse('2026-12-10T09:00:00Z');
const ev = (s, e) => ({ t: new Date(T0 + s * 1000).toISOString(), ...e });
const use = (s, stage, attempt, seconds, cost) => ev(s, { type: 'usage', stage, attempt, ok: true, seconds, cost, currency: 'CNY' });

test('problems fall into the classes docs/13 ranks', () => {
  assert.equal(classify('play', 'selftests: sow: grain 3, plots 0'), 'selftest');
  assert.equal(classify('play', 'wanderer: places on the way: found 3 place(s)'), 'layout');
  assert.equal(classify('world', 'site heart: 0 of 1 placed (no room on flat, dry ground)'), 'layout');
  assert.equal(classify('design', 'inhabitant lavaray: drops name unknown gear rayhide (gear ids)'), 'xref');
  assert.equal(classify('design', 'verb pour: input must start with the button it uses'), 'xref');
  assert.equal(classify('world', 'these ids name both a site and a hand-placed object: heart'), 'xref');
  assert.equal(classify('play', 'contract: observe during play: journal must be [{ id, title, text }]'), 'xref');
  assert.equal(classify('play', 'fight: a fair fight: one on one'), 'fight');
  assert.equal(classify('design', 'at least one fighting inhabitant is people or machines'), 'fight');
  assert.equal(classify('play', 'no death loop: a player standing still lost health 46 times'), 'behavior');
  assert.equal(classify('code', 'these params are set (in self-tests or moments) but the rules never read them'), 'behavior');
  assert.equal(classify('browser', 'browser: the same inputs give a different state than in Node (non-determinism)'), 'contract');
  assert.equal(classify('code', 'model: DeepSeek output hit max_tokens (128000)'), 'provider');
  assert.equal(classify('review', 'A review found this design is not yet this wish\'s own living world.'), 'novelty');
  assert.equal(classify('design', 'have 3 to 6 verbs (now 2)'), 'content');
  assert.equal(classify('play', 'something nobody has seen'), 'other');
  assert.deepEqual(classesOf('play', ['wanderer: x', 'selftests: y', 'selftests: z']), ['selftest', 'layout']);
});

test('a job\'s attempts: what was wasted and why, the first passes, the time and money', () => {
  const events = [
    ev(0, { type: 'wish', kind: 'create', text: '火山' }),
    ev(1, { type: 'stage', stage: 'design', attempt: 1 }), use(60, 'design', 1, 59, 0.2),
    ev(60, { type: 'problems', stage: 'design', attempt: 1, problems: ['verb net: input must start with the button it uses'] }),
    ev(61, { type: 'stage', stage: 'design', attempt: 2 }), use(90, 'design', 2, 29, 0.1),
    ev(91, { type: 'stage', stage: 'review', attempt: 1 }), use(110, 'review', 1, 19, 0.05),
    ev(111, { type: 'stage', stage: 'world', attempt: 1 }), use(170, 'world', 1, 59, 0.2),
    ev(171, { type: 'stage', stage: 'code', attempt: 1 }), use(400, 'code', 1, 229, 0.4),
    ev(400, { type: 'stage', stage: 'build', attempt: 1 }), ev(401, { type: 'stage', stage: 'play', attempt: 1 }),
    ev(421, { type: 'problems', stage: 'play', attempt: 1, problems: ['selftests: sow: grain 3'] }),
    ev(422, { type: 'stage', stage: 'code', attempt: 2 }), use(600, 'code', 2, 178, 0.3),
    ev(600, { type: 'stage', stage: 'build', attempt: 2 }), ev(601, { type: 'stage', stage: 'play', attempt: 2 }),
    // the rules deliver, the world does not: the world is rebuilt and the same rules pass
    ev(620, { type: 'problems', stage: 'play', attempt: 2, problems: ['wanderer: places on the way: found 3'] }),
    ev(621, { type: 'stage', stage: 'world', attempt: 2 }), use(680, 'world', 2, 59, 0.2),
    ev(680, { type: 'stage', stage: 'build', attempt: 2 }), ev(681, { type: 'stage', stage: 'play', attempt: 2 }),
    ev(701, { type: 'stage', stage: 'browser', attempt: 2 }), ev(705, { type: 'ready', kind: 'create', v: 1, title: '熔潮' }),
    ev(800, { type: 'wish', kind: 'revise', text: '挪远' }),
    ev(801, { type: 'stage', stage: 'design', attempt: 1 }), use(840, 'design', 1, 39, 0.1),
    ev(841, { type: 'stage', stage: 'code', attempt: 1 }), use(1000, 'code', 1, 159, 0.3),
    ev(1000, { type: 'stage', stage: 'build', attempt: 1 }), ev(1001, { type: 'stage', stage: 'play', attempt: 1 }),
    ev(1020, { type: 'problems', stage: 'play', attempt: 1, problems: ['fight: a fair fight'] }),
    ev(1021, { type: 'failed', kind: 'revise', problems: ['fight: a fair fight'] }),
    ev(1100, { type: 'wish', kind: 'revise', text: '停' }),
    ev(1101, { type: 'stage', stage: 'design', attempt: 1 }),
    ev(1102, { type: 'failed', kind: 'revise', problems: ['interrupted: the process running this job stopped'] }),
  ];
  const [made, changed, stopped] = readJobs(events, { wish: 'w1' });
  assert.equal(made.outcome, 'ready');
  assert.equal(made.firstPass, false);
  assert.deepEqual(made.tries, { design: 2, world: 2, code: 2 });
  assert.deepEqual(made.first, { design: false, world: false, code: false });
  const a = (g, n) => made.attempts.find((x) => x.group === g && x.attempt === n);
  assert.deepEqual(a('design', 1).classes, ['xref']);
  assert.equal(a('design', 2).wasted, false);
  assert.deepEqual(a('code', 1).classes, ['selftest']);
  assert.equal(a('code', 2).wasted, false, 'the rules that passed after the world was rebuilt are kept');
  assert.deepEqual(a('world', 1).classes, ['layout'], 'the first world is thrown away for the play check that rebuilt it');
  assert.equal(a('code', 1).localSeconds, 21);
  assert.equal(Math.round(made.cost * 100) / 100, 1.45);
  assert.equal(Math.round(made.wastedCost * 100) / 100, 0.8);
  assert.equal(changed.outcome, 'failed');
  assert.equal(changed.first.design, true);
  assert.equal(changed.attempts.every((x) => x.wasted), true);
  assert.equal(stopped.outcome, 'interrupted');

  const card = scorecard([made, changed, stopped]);
  assert.equal(card.jobs, 2);
  assert.equal(card.excluded.interrupted, 1);
  assert.equal(card.ready, 1);
  assert.deepEqual(card.stages.design, { jobs: 2, first: 1, avgTries: 1.5 });
  assert.equal(card.stages.world.jobs, 1, 'a change that keeps the world has no world stage');
  assert.deepEqual(card.classes.map((c) => c.id).sort(), ['fight', 'layout', 'selftest', 'xref']);
  assert.equal(card.wasteShareCost, Math.round((1.2 / 1.85) * 100) / 100);
  assert.match(formatScorecard(card), /做成 +1\/2/);
  const better = { ...card, firstPass: 1, classes: card.classes.filter((c) => c.id !== 'selftest') };
  const cmp = compareScorecards(card, better);
  assert.match(cmp, /一次过率 %.*0 → 50 +好了/);
  assert.match(cmp, /自测.*1 → 0 +好了/);
});
