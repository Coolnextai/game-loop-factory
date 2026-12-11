// How the fight looks, measured: the real fight (combat.js, through sim.js) drives the real
// figure (figure.js) frame by frame, as the game does, and the weapon is measured against the
// body. test/act-look.test.js holds every sequence to it; scripts/act-fightsheet.mjs draws the
// same sequences from the game's camera for a person to look at, the frames that clip in red.
// (Measured on the blows alone, or from the side, the weapon could look right and still go
// through the head in the game: 06377ff did.)
import * as THREE from 'three';

const tap = (at, len = 0.06) => (t) => t >= at && t < at + len;

/** The gear the sequences are played with: [main, off, name]. */
export const GEARS = [['sword', 'none', '单手剑'], ['sword', 'shield', '剑盾'], ['hammer', 'none', '双手斧锤']];

/** The sequences, each from the weapon on the back: what is pressed when. */
export function sequences(main) {
  const combo = main === 'hammer' ? [0.05, 1.3] : [0.05, 0.62, 1.2];
  return [
    { id: 'combo', name: '连击', secs: 3, input: (t) => ({ attack: combo.some((c) => tap(c)(t)) }) },
    { id: 'heavy', name: '蓄力重击', secs: 3, input: (t) => ({ attack: t < 1.0 }) },
    { id: 'dash', name: '冲刺斩', secs: 3, input: (t) => ({ move: [0, 1], sprint: t < 1.2, attack: tap(1.1)(t) }) },
    { id: 'air', name: '跳劈', secs: 2.5, input: (t) => ({ jump: tap(0.1, 0.2)(t), attack: tap(0.4)(t) }) },
    { id: 'run', name: '拔出后跑', secs: 3, input: (t) => ({ attack: tap(0.05)(t), move: t > 1.5 ? [0, 1] : [0, 0] }) },
    { id: 'guard', name: '格挡', secs: 1.5, input: (t) => ({ guard: t > 0.1 }) },
    { id: 'runcombo', name: '跑中连砍', secs: 3, input: (t) => ({ move: [0, 1], attack: [0.6, 1.2, 1.8].some((c) => tap(c)(t)) }) },
  ];
}

// a dummy far ahead (the dash and the run end against it)
export const ARENA = { name: 'look', spawn: [0, 0, 0], pieces: [{ kind: 'box', at: [0, -1, 0], size: [80, 1, 80] }, { kind: 'foe', type: 'dummy', at: [0, 0, 14], yaw: 180, id: 'd' }] };

/** Plays a sequence in a scene (sim.js makeScene/run, with Rapier): the hero's anim, feet and facing each frame. */
export function record(R, { makeScene, run, DT }, [main, off], seq) {
  const sc = makeScene(R, ARENA, { combat: true, gear: { main, off } });
  const frames = [];
  for (let i = 0; i < Math.round(seq.secs / DT); i++) {
    run(sc, DT, () => seq.input(i * DT));
    frames.push({ a: JSON.parse(JSON.stringify(sc.ch.anim)), feet: [...sc.ch.feet], yaw: sc.ch.yaw });
  }
  return frames;
}

export const BONE_NAMES = { shield: '盾', pelvis: '骨盆', spine_01: '腹', spine_02: '腹', spine_03: '胸', neck_01: '脖子', Head: '头', clavicle_l: '左肩', clavicle_r: '右肩', upperarm_l: '左上臂', upperarm_r: '右上臂', lowerarm_l: '左小臂', lowerarm_r: '右小臂', hand_l: '左手', thigh_l: '左大腿', thigh_r: '右大腿', calf_l: '左小腿', calf_r: '右小腿', foot_l: '左脚', foot_r: '右脚', ball_l: '左脚尖', ball_r: '右脚尖' };

const inv = new THREE.Matrix4(); const pt = new THREE.Vector3();
/**
 * How deep the weapon in the fist goes into the body's boxes, or the shield held in the other fist
 * (m), and into which, or [0, ''] when it is not in the fist. The fists that hold it, and the
 * forearms behind them, are not counted.
 */
export function weaponDepth(fig, main) {
  const m = fig.rig.models[main]?.hand;
  if (!m || !m.visible) return [0, ''];
  m.updateWorldMatrix(true, true);
  const bar = m.children.find((o) => o.isMesh) || m.children[0];
  const { height: len, width, depth } = bar.geometry.parameters; const half = Math.max(width, depth) / 2;
  const two = main === 'hammer';
  const skip = new Set(); for (const mm of Object.values(fig.rig.models)) for (const g of [mm.hand, mm.back]) g?.traverse((o) => skip.add(o));
  const shield = new Set(); const sh = fig.rig.models.shield?.hand;
  if (sh?.visible) sh.traverse((o) => { skip.delete(o); shield.add(o); });
  let worst = 0; let who = '';
  fig.rig.root.traverse((o) => {
    if (!o.isMesh || skip.has(o) || !o.geometry.parameters?.width) return;
    const bone = shield.has(o) ? 'shield' : o.parent?.name || '';
    if (/^(hand|lowerarm)_r/.test(bone) || (two && /^(hand|lowerarm)_l/.test(bone))) return;
    o.updateWorldMatrix(true, false); inv.copy(o.matrixWorld).invert();
    const { width: w, height: h, depth: d } = o.geometry.parameters;
    for (let k = 0; k <= 40; k++) {
      pt.set(0, -len / 2 + (len * k) / 40, 0).applyMatrix4(bar.matrixWorld).applyMatrix4(inv);
      const pen = Math.min(w / 2 + half - Math.abs(pt.x), h / 2 + half - Math.abs(pt.y), d / 2 + half - Math.abs(pt.z));
      if (pen > worst) { worst = pen; who = BONE_NAMES[bone] || bone; }
    }
  });
  return [worst, who];
}

/** What counts as clipping: deeper than this (m; the body is boxes, a little bigger than a body). */
export const CLIP = 0.02;
