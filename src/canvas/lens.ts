import { type Spec, signature, changes, choices, type Route } from '../bell/rules.ts'
import { witness } from '../bell/pilot.ts'
import { glow, type Game } from '../bell/game.ts'
import { explore, split } from './decisions.ts'
import { follow, seconds } from './after.ts'
import { nominate, type Reading, type Review } from '../bell/review.ts'
import { type Book, isDraft, validReview, reviewReady, getMain, ver, fields } from './flow.ts'
import { type Session, verifyTake } from '../bell/session.ts'

export type Marker = { stage: number; line: number }
export const defaultMoment: Marker = { stage: 5, line: 1 }
export function parseMoment(s: string | null): Marker {
  if (s === 'encore') return { stage: 5, line: 3 }
  if (!s || !/^([0-5])-([0-5])$/.test(s)) return defaultMoment
  return { stage: Number(s[0]), line: Number(s[2]) }
}
export function visibleCase(rows: Marker[], m: Marker, best: number) {
  const seen = rows.findIndex(r => m.stage === r.stage && m.line === r.line)
  if (seen !== -1) return seen
  const adjacent = rows.findIndex(r => m.stage === r.stage)
  return adjacent >= 0 ? adjacent : best
}
export function cueSet(spec: Spec, route: Route, take?: Session) {
  if (take && verifyTake(take)) return explore(spec, take.seed, take)
  const hint = witness(spec, route)
  return explore(spec, hint?.seed ?? (route === 'garden' ? 7 : 12))
}
export function pairFor(row: ReturnType<typeof explore>, marker: Marker) {
  const pos = visibleCase(row.list, marker, row.best)
  const fork = split(row, pos)
  if (!fork) return null
  const later = follow(fork)
  const at = later.peak ?? Math.min(fork.end, later.end)
  const [j, k] = later.lanes
  const f = j.elapsed < k.elapsed ? j : k,
    m = j.score > k.score ? j : k
  const dt = Math.abs(j.elapsed - k.elapsed),
    ds = Math.abs(j.score - k.score)
  const finding =
    !j.arrived || !k.arrived
      ? j.arrived || k.arrived
        ? '仅' + (j.arrived ? j.word : k.word) + '达到目标'
        : '两个落点都未按时完成'
      : (dt ? f.word + '快 ' + seconds(dt) + ' 秒' : '用时相同') +
        '，' +
        (ds ? m.word + '多 ' + ds + ' 分' : '得分相同')
  const steps = checkpoints(fork, later)
  return {
    pos,
    fork,
    later,
    at,
    finding,
    steps,
    exact: fork.chosen.line === marker.line && fork.chosen.stage === marker.stage,
  }
}
export function proposalName(r: Review, c: Reading, i: number) {
  return i ? c.label : r.lever === 'mechanic' ? choices.voice[c.spec.voice] : '本轮对照'
}
export function trialReady(b: Book, s: Spec) {
  const keys = changes(b.draft, s).map(k => k.key)
  return (
    !b.job &&
    !b.paused &&
    reviewReady(b) &&
    b.mode !== 'auto' &&
    !!keys.length &&
    keys.every(k => fields.loop.includes(k) && !b.locks.includes(k) && (b.mode === 'pro' || k === 'voice'))
  )
}
export function resultIndex(r: Review) {
  return r.applied ? (r.selected ?? r.pick) : 0
}
export function canvasState(b: Book, spec: Spec, r: Review | undefined) {
  const archived = !!r && r.cycle !== b.reviews[0]?.cycle
  const matches = !!r && validReview(b, r) && reviewReady(b)
  const index = r?.candidates.findIndex(c => signature(c.spec) === signature(spec)) ?? -1
  const current = archived
    ? resultIndex(r)
    : (r?.candidates.findIndex(c => signature(c.spec) === signature(b.draft)) ?? -1)
  const entry = r?.candidates[index]
  const editing = archived || signature(spec) !== signature(b.draft)
  const clash = changes(b.draft, spec).find(c => b.locks.includes(c.key))
  const auto = b.mode === 'auto'
  const available = !!(
    r &&
    !archived &&
    matches &&
    editing &&
    entry?.hold.proof &&
    !clash &&
    !auto &&
    !b.job &&
    !b.paused
  )
  const origin = isDraft(b) ? '草稿' : ver(getMain(b)!.num)
  const name = archived
    ? '回看 ' + r.cycle + ' · ' + letters[index]
    : editing
      ? index >= 0
        ? '预览 ' + letters[index] + ' 案'
        : '临时试案'
      : origin
  return {
    archived,
    matches,
    playable: matches || archived,
    index,
    current,
    entry,
    editing,
    clash,
    auto,
    available,
    origin,
    name,
    canTest: !archived && trialReady(b, spec),
  }
}
export const letters = ['A', 'B', 'C']
export function conclusion(r: Review) {
  const arm = r.selected ?? r.pick
  const name = r.candidates[arm]?.label || '原版'
  if (r.applied)
    return (
      (r.selectedBy === '自动优化' ? '自动采用' : r.selectedBy === '导演' ? '导演选用' : '手动选用') +
      ' · ' +
      name
    )
  if (arm !== 0) return '建议采用 · ' + name
  return '保留当前设计'
}
/** Explain the nomination without conflating a later manual choice with the automated test. */
export function selectionPath(r: Review) {
  const lead = nominate(r.candidates)
  if (!lead) return { leader: 0, summary: '本轮只有对照方案，没有可以提名的改动。' }
  const leader = r.candidates.indexOf(lead)
  const letter = letters[leader]
  const other = r.candidates.findIndex((c, i) => i > 0 && c !== lead && c.hold.score > lead.hold.score)
  let summary =
    r.candidates.length === 2 ? '本次只比较 A 和 B 两案，B 直接进入复验。' : '初筛提名 ' + letter + ' 案。'
  if (other > 0) {
    const contrast = r.candidates[other],
      o = letters[other]
    summary +=
      o +
      ' 案复验分更高，但初筛' +
      (contrast.train.score === lead.train.score ? '同分，按原顺序提名。' : '落后于 ' + letter + ' 案。') +
      '复验失败时保留 A 案，不再改选。'
  } else if (r.candidates.length > 2) {
    summary += '先按初筛分从新方案中选一案，再用独立场景检验它能否替代 A 案。'
  }
  if (r.applied && r.selectedBy && r.selectedBy !== '自动优化') summary += '本轮由创作者最终选版。'
  return { leader, summary }
}
export function reason(r: Review) {
  if (r.applied && r.selectedBy !== '自动优化') return '复验建议 · ' + r.reason
  const alt = nominate(r.candidates)
  if (!alt) return r.reason
  if (!r.pick && alt.gates[0] === '初筛和复验未同时提升 1 分') {
    const difference = (a: number, b: number) => (a > b ? '+' : '') + (a - b).toFixed(1)
    const control = r.candidates[0]
    return (
      alt.label +
      '初筛 ' +
      difference(alt.train.score, control.train.score) +
      '，复验 ' +
      difference(alt.hold.score, control.hold.score) +
      '。两项均需提升 1 分。'
    )
  }
  if (!r.pick && alt.gates[0] === '换招缺少必要性') {
    const removed = alt.hold.noBack ? '只用拨弦' : alt.hold.noCast ? '教学后只用回身' : '平均换招不足 5 次'
    return alt.label + '中，' + removed + (alt.hold.noBack || alt.hold.noCast ? '也能通关。' : '。')
  }
  return r.reason
}
export const modeText = {
  duet: '金铃拨弦，蓝铃回身，白铃任选。',
  tide: '对准节拍收弦，错过可等下一拍。',
  free: '每次都能自选落点，交替有奖励。',
}

