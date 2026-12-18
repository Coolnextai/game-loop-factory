// Checks a bundle of the whitebox runtime the way it is played: served with a
// strict content policy like a claude.ai page, on a phone in landscape and
// portrait (touch stick, sprint, turning, the jump button, the anchor list, the
// fight buttons on the dummies, a feel preset, the move bench, the hook button
// on the hook course: a tap shoots where the crosshair is; the F button, named for
// what F would do: 说话 by the keeper, taps talk it through and it hands over the key; 开箱 by
// the chest, a tap opens it; 悬赏 by the board, a tap opens its bounties and 接 takes one; 买卖 by the peddler; 扔 in the bag drops a thing at the feet; the page loaded again keeps the save) and on a desktop
// inside a sandboxed frame (no pointer lock: drag to turn; J attacks, K guards;
// the tide pool's water comes in, C held dives in it with the breath shown;
// X held shows the crosshair and let go hooks across the gap by its far edge;
// F talks to the keeper a line a press, the key handed over; ` opens the test console, 手感 the feel panel; I opens the bag, the game
// waits, E wears and uses, E on the pelts asks and E again throws them away, Escape closes; F through the
// peddler's talk opens its shop: E buys a potion, E sells a pelt; on a phone the 背包 button, taps on a cell and 穿上, 关).
// The gameplay modules are in the test field: the list switches to no other level.
// Exits 1 if anything fails.
//   node scripts/act-pagecheck.mjs <bundle dir> [screenshot dir]
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';


