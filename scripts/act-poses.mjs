// Side views of the hero's poses where they are easy to get wrong (slopes up and
// down, too steep to climb, sliding, stairs, a narrow beam, a moving platform),
// on one contact sheet: the anchor for judging a change to the body or its poses.
// Each shot plays real key presses on the 姿势台 level, pauses, and turns the
// camera square to the hero's side.
//   node scripts/act-poses.mjs <out dir>      -> <out dir>/poses.png and one png per pose
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { serveAct } from '../src/act/serve.js';

async function loadPlaywright() {
  try { return await import('playwright'); } catch { /* fall through */ }
  return createRequire(import.meta.url)(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
}
const { chromium } = await loadPlaywright();
const out = path.resolve(process.argv[2] || 'act-poses');
await fs.mkdir(out, { recursive: true });

// [file, caption, { at, yaw, keys held, ms held, camera side (-90 left, 90 right), on: a mover's id to start on }]
const SHOTS = [
  ['stand30', '站在 30° 坡上', { at: [0, 1.2, 2], ms: 500 }],
  ['walkup30', '走上 30° 坡', { at: [0, 0, -1.5], keys: ['KeyW', 'KeyZ'], ms: 1700 }],
  ['runup30', '跑上 30° 坡', { at: [0, 0, -2], keys: ['KeyW'], ms: 1100 }],
  ['walkdown30', '走下 30° 坡', { at: [0, 5.8, 11], yaw: 180, keys: ['KeyW', 'KeyZ'], ms: 1500, side: 90 }],
  ['runup45', '跑上 45° 坡', { at: [12, 0, -2], keys: ['KeyW'], ms: 1050 }],
  ['push60', '顶着 60° 坡', { at: [36, 0, -1.5], keys: ['KeyW'], ms: 1500 }],
  ['slide50', '从 50° 坡滑下', { at: [-24, 9, 7.5], ms: 1100, side: 90 }],
  ['stairs', '走上 0.3 m 台阶', { at: [-12, 0, 2], keys: ['KeyW', 'KeyZ'], ms: 1500 }],
  ['beam', '走窄梁', { at: [-36, 2, 0.5], keys: ['KeyW', 'KeyZ'], ms: 1200 }],
  ['mover', '在移动平台上走', { on: 'plat', keys: ['KeyW', 'KeyZ'], ms: 900 }],
];

const srv = await serveAct({ port: 0 });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
try {
  const p = await browser.newPage({ viewport: { width: 480, height: 480 } });
  p.on('pageerror', (e) => errors.push(e.stack || String(e)));
  p.on('response', (r) => { if (r.status() >= 400 && r.request().resourceType() === 'script') errors.push(`${r.status()} ${r.url()}`); });
  await p.goto(`${srv.url}?level=poses`);
  if (errors.length) throw new Error(errors.join(', '));
  await p.waitForFunction(() => window.__act?.ready, null, { timeout: 30000 })
    .catch((e) => { throw new Error(errors.join(', ') || e.message); });
  await p.waitForFunction(() => {
    const cover = document.getElementById('curtain');
    return !cover || getComputedStyle(cover).opacity === '0';
  });
  // Movement uses fixed 1/60 s steps. A slow frame only advances at most 100 ms.
  const advance = async (ms) => {
    const start = await p.evaluate(() => window.__act.steps);
    await p.waitForFunction((target) => window.__act.steps >= target, start + Math.ceil(ms * 60 / 1000));
  };
  await p.keyboard.press('KeyH'); // hide the key help
  await p.evaluate(() => { for (const el of document.querySelectorAll('.hud')) el.style.display = 'none'; });
  const states = [];
  for (const [file, caption, { at: at0, on, yaw = 0, keys = [], ms, side = -90 }] of SHOTS) {
    // on a mover: its back end, wherever it is now
    const at = on ? await p.evaluate((id) => { const m = window.__act.phys.movers.find((x) => x.id === id); return [m.pos[0], m.pos[1] + m.half[1] * 2, m.pos[2] - m.half[2] + 0.5]; }, on) : at0;
    await p.evaluate(({ at, yaw }) => { const a = window.__act; a.ch.teleport(at, yaw * Math.PI / 180); a.cam.reset({ target: at, yaw: yaw * Math.PI / 180 }); }, { at, yaw });
    await advance(300);
    for (const k of keys) await p.keyboard.down(k);
    await advance(ms);
    await p.keyboard.press('KeyP');
    for (const k of keys) await p.keyboard.up(k);
    await p.evaluate((side) => { const a = window.__act; a.cam.yaw = a.ch.yaw + side * Math.PI / 180; a.cam.pitch = 0.02; a.cam.dist = 3.2; a.cam.cur = 3.2; }, side);
    await p.waitForTimeout(250);
    const s = await p.evaluate(() => { const c = window.__act.ch; return `${c.anim.pose} · ${c.anim.speed.toFixed(1)} m/s`; });
    await p.screenshot({ path: path.join(out, `${file}.png`), clip: { x: 90, y: 70, width: 300, height: 400 } });
    states.push([file, caption, s]);
    await p.keyboard.press('KeyP');
  }
  // the contact sheet: the shots in a grid with captions
  const cells = await Promise.all(states.map(async ([file, caption, s]) => `<figure><img src="data:image/png;base64,${(await fs.readFile(path.join(out, `${file}.png`))).toString('base64')}"><figcaption>${caption}<span>${s}</span></figcaption></figure>`));
  const sheet = await browser.newPage({ viewport: { width: 1520, height: 900 } });
  await sheet.setContent(`<style>body{margin:0;padding:10px;font:14px system-ui,sans-serif;background:#fff;display:grid;grid-template-columns:repeat(5,300px);gap:4px}
    figure{margin:0}img{display:block;width:300px;height:400px}figcaption{padding:4px 2px 8px}span{color:#6a737d;margin-left:8px;font-size:12px}</style>${cells.join('')}`);
  await sheet.screenshot({ path: path.join(out, 'poses.png'), fullPage: true });
  for (const [file, caption, s] of states) console.log(`${file.padEnd(11)} ${caption}  ${s}`);
} finally {
  await browser.close(); await srv.close();
}
console.log(errors.length ? `page errors: ${errors.join(' | ')}` : 'no page errors');
console.log(`sheet: ${path.join(out, 'poses.png')}`);
process.exitCode = errors.length ? 1 : 0;
