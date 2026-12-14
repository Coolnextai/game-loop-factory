import { type Rule, ruleHint, checkRules } from './logic.ts'
// Authoritative rule set. This file is shared between the editor, evaluator, player and model gateway.
export const kinds = ['jump', 'rally', 'grow', 'space'] as const
export type Kind = (typeof kinds)[number]
export const labels = { jump: '平台跳跃', rally: '漂移竞速', grow: '农场经营', space: '太空动作冒险' }
export const projects = { jump: '云端邮差', rally: '风屿拉力赛', grow: '浮岛果园', space: '星环回声' }
export const themes = { sky: '晴空风屿', sunset: '落日航线', moon: '星月花谷' }
export const heroes = { cat: '白猫', rabbit: '垂耳兔', fox: '赤狐' }
export const mixes = { breeze: '晴日轻音', waltz: '暮色圆舞', bells: '星光八音盒', none: '只保留音效' }
export const colors = { sky: '#27a5ec', sunset: '#f18b54', moon: '#6953bb' }
export const planets = { sky: '冰海晨曦', sunset: '赤蚀断层', moon: '极夜星潮' }
export const suits = { cat: '极地白', rabbit: '救援橙', fox: '深空蓝' }
export const soundtracks = { breeze: '远航序曲', waltz: '日蚀脉冲', bells: '极光回音', none: '只保留音效' }
export const environment = (s: Spec) => (s.kind === 'space' ? planets[s.theme] : themes[s.theme])
export const actor = (s: Spec) => (s.kind === 'space' ? suits[s.hero] : heroes[s.hero])
export const soundtrack = (s: Spec) => (s.kind === 'space' ? soundtracks[s.music] : mixes[s.music])
export const styleOf = (k: Kind) => (k === 'space' ? '实时 3D' : '像素风')
export const effects = {
  rail: [
    '空中磁轨',
    '站在中继区起点按 E，消耗 5 秒氧气越过断桥。光标进入蓝区时按跳跃充能，成功返还 6 秒。每区一次，不能沿途收集日志。',
  ],
  flare: ['耀斑倒计时', '在倒计时结束前接通中继站。超时损失一格装甲，侧翼补给舱可推迟 4 秒。'],
  sync: ['信号校准', '在光标进入蓝色区域时按 E，失误损失 2 秒氧气。扫描可扩大窗口，找回本站日志可免校准。'],
  service: ['紧急维修', '靠近中继站时按 F 接通并消耗 8 秒氧气，修复一格受损装甲。'],
  impulse: ['相位推进', '按 Shift 或 X 向移动方向冲出一段，可穿过震荡波。每次有短暂冷却。'],
  surge: ['震荡波', '红色脉冲沿直达路线扫过。跳跃、推进或走侧翼都能避开。'],
  rescue: ['中继存档', '修复中继站后，跌落可在本站重返地面。关闭时从起点重试。'],
  oxygen: ['补给舱', '侧翼路线藏有额外氧气。补给量随地区变化，从蓝色信号读取。'],
  archive: ['航行日志', '带回侧翼补给舱中的记录，拼出失联船员最后的去向。'],
  charge: ['连锁充能', '无损修复一站可延长接下来一段的推进距离。受损后重置。'],
  jets: ['二次点火', '跳起后再按一次空格可向上喷射，容许修正落点。'],
  shield: ['缓冲护盾', '修复每站时获得一次免费的震荡或耀斑防护，无法抵消坠落。'],
  collapse: ['坍缩桥', '直线平台着陆后会逐渐失稳，警报出现后要迅速离开。'],
  siphon: ['推进耗氧', '每次推进消耗两秒氧气，迫使玩家在时间与续航之间取舍。'],
  compass: ['回声扫描', '按 Q 短暂扫描附近的侧路、补给量和中继目标。'],
  double: ['二段跳', '空中再按一次跳跃，重获向上的力。'],
  glide: ['滑翔', '下落时按住跳跃，降低下降速度。'],
  dash: ['冲刺', '按下 X，沿面朝方向冲出一小段。每次着陆补充。'],
  magnet: ['金币磁力', '扩大金币拾取范围，更容易收集高处的金币。'],
  drift: ['浮动岛', '部分小岛上下移动，观察它们的节奏再起跳。'],
  save: ['信标存档', '经过红旗即可存档，失足后从最近的旗子重试。'],
  chain: ['连跳奖励', '落地后迅速再起跳，连续三次可以多得一枚金币。'],
  shared: ['共享能量', '直道加速和抄近路共用能量。留给近路，还是提前花掉？'],
  turbo: ['弯道蓄能', '完美过弯会补充一格额外的加速能量。'],
  rain: ['湿滑路面', '方向惯性变大，需要更早入弯。'],
  gates: ['近路', '每个区段末端出现绿色近路，驶入后花费能量获得进度。'],
  traffic: ['移动路障', '路上有慢车，提前换道避开它们。'],
  climate: ['晴雨变化', '雨天收获量增加。留意次日天气再做决定。'],
  prices: ['浮动市价', '售价每日变化，可以囤积果实，等待更高的报价。'],
  improve: ['土壤改良', '花费金币提升之后每次收获的数量。'],
  order: ['果篮订单', '每逢第三天，卖出至少四个果实可获额外报酬。'],
  regrow: ['自然生长', '每两天有一块空地会自行长出新苗。'],
} satisfies Record<string, [string, string]>
export type Effect = keyof typeof effects
export const allowed: Record<Kind, Effect[]> = {
  space: [
    'impulse',
    'surge',
    'oxygen',
    'archive',
    'rescue',
    'compass',
    'jets',
    'charge',
    'shield',
    'collapse',
    'siphon',
    'service',
    'flare',
    'sync',
    'rail',
  ],
  jump: ['double', 'glide', 'dash', 'magnet', 'drift', 'save', 'chain'],
  rally: ['shared', 'gates', 'turbo', 'rain', 'traffic'],
  grow: ['climate', 'prices', 'improve', 'order', 'regrow'],
}
export type Offset = { x: number; y: number }
export type Pin = {
  side?: -1 | 1
  span?: number
  supply?: number
  gate?: -1 | 1
  turn?: -1 | 1
  skip?: number
  price?: number
  rain?: boolean
}
// Omitted on legacy games so their specifications and deterministic replays remain byte-compatible.
export const missions = {
  escape: ['断桥撤离', '抢在冰裂前冲出封锁线', '连续跑跳', '直路会坍缩，外侧补给能拉开与冰裂的距离。'],
  flight: ['失重穿环', '驾驶喷气翼穿过引力环', '三维飞行', '偏航找蓝环能收回日志，对接消耗 4 秒氧气。'],
  stamp: ['高空集邮', '收集高处金币才能投递', '空中连跳', '抬高弹道有利于收集，落点容错会变小。'],
  express: ['限时滑翔', '在邮路关闭前送达', '冲刺滑翔', '悬空越久越好落地，也会耗掉更多送达时间。'],
  shortcut: ['能量夺标', '穿过足够多的近路光门', '规划能量', '直道加速会用掉进入近路所需的能量。'],
  drift: ['漂移挑战', '带着足够的漂移次数冲线', '弯道制动', '压低速度才能保持侧滑，弯道内只能计分一次。'],
  orders: ['订单工坊', '完成果篮订单并达标', '按期交货', '高价提前卖出和留货完成订单只能选一个。'],
  garden: ['土壤复育', '完成两次改良并达标', '长期投资', '早期改良会花掉本金，后面需要利用增产回本。'],
} as const
export type Mission = keyof typeof missions
export const missionKinds: Record<Kind, readonly Mission[]> = {
  space: ['escape', 'flight'],
  jump: ['stamp', 'express'],
  rally: ['shortcut', 'drift'],
  grow: ['orders', 'garden'],
}
export const baseMission = {
  space: ['失联搜救', '修复中继，找回航行日志', '路线探索', '直路省时，侧翼可带回日志和氧气。'],
  jump: ['浮岛投递', '跨越浮岛，把信送到终点', '精准落点', '靠近边缘再起跳，失足后要重走一段。'],
  rally: ['海岸拉力', '保住耐久，以最快速度冲线', '过弯竞速', '速度和过弯稳定性需要权衡。'],
  grow: ['市集果园', '按期赚够目标收入', '择时交易', '预留出售时间，或继续投资未来的收获。'],
}
export const missionInfo = (s: Spec) => (s.mission ? missions[s.mission] : baseMission[s.kind])
export const missionGoal = (s: Spec) =>
  s.mission === 'orders'
    ? s.length >= 12
      ? 2
      : 1
    : s.mission === 'garden'
      ? 2
      : s.mission === 'drift'
        ? s.length * 2
        : s.mission === 'shortcut'
          ? s.length
          : 0
