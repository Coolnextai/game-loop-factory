// The headless flight adapter uses the same rule module as the WebGL and whitebox runtimes.
// The exploration set never includes the holdout seeds or a player's attempts.
import type { FleetAudit } from '../../../fleet/src/audit.ts'
import { duelBench } from '../../../fleet/src/duelBench.ts'
import { portBench } from '../../../fleet/src/portBench.ts'
import { campaignProof } from '../../../fleet/src/proof.ts'
import {
  makeSchedule,
  target,
  random,
  replay,
  victory,
  labels,
  type Mechanic,
  type Spec,
} from '../../../fleet/src/rules.ts'
import { pilot, pilots, type Pilot } from '../../../fleet/src/pilot.ts'
import { protocol } from './gate.ts'
import { type Domain, type Finding, domains } from './report.ts'
import { grade, rubric, type Ratings } from './review.ts'

export const prototypes: Mechanic[] = ['split', 'relay', 'return']
export type Focus = 'timing' | 'survival' | 'economy'
export const aims: Record<Focus, string> = { timing: '临界时机', survival: '更多生还', economy: '联动省指令' }
export const TRAIN = 12
export const HOLD = 24
export type Comparison = ReturnType<typeof trial>
export type FlightRound = {
  id: number
  seed: number
  focus: Focus
  from: Spec
  candidates: Mechanic[]
  selected: Mechanic
  keep: boolean
}
type Case = {
  seed: number
  actor: Pilot
  left: number
  ok: boolean
  orders: number
  echo: number
  exact: number
  stable: boolean
  sync: number
}
type Entry = ReturnType<typeof sample>
export function skySeeds(base: number, n: number, offset = 0) {
  const r = random(base ^ 0x75c869)
  const list = Array.from({ length: n + offset }, () => Math.floor(r() * 0x100000000) || 0x115adc)
  return list.slice(offset)
}
function sample(d: Spec, seeds: number[], audit: boolean) {
  const rows: Case[] = []
  for (const seed of seeds) {
    const spec = { ...d, seed },
      s = makeSchedule(spec)
    for (const actor of pilots) {
      const f = pilot(spec, actor, s)
      const trace = audit ? replay(spec, f.log) : null
      const stable =
        trace === null ||
        (trace.left === f.left &&
          trace.results.every((x, k) => {
            const y = f.results[k]
            return x.group === y.group && x.at === y.at && x.method === y.method && x.loss === y.loss
          }) &&
          trace.results.length === f.results.length)
      rows.push({
        seed,
        actor,
        left: f.left,
        ok: victory(f),
        orders: f.log.filter(x => typeof x.key === 'number').length,
        echo: f.log.filter(x => x.key === 'echo').length,
        exact: f.results.filter(x => x.method === 'perfect').length,
        sync: 2 - f.sync,
        stable,
      })
    }
  }
  const by = (actor: Pilot) => {
    const all = rows.filter(x => x.actor === actor)
    return {
      n: all.length,
      wins: all.filter(x => x.ok).length,
      avg: Math.round(all.reduce((n, x) => n + x.left, 0) / all.length),
      min: Math.min(...all.map(x => x.left)),
      orders: +(all.reduce((n, x) => n + x.orders, 0) / all.length).toFixed(1),
    }
  }
  return {
    mechanic: d.mechanic,
    goal: target(d),
    n: seeds.length,
    replays: audit ? rows.filter(x => x.stable).length : 0,
    idle: by('idle'),
    panic: by('panic'),
    early: by('early'),
    reserve: by('reserve'),
    focus: by('focus'),
    rows,
  }
}
function score(e: Entry, focus: Focus) {
  // Favour learnable play and a reason to change strategy. Extra clicks are never a benefit.
  const reward = e.focus.avg - e.reserve.avg,
    tactics = e.reserve.avg - e.early.avg
  const safe = (e.focus.wins + 0.52 * e.reserve.wins) / e.n
  const margin = e.focus.avg - e.panic.avg
  const risk = ((e.idle.wins + e.panic.wins) * 2400) / e.n
  const value =
    focus === 'timing'
      ? 0.71 * reward + 0.31 * tactics
      : focus === 'survival'
        ? 0.84 * e.reserve.avg + 0.33 * e.early.avg
        : 0.22 * e.reserve.avg - 32 * (e.reserve.orders + e.focus.orders)
  return Math.round(702 * safe + 0.17 * margin + value - risk)
}
function veto(a: Entry, b: Entry) {
  const fail: string[] = []
  if (b.idle.wins || b.panic.wins) fail.push('无操作或乱点也可达标')
  if (b.focus.wins !== b.n) fail.push('临界指挥存在失败路线')
  if (b.replays !== b.rows.length) fail.push('输入回放失配')
  if (b.reserve.wins < a.reserve.wins - 1) fail.push('预留指令策略新增多次失败')
  if (b.focus.avg < a.focus.avg - 85) fail.push('熟练指挥生还均值退步超过 85 艘')
  return fail
}
function experiment(d: Spec, candidates: Mechanic[], focus: Focus, seed: number) {
  const train = skySeeds(seed, TRAIN),
    test = skySeeds(seed, HOLD, TRAIN)
  const all = Array.from(new Set([d.mechanic, ...candidates]))
  const race = all
    .map(mechanic => sample({ ...d, mechanic }, train, false))
    .map(row => ({ ...row, score: score(row, focus) }))
  const top = [...race].sort((a, b) => b.score - a.score)[0].mechanic
  // Only the winning rule crosses into holdout. A veto cannot trigger a runner-up lookup.
  const base = sample(d, test, true),
    next = top === d.mechanic ? base : sample({ ...d, mechanic: top }, test, true)
  const issues = veto(base, next)
  if (top === d.mechanic) issues.push('当前玩法在探索集领先或持平')
  else if (score(next, focus) <= score(base, focus)) issues.push('保留路线未复现收益')
  const gained = next.rows.filter((r, i) => r.ok && !base.rows[i].ok).length
  const lost = next.rows.filter((r, i) => !r.ok && base.rows[i].ok)
  return {
    protocol,
    adapter: 'playfold-fleet-1',
    focus,
    seed,
    train,
    test,
    race,
    top,
    base,
    next,
    issues,
    gained,
    lost,
    keep: issues.length === 0,
  }
}
const cache = new Map<string, ReturnType<typeof experiment>>()
export function trial(d: Spec, candidates: Mechanic[], focus: Focus, seed: number) {
  const key = [d.goal, d.tempo, d.hard, d.mechanic, candidates.join(','), focus, seed].join('/')
  const old = cache.get(key)
  if (old) return old
  const result = experiment(d, candidates, focus, seed)
  if (cache.size > 23) cache.clear()
  cache.set(key, result)
  return result
}
export const verifyRound = (r: FlightRound) => trial(r.from, r.candidates, r.focus, r.seed)
export function propose(f: Spec, focus: Focus, index: number): FlightRound {
  const seed = (f.seed ^ Math.imul(0x9e3779b9, index)) >>> 0 || 1
  const pool: Mechanic[] =
    index === 1
      ? prototypes
      : focus === 'timing'
        ? ['return', 'braid', 'pulse']
        : focus === 'economy'
          ? ['mirror', 'braid', 'relay']
          : ['relay', 'mirror', 'return']
  const r = trial(f, pool, focus, seed)
  return { id: index, seed, focus, from: f, candidates: pool, selected: r.top, keep: r.keep }
}
export function summary(r: Comparison) {
  return (
    (r.keep ? '采用' : '保留原版，候选为') +
    labels[r.top] +
    '。' +
    '在 ' +
    r.test.length +
    ' 条保留路线中，临界指挥平均生还 ' +
    r.base.focus.avg +
    ' → ' +
    r.next.focus.avg +
    ' 艘，盲目散阵达标 ' +
    r.next.panic.wins +
    ' 局。' +
    (r.issues.length ? r.issues.join('，') + '。' : '')
  )
}
export type Device = {
  run: string
  fps: number
  frames: number
  audio: boolean
  renderer: string
  left: number
  win: boolean
  manual: boolean
}
export function quality(d: Spec, device?: Device, ratings: Ratings = {}, wide?: FleetAudit) {
  if (wide && JSON.stringify(d) !== JSON.stringify(wide.spec)) throw Error('复验与所选版本不一致')
  const run = sample(d, skySeeds(d.seed ^ 0xa97b369, HOLD, 11), true)
  const human = grade(ratings)
  const campaign = d.story ? (wide?.campaign ?? campaignProof(d)) : undefined
  const measured = device && device.frames >= 120
  const findings: Record<Domain, Finding> = {
    fun: {
      state: 'pending',
      summary: human.scores.D10 == null ? '待独立试玩' : '有玩家评审，仍需对照',
      source: '真人反馈',
      facts: ['自动脚本不计入玩家喜好。', '当前评审等级为「' + human.status + '」。'],
    },
    gameplay: {
      state: run.focus.wins === HOLD && !run.idle.wins && !run.panic.wins ? 'pass' : 'fail',
      summary: run.focus.wins + ' / ' + HOLD + ' 条路线达标',
      source: '独立脚本',
      facts: [
        '目标 ' + run.goal + ' 艘。临界指挥平均生还 ' + run.focus.avg + ' 艘。',
        '盲目散阵达标 ' + run.panic.wins + ' 局，静默达标 ' + run.idle.wins + ' 局。',
      ],
    },
    visual: {
      state: 'pending',
      summary: '待画面复核',
      source: '实机画面',
      facts: ['检查智子干扰、命中和成功避让时，编队与提示是否清楚。'],
    },
    audio: {
      state: 'pending',
      summary: device?.audio ? '已启用，待听审' : '待听审',
      source: 'Web Audio',
      facts: ['区分警报、校时、避让与撞击提示。静音时所有提示须可见。'],
    },
    engineering: {
      state:
        run.replays !== run.rows.length || (measured && device.fps < 30)
          ? 'fail'
          : measured
            ? 'pass'
            : 'pending',
      summary: measured ? device.fps.toFixed(1) + ' FPS' : run.replays + ' 局回放一致',
      source: '回放和设备测量',
      facts: [
        run.replays + ' / ' + run.rows.length + ' 局复现。',
        measured
          ? device.renderer + ' · ' + device.frames + ' 帧，目标 30 FPS。'
          : '请在实机完成一局，记录本设备表现。',
      ],
    },
    production: {
      state: 'pending',
      summary: '待同品质复做',
      source: '生产验收',
      facts: ['已生成一段可玩切片。成本与第二段复做记录未齐。'],
    },
  }
  if (campaign) {
    if (!campaign.reachable) findings.gameplay.state = 'fail'
    if (!campaign.replay) findings.engineering.state = 'fail'
    findings.gameplay.facts.push('驾驶脚本逐段验证航标可达性，空操作不能完成全部目标。')
    findings.engineering.facts.push(
      campaign.steady +
        ' / ' +
        campaign.count * 3 +
        ' 段飞行复现。' +
        campaign.loaded +
        ' / ' +
        campaign.count * 4 +
        ' 次分支存档复现。',
    )
  }
  const evidence = ratings.evidence?.trim()
  if (evidence) {
    if (ratings.g1 === 0 || ratings.g3 === 0) {
      findings.engineering.state = 'fail'
      findings.engineering.summary = '真人验收发现启动或流程中断'
    }
    if (ratings.g2 === 0) {
      findings.gameplay.state = 'fail'
      findings.gameplay.summary = '核心玩法未通过真人验收'
    }
    if (human.scores.D10 != null) {
      findings.fun.summary = '三位玩家投入中位数 ' + human.scores.D10 + ' / 4'
      findings.fun.facts.push('仅代表本次试玩，不推断整体玩家偏好。')
      if (human.scores.D10 < 2) findings.fun.state = 'fail'
      else if (human.priority && human.scores.D10 >= 3) findings.fun.state = 'pass'
    }
    if (human.scores.D07 != null) {
      for (const k of ['visual', 'audio'] as const) {
        findings[k].facts.push('视听表现合并评分 ' + human.scores.D07 + ' / 4，画面与听感需分开复查。')
        if (human.scores.D07 < 2) findings[k].state = 'fail'
      }
    }
  }
  const duel = d.duel ? (wide?.duel ?? duelBench(d)) : undefined
  if (duel) {
    const link = duel.link
    if (!duel.ready) {
      findings.gameplay.state = 'fail'
      findings.gameplay.facts.push(...duel.reasons)
    }
    if (duel.stable !== duel.total) findings.engineering.state = 'fail'
    findings.gameplay.facts.push(
      '近舰交锋 · ' +
        duel.n +
        ' 条配对航线。联动改变救援、航迹或胜负 ' +
        link.flips +
        ' 局，全收集通关率差值 ' +
        link.completePoints +
        ' 个百分点。',
    )
    findings.fun.facts.push('完美回波与极限侧闪只能说明操作发生过，是否愿意重试仍需独立试玩。')
    findings.engineering.facts.push('交锋输入重放 ' + duel.stable + ' / ' + duel.total + ' 次一致。')
    findings.visual.facts.push('观察破障后能否认出救生舱，检查水滴转向、尾迹、船体受损和窄屏标记。')
    findings.audio.facts.push('核对舰桥对白、求救声、交会脉冲和爆裂声的层次，确认字幕可独立理解。')
  }
  const port = d.harbor ? (wide?.port ?? portBench(d)) : undefined
  if (port) {
    const { base, policies, impossible } = port
    if (!port.ready) findings.gameplay.state = 'fail'
    if (base.replays !== base.n) findings.engineering.state = 'fail'
    findings.gameplay.facts.push(
      '回声港 · ' +
        base.n +
        ' 个配对任务。提前看一站达标 ' +
        base.rate +
        '%，只看当前站 ' +
        policies[1].rate +
        '%，无操作 ' +
        base.blind +
        ' 次，无解 ' +
        impossible +
        ' 次。',
    )
    findings.engineering.facts.push('接驳输入重放 ' + base.replays + ' / ' + base.n + ' 次一致。')
    findings.audio.facts.push('复核四个合成音色、低电量提示与配乐避让，过桥与入港仍可看字幕。')
    findings.visual.facts.push('复核舱壁、南桥与航门遮挡，核对窄屏与座舱视角。')
  }
  return {
    protocol,
    duel,
    port,
    campaign,
    adapter: 'playfold-fleet-1',
    spec: d,
    domains,
    findings,
    gates: rubric.gates,
    review: human,
    device,
    run,
  }
}
