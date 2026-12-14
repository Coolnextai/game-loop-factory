// Character kinds (src/act/kinds.js, 样板关 SQ.10; the user: "敌人的狗怎么是个小人", "要改各种不同的人物模型和
// 动作，我们怎么增加"): every fighter's body comes from its kind in data (a dog long and low, a man upright),
// every role names its states and what plays each (a clip from the library, or a pose made in code and marked
// as a placeholder), the blows keep the timings play uses, and a model from the asset list plays its own clips
// by those states with nothing in play changed. Played for real where it can be.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { FOES } from '../src/act/combat.js';
import { CHARS, SKELETONS, ROLES, bodyOf, kindOfFoe, roleOfFoe, animSpec, stateOf, clipOf, foeRoles } from '../src/act/kinds.js';
import { dogPose, gaitAt, createQuadruped, DOG } from '../src/act/quadruped.js';
import { charAsset, charClip, fitChar, createCharModel } from '../src/act/charmodel.js';

await R.init();
const lib = JSON.parse(fs.readFileSync(new URL('../src/act/anim/ual.json', import.meta.url), 'utf8'));
const clipNames = new Set(Object.keys(lib.clips));
const LEVEL = (pieces, more = {}) => ({ name: 'yard', spawn: [0, 0, 0], killY: -20, pieces: [{ kind: 'box', at: [0, -1, 0], size: [80, 1, 80] }, ...pieces], ...more });

test('each kind has a body and a skeleton with sockets; every foe kind is a known kind and role', () => {
  for (const [k, c] of Object.entries(CHARS)) {
    assert.ok(SKELETONS[c.skeleton], `${k}: skeleton`);
    assert.ok(c.body.radius > 0 && c.body.height > c.body.crouch && c.body.crouch > 0, `${k}: body`);
  }
  for (const s of ['hand_r', 'hand_l', 'back', 'hip']) assert.ok(SKELETONS.humanoid.sockets[s], `humanoid socket ${s}`);
  for (const { type, kind, role } of foeRoles(FOES)) { assert.ok(CHARS[kind], `${type}: kind ${kind}`); assert.ok(ROLES[role], `${type}: role ${role}`); }
  assert.equal(kindOfFoe(FOES.dog), 'dog'); assert.equal(roleOfFoe(FOES.dog), 'dog');
  assert.equal(kindOfFoe(FOES.brute), 'man');
  assert.throws(() => bodyOf('dragon'));
});

test('the body really comes from the kind: the dog is long and low and slips under a bar a man walks into', () => {
  // a beam across the way, its underside 0.7 m off the ground; each body runs at it from 5 m off
  const beam = { kind: 'box', at: [0, 0.7, 5], size: [6, 0.4, 0.4] };
  const go = (kind) => { const sc = makeScene(R, LEVEL([beam]), { at: [0, 0, 0], yaw: 0, tune: bodyOf(kind) }); run(sc, 3, () => ({ move: [0, 1] })); return sc.ch; };
  const dog = go('dog'); const man = go('man');
  assert.ok(Math.abs(dog.T.height - CHARS.dog.body.height) < 1e-9 && Math.abs(dog.T.radius - CHARS.dog.body.radius) < 1e-9, 'it collides as a dog');
  assert.ok(dog.feet[2] > 6, `the dog got under the beam (z ${dog.feet[2].toFixed(2)})`);
  assert.ok(man.feet[2] < 5, `the man was stopped by it (z ${man.feet[2].toFixed(2)})`);
  // and a dog in a fight gets the dog's body
  const fight = makeScene(R, LEVEL([{ kind: 'foe', id: 'd', type: 'dog', at: [0, 0, 9], yaw: 0 }]), { combat: true, at: [20, 0, 20], yaw: 0 });
  assert.ok(Math.abs(fight.cb.foes[0].ch.T.height - CHARS.dog.body.height) < 1e-9);
});

test('every state of every role is a clip in the library or a placeholder that says what it stands for', () => {
  for (const role of Object.keys(ROLES)) {
    const spec = animSpec(role, null, { clips: Object.fromEntries([...clipNames].map((n) => [n, 1])) });
    for (const s of spec.states) {
      if (s.placeholder) assert.ok(s.why, `${role}.${s.state}: a placeholder says what it stands for`);
      else assert.ok(clipNames.has(s.clip), `${role}.${s.state}: ${s.clip} is in the library`);
    }
  }
  assert.ok(animSpec('dog').states.every((s) => s.placeholder), 'every dog state is made in code for now, and says so');
  assert.equal(clipOf('guard', 'patrol').clip, 'Walk_Loop');
  assert.equal(clipOf('guard', 'nonsense'), null);
});

