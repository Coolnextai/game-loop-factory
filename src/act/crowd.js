// One body, one draw. A person or a beast is some twenty small pieces, each hung on its own joint, and each used to be
// handed to the graphics card by itself, twice: once for the picture and once for its shadow. Thirty bodies in a camp
// were six hundred orders a picture, for ten thousand triangles. Here the pieces of a body are woven into one mesh.
// Where every piece is, its colour and its glow go into one small table that the card reads, so a blow, a dye, a drawn
// weapon or a changed coat shows in the same picture it happens in.
//
// The bodies themselves are never touched: the game, the portraits and the drawings go on seeing the pieces. on()
// stands the woven meshes in for them just before the scene is drawn, off() puts everything back right after it.
import * as T from 'three';

const TEXELS = 5, WIDE = 64; // a piece: three rows of its matrix, colour, glow. Pieces in one row of the table.
const LIT = ['isMeshLambertMaterial', 'isMeshToonMaterial', 'isMeshPhongMaterial', 'isMeshStandardMaterial'];
const MAPS = ['map', 'alphaMap', 'aoMap', 'lightMap', 'emissiveMap', 'bumpMap', 'normalMap', 'displacementMap', 'specularMap'];

/** A material that is only a colour and a glow: under the lighting layer these all look the same. */
export function simple(m, painted = null) {
  return !!m && !Array.isArray(m) && LIT.some(k => m[k]) && m.visible && !m.transparent && m.opacity === 1 && !m.alphaTest && m.side === T.FrontSide &&
    !m.flatShading && !m.wireframe && m.depthTest && m.depthWrite && m.colorWrite && !painted?.has(m) && !MAPS.some(k => m[k]);
}
const whole = g => !!g?.attributes.position && !!g.attributes.normal && g.drawRange.start === 0 && g.drawRange.count === Infinity && !g.morphAttributes.position;

/** The pieces of one body in one geometry. Each corner knows its piece; a mirrored piece is wound the other way round. */
export function weave(parts, base = 0) {
  let corners = 0, faces = 0;
  for (const { geo } of parts) { corners += geo.attributes.position.count; faces += geo.index ? geo.index.count : geo.attributes.position.count; }
  const at = new Float32Array(corners * 3), normal = new Float32Array(corners * 3), color = new Float32Array(corners * 3).fill(1), part = new Uint16Array(corners);
  const index = corners > 65535 ? new Uint32Array(faces) : new Uint16Array(faces);
  let v = 0, i = 0;
  const copy = (from, to) => {
    if (from.isBufferAttribute && from.itemSize === 3 && !from.normalized && from.array instanceof Float32Array) to.set(from.array.subarray(0, from.count * 3), v * 3);
    else for (let k = 0; k < from.count; k++) { const o = (v + k) * 3; to[o] = from.getX(k); to[o + 1] = from.getY(k); to[o + 2] = from.getZ(k); }
  };
  parts.forEach(({ geo, mat, flip }, n) => {
    const { position, normal: slope, color: dye } = geo.attributes, count = position.count, I = geo.index, total = I ? I.count : count;
    copy(position, at); copy(slope, normal); if (mat.vertexColors && dye) copy(dye, color);
    part.fill(base + n, v, v + count);
    for (let k = 0; k < total; k++) { const j = flip && k % 3 ? 3 - k % 3 + k - k % 3 : k; index[i + k] = v + (I ? I.getX(j) : j); }
    v += count; i += total;
  });
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(at, 3)); g.setAttribute('normal', new T.BufferAttribute(normal, 3));
  g.setAttribute('color', new T.BufferAttribute(color, 3)); g.setAttribute('part', new T.BufferAttribute(part, 1)); g.setIndex(new T.BufferAttribute(index, 1));
  return g;
}

const read = `
  attribute float part; uniform highp sampler2D lkParts;
  vec4 lkPart(int k){ int n=int(part+.5); return texelFetch(lkParts,ivec2((n%${WIDE})*${TEXELS}+k,n/${WIDE}),0); }`;
const place = `vec4 lkm0=lkPart(0),lkm1=lkPart(1),lkm2=lkPart(2),lkm=vec4(position,1.);
  transformed=vec3(dot(lkm0,lkm),dot(lkm1,lkm),dot(lkm2,lkm));`;
// The true normal of a stretched piece: the matrix of its cofactors, which is what three.js works out for a single one.
const turn = `{ vec4 a=lkPart(0),b=lkPart(1),c=lkPart(2); vec3 x=vec3(a.x,b.x,c.x),y=vec3(a.y,b.y,c.y),z=vec3(a.z,b.z,c.z),yz=cross(y,z);
  objectNormal=(yz*normal.x+cross(z,x)*normal.y+cross(x,y)*normal.z)*(dot(x,yz)<0.?-1.:1.); }`;

