import {
  type Axis,
  type Design,
  type Verb,
  type ChangeKey,
  axisList,
  axes,
  twist,
  variant,
  base,
  axisFields,
  difference,
  fingerprint,
  playbooks,
  verbs,
  checkDesign,
} from '../tide/design.ts'
import {
  evaluate,
  scripts,
  routeProof,
  pass,
  decode,
  verifyRecord,
  firstRun,
  measured,
  type Metrics,
  type Feedback,
  type Proof,
} from './evidence.ts'
import { replay } from '../tide/pilot.ts'
import type { Node } from './plan.ts'

export type Alternative = { name: string; why: string; d: Design }
export type Candidate = Alternative & { sample: Metrics; benefit: Axis[]; loss: Axis[]; blocked: string[] }
export type Round = {
  no: number
  from: number
  focus: Axis
  diagnosis: string
  origin: '需求' | '试玩反馈' | '双版盲测' | '自动诊断' | '手动实验'
  agenda: Axis[]
  targets: Node[]
  candidates: Candidate[]
  best: number
  check: [Metrics, Metrics?]
  proof?: Proof
  sessions: number
  broken: number
  accepted?: number
  gate: 'ready' | 'human' | 'blocked' | 'keep'
  reason: string
  tests: number
  vote?: 'original' | 'candidate' | 'equal'
}
import { airChallengers, type AirIntent } from './flightLab.ts'
import { challengers } from './synthesize.ts'
import { type Intent, constraints } from './intent.ts'
import { gain, protect } from './contract.ts'
import { type Aim, aimLabel } from './experience.ts'
export type Study = {
  aim?: Aim
  intent?: Intent
  air?: AirIntent
  rank?: Verb[]
  survey?: Axis
  preference?: Design
  declined?: string[]
  d: Design
  from: number
  no: number
  focus: Axis
  locks: ChangeKey[]
  feedback: Feedback[]
  exclude?: string[]
  trial?: Design
  pin?: Axis
  previous?: Metrics
  reserve?: Verb[]
  stalled?: boolean
}
export const names: Record<Axis, string> = {
  depth: '连技与接力',
  loop: '铸铃与继承',
  level: '两层路线',
  art: '焦点与预警',
  content: '救援与约定',
}
const pairs: Record<Axis, Axis[]> = {
  depth: ['loop', 'level', 'content', 'art'],
  loop: ['depth', 'content', 'level', 'art'],
  content: ['art', 'loop', 'depth', 'level'],
  art: ['content', 'level', 'depth', 'loop'],
  level: ['depth', 'art', 'content', 'loop'],
}
export function targets(
  d: Design,
  b: Design,
  rank = Array.from(new Set([d.main, ...d.side, b.main, ...b.side])),
): Node[] {
  const out: Node[] = []
  for (const { key } of difference(d, b)) {
    if (key === 'sigil' || key === 'wind') out.push('mix', 'map', 'visual', 'sound')
    if (['signal', 'sky'].includes(key)) out.push('visual')
    if (key === 'music' || key === 'signal') out.push('sound')
    if (key === 'story' || key === 'lines') out.push('narrative', 'cast')
    if (key === 'hero') out.push('cast')
    if (key === 'foe') out.push('enemies', ...rank)
    if (key === 'crossing') out.push('mix', 'map', 'narrative', 'visual', 'sound', 'quest', 'enemies')
    if (key === 'terrain' || key === 'difficulty') out.push('map', ...rank)
    if (['main', 'cycle', 'form', 'side'].includes(key)) out.push('mix')
    if (key === 'cycle' || key === 'pact') out.push('quest', 'cast', 'visual')
    for (const k of verbs) if (key === twist[k]) out.push(rank.includes(k) ? k : 'mix')
  }
  return Array.from(new Set(out))
}
export const changed = (a: Design, b: Design) => difference(a, b).map(x => x.key)
export function locked(a: Design, b: Design, locks: ChangeKey[]) {
  return changed(a, b).some(x => locks.includes(x))
}
function tune(d: Design, axis: Axis, locks: ChangeKey[], mild = false): Design {
  const patch: Partial<Design> = {}
  if (axis === 'art') {
    patch.signal = mild && d.signal === 'plain' ? 'ink' : 'stage'
  } else if (axis === 'content') {
    if (!mild || d.story !== 'letter') patch.foe = 'both'
    patch.story = mild && d.story === 'letter' ? 'aid' : 'promise'
  } else if (axis === 'loop') {
    patch.cycle = mild && d.cycle === 'simple' ? 'forge' : 'return'
    if (!mild && d.pact === 'off') patch.pact = d.terrain === 'bank' ? 'clean' : 'light'
  } else if (axis === 'depth') {
    const playable = [d.main, ...d.side]
    patch.form = (mild && d.form === 'basic') || (!d.side.length && d.form !== 'bond') ? 'link' : 'bond'
    if (!mild || d.form !== 'basic') {
      for (const v of playable) {
        const key = twist[v]
        Object.assign(patch, { [key]: variant[key] })
        if (mild && d[key] !== variant[key] && !locks.includes(key)) break
      }
    }
  } else if (axis === 'level') {
    patch.terrain =
      d.terrain === 'isles'
        ? 'isles'
        : d.terrain === 'bank'
          ? 'terrace'
          : d.difficulty === 'gentle'
            ? 'terrace'
            : 'isles'
  }
  for (const key of locks) delete patch[key]
  return { ...d, ...patch }
}
function impact(d: Design, k: Axis) {
  const enabled = [d.main, ...d.side]
  return k === 'depth'
    ? (d.form === 'basic' ? 0 : d.form === 'link' ? 1 : 2) +
        enabled.filter(v => d[twist[v]] === variant[twist[v]]).length / enabled.length
    : k === 'content'
      ? Number(d.story !== 'letter') + Number(d.story === 'promise') + Number(d.foe === 'both')
      : k === 'art'
        ? d.signal === 'stage'
          ? 2
          : d.signal === 'plain'
            ? 0
            : 1
        : k === 'loop'
          ? (d.cycle === 'return' ? 2 : d.cycle === 'simple' ? 0 : 1) + Number(d.pact !== 'off')
          : d.terrain === 'bank'
            ? 0
            : d.terrain === 'terrace'
              ? 1
              : 2
}
export const diagnostic: Record<Axis, string> = {
  depth: '检验连技、关卡变式与终幕换手能否产生不同解法。',
  loop: '比较铸铃、押注与留存，确认继承奖励能带进下一局并再次通关。',
  content: '给同伴一条可错过的救援线，核对两类小怪和不同结局。',
  level: '把额外收益放在高处，让主线通行和额外探索都有代价。',
  art: '为相近底色补双边提示、形状和提前预警，在固定实机镜头中核对轮廓遮挡。',
}
function describeWeakness(m: Metrics | undefined, k: Axis) {
  if (!m) return diagnostic[k]
  if (k === 'art')
    return (
      '在 ' +
      m.eye.film.count +
      ' 张校准镜头中，' +
      m.eye.film.percent +
      '% 预警截面达标，最短提前 ' +
      m.eye.lead +
      ' 帧。'
    )
  if (k === 'level') return '已证实 ' + m.proof.level.length + ' 项路线特征，累计坠落 ' + m.falls + ' 次。'
  if (k === 'content') return '已有 ' + m.endings.length + ' 个结局，' + m.paths + ' 条章节路径。'
  if (k === 'loop')
    return '已有 ' + m.forge + ' 局铸铃，' + m.returned + ' / ' + m.starts + ' 局继承再战通关。'
  return m.frontier
    ? '已验证 ' + m.elite.length + ' 套玩法，' + m.distinct + ' 种实际通关组合。'
    : '现有脚本尚未证明快慢打法之间存在收益取舍。'
}
function opportunity(d: Design, m: Metrics | undefined, k: Axis) {
  if (!m) return -impact(d, k)
  if (k === 'depth' && !m.frontier) return 12
  if (k === 'art' && m.eye.film.percent < 75) return 11
  if (k === 'level' && !m.proof.level.length) return 9
  if (k === 'loop' && !m.starts) return 8
  if (k === 'content' && m.endings.length < 2) return 7
  return -impact(d, k)
}
export function proposals(s: Study) {
  const { d, locks } = s
  const recent = s.feedback.find(r => fingerprint(r.d) === fingerprint(d) && r.axis !== 'like')
  const possible = axisList.filter(
    k =>
      difference(d, tune(d, k, locks)).length ||
      (k === 'depth' && ((d.sigil && !locks.includes('sigil')) || (d.wind && !locks.includes('wind')))),
  )
  const preference = recent && recent.axis !== 'like' ? recent.axis : undefined
  const preferred = s.pin || preference || s.survey || s.focus
  const reserve = s.reserve?.find(v => !d.side.includes(v) && v !== d.main)
  const remix =
    reserve &&
    !locks.includes('side') &&
    (!s.pin || s.pin === 'depth') &&
    (s.stalled ||
      (d.terrain !== 'bank' && possible.length <= 1) ||
      s.pin === 'depth' ||
      preference === 'depth')
  const mail =
    d.crossing === 'fork' &&
    d.side.length > 0 &&
    d.cycle === 'return' &&
    d.story !== 'letter' &&
    !locks.includes('crossing') &&
    (!s.pin || ['depth', 'loop', 'content'].includes(s.pin)) &&
    (possible.length <= 1 || s.stalled || !!s.pin)
  const interest =
    s.pin ||
    (possible.includes(preferred)
      ? preferred
      : mail
        ? 'loop'
        : remix
          ? 'depth'
          : possible
              .slice()
              .sort((a, b) => opportunity(d, s.previous, b) - opportunity(d, s.previous, a))[0]) ||
    s.focus
  const explanation = s.trial
    ? '比较你提交的完整草稿与当前版。'
    : describeWeakness(s.previous, interest) +
      (mail ? ' 当前再战只继承加护，玩家换一条路能否改变首领战与结局？' : '') +
      (remix ? ' 备选的' + playbooks[reserve!].name + '可试接主线。' : '')
  const diagnosis =
    (!s.trial && !s.pin && !preference && s.survey === interest
      ? '回收的两版对照中，当前版在这一项的支持较少。'
      : '') + explanation
  const together =
    s.pin && !possible.includes(interest)
      ? undefined
      : pairs[interest]
          .filter(k => possible.includes(k))
          .sort((a, b) => Number(impact(d, a) > 0) - Number(impact(d, b) > 0))[0]
  const agenda: Axis[] =
    mail && !s.trial
      ? [...new Set<Axis>([interest, 'loop', 'depth', 'content', ...(together ? [together] : [])])]
      : together
        ? [interest, together]
        : [interest]
  const origin: Round['origin'] = s.trial
    ? '手动实验'
    : preference === interest && !s.pin
      ? '试玩反馈'
      : !s.pin && interest === s.survey
        ? '双版盲测'
        : s.pin || interest === s.focus
          ? '需求'
          : '自动诊断'
  const choices: Alternative[] = [{ name: '当前版', why: '同场景对照，不改设计。', d }]
  function add(candidate: Design, name: string, why: string) {
    checkDesign(candidate)
    const key = fingerprint(candidate)
    if (
      choices.length >= 6 ||
      choices.some(x => fingerprint(x.d) === key) ||
      (!s.trial && s.exclude?.includes(key)) ||
      locked(d, candidate, locks)
    )
      return
    choices.push({ name, d: candidate, why })
  }
  if (!s.trial && !s.pin && s.preference && !s.declined?.includes(fingerprint(s.preference))) {
    add(
      s.preference,
      '玩家偏好版',
      '同一对照的乐趣偏好与自愿加玩都越过工作室门槛。复验通路和原有操作，防止用偏好掩盖退步。',
    )
  }
  if (s.trial) {
    if (locked(d, s.trial, locks)) throw new Error('手动候选修改了已锁定的内容。')
    add(s.trial, '我的实验', '只验证本次提交的改动。')
    return { choices, agenda, interest, origin, diagnosis }
  }
  if (d.wind && !locks.includes('wind') && (interest === 'depth' || (!s.pin && s.stalled))) {
    for (const [j, wind] of airChallengers(d.wind, s.air, 426031 + s.no * 8827).entries())
      add(
        { ...d, wind },
        '动作改写 ' + (j + 1),
        '固定风环，只改变蓄能、发力、触发时机或连招中的一项。复验时机宽容度、随机碰巧通过与通关轨迹。',
      )
  }
  if (d.sigil && !locks.includes('sigil') && (interest === 'depth' || (!s.pin && s.stalled))) {
    const branches = challengers(d.sigil, s.intent || constraints(''), 721079 + s.no * 978731)
    for (const [j, sigil] of branches.entries()) {
      add(
        { ...d, sigil },
        '星台改写 ' + (j + 1),
        '保留三段布局和目标，改写触发条件或效果。用独立新布局检查可解性与策略差异。',
      )
    }
  }
  if (mail) {
    add(
      { ...d, crossing: 'letters' },
      '双岸来信 · 跨局选路',
      '上局的渡口选择被带入再战。救下阿璃并换岸后可接信，用另一套玩法迎战首领。保留原来的决定，分别复验接信与留信的后果。',
    )
  }
  if (remix && reserve) {
    const attached = { ...d, side: [...d.side, reserve] }
    add(
      attached,
      '试接' + playbooks[reserve].name,
      '将备选原型排入章节，保留原来的主玩法。复验现有结局、动作、连技和慢反应路线。',
    )
    add(
      tune(attached, 'depth', locks),
      playbooks[reserve].short + '与跨关传承',
      '让原型加入接力链，检验是否出现可复现的操作取舍。',
    )
  }
  const maySplit =
    !locks.includes('crossing') &&
    d.crossing === 'relay' &&
    (!s.pin || ['depth', 'level', 'loop'].includes(s.pin))
  if (remix && reserve && maySplit) {
    const attached = tune({ ...d, crossing: 'fork', side: [...d.side, reserve] }, 'depth', locks)
    add(
      attached,
      '渡口分岔 · 星落港',
      '让玩家在栈道和星港之间选路。采用不同的通关机制，分别换取终幕护幕或高台星砂。核对两路的通关输入、委托结果和终幕回报。',
    )
  } else if (
    maySplit &&
    d.side.length &&
    (s.stalled || possible.length === 0 || (!!s.pin && s.pin === 'level' && d.terrain !== 'bank'))
  ) {
    add({ ...d, crossing: 'fork' }, '双线选路', '由玩家决定两套玩法如何出场，分别验证星落港与回音栈道。')
  }
  if (!s.pin && s.stalled && s.previous && s.previous.damage > 0 && d.side.length >= 2 && s.reserve) {
    const side = [...d.side.slice(1), d.side[0]]
    add({ ...d, side }, '调换教学次序', '调换辅玩法的出场次序。比较受击、关卡覆盖与结局是否得到保留。')
  }
  const first = tune(d, interest, locks)
  const local = tune(d, interest, locks, true)
  if (fingerprint(local) !== fingerprint(first)) add(local, axes[interest] + ' · 局部', diagnostic[interest])
  add(first, names[interest], diagnostic[interest])
  if (together) {
    add(
      tune(first, together, locks),
      axes[interest] + ' × ' + axes[together],
      diagnostic[interest] + diagnostic[together],
    )
    if (!s.pin) add(tune(d, together, locks), names[together], diagnostic[together])
  }
  if (choices.length === 1) {
    // Attempt ablation to catch an over-developed branch. Simpler builds face the same guards.
    for (const k of s.pin ? [interest] : [interest, ...pairs[interest]]) {
      const p: Design = { ...d }
      for (const key of axisFields[k])
        if (
          !locks.includes(key) &&
          ['cycle', 'pact', 'form', 'signal', 'terrain', 'foe', 'path', 'flame', 'load', 'stance'].includes(
            key,
          )
        )
          Object.assign(p, { [key]: base[key] })
      add(p, '简化' + axes[k], '拿掉一层复杂度，检查能否保留有效体验并降低失败率。')
      if (Number(choices.length) >= 3) break
    }
  }
  return { choices, agenda, interest, origin, diagnosis }
}
const benefit = (a: Metrics, b: Metrics) =>
  axisList.filter(k => {
    if (k === 'art')
      return (
        b.eye.film.percent > a.eye.film.percent + 3 ||
        (b.eye.film.percent >= a.eye.film.percent && b.eye.lead > a.eye.lead)
      )
    return (
      measured(b, k) > measured(a, k) ||
      (k === 'depth' && b.elite.length > a.elite.length && b.distinct > a.distinct)
    )
  })
