// The wish pipeline end to end, offline: a scripted provider answers with
// Spark Courier (or a broken copy of it); no browser gate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tempDir } from './helpers.js';
import { createWishService } from '../src/wish/index.js';
import { createWishStore } from '../src/wish/store.js';
import { startWishServer } from '../src/web/server.js';
import { getFamily } from '../src/families/index.js';
import { normalizeAnswer, normalizeLevel } from '../src/families/grid/normalize.js';
import { createMockProvider } from '../src/providers/mock.js';
import { git } from '../src/core/git.js';
import { writeJson } from '../src/core/util.js';

const grid = getFamily('grid');
const good = await grid.exampleAnswer();
const broken = { ...good, logic_js: `${good.logic_js}\nexport const roll = () => Math.random();\n` };
const renamed = (title) => ({ ...good, title });

async function service(script, opts = {}) {
  const provider = createMockProvider({ script, costPerCall: 0.01, currency: 'CNY' });
  const home = await tempDir('glf-wish-');
  return { provider, home, svc: createWishService({ home, provider, browser: false, attempts: 3, family: 'grid', ...opts }) };
}

test('normalize: pads short rows, walls the border, keeps one S and one E', () => {
  const { level, fixes } = normalizeLevel({ grid: ['#####', '#S.E', '#.S.#', '.E..#', '#####'] });
  assert.equal(new Set(level.grid.map((r) => r.length)).size, 1);
  const all = level.grid.join('');
  assert.equal(all.match(/S/g).length, 1);
  assert.equal(all.match(/E/g).length, 1);
  assert.ok(level.grid[0].split('').every((c) => c === '#'));
  assert.ok(level.grid.every((r) => r[0] === '#' && r.at(-1) === '#'));
  assert.equal(fixes.length, 4); // padded, wrapped, extra S, extra E
});

test('normalize: clamps defaults into the schema range and unwraps params', () => {
  const schema = { params: { speed: { type: 'int', min: 60, max: 260 }, n: { type: 'int', min: 1, max: 9 } } };
  const ans = { ...good, params_schema_json: JSON.stringify(schema), params_json: JSON.stringify({ params: { speed: 400, n: 3.4 } }) };
  const { answer, fixes } = normalizeAnswer(ans);
  assert.deepEqual(JSON.parse(answer.params_json), { speed: 260, n: 3 });
  assert.equal(fixes.length, 3);
  assert.deepEqual(normalizeAnswer(good).fixes, []); // a good answer is left alone
});

test('a wish becomes version 1: a tagged commit and a build a player can open', async () => {
  const { svc } = await service([good]);
  const created = await svc.create('  躲开巡逻的狗，偷光骨头  ');
  assert.equal(created.text, '躲开巡逻的狗，偷光骨头');
  const w = await svc.wait(created.id);
  assert.equal(w.status, 'ready', JSON.stringify(w.error));
  assert.equal(w.current, 1);
  const v1 = w.versions[0];
  assert.equal(v1.title, good.title);
  assert.equal(v1.attempts, 1);
  assert.equal(v1.cost, 0.01);
  const dir = await svc.buildDir(w.id, 1);
  assert.ok(existsSync(path.join(dir, 'index.html')));
  assert.ok(existsSync(path.join(dir, 'config.js')));
  const projectDir = svc.store.projectDir(w.id);
  assert.match(git(projectDir, ['tag', '-l', 'wish/*']), /wish\/v1/);
  assert.equal(git(projectDir, ['status', '--porcelain']), '');
  const types = (await svc.events(w.id)).map((e) => e.type);
  assert.equal(types[0], 'wish');
  assert.equal(types.at(-1), 'ready');
});

test('a rejected answer goes back to the model with the problems', async () => {
  const { svc, provider } = await service((req, i) => (i === 0 ? broken : good));
  const prompts = [];
  const orig = provider.json.bind(provider);
  provider.json = (req) => { prompts.push(req.prompt); return orig(req); };
  const w = await svc.wait((await svc.create('会滚骰子的游戏')).id);
  assert.equal(w.status, 'ready');
  assert.equal(w.versions[0].attempts, 2);
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /previous attempt was rejected/);
  assert.match(prompts[1], /Math\.random/);
  const problems = (await svc.events(w.id)).filter((e) => e.type === 'problems');
  assert.equal(problems.length, 1);
  assert.equal(problems[0].stage, 'build');
});

