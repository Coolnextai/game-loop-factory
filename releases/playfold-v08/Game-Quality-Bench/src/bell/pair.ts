import { type Spec, signature, sameRules, checkSpec } from './rules.ts'
import { type Game, practice, hashGame, tick, CAST, DASH } from './game.ts'
import { pack, unpack } from './session.ts'

// A local paired study. No author name, player identity, timestamps, chat, job data or network calls.
export const tasks = {
  intro: { name: '前两段', stage: 0, goal: '离开闻风埠，再穿过浮光栈桥。' },
  mirror: { name: '静水镜', stage: 4, goal: '上下换层，让弦穿过四组风铃，进入右侧风门。' },
  finale: { name: '鲸落天门', stage: 5, goal: '完成三段合奏。最后两组要等光圈合拍。' },
} as const
export type TaskKey = keyof typeof tasks
export type Pair = { scope: TaskKey; base: Spec; other: Spec }
export type Ballot = 0 | 1 | 2
export const reasons = {
  control: '动作手感',
  choice: '落点选择',
  timing: '时机与节奏',
  read: '提示清楚',
  difficulty: '难度合适',
  none: '没有明显区别',
}
export type Reason = keyof typeof reasons
export type Leg = { frames: number; inputs: number[]; hash: string }
export type Answer = {
  format: 'playfold-bell-pair-1'
  scope: TaskKey
  order: [string, string]
  runs: [Leg, Leg]
  choice: Ballot
  reason: Reason
}
export type Vote = {
  scope: TaskKey
  order: [string, string]
  keys: [string, string]
  cleared: [boolean, boolean]
  frames: [number, number]
  choice: Ballot
  reason: Reason
}
export const pairLimit = 60 * 90
export const pairSeed = 7
export function checkPair(pair: Pair) {
  if (!pair || !Object.hasOwn(tasks, pair.scope)) throw new Error('未选择盲测片段。')
  checkSpec(pair.base)
  checkSpec(pair.other)
  if (sameRules(pair.base, pair.other)) throw new Error('请选择两套玩法不同的规则。')
}
export const passed = (g: Game, k: TaskKey) =>
  k === 'intro' ? g.phase === 'route' : k === 'mirror' ? g.stage > 4 : g.phase === 'won'
