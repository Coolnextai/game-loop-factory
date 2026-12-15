import { toWave } from '../tide/wave.ts'
const hz = 24000
const wave = Float32Array.from({ length: 16384 }, (_, i) => Math.sin((i * Math.PI) / 8192))
function random(seed: number) {
  let state = seed
  return () => ((state = Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296
}
export function tempo(text: string, drive: boolean) {
  const n = text.match(/(?:bpm\s*(\d{2,3})|(\d{2,3})\s*(?:bpm|拍每分钟)|每分钟\s*(\d{2,3})\s*拍)/i)
  if (n) {
    const value = Number(n[1] || n[2] || n[3])
    if (value < 56 || value > 184) throw Error('请指定 56 到 184 BPM 的速度。')
    return value
  }
  return /慢|舒缓|安静|平静|空灵|放松|治愈/.test(text)
    ? 72
    : /快速|快节奏|追逐|急促|加速|紧张/.test(text)
      ? 138
      : drive
        ? 116
        : 88
}
type Voice = 'pad' | 'harp' | 'glass' | 'bass' | 'pluck'
// Four bars share a motif. The answer shifts register, and the final pickup leads into the loop.
// Voices and their delay tails wrap into bar one so there is no silent gap at the loop point.
export function score(text: string, seed: number, drive: boolean) {
  const bpm = tempo(text, drive),
    beat = 60 / bpm
  const n = Math.round(hz * 16 * beat)
  const mix = new Float32Array(n)
  const rand = random(seed)
  const dark = /暗|哀|忧|神秘|小调|紧张|孤独|冷|深海|夜/.test(text)
  const bright = /明亮|大调|欢|晴|轻快|喜悦|日出/.test(text)
  const minor = dark || (!bright && drive)
  const steps = minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]
  const root = [48, 50, 53, 55][Math.floor(rand() * 4)]
  const degree = (d: number) => root + steps[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7)
  const song = minor
    ? [
        [0, 5, 2, 6],
        [0, 3, 5, 6],
        [0, 6, 3, 4],
      ]
    : [
        [0, 4, 5, 3],
        [0, 2, 3, 4],
        [0, 3, 5, 4],
      ]
  const chords = song[Math.floor(rand() * song.length)]
  const lead: Voice = /钢琴|琴弦|古筝|竖琴|木质/.test(text)
    ? 'harp'
    : /铃|晶|钟|星光/.test(text)
      ? 'glass'
      : drive
        ? 'pluck'
        : 'harp'
  const drums =
    !/无鼓|不要鼓|不加鼓|去掉鼓|不要打击|纯钢琴/.test(text) && (drive || /节拍|鼓|打击|脉冲/.test(text))
  const busy = drive || /密|跳跃|奔跑/.test(text)
  function note(start: number, d: number, len: number, amp: number, voice: Voice) {
    const offset = Math.round(start * beat * hz),
      count = Math.round(len * beat * hz)
    const freq = 440 * 2 ** ((degree(d) - 69) / 12)
    const step = (freq * 16384) / hz
    const attack = Math.max(
      2,
      Math.min(count / 4, hz * (voice === 'pad' ? 0.17 : voice === 'bass' ? 0.026 : 0.005)),
    )
    const fade = Math.max(1, Math.min(count / 3, hz * (voice === 'pad' ? 0.61 : 0.12)))
    const decay = Math.exp(
      -(voice === 'pad' ? 0.6 : voice === 'glass' ? 5 : voice === 'bass' ? 1.7 : 4) / count,
    )
    const ratio = voice === 'glass' ? 2.71 : voice === 'pluck' ? 3 : 2
    let volume = amp,
      p = 0
    for (let i = 0; i < count; i++, p += step) {
      const hear = Math.min(1, i / attack, (count - i) / fade) * volume
      const v =
        voice === 'pad'
          ? wave[p & 16383] * 0.5 + wave[(p * 1.004) & 16383] * 0.32 + wave[(p * 0.997) & 16383] * 0.32
          : wave[p & 16383] +
            wave[(p * ratio) & 16383] * (0.42 - (0.35 * i) / count) +
            wave[(p * 4.004) & 16383] * 0.09
      mix[(offset + i) % n] += hear * v
      volume *= decay
    }
  }
  function hit(at: number, low: boolean, level: number) {
    const count = Math.floor(hz * (low ? 0.27 : 0.097))
    const offset = Math.round(at * hz * beat)
    let phase = 0,
      last = 0
    for (let i = 0; i < count; i++) {
      const u = i / count,
        r = rand() * 2 - 1
      phase += (16384 * (50 + 117 * Math.exp(-u * 19))) / hz
      const noise = r - last
      last = r
      mix[(offset + i) % n] +=
        (low ? wave[phase & 16383] : noise) * Math.exp(-u * 6) * level * Math.min(1, i / 35)
    }
  }
  const motif = [0, 2, 4, 7, 4, 2, 6, 4].map((d, i) =>
    i > 0 && rand() < 0.36 ? [2, 4, 7, 9][Math.floor(rand() * 4)] : d,
  )
  for (let bar = 0; bar < 4; bar++) {
    const c = chords[bar],
      t = bar * 4
    for (const x of [0, 2, 4]) {
      note(t + x * 0.013, c + x - (c + x > 7 ? 7 : 0), 4.7, 0.106, 'pad')
    }
    note(t, c - 7, 3.7, 0.24, 'bass')
    if (busy) note(t + 2.5, c - 3, 1.6, 0.14, 'bass')
    for (let i = 0; i < 8; i++) {
      const at = t + i * 0.5
      if (i === 0 || i === 4 || ((busy || i % 2 === 0 || i === 3) && rand() > 0.24)) {
        const k = bar === 3 && i >= 6 ? (i === 6 ? 8 : 6) : c + motif[bar % 2 ? (i + 2) % 8 : i]
        note(
          at,
          k + (k < 6 ? 7 : 0),
          drive ? 1.38 : 2.35,
          (i % 4 === 0 ? 0.27 : 0.167) * (0.89 + rand() * 0.2),
          lead,
        )
      }
      if (i % 2 === 1 && bar > 0 && rand() > 0.41) note(at, c + [4, 7, 9][i % 3], 1.8, 0.093, 'glass')
      if (drums) {
        if (i % 4 === 0 || (i === 7 && bar === 3)) hit(at, true, 0.375)
        if (i % 2 === 1) hit(at, false, 0.046)
        if (i % 4 === 2) hit(at, false, 0.103)
      }
    }
  }
  const dry = mix.slice()
  for (const [delay, gain] of [
    [0.375, 0.15],
    [0.75, 0.073],
    [1.125, 0.045],
  ]) {
    const lag = Math.round(beat * hz * delay)
    for (let i = 0; i < n; i++) mix[(i + lag) % n] += dry[i] * gain
  }
  return toWave(mix, hz)
}

// One event, not a second backing track. Use a noise transient with a resonant tail.
export function soundEffect(text: string, seed: number, metal: boolean) {
  const rand = random(seed)
  const warm = /温暖|低沉|厚重|闷|深/.test(text)
  const shimmer = /轻快|清脆|明亮|高音|透亮/.test(text)
  const size = /短|干净|利落|干脆/.test(text) ? 0.31 : /长|余音|回响|回声/.test(text) ? 1.62 : 0.68
  const n = Math.round(size * hz),
    pcm = new Float32Array(n)
  const pitch = (warm ? 165 : shimmer ? 730 : metal ? 440 : 320) * (0.94 + rand() * 0.125)
  const down = /下行|下降|落地/.test(text)
  const glass = metal ? [1, 1.505, 2.003, 3.01] : [1, 1.25, 1.5, 2]
  for (let i = 0; i < 4; i++) {
    const start = Math.floor(n * (i * (metal ? 0.036 : 0.017)))
    const f = pitch * glass[i]
    let phase = 0
    for (let j = start; j < n; j++) {
      const t = (j - start) / (n - start)
      phase += ((f * 16384) / hz) * (metal ? 1 + (down ? -0.4 : 0.17) * t : down ? 1.4 - t : 0.53 + 1.6 * t)
      const partial = metal
        ? wave[phase & 16383] + 0.13 * wave[(phase * 2.33) & 16383]
        : wave[phase & 16383] * 0.86 + 0.14 * (2 * rand() - 1)
      const gain = Math.min(1, (j - start) / 95, (n - j) / 400) * Math.exp(-(5.7 + i) * t)
      pcm[j] += (partial * gain) / (1 + 0.5 * i)
    }
  }
  return toWave(pcm, hz)
}

// A fictional language for stylized NPCs. Each glyph selects a vocal tract and pitch contour.
// This does not produce intelligible Chinese. Real speech can come from a local voice, gateway or recording.
export function chatter(line: string, direction: string, sprite: boolean) {
  const step = /快|急促|短/.test(direction) ? 0.083 : /慢|舒缓|从容/.test(direction) ? 0.157 : 0.112
  const f0 = (sprite ? 295 : 143) * (/低|沉/.test(direction) ? 0.82 : /高|亮/.test(direction) ? 1.15 : 1)
  const formants = [
    [750, 1220, 2640],
    [420, 2160, 2950],
    [330, 2410, 3120],
    [490, 930, 2680],
    [380, 820, 2320],
  ]
  const body = Array.from(line)
  const notes: Float32Array[] = []
  let phase = 0,
    total = 0
  for (let i = 0; i < body.length; i++) {
    const ch = body[i],
      code = ch.codePointAt(0)!
    const rest = /[\s\p{P}]/u.test(ch)
    const n = Math.floor(step * hz * (rest ? 1.4 : 0.76 + (code % 13) * 0.037))
    const data = new Float32Array(n)
    if (!rest) {
      const tract = formants[code % 5]
      const tail = i + 3 >= body.length
      const base = f0 * Math.pow(2, ((code % 7) - 3 + (tail ? (/[？?]/.test(line) ? 3 : -3) : 0)) / 12)
      const strength = Array.from({ length: 18 }, (_, i) => {
        const f = (i + 1) * base
        const band = (k: number) => Math.exp(-(((f - tract[k]) / (k === 0 ? 175 : 285)) ** 2))
        return (0.14 + 1.9 * band(0) + 1.15 * band(1) + 0.52 * band(2)) / (1 + i * 0.58)
      })
      for (let j = 0; j < n; j++) {
        const u = j / n
        phase += ((16384 * base) / hz) * (1 + 0.083 * Math.sin(Math.PI * u) - 0.067 * u)
        let s = 0
        for (let k = 0; k < strength.length; k++) s += wave[(phase * (k + 1)) & 16383] * strength[k]
        data[j] = s * Math.min(1, u * 10, (1 - u) * 5) * (0.85 + 0.15 * Math.sin(Math.PI * u))
      }
    }
    notes.push(data)
    total += n
  }
  const pcm = new Float32Array(Math.max(1800, total))
  let pos = 0
  for (const n of notes) {
    pcm.set(n, pos)
    pos += n.length
  }
  return toWave(pcm, hz)
}