test('another wish changes the game; a failed change keeps the last version', async () => {
  let mode = 'good';
  const { svc } = await service((req, i) => (i === 0 ? good : mode === 'good' ? renamed('慢狗版') : broken), { attempts: 2 });
  const { id } = await svc.create('躲开巡逻的狗');
  await svc.wait(id);

  await svc.revise(id, '狗慢一点');
  let w = await svc.wait(id);
  assert.equal(w.current, 2);
  assert.equal(w.versions[1].kind, 'revise');
  assert.equal(w.versions[1].title, '慢狗版');
  const projectDir = svc.store.projectDir(id);
  assert.match(git(projectDir, ['tag', '-l', 'wish/*']), /wish\/v2/);

  mode = 'broken';
  await svc.revise(id, '加一个骰子');
  w = await svc.wait(id);
  assert.equal(w.status, 'ready');
  assert.equal(w.current, 2);
  assert.equal(w.versions.length, 2);
  assert.equal(w.error.kind, 'revise');
  assert.equal(w.error.attempts, 2);
  assert.ok(w.error.problems.some((p) => /Math\.random/.test(p)));
  // the project is back at v2: no half-written files
  assert.equal(git(projectDir, ['status', '--porcelain']), '');
  assert.equal(JSON.parse(git(projectDir, ['show', 'HEAD:game.json'])).title, '慢狗版');
});

