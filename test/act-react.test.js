// Properties and reactions (plan SB.1, react.js; docs/28 §4.1). Held on a made-up field, not any game's: a bomb thrown
// from the bag dazes the creature by it (it stuns) and a dazed creature is caught (mods/catch.js) — nothing is written
// for bombs and creatures; the same blast breaks a wall only a blast breaks, calls the guard who hears it, hurts what
// lives within its reach, and leaves the boss on its feet (no stuns) unless its kind adds the property. A game's own
// rule (level.react) works like the table's; a wrong one is said at build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { buildLevel } from '../src/act/level.js';
import { REACTIONS, reactionWords, reactContext, checkReactions, propsOfFoe } from '../src/act/react.js';
import { checkEffects } from '../src/act/rules.js';

await R.init();
const KINDS = {
  pup: { base: 'dog', name: '团子', critter: true, hp: 2, speed: 2, flee: 0.5, notice: 0 },
  chief: { base: 'brute', name: '头目', boss: true, hp: 30 },
};
const ITEMS = [{ id: 'powder', name: '炸药', kind: 'consumable', stack: 5, use: [{ blast: true }] }, { id: 'pup-caught', name: '团子', kind: 'material', stack: 9 }];
function field({ react, kinds = KINDS } = {}) {
  return {
    name: 'field', spawn: [0, 0, 0], items: ITEMS, foeKinds: kinds, react,
    start: { bag: [{ item: 'powder', n: 2 }] },
    pieces: [
      { kind: 'box', id: 'floor', at: [0, -0.5, 0], size: [80, 1, 80] },
      { kind: 'foe', id: 'pup', type: 'pup', at: [0, 0, 3.6], catch: 'pup-caught' },
      { kind: 'foe', id: 'chief', type: 'chief', at: [1.6, 0, 4.2], watch: false },
      { kind: 'foe', id: 'guard', type: 'skirmisher', at: [-18, 0, 4], watch: true },
      { kind: 'breakable', id: 'wall', at: [0, 1, 5.5], size: [3, 2, 0.4], bomb: true, name: '石墙' },
    ],
  };
}
const scene = (spec) => makeScene(R, spec, { combat: true, at: [0, 0, 0], yaw: 0 });
const foe = (sc, id) => sc.cb.foes.find((f) => f.id === id);
const said = (tr, type) => tr.flatMap((s) => s.mods || []).filter((e) => e.type === type);

test('the table says itself: every rule as 任何……都会……, and the model reads it', () => {
  const words = reactionWords();
  assert.equal(words.length, REACTIONS.length);
  assert.ok(words.includes('任何会晕的东西碰到爆炸，都会晕倒'), words.join(' / '));
  assert.ok(words.includes('任何扑火的东西碰到火（远远地），都会被引过去'));
  const ctx = reactContext({ react: [{ on: 'fire', has: 'living', does: 'hurt' }] });
  assert.match(ctx, /任何活着的东西碰到火，都会受伤/);
  assert.match(ctx, /level\.react/);
});

test('a wrong rule or property is said, and a level with one does not build', () => {
  assert.deepEqual(checkReactions([{ on: 'blast', has: 'stuns', does: 'daze' }]), []);
  const bad = checkReactions([{ on: 'boom', has: 'soft', does: 'melt' }], { x: { name: '某怪', props: ['glows'] } }).join('；');
  assert.match(bad, /没有叫 boom 的刺激/); assert.match(bad, /没有叫 soft 的性质/); assert.match(bad, /没有叫 melt 的反应/); assert.match(bad, /某怪：没有叫 glows 的性质/);
  assert.throws(() => buildLevel(field({ react: [{ on: 'blast', has: 'stuns', does: 'explode' }] })), /性质和反应：/);
  assert.deepEqual(checkEffects([{ blast: true }, { blast: { r: 4, daze: 6 } }]), []);
  assert.match(checkEffects([{ blast: { size: 4 } }]).join(), /blast\.size/);
});

test('properties are read off what a kind already says', () => {
  const sc = scene(field());
  assert.deepEqual([...propsOfFoe(foe(sc, 'pup'))].sort(), ['catchable', 'living', 'sleeps', 'stuns']);
  assert.ok(!propsOfFoe(foe(sc, 'chief')).has('stuns'), 'a boss does not stun');
  assert.ok(propsOfFoe(foe(sc, 'guard')).has('ears'));
});

