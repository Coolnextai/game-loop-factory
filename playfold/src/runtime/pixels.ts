import type { Spec } from '../core/spec.ts'

export type Pen = CanvasRenderingContext2D
export function rect(c: Pen, x: number, y: number, w: number, h: number, color: string) {
  c.fillStyle = color
  c.fillRect(Math.round(x), Math.round(y), Math.ceil(w), Math.ceil(h))
}
export function poly(c: Pen, color: string, ...p: number[]) {
  c.fillStyle = color
  c.beginPath()
  c.moveTo(p[0], p[1])
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1])
  c.closePath()
  c.fill()
}
export function box(c: Pen, x: number, y: number, w: number, h: number, color: string, r = 10) {
  c.fillStyle = color
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fill()
}
export function label(
  c: Pen,
  text: string,
  x: number,
  y: number,
  size = 20,
  color = '#fff',
  align: CanvasTextAlign = 'left',
  type = 'bold',
) {
  c.fillStyle = color
  c.font = type + ' ' + size + 'px "Manrope Variable","PingFang SC","Microsoft YaHei",sans-serif'
  c.textAlign = align
  c.textBaseline = 'middle'
  c.fillText(text, x, y)
}
export function pixels(
  c: Pen,
  x: number,
  y: number,
  size: number,
  map: string[],
  palette: Record<string, string>,
) {
  const sx = Math.round(x),
    sy = Math.round(y)
  for (let j = 0; j < map.length; j++) {
    const row = map[j]
    for (let i = 0; i < row.length; i++) {
      const symbol = row[i],
        color = palette[symbol]
      if (!color) continue
      let end = i
      while (row[end + 1] === symbol) end++
      rect(c, sx + i * size, sy + j * size, (end - i + 1) * size, size, color)
      i = end
    }
  }
}
const ink = '#35243d'
const palette: Record<string, string> = {
  o: ink,
  w: '#fffdf0',
  a: '#e0d5c1',
  s: '#a398a3',
  p: '#ff999c',
  f: '#fce6bf',
  r: '#ec3c38',
  d: '#ad1c33',
  h: '#ff8371',
  y: '#ffce4c',
  b: '#974823',
  g: '#e79440',
}
const cat = [
  '..oo..........oo..',
  '..owo........owo..',
  '..opwoo....oowpo..',
  '..oppwwoooowwppo..',
  '..opwwwwwwwwwwpo..',
  '.oawwwwwwwwwwwwwo.',
  '.owwwwwwwwwwwwwwo.',
  '.owwwwwwwowwwwowo.',
  'oawwwwwwwowwwwowwo',
  'oawwwwwwwowwwwowwo',
  'oawwwwppwwwwowwwpo',
  '.oawwwwwwwwowowwo.',
  '..oaawwwwwwwwwwo..',
  '...oodrrrrrrrro...',
  '....ohrrrrrrhho...',
  '....oobbbbrwwwo...',
  '...ooggggbowwowo..',
  '...oyyyyybowwwwo..',
  '...ogggggbowawao..',
  '....obbbboaaaao...',
]
export function drawHero(
  c: Pen,
  s: Spec,
  x: number,
  y: number,
  t: number,
  face: number,
  walk: boolean,
  air: boolean,
  size = 3,
) {
  c.save()
  c.translate(Math.round(x), Math.round(y))
  c.scale(face, 1)
  const step = walk && Math.floor(t / 6) % 2 === 0
  const frame = air ? -1 : step ? 1 : 0
  const u = size,
    X = -9 * u,
    Y = (-22 + frame) * u
  const p = { ...palette }
  if (s.hero === 'fox') {
    p.w = '#f79549'
    p.a = '#c56031'
    p.p = '#ffcc98'
    p.r = '#265d8a'
    p.h = '#38bde2'
    p.d = '#192c5c'
  }
  if (s.hero === 'rabbit') {
    p.w = '#fff4fc'
    p.a = '#e7cde7'
    p.r = '#5a6be4'
    p.h = '#7fd9fc'
    p.d = '#5440af'
  }
  const blink = t % 181 > 172 && !air
  const body = [...cat]
  if (blink) {
    body[7] = '.owwwwwwwwwwwwwwo.'
    body[8] = 'oawwwwwwwwwwwwwwwo'
  }
  if (s.hero === 'rabbit') {
    pixels(
      c,
      X + 2 * u,
      Y - 5 * u,
      u,
      [
        '.ooo......ooo.',
        'owwwo....owwwo',
        'owpwo....owpwo',
        'owpwo....owpwo',
        'owpwo....owpwo',
        'owpwo....owpwo',
        'owpwo....owpwo',
        'owpwo....owpwo',
      ],
      p,
    )
    body[0] = ''
    body[1] = ''
    body[2] = ''
    body[3] = '..owwwwoooowwwwo..'
    body[4] = '..owwwwwwwwwwwwo..'
  }
  pixels(
    c,
    X - 3 * u,
    Y + (step ? 14 : 13) * u,
    u,
    ['.ooo....', 'owwwo...', 'oawwo...', '.oawwooo', '..oaawww', '...ooaaa', '.....ooo'],
    p,
  )
  pixels(
    c,
    X - 5 * u,
    Y + (Math.floor(t / 13) % 2 ? 12 : 13) * u,
    u,
    ['..ooooooo', 'oohrhrrrr', 'orrrrddoo', '.oddoo...', '..oo.....'],
    p,
  )
  pixels(c, X, Y, u, body, p)
  pixels(
    c,
    X + 5 * u,
    -3 * u,
    u,
    air
      ? ['.oaaowwwooo', 'owwo.owwo..', 'ooo...oo...']
      : step
        ? ['.oaaowwwwo', 'owwo.owwwo', 'ooo..oooo.']
        : ['oaaaawwwo.', 'owwo.owwo.', 'oooo.oooo.'],
    p,
  )
  c.restore()
}
const coinMap = [
  '....oooo....',
  '..ooyyyyoo..',
  '.oywwyyyyao.',
  '.owwyhhhyao.',
  'owyyhgyyhyao',
  'owyyhgywhyao',
  'oyyyhgywhyao',
  'oyyyhgyyhyao',
  'oyyyhgyyhyao',
  '.oyyyhhyaa o'.replace(' ', ''),
  '.oayyyyyaao.',
  '..oaayyaa o.'.replace(' ', ''),
  '....oooo....',
]
export function coin(c: Pen, x: number, y: number, t: number, size = 2) {
  const st = Math.floor(t / 5) % 20
  const f = st === 17 || st === 15 ? 0.72 : st === 16 ? 0.35 : 1
  c.save()
  c.translate(Math.round(x), Math.round(y))
  c.scale(f, 1)
  pixels(c, -6 * size, -6 * size, size, coinMap, {
    o: '#8e4214',
    y: '#ffe432',
    w: '#fffec2',
    a: '#ee8c15',
    g: '#ffbf02',
    h: '#ca6805',
  })
  c.restore()
  if (st < 4) spark(c, x + 9, y - 9, st === 2 ? 6 : 4)
}
export function heart(c: Pen, x: number, y: number, full = true) {
  pixels(
    c,
    x,
    y,
    2.5,
    [
      '..ooo...ooo..',
      '.orrro.orrro.',
      'orwwrrorrrrro',
      'orwrrrrrrrrro',
      'orrrrrrrrrrdo',
      'orrrrrrrrrrdo',
      '.orrrrrrrrdo.',
      '..orrrrrrdo..',
      '...orrrrdo...',
      '....orrdo....',
      '.....odo.....',
      '......o......',
    ],
    full
      ? { o: '#562638', r: '#ff4848', d: '#cf203a', w: '#ffb7ab' }
      : { o: '#372d4e', r: '#625774', d: '#574662', w: '#84748f' },
  )
}
export function spark(c: Pen, x: number, y: number, r = 5, color = '#fffddd') {
  rect(c, x - 1, y - r, 2, r * 2, color)
  rect(c, x - r, y - 1, r * 2, 2, color)
  rect(c, x - 2, y - 2, 4, 4, color)
}
export function flag(c: Pen, x: number, y: number, t: number, active = false) {
  rect(c, x - 4, y - 85, 9, 88, ink)
  rect(c, x - 1, y - 84, 3, 85, '#f1bd6a')
  rect(c, x - 6, y - 90, 13, 11, ink)
  rect(c, x - 3, y - 89, 7, 7, '#ffd368')
  for (let i = 0; i < 19; i++) {
    const dy = 3 * Math.sin(i * 0.32 + t * 0.11)
    rect(c, x + 4 + i * 2, y - 78 + dy, 2, 27 - i * 0.78, '#902535')
    rect(c, x + 4 + i * 2, y - 77 + dy, 2, 22 - i * 0.77, active ? '#2eb676' : '#ec3537')
    rect(c, x + 4 + i * 2, y - 76 + dy, 2, 4, active ? '#87e996' : '#ff9275')
  }
}
export function arrow(c: Pen, x: number, y: number) {
  const p = {
    o: '#62322c',
    d: '#a54c25',
    w: '#ffe09a',
    b: '#c27734',
    s: '#fde6b2',
    r: '#fef1cf',
    h: '#f5b653',
  }
  pixels(
    c,
    x - 27,
    y - 51,
    3,
    [
      '.............o.....',
      'ooooooooooooobo....',
      'ohhhhhhhhhhhhhoo...',
      'obbbbbbbbbbbbbbo...',
      'obbbbbbbbrbbbbbbo..',
      'obbbbbbbbbrrbbbbbo.',
      'obbbrrrrrrrrrbbbbbo',
      'obbbbbbbbbrrbbbbbo.',
      'oddddddddrddddddo..',
      'oooooooooooooobo...',
      '.......obdo..oo....',
      '.......obdo..o.....',
      '.......obdo........',
      '.......obdo........',
      '.......obdo........',
      '.......obdo........',
      '.......obdo........',
    ],
    p,
  )
}
export function mailbox(c: Pen, x: number, y: number) {
  pixels(
    c,
    x - 26,
    y - 81,
    3,
    [
      '......oooooo......',
      '....oorrrrrroo....',
      '...orhhhrrrrrro...',
      '..orhhhhrrrrrrdo..',
      '..ohrrrrrrrrrrdo..',
      '..orooooooooordo..',
      '..oroaaaaaaaordo..',
      '..orooooooooordo..',
      '..orrrrrrrrrrrdo..',
      '..orrrrrrrrrrrdo..',
      '..orwrrrrrrrwrdo..',
      '..orwwwwwwwwwrdo..',
      '..orwroooooowrdo..',
      '..orwwwoooowwrdo..',
      '..orwwwwwwwwwrdo..',
      '..orrrrrrrrrrrdo..',
      '..ordddddddddddo..',
      '.oooooooooooooooo.',
      '.ohrrrrrrrrrrrrdo.',
      '.oddddddddddddddo.',
      '..oooooooooooooo..',
      '.......ordo.......',
      '.......ordo.......',
      '.......ordo.......',
      '.......ordo.......',
      '......ooddoo......',
      '.....oooooooo.....',
    ],
    palette,
  )
}
