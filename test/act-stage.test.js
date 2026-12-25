// The stages (plan SU.19, src/act/stage.js): each part of a game looked at on its own, made from what the part
// declares and the game's own data. Held on two games (山谷牧场 and the sample): every part with a stage has one
// that builds, or says why not; what is on it is what the part's off takes away (so a module that only declares
// a stage kind has its stage); a number changed in the game shows on the stage; a watched fight plays itself —
// up to each kind of foe, the routine, the foe reels and gets up, round again — and the foes never strike back;
// the gear stage carries every weapon of the game and the base's others (a pistol, empty hands) to try.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { PARTS, partOf } from '../src/act/parts.js';
import { stageOf, createDirector, STAGE } from '../src/act/stage.js';
import { gameOf, apply } from '../src/act/remake.js';
import { buildLevel } from '../src/act/level.js';
import { resolveLevel } from '../src/act/dungeon.js';
import { makeScene, run, DT } from '../src/act/sim.js';
import { startMeta } from '../src/act/world.js';
import { proveHold } from '../src/act/hold.js';

await R.init();
const read = (p) => JSON.parse(fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const load = async (n) => read(`src/act/levels/${n}.json`);
const levelsOf = async (g) => Promise.all([g.camp, ...Object.values(g.dungeons).filter(Boolean)].map((x) => resolveLevel(x, load)));
const ranch = await gameOf('ranch', load);
const harbor = await gameOf('harbor', load);
// 雪夜驿站 (SG.1): a game with bodies of its own (bodies.js made) and the 守线 gameplay
const games = { ranch: await levelsOf(ranch), harbor: await levelsOf(harbor), snowpost: await levelsOf(await gameOf('snowpost', load)) };

test('one map at a time on a live stage: no borrowed lanes, posts or foes, each wave reaches the guard', async () => {
  for (const levels of [games.snowpost, await levelsOf(await gameOf('oasis', load))]) {
    const saved = structuredClone(levels);
    const ids = levels.map((s) => s.name);
    assert.equal(ids.length, 2);
    for (const s of levels) {
      const map = s.name;
      const waveFoes = (l) => l.foes.filter((f) => f.wave).map((f) => [f.wave, f.type]).sort();
      const original = buildLevel(s);
      for (const part of ['line', 'waves', 'modes', 'grow']) {
        const st = stageOf(part, levels, { map });
        assert.deepEqual(st.maps.map((m) => m.id), ids);
        assert.equal(st.map, map);
        const l = buildLevel(st.spec);
        if (part !== 'modes') assert.deepEqual(waveFoes(l), waveFoes(original), map + ' ' + part);
        if (part === 'grow') assert.deepEqual(l.grow.hero, s.grow.hero);
        if (l.line) {
          assert.equal(l.line.guard.name, s.line.guard.name);
          const posts = (l) => l.spots.filter((x) => x.kind === 'post').map((x) => x.id).sort();
          assert.deepEqual(posts(l), posts(original));
        }
        if (part === 'line') {
          assert.deepEqual(l.line.lanes, s.line.lanes);
          assert.deepEqual(st.spec.stage.hold, s.waves.at);
          const hit = proveHold(R, st.spec, { secs: 170 });
          assert.ok(hit.wave > 0 && hit.guard < l.line.guard.hp, JSON.stringify(hit));
        }
      }
    }
    assert.deepEqual(levels, saved);
  }
});

test('every part with a stage has one in every example game that builds, or says why not; a part without one says where to look', () => {
  for (const [name, levels] of Object.entries(games)) {
    let made = 0;
    for (const p of PARTS) {
      const st = stageOf(p.id, levels);
      if (!p.stage) { assert.match(st.none, /在整局里看/, `${name} ${p.id}`); continue; }
      if (st.none) { assert.match(st.none, /这个游戏里没有/, `${name} ${p.id}: ${st.none}`); continue; }
      made++;
      assert.equal(st.kind, p.stage);
      const L = buildLevel(st.spec, { meta: startMeta(st.spec), phase: st.spec.phase });
      assert.ok(L.solids.some((s) => s.id === 'stage-floor'), `${name} ${p.id}: a floor`);
      for (const x of st.exhibits) {
        const v = L.views[x.view];
        assert.ok(v && x.name, `${name} ${p.id}: ${x.name} has a view`);
      }
    }
    assert.ok(made >= (name === 'snowpost' ? 6 : 10), `${name}: ${made} stages`);
  }
});

test('what is on a part\'s stage is what turning it off takes away: a module that declares only its stage kind has its stage', () => {
  // the people (mods/people.js) say nothing of their stage but 'look': their stage is every person and sign
  for (const [name, levels] of Object.entries(games)) {
    const st = stageOf('people', levels);
    const names = new Set(levels.flatMap((s) => (s.pieces || []).filter((x) => x.kind === 'person' || x.kind === 'sign').map((x) => x.name)).filter(Boolean));
    assert.ok(st.exhibits.length > 0);
    for (const x of st.exhibits) assert.ok(names.has(x.name), `${name}: ${x.name} is one of the game's people`);
    assert.equal(st.kind, 'look');
  }
  // the creatures to catch (catch.js) in 山谷牧场: one exhibit, the game's 团子兽, counted
  const c = stageOf('catch', games.ranch);
  assert.deepEqual(c.exhibits.map((x) => [x.name, x.n]), [['团子兽', 6]]);
  // the buildings: each game's own (a barn there, the tavern here), one of each kind before any twice
  assert.ok(stageOf('build', games.ranch).exhibits.some((x) => x.name === '谷仓'));
  const hb = stageOf('build', games.harbor);
  assert.ok(hb.exhibits.some((x) => x.name === '独眼酒馆'));
  for (const k of ['wall', 'pier', 'ship', 'lighthouse']) assert.ok(hb.exhibits.some((x) => x.kind === k), `harbor build shows a ${k}`);
});

test('a number changed in the game shows on its stage; the moves course is made from the hero\'s own limits', () => {
  const a = apply('ranch', ranch, [{ op: 'set', of: 'foe', id: 'wolf', k: 'hp', v: 23 }]);
  assert.equal(a.why, undefined);
  const st = stageOf('fight', [a.game.camp, ...Object.values(a.game.dungeons)]);
  assert.equal(st.spec.foeKinds.wolf.hp, 23);
  assert.equal(st.spec.foeKinds.wolf.still, true, 'watched: the foes stand and take it');
  const mv = stageOf('moves', games.ranch);
  assert.ok(mv.exhibits.some((x) => /翻上去/.test(x.name)) && mv.exhibits.some((x) => /游/.test(x.name)));
});

test('the watched fight plays itself: up to each kind of foe, the routine, round again; the foes reel but never strike back', () => {
  const st = stageOf('fight', games.ranch);
  const sc = makeScene(R, st.spec, { combat: true });
  const dir = createDirector({ routine: st.spec.stage.routine || undefined });
  const struck = new Set(); const said = []; let heroHurt = 0; let laps = 0; let prev = { attack: false, roll: false };
  const ids = new Set(sc.cb.foes.map((f) => f.id));
  for (let i = 0; i < 60 * 60 && laps < 1; i++) {
    const d = dir.step(DT, { feet: sc.ch.feet, foes: sc.cb.foes.filter((f) => !f.gone).map((f) => ({ id: f.id, name: f.def?.name, at: f.ch.feet, up: f.hp > 0 && f.act?.kind !== 'down' })) });
    if (d.say) said.push(d.say);
    if (d.again) { laps++; continue; }
    const tr = run(sc, DT, () => ({ move: d.input.move || [0, 0], walk: !!d.input.walk, attack: !!d.input.attack, roll: !!d.input.roll, guard: !!d.input.guard }));
    prev = d.input;
    for (const e of tr[0].events || []) {
      if (e.type === 'hit' && e.by === 'hero' && ids.has(e.to)) struck.add(e.to);
      if (e.type === 'hit' && e.to === 'hero') heroHurt++;
    }
  }
  assert.equal(laps, 1, `went round once (said: ${said.join(' / ')})`);
  assert.equal(struck.size, ids.size, `struck every kind: ${[...struck].join(',')} of ${[...ids].join(',')}`);
  assert.equal(heroHurt, 0, 'no foe struck back');
  for (const r of ['连点四下', '按住再松手：收招', '翻滚', '格挡']) assert.ok(said.includes(r), r);
  assert.ok(sc.cb.foes.every((f) => !f.gone), 'every foe is still there (they get up)');
  void prev;
});

test('the gear stage carries the game\'s gear and the base\'s other weapons, empty hands too; the night\'s stage is at night with its guards', () => {
  for (const [name, levels] of Object.entries(games)) {
    const st = stageOf('gear', levels);
    const m = startMeta(st.spec);
    const own = levels[0].items.filter((i) => i.kind === 'gear').map((i) => i.id);
    for (const id of own) assert.ok(m.bag.some((b) => b.item === id) || m.equip.weapon === id, `${name}: ${id}`);
    assert.ok(m.bag.some((b) => b.item === 'base-fists'), `${name}: empty hands`);
    const sc = makeScene(R, st.spec, { combat: true });
    assert.ok(sc.world.items.get('base-fists'), 'the base\'s weapons are items there');
  }
  assert.ok(stageOf('gear', games.ranch).spec.items.some((i) => i.id === 'base-pistol'), 'a pistol to try where the game has none');
  const night = stageOf('raid', games.harbor);
  const L = buildLevel(night.spec, { phase: night.spec.phase });
  assert.equal(L.phase, 'night');
  assert.ok(L.foes.length > 0, 'the night\'s foes are there');
  assert.ok(partOf('raid').show.live, 'and they see and fight (sense.js)');
});

test('a stage keeps to its size: long walls and the sea cut down, at most STAGE.max things, the rest counted', () => {
  const hb = stageOf('build', games.harbor);
  assert.ok(hb.exhibits.length <= STAGE.max);
  assert.ok(hb.more > 0);
  const L = buildLevel(hb.spec);
  const floor = L.solids.find((s) => s.id === 'stage-floor');
  assert.ok(floor.half[0] < 120 && floor.half[2] < 120, `floor ${floor.half}`);
});

// SU.23 (the user, 12-15: a stage said nothing of how to use it, a ring lay on the floor, the night was too dark)
test('a stage says how it is used, from the part\'s own declaration; a ring keeps its height; the night\'s stage is lit', async () => {
  const { BUTTONS } = await import('../src/act/actions.js');
  const { howTo, touchKeep } = await import('../src/act/stagebar.js');
  for (const p of PARTS.filter((x) => x.stage === 'try')) {
    assert.ok(Array.isArray(p.show?.keys), `${p.id}: a stage to try says its keys (show.keys)`);
    for (const k of p.show.keys) assert.ok(BUTTONS[k], `${p.id}: ${k} is a button of actions.js`);
  }
  assert.match(howTo({ kind: 'try', keys: ['hook', 'jump'] }), /WASD 走.*X 钩索.*空格 跳跃/);
  // on a phone a stage keeps only its own buttons ('use' is the 互动 button); one that plays itself keeps none
  assert.deepEqual(touchKeep({ kind: 'try', keys: ['hook', 'jump', 'use'] }), ['hook', 'jump', 'talk']);
  assert.deepEqual(touchKeep({ kind: 'watch', keys: ['attack'] }), []);
  // the stage carries what this game calls the part (the studio passes it: &name=)
  const named = stageOf('waves', games.ranch, { name: '守羊圈' });
  assert.ok(!named.none, named.none); assert.equal(named.name, '守羊圈'); assert.equal(named.spec.title, '展台：守羊圈');
  assert.match(howTo({ kind: 'try', keys: ['hook'] }, { touch: true }), /屏上的按钮：钩索/);
  assert.match(howTo({ kind: 'watch' }), /自动演示/);
  const hook = stageOf('hook', games.harbor);
  const ring = hook.spec.pieces.find((p) => p.kind === 'ring');
  assert.ok(ring.at[1] >= 5, `the ring to fly to hangs in the air (${ring.at[1]})`);
  assert.ok(hook.spec.spawn[2] <= -STAGE.heroBack - 3, 'the hero stands back from the tall things, to see them whole');
  const raid = stageOf('raid', games.harbor);
  assert.equal(raid.spec.phase, 'night');
  assert.equal(buildLevel(raid.spec, { phase: 'night' }).lit, true, 'lit enough to see (view.js)');
});
