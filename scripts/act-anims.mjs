// Builds src/act/anim/ual.json from the Universal Animation Library 1 and 2
// (Quaternius, CC0): the skeleton (main bones only, no fingers), the clips the
// runtime uses, sampled at 30 fps and packed as 16-bit numbers, and for each
// clip how far its root travels (from the root-motion export) and, for the
// blows, when the right hand moves fastest (the strike). The game takes the
// timing and the travel of its moves from these numbers.
//
//   node scripts/act-anims.mjs <dir>     <dir> holds UAL1_Standard.glb, UAL1_Standard_RM.glb,
//                                        UAL2_Standard.glb, UAL2_Standard_RM.glb and
//                                        Rig_Medium_CombatMelee.glb
// The packs: https://quaternius.itch.io/universal-animation-library and
// https://quaternius.itch.io/universal-animation-library-2 (the free "Standard" zips;
// the .glb files are in their Unreal-Godot folders); the melee clips the UAL lacks
// (two-handed, more one-handed, blocks) from KayKit Character Animations 1.1 by Kay
// Lousberg (CC0, https://kaylousberg.itch.io/kaykit-character-animations, the free zip:
// Animations/gltf/Rig_Medium/Rig_Medium_CombatMelee.glb), retargeted onto the UAL
// skeleton (see retargetKayKit). See docs/14, sections 13 and 16.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';

const FPS = 30;
const KEEP = ['root', 'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head',
  'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r',
  'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r'];
const CLIPS = {
  UAL1: ['Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Crouch_Idle_Loop', 'Crouch_Fwd_Loop',
    'Jump_Start', 'Jump_Loop', 'Jump_Land', 'Roll', 'Swim_Fwd_Loop', 'Swim_Idle_Loop', 'Push_Loop',
    'Hit_Chest', 'Hit_Head', 'Death01', 'Sword_Attack', 'Sword_Idle', 'Punch_Jab', 'Punch_Cross'],
  UAL2: ['ClimbUp_1m', 'Hit_Knockback', 'Idle_Shield_Break', 'LayToIdle', 'Slide_Loop',
    'Sword_Block', 'Sword_Dash', 'Sword_Heavy_Combo', 'Sword_Regular_A', 'Sword_Regular_A_Rec',
    'Sword_Regular_B', 'Sword_Regular_B_Rec', 'Sword_Regular_C', 'NinjaJump_Land',
    'Idle_Shield_Loop', 'Shield_Dash', 'Shield_OneShot', 'Sword_Regular_Combo', 'Melee_Hook', 'Melee_Hook_Rec',
    'TreeChopping_Loop', 'OverhandThrow'],
};

// KayKit melee clips: the name in the pack and the name in the library
const KAYKIT = {
  file: 'Rig_Medium_CombatMelee.glb',
  clips: {
    Melee_2H_Idle: 'KK_2H_Idle', Melee_2H_Attack_Chop: 'KK_2H_Chop', Melee_2H_Attack_Slice: 'KK_2H_Slice',
    Melee_2H_Attack_Spin: 'KK_2H_Spin', Melee_2H_Attack_Stab: 'KK_2H_Stab',
    Melee_1H_Attack_Chop: 'KK_1H_Chop', Melee_1H_Attack_Jump_Chop: 'KK_1H_JumpChop',
    Melee_1H_Attack_Slice_Diagonal: 'KK_1H_Diagonal', Melee_1H_Attack_Slice_Horizontal: 'KK_1H_Horizontal',
    Melee_1H_Attack_Stab: 'KK_1H_Stab', Melee_Block: 'KK_Block', Melee_Blocking: 'KK_Blocking', Melee_Block_Hit: 'KK_BlockHit',
  },
};

function readGlb(file) {
  const buf = fs.readFileSync(file);
  const jlen = buf.readUInt32LE(12);
  const j = JSON.parse(buf.subarray(20, 20 + jlen).toString('utf8'));
  const binStart = 20 + jlen + 8;
  const acc = (i) => {
    const a = j.accessors[i]; const bv = j.bufferViews[a.bufferView];
    const n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
    if (a.componentType !== 5126 || a.sparse) throw new Error(`accessor ${i}: only plain floats`);
    const off = binStart + (bv.byteOffset || 0) + (a.byteOffset || 0);
    const stride = bv.byteStride || n * 4;
    const out = new Float32Array(a.count * n);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = buf.readFloatLE(off + k * stride + c * 4);
    return out;
  };
  return { j, acc };
}

