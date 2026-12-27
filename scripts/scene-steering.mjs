// Run separately from the lock-on and hit test. A pair of free swings while
// holding a lateral input and dragging the camera. Controls are the only inputs to the scene.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const [entry, out] = process.argv.slice(2);
const url = new URL(entry);
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
url.search = new URLSearchParams({ level: 'motion', trace: 'cues', trial: '1', session: 'planted' });
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 950, height: 610 } });
  url.searchParams.set('keep', ''); // the canvas is read after the frame
  await page.goto(url.href);
  await page.waitForFunction(() => window.__act?.steps > 6 && !document.querySelector('#curtain.on') &&
    __act.view.presentation.pack === 'ready' && __act.cues);
  await page.mouse.move(530, 275);
  await page.mouse.down();
  const sample = await page.evaluateHandle(() => {
    const { cam, cb, ch } = __act, step = cb.step, swings = [];
    let last, swing, snap;
    // Several physics ticks can share a frame. Record from before the very
    // first tick to the end of each swing, allowing movement between cuts.
    cb.step = function (...args) {
      const [x, , z] = ch.feet;
      const result = step.apply(this, args);
      const a = cb.hero.act;
      if (a?.kind === 'swing') {
        if (a !== last) {
          last = a;
          swing = { step: a.step, at: [x, z], travel: 0, planted: true, phases: [] };
          swings.push(swing);
        }
        const f = ch.anim.fight;
        swing.planted &&= !!a.planted && !!f?.planted && !f.strafe;
        swing.travel += Math.hypot(ch.feet[0] - x, ch.feet[2] - z);
        if (f && !swing.phases.includes(f.phase)) swing.phases.push(f.phase);
        if (f?.phase === 'active' && swing.ray == null) {
          const [dx, , dz] = cam.aimRay().dir;
          swing.facing = a.yaw;
          swing.ray = Math.atan2(dx, dz);
          if (!snap) requestAnimationFrame(() => { snap = document.querySelector('#view').toDataURL('image/jpeg', 0.93); });
        }
      }
      return result;
    };
    return { swings, get snap() { return snap; }, runtime: __act.build.runtime };
  });
  await page.keyboard.down('d');
  await page.keyboard.press('j');
  await page.waitForFunction(s => s.swings[0]?.ray != null, sample);
  await page.mouse.move(360, 275);
  await page.keyboard.press('j');
  await page.waitForFunction(s => s.swings[1]?.ray != null && !__act.cb.hero.act, sample);
  await page.keyboard.up('d');
  await page.mouse.up();
  const { swings, snap, runtime } = await sample.jsonValue();
  assert.equal(swings.length, 2);
  for (const s of swings) {
    assert.deepEqual(s.phases, ['windup', 'active', 'recover']);
    assert.ok(s.planted && s.travel < 0.001 && Math.abs(s.facing - s.ray) < 0.03);
  }
  assert.ok(Math.abs(swings[1].ray - swings[0].ray) > 0.25);
  await fs.writeFile(path.join(out, 'planted.json'), JSON.stringify({ runtime, swings }, null, 2) + '\n');
  await fs.writeFile(path.join(out, 'planted.jpg'), Buffer.from(snap.split(',')[1], 'base64'));
  console.log('站定出刀转镜', swings.map(s => [s.ray, s.facing]));
} finally { await browser.close(); }
