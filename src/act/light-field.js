// What the lighting layer (light.js) reads from the level: smooth slopes for
// light on the ground, and tufts that wear the drawing's own ground colour.
// Nothing here has a collider and nothing here moves one.
import { TALLEST } from './ground-paint.js';
import * as T from 'three';
import { relight } from './light-surface.js';

const step = T.MathUtils.smoothstep, smooth = step;
const lcg = s => () => (s = s * 48271 % 2147483647) / 2147483647;

// What grows where. R height, G path, B stone, A taken (props, houses, water, cliffs, snow).
function growth(level, t, hearth, N) {
  const W = (t.nx - 1) * t.cell, D = (t.nz - 1) * t.cell, taken = new Float32Array(N * N);
  const block = (x, z, r, r2 = r) => {
    const a = (x - t.x0) / W * N, b = (z - t.z0) / D * N, p = r / W * N, s = r2 / D * N;
    for (let j = Math.max(0, b - s | 0); j <= Math.min(N - 1, b + s + 1 | 0); j++)
      for (let i = Math.max(0, a - p | 0); i <= Math.min(N - 1, a + p + 1 | 0); i++) {
        const o = j * N + i; taken[o] = Math.max(taken[o], 1 - step(Math.hypot((i - a) / p, (j - b) / s), .7, 1));
      }
  };
  for (const p of level.props || []) { const k = p.kind === 'tree' ? .2 : .62; block(p.at[0], p.at[2], k * p.size[0], k * p.size[2]); }
  for (const s of level.solids) if (s.shape !== 'mesh' && s.at) {
    const r = s.r || (s.half ? Math.hypot(s.half[0], s.half[2]) * .8 : 0); if (r && r < 9) block(s.at[0], s.at[2], r + .15);
  }
  for (const r of level.rooms || []) block(r.at[0], r.at[2], r.w * .72, r.d * .72);
  if (hearth) block(hearth[0], hearth[1], 7.6);
  const wet = (level.waters || []).filter(w => !w.tide), half = new Uint16Array(N * N * 4), F = T.DataUtils.toHalfFloat, H = new Float32Array(N * N);
  const X = i => t.x0 + (i + .5) / N * W, Z = j => t.z0 + (j + .5) / N * D, snow = t.snowLine ?? 1e4;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = t.heightAt(X(i), Z(j));
  const reach = Math.max(1, Math.round(.5 / W * N)), run = reach * W / N;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = X(i), z = Z(j), o = j * N + i, y = H[o], p = t.paintAt?.(x, z);
    const slope = Math.max(Math.abs(H[j * N + Math.min(N - 1, i + reach)] - y), Math.abs(H[Math.min(N - 1, j + reach) * N + i] - y)) / run;
    let m = Math.max(taken[o], step(slope, .7, 1.1), step(y, snow - .5, snow));
    if (wet.some(w => x > w.min[0] && x < w.max[0] && z > w.min[2] && z < w.max[2] && y < w.max[1] + .04)) m = 1;
    half.set([F(y), F(p?.path || 0), F(p?.stone || 0), F(m)], o * 4);
  }
  // Slopes read over a metre: the terrain's own triangles saw through a cliff when it is lit by them.
  const dirs = new Uint8Array(N * N * 4), far = Math.max(1, Math.round(.8 / W * N)), span = 2 * far * W / N, at = (i, j) => H[Math.max(0, Math.min(N - 1, j)) * N + Math.max(0, Math.min(N - 1, i))];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (at(i - far, j) - at(i + far, j)) / span, z = (at(i, j - far) - at(i, j + far)) / (span * D / W), l = Math.hypot(x, 1, z);
    dirs.set([(x / l * .5 + .5) * 255, 255 / l, (z / l * .5 + .5) * 255, 255], (j * N + i) * 4);
  }
  const open = skylight(level, H, N, W, D, t);
  for (let o = 0; o < N * N; o++) dirs[o * 4 + 3] = open[o] * 255;
  const tilt = new T.DataTexture(dirs, N, N); tilt.magFilter = tilt.minFilter = T.LinearFilter; tilt.needsUpdate = true;
  const map = new T.DataTexture(half, N, N, T.RGBAFormat, T.HalfFloatType);
  map.magFilter = map.minFilter = T.LinearFilter; map.needsUpdate = true;
  return { map, tilt, area: new T.Vector4(t.x0, t.z0, 1 / W, 1 / D), snow, high: H };
}

