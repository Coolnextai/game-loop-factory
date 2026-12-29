// Whitebox view: every solid drawn flat-shaded with a 1 m grid (bolder every
// 5 m) so sizes read at a glance, water as a see-through volume, labels for
// the anchors, the figure (figure.js), and a dark disc under the hero to judge jumps.
// In a fight: the foes (figures coloured by kind, the brute bigger), a bar
// over attackers and wounded foes, arrows, a marker on
// the locked-on foe, and plain colour cues (a foe winding up glows orange, a
// body that is hit flashes red, one that is stunned yellow). The mechanisms
// (doors, keys, crates...) are drawn by mechview.js.
// Plain mode skips the optional kit, terrain textures and shadow pass.
import { arrowWard, campArt, districtGround, watchTower } from './camp-art.js';
import { marketArt } from './market-art.js';
import { rangeStamp } from './range-art.js';
import * as THREE from 'three';
import { drawingOf, HERO } from './direction.js';
import { celled, drawingPass } from './drawing.js';
import { lightPass } from './light.js';
import { cardOf, gpuClock } from './load.js';
import { leaveOut } from './checkup.js';
import { pixelActors, pixelWeapon } from './pixel-art.js';
import { baked, hug } from './crown.js';
import { createWeaponStage } from './weapon-stage.js';
import { modelPreview } from './model-preview.js';
import { published } from './release.js';
import { DEG } from './angles.js';
import { createFigure } from './figure.js';
import { comingBlows } from './incoming.js';
import { createHealthBar, separateBars, barOccluded } from './healthbar.js';
import { actorWardrobe } from './finery.js';
import { arrowView } from './arrow-view.js';
import { createStones } from './stones.js';
import { raiders, fragments, squadGear } from './watch-fight.js';
import { dressFigure } from './gear.js';
import { createQuad } from './quad.js';
import { bodyOf, bodiesOf } from './bodies.js';
import { dressedBody, dressBody, armour } from './host-art.js';
import { createSoldier, drill } from './soldier.js';
import { FOLK, embody, nameAt } from './folk.js';
import { soldierPose } from './siege.js';
import { createMade, WAITING } from './made.js';
import { addMechMeshes } from './mechview.js';
import { addModMeshes } from './modview.js';
import { FN, assetFor, fitModel } from './props.js';
import { landscape } from './artworld.js';
import { partsOf, replaceSlot, SLOTS } from './artkit.js';
import { suit } from './uniform.js';
import { dressUp, clothesStands } from './wardrobe-view.js';
import { outfitKey, tidyOutfit } from './outfits.js';
import { flowerField } from './flower-field.js';
import { valley } from './valley.js';
import { traveller, companions } from './artactors.js';
import { appearance } from './presentation.js';
import { heavens } from './heavens.js';
import { portraitEye, standsBetween } from './portrait.js';

const TAG_COLORS = { ground: '#c9ced3', solid: '#e4e7ea', climb: '#d8c39a', mover: '#9dbbe0' };
const NOHOOK = '#737c86';
// terrain colours by height and slope (a level's terrain may bring its own: { sand, grass, rock, low })
const GROUND = { sand: '#e3d3a8', grass: '#a9c48a', rock: '#9a958c', low: '#8fa6a8', path: '#b89c70', stone: '#bdb5a5' };
// (path: roads, worn dirt; stone: a paved flat, paint: 'stone' — terrain.js)
function terrainGeometry(s, theme = null) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(s.vertices, 3));
  g.setIndex(new THREE.BufferAttribute(s.indices, 1));
  g.computeVertexNormals();
  g.setAttribute('vcolor', new THREE.BufferAttribute(terrainColors(g, s, theme), 3));
  // All ground tiles share the original buffers. Set the trail before
  // districtGround copies the attribute references, even on a cold load.
  const { h, paint } = s.terrain, trail = new Float32Array(h.length * 2);
  if (paint) for (let i=0; i<h.length; i++) {
    trail[2*i]=paint.path[i]; trail[2*i+1]=paint.stone[i];
  }
  g.setAttribute('trail', new THREE.BufferAttribute(trail, 2));
  return g;
}
const snowCap = new THREE.Color('#e8f5ff');
function terrainColors(g, s, theme) {
  const t = s.terrain; const C = Object.fromEntries(Object.entries({ ...GROUND, ...(t.colors || {}), ...(theme?.colors || {}) }).map(([k, v]) => [k, new THREE.Color(v)]));
  const n = g.getAttribute('normal'); const col = new Float32Array(s.vertices.length); const c = new THREE.Color();
  for (let i = 0; i < s.vertices.length / 3; i++) {
    const y = s.vertices[i * 3 + 1]; const up = n.getY(i);
    if (y < -0.6) c.copy(C.low); else if (y < 1.0) c.copy(C.sand).lerp(C.grass, Math.max(0, Math.min(1, (y - 0.4) / 0.6))); else c.copy(C.grass);
    if (up < 0.8) c.lerp(C.rock, Math.min(1, (0.8 - up) / 0.2));
    if (t.snowLine != null && up > .64 && y > t.snowLine) c.lerp(snowCap, Math.min(.94, (y - t.snowLine) * 1.3));
    const pt = t.paint; if (pt) { if (pt.stone[i] > 0) c.lerp(C.stone, pt.stone[i]); if (pt.path[i] > 0) c.lerp(C.path, pt.path[i] * 0.9); }
    col.set([c.r, c.g, c.b], i * 3);
  }
  return col;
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
  styled: { value: false },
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
    uniform bool styled;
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
      if (styled) {
        c *= .97 + .04*sin(uv.x*1.82+uv.y*.72) + .045*cos(uv.y*2.51-uv.x*1.04);
      } else {
        c = mix(c, c * 0.8, lines(uv, 1.0) * 0.55);
        c = mix(c, c * 0.62, lines(uv, 5.0) * 0.75);
      }
      // the hour: night is dim and blue; a lamp's pool (xyz: where, w: its reach) is warm
      float pool = 0.0;
      for (int i = 0; i < ${LAMPS}; i++) { vec4 L = lamps[i]; if (L.w > 0.0) { float d = distance(vPos, L.xyz); pool += smoothstep(L.w, L.w * 0.25, d); } }
      pool = min(pool, 1.2);
      vec3 lit = c * tint * day + c * lampColor * pool * (1.0 - day) * 1.1;
      float f = smoothstep(fogNear, fogFar, distance(vPos, cameraPosition));
      gl_FragColor = vec4(mix(lit, fogColor, f), alpha);
      if (styled) gl_FragColor = linearToOutputTexel(gl_FragColor);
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

// Draw only the strokes of the lettering. The outline reads against both
// pale skies and dark trees without hiding the person or building behind it.
export function labelSprite(text, { detail = '', accent = '#ffe297' } = {}) {
  const c = document.createElement('canvas'), ctx = c.getContext('2d');
  const font = 'bold 48px system-ui, sans-serif', small = 'bold 39px system-ui, sans-serif';
  ctx.font = font;
  const title = Math.ceil(ctx.measureText(text).width);
  ctx.font = small;
  const w = title + 30 + (detail ? 42 + Math.ceil(ctx.measureText(detail).width) : 0);
  c.width = w; c.height = 72;
  ctx.lineJoin = 'round'; ctx.textBaseline = 'middle';
  ctx.strokeStyle = '#302135'; ctx.shadowColor = '#200f24d9';
  function write(word, face, x, color) {
    ctx.font = face; ctx.lineWidth = 10;
    ctx.shadowBlur = 6; ctx.shadowOffsetY = 4;
    ctx.strokeText(word, x, 36);
    ctx.shadowBlur = ctx.shadowOffsetY = 0;
    ctx.fillStyle = color; ctx.fillText(word, x, 36);
  }
  write(text, font, 15, detail ? '#fff4d2' : accent);
  if (detail) {
    const x = title + 36;
    ctx.fillStyle = '#ffc163'; ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(x, 19); ctx.lineTo(x+10, 35); ctx.lineTo(x, 51); ctx.lineTo(x-10, 35);
    ctx.closePath(); ctx.stroke(); ctx.fill();
    write(detail, small, x+21, accent);
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true, depthWrite: false }));
  s.scale.set(0.45 * w / 72, 0.45, 1);
  // Bias the sprite's anchor inward while the head is still on screen.
  // Use this frame's camera and world position even when the actor walks.
  const projected = new THREE.Vector3();
  s.onBeforeRender = function (_, scene, camera) {
    projected.setFromMatrixPosition(this.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
    const scale = camera.projectionMatrix.elements[0] / Math.max(0.01, -projected.z);
    const x = projected.x * scale;
    const span = this.scale.x * scale;
    const bias = THREE.MathUtils.clamp(0.5, 1 - (0.97 - x) / span, (x + 0.97) / span);
    this.center.x = THREE.MathUtils.clamp(bias, 0, 1);
  };
  return s;
}

export function residentLabel(text) {
  const [name, ...role] = text.split(' · ');
  return labelSprite(name, {detail:role.join(' · '), accent:'#afffe5'});
}

// World labels and names attached to a walking figure use the same near size limit.
export function fitLabel(label, eye, at = label.position) {
  const base = label.userData.scale || (label.userData.scale = label.scale.clone());
  const distance = eye.distanceTo(at);
  const k = Math.min(1, Math.max(0.2, distance / 9));
  label.scale.set(base.x * k, base.y * k, 1);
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
  const clothes = dressUp(model.rig);
  const blade = pixelWeapon(model.rig);
  scene.add(model.root);
  const target = new THREE.WebGLRenderTarget(width, height);
  target.texture.colorSpace = THREE.SRGBColorSpace;
  const pixels = new Uint8Array(width * height * 4);
  const image = new ImageData(width, height);
  let previous, previousKit, previousBody, dressed;
  // back: true for the back, or how far round it is turned; t: seconds, for one that breathes
  return (canvas, looks, kit, body, back = false, drawWeapon = false, t = 0, choice = undefined) => {
    const worn = JSON.stringify([looks, !!kit, kit?.drawing, choice]), id = worn + back + drawWeapon + t;
    if (previous !== id || previousKit !== kit || previousBody !== body) {
      const same = dressed === worn && previousKit === kit && previousBody === body;
      const fit = same ? undefined : clothes.wear(kit, body, choice) || undefined;
      camera.position.y = kit ? 1.725 : 1.65;
      camera.zoom = kit ? choice?.head === 'mage' ? 0.85 : 0.91 : 1; // room for a tall hat
      camera.updateProjectionMatrix();
      if (!same) { outfit.wear(looks, kit?.drawing, fit); blade(kit?.pixelBlade, looks.weapon); dressed = worn; }
      model.update({ pose: 'idle', t, speed: 0, acc: 0, turn: 0, armed: drawWeapon }, t ? 0.05 : 0.1);
      model.root.rotation.y = back === true ? Math.PI : Number(back) || 0;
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
      previous = id; previousKit = kit; previousBody = body;
    }
    canvas.width = width; canvas.height = height;
    canvas.getContext('2d').putImageData(image, 0, 0);
  };
}

