// The animated figure (src/act/figure.js on the clips of src/act/anim/ual.json):
// the clips decode to what was recorded, every blow names a clip or a swing of
// its class's own and strikes in its active window (a made swing: the weapon's
// tip at its fastest there; a two-handed one held in both fists all the way),
// the weapons are plain bars, every move of the move bench plays without falling apart,
// the feet stand on flat ground and on slopes, a blow from behind throws the
// body forward, and the blade is in the hand or on the back as it should be.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { loadLibrary, sample, newPose } from '../src/act/clips.js';
import { createFigure, blowRates, blowTimes, BLOW_CLIPS, isClip } from '../src/act/figure.js';
import { swingName, swingAt, SWINGS } from '../src/act/swings.js';
import { BARS } from '../src/act/rig.js';
import { WEAPONS, OFFHANDS, FOES } from '../src/act/combat.js';
import { MOVES } from '../src/act/moves.js';

const lib = loadLibrary(JSON.parse(fs.readFileSync(new URL('../src/act/anim/ual.json', import.meta.url), 'utf8')));
const DT = 1 / 60;
const flat = () => ({ y: 0, n: [0, 1, 0] });

test('clips: they decode to what was recorded (how far the root travels, unit rotations)', () => {
  const near = (name, want) => assert.ok(Math.abs(lib.clips[name].travel - want) < 0.05, `${name} travels ${lib.clips[name].travel}, recorded ${want}`);
  near('Jog_Fwd_Loop', 5.0); near('Roll', 4.99); near('Sword_Dash', 3.69); near('Sword_Regular_A', 0.82); near('Hit_Knockback', -3.0);
  const p = newPose(lib.B);
  for (const c of Object.values(lib.clips)) {
    sample(c, c.dur / 2, p);
    for (let i = 0; i < lib.B; i++) {
      const l = Math.hypot(p.q[i * 4], p.q[i * 4 + 1], p.q[i * 4 + 2], p.q[i * 4 + 3]);
      assert.ok(Math.abs(l - 1) < 1e-3, `${c.name}: bone ${i} is not a unit rotation`);
    }
  }
});

// every weapon's blows, the shield charge, the foes'
const blows = [
  ...Object.values(WEAPONS).flatMap((W) => [
    ...W.combo.map((s, i) => [`${W.name} 第 ${i + 1} 击`, s, 'hero']), [`${W.name} 重击`, W.heavy, 'hero'], [`${W.name} 冲刺攻击`, W.dash, 'hero'], [`${W.name} 跳劈`, W.air, 'hero'],
  ]),
  ['盾冲', OFFHANDS.shield.dash, 'hero'],
  ...FOES.brute.attacks.map((s) => ['莽汉', s, 'foe']), ...FOES.skirmisher.attacks.map((s) => ['游击', s, 'foe']),
];

const clipBlows = blows.filter(([, s]) => isClip(s.anim));
const madeBlows = blows.filter(([, s]) => !isClip(s.anim));

test('blows: each names a clip or a swing of its own that is there; a clip is played near the speed it was recorded at (a foe\'s long warning may hold the raised blade)', () => {
  assert.ok(madeBlows.length >= 12, 'the sword and the hammer swing their own way');
  for (const [name, s] of madeBlows) for (const p of [0, 1, 1.5, 2, 3]) assert.ok(swingAt(s.anim, p), `${name}: no swing ${s.anim}`);
  for (const [name, s, who] of clipBlows) {
    assert.ok(lib.clips[s.anim]?.strike, `${name}: clip ${s.anim} has no strike`);
    const r = blowRates(lib, s);
    if (who === 'hero') assert.ok(r.windup >= 0.75 && r.windup <= 1.6, `${name}: windup played at ${r.windup.toFixed(2)}×`);
    else assert.ok(r.windup <= 1.6, `${name}: windup played at ${r.windup.toFixed(2)}×`);
    assert.ok(r.active >= 0.5 && r.active <= 1.6, `${name}: active played at ${r.active.toFixed(2)}×`);
  }
});

