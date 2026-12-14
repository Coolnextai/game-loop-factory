import type { Kind, Spec } from './spec.ts'
import type { Game } from './play.ts'

// All combinations are data. No expression, callback or script is read from project files.
export const triggers = {
  ride: '完成磁环充能',
  tune: '手动校准成功',
  escape: '赶在耀斑前接通',
  relay: '修复中继站',
  cache: '收集补给舱',
  evade: '避开震荡波',
  thrust: '使用推进',
  leap: '起跳',
  pickup: '拾取金币',
  arrive: '登上新岛',
  checkpoint: '抵达信标',
  perfect: '完美过弯',
  pass: '完成路段',
  shortcut: '走近路',
  drift: '完成漂移',
  sow: '播种',
  harvest: '收获',
  sell: '出售',
  upgrade: '改良土地',
}
export const conditions = {
  spend1: '消耗 1 奖励点',
  spend2: '消耗 2 奖励点',
  spend3: '消耗 3 奖励点',
  thin: '氧气低于 20 秒',
  intact: '装甲完好',
  combo: '连续两站无损',
  always: '总是',
  critical: '仅剩一颗心',
  empty: '加速能量耗尽',
  late: '进入后半程',
  early: '处于前半程',
  wet: '当天有雨',
  high: '市价至少 6 金',
}
export const rewards = {
  bank: '获得 1 奖励点',
  air: '延长 6 秒供氧',
  guard: '获得缓冲护盾',
  reset: '立即冷却推进',
  armor: '修复一格装甲',
  heal: '恢复一颗心',
  coin: '额外获得 1 金币',
  magnetic: '开启 3 秒磁力',
  refill: '补充一格加速能量',
  speed: '自动加速 1 秒',
  cash: '获得 3 金币',
  fruit: '额外获得 1 颗果实',
  ripen: '所有果苗多长 1 天',
}
export type Signal = keyof typeof triggers
export type Condition = keyof typeof conditions
export type Reward = keyof typeof rewards
export type Rule = { on: Signal; every: number; when: Condition; give: Reward }
type Choices = { on: Signal[]; when: Condition[]; give: Reward[] }
export const logic: Record<Kind, Choices> = {
  space: {
    on: ['relay', 'cache', 'evade', 'thrust', 'leap', 'tune', 'escape', 'ride'],
    when: ['always', 'early', 'late', 'thin', 'intact', 'combo'],
    give: ['air', 'guard', 'reset', 'armor'],
  },
  jump: {
    on: ['pickup', 'arrive', 'checkpoint'],
    when: ['always', 'early', 'late', 'critical'],
    give: ['heal', 'coin', 'magnetic'],
  },
  rally: {
    on: ['drift', 'perfect', 'pass', 'shortcut'],
    when: ['always', 'early', 'late', 'critical', 'empty'],
    give: ['heal', 'refill', 'speed'],
  },
  grow: {
    on: ['sow', 'harvest', 'sell', 'upgrade'],
    when: ['always', 'early', 'late', 'wet', 'high'],
    give: ['cash', 'fruit', 'ripen'],
  },
}
// A tiny economy shared across the four engines. Reward points belong to one run.
// Rules fire in visible list order. Spending happens after the effect succeeds.
for (const choices of Object.values(logic)) {
  choices.when.push('spend1', 'spend2', 'spend3')
  choices.give.push('bank')
}
export const cost = (r: Rule) =>
  r.when === 'spend1' ? 1 : r.when === 'spend2' ? 2 : r.when === 'spend3' ? 3 : 0
