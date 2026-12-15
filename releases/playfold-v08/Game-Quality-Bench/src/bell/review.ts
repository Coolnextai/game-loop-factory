import { changes, defaults, signature, sameRules, type Spec, limits, areaNames } from './rules.ts'
import { type ChoiceAudit, auditChoices } from './fork.ts'
import { type Vote, humanGuard } from './pair.ts'
import { type Take, summary } from './game.ts'
import { alignProposal, friction, errors, placeName, type Incident } from './incident.ts'
import { attempt, witness, type Style } from './pilot.ts'
import { type Session, verifyTake, revisit } from './session.ts'
export const aims = { ease: '容易上手', depth: '决策深度', timing: '节奏挑战' }
export type Aim = keyof typeof aims
export const goalDetail: Record<Aim, string> = {
  ease: '让第一次玩的玩家也有机会通关，减少落空和长时间卡关。',
  depth: '让拨弦、回身都值得用，奖励连续换招，又不能靠乱按通关。',
  timing: '熟练后应该明显更顺手。保留节拍压力，同时给失误留出补救机会。',
}
export const levers = {
  mechanic: '收弦规则',
  route: '路线难度',
  rhythm: '潮声节奏',
  feel: '留影手感',
  adaptive: '按证据优化',
} as const
export type Lever = keyof typeof levers
export type Trial = {
  style: Style
  seed: number
  result: Take
  step: number
  phase: string
  longest: number
  hard: boolean
  error?: Incident
}
export type Example = {
  style: Style
  seed: number
  stage: number
  route: 'garden' | 'canal'
  line: number
  count: number
  frames: number
  error?: Incident
}
export type RoutePass = { seed: number; frames: number; hash: string }
export type Proof = RoutePass & { canal: RoutePass }
export type Rollup = {
  samples: number
  completed: number
  rate: number
  novice: number
  steady: number
  swift: number
  hard: number
  pairs: number
  changes: number
  damage: number
  falls: number
  liability: number
  cleared: number
  pace: number
  stalled: number
  mashed: number
  single: number
  noBack: number
  noCast: number
  controlCount: number
  score: number
  stage: number
  stopCount: number
  trained: number
  borrowed: number
  stills: number
  proof?: Proof
  risk: string
  example?: Example
}
export type Reading = {
  label: string
  note: string
  spec: Spec
  train: Rollup
  hold: Rollup
  gates: string[]
  regressed: number
  regressionCount: number
  improved?: number
  forks?: ChoiceAudit
}
export type Review = {
  cycle: number
  goal: Aim
  lever: Lever
  start: number
  seed: number
  pick: number
  selected?: number
  selectedBy?: '导演' | '专业' | '自动优化'
  reason: string
  applied: boolean
  tests: number
  candidates: Reading[]
}
export type Entry = { spec: Spec; label: string; note: string }
export const trialStyles: Style[] = ['novice', 'steady', 'swift']
const controls: Style[] = ['one', 'tap', 'noBack', 'noCast']
const round = (n: number) => Math.round(n * 10) / 10
function mean<T>(a: T[], f: (item: T) => number) {
  return a.length ? a.reduce((n, x) => n + f(x), 0) / a.length : 0
}
const pct = (a: Trial[]) => Math.round(100 * mean(a, t => Number(t.result.won)))
const count = (a: Trial[]) => a.filter(t => t.result.won).length
export const controlStart = 44
export const testSeed = (seed: number, index: number, hold: boolean) =>
  (seed + index * 131 + (hold ? 29003 : 0)) % 99181
