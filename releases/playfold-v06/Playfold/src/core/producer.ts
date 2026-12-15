import {
  type Spec,
  type Pin,
  pinLayout,
  type Effect,
  type Kind,
  type Locked,
  allowed,
  playableEffects,
  requiredEffects,
  missionInfo,
  has,
  controls,
  diff,
  toggle,
  verifyChange,
  hash,
  clamp,
  effects,
  effectInfo,
  environment,
  actor,
  labels,
  goal,
  tips,
  lockNames,
  makeSpec,
} from './spec.ts'
import { requestedMission, switchMission } from './branches.ts'
import { type Idea, idea, rationale, type Mark } from './project.ts'
import { diagnosis, type Report } from './evaluate.ts'
import { parseRule, ruleHint, checkRules } from './logic.ts'
export type Model = 'local' | 'astra'
export type Task = {
  role?: 'producer' | 'designer'
  prompt: string
  base: Spec
  locks: Locked[]
  brief: string
  intent: string
  audience: string
  position?: string
  report?: string
}
export type Answer = { idea?: Idea; reply: string; tokens?: number; request?: string }
export const changes: Record<Kind, string[]> = {
  space: [
    '加入二次点火',
    '加入坍缩桥',
    '换成极夜星潮',
    '开启推进耗氧',
    '增加缓冲护盾',
    '第 2 区补给舱放左边，补氧 10 秒',
    '每次修复中继站补充六秒氧气',
  ],
  jump: ['加入二段跳', '金币自动吸附', '换成落日场景', '让岛屿浮动', '降低难度', '加入冲刺', '小猫换成兔子'],
  rally: [
    '加入共享能量',
    '试试湿滑路面',
    '换成月夜',
    '降低难度',
    '移除移动路障',
    '增加弯道蓄能',
    '把第 1 段近路移到左侧，节省 150 米',
  ],
  grow: [
    '加入果篮订单',
    '试试自然生长',
    '换成落日场景',
    '增加目标收入',
    '关闭晴雨变化',
    '取消土壤改良',
    '第 3 天设为雨天，市价 7 金',
  ],
}
export const examples: Record<Kind, string[]> = {
  space: [
    '第三人称太空动作冒险，在冰海空间站用 80 秒氧气接通 3 座中继站，找回航行日志。',
    '探索极夜星潮，启用二次点火和坍缩桥。推进消耗氧气，绕行可以找到补给。',
  ],
  jump: ['让狐狸在月夜的浮岛上滑翔，收集 8 枚金币再投递。', '做个轻松的跳跃游戏，加入二段跳，给 5 颗心。'],
  rally: ['夕阳下的海岸漂移赛，让加速和近路共享能量。', '做一个雨夜赛车游戏，跑完 4 圈，躲开移动路障。'],
  grow: ['种一片星夜果园，15 天内攒够 60 金币，开启订单。', '晴天种植的农场，加入自然生长和浮动市价。'],
}
export const inferKind = (q: string, otherwise: Kind = 'jump'): Kind =>
  /太空|失联搜救|断桥撤离|引力环|宇宙|星际|外星|航天|星环|星门|轨道站|空间站|星球|中继站|星潮|冰海|3d动作|穿环|飞行|喷气翼|冰裂|第三人称|动作冒险|科幻|流浪地球|astronaut|space\b/i.test(
    q,
  )
    ? 'space'
    : /订单工坊|土壤复育|农场|经营|种植|种田|牧场|田园|种菜|庄园|果园|收获|farm|harvest/i.test(q)
      ? 'grow'
      : /能量夺标|车|竞速|赛车|拉力|漂移|赛道|racing|rally|drift/i.test(q)
        ? 'rally'
        : otherwise === 'space' &&
            !/浮岛|邮差|平台跳跃|跑酷|狐狸|小猫|金币|二段跳|跳跃|跳台|投递|滑翔|集邮|platform|jump/i.test(q)
          ? 'space'
          : /跳|浮岛|邮差|平台|跑酷|投递|滑翔|集邮|金币|platform|jump/i.test(q)
            ? 'jump'
            : otherwise
