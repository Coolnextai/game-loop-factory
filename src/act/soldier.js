// The army's whiteboxes: every kind of soldier on the hero's skeleton (figure.js: it stands, walks, runs, flinches and
// goes down on the same clips), with what it needs for its own work moved by code on top: the standard, the big
// shield, the lance and its horse, the two engines on wheels. The hands go to what is held, never the other way round.
//
// A drawing style may dress these; it may not change them. What each piece is for:
//   standard  a sword to strike with, a pole to raise (an order, a pot of fire)      captain
//   pavise    a board that covers it, pushes, is held up against arrows, knocked aside   shield
//   lancer    a horse with a gait, a lance carried up and couched for the charge     rider
//   engine    a crossbow on wheels: aimed, wound, recoiling, the bolt gone           battery
//   shooter   the same in two hands                                                  archer
//   sapper    a two-handed axe for gates                                             breach
//   mortar    a long arm that lies back as it is wound and flies over, its stone     mortar
//   king      the standard's work at half as big again                               captain
// They read soldierPose (siege.js): stroke -1 wound up .. 1 struck, kick, load, charge, shield, screen, signal.
//
// One soldier is one mesh: every vertex follows one bone, the props have bones of their own.
import * as THREE from 'three';
import { createFigure } from './figure.js';

const LIGHT = '#e4e8eb', LIMB = '#c9d0d6', DARK = '#3a3f45', METAL = '#9ba6b0', WOOD = '#94755a';
const SIDES = [1, -1], PI = Math.PI;
const SKULL = 1.8; // the figure's crown as built here, m
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// h: as tall as its collider asks (the crown, or the top of what it rides or serves); b: how broad; back: how far behind
// the middle its crew stands; seat: the hips' height in the saddle.
export const SOLDIERS = {
  standard: { name: '旗手', b: 1.08, helm: 'plume' },
  pavise: { name: '盾卫', b: 1.28, helm: 'pot' },
  lancer: { name: '骑兵', b: 1, helm: 'point', seat: 1.5, tall: 1.72 },
  engine: { name: '弩车', b: 1, helm: 'cap', back: 1.36, tall: 1.6 },
  shooter: { name: '弩手', b: .9, helm: 'brim' },
  sapper: { name: '斧手', b: 1.24, helm: 'hood' },
  mortar: { name: '抛石车', b: 1.06, helm: 'cap', back: 1.52, tall: 1.72 },
  king: { name: '铁棘王', b: 1.42, helm: 'crown' },
};
const HELM = { plume: .1, pot: .05, point: .12, cap: .03, brim: .05, hood: .04, crown: .14 };
const PROPS = {
  standard: ['tool', 'flag'], king: ['tool', 'flag', 'cape'], pavise: ['tool'], sapper: ['tool'], shooter: ['tool', 'bolt'],
  lancer: ['tool', 'trunk', 'neck', 'tail', ...['fl', 'fr', 'bl', 'br'].flatMap((k) => [k, k + '2'])],
  engine: ['bed', 'gun', 'bolt', 'w0', 'w1'], mortar: ['bed', 'gun', 'bolt', 'winch', 'w0', 'w1', 'w2', 'w3'],
};
// props that stand on the ground by themselves, in metres; the others are carried, in the figure's own measure
const GROUND = new Set(['bed', 'gun', 'winch', 'trunk', 'neck', 'tail', 'w0', 'w1', 'w2', 'w3', 'fl', 'fr', 'bl', 'br', 'fl2', 'fr2', 'bl2', 'br2']);

// ---------------------------------------------------------------- shapes
function builder(slot) {
  const pos = [], nor = [], col = [], idx = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const v = new THREE.Vector3(), a3 = new THREE.Vector3(), b3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  function put(bone, geo, matrix, color) {
    const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, N = g.attributes.normal, c = new THREE.Color(color), n3 = new THREE.Matrix3().getNormalMatrix(matrix);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(matrix); pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(N, i).applyMatrix3(n3).normalize(); nor.push(v.x, v.y, v.z);
      col.push(c.r, c.g, c.b); idx.push(slot(bone), 0, 0, 0);
    }
  }
  const at = (p, r = [0, 0, 0], s = one) => m.compose(v.set(...p), q.setFromEuler(e.set(...r)), s);
  return {
    box: (bone, p, size, color, r) => put(bone, new THREE.BoxGeometry(...size), at(p, r), color),
    ball: (bone, p, size, color, r) => put(bone, new THREE.SphereGeometry(.5, 12, 8), at(p, r, new THREE.Vector3(...size)), color),
    cone: (bone, p, r0, r1, h, color, r, sides = 10) => put(bone, new THREE.CylinderGeometry(r1, r0, h, sides), at(p, r), color),
    ring: (bone, p, r0, t, color, r) => put(bone, new THREE.TorusGeometry(r0, t, 6, 18), at(p, r), color),
    // a costume's piece (host-art.js armour): parts as craft() takes them, each with the bone it goes with, faceted
    piece(bone, matrix, draw) {
      const part = (geo, color, x, y, z, w, h, d, angle = 0, tilt = 0) => {
        const on = typeof bone === 'function' ? bone(x, y, z) : bone; if (!on) return;
        geo.scale(w, h, d).rotateX(tilt).rotateZ(angle).translate(x, y, z).applyMatrix4(matrix);
        const g = geo.index ? geo.toNonIndexed() : geo; g.computeVertexNormals(); put(on, g, new THREE.Matrix4(), color);
      };
      draw({ part, box: (...a) => part(new THREE.BoxGeometry(), ...a), gem: (...a) => part(new THREE.OctahedronGeometry(.5), ...a), petal: (...a) => part(new THREE.SphereGeometry(.5, 8, 5), ...a) });
    },
    // from a to b, r0 thick there and r1 here; deep: how deep for its width
    limb(bone, a, b, r0, r1, color, deep = 1) {
      a3.set(...a); b3.set(...b); const d = b3.clone().sub(a3), len = d.length();
      q.setFromUnitVectors(up, d.normalize());
      const M = new THREE.Matrix4().compose(a3.add(b3).multiplyScalar(.5), q, new THREE.Vector3(1, 1, deep));
      put(bone, new THREE.CylinderGeometry(r1, r0, len, 9), M, color);
    },
    done() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
      const w = new Float32Array(idx.length); for (let i = 0; i < w.length; i += 4) w[i] = 1;
      g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4));
      return g;
    },
  };
}

