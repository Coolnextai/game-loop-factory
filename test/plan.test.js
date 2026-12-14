// The implementation plan holds together (docs/21, docs/plan.json): every item serves a player action or a
// piece of the substrate and every open item says why, the stage being done covers its whole loop, substrate and systems, no item is
// there twice, the deps run one way, a finished item has its commit, and docs/21's table is in step.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPlan, readPlan } from '../scripts/plan.mjs';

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
  assert.match(bad({ ...plan, items, entry: { ...plan.entry, read: plan.entry.read.filter((x) => x.path !== 'docs/24-自兼容.md') } }), /docs\/24-自兼容\.md 没有归类/);
  assert.match(bad({ ...plan, items, entry: { ...plan.entry, now: '别的' } }), /现在\.md 和 docs\/plan\.json 不一致/);
  // an open item that does not say why, or names a gameplay or foundation nobody knows
  const open = items.find((it) => it.status !== 'done');
  assert.match(bad({ ...plan, items: items.map((it) => (it === open ? { ...it, why: undefined } : it)) }), /没写 why/);
  assert.match(bad({ ...plan, items: items.map((it) => (it === open ? { ...it, why: { ...it.why, gameplay: ['别的'] } } : it)) }), /不在 plan\.why\.gameplays/);
  assert.match(bad({ ...plan, items: items.map((it) => (it === open ? { ...it, why: { ...it.why, foundation: ['F99'] } } : it)) }), /F99/);
  assert.match(bad({ ...plan, items: items.map((it) => (it === open ? { ...it, why: { ...it.why, dropped: '' } } : it)) }), /why\.dropped/);
  // a finished item with no record of what it took
  assert.match(bad({ ...plan, items: items.map((it) => (it.id === 'W2.2' ? { ...it, spent: undefined } : it)) }), /W2\.2 完成了，但没记用时和用量/);
});
