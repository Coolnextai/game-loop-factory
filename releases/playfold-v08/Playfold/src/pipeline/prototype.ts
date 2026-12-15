import { changedCases, protects } from './bench/mechanisms.ts'
import { prototypeRegressions } from './bench/gate.ts'
import type { Line } from './line.ts'
import { fingerprint, playbooks, type Design } from '../tide/design.ts'
import { rewards, switchTest, toggleGrace } from './bench/choice.ts'
import { drive } from '../tide/pilot.ts'
import {
  chart,
  briefVoyage,
  initialRoute,
  payout,
  sail,
  steer,
  type Route,
  type Sea,
  currents,
} from '../tide/voyage.ts'
import { levelLanes, levelEntry, mainChoice, laneReel, levelProof, type Lane } from './levels.ts'
import { practice } from './practice.ts'
import { complies, contractOf, gain, protect } from './contract.ts'
import { locked } from './evolve.ts'
import { routeProof } from './evidence.ts'
import { aimLabel, suggest, type Aim } from './experience.ts'
import { airChallengers } from './flightLab.ts'
import { challengers } from './synthesize.ts'
import { constraints } from './intent.ts'

export function experienceGoal(p: Line, d = p.d) {
  const hypothesis = d.voyage
    ? '玩家能看懂两船联动，在星砂和护幕间主动换路，并愿意再试一次。'
    : d.wind
      ? '玩家能从第一次落点学会发力，在新一段主动改变起跳或连招时机。'
      : d.sigil
        ? '玩家能看懂配合规则，失误后能独立换一种解法完成下一关。'
        : '玩家能独立完成「' + playbooks[d.main].name + '」，失败后会调整打法再试。'
  const target = p.order.goal
  const aims = contractOf(p)?.aim
  const idea = aims?.length ? '优先验证「' + aimLabel(aims) + '」。' : ''
  return { audience: p.order.audience, hypothesis: idea + hypothesis, target }
}
export function coreName(p: Line, d = p.d) {
  const choice = mainChoice(p, d)
  const title = d.voyage ? currents[d.voyage.motion] : d.wind?.name || d.sigil?.name || playbooks[d.main].name
  const index = d.voyage || d.wind || d.sigil ? choice : p.order.rank.indexOf(d.main)
  return (index < 0 ? '' : String.fromCharCode(65 + index) + ' · ') + title
}
export function coreReason(p: Line, d = p.d) {
  if (d.voyage) {
    const same = p.order.design.voyage?.motion === d.voyage.motion
    return (
      (same ? '保留立项时的联动规则。' : '主线已改为「' + currents[d.voyage.motion] + '」。') +
      '玩家要在星砂和护幕之间取舍。探索通过率只用来查找卡点。'
    )
  }
  if (d.sigil || d.wind) {
    const aim = aimLabel(contractOf(p)?.aim)
    const stats = practice(d)
    return (
      (aim
        ? '本轮优先验证「' + aim + '」。'
        : d.wind
          ? '先验证发力时机能否迁移到下一段。'
          : '先验证玩家能否把一种解法用到新关卡。') + (stats ? '跨关脚本通过 ' + stats.after + ' / 18。' : '')
    )
  }
  return '先验证「' + playbooks[d.main].name + '」的操作、反馈和重试节奏。'
}
// Six one-step policies. Only the visible next row and present state are read.
// None consult a stored route or undo an unsuccessful action.
export function exploreSea(input: Sea, habit: number) {
  const sea = { ...input, solutions: [] }
  let route = initialRoute()
  for (let step = 0; step < sea.cells.length; step++) {
    let best: Route | undefined,
      top = -Infinity
    for (let j = 0; j < steer.length; j++) {
      const key = steer[(j + habit) % steer.length]
      const next = sail(sea, route, key)
      if (typeof next === 'string') continue
      const [x, y] = next.lanes
      const score =
        (next.amber - route.amber) * (habit % 3 === 0 ? 2.5 : 1) +
        (next.jade - route.jade) * (habit % 3 === 1 ? 2.5 : 1) -
        (key === 'K' ? (habit < 3 ? 0.25 : 0.02) : 0) -
        (habit < 3 ? 0.05 : -0.05) * (Math.abs(x - 1) + Math.abs(y - 1))
      if (score > top) {
        best = next
        top = score
      }
    }
    if (!best) return
    route = best
  }
  return route
}
// A verified route is a separate result from the number of unassisted policy wins.
export function proofSegments(lane: Lane) {
  return (lane.verb ? [0] : [0, 1, 2]).map(i => levelProof(laneReel(lane, i), i))
}
export type LaneTest = {
  code: string
  name: string
  proven: boolean[]
  passed: number
  total: number
  note: string
  kind: string
  segments: number[]
}
function probeLane(lane: Lane): LaneTest {
  const { code, name, d } = lane
  const common = { code, name, proven: proofSegments(lane) }
  if (d.voyage) {
    const rewards = new Set<string>()
    const segments = [0, 1, 2].map(i => {
      const sea = chart(d.voyage!, i)
      let count = 0
      for (let h = 0; h < 6; h++) {
        const r = exploreSea(sea, h)
        if (r) {
          count++
          rewards.add(payout(r))
        }
      }
      return count
    })
    return {
      ...common,
      kind: '逐步探索',
      segments,
      passed: segments.reduce((a, b) => a + b, 0),
      total: 18,
      note: '触达 ' + rewards.size + '/2 种奖励',
    }
  }
  const transfer = practice(d)
  if (transfer)
    return {
      ...common,
      kind: '跨关迁移',
      segments: transfer.folds.map(f => f.after),
      passed: transfer.after,
      total: 18,
      note: '换关前后 ' + transfer.before + ' → ' + transfer.after,
    }
  const segments = [17, 71, 103].map(seed => {
    let n = 0
    for (const agent of ['keeper', 'rookie', 'rush', 'artist', 'trader', 'saver'] as const) {
      const { game } = drive(d, seed, agent, levelEntry(lane, 0))
      n += Number(game.screen === 'won')
    }
    return n
  })
  return {
    ...common,
    kind: '脚本通关',
    segments,
    passed: segments.reduce((a, b) => a + b, 0),
    total: 18,
    note: '3 个种子 · 6 种操作策略',
  }
}
const probes = new Map<string, LaneTest>()
export function assessLanes(p: Line, d = p.d) {
  return levelLanes(p, d).map(lane => {
    const key = lane.id + ':' + lane.code + ':' + fingerprint(lane.d)
    if (!probes.has(key)) {
      if (probes.size > 155) probes.clear()
      probes.set(key, probeLane(lane))
    }
    return probes.get(key)!
  })
}
export function probeText(p: Line, d = p.d) {
  const rows = assessLanes(p, d)
  return (
    rows[0].kind +
    ' · ' +
    rows
      .map(
        x =>
          x.code +
          ' ' +
          x.name +
          ' · 通路 ' +
          x.proven.filter(Boolean).length +
          '/' +
          x.proven.length +
          ' · 探索 ' +
          x.passed +
          '/' +
          x.total,
      )
      .join(' · ') +
    '。仅作脚本比较，愿不愿继续由玩家验证。'
  )
}
// Prototype RSI must create a genuine tradeoff. No dependency on an optional
// NPC or on reaching a later room, which can mask a failed first attempt.
export function testReward(d: Design) {
  if (!d.voyage || d.main !== 'echo') return
  const a = d.voyage.grace ? toggleGrace(d) : d
  const b = toggleGrace(a)
  const seeds = [17, 71, 103]
  let before = 0,
    after = 0,
    controls = 0,
    pause = 0
  for (const seed of seeds) {
    const old = switchTest(a, seed),
      next = switchTest(b, seed)
    if (
      !old ||
      !next?.changed ||
      old.chart !== next.chart ||
      JSON.stringify(old.keys) !== JSON.stringify(next.keys)
    )
      return
    pause = next.rows[1].hold
    for (const route of rewards) {
      for (const i of [0, 1]) {
        const x = old.rows[i][route],
          y = next.rows[i][route]
        if (route === 'shield' && i) {
          before += Number(x.opened)
          after += Number(y.opened && y.extended)
        } else {
          if (x.opened !== y.opened || x.dust !== y.dust || y.extended || (!i && !x.opened)) return
          controls++
        }
      }
    }
    if (old.rows[2].winner !== 'neither') return
  }
  if (after <= before) return
  return {
    d: b,
    pause,
    before,
    after,
    total: seeds.length,
    controls,
    text:
      '立即连印时星砂多 2 份，停手 ' +
      pause / 60 +
      ' 秒时护幕续时 2 秒。开门 ' +
      before +
      ' → ' +
      after +
      ' / ' +
      seeds.length +
      '，另 ' +
      controls +
      ' 组对照不变。',
  }
}
// Mutate one rule on the existing geometry. Evaluate the requested property
// on a second set of inputs, then protect the original loop and held-out rooms.
export function ruleStudy(p: Line) {
  const d = p.d
  const mechanic = d.wind || d.sigil
  if (!mechanic) return
  const contract = contractOf(p)
  const aim: Aim = contract?.aim?.length ? contract.aim : [suggest(mechanic)]
  const seed = 237071 + p.versions.length * 3571
  const variants: Design[] = d.wind
    ? airChallengers(d.wind, contract?.sky, seed).map(wind => ({ ...d, wind }))
    : challengers(d.sigil!, contract?.board || constraints(''), seed).map(sigil => ({ ...d, sigil }))
  const before = practice(d)!
  const trials = variants.map(next => {
    const after = practice(next)!
    const reason = gain(d, next, aim)
    const regress = after.folds.some((x, i) => x.after < before.folds[i].after)
    const supported = !!(
      reason &&
      !regress &&
      !locked(d, next, p.locks) &&
      complies(next, contract) &&
      !protect(d, next, aim).length &&
      !p.avoid.includes(fingerprint(next)) &&
      routeProof(next).ok &&
      proofSegments({ name: '实验', code: 'R', id: 'study', d: next }).every(Boolean)
    )
    return { d: next, after: after.after, reason, supported }
  })
  const best = trials.filter(x => x.supported).sort((a, b) => b.after - a.after)[0]
  const summary = '围绕「' + aimLabel(aim) + '」在原关卡复测 ' + trials.length + ' 个新规则。'
  return { trials, before: before.after, best, summary }
}
export function refinePrototype(p: Line) {
  const result = proposePrototype(p)
  if (result.d === p.d) return result
  const test = (d: Design) => probeLane({ code: '主', id: 'main', name: coreName(p, d), d })
  const risks = prototypeRegressions(test(p.d), test(result.d))
  const regressed = changedCases(p.d, result.d, 17).lost.filter(id =>
    ['X00', 'X01', 'X02', 'X03'].includes(id),
  )
  risks.push(...protects(regressed))
  return risks.length ? { d: p.d, text: '原型 Bench 保留原版。' + risks.join('，') + '。' } : result
}
function proposePrototype(p: Line) {
  const saved = contractOf(p)
  const d = p.d
  const allowed = (b: Design) =>
    !locked(d, b, p.locks) &&
    complies(b, saved) &&
    !protect(d, b, saved?.aim).length &&
    !p.avoid.includes(fingerprint(b))
  const rescue = testReward(d)
  if (rescue && d.voyage?.grace) return { d, text: '复测已采用规则。' + rescue.text }
  const auto = p.q.mode === 'auto' && !p.versions.length
  // A hand-selected branch, a scoped exercise, or an explicit request to
  // preserve the reward takes precedence over an additional passive ability.
  if (
    rescue &&
    d.voyage &&
    (p.job?.pin ||
      d.voyage.motion !== briefVoyage(p.q.brief).motion ||
      /(?:保持|保留|不改|不要调整|别动|不改变)[^。，、！？；]{0,12}(?:护幕|奖励规则|航线收益)|(?:护幕|航线收益)[^。，、！？；]{0,6}(?:不变|照旧)/.test(
        p.q.brief,
      ))
  )
    return { d, text: '保留指定的航线与奖励规则。可在取舍验证中临时对照续时效果。' }
  if (rescue && allowed(rescue.d) && routeProof(rescue.d).ok)
    return { d: auto ? rescue.d : d, text: (auto ? '已采用。' : '建议试用。') + rescue.text }
  const study = ruleStudy(p)
  if (study?.best) {
    const { d: next, after, reason } = study.best
    return {
      d: auto ? next : d,
      text:
        (auto ? '已采用同关新规则。' : '建议复查新规则。') +
        study.summary +
        reason +
        '。跨关迁移 ' +
        study.before +
        ' → ' +
        after +
        ' / 18。',
    }
  }
  // A better cross-room strategy alone cannot override a creator's selected rule.
  // A replacement must also improve a requested property on a second test.
  if (saved?.aim?.length && (d.sigil || d.wind) && mainChoice(p, d) === 0) {
    const before = practice(d)!
    for (const lane of levelLanes(p, d)) {
      const next = lane.d
      const benefit = allowed(next) && gain(d, next, saved.aim)
      if (!benefit) continue
      const after = practice(next)!
      if (after.folds.some((x, i) => x.after < before.folds[i].after) || !routeProof(next).ok) continue
      return {
        d: auto ? next : d,
        text:
          (auto ? '已采用 ' : '建议试看 ') +
          lane.code +
          '。' +
          benefit +
          '。跨关迁移 ' +
          before.after +
          ' → ' +
          after.after +
          ' / 18。',
      }
    }
  }
  const weak = assessLanes(p).filter(row => row.segments.includes(0))
  const hint = weak.length
    ? weak.map(x => x.code).join('、') + ' 有片段脚本未通过，优先观察首玩卡点。'
    : '各分支都有可复现的通过记录。'
  return {
    d,
    text: '保留当前规则。' + (study?.trials.length ? study.summary : '') + hint + '暂缺足以替换主线的证据。',
  }
}
