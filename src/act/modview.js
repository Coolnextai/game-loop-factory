// What the gameplay modules draw (their shapes(), mods/index.js), in whitebox:
//   ring  a ring on a thin pole standing at `at`, or hanging in the air at `ring` (air: no pole);
//         `hot`: the one the crosshair is on, drawn in green. The pole is only
//         drawn: nothing stands in the way there.
//   mark  where the crosshair holds (a small ball at `at`): green when a shot would hold there,
//         grey when not (too far, a surface the hook does not hold, no ropes left in the air).
//   rope  a thin line from the hero's chest (chest m above the feet drawn this frame) to `to`.
//   person  a figure (lavender, unarmed) standing at `at`, facing `yaw`, breathing (the idle clip)
//   sign  a stone slab of `size` standing at `at`, facing `yaw`
//   altar  a gold block of `size` (an altar's cards: mods/cards.js), its top cube turning while it is open;
//          grey while its room's foes stand, grey with no top cube once spent
// Meshes are made the first time a shape's id is seen and hidden when it is not there; a ring the
// camera is right by (just pulled past it) is hidden too, so it does not fill the view.
import * as THREE from 'three';
import { createFigure } from './figure.js';

const COLORS = { ring: '#5d6670', hot: '#4caf50', pole: '#8b939b', rope: '#3b3f44', no: '#9aa1a8', person: '#c4a8e0', sign: '#8d8478', altar: '#d4a73c', altarOff: '#6f675a' };

export function addModMeshes(scene, mods, mat, { lib = null } = {}) {
  const list = mods.filter((m) => m.shapes);
  if (!list.length) return null;
  const meshes = new Map();
  // plain colours: the grid of the level's material turns a thin ring into mostly lines
  const flat = (color) => new THREE.MeshLambertMaterial({ color });
  const ringMat = flat(COLORS.ring); const hotMat = flat(COLORS.hot); const ropeMat = flat(COLORS.rope); const noMat = flat(COLORS.no);
  const Y = new THREE.Vector3(0, 1, 0);

  function make(s) {
    const g = new THREE.Group(); scene.add(g);
    if (s.type === 'ring') {
      const h = s.ring[1] - s.at[1];
      if (!s.air) { const pole = new THREE.Mesh(new THREE.BoxGeometry(0.08, h - 0.3, 0.08), mat(COLORS.pole)); pole.position.y = (h - 0.3) / 2; g.add(pole); }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.06, 8, 20), ringMat); ring.position.y = h; g.add(ring);
      g.userData.ring = ring;
    } else if (s.type === 'mark') {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), hotMat); g.add(ball);
      g.userData.ball = ball;
    } else if (s.type === 'rope') {
      const line = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 6), ropeMat); g.add(line);
      g.userData.line = line;
    } else if (s.type === 'person' && lib) {
      const fig = createFigure(lib, { color: COLORS.person, weapon: null }); g.add(fig.root);
      g.userData.fig = fig;
    } else if (s.type === 'sign') {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(...s.size), mat(COLORS.sign)); slab.position.y = s.size[1] / 2; g.add(slab);
    } else if (s.type === 'altar') {
      const on = flat(COLORS.altar); const off = flat(COLORS.altarOff);
      const block = new THREE.Mesh(new THREE.BoxGeometry(...s.size), on); block.position.y = s.size[1] / 2; g.add(block);
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), on); top.position.y = s.size[1] + 0.45; g.add(top);
      Object.assign(g.userData, { top, block, on, off });
    }
    return g;
  }
  let clock = 0;

  return function update(feet, eye = null, dt = 0) {
    clock += dt;
    const seen = new Set();
    for (const m of list) {
      for (const s of m.shapes()) {
        const id = `${m.id}:${s.id}`; seen.add(id);
        if (!meshes.has(id)) meshes.set(id, make(s));
        const g = meshes.get(id); g.visible = true;
        if (s.type === 'ring') {
          g.position.set(...s.at);
          if (eye && Math.hypot(eye.x - s.at[0], eye.z - s.at[2]) < 1.8 && eye.y > Math.min(s.at[1], s.ring[1] - 1) - 0.5 && eye.y < s.ring[1] + 1) g.visible = false;
          g.userData.ring.material = s.hot ? hotMat : ringMat;
          g.userData.ring.rotation.y += s.hot ? 0.04 : 0;
        } else if (s.type === 'mark') {
          g.position.set(...s.at);
          g.userData.ball.material = s.ok ? hotMat : noMat;
        } else if (s.type === 'rope') {
          const a = new THREE.Vector3(feet[0], feet[1] + (s.chest ?? 1.45), feet[2]); const b = new THREE.Vector3(...s.to);
          const d = b.clone().sub(a); const l = d.length();
          g.position.copy(a).addScaledVector(d, 0.5);
          g.userData.line.scale.set(1, Math.max(0.01, l), 1);
          g.quaternion.setFromUnitVectors(Y, d.normalize());
        } else if (s.type === 'altar') {
          g.position.set(...s.at); g.rotation.y = s.yaw || 0;
          const lit = s.state !== 'locked' && s.state !== 'spent'; const u = g.userData;
          u.block.material = u.top.material = lit ? u.on : u.off;
          u.top.visible = s.state !== 'spent';
          u.top.rotation.y += s.open ? 0.08 : lit ? 0.01 : 0;
        } else if (s.type === 'person' || s.type === 'sign') {
          g.position.set(...s.at); g.rotation.y = s.yaw || 0;
          g.userData.fig?.update({ pose: 'idle', speed: 0, t: clock, acc: 0, turn: 0, armed: false }, dt, null);
        }
      }
    }
    for (const [id, g] of meshes) if (!seen.has(id)) g.visible = false;
  };
}
