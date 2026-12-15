import {
  type Logic,
  type Layout,
  type Sigil,
  type Arena,
  type Clause,
  type Target,
  type Clock,
  type Guard,
  type Effect,
  checkLogic,
  checkSigil,
  shape,
  shortcut,
  targets,
  validRule,
  multi,
  guards,
  objective,
  initial,
} from '../tide/sigil.ts'
import { findPath } from '../tide/seek.ts'
import { type Intent, checkIntent, picker, propose, fits, signatureFeatures, motifs } from './intent.ts'
import { ablate, coverage, behaviouralID, distance, scripts } from './trial.ts'

import { fixedEdit } from './flightLab.ts'
import { type Aim, aimFor, verifyAim, preference } from './experience.ts'
export type Search = {
  draws: number
  examined: number
  imitations: number
  inert: number
  limits: number
  trivial: number
  solutions: number
  admitted: number
  survived: number
}
export type Lab = {
  aim?: Aim
  intent: Intent
  seed: number
  generation: number
  brief: string
  options: Sigil[]
  stats: Search
  source: 'local' | 'astra' | 'joint' | 'manual'
  parent?: Sigil
}
export type Ask = {
  wide?: boolean
  aim?: Aim
  intent: Intent
  seed: number
  generation: number
  brief: string
  prior?: Sigil
  external?: Logic[]
  exclude?: Logic[]
}
type Entry = { s: Sigil; ext: boolean; value: number }
type Scene = { a: Arena; causes: number[] }
function board(l: Logic, i: Intent, n: number, seed: number): Layout {
  const { random, pick } = picker(seed)
  const hero = pick([0, 1, 2, 3, 4, 5, 6])
  const other = Array.from({ length: 7 }, (_, k) => k).filter(x => x !== hero)
  const ally = pick(other)
  const dock = pick(other.filter(x => x !== ally))
  const mask = (count: number) => {
    const xs = [0, 1, 2, 3, 4, 5, 6]
    let m = 0
    for (let j = 0; j < count; j++) m |= 1 << xs.splice(Math.floor(random() * xs.length), 1)[0]
    return m
  }
  const need = 2 + (n % 3 === 2 && i.pace !== 'gentle' ? 1 : 0)
  const harvest = l.goals.includes('harvest')
  const marks = mask(2 + (n % 2 === 1 ? 1 : 0) + (i.pace === 'sharp' && n % 3 === 1 ? 1 : 0))
  const lit = harvest
    ? mask(1 + (n % 4))
    : n % 3 === 1
      ? 0
      : mask(1 + (n % 2)) & (~marks | (n % 5 === 1 || l.goals.includes('exact') ? 127 : 0))
  return { hero, ally, dock, lit, need, marks }
}
const addressable = (path: string) => /[JK]/.test(path) && new Set(path).size >= 2
const duplicate = (a: Arena, b: Arena) =>
  a.hero === b.hero &&
  a.ally === b.ally &&
  a.dock === b.dock &&
  a.marks === b.marks &&
  a.lit === b.lit &&
  a.need === b.need
