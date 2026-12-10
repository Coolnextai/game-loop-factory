// Rules retries as edits (src/families/adventure3d/patch.js): the edit format, and
// a staged job whose second rules try is a fix with edits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { locate, applyEdits, patchedAnswer, patchSystem, patchPrompt, designChanges } from '../src/families/adventure3d/patch.js';
import { runAdventureJob } from '../src/families/adventure3d/job.js';
import * as adv from '../src/families/adventure3d/index.js';
import * as owPrompts from '../src/families/openworld/prompts.js';
import { createMockProvider } from '../src/providers/mock.js';
import { tempDirSync } from './tmp.js';

const code = [
  'function a(s) {',
  '  s.x = 1;',
  '  return s;',
  '}',
  'function b(s) {',
  '  s.x = 1;',
  '  return s;',
  '}',
].join('\n');

test('edits: exact text once; whole lines with other indentation; a missing or repeated text is refused', () => {
  assert.deepEqual(locate(code, 'function b(s) {'), { start: code.indexOf('function b'), end: code.indexOf('function b') + 'function b(s) {'.length });
  assert.match(locate(code, '  s.x = 1;').error, /occurs 2 times/);
  assert.match(locate(code, 'function c(s) {').error, /not in the module/);
  assert.match(locate(code, '  ').error, /empty/);
  // the same lines indented differently, with a blank line around them
  const r = applyEdits(code, [{ find: '\nfunction b(s) {\n    s.x = 1;\n', replace: 'function b(s) {\n  s.x = 2;' }]);
  assert.deepEqual(r.errors, []);
  assert.match(r.code, /function b\(s\) \{\n  s\.x = 2;\n  return s;/);
  assert.match(r.code, /function a\(s\) \{\n  s\.x = 1;/);
  // in order: a later edit finds what an earlier one wrote; any error leaves the module as it was
  const two = applyEdits(code, [{ find: 'function a(s) {', replace: 'function a2(s) {' }, { find: 'function a2(s) {\n  s.x = 1;', replace: 'function a2(s) {\n  s.x = 3;' }]);
  assert.deepEqual(two.errors, []);
  assert.match(two.code, /a2\(s\) \{\n  s\.x = 3;/);
  const bad = applyEdits(code, [{ find: 'function a(s) {', replace: 'function z(s) {' }, { find: 'nothing like this', replace: '' }]);
  assert.equal(bad.code, code);
  assert.match(bad.errors[0], /^edit 2 \("nothing like this"\): the text to find is not in the module/);
});

test('a fix answer: edits on the previous module with params merged, or a whole new module', () => {
  const previous = { logic_js: code, params: { speed: 4, jump: 2 }, params_schema: { params: { speed: { label: '速度' }, jump: { label: '跳' } } }, notes: 'old' };
  const p = patchedAnswer(previous, { edits: [{ find: 'function a(s) {\n  s.x = 1;', replace: 'function a(s) {\n  s.x = 5;' }], params: { jump: 3, glide: 1 }, params_schema: { params: { glide: { label: '滑翔' } } }, notes: 'new' });
  assert.deepEqual(p.errors, []);
  assert.equal(p.whole, false);
  assert.match(p.value.logic_js, /s\.x = 5/);
  assert.deepEqual(p.value.params, { speed: 4, jump: 3, glide: 1 });
  assert.deepEqual(Object.keys(p.value.params_schema.params), ['speed', 'jump', 'glide']);
  assert.equal(p.value.notes, 'new');
  const whole = patchedAnswer(previous, { logic_js: 'export const meta = {};', edits: [] });
  assert.equal(whole.whole, true);
  assert.equal(whole.value.logic_js, 'export const meta = {};');
  assert.deepEqual(whole.value.params, previous.params);
  assert.deepEqual(patchedAnswer(previous, { edits: [] }).errors, ['the answer has no edits']);
});

test('a fix prompt shows the previous module as code and asks for edits; the system asks for edits only', () => {
  const sys = patchSystem(owPrompts.CODE_SYSTEM);
  assert.ok(!/Reply with one JSON object: \{ "logic_js"/.test(sys));
  assert.match(sys, /## Reply with edits/);
  const prompt = patchPrompt(owPrompts.codePrompt, {
    wish: '测试', design: { title: 't' }, world: { size: [8, 8], spawn: [1, 1] }, facts: null, current: null,
    previous: { logic_js: 'function a(s) {\n  return s;\n}', params: { k: 1 }, params_schema: { params: {} } },
    problems: ['selftests: a: false'], passed: [],
  });
  assert.match(prompt, /## Your previous answer[^\n]*\nfunction a\(s\) \{\n  return s;\n\}/);
  assert.match(prompt, /## The previous params[^\n]*\n\{\n "params_schema"/);
  assert.match(prompt, /selftests: a: false/);
  assert.match(prompt, /## Reply with edits/);
});

test('staged job: after the checks find problems in a module, the next rules try is a fix with edits', async () => {
  const ex = await adv.exampleAnswer();
  const dir = tempDirSync('job-patch');
  await adv.initGameProject(dir, '测试');
  const broken = ex.logic_js.replace('export function hashState(', 'export function hashStatez(');
  assert.notEqual(broken, ex.logic_js);
  const calls = []; let fixRequest = null;
  const provider = createMockProvider({
    script: (req) => {
      calls.push(req.label);
      if (req.label === 'design') return ex.design;
      if (req.label === 'world') return { world: ex.world };
      if (calls.filter((l) => l === 'code').length === 1) return { logic_js: broken, params: ex.params, params_schema: ex.params_schema };
      fixRequest = req;
      return { edits: [{ find: 'export function hashStatez(', replace: 'export function hashState(' }], notes: 'renamed it back' };
    },
  });
  provider.answersWithExample = true;
  const events = [];
  const r = await runAdventureJob({ provider, projectDir: dir, text: '测试', browser: false, emit: (e) => events.push(e) });
  assert.equal(r.ok, true, r.problems.join('\n'));
  assert.deepEqual(calls, ['design', 'world', 'code', 'code']);
  assert.ok(fixRequest.schema.required.includes('edits'));
  assert.match(fixRequest.prompt, /hashState/);
  assert.match(fixRequest.prompt, /## Reply with edits/);
  assert.ok(events.some((e) => e.type === 'stage' && e.stage === 'code' && e.attempt === 2 && e.mode === 'patch'));
  assert.equal(r.answer.logic_js.includes('hashStatez'), false);
});

test('staged job: edits that do not apply are sent back with why; GLF_PATCH off asks for whole modules', async () => {
  const ex = await adv.exampleAnswer();
  const dir = tempDirSync('job-patch-miss');
  await adv.initGameProject(dir, '测试');
  const broken = ex.logic_js.replace('export function hashState(', 'export function hashStatez(');
  const prompts = [];
  const provider = createMockProvider({
    script: (req) => {
      if (req.label === 'design') return ex.design;
      if (req.label === 'world') return { world: ex.world };
      prompts.push(req.prompt);
      if (prompts.length === 1) return { logic_js: broken, params: ex.params, params_schema: ex.params_schema };
      if (prompts.length === 2) return { edits: [{ find: 'export function hashStateQ(', replace: 'x' }] };
      return { edits: [{ find: 'export function hashStatez(', replace: 'export function hashState(' }] };
    },
  });
  provider.answersWithExample = true;
  const r = await runAdventureJob({ provider, projectDir: dir, text: '测试', browser: false });
  assert.equal(r.ok, true, r.problems.join('\n'));
  assert.equal(prompts.length, 3);
  assert.match(prompts[2], /your edits were not applied, edit 1 \("export function hashStateQ\("\): the text to find is not in the module/);
  assert.match(prompts[2], /hashState/);

  const dir2 = tempDirSync('job-patch-off');
  await adv.initGameProject(dir2, '测试');
  const schemas = [];
  const whole = createMockProvider({
    script: (req) => {
      if (req.label === 'design') return ex.design;
      if (req.label === 'world') return { world: ex.world };
      schemas.push(req.schema);
      return { logic_js: schemas.length === 1 ? broken : ex.logic_js, params: ex.params, params_schema: ex.params_schema };
    },
  });
  whole.answersWithExample = true;
  const r2 = await runAdventureJob({ provider: whole, projectDir: dir2, text: '测试', browser: false, patch: false });
  assert.equal(r2.ok, true, r2.problems.join('\n'));
  assert.equal(schemas.length, 2);
  assert.ok(schemas.every((s) => s.required.includes('logic_js')));
});

test('design changes: fields and things by id, added, removed and changed with what they were', () => {
  const before = { title: '岛', verbs: [{ id: 'jump', name: '跳' }, { id: 'swim', name: '游' }], goal: { id: 'bell' } };
  const after = { title: '岛', verbs: [{ id: 'jump', name: '高跳' }, { id: 'dig', name: '挖' }], goal: { id: 'bell', far: 500 }, gear: [] };
  const lines = designChanges(before, after);
  assert.equal(lines.length, 3);
  assert.match(lines[0], /^verbs: added dig; removed swim; changed jump \(it was \{"id":"jump","name":"跳"\}\)$/);
  assert.match(lines[1], /^goal: changed \(it was \{"id":"bell"\}\)$/);
  assert.equal(lines[2], 'gear: new');
  assert.deepEqual(designChanges(before, before), []);
});

test('staged job: a change to a game edits its current rules', async () => {
  const ex = await adv.exampleAnswer();
  const dir = tempDirSync('job-change');
  await adv.initGameProject(dir, '测试');
  const current = { title: ex.design.title, design: ex.design, world: ex.world, logic_js: ex.logic_js, params: ex.params, params_schema: ex.params_schema };
  const changed = structuredClone(ex.design);
  changed.verbs[0].name = `${changed.verbs[0].name}二`;
  const calls = []; let changeRequest = null;
  const provider = createMockProvider({
    script: (req) => {
      calls.push(req.label);
      if (req.label === 'design') return { ...changed, revise: { world: false } };
      if (req.label === 'world') return { world: ex.world };
      changeRequest = req;
      return { edits: [{ find: 'export function hashState(', replace: '// the change\nexport function hashState(' }], params: { ...ex.params } };
    },
  });
  provider.answersWithExample = true;
  const events = [];
  const r = await runAdventureJob({ provider, projectDir: dir, text: '改个名', history: ['测试'], current, browser: false, emit: (e) => events.push(e) });
  assert.equal(r.ok, true, r.problems.join('\n'));
  assert.deepEqual(calls, ['design', 'code']);
  assert.ok(events.some((e) => e.type === 'stage' && e.stage === 'code' && e.attempt === 1 && e.mode === 'change'));
  assert.match(changeRequest.prompt, /## What the change asks of the rules\n[^\n]*\n- verbs: changed leap /);
  assert.match(changeRequest.prompt, /under "The current rules"/);
  assert.match(r.answer.logic_js, /\/\/ the change\nexport function hashState\(/);
});
