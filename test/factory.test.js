// Exercise the guardrails without ever writing feedback or signing off a real work.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readPlan, where, factoryPage } from '../scripts/plan.mjs';
import { qualification, reviewGaps } from '../scripts/plan-review.mjs';
import { priorities, factoryGaps } from '../scripts/factory.mjs';
import { checkFactory, replayFactory } from '../scripts/factory-check.mjs';
import { recording, factoryRecord } from '../scripts/experience-audit.mjs';
import { digest, receipt, verifyReceipt } from '../scripts/review-receipt.mjs';
import { workFile, parseWork } from '../platform/src/works.js';

const get = (p, id) => p.items.find((i) => i.id === id);
const errors = (p) => qualification(p).errors.join('\n');

test('a sample waiting for feedback keeps its priority. Solo trials come before fusion', () => {
  const plan = readPlan();
  // This fixture isolates the two original solo reviews, after their
  // separately checked whole-work and rebuild prerequisites.
  for (const id of plan.factory.current ?? []) {
    const task = get(plan, id);
    if (task.status === 'doing') task.status = 'todo';
  }
  delete plan.factory.current;
  get(plan,'SB.5c').deps.push('SU.64');
  // Each step needs a record of its own.
  for (const [step, proof] of [['whole', 'docs/31-工厂验收.md#visible-delivery'], ['rebuild', 'docs/28-玩法底座.md']]) {
    const task = get(plan, plan.factory.delivery[step]);
    task.status = 'done';
    task.factory.proof = proof;
  }
  const world = get(plan, 'SU.33');
  world.status = 'doing';
  for (const id of ['SB.5c', 'SB.6c', 'SB.6d']) get(plan, id).status = 'todo';
  const record = world.acceptance['基础世界'];
  record.feedback = [];
  assert.deepEqual(priorities(plan), [world.id]);
  assert.match(where(plan), /等本人确认这版/);
  assert.doesNotMatch(where(plan), /SC\.11/);
  world.status = 'done';
  assert.ok(qualification(plan).blocked.has(world.id));
  assert.doesNotMatch(where(plan), /可以开始：SB\.5c/);
  record.feedback.push({ decision: 'accepted', by: 'user', source: '测试', reason: '测试', work: record.work, version: record.version });
  const trial = get(plan, 'SU.64');
  trial.status = 'doing';
  assert.deepEqual(priorities(plan), [trial.id, 'SB.6c']);
  assert.ok(!priorities(plan).includes('SU.22a'));
  trial.status = 'done';
  assert.deepEqual(priorities(plan), ['SB.5c', 'SB.6c']);
  assert.match(where(plan), /可以开始：SB\.5c/);
  // Prioritise the actual prerequisite even if it appears later in the file.
  get(plan, 'SB.5c').deps.push('SU.8');
  get(plan, 'SU.8').status = 'todo';
  assert.deepEqual(priorities(plan), ['SU.8', 'SB.6c']);
});

test('创作流程单独排期，结束后保留旧反馈但不自动恢复玩法扩充',()=>{
  const plan=readPlan(), task=get(plan,'SU.65');
  plan.factory.current=[task.id];
  task.status='doing';
  assert.deepEqual(priorities(plan),[task.id]);
  assert.doesNotMatch(where(plan),/通过后可选.*SB\.5c/);
  task.status='done';
  assert.deepEqual(priorities(plan),[]);
  assert.doesNotMatch(where(plan),/可以开始：SB\.5c/);
  assert.ok(qualification(plan).reviews.some(r=>r.id==='SB.6c'));
  plan.factory.current=['missing'];
  assert.match(errors(plan),/当前创作主线缺少有效工作项/);
});

test('a refusal stays in history without passing or rejecting a different work or build', () => {
  const last = { work: '样本', version: digest('old'), decision: 'rejected' };
  const review = (work, version) => reviewGaps('foundation', { work, version, feedback: [last] }).at(-1);
  assert.equal(review(last.work, last.version), '本人未通过');
  assert.equal(review(last.work, digest('new')), '待本人确认这版');
  assert.equal(review('另一款', last.version), '待本人确认这版');
  last.version = '未指明';
  assert.equal(review(last.work, digest('old')), '本人未通过');
});