// A watch changes light only. Wave state owns the clock, including when
// switching drawings, using the overhead view or opening the roster.
function watchLighting(scene, ambient, sun, glow) {
  const dusk = new THREE.Color('#f39b77'), dark = new THREE.Color('#36496f');
  const gold = new THREE.Color('#ffc385'), blue = new THREE.Color('#a4c1fe');
  const red = new THREE.Color('#995d85'), indigo = new THREE.Color('#141f4c');
  let amount = 0, last, base;
  const above = { sun: new THREE.Vector3(), moon: new THREE.Vector3(), aurora: 0, cloud: 0, mist: 0, rain: 0, live: 0 }, goal = new THREE.Vector3();
  // Ease between moments: sleeping through the day or loading a new one moves
  // the sun a long way at once.
  function lift(land, now, dt) {
    const k = above.live === now.live ? 1 - Math.exp(-dt * 1.7) : 1;
    for (const id of ['sun', 'moon']) above[id].lerp(goal.fromArray(now[id]).normalize(), k).normalize();
    for (const id of ['aurora', 'cloud', 'mist', 'rain']) above[id] += (now[id] - above[id]) * k;
    above.live = now.live;
    if (!land?.heaven) return;
    land.heaven.sunAt.value.copy(above.sun); land.heaven.moonAt.value.copy(above.moon);
    land.heaven.heaven.value.set(above.aurora, above.cloud, above.mist, above.live);
  }
  const step = (hour, land, dt, now) => {
    lift(land, now, dt);
    // While a theme is still loading, the lighting layer's own sky stands in and has no such colours.
    const own = land?.watch ? null : land?.sky?.material.uniforms, sky = own?.hi ? own : null;
    if (!base || last !== land || (sky && !base.hi)) {
      last = land;
      base = { power: sun.intensity, light: sun.color.clone(), tint: SKY.tint.value.clone(), fog: SKY.fogColor.value.clone(),
        hi: sky?.hi.value.clone(), lo: sky?.lo.value.clone() };
    }
    const target = now.dark ?? (hour === 'night' ? 2 : hour === 'dusk' ? 1 : 0);
    amount += (target - amount) * (1 - Math.exp(-dt * 1.7));
    const a = Math.min(1, amount), b = Math.max(0, amount - 1);
    SKY.day.value = 1 - a * .14 - b * .24;
    SKY.tint.value.copy(base.tint).lerp(gold, a * .6).lerp(blue, b);
    SKY.fogColor.value.copy(base.fog).lerp(dusk,a).lerp(dark,b);
    scene.background.copy(SKY.fogColor.value);
    scene.fog?.color.copy(scene.background);
    sun.color.copy(base.light).lerp(gold,a).lerp(blue,b);
    sun.intensity = base.power * (1 - amount * .32) * (1 - .22 * above.cloud);
    if (land?.watch) land.watch.value = amount;
    ambient.intensity = 2.2 - amount * .5;
    glow.intensity = amount * 4;
    if (sky) {
      sky.lo.value.copy(base.lo).lerp(dusk,a).lerp(dark,b);
      sky.hi.value.copy(base.hi).lerp(red,a).lerp(indigo,b);
      sky.twilight.value = b;
    }
    return amount > .4;
  };
  return { step, above };
}

// A passing shower: a few hundred strokes in a box around the camera. The
// storm (mods/storm.js) is a rule and brings its own, this one is only seen.
function drizzle(scene, low) {
  const n = low ? 260 : 620, at = new Float32Array(n * 6);
  const place = (o, y) => { const x = (Math.random() - .5) * 34, z = (Math.random() - .5) * 34; at.set([x, y, z, x + .09, y - .8, z], o); };
  for (let i = 0; i < n; i++) place(i * 6, Math.random() * 20 - 4);
  const lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#dff1ff', transparent: true, opacity: 0, depthWrite: false }));
  lines.geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
  lines.frustumCulled = false; lines.visible = false; scene.add(lines);
  return (amount, pos, dt) => {
    lines.visible = amount > .02;
    if (!lines.visible) return;
    lines.material.opacity = .8 * amount;
    for (let o = 0; o < at.length; o += 6) {
      at[o + 1] -= 17 * dt; at[o + 4] -= 17 * dt;
      if (at[o + 1] < -4) place(o, 15 + Math.random() * 3);
    }
    lines.geometry.attributes.position.needsUpdate = true;
    lines.position.set(pos[0], pos[1] - 6, pos[2]);
  };
}