/** A man six heads tall on the figure's bones at rest (arms out to the sides). R: joints at rest. */
function man(o, R, { b, helm }, color, legs = true) {
  const J = (n) => R[n].toArray();
  o.limb('pelvis', [0, .86, -.02], [0, 1.02, -.02], .175 * b, .165 * b, LIMB, .74);
  o.limb('spine_01', [0, 1.0, -.01], [0, 1.2, 0], .165 * b, .185 * b, color, .72);
  o.limb('spine_03', [0, 1.18, 0], [0, 1.47, -.02], .195 * b, .215 * b, color, .68);
  o.limb('neck_01', [0, 1.45, -.01], [0, 1.56, .005], .07 * b, .062 * b, LIMB);
  // the head, and which way it looks
  o.ball('Head', [0, 1.65, .012], [.25, .3, .275], LIGHT);
  o.box('Head', [0, 1.65, .135], [.17, .05, .04], DARK);
  const T = 1.8;
  if (helm === 'plume') { o.cone('Head', [0, 1.75, .005], .15, .1, .11, color); o.box('Head', [0, 1.87, -.03], [.045, .17, .3], color, [-.25, 0, 0]); }
  if (helm === 'pot') { o.cone('Head', [0, 1.68, .005], .16, .15, .3, METAL); o.box('Head', [0, 1.67, .155], [.2, .035, .03], DARK); }
  if (helm === 'point') { o.cone('Head', [0, 1.79, .005], .155, .01, .24, color); }
  if (helm === 'cap') o.cone('Head', [0, 1.77, .005], .15, .11, .09, color);
  if (helm === 'brim') { o.cone('Head', [0, 1.77, .005], .3, .28, .025, color); o.cone('Head', [0, 1.8, .005], .15, .1, .08, color); }
  if (helm === 'hood') { o.ball('Head', [0, 1.7, -.02], [.31, .28, .3], color); }
  if (helm === 'crown') { o.cone('Head', [0, 1.77, .005], .16, .17, .1, METAL); for (let i = 0; i < 6; i++) { const a = i * PI / 3; o.cone('Head', [Math.sin(a) * .15, T + .06, Math.cos(a) * .15 + .005], .04, 0, .17, METAL, [Math.cos(a) * .2, 0, -Math.sin(a) * .2], 5); } }
  for (const [s, x] of [['l', 1], ['r', -1]]) {
    const S = J('upperarm_' + s), E = J('lowerarm_' + s), W = J('hand_' + s);
    o.ball('upperarm_' + s, [S[0] + x * .02 * b, S[1] + .005, S[2]], [.17 * b, .18 * b, .19 * b], b > 1.2 ? METAL : color);
    o.limb('upperarm_' + s, S, E, .06 * b, .052 * b, LIMB); o.ball('lowerarm_' + s, E, [.105 * b, .105 * b, .105 * b], LIMB);
    o.limb('lowerarm_' + s, E, W, .054 * b, .043 * b, LIMB); o.ball('hand_' + s, [W[0] + x * .075, W[1], W[2]], [.17, .085, .1], DARK);
    if (!legs) continue;
    const H = J('thigh_' + s), K = J('calf_' + s), F = J('foot_' + s), wide = Math.sqrt(b);
    o.limb('thigh_' + s, [H[0], H[1] + .02, H[2]], K, .088 * wide, .066 * wide, LIMB); o.ball('calf_' + s, K, [.13 * wide, .13, .135 * wide], LIMB);
    o.limb('calf_' + s, K, F, .064 * wide, .05 * wide, LIMB);
    o.box('foot_' + s, [F[0], .045, F[2] + .045], [.11, .09, .21], DARK); o.box('ball_' + s, [F[0], .035, R['ball_' + s].z + .035], [.105, .07, .09], DARK);
  }
}
const HOOF = [[.21, .47], [-.21, .47], [.21, -.55], [-.21, -.55]], LEG = 1.0, HOCK = .52;

