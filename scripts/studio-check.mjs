// A real browser, worker, game and storage. Only the remote answer is supplied locally. No paid network calls.
// node scripts/platform-build.mjs /tmp/glf-site --serve 4600
// node scripts/studio-check.mjs http://127.0.0.1:4600/ [directory for screenshots]
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { API } from '../src/act/remake.js';

const { chromium, devices } = await import('playwright').catch(() =>
  createRequire(import.meta.url)(path.join(execSync('npm root -g').toString().trim(), 'playwright')));
const url = new URL(process.argv[2] || 'http://127.0.0.1:4600/');
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('请用本地创作台检查');
const out = process.argv[3];
if (out) await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const shots = async (p, key) => { if (out) await p.screenshot({ path: path.join(out, key + '.png') }); };
try {
  for (const [device, cfg] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['touch', devices['iPhone 13']]]) {
    const phone = device === 'touch';
    const ctx = await browser.newContext({ ...cfg, acceptDownloads: true });
    const errors = [];
    const prompts = [];
    const replies = [];
    const token = crypto.randomUUID();
    await ctx.route('**/*', async (route) => {
      const req = route.request();
      if (req.url() === API) {
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } });
        prompts.push(req.postDataJSON().messages[1].content);
        const body = replies.shift();
        if (!body) { errors.push('unexpected model call'); return route.abort(); }
        return route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: { choices: [{ message: { content: JSON.stringify(await body) } }] } });
      }
      if (new URL(req.url()).origin !== url.origin) return route.abort();
      return route.continue();
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(30000);
    p.on('pageerror', (e) => errors.push(e.message));
    const click = (el) => el[phone ? 'tap' : 'click']();
    const btn = (name) => p.getByRole('button', { name, exact: true });
    const item = async (name) => {
      await click(p.locator('button.proj'));
      await click(p.getByRole('menuitem', { name, exact: true }));
    };
    const talk = async () => { if (phone) await click(p.getByRole('tab', { name: '说一句改它' })); };
    const ready = async () => {
      await p.waitForFunction(() => document.querySelector('iframe.game')?.contentWindow?.__act?.ready, null, { timeout: 60000 });
      await p.waitForFunction(() => !document.querySelector('.working, .spin'));
      await p.waitForFunction(() => {
        const w = document.querySelector('iframe.game')?.contentWindow;
        const cover = w?.document.getElementById('curtain');
        return w?.__act?.ready && (!cover || w.getComputedStyle(cover).opacity === '0');
      });
    };
    const read = (slot) => p.evaluate((key) => JSON.parse(localStorage.getItem('glf-edit:' + key)), slot);
    const slot = () => p.evaluate(() => new URLSearchParams(location.search).get('p'));
    const send = async (text) => {
      await p.locator('.box-in textarea').fill(text);
      await click(btn('发送'));
    };
    try {
      const start = Date.now();
      await p.goto(new URL('?p=oasis', url).href);
      await ready();
      const first = Date.now() - start;
      await item('另存为我的作品');
      await p.getByLabel('作品名称').fill('夜航');
      await click(btn('另存并打开'));
      await btn('夜航').waitFor();
      await ready();
      const own = await slot();
      assert.match(own, /^oasis~work-/);
      await talk();
      await click(btn('创作方向'));
      await p.getByRole('textbox', { name: '创作方向' }).fill('保留弩塔和沙地颜色');
      await click(btn('保存方向'));
      await p.locator('dialog').waitFor({ state: 'detached' });
      replies.push({ changes: [{ op: 'rename', level: 'oasis2', name: '误改' }] }, { changes: [{ op: 'wave', level: 'oasis2', n: 1, budget: 5 }], cannot: ['尚未加入船'] });
      const t = Date.now();
      await send('只改盐湖第一波，容易一点，还想坐船');
      await p.locator('input[type=password]').fill(token);
      await click(btn('存'));
      await btn('应用改动').waitFor();
      const proposal = Date.now() - t;
      assert.equal(prompts.length, 2);
      assert.match(prompts[0], /保留弩塔和沙地颜色/);
      assert.match(await p.locator('.summary').innerText(), /尚未加入船/);
      assert.equal((await read(own)).history.length, 0);
      await shots(p, device + '-review');
      await click(btn('应用改动'));
      await btn('撤销这一句').waitFor();
      const saved = await read(own);
      assert.equal(saved.game.dungeons.oasis2.waves.table[0].budget, 5);
      assert.equal(await read('oasis'), null);
      await ready();
      await click(btn(phone ? '比' : '和改之前比').first());
      await p.locator('.side iframe').first().waitFor();
      const src = await p.locator('.side iframe').first().getAttribute('src');
      const preview = new URL(src, url).searchParams.getAll('as');
      assert.equal(preview.length, 1);
      assert.notEqual(preview[0], own);
      await click(btn('回到游戏'));
      await ready(); await talk();
      replies.push({ changes: [{ op: 'rename', level: 'oasis2', name: '未接受的版本' }] });
      await send('盐湖改名未接受的版本');
      await click(btn('保留原版'));
      assert.match(prompts.at(-1), /只改盐湖第一波/);
      assert.deepEqual(await read(own), saved);
      await click(btn('撤销这一句')); await ready();
      assert.equal((await read(own)).game.dungeons.oasis2.waves.table[0].budget, 7);
      replies.push({ changes: [{ op: 'rename', level: 'oasis2', name: '月牙湖' }] });
      await send('盐湖改名月牙湖');
      await click(btn('应用改动'));
      await btn('撤销这一句').waitFor();
      assert.doesNotMatch(prompts.at(-1), /未接受的版本|只改盐湖第一波/);
      await ready();
      const savedAgain = await read(own);
      assert.equal(savedAgain.game.dungeons.oasis2.title, '月牙湖');
      await item('导出作品');
      const pending = p.waitForEvent('download');
      await click(btn('下载作品'));
      const file = await pending;
      const text = await fs.readFile(await file.path(), 'utf8');
      assert.ok(!text.includes(token) && !text.includes('保留弩塔和沙地颜色') && !text.includes('history'));
      await item('导入作品');
      await p.locator('input[type=file]').setInputFiles({ name: 'piece.glf.json', mimeType: 'application/json', buffer: Buffer.from(text) });
      await click(btn('检查并导入'));
      await p.locator('dialog').waitFor({ state: 'detached' });
      await ready();
      const copy = await slot();
      assert.notEqual(copy, own);
      await p.reload(); await ready();
      assert.equal(await slot(), copy);
      assert.deepEqual((await read(copy)).game, savedAgain.game);
      assert.deepEqual(await read(own), savedAgain);
      await shots(p, device + '-work');
      await click(p.locator('.pchead').filter({ hasText: '视角' }).filter({ has: p.locator('.pcname b', { hasText: /^视角$/ }) }));
      const startDraft = Date.now();
      await click(p.getByRole('radio', { name: '第一人称' }));
      await p.waitForFunction(() => document.querySelector('iframe.game')?.contentWindow?.__act?.cam.first);
      const previewMs = Date.now() - startDraft;
      assert.equal((await read(copy)).history.length, 0);
      await ready();
      await shots(p, device + '-camera');
      await click(btn('保存'));
      await btn('撤回').waitFor();
      assert.equal((await read(copy)).game.camp.parts.view, 'first');
      await click(btn('整局')); await ready();
      assert.ok(await p.evaluate(() => document.querySelector('iframe.game').contentWindow.__act.cam.first));
      await click(btn('撤回'));
      await p.waitForFunction(() => document.querySelector('iframe.game')?.contentWindow?.__act?.cam.first === false);
      assert.deepEqual((await read(copy)).game, savedAgain.game);
      assert.deepEqual(await read(own), savedAgain);
      if (!phone) {
        let release;
        replies.push(new Promise((resolve) => { release = resolve; }));
        await send('盐湖改名为过期的想法');
        await p.locator('.working').waitFor();
        const other = await ctx.newPage();
        await other.goto(new URL('act/build.json', url).href);
        await other.evaluate((id) => {
          const key = 'glf-edit:' + id;
          localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), brief: '另一页的新方向' }));
        }, copy);
        await p.getByText(/作品在别处改过/).waitFor();
        release({ changes: [{ op: 'rename', level: 'oasis2', name: '过期的想法' }] });
        await ready();
        assert.equal((await read(copy)).brief, '另一页的新方向');
        assert.deepEqual((await read(copy)).game, savedAgain.game);
        await other.close();
      }
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      assert.deepEqual(errors, []);
      console.log(`${device} ok: first ${first} ms, reviewed change incl. retry ${proposal} ms, camera preview ${previewMs} ms, ${prompts.length} local answers, file ${Buffer.byteLength(text)} bytes`);
    } catch (err) {
      await shots(p, device + '-error');
      console.error(device, 'errors', errors, 'calls', prompts.length, 'address', p.url(), 'status', (await p.locator('.talk, dialog').allTextContents()).join(' ').slice(-350));
      throw err;
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); }
