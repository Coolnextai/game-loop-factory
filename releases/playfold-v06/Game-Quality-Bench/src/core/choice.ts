import { start, tick, RIGHT, LEFT, ACTION, EXTRA } from './play.ts'
import { type Spec, has } from './spec.ts'
import { ringRadius, cellReadout, iceFront, clearance } from './orbit.ts'
import { planner } from './planner.ts'
import type { Trace } from '../runtime/runner.ts'

export const questions = {
  space: {
    title: '直穿断桥，还是绕行补氧？',
    a: '直穿断桥',
    b: '侧翼绕行',
    test: '在同一片区域走两条路线，比较接通首站后的剩余氧气。未到达的回合单独标记。',
  },
  jump: {
    title: '早跳还是晚跳？',
    a: '提前起跳',
    b: '贴边起跳',
    test: '同一名脚本玩家到达第三座岛后，分别在距边缘约 63 和 13 像素处起跳。先比能否落地，再比这一次跨越收集的金币。',
  },
  rally: {
    title: '立即加速，还是留给近路？',
    a: '立即加速',
    b: '保留能量',
    test: '两次驾驶使用相同的转向策略，都尝试通过首段近路。只有第一次在起跑时消耗一格能量加速，比较首段耗时。',
  },
  grow: {
    title: '先播种，还是先改良？',
    a: '第一天播种',
    b: '第一天改良',
    test: '在相同天气和报价下，只改变第一天的投入，此后使用相同的高价出售策略。比较季末结余。',
  },
}
export function questionFor(s: Spec) {
  if (s.mission === 'flight')
    return {
      title: '直飞穿环，还是转向蓝环？',
      a: '直飞穿环',
      b: '转向蓝环',
      test: '第一段航道使用同样的转向控制。比较直接穿环和减速回收蓝色补给后还剩多少氧气。',
    }
  if (s.mission === 'escape')
    return {
      title: '直冲安全门，还是绕路取补给？',
      a: '冲过断桥',
      b: '收取补给',
      test: '比较抵达第一道安全门时离冰裂的距离。每单位补给使冰裂退后 2.1 米。未抵达单独计入。',
    }
  return questions[s.kind]
}
type Probe = { score: number; label: string; context: string; valid: boolean; start: number }
export function forkInput(s: Spec, seed: number, alt: boolean, inputs?: number[]): Probe {
  const g = start(s, seed),
    z = g.state
  const run = (a: number) => {
    tick(g, a)
    inputs?.push(a)
  }
  if (s.kind === 'space') {
    const next = planner(g, alt ? 1 : s.mission === 'flight' ? 3 : 0)
    while (!z.stage && z.status === 'playing' && z.t < 1800) run(next())
    const f = g.region!.areas[0]
    if (s.mission === 'escape') {
      const headroom = z.y - iceFront(g)
      return {
        valid: !!z.stage,
        score: headroom,
        label: z.stage ? headroom.toFixed(2) + ' m' : '未抵达',
        context:
          '断口 ' +
          f.gap.toFixed(1) +
          ' m · ' +
          (has(s, 'oxygen') || has(s, 'archive') ? '延缓 ' + clearance(f).toFixed(1) + ' m' : '无补给'),
        start: 0,
      }
    }
    return {
      valid: !!z.stage,
      score: z.orbit!.air,
      label: z.stage ? (z.orbit!.air / 60).toFixed(2) + ' s' : '未抵达',
      context:
        (s.mission === 'flight' ? '环半径 ' + ringRadius(s, f).toFixed(1) : '断口 ' + f.gap.toFixed(1)) +
        ' m · ' +
        (has(s, 'oxygen')
          ? s.mission === 'flight'
            ? cellReadout(f)
            : '补氧 ' + f.supply + ' 秒'
          : '无补氧'),
      start: 0,
    }
  }
  if (s.kind === 'rally') {
    const next = planner(g, 2)
    while (!z.stage && z.status === 'playing' && z.t < 2300) {
      const m = next() & ~ACTION
      run(m | (!alt && z.t === 0 ? ACTION : 0))
    }
    return {
      valid: !!z.stage,
      score: -z.t,
      label: (z.t / 60).toFixed(2) + ' s',
      context: has(s, 'gates') ? '近路节省 ' + g.road[0].skip + ' 米' : '近路关闭',
      start: 0,
    }
  }
  if (s.kind === 'grow') {
    if (!has(s, 'improve')) return { score: 0, context: '未启用改良', label: '—', valid: false, start: 0 }
    const next = planner(g, 1)
    while (z.status === 'playing' && z.t < s.length * 25) {
      const plan = next()
      run(z.t === 12 ? (alt ? EXTRA : LEFT) : plan)
    }
    return {
      score: z.cash,
      label: z.cash + ' 金',
      context: '首日售价 ' + g.days[0].price + ' 金',
      valid: true,
      start: 0,
    }
  }
  // Both paths must actually reach the reference island before we intervene.
  const next = planner(g, 2)
  while (z.ground !== 2 && z.t < 600 && z.status === 'playing') run(next())
  const startAt = z.t,
    startScore = z.score,
    lives = z.hearts
  if (z.ground !== 2)
    return { score: 0, label: '未抵达', context: '起点前失误', valid: false, start: startAt }
  const gap = g.islands[3].x - g.islands[2].x - g.islands[2].w
  while (z.t - startAt < 180 && z.hearts === lives && z.status === 'playing' && Number(z.ground) !== 3) {
    let command = next()
    if (z.ground === 2) {
      const dist = g.islands[2].x + g.islands[2].w - z.x
      command = RIGHT | (dist <= (alt ? 13 : 63) ? ACTION : 0)
    }
    run(command)
  }
  const coins = z.score - startScore
  return {
    valid: true,
    score: Number(z.ground) === 3 ? 5 + coins : 0,
    label: Number(z.ground) === 3 ? '落地 · ' + coins + ' 金' : '未落地',
    context: '间距 ' + gap + ' px',
    start: startAt,
  }
}
export function probe(s: Spec, count = 20, offset = 1) {
  const rows = []
  for (let seed = offset; seed < offset + count; seed++) {
    const a = forkInput(s, seed, false),
      b = forkInput(s, seed, true)
    rows.push({ seed, a, b, outcome: a.valid && b.valid ? Math.sign(a.score - b.score) : null })
  }
  const first = rows.filter(x => x.outcome === 1).length,
    second = rows.filter(x => x.outcome === -1).length,
    tie = rows.filter(x => x.outcome === 0).length
  return { first, second, tie, invalid: count - first - second - tie, rows, valid: first + second + tie }
}
export const choiceTrace = (s: Spec, seed: number, alt: boolean): Trace => {
  const inputs: number[] = []
  forkInput(s, seed, alt, inputs)
  return { seed, inputs }
}

