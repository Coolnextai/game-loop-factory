// Screenshots of the whitebox runtime, for review: each anchor of a level,
// plus a few moves, the fight and the mechanisms corridor played with real key presses.
//   node scripts/act-shot.mjs <out dir> [--level gym] [--scale 1] [--only id,id|moves|fight|mechs]
//   node scripts/act-shot.mjs <out dir> --level dungeons --only dungeon|dungeons
//   node scripts/act-shot.mjs <out dir> --only tide      (the tide pool in the test field, diving)
//   node scripts/act-shot.mjs <out dir> --only hook      (the hook course in the test field)
//   node scripts/act-shot.mjs <out dir> --only people    (the people's yard in the test field: talk, gate, stele)
//   node scripts/act-shot.mjs <out dir> --only things    (the things area: pickups, the chest, the gate, the board, the peddler)
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { serveAct } from '../src/act/serve.js';

// Playwright may be installed globally only
async function loadPlaywright() {
  try { return await import('playwright'); } catch { /* fall through */ }
  return createRequire(import.meta.url)(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
}
const { chromium } = await loadPlaywright();

const args = process.argv.slice(2);
// the out dir: the first argument that is not an option or an option's value
const out = path.resolve(args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--'))) || 'act-shots');
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const level = opt('level', 'gym'); const scale = Number(opt('scale', 1)); const only = opt('only', '')?.split(',').filter(Boolean);
await fs.mkdir(out, { recursive: true });

const srv = await serveAct({ port: 0 });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: scale });
const errors = [];
page.on('pageerror', (e) => errors.push(e.stack || String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`${srv.url}?level=${level}`);
await page.waitForFunction(() => window.__act?.ready, null, { timeout: 30000 });
await page.keyboard.press('KeyH'); // hide the key list

const wait = (ms) => page.waitForTimeout(ms);
const goTo = (id) => page.evaluate((v) => window.__act.goTo(v), id);
// spots inside the test field's modules (not in its anchor list): [at, yaw in degrees]
const SPOTS = {
  tunnel: [[20, 0, -8], 180], climb: [[29, 0, -11], 180], corridor: [[-36, 0, -4], 180],
  ledgeFight: [[10, 1.2, -30.2], 180], brute: [[-38, 0, -37], 180], archer: [[14, 0, -34], 180], brawl: [[42, 0, -36], 180],
};
const goSpot = (k) => page.evaluate(([at, yaw, name]) => window.__act.goTo({ at, yaw, name }), [SPOTS[k][0], SPOTS[k][1] * Math.PI / 180, k]);
const shot = async (name) => { await page.screenshot({ path: path.join(out, `${name}.png`) }); console.log('shot', name); };
const hold = async (keys, ms) => { for (const k of keys) await page.keyboard.down(k); await wait(ms); for (const k of keys) await page.keyboard.up(k); };

const ids = await page.evaluate(() => Object.keys(window.__act.level.views));
for (const id of ids) {
  if (only?.length && !only.includes(id)) continue;
  await goTo(id); await wait(700); await shot(`view-${id}`);
}
if (!only?.length || only.includes('moves')) {
  // run, then a mid-air frame
  await goTo('start'); await wait(300);
  await page.keyboard.down('KeyW'); await wait(600); await shot('move-run');
  await page.keyboard.press('Space'); await wait(120); await shot('move-jump'); await page.keyboard.up('KeyW'); await wait(800);
  // hang on the 2.5 m block, then climb up
  await page.evaluate(() => window.__act.ch.teleport([4, 0, -6], Math.PI));
  await page.evaluate(() => window.__act.cam.reset({ target: window.__act.ch.feet, yaw: Math.PI }));
  await page.keyboard.down('KeyW'); await wait(150); await page.keyboard.press('Space'); await wait(450); await page.keyboard.up('KeyW'); await wait(200);
  await page.evaluate(() => { const c = window.__act.cam; c.yaw = Math.PI - 0.9; c.pitch = 0.05; });
  await wait(400); await shot('move-hang');
  await page.keyboard.press('Space'); await wait(330); await shot('move-climbup'); await wait(600);
  // crouch in the low tunnel
  await goSpot('tunnel'); await wait(200);
  await page.keyboard.down('ControlLeft'); await hold(['KeyW'], 1600); await shot('move-crouch'); await page.keyboard.up('ControlLeft');
  // climbable wall
  await goSpot('climb'); await wait(200);
  await page.evaluate(() => window.__act.cam.reset({ target: window.__act.ch.feet, yaw: Math.PI + 0.5, pitch: 0.1, dist: 6 }));
  await hold(['KeyW'], 2200); await shot('move-climb');
  // swim
  await goTo('water'); await wait(200); await hold(['KeyW'], 2600);
  await page.evaluate(() => { const c = window.__act.cam; c.yaw += 1.3; c.pitch = 0.2; }); await wait(400); await shot('move-swim');
  // camera pulled in by the narrow corridor's walls
  await goSpot('corridor'); await wait(200); await hold(['KeyW'], 1500); await shot('move-corridor');
}
if (!only?.length || only.includes('fight')) {
  // the fight: the combo on a dummy, a charge, a roll, the guard, a brute winding up, an archer drawing, the brawl
  const side = (yaw, pitch = 0.18, dist = 4.5) => page.evaluate(([y, p, d]) => window.__act.cam.reset({ target: window.__act.ch.feet, yaw: y, pitch: p, dist: d }), [yaw, pitch, dist]);
  await goTo('fight'); await wait(300); await side(Math.PI - 1.2);
  await shot('fight-sheathed');
  await page.keyboard.press('KeyJ'); await wait(70); await shot('fight-draw'); await wait(80); await shot('fight-slash1');
  await wait(220); await page.keyboard.press('KeyJ'); await wait(150); await shot('fight-slash2');
  await wait(260); await page.keyboard.press('KeyJ'); await wait(200); await shot('fight-slash3'); await wait(700);
  await page.keyboard.down('KeyJ'); await wait(1000); await shot('fight-charge'); await page.keyboard.up('KeyJ'); await wait(200); await shot('fight-heavy'); await wait(800);
  await page.keyboard.down('KeyA'); await page.keyboard.press('KeyL'); await wait(170); await shot('fight-roll'); await page.keyboard.up('KeyA'); await wait(600);
  await page.keyboard.down('KeyK'); await wait(400); await shot('fight-guard'); await page.keyboard.up('KeyK');
  // the running slash, and a jump attack off the ledge onto the dummy below
  // (W runs the way the view looks: the view looks along -z first, then turns to the side for the shot)
  await page.evaluate(() => window.__act.ch.teleport([-3, 0, -24], Math.PI)); await wait(100); await side(Math.PI);
  await page.keyboard.down('KeyW'); await page.waitForFunction(() => window.__act.ch.feet[2] < -29.4, null, { timeout: 5000 });
  await page.keyboard.press('KeyJ'); await page.keyboard.up('KeyW'); await side(Math.PI - 1.5, 0.15, 6); await wait(110); await shot('fight-dash'); await wait(900);
  await goSpot('ledgeFight'); await wait(300); await side(Math.PI);
  await page.keyboard.down('KeyW'); await wait(150); await page.keyboard.press('Space');
  await page.waitForFunction(() => window.__act.ch.mode === 'air' && window.__act.ch.vel[1] < 1, null, { timeout: 3000 });
  await page.keyboard.press('KeyJ'); await page.keyboard.up('KeyW'); await side(Math.PI - 1.5, 0.1, 6.5); await wait(150); await shot('fight-air'); await wait(800);
  await goSpot('brute'); await wait(200); await page.keyboard.press('KeyQ');
  await page.waitForFunction(() => window.__act.cb.foes.find((f) => f.id === 'brute').act?.kind === 'swing', null, { timeout: 15000 });
  await wait(450); await side(Math.PI - 1.4, 0.15, 6); await wait(100); await shot('fight-brute-windup');
  await wait(900); await shot('fight-brute-after');
  await goSpot('archer'); await wait(200);
  await page.waitForFunction(() => window.__act.cb.foes.find((f) => f.id === 'archer').act?.kind === 'shoot', null, { timeout: 15000 });
  await wait(500); await shot('fight-archer-draw');
  await goSpot('brawl'); await wait(200); await page.keyboard.press('KeyQ'); await wait(3500); await shot('fight-brawl');
}
if (!only?.length || only.includes('mechs')) {
  // the mechanisms corridor, played with key presses: the key and its door, the switch, a crate onto
  // the plate, the breakable wall, a crate under the 4.2 m ledge and up to the goal
  const put = (at, yaw) => page.evaluate(([p, y]) => { window.__act.ch.teleport(p, y); }, [at, yaw]);
  const cam = (yaw, pitch, dist) => page.evaluate(([y, p, d]) => window.__act.cam.reset({ target: window.__act.ch.feet, yaw: y, pitch: p, dist: d }), [yaw, pitch, dist]);
  const until = (fn, ms = 8000) => page.waitForFunction(fn, null, { timeout: ms });
  await goTo('mechs'); await page.keyboard.press('KeyR'); await goTo('mechs'); await wait(300);
  await cam(Math.PI, 0.5, 11); await wait(500); await shot('mech-overview');
  await cam(Math.PI, 0.25, 5.5);
  await page.keyboard.down('KeyW'); await until(() => window.__act.mx.byId.get('gym-key').done); await shot('mech-key');
  await until(() => window.__act.mx.byId.get('gym-keydoor').drop > 2); await page.keyboard.up('KeyW'); await shot('mech-keydoor'); await wait(600);
  await put([49.8, 0, 6.5], -Math.PI / 2); await cam(-Math.PI / 2 + 1.2, 0.2, 4.5); await wait(300);
  await page.keyboard.press('KeyJ'); await wait(160); await shot('mech-switch-strike');
  await wait(500); await shot('mech-switch-on');
  // (W goes the way the view looks: behind the hero until the crate gives, then to the side for the shot)
  await put([49.4, 0, 0.1], Math.PI); await cam(Math.PI, 0.25, 5.5); await wait(300);
  await page.keyboard.down('KeyW'); await until(() => window.__act.mx.byId.get('gym-crate-a').pos[2] < -1.3);
  await cam(Math.PI - 0.6, 0.3, 5.5); await wait(700); await shot('mech-push');
  await until(() => window.__act.mx.byId.get('gym-plate').down, 10000); await wait(600); await page.keyboard.up('KeyW');
  await cam(Math.PI - 0.5, 0.35, 7); await wait(300); await shot('mech-plate');
  await put([50, 0, -10.8], Math.PI); await cam(Math.PI - 0.8, 0.2, 5); await wait(300);
  await page.keyboard.press('KeyJ'); await wait(900); await shot('mech-wall-cracked');
  await page.keyboard.press('KeyJ'); await wait(900); await page.keyboard.press('KeyJ'); await wait(500); await shot('mech-wall-broken');
  await put([50, 0, -16.3], Math.PI); await cam(Math.PI, 0.3, 6); await wait(300);
  await page.keyboard.down('KeyW'); await until(() => window.__act.mx.byId.get('gym-crate-b').pos[2] < -17.8);
  await cam(Math.PI - 0.6, 0.3, 6);
  await until(() => window.__act.mx.byId.get('gym-crate-b').pos[2] < -21.3, 10000); await wait(300);
  await shot('mech-crate-at-ledge');
  // (a crate that no longer gives lets the hero slide along it: square up behind it for the climb)
  await page.keyboard.up('KeyW'); await put([50, 0, -20.4], Math.PI); await cam(Math.PI, 0.25, 6); await wait(300);
  await page.keyboard.down('KeyW'); await wait(100); await page.keyboard.press('Space'); await wait(1100); await page.keyboard.press('Space');
  await until(() => window.__act.ch.mode === 'hang' || window.__act.ch.mode === 'mantle' || window.__act.ch.feet[1] > 4, 4000).catch(() => {});
  await wait(150); await shot('mech-climb');
  await until(() => window.__act.mx.byId.get('gym-goal').done, 6000).catch(() => {}); await page.keyboard.up('KeyW');
  await cam(Math.PI + 0.6, 0.3, 6); await wait(500); await shot('mech-goal');
  console.log('goal reached:', await page.evaluate(() => window.__act.mx.byId.get('gym-goal').done));
}
if (only?.includes('tide')) {
  // the tide pool in the test field, with key presses: low and high water; at high water swum to the
  // wall across it and out onto its top; at low water through its tunnel on foot; at high water
  // diving through the tunnel (C held); caught in the tunnel as the water comes in. The clock is jumped.
  const put = (at, yaw) => page.evaluate(([p, y]) => { window.__act.ch.teleport(p, y); }, [at, yaw]);
  const cam = (yaw, pitch, dist) => page.evaluate(([y, p, d]) => window.__act.cam.reset({ target: window.__act.ch.feet, yaw: y, pitch: p, dist: d }), [yaw, pitch, dist]);
  const until = (fn, ms = 8000) => page.waitForFunction(fn, null, { timeout: ms });
  const clock = (t) => page.evaluate((x) => window.__act.mods.find((m) => m.id === 'tide').setTime(x), t);
  await page.evaluate(() => { window.__act.cam.C.maxDist = 40; });
  await goTo('tide'); await clock(0); await put([-40, 0, -1.5], 0); await cam(-0.45, 0.35, 12); await wait(500); await shot('tide-low');
  await clock(20); await wait(400); await shot('tide-high');
  await page.evaluate(() => { window.__act.cam.C.maxDist = 12; });
  await put([-50, 0, -0.6], 0); await cam(0, 0.3, 6); await wait(300);
  await page.keyboard.down('KeyW');
  await until(() => window.__act.ch.mode === 'swim'); await wait(900); await shot('tide-swim');
  await until(() => window.__act.ch.feet[1] > -0.1 && window.__act.ch.feet[2] > 10, 10000); await page.keyboard.up('KeyW'); await cam(0.7, 0.3, 6); await wait(300); await shot('tide-wall-top');
  // (W goes where the view looks: the view straight along the way while walking)
  await clock(0); await put([-45, -4.5, 8], 0); await cam(0, 0.15, 5); await wait(400);
  await page.keyboard.down('KeyW');
  await until(() => window.__act.ch.feet[2] > 12.5, 6000); await page.keyboard.up('KeyW'); await cam(Math.PI + 0.3, 0.1, 4); await wait(200); await shot('tide-tunnel');
  console.log('through the tunnel at low water, at z', (await page.evaluate(() => window.__act.ch.feet[2])).toFixed(1));
  // diving in open water (C held: nose down), seen from the side; then on through the tunnel
  await clock(20); await put([-45, -1.8, 5], 0); await cam(-Math.PI / 2, 0.05, 6); await wait(400);
  await page.keyboard.down('KeyC'); await wait(650); await shot('tide-dive');
  await cam(0, 0.2, 6); await wait(300); await page.keyboard.down('KeyW');
  await until(() => window.__act.ch.feet[2] > 12, 6000); await shot('tide-dive-tunnel');
  await until(() => window.__act.ch.feet[2] > 17.5, 6000); await page.keyboard.up('KeyW'); await page.keyboard.up('KeyC');
  console.log('dived through the tunnel at high water:', JSON.stringify(await page.evaluate(() => ({ z: +window.__act.ch.feet[2].toFixed(1), under: +window.__act.ch.under.toFixed(1) }))));
  await clock(14); await put([-45, -4.5, 14], 0); await cam(Math.PI - 0.7, 0.15, 5); await wait(1800); await shot('tide-under');
}
if (only?.includes('people')) {
  // the people's yard in the test field, with key presses: walked up to the keeper (what to press shows),
  // F through the talk (the key handed over at its end), the gate opening for the key, the stele inside
  // read by walking up to it; then the cracked wall in the mechanisms' corridor broken (as two heavy blows
  // would), and the keeper says so the next time
  const put = (at, yaw) => page.evaluate(([p, y]) => { window.__act.ch.teleport(p, y); }, [at, yaw]);
  const cam = (yaw, pitch, dist) => page.evaluate(([y, p, d]) => window.__act.cam.reset({ target: window.__act.ch.feet, yaw: y, pitch: p, dist: d }), [yaw, pitch, dist]);
  const until = (fn, ms = 8000) => page.waitForFunction(fn, null, { timeout: ms });
  const ppl = () => page.evaluate(() => window.__act.mods.find((m) => m.id === 'people').readout());
  const F = async () => { await page.keyboard.press('KeyF'); await wait(250); };
  await goTo('people'); await cam(0.35, 0.18, 5); await wait(300);
  await page.keyboard.down('KeyW');
  await until(() => window.__act.mods.find((m) => m.id === 'people').readout().near, 6000); await page.keyboard.up('KeyW');
  await wait(600); await shot('people-near');
  await F(); await shot('people-talk-1');
  await F(); await shot('people-talk-2');
  await F(); await wait(150); await shot('people-give');
  console.log('talked:', JSON.stringify((await ppl()).talked), 'carrying:', JSON.stringify(await page.evaluate(() => window.__act.mx.readout().keys)));
  // (W goes where the view looks: the view straight along the way while walking)
  await put([41, 0, 37.5], 0); await cam(0, 0.2, 6); await wait(300);
  await page.keyboard.down('KeyW');
  await until(() => window.__act.mx.byId.get('gym-gate').isOpen, 6000); await page.keyboard.up('KeyW');
  await wait(900); await cam(0.25, 0.25, 7); await wait(300); await shot('people-gate');
  await cam(0, 0.2, 5); await wait(200); await page.keyboard.down('KeyW');
  await until(() => window.__act.mods.find((m) => m.id === 'people').readout().open?.kind === 'sign', 8000); await page.keyboard.up('KeyW');
  await cam(0.6, 0.15, 4); await wait(400); await shot('people-stele');
  console.log('reading:', JSON.stringify((await ppl()).open));
  await page.evaluate(() => { for (let i = 0; i < 2; i++) window.__act.mx.strikables().find((x) => x.id === 'gym-wall')?.hit({ heavy: true }); });
  await wait(300);
  await put([37.5, 0, 37.4], 0); await cam(0.35, 0.18, 5); await wait(500);
  await F(); await wait(150); await shot('people-remember');
  console.log('the keeper:', JSON.stringify((await ppl()).open));
}
if (only?.includes('things')) {
  // the things area in the test field, with key presses: walked over the pelts, the gold and a potion
  // (into the bag and the wallet); the gate tried without the blade (locked); the chest opened at F (its
  // lid up, what it held at the hero's feet); the gate again with the blade (open: blue); the board and
  // the peddler at F (the bus says board and shop)
  const put = (at, yaw) => page.evaluate(([p, y]) => { window.__act.ch.teleport(p, y); }, [at, yaw]);
  const cam = (yaw, pitch, dist) => page.evaluate(([y, p, d]) => window.__act.cam.reset({ target: window.__act.ch.feet, yaw: y, pitch: p, dist: d }), [yaw, pitch, dist]);
  const until = (fn, ms = 8000) => page.waitForFunction(fn, null, { timeout: ms });
  const th = () => page.evaluate(() => window.__act.mods.find((m) => m.id === 'things').readout());
  const F = async () => { await page.keyboard.press('KeyF'); await wait(250); };
  const heard = () => page.evaluate(() => (window.__heard || []).slice());
  await page.evaluate(() => { window.__heard = []; window.__act.world.on('*', (e) => window.__heard.push(e.type)); });
  await goTo('things'); await wait(300);
  // (W goes where the view looks: the view straight along the way while walking)
  await put([15, 0, 38], 0); await cam(0, 0.2, 5); await wait(300);
  await page.keyboard.down('KeyW'); await until(() => window.__act.ch.feet[2] > 41.3, 6000); await page.keyboard.up('KeyW');
  await put([16.5, 0, 39], 0); await page.keyboard.down('KeyW'); await until(() => window.__act.ch.feet[2] > 41.3, 6000); await page.keyboard.up('KeyW');
  await put([18, 0, 39], 0); await page.keyboard.down('KeyW'); await until(() => window.__act.ch.feet[2] > 41.3, 6000); await page.keyboard.up('KeyW');
  await wait(300); await cam(0.5, 0.25, 5); await shot('things-picked');
  console.log('picked:', JSON.stringify(await th()));
  await put([31, 0, 46], 0); await cam(0, 0.2, 5); await wait(300);
  await page.keyboard.down('KeyW'); await wait(1200); await page.keyboard.up('KeyW'); await wait(300); await shot('things-gate-locked');
  await put([16, 0, 45.4], 0); await cam(0.4, 0.3, 4.5); await wait(400); await F(); await wait(800); await shot('things-chest');
  await put([31, 0, 46], 0); await cam(0, 0.2, 5); await wait(300);
  await page.keyboard.down('KeyW'); await wait(1200); await page.keyboard.up('KeyW'); await wait(300); await shot('things-gate-open');
  await put([22, 0, 47.3], 0); await cam(0.3, 0.2, 5); await wait(300); await F();
  await put([27, 0, 44.6], 0); await cam(0.3, 0.2, 5); await wait(300); await F(); await F(); await shot('things-peddler');
  console.log('the bus heard:', JSON.stringify((await heard()).filter((t) => ['got', 'earned', 'chest', 'gateLocked', 'travel', 'board', 'talked', 'shop'].includes(t))), 'bag:', JSON.stringify(await page.evaluate(() => window.__act.world.state.bag)));
}
if (only?.includes('hook')) {
  // the hook course in the test field (the hero has the hook from the start), with key presses: the gap
  // seen from its anchor; X held: the view over the shoulder, the crosshair on the far edge (green), let
  // go: mid-pull, across; the dark wall (grey); the wall, up it by its edge; the wide gap three ways:
  // flown past the ring in the air, a jump off the line, on to the far edge aimed on the line (slowed
  // down); a slide into a hook across the gap
  const put = (at, yaw) => page.evaluate(([p, y]) => { window.__act.ch.teleport(p, y); }, [at, yaw]);
  const cam = (yaw, pitch, dist) => page.evaluate(([y, p, d]) => window.__act.cam.reset({ target: window.__act.ch.feet, yaw: y, pitch: p, dist: d }), [yaw, pitch, dist]);
  const until = (fn, ms = 8000) => page.waitForFunction(fn, null, { timeout: ms });
  // the view turned until the crosshair is on p: what the hook would hold there
  const aim = (p) => page.evaluate(async (q) => {
    const c = window.__act.cam;
    for (let i = 0; i < 14; i++) {
      const d = [q[0] - c.pos[0], q[1] - c.pos[1], q[2] - c.pos[2]]; const l = Math.hypot(...d);
      c.yaw = Math.atan2(d[0], d[2]); c.pitch = -Math.asin(d[1] / l);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
    const t = window.__act.mods.find((m) => m.id === 'hook').target();
    return t && { ok: t.ok, kind: t.kind, why: t.why };
  }, p);
  const z = () => window.__act.ch.feet[2];
  await goTo('hook'); await cam(0, 0.32, 7); await wait(500); await shot('hook-start');
  // the gap: X held, the crosshair on the far edge's face; let go
  await put([0, 0, 50.5], 0); await cam(0, 0.25, 5); await wait(300);
  await page.keyboard.down('KeyX'); console.log('aimed at the far edge:', JSON.stringify(await aim([0, -0.3, 61]))); await wait(150); await shot('hook-aim');
  await page.keyboard.up('KeyX'); await until(() => window.__act.ch.mode === 'pull'); await wait(250); await shot('hook-pull');
  await until(() => window.__act.ch.mode === 'ground', 4000); await wait(300); await cam(Math.PI, 0.3, 6); await wait(300); await shot('hook-across');
  // the dark wall does not hold
  await put([0, 0, 44], Math.PI / 2); await cam(Math.PI / 2, 0.2, 5); await wait(300);
  await page.keyboard.down('KeyX'); console.log('aimed at the dark wall:', JSON.stringify(await aim([7, 3, 46]))); await wait(150); await shot('hook-nohook'); await page.keyboard.up('KeyX'); await wait(300);
  // the wall, by the face under its top
  await put([0, 0, 70.5], 0); await cam(0, 0.1, 5); await wait(300);
  await page.keyboard.down('KeyX'); console.log('aimed at the wall\'s edge:', JSON.stringify(await aim([0, 7.7, 74]))); await wait(150); await shot('hook-wall-aim');
  await page.keyboard.up('KeyX'); await until(() => window.__act.ch.mode === 'pull'); await wait(220); await cam(0.9, 0.1, 8); await shot('hook-up');
  await until(() => window.__act.ch.mode === 'ground', 4000); await wait(300);
  await cam(Math.PI * 0.75, 0.5, 9); await wait(400); await shot('hook-top');
  // the wide gap: the ring in the air. Flown past with the speed (no other press), from the side
  await put([0, 8, 79.8], 0); await cam(0.15, -0.05, 6); await wait(300);
  await page.keyboard.down('KeyX'); console.log('aimed at the ring:', JSON.stringify(await aim([0, 12.5, 90]))); await wait(150); await shot('hook-ring-aim');
  await page.keyboard.up('KeyX'); await until(() => window.__act.ch.mode === 'pull'); await cam(Math.PI / 2, 0.05, 14);
  await until(() => window.__act.ch.feet[2] > 87.5, 3000); await shot('hook-fling-pull');
  await until(() => window.__act.ch.feet[2] > 94, 3000); await shot('hook-fling-air');
  await until(() => window.__act.ch.mode === 'ground', 4000); await wait(200); await shot('hook-fling-land');
  console.log('flung across to z', (await page.evaluate(z)).toFixed(1));
  // again, with a jump just before the ring: higher and farther
  await put([0, 8, 79.8], 0); await cam(0.15, -0.05, 6); await wait(300);
  await page.keyboard.down('KeyX'); await aim([0, 12.5, 90]); await page.keyboard.up('KeyX');
  await until(() => window.__act.ch.mode === 'pull'); await cam(Math.PI / 2, 0.05, 14);
  await until(() => window.__act.ch.feet[2] > 88, 3000); await page.keyboard.press('Space');
  await until(() => window.__act.ch.feet[2] > 94, 3000); await shot('hook-jump-air');
  await until(() => window.__act.ch.mode === 'ground', 4000);
  console.log('jumped off the line, landed at z', (await page.evaluate(z)).toFixed(1));
  // and on to the far edge: on the line, X held (time slows), the crosshair on it, let go
  await put([0, 8, 79.8], 0); await cam(0.15, -0.05, 6); await wait(300);
  await page.keyboard.down('KeyX'); await aim([0, 12.5, 90]); await page.keyboard.up('KeyX');
  await until(() => window.__act.ch.mode === 'pull'); await until(() => window.__act.ch.feet[2] > 85.5, 3000);
  await page.keyboard.down('KeyX'); console.log('on the line, aimed at the far edge:', JSON.stringify(await aim([0, 7.7, 98]))); await shot('hook-chain-next');
  await page.keyboard.up('KeyX'); await wait(250); await cam(Math.PI / 2, 0.1, 12); await shot('hook-chain-pull');
  await until(() => window.__act.ch.mode === 'ground', 6000); await cam(0, 0.3, 6); await wait(100);
  console.log('chained to the far edge, at z', (await page.evaluate(z)).toFixed(1));
  await cam(Math.PI * 0.75, 0.5, 9); await wait(400); await shot('hook-end');
  // a slide into a hook: a sprint at the gap, C (a slide), X at the far edge on the way
  await put([0, 0, 35.5], 0); await cam(0, 0.25, 5); await wait(300);
  await page.keyboard.down('KeyW'); await page.keyboard.down('ShiftLeft');
  await until(() => window.__act.ch.feet[2] > 41.5, 3000); await page.keyboard.down('KeyC');
  await until(() => !!window.__act.ch.powerSlide, 2000); await wait(150); await cam(Math.PI / 2, 0.15, 7); await shot('slide');
  await page.keyboard.up('ShiftLeft'); await page.keyboard.up('KeyW');
  await page.keyboard.down('KeyX'); console.log('sliding, aimed at the far edge:', JSON.stringify(await aim([0, -0.3, 61])));
  await page.keyboard.up('KeyX'); await page.keyboard.up('KeyC');
  await until(() => window.__act.ch.mode === 'pull', 2000); await wait(120); await cam(Math.PI / 2, 0.15, 9); await shot('slide-hook');
  await until(() => window.__act.ch.mode === 'ground', 4000);
  console.log('slid and hooked across, at z', (await page.evaluate(z)).toFixed(1));
}
if (only?.includes('dungeon')) {
  // the hand-made dungeon (levels/dungeon-1.json, in levels/dungeons.json at [80, 0, -20]: --level dungeons) played with key
  // presses along the solver's plan: the gap, the ledge, the key and its door, the breakable wall, the
  // switch, a crate onto the plate, a crate under the 4 m ledge and up to the goal. The foes are taken
  // away after the first view (they are there in the game); positions are in the dungeon's own frame.
  const O = [80, 0, -20];
  const W = (x, y, z) => [x + O[0], y + O[1], z + O[2]];
  const put = (at, yaw) => page.evaluate(([p, y]) => { window.__act.ch.teleport(p, y); }, [at, yaw]);
  const cam = (yaw, pitch, dist) => page.evaluate(([y, p, d]) => window.__act.cam.reset({ target: window.__act.ch.feet, yaw: y, pitch: p, dist: d }), [yaw, pitch, dist]);
  const until = (fn, arg, ms = 8000) => page.waitForFunction(fn, arg, { timeout: ms });
  const mech = (id, k) => page.evaluate(([i, kk]) => window.__act.mx.byId.get(i)[kk], [id, k]);
  await goTo('d1-entry'); await page.keyboard.press('KeyR'); await goTo('d1-entry'); await wait(300);
  // the whole dungeon from above, foes and all
  await page.evaluate(() => { window.__act.cam.C.maxDist = 80; });
  await put(W(18, 0, 16), 0); await cam(Math.PI, 1.2, 52); await wait(700); await shot('dg-overview');
  await page.evaluate(() => { window.__act.cam.C.maxDist = 12; });
  await goTo('d1-entry'); await wait(300);
  await page.evaluate(() => {
    const cb = window.__act.cb;
    for (const f of cb.foes) if (f.id.startsWith('d1-')) { f.gone = true; f.goneT = 0; f.ch.collider.setEnabled(false); f.act = null; f.aware = false; }
  });
  // the gap: a sprint and a jump at the pit's edge
  // (W goes the way the view looks: the view stays behind the hero until each move is done)
  await put(W(5.5, 0, 6), Math.PI / 2); await cam(Math.PI / 2, 0.45, 6); await wait(300);
  await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW');
  await until((x) => window.__act.ch.feet[0] > x, O[0] + 8.75); await page.keyboard.press('Space');
  await until((x) => window.__act.ch.feet[0] > x, O[0] + 10.3).catch(() => {}); await shot('dg-gap-jump');
  await until((x) => window.__act.ch.feet[0] > x && window.__act.ch.mode === 'ground', O[0] + 13);
  await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft'); await wait(400);
  // the ledge up to the well, the key on it
  await put(W(21.5, 0, 6), Math.PI / 2); await cam(Math.PI / 2, 0.3, 5.5); await wait(300);
  await page.keyboard.down('KeyW'); await until((x) => window.__act.ch.feet[0] > x, O[0] + 23.1); await page.keyboard.press('Space');
  await until(() => ['hang', 'mantle'].includes(window.__act.ch.mode), null, 3000).catch(() => {}); await wait(120); await shot('dg-ledge');
  await until(() => window.__act.ch.feet[1] > 1.9 && window.__act.ch.mode === 'ground', null, 4000); await page.keyboard.up('KeyW');
  await put(W(32, 2, 8), Math.PI / 4); await cam(Math.PI / 4, 0.3, 5); await page.keyboard.down('KeyW');
  await until(() => window.__act.mx.keys.has('d1-key')); await page.keyboard.up('KeyW'); await shot('dg-key');
  // the key's door from the hall into the crypt
  await put(W(18, 0, 7.5), 0); await cam(0.5, 0.25, 6); await wait(300); await page.keyboard.down('KeyW');
  await until(() => window.__act.mx.byId.get('d1-2-door').drop > 2.5); await page.keyboard.up('KeyW'); await shot('dg-keydoor');
  // the breakable wall from the crypt into the vault
  await put(W(14, 0, 18), -Math.PI / 2); await cam(-Math.PI / 2 + 0.9, 0.2, 5.5); await wait(300);
  for (let k = 0; k < 6 && !(await mech('d1-3-wall', 'broken')); k++) { await page.keyboard.press('KeyJ'); await wait(900); if (k === 0) await shot('dg-wall-cracked'); }
  await shot('dg-wall-broken');
  // the switch in the vault opens the door from the crypt into the gallery
  await put(W(3.21, 0, 15.21), -3 * Math.PI / 4); await cam(-3 * Math.PI / 4 + 1.1, 0.2, 5); await wait(300);
  await page.keyboard.press('KeyJ'); await wait(700); await shot('dg-switch');
  await put(W(21, 0, 18), Math.PI / 2); await cam(Math.PI / 2, 0.25, 6); await wait(1200); await shot('dg-switchdoor');
  // a crate onto the plate in the gallery opens the door into the tower
  await put(W(33, 0, 18.25), 0); await cam(0, 0.25, 5.5); await wait(300); await page.keyboard.down('KeyW');
  await until(() => window.__act.mx.byId.get('d1-5-crate').pos[2] > -0.2); await cam(-0.55, 0.3, 6);
  await until(() => window.__act.mx.byId.get('d1-5-plate').down, null, 10000); await wait(500); await page.keyboard.up('KeyW');
  await cam(-1.2, 0.35, 8); await wait(900); await shot('dg-plate');
  // a crate pushed against the loft's face in the tower, up onto it and onto the loft
  await put(W(29.4, 0, 30), -Math.PI / 2); await cam(-Math.PI / 2, 0.25, 5.5); await wait(300); await page.keyboard.down('KeyW');
  await until((x) => window.__act.mx.byId.get('d1-6-crate').pos[0] < x, O[0] + 27.5); await cam(-Math.PI / 2 - 0.55, 0.3, 6);
  await until((x) => window.__act.mx.byId.get('d1-6-crate').pos[0] < x, O[0] + 24.7, 10000); await wait(300); await page.keyboard.up('KeyW');
  await shot('dg-crate-at-ledge');
  await put(W(26.4, 0, 30), -Math.PI / 2); await cam(-Math.PI / 2, 0.25, 6); await wait(300);
  await page.keyboard.down('KeyW'); await wait(100); await page.keyboard.press('Space'); await wait(1100); await page.keyboard.press('Space');
  await until(() => ['hang', 'mantle'].includes(window.__act.ch.mode) || window.__act.ch.feet[1] > 3.9, null, 4000).catch(() => {});
  await wait(150); await shot('dg-climb');
  await until(() => window.__act.ch.feet[1] > 3.9 && window.__act.ch.mode === 'ground', null, 5000).catch(() => {});
  await until(() => window.__act.mx.byId.get('d1-goal').done, null, 6000).catch(() => {}); await page.keyboard.up('KeyW');
  await cam(-Math.PI / 2 + 0.6, 0.3, 6); await wait(500); await shot('dg-goal');
  console.log('dungeon goal reached:', await mech('d1-goal', 'done'));
}
if (only?.includes('dungeons')) {
  // every dungeon the level includes, from above (foes and all), one shot each
  const lv = JSON.parse(await fs.readFile(new URL(`../src/act/levels/${level}.json`, import.meta.url), 'utf8'));
  await page.evaluate(() => { const C = window.__act.cam.C; C.maxDist = 120; C.ballR0 = C.ballR; C.ballR = 0.01; });
  for (const inc of lv.include || []) {
    const d = JSON.parse(await fs.readFile(new URL(`../src/act/levels/${inc.dungeon}.json`, import.meta.url), 'utf8'));
    let x0 = 1e9; let z0 = 1e9; let x1 = -1e9; let z1 = -1e9;
    for (const r of d.rooms) { const sz = r.size || [1, 1]; x0 = Math.min(x0, r.at[0]); z0 = Math.min(z0, r.at[1]); x1 = Math.max(x1, r.at[0] + sz[0]); z1 = Math.max(z1, r.at[1] + sz[1]); }
    // the middle of the cell nearest the dungeon's middle (not on a wall)
    const mid = (a, b) => (Math.floor((a + b) / 2 - 0.5) + 0.5) * 12;
    const c = [inc.at[0] + mid(x0, x1), inc.at[1], inc.at[2] + mid(z0, z1)];
    const far = Math.max(x1 - x0, z1 - z0) * 12 * 1.25 + 10;
    const highest = Math.max(0, ...d.rooms.map((r) => r.floor || 0));
    // (the middle may be outside every room: the shot is taken before the hero has fallen far)
    await page.evaluate(([p, f]) => { window.__act.ch.teleport(p, 0); window.__act.cam.reset({ target: p, yaw: Math.PI, pitch: 1.22, dist: f }); }, [[c[0], c[1] + highest + 1, c[2]], far]);
    await wait(250); await shot(`dungeon-${inc.dungeon}`);
    await goTo(`${d.id || 'dg'}-${d.start}`); await wait(200);
  }
  await page.evaluate(() => { const C = window.__act.cam.C; C.maxDist = 12; C.ballR = C.ballR0; });
}
console.log(errors.length ? `page errors:\n${errors.join('\n')}` : 'no page errors');
await browser.close(); await srv.close();
