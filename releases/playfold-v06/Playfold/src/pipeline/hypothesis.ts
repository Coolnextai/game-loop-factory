// Evidence creates questions. Only a controlled playtest can supply a preference.
import { weaveName } from '../tide/weave.ts'
import { isolatedWeave, voyageStudy, maneuvers, sameSea, type Voyage } from '../tide/voyage.ts'
import { type TestPair } from '../tide/survey.ts'
import { type Design, withWind, withSigil, fingerprint, difference } from '../tide/design.ts'
import {
  type Logic,
  type Clause,
  type Sigil,
  clocks,
  guards,
  effects,
  targets,
  validRule,
  whenWords,
  effectText,
  describe,
  shape,
} from '../tide/sigil.ts'
import { type Wind, structure, trackShape } from '../tide/wind.ts'
import { solveCourse, flightDiff, flightStudy } from '../tide/aerobatics.ts'
import { type Line, writeEvent } from './line.ts'
import { fits, type Intent } from './intent.ts'
import { slots, branchNames, obeyAir, type AirIntent } from './flightLab.ts'
import { recertify } from './synthesize.ts'
import { investigate, distance } from './trial.ts'
import { judge, pairReviews } from './enjoy.ts'
import { originalLayouts } from './experiments.ts'
type Opinion = ReturnType<typeof judge>
export type Protocol = { left: string; right: string; at: number }
const axisWords = { source: '蓄风方式', impulse: '空中动作', trigger: '连招时机', link: '连招效果' }
const actions = ['触发时机', '生效条件', '动作效果', '作用位置']
export function singleFactor(pair: TestPair) {
  const { a, b } = pair
  if (difference(a, b).length !== 1) return
  if (a.voyage && b.voyage && isolatedWeave(a.voyage, b.voyage))
    return {
      name: '双船联动',
      left: a.voyage.weave ? weaveName(a.voyage.weave) : '仅基础变轨',
      right: b.voyage.weave ? weaveName(b.voyage.weave) : '仅基础变轨',
    }
  if (
    a.voyage &&
    b.voyage &&
    a.voyage.motion === b.voyage.motion &&
    sameSea(a.voyage, b.voyage) &&
    a.voyage.special !== b.voyage.special
  ) {
    return { name: '变轨技能', left: maneuvers[a.voyage.special], right: maneuvers[b.voyage.special] }
  }
  if (a.wind && b.wind && trackShape(a.wind) === trackShape(b.wind)) {
    const l = a.wind.law,
      r = b.wind.law
    const keys = slots.filter(k => l[k] !== r[k])
    if (keys.length !== 1) return
    const k = keys[0],
      text = branchNames[k] as Record<string, string>
    return { name: axisWords[k], left: text[l[k]], right: text[r[k]] }
  }
  if (!a.sigil || !b.sigil || originalLayouts(a.sigil) !== originalLayouts(b.sigil)) return
  const x = a.sigil.logic,
    y = b.sigil.logic
  if (x.rules.length !== y.rules.length || JSON.stringify(x.goals) !== JSON.stringify(y.goals)) return
  if (x.delay !== y.delay)
    return JSON.stringify(x.rules) === JSON.stringify(y.rules)
      ? { name: '跟随延迟', left: x.delay + ' 步', right: y.delay + ' 步' }
      : undefined
  const delta = x.rules.flatMap((c, i) => c.flatMap((v, k) => (y.rules[i][k] === v ? [] : [{ i, k }])))
  if (delta.length !== 1) return
  const { i, k } = delta[0]
  const label = (l: Logic) => whenWords[l.rules[i][0]] + '　' + effectText(l.rules[i], l.delay)
  return { name: actions[k], left: label(x), right: label(y) }
}
export function hypothesis(pair: TestPair, r: Opinion) {
  const factor = singleFactor(pair)
  const [a, b] = [pair.a, pair.b]
  const change = factor
    ? '只改' + factor.name + '。左版「' + factor.left + '」，右版「' + factor.right + '」。'
    : ''
  const complete = r.call === 'a' || r.call === 'b'
  let signal = '',
    question = ''
  if (a.voyage && b.voyage) {
    const x = voyageStudy(a.voyage),
      y = voyageStudy(b.voyage)
    signal =
      '三段航线合计，左版有 ' +
      x.openings +
      ' 种可行开局，右版 ' +
      y.openings +
      ' 种。偏离解法一步仍能到港的比例分别为 ' +
      x.rate +
      '% 和 ' +
      y.rate +
      '%。'
    question = factor
      ? '哪种变轨能让人主动改道，并愿意再试一次？'
      : '不同操舵法和航图一起变化，哪版更让人想试试另一种奖励？'
  } else if (a.wind && b.wind) {
    const x = flightStudy(a.wind),
      y = flightStudy(b.wind)
    if (x.noise >= x.adapt || y.noise >= y.adapt || Math.abs(x.noise - y.noise) >= 4) {
      signal =
        '观察位置再发力，左版通过 ' +
        x.adapt +
        ' 次，右版 ' +
        y.adapt +
        ' 次。随机操作分别通过 ' +
        x.noise +
        '、' +
        y.noise +
        ' 次。'
      question = '更需要看准时机的动作，会让人更想练习，还是会增加求助？'
    } else {
      signal = '发力偏移后，左版通过 ' + x.risk + ' / 18，右版 ' + y.risk + ' / 18。'
      question =
        x.risk === y.risk
          ? '时机测试打平，换一种操作后玩家的再玩意愿也一样吗？'
          : '容错较大的一版会让玩家更愿意再来一局，还是少了掌握动作的成就感？'
    }
  } else if (a.sigil && b.sigil) {
    const x = investigate(a.sigil),
      y = investigate(b.sigil)
    if (x.goal !== y.goal || x.lantern !== y.lantern) {
      signal =
        x.goal !== y.goal
          ? '只追当前目标的策略，左版通过 ' + x.goal + ' / 18，右版 ' + y.goal + ' / 18。'
          : '先靠近同伴的策略，左版通过 ' + x.lantern + ' / 18，右版 ' + y.lantern + ' / 18。'
      question = '玩家会更喜欢一眼能看懂的解法，还是愿意为一次巧妙的配合多试几步？'
    } else {
      signal =
        '六个决策点中，左版有 ' + x.branches + ' 个至少能用两种动作继续过关，右版有 ' + y.branches + ' 个。'
      question =
        x.branches === y.branches
          ? '分支数相同，哪版更能让玩家感到自己的选择有用？'
          : '多一条能走通的路，会让玩家更想探索，还是更难看清目标？'
    }
  }
  if (!signal) return
  const evidence =
    r.n >= 4 && r.a.struggle + r.a.stuck + r.b.struggle + r.b.stuck > 1
      ? '答卷中左版有 ' +
        (r.a.struggle + r.a.stuck) +
        ' 份反复卡关或求助，右版有 ' +
        (r.b.struggle + r.b.stuck) +
        ' 份。'
      : ''
  const watch = complete
    ? '下一步复验通路和已保存的玩家操作。'
    : r.call === 'mixed'
      ? '先拆开顺序、卡关与加玩结果，再换一组玩家复测。'
      : '盲测时同时看乐趣偏好、自愿加玩和卡关情况。'
  return { factor, change, signal, evidence, question, watch }
}
function* airEdits(base: Wind, i?: AirIntent) {
  for (const k of ['link', 'trigger', 'impulse', 'source'] as const) {
    for (const v of Object.keys(branchNames[k])) {
      const l = { ...base.law, [k]: v }
      if (structure(l) === structure(base.law) || (i && !obeyAir(l, i))) continue
      const w = solveCourse(l, base.routes)
      if (w && flightDiff(l, base.law) >= 2) yield w
    }
  }
}
function* boardEdits(s: Sigil, wish?: Intent) {
  const base = s.logic
  const seen = new Set([shape(base)])
  for (let i = 0; i < base.rules.length; i++) {
    for (const k of [3, 1, 2, 0]) {
      for (const v of [clocks, guards, effects, targets][k]) {
        const l: Logic = { ...base, rules: base.rules.map(c => [...c] as Clause) }
        l.rules[i][k] = v
        if (!validRule(l.rules[i]) || seen.has(shape(l)) || (wish && !fits(l, wish))) continue
        seen.add(shape(l))
        if (distance(l, base) < 5) continue
        const candidate = recertify(s, l, 3600)
        if (!candidate || candidate.rooms.every((r, i) => r.witness === s.rooms[i].witness)) continue
        if (describe(l).join('|') === describe(base).join('|')) continue
        yield candidate
      }
    }
  }
}
export function designControl(p: Line, d: Design, exclusions: string[] = []) {
  const choices: { d: Design; value: number }[] = []
  const previous = new Set([
    ...exclusions,
    ...(p.protocols || []).filter(x => x.left === fingerprint(d)).map(x => x.right),
  ])
  const add = (b: Design, value: number) => {
    if (!previous.has(fingerprint(b)) && singleFactor({ a: d, b })) choices.push({ d: b, value })
  }
  const reports = (p.contrasts || [])
    .filter(o => fingerprint(o) !== fingerprint(d))
    .map(o => judge(pairReviews(p, { a: d, b: o })))
  const friction = reports.some(r => r.n >= 4 && r.a.stuck + r.a.struggle >= Math.max(2, r.n * 0.35))
  if (d.voyage) {
    const x = voyageStudy(d.voyage)
    for (const special of Object.keys(maneuvers) as Voyage['special'][]) {
      if (special === d.voyage.special) continue
      const b = { ...d.voyage, special },
        y = voyageStudy(b)
      const delta = y.rate - x.rate
      add({ ...d, voyage: b }, (friction ? delta : Math.abs(delta)) + Math.abs(y.special - x.special) / 8)
    }
  }
  if (d.wind) {
    const x = flightStudy(d.wind)
    const i = p.air?.intent
    for (const w of airEdits(d.wind, i && obeyAir(d.wind.law, i) ? i : undefined)) {
      const y = flightStudy(w)
      if (y.rooms.some(k => !k.hits) || y.risk < Math.min(9, x.risk - 3)) continue
      const timing = friction ? (y.risk - x.risk) * 2 : Math.abs(y.risk - x.risk) * 0.65
      const value =
        timing + (y.adapt - y.noise) - (x.adapt - x.noise) + y.link - 2 * Math.max(0, y.noise - x.noise)
      add(withWind(d, w), value)
    }
  }
  if (d.sigil) {
    const x = investigate(d.sigil)
    const i = p.lab?.intent
    for (const o of boardEdits(d.sigil, i && fits(d.sigil.logic, i) ? i : undefined)) {
      const y = investigate(o)
      if (y.shortest.includes(0) || y.wander > Math.max(x.wander + 2, 6)) continue
      const routeVar = Math.abs(y.goal - y.lantern)
      const value =
        (friction ? 2 : 0.7) * (y.goal - x.goal) +
        0.5 * (y.lantern - x.lantern) +
        0.28 * routeVar +
        1.2 * (y.branches - x.branches) -
        1.6 * Math.max(0, y.wander - x.wander) -
        y.unknown
      add(withSigil(d, o), value)
      if (choices.length >= 14) break
    }
  }
  return choices.sort((a, b) => b.value - a.value)[0]?.d
}
export function recordControl(p: Line, pair: TestPair, at = Date.now()) {
  if (p.job) throw Error('主线制作中，请先等待本轮完成。')
  const factor = singleFactor(pair)
  if (!factor) throw Error('这两版没有形成单项对照。')
  const left = fingerprint(pair.a),
    right = fingerprint(pair.b)
  const refs = p.contrasts || []
  const known = new Set(refs.map(fingerprint))
  const extra = [pair.a, pair.b].filter(o => !known.has(fingerprint(o)))
  if (refs.length + extra.length > 720) throw Error('已达到保存的对照版本上限。')
  const protocols = [
    { left, right, at },
    ...(p.protocols || []).filter(x => x.left !== left || x.right !== right),
  ].slice(0, 32)
  const next = { ...p, contrasts: [...refs, ...extra], protocols }
  return writeEvent(
    next,
    ['trial'],
    '设计师创建单项实验',
    '保持关卡和主线，修改' + factor.name + '。' + factor.left + ' → ' + factor.right + '。',
    at,
  )
}