export function ruleHint(r: Rule) {
  if (cost(r))
    return (
      '每' +
      triggers[r.on] +
      (r.every > 1 ? ' ' + r.every + ' 次' : '一次') +
      '，' +
      conditions[r.when] +
      '，' +
      rewards[r.give]
    )
  return (
    (r.when === 'always' ? '' : conditions[r.when] + '时，') +
    '每' +
    triggers[r.on] +
    (r.every > 1 ? ' ' + r.every + ' 次' : '一次') +
    '，' +
    rewards[r.give]
  )
}
export const ruleSeeds: Record<Kind, Rule> = {
  space: { on: 'relay', every: 1, when: 'always', give: 'air' },
  jump: { on: 'pickup', every: 5, when: 'always', give: 'heal' },
  rally: { on: 'drift', every: 1, when: 'always', give: 'refill' },
  grow: { on: 'harvest', every: 1, when: 'wet', give: 'fruit' },
}
export const circuitExamples: Record<Kind, string> = {
  space: '每次修复中继站补充六秒氧气',
  jump: '每收集 5 枚金币恢复一颗心',
  rally: '每次漂移成功补充一格能量',
  grow: '雨天收获多得一颗果实',
}
export function checkRules(k: Kind, rules: Rule[]) {
  const types = logic[k]
  const ids = new Set<string>()
  if (!Array.isArray(rules) || rules.length > 8) throw new Error('每个版本最多支持 8 条联动规则。')
  for (const r of rules) {
    if (
      !r ||
      Object.keys(r).length !== 4 ||
      (r.give === 'bank' && cost(r) > 0) ||
      !types.on.includes(r.on) ||
      !types.when.includes(r.when) ||
      !types.give.includes(r.give) ||
      !Number.isInteger(r.every) ||
      r.every < 1 ||
      r.every > 10
    )
      throw new Error('联动规则超出当前玩法的可用范围。')
    const id = ruleHint(r)
    if (ids.has(id)) throw new Error('这条联动规则已经存在。')
    ids.add(id)
  }
}
export function inactiveReason(s: Spec, r: Rule) {
  if (s.mission === 'flight' && r.on === 'leap') return '飞行模式下无法触发地面起跳'
  if (cost(r) && r.give === 'bank') return '消耗点数时请选择其他奖励'
  if (cost(r) && !s.rules.some(x => x.give === 'bank')) return '需要先添加一条获得奖励点的规则'
  if (r.on === 'ride' && !s.effects.includes('rail')) return '需要开启空中磁轨'
  if (r.on === 'tune' && !s.effects.includes('sync')) return '需要开启信号校准'
  if (r.on === 'escape' && !s.effects.includes('flare')) return '需要开启耀斑倒计时'
  if (r.on === 'evade' && !s.effects.includes('surge')) return '需要开启震荡波'
  if (r.on === 'cache' && !s.effects.includes('oxygen') && !s.effects.includes('archive'))
    return '需要开启补给舱或航行日志'
  if ((r.on === 'thrust' || r.give === 'reset') && !s.effects.includes('impulse')) return '需要开启相位推进'
  if (r.on === 'checkpoint' && !s.effects.includes('save')) return '需开启信标存档'
  if (r.on === 'shortcut' && !s.effects.includes('gates')) return '需开启近路'
  if (r.on === 'upgrade' && !s.effects.includes('improve')) return '需开启土壤改良'
  if (r.when === 'wet' && !s.effects.includes('climate')) return '需开启晴雨变化'
  if (r.when === 'high' && !s.effects.includes('prices')) return '需开启浮动市价'
  if (r.give === 'magnetic' && s.effects.includes('magnet')) return '已启用常驻磁力'
  return ''
}
function applies(g: Game, r: Rule) {
  const { spec: s, state: z } = g
  const late =
    s.kind === 'space'
      ? z.stage >= s.length / 2
      : s.kind === 'jump'
        ? z.high >= s.length / 2
        : s.kind === 'rally'
          ? z.stage >= s.length * 1.5
          : z.day > s.length / 2
  if (inactiveReason(s, r) || (z.tokens ?? 0) < cost(r)) return false
  switch (r.when) {
    case 'thin':
      return (z.orbit?.air ?? 9999) < 1200
    case 'intact':
      return z.hearts === s.lives
    case 'combo':
      return z.chain >= 2
    case 'early':
      return !late
    case 'late':
      return late
    case 'critical':
      return z.hearts === 1
    case 'empty':
      return z.energy === 0
    case 'wet':
      return g.days[z.day - 1].rain
    case 'high':
      return g.days[z.day - 1].price >= 6
    default:
      return true
  }
}
export function emit(g: Game, event: Signal) {
  const { state: z, spec: s } = g
  for (let i = 0; i < s.rules.length; i++) {
    const r = s.rules[i]
    if (r.on !== event || !applies(g, r)) continue
    z.counts[i]++
    if (z.counts[i] % r.every !== 0) continue
    switch (r.give) {
      case 'bank':
        if ((z.tokens ?? 0) >= 5) continue
        z.tokens = (z.tokens ?? 0) + 1
        break
      case 'air':
        if (z.orbit) {
          if (z.orbit.air >= 60 * 150) continue
          z.orbit.air = Math.min(60 * 150, z.orbit.air + 360)
        }
        break
      case 'guard':
        if (!z.orbit || z.orbit.guard) continue
        z.orbit.guard = true
        break
      case 'reset':
        if (!z.orbit || !z.orbit.cool) continue
        z.orbit.cool = 0
        break
      case 'armor':
      case 'heal':
        if (z.hearts >= s.lives) continue
        z.hearts++
        break
      case 'coin':
        z.score++
        break
      case 'magnetic':
        z.magnetUntil = z.t + 180
        break
      case 'refill':
        if (z.energy >= 3) continue
        z.energy++
        break
      case 'speed':
        z.fast = Math.min(170, z.fast + 60)
        break
      case 'cash':
        z.cash += 3
        break
      case 'fruit':
        z.stock++
        break
      case 'ripen':
        z.plants = z.plants.map(n => (n ? Math.min(n + 1, 2 + Math.floor(s.difficulty / 2)) : 0))
        break
    }
    if (cost(r)) z.tokens = (z.tokens ?? 0) - cost(r)
    z.fired[i]++
    z.bonus = r.give
    z.bonusAt = z.t
  }
}
export function parseRule(q: string, k: Kind) {
  const events: Record<Signal, RegExp> = {
    ride: /磁环充能|磁环共振|磁轨充能|穿过磁环/,
    tune: /校准|对频/,
    escape: /耀斑前|抢在耀斑|避开耀斑|躲过耀斑/,
    relay: /中继|修复信标|穿环|过环|过安全门/,
    cache: /补给舱|捡到日志|回收补给/,
    evade: /避开.*(波|脉冲)|闪避|躲过/,
    thrust: /推进/,
    leap: /起跳|跳跃/,
    pickup: /金币|捡钱|硬币/,
    arrive: /新岛|到达.*岛|登岛|登上/,
    checkpoint: /信标|存档|红旗/,
    shortcut: /抄近路|走近路|捷径|穿过.*光门/,
    drift: /漂移/,
    perfect: /完美过弯/,
    pass: /完成路段|每段|通过.{0,4}弯/,
    harvest: /收获|采摘/,
    sell: /出售|售出|卖出/,
    sow: /播种|种植/,
    upgrade: /改良|升级/,
  }
  const outcome: Record<Reward, RegExp> = {
    bank: /(?:获得|积累|得到|增加|给|奖励|加)\s*(?:1|一)?\s*(?:个)?奖励点/,
    air: /氧气|供氧|补氧/,
    guard: /护盾|护罩/,
    reset: /冷却|刷新推进/,
    armor: /装甲|耐久|恢复生命/,
    heal: /回血|补血|回一血|恢复.{0,4}(心|生命|血|耐久)|补.{0,4}(心|命|耐久)|奖励.{0,4}(心|命)|回.{0,2}(颗心|条命)|多一条命/,
    coin: /额外.*金币|奖励.*金币|多得.*金币/,
    magnetic: /磁力|磁铁|吸附/,
    speed: /自动加速|立刻加速|自动提速/,
    refill: /能量|充能|蓄能/,
    cash: /奖金|多得.{0,4}金|奖励.{0,4}金|获得.{0,4}金/,
    fruit: /果实|水果|额外收获/,
    ripen: /生长|长大|成熟/,
  }
  const variant = logic[k]
  const on =
      k === 'space' && events.tune.test(q)
        ? 'tune'
        : k === 'space' && events.escape.test(q)
          ? 'escape'
          : variant.on.find(id => events[id].test(q)),
    give = variant.give.find(id => outcome[id].test(q))
  if (!on || !give || !/每|时|以后|之后|触发|雨天|下雨|后半|前半|成功|奖励/.test(q)) return
  const amount = q.match(
    /(?:每(?:当|拾取|捡到|捡起|拿到|收集|获得|到达|完成|卖出|收获|播种|走)?\s*)(\d+|[一二三四五六七八九十两])/,
  )
  const raw = amount?.[1]?.replace('两', '二')
  const every = raw ? Number(raw) || '零一二三四五六七八九十'.indexOf(raw) : 1
  const use = q.match(/(?:消耗|花费|使用|花掉|扣除)\s*([123一两二三])\s*个?奖励点/)
  const when: Condition = use
    ? /[3三]/.test(use[1])
      ? 'spend3'
      : /[2两二]/.test(use[1])
        ? 'spend2'
        : 'spend1'
    : /低氧|氧气低于/.test(q)
      ? 'thin'
      : /装甲完好/.test(q)
        ? 'intact'
        : /连续(?:两站|2站)?无损/.test(q)
          ? 'combo'
          : /雨天|有雨|下雨/.test(q)
            ? 'wet'
            : /只剩|濒危|仅剩/.test(q)
              ? 'critical'
              : /后半/.test(q)
                ? 'late'
                : /前半/.test(q)
                  ? 'early'
                  : /高价/.test(q)
                    ? 'high'
                    : /耗尽/.test(q)
                      ? 'empty'
                      : 'always'
  return { on, when, every, give } satisfies Rule
}
