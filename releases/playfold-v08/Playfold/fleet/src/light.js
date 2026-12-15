import * as T from 'three'
import { V, noise, put, shader, addBlend, tau, clamp, smooth } from './math.js'

function stream(g, name, size, count) {
  const a = new T.InstancedBufferAttribute(new Float32Array(size * count), size)
  a.setUsage(T.DynamicDrawUsage)
  g.setAttribute(name, a)
  return a
}
function billboard() {
  const g = new T.InstancedBufferGeometry()
  const plane = new T.PlaneGeometry(2, 2)
  g.setIndex(plane.index)
  g.setAttribute('position', plane.attributes.position)
  return g
}

const bandV = `
 attribute vec3 A; attribute vec3 B; attribute vec4 paint; attribute vec4 dims;
 varying vec4 detail;
 varying float ribbonWidth;
 varying vec3 color;
 void main(){
   vec3 p=(viewMatrix*vec4(A,1.)).xyz;
   vec3 q=(viewMatrix*vec4(B,1.)).xyz;
   vec3 tangent=q-p;
   vec3 wing=cross(p,tangent);
   float phase=position.x*.5+.5;
   float width=mix(dims.x,dims.y,phase);
   vec3 place=mix(p,q,phase)+normalize(wing+vec3(.000001,0.,0.))*width*position.y;
   gl_Position=projectionMatrix*vec4(place,1.);
   // Interpolate signed geometric distance, then normalize at the fragment.
   // A tapering strip otherwise shows the diagonal between its two triangles.
   ribbonWidth=width;
   detail=vec4(position.y*width,phase,dims.z,dims.w);
   color=paint.rgb*paint.a;
 }
`
const bandF = `
 varying vec4 detail;
 varying float ribbonWidth;
 varying vec3 color;
 void main(){
   float v=abs(detail.x)/max(.00001,ribbonWidth);
   float shade=.21*exp(-v*v*4.)+1.05*exp(-v*v*57.);
   float alpha=mix(1.,smoothstep(0.,.11,detail.y),detail.z)*mix(1.,1.-smoothstep(.0,1.,detail.y),detail.w);
   gl_FragColor=vec4(color*shade*alpha,1.);
 }`
const flareV = `
 attribute vec4 where;
 attribute vec4 paint;
 attribute vec4 stuff;
 varying vec4 info;
 varying vec3 color;
 varying vec2 xy;
 void main(){
   vec4 p=viewMatrix*vec4(where.xyz,1.);
   p.xy+=position.xy*where.w;
   gl_Position=projectionMatrix*p;
   xy=position.xy;
   info=stuff;
   color=paint.xyz*paint.a;
 }`
const flareF = `
 varying vec4 info;
 varying vec3 color;
 varying vec2 xy;
 float hash(vec2 p){
   vec3 k=fract(p.xyx*vec3(.1031,.11369,.13787));
   k+=dot(k,k.yzx+19.19);
   return fract((k.x+k.y)*k.z);
 }
 float value(vec2 p) {
    vec2 i=floor(p),f=fract(p);
    f*=f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
 }
 float fbm(vec2 p) {
   float n=0.;
   for(int i=0;i<4;i++){n+=value(p)*exp2(-float(i)-1.);p=mat2(1.74,1.36,-1.36,1.74)*p+3.71;}
   return n;
 }
 void main(){
   float r=length(xy);
   if(r>1.)discard;
   vec3 c=color;
   if(info.x<.5){
     float f=pow(1.-r,3.)*.26+exp(-r*r*44.)*.55+exp(-r*r*405.);
     f+=exp(-abs(xy.y)*127.-r*3.)*.81+exp(-abs(xy.x)*126.-r*9.)*.19;
     c*=f;
   }else if(info.x<1.5){
     float age=info.y;
     vec2 seed=xy*6.+info.z+vec2(0.,age*1.1);
     float vapor=fbm(seed+fbm(seed*.6)*2.5);
     float b=1.42*vapor-r*1.48-.36*age;
     float shell=pow(max(0.,b)*1.47,2.);
     float core=pow(max(0.,1.-r*(2.+3.*age)),3.)*9.*exp(-age*9.);
     c=(c*(.19*exp(-5.*r*r)+shell*1.68+core)+vec3(.72,.61,.49)*max(0.,shell-.7));
     c*=1.-smoothstep(.48,1.,r);
   }else if(info.x<2.5){
     float dr=abs(r-.86+fbm(xy*13.+info.z)*info.w);
     float f=.58*exp(-dr*48.)+1.5*exp(-dr*220.)+.14*exp(-dr*12.);
     c*=f;
   }else{
     c*=exp(-abs(xy.y)*135.-r*3.)+exp(-abs(xy.y)*48.-r*5.)*.24;
   }
   gl_FragColor=vec4(c,1.);
 }
`
export const CYAN = [0.13, 0.64, 1.22],
  SKY = [0.36, 0.84, 1.12],
  SUN = [1, 0.29, 0.037],
  EMBER = [1, 0.117, 0.01],
  FIRE = [1, 0.379, 0.071],
  SILK = [0.82, 0.94, 1],
  VIOLET = [0.48, 0.23, 1]
