import { useMemo, useState } from 'react'
import { ChevronDown, Split } from 'lucide-react'
import { type Action, type Sigil, type Orb, symbols, actions, objective } from '../tide/sigil.ts'
import { type Wind, links, impulses, floorY } from '../tide/wind.ts'
import {
  type StarExperiment,
  type AirExperiment,
  type DraftRule,
  starObservation,
  airObservation,
  changeText,
  positions,
  runStars,
  runAir,
  contrast,
  finalRule,
  shortSequence,
} from './commonInput.ts'
import { letter } from './concepts.ts'
const slots = [0, 1, 2, 3, 4, 5, 6]
function boardAlt(g: Orb) {
  return (
    '你在第 ' +
    (g.x + 1) +
    ' 格，灯灵在第 ' +
    (g.y + 1) +
    ' 格。' +
    (g.bits ? '亮灯在第 ' + positions(g.bits).join('、') + ' 格。' : '还没有灯亮起。') +
    '收光 ' +
    g.bank +
    '。'
  )
}
function Stars({ all, probe, selected }: { all: Sigil[]; probe: StarExperiment; selected: number }) {
  const origin = probe.keys.at(-1)!
  const [last, setLast] = useState<Action>(origin)
  const sequence = [...probe.keys.slice(0, -1), last]
  const [frame, step] = useState(sequence.length)
  const shots = runStars(all, probe.room, sequence)
  const states = shots[frame]
  const prev = shots[Math.max(frame - 1, 0)]
  const count = new Set(states.map(starObservation)).size
  return (
    <>
      <div className="ci-row">
        <strong>
          {letter(probe.owner)} 的第 {probe.index + 1} 关起点
        </strong>
        <div role="group" aria-label="逐步对照">
          {shots.map((_, i) => (
            <button key={i} aria-pressed={frame === i} onClick={() => step(i)}>
              {i === 0 ? '起点' : i + ' · ' + symbols[sequence[i - 1]]}
            </button>
          ))}
        </div>
      </div>
      <div className="ci-stars" data-step={frame} data-results={count} aria-live="polite">
        {states.map((g, i) => (
          <div key={i} className={selected === i ? 'ci-focus' : ''}>
            <b>{letter(i)}</b>
            <div className="ci-cells" aria-label={boardAlt(g)} role="img">
              {slots.map(x => (
                <i
                  key={x}
                  data-lit={!!(g.bits & (1 << x))}
                  data-change={!!((g.bits ^ prev[i].bits) & (1 << x))}
                >
                  <span>{g.x === x ? (g.y === x ? '你·灵' : '你') : g.y === x ? '灵' : ''}</span>
                  {x + 1}
                </i>
              ))}
            </div>
            <span>
              <strong>
                {frame ? changeText(prev[i], g) : '相同起点'}
                {objective(all[i].logic, probe.room, g) ? ' · 达成目标' : ''}
              </strong>
              <small>{frame ? finalRule(all[i], sequence[frame - 1], prev[i]) : boardAlt(g)}</small>
            </span>
          </div>
        ))}
      </div>
      <div className="ci-row ci-bottom">
        <div>
          <span>换最后一步</span>
          <div role="group" aria-label="替换最后按键">
            {actions.map(k => (
              <button
                key={k}
                aria-pressed={last === k}
                onClick={() => {
                  setLast(k)
                  step(sequence.length)
                }}
              >
                {symbols[k]}
              </button>
            ))}
          </div>
        </div>
        <span>
          {frame ? '第 ' + frame + ' 步，' + count + ' 种结果' : '试试上面的按键'}　·　紫色为亮灯，灵代表灯灵
        </span>
      </div>
      <p>
        各套规则共用同一起点。按箭头顺序结算，条件满足才触发。这里只比较可见变化，原来的关卡和试玩进度不变。
      </p>
    </>
  )
}
const maskText = (k: number) =>
  [k & 1 ? '←' : k & 2 ? '→' : '', k & 4 ? '空格' : ''].filter(Boolean).join(' + ') || '松开按键'