export function createView(canvas, level, { combat = null, lib, mechs = null, mods = [], worn = null, presentation = null, flowers = 'classic', packedModels = new Map(), low = false, autoDetail = false, initialDrawing = 'original', keepPicture = false } = {}) {
  // The drawing pass resolves a single-sample offscreen buffer onto one
  // fullscreen quad. MSAA on that quad never smooths the scene edges.
  // A laptop with two graphics chips gives a page the weak one unless it asks. Keeping the finished picture costs a copy
  // of it every frame, so only a script that reads the canvas afterwards asks for that (?keep).
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: initialDrawing === 'original', preserveDrawingBuffer: keepPicture, powerPreference: 'high-performance' });
  if (autoDetail) {
    const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    if (/swiftshader|llvmpipe|software rasterizer|microsoft basic render/i.test(gpu)) low = true;
  }
  // The screen's own pixels, up to two to a point, or three for a drawing made of cells: those need whole ones. A denser screen
  // shows the canvas a little larger. The page does that for nothing, and what it takes from the lines is given back first (drawing.js).
  let finest = 2; const smoothCanvas = !!renderer.getContext().getContextAttributes?.()?.antialias;
  const density = () => Math.min(devicePixelRatio || 1, low ? 1 : finest), ratio = density();
  renderer.setDrawingBufferSize(canvas.clientWidth || 1,canvas.clientHeight || 1,ratio);
  const scene = new THREE.Scene();
  // the hour (样板关 SP.6): night is dim and blue, lamps light warm pools; a level that is not night stays as it was
  const night = level.phase === 'night';
  SKY.styled.value = false;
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
  let watch = !night && !storm && level.waves?.watch && mods.find(m => m.id === 'waves');
  let litAtDusk = false;
  // the lamps nearest the hero go to the shader (it has room for LAMPS of them)
  const feedLamps = (p) => {
    const near = lampsAll.map((l) => [l, Math.hypot(l.at[0] - p[0], l.at[2] - p[2])]).sort((a, b) => a[1] - b[1]).slice(0, LAMPS);
    SKY.lamps.value.forEach((v, i) => { const l = near[i]?.[0]; if (l && (night || litAtDusk)) v.set(l.at[0], l.at[1], l.at[2], l.r); else v.set(0, -999, 0, 0); });
  };
  feedLamps(level.spawn);
  const camera = new THREE.PerspectiveCamera(62, (canvas.clientWidth || 1) / (canvas.clientHeight || 1), 0.05, 900);
  const ambient = new THREE.HemisphereLight(night ? '#6d7fae' : '#ffffff', night ? '#1c2231' : '#8a939c', night ? (level.lit ? 1.6 : 0.7) : 2.2);
  scene.add(ambient);
  const ambientHome = ambient.color.clone();
  const sun = new THREE.DirectionalLight(night ? '#9fb6ff' : '#ffffff', night ? 0.35 : 1.4); sun.position.set(0.45, 0.8, 0.35); scene.add(sun);
  const originalSun = sun.intensity;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, bottom: -16, top: 16, near: 1, far: 67 });
  sun.shadow.normalBias = 0.017; sun.shadow.bias = -0.0003;
  scene.add(sun.target);
  // the lamps themselves glow at night (a small warm light near the hero's: the figures are lit by them too)
  const glow = new THREE.PointLight('#ffb35c', night ? 6 : 0, 14, 1.6); scene.add(glow);
  let lampT = 0;
  const watchLight = watch && watchLighting(scene, ambient, sun, glow);
  let shower = null;
  const markMeshes = [], dangerSigns=[], blows = comingBlows(scene), coming = new Map();
  let pickSpan=null;
  let footprint, perimeter;
  let pickRing = null, pickReach=null; // where a thing would go, from above (setPick)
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
    const soft = pts.material.clone();
    soft.size = .091;
    soft.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        diffuseColor.a *= 1.-smoothstep(.05,.48,distance(gl_PointCoord,vec2(.5)));
        #include <opaque_fragment>
      `);
    };
    flakes = { pts, pos, N, soft, original: pts.material };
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
  const grounds = [], bound = new Map();
  const displays = new Set(Array.isArray(presentation?.stalls) ? presentation.stalls.flatMap(s => s?.covers || []) : []);
  const trails=presentation?.trails;
  const stream=!!trails?.frontier;
  const watchActors=stream || !!level.waves?.watch?.regroup;
  // The transforms and overrides of an already mounted landscape are keyed
  // by the original solid objects. Keep those keys for newly selected looks.
  const scenery=level.solids.slice();
  if(trails)for(const id of [trails.freight,trails.reunion,...(trails.ramparts||[]),...(trails.tents||[]),...(trails.crystals||[])]) if(id)displays.add(id);
  const homesteads=new Set([...(level.homes?.plots || []), ...(level.rack || [])].map(p=>p.id).filter(Boolean));
  const localParts=[], parts=new Map(), assetIds=new Set();
  function addPart(s) {
    const [geo, y] = shapeGeo(s);

    const color = colorOf(s);
    const fades = roomParts.has(s.id);
    const m = new THREE.Mesh(geo, fades ? gridMaterial(color, false, true) : mat(color));
    place(m, s, y);
    if (homesteads.has(s.id)) m.layers.set(31); // the house on it is drawn by its module (mods/homes.js)
    if (displays.has(s.id) || presentation?.pieces?.[s.id] || s.fn === 'roof' || s.fn === 'wall') bound.set(s, m);
    if (fades) roomParts.set(s.id, m);
    if(stream) { parts.set(s,m); if(assetIds.has(s.prop))m.visible=false; }
  }
  function dropPart(s,m) {
    m.removeFromParent();
    m.geometry.dispose();
    if (roomParts.get(s.id)===m) {
      m.material.dispose();
      roomParts.set(s.id,true);
    }
    if(s.prop) {
      const group=propMeshes.get(s.prop);
      group.splice(group.indexOf(m),1);
      if(!group.length)propMeshes.delete(s.prop);
    }
    bound.delete(s);
    parts.delete(s);
  }
  let lastArea;
  function showParts(eye,reach) {
    const moved=lastArea && land===lastArea.land
      ? Math.hypot(eye.x-lastArea.x,eye.z-lastArea.z) : Infinity;
    if(moved<3 && Math.abs(reach-lastArea.reach)<2)return;
    lastArea={x:eye.x,z:eye.z,reach,land};
    // Keep a wider exit margin on foot. After fast travel the destination
    // gets the same working set as a fresh visit, with no trailing district.
    const enter=reach+7, exit=moved>reach ? enter : reach+18;
    land?.houses?.(eye,enter,exit);
    land?.districts?.(eye,enter,exit);
    const dressed=land?.propIds || land?.treeIds;
    for(const {s,r} of localParts) {
      const m=parts.get(s);
      // The margin keeps silhouettes in full fog when crossing a sector
      // in either direction. Colliders and walkable ground stay authoritative.
      const range=r+(m ? exit : enter);
      const near=(s.at[0]-eye.x)**2+(s.at[2]-eye.z)**2<=range*range &&
        !land?.replacements?.has(s) && !dressed?.has(s.prop);
      if(near && !m)addPart(s);
      if(!near && m)dropPart(s,m);
    }
  }
  for (const s of level.solids) {
    if (s.shape === 'mesh') {
      const geo = terrainGeometry(s, theme);
      const original = gridMaterial('#ffffff', true);
      const mesh = trails && geo.index.count > 24000
        ? districtGround(geo, original) : new THREE.Mesh(geo, original);
      scene.add(mesh);
      grounds.push({ s, geo, mesh, original, base: null });
      continue;
    }
    if(stream) {
      const r=s.half ? Math.hypot(s.half[0],s.half[2]) : s.r || Math.hypot(...(s.size||[1]));
      localParts.push({s,r});
    } else addPart(s);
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
  function buildTags() {
    if (debugTags.children.length) return;
    const TAG_NAMES = { hide: '能藏', cover: '掩体', hook: '能钩', high: '高处', act: '能互动', light: '灯', loud: '会响', ambient: '活物' };
    const sockGeo = new THREE.SphereGeometry(0.12, 8, 6); const sockMat = new THREE.MeshBasicMaterial({ color: '#2f7fd6', depthTest: false });
    for (const pr of level.props || []) {
      const t = labelSprite(`${pr.name}${pr.tags.length ? ` · ${pr.tags.map((x) => TAG_NAMES[x] || x).join(' ')}` : ''}`);
      t.scale.multiplyScalar(0.7); t.position.set(pr.at[0], pr.at[1] + pr.size[1] + 0.5, pr.at[2]); debugTags.add(t);
      for (const at of Object.values(pr.sockets)) { const d = new THREE.Mesh(sockGeo, sockMat); d.renderOrder = 23; d.position.set(...at); debugTags.add(d); }
    }
  }
  // the asset slot (props.js): a model from the asset list stands in for a prop's parts; colliders stay
  const models = new THREE.Group(); scene.add(models);
  const loaded = new Map(); // url -> Promise<{ scene, bounds }>
  let assetsOn = false;
  const loadModel = (url) => {
    if (!loaded.has(url)) {
      loaded.set(url, import('three/addons/loaders/GLTFLoader.js').then(async ({ GLTFLoader }) => {
        const loader = new GLTFLoader(), bytes = await packedModels.get(url);
        packedModels.delete(url);
        const g = bytes ? await loader.parseAsync(bytes.buffer, url.slice(0,url.lastIndexOf('/')+1)) : await loader.loadAsync(url);
        const b = new THREE.Box3().setFromObject(g.scene);
        return { scene: g.scene, bounds: { min: b.min.toArray(), max: b.max.toArray() } };
      }).catch(error => { loaded.delete(url); throw error; }));
    }
    return loaded.get(url);
  };
  // a room's roof (and a two-floor house's upper floor while the hero is below it) fades away inside it
  const roomFade = new Map(); // room id -> 0 (there) .. 1 (gone)
  const setAlpha = (id, a) => {
    land?.fade?.(id, a);
    const m = roomParts.get(id); if (!m || typeof m === 'boolean') return;
    m.material.uniforms.alpha.value = a;
    m.visible = a > 0.02 && !land?.hiddenRoofs?.has(id);
    m.material.depthWrite = a > 0.98;
  };
  const movers = level.movers.map((mv) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(mv.half[0] * 2, mv.half[1] * 2, mv.half[2] * 2), mat(mv.color || TAG_COLORS.mover));
    scene.add(m); return { mv, m };
  });
  // water: a unit box scaled to the volume each frame (a tide moves the surface: mods/tide.js)
  const waters = level.waters.map((w) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: night ? '#16304d' : '#3d86c6', transparent: true, opacity: night ? 0.6 : 0.35, depthWrite: false, side: THREE.DoubleSide }));
    scene.add(m); return { w, m, original: m.material };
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
  const debris=stream && fragments(scene);
  const updateMods = addModMeshes(scene, mods, mat, { lib, trails, debris, ground:level.groundAt, states: bodies.man.states, styled: () => SKY.styled.value, kit: () => land?.kit, folk: level.folk });
  let clock = 0;
  const worldText = new THREE.Group(); scene.add(worldText);
  const labels = new THREE.Group(), postNames=[]; worldText.add(labels);
  for (const l of level.labels) {
    const s = l.resident ? residentLabel(l.text) : labelSprite(l.text);
    if (l.post) {
      s.userData.post = l.post;
      if(level.line?.camp && level.line.free)postNames.push(s);
    }
    if (stream && l.resident) s.userData.resident=l.resident;
    s.position.set(...l.at);
    if (FOLK[l.attire]) s.position.y += nameAt(l.attire) - 2.25; // over that person's own head
    labels.add(s);
  }

  const hero = createFigure(lib, { weapon: combat ? 'blade' : null, states: bodies.man.states }); scene.add(hero.root);
  if (level.folk) embody(hero, 'hero'); // its whitebox, cut like the others'; what it wears is as it was
  // what the hero wears shows on the body (SC.8, looks.js): worn() says what is on now, each frame
  const dress = combat && worn ? dressFigure(hero.rig) : null;
  let portrait = null, preview = null, weaponStage = null;
  const fortIcons = new WeakMap();
  // A thumbnail uses the same shader for all towers. Releasing the last
  // material after every card would drop and immediately relink its program.
  const iconMaterial = new THREE.MeshLambertMaterial({vertexColors:true});
  function fortIcon(parts, drawing, deferred = false) {
    const existing = fortIcons.get(parts);
    if (existing && existing.drawing === drawing) return existing;
    const canvas = document.createElement('canvas');
    const icon = {canvas,drawing};
    const def=stream && drawing && level.line?.builds?.find(b=>b.parts===parts);
    const fort=def && {ranged:!!def.shoots && !def.shoots.lob,pierced:!!def.shoots?.pierce,hire:!!def.contract,
      lit:!!def.fire,frost:!!def.slows,deck:def.deck};
    const m = watchTower(parts,iconMaterial,fort);
    try {
      preview ??= modelPreview(renderer, low);
      const done = preview(canvas,{m,fort:true},{icon:true,t:0,pulse:0,yaw:.58,drawing,deferred});
      if (done) icon.pending = done.then(() => { icon.pending = null; }, () => {
        if (fortIcons.get(parts) === icon) fortIcons.delete(parts);
        icon.failed = true;
      });
      fortIcons.set(parts,icon);
    } finally {
      m.root.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
      for (const mat of m.mats) if (mat !== iconMaterial) mat.dispose();
    }
    return icon;
  }
  // Read the visible page asynchronously while scenery and navigation
  // are prepared. Build-only thumbnails never own a live model.
  if (stream && initialDrawing !== 'original') {
    for (const b of level.line?.builds?.slice(0,8) || []) if (b.parts?.length) fortIcon(b.parts,initialDrawing,true);
  }
  // the foes: a mannequin, a shadow and a health bar each
  // Keep personal colour on the individual, never on the species, shared
  // wardrobe or combat material. The portrait shares these live materials.
  function dyeCoat(v) {
    if (v.dye === v.f.dye || !v.m.made) return;
    v.dye = v.f.dye;
    v.pigments ??= v.m.rig.mats.map(m => m.color.clone());
    const ink = v.dye && new THREE.Color(v.dye);
    v.m.rig.mats.forEach((m, i) => {
      const base = v.pigments[i];
      m.color.copy(base);
      if (ink && Math.max(base.r,base.g,base.b) - Math.min(base.r,base.g,base.b) > .075)
        m.color.lerp(ink,.78);
    });
  }
  const crowdRoots = [];
  const nearLens=new THREE.Vector3(), heroCentre=new THREE.Vector3();
  // Combat keeps identities and progress for the whole run. A sleeping wave
  // needs no skeleton, equipment, shadow, health bar or portrait in the scene.
  const roster = [...(combat?.foes || []), ...(combat?.allies || [])];
  const actors = new Map(), foes = [];
  const defender=level.modes?.battle && combat ? createHealthBar(combat.hero,0,88) : null;
  if(defender)scene.add(defender.mesh);
  const fitRaider=stream && raiders();
  function makeActor(f) {
    const own = level.foeKinds?.[f.type]; // a level's own kind looks like its base unless it says
    const look = { ...(FOE_LOOK[own?.base || f.type] || {}), ...(own?.look || {}) };
    // the body list (bodies.js) says what shape it is: a man with clips, or four legs drawn by code
    const body = bodyOf(f.def, bodies);
    // or one the game made of parts (made.js, SG.1)
    const dressed=stream && body.frame==='made' && dressedBody(body);
    const m = body.frame === 'quad' ? createQuad(body, { color: look.color, scale: f.def.scale || 1 })
      : body.frame === 'soldier' ? createSoldier(lib, body.soldier, { color: look.color, scale: f.def.scale || 1, height: body.collider.height, states: bodies.man.states, dress: armour })
      : body.frame === 'made' ? createMade(dressed ? {...body,parts:[]} : body, { color: look.color, scale: f.def.scale || 1, batch:!!f.lane && !f.pet })
        : createFigure(lib, { color: look.color, scale: f.def.scale || 1, weapon: look.weapon, shield: !!look.shield, states: body.states });
    if (own?.uniform && !body.frame.match(/quad|soldier|made/)) suit(m.rig, own.uniform);
    scene.add(m.root);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry((body.frame === 'quad' ? body.size.length * 0.5 : body.frame === 'made' || body.frame === 'soldier' ? body.collider.radius : 0.32) * (f.def.scale || 1), 20), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.25, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; scene.add(shadow);
    const bar = createHealthBar(f, (body.hover || 0) * (f.def.scale || 1), trails ? 88 : Infinity, !!level.turns); scene.add(bar.mesh);
    const ward = f.def.rage?.arrowWard ? arrowWard(scene, f.ch.T.height) : null;
    if (watchActors) m.root.visible=bar.mesh.visible=shadow.visible=false;
    const actor={ f, m, shadow, bar, body, ward, hitT: 0 };
    if(dressed)actor.costume=dressBody(actor);
    else if(!m.soldier) {
      if(fitRaider)actor.armour=fitRaider(actor);
      actor.gear=squadGear(actor);
    }
    foes.push(actor);
    actors.set(f,actor);
    return actor;
  }
  if (!watchActors) roster.forEach(makeActor);
  else {
    // The shapes of each kind that will come, cut while nothing else is to be done, not in the frame the first is seen.
    const kinds=[...new Map(roster.map(f=>[bodyOf(f.def,bodies).soldier,f])).entries()].filter(([id])=>id);
    const later=window.requestIdleCallback ? fn=>window.requestIdleCallback(fn,{timeout:4000}) : fn=>setTimeout(fn,300);
    const cut=()=>{
      const [id]=kinds.shift() || [];
      if(!id)return;
      createSoldier(lib,id,{dress:armour});
      later(cut);
    };
    later(cut);
  }
  const lockMark = new THREE.Mesh(new THREE.OctahedronGeometry(0.13), new THREE.MeshBasicMaterial({ color: '#e8402f', depthTest: false }));
  lockMark.renderOrder = 22; lockMark.visible = false; scene.add(lockMark);
  // The first lettering of a visit loads the font, some ten milliseconds: pay it here and not when a companion comes near.
  if (stream) labelSprite('备', { detail: '名' });
  const stones = createStones(scene, level.terrains?.length ? level.groundAt : null);
  const paintArrows = arrowView(scene,level.terrains?.length ? level.groundAt : null);
  let heroHitT = 0;
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.32, 24), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.3, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; scene.add(blob);

  // collider outlines from Rapier (toggle)
  const lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.8 }));
  lines.visible = false; lines.renderOrder = 10; scene.add(lines);

  // How large the picture is on the page. Asking the page makes it lay everything out again if a word on it has changed
  // since, and the numbers that jump off the hurt ask one by one: a dozen layouts in one frame. Ask again only when told.
  let box = null;
  const told = typeof ResizeObserver === 'function' && canvas instanceof Element ? new ResizeObserver(() => { box = null; }) : null;
  told?.observe(canvas);
  const frameBox = () => {
    if (box && told) return box;
    const r = canvas.getBoundingClientRect?.() || { left: 0, top: 0, width: canvas.clientWidth, height: canvas.clientHeight };
    return box = { left: r.left, top: r.top, width: r.width, height: r.height, w: canvas.clientWidth, h: canvas.clientHeight };
  };
  function resize() {
    const { w, h } = frameBox();
    // zooming the page or moving it to another screen changes how fine the screen is
    if (density() !== renderer.getPixelRatio()) renderer.setPixelRatio(density());
    if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    }
  }

  // Decorations are built lazily, at most once per declared style. This view owns the overrides.
  const dressHero = traveller(hero.rig);
  const clothes = dressUp(hero.rig);
  const stands = level.rack && clothesStands(scene, level, () => createFigure(lib, { weapon: null, states: bodies.man.states }));
  let wearing = tidyOutfit(null); // the hero's clothes (outfits.js), whatever the drawing
  // a coat of its own takes the place of the vest that stands for the body slot
  const seen = (looks, on = wearing) => (looks?.body && on.body !== 'own' ? { ...looks, body: undefined } : looks);
  let fitGear;
  const blade = dress && pixelWeapon(hero.rig);
  const actorArt = pixelActors(foes);
  const wardrobe = actorWardrobe(foes);
  const packs = new Map();
  const seasons = new Map(), sketches = new Map();
  // One hero in every theme and drawing. Those choose the paint, never the person.
  const person = { state: 'none', parts: null };
  let again = null; // draws the last picture once more
  let technique = 'original', display, voice, lighting = false, light = null;
  const worked = gpuClock(renderer.getContext()), card = cardOf(renderer.getContext());
  // A theme's own trees are eased into the solid crown once. Packed drawings arrive already fitted (drawing-pack.mjs).
  const fitted = new WeakMap();
  function planted(base) {
    if (!fitted.has(base)) {
      const kit = { ...base };
      if (kit.broadleaf) { kit.broadleaf = new THREE.Mesh(hug(baked(kit.broadleaf)), kit.broadleaf.material); kit.broadleaf.updateMatrixWorld(); }
      fitted.set(base, kit);
    }
    return fitted.get(base);
  }
  // A pending or failed optional drawing keeps the playable base kit. A shore keeps its palms and a moonlit wood its
  // firs in every drawing: that is the place, not the way it is drawn.
  function combine(base, edition) {
    const record = sketches.get(technique);
    if (!base) return base;
    const kit = planted(base);
    if (!record?.parts) return kit;
    if (!record.kits.has(base)) record.kits.set(base, { ...kit, ...record.parts, ...(edition ? { broadleaf: kit.broadleaf, broadleaf_far: null, maple: kit.maple } : {}), drawing: technique });
    return record.kits.get(base);
  }
  const original = { tint: SKY.tint.value.clone(), near: SKY.fogNear.value, far: SKY.fogFar.value, sun: sun.color.clone() };
  let art = appearance('plain'), land = null, team = null;
  function styleActors(kit, next) {
    actorArt.restore();
    wardrobe.set(kit?.drawing, next.pin);
    team?.set(next.companion);
    if (kit?.drawing === 'retro') {
      // Stepped skins replace each source geometry. Restore the authored
      // pieces before the skin takes ownership and don't LOD over it.
      for(const {m} of foes) if(m.made) m.detail(0,true);
      actorArt.apply();
    }
  }
  function addActor(f) {
    const v=makeActor(f);
    wardrobe.add(v);
    team?.add(v);
    display?.add(v);
    return v;
  }
  function showActors(eye, range, arrival, staging) {
    const count=foes.length;
    let fresh=0; // a soldier takes a while to make: a column of them appears one a frame, far off
    for(const f of roster) {
      const p=f.ch.feet, cached=actors.get(f);
      const limit=range+(cached && !cached.away ? 8 : 0);
      const near=staging?.has(f) || !f.dormant && !f.gone && (f===arrival || f===combat.lock ||
        (eye.x-p[0])**2+(eye.z-p[2])**2 < limit*limit);
      const v=cached || (near && (f===arrival || staging?.has(f) || !bodyOf(f.def,bodies).soldier || !fresh++) && addActor(f));
      if(!v || v.away===!near)continue;
      // Keep a single rig for a returning individual and its portrait. Don't
      // visit all of its bones during scene.updateMatrixWorld while away.
      v.away=!near;
      if(!near)scene.remove(v.m.root,v.shadow);
      else if(!v.m.root.parent)scene.add(v.m.root,v.shadow);
    }
    if(count!==foes.length)styleActors(land?.kit,art);
  }
  const v3 = new THREE.Vector3(), sightOrigin = new THREE.Vector3();
  let closeUp = null;
  // Once per welcome, while the field is paused: what is really drawn between
  // the lens and the newcomer. Bodies move aside on their own; glass, rings
  // and water do not hide anyone. Only what stands near can hide the newcomer,
  // and a slow phone settles for the best angle found in time.
  const PORTRAIT_MS = 24;
  function framePortrait(f, from, phys, ch) {
    const until = performance.now() + PORTRAIT_MS;
    const { height } = f.ch.T, [x, y, z] = f.ch.feet;
    const reach = Math.max(2.55, height * 2.65);
    const round = new THREE.Sphere(new THREE.Vector3(x, y + height * .67, z), reach + 1), sphere = new THREE.Sphere();
    const near = o => {
      const own = o.isInstancedMesh || o.isBatchedMesh || o.isSkinnedMesh ? o : o.geometry;
      if (!own.boundingSphere) own.computeBoundingSphere();
      if (!own.boundingSphere || own.boundingSphere.radius < 0) return false;
      return round.intersectsSphere(sphere.copy(own.boundingSphere).applyMatrix4(o.matrixWorld));
    };
    const target = [x, y + height * .67, z];
    const bodies = new Set([hero.root, labels, land?.sky, ...foes.map(v => v.m.root)]);
    const drawn = [], ray = new THREE.Raycaster(), at = new THREE.Vector3(), eye = new THREE.Vector3();
    const gather = o => {
      if (!o.visible || bodies.has(o)) return;
      if (o.isMesh && o.geometry?.attributes.position && ![o.material].flat().some(m => !m || m.transparent || m.visible === false) && near(o)) drawn.push(o);
      for (const c of o.children) gather(c);
    };
    gather(scene);
    ray.camera = camera;
    const points = [[.25, 0], [.55, -.3], [.55, .3], [.9, 0]];
    const seen = from => {
      if (phys.waterAt(from) != null) return 0;
      eye.fromArray(from);
      const d = Math.hypot(x - from[0], z - from[2]) || 1, a = (z - from[2]) / d, b = (from[0] - x) / d;
      let n = 0;
      for (const [up, side] of points) {
        at.set(x + a * side, y + height * up, z + b * side).sub(eye);
        ray.far = at.length() - .45; ray.near = .02;
        ray.set(eye, at.normalize());
        if (!drawn.some(m => ray.intersectObject(m, false).length)) n++;
      }
      return n / points.length;
    };
    const best = portraitEye({ target, toward: Math.atan2(from[0] - x, from[2] - z),
      reach, seen, late: () => performance.now() > until,
      sweep: (p, dir, max) => phys.sweepBall(p, dir, max, .18, ch.collider) });
    return best ? { target, eye: best.eye, yaw: best.yaw } : {};
  }
  return {
    camera, scene, labels, lines,
    // A new watch changes the simulation. The landscape, WebGL programs,
    // selected drawing, rigs and town stay in the same renderer. Reuse a
    // rig only for the same body, side and role. Never retain an old body.
    // stays: the hero is where he was and goes on with what he does (dawn.js).
    rebind(next, stays = false) {
      const arrival=trails?.reunion && !scenery.some(p=>p.id===trails.reunion) &&
        next.level.solids.find(s=>s.id===trails.reunion);
      if(arrival) {
        scenery.push(arrival);
        localParts.push({s:arrival,r:Math.hypot(...arrival.half)});
      }
      for(const entry of seasons.values()) entry.camp?.dawn?.(next.level,arrival);
      lastArea=null;
      level=next.level; combat=next.cb; mods=next.mods; mechs=next.mx;
      watch=mods.find(m=>m.id==='waves');
      updateMods?.rebind(mods);
      team?.rebind(mods);
      roster.splice(0,roster.length,...combat.foes,...combat.allies);
      actors.clear();
      const role=f=>[f.type,f.side,!!f.pet,!!f.lane].join('/');
      const pool=new Map();
      for(const f of roster) {
        const key=role(f);
        if(!pool.has(key))pool.set(key,[]);
        pool.get(key).push(f);
      }
      for(const v of foes) {
        const f=pool.get(role(v.f))?.shift();
        v.hitT=0; v.away=true;
        // Nothing eases while a line-up is open: a pose left over stays.
        v.m.reset?.();v.motion=undefined;
        v.m.root.visible=v.bar.mesh.visible=v.shadow.visible=false;
        scene.remove(v.m.root,v.shadow);
        v.ward?.(v.m.root,false,0,true);
        if(f) actors.set(f,v);
        const {type,side,pet,lane}=v.f;
        v.f=f || {type,side,pet:!!pet,lane:!!lane,gone:true};
        v.bar.bind(v.f);
      }
      defender?.bind(combat.hero);
      if(!stays)hero.reset?.();
      heroHitT=0;
    },
    residency() {
      return { roster:roster.length, bodies:roster.filter(f=>f.ch.hasBody).length, created:foes.map(v=>v.f.id),
        active:foes.filter(v=>v.m.root.visible).map(v=>v.f.id),
        scenery:parts.size, total:localParts.length, roofs:land?.roofCount?.() || 0,
        zones:land?.zoneCount?.(), people:updateMods?.people() || [], labels:debugTags.children.length };
    },
    // The displayed body can be between physics ticks or enlarged by a module.
    // Use this only for visual contact, never for deciding whether a blow lands.
    impactBody(id) {
      const v = foes.find(({ f }) => f.id === id);
      if (!v || v.away) return null;
      const { position, scale } = v.m.root, { radius, height } = v.f.ch.T;
      return { feet: position.toArray(), radius: radius * scale.x, height: height * scale.y };
    },
    get drawing() {
      const finish=hero.rig.inHand?.children.find(c=>c.visible);
      const skin=finish?.userData.finish || (finish?.name==='pixelBlade' ? land?.kit?.drawing : null);
      return { ...display?.sample, low, weaponArt: skin, adorned: wardrobe.count, steppedParts: actorArt.count, id: technique, active: land?.kit?.drawing || 'original',
        state: !art.world ? 'off' : technique === 'original' || land?.kit?.drawing === technique ? 'ready' :
          sketches.get(technique)?.failed || packs.get(art.world)?.state === 'fallback' || !art.world.pack ? 'fallback' : 'loading' };
    },
    setDrawing(id) {
      technique = drawingOf(id).id;
      if (sketches.get(technique)?.failed) sketches.delete(technique);
      if (art.world) this.setPresentation(art.id, art.pin, voice);
      return technique;
    },
    // Light, air and focus over whichever drawing is on. Off gives every material back.
    get light() { return light; },
    get lit() { return lighting; },
    /** How hard the card works on a picture (ms, null where the browser does not tell) and which card it is. */
    get load() { return { gpu: worked.ms, card }; },
    /** The last picture, to be drawn again without some of its things (checkup.js). The game must stand still until undo(). */
    trial() {
      if (!again) throw new Error('还没画过一张');
      const gl = renderer.getContext(), out = leaveOut(renderer, () => ({ scene, sky: land?.sky, people: new Set([hero.root, ...foes.map(v => v.m.root)]) })), dot = new Uint8Array(4), ratio = renderer.getPixelRatio(), still = again;
      return { draw(kinds) { out.set(kinds); still(0, null); }, wait() { renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot); },
        small(on) { renderer.setPixelRatio(on ? ratio / 2 : ratio); }, undo() { out.undo(); renderer.setPixelRatio(ratio); still(0, null); },
        about: { size: [canvas.width, canvas.height], dots: Math.round(ratio * 100) / 100, step: light?.step || 0, lit: lighting, card } };
    },
    setLight(on) {
      lighting = !!on;
      if (!lighting && light) { light.release(); light = null; if (!land?.kit?.drawing) { display?.release(); display = null; } if (art.world) this.setPresentation(art.id, art.pin, voice); }
      return lighting;
    },
    get awaitingLook() { return !!art.world?.pack && !land; },
    get flowers() { return land?.field?.state; },
    setFlowers(id) {
      flowers = id;
      return land?.field?.select(id);
    },
    get presentation() { return { id: art.id, pin: art.pin, actors: team?.read() || [],
      ...(art.world?.pack ? { pack: land?.kit ? 'ready' : packs.get(art.world)?.state } : {}) }; },
    setPresentation(style, keep, play = () => {}) {
      voice = play;
      const next = appearance(style, keep);
      const s = next.world;
      if (s?.pack && !packs.has(s)) {
        // Don't stall play or apply a late download after a creator switches away.
        const record = { state: 'loading' };
        packs.set(s, record);
        loadModel(published(s.pack)).then(({ scene }) => {
          record.kit = partsOf(scene);
          if (!Object.keys(record.kit).length) throw Error('空素材包');
          if (art.world === s) this.setPresentation(art.id, art.pin, play);
        }).catch(error => {
          record.state = 'fallback'; record.kit = null;
          console.warn('素材包不可用，保留轻量造型', error);
          if (art.world === s) this.setPresentation(art.id, art.pin, voice);
        });
      }
      if (s?.pack && person.state === 'none') {
        person.state = 'loading';
        const settle = state => { person.state = state; if (art.world) this.setPresentation(art.id, art.pin, voice); };
        loadModel(published(HERO)).then(({ scene }) => {
          const parts = partsOf(scene);
          if (!parts.Head || !parts.spine_03) throw Error('主角造型不完整');
          person.parts = parts; settle('ready');
        }).catch(error => { console.warn('主角造型不可用，暂用素材包里的人物', error); settle('failed'); });
      }
      const id = technique;
      if (s?.pack && id !== 'original' && !sketches.has(id)) {
        const record = { kits: new WeakMap() };
        sketches.set(id, record);
        loadModel(published('assets/drawing-' + id + '.glb')).then(({ scene }) => {
          const parts = partsOf(scene);
          if (!parts.broadleaf || !parts.maple || !parts.Head || !parts.spine_03)
            throw Error('画风缺少必要造型');
          record.parts = parts;
          if (art.world && technique === id) this.setPresentation(art.id, art.pin, voice);
        }).catch(error => {
          record.failed = true; record.parts = null;
          console.warn('画风加载失败，保留原主题造型', error);
          if (art.world && technique === id) this.setPresentation(art.id, art.pin, voice);
        });
      }
      // On first entry the whitebox already renders. Avoid building a temporary
      // landscape and shader set for each intermediate download. A failed pack
      // still selects the light fallback, and a late response respects the current choice.
      const pack = packs.get(s), sketch = sketches.get(id);
      if (!land && pack && pack.state !== 'fallback' &&
          (!pack.kit || person.state === 'loading' || (sketch && !sketch.parts && !sketch.failed))) {
        art = next;
        return art;
      }
      const kit = combine(pack?.kit, s?.edition);
      const key = kit || s;
      if (s && !seasons.has(key)) {
        const stage={...level,solids:scenery};
        const entry = landscape(stage, s, presentation?.pieces, kit);
        entry.stream=stream;
        if(stream && kit)entry.signals=trails.signals;
        if(trails?.snowTrees)entry.snowTrees=new Set(trails.snowTrees);
        if (kit) {
          valley(entry, kit, stage, presentation?.pieces, grounds, sun, low, s.edition);
          if (trails) entry.camp=campArt(entry, stage, trails);
          if (Array.isArray(presentation?.stalls)) entry.market = marketArt(entry, stage, kit, presentation, { shop:id=>mods.find(m=>m.id==='people')?.shop(id) });
          if (entry.flowerBeds?.length) entry.field = flowerField(entry, low, path => loadModel(published(path)));
          entry.hiddenRoofs = new Set([...entry.replacements].filter(o => o.fn === 'roof').map(o => o.id));
          for (const slot of Object.keys(SLOTS)) {
            if (!Array.isArray(presentation?.models) || !presentation.models.includes(slot)) continue;
            replaceSlot(entry, slot, path => loadModel(published(path)))
              .catch(error => console.warn('保留套装原件', slot, error));
          }
        }
        entry.colors = grounds.map(({ geo, s: solid }) => terrainColors(geo, solid, { colors: {
          grass: s.grass, sand: s.grass, low: s.water, path: s.path, stone: s.stone, rock: s.stone,
        } }));
        seasons.set(key, entry);
      }
      if (assetsOn) this.setAssets(false);
      if (land) {
        scene.remove(land.root);
        for (const solid of land.replacements) if(bound.has(solid)) bound.get(solid).visible = true;
        for (const id of land.propIds || land.treeIds) for (const m of propMeshes.get(id) || []) m.visible = true;
      }
      const prior = land;
      land = seasons.get(key) || null;
      if (land !== prior && land?.field) land.field.select(flowers);
      renderer.shadowMap.enabled = sun.castShadow = !!land?.shadows;
      if (!sun.castShadow) { sun.position.set(0.45, 0.8, 0.35); sun.target.position.set(0, 0, 0); }
      const lunar = !night && !storm && s?.edition === 'lunar';
      ambient.color.copy(ambientHome);
      if (lunar) ambient.color.set('#bbb5fa');
      sun.intensity = land?.grounds ? (lunar ? 1.87 : 2.7) : originalSun;
      if (land) {
        scene.add(land.root);
        for (const solid of land.replacements) if(bound.has(solid)) bound.get(solid).visible = false;
        for (const id of land.propIds || land.treeIds) for (const m of propMeshes.get(id) || []) m.visible = false;
      }
      for (const r of level.rooms || []) for (const id of r.roof) setAlpha(id, 1 - (roomFade.get(r.id) || 0));
      for (const { m, original, w } of waters) {
        m.material = !night && !storm && land ? (!w.tide && land.lagoon || land.lake) : original;
      }
      grounds.forEach((ground, i) => {
        const { geo } = ground;
        const material = land?.grounds?.[i] || ground.original;
        if (ground.mesh.isGroup) for (const tile of ground.mesh.children) tile.material = material;
        else ground.mesh.material = material;
        ground.base ??= geo.attributes.vcolor.array.slice();
        geo.attributes.vcolor.array.set(land ? land.colors[i] : ground.base);
        geo.attributes.vcolor.needsUpdate = true;
      });
      SKY.styled.value = !!s;
      SKY.tint.value.copy(original.tint); SKY.fogColor.value.copy(baseFog); sun.color.copy(original.sun);
      SKY.fogNear.value = original.near; SKY.fogFar.value = original.far; scene.fog = null;
      if (s && !night && !storm) {
        const winter = kit && !s.edition && level.theme?.weather === 'snow';
        const light = winter ? '#ffe6ce' : s.light, horizon = winter ? '#97aacb' : s.horizon;
        SKY.tint.value.set(light); sun.color.set(light);
        SKY.fogColor.value.set(horizon);
        SKY.fogNear.value = 12; SKY.fogFar.value = 67;
        scene.fog = new THREE.Fog(horizon, 14, 67);
      }
      if (flakes) flakes.pts.material = s?.edition ? flakes.soft : flakes.original;
      const equipped = clothes.wear(kit, person.parts, wearing);
      fitGear = equipped || undefined;
      stands?.paint(kit, person.parts);
      dressHero(equipped ? null : s);
      team ??= companions(foes, mods, worldText, labelSprite, play);
      styleActors(kit, next);
      // A selection may have rendered while its models were still loading.
      if (land !== prior) {
        document.body.dataset.drawn = kit?.drawing || 'original';
        const sheet = document.querySelector('.panel:not([hidden]) .pack-portrait');
        if (sheet && portrait) sheet.refit ? sheet.refit() : portrait(sheet, seen(worn()), kit, person.parts, false, false, 0, wearing);
      }
      if (!kit?.drawing && !lighting && display) { display.release(); display = null; }
      art = next;
      return art;
    },
    /** The hero's clothes: { head, body, legs }, each a set of outfits.js. Looks only. Gives what is on. */
    outfit(choice) {
      if (choice) {
        const next = tidyOutfit(choice);
        if (outfitKey(next) !== outfitKey(wearing)) { wearing = next; fitGear = clothes.wear(land?.kit, person.parts, wearing) || undefined; }
      }
      return { ...wearing, shown: clothes.worn };
    },
    /** What the hero shows worn now ({ slot: look id }), or null without gear (SC.8). */
    shownGear: () => dress?.shown() ?? null,
    preview(canvas, id, pose) {
      preview ??= modelPreview(renderer, low);
      if (pose.parts) {
        const drawing = land?.kit?.drawing;
        const icon = fortIcon(pose.parts,drawing);
        const paint = () => {
          const source = icon.failed ? fortIcon(pose.parts,drawing).canvas : icon.canvas;
          canvas.width = canvas.height = source.width;
          canvas.getContext('2d').drawImage(source,0,0);
        };
        if (icon.pending) icon.pending.then(paint);
        else paint();
        return;
      }
      const f = roster.find(v => v.id === id);
      let actor = actors.get(f);
      if (f && !actor) {
        actor=addActor(f);
        styleActors(land?.kit,art);
      }
      if (actor) dyeCoat(actor);
      preview(canvas, actor, { ...pose, drawing: land?.kit?.drawing });
    },
    /** One piece of gear by itself, in small pixels (weapon-stage.js): look from looks.js, tier its grade. */
    piece: (out, look, how) => { weaponStage ??= createWeaponStage(renderer, hero.rig.rest); return weaponStage(out, look, land?.kit, how); },
    fit: dress ? (out, looks, back, weapon, outfit = null) => {
      portrait ??= makePortrait(renderer, lib, bodies.man.states);
      out.refit = () => { const on = outfit || wearing; portrait(out, seen(looks, on), land?.kit, person.parts, back, weapon, 0, on); };
      out.refit();
    } : null,
    portrait: dress ? (out, { looks, yaw = 0, armed = false, t = 0, outfit = null } = {}) => {
      portrait ??= makePortrait(renderer, lib, bodies.man.states);
      out.refit = () => { const on = outfit || wearing; portrait(out, seen(looks || worn(), on), land?.kit, person.parts, yaw, armed, t, on); };
      out.refit();
    } : null,
    captionTop(id) {
      const badge = team?.caption(id);
      if (!badge) return null;
      const top = v3.copy(badge.position).applyMatrix4(camera.matrixWorldInverse);
      top.y += badge.scale.y * .53;
      return top.applyMatrix4(camera.matrixWorld).toArray();
    },
    onField(p) {
      // Exclude the lower toolbar. No DOM measurement per approaching foe.
      v3.set(p[0],p[1],p[2]).project(camera);
      return Math.abs(v3.z)<=1 && Math.abs(v3.x)<.98 && v3.y<.96 && v3.y>-.76;
    },
    /** Where a point in the world is on the screen (css px), or null: behind the camera or off it (the F chip, SQ.1). */
    project(p, outside = false) {
      v3.set(p[0], p[1], p[2]).project(camera);
      if (v3.z > 1 || v3.z < -1 || (!outside && (Math.abs(v3.x) > 1.1 || Math.abs(v3.y) > 1.1))) return null;
      const r = frameBox();
      return [r.left + (v3.x + 1) / 2 * r.width, r.top + (1 - v3.y) / 2 * r.height];
    },
    /** The line through a point on the screen (css px), from the camera: { from, dir } (pointing from above, modes.js). */
    ray(x, y) {
      const r = frameBox();
      v3.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1, 0.5).unproject(camera);
      const o = camera.position; const d = [v3.x - o.x, v3.y - o.y, v3.z - o.z]; const l = Math.hypot(...d) || 1;
      return { from: [o.x, o.y, o.z], dir: d.map((v) => v / l) };
    },
    /** The whitebox's debug look: names, what each thing is for, sockets (B). */
    setWhitebox(on) { if(on)buildTags(); debugTags.visible = on; return on; },
    /** Where a thing would go, pointed at from above (modes.js, place.js): a ring on the ground, green when it can
     * go there, red when not (the reason is the word beside it); null: none. p: { at, ok, r? } */
    setPick(p) {
      if(pickReach)pickReach.visible=false;
      const illustrated=stream && SKY.styled.value;
      if(footprint)footprint.visible=false;
      if(perimeter)perimeter.visible=false;
      if(illustrated && p?.reach){
        (perimeter ||= rangeStamp(scene,level.groundAt)).fit(p.at,p.reach,p.ok?'aim':'blocked');
      }else if(p?.reach) {
        if(!pickReach){
          pickReach=new THREE.Mesh(new THREE.RingGeometry(.991,1,88).rotateX(-Math.PI/2),
            new THREE.MeshBasicMaterial({transparent:true,opacity:.85,depthWrite:false,depthTest:false,side:THREE.DoubleSide}));
          pickReach.renderOrder=15;scene.add(pickReach);
        }
        pickReach.visible=true;
        pickReach.position.fromArray(p.at);
        pickReach.scale.setScalar(p.reach);
        pickReach.material.color.set(p.ok?'#a7ffe1':'#ff9b80');
      }
      if (pickSpan) pickSpan.visible=false;
      if(p?.span) {
        if(pickRing) pickRing.visible=false;
        if(!pickSpan) {
          const shape=new THREE.Shape();
          shape.moveTo(-.5,-.5);shape.lineTo(-.5,.5);shape.lineTo(.5,.5);shape.lineTo(.5,-.5);
          shape.lineTo(.24,-.5);shape.lineTo(0,-1.5);shape.lineTo(-.24,-.5);shape.closePath();
          pickSpan=new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(-Math.PI/2),
            new THREE.MeshBasicMaterial({transparent:true,opacity:.8,depthWrite:false,depthTest:false,side:THREE.DoubleSide}));
          pickSpan.renderOrder=16;scene.add(pickSpan);
        }
        pickSpan.visible=true;pickSpan.position.fromArray(p.at);pickSpan.rotation.y=p.yaw;
        pickSpan.scale.set(p.span[0],1,p.span[1]);
        pickSpan.material.color.set(p.ok?'#7eefaf':'#ff5a4d');
        return;
      }
      if (!p) { if (pickRing) pickRing.visible = false; return; }
      if(illustrated) {
        if(pickRing)pickRing.visible=false;
        (footprint ||= rangeStamp(scene,level.groundAt)).fit(p.at,p.r || .9,p.ok?p.element || 'aim':'blocked');
        return;
      }
      if (!pickRing) { pickRing = new THREE.Mesh(new THREE.RingGeometry(0.78, 1, 40), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false, depthTest: false, side: THREE.DoubleSide })); pickRing.rotation.x = -Math.PI / 2; pickRing.renderOrder = 16; scene.add(pickRing); }
      pickRing.visible = true; pickRing.position.set(p.at[0], (p.at[1] ?? 0) + 0.07, p.at[2]); pickRing.scale.setScalar(p.r || 0.9);
      pickRing.material.color.set(p.ok ? (p.color || '#5fe08a') : '#ff5a4d');
    },
    get whitebox() { return debugTags.visible; },
    /**
     * Models from the asset list (manifest: { kind: { model, fit?, yaw? } }) in place of the props' parts, or
     * back to the parts. Resolves to how many props got a model. The colliders never change.
     */
    async setAssets(on, manifest) {
      assetsOn = on;
      models.clear(); assetIds.clear();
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
        models.add(g); assetIds.add(pr.id);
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
    render(ch, cam, dt, { staging, feet = ch.feet, soldier = null, attacking = false, fromAbove = false, roaming = false, phys = null, feetOf = null, events = null, roll = 0, flash = 0, room = null, roofTime = 0.35, performanceCues, arrival, sheet, site, trace, load = null } = {}) {
      resize();
      if (camera.view?.enabled) camera.clearViewOffset();
      clock += dt;
      updateWaves(clock);
      // Preserve the top-down picking projection. Only widen the field
      // camera, progressively compensating narrow portrait screens.
      const lens=level.line?.squad?.camera;
      const aspect=Math.max(0,Math.min(1,(1-camera.aspect)*2));
      const fov=!fromAbove && lens?.fov?lens.fov+((lens.portraitFov || lens.fov)-lens.fov)*aspect:62;
      if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
      camera.position.set(...cam.pos);
      const reach=67+(fromAbove ? Math.max(0,camera.position.y-feet[1]-6) : 0);
      if(watchActors) showActors(camera.position,staging?Math.min(reach+4,80):reach+4,arrival,staging);
      if(stream) showParts(camera.position,reach);
      // a name close to the camera keeps the size it has at 9 m, so it does not fill the screen (SU.23: a stage's watched foe)
      for (const l of labels.children) {
        // Ground rings still identify each site. Keep distant names off the
        // shoulder view and leave the overhead plan unobstructed in free mode.
        if(l.userData.resident){
          const d=Math.hypot(l.position.x-feet[0],l.position.z-feet[2]);
          l.visible=!fromAbove && watch?.hour!=='night' && d<16;
          if(!l.visible)continue;
        }
        if (l.userData.post && level.line?.free) {
          l.visible = !fromAbove && (!stream || watch?.hour!=='night') && Math.hypot(l.position.x - feet[0], l.position.z - feet[2]) <= 4;
          if (!l.visible) continue;
        }
        fitLabel(l, camera.position);
      }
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
      if (watchLight) {
        const { clock: calendar } = watch;
        const active = watchLight.step(watch.hour, land, dt, heavens(calendar?.phase, calendar?.day, level.waves?.watch?.skies));
        // Under a roof, from above and in a close-up it would only be in the way.
        if (watchLight.above.rain > .02 || shower) (shower ??= drizzle(scene, low))(fromAbove || room || arrival ? 0 : watchLight.above.rain, cam.pos, dt);
        if (litAtDusk !== active) { litAtDusk = active; feedLamps(feet); }
      }
      if ((night || litAtDusk) && (lampT -= dt) <= 0) {
        lampT = 0.5; feedLamps(feet);
        const l = lampsAll.reduce((b, x) => (!b || Math.hypot(x.at[0] - feet[0], x.at[2] - feet[2]) < Math.hypot(b.at[0] - feet[0], b.at[2] - feet[2]) ? x : b), null);
        if (l) glow.position.set(l.at[0], l.at[1], l.at[2]);
      }
      updateMechs?.(clock);
      updateWaters();
      movers.forEach(({ mv, m }, i) => {
        const p = phys?.movers[i]?.pos || mv.at;
        m.position.set(p[0], p[1] + mv.half[1], p[2]);
      });
      hero.root.position.set(feet[0], feet[1], feet[2]);
      hero.root.rotation.y = ch.yaw;
      // the legs are fitted to the ground under each foot
      const ground = phys ? (x, z, fromY) => { const h = phys.ray([x, fromY, z], [0, -1, 0], 2.5, ch.collider); return h ? { y: h.point[1], n: h.normal } : null; } : null;
      if (dress) {
        const looks = seen(worn());
        dress.wear(looks, land?.kit?.drawing, fitGear);
        blade(land?.kit?.pixelBlade, looks.weapon);
      }
      hero.update(ch.anim, dt, { pos: feet, yaw: ch.yaw, ground, phys });
      clothes.step(dt); stands?.step(dt, feet);
      hero.root.visible = !!soldier || !cam.tooClose;
      if (combat) {
        // colour cues: hurt red, stunned yellow, winding up orange
        const inbound = fromAbove ? [] : combat.incoming?.() || []; coming.clear(); for (const b of inbound) coming.set(b.id, b.now);
        const cue = (f, hitT) => {
          const a = f.act;
          if (hitT > 0) return ['#ff2a1a', hitT / 0.18 * 0.9];
          if (a?.kind === 'parried' || a?.kind === 'stagger') return ['#ffd21a', 0.35 + 0.2 * Math.sin(combat.time * 18)];
          if (coming.get(f.id)) return ['#fff2c0', 0.75]; // now: meet it, or roll through it (combat.js incoming)
          if (f.grit > 0) return ['#a63cff', 0.4 + 0.25 * Math.sin(combat.time * 14)]; // light blows no longer stop it (chains.js TURN.grit)
          if (f.side === 'foe' && a?.kind === 'swing' && a.t < a.spec.windup) return ['#ff7a00', 0.15 + 0.6 * (a.t / a.spec.windup)];
          if (f.side === 'foe' && a?.kind === 'shoot' && !a.fired) return ['#ff7a00', 0.1 + 0.5 * (a.t / a.spec.windup)];
          return ['#000000', 0];
        };
        for (const e of events || combat.events) {
          if(debris && (e.type==='down' || e.type==='wardBreak')){
            const v=foes.find(v=>v.f.id===e.to);
            if(v?.f.lane && !v.away && !v.f.obscured){
              const h=v.f.ch.T.height*.59+(v.body.hover || 0);
              debris.burst(v.f.ch.feet,h,e.type==='down'?'shell':'ward');
            }
          }
          if (e.type !== 'hit') continue;
          if (e.to === 'hero') heroHitT = 0.18;
          const v = foes.find((x) => x.f.id === e.to); if (v) v.hitT = 0.18;
        }
        heroHitT = Math.max(0, heroHitT - dt);
        hero.tint(...cue(combat.hero, heroHitT));
        const ground2 = phys ? (fch) => (x, z, fromY) => { const h = phys.ray([x, fromY, z], [0, -1, 0], 2.5, fch.collider); return h ? { y: h.point[1], n: h.normal } : null; } : () => null;
        for (const v of foes) {
          const f = v.f;
          // Show the real wave at its proposed positions, keeping its
          // colliders asleep and its AI, cooldowns and command queue intact.
          const row=staging?.get(f);
          // The last wave's fallen are frozen with the clock. Clear them from
          // the table, but leave a companion who still has to be carried home.
          const fallen=staging && !row && f.act?.kind==='down' && !f.awaitRescue;
          if (!row && (trails || watchActors) && (f.dormant || f.gone || v.away) || fallen) {
            v.ward?.(v.m.root,false,dt,true);
            v.m.root.visible=v.shadow.visible=v.bar.mesh.visible=false;
            continue;
          }
          const p = row?.at || (feetOf && f !== arrival ? feetOf(f) : f.ch.feet);
          const yaw=row?.yaw ?? f.ch.yaw;
          if (v.m.detail && land?.kit?.drawing!=='retro' && (trails || f.lane))
            v.m.detail(trails ? Math.hypot(camera.position.x-p[0],camera.position.y-p[1],camera.position.z-p[2])/(f.grow||1) : 0, !!f.dye);
          v.m.root.position.set(p[0], p[1], p[2]); v.m.root.rotation.y = yaw;
          v.m.root.scale.setScalar(f.grow || 1); // grown (a module may set it: mods/lanes.js, a ball of snow rolling)
          if(v.body.soldier)v.motion=soldierPose(f,combat.time,v.motion);
          if(f.def.parade && !f.act)drill(v.body.soldier,combat.time+f.def.parade,v.motion); // shows its moves in a line-up
          // Not on the field yet, a waiting soldier reads as 'gone' and a body
          // would keep the last pose it was drawn in. Here everyone stands.
          v.m.update(row ? WAITING : f.ch.anim, dt, { pos: p, yaw, ground: ground2(f.ch), motion:v.motion });
          // A distant silhouette can be spotted in person. Panning the tactical view must not scout it.
          if(row){v.m.root.visible=true;v.bar.mesh.visible=false;}
          else if (f.obscured && fromAbove) v.m.root.visible = false;
          v.ward?.(v.m.root, !!f.arrowWard && f.hp > 0, dt, performanceCues?.reduced);
          v.hitT = Math.max(0, v.hitT - dt);
          dyeCoat(v);
          v.m.tint(...cue(f, v.hitT));
          v.armour?.(!!land?.kit,dt,performanceCues?.reduced,v.hitT);
          v.gear?.(performanceCues?.reduced,fromAbove);
          v.costume?.(dt,performanceCues?.reduced);
          const below = row?.at ? .12 : Number.isFinite(f.ch.below) ? f.ch.below : 1e9;
          v.shadow.visible = !f.gone && !(fromAbove && f.obscured) && below < 30;
          v.shadow.position.set(p[0], p[1] - below + 0.02, p[2]);
        }
        paintArrows(combat.arrows,fromAbove);
        blows.paint(inbound, feet);
        stones.paint(combat.marks || [], dt, performanceCues?.reduced);
        // where the captain's lightning will fall: a ring on the ground that fills as it comes (a roll gets out)
        const marks = combat.marks || [];
        for(const sign of dangerSigns)sign.visible=false;
        marks.forEach((mk, i) => {
          const k = 1 - Math.max(0, mk.t) / (mk.blow.delay || 1);
          if(stream && SKY.styled.value){
            if(markMeshes[i])markMeshes[i].visible=false;
            const sign=dangerSigns[i] ||= rangeStamp(scene,level.groundAt);
            sign.fit(mk.at,mk.r,'thunder');
            // Ours falls blue: nobody of the camp need run from it.
            if(mk.ours)sign.material.color.setRGB(.5,.86,1);
            else sign.material.color.setRGB(1,.66-.46*k,.56-.4*k);
            sign.material.opacity=.55+.45*k;
            return;
          }
          if (!markMeshes[i]) { markMeshes[i] = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40), new THREE.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide })); markMeshes[i].rotation.x = -Math.PI / 2; markMeshes[i].renderOrder = 15; scene.add(markMeshes[i]); }
          const m = markMeshes[i]; m.visible = true; m.material.color.set(mk.ours ? '#7fdcff' : '#ffe066');
          m.position.set(mk.at[0], mk.at[1] + 0.06, mk.at[2]); m.scale.setScalar(mk.r * (0.35 + 0.65 * k));
          m.material.opacity = 0.4 + 0.5 * k;
        });
        for (let i = marks.length; i < markMeshes.length; i++) if(markMeshes[i])markMeshes[i].visible = false;
      }
      const below = Number.isFinite(ch.below) ? ch.below : 1e9;
      blob.visible = below < 30 && ch.mode !== 'swim';
      blob.position.set(feet[0], feet[1] - below + 0.02, feet[2]);
      blob.scale.setScalar(Math.max(0.45, 1 - below * 0.06));
      if (lines.visible && phys) this.setColliders(true, phys);
      camera.lookAt(...cam.look);
      const drawing = land?.kit?.drawing;
      if (arrival && phys) {
        // Pause is owned by the existing choice. Frame the real teammate from a
        // clear side, keep the protagonist out of the portrait, restore on return.
        const spot = [...arrival.ch.feet, ...feet, land?.kit?.drawing].join();
        if (closeUp?.f !== arrival || closeUp.spot !== spot) {
          closeUp = { f: arrival, spot };
          trace?.('找镜头');
          // Without a close-up the welcome still shows its card over the field.
          try { Object.assign(closeUp, framePortrait(arrival, feet, phys, ch)); }
          catch (error) { console.error('收服特写', error); }
          trace?.('画');
        }
        if (closeUp.eye) {
          camera.position.fromArray(closeUp.eye);
          camera.lookAt(...closeUp.target);
          for (const v of foes) {
            if (v.f === arrival) v.m.root.rotation.y = closeUp.yaw;
            else if (standsBetween(closeUp.eye, closeUp.target, v.f.ch.feet, v.f.ch.T.radius))
              v.m.root.visible = v.shadow.visible = false;
          }
          hero.root.visible = blob.visible = false;
        }
      } else closeUp = null;
      if(watch?.spectating)hero.root.visible=blob.visible=false;
      if (roll) camera.rotateZ(roll); // a ship's deck rolling (mods/storm.js): the horizon tips with it
      performanceCues?.draw(dt, camera, hero.rig, roaming, arrival, fromAbove);
      camera.updateMatrixWorld();
      // The two paused portraits share one owner for projection. A deployment
      // reset used to erase the welcome offset before it was ever drawn.
      if (arrival) {
        const { w, h } = frameBox();
        const below = sheet ? sheet.width > w*.7 : w < 740 && h > w;
        const x = below ? w*.5 : (sheet?.left ?? w*.56)*.5;
        const y = below ? (sheet?.top ?? h*.52)*.52 : h*.47;
        const at = v3.fromArray(arrival.ch.feet);
        at.y += arrival.ch.T.height*.6;
        at.project(camera);
        if (Math.abs(at.z)<=1 && Math.abs(at.x)<1.5)
          camera.setViewOffset(w,h,(1+at.x)*w/2-x,(1-at.y)*h/2-y,w,h);
      } else if (fromAbove && site) {
        // Reframe the paused image only. A bottom post in portrait can have
        // its entire northern arc hidden behind the sheet otherwise. Do not
        // change pan, yaw, player position or the next pick on the field.
        const { w, h } = frameBox();
        const at = v3.set(...site).project(camera);
        const tall = w <= 700 && h >= w;
        const cx = tall ? 0 : (at.x > 0 ? 1 : -1) * Math.min(.51, Math.max(320 / w, .35));
        const cy = tall ? (at.y < 0 ? -.47 : .47) : 0;
        camera.setViewOffset(w, h, (at.x - cx) * w / 2, (cy - at.y) * h / 2, w, h);
      }
      // Pickup visibility uses this frame's final camera, including the
      // offset used while a tactical sheet is open.
      updateMods?.(feet, camera.position, dt, fromAbove, camera, performanceCues?.reduced,
        watch?.hour==='night' && !watch.intermission, !!performanceCues);
      for(const tag of postNames)if(tag.visible)tag.visible=!!updateMods?.postVisible(tag.userData.post);
      if(debris)debris.step(dt,!!land?.kit && !performanceCues?.reduced);
      // Lift the scenery fog by the same amount as the ground shader in
      // the planning view. Reset it on leaving, including after a zoom.
      if(trails && scene.fog) {
        const lift=fromAbove ? Math.max(0,camera.position.y-feet[1]-6) : 0;
        const thick=watchLight ? 1/(1+.8*watchLight.above.mist) : 1;
        scene.fog.near=14*thick+lift;scene.fog.far=67*thick+lift;
        SKY.fogNear.value=12+lift;SKY.fogFar.value=67+lift;
        if(land?.raisedView)land.raisedView.value=lift;
      }
      land?.frame(camera, dt);
      land?.spin?.(performanceCues?.reduced ? 0 : dt);
      land?.feet?.value.copy(blob.position);
      land?.market?.(camera.position);
      land?.camp?.(camera.position,dt,soldier ? soldier.ch.feet : feet,fromAbove,performanceCues?.reduced,room?.id);
      land?.field?.frame(camera);
      if (sun.castShadow) {
        sun.target.position.set(Math.round(feet[0] * 32) / 32, Math.round(feet[1]), Math.round(feet[2] * 32) / 32);
        sun.position.set(18, 24, 14).add(sun.target.position);
      }
      const focus = !fromAbove && (combat?.hero.act?.line?.on || combat?.lock);
      const defending = watch?.hour==='night' && !watch.intermission;
      const barEye = cam.sightFrom && !arrival ? sightOrigin.fromArray(cam.sightFrom) : camera.position;
      if(trails)heroCentre.set(feet[0],feet[1]+.93,feet[2]).applyMatrix4(camera.matrixWorldInverse);
      for (const v of foes) {
        if((trails || watchActors) && (v.f.dormant || v.f.gone || v.away)) continue;
        v.bar.update(v.m.root.position, camera, canvas, renderer.getPixelRatio(),attacking,v.f===focus);
        if(trails && v.f===arrival || soldier===v.f || arrival && !v.m.root.visible) v.bar.mesh.visible=false;
        if(soldier===v.f && cam.tooClose)v.m.root.visible=false;
        // A formation beyond a wall used to look shootable from indoors.
        // Skip off-screen actors and keep tactical overview intelligence.
        if(!fromAbove && phys && (v.f.lane || v.f===focus) && v.bar.mesh.visible &&
           Math.abs(v.bar.rect.x)<canvas.width*.5+v.bar.rect.w &&
           Math.abs(v.bar.rect.y)<canvas.height*.5+v.bar.rect.h &&
           barOccluded(phys,barEye,v.m.root.position,v.f.ch.T.height*(v.f.grow||1)))
          v.bar.mesh.visible=false;
        // A follower can enter the short indoor camera boom. Cull the near
        // body and its badge together, never the enemy being aimed at. The
        // animated model sets visibility afresh on its next update.
        if(trails && !fromAbove && !soldier && v.f.side==='ally' && v.m.made && v.f!==arrival){
          nearLens.copy(v.m.root.position);
          nearLens.y+=v.f.ch.T.height*.62;
          nearLens.applyMatrix4(camera.matrixWorldInverse);
          const r=nearLens.z/Math.min(-.001,heroCentre.z);
          const covers=v.f.followSlot && r>0 && r<.94
            && Math.abs(nearLens.x-heroCentre.x*r)<.58 && Math.abs(nearLens.y-heroCentre.y*r)<.79;
          if(covers || (Math.abs(nearLens.z)<1.28 && Math.abs(nearLens.x)<1.33 && Math.abs(nearLens.y)<1.7))
            v.bar.mesh.visible=v.m.root.visible=v.shadow.visible=false;
        }
      }
      if(defender){
        defender.mesh.visible=false;
        if(attacking && combat.hero.hp>0){
          defender.update(hero.root.position,camera,canvas,renderer.getPixelRatio(),true);
          if(!fromAbove && defender.mesh.visible && barOccluded(phys,barEye,hero.root.position,ch.T.height))
            defender.mesh.visible=false;
        }
      }
      if(defending || focus){
        if(attacking && defender)separateBars([...foes,{f:combat.hero,bar:defender}],combat.hero);
        else separateBars(foes,fromAbove ? mods.find(m=>m.id==='line')?.marked : focus);
      }
      // Keep the lock beside the interpolated bar, out of the name and timer.
      const targetBar = combat?.lock && actors.get(combat.lock)?.bar.mesh;
      lockMark.visible = !!targetBar?.visible && !fromAbove;
      if (lockMark.visible) {
        const p = lockMark.position.copy(targetBar.position).applyMatrix4(camera.matrixWorldInverse);
        const radius = Math.max(targetBar.scale.y, -.014 * p.z);
        p.x -= targetBar.scale.x/2 + radius*1.6;
        p.applyMatrix4(camera.matrixWorld);
        lockMark.scale.setScalar(radius/.13);
        lockMark.rotation.y = combat.time * 3;
      }
      team?.frame(clock,dt,camera,fromAbove,defending,focus);
      if (drawing || lighting) {
        // Not on a card that is already giving things up.
        finest = !celled(drawing) || smoothCanvas || light?.step > 1 ? 2 : 3;
        display ??= drawingPass(renderer, scene, low, foes, worldText, stream && !!level.line);
        if (lighting) light ??= lightPass(renderer, scene, { level, sun, low, lamps: SKY.lamps.value,
          actors: () => foes.filter(v => !v.away && !v.f.gone && !v.f.dormant && v.m.root.visible).map(v => v.m.root.position),
          bodies: () => { crowdRoots.length = 1; crowdRoots[0] = hero.root; for (const v of foes) if (!v.away) crowdRoots.push(v.m.root); return crowdRoots; } });
        const picture = (dt, load) => {
          const lit = light?.frame({ id: drawing || 'original', camera, land, feet, dt, clock, fromAbove, watch: land?.watch?.value || 0, load });
          try { display.draw(drawing || 'original', camera, hero, lit, (devicePixelRatio || 1) / renderer.getPixelRatio()); } finally { light?.rest(); }
        };
        worked.begin(); try { picture(dt, load && { ...load, gpu: worked.ms }); } finally { worked.end(); }
        again = picture;
      } else { finest = 2; worked.begin(); try { renderer.render(scene, camera); } finally { worked.end(); } again = () => renderer.render(scene, camera); }
    },
    DEG,
  };
}
