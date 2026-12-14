#!/usr/bin/env node
// Play a built adventure3d game by hand, one short command at a time, and see what a player sees.
//
//   node scripts/play.cjs <buildDir> <session.json> [segment ...]
//
// A session is a replayable input log. Every call loads the build in headless Chromium, replays the
// whole log, plays the new segments, saves the log, takes a screenshot (<session>-NN.png next to the
// session file) and prints the time, position, HUD, resources, objectives and the messages that
// appeared. The game is deterministic, so a session file is a save game: copy it to branch.
//
// Segments:
//   <dirs>[+<buttons>]:<ticks>  hold camera-relative directions from f b l r (e.g. fl) and buttons
//                               from a b x y for that many ticks (30 ticks = 1 s); keys as the
//                               start card shows them: a = Space, b = J, x = K, y = L; in hero games
//                               (openworld/2) also J = attack, K = guard, S = dodge/sprint, E = use,
//                               1-4 = hotbar (use a 1-tick segment for those: e.g. +2:1)
//   w:<ticks>                   wait
//   m<x>,<z>[+<buttons>]:<ticks> hold a world-space direction and print the position every 10 ticks
//   to<k>:<ticks>               steer by objective k's arrow, as a player following the HUD would
//                               (straight at it, jumping when stuck)
//   go<x>,<z>:<ticks>           walk straight to a world point (this is peeking: a player does not
//                               know coordinates)
//   cam:<deg> | cam:behind      turn the camera, or put it behind the player
//   pitch:<rad>                 camera pitch
//   intro                       show the start card and print its text; plays nothing
//   map:1 | map:0               open (or close) the map for the screenshot
//
// Needs playwright with Chromium (the same as the browser gate). A build directory is the one the
// browser gate checks, e.g. <project>/.glf/builds/<id>.
const http = require('http');
const fs = require('fs');
const path = require('path');

let chromium;
try { ({ chromium } = require('playwright')); } catch { console.error('playwright is not installed: run "npm i -D playwright && npx playwright install chromium"'); process.exit(1); }

const [root, sessFile, ...segs] = process.argv.slice(2);
if (!root || !sessFile) { console.error('usage: node scripts/play.cjs <buildDir> <session.json> [segment ...]'); process.exit(2); }
const sess = fs.existsSync(sessFile) ? JSON.parse(fs.readFileSync(sessFile, 'utf8')) : { log: [], cam: null, pitch: 0.38, shots: 0 };
let mapOpen = false;
// segment button letters -> action fields
function press(act, btns) {
  for (const c of btns) {
    if ('abxy'.includes(c)) act[c] = true;
    else if (c === 'J') act.atk = true;
    else if (c === 'K') act.guard = true;
    else if (c === 'S') act.dodge = true;
    else if (c === 'E') act.use = true;
    else if (/[1-4]/.test(c)) act.slot = Number(c);
  }
  return act;
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

const srv = http.createServer((req, res) => {
  const f = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!f.startsWith(path.resolve(root))) { res.writeHead(403); res.end(); return; }
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
    res.end(d);
  });
}).listen(0, '127.0.0.1', main);

async function main() {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => errors.push(String(e)));
    const intro = segs[0] === 'intro';
    await page.goto(`http://127.0.0.1:${srv.address().port}/index.html${intro ? '' : '?headless=1'}`);
    await page.waitForFunction(() => window.__game, null, { timeout: 20000 });
    if (intro) {
      await page.waitForTimeout(2500);
      const shot = shotPath('intro');
      await page.screenshot({ path: shot });
      console.log(await page.evaluate(() => document.querySelector('.intro')?.innerText || '(no start card)'));
      console.log('shot', shot);
      return;
    }
    await page.evaluate(() => document.querySelector('.intro')?.remove());
    await page.evaluate((log) => { const g = window.__game; for (const s of log) g.step({ ...s.act }, s.n); }, sess.log);
    if (sess.cam === null) sess.cam = await page.evaluate(() => window.__game.camera.yaw);
    const msgs = [];
    for (const seg of segs) await play(page, seg, msgs);
    const shot = shotPath(String(++sess.shots).padStart(2, '0'));
    await page.evaluate(([y, p, m]) => { const g = window.__game; g.camera.yaw = y; g.camera.pitch = p; if (g.map) g.map(m); g.render(); }, [sess.cam, sess.pitch, mapOpen]);
    await page.waitForTimeout(250);
    await page.screenshot({ path: shot });
    const o = await page.evaluate(() => {
      const g = window.__game; const o = g.observe();
      return {
        t: (o.tick / 30).toFixed(1), status: g.status(), pos: o.player.pos.map((v) => +v.toFixed(1)), mode: o.player.mode, hp: o.player.hp,
        hud: (o.hud || []).map((h) => `${h.label} ${h.value}`).join(' | '),
        res: (o.resources || []).map((r) => `${r.label || r.id} ${Math.round(r.value)}`).join(' '),
        obj: o.objectives.map((x) => `${x.done ? '✓' : x.locked ? '🔒' : '○'}${x.label}`).join(' ; '),
      };
    });
    fs.writeFileSync(sessFile, JSON.stringify(sess));
    console.log(JSON.stringify(o));
    const seen = new Set();
    const uniq = msgs.filter((m) => { const k = m.replace(/^\S+ /, ''); if (seen.has(k)) return false; seen.add(k); return true; });
    if (uniq.length) console.log('messages:', uniq.slice(-12).join(' / '));
    if (errors.length) console.log('errors:', errors);
    console.log('shot', shot);
  } finally {
    await browser.close();
    srv.close();
  }
}