export const finished = (g: Game, k: TaskKey) => passed(g, k) || g.phase === 'fallen' || g.t >= pairLimit
export const readyForFeedback = (g: Game, k: TaskKey, inputs: number[]) => {
  if (g.t !== inputs.length || g.t > pairLimit || g.t < 180 || !g.shadows || (k === 'intro' && g.stage < 1))
    return false
  let actions = 0,
    held = 0
  for (const bits of inputs) {
    if (bits & ~held & (DASH | CAST)) actions++
    held = bits
  }
  return actions >= 2
}
function legHash(g: Game, inputs: number[]) {
  // Bind rules, raw input and final state, even when two different rules produce the same endpoint.
  let total = 0x811c9dc5
  for (const c of signature(g.spec) + '#' + hashGame(g)) total = Math.imul(total ^ c.charCodeAt(0), 16777619)
  for (const pressed of inputs) total = Math.imul(total ^ pressed, 16777619)
  return (total >>> 0).toString(16).padStart(8, '0')
}
export function recordLeg(g: Game, k: TaskKey, inputs: number[]): Leg | undefined {
  if (!readyForFeedback(g, k, inputs)) return
  return { frames: g.t, hash: legHash(g, inputs), inputs: pack(inputs) }
}
export function buildAnswer(
  pair: Pair,
  reverse: boolean,
  runs: [Leg, Leg],
  choice: Ballot,
  reason: Reason,
): Answer {
  checkPair(pair)
  const a = signature(pair.base),
    b = signature(pair.other)
  return {
    format: 'playfold-bell-pair-1',
    scope: pair.scope,
    order: reverse ? [b, a] : [a, b],
    runs,
    choice,
    reason,
  }
}
function validateRun(spec: Spec, k: TaskKey, run: Leg) {
  if (
    !run ||
    !Number.isInteger(run.frames) ||
    run.frames < 180 ||
    run.frames > pairLimit ||
    !Array.isArray(run.inputs) ||
    run.inputs.length > pairLimit ||
    run.inputs.some(i => !Number.isSafeInteger(i) || i < 1024) ||
    run.inputs.reduce((n, a) => n + Math.floor(a / 1024), 0) !== run.frames
  )
    throw new Error('盲测输入长度无效。')
  const inputs = unpack(run.inputs)
  const g = practice(spec, tasks[k].stage, 'garden', pairSeed)
  for (const mask of inputs) {
    if (finished(g, k)) throw new Error('答卷包含结束后的操作。')
    tick(g, mask)
  }
  if (!readyForFeedback(g, k, inputs) || legHash(g, inputs) !== run.hash)
    throw new Error('答卷无法重现这次试玩。')
  return { key: run.hash, cleared: passed(g, k), frames: run.frames }
}
export function validateVote(v: Vote) {
  const two = (a: unknown) => Array.isArray(a) && a.length === 2
  if (
    !v ||
    !Object.hasOwn(tasks, v.scope) ||
    ![0, 1, 2].includes(v.choice) ||
    !Object.hasOwn(reasons, v.reason) ||
    !two(v.keys) ||
    !v.keys.every(k => typeof k === 'string' && /^[0-9a-f]{8}$/.test(k)) ||
    !two(v.frames) ||
    !v.frames.every(n => Number.isInteger(n) && n >= 180 && n <= pairLimit) ||
    !two(v.cleared) ||
    !v.cleared.every(f => typeof f === 'boolean') ||
    !two(v.order) ||
    v.order[0] === v.order[1] ||
    !v.order.every(s => typeof s === 'string' && s.length <= 1200)
  )
    throw new Error('双版答卷格式无效。')
}
// Validate both full input streams against the matching two immutable candidate rules.
// A replay is a consistency check, not an identity or anti-cheat system.
export function verifyAnswer(pair: Pair, raw: unknown): Vote {
  checkPair(pair)
  const r = raw as Answer
  if (
    r?.format !== 'playfold-bell-pair-1' ||
    r.scope !== pair.scope ||
    !Array.isArray(r.order) ||
    r.order.length !== 2 ||
    !Array.isArray(r.runs) ||
    r.runs.length !== 2 ||
    ![0, 1, 2].includes(r.choice) ||
    !Object.hasOwn(reasons, r.reason)
  )
    throw new Error('请检查盲测答卷和选定片段。')
  const a = signature(pair.base),
    b = signature(pair.other)
  let versions = [pair.base, pair.other]
  if (r.order[0] === b && r.order[1] === a) versions.reverse()
  else if (r.order[0] !== a || r.order[1] !== b)
    throw new Error('答卷对应的版本不同。请切换到发出盲测时的轮次和方案。')
  const [x, y] = versions.map((s, i) => validateRun(s, r.scope, r.runs[i]))
  const out: Vote = {
    scope: r.scope,
    choice: r.choice,
    reason: r.reason,
    order: r.order,
    frames: [x.frames, y.frames],
    keys: [x.key, y.key],
    cleared: [x.cleared, y.cleared],
  }
  validateVote(out)
  return out
}
// An identical pair of input outcomes can count only once, even in reversed order.
export const voteKey = (v: Vote) =>
  v.scope +
  '-' +
  v.keys
    .map((k, i) => v.order[i] + ':' + k)
    .sort()
    .join('|')
export function appendVotes(current: Vote[], add: Vote[]) {
  const list = current.slice(),
    seen = new Set(list.map(voteKey))
  let duplicates = 0
  for (const v of add) {
    validateVote(v)
    const key = voteKey(v)
    if (seen.has(key)) {
      duplicates++
      continue
    }
    seen.add(key)
    list.unshift(v)
  }
  if (list.length > 200) throw new Error('当前项目已保存 200 份答卷。可导出评审记录存档。')
  return { list, duplicates, added: list.length - current.length }
}
export function tally(votes: Vote[], base: Spec, other: Spec, scope: TaskKey) {
  const a = signature(base),
    b = signature(other)
  const group = votes.filter(v => v.scope === scope && v.order.includes(a) && v.order.includes(b))
  const left = group.filter(v => v.choice !== 2 && v.order[v.choice] === a).length
  const right = group.filter(v => v.choice !== 2 && v.order[v.choice] === b).length
  const total = group.length
  const both = new Set(group.filter(v => v.choice !== 2).map(v => v.order[0])).size === 2
  const reasonCounts = Object.keys(reasons)
    .map(k => ({ reason: k as Reason, count: group.filter(v => v.reason === k).length }))
    .filter(r => r.count)
    .sort((x, y) => y.count - x.count)
  const protectedBase = both && left + right >= 4 && left / (left + right) >= 0.75
  return { left, right, total, draws: total - left - right, both, protectedBase, reasonCounts }
}
export function humanGuard(votes: Vote[], base: Spec, other: Spec) {
  if (!votes.length) return []
  return (Object.keys(tasks) as TaskKey[]).flatMap(k => {
    const v = tally(votes, base, other, k)
    return v.protectedBase
      ? [tasks[k].name + '盲测有 ' + v.left + ' / ' + (v.left + v.right) + ' 份明确选择更想重玩对照版']
      : []
  })
}
