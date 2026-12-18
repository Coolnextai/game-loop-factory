// Black-box checks of the isolated walk. No account, external page, save,
// model call, injected game commands or time overrides.
// node scripts/walk-check.mjs path/to/index.html output-dir [desktop portrait landscape small | --collect]
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import assert from 'node:assert/strict';

const { chromium } = await import('playwright').catch(() =>
  createRequire(import.meta.url)(path.join(execSync('npm root -g').toString().trim(), 'playwright')));
const [, , file, out, ...only] = process.argv;
if (!file || !out) throw Error('请指定松风渡的 HTML 和记录目录');
const url = pathToFileURL(path.resolve(file)).href;
await fs.mkdir(out, { recursive: true });
const sizes = { desktop: [1440, 900], portrait: [390, 844], landscape: [844, 390], small: [320, 568] };
const collect = only.length === 1 && only[0] === '--collect';
const browser = collect ? null : await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function check(name, width, height) {
  const touch = name !== 'desktop';
  const errors = [];
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch,
    deviceScaleFactor: touch ? 2 : 1, locale: 'zh-CN' });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (req) => { if (/^https?:/.test(req.url())) errors.push('unexpected network request'); });
  page.setDefaultTimeout(12000);
  const shot = (tag) => page.screenshot({ path: path.join(out, name + '-' + tag + '.png'), scale: 'css' });
  const press = (s) => touch ? page.locator(s).tap() : page.locator(s).click();
  const act = (id) => press(`[data-action="${id}"]:visible`);
  const open = () => touch ? press('#bag') : page.keyboard.press('b');
  const back = () => touch ? press('#manage [data-action=resume]') : page.keyboard.press('Escape');
  const use = () => touch ? press('#act') : page.keyboard.press('f');
  const txt = (s) => page.locator(s).innerText();
  const wait = (s) => page.locator(s).waitFor({ state: 'visible' });
  const waitAction = (text) => page.locator('#act:visible').filter({ hasText: text }).waitFor();
  const life = async () => [await txt('#life'), await txt('#deer-life')];
  const buttons = async () => {
    const reached = await page.evaluate(() => [...document.querySelectorAll('#sheet .options button')].every((b) => {
      const r = b.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return r.top >= 0 && r.bottom <= innerHeight && b.contains(hit);
    }));
    assert.ok(reached, '使用按钮要能直接按到');
    const check = await page.evaluate(() => {
      const sheet = document.querySelector('.folio').getBoundingClientRect();
      const portrait = document.querySelector('#portrait').getBoundingClientRect();
      const faceY = Number(document.querySelector('#meadow').dataset.faceY);
      const options = document.querySelector('#sheet .options').getBoundingClientRect();
      const rows = [...document.querySelectorAll('.recovery > div')];
      return {
        face: !Number.isFinite(faceY) || (faceY >= portrait.bottom && faceY <= sheet.top - 3),
        read: rows.every((r) => {
          const rect = r.getBoundingClientRect();
          return rect.top >= sheet.top && rect.bottom <= options.top && r.contains(document.elementFromPoint(rect.x + 10, rect.y + rect.height / 2));
        }),
      };
    });
    assert.ok(check.face, '管理页遮住了人物或小鹿的脸');
    assert.ok(check.read, '两种恢复效果必须同时可读');
  };
  const record = { width, height, input: touch ? 'touch' : 'keyboard + mouse' };
  try {
    await page.goto(url); await page.locator('#startup').waitFor({ state: 'hidden' });
    record.version = await page.locator('html').getAttribute('data-version');
    await wait('#animal');
    assert.deepEqual(await life(), ['64/100', '18/40']);
    await shot('start');

    await press('#compare');
    await press('[data-yaw="180"]'); await press('[data-bar="old"]');
    await shot('before');
    const [backRect, fillRect] = await Promise.all(['i', 'b'].map((el) => page.locator('#old ' + el).boundingBox()));
    record.oldOverflow = Math.round(fillRect.x + fillRect.width - backRect.x - backRect.width);
    assert.ok(record.oldOverflow > 5, '原血条应能暴露错位');
    await press('[data-bar="one"]'); await shot('aligned');
    // Observe the whole turn in the browser. Every visible frame has to agree
    // with the displayed life, including during motion and when space is tight.
    await page.evaluate(() => {
      const $ = (s) => document.querySelector(s);
      const box = (s) => $(s).getBoundingClientRect();
      const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const result = { angles: [], invalid: 0, done: false };
      window.walkObservations = result;
      function see() {
        const angle = parseInt($('#angle').textContent, 10);
        const active = $('[data-action=spin]').textContent === '暂停';
        if (!active && result.angles.length) { result.done = true; return; }
        if (active) {
          const back = box('#deer-hp'), fill = box('#deer-hp i'), tag = box('#animal');
          if (!back.width || Math.abs(fill.x - back.x) > .1 || Math.abs(fill.width - back.width * .45) > .5 ||
            fill.top < back.top || fill.bottom > back.bottom || tag.top < 0 || tag.right > innerWidth || tag.left < 0 ||
            overlaps(tag, box('#bar-tools')) || overlaps(tag, box('#angle'))) result.invalid++;
          if (result.angles.at(-1) !== angle) result.angles.push(angle);
        }
        requestAnimationFrame(see);
      }
      see();
    });
    await act('spin');
    await page.waitForFunction(() => window.walkObservations.done, null, { timeout: 45000 });
    const { invalid, angles } = await page.evaluate(() => window.walkObservations);
    record.orbit = { samples: angles.length, quadrants: new Set(angles.map((x) => Math.floor(x / 90))).size, invalid };
    assert.equal(invalid, 0, '转动时状态条越界或被遮住');
    assert.equal(record.orbit.quadrants, 4);
    await press('[data-policy=near]'); await press('#bar-tools .continue');
    assert.ok(!await page.locator('#animal').isVisible());
    await press('#compare'); await press('[data-policy=always]'); await press('#bar-tools .continue');

    // Move away from a pickup with the berry. B must not require being next
    // to anything. There is one dose, and visiting does not consume it.
    await use(); await wait('#log'); await open(); await wait('#sheet [data-item=fruit]');
    assert.match(await txt('#sheet'), /18 → 40/);
    await buttons(); await shot('bag');
    assert.equal(await page.locator('[data-action=feed]').count(), 0);
    await act('visit'); await waitAction('照看苔角鹿');
    await page.waitForFunction(() => document.querySelector('#animal').classList.contains('ready'));
    await use(); await wait('#manage .friend');
    await buttons(); await shot('care');
    assert.equal(await page.locator('#sheet [data-action=eat]').count(), 1);
    await act('feed'); await wait('#log');
    record.fed = await life();
    assert.deepEqual(record.fed, ['64/100', '40/40']);
    await shot('fed');
    await open(); await wait('[data-action=perch]');
    assert.equal(await page.locator('[data-item=fruit]').count(), 0);
    await act('perch'); await waitAction('拿取披肩');
    await use(); await open(); await wait('[data-item=wind]');
    assert.match(await txt('#sheet'), /80 → 100/);
    await buttons(); await act('wear'); await wait('[data-item=sun]');
    await buttons(); await shot('changed');
    assert.match(await txt('#sheet'), /日暮短篷 已放回行囊/);
    await press('[data-open=gear]'); await wait('[data-item=blade]');
    assert.equal(await page.locator('[data-item=wind]').count(), 1);
    await back(); assert.match(await txt('#energy'), /\/100$/);
    record.equipped = 'wind';
    await shot('return');
    await press('#home'); await press('[value=again]');
    await wait('#berry'); await use(); await open(); await act('eat');
    record.ate = await life();
    assert.deepEqual(record.ate, ['88/100', '18/40']);
    await open(); assert.equal(await page.locator('[data-item=fruit]').count(), 0);
    await back();
    if (!touch) {
      // Walk into the overlap of two things, select the other one, and
      // verify that the panel pauses input without taking either item.
      await press('#home'); await press('[value=again]'); await wait('#berry');
      await page.keyboard.down('w'); await wait('#cycle'); await page.keyboard.up('w');
      await waitAction('摘下灯果');
      await act('cycle'); await waitAction('照看苔角鹿');
      await use(); await wait('#manage .friend'); await wait('[data-action=forage]');
      await back(); await wait('#cycle');
      await shot('two');
      const pos = await page.locator('#animal').boundingBox();
      await open(); await page.keyboard.down('s'); await back(); await page.keyboard.up('s');
      const after = await page.locator('#animal').boundingBox();
      assert.deepEqual(pos, after);
      await act('cycle'); await waitAction('摘下灯果'); await use(); await wait('#log');
      assert.match(await txt('#log'), /灯果/);
      assert.deepEqual(await life(), ['64/100', '18/40']);
      record.twoTargets = true;
    }
    assert.deepEqual(errors, []);
    console.log(name, JSON.stringify(record));
    await fs.writeFile(path.join(out, name + '.json'), JSON.stringify(record, null, 2) + '\n');
  } catch (err) {
    await shot('problem').catch(() => null);
    console.error(name, errors, err.message);
    throw err;
  } finally { await page.close(); }
}
try {
  if (!collect) for (const name of only.length ? only : Object.keys(sizes)) await check(name, ...sizes[name]);
} finally { await browser?.close(); }

// A focused rerun only replaces the affected file. Never combine different
// builds, or share one desktop result between the three simulated screens.
if (collect || !only.length) {
  const source = await fs.readFile(file, 'utf8');
  const version = source.match(/<html lang="zh-CN" data-version="([\da-f]{12})">/)?.[1];
  assert.ok(version);
  const results = {};
  for (const [name, [width, height]] of Object.entries(sizes)) {
    const row = JSON.parse(await fs.readFile(path.join(out, name + '.json'), 'utf8'));
    assert.deepEqual([row.version, row.width, row.height], [version, width, height]);
    results[name] = row;
  }
  const record = { work: '松风渡', version, browser: 'Chromium', results };
  await fs.writeFile(path.join(out, 'walk.json'), JSON.stringify(record, null, 2) + '\n');
}
