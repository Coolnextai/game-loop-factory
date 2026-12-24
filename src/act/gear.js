// Gear drawn on the hero (plan SC.8): the looks (looks.js) as boxes on the sockets of the figure's skeleton.
// dressFigure(rig) takes over what the rig held (rig.inHand, rig.onBack: figure.js shows one or the other as
// the blade is drawn or sheathed) and puts there whatever is worn now; wear(worn) swaps what changed.
import * as THREE from 'three';
import { dressPart } from './finery.js';
import { SOCKETS } from './looks.js';
import { bladeEnds } from './blade-track.js';
import { GRIP } from './rig.js';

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
  rig.edge = null; rig.inHand = hand; rig.onBack = back; rig.onHip = hip;

  const mats = new Map();
  const mat = (c) => { if (!mats.has(c)) { const m = new THREE.MeshLambertMaterial({ color: c }); mats.set(c, m); rig.mats.push(m); } return mats.get(c); };
  let enamel;
  const build = (L, drawing) => {
    const skin = drawing && dressPart(drawing, L);
    if (skin) {
      if (!enamel) {
        enamel = new THREE.MeshLambertMaterial({vertexColors:true});
        rig.mats.push(enamel);
      }
      const mesh = new THREE.Mesh(skin,enamel);
      mesh.name=L.id;
      mesh.userData.finish=drawing;
      return mesh;
    }
    const g = new THREE.Group(); g.name = L.id;
    for (const p of L.parts) { const m = new THREE.Mesh(new THREE.BoxGeometry(...p.size), mat(p.color)); m.position.fromArray(p.at); g.add(m); }
    return g;
  };
  const on = {}; // slot -> { key, groups }
  const clear = (slot) => { for (const g of on[slot]?.groups || []) { g.parent?.remove(g); g.traverse((o) => o.geometry?.dispose()); } delete on[slot]; };

  return {
    sockets: at,
    /** What each slot shows now: { slot: look id } (for the tests and the page check). */
    shown: () => Object.fromEntries(Object.entries(on).map(([k, v]) => [k, v.show])),
    /** Puts on what is worn ({ weapon, body?, charm? }: looks from looks.js wornLooks); what did not change stays. */
    wear(worn, drawing, fit) {
      for (const slot of new Set([...Object.keys(on), ...Object.keys(worn)])) {
        const L = worn[slot]; const key = L ? `${drawing || ''}:${L.id}:${L.grip2 || 0}:${L.sheath || ''}:${L.socket}:${L.trim || ""}:${L.tint || ""}:${JSON.stringify(L.parts)}` : null;
        if (on[slot]?.key === key && on[slot].fit === fit) continue;
        const sameEdge = slot === 'weapon' && L && on[slot]?.parts===JSON.stringify(L.parts) ? rig.edge : null;
        clear(slot);
        if (slot === 'weapon') { rig.grip2 = 0; rig.edge = null; }
        if (!L) continue;
        if (slot === 'weapon') {
          // in the hand and, sheathed, on the back (or the hip): figure.js shows the one or the other
          rig.edge = sameEdge || bladeEnds(L.parts);
          const a = build(L, drawing), b = build(L, drawing);
          hand.add(a);
          if (L.sheath === 'hip') hip.add(b);
          else { fit?.(b, 'back'); back.add(b); }
          on[slot] = { key, fit, show: `${L.id}:${L.parts[0].color}`, parts: JSON.stringify(L.parts), groups: [a, b] };
          rig.grip2 = L.grip2 || 0; // two hands on it: figure.js reaches the left hand there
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