test('a bomb thrown from the bag: the creature by it is dazed and caught; the wall breaks; the guard comes; the boss stands', () => {
  const sc = scene(field());
  const chiefHp = foe(sc, 'chief').hp;
  assert.equal(sc.world.bag.use('powder'), true, 'thrown');
  assert.equal(sc.world.bag.count('powder'), 1);
  const tr = run(sc, 3);
  const boom = said(tr, 'blast')[0];
  assert.ok(boom, 'it went off');
  assert.ok(boom.done.daze.includes('pup'), `the creature dazed (${JSON.stringify(boom.done)})`);
  assert.ok(!boom.done.daze.includes('chief'), 'the boss does not stun');
  assert.ok(foe(sc, 'chief').hp < chiefHp, 'but it is hurt');
  assert.deepEqual(boom.done.break, ['wall']);
  assert.ok(sc.mx.list.find((m) => m.id === 'wall').broken, 'the wall is gone');
  assert.ok(boom.done.come >= 1, 'the guard heard it');
  assert.ok(!boom.done.hurt.includes('hero'), 'thrown far enough: the blast does not reach the hero'); // (the boss, hurt, may well hit back)
  assert.match(boom.text, /轰！.*炸开了.*被炸晕了.*守卫听见了/);
  assert.ok(foe(sc, 'pup').dazed > 0);
  // walk up to it and catch it (F): the catch module knows nothing of bombs
  const caught = run(sc, 2, (t) => ({ move: [0, 1], talk: t > 1.2 && t < 1.3 }));
  assert.ok(said(caught, 'caught').length === 1, 'caught');
  assert.equal(sc.world.bag.count('pup-caught'), 1);
  assert.ok(foe(sc, 'guard').mind !== 'calm', `the guard is on its way (${foe(sc, 'guard').mind})`);
});

test('too close: the thrower is hurt by its own bomb (never felled by it); a kind can add a property; a game can add a rule', () => {
  const kinds = { ...KINDS, chief: { ...KINDS.chief, props: ['stuns'] } };
  const sc = scene(field({ kinds }));
  const hp0 = sc.cb.hero.hp;
  sc.mods.react.bomb({ at: [0, 0, 1.2] });
  const tr = run(sc, 3);
  const boom = said(tr, 'blast')[0];
  assert.ok(boom.done.hurt.includes('hero'));
  assert.ok(sc.cb.hero.hp < hp0 && sc.cb.hero.hp >= 1);
  const sc2 = scene(field({ kinds }));
  sc2.mods.react.bomb({ at: [0.8, 0, 4] });
  const b2 = said(run(sc2, 3), 'blast')[0];
  assert.ok(b2.done.daze.includes('chief'), 'its kind says it stuns');
  // a game's own rule: fire hurts anything living (the table only burns what fears fire)
  const sc3 = scene(field({ react: [{ on: 'fire', has: 'living', does: 'hurt' }] }));
  sc3.mods.react.source({ id: 'pyre', on: 'fire', at: [0, 0, 0], r: 2, dps: 2 });
  run(sc3, 1.2);
  assert.ok(sc3.cb.hero.hp < hp0, 'the hero by the fire is burnt');
  const sc4 = scene(field());
  sc4.mods.react.source({ id: 'pyre', on: 'fire', at: [0, 0, 0], r: 2, dps: 2 });
  run(sc4, 1.2);
  assert.equal(sc4.cb.hero.hp, hp0, 'without the rule it is not');
});

test('a draught reaches only the guards that drink it, wherever they stand; one that sleeps falls asleep', () => {
  const sc = scene(field());
  const done = sc.mods.react.emit({ on: 'sleep', at: [0, 0, 0], only: ['guard', 'chief'] });
  assert.deepEqual(done.sleep, ['guard'], 'the boss does not sleep');
  assert.ok(foe(sc, 'guard').asleep);
  assert.ok(!foe(sc, 'pup').asleep, 'not one that did not drink');
});

