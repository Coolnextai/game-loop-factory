import { isolatedWeave, sameSea, currents, maneuvers } from '../tide/voyage.ts'
import { type Line, type ReviewFocus } from './line.ts'
import { offersOf, activeLab } from './concepts.ts'
import { flightDiff, solveCourse } from '../tide/aerobatics.ts'
import { trackShape } from '../tide/wind.ts'
import { type Design, withWind, withSigil, plain, fingerprint, difference } from '../tide/design.ts'
import { type TestPair } from '../tide/survey.ts'
import { ver } from '../canvas/flow.ts'
import { letter } from './concepts.ts'
import { recertify } from './synthesize.ts'
import { distance, investigate, stress } from './trial.ts'
import { type Sigil } from '../tide/sigil.ts'
export type PlayOption = { key: string; title: string; d: Design }
export function testsOf(p: Line) {
  const choices: PlayOption[] = []
  const add = (d: Design, title: string) => {
    const key = fingerprint(d)
    if (choices.some(o => o.key === key)) return
    choices.push({ title, key, d })
  }
  for (const [i, o] of offersOf(p).entries()) add(o.d, letter(i) + ' · ' + o.name)
  if (p.d.voyage) add(plain(p.d), '对照 · 不含双船航行')
  if (p.air?.parent) add(withWind(p.d, p.air.parent), '上一轮 · ' + p.air.parent.name)
  if (p.d.wind) add(p.d, '主线 · ' + p.d.wind.name)
  if (p.air) add(plain(p.d), '对照 · 不含风环')
  if (p.lab?.parent) add(withSigil(p.d, p.lab.parent), '上一轮 · ' + p.lab.parent.name)
  if (p.d.sigil) add(p.d, '主线 · ' + p.d.sigil.name)
  if ((p.lab?.options.length || 0) > 0) add(plain(p.d), '对照 · 不含星台')
  if (!activeLab(p)) {
    const r = p.rounds.find(x => x.candidates.length > 1)
    if (r) {
      add(r.candidates[0].d, '第 ' + r.no + ' 轮 · 原版')
      const alt = r.candidates[r.best || 1]
      add(alt.d, '第 ' + r.no + ' 轮 · ' + alt.name)
    }
  }
  for (const v of p.versions) add(v.d, ver(v.no) + ' · ' + v.name)
  for (const r of p.rounds) for (const c of r.candidates) add(c.d, '第 ' + r.no + ' 轮 · ' + c.name)
  for (const lab of p.drafts || []) {
    const title = (i: number) => '提案 ' + lab.generation + letter(i) + ' · '
    if ('stats' in lab) lab.options.forEach((o, i) => add(withSigil(p.d, o), title(i) + o.name))
    else lab.options.forEach((o, i) => add(withWind(p.d, o), title(i) + o.name))
  }
  for (const [i, d] of (p.contrasts || []).entries()) {
    const k = (p.protocols || [])
      .slice()
      .reverse()
      .findIndex(row => row.right === fingerprint(d))
    add(
      d,
      (k < 0 ? '存档 ' + (i + 1) : '单项对照 ' + (k + 1)) +
        ' · ' +
        (d.voyage
          ? currents[d.voyage.motion] + ' · ' + maneuvers[d.voyage.special]
          : d.wind?.name || d.sigil?.name || '历史版本'),
    )
  }
  return choices
}
export function originalLayouts(s: Sigil) {
  return JSON.stringify(s.rooms.map(a => [a.hero, a.ally, a.lit, a.marks, a.dock, a.need, a.limit]))
}
export function pinLayout(pair: TestPair): TestPair | undefined {
  if (pair.a.wind && pair.b.wind) {
    const w = solveCourse(pair.b.wind.law, pair.a.wind.routes)
    if (!w) return
    const b = withWind(pair.b, w)
    return fingerprint(b) !== fingerprint(pair.a) ? { a: pair.a, b } : undefined
  }
  if (!pair.a.sigil || !pair.b.sigil) return
  const s = recertify(pair.a.sigil, pair.b.sigil.logic, 5200)
  if (!s) return
  s.name = pair.b.sigil.name
  const b = { ...pair.b, sigil: s }
  if (fingerprint(pair.a) === fingerprint(b)) return
  return { a: pair.a, b }
}
export function trialSummary(d: Design) {
  if (!d.sigil) return
  const m = investigate(d.sigil)
  const multi = m.forks.filter(
    x => x.options.some(o => o.extra === 0) && x.options.some(o => o.extra > 0),
  ).length
  const lower = m.forks.filter(x => x.options.filter(o => o.extra === 0).length > 1).length
  return { ...m, multi, lower, outside: stress(d.sigil.logic, true) }
}
export function testFacts(pair: TestPair) {
  const { a, b } = pair
  if (a.voyage && b.voyage) {
    const diff = difference(a, b),
      common = sameSea(a.voyage, b.voyage)
    return {
      common,
      diff,
      isolated:
        common &&
        diff.length === 1 &&
        a.voyage.motion === b.voyage.motion &&
        (a.voyage.special !== b.voyage.special || isolatedWeave(a.voyage, b.voyage)),
      variance: undefined,
      air: false,
      voyage: true,
    }
  }
  if (a.wind && b.wind) {
    const common = trackShape(a.wind) === trackShape(b.wind),
      diff = difference(a, b)
    return {
      common,
      diff,
      variance: flightDiff(a.wind.law, b.wind.law),
      isolated: common && diff.length === 1,
      air: true,
    }
  }
  const common = !!(a.sigil && b.sigil && originalLayouts(a.sigil) === originalLayouts(b.sigil))
  const diff = difference(a, b)
  const variance = a.sigil && b.sigil ? distance(a.sigil.logic, b.sigil.logic) : undefined
  const isolated =
    common &&
    diff.length === 1 &&
    !!a.sigil &&
    !!b.sigil &&
    JSON.stringify(a.sigil.logic.goals) === JSON.stringify(b.sigil.logic.goals)
  return { diff, common, variance, isolated, air: false }
}

