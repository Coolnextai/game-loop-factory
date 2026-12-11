// Screenshots of the whitebox runtime, for review: each anchor of a level,
// plus a few moves played with real key presses.
//   node scripts/act-shot.mjs <out dir> [--level gym] [--scale 1] [--only id,id]
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { serveAct } from '../src/act/serve.js';

// Playwright may be installed globally only
async function loadPlaywright() {
  try { return await import('playwright'); } catch { /* fall through */ }
  return createRequire(import.meta.url)(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
}
const { chromium } = await loadPlaywright();

const args = process.argv.slice(2);
const out = path.resolve(args.find((a) => !a.startsWith('--')) || 'act-shots');
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const level = opt('level', 'gym'); const scale = Number(opt('scale', 1)); const only = opt('only', '')?.split(',').filter(Boolean);
await fs.mkdir(out, { recursive: true });

const srv = await serveAct({ port: 0 });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: scale });
const errors = [];
page.on('pageerror', (e) => errors.push(e.stack || String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`${srv.url}?level=${level}`);
await page.waitForFunction(() => window.__act?.ready, null, { timeout: 30000 });
await page.keyboard.press('KeyH'); // hide the key list

const wait = (ms) => page.waitForTimeout(ms);
const goTo = (id) => page.evaluate((v) => window.__act.goTo(v), id);
const shot = async (name) => { await page.screenshot({ path: path.join(out, `${name}.png`) }); console.log('shot', name); };
const hold = async (keys, ms) => { for (const k of keys) await page.keyboard.down(k); await wait(ms); for (const k of keys) await page.keyboard.up(k); };

const ids = await page.evaluate(() => Object.keys(window.__act.level.views));
for (const id of ids) {
  if (only?.length && !only.includes(id)) continue;
  await goTo(id); await wait(700); await shot(`view-${id}`);
}
if (!only?.length || only.includes('moves')) {
  // run, then a mid-air frame
  await goTo('start'); await wait(300);
  await page.keyboard.down('KeyW'); await wait(600); await shot('move-run');
  await page.keyboard.press('Space'); await wait(120); await shot('move-jump'); await page.keyboard.up('KeyW'); await wait(800);
  // hang on the 2.5 m block, then climb up
  await page.evaluate(() => window.__act.ch.teleport([4, 0, -6], Math.PI));
  await page.evaluate(() => window.__act.cam.reset({ target: window.__act.ch.feet, yaw: Math.PI }));
  await page.keyboard.down('KeyW'); await wait(150); await page.keyboard.press('Space'); await wait(450); await page.keyboard.up('KeyW'); await wait(200);
  await page.evaluate(() => { const c = window.__act.cam; c.yaw = Math.PI - 0.9; c.pitch = 0.05; });
  await wait(400); await shot('move-hang');
  await page.keyboard.press('Space'); await wait(330); await shot('move-climbup'); await wait(600);
  // crouch in the low tunnel
  await goTo('tunnel'); await wait(200);
  await page.keyboard.down('ControlLeft'); await hold(['KeyW'], 1600); await shot('move-crouch'); await page.keyboard.up('ControlLeft');
  // climbable wall
  await goTo('climb'); await wait(200);
  await page.evaluate(() => window.__act.cam.reset({ target: window.__act.ch.feet, yaw: Math.PI + 0.5, pitch: 0.1, dist: 6 }));
  await hold(['KeyW'], 2200); await shot('move-climb');
  // swim
  await goTo('pool'); await wait(200); await hold(['KeyW'], 2600);
  await page.evaluate(() => { const c = window.__act.cam; c.yaw += 1.3; c.pitch = 0.2; }); await wait(400); await shot('move-swim');
  // camera pulled in by the narrow corridor's walls
  await goTo('corridor'); await wait(200); await hold(['KeyW'], 1500); await shot('move-corridor');
}
console.log(errors.length ? `page errors:\n${errors.join('\n')}` : 'no page errors');
await browser.close(); await srv.close();
