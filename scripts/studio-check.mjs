// A real browser, worker, game and storage. Only the remote answer is supplied locally. No paid network calls.
// node scripts/platform-build.mjs /tmp/glf-site --serve 4600
// node scripts/studio-check.mjs http://127.0.0.1:4600/ [directory for screenshots]
// --smoke: first playable draft + one input. --first: detailed first-map regression.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { API } from '../src/act/remake.js';
import { checkFirst } from './first-check.mjs';

const { chromium, devices } = await import('playwright').catch(() =>
  createRequire(import.meta.url)(path.join(execSync('npm root -g').toString().trim(), 'playwright')));
const url = new URL(process.argv[2] || 'http://127.0.0.1:4600/');
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('请用本地创作台检查');
const out = process.argv[3]?.startsWith('--') ? undefined : process.argv[3];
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
      if (phone && new URL(req.url()).pathname.endsWith('/studio-remake.js')) {
        // Force a slow async module load. A request sent before the listener exists used to disappear.
        const response = await route.fetch();
        return route.fulfill({ response, body: 'await new Promise(r => setTimeout(r, 300));\n' + await response.text() });
      }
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
      if (process.argv.includes('--smoke')) {
        await p.goto(new URL('?start=first', url).href);
        const sample = p.locator('.starter button').filter({ hasText: '赤岩暮钟' });
        await sample.waitFor();
        const start = Date.now();
        await click(sample);
        await ready();
        const elapsed = Date.now() - start;
        const frame = p.locator('iframe.game');
        await frame.contentFrame().locator('canvas').first().waitFor({ state: 'visible' });
        const work = await read(await slot());
        assert.equal(work.firstReport.checks, 'basic');
        assert.equal(work.firstReport.nights.length, 0);
        assert.equal(work.firstReport.journey, null);
        assert.equal(prompts.length, 0);
        await frame.focus();
        await p.keyboard.press('f');
        await p.waitForFunction(() => document.querySelector('iframe.game').contentWindow.__act.world.state.crew.roster.length === 1);
        assert.deepEqual(errors, []);
        console.log('赤岩暮钟：场景可见，F 键生效，点选到可玩 ' + elapsed + ' ms');
        break;
      }
      if (process.argv.includes('--management')) {
        const { checkManagement } = await import('./experience-pagecheck.mjs');
        await checkManagement({ p, device, url, shots, click });
        assert.deepEqual(errors, []);
        continue;
      }
      if (process.argv.includes('--experience')) {
        const { checkExperience } = await import('./experience-pagecheck.mjs');
        await checkExperience({ p, device, url, shots, prompts, replies, token, click, btn, talk, ready, read, slot, send });
        assert.deepEqual(errors, []);
        continue;
      }
      if (process.argv.includes('--first')) {
        await checkFirst({ browser, p, phone, device, url, shots, errors, prompts, replies, token, click, btn, item, talk, ready, read, slot, send });
        assert.deepEqual(errors, []);
        continue;
      }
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
      if (phone) await click(p.getByRole('tab', { name: '部件' }));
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
      const progress = () => p.evaluate((id) => localStorage.getItem('glf-save:' + id), copy);
      const trial = p.getByLabel('试哪一夜');
      await trial.selectOption('4');
      await p.waitForFunction(() => document.querySelector('iframe.game')?.contentWindow?.__act?.levelName === 'oasis2');
      await ready();
      const beforeTrial = await progress();
      await click(btn('带上现场'));
      const note = p.locator('.scene-note');
      assert.match(await note.innerText(), /月牙湖.*第 4 夜.*守点.*已摆/);
      await click(btn('移除'));
      await click(btn('点位置'));
      const overlay = btn('在画面标记');
      const box = await overlay.boundingBox();
      const expected = await p.locator('iframe.game').evaluate((el) => el.contentWindow.workshop.capture(el.clientWidth * 0.61, el.clientHeight * 0.63)?.point);
      assert.ok(expected, 'the test tap should hit the terrain');
      await overlay[phone ? 'tap' : 'click']({ position: { x: box.width * .61, y: box.height * .63 } });
      await note.waitFor({ timeout: 5000 });
      assert.match(await note.innerText(), /标记/);
      await shots(p, device + '-point');
      replies.push({ changes: [{ op: 'foes', place: '@point', types: ['scorpion'] }] });
      await send('这里再加一只沙蝎');
      await btn('应用改动').waitFor();
      assert.match(prompts.at(-1), /地图编号 oasis2.*第 4 夜.*标记/);
      await click(btn('应用改动'));
      await p.waitForFunction(() => document.querySelector('iframe.game')?.contentWindow?.__act?.level?.foes.some((f) => f.id.startsWith('add-scorpion')));
      await ready();
      const marked = (await read(copy)).history.at(-1).changes[0];
      assert.equal(marked.level, 'oasis2');
      assert.ok(Math.hypot(marked.at[0] - expected[0], marked.at[2] - expected[2]) < 0.6, 'tap maps to the same ground in the scaled preview');
      const at = await p.evaluate(() => document.querySelector('iframe.game').contentWindow.__act.level.foes.find((f) => f.id.startsWith('add-scorpion')).at);
      assert.ok(Math.hypot(at[0] - marked.at[0], at[2] - marked.at[2]) <= 6);
      assert.equal(await trial.inputValue(), '4');
      await click(btn('撤销这一句')); await ready();
      assert.equal(await progress(), beforeTrial);
      assert.deepEqual((await read(copy)).game, savedAgain.game);
      await trial.selectOption('');
      await p.waitForFunction(() => document.querySelector('iframe.game')?.contentWindow?.__act?.levelName === 'oasis');
      await ready();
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
      const wishes = async () => {
        await p.goto(url.href);
        await click(p.getByRole('tab', { name: '说个想法' }));
        await p.locator('.firstgame').waitFor();
      };
      const times = [];
      let partnerWork;
      const count = prompts.length;
      await p.evaluate((value) => {
        for (const key of Object.keys(localStorage)) if (localStorage.getItem(key) === value) localStorage.removeItem(key);
      }, token);
      for (const [title, value] of [['独守东坡', 'east'], ['飞蛾扑雪', 'moth'], ['王先出阵', 'scorpking'],
        ['冰珠守谷', 'beacon'], ['原野同行', 'grove']]) {
        await wishes();
        if (!times.length) await shots(p, device + '-first');
        if (phone && !times.length) {
          await click(p.locator('.seeideas'));
          const first = p.locator('.starter button').first();
          assert.match(await first.innerText(), /冰珠守谷/);
          assert.ok(await first.evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight));
        }
        const stamp = Date.now();
        await click(p.locator('.starter button').filter({ hasText: title }));
        await btn(title).waitFor();
        await ready();
        times.push(Date.now() - stamp);
        const result = await read(await slot());
        assert.ok(result.work && result.brief && result.earlier.length);
        if (value === 'beacon' || value === 'grove') {
          const made = await p.evaluate(() => {
            const a = document.querySelector('iframe.game').contentWindow.__act;
            const { pets } = a.level;
            return { map: a.levelName, cost: pets.cost, speed: pets.kinds.bell.speed,
              splash: pets.kinds.bell.skills[0].splash, wave: a.mods.some((m) => m.id === 'waves') };
          });
          assert.equal(made.map, value); assert.equal(made.wave, value === 'beacon');
          if (made.wave) {
            assert.equal(made.splash, 5);
            partnerWork = { id: await slot(), initial: result.game };
          }
          else assert.deepEqual([made.cost, made.speed], [5, 8]);
          continue;
        }
        const actual = await p.evaluate(() => document.querySelector('iframe.game').contentWindow.__act.level.foes.filter((f) => f.wave));
        assert.ok(actual.length);
        if (value === 'east') assert.ok(actual.every((f) => f.lane === value));
        if (value === 'moth') assert.deepEqual(actual.filter((f) => f.wave === 1).map((f) => f.type), Array(3).fill('moth'));
        if (value === 'scorpking') assert.equal(actual.find((f) => f.type === value).wave, 1);
      }
      assert.equal(prompts.length, count);
      await wishes();
      await click(btn('沙泉守卫'));
      const wish = '第一波让沙匪从西边来，想要一座吊桥';
      await p.getByLabel('我的游戏想法').fill(wish);
      await p.locator('.wishbox input[type=password]').fill(token);
      replies.push({ changes: [{ op: 'wave', n: 1, from: ['dune-w'], kinds: ['raider'] }], cannot: ['暂时不能架吊桥'] });
      const request = Date.now();
      await click(btn('做第一版'));
      await btn('存下并开玩').waitFor();
      assert.match(await p.locator('.wishbox').innerText(), /暂时不能架吊桥/);
      await p.getByLabel('作品名称').fill('西面来客');
      await click(btn('存下并开玩'));
      await btn('西面来客').waitFor(); await ready();
      const built = Date.now() - request;
      assert.equal((await read(await slot())).brief, wish);
      assert.equal(await read('oasis'), null);
      assert.match(prompts.at(-1), /第一波让沙匪从西边来/);
      assert.doesNotMatch(prompts.at(-1), /地图编号 oasis2|月牙湖|这里再加/);
      const wave = await p.evaluate(() => document.querySelector('iframe.game').contentWindow.__act.level.foes.filter((f) => f.wave === 1));
      assert.ok(wave.length && wave.every((f) => f.type === 'raider' && f.lane === 'west'));
      console.log(device, 'starter ideas', times, 'custom first game incl review', built);
      if (!phone && process.argv.includes('--loss')) {
        // No defence. Real attackers take down the guard and the game reloads on its own.
        const start = await slot();
        const key = 'glf-save:' + start;
        await trial.selectOption('1'); await ready();
        const official = await p.evaluate((k) => localStorage.getItem(k), key);
        const previous = await p.evaluate(() => document.querySelector('iframe.game').contentWindow.performance.timeOrigin);
        await btn('上次失守').waitFor({ timeout: 300000 });
        await p.waitForFunction((time) => {
          const w = document.querySelector('iframe.game')?.contentWindow;
          return w?.__act?.ready && w.performance.timeOrigin !== time;
        }, previous);
        await ready();
        assert.equal(await note.count(), 0);
        await click(btn('上次失守'));
        assert.match(await note.innerText(), /第 1 夜.*波失守.*守点 0\//);
        assert.doesNotMatch(await note.innerText(), / 金/);
        assert.equal(await p.evaluate((k) => localStorage.getItem(k), key), official);
        assert.equal(prompts.length, count + 1);
        console.log('restarted, opted in to', await note.innerText());
        await shots(p, device + '-loss');
      }
      // Return to an independently saved idea. A later edit affects the actual
      // opening skill, without changing the other map or resetting the waves.
      await p.goto(new URL('?p=' + encodeURIComponent(partnerWork.id), url).href);
      await ready(); await talk();
      const spell = { op: 'set', of: 'skill', id: 'beacon|bell|hail' };
      replies.push({ changes: [{ ...spell, k: 'splash', v: 8 }, { ...spell, k: 'color', v: '#ff88bb' }] });
      await send('只改星火兽谷，铃雪团的冰珠范围改成八米，颜色换成粉红。');
      await btn('应用改动').waitFor();
      assert.match(prompts.at(-1), /beacon\|bell\|hail/);
      assert.deepEqual((await read(partnerWork.id)).game, partnerWork.initial);
      await click(btn('应用改动'));
      const waitSkill = async (radius) => {
        await p.waitForFunction((radius) => document.querySelector('iframe.game')?.contentWindow?.__act
          ?.level?.pets?.kinds.bell.skills[0].splash === radius, radius, { timeout: 60000 });
        await ready();
      };
      await waitSkill(8);
      const edited = (await read(partnerWork.id)).game;
      assert.deepEqual(edited.dungeons, partnerWork.initial.dungeons);
      assert.deepEqual(edited.camp.waves, partnerWork.initial.camp.waves);
      assert.equal(edited.camp.pets.kinds.bell.skills[0].color, '#ff88bb');
      await talk(); await click(btn('撤销这一句'));
      await waitSkill(5);
      await p.reload(); await waitSkill(5);
      assert.deepEqual((await read(partnerWork.id)).game, partnerWork.initial);
      assert.equal(await read('beacon'), null);
      console.log(device, '打开冰珠守谷、只改首图、撤销和刷新通过');
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      assert.deepEqual(errors, []);
      console.log(`${device} ok: first ${first} ms, reviewed change incl. retry ${proposal} ms, camera preview ${previewMs} ms, ${prompts.length} local answers, file ${Buffer.byteLength(text)} bytes`);
    } catch (err) {
      await shots(p, device + '-error');
      console.error(device, 'errors', errors, 'calls', prompts.length, 'address', p.url(), 'status', (await p.locator('.talk, dialog, .drafttext').allTextContents().catch(() => [])).join(' ').slice(-350));
      throw err;
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); }
