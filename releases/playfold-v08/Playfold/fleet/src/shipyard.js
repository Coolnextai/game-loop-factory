import * as T from 'three'
import { random } from './rules.ts'

// All sections are in hull coordinates, +X forward and +Y dorsal.
// A single flat-shaded batch keeps the hundreds of separate plates cheap to draw.
const tau = Math.PI * 2
const ice = [1.05, 3.5, 5.3],
  blue = [0.09, 1.05, 2.5],
  amber = [4.7, 1.35, 0.18],
  red = [3.4, 0.065, 0.026]
const graphite = 0x172231,
  carbon = 0x0b121a,
  deck = 0x263540,
  alloy = 0x435663,
  steel = 0x516d76,
  ivory = 0x849b9d,
  white = 0xc4d0ce,
  marine = 0x174451,
  brass = 0xb58348,
  ochre = 0xe3832a
const color = new T.Color()
class Yard {
  positions = []
  shades = []
  tri(a, b, c, m) {
    this.positions.push(...a, ...b, ...c)
    if (typeof m === 'number') {
      color.setHex(m)
      m = [color.r, color.g, color.b]
    }
    this.shades.push(...m, ...m, ...m)
  }
  skin(sections, m) {
    const l = sections[0].length
    for (let i = 0; i < sections.length - 1; i++) {
      const a = sections[i],
        b = sections[i + 1]
      for (let j = 0; j < l; j++) {
        const n = (j + 1) % l
        this.tri(a[j], b[j], b[n], m)
        this.tri(a[j], b[n], a[n], m)
      }
    }
    const a = sections[0],
      b = sections[sections.length - 1]
    for (let i = 1; i < l - 1; i++) {
      this.tri(a[0], a[i], a[i + 1], m)
      this.tri(b[0], b[i + 1], b[i], m)
    }
  }
  shell(m, sections, cut = 0.22) {
    this.skin(
      sections.map(([x, y, z, w, h]) => {
        const d = Math.min(w, h) * cut,
          u = w * 0.5,
          v = h * 0.5
        return [
          [u - d, v],
          [u, v - d],
          [u, -v + d],
          [u - d, -v],
          [-u + d, -v],
          [-u, -v + d],
          [-u, v - d],
          [-u + d, v],
        ].map(([a, b]) => [x, y + b, z + a])
      }),
      m,
    )
  }
  bar(m, x, y, z, l, h, w, b = 0) {
    const r = l * 0.5
    if (b) {
      const e = Math.min(h, w, l) * 0.12
      this.shell(
        m,
        [
          [x - r, y, z, w - e, h - e],
          [x - r + e, y, z, w, h],
          [x + r - e, y, z, w, h],
          [x + r, y, z, w - e, h - e],
        ],
        b,
      )
    } else
      this.skin(
        [x - r, x + r].map(t => [
          [t, y + h * 0.5, z + w * 0.5],
          [t, y - h * 0.5, z + w * 0.5],
          [t, y - h * 0.5, z - w * 0.5],
          [t, y + h * 0.5, z - w * 0.5],
        ]),
        m,
      )
  }
  pipe(m, start, end, r, r2 = r, n = 10) {
    const a = new T.Vector3(...start),
      b = new T.Vector3(...end),
      axis = b.clone().sub(a).normalize()
    const x = axis
      .clone()
      .cross(Math.abs(axis.y) < 0.95 ? new T.Vector3(0, 1, 0) : new T.Vector3(0, 0, 1))
      .normalize()
    const y = axis.clone().cross(x)
    this.skin(
      [a, b].map((p, i) =>
        Array.from({ length: n }, (_, j) => {
          const angle = (j * tau) / n,
            w = i ? r2 : r
          return p
            .clone()
            .addScaledVector(x, w * Math.cos(angle))
            .addScaledVector(y, w * Math.sin(angle))
            .toArray()
        }),
      ),
      m,
    )
  }
  geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    g.setAttribute('paint', new T.Float32BufferAttribute(this.shades, 3))
    g.computeVertexNormals()
    return g
  }
}
const deckVertex = `
 attribute vec3 paint;
 varying vec3 col,n,v,p;
 void main(){
   col=paint;
   p=position;
   vec4 world=modelMatrix*vec4(position,1.);
   n=normalize(mat3(modelMatrix)*normal);
   v=cameraPosition-world.xyz;
   gl_Position=projectionMatrix*viewMatrix*world;
 }`
