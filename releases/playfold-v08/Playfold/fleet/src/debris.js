import * as T from 'three'
import { random } from './rules.ts'
const TAU = Math.PI * 2
// Distant nebula and sunlit particulate bands. Static, wrapping noise texture,
// sampled at five scales, so detail survives camera drift without per-frame allocations.
function veil(scene, seed) {
  const dice = random(seed),
    size = 256
  const bits = Uint8Array.from({ length: size * size }, () => Math.floor(dice() * 255))
  const tex = new T.DataTexture(bits, size, size, T.RedFormat)
  tex.minFilter = T.LinearFilter
  tex.magFilter = T.LinearFilter
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.needsUpdate = true
  const material = new T.ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    uniforms: {
      cloud: { value: tex },
      offset: { value: new T.Vector2() },
      aspect: { value: 1 },
      epoch: { value: 0 },
      grade: { value: new T.Vector3(1, 1, 1) },
    },
    vertexShader: `varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,1.,1.);}`,
    fragmentShader: `
    varying vec2 st;
    uniform sampler2D cloud;
    uniform vec2 offset;
    uniform float aspect,epoch;
    uniform vec3 grade;
    float n(vec2 p){return texture2D(cloud,p*.00390625).r;}
    float fb(vec2 p){
      float a=.0;
      for(int i=0;i<5;i++){
        a+=n(p)*pow(.5,float(i)+1.);
        p=mat2(1.73,1.15,-1.15,1.73)*p+23.78;
      }
      return a;
    }
    void main(){
      vec2 p=(st-.5)*vec2(aspect,1.)+offset;
      vec2 src=(vec2(.87,1.18)-st)*vec2(aspect,1.);
      float sun=max(0.,1.-length(src)*.82);
      vec2 d=mat2(.72,.694,-.694,.72)*p;
      float cloud0=fb(d*3.9+21.71+vec2(epoch*.73,epoch*2.1));
      float cloud1=fb(d*vec2(12.,9.)+5.*cloud0+51.31);
      float air=smoothstep(.25,.83,cloud0*.72+cloud1*.42);
      float dust=fb(d*vec2(72.,28.));
      float ray=smoothstep(.33,.94,n(vec2(d.x*112.,.5))*.27+dust*.30+cloud1*.43);
      vec3 warm=mix(vec3(.89,.71,.43),vec3(.79,.39,.19),epoch*.29);
      vec3 outc=vec3(.0014,.0038,.0086)+vec3(.005,.014,.022)*(.24+air*.92)*(.57+.7*cloud1);
      outc+=vec3(.011,.018,.026)*air*air*(.25+.75*dust);
      outc+=warm*(pow(sun,3.)*(.17+.29*air+.154*ray)+ray*ray*.006);
      outc+=vec3(.014,.022,.023)*pow(max(0.,1.-length((p+vec2(.85,.28))*vec2(.7,1.))),3.)*air;
      outc+=warm*pow(max(0.,cloud1-.41)*2.,3.)*.024*dust;
      gl_FragColor=vec4(outc*grade,1.);
    }`,
  })
  const sky = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  sky.frustumCulled = false
  sky.renderOrder = -200
  scene.add(sky)
  return { tex, material }
}
// Deform the same point identically on neighbouring triangular faces.
// Multi-scale value noise and shallow, rimmed depressions break up the sphere.
function terrain(seed) {
  const dice = random(seed),
    l = Float32Array.from({ length: 16384 }, () => dice() * 2 - 1)
  const get = (x, y, z) => l[((x * 3163) ^ (y * 5371) ^ (z * 1291)) & 16383]
  const mix = (a, b, f) => a + f * (b - a)
  const ease = t => t * t * (3 - 2 * t)
  return (x, y, z) => {
    const a = Math.floor(x),
      b = Math.floor(y),
      c = Math.floor(z)
    const dx = ease(x - a),
      dy = ease(y - b),
      dz = ease(z - c)
    const plane = i =>
      mix(mix(get(a, b, i), get(a + 1, b, i), dx), mix(get(a, b + 1, i), get(a + 1, b + 1, i), dx), dy)
    return mix(plane(c), plane(c + 1), dz)
  }
}
function rock(seed, depth) {
  const r = random(seed),
    g = new T.IcosahedronGeometry(1, depth),
    a = g.getAttribute('position'),
    tints = []
  const noise = terrain(seed ^ 0x53110),
    p = new T.Vector3()
  const craters = Array.from({ length: 12 }, () => [
    new T.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(),
    r() * 0.23 + 0.117,
  ])
  const cache = new Map(),
    indices = []
  for (let i = 0; i < a.count; i++) {
    p.fromBufferAttribute(a, i)
    const { x, y, z } = p
    const key = Math.round(x * 10000) + ':' + Math.round(y * 10000) + ':' + Math.round(z * 10000)
    let item = cache.get(key)
    if (!item) {
      const n = f => noise(x * f + 4.17, y * f - 7.2, z * f + 2.67)
      const mass = n(1.88),
        edge = n(4.89),
        chips = n(12.7)
      let v = 1 + mass * 0.37 + edge * 0.131 + chips * 0.052 + n(27) * 0.028
      let shade = 0.72 + 0.23 * chips + 0.29 * edge
      for (const [c, w] of craters) {
        const d = c.distanceTo(p) / w
        if (d < 1) {
          v += 0.031 * Math.sin(d * d * 3.14) - w * (1 - d * d) * 0.41
          shade *= 0.41 + 0.58 * d
        }
      }
      item = { pos: [x * v * 1.03, y * v * 0.87, z * v * 0.9], shade, normal: new T.Vector3() }
      cache.set(key, item)
    }
    a.setXYZ(i, ...item.pos)
    tints.push(item.shade)
    indices.push(item)
  }
  g.setAttribute('tint', new T.Float32BufferAttribute(tints, 1))
  g.computeVertexNormals()
  const normals = g.getAttribute('normal')
  for (let i = 0; i < a.count; i++) indices[i].normal.add(p.fromBufferAttribute(normals, i))
  for (const item of cache.values()) item.normal.normalize()
  for (let i = 0; i < a.count; i++) {
    p.fromBufferAttribute(normals, i).lerp(indices[i].normal, 0.66).normalize()
    normals.setXYZ(i, p.x, p.y, p.z)
  }
  return g
}
function mineral(grade) {
  return new T.ShaderMaterial({
    uniforms: { grade },
    vertexShader: `varying vec3 N,P;varying float shade;
  attribute float tint;
  void main(){
    vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);
    P=position;
    N=normalize(mat3(modelMatrix*instanceMatrix)*normal);
    shade=tint;
    gl_Position=projectionMatrix*viewMatrix*w;
  }`,
    fragmentShader: `uniform vec3 grade;varying vec3 N,P;varying float shade;
  float hash(vec3 p){
    p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
  }
  float noise3(vec3 p){
    vec3 a=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    vec2 q=vec2(1.,0.);
    return mix(mix(mix(hash(a),hash(a+q.xyy),f.x),mix(hash(a+q.yxy),hash(a+q.xxy),f.x),f.y),
      mix(mix(hash(a+q.yyx),hash(a+q.xyx),f.x),mix(hash(a+q.yxx),hash(a+q.xxx),f.x),f.y),f.z);
  }
  void main(){
    vec3 n=normalize(N);
    vec3 sun=normalize(vec3(.68,.42,-.82));
    float stone=noise3(P*9.7)*.47+noise3(P*24.3)*.33+noise3(P*51.2)*.2;
    float occlusion=clamp((stone-.19)*2.,.06,1.);
    float grain=hash(floor(P*182.1));
    float l=dot(n,sun)+.39*(stone-.5)+.135*(grain-.5);
    float albedo=(.65+.22*grain+.31*stone)*shade;
    vec3 c=(vec3(.008,.014,.023)+vec3(.009,.016,.026)*max(n.y,.0))*(.47+.53*occlusion);
    c+=vec3(.56,.432,.277)*pow(max(0.,l),1.36)*(.17+.83*occlusion);
    c+=vec3(.14,.097,.056)*pow(max(0.,l),4.);
    gl_FragColor=vec4(c*albedo*grade,1.);
  }`,
  })
}
function shafts(scene, spots) {
  const positions = [],
    uv = []
  for (const { x, y, z, r } of spots) {
    const start = [x, y - 0.42 * r, z],
      p = (k, h) => [start[0] + r * (k * 0.79 - h * 0.75), start[1], z + r * (k * 0.67 + h * 0.86)]
    const a = p(-0.94, 0.18),
      b = p(0.94, 0.18),
      c = p(1.48, 12),
      d = p(-1.48, 12)
    positions.push(...a, ...b, ...d, ...b, ...c, ...d)
    uv.push(-1, 0, 1, 0, -1, 1, 1, 0, 1, 1, -1, 1)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  const m = new T.ShaderMaterial({
    vertexShader: `varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 st;void main(){
     float a=(1.-smoothstep(.57,1.,abs(st.x)))*pow(clamp(1.-st.y,0.,1.),1.37);
     gl_FragColor=vec4(.001,.003,.006,a*.93);
   }`,
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    forceSinglePass: true,
  })
  const band = new T.Mesh(geo, m)
  band.renderOrder = -12
  scene.add(band)
}
export class Debris {
  constructor(scene, seed) {
    this.sky = veil(scene, seed ^ 4321)
    const r = random(seed ^ 0xfe394d2)
    const medium = mineral(this.sky.material.uniforms.grade),
      proxy = new T.Object3D()
    const anchors = [
      [14, -4, -25, 4.95],
      [37, -3, -11, 7.8],
      [-33, -6, 9, 5.81],
      [-27, -6, -26, 2.43],
      [-12, -12, -24, 1.95],
      [24, -7, 20, 5.4],
      [-12, -9, 27, 3.12],
      [42, -10, 1, 4.28],
      [-48, -11, -21, 8.2],
      [9, -20, -10, 1.84],
    ]
    const rocks = anchors.map(([x, y, z, r]) => ({ x, y, z, r }))
    shafts(scene, rocks)
    this.groups = []
    for (let id = 0; id < 5; id++) {
      const tier = Math.max(0, id - 2)
      const entries = tier === 0 ? rocks.filter((_, i) => i % 3 === id) : rocks
      const count = [entries.length, 157, 1090][tier]
      const layer = new T.InstancedMesh(rock(411 + id, [20, 2, 0][tier]), medium, count)
      layer.frustumCulled = false
      const list = []
      for (let i = 0; i < count; i++) {
        let { x, y, z, r: radius } = entries[i % entries.length]
        if (tier !== 0) {
          const a = r() * TAU,
            d = (0.92 + r() * 1.83) * radius
          x += Math.cos(a) * d
          z += Math.sin(a) * d
          y -= r() * 10
          if (tier === 2 && r() < 0.55) {
            x = r() * 120 - 60
            z = r() * 110 - 60
            y = -4 - r() * 22
          }
          radius = tier === 1 ? 0.09 + Math.pow(r(), 3) * 0.72 : 0.043 + Math.pow(r(), 4) * 0.21
        }
        const size = [radius * (0.64 + 0.76 * r()), radius * (0.64 + 0.49 * r()), radius * (0.47 + 0.7 * r())]
        const angles = [r() * 6, r() * 6, r() * 6]
        list.push({ x, y, z, size, angles, spin: r() - 0.5 })
        proxy.position.set(x, y, z)
        proxy.scale.set(...size)
        proxy.rotation.set(...angles)
        proxy.updateMatrix()
        layer.setMatrixAt(i, proxy.matrix)
      }
      scene.add(layer)
      this.groups.push({ layer, list })
    }
    const dots = new T.BufferGeometry(),
      points = [],
      inks = []
    for (let i = 0; i < 3600; i++) {
      const l = 0.02 + r() ** 5 * (i < 450 ? 1.6 : 0.37)
      points.push(r() * 170 - 85, i < 450 ? -2 - r() * 4 : -8 - r() * 55, r() * 140 - 70)
      inks.push(l, l * 0.97, l * (0.78 + r() * 0.48))
    }
    dots.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    dots.setAttribute('color', new T.Float32BufferAttribute(inks, 3))
    const dust = (this.dust = new T.Points(
      dots,
      new T.PointsMaterial({
        vertexColors: true,
        size: 1.73,
        sizeAttenuation: false,
        blending: T.AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    ))
    scene.add(dust)
    this.proxy = proxy
  }
  render(t, s, aspect, drift) {
    const u = this.sky.material.uniforms
    u.aspect.value = aspect
    u.epoch.value = s.stage
    const g = u.grade.value
    if (s.spec.light === 'ice') g.set(0.34, 0.86, 1.84)
    else if (s.spec.light === 'eclipse') g.set(0.34, 0.177, 0.3)
    else g.set(1, 1, 1)
    const density = Math.min(1, s.spec.activity)
    this.dust.geometry.setDrawRange(0, Math.round(3600 * density))
    for (const v of this.groups.slice(3)) v.layer.count = Math.ceil(v.list.length * density)
    u.offset.value.set(s.x * 0.0012 + drift * 0.014, s.y * 0.00082)
    this.dust.position.set(Math.sin(t * 0.063) * 4, 0, (t % 180) * 0.076)
    const proxy = this.proxy
    for (const { layer, list } of this.groups.slice(0, 4)) {
      list.forEach(({ x, y, z, size, angles, spin }, i) => {
        proxy.position.set(x, y, z)
        proxy.scale.set(...size)
        proxy.rotation.set(angles[0] + t * 0.018, angles[1] + t * 0.11 * spin, angles[2])
        proxy.updateMatrix()
        layer.setMatrixAt(i, proxy.matrix)
      })
      layer.instanceMatrix.needsUpdate = true
    }
  }
  dispose() {
    this.sky.tex.dispose()
  }
}
