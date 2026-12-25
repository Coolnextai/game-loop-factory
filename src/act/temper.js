// What a weapon is made of, by its grade (forge.js): iron, bright steel, blued steel, star iron, storm iron, sun gold,
// heaven's work. The shape stays the weapon's own, in every drawing; only the metal is another, and from the third grade
// on something is laid into it that shines by itself. The one in the hand, the one on the anvil and the one looked at in
// the bag are all made here, so they are always the same thing.
import * as T from 'three';
import { craft } from './finery.js';

// edge: the working part from its dark side to its bright one; trim: guard and fittings; shine: what is laid in.
export const METALS = [
  { name: '铁', edge: ['#434a57', '#7b8692', '#b4bdc5'], trim: ['#3f332f', '#86684c'], shine: null },
  { name: '亮钢', edge: ['#5c6f82', '#b7c8d3', '#f6fcff'], trim: ['#6d431f', '#dc9f48'], shine: null },
  { name: '蓝钢', edge: ['#1b4672', '#3f97cc', '#c4f0ff'], trim: ['#41506a', '#c0d0df'], shine: '#6fe0ff', inlay: 'line' },
  { name: '星铁', edge: ['#251d58', '#5746b2', '#b3a2ff'], trim: ['#7a5820', '#f2cf74'], shine: '#efe4ff', inlay: 'stars' },
  { name: '雷铁', edge: ['#181c3a', '#38417a', '#93a1ea'], trim: ['#7f5e0f', '#ffd640'], shine: '#fff27c', inlay: 'bolt' },
  { name: '曜金', edge: ['#8c2712', '#f0772a', '#ffd873'], trim: ['#742218', '#ffc13c'], shine: '#fff6bf', inlay: 'sun' },
  { name: '天玉', edge: ['#237a74', '#86eed8', '#ffffff'], trim: ['#b28431', '#ffe7a0'], shine: '#a5ffe6', inlay: 'wings' },
];

// Where on each weapon its metal is, in the weapon's own space (looks.js): 'edge', 'trim' or null (the grip as it was);
// and the lines something is laid along: from a to b, across the width dir.
const SPOTS = {
  blade: { zone: (x, y) => (y > .15 ? 'edge' : y > .06 || y < -.075 ? 'trim' : null), lines: [{ a: [0, .2, 0], b: [0, .97, 0], wide: [0, 0, 1], w: .034 }] },
  cutlass: { zone: (x, y) => (y > .15 ? 'edge' : y > .06 || y < -.075 ? 'trim' : null), lines: [{ a: [0, .2, 0], b: [0, .88, .02], wide: [0, 0, 1], w: .036 }] },
  spear: { zone: (x, y) => (y > 1.87 ? 'edge' : null), lines: [{ a: [0, 1.97, 0], b: [0, 2.17, 0], wide: [0, 0, 1], w: .03 }], rings: [.55, 1.05, 1.5] },
  staff: { zone: (x, y) => (y > .97 && Math.abs(x) < .1 ? 'edge' : y > .86 || y < -.47 ? 'trim' : null), lines: [{ a: [0, .34, 0], b: [0, .82, 0], wide: [0, 0, 1], w: .022 }], rings: [.86] },
  bow: { zone: (x, y, z) => (Math.abs(z) > .17 ? 'edge' : Math.abs(z) > .11 ? 'trim' : null), lines: [1, -1].map((s) => ({ a: [0, -.03, s * .2], b: [0, -.12, s * .52], wide: [0, 1, 0], w: .02 })) },
  crossbow: { zone: (x, y, z) => (z < -.2 ? 'edge' : y > .07 ? 'trim' : null), lines: [{ a: [0, .13, -.05], b: [0, .13, -.4], wide: [1, 0, 0], w: .02 }] },
  pistol: { zone: (x, y) => (y > .03 ? 'edge' : null), lines: [] },
};
export const tierable = (id) => Object.hasOwn(SPOTS, id);
/** Which way a weapon is long: the bow lies along z, all others along y. */
export const longAxis = (id) => (id === 'bow' ? 'z' : id === 'crossbow' || id === 'pistol' ? 'z' : 'y');

