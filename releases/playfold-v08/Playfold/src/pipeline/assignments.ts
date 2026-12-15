import { ver } from '../canvas/flow.ts'
import { type Design, type Verb, roleOf, splitRoad, playbooks, fingerprint } from '../tide/design.ts'
import type { Line } from './line.ts'

// Role in the composed game. A third side slot at a fork belongs to the optional port.
export function placement(d: Design, v: Verb) {
  return splitRoad(d) && v === d.side[2] ? '渡口选路' : roleOf(d, v)
}
export function routing(d: Design, rank: Verb[]) {
  const role = (name: string) => rank.filter(v => placement(d, v) === name).map(v => playbooks[v].short)
  const sides = d.side.filter(v => placement(d, v) === '辅玩法').map(v => playbooks[v].short)
  const fork = role('渡口选路'),
    spares = role('备选')
  return [
    '主玩法 ' + playbooks[d.main].short,
    ...(sides.length ? ['辅玩法 ' + sides.join('、')] : []),
    ...(fork.length ? ['渡口选路 ' + fork.join('、')] : []),
    ...(spares.length ? ['备选 ' + spares.join('、')] : []),
  ].join('　·　')
}
export function assignments(p: Line, d = p.d) {
  const head = p.versions[0]
  const title = p.job
    ? '制作中'
    : !head
      ? '当前方案'
      : fingerprint(d) === fingerprint(head.d)
        ? ver(head.no)
        : '未合成草案'
  const initialRank =
    p.events
      .slice()
      .reverse()
      .find(e => !!e.stage)?.stage?.rank ?? p.order.rank
  const initial = p.order.design
  const rows = p.order.rank.map(v => {
    const now = placement(d, v)
    const before = initialRank.includes(v) ? placement(initial, v) : '后续追加'
    const changed = before !== now
    const latest =
      changed && !p.job && head && now === placement(head.d, v)
        ? p.versions.find(
            (x, i) => placement(x.d, v) === now && placement(p.versions[i + 1]?.d ?? initial, v) !== now,
          )
        : undefined
    const record = latest?.round
      ? p.rounds.find(r => r.no === latest.round && r.accepted === latest.no && r.best)
      : undefined
    return {
      v,
      now,
      before,
      changed,
      label: changed ? before + ' → ' + now : now,
      evidence:
        record && latest
          ? { round: record.no, axis: record.focus, pick: record.best, version: ver(latest.no) }
          : undefined,
    }
  })
  return { title, rows, starting: routing(initial, initialRank), current: routing(d, p.order.rank) }
}
