// Sound as play and a guard's mind (样板关 SQ.2, docs/22 §13; P5–P8): every move makes a sound that
// carries so far (crouch-walking hardly, a sprint far, the hook not at all), a wall muffles it, and a
// guard that hears turns its head ("?"), walks over to look, searches a while, says it was nothing and goes
// back to its post. All played for real in the physics, at night, with guards on watch.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { SENSE, bodyLoud, landLoud, strength, lineFor, senseOf } from '../src/act/sense.js';

await R.init();
const LEVEL = (pieces) => ({ name: 'yard', spawn: [0, 0, 0], killY: -20, pieces: [{ kind: 'box', at: [0, -1, 0], size: [80, 1, 80] }, ...pieces] });
const guard = (id, at, yaw, more = {}) => ({ kind: 'foe', id, type: 'skirmisher', at, yaw, watch: true, ...more });
const go = (x, z, more = {}) => (t, ch) => { const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz); return d < 0.3 ? more : { move: [dx / d, dz / d], ...more }; };
const night = (pieces, at, yaw = 0) => makeScene(R, LEVEL(pieces), { combat: true, phase: 'night', at, yaw });
const foe = (sc, id) => sc.cb.foes.find((f) => f.id === id);
const evs = (tr, type, by) => tr.flatMap((s) => [...(s.events || []), ...(s.mods || [])]).filter((e) => e.type === type && (!by || e.by === by));
const minds = (tr, by) => evs(tr, 'mind', by).map((e) => e.mind);
const off = (f) => Math.hypot(f.ch.feet[0] - f.home[0], f.ch.feet[2] - f.home[2]);

test('how loud: a crouch-walk hardly carries, a walk a little, a run far, a sprint farther; the hook and a jump make none, a long fall lands loud', () => {
  const body = (o) => bodyLoud({ vel: [0, 0, 0], mode: 'ground', crouch: false, ...o });
  const crouch = body({ vel: [1.8, 0, 0], crouch: true });
  const walk = body({ vel: [2.2, 0, 0] }); const runL = body({ vel: [5.5, 0, 0] }); const sprint = body({ vel: [8, 0, 0] });
  assert.ok(crouch < 1 && crouch < walk && walk < runL && runL < sprint, `${crouch} < ${walk} < ${runL} < ${sprint}`);
  assert.equal(body({ vel: [15, 0, 0], mode: 'pull' }), 0, 'the hook pulls in silence');
  assert.equal(body({ vel: [6, 3, 0], mode: 'air' }), 0);
  assert.equal(body({}), 0, 'standing still');
  assert.ok(landLoud(4) > landLoud(0.5) && landLoud(40) === SENSE.loud.landMax);
  assert.ok(strength(3, 7) > strength(5, 7) && strength(8, 7) === 0, 'louder close by, nothing past its reach');
  assert.ok(strength(3, 7, 1, true) < strength(3, 7), 'a wall muffles');
  assert.ok(strength(9, 7, 1.6) > 0, 'a dog\'s ears hear farther');
  assert.match(lineFor({ name: '游击' }, 'check', () => 0), /谁在那儿/);
  assert.match(lineFor({ bark: true }, 'spotted', () => 0), /汪/);
  assert.equal(senseOf({ sense: { loud: { run: 9 } } }).loud.run, 9, 'a level can make its sounds carry differently');
});

test('crouch-walking right past behind a guard, a stride from it: it hears nothing and keeps looking ahead', () => {
  const sc = night([guard('g', [0, 0, 10], 0)], [-6, 0, 8.6], 90);
  const tr = run(sc, 7, go(6, 8.6, { crouch: true }));
  assert.ok(sc.ch.feet[0] > 4, 'got past');
  assert.equal(evs(tr, 'suspect', 'g').length, 0, 'not even unsure');
  assert.ok(Math.abs(foe(sc, 'g').ch.yaw) < 0.1, 'still looking ahead');
});

test('running the same way is heard: it says so, walks over, searches, says it was nothing and goes back to its post', () => {
  const sc = night([guard('g', [0, 0, 10], 0)], [-6, 0, 7], 90);
  const tr = [];
  for (let i = 0; i < 150 && !minds(tr, 'g').includes('check'); i++) tr.push(...run(sc, 1 / 60, go(9, 7)));
  const g = foe(sc, 'g');
  assert.ok(evs(tr, 'suspect', 'g').length, 'it heard');
  assert.deepEqual(minds(tr, 'g').slice(0, 2), ['look', 'check'], 'it turned its head, then went to look');
  assert.ok(evs(tr, 'mind', 'g').every((e) => typeof e.text === 'string'));
  assert.ok(evs(tr, 'mind', 'g').some((e) => e.text), 'it says something');
  // the hero is gone round a corner (away, out of its sight); the guard comes to where it heard it
  sc.ch.teleport([30, 0, -30], 0);
  const tr2 = run(sc, 25, () => ({ crouch: true }));
  const all = [...minds(tr, 'g'), ...minds(tr2, 'g')];
  assert.ok(all.includes('search'), `it searched (${all})`);
  const back = evs(tr2, 'mind', 'g').find((e) => e.mind === 'back');
  assert.ok(back?.text, 'and said it was nothing');
  assert.equal(g.aware, false);
  assert.equal(g.mind, 'calm');
  assert.ok(off(g) < 1, `back at its post (${off(g).toFixed(1)} m off)`);
  assert.ok(Math.abs(g.ch.yaw) < 0.3, 'looking ahead again');
});

