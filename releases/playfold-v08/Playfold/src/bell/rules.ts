// Rules and level geometry for 渡铃. Logical pixels. All clocks in simulation ticks at 60 Hz.
export const W = 1280,
  H = 720,
  hand = 58
export type Theme = 'dawn' | 'dusk' | 'lunar'
export type Actor = 'courier' | 'warden'
export type Voice = 'duet' | 'free' | 'tide'
export type LineEnd = 'forward' | 'back' | 'either'
export type Route = 'garden' | 'canal'
export type Gift = 'wind' | 'ward'
export type Shift = { stage: number; line: number; dx: number; dy: number; route?: Route }
export type Spec = {
  notes: Shift[]
  voice: Voice
  landscape: Theme
  actor: Actor
  layout: 'isles' | 'arch'
  stay: number
  dash: number
  radius: number
  pulse: number
  counter: number
  warning: number
  health: number
  melody: 'strings' | 'bells'
}
export const defaults: Spec = {
  notes: [],
  voice: 'duet',
  landscape: 'dawn',
  actor: 'courier',
  layout: 'isles',
  stay: 210,
  dash: 210,
  radius: 43,
  pulse: 154,
  counter: 24,
  warning: 63,
  health: 5,
  melody: 'strings',
}
export const limits = {
  stay: [108, 300, 6, '留影时间', '帧'],
  dash: [160, 268, 2, '冲刺距离', 'px'],
  radius: [30, 60, 1, '琴弦容差', 'px'],
  pulse: [105, 225, 1, '潮声间隔', '帧'],
  counter: [0, 36, 3, '借潮窗口', '帧'],
  warning: [40, 86, 1, '预警时长', '帧'],
  health: [3, 8, 1, '起始心火', '格'],
} as const
export const choices = {
  voice: { duet: '双色应答', free: '自由双奏', tide: '潮拍共振' },
  landscape: { dawn: '晴空群岛', dusk: '丹霞花庭', lunar: '月下鲸海' },
  actor: { courier: '澄音 · 传铃使', warden: '夜澜 · 守潮人' },
  layout: { isles: '断桥浮岛', arch: '长桥高台' },
  melody: { strings: '拨弦与风', bells: '清钟与潮汐' },
} as const
export const names: Record<keyof Spec, string> = {
  notes: '铃位编排',
  voice: '核心玩法',
  landscape: '场景',
  actor: '主角',
  layout: '关卡结构',
  melody: '配乐',
  ...Object.fromEntries(Object.entries(limits).map(([k, v]) => [k, v[3]])),
} as Record<keyof Spec, string>
export const playStyle: Record<Voice, string> = {
  duet: '金铃要拨弦留在前方，蓝铃要回身。白铃任选，交替能更快积满共鸣。',
  free: '每次都能决定落点。拨弦便于赶路，回身可避开危险。两招交替，积满共鸣能回复心火。',
  tide: '让弦穿过整组铃，听见合拍提示再收弦。错拍会保留分身，等下一拍或移动重试。',
}
export function checkSpec(v: Spec) {
  if (!v || typeof v !== 'object' || Object.keys(v).length !== Object.keys(defaults).length)
    throw new Error('无法识别的渡铃设计稿')
  if (
    !Array.isArray(v.notes) ||
    v.notes.length > 24 ||
    new Set(v.notes.map(n => n?.stage * 10 + n?.line + (n?.route === 'canal' ? 100 : 0))).size !==
      v.notes.length ||
    v.notes.some(
      n =>
        !n ||
        Object.keys(n).some(k => !['stage', 'line', 'dx', 'dy', 'route'].includes(k)) ||
        (n.route !== undefined && (n.stage !== 2 || !['garden', 'canal'].includes(n.route))) ||
        ![n.stage, n.line, n.dx, n.dy].every(Number.isInteger) ||
        n.stage < 0 ||
        n.stage >= areaCount ||
        n.line < 0 ||
        n.line >= [2, 3, 3, 3, 4, 6][n.stage] ||
        Math.abs(n.dx) > 85 ||
        Math.abs(n.dy) > 78,
    )
  )
    throw new Error('铃位编排无效')
  for (const [k, c] of Object.entries(choices))
    if (!Object.hasOwn(c, v[k as keyof typeof choices])) throw new Error('选项无效 · ' + k)
  for (const [k, [min, max]] of Object.entries(limits)) {
    const n = v[k as keyof typeof limits]
    if (!Number.isInteger(n) || n < min || n > max) throw new Error('参数越界 · ' + k)
  }
}
export const placements = (v: Spec) =>
  v.notes
    .map(n => [n.stage, n.line, n.dx, n.dy, ...(n.route === 'canal' ? [n.route] : [])].join(','))
    .join(';')
export const signature = (v: Spec) =>
  (Object.keys(defaults) as (keyof Spec)[]).map(k => (k === 'notes' ? placements(v) : v[k])).join('/')
