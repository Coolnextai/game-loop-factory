import { axes, fingerprint, type Design } from '../../tide/design.ts'
import { type Line, type Version } from '../line.ts'
import { assessLanes, experienceGoal } from '../prototype.ts'
import { fieldCount } from '../field.ts'
import { levelLanes } from '../levels.ts'
import { minDirect, minAgain, minOrder, verified, judge, ordered, synopsis, blindReading } from '../enjoy.ts'
import { type Receipt, manifest, currentBook, edition, productionReport, standard } from '../production.ts'
import { actors } from '../../tide/pilot.ts'
import { auditGroup, compareDesigns } from '../paired.ts'
import { guideBench } from './guidance.ts'
import { type LocalReading, cameras, contrast, cueDelta, sightKey, validateReading } from './sight.ts'
import { auditChoices, caseNames, mechanisms } from './mechanisms.ts'
import { grade as scoreReview, rubric } from './review.ts'
import { protocol } from './gate.ts'
import { tradeoffs } from './policy.ts'
import { replaySet, unitsFor } from '../units.ts'

export const labels = {
  fun: '乐趣',
  gameplay: '玩法',
  visual: '画面',
  audio: '声音',
  engineering: '工程',
  production: '生产',
} as const
export type Domain = keyof typeof labels
export const domains = Object.keys(labels) as Domain[]
export const verdicts = { pass: '通过', fail: '需调整', pending: '待验证' } as const
export type State = keyof typeof verdicts
export type Finding = { state: State; summary: string; source: string; facts: string[] }
const status = (check?: boolean): State => (check === true ? 'pass' : check === false ? 'fail' : 'pending')
const show = (n: number | undefined, unit = '') => (n === undefined ? '待测' : n + unit)
export function prototypeBench(p: Line, d: Design = p.d) {
  const lanes = levelLanes(p, d)
  const rows = assessLanes(p, d).map((r, i) => {
    const segments = r.proven.map((_, j) => fieldCount(p, lanes[i], j))
    const sum = (key: 'total' | 'repeat' | 'passed' | 'switched') => segments.reduce((n, s) => n + s[key], 0)
    return {
      ...r,
      design: fingerprint(lanes[i].d),
      human: {
        sessions: sum('total'),
        again: sum('repeat'),
        passed: sum('passed'),
        switched: sum('switched'),
        segments,
      },
      stalled: r.segments.map((x, i) => (x ? -1 : i)).filter(n => n >= 0),
    }
  })
  return {
    protocol,
    stage: 'prototype' as const,
    goal: experienceGoal(p, d),
    mechanisms: mechanisms(d),
    rows,
    route: rows.length > 0 && rows.every(x => x.proven.length && x.proven.every(Boolean)),
    rule: p.deliveries.refine?.text,
    observed: rows.reduce((n, r) => n + r.human.sessions, 0),
  }
}

const counts = (a: Receipt | undefined, k: 'retry' | 'understood') =>
  !a?.people || a[k] === undefined ? '待测' : a[k] + '/' + a.people + ' 人'
const grade = (x?: boolean) => verdicts[status(x)]