/** A channel sampled at time t (linear; rotations nlerped the short way). */
function sampler(times, vals, n) {
  return (t) => {
    let i = 0; while (i < times.length - 2 && times[i + 1] <= t) i++;
    const u = times.length < 2 ? 0 : Math.max(0, Math.min(1, (t - times[i]) / (times[i + 1] - times[i] || 1)));
    const a = vals.subarray(i * n, i * n + n); const b = vals.subarray(Math.min(times.length - 1, i + 1) * n, Math.min(times.length - 1, i + 1) * n + n);
    let s = 1; if (n === 4 && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0) s = -1;
    const o = Array.from({ length: n }, (_, c) => a[c] + (s * b[c] - a[c]) * u);
    if (n === 4) { const l = Math.hypot(...o); return o.map((v) => v / l); }
    return o;
  };
}

const unpack = (b64) => { const b = Buffer.from(b64, 'base64'); return new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const pack = (arr, scale) => Buffer.from(new Int16Array(arr.map((v) => Math.max(-32767, Math.min(32767, Math.round(v * scale))))).buffer).toString('base64');

function main() {
  const dir = process.argv[2];
  if (!dir) { console.error('usage: node scripts/act-anims.mjs <dir with UAL1_Standard.glb ...>'); process.exit(1); }
  const out = { source: 'Universal Animation Library 1 and 2 by Quaternius (quaternius.com), CC0 1.0', fps: FPS, rotScale: 32767, posScale: 10000, rmScale: 1000, bones: [], clips: {} };
  let skeleton = null;
  for (const [pack_, names] of Object.entries(CLIPS)) {
    const { j, acc } = readGlb(path.join(dir, `${pack_}_Standard.glb`));
    const rm = readGlb(path.join(dir, `${pack_}_Standard_RM.glb`));
    const idx = Object.fromEntries(j.nodes.map((n, i) => [n.name, i]));
    const parentOf = {}; j.nodes.forEach((n, i) => (n.children || []).forEach((c) => { parentOf[c] = i; }));
    if (!skeleton) {
      skeleton = KEEP.map((name) => {
        const n = j.nodes[idx[name]]; if (!n) throw new Error(`no bone ${name}`);
        const p = j.nodes[parentOf[idx[name]]]?.name;
        return { name, parent: KEEP.indexOf(p), t: (n.translation || [0, 0, 0]).map((v) => +v.toFixed(5)), r: (n.rotation || [0, 0, 0, 1]).map((v) => +v.toFixed(6)) };
      });
      out.bones = skeleton;
    }
    for (const name of names) {
      const a = j.animations.find((x) => x.name === name); if (!a) throw new Error(`no clip ${name} in ${pack_}`);
      const ch = {};
      for (const c of a.channels) {
        const node = j.nodes[c.target.node].name; if (!KEEP.includes(node)) continue;
        const s = a.samplers[c.sampler]; const n = c.target.path === 'rotation' ? 4 : 3;
        if (c.target.path === 'scale') continue;
        ch[`${node}.${c.target.path}`] = { times: acc(s.input), f: sampler(acc(s.input), acc(s.output), n) };
      }
      const dur = Math.max(...Object.values(ch).map((c) => c.times[c.times.length - 1]));
      const frames = Math.max(2, Math.round(dur * FPS) + 1);
      const rot = []; const pel = [];
      for (let k = 0; k < frames; k++) {
        const t = Math.min(dur, k / FPS);
        for (const b of skeleton) rot.push(...(ch[`${b.name}.rotation`]?.f(t) || b.r));
        pel.push(...(ch['pelvis.translation']?.f(t) || skeleton[1].t));
      }
      // root motion: the root's translation in the root-motion export
      const ra = rm.j.animations.find((x) => x.name === name);
      const rch = ra.channels.find((c) => rm.j.nodes[c.target.node].name === 'root' && c.target.path === 'translation');
      const rf = rch ? sampler(rm.acc(ra.samplers[rch.sampler].input), rm.acc(ra.samplers[rch.sampler].output), 3) : () => [0, 0, 0];
      const r0 = rf(0); const rmv = [];
      for (let k = 0; k < frames; k++) { const v = rf(Math.min(dur, k / FPS)); rmv.push(v[0] - r0[0], v[1] - r0[1], v[2] - r0[2]); }
      out.clips[name] = { frames, dur: +dur.toFixed(4), rot: pack(rot, out.rotScale), pel: pack(pel, out.posScale), rm: pack(rmv, out.rmScale) };
    }
  }
  // the KayKit clips, onto the same skeleton
  const kk = retargetKayKit(path.join(dir, KAYKIT.file), KAYKIT.clips, skeleton);
  for (const [name, c] of Object.entries(kk)) {
    out.clips[name] = { frames: c.frames, dur: +c.dur.toFixed(4), rot: pack(c.rot, out.rotScale), pel: pack(c.pel, out.posScale), rm: pack(new Array(c.frames * 3).fill(0), out.rmScale) };
  }
  out.source += '; the KK_ clips: KayKit Character Animations 1.1 by Kay Lousberg (kaylousberg.com), CC0 1.0, retargeted';
  analyse(out);
  const file = new URL('../src/act/anim/ual.json', import.meta.url);
  fs.writeFileSync(file, `${JSON.stringify(out)}\n`);
  const size = fs.statSync(file).size;
  console.log(`${Object.keys(out.clips).length} clips, ${out.bones.length} bones, ${(size / 1024).toFixed(0)} KB -> src/act/anim/ual.json`);
  for (const [k, c] of Object.entries(out.clips)) console.log(`${k.padEnd(22)} ${c.dur.toFixed(2)} s  travel ${c.travel.toFixed(2)} m${c.strike ? `  strike ${c.strike.peak.toFixed(2)} s (${c.strike.from.toFixed(2)}–${c.strike.to.toFixed(2)}) ${c.strike.hand}` : ''}`);
}

// the blows: clips a weapon (combat.js) plays as an attack; their strike is measured
const BLOWS = /^(Sword_(Regular_[ABC]$|Dash|Attack|Heavy)|Punch_|Melee_Hook$|TreeChopping_Loop|Shield_Dash|KK_(1H|2H)_(?!Idle))/;
// the striking hand where the fastest one is not it (the shield charge: the sword arm swings back as the shield goes in)
const STRIKE_HAND = { Shield_Dash: 'l' };

/** Per clip: how far the root travels forward; for the blows, when a hand moves fastest (whichever hand strikes). */
function analyse(out) {
  const bones = out.bones.map((b) => { const o = new THREE.Object3D(); o.position.fromArray(b.t); o.quaternion.fromArray(b.r); return o; });
  out.bones.forEach((b, i) => { if (b.parent >= 0) bones[b.parent].add(bones[i]); });
  // a point just past each fist (where a blade's grip or a knuckle is)
  const tips = ['hand_r', 'hand_l'].map((h) => { const o = new THREE.Object3D(); o.position.set(0, 0.12, 0); bones[KEEP.indexOf(h)].add(o); return o; });
  // the KayKit blows hold a weapon the animator's way (see retargetKayKit): their strike is the weapon's
  // tip (0.9 m up a weapon in the right fist, rig.js GRIP), not a hand
  const blade = new THREE.Object3D(); blade.position.set(0, 0.085, 0.9); bones[KEEP.indexOf('hand_r')].add(blade);
  for (const [name, c] of Object.entries(out.clips)) {
    const rot = unpack(c.rot); const pel = unpack(c.pel); const rm = unpack(c.rm);
    c.travel = +(rm[(c.frames - 1) * 3 + 2] / out.rmScale).toFixed(3);
    if (!BLOWS.test(name)) continue;
    const pos = [[], []];
    for (let k = 0; k < c.frames; k++) {
      bones.forEach((b, i) => b.quaternion.set(...[0, 1, 2, 3].map((q) => rot[(k * bones.length + i) * 4 + q] / out.rotScale)));
      bones[1].position.set(pel[k * 3] / out.posScale, pel[k * 3 + 1] / out.posScale, pel[k * 3 + 2] / out.posScale);
      bones[0].updateMatrixWorld(true);
      tips.forEach((t, h) => pos[h].push((name.startsWith('KK_') && h === 0 ? blade : t).getWorldPosition(new THREE.Vector3())));
    }
    const speeds = pos.map((ps) => ps.map((p, k) => (k ? p.distanceTo(ps[k - 1]) * out.fps : 0)));
    // the striking hand: the one that moves fastest (the right for a blade; a jab may be the left)
    const top = speeds.map((sp) => Math.max(...sp));
    const hand = name.startsWith('KK_') ? 0 : STRIKE_HAND[name] ? (STRIKE_HAND[name] === 'l' ? 1 : 0) : top[1] > top[0] * 1.15 ? 1 : 0; const sp = speeds[hand];
    let peak = 1; for (let k = 1; k < sp.length; k++) if (sp[k] > sp[peak]) peak = k;
    let from = peak; while (from > 1 && sp[from - 1] > sp[peak] * 0.5) from--;
    let to = peak; while (to < sp.length - 1 && sp[to + 1] > sp[peak] * 0.5) to++;
    c.strike = { peak: +(peak / out.fps).toFixed(3), from: +(from / out.fps).toFixed(3), to: +(to / out.fps).toFixed(3), speed: +sp[peak].toFixed(2), hand: hand ? 'l' : 'r' };
  }
}

/**
 * KayKit clips onto the UAL skeleton. Both rigs are put in the same T-pose (the KayKit rest is
 * one; the UAL rest has its spine, arms and legs turned to the KayKit directions); each frame a
 * mapped bone gets the target T-pose's world rotation turned by the source bone's own turn from
 * its T-pose (so a raised arm is raised the same way on both, whatever their rest poses). The
 * hips move as far as the source's, scaled by leg length. The hands are then turned so that the
 * runtime's grip (rig.js GRIP: the weapon along the hand's +z, the grip along its +y) holds the
 * weapon where the KayKit hand slot holds it: the weapon is the animator's, not ours.
 */
function retargetKayKit(file, names, skeleton) {
  const { j, acc } = readGlb(file);
  const N = j.nodes; const par = {}; N.forEach((n, i) => (n.children || []).forEach((c) => { par[c] = i; }));
  const idx = Object.fromEntries(N.map((n, i) => [n.name, i]));
  const order = []; const seen = new Set();
  const visit = (i) => { if (seen.has(i)) return; if (par[i] !== undefined) visit(par[i]); seen.add(i); order.push(i); };
  N.forEach((_, i) => visit(i));
  const V = (a) => new THREE.Vector3(...a); const Qt = (a) => new THREE.Quaternion(...a);
  // every node's world position and rotation at clip time t (rest where not animated)
  function src(anim, t) {
    const L = N.map((n) => ({ t: V(n.translation || [0, 0, 0]), r: Qt(n.rotation || [0, 0, 0, 1]), s: V(n.scale || [1, 1, 1]) }));
    if (anim) {
      for (const ch of anim.channels) {
        const path_ = ch.target.path; if (path_ === 'weights') continue;
        const smp = anim.samplers[ch.sampler]; const n = path_ === 'rotation' ? 4 : 3;
        const v = sampler(acc(smp.input), acc(smp.output), n)(t); const d = L[ch.target.node];
        if (path_ === 'rotation') d.r.set(...v); else if (path_ === 'translation') d.t.set(...v); else d.s.set(...v);
      }
    }
    const M = []; const W = [];
    for (const i of order) {
      const m = new THREE.Matrix4().compose(L[i].t, L[i].r, L[i].s);
      M[i] = par[i] !== undefined ? M[par[i]].clone().multiply(m) : m;
      const p = new THREE.Vector3(); const q = new THREE.Quaternion(); M[i].decompose(p, q, new THREE.Vector3()); W[i] = { p, q };
    }
    return W;
  }
  const B = skeleton; const tix = Object.fromEntries(B.map((b, i) => [b.name, i]));
  function fk(L, pel) {
    const W = [];
    for (let i = 0; i < B.length; i++) {
      const t = i === tix.pelvis && pel ? pel : V(B[i].t);
      W[i] = B[i].parent < 0 ? { p: t.clone(), q: L[i].clone() } : { p: t.clone().applyQuaternion(W[B[i].parent].q).add(W[B[i].parent].p), q: W[B[i].parent].q.clone().multiply(L[i]) };
    }
    return W;
  }
  const MAP = { pelvis: 'hips', spine_01: 'spine', spine_03: 'chest', Head: 'head', upperarm_l: 'upperarm.l', lowerarm_l: 'lowerarm.l', hand_l: 'hand.l', upperarm_r: 'upperarm.r', lowerarm_r: 'lowerarm.r', hand_r: 'hand.r', thigh_l: 'upperleg.l', calf_l: 'lowerleg.l', foot_l: 'foot.l', ball_l: 'toes.l', thigh_r: 'upperleg.r', calf_r: 'lowerleg.r', foot_r: 'foot.r', ball_r: 'toes.r' };
  // the bones turned to the source T-pose: [target bone, its child joint, source bone, its child joint]
  const ALIGN = [['spine_01', 'spine_03', 'spine', 'chest'], ['spine_03', 'Head', 'chest', 'head'],
    ['upperarm_l', 'lowerarm_l', 'upperarm.l', 'lowerarm.l'], ['lowerarm_l', 'hand_l', 'lowerarm.l', 'wrist.l'],
    ['upperarm_r', 'lowerarm_r', 'upperarm.r', 'lowerarm.r'], ['lowerarm_r', 'hand_r', 'lowerarm.r', 'wrist.r'],
    ['thigh_l', 'calf_l', 'upperleg.l', 'lowerleg.l'], ['calf_l', 'foot_l', 'lowerleg.l', 'foot.l'],
    ['thigh_r', 'calf_r', 'upperleg.r', 'lowerleg.r'], ['calf_r', 'foot_r', 'lowerleg.r', 'foot.r']];
  const sT = src(null, 0);
  // both face +z: turn the source round if its toes point the other way
  const face = new THREE.Quaternion().setFromAxisAngle(V([0, 1, 0]), sT[idx['toes.l']].p.z > sT[idx['foot.l']].p.z ? 0 : Math.PI);
  const at = (W, name) => ({ p: W[idx[name]].p.clone().applyQuaternion(face), q: face.clone().multiply(W[idx[name]].q) });
  const tL = B.map((b) => Qt(b.r));
  for (const [tb, tc, sb, sc] of ALIGN) {
    const W = fk(tL); const i = tix[tb];
    const have = W[tix[tc]].p.clone().sub(W[i].p).normalize(); const want = at(sT, sc).p.sub(at(sT, sb).p).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(have, want);
    tL[i] = W[B[i].parent].q.clone().invert().multiply(turn).multiply(W[i].q).normalize();
  }
  const tT = fk(tL);
  const legScale = (tT[tix.thigh_l].p.y - tT[tix.foot_l].p.y) / (at(sT, 'upperleg.l').p.y - at(sT, 'foot.l').p.y);
  const rootInv = tT[0].q.clone().invert();
  const out = {};
  for (const [from, to] of Object.entries(names)) {
    const anim = j.animations.find((a) => a.name === from); if (!anim) throw new Error(`no clip ${from} in ${file}`);
    let dur = 0; for (const smp of anim.samplers) dur = Math.max(dur, acc(smp.input).at(-1));
    const frames = Math.max(2, Math.round(dur * FPS) + 1); const rot = []; const pelOut = [];
    for (let k = 0; k < frames; k++) {
      const S = src(anim, Math.min(dur, k / FPS));
      const pelW = tT[tix.pelvis].p.clone().add(at(S, 'hips').p.sub(at(sT, 'hips').p).multiplyScalar(legScale));
      const pel = pelW.sub(tT[0].p).applyQuaternion(rootInv);
      const L = tL.map((q) => q.clone());
      for (let i = 0; i < B.length; i++) {
        const sb = MAP[B[i].name]; if (!sb) continue;
        const want = at(S, sb).q.multiply(at(sT, sb).q.invert()).multiply(tT[i].q);
        const W = fk(L, pel); L[i] = W[B[i].parent].q.clone().invert().multiply(want).normalize();
      }
      // the hands: the grip where the hand slot is, the weapon along the slot's +y
      for (const s of ['r', 'l']) {
        const W = fk(L, pel); const h = tix[`hand_${s}`];
        const slot = at(S, `handslot.${s}`); const hand = at(S, `hand.${s}`);
        const z = V([0, 1, 0]).applyQuaternion(slot.q).normalize();
        const off = slot.p.clone().sub(hand.p); const y = off.addScaledVector(z, -off.dot(z));
        if (y.lengthSq() < 1e-6) continue; y.normalize();
        const x = new THREE.Vector3().crossVectors(y, z);
        const want = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
        L[h] = W[B[h].parent].q.clone().invert().multiply(want).normalize();
      }
      for (const q of L) rot.push(q.x, q.y, q.z, q.w);
      pelOut.push(pel.x, pel.y, pel.z);
    }
    out[to] = { frames, dur, rot, pel: pelOut };
  }
  return out;
}

main();
