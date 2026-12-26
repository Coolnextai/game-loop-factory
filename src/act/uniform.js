// The army's plate on a figure of the common skeleton (host-art.js armour, cut up bone by bone): for sparring partners,
// who would stand there as bare bodies. Looks only: the body underneath still decides what is hit.
import * as T from 'three';
import { craft } from './finery.js';
import { armour } from './host-art.js';

const cloth = new Map();
/** { bone: geometry about its joint } of one uniform on this rest pose. */
export function uniformCut(id, rest) {
  const key = id + ':' + rest.Head.toArray().map((v) => v.toFixed(3));
  if (cloth.has(key)) return cloth.get(key);
  const made = {};
  armour(id, rest, (bone, matrix, draw) => {
    const c = craft(); draw(c);
    const g = c.finish().applyMatrix4(matrix), p = g.attributes.position, q = g.attributes.color;
    for (let i = 0; i < p.count; i += 3) {
      const mid = [0, 1, 2].map((a) => (p.getComponent(i, a) + p.getComponent(i + 1, a) + p.getComponent(i + 2, a)) / 3);
      const b = typeof bone === 'function' ? bone(...mid) : bone;
      if (!rest[b]) continue; // what is held or driven: these have their own
      const o = made[b] ??= { p: [], c: [] };
      for (let k = i; k < i + 3; k++) { o.p.push(p.getX(k) - rest[b].x, p.getY(k) - rest[b].y, p.getZ(k) - rest[b].z); o.c.push(q.getX(k), q.getY(k), q.getZ(k)); }
    }
    g.dispose();
  });
  const out = Object.fromEntries(Object.entries(made).map(([b, o]) => {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(o.p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(o.c, 3)); g.computeVertexNormals(); return [b, g];
  }));
  cloth.set(key, out); return out;
}

/** Puts it on a figure as it stands at bind, in place of the bare body. */
export function suit(rig, id) {
  const cut = uniformCut(id, rig.rest), mat = new T.MeshLambertMaterial({ vertexColors: true }), bones = new Map(rig.bodyMeshes.map((m) => [m.parent.name, m.parent]));
  mat.emissive.copy(rig.mats[0].emissive); rig.mats.push(mat); // it flushes red like the body when struck
  rig.root.updateMatrixWorld(true);
  const home = rig.root.matrixWorld.clone(); // a big one is the same body, scaled at its root
  const worn = [];
  for (const [name, g] of Object.entries(cut)) {
    const bone = bones.get(name) || rig.B(name); if (!bone) continue;
    const m = new T.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false;
    m.matrix.copy(bone.matrixWorld).invert().multiply(home).multiply(new T.Matrix4().setPosition(rig.rest[name])); bone.add(m); worn.push(m);
  }
  for (const m of rig.bodyMeshes) m.visible = false;
  rig.uniform = id;
  return worn;
}
