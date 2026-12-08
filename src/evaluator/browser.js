// Browser check (evaluator, frozen): load a build in headless Chromium and
//   1. require zero console errors / page errors,
//   2. require window.__game to exist,
//   3. replay a fixed input script in the browser and in the Node sandbox and
//      require identical state hashes (the determinism contract),
//   4. capture a screenshot for the creator's comparison view.
import { createRequire } from 'node:module';
import { serveDir } from '../core/server.js';
import { runSandboxed } from './sandbox.js';

const require = createRequire(import.meta.url);

function loadPlaywright() {
  try {
    return require('playwright');
  } catch {
    throw new Error('playwright is not installed: run "npm i -D playwright && npx playwright install chromium"');
  }
}

export function parityScript(length = 600) {
  const actions = [];
  for (let i = 0; i < length; i++) {
    const phase = Math.floor(i / 23) % 6;
    actions.push({ dir: [2, 3, 2, 1, 4, 3][phase], dash: i % 97 === 50 });
  }
  return actions;
}

export async function browserCheck(candidate, { screenshot, seed = 7 } = {}) {
  const { chromium } = loadPlaywright();
  const server = await serveDir(candidate.dir);
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    await page.goto(`${server.url}?headless=1`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__game && typeof window.__game.step === 'function', null, { timeout: 15000 });

    const actions = parityScript();
    const t0 = Date.now();
    const browserHash = await page.evaluate(({ s, a }) => { window.__game.reset(s); return window.__game.step(a, a.length); }, { s: seed, a: actions });
    const msPerTick = (Date.now() - t0) / actions.length;
    const node = await runSandboxed({ kind: 'trace', params: candidate.params, level: candidate.level, seed, actions }, { gameDir: candidate.dir });
    const parity = node.ok && node.hash === browserHash;

    const selfTests = await page.evaluate(() => window.__game.runSelfTests());
    if (screenshot) {
      await page.evaluate(() => { window.__game.reset(3); window.__game.step({ dir: 2 }, 40); window.__game.step({ dir: 3 }, 25); window.__game.render(1200); });
      await page.screenshot({ path: screenshot });
    }
    const failedSelfTests = selfTests.filter((t) => !t.pass).map((t) => t.name);
    return {
      ok: errors.length === 0 && parity && failedSelfTests.length === 0,
      parity,
      browserHash,
      nodeHash: node.hash,
      consoleErrors: errors,
      failedSelfTests,
      msPerTick,
      screenshot: screenshot || null,
    };
  } finally {
    await browser.close();
    await server.close();
  }
}
