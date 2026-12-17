// Continuous editing without a paid API call. The solver, saves, old links and game data are real.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { gameOf, apply, remakeAndKeep, remake, keepChanges, firstPrompt } from '../src/act/remake.js';
import { readEdits, editKey, commitEdits, undoLast, addEdit, writeEdits } from '../src/act/edit.js';
import { saveKey } from '../src/act/save.js';
import { createWork, workList, asWork, workFile, parseWork } from '../platform/src/works.js';
import { makeBlind, readBlind, blindGame, openVersion, versionOf } from '../platform/src/versions.js';
import { buildLevel } from '../src/act/level.js';
import { campaignNights, runMap } from '../src/act/campaign.js';
import { deflateRawSync } from 'node:zlib';

await R.init();
const load = async (id) => JSON.parse(fs.readFileSync(new URL('../src/act/levels/' + id + '.json', import.meta.url)));
const game = await gameOf('oasis', load);
const project = { name: '沙泉守卫', id: 'oasis', game: 'oasis', level: 'oasis', play: 'act/?level=oasis' };
const rename = (name) => ({ op: 'rename', level: 'oasis2', name });
const wave = (budget) => ({ op: 'wave', level: 'oasis2', n: 1, budget });
function memory() {
  const map = new Map();
  return { get length() { return map.size; }, key: (i) => [...map.keys()][i], getItem: (k) => map.get(k) ?? null,
    setItem(k, v) { if (this.full) throw new Error('quota'); map.set(k, v); },
    removeItem(k) { if (this.full) throw new Error('quota'); map.delete(k); } };
}

test('review: retry an unrelated, empty, or out-of-scope answer and keep only what really changed', async () => {
  const q = '只改盐湖第一波，第四夜容易一点';
  const bad = [[rename('偏题')], [wave(game.dungeons.oasis2.waves.table[0].budget)],
    [{ ...wave(6), level: 'oasis' }], [{ ...wave(6), n: 2 }], [wave(3)]];
  let times = 0;
  const r = await remake(R, 'oasis', game, q, {
    rounds: 4, answer: async (messages) => {
      if (times) assert.match(messages.at(-1).content, [/外观/, /没有变化/, /还改了/, /波次/][times - 1]);
      return { changes: bad[times++], said: ['乱写的回复'] };
    },
  });
  assert.equal(r.why, undefined, r.why);
  assert.equal(r.calls, 5);
  assert.equal(r.game.dungeons.oasis2.waves.table[0].budget, 3);
  assert.deepEqual(r.game.camp, game.camp);
  assert.ok(!r.said.join().includes('乱写'));
  const frame = buildLevel(r.game.dungeons.oasis2);
  assert.ok(frame.foes.filter((x) => x.wave === 1).every((x) => x.lane));
});

test('the next request includes decisions and gaps, undo and a new branch forget the discarded idea', async () => {
  const store = memory();
  const made = createWork(store, 'oasis', '分支', game, { brief: '全程不改变人物的外观' });
  const as = made.work.id;
  const first = '盐湖叫云顶，记住这里不要下雪，还要种果树';
  const r = await remakeAndKeep(R, store, 'oasis', game, [], first,
    { as, answer: () => ({ changes: [rename('云顶')], cannot: ['这里还不能种果树'] }) });
  assert.ifError(r.why);
  const e = readEdits(store, as);
  let approved;
  const reject = await remakeAndKeep(R, store, 'oasis', e.game, e.history, '再改第一波', { as,
    answer: (messages) => {
      const prompt = messages[1].content;
      for (const phrase of [first, '全程不改变人物的外观', '这里还不能种果树']) assert.ok(prompt.includes(phrase));
      return { changes: [wave(3)] };
    },
    review: (words) => { approved = words; return false; },
  });
  assert.match(approved, /云顶.*\n.*第 1 波/);
  assert.match(reject.why, /取消/);
  assert.deepEqual(readEdits(store, as), e);
  assert.equal(undoLast(store, as).text, first);
  const again = readEdits(store, as);
  assert.deepEqual(again.game, game);
  assert.equal(again.work.name, '分支');
  const branch = await remakeAndKeep(R, store, 'oasis', game, [], '盐湖改名星岸', { as,
    answer: (messages) => {
      assert.doesNotMatch(messages[1].content, /云顶|种果树/);
      assert.match(messages[1].content, /全程不改变人物的外观/);
      return { changes: [rename('星岸')] };
    },
  });
  assert.ifError(branch.why);
  assert.equal(readEdits(store, as).game.dungeons.oasis2.title, '星岸');
});