test('blows: the clip\'s strike (the hand at its fastest) falls in the blow\'s active window, in the game\'s own timing', () => {
  for (const [name, s] of clipBlows) {
    // (the shield charge strikes with the whole body: no hand to time)
    if (BLOW_CLIPS[s.anim].body) continue;
    const fig = createFigure(lib, { weapon: 'blade' });
    const T = blowTimes(lib, s.anim, s.animFrom);
    const hand = `hand_${lib.clips[s.anim].strike.hand || 'r'}`;
    // the striking hand's speed over the blow, as the figure plays it
    let prev = null; let best = 0; let at = 0;
    const total = s.windup + s.active + s.recover;
    for (let t = 0; t < total; t += DT) {
      const W = s.windup; const A = s.active;
      const [phase, u] = t < W ? ['windup', t / W] : t < W + A ? ['active', (t - W) / A] : ['recover', (t - W - A) / s.recover];
      const anim = { pose: 'idle', speed: 0, t, acc: 0, turn: 0, armed: true, fight: { pose: 'swing', phase, u, step: 0, anim: s.anim, animFrom: s.animFrom, w: [W, A, s.recover] } };
      fig.update(anim, DT, { pos: [0, 0, 0], yaw: 0, ground: flat });
      const h = fig.joint(hand);
      if (prev && t > 0.05) { const v = h.distanceTo(prev) / DT; if (v > best) { best = v; at = t; } }
      prev = h;
    }
    assert.ok(at >= s.windup - 0.06 && at <= s.windup + s.active + 0.06, `${name}: the hand is fastest at ${at.toFixed(2)} s, the blow is active ${s.windup.toFixed(2)}–${(s.windup + s.active).toFixed(2)} s (clip strike ${T.t1 + 0.05} s)`);
  }
});

/** A made blow played from its start (a heavy one let go from the charge): the weapon's tip (figure space), the left fist's distance off the bar, each frame. */
function playMade(s, cls, heavy = false) {
  const fig = createFigure(lib, { weapon: cls });
  const out = []; const total = s.windup + s.active + s.recover;
  for (let t = 0; t < total; t += DT) {
    const [phase, u] = t < s.windup ? ['windup', t / s.windup] : t < s.windup + s.active ? ['active', (t - s.windup) / s.active] : ['recover', (t - s.windup - s.active) / s.recover];
    fig.update({ pose: s.air ? 'fall' : 'idle', speed: 0, t, acc: 0, turn: 0, armed: true, gear: { main: cls, off: 'none' }, fight: { pose: heavy ? 'heavy' : 'swing', phase, u, step: 0, air: !!s.air, anim: s.anim, w: [s.windup, s.active, s.recover] } }, DT, { pos: [0, 0, 0], yaw: 0, ground: flat });
    const m = fig.rig.models[cls].hand; m.updateWorldMatrix(true, false);
    const tip = new THREE.Vector3(0, BARS[cls].span[1], 0).applyMatrix4(m.matrixWorld);
    const g0 = new THREE.Vector3().applyMatrix4(m.matrixWorld); const ax = new THREE.Vector3(0, 1, 0).applyMatrix4(m.matrixWorld).sub(g0);
    const rel = fig.joint('hand_l').sub(g0); const off = rel.addScaledVector(ax, -rel.dot(ax)).length();
    out.push({ t, tip, off, visible: m.visible });
  }
  return out;
}

test('made swings: the weapon\'s tip is fastest inside the active window, at a speed a swing could have', () => {
  for (const [name, s] of madeBlows) {
    const cls = swingName(s.anim)[0];
    const fr = playMade(s, cls, name.endsWith('重击'));
    let best = 0; let at = 0;
    for (let i = 3; i < fr.length; i++) { const v = fr[i].tip.distanceTo(fr[i - 1].tip) / DT; if (v > best) { best = v; at = fr[i].t; } }
    assert.ok(fr.every((f) => f.visible && Number.isFinite(f.tip.x + f.tip.y + f.tip.z)), `${name}: the weapon is shown and where it should be`);
    assert.ok(at >= s.windup - 0.04 && at <= s.windup + s.active + 0.04, `${name}: the tip is fastest at ${at.toFixed(2)} s, the blow is active ${s.windup.toFixed(2)}–${(s.windup + s.active).toFixed(2)} s`);
    assert.ok(best > 8 && best < 70, `${name}: the tip moves at ${best.toFixed(1)} m/s at its fastest`);
  }
});

