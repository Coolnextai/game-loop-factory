// Adversarial tests for the checks themselves. These values describe archived
// recordings. They are never thresholds for another game or a verdict on fun.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { auditVersion, recording } from '../scripts/experience-audit.mjs';
import { verifyReceipt, inspectReceipt } from '../scripts/review-receipt.mjs';
import { firstGeneration } from '../src/act/first.js';
import { FIRST_STARTERS } from '../src/act/first-example.js';
import { partsOf, withParts } from '../src/act/parts.js';
import { reviewExperience } from '../src/act/experience.js';
import { firstPrompt, remake } from '../src/act/remake.js';
import { requestedExperiences } from '../src/act/plays.js';
import { createWork } from '../platform/src/works.js';

await R.init();
const get = (report, id) => report.items.find((r) => r.id === id);
const field = recording('field');
const [original, followUp, current] = field;
const s = current.game.camp;

test('real saved replies and both real edits reproduce the same nine works, respecting deliberate omissions', () => {
  const arena = recording('arena');
  const hills = recording('hills');
  assert.equal(new Set([...field, ...arena, ...hills].map((x) => x.fingerprint)).size, 9);
  for (const { game } of arena) {
    const r = reviewExperience(game.camp);
    assert.ok(get(r, 'defence'));
    for (const id of ['inventory', 'capture', 'explore', 'together']) assert.equal(get(r, id), undefined);
  }
  for (const { game } of hills) {
    const r = reviewExperience(game.camp);
    assert.ok(get(r, 'explore'));
    assert.equal(get(r, 'nextNight'), undefined);
    assert.equal(get(r, 'together'), undefined);
  }
  const parts = partsOf(s.name, current.game);
  assert.ok(parts.find((r) => r.id === 'goods').experiences.includes('随身物品'));
  assert.ok(parts.find((r) => r.id === 'line').experiences.includes('伙伴与守夜'));
  assert.ok(!partsOf(arena[0].game.camp.name, arena[0].game).some((r) => r.experiences.includes('随身物品')));
});

test('original + two edits: let a catch expire, catch again, reopen the actual menu and pay through its button', () => {
  for (const row of field) {
    const { review, evidence, limits } = auditVersion(row);
    assert.deepEqual(limits, []);
    const j = evidence.journey;
    const attempt = j.timeline[0];
    assert.equal(j.caught, 1);
    assert.equal(attempt.missed, 1);
    assert.equal(attempt.retry.hp, 1);
    assert.equal(attempt.retry.hits, 1);
    assert.ok(attempt.wokeAt < attempt.dazedAt && attempt.dazedAt < attempt.joinedAt);
    assert.equal(get(review, 'capture').status, 'risk');
    assert.equal(get(review, 'explore').status, 'risk');
    assert.equal(get(review, 'inventory').status, 'gap');
    assert.equal(j.management.action, 'orders');
    assert.equal(j.management.catalog, 0);
    assert.equal(j.management.equipped, null);
    assert.equal(get(review, 'profile').status, 'gap');
    assert.match(get(review, 'profile').fact, /生命、经验、当前伤害.*培养一级.*出手间隔.*返回图鉴/);
    const { before, after } = j.management.training;
    assert.ok(after.lv > before.lv && after.gold < before.gold && after.dmg > before.dmg);
    assert.equal(get(review, 'training').status, 'risk');
    for (const id of ['nextNight', 'together', 'defence']) assert.equal(get(review, id).status, 'unknown', id);
    if (row === original) assert.match(review.changes.join(' '), /60 改为 160.*80 改为 110/);
    else assert.deepEqual(review.changes, []);
  }
});

test('large and decorated can still be empty. Changing the title cannot change the inspection', () => {
  const scene = { ...s, title: '未命名', pieces: s.pieces.map((p) => p.kind === 'terrain' ? { ...p, size: [180, 184] } : p) };
  const explore = () => get(reviewExperience(scene), 'explore');
  scene.pieces.push({ kind: 'label', text: '宝箱' }, { kind: 'chest', phase: 'night' }, { kind: 'sign', text: '向东走' });
  assert.equal(explore().status, 'risk');
  scene.pieces.push({ kind: 'pickup', item: 'wood' });
  assert.equal(explore().status, 'observed');
  assert.match(explore().fact, /尚未验证/);
  scene.pieces.pop();
  assert.equal(explore().status, 'risk');
});

