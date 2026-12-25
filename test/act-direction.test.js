import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import * as T from 'three';
import { makeScene, run } from '../src/act/sim.js';
import { bladeEnds, bladeTrack, contactPoint } from '../src/act/blade-track.js';
import { createPerformance } from '../src/act/performance.js';
import { LOOKS } from '../src/act/looks.js';
import { DIRECTION, directionOf } from '../src/act/direction.js';
import { FIRST_LEVEL, FIRST_STARTERS } from '../src/act/first-example.js';
import { firstGeneration, firstInstructions } from '../src/act/first.js';
import { firstMap } from '../src/act/first-layout.js';
import { apply, firstPrompt, checkDraft } from '../src/act/remake.js';
import { workFile, parseWork } from '../platform/src/works.js';

await R.init();
function arena(foes = []) {
  return makeScene(R, { name: 'range', spawn: [0, 0, 0],
    pieces: [{ kind: 'box', at: [0, -1, 0], size: [80, 1, 80] }, ...foes] }, { combat: true });
}
function combo(sc, move, opts = {}) {
  let prev;
  const blows = [];
  run(sc, 1.42, t => {
    const a = sc.cb.hero.act;
    if (a?.kind === 'swing' && a !== prev) { prev = a; blows.push(a); a.start = [...sc.ch.feet]; }
    if (a?.kind === 'swing') a.end = [...sc.ch.feet];
    return { view: 'shoulder', move, camYaw: 0, centerYaw: t < 0.35 ? 0 : t < 0.69 ? 0.78 : -0.62,
      attack: [0.05, 0.4, 0.75].some(start => t >= start && t < start + 0.05), ...opts };
  });
  return blows;
}
const near = (a, b, e = 0.02) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < e;
test('grounded cuts plant the feet, go where the stick points, and with the stick let go follow the view', () => {
  const view = [0, 0.78, -0.62];
  for (let i = 0; i < 8; i++) {
    const sc = arena(), way = i * Math.PI / 4, swings = combo(sc, [Math.sin(way), Math.cos(way)]);
    assert.deepEqual(swings.map(a => a.step), [0, 1, 2]);
    // The stick is the world's here. Close to the middle of the view it means the middle of the view.
    swings.forEach((a, k) => assert.ok(near(a.yaw, Math.abs(Math.atan2(Math.sin(way - view[k]), Math.cos(way - view[k]))) > 25 * Math.PI / 180 ? way : view[k]), `${i} ${k} ${a.yaw}`));
    assert.ok(swings.every(a => a.planted && !a.strafe));
    // Only the ticks before the button press can move the hero: not one of the blows does.
    assert.ok(swings.every(a => Math.hypot(a.end[0] - a.start[0], a.end[2] - a.start[2]) < 0.001));
  }
  assert.deepEqual(combo(arena(), [0, 0]).map(a => a.yaw), view);
});
test('each blow of a string goes its own way: turned until it is struck, a foe near the stick\'s line is met, the way is kept when the stick is let go', () => {
  const sc = arena(), H = sc.cb.hero, ways = [[1, 0], [0, -1], [-1, 0], [0, 1]], got = [];
  run(sc, 2.4, () => { const a = H.act; if (a?.kind === 'swing' && a !== got.at(-1)) got.push(a);
    return { view: 'shoulder', camYaw: 0, centerYaw: 0, attack: !a || a.kind === 'swing' && a.t > a.spec.windup + a.spec.active && a === got.at(-1) && Math.floor(sc.cb.time * 60) % 2 === 0, move: ways[Math.min(3, got.length - (a && a.t < a.spec.windup + a.spec.active ? 1 : 0))] }; });
  [Math.PI / 2, Math.PI, -Math.PI / 2, 0].forEach((y, i) => assert.ok(near(got[i].yaw, y), `${i} ${got[i].yaw}`));
  // changed its mind while the blow is still drawn back
  const late = arena(); let blow; run(late, 0.6, t => { blow = late.cb.hero.act?.kind === 'swing' ? late.cb.hero.act : blow; return { view: 'shoulder', camYaw: 0, centerYaw: 0, attack: t < 0.05, move: t < 0.1 ? [1, 0] : t < 0.25 ? [0, -1] : [-1, 0] }; });
  assert.ok(near(blow.yaw, Math.PI), String(blow.yaw));
  // a foe behind, off the line: the stick back is enough
  const back = arena([{ kind: 'foe', type: 'dummy', at: [0.8, 0, -1.5], yaw: 0, id: 'back' }]);
  const hit = run(back, 0.8, t => ({ view: 'shoulder', camYaw: 0, centerYaw: 0, move: [0, -0.5], attack: t > 0.03 && t < 0.08 })).flatMap(s => s.events).filter(e => e.type === 'hit' && e.to === 'back');
  assert.equal(hit.length, 1);
  const kept = arena(), seen = []; run(kept, 1.3, t => { const a = kept.cb.hero.act; if (a?.kind === 'swing' && a !== seen.at(-1)) seen.push(a); return { view: 'shoulder', camYaw: 0, centerYaw: 0, move: t < 0.3 ? [-1, 0] : [0, 0], attack: [0.05, 0.5].some(s => t >= s && t < s + 0.05) }; });
  assert.equal(seen.length, 2); assert.ok(near(seen[1].yaw, -Math.PI / 2), String(seen[1].yaw));
});
test('explicit locks, charged attacks and original movement-directed melee retain their own controls', () => {
  const locked = arena([{ kind: 'foe', type: 'dummy', at: [1.3, 0, 2], yaw: 0, id: 'side' }]);
  const first = combo(locked, [0, 0], { lock: true, centerYaw: -1 })[0];
  assert.equal(first.target.id, 'side');
  assert.ok(first.yaw > 0);
  const free = combo(arena(), [1, 0], { view: null });
  assert.equal(free[0].yaw, Math.PI / 2);
  const heavy = combo(arena(), [0, -1], { attack: true });
  assert.equal(heavy.length, 1);
  const sc = arena();
  let release;
  run(sc, 1.55, t => {
    if (sc.cb.hero.act?.heavy) release = sc.cb.hero.act;
    return { view: 'shoulder', move: [-1, 0], camYaw: t < 0.58 ? 0 : 0.41, attack: t < 0.8 };
  });
  assert.ok(near(release.yaw, -Math.PI / 2), 'where the stick points');
});
test('sampled ribbon follows the actual transformed grip and tip, including weapon swaps and occlusion', () => {
  const root = new T.Group(), inHand = new T.Group();
  root.add(inHand); root.position.set(2, 3, 4); root.rotation.y = 0.63;
  inHand.position.set(2, 1, -1); inHand.scale.setScalar(1.5);
  const rig = { root, inHand, edge: bladeEnds(LOOKS.blade.parts) }, swing = { kind: 'swing', spec: {} };
  const sample = bladeTrack(false);
  assert.deepEqual(sample(rig, swing, 'windup', 0.016).samples[0].tip, inHand.localToWorld(new T.Vector3(0, 1.02, 0)).toArray());
  for (let i = 0; i < 25; i++) {
    inHand.rotation.z += 0.07;
    const { samples, speed } = sample(rig, swing, 'active', 0.016);
    assert.ok(samples.length <= 14 && speed > 0);
    assert.deepEqual(samples.at(-1).root, inHand.localToWorld(new T.Vector3(...rig.edge[0])).toArray());
    assert.deepEqual(samples.at(-1).tip, inHand.localToWorld(new T.Vector3(...rig.edge[1])).toArray());
  }
  rig.edge = bladeEnds(LOOKS.spear.parts);
  const pole = sample(rig, swing, 'active', 0.016);
  assert.equal(pole.samples.length, 1);
  assert.ok(Math.abs(rig.edge[1][1] - 2.2) < 1e-6);
  inHand.visible = false;
  assert.equal(sample(rig, swing, 'active', 0.016), null);
  inHand.visible = true;
  assert.equal(sample(rig, { ...swing, spec: { shot: true } }, 'active', 0.016), null);
  assert.deepEqual(contactPoint({ root: [0,1,0], tip: [0,1,1] }, [0,0,1.7], 0.3, 2, [0,0,0]), [0,1,1.4]);
});