const deckFragment = `
 uniform float time,damage,hit,off;
 uniform vec3 grade;
 varying vec3 col,n,v,p;
 float hash(vec2 p) {
   vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));q+=dot(q,q.yzx+33.33);
   return fract((q.x+q.y)*q.z);
 }
 void main(){
   vec3 V=normalize(v),N=normalize(n);
   N*=dot(N,V)<0.?-1.:1.;
   vec3 L=normalize(vec3(.68,.37,-.79));
   vec3 R=reflect(-V,N);
   float nv=clamp(dot(N,V),0.,1.);
   float key=max(0.,dot(N,L));
   float rim=pow(max(1.-nv,0.),3.);
   float shine=pow(max(0.,dot(N,normalize(V+L))),70.);
   vec2 local=p.xz+vec2(.023,1.57)*p.y;
   vec2 tile=local*vec2(1.78,4.5);
   tile.x+=floor(tile.y)*.39;
   float dye=hash(floor(tile));
   float wear=hash(floor(local*136.));
   float close=clamp(1.-length(fwidth(tile))*1.46,0.,1.);
   vec2 seam=abs(fract(tile)-.5);
   float edge=smoothstep(.46,.492,max(seam.x,seam.y));
   float patina=(.91+.17*dye)*mix(1.,.94+wear*.11-edge*.45,close);
   float low=smoothstep(-.65,1.,p.y);
   float ao=.5+.5*low;
   vec3 metal=col*patina;
   vec3 sky=vec3(.12,.27,.39)*(.32+.68*max(N.y,0.));
   vec3 fill=vec3(.075,.29,.53)*max(dot(N,normalize(vec3(-.78,.26,.5))),0.);
   vec3 light=(sky+fill+key*vec3(1.64,1.32,.97))*ao;
   vec3 c=metal*light;
   c+=vec3(.051,.104,.12)*smoothstep(.73,1.,R.y)*(.22+.48*dye);
   c+=vec3(1.,.87,.65)*shine*(.25+.56*dye);
   c*=mix(vec3(1.),grade,.76);
   c+=rim*(vec3(.04,.13,.18)+vec3(1.3,.8,.41)*key*key);
   // A scorched breach is tied to the physical port-side engine, not to the screen.
   float ash=1.-smoothstep(.2,1.85,length((p-vec3(-2.7,.45,1.59))*vec3(.77,1.,1.))+wear*.22);
   float fault=ash*smoothstep(.12,.63,damage);
   c*=1.-.91*fault;
   c+=vec3(2.,.29,.012)*fault*pow(dye,6.)*(1.15+.45*cos(time*12.+p.x*38.));
   if(max(col.r,max(col.g,col.b))>1.)c=col*mix(1.,.31+.17*cos(time*3.+p.x),off);
   c+=vec3(1.25,.25,.057)*hit*(.14+abs(N.z)*.55+rim);
   gl_FragColor=vec4(c,1.);
 }`
function batch(y, broken = false) {
  const material = new T.ShaderMaterial({
    vertexShader: deckVertex,
    fragmentShader: deckFragment,
    uniforms: {
      grade: { value: new T.Vector3(1, 1, 1) },
      time: { value: 0 },
      damage: { value: 0 },
      hit: { value: 0 },
      off: { value: broken ? 1 : 0 },
    },
    side: T.DoubleSide,
  })
  return new T.Mesh(y.geometry(), material)
}