function shapesOf(id, kind, R, slot, color, dress) {
  const o = builder(slot);
  if (dress) { dress(id, R, o.piece); return o.done(); }
  man(o, R, kind, color);
  if (id === 'standard' || id === 'king') {
    const k = id === 'king' ? 1.25 : 1;
    o.limb('tool', [0, -.12, 0], [0, .12, 0], .022, .022, DARK); o.box('tool', [0, .14, 0], [.24 * k, .04, .06], DARK);
    o.box('tool', [0, .16 + .42 * k, 0], [.035, .84 * k, .085 * k], METAL); o.cone('tool', [0, .16 + .92 * k, 0], .05 * k, 0, .16 * k, METAL, [0, 0, 0], 4);
    o.limb('flag', [0, -1.0, 0], [0, 1.72, 0], .024, .02, WOOD); o.cone('flag', [0, 1.8, 0], .05, 0, .2, METAL, [0, 0, 0], 5);
    o.box('flag', [0, 1.6, 0], [.7, .04, .04], WOOD); o.box('flag', [0, 1.2, .01], [.64, .78, .035], color); o.box('flag', [0, 1.24, .035], [.2, .3, .02], LIGHT, [0, 0, PI / 4]);
  }
  if (id === 'king') {
    for (const x of SIDES) { const s = x > 0 ? 'l' : 'r'; for (const [dx, dy] of [[.02, .15], [.13, .11]]) o.cone('upperarm_' + s, [x * (.2 + dx), 1.45 + dy, -.06], .055, 0, .22, METAL, [0, 0, -x * (.25 + dx * 3)], 5); }
    o.box('cape', [0, -.52, 0], [.62, 1.04, .04], color); o.box('cape', [0, -1.0, .005], [.74, .1, .05], METAL);
  }
  if (id === 'pavise') {
    o.box('tool', [0, 0, 0], [.5, 1.46, .07], color); for (const x of SIDES) { o.box('tool', [x * .36, 0, -.045], [.28, 1.38, .07], color, [0, x * .32, 0]); o.box('tool', [x * .49, 0, -.09], [.05, 1.42, .09], METAL); }
    o.box('tool', [0, .72, .0], [.52, .07, .1], METAL); o.box('tool', [0, -.72, .0], [.52, .07, .1], METAL); o.box('tool', [0, 0, .05], [.1, 1.36, .04], METAL); o.ball('tool', [0, .08, .06], [.26, .26, .14], METAL);
    o.box('tool', [0, .05, -.09], [.62, .05, .05], WOOD);
  }
  if (id === 'sapper') {
    o.limb('tool', [0, -.55, 0], [0, .82, 0], .024, .024, WOOD);
    o.box('tool', [0, .62, .1], [.055, .2, .18], METAL); o.box('tool', [0, .62, .2], [.045, .32, .1], METAL); o.box('tool', [0, .62, .27], [.03, .48, .07], LIGHT); o.box('tool', [0, .62, -.09], [.09, .13, .13], METAL);
    o.box('spine_03', [0, 1.3, -.19], [.36, .4, .12], WOOD);
  }
  const bow = (bone, w) => { // along +z, the string behind the arms
    o.box(bone, [0, 0, 0], [.07 * w, .1 * w, 1.0 * w], WOOD); for (const x of SIDES) { o.limb(bone, [0, .02 * w, .42 * w], [x * .5 * w, .02 * w, .24 * w], .03 * w, .018 * w, color); o.limb(bone, [x * .49 * w, .02 * w, .24 * w], [0, .05 * w, -.12 * w], .006 * w, .006 * w, DARK); }
    o.box(bone, [0, .02 * w, .43 * w], [.12 * w, .12 * w, .1 * w], METAL);
  };
  const quarrel = (w) => { o.limb('bolt', [0, .075 * w, -.12 * w], [0, .075 * w, .5 * w], .014 * w, .014 * w, DARK); o.cone('bolt', [0, .075 * w, .56 * w], .035 * w, 0, .13 * w, METAL, [PI / 2, 0, 0], 5); };
  if (id === 'shooter') { bow('tool', .92); quarrel(.92); o.box('tool', [0, -.09, -.22], [.04, .12, .05], DARK); o.cone('pelvis', [-.2, .92, -.03], .06, .07, .3, WOOD, [.25, 0, 0]); }
  const wheel = (bone, r) => { o.ring(bone, [0, 0, 0], r - .05, .05, WOOD, [0, PI / 2, 0]); o.cone(bone, [0, 0, 0], .1, .1, .15, METAL, [0, 0, PI / 2]); for (let i = 0; i < 3; i++) o.box(bone, [0, 0, 0], [.05, 2 * r - .1, .06], WOOD, [i * PI / 3, 0, 0]); };
  if (id === 'engine') {
    for (const x of SIDES) { o.box('bed', [x * .3, .56, -.02], [.12, .16, 1.5], WOOD); o.box('bed', [x * .2, .84, .12], [.1, .52, .14], METAL, [0, 0, x * .22]); }
    o.box('bed', [0, .46, .1], [1.3, .1, .12], METAL); for (const z of [-.68, .1, .66]) o.box('bed', [0, .56, z], [.6, .12, .12], WOOD);
    o.box('bed', [0, .8, .6], [.86, .5, .06], color, [-.2, 0, 0]);
    bow('gun', 1.75); quarrel(1.75); o.limb('gun', [0, -.02, -.8], [0, .0, -1.0], .035, .035, METAL); o.limb('gun', [-.3, .0, -.98], [.3, .0, -.98], .025, .025, DARK);
    wheel('w0', .51); wheel('w1', .51);
  }
  if (id === 'mortar') {
    for (const x of SIDES) { o.box('bed', [x * .42, .58, 0], [.14, .16, 2.3], WOOD); o.limb('bed', [x * .42, .62, .5], [x * .42, 1.86, .02], .06, .05, WOOD); o.limb('bed', [x * .42, .62, -.46], [x * .42, 1.86, .02], .06, .05, WOOD); o.ball('bed', [x * .42, 1.88, .02], [.16, .18, .18], METAL); }
    for (const z of [-1.05, 0, 1.05]) o.box('bed', [0, .58, z], [.84, .12, .14], WOOD); for (const x of SIDES) o.box('bed', [x * .42, .78, -1.1], [.1, .36, .12], METAL); for (const z of [-.6, .6]) o.box('bed', [0, .4, z], [1.36, .09, .1], METAL);
    o.limb('gun', [-.4, 0, 0], [.4, 0, 0], .05, .05, METAL); o.limb('gun', [0, 0, .62], [0, 0, -1.18], .075, .05, WOOD); o.box('gun', [0, -.2, .62], [.56, .5, .46], color); o.cone('gun', [0, .02, -1.22], .17, .23, .12, METAL);
    o.ball('bolt', [0, 0, 0], [.4, .36, .4], '#7e8890');
    o.limb('winch', [-.48, 0, 0], [.48, 0, 0], .07, .07, METAL); for (const x of SIDES) { o.box('winch', [x * .5, 0, 0], [.04, .44, .05], DARK); o.limb('winch', [x * .5, .2 * x, 0], [x * .32, .2 * x, 0], .022, .022, DARK); }
    for (const k of ['w0', 'w1', 'w2', 'w3']) wheel(k, .4);
  }
  if (id === 'lancer') {
    o.limb('tool', [0, -1.0, 0], [0, 2.0, 0], .026, .02, WOOD); o.cone('tool', [0, .28, 0], .1, .03, .2, METAL); o.cone('tool', [0, 2.12, 0], .05, 0, .3, METAL, [0, 0, 0], 5); o.box('tool', [0, 1.72, -.12], [.02, .24, .24], color);
    // the horse: a barrel, a chest and a rump, the saddle cloth
    o.ball('trunk', [0, 0, -.04], [.58, .62, 1.35], LIGHT); o.ball('trunk', [0, .04, .42], [.54, .64, .56], LIGHT); o.ball('trunk', [0, .06, -.5], [.58, .62, .62], LIGHT);
    o.box('trunk', [0, .2, -.06], [.6, .3, .62], color); o.box('trunk', [0, .34, -.32], [.34, .14, .08], WOOD); o.box('trunk', [0, .34, .2], [.26, .14, .08], WOOD);
    for (const x of SIDES) o.box('trunk', [x * .31, -.06, -.06], [.03, .4, .56], color);
    // from the withers, bent forward by the pose
    o.limb('neck', [0, -.1, -.02], [0, .56, .1], .2, .12, LIGHT, 1.2); o.limb('neck', [0, .62, .02], [0, .4, .5], .13, .085, LIGHT, .9); o.box('neck', [0, .39, .5], [.14, .13, .12], DARK);
    for (const x of SIDES) { o.cone('neck', [x * .075, .77, .02], .04, 0, .16, LIGHT, [0, 0, -x * .15], 5); o.ball('neck', [x * .105, .59, .16], [.04, .05, .05], DARK); }
    o.box('neck', [0, .32, -.1], [.05, .74, .14], DARK, [.18, 0, 0]); o.limb('tail', [0, 0, 0], [0, -.62, -.1], .07, .035, DARK);
    ['fl', 'fr', 'bl', 'br'].forEach((k, i) => {
      const back = i > 1; o.limb(k, [0, .1, 0], [0, -HOCK + .02, 0], back ? .13 : .105, .065, LIGHT); o.ball(k + '2', [0, 0, 0], [.13, .13, .14], LIGHT);
      o.limb(k + '2', [0, 0, 0], [0, -(LEG - HOCK) + .1, 0], .055, .045, LIGHT); o.box(k + '2', [0, -(LEG - HOCK) + .05, .02], [.13, .1, .16], DARK);
    });
  }
  return o.done();
}