test('first drafts, a sequence of independent edits and file round trips keep the same choices', async () => {
  for (const { data, text } of [FIRST_STARTERS[0], FIRST_STARTERS[1], FIRST_STARTERS[3]]) {
    const parts = { worldStyle: 'valley', facing: 'movement', feedback: 'on', journal: 'gallery', petLook: 'valley' };
    const result = await firstGeneration(R, text, { answer: async () => structuredClone({ ...data, parts }) });
    assert.ifError(result.why);
    let { game } = result;
    const initial = structuredClone(game);
    for (const row of DIRECTION) {
      assert.ok(firstInstructions().includes(row.id));
      assert.ok(firstPrompt(FIRST_LEVEL, game, '只关演出').includes(row.id));
    }
    for (const [id, v] of [['worldStyle', 'plain'], ['feedback', 'off'], ['journal', 'list'], ['facing', 'camera'], ['worldStyle', 'valley']]) {
      const edited = apply(FIRST_LEVEL, game, [{ op: 'part', id, v }]);
      assert.ifError(edited.why);
      assert.deepEqual(edited.game.camp.pieces, initial.camp.pieces);
      assert.deepEqual(edited.game.camp.pets, initial.camp.pets);
      assert.deepEqual(edited.game.camp.line, initial.camp.line);
      assert.equal(edited.game.camp.parts.petLook, 'valley');
      assert.deepEqual(checkDraft(R, FIRST_LEVEL, edited.game), []);
      const file = workFile({ base: FIRST_LEVEL, name: data.title }, edited.game, 'test');
      assert.ifError(file.why);
      game = parseWork(file.body).game;
      assert.deepEqual(directionOf(game.camp), directionOf(edited.game.camp));
    }
    assert.deepEqual(directionOf(game.camp), { style: 'valley', cues: false, combat: false, camera: true, gallery: false, companion: 'valley' });
    assert.deepEqual(result.game, initial);
    assert.ok(apply(FIRST_LEVEL, game, [{ op: 'part', id: 'feedback', v: 'bad' }]).why);
  }
});
test('existing palettes, locked companion looks and first person survive local changes', () => {
  const legacy = { presentation: { style: 'snow', companion: 'meadow', cues: true }, parts: { view: 'first', feedback: 'off' } };
  assert.deepEqual(directionOf(legacy), { style: 'snow', companion: 'meadow', cues: false, combat: false, camera: false, gallery: true });
  assert.throws(() => firstMap({ ...FIRST_STARTERS[0].data, parts: { journal: 'bad' } }), /journal/);
  assert.throws(() => firstMap({ ...FIRST_STARTERS[0].data, parts: { menuHTML: 'free' } }), /menuHTML/);
});

