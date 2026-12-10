// A change judging itself (src/core/expect.js): the design says which measured
// numbers the change moves; the job judges them against the current version.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judge, normalizeExpect, unmetExpectations, againstNow } from '../src/core/expect.js';
import { EXPECT_MENU } from '../src/families/openworld/measure.js';
import { normalizeDesign } from '../src/families/openworld/normalize.js';
import { designPrompt } from '../src/families/openworld/prompts.js';
import { runAdventureJob } from '../src/families/adventure3d/job.js';
import * as adv from '../src/families/adventure3d/index.js';
import { createMockProvider } from '../src/providers/mock.js';
import { tempDirSync } from './tmp.js';

test('expectations: kept to the measures, numbers from strings; judged against the version before', () => {
  const { expect, fixes } = normalizeExpect([
    { path: 'movement.climb', op: '>', value: 'prev', says: '爬得更高' },
    { path: 'gear.weapons', op: '>=', value: '4' },
    { path: 'fun.level', op: '>', value: 3 },
    { path: 'foes.types', op: 'contains', value: 'archer' },
    { path: 'movement.swim', op: '==', value: 'true' },
  ], EXPECT_MENU);
  assert.deepEqual(expect.map((e) => [e.path, e.op, e.value]), [['movement.climb', '>', 'prev'], ['gear.weapons', '>=', 4], ['movement.swim', '==', true]]);
  assert.equal(fixes.length, 2);
  const prev = { movement: { climb: 6.5, swim: false }, gear: { weapons: 3 } };
  const now = { movement: { climb: 6.5, swim: true }, gear: { weapons: 4 } };
  const unmet = unmetExpectations(expect, now, prev);
  assert.equal(unmet.length, 1);
  assert.equal(unmet[0].line, 'the change did not take (爬得更高): movement.climb is 6.5; it must be > 6.5 (the current version\'s)');
  // what was not measured cannot be judged: no line
  assert.deepEqual(unmetExpectations([{ path: 'movement.climb', op: '>', value: 'prev' }], now, null), []);
  assert.deepEqual(judge({ path: 'foes.types', op: 'includes', value: 'archer' }, { foes: { types: ['brute', 'archer'] } }), { pass: true, got: ['brute', 'archer'], want: 'archer' });
});

test('a change\'s design is asked what it moves, from the menu; the repairs keep only measures', async () => {
  const ow = await import('../src/families/openworld/index.js');
  const ex = await ow.exampleAnswer();
  const prompt = designPrompt({ wish: '跑快点', history: ['a'], current: { design: ex.design } });
  assert.match(prompt, /"expect" says which measured numbers this wish must move/);
  for (const k of Object.keys(EXPECT_MENU)) assert.ok(prompt.includes(`  - ${k}: `), k);
  const n = normalizeDesign({ ...structuredClone(ex.design), revise: { world: false, expect: [{ path: 'movement.speed', op: '>', value: 'prev', says: '跑快点' }, { path: 'nope', op: '>', value: 1 }] } });
  assert.deepEqual(n.revise.expect, [{ path: 'movement.speed', op: '>', value: 'prev', says: '跑快点' }]);
});

async function changeJob(currentCheck, attempts = 3) {
  const ex = await adv.exampleAnswer();
  const dir = tempDirSync('job-expect');
  await adv.initGameProject(dir, '测试');
  const current = { title: ex.design.title, design: ex.design, world: ex.world, logic_js: ex.logic_js, params: ex.params, params_schema: ex.params_schema, check: currentCheck };
  const prompts = [];
  const provider = createMockProvider({
    script: (req) => {
      if (req.label === 'design') return { ...structuredClone(ex.design), revise: { world: false, expect: [{ path: 'movement.climb', op: '>', value: 'prev', says: '爬得更高' }] } };
      if (req.label === 'world') return { world: ex.world };
      prompts.push(req.prompt);
      return { edits: [{ find: 'export function hashState(', replace: `// try ${prompts.length}\nexport function hashState(` }] };
    },
  });
  provider.answersWithExample = true;
  const events = [];
  const r = await runAdventureJob({ provider, projectDir: dir, text: '爬得更高', history: ['测试'], current, attempts, browser: false, emit: (e) => events.push(e) });
  return { r, events, prompts };
}

test('staged job: a change that moved what it said is done at once', async () => {
  const { r, events, prompts } = await changeJob({ movement: { climb: 0.1 } });
  assert.equal(r.ok, true, r.problems.join('\n'));
  assert.equal(prompts.length, 1);
  assert.equal(r.unmet, undefined);
  const ex = events.find((e) => e.type === 'expect');
  assert.equal(ex.results[0].pass, true);
});

test('staged job: a change that did not move it goes back as a fix; if none does, the working version ships saying so', async () => {
  const { r, events, prompts } = await changeJob({ movement: { climb: 99 } }, 1);
  assert.equal(prompts.length, 2); // the change, then one fix (one try's budget: two halves)
  assert.match(prompts[1], /the change did not take \(爬得更高\): movement\.climb is [\d.]+; it must be > 99 \(the current version's\)/);
  assert.ok(events.some((e) => e.type === 'problems' && e.stage === 'change'));
  assert.equal(r.ok, true, r.problems.join('\n'));
  assert.equal(r.unmet[0].path, 'movement.climb');
  assert.equal(r.unmet[0].want, 99);
  assert.match(r.answer.logic_js, /\/\/ try 1\n/);
});

test('"more than" a number the current version already beats is judged against the current version', () => {
  const now = { movement: { climb: 11.5, speed: 6 }, straight: { goal: { distM: 500 } } };
  const [climb, speed, far] = againstNow([
    { path: 'movement.climb', op: '>', value: 5, says: '爬更高' },
    { path: 'movement.speed', op: '>', value: 7, says: '跑更快' },
    { path: 'straight.goal.distM', op: '>=', value: 400, says: '至少四百米' },
  ], now);
  assert.deepEqual(climb, { path: 'movement.climb', op: '>', value: 'prev', asked: 5, says: '爬更高' });
  assert.equal(speed.value, 7);
  assert.equal(far.value, 400);
  // the change that climbed 7.75 against a measured 11.5 does not take
  assert.equal(judge(climb, { movement: { climb: 7.75 } }, now).pass, false);
  assert.match(unmetExpectations([climb], { movement: { climb: 7.75 } }, now)[0].line, /movement\.climb is 7\.75; it must be > 11\.5/);
  // the menu shows the model what the current version measures
  const p = designPrompt({ wish: '爬高点', current: { design: {}, check: now } });
  assert.match(p, /movement\.climb: [^\n]*\(now: 11\.5\)/);
});
