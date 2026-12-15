import * as T from 'three'
import { flagship, lifeboat } from './shipyard.js'
import { Debris } from './debris.js'
import { LightWake } from './lightwake.js'
import { traceHead } from './duel.ts'
import { bounded, random } from './rules.ts'

const tau = Math.PI * 2
const V = (...a) => new T.Vector3(...a)
const lerp = (a, b, t) => a + (b - a) * t
const cubic = t => bounded(t) ** 2 * (3 - 2 * bounded(t))
function mirror() {
  const outline = Array.from({ length: 41 }, (_, i) => {
    const a = i / 40
    return new T.Vector2(Math.sin(Math.pow(a, 0.64) * Math.PI) * (0.62 - 0.16 * a), 1.41 - a * 3.25)
  })
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexShader: `varying vec3 N,V;void main(){
     N=mat3(modelMatrix)*normal;
     V=cameraPosition-(modelMatrix*vec4(position,1.)).xyz;
     gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
    fragmentShader: `varying vec3 N,V;void main(){
     vec3 n=normalize(N),v=normalize(V);
     vec3 r=reflect(-v,n);
     float f=pow(1.-abs(dot(n,v)),3.);
     float star=pow(max(dot(normalize(vec3(.66,.33,-.67)),r),0.),12.);
     float line=exp(-abs(r.y+.16)*29.);
     vec3 c=mix(vec3(.022,.055,.10),vec3(1.1,1.28,1.38),smoothstep(.1,.9,r.y));
     c+=vec3(.34,.72,1.44)*(f+line);
     c+=vec3(6.,4.6,2.8)*star;
     gl_FragColor=vec4(c,1.);
   }`,
  })
  return new T.Mesh(new T.LatheGeometry(outline, 32), material)
}
function bubble(scene) {
  const m = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    uniforms: { gain: { value: 0 } },
    vertexShader: `varying vec3 N,V,P;void main(){
     N=mat3(modelMatrix)*normal;P=position;
     V=cameraPosition-(modelMatrix*vec4(position,1.)).xyz;
     gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
    fragmentShader: `varying vec3 N,V,P;uniform float gain;void main(){
     float rim=1.-abs(dot(normalize(N),normalize(V)));
     float wire=smoothstep(.92,1.,cos(P.y*56.));
     gl_FragColor=vec4(vec3(.063,1.03,1.85)*gain*(.026+pow(rim,3.)*1.8+wire*.12),1.);
   }`,
  })
  const q = new T.Mesh(new T.SphereGeometry(1, 56, 28), m)
  q.renderOrder = 1
  scene.add(q)
  return q
}
function fragments(scene, seed) {
  const r = random(seed),
    g = new T.DodecahedronGeometry(1),
    m = new T.ShaderMaterial({
      vertexShader: `varying vec3 n,t;void main(){t=instanceColor;n=mat3(instanceMatrix)*normal;
     gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
    }`,
      fragmentShader: `varying vec3 n,t;void main(){
     vec3 d=normalize(n);
     float br=max(0.,dot(d,normalize(vec3(.71,.48,-.78))));
     gl_FragColor=vec4((.014+br*br)*t,1.);
    }`,
    })
  const mesh = new T.InstancedMesh(g, m, 142),
    proxy = new T.Object3D()
  mesh.frustumCulled = false
  const belt = Array.from({ length: 142 }, (_, i) => {
    mesh.setColorAt(i, i % 5 === 0 ? new T.Color(4.8, 1.86, 0.25) : new T.Color(0.75, 0.61, 0.46))
    return [r() * tau, r() * 1.77 + 1.69, r() * 2.2 - 1, 0.083 + r() ** 3 * 0.47, r() - 0.5]
  })
  scene.add(mesh)
  return (s, t) => {
    let index = 0
    for (const f of s.foes) {
      const scatter = s.drops.find(d => d.kind === 'break' && d.value === f.id)
      if (!f.seal && !scatter) continue
      const k = scatter ? (s.tick - scatter.at) / scatter.life : 0
      for (let i = 0; i < 71; i++) {
        const [a, b, h, q, spin] = belt[i + f.id * 71]
        const r = b + k * 13,
          p = a + t * (0.32 + spin * 0.2) * (f.id === 0 ? 1 : -1)
        proxy.position.set(f.x + r * Math.cos(p), 0.28 + h + spin * 3 * k, -f.y + r * Math.sin(p))
        proxy.rotation.set(spin * t * 2, a - t * 0.5, p)
        proxy.scale.setScalar(q * (1 - k) ** 2).multiply(new T.Vector3(1.47, 0.54, 1))
        proxy.updateMatrix()
        mesh.setMatrixAt(index++, proxy.matrix)
      }
    }
    mesh.count = index
    mesh.instanceMatrix.needsUpdate = true
  }
}
export class DuelScene {
  constructor(u, seed) {
    this.u = u
    const scene = (this.scene = new T.Scene())
    this.cam = new T.PerspectiveCamera(33, 1, 0.1, 330)
    this.back = new Debris(scene, seed)
    this.wake = new LightWake(scene)
    this.ship = flagship()
    this.fleet = [lifeboat(), lifeboat()]
    this.shield = bubble(scene)
    this.commit = fragments(scene, seed)
    this.probe = mirror()
    scene.add(this.ship, ...this.fleet, this.probe)
    this.flares = new T.Vector2(0.85, 1.13)
    this.p = V()
  }
  at(x, y, height = 0) {
    const p = this.p.set(x, height, -y).project(this.cam)
    return { x: (0.5 + 0.5 * p.x) * this.u.width, y: (0.5 - 0.5 * p.y) * this.u.height }
  }
  draw(s, time, opts) {
    const { u, cam, ship, wake } = this,
      ratio = u.aspect,
      small = ratio < 0.98
    const { pose, inspect, reduced, angle, pitch, zoom, paused } = opts
    const t = reduced ? 0 : time
    const hero = pose === 1
    const on = opts.on ? 1 : 0
    const wobble = reduced || paused ? 0 : s.hit * 0.013
    const phi = inspect ? angle : -0.159 + 0.124 * Math.sin(t * 0.32)
    const tilt = inspect ? pitch : 0.527 + 0.057 * Math.cos(t * 0.26)
    cam.fov = lerp(32, 37, pose)
    cam.aspect = ratio
    cam.updateProjectionMatrix()
    const sceneWidth = small ? 60 : Math.max(65, ratio * 45.8)
    const base = (0.5 * sceneWidth) / ratio / Math.tan((cam.fov * Math.PI) / 360)
    const closeWidth = inspect ? Math.max(15, ratio * 10.4) / zoom : small ? 14.7 : Math.max(21, 12.4 * ratio)
    const range = (0.5 * closeWidth) / ratio / Math.tan((cam.fov * Math.PI) / 360)
    const back = V(Math.sin(phi) * Math.cos(tilt), Math.sin(tilt), Math.cos(phi) * Math.cos(tilt))
    const axis = V(Math.cos(phi), 0, -Math.sin(phi))
    const up = back.clone().cross(axis)
    const near = V(s.x, 0.23, -s.y)
    const offset = opts.right ? -0.198 : 0.164
    if (!inspect) {
      near.addScaledVector(axis, small ? 0 : -offset * closeWidth)
      near.addScaledVector(up, small ? (-0.076 * closeWidth) / ratio : (-0.017 * closeWidth) / ratio)
    }
    const cx = s.x * (small ? 0.225 : 0.198),
      cy = s.y * 0.263
    const far = V(cx, 0, -cy + 2.07)
    const look = far.clone().lerp(near, pose)
    const e = far.clone().add(V(wobble * Math.sin(time * 94), base * 0.777 + wobble, base * 0.63))
    e.lerp(near.addScaledVector(back, range), pose)
    if (opts.clip) {
      const m = opts.clip,
        phase = bounded((s.tick - m.in) / Math.max(1, m.out - m.in))
      const target = V(m.toX, 0, -m.toY)
      const mid = V(s.x, 0, -s.y)
      const span = Math.max(
        22,
        ratio * 15,
        Math.abs(s.x - m.toX) * 1.24 + 13,
        ratio * (Math.abs(s.y - m.toY) * 0.94 + 9),
      )
      const radius = (0.5 * span) / ratio / Math.tan((cam.fov * Math.PI) / 360)
      const r = phase * 0.27 - 0.15
      mid.lerp(target, 0.415)
      look.copy(mid)
      e.copy(mid).addScaledVector(V(0.72 * Math.sin(r), 0.694, 0.72 * Math.cos(r)), radius)
    }
    cam.position.copy(e)
    cam.lookAt(look)
    cam.updateMatrixWorld()
    this.back.render(t, s, ratio, phi)
    ship.position.set(s.x, 0.21 + Math.cos(t * 1.74) * 0.066, -s.y)
    ship.scale.setScalar(lerp(0.86, 1, pose))
    ship.rotation.order = 'YXZ'
    const heading = inspect
      ? s.heading
      : lerp(s.heading, s.heading + Math.atan2(Math.sin(0.45 - s.heading), Math.cos(0.45 - s.heading)), pose)
    ship.rotation.set(
      lerp(-s.vx * 0.14, 0.042 * Math.cos(0.37 * t), pose),
      heading,
      lerp(s.vy * 0.11, 0.039 * Math.sin(t * 0.51), pose),
    )
    ship.updateMatrixWorld()
    const v = ship.material.uniforms
    v.grade.value.copy(this.back.sky.material.uniforms.grade.value)
    v.hit.value = s.hit / 22
    v.time.value = t
    v.damage.value = Math.min(1, s.hurt * 0.19)
    wake.begin()
    wake.plume(ship, t, pose > 0.5, s)
    const bubble = this.shield
    bubble.visible = !hero && s.shield > 0
    if (bubble.visible) {
      bubble.position.copy(ship.position)
      bubble.scale.set(5.5, 3.31, 5.5)
      bubble.material.uniforms.gain.value = bounded(s.shield / 8)
    }
    this.commit(s, t)
    for (const f of s.foes) {
      const boat = this.fleet[f.id],
        age = s.drops.find(p => p.kind === 'save' && p.x === f.x)
      const outgoing = age ? cubic((s.tick - age.at) / 66) : Number(f.crew)
      boat.visible = outgoing < 1
      const a = f.id === 0 ? 0.64 : 2.49
      boat.position.set(
        f.x + outgoing * 12 * Math.cos(a),
        -0.51 + outgoing * 4,
        -f.y - outgoing * 15 * Math.sin(a),
      )
      boat.rotation.set(0.15 * Math.cos(t * 0.18), a + 0.08 * Math.sin(t * 0.4), 0.08 * Math.cos(t * 0.68))
      boat.scale.setScalar((1 - outgoing) * 0.89)
      const b = boat.material.uniforms
      b.grade.value.copy(v.grade.value)
      b.hit.value = f.flash / 12
      b.off.value = Number(!f.crew)
      b.time.value = t
      b.damage.value = f.seal ? 0.56 : 0
      if (!f.crew) {
        const blink = 0.48 + 0.24 * Math.cos(t * 5 + f.id)
        const c = f.seal ? [3.1, 0.49, 0.042] : [0.09, 1.73, 2.71]
        wake.spark(f.x, 1.15, -f.y, 2.4, c, blink + 0.1)
        wake.spark(f.x, 1.15, -f.y, 3.53, c, blink, 3)
        if (!f.seal && s.near === f.id) wake.line(f.x, 0.8, -f.y, s.x, 0.82, -s.y, 0.55, c, 0.92)
      }
    }
    const flame = [3.5, 1.41, 0.25],
      blue = [0.32, 1.47, 2.06]
    if (hero && !inspect && on === 0) {
      // A slow burn on a distant wreck. It never changes the simulation.
      for (let i = 0; i < 9; i++) {
        const k = (i * 0.307 + t * 0.271) % 1
        wake.spark(
          11 + Math.cos(i * 61) + k,
          1 + k * 3,
          -11 + Math.sin(i * 29) * 1.4,
          2.91 * k + 0.55,
          flame,
          0.92,
          2,
          k,
        )
      }
    }
    if (s.stage === 2 && s.foes.every(f => f.seal > 0)) {
      const [a, b] = s.foes
      for (let j = 0; j < 15; j++) {
        const p = (j / 15 + t * 0.32) % 1,
          q = p + 0.028
        wake.line(
          lerp(a.x, b.x, p),
          0,
          -lerp(a.y, b.y, p),
          lerp(a.x, b.x, q),
          0,
          -lerp(a.y, b.y, q),
          0.18,
          flame,
          0.2,
        )
      }
    }
    if (pose < 0.67) wake.active(s, t, u.level === 0)
    this.probe.visible = false
    if (pose < 0.67)
      for (const tr of s.traces) {
        const d = s.tick - tr.at
        if (!tr.leg) {
          // Keep the mirror visible on the inbound leg, then accelerate it
          // along the very same line that the simulation will sweep.
          const k = bounded((s.tick - tr.announce) / (tr.at - tr.announce))
          const u = tr.x + 42 * tr.vx,
            w = tr.y + 42 * tr.vy
          const edge = [
            Math.abs(tr.vx) > 0.01 ? (26 + Math.sign(tr.vx) * u) / Math.abs(tr.vx) : 99,
            Math.abs(tr.vy) > 0.01 ? (16 + Math.sign(tr.vy) * w) / Math.abs(tr.vy) : 99,
          ]
          const entry = bounded(Math.min(...edge), 8, 33)
          if (d * 2.2 < 42 - entry) {
            const dist = entry + 4 * (1 - k)
            const x = u - dist * tr.vx,
              y = w - dist * tr.vy
            this.probe.visible = true
            this.probe.scale.setScalar(1.37)
            this.probe.position.set(x, 1.7, -y)
            this.probe.quaternion.setFromUnitVectors(V(0, 1, 0), V(tr.vx, 0, -tr.vy))
            wake.spark(x - 1.57 * tr.vx, 1.7, -y + 1.57 * tr.vy, 1.65, blue, 0.44 + 1.41 * k)
            wake.spark(x, 1.7, -y, 4.6, blue, 0.51 * k, 3)
            continue
          }
        } else if (d < 0) continue
        const a = traceHead(tr, s.tick),
          end = traceHead(tr, s.tick - 21)
        const k = bounded(1 - (d - tr.length / 2.2) / 17)
        if (k <= 0) continue
        wake.line(a.x, 1.9, -a.y, end.x, 1.86, -end.y, 0.44, blue, k * 1.83)
        wake.line(a.x, 1.9, -a.y, end.x, 1.86, -end.y, 1.55, blue, k * 0.38)
        if (d < tr.length / 2.2) {
          this.probe.visible = true
          this.probe.scale.setScalar(1.21)
          this.probe.position.set(a.x, 2, -a.y)
          this.probe.quaternion.setFromUnitVectors(V(0, 1, 0), V(tr.vx, 0, -tr.vy))
          wake.spark(a.x - tr.vx * 1.3, 2, -a.y + tr.vy * 1.3, 1.93, blue, 2.17)
          wake.spark(a.x - tr.vx * 1.3, 2, -a.y + tr.vy * 1.3, 5.1, blue, 1.43, 3)
        }
      }
    wake.end()
    const flash =
      pose > 0.66
        ? 0
        : s.drops.reduce(
            (n, p) =>
              Math.max(
                n,
                (['break', 'parry', 'skim'].includes(p.kind) ? 0.144 : p.kind === 'hit' ? 0.072 : 0) *
                  bounded(1 - (s.tick - p.at) / 8) ** 2,
              ),
            0,
          )
    u.fx.draw(this.scene, cam, time, {
      flash: reduced ? 0 : flash * Math.min(1, s.spec.activity),
      low: 0,
      flare: this.flares,
      glare: 0.14 + 0.14 * s.spec.activity,
      reduced,
    })
  }
  dispose() {
    const set = new Set()
    this.scene.traverse(o => {
      if (o.isInstancedMesh) set.add(o)
      if (o.geometry) set.add(o.geometry)
      if (o.material) set.add(o.material)
      if (o.material?.map) set.add(o.material.map)
    })
    for (const x of set) x.dispose()
    this.back.dispose()
  }
}