export function suite(s: Spec, seed: number, hold = false) {
  const trials: Trial[] = []
  const n = hold ? 12 : 8
  const push = (style: Style, index: number, hard = false) => {
    const key = testSeed(seed, index, hold)
    const { result, step, phase, longest, error } = attempt(s, key, style, { hard })
    trials.push({ style, seed: key, result, step, phase, longest, hard, error })
  }
  for (let i = 0; i < n; i++) for (const style of trialStyles) push(style, i)
  for (let i = 0; i < n / 2; i++) push(i % 2 ? 'steady' : 'swift', i + 20, true)
  for (let i = 0; i < n / 4; i++) for (const style of controls) push(style, i + controlStart)
  return trials
}
export function summarize(trials: Trial[], goal: Aim, proof?: Rollup['proof']): Rollup {
  const played = trials.filter(t => !t.hard && trialStyles.includes(t.style))
  const by = (style: Style) => trials.filter(t => t.style === style && !t.hard)
  const novice = pct(by('novice')),
    steady = pct(by('steady')),
    swift = pct(by('swift')),
    hard = pct(trials.filter(t => t.hard))
  const rate = pct(played),
    cleared = round(mean(played, t => t.result.completed))
  const damage = round(mean(played, t => t.result.hits)),
    falls = round(mean(played, t => t.result.falls))
  const liability = round(mean(played, t => t.result.misses + t.result.wrong))
  const stalled = played.filter(t => t.longest >= 600).length
  const pairs = round(mean(played, t => Math.min(t.result.back, t.result.forward)))
  const switches = round(mean(played, t => t.result.duos))
  const pace = round(
    mean(
      played.filter(t => t.result.won),
      t => t.result.frames / 60,
    ),
  )
  const stops = areaNames.map((_, i) => played.filter(t => !t.result.won && t.result.stage === i).length)
  const stopCount = Math.max(...stops),
    stage = stops.indexOf(stopCount)
  // Keep one reproducible failure at the most frequent unfinished phrase. A separate number tracks all stops in the stage.
  const bucket = new Map<string, Trial[]>()
  for (const t of played) {
    if (t.result.won || t.result.stage !== stage) continue
    const key = t.step + '/' + (stage === 2 ? t.result.route : 'common')
    const group = bucket.get(key) || []
    group.push(t)
    bucket.set(key, group)
  }
  const cluster = [...bucket.values()].sort((a, b) => b.length - a.length)[0]
  const stopped = cluster?.find(t => !!t.error) || cluster?.[0]
  const example: Example | undefined = stopped
    ? {
        seed: stopped.seed,
        style: stopped.style,
        stage,
        route: stopped.result.route,
        line: stopped.step,
        frames: stopped.result.frames,
        count: cluster.length,
        ...(stopped.error ? { error: stopped.error } : {}),
      }
    : undefined
  const single = count(by('one')),
    mashed = count(by('tap')),
    noBack = count(by('noBack')),
    noCast = count(by('noCast'))
  const mono = Math.max(pct(by('noBack')), pct(by('noCast')))
  const challenge = Math.max(0, 1 - Math.abs(hard - 57) / 57)
  const varied = Math.min(1, switches / 9) * 0.6 + Math.min(1, pairs / 6) * 0.4
  // These are objective attainment scores for this harness. No preference or enjoyment is inferred.
  const score = round(
    Math.max(
      0,
      Math.min(
        100,
        (goal === 'ease'
          ? novice * 0.36 +
            rate * 0.28 +
            16 * Math.max(0, 1 - (falls + 0.45 * liability) / 3) +
            12 * Math.max(0, 1 - damage / 6) +
            8 * varied
          : goal === 'timing'
            ? 0.35 * swift +
              0.12 * steady +
              Math.min(1, novice / 65) * 10 +
              challenge * 13 +
              Math.min(1, Math.max(0, swift - novice) / 28) * 7 +
              12 * varied +
              11 * (1 - mono / 100)
            : rate * 0.25 +
              Math.min(1, novice / 75) * 10 +
              varied * 28 +
              challenge * 10 +
              0.05 * steady +
              15 * (1 - mono / 100) +
              7 * Math.max(0, 1 - falls / 3)) -
          (stalled * 35) / played.length -
          (single + mashed) * 38,
      ),
    ),
  )
  const risk = !proof
    ? '尚无完整通关回放'
    : single || mashed
      ? '重复输入可以通关'
      : noBack || noCast
        ? '只用一种收弦方式也可通关'
        : stopCount
          ? areaNames[stage] + '截住了 ' + stopCount + ' 局'
          : hard === 100
            ? '逆潮挑战也全部通过'
            : '本批脚本未发现关键阻断'
  const borrowed = round(mean(played, t => t.result.borrowed)),
    stills = round(mean(played, t => t.result.stills))
  return {
    ...(example ? { example } : {}),
    borrowed,
    stills,
    samples: played.length,
    completed: count(played),
    rate,
    novice,
    steady,
    swift,
    hard,
    pairs,
    changes: switches,
    damage,
    falls,
    liability,
    cleared,
    pace,
    stalled,
    single,
    mashed,
    noBack,
    noCast,
    controlCount: by('one').length,
    score,
    stage,
    stopCount,
    trained: trials.length,
    proof,
    risk,
  }
}
export function proofOf(s: Spec): Proof | undefined {
  const first = witness(s, 'garden')
  if (!first) return
  const other = witness(s, 'canal')
  if (!other) return
  const record = (r: NonNullable<ReturnType<typeof witness>>): RoutePass => ({
    seed: r.seed,
    frames: r.trace.length,
    hash: r.hash,
  })
  return { ...record(first), canal: record(other) }
}
export function testVersion(s: Spec, goal: Aim, seed: number, hold: boolean, proof?: Proof) {
  if (arguments.length === 4) proof = proofOf(s)
  return summarize(suite(s, seed, hold), goal, proof)
}
export function proposals(
  base: Spec,
  goal: Aim,
  lever: Lever,
  locks: (keyof Spec)[] = [],
  roundNo = 1,
  prior?: Rollup,
  feedback?: Session['rated'],
  session?: Session,
): Entry[] {
  const rows: Entry[] = [{ label: '当前设计', note: '同一批脚本和场景种子作为对照。', spec: base }]
  const free = (key: keyof Spec) => !locks.includes(key)
  function propose(patch: Partial<Spec>, label: string, note: string) {
    const spec = { ...base }
    for (const key of Object.keys(patch) as (keyof Spec)[])
      if (free(key)) Object.assign(spec, { [key]: patch[key] })
    if (!rows.some(r => sameRules(r.spec, spec))) rows.push({ label, note, spec })
  }
  function number(key: keyof typeof limits, increment: number, label: string, note: string) {
    const [a, b] = limits[key]
    propose({ [key]: Math.max(a, Math.min(b, base[key] + increment)) }, label, note)
  }
  const doors = () => {
    propose({ voice: 'duet' }, '双色应答', '指定高风险乐句的收弦方式，验证单招能否包办全程。')
    propose({ voice: 'tide' }, '潮拍共振', '取消大部分颜色限制，加入收弦节拍，验证时机选择。')
    propose({ voice: 'free' }, '自由双奏', '把落点交给玩家，检查自由选择会不会退化成只按拨弦。')
  }
  const route = () => {
    propose(
      { layout: base.layout === 'arch' ? 'isles' : 'arch' },
      base.layout === 'arch' ? '拆开长桥' : '连起断桥',
      '改变岛间落脚点，观察坠落与新手通关是否同时改善。',
    )
    propose(
      { layout: 'isles', dash: base.dash > 224 ? 210 : 234 },
      '空中接力',
      '保留断桥，改变滞空起点，比较跨岛路线。',
    )
  }
  const tune = () => {
    number('pulse', -24, '紧凑潮声', '缩短两轮潮声的间隔，看高手和新手的差距。')
    number('pulse', 24, '呼吸间隙', '让下一轮潮声晚些出现，观察受击后的恢复机会。')
  }
  if (lever === 'mechanic') doors()
  if (lever === 'route') route()
  if (lever === 'rhythm') tune()
  if (lever === 'feel') {
    number('stay', -42, '短影快收', '缩短留影窗口，检验快速决策。')
    number('stay', 48, '长影缓收', '延长留影窗口，观察能否纠正第一次落点。')
  }
  if (lever === 'adaptive') {
    const ease =
      feedback === 'stuck' || (feedback !== 'flat' && (goal === 'ease' || (!!prior && prior.novice < 60)))
    const hard = feedback === 'flat' || (!ease && goal === 'timing')
    if (feedback === 'stuck' && session && sameRules(session.spec, base)) {
      const at = friction(session)
      if (at) {
        const why = placeName(base, at) + ' · 最近一段手动输入在这里出现「' + errors[at.kind][0] + '」。'
        const moved = alignProposal(session, at)
        if (moved)
          propose(
            { notes: moved },
            '贴近原来的琴弦',
            why + '仅将这组铃向原来的琴弦移动，检查原按键是否更容易对齐。',
          )
        if (at.kind === 'fall') propose({ layout: 'arch' }, '衔接失足处', why + '比较连桥能否减少坠落。')
        if (at.kind === 'hurt') number('warning', 14, '提前看见潮声', why + '提前发出预警，保留后续节奏。')
        if (at.kind === 'miss')
          number('radius', 8, '放宽琴弦判定', why + '调整全程触发半径，与局部改位对照。')
        if (at.kind === 'expire' || at.kind === 'wait')
          number('stay', 54, '多留一次收弦机会', why + '让分身再保留 0.9 秒，给下一拍留出时间。')
        if (at.kind === 'warn')
          propose({ voice: 'free' }, '对比自由落点', why + '检验取消限定方式能否减少收错，同时检查单招退化。')
      }
    }
    if (goal === 'depth' && base.voice !== 'duet' && free('voice'))
      propose({ voice: 'duet' }, '补回双色应答', '避免自由分支只有拨弦一种有效落点。')
    if (goal === 'timing' && base.voice !== 'tide' && free('voice'))
      propose({ voice: 'tide' }, '加入合拍窗口', '检验时机要求是否留下可学习的差距。')
    if (ease && (roundNo === 1 || (!!prior && prior.falls > 0.9))) route()
    if (hard && (roundNo === 1 || (!!prior && prior.hard > 70)))
      number('pulse', -27, '加密预警', '保留预警时长，压缩连续应答间隔。')
    if (prior && prior.falls > 0.35 && roundNo % 3 !== 0)
      number('dash', 18, '跨岛落点', '将冲刺落点向前推，检查高台下落时是否仍会掉进同一个缺口。')
    if (prior && prior.stalled > 0 && roundNo % 3 === 0)
      number('stay', 60, '补偿失误', '延长留影，允许移动后重新找角度。')
    if (roundNo % 3 === 2) {
      number(
        'radius',
        ease ? 7 : -5,
        ease ? '宽弦容差' : '精准对位',
        '只改变风铃触发半径，检验移动中的对齐。',
      )
      number('warning', hard ? -12 : 12, hard ? '短预告' : '提前报潮', '只改变预警时间，检验规避是否有余地。')
    } else if (roundNo % 3 === 0) {
      number('health', hard ? -1 : 1, '调整心火', '保持动作规则，校准单次失误的代价。')
      number('stay', ease ? 36 : -36, '改变留影时长', '比较分身消失前是否能完成收弦。')
    }
    number('dash', -10, '近身留影', '缩短冲刺，观察能否减少跨过落点后的坠落。')
    number('dash', 20, '远端留影', '延长冲刺，检验穿过断桥后的回身空间。')
  }
  if (rows.length < 3 && lever === 'adaptive') {
    tune()
    route()
    doors()
    number('warning', 12, '提前报潮', '改变预警读秒。')
    number('radius', 6, '加宽弦线', '检验对位是否苛刻。')
    number('health', 1, '增加心火', '多留一次补救机会。')
    number('stay', 24, '延长留影', '扩大走位窗口。')
  }
  return rows.slice(0, 3)
}
export const feedbackFor = (s: Spec, history: Session[]) =>
  history.find(t => !t.assisted && t.rated && t.frames >= 120 && sameRules(t.spec, s) && verifyTake(t))