test('fresh games receive presentation defaults, old drafts reproduce exactly, explicit choices win', async () => {
  const { text, data } = FIRST_STARTERS[1];
  const answer = () => structuredClone(data);
  const fresh = await firstGeneration(R, text, { answer });
  const replay = await firstGeneration(R, text, { answer, presentationDefaults: null });
  const explicit = await firstGeneration(R, text, { answer: () => ({ ...answer(), parts: { worldStyle: 'plain', feedback: 'off' } }) });
  for (const r of [fresh, replay, explicit]) assert.ifError(r.why);
  assert.deepEqual(fresh.game.camp.parts, { worldStyle: 'valley', feedback: 'on' });
  assert.deepEqual(explicit.game.camp.parts, { worldStyle: 'plain', feedback: 'off' });
  assert.equal(Object.hasOwn(replay.game.camp, 'parts'), false);
  for (const r of [fresh, explicit]) {
    const { parts, ...rest } = r.game.camp;
    assert.deepEqual(rest, replay.game.camp);
  }
});

test('ordinary maps inherit combat independently of the drawing, full scenes and explicit opt-outs', () => {
  const check = (spec, flags, preview) => {
    const { cues, combat } = directionOf(spec, preview);
    assert.deepEqual([combat, cues], flags);
  };
  const basic = [true, false], full = [true, true], off = [false, false];
  check({}, basic);
  check({ parts: { view: 'first', worldStyle: 'plain' } }, basic);
  check({ presentation: { style: 'valley' }, parts: { artStyle: 'cel', feedback: 'original' } }, basic);
  check({ presentation: { cues: true } }, full);
  check({ presentation: { cues: false } }, off);
  check({ parts: { feedback: 'off' }, presentation: { cues: true } }, off);
  check({ parts: { feedback: 'on' }, presentation: { cues: false } }, full);
  check({ parts: { feedback: 'combat' }, presentation: { cues: true } }, basic);
  check({}, off, 'off');
  check({}, full, 'on');
  check({ parts: { feedback: 'off' } }, basic, 'combat');
});

