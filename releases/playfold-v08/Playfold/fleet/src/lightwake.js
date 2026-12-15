import * as T from 'three'
import { random, bounded } from './rules.ts'

const gold = [3.4, 1.44, 0.28],
  fire = [3.6, 0.52, 0.074],
  warm = [3.9, 2.44, 1.01],
  cyan = [0.06, 1.37, 2.86],
  cool = [0.34, 2.16, 3.2],
  ice = [1.85, 4.27, 5.35]
const TAU = Math.PI * 2,
  vec = () => new T.Vector3()

// Geometry expands in the camera plane after projection. A single draw holds engine
// plumes, returning shards, incandescent debris and the local light of each impact.
export class LightWake {
  constructor(scene) {
    const cap = 2600,
      g = (this.g = new T.InstancedBufferGeometry())
    g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    g.setIndex([0, 1, 2, 2, 3, 0])
    const attr = (name, n) => {
      const a = new T.InstancedBufferAttribute(new Float32Array(cap * n), n)
      a.setUsage(T.DynamicDrawUsage)
      g.setAttribute(name, a)
      return a
    }
    this.start = attr('head', 3)
    this.tail = attr('tail', 3)
    this.color = attr('tint', 3)
    this.kind = attr('shape', 3)
    const material = new T.ShaderMaterial({
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      vertexShader: `
      attribute vec3 head,tail,tint,shape;
      varying vec3 col,mode;
      varying vec2 st;
      void main(){
        vec3 h=(viewMatrix*vec4(head,1.)).xyz;
        vec3 b=(viewMatrix*vec4(tail,1.)).xyz;
        vec2 axis=h.xy-b.xy;
        vec2 dir=length(axis)<.001?vec2(1.,0.):normalize(axis);
        float ext=shape.x;
        vec3 p=mix(b,h,.5+.5*position.x);
        p.xy+=(dir*position.x+vec2(-dir.y,dir.x)*position.y)*ext;
        gl_Position=projectionMatrix*vec4(p,1.);
        st=position.xy;
        col=tint;mode=shape;
      }`,
      fragmentShader: `
      varying vec3 col,mode;
      varying vec2 st;
      float h(vec2 p){
        vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float n(vec2 p){
        vec2 a=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(h(a),h(a+vec2(1.,0.)),f.x),mix(h(a+vec2(0.,1.)),h(a+1.),f.x),f.y);
      }
      void main(){
        float g=abs(st.y),a=length(st),e=0.;
        if(mode.y<.5){
          float trail=smoothstep(-1.,.74,st.x)*(1.-smoothstep(.79,1.,st.x));
          e=(exp(-g*g*110.)*2.1+.42*exp(-g*g*9.5)+.057*exp(-g*g*3.))*trail;
        }else if(mode.y<1.5){
          e=pow(max(0.,1.-a),3.4)+.57*exp(-a*a*92.);
        }else if(mode.y<2.5){
          float t=mode.z;
          vec2 p=st*(2.5-1.3*t)+12.84;
          float f=.5*n(p*2.1+t)+.29*n(p*5.1-t*1.3)+.16*n(p*11.31+t)+.12*n(p*23.);
          float b=clamp(.87*f+.64-a-.42*t,0.,1.);
          vec3 c=col*(b*b*(.28+1.4*(1.-t))+.73*pow(b,6.));
          c+=vec3(2.87,1.72,.72)*pow(b,8.);
          gl_FragColor=vec4(c*(1.-t)*(1.-smoothstep(.62,1.,a)),1.);return;
        }else if(mode.y<3.5){
          e=pow(max(0.,1.-a),1.4)*exp(-g*33.);
        }else{
          e=exp(-g*g*16.)*pow(clamp(.5+.5*st.x,0.,1.),1.7)*(1.-smoothstep(.72,1.,st.x));
        }
        gl_FragColor=vec4(e*col,1.);
      }`,
    })
    this.object = new T.Mesh(g, material)
    this.object.frustumCulled = false
    this.object.renderOrder = 6
    scene.add(this.object)
    this.v = vec()
    this.q = vec()
  }
  begin() {
    this.g.instanceCount = 0
  }
  line(x, y, z, x1, y1, z1, w, col, k = 1, m = 0, t = 0) {
    if (k < 0.001 || this.g.instanceCount >= 2600) return
    const i = this.g.instanceCount++
    this.start.setXYZ(i, x, y, z)
    this.tail.setXYZ(i, x1, y1, z1)
    this.color.setXYZ(i, col[0] * k, col[1] * k, col[2] * k)
    this.kind.setXYZ(i, w, m, t)
  }
  spark(x, y, z, w, col, k = 1, m = 1, t = 0) {
    this.line(x, y, z, x, y, z, w, col, k, m, t)
  }
  end() {
    for (const a of [this.start, this.tail, this.color, this.kind]) {
      a.clearUpdateRanges()
      a.addUpdateRange(0, this.g.instanceCount * 3)
      a.needsUpdate = true
    }
  }
  plume(ship, t, focal, s) {
    const m = ship.matrixWorld
    const power = (focal ? 0.38 : 0.23) + (s.rush ? 1.28 : Math.hypot(s.vx, s.vy) * 1.42)
    for (const sign of [-1, 1])
      for (let i = 0; i < 2; i++) {
        const x = i ? -5.12 : -5.097,
          z = sign * (i ? 0.542 : 2.07)
        const l = power * (0.89 + 0.12 * Math.cos(63 * t + z * 31))
        const p = this.v.set(x, 0, z).applyMatrix4(m),
          b = this.q.set(x - l * 4.95, 0, z).applyMatrix4(m)
        this.line(p.x, p.y, p.z, b.x, b.y, b.z, 1.01, cyan, 0.27 + l * 0.42, 4)
        this.line(p.x, p.y, p.z, b.x, b.y, b.z, 0.49, ice, 0.16 + l * 0.135, 4)
        this.spark(p.x, p.y, p.z, 1.32, cyan, 0.47)
        this.spark(p.x, p.y, p.z, 2.72, cyan, 0.27, 3)
      }
    for (const q of [
      [-4.52, 1.45, 2.435],
      [-4.52, 1.45, -2.435],
      [-1, 2.18, -0.2],
      [5.51, 0.23, 0.28],
    ]) {
      const p = this.v.set(...q).applyMatrix4(m)
      this.spark(p.x, p.y, p.z, 0.47, q[2] < 0 ? cyan : fire, 0.27 + 0.39 * Math.max(0, Math.cos(t * 3.14)))
    }
    if (s.hurt) {
      const p = this.v.set(-2.7, 0.8, 1.78).applyMatrix4(m)
      this.spark(p.x, p.y, p.z, 1.8, fire, 0.18 * s.hurt)
      for (let i = 0; i < 11; i++) {
        const a = (t * 1.43 + i * 0.113) % 1
        this.spark(
          p.x - a * 1.7,
          p.y + a * 0.6,
          p.z + a * Math.sin(i * 71) * 0.47,
          0.46 + a * 0.51,
          fire,
          bounded(s.hurt / 5) * 0.49,
          2,
          a,
        )
      }
    }
  }
  blow(x, y, z, age, scale, seed, n = 34, light = gold, delay = 0) {
    const dice = random(seed >>> 0),
      t = (age - delay) * 0.016667
    if (t < 0 || t > 1.32) return
    const a = bounded(t * 1.48),
      size = (0.26 + 1.6 * Math.sqrt(a)) * scale
    this.spark(x, y, z, size * 1.89, light, 0.74 * (1 - a))
    this.spark(x, y, z, size * 0.97, fire, 1.21, 2, a)
    this.spark(x, y, z, scale * 3.59, warm, 0.78 * Math.pow(1 - a, 6), 3)
    for (let i = 0; i < n; i++) {
      const v = dice() * TAU,
        up = (dice() - 0.48) * 1.2,
        life = 0.28 + dice() * 0.81
      const speed = (0.49 + dice() ** 2 * 4.41) * scale
      const gap = speed * (1 - Math.exp(-3 * t)),
        tail = speed * (1 - Math.exp(-3 * Math.max(0, t - 0.015 - 0.04 * dice())))
      const dx = Math.cos(v),
        dz = Math.sin(v),
        k = bounded(1 - t / life)
      const h = x + dx * gap,
        j = y + up * gap,
        b = z + dz * gap
      if (i < n * 0.24)
        this.spark(
          h,
          j,
          b,
          scale * (0.28 + dice() * 0.44) * (0.41 + a),
          i % 3 ? fire : gold,
          k * 1.6,
          2,
          bounded(t / life),
        )
      this.line(
        h,
        j,
        b,
        x + dx * tail,
        y + up * tail,
        z + dz * tail,
        0.1 + 0.146 * dice(),
        i % 4 ? light : fire,
        k * 1.91,
      )
    }
  }
  active(s, t, low) {
    const particles = n => Math.max(4, Math.round(n * s.spec.activity))
    for (const b of s.bolts) {
      const c = b.kind === 'gold' ? gold : b.kind === 'blue' ? cyan : ice
      const size = b.kind === 'return' ? 0.76 : b.kind === 'gold' ? 0.44 : 0.31
      const n = (b.kind === 'gold' ? 4.17 : 5.27) / Math.hypot(b.vx, b.vy)
      this.line(b.x, 0.9, -b.y, b.x - n * b.vx, 0.82, -b.y + n * b.vy, size, c, 1.82)
      this.spark(b.x, 0.9, -b.y, size * 2, c, 0.49)
      if (b.kind !== 'blue') this.spark(b.x, 0.9, -b.y, 1.37, c, 0.46, 3)
      if (b.kind === 'return')
        for (const m of [-1, 1])
          this.line(
            b.x,
            0.92,
            -b.y,
            b.x - n * b.vx + m * b.vy * 0.61,
            0.9,
            -b.y + n * b.vy + m * b.vx * 0.61,
            size * 0.53,
            warm,
            0.87,
          )
    }
    for (const p of s.drops) {
      const age = s.tick - p.at,
        a = age / p.life,
        x = p.x,
        z = -p.y
      switch (p.kind) {
        case 'surf': {
          const r = random(p.at + 201),
            d = Math.sqrt(a)
          this.spark(x, 1, z, 7.2, warm, 0.88 * (1 - a) ** 4, 3)
          if (p.value === 1) this.line(x, 1.2, z, p.vx, 0.72, -p.vy, 1.05, gold, 1.6 * (1 - a) ** 3)
          for (let j = 0; j < (low ? 24 : 68); j++) {
            const theta = j * 2.39996,
              rad = d * (5 + r() * 8),
              cx = Math.cos(theta),
              cy = Math.sin(theta)
            this.line(
              x + rad * cx,
              1.1,
              z + rad * cy,
              x + (rad - 0.7) * cx,
              0.36,
              z + (rad - 0.7) * cy,
              0.17,
              j % 3 ? warm : cyan,
              0.95 * (1 - a),
            )
          }
          break
        }
        case 'upload':
        case 'link': {
          const k = (1 - a) ** 2
          this.line(p.vx, 1.42, -p.vy, x, 1.32, z, 1.17, cyan, k * 0.72)
          this.spark(x, 1, z, 7, ice, k * 1.42, 3)
          this.spark(x, 1, z, 5, cool, k * 1.28)
          break
        }
        case 'fire':
          this.spark(x, 1.27, z, 1.45, ice, 1.91 * (1 - a))
          this.spark(x, 1.36, z, 2.1, cool, 1 - a, 3)
          break
        case 'hit':
          this.blow(x, 1.1, z, age, 2.62, p.at * 23, particles(low ? 18 : 57))
          break
        case 'burst':
          this.blow(x, 1.2, z, age, 1.24, p.at * 17, particles(low ? 7 : 19), warm)
          break
        case 'break':
          this.blow(x, 1, z, age, 2.41, p.at + 417, particles(low ? 37 : 87))
          for (let i = 0; i < 5; i++)
            this.blow(
              x + 2 * Math.sin(i * 1.24),
              1.47,
              z + Math.cos(i * 1.24) * 2.28,
              age,
              0.97,
              p.at + i,
              particles(low ? 7 : 22),
              i % 2 ? gold : warm,
              i * 2 + 2,
            )
          break
        case 'cut':
          this.blow(x, 0.13, z, age, 2.21, p.at, particles(low ? 29 : 89))
          break
        case 'flare':
          this.spark(x, 1.12, z, 2.16, gold, 1.95 * (1 - a))
          this.spark(x, 1.2, z, 3.17, fire, 1 - a, 3)
          break
        case 'dodge':
          this.line(x, 0.55, z, x - p.vx * 6, 0.6, z + p.vy * 6, 1.9, cyan, 0.67 * (1 - a), 4)
          break
        case 'save':
        case 'box':
        case 'parry':
        case 'skim':
        case 'chain': {
          const c = p.kind === 'box' ? warm : p.kind === 'chain' ? fire : cool
          this.spark(x, 1, z, 5.1, c, 0.85 * (1 - a) ** 3)
          this.spark(x, 1, z, 9, c, 1.46 * (1 - a) ** 4, 3)
          const r = random(p.at + 81)
          for (let j = 0; j < particles(28); j++) {
            const theta = r() * TAU,
              d = (2 + r() * 5) * Math.sqrt(a)
            this.line(
              x + d * Math.cos(theta),
              1 + d * 0.13,
              z + d * Math.sin(theta),
              x + (d - 0.75) * Math.cos(theta),
              1 + d * 0.13,
              z + (d - 0.75) * Math.sin(theta),
              0.17,
              c,
              1 - a,
            )
          }
          break
        }
      }
    }
    if (s.core.ready && !s.core.got) {
      this.spark(s.core.x, 1, -s.core.y, 2.75, warm, 0.7 + 0.14 * Math.cos(t * 8))
      this.spark(s.core.x, 1, -s.core.y, 3.61, warm, 0.69, 3)
    }
  }
}