export function latestReading(p: Line): LocalReading | undefined {
  const receipt = currentBook(p).local
  if (receipt?.id === fingerprint(p.d)) return receipt
  // A render includes all three signals. After adopting the tested signal,
  // only those samples transfer. Timing and signed acceptance never transfer.
  const r = p.rounds[0]
  const sight = r?.bench?.sight
  if (edition(p) && sight?.scene === sightKey(p.d) && r.accepted === p.versions[0]?.no)
    return { id: fingerprint(p.d), sight }
}
// Automatic admission reports evidence for this candidate, without promoting
// script checks to subjective or production sign-off.
function roundEvidence(r: Line['rounds'][number]): Record<Domain, string> | undefined {
  const [a, b] = r.check
  const gate = r.bench,
    candidate = gate?.candidate
  if (!gate || !candidate || !b) return
  const from = r.candidates[0].d,
    to = r.candidates[r.best].d
  const train = cueDelta(gate.sight, from, to),
    hold = cueDelta(gate.sight, from, to, true)
  const compare = (x: number, y: number) => x + ' → ' + y
  const visual =
    train && hold
      ? '初筛 ' + compare(train.before, train.after) + '%，复验 ' + compare(hold.before, hold.after) + '%'
      : a.eye.referenceOnly || b.eye.referenceOnly
        ? gate.sight
          ? '使用本版预警实测，未调整样式'
          : '自定义画面待实测'
        : '校准预警 ' + compare(a.eye.film.percent, b.eye.film.percent) + '%'
  return {
    fun:
      (gate.preference === 'candidate'
        ? '盲测支持候选'
        : gate.preference === 'base'
          ? '盲测支持原版'
          : '缺少明确的同组偏好') +
      '，原通关输入失效 ' +
      r.broken +
      ' 条',
    gameplay:
      '可达结局 ' +
      compare(a.endings.length, b.endings.length) +
      '，成功再战 ' +
      compare(a.returned, b.returned) +
      '，丢失通路 ' +
      gate.lost.length +
      ' 局',
    visual,
    audio: candidate.audio[0] || '事件映射 ' + candidate.routed + '/' + candidate.events + '，听感待核对',
    engineering:
      '回放一致 ' +
      candidate.replay +
      '/' +
      candidate.attempts +
      '，' +
      (r.proof?.ok ? '白模通路可复现' : '白模通路异常'),
    production: candidate.replica
      ? '复做布局通关 ' + candidate.repeated + '/' + candidate.attempts + '，费用待核算'
      : '尚未找到同难度复做布局',
  }
}
export function historyRow(r: Line['rounds'][number]) {
  const before = r.check[0],
    after = r.check[1]
  return {
    round: r.no,
    from: r.from,
    accepted: r.accepted,
    gate: r.gate,
    reason: r.reason,
    focus: axes[r.focus],
    goal: r.diagnosis,
    tests: r.tests,
    ...(r.discovery ? { discovery: r.discovery } : {}),
    proposals: r.candidates.slice(1).map((c, i) => ({
      name: c.name,
      id: fingerprint(c.d),
      nominated: i + 1 === r.best,
      blocked: c.blocked,
    })),
    chosen: r.best ? r.candidates[r.best].name : undefined,
    watched: r.bench?.watch ?? (after ? tradeoffs(before, after) : []),
    train: r.candidates[0].sample.seeds,
    holdout: before.seeds,
    before: {
      id: fingerprint(r.candidates[0].d),
      clears: before.clears,
      played: before.played,
      distinct: before.distinct,
      damage: before.damage,
    },
    after: after
      ? {
          id: fingerprint(r.candidates[r.best].d),
          clears: after.clears,
          played: after.played,
          distinct: after.distinct,
          damage: after.damage,
        }
      : undefined,
    checks: roundEvidence(r),
    bench: r.bench,
  }
}