export const sameRules = (a: Spec, b: Spec) =>
  signature({ ...a, landscape: b.landscape, actor: b.actor, melody: b.melody }) === signature(b)
export function changes(a: Spec, b: Spec) {
  return (Object.keys(defaults) as (keyof Spec)[])
    .filter(k => (k === 'notes' ? placements(a) !== placements(b) : a[k] !== b[k]))
    .map(k => {
      if (k === 'notes')
        return { key: k, name: names[k], from: placements(a) || '默认', to: placements(b) || '默认' }
      const values = (choices as Record<string, Record<string, string>>)[k]
      return {
        key: k,
        name: names[k],
        from: values?.[String(a[k])] ?? String(a[k]),
        to: values?.[String(b[k])] ?? String(b[k]),
      }
    })
}
export type Point = { x: number; y: number }
export type Platform = { left: number; right: number; y: number }
export type Phrase = {
  // Stage designers specify two viable end positions. Actors are free to solve the line anywhere.
  shift?: Shift
  start: Point
  end: Point
  count: 1 | 2 | 3
  resolve: LineEnd
  drift: number
}
export type Area = {
  name: string
  place: string
  story: string
  sky: Theme
  platforms: Platform[]
  home: Point
  bird: Point
  door: Point
  phrases: Phrase[]
  pressure: number
  patterns: ('wash' | 'shower' | 'ring')[]
  boss: boolean
}
const pt = (x: number, y: number) => ({ x, y })
const tile = (left: number, right: number, y: number) => ({ left, right, y })
const phrase = (
  left: number,
  y: number,
  right: number,
  endY: number,
  count: Phrase['count'] = 2,
  resolve: LineEnd = 'either',
  drift = 0,
): Phrase => ({
  start: pt(left, y),
  end: pt(right, endY),
  count,
  resolve,
  drift,
})
export const areaCount = 6
export const bossIndex = areaCount - 1
export const areaNames = ['闻风埠', '浮光栈桥', '分岔', '暮鼓台', '静水镜', '鲸落天门']
export const birds = [
  '风暴来前，岛民把故乡的歌折进纸鸟。',
  '有人听见另一头的自己，慢了半拍。',
  '有一道回声不想回去。它想带着传信的人飞。',
  '守着暮鼓的人，听见云海下有幼鲸在应答。',
  '潮声听来像哭泣。其实是鲸群在交换名字。',
  '最后一个音，天空留给了你。',
]
export function area(v: Spec, no: number, route: Route): Area {
  const a = design(v, no, route)
  for (const change of v.notes)
    if (change.stage === no && (no !== 2 || (change.route ?? 'garden') === route))
      a.phrases[change.line].shift = change
  if (v.actor === 'warden' && no === 2 && route === 'garden') a.story = '花瓣向上飞。把落脚点留给风。'
  return a
}
function design(v: Spec, no: number, route: Route): Area {
  const arch = v.layout === 'arch'
  const base = { home: pt(150, 576), door: pt(1160, 576), boss: false, sky: v.landscape }
  const garden = route === 'garden',
    other: Theme = v.landscape === 'dusk' ? 'dawn' : 'dusk'
  switch (no) {
    case 0:
      return {
        ...base,
        name: '闻风埠',
        place: '初声',
        story: '最后一班渡船没有来。岛上只剩两声铃响。',
        platforms: [tile(-65, 1320, 576), tile(820, 1070, 423)],
        bird: pt(956, 303),
        phrases: [phrase(150, 576, 390, 576, 1, 'forward'), phrase(447, 576, 860, 576, 2, 'either')],
        pressure: 0,
        patterns: [],
      }
    case 1:
      return {
        ...base,
        name: '浮光栈桥',
        place: '回声',
        story: arch ? '越过长桥，找回另一半的声音。' : '弦会跟着你。带它越过断桥，找回另一半的声音。',
        platforms: [tile(-35, arch ? 790 : 545, 576), tile(arch ? 640 : 694, 1315, 480), tile(154, 428, 406)],
        bird: pt(288, 284),
        door: pt(1160, 480),
        phrases: [
          phrase(165, 576, 444, 576, 1, 'back'),
          phrase(393, 576, 902, 480, 2, 'forward'),
          phrase(884, 480, 1166, 480, 1, 'either'),
        ],
        pressure: 0.8,
        patterns: ['shower', 'shower', 'wash'],
      }
    case 2:
      return garden
        ? {
            ...base,
            sky: other,
            name: '落花庭',
            place: '上行',
            story: '花瓣向上飞。她说，把落脚点留给风。',
            platforms: [
              tile(-45, arch ? 1325 : 642, 576),
              ...(arch ? [] : [tile(768, 1325, 576)]),
              tile(390, 722, 432),
              tile(850, 1162, 306),
            ],
            bird: pt(1011, 193),
            door: pt(1120, 306),
            phrases: [
              phrase(178, 576, 551, 432),
              phrase(506, 432, 1075, 306, 2, 'back', 14),
              phrase(453, 432, 703, 432, 1, 'forward'),
            ],
            pressure: 1,
            patterns: ['shower', 'wash', 'shower'],
          }
        : {
            ...base,
            sky: 'lunar',
            name: '夜航渠',
            place: '下行',
            story: '水下有一面鼓。跟着潮头行动，别让它追上你。',
            platforms: [
              tile(-45, arch ? 1325 : 830, 576),
              ...(arch ? [] : [tile(949, 1325, 576)]),
              tile(570, 817, 417),
            ],
            bird: pt(683, 283),
            phrases: [
              phrase(158, 576, 578, 576, 2, 'either', 9),
              phrase(745, 576, 355, 576, 2, 'back', 15),
              phrase(685, 576, 1101, 576, 2, 'forward', 16),
            ],
            pressure: 1.26,
            patterns: ['wash', 'ring', 'wash'],
          }
    case 3:
      return {
        ...base,
        sky: other,
        name: '暮鼓台',
        place: '变奏',
        story: v.counter
          ? '听清潮头的最后一拍。灯转金时收弦，借潮平浪。'
          : '风铃的影子在漂移。松手以前，再听一拍。',
        platforms: [
          tile(-48, arch ? 1328 : 440, 576),
          ...(arch ? [] : [tile(567, 831, 576), tile(919, 1324, 576)]),
          tile(485, 815, 410),
          tile(160, 382, 304),
        ],
        bird: pt(267, 184),
        phrases: [
          phrase(700, 410, 227, 304, 2, 'either', 18),
          phrase(663, 410, 298, 576, 2, 'back', 16),
          phrase(598, 410, 1089, 576, 3, 'forward', 14),
        ],
        pressure: 1.08,
        patterns: ['ring', 'shower', 'wash'],
      }
    case 4:
      return {
        ...base,
        sky: 'lunar',
        name: '静水镜',
        place: '倒影',
        story: '两岸各有一个你。沉到低处，再沿星光回去。',
        platforms: [
          tile(-44, arch ? 1320 : 578, 576),
          ...(arch ? [] : [tile(701, 1325, 576)]),
          tile(104, 392, 429),
          tile(566, 706, 429),
          tile(803, 1174, 429),
        ],
        bird: pt(637, 311),
        phrases: [
          phrase(239, 429, 1020, 429, 3, 'either', 13),
          phrase(932, 429, 369, 576, 2, 'either', 17),
          phrase(1034, 429, 767, 576, 2, 'back', 11),
          phrase(740, 576, 1114, 429, 2, 'forward', 14),
        ],
        door: pt(1110, 429),
        pressure: 1.2,
        patterns: ['wash', 'shower', 'ring'],
      }
    default:
      return {
        ...base,
        sky: 'lunar',
        boss: true,
        name: '鲸落天门',
        place: '终曲',
        story: '鲸吞下了整片海的歌。三段合奏，唤它归来。',
        platforms: [tile(-55, 1335, 594), tile(94, 372, 444), tile(557, 716, 444), tile(878, 1186, 444)],
        home: pt(160, 594),
        bird: pt(641, 326),
        door: pt(1170, 594),
        phrases: [
          phrase(160, 594, 622, 594, 2, 'forward', 18),
          phrase(533, 594, 1014, 444, 2, 'either', 12),
          phrase(1027, 444, 324, 444, 3, 'back', 18),
          phrase(646, 594, 1082, 444, 2, 'either', 26),
          phrase(650, 594, 250, 444, 2, 'back', 16),
          phrase(443, 594, 1082, 594, 3, 'forward', 20),
        ],
        pressure: 1.12,
        patterns: garden ? ['ring', 'shower', 'wash', 'shower'] : ['shower', 'wash', 'ring', 'wash'],
      }
  }
}
export function required(s: Spec, index: number, f: Phrase): LineEnd {
  return s.voice === 'duet' || (index === 0 && f.count === 1) ? f.resolve : 'either'
}
export function chord(f: Phrase, clock: number, seed: number): Point[] {
  const out: Point[] = []
  for (let i = 0; i < f.count; i++) {
    const t = f.count === 1 ? 0.5 : f.count === 2 ? 0.25 + i * 0.5 : 0.18 + i * 0.32
    const phase = (clock + (seed % 127) * 7 + i * 27) / 24
    out.push({
      x: Math.round(
        f.start.x + (f.end.x - f.start.x) * t + (f.shift?.dx ?? 0) + Math.cos(phase) * f.drift * 0.5,
      ),
      y: Math.round(
        f.start.y + (f.end.y - f.start.y) * t - hand + (f.shift?.dy ?? 0) + Math.sin(phase) * f.drift,
      ),
    })
  }
  return out
}
export function pointDistance(p: Point, a: Point, b: Point) {
  const x = b.x - a.x,
    y = b.y - a.y
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y || 1)))
  return Math.hypot(p.x - a.x - x * t, p.y - a.y - y * t)
}
