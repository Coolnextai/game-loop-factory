// Generic three.js view for adventure3d games. It draws what the contract
// gives it and nothing else: the terrain and objects of the world spec, the
// player and entities of observe(), objective beacons. It knows no game.
//
// Rule for world objects: an object whose id ever appears among observe()
// entities is drawn from the entity from then on (and hidden while the
// entity is absent). Other objects are static props.
import * as THREE from './vendor/three.module.js';
import * as E from './engine/index.js';
import { createTerrain } from './terrain.js';
import { shapeGeometry } from './shapes.js';
import { createHumanoid, createBeast, createLoot, createShot } from './figure.js';

// where the camera looks for ground higher than itself (the near plane reaches about this far)
const EYE_AROUND = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.75, 0.75], [-0.75, 0.75], [0.75, -0.75], [-0.75, -0.75]];

const KIND_COLORS = ['#e07a5f', '#81b29a', '#f2cc8f', '#6d597a', '#e5989b', '#83c5be', '#b5838d', '#ffb703', '#8ecae6', '#cdb4db'];

function kindColor(kind) {
  let h = 0;
  for (const ch of String(kind)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return KIND_COLORS[h % KIND_COLORS.length];
}

function jitter(color, i, amount) {
  const c = new THREE.Color(color);
  const r = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  const k = 1 + ((r - Math.floor(r)) - 0.5) * amount;
  return c.multiplyScalar(k);
}

export function createView(canvas, world, { sky = '#a9d6ea', light = 1 } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const skyColor = new THREE.Color(sky);
  scene.background = skyColor;
  const span = Math.max(world.sizeM[0], world.sizeM[1]);
  const fogNear = Math.min(span * 0.45, 260); const fogFar = Math.min(span * 1.6, 1100);
  scene.fog = new THREE.Fog(skyColor, fogNear, fogFar);

  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, Math.max(fogFar * 1.6, 1500));
  // light: 1 for day, lower for dusk and night (the design's look); observe().sky may change both
  const hemi = new THREE.HemisphereLight('#ffffff', '#55606a', 1.4 * (0.45 + 0.55 * light));
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff4dc', 2.2 * light);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -40; sc.right = 40; sc.top = 40; sc.bottom = -40; sc.near = 1; sc.far = 200;
  sun.shadow.bias = -0.0008;
  scene.add(sun, sun.target);

  // ---- terrain: blocky near the camera, smooth and coarse far away (terrain.js)
  const terrain = createTerrain(world, scene);
  const floor = terrain.floor;

  // ground and sea outside the world
  const groundColor = new THREE.Color((world.materials[world.materialIds[0]] || {}).color || '#556');
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(span * 8, span * 8), new THREE.MeshLambertMaterial({ color: groundColor.multiplyScalar(0.8) }));
  outer.rotation.x = -Math.PI / 2;
  outer.position.set(world.sizeM[0] / 2, floor, world.sizeM[1] / 2);
  outer.receiveShadow = true;
  scene.add(outer);
  if (world.waterLevel > floor) {
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(span * 8, span * 8),
      new THREE.MeshPhongMaterial({ color: '#2f8fb5', transparent: true, opacity: 0.72, shininess: 90, specular: '#cfefff' }),
    );
    water.rotation.x = -Math.PI / 2;
    water.position.set(world.sizeM[0] / 2, world.waterLevel, world.sizeM[1] / 2);
    water.receiveShadow = true;
    scene.add(water);
  }

  // ---- static objects: one instanced mesh per shape, colour and 128 m tile (culled per tile)
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const TILE = 128;
  const groups = new Map();
  const where = new Map(); // object id -> { mesh, index, matrix }
  for (const o of world.objects) {
    const kind = world.kinds?.[o.kind] || {};
    const shape = o.shape || kind.shape || 'box';
    const color = o.color || kind.color || o.props.color || kindColor(o.kind);
    const clear = !o.solid && shape === 'box';
    const key = `${shape}|${color}|${clear}|${Math.floor(o.pos[0] / TILE)},${Math.floor(o.pos[2] / TILE)}`;
    if (!groups.has(key)) groups.set(key, { shape, color, clear, list: [] });
    groups.get(key).list.push(o);
  }
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  for (const g of groups.values()) {
    const mat = new THREE.MeshLambertMaterial({ color: g.color, vertexColors: true, transparent: g.clear, opacity: g.clear ? 0.6 : 1 });
    const mesh = new THREE.InstancedMesh(shapeGeometry(g.shape), mat, g.list.length);
    const m = new THREE.Matrix4();
    g.list.forEach((o, k) => {
      m.makeScale(o.size[0], o.size[1], o.size[2]);
      m.setPosition(o.pos[0], o.pos[1], o.pos[2]);
      mesh.setMatrixAt(k, m);
      mesh.setColorAt(k, jitter('#ffffff', k + o.pos[0], 0.12));
      where.set(o.id, { mesh, index: k, matrix: m.clone() });
    });
    mesh.castShadow = !g.clear;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }
  const hiddenNow = new Set();
  function hideObjects(ids) {
    const touched = new Set();
    for (const id of ids) if (!hiddenNow.has(id) && where.has(id)) { const w = where.get(id); w.mesh.setMatrixAt(w.index, ZERO); touched.add(w.mesh); }
    for (const id of hiddenNow) if (!ids.has(id) && where.has(id)) { const w = where.get(id); w.mesh.setMatrixAt(w.index, w.matrix); touched.add(w.mesh); }
    for (const mesh of touched) mesh.instanceMatrix.needsUpdate = true;
    hiddenNow.clear();
    for (const id of ids) hiddenNow.add(id);
  }
  const dynamicIds = new Set();

  // non-solid objects of 3 m and more whose box the segment eye -> target crosses, unless the
  // player stands inside it (then it is around them, not in front)
  function occluders(eye, target, dist) {
    const out = [];
    const mx = (eye[0] + target[0]) / 2; const mz = (eye[2] + target[2]) / 2;
    for (const o of E.objectsNear(world, mx, mz, dist / 2 + 20)) {
      if (o.solid || Math.max(o.size[0], o.size[1], o.size[2]) < 3) continue;
      const min = [o.pos[0] - o.size[0] / 2, o.pos[1], o.pos[2] - o.size[2] / 2];
      const max = [o.pos[0] + o.size[0] / 2, o.pos[1] + o.size[1], o.pos[2] + o.size[2] / 2];
      if (target.every((v, k) => v >= min[k] && v <= max[k])) continue;
      if (segmentHitsBox(eye, target, min, max)) out.push(o.id);
    }
    return out;
  }

  // ---- player: a body with limbs (figure.js), rebuilt if the rules change its height
  let hero = null; let heroH = 0;
  function heroFigure(h) {
    if (hero && Math.abs(heroH - h) < 0.05) return hero;
    if (hero) scene.remove(hero.root);
    hero = createHumanoid(h, { shirt: '#3d6e8a' });
    hero.root.traverse((m) => { if (m.isMesh) m.castShadow = true; });
    heroH = h;
    scene.add(hero.root);
    return hero;
  }

  const blob = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.35, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2;
  scene.add(blob);

  // ---- entities, created on first sight. Shapes humanoid / beast / loot / shot are figures
  // with limbs (figure.js); everything else is one shape scaled to its size.
  const FIGURES = new Set(['humanoid', 'beast', 'loot', 'shot']);
  const entityMeshes = new Map();
  function entityMesh(e) {
    let g = entityMeshes.get(e.id);
    if (g && g.userData.shape === (e.shape || '')) return g;
    if (g) { scene.remove(g); entityMeshes.delete(e.id); }
    g = new THREE.Group();
    const color = e.color || (e.hostile ? '#c8553d' : kindColor(e.kind));
    const shape = e.shape || world.kinds?.[e.kind]?.shape || 'box';
    if (FIGURES.has(e.shape)) {
      const size = e.size || [0.8, 1.8, 0.8];
      const fig = e.shape === 'humanoid' ? createHumanoid(size[1], { shirt: color, pants: '#3a332c', skin: e.hostile ? '#b58a6a' : '#e8c39e' })
        : e.shape === 'beast' ? createBeast(size, color) : e.shape === 'loot' ? createLoot(e.item, color) : createShot(color);
      g.add(fig.root);
      g.userData = { fig, color, shape: e.shape, hp: e.hp, flashUntil: 0 };
      scene.add(g);
      entityMeshes.set(e.id, g);
      return g;
    }
    // e.alpha < 1: see-through (smoke, steam); e.glow: lit from inside (flames); either has no face
    const clear = Number.isFinite(e.alpha) && e.alpha < 1;
    const main = new THREE.Mesh(shapeGeometry(shape), new THREE.MeshLambertMaterial({ color, vertexColors: true, transparent: clear, depthWrite: !clear }));
    main.castShadow = !clear;
    main.receiveShadow = !clear;
    const face = new THREE.Mesh(boxGeo, new THREE.MeshLambertMaterial({ color: e.hostile ? '#2b2118' : '#fdfcdc' }));
    face.visible = !clear && !e.glow && !e.plain;
    g.add(main, face);
    g.userData = { main, face, color, shape: e.shape || '' };
    scene.add(g);
    entityMeshes.set(e.id, g);
    return g;
  }

  // ---- objective beacons
  const beaconGeo = new THREE.CylinderGeometry(0.35, 0.35, 1, 10, 1, true);
  const beacons = new Map();
  function beacon(o) {
    let b = beacons.get(o.id);
    if (b) return b;
    b = new THREE.Mesh(beaconGeo, new THREE.MeshBasicMaterial({ color: o.optional ? '#9ad1ff' : '#ffd166', transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }));
    scene.add(b);
    beacons.set(o.id, b);
    return b;
  }

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  }

  const camState = { target: null };
  let paintVersion = null;

  // ---- the sky the rules report (observe().sky): colour, light and far bodies (a planet, a moon)
  const skyNow = { color: skyColor.clone(), light };
  const bodyGeo = new THREE.SphereGeometry(1, 32, 16);
  const skyBodies = new Map();
  function updateSky(sky, eye) {
    if (!sky || typeof sky !== 'object') return;
    if (typeof sky.color === 'string') {
      skyNow.color.lerp(new THREE.Color(sky.color), 0.15);
      scene.background.copy(skyNow.color);
      scene.fog.color.copy(skyNow.color);
    }
    if (Number.isFinite(sky.light)) {
      skyNow.light += (Math.max(0.05, Math.min(1.2, sky.light)) - skyNow.light) * 0.15;
      hemi.intensity = 1.4 * (0.45 + 0.55 * skyNow.light);
      sun.intensity = 2.2 * skyNow.light;
    }
    const far = camera.far * 0.8;
    const seen = new Set();
    for (const b of Array.isArray(sky.bodies) ? sky.bodies : []) {
      if (!b || typeof b.id !== 'string' || !Array.isArray(b.dir)) continue;
      seen.add(b.id);
      let m = skyBodies.get(b.id);
      if (!m) {
        m = new THREE.Mesh(bodyGeo, new THREE.MeshBasicMaterial({ color: b.color || '#d9a66b', fog: false }));
        scene.add(m);
        skyBodies.set(b.id, m);
      }
      const l = Math.hypot(b.dir[0], b.dir[1], b.dir[2]) || 1;
      const deg = Math.max(0.5, Math.min(120, Number(b.size) || 5));
      const r = far * Math.tan((deg * Math.PI) / 360);
      m.visible = true;
      m.material.color.set(b.color || '#d9a66b');
      m.scale.set(r, r, r);
      m.position.set(eye[0] + (b.dir[0] / l) * far, eye[1] + (b.dir[1] / l) * far, eye[2] + (b.dir[2] / l) * far);
    }
    for (const [id, m] of skyBodies) if (!seen.has(id)) m.visible = false;
  }

  /**
   * Draw one frame. obs: observe() output (positions may be interpolated);
   * cam: { yaw, pitch, dist }; tick: for blinking.
   */
  function render(obs, cam, frame = {}) {
    resize();
    const p = obs.player;
    const pr = p.radius || 0.4;
    const ph = p.height || 1.8;
    const ctx = { time: frame.time || performance.now() / 1000, dt: frame.dt || 1 / 60, frac: frame.frac || 0 };
    const fig = heroFigure(ph);
    fig.root.position.set(p.pos[0], p.pos[1], p.pos[2]);
    fig.root.rotation.y = p.yaw || 0;
    fig.pose(p, ctx);
    fig.root.visible = !(p.invuln > 0 && !p.down && Math.floor(obs.tick / 3) % 2 === 0);

    // blob shadow straight down, so jumps can be judged
    const feet = p.pos[1];
    let ground = E.floorUnder(world, p.pos[0], p.pos[2], 0.01, feet + 0.05, 0);
    if (ground > feet + 0.05) ground = feet;
    if (world.waterLevel > ground) ground = world.waterLevel;
    const up = Math.max(0, feet - ground);
    blob.position.set(p.pos[0], ground + 0.03, p.pos[2]);
    const bs = pr * 1.3 * Math.max(0.35, 1 - up / 14);
    blob.scale.set(bs, bs, bs);
    blob.material.opacity = 0.4 * Math.max(0.25, 1 - up / 20);

    // entities
    const seen = new Set();
    for (const e of obs.entities || []) {
      seen.add(e.id);
      if (where.has(e.id)) dynamicIds.add(e.id);
      const g = entityMesh(e);
      const [sx, sy, sz] = e.size || [1, 1, 1];
      g.visible = true;
      g.position.set(e.pos[0], e.pos[1], e.pos[2]);
      g.rotation.y = e.yaw || 0;
      // telegraphs: states that announce an attack flash
      const warn = e.hostile && /wind|charge|aim|tele|warn|ready/i.test(e.state || '');
      const blink = Math.floor(obs.tick / 3) % 2 === 0;
      if (g.userData.fig) {
        const u = g.userData;
        if (Number.isFinite(e.hp) && Number.isFinite(u.hp) && e.hp < u.hp) u.flashUntil = ctx.time + 0.15;
        u.hp = e.hp;
        const anim = e.anim ? { ...e.anim } : null;
        u.fig.pose({ ...e, anim, equip: e.weapon ? { weapon: { type: e.weapon, color: null } } : undefined }, { ...ctx, flash: (warn && blink) || ctx.time < u.flashUntil });
        if (e.shape === 'shot') g.rotation.y = e.yaw || 0;
        continue;
      }
      const { main, face } = g.userData;
      main.scale.set(sx, sy, sz);
      main.position.set(0, 0, 0);
      face.scale.set(Math.min(sx, sz) * 0.3, sy * 0.25, 0.08);
      face.position.set(0, sy * 0.65, sz / 2 + 0.04);
      const color = e.color || g.userData.color;
      main.material.color.set(color);
      if (main.material.transparent) main.material.opacity = Math.max(0.05, Math.min(1, Number(e.alpha) || 0.5));
      main.material.emissive.set(warn && blink ? '#ff3b1f' : e.glow ? color : '#000000');
    }
    for (const [id, g] of entityMeshes) if (!seen.has(id)) g.visible = false;
    const hide = new Set(dynamicIds);
    for (const id of obs.gone || []) hide.add(id);
    if (obs.paint && obs.paint.version !== paintVersion) { paintVersion = obs.paint.version; terrain.repaint(obs.paint.cells || {}); }

    // beacons over open objectives
    const open = new Set();
    for (const o of obs.objectives || []) {
      if (o.done || o.locked || !o.pos) continue;
      open.add(o.id);
      const b = beacon(o);
      b.visible = true;
      b.scale.set(1, 60, 1);
      b.position.set(o.pos[0], o.pos[1] + 30, o.pos[2]);
    }
    for (const [id, b] of beacons) if (!open.has(id)) b.visible = false;

    // third-person camera, pulled in when terrain is in the way
    const target = [p.pos[0], p.pos[1] + ph * 0.8, p.pos[2]];
    const cp = Math.cos(cam.pitch);
    const dir = [-Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), -Math.cos(cam.yaw) * cp];
    let d = cam.dist;
    const hit = E.raycast(world, target, dir, d);
    if (hit && hit.hit) d = Math.max(1.2, hit.dist - 0.4);
    const eye = [target[0] + dir[0] * d, target[1] + dir[1] * d, target[2] + dir[2] * d];
    // the eye clears the ground around it, not only under it: pulled in on a slope, a column beside
    // the eye that stands higher than it otherwise fills half the screen
    let minY = -Infinity;
    for (const [ox, oz] of EYE_AROUND) {
      const h = E.columnHeight(world, eye[0] + ox, eye[2] + oz);
      if (h < 1e3 && h > minY) minY = h;
    }
    if (eye[1] < minY + 0.4) eye[1] = minY + 0.4;
    // big things the camera passes through (a dune, a canopy: not solid, so the ray above does not
    // pull in for them) are hidden while they stand between the eye and the player
    for (const id of occluders(eye, target, d)) hide.add(id);
    if (hide.size || hiddenNow.size) hideObjects(hide);
    camState.target = target;
    camera.position.set(eye[0], eye[1], eye[2]);
    camera.lookAt(target[0], target[1], target[2]);
    updateSky(obs.sky, eye);

    terrain.update(eye[0], eye[2]);
    sun.position.set(target[0] + 30, target[1] + 50, target[2] + 18);
    sun.target.position.set(target[0], target[1], target[2]);
    renderer.render(scene, camera);
  }

  /** True if the segment a -> b crosses the box [min, max] (slab test). */
  function segmentHitsBox(a, b, min, max) {
    let t0 = 0; let t1 = 1;
    for (let k = 0; k < 3; k++) {
      const d = b[k] - a[k];
      if (Math.abs(d) < 1e-9) { if (a[k] < min[k] || a[k] > max[k]) return false; continue; }
      let lo = (min[k] - a[k]) / d; let hi = (max[k] - a[k]) / d;
      if (lo > hi) [lo, hi] = [hi, lo];
      t0 = Math.max(t0, lo); t1 = Math.min(t1, hi);
      if (t0 > t1) return false;
    }
    return true;
  }

  /** Screen position (CSS px) of a world point, or null if behind the camera. */
  const v3 = new THREE.Vector3();
  function project(pos) {
    v3.set(pos[0], pos[1], pos[2]).project(camera);
    if (v3.z > 1) return null;
    return [(v3.x * 0.5 + 0.5) * (canvas.clientWidth || window.innerWidth), (-v3.y * 0.5 + 0.5) * (canvas.clientHeight || window.innerHeight)];
  }

  return { render, camera, renderer, project };
}