test('made swings: a two-handed weapon is held in both fists through every blow; the heavy one stays down after it', () => {
  for (const [name, s] of madeBlows.filter(([, b]) => SWINGS[swingName(b.anim)[0]].hands === 2)) {
    const fr = playMade(s, swingName(s.anim)[0], name.endsWith('重击'));
    const worst = Math.max(...fr.map((f) => f.off));
    // (the wrist is a hand's length from the bar it grips)
    assert.ok(worst < 0.16, `${name}: the left fist comes ${worst.toFixed(3)} m off the haft`);
  }
  // the sledgehammer's first blow ends with its head on the ground well ahead, and stays there a while
  const hm = WEAPONS.hammer.combo[0]; const fr = playMade(hm, 'hammer');
  const after = fr.filter((f) => f.t > hm.windup + hm.active + 0.2 * hm.recover && f.t < hm.windup + hm.active + 0.55 * hm.recover);
  assert.ok(after.every((f) => f.tip.y < 0.25 && f.tip.z > 0.9), `the head stays down ahead: ${after.map((f) => `${f.tip.y.toFixed(2)}/${f.tip.z.toFixed(2)}`).join(' ')}`);
});

test('weapons are whitebox: each class is one plain bar, the two-handed one longer and thicker', () => {
  const fig = createFigure(lib, { all: true });
  for (const cls of Object.keys(BARS)) {
    let meshes = 0; fig.rig.models[cls].hand.traverse((o) => { if (o.isMesh) meshes++; });
    assert.equal(meshes, 1, `${cls}: ${meshes} pieces`);
  }
  const len = (c) => BARS[c].span[1] - BARS[c].span[0];
  assert.ok(len('hammer') > len('sword') + 0.4 && BARS.hammer.w > BARS.sword.w);
});

test('move bench: every move plays through without a bone going astray', () => {
  for (const m of MOVES) {
    const fig = createFigure(lib, { weapon: m.look === 'archer' ? 'bow' : 'blade' });
    for (let t = 0; t < m.dur; t += DT) {
      fig.update(m.at(t), DT, { pos: [0, 0, 0], yaw: 0, ground: flat });
      for (const b of ['Head', 'hand_l', 'hand_r', 'foot_l', 'foot_r']) {
        const p = fig.joint(b);
        assert.ok(Number.isFinite(p.x + p.y + p.z), `${m.name}: ${b} is not a number at ${t.toFixed(2)} s`);
        assert.ok(p.length() < 4, `${m.name}: ${b} is ${p.length().toFixed(2)} m from the feet at ${t.toFixed(2)} s`);
      }
    }
  }
});

// the lowest point of either foot box, measured square to the ground y = z·tan(a)
function lowestFoot(fig, a) {
  const tan = Math.tan(a); let low = Infinity;
  fig.root.updateMatrixWorld(true);
  fig.root.traverse((o) => {
    if (!o.isMesh || !/^(foot|ball)_/.test(o.parent?.name)) return;
    o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox;
    for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
      const v = new THREE.Vector3(x, y, z).applyMatrix4(o.matrixWorld); low = Math.min(low, (v.y - v.z * tan) * Math.cos(a));
    }
  });
  return low;
}

test('feet: on flat ground and on a 30° slope, up and down, the lower foot stands on it', () => {
  for (const [pose, speed, deg] of [['idle', 0, 0], ['run', 5.5, 0], ['idle', 0, 30], ['walk', 1.7, 30], ['idle', 0, -30], ['walk', 2.2, -30]]) {
    const fig = createFigure(lib, {}); const a = deg * Math.PI / 180; const tan = Math.tan(a);
    // the controller's body rests on its uphill rim, its middle radius·tan(slope) above the slope
    const pos = [0, 0.3 * Math.abs(tan), 0];
    fig.root.position.set(...pos);
    const ground = (x, z) => ({ y: z * tan, n: [0, Math.cos(a), -Math.sin(a)] });
    const anim = { pose, speed, t: 0, acc: 0, turn: 0, slopeAlong: a, armed: false, fight: null };
    let sum = 0; let cnt = 0; let min = Infinity;
    for (let i = 0; i < 240; i++) {
      anim.t += DT;
      fig.update(anim, DT, { pos, yaw: 0, ground });
      if (i >= 120) { const l = lowestFoot(fig, a); sum += l; cnt++; min = Math.min(min, l); }
    }
    const mean = sum / cnt;
    // (walking up or down a slope the toes may brush it as the foot rolls off them)
    assert.ok(min > (deg && pose !== 'idle' ? -0.07 : -0.03), `${pose} on ${deg}°: a foot goes ${(-min).toFixed(3)} m into the ground`);
    // running both feet leave the ground between steps: each step comes down onto it
    if (pose === 'run') assert.ok(min < 0.03, `${pose} on ${deg}°: the feet never come down closer than ${min.toFixed(3)} m`);
    else assert.ok(Math.abs(mean) < (pose === 'idle' ? 0.04 : 0.08), `${pose} on ${deg}°: the lower foot is ${mean.toFixed(3)} m off the ground on average`);
  }
});

