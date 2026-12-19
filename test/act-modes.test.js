// Ways of playing (plan SB.2, modes.js; docs/28 §3). A game has the body and every mode something in it is used
// with: a game with places to put or build on has the view from above too, worked out from its modules (the snow
// post's posts, the harbor town's plots), never listed per game. Switched to from above the hero waits where he
// stands and the world goes on; a place pointed at does what F at it does (the choice of what to put opens, a plot
// is paid for); switched back, the hero is where he was, with what he had. Held on two games, one not the island.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { MODES, modesOf, checkModes, createTopView, nearestTarget, targetsOf, modeWords } from '../src/act/modes.js';
import { buildLevel } from '../src/act/level.js';

await R.init();
const load = (n) => JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${n}.json`, import.meta.url), 'utf8'));
const said = (tr) => tr.flatMap((s) => s.mods || []).map((e) => e.text).filter(Boolean);

test('the modes are declared: the body and the view from above, each a view, controls and words for the screen', () => {
  assert.deepEqual(MODES.map((m) => m.id), ['body', 'top']);
  for (const m of MODES) assert.ok(m.name && m.about && m.view?.kind && Array.isArray(m.controls));
  const w = modeWords(MODES[1], { next: MODES[0] });
  assert.match(w.line, /点 选地方/); assert.match(w.line, /长按 F 回到主角/);
  const touch = modeWords(MODES[1], { touch: true, next: MODES[0] });
  assert.equal(touch.go,'回到主角');
  assert.match(touch.line, /拖动 挪镜头/);
  assert.doesNotMatch(touch.line, /身体|长按 F/);
  assert.deepEqual(checkModes({ off: ['top'] }), []);
  assert.ok(checkModes({ off: ['body'] }).length && checkModes({ off: ['fly'] }).length && checkModes({ start: 'fly' }).length);
  assert.throws(() => buildLevel({ name: 'x', pieces: [], modes: { start: 'fly' } }), /操作模式/);
});

test('which games have the view from above comes from their modules: the snow post and the harbor have it, the ranch has none', () => {
  const ids = (name, phase) => makeScene(R, load(name), { combat: true, phase }).modes.list.map((m) => m.id);
  assert.deepEqual(ids('snowpost', 'night'), ['body', 'top'], 'posts to put things on');
  assert.deepEqual(ids('harbor'), ['body', 'top'], 'plots to build on');
  assert.deepEqual(ids('ranch'), ['body'], 'nothing to put or build: the body only');
  // a game can keep it out
  assert.deepEqual(makeScene(R, { ...load('snowpost'), modes: { off: ['top'] } }, { combat: true, phase: 'night' }).modes.list.map((m) => m.id), ['body']);
});

test('the same guard and actual placement action in the opening and overhead controls', () => {
  for (const [id, point] of [['snowpost', '点金圈布防'], ['oasis', '点空地布防']]) {
    const spec = load(id);
    spec.line.guard.name = '河口渡船';
    const sc = makeScene(R,spec,{ combat:true });
    const line = sc.mods.find(m => m.id === 'line');
    assert.equal(line.phaseHint('prep','top'), '塔防 · 守住河口渡船　' + point);
    assert.equal(line.phaseHint('fight','top'), '');
    assert.ok(modeWords(MODES[1],{ touch:true, point:line.pointHint() }).line.startsWith(point));
    assert.doesNotMatch(line.phaseHint('prep','body'), /点空地|点金圈/);
  }
});

test('the snow post from above: the hero waits, a post pointed at opens the choice, the thing stands; back in the body nothing was lost', () => {
  const sc = makeScene(R, load('snowpost'), { combat: true, phase: 'night' });
  run(sc, 0.5);
  const feet0 = [...sc.ch.feet]; const gold0 = sc.world.state.wallet.gold; const hp0 = sc.cb.hero.hp;
  run(sc, 0.1, () => ({ mode: true }));
  assert.equal(sc.modes.now.id, 'top');
  // pushing the stick from above does not walk the hero
  run(sc, 1, () => ({ move: [0, 1], attack: true }));
  assert.ok(Math.hypot(sc.ch.feet[0] - feet0[0], sc.ch.feet[2] - feet0[2]) < 0.05, 'the hero waits where he stood');
  // the places from above, and the one nearest a point on the ground
  const ts = targetsOf(sc.mods);
  const posts = ts.filter((t) => t.mod === 'line');
  assert.equal(posts.length, 10);
  assert.ok(posts.every((t) => t.word === '布防'), JSON.stringify(posts[0]));
  assert.deepEqual(ts.filter((t) => t.mod !== 'line').map((t) => [t.id, t.word]), [['grow', '强化']]);
  const t = nearestTarget(ts, [-22, 0, 5], 2.6);
  assert.equal(t.id, 'east-gate');
  assert.equal(nearestTarget(ts, [-40, 0, 40], 2.6), null, 'nothing near: nothing');
  run(sc, 1 / 60, () => ({ point: t }));
  const line = sc.mods.find((m) => m.id === 'line');
  assert.match(line.choice().title, /东冰道·路口/);
  line.choose(line.choice().options.findIndex((o) => o.name.startsWith('火盆')));
  assert.equal(sc.world.state.wallet.gold, gold0 - 20);
  assert.ok(line.readout().put.some((b) => b.id === 'east-gate-brazier'));
  assert.equal(targetsOf(sc.mods).find((x) => x.id === 'east-gate').word, '火盆');
  // pointed at again: what stands there, and what can be done with it (made better, taken away: place.js)
  run(sc, 1 / 60, () => ({ point: t }));
  assert.match(line.choice().title, /火盆（1 级/); assert.ok(line.choice().options.some((o) => o.name.startsWith('拆掉')));
  assert.ok(line.choice().options.some((o) => o.name.includes('炽火盆')));
  line.cancel();
  // back in the body: where he was, as he was, and he walks again
  run(sc, 0.1, () => ({ mode: false })); run(sc, 0.1, () => ({ mode: true }));
  assert.equal(sc.modes.now.id, 'body');
  assert.ok(Math.hypot(sc.ch.feet[0] - feet0[0], sc.ch.feet[2] - feet0[2]) < 0.05);
  assert.equal(sc.cb.hero.hp, hp0);
  run(sc, 1, () => ({ move: [0, 1] }));
  assert.ok(Math.hypot(sc.ch.feet[0] - feet0[0], sc.ch.feet[2] - feet0[2]) > 1, 'and walks');
});

test('the harbor town from above: a plot pointed at is paid for and built, as F at it would', () => {
  const sc = makeScene(R, { ...load('harbor'), start: { ...(load('harbor').start || {}), gold: 300 } }, { combat: true });
  run(sc, 0.1, () => ({ mode: true }));
  assert.equal(sc.modes.now.id, 'top');
  // one not open yet says why, and nothing is paid
  const smithy = targetsOf(sc.mods).find((x) => x.id === 'plot-smithy');
  assert.ok(said(run(sc, 1 / 60, () => ({ point: smithy }))).some((x) => x.includes('码头监工')));
  assert.equal(sc.world.state.wallet.gold, 300);
  const dock = targetsOf(sc.mods).find((x) => x.id === 'plot-dock');
  assert.equal(dock.word, '出钱 80 金');
  run(sc, 1 / 60, () => ({ point: dock }));
  assert.equal(sc.world.state.flags.dock, true);
  assert.equal(sc.world.state.wallet.gold, 220);
  assert.equal(sc.mods.find((m) => m.id === 'town').next().why, 'built', 'the town is built again with it (the page loads)');
});

test('the view from above pans along the ground the way it faces, zooms within its limits and stays near where it came up', () => {
  const t = createTopView();
  t.start([10, 0, 10], 0);
  const a = t.where();
  assert.ok(a.pos[1] > 15 && a.pos[2] < 10, 'up and behind');
  t.step(1, { pan: [0, 1] });
  assert.ok(t.focus[2] > 10 && Math.abs(t.focus[0] - 10) < 1e-9, 'forward is the way it faces');
  t.step(0, { zoom: 9 }); assert.equal(t.height, MODES[1].view.max);
  t.step(0, { zoom: -9 }); assert.equal(t.height, MODES[1].view.min);
  for (let i = 0; i < 200; i++) t.step(1, { pan: [1, 0] });
  assert.ok(Math.hypot(t.focus[0] - 10, t.focus[2] - 10) <= 90.001);
  assert.equal(modesOf({}, []).length, 1);
});

test('its stage, in two games: every place to point at on flat ground, gold, from above at the start; a post or a plot pointed at there works', async () => {
  const { stageOf } = await import('../src/act/stage.js');
  const { partOf } = await import('../src/act/parts.js');
  const { levelsOf, gameOf } = await import('../src/act/remake.js');
  const loadA = async (n) => load(n);
  assert.equal(partOf('modes').stage, 'try');
  assert.equal(partOf('view').pick.one.some((o) => o.id === 'top'), false, 'from above is not a camera of the body');
  for (const [name, kind] of [['snowpost', 'post'], ['harbor', 'invest']]) {
    const game = await gameOf(name, loadA);
    const st = stageOf('modes', Object.values(levelsOf(name, game)));
    assert.ok(!st.none, `${name}: ${st.none}`);
    assert.ok(st.exhibits.length && st.exhibits.every((e) => e.kind === kind), `${name}: ${st.exhibits.map((e) => e.kind)}`);
    const sc = makeScene(R, st.spec, { combat: true });
    assert.equal(sc.modes.now.id, 'top', `${name}: it opens from above`);
    assert.equal(sc.world.state.wallet.gold, 300);
    const t = targetsOf(sc.mods)[0];
    run(sc, 1 / 60, () => ({ point: t }));
    if (kind === 'post') {
      const line = sc.mods.find((m) => m.id === 'line');
      assert.ok(line.choice(), 'the choice opens');
      line.choose(0);
      assert.ok(line.readout().put.length === 1, 'and the thing stands');
    } else assert.ok(sc.world.state.wallet.gold < 300, 'the plot is paid for');
  }
  // a game with no place to point at has no such stage
  const ranch = await gameOf('ranch', loadA);
  assert.ok(stageOf('modes', Object.values(levelsOf('ranch', ranch))).none);
});
