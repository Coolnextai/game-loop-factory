// The animated whitebox figure: the skeleton of rig.js moved by the clips of
// the animation library, from the same state the box mannequin read (the
// controller's anim, and anim.fight from combat.js).
//
//   on foot      idle, walk, jog and sprint blended by speed, the feet in step
//                (one phase for all four, so speeding up never pops); crouching
//                the same with its own two; a blade drawn and a foe about: the
//                sword stance when standing still
//   in the air   the jump's push, the loop at the top, the landing (a hard one
//                deeper); a vault is the 1 m climb-over
//   water        swimming and treading water
//   fight        each blow plays its clip (an animator's: the UAL's sword and
//                fist blows, KayKit's one- and two-handed ones), warped so the clip's strike lands on
//                the blow's active window (a blow with a hold, or a long warning, holds the
//                raised weapon at the top, shaking on a long one); after the blow the clip's own recovery runs on
//                until the figure moves; the charge holds the raised blade; the
//                guard is the block clip on the upper body over the legs' steps;
//                a hit from in front plays the flinch, from the side or behind
//                the body is thrown away from the blow; stagger and parried are
//                the off-balance clip, down is the knock-back, then lying
//   no clip      hanging, shimmying, the wall climb, climbing up, the skid, the
//                archer's draw and reaching back for the blade: the box
//                mannequin's procedural poses, copied onto the skeleton bone by
//                bone (mannequin.js still makes them)
//
// Changes of state cross-fade from the last pose. On top: the body leans into
// speeding up and back from braking, banks into turns, leans up a slope; locked
// on to a foe the legs walk the way the body moves while the chest keeps facing
// the foe. On the ground the legs are fitted to the ground under each foot
// (two-bone IK): the hips drop to the lower foot and a planted foot lies along
// the slope. Hit-stop (anim.freeze) holds the pose. A two-handed weapon: its
// stance's arms over the legs' steps while it is out, and last of all the left
// fist closed on the haft where the clip put it near (the weapon runs from the right fist).
import * as THREE from 'three';
import { createRig, GRIP, BARS } from './rig.js';
import { createMannequin } from './mannequin.js';
import { newPose, copyPose, sample, blend, maskOf, restPose } from './clips.js';

// locomotion: [clip, its own speed (m/s)] filled in from the clips
const LOCO = ['Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop'];
const CROUCH = ['Crouch_Idle_Loop', 'Crouch_Fwd_Loop'];
// poses whose feet are on the ground: the legs are fitted to it
const FIT = new Set(['idle', 'walk', 'run', 'sprint', 'skid', 'push', 'land', 'landHard', 'crouch', 'crouchWalk']);
// poses with no clip: the mannequin's
const PROCEDURAL = new Set(['hang', 'shimmy', 'climb', 'climbIdle', 'climbUp', 'skid', 'slide']);

// Each blow's clip (combat.js names it): where in the clip the blow starts, and the recovery
// clip that follows the blow's own clip. The strike is where the right hand moves fastest
// (scripts/act-anims.mjs measured it); the blow's active window is HALF either side of it.
// A looping clip (a chop) starts in one round and strikes in the next (peak, end: its own
// seconds); the shield charge strikes with the whole body, not a hand (body: its peak is the lunge).
export const BLOW_CLIPS = {
  Sword_Regular_A: { start: 0, rec: 'Sword_Regular_A_Rec' },
  Sword_Regular_B: { start: 0, rec: 'Sword_Regular_B_Rec' },
  Sword_Regular_C: { start: 0.2 },
  Sword_Attack: { start: 0 },
  Sword_Dash: { start: 0.1 },
  TreeChopping_Loop: { start: 0.5, loop: true, peak: 1.1, end: 1.5 },
  Punch_Jab: { start: 0 },
  Punch_Cross: { start: 0 },
  Melee_Hook: { start: 0, rec: 'Melee_Hook_Rec' },
  Shield_Dash: { start: 0, peak: 0.3, body: true },
  // KayKit (scripts/act-anims.mjs retargets them): the strike is the weapon's tip
  KK_1H_Chop: { start: 0 },
  KK_1H_Diagonal: { start: 0 },
  KK_1H_Horizontal: { start: 0 },
  KK_1H_Stab: { start: 0 },
  KK_1H_JumpChop: { start: 0.4 },
  KK_2H_Chop: { start: 0 },
  KK_2H_Slice: { start: 0 },
  KK_2H_Stab: { start: 0 },
  KK_2H_Spin: { start: 0 },
};
// weapon classes held in both fists, and the stance their arms keep while the weapon is out
const TWO_HANDED = { hammer: 'KK_2H_Idle' };
export const HALF = 0.05;

/** The clip seconds where a blow starts (from: the blow's own start, if it has one), its active window, and the end. */
export function blowTimes(lib, name, from = null) {
  const c = lib.clips[name]; const b = BLOW_CLIPS[name];
  const peak = b.peak ?? c.strike.peak; const rec = b.rec ? lib.clips[b.rec].dur : 0;
  return { start: from ?? b.start, t1: peak - HALF, t2: peak + HALF, end: b.end ?? c.dur + rec };
}