test('a side task cannot start, disappear into history or finish without proof', () => {
  const plan = readPlan();
  const other = get(plan, 'SU.8');
  get(plan, 'SU.33').status = 'doing';
  other.status = 'doing';
  other.factory = {};
  assert.match(errors(plan), /SU\.8.*先处理主线/);
  assert.match(errors(plan), /未定位创作缺口/);
  assert.match(errors(plan), /没有说明创作者/);
  assert.match(errors(plan), /缺少停手条件/);
  other.factory.followUp = 'SU.8';
  other.status = 'done';
  assert.match(errors(plan), /后续验证项无效/);
  assert.match(errors(plan), /缺少完成记录/);
  // The historical exceptions predate the new contract. Never grow this list with the backlog.
  assert.equal(plan.factory.legacy.length, 23);
  assert.ok(plan.factory.legacy.every((id) => !get(plan, id).factory && get(plan, id).status === 'done'));
});

test('the route ends with generation from cards and an actual creator completing the flow', () => {
  const p = readPlan();
  assert.deepEqual(p.qualification.product, ['SU.22', p.routeEnd]);
  get(p, 'SB.10').status = 'done';
  get(p, 'SU.22').status = 'done';
  get(p, p.routeEnd).status = 'done';
  assert.match(errors(p), /SU\.22：选卡生成 尚缺.*缺工厂实测记录/);
  assert.match(errors(p), /SL\.1：整条创作流程 尚缺.*版本比较/);
  delete get(p, p.routeEnd).acceptance['整条创作流程'];
  assert.match(errors(p), /缺少整条创作流程/);
  p.qualification.product.shift();
  assert.match(errors(p), /完整创作未接入/);
  delete p.route;
  assert.match(errors(p), /缺少创作路线/);
});

test('the capability map uses the declared entry points and the work actually tested', () => {
  const p = readPlan();
  const page = factoryPage(p);
  assert.match(page, /随身物品.*松岭驿站/);
  const r = qualification(p).reviews.find((e) => e.id === 'SU.22a' && e.name === '野外收集');
  if (page.match(/随身物品.*未接入/)) assert.ok(r.gaps.includes('随身物品缺少首版或追改入口'));
});

test('snapshots supply the chain and actual changed areas, never a handwritten hash or an edited report', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'glf-check-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const [first, one, last] = recording('arena').map(({ game }, index) => {
    const { body } = workFile({ id: game.camp.name, name: '样本' }, game, 'build-a');
    fs.writeFileSync(path.join(dir, index + '.json'), body);
    return parseWork(body);
  });
  const manifest = path.join(dir, 'record.json');
  const edits = ['1.json', '2.json'].map((file) => ({ file, request: '改一项', actual: '改了', preserved: '旧值保留', after: 'handwritten' }));
  fs.writeFileSync(manifest, JSON.stringify({ first: '0.json', promises: [], edits, privateNote: 'never export' }));
  const f = factoryRecord(manifest, last);
  assert.equal(f.edits[0].before, digest(first.game));
  assert.equal(f.edits[0].after, digest(one.game));
  assert.ok(f.edits[0].changed.some((key) => key.startsWith('camp.waves.')));
  assert.equal(f.edits[1].after, f.reopened);
  assert.equal(f.privateNote, undefined);
  assert.equal(f.origin, undefined);
  assert.throws(() => factoryRecord(manifest, one), /重开/);
  assert.throws(() => factoryRecord(manifest, { ...last, build: 'other' }), /底座/);
  const row = receipt(digest('runtime'), { title: last.name, fingerprint: f.reopened, factory: f, expected: [], review: { items: [] } });
  const link = { work: row.title, version: row.revision };
  assert.equal(verifyReceipt([row], link).row, row);
  f.calls = 2;
  assert.match(verifyReceipt([row], link).error, /与版本不符/);
});

