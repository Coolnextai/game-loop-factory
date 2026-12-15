import * as T from 'three'
import { addSection, armorSurface } from './plating.js'
import { V, noise, tau, unit, clamp, smooth, mix, pi, scalar, put, shader } from './math.js'
import { CYAN, SKY, SUN, SILK } from './light.js'

const porcelain = [0.69, 0.747, 0.79, 0.04],
  shell = [0.44, 0.53, 0.62, 0.03],
  pearl = [0.91, 0.923, 0.899, 0.02]
const alloy = [0.256, 0.298, 0.376, 0.23],
  charcoal = [0.079, 0.101, 0.145, 0.4],
  soot = [0.022, 0.032, 0.052, 0.14]
const orange = [1, 0.359, 0.033, 0.15],
  gold = [0.94, 0.69, 0.37, 0.18],
  canopy = [0.041, 0.132, 0.203, 0.85]
const aqua = [0.16, 0.748, 1.03, 2],
  bulb = [0.56, 0.81, 1, 3.6],
  red = [1, 0.06, 0.01, 3.2],
  mint = [0.04, 1, 0.409, 3]
const throat = [0.095, 0.44, 1, 6.2],
  jet = [0.58, 0.86, 1, 11]
const engineBlue = [0.052, 0.347, 1.037]
const VS = `
 varying vec3 axis;
 varying vec3 localSun;
 uniform vec3 sun;
 attribute vec4 coating;
 attribute vec3 joint;
 varying vec3 world;
 varying vec3 n;
 varying vec4 finish;
 varying vec3 original;
 uniform float folding;
 uniform float lean;
 void main(){
   vec3 moved=position;
   vec3 N=normal;
   if(joint.x!=0.){
      float s=sign(joint.x);
      float phase=s*(-folding*.34+s*lean*.19);
      mat2 rotation=mat2(cos(phase),sin(phase),-sin(phase),cos(phase));
      moved.xy=rotation*(moved.xy-joint.xy)+joint.xy;
      N.xy=rotation*N.xy;
   }
   vec4 v=modelMatrix*vec4(moved,1.);
   world=v.xyz;
   n=mat3(modelMatrix)*N;
   finish=coating;
   original=position;
   axis=normal;
   localSun=normalize(sun*mat3(modelMatrix));
   gl_Position=projectionMatrix*viewMatrix*v;
 }
`
const FS = `
 ${armorSurface}
 varying vec3 axis;
 varying vec3 localSun;
 uniform float player;
 varying vec3 world;
 varying vec3 n;
 varying vec4 finish;
 varying vec3 original;
 uniform vec3 sun;
 uniform float clock;
 uniform float gain;
 uniform float collision;
 uniform float alert;
 uniform float warm;
 void main(){
   vec3 N=normalize(n);
   if(!gl_FrontFacing)N=-N;
   vec3 V=normalize(cameraPosition-world);
   vec3 R=reflect(-V,N);
   vec3 p=original;
   vec3 tone=finish.rgb;
   float material=finish.a;
   float solar=max(0.,dot(N,sun));
   float facing=clamp(dot(N,V),0.,1.);
   float fresnel=pow(1.-facing,3.75);
   vec3 ambient=mix(vec3(.012,.031,.069),vec3(.18,.228,.315),.5+.5*N.y);
   vec3 shade=vec3(1.21,.983,.717)*solar+ambient;
   shade+=vec3(.328,.56,1.)*pow(max(0.,dot(N,normalize(vec3(.42,.39,-.65)))),4.);
   float gloss=max(0.,dot(N,normalize(V+sun)));
   vec3 edge=(vec3(.53,.7,1.04)+vec3(1.,.4,.02)*solar)*(.024+.245*fresnel);
   vec2 uv=deck(p,axis);
   float footprint=max(length(dFdx(p)),length(dFdy(p)));
   float detail=1.-smoothstep(.02,.084,footprint);
   vec3 coat=enamel(uv*.86,footprint,pow(tone,vec3(2.1)),detail);
   float shadeAO=player>.5?occlusion(p,axis,localSun,3):1.;
   vec3 c=(coat*shade+edge*(.58+material))*shadeAO;
   c+=vec3(1.,.875,.749)*(.12+.8*material)*pow(gloss,67.);
   // The orange planet draws a specular arc across the glass.
   if(material>.68&&material<1.){
     float line=abs(R.y-.09+.22*R.x);
     c+=vec3(.21,.61,1.)*exp(-line*7.);
     c+=vec3(1.,.51,.27)*max(0.,R.x)*exp(-line*57.);
     c+=vec3(.04,.15,.32)*smoothstep(-.09,.33,R.y);
   }
   float nozzle=exp(-5.*abs(abs(p.x)-1.087))*smoothstep(.71,1.81,p.z);
   c+=vec3(.03,.44,.99)*gain*.534*nozzle;
   c+=vec3(1.,.284,.04)*(warm*.48+collision*1.15)*max(.04,.5+.5*N.x);
   if(material>1.2){
      c=material*tone;
      if(material>5.)c*=.57+gain;
      if(tone.r>.9&&tone.b<.16)c*=.18+.82*pow(max(0.,cos(clock*5.0)),4.);
   }else{
      c+=alert*(.15+.09*cos(clock*13.))*vec3(1.,.04,.008)*(.15+fresnel);
   }
   gl_FragColor=vec4(c,1.);
 }
`