test('a late response cannot overwrite a different edit of the same length, nor claim success on quota errors', async () => {
  const store = memory();
  const a = createWork(store, 'oasis', '并发', game);
  const as = a.work.id;
  const r = await remakeAndKeep(R, store, 'oasis', game, [], '改名', {
    as, answer: () => {
      writeEdits(store, as, { ...a.edits, brief: '现在保留原名' });
      return { changes: [rename('过期')] };
    },
  });
  assert.match(r.why, /别处改过/);
  const saved = readEdits(store, as);
  assert.equal(saved.brief, '现在保留原名');
  assert.deepEqual(saved.game, game);
  store.full = true;
  const unchanged = keepChanges(R, store, 'oasis', game, [], [rename('不应写入')], { as });
  assert.match(unchanged.why, /没能保存/);
  assert.deepEqual(readEdits(store, as), saved);
  assert.ok(openVersion(store, project.play, as, game).why);
  assert.ok(createWork(store, 'oasis', '存不下', game).why);
  assert.equal(workList(store).length, 1);
});

test('work copies, comparisons, files and player progress use distinct slots; bad imports do not become works', async () => {
  const store = memory();
  const a = createWork(store, 'oasis', '蓝', game, { brief: '只给作者看的愿望' });
  const b = createWork(store, 'oasis', '紫', game);
  const p = asWork(project, a.work);
  const result = apply('oasis', game, [rename('星河')]);
  assert.ifError(commitEdits(store, p.game, a.edits, { ...a.edits, game: result.game }).why);
  store.setItem(saveKey(p.game), '仅保留在玩家设备上的进度');
  store.setItem('credential', '仅保留在本机的调用凭证');
  const v = openVersion(store, p.play, p.game, result.game);
  const q = new URL(v.src, 'http://localhost').searchParams;
  assert.deepEqual(q.getAll('as'), [v.as]);
  assert.notEqual(v.as, p.game);
  assert.deepEqual(readEdits(store, b.work.id).game, game);
  assert.equal(workList(store).length, 2);
  const { body } = workFile(p, result.game, 'old');
  assert.doesNotMatch(body, /调用凭证|玩家设备|只给作者|history|glf-save/);
  const opened = parseWork(body);
  assert.deepEqual(opened.game, result.game);
  const imported = createWork(store, opened.base, opened.name, opened.game, { imported: true });
  assert.equal(store.getItem(saveKey(imported.work.id)), null);
  assert.equal(readEdits(store, imported.work.id).game.dungeons.oasis2.title, '星河');
  assert.equal(workList(store).length, 3);
  for (const f of [null, {}, { ...JSON.parse(body), v: 99 }, { ...JSON.parse(body), game: { camp: game.camp, dungeons: {} } }]) assert.ok(parseWork(JSON.stringify(f)).why);
  assert.ok(parseWork(body.replace('"camp":{', '"camp":{"__proto__":{},')).why);
  for (const id of ['ranch', 'snowpost', 'harbor']) {
    const other = await gameOf(id, load);
    assert.deepEqual(parseWork(workFile({ name: id, id }, other).body).game, other);
  }
});

