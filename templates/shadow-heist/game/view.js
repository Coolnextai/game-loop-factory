// Shadow Heist — Three.js view. Reads game state, never changes it.
import * as THREE from './vendor/three.module.js';

const COLORS = {
  floor: 0x1a1d26,
  shadow: 0x07080c,
  wall: 0x4a4458,
  player: 0xb8f2e6,
  playerSafe: 0xffffff,
  guard: 0xf4a259,
  guardAlert: 0xff3b3b,
  guardRecover: 0x6b6f7a,
  cone: 0xffe8a3,
  coneAlert: 0xff6b6b,
  loot: 0x9b8cff,
  exitClosed: 0x5c6378,
  exitOpen: 0x55e39b,
};
const DX = [0, 0, 1, 0, -1];
const DY = [0, -1, 0, 1, 0];

export function createView(canvas, initialState) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0c11);
  scene.fog = new THREE.Fog(0x0b0c11, 24, 50);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
  scene.add(new THREE.HemisphereLight(0xc8c0ff, 0x0b0c11, 0.9));
  const moon = new THREE.DirectionalLight(0xdfe6ff, 1.2);
  moon.position.set(-6, 18, 8);
  scene.add(moon);

  let built = null;

  // A guard's vision as floor tiles, using the same rule as logic.js (cone,
  // range, walls block). Drawn only; the rules live in logic.js.
  function visibleTiles(state, g) {
    const out = [];
    const f = g.facing;
    const gx = g.prog >= 500 ? g.nx : g.tx;
    const gy = g.prog >= 500 ? g.ny : g.ty;
    for (let ahead = 1; ahead <= state.p.vision_range; ahead++) {
      const reach = Math.floor((ahead * state.p.vision_cone) / 4);
      for (let side = -reach; side <= reach; side++) {
        const x = gx + DX[f] * ahead + DY[f] * side * -1;
        const y = gy + DY[f] * ahead + DX[f] * side;
        if (x < 0 || y < 0 || x >= state.w || y >= state.h || state.walls[y * state.w + x]) continue;
        if (clearLine(state, gx, gy, x, y)) out.push([x, y]);
      }
    }
    return out;
  }

  function clearLine(state, ax, ay, bx, by) {
    let x = ax; let y = ay;
    const dx = Math.abs(bx - ax); const dy = -Math.abs(by - ay);
    const sx = ax < bx ? 1 : -1; const sy = ay < by ? 1 : -1;
    let err = dx + dy;
    while (x !== bx || y !== by) {
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
      if ((x !== bx || y !== by) && state.walls[y * state.w + x]) return false;
    }
    return true;
  }

  function build(state) {
    if (built) scene.remove(built.root);
    const root = new THREE.Group();
    const { w, h, walls, shadow } = state;
    const tileGeo = new THREE.PlaneGeometry(1, 1);
    const floorMat = new THREE.MeshStandardMaterial({ color: COLORS.floor, roughness: 0.95 });
    const shadowMat = new THREE.MeshStandardMaterial({ color: COLORS.shadow, roughness: 1 });
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (walls[y * w + x]) continue;
        const t = new THREE.Mesh(tileGeo, shadow[y * w + x] ? shadowMat : floorMat);
        t.rotation.x = -Math.PI / 2;
        t.position.set(x, 0, y);
        root.add(t);
      }
    }

    const wallCount = walls.reduce((a, b) => a + b, 0);
    const wallMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 0.7, 1),
      new THREE.MeshStandardMaterial({ color: COLORS.wall, roughness: 0.8 }),
      wallCount,
    );
    const m = new THREE.Matrix4();
    let i = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!walls[y * w + x]) continue;
        m.makeTranslation(x, 0.35, y);
        wallMesh.setMatrixAt(i++, m);
      }
    }
    root.add(wallMesh);

    const player = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.7, 16),
      new THREE.MeshStandardMaterial({ color: COLORS.player, emissive: COLORS.player, emissiveIntensity: 0.4 }),
    );
    root.add(player);

    const guards = state.guards.map(() => {
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.32, 0.8, 16),
        new THREE.MeshStandardMaterial({ color: COLORS.guard, emissive: COLORS.guard, emissiveIntensity: 0.25 }),
      );
      root.add(body);
      return body;
    });

    // vision cones: one pool of floor quads, reused every frame
    const coneMat = new THREE.MeshBasicMaterial({ color: COLORS.cone, transparent: true, opacity: 0.24, depthWrite: false });
    const coneAlertMat = new THREE.MeshBasicMaterial({ color: COLORS.coneAlert, transparent: true, opacity: 0.28, depthWrite: false });
    const conePool = [];
    const maxCone = state.guards.length * 64;
    for (let k = 0; k < maxCone; k++) {
      const q = new THREE.Mesh(tileGeo, coneMat);
      q.rotation.x = -Math.PI / 2;
      q.visible = false;
      root.add(q);
      conePool.push(q);
    }

    const lootGeo = new THREE.OctahedronGeometry(0.22);
    const lootMat = new THREE.MeshStandardMaterial({ color: COLORS.loot, emissive: COLORS.loot, emissiveIntensity: 0.8 });
    const loot = state.loot.map((c) => {
      const mesh = new THREE.Mesh(lootGeo, lootMat);
      mesh.position.set(c.x, 0.45, c.y);
      root.add(mesh);
      return mesh;
    });

    const exit = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.06, 0.8),
      new THREE.MeshStandardMaterial({ color: COLORS.exitClosed, emissive: COLORS.exitClosed, emissiveIntensity: 0.5 }),
    );
    exit.position.set(state.exit.x, 0.04, state.exit.y);
    root.add(exit);

    scene.add(root);
    camera.position.set(w / 2 - 0.5, Math.max(w, h) * 0.95, h / 2 + h * 0.55);
    camera.lookAt(w / 2 - 0.5, 0, h / 2 - 0.5);
    built = { root, player, guards, loot, exit, conePool, coneMat, coneAlertMat };
  }

  function lerpPos(e) {
    const t = e.prog / 1000;
    return [e.tx + (e.nx - e.tx) * t, e.ty + (e.ny - e.ty) * t];
  }

  function render(state, timeMs = 0) {
    if (!built || built.guards.length !== state.guards.length) build(state);
    const [px, py] = lerpPos(state.player);
    built.player.position.set(px, 0.35, py);
    const safe = state.player.invuln > 0 && Math.floor(state.tick / 3) % 2 === 0;
    const hidden = state.shadow[Math.round(py) * state.w + Math.round(px)] === 1;
    built.player.material.color.setHex(safe ? COLORS.playerSafe : COLORS.player);
    built.player.material.emissiveIntensity = hidden ? 0.05 : 0.4;

    let used = 0;
    state.guards.forEach((g, i) => {
      const [gx, gy] = lerpPos(g);
      const mesh = built.guards[i];
      mesh.position.set(gx, 0.4, gy);
      const c = g.recover > 0 ? COLORS.guardRecover : g.alert > 0 ? COLORS.guardAlert : COLORS.guard;
      mesh.material.color.setHex(c);
      mesh.material.emissive.setHex(c);
      if (g.recover > 0) return;
      for (const [x, y] of visibleTiles(state, g)) {
        if (used >= built.conePool.length) break;
        const q = built.conePool[used++];
        q.position.set(x, 0.02, y);
        q.material = g.alert > 0 ? built.coneAlertMat : built.coneMat;
        q.visible = true;
      }
    });
    for (let k = used; k < built.conePool.length; k++) built.conePool[k].visible = false;

    state.loot.forEach((c, i) => {
      built.loot[i].visible = !c.taken;
      built.loot[i].rotation.y = timeMs / 400 + i;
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
