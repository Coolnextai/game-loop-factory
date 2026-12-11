// Whitebox view: every solid drawn flat-shaded with a 1 m grid (bolder every
// 5 m) so sizes read at a glance, water as a see-through volume, labels for
// the anchors, the mannequin, and a dark disc under the hero to judge jumps.
// No textures, no shadows, no post effects.
import * as THREE from 'three';
import { DEG } from './level.js';
import { createMannequin } from './mannequin.js';

const TAG_COLORS = { ground: '#c9ced3', solid: '#e4e7ea', climb: '#d8c39a', mover: '#9dbbe0' };

const gridMaterial = (color) => new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color(color) }, light: { value: new THREE.Vector3(0.45, 0.8, 0.35).normalize() } },
  vertexShader: `
    varying vec3 vPos; varying vec3 vNormal;
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.0);
      vPos = w.xyz; vNormal = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: `
    uniform vec3 color; uniform vec3 light;
    varying vec3 vPos; varying vec3 vNormal;
    float lines(vec2 uv, float scale) {
      vec2 p = uv / scale; vec2 g = abs(fract(p - 0.5) - 0.5) / fwidth(p);
      return 1.0 - min(min(g.x, g.y), 1.0);
    }
    void main() {
      vec3 n = normalize(vNormal); vec3 a = abs(n);
      vec2 uv = a.y >= max(a.x, a.z) ? vPos.xz : (a.x >= a.z ? vPos.zy : vPos.xy);
      float shade = 0.62 + 0.38 * max(dot(n, light), 0.0) + 0.06 * n.y;
      vec3 c = color * shade;
      c = mix(c, c * 0.8, lines(uv, 1.0) * 0.55);
      c = mix(c, c * 0.62, lines(uv, 5.0) * 0.75);
      gl_FragColor = vec4(c, 1.0);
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

function labelSprite(text) {
  const c = document.createElement('canvas'); const ctx = c.getContext('2d');
  const font = '600 44px system-ui, sans-serif'; ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 28; c.width = w; c.height = 64;
  ctx.font = font; ctx.fillStyle = 'rgba(30,34,40,0.78)'; ctx.beginPath(); ctx.roundRect(0, 0, w, 64, 12); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(text, 14, 34);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true }));
  s.scale.set(0.42 * w / 64, 0.42, 1);
  return s;
}

export function createView(canvas, level) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#b9c4cf');
  const camera = new THREE.PerspectiveCamera(62, 1, 0.05, 600);
  scene.add(new THREE.HemisphereLight('#ffffff', '#8a939c', 2.2));
  const sun = new THREE.DirectionalLight('#ffffff', 1.4); sun.position.set(0.45, 0.8, 0.35); scene.add(sun);

  const mats = new Map();
  const mat = (color) => { if (!mats.has(color)) mats.set(color, gridMaterial(color)); return mats.get(color); };

  for (const s of level.solids) {
    let geo; let y = 0;
    if (s.shape === 'box') { geo = new THREE.BoxGeometry(s.half[0] * 2, s.half[1] * 2, s.half[2] * 2); y = s.half[1]; } else if (s.shape === 'cyl') { geo = new THREE.CylinderGeometry(s.r, s.r, s.h, 24); y = s.h / 2; } else geo = wedgeGeometry(s.size);
    const m = new THREE.Mesh(geo, mat(s.color || TAG_COLORS[s.tag] || TAG_COLORS.solid));
    m.position.set(s.at[0], s.at[1] + y, s.at[2]); m.rotation.y = s.yaw || 0;
    scene.add(m);
  }
  const movers = level.movers.map((mv) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(mv.half[0] * 2, mv.half[1] * 2, mv.half[2] * 2), mat(mv.color || TAG_COLORS.mover));
    scene.add(m); return { mv, m };
  });
  for (const w of level.waters) {
    const size = [w.max[0] - w.min[0], w.max[1] - w.min[1], w.max[2] - w.min[2]];
    const m = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial({ color: '#3d86c6', transparent: true, opacity: 0.35, depthWrite: false }));
    m.position.set((w.min[0] + w.max[0]) / 2, (w.min[1] + w.max[1]) / 2, (w.min[2] + w.max[2]) / 2);
    scene.add(m);
  }
  const labels = new THREE.Group(); scene.add(labels);
  for (const l of level.labels) { const s = labelSprite(l.text); s.position.set(...l.at); labels.add(s); }

  const hero = createMannequin(); scene.add(hero.root);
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

  return {
    camera, scene, labels, lines,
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
    render(ch, cam, dt, { feet = ch.feet, phys = null } = {}) {
      resize();
      movers.forEach(({ mv, m }, i) => {
        const p = phys?.movers[i]?.pos || mv.at;
        m.position.set(p[0], p[1] + mv.half[1], p[2]);
      });
      hero.root.position.set(feet[0], feet[1], feet[2]);
      hero.root.rotation.y = ch.yaw;
      // the legs are fitted to the ground under each foot
      const ground = phys ? (x, z, fromY) => { const h = phys.ray([x, fromY, z], [0, -1, 0], 2.5, ch.collider); return h ? { y: h.point[1], n: h.normal } : null; } : null;
      hero.update(ch.anim, dt, { pos: feet, yaw: ch.yaw, ground });
      hero.root.visible = !cam.tooClose;
      const below = Number.isFinite(ch.below) ? ch.below : 1e9;
      blob.visible = below < 30 && ch.mode !== 'swim';
      blob.position.set(feet[0], feet[1] - below + 0.02, feet[2]);
      blob.scale.setScalar(Math.max(0.45, 1 - below * 0.06));
      if (lines.visible && phys) this.setColliders(true, phys);
      camera.position.set(...cam.pos); camera.lookAt(...cam.look);
      renderer.render(scene, camera);
    },
    DEG,
  };
}