// ---------------------------------------------------------------- the soldier
const FAR = [18, 34]; // m from the eye
const stock = new Map();

/** id: one of SOLDIERS; opts: color, scale, height (the collider's, before scale), states (the clips of its body),
 * dress: what it wears instead of the plain shapes (host-art.js armour). */
export function createSoldier(lib, id, { color = '#8a94a0', scale = 1, height = 1.86, states, dress = null } = {}) {
  const kind = SOLDIERS[id]; if (!kind) throw new Error(`unknown soldier ${id}`);
  const size = kind.tall ? kind.tall / SKULL : height / (SKULL + HELM[kind.helm]);
  const root = new THREE.Group(), whole = new THREE.Group(), ground = new THREE.Group();
  root.add(whole); whole.scale.setScalar(scale); whole.add(ground);
  const st = { t: 0, travel: 0, stroke: 0, screen: 0, brace: 0, rush: 0, stride: 0, hold: 1, fall: 0, wind: 0 };
  let motion = null, moved = 0, dtNow = 0;
  const fig = createFigure(lib, { scale: size, states, layer: (k, anim, dt) => work(k, anim, dt) });
  const rig = fig.rig;
  whole.add(rig.root); rig.root.position.z = -(kind.back || 0);
  // the plain mannequin goes, its bones stay
  for (const m of rig.bodyMeshes) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); }
  rig.mats.length = 0; rig.bodyMeshes.length = 0;
  const props = {}, bones = [...rig.bones], slots = { ...lib.index };
  for (const name of PROPS[id]) { const j = props[name] = new THREE.Object3D(); j.name = name; slots[name] = bones.length; bones.push(j); (GROUND.has(name) ? ground : rig.root).add(j); }
  const at = (n, x, y, z) => props[n].position.set(x, y, z);
  if (id === 'engine') { SIDES.forEach((x, i) => at('w' + i, x * .696, .513, 0)); ground.add(props.bolt); props.gun.add(props.bolt); at('gun', 0, 1.3, .1); }
  if (id === 'mortar') { SIDES.forEach((x, i) => { at('w' + i, x * .68, .4, .6); at('w' + (i + 2), x * .68, .4, -.6); }); props.gun.add(props.bolt); at('bolt', 0, .16, -1.22); at('gun', 0, 1.9, .02); at('winch', 0, .96, -1.1); }
  if (id === 'lancer') {
    props.trunk.add(props.neck, props.tail); at('neck', 0, .2, .58); at('tail', 0, .16, -.78);
    ['fl', 'fr', 'bl', 'br'].forEach((k, i) => { props.trunk.add(props[k]); at(k, HOOF[i][0] * .8, -.12, HOOF[i][1]); props[k].add(props[k + '2']); at(k + '2', 0, -HOCK, 0); });
  }
  if (id === 'shooter') props.tool.add(props.bolt);
  if (id === 'king') { rig.B('spine_03').add(props.cape); }
  const key = [id, dress ? 'dressed' : color].join('/');
  if (!stock.has(key)) stock.set(key, shapesOf(id, kind, rig.rest, (b) => slots[b], color, dress));
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true }); rig.mats.push(mat);
  // the vertices of a bone of the figure are where they are at rest, a prop's are its own
  rig.root.updateMatrixWorld(true);
  const home = rig.root.matrixWorld.clone().invert();
  const inverses = bones.map((b, i) => (i < lib.B ? home.clone().multiply(b.matrixWorld).invert() : new THREE.Matrix4()));
  const mesh = new THREE.SkinnedMesh(stock.get(key), mat); mesh.name = 'soldier-' + id;
  mesh.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
  // a lance or a standard reaches far past the feet: seen as long as any of it may be
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.4, 0), 3.4); mesh.boundingBox = new THREE.Box3(new THREE.Vector3(-3.4, -2, -3.4), new THREE.Vector3(3.4, 4.8, 3.4));
  whole.add(mesh);
  if (props.cape) { // hangs from the shoulders, in the chest's own axes
    const c = rig.B('spine_03'), m = home.clone().multiply(c.matrixWorld).invert().multiply(new THREE.Matrix4().makeTranslation(0, 1.45, -.17));
    m.decompose(props.cape.position, props.cape.quaternion, props.cape.scale); props.cape.userData.rest = props.cape.quaternion.clone();
  }

  // ---------------------------------------------------------------- the pose, over the clip (figure space)
  const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3(), x3 = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0);
  const free = { q: new Float32Array(lib.B * 4), p: new Float32Array(3) }, feet = [new THREE.Vector3(), new THREE.Vector3()], turnF = [new THREE.Quaternion(), new THREE.Quaternion()];
  const chestQ = new THREE.Quaternion(), restChest = new THREE.Quaternion(); let restKnown = false;
  // a carried prop: where its grip is at the chest's rest, and how it is turned; it goes with the chest
  function carry(k, name, p, r) {
    const j = props[name], C = k.I.spine_03;
    j.quaternion.setFromEuler(e.set(...r)).premultiply(chestQ);
    j.position.set(p[0], p[1], p[2]).sub(rig.rest.spine_03).applyQuaternion(chestQ).add(k.Wp[C]);
  }
  /** Hand s to a point of a prop, its thumb along `thumb` there. lead: what cannot be reached comes to the hand. */
  function hand(k, p, s, name, local, thumb, lead = false) {
    const j = props[name], hi = k.I['hand_' + s], ui = k.I['upperarm_' + s], li = k.I['lowerarm_' + s];
    const spot = w.set(...local).applyQuaternion(j.quaternion).add(j.position);
    if (GROUND.has(name)) spot.sub(rig.root.position).multiplyScalar(1 / size);
    k.fk(p);
    const along = x3.copy(spot).sub(k.Wp[ui]).normalize().clone(), th = u.set(...thumb).applyQuaternion(j.quaternion).clone();
    // the palm is past the wrist, along the fingers
    const fingers = along.clone().addScaledVector(th, -along.dot(th)).normalize(), goal = spot.clone().addScaledVector(fingers, -.08);
    k.twoBone(p, ui, li, hi, goal); k.fk(p);
    // the elbow hangs down and out
    const A = k.Wp[ui], B = k.Wp[hi], axis = v.copy(B).sub(A).normalize().clone(), el = k.Wp[li].clone().sub(A); el.addScaledVector(axis, -el.dot(axis));
    const want = new THREE.Vector3(s === 'l' ? .55 : -.55, -1, -.25); want.addScaledVector(axis, -want.dot(axis));
    if (el.lengthSq() > 1e-5) { const ang = Math.atan2(v.crossVectors(el, want).dot(axis), el.dot(want)); k.turn(p, ui, q.setFromAxisAngle(axis, ang)); k.fk(p); }
    if (lead) j.position.add(v.copy(k.Wp[hi]).sub(goal));
    k.handTo(p, hi, fingers, th);
  }
  function work(k, anim, dt) {
    const p = k.p, I = k.I, m = motion || {};
    if (!restKnown) { restChest.copy(k.restW[I.spine_03]).invert(); restKnown = true; }
    const pull = Math.max(0, -st.stroke), push = Math.max(0, st.stroke), hit = m.kick || 0, load = m.load || 0, sig = m.signal || 0;
    const engine = !!kind.back, mounted = !!kind.seat;
    k.copyPose(free, p); k.fk(p);
    const L = ['l', 'r'];
    if (mounted) { // astride, going with the horse
      const lift = (props.trunk.position.y + .42) / size - k.Wp[I.pelvis].y + .06; p.p[2] += lift; k.fk(p);
      L.forEach((s, i) => { const x = SIDES[i]; for (const [a, b, d] of [['thigh_', 'calf_', [x * .62, -.62, .6]], ['calf_', 'foot_', [x * .02, -1, -.16]], ['foot_', 'ball_', [x * .15, -.2, 1]]]) { u.copy(k.Wp[I[b + s]]).sub(k.Wp[I[a + s]]).normalize(); k.turn(p, I[a + s], q.setFromUnitVectors(u, v.set(...d).normalize())); k.fk(p); } });
    } else if (!engine && Math.abs(st.stroke) + st.screen + st.brace > .02) { // the weight goes back and into the blow, the feet stay
      L.forEach((s, i) => { feet[i].copy(k.Wp[I['foot_' + s]]); turnF[i].copy(k.Wq[I['foot_' + s]]); });
      p.p[2] -= .05 * pull + .09 * push + .1 * st.screen; p.p[1] -= (.13 * push - .09 * pull - .08 * st.brace); k.fk(p);
      L.forEach((s, i) => { k.twoBone(p, I['thigh_' + s], I['calf_' + s], I['foot_' + s], feet[i]); k.fk(p); q.copy(turnF[i]).multiply(q2.copy(k.Wq[I['foot_' + s]]).invert()); k.turn(p, I['foot_' + s], q); k.fk(p); });
    }
    // the trunk: into the blow, back from it
    const lean = engine ? .16 + .12 * st.stride - .1 * hit : id === 'shooter' ? .1 * load - .1 * hit + .12 * push : .2 * push - .16 * pull + .16 * st.rush + .16 * st.screen - .22 * st.brace;
    const twist = engine || mounted && !st.stroke ? 0 : (id === 'pavise' ? .1 : id === 'sapper' ? .18 : .34) * st.stroke;
    k.turn(p, I.spine_01, q.setFromEuler(e.set(lean, twist, 0))); k.fk(p);
    k.turn(p, I.neck_01, q.setFromEuler(e.set(-lean * .7, -twist * .7, 0))); k.fk(p);
    chestQ.copy(k.Wq[I.spine_03]).multiply(restChest);
    if (id === 'standard' || id === 'king') {
      carry(k, 'tool', [-.36 + .26 * push, 1.08 + .5 * pull - .08 * push, .3 + .28 * push - .1 * pull], [.55 - 1.15 * pull + 1.2 * push, .1, .28 - .5 * push]);
      const up = (m.inspired ? .1 : 0) + .36 * sig;
      carry(k, 'flag', [.4 - .08 * sig, 1.1 + up, .2 + .06 * sig], [-.1 - .1 * st.stride + .1 * Math.sin(st.t * 2.2) * .3, -.1, -.1 + .05 * Math.sin(st.t * 3) + .3 * sig]);
      hand(k, p, 'r', 'tool', [0, 0, 0], [0, 1, 0], true); hand(k, p, 'l', 'flag', [0, 0, 0], [0, 1, 0], true);
    } else if (id === 'pavise') {
      carry(k, 'tool', [.04 + .34 * st.brace, .88 - .2 * st.brace + .1 * push + .22 * st.screen, .42 + .2 * push + .06 * st.screen + .12 * st.stride - .08 * pull], [-.1 * push - .25 * st.screen - .3 * st.stride, -.1 * pull - .75 * st.brace, -.5 * st.brace]);
      hand(k, p, 'l', 'tool', [.2, .05, -.1], [0, 1, 0], true); hand(k, p, 'r', 'tool', [-.2, .05, -.1], [0, 1, 0]);
    } else if (id === 'sapper') {
      carry(k, 'tool', [-.1 + .06 * push, 1.08 + .56 * pull - .12 * push, .42 + .1 * push - .22 * pull], [.8 - 1.73 * pull + .92 * push, 0, .5 - .42 * Math.abs(st.stroke)]);
      hand(k, p, 'r', 'tool', [0, .16, 0], [0, 1, 0], true); hand(k, p, 'l', 'tool', [0, -.26, 0], [0, 1, 0]);
    } else if (id === 'shooter') {
      const up = Math.min(1, load * 2.7), aim = Math.max(up, hit);
      carry(k, 'tool', [-.06, 1.12 + .35 * aim, .36 - .05 * load - .14 * hit + .1 * push], [.42 - .45 * aim - .16 * hit - lean, .22 - .22 * aim, 0]);
      hand(k, p, 'r', 'tool', [0, -.07, -.2], [0, .8, .6], true); hand(k, p, 'l', 'tool', [0, -.05, .2], [-.3, .2, 1]);
      props.bolt.position.z = .1 * (1 - load); props.bolt.scale.setScalar(hit > .02 ? .001 : 1);
    } else if (mounted) {
      const go = Math.max(st.rush, push);
      carry(k, 'tool', [-.38 + .06 * go, 1.12 - .02 * go + .05 * pull, .2 + .22 * push + .04 * st.rush], [.3 + (1.15 - .3 * st.rush) * go - .2 * pull, .24 * st.rush, .1 - .1 * go]);
      hand(k, p, 'r', 'tool', [0, 0, 0], [0, 1, 0], true);
      const lp = props.trunk; k.fk(p); w.set(.06, lp.position.y + .5, .42).multiplyScalar(1 / size); k.twoBone(p, I.upperarm_l, I.lowerarm_l, I.hand_l, w);
    } else if (id === 'engine') {
      props.gun.rotation.x = .02 - .1 * Math.min(1, load * 2.7) - .06 * hit; props.gun.position.z = .1 - .12 * hit;
      props.bolt.position.z = .25 * (1 - load); props.bolt.scale.setScalar(hit > .02 ? .001 : 1);
      hand(k, p, 'r', 'gun', [-.24, .02, -1.1], [1, 0, 0]); hand(k, p, 'l', 'gun', [.24, .02, -1.1], [-1, 0, 0]);
    } else if (id === 'mortar') {
      const thrown = Math.max(0, m.stroke || 0), back = Math.max(0, -(m.stroke || 0)) / .9;
      props.gun.rotation.x = -.5 - .16 * back + 2.1 * thrown; props.bolt.scale.setScalar(thrown < .35 && load > .12 ? 1 : .001);
      if (load > st.wind) props.winch.rotation.x -= (load - st.wind) * 26; st.wind = load; // each hand goes round with its crank
      for (const [s, x] of [['l', 1], ['r', -1]]) { hand(k, p, s, 'winch', [x * .4, .2 * x, 0], [-x, 0, 0]); }
    }
    if (props.cape) props.cape.quaternion.copy(props.cape.userData.rest).multiply(q.setFromAxisAngle(X, .1 + .24 * st.stride + .05 * Math.sin(st.t * 2.1) + .2 * push));
    // down: the arms are the clip's again, and what was held lies on the ground beside
    if (st.hold < .999 && !mounted) {
      const off = 1 - st.hold; k.blend(p, free, p, st.hold); k.fk(p);
      if (!engine) for (const [name, s, x] of [['tool', id === 'pavise' ? 'l' : 'r', id === 'pavise' ? .35 : -.2], ['flag', 'l', .3]]) {
        const t = props[name]; if (!t) continue; const h = k.Wp[I['hand_' + s]];
        t.quaternion.slerp(q.setFromEuler(e.set(id === 'shooter' ? 0 : -PI / 2, 0, x)), off); t.position.lerp(v.set(h.x + x, .07, h.z), off);
      }
    }
  }
  function horse(dt, v0) {
    const T = props.trunk, run = clamp((v0 - 3.5) / 4, 0, 1), ph = st.travel * (2.5 - 1.05 * run), s = st.stride;
    T.position.set(0, 1.12 + s * (.03 + .05 * run) * Math.sin(ph * 2 * (1 - .5 * run)), 0);
    T.rotation.x = .07 * run * Math.sin(ph) - .04 * st.rush + .09 * Math.max(0, -st.stroke);
    props.neck.rotation.x = .62 + .16 * run + .25 * st.rush + .06 * s * Math.sin(ph + .6) + .03 * Math.sin(st.t * 1.3); props.tail.rotation.x = .25 + .7 * run + .1 * Math.sin(st.t * 2.4);
    // a trot goes by diagonals; at a gallop the fore pair and the hind pair
    const trot = [0, PI, PI, 0], gallop = [0, .7, PI + .5, PI + 1.1];
    ['fl', 'fr', 'bl', 'br'].forEach((k, i) => {
      const a = ph + trot[i] + (gallop[i] - trot[i]) * run, amp = s * (.42 + .3 * run), back = i > 1;
      props[k].rotation.x = -Math.sin(a) * amp + (back ? -.12 : 0) + .1 * Math.max(0, -st.stroke); props[k + '2'].rotation.x = (back ? .12 : 0) + s * (.75 + .3 * run) * Math.max(0, Math.cos(a));
    });
  }
  const plain = { fight: null }; let afar = 0, idle = 0, owed = 0, was, tintK = 0, lit = false; const tintC = new THREE.Color();
  return {
    root, rig, soldier: id, mesh, props, joint: fig.joint,
    /** How far the eye is, m: from afar every second or third frame is enough for the joints (the place is new in each). */
    detail(d) { afar = d > FAR[1] ? 2 : d > FAR[0] ? 1 : 0; },
    // stirred by its captain it glows a little, whenever nothing else is to be told
    tint(hex, k) { const stirred = !k && !!props.flag && !!motion?.inspired; if (k === tintK && !k && stirred === lit) return; tintK = k; lit = stirred; mat.emissive.copy(tintC.set(stirred ? '#692e0a' : hex)).multiplyScalar(stirred ? 1 : k); },
    reset() { fig.reset(); Object.assign(st, { t: 0, travel: 0, stroke: 0, screen: 0, brace: 0, rush: 0, stride: 0, hold: 1, fall: 0, wind: 0 }); },
    update(anim, dt, env = {}) {
      if (anim.freeze) dt = 0;
      const f = anim.fight?.pose, down = f === 'down', v0 = anim.speed || 0;
      root.visible = f !== 'gone'; if (!root.visible) return;
      motion = env.motion || null;
      if (idle < afar && was === f) { idle++; owed += dt; return; }
      dt += owed; idle = owed = 0; was = f;
      const to = (a, b, r) => a + (b - a) * (1 - Math.exp(-r * dt)), m = motion || {};
      st.t += dt; if (!down) st.travel += v0 * dt;
      // the blow is where the fight says it is at any frame rate; only a lost one eases back
      st.stroke = m.stroke && id !== 'mortar' ? m.stroke : to(st.stroke, 0, 19);
      st.screen = to(st.screen, m.screen ? 1 : 0, 11); st.brace = to(st.brace, m.shield ? 1 : 0, 14); st.rush = to(st.rush, m.charge || 0, 12);
      st.stride = to(st.stride, down ? 0 : Math.min(1, v0 / 2.4), 12); st.hold = to(st.hold, down ? 0 : 1, down ? 9 : 5); st.fall = to(st.fall, down ? 1 : 0, 5);
      if (kind.seat) { horse(dt, v0); whole.rotation.z = 1.35 * st.fall; whole.position.y = .28 * st.fall; }
      if (kind.back) {
        ground.rotation.z = .3 * st.fall; ground.position.y = -.12 * st.fall; const r = id === 'engine' ? .513 : .44;
        for (const n of PROPS[id]) if (n[0] === 'w' && n.length === 2) props[n].rotation.x = st.travel / r;
      }
      // its own blows are drawn above; the clips stand, walk, flinch and fall
      const own = anim.fight && !['hurt', 'stagger', 'parried', 'knock', 'down'].includes(f);
      const a = Object.assign(plain, anim, { armed: false, fight: own || kind.seat && down ? null : anim.fight }, kind.seat ? { speed: 0, pose: 'idle' } : null);
      let g = env.ground ? env : null;
      if (g && kind.back) { const y = env.yaw || 0, d = kind.back * scale; g = { ...env, pos: [env.pos[0] - Math.sin(y) * d, env.pos[1], env.pos[2] - Math.cos(y) * d] }; }
      fig.update(a, dt, kind.seat ? null : g); rig.root.visible = true;
    },
  };
}

