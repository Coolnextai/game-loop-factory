import {
  type Clock,
  type Effect,
  type Target,
  type Quest,
  type Logic,
  type Clause,
  type Guard,
  guards,
  clocks,
  effects,
  targets,
  validRule,
  checkLogic,
} from '../tide/sigil.ts'
export const motifs = {
  follow: '延时跟随',
  mirror: '镜像',
  exchange: '换位',
  pulse: '周期触发',
  spread: '相邻联动',
  bond: '两人联动',
  step: '移动触发',
  flip: '明暗反转',
  harvest: '收光',
  transport: '送灯',
  jump: '跃迁',
  draw: '牵引',
  light: '点灯',
  meet: '汇合',
  exact: '精准点亮',
  reach: '抵达终点',
  repel: '推开',
}
export type Motif = keyof typeof motifs
export const kinds = Object.keys(motifs) as Motif[]
export type Bind = { op: Effect; at?: Clock; guard?: Guard; to?: Target }
export type Intent = {
  bind?: Bind[]
  want: Motif[]
  avoid: Motif[]
  delay: number
  period?: 2 | 3
  pace: 'gentle' | 'normal' | 'sharp'
  key?: 'J' | 'K'
}
const patterns: Record<Motif, RegExp> = {
  follow:
    /影子|分身|跟随|跟着|回声|延迟|延时|慢(?:我|你|玩家|主角|自己|人物)?\s*[一二两三123]\s*步|落后|模仿|重复我的|时间差|时差|[几一二两三123]步前|回溯|echo|ghost|delay/i,
  mirror: /镜|对称|反射|对角|mirror/i,
  exchange: /换位|互换|交换位置|位置交换|换位置|交换.*坐标|swap/i,
  pulse: /潮汐|每[隔逢]?\s*[二两三23]\s*(?:步|拍|回合)|节拍|节奏|回合末|周期|定时|脉冲|潮水|pulse|rhythm/i,
  spread: /连锁|邻居|邻格|相邻|两侧|旁边|扩散|连带|联锁|chain|neighbor/i,
  bond: /同时点|两人|双人|双生|双子|联手|共鸣|双灯|一起亮|共同|twin/i,
  step: /每走一格|每次移动|每移动一格|每(?:移动|走)(?:一|1)步|每一步|走过|踩过|踏过|路过|落脚|移动时|走动|移动后|脚印|步步|边走边|经过就/,
  flip: /切换(?!到|模式|方案|版本)|翻转|亮暗|明暗|反转|开关|交替|toggle|flip/i,
  harvest: /吸光|收光|吸收|收集.*[光能星]|采光|储存|蓄能|储能|能量|充能|储光|收起.*灯|collect|charge/i,
  transport: /送回|送灯|送.*(?:旗|终|对岸)|灯灵.*?抵达|运到|护送|escort|deliver/i,
  jump: /跳跃|跃迁|瞬移|传送|跨越|闪现|跳到|位移|warp|teleport/i,
  draw: /牵引|引力|吸引|磁铁|拉近|拉动|磁力|pull|magnet/i,
  light: /点亮|发光|点灯|亮灯|点燃|亮起|照亮|激活|唤醒|ignite|light/i,
  meet: /相遇|汇合|会合|重叠|相逢|相聚|碰头|碰面|重合|meet/i,
  exact: /只(?:能)?(?:点亮|亮)|只留下|精确|精准|多点|多余的灯|多亮|不能亮|恰好|一盏都不能|exact/i,
  reach: /出口|离开|走到终点|自己.*到达|我.*(?:过桥|对岸|渡口)|过桥|到达终点|抵达对岸|exit|escape/i,
  repel: /斥力|排斥|推开|推远|击退|推到|repel/i,
}
export const indexNum = (s: string) =>
  Number(s) || { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6 }[s] || 0
