import {
  stateHash,
  start,
  tick,
  options,
  type Game,
  type State,
  SECTOR,
  progress,
  missionStatus,
  result,
  timeStr,
} from './play.ts'
import { type Spec, has, clamp } from './spec.ts'
import type { Trace } from '../runtime/runner.ts'
import { cast } from './planner.ts'
import { sample } from './evaluate.ts'
import type { Run, Revision } from './project.ts'

export type Moment = { frame: number; title: string; detail: string; tone: 'good' | 'warn' | 'plain' }
export function clock(s: Spec, frame: number, ms = false) {
  return s.kind === 'grow'
    ? '第 ' + Math.min(s.length, Math.floor(frame / 24) + 1) + ' 天'
    : timeStr(frame, ms)
}
export function describe(g: Game) {
  const { spec: s, state: z } = g
  if (s.kind === 'space')
    return (
      (s.mission === 'escape' ? '安全门 ' : s.mission === 'flight' ? '引力环 ' : '中继 ') +
      z.stage +
      '/' +
      s.length +
      ' · ' +
      Math.ceil(z.orbit!.air / 60) +
      ' 秒氧气 · ' +
      z.hearts +
      ' 装甲'
    )
  if (s.mission)
    return (
      missionStatus(g) +
      (s.kind === 'grow'
        ? ' · 第 ' + z.day + ' 天 · ' + z.cash + ' 金币'
        : s.kind === 'rally'
          ? ' · ' + Math.floor(z.y) + ' 米'
          : ' · ' + z.hearts + ' 生命')
    )
  if (s.kind === 'jump')
    return (
      (z.ground < 0 ? '空中' : '浮岛 ' + (z.ground + 1)) + ' · ' + z.score + ' 金币 · ' + z.hearts + ' 生命'
    )
  if (s.kind === 'grow') return '第 ' + z.day + ' 天 · ' + z.cash + ' 金币 · ' + z.stock + ' 库存'
  return '路段 ' + (z.stage + 1) + ' · ' + Math.floor(z.y) + ' 米 · ' + z.energy + ' 能量'
}
export function nextEvent(g: Game, before: State, input: number): Moment | undefined {
  const { spec: s, state: z } = g
  const make = (title: string, detail = describe(g), tone: Moment['tone'] = 'plain') => ({
    frame: z.t,
    title,
    detail,
    tone,
  })
  if (z.status !== 'playing')
    return make(z.status === 'won' ? '达成目标' : '本局结束', result(g), z.status === 'won' ? 'good' : 'warn')
  if (s.kind === 'space') {
    if (z.eventAt === z.t)
      return make(
        z.event,
        describe(g),
        z.crashes > before.crashes
          ? 'warn'
          : z.stage !== before.stage ||
              z.bypasses !== before.bypasses ||
              z.orbit!.evaded > before.orbit!.evaded
            ? 'good'
            : 'plain',
      )
    if (z.dash > before.dash) return make('相位推进')
    if (z.jumps > before.jumps) return make(z.jumps === 2 ? '二次点火' : '起跳')
    if (z.ground >= 0 && before.ground < 0) return make('安全着陆', describe(g), 'good')
    return
  }
  if (s.kind === 'grow') {
    if (z.day !== before.day) {
      const action = options({ ...g, state: before }).find(o => o.value & input)
      return make(
        '第 ' + before.day + ' 天 · ' + (action?.label ?? '休息'),
        z.event + ' · 剩余 ' + z.cash + ' 金币',
        z.cash > before.cash ? 'good' : 'plain',
      )
    }
    return
  }
  if (z.crashes > before.crashes)
    return make(
      s.kind === 'jump' ? '在第 ' + (before.high + 1) + ' 座岛后失足' : z.event,
      '剩余 ' + z.hearts + ' 颗心',
      'warn',
    )
  if (s.kind === 'jump') {
    if (z.ground >= 0 && before.ground < 0)
      return make('抵达第 ' + (z.ground + 1) + ' 座岛', describe(g), 'good')
    if (z.dash > 1 && before.dash === 0) return make('冲刺')
    if (z.jumps > before.jumps) return make(z.jumps === 2 ? '空中二段跳' : '起跳')
    if (z.score > before.score) return make('拾取金币', describe(g), 'good')
  } else {
    if (z.drifts > before.drifts) return make('漂移蓄能', describe(g), 'good')
    if (z.bypasses > before.bypasses) return make('进入近路', '节省 ' + g.road[z.stage].skip + ' 米', 'good')
    if (z.fast > before.fast)
      return make('消耗能量加速', has(s, 'shared') && !z.energy ? '本段无法再走近路' : '还可走近路')
    if (z.eventAt === z.t && z.event === '缺少能量')
      return make('近路不可用', '刚才加速花掉了共享能量', 'warn')
    if (z.stage > before.stage) return make('进入第 ' + (z.stage + 1) + ' 段', describe(g))
  }
}
const snapshot = (s: State): State => ({
  ...s,
  ...(s.orbit ? { orbit: { ...s.orbit } } : {}),
  counts: s.counts.slice(),
  fired: s.fired.slice(),
  picked: s.picked.slice(),
  plants: s.plants.slice(),
})
function stateDiff(x: Game, y: Game) {
  const a = x.state,
    b = y.state
  if (a.status !== b.status) return '结束条件不同'
  if (a.hearts !== b.hearts) return x.spec.kind === 'space' ? '剩余装甲不同' : '剩余生命不同'
  if ((a.tokens || 0) !== (b.tokens || 0)) return '奖励点数不同'
  if (a.bonus !== b.bonus) return '获得的联动奖励不同'
  if (a.drifts !== b.drifts) return '有效漂移次数不同'
  if (x.spec.kind === 'grow' && a.bypasses !== b.bypasses) return '订单完成数不同'
  if (a.magnetUntil !== b.magnetUntil) return '金币磁力的持续时间不同'
  if (a.score !== b.score && x.spec.kind === 'jump') return '收集到的金币数不同'
  if (a.orbit && b.orbit) {
    if ((x.spec.mission === 'flight') !== (y.spec.mission === 'flight')) return '飞行与地面移动分开'
    if (a.orbit.air !== b.orbit.air) return '剩余氧气不同'
    if (a.stage !== b.stage || a.score !== b.score) return '任务进度或日志数不同'
    if (a.orbit.guard !== b.orbit.guard) return '护盾状态不同'
    if (Math.abs(a.orbit.h - b.orbit.h) > 0.12) return '跳跃高度不同'
  }
  if (a.energy !== b.energy || a.shortcut !== b.shortcut) return '可用能量不同'
  if (a.bypasses !== b.bypasses || a.fast !== b.fast) return '近路或加速状态不同'
  if (a.cash !== b.cash || a.soil !== b.soil || a.stock !== b.stock || a.plants.join() !== b.plants.join())
    return '果园资源不同'
  if (a.ground !== b.ground) return '落点不同'
  if (Math.abs(a.x - b.x) > 1 || Math.abs(a.y - b.y) > 1)
    return x.spec.kind === 'rally' ? '行车轨迹分开' : '角色轨迹分开'
  return ''
}
export function indexTrace(s: Spec, trace: Trace) {
  const g = start(s, trace.seed)
  const events: Moment[] = [],
    checkpoints: State[] = [snapshot(g.state)]
  for (const input of trace.inputs) {
    if (g.state.status !== 'playing') break
    const prev = { ...g.state, ...(g.state.orbit ? { orbit: { ...g.state.orbit } } : {}) }
    tick(g, input)
    if (g.state.t % 60 === 0) checkpoints.push(snapshot(g.state))
    const e = nextEvent(g, prev, input)
    if (e) events.push(e)
  }
  const length = g.state.t
  function at(frame: number) {
    const t = clamp(Math.round(frame), 0, length)
    const r = { ...g, state: snapshot(checkpoints[Math.floor(t / 60)]) }
    for (let i = r.state.t; i < t; i++) tick(r, trace.inputs[i])
    return r
  }
  return { events, at, length, final: g, hash: stateHash(g.state) }
}
export function firstChange(a: Spec, b: Spec, trace: Trace) {
  const left = start(a, trace.seed),
    right = start(b, trace.seed)
  let change = '',
    frame = 0
  for (const input of trace.inputs) {
    tick(left, input)
    tick(right, input)
    frame++
    change = stateDiff(left, right)
    if (change) break
  }
  return { frame, change }
}
export function compare(a: Spec, b: Spec, trace: Trace) {
  const { frame, change } = firstChange(a, b, trace)
  const A = indexTrace(a, trace),
    B = indexTrace(b, trace)
  return {
    A,
    B,
    change,
    frame,
    total: Math.max(A.length, B.length),
    progress: [progress(A.final), progress(B.final)],
  }
}
export function robotTrace(s: Spec, seed = 0, policy = 1) {
  const inputs: number[] = []
  const sampleData = sample(s, seed, policy, inputs)
  return { seed, inputs, policy, meta: sampleData, name: cast(s)[policy] + ' · 种子 ' + seed }
}
export function optionsForSequence(r: Revision, runs: Run[]) {
  return runs
    .filter(x => x.revision === r.id)
    .map(x => ({
      label: '作者 · ' + x.summary + ' · ' + clock(r.spec, x.trace.inputs.length),
      id: x.id,
      trace: x.trace,
    }))
}
export function segmentSummary(g: Game) {
  const z = g.state,
    r = g.road[z.stage]
  if (!r) return ''
  const d = Math.floor(790 - (z.y % SECTOR))
  return d > 0
    ? '近路在' + (r.gate < 0 ? '左' : '右') + '侧，距入口 ' + d + ' 米，可少跑 ' + r.skip + ' 米。'
    : '本段近路已过。'
}