// These are inspectable, deterministic demonstrations on the author's actual map, not aggregate evidence.
export type Demonstration = {
  name: string
  value: string
  detail: string
  trace: Trace
  at: number
  reached: boolean
}
export function demonstrations(s: Spec): Demonstration[] {
  const seed = 0
  if (s.kind === 'space') {
    return (
      s.mission === 'flight'
        ? ['直飞穿环', '转向蓝环']
        : s.mission === 'escape'
          ? ['冲过断桥', '收取补给']
          : has(s, 'rail')
            ? ['直穿断桥', '侧翼绕行', '空中磁轨']
            : ['直穿断桥', '侧翼绕行']
    ).map((name, policy) => {
      const g = start(s, seed),
        z = g.state,
        o = z.orbit!,
        next = planner(g, s.mission === 'flight' && !policy ? 3 : policy),
        inputs: number[] = []
      while (!z.stage && z.status === 'playing' && z.t < 1800) {
        const mask = next()
        inputs.push(mask)
        tick(g, mask)
      }
      const reached = !!z.stage
      const rail = policy === 2 && o.railAtStage === 0
      return {
        name: policy === 2 && !rail ? '机动探索' : name,
        value: reached ? (z.t / 60).toFixed(1) + ' s' : z.status === 'lost' ? '失败' : '未抵达',
        detail:
          (s.mission === 'escape'
            ? '距冰裂 ' + (z.y - iceFront(g)).toFixed(1) + ' m'
            : '余氧 ' + (o.air / 60).toFixed(1) + ' s') +
          (has(s, 'archive') ? ' · 日志 ' + z.score : '') +
          (rail ? (o.railHits ? ' · 充能' : ' · 未充能') : z.crashes ? ' · 受损 ' + z.crashes : ''),
        trace: { seed, inputs },
        at: 0,
        reached,
      }
    })
  }
  const q = questionFor(s)
  return [q.a, q.b].map((name, i) => {
    const inputs: number[] = []
    const test = forkInput(s, seed, i === 1, inputs)
    return {
      name,
      value: test.valid ? test.label : '未达成',
      detail: test.context,
      at: Math.max(0, test.start - 48),
      trace: { seed, inputs },
      reached: test.valid,
    }
  })
}
