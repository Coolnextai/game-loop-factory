import { type Event, type Line, type Pulse, head, waiting } from './line.ts'
import { ver } from '../canvas/flow.ts'
import { axes, playbooks, options } from '../tide/design.ts'
import { graph } from './plan.ts'

// Recorded deliveries and versions only. Scrubbing never invokes the producer or touches a save.
export function atEvent(current: Line, e: Event) {
  const s = e.stage
  if (!s) throw Error('该记录没有画布快照。')
  const versions = current.versions.filter(v => v.no <= e.version)
  const rounds = current.rounds
    .filter(r => r.no <= s.round)
    .map(r => (r.accepted && r.accepted > e.version ? { ...r, accepted: undefined } : r))
  const d = s.draft || versions[0].d
  const deliveries: Line['deliveries'] = {}
  for (const id of s.ready) deliveries[id] = { id, at: e.time, text: '', stamp: '' }
  const p: Line = {
    ...current,
    d,
    versions,
    rounds,
    deliveries,
    job: undefined,
    paused: undefined,
    issue: undefined,
    order: { ...current.order, rank: s.rank },
    q: { ...current.q, count: s.rank.length },
  }
  const tasks = graph(p.order)
  const r = rounds[0],
    first = e.nodes[0]
  const adopted = e.name.startsWith('采纳 ')
  const section = adopted
    ? '合入 ' + ver(e.version) + ' · ' + head(p)?.name
    : e.nodes.length > 1
      ? '并行交付 ' + e.nodes.length + ' 项'
      : e.name
  const detail = adopted
    ? '回写到' + e.nodes.map(k => tasks.find(x => x.id === k)?.name || k).join('、')
    : e.nodes.length > 1
      ? e.name
      : first === 'producer'
        ? p.order.audience + ' · 优先' + axes[p.order.focus]
        : first === 'box' && s.reachable
          ? s.reachable + ' 段通过通关复放，进入实机合成'
          : first === 'build'
            ? ver(e.version) +
              ' · ' +
              [d.main, ...d.side].map(v => playbooks[v].short).join(' + ') +
              ' · ' +
              options.story[d.story]
            : first === 'rsi' && r
              ? r.tests + ' 次测试 · ' + r.reason
              : e.detail
  const live: Pulse = {
    ...waiting(p),
    nodes: e.nodes,
    status: section,
    done: deliveries,
    latest: r,
    version: e.version,
  }
  return { p, live, section, detail }
}