test('the blows keep the timings play uses: the spec reads them from the fighter, not a copy', () => {
  const spec = animSpec('dog', FOES.dog);
  const a = FOES.dog.attacks[0];
  assert.deepEqual([spec.blows[0].windup, spec.blows[0].recover], [a.windup, a.recover]);
  assert.ok(spec.blows.every((b) => b.placeholder), 'a dog bites with a pose made in code');
  const brute = animSpec('guard', FOES.brute);
  assert.equal(brute.blows.length, FOES.brute.attacks.length + (FOES.brute.shot ? 1 : 0) + (FOES.brute.combo?.length || 0) + ['heavy', 'dash', 'air'].filter((k) => FOES.brute[k]).length);
});

test('what a fighter is doing reads as a state of its role', () => {
  const f = (o) => ({ def: FOES.dog, ch: { anim: { speed: o.sp || 0 } }, ...o });
  assert.equal(stateOf(f({})), 'idle');
  assert.equal(stateOf(f({ sp: 2 })), 'patrol');
  assert.equal(stateOf(f({ mind: 'look' })), 'suspicious');
  assert.equal(stateOf(f({ mind: 'check' })), 'sniff');
  assert.equal(stateOf(f({ mind: 'check', sp: 1 })), 'investigate');
  assert.equal(stateOf(f({ aware: true, barkT: 1 })), 'bark');
  assert.equal(stateOf(f({ aware: true, sp: 5 })), 'chase');
  assert.equal(stateOf(f({ act: { kind: 'swing' } })), 'lunge');
  assert.equal(stateOf(f({ asleep: true })), 'rest');
  assert.equal(stateOf(f({ gone: true })), 'down');
  const g = { def: FOES.skirmisher, ch: { anim: { speed: 0 } }, act: { kind: 'swing' } };
  assert.equal(stateOf(g), 'attack');
  for (const st of ['idle', 'patrol', 'suspicious', 'sniff', 'bark', 'chase', 'lunge', 'rest', 'down', 'hit', 'ready']) assert.ok(clipOf('dog', st), `dog.${st} is in its role`);
  assert.ok(clipOf('guard', 'attack') && clipOf('guard', 'asleep'));
});

test('a dog that hears the hero barks, and the bark shows as a state while it lasts', () => {
  const sc = makeScene(R, LEVEL([{ kind: 'foe', id: 'd', type: 'dog', at: [0, 0, 7], yaw: 180 }]), { combat: true, phase: 'night', at: [0, 0, 0], yaw: 0 });
  const d = sc.cb.foes[0];
  let barked = false;
  for (let i = 0; i < 30 && !barked; i++) { run(sc, 0.1, () => ({ move: [0, 1], sprint: true })); if (stateOf(d) === 'bark') barked = true; }
  assert.ok(barked, `it barked (state ${stateOf(d)}, aware ${d.aware})`);
});

test('the dog on four legs: trotting moves the diagonal legs together, sniffing puts the nose down, barking opens the jaw, down lies it on its side', () => {
  assert.equal(gaitAt(1), 'walk'); assert.equal(gaitAt(3), 'trot'); assert.equal(gaitAt(6.2), 'gallop');
  const trot = dogPose('patrol', 3, { phase: 0.1, t: 0 });
  // legs: fore left, fore right, hind left, hind right; a trot pairs fore left with hind right
  assert.ok(Math.abs(trot.legs[0][0] - trot.legs[3][0]) < 1e-9 && Math.abs(trot.legs[1][0] - trot.legs[2][0]) < 1e-9, 'diagonal pairs move together');
  assert.ok(Math.sign(trot.legs[0][0]) !== Math.sign(trot.legs[1][0]), 'and the two pairs swing apart');
  assert.ok(dogPose('sniff', 0, { phase: 0, t: 0.3 }).neck < -0.8, 'nose to the ground');
  assert.ok(dogPose('suspicious', 0, { phase: 0, t: 0 }).neck > 0.6, 'head up when it suspects');
  const opens = [0.03, 0.06, 0.1].map((t) => dogPose('bark', 0, { phase: 0, t }).jaw);
  assert.ok(Math.max(...opens) > 0.4, 'the jaw opens as it barks');
  assert.equal(dogPose('down', 0, { phase: 0, t: 0 }).side, 1);
  const wind = dogPose('lunge', 0, { phase: 0, t: 0 }, { phase: 'windup', u: 1 }); const hit = dogPose('lunge', 0, { phase: 0, t: 0 }, { phase: 'active', u: 0.5 });
  assert.ok(wind.lower > 0.05 && hit.legs[0][0] > 0.5 && hit.jaw > 0.5, 'gathers itself at the back, then throws itself forward jaw open');
  // the figure: four legs, the feet planted (a walking leg swings back and forth as it covers ground)
  const q = createQuadruped(); assert.equal(q.parts.legs.length, 4);
  const swings = [];
  for (let i = 0; i < 40; i++) { q.update({ speed: 3 }, 1 / 30, { state: 'patrol' }); swings.push(q.parts.legs[0].hip.rotation.x); }
  assert.ok(Math.max(...swings) - Math.min(...swings) > 0.5, 'the legs swing as it trots');
  const box = new THREE.Box3().setFromObject(q.root);
  assert.ok(box.max.z - box.min.z > box.max.y - box.min.y, `longer than tall (${(box.max.z - box.min.z).toFixed(2)} x ${(box.max.y - box.min.y).toFixed(2)})`);
  assert.ok(Math.abs(box.min.y) < 0.06, `standing on the ground (${box.min.y.toFixed(3)}), legs ${DOG.thigh + DOG.shin} m`);
});

