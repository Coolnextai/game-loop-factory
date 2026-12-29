// The implementation plan holds together (docs/21, docs/plan.json): every item serves a player action or a
// piece of the substrate and every open item says why, the stage being done covers its whole loop, substrate and systems, no item is
// there twice, the deps run one way, a finished item has its commit, and docs/21's table is in step.
import test from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { checkPlan, readPlan, where } from '../scripts/plan.mjs';
import { qualification, reviewGaps, reviewSummary } from '../scripts/plan-review.mjs';
import { digest, receipt, inspectReceipt } from '../scripts/review-receipt.mjs';

test('a fresh observation can clear a check. Missing data, a different build or an unanswered risk cannot', () => {
  const item = { id: 'explore', name: '探索', expected: true, fact: '在第二处岔路找到了商人。', ask: '为什么要去？', status: 'observed' };
  const data = { title: '试验关', fingerprint: digest('original'), expected: ['explore'], review: { items: [item] }, limits: [] };
  const r = receipt(digest('build'), data);
  const record = { version: r.revision, work: r.title, checks: ['explore'] };
  const gaps = (row, extra = {}) => inspectReceipt([row], { ...record, ...extra });
  assert.deepEqual(gaps(r), []);
  assert.match(gaps({ ...r, runtime: digest('other') }).join(), /与版本不符/);
  assert.match(gaps({ ...r, review: { items: [] } }).join(), /与版本不符/);
  assert.match(gaps(receipt(digest('build'), { ...data, fingerprint: digest('edit') })).join(), /对应作品/);
  assert.match(gaps(r, { checks: ['capture'] }).join(), /缺失或未验证/);
  assert.match(gaps(r, { work: '另一关' }).join(), /对应作品/);
  for (const status of ['risk', 'unknown', 'gap']) {
    const row = receipt(r.runtime, { ...data, review: { items: [{ ...item, status }] } });
    const extra = { version: row.revision };
    assert.ok(gaps(row, extra).length);
    extra.feedback = [{ by: 'user', work: r.title, version: row.revision, addressed: { explore: '愿意保留这条短路线。' } }];
    assert.equal(gaps(row, extra).length === 0, status === 'risk');
  }
});

test('full health is a playtest observation, never a verdict or a substitute for evidence', () => {
  const plan = readPlan();
  // Pin the historical example even after the next tower build replaces it.
  const file = 'docs/data/acceptance/tower/snowpost.json';
  const [snow] = JSON.parse(fs.readFileSync(new URL('../' + file, import.meta.url))).results;
  const version = snow.revision, work = snow.title;
  const record = { work, version, report: file, checks: ['defence', 'nextNight'], plays: ['td'], feedback: [],
    evidence: ['基础工程', '完整经历', '手工样例'].map((stage) => ({
      work, version, stage, result: 'passed', source: file, observed: '测试',
    })) };
  plan.items.find((i) => i.id === 'SB.5c').acceptance['固定塔位'] = record;
  const report = qualification(plan).reviews.find((r) => r.record === record);
  assert.deepEqual(report.observations.map((o) => o.key), ['defence']);
  assert.match(reviewSummary(plan), /试玩参考（不影响工程验收）布防 .*40\/40/);
  assert.deepEqual(reviewGaps('solo', record), ['待本人确认这版']);
  const reply = { by: 'user', work, version, source: '测试', reason: '测试', decision: 'accepted' };
  assert.deepEqual(reviewGaps('solo', { ...record, feedback: [reply] }), []);
  assert.deepEqual(reviewGaps('solo', { ...record, feedback: [{ ...reply, decision: 'rejected' }] }), ['本人未通过']);
  const { runtime, revision, ...data } = snow;
  for (const change of [
    (d) => { d.evidence.towers[0].put = 0; },
    (d) => { delete d.evidence; },
    (d) => { d.limits.push('模拟触屏中断'); },
    ...['gap', 'unknown'].map((status) => (d) => { d.review.items.find((i) => i.id === 'defence').status = status; }),
  ]) {
    const copy = structuredClone(data);
    change(copy);
    const row = receipt(runtime, copy);
    const feedback = [{ ...reply, version: row.revision, addressed: { defence: '测试' } }];
    assert.match(inspectReceipt([row], { ...record, version: row.revision, feedback }).join(), /缺失或未验证|未覆盖/);
  }
});

