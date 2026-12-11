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
// the out dir: the first argument that is not an option or an option's value
const out = path.resolve(args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--'))) || 'act-shots');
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
if (!only?.length || only.includes('fight')) {
  // the fight: the combo on a dummy, a charge, a roll, the guard, a brute winding up, an archer drawing, the brawl
  const side = (yaw, pitch = 0.18, dist = 4.5) => page.evaluate(([y, p, d]) => window.__act.cam.reset({ target: window.__act.ch.feet, yaw: y, pitch: p, dist: d }), [yaw, pitch, dist]);
  await goTo('dummies'); await wait(300); await side(Math.PI - 1.2);
  await shot('fight-sheathed');
  await page.keyboard.press('KeyJ'); await wait(70); await shot('fight-draw'); await wait(80); await shot('fight-slash1');
  await wait(220); await page.keyboard.press('KeyJ'); await wait(150); await shot('fight-slash2');
  await wait(260); await page.keyboard.press('KeyJ'); await wait(200); await shot('fight-slash3'); await wait(700);
  await page.keyboard.down('KeyJ'); await wait(1000); await shot('fight-charge'); await page.keyboard.up('KeyJ'); await wait(200); await shot('fight-heavy'); await wait(800);
  await page.keyboard.down('KeyA'); await page.keyboard.press('KeyL'); await wait(170); await shot('fight-roll'); await page.keyboard.up('KeyA'); await wait(600);
  await page.keyboard.down('KeyK'); await wait(400); await shot('fight-guard'); await page.keyboard.up('KeyK');
  // the running slash, and a jump attack off the ledge onto the dummy below
  // (W runs the way the view looks: the view looks along -z first, then turns to the side for the shot)
  await page.evaluate(() => window.__act.ch.teleport([-3, 0, -24], Math.PI)); await wait(100); await side(Math.PI);
  await page.keyboard.down('KeyW'); await page.waitForFunction(() => window.__act.ch.feet[2] < -29.4, null, { timeout: 5000 });
  await page.keyboard.press('KeyJ'); await page.keyboard.up('KeyW'); await side(Math.PI - 1.5, 0.15, 6); await wait(110); await shot('fight-dash'); await wait(900);
  await goTo('ledgeFight'); await wait(300); await side(Math.PI);
  await page.keyboard.down('KeyW'); await wait(150); await page.keyboard.press('Space');
  await page.waitForFunction(() => window.__act.ch.mode === 'air' && window.__act.ch.vel[1] < 1, null, { timeout: 3000 });
  await page.keyboard.press('KeyJ'); await page.keyboard.up('KeyW'); await side(Math.PI - 1.5, 0.1, 6.5); await wait(150); await shot('fight-air'); await wait(800);
  await goTo('brute'); await wait(200); await page.keyboard.press('KeyQ');
  await page.waitForFunction(() => window.__act.cb.foes.find((f) => f.id === 'brute').act?.kind === 'swing', null, { timeout: 15000 });
  await wait(450); await side(Math.PI - 1.4, 0.15, 6); await wait(100); await shot('fight-brute-windup');
  await wait(900); await shot('fight-brute-after');
  await goTo('archer'); await wait(200);
  await page.waitForFunction(() => window.__act.cb.foes.find((f) => f.id === 'archer').act?.kind === 'shoot', null, { timeout: 15000 });
  await wait(500); await shot('fight-archer-draw');
  await goTo('brawl'); await wait(200); await page.keyboard.press('KeyQ'); await wait(3500); await shot('fight-brawl');
}
console.log(errors.length ? `page errors:\n${errors.join('\n')}` : 'no page errors');
await browser.close(); await srv.close();
