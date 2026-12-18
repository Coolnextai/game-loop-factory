// Two consecutive releases on the same origin. Keep Chromium's HTTP cache on.
// node scripts/release-check.mjs /tmp/glf-site   (a platform-build.mjs output)
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { apply } from '../src/act/remake.js';
import { makeBlind } from '../platform/src/versions.js';

const { chromium } = await import('playwright').catch(() =>
  createRequire(import.meta.url)(path.join(execSync('npm root -g').toString().trim(), 'playwright')));
if (!process.argv[2]) throw new Error('请给出打包好的整站目录');
const root = path.resolve(process.argv[2]);
const read = async (file) => JSON.parse(await fs.readFile(path.join(root, file), 'utf8'));
const stamp = await read('act/build.json');
assert.equal((await read('studio/data.json')).commit, stamp.commit + (stamp.dirty ? '+' : ''));
const types = { '.woff2': 'font/woff2', '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png' };
const requests = [];
let revision = 1;
const server = http.createServer(async (req, res) => {
  const { pathname, searchParams } = new URL(req.url, 'http://localhost/');
  const file = pathname.slice(1) + (pathname.endsWith('/') ? 'index.html' : '');
  if (!path.resolve(root, file).startsWith(root + path.sep)) return res.writeHead(403).end();
  requests.push({ revision, file, tag: searchParams.get('v') });
  try {
    let data = await fs.readFile(path.join(root, file));
    if (file === 'act/build.json') data = JSON.stringify({ ...stamp, commit: 'release' + revision });
    if (file === 'studio/data.json') {
      const studio = JSON.parse(data);
      studio.commit = 'release' + revision;
      studio.projects.find((p) => p.id === 'beacon').name = '测试兽谷' + revision;
      data = JSON.stringify(studio);
    }
    if (file === 'act/levels/beacon.json') {
      const level = JSON.parse(data);
      level.start.gold = 90 + revision;
      data = JSON.stringify(level);
    }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'public, max-age=600' }).end(data);
  } catch { res.writeHead(404).end(); }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const home = `http://127.0.0.1:${server.address().port}/`;
let browser;
try {
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1220, height: 850 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const works = [];
  for (revision = 1; revision <= 2; revision++) {
    await page.goto(home);
    await page.getByRole('tab', { name: '说个想法' }).click();
    await page.getByRole('button', { name: '测试兽谷' + revision, exact: true }).waitFor();
    await page.locator('.starter button').filter({ hasText: '冰珠守谷' }).click();
    await page.waitForFunction(() => document.querySelector('iframe.game')?.contentWindow?.__act?.ready, null, { timeout: 60000 });
    const state = await page.evaluate(() => {
      const w = document.querySelector('iframe.game').contentWindow.__act;
      const id = new URLSearchParams(location.search).get('p');
      return { id, commit: w.build.commit, gold: w.world.state.wallet.gold, splash: w.level.pets.kinds.bell.skills[0].splash };
    });
    assert.match(state.id, /~work-/);
    assert.equal(state.commit, 'release' + revision);
    assert.equal(state.gold, 90 + revision);
    assert.equal(state.splash, 5);
    works.push(state.id);
    for (const file of ['studio.css', 'studio.js', 'studio/data.json', 'studio-remake.js', 'studio/designs.json',
      'act/levels/beacon.json', 'act/main.js', 'act/style.css', 'act/anim/ual.json']) {
      assert.ok(requests.some((x) => x.revision === revision && x.file === file && x.tag?.startsWith('release' + revision + '-')), file);
    }
    console.log('检查了', state.commit, '启动金', state.gold, '冰珠范围', state.splash);
  }
  assert.notEqual(works[0], works[1]);
  const saved = await page.evaluate((ids) => ids.map((id) => JSON.parse(localStorage.getItem('glf-edit:' + id)).game), works);
  assert.deepEqual(saved.map((x) => x.camp.start.gold), [91, 92]);
  assert.equal(requests.filter((x) => x.file === 'act/launch.js').length, 1, 'the stable loader was actually served from cache');
  console.log('同一浏览器重开拿到新版本，两个作品各保留原来的启动金。');

  // Blind tests and the animation preview have independent entry pages. Give a
  // new browser context only the link, without access to the creator's saves.
  revision = 2;
  const before = saved[0];
  const changes = [{ op: 'set', of: 'skill', id: 'beacon|bell|hail', k: 'splash', v: 8 }];
  const { game } = apply('beacon', before, changes);
  const { hash, test } = await makeBlind({ id: works[0], base: 'beacon' }, {
    snapshot: true, game, history: [{ before, changes, text: '扩大冰珠' }],
  }, [0, 1]);
  assert.ok(hash);
  await page.close();
  const player = await browser.newPage();
  player.on('pageerror', (e) => errors.push(e.message));
  await player.goto(home + 'blind.html#' + hash);
  for (const side of ['a', 'b']) {
    if (side === 'b') await player.getByRole('button', { name: '版本 B', exact: true }).click();
    const frame = player.locator('iframe.game');
    await frame.waitFor();
    await player.waitForFunction((side) => {
      const f = document.querySelector('iframe.game');
      return f?.title === '版本 ' + side.toUpperCase() && f.contentWindow?.__act?.ready;
    }, side, { timeout: 60000 });
    assert.deepEqual(await frame.evaluate((el) => {
      const a = el.contentWindow.__act;
      return [a.build.commit, a.world.state.wallet.gold, a.level.pets.kinds.bell.skills[0].splash];
    }), ['release2', 91, test[side].k === 0 ? 5 : 8]);
  }
  await player.getByRole('button', { name: '差不多' }).click();
  await player.getByRole('button', { name: '选好了' }).click();
  await player.getByText(/GLF:/).first().waitFor();
  await player.goto(home + 'act/preview.html');
  await player.waitForFunction(() => !!window.__preview);
  assert.deepEqual(errors, []);
  console.log('新浏览器从链接打开两个版本、切换 5 米和 8 米、生成本地回执、打开预览通过。');
} finally {
  await browser?.close();
  server.close();
}
