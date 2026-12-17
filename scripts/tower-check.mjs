// Browser checks for the two ways of building. Seed the progress at the third night, exercise
// the actual controls, then load a won save (combat is covered by the ten-night simulations).
// node scripts/tower-check.mjs http://127.0.0.1:4600/act/ [screenshot directory]
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { startMeta } from '../src/act/world.js';
import { saveKey, SAVE_V } from '../src/act/save.js';

const { chromium, devices } = await import('playwright').catch(() =>
  createRequire(import.meta.url)(path.join(execSync('npm root -g').toString().trim(), 'playwright')));
const url = new URL(process.argv[2] || 'http://127.0.0.1:4600/act/');
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('请用本地游戏页面');
const out = process.argv[3];
if (out) await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const read = async (id) => JSON.parse(await fs.readFile(new URL(`../src/act/levels/${id}.json`, import.meta.url)));
const games = [
  { id: 'snowpost', tower: 'crossbow', upgrade: '铁弦弩台', fork: '碎甲弩', boon: '磨尖长叉', node: 'barb', spot: 'yard-e', dmg: 1.6 },
  { id: 'oasis', tower: 'tower', upgrade: '硬弩塔', fork: '破甲弩塔', boon: '磨刀', node: 'bolts', at: [-7, -18], dmg: 1.5 },
];
try {
  for (const [device, config] of [['desktop', { viewport: { width: 1120, height: 720 } }], ['touch', { ...devices['iPhone 13'], deviceScaleFactor: 1 }]]) {
    const touch = device === 'touch';
    const ctx = await browser.newContext(config);
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    const click = (el) => el[touch ? 'tap' : 'click']({ timeout: 12000 });
    const ready = async (id) => {
      await p.waitForFunction((id) => {
        const a = window.__act; const cover = document.getElementById('curtain');
        return a?.ready && a.levelName === id && a.steps > 3 && (!cover || getComputedStyle(cover).opacity === '0');
      }, id, { timeout: 45000 });
    };
    const place = async (where) => {
      const xy = await p.evaluate((where) => {
        const a = window.__act;
        const at = Array.isArray(where) ? [where[0], a.level.groundAt(where[0], where[1]), where[1]] :
          a.mods.flatMap((m) => m.targets?.() || []).find((t) => t.id === where)?.at;
        if (!at) return null;
        return a.view.project(at);
      }, where);
      assert.ok(xy, '没找到布防目标 ' + where);
      await (touch ? p.touchscreen.tap(...xy) : p.mouse.click(...xy));
      await p.locator('.hud.choice').waitFor({ state: 'visible', timeout: 6500 });
      assert.equal(await p.locator('.modebar').isVisible(), false);
      assert.ok(await p.locator('.hud.choice').evaluate((el) => {
        const b = el.getBoundingClientRect();
        return b.left >= 0 && b.top >= 0 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1;
      }));
    };
    const select = async (text) => {
      await click(p.locator('.hud.choice button b').filter({ hasText: text }).first());
      await p.locator('.hud.choice').waitFor({ state: 'hidden' });
    };
    const state = async () => p.evaluate(() => {
      const a = window.__act;
      const line = a.mods.find((m) => m.id === 'line');
      return { name: a.levelName, night: a.level.cycle + 1, gold: a.world.state.wallet.gold, line: line.readout().put,
        tree: a.world.state.stats.tree, points: a.world.state.stats.points, view: a.modes.now.id, damage: a.cb.hero.dmgMul };
    });
    const snap = async (tag) => {
      if (!out) return;
      await p.evaluate(() => Promise.all([...document.querySelectorAll('.panel:not([hidden]), .choice:not([hidden])')]
        .flatMap((el) => el.getAnimations().map((a) => a.finished.catch(() => {})))));
      await p.screenshot({ path: path.join(out, tag + '.png') });
    };
    for (const g of games) {
      const id = g.id;
      const tag = id + '-' + device;
      const spec = await read(id);
      const next = await read(spec.grow.next.to);
      const seed = async (won) => {
        // Seed a separate browser context on a static page. It never touches the user's save.
        await p.goto(new URL('build.json', url).href);
        const meta = startMeta(spec); meta.stats.cycle = 2; meta.wallet.gold = 180;
        if (won) { meta.flags[spec.waves.flag] = true; meta.stats.points = 3; }
        await p.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [saveKey(id), { v: SAVE_V, at: Date.now(), meta }]);
        await p.goto(new URL('?level=' + id, url).href);
        await ready(id);
      };
      try {
        await seed(false);
        const home = await state();
        assert.equal(home.view, 'top');
        assert.equal(home.night, 3);
        if (touch) {
          assert.equal(await p.locator('.minimap').isVisible(), false);
          const notice = await p.locator('.z.notice span').boundingBox();
          const toast = await p.locator('.z.toasts .t').first().boundingBox();
          if (notice && toast) assert.ok(notice.y + notice.height <= toast.y, '准备提示不盖住波次');
        }
        assert.equal(await p.locator('.chips .c, .toasts .t').filter({ hasText: '下一波：' }).count(), 1);
        await snap(tag + '-build');
        const target = g.spot || g.at;
        const tower = spec.line.builds.find((b) => b.id === g.tower);
        await place(target); await select(tower.name);
        await place(target); await select(g.upgrade);
        await place(target); await snap(tag + '-fork'); await select(g.fork);
        await place('grow'); await select(g.boon);
        const upgraded = await state();
        assert.equal(upgraded.line[0].way, g.fork);
        assert.ok(upgraded.damage > home.damage && upgraded.gold < home.gold);
        await place('grow'); await select('提前叫下一波');
        await p.waitForFunction(() => window.__act.modes.now.id === 'body');
        const fight = await state();
        assert.ok(fight.gold > upgraded.gold);
        await p.reload(); await ready(id);
        const retry = await state();
        assert.equal(retry.gold, home.gold); assert.equal(retry.line.length, 0);
        await seed(true);
        const panel = p.locator('.hud.panel:not(.chat)');
        await panel.waitFor({ state: 'visible' });
        await click(panel.locator('button.x'));
        await click(p.locator('.modebar .go').filter({ hasText: '查看结算' }));
        await snap(tag + '-result');
        const node = spec.grow.tree.find((n) => n.id === g.node);
        await click(panel.locator('.cell').filter({ hasText: node.name }).first());
        await click(panel.locator('.acts button').first());
        assert.deepEqual((await state()).tree, [node.id]);
        await click(panel.locator('.cell').first());
        if (!touch && id === 'snowpost') {
          await p.evaluate((key) => {
            const set = Storage.prototype.setItem;
            Storage.prototype.setItem = function (k, v) {
              if (k === key && JSON.parse(v).meta.stats.cycle === 3) {
                Storage.prototype.setItem = set;
                throw new DOMException('test quota', 'QuotaExceededError');
              }
              return set.call(this, k, v);
            };
          }, saveKey(id));
          await click(panel.locator('.acts button').first());
          await panel.getByText(/进度没存下/).waitFor();
          assert.equal((await state()).night, 3);
          assert.deepEqual((await state()).tree, [node.id]);
        }
        await click(panel.locator('.acts button').first());
        await ready(next.name);
        const later = await state();
        assert.equal(later.night, 4); assert.deepEqual(later.tree, [node.id]);
        assert.equal(later.points, 3 - node.cost);
        assert.equal(later.gold, next.start.gold + Math.floor(home.gold * spec.harder.carry));
        assert.equal(await p.evaluate((id) => window.__act.level.line.builds.find((b) => b.id === id).shoots.dmg, g.tower), g.dmg);
        await snap(tag + '-next');
        await p.goto(new URL('?level=' + id, url).href);
        await ready(next.name);
        assert.deepEqual(await state(), later);
        const readProgress = () => p.evaluate((key) => localStorage.getItem(key), saveKey(id));
        const saved = await readProgress();
        await p.goto(new URL('?level=' + id + '&stage=line', url).href);
        const stageReady = async (map) => {
          await p.waitForFunction((map) => window.__act?.ready && window.__act.staged?.map === map &&
            window.__act.steps > 2 && getComputedStyle(document.querySelector('#curtain')).opacity === '0', map, { timeout: 45000 });
          const selector = p.getByLabel('展台地图');
          assert.equal(await selector.inputValue(), map);
          assert.equal(await p.locator('.modebar').isVisible(), false);
          assert.ok(await selector.evaluate((s) => {
            const b = s.getBoundingClientRect();
            return b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight;
          }));
          assert.equal(await p.evaluate(() => window.__act.level.line.guard.name), map === id ? spec.line.guard.name : next.line.guard.name);
          assert.equal(await readProgress(), saved);
        };
        await stageReady(id);
        await p.getByLabel('展台地图').selectOption(next.name);
        await stageReady(next.name);
        await snap(tag + '-stage');
        assert.deepEqual(errors, []);
        console.log(tag, g.fork, g.boon, home.gold, upgraded.gold, fight.gold, 'retry', retry.gold, 'next', later.name, later.night, later.gold, later.tree);
      } catch (err) {
        await snap(tag + '-error');
        console.error(tag, errors, await state().catch(() => null), (await p.locator('.choice, .panel').allInnerTexts()).join(' ').slice(0, 250));
        throw err;
      }
    }
    await ctx.close();
  }
} finally { await browser.close(); }
