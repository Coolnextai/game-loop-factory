// Run against a local bundle. All input uses the same controls as a player.
// node scripts/partner-check.mjs http://127.0.0.1:4600/act/ [screenshots] [--finish]
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const { chromium, devices } = await import('playwright').catch(() =>
  createRequire(import.meta.url)(path.join(execSync('npm root -g').toString().trim(), 'playwright')));
const url = new URL(process.argv[2] || 'http://127.0.0.1:4600/act/');
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('请用本地游戏页面');
const out = process.argv[3]?.startsWith('--') ? null : process.argv[3];
if (out) await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
// Walk by the active guide. The only commands are the same keys and choice buttons as in the game.
async function finishBook(p, choose, companion, save) {
  const pressed = new Set();
  const move = async (keys) => {
    for (const k of pressed) if (!keys.includes(k)) { await p.keyboard.up(k); pressed.delete(k); }
    for (const k of keys) if (!pressed.has(k)) { await p.keyboard.down(k); pressed.add(k); }
  };
  for (const [index, name] of ['焰尾兽', '巡雷甲'].entries()) {
    await companion(); await choose('攻击' + name);
    let caught = false;
    try {
      for (let i = 0; i < 220; i++) {
        const hint = await p.evaluate(() => {
          const a = window.__act;
          const pets = a.mods.find((m) => m.id === 'pets');
          const guide = pets.guide();
          const { caught } = pets.readout();
          if (!guide) return { n: caught.length };
          const delta = [guide.at[0] - a.ch.feet[0], guide.at[2] - a.ch.feet[2]];
          const along = (axis) => a.cam.toWorld(axis).reduce((s, v, j) => s + delta[j] * v, 0);
          return { n: caught.length, d: Math.hypot(...delta), x: along([1, 0]), z: along([0, 1]), text: guide.text };
        });
        if (hint.n === index + 2) { caught = true; break; }
        assert.ok(hint.text, 'missing direction to ' + name);
        const { x, z, d } = hint;
        const keys = [];
        if (d > 1.25) {
          if (Math.abs(x) > 0.38 * d) keys.push(x > 0 ? 'd' : 'a');
          if (Math.abs(z) > 0.38 * d) keys.push(z > 0 ? 'w' : 's');
        }
        await move(keys);
        if (d < 1.75 && hint.text.includes('靠近捉住')) await p.keyboard.press('f');
        await p.evaluate(() => new Promise(requestAnimationFrame));
      }
    } finally { await move([]); }
    assert.ok(caught, 'failed to catch ' + name);
  }
  await p.waitForFunction(() => window.__act.plays.readout().pets.end === 'won');
  await save('collected');
  await p.reload();
  await p.waitForFunction(() => window.__act?.world.state.crew?.roster?.length === 3);
  const ids = await p.evaluate(() => window.__act.world.state.crew.roster.map((r) => r.id));
  assert.deepEqual(ids, ['bank', 'grove', 'crystal']);
  console.log('desktop 沿图鉴指路捉齐三种、读档通过');
}

const screens = [['desktop', { viewport: { width: 1120, height: 720 } }],
  ['touch', { ...devices['iPhone 13'], deviceScaleFactor: 1 }], ['land', { ...devices['iPhone 13 landscape'], deviceScaleFactor: 1 }]];
