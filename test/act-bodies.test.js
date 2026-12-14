// The body list (src/act/bodies.js, plan SC.6) and the four-legged whitebox (src/act/quad.js): the list is
// whole and names only clips the pack has; what is missing is written down; a new species is one more
// entry and nothing else; the dog's collider is the one it always had; and the four legs walk, run, sniff,
// bark, pounce and lie down from the state the fight already gives, easing from one to the next.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BODIES, QUAD_STATES, bodyOf, colliderOf, checkBodies, wantsOf } from '../src/act/bodies.js';
import { createQuad } from '../src/act/quad.js';
import { FOES, foeKind } from '../src/act/combat.js';

const clips = Object.keys(JSON.parse(fs.readFileSync(new URL('../src/act/anim/ual.json', import.meta.url), 'utf8')).clips);
const DT = 1 / 60;
const run = (q, anim, secs) => { for (let t = 0; t < secs; t += DT) q.update(anim, DT); return q.state(); };

test('the body list is whole: every frame has every state, every clip is in the pack', () => {
  assert.deepEqual(checkBodies(BODIES, clips), []);
  assert.equal(bodyOf({}).frame, 'biped');
  assert.equal(bodyOf(FOES.dog).frame, 'quad');
  assert.throws(() => bodyOf({ body: 'whale' }), /unknown body/);
});

test('what is missing is in the data: the man now sits, talks and carries with real clips (12-14), nobody has a model yet', () => {
  const w = wantsOf();
  for (const s of ['sit', 'talk', 'carry']) {
    assert.ok(!w.some((x) => x.body === 'man' && x.state === s), `man ${s}: no longer a stand-in`);
    assert.ok(clips.includes(BODIES.man.states[s]), `man ${s}: ${BODIES.man.states[s]} is in the pack`);
  }
  assert.ok(w.some((x) => x.body === 'dog' && x.state === null));
  // and the check holds a table to it
  const broken = { ...BODIES, man: { ...BODIES.man, states: { ...BODIES.man.states, sit: { standin: 'Idle_Loop' }, swim: 'Swim_Backstroke', idle: 'proc' } } };
  const bad = checkBodies(broken, clips).join('\n');
  assert.match(bad, /sit 是替身，要写缺什么/);
  assert.match(bad, /Swim_Backstroke 不在动作包里/);
  assert.match(bad, /idle 写了程序动作/);
});

test('a new species is one entry in the list: a cat, with no new code', () => {
  const list = { ...BODIES, cat: { name: '猫', frame: 'quad', model: null, size: { shoulder: 0.25, length: 0.45, width: 0.14 }, collider: { radius: 0.12, height: 0.4, crouch: 0.25 }, states: Object.fromEntries(QUAD_STATES.map((s) => [s, 'proc'])) } };
  assert.deepEqual(checkBodies(list, clips), []);
  const kind = { name: '野猫', body: 'cat', scale: 1.2 };
  const c = colliderOf(kind, list);
  assert.ok(Math.abs(c.radius - 0.144) < 1e-9 && Math.abs(c.height - 0.48) < 1e-9 && Math.abs(c.crouchHeight - 0.3) < 1e-9);
  const q = createQuad(bodyOf(kind, list), { scale: kind.scale });
  assert.equal(run(q, { speed: 1 }, 1), 'walk');
  const paw = q.joint('lf');
  assert.ok(paw.y > -0.05 && paw.y < 0.2, `a cat's paw is near the ground, at ${paw.y.toFixed(2)}`);
});

test("the dog's collider is the one it always had; a dog-born critter is dog-sized", () => {
  const c = colliderOf(FOES.dog);
  assert.ok(Math.abs(c.radius - 0.18) < 1e-9 && Math.abs(c.height - 1.08) < 1e-9 && Math.abs(c.crouchHeight - 0.66) < 1e-9);
  const sprite = foeKind('sprite', { foeKinds: { sprite: { base: 'dog', name: '海精灵', scale: 1 } } });
  assert.equal(bodyOf(sprite).frame, 'quad');
  assert.deepEqual(colliderOf(sprite), c);
  assert.equal(bodyOf(FOES.brute).frame, 'biped');
});