function guard(a: Metrics, b: Metrics) {
  const list: string[] = []
  if (a.timing && b.timing) {
    if (b.timing.hits < a.timing.hits - 3 || b.timing.weak > a.timing.weak)
      list.push('风环对发力时机变得过于苛刻')
    if (b.timing.noise > a.timing.noise + 3) list.push('风环被随机操作穿过的次数增加')
    if (b.timing.link < a.timing.link - 1) list.push('连招在更多航线中失去作用')
  }
  if (a.stress && b.stress) {
    const x = a.stress,
      y = b.stress
    if (y.solvable < x.solvable - 2 || y.limited > x.limited + 2) list.push('独立星台布局的通路复验变差')
    if (y.low > x.low + 2 || y.blind > x.blind + 2) list.push('过多新布局被单键或随机操作解开')
    if (y.deep < x.deep - 2) list.push('需要两项星术的最短解减少')
  }
  if (b.careful < b.seeds.length || b.passes < 72) list.push('缺少稳定通路')
  if (b.novice < a.novice - 1) list.push('慢反应路线退步')
  if (b.spam) list.push('单键可通关')
  if (b.passes < a.passes - 7) list.push('通关率下降超过 7 个百分点')
  if (b.falls > a.falls + b.seeds.length * 2) list.push('坠落次数增加')
  if (b.damage > a.damage + b.played * 1.15) list.push('平均受击增加超过 1.15 次')
  if (a.returned && b.returned < a.returned - Math.ceil(b.seeds.length * 0.5)) list.push('继承后的通关变少')
  if (a.delivered && !b.delivered) list.push('再战的来信无法送达')
  if (a.fulfilled && !b.fulfilled) list.push('已验证的委托无法完成')
  else if (a.signed >= a.seeds.length && b.signed && a.fulfilled / a.signed - b.fulfilled / b.signed > 0.25)
    list.push('委托完成率下降超过 25 个百分点')
  if (
    a.endings.length > b.endings.length ||
    a.endings.some(k => !b.endings.includes(k) && !(k === '第一封回信' && b.endings.includes('独行过海')))
  )
    list.push('丢失了已有结局')
  if (a.elite.some(k => !b.elite.includes(k))) list.push('已通关的玩法不再出现')
  if (b.eye.film.percent < a.eye.film.percent - 5) list.push('实机镜头中预警达标率下降超过 5 个百分点')
  if (b.eye.percent < a.eye.percent - 3) list.push('轮廓与背景更难区分')
  for (const k of ['depth', 'level', 'loop'] as Axis[])
    if (measured(b, k) < measured(a, k)) list.push(axes[k] + '证据减少')
  return list
}
function improvement(a: Metrics, b: Metrics) {
  const gain = benefit(a, b)
  return (
    gain.length > 0 ||
    b.passes >= a.passes + 5 ||
    b.novice > a.novice ||
    b.damage < a.damage - b.played * 0.35
  )
}
function rate(d: Design, p: Alternative, baseMetric: Metrics, m: Metrics, endorsed = false): Candidate {
  const fail = guard(baseMetric, m)
  if (d !== p.d && !endorsed && !improvement(baseMetric, m)) fail.push('未验证出新增收益')
  return { ...p, sample: m, benefit: benefit(baseMetric, m), loss: benefit(m, baseMetric), blocked: fail }
}
function pick(c: Candidate[], k: Axis) {
  const winning = c.slice(1).filter(x => !x.blocked.length)
  winning.sort((a, b) => {
    const delta = Number(b.benefit.includes(k)) - Number(a.benefit.includes(k))
    if (delta) return delta
    const n = b.benefit.length - a.benefit.length
    if (n) return n
    const value = measured(b.sample, k) - measured(a.sample, k)
    if (value) return value
    const pass = b.sample.passes - a.sample.passes
    if (pass) return pass
    return a.sample.damage - b.sample.damage || b.sample.wins - a.sample.wins
  })
  return winning.length ? c.indexOf(winning[0]) : 0
}
export function compareInputs(d: Design, candidate: Design, feedback: Feedback[]) {
  let sessions = 0,
    broken = 0
  for (const obs of feedback) {
    if (!obs.won || !firstRun(obs.entry) || !verifyRecord(obs)) continue
    const keys = decode(obs.keys)
    // Retain an older clear as long as it still works in the baseline, even across cosmetic edits.
    if (fingerprint(obs.d) !== fingerprint(d) && !pass(replay(d, obs.seed, keys, obs.entry))) continue
    sessions++
    if (!pass(replay(candidate, obs.seed, keys, obs.entry))) broken++
  }
  return { sessions, broken }
}
export type Reporter = (stage: string, runs: number, candidate?: Design) => Promise<void>
export async function study(s: Study, report: Reporter = async () => {}): Promise<Round> {
  const { choices, agenda, interest: focus, origin, diagnosis } = proposals(s)
  const { d, no, from } = s
  // A supported pair is eligible when machine results are neutral. It still faces every regression check.
  const endorsed = (x: Design) => !!s.preference && !s.pin && fingerprint(x) === fingerprint(s.preference)
  let tests = 0
  const candidates: Candidate[] = []
  for (const a of choices) {
    await report('同组初筛 · ' + a.name, tests, a.d)
    const m = evaluate(a.d, no)
    tests += scripts(m)
    const directed = !s.pin && gain(d, a.d, s.aim)
    const value = rate(d, a, candidates[0]?.sample || m, m, endorsed(a.d) || !!directed)
    if (directed) value.why += ' ' + directed + '。'
    if (a.d !== d) value.blocked.push(...protect(d, a.d, s.aim))
    if (a.d !== d && s.declined?.includes(fingerprint(a.d)))
      value.blocked.push('同组盲测的乐趣与加玩均支持原版')
    if (s.pin && a.d !== d && !value.benefit.includes(s.pin)) value.blocked.push('本次指定的目标没有改善')
    candidates.push(value)
  }
  const nominated = candidates.findIndex((v, i) => i > 0 && endorsed(v.d) && !v.blocked.length)
  const best = nominated > 0 ? nominated : pick(candidates, focus)
  const c = candidates[best]
  await report('留出复验 · 当前版', tests, d)
  const before = evaluate(d, no, true)
  tests += scripts(before)
  const r: Round = {
    no,
    focus,
    from,
    agenda,
    origin: nominated > 0 ? '双版盲测' : origin,
    diagnosis:
      (nominated > 0 ? '当前主线与该候选的双向盲测支持候选。继续验证新场景、旧通路与操作记录。' : diagnosis) +
      (s.aim?.length ? ' 复查体验目标「' + aimLabel(s.aim) + '」。' : ''),
    candidates,
    best,
    check: [before],
    sessions: 0,
    broken: 0,
    gate: 'keep',
    tests,
    targets: targets(d, c.d, s.rank),
    reason:
      candidates.length === 1
        ? '已用尽当前可选改动。可更换目标、检查锁定项或提交自己的实验。'
        : `没有候选通过初筛。${[...new Set(candidates.slice(1).flatMap(x => x.blocked))].slice(0, 3).join('，')}。保留当前版。`,
  }
  if (!best) return r
  await report('留出复验 · ' + c.name, tests, c.d)
  const after = evaluate(c.d, no, true)
  r.tests += scripts(after)
  r.check.push(after)
  await report('重跑白模与操作记录', r.tests, c.d)
  const proof = routeProof(c.d)
  r.proof = proof
  r.tests += proof.runs
  const fail = [...guard(before, after), ...proof.problems]
  const progress = !s.pin && gain(d, c.d, s.aim)
  if (!progress && !endorsed(c.d) && !improvement(before, after)) fail.push('新场景中没有复现收益')
  if (!progress && !endorsed(c.d) && c.benefit.includes(focus) && !benefit(before, after).includes(focus))
    fail.push('优先目标未在留出组复现')
  Object.assign(r, compareInputs(d, c.d, s.feedback))
  const plus =
    benefit(before, after)
      .map(k => axes[k])
      .join('、') || '路线稳定性'
  if (fail.length) {
    r.gate = 'blocked'
    r.reason = fail.join('。') + '。不合入。'
  } else if (r.broken) {
    r.gate = 'human'
    r.reason = r.broken + ' 条原通关输入未能在候选通关，需由你重新试玩后决定。'
  } else {
    r.gate = 'ready'
    r.reason = endorsed(c.d)
      ? '本轮玩家偏好支持候选。独立场景通过回归检查，原通关输入可复现。'
      : progress
        ? progress + '。整局通路通过复验。'
        : plus + '通过独立场景复验。'
  }
  return r
}
export function headline(d: Design) {
  return [d.main, ...d.side].map(v => playbooks[v].short).join(' + ')
}

