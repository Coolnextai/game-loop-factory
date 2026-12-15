import {
  type Discovery,
  invent,
  auditRule,
  validDiscovery,
  missingDiscovery,
  finalistBlocks,
  inventionBlocked,
} from './bench/inventionProof.ts'
import { type Pressure, pressureText } from './bench/pressure.ts'
import { goalText, generationsOf } from './bench/invention.ts'
import { addedFriction, benefit, guard, improvement, recurringFriction } from './bench/policy.ts'
export { benefit, recurringFriction, tradeoffs } from './bench/policy.ts'
import { gateRecord, lostCases, repeatLosses, type GateRecord, type Inputs } from './bench/gate.ts'
import { changedCases, caseNames, newAxes, protects } from './bench/mechanisms.ts'
import { contrast, cueDelta, type Sight } from './bench/sight.ts'
import { customVisual, type FileAsset } from '../tide/media.ts'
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
import { scriptFor, excludesEpisode } from '../tide/episode.ts'
import { briefVoyage, voyageOptions, currents, voyageText } from '../tide/voyage.ts'
import { withVoyage } from '../tide/design.ts'
import { replay } from '../tide/pilot.ts'
import type { Node } from './plan.ts'

export type Alternative = { name: string; why: string; d: Design }
export type Candidate = Alternative & { sample: Metrics; benefit: Axis[]; loss: Axis[]; blocked: string[] }
export type Round = {
  discovery?: Discovery
  bench?: GateRecord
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
  invent?: true
  retryOf?: number
  pressure?: Pressure
  bench?: Inputs
  studio?: {
    brief: string
    original: Design
    next?: Axis
    removedEpisode?: boolean
    removedVoyage?: boolean
    tried?: Axis[]
  }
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
    if (key === 'sigil' || key === 'wind' || key === 'voyage') out.push('mix', 'map', 'visual', 'sound')
    if (['signal', 'sky'].includes(key)) out.push('visual')
    if (key === 'music' || key === 'signal') out.push('sound')
    // Static files are consumed by the renderer, after the level proof.
    if (key === 'materials') out.push('build')
    if (key === 'episode') out.push('narrative', 'cast', 'quest', 'map', 'sound')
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
  if (k === 'art' && m.eye.referenceOnly)
    return '当前使用生成素材。请在实机验收中复检预警，固定镜头不参与自动选版。'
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
function requireInventable(s: Study) {
  const denied = inventionBlocked(s.d.voyage, s.locks.includes('voyage'), s.studio?.brief || '')
  if (denied || !s.bench?.core || s.trial || (s.pin && s.pin !== 'depth'))
    throw Error(denied || '需要在质量 Bench 独立发起玩法创造。')
}
export function proposals(s: Study) {
  const { d, locks } = s
  if (s.invent) {
    requireInventable(s)
    return invent(d, s.no, undefined, s.retryOf, s.pressure)
  }
  const recent = s.feedback.find(r => fingerprint(r.d) === fingerprint(d) && r.axis !== 'like')
  const possible = axisList
    .filter(k => k !== 'art' || !customVisual(d.materials) || !!contrast(s.bench?.sight, d))
    .filter(
      k =>
        (s.studio &&
          !s.studio.removedEpisode &&
          k === 'content' &&
          !d.episode?.sequel &&
          !locks.includes('episode')) ||
        difference(d, tune(d, k, locks)).length ||
        (s.studio &&
          k === 'loop' &&
          d.side.length > 0 &&
          d.crossing !== 'letters' &&
          !locks.includes('crossing')) ||
        (s.studio && k === 'depth' && d.voyage && !locks.includes('voyage')) ||
        (k === 'depth' && ((d.sigil && !locks.includes('sigil')) || (d.wind && !locks.includes('wind')))),
    )
  const preference = recent && recent.axis !== 'like' ? recent.axis : undefined
  const available = s.studio?.next && possible.includes(s.studio.next) ? s.studio.next : undefined
  const fallback = s.studio && possible.find(k => !s.studio?.tried?.includes(k))
  const preferred = s.pin || preference || s.survey || available || fallback || s.focus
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
    : interest === 'art' && contrast(s.bench?.sight, d)
      ? '初筛预警轮廓达标率 ' + contrast(s.bench?.sight, d)!.percent + '%。对照三种样式，再用另一条回放复验。'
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
    if (s.studio && !s.trial) {
      // Explicit exclusions apply to every candidate, including combined upgrades.
      const scope = s.studio.brief.replace(/\s+/g, '')
      const differs = (...keys: ChangeKey[]) =>
        keys.some(k => JSON.stringify(d[k]) !== JSON.stringify(candidate[k]))
      if ((s.studio.removedEpisode && candidate.episode) || (s.studio.removedVoyage && candidate.voyage))
        return
      if (excludesEpisode(scope) && differs('episode', 'lines', 'story')) return
      if (
        /(?:不要|不用|禁止|去掉|不加|不需要|不想要|别加)(?:多周目|再战|继承|成长|养成|工坊)/.test(scope) &&
        differs('cycle', 'pact')
      )
        return
      if (/(?:不要|不加|不用|不需要)(?:小怪|战斗|额外敌人)/.test(scope) && differs('foe')) return
      if (/(?:不要|不加|不用|不需要)多结局/.test(scope) && candidate.story === 'promise' && differs('story'))
        return
      if (
        /(?:不要|不加|不用|不需要)(?:断桥|浮岛)/.test(scope) &&
        candidate.terrain === 'isles' &&
        differs('terrain')
      )
        return
    }
    if (
      choices.length >= 6 ||
      choices.some(x => fingerprint(x.d) === key) ||
      (!s.trial && s.exclude?.includes(key)) ||
      locked(d, candidate, locks)
    )
      return
    choices.push({ name, d: candidate, why })
  }
  if (!s.trial && interest === 'art' && contrast(s.bench?.sight, d)) {
    for (const signal of ['plain', 'ink', 'stage'] as const)
      add(
        { ...d, signal },
        { plain: '本色光效', ink: '描边与拍点', stage: '聚光与预演' }[signal],
        '仅改变预警样式，在原素材上测量同帧轮廓。',
      )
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
  if (s.studio) {
    const { brief, original } = s.studio
    const forbidden = excludesEpisode(brief)
    if (interest === 'content' && !forbidden && !d.episode?.sequel && !locks.includes('episode')) {
      const generated = scriptFor(d, brief)
      // Preserve authored lines and a prior chapter when extending it.
      const editable = !locks.includes('lines') && !d.episode && same(d.lines, original.lines)
      const baseStory = { ...d, ...(editable ? { lines: generated.lines } : {}) }
      const episode = d.episode || generated.episode
      const meet = { ...baseStory, episode }
      const follow = { ...meet, episode: { ...episode, sequel: true } }
      add(
        meet,
        episode.title + ' · 初遇',
        '新 NPC 在第一段结束时求助。检查借出信物换护幕和保留信物换星砂两条路线。',
      )
      add(
        follow,
        episode.title + ' · 重逢',
        '在云上渡口回应第一次选择，补给或带路将改变下一段资源。复验两种开局和两次后续选择。',
      )
      if (
        !locks.includes('story') &&
        !locks.includes('foe') &&
        !/(?:不要|去掉|不用|只要)(?:战斗|小怪|多结局|救援)/.test(brief)
      ) {
        add(
          { ...follow, story: 'promise', foe: 'both' },
          episode.title + ' · 群像',
          '将支线、敌人交替与多结局一起重建，复验已有路线和结局。',
        )
      }
    }
    if (interest === 'depth' && d.voyage && !locks.includes('voyage')) {
      for (const v of voyageOptions(d.voyage)) {
        add(
          withVoyage(d, v),
          currents[v.motion],
          voyageText(v) + '。重新生成三段航图，比较两类收益能否保留。',
        )
      }
    }
    if (
      interest === 'depth' &&
      !d.sigil &&
      !d.wind &&
      !d.voyage &&
      !locks.includes('voyage') &&
      !/(只用|仅用|只要|不要|不用|不加|去掉|移除)/.test(brief)
    ) {
      add(
        withVoyage(d, briefVoyage(brief)),
        '双船协作 · 跨关收益',
        '用一组按键同时操纵两艘船。验证不同航线能否分别带着星砂与护幕进入下一关。',
      )
    }
    if (
      (interest === 'loop' || interest === 'depth') &&
      d.side.length &&
      !/(?:只用|仅用|不要|不需要|不加|去掉|不用)(?:回程|多周目|继承|分支|支线|成长|救援|再战|新玩法)/.test(
        brief,
      )
    ) {
      const fork = {
        ...d,
        form: 'bond' as const,
        crossing: d.crossing === 'relay' ? ('fork' as const) : d.crossing,
        cycle: 'return' as const,
      }
      // Isolate the decision from cross-skill inheritance. Keep the same difficulty
      // and chapters, then let paired tests decide if the extra coupling is justified.
      if (s.bench?.core && d.story !== 'letter' && d.crossing !== 'letters' && d.form !== 'bond') {
        add(
          {
            ...fork,
            crossing: 'letters',
            form: d.form === 'basic' && !locks.includes('form') ? 'link' : d.form,
          },
          '双岸来信 · 独立选路',
          '渡口换路，下一局接信可以换掉终幕玩法。单独验证选路与送信，保留原有操作，不叠加跨招式传承。',
        )
      }
      add(
        fork,
        '双岸接力 · 继承再战',
        '在渡口分开两条玩法线，终幕反向接力。把首轮决策与继承后再战放在同一组脚本中检验。',
      )
      if (d.story !== 'letter')
        add(
          { ...fork, crossing: 'letters' },
          '换岸送信 · 改写终幕',
          '第一局留下岸线记录。下一局换岸救援，接信可替换首领战机制，留信保留原技能。',
        )
    }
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
function rate(d: Design, p: Alternative, baseMetric: Metrics, m: Metrics, endorsed = false): Candidate {
  const fail = guard(baseMetric, m)
  if (d !== p.d && !endorsed && !improvement(baseMetric, m)) fail.push('未验证出新增收益')
  return { ...p, sample: m, benefit: benefit(baseMetric, m), loss: benefit(m, baseMetric), blocked: fail }
}
function pick(c: Candidate[], k: Axis, studio = false, sight?: Sight, core = false) {
  const proven = (x: Candidate) => changedCases(c[0].d, x.d, x.sample.seeds[0]).gained
  const winning = c.slice(1).filter(x => !x.blocked.length)
  winning.sort((a, b) => {
    const delta = Number(b.benefit.includes(k)) - Number(a.benefit.includes(k))
    if (delta) return delta
    if (k === 'art' && sight) {
      const contrastDelta = (contrast(sight, b.d)?.percent ?? -1) - (contrast(sight, a.d)?.percent ?? -1)
      if (contrastDelta) return contrastDelta
    }
    if (studio && k === 'content') {
      // Prefer a verified callback to the player's prior decision over an
      // unrelated mechanical benefit that happens to unlock another ending.
      const callback = (x: Candidate) => Number(x.sample.proof.content.some(s => s.startsWith('重逢对白')))
      const choice = callback(b) - callback(a) || measured(b.sample, k) - measured(a.sample, k)
      if (choice) return choice
    }
    if (studio) {
      // When both edits cover the same focus, prefer successful runs and real choices.
      // Extra checkboxes must not win by lengthening a route or adding hazards.
      const playable = b.sample.novice - a.sample.novice || b.sample.clears - a.sample.clears
      if (playable) return playable
      if (core) {
        const aNew = proven(a),
          bNew = proven(b)
        const intent = Number(newAxes(bNew).includes(k)) - Number(newAxes(aNew).includes(k))
        if (intent) return intent
        const effects = bNew.length - aNew.length
        if (effects) return effects
        // For two equally effective versions prefer fewer disruptions. Don't
        // reward a reduction in deliberately requested high difficulty.
        if (c[0].d.difficulty !== 'sharp') {
          const extra = (m: Metrics) => Math.max(0, m.damage - c[0].sample.damage)
          const interruptions = extra(a.sample) - extra(b.sample)
          if (interruptions) return interruptions
        }
      }
      const variety = (m: Metrics) => m.paths + m.endings.length
      const paths = variety(b.sample) - variety(a.sample)
      if (paths) return paths
      if (c[0].d.difficulty !== 'sharp') {
        const cost = (m: Metrics) => Math.max(0, m.damage - c[0].sample.damage)
        const pressure = cost(a.sample) - cost(b.sample)
        if (pressure) return pressure
      }
    }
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
  if (s.invent) {
    requireInventable(s)
    await report('质量 Bench · 定位无法改变奖励的中途局面', 0, s.d)
    if (s.pressure) await report('复现试玩反馈 · ' + pressureText(s.pressure) + '能否换一种奖励', 0, s.d)
    const work = generationsOf(s.d.voyage!, s.no, undefined, s.retryOf, s.pressure)
    let i = 0
    for (const cycle of work) {
      const design = { ...s.d, voyage: { ...s.d.voyage!, weave: cycle.champion } }
      await report(
        '第 ' + ++i + ' 代 · ' + goalText[cycle.goal] + ' · ' + cycle.counts.forks + ' 处提前取舍',
        0,
        design,
      )
    }
    await report('按同一组输入回放新增取舍', 0, s.d)
  }
  return assessPool(s, proposals(s), report)
}

// Keep candidate creation separate from review so that an offline audit can
// compare two policies on exactly the same designs, in the same order.
export async function assessPool(
  s: Study,
  pool: ReturnType<typeof proposals>,
  report: Reporter = async () => {},
): Promise<Round> {
  const { choices, agenda, interest: focus, origin, diagnosis } = pool
  const discovery = 'discovery' in pool ? pool.discovery : undefined
  if (!choices.length || choices[0].d !== s.d) throw Error('候选对照缺少当前版。')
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
    const measuredSignal = cueDelta(s.bench?.sight, d, a.d)
    const effect = s.bench?.core && a.d !== d ? changedCases(d, a.d, m.seeds[0]) : undefined
    const value = rate(
      d,
      a,
      candidates[0]?.sample || m,
      m,
      !!discovery || endorsed(a.d) || !!directed || !!effect?.gained.length || measuredSignal?.improved,
    )
    if (discovery && a.d !== d) {
      const reasons = finalistBlocks(discovery, candidates.length - 1, a.d, s.exclude)
      value.blocked.push(...reasons)
      if (!reasons.length && !value.benefit.includes('depth')) value.benefit.push('depth')
    }
    if (effect) {
      value.blocked.push(...protects(effect.lost))
      if (lostCases(d, a.d, m).length) value.blocked.push('初筛已有通关案例失效')
      if (
        !s.trial &&
        !s.pin &&
        !endorsed(a.d) &&
        d.difficulty !== 'sharp' &&
        !effect.gained.length &&
        !value.benefit.includes(focus) &&
        addedFriction(candidates[0].sample, m)
      )
        value.blocked.push('偏离本轮目标，受击更多且通关更慢')
      if (effect.gained.length) {
        value.why = (value.why + ' 初筛验证了' + caseNames(effect.gained) + '。').slice(0, 555)
        for (const axis of newAxes(effect.gained)) if (!value.benefit.includes(axis)) value.benefit.push(axis)
      }
    }
    if (measuredSignal) {
      if (measuredSignal.improved && !value.benefit.includes('art')) value.benefit.push('art')
      if (!measuredSignal.improved) value.blocked.push('预警轮廓未改善超过 3 个百分点')
      value.why += ' 同帧初筛 ' + measuredSignal.before + '% → ' + measuredSignal.after + '%。'
    }
    if (directed) value.why += ' ' + directed + '。'
    if (s.studio && !s.trial && d.voyage && a.d !== d) {
      // Keep a specific brief or manual choice on the mainline, but still show the alternatives.
      const original = s.studio.original.voyage
      const selected = !same(original, d.voyage) || !same(original, briefVoyage(s.studio.brief))
      if (
        !a.d.voyage ||
        (a.d.voyage.motion !== d.voyage.motion &&
          (selected ||
            /镜海|反向|镜像|昨日|记忆|重复|延时|延迟|慢一|上一步|时空|接力|交替操|轮流/.test(s.studio.brief)))
      )
        value.blocked.push('保留指定的双船操舵方式')
      if (
        a.d.voyage?.special !== d.voyage.special &&
        (selected || /转向|偏航|翻转|交换|换位/.test(s.studio.brief))
      )
        value.blocked.push('保留指定的变轨技能')
    }
    if (
      a.d !== d &&
      !measuredSignal &&
      (customVisual(a.d.materials) || customVisual(d.materials)) &&
      (focus === 'art' || changed(a.d, d).some(k => k === 'materials' || k === 'signal'))
    )
      value.blocked.push('生成素材需要在实机验收中复检轮廓和预警')
    if (
      a.d !== d &&
      s.bench?.prior?.length &&
      !value.blocked.length &&
      repeatLosses(d, a.d, s.bench.prior).length
    )
      value.blocked.push('再次丢失历史通关案例')
    if (a.d !== d) value.blocked.push(...protect(d, a.d, s.aim))
    if (a.d !== d && s.declined?.includes(fingerprint(a.d)))
      value.blocked.push('同组盲测的乐趣与加玩均支持原版')
    if (
      s.studio &&
      a.d !== d &&
      !s.pin &&
      s.studio.next === 'content' &&
      focus === 'content' &&
      !value.benefit.includes('content')
    )
      value.blocked.push('没有增加可触发的剧情与同伴事件')
    if (s.pin && a.d !== d && !value.benefit.includes(s.pin)) value.blocked.push('本次指定的目标没有改善')
    candidates.push(value)
  }
  const nominated = candidates.findIndex((v, i) => i > 0 && endorsed(v.d) && !v.blocked.length)
  const best = discovery
    ? Math.max(
        0,
        candidates.findIndex((x, i) => i > 0 && !x.blocked.length),
      )
    : nominated > 0
      ? nominated
      : pick(candidates, focus, !!s.studio, s.bench?.sight, s.bench?.core)
  const c = candidates[best]
  await report('留出复验 · 当前版', tests, d)
  const before = evaluate(d, no, true)
  tests += scripts(before)
  const r: Round = {
    ...(discovery ? { discovery } : {}),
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
  const baseline = { d, sample: candidates[0].sample, hold: before }
  if (!best) {
    if (s.bench) r.bench = gateRecord(s.bench, baseline)
    return r
  }
  await report('留出复验 · ' + c.name, tests, c.d)
  const after = evaluate(c.d, no, true)
  r.tests += scripts(after)
  r.check.push(after)
  await report('重跑白模与操作记录', r.tests, c.d)
  const proof = routeProof(c.d)
  r.proof = proof
  r.tests += proof.runs
  const fail = [...guard(before, after), ...proof.problems]
  if (discovery) {
    await report('新海图复验 · 核对实机取舍、走偏补救与盲按概率', r.tests, c.d)
    discovery.audit = auditRule(d, c.d, no, discovery.plan.version)
    fail.push(...discovery.audit.veto)
  }
  if (s.bench) {
    await report('质量 Bench · 核对反馈、回放与复做', r.tests, c.d)
    r.bench = gateRecord(
      s.bench,
      baseline,
      { d: c.d, sample: c.sample, hold: after },
      endorsed(c.d) ? 'candidate' : 'unresolved',
    )
    fail.push(...r.bench.veto)
  } else {
    const friction = s.studio && !s.trial && recurringFriction(candidates[0].sample, c.sample, before, after)
    if (friction) fail.push(friction)
  }
  const visual = cueDelta(s.bench?.sight, d, c.d, true)
  const progress = !s.pin && gain(d, c.d, s.aim)
  const added = r.bench?.core?.gained ?? []
  const gains = [...new Set([...benefit(before, after), ...newAxes(added)])]
  if (discovery?.audit && !discovery.audit.veto.length && !gains.includes('depth')) gains.push('depth')
  if (
    !discovery &&
    !visual?.improved &&
    !progress &&
    !endorsed(c.d) &&
    !added.length &&
    !improvement(before, after)
  )
    fail.push('新场景中没有复现收益')
  if (
    !(focus === 'art' && visual?.improved) &&
    !progress &&
    !endorsed(c.d) &&
    c.benefit.includes(focus) &&
    !gains.includes(focus)
  )
    fail.push('优先目标未在留出组复现')
  Object.assign(r, compareInputs(d, c.d, s.feedback))
  const plus = gains.map(k => axes[k]).join('、') || '路线稳定性'
  if (fail.length) {
    r.gate = 'blocked'
    r.reason = [...new Set(fail)].join('。').slice(0, 545) + '。不合入。'
  } else if (r.broken) {
    r.gate = 'human'
    r.reason = r.broken + ' 条原通关输入未能在候选通关，需由你重新试玩后决定。'
  } else {
    r.gate = 'ready'
    r.reason = discovery?.audit
      ? c.name +
        '在 ' +
        discovery.audit.after.boards +
        ' 张新图上把提前取舍从 ' +
        discovery.audit.before.forks +
        ' 处提高到 ' +
        discovery.audit.after.forks +
        ' 处。真人乐趣待盲测。'
      : visual?.improved
        ? '预警轮廓在独立回放中从 ' + visual.before + '% 提升到 ' + visual.after + '%。真人反应仍待验证。'
        : endorsed(c.d)
          ? '本轮玩家偏好支持候选。独立场景通过回归检查，原通关输入可复现。'
          : progress
            ? progress + '。整局通路通过复验。'
            : added.length
              ? '初筛和复验都验证了' + caseNames(added) + '。'
              : plus + '通过独立场景复验。'
  }
  return r
}
export function headline(d: Design) {
  return [d.main, ...d.side].map(v => playbooks[v].short).join(' + ')
}

export const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  const item = (o: object, k: string) => (o as Record<string, unknown>)[k]
  const keys = [...Object.keys(a), ...Object.keys(b)]
  return [...new Set(keys)].every(k => same(item(a, k), item(b, k)))
}
// A portable project may contain old or edited summaries. Revalidate before a manual adoption.
export function confirmDecision(
  r: Round,
  feedback: Feedback[],
  preferred: string[] = [],
  aim?: Aim,
  media?: FileAsset[],
  staged = false,
) {
  const next = r.candidates[r.best],
    base = r.candidates[0]
  if (!next || !r.best || !r.check[1]) return false
  if (protect(base.d, next.d, aim).length) return false
  if (missingDiscovery(r)) return false
  if (r.discovery && (!r.bench?.core || !validDiscovery(r, same) || r.discovery.audit?.veto.length))
    return false
  // Older project files may have no receipt. Re-test protected choices before
  // a new manual adoption, without rewriting the historic verdict.
  if (
    staged &&
    !r.bench?.core &&
    [base.sample, r.check[0]].some(m => changedCases(base.d, next.d, m.seeds[0]).lost.length)
  )
    return false
  if (staged && lostCases(base.d, next.d, next.sample).length) return false
  if (staged || r.bench) {
    const check = roundGate(r, media)
    if (check.veto.length || (r.bench && !same(check, r.bench))) return false
  }
  if (customVisual(base.d.materials) && next.d.signal !== base.d.signal && !r.bench?.sight) return false
  const isValid = [false, true].every(hold => {
    const a = evaluate(base.d, r.no, hold),
      b = evaluate(next.d, r.no, hold)
    return (
      same(a, hold ? r.check[0] : base.sample) &&
      same(b, hold ? r.check[1] : next.sample) &&
      guard(a, b).length === 0 &&
      (improvement(a, b) ||
        !!r.discovery?.audit ||
        !!r.bench?.core?.gained.length ||
        !!cueDelta(r.bench?.sight, base.d, next.d, hold)?.improved ||
        !!gain(base.d, next.d, aim) ||
        preferred.includes(fingerprint(next.d)))
    )
  })
  if (!isValid || !r.proof?.ok || !same(r.proof, routeProof(next.d))) return false
  const check = compareInputs(base.d, next.d, feedback)
  return !check.broken || r.gate === 'human'
}
// Re-evaluate the stored candidate rules in the current engine. No external model and no writes.
function roundGate(r: Round, media?: FileAsset[]) {
  const a = r.candidates[0],
    b = r.candidates[r.best]
  return gateRecord(
    { core: !!r.bench?.core, media, sight: r.bench?.sight, prior: r.bench?.prior },
    { d: a.d, sample: a.sample, hold: r.check[0] },
    r.best && r.check[1] ? { d: b.d, sample: b.sample, hold: r.check[1] } : undefined,
    r.bench?.preference,
  )
}
export async function recheck(r: Round, step: () => Promise<void> = async () => {}, media?: FileAsset[]) {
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
  if (missingDiscovery(r) || (r.discovery && !validDiscovery(r, same)))
    throw Error('玩法创造的规则、按键或复验记录不一致。')
  if (r.bench && !same(roundGate(r, media), r.bench))
    throw Error('Bench 的回放、声音或复做记录与当前版本不一致。')
  if (tests !== r.tests) throw Error('复算次数与记录不符。')
  return tests
}