/** The playback rates of a blow's windup, active and recover against its clip (1 = as recorded). */
export function blowRates(lib, spec) {
  const T = blowTimes(lib, spec.anim, spec.animFrom);
  // (a hold is the weapon still at the top: not played)
  const hold = Math.min(spec.hold || 0, spec.windup * 0.6);
  return { windup: (T.t1 - T.start) / (spec.windup - hold), active: (T.t2 - T.t1) / spec.active, recover: Math.min(T.end - T.t2, spec.recover * 1.2) / spec.recover };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ease = (u) => u * u * (3 - 2 * u);
const UP = new THREE.Vector3(0, 1, 0);
// the swimming clips have the water at their feet's level: in the game the surface is this far above the feet
const WATERLINE = 1.3;

/** opts: color, scale, weapon (a class of rig.js BARS, 'bow' or null; 'blade' is the sword), shield, all (see rig.js). */
export function createFigure(lib, opts = {}) {
  const rig = createRig(lib, opts);
  const scale = opts.scale || 1;
  const n = lib.B; const I = lib.index; const PEL = I.pelvis;
  const clip = (name) => lib.clips[name];
  const UPPER = maskOf(lib, ['spine_01']); // the trunk, arms and head
  UPPER[PEL] = 0;
  const ARMS = maskOf(lib, ['clavicle_l', 'clavicle_r', 'neck_01']);
  const RARM = maskOf(lib, ['clavicle_r']);
  // how far into a draw the weapon is in the fist: once the arm is coming forward off the back,
  // so the blade does not sweep through the head
  const DRAWN = 0.7;

  // ---------------------------------------------------------------- forward kinematics (figure space)
  const T = lib.bones.map((b) => new THREE.Vector3().fromArray(b.t));
  const parent = lib.bones.map((b) => b.parent);
  const Wq = Array.from({ length: n }, () => new THREE.Quaternion());
  const Wp = Array.from({ length: n }, () => new THREE.Vector3());
  const q1 = new THREE.Quaternion(); const q2 = new THREE.Quaternion(); const v1 = new THREE.Vector3(); const v2 = new THREE.Vector3(); const v3 = new THREE.Vector3();
  const fq = new THREE.Quaternion(); const fv = new THREE.Vector3(); const tq1 = new THREE.Quaternion(); const tq2 = new THREE.Quaternion();
  function fk(pose) {
    for (let i = 0; i < n; i++) {
      fq.fromArray(pose.q, i * 4);
      const t = i === PEL ? fv.fromArray(pose.p) : T[i];
      const p = parent[i];
      if (p < 0) { Wq[i].copy(fq); Wp[i].copy(t); } else { Wq[i].copy(Wq[p]).multiply(fq); Wp[i].copy(t).applyQuaternion(Wq[p]).add(Wp[p]); }
    }
  }
  /** Turns bone i (and all below it) by the figure-space rotation q about its joint. Needs fk first. */
  function turn(pose, i, q) {
    const p = parent[i];
    tq1.fromArray(pose.q, i * 4);
    tq2.copy(Wq[p]).invert().multiply(q).multiply(Wq[p]).multiply(tq1).normalize();
    tq2.toArray(pose.q, i * 4);
  }
  // the pelvis position: the pose keeps it in the root bone's space (Z up); this is the figure's
  const rootQ = new THREE.Quaternion().fromArray(lib.bones[0].r);
  const rootInv = rootQ.clone().invert();

  // ---------------------------------------------------------------- the mannequin, for poses without clips
  const man = createMannequin({ weapon: opts.weapon === 'bow' ? 'bow' : 'blade' });
  const MJ = man.joints;
  const rest = restPose(lib); fk(rest);
  const restW = Wq.map((q) => q.clone());
  // which mannequin joint each bone copies, and how the bone lies against it at rest
  const SRC = {
    pelvis: [MJ.pelvis], spine_01: [MJ.pelvis, MJ.spine, 0.35], spine_02: [MJ.pelvis, MJ.spine, 0.7], spine_03: [MJ.spine],
    neck_01: [MJ.spine, MJ.neck, 0.5], Head: [MJ.neck],
    upperarm_l: [MJ.L.sh], lowerarm_l: [MJ.L.el], hand_l: [MJ.L.wr], upperarm_r: [MJ.R.sh], lowerarm_r: [MJ.R.el], hand_r: [MJ.R.wr],
    thigh_l: [MJ.L.hip], calf_l: [MJ.L.knee], foot_l: [MJ.L.ankle], thigh_r: [MJ.R.hip], calf_r: [MJ.R.knee], foot_r: [MJ.R.ankle],
  };
  const off = {};
  for (const name of Object.keys(SRC)) {
    const i = I[name];
    const q = restW[i].clone();
    if (/arm|hand/.test(name)) {
      // the skeleton's arms are out to the sides at rest, the mannequin's hang down
      const dir = new THREE.Vector3(0, 1, 0).applyQuaternion(restW[i]);
      q.premultiply(new THREE.Quaternion().setFromUnitVectors(dir, new THREE.Vector3(0, -1, 0)));
    }
    off[name] = q;
  }
  const order = lib.bones.map((b, i) => i);
  const srcW = Array.from({ length: n }, () => new THREE.Quaternion());
  const mq = new THREE.Quaternion(); const mq2 = new THREE.Quaternion();
  function fromMannequin(out) {
    man.root.updateMatrixWorld(true);
    for (const i of order) {
      const name = lib.bones[i].name; const s = SRC[name]; const p = parent[i];
      if (s) {
        s[0].getWorldQuaternion(mq);
        if (s[1]) { s[1].getWorldQuaternion(mq2); mq.slerp(mq2, s[2]); }
        srcW[i].copy(mq).multiply(off[name]);
      } else srcW[i].copy(p < 0 ? restW[i] : q1.copy(srcW[p]).multiply(q2.fromArray(lib.bones[i].r)));
      if (p < 0) q1.copy(srcW[i]); else q1.copy(srcW[p]).invert().multiply(srcW[i]);
      q1.normalize().toArray(out.q, i * 4);
    }
    MJ.body.getWorldPosition(v1);
    v1.set(v1.x, v1.y - 0.95 + 0.917, v1.z - 0.05).applyQuaternion(rootInv);
    v1.toArray(out.p);
    return out;
  }

  // ---------------------------------------------------------------- arms by IK
  // A two-handed weapon's left fist closed on the haft (offHand): the arm reached there by
  // two-bone IK, the fist turned round the bar.
  const kA = new THREE.Vector3(); const kB = new THREE.Vector3(); const kS = new THREE.Vector3(); const kE = new THREE.Vector3();
  const kW = new THREE.Vector3(); const kX = new THREE.Vector3(); const kY = new THREE.Vector3(); const kV = new THREE.Vector3();
  const hF = new THREE.Vector3(); const hX = new THREE.Vector3(); const hG = new THREE.Vector3(); const hAim = new THREE.Vector3(); const hPole = new THREE.Vector3();
  const hM = new THREE.Matrix4(); const hQ = new THREE.Quaternion(); const kQ = new THREE.Quaternion();
  /** The arm s ('l' | 'r') reaching its wrist to target, the elbow toward pole (figure space). */
  function armTo(p, s, target, pole) {
    const ui = I[`upperarm_${s}`]; const li = I[`lowerarm_${s}`]; const hi = I[`hand_${s}`];
    fk(p);
    kS.copy(Wp[ui]);
    const l1 = Wp[li].distanceTo(kS); const l2 = Wp[hi].distanceTo(Wp[li]);
    kA.copy(target).sub(kS);
    const d = clamp(kA.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3); kA.normalize();
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d); const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    kB.copy(pole).addScaledVector(kA, -pole.dot(kA));
    if (kB.lengthSq() < 1e-6) kB.set(0, -1, 0).addScaledVector(kA, kA.y);
    kB.normalize();
    kE.copy(kS).addScaledVector(kA, a).addScaledVector(kB, h);
    kW.copy(kS).addScaledVector(kA, d); // the wrist, as far as the arm reaches
    turn(p, ui, kQ.setFromUnitVectors(kX.copy(Wp[li]).sub(kS).normalize(), kY.copy(kE).sub(kS).normalize()));
    fk(p);
    turn(p, li, kQ.setFromUnitVectors(kX.copy(Wp[hi]).sub(Wp[li]).normalize(), kY.copy(kW).sub(Wp[li]).normalize()));
    fk(p);
  }
  /** The fist s around the bar at grip, the weapon along aim: the thumb (+z) up the bar, the fingers on from the arm. */
  function fistOn(p, s, grip, aim, pole) {
    const hi = I[`hand_${s}`];
    fk(p);
    hF.copy(grip).sub(Wp[I[`upperarm_${s}`]]); hF.addScaledVector(aim, -hF.dot(aim));
    if (hF.lengthSq() < 1e-4) hF.set(0, -1, 0).addScaledVector(aim, aim.y);
    hF.normalize(); hX.crossVectors(hF, aim);
    hQ.setFromRotationMatrix(hM.makeBasis(hX, hF, aim));
    kV.copy(grip).addScaledVector(hF, -GRIP.along);
    armTo(p, s, kV, pole);
    kQ.copy(Wq[parent[hi]]).invert().multiply(hQ).normalize().toArray(p.q, hi * 4);
    fk(p);
  }
  /** The weapon class in the fist (anim.gear, else the figure's own). */
  const clsOf = (anim) => anim.gear?.main || (rig.main === 'blade' ? 'sword' : rig.main);
  // poses where a two-handed weapon is held in both fists
  const BOTH = new Set(['idle', 'walk', 'run', 'sprint', 'crouch', 'crouchWalk', 'jump', 'fall', 'land', 'landHard', 'skid', 'push']);
  const BOTH_FIGHT = new Set(['swing', 'heavy', 'charge', 'guard', 'block', 'ready']);
  /**
   * A two-handed weapon: the left fist closed on the haft. The weapon runs from the right fist
   * (rig.js GRIP); the left grip is the point of the haft nearest where the clip put the left fist,
   * kept between 0.15 and 0.7 m up from the right one (the one nearest the shoulder if that is out of
   * the arm's reach); the elbow stays the way it was bent.
   */
  function offHand(p) {
    fk(p);
    hAim.set(0, 0, 1).applyQuaternion(Wq[I.hand_r]).normalize();
    hG.set(0, GRIP.along, 0).applyQuaternion(Wq[I.hand_r]).add(Wp[I.hand_r]);
    kV.set(0, GRIP.along, 0).applyQuaternion(Wq[I.hand_l]).add(Wp[I.hand_l]).sub(hG);
    const along = clamp(kV.dot(hAim), 0.15, 0.7);
    hX.copy(hG).addScaledVector(hAim, along);
    // out of the arm's reach (a thrust, the haft far out in front): the point of the haft nearest the shoulder
    const reach = Wp[I.lowerarm_l].distanceTo(Wp[I.upperarm_l]) + Wp[I.hand_l].distanceTo(Wp[I.lowerarm_l]) + GRIP.along * 0.9;
    // (choked all the way down to the right fist if it must be)
    if (hX.distanceTo(Wp[I.upperarm_l]) > reach) hX.copy(hG).addScaledVector(hAim, clamp(kA.copy(Wp[I.upperarm_l]).sub(hG).dot(hAim), 0.08, 0.7));
    hPole.copy(Wp[I.lowerarm_l]).sub(kA.copy(Wp[I.upperarm_l]).lerp(Wp[I.hand_l], 0.5));
    if (hPole.lengthSq() < 1e-6) hPole.set(0.5, -1, -0.25);
    fistOn(p, 'l', kB.copy(hX), hAim, hPole.normalize());
  }

  // ---------------------------------------------------------------- clip bookkeeping
  // where the left foot is furthest forward in each loop: the phase all the loops share starts there
  const footPhase = {};
  const tmp = newPose(n);
  for (const name of [...LOCO, ...CROUCH, 'Swim_Fwd_Loop']) {
    const c = clip(name); let best = -1e9; let at = 0;
    for (let k = 0; k < c.frames - 1; k++) {
      sample(c, k / c.fps, tmp, true); fk(tmp);
      const d = Wp[I.foot_l].z - Wp[I.foot_r].z;
      if (d > best) { best = d; at = k / (c.frames - 1); }
    }
    footPhase[name] = at;
  }
  const speedOf = (name) => (clip(name).travel > 0.05 ? clip(name).travel / clip(name).dur : 0);
  const LOCO_SPEED = LOCO.map(speedOf); const CROUCH_SPEED = CROUCH.map(speedOf);
  // the ankle's and the ball's height at rest: a foot this low is on the ground
  fk(rest); const FOOT_REST_H = Wp[I.foot_l].y; const BALL_REST_H = Wp[I.ball_l].y;

  // ---------------------------------------------------------------- state
  const st = {
    phase: 0, crouchPhase: 0, key: '', keyT: 0, fade: null, fadeFrom: newPose(n), last: newPose(n),
    tail: null, blowEnd: null, lastFight: null,
    fit: { l: 0, r: 0, drop: 0 }, swim: 0, strafe: 0, hurtSide: 1,
  };
  const out = newPose(n); const a1 = newPose(n); const a2 = newPose(n); const a3 = newPose(n); const a4 = newPose(n); const a5 = newPose(n); const procPose = newPose(n);
  copyPose(st.last, rest);

  /** Blends loops (names, own speeds) by speed into p, all on one shared phase. */
  function loops(p, names, speeds, speed, phase) {
    let i = 0; while (i < names.length - 2 && speed > speeds[i + 1]) i++;
    const u = clamp((speed - speeds[i]) / (speeds[i + 1] - speeds[i]), 0, 1);
    const at = (k, pose) => { const c = clip(names[k]); return sample(c, (((phase + footPhase[names[k]]) % 1 + 1) % 1) * c.dur, pose, true); };
    if (u <= 0) return at(i, p);
    if (u >= 1) return at(i + 1, p);
    at(i, a2); at(i + 1, a3);
    return blend(p, a2, a3, u);
  }
  /** The stride (m per cycle) of the blend at this speed. */
  function stride(names, speeds, speed) {
    let i = 0; while (i < names.length - 2 && speed > speeds[i + 1]) i++;
    const u = clamp((speed - speeds[i]) / (speeds[i + 1] - speeds[i]), 0, 1);
    const s = (k) => Math.max(0.6, clip(names[k]).travel || 0);
    return s(i) + (s(i + 1) - s(i)) * u;
  }

  /** Clip seconds of a blow at its phase (the blow's spec timings in f.w). */
  function blowTime(f) {
    const Tm = blowTimes(lib, f.anim, f.animFrom); const [W, R] = [f.w[0], f.w[2]];
    const u = clamp(f.u ?? 0, 0, 1);
    if (f.phase === 'windup') {
      const N = Tm.t1 - Tm.start; const tw = u * W;
      // a hold: the raise (quicker if it must be), the weapon held at the top, the last bit into the strike
      const hold = Math.min(f.hold || 0, W * 0.6);
      if (hold > 0) {
        const last = Math.min(0.12, N * 0.4); const lastW = Math.min(last, (W - hold) * 0.4); const up = W - hold - lastW;
        if (tw < up) return Tm.start + (tw / up) * (N - last);
        if (tw < up + hold) return Tm.start + N - last;
        return Tm.start + N - last + ((tw - up - hold) / lastW) * last;
      }
      if (N / W >= 0.75) return Tm.start + u * N;
      // a long warning: raised at the clip's own speed, held (shaking), then the last bit into the strike
      const last = Math.min(0.12, N * 0.4); const pre = N - last;
      if (tw < pre) return Tm.start + tw;
      if (tw < W - last) return Tm.start + pre;
      return Tm.start + pre + (tw - (W - last));
    }
    if (f.phase === 'active') return Tm.t1 + u * (Tm.t2 - Tm.t1);
    return Tm.t2 + u * Math.min(Tm.end - Tm.t2, R * 1.2);
  }
  /** A blow's clip (and its recovery clip after it) at clip seconds t. */
  function blowPose(name, t, p) {
    const c = clip(name); const b = BLOW_CLIPS[name];
    if (t > c.dur && b.rec) return sample(clip(b.rec), t - c.dur, p);
    return sample(c, t, p, !!b.loop);
  }

  // ---------------------------------------------------------------- the pose for this frame
  function base(anim, dt, p) {
    const pose = anim.pose; const sp = anim.speed || 0;
    const f = anim.fight;
    switch (pose) {
      case 'idle': case 'walk': case 'run': case 'sprint': {
        // locked on, moving away from the facing: the legs walk the way the body moves
        let dir = 1;
        if (f && sp > 0.3 && anim.fwd != null) {
          const th = Math.atan2(anim.lat || 0, anim.fwd);
          if (Math.abs(th) > 1.95) dir = -1;
        }
        st.phase += dir * dt * sp / stride(LOCO, LOCO_SPEED, sp);
        loops(p, LOCO, LOCO_SPEED, sp, st.phase);
        // a two-handed weapon out: its stance's arms over the steps
        const two = anim.armed !== false && TWO_HANDED[clsOf(anim)];
        if (two && (!f || f.pose === 'ready')) { sample(clip(two), st.time, a5, true); blend(p, p, a5, 1, UPPER); }
        // a one-handed weapon out: the arm that holds it stays near its stance (the blade low and
        // out to the side) and keeps a little of the swing of the steps; swung freely it would go
        // through the head
        else if (anim.armed !== false && BARS[clsOf(anim)] && (!f || f.pose === 'ready')) { sample(clip('Sword_Idle'), st.time, a5, true); blend(p, p, a5, 0.8, RARM); }
        // standing with the weapon out and a fight on: its stance (fists up, the shield raised, the class's own)
        if (f?.pose === 'ready' && f.anim && sp < 0.5) { sample(clip(f.anim), f.at ?? st.keyT, a1, f.at == null); blend(p, p, a1, clamp(1 - sp / 0.5, 0, 1)); }
        return 'loco';
      }
      case 'crouch': case 'crouchWalk':
        st.crouchPhase += dt * sp / stride(CROUCH, CROUCH_SPEED, sp);
        loops(p, CROUCH, CROUCH_SPEED, sp, st.crouchPhase);
        return 'crouch';
      case 'push':
        sample(clip('Push_Loop'), st.keyT, p, true);
        // a weapon out: its arm keeps the stance (both hands flat on the wall would put the blade through the other)
        if (anim.armed !== false && BARS[clsOf(anim)] && !TWO_HANDED[clsOf(anim)]) { sample(clip('Sword_Idle'), st.time, a5, true); blend(p, p, a5, 1, RARM); }
        return 'push';
      case 'jump': {
        // the push off the ground is already done when the body leaves it: start where the legs straighten
        const c = clip('Jump_Start'); sample(c, Math.min(c.dur, 0.3 + st.keyT * 1.4), p);
        return 'jump';
      }
      case 'fall': sample(clip('Jump_Loop'), st.keyT, p, true); return 'fall';
      case 'land': {
        // as deep as the impact was hard: a small hop barely bends the knees
        const d = clamp(((anim.impact || 0) - 3) / 9, 0.3, 1);
        loops(a4, LOCO, LOCO_SPEED, sp, st.phase);
        sample(clip('Jump_Land'), 0.08 + st.keyT * 1.6, p); blend(p, a4, p, d);
        return 'land';
      }
      case 'landHard': sample(clip('NinjaJump_Land'), 0.05 + st.keyT * 1.2, p); return 'landHard';
      case 'vault': { const c = clip('ClimbUp_1m'); sample(c, clamp(anim.k, 0, 1) * c.dur, p); return 'vault'; }
      case 'swim': {
        const c = clip('Swim_Fwd_Loop'); st.swim += dt * Math.max(0.6, sp / Math.max(0.5, speedOf('Swim_Fwd_Loop')));
        sample(c, st.swim * c.dur, p, true); p.p[2] += WATERLINE; return 'swim';
      }
      case 'tread': sample(clip('Swim_Idle_Loop'), st.keyT, p, true); p.p[2] += WATERLINE; return 'tread';
      default: copyPose(p, procPose); return `proc:${pose}`;
    }
  }

  /** The fight's layer on top of the base pose; returns its key ('' for none). */
  function fight(anim, p, dt) {
    const f = anim.fight; if (!f) return '';
    const air = ['jump', 'fall'].includes(anim.pose);
    switch (f.pose) {
      case 'swing': case 'heavy': {
        if (!f.anim || !lib.clips[f.anim]) return '';
        const t = blowTime(f);
        st.blowEnd = { name: f.anim, t };
        blowPose(f.anim, t, a1);
        // a long warning shakes the raised blade
        if (f.phase === 'windup' && f.w[0] > 0.4 && (!f.hold || (f.u ?? 0) > 0.4)) shake(a1, f.u);
        if (air || f.air) { blend(p, p, a1, 1, UPPER); return `blow:${f.anim}:${f.step}:air`; }
        copyPose(p, a1);
        // out of the sheath: the hand goes back over the shoulder for the hilt first
        // (not a two-handed one: its long haft would sweep through the head; it swings down off the back into the blow)
        if (f.drawing > 0 && f.drawing < 0.85 && !TWO_HANDED[clsOf(anim)]) blend(p, p, procPose, f.drawing < 0.6 ? 1 : (0.85 - f.drawing) / 0.25, ARMS);
        return `blow:${f.anim}:${f.step}`;
      }
      case 'charge': {
        // the heavy blow's own clip held just before its strike
        const name = f.anim && BLOW_CLIPS[f.anim] ? f.anim : 'Sword_Attack';
        const Tm = blowTimes(lib, name, f.animFrom);
        blowPose(name, Math.max(Tm.start, Tm.t1 - 0.1), a1);
        shake(a1, f.k ?? 0, f.k >= 1 ? 2.5 : 1);
        copyPose(p, a1); return 'charge';
      }
      case 'roll': {
        // the tumble of the dive roll: from the hands touching down to the feet under the body
        const c = clip('Roll'); sample(c, 0.25 + clamp(f.u, 0, 1) * 0.85, p); return 'roll';
      }
      case 'guard': case 'block': {
        // what guards: the blade across (Sword_Block), the fists up, the shield raised (a loop);
        // a blow on the shield knocks it back (its own clip)
        const c = clip(f.anim || 'Sword_Block');
        if (f.pose === 'block' && f.hit) { const h = clip(f.hit); sample(h, 0.12 + clamp(f.u, 0, 1) * 0.35, a1); } else sample(c, f.loop ? st.time : (f.at ?? 0.45), a1, !!f.loop);
        blend(p, p, a1, 1, UPPER);
        return f.pose;
      }
      case 'hurt': {
        const front = Math.abs(f.dir ?? 0) < 1.2;
        if (front) { const c = clip('Hit_Chest'); sample(c, clamp(f.u, 0, 1) * c.dur, a1); blend(p, p, a1, 1); }
        return `hurt:${front ? 'front' : 'side'}`;
      }
      case 'stagger': case 'parried': {
        const c = clip('Idle_Shield_Break'); sample(c, clamp(f.u, 0, 1) * c.dur, p); return f.pose;
      }
      case 'down': {
        // f.u: seconds since going down
        const c = clip('Hit_Knockback'); sample(c, Math.min(c.dur, f.u * 1.1), p); return 'down';
      }
      case 'draw': copyPose(p, procPose); return 'draw';
      case 'ready': return '';
      default: return '';
    }
  }

  function shake(p, k, amp = 1) {
    // small fast tremble on the arms: the strain of holding a blow back
    const w = Math.sin(st.time * 55) * 0.02 * amp * clamp(k, 0, 1);
    for (const name of ['upperarm_r', 'lowerarm_r']) {
      const i = I[name]; q1.fromArray(p.q, i * 4).multiply(q2.setFromAxisAngle(v1.set(1, 0, 0), w)).toArray(p.q, i * 4);
    }
  }

  const fadeOf = (key, prev) => {
    if (key.startsWith('blow:')) return prev.startsWith('blow:') ? 0.09 : 0.07;
    if (key.startsWith('hurt') || key === 'block') return 0.05;
    if (key === 'roll') return 0.06;
    if (key === 'land' || key === 'landHard') return 0.06;
    if (key === 'jump') return 0.1;
    if (key === 'guard') return 0.1;
    if (key === 'charge') return 0.12;
    if (prev.startsWith('tail:')) return 0.3;
    if (prev.startsWith('blow:') || prev === 'roll') return 0.16;
    return 0.2;
  };

  const ry = new THREE.Quaternion(); const rx = new THREE.Quaternion();
  /** Lean, bank, the hips turned for walking sideways, the body thrown by a blow from the side. */
  function additive(anim, p, key, dt) {
    const sp = anim.speed || 0;
    fk(p);
    if (key === 'loco' || key === 'crouch') {
      // lean into speeding up, back from slowing down; lean up a slope
      const lean = clamp((anim.acc || 0) * 0.018, -0.25, 0.22) + clamp((anim.slopeAlong || 0) * 0.5, -0.1, 0.3);
      // bank into a turn as hard as the turn pulls
      const bank = clamp(-sp * (anim.turn || 0) * 0.01, -0.25, 0.25);
      // locked on: the hips turn the way the body moves, the chest back toward the foe
      let hip = 0;
      if (anim.fight && sp > 0.3 && anim.fwd != null) {
        const th = Math.atan2(anim.lat || 0, anim.fwd);
        hip = Math.abs(th) > 1.95 ? th - Math.sign(th) * Math.PI : th;
        hip = clamp(hip, -1.2, 1.2);
      }
      st.strafe += (hip - st.strafe) * (1 - Math.exp(-dt * 10));
      if (Math.abs(st.strafe) > 1e-3) {
        turn(p, PEL, ry.setFromAxisAngle(UP, st.strafe)); fk(p);
        for (const b of ['spine_01', 'spine_02', 'spine_03']) { turn(p, I[b], ry.setFromAxisAngle(UP, -st.strafe / 3)); fk(p); }
      }
      if (Math.abs(bank) > 1e-3) { turn(p, PEL, rx.setFromAxisAngle(v2.set(0, 0, 1), bank)); fk(p); }
      if (Math.abs(lean) > 1e-3) { turn(p, I.spine_01, rx.setFromAxisAngle(v2.set(1, 0, 0), lean)); fk(p); }
    } else st.strafe *= Math.exp(-dt * 10);
    // a blow from the side or behind: the trunk thrown away from it, the head after
    const f = anim.fight;
    if (f && (f.pose === 'hurt' || f.pose === 'block') && f.dir != null) {
      const k = Math.sin(Math.PI * clamp(f.u, 0, 1)) * (f.pose === 'block' ? 0.18 : Math.abs(f.dir) < 1.2 ? 0.12 : 0.42);
      const to = v2.set(Math.sin(f.dir), 0, Math.cos(f.dir));
      const axis = v3.crossVectors(UP, to).normalize();
      turn(p, I.spine_01, rx.setFromAxisAngle(axis, -k)); fk(p);
      turn(p, I.neck_01, rx.setFromAxisAngle(axis, -k * 0.6)); fk(p);
    }
  }

  // ---------------------------------------------------------------- legs on the ground
  const H = new THREE.Vector3(); const K = new THREE.Vector3(); const A = new THREE.Vector3(); const Tg = new THREE.Vector3(); const footW = new THREE.Quaternion();
  function fitLegs(anim, p, env, dt) {
    const fp = anim.fight?.pose;
    const on = env?.ground && FIT.has(anim.pose) && fp !== 'roll' && fp !== 'down' && fp !== 'stagger' && fp !== 'parried';
    const [px, py, pz] = env?.pos || [0, 0, 0]; const yaw = env?.yaw || 0;
    const cy = Math.cos(yaw); const sy = Math.sin(yaw);
    fk(p);
    const legs = [];
    for (const s of ['l', 'r']) {
      const fi = I[`foot_${s}`]; let off = 0; let n = null;
      // how close the animated foot is to the ground: a planted foot lies along it
      const sole = Math.min(Wp[fi].y - FOOT_REST_H, Wp[I[`ball_${s}`]].y - BALL_REST_H);
      const contact = clamp(1 - sole / 0.1, 0, 1);
      if (on) {
        // the ground under the ankle
        const fx = Wp[fi].x * scale; const fz = Wp[fi].z * scale;
        const g = env.ground(px + fx * cy + fz * sy, pz - fx * sy + fz * cy, py + 0.7 * scale);
        if (g) {
          // the ground's normal in the figure's frame
          n = [g.n[0] * cy - g.n[2] * sy, g.n[1], g.n[0] * sy + g.n[2] * cy];
          // a foot laid along a slope needs its ankle that much higher for the sole to rest on it
          off = (g.y - py) / scale + FOOT_REST_H * (1 / Math.max(0.5, n[1]) - 1) * contact;
          // a foot in the air is not laid along the slope: lift it as far as the ground under its toes is higher
          if (contact < 1) {
            const bx = Wp[I[`ball_${s}`]].x * scale; const bz = (Wp[I[`ball_${s}`]].z + 0.07) * scale;
            const gb = env.ground(px + bx * cy + bz * sy, pz - bx * sy + bz * cy, py + 0.7 * scale);
            if (gb && gb.y > g.y) off += (gb.y - g.y) / scale * (1 - contact);
          }
          off = clamp(off, -0.6, 0.6);
        }
      }
      // a planted foot follows its ground closely (walking down a slope it comes up fast under the body)
      st.fit[s] += (off - st.fit[s]) * (1 - Math.exp(-dt * (20 + 60 * contact)));
      legs.push({ s, n, contact });
    }
    const drop = on ? clamp(Math.min(st.fit.l, st.fit.r, 0), -0.45, 0) : 0;
    st.fit.drop += (drop - st.fit.drop) * (1 - Math.exp(-dt * 14));
    if (Math.abs(st.fit.l) + Math.abs(st.fit.r) + Math.abs(st.fit.drop) < 1e-3) return;
    // the hips down (in the root bone's space, Z is up)
    v1.set(0, st.fit.drop, 0).applyQuaternion(rootInv);
    p.p[0] += v1.x; p.p[1] += v1.y; p.p[2] += v1.z;
    fk(p);
    for (const { s, n: gn, contact } of legs) {
      const ti = I[`thigh_${s}`]; const ci = I[`calf_${s}`]; const fi = I[`foot_${s}`];
      H.copy(Wp[ti]); K.copy(Wp[ci]); A.copy(Wp[fi]);
      // the ankle raised by how much higher its ground is than the hips went
      Tg.copy(A); Tg.y += st.fit[s] - st.fit.drop;
      footW.copy(Wq[fi]);
      twoBone(p, ti, ci, fi, Tg);
      // the foot keeps the way the clip held it (bending the knee would tip it), and a planted
      // foot is laid along the slope: its up turned to the ground's normal
      fk(p);
      q2.identity();
      if (gn && contact > 0) { v2.set(0, 1, 0); v3.set(gn[0], gn[1], gn[2]).normalize(); q1.setFromUnitVectors(v2, v3); q2.slerp(q1, contact * 0.9); }
      q1.copy(q2).multiply(footW);
      q2.copy(Wq[ci]).invert().multiply(q1).normalize().toArray(p.q, fi * 4);
    }
  }
  function twoBone(p, ti, ci, fi, target) {
    fk(p);
    const l1 = Wp[ci].distanceTo(Wp[ti]); const l2 = Wp[fi].distanceTo(Wp[ci]);
    const d = clamp(target.distanceTo(Wp[ti]), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
    // the knee: bend it so hip to ankle is d
    const hk = v1.copy(Wp[ti]).sub(Wp[ci]); const ak = v2.copy(Wp[fi]).sub(Wp[ci]);
    const cur = hk.angleTo(ak);
    const want = Math.acos(clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
    let axis = v3.crossVectors(hk, ak);
    if (axis.lengthSq() < 1e-8) axis.set(-1, 0, 0).applyQuaternion(Wq[ti]); // straight leg: the knee's hinge
    axis.normalize();
    turn(p, ci, q1.setFromAxisAngle(axis, want - cur));
    fk(p);
    // the thigh: swing the leg so the ankle points at the target
    v1.copy(Wp[fi]).sub(Wp[ti]).normalize(); v2.copy(target).sub(Wp[ti]).normalize();
    turn(p, ti, q1.setFromUnitVectors(v1, v2));
  }

  // ---------------------------------------------------------------- tint
  let tintK = 0; let tintColor = new THREE.Color(0, 0, 0);
  function tint(hex, k) {
    if (k === tintK && (k === 0 || tintColor.getHex() === new THREE.Color(hex).getHex())) return;
    tintK = k; tintColor = new THREE.Color(hex);
    for (const m of rig.mats) m.emissive?.copy(tintColor).multiplyScalar(k);
  }

  st.time = 0;
  const fresh = { ...st, fit: { ...st.fit } };
  // what is shown: the weapon in use (anim.gear, the hero's; otherwise the one made) and the shield
  const defGear = { main: rig.main, off: opts.shield ? 'shield' : 'none' };
  function showGear(g, held) {
    for (const [k, m] of Object.entries(rig.models)) {
      const on = k === 'shield' ? g.off === 'shield' : k === g.main;
      if (m.hand) m.hand.visible = on && (held || k === 'bow');
      if (m.back) m.back.visible = on && !held;
    }
  }
  function writeBones(p) {
    for (let i = 0; i < n; i++) rig.bones[i].quaternion.fromArray(p.q, i * 4);
    rig.bones[PEL].position.fromArray(p.p);
  }
  return {
    root: rig.root, rig, tint,
    /** Back to the start: standing still, no fade, no blow running on (the move bench replays from here). */
    reset() {
      Object.assign(st, { ...fresh, fit: { ...fresh.fit }, fade: null, tail: null, blowEnd: null, lastFight: null, key: '', keyT: 0, time: 0 });
      copyPose(st.last, rest); man.reset();
    },
    /** A clip as it was recorded, at t seconds (looped), on the bones; nothing else. */
    showClip(name, t) {
      const c = clip(name); sample(c, t, out, true); writeBones(out); fk(out);
      showGear(defGear, true);
    },
    /** The pose in figure space (after update): joint positions by bone name. */
    joint: (name) => Wp[I[name]].clone(),
    update(anim, dt, env = null) {
      if (anim.freeze) dt = 0; // hit-stop: the pose holds
      st.time += dt; st.keyT += dt;
      // the mannequin keeps moving underneath, for the poses that come from it
      man.update(anim, dt, null);
      fromMannequin(procPose);
      // the base pose and the fight on top
      let key = base(anim, dt, a1); copyPose(out, a1);
      const fk2 = fight(anim, out, dt);
      // a blow just ended standing still: its clip's own recovery runs on until the figure does something
      const f = anim.fight;
      if (fk2) st.tail = null;
      else if (st.lastFight?.startsWith('blow:') && st.blowEnd && key === 'loco' && (anim.speed || 0) < 0.5 && !st.lastFight.endsWith(':air')) {
        st.tail = { name: st.blowEnd.name, t: st.blowEnd.t };
      }
      if (st.tail) {
        if (key !== 'loco' || (anim.speed || 0) > 0.5 || f?.pose === 'guard') st.tail = null;
        else {
          st.tail.t += dt;
          const Tm = blowTimes(lib, st.tail.name);
          if (st.tail.t >= Tm.end) st.tail = null; else { blowPose(st.tail.name, st.tail.t, out); key = `tail:${st.tail.name}`; }
        }
      }
      const full = fk2 ? `${key}|${fk2}` : key;
      st.lastFight = fk2;
      if (full !== st.key) {
        const prevKey = st.key;
        // (the very first pose comes in as it is: there is nothing to fade from)
        st.fade = prevKey ? { t: 0, dur: fadeOf(fk2 || key, (prevKey.split('|')[1] || prevKey.split('|')[0] || '')) } : null;
        copyPose(st.fadeFrom, st.last);
        if (key !== prevKey.split('|')[0]) st.keyT = 0;
        st.key = full;
      }
      if (st.fade) {
        st.fade.t += dt;
        const u = st.fade.t / st.fade.dur;
        if (u >= 1) st.fade = null; else blend(out, st.fadeFrom, out, ease(u));
      }
      additive(anim, out, key, dt);
      copyPose(st.last, out);
      fitLegs(anim, out, env, dt);
      if (TWO_HANDED[clsOf(anim)] && anim.armed !== false && !(f?.drawing > 0) && (f ? BOTH_FIGHT.has(f.pose) : BOTH.has(anim.pose))) offHand(out);
      writeBones(out);
      rig.root.visible = f?.pose !== 'gone';
      // the weapon (and the shield) in hand or on the back (reaching back for it, still on the back)
      showGear(anim.gear || defGear, anim.armed !== false && !(f?.drawing > 0 && f.drawing < DRAWN));
      fk(out);
    },
  };
}
