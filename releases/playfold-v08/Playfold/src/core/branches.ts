import {
  type Spec,
  type Mission,
  type Effect,
  type Locked,
  makeSpec,
  missionKinds,
  missions,
  baseMission,
  has,
  playableEffects,
  clamp,
  verifyChange,
  mixSeed,
  missionInfo,
  goal,
} from './spec.ts'
import { inactiveReason } from './logic.ts'

const recipes: Record<Mission, Effect[]> = {
  escape: ['impulse', 'rescue', 'oxygen', 'archive', 'compass', 'collapse', 'jets', 'surge', 'siphon'],
  flight: ['impulse', 'oxygen', 'archive', 'compass', 'charge'],
  stamp: ['save', 'double', 'magnet'],
  express: ['save', 'glide', 'drift', 'dash'],
  shortcut: ['gates', 'shared', 'traffic'],
  drift: ['rain', 'turbo'],
  orders: ['prices', 'climate', 'order', 'regrow', 'improve'],
  garden: ['improve', 'climate', 'prices', 'regrow'],
}
export const requestedMission = (s: Spec, q: string): Mission | 'base' | undefined => {
  const label = q.match(/^指定玩法「([^」]+)」/)?.[1]
  if (label === baseMission[s.kind][0]) return 'base'
  const override = missionKinds[s.kind].find(m => missions[m][0] === label)
  if (override) return override
  // Keep exclusions from being mistaken for requests to change the playable contract.
  const text = q
    .replace(
      /(?:不需要|不用|不想|不要|取消|去掉|禁止|避免|拒绝|别用)[^，。；、,\n]*?(?=，|。|；|、|,|\n|改成|改为|换成|而是|只要|$)/g,
      ' ',
    )
    .trim()
  const baseline: Record<Spec['kind'], RegExp> = {
    space: /失联搜救|(?:变|换|改|回)成?(?:中继修复|搜救|修复中继)|恢复搜救|回到搜救/,
    jump: /浮岛投递|普通投递|常规投递/,
    rally: /海岸拉力|普通竞速|常规竞速/,
    grow: /市集果园|普通果园|常规经营/,
  }
  if (baseline[s.kind].test(text)) return 'base'
  const match: Record<Mission, RegExp> = {
    escape: /断桥撤离|紧急撤退|安全门撤离|穿过.{0,5}安全门|冰裂|逃生|逃离|紧急撤离|坍塌逃|逃脱|追逐/,
    flight: /失重穿环|自由飞行|飞行|穿环|引力环|飞越|喷气翼/,
    stamp: /高空集邮|高空收集|收集挑战/,
    express: /限时滑翔|限时投递|限时送达|限时送信/,
    shortcut: /能量夺标|光门挑战|近路挑战/,
    drift: /漂移挑战|漂移计分|漂移次数/,
    orders: /订单工坊|交付订单|完成.*订单/,
    garden: /土壤复育|复育|改良.*达标/,
  }
  return missionKinds[s.kind].find(x => match[x].test(text))
}
// Change the playable contract without touching the art direction. Optional edits to
// an existing map are authenticated against all author locks after construction.
export function switchMission(s: Spec, m?: Mission): Spec {
  if (m === s.mission) return s
  if (m && !missionKinds[s.kind].includes(m)) throw Error('玩法不适用')
  let next: Spec = { ...s, effects: [...(m ? recipes[m] : makeSpec(s.kind).effects)] }
  if (m) next.mission = m
  else delete next.mission
  if (m === 'stamp') next.goal = clamp(s.goal || s.length - 4, 2, Math.min(12, s.length - 1))
  if (s.kind === 'jump' && s.mission === 'stamp' && m !== 'stamp') next.goal = 0
  next.effects = next.effects.filter(e => playableEffects(next).includes(e))
  return next
}
export const destinations = (s: Spec) => [undefined, ...missionKinds[s.kind]].filter(m => m !== s.mission)
export function reframe(s: Spec, n: 1 | 2, locks: Locked[] = [], index = 0): Spec {
  const m = destinations(s)[n - 1]
  let next = switchMission(s, m)
  const update = (patch: Partial<Spec>) => {
    for (const k of locks) delete patch[k]
    next = { ...next, ...patch }
  }
  if (!locks.includes('seed')) {
    next = { ...next, seed: 1 + (mixSeed(s.seed + 947 * n + index * 8731) % 999998), offsets: {} }
    delete next.layout
  }
  const side = (index % 2 ? 1 : -1) as -1 | 1
  if (m === 'escape') {
    update({
      speed: clamp(s.speed + 12, 100, 130),
      gravity: clamp(s.gravity - 8, 80, 100),
      length: clamp(s.length + 1, 3, 5),
      difficulty: clamp(s.difficulty + 1, 2, 4),
    })
    if (!locks.includes('seed'))
      next.layout = { 1: { side, span: 32 }, 2: { side: side === 1 ? -1 : 1, span: 24 }, 3: { span: 34 } }
  } else if (m === 'flight') {
    update({
      length: clamp(s.length + 2, 4, 5),
      speed: clamp(s.speed + 6, 95, 120),
      gravity: clamp(s.gravity - 15, 75, 100),
    })
  } else if (m === 'stamp') {
    update({ gravity: clamp(s.gravity - 17, 68, 92), difficulty: clamp(s.difficulty - 1, 1, 3) })
    if (!locks.includes('seed'))
      next.offsets = { 1: { x: -17, y: -25 }, 2: { x: 23, y: -20 }, 3: { x: 2, y: -13 } }
  } else if (m === 'express') {
    update({
      length: clamp(s.length - 2, 6, 16),
      speed: clamp(s.speed + 17, 105, 132),
      gravity: clamp(s.gravity - 8, 75, 102),
      difficulty: clamp(s.difficulty, 1, 3),
      goal: 0,
    })
    if (!locks.includes('seed'))
      next.offsets = { 1: { x: 34, y: 51 }, 2: { x: 8, y: 28 }, 3: { x: 20, y: -10 } }
  } else if (m === 'shortcut') {
    update({ difficulty: clamp(s.difficulty, 2, 3), lives: clamp(s.lives + 1, 3, 5) })
    if (!locks.includes('seed'))
      next.layout = {
        1: { turn: side, gate: side, skip: 210 },
        2: { turn: side, gate: side === 1 ? -1 : 1, skip: 64 },
      }
  } else if (m === 'drift') {
    update({
      length: clamp(s.length - 1, 2, 4),
      speed: clamp(s.speed - 8, 84, 115),
      difficulty: 3,
      lives: clamp(s.lives + 1, 3, 5),
    })
    if (!locks.includes('seed'))
      next.layout = { 1: { turn: side === 1 ? -1 : 1 }, 2: { turn: side }, 3: { turn: side === 1 ? -1 : 1 } }
  } else if (m === 'orders') {
    update({ length: clamp(s.length, 9, 21), goal: clamp(s.goal + 8, 36, 72), difficulty: 2 })
    if (!locks.includes('seed'))
      next.layout = {
        1: { rain: true },
        2: { rain: true },
        3: { price: 3 },
        5: { price: 7 },
        6: { price: 4 },
      }
  } else if (m === 'garden') {
    update({
      length: clamp(s.length + 3, 13, 24),
      goal: clamp(s.goal + 17, 42, 86),
      difficulty: clamp(s.difficulty, 2, 3),
    })
    if (!locks.includes('seed')) next.layout = { 1: { price: 7 }, 4: { rain: true }, 5: { price: 6 } }
  }
  if (!locks.includes('rules')) next.rules = next.rules.filter(r => !inactiveReason(next, r))
  if (next.rules.some(r => inactiveReason(next, r) && !inactiveReason(s, r)))
    throw Error('新玩法与锁定的联动规则冲突')
  verifyChange(s, next, locks)
  return next
}
export function pitch(s: Spec) {
  const [title, line, verb, stakes] = missionInfo(s)
  const short = s.mission
    ? line
    : s.kind === 'space'
      ? has(s, 'rail')
        ? '乘磁轨越桥，按节奏充能'
        : has(s, 'flare')
          ? '抢在耀斑前接通中继'
          : has(s, 'archive')
            ? '分路寻回日志，修复中继'
            : '穿过断桥，接通中继'
      : s.kind === 'jump' && s.goal
        ? '收集 ' + s.goal + ' 枚金币再投递'
        : s.kind === 'rally' && has(s, 'shared')
          ? '分配能量，择机抄近路'
          : s.kind === 'grow' && has(s, 'order')
            ? '看准订单日，一次卖出四颗'
            : line
  const tactic = s.mission
    ? verb
    : s.kind === 'space'
      ? has(s, 'rail')
        ? '磁轨校准'
        : has(s, 'flare')
          ? '耀斑倒计时'
          : verb
      : s.kind === 'jump'
        ? has(s, 'glide')
          ? '滑翔'
          : has(s, 'double')
            ? '空中二段跳'
            : verb
        : s.kind === 'grow'
          ? has(s, 'order')
            ? '果篮订单'
            : has(s, 'regrow')
              ? '自然生长'
              : verb
          : has(s, 'rain')
            ? '雨中漂移'
            : has(s, 'shared')
              ? '共享能量'
              : verb
  return { title, short, verb: tactic, stakes, objective: goal(s) }
}