export const deadline = (s: Spec) =>
  Math.ceil(((s.length - 1) * (1.51 - s.difficulty * 0.05) * 100) / s.speed + 3) * 60
export const requiredEffects: Partial<Record<Mission, Effect[]>> = {
  shortcut: ['shared', 'gates'],
  garden: ['improve'],
  orders: ['order'],
}
export const playableEffects = (s: Spec) =>
  s.mission === 'flight'
    ? (['oxygen', 'archive', 'impulse', 'siphon', 'charge', 'compass', 'shield'] as Effect[])
    : s.mission === 'escape'
      ? allowed.space.filter(f => !['service', 'sync', 'rail', 'flare'].includes(f))
      : allowed[s.kind]
export type Spec = {
  mission?: Mission
  layout?: Record<string, Pin>
  yieldPct?: number
  kind: Kind
  theme: keyof typeof themes
  hero: keyof typeof heroes
  music: keyof typeof mixes
  seed: number
  difficulty: number
  speed: number
  length: number
  lives: number
  gravity: number
  goal: number
  rules: Rule[]
  effects: Effect[]
  offsets: Record<string, Offset>
  art: string
}
export type Locked =
  | 'yieldPct'
  | 'rules'
  | 'theme'
  | 'hero'
  | 'music'
  | 'length'
  | 'difficulty'
  | 'speed'
  | 'gravity'
  | 'goal'
  | 'lives'
  | 'effects'
  | 'seed'