export const recognize = (s: string) => kinds.filter(k => patterns[k].test(s))
export function constraints(s: string, previous?: Intent): Intent {
  const want = new Set(previous?.want),
    avoid = new Set(previous?.avoid)
  let bind = [...(previous?.bind || [])]
  let delay = previous?.delay || 2,
    period = previous?.period,
    pace = previous?.pace || 'normal',
    key = previous?.key
  for (const part of s
    .replace(/(?:把|让)?([jJkK])\s*(?:键)?\s*(?:改成|改为|换成|改用)/g, '$1 ')
    .replaceAll('要不要', '是否')
    .replaceAll('能不能', '是否能')
    .split(
      /[，,。；;\n！!？?、]|(?=改为|改成|但是|只保留|不再|不许|不喜欢|不要有|别用|不想|禁止|不能(?!亮)|不要|去掉|取消|而是|换成|添加|保留|改用)/,
    )
    .filter(Boolean)) {
    const off =
      /(不能(?!亮)|不可|不需要|不要|别(?:让|再|用|换|加|做|收|跟|镜|拍|跳|护|触)|不准|不喜欢|不许|取消掉|不想|不用|去掉|取消|删掉|移除|没有|不再|禁止|别再|不允许|排除|去除|别用|不要有|不做|无需|without|remove|avoid|no\s)/i.test(
        part,
      )
    const which = recognize(part)
    for (const m of which) {
      if (off) {
        avoid.add(m)
        want.delete(m)
      } else {
        want.add(m)
        avoid.delete(m)
      }
    }
    if (off) {
      bind = bind.filter(b => !binderTags(b).some(k => which.includes(k)))
    } else {
      const next = binding(part, which)
      if (next) {
        bind = bind.filter(b => (next.at ? b.at !== next.at : b.op !== next.op))
        bind.push(next)
        if (next.at === key && next.op !== 'exchange') key = undefined
      }
    }
    const n = part.match(/([一二两三123])\s*(?:个)?(?:步|拍|格|回合)/)
    if (n && !off) {
      if (which.includes('pulse') && n[1] !== '1' && n[1] !== '一') period = indexNum(n[1]) as 2 | 3
      if (which.includes('follow') || (!which.includes('pulse') && want.has('follow'))) delay = indexNum(n[1])
    }
    const match = part.match(/\b([jJkK])\b|(?:按键?|用|把)([jJkK])/)
    if (match && which.includes('exchange') && !off) key = (match[1] || match[2]).toUpperCase() as 'J' | 'K'
    if (/轻松|新手|小孩|儿童|简单|容易|宽松|降低|太难|太复杂|更慢|放慢|友好/.test(part))
      pace = off ? 'sharp' : 'gentle'
    if (/高手|困难|烧脑|硬核|难度高|难一|更难|加难|太简单|高难|紧张|挑战性|复杂点|难点/.test(part))
      pace = off ? 'gentle' : 'sharp'
    if (/标准|正常难度/.test(part)) pace = 'normal'
  }
  if (want.has('exact')) want.delete('light')
  if (avoid.has('light')) {
    avoid.add('exact')
    want.delete('exact')
  }
  return {
    want: [...want],
    avoid: [...avoid],
    delay,
    pace,
    ...(bind.length ? { bind } : {}),
    ...(period && want.has('pulse') ? { period } : {}),
    ...(key && want.has('exchange') ? { key } : {}),
  }
}
export function signatureFeatures(l: Logic): Motif[] {
  const set = new Set<Motif>()
  for (const [when, , op, to] of l.rules) {
    if (to === 'past' || op === 'repeat') set.add('follow')
    if (to === 'mirror' || to === 'opposite') set.add('mirror')
    if (op === 'exchange') set.add('exchange')
    if (when === 'even' || when === 'third') set.add('pulse')
    if (to === 'wings') set.add('spread')
    if (to === 'pair') set.add('bond')
    if (when === 'walk') set.add('step')
    if (op === 'flip') set.add('flip')
    if (op === 'absorb') set.add('harvest')
    if (op === 'warp') set.add('jump')
    if (op === 'draw') set.add('draw')
    if (op === 'push') set.add('repel')
    if (op === 'light') set.add('light')
  }
  const tags: Record<Quest, Motif> = {
    glow: 'light',
    exact: 'exact',
    harvest: 'harvest',
    guide: 'transport',
    join: 'meet',
    cross: 'reach',
  }
  l.goals.forEach(k => set.add(tags[k]))
  return [...set]
}
function binderTags(b: Bind) {
  return signatureFeatures({
    delay: 1,
    goals: [],
    rules: [[b.at || 'J', b.guard || 'any', b.op, b.to || 'ally']],
  })
}
function binding(part: string, which: Motif[]): Bind | undefined {
  const has = (m: Motif) => which.includes(m)
  const matched = part.match(/(?:^|[^a-z])([jk])(?=$|[^a-z])/i)
  const time = part.match(/每[隔逢]?\s*([二两三23])\s*(?:步|拍|回合)/)
  const guard: Guard | undefined = /(?:站|踩|处|在|有).{0,3}(?:亮灯|亮格|亮起|有光|亮台|发光)/.test(part)
    ? 'lit'
    : /(?:站|踩|处|在).{0,3}(?:暗灯|暗格|熄灭|暗台|无光)/.test(part)
      ? 'dark'
      : /(?:站|踩|处|在).{0,3}(?:目标|金环)/.test(part)
        ? 'mark'
        : /(?:只有|必须|站|踩|在).{0,4}(?:边缘|两端)/.test(part)
          ? 'rim'
          : /(?:靠近|贴近|紧挨).{0,3}(?:时|才能|后才)/.test(part)
            ? 'close'
            : /(?:相距|间隔).{0,3}(?:以上|外|之外)/.test(part)
              ? 'apart'
              : undefined
  const op: Effect | undefined = has('exchange')
    ? 'exchange'
    : has('jump')
      ? 'warp'
      : has('draw')
        ? 'draw'
        : has('repel')
          ? 'push'
          : /(?:熄灭|熄灯|关掉|灭掉|熄掉)/.test(part) && guard !== 'dark'
            ? 'clear'
            : has('harvest')
              ? 'absorb'
              : has('flip')
                ? 'flip'
                : has('light')
                  ? 'light'
                  : undefined
  if (!op) return
  const at: Clock | undefined = matched
    ? (matched[1].toUpperCase() as 'J' | 'K')
    : time
      ? indexNum(time[1]) === 3
        ? 'third'
        : 'even'
      : has('step')
        ? 'walk'
        : undefined
  let to: Target | undefined = has('spread')
    ? 'wings'
    : has('bond')
      ? 'pair'
      : has('mirror')
        ? /灯灵的?镜/.test(part)
          ? 'opposite'
          : 'mirror'
        : /灯灵脚下|伙伴脚下|跟随者的位置|灯灵所在|传送到灯灵/.test(part)
          ? 'ally'
          : /脚下|踩过|经过|走过|踏过|当前格|所在格/.test(part)
            ? 'me'
            : /(?:历史|旧位置|步前的位置)/.test(part)
              ? 'past'
              : undefined
  if (to && !validRule(['J', 'any', op, to])) to = undefined
  if (!to && !at && !guard) return
  return { op, ...(at ? { at } : {}), ...(to ? { to } : {}), ...(guard ? { guard } : {}) }
}
function respects(c: Clause, b: Bind) {
  return (
    c[2] === b.op && (!b.at || c[0] === b.at) && (!b.guard || c[1] === b.guard) && (!b.to || c[3] === b.to)
  )
}
function enforce(rules: Clause[], b: Bind) {
  if (rules.some(c => respects(c, b))) return
  const index = rules.findIndex(c => (b.at ? c[0] === b.at : c[2] === b.op))
  const current = rules[index]
  const to =
    b.to ||
    (current && validRule(['J', 'any', b.op, current[3]]) ? current[3] : b.op === 'draw' ? 'me' : 'ally')
  const c: Clause = [b.at || current?.[0] || 'J', b.guard || 'any', b.op, to]
  if (index === -1) rules.push(c)
  else rules[index] = c
}
export function fits(l: Logic, i: Intent) {
  const actual = signatureFeatures(l)
  for (const b of i.bind || []) {
    if (!l.rules.some(c => respects(c, b))) return false
    if (b.guard && l.rules.some(c => c[2] === b.op && (!b.at || c[0] === b.at) && c[1] !== b.guard))
      return false
  }
  if (
    i.want.includes('follow') &&
    (!l.rules.some(c => c[0] === 'after' && c[2] === 'repeat' && c[1] === 'any') || l.delay !== i.delay)
  )
    return false
  if (
    i.period &&
    !l.rules.some(
      c =>
        c[0] === (i.period === 3 ? 'third' : 'even') &&
        (!i.want.includes('flip') || c[2] === 'flip') &&
        c[1] === 'any',
    )
  )
    return false
  if (
    i.want.includes('step') &&
    !l.rules.some(c => c[0] === 'walk' && (!i.want.includes('light') || c[2] === 'light'))
  )
    return false
  return (
    !i.avoid.some(k => actual.includes(k)) &&
    i.want.every(k => actual.includes(k)) &&
    (!i.key ||
      l.rules.some(
        c =>
          c[0] === i.key &&
          c[1] === (i.bind?.find(b => b.op === 'exchange' && b.guard)?.guard || 'any') &&
          c[2] === 'exchange',
      ))
  )
}
export function checkIntent(i: Intent) {
  if (
    !i ||
    Object.keys(i).some(k => !['want', 'avoid', 'delay', 'period', 'pace', 'key', 'bind'].includes(k)) ||
    (i.bind !== undefined &&
      (!Array.isArray(i.bind) ||
        i.bind.length > 8 ||
        i.bind.some(
          c =>
            !c ||
            Object.keys(c).some(k => !['op', 'at', 'to', 'guard'].includes(k)) ||
            !effects.includes(c.op) ||
            (c.at !== undefined && !clocks.includes(c.at)) ||
            (c.guard !== undefined && !guards.includes(c.guard)) ||
            (c.to !== undefined && (!targets.includes(c.to) || !validRule(['J', 'any', c.op, c.to]))),
        )))
  )
    throw Error('动作约束超出规则范围。')
  if (
    !i ||
    !Array.isArray(i.want) ||
    !Array.isArray(i.avoid) ||
    [i.want, i.avoid].some(a => new Set(a).size !== a.length || a.some(x => !kinds.includes(x))) ||
    i.want.some(k => i.avoid.includes(k)) ||
    ![1, 2, 3].includes(i.delay) ||
    ![undefined, 2, 3].includes(i.period) ||
    !['gentle', 'normal', 'sharp'].includes(i.pace) ||
    !['J', 'K', undefined].includes(i.key)
  )
    throw Error('无法识别的创作方向。')
}
export function picker(seed: number) {
  let n = seed | 0
  const random = () => ((n = (Math.imul(n, 1664525) + 1013904223) | 0) >>> 0) / 4294967296
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(random() * xs.length)]
  return { random, pick }
}
export function propose(i: Intent, seed: number, generation: number): Logic | undefined {
  const { pick, random } = picker(seed)
  const need = (k: Motif) => i.want.includes(k)
  const allow = (k: Motif) => !i.avoid.includes(k)
  const wishes = i.want
  const memory = need('follow')
  const goals: Quest[] = []
  const rules: Clause[] = []
  const lightName: Quest = need('exact') ? 'exact' : 'glow'
  if (need('light') || need('exact')) goals.push(lightName)
  if (need('harvest')) goals.push('harvest')
  if (need('transport')) goals.push('guide')
  if (need('meet')) goals.push('join')
  if (need('reach')) goals.push('cross')
  const escort =
    need('repel') || need('draw') || need('transport') || need('exchange') || need('jump') || memory
  if (!goals.length) {
    if (escort && allow('transport') && generation % 3 !== 0) goals.push('guide')
    else if (allow('light')) goals.push(allow('exact') && random() < 0.22 ? 'exact' : 'glow')
    else if (allow('reach')) goals.push('cross')
    else if (allow('harvest')) goals.push('harvest')
  }
  if (
    goals.length < 2 &&
    i.pace !== 'gentle' &&
    (!wishes.length || generation % 4 !== 0) &&
    random() < (goals[0] === 'cross' || goals[0] === 'join' ? 0.95 : 0.52)
  ) {
    const possible: Quest[] = []
    if (!goals.includes('cross') && allow('reach')) possible.push('cross')
    if (escort && allow('transport') && !goals.includes('guide')) possible.push('guide')
    if (!goals.includes('glow') && !goals.includes('exact') && allow('light')) possible.push('glow')
    if (!goals.includes('join') && allow('meet') && escort) possible.push('join')
    if (possible.length) goals.push(pick(possible))
  }
  if (goals.length > 3) return
  const light = goals.includes('exact') || goals.includes('glow')
  const charge = goals.includes('harvest')
  const isEscort = goals.includes('guide') || goals.includes('join')
  const receivers: Target[] = ['me', 'ally']
  if (allow('mirror')) receivers.push('mirror')
  if (allow('spread')) receivers.push('wings')
  if (allow('bond')) receivers.push('pair')
  const zones: Target[] = []
  if (need('spread')) zones.push('wings')
  if (need('bond')) zones.push('pair')
  if (need('mirror') && !need('jump')) zones.push(pick(['mirror', 'opposite'] as const))
  if (zones.length === 0) zones.push(memory && generation % 4 === 0 ? 'ally' : pick(receivers))
  const add = (on: Clock, op: Effect, to: Target = 'ally') => rules.push([on, 'any', op, to])
  const two = i.key || 'K',
    one = two === 'K' ? 'J' : 'K'
  const switchOff =
    need('flip') || !allow('light') || (!need('light') && allow('flip') && generation % 2 === 1)
  const paint: Effect = switchOff ? 'flip' : 'light'
  const timing: Clock = (i.period || 2) === 3 ? 'third' : 'even'
  const actor = (): [Effect, Target] => {
    if (need('exchange')) return ['exchange', 'ally']
    if (need('jump')) return ['warp', need('mirror') ? 'mirror' : pick(['ally', 'mirror', 'past'] as const)]
    if (need('draw')) return ['draw', 'me']
    if (need('repel')) return ['push', 'ally']
    const set: [Effect, Target][] = [
      ['call', 'me'],
      ['call', 'mirror'],
      ['call', 'past'],
      ['draw', 'me'],
      ['draw', 'mirror'],
      ['exchange', 'ally'],
      ['push', 'ally'],
    ]
    if (!isEscort || memory) set.push(['warp', 'mirror'], ['warp', 'ally'])
    const valid = set.filter(
      ([k, v]) =>
        !signatureFeatures({ rules: [['J', 'any', k, v]], goals: [], delay: 1 }).some(m => !allow(m)),
    )
    return pick(valid) || ['call', 'me']
  }
  const manip = need('exchange') || need('jump') || need('draw') || need('repel')
  if (charge) add(one, 'absorb', pick(['me', ...zones]))
  else if (
    light ||
    !isEscort ||
    need('flip') ||
    need('step') ||
    need('mirror') ||
    need('bond') ||
    need('spread')
  )
    add(one, paint, zones[0])
  else
    add(
      one,
      ...pick<[Effect, Target]>([
        ['draw', 'me'],
        ['exchange', 'ally'],
        ['push', 'ally'],
        ['call', 'mirror'],
        ['call', 'past'],
      ]),
    )
  if (manip || isEscort || memory || (!charge && random() < 0.47)) add(two, ...actor())
  else {
    const op: Effect = charge
      ? allow('light')
        ? 'light'
        : 'flip'
      : paint === 'flip' && allow('light')
        ? 'light'
        : allow('flip')
          ? 'flip'
          : 'light'
    const at = zones[1] || pick(receivers.filter(k => k !== rules[0][3]))
    add(two, op, at || 'me')
  }
  if (memory) add('after', 'repeat')
  if (need('step')) add('walk', need('light') ? 'light' : paint, charge ? 'me' : zones.at(-1)!)
  if (need('pulse'))
    add(
      timing,
      allow('flip') ? 'flip' : paint,
      need('spread') ? 'wings' : need('mirror') ? 'mirror' : pick(receivers),
    )
  if (charge && light && !rules.some(x => x[2] === 'light' || x[2] === 'flip'))
    add(allow('step') ? 'walk' : one, paint, zones[0])
  if (need('flip') && !rules.some(x => x[2] === 'flip')) add(two, 'flip', zones[0])
  for (const at of zones)
    if (
      !rules.some(x => x[3] === at) &&
      ((at === 'wings' && need('spread')) ||
        (at === 'pair' && need('bond')) ||
        (need('mirror') && (at === 'opposite' || at === 'mirror')))
    )
      add(one, paint, at)
  for (const [name, op] of [
    ['jump', 'warp'],
    ['repel', 'push'],
    ['draw', 'draw'],
  ] as const)
    if (need(name) && !rules.some(x => x[2] === op))
      add(one, op, op === 'warp' ? 'mirror' : op === 'draw' ? 'me' : 'ally')
  if (rules.length < 4 && i.pace !== 'gentle' && generation > 1 && random() < 0.57) {
    const time: Clock = pick(['walk', 'even', 'third', one, two])
    const action: Effect = pick(['flip', 'light', 'clear', 'absorb'])
    rules.push([time, pick(['lit', 'dark', 'close', 'apart', 'rim', 'mark', 'any']), action, pick(receivers)])
  } else if (rules.length === 2 && generation > 2 && random() < 0.55) {
    rules[1][1] = pick(['lit', 'dark', 'apart', 'mark', 'rim'])
  }
  for (const b of i.bind || []) enforce(rules, b)
  const l: Logic = { delay: i.delay, goals, rules }
  try {
    checkLogic(l)
  } catch {
    return
  }
  return fits(l, i) ? l : undefined
}
