import { cargoNames, JUNCTIONS } from './harbor.ts'
// A fully playable view for WebGL context loss or sustained low frame rates.
// It renders the same ship coordinate and the same next intersections as the 3D city.
export function plotPort(u, t) {
  const c = u.ctx,
    w = u.width,
    h = u.height
  const sky = c.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, '#11273c')
  sky.addColorStop(0.32, '#294962')
  sky.addColorStop(1, '#0a1423')
  c.fillStyle = sky
  c.fillRect(0, 0, w, h)
  const p = t.tick / t.span,
    n = Math.floor(p),
    phase = p - n
  const center = w * 0.5,
    base = h * 0.626
  function xAt(v, k = 1) {
    return (
      center +
      (k - 1) * Math.min(w * 0.276, h * 0.33) * (1 - v * 0.4) +
      (Math.sin(v * 2.1 - p * 0.85) - Math.sin(-p * 0.85)) * Math.min(45, w * 0.08)
    )
  }
  const yAt = v => base - h * v * 0.29
  c.lineWidth = 1
  c.strokeStyle = '#7dbac625'
  c.beginPath()
  for (let i = 0; i <= 40; i++) {
    c.moveTo(0, (h * i) / 40)
    c.lineTo(w, (h * i) / 40)
    c.moveTo((w * i) / 40, 0)
    c.lineTo((w * i) / 40, h)
  }
  c.stroke()
  const trace = (k, start = -1.5, end = 2.4) => {
    c.beginPath()
    for (let j = 0; j <= 65; j++) {
      const y = start + ((end - start) * j) / 65
      c.lineTo(xAt(y, k), yAt(y))
    }
  }
  for (const k of [-0.62, 2.62]) {
    trace(k)
    const b = k > 1 ? w : 0
    c.lineTo(b, 0)
    c.lineTo(b, h)
    c.fillStyle = '#031a2999'
    c.fill()
    c.strokeStyle = '#74979f'
    c.stroke()
    for (let i = 0; i < 100; i++) {
      const y = ((i / 20 + 1 - phase) % 4) - 1.61
      const left = xAt(y, k) + (k > 1 ? 5 : -5)
      c.fillStyle = i % 10 === 0 ? '#ffcf7b' : '#76bdd46b'
      c.fillRect(left, yAt(y), Math.sign(k) * (i % 10 ? 7 : 23), i % 10 ? 1 : 2)
    }
  }
  const colors = { crew: '#8bfff2', archive: '#eeb7ff', charge: '#ffc96c' }
  for (let i = 0; i < 3; i++) {
    const kind = t.route[Math.min(n, JUNCTIONS - 1)][i].kind
    trace(i)
    c.strokeStyle = i === t.lane ? colors[kind] + '99' : '#a4cddd48'
    c.setLineDash([5, 8])
    c.lineDashOffset = p * -65
    c.stroke()
    c.setLineDash([])
    for (let j = n; j < Math.min(n + 2, JUNCTIONS); j++) {
      const { kind: k, value } = t.route[j][i]
      const v = j + 1 - p,
        r = Math.max(12, Math.min(34, h * 0.065, w * 0.093)) * (j === n ? 1 : 0.72)
      const x = xAt(v, i),
        y = yAt(v)
      c.fillStyle = '#062033dd'
      c.strokeStyle = colors[k]
      c.lineWidth = i === t.lane ? 2.2 : 1.2
      c.beginPath()
      c.arc(x, y, r, 0, Math.PI * 2)
      c.fill()
      c.stroke()
      c.fillStyle = colors[k]
      c.font = '600 ' + Math.max(11, r * 0.43) + 'px system-ui'
      c.textAlign = 'center'
      c.fillText(
        cargoNames[k].slice(-1) + ' +' + (value + Number(k === 'charge' && t.circuit === 'buffer')),
        x,
        y + 4,
      )
    }
  }
  c.save()
  c.translate(xAt(0, t.x), base)
  c.rotate(0.14 * t.v)
  c.shadowColor = '#a1faff'
  c.shadowBlur = 8
  c.fillStyle = '#deffff'
  c.beginPath()
  c.moveTo(0, -17)
  c.lineTo(-16, 10)
  c.lineTo(0, 5)
  c.lineTo(16, 10)
  c.fill()
  c.restore()
}
