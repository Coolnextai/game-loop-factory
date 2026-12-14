import * as T from 'three'
import type { Game } from '../../core/play.ts'
import { has, clamp, rand } from '../../core/spec.ts'
import { wave, hasCache, endY } from '../../core/orbit.ts'
import { addRails } from './rail.ts'
import { breach } from './expedition.ts'
import { vista } from './vista.ts'
import { Parts, lit, metal, glow, makeTexture } from './geometry.ts'

const steel = 0x405368,
  shade = 0x1d2b39,
  edge = 0x8d9fa6,
  ice = 0xdaf3ff,
  orange = 0xe87721,
  gold = 0xffb145,
  cyan = 0x79faff
const pi = Math.PI
export function station(g: Game, image: HTMLImageElement, hullImage: HTMLImageElement, halo: T.Texture) {
  const terrain = new T.Group()
  const road = g.region!,
    lines = lit(),
    beams = metal(),
    map = makeTexture(image, true)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.anisotropy = 8
  const floor = new T.MeshStandardMaterial({
    map,
    bumpMap: map,
    bumpScale: 0.032,
    metalness: 0.33,
    roughness: 0.57,
  })
  const staticParts = new Parts(),
    power = new Parts()
  const sectors = road.decks.map(tile => {
    const anchor = new T.Group()
    terrain.add(anchor)
    anchor.position.set(tile.x, 0, -tile.y)
    const { w, d, kind } = tile,
      short = kind === 'bridge' || kind === 'detour',
      detour = kind === 'detour'
    const c = detour ? 0x429aaa : orange,
      l = detour ? cyan : gold
    const top = new T.PlaneGeometry(w, d)
    const uv = top.attributes.uv
    for (let i = 0; i < uv.count; i++)
      uv.setXY(
        i,
        uv.getX(i) * Math.max(1, Math.round(w / 3.38)),
        uv.getY(i) * Math.max(1, Math.round(d / 3.2)),
      )
    const panel = new T.Mesh(top, floor)
    panel.rotation.x = -pi / 2
    panel.receiveShadow = true
    anchor.add(panel)
    const frame = new Parts(),
      strips = new Parts()
    frame.box(shade, 0, -0.39, 0, w, 0.748, d)
    frame.box(steel, 0, -0.79, 0, w - 0.46, 0.26, d - 0.32)
    frame.box(shade, 0, -1.09, 0, w - 0.93, 0.36, d - 0.58)
    if (!short) {
      frame.tube(steel, 0, -6.21, 0, 2.8, 10)
      frame.tube(shade, 0, -2.2, 0, 3.4, 0.86)
      frame.tube(orange, 0, -2.49, 0, 3.45, 0.19)
      for (let n = 0; n < 10; n++)
        frame.tube(
          steel,
          Math.sin((2 * pi * n) / 10) * 2.85,
          -11,
          Math.cos((2 * pi * n) / 10) * 2.85,
          0.23,
          21,
        )
    }
    const rail = w / 2 - 0.13
    for (const s of [-1, 1]) {
      const edgeX = s * rail
      frame.box(steel, edgeX, -0.097, 0, 0.286, 0.246, d)
      frame.box(c, edgeX - s * 0.247, 0.009, 0, 0.121, 0.013, d - 0.12)
      frame.box(edge, edgeX - s * 0.407, 0.012, 0, 0.022, 0.014, d - 0.21)
      frame.box(0x1f2e38, edgeX, -0.42, 0, 0.387, 0.19, d - 0.12)
      if (!short) {
        // Discontinuous rails keep the entrance to both paths completely open.
        frame.box(0x394854, edgeX, 0.488, 0.11, 0.061, 0.117, d - 6.8)
        frame.box(edge, edgeX, 0.791, 0.11, 0.067, 0.067, d - 6.76)
        frame.box(0x152536, edgeX, 0.312, 0.11, 0.052, 0.21, d - 6.79)
        for (let t = 0; t <= 4; t++) {
          const dz = (d - 6.8) * (t / 4 - 0.5) + 0.11
          frame.box(steel, edgeX, 0.425, dz, 0.148, 0.89, 0.134)
          frame.box(c, edgeX, 0.724, dz, 0.156, 0.122, 0.143)
          strips.box(ice, edgeX, 0.856, dz, 0.161, 0.037, 0.149)
        }
        frame.box(shade, edgeX - s * 0.86, -0.002, 0, 0.22, 0.03, d)
        for (let k = -2; k <= 2; k++) {
          frame.box(steel, edgeX - s * 0.86, 0.018, k * 2.32, 0.198, 0.018, 2.14)
          strips.box(0xc3e9ff, edgeX - s * 0.86, 0.032, k * 2.32, 0.041, 0.015, 1.39)
        }
      }
      const n = Math.max(4, Math.round(d / 2.76))
      for (let i = 0; i < n; i++) {
        const dz = d * ((i + 0.5) / n - 0.5)
        frame.box(edge, edgeX, -0.318, dz, 0.396, 0.69, 0.27)
        frame.box(shade, edgeX - s * 0.055, 0.035, dz, 0.247, 0.023, 1.53)
        strips.box(i % 3 === 1 ? l : ice, edgeX - s * 0.055, 0.053, dz, 0.084, 0.014, 1.24)
        frame.box(c, s * (rail + 0.056), -0.63, dz, 0.329, 0.203, 0.22)
        if (short) frame.box(steel, edgeX - s * 0.19, -0.911, dz, 0.195, 0.28, (d / n) * 1.16, s * 0.46)
      }
      const lip = s * (d / 2 - 0.162)
      if (kind === 'bridge' || (kind === 'hub' && !(tile.area === 0 && s > 0))) {
        frame.box(shade, 0, 0.014, lip, Math.min(w, 6.78), 0.023, 0.29)
        const cols = kind === 'hub' ? 20 : 14
        for (let j = 0; j < cols; j++)
          frame.box(c, (j - (cols - 1) / 2) * 0.32, 0.03, lip, 0.141, 0.009, 0.217, 0, 0.38)
        strips.box(l, 0, 0.031, lip + s * 0.132, Math.min(w, 6.78), 0.011, 0.03)
      }
    }
    if (!detour && kind !== 'end') {
      // Painted running line marks the shorter course. Small beacons mark where to launch.
      const route = kind === 'hub' && tile.area < g.spec.length ? road.areas[tile.area].main - tile.x : 0
      const focus = kind === 'hub' ? -(d * 0.5 - 2.23) : d * 0.5 - 2.22
      for (let i = 0; i < 3; i++)
        for (const s of [-1, 1]) {
          const dz = focus + 0.46 * i
          frame.box(0xdcb477, route + s * 0.34, 0.013, dz, 0.741, 0.019, 0.11, 0, -s * 0.391)
        }
      if (kind === 'hub' && tile.area < g.spec.length) {
        const f = road.areas[tile.area],
          dir = Math.sign(f.side - f.x)
        for (let i = 0; i < 3; i++)
          for (const s of [-1, 1])
            strips.box(
              0x81e7ed,
              dir * (3.18 + 0.48 * i),
              0.03,
              -d * 0.5 + 1.44 + s * 0.24,
              0.116,
              0.02,
              0.501,
              0,
              -s * dir * 0.425,
            )
        for (const s of [-1, 1]) {
          frame.box(steel, route + 2.42 * s, 0.166, -d * 0.5 + 0.323, 0.416, 0.363, 0.576)
          frame.box(orange, route + 2.42 * s, 0.32, -d * 0.5 + 0.323, 0.421, 0.165, 0.582)
          strips.box(0xffebba, route + 2.42 * s, 0.399, -d * 0.5 + 0.323, 0.231, 0.042, 0.392)
        }
      }
    }
    const chassis = frame.build(beams)
    chassis.receiveShadow = true
    anchor.add(chassis, strips.build(lines))
    return { tile, anchor }
  })

  const targets = [
    ...road.areas.map(f => ({ x: f.end, y: f.start + 34 })),
    { x: road.endX, y: endY(g.spec) },
  ].map(({ x, y }, i) => {
    const station = new T.Group(),
      portal = i === road.areas.length
    terrain.add(station)
    station.position.set(x, 0, -y)
    const k = portal ? 1.84 : 1
    const rim = new Parts(),
      litParts = new Parts(),
      spinner = new Parts()
    const r = 1.88 * k,
      h = 1.87 * k
    rim.ring(shade, 0, h, 0, r, 0.265 * k, pi * 2, 0, 64)
    rim.ring(edge, 0, h, 0.114 * k, r + 0.151 * k, 0.066 * k)
    rim.ring(0xb76e43, 0, h, 0.187 * k, r - 0.184 * k, 0.05 * k)
    rim.ring(steel, 0, h, -0.17 * k, r + 0.24 * k, 0.115 * k)
    litParts.ring(0xffffff, 0, h, 0.222 * k, r - 0.155 * k, 0.036 * k, pi * 2, 0, 80)
    litParts.ring(0xffffff, 0, h, 0.055 * k, r - 0.31 * k, 0.031 * k, pi * 2, 0, 80)
    for (let j = 0; j < 16; j++) {
      const a = (j * pi) / 8
      const xx = Math.sin(a),
        yy = Math.cos(a)
      rim.box(
        j % 2 ? steel : shade,
        xx * (r + 0.19 * k),
        h + yy * (r + 0.19 * k),
        0,
        0.31 * k,
        0.441 * k,
        0.767 * k,
        0,
        0,
        -a,
      )
      rim.box(
        j % 4 ? edge : orange,
        xx * (r + 0.244 * k),
        h + yy * (r + 0.244 * k),
        0.395 * k,
        0.27 * k,
        0.284 * k,
        0.037 * k,
        0,
        0,
        -a,
      )
      litParts.box(
        0xfff7ec,
        xx * (r + 0.245 * k),
        h + yy * (r + 0.245 * k),
        0.423 * k,
        0.069 * k,
        0.24 * k,
        0.014 * k,
        0,
        0,
        -a,
      )
      if (j % 4 === 0) {
        spinner.ring(0xffedcb, 0, 0, 0.035 * k, r + 0.45 * k, 0.029 * k, 1.21, a, 18)
        spinner.ring(0xffffff, 0, 0, 0.041 * k, r + 0.506 * k, 0.011 * k, 0.36, a, 10)
      }
    }
    for (const s of [-1, 1]) {
      rim.box(steel, s * r * 0.788, 0.435 * k, 0, 0.711 * k, 0.911 * k, 1.174 * k)
      rim.box(orange, s * r * 0.788, 0.181 * k, 0, 0.739 * k, 0.166 * k, 1.19 * k)
      rim.box(shade, s * r * 0.788, 0.536 * k, 0.591 * k, 0.354 * k, 0.47 * k, 0.061 * k)
      litParts.box(0xffffff, s * r * 0.788, 0.576 * k, 0.631 * k, 0.073 * k, 0.291 * k, 0.025 * k)
    }
    const litRing = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
    const parts = rim.build(beams)
    parts.castShadow = true
    const circle = spinner.build(litRing)
    circle.position.y = h
    station.add(parts, litParts.build(litRing), circle)
    const shine = [-1, 1].map(s => {
      const sprite = glow(halo, gold, 2.51 * k, 1.75 * k, 0.86)
      sprite.position.set(s * (r - 0.15 * k), h, 0.412 * k)
      station.add(sprite)
      return sprite
    })
    const shaft = new T.Mesh(
      new T.CylinderGeometry(0.044, 0.178, 18, 8, 1, true),
      new T.MeshBasicMaterial({
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    )
    shaft.position.y = h + r + 9
    station.add(shaft)
    return { station, circle, litRing, shine, shaft, i }
  })
  const devices = road.areas.map(f => {
    const cache = new T.Group()
    cache.position.set(f.side, 0, -f.start - 17)
    const frame = new Parts(),
      lamp = new Parts()
    frame.tube(shade, 0, 0.132, 0, 0.601, 0.264)
    frame.tube(steel, 0, 0.52, 0, 0.322, 0.77)
    frame.tube(edge, 0, 0.914, 0, 0.401, 0.143)
    for (const y of [0.321, 0.793]) lamp.tube(cyan, 0, y, 0, 0.346, 0.113)
    for (const x of [-1, 1]) frame.box(edge, x * 0.31, 0.532, 0, 0.14, 0.762, 0.459)
    cache.add(frame.build(beams), lamp.build(lines))
    const gem = new T.Mesh(new T.OctahedronGeometry(0.213), new T.MeshBasicMaterial({ color: cyan }))
    const flare = glow(halo, cyan, 1.76, 2.46, 0.87)
    cache.add(gem, flare)
    const barrier = new T.Group()
    const glowLine = new T.MeshBasicMaterial({
      color: 0xff3812,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    const plume = new T.Mesh(
      new T.PlaneGeometry(5.35, 0.754),
      new T.ShaderMaterial({
        vertexShader:
          'varying vec2 vUV; void main(){vUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:
          'varying vec2 vUV; void main(){float a=pow(1.-vUV.y,2.)*.81+.14;gl_FragColor=vec4(1.,.071,.006,a);}',
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        side: T.DoubleSide,
      }),
    )
    plume.position.y = 0.39
    barrier.add(plume)
    const pulses = new Parts()
    for (let i = 0; i < 4; i++)
      pulses.box(0xffffff, 0, 0.038 + 0.208 * i, 0, 5.46, i === 0 ? 0.065 : 0.027, 0.081)
    barrier.add(pulses.build(glowLine))
    const lights = [-1, 1].map(s => {
      const flare = glow(halo, 0xff4111, 2, 1.062)
      flare.position.set(s * 2.44, 0.43, 0.061)
      barrier.add(flare)
      return flare
    })
    terrain.add(cache, barrier)
    return { f, cache, gem, flare, barrier, plume, glowLine, lights }
  })
  // Antenna arrays, tension cables and distant broken station structures give the void scale.
  const random = rand(g.spec.seed * 51 + g.seed + 87)
  const arch = new Parts(),
    lamps = new Parts()
  for (const f of road.areas) {
    for (const sign of [-1, 1]) {
      const x = f.x + sign * (11 + random() * 3.4),
        y = -(f.start + 4 + random() * 9),
        h = 3 + random() * 6
      staticParts.box(steel, x, -6, y, 2.2, 12 + h, 3.16)
      staticParts.box(shade, x, -11, y, 2.46, 21, 2.39)
      staticParts.box(orange, x, h * 0.5 - 2.09, y, 2.35, 0.35, 3.28)
      staticParts.box(shade, x, h * 0.5 - 0.37, y, 2.43, 0.933, 3.31)
      power.box(ice, x, h * 0.5 - 0.37, y + 1.663, 1.85, 0.179, 0.067)
      staticParts.tube(steel, x, h * 0.5 + 1.72, y, 0.28, 3.61)
      staticParts.tube(edge, x, h * 0.5 + 4.24, y, 0.061, 3.1)
      power.tube(0xff7321, x, h * 0.5 + 5.66, y, 0.1, 0.39)
      for (let n = 0; n < 3; n++)
        staticParts.box(shade, x, h * 0.5 + 0.81 + n * 0.317, y, 1.82 + n * 0.319, 0.106, 0.113)
      for (let n = 0; n < 11; n++) {
        const t = n / 10,
          y0 = 1.57 * (1 - t) + 0.08
        staticParts.box(steel, x - sign * (0.36 * n), y0 - 2.19, y - 1.53, 0.21, 0.147, 0.16)
      }
      const endZ = -(f.start + 28),
        span = endZ - y
      for (let n = 0; n < 14; n++) {
        const at = (i: number) => h * 0.5 + 1.33 - 3.7 * Math.sin((i / 14) * pi) - i / 6.3
        const dz = span / 14,
          dy = at(n + 1) - at(n)
        staticParts.box(
          shade,
          x,
          (at(n) + at(n + 1)) * 0.5,
          y + dz * (n + 0.5),
          0.038,
          0.04,
          Math.hypot(dy, dz) + 0.027,
          Math.atan(-dy / dz),
        )
      }
      staticParts.tube(steel, x, -5.3, endZ, 0.24, 10.6 + 2 * atAnchor(h))
      staticParts.tube(orange, x, atAnchor(h) - 0.22, endZ, 0.292, 0.222)
    }
  }
  function atAnchor(h: number) {
    return h * 0.5 + 1.33 - 14 / 6.3
  }
  const hull = makeTexture(hullImage, true)
  hull.wrapS = hull.wrapT = T.RepeatWrapping
  const truss = new T.MeshStandardMaterial({
    map: hull,
    roughness: 0.76,
    metalness: 0.23,
    bumpMap: hull,
    bumpScale: 0.043,
    vertexColors: true,
    transparent: true,
    depthWrite: true,
  })
  truss.onBeforeCompile = shader => {
    shader.vertexShader =
      'varying float worldHeight;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nworldHeight=position.y;',
      )
    shader.fragmentShader =
      'varying float worldHeight;\n' +
      shader.fragmentShader
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= 7.;')
        .replace(
          '#include <fog_fragment>',
          `
       float haze=1.-exp(-pow(vFogDepth*fogDensity*.58,2.));
       gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor*.72,haze);
       gl_FragColor.a*=smoothstep(-23.,-3.,worldHeight)*(1.-smoothstep(20.,90.,vFogDepth)*.83);
    `,
        )
  }
  function finish(parts: Parts) {
    const group = parts.build(truss)
    const { normal, position, uv } = group.geometry.attributes
    for (let i = 0; i < uv.count; i++) {
      const u = Math.abs(normal.getX(i)) > 0.55 ? position.getZ(i) : position.getX(i)
      const v = Math.abs(normal.getY(i)) > 0.72 ? position.getZ(i) : position.getY(i)
      uv.setXY(i, u / 5.3, v / 5.3)
    }
    return group
  }
  terrain.add(finish(staticParts), power.build(lines))
  for (let i = 0; i < 22; i++) {
    const x = (i % 2 ? 1 : -1) * (18 + random() * 47),
      z = -random() * (endY(g.spec) + 86)
    const h = random() * 10 - 7,
      w = 1 + random() * 3.4
    arch.box(0x31495a, x, h * 0.5 - 14, z, w, h + 28, w, 0, 0.183, random() * 0.103)
    arch.box(0x273642, x, h - 1.3, z, w * 1.21, 1.1, w * 1.21)
    arch.tube(0x344655, x, h + 1, z, w * 0.059, 2.6 + random() * 6.31)
    lamps.box(0xffb678, x, h - 1, z + w * 0.609, w * 0.83, 0.179, 0.039)
  }
  // The distant orbital arcs are interrupted by missing sections.
  for (const sign of [-1, 1]) {
    const x = sign * 31,
      y = -13,
      z = -108 + (sign === -1 ? 56 : 0)
    for (let i = 0; i < 13; i++) {
      if (i === 3 || i === 8) continue
      const theta = 0.118 + i * 0.224
      const rr = 21.3
      arch.ring(i % 2 ? steel : shade, x, y, z, rr, 1.032, 0.208, theta, 6)
      arch.ring(edge, x, y, z, rr + 1.1, 0.263, 0.209, theta, 6)
      lamps.ring(ice, x, y, z + 1, rr, 0.096, 0.178, theta, 4)
    }
  }
  terrain.add(finish(arch), lamps.build(lines))
  const updateVista = vista(g, terrain, halo)
  const railView = has(g.spec, 'rail') ? addRails(terrain, road.areas, halo) : undefined
  const chase = g.spec.mission === 'escape' ? breach(g, terrain, halo) : undefined
  function pose(game: Game, t: number) {
    chase?.(game, t)
    updateVista(game, t)
    railView?.(game, t)
    const { state: z, spec: s } = game,
      o = z.orbit!
    for (const { tile, anchor } of sectors) {
      const loose = tile.kind === 'bridge' && o.unstable === tile.area && o.collapseAt > 0
      const age = loose ? Math.max(z.t - o.collapseAt, 0) : 0
      anchor.visible = tile.y - z.y > -22 && tile.y - z.y < 113 && age < 100
      anchor.position.y = age ? -0.006 * age * age : loose ? 0.021 * Math.cos(t * 0.93) : 0
      anchor.rotation.z = age * 0.014
    }
    for (const { station, circle, litRing, shine, shaft, i } of targets) {
      const dist = -station.position.z - z.y
      station.visible = dist > -1.2 && dist < 111 && !(dist < 1.64 && i < z.stage)
      if (!station.visible) continue
      const on = i === z.stage
      const color = i < z.stage ? cyan : on ? 0xffad40 : 0x668696
      litRing.color.set(color)
      shaft.material.color.set(color)
      shaft.visible = on
      circle.rotation.z = t * (on ? 0.006 : 0.0015) + i
      for (const light of shine) {
        light.material.color.set(color)
        light.material.opacity = on ? 0.75 + 0.16 * Math.sin(t * 0.04) : 0.36
      }
    }
    for (const { cache, gem, flare, barrier, plume, glowLine, lights, f } of devices) {
      cache.visible = hasCache(s) && !z.picked.includes(f.i) && f.start + 17 > z.y - 3
      gem.position.y = 1.55 + 0.12 * Math.cos(t * 0.062)
      gem.rotation.y = t * 0.031
      flare.position.y = gem.position.y + 0.05
      const w = wave(game, f)
      barrier.visible =
        has(s, 'surge') &&
        f.i > o.wave &&
        (w.active || w.warning) &&
        w.y > z.y - 1 &&
        (o.unstable !== f.i || z.t < o.collapseAt)
      barrier.position.set(f.main, 0, -w.y)
      plume.visible = w.active
      glowLine.color.set(w.active ? 0xff3c12 : 0xffb449)
      glowLine.opacity = w.active ? 1 : clamp(0.5 + 0.5 * Math.sin(t * 0.31), 0.1, 1)
      for (const lamp of lights) lamp.material.opacity = glowLine.opacity
    }
  }
  return { terrain, pose, map, hull }
}