/** How thick grass could stand at all, 0 to 255 for each spot of the N by N map, each as thick as the thickest beside it: the card
    looks between spots. half: the map of growth(). turf, M by M and no coarser than N: how much grass the painted ground has there, once that is known. */
export function standable(half, N, turf = null, M = 0) {
  const open = new Uint8Array(N * N), green = new Uint8Array(N * N).fill(turf ? 0 : 255), F = T.DataUtils.fromHalfFloat;
  for (let o = 0; o < N * N; o++) open[o] = F(half[o * 4 + 2]) < .5 && F(half[o * 4 + 3]) < .6 ? 255 : 0;
  if (turf) for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const o = (j * N / M | 0) * N + (i * N / M | 0), v = Math.ceil(turf[j * M + i] * 255); if (v > green[o]) green[o] = Math.min(255, v); }
  const a = spread(open, N), b = turf ? spread(green, N) : green; for (let o = 0; o < N * N; o++) if (!a[o]) b[o] = 0;
  return b;
}
function spread(a, N) {
  const out = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    let m = 0; for (let v = Math.max(0, j - 1); v <= Math.min(N - 1, j + 1); v++) for (let u = Math.max(0, i - 1); u <= Math.min(N - 1, i + 1); u++) if (a[v * N + u] > m) m = a[v * N + u];
    out[j * N + i] = m;
  }
  return out;
}

/** Copies the tufts that can be seen to the front of `out` and says how many: inside the ring, on turf, before the lens. Where one
    stands is the sum the vertex shader does. Seven in eight fall away, and what is left looks the same to a pixel.
    planes: the four sides of the lens, four numbers each. slack: how far everything may move before this is asked again. */
export function inSight(seeds, count, reach, ex, ez, field, planes, slack, out, fine = false) {
  const { area, high, N, stands } = field, side = 2 * reach, far = (reach + slack) ** 2, r = .55 + slack; let n = 0;
  for (let k = 0; k < count * 4; k += 4) {
    let x = (seeds[k] - .5) * side - ex + reach, z = (seeds[k + 1] - .5) * side - ez + reach;
    x -= side * Math.floor(x / side) + reach; z -= side * Math.floor(z / side) + reach;
    if (x * x + z * z > far) continue;
    if (Math.max(Math.abs(x), Math.abs(z)) < reach - slack) { // one closer to the rim may have come round from the other side by the time it is drawn
      x += ex; z += ez; const u = (x - area.x) * area.z * N | 0, v = (z - area.y) * area.w * N | 0;
      if (u < 0 || v < 0 || u >= N || v >= N) continue;
      const thick = stands[v * N + u] / 255; if (fine ? thick < .16 : (thick - .3) / .7 * .95 < seeds[k + 3] * .8) continue;
      const y = high[v * N + u] + .2; let p = 0; while (p < 16 && planes[p] * x + planes[p + 1] * y + planes[p + 2] * z + planes[p + 3] > -r) p += 4;
      if (p < 16) continue;
    }
    out[n++] = seeds[k]; out[n++] = seeds[k + 1]; out[n++] = seeds[k + 2]; out[n++] = seeds[k + 3];
  }
  return n / 4;
}