test('the change prompt carries the current game and the earlier wishes', async () => {
  const prompts = [];
  const { svc, provider } = await service([good]);
  const orig = provider.json.bind(provider);
  provider.json = (req) => { prompts.push(req.prompt); return orig(req); };
  const { id } = await svc.create('第一句愿望');
  await svc.wait(id);
  await svc.revise(id, '第二句愿望');
  await svc.wait(id);
  assert.match(prompts[0], /## Idea\n第一句愿望/);
  assert.match(prompts[1], /What the player asked for so far[\s\S]*1\. 第一句愿望/);
  assert.match(prompts[1], /## The current game/);
  assert.match(prompts[1], /## The player's new wish\n第二句愿望/);
  assert.doesNotMatch(prompts[1], /Example of a complete game/);
});

test('one job per wish: a change waits for the running job; retry only without a version', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const { svc, provider } = await service([good]);
  const orig = provider.json.bind(provider);
  provider.json = async (req) => { await gate; return orig(req); };
  const { id } = await svc.create('慢慢做');
  await assert.rejects(svc.revise(id, '改一下'), { code: 'WISH_BUSY' });
  await assert.rejects(svc.retry(id), { code: 'WISH_BUSY' });
  release();
  await svc.wait(id);
  await assert.rejects(svc.retry(id), { code: 'HAS_VERSION' });
  await assert.rejects(svc.create('   '), { code: 'EMPTY_WISH' });
  await assert.rejects(svc.create('长'.repeat(501)), { code: 'WISH_TOO_LONG' });
  await assert.rejects(svc.revise('../../etc', 'x'), { code: 'BAD_WISH_ID' });
});

test('a failed wish can be retried; a job whose process died reads as interrupted', async () => {
  let ok = false;
  const { svc, home } = await service(() => (ok ? good : broken), { attempts: 1 });
  const { id } = await svc.create('第一次会失败');
  let w = await svc.wait(id);
  assert.equal(w.status, 'failed');
  ok = true;
  await svc.retry(id);
  w = await svc.wait(id);
  assert.equal(w.status, 'ready');
  assert.equal(w.current, 1);

  // a wish left "working" by a process that is gone
  const dead = spawnSync(process.execPath, ['-e', '0']).pid;
  const store = createWishStore(home);
  const orphan = await store.create({ text: '做到一半', family: 'grid', job: { kind: 'create', text: '做到一半', stage: 'generating', attempt: 1, pid: dead } });
  await writeJson(path.join(store.dirOf(orphan.id), 'wish.json'), { ...orphan, status: 'working' });
  const settled = await svc.get(orphan.id);
  assert.equal(settled.status, 'failed');
  assert.match(settled.error.problems[0], /interrupted/);
});

test('web API: wish, follow progress, play the build; cross-origin and bad input refused', async () => {
  const { svc } = await service([good]);
  const server = await startWishServer({ service: svc });
  try {
    const call = (p, opts = {}) => fetch(new URL(p, server.url), { ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
    const page = await call('/');
    assert.equal(page.status, 200);
    assert.match(await page.text(), /许愿玩游戏/);
    for (const p of ['/app.js', '/design.js', '/map.js']) {
      const r = await call(p);
      assert.equal(r.status, 200, p);
      assert.match(r.headers.get('content-type') || '', /javascript/, p);
    }

    assert.equal((await call('/api/wishes', { method: 'POST', body: JSON.stringify({ text: '' }) })).status, 400);
    assert.equal((await call('/api/wishes', { method: 'POST', body: JSON.stringify({ text: 'x' }), headers: { origin: 'http://evil.example' } })).status, 403);

    const res = await call('/api/wishes', { method: 'POST', body: JSON.stringify({ text: '黑暗迷宫' }) });
    assert.equal(res.status, 202);
    const { wish } = await res.json();
    assert.equal(wish.status, 'queued');
    assert.equal('pid' in wish.job, false); // the page never sees process ids
    await svc.wait(wish.id);

    const detail = await (await call(`/api/wishes/${wish.id}`)).json();
    assert.equal(detail.wish.status, 'ready');
    assert.equal(detail.wish.title, good.title);
    assert.ok(detail.events.length >= 3);
    const again = await (await call(`/api/wishes/${wish.id}?after=${detail.next}`)).json();
    assert.deepEqual(again.events, []);

    assert.ok('check' in detail.wish.versions[0]); // the design tab reads the check summary from here
    const playUrl = detail.wish.versions[0].play;
    const game = await call(playUrl);
    assert.equal(game.status, 200);
    assert.equal(game.headers.get('access-control-allow-origin'), '*');
    assert.match(await game.text(), /<canvas/);
    assert.equal((await call(playUrl.replace('index.html', 'main.js'))).status, 200);
    assert.equal((await call(playUrl.replace('index.html', '..%2F..%2Fwish.json'))).status, 403);
    assert.equal((await call(`/play/${wish.id}/v9/index.html`)).status, 404);

    const list = await (await call('/api/wishes')).json();
    assert.equal(list.wishes.length, 1);
    assert.equal((await call(`/api/wishes/${wish.id}/retry`, { method: 'POST', body: '{}' })).status, 409);
    assert.equal((await call('/api/wishes/not-a-wish')).status, 404);
  } finally {
    await server.close();
  }
});

test('web API: the examples kept in the repository play without a key', async () => {
  const { svc } = await service([good]);
  const server = await startWishServer({ service: svc, exampleBuilds: path.join(await tempDir('glf-ex-'), 'builds') });
  try {
    const call = (p) => fetch(new URL(p, server.url));
    const { examples } = await (await call('/api/examples')).json();
    assert.deepEqual(examples.map((e) => e.id), ['xilu', 'liushajing', 'rongchao', 'bingchao', 'baolu', 'shahai', 'huoliu', 'liaoyuan']);
    for (const e of examples) {
      assert.equal(e.example, true);
      assert.equal(e.status, 'ready');
      assert.ok(e.title && e.text && e.versions[0].play.startsWith(`/examples/${e.id}/`));
      assert.equal('dir' in e, false); // no file paths on the page
    }
    assert.equal(examples[0].by, 'deepseek');
    assert.equal(examples.at(-1).by, 'hand');
    assert.match(examples.at(-1).controls || '', /J 攻击/, 'the hand-written hero game lists the kit keys');
    assert.ok(examples[0].versions[0].check?.reach, 'a made example carries its check summary');

    const one = await (await call('/api/examples/bingchao')).json();
    assert.equal(one.wish.title, '冰潮送热');
    assert.ok(one.events.some((e) => e.type === 'usage'), 'the log of how it was made');
    assert.ok(one.events.some((e) => e.type === 'ready'));
    assert.equal((await call('/api/examples/nope')).status, 404);
    assert.equal((await call('/api/examples/..%2Fwishes')).status, 404);

    const page = await call('/examples/shahai/index.html');
    assert.equal(page.status, 200);
    assert.equal(page.headers.get('access-control-allow-origin'), '*');
    assert.match(await page.text(), /<canvas/);
    for (const f of ['world.json', 'design.json', 'engine/index.js', 'config.js']) assert.equal((await call(`/examples/shahai/${f}`)).status, 200, f);
    assert.equal((await call('/examples/liaoyuan/index.html')).status, 200);
    assert.equal((await call('/examples/shahai/..%2F..%2Fpackage.json')).status, 403);
    assert.equal((await call('/examples/nope/index.html')).status, 404);
  } finally {
    await server.close();
  }
});
