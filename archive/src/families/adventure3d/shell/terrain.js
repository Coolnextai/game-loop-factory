// Terrain for worlds of any size. The world is cut into chunks of 32 x 32
// columns. Near the camera a chunk is drawn as it plays: one flat top per
// column and a wall wherever a neighbour is lower (the terraces you jump on).
// Far away it is a smooth, coarser surface, which costs a fraction of the
// vertices. Small worlds are drawn blocky everywhere.
import * as THREE from './vendor/three.module.js';

const CH = 32;
const NEAR = 2; // chunks around the camera's chunk drawn blocky

// very dark ground (black rock) is lifted a little so its tops and sides can be told apart
function jitterColor(hex, i, amount) {
  const c = new THREE.Color(hex);
  const hsl = {}; c.getHSL(hsl);
  if (hsl.l < 0.3) c.setHSL(hsl.h, hsl.s, 0.3 + hsl.l * 0.3);
  const r = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return c.multiplyScalar(1 + ((r - Math.floor(r)) - 0.5) * amount);
}

export function createTerrain(world, scene) {
  const { W, D, cell: c, heights } = world;
  let floor = Infinity;
  for (const h of heights) floor = Math.min(floor, h);
  floor -= 1;
  const GX = Math.ceil(W / CH); const GZ = Math.ceil(D / CH);
  const small = W * D <= 40000;
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const matColor = world.materialIds.map((m) => (world.materials[m] || {}).color || '#8a8f7a');
  // the rules may repaint columns (observe().paint: { columnIndex: materialId })
  let paint = null;
  const colorOf = (i) => {
    const m = paint && paint[i] != null ? paint[i] : null;
    const hex = m != null ? ((world.materials[m] || {}).color || '#8a8f7a') : matColor[world.mats[i]];
    return jitterColor(hex, i, 0.08);
  };
  const hAt = (cx, cz) => (cx < 0 || cz < 0 || cx >= W || cz >= D ? floor : heights[cz * W + cx]);

  function blocky(gx, gz) {
    const pos = []; const nor = []; const col = []; const idx = [];
    const quad = (a, b, cc, d, n, k) => {
      const base = pos.length / 3;
      pos.push(...a, ...b, ...cc, ...d);
      for (let q = 0; q < 4; q++) { nor.push(...n); col.push(k.r, k.g, k.b); }
      // wind so the face looks along n
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const e2 = [cc[0] - a[0], cc[1] - a[1], cc[2] - a[2]];
      const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= 0) idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      else idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    };
    for (let cz = gz * CH; cz < Math.min(D, (gz + 1) * CH); cz++) {
      for (let cx = gx * CH; cx < Math.min(W, (gx + 1) * CH); cx++) {
        const i = cz * W + cx;
        const h = heights[i];
        const x0 = cx * c; const x1 = x0 + c; const z0 = cz * c; const z1 = z0 + c;
        const k = colorOf(i);
        quad([x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1], [0, 1, 0], k);
        // a side as tall as a wall (over a meter) is darker than a step, so walls read from afar
        const low = k.clone().multiplyScalar(0.8); const wall = k.clone().multiplyScalar(0.55);
        const side = (n) => (h - n > 1 ? wall : low);
        let n = hAt(cx - 1, cz); if (n < h) quad([x0, n, z0], [x0, n, z1], [x0, h, z1], [x0, h, z0], [-1, 0, 0], side(n));
        n = hAt(cx + 1, cz); if (n < h) quad([x1, n, z0], [x1, h, z0], [x1, h, z1], [x1, n, z1], [1, 0, 0], side(n));
        n = hAt(cx, cz - 1); if (n < h) quad([x0, n, z0], [x0, h, z0], [x1, h, z0], [x1, n, z0], [0, 0, -1], side(n));
        n = hAt(cx, cz + 1); if (n < h) quad([x0, n, z1], [x1, n, z1], [x1, h, z1], [x0, h, z1], [0, 0, 1], side(n));
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  function smoothChunk(gx, gz) {
    const S = 2; // columns per vertex step
    const cx0 = gx * CH; const cz0 = gz * CH;
    const nx = Math.ceil(Math.min(CH, W - cx0) / S) + 1; const nz = Math.ceil(Math.min(CH, D - cz0) / S) + 1;
    const pos = []; const col = []; const idx = [];
    for (let a = 0; a < nz; a++) {
      for (let b = 0; b < nx; b++) {
        const cx = Math.min(W - 1, cx0 + b * S); const cz = Math.min(D - 1, cz0 + a * S);
        const i = cz * W + cx;
        pos.push(Math.min(W, cx0 + b * S) * c, heights[i] - 0.2, Math.min(D, cz0 + a * S) * c);
        const k = colorOf(i);
        col.push(k.r, k.g, k.b);
      }
    }
    for (let a = 0; a + 1 < nz; a++) {
      for (let b = 0; b + 1 < nx; b++) {
        const p = a * nx + b;
        idx.push(p, p + nx, p + 1, p + 1, p + nx, p + nx + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material);
    m.receiveShadow = true;
    return m;
  }

  const chunks = [];
  for (let gz = 0; gz < GZ; gz++) for (let gx = 0; gx < GX; gx++) chunks.push({ gx, gz, near: null, far: null });
  if (small) {
    for (const ch of chunks) { ch.near = blocky(ch.gx, ch.gz); scene.add(ch.near); }
  } else {
    for (const ch of chunks) { ch.far = smoothChunk(ch.gx, ch.gz); scene.add(ch.far); }
  }

  let last = null;
  /** Draw blocky chunks around (x, z), smooth ones elsewhere. */
  function update(x, z) {
    if (small) return;
    const pgx = Math.floor(x / (CH * c)); const pgz = Math.floor(z / (CH * c));
    const key = `${pgx},${pgz}`;
    if (key === last) return;
    last = key;
    for (const ch of chunks) {
      const near = Math.abs(ch.gx - pgx) <= NEAR && Math.abs(ch.gz - pgz) <= NEAR;
      if (near && !ch.near) { ch.near = blocky(ch.gx, ch.gz); scene.add(ch.near); }
      if (ch.near) ch.near.visible = near;
      ch.far.visible = !near;
      // let go of blocky chunks well out of range
      if (!near && ch.near && (Math.abs(ch.gx - pgx) > NEAR + 2 || Math.abs(ch.gz - pgz) > NEAR + 2)) {
        scene.remove(ch.near); ch.near.geometry.dispose(); ch.near = null;
      }
    }
  }

  /** Repaint columns the rules changed: rebuild the chunks that hold them. */
  function repaint(next) {
    const changed = new Set();
    const before = paint || {};
    const after = next || {};
    for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (before[k] === after[k]) continue;
      const i = Number(k);
      changed.add(`${Math.floor((i % W) / CH)},${Math.floor(Math.floor(i / W) / CH)}`);
    }
    paint = next ? { ...next } : null;
    for (const ch of chunks) {
      if (!changed.has(`${ch.gx},${ch.gz}`)) continue;
      for (const which of ['near', 'far']) {
        const old = ch[which];
        if (!old) continue;
        const fresh = which === 'near' ? blocky(ch.gx, ch.gz) : smoothChunk(ch.gx, ch.gz);
        fresh.visible = old.visible;
        scene.remove(old); old.geometry.dispose();
        scene.add(fresh); ch[which] = fresh;
      }
    }
  }

  return { floor, update, repaint };
}