function shotPath(tag) {
  return path.join(path.dirname(sessFile), `${path.basename(sessFile, '.json')}-${tag}.png`);
}

async function play(page, seg, msgs) {
  const [what, nStr] = seg.split(':');
  const n = Number(nStr) || 1;
  if (what === 'cam') {
    if (nStr === 'behind') sess.cam = await page.evaluate(() => window.__game.observe().player.yaw || 0);
    else sess.cam += (Number(nStr) * Math.PI) / 180;
    return;
  }
  if (what === 'pitch') { sess.pitch = Number(nStr); return; }
  if (what === 'map') { mapOpen = nStr === '1'; return; }
  if (/^m-?[\d.]+,-?[\d.]+/.test(what)) {
    const [d, bt = ''] = what.slice(1).split('+');
    const act = { move: d.split(',').map(Number) };
    press(act, bt);
    sess.log.push({ act, n });
    const trace = await page.evaluate(([act, n]) => {
      const g = window.__game; const out = []; let ms = [];
      for (let i = 0; i < n; i++) {
        g.step({ ...act }, 1);
        const o = g.observe();
        for (const m of o.messages || []) if (!ms.includes(m)) ms.push(m);
        if (i % 10 === 9 || i === n - 1) { out.push(`${(o.tick / 30).toFixed(1)}s (${o.player.pos.map((v) => v.toFixed(1)).join(',')}) ${o.player.mode || ''} ${ms.join('|')}`); ms = []; }
        if (g.status() !== 'running') break;
      }
      return out;
    }, [act, n]);
    console.log(trace.join('\n'));
    return;
  }
  if (/^to\d+$/.test(what) || /^go-?[\d.]+,-?[\d.]+$/.test(what)) {
    const k = what.startsWith('go') ? what.slice(2).split(',').map(Number) : Number(what.slice(2));
    const got = await page.evaluate(([k, n]) => {
      const g = window.__game; const out = []; const acts = []; let last = null; let stuck = 0;
      for (let i = 0; i < n; i++) {
        const o = g.observe();
        const t = Array.isArray(k) ? { pos: [k[0], 0, k[1]] } : o.objectives[k];
        const p = o.player.pos;
        if (!t?.pos || g.status() !== 'running') break;
        const dx = t.pos[0] - p[0]; const dz = t.pos[2] - p[2]; const d = Math.hypot(dx, dz);
        if (d < (Array.isArray(k) ? 1.2 : 2)) break;
        if (last && Math.hypot(p[0] - last[0], p[2] - last[2]) < 0.03) stuck++; else stuck = Math.max(0, stuck - 1);
        last = p;
        const act = { move: [+(dx / d).toFixed(4), +(dz / d).toFixed(4)], ...(stuck > 4 && i % 12 < 3 ? { a: true } : {}) };
        acts.push(act);
        g.step(act, 1);
        for (const m of g.observe().messages || []) out.push(`${(g.observe().tick / 30).toFixed(1)}s ${m}`);
      }
      return { out, acts };
    }, [k, n]);
    for (const act of got.acts) sess.log.push({ act, n: 1 });
    msgs.push(...got.out);
    sess.cam = await page.evaluate(() => window.__game.observe().player.yaw || 0);
    return;
  }
  const [dirs, btns = ''] = what === 'w' ? ['', ''] : what.split('+');
  let ix = 0;
  let iz = 0;
  for (const c of dirs) { if (c === 'f') iz += 1; if (c === 'b') iz -= 1; if (c === 'l') ix -= 1; if (c === 'r') ix += 1; }
  const l = Math.hypot(ix, iz) || 1;
  ix /= l; iz /= l;
  const y = sess.cam;
  const fw = [Math.sin(y), Math.cos(y)];
  const rt = [-Math.cos(y), Math.sin(y)];
  const act = { move: [+(fw[0] * iz + rt[0] * ix).toFixed(4), +(fw[1] * iz + rt[1] * ix).toFixed(4)] };
  press(act, btns);
  sess.log.push({ act, n });
  const got = await page.evaluate(([act, n]) => {
    const g = window.__game; const out = [];
    for (let i = 0; i < n; i++) {
      g.step({ ...act }, 1);
      const o = g.observe();
      for (const m of o.messages || []) out.push(`${(o.tick / 30).toFixed(1)}s ${m}`);
      if (g.status() !== 'running') break;
    }
    return out;
  }, [act, n]);
  msgs.push(...got);
}