export function qualityBench(
  p: Line,
  from: Version = p.versions.at(-1)!,
  local = latestReading(p),
  fresh = false,
) {
  const current = p.versions[0]
  const id = edition(p)
  if (
    !id ||
    !current ||
    !from ||
    !p.versions.some(v => v.no === from.no && fingerprint(v.d) === fingerprint(from.d))
  )
    throw Error('请等待当前切片完成实机合成和复测。')
  const key = fingerprint(p.d)
  if (local) validateReading(local)
  if (local && (local.id !== key || (local.sight && local.sight.scene !== sightKey(p.d))))
    throw Error('本次测量与当前实机版本不匹配。')
  if (fresh) unitsFor(p.d, 1, true)
  const release = productionReport(p)
  const { book, base, unit, original, repeat, audioTest } = release
  const spec = standard(book)
  const a = book.original,
    b = book.repeat
  const pair = compareDesigns(from.d, p.d, fresh)
  const { after: m, before: old } = pair
  const previous = fingerprint(from.d)
  const returned = verified(p)
  const human = judge(previous === key ? [] : ordered(returned, previous, key))
  const { willing: fun, independent: understood } = release
  const { sight, warm } = local || {}
  const first = contrast(sight, p.d),
    second = contrast(sight, p.d, true)
  const cal = current.results.eye
  const percent = first && second ? Math.min(first.percent, second.percent) : a?.pixels
  const hint = percent === undefined && !cal.referenceOnly ? cal.film.percent : percent
  const scriptOk = !!base?.ok && m.clears > 0 && !release.broken
  const liveFail = spec.cue !== undefined && percent !== undefined && percent < spec.cue
  const next = release.broken
    ? { axis: 'level' as const, source: 'script' as const, reason: '复查固定回归中的失败场景' }
    : guideBench(p, sight)
  const devices = (r?: Receipt) =>
    'P95 ' + show(r?.frame, ' ms') + ' · 加载 ' + show(r?.load, ' s') + ' · 峰值 ' + show(r?.memory, ' MB')
  const evidence: Record<Domain, Finding> = {
    fun: {
      state: status(release.prefersEarlier || human.call === 'a' ? false : fun),
      summary: human.returned
        ? synopsis(human, '基准版', '当前版')
        : a?.people
          ? '首作续玩 ' + counts(a, 'retry')
          : '尚无同组盲测',
      source: '真人盲测与独立试玩',
      facts: [
        '首作愿意继续 ' + counts(a, 'retry') + ' · 复做 ' + counts(b, 'retry'),
        '每份至少 ' + spec.sample + ' 人，续玩意愿 ≥ ' + spec.again + '%。',
        '本组回收 ' +
          human.returned +
          ' 份，实际接触变化 ' +
          human.n +
          ' 份，主动加玩有效选择 ' +
          human.again.valid +
          ' 份。',
        ...(human.returned
          ? [
              '先体验基准版 / 先体验当前版的明确偏好各有 ' +
                human.orders[0].valid +
                ' / ' +
                human.orders[1].valid +
                ' 份。',
            ]
          : []),
        ...(human.direct.valid
          ? [
              '明确偏好 · 基准版 ' +
                human.direct.a +
                ' 票，当前版 ' +
                human.direct.b +
                ' 票。当前版份额的 95% 区间为 ' +
                human.direct.interval.map(x => Math.round(x * 100) + '%').join(' 至 ') +
                '。',
            ]
          : []),
        ...(human.again.valid
          ? ['主动加玩 · 基准版 ' + human.again.a + ' 次，当前版 ' + human.again.b + ' 次。']
          : []),
        human.reasons[0] || '盲测与手填人数分别统计。脚本行为不计为玩家意愿。',
        '对比两版至少要有 ' +
          minDirect +
          ' 份明确偏好，两种先后顺序各至少 ' +
          minOrder +
          ' 份，还要有 ' +
          minAgain +
          ' 份有效加玩。续玩达标只表示满足项目目标。',
      ],
    },
    gameplay: {
      state: status(!scriptOk || release.failures.includes('g2') ? false : understood),
      summary: m.clears + '/' + m.played + ' 通关 · ' + m.distinct + ' 种打法',
      source: '固定回归与独立试玩',
      facts: [
        ...(release.failures.includes('g2')
          ? ['人工评审 G2 未通过，需在相同版本核对不同操作的实际结果。']
          : []),
        '同组 6 个场景 × 7 种策略。成功打法 ' +
          old.distinct +
          ' → ' +
          m.distinct +
          '，结局 ' +
          old.endings +
          ' → ' +
          m.endings +
          '。',
        '受击 ' +
          old.damage +
          ' → ' +
          m.damage +
          ' 次，坠落 ' +
          old.falls +
          ' → ' +
          m.falls +
          ' 次，原先通关后失败 ' +
          pair.lost +
          ' 局。',
        '每模拟分钟受击 ' +
          show(old.hitsPerMinute) +
          ' → ' +
          show(m.hitsPerMinute) +
          ' 次。通关路线 ' +
          old.paths +
          ' → ' +
          m.paths +
          ' 条。',
        ...(old.replayStarts || m.replayStarts
          ? [
              '继承再战通关 ' +
                (old.replayStarts ? old.replayClears + '/' + old.replayStarts : '未启用') +
                ' → ' +
                (m.replayStarts ? m.replayClears + '/' + m.replayStarts : '未启用') +
                '，跨局送信 ' +
                old.deliveries +
                ' → ' +
                m.deliveries +
                ' 次。',
            ]
          : []),
        ...(p.d.episode
          ? [
              '两种剧情选择' +
                (m.storyChoice ? '均已走通' : '尚未全部走通') +
                '，' +
                (m.callback ? '重逢时会回应先前选择。' : '重逢回应尚未验证。'),
            ]
          : []),
        '独立完成目标 ≥ ' +
          spec.independent +
          '%。首作 ' +
          counts(a, 'understood') +
          ' · 复做 ' +
          counts(b, 'understood') +
          '。',
      ],
    },
    visual: {
      state: status(liveFail ? false : release.art),
      summary:
        hint === undefined
          ? '当前素材待实测'
          : (percent === undefined ? '校准' : second ? '实机最低' : '实机') + '预警 ' + hint + '%',
      source: '预警轮廓与画面验收',
      facts: [
        first && second
          ? '初筛 ' +
            first.hits +
            '/' +
            first.total +
            '（' +
            first.percent +
            '%），复验 ' +
            second.hits +
            '/' +
            second.total +
            '（' +
            second.percent +
            '%）。取两组中较低值。'
          : cal.referenceOnly
            ? '已更换素材，内置校准镜头不参与选版。'
            : '校准样本 ' + cal.film.count + ' 帧，当前规则最短提前 ' + cal.lead + ' 帧。',
        '截面亮度对比 ≥ 3 倍记为达标。' +
          (spec.cue
            ? '项目要求两组实机达标率均 ≥ ' + spec.cue + '%。'
            : '75% 为排查参考，画面风格与动作仍需验收。'),
        '画面与提示 · 首作' + grade(original.art) + '，复做' + grade(repeat.art) + '。',
      ],
    },
    audio: {
      state: status(release.audio),
      summary:
        audioTest.problems[0] ||
        audioTest.warnings[0] ||
        base!.audio.routed + '/' + base!.audio.events + ' 事件已映射',
      source: '回放事件、音频文件与试听',
      facts: [
        '核对预警、受击和结算等事件的声音映射。已检查 ' + audioTest.tracks.length + ' 份外部音频。',
        ...audioTest.problems,
        ...audioTest.warnings,
        ...audioTest.tracks.map(
          x =>
            ({ music: '配乐', sfx: '音效', voice: '配音' })[x.kind] +
            ' · ' +
            x.durationMs +
            ' ms，起音 ' +
            show(x.onsetMs, ' ms') +
            '，RMS ' +
            show(x.rmsDb, ' dBFS'),
        ),
        '节奏、音画同步与情绪需试听。首作' + grade(original.audio) + '，复做' + grade(repeat.audio) + '。',
      ],
    },
    engineering: {
      state: status(base?.ok === false ? false : release.engine),
      summary: warm
        ? '本机 P95 ' + warm.frame + ' ms'
        : base!.consistent + '/' + base!.attempts + ' 回放一致',
      source: '确定性回放与设备测量',
      facts: [
        ...release.failures
          .filter(k => k !== 'g2')
          .map(k => '人工评审 ' + k.toUpperCase() + ' 未通过，需复测启动、输入或重开。'),
        base!.consistent +
          '/' +
          base!.attempts +
          ' 组输入复现结束状态。' +
          (warm ? '本机 120 帧热态 P95 ' + warm.frame + ' ms，单独记录。' : ''),
        (spec.device || '目标设备待定') +
          ' · 最低 ' +
          spec.fps +
          ' FPS，加载 ≤ ' +
          spec.load +
          ' s，峰值 ≤ ' +
          spec.memory +
          ' MB。',
        '首作 ' + devices(a),
        '复做 ' + devices(b),
      ],
    },
    production: {
      state: status(
        release.cost === false || (release.matched && !unit)
          ? false
          : unit && book.setup !== undefined
            ? release.cost
            : undefined,
      ),
      summary:
        repeat.amount !== undefined
          ? '复做 ¥' + repeat.amount
          : unit
            ? '复做 ' + unit.test.wins + '/' + unit.test.attempts + ' 通关'
            : '待同品质复做',
      source: '复做验证与实际成本',
      facts: [
        unit
          ? '第 ' +
            unit.index +
            ' 个布局达到复做条件，回放 ' +
            unit.test.consistent +
            '/' +
            unit.test.attempts +
            ' 一致。'
          : '待验证同一规则下的新布局。',
        '首作 ' +
          show(original.amount, ' 元') +
          ' · 复做 ' +
          show(repeat.amount, ' 元') +
          ' · 单件预算 ' +
          show(spec.budget, ' 元') +
          '。',
        '单件计入制作、返工工时与模型费用。一次性投入 ' + show(book.setup, ' 元') + '，单列核算。',
      ],
    },
  }
  const missing = [...release.misses]
  if (liveFail && !missing.some(x => x.includes('低于项目标准')))
    missing.unshift('本次实测预警轮廓低于项目标准，保存结果后调整提示')
  const productionReady = release.ready && domains.every(k => evidence[k].state === 'pass')
  const attention = domains.find(k => evidence[k].state === 'fail')
  const manual = (target: Domain, text: string) => ({ target, text })
  const rating = scoreReview(book.review?.ratings ?? {})
  const manualProblem =
    book.review?.ratings.evidence?.trim() &&
    (book.review.ratings.g1 === 0 ||
      book.review.ratings.g3 === 0 ||
      (rating.Q !== null && rating.scores.D09! < 2))
  const intervention = manualProblem
    ? manual('engineering', '人工评审记录了启动、重开或稳定性问题。请先复现并核对运行环境。')
    : evidence.audio.state === 'fail'
      ? manual(
          'audio',
          audioTest.problems[0]
            ? '请在音乐音效节点修复文件，再试听复测。'
            : '请核对配乐节奏、事件音效和配音。',
        )
      : release.engine === false
        ? manual('engineering', '目标设备未达标，请检查加载、内存和帧间隔。')
        : release.cost === false
          ? manual('production', '复核成本与切片范围，避免继续增加制作费用。')
          : evidence.visual.state === 'fail' && next.axis !== 'art'
            ? manual('visual', '请复查美术、动作与提示遮挡，修改后重新合成。')
            : undefined
  return {
    protocol,
    stage: 'slice' as const,
    mechanisms: auditChoices(from.d, p.d, pair.seeds),
    review: {
      rules: rubric.source,
      gates: rubric.gates.map(([id, name]) => ({
        id,
        name,
        observed: book.review?.ratings[id.toLowerCase()] ?? null,
      })),
      dimensions: rubric.dims.map(({ id, name, w }) => ({ id, name, weight: w })),
      record: book.review,
      result: rating,
      basis:
        '人工填报。缺证据或评分不全时不估算 Q，门槛失败且有证据时 Y 记零。门槛失败需复测，评分仅安排复测优先级。',
    },
    project: p.q.title,
    edition: id,
    baseline: { version: from.no, id: previous },
    current: { version: current.no, id: key },
    stageDecision: productionReady ? (release.issued ? '已进入生产' : '可进入生产') : '暂缓正式生产',
    productionReady,
    missing,
    attention,
    intervention,
    standards: spec,
    findings: evidence,
    next,
    pair,
    blind: blindReading(human),
    method: {
      regression: {
        group: auditGroup,
        actors: actors.filter(k => k !== 'spam'),
        seeds: pair.seeds,
        exclude: 'spam',
      },
      replay: { ...replaySet, counts: 'same input and terminal state hash' },
      alert: {
        minimumRatio: 3,
        minimumGainExclusive: 3,
        minimumProjectRate: spec.cue,
        referenceRate: 75,
        views: cameras,
      },
      preference: { direct: minDirect, activeReplay: minAgain, perOrder: minOrder, interval: 'Wilson 95%' },
    },
    local,
    audio: audioTest,
    calibration: cal.referenceOnly ? undefined : cal,
    base,
    repeat: unit?.test,
    costs: { original: original.amount, repeat: repeat.amount, setup: book.setup },
    receipts: { original: a, repeat: b },
    history: p.rounds.map(r => {
      const row = historyRow(r)
      if (!r.discovery || !r.best) return row
      // The main release comparison can span many versions. Never borrow
      // votes across pairs to certify the effect of a single mechanism.
      const control = fingerprint(r.candidates[0].d)
      const candidate = fingerprint(r.candidates[r.best].d)
      return {
        ...row,
        ruleTest: { control, candidate, ...blindReading(judge(ordered(returned, control, candidate))) },
      }
    }),
    prototype: prototypeBench(p),
  }
}
export function releaseManifest(p: Line) {
  return { ...manifest(p), bench: edition(p) ? qualityBench(p) : prototypeBench(p) }
}
export type QualityReport = ReturnType<typeof qualityBench>
export function briefing(report: QualityReport) {
  const {
    pair: { before, after },
    findings: f,
  } = report
  return (
    '质量 Bench · ' +
    report.stageDecision +
    '。' +
    after.clears +
    '/' +
    after.played +
    ' 局脚本通关，成功打法从 ' +
    before.distinct +
    ' 种到 ' +
    after.distinct +
    ' 种，受击从 ' +
    before.damage +
    ' 次到 ' +
    after.damage +
    ' 次。' +
    (report.mechanisms.lost.length
      ? '需复核' + caseNames(report.mechanisms.lost) + '。'
      : report.mechanisms.gained.length
        ? '新增可复现的取舍有' + caseNames(report.mechanisms.gained) + '。'
        : '') +
    f.visual.summary +
    '，' +
    f.audio.summary +
    '，' +
    f.engineering.summary +
    '，' +
    f.production.summary +
    '。' +
    f.fun.summary +
    '。' +
    (report.missing[0] || '已满足项目验收条件') +
    '。'
  )
}