const lum = (r, g, b) => .3 * r + .59 * g + .11 * b;
/** Only places, sides and colours, in plain numbers: a packed model keeps them in small whole ones that cannot be moved. */
export function loose(geometry, matrix = null) {
  const src = geometry.index ? geometry.toNonIndexed() : geometry, g = new T.BufferGeometry();
  for (const k of ['position', 'normal', 'color']) {
    const a = src.attributes[k]; if (!a) continue;
    const v = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { v[i * 3] = a.getX(i); v[i * 3 + 1] = a.getY(i); v[i * 3 + 2] = a.getZ(i); }
    g.setAttribute(k, new T.BufferAttribute(v, 3));
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  return matrix ? g.applyMatrix4(matrix) : g;
}

/** The same geometry in another metal: every face keeps its light or dark place in its part. */
export function tempered(geometry, id, tier, matrix = null) {
  const spot = SPOTS[id], metal = METALS[Math.max(0, Math.min(METALS.length - 1, tier | 0))];
  const g = loose(geometry, matrix);
  if (!spot || !g.attributes.color) return g;
  const p = g.attributes.position, src = g.attributes.color, col = new Float32Array(p.count * 3);
  const face = [], range = { edge: [9, -9], trim: [9, -9] }, c = new T.Color();
  for (let i = 0; i < p.count; i += 3) {
    let x = 0, y = 0, z = 0; for (let k = 0; k < 3; k++) { x += p.getX(i + k) / 3; y += p.getY(i + k) / 3; z += p.getZ(i + k) / 3; }
    const zone = spot.zone(x, y, z), l = Math.sqrt(lum(src.getX(i), src.getY(i), src.getZ(i)));
    face.push([zone, l]); if (zone) { const r = range[zone]; r[0] = Math.min(r[0], l); r[1] = Math.max(r[1], l); }
  }
  const ramps = { edge: metal.edge.map((h) => new T.Color(h)), trim: metal.trim.map((h) => new T.Color(h)) };
  face.forEach(([zone, l], f) => {
    for (let k = 0; k < 3; k++) {
      const i = f * 3 + k;
      if (!zone) c.setRGB(src.getX(i), src.getY(i), src.getZ(i));
      else {
        const [lo, hi] = range[zone], ramp = ramps[zone], u = hi - lo < .04 ? .5 : (l - lo) / (hi - lo), at = u * (ramp.length - 1), n = Math.min(ramp.length - 2, Math.floor(at));
        c.copy(ramp[n]).lerp(ramp[n + 1], at - n);
      }
      c.toArray(col, i * 3);
    }
  });
  g.setAttribute('color', new T.BufferAttribute(col, 3));
  return g;
}

/** What is laid into that grade, shining by itself; null when nothing is. t: how thick the weapon is there. */
export function inlay(id, tier, t = .036) {
  const metal = METALS[Math.max(0, Math.min(METALS.length - 1, tier | 0))], spot = SPOTS[id];
  if (!metal.shine || !spot) return null;
  const { box, gem, finish } = craft(), white = '#ffffff', c = metal.shine;
  for (const L of spot.lines) {
    const at = (u, side = 0) => L.a.map((v, i) => v + (L.b[i] - v) * u + L.wide[i] * side * L.w);
    const along = L.b.map((v, i) => v - L.a[i]), len = Math.hypot(...along), dir = along.map((v) => v / len);
    // a thin plate through the weapon, seen on both faces: from (u, side) to (u2, side2)
    const plate = (u, s, u2, s2, w, color, thick = 2 * t) => {
      const a = at(u, s), b = at(u2, s2), d = b.map((v, i) => v - a[i]), n = Math.hypot(...d) || .001;
      const tilt = dir[1] > .5 ? Math.atan2(d[2], d[1]) : Math.atan2(d[2], d[1] || 1e-6);
      box(color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, thick, n, w, 0, tilt);
    };
    const star = (u, s, r) => { const p = at(u, s); gem(white, ...p, 2 * t + .006, r * 2.2, r * .7); gem(c, ...p, 2 * t + .004, r * .7, r * 2.2); };
    if (metal.inlay === 'line') plate(.04, 0, .8, 0, L.w * .3, c);
    if (metal.inlay === 'stars') { plate(.03, 0, .3, 0, L.w * .22, c); [[.2, .5], [.36, -.45], [.52, .35], [.68, -.3], [.84, .1]].forEach(([u, s], i) => star(u, s, Math.max(.02, L.w * (i % 2 ? .75 : 1.05)))); }
    if (metal.inlay === 'bolt') { const n = Math.max(3, Math.round(len / .11)); for (let i = 0; i < n; i++) plate(.04 + i / n * .86, i % 2 ? .72 : -.72, .04 + (i + 1) / n * .86, i % 2 ? -.72 : .72, L.w * .42, i % 3 ? c : white); }
    if (metal.inlay === 'sun') { plate(.02, 0, .88, 0, L.w * .62, c); plate(.02, 0, .6, 0, L.w * .26, white, 2 * t + .006); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) plate(.03 + i * .13, s * .9, .1 + i * .13, s * 2.1, L.w * .32, i ? c : white, .02); }
    if (metal.inlay === 'wings') {
      plate(.03, 0, .82, 0, L.w * .34, white); star(.5, 0, L.w * .8);
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) plate(.01 + i * .035, s * 1.1, .13 + i * .07, s * (3.6 - i * .65), L.w * (.62 - i * .1), i % 2 ? white : c, .022);
      for (const [u, s] of [[.42, 2.3], [.62, -2.2], [.8, 2]]) gem(c, ...at(u, s), .02, L.w * 1.5, L.w * .6);
    }
  }
  for (const y of spot.rings || []) box(c, 0, y, 0, .062, .022, .062);
  return finish();
}

const glass = new T.MeshBasicMaterial({ vertexColors: true });
/** The shine of a grade as a mesh to hang on the weapon, or null. body: the tempered geometry, for how thick it is. */
export function shineOf(id, tier, body) {
  let t = .03;
  if (body) { const p = body.attributes.position, spot = SPOTS[id]; t = 0; for (let i = 0; i < p.count; i++) if (spot?.zone(p.getX(i), p.getY(i), p.getZ(i)) === 'edge') t = Math.max(t, Math.abs(p.getX(i))); t = Math.min(.05, t || .03) + .003; }
  const g = inlay(id, tier, id === 'staff' ? .03 : t);
  if (!g) return null;
  const m = new T.Mesh(g, glass); m.name = 'shine'; return m;
}
/** A look's plain boxes (looks.js) as one coloured geometry. */
export function boxed(parts) {
  const { box, finish } = craft();
  for (const p of parts) box(p.color, ...p.at, ...p.size);
  return finish();
}
