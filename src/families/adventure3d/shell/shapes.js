// Shapes for world objects and entities: each fills a unit box (x, z in
// -0.5..0.5, y in 0..1) so an object's size scales it to its collision box.
// A shape is one geometry with vertex colours (1 = the object's colour,
// darker = its trunk, roof or shade), so thousands of objects draw as one
// instanced mesh per shape and colour.
import * as THREE from './vendor/three.module.js';

function part(geo, { at = [0, 0, 0], scale = [1, 1, 1], rotY = 0, shade = 1 } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY), new THREE.Vector3(...scale));
  g.applyMatrix4(m);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3).fill(shade);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g;
}

function merge(parts) {
  let n = 0;
  for (const p of parts) n += p.attributes.position.count;
  const pos = new Float32Array(n * 3); const nor = new Float32Array(n * 3); const col = new Float32Array(n * 3);
  let o = 0;
  for (const p of parts) {
    pos.set(p.attributes.position.array, o * 3);
    nor.set(p.attributes.normal.array, o * 3);
    col.set(p.attributes.color.array, o * 3);
    o += p.attributes.position.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

const MAKERS = {
  box: () => merge([part(new THREE.BoxGeometry(1, 1, 1), { at: [0, 0.5, 0] })]),
  flat: () => merge([part(new THREE.BoxGeometry(1, 1, 1), { at: [0, 0.5, 0] })]),
  tree: () => merge([
    part(new THREE.CylinderGeometry(0.07, 0.1, 0.45, 6), { at: [0, 0.225, 0], shade: 0.45 }),
    part(new THREE.IcosahedronGeometry(0.5, 1), { at: [0, 0.68, 0], scale: [1, 0.64, 1] }),
  ]),
  pine: () => merge([
    part(new THREE.CylinderGeometry(0.06, 0.09, 0.25, 6), { at: [0, 0.125, 0], shade: 0.45 }),
    part(new THREE.ConeGeometry(0.5, 0.5, 8), { at: [0, 0.45, 0] }),
    part(new THREE.ConeGeometry(0.38, 0.42, 8), { at: [0, 0.74, 0], shade: 1.08 }),
  ]),
  bush: () => merge([part(new THREE.IcosahedronGeometry(0.5, 0), { at: [0, 0.45, 0], scale: [1, 0.9, 1] })]),
  rock: () => merge([part(new THREE.DodecahedronGeometry(0.5, 0), { at: [0, 0.42, 0], scale: [1, 0.85, 1], rotY: 0.4 })]),
  pillar: () => merge([part(new THREE.CylinderGeometry(0.45, 0.5, 1, 8), { at: [0, 0.5, 0] })]),
  cone: () => merge([part(new THREE.ConeGeometry(0.5, 1, 10), { at: [0, 0.5, 0] })]),
  dome: () => merge([part(new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), { scale: [1, 2, 1] })]),
  crystal: () => merge([part(new THREE.OctahedronGeometry(0.5, 0), { at: [0, 0.5, 0], scale: [0.8, 1, 0.8], shade: 1.1 })]),
  hut: () => merge([
    part(new THREE.BoxGeometry(1, 0.6, 1), { at: [0, 0.3, 0] }),
    part(new THREE.ConeGeometry(0.78, 0.4, 4), { at: [0, 0.8, 0], rotY: Math.PI / 4, shade: 0.62 }),
  ]),
  tower: () => merge([
    part(new THREE.CylinderGeometry(0.36, 0.5, 0.88, 8), { at: [0, 0.44, 0] }),
    part(new THREE.CylinderGeometry(0.5, 0.42, 0.08, 8), { at: [0, 0.92, 0], shade: 0.75 }),
    part(new THREE.ConeGeometry(0.4, 0.06, 8), { at: [0, 0.99, 0], shade: 0.6 }),
  ]),
  ring: () => merge([part(new THREE.TorusGeometry(0.4, 0.08, 6, 16), { at: [0, 0.5, 0] })]),
};

const CACHE = new Map();
/** The geometry of a shape (cached); unknown shapes are boxes. */
export function shapeGeometry(shape) {
  const k = MAKERS[shape] ? shape : 'box';
  if (!CACHE.has(k)) CACHE.set(k, MAKERS[k]());
  return CACHE.get(k);
}

export const SHAPE_NAMES = Object.keys(MAKERS);