const radial = []
const r = noise(17813)
for (let i = 0; i < 190; i++)
  radial.push({
    dir: V(r() - 0.5, r() - 0.5, r() - 0.5).normalize(),
    speed: 0.34 + r() * 1.14,
    bright: 0.34 + 1.7 * r(),
    length: 0.01 + 0.14 * r(),
    width: 0.2 + r(),
  })
export class Lights {
  constructor(scene) {
    const g = billboard(),
      ng = 14000
    this.A = stream(g, 'A', 3, ng)
    this.B = stream(g, 'B', 3, ng)
    this.shade = stream(g, 'paint', 4, ng)
    this.sizes = stream(g, 'dims', 4, ng)
    this.streak = put(
      scene,
      new T.Mesh(g, shader(bandV, bandF, {}, { ...addBlend, side: T.DoubleSide, forceSinglePass: true })),
      4,
    )
    const f = billboard()
    this.position = stream(f, 'where', 4, 1600)
    this.color = stream(f, 'paint', 4, 1600)
    this.info = stream(f, 'stuff', 4, 1600)
    this.glow = put(scene, new T.Mesh(f, shader(flareV, flareF, {}, addBlend)), 3)
    this.a = V()
    this.b = V()
    this.x = V()
    this.y = V()
    this.z = V()
  }
  begin(camera, level) {
    this.k = 0
    this.j = 0
    this.level = level
    this.cam = camera.position
    this.frustum = new T.Frustum().setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    this.sphere = new T.Sphere()
  }
  visible(place, r = 0) {
    this.sphere.center.copy(place)
    this.sphere.radius = r
    return this.frustum.intersectsSphere(this.sphere)
  }
  line(p, q, width, color, power = 1, end = width, startFade = 0, endFade = 0) {
    if (power <= 0.00001 || this.k >= 14000) return
    const i = this.k++
    this.A.setXYZ(i, p.x, p.y, p.z)
    this.B.setXYZ(i, q.x, q.y, q.z)
    this.shade.setXYZW(i, color[0], color[1], color[2], power)
    this.sizes.setXYZW(i, width, end, startFade, endFade)
  }
  light(p, radius, color, power = 1, mode = 0, phase = 0, seed = 0, rough = 0) {
    if (power < 0.0001 || radius <= 0 || this.j >= 1600) return
    const k = this.j++
    this.position.setXYZW(k, p.x, p.y, p.z, radius)
    this.color.setXYZW(k, color[0], color[1], color[2], power)
    this.info.setXYZW(k, mode, phase, seed, rough)
  }
  halo(p, axis, radius, tint, power, width, base = 0, portion = 1) {
    const a = this.a,
      b = this.b
    const east = this.x.set(1, 0, 0)
    if (Math.abs(axis.x) > 0.93) east.set(0, 1, 0)
    east.cross(axis).normalize()
    const north = this.y.crossVectors(east, axis).normalize()
    const n = Math.ceil(Math.max(3, portion * 94))
    for (let i = 0; i <= n; i++) {
      const angle = base + (tau * portion * i) / n
      b.copy(p)
        .addScaledVector(east, radius * Math.cos(angle))
        .addScaledVector(north, radius * Math.sin(angle))
      if (i) this.line(a, b, width, tint, power)
      a.copy(b)
    }
  }
  burst(point, time, size, count, index = 0) {
    if (time <= 0 || time > 3.75 || !this.visible(point, 8 * size)) return
    const { a, b } = this
    const heat = Math.exp(-time * 1.9),
      h = smooth(0, 0.17, time)
    const radius = 2.93 * size * Math.pow(time + 0.02, 0.47)
    const hot = 2.4 * Math.exp(-time * 6.5)
    if (time < 2.78)
      this.light(point, radius * 1.25, FIRE, (1.77 * heat + hot) * 1.5, 1, Math.min(1, time * 0.75), index)
    this.light(point, size * (4.5 + h * 2.7), SUN, heat * 0.63 + hot)
    if (time < 0.62) this.light(point, size * 14, SUN, hot * 1.6, 3)
    if (time < 1.71 && count > 20)
      this.light(
        point,
        Math.pow(time + 0.04, 0.76) * 6.1 * size,
        SUN,
        0.68 * Math.exp(-2.4 * time),
        2,
        time,
        index,
        0.065,
      )
    const n = Math.min(radial.length, count * (this.level === 0 ? 0.46 : 1))
    for (let i = 0; i < n; i++) {
      const item = radial[(i + (index | 0)) % radial.length]
      const speed = size * item.speed
      const d = (1 - Math.exp(-time * 0.87)) * speed * 9.2
      a.copy(point).addScaledVector(item.dir, d)
      b.copy(point).addScaledVector(item.dir, d * (1 - item.length))
      this.line(
        a,
        b,
        size * 0.042 * item.width,
        i % 5 ? FIRE : EMBER,
        (2.65 * heat + 0.17 * (1 - time / 3.75)) * item.bright,
        0.002,
        0,
        0.7,
      )
    }
  }
  end() {
    for (const [obj, n] of [
      [this.streak, this.k],
      [this.glow, this.j],
    ]) {
      obj.geometry.instanceCount = n
      obj.visible = n > 0
      for (const a of Object.values(obj.geometry.attributes))
        if (a.isInstancedBufferAttribute) {
          a.clearUpdateRanges()
          a.addUpdateRange(0, n * a.itemSize)
          a.needsUpdate = true
        }
    }
  }
}
