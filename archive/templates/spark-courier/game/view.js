// Spark Courier — Three.js view. Reads game state, never changes it.
import * as THREE from './vendor/three.module.js';

const COLORS = {
  floor: 0x1b2230,
  wall: 0x3a4660,
  player: 0x7fe3ff,
  playerHurt: 0xffffff,
  drone: 0xff5a5f,
  droneStunned: 0x6b6f7a,
  cell: 0xffd166,
  exitClosed: 0x5c6378,
  exitOpen: 0x55e39b,
};

export function createView(canvas, initialState) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0e121a);
  scene.fog = new THREE.Fog(0x0e121a, 22, 46);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
  scene.add(new THREE.HemisphereLight(0xbfd8ff, 0x10131a, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(-8, 18, 6);
  scene.add(sun);

  let built = null;

  function build(state) {
    if (built) scene.remove(built.root);
    const root = new THREE.Group();
    const { w, h, walls } = state;
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshStandardMaterial({ color: COLORS.floor, roughness: 0.95 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(w / 2 - 0.5, 0, h / 2 - 0.5);
    root.add(floor);

    const wallCount = walls.reduce((a, b) => a + b, 0);
    const wallMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 0.8, 1),
      new THREE.MeshStandardMaterial({ color: COLORS.wall, roughness: 0.7 }),
      wallCount,
    );
    const m = new THREE.Matrix4();
    let i = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!walls[y * w + x]) continue;
        m.makeTranslation(x, 0.4, y);
        wallMesh.setMatrixAt(i++, m);
      }
    }
    root.add(wallMesh);

    const player = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 24, 16),
      new THREE.MeshStandardMaterial({ color: COLORS.player, emissive: COLORS.player, emissiveIntensity: 0.6 }),
    );
    root.add(player);

    const drones = state.drones.map(() => {
      const d = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.34),
        new THREE.MeshStandardMaterial({ color: COLORS.drone, emissive: COLORS.drone, emissiveIntensity: 0.35 }),
      );
      root.add(d);
      return d;
    });

    const cellGeo = new THREE.TorusGeometry(0.2, 0.07, 10, 20);
    const cellMat = new THREE.MeshStandardMaterial({ color: COLORS.cell, emissive: COLORS.cell, emissiveIntensity: 0.7 });
    const cells = state.cells.map((c) => {
      const mesh = new THREE.Mesh(cellGeo, cellMat);
      mesh.position.set(c.x, 0.45, c.y);
      root.add(mesh);
      return mesh;
    });

    const exit = new THREE.Mesh(
      new THREE.TorusGeometry(0.38, 0.06, 10, 32),
      new THREE.MeshStandardMaterial({ color: COLORS.exitClosed, emissive: COLORS.exitClosed, emissiveIntensity: 0.4 }),
    );
    exit.rotation.x = -Math.PI / 2;
    exit.position.set(state.exit.x, 0.08, state.exit.y);
    root.add(exit);

    scene.add(root);
    camera.position.set(w / 2 - 0.5, Math.max(w, h) * 0.95, h / 2 + h * 0.55);
    camera.lookAt(w / 2 - 0.5, 0, h / 2 - 0.5);
    built = { root, player, drones, cells, exit };
  }

  function lerpPos(e) {
    const t = e.prog / 1000;
    return [e.tx + (e.nx - e.tx) * t, e.ty + (e.ny - e.ty) * t];
  }

  function render(state, timeMs = 0) {
    if (!built || built.drones.length !== state.drones.length) build(state);
    const [px, py] = lerpPos(state.player);
    built.player.position.set(px, 0.35, py);
    const blink = state.player.invuln > 0 && Math.floor(state.tick / 3) % 2 === 0;
    built.player.material.color.setHex(blink ? COLORS.playerHurt : COLORS.player);
    state.drones.forEach((d, i) => {
      const [dx, dy] = lerpPos(d);
      const mesh = built.drones[i];
      mesh.position.set(dx, 0.4 + Math.sin(timeMs / 300 + i) * 0.05, dy);
      mesh.rotation.y = timeMs / 500 + i;
      const c = d.stun > 0 ? COLORS.droneStunned : COLORS.drone;
      mesh.material.color.setHex(c);
      mesh.material.emissive.setHex(c);
    });
    state.cells.forEach((c, i) => {
      built.cells[i].visible = !c.taken;
      built.cells[i].rotation.y = timeMs / 400 + i;
    });
    const open = state.collected >= state.required;
    built.exit.material.color.setHex(open ? COLORS.exitOpen : COLORS.exitClosed);
    built.exit.material.emissive.setHex(open ? COLORS.exitOpen : COLORS.exitClosed);
    renderer.render(scene, camera);
  }

  function resize() {
    const r = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.floor(r.width));
    const height = Math.max(1, Math.floor(r.height));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  build(initialState);
  resize();
  window.addEventListener('resize', resize);
  return { render, rebuild: build, resize };
}
