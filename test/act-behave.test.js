// Way-finding and behaviour (plan SB.3, nav.js, behave.js; docs/28 §3). Held on made-up fields, not any game's:
// the map goes round a wall, up a ramp onto a platform and round a thing put down (and straight again once it is
// taken away); a foe chasing the hero walks round a wall to it; what a foe does is a few states written as data
// (a coward fights, runs when hurt, goes home and heals; a pet follows; a soldier goes where it is told and back;
// a wanderer keeps near its place); a crowd keeps apart; the model can give a kind a behaviour, and a wrong one is
// said; the part's stage plays in three games.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { buildLevel } from '../src/act/level.js';
import { createPhysics } from '../src/act/physics.js';
import { navs } from '../src/act/nav.js';
import { MOVE } from '../src/act/controller.js';
import { BEHAVES, BEHAVE, checkBehave, behaveContext, PART } from '../src/act/behave.js';
import { stageOf } from '../src/act/stage.js';
import { gameOf, apply, check, firstPrompt } from '../src/act/remake.js';
import { resolveLevel } from '../src/act/dungeon.js';

await R.init();
const load = async (n) => JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${n}.json`, import.meta.url), 'utf8'));
const levelsOf = async (g) => Promise.all([g.camp, ...Object.values(g.dungeons).filter(Boolean)].map((x) => resolveLevel(x, load)));
const floor = { kind: 'box', id: 'floor', at: [0, -1, 0], size: [90, 1, 90] }; // its top at 0 (a box stands on its at)
const field = (pieces, more = {}) => ({ name: 'field', spawn: [0, 0, 0], killY: -20, pieces: [floor, ...pieces], ...more });
const scene = (spec, at = [0, 0, 0]) => makeScene(R, spec, { combat: true, at, yaw: 0 });
const foe = (sc, id) => sc.cb.foes.find((f) => f.id === id);
const evs = (tr) => tr.flatMap((s) => s.events || []);
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const len = (pts) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[2] - pts[i][2]), 0);
const body = { radius: MOVE.radius, height: MOVE.height, stepUp: MOVE.stepUp, maxSlope: MOVE.maxSlope };

test('the map: round a wall, up the ramp onto a platform, round a thing put down and straight once it is gone', () => {
  const spec = field([
    { kind: 'box', at: [0, 0, 5], size: [10, 1, 0.6] }, // a wall too high to step
    { kind: 'box', at: [15, 0, 0], size: [4, 1.2, 4] }, // a platform, with its ramp behind it
    { kind: 'ramp', at: [15, 0, -4], size: [2, 1.2, 4] },
  ]);
  const phys = createPhysics(R, buildLevel(spec));
  const hub = navs(phys); const nav = hub.for(body);
  assert.equal(hub.for(body), nav, 'one map for one size of body');
  assert.equal(nav.straight([0, 0, 0], [0, 0, 10]), false);
  const round = nav.path([0, 0, 0], [0, 0, 10]);
  assert.ok(round.reached && len(round.points) > 11, `round an end of the wall: ${len(round.points).toFixed(1)} m`);
  const up = nav.path([10, 0, 0], [15, 1.2, 0]);
  assert.ok(up.reached);
  for (const p of up.points.filter((q) => q[1] > 0.25 && q[1] < 1.0)) assert.ok(p[2] < -1.9 && Math.abs(p[0] - 15) < 1.2, `up the ramp, not the side: ${p}`);
  // put down, the way goes round it; taken away, straight again
  assert.equal(nav.straight([-20, 0, -10], [-20, 0, 10]), true);
  hub.block('barrel', [-20, 0, 0], 1.5);
  assert.equal(nav.straight([-20, 0, -10], [-20, 0, 10]), false);
  const flight = hub.for(body, { overBodies: true });
  assert.equal(flight.straight([-20, 0, -10], [-20, 0, 10]), true, 'pass over a placed defence');
  assert.equal(flight.straight([0, 0, 0], [0, 0, 10]), false, 'the solid scenery stays on the flight map');
  const by = nav.path([-20, 0, -10], [-20, 0, 10]);
  assert.ok(by.reached && Math.min(...by.points.map((p) => flat(p, [-20, 0, 0]))) > 1.5 + MOVE.radius - 0.1, 'it keeps out of the thing');
  hub.unblock('barrel');
  assert.equal(nav.straight([-20, 0, -10], [-20, 0, 10]), true);
  assert.equal(hub.version, 2);
});

test('a foe after the hero walks round a wall to it (it used to walk into the wall), and round a thing put down', () => {
  const spec = field([{ kind: 'box', at: [0, 0, 4], size: [12, 1.6, 0.6] }, { kind: 'foe', id: 'b', type: 'brute', at: [0, 0, 8], yaw: 180, watch: false }]);
  const sc = scene(spec);
  foe(sc, 'b').aware = true;
  const tr = run(sc, 12);
  assert.ok(evs(tr).some((e) => e.type === 'hit' && e.to === 'hero'), 'round the wall, it reaches the hero and hits');
  // a thing put down in its way (nav.js block): it goes round, never through
  const sc2 = scene(field([{ kind: 'foe', id: 'b', type: 'brute', at: [0, 0, 14], yaw: 180, watch: false }]));
  sc2.cb.nav.block('cart', [0, 0, 7], 2);
  foe(sc2, 'b').aware = true;
  let nearest = 99;
  run(sc2, 8, () => { nearest = Math.min(nearest, flat(foe(sc2, 'b').ch.feet, [0, 0, 7])); return {}; });
  assert.ok(nearest > 2, `it kept out of the cart (${nearest.toFixed(2)} m)`);
  assert.ok(flat(foe(sc2, 'b').ch.feet, [0, 0, 0]) < 4, 'and got to the hero');
});

test('a behaviour is states written as data: the presets are right, a wrong one is named', () => {
  for (const [id, b] of Object.entries(BEHAVES)) assert.deepEqual(checkBehave(b, id), [], id);
  assert.deepEqual(checkBehave('coward'), []);
  assert.match(checkBehave('sleepy')[0], /没有“sleepy”/);
  const bad = checkBehave({ start: 'a', states: { a: { do: 'dance', on: { 'near:x': 'b', seen: 'zz', 'hungry': 'a' } } } });
  assert.match(bad.join(' '), /dance/);
  const bad2 = checkBehave({ start: 'a', states: { a: { do: 'still', on: { 'near:x': 'zz', hungry: 'a', 'calm:3': 'a' } } } });
  assert.match(bad2.join(' '), /zz/); assert.match(bad2.join(' '), /hungry/); assert.match(bad2.join(' '), /near.*数/); assert.match(bad2.join(' '), /calm.*不带数/);
  assert.throws(() => buildLevel(field([{ kind: 'foe', type: 'brute', at: [0, 0, 5], behave: 'sleepy' }])), /行为/);
  assert.throws(() => buildLevel(field([], { foeKinds: { mob: { base: 'brute', behave: { start: 'x', states: {} } } } })), /行为/);
  assert.match(behaveContext(), /coward/);
});

test('with none written, a foe does what it always did; a coward runs when hurt, goes home and heals', () => {
  // what it always was: one that can be caught runs from the hero
  const sc0 = scene(field([{ kind: 'foe', id: 'pup', type: 'pup', at: [0, 0, 3] }], { foeKinds: { pup: { base: 'dog', critter: true, flee: 6, speed: 3, notice: 0 } } }));
  const tr0 = run(sc0, 3);
  assert.ok(evs(tr0).some((e) => e.type === 'state' && e.by === 'pup' && e.to === 'flee'), 'near, it ran');
  assert.ok(flat(foe(sc0, 'pup').ch.feet, [0, 0, 0]) > 5.5, 'the creature ran off');
  assert.equal(foe(sc0, 'pup').bstate, 'idle', 'far enough, it stopped');
  // a coward: the same skirmisher, behave coward
  const sc = scene(field([{ kind: 'foe', id: 'c', type: 'skirmisher', at: [0, 0, 6], yaw: 180, behave: 'coward', watch: false }]));
  const c = foe(sc, 'c');
  const tr = run(sc, 3);
  assert.equal(c.bstate, 'fight');
  assert.ok(evs(tr).some((e) => e.type === 'state' && e.by === 'c' && e.to === 'fight'));
  sc.cb.strike('c', { dmg: c.hpMax * 0.7 }, sc.cb.hero.ch.feet, 'hero');
  run(sc, 0.6);
  assert.equal(c.bstate, 'flee', 'hurt, it runs');
  const at0 = flat(c.ch.feet, sc.cb.hero.ch.feet);
  run(sc, 3);
  assert.ok(flat(c.ch.feet, sc.cb.hero.ch.feet) > at0 + 4, 'away from the hero');
  // the hero walks off the other way: far from it, it goes home and heals there
  run(sc, 12, () => ({ move: [0, -1] }));
  assert.equal(c.hp, c.hpMax, 'healed at home');
});

test('a pet follows the hero; a soldier goes where it is told and back to the hero; a wanderer keeps near its place', () => {
  const spec = field([
    { kind: 'foe', id: 'pet', type: 'skirmisher', at: [2, 0, 2], behave: 'pet', watch: false },
    { kind: 'foe', id: 'sol', type: 'skirmisher', at: [-2, 0, 2], behave: 'soldier', watch: false },
    { kind: 'foe', id: 'w', type: 'skirmisher', at: [20, 0, 20], behave: 'wanderer', watch: false },
  ]);
  const sc = scene(spec);
  sc.cb.order(['sol'], [-15, 0, 10]);
  const wAt = []; const hits = [];
  const tr = run(sc, 10, () => { wAt.push([...foe(sc, 'w').ch.feet]); return { move: [0, 1] }; }); // the hero walks off along z
  hits.push(...evs(tr).filter((e) => e.type === 'hit' && e.to === 'hero'));
  const hero = sc.cb.hero.ch.feet;
  assert.ok(hero[2] > 15, 'the hero walked off');
  assert.ok(flat(foe(sc, 'pet').ch.feet, hero) < BEHAVE.followFar + 1.5, `the pet kept up (${flat(foe(sc, 'pet').ch.feet, hero).toFixed(1)} m)`);
  assert.equal(hits.length, 0, 'neither of them fights');
  assert.equal(foe(sc, 'sol').bstate, 'obey');
  assert.ok(flat(foe(sc, 'sol').ch.feet, [-15, 0, 10]) < 1.2, 'the soldier went where it was told and stays');
  sc.cb.order(['sol'], null);
  run(sc, 8);
  assert.equal(foe(sc, 'sol').bstate, 'follow');
  assert.ok(flat(foe(sc, 'sol').ch.feet, sc.cb.hero.ch.feet) < BEHAVE.followFar + 1.5, 'no order: back with the hero');
  const moved = wAt.reduce((s, p, i) => s + (i ? flat(p, wAt[i - 1]) : 0), 0);
  assert.ok(moved > 2, `the wanderer went about (${moved.toFixed(1)} m)`);
  assert.ok(wAt.every((p) => flat(p, [20, 0, 20]) < BEHAVE.roam + 1.5), 'near its place');
});

test('a crowd keeps apart: ten following the hero stand spread round it, not pressed into one', () => {
  const pieces = Array.from({ length: 10 }, (_, i) => ({ kind: 'foe', id: `p${i}`, type: 'skirmisher', at: [-4 + (i % 5) * 2, 0, 14 + Math.floor(i / 5) * 2], behave: 'pet', watch: false }));
  const touching = (sc) => {
    const fs = sc.cb.foes; let n = 0;
    for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++) if (flat(fs[i].ch.feet, fs[j].ch.feet) < fs[i].ch.T.radius + fs[j].ch.T.radius + 0.15) n++;
    return n;
  };
  const sc = scene(field(pieces));
  run(sc, 8);
  const spread = touching(sc);
  const was = BEHAVE.crowd; BEHAVE.crowd = 0; // keeping no room between them: they press into each other
  try {
    const sc2 = scene(field(pieces)); run(sc2, 8);
    const pressed = touching(sc2);
    assert.ok(spread < pressed, `apart: ${spread} pairs touching, ${pressed} with no keeping apart`);
  } finally { BEHAVE.crowd = was; }
  assert.ok(spread <= 3, `${spread} pairs touching`);
});

test('the model gives a kind a behaviour (by name or written out), and a wrong one is refused with why', async () => {
  const ranch = await gameOf('ranch', load);
  assert.match(firstPrompt('ranch', ranch, '让狼胆小一点'), /coward（胆小的打手）/);
  const ok = apply('ranch', ranch, [{ op: 'kind', id: 'wolf', behave: 'coward' }]);
  assert.ok(!ok.why, ok.why);
  assert.equal(ok.game.camp.foeKinds.wolf.behave, 'coward');
  assert.match(ok.said.join(' '), /胆小的打手/);
  assert.deepEqual(check(R, 'ranch', ok.game), [], 'the game still checks (and is solved)');
  const own = apply('ranch', ranch, [{ op: 'kind', id: 'wolf', behave: { start: 'a', states: { a: { do: 'wander', on: { 'near:3': 'b' } }, b: { do: 'fight', on: { 'far:12': 'a' } } } } }]);
  assert.ok(!own.why, own.why);
  const no = apply('ranch', ranch, [{ op: 'kind', id: 'wolf', behave: { start: 'a', states: { a: { do: 'dance' } } } }]);
  assert.match(no.why, /dance/);
});

test('its stage, in three games: the foes that walk, the behaviours not used yet, live, and over each what it does', async () => {
  assert.ok(PART.in({ pieces: [{ kind: 'foe', type: 'brute', at: [0, 0, 0] }] }));
  for (const name of ['ranch', 'snowpost', 'harbor']) {
    const levels = await levelsOf(await gameOf(name, load));
    const st = stageOf('behave', levels);
    assert.ok(!st.none, `${name}: ${st.none}`);
    assert.equal(st.kind, 'watch');
    assert.ok(st.exhibits.some((e) => e.name === '胆小的打手'), `${name}: ${st.exhibits.map((e) => e.name)}`);
    const sc = makeScene(R, st.spec, { combat: true, at: st.spec.spawn, yaw: 0 });
    const tr = run(sc, 6, () => ({ move: [0, 1] }));
    const states = evs(tr).filter((e) => e.type === 'state');
    assert.ok(states.length > 0, `${name}: something changed what it does`);
    const over = sc.cb.minds(300);
    assert.equal(over.length, sc.cb.foes.filter((f) => !f.gone && f.act?.kind !== 'down' && !f.dormant).length, `${name}: a word over every one`);
    assert.ok(over.every((m) => m.say), `${name}: over each, what it does now (${over.map((m) => m.say)})`);
    // far apart: the hero walking up to the first is seen by that one alone
    const xs = st.exhibits.map((e) => e.center); const gaps = xs.slice(1).map((c, i) => Math.hypot(c[0] - xs[i][0], c[2] - xs[i][2]));
    assert.ok(Math.min(...gaps) > 20, `${name}: ${Math.min(...gaps).toFixed(1)} m between`);
  }
});

test('a shut door is in the way to every map; opened, the way goes through it', () => {
  const spec = field([
    { kind: 'box', at: [-8, 0, 6], size: [12, 3, 0.6] }, { kind: 'box', at: [8, 0, 6], size: [12, 3, 0.6] }, // a wall with a gap
    { kind: 'door', id: 'd', at: [0, 2.5, 6], size: [4, 5, 0.4], by: ['sw'] }, // the door in the gap
    { kind: 'switch', id: 'sw', at: [3, 1, 0] },
    { kind: 'foe', id: 'b', type: 'brute', at: [0, 0, 12], yaw: 180, watch: false },
  ]);
  const sc = scene(spec);
  const nav = sc.cb.nav.for(body);
  assert.equal(nav.path([0, 0, 0], [0, 0, 12]).reached && len(nav.path([0, 0, 0], [0, 0, 12]).points) > 20, true, 'shut: round the end of the wall');
  sc.mx.byId.get('sw').on = true; // (a blow turns it on: mechs.js)
  run(sc, 1.5);
  assert.ok(sc.mx.byId.get('d').isOpen, 'the door opened');
  const p = nav.path([0, 0, 0], [0, 0, 12]);
  assert.ok(p.reached && len(p.points) < 12.5, `open: through the door (${len(p.points).toFixed(1)} m)`);
});
