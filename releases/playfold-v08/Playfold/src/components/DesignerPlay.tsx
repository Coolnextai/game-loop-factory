import { useState, useMemo } from 'react'
import { Play, Lightbulb } from 'lucide-react'
import { questionFor, demonstrations, type Demonstration } from '../core/choice.ts'
import { type Spec, key, has } from '../core/spec.ts'
import { useStudio } from '../studio.tsx'
import { Badge } from './ui.tsx'

export function DesignerPlay({ spec: s }: { spec: Spec }) {
  const ui = useStudio()
  const list = useMemo(() => demonstrations(s), [s])
  const [note, show] = useState(''),
    [confirm, ask] = useState<Demonstration>()
  const reachable = list.filter(x => x.reached)
  const space = s.kind === 'space'
  const fast = reachable.reduce<Demonstration | undefined>(
    (a, b) => (!a || a.trace.inputs.length > b.trace.inputs.length ? b : a),
    undefined,
  )
  const winners = reachable.filter(x => x.value === fast?.value)
  const lead = winners.map(x => x.name).join('与')
  const play = (d: Demonstration, replace = false) => {
    const r = ui.runner.current
    if (!r?.art || key(r.s) !== key(s)) return show('预览仍在加载，稍后可播放。')
    if (
      r.all.length &&
      (!r.assisted || r.phase === 'live') &&
      r.game.state.status === 'playing' &&
      !replace
    ) {
      r.pause()
      ask(d)
      return
    }
    ask(undefined)
    ui.pin(false)
    ui.tag()
    r.pause()
    r.load(d.trace, d.at)
    r.watch()
    show('演示中可按移动键或点击触控按钮接手。接手记录不参与自动优化。')
    const page = r.c.canvas
    page.focus({ preventScroll: true })
    if (page.getBoundingClientRect().top < 0 || page.getBoundingClientRect().bottom > innerHeight) {
      page.scrollIntoView({ block: 'center', behavior: 'instant' })
    }
  }
  const hint = s.mission
    ? questionFor(s).test
    : space
      ? fast && reachable.length >= 2
        ? (winners.length === reachable.length
            ? '用时相近。'
            : lead + (winners.length === 1 ? '先到。' : '用时相近，先到站。')) +
          (has(s, 'archive') && !winners.some(d => d.name === '侧翼绕行')
            ? '想找齐日志，试试从侧翼绕行。'
            : has(s, 'oxygen')
              ? '比较余氧，看看多走几秒值不值。'
              : '比较受损情况，看看哪条路更稳。')
        : '单图结果仅记录开局 30 秒内的尝试。'
      : questionFor(s).test
  return (
    <section className="design-section designer-play">
      <h3>
        决策演示{' '}
        <Badge>
          {s.mission === 'flight'
            ? '首座引力环'
            : s.mission === 'escape'
              ? '第一道安全门'
              : space
                ? '首座中继站'
                : '当前地图'}
        </Badge>
      </h3>
      <div className="demo-list">
        {list.map(d => (
          <button
            key={d.name}
            aria-label={'演示' + d.name}
            disabled={!d.trace.inputs.length || !!ui.busy}
            title={d.detail}
            onClick={() => play(d)}
          >
            <Play size={14} />
            <b>{d.name}</b>
            <small>{d.detail}</small>
            <em>{d.value}</em>
          </button>
        ))}
      </div>
      {confirm ? (
        <div className="demo-confirm">
          <p>演示会替换当前未结束的试玩。</p>
          <div>
            <button className="text-action" onClick={() => ask(undefined)}>
              保留试玩
            </button>
            <button className="text-action accent" onClick={() => play(confirm, true)}>
              开始演示
            </button>
          </div>
        </div>
      ) : (
        <p className="demo-tip">
          <Lightbulb size={14} />
          <span>{note || '脚本试玩。' + hint}</span>
        </p>
      )}
    </section>
  )
}
