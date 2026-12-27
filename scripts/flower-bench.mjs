// Against a local flower-study build only. Camera changes stay in this test page.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { FLOWERS } from '../src/act/direction.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const base = new URL(process.argv[2]), out = process.argv[3];
assert.ok(['localhost', '127.0.0.1'].includes(base.hostname));
await fs.mkdir(out);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const names = FLOWERS.map(o => o.id);
const errors = [], results = [];
const report = { browser: browser.version(), renderer: 'SwiftShader', viewport: [800, 480], dpr: 1, results };

async function open(level, low) {
  const page = await browser.newPage({ viewport: { width: 800, height: 480 }, deviceScaleFactor: 1 });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' && !m.location().url.includes('favicon.ico')) errors.push(m.text().slice(0, 240));
  });
  await page.addInitScript(() => {
    function playable() {
      if (window.__act?.steps > 0 && !document.querySelector('#curtain.on')) window.firstPlay = Math.round(performance.now());
      else requestAnimationFrame(playable);
    }
    requestAnimationFrame(playable);
  });
  const url = new URL('play/', base);
  url.search = new URLSearchParams({ level, trial: '1', session: 'flower-bench', detail: low ? 'low' : 'normal' });
  url.searchParams.set('keep', ''); // the canvas is read after the frame
  await page.goto(url.href);
  await page.waitForFunction(() => window.firstPlay && window.__act?.view.flowers?.status === 'ready');
  await page.evaluate(() => {
    const { view } = window.__act, draw = view.render.bind(view);
    window.study = { pos: view.camera.position.toArray(), dir: view.camera.getWorldDirection(view.camera.position.clone()).toArray() };
    view.render = (ch, cam, dt, opts) => {
      const pose = window.study.camera;
      draw(ch, pose || cam, window.study.still ? 0 : dt, pose ? { ...opts, roaming: false } : opts);
    };
    window.study.next = () => new Promise(resolve => {
      const original = view.scene.onAfterRender;
      view.scene.onAfterRender = function (renderer, ...args) {
        original.call(this, renderer, ...args);
        this.onAfterRender = original;
        const { calls, triangles } = renderer.info.render;
        const { plants, id, status, triangles: triangles3d } = view.flowers;
        resolve({ ms: performance.now(), calls, triangles, plants, id, status, triangles3d });
      };
    });
  });
  return page;
}

async function measure(level, low) {
  const page = await open(level, low);
  const initial = await page.evaluate(() => ({
    playableMs: window.firstPlay, pose: window.study,
    downloads: performance.getEntriesByType('resource').filter(x => x.name.includes('/flowers-')).length,
  }));
  assert.equal(initial.downloads, 0);
  const switches = {};
  for (const id of names) {
    switches[id] = await page.evaluate(async id => {
      const v = window.__act.view, start = performance.now();
      await v.setFlowers(id);
      const sample = await window.study.next();
      if (sample.id !== id || sample.status !== 'ready') throw Error(id);
      return Math.round(sample.ms - start);
    }, id);
  }
  const rows = Object.fromEntries(names.map(id => [id, []]));
  // Traverse the same 20 camera positions in both directions. Reverse pack order
  // on the second pass. Exclude downloads, initial shader compilation and JPEG encoding.
  for (const reverse of [false, true]) for (const id of reverse ? [...names].reverse() : names) {
    const frames = await page.evaluate(async ({ id, reverse }) => {
      const v = window.__act.view, { pos, dir, next } = window.study;
      await v.setFlowers(id);
      function pose(u) {
        const at = [pos[0] + u * 1.35, pos[1] - u * 1.24, pos[2] + u * 2.1];
        window.study.camera = { pos: at, look: at.map((n, i) => n + dir[i] + (i === 0 ? .32 * u : 0)) };
      }
      pose(reverse ? 1 : 0);
      await next();
      let last = await next();
      const frames = [];
      for (let i = 0; i < 20; i++) {
        pose((reverse ? 19 - i : i) / 19);
        const f = await next();
        frames.push([+(f.ms - last.ms).toFixed(1), f.calls, f.triangles, f.plants, f.triangles3d]);
        last = f;
      }
      return frames;
    }, { id, reverse });
    rows[id].push(...frames);
    console.log(level, id, reverse, frames[0]);
  }
  const downloads = await page.evaluate(() => performance.getEntriesByType('resource')
    .filter(x => x.name.includes('/flowers-')).map(r => [r.name.split('/').pop(), r.decodedBodySize]));
  assert.equal(downloads.length, 4);
  const summary = [];
  for (const [id, frames] of Object.entries(rows)) {
    const col = i => frames.map(f => f[i]).sort((a, b) => a - b);
    const median = i => (col(i)[19] + col(i)[20]) / 2;
    summary.push({ id, medianMs: +median(0).toFixed(1), p95Ms: col(0)[37], calls: median(1), triangles: median(2),
      peakPlants: col(3).at(-1), peakFlowerTriangles: col(4).at(-1) });
  }
  assert.deepEqual(rows.light.map(x => x[3]), rows.gazania.map(x => x[3]));
  results.push({ level, low, ...initial, switches, downloads, summary });
  await fs.writeFile(path.join(out, level + (low ? '-low' : '') + '.json'), JSON.stringify(rows) + '\n');
  if (level === 'motion' && !low) {
    await page.setViewportSize({ width: 1280, height: 768 });
    for (const close of [false, true]) for (const id of names) {
      const b64 = await page.evaluate(async ({ close, id }) => {
        const s = window.study, v = window.__act.view;
        s.still = true;
        s.camera = close ? { pos: [-10.46, .75, -7.3], look: [-10.05, .25, -5.89] } : null;
        await v.setFlowers(id);
        await s.next();
        return document.querySelector('#view').toDataURL('image/jpeg', .91).split(',')[1];
      }, { close, id });
      await fs.writeFile(path.join(out, id + (close ? '-close' : '') + '.jpg'), Buffer.from(b64, 'base64'));
    }
  }
  await page.close();
}

try {
  const build = await (await fetch(new URL('play/build.json', base))).json();
  report.runtime = build.runtime;
  for (const low of [false, true]) {
    await measure('motion', low);
    await measure('companion', !low);
  }
  assert.deepEqual(errors, []);
  await fs.writeFile(path.join(out, 'samples.json'), JSON.stringify(report, null, 2) + '\n');
} finally { await browser.close(); }