export function tradeoffs(a: Metrics, b: Metrics) {
  const costs: string[] = []
  if (b.clears < a.clears) costs.push('通关少 ' + (a.clears - b.clears) + ' 局')
  if (b.novice < a.novice) costs.push('慢反应通关少 ' + (a.novice - b.novice) + ' 局')
  if (b.returned < a.returned) costs.push('继承再战通关少 ' + (a.returned - b.returned) + ' 局')
  if (b.damage > a.damage) costs.push('受击总数多 ' + (b.damage - a.damage) + ' 次')
  if (b.distinct < a.distinct) costs.push('成功打法组合少 ' + (a.distinct - b.distinct) + ' 种')
  if (b.median - a.median > 120)
    costs.push('通关中位时长增加 ' + ((b.median - a.median) / 60).toFixed(1) + ' 秒')
  if (b.eye.film.percent < a.eye.film.percent)
    costs.push('预警轮廓达标率低 ' + (a.eye.film.percent - b.eye.film.percent) + ' 个百分点')
  if (b.eye.percent < a.eye.percent) costs.push('背景分离低 ' + (a.eye.percent - b.eye.percent) + ' 个百分点')
  if (b.delivered < a.delivered) costs.push('跨局送信少 ' + (a.delivered - b.delivered) + ' 局')
  if (b.fulfilled < a.fulfilled) costs.push('完成委托少 ' + (a.fulfilled - b.fulfilled) + ' 局')
  return costs
}
export const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  const item = (o: object, k: string) => (o as Record<string, unknown>)[k]
  const keys = [...Object.keys(a), ...Object.keys(b)]
  return [...new Set(keys)].every(k => same(item(a, k), item(b, k)))
}
// A portable project may contain old or edited summaries. Revalidate before a manual adoption.
export function confirmDecision(r: Round, feedback: Feedback[], preferred: string[] = [], aim?: Aim) {
  const next = r.candidates[r.best],
    base = r.candidates[0]
  if (!next || !r.best || !r.check[1]) return false
  if (protect(base.d, next.d, aim).length) return false
  const isValid = [false, true].every(hold => {
    const a = evaluate(base.d, r.no, hold),
      b = evaluate(next.d, r.no, hold)
    return (
      same(a, hold ? r.check[0] : base.sample) &&
      same(b, hold ? r.check[1] : next.sample) &&
      guard(a, b).length === 0 &&
      (improvement(a, b) || !!gain(base.d, next.d, aim) || preferred.includes(fingerprint(next.d)))
    )
  })
  if (!isValid || !same(r.proof, routeProof(next.d))) return false
  const check = compareInputs(base.d, next.d, feedback)
  return !check.broken || r.gate === 'human'
}
// Re-evaluate the stored candidate rules in the current engine. No external model and no writes.
export async function recheck(r: Round, step: () => Promise<void> = async () => {}) {
  let tests = 0
  for (const c of r.candidates) {
    await step()
    const m = evaluate(c.d, r.no)
    if (!same(m, c.sample)) throw Error(c.name + '的初筛记录与当前规则不一致。')
    tests += scripts(m)
  }
  for (const [k, ref] of r.check.entries()) {
    await step()
    const m = evaluate(r.candidates[k ? r.best : 0].d, r.no, true)
    if (!same(m, ref)) throw Error('留出复验结果与当前规则不一致。')
    tests += scripts(m)
  }
  if (r.best) {
    await step()
    const proof = routeProof(r.candidates[r.best].d)
    if (!same(proof, r.proof)) throw Error('白模通路与当前规则不一致。')
    tests += proof.runs
  }
  if (tests !== r.tests) throw Error('复算次数与记录不符。')
  return tests
}
