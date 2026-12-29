// The animated whitebox figure: the skeleton of rig.js moved by the clips of
// the animation library, from the same state the box mannequin read (the
// controller's anim, and anim.fight from combat.js).
//
//   on foot      idle, walk, jog and sprint blended by speed, the feet in step
//                (shared stride phase, idle on its own clock); crouching
//                the same with its own two; a blade drawn and a foe about: the
//                sword stance when standing still
//   in the air   the jump's push, the loop at the top, the landing (a hard one
//                deeper); a vault is the 1 m climb-over
//   water        swimming and treading water
//   fight        each blow plays its clip, warped so the clip's strike lands on
//                the blow's active window (a long warning holds the raised blade
//                and shakes it); after the blow the clip's own recovery runs on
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
// the slope. Hit-stop (anim.freeze) holds the pose.
import * as THREE from 'three';
import { createRig, GRIP } from './rig.js';
import { createMannequin } from './mannequin.js';
import { newPose, copyPose, sample, blend, maskOf, restPose } from './clips.js';
import { motionClip } from './motion.js';
import { fitRestGrip } from './motion-body.js';
import { BODIES } from './bodies.js';

/**
 * Which clip shows each thing a two-legged body does: its body's table (bodies.js states) with a game's own
 * changes over the man's (opts.states, SU.7: the studio swaps a clip), a stand-in's clip where there is only a
 * stand-in, and the man's own clip for a name the library does not have (the check says so before a game keeps it).
 */
export function clipsOf(lib, states = null) {
  const out = {};
  const pick = (v) => (typeof v === 'string' ? v : v?.standin);
  for (const [k, v] of Object.entries(BODIES.man.states)) {
    const own = pick(states?.[k]);
    out[k] = own && own !== 'proc' && lib.clips[own] ? own : pick(v);
  }
  return out;
}
// poses whose feet are on the ground: the legs are fitted to it
const FIT = new Set(['idle', 'walk', 'run', 'sprint', 'skid', 'push', 'land', 'landHard', 'crouch', 'crouchWalk']);
// poses with no clip: the mannequin's
const PROCEDURAL = new Set(['hang', 'shimmy', 'climb', 'climbIdle', 'climbUp', 'skid', 'slide', 'pull']);

// Each blow's clip (combat.js names it): where in the clip the blow starts, and the recovery
// clip that follows the blow's own clip. The strike is where the right hand moves fastest
// (scripts/act-anims.mjs measured it); the blow's active window is HALF either side of it.
export const BLOW_CLIPS = {
  Sword_Regular_A: { start: 0, rec: 'Sword_Regular_A_Rec' },
  Sword_Regular_B: { start: 0, rec: 'Sword_Regular_B_Rec' },
  Sword_Regular_C: { start: 0.2 },
  Sword_Attack: { start: 0 },
  Sword_Dash: { start: 0.1 },
  Sword_Heavy_Combo: { start: 0.2 }, // four blows in one clip: a blow of it says which (animFrom, animAt, animTo)
  // bare fists (12-14): the jab is the left hand, the cross and the hook the right (act-anims.mjs strike.hand)
  Punch_Jab: { start: 0 },
  Punch_Cross: { start: 0 },
  Melee_Hook: { start: 0, rec: 'Melee_Hook_Rec' },
};
export const HALF = 0.05;

/** The clip seconds where a blow starts (from: the blow's own start, if it has one), its active window, and the end. at, to: one blow out of a clip of several. */
export function blowTimes(lib, name, from = null, at = null, to = null) {
  const c = lib.clips[name]; const b = BLOW_CLIPS[name];
  const peak = at ?? c.strike.peak; const rec = b.rec ? lib.clips[b.rec].dur : 0;
  return { start: from ?? b.start, t1: peak - HALF, t2: peak + HALF, end: to ?? c.dur + rec };
}

