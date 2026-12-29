// Builds src/act/anim/ual.json from the Universal Animation Library 1 and 2
// (Quaternius, CC0): the skeleton (main bones only, no fingers), the clips the
// runtime uses, sampled at 30 fps and packed as 16-bit numbers, and for each
// clip how far its root travels (from the root-motion export) and, for the
// blows, when the right hand moves fastest (the strike). The game takes the
// timing and the travel of its moves from these numbers.
//
//   node scripts/act-anims.mjs <dir>     <dir> holds UAL1_Standard.glb, UAL1_Standard_RM.glb,
//                                        UAL2_Standard.glb, UAL2_Standard_RM.glb
// The packs: https://quaternius.itch.io/universal-animation-library and
// https://quaternius.itch.io/universal-animation-library-2 (the free "Standard" zips;
// the .glb files are in their Unreal-Godot folders). See docs/14, section 13.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { createRig } from '../src/act/rig.js';

const FPS = 30;
const KEEP = ['root', 'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head',
  'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r',
  'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r'];
const CLIPS = {
  UAL1: ['Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Crouch_Idle_Loop', 'Crouch_Fwd_Loop',
    'Jump_Start', 'Jump_Loop', 'Jump_Land', 'Roll', 'Swim_Fwd_Loop', 'Swim_Idle_Loop', 'Push_Loop',
    'Hit_Chest', 'Hit_Head', 'Death01', 'Sword_Attack', 'Sword_Idle',
    // 12-14 (SC.6): bare fists, the townsfolk (sit, talk, a torch, work), handling things, the musket
    'Punch_Jab', 'Punch_Cross', 'Idle_Talking_Loop', 'Idle_Torch_Loop', 'Interact', 'PickUp_Table', 'Fixing_Kneeling',
    'Walk_Formal_Loop', 'Sitting_Enter', 'Sitting_Idle_Loop', 'Sitting_Talking_Loop', 'Sitting_Exit',
    'Pistol_Idle_Loop', 'Pistol_Aim_Neutral', 'Pistol_Shoot', 'Pistol_Reload'],
  UAL2: ['ClimbUp_1m', 'Hit_Knockback', 'Idle_Shield_Break', 'LayToIdle', 'Slide_Loop',
    'Sword_Block', 'Sword_Dash', 'Sword_Heavy_Combo', 'Sword_Regular_A', 'Sword_Regular_A_Rec',
    'Sword_Regular_B', 'Sword_Regular_B_Rec', 'Sword_Regular_C', 'NinjaJump_Land',
    // 12-14 (SC.6): the hook punch, a throw, carrying, a chest, a drink, a lantern, calling out, yes and no, a shield
    'Melee_Hook', 'Melee_Hook_Rec', 'OverhandThrow', 'Walk_Carry_Loop', 'Chest_Open', 'Consume', 'Idle_Lantern_Loop',
    'Idle_Rail_Loop', 'Idle_Rail_Call', 'Idle_FoldArms_Loop', 'Idle_No_Loop', 'Yes', 'Idle_Shield_Loop', 'Shield_OneShot'],
};

// where each pack came from and under what licence (the License.txt in each zip; checked 12-14 by the zips the user sent)
const PACKS = {
  UAL1: { name: 'Universal Animation Library [Standard]', by: 'Quaternius', page: 'https://quaternius.itch.io/universal-animation-library', licence: 'CC0 1.0 (License.txt in the zip)' },
  UAL2: { name: 'Universal Animation Library 2 [Standard]', by: 'Quaternius', page: 'https://quaternius.itch.io/universal-animation-library-2', licence: 'CC0 1.0 (License.txt in the zip)' },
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
  const out = { source: 'Universal Animation Library 1 and 2 by Quaternius (quaternius.com), CC0 1.0', packs: PACKS, fps: FPS, rotScale: 32767, posScale: 10000, rmScale: 1000, bones: [], clips: {} };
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
      out.clips[name] = { pack: pack_, frames, dur: +dur.toFixed(4), rot: pack(rot, out.rotScale), pel: pack(pel, out.posScale), rm: pack(rmv, out.rmScale) };
    }
  }
  analyse(out);
  const file = new URL('../src/act/anim/ual.json', import.meta.url);
  fs.writeFileSync(file, `${JSON.stringify(out)}\n`);
  writeNames(out);
  fs.writeFileSync(new URL('../src/act/anim/entry.js',import.meta.url),entrySource(out));
  const size = fs.statSync(file).size;
  console.log(`${Object.keys(out.clips).length} clips, ${out.bones.length} bones, ${(size / 1024).toFixed(0)} KB -> src/act/anim/ual.json`);
  for (const [k, c] of Object.entries(out.clips)) console.log(`${k.padEnd(22)} ${c.dur.toFixed(2)} s  travel ${c.travel.toFixed(2)} m${c.strike ? `  strike ${c.strike.peak.toFixed(2)} s (${c.strike.from.toFixed(2)}–${c.strike.to.toFixed(2)})` : ''}`);
}

