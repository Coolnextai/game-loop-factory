// Gear drawn on the hero (plan SC.8): the looks (looks.js) as boxes on the sockets of the figure's skeleton.
// dressFigure(rig) takes over what the rig held (rig.inHand, rig.onBack: figure.js shows one or the other as
// the blade is drawn or sheathed) and puts there whatever is worn now; wear(worn) swaps what changed.
import * as THREE from 'three';
import { dressPart } from './finery.js';
import { SOCKETS } from './looks.js';
import { bladeEnds } from './blade-track.js';
import { GRIP } from './rig.js';
import { boxed, shineOf, tempered, tierable } from './temper.js';

export function dressFigure(rig, sockets = SOCKETS.biped) {
  const P = rig.rest;
  // each socket a group on its bone, placed at rest (call before the figure first moves)
  const place = (bone, m) => {
    const g = new THREE.Group(); const b = rig.B(bone);
    const local = new THREE.Matrix4().copy(b.matrixWorld).invert().multiply(m);
    local.decompose(g.position, g.quaternion, g.scale); b.add(g); return g;
  };
  rig.root.updateMatrixWorld(true);
  const at = {};
  // the fist: +y along the thumb (the hand bone's +z), the grip in the palm
  at.hand = new THREE.Group();
  at.hand.position.set(0, GRIP.along, 0); at.hand.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...GRIP.axis));
  rig.B(sockets.hand).add(at.hand);
  // across the back, the hilt over the right shoulder (the hero's right is -x), +y down toward the left hip
  const y = new THREE.Vector3(0.45, -0.89, 0).normalize(); const z = new THREE.Vector3(0, 0, -1);
  at.back = place(sockets.back, new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z).setPosition(-0.2, 1.56, -0.17));
  at.chest = place(sockets.chest, new THREE.Matrix4().setPosition(P.spine_02.clone().lerp(P.neck_01, 0.5)));
  at.hip = place(sockets.hip, new THREE.Matrix4().setPosition(P.thigh_l.clone().add(new THREE.Vector3(0.08, 0.1, 0.06))));
  // what the rig held is ours now
  for (const o of [rig.inHand, rig.onBack]) o?.parent?.remove(o);
  const hand = new THREE.Group(); at.hand.add(hand);
  const back = new THREE.Group(); at.back.add(back);
  // a weapon whose look is sheathed at the hip (a pistol, SR.2) hangs there instead, shown with the back's
  // (the right hip, outside the thigh, the barrel down: the hero's right is -x)
  const holster = place(sockets.hip, new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(P.thigh_r.clone().add(new THREE.Vector3(-0.1, 0.02, 0.02))));
  const hip = new THREE.Group(); holster.add(hip);
  // the left hand: a bow, drawn like the blade; or a shield, on the arm or slung over the back (sling)
  at.fist = new THREE.Group(); at.fist.position.set(0, GRIP.along, 0); rig.B(sockets.fist).add(at.fist);
  const fist = new THREE.Group(), arm = new THREE.Group(), slung = new THREE.Group(); at.fist.add(fist, arm);
  const sling = place(sockets.back, new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)).setPosition(P.spine_03.clone().add(new THREE.Vector3(0, 0.02, -0.2))));
  sling.add(slung);
  rig.edge = null; rig.inHand = hand; rig.onBack = back; rig.onHip = hip; rig.inFist = fist; rig.onArm = arm; rig.slung = slung; rig.bow = null;

  const mats = new Map();
  const mat = (c) => { if (!mats.has(c)) { const m = new THREE.MeshLambertMaterial({ color: c }); mats.set(c, m); rig.mats.push(m); } return mats.get(c); };
  let enamel;
  const build = (L, drawing) => {
    let skin = drawing && dressPart(drawing, L);
    const worked = L.tier != null && tierable(L.id); // a smith's grade: the same shape in another metal
    if (worked) { const plain = skin || boxed(L.parts); skin = tempered(plain, L.id, L.tier); plain.dispose(); }
    if (skin) {
      if (!enamel) {
        enamel = new THREE.MeshLambertMaterial({vertexColors:true});
        rig.mats.push(enamel);
      }
      const mesh = new THREE.Mesh(skin,enamel);
      mesh.name=L.id;
      if (drawing) mesh.userData.finish=drawing;
      const shine = worked && shineOf(L.id, L.tier, skin); if (shine) mesh.add(shine);
      return mesh;
    }
    const g = new THREE.Group(); g.name = L.id;
    for (const p of L.parts) { const m = new THREE.Mesh(new THREE.BoxGeometry(...p.size), mat(p.color)); m.position.fromArray(p.at); g.add(m); }
    return g;
  };
  /** On the back as its look says (looks.js lie), inside a group of its own: what is worn may still push that out (artkit.js). */
  const lay = (m, lie) => {
    if (!lie) return m;
    const g = new THREE.Group(); g.name = m.name; g.userData.finish = m.userData.finish; m.rotation.set(lie.turn[0], 0, lie.turn[1]); m.position.fromArray(lie.at); g.add(m); return g;
  };
  const on = {}; // slot -> { key, groups }
  // The string from tip to tip and the arrow on it: pull 0 (at rest) to 1 (at the cheek), arrow laid on or not.
  // How far back the hand on it is, in the fist's space, comes back for the pose (figure.js).
  function stringed(bow, [tip, back]) {
    const cord = mat('#f2dfb8'), wood = mat('#c98b4a'), iron = mat('#dfe9ee');
    const thin = () => { const m = new THREE.Mesh(new THREE.BoxGeometry(.012, .012, 1), cord); bow.add(m); return m; };
    const up = thin(), low = thin(), arrow = new THREE.Group(); bow.add(arrow);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(.018, .74, .018), wood); shaft.position.y = .37;
    const head = new THREE.Mesh(new THREE.OctahedronGeometry(.045).scale(.7, 1.6, .7), iron); head.position.y = .77;
    const vane = new THREE.Mesh(new THREE.BoxGeometry(.07, .13, .012), cord); vane.position.y = .1; arrow.add(shaft, head, vane);
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    const lay = (m, z, y) => { a.set(0, back, z); b.set(0, y, 0); m.position.copy(a).add(b).multiplyScalar(.5); m.scale.z = a.distanceTo(b); m.rotation.x = Math.atan2(a.y - b.y, b.z - a.z); };
    const set = (pull, laid) => { const y = back - .4 * pull; lay(up, tip, y); lay(low, -tip, y); arrow.visible = laid; arrow.position.y = y; return -y; };
    set(0, false);
    return set;
  }
  const clear = (slot) => { for (const g of on[slot]?.groups || []) { g.parent?.remove(g); g.traverse((o) => o.geometry?.dispose()); } delete on[slot]; };

  return {
    sockets: at,
    /** What each slot shows now: { slot: look id } (for the tests and the page check). */
    shown: () => Object.fromEntries(Object.entries(on).map(([k, v]) => [k, v.show])),
    /** Puts on what is worn ({ weapon, body?, charm? }: looks from looks.js wornLooks); what did not change stays. */
    wear(worn, drawing, fit) {
      for (const slot of new Set([...Object.keys(on), ...Object.keys(worn)])) {
        const L = worn[slot];
        const shape = L && JSON.stringify([L.parts,L.edge,L.radius,L.lie]);
        const key = L ? `${drawing || ''}:${L.id}:${L.grip2 || 0}:${L.sheath || ''}:${L.socket}:${L.trim || ""}:${L.tint || ""}:${L.tier ?? ""}:${shape}` : null;
        if (on[slot]?.key === key && on[slot].fit === fit) continue;
        const sameEdge = slot === 'weapon' && L && on[slot]?.shape === shape ? rig.edge : null;
        clear(slot);
        if (slot === 'weapon') { rig.grip2 = 0; rig.edge = null; rig.heldParts = null; rig.heldLook = null; rig.heldRadius = null; rig.bow = null; rig.hold = null; }
        if (!L) continue;
        if (slot === 'weapon') {
          // in the hand and, sheathed, on the back (or the hip): figure.js shows the one or the other
          rig.edge = sameEdge || L.edge || bladeEnds(L.parts);
          rig.heldParts = L.parts;
          rig.heldLook = L;
          rig.heldRadius = L.radius;
          const a = build(L, drawing), b = lay(build(L, drawing), L.lie); rig.hold = L.hold || null;
          (L.socket === 'fist' ? fist : hand).add(a);
          if (L.string) rig.bow = stringed(a, L.string);
          if (L.sheath === 'hip') hip.add(b);
          else { fit?.(b, 'back'); back.add(b); }
          on[slot] = { key, fit, show: `${L.id}:${L.parts[0].color}`, shape, groups: [a, b] };
          rig.grip2 = L.grip2 || 0; // two hands on it: figure.js reaches the left hand there
        } else if (slot === 'off') {
          const a = build(L, drawing), b = build(L, drawing);
          arm.add(a); fit?.(b, 'back'); slung.add(b);
          on[slot] = { key, fit, show: `${L.id}:${L.parts[0].color}`, groups: [a, b] };
        } else {
          const g = build(L, drawing);
          fit?.(g, L.socket);
          at[L.socket].add(g);
          on[slot] = { key, fit, show: `${L.id}:${L.parts[0].color}`, groups: [g] };
        }
      }
    },
  };
}
