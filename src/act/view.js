// Whitebox view: every solid drawn flat-shaded with a 1 m grid (bolder every
// 5 m) so sizes read at a glance, water as a see-through volume, labels for
// the anchors, the figure (figure.js), and a dark disc under the hero to judge jumps.
// In a fight: the foes (figures coloured by kind, the brute bigger), a bar
// over each foe that has noticed the hero or been hurt, arrows, a marker on
// the locked-on foe, and plain colour cues (a foe winding up glows orange, a
// body that is hit flashes red, one that is stunned yellow). The mechanisms
// (doors, keys, crates...) are drawn by mechview.js.
// No textures, no shadows, no post effects.
import * as THREE from 'three';
import { published } from './release.js';
import { DEG } from './level.js';
import { createFigure } from './figure.js';
import { dressFigure } from './gear.js';
import { createQuad } from './quad.js';
import { bodyOf, bodiesOf } from './bodies.js';
import { createMade } from './made.js';
import { addMechMeshes } from './mechview.js';
import { addModMeshes } from './modview.js';
import { FN, assetFor, fitModel } from './props.js';

const TAG_COLORS = { ground: '#c9ced3', solid: '#e4e7ea', climb: '#d8c39a', mover: '#9dbbe0' };
const NOHOOK = '#737c86';
// terrain colours by height and slope (a level's terrain may bring its own: { sand, grass, rock, low })
const GROUND = { sand: '#e3d3a8', grass: '#a9c48a', rock: '#9a958c', low: '#8fa6a8', path: '#b89c70', stone: '#bdb5a5' };
// (path: roads, worn dirt; stone: a paved flat, paint: 'stone' — terrain.js)
function terrainGeometry(s, theme = null) {
  const t = s.terrain; const C = Object.fromEntries(Object.entries({ ...GROUND, ...(t.colors || {}), ...(theme?.colors || {}) }).map(([k, v]) => [k, new THREE.Color(v)]));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(s.vertices, 3));
  g.setIndex(new THREE.BufferAttribute(s.indices, 1));
  g.computeVertexNormals();
  const n = g.getAttribute('normal'); const col = new Float32Array(s.vertices.length); const c = new THREE.Color();
  for (let i = 0; i < s.vertices.length / 3; i++) {
    const y = s.vertices[i * 3 + 1]; const up = n.getY(i);
    if (y < -0.6) c.copy(C.low); else if (y < 1.0) c.copy(C.sand).lerp(C.grass, Math.max(0, Math.min(1, (y - 0.4) / 0.6))); else c.copy(C.grass);
    if (up < 0.8) c.lerp(C.rock, Math.min(1, (0.8 - up) / 0.2));
    const pt = t.paint; if (pt) { if (pt.stone[i] > 0) c.lerp(C.stone, pt.stone[i]); if (pt.path[i] > 0) c.lerp(C.path, pt.path[i] * 0.9); }
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('vcolor', new THREE.BufferAttribute(col, 3));
  return g;
} // a surface the hook does not hold on (mods/hook.js): darker
export const FOE_LOOK = {
  dummy: { color: '#d4b98c', weapon: null },
  brute: { color: '#cf8f7c', weapon: 'blade' },
  skirmisher: { color: '#8faed1', weapon: 'blade' },
  archer: { color: '#a3c48d', weapon: 'bow' },
  boss: { color: '#9c5f86', weapon: 'blade' },
  foreman: { color: '#6b4d3a', weapon: 'blade' },
  musketeer: { color: '#7f93b0', weapon: 'pistol' },
  shield: { color: '#8c8f99', weapon: 'blade', shield: true },
  captain: { color: '#b0563f', weapon: 'blade' },
  commander: { color: '#3d4f78', weapon: 'blade', shield: true },
  dog: { color: '#8a6b4a', weapon: null },
  // act 3 (样板关 SP.17): the black-sail crew, the captain's guard, the sea monster, the captain
  boarder: { color: '#6f8a7a', weapon: 'blade' },
  bodyguard: { color: '#5a2f2f', weapon: 'blade' },
  kraken: { color: '#2f5d55', weapon: null },
  blacksail: { color: '#1d1d24', weapon: 'blade' },
};

