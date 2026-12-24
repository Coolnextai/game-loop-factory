// The screen over the game (质量 SQ.1, ui.js): each thing in its own zone on every kind of screen, none
// over another; news by its weight (an alert jumps the queue, a line twice is counted, toasts fade);
// one look for every key on every device; the house the hero stands in (its roof lifts); the chips on
// the status line; the place's name on the curtain between places.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { UI, uiOf, screenKind, zones, chip, keyify, promptHtml, promptPoint, createNotices, statusChips, roomAt, titleCard, kindOf } from '../src/act/ui.js';
import { buildLevel } from '../src/act/level.js';

const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const SCREENS = [['desk', 1280, 720], ['desk', 1920, 1080], ['desk', 1024, 680], ['wide', 844, 390], ['wide', 667, 375], ['wide', 932, 430], ['tall', 390, 844], ['tall', 360, 740], ['tall', 430, 932]];

test('ui: every zone on the screen and none over another, on every kind of screen', () => {
  for (const [kind, W, H] of SCREENS) {
    assert.equal(screenKind({ coarse: kind !== 'desk', W }), kind);
    const zs = Object.entries(zones(UI, kind, W, H)).filter(([, b]) => b);
    for (const [k, b] of zs) assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= W && b.y + b.h <= H && b.w > 0 && b.h > 0, `${kind} ${W}x${H}: ${k} off the screen ${JSON.stringify(b)}`);
    for (let i = 0; i < zs.length; i++) for (let j = i + 1; j < zs.length; j++) {
      const pair = [zs[i][0], zs[j][0]];
      if ((pair.includes('talk') || pair.includes('focus')) && pair.some((k) => UI.quiet.includes(k))) continue; // those step aside while a talk or a focus is open
      assert.ok(!hit(zs[i][1], zs[j][1]), `${kind} ${W}x${H}: ${zs[i][0]} over ${zs[j][0]}`);
    }
    // the middle of the screen, where the hero and what is ahead of it are, is kept clear of all but the talk
    const middle = { x: W * 0.4, y: H * 0.45, w: W * 0.2, h: H * 0.2 };
    for (const [k, b] of zs) if (k !== 'talk') assert.ok(!hit(b, middle), `${kind} ${W}x${H}: ${k} over the hero`);
  }
});

test('ui: a level lays its own numbers over the defaults (the test field shows the debug numbers)', () => {
  const gym = JSON.parse(fs.readFileSync(new URL('../src/act/levels/gym.json', import.meta.url)));
  assert.equal(uiOf(gym).debug, true);
  assert.equal(uiOf({}).debug, false);
  const u = uiOf({ ui: { hold: { toast: 5 } } });
  assert.equal(u.hold.toast, 5); assert.equal(u.hold.banner, UI.hold.banner, 'the rest kept');
  assert.equal(kindOf(u, 'spotted'), 'alert'); assert.equal(kindOf(u, 'pickup'), 'toast');
});

test('changing view cancels only old controls, including those queued behind an alert', () => {
  const n = createNotices(UI);
  n.push('点空地布防', 'banner', 'mode');
  assert.equal(n.step(.1).banner.text, '点空地布防');
  n.push('敌人来了', 'alert');
  n.push('点金圈布防', 'banner', 'mode');
  n.push('接了悬赏', 'banner');
  n.push('回到主角', 'toast', 'mode');
  n.push('拿到钥匙');
  n.clear('mode');
  const { banner, toasts } = n.step(0);
  assert.equal(banner.text, '敌人来了');
  assert.deepEqual(toasts.map(t => t.text), ['拿到钥匙']);
  assert.equal(n.step(UI.hold.alert + 1).banner.text, '接了悬赏');
  assert.equal(n.step(UI.hold.banner + 1).banner,null);
});

test('ui: news by its weight: an alert jumps the queue and cuts the banner short, a line twice is counted', () => {
  const n = createNotices(UI);
  n.push('接了悬赏：抓老鼠', 'banner'); n.push('第一夜', 'banner');
  assert.equal(n.step(0.1).banner.text, '接了悬赏：抓老鼠');
  n.push('被发现了！', 'alert');
  // the banner on screen goes within a quarter second; the alert comes before the queued banner
  assert.equal(n.step(0.3).banner.text, '被发现了！');
  n.push('被发现了！', 'alert');
  assert.equal(n.step(0.1).banner.times, 2, 'the same alert again is counted, not queued');
  let b = null; for (let i = 0; i < 40; i++) b = n.step(0.1).banner || b;
  assert.equal(b.text, '第一夜');
  // toasts stack up to four, the same one counted, and fade
  for (const t of ['捡到 5 金', '捡到 5 金', '拿到钥匙', '开了箱子', '捡到绳子', '捡到火药']) n.push(t);
  const ts = n.step(0.1).toasts;
  assert.equal(ts.length, UI.toasts);
  assert.ok(!ts.some((t) => t.text === '捡到 5 金'), 'the oldest went when there were too many');
  n.push('拿到钥匙');
  assert.equal(n.step(0.1).toasts.find((t) => t.text === '拿到钥匙').times, 2);
  for (let i = 0; i < 40; i++) n.step(0.1);
  assert.equal(n.step(0.1).toasts.length, 0, 'toasts fade');
});