// One resolver for the visible comparison, shared links, and producer replies.
export function resolveTest(choices: PlayOption[], index: number, request?: ReviewFocus) {
  const l = choices.find(o => o.key === request?.left) || choices[index] || choices[0]
  const r =
    choices.find(o => o.key === request?.right && o.key !== l?.key) || choices.find(o => o.key !== l?.key)
  const source = l && r ? { a: l.d, b: r.d } : undefined
  const linked =
    source &&
    ((source.a.sigil && source.b.sigil) || (source.a.wind && source.b.wind)) &&
    !testFacts(source).common
      ? pinLayout(source)
      : undefined
  const bound = !!request?.fixed && !!linked
  const pair = bound ? linked : source
  const focus = l && r ? { left: l.key, right: r.key, ...(bound ? { fixed: true } : {}) } : undefined
  return { l, r, pair, linked, bound, focus }
}
export const pairMention = (s: string) => [
  ...new Set(
    [
      ...s.matchAll(
        /(?<![A-Za-z])([ABC])(?=[^A-Za-z]|$)|(?:方案|版本|玩法|选项|第)\s*([123一二三])(?=版|个|项|种|套|案|条|组|和|与|对|比|、|，|\s|$)/gi,
      ),
    ].map(m =>
      m[1] ? 'ABC'.indexOf(m[1].toUpperCase()) : Math.max('一二三'.indexOf(m[2]), '123'.indexOf(m[2])),
    ),
  ),
]
export function askedTest(p: Line, text: string, index: number, active?: ReviewFocus) {
  const choices = testsOf(p)
  const labels = pairMention(text)
  // When no pair was named, compare the actual change on the current main
  // branch. An explicit pair or a comparison already on screen takes priority.
  const latest =
    !active && !labels.length && p.rounds[0]?.discovery
      ? (p.rounds.find(
          x =>
            x.discovery?.audit &&
            x.accepted !== x.from &&
            x.best &&
            fingerprint(x.candidates[x.best].d) === fingerprint(p.d),
        ) ?? p.rounds[0])
      : undefined
  const picked =
    latest?.discovery?.audit && latest.best
      ? { left: fingerprint(latest.candidates[0].d), right: fingerprint(latest.candidates[latest.best].d) }
      : undefined
  const current = resolveTest(choices, index, active ?? picked)
  if (!labels.length) return current
  const offers = offersOf(p)
  if (labels.some(i => !offers[i])) throw Error('找不到提到的方案。可以先在玩法实验室看当前的编号。')
  if (labels.length > 2) throw Error('一次盲测比较两个版本。请选择两套，例如「比较 B 和 C 哪个更好玩」。')
  const left = fingerprint(offers[labels[0]].d)
  const right =
    labels.length > 1
      ? fingerprint(offers[labels[1]].d)
      : current.l?.key !== left
        ? current.l?.key
        : current.r?.key
  return resolveTest(
    choices,
    index,
    right ? { left, right, fixed: /固定|同一地图|只比规则/.test(text) } : undefined,
  )
}
export const evaluating = (s: string) =>
  /哪(?:一)?(?:个|套|版|种|组|条|款|项).*?(?:好|有趣|赢|更|喜欢|值得|胜)|好玩[么吗？?]|是否.*好玩|判断|乐趣|哪版更好玩|好不好玩|证据|盲测|玩家更喜欢|玩家喜欢|怎么评|好玩程度|谁.*?(?:好玩|有趣|更好)|好玩[？?]|单项对照|可玩性|对照实验/.test(
    s,
  )
export const wantsControl = (s: string) =>
  !/(先不|不要|怎么|如何|什么|不用|为什么|别|查看)/.test(s) &&
  /(单项对照|单项实验|控制变量|单变量|只改一项|单因素|只变一项)/.test(s)
export const openTest = (s: string) =>
  (/^(?:请|帮我|我要|我想|让我们|给我|来|对|\s)*(?:开|做|发起|开始|进入|导出|看看|安排|去|准备|组织|跑|试|来|开启|给)/.test(
    s,
  ) &&
    /盲测|乐趣评审|对照实验/.test(s)) ||
  /^盲测/.test(s)