export const lockNames: Record<Locked, string> = {
  yieldPct: '补给效率',
  rules: '联动规则',
  theme: '场景',
  hero: '主角',
  music: '音乐',
  length: '流程长度',
  difficulty: '难度',
  speed: '速度',
  gravity: '重力',
  goal: '目标',
  lives: '容错',
  effects: '机制',
  seed: '地图',
}
export const controls = (k: Kind): [Locked, number, number, string, string][] =>
  k === 'space'
    ? [
        ['length', 2, 5, '中继站', '座'],
        ['goal', 40, 120, '初始氧气', '秒'],
        ['yieldPct', 50, 150, '补给效率', '%'],
        ['difficulty', 1, 5, '风暴强度', '级'],
        ['speed', 75, 135, '推进步速', '%'],
        ['gravity', 65, 130, '星球重力', '%'],
        ['lives', 1, 5, '装甲耐久', '格'],
      ]
    : k === 'jump'
      ? [
          ['difficulty', 1, 5, '平台间距', '级'],
          ['gravity', 65, 130, '重力', '%'],
          ['speed', 75, 135, '跑动速度', '%'],
          ['lives', 1, 5, '生命', '颗'],
          ['length', 6, 24, '岛屿总数', '座'],
          ['goal', 0, 12, '最低金币', '枚'],
        ]
      : k === 'rally'
        ? [
            ['difficulty', 1, 5, '弯道强度', '级'],
            ['speed', 75, 135, '最高速度', '%'],
            ['lives', 1, 5, '耐久', '颗'],
            ['length', 2, 8, '赛程', '圈'],
          ]
        : [
            ['difficulty', 1, 5, '培育时间', '级'],
            ['length', 7, 24, '经营周期', '天'],
            ['goal', 10, 120, '目标收入', '金'],
          ]