function nozzle(g, x, y, z, r, cold) {
  for (const [off, depth, from, to, m] of [
    [0, 0.44, 0.72, 1, graphite],
    [0.31, 0.13, 1.03, 0.99, steel],
    [0.44, 0.09, 0.99, 0.95, carbon],
    [0.49, 0.12, 0.85, 0.86, brass],
    [0.53, 0.14, 0.83, 0.87, deck],
    [0.67, 0.04, 0.85, 0.84, carbon],
    [0.72, 0.01, 0.72, 0.71, cold ? amber : blue],
    [0.735, 0.01, 0.51, 0.51, cold ? graphite : ice],
  ])
    g.pipe(m, [x - off * r, y, z], [x - (off + depth) * r, y, z], r * from, r * to, 18)
  for (let j = 0; j < 12; j++) {
    const a = (j * tau) / 12,
      h = Math.cos(a) * r * 0.92,
      q = Math.sin(a) * r * 0.92
    g.pipe(
      deck,
      [x - 0.24 * r, y + h, z + q],
      [x - 0.58 * r, y + h * 0.985, z + q * 0.985],
      0.055 * r,
      0.029 * r,
      5,
    )
  }
}
function stamp(parent) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 256
  const c = canvas.getContext('2d')
  c.fillStyle = '#f5eed7'
  c.font = '800 158px Helvetica Neue,Arial'
  c.fillText('072', 24, 193)
  c.font = '600 85px PingFang SC,sans-serif'
  c.fillText('归  航', 360, 130)
  c.font = '600 40px Helvetica Neue,Arial'
  c.fillText('G U I H A N G    /    0 7 2', 366, 195)
  c.fillStyle = '#ffa343'
  c.beginPath()
  c.moveTo(865, 49)
  c.lineTo(990, 129)
  c.lineTo(865, 200)
  c.lineTo(914, 129)
  c.fill()
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const plate = new T.Mesh(
    new T.PlaneGeometry(1.77, 0.445),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  )
  plate.rotation.x = -Math.PI / 2
  plate.position.set(1.91, 0.821, 0.006)
  parent.add(plate)
}
export function flagship() {
  const y = new Yard(),
    r = random(96801)
  const bar = y.bar.bind(y),
    pipe = y.pipe.bind(y),
    skin = y.shell.bind(y)
  // Structural keel and the chamfered pressure hull.
  skin(
    graphite,
    [
      [-4.82, 0.06, 0, 1.92, 0.97],
      [-3.6, 0, 0, 3.01, 1.55],
      [-0.4, 0, 0, 2.6, 1.44],
      [2.4, 0, 0, 1.45, 0.97],
      [4.93, 0.04, 0, 0.73, 0.63],
    ],
    0.31,
  )
  skin(deck, [
    [-4.24, -0.38, 0, 1.29, 1.17],
    [-2.51, -0.47, 0, 1.71, 1.33],
    [2.3, -0.31, 0, 0.93, 0.68],
    [4.21, -0.21, 0, 0.64, 0.46],
  ])
  for (let i = 0; i < 8; i++) bar(i % 3 === 0 ? alloy : deck, -3.9 + i * 0.31, 0.7, 0, 0.26, 0.31, 1.65, 0.35)
  // The spine-mounted command tower, observation glass and navigation blades.
  for (const [m, x, h, w, l, d] of [
    [carbon, -0.5, 0.78, 1.81, 2.21, 0.38],
    [alloy, -0.53, 0.98, 1.62, 1.89, 0.36],
    [graphite, -0.59, 1.18, 1.39, 1.63, 0.32],
    [blue, -0.57, 1.34, 1.22, 1.43, 0.09],
    [steel, -0.65, 1.45, 1.38, 1.58, 0.2],
    [ivory, -0.62, 1.57, 1.03, 1.38, 0.11],
  ]) {
    skin(m, [
      [x - l * 0.5, h, 0, w, d],
      [x + l * 0.21, h, 0, w * 0.91, d],
      [x + l * 0.5, h - 0.07, 0, w * 0.67, d * 0.72],
    ])
  }
  bar(graphite, -0.78, 1.685, 0, 0.76, 0.16, 0.44, 0.23)
  for (let k = 0; k < 4; k++) {
    const z = (k - 1.5) * 0.147,
      h = 1.88 + (k % 3 === 0 ? 0.23 : 0)
    pipe(deck, [-0.85, 1.63, z], [-1.05, h, z], 0.041, 0.021, 6)
    if (k === 0) pipe(red, [-1.05, h, z], [-1.06, h + 0.057, z], 0.033)
  }
  for (let k = 0; k < 2; k++) {
    const x = -1.7 - k * 0.63
    pipe(graphite, [x, 0.83, 0], [x, 1, 0], 0.31, 0.34, 16)
    pipe(steel, [x, 1, 0], [x, 1.06, 0], 0.28, 0.22, 16)
    bar(ochre, x, 1.069, 0, 0.28, 0.027, 0.076)
  }
  // Dorsal armour and a stepped bone-coloured prow.
  skin(marine, [
    [0.29, 0.55, 0, 1.72, 0.46],
    [1.3, 0.53, 0, 1.63, 0.52],
    [2.89, 0.5, 0, 1.03, 0.47],
    [4.75, 0.31, 0, 0.61, 0.36],
  ])
  bar(graphite, 1.91, 0.777, 0, 1.9, 0.082, 0.57, 0.2)
  for (let i = 0; i < 3; i++) {
    const x = 3 + i * 0.52
    skin(i === 1 ? ochre : ivory, [
      [x, 0.54 - i * 0.085, 0, 1.01 - i * 0.065, 0.33],
      [x + 0.497, 0.46 - i * 0.085, 0, 0.961 - i * 0.085, 0.35],
    ])
  }
  for (const h of [-1, 1]) {
    // Split forward prongs and their inset running lights.
    skin(steel, [
      [0.2, 0.24, h * 1, 1.01, 0.82],
      [1.8, 0.24, h * 0.89, 0.68, 0.72],
      [3.17, 0.18, h * 0.61, 0.49, 0.58],
      [5.44, 0.04, h * 0.36, 0.31, 0.39],
    ])
    skin(white, [
      [2.95, 0.19, h * 0.67, 0.42, 0.55],
      [4.95, 0.1, h * 0.45, 0.34, 0.47],
      [5.62, 0.025, h * 0.29, 0.19, 0.24],
    ])
    bar(ice, 5.35, 0.12, h * 0.32, 0.39, 0.032, 0.074)
    pipe(carbon, [5.13, -0.03, h * 0.28], [5.93, -0.03, h * 0.28], 0.045, 0.024)
    for (let i = 0; i < 8; i++) {
      const x = 0.36 + i * 0.314
      bar(i === 2 ? ochre : steel, x, 0.66 - i * 0.018, h * (0.872 - 0.039 * i), 0.285, 0.13, 0.33, 0.2)
      bar(i % 3 === 0 ? blue : graphite, x, 0.29, h * (1.47 - 0.068 * i), 0.238, 0.108, 0.13)
    }
    // Paired booms sit on an exposed truss and carry independent plasma bells.
    for (const height of [-0.29, 0.33]) {
      skin(deck, [
        [-3.96, height, h * 1.48, 0.52, 0.21],
        [-3.17, height, h * 1.93, 1.61, 0.24],
        [-1.93, height, h * 1.44, 2.08, 0.17],
      ])
      for (let i = 0; i < 6; i++) {
        const a = -3.07 + i * 0.53,
          b = a + 0.41
        pipe(i % 2 === 0 ? alloy : brass, [a, height, h * 1.12], [b, height, h * 2.1], 0.064, 0.058, 7)
        pipe(deck, [b, height, h * 1.15], [a, height, h * 2.08], 0.053, 0.047, 6)
      }
    }
    const z = h * 2.07
    skin(graphite, [
      [-4.69, 0.03, z, 1.04, 1.01],
      [-3.7, 0, z, 1.36, 1.31],
      [-1.8, 0, z, 1.15, 1.17],
      [0.29, 0, z * 0.96, 0.83, 0.84],
      [1.36, 0.02, h * 1.75, 0.48, 0.5],
    ])
    for (let i = 0; i < 10; i++) {
      const x = -4.47 + i * 0.472,
        w = 1.15 - Math.max(0, i - 4) * 0.056
      const m = [marine, steel, ivory, alloy, steel, ochre, ivory, ivory, steel, marine][i]
      skin(
        m,
        [
          [x, 0.412, z, w, 0.42],
          [x + 0.079, 0.47, z, w + 0.08, 0.46],
          [x + 0.439, 0.45, z, w, 0.43],
        ],
        0.31,
      )
      bar(i % 4 === 0 ? alloy : deck, x + 0.18, 0.07, z + h * 0.596, 0.38, 0.48, 0.143, 0.21)
      if (i < 4)
        for (let j = 0; j < 3; j++) bar(graphite, x + 0.082 + 0.104 * j, 0.709, z, 0.067, 0.027, 0.62)
      if (i === 5 || i === 8) bar(blue, x + 0.23, 0.32, z + h * 0.64, 0.32, 0.059, 0.083)
      if (i > 3 && i !== 5) bar(graphite, x + 0.27, 0.705, z - h * 0.27, 0.133, 0.02, 0.047)
    }
    skin(marine, [
      [0.26, 0.08, z, 0.94, 0.87],
      [0.66, 0.06, h * 2, 0.82, 0.72],
      [1.68, 0.01, h * 1.74, 0.43, 0.39],
    ])
    bar(h === 1 ? red : ice, 0.53, 0.337, h * 2.33, 0.246, 0.12, 0.102)
    for (let j = 0; j < 6; j++)
      bar(j === 3 ? ochre : graphite, -3.91 + j * 0.31, 0.01, h * 2.79, 0.207, 0.839, 0.09, 0.22)
    for (const [z0, y0] of [
      [1.38, 0.64],
      [1.57, -0.25],
      [0.071, 1.009],
    ]) {
      const end = z0 < 0.1 ? -2.58 : -0.6
      pipe(z0 > 1.4 ? brass : alloy, [-4, y0, z0 * h], [end, y0, z0 * h], 0.049, 0.049, 8)
    }
    for (let i = 0; i < 21; i++) {
      const x = -4.14 + r() * 2.5
      bar(
        r() > 0.5 ? steel : deck,
        x,
        0.847 + r() * 0.067,
        h * (0.29 + r() * 0.48),
        r() * 0.23 + 0.07,
        r() * 0.12 + 0.035,
        r() * 0.121 + 0.065,
      )
    }
    for (let i = 0; i < 5; i++)
      bar(i === 2 ? ice : blue, -0.93 + i * 0.215, 1.325, h * (0.657 - i * 0.032), 0.146, 0.069, 0.052)
    nozzle(y, -4.62, 0, z, 0.625, false)
    nozzle(y, -4.68, 0.02, h * 0.542, 0.567, false)
    // Rear radiator fins and outboard strobe.
    skin(marine, [
      [-4.55, 0.96, z + h * 0.368, 0.16, 0.94],
      [-4.14, 0.87, z + h * 0.357, 0.17, 0.87],
      [-3.33, 0.636, z + h * 0.342, 0.151, 0.086],
    ])
    bar(ochre, -4.43, 1.302, z + h * 0.373, 0.29, 0.172, 0.17)
    bar(h > 0 ? red : ice, -4.5, 1.438, z + h * 0.369, 0.148, 0.065, 0.057)
  }
  const ship = batch(y)
  stamp(ship)
  return ship
}
export function lifeboat() {
  const g = new Yard()
  g.pipe(deck, [-2.7, 0, 0], [2.63, 0, 0], 0.56, 0.38, 12)
  for (let j = 0; j < 6; j++) {
    const x = -2 + j * 0.71
    g.pipe([steel, ochre, ivory, brass, ivory, alloy][j], [x, 0, 0], [x + 0.61, 0, 0], 0.83, 0.77, 12)
    g.pipe(graphite, [x + 0.51, 0, 0], [x + 0.63, 0, 0], 0.87, 0.86, 12)
  }
  for (const h of [1, -1]) {
    for (let j = 0; j < 4; j++) g.pipe(alloy, [-2 + j, 0, h * 0.38], [-1.7 + j, 0.04, h * 1.31], 0.066)
    g.bar(deck, -0.3, 0, h * 1.31, 3.43, 0.33, 0.45, 0.2)
    g.bar(ochre, -1.47, 0.188, h * 1.31, 1, 0.08, 0.36)
    g.bar(amber, 0.41, 0.17, h * 1.34, 0.52, 0.07, 0.19)
    g.pipe(graphite, [-2.29, 0.04, h * 1.2], [-1.71, 0.01, h * 1.2], 0.36, 0.41, 12)
  }
  g.pipe(white, [2.2, 0, 0], [2.87, 0.04, 0], 0.63, 0.32, 12)
  g.pipe(ice, [2.46, 0.105, 0], [2.57, 0.145, 0], 0.548, 0.52, 12)
  nozzle(g, -2.43, 0, 0, 0.77, true)
  return batch(g, true)
}
