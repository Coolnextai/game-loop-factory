import { customVisual } from '../tide/media.ts'
import {
  alone,
  chapterNames,
  scene,
  creature,
  playbooks,
  fingerprint,
  splitRoad,
  doubleShore,
  type Design,
  type Verb,
  type Axis,
  axisList,
} from '../tide/design.ts'
import { encode, decode, validTrace } from '../tide/survey.ts'
export { alphabet, decode } from '../tide/survey.ts'
import { type Game, type Entry, create, course, tick, mailVerb, maxTime } from '../tide/world.ts'
import { approaches, actors, drive, nextEntry, hash, replay, type Approach } from '../tide/pilot.ts'
import { cue, luminance, edgeContrast } from '../tide/signals.ts'
import frames from './frames.json' with { type: 'json' }
import swatches from './swatches.json' with { type: 'json' }

// The proof uses real input events. A single failed controller is evidence of risk, not proof of impossibility.
export type Proof = {
  ok: boolean
  runs: number
  clears: number
  story: string[]
  trivial: number
  problems: string[]
  reachable: number
  proofs: string[]
}
export const pass = (g: Game) => g.screen === 'won'
import { flightStudy } from '../tide/aerobatics.ts'
import { replayFlight } from '../tide/wind.ts'
import { type Stress, stress, coverage } from './trial.ts'
export function routeProof(d: Design, solo?: Verb): Proof {
  const b = solo ? alone(d, solo) : d
  const entry = solo ? { solo: true, room: 1 } : {}
  const paths: Approach[] = solo ? ['keeper', 'rookie'] : ['keeper', 'trader', 'saver', 'artist']
  const encounters = new Set<boolean>(),
    reunions = new Set<boolean>()
  const roads = new Set<string>(),
    mail = new Set<string>()
  const pathsSeen = new Set<number>(),
    story = new Set<string>(),
    problems: string[] = [],
    proofs: string[] = []
  if (b.sigil && coverage(b.sigil).some(n => !n)) problems.push('有规则在三条通关路径中均未起作用')
  let runs = 0,
    clears = 0,
    trivial = 0
  for (const seed of [17, 59]) {
    for (const style of paths) {
      const { game: g, trace } = drive(b, seed, style, entry, true)
      runs++
      if (!pass(g)) continue
      if (b.episode) {
        if (g.lent === undefined || (b.episode.sequel && !g.reunited)) {
          problems.push('支线没有完整交付到终幕')
          continue
        }
        encounters.add(g.lent)
        if (g.reunited) reunions.add(g.lent)
      }
      if (
        b.voyage &&
        (g.passages.length !== 3 || g.passages.some((x, i) => x.room !== i || x.keys.length !== 3 + i))
      ) {
        problems.push('双船缺少三段完整航行记录')
        continue
      }
      if (b.wind && (g.flights.length !== 3 || g.flights.some(f => f.assisted))) {
        problems.push('风环没有三段完整的独立按键记录')
        continue
      }
      if (b.sigil && g.sigils.length !== 3) {
        problems.push('星台没有三段完整按键记录')
        continue
      }
      const h = hash(replay(b, seed, trace, entry))
      if (h !== hash(g)) {
        problems.push('同一组输入无法复现')
        continue
      }
      proofs.push(style + '/' + seed + '/' + h)
      clears++
      for (const i of g.closed) pathsSeen.add(i)
      story.add(g.result)
      if (splitRoad(b)) roads.add(g.port ? '星落港' : '回音栈道')
      if (doubleShore(b) && style !== 'trader') {
        const carry = nextEntry(g, style)
        if (!carry) continue
        const next = drive(b, seed + 97, style, carry, true)
        runs++
        if (!pass(next.game)) continue
        const signature = hash(replay(b, seed + 97, next.trace, carry))
        if (signature !== hash(next.game)) {
          problems.push('再战按键无法复现')
          continue
        }
        proofs.push('return/' + style + '/' + (seed + 97) + '/' + signature)
        clears++
        story.add(next.game.result)
        if (next.game.visited.includes('post') && next.game.port !== g.port)
          mail.add(next.game.carryMail ? '接信' : '留信')
      }
    }
    // Holding a button, or hitting the action key on a metronome, must not complete the course.
    for (const mask of [1, 2, 4, 8, 16, 32]) {
      const g = create(b, seed, entry)
      for (let t = 0; t < 720 && g.screen === 'play'; t++) tick(g, t % 11 === 0 ? mask : 0)
      runs++
      if (pass(g)) trivial++
    }
  }
  for (let i = 0; i < chapterNames.length; i++) {
    if ((solo && i !== 1) || (!solo && d.story === 'letter' && i === 2)) continue
    if (!pathsSeen.has(i)) problems.push(chapterNames[i] + '缺少完整通关证据')
  }
  if (!solo && b.episode && (encounters.size !== 2 || (b.episode.sequel && reunions.size !== 2)))
    problems.push('借出与保留信物两条路线均需完整通关')
  if (splitRoad(b) && roads.size !== 2) problems.push('星落港和回音栈道必须都有正式通关记录')
  if (doubleShore(b) && mail.size !== 2) problems.push('缺少换岸后接信与留信的两条再战通路')
  if (trivial) problems.push('单键重复可以直接通关')
  if (!solo && d.story !== 'letter' && story.size < 2) problems.push('缺少救援与绕行的双路线证明')
  return {
    ok: problems.length === 0,
    runs,
    clears,
    trivial,
    story: [...story],
    reachable: pathsSeen.size + (roads.size === 2 ? 1 : 0),
    problems,
    proofs,
  }
}
// Fixed pairs from actual gameplay captures. Use one vote per hero, setting and enemy.
type FilmProof = { count: number; hits: number; total: number; percent: number }
const pairs: Record<string, Record<Design['signal'], number[]>> = frames
function calibrated(d: Design, holdout: boolean): FilmProof {
  const groups = new Set<string>()
  for (let i = 0; i < chapterNames.length; i++) {
    if (i === 2 && d.story === 'letter') continue
    for (const port of i === 4 && splitRoad(d) ? [false, true] : [false]) {
      const enemy = creature(d, i, port)
      if (enemy !== 'none') groups.add([Number(holdout), d.hero, scene(d, i, port), enemy].join('.'))
    }
  }
  let hits = 0,
    total = 0,
    count = 0
  for (const group of groups) {
    const [n, t, z] = pairs[group][d.signal]
    hits += n
    total += t
    count += z
  }
  return { hits, total, count, percent: Math.round((hits * 100) / total) }
}
export type Eye = {
  referenceOnly?: true
  film: FilmProof
  readable: number
  patches: number
  percent: number
  tenth: number
  lead: number
  shots: number
}
export function optics(d: Design, holdout = false): Eye {
  const backgrounds = [
    ...new Set(chapterNames.map((_, i) => scene(d, i)).filter((_, i) => i !== 2 || d.story !== 'letter')),
  ]
  if (splitRoad(d)) backgrounds.push('port')
  const values = backgrounds
    .flatMap(key => swatches[key].filter((_, i) => (i % 2 === 1) === holdout))
    .map(hex => {
      const l = luminance(hex)
      return Math.min(edgeContrast(d, l, 'target'), edgeContrast(d, l, 'alarm'))
    })
    .sort((a, b) => a - b)
  const readable = values.filter(x => x >= 3).length
  const lead = Math.min(
    ...[1, 3, 5].map(i => {
      const s = course(d, i)
      return Math.min(s.interval, s.warn + cue(d).preview)
    }),
  )
  return {
    film: calibrated(d, holdout),
    ...(customVisual(d.materials) ? { referenceOnly: true as const } : {}),
    readable,
    patches: values.length,
    percent: Math.round((100 * readable) / values.length),
    tenth: Math.floor(values[Math.floor(values.length * 0.1)] * 100) / 100,
    lead,
    shots: backgrounds.length,
  }
}
export type Row = {
  encounter?: { lent: boolean; reunion: boolean; helped: boolean }
  seed: number
  actor: Approach
  won: boolean
  ending: string
  time: number
  room: number
  damage: number
  falls: number
  skills: number
  gifts: number
  dust: number
  ally: number
  beacon: boolean
  bonus: boolean
  forge: boolean
  returned: boolean
  contract: Game['contract']
  next?: {
    mail?: Verb
    post?: 'accept' | 'leave'
    road?: 'port' | 'bridge'
    time: number
    ending: string
    won: boolean
    gift: string
    control: string
  }
  control: string
  path: number[]
  road?: 'port' | 'bridge'
  payout?: boolean
  witness: string[]
  used: Verb[]
  reason: string
}
export type Metrics = {
  total: number
  played: number
  clears: number
  careful: number
  novice: number
  spam: number
  passes: number
  paths: number
  endings: string[]
  elite: string[]
  bonds: number
  spend: number
  forge: number
  returned: number
  starts: number
  signed: number
  fulfilled: number
  joint: number
  letters: number
  accepts: number
  delivered: number
  distinct: number
  damage: number
  falls: number
  median: number
  frontier: number
  eye: Eye
  proof: Record<Axis, string[]>
  stress?: Stress
  timing?: { hits: number; weak: number; noise: number; link: number }
  seeds: number[]
  sample?: Row[]
  wins: number
}
export const seedsFor = (n: number, holdout: boolean) =>
  Array.from(
    { length: holdout ? 6 : 3 },
    (_, i) => ((Math.max(0, n) * 157 + (holdout ? 73 : 11) + 17 * i) >>> 0) + 101,
  )
