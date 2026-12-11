// The mechanisms drawn in whitebox: plain boxes and discs in a few flat
// colours, moved and recoloured from mechs.js's state every frame. Doors with
// a key are yellow like their keys; doors opened by switches or plates are
// blue; a switch's head and a plate turn green when on. No effects.
import * as THREE from 'three';

export const MECH_COLORS = {
  keyDoor: '#d6b24a', door: '#7f9fc8', key: '#e0b83c', post: '#9aa3ad', off: '#cf5a4c', on: '#5fae5f',
  plate: '#8fa3b8', crate: '#c49a68', breakable: '#b9a78e', cracked: '#9a8a72', checkpoint: '#8cc6d4', reached: '#3fa7c4', goal: '#e0b84f',
};

/** Adds the meshes to the scene; returns update(t) that follows the mechanisms' state. */
export function addMechMeshes(scene, mechs, mat) {
  const C = MECH_COLORS;
  const box = (w, h, d, color) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  const items = mechs.list.map((m) => {
    const g = new THREE.Group(); scene.add(g);
    g.position.set(...m.at); g.rotation.y = m.yaw || 0;
    const it = { m, g };
    if (m.kind === 'door') { it.body = box(m.half[0] * 2, m.half[1] * 2, m.half[2] * 2, m.key ? C.keyDoor : C.door); it.body.position.y = m.half[1]; g.add(it.body); }
    if (m.kind === 'breakable') { it.body = box(m.half[0] * 2, m.half[1] * 2, m.half[2] * 2, C.breakable); it.body.position.y = m.half[1]; g.add(it.body); }
    if (m.kind === 'crate') { it.body = box(m.half[0] * 2, m.half[1] * 2, m.half[2] * 2, C.crate); it.body.position.y = m.half[1]; g.add(it.body); }
    if (m.kind === 'key') { it.body = box(0.24, 0.24, 0.24, C.key); it.body.rotation.set(Math.PI / 4, 0, Math.PI / 4); g.add(it.body); }
    if (m.kind === 'switch') {
      const post = box(0.24, 1.0, 0.24, C.post); post.position.y = 0.5; g.add(post);
      it.head = box(0.38, 0.3, 0.38, C.off); it.head.position.y = 1.15; g.add(it.head);
    }
    if (m.kind === 'plate') { it.body = box(m.half[0] * 2, 0.06, m.half[2] * 2, C.plate); it.body.position.y = 0.03; g.add(it.body); }
    if (m.kind === 'checkpoint') {
      it.body = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.08, 24), mat(C.checkpoint)); it.body.position.y = 0.04; g.add(it.body);
      it.pole = box(0.1, 1.8, 0.1, C.checkpoint); it.pole.position.y = 0.9; g.add(it.pole);
    }
    if (m.kind === 'goal') {
      it.body = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.1, 28), mat(C.goal)); it.body.position.y = 0.05; g.add(it.body);
      it.pole = box(0.16, 2.6, 0.16, C.goal); it.pole.position.y = 1.3; g.add(it.pole);
    }
    return it;
  });

  return function update(t) {
    for (const it of items) {
      const { m, g } = it;
      switch (m.kind) {
        case 'door': g.position.y = m.at[1] - m.drop; g.visible = !m.isOpen; break;
        case 'crate': g.position.set(...m.pos); break;
        case 'breakable': g.visible = !m.broken; it.body.material = mat(m.hp < m.hpMax ? C.cracked : C.breakable); break;
        case 'key': g.visible = !m.done; it.body.position.y = 0.9 + 0.08 * Math.sin(t * 2.5); it.body.rotation.y = t * 1.6; break;
        case 'switch': it.head.material = mat(m.on ? C.on : C.off); break;
        case 'plate': it.body.position.y = m.down ? 0.01 : 0.03; it.body.material = mat(m.down ? C.on : C.plate); break;
        case 'checkpoint': it.body.material = it.pole.material = mat(m.done ? C.reached : C.checkpoint); break;
        case 'goal': it.body.material = it.pole.material = mat(m.done ? C.on : C.goal); break;
        default:
      }
    }
  };
}
