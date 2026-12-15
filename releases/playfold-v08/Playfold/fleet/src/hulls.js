import * as T from 'three'
import { hullVolume, addSection, armorSurface } from './plating.js'
import { V, noise, put, tau, shader, addBlend, scalar, lightDir, clamp } from './math.js'

// Unit length is ten. The nose points down local -Z.
// Separate meshes use the same hardpoints, so changing LOD cannot move the engine lights.
const armor = [0.43, 0.5, 0.57, 0],
  white = [0.76, 0.8, 0.79, 0],
  titan = [0.22, 0.273, 0.325, 0],
  dark = [0.073, 0.092, 0.116, 0],
  black = [0.026, 0.04, 0.055, 0]
const hot = [1, 0.313, 0.027, 0],
  glass = [0.062, 0.105, 0.155, 0]
const cold = [0.38, 0.79, 1, 1.6],
  ice = [0.47, 0.94, 1, 6.5],
  warm = [1, 0.34, 0.035, 2.1],
  red = [1, 0.025, 0.008, 3.2]
function hardpoints(type) {
  if (type === 1)
    return [
      [-0.74, 0.09, 4.32, 0.36],
      [0.74, 0.09, 4.32, 0.36],
      [0, -0.22, 4.16, 0.23],
    ]
  if (type === 2)
    return [
      [0, 0.04, 4.44, 0.45],
      [-0.87, 0, 3.83, 0.24],
      [0.87, 0, 3.83, 0.24],
    ]
  return [
    [-0.68, 0.035, 4.38, 0.36],
    [0.68, 0.035, 4.38, 0.36],
    [-0.25, -0.28, 4.26, 0.205],
    [0.25, -0.28, 4.26, 0.205],
  ]
}
function model(type, lod, grid) {
  const rnd = noise(333 + type * 83),
    pts = [],
    norms = [],
    colors = []
  const va = V(),
    vb = V()
  function tri(a, b, c, tone) {
    va.fromArray(b)
    vb.fromArray(a)
    va.sub(vb)
    vb.set(c[0] - a[0], c[1] - a[1], c[2] - a[2])
    va.cross(vb).normalize()
    pts.push(...a, ...b, ...c)
    for (let k = 0; k < 3; k++) {
      norms.push(va.x, va.y, va.z)
      colors.push(...tone)
    }
  }
  function quad(a, b, c, d, tone) {
    tri(a, b, c, tone)
    tri(a, c, d, tone)
  }
  function section(x, y, z, w, h, angle = 0, segments = 8) {
    const ring = []
    if (segments !== 8) {
      for (let i = 0; i < segments; i++)
        ring.push([x + w * Math.cos((tau * i) / segments), y + h * Math.sin((tau * i) / segments), z])
    } else {
      const c = angle
      for (const [dx, dy] of [
        [1, -1 + c],
        [1, 1 - c],
        [1 - c, 1],
        [-1 + c, 1],
        [-1, 1 - c],
        [-1, -1 + c],
        [-1 + c, -1],
        [1 - c, -1],
      ]) {
        if (c === 0 && ring.length && ring.at(-1)[0] === x + dx * w && ring.at(-1)[1] === y + dy * h) continue
        ring.push([x + dx * w, y + dy * h, z])
      }
      if (!angle) ring.pop()
    }
    return ring
  }
  const skin = (a, b, caps, color) => {
    if (lod === 2 && color[3] < 1) addSection(grid, type, a, b)
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length
      quad(a[i], a[j], b[j], b[i], color)
      if (i > 0 && j > 0 && caps) {
        tri(a[0], a[j], a[i], color)
        tri(b[0], b[i], b[j], color)
      }
    }
  }
  function box(x, y, z, w, h, d, col, bevel = 0) {
    skin(
      section(x, y, z - d / 2, w / 2, h / 2, bevel),
      section(x, y, z + d / 2, w / 2, h / 2, bevel),
      true,
      col,
    )
  }
  function hull(a, b, col, c = 0.36) {
    skin(section(...a, c), section(...b, c), true, col)
  }
  function nozzle(x, y, z, r, detail) {
    const n = detail > 1 ? 16 : detail ? 10 : 6
    const jet = (a, b, c, d, col, shut = true) =>
      skin(section(x, y, z + a, c * r, c * r, 0, n), section(x, y, z + b, d * r, d * r, 0, n), shut, col)
    if (detail) {
      jet(-0.74, -0.22, 1.32, 1.06, black)
      jet(-0.35, -0.19, 1.16, 1.09, armor)
      jet(-0.19, 0.02, 0.91, 1.03, dark)
      jet(-0.02, 0.045, 1.02, 1.035, titan)
      if (detail > 1) {
        jet(-0.38, -0.345, 1.18, 1.18, hot)
        for (let k = 0; k < 12; k++) {
          const a = (tau * k) / 12
          box(
            x + Math.cos(a) * r * 1.124,
            y + Math.sin(a) * r * 1.124,
            z - 0.37,
            r * 0.16,
            r * 0.16,
            0.48,
            titan,
          )
        }
      }
    }
    jet(0.04, 0.05, 0.855, 0.855, cold)
    if (detail > 0) {
      jet(0.051, 0.057, 0.75, 0.75, ice)
      jet(0.058, 0.061, 0.57, 0.57, glass)
      jet(0.062, 0.067, 0.51, 0.51, ice)
    }
  }
  if (!lod) {
    hull([0, 0.08, -5.1, 0.24, 0.18], [0, 0, 1.7, 1, 0.55], titan)
    hull([0, 0, 1.5, 1, 0.55], [0, 0, 4.22, 0.89, 0.43], dark)
    box(0, 0.41, -0.18, 0.73, 0.28, 4.7, armor)
    for (const x of [-0.53, 0.53]) box(x, 0, 4.31, 0.53, 0.41, 0.08, cold)
  } else {
    const main = type === 1 ? white : armor
    const side = type === 2 ? armor : titan
    hull([0, 0.06, -5.5, 0.095, 0.105], [0, 0.07, -3.3, 0.56, 0.31], main)
    hull([0, 0.07, -3.32, 0.56, 0.31], [0, 0, -1, 0.78, 0.445], titan)
    hull([0, 0, -1.22, 0.74, 0.445], [0, -0.03, 3.6, 0.85, 0.54], dark)
    box(0, -0.05, 3.43, 1.82, 1.0, 1.18, dark, 0.25)
    box(0, 0.395, 0.43, 0.97, 0.31, 4.65, main, 0.28)
    hull([0, 0.53, 1.37, 0.29, 0.08], [0, 0.65, 2.14, 0.47, 0.25], titan)
    box(0, 0.63, 2.71, 0.81, 0.49, 1.24, main, 0.18)
    box(0, 0.79, 2.31, 0.88, 0.12, 0.61, glass, 0.2)
    box(0, 0.882, 2.72, 0.49, 0.14, 0.92, white)
    hull([0, -0.36, -1.73, 0.45, 0.11], [0, -0.52, 3.58, 0.56, 0.16], side)
    for (const s of [-1, 1]) {
      const x = s * (type === 1 ? 0.79 : 0.67)
      const bow = type === 1 ? -4.68 : type === 2 ? -2.82 : -3.94
      hull([s * 0.43, 0.05, bow, 0.15, 0.19], [x, 0, -0.92, 0.31, 0.36], main)
      box(x, 0, 0.77, 0.61, 0.688, 3.62, black, 0.21)
      const wing = type === 2 ? 1.57 : type === 1 ? 1.34 : 1.13
      hull([x, 0, -0.12, 0.32, 0.23], [s * wing, 0, 2.48, 0.41, 0.18], side, 0.18)
      hull([s * wing, 0, 2.47, 0.41, 0.18], [x, 0.04, 3.73, 0.33, 0.23], armor, 0.17)
      hull([x, 0, 1.33, 0.3, 0.34], [x, 0, 2.47, 0.463, 0.46], main)
      box(x, 0, 3.04, 0.895, 0.95, 1.27, side, 0.265)
      box(x, 0.038, 3.39, 0.917, 0.937, 0.23, hot, 0.25)
      box(s * 0.45, 0.22, -1.55, 0.28, 0.285, 2.83, main, 0.17)
      box(s * 0.17, 0.337, -2.96, 0.136, 0.097, 1.08, titan)
      box(s * 0.845, 0.224, 0.157, 0.19, 0.23, 2.3, main, 0.23)
      box(s * 0.99, 0.055, 0.26, 0.033, 0.083, 1.77, cold)
      box(s * 0.61, -0.26, -1.06, 0.165, 0.1, 1.71, titan)
      box(s * 0.57, 0.375, 2.64, 0.55, 0.2, 0.21, hot)
      box(s * 0.68, 0.47, 3.24, 0.31, 0.081, 0.85, armor)
      if (lod > 1) {
        // Articulated radiator blades and thermal strips.
        box(s * wing, 0.194, 2.38, 0.12, 0.066, 0.8, black)
        for (let i = 0; i < 8; i++) {
          const z = 2.09 + i * 0.077
          box(s * wing, 0.23, z, 0.23, 0.04, 0.034, i % 4 === 0 ? hot : titan)
        }
        box(s * (wing + 0.388), 0.0, 2.49, 0.069, 0.11, 0.182, s > 0 ? red : ice)
        for (let i = 0; i < 14; i++) {
          const z = -1.02 + i * 0.165
          box(s * 0.96, -0.119, z, 0.117, 0.179, 0.081, i % 5 === 1 ? hot : titan)
          box(s * 0.653, 0.36, z, 0.25, 0.05, 0.125, i === 4 ? hot : rnd() > 0.5 ? titan : dark)
        }
        box(s * 0.968, 0.224, 0.26, 0.064, 0.124, 1.98, black)
        for (let i = 0; i < 17; i++) {
          const z = -0.64 + i * 0.113
          box(s * 1.002, 0.235, z, 0.018, 0.045, 0.081, rnd() > 0.51 ? cold : glass)
        }
        for (let i = 0; i < 12; i++) {
          const z = -2.32 + i * 0.132
          box(s * (0.84 + (z + 2.32) * 0.087), -0.014, z, 0.083, 0.14, 0.086, i === 5 ? white : titan)
        }
        box(x, 0.463, 2.953, 0.588, 0.025, 0.61, black)
        for (let i = 0; i < 9; i++)
          box(x, 0.489, 2.7 + i * 0.058, 0.533, 0.036, 0.025, i % 4 === 0 ? warm : armor)
        box(x + s * 0.422, 0.04, 3.04, 0.082, 0.19, 0.69, black)
        for (let i = 0; i < 6; i++) box(x + s * 0.467, 0.09, 2.8 + i * 0.094, 0.015, 0.048, 0.07, warm)
        box(s * 0.271, 0.926, 2.71, 0.046, 0.13, 0.38, dark)
        box(s * 0.23, 1.08, 2.68, 0.039, 0.46, 0.037, white)
        box(s * 0.23, 1.322, 2.68, 0.025, 0.031, 0.024, red)
        box(s * 0.2, 0.389, -2.65, 0.125, 0.031, 0.45, black)
        box(s * 0.38, 0.6, 1.5, 0.05, 0.075, 1.87, warm)
        box(s * 0.53, 0.342, -1.22, 0.2, 0.032, 0.23, hot)
        box(s * 0.66, 0.02, -3.13, 0.055, 0.07, 0.51, dark)
        box(s * 0.25, 0.303, -3.66, 0.18, 0.054, 0.205, hot)
        for (let i = 0; i < 5; i++) box(s * 0.808, -0.443, 0.35 + i * 0.197, 0.115, 0.172, 0.094, armor)
        const strand = type === 2 ? 3 : 2
        for (let i = 0; i < strand; i++)
          box(s * (0.19 + i * 0.084), 0.12, -4.58, 0.039, 0.05, 1.3 - i * 0.32, titan)
        box(s * 0.516, -0.44, 2.082, 0.23, 0.12, 0.5, hot)
        box(s * 0.17, 0.98, 2.552, 0.132, 0.056, 0.182, glass)
      }
    }
    if (lod > 1) {
      box(0, 0.558, 0.13, 0.793, 0.044, 2.86, titan)
      box(0, 0.583, 0.158, 0.266, 0.026, 2.2, dark)
      for (let j = 0; j < 26; j++) {
        const z = -1.125 + j * 0.104
        box(
          (rnd() - 0.5) * 0.058,
          0.603,
          z,
          rnd() * 0.19 + 0.034,
          0.061 + rnd() * 0.062,
          0.079,
          rnd() > 0.6 ? dark : armor,
        )
      }
      for (let s = -1; s <= 1; s += 2) {
        let z = -1.27
        for (let j = 0; j < 7; j++) {
          const d = 0.13 + 0.4 * rnd()
          box(s * 0.314, 0.584, z + d / 2, 0.16, 0.035 + rnd() * 0.025, d - 0.032, j === 2 ? hot : main)
          z += d
        }
      }
      box(0, 0.94, 2.5, 0.71, 0.152, 0.19, armor, 0.16)
      box(0, 0.894, 3.12, 0.219, 0.125, 0.83, titan)
      box(0.064, 1.14, 3.18, 0.032, 0.57, 0.03, dark)
      box(0.064, 1.43, 3.18, 0.032, 0.044, 0.03, red)
      box(0, 0.498, 3.59, 1.3, 0.081, 0.22, armor)
      box(0, 0.326, -3.88, 0.085, 0.08, 0.72, white)
      box(0, 0.184, -4.62, 0.12, 0.097, 0.8, dark)
    }
    for (const a of hardpoints(type)) nozzle(...a, lod)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(norms, 3))
  g.setAttribute('coat', new T.Float32BufferAttribute(colors, 4))
  const meta = new T.InstancedBufferAttribute(new Float32Array(2100 * 4), 4)
  meta.setUsage(T.DynamicDrawUsage)
  g.setAttribute('condition', meta)
  return g
}
const shipV = `
uniform vec3 sun;
varying vec3 axis;
varying vec3 key;
attribute vec4 coat;
attribute vec4 condition;
varying vec4 finish;
varying vec3 n;
varying vec3 loc;
varying vec3 view;
varying vec3 world;
varying vec4 state;
void main(){
  vec4 wp=instanceMatrix*vec4(position,1.);
  vec4 vp=viewMatrix*wp;
  gl_Position=projectionMatrix*vp;
  n=normalize(mat3(instanceMatrix)*normal);
  finish=coat;
  axis=normal;
  key=normalize(sun*mat3(instanceMatrix));
  loc=position;
  world=wp.xyz;
  view=cameraPosition-wp.xyz;
  state=condition;
}`
const shipF = `
${armorSurface}
varying vec3 axis;
varying vec3 key;
uniform vec3 sun;
uniform float clock;
uniform vec3 flashes[5];
uniform float flashEnergy[5];
varying vec4 finish;
varying vec3 n;
varying vec3 loc;
varying vec3 view;
varying vec3 world;
varying vec4 state;
float hash(vec2 p) {
  vec3 a=fract(vec3(p.xyx)*vec3(.109,.097,.198));
  a+=dot(a,a.yzx+33.);
  return fract((a.x+a.y)*a.z);
}
void main(){
 vec3 N=normalize(n);
 vec3 V=normalize(view);
 vec3 base=finish.rgb;
 float sig=state.y;
 float f=pow(1.-abs(clamp(dot(N,V),-1.,1.)),3.);
 float light=max(0.,dot(N,sun));
 vec3 hemi=mix(vec3(.024,.041,.082),vec3(.092,.144,.22),N.y*.5+.5);
 float spec=pow(max(0.,dot(normalize(sun+V),N)),78.);
 vec3 l=hemi+vec3(.812,.743,.62)*light+vec3(.196,.352,.62)*pow(max(0.,dot(N,normalize(vec3(.48,.33,-.8)))),3.);
 for(int i=0;i<5;i++){
   vec3 path=flashes[i]-world;
   l+=vec3(1.,.28,.052)*max(.12,dot(normalize(path),N))*flashEnergy[i]/(1.+.046*dot(path,path));
 }
 vec3 hull=base*base;
 vec2 uv=deck(loc,axis);
 float footprint=max(length(dFdx(loc)),length(dFdy(loc)));
 float detail=1.-smoothstep(.018,.125,footprint);
 float ao=1.;
 vec3 bounce=vec3(0.);
 if(state.w>1.5 && finish.a<.1 && detail>0.){
    ao=mix(1.,occlusion(loc,axis,key,int(state.z+.5)),detail);
    hull=enamel(uv,footprint,hull,detail);
    // Surface facing the gas giant, exposed steel on the edges of the armour.
    vec3 R=reflect(-V,N);
    float hotRim=pow(max(0.,dot(R,normalize(vec3(.67,.24,-.58)))),16.);
    bounce=(vec3(.35,.204,.09)*hotRim+vec3(.032,.079,.136)*max(0.,R.y))*(.14+.99*f)*detail;
    // Narrow, recessed rows of observation lights run along the forward hull.
    float side=abs(axis.x);
    vec2 port=vec2((loc.z+.13)*23.,(loc.y-.016)*33.);
    vec2 g=abs(fract(port)-.5);
    float w=min(.38,footprint*12.);
    float louver=(1.-smoothstep(.16,.224+w,g.x))*(1.-smoothstep(.135,.2+w,g.y));
    float reach=smoothstep(-4.91,-4.34,loc.z)*(1.-smoothstep(-1.58,-1.25,loc.z));
    float row=step(0.,port.y)*step(port.y,1.96)*step(.86,side)*reach;
    float on=hash(floor(port));
    bounce+=mix(vec3(.8,.38,.097),vec3(.41,.82,1.25),step(.46,on))*louver*row*step(.31,on)*(1.-smoothstep(.017,.044,footprint));
 }
 vec3 c=(hull*l+spec*vec3(1.,.82,.64)*.88+bounce)*ao;
 c+=vec3(.034,.069,.14)*f*(.5+light)*ao;
 float engineGlow=smoothstep(3.41,4.41,loc.z)*max(.15,N.z);
 c+=vec3(.022,.114,.26)*engineGlow*(.28+.72*f)*state.x;
 if(finish.a>.01) c=finish.rgb*finish.a*((finish.a>4.)?state.x:.8);
 c+=vec3(.015,.48,.93)*sig*.42*(f+.06);
 gl_FragColor=vec4(c,1.);
}`