/** The playback rates of a blow's windup, active and recover against its clip (1 = as recorded). */
export function blowRates(lib, spec) {
  const T = blowTimes(lib, spec.anim, spec.animFrom, spec.animAt, spec.animTo), K = spec.track;
  // run by hand (its track), the blow's rate is that of its first cut
  return { windup: (T.t1 - T.start) / spec.windup, active: K ? (K[1][1] - K[0][1]) / (K[1][0] - K[0][0]) : (T.t2 - T.t1) / spec.active, recover: Math.min(T.end - T.t2, spec.recover * 1.2) / spec.recover };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ease = (u) => u * u * (3 - 2 * u);
const UP = new THREE.Vector3(0, 1, 0);
// the swimming clips have the water at their feet's level: in the game the surface is this far above the feet
const WATERLINE = 1.3;

/** opts: color, scale, weapon ('blade' | 'bow' | null), layer(tools, anim, dt): moves the pose before it goes on the bones. */
export function createFigure(lib, opts = {}) {
  const rig = createRig(lib, opts);
  const scale = opts.scale || 1;
  const n = lib.B; const I = lib.index; const PEL = I.pelvis;
  const clip = (name) => lib.clips[name];
  // the body's table (bodies.js): the clip of each thing it does; locomotion's loops by speed from it
  const ST = clipsOf(lib, opts.states);
  const LOCO = [ST.idle, ST.walk, ST.jog, ST.run];
  const CROUCH = [ST.crouch, ST.crouchWalk];
  const UPPER = maskOf(lib, ['spine_01']); // the trunk, arms and head
  UPPER[PEL] = 0;
  const ARMS = maskOf(lib, ['clavicle_l', 'clavicle_r', 'neck_01']);
  const ARM = { l: maskOf(lib, ['clavicle_l']), r: maskOf(lib, ['clavicle_r']) };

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
  const man = createMannequin({ weapon: opts.weapon });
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

  // ---------------------------------------------------------------- clip bookkeeping
  // where the left foot is furthest forward in each loop: the phase all the loops share starts there
  const footPhase = {};
  const tmp = newPose(n);
  for (const name of new Set([...LOCO.slice(1), ...CROUCH.slice(1)])) {
    const c = clip(name); let best = -1e9; let at = 0;
    for (let k = 0; k < c.frames - 1; k++) {
      sample(c, k / c.fps, tmp, true); fk(tmp);
      const d = Wp[I.foot_l].z - Wp[I.foot_r].z;
      if (d > best) { best = d; at = k / (c.frames - 1); }
    }
    footPhase[name] = at;
  }
  const speedOf = (name) => (clip(name).travel > 0.05 ? clip(name).travel / clip(name).dur : 0);
  const LOCO_SPEED = [0, ...LOCO.slice(1).map(speedOf)]; const CROUCH_SPEED = [0, speedOf(ST.crouchWalk)];
  // the ankle's and the ball's height at rest: a foot this low is on the ground
  fk(rest); const FOOT_REST_H = Wp[I.foot_l].y; const BALL_REST_H = Wp[I.ball_l].y;

  // ---------------------------------------------------------------- state
  const st = {
    phase: 0, crouchPhase: 0, key: '', keyT: 0, fade: null, fadeFrom: newPose(n), last: newPose(n),
    tail: null, blowEnd: null, lastFight: null,
    fit: { l: 0, r: 0, drop: 0 }, swim: 0, strafe: 0, pitch: 0, hurtSide: 1,
  };
  const out = newPose(n); const a1 = newPose(n); const a2 = newPose(n); const a3 = newPose(n); const a4 = newPose(n); const procPose = newPose(n);
  copyPose(st.last, rest);

  /** Footfalls follow distance. The resting clip in each set follows elapsed animation time. */
  function loops(p, names, speeds, speed, phase) {
    let i = 0; while (i < names.length - 2 && speed > speeds[i + 1]) i++;
    const u = clamp((speed - speeds[i]) / (speeds[i + 1] - speeds[i]), 0, 1);
    const at = (k, pose) => {
      const c = clip(names[k]);
      const t = k === 0 ? st.time : (((phase + footPhase[names[k]]) % 1 + 1) % 1) * c.dur;
      return sample(c, t, pose, true);
    };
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
    const Tm = blowTimes(lib, f.anim, f.animFrom, f.animAt, f.animTo); const [W, R] = [f.w[0], f.w[2]];
    const u = clamp(f.u ?? 0, 0, 1);
    if (f.phase === 'windup') {
      const N = Tm.t1 - Tm.start; const tw = u * W;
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
  /** A blow run by hand (its track, combat.js): the clip seconds now, how far the whole body has spun besides (rad), how high it is (m). */
  function tracked(f) {
    if (!f.track || f.phase === 'windup') return null;
    const t = f.phase === 'active' ? (f.u ?? 0) * f.w[1] : f.w[1] + (f.u ?? 0) * f.w[2], K = f.track; let i = 0;
    while (i < K.length - 2 && t >= K[i + 1][0]) i++;
    const [[t0, c0, r0 = 0, h0 = 0], [t1, c1, r1 = 0, h1 = 0]] = [K[i], K[i + 1]], k = clamp((t - t0) / (t1 - t0), 0, 1);
    return { t: c0 + (c1 - c0) * k, spin: (r0 + (r1 - r0) * k) * Math.PI / 180, up: h0 + (h1 - h0) * ease(k) };
  }
  /** The whole body turned on its spot: its first bone, round the upright. */
  function spinBody(p, rad) {
    const c = Math.cos(rad / 2), s = Math.sin(rad / 2), [x, y, z, w] = p.q;
    p.q[0] = c * x + s * z; p.q[1] = c * y + s * w; p.q[2] = c * z - s * x; p.q[3] = c * w - s * y;
  }
  /** A blow's clip (and its recovery clip after it) at clip seconds t. */
  function blowPose(name, t, p) {
    const c = clip(name); const r = BLOW_CLIPS[name].rec;
    if (t > c.dur && r) return sample(clip(r), t - c.dur, p);
    return sample(c, t, p);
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
        // standing with the blade drawn and a fight on: the sword stance
        if (f?.pose === 'ready' && (opts.weapon === 'blade' || rig.grip2) && sp < 0.5) { sample(clip(ST.ready), st.keyT, a1, true); blend(p, p, a1, clamp(1 - sp / 0.5, 0, 1)); }
        return 'loco';
      }
      case 'crouch': case 'crouchWalk':
        st.crouchPhase += dt * sp / stride(CROUCH, CROUCH_SPEED, sp);
        loops(p, CROUCH, CROUCH_SPEED, sp, st.crouchPhase);
        return 'crouch';
      case 'push': sample(clip(ST.push), st.keyT, p, true); return 'push';
      case 'powerSlide': sample(clip(ST.slide), st.keyT, p, true); return 'powerSlide';
      case 'jump': {
        // the push off the ground is already done when the body leaves it: start where the legs straighten
        const c = clip(ST.jumpStart); sample(c, Math.min(c.dur, 0.3 + st.keyT * 1.4), p);
        return 'jump';
      }
      case 'fall': sample(clip(ST.jump), st.keyT, p, true); return 'fall';
      case 'land': {
        // as deep as the impact was hard: a small hop barely bends the knees
        const d = clamp(((anim.impact || 0) - 3) / 9, 0.3, 1);
        loops(a4, LOCO, LOCO_SPEED, sp, st.phase);
        sample(clip(ST.land), 0.08 + st.keyT * 1.6, p); blend(p, a4, p, d);
        return 'land';
      }
      case 'landHard': sample(clip(ST.landHard), 0.05 + st.keyT * 1.2, p); return 'landHard';
      case 'vault': { const c = clip(ST.climb); sample(c, clamp(anim.k, 0, 1) * c.dur, p); return 'vault'; }
      case 'swim': {
        const c = clip(ST.swim); st.swim += dt * Math.max(0.6, sp / Math.max(0.5, speedOf(ST.swim)));
        sample(c, st.swim * c.dur, p, true); p.p[2] += WATERLINE; return 'swim';
      }
      case 'tread': sample(clip(ST.tread), st.keyT, p, true); p.p[2] += WATERLINE; return 'tread';
      // the townsfolk (SC.6, bodies.js): sitting, sitting and talking, talking on its feet, at work, carrying
      case 'sit': sample(clip(ST.sit), st.keyT, p, true); return 'sit';
      case 'sitTalk': sample(clip(ST.sitTalk), st.keyT, p, true); return 'sitTalk';
      case 'talk': sample(clip(ST.talk), st.keyT, p, true); return 'talk';
      // answering the hero (SR.3): a nod (打招呼), a shake of the head
      case 'nod': { const c = clip(ST.nod); sample(c, Math.min(c.dur, st.keyT), p); return 'nod'; }
      case 'shake': sample(clip(ST.shake), st.keyT, p, true); return 'shake';
      case 'work': sample(clip(ST.work), st.keyT, p, true); return 'work';
      case 'calm': seated(p); return 'calm';
      case 'carry': {
        const c = clip(ST.carry); st.carry = (st.carry || 0) + dt * Math.max(0.3, sp / Math.max(0.5, speedOf(ST.carry)));
        sample(c, st.carry * c.dur, p, true); return 'carry';
      }
      case 'dive': {
        // under water: the stroke kept going (slower at rest), the body pitched by additive()
        const c = clip(ST.swim); const v = Math.hypot(sp, anim.vy || 0);
        st.swim += dt * Math.max(0.45, v / Math.max(0.5, speedOf(ST.swim)));
        sample(c, st.swim * c.dur, p, true); p.p[2] += WATERLINE * 0.6; return 'dive';
      }
      default: copyPose(p, procPose); return `proc:${pose}`;
    }
  }

  /** The fight's layer on top of the base pose; returns its key ('' for none). */
  function fight(anim, p, dt) {
    const f = anim.fight; if (!f) return '';
    if (f.solved) {
      st.blowEnd = null;
      copyPose(p, f.solved);
      return f.pose === 'charge' ? 'charge' : `blow:take:${f.step}`;
    }
    const air = ['jump', 'fall'].includes(anim.pose);
    switch (f.pose) {
      case 'swing': case 'heavy': {
        if (f.take) {
          st.blowEnd = null;
          sample(motionClip(f.take, lib.bones), f.time, p);
          return `blow:take:${f.step}`;
        }
        if (f.form === 'thrust') return thrust(f, p);
        if (f.form === 'throw') return throwing(f, p);
        if (f.form === 'pistol') return pistolShot(f, p);
        if (f.form === 'bow') return bowShot(f, p);
        if (!f.anim || !lib.clips[f.anim]) return '';
        const run = tracked(f), t = run?.t ?? blowTime(f);
        st.blowEnd = f.animTo != null || f.track ? null : { name: f.anim, t };
        blowPose(f.anim, t, a1);
        if (run?.spin) spinBody(a1, run.spin);
        if (run?.up) a1.p[2] += run.up;
        // a long warning shakes the raised blade
        if (f.phase === 'windup' && f.w[0] > 0.4) shake(a1, f.u);
        if (f.strafe && !air && !f.air && (anim.speed || 0) > 0.3) {
          blend(p, p, a1, 1, UPPER);
          return `blow:${f.anim}:${f.step}:moving`;
        }
        if (air || f.air) { blend(p, p, a1, 1, UPPER); return `blow:${f.anim}:${f.step}:air`; }
        copyPose(p, a1);
        // out of the sheath: the hand goes back over the shoulder for the hilt first
        if (f.drawing > 0 && f.drawing < 0.85) blend(p, p, procPose, f.drawing < 0.6 ? 1 : (0.85 - f.drawing) / 0.25, ARMS);
        return `blow:${f.anim}:${f.step}`;
      }
      case 'charge': {
        // about to be thrown: up beside the head
        if (f.form === 'throw') return throwing(f, p);
        // a thrusting weapon holds the thrust drawn back (SC.16), trembling as the charge fills
        if (f.form === 'thrust') { const key = thrust({ phase: 'windup', u: 1, step: 0 }, p); shake(p, f.k ?? 0, f.k >= 1 ? 2.5 : 1); return `charge:${key}`; }
        // wound up where the blow it is held for begins
        const name = f.anim && lib.clips[f.anim]?.strike ? f.anim : 'Sword_Attack';
        sample(clip(name), f.animFrom ?? blowTimes(lib, name).t1 - 0.1, a1);
        shake(a1, f.k ?? 0, f.k >= 1 ? 2.5 : 1);
        copyPose(p, a1); return 'charge';
      }
      case 'roll': {
        // the tumble of the dive roll: from the hands touching down to the feet under the body
        const c = clip(ST.roll); sample(c, 0.25 + clamp(f.u, 0, 1) * 0.85, p); return 'roll';
      }
      case 'guard': case 'block': {
        if (f.board) return shieldUp(f, p);
        const c = clip(ST.guard); sample(c, 0.45, a1);
        blend(p, p, a1, 1, UPPER);
        return f.pose;
      }
      case 'hurt': {
        const front = Math.abs(f.dir ?? 0) < 1.2;
        if (front) { const c = clip(ST.hurt); sample(c, clamp(f.u, 0, 1) * c.dur, a1); blend(p, p, a1, 1); }
        return `hurt:${front ? 'front' : 'side'}`;
      }
      case 'stagger': case 'parried': {
        const c = clip(ST.stagger); sample(c, clamp(f.u, 0, 1) * c.dur, p); return f.pose;
      }
      case 'down': {
        // f.u: seconds since going down
        const c = clip(ST.down); sample(c, Math.min(c.dur, f.u * 1.1), p); return 'down';
      }
      case 'draw': copyPose(p, procPose); return 'draw';
      case 'aim': return f.form === 'bow' ? bowAim(f, p) : pistolAim(f, p);
      case 'reload': return pistolReload(f, p);
      // a spear is held ready as it strikes: low at the side, both hands on it
      case 'ready': return rig.hold === 'spear' && anim.armed !== false && !BUSY.has(anim.pose) ? thrust({ phase: 'recover', u: 1, step: 0 }, p) : '';
      default: return '';
    }
  }

  // ---------------------------------------------------------------- a thrust, posed by code (SC.16)
  // A blow with form 'thrust' has no clip: over the legs' own pose the right fist (at the butt) draws back to the
  // hip in the windup, drives forward along the line in the blow and comes back in the recovery; the weapon points
  // along the line, the left hand rides the shaft (twoHands), the chest turns into it and leans after it. The line
  // is level, or pitched (f.pitch, degrees: below 0 down, as a stab from the air); a lifting thrust (f.lift, 挑)
  // brings the tip up as it ends. Any weapon gets the same thrust: its numbers come from the blow, not the weapon.
  const dir = new THREE.Vector3(); const hand = new THREE.Vector3();
  function thrustAt(f) {
    const u = clamp(f.u ?? 0, 0, 1);
    // k: how far out the fist is (0 the guard, below 0 drawn back, 1 all the way out)
    const k = f.phase === 'windup' ? -0.35 * ease(u) : f.phase === 'active' ? -0.35 + 1.35 * (1 - (1 - u) ** 2) : 1 - ease(u);
    let pitch = (f.pitch || 0) * Math.PI / 180;
    if (f.lift) pitch += (f.phase === 'recover' ? ease(u) : f.phase === 'active' ? 0.25 * u : 0) * 0.95;
    return { k, pitch };
  }
  function thrust(f, p) {
    const { k, pitch } = thrustAt(f);
    const out = Math.max(0, k);
    if (f.deep > 0) lungeLegs(f, p);
    fk(p);
    // the chest: side-on behind the shaft, which runs past it on the right, never through it; the right shoulder comes
    // forward as the fist goes out; leaning after it
    for (const b of ['spine_01', 'spine_02']) { turn(p, I[b], ry.setFromAxisAngle(UP, -0.3 + 0.42 * k)); fk(p); }
    turn(p, I.neck_01, ry.setFromAxisAngle(UP, 0.5 - 0.5 * k)); fk(p);
    if (out > 0) { turn(p, I.spine_01, rx.setFromAxisAngle(v2.set(1, 0, 0), 0.14 * out)); fk(p); }
    // the line: ahead (+z), pitched, the point a little in toward the middle
    dir.set(0.07, Math.sin(pitch), Math.cos(pitch)).normalize();
    // the fist: at the right side, clear of it, at the guard, out along the line with the blow
    hand.copy(Wp[I.upperarm_r]); hand.x = -SIDE + 0.16 * out;
    hand.y += -0.32 + 0.16 * out; hand.z += 0.14 + 0.1 * out; hand.addScaledVector(dir, 0.4 * k);
    holdLine(p, hand, dir);
    return `thrust:${f.step}`;
  }
  const LEGS = maskOf(lib, ['thigh_l', 'thigh_r']); LEGS[PEL] = 1;
  const trunk = new THREE.Quaternion();
  /** The legs under a thrust: the recorded lunge's (gathered, driven out long, back up), as far as f.deep; the trunk stays as it was. */
  function lungeLegs(f, p) {
    const T2 = blowTimes(lib, 'Sword_Dash'); const u = clamp(f.u ?? 0, 0, 1);
    const t = f.phase === 'windup' ? T2.start + ease(u) * (T2.t1 - T2.start) : f.phase === 'active' ? T2.t1 + u * (T2.t2 - T2.t1) : T2.t2 + Math.min(0.25, u * f.w[2]);
    const w = f.deep * (f.phase === 'windup' ? ease(Math.min(1, u * 1.6)) : f.phase === 'active' ? 1 : 1 - ease(clamp((u - 0.35) / 0.65, 0, 1)));
    fk(p); trunk.copy(Wq[I.spine_01]);
    sample(clip('Sword_Dash'), t, a2);
    blend(p, p, a2, w, LEGS); // (the pelvis's place goes with it)
    fk(p);
    // part of the way down, the knees bend as much as it takes for the lower foot to stand on the ground
    p.p[2] -= Math.min(...['l', 'r'].map((s) => Math.min(Wp[I['foot_' + s]].y - FOOT_REST_H, Wp[I['ball_' + s]].y - BALL_REST_H)));
    q1.copy(Wq[PEL]).invert().multiply(trunk).normalize().toArray(p.q, I.spine_01 * 4);
  }
  const SIDE = 0.3; // m from the middle: a shaft this far out clears the hips and the chest
  // A shaft thrown overarm: carried back over the shoulder beside the head, point ahead, the other arm out before it;
  // let go, the arm follows through. The hand is empty by then (combat.js), the arm only finishes the throw.
  function throwing(f, p) {
    const u = clamp(f.u ?? 0, 0, 1), k = f.phase === 'active' ? 1 - (1 - u) ** 2 : f.phase === 'recover' ? 1 : 0;
    const low = f.phase === 'recover' ? ease(u) : 0, pitch = (f.pitch || 0) * Math.PI / 180;
    fk(p);
    for (const b of ['spine_01', 'spine_02', 'spine_03']) { turn(p, I[b], ry.setFromAxisAngle(UP, (-0.3 + 0.52 * k) * (1 - low))); fk(p); }
    turn(p, I.spine_01, rx.setFromAxisAngle(v2.set(1, 0, 0), (-0.1 + 0.3 * k) * (1 - low))); fk(p);
    turn(p, I.neck_01, ry.setFromAxisAngle(UP, (0.75 - 1.1 * k) * (1 - low))); fk(p);
    dir.set(0.05, Math.sin(pitch), Math.cos(pitch)).normalize();
    spot.copy(Wp[I.upperarm_l]).add(v1.set(0.06, 0.05 - 0.4 * k, 0.42 - 0.4 * k));
    twoBone(p, I.upperarm_l, I.lowerarm_l, I.hand_l, spot); fk(p);
    hand.copy(Wp[I.upperarm_r]); hand.x = Math.min(hand.x, -0.26) - 0.06 * (1 - k); hand.y += 0.26 - 0.1 * k - 0.6 * low; hand.z += -0.1 + 0.5 * k - 0.3 * low;
    holdLine(p, hand, dir);
    if (f.pose === 'charge') shake(p, f.k ?? 0, f.k >= 1 ? 1.5 : 0.6);
    return `throw:${f.phase || 'raised'}`;
  }
  /** The right fist to `at` (figure space), the weapon in it along `along` (a unit direction). */
  function holdLine(p, at, along) {
    twoBone(p, I.upperarm_r, I.lowerarm_r, I.hand_r, at);
    fk(p);
    v1.copy(GRIP_AX).applyQuaternion(Wq[I.hand_r]);
    turn(p, I.hand_r, q1.setFromUnitVectors(v1, along));
    fk(p);
  }

  // ---------------------------------------------------------------- a pistol, from the library's clips (SR.2)
  // The motion is the real thing (Pistol_Aim_Neutral, Pistol_Shoot, Pistol_Reload, docs/26 §1): over the legs'
  // own steps (the upper body only), so the hero walks while aiming. Code only tilts the chest to the aim's pitch
  // (up and down; the body already faces the crosshair) and brings the gun up over the raise (k 0..1).
  function tiltChest(p, pitch) {
    for (const b of ['spine_02', 'spine_03']) { fk(p); turn(p, I[b], rx.setFromAxisAngle(v2.set(1, 0, 0), -pitch / 2)); }
    fk(p);
  }
  // the aim clip holds the barrel this far (radians) above level: the chest takes it off, so the barrel is on the
  // crosshair's line (measured on the clip; test/act-looks holds it within a few degrees)
  const PISTOL_HIGH = 0.18;
  // over the legs, the trunk keeps the clip's own bearing (k: how much): a crouch or a stride tips the hips, and
  // the arms and the gun would tip with them off the aim
  const qClip = new THREE.Quaternion(); const qFix = new THREE.Quaternion(); const qInv = new THREE.Quaternion(); const qNone = new THREE.Quaternion();
  function upperOver(p, c, k) {
    fk(c); qClip.copy(Wq[PEL]);
    blend(p, p, c, k, UPPER);
    fk(p); qFix.copy(qClip).multiply(qInv.copy(Wq[PEL]).invert());
    turn(p, I.spine_01, qFix.slerp(qNone, 1 - k)); fk(p);
  }
  function pistolAim(f, p) {
    sample(clip('Pistol_Aim_Neutral'), 0, a1); tiltChest(a1, (f.pitch || 0) * Math.PI / 180 - PISTOL_HIGH);
    upperOver(p, a1, ease(clamp(f.k ?? 1, 0, 1)));
    return 'pistol:aim';
  }
  // the shot: the clip through the blow's windup, ball and recovery, at the aim's pitch
  function pistolShot(f, p) {
    const [W, A, R] = f.w; const u = clamp(f.u ?? 0, 0, 1);
    const t = f.phase === 'windup' ? u * W : f.phase === 'active' ? W + u * A : W + A + u * R;
    const c = clip('Pistol_Shoot'); sample(c, Math.min(c.dur, t * c.dur / (W + A + R)), a1);
    tiltChest(a1, (f.pitch || 0) * Math.PI / 180 - PISTOL_HIGH);
    upperOver(p, a1, 1);
    return 'pistol:shot';
  }
  // reloading (u 0..1): the clip, its whole length over the reload
  function pistolReload(f, p) {
    const c = clip('Pistol_Reload'); sample(c, clamp(f.u ?? 0, 0, 1) * c.dur, a1);
    upperOver(p, a1, 1);
    return 'pistol:reload';
  }

  // ---------------------------------------------------------------- a bow, posed by code
  // Over the legs' own steps, as a gun is: side-on, the left arm out along the line of sight with the bow upright in the
  // fist, the right hand on the string, back to the cheek as it is drawn. The string and the arrow on it are gear.js's.
  const mx = new THREE.Matrix4(); const vx = new THREE.Vector3(); const vz = new THREE.Vector3(); const spot = new THREE.Vector3(); const qh = new THREE.Quaternion();
  /** Hand i's fingers along `dir`, its thumb up (rolled by `cant`). */
  function handAlong(p, i, cant) {
    fk(p); vz.set(Math.sin(cant), Math.cos(cant), 0).addScaledVector(dir, -dir.y * Math.cos(cant)).normalize(); vx.crossVectors(dir, vz);
    mx.makeBasis(vx, dir, vz); turn(p, i, qh.setFromRotationMatrix(mx).multiply(q2.copy(Wq[i]).invert())); fk(p);
  }
  function archer(p, pitch, back, k) {
    sample(clip('Pistol_Aim_Neutral'), 0, a1);
    for (const b of ['spine_01', 'spine_02', 'spine_03']) { fk(a1); turn(a1, I[b], ry.setFromAxisAngle(UP, -0.24)); }
    fk(a1); turn(a1, I.neck_01, ry.setFromAxisAngle(UP, 0.6));
    tiltChest(a1, pitch * 0.55 - PISTOL_HIGH);
    dir.set(0, Math.sin(pitch), Math.cos(pitch));
    // the bow arm: from its shoulder nearly straight, a little in toward the line of sight
    spot.copy(Wp[I.upperarm_l]).addScaledVector(dir, ARM_L * 0.96); spot.x *= 0.45; spot.y += 0.04;
    twoBone(a1, I.upperarm_l, I.lowerarm_l, I.hand_l, spot); handAlong(a1, I.hand_l, 0.16);
    // the other hand's fingers on the string, on the same line
    spot.copy(Wp[I.hand_l]).addScaledVector(dir, GRIP.along - back - GRIP.along * 1.1);
    twoBone(a1, I.upperarm_r, I.lowerarm_r, I.hand_r, spot); handAlong(a1, I.hand_r, 0.16);
    upperOver(p, a1, k);
  }
  function bowAim(f, p) {
    const pull = clamp(f.draw || 0, 0, 1);
    archer(p, (f.pitch || 0) * Math.PI / 180, rig.bow ? rig.bow(pull, true) : .2 + .4 * pull, ease(clamp(f.k ?? 1, 0, 1)));
    if (pull >= 1) shake(p, 1, 0.5);
    return 'bow:aim';
  }
  // loosed: the string forward at once, the hand still at the cheek, then down to the next arrow
  function bowShot(f, p) {
    const u = clamp(f.u ?? 0, 0, 1);
    rig.bow?.(f.phase === 'windup' ? 0.9 : 0, f.phase === 'windup');
    archer(p, (f.pitch || 0) * Math.PI / 180, .62 - (f.phase === 'recover' ? .3 * ease(u) : 0), 1);
    return 'bow:shot';
  }
  // the shield held up before the chest, the weapon arm behind it
  function shieldUp(f, p) {
    sample(clip('Idle_Shield_Loop'), 0.3, a1);
    fk(a1);
    const kick = f.pose === 'block' ? 0.1 * (1 - clamp(f.u ?? 1, 0, 1)) : 0;
    spot.copy(Wp[I.spine_03]).add(v1.set(0.12, 0.06, 0.42 - kick));
    twoBone(a1, I.upperarm_l, I.lowerarm_l, I.hand_l, spot);
    dir.set(-0.95, 0.3, 0.1).normalize(); handAlong(a1, I.hand_l, 0);
    upperOver(p, a1, 1);
    return f.pose === 'block' ? 'block' : 'guard';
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
    if (key.startsWith('thrust:')) return prev.startsWith('thrust:') ? 0.02 : 0.07;
    if (key === 'pistol:shot' || key === 'pistol:aim') return 0.08;
    if (key === 'bow:shot') return 0.02; if (key === 'bow:aim') return 0.1;
    if (key === 'pistol:reload') return 0.15;
    if (key.startsWith('hurt') || key === 'block') return 0.05;
    if (key.startsWith('throw:')) return key === 'throw:active' ? 0.03 : 0.12;
    if (key === 'roll') return 0.06;
    if (key === 'land' || key === 'landHard') return 0.06;
    if (key === 'jump') return 0.1;
    if (key === 'guard') return 0.1;
    if (key === 'charge') return 0.12;
    if (prev.startsWith('tail:')) return 0.3;
    if (prev.startsWith('blow:') && key === 'loco') return st.blowEnd ? 0.32 : 0.55; // the blade is brought back, slowly enough not to be taken for one more cut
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
    // under water: nose down diving, head up rising (controller.js: anim.pitch; the swim clip is already a flat crawl)
    st.pitch += ((key === 'dive' ? anim.pitch || 0 : 0) - st.pitch) * (1 - Math.exp(-dt * 6));
    if (Math.abs(st.pitch) > 1e-3) { turn(p, PEL, rx.setFromAxisAngle(v2.set(1, 0, 0), st.pitch)); fk(p); }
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
  // Sitting on the ground with the legs crossed, the hands on the knees, breathing slowly (mods/calm.js). No clip has it.
  const point = (p, from, to, at) => { fk(p); v1.copy(Wp[to]).sub(Wp[from]).normalize(); v2.copy(at).sub(Wp[from]).normalize(); turn(p, from, q1.setFromUnitVectors(v1, v2)); };
  function seated(p) {
    sample(clip(LOCO[0]), 0, p); fk(p);
    const breath = Math.sin(st.keyT * 1.5) * 0.5 + 0.5;
    v1.set(0, 0.13 - (Wp[I.thigh_l].y + Wp[I.thigh_r].y) / 2, 0).applyQuaternion(rootInv);
    p.p[0] += v1.x; p.p[1] += v1.y; p.p[2] += v1.z;
    for (const [s, x] of [['l', 1], ['r', -1]]) {
      const [th, ca, fo] = [I[`thigh_${s}`], I[`calf_${s}`], I[`foot_${s}`]];
      fk(p); point(p, th, ca, spot.set(Wp[th].x + x * 0.3, 0.17, Wp[th].z + 0.34));
      fk(p); point(p, ca, fo, spot.set(-x * 0.1, 0.09, Wp[th].z + (s === 'l' ? 0.36 : 0.27)));
      fk(p); point(p, fo, I[`ball_${s}`], spot.set(Wp[fo].x - x * 0.12, 0.06, Wp[fo].z + 0.03));
    }
    fk(p); turn(p, I.spine_02, q1.setFromAxisAngle(v3.set(1, 0, 0), 0.05 + breath * 0.03));
    fk(p); turn(p, I.neck_01, q1.setFromAxisAngle(v3.set(1, 0, 0), 0.14));
    for (const s of ['l', 'r']) {
      fk(p); spot.copy(Wp[I[`calf_${s}`]]); spot.y += 0.09; spot.z -= 0.03;
      twoBone(p, I[`upperarm_${s}`], I[`lowerarm_${s}`], I[`hand_${s}`], spot);
    }
    fk(p);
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

  // ---------------------------------------------------------------- carrying it, no blow on (looks.js hold)
  // The clips were recorded with a sword in the hand: a bow or a long shaft held their way goes through the body. The
  // carrying hand is moved out to the side, over the legs' own steps and the arm's own swing, and turned so the thing
  // points where it is carried: a bow along the leg, a spear up and ahead (lower at a run), a staff like a walking stick.
  const CARRY = {
    bow: { hand: 'l', x: 0.36, y: 0.93, z: 0.05, tilt: [0.42, 0.3], swing: 0.3 },
    spear: { hand: 'r', x: 0.36, y: 0.98, z: 0.1, tilt: [1.12, 0.32], swing: 0.3 },
    staff: { hand: 'r', x: 0.4, y: 1, z: 0.16, tilt: [1.4, 0.62], swing: 0.35 },
  };
  const thumb = new THREE.Vector3(), aim3 = new THREE.Vector3();
  /** Hand i's thumb along `up` (what it holds runs that way), its fingers as near to `along` as that allows. */
  function handTo(p, i, along, up) {
    fk(p); vz.copy(up).normalize(); aim3.copy(along).addScaledVector(vz, -along.dot(vz)).normalize(); vx.crossVectors(aim3, vz);
    mx.makeBasis(vx, aim3, vz); turn(p, i, qh.setFromRotationMatrix(mx).multiply(q2.copy(Wq[i]).invert())); fk(p);
  }
  function carrying(anim, p, dt, busy) {
    const C = CARRY[rig.hold], want = C && anim.armed !== false && !busy && !BUSY.has(anim.pose) && anim.pose !== 'calm' ? 1 : 0;
    st.hold = (st.hold || 0) + (want - (st.hold || 0)) * (1 - Math.exp(-dt * 14));
    if (!C || st.hold < 0.02) return;
    fk(p); copyPose(a4, p);
    const s = C.hand === 'l' ? 1 : -1, i = I['hand_' + C.hand], low = Wp[PEL].y - 0.92, fast = clamp((anim.speed || 0) / 4.5, 0, 1);
    const sway = clamp(Wp[i].z, -0.4, 0.4) * C.swing;
    spot.set(s * C.x, C.y + low, C.z + sway);
    twoBone(a4, I['upperarm_' + C.hand], I['lowerarm_' + C.hand], i, spot);
    const t = C.tilt[0] + (C.tilt[1] - C.tilt[0]) * fast;
    thumb.set(s * 0.06, Math.sin(t), Math.cos(t)); v1.set(s * 0.25, -0.6, 0.5);
    handTo(a4, i, v1, thumb);
    blend(p, p, a4, st.hold, C.hand === 'l' ? ARM.l : ARM.r);
  }

  // ---------------------------------------------------------------- the second hand on a long weapon (SC.8)
  // a weapon held in two hands (gear.js sets rig.grip2: how far along it from the right fist): while it is
  // drawn and the hands are free (not climbing, swimming, rolling, down), the left arm reaches the grip
  const GRIP_AX = new THREE.Vector3(...GRIP.axis); const grip = new THREE.Vector3();
  fk(rest); const ARM_L = Wp[I.lowerarm_l].distanceTo(Wp[I.upperarm_l]) + Wp[I.hand_l].distanceTo(Wp[I.lowerarm_l]);
  const BUSY = new Set(['hang', 'shimmy', 'climb', 'climbIdle', 'climbUp', 'swim', 'dive', 'pull', 'push', 'ledge']);
  function twoHands(anim, p, dt) {
    const fp = anim.fight?.pose;
    // (one hand carries it until there is a fight; thrown, it leaves both)
    const both = rig.hold ? !!fp && anim.fight.form !== 'throw' : true;
    const want = rig.grip2 > 0 && both && anim.armed !== false && !BUSY.has(anim.pose) && !['roll', 'down', 'stagger', 'gone'].includes(fp) ? 1 : 0;
    st.two = (st.two || 0) + (want - (st.two || 0)) * (1 - Math.exp(-dt * (rig.hold ? 20 : 12)));
    if (st.two < 0.02) return;
    fk(p);
    const hr = I.hand_r; const hl = I.hand_l;
    // in a thrust (SC.16) the front hand slides along the shaft: as far up it as grip2, or as far as the left
    // arm reaches
    const ax = v2.copy(GRIP_AX).applyQuaternion(Wq[hr]); const sh = Wp[I.upperarm_l];
    const fg = anim.fight;
    let along = rig.grip2;
    if (fg?.form) for (; along > 0.08; along -= 0.02) if (grip.copy(ax).multiplyScalar(along).add(Wp[hr]).distanceTo(sh) <= ARM_L * 0.97) break;
    grip.copy(ax).multiplyScalar(along).add(Wp[hr]);
    Tg.copy(Wp[hl]).lerp(grip, st.two);
    twoBone(p, I.upperarm_l, I.lowerarm_l, hl, Tg);
    fk(p);
  }

  // ---------------------------------------------------------------- tint
  let tintK = 0; let tintColor = new THREE.Color(0, 0, 0);
  function tint(hex, k) {
    if (k === tintK && (k === 0 || tintColor.getHex() === new THREE.Color(hex).getHex())) return;
    tintK = k; tintColor = new THREE.Color(hex);
    for (const m of rig.mats) m.emissive?.copy(tintColor).multiplyScalar(k);
  }

  st.time = 0;
  st.recoverGrip = st.restGrip = null;
  const fresh = { ...st, fit: { ...st.fit } };
  function writeBones(p) {
    for (let i = 0; i < n; i++) rig.bones[i].quaternion.fromArray(p.q, i * 4);
    rig.bones[PEL].position.fromArray(p.p);
  }
  return {
    root: rig.root, rig, tint,
    /** Back to the start: standing still, no fade, no blow running on (the move bench replays from here). */
    reset() {
      Object.assign(st, { ...fresh, two: 0, fit: { ...fresh.fit }, fade: null, tail: null, blowEnd: null, lastFight: null, key: '', keyT: 0, time: 0 });
      copyPose(st.last, rest); man.reset();
    },
    /** A clip as it was recorded, at t seconds (looped), on the bones; nothing else. */
    showClip(name, t) {
      const c = clip(name); sample(c, t, out, true); writeBones(out); fk(out);
      if (rig.inHand) { rig.inHand.visible = true; rig.onBack.visible = false; if (rig.onHip) rig.onHip.visible = false; }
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
      if (rig.bow && anim.fight?.form !== 'bow') rig.bow(0, false);
      const fk2 = fight(anim, out, dt);
      // a blow just ended standing still: its clip's own recovery runs on until the figure does something. One cut out of a
      // longer clip has none: what comes after it there is the next blow of that clip, a blade going through air for nothing.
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
        // Settle from the last running stride before contact. Don't carry braking
        // lean or the strafe twist into the authored full-body weight transfer.
        const dur = f?.planted && !prevKey.includes('|blow:') ? Math.min(0.12, f.w[0]) :
          fadeOf(fk2 || key, (prevKey.split('|')[1] || prevKey.split('|')[0] || ''));
        st.fade = prevKey ? { t: 0, dur } : null;
        copyPose(st.fadeFrom, st.last);
        if (key !== prevKey.split('|')[0]) st.keyT = 0;
        st.key = full;
      }
      if (f?.solved) st.fade = null;
      if (st.fade) {
        st.fade.t += dt;
        const u = st.fade.t / st.fade.dur;
        if (u >= 1) st.fade = null; else blend(out, st.fadeFrom, out, ease(u));
      }
      if (!f?.take && !f?.solved) additive(anim, out, f?.planted ? fk2 : key, dt);
      const pair = rig.grip2 && rig.edge && rig.heldParts && (rig.heldLook?.boundMoves || rig.heldLook?.edge || f?.solved) && anim.armed !== false &&
        !BUSY.has(anim.pose) && f?.form !== 'throw' && !['roll','gone','down'].includes(f?.pose);
      if (!f?.solved && !pair) carrying(anim, out, dt, !!fk2 || !!st.tail);
      copyPose(st.last, out);
      if (!f?.solved) fitLegs(anim, out, env, dt);
      if (!f?.take && !f?.solved && !pair) twoHands(anim, out, dt);
      if (!f?.solved) opts.layer?.({ p: out, I, Wp, Wq, restW, fk, turn, twoBone, handTo, copyPose, blend }, anim, dt); // a body's own work on top (soldier.js)
      if (f?.solved) st.recoverGrip = rig.edge;
      else if (!st.fade && !st.tail) st.recoverGrip = null;
      st.restGrip = pair || (env?.phys && rig.edge && anim.armed && !rig.grip2 && (!f || f.pose === 'ready'))
        ? fitRestGrip(out,lib,rig,env || {},dt,st.restGrip,f?.solved,st.recoverGrip === rig.edge) : null;
      if (rig.heldParts) rig.inHand.rotation.y = f?.solved?.roll ?? st.restGrip?.roll ?? 0;
      writeBones(out);
      rig.root.visible = f?.pose !== 'gone';
      // the blade in the hand or on the back (reaching back for it, still on the back)
      if (rig.inHand) { const held = anim.armed !== false && !(f?.drawing > 0 && f.drawing < 0.5); rig.inHand.visible = held; if (rig.inFist) rig.inFist.visible = held; if (rig.onArm) { const on = held && !anim.slung; rig.onArm.visible = on; rig.slung.visible = !on; } if (rig.onBack) rig.onBack.visible = !held; if (rig.onHip) rig.onHip.visible = !held; } // a pistol has no place on the back (found on the fight's stage, SU.19)
      fk(out);
    },
  };
}