export const scripts = (m: Metrics) => m.total + m.starts
function witnesses(g: Game) {
  const s = new Set<string>()
  if (!pass(g)) return []
  const add = (name: string) => s.add(name)
  if (g.d.voyage && g.passages.length === 3) {
    add('双船三段抵达')
    if (g.passages.some(p => p.used)) add('主动变轨')
    if (g.flows.includes('青灯护航')) add('青灯护航')
    if (g.flows.includes('金灯入仓')) add('金灯入仓')
  }
  if (g.d.wind && g.flights.length === 3) add('三段风环连续穿越')
  if (g.d.sigil && g.sigils.length === 3) add('星台三段解法确实生效')
  const by = (kind: string) => g.logs.filter(l => l.kind === kind)
  for (const e of by('skill')) add(e.note)
  if (g.duet) add(g.alternate ? '替换终幕玩法' : '保留终幕玩法')
  if (g.flows.includes('点灯')) add('中途点灯')
  if (
    g.d.stance === 'chase' &&
    by('chain').some(
      x =>
        x.i > 0 &&
        x.note === '反震成功' &&
        by('chain').some(
          y => y.i === x.i && y.note === '反震成功' && x.at > y.at && Math.abs(x.x - y.x) > 146,
        ),
    )
  )
    add('追逐落点')
  if (g.d.path === 'turn') {
    for (const i of g.closed.filter(x => x > 0)) {
      const hit = by('chain').filter(x => x.i === i && /留影|连起/.test(x.note))
      if (
        hit.some(
          (x, j) =>
            j &&
            (x.x - hit[j - 1].x) *
              (i === 4 ||
              (g.duet &&
                i === 5 &&
                g.logs.filter(t => t.at <= x.at && t.i === 5 && t.kind === 'begin').length === 2)
                ? -1
                : 1) <
              -100,
        )
      )
        add('回折连印')
    }
  }
  if (
    g.d.load === 'seal' &&
    g.closed.some(i => by('pick').filter(e => e.i === i && e.note.startsWith('送达')).length > 1)
  )
    add('分批入仓')
  return [...s]
}
export function row(d: Design, seed: number, actor: Approach): Row {
  const { game: g } = drive(d, seed, actor)
  const entry = nextEntry(g, actor)
  let returned = false,
    next: Row['next']
  if (entry) {
    const second = drive(d, seed + 97, actor, entry).game
    returned = pass(second) && second.flows.includes('继承')
    next = {
      ...(second.shore ? { road: second.port ? ('port' as const) : ('bridge' as const) } : {}),
      ...(second.visited.includes('post')
        ? { post: second.carryMail ? ('accept' as const) : ('leave' as const) }
        : {}),
      ...(second.carryMail ? { mail: mailVerb(second) } : {}),
      time: second.t,
      ending: second.result,
      won: returned,
      gift: second.gift,
      control: hash(second),
    }
  }
  return {
    seed,
    actor,
    ...(g.lent === undefined
      ? {}
      : { encounter: { lent: g.lent, reunion: !!g.reunited, helped: !!g.helped } }),
    ...(splitRoad(d) && g.visited.includes('route')
      ? {
          road: g.port ? ('port' as const) : ('bridge' as const),
          payout: g.flows.includes('星港加赠') || g.flows.includes('栈道护幕'),
        }
      : {}),
    contract: g.contract,
    next,
    won: pass(g),
    ending: g.result,
    time: g.t,
    room: g.stage.i,
    damage: g.damage,
    falls: g.falls,
    skills: g.special,
    gifts: g.gifts,
    dust: g.dust,
    ally: g.assists,
    beacon: g.flows.includes('点灯'),
    bonus: g.flows.includes('高台采集'),
    forge: g.upgrade,
    returned,
    control: hash(g),
    path: g.closed,
    witness: witnesses(g),
    used: g.verbs,
    reason: g.reason || (pass(g) ? '' : actor === 'spam' ? '原地单键未通关' : '超时'),
  }
}
export function evaluate(d: Design, round = 0, holdout = false, details = false): Metrics {
  const seeds = seedsFor(round, holdout)
  const data = seeds.flatMap(seed => actors.map(actor => row(d, seed, actor)))
  const active = data.filter(x => x.actor !== 'spam'),
    ok = active.filter(x => x.won)
  const n = (f: (x: Row) => boolean) => ok.filter(f).length
  const unique = <T>(a: T[]) => Array.from(new Set(a))
  const endings = unique(ok.map(x => x.ending)),
    elite = unique(ok.flatMap(x => x.used))
  const eye = optics(d, holdout)
  const proof: Metrics['proof'] = {
    depth: unique(ok.flatMap(x => x.witness)),
    content: [],
    level: [],
    loop: [],
    art: [],
  }
  const paths = unique(ok.map(x => x.path.join('/') + (x.road || ''))).length
  const bonds = n(x => x.gifts > 0),
    spend = n(x => x.skills > 0),
    forge = n(x => x.forge),
    returned = n(x => x.returned)
  const compare = (a: Approach, b: Approach) =>
    seeds.some(seed => {
      const x = ok.find(x => x.seed === seed && x.actor === a),
        y = ok.find(x => x.seed === seed && x.actor === b)
      return !!(
        x &&
        y &&
        x.skills !== y.skills &&
        Math.abs(x.time - y.time) > 45 &&
        (x.dust !== y.dust || x.damage !== y.damage || x.ending !== y.ending)
      )
    })
  const frontier = Number(compare('keeper', 'artist')) + Number(compare('trader', 'sprinter'))
  if (frontier) proof.depth.push('同种子下时间与收益的取舍')
  if (bonds) proof.depth.push('跨关技能生效')
  if (n(x => x.path.includes(2)) && n(x => !x.path.includes(2))) proof.loop.push('救援与绕行')
  if (n(x => x.road === 'port') && n(x => x.road === 'bridge')) {
    proof.level.push('星港与栈道均可通关')
    proof.depth.push('渡口可切换过关机制')
    if (n(x => x.road === 'port' && !!x.payout) && n(x => x.road === 'bridge' && !!x.payout))
      proof.loop.push('星港加赠与栈道护幕')
  }
  if (forge > 0 && forge < ok.length) proof.loop.push('铸铃与保留')
  if (returned) proof.loop.push('继承后再次通关')
  const signed = n(x => x.contract === 'complete' || x.contract === 'failed'),
    fulfilled = n(x => x.contract === 'complete'),
    joint = n(x => x.next?.gift === 'double' && x.returned)
  const letters = n(x => !!x.next?.post),
    accepts = n(x => x.next?.post === 'accept')
  const delivered = n(
    x =>
      x.returned &&
      x.next?.post === 'accept' &&
      x.next.ending === '双岸来信' &&
      x.next.road !== x.road &&
      !!x.next.mail &&
      x.next.mail !== d.main,
  )
  if (delivered) {
    if (!endings.includes('双岸来信')) endings.push('双岸来信')
    proof.depth.push('送信改变首领战玩法')
    if (n(x => x.next?.post === 'leave' && x.returned)) proof.loop.push('跨局换岸后送信或留信')
  }
  if (signed && signed < ok.length && fulfilled) proof.loop.push('押注与保留')
  if (joint) proof.loop.push('工坊回礼生效并通关')
  if (fulfilled) proof.content.push('完成朱弦的委托')
  if (spend && spend < ok.length) proof.loop.push('星砂消耗与积存')
  if (elite.includes('salvage')) proof.loop.push('拾取与入仓')
  proof.content.push(...endings)
  if (n(x => x.ally > 0)) proof.content.push('同伴替身')
  if (ok.length && d.foe === 'both') proof.content.push('定点与横扫交替')
  if (n(x => x.bonus)) proof.level.push('高台星砂')
  if (n(x => x.falls === 0) && d.terrain === 'isles') proof.level.push('断桥无坠落')
  if (n(x => !x.bonus) && n(x => x.bonus)) proof.level.push('上下两路均可通关')
  if (!eye.referenceOnly && eye.percent >= 75) proof.art.push('背景分离达标')
  if (!eye.referenceOnly && eye.film.percent >= 75) proof.art.push('校准镜头中多数预警清晰')
  if (!eye.referenceOnly && eye.tenth >= 5) proof.art.push('暗亮双边')
  if (d.episode) {
    const met = ok.filter(x => x.encounter).map(x => x.encounter!)
    if (new Set(met.map(x => x.lent)).size === 2)
      proof.content.push('借出与保留' + d.episode.keepsake + '均可通关')
    if (new Set(met.filter(x => x.reunion).map(x => x.lent)).size === 2)
      proof.content.push('重逢对白回应了两种旧选择')
    if (new Set(met.filter(x => x.reunion).map(x => x.helped)).size === 2)
      proof.loop.push('重逢时补给与护航都能走通')
  }
  if (d.voyage && ok.length) {
    const used = (key: string) => ok.some(x => x.witness.includes(key))
    if (used('双船三段抵达')) proof.level.push('三次双船航行后通关')
    if (used('主动变轨')) proof.depth.push('改变双船相对位置并到港')
    if (used('金灯入仓') && used('青灯护航')) {
      proof.depth.push('不同操舵策略均可过关')
      proof.loop.push('金灯换星砂与青灯换护幕均可通关')
    }
  }
  let timing: Metrics['timing']
  if (d.wind) {
    const w = d.wind
    const m = flightStudy(w)
    const shifts = holdout ? [-8, -4, -1, 1, 4, 8] : [-9, -6, -3, 3, 6, 9]
    const hits = w.routes.map((r, i) => shifts.filter(n => replayFlight(w, i, r.plan, n).done).length)
    timing = {
      hits: hits.reduce((n, x) => n + x, 0),
      weak: hits.filter(n => n < 2).length,
      link: m.link,
      noise: m.noise,
    }
    if (ok.length) {
      if (m.link >= 2) proof.depth.push('至少两段原航线依赖连招')
      if (!timing.weak && timing.hits >= 12) proof.depth.push('三段发力容许提前或延后')
      if (m.adapt > m.hasty && m.adapt > m.noise) proof.depth.push('观察风环比连续起跳和随机行动更有效')
    }
  }
  const check = d.sigil ? stress(d.sigil.logic, holdout, round) : undefined
  if (check && ok.length) {
    if (check.deep >= 3) proof.depth.push('新布局需要组合两项星术的最短解')
    if (check.goal + check.pair > 0 && check.goal !== check.pair)
      proof.depth.push('新布局两种决策策略表现不同')
    if (check.solvable - check.low >= 8) proof.depth.push('至少八个新布局可用多步通过')
  }
  const sorted = ok.map(x => x.time).sort((x, y) => x - y)
  return {
    ...(check ? { stress: check } : {}),
    ...(timing ? { timing } : {}),
    total: data.length,
    played: active.length,
    clears: ok.length,
    passes: Math.round((ok.length * 100) / active.length),
    careful: n(x => x.actor === 'keeper'),
    novice: n(x => x.actor === 'rookie'),
    spam: data.filter(x => x.actor === 'spam' && x.won).length,
    paths,
    endings,
    elite,
    bonds,
    spend,
    forge,
    returned,
    signed,
    fulfilled,
    joint,
    letters,
    accepts,
    delivered,
    starts: d.cycle === 'return' ? ok.length : 0,
    distinct: unique(
      ok.map(x => x.witness.join(',') + '-' + x.ending + '-' + x.forge + '-' + x.contract + (x.road || '')),
    ).length,
    damage: active.reduce((s, r) => s + r.damage, 0),
    falls: active.reduce((s, r) => s + r.falls, 0),
    median: sorted[Math.floor(sorted.length / 2)] || 0,
    frontier,
    eye,
    proof,
    seeds,
    sample: details ? data : undefined,
    wins: axisList.reduce((n, k) => n + proof[k].length, 0),
  }
}
export const measured = (m: Metrics, axis: Axis) =>
  axis === 'art' ? m.eye.film.percent : m.proof[axis].length