function build(grid) {
  const pts = [],
    norm = [],
    paint = [],
    mount = []
  const a = V(),
    b = V(),
    o = V()
  let hinge = 0
  function tri(p, q, r, c) {
    o.fromArray(p)
    a.fromArray(q).sub(o)
    b.fromArray(r).sub(o)
    const d = a.cross(b)
    if (d.lengthSq() < 1e-17) return
    d.normalize()
    pts.push(...p, ...q, ...r)
    for (let i = 0; i < 3; i++) {
      norm.push(...d)
      paint.push(...c)
      mount.push(hinge, 0.015, 0)
    }
  }
  function side(x, y, z, w, h, slope = 0.26) {
    if (!slope)
      return [
        [x + w, y - h, z],
        [x + w, y + h, z],
        [x - w, y + h, z],
        [x - w, y - h, z],
      ]
    return [
      [1, -1 + slope],
      [1, 1 - slope],
      [1 - slope, 1],
      [-1 + slope, 1],
      [-1, 1 - slope],
      [-1, -1 + slope],
      [-1 + slope, -1],
      [1 - slope, -1],
    ].map(([a, b]) => [x + w * a, y + h * b, z])
  }
  function ring(x, y, z, r, points = 28) {
    return Array.from({ length: points }, (_, i) => [
      x + r * Math.cos((tau * i) / points),
      y + r * Math.sin((tau * i) / points),
      z,
    ])
  }
  function connect(a, b, c, cap = true) {
    if (grid && c[3] <= 1) addSection(grid, 3, a, b)
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length
      tri(a[i], a[j], b[i], c)
      tri(a[j], b[j], b[i], c)
      if (i > 0 && j && cap) {
        tri(a[0], a[j], a[i], c)
        tri(b[0], b[i], b[j], c)
      }
    }
  }
  const panel = (a, b, c, bevel = 0.27) => connect(side(...a, bevel), side(...b, bevel), c)
  const plate = (x, y, z, w, h, l, color, bevel = 0) =>
    panel([x, y, z - l / 2, w / 2, h / 2], [x, y, z + l / 2, w / 2, h / 2], color, bevel)
  const tube = (x, y, z, a, b, r, s, c, cap = true) =>
    connect(ring(x, y, z + a, r), ring(x, y, z + b, s), c, cap)
  const motor = (x, y, z, r) => {
    const nozzle = (a, b, r0, r1, c, cap) => tube(x, y, z, a * r, b * r, r * r0, r * r1, c, cap)
    nozzle(-4.2, -2.7, 0.76, 1.15, alloy)
    nozzle(-2.72, -1.2, 1.15, 1.07, charcoal)
    nozzle(-2.6, -2.21, 1.18, 1.18, shell)
    nozzle(-2.27, -2.14, 1.2, 1.2, orange)
    nozzle(-2.07, -1.98, 1.145, 1.145, aqua)
    nozzle(-1.95, -1.22, 1.165, 1.19, porcelain)
    nozzle(-1.26, -1.14, 1.22, 1.18, soot)
    nozzle(-1.18, -0.73, 1.13, 1.09, alloy)
    nozzle(-0.78, -0.68, 1.12, 1.12, orange)
    nozzle(-0.67, -0.12, 1.07, 0.96, charcoal)
    nozzle(-0.15, 0, 1.022, 1.034, alloy)
    nozzle(0.001, 0.016, 0.99, 0.98, soot)
    nozzle(0.016, 0.028, 0.925, 0.925, throat)
    nozzle(0.028, 0.033, 0.85, 0.86, charcoal)
    nozzle(0.034, 0.04, 0.79, 0.79, aqua)
    nozzle(0.046, 0.05, 0.656, 0.656, throat)
    nozzle(0.053, 0.057, 0.465, 0.465, jet)
    for (let i = 0; i < 20; i++) {
      const sx = Math.sin((i * tau) / 20),
        sy = Math.cos((i * tau) / 20)
      plate(
        x + sx * 1.145 * r,
        y + sy * 1.145 * r,
        z - r * 1.49,
        r * 0.073,
        r * 0.091,
        r * 1.36,
        i % 4 === 0 ? gold : alloy,
      )
      plate(
        x + sx * 0.927 * r,
        y + sy * 0.927 * r,
        z + 0.04 * r,
        r * 0.062,
        r * 0.069,
        r * 0.094,
        i % 2 ? alloy : soot,
      )
      plate(x + sx * 1.04 * r, y + sy * 1.04 * r, z - 0.33 * r, r * 0.073, r * 0.091, r * 0.426, charcoal)
    }
  }
  // Pressurized cabin and a long, dark observation canopy.
  panel([0, 0.004, -2.85, 0.052, 0.061], [0, -0.028, -1.68, 0.32, 0.235], pearl)
  panel([0, -0.035, -1.71, 0.33, 0.24], [0, -0.04, -0.23, 0.64, 0.34], porcelain)
  panel([0, 0.003, -0.25, 0.643, 0.38], [0, -0.031, 1.16, 0.47, 0.312], alloy)
  panel([0, 0.025, 1.153, 0.491, 0.304], [0, 0.035, 1.942, 0.234, 0.18], shell)
  panel([0, -0.211, -2.05, 0.23, 0.09], [0, -0.272, 0.82, 0.42, 0.209], charcoal)
  panel([0, 0.139, -2.08, 0.175, 0.046], [0, 0.328, -0.75, 0.349, 0.238], alloy)
  panel([0, 0.16, -2.09, 0.136, 0.044], [0, 0.377, -0.75, 0.315, 0.214], canopy, 0.44)
  panel([0, 0.377, -0.755, 0.315, 0.214], [0, 0.336, -0.39, 0.277, 0.141], canopy, 0.44)
  panel([0, 0.35, -0.405, 0.34, 0.155], [0, 0.277, 0.16, 0.39, 0.133], pearl)
  panel([0, 0.249, -0.12, 0.367, 0.141], [0, 0.249, 1.134, 0.312, 0.116], charcoal)
  panel([0, 0.326, 0.096, 0.114, 0.098], [0, 0.335, 1.565, 0.104, 0.045], orange)
  plate(0, 0.091, -2.12, 0.058, 0.186, 0.39, orange)
  plate(0, 0.395, 0.893, 0.064, 0.053, 0.83, alloy)
  plate(0, 0.061, 1.941, 0.293, 0.16, 0.058, charcoal, 0.24)
  plate(0, 0.071, 1.971, 0.207, 0.078, 0.012, bulb, 0.21)
  motor(0, -0.125, 1.947, 0.144)
  for (const s of [-1, 1]) {
    const sym = (x, y, z, w, h, l, c, b) => plate(s * x, y, z, w, h, l, c, b)
    const strut = (x, y, z, w, h, X, Y, Z, W, H, c, b) =>
      panel([x * s, y, z, w, h], [X * s, Y, Z, W, H], c, b)
    // Interlocked shoulder armor.
    strut(0.245, -0.045, -2.27, 0.064, 0.11, 0.532, -0.069, -0.53, 0.25, 0.255, shell)
    strut(0.441, 0.047, -1.67, 0.048, 0.038, 0.77, 0.105, -0.8, 0.138, 0.107, orange)
    strut(0.274, 0.048, -2.16, 0.021, 0.044, 0.451, 0.175, -0.873, 0.094, 0.065, pearl)
    strut(0.52, 0.116, -0.89, 0.17, 0.142, 0.8, 0.114, 0.45, 0.346, 0.19, porcelain)
    strut(0.351, 0.281, -0.566, 0.07, 0.123, 0.462, 0.23, 0.605, 0.164, 0.137, pearl)
    strut(0.32, 0.226, 0.535, 0.141, 0.148, 0.355, 0.136, 1.61, 0.087, 0.107, porcelain)
    strut(0.442, 0.277, 0.63, 0.043, 0.047, 0.412, 0.27, 0.831, 0.062, 0.041, orange)
    strut(0.568, -0.025, -1.3, 0.03, 0.053, 1.022, 0.012, -0.16, 0.471, 0.18, alloy)
    strut(0.883, -0.03, -0.29, 0.484, 0.16, 1.371, -0.065, 1.52, 0.62, 0.112, charcoal)
    strut(0.871, -0.111, -0.47, 0.467, 0.068, 1.32, -0.179, 1.32, 0.478, 0.065, shell)
    sym(0.65, 0.066, 0.84, 0.31, 0.291, 1.2, alloy, 0.32)
    sym(0.662, 0.049, 0.813, 0.135, 0.32, 0.74, charcoal, 0.22)
    for (let j = 0; j < 9; j++)
      sym(0.665, 0.225, 0.34 + j * 0.105, 0.165, 0.041, 0.052, j % 3 === 0 ? gold : porcelain)
    // Engine housings.
    strut(1.015, 0.032, -1.296, 0.05, 0.036, 1.08, 0.018, 0.07, 0.317, 0.307, porcelain)
    strut(1.025, 0.08, -1.129, 0.048, 0.041, 1.09, 0.152, 0.151, 0.217, 0.212, alloy)
    sym(1.086, 0.033, 0.697, 0.714, 0.695, 1.22, charcoal, 0.39)
    sym(1.09, 0.219, 0.44, 0.43, 0.331, 0.94, pearl, 0.32)
    sym(1.09, 0.38, 0.38, 0.193, 0.053, 0.76, orange)
    sym(1.09, 0.384, 0.66, 0.217, 0.08, 0.075, alloy)
    sym(1.09, 0.398, 0.46, 0.074, 0.04, 0.47, gold)
    sym(1.09, 0.216, 1.199, 0.51, 0.342, 0.915, porcelain, 0.34)
    sym(1.09, 0.336, 1.069, 0.31, 0.126, 0.451, soot, 0.13)
    for (let i = 0; i < 8; i++)
      sym(1.09, 0.402, 0.876 + i * 0.055, 0.272, 0.016, 0.021, i === 2 || i === 5 ? gold : alloy)
    sym(1.091, 0.312, 1.48, 0.487, 0.101, 0.091, orange, 0.23)
    motor(s * 1.09, 0.03, 1.94, 0.312)
    // Twin canted stabilizers.
    strut(1.336, 0.208, 0.44, 0.049, 0.137, 1.52, 0.475, 1.38, 0.056, 0.406, porcelain, 0.18)
    strut(1.521, 0.475, 1.38, 0.056, 0.406, 1.49, 0.525, 1.74, 0.04, 0.364, shell, 0.21)
    strut(1.47, 0.699, 1.09, 0.041, 0.057, 1.509, 0.839, 1.74, 0.05, 0.053, orange)
    sym(1.512, 0.889, 1.71, 0.052, 0.051, 0.083, red)
    sym(1.497, 0.568, 1.67, 0.079, 0.142, 0.16, alloy, 0.23)
    sym(1.493, 0.587, 1.753, 0.067, 0.058, 0.03, bulb)
    // Two independent swept arrays articulate under boost.
    hinge = s * 1.386
    strut(1.29, 0.064, -0.594, 0.062, 0.057, 2.238, -0.016, 0.82, 0.546, 0.078, shell, 0.37)
    strut(2.24, -0.013, 0.819, 0.55, 0.077, 2.361, -0.035, 1.416, 0.528, 0.068, porcelain, 0.32)
    strut(1.36, 0.047, -0.413, 0.12, 0.079, 1.998, 0.003, 0.987, 0.336, 0.128, pearl)
    strut(1.602, 0.062, 0.078, 0.12, 0.079, 2.22, 0.055, 1.21, 0.089, 0.092, orange)
    strut(1.41, 0.093, -0.684, 0.064, 0.031, 2.76, 0.034, 0.968, 0.122, 0.091, charcoal)
    strut(1.41, 0.114, -0.669, 0.033, 0.021, 2.756, 0.127, 0.963, 0.09, 0.038, pearl)
    sym(2.79, -0.003, 1.117, 0.154, 0.161, 0.82, orange, 0.21)
    sym(2.79, 0.033, 1.48, 0.188, 0.174, 0.172, alloy, 0.21)
    sym(2.79, 0.045, 1.586, 0.098, 0.07, 0.069, s === 1 ? mint : red, 0.21)
    sym(2.225, -0.009, 1.416, 0.846, 0.141, 0.09, soot, 0.15)
    sym(2.219, 0.011, 1.468, 0.743, 0.052, 0.022, aqua)
    for (let j = 0; j < 6; j++) {
      sym(1.831 + j * 0.117, -0.049, 1.467, 0.034, 0.079, 0.047, alloy)
      sym(1.957 + j * 0.11, 0.083, 1.192, 0.046, 0.023, 0.178, j === 4 ? charcoal : alloy)
    }
    strut(1.632, -0.097, 0.211, 0.082, 0.132, 1.846, -0.161, 1.48, 0.174, 0.141, alloy)
    sym(1.87, -0.165, 1.488, 0.304, 0.198, 0.45, charcoal, 0.4)
    sym(1.875, -0.168, 1.719, 0.234, 0.049, 0.028, bulb)
    hinge = 0
    for (let k = 0; k < 12; k++) {
      sym(0.216, 0.392, 0.129 + k * 0.076, 0.087, 0.021, 0.037, k % 4 === 0 ? aqua : alloy)
      sym(0.735, -0.147, 0.062 + k * 0.104, 0.164, 0.261, 0.061, k % 3 === 0 ? alloy : soot)
    }
    sym(0.534, 0.269, 0.062, 0.086, 0.161, 0.129, orange, 0.25)
    sym(0.515, 0.234, 0.05, 0.218, 0.07, 0.305, alloy)
    sym(0.698, 0.253, 0.03, 0.085, 0.046, 0.187, canopy)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(norm, 3))
  g.setAttribute('coating', new T.Float32BufferAttribute(paint, 4))
  g.setAttribute('joint', new T.Float32BufferAttribute(mount, 3))
  return g
}
// The relay and the skiff share solar highlights, hull paneling and running lights.
export function hullMaterial(u) {
  const values = {
    ...u.u,
    player: scalar(0),
    folding: scalar(0),
    lean: scalar(0),
    gain: scalar(0),
    collision: scalar(0),
    alert: scalar(0),
    warm: scalar(0),
  }
  return shader(VS, FS, values, { side: T.DoubleSide })
}
export class Skiff {
  constructor(u) {
    this.u = u
    const coating = hullMaterial(u)
    this.values = coating.uniforms
    const grid = u.u.hullGrid.value
    this.values.player.value = 1
    const mesh = new T.Mesh(build(grid.skiffFilled ? null : grid), coating)
    if (!grid.skiffFilled) {
      grid.skiffFilled = true
      grid.needsUpdate = true
    }
    this.mesh = put(u.scene, mesh, 1)
    this.mesh.visible = false
    this.point = V()
    this.next = V()
    this.base = V()
    this.ps = V()
    this.fwd = V()
    this.exhaust = V()
  }
  show(pos, q, scale, boost, lean = 0, hit = 0, damage = 0, warm = 0) {
    const m = this.mesh,
      v = this.values,
      l = this.u.lights
    const now = this.u.t
    m.visible = true
    m.position.copy(pos)
    m.quaternion.copy(q)
    m.scale.setScalar(scale)
    v.gain.value = 0.57 + boost * 1.22
    v.folding.value = boost
    v.lean.value = lean
    v.collision.value = hit
    v.alert.value = damage
    v.warm.value = warm
    const stem = this.fwd.set(0, 0, 1).applyQuaternion(q)
    for (const s of [-1, 0, 1]) {
      const n = s ? 0.31 : 0.14
      const point = this.point
        .set(s * 1.09, s ? 0.03 : -0.125, 1.975)
        .multiplyScalar(scale)
        .applyQuaternion(q)
        .add(pos)
      const p = 1 + 0.057 * Math.cos(now * 42 + s * 7)
      const a = n * scale * p
      const strength = 1.35 + boost * 1.7
      l.light(point, a * 4.3, CYAN, 0.64 * strength)
      l.light(point, a * 8.3, SKY, 0.72 * strength, 3)
      const len = scale * (s ? 1 : 0.86) * (1.61 + boost * 3.4)
      const end = this.next.copy(point).addScaledVector(stem, len * p * 1.12)
      l.line(point, end, a * 1.17, engineBlue, 1.57 * strength, 0.007, 0, 1)
      const b = this.base.copy(point).addScaledVector(stem, len * 0.75)
      l.line(point, b, a * 0.69, SILK, 0.84 * strength, 0.001, 0, 1)
      for (let j = 0; j < 5; j++) {
        const ang = (tau * j) / 5
        b.copy(point).addScaledVector(stem, len * (0.1 + (j % 3) * 0.23))
        b.x += a * Math.cos(ang) * 0.46
        b.y += a * Math.sin(ang) * 0.46
        l.line(b, end, a * 0.164, engineBlue, 0.62 * strength, 0.001, 0, 1)
      }
    }
  }
  hide() {
    this.mesh.visible = false
  }
}
