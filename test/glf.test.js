// The command line (SC.3): glf act … is the mainline and runs in bin/glf.js; every other command is the
// archived path and is handed to archive/bin/glf.js, which must still work as it did.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const glf = (...args) => spawnSync(process.execPath, ['bin/glf.js', ...args], { encoding: 'utf8' });

test('glf: help is the mainline first, and points to the archived commands', () => {
  for (const r of [glf(), glf('--help'), glf('act', '--help')]) {
    assert.equal(r.status, 0);
    assert.match(r.stdout, /act check/);
    assert.match(r.stdout, /glf help-old/);
    assert.doesNotMatch(r.stdout, /--iterations N/); // the archived options are not in the mainline help
  }
});

test('glf: the archived commands are handed over and still run', () => {
  const old = glf('help-old');
  assert.equal(old.status, 0);
  assert.match(old.stdout, /wish "<一句话>"/);
  assert.match(old.stdout, /bench replay/);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'glf-wishes-'));
  const w = glf('wishes', '--home', home);
  assert.equal(w.status, 0, w.stderr);
  assert.match(w.stdout, /还没有愿望/);
  fs.rmSync(home, { recursive: true, force: true });
  assert.equal(glf('no-such-command').status, 1);
});

test('glf: act runs the whitebox runtime from the mainline (measures the hero)', () => {
  const r = glf('act', 'abilities');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /台阶：\d/);
});

test('act check runs the whole mainline once and a failing plan stops publication', (t) => {
  // Exercise the real CLI in a tiny project. Running the actual suite here would recurse.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'glf-check-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const sub of ['bin', 'src/act', 'test', 'archive/test']) fs.mkdirSync(path.join(dir, sub), { recursive: true });
  for (const file of ['package.json', 'bin/glf.js', 'src/act/check.js']) fs.copyFileSync(file, path.join(dir, file));
  for (const name of ['act', 'act-example', 'glf', 'plan', 'old']) {
    const file = path.join(dir, name === 'old' ? 'archive/test' : 'test', `${name}.test.js`);
    fs.writeFileSync(file, `import test from 'node:test';
      import fs from 'node:fs';
      test('${name}', () => {
        fs.appendFileSync('visits', '${name}\\n');
        if ('${name}' === 'plan') throw new Error('plan drift');
      });`);
  }
  const r = spawnSync(process.execPath, ['bin/glf.js', 'act', 'check', '--out', 'out'], {
    cwd: dir, encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: undefined },
  });
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stdout, /没过  主线测试：3\/4，plan/);
  assert.doesNotMatch(r.stdout, /能力表|打包/);
  assert.deepEqual(fs.readFileSync(path.join(dir, 'visits'), 'utf8').trim().split('\n').sort(), ['act', 'act-example', 'glf', 'plan']);
  assert.match(fs.readFileSync(path.join(dir, 'out/main.tap'), 'utf8'), /plan drift/);
});

test('glf: src/ holds only the mainline; the archived path is under archive/', () => {
  assert.deepEqual(fs.readdirSync('src'), ['act']);
  for (const f of fs.readdirSync('test')) assert.match(f, /^(act(-.*)?|plan|glf)\.test\.js$/, `${f} 是主线的测试吗？旧路线的放 archive/test`);
});
