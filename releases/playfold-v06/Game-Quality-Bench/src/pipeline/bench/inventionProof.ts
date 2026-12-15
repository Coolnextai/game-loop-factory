import { type Design, fingerprint } from '../../tide/design.ts'
import { type Take, replay, hash } from '../../tide/pilot.ts'
import { LEFT, RIGHT, J, K, F, lastRoom } from '../../tide/world.ts'
import { type Voyage, keepMechanic, plainVoyage, voyageKey } from '../../tide/voyage.ts'
import { weaveName, weaveText, weaveKey } from '../../tide/weave.ts'
import {
  type Search,
  type Revision,
  revisionFor,
  recoveryVersion,
  coverageVersion,
  firstVersion,
  synthesize,
  problems,
  stability,
  recoveryIssues,
} from './invention.ts'
import { type Pressure, isPressure } from './pressure.ts'
import { stressCourse, stressEvidence } from './stress.ts'
import { positions } from './positions.ts'
import { planning, planningContrast } from './planning.ts'
import { switchTest } from './choice.ts'
import {
  type Counts,
  type Duel,
  type ChartSet,
  firstFork,
  sampleCourse,
  reserveCourse,
  observeRule,
  diffCount,
} from './agency.ts'

export type Scenario = Duel & { lap: number; phase: number; prefix: string }
type PairCheck = {
  addressed?: boolean
  future?: { pairs: number; flipped: number; replays: number }
  example?: Scenario
  executions: number
  verified: number
  evidence: string[]
}
export type Audit = {
  stress?: ReturnType<typeof stressEvidence>
  positions: { before: ReturnType<typeof positions>; after: ReturnType<typeof positions> }
  planning: { before: ReturnType<typeof planningContrast>; after: ReturnType<typeof planningContrast> }
  before: Counts
  after: Counts
  plain: Counts
  gained: number
  lost: number
  rescued: number
  stranded: number
  playback: PairCheck
  veto: string[]
}
export type Discovery = { plan: Search; plays: PairCheck[]; audit?: Audit }
export const helmButtons: Record<string, number> = { '<': LEFT, '>': RIGHT, J, K, F }
export const helmEntry = (test: Pick<Scenario, 'phase' | 'lap'>) => ({
  room: [0, 3, lastRoom][test.phase],
  lap: test.lap,
})
export function helmTrace(keys: string, step = 26, tail = 49) {
  const trace = Array<number>(keys.length * step + tail).fill(0)
  for (const [i, k] of [...keys].entries()) trace[(i + 1) * step - 1] = helmButtons[k]
  return trace
}
export function helmTake(d: Design, test: Scenario, keys: string, step = 26, tail = 49): Take {
  const seed = 17,
    trace = helmTrace(keys, step, tail),
    entry = helmEntry(test)
  return { d, seed, trace, entry, style: 'keeper', game: replay(d, seed, trace, entry) }
}
// Validate actual deliveries in the full game clock, not just labels from a solver.
function playPairs(
  d: Design,
  set: ChartSet,
  a: ReturnType<typeof observeRule>,
  b: ReturnType<typeof observeRule>,
  target?: Pressure,
): PairCheck {
  let example = firstFork(set, a, b),
    addressed = false
  let executions = 0,
    verified = 0
  const evidence: string[] = []
  const future = { pairs: 0, flipped: 0, replays: 0 }
  for (const [k, paths] of b.witnesses) {
    if (a.forks.has(k)) continue
    const [idx, prefix] = k.split(':')
    const { sea, lap } = set[Number(idx)]
    const scenario = { ...paths, lap, phase: sea.phase, prefix }
    const preferred = target && lap === 0 && target.phase === sea.phase && prefix === target.prefix
    if (preferred) {
      example = scenario
      evidence.length = 0
    }
    let wins = 0
    for (const target of ['dust', 'shield'] as const) {
      const keys = paths[target]
      const { game } = helmTake(d, scenario, keys)
      const receipt = game.passages.find(x => x.room === sea.phase)
      if (receipt && receipt.keys === keys && receipt.reward === target && !receipt.retries) wins++
      if (example && example.phase === scenario.phase && example.lap === lap && prefix === example.prefix)
        evidence.push(hash(game))
      executions++
    }
    if (wins === 2) {
      verified++
      if (preferred) addressed = true
      // Distinguish a payout change from an actual change of optimal choice.
      // Replay both newly discovered paths into the timing challenge. Only
      // eligible opening segments have this test. Never impute missing results.
      const effect = sea.phase === 0 ? switchTest(d, 17, true, scenario) : undefined
      if (effect) {
        future.pairs++
        future.flipped += Number(effect.changed)
        future.replays += effect.rows.length * 2
      }
    }
  }
  return {
    executions,
    verified,
    ...(target ? { addressed } : {}),
    ...(future.pairs ? { future } : {}),
    evidence,
    ...(example ? { example } : {}),
  }
}
export function verifyPair(q: PairCheck) {
  return !!q.example && q.executions > 0 && q.verified * 2 === q.executions
}
export function draftDesign(d: Design, entry: Search['finalists'][number]): Design {
  if (!d.voyage) throw Error('缺少双航关卡。')
  return { ...d, voyage: { ...d.voyage, weave: entry.w } }
}
export function invent(
  d: Design,
  no: number,
  version: Revision = revisionFor(d.voyage!),
  retryOf?: number,
  target?: Pressure,
) {
  const v = d.voyage!
  return assembleInvention(d, synthesize(v, no, version, retryOf, target))
}
// Offline controls are evaluated using the exact same full-game evaluator.
export function assembleInvention(d: Design, plan: Search) {
  const v = d.voyage!
  const sample = sampleCourse(v, plan.version === firstVersion)
  const a = observeRule(sample, v.weave)
  const proposals = plan.finalists.map(entry => ({
    name: weaveName(entry.w),
    why: weaveText(entry.w) + ' 开发图提前取舍 ' + plan.original.forks + ' → ' + entry.counts.forks + ' 处。',
    d: draftDesign(d, entry),
  }))
  const plays = proposals.map(x =>
    playPairs(x.d, sample, a, observeRule(sample, x.d.voyage!.weave), plan.target),
  )
  const discovery: Discovery = { plan, plays }
  return {
    choices: [{ name: '当前版', why: '固定地图、通关目标和奖励算法。', d }, ...proposals],
    discovery,
    agenda: ['depth' as const],
    interest: 'depth' as const,
    origin: '自动诊断' as const,
    diagnosis:
      '开发图 ' +
      plan.original.early +
      ' 个中途局面中，只有 ' +
      plan.original.forks +
      ' 个能靠改一步换取另一种奖励。重组触发条件、双船动作和下步潮汐。',
  }
}
export function auditRule(
  a: Design,
  b: Design,
  no: number,
  version: Revision = revisionFor(a.voyage!),
): Audit {
  const v = a.voyage!
  if (!b.voyage?.weave || voyageKey(plainVoyage(v)) !== voyageKey(plainVoyage(b.voyage)))
    throw Error('关卡或基础操舵不一致。')
  const development = sampleCourse(v, version === firstVersion)
  const set = reserveCourse(v, no, development)
  const plain = observeRule(set),
    base = v.weave ? observeRule(set, v.weave) : plain,
    after = observeRule(set, b.voyage.weave)
  const playback = playPairs(b, set, base, after)
  const veto = (version === firstVersion ? problems : stability)(base, after, plain, true)
  if (version === recoveryVersion || (version === coverageVersion && v.weave?.otherwise))
    veto.push(...recoveryIssues(base, after, v.weave!, b.voyage.weave, true))
  if (!verifyPair(playback)) veto.push('未能从实机按键复现新增取舍')
  // This is a diagnostic only. No planner result reaches the fitness function
  // or the nomination. A larger option space can make a greedy policy worse.
  const control = planning(set, v.weave)
  const contrast = {
    before: planningContrast(control, control),
    after: planningContrast(control, planning(set, b.voyage.weave)),
  }
  // Publish the wider check for the nominee only. It is a sensitivity
  // analysis. Never shop for a new winner using the additional boards.
  const stress = !veto.length
    ? stressEvidence(v, b.voyage, stressCourse(v, no, development.concat(set)))
    : undefined
  return {
    ...(stress ? { stress } : {}),
    positions: { before: positions(set, base), after: positions(set, after) },
    planning: contrast,
    before: base.counts,
    after: after.counts,
    plain: plain.counts,
    gained: diffCount(after.forks, base.forks),
    lost: diffCount(base.forks, after.forks),
    rescued: diffCount(after.safe, base.safe),
    stranded: diffCount(base.safe, after.safe),
    playback,
    veto,
  }
}
type Decision = {
  discovery?: Discovery
  no: number
  best: number
  candidates: { d: Design; name: string; why: string; blocked: string[] }[]
  origin: string
  gate: string
  focus: string
}
type Equal = (a: unknown, b: unknown) => boolean
// Older edits and human nominations can carry existing rules into another build.
// Automatically inventing a new program always requires its reproducible receipt.
export function missingDiscovery(r: Decision) {
  if (r.discovery || r.origin === '手动实验' || r.origin === '双版盲测') return false
  const w = r.candidates[0].d.voyage?.weave
  return r.candidates.some(c => {
    const x = c.d.voyage?.weave
    return x && (!w || weaveKey(x) !== weaveKey(w))
  })
}
// Cache only independently reconstructed evidence. Never use mutable imported
// objects, a claimed hash or an earlier validation result as evidence.
const receipts = new Map<string, ReturnType<typeof invent>>()
// Reconstruct the full receipt from the original design and round number.
// Neither edits to the text nor an imported "ready" flag can approve a rule.
export function validDiscovery(r: Decision, equal: Equal) {
  const base = r.candidates[0].d
  if (
    !r.discovery ||
    !base.voyage ||
    r.focus !== 'depth' ||
    !Number.isInteger(r.no) ||
    r.no < 1 ||
    r.no > 150
  )
    return false
  const version = r.discovery.plan?.version
  if (version !== revisionFor(base.voyage)) return false
  if (
    r.origin !== '自动诊断' ||
    r.best !==
      Math.max(
        0,
        r.candidates.findIndex((c, i) => i > 0 && !c.blocked.length),
      )
  )
    return false
  const retry = r.discovery.plan.retry
  if (retry && (typeof retry.from !== 'number' || retry.from !== r.no - 1 || retry.from < 1)) return false
  const target = r.discovery.plan.target
  if (target !== undefined && !isPressure(target)) return false
  const key = JSON.stringify([base, r.no, r.best, version, retry?.from, target])
  let receipt = receipts.get(key)
  if (!receipt) {
    try {
      receipt = invent(structuredClone(base), r.no, version, retry?.from, target)
    } catch {
      return false
    }
    if (r.best) {
      if (!receipt.choices[r.best]) return false
      receipt.discovery.audit = auditRule(base, receipt.choices[r.best].d, r.no, version)
    }
    if (receipts.size >= 48) receipts.delete(receipts.keys().next().value!)
    receipts.set(key, receipt)
  }
  const { choices, discovery } = receipt
  if (
    choices.length !== r.candidates.length ||
    !choices.every((c, i) => {
      const actual = r.candidates[i]
      return (
        c.name === actual.name &&
        c.why === actual.why &&
        equal(c.d, actual.d) &&
        (!i || finalistBlocks(discovery, i - 1, c.d).every(msg => actual.blocked.includes(msg)))
      )
    })
  )
    return false
  if (discovery.audit?.veto.length && r.gate !== 'blocked') return false
  return equal(discovery, r.discovery)
}
export function inventionBlocked(v: Voyage | undefined, locked: boolean, brief: string) {
  if (!v) return '当前探索器支持双船航行。'
  if (locked) return '双航规则已锁定。'
  if (
    keepMechanic(brief) ||
    /(?:不要|不想|别|禁止|不用|无需|先不|不需要|保留原|不能|不允许|不得|暂不)(?:再|去)?(?:加|新增|增加|创造|设计|生成|改变|变更|修改|更改|重做|改动|换)?.{0,4}(?:机制|技能|玩法|按键|操作|新规则)/.test(
      brief.replace(/\s+/g, ''),
    )
  )
    return '创作要求指定保留原操作。'
  return ''
}
export function finalistBlocks(discovery: Discovery, i: number, d: Design, exclude: string[] = []) {
  const blocked = discovery.plan.finalists[i].fail.slice()
  if (!verifyPair(discovery.plays[i])) blocked.push('未在实机复现新的提前取舍')
  if (exclude.includes(fingerprint(d))) blocked.push('该版已经试过或被保留在主线之外')
  return blocked
}
export function creationIntent(text: string) {
  const t = text.replace(/\s+/g, '')
  if (
    /不要|不想|不用|先不|别|禁止|暂停|停止|不需要|无需|不能|不允许|不得|暂不|不做|不改|只看|仅看|怎么|能否|是否|什么|多少|为何|为什么|可以吗|[吗呢?？]/.test(
      t,
    )
  )
    return false
  return /(?:发明|创造|创作|生成|构思|想出|探索|设计|演化|进化|改造|重构).{0,12}(?:新玩法|新机制|玩法机制|新规则|全新玩法|新联动|双船玩法|玩法创意)|(?:bench(?:mark)?|评测|自主).{0,12}(?:发明|创造|生成|设计|探索).{0,6}(?:玩法|机制|规则)|(?:玩法创造|机制创造)(?:[一二两三四五六1-6]轮|一次|$)|(?:按|用|让|请|根据).{0,5}(?:bench(?:mark)?|评测).{0,12}(?:创造|设计|发明|演化).{0,12}(?:玩法|机制|规则)/i.test(
    t,
  )
}