// a tap on a cell of a panel focuses it; a tap on the focused one does its first action (panel.js, SC.8): focus only
async function focusCell(p, text) {
  let c = p.locator('.hud.panel .cell', { hasText: text });
  // a panel with pages (the bag, SR.4): the page that has it first
  if (!(await c.count())) {
    const tabs = p.locator('.hud.panel .tab');
    for (let i = 0; i < await tabs.count(); i++) { await tabs.nth(i).tap(); await p.waitForTimeout(120); c = p.locator('.hud.panel .cell', { hasText: text }); if (await c.count()) break; }
  }
  if (!/\bon\b/.test(await c.getAttribute('class'))) { await c.tap(); await p.waitForTimeout(150); }
}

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
    // The physics step reads the previous rendered camera. A timer can return the previous target.
    a.cam.pitch = p;
    const deadline = performance.now() + 5000;
    for (let i = 0; i < 2; i++) {
      const at = a.steps;
      while (a.steps === at && performance.now() < deadline) await new Promise(requestAnimationFrame);
      if (a.steps === at) return null;
    }
    const t = h.target(); if (t?.ok && t.kind === kind) return p;
  }
  return null;
}, kind);
const crossed = (page) => page.waitForFunction(() => {
  const p = window.__act.ch.feet;
  return p[2] > 61.3 && p[1] > -0.1 && window.__act.ch.readout().grounded;
}, null, { timeout: 10000 }).catch(() => {}); // check the actual position below, even on failure
const hitDummy = (page) => page.waitForFunction(() => window.__act.cb.foes.some((f) =>
  f.type === 'dummy' && f.hp < f.hpMax), null, { timeout: 5000 }).catch(() => {});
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
    // (a software renderer draws few frames, and a frame counts at most 0.1 s: wait for the run, up to 4 s).
    // The hero runs on to the steps ahead, where the pose flickers to a fall between treads: what counts is
    // the top speed it ran at, sampled every 20 ms, not the one moment a check happens to look
    const top = () => p.evaluate(() => { const m = window.__top; window.__top = { run: 0, any: 0 }; return m; });
    await p.evaluate(() => { window.__top = { run: 0, any: 0 }; setInterval(() => { const r = window.__act.ch.readout(); const t = window.__top; t.any = Math.max(t.any, r.speed); if (r.pose === 'run') t.run = Math.max(t.run, r.speed); }, 20); });
    await p.waitForFunction(() => window.__top.run > 4, null, { timeout: 4000 }).catch(() => {});
    const run = await top();
    check(run.run > 4, `${name}: the stick runs (run ${run.run.toFixed(1)} m/s)`);
    for (let i = 8; i <= 12; i++) await touch('touchMove', [{ x, y: y - i * 10, id: 1 }]);
    await p.waitForFunction((speed) => window.__top.any > speed + 1, run.run, { timeout: 5000 }).catch(() => {});
    const sprint = await top();
    check(sprint.any > run.run + 1, `${name}: pulled further it sprints (${sprint.any.toFixed(1)} m/s)`);
    await touch('touchEnd', []);
    const rx = vp.width - 150; const ry = vp.height / 2;
    await touch('touchStart', [{ x: rx, y: ry, id: 2 }]);
    for (let i = 1; i <= 6; i++) await touch('touchMove', [{ x: rx - i * 15, y: ry, id: 2 }]);
    await touch('touchEnd', []); await p.waitForTimeout(200);
    check((await st(p)).yaw !== sprint.yaw, `${name}: dragging the right half turns the view`);
    // A sprint can end on the climbing wall. Test the jump button from a known walkable floor.
    await p.evaluate(() => { const a = window.__act; a.goTo({ at: a.level.spawn, yaw: 0, name: '' }); });
    await p.waitForFunction(() => window.__act.ch.readout().grounded && window.__act.ch.mode !== 'pull');
    const jb = await p.locator('.touch-btn.jump').boundingBox();
    await touch('touchStart', [{ x: jb.x + jb.width / 2, y: jb.y + jb.height / 2, id: 3 }]);
    await p.waitForFunction(() => window.__act.ch.mode === 'air', null, { timeout: 5000 }).catch(() => {});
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
    await press('attack'); await hitDummy(p);
    const hurt = await p.evaluate(() => window.__act.cb.foes.filter((f) => f.type === 'dummy' && f.hp < f.hpMax).length);
    check(hurt >= 1, `${name}: the attack button hits a dummy (${hurt} hurt)`);
    // Watch during the press. A second read after a successful wait can miss a short roll.
    const [rolled] = await Promise.all([
      p.waitForFunction(() => window.__act.cb.hero.act?.kind === 'roll', null, { timeout: 5000 })
        .then(() => true, (err) => { if (err.name === 'TimeoutError') return false; throw err; }),
      press('roll', 60),
    ]);
    await p.waitForFunction(() => window.__act.cb.hero.act?.kind !== 'roll');
    check(rolled, `${name}: the roll button rolls`);
    const g = boxes.guard; await touch('touchStart', [{ x: g.x + g.width / 2, y: g.y + g.height / 2, id: 5 }]);
    await p.waitForFunction(() => window.__act.cb.hero.guard, null, { timeout: 5000 }).catch(() => {});
    const guarding = await p.evaluate(() => window.__act.cb.hero.guard); await touch('touchEnd', []);
    check(guarding, `${name}: holding the guard button guards`);
    await press('lock');
    await p.waitForFunction(() => window.__act.cb.lock, null, { timeout: 5000 }).catch(() => {});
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
    await p.locator('.bench-list button[data-id="combo1"]').tap();
    // The bench advances on rendered frames. Read the displayed playhead before the clip loops.
    const played = await p.waitForFunction(() => {
      const t = parseFloat(document.querySelector('.bench-ctl .time')?.textContent);
      return t > 0.2 && t;
    }, null, { timeout: 12000 });
    const tPlayed = await played.jsonValue();
    await played.dispose();
    check(tPlayed > 0.2, `${name}: a move in the bench plays (${tPlayed} s in)`);
    await p.locator('.bench-ctl .sheet').tap(); await p.waitForTimeout(600);
    await shot(p, `${name}-bench`);
    await p.locator('.bench-top .close').tap(); await p.waitForTimeout(200);
    check(!(await p.locator('.bench').isVisible()), `${name}: the bench closes back to the test field`);
    // the hook is the hero's from the start in the test field: a seventh button, 钩, that pulls it across the gap
    const hb = await p.locator('.touch-btn.hook').boundingBox();
    const hookApart = hb && hb.x >= 0 && hb.y >= 0 && hb.x + hb.width <= size.width && hb.y + hb.height <= size.height
      && Object.values(boxes).every((b) => hb.x + hb.width <= b.x || b.x + b.width <= hb.x || hb.y + hb.height <= b.y || b.y + b.height <= hb.y);
    check(hookApart, `${name}: the test field has a 钩 button, on screen and clear of the others`);
    await p.evaluate(() => window.__act.goTo({ at: [0, 0, 50.5], yaw: 0, name: '' }));
    await p.waitForTimeout(300);
    check((await aimFor(p, 'ledge')) != null, `${name}: the crosshair finds the far edge across the gap`);
    await touch('touchStart', [{ x: hb.x + hb.width / 2, y: hb.y + hb.height / 2, id: 6 }]);
    await p.waitForFunction(() => window.__act.mods.find((m) => m.id === 'hook').readout().aiming, null, { timeout: 5000 });
    await touch('touchEnd', []);
    await crossed(p);
    const across = await st(p);
    check(across.feet[2] > 61.3 && across.feet[1] > -0.1, `${name}: the 钩 button pulls the hero across the gap (${across.feet})`);
    await shot(p, `${name}-hook`);
    // the F button (named for what F would do): hidden with nothing in reach; by the keeper it reads 说话, taps talk it through, the key is handed over
    check(!(await p.locator('.touch-btn.talk').isVisible()), `${name}: no F button with nothing in reach`);
    await p.evaluate(() => window.__act.goTo({ at: [37.5, 0, 37.4], yaw: 0, name: '' }));
    await p.waitForTimeout(400);
    const tb = await p.locator('.touch-btn.talk').boundingBox();
    const talkApart = tb && tb.x >= 0 && tb.y >= 0 && tb.x + tb.width <= size.width && tb.y + tb.height <= size.height
      && [...Object.values(boxes), hb].every((b) => tb.x + tb.width <= b.x || b.x + b.width <= tb.x || tb.y + tb.height <= b.y || b.y + b.height <= tb.y);
    check(talkApart, `${name}: by the keeper the F button shows, on screen and clear of the others`);
    const said0 = (await p.locator('.touch-btn.talk').textContent()).trim();
    check(said0 === '说话', `${name}: by the keeper the F button reads 说话 (${said0})`);
    for (let i = 0; i < 3 && tb; i++) {
      await touch('touchStart', [{ x: tb.x + tb.width / 2, y: tb.y + tb.height / 2, id: 7 }]); await p.waitForTimeout(80); await touch('touchEnd', []);
      await p.waitForTimeout(200);
      if (i === 0) { check((await p.locator('.hud.talkbox').textContent()).includes('守门人'), `${name}: a tap on 说话 opens the talk`); await shot(p, `${name}-talk`); }
    }
    const kept = await p.evaluate(() => window.__act.mx.readout().keys);
    check(kept.includes('院门钥匙'), `${name}: talked through, the keeper hands over the key (${kept})`);
    // the bag (the test field has items): a 包 button; a tap opens it and the game waits; a tap on the blade, then 穿上; 关
    const bb = await p.locator('.touch-btn.bag').boundingBox();
    const bagApart = bb && bb.x >= 0 && bb.y >= 0 && bb.x + bb.width <= size.width && bb.y + bb.height <= size.height
      && [...Object.values(boxes), hb, tb].filter(Boolean).every((b) => bb.x + bb.width <= b.x || b.x + b.width <= bb.x || bb.y + bb.height <= b.y || b.y + b.height <= bb.y);
    check(bagApart, `${name}: a 包 button, on screen and clear of the others`);
    await p.evaluate(() => { const w = window.__act.world; w.bag.give('blade'); w.bag.give('potion', 2); });
    await p.locator('.touch-btn.bag').tap();
    await p.locator('.hud.panel').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    const pb = await p.locator('.hud.panel').boundingBox();
    check(!!pb && pb.x >= 0 && pb.y >= 0 && pb.x + pb.width <= size.width + 1, `${name}: a tap on 包 opens the bag, on screen (${pb && [pb.x, pb.y, pb.width, pb.height].map(Math.round)})`);
    const n0 = await p.evaluate(() => window.__act.steps); await p.waitForTimeout(500);
    check(n0 === await p.evaluate(() => window.__act.steps), `${name}: the game waits while the bag is open`);
    await shot(p, `${name}-bag`);
    await focusCell(p, '铁刃');
    await p.locator('.hud.panel .acts button', { hasText: '穿上' }).tap(); await p.waitForTimeout(150);
    const worn = await p.evaluate(() => [window.__act.world.state.equip.weapon, window.__act.cb.hero.dmgMul]);
    check(worn[0] === 'blade' && Math.abs(worn[1] - 1.3) < 1e-9, `${name}: a tap on the blade, then 穿上, wears it (${worn})`);
    await p.locator('.hud.panel .x').tap();
    // Like the desktop check, wait for the simulation to resume. With software
    // rendering, the next frame can arrive after the old 400 ms sleep.
    await p.waitForFunction((n) => window.__act.steps > n, n0, { timeout: 5000 }).catch(() => {});
    const n1 = await p.evaluate(() => window.__act.steps);
    check(!(await p.locator('.hud.panel').isVisible()) && n1 > n0, `${name}: 关 closes the bag and the game goes on`);
    // a thing thrown out of the bag lands at the hero's feet as a pickup: 背包, the potion, 扔, 是
    await p.locator('.touch-btn.bag').tap(); await p.waitForTimeout(250);
    await focusCell(p, '回春药');
    await p.locator('.hud.panel .acts button', { hasText: '扔' }).tap(); await p.waitForTimeout(150);
    await p.locator('.hud.panel button[data-yes]').tap(); await p.waitForTimeout(150);
    await p.locator('.hud.panel .x').tap(); await p.waitForTimeout(400);
    const thrown = await p.evaluate(() => window.__act.mods.find((m) => m.id === 'things').readout().pickups.filter((id) => id.startsWith('thrown')));
    check(thrown.length === 1, `${name}: 扔 in the bag drops the potion at the hero's feet as a pickup (${thrown})`);
    await shot(p, `${name}-thrown`);
    // a chest: the F button reads 开箱, a tap opens it; by the board it reads 悬赏
    await p.evaluate(() => window.__act.goTo({ at: [16, 0, 45.4], yaw: 0, name: '' }));
    await p.waitForTimeout(400);
    const said1 = (await p.locator('.touch-btn.talk').textContent()).trim();
    check(said1 === '开箱', `${name}: by the chest the F button reads 开箱 (${said1})`);
    await shot(p, `${name}-chest`);
    const cb3 = await p.locator('.touch-btn.talk').boundingBox();
    if (cb3) { await touch('touchStart', [{ x: cb3.x + cb3.width / 2, y: cb3.y + cb3.height / 2, id: 9 }]); await p.waitForTimeout(80); await touch('touchEnd', []); await p.waitForTimeout(250); }
    const opened = await p.evaluate(() => window.__act.mods.find((m) => m.id === 'things').readout().opened);
    check(opened.includes('gym-chest'), `${name}: a tap on 开箱 opens the chest (${opened})`);
    await p.evaluate(() => window.__act.goTo({ at: [22, 0, 47.6], yaw: 0, name: '' }));
    await p.waitForTimeout(400);
    const said2 = (await p.locator('.touch-btn.talk').textContent()).trim();
    check(said2 === '悬赏', `${name}: by the board the F button reads 悬赏 (${said2})`);
    // a tap on 悬赏 opens the bounty panel; 接 takes the first bounty (收狼皮); 关
    const bb3 = await p.locator('.touch-btn.talk').boundingBox();
    if (bb3) { await touch('touchStart', [{ x: bb3.x + bb3.width / 2, y: bb3.y + bb3.height / 2, id: 10 }]); await p.waitForTimeout(80); await touch('touchEnd', []); await p.waitForTimeout(250); }
    const boardTitle = await p.evaluate(() => window.__act.panel.readout()?.title);
    check(boardTitle === '悬赏板', `${name}: a tap on 悬赏 opens the bounty panel (${boardTitle})`);
    if (boardTitle) {
      await p.locator('.hud.panel .acts button', { hasText: '接' }).tap(); await p.waitForTimeout(150);
      const taken = await p.evaluate(() => window.__act.world.quests.stateOf('q-pelts'));
      check(taken === 'active', `${name}: 接 takes the bounty (${taken})`);
      await shot(p, `${name}-bounty`);
      await p.locator('.hud.panel .x').tap(); await p.waitForTimeout(200);
    }
    // the peddler: the F button reads 买卖; two taps talk it through and its shop opens; a tap on 买 buys a potion
    await p.evaluate(() => { window.__act.world.state.wallet.gold = 20; window.__act.goTo({ at: [27, 0, 44.6], yaw: 0, name: '' }); });
    await p.waitForTimeout(400);
    const said3 = (await p.locator('.touch-btn.talk').textContent()).trim();
    check(said3 === '买卖', `${name}: by the peddler the F button reads 买卖 (${said3})`);
    const tb2 = await p.locator('.touch-btn.talk').boundingBox();
    for (let i = 0; i < 2 && tb2; i++) { await touch('touchStart', [{ x: tb2.x + tb2.width / 2, y: tb2.y + tb2.height / 2, id: 8 }]); await p.waitForTimeout(80); await touch('touchEnd', []); await p.waitForTimeout(250); }
    const shopTitle = await p.evaluate(() => window.__act.panel.readout()?.title);
    check(shopTitle === '货郎的店', `${name}: talked through, the peddler's shop opens (${shopTitle})`);
    await shot(p, `${name}-shop`);
    if (shopTitle) {
      await p.locator('.hud.panel .acts button', { hasText: '买' }).tap(); await p.waitForTimeout(150);
      const got = await p.evaluate(() => [window.__act.world.state.wallet.gold, window.__act.world.bag.count('potion')]);
      check(got[0] === 12 && got[1] >= 1, `${name}: a tap on 买 buys a potion for 8 (${got[0]} gold left)`);
      await p.locator('.hud.panel .x').tap(); await p.waitForTimeout(200);
    }
    // the save (W2.11): the page loaded again keeps the gold, the potion and the bounty taken
    await p.waitForTimeout(1000);
    const before = await p.evaluate(() => [window.__act.world.state.wallet.gold, window.__act.world.bag.count('potion'), window.__act.world.quests.stateOf('q-pelts')]);
    await p.reload(); await p.waitForFunction(() => window.__act?.ready, null, { timeout: 60000 });
    const after = await p.evaluate(() => [window.__act.world.state.wallet.gold, window.__act.world.bag.count('potion'), window.__act.world.quests.stateOf('q-pelts')]);
    check(JSON.stringify(after) === JSON.stringify(before), `${name}: loaded again, the save is still there (${after.join(', ')})`);
    await ctx.close();
  }
  {
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 } }); watch(p);
    await p.goto(`${url}/frame.html`);
    const f = p.frames()[1];
    // A panel pauses physics. Let the frame read each real key before sending the next one.
    const pressKey = async (k) => {
      await p.keyboard.press(k);
      await f.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    };
    await f.waitForFunction(() => window.__act?.ready, null, { timeout: 60000 });
    await f.evaluate(() => localStorage.clear());
    // the test field opens with the key list (its ui.help): a click closes it, as a player would
    if (await f.locator('.hud.help').isVisible()) { await f.locator('.hud.help').click(); await p.waitForTimeout(100); }
    check(!(await f.locator('.hud.help').isVisible()), 'desktop frame: the key list the test field opens with closes on a click');
    const yaw0 = await f.evaluate(() => window.__act.cam.yaw);
    await p.mouse.move(700, 360); await p.mouse.down();
    for (let i = 1; i <= 10; i++) await p.mouse.move(700 - i * 20, 360);
    await p.mouse.up(); await p.waitForTimeout(100);
    check((await f.evaluate(() => window.__act.cam.yaw)) !== yaw0, 'desktop frame: dragging turns the view (no pointer lock)');
    await p.keyboard.down('KeyW');
    await f.waitForFunction(() => window.__act.ch.readout().speed > 4, null, { timeout: 5000 }).catch(() => {});
    const sp = await f.evaluate(() => window.__act.ch.readout().speed); await p.keyboard.up('KeyW');
    check(sp > 4, `desktop frame: W runs (${sp.toFixed(2)} m/s)`);
    await f.evaluate(() => window.__act.goTo('fight'));
    await f.waitForFunction(() => window.__act.ch.readout().grounded);
    await pressKey('KeyJ'); await hitDummy(f);
    const hit = await f.evaluate(() => window.__act.cb.foes.some((x) => x.type === 'dummy' && x.hp < x.hpMax));
    check(hit, 'desktop frame: J attacks the dummy in front');
    await p.keyboard.down('KeyK');
    await f.waitForFunction(() => window.__act.cb.hero.guard, null, { timeout: 5000 }).catch(() => {});
    const gd = await f.evaluate(() => window.__act.cb.hero.guard); await p.keyboard.up('KeyK');
    check(gd, 'desktop frame: K guards');
    await shot(p, 'desktop-frame');
    // the tide pool, in the test field: low water, then high; diving in it holds the breath
    await f.evaluate(() => window.__act.goTo('tide')); await p.waitForTimeout(300);
    const tideW = () => f.evaluate(() => window.__act.level.waters.find((w) => w.id === 'tide').max[1]);
    const s0 = await tideW();
    await f.evaluate(() => window.__act.mods.find((m) => m.id === 'tide').setTime(20)); await p.waitForTimeout(300);
    const s1 = await tideW();
    check(s0 < -3.5 && s1 > -0.5, `desktop frame: the tide pool's water is low, then high (${s0.toFixed(2)} -> ${s1.toFixed(2)})`);
    check((await f.locator('.hud.stats').textContent()).includes('潮水'), 'desktop frame: the panel shows the tide');
    await shot(p, 'desktop-tide');
    await f.evaluate(() => window.__act.ch.teleport([-50, -1.8, 6], 0)); await p.waitForTimeout(400);
    await p.keyboard.down('KeyC');
    await f.waitForFunction(() => window.__act.ch.under > 0.5, null, { timeout: 6000 }).catch(() => {});
    const dv = await f.evaluate(() => ({ pose: window.__act.ch.anim.pose, under: window.__act.ch.under }));
    const breathShown = (await f.locator('.hud.stats').textContent()).includes('憋气');
    await shot(p, 'desktop-dive');
    await p.keyboard.up('KeyC');
    check(dv.pose === 'dive' && dv.under > 0.5 && breathShown, `desktop frame: C held in deep water dives, holding the breath (${dv.pose}, ${dv.under.toFixed(1)} s, panel ${breathShown})`);
    // the hook course: X held aims, let go hooks across the gap
    await f.evaluate(() => window.__act.goTo({ at: [0, 0, 50.5], yaw: 0, name: '' }));
    await p.waitForTimeout(300);
    check((await aimFor(f, 'ledge')) != null, 'desktop frame: the crosshair finds the far edge across the gap');
    check((await f.locator('.hud.stats').textContent()).includes('墙沿'), 'desktop frame: the panel says the edge is what it holds');
    await p.keyboard.down('KeyX');
    await f.locator('.crosshair.ok').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    check(await f.locator('.crosshair.ok').isVisible(), 'desktop frame: X held shows the crosshair, green on the edge');
    await shot(p, 'desktop-hook-aim');
    await p.keyboard.up('KeyX'); await crossed(f);
    const fh = await f.evaluate(() => window.__act.ch.feet);
    check(fh[2] > 61.3 && fh[1] > -0.1, `desktop frame: X let go hooks across the gap (${fh.map((v) => v.toFixed(2))})`);
    await shot(p, 'desktop-hook');
    const lv = await f.locator('.views .list button.level').allInnerTexts();
    const names = ['山谷牧场', '星火兽谷', '风铃原野', '雪夜驿站', '沙泉守卫', '海盗岛', '营地'];
    check(lv.length === names.length && names.every((n, i) => lv[i].includes(n)), `desktop frame: the menu offers the games (the ranch first), the sample and the camp (${lv.join(' / ')})`);
    // the people's yard: by the keeper, what to press; F a line a press; the key handed over at the end
    await f.evaluate(() => window.__act.goTo({ at: [37.5, 0, 37.4], yaw: 0, name: '' }));
    await p.waitForTimeout(400);
    { const fc = await f.locator('.hud.fchip').textContent(); check(fc.includes('F') && fc.includes('说话'), `desktop frame: by the keeper the F chip floats over the keeper (${fc})`); }
    await pressKey('KeyF');
    await f.locator('.hud.talkbox').waitFor({ state: 'visible', timeout: 5000 });
    const said = await f.locator('.hud.talkbox').textContent();
    check(said.includes('守门人') && said.includes('1/2'), `desktop frame: F opens the talk (${said})`);
    await shot(p, 'desktop-talk');
    await pressKey('KeyF'); await pressKey('KeyF');
    const keys = await f.evaluate(() => window.__act.mx.readout().keys);
    check(keys.includes('院门钥匙'), `desktop frame: talked through, the keeper hands over the key (${keys})`);
    // the bag: I opens it and the game waits (W held moves nothing); E wears the blade, E uses a potion; on the pelts E asks, E throws away; Escape
    await f.evaluate(() => { const a = window.__act; a.world.bag.give('blade'); a.world.bag.give('potion', 2); a.world.bag.give('pelt', 3); a.cb.hero.hp = 4; });
    await pressKey('KeyI');
    await f.locator('.hud.panel').waitFor({ state: 'visible', timeout: 5000 });
    check(await f.locator('.hud.panel').isVisible(), 'desktop frame: I opens the bag');
    const m0 = await f.evaluate(() => ({ n: window.__act.steps, at: window.__act.ch.feet.join() }));
    await p.keyboard.down('KeyW'); await p.waitForTimeout(500); await p.keyboard.up('KeyW');
    const m1 = await f.evaluate(() => ({ n: window.__act.steps, at: window.__act.ch.feet.join() }));
    check(m0.n === m1.n && m0.at === m1.at, 'desktop frame: the game waits while the bag is open (W held moves nothing)');
    await pressKey('KeyR'); // the bag opens on 身上: R to the next page, 武器 (SR.4)
    { const r = await f.evaluate(() => window.__act.panel.readout()); check(r.tabs[0] === '身上' && r.tab === 'weapons' && r.cell === '铁刃', `desktop frame: the bag has pages, R goes to 武器 (${r.tabs.join(' ')}; on ${r.cell})`); }
    await shot(p, 'desktop-bag');
    await pressKey('KeyE');
    const w1 = await f.evaluate(() => [window.__act.world.state.equip.weapon, window.__act.cb.hero.dmgMul]);
    check(w1[0] === 'blade' && Math.abs(w1[1] - 1.3) < 1e-9, `desktop frame: E wears the blade (${w1})`);
    await pressKey('KeyE');
    const hp = await f.evaluate(() => [window.__act.cb.hero.hp, window.__act.world.bag.count('potion')]);
    check(hp[0] === 9 && hp[1] === 1, `desktop frame: E then uses a potion (hp ${hp[0]}, ${hp[1]} left)`);
    await pressKey('KeyR'); await pressKey('KeyE'); // (the blade worn, 武器 went: on 药; R to the pelts' page)
    const ask = await f.evaluate(() => window.__act.panel.readout().asking);
    await pressKey('KeyE');
    const pelts = await f.evaluate(() => window.__act.world.bag.count('pelt'));
    check(!!ask && ask.includes('狼皮') && pelts === 0, `desktop frame: on the pelts E asks first (${ask}), E again throws them away (${pelts} left)`);
    await pressKey('Escape');
    await f.waitForFunction((n) => window.__act.steps > n, m1.n, { timeout: 5000 }).catch(() => {});
    check(!(await f.locator('.hud.panel').isVisible()) && (await f.evaluate(() => window.__act.steps)) > m1.n, 'desktop frame: Escape closes the bag and the game goes on');
    // the peddler: F through its talk opens its shop; E buys a potion (8 gold); down to the bag, E sells a pelt (2)
    await f.evaluate(() => { const a = window.__act; a.world.state.wallet.gold = 20; while (a.world.bag.slots.length) a.world.bag.take(a.world.bag.slots[0].item, a.world.bag.slots[0].n); a.world.bag.give('pelt', 2); a.goTo({ at: [27, 0, 44.6], yaw: 0, name: '' }); });
    await p.waitForTimeout(400);
    await pressKey('KeyF'); await pressKey('KeyF');
    await f.locator('.hud.panel').waitFor({ state: 'visible', timeout: 5000 });
    const sh = await f.evaluate(() => window.__act.panel.readout());
    check(sh?.title === '货郎的店' && sh.cell === '回春药', `desktop frame: F through the peddler's talk opens its shop (${sh?.title}, on ${sh?.cell})`);
    await shot(p, 'desktop-shop');
    await pressKey('KeyE');
    const b1 = await f.evaluate(() => [window.__act.world.state.wallet.gold, window.__act.world.bag.count('potion')]);
    check(b1[0] === 12 && b1[1] === 1, `desktop frame: E buys a potion for 8 (${b1})`);
    await pressKey('ArrowDown'); await pressKey('KeyE');
    const sold = await f.evaluate(() => [window.__act.world.state.wallet.gold, window.__act.world.bag.count('pelt')]);
    check(sold[0] === 14 && sold[1] === 1, `desktop frame: down to the bag, E sells a pelt for 2 (${sold})`);
    await pressKey('Escape');
    // ` opens the test console where it is on (SC.6: the test field has it), else the feel panel; the 手感 button opens that
    await pressKey('Backquote');
    await f.locator('.console').waitFor({ state: 'visible', timeout: 5000 });
    check(await f.locator('.console').isVisible(), 'desktop frame: ` opens the test console');
    await pressKey('Backquote');
    await f.locator('.console').waitFor({ state: 'hidden', timeout: 5000 });
    check(!(await f.locator('.console').isVisible()), 'desktop frame: ` again closes it');
    await f.locator('.feel-btn').click();
    await f.locator('.feel').waitFor({ state: 'visible', timeout: 5000 });
    check(await f.locator('.feel').isVisible(), 'desktop frame: the 手感 button opens the feel panel');
    await f.locator('.feel-btn').click();
    await f.locator('.feel').waitFor({ state: 'hidden', timeout: 5000 });
    // R: the level as it starts (every module reset: the cards module with them)
    await pressKey('KeyR');
    const home = await f.evaluate(() => { const a = window.__act; return { at: a.ch.feet.map((v) => +v.toFixed(1)), d: Math.hypot(a.ch.feet[0] - a.level.spawn[0], a.ch.feet[2] - a.level.spawn[2]) }; });
    check(home.d < 1.5, `desktop frame: R goes back to the start (${home.at})`);
    await p.close();
  }
  {
    // the camp (W2.12, W2.20): one sentence in the chat box changes the game; the page loads it again with the change; undone
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 } }); watch(p);
    await p.goto(`${url}/index.html#level=camp`);
    await p.waitForFunction(() => window.__act?.ready, null, { timeout: 60000 });
    const blades = () => p.evaluate(() => window.__act.mods.find((m) => m.id === 'people').shop('camp-peddler').stock().find((s) => s.item === 'blade')?.n);
    check((await blades()) === 1, 'camp: the peddler has one blade');
    await p.locator('.views .head').click(); await p.locator('.views button.chat').click();
    await p.locator('.chat input').fill('货郎多卖一把铁刃'); await p.locator('.chat .say button').click();
    check((await p.locator('.chat .note').innerText()).includes('1 个 → 2 个'), 'camp: the chat box says what the sentence changed');
    await p.waitForFunction(() => window.__act?.ready && window.__act.mods.find((m) => m.id === 'people').shop('camp-peddler').stock().find((s) => s.item === 'blade')?.n === 2, null, { timeout: 60000 });
    check(true, 'camp: loaded again, the peddler has two blades');
    await shot(p, 'camp-chat');
    await p.locator('.views .head').click(); await p.locator('.views button.chat').click();
    await p.locator('.chat [data-undo]').click();
    await p.waitForFunction(() => window.__act?.ready && window.__act.mods.find((m) => m.id === 'people').shop('camp-peddler').stock().find((s) => s.item === 'blade')?.n === 1, null, { timeout: 60000 });
    check(true, 'camp: undone, one blade again');
    await p.close();
  }
  // Begin at the end of a run. The solver/headless tests play the fight, this tests the browser boundary:
  // real panel, real slot, next map's edited start, a full navigation and finally reopening the original URL.
  for (const [device, options] of [['desktop', { viewport: { width: 1280, height: 720 } }], ['touch', { ...devices['iPhone 13'], viewport: { width: 844, height: 390 } }]]) {
    const p = await browser.newPage(options); watch(p);
    await p.goto(url + '/build.json');
    const slot = device === 'desktop' ? 'oasis@verify' : 'oasis';
    const href = url + '/index.html?level=oasis' + (device === 'desktop' ? '&as=' + slot : '');
    await p.evaluate(async (slot) => {
      const load = async (k) => (await fetch('levels/' + k + '.json')).json();
      const camp = await load('oasis'); const after = await load('oasis2');
      after.title = '盐湖·改过'; after.start.gold = 123;
      localStorage.setItem('glf-edit:' + slot, JSON.stringify({ v: 1, game: { camp, dungeons: { oasis2: after } }, history: [] }));
      localStorage.setItem('glf-save:' + slot, JSON.stringify({ v: 1, meta: { stats: { cycle: 2, points: 4 }, wallet: { gold: 8 }, flags: { [camp.waves.flag]: true } } }));
    }, slot);
    await p.goto(href);
    const press = (match) => p.getByRole('button', { name: match })[device === 'touch' ? 'tap' : 'click']();
    await p.locator('.panel .top').waitFor();
    check((await p.locator('.panel .top').innerText()).includes('强化点数 4'), device + ': reopening settlement gives no extra points');
    check(!(await p.locator('.modebar').isVisible()), device + ': the camera toggle does not cover the result panel');
    await press(/^硬弩箭 2 点/); await press(/点这一格/);
    await shot(p, device + '-tree');
    await press(/^第 4 夜/); await press(/开始第 4 夜/);
    for (const step of ['next map', 'reopened']) {
      if (step === 'reopened') { await p.goto('about:blank'); await p.goto(href); }
      await p.waitForFunction(() => window.__act?.levelName === 'oasis2', null, { timeout: 60000 });
      check(await p.evaluate(() => {
        const { world, level } = window.__act;
        return level.title === '盐湖·改过' && level.cycle === 3 && world.state.wallet.gold === 127
          && world.state.stats.points === 2 && world.state.stats.tree?.includes('bolts')
          && level.line.builds.find((b) => b.id === 'tower').shoots.dmg === 1.5;
      }), device + ': ' + step + ' keeps edited title, 123 + 4 gold and real tower damage');
    }
    await p.waitForFunction(() => getComputedStyle(document.getElementById('curtain')).opacity === '0');
    check(await p.evaluate(() => {
      const bar = document.querySelector('.modebar').getBoundingClientRect();
      const note = document.querySelector('.z.notice');
      const box = note.getBoundingClientRect();
      return bar.width > 0 && (note.hidden || bar.bottom <= box.top || bar.top >= box.bottom);
    }), device + ': a visible view switch leaves the load notice readable');
    await shot(p, device + '-after');
    await p.close();
  }
  check(errs.length === 0, `no page errors${errs.length ? `: ${errs.join(' | ')}` : ''}`);
} finally {
  await browser.close(); srv.close();
}
console.log(fails.length ? `${fails.length} failed` : 'all passed');
process.exitCode = fails.length ? 1 : 0;