const triggers: Record<Effect, RegExp> = {
  rail: /磁轨|磁环|空中轨道|空中滑索|maglev/i,
  sync: /信号校准|校准|对频|频率解谜|tuning/i,
  flare: /耀斑|太阳风暴|日蚀追逐|solar flare/i,
  impulse: /相位推进|推进器|冲刺|加速推进|突进|dash|boost/i,
  surge: /震荡波|脉冲波|冲击波|surge/i,
  rescue: /中继存档|存档点|复活点|检查点|checkpoint/i,
  oxygen: /补氧|补给舱|补给点|侧路补给|氧气罐|oxygen supply/i,
  archive: /航行日志|记录碎片|航行记录|船员日志|archive/i,
  charge: /连锁充能|无损充能|连击充能/,
  jets: /二次点火|二段跳|二连跳|二次喷射|空中再跳|double jump/i,
  shield: /护盾|屏障|shield/i,
  service: /维修|修复装甲|补充装甲|装甲修复|repair/i,
  collapse: /坍缩桥|塌陷|坍塌|坍缩|崩塌|collapse/i,
  siphon: /推进.{0,3}(?:耗氧|耗氧气|消耗氧气)|冲刺耗氧/,
  compass: /回声扫描|扫描|雷达|scan/i,
  double: /二连跳|两段跳|双跳|二段跳|空中再跳|两次跳|跳两次|空中补跳|double\s*jump/i,
  glide: /滑翔|飘浮|缓降|降落伞|glide/i,
  dash: /冲刺|闪现|突进|dash/i,
  magnet: /磁铁|磁力|吸附|自动收集|吸金|吸引金币|magnet/i,
  drift: /浮动|移动平台|上下移动|移[动的]+岛|漂移岛|移动的浮岛|moving\s*platform/i,
  save: /信标|复活点|存档|保存点|检查点|checkpoint/i,
  chain: /连跳奖励|连击|连锁奖励|combo/i,
  shared: /共享|共用|能量池|二选一|同一份能量|shared/i,
  turbo: /过弯充能|弯道蓄能|额外能量|完美过弯|turbo/i,
  rain: /雨天|下雨|雨夜|湿滑|雨中|打滑|rain/i,
  gates: /近路|捷径|光门|shortcut/i,
  traffic: /障碍车|路障|慢车|车流|traffic/i,
  climate: /天气|下雨|晴雨|雨天|气候|weather/i,
  prices: /市价|价格波动|出售价格|涨跌|行情|price/i,
  improve: /土壤|升级|改良|肥料|soil/i,
  order: /果篮|订单|订单日|order/i,
  regrow: /自然生长|自己长|自动生长|regrow/i,
}
function parseNum(x: string) {
  const nums = '零一二三四五六七八九'
  if (x === '两') return 2
  if (x.includes('十')) {
    const [a, b] = x.split('十')
    return (a ? nums.indexOf(a) : 1) * 10 + (b ? nums.indexOf(b) : 0)
  }
  return nums.includes(x) ? nums.indexOf(x) : Number(x)
}
export function localAnswer(t: Task, initial = false): Answer {
  const { base, locks } = t
  let q = t.prompt.trim()
  const k = base.kind
  let s = { ...base }
  const unmet: string[] = []
  let matched = false
  const query = /怎么|如何|为什么|建议|玩法是什么|分析一下|哪里难|如何操作|怎么玩|有什么|介绍一下/.test(q)
  if (!initial && query && !/帮我|改成|加上|加入|生成/.test(q)) {
    const [test, risk] = rationale(s)
    const reply = /怎么玩|如何操作|怎么过|操作|按键|如何玩/.test(q)
      ? goal(s) + ' ' + tips(s)
      : t.report && /分析|难度|失败|数据/.test(q)
        ? t.report
        : test + ' ' + risk + ' 可以在平行试玩中选择「共享操作」来对照。'
    return { reply }
  }
  if (!initial && inferKind(q, k) !== k)
    return {
      reply: '切换游戏类型需要新建项目。点击顶栏的项目名称，选择「新建游戏」，可以保留当前项目和所有分支。',
    }
  function set(f: Locked, value: any) {
    matched = true
    if (locks.includes(f)) {
      unmet.push(lockNames[f] + '已锁定')
      return
    }
    s = { ...s, [f]: value }
    if (f === 'theme') s.art = ''
    if (f === 'seed') {
      s.offsets = {}
      delete s.layout
    }
  }
  function number(f: Locked, v: number, limit = false) {
    const entry = controls(k).find(r => r[0] === f)
    if (!entry || !Number.isFinite(v)) return
    const [, low, high, title, unit] = entry
    if (v < low || v > high) {
      unmet.push(title + '可设为 ' + low + '–' + high + unit)
      if (!limit) return
    }
    set(f, clamp(Math.round(v), low, high))
  }
  function add(f: Effect, enabled: boolean) {
    matched = true
    if (locks.includes('effects')) {
      unmet.push('机制已锁定')
      return
    }
    if (enabled && !playableEffects(s).includes(f)) {
      unmet.push('当前玩法不支持' + effects[f][0])
      return
    }
    if (!enabled && s.mission && requiredEffects[s.mission]?.includes(f)) {
      unmet.push(missionInfo(s)[0] + '需要' + effects[f][0])
      return
    }
    s = toggle(s, f, enabled)
  }
  const direction = requestedMission(s, q)
  const mission = direction === 'base' ? undefined : direction
  if (direction) matched = true
  if (direction && s.mission !== mission) {
    const next = switchMission(s, mission)
    try {
      verifyChange(s, next, locks)
      s = next
      matched = true
    } catch (error) {
      unmet.push(error instanceof Error ? error.message : '切换玩法失败')
    }
  }
  q = q.replace(/^指定玩法「[^」]+」。\s*/, '')
  // A numbered target constrains a local change and never replaces the overall length or target.
  q = q.replace(
    /第\s*([0-9零一二三四五六七八九十两]+)\s*(个|座|段|天|圈|岛|平台|浮岛)/g,
    (_, n, u) => '第' + n + u,
  )
  if (k === 'space' || k === 'rally' || k === 'grow') {
    const target = q.match(
      k === 'space'
        ? /第\s*([0-9零一二三四五两]+)\s*(?:(?:座|个)?中继站|(?:个)?区域?|段|站)/
        : k === 'rally'
          ? /第([0-9零一二三四五六七八九十两]+)(?:个)?(?:路段|段)/
          : /第([0-9零一二三四五六七八九十两]+)天/,
    )
    const n = target ? parseNum(target[1]) : 0
    const overrides: Pin = {}
    if (target && k === 'space') {
      const side = q.match(/(左|右)(?:侧|边|翼|面)?/),
        dist = q.match(/(?:断口|缺口|间隙|跨度|断桥宽度)\D{0,5}(\d+(?:\.\d+)?)\s*米/),
        supply = q.match(/(?:补氧|补给|补充氧气)\D{0,6}(\d+)\s*秒/)
      if (side) overrides.side = side[1] === '左' ? -1 : 1
      if (dist) {
        const span = Math.round(+dist[1] * 10)
        if (span >= 12 && span <= 44) overrides.span = span
        else unmet.push('断口可设为 1.2–4.4 米')
      }
      if (supply) {
        if (+supply[1] >= 2 && +supply[1] <= 16) overrides.supply = +supply[1]
        else unmet.push('补给量可设为 2–16 秒')
        q = q.replace(supply[0], '补氧')
      }
    }
    if (target && k === 'rally') {
      const side = q.match(/(?:近路|捷径|光门)[^，。；,]{0,6}(左|右)/)
      const turn = q.match(/(左|右)(?:转|弯)/)
      const meters = q.match(/([0-9]+)\s*(?:米|m\b)/i)
      if (side) overrides.gate = side[1] === '右' ? 1 : -1
      if (turn) overrides.turn = turn[1] === '右' ? 1 : -1
      if (meters) {
        const distance = Number(meters[1])
        if (distance >= 40 && distance <= 220) overrides.skip = distance
        else unmet.push('近路距离可设为 40–220 米')
      }
    }
    if (target && k === 'grow') {
      if (/晴|无雨|不下雨/.test(q)) overrides.rain = false
      else if (/雨/.test(q)) overrides.rain = true
      const price = q.match(/(?:市价|售价|价格)[^0-9，,。]{0,6}([0-9]+)\s*(?:金币|金)?/)
      if (price) {
        const v = Number(price[1])
        if (v >= 3 && v <= 7) overrides.price = v
        else unmet.push('市价可设为 3–7 金')
        q = q.replace(price[0], '')
      }
      if (overrides.rain !== undefined) q = q.replace(/不下雨|无雨|下雨|雨天|晴天|晴日/, '')
    }
    if (target && Object.keys(overrides).length) {
      matched = true
      if (locks.includes('seed')) unmet.push('地图已锁定')
      else if (n < 1 || n > s.length * (k === 'rally' ? 3 : 1)) unmet.push('指定位置超出当前流程')
      else {
        s = pinLayout(s, n, overrides)
        if ((overrides.gate || overrides.skip) && !has(s, 'gates')) add('gates', true)
        if (overrides.price && !has(s, 'prices')) add('prices', true)
        if (overrides.rain !== undefined && !has(s, 'climate')) add('climate', true)
      }
    }
  }
  const parts = q
    .split(/[，,。；;\n]+/)
    .map(x => parseRule(x, k))
    .filter(x => x !== undefined)
  const rule = parts[0] ?? parseRule(q, k)
  if (rule) {
    const parsed = parts.length ? parts : [rule]
    const next = [...s.rules, ...parsed]
    try {
      checkRules(k, next)
      set('rules', next)
      if (k === 'space' && !locks.includes('rules'))
        for (const rule of parsed) {
          const needs: Partial<Record<typeof rule.on, Effect>> = {
            ride: 'rail',
            tune: 'sync',
            escape: 'flare',
            evade: 'surge',
            thrust: 'impulse',
          }
          const f = needs[rule.on]
          if (f && !has(s, f)) add(f, true)
          if (rule.give === 'reset' && !has(s, 'impulse')) add('impulse', true)
          if (rule.on === 'cache' && !has(s, 'archive') && !has(s, 'oxygen')) add('archive', true)
        }
    } catch (e) {
      unmet.push(e instanceof Error ? e.message : '无法加入规则')
    }
    q = q
      .split(/[，,。；;\n]+/)
      .filter(x => !parseRule(x, k) && !/每|奖励|额外|生命|爱心|回血|一颗心|多得|补充|恢复/.test(x))
      .join('，')
  }
  if (/(清空|删除|取消|移除)(所有|全部)?联动(规则)?/.test(q)) set('rules', [])
  for (const f of allowed[k]) {
    const m = triggers[f].exec(q)
    if (!m) continue
    const prefix = q.slice(Math.max(0, m.index - 7), m.index)
    const neg =
      /去掉|取消|禁用|关闭|删除|移除|不要|没有|去除|别用|取消掉|移走|no |remove|off/i.test(
        prefix.split(/[、，。 ]/).at(-1) || '',
      ) || /^(设为)?(关闭|去掉|删除|关掉|禁用)/.test(q.slice(m.index + m[0].length))
    add(f, !neg)
    if (f === 'shared' && !neg) {
      add('gates', true)
      if (!/完美过弯|弯道蓄能/.test(q)) add('turbo', false)
    }
  }
  if (/独立能量|分开.*能量/.test(q) && k === 'rally') add('shared', false)
  if (/换个地图|地图重排|另一条赛道|重新排|新地图|新布局|换一条赛道|换个关卡|随机地图/.test(q))
    set('seed', ((base.seed * 257 + 1871) % 999998) + 1)
  if (/白天|蓝天|日间|晴日|晴空|晴天|清晨|白昼|daylight|blue sky/i.test(q)) set('theme', 'sky')
  if (k !== 'space' && /傍晚|日落|黄昏|落日|夕阳|晚霞|暮色|橙色|暖色|sunset/i.test(q)) set('theme', 'sunset')
  if (/月|星空|夜|暗色|黑天|紫色|night|moon/i.test(q)) set('theme', 'moon')
  if (/轻音|轻快.*音乐|晴日轻音/.test(q)) set('music', 'breeze')
  if (/八音盒|音乐盒/.test(q)) set('music', 'bells')
  if (/圆舞|华尔兹/.test(q)) set('music', 'waltz')
  if (/(不要|关掉|关闭|移除|取消).{0,2}音乐|只保留音效/.test(q)) set('music', 'none')
  if (k === 'space') {
    if (/冰海|冰原|晨曦|霜海/.test(q)) set('theme', 'sky')
    if (/日蚀|熔岩|赤蚀|夕阳|落日|黄昏|断层/.test(q)) set('theme', 'sunset')
    if (/极光|星潮/.test(q)) set('theme', 'moon')
    if (/极地白|白色.*服/.test(q)) set('hero', 'cat')
    if (/救援橙|橙色.*服/.test(q)) set('hero', 'rabbit')
    if (/深空蓝|蓝色.*服/.test(q)) set('hero', 'fox')
    if (/极光回音/.test(q)) set('music', 'bells')
    if (/日蚀脉冲/.test(q)) set('music', 'waltz')
    if (/远航序曲/.test(q)) set('music', 'breeze')
    const air =
      q.match(/(?:初始氧气|氧气|供氧|氧气时长)\D{0,4}(\d+)\s*秒/) || q.match(/(\d+)\s*秒(?:的)?(?:氧气|供氧)/)
    const armor = q.match(/(\d+)\s*格(?:的)?装甲/)
    const efficiency = q.match(/补给效率\D{0,5}(\d+)\s*%?/)
    if (efficiency) number('yieldPct', +efficiency[1])
    if (armor) number('lives', +armor[1])
    if (air) number('goal', +air[1])
  } else if (k !== 'rally') {
    if (/小猫|白猫|猫咪|cat/i.test(q)) set('hero', 'cat')
    if (/兔|bunny|rabbit/i.test(q)) set('hero', 'rabbit')
    if (/狐|fox/i.test(q)) set('hero', 'fox')
  }
  if (
    /容易|简单|友好|放松|简单点|降低难度|太难|更轻松|轻松一|治愈.*(新手|初级)|缩短.{0,5}间距|岛.*靠近|减小间距|easier/i.test(
      q,
    ) &&
    !/太简单|太容易/.test(q)
  )
    number('difficulty', s.difficulty - 1, true)
  if (
    /增加难度|提高难度|再难|难点|挑战性|困难|太简单|太容易|难一些|加大.{0,4}间距|更难|离远|拉远|拉大|harder/i.test(
      q,
    )
  )
    number('difficulty', s.difficulty + 1, true)
  if (/速度快|快一点|加快|提速|跑快|提高速度|跑得更快|更快|快一些/.test(q))
    number('speed', s.speed + 12, true)
  if (/速度慢|慢一点|放慢|降速|减慢|慢一些|降低速度/.test(q)) number('speed', s.speed - 12, true)
  if (/轻盈|跳不|跳远|跳高|更高|跳得.*远|跳得.*高|低重力|降低重力|重力小/.test(q))
    number('gravity', s.gravity - 12, true)
  if (/下落快|下落更快|增加重力|重一点/.test(q)) number('gravity', s.gravity + 12, true)
  if (/多一条命|多一颗心|增加生命/.test(q)) number('lives', s.lives + 1, true)
  if (/增加目标|提高目标/.test(q)) number('goal', s.goal + 5, true)
  if (/延长|再长|长一点/.test(q) && !/(近路|路段|捷径)/.test(q)) number('length', s.length + 2, true)
  if (/缩短流程|短一点|短一些/.test(q)) number('length', s.length - 1, true)
  const nums = '([0-9零一二三四五六七八九十两]+)'
  for (const [f, pattern] of [
    ['lives', nums + '\\s*(?:颗心|条命|条生命|滴血|颗生命|个生命)'],
    ['lives', '(?:生命|耐久)\\D{0,5}' + nums],
    [
      'length',
      nums +
        '\\s*' +
        (k === 'jump'
          ? '(?:个|座)?(?:漂浮的|漂浮|浮空)?(?:岛屿|浮岛|平台|小岛|岛)'
          : k === 'rally'
            ? '圈'
            : k === 'space'
              ? '(?:个|座|道)?(?:中继站|引力环|安全门)'
              : '天'),
    ],
    ['speed', '速度\\D{0,5}' + nums],
    ['gravity', '重力\\D{0,5}' + nums],
    ['difficulty', '难度\\D{0,5}' + nums],
    ['goal', nums + '\\s*(?:枚|个|颗)?(?:金币|金)'],
    ['goal', '(?:目标收入|目标金币|最低金币)\\D{0,5}' + nums],
  ] as [Locked, string][]) {
    const m = q.match(new RegExp(pattern))
    // “第八座岛” addresses an object. Only “八座岛” sets the level length.
    if (m && !(f === 'length' && /第\s*$/.test(q.slice(0, m.index)))) number(f, parseNum(m[1]))
  }
  // Shortening a collection route also changes its capacity. Only adapt an
  // implicit target. Conflicting instructions remain visible to the author.
  if (s.mission === 'stamp' && (s.goal < 1 || s.goal >= s.length)) {
    const limit = s.length - 1
    if (locks.includes('goal'))
      throw Error('集邮目标已锁定。请保留至少 ' + (s.goal + 1) + ' 座浮岛，或先解锁金币目标。')
    if (new RegExp(nums + '\\s*(?:枚|个|颗)?(?:金币|金)|目标金币|最低金币').test(q)) {
      unmet.push(s.length + ' 座浮岛最多可收集 ' + limit + ' 枚金币，集邮目标已调整到可用范围')
    }
    set('goal', clamp(s.goal, 1, limit))
  }
  if (
    k === 'jump' &&
    /这.{0,2}(岛|平台)|第\s*[0-9一二三四五六七八九十两]+.{0,2}(岛|平台)|这里/.test(q) &&
    /左|右|高|低|抬|降|上移|下移|前移|后移|靠近/.test(q)
  ) {
    const pos = q.match(new RegExp('第\\s*' + nums + '(?:个|座)?(?:岛|平台|浮岛)'))
    const prior = t.position?.match(/第 (\d+) 座岛/)
    const index = pos
      ? parseNum(pos[1]) - 1
      : prior
        ? Number(prior[1]) - (t.position?.startsWith('选中') ? 1 : 0)
        : 1
    matched = true
    if (index > 0 && index < s.length && !locks.includes('seed')) {
      const old = s.offsets[index] || { x: 0, y: 0 }
      const step = Number(q.match(/(\d+)\s*(?:像素|px)/)?.[1] || 18)
      const x = clamp(old.x + (/左|靠近|前移/.test(q) ? -step : /右|后移/.test(q) ? step : 0), -45, 45),
        y = clamp(old.y + (/抬|高|上移/.test(q) ? -step : /低|下移|降/.test(q) ? step : 0), -55, 55)
      s.offsets = { ...s.offsets, [index]: { x, y } }
    } else unmet.push(locks.includes('seed') ? '地图已锁定' : '无法调整指定岛屿，请选择起点之后的岛')
  }
  if (/灵感|惊喜|更好玩|玩法更丰富|自由发挥|创新玩法|新机制|新玩法/.test(q)) {
    const choices = playableEffects(s).filter(a => !has(s, a))
    const f = choices[parseInt(hash(q + s.seed), 36) % choices.length]
    if (f) add(f, true)
  }
  const unsupported = (k === 'space' ? q.replace(/[3３][dD]|雪山|频率解谜/g, '') : q).match(
    /(?:联机|多人|[3３][dD]|开放世界|射击|战斗|怪物|怪兽|敌人|生存建造|建造基地|采集资源|装备合成|实时联网|角色捏脸|飞船驾驶|模拟经营城市|海量关卡|道具商店|无限地图|消消乐|俄罗斯方块|五子棋|塔防|推箱子|迷宫|水下|海底|沙漠|解谜|抽卡|宝箱|传送门|雪山|沙盒|恐龙|龙骑士|技能树|自定义角色|boss)/gi,
  )
  if (unsupported) unmet.push(...unsupported.map(w => w + '需要扩展组件，已保留为需求'))
  if (initial) {
    s.seed = (parseInt(hash(q), 36) % 999998) + 1
    if (!matched && !inferExplicit(q))
      unmet.push('按所选的「' + labels[k] + '」规则起步，具体创意需要继续拆解。')
  }
  const delta = diff(base, s)
  const un = [...new Set(unmet)]
  if (!delta.length) {
    if (un.length) return { reply: un.join('。') + '。当前版本未改变。' }
    return {
      reply: matched
        ? '预览版本已符合这些设置。可以换一个参数，或请 AI 游戏设计师提出新方案。'
        : '这条想法暂时无法用本地规则完整表达，我把它留在了对话里。可以试试“' +
          changes[k][0] +
          '”或在 AI 游戏设计师的玩法页选择机制。',
    }
  }
  verifyChange(base, s, locks)
  const added = s.effects.find(a => !has(base, a))
  const title =
    s.mission && base.mission !== s.mission
      ? missionInfo(s)[0]
      : rule
        ? '联动奖励'
        : s.theme !== base.theme
          ? environment(s)
          : s.hero !== base.hero
            ? actor(s) + '出发'
            : added
              ? effects[added][0] + '版'
              : initial
                ? environment(s)
                : delta[0].split(' ')[0] + '调整'
  const note = initial
    ? (un.length ? '已搭建可实现的部分 · ' : '已按你的描述搭建了') +
      labels[k] +
      ' · ' +
      missionInfo(s)[0] +
      '。'
    : delta.join('，') + '。'
  const proposal = { ...idea(s, title, note), unmet: un }
  if (delta[0].endsWith('段赛道')) {
    proposal.hypothesis = '改变近路的收益或位置后，比较不同地形中玩家保留能量与立即加速的结果。'
    proposal.risk = '如果同一种选择在每个场景都更快，可能不再需要判断。'
  } else if (delta[0].endsWith('天日历')) {
    proposal.hypothesis = '调整指定日期的天气或价格，观察是否值得把收获或出售推迟一天。'
    proposal.risk = '如果玩家无法预期变化，等待可能只取决于运气。'
  } else if (rule) {
    proposal.hypothesis = '让玩家为了触发“' + ruleHint(rule) + '”主动改变路线或行动。'
    proposal.risk = '观察奖励是否从未触发，或让单一策略持续占优。'
  } else if (!initial && !added) {
    proposal.hypothesis =
      delta[0].includes('间距') || delta[0].includes('位置')
        ? '保持其他条件不变，观察第一次失足是否仍集中在原来的平台。'
        : delta[0].includes('场景')
          ? '改变背景的明度与色彩，观察目标与路径是否更容易识别。'
          : '在相同地图上比较改动前后的完成时间和失误位置。'
  }
  return {
    idea: proposal,
    reply: note + (added ? effectInfo(s, added)[1] : '') + (un.length ? ' ' + un.join('。') + '。' : ''),
  }
}
function inferExplicit(q: string) {
  return /太空|冒险|星球|空间站|游戏|跳|赛|经营|种植|果园|漂移/.test(q)
}
export function proposal(
  brief: string,
  k: Kind,
  base = makeSpec(k),
  locks: Locked[] = [],
  mark?: Mark,
  report?: Report,
): Task {
  return {
    prompt: brief,
    brief,
    intent: '',
    audience: '',
    base,
    locks,
    position: mark?.location,
    report: report ? diagnosis(k, report, base) : undefined,
  }
}
