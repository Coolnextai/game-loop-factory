// Checks a bundle of the whitebox runtime the way it is played: served with a
// strict content policy like a claude.ai page, on a phone in landscape and
// portrait (touch stick, sprint, turning, the jump button, the anchor list, the
// fight buttons on the dummies, a feel preset, the move bench, the hook button
// in the hook module's level: a tap shoots where the crosshair is) and on a
// desktop inside a sandboxed frame (no
// pointer lock: drag to turn; J attacks, K guards; the list switches to the
// modules' levels: the tide comes in, X held shows the crosshair and let go
// hooks across the gap by its far edge, and back).
// Exits 1 if anything fails.
//   node scripts/act-pagecheck.mjs <bundle dir> [screenshot dir]
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';

async function loadPlaywright() {
  try { return await import('playwright'); } catch { /* fall through */ }
  return createRequire(import.meta.url)(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
}
const { chromium, devices } = await loadPlaywright();

const dir = path.resolve(process.argv[2] || 'act-bundle');
const shots = process.argv[3] ? path.resolve(process.argv[3]) : null;
if (shots) await fs.mkdir(shots, { recursive: true });
const shot = async (p, name) => { if (shots) await p.screenshot({ path: path.join(shots, `${name}.png`) }); };
const build = JSON.parse(await fs.readFile(path.join(dir, 'build.json'), 'utf8').catch(() => 'null'));

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.jsdelivr.net/npm/; style-src 'self' 'unsafe-inline'; img-src data: blob:; connect-src 'self'";
const srv = http.createServer(async (req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (u === '/frame.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<iframe src="/index.html" sandbox="allow-scripts allow-same-origin" style="border:0;width:100vw;height:100vh"></iframe>'); return; }
  const file = path.resolve(dir, `.${u === '/' ? '/index.html' : u}`);
  if (!file.startsWith(dir + path.sep)) { res.writeHead(403); res.end(); return; }
  try { const b = await fs.readFile(file); res.writeHead(200, { 'content-type': MIME[path.extname(u)] || 'application/octet-stream', 'content-security-policy': CSP }); res.end(b); } catch { res.writeHead(404); res.end(); }
}).listen(0, '127.0.0.1');
await new Promise((r) => srv.once('listening', r));
const url = `http://127.0.0.1:${srv.address().port}`;