try {
  for (const [device, config] of screens) {
    const ctx = await browser.newContext(config);
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    const touch = device !== 'desktop';
    const click = (el) => el[touch ? 'tap' : 'click']({ timeout: 12000 });
    const book = p.locator('.hud.choice');
    const bar = p.locator('.modebar');
    const save = async (tag) => {
      if (!out) return;
      await p.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect.getTiming().iterations === 1)
        .map((a) => a.finished.catch(() => {}))));
      await p.screenshot({ path: path.join(out, tag + '-' + device + '.jpg'), quality: 88 });
    };
    const ready = (id) => p.waitForFunction((id) => {
      const a = window.__act; const curtain = document.getElementById('curtain');
      // Restoring a won night opens a paused result. It can do so before
      // the sixth physics step, even though the next-night button is ready.
      return a?.ready && a.levelName === id && (a.steps > 5 || (a.panel.isOpen() && a.plays.readout().td?.end === 'won'))
        && (!curtain || getComputedStyle(curtain).opacity === '0');
    }, id, { timeout: 60000 });
    const state = () => p.evaluate(() => {
      const a = window.__act;
      const read = (id) => a.mods.find((m) => m.id === id)?.readout();
      return { name: a.levelName, gold: a.world.state.wallet.gold, roster: read('pets').roster,
        seen: read('pets').seen, towers: read('line')?.put, waves: read('waves'), view: a.modes.now.id };
    });
    const choose = async (name, close = true) => {
      await click(book.locator('button b').filter({ hasText: name }).first());
      if (close) await book.waitFor({ state: 'hidden', timeout: 6000 });
    };
    const companion = async () => {
      await click(bar.locator('button').filter({ hasText: '伙伴' }));
      await book.getByText(/伙伴图鉴/).waitFor();
      await choose('铃雪团', false);
      await book.getByText(/培养一级/).waitFor();
    };
    const post = async (id) => {
      const xy = await p.evaluate((id) => {
        const a = window.__act; const t = a.mods.find((m) => m.id === 'line').targets().find((t) => t.id === id);
        return a.view.project(t.at);
      }, id);
      assert.ok(xy, '没有看到 ' + id);
      await (touch ? p.touchscreen.tap(...xy) : p.mouse.click(...xy));
      await book.waitFor({ state: 'visible', timeout: 6000 });
    };
    const catchOne = async () => {
      if (touch) await click(p.locator('.touch-btn.talk'));
      else await p.keyboard.press('f');
      await p.waitForFunction(() => window.__act.world.state.crew.roster.length === 1, null, { timeout: 9000 });
      const s = await state();
      assert.deepEqual(s.roster.map((r) => r.id), ['bank']);
      assert.deepEqual(s.seen, ['bell']);
      return s;
    };
    try {
      const opened = Date.now();
      await p.goto(new URL('?level=beacon', url).href); await ready('beacon');
      const readyMs = Date.now() - opened;
      assert.equal((await state()).waves.wave, 0);
      await save('opening');
      assert.equal((await catchOne()).gold, 95);
      await companion(); await save('skills');
      await choose('学会落雪阵');
      const moves = await state();
      assert.equal(moves.gold, 60); assert.equal(moves.roster[0].skill, 'snow');
      await click(bar.locator('.go'));
      // The button switches modes immediately. Projection switches after the next rendered frame.
      await p.waitForFunction(() => {
        const a = window.__act;
        return a.modes.now.id === 'top' && a.view.ray(innerWidth / 2, innerHeight / 2).dir[1] < -0.65;
      });
      await post('west'); await choose('派铃雪团驻守');
      assert.equal((await state()).roster[0].post, 'west');
      await post('west'); await choose('召回');
      assert.equal((await state()).roster[0].post, null);
      await post('west'); await choose('竹弩');
      await post('east'); await choose('派铃雪团驻守');
      await post('home'); await choose('竹弩');
      const start = await state();
      assert.equal(start.roster[0].post, 'east'); assert.equal(start.towers.length, 2); assert.equal(start.gold, 0);
      await save('posts');
      console.log(device, '已布防', start.roster[0].skill, start.roster[0].post);
      await click(bar.locator('button').filter({ hasText: '开战' }));
      await p.waitForFunction(() => window.__act.mods.find((m) => m.id === 'pets').readout().roster[0].damage > 0, null, { timeout: 60000 });
      const live = await state(); assert.equal(live.view, 'body');
      assert.ok(live.roster[0].xp > 0); assert.ok(live.waves.wave >= 1);
      await save('battle');
      const trace = await p.evaluate(async () => {
        const a = window.__act;
        const foes = a.cb.foes.filter((f) => f.lane && !f.gone && !f.dormant && f.hp > 0).length;
        const frames = []; const steps = a.steps;
        for (let i = 0; i < 13; i++) frames.push(await new Promise(requestAnimationFrame));
        return { foes, elapsedMs: Math.round(frames.at(-1) - frames[0]), steps: a.steps - steps };
      });
      console.log(device, '已命中', live.roster[0].hits, live.roster[0].damage, { readyMs, ...trace });
      if (!touch && process.argv.includes('--finish')) {
        const panel = p.locator('.hud.panel:not(.chat)');
        await panel.waitFor({ state: 'visible', timeout: 300000 });
        assert.equal((await state()).waves.held, true);
        assert.match(await panel.innerText(), /铃雪团/);
        const held = await state();
        await save('result');
        await p.reload(); await ready('beacon');
        await panel.waitFor({ state: 'visible', timeout: 20000 });
        assert.equal((await state()).gold, held.gold);
        assert.equal((await state()).roster[0].hits, held.roster[0].hits);
        await click(panel.locator('.acts button').first());
        await p.waitForFunction(() => window.__act?.plays.readout().td?.run === 2);
        await ready('beacon');
        const next = await state();
        assert.equal(next.roster[0].skill, 'snow'); assert.equal(next.roster[0].post, null);
        assert.equal(next.roster[0].xp, held.roster[0].xp);
        assert.equal(next.towers.length, 0); assert.equal(next.waves.wave, 0);
        console.log(device, '首夜守住、结算读档和第二夜通过', held.roster[0].hits);
      } else {
        await p.reload(); await ready('beacon');
        const retry = await state();
        assert.deepEqual([retry.roster.length, retry.gold, retry.towers.length, retry.waves.wave], [0, 85, 0, 0]);
      }
      await p.goto(new URL('?level=grove', url).href); await ready('grove');
      await p.waitForFunction(() => window.__act.steps > 200);
      await save('grove');
      assert.equal((await catchOne()).gold, 45);
      await companion(); await choose('培养一级');
      await p.waitForFunction(() => window.__act.world.state.crew.roster[0].training === 1);
      await p.reload(); await ready('grove');
      const saved = await state();
      assert.deepEqual([saved.roster.length, saved.roster[0].id, saved.roster[0].lv, saved.gold], [1, 'bank', 2, 20]);
      if (!touch && process.argv.includes('--finish')) await finishBook(p, choose, companion, save);
      assert.deepEqual(errors, []);
      console.log(device, '重开、单玩培养和读档通过');
    } catch (e) {
      console.error(device, await state().catch(() => errors));
      await save('error').catch(() => {});
      throw e;
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); }