// what every surface shares: the light of the hour (day 1, night ~0.25, with a tint), the fog, and up to
// 24 lamps (lanterns, fires) that light a pool around them at night (样板关 SP.6)
export const LAMPS = 24;
export const SKY = {
  day: { value: 1 }, tint: { value: new THREE.Color('#ffffff') }, fogColor: { value: new THREE.Color('#b9c4cf') },
  fogNear: { value: 140 }, fogFar: { value: 520 },
  lamps: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, -999, 0, 0)) }, lampColor: { value: new THREE.Color('#ffc370') },
};
// fade: a material of its own with an alpha (a roof lifting as the hero walks in: ui.js roomAt, SQ.1)
const gridMaterial = (color, vcol = false, fade = false) => new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color(color) }, light: { value: new THREE.Vector3(0.45, 0.8, 0.35).normalize() }, alpha: { value: 1 }, ...SKY },
  ...(fade ? { transparent: true } : {}),
  defines: vcol ? { VCOL: 1 } : {},
  vertexShader: `
    varying vec3 vPos; varying vec3 vNormal;
    #ifdef VCOL
    attribute vec3 vcolor; varying vec3 vCol;
    #endif
    void main() {
      #ifdef VCOL
      vCol = vcolor;
      #endif
      vec4 w = modelMatrix * vec4(position, 1.0);
      vPos = w.xyz; vNormal = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: `
    uniform vec3 color; uniform vec3 light; uniform float alpha;
    uniform float day; uniform vec3 tint; uniform vec3 fogColor; uniform float fogNear; uniform float fogFar;
    uniform vec4 lamps[${LAMPS}]; uniform vec3 lampColor;
    varying vec3 vPos; varying vec3 vNormal;
    #ifdef VCOL
    varying vec3 vCol;
    #endif
    float lines(vec2 uv, float scale) {
      vec2 p = uv / scale; vec2 g = abs(fract(p - 0.5) - 0.5) / fwidth(p);
      return 1.0 - min(min(g.x, g.y), 1.0);
    }
    void main() {
      vec3 n = normalize(vNormal); vec3 a = abs(n);
      vec2 uv = a.y >= max(a.x, a.z) ? vPos.xz : (a.x >= a.z ? vPos.zy : vPos.xy);
      float shade = 0.62 + 0.38 * max(dot(n, light), 0.0) + 0.06 * n.y;
      #ifdef VCOL
      vec3 c = vCol * shade;
      #else
      vec3 c = color * shade;
      #endif
      c = mix(c, c * 0.8, lines(uv, 1.0) * 0.55);
      c = mix(c, c * 0.62, lines(uv, 5.0) * 0.75);
      // the hour: night is dim and blue; a lamp's pool (xyz: where, w: its reach) is warm
      float pool = 0.0;
      for (int i = 0; i < ${LAMPS}; i++) { vec4 L = lamps[i]; if (L.w > 0.0) { float d = distance(vPos, L.xyz); pool += smoothstep(L.w, L.w * 0.25, d); } }
      pool = min(pool, 1.2);
      vec3 lit = c * tint * day + c * lampColor * pool * (1.0 - day) * 1.1;
      float f = smoothstep(fogNear, fogFar, distance(vPos, cameraPosition));
      gl_FragColor = vec4(mix(lit, fogColor, f), alpha);
    }`,
});

function wedgeGeometry([w, h, l]) {
  const v = [
    [-w / 2, 0, -l / 2], [w / 2, 0, -l / 2], [w / 2, 0, l / 2], [-w / 2, 0, l / 2], [-w / 2, h, l / 2], [w / 2, h, l / 2],
  ];
  const faces = [[0, 2, 1], [0, 3, 2], [3, 5, 2], [3, 4, 5], [0, 1, 5], [0, 5, 4], [0, 4, 3], [1, 2, 5]];
  // wind every face outward (normal away from the solid's middle)
  const mid = [0, h / 3, l / 6];
  const pos = [];
  for (const f of faces) {
    const [a, b, c] = f.map((i) => v[i]);
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const out = [(a[0] + b[0] + c[0]) / 3 - mid[0], (a[1] + b[1] + c[1]) / 3 - mid[1], (a[2] + b[2] + c[2]) / 3 - mid[2]];
    const tri = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] >= 0 ? [a, b, c] : [a, c, b];
    for (const p of tri) pos.push(...p);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

export function labelSprite(text) {
  const c = document.createElement('canvas'); const ctx = c.getContext('2d');
  const font = '600 44px system-ui, sans-serif'; ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 28; c.width = w; c.height = 64;
  ctx.font = font; ctx.fillStyle = 'rgba(30,34,40,0.78)'; ctx.beginPath(); ctx.roundRect(0, 0, w, 64, 12); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(text, 14, 34);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true }));
  s.scale.set(0.42 * w / 64, 0.42, 1);
  // Bias the sprite's anchor inward while the head is still on screen.
  // Use this frame's camera and world position even when the actor walks.
  const projected = new THREE.Vector3();
  s.onBeforeRender = (_, scene, camera) => {
    projected.setFromMatrixPosition(s.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
    const scale = camera.projectionMatrix.elements[0] / Math.max(0.01, -projected.z);
    const x = projected.x * scale;
    const span = s.scale.x * scale;
    const bias = THREE.MathUtils.clamp(0.5, 1 - (0.97 - x) / span, (x + 0.97) / span);
    s.center.x = THREE.MathUtils.clamp(bias, 0, 1);
  };
  return s;
}

// World labels and names attached to a walking figure use the same near size limit.
export function fitLabel(label, eye, at = label.position) {
  const base = label.userData.scale || (label.userData.scale = label.scale.clone());
  const distance = eye.distanceTo(at);
  const k = Math.min(1, Math.max(0.2, distance / 9));
  label.scale.set(base.x * k, base.y * k, 1);
}

/** A bar that faces the camera: a dark back and a fill that shrinks toward its left end. */
function barSprite(color, w = 0.9, h = 0.09) {
  const g = new THREE.Group();
  const back = new THREE.Sprite(new THREE.SpriteMaterial({ color: '#1e2228', transparent: true, opacity: 0.7, depthTest: false }));
  back.scale.set(w + 0.04, h + 0.04, 1);
  const fill = new THREE.Sprite(new THREE.SpriteMaterial({ color, transparent: true, depthTest: false, depthWrite: false }));
  fill.center.set(0, 0.5); fill.position.x = -w / 2; fill.scale.set(w, h, 1);
  back.renderOrder = 20; fill.renderOrder = 21;
  g.add(back, fill);
  return { g, set(k) { fill.scale.x = Math.max(0.001, w * k); } };
}

// A still of the same body and sockets for a menu, using the game's one
// renderer. Draw only after changing looks, never once per frame or tab.
function makePortrait(renderer, lib, states) {
  const width = 216, height = 288;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-0.8, 0.8, 1.067, -1.067, 0.05, 12);
  camera.position.set(-2.4, 1.65, 5);
  camera.lookAt(0, 0.92, 0);
  scene.add(new THREE.HemisphereLight('#fffaf0', '#b8d4ea', 2.1));
  const key = new THREE.DirectionalLight('#fff4d3', 1.7);
  key.position.set(-2, 4, 3); scene.add(key);
  const model = createFigure(lib, { weapon: null, states });
  const outfit = dressFigure(model.rig);
  scene.add(model.root);
  const target = new THREE.WebGLRenderTarget(width, height);
  target.texture.colorSpace = THREE.SRGBColorSpace;
  const pixels = new Uint8Array(width * height * 4);
  const image = new ImageData(width, height);
  let previous;
  return (canvas, looks) => {
    const id = JSON.stringify(looks);
    if (previous !== id) {
      outfit.wear(looks);
      model.update({ pose: 'idle', t: 0, speed: 0, acc: 0, turn: 0, armed: false }, 0.1);
      const before = renderer.getRenderTarget(), alpha = renderer.getClearAlpha();
      try {
        renderer.setRenderTarget(target); renderer.setClearAlpha(0);
        renderer.render(scene, camera);
        renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
      } finally {
        renderer.setRenderTarget(before); renderer.setClearAlpha(alpha);
      }
      const stride = width * 4; // WebGL reads rows from the bottom up.
      for (let y = 0; y < height; y++) {
        image.data.set(pixels.subarray(y * stride, (y + 1) * stride), (height - 1 - y) * stride);
      }
      previous = id;
    }
    canvas.width = width; canvas.height = height;
    canvas.getContext('2d').putImageData(image, 0, 0);
  };
}

export function createView(canvas, level, { combat = null, lib, mechs = null, mods = [], worn = null } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  // the hour (样板关 SP.6): night is dim and blue, lamps light warm pools; a level that is not night stays as it was
  const night = level.phase === 'night';
  // a stage (stage.js) at night is lit enough to see what is on it: the night's blue tint stays, the dark goes (SU.23)
  SKY.day.value = night ? (level.lit ? 0.62 : 0.24) : 1;
  SKY.tint.value.set(night ? '#9db3e6' : '#ffffff');
  SKY.fogColor.value.set(night ? '#0d1424' : '#b9c4cf');
  SKY.fogNear.value = night ? 40 : 140; SKY.fogFar.value = night ? 230 : 520;
  // a storm (样板关 SP.17): darker still, the fog close and grey, rain round the camera; lightning lights it all
  const storm = level.weather === 'storm';
  if (storm) { SKY.day.value = night ? 0.18 : 0.45; SKY.fogColor.value.set(night ? '#151a22' : '#5d6670'); SKY.fogNear.value = 25; SKY.fogFar.value = 160; }
  // a theme (样板关 SP.19, a one-sentence edit's world layer): its own sky, light and weather
  const theme = level.theme || null;
  if (theme?.sky) SKY.fogColor.value.set(theme.sky);
  if (theme?.tint) SKY.tint.value.set(theme.tint);
  const snow = theme?.weather === 'snow';
  if (snow) { SKY.fogNear.value = Math.min(SKY.fogNear.value, 60); SKY.fogFar.value = Math.min(SKY.fogFar.value, 300); }
  const baseDay = SKY.day.value; const baseFog = SKY.fogColor.value.clone();
  scene.background = SKY.fogColor.value.clone();
  const lampsAll = level.lamps || [];
  // the lamps nearest the hero go to the shader (it has room for LAMPS of them)
  const feedLamps = (p) => {
    const near = lampsAll.map((l) => [l, Math.hypot(l.at[0] - p[0], l.at[2] - p[2])]).sort((a, b) => a[1] - b[1]).slice(0, LAMPS);
    SKY.lamps.value.forEach((v, i) => { const l = near[i]?.[0]; if (l && night) v.set(l.at[0], l.at[1], l.at[2], l.r); else v.set(0, -999, 0, 0); });
  };
  feedLamps(level.spawn);
  const camera = new THREE.PerspectiveCamera(62, 1, 0.05, 900);
  scene.add(new THREE.HemisphereLight(night ? '#6d7fae' : '#ffffff', night ? '#1c2231' : '#8a939c', night ? (level.lit ? 1.6 : 0.7) : 2.2));
  const sun = new THREE.DirectionalLight(night ? '#9fb6ff' : '#ffffff', night ? 0.35 : 1.4); sun.position.set(0.45, 0.8, 0.35); scene.add(sun);
  // the lamps themselves glow at night (a small warm light near the hero's: the figures are lit by them too)
  const glow = new THREE.PointLight('#ffb35c', night ? 6 : 0, 14, 1.6); scene.add(glow);
  let lampT = 0;
  const markMeshes = [];
  let pickRing = null; // where a thing would go, from above (setPick)
  // the rain: drops in a box that follows the camera, falling and slanting with the wind
  let rain = null;
  if (storm) {
    const N = 1800; const pos = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) { const x = (Math.random() - 0.5) * 40; const y = Math.random() * 24; const z = (Math.random() - 0.5) * 40; pos.set([x, y, z, x + 0.12, y - 0.7, z], i * 6); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#9fb0c4', transparent: true, opacity: 0.35, depthWrite: false }));
    lines.frustumCulled = false; scene.add(lines);
    rain = { lines, pos, N };
  }
  // snow: slow white flakes drifting down round the camera
  let flakes = null;
  if (snow) {
    const N = 1400; const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) pos.set([(Math.random() - 0.5) * 44, Math.random() * 22, (Math.random() - 0.5) * 44], i * 3);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#ffffff', size: 0.12, transparent: true, opacity: 0.85, depthWrite: false }));
    pts.frustumCulled = false; scene.add(pts);
    flakes = { pts, pos, N };
  }

  const mats = new Map();
  const roomParts = new Map((level.rooms || []).flatMap((r) => [...r.roof, ...(r.upper || [])]).map((id) => [id, true]));
  const mat = (color) => { if (!mats.has(color)) mats.set(color, gridMaterial(color)); return mats.get(color); };

  // a whitebox colour says what a thing means in play (props.js FN); a hand-made piece with no fn keeps its own
  const colorOf = (s) => (s.fn && FN[s.fn] ? FN[s.fn].color : s.nohook ? NOHOOK : s.color || TAG_COLORS[s.tag] || TAG_COLORS.solid);
  const propMeshes = new Map(); // prop id -> its parts' meshes (hidden while a model stands in for them)
  const sways = []; // cloth that moves in the wind (ghost parts marked sway)
  const ghostMat = new Map();
  const shapeGeo = (s) => {
    if (s.shape === 'box') return [new THREE.BoxGeometry(s.half[0] * 2, s.half[1] * 2, s.half[2] * 2), s.half[1]];
    if (s.shape === 'cyl') return [new THREE.CylinderGeometry(s.r, s.r, s.h, 24), s.h / 2];
    return [wedgeGeometry(s.size), 0];
  };
  const place = (m, s, y) => { m.position.set(s.at[0], s.at[1] + y, s.at[2]); m.rotation.y = s.yaw || 0; scene.add(m); if (s.prop) { if (!propMeshes.has(s.prop)) propMeshes.set(s.prop, []); propMeshes.get(s.prop).push(m); } };
  for (const s of level.solids) {
    if (s.shape === 'mesh') { scene.add(new THREE.Mesh(terrainGeometry(s, theme), gridMaterial('#ffffff', true))); continue; }
    const [geo, y] = shapeGeo(s);
    const color = colorOf(s);
    const fades = roomParts.has(s.id);
    const m = new THREE.Mesh(geo, fades ? gridMaterial(color, false, true) : mat(color));
    place(m, s, y);
    if (fades) roomParts.set(s.id, m);
  }
  // volumes walked through (a bush, a canopy of cloth): see-through, so what is behind and inside shows
  for (const s of level.ghosts || []) {
    const [geo, y] = shapeGeo(s);
    const color = colorOf(s);
    if (!ghostMat.has(color)) { const gm = gridMaterial(color, false, true); gm.uniforms.alpha.value = s.fn === 'hide' ? 0.55 : 0.4; gm.depthWrite = false; gm.side = THREE.DoubleSide; ghostMat.set(color, gm); }
    const m = new THREE.Mesh(geo, ghostMat.get(color));
    place(m, s, y);
    if (s.sway) { geo.translate(0, -(s.half ? s.half[1] : 0), 0); m.position.y += s.half ? s.half[1] : 0; // hangs from its top edge
      sways.push({ m, k: (s.at[0] * 1.7 + s.at[2]) % 6.28 }); }
  }
  // the whitebox's own debug look (B): each prop's name and what it is for, and its sockets as dots
  const debugTags = new THREE.Group(); debugTags.visible = false; scene.add(debugTags);
  const TAG_NAMES = { hide: '能藏', cover: '掩体', hook: '能钩', high: '高处', act: '能互动', light: '灯', loud: '会响', ambient: '活物' };
  const sockGeo = new THREE.SphereGeometry(0.12, 8, 6); const sockMat = new THREE.MeshBasicMaterial({ color: '#2f7fd6', depthTest: false });
  for (const pr of level.props || []) {
    const t = labelSprite(`${pr.name}${pr.tags.length ? ` · ${pr.tags.map((x) => TAG_NAMES[x] || x).join(' ')}` : ''}`);
    t.scale.multiplyScalar(0.7); t.position.set(pr.at[0], pr.at[1] + pr.size[1] + 0.5, pr.at[2]); debugTags.add(t);
    for (const at of Object.values(pr.sockets)) { const d = new THREE.Mesh(sockGeo, sockMat); d.renderOrder = 23; d.position.set(...at); debugTags.add(d); }
  }
  // the asset slot (props.js): a model from the asset list stands in for a prop's parts; colliders stay
  const models = new THREE.Group(); scene.add(models);
  const loaded = new Map(); // url -> Promise<{ scene, bounds }>
  let assetsOn = false;
  const loadModel = (url) => {
    if (!loaded.has(url)) {
      loaded.set(url, import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => new Promise((ok, no) => new GLTFLoader().load(url, (g) => {
        const b = new THREE.Box3().setFromObject(g.scene);
        ok({ scene: g.scene, bounds: { min: b.min.toArray(), max: b.max.toArray() } });
      }, undefined, no))));
    }
    return loaded.get(url);
  };
  // a room's roof (and a two-floor house's upper floor while the hero is below it) fades away inside it
  const roomFade = new Map(); // room id -> 0 (there) .. 1 (gone)
  const setAlpha = (id, a) => { const m = roomParts.get(id); if (!m || typeof m === 'boolean') return; m.material.uniforms.alpha.value = a; m.visible = a > 0.02; m.material.depthWrite = a > 0.98; };
  const movers = level.movers.map((mv) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(mv.half[0] * 2, mv.half[1] * 2, mv.half[2] * 2), mat(mv.color || TAG_COLORS.mover));
    scene.add(m); return { mv, m };
  });
  // water: a unit box scaled to the volume each frame (a tide moves the surface: mods/tide.js)
  const waters = level.waters.map((w) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: night ? '#16304d' : '#3d86c6', transparent: true, opacity: night ? 0.6 : 0.35, depthWrite: false, side: THREE.DoubleSide }));
    scene.add(m); return { w, m };
  });
  const updateWaters = () => {
    for (const { w, m } of waters) {
      const h = Math.max(0.01, w.max[1] - w.min[1]);
      m.scale.set(w.max[0] - w.min[0], h, w.max[2] - w.min[2]);
      m.position.set((w.min[0] + w.max[0]) / 2, w.min[1] + h / 2, (w.min[2] + w.max[2]) / 2);
      m.visible = w.max[1] > w.min[1] + 0.005;
    }
  };
  updateWaters();
  // waves, whitebox: thin pale strips on a wide water that roll in toward the shore and fade (SQ.9: alive)
  const strips = [];
  for (const { w } of waters) {
    const sx = w.max[0] - w.min[0]; const sz = w.max[2] - w.min[2];
    if (sx * sz < 400) continue;
    const n = Math.min(60, Math.round(sx * sz / 300));
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(2.4 + (i % 4), 0.03, 0.16), new THREE.MeshBasicMaterial({ color: night ? '#5b7fa6' : '#e8f2fb', transparent: true, opacity: 0.6, depthWrite: false }));
      scene.add(m);
      strips.push({ w, m, x: w.min[0] + ((i * 37.1) % sx), z: w.min[2] + ((i * 61.7) % sz), k: i * 0.83 });
    }
  }
  const updateWaves = (t) => {
    for (const s of strips) {
      const u = ((t * 0.12 + s.k * 0.37) % 1);
      s.m.position.set(s.x, s.w.max[1] + 0.02 + Math.sin(t * 1.3 + s.k) * 0.05, s.z + u * 3);
      s.m.material.opacity = 0.6 * Math.sin(u * Math.PI);
      s.m.visible = s.w.max[1] > s.w.min[1] + 0.005;
    }
  };
  const updateMechs = mechs ? addMechMeshes(scene, mechs, mat) : null;
  // the body list as this game has it (bodies.js bodiesOf, SU.7): each figure plays its body's clips
  const bodies = bodiesOf(level.bodies);
  const updateMods = addModMeshes(scene, mods, mat, { lib, states: bodies.man.states });
  let clock = 0;
  const labels = new THREE.Group(); scene.add(labels);
  for (const l of level.labels) { const s = labelSprite(l.text); s.position.set(...l.at); labels.add(s); }

  const hero = createFigure(lib, { weapon: combat ? 'blade' : null, states: bodies.man.states }); scene.add(hero.root);
  // what the hero wears shows on the body (SC.8, looks.js): worn() says what is on now, each frame
  const dress = combat && worn ? dressFigure(hero.rig) : null;
  let portrait = null;
  // the foes: a mannequin, a shadow and a health bar each
  const foes = [...(combat?.foes || []), ...(combat?.allies || [])].map((f) => {
    const own = level.foeKinds?.[f.type]; // a level's own kind looks like its base unless it says
    const look = { ...(FOE_LOOK[own?.base || f.type] || {}), ...(own?.look || {}) };
    // the body list (bodies.js) says what shape it is: a man with clips, or four legs drawn by code
    const body = bodyOf(f.def, bodies);
    // or one the game made of parts (made.js, SG.1)
    const m = body.frame === 'quad' ? createQuad(body, { color: look.color, scale: f.def.scale || 1 })
      : body.frame === 'made' ? createMade(body, { color: look.color, scale: f.def.scale || 1 })
        : createFigure(lib, { color: look.color, scale: f.def.scale || 1, weapon: look.weapon, shield: !!look.shield, states: body.states });
    scene.add(m.root);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry((body.frame === 'quad' ? body.size.length * 0.5 : body.frame === 'made' ? body.collider.radius : 0.32) * (f.def.scale || 1), 20), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.25, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; scene.add(shadow);
    const bar = barSprite(f.side === 'ally' ? '#38e2a8' : f.pet ? '#ffd873' : '#d94b3d'); scene.add(bar.g);
    return { f, m, shadow, bar, hitT: 0, hover: (body.hover || 0) * (f.def.scale || 1) };
  });
  const lockMark = new THREE.Mesh(new THREE.OctahedronGeometry(0.13), new THREE.MeshBasicMaterial({ color: '#e8402f', depthTest: false }));
  lockMark.renderOrder = 22; lockMark.visible = false; scene.add(lockMark);
  const arrowGeo = new THREE.BoxGeometry(0.03, 0.03, 0.75); const arrowMat = new THREE.MeshLambertMaterial({ color: '#4a3b2c' });
  const arrowMeshes = [];
  let heroHitT = 0;
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.32, 24), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.3, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; scene.add(blob);

  // collider outlines from Rapier (toggle)
  const lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.8 }));
  lines.visible = false; lines.renderOrder = 10; scene.add(lines);

  function resize() {
    const w = canvas.clientWidth; const h = canvas.clientHeight;
    if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    }
  }

  const v3 = new THREE.Vector3();
  return {
    camera, scene, labels, lines,
    /** What the hero shows worn now ({ slot: look id }), or null without gear (SC.8). */
    shownGear: () => dress?.shown() ?? null,
    portrait: dress ? (out) => {
      portrait ??= makePortrait(renderer, lib, bodies.man.states);
      portrait(out, worn());
    } : null,
    /** Where a point in the world is on the screen (css px), or null: behind the camera or off it (the F chip, SQ.1). */
    project(p) {
      v3.set(p[0], p[1], p[2]).project(camera);
      if (v3.z > 1 || v3.z < -1 || Math.abs(v3.x) > 1.1 || Math.abs(v3.y) > 1.1) return null;
      const r = canvas.getBoundingClientRect();
      return [r.left + (v3.x + 1) / 2 * r.width, r.top + (1 - v3.y) / 2 * r.height];
    },
    /** The line through a point on the screen (css px), from the camera: { from, dir } (pointing from above, modes.js). */
    ray(x, y) {
      const r = canvas.getBoundingClientRect();
      v3.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1, 0.5).unproject(camera);
      const o = camera.position; const d = [v3.x - o.x, v3.y - o.y, v3.z - o.z]; const l = Math.hypot(...d) || 1;
      return { from: [o.x, o.y, o.z], dir: d.map((v) => v / l) };
    },
    /** The whitebox's debug look: names, what each thing is for, sockets (B). */
    setWhitebox(on) { debugTags.visible = on; return on; },
    /** Where a thing would go, pointed at from above (modes.js, place.js): a ring on the ground, green when it can
     * go there, red when not (the reason is the word beside it); null: none. p: { at, ok, r? } */
    setPick(p) {
      if (!p) { if (pickRing) pickRing.visible = false; return; }
      if (!pickRing) { pickRing = new THREE.Mesh(new THREE.RingGeometry(0.78, 1, 40), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false, depthTest: false, side: THREE.DoubleSide })); pickRing.rotation.x = -Math.PI / 2; pickRing.renderOrder = 16; scene.add(pickRing); }
      pickRing.visible = true; pickRing.position.set(p.at[0], (p.at[1] ?? 0) + 0.07, p.at[2]); pickRing.scale.setScalar(p.r || 0.9);
      pickRing.material.color.set(p.ok ? '#5fe08a' : '#ff5a4d');
    },
    get whitebox() { return debugTags.visible; },
    /**
     * Models from the asset list (manifest: { kind: { model, fit?, yaw? } }) in place of the props' parts, or
     * back to the parts. Resolves to how many props got a model. The colliders never change.
     */
    async setAssets(on, manifest) {
      assetsOn = on;
      models.clear();
      for (const ms of propMeshes.values()) for (const m of ms) m.visible = true;
      if (!on) return 0;
      let n = 0;
      for (const pr of level.props || []) {
        const a = assetFor(manifest, pr);
        if (!a) continue;
        let md;
        try { md = await loadModel(published(a.model)); } catch (e) { console.warn('asset', a.model, e); continue; }
        if (!assetsOn) return n;
        const { scale, offset } = fitModel(md.bounds, a.size, a.fit);
        const inner = md.scene.clone(true); inner.scale.set(...scale); inner.position.set(...offset);
        const g = new THREE.Group(); g.add(inner); g.position.set(...a.at); g.rotation.y = a.yaw * DEG;
        models.add(g);
        for (const m of propMeshes.get(pr.id) || []) m.visible = false;
        n++;
      }
      return n;
    },
    get assets() { return assetsOn; },
    setColliders(on, phys) {
      lines.visible = on;
      if (on) {
        const { vertices, colors } = phys.debugLines();
        lines.geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
        lines.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
        lines.material.vertexColors = true;
      }
    },
    /** Draws a frame: hero at its feet and facing, the camera where the follow camera put it. */
    render(ch, cam, dt, { feet = ch.feet, fromAbove = false, phys = null, feetOf = null, events = null, roll = 0, flash = 0, room = null, roofTime = 0.35 } = {}) {
      resize();
      clock += dt;
      updateWaves(clock);
      camera.position.set(...cam.pos);
      // a name close to the camera keeps the size it has at 9 m, so it does not fill the screen (SU.23: a stage's watched foe)
      for (const l of labels.children) fitLabel(l, camera.position);
      for (const w of sways) { w.m.rotation.x = 0.18 * Math.sin(clock * 2.1 + w.k) - 0.08; w.m.rotation.z = 0.06 * Math.sin(clock * 3.3 + w.k); }
      for (const r of level.rooms || []) {
        const want = r === room ? 1 : 0; const k = roomFade.get(r.id) || 0;
        const n = roofTime > 0 ? (want > k ? Math.min(want, k + dt / roofTime) : Math.max(want, k - dt / roofTime)) : want;
        if (n === k && !(n > 0)) continue;
        roomFade.set(r.id, n);
        for (const id of r.roof) setAlpha(id, 1 - n);
        const below = r.upper && feet[1] < r.at[1] + r.floorY - 0.4;
        for (const id of r.upper || []) setAlpha(id, 1 - n * (below ? 0.85 : 0));
      }
      if (storm) {
        // lightning: for a moment as bright as day, the fog pale
        const k = Math.min(1, flash / 0.35);
        SKY.day.value = baseDay + (1 - baseDay) * k;
        SKY.fogColor.value.copy(baseFog).lerp(new THREE.Color('#c9d3e6'), k * 0.8); scene.background.copy(SKY.fogColor.value);
        const p = rain.pos; const fall = 26 * dt;
        for (let i = 0; i < rain.N; i++) {
          const o = i * 6; p[o + 1] -= fall; p[o + 4] -= fall; p[o] += 3 * dt; p[o + 3] += 3 * dt;
          if (p[o + 1] < -4) { const x = (Math.random() - 0.5) * 40; const z = (Math.random() - 0.5) * 40; const y = 20 + Math.random() * 4; p.set([x, y, z, x + 0.12, y - 0.7, z], o); }
        }
        rain.lines.geometry.attributes.position.needsUpdate = true;
        rain.lines.position.set(cam.pos[0], cam.pos[1] - 8, cam.pos[2]);
      }
      if (flakes) {
        const p = flakes.pos;
        for (let i = 0; i < flakes.N; i++) {
          const o = i * 3; p[o + 1] -= 1.6 * dt; p[o] += Math.sin(clock * 0.7 + i) * 0.3 * dt;
          if (p[o + 1] < -4) { p[o] = (Math.random() - 0.5) * 44; p[o + 1] = 18 + Math.random() * 4; p[o + 2] = (Math.random() - 0.5) * 44; }
        }
        flakes.pts.geometry.attributes.position.needsUpdate = true;
        flakes.pts.position.set(cam.pos[0], cam.pos[1] - 8, cam.pos[2]);
      }
      if (night && (lampT -= dt) <= 0) {
        lampT = 0.5; feedLamps(feet);
        const l = lampsAll.reduce((b, x) => (!b || Math.hypot(x.at[0] - feet[0], x.at[2] - feet[2]) < Math.hypot(b.at[0] - feet[0], b.at[2] - feet[2]) ? x : b), null);
        if (l) glow.position.set(l.at[0], l.at[1], l.at[2]);
      }
      updateMechs?.(clock);
      updateWaters();
      updateMods?.(feet, camera.position, dt, fromAbove);
      movers.forEach(({ mv, m }, i) => {
        const p = phys?.movers[i]?.pos || mv.at;
        m.position.set(p[0], p[1] + mv.half[1], p[2]);
      });
      hero.root.position.set(feet[0], feet[1], feet[2]);
      hero.root.rotation.y = ch.yaw;
      // the legs are fitted to the ground under each foot
      const ground = phys ? (x, z, fromY) => { const h = phys.ray([x, fromY, z], [0, -1, 0], 2.5, ch.collider); return h ? { y: h.point[1], n: h.normal } : null; } : null;
      if (dress) dress.wear(worn());
      hero.update(ch.anim, dt, { pos: feet, yaw: ch.yaw, ground });
      hero.root.visible = !cam.tooClose;
      if (combat) {
        // colour cues: hurt red, stunned yellow, winding up orange
        const cue = (f, hitT) => {
          const a = f.act;
          if (hitT > 0) return ['#ff2a1a', hitT / 0.18 * 0.9];
          if (a?.kind === 'parried' || a?.kind === 'stagger') return ['#ffd21a', 0.35 + 0.2 * Math.sin(combat.time * 18)];
          if (f.side === 'foe' && a?.kind === 'swing' && a.t < a.spec.windup) return ['#ff7a00', 0.15 + 0.6 * (a.t / a.spec.windup)];
          if (f.side === 'foe' && a?.kind === 'shoot' && !a.fired) return ['#ff7a00', 0.1 + 0.5 * (a.t / a.spec.windup)];
          return ['#000000', 0];
        };
        for (const e of events || combat.events) {
          if (e.type !== 'hit') continue;
          if (e.to === 'hero') heroHitT = 0.18;
          const v = foes.find((x) => x.f.id === e.to); if (v) v.hitT = 0.18;
        }
        heroHitT = Math.max(0, heroHitT - dt);
        hero.tint(...cue(combat.hero, heroHitT));
        const ground2 = phys ? (fch) => (x, z, fromY) => { const h = phys.ray([x, fromY, z], [0, -1, 0], 2.5, fch.collider); return h ? { y: h.point[1], n: h.normal } : null; } : () => null;
        for (const v of foes) {
          const f = v.f; const p = feetOf ? feetOf(f) : f.ch.feet;
          v.m.root.position.set(p[0], p[1], p[2]); v.m.root.rotation.y = f.ch.yaw;
          v.m.root.scale.setScalar(f.grow || 1); // grown (a module may set it: mods/lanes.js, a ball of snow rolling)
          v.m.update(f.ch.anim, dt, { pos: p, yaw: f.ch.yaw, ground: ground2(f.ch) });
          // A distant silhouette can be spotted in person. Panning the tactical view must not scout it.
          if (f.obscured && fromAbove) v.m.root.visible = false;
          v.hitT = Math.max(0, v.hitT - dt);
          v.m.tint(...cue(f, v.hitT));
          const below = Number.isFinite(f.ch.below) ? f.ch.below : 1e9;
          v.shadow.visible = !f.gone && !(fromAbove && f.obscured) && below < 30;
          v.shadow.position.set(p[0], p[1] - below + 0.02, p[2]);
          const top = (f.ch.T.height + v.hover) * (f.grow || 1) + 0.35;
          v.bar.g.visible = !f.gone && !f.obscured && f.act?.kind !== 'down' && (f.aware || f.hp < f.hpMax || f.side === 'ally' || f.pet);
          v.bar.g.position.set(p[0], p[1] + top, p[2]); v.bar.set(f.hp / f.hpMax);
        }
        const lk = combat.lock;
        lockMark.visible = !!lk;
        if (lk) { const p = feetOf ? feetOf(lk) : lk.ch.feet; lockMark.position.set(p[0], p[1] + lk.ch.T.height + 0.62 + 0.05 * Math.sin(combat.time * 6), p[2]); lockMark.rotation.y = combat.time * 3; }
        combat.arrows.forEach((ar, i) => {
          if (!arrowMeshes[i]) { arrowMeshes[i] = new THREE.Mesh(arrowGeo, arrowMat); scene.add(arrowMeshes[i]); }
          const m = arrowMeshes[i]; m.visible = true;
          m.position.set(...ar.pos);
          m.scale.z = ar.spec.thrown ? 2.8 : 1; // a thrown spear is long
          m.lookAt(ar.pos[0] + ar.vel[0], ar.pos[1] + ar.vel[1], ar.pos[2] + ar.vel[2]);
        });
        for (let i = combat.arrows.length; i < arrowMeshes.length; i++) arrowMeshes[i].visible = false;
        // where the captain's lightning will fall: a ring on the ground that fills as it comes (a roll gets out)
        const marks = combat.marks || [];
        marks.forEach((mk, i) => {
          if (!markMeshes[i]) { markMeshes[i] = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40), new THREE.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide })); markMeshes[i].rotation.x = -Math.PI / 2; markMeshes[i].renderOrder = 15; scene.add(markMeshes[i]); }
          const m = markMeshes[i]; m.visible = true;
          const k = 1 - Math.max(0, mk.t) / (mk.blow.delay || 1);
          m.position.set(mk.at[0], mk.at[1] + 0.06, mk.at[2]); m.scale.setScalar(mk.r * (0.35 + 0.65 * k));
          m.material.opacity = 0.4 + 0.5 * k;
        });
        for (let i = marks.length; i < markMeshes.length; i++) markMeshes[i].visible = false;
      }
      const below = Number.isFinite(ch.below) ? ch.below : 1e9;
      blob.visible = below < 30 && ch.mode !== 'swim';
      blob.position.set(feet[0], feet[1] - below + 0.02, feet[2]);
      blob.scale.setScalar(Math.max(0.45, 1 - below * 0.06));
      if (lines.visible && phys) this.setColliders(true, phys);
      camera.lookAt(...cam.look);
      if (roll) camera.rotateZ(roll); // a ship's deck rolling (mods/storm.js): the horizon tips with it
      // Sprites turn themselves, their relative offset does not. Set the
      // group's right axis after the camera turns (including a rolling deck).
      for (const v of foes) if (v.bar.g.visible) v.bar.g.quaternion.copy(camera.quaternion);
      renderer.render(scene, camera);
    },
    DEG,
  };
}