export function unit(k: Axis) {
  return k === 'art' ? '%' : ' 项'
}
export const meaning = {
  depth: '通关时实际用过的招式与取舍',
  loop: '通关后能证实的资源或再玩路径',
  content: '实际触发的结局、同伴与敌人事件',
  level: '实际走通的路径特征',
  art: '按主角、场景和敌人匹配固定实机镜头。显示与隐去预警时，轮廓截面达到 3 倍亮度对比的比例。',
}
export function auditText(m: Metrics) {
  return (
    m.clears +
    '/' +
    m.played +
    ' 局通关 · ' +
    m.endings.length +
    ' 个结局 · ' +
    (m.eye.referenceOnly ? '自定义画面待实机复检' : '预警轮廓 ' + m.eye.film.percent + '%')
  )
}
export const actName = (actor: Approach) => approaches[actor]
export const pathsText = (m: Metrics) => m.elite.map(k => playbooks[k as Verb].short).join('、')
export type Feedback = {
  axis: Axis | 'like'
  note: string
  at: number
  d: Design
  seed: number
  keys: string
  entry: Entry
  end: string
  won: boolean
}
export function recording(
  g: Game,
  trace: number[],
  entry: Entry,
  axis: Feedback['axis'],
  note: string,
): Feedback {
  const keys = encode(trace)
  return { axis, note, at: Date.now(), d: g.d, seed: g.seed, keys, entry, end: hash(g), won: pass(g) }
}
// A regular clear and a complete replay with inherited bonuses are different forms of evidence.
export function firstRun(e: Entry) {
  return !e.shore && !e.solo && !e.room && !e.lap && !e.seals && (!e.gift || e.gift === 'none')
}
export function freshClear(r: Feedback, d: Design) {
  return firstRun(r.entry) && r.won && fingerprint(r.d) === fingerprint(d) && verifyRecord(r)
}
export function verifyRecord(r: Feedback) {
  if (!r.keys || r.keys.length > maxTime || !validTrace(r.d, r.keys)) return false
  const g = replay(r.d, r.seed, decode(r.keys), r.entry)
  return g.t === r.keys.length && r.end === hash(g) && r.won === pass(g)
}