/**
 * Per clip: how far the root travels forward; for the blows, when the striking hand moves fastest. A blade is
 * in the right hand; a punch may be either (a jab is the left): the faster one is the strike, and `hand` says which.
 */
function analyse(out) {
  const bones = out.bones.map((b) => { const o = new THREE.Object3D(); o.position.fromArray(b.t); o.quaternion.fromArray(b.r); return o; });
  out.bones.forEach((b, i) => { if (b.parent >= 0) bones[b.parent].add(bones[i]); });
  const tips = {};
  for (const h of ['r', 'l']) { const t = new THREE.Object3D(); t.position.set(0, 0.12, 0); bones[KEEP.indexOf(`hand_${h}`)].add(t); tips[h] = t; }
  for (const [name, c] of Object.entries(out.clips)) {
    const rot = unpack(c.rot); const pel = unpack(c.pel); const rm = unpack(c.rm);
    c.travel = +(rm[(c.frames - 1) * 3 + 2] / out.rmScale).toFixed(3);
    const blade = /^Sword_(Regular_[ABC]$|Dash|Attack|Heavy)/.test(name);
    const fist = /^(Punch_|Melee_Hook$)/.test(name);
    if (!blade && !fist) continue;
    const pos = { r: [], l: [] };
    for (let k = 0; k < c.frames; k++) {
      bones.forEach((b, i) => b.quaternion.set(...[0, 1, 2, 3].map((q) => rot[(k * bones.length + i) * 4 + q] / out.rotScale)));
      bones[1].position.set(pel[k * 3] / out.posScale, pel[k * 3 + 1] / out.posScale, pel[k * 3 + 2] / out.posScale);
      bones[0].updateMatrixWorld(true);
      for (const h of ['r', 'l']) pos[h].push(tips[h].getWorldPosition(new THREE.Vector3()));
    }
    const strike = (h) => {
      const sp = pos[h].map((p, k) => (k ? p.distanceTo(pos[h][k - 1]) * out.fps : 0));
      let peak = 1; for (let k = 1; k < sp.length; k++) if (sp[k] > sp[peak]) peak = k;
      let from = peak; while (from > 1 && sp[from - 1] > sp[peak] * 0.5) from--;
      let to = peak; while (to < sp.length - 1 && sp[to + 1] > sp[peak] * 0.5) to++;
      return { peak: +(peak / out.fps).toFixed(3), from: +(from / out.fps).toFixed(3), to: +(to / out.fps).toFixed(3), speed: +sp[peak].toFixed(2) };
    };
    if (blade) { c.strike = strike('r'); continue; }
    const r = strike('r'); const l = strike('l');
    c.strike = r.speed >= l.speed ? { ...r, hand: 'r' } : { ...l, hand: 'l' };
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main();

/**
 * The clips' names and lengths, small enough for the game page and the studio to read without the library
 * (src/act/anim/names.js: the 配置 page's clip picker, the check that a clip a game names is in the pack, SU.7).
 */
export function namesSource(lib) {
  const rows = Object.entries(lib.clips).map(([k, c]) => `  ${JSON.stringify(k)}: ${c.dur},`).join('\n');
  return `// Made by scripts/act-anims.mjs from ual.json (do not edit): every clip of the pack, its length in seconds.\n// The tests check it against ual.json.\nexport const CLIPS = {\n${rows}\n};\n`;
}

// Simulation does not load the whole animation library. Keep the rig's
// standing and armed entry poses with the source of the skeleton.
export function entrySource(lib) {
  const frame = name => {
    const c=lib.clips[name];
    const values=(data,scale,n)=>Array.from({length:n},(_,i)=>data.readInt16LE(i*2)/scale);
    return {q:values(Buffer.from(c.rot,'base64'),lib.rotScale,lib.bones.length*4),
      p:values(Buffer.from(c.pel,'base64'),lib.posScale,3)};
  };
  const rig=createRig({bones:lib.bones,index:Object.fromEntries(lib.bones.map((b,i)=>[b.name,i]))});
  const soles=rig.bodyMeshes.filter(m=>/^(foot|ball)_/.test(m.parent.name)).map(m=>{
    m.updateMatrix();
    m.geometry.computeBoundingBox();
    const {min,max}=m.geometry.boundingBox;
    const corners=Array.from({length:8},(_,i)=>new THREE.Vector3(i&1?max.x:min.x,i&2?max.y:min.y,i&4?max.z:min.z)
      .applyMatrix4(m.matrix).toArray());
    return {name:m.parent.name,corners};
  });
  const entry={idle:frame('Idle_Loop'),ready:frame('Sword_Idle'),soles,
    bones:lib.bones.map(b=>b.name),bind:lib.bones.map(b=>[b.parent,...b.t])};
  return '// Generated by scripts/act-anims.mjs from the CC0 skeleton.\nexport const ENTRY = '+JSON.stringify(entry,(k,v)=>typeof v==='number'?+v.toFixed(6):v)+';\n';
}
function writeNames(lib) { fs.writeFileSync(new URL('../src/act/anim/names.js', import.meta.url), namesSource(lib)); }