export type Action = { index: number; frame: number; take: Game; note: string }
export const steps = ['留影', '拉弦', '收弦', '共鸣']
function checkpoints(
  fork: NonNullable<ReturnType<typeof split>>,
  later: ReturnType<typeof follow>,
): Action[] {
  const at = fork.chosen.at
  const reel = later.lanes[0].reel
  // Echo.born can advance during a time stop. Find the original dash in the trace.
  let from = at
  const sample = reel.read(Math.max(0, at - 640))
  let born = sample.echo ? sample.t : at
  let has = !!sample.echo
  for (let frame = sample.t + 1; frame <= at; frame++) {
    const g = reel.read(frame)
    if (g.echo && !has) born = frame
    has = !!g.echo
  }
  from = Math.min(at, born + 9)
  const pull = Math.min(at, Math.max(from, Math.floor((from + at) / 2)))
  const draw = structuredClone(reel.read(pull))
  const covered = glow(draw).toString(2).replaceAll('0', '').length
  const j = structuredClone(reel.read(at + 1)),
    k = later.lanes[1].reel.read(at + 1)
  const harmony = (g: Game) =>
    g.marks.some(m => m.t === at + 1 && m.kind === 'harmony') ? '触发满奏' : g.harmony + '/4'
  return [
    {
      index: 0,
      frame: from,
      take: structuredClone(reel.read(from)),
      note: 'J 冲刺 · 留影最多 ' + (fork.before.spec.stay / 60).toFixed(1) + ' 秒',
    },
    { index: 1, frame: pull, take: draw, note: '弦已穿过 ' + covered + ' / ' + draw.spots.length + ' 枚铃' },
    { index: 2, frame: at, take: structuredClone(reel.read(at)), note: '白铃已对齐 · J 回身或 K 拨弦' },
    { index: 3, frame: at + 1, take: j, note: '共鸣　J ' + harmony(j) + '　K ' + harmony(k) },
  ]
}
export function rejectedShortcut(r: Review) {
  if (!r.pick || r.goal !== 'depth' || (r.applied && r.selected !== undefined && r.selected !== r.pick))
    return
  const control = r.candidates[0].hold
  const selected = r.candidates[r.pick].hold
  for (const policy of ['noBack', 'noCast'] as const) {
    if (control[policy] && !selected[policy]) {
      const move = policy === 'noBack' ? '只拨弦' : '教学后只回身'
      const label =
        move + '通关 ' + control[policy] + '/' + control.controlCount + ' → 0/' + selected.controlCount
      return { label, key: policy === 'noBack' ? 'backless-0' : 'castless-0' }
    }
  }
}
export function evidence(r: Review, i?: number) {
  const shortcut = rejectedShortcut(r)
  if (shortcut && i === undefined) return { label: '复现单招', key: shortcut.key }
  const nominated = nominate(r.candidates)
  const idx = i !== undefined && i >= 0 ? i : nominated ? r.candidates.indexOf(nominated) : 0
  const c = r.candidates[idx]
  if (!c) return { label: '看分歧', key: 'guide' }
  const remove = c.hold.noBack > 0 || c.hold.noCast > 0
  if (remove && (i !== undefined || c.gates[0] === '换招缺少必要性')) {
    return { label: '复现单招', key: (c.hold.noBack > 0 ? 'backless-' : 'castless-') + idx }
  }
  if (c.hold.example) return { label: '复现卡点', key: 'hold-' + idx }
  return { label: '看分歧', key: 'guide' }
}

/** Compare scores only within a single review. Each round uses a fresh set of seeds. */
export function batchStory(reviews: Review[], current: Review) {
  const batch = reviews.filter(x => x.start === current.start).sort((a, b) => a.cycle - b.cycle)
  const wins = batch.filter(x => x.applied && x.selectedBy === '自动优化')
  const tests = batch.reduce((sum, x) => sum + x.tests, 0)
  const stable = batch.length >= 2 && batch.slice(-2).every(x => !x.pick && x.candidates.length > 1)
  const summary =
    '本批 ' + tests + ' 局，自动采用 ' + wins.length + ' 次' + (stable ? '。连续两轮没有方案达标。' : '。')
  return { batch, tests, summary, stable, wins }
}
export function gain(r: Review) {
  const winner = r.candidates[r.selected ?? r.pick]
  return winner ? Math.round((winner.hold.score - r.candidates[0].hold.score) * 10) / 10 : 0
}