// Use replays only for regression vetoes. The replay says nothing about liking the change.
export function personalResults(candidate: Spec, base: Spec, sessions: Session[]) {
  const used = sessions
    .filter(t => !t.assisted && t.frames >= 120 && sameRules(t.spec, base) && verifyTake(t))
    .slice(0, 6)
  let regressed = 0,
    improved = 0
  for (const t of used) {
    const before = summary(revisit(t)),
      after = summary(revisit(t, candidate))
    if (
      (before.won && !after.won) ||
      after.stage < before.stage ||
      before.completed > after.completed + 1 ||
      after.hits > before.hits + 1
    )
      regressed++
    else if (
      ((!before.won && after.won) || after.completed > before.completed || after.hits < before.hits) &&
      after.stage >= before.stage &&
      after.completed >= before.completed &&
      after.hits <= before.hits
    )
      improved++
  }
  return { regressed, improved, regressionCount: used.length }
}
export function readVersion(entry: Entry, goal: Aim, seed: number, base: Spec, sessions: Session[]): Reading {
  const proof = proofOf(entry.spec)
  return {
    ...entry,
    train: testVersion(entry.spec, goal, seed, false, proof),
    hold: testVersion(entry.spec, goal, seed, true, proof),
    gates: [],
    ...(proof ? { forks: auditChoices(entry.spec, proof.seed) } : {}),
    ...personalResults(entry.spec, base, sessions),
  }
}
export function gate(c: Reading, a: Reading, goal: Aim) {
  const failures: string[] = []
  if (!c.train.proof || !c.hold.proof) failures.push('未取得两条路线的通关回放')
  if (c.train.single + c.train.mashed + c.hold.single + c.hold.mashed > 0) failures.push('重复按键可通关')
  if (c.regressed) failures.push(c.regressed + ' 段真人输入出现退步')
  if (c.hold.novice < Math.max(42, a.hold.novice - 17)) failures.push('入门通过率回落')
  if (c.hold.steady < 67 || c.hold.swift < 58 || c.hold.rate < a.hold.rate - 9)
    failures.push('复验通过率不足')
  if (c.hold.stalled > a.hold.stalled + 1) failures.push('卡关次数增加')
  if (goal === 'depth' && (c.hold.noBack + c.hold.noCast > 0 || c.hold.changes < 5))
    failures.push('换招缺少必要性')
  if (
    goal === 'depth' &&
    c.hold.proof &&
    (!c.forks || c.forks.paired < 4 || !c.forks.forward || !c.forks.back || !c.forks.trade)
  )
    failures.push('白铃推演缺少两种落点各自的捷径或取舍')
  if (c.train.score < a.train.score + 1 || c.hold.score < a.hold.score + 1)
    failures.push('初筛和复验未同时提升 1 分')
  return failures
}
// A tie between challengers favours their original order. Neither the baseline
// nor a different holdout score can change this nomination.
export function nominate(items: readonly Reading[]): Reading | undefined {
  let leader: Reading | undefined
  for (let i = 1; i < items.length; i++) {
    if (!leader || items[i].train.score > leader.train.score) leader = items[i]
  }
  return leader
}
export function decide(
  readings: Reading[],
  goal: Aim,
  lever: Lever,
  cycle: number,
  seed: number,
  start: number,
  votes: Vote[] = [],
): Review {
  const candidates = readings.map((c, i) => ({
    ...c,
    gates: i ? [...humanGuard(votes, readings[0].spec, c.spec), ...gate(c, readings[0], goal)] : [],
  }))
  // Nominate on development seeds only. An unsuccessful holdout never leads to choosing the runner-up.
  const nominee = nominate(candidates)
  const pick = nominee && !nominee.gates.length ? candidates.indexOf(nominee) : 0
  const tests = candidates.reduce((n, r) => n + r.train.trained + r.hold.trained, 0)
  const reason = !nominee
    ? '没有可调整的参数。请更换方向或解除锁定。'
    : pick
      ? nominee.label + '在独立复验中提高 ' + round(nominee.hold.score - candidates[0].hold.score) + ' 分。'
      : '保留对照。' + nominee.label + '未通过，' + nominee.gates[0] + '。'
  return { cycle, goal, lever, seed, start, pick, tests, reason, candidates, applied: false }
}
export function analyze(
  base = defaults,
  goal: Aim = 'depth',
  lever: Lever = 'mechanic',
  cycle = 1,
  seed = 71,
  locks: (keyof Spec)[] = [],
  prior?: Rollup,
  sessions: Session[] = [],
) {
  const latest = feedbackFor(base, sessions)
  const items = proposals(base, goal, lever, locks, cycle, prior, latest?.rated, latest)
  return decide(
    items.map(e => readVersion(e, goal, seed, base, sessions)),
    goal,
    lever,
    cycle,
    seed,
    Date.now(),
  )
}
export function reviewId(spec: Spec, goal: Aim) {
  return goal + '|' + signature(spec)
}
export function diffText(a: Spec, b: Spec) {
  return changes(a, b)
    .map(c => c.name + ' ' + c.from + ' → ' + c.to)
    .join('，')
}
