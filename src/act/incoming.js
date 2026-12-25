// The blows that are coming at the hero (combat.js cb.incoming): a mark on the ground at the hero's feet, towards whoever
// strikes. It fills as the blow is drawn back and flares when a turn or a roll begun now would meet it. No words, so a
// fight against many is read from the ground the hero stands on; it never writes back.
import * as THREE from 'three';

const MOST = 4, SPAN = 0.62; // marks at a time; rad each covers
export function comingBlows(scene) {
  const meshes = [];
  const make = () => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.2, 10, 1, Math.PI / 2 - SPAN / 2, SPAN), // its middle at +z once laid flat
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
    m.geometry.rotateX(Math.PI / 2); m.renderOrder = 16; m.visible = false; scene.add(m); return m;
  };
  return {
    meshes,
    /** blows: cb.incoming(); feet: where the hero is drawn. */
    paint(blows, feet) {
      blows.slice(0, MOST).forEach((b, i) => {
        const m = meshes[i] ||= make(), k = b.now ? 1.22 : 0.86 + 0.14 * b.u;
        m.visible = true; m.position.set(feet[0], feet[1] + 0.08, feet[2]); m.rotation.y = b.yaw; m.scale.set(k, 1, k);
        m.material.color.set(b.now ? '#ff3b2f' : '#ffc24a'); m.material.opacity = b.now ? 1 : 0.25 + 0.5 * b.u;
      });
      for (let i = Math.min(blows.length, MOST); i < meshes.length; i++) meshes[i].visible = false;
    },
  };
}
