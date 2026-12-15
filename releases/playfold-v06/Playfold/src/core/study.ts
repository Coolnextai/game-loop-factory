import { encode } from '../runtime/package.ts'
import type { Library } from '../runtime/art.ts'
import { type Spec, key } from './spec.ts'
import { type Vote, type ExperienceMark, tags } from './project.ts'
import { ENGINE } from './evaluate.ts'
import { replay } from './play.ts'
import { describe } from './replay.ts'

export type Subject = { id: string; spec: Spec }
export type Subjects = [Subject, Subject]
export type StudyResult = {
  format: 'playfold-vote-1'
  engine: string
  fingerprints: [string, string]
  vote: Vote
}
export const receipt = (items: Subjects, vote: Vote): StudyResult => ({
  format: 'playfold-vote-1',
  engine: ENGINE,
  fingerprints: vote.pair.map(id => key(items.find(x => x.id === id)!.spec)) as [string, string],
  vote,
})

const validInt = (v: unknown, max: number) =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= max
function valid(v: unknown, what = '文件'): asserts v {
  if (!v) throw new Error('无法导入，请检查' + what + '。')
}

// Only rebuild the fields we need. Never trust imported labels, counters or map locations.
export function acceptReceipt(x: any, items: Subjects, seen: Set<string>): Vote {
  valid(
    x?.format === 'playfold-vote-1' &&
      (x.engine === ENGINE ||
        (x.engine === 'pf-2.0' && items.every(v => !v.spec.mission)) ||
        (x.engine === 'pf-1.0' && items.every(x => x.spec.kind !== 'space'))),
    '盲测文件和引擎版本',
  )
  const v = x.vote
  valid(
    v && typeof v.id === 'string' && /^[a-f0-9-]{36}$/i.test(v.id) && validInt(v.at, 8640000000000000),
    '记录编号',
  )
  if (seen.has(v.id)) throw new Error('这份反馈已经导入过了。')
  valid(
    Array.isArray(v.pair) &&
      v.pair.length === 2 &&
      v.pair[0] !== v.pair[1] &&
      items.every(a => v.pair.includes(a.id)),
    '当前选择的两个版本',
  )
  const pair: [string, string] = [v.pair[0], v.pair[1]]
  const selected = pair.map(id => items.find(a => a.id === id)!)
  valid(
    Array.isArray(x.fingerprints) &&
      x.fingerprints.length === 2 &&
      selected.every((r, i) => x.fingerprints[i] === key(r.spec)),
    '游戏规则版本',
  )
  const exited = v.pick === 'exit'
  valid(exited || v.pick === 'none' || pair.includes(v.pick), '选择结果')
  valid(
    typeof v.comment === 'string' &&
      v.comment.length <= 300 &&
      Array.isArray(v.stats) &&
      v.stats.length <= 2 &&
      (exited || v.stats.length === 2),
    '场次信息',
  )
  const stats: Vote['stats'] = v.stats.map((r: any, i: number) => {
    valid(
      r &&
        validInt(r.frame, 18000) &&
        typeof r.progress === 'number' &&
        r.progress >= 0 &&
        r.progress <= 1 &&
        ['playing', 'won', 'lost'].includes(r.status),
      '游戏进度',
    )
    if (!exited)
      valid(
        r.frame > 0 && (r.status !== 'playing' || r.frame >= (selected[i].spec.kind === 'grow' ? 2 : 180)),
        '试玩时长',
      )
    return { status: r.status, progress: r.progress, frame: r.frame }
  })
  valid(Array.isArray(v.moments) && v.moments.length <= 6 && (!exited || v.moments.length === 0), '体验标记')
  const unique = new Set()
  const moments: ExperienceMark[] = v.moments.map((m: any) => {
    valid(
      m &&
        pair.includes(m.revision) &&
        typeof m.beat === 'string' &&
        Object.hasOwn(tags, m.beat) &&
        !unique.has(m.revision + m.beat),
      '体验标记',
    )
    unique.add(m.revision + m.beat)
    valid(
      validInt(m.frame, 18000) &&
        m.frame > 0 &&
        m.trace?.seed === 0 &&
        Array.isArray(m.trace.inputs) &&
        m.trace.inputs.length === m.frame &&
        m.trace.inputs.every((n: unknown) => validInt(n, items[0].spec.kind === 'space' ? 511 : 31)),
      '操作回放',
    )
    const spec = items.find(v => m.revision === v.id)!.spec
    const g = replay(spec, m.trace.inputs)
    valid(g.state.t === m.frame, '回放长度')
    const point =
      spec.kind === 'space'
        ? Math.min(spec.length, g.state.stage + 1)
        : spec.kind === 'grow'
          ? g.state.day
          : spec.kind === 'rally'
            ? g.state.stage + 1
            : g.state.high + 1
    return {
      beat: m.beat,
      revision: m.revision,
      trace: { seed: 0, inputs: m.trace.inputs },
      frame: m.frame,
      position: describe(g),
      point,
    }
  })
  return {
    external: true,
    id: v.id,
    at: v.at,
    pick: v.pick,
    pair,
    stats,
    moments,
    comment: exited ? '' : v.comment.trim(),
  }
}

export function anonymousGame(script: string, images: Library, versions: Subject[]) {
  const items = versions.map(({ id, spec }) => ({ id, spec }))
  return (
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Playfold · 匿名试玩</title></head><body><div id="root"></div><script>window.__ART__=' +
    encode(images) +
    ';window.__SUBJECTS__=' +
    encode(items) +
    ';\n' +
    script.replace(/<\/script/gi, '<\\/script') +
    '\n</script></body></html>'
  )
}
