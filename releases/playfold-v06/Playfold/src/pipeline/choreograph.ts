import type { MotionClip, ParticleClip } from '../tide/clips.ts'

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))
function frames(s: string, re: RegExp, lo: number, hi: number) {
  const match = s.match(re)
  if (!match) return
  const n = Number(match[1])
  if (n < lo || n > hi) throw Error('这里支持 ' + lo + '–' + hi + ' 帧。')
  return n
}
export function choreography(text: string, swift: boolean, seed: number): MotionClip {
  const quick = /快|冲刺|迅|疾|紧凑|利落|敏捷|干脆/.test(text)
  const gentle = /慢|舒缓|轻盈|悬浮|漂浮|飘|悠/.test(text)
  const settle = /稳|沉|有力|重|停顿|缓冲/.test(text)
  const high = /大幅|高|弹|腾|跃|飞|划弧/.test(text)
  const still = /平稳|平缓|不晃|不要起伏|不浮|无起伏/.test(text)
  const beat = quick ? 2 : gentle ? 6 : swift ? 3 : 5
  const bank = frames(text, /(?:侧倾|倾斜|压弯)[约为至到 ]*(\d+)\s*度/, 0, 50)
  const land = frames(text, /(?:落地|着地|缓冲|停顿|收势)[^\d，。]{0,8}(\d+)\s*帧/, 0, 16)
  const turn = frames(text, /(?:转向|转弯|变道|换道)[^\d，。]{0,8}(\d+)\s*帧/, 6, 30)
  const cycle = frames(text, /(?:步频|每步|每张)[^\d，。]{0,6}(\d+)\s*帧/, 1, 12)
  const stride = (swift ? [1, -1, 0, 1, -1, 0] : [2, 0, -1, 2, 0, -1]).map(
    v => cycle ?? clamp(beat + v, 1, 12),
  )
  return {
    version: 1,
    stride,
    rise: high ? 5 : quick ? -3 : gentle ? 4 : swift ? 0 : 2,
    land: land ?? (/不停|无停|不缓冲/.test(text) ? 0 : settle ? 10 : quick ? 2 : swift ? 4 : 7),
    dash: /冲刺|突进|疾跑/.test(text) ? 12 : swift ? 8 : 4,
    turn: turn ?? (quick ? 8 : gentle ? 24 : swift ? 11 : 18),
    bank: bank ?? (still ? 5 : high ? 42 : swift ? 32 + (seed % 7) : 19 + (seed % 5)),
    lift: still ? 0 : high ? 32 : settle ? 4 : gentle ? 21 : swift ? 10 : 15,
    float: still ? 0 : settle ? 1 : gentle ? 6 : swift ? 2 : 4,
  }
}
const tints: [RegExp, string, string][] = [
  [/金|琥珀|黄/, '#ffbc42', '#fff9bf'],
  [/红|火|橙/, '#ff6238', '#ffce73'],
  [/粉|桃|樱/, '#ff83c3', '#ffdde2'],
  [/紫|薰衣草/, '#aa7bff', '#ffd4ff'],
  [/绿|翡翠/, '#53e393', '#eaffab'],
  [/蓝|海|冰/, '#439aff', '#abfaff'],
  [/白|雪|银/, '#c0e5ff', '#ffffff'],
  [/青|薄荷/, '#24dbd2', '#ccffff'],
]
export function particles(text: string, ribbon: boolean, seed: number): ParticleClip {
  const color = text.match(/#[0-9a-fA-F]{6}\b/)?.[0]
  const [, main, accent] = tints.find(([re]) => re.test(text)) || tints[(seed >>> 2) % tints.length]
  const gentle = /慢|轻|柔|缓/.test(text)
  const quick = /快|迅|急/.test(text)
  return {
    version: 1,
    form: /雾|烟|尘/.test(text) ? 'mist' : ribbon ? 'ribbon' : 'stars',
    color: color || main,
    accent,
    count: /稀|少|简洁|克制/.test(text) ? 8 : /密|多|华丽/.test(text) ? 36 : ribbon ? 16 : 19,
    span: /短|紧|贴身/.test(text) ? 60 : /长|远/.test(text) ? 200 : 135,
    spread: /聚|细|紧/.test(text) ? 9 : /散|宽|华丽/.test(text) ? 54 : 25,
    size: /大|粗/.test(text) ? 8 : /小|细/.test(text) ? 2 : 4,
    period: quick ? 27 : gentle ? 82 : 48 + (seed % 12),
  }
}
