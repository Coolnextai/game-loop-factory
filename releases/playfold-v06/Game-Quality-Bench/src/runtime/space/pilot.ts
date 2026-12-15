import * as T from 'three'
import type { Game } from '../../core/play.ts'
import { clamp, has, type Spec } from '../../core/spec.ts'
import { riding, railFrames } from '../../core/orbit.ts'
import { meshData } from './asset.ts'
import { glow, lit, makeTexture, metal, Parts } from './geometry.ts'
const ink = 0x213244,
  orange = 0xee6119
const smooth = (t: number, a: number, b: number) => T.MathUtils.smoothstep(t, a, b)
const P = Math.PI
export function pilot(im: HTMLImageElement, light: T.Texture) {
  const raw = meshData.get(im)!
  const body = new T.BufferGeometry()
  const { positions: v, normals, uv, index } = raw
  body.setAttribute('position', new T.BufferAttribute(v, 3))
  body.setAttribute('normal', new T.BufferAttribute(normals, 3))
  body.setAttribute('uv', new T.BufferAttribute(uv, 2))
  body.setIndex(new T.BufferAttribute(index, 1))
  const count = v.length / 3,
    skin = new Uint16Array(count * 4),
    weights = new Float32Array(count * 4)
  // Two articulating chains per limb. The backpack, helmet and collar are rigid relative to the spine.
  const bones: T.Bone[] = []
  const bone = (parent: T.Bone | undefined, x: number, y: number, z: number) => {
    const b = new T.Bone()
    b.position.set(x, y, z)
    if (parent) parent.add(b)
    bones.push(b)
    return b
  }
  const pelvis = bone(undefined, 0, 0, 0),
    torso = bone(pelvis, 0, 0.01, 0)
  const limbs = [-1, 1].map(sign => {
    const hip = bone(pelvis, sign * 0.125, -0.096, 0),
      knee = bone(hip, sign * 0.023, -0.34, 0.012)
    const foot = bone(knee, sign * 0.034, -0.371, -0.018)
    const shoulder = bone(torso, sign * 0.22, 0.536, -0.006)
    const elbow = bone(shoulder, sign * 0.104, -0.265, 0.012)
    return { hip, knee, foot, shoulder, elbow, sign }
  })
  const dye = new T.Color(),
    rim = new T.Color()
  const suitColors = (style: Spec['hero']) => {
    dye.set(style === 'rabbit' ? 0xff7d33 : style === 'fox' ? 0x457cab : 0xe7ebdf)
    rim.set(style === 'rabbit' ? 0xe8edf0 : 0xff5916)
  }
  for (let i = 0; i < count; i++) {
    const x = Math.abs(v[3 * i]),
      y = v[3 * i + 1],
      z = v[3 * i + 2]
    const st = v[3 * i] < 0 ? 2 : 7
    const ax = 0.194 + 0.09 * clamp((0.43 - y) / 0.41, 0, 1)
    const arm = x > ax - 0.054 && y > -0.26 && y < 0.625 && z > -0.16
    const write = (slot: number, index: number, w: number) => {
      skin[4 * i + slot] = index
      weights[4 * i + slot] = w
    }
    if (arm) {
      const taper = smooth(y, 0.034, 0.235)
      const amp =
        smooth(x, ax - 0.005 - taper * 0.056, ax + 0.009 + taper * 0.06) *
        (1 - smooth(y, 0.5, 0.62)) *
        smooth(z, -0.166, -0.12)
      const elbow = 1 - smooth(y, 0.189, 0.337)
      write(0, 1, 1 - amp)
      write(1, st + 3, amp * (1 - elbow))
      write(2, st + 4, amp * elbow)
    } else if (y < -0.056) {
      const leg = 1 - smooth(y, -0.192, -0.056),
        knee = 1 - smooth(y, -0.52, -0.36),
        foot = 1 - smooth(y, -0.848, -0.752)
      write(0, 0, 1 - leg)
      write(1, st, leg * (1 - knee))
      write(2, st + 1, knee * (1 - foot))
      write(3, st + 2, foot)
    } else {
      const u = smooth(y, -0.056, 0.115)
      write(0, 0, 1 - u)
      write(1, 1, u)
    }
  }
  body.setAttribute('skinIndex', new T.Uint16BufferAttribute(skin, 4))
  body.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4))
  const orm = makeTexture(raw.orm, false, false)
  const cloth = new T.MeshStandardMaterial({
    map: makeTexture(im, true, false),
    normalMap: makeTexture(raw.normal, false, false),
    normalScale: new T.Vector2(1.15, -1.15),
    roughnessMap: orm,
    metalnessMap: orm,
    metalness: 0.64,
    roughness: 0.91,
  })
  // Use the undeformed position for crisp manufactured seams. The mesh has no garment masks.
  cloth.onBeforeCompile = shader => {
    shader.uniforms.dye = { value: dye }
    shader.uniforms.rim = { value: rim }
    shader.vertexShader =
      'varying vec3 restPos;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nrestPos=position;')
    shader.fragmentShader =
      'varying vec3 restPos;uniform vec3 dye;uniform vec3 rim;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
    #include <map_fragment>
    float suitY=restPos.y,suitX=abs(restPos.x),suitZ=restPos.z;
    vec3 graphite=vec3(.018,.037,.056);
    vec3 plate=vec3(.43,.52,.58);
    vec3 fabric=dye;
    if(suitX>.256-.1*max(0.,suitY)&&suitY>-.25&&suitY<.608&&suitZ>-.15) {
      float h=suitY-.24*(suitX-.32);
      if(h<.077||(h>.247&&h<.302)) fabric=graphite;
      if(h>.394) fabric=plate;
      if(h>.334&&h<.398||h>.112&&h<.141) fabric=rim;
      if(h>.353&&h<.358||h>.162&&h<.168)fabric=graphite;
      if(h>.447&&h<.539&&suitX>.278) fabric=graphite;
    }else if(suitY<-.094){
      if(suitY<-.77||suitY<-.366&&suitY>-.467)fabric=graphite;
      if(suitY>-.728&&suitY<-.705||suitY>-.696&&suitY<-.681)fabric=rim;
      if(suitY<-.32&&suitY>-.528&&suitZ>.064)fabric=plate;
      if(suitY<-.12&&suitY>-.276&&suitX>.19)fabric=plate;
      if(suitY<-.911)fabric=vec3(.009);
    }else if(suitY>.56){
      fabric=vec3(.86,.91,.9);
      if(suitY>.713&&suitY<.735&&suitZ<-.10)fabric=rim;
    }else if(suitY<-.012||suitZ<-.18)fabric=graphite;
    else if(suitY<.091)fabric=plate;
    float stitch=sin(1150.*suitY)*sin(910.*suitX);
    diffuseColor.rgb*=fabric*(.97+.04*stitch);
    `,
      )
  }
  const suit = new T.SkinnedMesh(body, cloth)
  suit.frustumCulled = false
  suit.add(pelvis)
  suit.bind(new T.Skeleton(bones))
  suit.castShadow = true
  suit.receiveShadow = true
  const pivot = new T.Group()
  pivot.add(suit)
  const pack = new Parts(),
    emit = new Parts()
  // Independent mechanical layers cast a recognizable silhouette even at thumbnail scale.
  pack.bevel(ink, 0, 0.355, -0.298, 0.437, 0.606, 0.095, 0.04)
  pack.bevel(0x899596, 0, 0.376, -0.326, 0.36, 0.505, 0.07, 0.03)
  pack.bevel(0xc1c8c2, 0, 0.57, -0.347, 0.342, 0.14, 0.06, 0.019)
  pack.box(ink, 0.044, 0.581, -0.381, 0.194, 0.045, 0.01)
  pack.box(orange, -0.109, 0.583, -0.38, 0.054, 0.044, 0.01)
  for (let i = 0; i < 5; i++) pack.box(0x9ca8a6, 0.115 - 0.018 * i, 0.58, -0.388, 0.009, 0.018, 0.005)
  // Oxygen column and battery; the bright inserts are attached to the backpack bones.
  pack.bevel(0x0d1822, 0, 0.341, -0.368, 0.268, 0.291, 0.052)
  pack.bevel(0x445666, 0, 0.124, -0.357, 0.31, 0.127, 0.064)
  for (let i = 0; i < 5; i++) pack.box(0x0f1a25, 0, 0.09 + i * 0.018, -0.392, 0.244, 0.01, 0.012)
  for (const sign of [-1, 1]) {
    pack.tube(ink, sign * 0.203, 0.288, -0.305, 0.048, 0.393)
    pack.tube(0xc2c7be, sign * 0.203, 0.304, -0.305, 0.052, 0.29)
    for (const y of [0.18, 0.387, 0.415])
      pack.tube(y === 0.387 ? orange : 0x364959, sign * 0.203, y, -0.305, 0.054, 0.024)
    pack.tube(0x2c3a42, sign * 0.203, 0.079, -0.305, 0.054, 0.067)
    emit.tube(0x77eaff, sign * 0.203, 0.045, -0.305, 0.038, 0.013)
    pack.box(ink, sign * 0.162, 0.329, -0.365, 0.027, 0.252, 0.013)
    pack.box(orange, sign * 0.16, 0.454, -0.369, 0.029, 0.047, 0.014)
    pack.box(0x40494c, sign * 0.173, 0.743, -0.038, 0.046, 0.134, 0.118)
    emit.box(0xffb347, sign * 0.174, 0.756, -0.1, 0.031, 0.025, 0.012)
    for (let n = 0; n < 3; n++)
      emit.box(0x85a8ad, sign * 0.095, 0.414 - 0.028 * n, -0.399, 0.023, 0.01, 0.005)
  }
  pack.tube(ink, -0.178, 0.657, -0.266, 0.012, 0.227)
  pack.tube(0x49525b, -0.178, 0.825, -0.266, 0.005, 0.165)
  emit.tube(0xff8134, -0.178, 0.913, -0.266, 0.009, 0.02)
  pack.tube(0x273647, 0, 0.615, 0, 0.165, 0.076)
  pack.tube(orange, 0, 0.631, 0, 0.168, 0.015)
  const casing = pack.build(metal())
  casing.castShadow = true
  torso.add(casing, emit.build(lit()))
  const gauge = new T.Mesh(
    new T.BoxGeometry(0.075, 0.226, 0.018),
    new T.MeshBasicMaterial({ color: 0x75faff, toneMapped: false }),
  )
  torso.add(gauge)
  const caps = new Parts()
  for (let i = 0; i <= 6; i++) caps.box(0x10252f, 0, 0.226 + 0.0377 * i, -0.415, 0.081, 0.005, 0.004)
  torso.add(caps.build(lit()))
  const halo = glow(light, 0x42d8ff, 0.27, 0.49, 0.48)
  halo.position.set(0, 0.343, -0.43)
  torso.add(halo)
  const jet = [-1, 1].map(sign => {
    const fx = glow(light, 0x64eaff, 0.39, 0.79)
    fx.position.set(sign * 0.203, -0.041, -0.34)
    torso.add(fx)
    return fx
  })
  const shadow = new T.Mesh(
    new T.SphereGeometry(0.52, 26, 16),
    new T.MeshBasicMaterial({
      color: 0x79faff,
      transparent: true,
      opacity: 0.22,
      wireframe: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  shadow.scale.y = 1.8
  shadow.position.y = 0.02
  suit.add(shadow)
  const airfoil = new T.Group(),
    wing = new Parts(),
    edge = new Parts()
  const exhaust = [-1, 1].map(d => {
    wing.box(0x1f3645, d * 0.72, 0.29, -0.28, 1.2, 0.098, 0.47, 0, -d * 0.27, d * 0.087)
    wing.box(0xe9e8da, d * 0.79, 0.342, -0.29, 1.01, 0.039, 0.4, 0, -d * 0.27, d * 0.087)
    wing.box(0xa44019, d * 1.18, 0.37, -0.4, 0.26, 0.09, 0.46, 0, -d * 0.27, d * 0.087)
    wing.box(0x303a4a, d * 1.26, 0.47, -0.41, 0.072, 0.37, 0.43, 0, 0, d * -0.28)
    wing.tube(0x273541, d * 0.614, 0.23, -0.454, 0.143, 0.69, Math.PI * 0.5)
    wing.tube(0xa8bdc8, d * 0.614, 0.23, -0.72, 0.15, 0.12, Math.PI * 0.5)
    edge.tube(0x66faff, d * 0.614, 0.23, -0.811, 0.111, 0.082, Math.PI * 0.5)
    edge.box(0x8ffaff, d * 1.268, 0.644, -0.418, 0.088, 0.05, 0.37)
    const plume = glow(light, 0x67eaff, 0.73, 0.87, 0.94)
    plume.position.set(d * 0.614, 0.23, -0.91)
    airfoil.add(plume)
    return plume
  })
  airfoil.add(wing.build(metal()), edge.build(lit()))
  pivot.add(airfoil)
  function pose(g: Game, t: number) {
    const { spec: s, state: z } = g,
      o = z.orbit!
    suitColors(s.hero)
    const speed = clamp(Math.hypot(z.vx, z.vy) / ((6.55 * s.speed) / 100), 0, 1)
    const phase = (o.steps * P) / 1.54,
      jumping = z.ground < 0,
      sprint = !!z.dash
    const arc = riding(g) ? Math.sin((P * (z.t - o.railAt)) / railFrames) : 0
    const h = jumping ? 0 : speed * (0.041 * Math.cos(phase * 2) - 0.046)
    const land = 1 - clamp((z.t - z.lastLand) / 13, 0, 1)
    const breathe = Math.sin(t * 0.046)
    pivot.position.set(z.x, 0.952 + o.h + h - 0.052 * Math.sin(P * land), -z.y)
    const glide = s.mission === 'flight'
    airfoil.visible = glide
    pivot.rotation.order = 'YXZ'
    pivot.rotation.x = glide ? 0.43 - o.dh * 0.037 : 0
    pivot.rotation.z = glide ? z.vx * 0.052 : 0
    for (const fx of exhaust) fx.scale.set(0.71, sprint ? 1.4 : 0.76 + 0.075 * Math.sin(t * 0.76), 1)
    pivot.rotation.y = o.yaw
    torso.rotation.x = 0.035 + arc * 0.326 + 0.012 * breathe + (sprint ? 0.54 : speed * 0.185) + 0.18 * land
    torso.rotation.y = 0.105 * speed * Math.sin(phase) + 0.02 * breathe
    torso.rotation.z =
      arc * 0.281 * Math.tanh(z.vx / 2) -
      0.046 * speed * Math.sin(phase) -
      0.09 * Math.sin(P * clamp((z.t - o.damagedAt) / 28, 0, 1))
    for (const { hip, knee, foot, shoulder, elbow, sign } of limbs) {
      const stride = Math.sin(phase) * sign
      const swing = speed * stride
      const back = Math.max(0, -Math.cos(phase) * sign) * speed
      hip.rotation.x = jumping
        ? sign > 0
          ? -1.05
          : 0.15
        : sprint
          ? sign > 0
            ? -0.54
            : 0.72
          : -0.68 * swing - 0.23 * speed - 0.26 * land
      hip.rotation.z = sign * (jumping ? 0.14 : 0.035)
      knee.rotation.x = jumping
        ? sign > 0
          ? 1.03
          : 0.84
        : sprint
          ? 0.62
          : 0.055 + 1.02 * back + 0.08 * speed + 0.45 * land
      foot.rotation.x = (jumping ? 0.14 : 0.03) - 0.24 * back - 0.12 * land
      shoulder.rotation.x = jumping
        ? 0.54 * sign
        : sprint
          ? 0.83
          : 0.51 * swing - 0.08 * speed + 0.035 * breathe
      shoulder.rotation.z = sign * (jumping ? 0.37 + 0.67 * arc : sprint ? 0.23 : 0.044 + 0.028 * breathe)
      elbow.rotation.x = jumping ? -0.38 : sprint ? -0.36 : -0.21 - 0.59 * speed
      elbow.rotation.z = -sign * 0.13
      if (glide) {
        hip.rotation.x = 0.26 + 0.094 * sign
        knee.rotation.x = 0.45
        foot.rotation.x = 0.11
        shoulder.rotation.x = 0.39
        shoulder.rotation.z = sign * 1.12
        elbow.rotation.x = -0.39
        torso.rotation.x = 0.24
        torso.rotation.z = 0.04 * Math.sin(t * 0.08)
        torso.rotation.y = 0
      }
    }
    const f = clamp(o.air / (s.goal * 60), 0.004, 1)
    gauge.scale.y = f
    gauge.position.set(0, 0.226 + 0.113 * f, -0.402)
    const hue = o.air < 900 ? 0xff4f23 : 0x5df6ff
    gauge.material.color.set(hue)
    halo.material.color.set(hue)
    shadow.visible = o.guard
    for (const flame of jet) {
      const k = arc > 0.1 ? 0.72 * arc : sprint ? 1 : jumping && has(s, 'jets') && z.jumps === 2 ? 0.72 : 0
      flame.visible = k > 0
      flame.scale.set(0.4, 0.96 * k + 0.18 * Math.sin(t * 1.79), 1)
      flame.material.opacity = 0.93
      flame.position.y = -0.076 * k
    }
  }
  return { pivot, pose }
}