test('every new gameplay and every recorded wish keeps its own required observations', () => {
  const p = readPlan();
  const find = (id) => p.items.find((r) => r.id === id);
  const q = () => qualification(p).errors.join('\n');
  const r = find('SU.22a').acceptance;
  delete r['紧凑塔防'];
  r['探索与守卫'].checks = ['explore'];
  assert.match(q(), /紧凑塔防 未覆盖/);
  assert.match(q(), /探索与守卫 未覆盖/);
  find('SB.7').acceptance['生存建造'] = { checks: ['imaginary'] };
  assert.match(q(), /未声明或重复/);
  const future = { id: 'SB.NEW', status: 'done', deps: [] };
  p.items.push(future);
  p.route.find((s) => s.step === 2).items.push(future.id);
  assert.match(q(), /SB.NEW.*未指定实际验收项/);
  assert.match(reviewSummary(p), /探索与守卫.*手工对照.*追改与重开/);
});

test('a status edit, a missing review step or one approval for two games cannot unlock the next batch', () => {
  const plan = readPlan();
  const item = (id) => plan.items.find((it) => it.id === id);
  const first = item('SU.22a');
  first.status = 'done';
  // Reproduce the old escape hatch. Even changing every status to done
  // cannot suppress the actual rejection, or stand in for a playtest.
  first.acceptance['探索与守卫'] = { feedback: [{ decision: 'rejected', work: '测试关', reason: '第一夜后停下' }] };
  for (const id of item('SB.7').deps) item(id).status = 'done';
  item('SB.7').status = 'todo';
  assert.match(checkPlan(plan, { git: false }).join('\n'), /SU\.22a.*本人未通过/);
  assert.doesNotMatch(where(plan), /SB\.7 第 2 步/);
  item('SB.7').status = 'doing';
  assert.match(checkPlan(plan, { git: false }).join('\n'), /SB\.7 已开始，但 SU\.22a 验收无效/);
  item('SB.6d').deps = ['SB.5c'];
  delete item('SB.7').acceptance['种田经营'];
  assert.match(qualification(plan).errors.join('\n'), /必须依赖验收 SB\.6c/);
  assert.match(qualification(plan).errors.join('\n'), /种田经营 缺独立验收/);
  item('SB.7').deps = [];
  item('SB.7').status = 'todo';
  assert.doesNotMatch(where(plan), /SB\.7 第 2 步/);
  delete plan.qualification;
  assert.match(qualification(plan).errors.join('\n'), /验收路线缺少/);
});

test('a qualification needs the right evidence and a user decision on this work and version', () => {
  const id = { work: '测试作品', version: '1abc234' };
  const record = { ...id, evidence: ['基础工程', '完整经历'].map((stage) => ({
    ...id, stage, result: 'passed', observed: '从取得到重开', source: 'test/plan.test.js',
  })), feedback: [{ ...id, by: 'user', source: '测试输入', reason: '可以', decision: 'accepted' }] };
  assert.deepEqual(reviewGaps('foundation', record), []);
  assert.deepEqual(reviewGaps('solo', record), ['未选定关键经历', '手工样例']);
  assert.deepEqual(reviewGaps('fusion', record), ['未选定关键经历', '融合对照']);
  assert.deepEqual(reviewGaps('generation', record), ['未选定关键经历', '手工对照', '陌生愿望', '追改与重开']);
  assert.ok(reviewGaps('solo', { ...record, version: '1abc235' }).includes('待本人确认这版'));
  assert.ok(reviewGaps('solo', { ...record, work: '另一个作品' }).includes('完整经历'));
  record.feedback[0].by = 'test';
  assert.deepEqual(reviewGaps('foundation', record), ['待本人确认这版']);
  record.feedback.push({ ...id, decision: 'rejected' });
  record.evidence[0].source = 'docs/不存在.md';
  assert.deepEqual(reviewGaps('foundation', record), ['基础工程', '本人未通过']);
});

test('the plan holds together', () => {
  assert.deepEqual(checkPlan(), []);
});

