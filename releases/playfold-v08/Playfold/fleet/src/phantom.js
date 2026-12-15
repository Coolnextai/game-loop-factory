import * as T from 'three'
import { V, back, unit, scalar, addBlend, shader, put, smooth, clamp, tau } from './math.js'
import { CYAN, SKY, VIOLET, SILK } from './light.js'
import { counterWindow, obscured } from './rules.ts'

// A transparent fault in the projected sky. The two gratings run at different
// rates while a signal is false. The local meridians freeze after a counter.
const vs = `
varying vec3 local;
varying vec3 eye;
varying vec3 normalV;
void main(){
   local=position;
   vec4 view=modelViewMatrix*vec4(position,1.);
   normalV=normalMatrix*normal;
   eye=-view.xyz;
   gl_Position=projectionMatrix*view;
}
`
const fs = `
varying vec3 local;
varying vec3 eye;
varying vec3 normalV;
uniform float life;
uniform float charge;
uniform float second;
float band(float a,float n){
   return 1.-smoothstep(n,n+max(.0001,fwidth(a)*1.1),abs(a));
}
void main(){
   vec3 n=normalize(local);
   float v=abs(dot(normalize(normalV),normalize(eye)));
   float rim=pow(1.-v,2.35);
   float lat=asin(clamp(n.y,-1.,1.));
   float lng=atan(n.z,n.x);
   float d=sin(lat*11.+sin(lng*3.)*.73+second);
   float w=sin(lng*12.-second*.92+1.47*cos(lat*2.+second*.33));
   float curve=sin(lat*3.13+second*.71+sin(lng*2.));
   float pattern=.17*band(d,.045)+.124*band(w,.035);
   pattern+=.59*band(curve,.035)+.21*exp(-abs(curve)*6.);
   vec3 tint=mix(vec3(.49,.105,1.25),vec3(.09,.96,1.35),charge);
   vec3 outColor=(rim*2.53+.032+pattern)*tint;
   outColor+=vec3(.62,.89,1.)*(.14*band(curve,.01)+.84*pow(rim,3.));
   gl_FragColor=vec4(outColor*life,1.);
}
`

const axis = unit(0.21, 0.38, 1)
export class Phantom {
  constructor(u) {
    this.u = u
    this.anchor = V()
    this.tip = V()
    this.sweep = V()
    const data = (this.values = { life: scalar(0), charge: scalar(0), second: scalar(0) })
    this.shell = put(u.scene, new T.Mesh(new T.SphereGeometry(1, 64, 48), shader(vs, fs, data, addBlend)), 2)
    this.hide()
  }
  hide() {
    this.shell.visible = false
  }
  update(f, w, size, portrait) {
    const sphere = this.shell,
      u = this.u,
      lights = u.lights
    this.hide()
    if (!f.spec.counter || !w.feints.length || w.i !== f.round) return
    const diversion = f.diverted[w.i],
      t = f.t,
      sync = f.calibrated[w.i]
    const intercept = diversion != null ? w.hits.find(x => x.group === diversion).at : undefined
    const finish = Math.min(intercept ?? sync ?? w.clear, f.deflected[w.i] ?? Infinity)
    if (t >= finish + 0.69) return
    const fog = obscured(f)
    const meter = counterWindow(f)
    const age = t - w.start,
      phase = t - finish
    const point = this.anchor
    const expanse = portrait ? 1.19 : 1
    const radius = 7.33 * size * expanse
    const motion = u.reduced ? 0.19 : 1
    const opaque = smooth(0, 0.32, age) * smooth(0.68, 0, phase)
    const strength = intercept != null ? 1 : meter?.open ? 0.87 : 0
    const pace = motion * (intercept != null ? sync + 0.18 * (t - sync) : t)
    const v = this.values
    sphere.visible = opaque > 0.005
    sphere.position.copy(point)
    sphere.rotation.set(0.35, 0.5 * pace, 0.42)
    sphere.scale.setScalar(
      radius * (0.62 + 0.38 * smooth(0, 0.27, age)) * (1 - 0.95 * smooth(0.02, 0.48, phase)),
    )
    v.life.value = 0.93 * opaque
    v.charge.value = strength
    v.second.value = pace * 1.83
    const tint = strength ? CYAN : VIOLET
    const p = this.tip,
      q = this.sweep
    // Diffraction arcs on three tilted planes. Each orbit has a bright knot.
    for (let j = 0; j < 3; j++) {
      const a = j * 2.09 + pace * 0.45
      const b = j * 1.27 + pace * (j % 2 ? -1.24 : 1.14)
      const normal = p.set(0.45 * Math.sin(a), 0.54 * Math.cos(a), 0.68).normalize()
      const r = radius * (1.15 + 0.155 * j)
      lights.halo(point, normal, r, tint, 0.86 * opaque, 0.084 * size, b, 0.8)
      q.set(-normal.y, normal.x, 0).normalize().applyAxisAngle(normal, b).multiplyScalar(r).add(point)
      lights.light(q, 1.43 * size, SILK, 1.22 * opaque)
    }
    lights.light(point, radius * 3.51, tint, 0.52 * opaque, 3)
    lights.light(point, radius * 0.91, tint, opaque * (0.86 + Math.sin(t * 5) * 0.17))
    if (fog) {
      lights.halo(
        point,
        axis,
        radius * (1.8 - 0.72 * (meter?.progress || 0)),
        VIOLET,
        0.58 * opaque,
        0.145 * size,
      )
      return
    }
    if (intercept == null) return
    if (phase < 0) {
      const flash = clamp(1 - (t - sync) * 1.48)
      lights.halo(point, back, radius * (1 + 3 * (1 - flash)), SKY, 1.7 * flash, 0.68 * size)
    } else {
      // The false image breaks into strips as the probe passes through it.
      const k = 1 - Math.exp(-5.81 * phase)
      lights.halo(point, back, radius * (1 + 3 * k), CYAN, 2.9 * opaque, 0.41 * size)
      lights.light(point, radius * (1 + 2 * k), SKY, 2.7 * opaque, 3)
      for (let n = 0; n < 37; n++) {
        const a = (n / 37) * tau + phase * 0.37
        p.set(Math.cos(a), Math.sin(a), 0.73 * Math.cos(n * 3.47)).normalize()
        const r = radius * (0.46 + k * (1.7 + Math.sin(n * 3.4)))
        q.copy(p)
          .multiplyScalar(r + radius * 0.61)
          .add(point)
        p.multiplyScalar(r).add(point)
        lights.line(p, q, size * 0.18, n % 2 ? SKY : VIOLET, opaque * 2, 0.02, 0.28, 1)
      }
    }
  }
}
