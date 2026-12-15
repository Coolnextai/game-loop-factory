import { V, smooth, mix, unit, clamp, tau } from './math.js'
import { current, upcoming, active, recent, victory } from './rules.ts'

// Film uses the same ship positions, dispersed formations and strike times as live play.
// Only the lens and the playhead change. Each shot is a function of absolute time.
export function commandView(field, dt, follow = false) {
  const { f, u } = field,
    t = f.t
  const v = u.reduced ? 0 : 1
  u.aim.lerp(u.pointer, 1 - Math.exp(-3.4 * dt))
  const drift = field.portrait ? 0.51 : 1
  const a = u.aim.x,
    b = u.aim.y
  const p = V(
    (2.56 * Math.sin(t * 0.346) + 1.73 * a) * drift * v,
    19 + v * (Math.sin(t * 0.591) - b * 0.72),
    118 + v * 1.7 * Math.sin(t * 0.39),
  )
  const c = V(0.2 * a * v, 1.9 - 0.23 * b * v, 0)
  const near = 1 - smooth(0.1, 2.18, t)
  if (v && !field.portrait) {
    p.lerp(field.centers[3].clone().add(V(4.1, 4.4, 19)), near)
    c.lerp(field.centers[3].clone().add(V(-5, 1, -12)), near)
  }
  const x = recent(f)
  let bank = -0.063 * near * v
  if (x && v) {
    const hit = t - x.at
    if (!active(f) && follow && x.method !== 'echo' && hit < 1.55) {
      const center = x.method === 'counter' ? field.phantom.anchor : field.centers[x.group]
      const k = smooth(0.008, 0.25, hit) * smooth(1.55, 1.04, hit)
      p.lerp(center.clone().add(V(11 * Math.cos(hit * 2), 8, 23 + hit * 9)), k)
      c.lerp(center, k)
      bank += 0.081 * k
    }
    if (x.loss) {
      const rumble = 0.88 * Math.exp(-4.2 * hit) * clamp(x.loss / 80)
      p.x += Math.sin(89 * hit) * rumble
      p.y += Math.cos(63.7 * hit) * rumble
      bank += 0.006 * rumble
    }
  }
  const leave = v * smooth(0.2, 3.87, field.evacuate)
  p.lerp(V(21, 13, 83), leave)
  c.lerp(V(13, 0, -47), leave)
  field.scene(t, p, c, (field.portrait ? 48 : 46) + v * near * 12 + leave * 5, bank, smooth(0.83, 2.07, t))
}