const engineV = `
attribute vec4 values;
uniform float height;
varying float lit;
varying float dia;
void main(){
 vec4 mv=modelViewMatrix*vec4(position,1.);
 gl_Position=projectionMatrix*mv;
 float diameter=values.x*height*projectionMatrix[1][1]/max(.1,-mv.z);
 gl_PointSize=clamp(diameter*2.5,2.,128.);
 dia=diameter;
 lit=values.y*(.16+.84*smoothstep(.06,1.7,diameter))*values.z;
 if(mv.z>=-.1)gl_PointSize=0.;
}
`
const engineF = `
 varying float lit;
 varying float dia;
 void main(){
   vec2 dx=2.*gl_PointCoord-1.;
   float r=length(dx);
   float g=exp(-r*r*8.)*.164+exp(-r*r*28.)*.6+exp(-r*r*149.)*2.2;
   g+=exp(-abs(dx.y)*28.-dx.x*dx.x*6.)*.24;
   vec3 c=mix(vec3(.037,.32,1.),vec3(.43,.812,1.),1.-smoothstep(.0,.34,r));
   gl_FragColor=vec4(c*g*lit,1.);
 }`
const quantity = 2150
export class Foundry {
  constructor(scene, uniforms) {
    uniforms.hullGrid = scalar(hullVolume())
    const steel = shader(shipV, shipF, uniforms)
    this.batches = []
    this.cam = V()
    this.tips = [hardpoints(0), hardpoints(1), hardpoints(2)]
    this.p = V()
    this.mat = new T.Matrix4()
    this.size = V()
    this.cull = V()
    this.fwd = V()
    this.eye = V()
    this.identity = new T.Matrix4()
    this.mirrors = []
    for (let l = 0; l < 3; l++) {
      for (let t = 0; t < 3; t++) {
        const mesh = put(scene, new T.InstancedMesh(model(t, l, uniforms.hullGrid.value), steel, 2100))
        mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
        this.batches.push(mesh)
      }
    }
    const parts = new T.BufferGeometry()
    const field = (n, dim) => {
      const attr = new T.BufferAttribute(new Float32Array(quantity * 4 * dim), dim)
      attr.setUsage(T.DynamicDrawUsage)
      parts.setAttribute(n, attr)
      return attr
    }
    this.lights = field('position', 3)
    this.level = field('values', 4)
    this.sprite = put(scene, new T.Points(parts, shader(engineV, engineF, uniforms, { ...addBlend })), 2)
  }
  begin(camera, uniforms, level) {
    this.levelIndex = level
    this.camera = camera
    this.factor = uniforms.height.value * camera.projectionMatrix.elements[5]
    this.identity.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.cam.copy(camera.position)
    this.n = 0
    this.count = 0
    this.heavy = 0
    this.medium = 0
    for (const m of this.batches) m.count = 0
  }
  light(x, y, z, r, glow, eff) {
    this.lights.setXYZ(this.n, x, y, z)
    this.level.setXYZW(this.n, r, glow, eff, 1)
    this.n++
  }
  place(type, pos, quaternion, length, boost = 1, sig = 0, hero = false) {
    const distance = Math.max(0.005, this.cam.distanceTo(pos))
    const span = length / distance
    const a = this.cull.copy(pos).applyMatrix4(this.identity)
    if (
      distance > length &&
      (Math.abs(a.x) > 1.25 + span || Math.abs(a.y) > 1.3 + span || a.z > 1.001 || a.z < -0.1)
    )
      return
    const px = span * this.factor * 0.5
    const lod =
      (hero || px > (this.levelIndex === 0 ? 137 : 90)) && this.heavy < (this.levelIndex === 0 ? 9 : 28)
        ? 2
        : px > (this.levelIndex === 0 ? 46 : 25) && this.medium < 248
          ? 1
          : 0
    if (lod === 2) this.heavy++
    if (lod === 1) this.medium++
    const m = this.batches[lod * 3 + (lod ? type : 0)]
    const k = length * 0.1
    this.mat.compose(pos, quaternion, this.size.setScalar(k))
    m.setMatrixAt(m.count, this.mat)
    m.geometry.attributes.condition.setXYZW(m.count, boost, sig, type, lod)
    m.count++
    this.count++
    const effectiveness = this.fwd
      .set(0, 0, 1)
      .applyQuaternion(quaternion)
      .dot(this.eye.copy(this.cam).sub(pos).normalize())
    const eff = clamp((effectiveness + 0.09) * 1.19)
    if (eff <= 0) return
    if (!lod) {
      const v = this.p.copy(pos).addScaledVector(this.fwd, 4.46 * k)
      this.light(v.x, v.y, v.z, k * 1.06, boost, eff)
    } else {
      for (const t of this.tips[type]) {
        const v = this.p
          .set(t[0], t[1], t[2] + 0.142)
          .multiplyScalar(k)
          .applyQuaternion(quaternion)
          .add(pos)
        this.light(v.x, v.y, v.z, t[3] * 2.25 * k, boost, eff)
      }
    }
  }
  end() {
    for (const m of this.batches) {
      m.visible = !!m.count
      if (!m.visible) continue
      m.instanceMatrix.clearUpdateRanges()
      m.instanceMatrix.addUpdateRange(0, m.count * 16)
      m.instanceMatrix.needsUpdate = true
      const state = m.geometry.attributes.condition
      state.clearUpdateRanges()
      state.addUpdateRange(0, m.count * 4)
      state.needsUpdate = true
    }
    for (const x of [this.lights, this.level]) {
      x.clearUpdateRanges()
      x.addUpdateRange(0, this.n * x.itemSize)
      x.needsUpdate = true
    }
    this.sprite.geometry.setDrawRange(0, this.n)
  }
}
