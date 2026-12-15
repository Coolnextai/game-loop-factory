import { useState, useEffect, useMemo } from 'react'
import { ArrowLeft, ArrowRight, Hand, Pause, Play, GitBranch } from 'lucide-react'
import { Btn, IconBtn } from '../components/ui.tsx'
import { Film, useFrame, useTransport } from '../tide/Film.tsx'
import { approaches, nextTake, take, type Approach } from '../tide/pilot.ts'
import { type Design, playbooks } from '../tide/design.ts'
import { type Point, type Branch, decisions, pickPoint, forkAt, forkNames } from './forks.ts'
import { useWorkshop, type Custom } from './context.tsx'
import { remember, writePair } from './links.ts'

type Version = { id: string; name: string; d: Design }
function BranchView({
  branch,
  side,
  at,
  white,
  stress,
}: {
  branch: Branch
  side: string
  at: number
  white: boolean
  stress: boolean
}) {
  const { play } = useWorkshop()
  const { reel, name, wave } = branch
  const g = useFrame(reel, at)
  const cue = g.logs.at(-1)
  const ended = g.screen === 'won' || g.screen === 'lost'
  const now = ended
    ? g.result || g.reason
    : g.screen === 'play'
      ? playbooks[g.stage.verb].name
      : forkNames[g.screen as keyof typeof forkNames]
  return (
    <article className="pf-pane pf-ab">
      <div className="pf-ab-choice">
        <b>{side}</b>
        <strong>{name}</strong>
        <span className="pf-fork-now">{now}</span>
      </div>
      <div className="pf-cam-body">
        <Film
          reel={reel}
          frame={at}
          width={1088}
          options={{ box: white, hud: true }}
          label={side + ' ' + name}
        />
        <div className="pf-ab-caption">
          <span>{cue?.note || '出发'}</span>
          <small>{g.t} F</small>
        </div>
      </div>
      <div className="pf-ab-result">
        <div>
          <b>{stress && wave && at >= wave.at ? '首浪 · ' + wave.result : g.health + ' 点心火'}</b>
          <span>
            {g.damage} 次受击 · {g.dust} 星砂 · {g.assists} 次援护
          </span>
        </div>
        <Btn
          kind="tint"
          icon={<Hand />}
          onClick={() =>
            play({
              title: name,
              d: reel.d,
              entry: reel.entry,
              seed: reel.seed,
              prefix: reel.trace.slice(0, at),
              white,
            })
          }
        >
          接管 {side}
        </Btn>
      </div>
    </article>
  )
}
function Result({ v, side, stress }: { v: Branch; side: string; stress: boolean }) {
  const g = v.reel.game
  return (
    <div className="pf-fork-finish">
      <b>
        {side}　{v.name}
      </b>
      <span>{g.result || g.reason || '脚本未完成'}</span>
      <p>{v.detail}</p>
      <dl>
        {stress && (
          <>
            <dt>第一波来潮</dt>
            <dd>{v.wave?.result || '未到达'}</dd>
          </>
        )}
        {v.atBoss && (
          <>
            <dt>首领战开场</dt>
            <dd>{playbooks[v.atBoss].name}</dd>
          </>
        )}
        <dt>受击 / 援护</dt>
        <dd>
          {g.damage} 次 / {g.assists} 次
        </dd>
        <dt>剩余星砂 / 继承潮印</dt>
        <dd>
          {g.dust} / {g.inherit}
        </dd>
        <dt>本局时长</dt>
        <dd>{(g.t / 60).toFixed(2)} 秒</dd>
      </dl>
    </div>
  )
}
function Outcome({
  point,
  stress,
  white,
  link,
  frame,
}: {
  point: Point
  stress: boolean
  white: boolean
  link: Custom
  frame?: number
}) {
  const { a, b, total, startA, startB, anchor, moment } = useMemo(
    () => forkAt(point, stress),
    [point, stress],
  )
  const [speed, rate] = useState(1)
  const { t, seek, play, toggle } = useTransport(total, frame ?? moment, speed)
  useEffect(() => {
    if (play) return
    const timer = window.setTimeout(
      () =>
        remember(q => {
          if (q.get('view') === 'parallel')
            writePair(q, { ...link, frame: t, white, fork: point.id, hesitate: stress })
        }),
      140,
    )
    return () => window.clearTimeout(timer)
  }, [play, t, white, point, stress, link])
  return (
    <>
      <div
        className="pf-abgrid"
        onClickCapture={e => {
          if ((e.target as Element).closest('button')) toggle(false)
        }}
      >
        <BranchView side="A" branch={a} at={t + startA} white={white} stress={stress} />
        <BranchView side="B" branch={b} at={t + startB} white={white} stress={stress} />
      </div>
      <section className="pf-pane pf-transport pf-fork-play">
        <div className="pf-track">
          <button className="pf-link" onClick={() => seek(anchor ? 0 : point.frame)}>
            {anchor ? '首浪之前' : '回到选择'}
          </button>
          <IconBtn label="上一帧" onClick={() => seek(t - 1)}>
            <ArrowLeft />
          </IconBtn>
          <IconBtn label={play ? '暂停双屏' : '播放双屏'} onClick={() => toggle(!play)}>
            {play ? <Pause /> : <Play fill="currentColor" />}
          </IconBtn>
          <IconBtn label="下一帧" onClick={() => seek(t + 1)}>
            <ArrowRight />
          </IconBtn>
          <input
            aria-label="选择对照时间轴"
            type="range"
            min={0}
            max={total}
            value={t}
            onChange={e => seek(+e.target.value)}
          />
          <span>{((t - (anchor || point.frame)) / 60).toFixed(2)} 秒</span>
          <select aria-label="回放倍速" value={speed} onChange={e => rate(+e.target.value)}>
            {[0.25, 0.5, 1, 2, 4].map(n => (
              <option key={n} value={n}>
                {n}×
              </option>
            ))}
          </select>
          <button className="pf-link" onClick={() => seek(moment)}>
            {anchor ? '定位首浪' : '定位分歧'}
          </button>
          <button className="pf-link" onClick={() => seek(total)}>
            看结果
          </button>
        </div>
        <p>
          <GitBranch /> {point.source.entry.lap ? '继承再战' : '首局'} · 前 {point.frame} 帧按键相同，手持{' '}
          {point.dust} 星砂。
          {anchor
            ? '首领战开场至第一波来潮不操作，双屏按各自受潮时刻对齐。'
            : stress
              ? '部分路线未触发首浪，双屏按选择帧对齐。'
              : '选择后沿用同一策略，按局面分别操作。时间以选择前一帧为零。'}
        </p>
      </section>
      <section className="pf-pane pf-fork-summary">
        <div className="pf-subhead">
          <b>两种选择的后果</b>
          <span>本次脚本推演 · 种子 {point.source.seed}</span>
        </div>
        <div className="pf-abgrid">
          <Result v={a} side="A" stress={stress} />
          <Result v={b} side="B" stress={stress} />
        </div>
        <p>只改变这一帧的决定，之后的行动和选择可能随之变化。脚本结果无法说明真人偏好。</p>
      </section>
    </>
  )
}
export function DecisionPair({
  initial,
  versions,
  white,
  seed,
}: {
  initial: Custom
  versions: Version[]
  white: boolean
  seed: number
}) {
  const { reviewRound } = useWorkshop()
  const [version, select] = useState(initial.b)
  const v = versions.find(x => x.id === version) || versions[0]
  const [strategy, setStrategy] = useState<Approach>(initial.strategy || 'keeper')
  const [requested, setRequest] = useState(initial.fork)
  const [repeat, lap] = useState(!!initial.repeat)
  const [wait, delay] = useState(!!initial.hesitate)
  const [edited, change] = useState(false)
  const [start, next] = useMemo(() => {
    const a = take(v.d, strategy, seed)
    return [a, nextTake(a)] as const
  }, [v.d, strategy, seed])
  const points = useMemo(() => [decisions(start), next ? decisions(next) : []], [start, next])
  const current = next && repeat ? 1 : 0
  const point = pickPoint(points[current], requested)
  const stress = !!(wait && point?.id === 'route')
  const sameVersion = v.id === initial.b
  const link: Custom = {
    ...(sameVersion ? initial : {}),
    a: sameVersion ? initial.a : v.id,
    b: v.id,
    repeat: !!current,
    seed,
    strategy,
    second: strategy,
    same: false,
    white,
  }
  // A new version or strategy must recalculate both the available choices and their costs.
  const adjust = () => {
    change(true)
    delay(false)
  }
  useEffect(() => {
    if (point) return
    remember(q => {
      if (q.get('view') === 'parallel')
        writePair(q, { ...link, fork: requested || 'route', frame: undefined, hesitate: false })
    })
  }, [point, version, strategy, seed, repeat, white])
  return (
    <>
      <div className="pf-fork-tools">
        <select
          className="pf-select"
          aria-label="对照版本"
          value={v.id}
          onChange={e => {
            adjust()
            select(e.target.value)
          }}
        >
          {versions.map(x => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <select
          className="pf-select"
          aria-label="共用试玩策略"
          value={strategy}
          onChange={e => {
            adjust()
            setStrategy(e.target.value as Approach)
          }}
        >
          {Object.entries(approaches).map(([id, name]) => (
            <option value={id} key={id}>
              {name}
            </option>
          ))}
        </select>
        <select
          className="pf-select"
          aria-label="对照选择"
          value={point ? current + '-' + point.id : ''}
          onChange={e => {
            adjust()
            const found = points
              .flat()
              .find(x => Number(!!x.source.entry.lap) + '-' + x.id === e.target.value)
            if (found) {
              lap(!!found.source.entry.lap)
              setRequest(found.id)
            }
          }}
        >
          {!point && (
            <option value="" disabled>
              无可用选择
            </option>
          )}
          {points.map(
            (list, i) =>
              list.length > 0 && (
                <optgroup key={i} label={i ? '继承再战' : '首局'}>
                  {list.map(x => (
                    <option key={x.id} value={i + '-' + x.id} disabled={!x.canAfford}>
                      {i ? '再战' : '首局'} · {forkNames[x.id]}
                      {x.canAfford ? '' : '（星砂不足）'}
                    </option>
                  ))}
                </optgroup>
              ),
          )}
        </select>
        {point?.id === 'route' && (
          <div className="pf-mini-pick">
            <button
              aria-pressed={!stress}
              onClick={() => {
                change(true)
                delay(false)
              }}
            >
              正常应对
            </button>
            <button
              aria-pressed={stress}
              onClick={() => {
                change(true)
                delay(true)
              }}
            >
              首浪停手
            </button>
          </div>
        )}
      </div>
      {sameVersion && !!initial.round && (
        <button
          className="pf-link pf-return"
          onClick={() => reviewRound(initial.round!, initial.axis, initial.candidate)}
        >
          <ArrowLeft />
          返回第 {initial.round} 轮的验证依据
        </button>
      )}
      {requested && point && (point.id !== requested || !!current !== repeat) && (
        <p className="pf-fork-warning">
          这条记录未满足{repeat ? '再战' : '首局'}「{forkNames[requested]}」的条件，已定位到可执行的「
          {forkNames[point.id]}」。
        </p>
      )}
      {point ? (
        <Outcome
          key={[v.id, seed, strategy, current, point.id, +stress].join('/')}
          point={point}
          stress={stress}
          white={white}
          link={link}
          frame={
            !edited && seed === (initial.seed ?? 17) && point.id === initial.fork && !!current === repeat
              ? initial.frame
              : undefined
          }
        />
      ) : (
        <div className="pf-pane">
          <p role="status">
            本次策略没有走到能同时选择两项的节点。试试「救援留砂」，或切换到含支线的完整版本。
          </p>
        </div>
      )}
    </>
  )
}