export function sliders(s: Spec) {
  const rows = controls(s.kind)
  for (const row of rows) {
    const f = row[0]
    if (s.mission === 'flight')
      row[3] =
        (
          { length: '引力环', gravity: '升降阻力', speed: '飞行速度', difficulty: '环道难度' } as Partial<
            Record<Locked, string>
          >
        )[f] || row[3]
    if (s.mission === 'escape' && f === 'length') {
      row[3] = '安全门'
      row[4] = '道'
    }
    if (s.mission === 'stamp' && f === 'goal') {
      row[1] = 1
      row[2] = Math.min(12, s.length - 1)
    }
    if (s.mission === 'stamp' && f === 'length') row[1] = Math.max(6, s.goal + 1)
  }
  return rows
}
export function effectInfo(s: Spec, f: Effect) {
  if (s.mission === 'flight') {
    const options: Partial<Record<Effect, string[]>> = {
      impulse: ['相位推进', 'Shift 或 X 向前加速，在接近环心时节省时间。'],
      charge: ['连锁充能', '无损穿环缩短推进冷却并提高推进速度。'],
      compass: ['航迹扫描', '按 Q 查看引力环与蓝环位置。'],
      shield: ['缓冲护盾', '穿过引力环获得一次偏航保护，抵消下次漏环。'],
      archive: ['航行日志', '穿过蓝环收集日志，解锁完整结局。'],
      oxygen: ['蓝环补给', '对接会消耗 4 秒氧气。读取蓝环标注的净收益，再决定是否偏航。'],
    }
    return options[f] || effects[f]
  }
  return s.mission === 'escape'
    ? effects[f].map(t =>
        t
          .replace('修复中继站', '穿过安全门')
          .replace('修复一站', '穿过安全门')
          .replace('修复每站', '通过安全门')
          .replaceAll('中继', '安全门'),
      )
    : effects[f]
}
export function makeSpec(kind: Kind = 'jump'): Spec {
  const defaults = {
    space: {
      yieldPct: 100,
      goal: 78,
      length: 3,
      effects: ['impulse', 'rescue', 'oxygen', 'archive', 'compass', 'surge', 'service'],
    },
    jump: { goal: 0, length: 12, effects: ['save'] },
    rally: { goal: 0, length: 3, effects: ['gates', 'turbo', 'traffic'] },
    grow: { goal: 42, length: 12, effects: ['prices', 'improve', 'climate'] },
  }[kind]
  return {
    kind,
    rules: [],
    theme: 'sky',
    music: 'breeze',
    hero: 'cat',
    seed: 21,
    difficulty: kind === 'jump' ? 3 : 2,
    speed: 100,
    lives: 3,
    gravity: 100,
    offsets: {},
    art: '',
    ...defaults,
    effects: defaults.effects as Effect[],
  }
}
export const validKind = (value: any): value is Kind => kinds.includes(value)
const integerRange = (v: unknown, l: number, h: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= l && v <= h
export function pinLayout(s: Spec, n: number, changes?: Pin): Spec {
  const layout = { ...s.layout }
  if (changes) layout[n] = { ...layout[n], ...changes }
  else delete layout[n]
  const next = { ...s, layout }
  if (!Object.keys(layout).length) delete (next as Spec).layout
  return next
}
function check(v: unknown, t: string): asserts v {
  if (!v) throw new Error(t)
}
export function verify(s: any): asserts s is Spec {
  check(s && typeof s === 'object' && validKind(s.kind), '不支持的游戏类型')
  const k: Kind = s.kind
  checkRules(k, s.rules)
  const keys = Object.keys(makeSpec(k))
  check(
    Object.keys(s).every(f => keys.includes(f) || f === 'layout' || f === 'mission') &&
      keys.every(x => Object.hasOwn(s, x)),
    '玩法规格字段不完整',
  )
  if (Object.hasOwn(s, 'mission')) {
    check(typeof s.mission === 'string' && missionKinds[k].includes(s.mission), '玩法与游戏类型不匹配')
    check(
      Array.isArray(s.effects) && s.effects.every((e: Effect) => playableEffects(s).includes(e)),
      '这项机制与当前玩法不兼容',
    )
    const required = requiredEffects[s.mission as Mission] ?? []
    check(
      required.every(f => s.effects.includes(f)),
      '此玩法需要保留' + required.map(f => effects[f][0]).join('、'),
    )
    if (s.mission === 'stamp')
      check(s.goal > 0 && s.goal < s.length, '高空集邮的金币目标应为 1 至浮岛总数减一')
  }
  if (Object.hasOwn(s, 'layout')) {
    check(
      k !== 'jump' && s.layout && typeof s.layout === 'object' && !Array.isArray(s.layout),
      '地图标记无效',
    )
    for (const [raw, a] of Object.entries(s.layout) as [string, any][]) {
      check(
        /^(?:[1-9]|1[0-9]|2[0-4])$/.test(raw) &&
          a &&
          typeof a === 'object' &&
          !Array.isArray(a) &&
          Object.keys(a).length > 0,
        '日历或路段编号无效',
      )
      for (const [field, value] of Object.entries(a)) {
        check(
          k === 'space'
            ? Number(raw) <= 5 &&
                ((field === 'side' && (value === 1 || value === -1)) ||
                  (field === 'span' && integerRange(value, 12, 44)) ||
                  (field === 'supply' && integerRange(value, 2, 16)))
            : k === 'grow'
              ? (field === 'rain' && typeof value === 'boolean') ||
                (field === 'price' && integerRange(value, 3, 7))
              : (field === 'skip' && integerRange(value, 40, 220)) ||
                (['gate', 'turn'].includes(field) && (value === 1 || value === -1)),
          '路段或日历参数无效',
        )
      }
    }
  }
  check(
    typeof s.theme === 'string' &&
      Object.hasOwn(themes, s.theme) &&
      typeof s.hero === 'string' &&
      Object.hasOwn(heroes, s.hero) &&
      typeof s.music === 'string' &&
      Object.hasOwn(mixes, s.music),
    '素材编号无效',
  )
  for (const [f, min, max] of [
    ...controls(k),
    ['seed', 1, 999999],
    ['gravity', 65, 130],
    ['speed', 75, 135],
    ['lives', 1, 5],
    ['goal', 0, 120],
  ] as [string, number, number][]) {
    check(Number.isInteger(s[f]) && s[f] >= min && s[f] <= max, '数值超出允许范围 ' + f)
  }
  check(
    Array.isArray(s.effects) &&
      s.effects.every((a: Effect) => allowed[k].includes(a)) &&
      new Set(s.effects).size === s.effects.length,
    '机制不可用或重复',
  )
  if (k === 'space' && (s.effects.includes('charge') || s.effects.includes('siphon')))
    check(s.effects.includes('impulse'), '连锁充能与推进耗氧都需要相位推进')
  check(s.offsets && typeof s.offsets === 'object' && !Array.isArray(s.offsets), '地图格式不正确')
  for (const [i, o] of Object.entries(s.offsets) as [string, any][])
    check(
      k === 'jump' &&
        /^[1-9]\d?$/.test(i) &&
        Number(i) < 24 &&
        o &&
        Object.keys(o).length === 2 &&
        Number.isInteger(o.x) &&
        Number.isInteger(o.y) &&
        Math.abs(o.x) <= 45 &&
        Math.abs(o.y) <= 55,
      '岛屿位移超出范围',
    )
  check(typeof s.art === 'string' && (!s.art || /^[a-z0-9-]{1,60}$/i.test(s.art)), '背景编号无效')
}
export function verifyChange(a: Spec, b: Spec, locks: Locked[]) {
  verify(b)
  check(a.kind === b.kind, '不同类型请新建游戏')
  for (const f of locks) check(sameField(a, b, f), lockNames[f] + '已锁定，请先在 AI 游戏设计师中解锁。')
}
export function sameField(a: Spec, b: Spec, f: Locked) {
  if ((f === 'effects' || f === 'goal' || f === 'seed') && a.mission !== b.mission) return false
  if (f === 'rules') return JSON.stringify(a.rules) === JSON.stringify(b.rules)
  if (
    f === 'seed' &&
    (JSON.stringify(a.offsets) !== JSON.stringify(b.offsets) ||
      JSON.stringify(a.layout || {}) !== JSON.stringify(b.layout || {}))
  )
    return false
  if (f === 'theme' && a.art !== b.art) return false
  if (f === 'effects') return [...a.effects].sort().join() === [...b.effects].sort().join()
  return a[f] === b[f]
}
export const has = (s: Spec, id: Effect) => s.effects.includes(id)
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
export function toggle(s: Spec, id: Effect, enable = !has(s, id)): Spec {
  const changes = new Set(s.effects)
  if (enable) {
    if (id === 'charge' || id === 'siphon') changes.add('impulse')
    changes.add(id)
  } else {
    if (id === 'impulse') {
      changes.delete('charge')
      changes.delete('siphon')
    }
    changes.delete(id)
  }
  return { ...s, effects: [...changes] }
}
// Diffuse nearby scenario identifiers before the LCG so early draws are not correlated.
export function mixSeed(seed: number) {
  let x = seed | 0
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d)
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b)
  return (x ^ (x >>> 16)) >>> 0
}
export function rand(seed: number) {
  let x = seed | 0
  return () => {
    x = (Math.imul(1664525, x) + 1013904223) | 0
    return (x >>> 0) / 4294967296
  }
}
export function hash(v: string) {
  let h = 2166136261
  for (let i = 0; i < v.length; i++) h = Math.imul(h ^ v.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}
export const key = (s: Spec) => hash(JSON.stringify(s))
export function diff(a: Spec, b: Spec) {
  const list: string[] = []
  if (a.mission !== b.mission) list.push('玩法 · ' + missionInfo(a)[0] + ' → ' + missionInfo(b)[0])
  if (a.art !== b.art || a.theme !== b.theme) list.push('场景 · ' + (b.art ? '自定义' : environment(b)))
  if (a.hero !== b.hero) list.push('主角 · ' + actor(b))
  if (a.music !== b.music) list.push('音乐 · ' + soundtrack(b))
  if (a.seed !== b.seed) list.push('重新生成布局')
  if (JSON.stringify(a.offsets) !== JSON.stringify(b.offsets)) list.push('调整岛屿位置')
  if (JSON.stringify(a.layout || {}) !== JSON.stringify(b.layout || {})) {
    const all = Array.from(new Set([...Object.keys(a.layout || {}), ...Object.keys(b.layout || {})]))
    const ids = all.filter(i => JSON.stringify(a.layout?.[i]) !== JSON.stringify(b.layout?.[i]))
    if (ids.length)
      list.push(
        '调整第 ' +
          ids.join('、') +
          (b.kind === 'space' ? ' 处中继区' : b.kind === 'grow' ? ' 天日历' : ' 段赛道'),
      )
  }
  const old = a.rules.map(ruleHint),
    now = b.rules.map(ruleHint)
  for (const name of now) if (!old.includes(name)) list.push('联动 · ' + name)
  for (const name of old) if (!now.includes(name)) list.push('移除联动 · ' + name)
  for (const f of allowed[b.kind])
    if (has(a, f) !== has(b, f)) list.push((has(b, f) ? '加入' : '移除') + effects[f][0])
  for (const [f, , , t, u] of sliders(b)) if (a[f] !== b[f]) list.push(t + ' ' + a[f] + ' → ' + b[f] + u)
  return list
}
export const targets: Record<Kind, string> = {
  space: '喜欢第三人称探索、环境叙事与精确移动的玩家',
  jump: '喜欢轻松探索、也愿意挑战精确跳跃的玩家',
  rally: '喜欢短局竞速、追求过弯节奏的玩家',
  grow: '希望在短休时间享受规划与收获的玩家',
}
export const intents: Record<Kind, string> = {
  space: '在氧气耗尽前修复失联的中继站，选择直穿风暴，或绕行找回船员的航行日志。',
  jump: '新手能送达第一封信，高手还能找到多收金币的路线。',
  rally: '稳稳完赛很容易，想打破纪录就要读懂每个弯道。',
  grow: '每天一个小决定，在有限的日子里收获自己的果园。',
}
export function goal(s: Spec) {
  if (s.mission === 'flight')
    return '飞过 ' + s.length + ' 座橙色引力环，穿越最后的星门。漏环扣一格装甲并重飞本段。'
  if (s.mission === 'escape')
    return '冲过 ' + s.length + ' 道安全门逃离冰裂。经过安全门自动记录进度，落后冰裂则撤离失败。'
  if (s.mission === 'express')
    return (
      '在 ' + deadline(s) / 60 + ' 秒内送达邮筒' + (s.goal ? '，并攒够 ' + s.goal + ' 枚金币' : '') + '。'
    )
  if (s.mission === 'shortcut')
    return '跑完 ' + s.length + ' 圈并通过至少 ' + missionGoal(s) + ' 道绿色近路光门。'
  if (s.mission === 'drift') return '完成至少 ' + missionGoal(s) + ' 次有效漂移，再跑完 ' + s.length + ' 圈。'
  if (s.mission === 'orders')
    return (
      '在 ' +
      s.length +
      ' 天内交付 ' +
      missionGoal(s) +
      ' 笔订单，攒下 ' +
      s.goal +
      ' 金币。每逢第 3 天卖出至少 4 颗果实计一单。'
    )
  if (s.mission === 'garden') return '在 ' + s.length + ' 天内将土壤改良至 2 级，并留下 ' + s.goal + ' 金币。'
  if (s.kind === 'space')
    return (
      (has(s, 'flare') ? '抢在耀斑到来前，' : '穿过断桥，') +
      (has(s, 'sync') ? '校准' : '修复') +
      ' ' +
      s.length +
      ' 座中继站，赶在氧气耗尽前启动星门。'
    )
  return s.kind === 'jump'
    ? '穿过 ' +
        s.length +
        ' 座浮岛，' +
        (s.goal ? '攒够 ' + s.goal + ' 枚金币，' : '') +
        '把信投进终点的红色邮筒。'
    : s.kind === 'rally'
      ? '保持在赛道内，跑完 ' + s.length + ' 圈，尽快冲线。'
      : '在 ' + s.length + ' 天内通过种植和交易攒下 ' + s.goal + ' 金币。'
}
export const loops: Record<Kind, string[]> = {
  space: ['扫描路径', '跨越断桥', '修复中继', '启动星门'],
  jump: ['观察落点', '起跳', '收集金币', '投递信件'],
  rally: ['入弯', '稳住方向', '加速或抄近路', '冲线'],
  grow: ['查看天气', '规划地块', '收获', '出售'],
}
export function playLoop(s: Spec) {
  if (!s.mission) return loops[s.kind]
  return {
    escape: ['判断冰裂', '冲过断桥', '穿安全门', '紧急撤离'],
    flight: ['调整高度', '选择航线', '穿引力环', '飞过星门'],
    stamp: ['蓄势起跳', '空中收集', '控制落点', '投递信件'],
    express: ['查看时限', '冲刺起跳', '空中滑翔', '按时投递'],
    shortcut: ['积攒能量', '预判弯道', '穿过光门', '抄近路'],
    drift: ['接近弯心', '减速转向', '累计漂移', '冲线'],
    orders: ['播种', '积攒库存', '按期交货', '结算利润'],
    garden: ['出售果实', '投资改良', '增产回本', '核算收益'],
  }[s.mission]
}
export function tips(s: Spec) {
  if (s.mission === 'flight')
    return (
      '自动向前飞行。A / D 左右，W / S 升降。按住 E 减速微调。橙环是目标，瞄准环心。' +
      (has(s, 'impulse') ? 'Shift 推进。' : '') +
      (has(s, 'compass') ? 'Q 展示航迹。' : '') +
      (has(s, 'oxygen') ? '对接蓝环消耗 4 秒氧气，扫描可看到净收益。' : '')
    )
  if (s.mission === 'escape')
    return (
      'WASD 移动，空格跳跃。' +
      (has(s, 'impulse') ? 'Shift 推进。' : '') +
      (has(s, 'jets') ? '空中再跳一次可调整落点。' : '') +
      '冲入橙色安全门即可通过。别让冰裂追上你。' +
      (has(s, 'archive') || has(s, 'oxygen') ? '每单位侧翼补给可让冰裂退后 2.1 米。' : '')
    )
  if (s.kind === 'space')
    return [
      'WASD 或方向键移动，空格跳跃。',
      has(s, 'rail') ? '起点按 E 乘磁轨，光标入蓝区时按空格充能。' : '',
      has(s, 'sync')
        ? '靠近中继环，光标进入蓝区时按 E 校准，回收本站日志可免校准。'
        : '靠近橙色中继环按 E 修复。',
      has(s, 'flare') ? '在耀斑到来前接通下一站，取补给可延后 4 秒。' : '',
      has(s, 'impulse') ? 'Shift 或 X 推进。' : '',
      has(s, 'compass') ? 'Q 扫描。' : '',
      has(s, 'jets') ? '空中再按空格点火。' : '',
      has(s, 'surge') ? '跳过红色震荡波，或从侧翼绕行。' : '',
      has(s, 'service') ? '受损时在中继站按 F 可用 8 秒氧气修复装甲。' : '',
      '到达最后的星门后按 E。',
    ].join('')
  return s.kind === 'jump'
    ? [
        '方向键或 A / D 移动，空格起跳。',
        has(s, 'double') ? '在空中再按一次跳跃可二段跳。' : '靠近边沿再起跳，摔落会消耗一颗心。',
        has(s, 'dash') ? '按 X 冲刺。' : '',
        has(s, 'glide') ? '下落时按住跳跃可滑翔。' : '',
        has(s, 'save') ? '红旗可以记录落点。' : '',
      ]
        .filter(Boolean)
        .join(' ')
    : s.kind === 'rally'
      ? '自动前进，方向键或 A / D 操控，按住 ↓ 减速，空格加速。弯道内同时按下方向和减速键保持漂移，可补充能量。连续偏出路面或撞车会损失耐久。' +
        (has(s, 'gates') ? '从绿色光门穿过可走近路。' : '')
      : '点击下方操作或使用数字键 1–4。每天选一个动作，每次播种种下两棵果苗，收获所有成熟果实，出售全部库存。'
}