test('while it walks over it really goes to the spot: farther from its post than it was', () => {
  const sc = night([guard('g', [0, 0, 10], 0)], [-6, 0, 6.5], 90);
  for (let i = 0; i < 150 && foe(sc, 'g').mind !== 'check'; i++) run(sc, 1 / 60, go(9, 6.5, { sprint: true }));
  sc.ch.teleport([30, 0, -30], 0);
  let most = 0;
  for (let i = 0; i < 40; i++) { run(sc, 0.25); most = Math.max(most, off(foe(sc, 'g'))); }
  assert.ok(most > 1.5, `it walked over (${most.toFixed(1)} m)`);
});

test('the grappling hook pulls the hero past a guard\'s back in silence; the same line sprinted is heard', () => {
  const pulled = night([guard('g', [0, 0, 10], 0)], [-7, 0, 7.5], 90);
  pulled.ch.pullTo([7, 0, 7.5], { speed: 15 });
  const tr = run(pulled, 1.4);
  assert.ok(pulled.ch.feet[0] > 4, `pulled across (${pulled.ch.feet[0].toFixed(1)})`);
  assert.equal(evs(tr, 'suspect', 'g').length, 0, 'not heard');
  const ran = night([guard('g', [0, 0, 10], 0)], [-7, 0, 7.5], 90);
  const tr2 = run(ran, 2, go(7, 7.5, { sprint: true }));
  assert.ok(evs(tr2, 'suspect', 'g').length, 'heard');
});

test('a wall muffles: running 4.5 m behind a guard is heard in the open, not with a wall between', () => {
  const runBy = (extra) => {
    const sc = night([guard('g', [0, 0, 10], 0), ...extra], [-6, 0, 5.5], 90);
    return evs(run(sc, 2.4, go(6, 5.5)), 'suspect', 'g').length > 0;
  };
  assert.equal(runBy([]), true, 'heard in the open');
  assert.equal(runBy([{ kind: 'box', at: [0, 0, 7.5], size: [14, 3, 0.4] }]), false, 'not through the wall');
});

test('a hard landing behind it is heard: a drop off a roof brings it to look; the same few steps on the ground do not', () => {
  const roof = { kind: 'box', at: [0, 0, 4], size: [3, 4, 3] };
  const sc = night([guard('g', [0, 0, 10], 0), roof], [0, 4.1, 4], 0);
  run(sc, 0.3, () => ({ crouch: true }));
  const tr = run(sc, 2.5, go(0, 6.5, { crouch: true }));
  assert.ok(evs(tr, 'suspect', 'g').length, 'the landing was heard');
  const flat = night([guard('g', [0, 0, 10], 0)], [0, 0, 4], 0);
  assert.equal(evs(run(flat, 2.5, go(0, 6.5, { crouch: true })), 'suspect', 'g').length, 0);
});

test('opening a chest near a guard is heard: it comes to look; one far off is not', () => {
  const open = (dist) => {
    const sc = night([guard('g', [0, 0, 10 + dist], 0), { kind: 'chest', id: 'c', at: [0, 0, 1.6], yaw: 180, drops: [{ gold: 3 }] }], [0, 0, 0], 0);
    const tr = [...run(sc, 1 / 60, () => ({ talk: true })), ...run(sc, 2)];
    assert.ok(evs(tr, 'chest').length, 'it opened');
    return minds(tr, 'g');
  };
  assert.ok(open(-5.5).includes('look'), 'near: it heard the lid');
  assert.deepEqual(open(10), [], 'far: nothing');
});

test('after a search it is edgy for a while: it hears farther than it did', () => {
  const sc = night([guard('g', [0, 0, 10], 0)], [-6, 0, 7], 90);
  for (let i = 0; i < 150 && foe(sc, 'g').mind !== 'check'; i++) run(sc, 1 / 60, go(9, 7));
  sc.ch.teleport([30, 0, -30], 0);
  for (let i = 0; i < 60 && foe(sc, 'g').mind !== 'back'; i++) run(sc, 0.5, () => ({ crouch: true }));
  assert.equal(foe(sc, 'g').mind, 'back');
  assert.ok(foe(sc, 'g').edgyT > 0, 'edgy');
});

test('a sound alone never makes it sure: it has to see the hero for the red "!"', () => {
  const sc = night([guard('g', [0, 0, 10], 0)], [0, 0, 8], 0);
  for (let i = 0; i < 20; i++) sc.cb.noise([0, 0, 8.5], 12);
  assert.equal(foe(sc, 'g').aware, false);
  assert.ok(foe(sc, 'g').sus < 1);
  const m = sc.cb.minds();
  assert.equal(m.length, 1);
  assert.ok(m[0].at[1] > 1.5, 'over its head');
});