test('a long work keeps intent, undo stops at the retained snapshot, and new blind links detect drift', async () => {
  const store = memory();
  const as = 'oasis';
  let e = null;
  for (let i = 1; i <= 23; i++) {
    const changes = [rename('星湖' + i)];
    const prev = e?.game || game;
    const a = apply(as, prev, changes);
    const text = i === 1 ? '最初的愿望' : i === 2 ? '始终保留我选的武器' : '改名' + i;
    assert.ifError(addEdit(store, as, e, prev, e?.history || [], { text, said: a.said, changes }, a.game).why);
    e = readEdits(store, as);
  }
  assert.equal(e.history.length, 20);
  assert.equal(e.earlier.length, 3);
  const context = firstPrompt(as, e.game, '接着改', { edits: e });
  assert.match(context, /最初的愿望/); assert.match(context, /始终保留我选的武器/);
  const { hash, test: t } = await makeBlind(project, e, [1, 20]);
  const body = await readBlind(hash);
  assert.equal(body.v, 2);
  for (const side of ['a', 'b']) assert.deepEqual((await blindGame(body, side, load)).game, versionOf(e, t[side].k));
  const drift = await blindGame(body, 'a', async (id) => ({ ...await load(id), about: '后来变了' }));
  assert.match(drift.why, /底稿/);
  body.end.a = 'wrong';
  assert.match((await blindGame(body, 'a', load)).why, /还原/);
  const old = { v: 1, p: 'oasis', id: 'old01', a: [], b: [[rename('以前的版本')]] };
  const legacy = await readBlind('t=' + deflateRawSync(JSON.stringify(old)).toString('base64url'));
  assert.equal((await blindGame(legacy, 'b', load)).game.dungeons.oasis2.title, '以前的版本');
  store.full = true;
  assert.ok(undoLast(store, as).why);
  store.full = false;
  for (let i = 0; i < 20; i++) assert.ifError(undoLast(store, as).why);
  assert.deepEqual(readEdits(store, as).game, versionOf(e, 0));
  assert.ok(undoLast(store, as).why);
  assert.ok(store.getItem(editKey(as)));
});

test('changing one color keeps the rest and the collision shapes; incompatible targets fail', () => {
  const c = { op: 'theme', levels: ['oasis'], colors: { grass: '#ffeeee' } };
  const a = apply('oasis', game, [c]);
  assert.deepEqual(a.game.camp.theme.colors, { ...game.camp.theme.colors, ...c.colors });
  assert.deepEqual(a.game.camp.pieces, game.camp.pieces);
  assert.deepEqual(a.game.dungeons, game.dungeons);
  assert.ok(apply('oasis', game, [{ op: 'set', of: 'foe', level: 'oasis', id: 'oasis2|raider', k: 'hp', v: 5 }]).why);
});

test('a numbered night selects the same map for editing and for play; imported versions stand on their own', async () => {
  const nights = campaignNights('oasis', game);
  assert.equal(nights[1].start, 4);
  for (let won = 0; won < 10; won++) {
    assert.equal(await runMap('oasis', won, load), nights.find((m) => won + 1 >= m.start && (!m.end || won + 1 <= m.end)).id);
  }
  const bad = await remake(R, 'oasis', game, '第四夜容易一点', { rounds: 0, answer: () => ({ changes: [{ ...wave(2), level: 'oasis' }] }) });
  assert.match(bad.why, /oasis2/);
  const store = memory();
  const start = apply('oasis', game, [rename('当时的地图')]).game;
  const w = createWork(store, 'oasis', '独立导入', start, { imported: true });
  const a = apply('oasis', start, [wave(5)]);
  const p = asWork(project, w.work);
  assert.ifError(addEdit(store, p.id, w.edits, start, [], { text: '更简单', changes: [wave(5)], said: a.said }, a.game).why);
  const e = readEdits(store, p.id);
  const { hash, test: t } = await makeBlind(p, e, [0, 1]);
  const body = await readBlind(hash);
  for (const side of ['a', 'b']) {
    const result = await blindGame(body, side, () => assert.fail('an imported snapshot never fetches a replacement'));
    assert.ifError(result.why);
    assert.deepEqual(result.game, versionOf(e, t[side].k));
  }
});
