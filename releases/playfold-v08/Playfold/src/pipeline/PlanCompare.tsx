import { useMemo } from 'react'
import { Columns2, ChevronRight, ArrowUpRight, Route } from 'lucide-react'
import { Title } from './StageTitle.tsx'
import { useStages } from './LevelStages.tsx'
import { contrast, runStars, changeText, shortSequence, type AirExperiment } from './commonInput.ts'
import { type AirLab } from './flightLab.ts'
import { letter } from './concepts.ts'
import { useWorkshop } from './context.tsx'
import type { PlanningProps } from './ProductionMap.tsx'

// All paths share a level, projection, input stream, and stopping frame.
function Routes({ probe, lab, n }: { probe: AirExperiment; lab: AirLab; n: number }) {
  const { gates, radius } = lab.options[probe.owner].routes[probe.index]
  const trace = probe.frames.slice(0, probe.best + 1)
  const range = trace.flat()
  const left = Math.min(...range.map(p => p.x), ...gates.map(g => g[0] - radius)) - 14
  const top = Math.min(...range.map(p => p.y), ...gates.map(g => g[1] - radius)) - 24
  const w = Math.max(...range.map(p => p.x), ...gates.map(g => g[0] + radius)) - left + 18
  const h = Math.max(...range.map(p => p.y), ...gates.map(g => g[1] + radius)) - top + 28
  return (
    <svg
      className="pm-routes"
      viewBox={[left, top, w, h].join(' ')}
      aria-label={'第 ' + probe.best + ' 帧，共 ' + probe.distinct + ' 条不同的飞行结果'}
      role="img"
    >
      {gates.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={radius} fill="#fffaeb" stroke="#cb9b43" strokeWidth={3} />
      ))}
      {lab.options
        .map((_, i) => i)
        .sort((a, b) => Number(a === n) - Number(b === n))
        .map(i => {
          const p = probe.frames[probe.best][i]
          return (
            <g key={i} data-choice={i} data-selected={n === i}>
              <polyline
                points={trace.map(row => row[i].x + ',' + row[i].y).join(' ')}
                fill="none"
                stroke="currentColor"
                strokeWidth={n === i ? 2.5 : 1.7}
                vectorEffect="non-scaling-stroke"
                strokeLinecap="round"
              />
              <circle cx={p.x} cy={p.y} r={9} fill="currentColor" stroke="white" strokeWidth={2} />
            </g>
          )
        })}
    </svg>
  )
}
export function PlanCompare({ lab, n, working, line, open, write }: PlanningProps) {
  const { seeDraft } = useWorkshop()
  const stages = useStages()
  const probe = useMemo(() => lab && contrast(lab.options), [lab])
  const detail = () => (lab && probe ? seeDraft({ kind: 'parallel' }) : line ? open('trial') : write())
  const shots =
    lab && 'stats' in lab && probe?.kind === 'stars'
      ? runStars(lab.options, probe.room, probe.keys)
      : undefined
  return (
    <section className="pf-box pm-trial">
      <Title icon={Columns2} name="平行推演" meta={probe ? '同图 · 同按键' : '立项后验收'} open={detail} />
      {lab && probe ? (
        <div className="pm-probe">
          <button className="pm-probe-title" onClick={detail}>
            <strong>
              {probe.kind === 'stars'
                ? '同按 ' + shortSequence(probe.keys)
                : '第 ' + probe.first + ' 帧开始分开'}
            </strong>
            <span>{probe.distinct} 种结果</span>
          </button>
          {probe.kind === 'air' && !('stats' in lab) && (
            <button className="pm-route-btn" onClick={detail}>
              <Routes probe={probe} lab={lab} n={n} />
            </button>
          )}
          <div className={'pm-outcomes pm-' + probe.kind} role="group" aria-label="选择推演结果">
            {lab.options.map((rule, i) => {
              const after = shots?.at(-1)?.[i],
                before = shots?.at(-2)?.[i]
              const flight = probe.kind === 'air' ? probe.frames[probe.best][i] : undefined
              const delta = before && after ? changeText(before, after) : ''
              return (
                <button
                  key={i}
                  data-choice={i}
                  aria-pressed={n === i}
                  disabled={working}
                  title={rule.name + (delta ? ' · ' + delta : '')}
                  onClick={() => stages.select(i)}
                >
                  <b>{letter(i)}</b>
                  {after ? (
                    <span>
                      <span className="pm-lights" aria-hidden>
                        {Array.from({ length: 7 }, (_, k) => (
                          <i key={k} data-lit={!!(after.bits & (1 << k))}>
                            {k === after.x ? (k === after.y ? '双' : '你') : k === after.y ? '灵' : ''}
                          </i>
                        ))}
                      </span>
                      <small>{delta}</small>
                    </span>
                  ) : flight ? (
                    <>
                      <strong>{rule.name}</strong>
                      <small>穿过 {flight.pass} 环</small>
                    </>
                  ) : null}
                </button>
              )
            })}
          </div>
        </div>
      ) : (
        <div className="pm-wait">
          <Route />
          {working ? '等待玩法设计' : lab ? '当前输入未区分出不同结果' : '实机通过验收后，对照多种策略'}
        </div>
      )}
      <div className="pf-mixbar">
        <button onClick={detail} className="pf-link">
          {probe ? (
            <>
              {probe.kind === 'air' ? '看轨迹' : '看变化'}
              <ArrowUpRight />
            </>
          ) : (
            <>
              推演计划
              <ChevronRight />
            </>
          )}
        </button>
        {line && probe && (
          <button onClick={() => open('trial')}>
            验收任务
            <ChevronRight />
          </button>
        )}
      </div>
    </section>
  )
}