test('factory claims need new input, an unbroken edit sequence, the reopened result and real reuse', () => {
  const check = 'defence';
  const row = { runtime: digest('build'), title: '测试', design: digest('design'), expected: [check], fingerprint: digest(5),
    review: { items: [{ id: check, expected: true, status: 'observed', fact: '守卫受伤', basis: '试跑' }] } };
  const ref = receipt(row.runtime, { ...row, title: '另一款', design: digest('other design'), fingerprint: digest('other') });
  const record = { checks: [check] };
  const read = (r) => verifyReceipt([ref], r);
  const f = { origin: 'fresh', wish: '守城', calls: 1, playableMs: 50, interventions: [],
    promises: [{ want: '守城', actual: '守点失血', result: 'met' }], first: digest(0), available: [check], reopened: row.fingerprint,
    edits: Array.from({ length: 5 }, (_, i) => ({ before: digest(i), after: digest(i + 1), request: '改波次',
      actual: '数量变化', available: [check], preserved: '原有塔', unintended: [], changed: ['camp.waves'] })),
    reuse: { work: ref.title, version: ref.revision, report: 'test.json', check, observed: '两地都要守住塔楼' } };
  const gaps = (changes, r = row, min = 5) => factoryGaps({ ...r, factory: { ...f, ...changes } }, record, min, read).join();
  assert.equal(gaps({}), '');
  assert.match(factoryGaps({ ...row, factory: f }, record, 5, read, new Set([f.first])).join(), /历史稿/);
  assert.match(gaps({ origin: 'offline' }), /陌生愿望/);
  assert.match(gaps({ playableMs: 0 }), /耗时/);
  assert.match(gaps({ interventions: null }), /人工介入/);
  assert.match(gaps({ promises: [] }), /逐项对照/);
  assert.match(gaps({ promises: [{ ...f.promises[0], result: 'partial' }] }), /待本人回应/);
  const two = { edits: f.edits.slice(0, 2), reopened: digest(2) };
  assert.equal(gaps(two, { ...row, fingerprint: digest(2) }, 2), '');
  assert.match(gaps(two, { ...row, fingerprint: digest(2) }), /连续 5 次/);
  assert.match(gaps({ edits: [f.edits[0], ...f.edits.slice(2)] }), /断开/);
  assert.match(gaps({ edits: [{ ...f.edits[0], preserved: '' }, ...f.edits.slice(1)] }), /保留/);
  assert.match(gaps({ edits: [{ ...f.edits[0], unintended: ['误改天色'] }, ...f.edits.slice(1)] }), /意外变化/);
  assert.match(gaps({ reopened: digest(3) }), /末版/);
  for (const r of [{ runtime: digest('other') }, { title: ref.title }, { fingerprint: ref.fingerprint }, { design: ref.design },
    { review: { items: [{ ...row.review.items[0], basis: '配置' }] } }]) assert.match(gaps({}, { ...row, ...r }), /另一作品/);
  assert.match(gaps({ reuse: { ...f.reuse, version: 'wrong' } }), /另一作品/);
});

test('different intents survive five edits, reopening, independent import and undo without live requests', async () => {
  const result = await checkFactory();
  assert.equal(result.mode, 'offline');
  assert.ok(result.combinations >= 3);
  for (const row of result.rows) {
    assert.ok(row.recorded + row.controlled >= 5);
    assert.ok(row.restored && row.reopened);
  }
  const sample = JSON.parse(fs.readFileSync(new URL('../docs/data/acceptance/arena.json', import.meta.url), 'utf8'));
  await assert.rejects(replayFactory({ ...sample, presentationDefaults: { worldStyle: 'valley', feedback: 'on' } }), /首版与原作品不符/);
  sample.sha256[1] = digest('wrong change');
  await assert.rejects(replayFactory(sample), /追改偏离预期/);
});

test('一段实走不能替整作签收。移除重建依赖或跳过单玩与组合会被查出', () => {
  const plan = readPlan(), route=plan.factory.delivery;
  assert.ok(route);
  const whole=get(plan,route.whole), sample=get(plan,route.slice);
  whole.status='done';
  whole.factory.proof=sample.factory.proof;
  assert.match(errors(plan),/整作走查与大图实机缺少独立证据/);
  whole.status='todo';
  const rebuild=get(plan,route.rebuild);
  rebuild.status='doing';
  assert.match(errors(plan),/移走样作后重建缺少前序实证/);
  const fusion=get(plan,route.fusion);
  fusion.deps=fusion.deps.filter(id=>id!==route.rebuild);
  assert.match(errors(plan),/单玩与拆合未依赖/);
  const next=get(plan,route.generation);
  next.deps=next.deps.filter(id=>id!==route.fusion);
  assert.match(errors(plan),/陌生愿望、追改与重开未依赖/);
});