test('ui: one look for every key: a keycap on a keyboard, the button on a gamepad, the yellow dot on a phone', () => {
  assert.match(chip('talk', 'key'), /class="key key">F</);
  assert.match(chip('talk', 'pad'), /class="key pad">↑</);
  assert.match(chip('talk', 'touch'), /key touch talk/);
  assert.match(chip('hook', 'touch'), />钩索</);
  // text the modules write ("按 F …", "按 X 射出") shows the chip for the device in use
  assert.match(keyify('走到选卡台前按 F 选一张', 'key'), /前<kbd class="key key">F<\/kbd> 选一张/);
  assert.match(keyify('钩索：按 X 射出', 'pad'), />RB</);
  assert.equal(keyify('按 W 走', 'key'), '按 W 走', 'a key with no action is left as written');
  assert.match(promptHtml('说话', '守门人', 'key'), /F<\/kbd><span>说话 · 守门人/);
});

test('ui: the status line: the alarm over being seen, the night clock warns under half a minute', () => {
  const ids = (r) => statusChips(r).map((c) => `${c.id}${c.tone ? `:${c.tone}` : ''}`);
  assert.deepEqual(ids({ gold: 12, weapon: '弯刀' }), ['gold', 'weapon']);
  assert.deepEqual(ids({ alarm: true, seen: true, sus: 0.9 }), ['alarm:alert']);
  assert.deepEqual(ids({ seen: true }), ['seen:warn']);
  assert.deepEqual(ids({ sus: 0.2 }), [], 'a little suspicion shows nothing yet');
  assert.deepEqual(ids({ night: { left: 95 } }), ['night']);
  assert.deepEqual(ids({ night: { left: 20 } }), ['night:warn']);
  assert.equal(statusChips({ night: { left: 95 } })[0].text, '离天亮 1:35');
  assert.deepEqual(ids({ power: { meter: 100, ready: true } }), ['power:good']);
  // any gameplay module's own chips (its chips()): after the base's, empty ones left out
  assert.deepEqual(ids({ gold: 3, chips: [{ id: 'waves', text: '第 2/5 波' }, { id: 'guard', text: '炉火 9/40', tone: 'alert' }, { id: 'x', text: '' }] }), ['gold', 'waves', 'guard:alert']);
});

test('ui: the houses of the harbor are rooms: inside one its roof lifts, outside none', () => {
  const spec = JSON.parse(fs.readFileSync(new URL('../src/act/levels/harbor.json', import.meta.url)));
  const level = buildLevel(spec, {});
  const tavern = level.rooms.find((r) => r.id === 'tavern');
  assert.ok(tavern, 'the tavern is a room');
  assert.equal(tavern.name, '独眼酒馆');
  assert.ok(tavern.roof.length && tavern.roof.every((id) => level.boxes?.some?.((b) => b.id === id) ?? true));
  assert.equal(roomAt(level.rooms, [tavern.at[0], tavern.at[1] + 0.1, tavern.at[2]])?.id, 'tavern', 'in the middle of the tavern');
  assert.equal(roomAt(level.rooms, [tavern.at[0], tavern.at[1] + tavern.h + 2, tavern.at[2]]), null, 'on its roof is not in it');
  assert.equal(roomAt(level.rooms, level.spawn), null, 'where the hero starts is out of doors');
  // turned houses too: a point just inside each wall along the house's own axes
  for (const r of level.rooms) {
    const a = (r.yaw || 0) * Math.PI / 180; const c = Math.cos(a); const s = Math.sin(a);
    const at = (lx, lz) => [r.at[0] + lx * c + lz * s, r.at[1] + 0.1, r.at[2] - lx * s + lz * c];
    assert.equal(roomAt([r], at(r.w / 2 - 0.4, 0))?.id, r.id, `${r.id}: inside by its side wall`);
    assert.equal(roomAt([r], at(0, r.d / 2 - 0.4))?.id, r.id, `${r.id}: inside by its end wall`);
    assert.equal(roomAt([r], at(r.w / 2 + 0.6, 0)), null, `${r.id}: outside its side wall`);
  }
});