/** painted: materials a drawing paints itself (light-surface.js). least: with fewer loose pieces it is not worth a mesh. */
export function crowd(scene, { painted = null, least = 2, builds = 3 } = {}) {
  let rows = 8, data = new Float32Array(WIDE * TEXELS * 4 * rows), frame = 0, active = [];
  const table = { value: null }, group = new T.Group(), bodies = new Map(), sample = { bodies: 0, pieces: 0, woven: 0 };
  const sheet = () => { table.value?.dispose(); const t = table.value = new T.DataTexture(data, WIDE * TEXELS, rows, T.RGBAFormat, T.FloatType); t.needsUpdate = true; };
  sheet(); group.name = 'crowd'; group.visible = false; scene.add(group);
  const skin = new T.MeshLambertMaterial({ vertexColors: true }), dark = new T.MeshDepthMaterial({ colorWrite: false });
  skin.onBeforeCompile = s => {
    s.uniforms.lkParts = table;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + read + ' varying vec3 lkHot;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + turn).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + place)
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb*=lkPart(3).rgb; lkHot=lkPart(4).rgb;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 lkHot;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=lkHot;');
  };
  skin.customProgramCacheKey = () => 'crowd';
  dark.onBeforeCompile = s => {
    s.uniforms.lkParts = table;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + read).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + place);
  };
  dark.customProgramCacheKey = () => 'crowd-shadow';

  // A run of the table for each body, kept as long as it lives, because its corners name their pieces by number.
  function room(count) {
    const taken = [...bodies.values()].filter(b => b.count).sort((a, b) => a.base - b.base); let at = 0;
    for (const b of taken) { if (b.base - at >= count) break; at = Math.max(at, b.base + b.count); }
    while (at + count > rows * WIDE) { rows *= 2; const next = new Float32Array(WIDE * TEXELS * 4 * rows); next.set(data); data = next; sheet(); }
    return at;
  }
  const found = []; let n = 0;
  function walk(o, shown) {
    shown &&= o.visible;
    if (o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && !o.isBatchedMesh && o.layers.mask & 1 && simple(o.material, painted) && whole(o.geometry)) {
      const p = found[n] ||= {}; p.o = o; p.shown = shown; p.flip = o.matrixWorld.determinant() < 0; n++;
    }
    for (const c of o.children) walk(c, shown);
  }
  function same(b) {
    if (b.parts.length !== n) return false;
    for (let i = 0; i < n; i++) { const p = b.parts[i], q = found[i]; if (p.o !== q.o || p.geo !== q.o.geometry || p.dyed !== q.o.material.vertexColors || p.flip !== q.flip && q.shown) return false; }
    return true;
  }
  function drop(root, b) { b.mesh?.removeFromParent(); b.mesh?.geometry.dispose(); bodies.delete(root); }
  const ball = new T.Sphere();
  function write(b) {
    const { base, parts, mesh } = b, eye = b.root.matrixWorld.elements, c = mesh.boundingSphere.center.set(eye[12], eye[13], eye[14]); let far = 0;
    for (let i = 0; i < n; i++) {
      const { o, shown } = found[i], k = base + i, e = o.matrixWorld.elements, m = o.material; let w = (Math.floor(k / WIDE) * WIDE + k % WIDE) * TEXELS * 4;
      if (!shown) { data.fill(0, w, w + 12); continue; } // no size: nothing of it is drawn
      for (let r = 0; r < 3; r++) { data[w++] = e[r]; data[w++] = e[4 + r]; data[w++] = e[8 + r]; data[w++] = e[12 + r]; }
      const g = parts[i].geo; if (!g.boundingSphere) g.computeBoundingSphere();
      ball.copy(g.boundingSphere).applyMatrix4(o.matrixWorld); far = Math.max(far, ball.center.distanceTo(c) + ball.radius);
      data[w] = m.color.r; data[w + 1] = m.color.g; data[w + 2] = m.color.b; w += 4;
      const { emissive: h, emissiveIntensity: q } = m; data[w] = h.r * q; data[w + 1] = h.g * q; data[w + 2] = h.b * q;
    }
    mesh.boundingSphere.radius = far; mesh.visible = far > 0;
  }

  return {
    group, skin, dark, sample, table,
    /** Look at the bodies as they stand now. World matrices must be up to date. */
    gather(roots) {
      frame++; active.length = 0; let left = builds; sample.pieces = sample.bodies = 0;
      for (const root of roots) {
        if (!root?.visible || root.parent !== scene) continue;
        n = 0; walk(root, true); let b = bodies.get(root);
        if (n < least) { if (b) drop(root, b); continue; }
        if (!b || !same(b)) {
          if (!left) continue; // a crowd arriving at once is woven over a few pictures; until then its pieces are drawn
          left--; sample.woven++;
          const parts = found.slice(0, n).map(({ o, flip }) => ({ o, geo: o.geometry, mat: o.material, dyed: o.material.vertexColors, flip, mask: 1 }));
          if (!b) { b = { root, base: 0, count: 0, parts, mesh: new T.Mesh(undefined, skin) }; bodies.set(root, b);
            Object.assign(b.mesh, { name: 'crowd', customDepthMaterial: dark, castShadow: true, matrixAutoUpdate: false, boundingSphere: new T.Sphere() }); group.add(b.mesh); }
          if (b.count !== n) { b.count = 0; b.base = room(n); b.count = n; }
          b.parts = parts; b.mesh.geometry.dispose(); b.mesh.geometry = weave(parts, b.base);
        }
        b.seen = frame; write(b); active.push(b); sample.bodies++; sample.pieces += n;
      }
      for (const [root, b] of bodies) if (b.seen !== frame) { b.mesh.visible = false; if (frame - b.seen > 600 || !(b.seen > 0)) drop(root, b); }
      if (active.length) table.value.needsUpdate = true;
    },
    on() { group.visible = true; for (const b of active) for (const p of b.parts) { p.mask = p.o.layers.mask; p.o.layers.mask = 0; } },
    off() { group.visible = false; for (const b of active) for (const p of b.parts) p.o.layers.mask = p.mask; },
    release() { for (const [root, b] of bodies) drop(root, b); group.removeFromParent(); skin.dispose(); dark.dispose(); table.value.dispose(); active = []; },
  };
}