// How much sky each spot sees, 0..1. Hollows, the foot of a cliff or wall and the ground under a crown see
// less of it. Worked out once from the heights and the solids, so it costs nothing while playing.
export function skylight(level, H, N, W, D, t) {
  const top = Float32Array.from(H), roof = new Float32Array(N * N), out = new Float32Array(N * N), dx = W / N, dz = D / N;
  const over = (x, z, a, b, put) => {
    const u = (x - t.x0) / dx - .5, v = (z - t.z0) / dz - .5, p = a / dx, s = b / dz;
    for (let j = Math.max(0, Math.ceil(v - s)); j <= Math.min(N - 1, v + s); j++) for (let i = Math.max(0, Math.ceil(u - p)); i <= Math.min(N - 1, u + p); i++) put(j * N + i, (i - u) / p, (j - v) / s);
  };
  for (const p of level.props || []) {
    const [x, y, z] = p.at, [w, h, d] = p.size;
    if (p.kind === 'tree') over(x, z, w * .62, d * .62, (o, a, b) => { roof[o] = Math.max(roof[o], 1 - smooth(Math.hypot(a, b), .35, 1)); });
    else if (w && d) over(x, z, w / 2, d / 2, o => { top[o] = Math.max(top[o], Math.min(y + h, H[o] + 5)); });
  }
  for (const s of level.solids || []) if (s.at && !s.prop && s.shape !== 'mesh') {
    const a = s.r || s.half?.[0], b = s.r || s.half?.[2], h = s.h || s.half?.[1] * 2;
    // Something held up in the air, a lintel or a deck, is a roof rather than a wall.
    if (a && b && h && a < 12 && b < 12) over(s.at[0], s.at[2], a, b, o => { if (s.at[1] - H[o] > 1.4) roof[o] = Math.max(roof[o], .7); else top[o] = Math.max(top[o], Math.min(s.at[1] + h, H[o] + 5)); });
  }
  for (const r of level.rooms || []) over(r.at[0], r.at[2], r.w / 2, r.d / 2, o => { top[o] = Math.max(top[o], H[o] + 3.4); });
  const reach = [.7, 1.6, 3.2, 6], rays = Array.from({ length: 8 }, (_, k) => [Math.cos(k * Math.PI / 4), Math.sin(k * Math.PI / 4)]);
  const steps = rays.map(([a, b]) => reach.map(r => [Math.round(a * r / dx), Math.round(b * r / dz), 1 / r]));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const o = j * N + i, y = H[o]; let sum = 0;
    for (const ray of steps) {
      let rise = 0;
      for (const [a, b, k] of ray) { const g = (top[Math.max(0, Math.min(N - 1, j + b)) * N + Math.max(0, Math.min(N - 1, i + a))] - y) * k; if (g > rise) rise = g; }
      sum += rise / Math.sqrt(1 + rise * rise);
    }
    out[o] = Math.max(0, 1 - sum / 8 * 1.25) * (1 - .55 * roof[o]);
  }
  return out;
}