/** What a soldier does in a line-up, one thing after another: every piece it was given is seen at its work. t in seconds. */
export function drill(id, t, out = {}) {
  const S = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, u = t % 7;
  Object.assign(out, { stroke: 0, kick: 0, load: 0, charge: 0, shield: false, screen: false, signal: 0, inspired: false });
  const blow = (a) => { const x = u - a; return x < 0 || x > 1.3 ? 0 : x < .42 ? -S(x / .36) : x < .55 ? -1 + 2 * S((x - .42) / .1) : 1 - S((x - .6) / .65); };
  if (id === 'engine' || id === 'shooter') { const x = t % 3.5; out.load = x < 2.4 ? S(x / 2.2) : 0; const s = x - 2.4; out.kick = s < 0 ? 0 : s < .05 ? S(s / .05) : 1 - S((s - .05) / .32); return out; }
  if (id === 'mortar') { const s = u - 4; out.load = s < 0 ? S(u / 3.6) : 0; out.stroke = s < 0 ? -.9 * out.load : s < .14 ? S(s / .14) : s < .5 ? 1 : Math.max(0, 1 - (s - .5) / 1.2); return out; }
  out.stroke = blow(.8);
  if (id === 'pavise') { out.screen = u > 2.8 && u < 4.4; out.shield = u > 5 && u < 6; }
  if (id === 'lancer') out.charge = u > 3 && u < 5.4 ? S((u - 3) / .5) * (1 - S((u - 4.9) / .5)) : 0;
  if (id === 'standard' || id === 'king') out.signal = u > 3.4 && u < 5 ? Math.sin(PI * (u - 3.4) / 1.6) : 0;
  if (id === 'sapper') out.stroke += blow(3.6);
  return out;
}