function Flight({ all, probe, selected }: { all: Wind[]; probe: AirExperiment; selected: number }) {
  const [shift, setShift] = useState(0)
  const [cursor, seek] = useState<number>()
  const series = useMemo(
    () => (shift ? runAir(all, probe.owner, probe.index, shift) : probe),
    [all, shift, probe],
  )
  const end = series.frames.length - 1
  const frame = Math.min(cursor ?? (series.best || end), end)
  const room = all[probe.owner].routes[probe.index]
  const row = series.frames[frame]
  const count = new Set(row.map(airObservation)).size
  const g = room.gates
  const roof = Math.min(
    0,
    ...series.frames.flatMap(s => s.map(v => v.y - 38)),
    ...g.map(v => v[1] - room.radius - 30),
  )
  const xmax = Math.max(
    680,
    ...series.frames.flatMap(s => s.map(v => v.x + 50)),
    ...g.map(v => v[0] + room.radius + 45),
  )
  return (
    <>
      <div className="ci-row">
        <strong>
          {letter(probe.owner)} 的第 {probe.index + 1} 关参考航线
        </strong>
        <div role="group" aria-label="调整各套动作的发力时机">
          {[-6, 0, 6].map(d => (
            <button
              key={d}
              disabled={d < 0 && room.plan.fire + d <= room.plan.jump + 1}
              aria-pressed={shift === d}
              onClick={() => {
                setShift(d)
                seek(undefined)
              }}
            >
              {d === 0 ? '原时机' : d < 0 ? '提前 6 帧' : '推迟 6 帧'}
            </button>
          ))}
        </div>
      </div>
      <div className="ci-flights" data-frame={frame} data-results={count} aria-live="polite">
        {row.map((f, i) => (
          <div key={i} className={selected === i ? 'ci-focus' : ''}>
            <div>
              <b>{letter(i)}</b>
              <span>
                <strong>
                  {f.combo
                    ? links[all[i].law.link]
                    : f.cast
                      ? impulses[all[i].law.impulse]
                      : f.charge
                        ? '已蓄风'
                        : '尚未蓄风'}
                </strong>
                <small>
                  穿环 {f.pass} / {g.length}
                  <span>
                    坐标 {f.x}, {f.y}
                  </span>
                </small>
              </span>
            </div>
            <svg
              viewBox={'0 ' + roof + ' ' + xmax + ' ' + (floorY + 16 - roof)}
              role="img"
              aria-label={letter(i) + ' 的实际航线，穿过 ' + f.pass + ' 个风环'}
            >
              <path d={'M 24 ' + (floorY - 18) + ' H ' + (xmax - 24)} stroke="#dadce9" strokeWidth={4} />
              {g.map(([x, y], j) => (
                <circle
                  key={j}
                  cx={x}
                  cy={y}
                  r={room.radius}
                  fill={f.pass > j ? '#f7db9b' : 'none'}
                  stroke="#cf942f"
                  strokeWidth={8}
                />
              ))}
              <polyline
                fill="none"
                stroke="currentColor"
                strokeWidth={10}
                strokeLinejoin="round"
                points={series.frames
                  .slice(0, frame + 1)
                  .map(arr => arr[i].x + ',' + arr[i].y)
                  .join(' ')}
              />
              <circle fill="currentColor" stroke="#fff" strokeWidth={5} cx={f.x} cy={f.y} r={22} />
            </svg>
          </div>
        ))}
      </div>
      <div className="ci-scrub">
        <button disabled={!series.first} onClick={() => seek(series.first)}>
          首次分开
        </button>
        <input
          type="range"
          aria-label="逐帧对比各套动作"
          min={0}
          max={end}
          value={frame}
          aria-valuetext={'第 ' + frame + ' 帧，共 ' + end + ' 帧'}
          style={{ backgroundSize: (100 * frame) / Math.max(1, end) + '% 4px,100% 4px' }}
          onChange={e => seek(+e.target.value)}
        />
        <span>
          第 {frame} 帧 · {frame ? maskText(series.keys[frame - 1]) : '起点'}
        </span>
      </div>
      <p>
        所有方案共用相同的风环、起跳与按键。
        {series.first
          ? '位置或穿环数从第 ' + series.first + ' 帧开始不同。'
          : '这次操作没有分出不同的位置或穿环数。'}
        {series.fire <= end ? '第 ' + series.fire + ' 帧尝试空中发力。' : '本次未到空中发力时刻。'}
        坐标取角色中心，纵坐标越小飞得越高。结果仅代表这次操作。
      </p>
    </>
  )
}
function Example({
  list,
  selected,
  probe,
  expanded,
}: {
  expanded?: boolean
  list: DraftRule[]
  selected: number
  probe: StarExperiment | AirExperiment
}) {
  const [open, expand] = useState(!!expanded)
  const label =
    probe.kind === 'stars'
      ? '同按 ' + shortSequence(probe.keys) + '，出现 ' + probe.distinct + ' 种结果'
      : '相同按键，从第 ' + probe.first + ' 帧出现差异'
  return (
    <div className="ci-example" onKeyDown={e => e.stopPropagation()}>
      <button type="button" className="ci-toggle" aria-expanded={open} onClick={() => expand(!open)}>
        <Split />
        <span>{open ? '同一组按键，逐步对照' : ' ' + label}</span>
        <strong>{open ? '收起' : probe.kind === 'stars' ? '看变化' : '看轨迹'}</strong>
        <ChevronDown />
      </button>
      {open && (
        <div className="ci-body">
          {probe.kind === 'stars' ? (
            <Stars all={list as Sigil[]} probe={probe} selected={selected} />
          ) : (
            <Flight all={list as Wind[]} probe={probe} selected={selected} />
          )}
        </div>
      )}
    </div>
  )
}
export function InputContrast({
  list,
  selected,
  expanded,
}: {
  list: DraftRule[]
  selected: number
  expanded?: boolean
}) {
  const probe = useMemo(() => contrast(list), [list])
  if (!probe) return null
  return (
    <Example expanded={expanded} list={list} probe={probe} key={JSON.stringify(list)} selected={selected} />
  )
}