test('an author can keep impact alone through generation, a change of style, export and reopening', async () => {
  const { text, data } = FIRST_STARTERS[1];
  const fresh = await firstGeneration(R, text, {
    answer: () => structuredClone({ ...data, parts: { feedback: 'combat', worldStyle: 'plain' } }),
  });
  assert.ifError(fresh.why);
  assert.equal(fresh.game.camp.parts.feedback, 'combat');
  const edited = apply(FIRST_LEVEL, fresh.game, [{ op: 'part', id: 'worldStyle', v: 'valley' }]);
  assert.ifError(edited.why);
  const file = workFile({ base: FIRST_LEVEL, name: data.title }, edited.game, 'test');
  assert.ifError(file.why);
  const { game } = parseWork(file.body);
  const choice = directionOf(game.camp);
  assert.equal(choice.style, 'valley');
  assert.ok(choice.combat && !choice.cues);
  const quiet = apply(FIRST_LEVEL, game, [{ op: 'part', id: 'feedback', v: 'off' }]);
  assert.ifError(quiet.why);
  assert.equal(directionOf(quiet.game.camp).combat, false);
  assert.deepEqual(quiet.game.camp.pieces, game.camp.pieces);
});

test('default combat follows the visible weapon and actual target without activating scene-only feedback', () => {
  for (const reduced of [false, true]) {
    const ch = { anim: { speed: 5, dist: 3 }, feet: [0,0,0], grounded: true, mode: 'ground', yaw: 0 };
    const target = { id: 'enemy', ch: { feet: [0,0,2], T: { height: 1.8, radius: 0.35 } } };
    const cb = { hero: {}, foes: [target], events: [] };
    // These would need the rest of their modules if the whole scene were enabled.
    const mods = ['pets', 'waves', 'line'].map(id => ({ id }));
    const view = { scene: new T.Scene(), presentation: {}, impactBody(id) {
      assert.equal(id, target.id);
      return { feet: [0, 0, 2.1], radius: 1.08, height: 2.16 };
    } };
    const fx = createPerformance({ ch, cb, mods }, { view, reduced, combatOnly: true, audit: true });
    const rig = { root: new T.Group(), inHand: new T.Group(), edge: [[0,0,0], [0,0,1]] };
    rig.root.add(rig.inHand);
    const camera = new T.PerspectiveCamera();
    function frame(events = []) {
      cb.events = events;
      fx.buildings(); fx.step();
      fx.draw(1/60, camera, rig, true, null, false);
      for (const mesh of view.scene.children) if (mesh.visible) mesh.onAfterRender();
    }
    const hit = { type: 'hit', at: target.ch.feet, dmg: 2, by: 'hero', to: target.id };
    frame([{ ...hit, type: 'block' }, { ...hit, type: 'dodge' }, { ...hit, dmg: 0 }, { ...hit, by: 'tower' }]);
    assert.deepEqual(fx.trace.events, []);
    assert.equal(view.scene.children.length, 0);
    cb.hero.act = { kind: 'swing', spec: {} };
    ch.anim.fight = { phase: 'windup' };
    frame();
    rig.inHand.rotation.y = 0.35;
    ch.anim.fight.phase = 'active';
    frame();
    assert.deepEqual(fx.trace.rendered.map(r => r.fx), ['arc']);
    assert.equal(fx.trace.rendered[0].bladeSamples, 2);
    frame([hit]);
    frame();
    assert.equal(view.scene.children.length, 1);
    assert.deepEqual(fx.trace.rendered.map(r => [r.fx, r.target]), [['arc', null], ['sparks', 'enemy']]);
    assert.equal(camera.rotation.x === 0, reduced);
    assert.equal(rig.root.rotation.z, 0);
    // In first person the body is hidden. A real hit must still reach the screen.
    rig.root.visible = false;
    cb.hero.act = { kind: 'swing', spec: {} };
    frame([hit]);
    assert.deepEqual(fx.trace.rendered.map(r => r.fx), ['arc', 'sparks', 'sparks']);
    const [, y, z] = fx.trace.rendered.at(-1).contact;
    assert.ok(Math.abs(y - 2.16 * .54) < 1e-6 && Math.abs(z - 1.02) < 1e-6);
  }
});