test('four legs: walk, run, sniff, alert, bark, pounce, hurt, lie down, knocked down, gone', () => {
  const q = createQuad(BODIES.dog);
  assert.equal(run(q, {}, 0.5), 'idle');
  assert.equal(run(q, { speed: 1.5 }, 0.5), 'walk');
  assert.equal(run(q, { speed: 6 }, 0.5), 'run');
  assert.equal(run(q, { mind: 'search' }, 0.5), 'sniff');
  assert.equal(run(q, { fight: { pose: 'ready' } }, 0.5), 'alert');
  assert.equal(run(q, { fight: { pose: 'ready' }, barkT: 0.2 }, 0.3), 'bark');
  assert.equal(run(q, { fight: { pose: 'swing', phase: 'windup', u: 0.5 } }, 0.2), 'pounce');
  assert.equal(run(q, { fight: { pose: 'hurt', u: 0.3 } }, 0.1), 'hurt');
  assert.equal(run(q, { fight: { pose: 'down', u: 1 }, asleep: true }, 1), 'lie');
  assert.ok(q.joint('head').y < 0.4, `lying down, the head is low (${q.joint('head').y.toFixed(2)})`);
  assert.equal(run(q, { fight: { pose: 'down', u: 1 } }, 1), 'down');
  run(q, { fight: { pose: 'gone' } }, 0.1);
  assert.equal(q.root.visible, false);
});

test('the gait: in a walk the two hind legs are half a step apart; changes of state ease, they do not pop', () => {
  const q = createQuad(BODIES.dog); const L = q.rig.legs;
  let opposite = 0; let n = 0;
  for (let t = 0; t < 2; t += DT) {
    q.update({ speed: 1.5 }, DT);
    if (t > 0.5) { n++; if (Math.sign(L.lh.hip.rotation.x) !== Math.sign(L.rh.hip.rotation.x) || Math.abs(L.lh.hip.rotation.x) < 0.05) opposite++; }
  }
  assert.ok(opposite / n > 0.9, `hind legs out of step ${opposite}/${n}`);
  // from standing to lying: one frame moves the hips only part of the way
  const q2 = createQuad(BODIES.dog);
  run(q2, {}, 0.5);
  const y0 = q2.rig.root.children[0].children[0].position.y;
  q2.update({ fight: { pose: 'down', u: 1 }, asleep: true }, DT);
  const y1 = q2.rig.root.children[0].children[0].position.y;
  run(q2, { fight: { pose: 'down', u: 1 }, asleep: true }, 2);
  const y2 = q2.rig.root.children[0].children[0].position.y;
  assert.ok(y2 < y0 - 0.2, 'it lies down');
  assert.ok((y0 - y1) < (y0 - y2) * 0.2, `the first frame went ${((y0 - y1) / (y0 - y2) * 100).toFixed(0)}% of the way`);
});

test('the townsfolk poses play their clips (12-14): sitting lowers the hips, talking, at work, carrying; no bone astray', async () => {
  const { createFigure } = await import('../src/act/figure.js');
  const { loadLibrary } = await import('../src/act/clips.js');
  const lib = loadLibrary(JSON.parse(fs.readFileSync(new URL('../src/act/anim/ual.json', import.meta.url), 'utf8')));
  const hips = (pose, speed = 0) => {
    const fig = createFigure(lib, { weapon: null });
    for (let t = 0; t < 1.2; t += 1 / 60) fig.update({ pose, speed, t, acc: 0, turn: 0, armed: false }, 1 / 60, null);
    for (const b of ['Head', 'hand_l', 'hand_r', 'foot_l', 'foot_r']) { const p = fig.joint(b); assert.ok(Number.isFinite(p.x + p.y + p.z) && p.length() < 4, `${pose}: ${b}`); }
    return fig.joint('pelvis').y;
  };
  const stand = hips('idle');
  assert.ok(hips('sit') < stand - 0.3, 'sitting: the hips go down');
  assert.ok(hips('work') < stand - 0.2, 'at work: kneeling');
  for (const p of ['talk', 'sitTalk']) hips(p);
  hips('carry', 1.3);
});