test('a model from the asset list plays its own clips by the role\'s states; a state it lacks plays its idle, marked', () => {
  const asset = charAsset({ 'char:dog': { model: 'm.gltf', height: 0.6, clips: { idle: 'Stand', patrol: 'Walk' } } }, 'dog');
  assert.equal(charAsset({}, 'dog'), null);
  assert.deepEqual(charClip(asset, 'patrol', ['Stand', 'Walk']), { name: 'Walk', placeholder: false });
  assert.deepEqual(charClip(asset, 'bark', ['Stand', 'Walk']), { name: 'Stand', placeholder: true });
  assert.deepEqual(fitChar({ min: [0, -0.5, 0], max: [0, 1.5, 0] }, 0.6), { scale: 0.3, lift: 0.15 });
  // a hand-made model: one leg node, a Walk clip that swings it
  const scene = new THREE.Group(); const leg = new THREE.Object3D(); leg.name = 'leg'; scene.add(leg);
  const walk = new THREE.AnimationClip('Walk', 1, [new THREE.NumberKeyframeTrack('leg.rotation[x]', [0, 0.5, 1], [-0.5, 0.5, -0.5])]);
  const stand = new THREE.AnimationClip('Stand', 1, [new THREE.NumberKeyframeTrack('leg.rotation[x]', [0, 1], [0, 0])]);
  const m = createCharModel({ scene, animations: [walk, stand] }, asset, { min: [0, 0, 0], max: [0, 2, 0] });
  for (let i = 0; i < 20; i++) m.play('patrol', 0.05);
  assert.equal(m.clip.name, 'Walk'); assert.ok(Math.abs(leg.rotation.x) > 0.1, 'the clip moves the model');
  m.play('bark', 0.05); assert.equal(m.clip.placeholder, true);
  assert.ok(Math.abs(scene.scale.x - 0.3) < 1e-9, 'scaled to the height the list gives');
});

test('the sample dog in the asset list has the clips its line names', () => {
  const man = JSON.parse(fs.readFileSync(new URL('../src/act/assets/manifest.json', import.meta.url), 'utf8'));
  const line = man['char:dog'];
  const g = JSON.parse(fs.readFileSync(new URL(`../src/act/${line.model}`, import.meta.url), 'utf8'));
  const names = g.animations.map((a) => a.name);
  for (const [state, clip] of Object.entries(line.clips)) { assert.ok(clipOf('dog', state), `dog.${state} is a state`); assert.ok(names.includes(clip), `${clip} is in the model`); }
});

test('a guard that suspects leans in with its head cocked, and searching sweeps its head (layers over the clip, eased)', async () => {
  const { createFigure } = await import('../src/act/figure.js');
  const { loadLibrary } = await import('../src/act/clips.js');
  const fig = createFigure(loadLibrary(lib), { weapon: 'blade' });
  const head = () => { fig.rig.root.updateMatrixWorld(true); return fig.rig.root.getObjectByName('Head').getWorldPosition(new THREE.Vector3()); };
  for (let i = 0; i < 30; i++) fig.update({ pose: 'idle', speed: 0 }, 1 / 30, { state: 'idle' });
  const calm = head();
  for (let i = 0; i < 30; i++) fig.update({ pose: 'idle', speed: 0 }, 1 / 30, { state: 'suspicious' });
  const sus = head();
  assert.ok(fig.moodNow().lean > 0.15 && fig.moodNow().tilt > 0.15, 'eased in');
  assert.ok(Math.hypot(sus.x - calm.x, sus.z - calm.z) > 0.04, `the head moved (${Math.hypot(sus.x - calm.x, sus.z - calm.z).toFixed(3)} m)`);
  const xs = [];
  for (let i = 0; i < 90; i++) { fig.update({ pose: 'idle', speed: 0 }, 1 / 30, { state: 'search' }); if (i > 30) xs.push(head().x); }
  assert.ok(Math.max(...xs) - Math.min(...xs) > 0.02, 'the head sweeps side to side');
});
