// `glf act check`: everything to run after changing the whitebox runtime, in one go.
//   1. the whole mainline once, including the CLI, plan and runtime (replaces a separate npm test)
//   2. the ability table, measured again and compared with src/act/abilities.json (what
//      levels are built to; `glf act abilities --save` updates it once a change is meant)
//   3. a bundle for the app page (three.js and Rapier from jsDelivr)
//   4. that bundle played on a phone and in a sandboxed desktop frame (scripts/act-pagecheck.mjs)
//   5. the side views of the poses on one sheet, for a person to look at (scripts/act-poses.mjs)
// 4 and 5 need Playwright with Chromium; without it they are skipped and say so.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function hasPlaywright() {
  try { execSync('node -e "import(\'playwright\')"', { cwd: ROOT, stdio: 'ignore' }); return true; } catch { /* try the global one */ }
  try { return fs.existsSync(path.join(execSync('npm root -g').toString().trim(), 'playwright')); } catch { return false; }
}

// Same selection as npm test. Keep the live TAP file so a long run can be inspected
// without launching it again, including when the child is stopped before the summary.
function runMainTests(report) {
  const fd = fs.openSync(report, 'w');
  let run;
  try {
    run = spawnSync(process.execPath, ['--test', '--test-concurrency=1', '--test-reporter=tap', 'test/*.test.js'], {
      cwd: ROOT, stdio: ['ignore', fd, 'inherit'],
    });
  } finally {
    fs.closeSync(fd);
  }
  const tap = fs.readFileSync(report, 'utf8');
  const count = (key) => Number(new RegExp(`^# ${key} (\\d+)$`, 'm').exec(tap)?.[1]);
  const total = count('tests'), passed = count('pass');
  const complete = total > 0 && Number.isInteger(passed) && /^# duration_ms /m.test(tap);
  const ok = run.status === 0 && complete && passed === total && count('fail') === 0;
  const failed = [...tap.matchAll(/^not ok \d+ - (.*)$/gm)].map((m) => m[1]);
  if (ok) return { ok, note: `${passed}/${total}` };
  const reason = run.error?.message || run.signal || failed.join('；') || `退出码 ${run.status}`;
  const summary = complete ? `${passed}/${total}` : '没有完整测试汇总';
  return { ok, note: `${summary}，${reason}，见 ${report}` };
}

export async function runActCheck({ log = console.log, out = path.join(os.tmpdir(), 'glf-act-check') } = {}) {
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  const node = (args, opts = {}) => spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20, ...opts });
  const results = [];
  const done = (name, ok, note = '') => { results.push([name, ok]); log(`${ok === null ? '跳过' : ok ? '通过' : '没过'}  ${name}${note ? `：${note}` : ''}`); };

  // 1. mainline
  const report = path.join(out, 'main.tap');
  log(`正在跑完整主线（已含 npm test，无需另跑），进度见 ${report}`);
  const tests = runMainTests(report);
  done('主线测试', tests.ok, tests.note);
  if (!tests.ok) return false;

  // 2. abilities
  const { default: R } = await import('@dimforge/rapier3d-compat');
  const { measureAbilities, ABILITY_NAMES } = await import('./measure.js');
  await R.init();
  const a = measureAbilities(R);
  const saved = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'act', 'abilities.json'), 'utf8'));
  const moved = Object.keys(ABILITY_NAMES).filter((k) => a[k] != null && Math.abs(a[k] - saved[k]) > 0.02 * Math.max(1, Math.abs(saved[k])));
  done('能力表', moved.length === 0, moved.length ? `和 abilities.json 不一样（是有意的就跑 glf act abilities --save）：${moved.map((k) => `${ABILITY_NAMES[k][0]} ${saved[k]} → ${a[k].toFixed(2)}`).join('，')}` : '和 abilities.json 一致');
  for (const [k, [name, unit]] of Object.entries(ABILITY_NAMES)) log(`      ${name}：${a[k] == null ? '—' : a[k].toFixed(2)} ${unit}`);

  // 3. bundle
  const bundle = path.join(out, 'bundle');
  const b = node(['scripts/act-bundle.mjs', bundle, '--cdn']);
  const dirty = /uncommitted/.test(b.stdout);
  done('打包', b.status === 0, `${bundle}${dirty ? '（src/act 有没提交的改动，页面上的版本号带 +）' : ''}`);

  // 4 and 5 in a browser
  if (!hasPlaywright()) {
    done('页面检查', null, '没装 Playwright');
    done('姿势侧视图', null, '没装 Playwright');
  } else {
    const pc = node(['scripts/act-pagecheck.mjs', bundle, path.join(out, 'page')]);
    const bad = pc.stdout.split('\n').filter((l) => l.startsWith('FAIL'));
    done('页面检查（手机横竖屏、桌面沙箱框）', pc.status === 0, bad.length ? bad.join('；') : (pc.status === 0 ? '' : (pc.stderr || pc.stdout).trim().split('\n').slice(-3).join(' ')));
    const ps = node(['scripts/act-poses.mjs', path.join(out, 'poses')]);
    const reason = (ps.stderr || ps.stdout).trim().split('\n').find((s) => /Error:/.test(s));
    done('姿势侧视图', ps.status === 0, ps.status === 0 ? path.join(out, 'poses', 'poses.png') : reason || (ps.stderr || ps.stdout).slice(-500));
  }
  const ok = results.every(([, r]) => r !== false);
  log(ok ? `都过了。要发布的页面在 ${bundle}` : '有没过的，先别发布。');
  return ok;
}