const lensPoint = V()
export function cinemaview(field) {
  const { f, u } = field,
    t = f.t
  const w = field.active,
    i = w.i
  const hits = w.hits,
    first = hits[0].at,
    last = hits.at(-1)
  const until = first - t,
    after = t - first
  const center = g => (f.diverted[i] === g ? field.phantom.anchor : field.centers[g])
  const actor = center(hits[0].group)
  const finish = center(last.group)
  const alpha = clamp((t - w.start) / (first - w.start))
  const age = t - w.start
  const probe = field.point(w, t, lensPoint)
  const before = field.centers[1]
  const trailer = field.centers[4]
  const eye = V(),
    look = V()
  let bank = 0,
    fov = 47
  const portrait = u.aspect < 0.95
  const shift = (point, x, y, z) => eye.copy(point).add(V(x, y, z))
  const frame = (point, x = 0, y = 0, z = 0) => look.copy(point).add(V(x, y, z))
  const nearDrop = k => {
    shift(probe, -3.62 + k * 1.47, 0.6 + k * 0.72, 2.15 + k * 1.25)
    frame(probe, 0.14 - 0.3 * k, 0.04, 0)
    bank = 0.38 - 0.41 * k
    fov = 46
  }
  if (i === 0 && t < 3.24) {
    // Accelerate along the command ship, then roll out to reveal its escorts.
    const k = t / 3.24
    const d = field.centers[3]
    shift(d, 1.88 + 2.04 * k, 0.52 + 2.35 * k * k, 4.83 + 13.3 * k)
    frame(d, -0.47 + k * 0.44, -0.13, 8.09 + 1.21 * k)
    bank = -0.23 + 0.45 * k
    fov = 65 - 14 * k
  } else if (i === 0 && t < 5.98) {
    const k = smooth(3.24, 6.91, t)
    shift(field.centers[3], 4 + 24 * k, 5.46 + 23 * k, 19 + 112 * k)
    frame(field.centers[3], 1 + 24 * k, 1 + 12 * k, -8 - 24 * k)
    bank = 0.19 - 0.29 * k
    fov = 53 + 9 * k
  } else if (i === 0 && t < 7.31) {
    nearDrop((t - 5.98) / 1.33)
  } else if (f.evacuating) {
    const k = field.evacuate
    shift(V(), 10 + 6 * k, 4 + 2 * k, 88 + 12 * k)
    frame(V(), 4 + 8 * k, 1, -30)
    bank = 0.085 - 0.024 * k
    fov = 47 + 4.33 * k
  } else if (after < -0.77 && i > 0) {
    switch (i) {
      case 1: {
        // Cross just off the upper flank. Cut before the first impact.
        const k = alpha
        shift(actor, -14.5 + 19 * k, 7.27 - 5.5 * k, 18.3 - 12 * k)
        frame(actor, 3 * k - 1, 0.3, 7.6 - 4 * k)
        bank = -0.21 + 0.35 * k
        fov = 58
        break
      }
      case 2:
      case 8: {
        const k = alpha
        shift(before, 9 + 121 * k, -15 + 26 * k, 19 + 91 * k)
        frame(before, 16 * k, -5 - 9 * k, 1)
        bank = 0.14 - 0.32 * k
        fov = 58 - 10 * k
        break
      }
      case 3:
      case 10: {
        const k = alpha
        shift(actor, 7.4 - k * 7.2, -2.22 - k * 1.46, 17 + 32 * k)
        frame(actor, 2.3, 1.2, 6.9)
        bank = -0.4 + 0.63 * k
        fov = 54
        break
      }
      case 4: {
        const k = alpha
        shift(probe, 1.08 + 3 * k, 0.12 + 0.23 * k, 5.12 - 3 * k)
        frame(probe, 0.24 + 0.1 * k, 0, -0.3)
        bank = 0.14 + k * 0.25
        fov = 50
        break
      }
      case 5:
      case 7: {
        const k = alpha,
          s = i === 5 ? 1 : -1
        shift(trailer, s * (12 + 20 * k), 7 - 11 * k, 19 - 11 * k)
        frame(trailer, 2 * s, 2 - k, 6)
        bank = s * (0.26 - 0.38 * k)
        fov = 51
        break
      }
      default: {
        const k = alpha
        shift(V(), -68 + 53 * k, 22 + 14 * k, 118 - 30 * k)
        frame(V(), 5 - k * 4, 3, -5)
        bank = 0.14 - 0.41 * k
        fov = 49
      }
    }
  } else {
    const k = clamp((after + 0.77) / (last.at - first + 2.55))
    const nextIndex = hits.findIndex(x => x.at > t)
    const recentIndex = nextIndex === -1 ? hits.length - 1 : Math.max(0, nextIndex - 1)
    const group = field.centers[hits[recentIndex].group]
    const damage = f.results.find(r => r.i === i && r.loss)
    const p = damage ? field.centers[damage.group] : actor
    const hit = damage ? Math.max(0, t - damage.at) : 0
    const echo = f.deflected[i]
    if (echo != null && t - echo < 2.8) {
      const a = t - echo
      field.point(w, echo - 0.001, lensPoint)
      shift(lensPoint, -7 + 14 * a, -8 - 4 * a, 39 + 22 * a)
      frame(lensPoint, 0, 5 + a, -2)
      bank = -0.22 + 0.18 * a
      fov = 57 - 3 * a
    } else if ([1, 3, 5, 8, 10].includes(i) || i === 0) {
      const sign = i === 0 || i === 5 ? -1 : 1
      const delta = k * 16
      shift(actor, sign * (13 - delta), 5.6 + 3 * k, 17 + 12 * k)
      frame(actor, 0, 0, 2 + 2 * k)
      bank = sign * (0.138 - 0.35 * k)
      fov = 58 + 4 * k
    } else if (i === 6) {
      shift(V(), -88 + 50 * k, 28 - 18 * k, 103 + 25 * k)
      frame(V(), 0, 0, -3)
      bank = -0.26 + 0.34 * k
      fov = 58
    } else {
      shift(V(), 14 + 33 * k, 19 - 22 * k, 112 - 29 * k)
      frame(V(), 0, 0, 0)
      look.lerp(t > last.at ? finish : probe, 0.27 * smooth(1.26, 0.22, Math.max(0, t - last.at)))
      bank = -0.042 + 0.23 * k
      fov = 51 + 4 * k
    }
    if (damage) {
      const kick = Math.exp(-4 * hit)
      eye.x += 0.55 * Math.cos(hit * 71) * kick
      eye.y += 0.59 * Math.sin(hit * 83) * kick
      bank += 0.026 * Math.sin(hit * 33) * kick
    }
  }
  if (portrait) {
    fov = Math.min(75, fov * 1.17)
    if (eye.distanceTo(look) > 53) eye.sub(look).multiplyScalar(1.25).add(look)
  }
  field.scene(t, eye, look, fov, bank, 0)
}
export function drive(field, f, watch, dt = 0, follow = false) {
  const film = watch && !field.u.reduced
  field.layout(f, film)
  if (film) cinemaview(field)
  else commandView(field, dt, follow)
  field.render()
}