/** Everything that depends on the level only. dye() adds what depends on the drawing. */
export function lightField({ level, U, book, scene, renderer, tier }) {
  const t = (level.terrains || [])[0], guard = level.line?.guard?.at, hearth = guard && [guard[0], guard.at(-1)];
  U.lkOpenOn = { value: 0 };
  if (!t) {
    // Nothing reads the maps of the ground here, but a shader that names a picture must be given one, or the card draws nothing.
    const none = new T.DataTexture(new Uint8Array([128, 255, 128, 255]), 1, 1); none.needsUpdate = true;
    Object.assign(U, { lkMap: { value: none }, lkTilt: { value: none }, lkArea: { value: new T.Vector4() } });
    return { hearth, t, owns: () => false, dye() {}, comb() {}, show() {}, release() { none.dispose(); } };
  }
  const g = growth(level, t, hearth, tier.map), own = [g.map, g.tilt], dyes = new Map(), eye = new T.OrthographicCamera();
  const bare = standable(g.map.image.data, tier.map), sight = { area: g.area, high: g.high, N: tier.map, stands: bare }, lens = new T.Matrix4(), asked = new Float64Array(20), planes = new Float64Array(16), SLACK = .6; let fresh = true;
  const W = 1 / g.area.z, D = 1 / g.area.w;
  Object.assign(U, { lkMap: { value: g.map }, lkTilt: { value: g.tilt }, lkArea: { value: g.area }, lkDye: { value: null }, lkOpenOn: { value: 1 },
    lkBlades: { value: new T.Vector4() }, lkTuft: { value: new T.Vector3() }, lkFeet: { value: new T.Vector3() }, lkAhead: { value: new T.Vector2() } });
  // Far ones stand in tufts. Close to the lens, which hangs a few steps behind the hero, a lawn of finer, bent blades covers all of the turf, or it reads as paint.
  const grass = turf(tier.tufts), lawn = turf(tier.lawn, true), stands = [grass, lawn]; for (const o of stands) o.visible = false;
  if (level.theme?.weather !== 'snow') scene.add(grass, lawn);
  // Straight down, x to the right and z upward, so the picture shares the map's own coordinates.
  eye.up.set(0, 0, 1); eye.position.set(g.area.x + W / 2, 500, g.area.y + D / 2); eye.lookAt(eye.position.x, 0, eye.position.z);
  Object.assign(eye, { left: W / 2, right: -W / 2, top: D / 2, bottom: -D / 2, near: 1, far: 1000 }); eye.updateProjectionMatrix(); eye.updateMatrixWorld();

  // One ring of tufts wraps around the player. The count never depends on the size of the world.
  function turf([count, reach], fine = false) {
    const geo = new T.InstancedBufferGeometry(), r = lcg(fine ? 177 : 77), side = Math.ceil(Math.sqrt(count)), rows = [];
    for (let i = 0; i < side * side; i++) rows.push([(i % side + r()) / side, (Math.floor(i / side) + r()) / side, r(), r()]);
    const n = rows.length, seed = new Float32Array(n * 4), stride = 7919 % n || 1;
    for (let i = 0; i < n; i++) seed.set(rows[i * stride % n], i * 4); // any prefix is an even thinning
    const p = [], ix = [];
    for (let k = 0; k < 3; k++) {
      const o = p.length / 3;
      if (fine) { p.push(-1, 0, k, 1, 0, k, -.72, .5, k, .72, .5, k, 0, 1, k); ix.push(o, o + 1, o + 2, o + 2, o + 1, o + 3, o + 2, o + 3, o + 4); }
      else { p.push(-1, 0, k, 1, 0, k, 0, 1, k); ix.push(o, o + 1, o + 2); }
    }
    geo.setAttribute('position', new T.Float32BufferAttribute(p, 3)); geo.setIndex(ix);
    geo.setAttribute('normal', new T.Float32BufferAttribute(Array(p.length / 3).fill([0, 1, 0]).flat(), 3));
    geo.setAttribute('lkSeed', new T.InstancedBufferAttribute(seed.slice(), 4).setUsage(T.DynamicDrawUsage)); geo.instanceCount = n;
    const m = relight(new T.MeshLambertMaterial({ side: T.DoubleSide }), U, book, { kind: fine ? 'lawn' : 'turf',
      vpars: `attribute vec4 lkSeed; uniform sampler2D lkMap,lkNoise,lkDye; uniform vec4 lkArea; uniform vec3 lkFeet; uniform vec2 lkAhead; uniform float lkTime; uniform vec4 lkBlades; uniform vec3 lkTuft; varying vec4 lkBlade;`,
      vertex: `
        const float R=${reach.toFixed(1)}; float k=position.y, turn=lkSeed.z*40.+position.z*2.1; vec2 eye=${fine ? 'cameraPosition.xz+lkAhead*R*.8' : 'lkFeet.xz+lkAhead*R*.5'};
        vec2 root=(lkSeed.xy-.5)*2.*R; root=mod(root-eye+R,2.*R)-R+eye; vec4 mm=texture2D(lkMap,(root-lkArea.xy)*lkArea.zw);
        float full=texture2D(lkDye,(root-lkArea.xy)*lkArea.zw).a, lush=clamp((full-.3)/.7,0.,1.), away=distance(cameraPosition.xz,root), d=distance(root,eye)/R;
        float grow=${fine ? 'smoothstep(.16,.29,full)*step(lkSeed.w,.72+.28*lush)' : 'smoothstep(lkSeed.w*.8,lkSeed.w*.8+.2,lush*.95)'}*(1.-smoothstep(.1,.5,mm.b))*(1.-smoothstep(.25,.6,mm.a))*(1.-smoothstep(.7,1.,d))*smoothstep(${fine ? '.7,1.6' : '1.4,3.4'},away);
        // lkBlades: high, wide, lean, thick. lkTuft: clump, foot, tip (ground-paint.js).
        float stand=smoothstep(.42,.58,texture2D(lkNoise,root*.21).r); grow*=min(1.,lkBlades.w)*mix(1.,stand,lkTuft.x*${fine ? '.35' : '1.'})*step(lkSeed.z*.6,lkBlades.w);
        float hi=min(${TALLEST},lkBlades.x*(.55+.6*lkSeed.z)*(.6+.42*lush)*(position.z<.5?1.25:.85)${fine ? '*(.42+.3*lush)' : ''})*grow, wi=lkBlades.y*${fine ? '.44' : '1.'}*(1.+away*.03)*step(.05,grow);
        float gust=texture2D(lkNoise,root*.018+lkTime*vec2(.021,.013)).r-.4; vec2 lean=vec2(cos(turn),sin(turn))*lkBlades.z+vec2(.75,.42)*gust;
        vec2 side=normalize(vec2(cameraPosition.z-root.y,root.x-cameraPosition.x)+.001), push=root-lkFeet.xz; float pr=1.-smoothstep(.12,.72,length(push));
        vec2 b=lean*hi*${fine ? 'k*k*1.35' : 'k'}+normalize(push+.001)*pr*.3*k; root+=${fine ? 'vec2(cos(turn*1.7),sin(turn*1.7))*.075*(position.z-.6)' : 'side*(position.z-1.)*wi*1.3'};
        transformed=vec3(root.x+side.x*position.x*wi+b.x,mm.r-.03+hi*k*(1.-.6*pr),root.y+side.y*position.x*wi+b.y); lkBlade=vec4(root,k,lkSeed.w);`,
      fpars: 'varying vec4 lkBlade; uniform sampler2D lkDye; uniform vec3 lkTuft;',
      // Same colour and same slope as the ground it stands on, so a tuft adds a shape and no noise.
      body: `vec2 q=(lkBlade.xy-lkArea.xy)*lkArea.zw; lkN=texture2D(lkTilt,q).xyz; lkN.xz=lkN.xz*2.-1.; lkN=normalize(lkN);
        lkA=texture2D(lkDye,q).rgb*mix(lkTuft.y${fine ? '*.94' : ''},lkTuft.z${fine ? '*1.05' : ''},lkBlade.z)*(.94+.12*lkBlade.w); lkL=lkBlade.z*.5; lkK=0.; lkS=1.; lkOpen=mix(lkOpen,1.,lkBlade.z*.4);` });
    const mesh = new T.Mesh(geo, m); mesh.frustumCulled = false; Object.assign(mesh.userData, { seed, reach, fine }); own.push(geo, m); return mesh;
  }

  // Ask the card, without waiting for it, how much turf the painted ground really has where. Until it answers, roads count as turf.
  async function look(made) {
    const n = tier.dye, half = new Uint16Array(n * n * 4); made.asked = true;
    try { await renderer.readRenderTargetPixelsAsync(made.target, 0, 0, n, n, half); } catch { return; }
    if (!made.asked || !dyes.size) return;
    const turf = new Float32Array(n * n); for (let i = 0; i < turf.length; i++) turf[i] = T.DataUtils.fromHalfFloat(half[i * 4 + 3]);
    made.stands = standable(g.map.image.data, tier.map, turf, n); if (U.lkDye.value === made.target.texture) { sight.stands = made.stands; fresh = true; }
  }

  return {
    hearth, t, owns: m => stands.some(o => o.material === m),
    /** A picture of the bare ground from above, once per ground material: works for any drawing that can paint a ground. */
    dye(mesh, make) {
      const m = mesh.material; let made = dyes.get(m);
      if (!made) dyes.set(m, made = { done: new Set(), stands: null, asked: false, target: new T.WebGLRenderTarget(tier.dye, tier.dye, { type: T.HalfFloatType, magFilter: T.LinearFilter, minFilter: T.LinearFilter }), paint: make() });
      if (U.lkDye.value !== made.target.texture) { U.lkDye.value = made.target.texture; sight.stands = made.stands || bare; fresh = true; }
      if (made.done.has(mesh)) return;
      const board = new T.Scene(), sheet = new T.Mesh(mesh.geometry, made.paint), auto = renderer.autoClear; mesh.updateWorldMatrix(true, false); sheet.matrixAutoUpdate = false; sheet.matrix.copy(mesh.matrixWorld); sheet.frustumCulled = false; board.add(sheet);
      renderer.autoClear = !made.done.size; renderer.setRenderTarget(made.target); try { renderer.render(board, eye); } finally { renderer.setRenderTarget(null); renderer.autoClear = auto; }
      made.done.add(mesh); made.stands = null; made.asked = false;
    },
    /** How the blades of this drawing grow. */
    comb({ high, wide, lean, thick, clump, foot, tip }) { U.lkBlades.value.set(high, wide, lean, thick); U.lkTuft.value.set(clump, foot, tip); },
    /** k: how much of it a slow device keeps. Only what the lens can see is handed to the card; asked again once it has moved. */
    show(on, k, camera, feet, ahead) {
      const now = on && !!U.lkDye.value; for (const o of stands) o.visible = now; if (!now) return;
      for (const made of dyes.values()) if (made.target.texture === U.lkDye.value && !made.asked) look(made);
      const e = camera.matrixWorld.elements, q = camera.projectionMatrix.elements, p = camera.position, was = asked;
      const moved = Math.hypot(p.x - was[0], p.y - was[1], p.z - was[2]) > SLACK * .4 || Math.hypot(feet[0] - was[3], feet[2] - was[4]) > SLACK * .4 || Math.hypot(e[8] - was[5], e[9] - was[6], e[10] - was[7]) > SLACK / 60 || Math.abs(e[1] - was[8]) > SLACK / 60;
      if (!fresh && !moved && k === was[9] && q[0] === was[10] && q[5] === was[11]) return;
      fresh = false; asked.set([p.x, p.y, p.z, feet[0], feet[2], e[8], e[9], e[10], e[1], k, q[0], q[5]]);
      const m = lens.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
      for (let i = 0; i < 4; i++) { const r = i >> 1, f = i & 1 ? -1 : 1, a = m[3] + f * m[r], b = m[7] + f * m[4 + r], c = m[11] + f * m[8 + r], l = Math.hypot(a, b, c); planes.set([a / l, b / l, c / l, (m[15] + f * m[12 + r]) / l], i * 4); }
      for (const o of stands) {
        const { seed, reach, fine } = o.userData, at = o.geometry.attributes.lkSeed, by = reach * (fine ? .8 : .5);
        const n = o.geometry.instanceCount = inSight(seed, seed.length / 4 * k | 0, reach, (fine ? p.x : feet[0]) + ahead.x * by, (fine ? p.z : feet[2]) + ahead.y * by, sight, planes, SLACK, at.array, fine);
        at.clearUpdateRanges(); at.addUpdateRange(0, n * 4); at.needsUpdate = true;
      }
    },
    release() { for (const o of stands) o.removeFromParent(); for (const { target, paint } of dyes.values()) { target.dispose(); paint.dispose(); } dyes.clear(); for (const o of own) o.dispose(); },
  };
}