function nameFor(l: Logic) {
  const m = signatureFeatures(l)
  if (m.includes('follow') && m.includes('exchange') && m.includes('light')) {
    const main = l.rules.find(x => x[2] === 'light')?.[3]
    return main === 'mirror' || main === 'opposite'
      ? '镜海引渡'
      : main === 'wings'
        ? '涟漪双生'
        : main === 'ally'
          ? '迟影点灯'
          : main === 'pair'
            ? '双星共振'
            : m.includes('pulse')
              ? '踏潮明灭'
              : '留光换影'
  }
  const first = m.includes('follow')
    ? '迟影'
    : m.includes('pulse')
      ? '潮拍'
      : m.includes('spread')
        ? '涟漪'
        : m.includes('mirror')
          ? '镜海'
          : m.includes('step')
            ? '踏云'
            : m.includes('bond')
              ? '双星'
              : m.includes('exact')
                ? '孤月'
                : '星栈'
  const second = m.includes('exchange')
    ? '易位'
    : m.includes('jump')
      ? '折跃'
      : m.includes('draw')
        ? '引渡'
        : m.includes('repel')
          ? '推舟'
          : m.includes('harvest')
            ? '采辉'
            : m.includes('transport')
              ? '浮灯'
              : m.includes('flip')
                ? '明灭'
                : m.includes('meet')
                  ? '重逢'
                  : m.includes('light')
                    ? '流光'
                    : '归航'
  return first + ' · ' + second
}
const create = (l: Logic, rooms: Arena[]): Sigil => ({ version: 1, name: nameFor(l), logic: l, rooms })
function design(l: Logic, i: Intent, seed: number, stats: Search) {
  const options: Scene[] = []
  const { random } = picker(seed)
  const gentle = i.pace === 'gentle'
  const sharp = i.pace === 'sharp'
  const min = sharp ? 4 : 3
  const span = gentle ? 6 : sharp ? 2 : 4
  const possible = new Set<number>()
  const cap = l.rules.some(x => x[3] === 'past' || x[2] === 'repeat') ? 1450 : 1100
  for (let j = 0; j < 16; j++) {
    const layout = board(l, i, j, Math.floor(random() * 4294967296))
    if (objective(l, layout, initial(layout))) continue
    const route = findPath(l, layout, gentle ? 8 : sharp ? 13 : 11, cap)
    if (route.stopped) {
      stats.limits++
      continue
    }
    if (!route.path) continue
    stats.solutions++
    const len = route.path.length
    const a = { ...layout, witness: route.path, limit: len + span }
    if (len < min || !addressable(route.path) || shortcut(l, a, a.limit)) {
      stats.trivial++
      continue
    }
    const causes = ablate(l, a, a.witness)
    if (!causes.some(x => x) || options.some(o => duplicate(a, o.a) || a.witness === o.a.witness)) continue
    causes.forEach((k, j) => {
      if (k) possible.add(j)
    })
    options.push({ a, causes })
    if (options.length >= 5 && possible.size === l.rules.length) break
  }
  if (options.length < 3 || possible.size < l.rules.length) {
    stats.inert++
    return
  }
  let best = -1,
    rooms: Arena[] = []
  for (let x = 0; x < options.length - 2; x++)
    for (let y = x + 1; y < options.length - 1; y++)
      for (let z = y + 1; z < options.length; z++) {
        const set = [options[x], options[y], options[z]]
        if (l.rules.some((_, j) => !set.some(o => o.causes[j]))) continue
        const sorted = set.map(o => o.a).sort((a, b) => a.witness.length - b.witness.length)
        const steps = sorted.map(a => a.witness.length)
        const target = gentle ? 3 : sharp ? 6 : 4
        const quality =
          12 +
          set.reduce((sum, o) => sum + o.causes.filter(Boolean).length, 0) +
          new Set(steps).size * 2 +
          new Set(sorted.map(a => a.witness[0])).size -
          Math.abs(steps[0] - target) -
          Math.abs(steps[2] - (target + 3)) +
          (steps[2] > steps[0] ? 2 : 0)
        if (quality > best) {
          best = quality
          rooms = sorted
        }
      }
  if (!rooms.length) {
    stats.inert++
    return
  }
  const s = create(l, rooms)
  checkSigil(s)
  return s
}
// Mutations change timing, conditions, targets, relative order or an entire clause.
// Every descendant has to solve its own boards; ancestry conveys no approval.
export function mutate(base: Logic, seed: number, donor?: Logic): Logic {
  const { pick, random } = picker(seed)
  const rules: Clause[] = base.rules.map(x => [...x])
  const index = Math.floor(random() * rules.length)
  const clause = rules[index]
  const move = Math.floor(random() * 7)
  const primary = clause[0] === 'J' || clause[0] === 'K'
  if (move === 0 && donor) {
    const c = pick(donor.rules)
    rules[index] = [primary ? clause[0] : c[0], c[1], c[2], c[3]]
  } else if (move === 1 && multi(clause[2]))
    clause[2] = pick<Effect>(['light', 'flip', 'clear', 'absorb'].filter(k => k !== clause[2]) as Effect[])
  else if (move === 2 && rules.length < 5) {
    rules.push([
      pick<Clock>(['J', 'K', 'walk', 'even', 'third', 'after']),
      pick(guards),
      pick<Effect>(['light', 'flip', 'clear', 'absorb', 'call', 'draw', 'warp']),
      pick<Target>(['me', 'ally', 'mirror', 'past', 'pair', 'wings']),
    ])
    if (!validRule(rules.at(-1)!)) rules[rules.length - 1][3] = 'mirror'
  } else if (move === 3 && !primary) clause[0] = pick<Clock>(['walk', 'even', 'third', 'after', 'K', 'J'])
  else if (move === 4 && !primary && rules.length > 2) rules.splice(index, 1)
  else if (move === 5 && rules.length > 2) {
    const c = rules.splice(index, 1)[0]
    rules.splice(Math.floor(random() * (rules.length + 1)), 0, c)
  } else {
    const places = targets.filter(t => validRule([clause[0], clause[1], clause[2], t]) && t !== clause[3])
    if ((move === 0 || move === 6 || random() < 0.56) && places.length) clause[3] = pick(places)
    else clause[1] = pick<Guard>(guards.filter(g => g !== clause[1]))
  }
  return { delay: base.delay, goals: base.goals.slice(), rules }
}
export function recertify(base: Sigil, l: Logic, cap = 3000): Sigil | undefined {
  try {
    checkLogic(l)
  } catch {
    return
  }
  const rooms: Arena[] = []
  for (const a of base.rooms) {
    const route = findPath(l, a, a.limit, cap)
    if (!addressable(route.path) || route.path.length < 3 || shortcut(l, a, a.limit)) return
    rooms.push({ ...a, witness: route.path })
  }
  const s = create(l, rooms)
  if (!coverage(s).every(x => x > 0)) return
  checkSigil(s)
  return s
}
export function merit(s: Sigil, i: Intent) {
  const pace = i.pace === 'gentle' ? 0.65 : i.pace === 'sharp' ? 0.25 : 0.45
  const score = scripts(s, 4)
  const avg = (score.goal + score.lantern) / (2 * score.tries)
  const steps = s.rooms.map(a => a.witness.length)
  const complexity = s.logic.rules.length
  const teaching = (steps[0] < steps[2] ? 4 : 0) + new Set(steps).size
  const spread = Math.min(3, Math.abs(score.goal - score.lantern))
  return Math.round(
    48 +
      teaching +
      spread +
      Math.min(
        7,
        coverage(s).reduce((a, b) => a + b, 0),
      ) -
      Math.abs(avg - pace) * 23 -
      score.wander * 2 -
      complexity * (i.pace === 'gentle' ? 3 : 1),
  )
}
const initialStats = (): Search => ({
  draws: 0,
  examined: 0,
  imitations: 0,
  inert: 0,
  limits: 0,
  trivial: 0,
  solutions: 0,
  admitted: 0,
  survived: 0,
})
export function* search(input: Ask): Generator<Search, Lab, void> {
  const { intent: i, seed, generation, brief, prior, external = [], exclude = [] } = input
  checkIntent(i)
  const aim = input.aim ?? aimFor(brief)
  if (aim.length) verifyAim(aim)
  const wide = !!(aim.length || input.wide)
  const stats = initialStats()
  if (prior && fixedEdit(brief)) {
    // A narrow edit never falls through to an unconstrained mutation.
    const n = brief.match(/([一二两三123])\s*(?:拍|步)/)?.[1]
    if (!n || !/(?:慢|跟随|落后|延时|延迟)/.test(brief) || !signatureFeatures(prior.logic).includes('follow'))
      throw Error('我可以锁住星台和其他规则，只改已有的跟随延迟。其他单项调整请在实验室里修改对应的规则。')
    const delay = Number(n) || { 一: 1, 二: 2, 两: 2, 三: 3 }[n] || 0
    if (delay === prior.logic.delay) throw Error('这个方案已经延迟 ' + delay + ' 步，其他规则保持不变。')
    const logic = { ...prior.logic, delay }
    const item = fits(logic, i) && recertify(prior, logic, 9000)
    if (!item)
      throw Error('只改延迟后，这三关没有全部通过验证。已保留原方案。去掉「只改」，我会一起调整关卡和规则。')
    return {
      intent: i,
      seed,
      generation,
      brief,
      options: [item],
      stats: { ...stats, examined: 1, draws: 1, admitted: 1, survived: 1, solutions: 3 },
      source: 'manual',
      parent: prior,
      ...(aim.length ? { aim } : {}),
    }
  }
  const { random, pick } = picker(seed)
  const next = () => Math.floor(random() * 4294967296)
  const archive = [...exclude, ...(prior ? [prior.logic] : [])]
  const known = new Set(archive.map(shape)),
    behaviour = new Set(archive.map(behaviouralID))
  const parents: Logic[] = [],
    pool: Entry[] = []
  for (let j = 0; j < 110; j++) {
    const ext = j < external.length
    const ancestor = prior && j % 3 === 1 ? prior.logic : parents.length && j % 5 === 3 ? pick(parents) : null
    const l = ext
      ? external[j]
      : ancestor
        ? mutate({ ...ancestor, delay: i.delay }, next(), pick(parents))
        : propose(i, next(), j)
    stats.draws++
    if (!l) continue
    try {
      checkLogic(l)
    } catch {
      continue
    }
    if (!fits(l, i)) continue
    if (known.has(shape(l))) continue
    known.add(shape(l))
    if (behaviour.has(behaviouralID(l))) {
      stats.imitations++
      continue
    }
    behaviour.add(behaviouralID(l))
    if (!parents.length || parents.length < 12) parents.push(l)
    stats.examined++
    const s =
      prior && ancestor === prior.logic
        ? recertify(prior, l) || design(l, i, next(), stats)
        : design(l, i, next(), stats)
    if (s) {
      stats.admitted++
      const value = merit(s, i) + preference(s, aim)
      pool.push({ s, ext, value })
      parents.push(l)
    }
    yield { ...stats }
    if (
      (pool.length >= (wide ? 9 : 5) && stats.examined >= (wide ? 17 : 10)) ||
      (stats.examined >= 23 && pool.length >= 3) ||
      stats.examined >= 43
    )
      break
  }
  const finalists: Entry[] = []
  while (pool.length && finalists.length < 3) {
    const seen = archive.concat(finalists.map(x => x.s.logic))
    const far = (l: Logic) => Math.min(100, ...seen.map(other => distance(l, other)))
    const score = (e: Entry) => e.value + (e.ext ? 6 : 0) + far(e.s.logic) * 0.34
    pool.sort((a, b) => score(b) - score(a))
    const item = pool.shift()!
    if (far(item.s.logic) < 5) {
      stats.imitations++
      continue
    }
    if (finalists.some(f => f.s.name === item.s.name)) {
      const tails = ['', ' · 月', ' · 星']
      item.s.name += tails[finalists.length]
    }
    finalists.push(item)
  }
  stats.survived = finalists.length
  const source =
    finalists.every(k => k.ext) && finalists.length ? 'astra' : finalists.some(k => k.ext) ? 'joint' : 'local'
  return {
    ...(aim.length ? { aim } : {}),
    intent: i,
    seed,
    generation,
    brief,
    options: finalists.map(o => o.s),
    source,
    stats,
    ...(prior ? { parent: prior } : {}),
  }
}
export function synthesize(a: Ask) {
  const it = search(a)
  let r = it.next()
  while (!r.done) r = it.next()
  return r.value
}
export function reason(i: Intent) {
  if (i.want.filter(k => ['light', 'harvest', 'transport', 'meet', 'exact', 'reach'].includes(k)).length > 3)
    return '一次最多验证三个胜利条件。可以把另一个目标留给下一段。'
  if (i.want.some(x => i.avoid.includes(x))) return '有互相冲突的要求，请先放开其中一项。'
  return (
    '本轮没找到符合' +
    (i.want.length ? '「' + i.want.map(k => motifs[k]).join('、') + '」' : '要求') +
    '且所有规则都起作用的三关。可以让我换一批搜索，或去掉一项限制。'
  )
}
export function checkLab(b: Lab) {
  if (
    !b ||
    !Number.isInteger(b.generation) ||
    b.generation < 1 ||
    b.generation > 99999 ||
    !Number.isInteger(b.seed) ||
    b.seed < 0 ||
    b.seed > 4294967295 ||
    typeof b.brief !== 'string' ||
    b.brief.length > 1200 ||
    !['local', 'joint', 'astra', 'manual'].includes(b.source) ||
    !Array.isArray(b.options) ||
    b.options.length < 1 ||
    b.options.length > 3
  )
    throw Error('生成记录格式无效。')
  checkIntent(b.intent)
  verifyAim(b.aim)
  if (b.parent) checkSigil(b.parent)
  const stats = initialStats()
  if (
    !b.stats ||
    Object.keys(stats).some(
      k =>
        !Number.isInteger(b.stats[k as keyof Search]) ||
        b.stats[k as keyof Search] < 0 ||
        b.stats[k as keyof Search] > 5000,
    ) ||
    b.stats.survived !== b.options.length
  )
    throw Error('规则搜索记录无效。')
  for (const s of b.options) {
    checkSigil(s)
    if (!fits(s.logic, b.intent) || coverage(s).some(x => !x)) throw Error('玩法未通过约束或删条复验。')
  }
  if (new Set(b.options.map(s => behaviouralID(s.logic))).size !== b.options.length)
    throw Error('提案行为重复。')
}

export function challengers(s: Sigil, i: Intent, seed: number) {
  const next = picker(seed)
  const list: { s: Sigil; score: number }[] = []
  const known = new Set([behaviouralID(s.logic)])
  for (let z = 0; z < 50 && list.length < 5; z++) {
    const child = mutate(s.logic, Math.floor(next.random() * 4294967296))
    try {
      checkLogic(child)
    } catch {
      continue
    }
    if (!fits(child, i) || known.has(behaviouralID(child)) || distance(child, s.logic) < 5) continue
    known.add(behaviouralID(child))
    const f = recertify(s, child, 1650)
    if (!f || f.rooms.every((a, j) => a.witness === s.rooms[j].witness)) continue
    list.push({ s: f, score: merit(f, i) })
  }
  return list
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map(x => x.s)
}