const fails = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
const errs = [];
// a sandboxed frame refuses pointer lock: expected, the page falls back to dragging
const expected = (t) => /pointer lock/i.test(t);
const watch = (p) => { p.on('pageerror', (e) => errs.push(e.stack || String(e))); p.on('console', (m) => { if (m.type() === 'error' && !expected(m.text())) errs.push(m.text()); }); };
// the view tilted until the crosshair (the hook's target) is on what is asked: the pitch, or null
const aimFor = (pg, kind) => pg.evaluate(async (kind) => {
  const a = window.__act; const h = a.mods.find((m) => m.id === 'hook');
  for (let p = -0.2; p < 0.7; p += 0.01) {
    a.cam.pitch = p; await new Promise((r) => setTimeout(r, 50));
    const t = h.target(); if (t?.ok && t.kind === kind) return p;
  }
  return null;
}, kind);
const st = (p) => p.evaluate(() => { const a = window.__act; return { feet: a.ch.feet.map((v) => +v.toFixed(2)), mode: a.ch.mode, pose: a.ch.anim.pose, speed: +a.ch.readout().speed.toFixed(2), yaw: +a.cam.yaw.toFixed(3) }; });

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  for (const [name, vp] of [['phone landscape', { width: 844, height: 390 }], ['phone portrait', { width: 390, height: 844 }]]) {
    const ctx = await browser.newContext({ ...devices['iPhone 13'], viewport: vp });
    const p = await ctx.newPage(); watch(p);
    const t0 = Date.now();
    await p.goto(`${url}/index.html`);
    await p.waitForFunction(() => window.__act?.ready, null, { timeout: 60000 });
    check(true, `${name}: ready in ${Date.now() - t0} ms`);
    if (build) check((await p.locator('.hud.stats').innerText()).includes(build.commit), `${name}: shows version ${build.commit}`);
    await p.waitForTimeout(800); await shot(p, `${name}-start`);
    const cdp = await ctx.newCDPSession(p);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    const x = 90; const y = vp.height - 120;
    await touch('touchStart', [{ x, y, id: 1 }]);
    for (let i = 1; i <= 7; i++) await touch('touchMove', [{ x, y: y - i * 10, id: 1 }]);
    await p.waitForTimeout(900);
    const run = await st(p);
    check(run.pose === 'run' && run.speed > 4, `${name}: the stick runs (${run.pose} ${run.speed} m/s)`);
    for (let i = 8; i <= 12; i++) await touch('touchMove', [{ x, y: y - i * 10, id: 1 }]);
    await p.waitForTimeout(900);
    const sprint = await st(p);
    check(sprint.speed > run.speed, `${name}: pulled further it sprints (${sprint.speed} m/s)`);
    await touch('touchEnd', []);
    const rx = vp.width - 150; const ry = vp.height / 2;
    await touch('touchStart', [{ x: rx, y: ry, id: 2 }]);
    for (let i = 1; i <= 6; i++) await touch('touchMove', [{ x: rx - i * 15, y: ry, id: 2 }]);
    await touch('touchEnd', []); await p.waitForTimeout(200);
    check((await st(p)).yaw !== sprint.yaw, `${name}: dragging the right half turns the view`);
    const jb = await p.locator('.touch-btn.jump').boundingBox();
    await touch('touchStart', [{ x: jb.x + jb.width / 2, y: jb.y + jb.height / 2, id: 3 }]);
    await p.waitForTimeout(150);
    const jump = await st(p);
    await touch('touchEnd', []);
    check(jump.mode === 'air', `${name}: the jump button jumps (${jump.mode})`);
    await p.locator('.views .head').tap(); await p.waitForTimeout(200);
    await p.locator('.views .list button', { hasText: '机关' }).first().tap();
    await p.waitForTimeout(1500);
    const at = await st(p);
    check(at.feet[0] > 40, `${name}: an anchor in the list takes the hero there (${at.feet})`);
    check(await p.locator('.views .list').isHidden(), `${name}: the list folds away again`);
    await shot(p, `${name}-mechs`);
    // the fight buttons: on screen, apart from each other, and each does its thing on the dummies
    const boxes = {};
    for (const b of ['attack', 'jump', 'roll', 'guard', 'crouch', 'lock']) boxes[b] = await p.locator(`.touch-btn.${b}`).boundingBox();
    const size = p.viewportSize();
    const inside = Object.values(boxes).every((b) => b && b.x >= 0 && b.y >= 0 && b.x + b.width <= size.width && b.y + b.height <= size.height);
    const apart = Object.values(boxes).every((a, i, all) => all.every((b, j) => j <= i || a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y));
    check(inside && apart, `${name}: six touch buttons on screen, none over another`);
    const press = async (b, ms = 80, id = 4) => {
      const r = boxes[b]; await touch('touchStart', [{ x: r.x + r.width / 2, y: r.y + r.height / 2, id }]);
      await p.waitForTimeout(ms); await touch('touchEnd', []);
    };
    await p.locator('.views .head').tap(); await p.waitForTimeout(200);
    await p.locator('.views .list button', { hasText: '战斗' }).first().tap(); await p.waitForTimeout(800);
    await press('attack'); await p.waitForTimeout(500);
    const hurt = await p.evaluate(() => window.__act.cb.foes.filter((f) => f.type === 'dummy' && f.hp < f.hpMax).length);
    check(hurt >= 1, `${name}: the attack button hits a dummy (${hurt} hurt)`);
    await press('roll', 60); await p.waitForTimeout(60);
    const rolled = await p.evaluate(() => window.__act.cb.hero.act?.kind);
    await p.waitForTimeout(600);
    check(rolled === 'roll', `${name}: the roll button rolls (${rolled})`);
    const g = boxes.guard; await touch('touchStart', [{ x: g.x + g.width / 2, y: g.y + g.height / 2, id: 5 }]); await p.waitForTimeout(150);
    const guarding = await p.evaluate(() => window.__act.cb.hero.guard); await touch('touchEnd', []);
    check(guarding, `${name}: holding the guard button guards`);
    await press('lock'); await p.waitForTimeout(150);
    const locked = await p.evaluate(() => window.__act.cb.lock?.type);
    check(locked === 'dummy', `${name}: the lock button locks on to a dummy (${locked})`);
    await shot(p, `${name}-fight`);
    await press('lock');
    await p.locator('.feel-btn').tap(); await p.waitForTimeout(200);
    await p.locator('.feel .presets button', { hasText: '沉稳' }).tap();
    const runUp = await p.evaluate(() => window.__act.ch.T.runUp);
    check(runUp === 0.5, `${name}: a feel preset applies (runUp ${runUp})`);
    await shot(p, `${name}-feel`);
    // the move bench: opens over the game, plays a move, lays it out, and closes again
    await p.locator('.bench-btn').tap(); await p.waitForTimeout(300);
    check(await p.locator('.bench').isVisible(), `${name}: the move bench opens`);
    await p.locator('.bench-list button[data-id="combo1"]').tap(); await p.waitForTimeout(700);
    const tPlayed = Number((await p.locator('.bench-ctl .time').textContent()).split(' ')[0]);
    check(tPlayed > 0.2, `${name}: a move in the bench plays (${tPlayed} s in)`);
    await p.locator('.bench-ctl .sheet').tap(); await p.waitForTimeout(600);
    await shot(p, `${name}-bench`);
    await p.locator('.bench-top .close').tap(); await p.waitForTimeout(200);
    check(!(await p.locator('.bench').isVisible()), `${name}: the bench closes back to the test field`);
    // the hook module's level: a seventh button, 钩, that pulls the hero across the gap
    await p.goto('about:blank'); await p.goto(`${url}/index.html#level=mod-hook`);
    await p.waitForFunction(() => window.__act?.ready, null, { timeout: 60000 });
    const hb = await p.locator('.touch-btn.hook').boundingBox();
    const hookApart = hb && hb.x >= 0 && hb.y >= 0 && hb.x + hb.width <= size.width && hb.y + hb.height <= size.height
      && Object.values(boxes).every((b) => hb.x + hb.width <= b.x || b.x + b.width <= hb.x || hb.y + hb.height <= b.y || b.y + b.height <= hb.y);
    check(hookApart, `${name}: the hook level adds a 钩 button, on screen and clear of the others`);
    await p.evaluate(() => { const a = window.__act; a.mx.keys.add('hook'); a.goTo({ at: [0, 0, 6.5], yaw: 0, name: '' }); });
    await p.waitForTimeout(300);
    check((await aimFor(p, 'ledge')) != null, `${name}: the crosshair finds the far edge across the gap`);
    await touch('touchStart', [{ x: hb.x + hb.width / 2, y: hb.y + hb.height / 2, id: 6 }]); await p.waitForTimeout(80); await touch('touchEnd', []);
    await p.waitForTimeout(1600);
    const across = await st(p);
    check(across.feet[2] > 17.3 && across.feet[1] > -0.1, `${name}: the 钩 button pulls the hero across the gap (${across.feet})`);
    await shot(p, `${name}-hook`);
    await ctx.close();
  }
  {
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 } }); watch(p);
    await p.goto(`${url}/frame.html`);
    const f = p.frames()[1];
    await f.waitForFunction(() => window.__act?.ready, null, { timeout: 60000 });
    await f.evaluate(() => localStorage.clear());
    const yaw0 = await f.evaluate(() => window.__act.cam.yaw);
    await p.mouse.move(700, 360); await p.mouse.down();
    for (let i = 1; i <= 10; i++) await p.mouse.move(700 - i * 20, 360);
    await p.mouse.up(); await p.waitForTimeout(100);
    check((await f.evaluate(() => window.__act.cam.yaw)) !== yaw0, 'desktop frame: dragging turns the view (no pointer lock)');
    await p.keyboard.down('KeyW'); await p.waitForTimeout(800);
    const sp = await f.evaluate(() => window.__act.ch.readout().speed); await p.keyboard.up('KeyW');
    check(sp > 4, `desktop frame: W runs (${sp.toFixed(2)} m/s)`);
    await f.evaluate(() => window.__act.goTo('fight')); await p.waitForTimeout(300);
    await p.keyboard.press('KeyJ'); await p.waitForTimeout(400);
    const hit = await f.evaluate(() => window.__act.cb.foes.some((x) => x.type === 'dummy' && x.hp < x.hpMax));
    check(hit, 'desktop frame: J attacks the dummy in front');
    await p.keyboard.down('KeyK'); await p.waitForTimeout(150);
    const gd = await f.evaluate(() => window.__act.cb.hero.guard); await p.keyboard.up('KeyK');
    check(gd, 'desktop frame: K guards');
    await shot(p, 'desktop-frame');
    // the list goes to a gameplay module's own level (the page reloads on it) and back to the test field
    const listOpen = async () => { if (await f.locator('.views .list').isHidden()) await f.locator('.views .head').click(); };
    await listOpen(); await f.locator('.views .list button[data-level="mod-tide"]').click();
    await p.waitForTimeout(500); const f2 = p.frames()[1];
    await f2.waitForFunction(() => window.__act?.ready, null, { timeout: 60000 });
    const lv = await f2.evaluate(() => ({ name: window.__act.level.name, mods: window.__act.mods.map((m) => m.id) }));
    check(lv.name === '潮水涨落' && lv.mods.join() === 'tide', `desktop frame: the list opens the tide module's level (${lv.name}, ${lv.mods})`);
    const s0 = await f2.evaluate(() => window.__act.level.waters[0].max[1]);
    await f2.evaluate(() => window.__act.mods[0].setTime(20)); await p.waitForTimeout(300);
    const s1 = await f2.evaluate(() => window.__act.level.waters[0].max[1]);
    check(s0 < -3.5 && s1 > -0.5, `desktop frame: the bay's water is low, then high (${s0.toFixed(2)} -> ${s1.toFixed(2)})`);
    check((await f2.locator('.hud.stats').textContent()).includes('潮水'), 'desktop frame: the panel shows the tide');
    await shot(p, 'desktop-tide');
    if (await f2.locator('.views .list').isHidden()) await f2.locator('.views .head').click();
    await f2.locator('.views .list button[data-level="gym"]').click();
    await p.waitForTimeout(500); const f3 = p.frames()[1];
    await f3.waitForFunction(() => window.__act?.ready, null, { timeout: 60000 });
    // the hook's level: X with the hook, looking across the gap
    if (await f3.locator('.views .list').isHidden()) await f3.locator('.views .head').click();
    await f3.locator('.views .list button[data-level="mod-hook"]').click();
    await p.waitForTimeout(500); const f4 = p.frames()[1];
    await f4.waitForFunction(() => window.__act?.ready, null, { timeout: 60000 });
    const lh = await f4.evaluate(() => ({ name: window.__act.level.name, mods: window.__act.mods.map((m) => m.id) }));
    check(lh.name === '钩索' && lh.mods.join() === 'hook', `desktop frame: the list opens the hook module's level (${lh.name}, ${lh.mods})`);
    await f4.evaluate(() => { const a = window.__act; a.mx.keys.add('hook'); a.goTo({ at: [0, 0, 6.5], yaw: 0, name: '' }); });
    await p.waitForTimeout(300);
    check((await aimFor(f4, 'ledge')) != null, 'desktop frame: the crosshair finds the far edge across the gap');
    check((await f4.locator('.hud.stats').textContent()).includes('墙沿'), 'desktop frame: the panel says the edge is what it holds');
    await p.keyboard.down('KeyX'); await p.waitForTimeout(250);
    check(await f4.locator('.crosshair.ok').isVisible(), 'desktop frame: X held shows the crosshair, green on the edge');
    await shot(p, 'desktop-hook-aim');
    await p.keyboard.up('KeyX'); await p.waitForTimeout(1600);
    const fh = await f4.evaluate(() => window.__act.ch.feet);
    check(fh[2] > 17.3 && fh[1] > -0.1, `desktop frame: X let go hooks across the gap (${fh.map((v) => v.toFixed(2))})`);
    await shot(p, 'desktop-hook');
    if (await f4.locator('.views .list').isHidden()) await f4.locator('.views .head').click();
    await f4.locator('.views .list button[data-level="gym"]').click();
    await p.waitForTimeout(500); const f5 = p.frames()[1];
    await f5.waitForFunction(() => window.__act?.ready, null, { timeout: 60000 });
    check((await f5.evaluate(() => window.__act.level.name)) === '测试场', 'desktop frame: and back to the test field');
  }
  check(errs.length === 0, `no page errors${errs.length ? `: ${errs.join(' | ')}` : ''}`);
} finally {
  await browser.close(); srv.close();
}
console.log(fails.length ? `${fails.length} failed` : 'all passed');
process.exitCode = fails.length ? 1 : 0;