test('ui: every harbor place has a name for the title card; night says which night', () => {
  for (const f of ['harbor', 'harbor-fort', 'harbor-keep', 'harbor-sewer', 'harbor-storm', 'harbor-flagship']) {
    const spec = JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${f}.json`, import.meta.url)));
    assert.ok(spec.title && !/[a-z]/.test(spec.title), `${f}: a name a player reads`);
  }
  assert.deepEqual(titleCard({ why: 'level', place: '外港岛' }), { title: '外港岛', sub: '' });
  assert.equal(titleCard({ why: 'night', place: '外港岛', cycle: 0, say: '天黑了', nightName: '夜袭' }).title, '第 1 夜 · 夜袭', 'the night is called what the game calls it (level night.hud)');
  assert.equal(titleCard({ why: 'night', place: '青禾山谷', cycle: 1, nightName: '守夜' }).title, '第 2 夜 · 守夜');
  assert.equal(titleCard({ why: 'night', cycle: 0 }).title, '第 1 夜', 'a game that names no night: just which night');
  assert.equal(titleCard({ why: 'level', place: '内堡', night: true }).title, '内堡 · 夜里');
});

test('over a guard\'s head: a "?" that fills as it grows unsure, a red "!" once sure, "z" asleep; the noise meter in four steps', async () => {
  const { markOf, noiseStep } = await import('../src/act/ui.js');
  const { SENSE } = await import('../src/act/sense.js');
  assert.deepEqual(markOf({ mind: 'calm', sus: 0, say: '' }).glyph, '');
  const look = markOf({ mind: 'look', sus: 0.42, say: '嗯？' });
  assert.equal(look.glyph, '?'); assert.equal(look.fill, 0.42); assert.equal(look.say, '嗯？');
  assert.equal(markOf({ mind: 'search', sus: 0.6 }).tone, 'sus');
  assert.equal(markOf({ aware: true, mind: 'alert', sus: 1 }).glyph, '!');
  assert.equal(markOf({ asleep: true }).glyph, 'z');
  assert.equal(markOf({ mind: 'back', sus: 0, say: '大概是老鼠吧。' }).say, '大概是老鼠吧。', 'giving up it says so, with no mark');
  const L = SENSE.loud;
  const steps = [0, L.crouch, L.walk, L.run, L.sprint].map((r) => noiseStep(r));
  assert.deepEqual(steps, [0, 1, 2, 3, 4], 'silent, crouch, walk, run, sprint: one more bar each');
});

test('a status grown past its box (many chips) pushes the zones under it down, on a phone and on a desk', async () => {
  const { flowBelow } = await import('../src/act/ui.js');
  for (const [kind, W, H] of [['tall', 390, 844], ['wide', 844, 390], ['desk', 1280, 800]]) {
    const zs = zones(UI, kind, W, H);
    assert.deepEqual(flowBelow(zs, zs.status.h - 4), zs, 'not grown: as laid out');
    const grown = flowBelow(zs, 140);
    const bottom = zs.status.y + 140;
    for (const [k, b] of Object.entries(grown)) {
      if (!b || k === 'status') continue;
      const inColumn = b.x < zs.status.x + zs.status.w && b.x + b.w > zs.status.x;
      if (inColumn && zs[k].y >= zs.status.y + zs.status.h) assert.ok(b.y >= bottom, `${kind}: ${k} under the grown status (${b.y} >= ${bottom})`);
      if (!inColumn) assert.deepEqual(b, zs[k], `${kind}: ${k} not in its column: stays`);
    }
    if (kind !== 'desk') assert.ok(grown.minimap.y > zs.minimap.y, `${kind}: the minimap moved down`);
  }
});

test('镜头移近后，物件交互提示避开状态栏。离开遮挡范围仍在物件头顶',()=>{
  const area={x:12,y:12,w:300,h:189};
  assert.equal(promptPoint([176,92],area,'乘车'),null);
  assert.equal(promptPoint([330,183],area,'查看物品'),null);
  assert.deepEqual(promptPoint([356,156],area,'乘车'),[356,156]);
  assert.deepEqual(promptPoint([172,250],area,'乘车'),[172,250]);
  assert.deepEqual(promptPoint([176,92],null,'乘车'),[176,92]);
});