test('on the ranch (not the pirate island): the chat writes properties and rules, the model reads the table, and a bomb by a 团子兽 dazes it for the catching', async () => {
  const fs = await import('node:fs');
  const { gameOf, apply, check, firstPrompt } = await import('../src/act/remake.js');
  const load = async (n) => JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${n}.json`, import.meta.url), 'utf8'));
  const ranch = await gameOf('ranch', load);
  assert.ok(firstPrompt('ranch', ranch, '加点炸药').includes('任何会晕的东西碰到爆炸，都会晕倒'), 'the model reads the table');
  const a = apply('ranch', ranch, [
    { op: 'kind', id: 'wolf', props: ['fearsFire'] },
    { op: 'react', on: 'blast', has: 'catchable', does: 'come', far: true },
  ]);
  assert.ok(!a.why, a.why);
  assert.deepEqual(a.game.camp.foeKinds.wolf.props, ['fearsFire']);
  assert.equal(a.game.camp.foeKinds.wolf.hp, 5, 'the rest of the kind stays');
  assert.equal(a.game.camp.react.length, 1);
  assert.ok(a.said.some((x) => x.includes('怕火')) && a.said.some((x) => x.startsWith('新规则：任何能捉的东西碰到爆炸')), a.said.join(' / '));
  assert.deepEqual(check(R, 'ranch', a.game), []);
  assert.ok(apply('ranch', ranch, [{ op: 'kind', id: 'wolf', props: ['glows'] }]).why.includes('没有这种性质'));
  assert.ok(apply('ranch', ranch, [{ op: 'react', on: 'rain', has: 'living', does: 'hurt' }]).why);
  // in play: the wolf now has the property; a bomb laid by the first 团子兽 dazes it, and it can be caught
  const sc = makeScene(R, a.game.camp, { combat: true, at: [-24, 0, 20], yaw: 0, phase: 'day' });
  assert.ok(propsOfFoe(sc.cb.foes.find((f) => f.type === 'wolf')).has('fearsFire'));
  assert.ok(sc.mods.react.bomb({ at: [-24, 0, 24.6], fuse: 0.3 }));
  run(sc, 0.6);
  const puff = foe(sc, 'puff-1');
  assert.ok(puff.dazed > 0 && puff.hp > 0, `the 团子兽 is dazed, not dead (${puff.dazed}, ${puff.hp})`);
});

test('its stage, in two games (the ranch, the snow post): one of each foe on flat ground, bombs in the bag; one thrown dazes what stuns there', async () => {
  const fs = await import('node:fs');
  const { stageOf } = await import('../src/act/stage.js');
  const { partOf } = await import('../src/act/parts.js');
  const { levelsOf, gameOf } = await import('../src/act/remake.js');
  const load = async (n) => JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${n}.json`, import.meta.url), 'utf8'));
  assert.equal(partOf('react').stage, 'try');
  for (const name of ['ranch', 'snowpost']) {
    const game = await gameOf(name, load);
    const st = stageOf('react', Object.values(levelsOf(name, game)));
    assert.ok(!st.none, `${name}: ${st.none}`);
    assert.ok(st.exhibits.some((e) => e.kind === 'foe'), `${name}: its foes stand there`);
    assert.deepEqual(st.spec.start.bag.find((b) => b.item === 'react-bomb'), { item: 'react-bomb', n: 3 });
    const sc = makeScene(R, st.spec, { combat: true });
    assert.equal(sc.world.bag.count('react-bomb'), 3);
    // the bomb thrown from the bag goes off a few steps ahead
    assert.ok(sc.world.bag.use('react-bomb'), `${name}: the bomb is used from the bag`);
    assert.equal(sc.world.bag.count('react-bomb'), 2);
    assert.ok(run(sc, 3).some((s) => (s.mods || []).some((e) => e.type === 'blast')), `${name}: the thrown one went off`);
    // one laid right by a thing that stuns (a creature runs from the hero; laid, it has no time to)
    const f1 = sc.cb.foes.find((f) => f.hp > 0 && !f.dazed && propsOfFoe(f).has('stuns'));
    assert.ok(f1, `${name}: something there stuns`);
    sc.mods.react.bomb({ at: [...f1.ch.feet], fuse: 0.1 });
    const boom = said(run(sc, 0.4), 'blast')[0];
    assert.ok(boom, `${name}: it went off`);
    assert.ok((boom.done.daze || []).length >= 1, `${name}: ${JSON.stringify(boom.done)}`);
  }
});

test('a property given to a kind holds in the fight too: props shield stops a blow from the front, not from behind; props flies passes over bodies', () => {
  const kinds = { ...KINDS, bearer: { base: 'skirmisher', name: '持盾的', props: ['shield', 'flies'], hp: 10 } };
  const spec = { ...field({ kinds }), pieces: [{ kind: 'box', id: 'floor', at: [0, -0.5, 0], size: [80, 1, 80] }, { kind: 'foe', id: 'b', type: 'bearer', at: [0, 0, 6], yaw: 180, watch: false }] };
  const sc = scene(spec);
  const b = foe(sc, 'b');
  assert.ok(propsOfFoe(b).has('shield') && b.ch.overBodies, 'it flies over bodies');
  const front = [b.ch.feet[0], 0, b.ch.feet[2] - 2]; const back = [b.ch.feet[0], 0, b.ch.feet[2] + 2];
  sc.cb.strike('b', { dmg: 2 }, front, 'hero');
  assert.equal(b.hp, 10, 'the shield takes it from the front');
  sc.cb.strike('b', { dmg: 2 }, back, 'hero');
  assert.ok(b.hp < 10, 'from behind it goes in');
});