test('removing the entry, burying the same attributes, or raising only a level is detected independently', () => {
  const full = { hasBag: true, weapon: '刀', equipped: 'knife', action: 'bag', label: '背包',
    detail: { title: '伙伴', about: '30/32 血 · 经验 1/4 · 当前伤害 3 · 2 秒一次', options: [] },
    training: { available: true, before: { lv: 1, gold: 25, hpMax: 32, dmg: 3, every: 2 },
      after: { lv: 2, gold: 0, hpMax: 40, dmg: 3.75, every: 2 } } };
  const inspect = (id, patch) => get(reviewExperience(s, { journey: { caught: 1, management: { ...full, ...patch } } }), id);
  assert.equal(inspect('inventory').status, 'observed');
  assert.equal(inspect('inventory', { action: null, label: null }).status, 'gap');
  assert.equal(inspect('inventory', { equipped: null }).status, 'gap');
  assert.equal(inspect('profile').status, 'observed');
  assert.equal(inspect('profile', { detail: null }).status, 'gap');
  const detail = { title: '伙伴', options: [{ name: '返回', text: full.detail.about }] };
  assert.equal(inspect('profile', { detail }).status, 'gap');
  const { before } = full.training;
  assert.notEqual(inspect('training').status, 'gap');
  const training = { available: true, before, after: { ...before, lv: 2, gold: 0 } };
  assert.equal(inspect('training', { training }).status, 'gap');
});

test('an explicit wish survives omission by the generator, edit preview, and switching off a part', async () => {
  const data = FIRST_STARTERS.find((r) => r.data.pets?.tracking === 'exact').data;
  const expected = ['explore', 'defence'];
  let calls = 0;
  const r = await firstGeneration(R, '试一下', { expected, answer: async (messages) => {
    calls++;
    assert.match(messages[0].content, /创作者特别希望保留.*探索.*布防/);
    return structuredClone(data);
  } });
  assert.equal(calls, 1);
  assert.ok(r.game, r.why);
  assert.ok(expected.every((id) => get(r.experience, id)?.status === 'gap'));
  const before = withParts(s);
  const after = withParts(s, { pets: false });
  const changed = reviewExperience(after, {}, { before, expected: ['explore'] });
  assert.equal(get(changed, 'explore').status, 'gap');
  assert.match(changed.changes.join(' '), /探索.*收服/);
  assert.throws(() => reviewExperience(after, {}, { expected: ['not-a-moment'] }));
  const edits = { firstReport: { expected } };
  assert.match(firstPrompt(s.name, original.game, followUp.wish, { edits }), /首版希望保留.*探索/);
  const changes = JSON.parse(fs.readFileSync(new URL('../docs/data/acceptance/field.json', import.meta.url))).edits[0].changes;
  const draft = await remake(R, s.name, original.game, followUp.wish, { answer: async () => ({ changes }), edits });
  assert.ok(draft.game, draft.why);
  assert.ok(get(draft.experience, 'explore').expected);
  assert.equal(get(draft.experience, 'profile').status, 'unknown');
});

test('a fork keeps the chosen moments, without presenting the earlier run as current', () => {
  const data = new Map();
  const store = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  const source = { history: [], firstReport: { expected: ['explore'], experience: reviewExperience(s) } };
  const fork = createWork(store, s.name, '分支', current.game, { source });
  assert.ok(fork.edits, fork.why);
  assert.equal(fork.edits.firstReport, undefined);
  assert.deepEqual(requestedExperiences(fork.edits).map((e) => e.id), ['explore']);
});

test('the historical failure remains reproducible from night rows, not a manually assigned label', () => {
  const { results } = JSON.parse(fs.readFileSync(new URL('../docs/data/acceptance/field-review.json', import.meta.url)));
  const [r] = results;
  const record = { work: r.title, version: r.revision, checks: current.checks };
  assert.equal(verifyReceipt(results, record).row, r);
  assert.equal(r.fingerprint, current.fingerprint);
  assert.equal(r.version, 2);
  assert.deepEqual(reviewExperience(s, r.evidence, { expected: current.checks, before: current.before }), r.review);
  const { towers, baseline, trained } = r.evidence;
  assert.deepEqual(towers.map((x) => x.guard === s.line.guard.hp), [true, true, true, true, true, true, false, false, false]);
  assert.equal(towers.at(-1).held, false);
  assert.ok(towers.every((x) => x.put === 5 && !x.pet));
  assert.equal(baseline.length, 10);
  assert.equal(trained.length, 10);
  for (const [i, x] of baseline.entries()) {
    const y = trained[i];
    assert.ok(x.held && y.held && x.pet.id === y.pet.id && x.pet.post === y.pet.post);
    assert.deepEqual(x.tree, y.tree);
    assert.ok(x.put === 4 && y.put === 4 && !x.spent.pets && y.spent.pets === 25);
    assert.equal(x.spent.build, y.spent.build);
    assert.equal(x.spent.upgrade, y.spent.upgrade);
  }
  assert.ok(baseline.some((x, i) => x.guard !== trained[i].guard));
  assert.deepEqual([baseline.at(-1).pet.lv, trained.at(-1).pet.lv], [35, 47]);
  const reasons = inspectReceipt(results, record).join(' ');
  assert.match(reasons, /布防风险.*下一夜风险|下一夜风险.*布防风险/);
  assert.match(reasons, /查看伙伴缺失/);
  assert.match(reasons, /随身物品缺失/);
  assert.match(reasons, /培养风险/);
  assert.equal(get(r.review, 'together').status, 'observed');
});
