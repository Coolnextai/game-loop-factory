import type { Vote, Revision, Project } from './project.ts'
const same = (pair: [string, string], a: string, b: string) => pair.includes(a) && pair.includes(b) && a !== b
export function pairing(votes: Vote[], a: string, b: string, rnd = Math.random): [string, string] {
  const prev = votes.filter(v => same(v.pair, a, b))
  const first = prev.filter(x => x.pair[0] === a).length,
    other = prev.length - first
  return (first === other ? rnd() > 0.5 : first < other) ? [a, b] : [b, a]
}
export function preference(p: Project, a: string, b: string) {
  const votes = p.votes.filter(v => same(v.pair, a, b))
  const n = votes.length
  const exit = votes.filter(x => x.pick === 'exit').length,
    none = votes.filter(x => x.pick === 'none').length
  const av = votes.filter(x => x.pick === a).length,
    bv = votes.filter(x => x.pick === b).length
  return { n, exit, none, av, bv, valid: av + bv + none, votes }
}
export function experience(votes: Vote[], r: Revision) {
  const marks = votes.flatMap(v =>
    v.pick === 'exit' ? [] : (v.moments || []).filter(m => m.revision === r.id),
  )
  const s = r.spec
  const count = s.kind === 'rally' ? s.length * 3 : s.length
  const bins = Array.from({ length: count }, (_, i) => {
    const items = marks.filter(m => m.point === i + 1)
    return {
      index: i + 1,
      items,
      spark: items.filter(x => x.beat === 'spark').length,
      stuck: items.filter(x => x.beat === 'stuck').length,
      puzzle: items.filter(x => x.beat === 'puzzle').length,
    }
  })
  const peak = [...bins]
    .filter(x => x.stuck + x.puzzle > 0)
    .sort((a, b) => b.stuck + b.puzzle - (a.stuck + a.puzzle))[0]
  const prefix = s.kind === 'space' ? '区' : s.kind === 'rally' ? '段' : s.kind === 'grow' ? '天' : '座岛'
  return { marks, bins, peak, prefix }
}
export function verdict(report: ReturnType<typeof preference>) {
  if (!report.n) return '暂无真人盲测，可以邀请第一次接触游戏的玩家。'
  if (!report.valid) return '只有退出记录，没有完整偏好选择。'
  return (
    '收集到 ' +
    report.valid +
    ' 次完整选择，' +
    report.exit +
    ' 次中途退出。' +
    (report.valid < 8 ? '适合寻找问题，样本还少。' : '记录按场次统计，未按玩家身份去重。请结合选择理由查看。')
  )
}
