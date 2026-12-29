// Original low-poly scenery. The only inputs are the existing land, water volumes and prop sockets.
// Packed geometry and a local seeded sampler keep draw counts and the game's random stream independent.
import * as THREE from 'three';
import { seededRange } from './random.js';

const TAU = Math.PI * 2;
const color = (v) => new THREE.Color(v);
const sampler = () => seededRange(737);

// One unlit, vertex-shaded batch for the whole landscape. Triangles share neither materials nor
// normals with the collision mesh. The lower portions of the crowns sit in shade.
function scenery(level, theme, snow, pieces, kit) {
  const rnd = sampler();
  const vertices = []; const colors = [];
  function triangle(a, b, c, hue, light = 1) {
    vertices.push(...a, ...b, ...c);
    const r = hue.r * light, g = hue.g * light, blue = hue.b * light;
    colors.push(r, g, blue, r, g, blue, r, g, blue);
  }
  function cone(x, y, z, w, h, d, taper, hue, n = 8, jag = 0) {
    const col = color(hue);
    const ring = Array.from({ length: n }, (_, i) => {
      const a = i * TAU / n;
      const u = Math.cos(a) * w, v = Math.sin(a) * d;
      return [[x + u, y - jag * rnd(), z + v], [x + u * taper, y + h, z + v * taper]];
    });
    for (let i = 0; i < n; i++) {
      const [a, b] = ring[i]; const [c, e] = ring[(i + 1) % n];
      const k = 0.78 + 0.19 * Math.cos(i * TAU / n) + rnd() * 0.09;
      triangle(a, b, c, col, k);
      if (taper) { triangle(c, b, e, col, k); triangle(b, [x, y + h, z], e, col, 1.15); }
    }
  }
  const land = level.terrains || [];
  const treeIds = new Set(), replacements = new Set();
  for (const p of level.props || []) {
    if (p.kind !== 'tree') continue;
    treeIds.add(p.id);
    if (kit?.broadleaf) continue;
    const [x, y, z] = p.at; const [w, h, d] = p.size;
    cone(x, y, z, w * 0.095, h * 0.62, d * 0.095, 0.6, '#674734');
    // The same footprint and treetop. Vary branch depth, never the climb or hook point.
    for (let j = 0; j < 4; j++) {
      const size = (0.51 - j * 0.089) * (0.92 + 0.08 * rnd());
      const base = y + h * (0.32 + j * 0.148);
      const peak = j === 3 ? y + h : base + h * 0.29;
      cone(x, base, z, w * size, peak - base, d * size, 0, theme.trees[j], 10, 0.06 * h);
      if (snow) cone(x, base + h * 0.045, z, w * size * 0.91, peak - base - h * 0.045,
        d * size * 0.91, 0, j < 2 ? '#bccbe6' : '#fbf2fc', 10, h * 0.025);
    }
  }
  // Old worlds may describe a landmark with several primitives. Only explicitly bound parts
  // of a compatible shape can be dressed. Unknown roles leave the original mesh in place.
  for (const solid of level.solids) {
    const role = pieces?.[solid.id];
    if (!role || !solid.at || solid.prop) continue;
    const [x, y, z] = solid.at;
    if ((role === 'crown' && solid.shape === 'box' && kit?.maple) ||
        (role === 'chime' && solid.shape === 'cyl' && kit?.lantern)) {
      replacements.add(solid);
      continue;
    }
    if (role === 'crown' && solid.shape === 'box') {
      const [w, h, d] = solid.half;
      const hues = snow ? ['#784e6d', '#cd7770', '#feeceb'] : ['#b23f20', '#ef7830', '#ffb339'];
      for (let j = 0; j < 3; j++) {
        const r = 1 - j * 0.19;
        cone(x, y + h * (0.08 + j * 0.57), z, w * r, h * 0.72, d * r, 0.62, hues[j], 9, h * 0.18);
      }
    } else if (role === 'crystal' && solid.shape === 'box') {
      const [w, h, d] = solid.half;
      cone(x, y, z, w, h * 1.53, d, 1, solid.color || '#a78ccf', 6);
      cone(x, y + h * 1.53, z, w, h * 0.47, d, 0, '#cbb2fb', 6);
    } else if (role === 'chime' && solid.shape === 'cyl') {
      const { r, h } = solid;
      cone(x, y - 0.03, z, r, 0.06, r, 0.94, '#7d3d20');
      cone(x, y, z, r * 0.93, h * 0.76, r * 0.93, 0.66, '#ffcd58');
      cone(x, y + h * 0.72, z, r, h * 0.35, r, 0.25, '#965334');
      cone(x + r * 0.72, y - 0.44, z, r * 0.13, 0.44, r * 0.13, 0.85, theme.scarf, 5);
    } else continue;
    replacements.add(solid);
  }
  const lakes = (level.waters || []).filter((w) => !w.tide);
  const flowers = theme.flowers.map(color);
  for (const t of kit ? [] : land) {
    const width = (t.nx - 1) * t.cell, depth = (t.nz - 1) * t.cell;
    const count = Math.min(5500, Math.ceil(width * depth * 1.3));
    for (let i = 0; i < count; i++) {
      const x = t.x0 + rnd() * width, z = t.z0 + rnd() * depth, y = t.heightAt(x, z);
      if (!Number.isFinite(y) || t.paintAt(x, z)?.path > 0.32) continue;
      const lake = lakes.find((w) => x > w.min[0] && x < w.max[0] && z > w.min[2] && z < w.max[2]);
      const shore = lake && Math.abs(y - lake.max[1]) < 0.1;
      if (lake && y < lake.max[1] - 0.03) continue;
      const patch = Math.sin(x * 0.92 + z * 1.2) + Math.cos(z * 1.57 - x * 0.87);
      if (shore || rnd() < 0.037) {
        const s = (shore ? 0.13 : 0.08) + rnd() * 0.18;
        cone(x, y - s * 0.4, z, s, s * 0.87, s * 0.82, 0.62, snow ? '#abbcd6' : '#8d9c85', 6);
      }
      if (!shore && patch < 0.15) continue;
      const clump = color(snow ? '#afbada' : shore ? '#63935a' : '#72ad49');
      const high = (shore ? 0.22 : snow ? 0.045 : 0.075) + rnd() * 0.11;
      for (let j = -1; j <= 1; j++) {
        const a = j * high * 0.75;
        triangle([x + a * 0.5 - 0.034, y - 0.035, z], [x + a * 0.5 + 0.04, y - 0.03, z + 0.024],
          [x + a + 0.035, y + high * (0.65 + rnd() * 0.45), z + a], clump, 0.72 + rnd() * 0.65);
      }
      if (patch > 0.94 && rnd() < 0.58) {
        const c = flowers[Math.floor(rnd() * flowers.length)];
        const s = 0.045 + rnd() * 0.039;
        triangle([x - s, y + high, z], [x + s, y + high, z], [x, y + high + s, z - s], c);
        triangle([x - s, y + high, z], [x + s, y + high, z], [x, y + high - s, z + s], c, 0.93);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  return { mesh, treeIds, replacements };
}

const noise = `
  float hash(vec2 p) { vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
  float cloud(vec2 p) {
    vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
  }`;
function surface(a, b, time, sky) {
  return new THREE.ShaderMaterial({
    uniforms: { lo: { value: color(a) }, hi: { value: color(b) }, twilight: { value: 0 }, time },
    side: sky ? THREE.BackSide : THREE.DoubleSide, depthWrite: false, transparent: !sky,
    vertexShader: `
      varying vec3 p;
      void main(){
        vec4 w = modelMatrix * vec4(position,1.);
        p = w.xyz - cameraPosition * ${sky ? '1.' : '0.'};
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      varying vec3 p;
      uniform vec3 lo, hi;
      uniform float time, twilight;
      ${noise}
      void main(){
        ${sky ? `
        vec3 d = normalize(p);
        vec2 uv = d.xz / max(.09,d.y+.06);
        float n = cloud(uv*1.3+time*.009)*.68+cloud(uv*3.1)*.32;
        vec3 c = mix(lo,hi,smoothstep(.06,.63,d.y));
        c = mix(c, mix(vec3(1.,.94,.83),vec3(.14,.15,.34),twilight),smoothstep(.57,.8,n)*.72);
        float s = distance(d, normalize(vec3(-.39,.34,1.)));
        c += mix(vec3(1.,.82,.42),vec3(.44,.65,1.),twilight)*(.32*exp(-7.*s)+1.-smoothstep(.048,.051,s));
        gl_FragColor=vec4(c,1.);` : `
        vec2 uv = p.xz * vec2(.88,3.45);
        float n=cloud(uv+vec2(.32*time,.19*time));
        float shine = smoothstep(.79,.85,n)*smoothstep(.42,.65,cloud(uv*1.4-time*.23));
        vec3 c = mix(lo,hi,.24*n+.3*(1.-abs(normalize(cameraPosition-p).y)));
        gl_FragColor=vec4(c + vec3(.88,.92,.94)*shine,.86);`}
        #include <colorspace_fragment>
      }`,
  });
}

export function landscape(level, theme, pieces, kit) {
  const snow = theme.weather === 'snow';
  const { mesh, treeIds, replacements } = scenery(level, theme, snow, pieces, kit);
  const root = new THREE.Group(); root.add(mesh);
  const time = { value: 0 };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(650, 32, 16), surface(theme.horizon, theme.sky, time, true));
  sky.renderOrder = -1; root.add(sky);
  const lake = surface(theme.water, theme.shore, time, false);
  const rnd = sampler(); const pos = new Float32Array((snow ? 550 : 125) * 3);
  for (let i = 0; i < pos.length; i++) pos[i] = rnd(-12, 12);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const motes = new THREE.Points(geo, new THREE.PointsMaterial({ size: snow ? 0.055 : 0.04,
    color: snow ? '#ffffff' : '#fff6b9', depthWrite: false, transparent: true, opacity: 0.85 }));
  if (theme.edition === 'lunar') {
    motes.material.size = .17;
    motes.material.blending = THREE.AdditiveBlending;
    motes.material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        float radius=length(gl_PointCoord-vec2(.5));
        diffuseColor.a*=.24*(1.-smoothstep(.03,.5,radius))+.76*(1.-smoothstep(.05,.17,radius));
        #include <opaque_fragment>`);
    };
  }
  root.add(motes);
  // Gameplay-owned night, rain and lightning take precedence over an authored sky.
  sky.visible = level.phase !== 'night' && level.weather !== 'storm';
  motes.visible = sky.visible && level.theme?.weather !== 'snow';
  if (!sky.visible) mesh.material.color.set('#64718d');
  return { root, treeIds, replacements, lake, sky, time, frame(cam, dt) {
    time.value += dt; sky.position.copy(cam.position);
    if (!motes.visible) return;
    motes.position.copy(cam.position);
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] += Math.sin(time.value + i) * dt * 0.16;
      pos[i + 1] += (snow ? -1.15 : 0.21) * dt;
      if (pos[i + 1] < -12) pos[i + 1] = 12;
      if (pos[i + 1] > 12) pos[i + 1] = -12;
    }
    geo.attributes.position.needsUpdate = true;
  } };
}