test('the check catches the drifts it is there for', () => {
  const plan = readPlan();
  const items = plan.items.map((it) => ({ ...it }));
  const bad = (p) => checkPlan(p, { git: false }).join('\n');
  // an item that serves nothing
  assert.match(bad({ ...plan, items: [...items, { ...items[1], id: 'W2.99', serves: [] }] }), /W2\.99：不服务于/);
  // a player action nobody does
  assert.match(bad({ ...plan, items: items.map((it) => ({ ...it, serves: it.serves.filter((s) => s !== 'A7') })) }), /A7 没有工作项负责/);
  // a system docs/20 gives this stage that nobody does
  assert.match(bad({ ...plan, items: items.map((it) => ({ ...it, systems: it.systems.filter((s) => s !== 'loot') })) }), /loot/);
  // the same id twice, deps in a ring, two items at once
  assert.match(bad({ ...plan, items: [...items, items[2]] }), /出现了两次/);
  assert.match(bad({ ...plan, items: items.map((it) => (it.id === 'W2.2' ? { ...it, deps: ['W2.3'] } : it)) }), /绕成了圈/);
  assert.match(bad({ ...plan, items: items.map((it) => (it.id === 'W2.2' ? { ...it, status: 'doing' } : it)) }), /一次只做一项|还没做完/);
  // from plan.fromSince on, an item says who put it in; what I put in does not start before the user agrees
  const sc = items.find((it) => it.stage === plan.fromSince);
  assert.match(bad({ ...plan, items: items.map((it) => (it === sc ? { ...it, from: undefined } : it)) }), /写明谁提的/);
  assert.match(bad({ ...plan, items: items.map((it) => (it === sc ? { ...it, from: '我提的', status: 'doing' } : it)) }), /用户还没同意，不能开始/);
  // the entry page: a doc nobody has said is read now or history; an entry page that says something else
  assert.match(bad({ ...plan, items, entry: { ...plan.entry, ref: plan.entry.ref.filter((x) => x.path !== 'docs/24-自兼容.md') } }), /docs\/24-自兼容\.md 没有归类/);
  assert.match(bad({ ...plan, items, entry: { ...plan.entry, now: '别的' } }), /现在\.md 和 docs\/plan\.json 不一致/);
  // the list to read first growing back until nobody reads it (SU.63)
  assert.match(bad({ ...plan, items, entry: { ...plan.entry, read: [...plan.entry.read, { path: 'docs/20-路线.md', what: '路线' }] } }), /先读的几篇共 \d+ 字符/);
  // an open item that does not say why, or names a gameplay or foundation nobody knows
  const open = items.find((it) => it.status === 'todo' || it.status === 'doing');
  assert.match(bad({ ...plan, items: items.map((it) => (it === open ? { ...it, why: undefined } : it)) }), /没写 why/);
  assert.match(bad({ ...plan, items: items.map((it) => (it === open ? { ...it, why: { ...it.why, gameplay: ['别的'] } } : it)) }), /不在 plan\.why\.gameplays/);
  assert.match(bad({ ...plan, items: items.map((it) => (it === open ? { ...it, why: { ...it.why, foundation: ['F99'] } } : it)) }), /F99/);
  assert.match(bad({ ...plan, items: items.map((it) => (it === open ? { ...it, why: { ...it.why, dropped: '' } } : it)) }), /why\.dropped/);
  // a closed item that does not say where it went, or still waits on the user (12-15)
  const shut = items.find((it) => it.status === 'closed');
  assert.match(bad({ ...plan, items: items.map((it) => (it === shut ? { ...it, note: '' } : it)) }), /收起了，但 note 没写/);
  assert.match(bad({ ...plan, items: items.map((it) => (it === shut ? { ...it, wait: '用户试玩' } : it)) }), /收起了，就不再等用户/);
  assert.match(bad({ ...plan, items: items.map((it) => (it === open ? { ...it, status: 'todo', deps: [shut.id] } : it)) }), /已收起，改接/);
  // the route (docs/20 §1.1): an open item of the route's stage in no step, a step naming an item that is not there
  const routed = plan.route.flatMap((r) => r.items).find((id) => ['todo', 'doing'].includes(items.find((it) => it.id === id)?.status));
  assert.match(bad({ ...plan, items, route: plan.route.map((r) => ({ ...r, items: r.items.filter((x) => x !== routed) })) }), new RegExp(`${routed.replace('.', '\\.')} 不在路线的任何一步里`));
  assert.match(bad({ ...plan, items, route: [...plan.route, { step: 9, name: '别的', what: '别的', items: ['XX.1'] }] }), /第 9 步的 XX\.1 不存在/);
  // a finished item with no record of what it took
  assert.match(bad({ ...plan, items: items.map((it) => (it.id === 'W2.2' ? { ...it, spent: undefined } : it)) }), /W2\.2 完成了，但没记用时和用量/);
});

test('closed items count as spent, never as work left or a completed item for estimates', () => {
  const text = where({ stages: [{ id: 's', status: 'doing' }], items: [
    { stage: 's', status: 'closed', spent: { min: 120, usd: 2 } },
    { stage: 's', status: 'done', spent: { min: 60, usd: 1 } },
    { stage: 's', status: 'todo', deps: [] },
  ] });
  assert.match(text, /1\/2 项完成/);
  assert.match(text, /2 项共 3\.0 小时/);
  assert.match(text, /剩下 1 项还要约 60 分钟/);
});