test('hits: from in front the body is thrown back, from behind forward, from the left to the right', () => {
  const headAfter = (dir) => {
    const fig = createFigure(lib, { weapon: 'blade' });
    let head = null;
    for (let t = 0; t < 0.6; t += DT) {
      const f = t >= 0.3 ? { pose: 'hurt', u: Math.min(1, (t - 0.3) / 0.32), dir } : { pose: 'ready' };
      fig.update({ pose: 'idle', speed: 0, t, acc: 0, turn: 0, armed: true, fight: f }, DT, { pos: [0, 0, 0], yaw: 0, ground: flat });
      if (t >= 0.3 && t < 0.3 + DT) head = null;
      if (Math.abs(t - 0.42) < DT / 2) head = fig.joint('Head');
    }
    return head;
  };
  const still = (() => { const fig = createFigure(lib, { weapon: 'blade' }); for (let t = 0; t < 0.42; t += DT) fig.update({ pose: 'idle', speed: 0, t, acc: 0, turn: 0, armed: true, fight: { pose: 'ready' } }, DT, { pos: [0, 0, 0], yaw: 0, ground: flat }); return fig.joint('Head'); })();
  const front = headAfter(0); const back = headAfter(Math.PI); const left = headAfter(Math.PI / 2);
  assert.ok(front.z < still.z - 0.03, `from the front the head should go back: ${front.z.toFixed(3)} vs ${still.z.toFixed(3)}`);
  assert.ok(back.z > still.z + 0.05, `from behind the head should go forward: ${back.z.toFixed(3)} vs ${still.z.toFixed(3)}`);
  assert.ok(left.x < still.x - 0.05, `from the left the head should go right (-x): ${left.x.toFixed(3)} vs ${still.x.toFixed(3)}`);
});

test('the blade: in the hand drawn, on the back sheathed, still on the back while the hand reaches for it', () => {
  const fig = createFigure(lib, { weapon: 'blade' });
  const env = { pos: [0, 0, 0], yaw: 0, ground: flat };
  fig.update({ pose: 'idle', speed: 0, t: 0, armed: false, fight: null }, DT, env);
  assert.equal(fig.rig.onBack.visible, true); assert.equal(fig.rig.inHand.visible, false);
  fig.update({ pose: 'idle', speed: 0, t: 0, armed: true, fight: { pose: 'swing', phase: 'windup', u: 0.1, drawing: 0.2, anim: 'Sword_Regular_A', w: [0.24, 0.1, 0.26] } }, DT, env);
  assert.equal(fig.rig.onBack.visible, true, 'reaching back: still on the back');
  fig.update({ pose: 'idle', speed: 0, t: 0, armed: true, fight: { pose: 'ready' } }, DT, env);
  assert.equal(fig.rig.inHand.visible, true); assert.equal(fig.rig.onBack.visible, false);
});

test('the guard raises the blade: the right hand comes up to the chest', () => {
  const fig = createFigure(lib, { weapon: 'blade' });
  for (let t = 0; t < 0.5; t += DT) fig.update({ pose: 'idle', speed: 0, t, armed: true, fight: { pose: 'guard', t } }, DT, { pos: [0, 0, 0], yaw: 0, ground: flat });
  assert.ok(fig.joint('hand_r').y > 1.1, `the hand is at ${fig.joint('hand_r').y.toFixed(2)} m`);
});
