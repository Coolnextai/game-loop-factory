import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { KINDS, kindOf, leaveOut, measure, report, verdict } from '../src/act/checkup.js';
import { MOVING, STILL } from '../src/act/shadows.js';

const COSTS = { ground: 6, grass: 2, things: 3, people: 1, sky: 1.5, shade: .5, clear: .2 }, AFTER = 4;
// A machine that takes just so long for each thing, and gets slower while it works, as a warm phone does.
function machine({ game = 1, drift = 0, fine = .8 } = {}) {
  let t = 0, share = 1, left = [], waiting = 0; const log = { undone: 0, shown: null, asked: [] };
  return { log, now: () => t, next: async () => { log.asked.push(log.shown); t = Math.ceil((t + 1e-9) / 16) * 16; return t; }, trial: {
    draw(off) { left = off; log.shown = [off.length, share]; t += game; const sum = AFTER + Object.entries(COSTS).reduce((n, [k, v]) => n + (off.includes(k) ? 0 : v), 0); waiting = sum * (share < 1 ? 1 - fine * .75 : 1) * (1 + drift * t / 1000); },
    wait() { t += waiting; waiting = 0; }, small(on) { share = on ? .25 : 1; }, undo() { log.undone++; } } };
}

test('what a thing costs is what a picture saves without it, on a machine that warms up as well', async () => {
  for (const drift of [0, .01]) {
    const m = machine({ drift }), r = await measure(m.trial, { now: m.now, next: m.next, cfg: { seconds: 12, batch: 24, most: 10 } }), by = Object.fromEntries(r.parts.map(p => [p.id, p.ms])), slack = drift ? .12 : 1e-6;
    for (const k in COSTS) assert.ok(Math.abs(by[k] - COSTS[k]) <= COSTS[k] * slack + (drift ? .1 : 1e-6), `${k}：${by[k]} 该是 ${COSTS[k]}`);
    assert.ok(Math.abs(r.after - AFTER - 1) < 1, `收尾 ${r.after}`); assert.equal(r.game, 1); assert.ok(r.small < r.frame * .6); assert.equal(m.log.undone, 1); assert.equal(r.screen, 16);
    // Whenever the browser may show the canvas, the whole picture is on it: the screen must not flash.
    assert.ok(m.log.asked.filter(Boolean).every(([off, share]) => off === 0 && share === 1));
  }
});

test('the check-up gives everything back when it breaks off', async () => {
  const m = machine(); let n = 0; const draw = m.trial.draw; m.trial.draw = o => { if (++n > 9) throw new Error('显卡断了'); draw(o); };
  await assert.rejects(measure(m.trial, { now: m.now, next: m.next }), /显卡断了/); assert.equal(m.log.undone, 1);
});

test('things are known by what they are, whatever the drawing, and leaving them out touches nothing', () => {
  const scene = new T.Scene(), hero = new T.Group(), crowd = new T.Group(), sky = new T.Mesh(), arm = new T.Mesh(), many = new T.Mesh(), rock = new T.Mesh(), pool = new T.Mesh(undefined, new T.MeshBasicMaterial({ transparent: true })), last = new T.Mesh();
  const ground = new T.Mesh(undefined, new T.ShaderMaterial({ defines: { GROUND: 1 } })), grass = new T.Mesh(); grass.geometry.setAttribute('lkSeed', new T.Float32BufferAttribute([0, 0, 0, 0], 4)); crowd.name = 'crowd';
  hero.add(arm); crowd.add(many); scene.add(hero, crowd, sky, rock, pool, ground, grass);
  const about = { scene, sky, people: new Set([hero]) }, all = { sky, people: arm, things: rock, clear: pool, ground, grass };
  for (const [k, o] of Object.entries(all)) assert.equal(kindOf(o, o.material, about), k); assert.equal(kindOf(many, many.material, about), 'people'); assert.equal(kindOf(last, last.material, about), null, '收尾那几步不能少画');
  const drawn = []; class Renderer { constructor() { this.renderBufferDirect = (c, s, g, m, o) => drawn.push(o); } }
  const r = new Renderer(), own = r.renderBufferDirect, out = leaveOut(r, () => about), masks = [...scene.children].map(o => o.layers.mask), go = (s, ...list) => { drawn.length = 0; for (const o of list) r.renderBufferDirect(null, s, o.geometry, o.material, o, null); return [...drawn]; };
  assert.deepEqual(go(scene, ...Object.values(all), last).length, 7);
  out.set(['ground', 'people']); assert.deepEqual(go(scene, ground, arm, many, rock, last), [rock, last]); assert.deepEqual(go(null, arm), [arm], '影子另算');
  // A thing that stands still is drawn into the shadow map that is kept. It must never be missing there.
  out.set(['shade']); arm.layers.mask |= MOVING; rock.layers.mask |= STILL; assert.deepEqual(go(null, arm, rock), [rock]); assert.deepEqual(go(scene, arm), [arm]);
  arm.layers.mask = rock.layers.mask = 1; assert.deepEqual([...scene.children].map(o => o.layers.mask), masks); out.undo(); assert.equal(r.renderBufferDirect, own);
});

test('the page says in one sentence who is slow, and can be copied', () => {
  const parts = Object.entries(COSTS).map(([id, ms]) => ({ id, ms })), r = { frame: 30, game: 3, screen: 16.7, after: 5, small: 11, rounds: 4, parts };
  assert.match(verdict(r, { live: { fps: 32 } }), /点太多，最费的是地面/); assert.match(verdict({ ...r, after: 9 }, {}), /光影和收尾/);
  assert.match(verdict({ ...r, small: 28 }, {}), /不是点太多/); assert.match(verdict({ ...r, game: 22 }, {}), /慢在程序/);
  assert.match(verdict({ ...r, frame: 6 }, { live: { fps: 60 } }), /跟得上/); assert.match(verdict({ ...r, frame: 6 }, { live: { fps: 30 } }), /不是画面/); assert.match(verdict(r, { card: { none: true } }), /硬件加速/);
  const page = report(r, { live: { fps: 32, own: 6, gpu: 25 }, size: [1920, 1080], dots: 1, drawing: '赛璐璐', lit: true, step: 1, card: { name: 'GeForce 1' }, device: 'x' });
  assert.equal(page.rows[1][0], KINDS.ground, '最费的排最前'); for (const s of ['1920×1080', 'GeForce 1', '赛璐璐', '画质降了 1 档', '30 毫秒']) assert.ok(page.text.includes(s), s);
});

test('nothing else on the page goes by the name of the panel, or the menu entry would keep it from opening', async () => {
  const { readFile } = await import('node:fs/promises'), hud = await readFile(new URL('../src/act/hud.js', import.meta.url), 'utf8');
  assert.match(hud, /item\('exam', '画面体检/); assert.doesNotMatch(hud, /item\('checkup'/);
});
