// The gates a built adventure3d game passes before a player sees it:
//   play     the sandboxed worker (worker.js): contract, self-tests, determinism,
//            plain-JSON state, random players, verbs used, perf, movement probe,
//            objectives reachable with the measured movement
//   browser  the build loads in Chromium without errors, its self-tests pass
//            there, and the same inputs give the same state hash as in Node
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { serveDir } from '../../core/server.js';

const require = createRequire(import.meta.url);

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORKER = path.join(HERE, 'worker.js');

/**
 * Run a checks worker (this family's worker.js unless `worker` names another) on a build in a
 * locked-down child process that may read only the build and `readDirs` (default: this folder).
 */
export function runPlayChecks({ buildDir, design, world, params, timeoutMs = 90000, worker = WORKER, readDirs = [HERE] }) {
  return new Promise((resolve) => {
    const args = ['--permission', ...readDirs.map((d) => `--allow-fs-read=${d}`), `--allow-fs-read=${path.resolve(buildDir)}`, worker];
    const child = spawn(process.execPath, args, { stdio: ['pipe', 'pipe', 'pipe'], env: { PATH: process.env.PATH } });
    let out = ''; let err = ''; let done = false;
    const finish = (v) => { if (!done) { done = true; clearTimeout(timer); resolve(v); } };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish({ ok: false, checks: [{ name: 'time', pass: false, detail: `the checks did not finish in ${timeoutMs / 1000} s (an endless loop in the rules, or rules far too slow)` }], metrics: {} });
    }, timeoutMs);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => finish({ ok: false, checks: [{ name: 'worker', pass: false, detail: `spawn failed: ${e.message}` }], metrics: {} }));
    child.on('close', (code) => {
      try { finish(JSON.parse(out)); } catch {
        finish({ ok: false, checks: [{ name: 'worker', pass: false, detail: `the checks exited ${code} without a report: ${err.slice(0, 600)}` }], metrics: {} });
      }
    });
    child.stdin.end(JSON.stringify({ buildDir: path.resolve(buildDir), design, world, params, parityActions: parityActions() }));
  });
}

// the same scripted inputs in Node (the worker) and in the browser
export function parityActions() {
  const acts = [];
  for (let t = 0; t < 240; t++) {
    const a = (t / 40) * Math.PI;
    acts.push({ move: [Math.sin(a), Math.cos(a)], a: t % 45 < 8, b: t % 60 === 20, x: t % 90 === 50, y: t % 120 === 70 });
  }
  return acts;
}

/**
 * Load the build in Chromium (headless, software WebGL): no console errors,
 * self-tests pass, Node/browser parity, and a screenshot after a few seconds of play.
 */
export async function browserCheck(buildDir, { screenshot, expectHash } = {}) {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch { throw new Error('playwright is not installed: run "npm i -D playwright && npx playwright install chromium"'); }
  const server = await serveDir(buildDir);
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    await page.goto(`${server.url}index.html?headless=1`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__game && typeof window.__game.step === 'function', null, { timeout: 20000 });
    const failedSelfTests = await page.evaluate(() => window.__game.runSelfTests().filter((t) => !t.pass).map((t) => `${t.name}: ${t.detail}`));
    const acts = parityActions();
    const browserHash = await page.evaluate((a) => { window.__game.reset(1); return window.__game.step(a, a.length); }, acts);
    const parity = !expectHash || browserHash === expectHash;
    if (screenshot) {
      await page.evaluate(() => window.__game.render());
      await page.waitForTimeout(300);
      await page.screenshot({ path: screenshot });
    }
    return { ok: !errors.length && !failedSelfTests.length && parity, errors, failedSelfTests, parity, browserHash };
  } finally {
    await browser.close();
    await server.close();
  }
}
