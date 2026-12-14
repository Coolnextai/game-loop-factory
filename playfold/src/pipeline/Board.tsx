import { useState, useMemo, useEffect, type ReactNode, type CSSProperties } from 'react'
import {
  ArrowUpRight,
  FlaskConical,
  HeartPulse,
  ChevronRight,
  ArrowRight,
  Check,
  Workflow,
  Boxes,
  Pause,
  Play,
  Columns2,
  Clapperboard,
  GitBranch,
  ChevronDown,
  Maximize2,
  Plus,
  Repeat2,
  LoaderCircle,
  Image as Picture,
  FileText,
  ListChecks,
  AudioLines,
  MessagesSquare,
  Layers3,
  PanelLeft,
  Scale,
  MoveHorizontal,
} from 'lucide-react'
import { asset, portrait, sky } from '../bell/art.ts'
import { Btn, IconBtn } from '../components/ui.tsx'
import { ver } from '../canvas/flow.ts'
import {
  type Axis,
  type Verb,
  playbooks,
  axes,
  axisList,
  options,
  partner,
  roleOf,
  type Design,
  chapterNames,
  roomName,
  splitRoad,
  fingerprint,
  smithOn,
} from '../tide/design.ts'
import { graphic } from '../tide/art.ts'
import { take, type Take, splitMoment } from '../tide/pilot.ts'
import { Film, keyFrame, soloReel, useTransport, useFrame, heroMoment } from '../tide/Film.tsx'
import { type Position, head, num, complete, gate, pending } from './line.ts'
import { useWorkshop, type Icon } from './context.tsx'
import { type Metrics, measured, evaluate } from './evidence.ts'
import { Status } from './Studio.tsx'
import { FlowSurface } from './FlowSurface.tsx'
import { nodeGroup } from './flowMap.ts'

export function Title({
  icon: I,
  name,
  meta,
  open,
  last,
}: {
  icon: Icon
  name: string
  meta?: string
  open?: () => void
  last?: ReactNode
}) {
  return (
    <div className="pf-title" data-grab="true">
      <button onClick={open} disabled={!open}>
        <I />
        <b>{name}</b>
      </button>
      {meta && <span>{meta}</span>}
      <div />
      {last ||
        (open && (
          <IconBtn label={'展开' + name} onClick={open}>
            <ArrowUpRight />
          </IconBtn>
        ))}
    </div>
  )
}
function Idle({ text, active, small = false }: { text: string; active?: boolean; small?: boolean }) {
  return (
    <div className={'pf-idle' + (small ? ' is-small' : '')}>
      {active ? <LoaderCircle className="spin" /> : <Workflow />}
      <span>{text}</span>
    </div>
  )
}
function Producer() {
  const { p, d, dialog, done, fresh, live, go } = useWorkshop()
  const o = p.order
  return (
    <div className="pf-producer">
      <section className="pf-box pf-request">
        <Title
          icon={FileText}
          name="创作需求"
          open={() => dialog('order')}
          last={
            <button className="pf-link" onClick={() => fresh(p.q)}>
              另立新项
            </button>
          }
        />
        <button className="pf-brief" title={p.q.brief} onClick={() => dialog('order')}>
          {p.q.brief}
        </button>
      </section>
      <svg width="20" height="30" aria-hidden>
        <path d="M10 0V29M6 24L10 29L14 24" />
      </svg>
      <section className="pf-box pf-planner">
        <Title
          icon={Clapperboard}
          name="AI 制作人"
          meta={o.source === 'local' ? '本地规则' : 'Astra'}
          open={() => dialog('order')}
        />
        {done.producer ? (
          <>
            <button className="pf-plantext" onClick={() => dialog('order')}>
              <b>{axes[o.focus]}</b>
              <span>{o.audience}</span>
              <p>{o.goal}</p>
            </button>
            <div className="pf-assign">
              <button onClick={() => go('mechanics')}>
                <GitBranch />
                {o.rank.length} 套原型
              </button>
              <button onClick={() => dialog('tasks')}>
                {o.unmet.length ? <>{o.unmet.length} 项待定</> : <>任务分派</>}
                <ChevronRight />
              </button>
            </div>
          </>
        ) : (
          <Idle text={'为' + playbooks[d.main].name + '安排制作'} active={!!live} />
        )}
      </section>
    </div>
  )
}
function Solo({ v, index }: { v: Verb; index: number }) {
  const { p, inspect, d, single, live, done } = useWorkshop()
  const data = playbooks[v]
  const exists = !!done[v]
  const reel = useMemo(() => soloReel(d, v), [v, fingerprint(d)])
  return (
    <div className="pf-solo" data-verb={v}>
      <button
        className="pf-solo-film"
        onClick={() => single(v)}
        disabled={!exists}
        aria-label={'试玩' + data.name}
      >
        {exists ? (
          <Film reel={reel} frame={heroMoment(reel, v)} crop={v} width={400} options={{ compact: true }} />
        ) : live?.nodes.includes(v) ? (
          <LoaderCircle className="spin" />
        ) : (
          <em>{String.fromCharCode(65 + index)}</em>
        )}
        {exists && (
          <i>
            <Play fill="currentColor" />
          </i>
        )}
      </button>
      <button className="pf-solo-open" onClick={() => inspect(v)}>
        <strong>
          {data.name}
          <small className={v === d.main ? 'is-main' : ''}>
            {exists ? (splitRoad(d) && v === d.side[2] ? '选路' : roleOf(d, v)) : p.job ? '设计中' : '待制作'}
          </small>
        </strong>
        <span>{data.loop.join(' → ')}</span>
      </button>
    </div>
  )
}
import { activeLab, offersOf } from './concepts.ts'
function Prototypes() {
  const { p, go, done, d, compare, review } = useWorkshop()
  const lab = !review && activeLab(p)
  const rank = p.order.rank
  const ready = rank.filter(v => done[v])
  return (
    <div className={'pf-box pf-design-card' + (lab ? ' pf-has-lab' : '')}>
      <Title
        icon={GitBranch}
        name="玩法设计"
        meta={'主设计师 · ' + rank.length + ' 案'}
        open={() => go('mechanics')}
      />
      {lab && (
        <button className="pf-canvasLab" onClick={() => go('lab')}>
          <FlaskConical />
          <strong>{p.air ? d.wind?.name || '空中动作' : d.sigil?.name || '星台新规则'}</strong>
          <span>{lab.options.length} 套实验</span>
          <ChevronRight />
        </button>
      )}
      <div className="pf-solo-list">
        {rank.map((v, i) => (
          <Solo key={v} v={v} index={i} />
        ))}
        {rank.length <= 2 && (
          <button className="pf-addbranch" onClick={() => go('mechanics', 'mix')}>
            <Plus />
            增加玩法原型
          </button>
        )}
      </div>
      <div className="pf-mixbar">
        <button className="pf-link" onClick={() => go('mechanics', 'mix')}>
          <Layers3 />
          {splitRoad(d) ? '渡口选路' : d.side.length ? '组合 ' + (1 + d.side.length) + ' 套' : '编辑组合'}
          <ChevronRight />
        </button>
        {ready.length >= 2 ? (
          <button onClick={() => compare({ a: 'verb-' + ready[0], b: 'verb-' + ready[1] })}>
            <Columns2 />
            对照试玩
          </button>
        ) : (
          <span>原型可独立玩</span>
        )}
      </div>
    </div>
  )
}
export function Assets({ planned = false }: { planned?: boolean } = {}) {
  const { d, done, inspect, go, live } = useWorkshop()
  const names = {
    visual: '场景美术',
    cast: '主角与 NPC',
    enemies: '小怪与首领',
    quest: '工坊与成长',
  } as const
  return (
    <div className="pf-box pf-art-card">
      <Title
        icon={Picture}
        name="内容制作"
        meta={planned ? '预选素材' : '美术 · 叙事 · 战斗 · 音频'}
        open={() => go('assets')}
      />
      <div className={'pf-art-line' + (smithOn(d) ? ' has-forge' : '')}>
        {(Object.keys(names) as (keyof typeof names)[])
          .filter(k => k !== 'quest' || smithOn(d))
          .map(k => (
            <button onClick={() => inspect(k)} key={k} className={'pf-art-' + k}>
              <div className="pf-art-pic">
                {!planned && !done[k] ? (
                  <Idle
                    text={live?.nodes.includes(k) ? '制作中' : '等待上游'}
                    active={live?.nodes.includes(k)}
                    small
                  />
                ) : k === 'quest' ? (
                  <img src={graphic('tidesmith')} alt="铸铃师朱弦" />
                ) : k === 'visual' ? (
                  <img src={asset(sky(d.sky))} alt={options.sky[d.sky]} />
                ) : k === 'cast' ? (
                  <>
                    <img src={asset(portrait(d.hero))} alt="主角" />
                    <img src={asset(portrait(partner(d)))} alt={d.lines.sender} />
                  </>
                ) : (
                  <>
                    <img src={asset(sky('lunar'))} alt="" />
                    <img src={graphic(d.foe === 'ray' ? 'tideray' : 'tidemoth')} alt="小怪" />
                    <img src={asset('bellwhale')} alt="沉钟鲸" />
                  </>
                )}
              </div>
              <b>
                {names[k]}
                <ChevronRight />
              </b>
            </button>
          ))}
      </div>
      <div className="pf-art-footer">
        <button onClick={() => inspect('narrative')}>
          <MessagesSquare />
          <strong>剧情分支</strong> {planned || done.narrative ? options.story[d.story] : '任务与结局'}
          <ChevronRight />
        </button>
        <button onClick={() => inspect('sound')}>
          <AudioLines />
          {planned || done.sound ? options.music[d.music] : '音乐与音效'}
          <ChevronRight />
        </button>
      </div>
    </div>
  )
}
export function Split({
  reel,
  frame,
  split,
  setSplit,
  large = false,
}: {
  reel: Take
  frame: number
  split: number
  setSplit: (v: number) => void
  large?: boolean
}) {
  return (
    <div
      className={'pf-split' + (large ? ' is-large' : '')}
      style={{ '--part': split + '%' } as CSSProperties}
    >
      <Film
        reel={reel}
        frame={frame}
        width={large ? 1280 : 896}
        options={{ compact: !large, split: split / 100 }}
      />
      {split > 14 && <b className="pf-before">白模</b>}
      {split < 83 && <b className="pf-after">实机</b>}
      <span className="pf-cut">
        <i>
          <MoveHorizontal />
        </i>
      </span>
      <input
        type="range"
        aria-label="同帧白模与实机分界"
        min={0}
        max={100}
        step="1"
        value={split}
        onChange={e => setSplit(+e.target.value)}
      />
    </div>
  )
}
function Output() {
  const { p, d, done, live, inspect, play, bookmark } = useWorkshop()
  const ready = !!done.build,
    box = !!done.box
  const reel = useMemo(() => take(d), [fingerprint(d)])
  const [part, slide] = useState(42)
  const [chapter, choose] = useState(1)
  const frame = keyFrame(reel, chapter)
  const verNo = live?.version ?? num(p)
  const idx = chapterNames.map((_, i) => i).filter(i => i !== 2 || d.story !== 'letter')
  const selected = idx.includes(chapter) ? chapter : 1
  useEffect(() => {
    if (!idx.includes(chapter)) choose(1)
  }, [d.story])
  return (
    <div className="pf-box pf-output">
      <Title
        icon={Boxes}
        name="关卡白模"
        open={() => inspect('box')}
        last={
          <>
            <ArrowRight />
            <button className="pf-build" onClick={() => inspect('build')}>
              <b>实机合成</b>
            </button>
            <span>{verNo ? ver(verNo) : ''}</span>
            <i />
            <IconBtn label="展开实机合成" onClick={() => inspect('build')}>
              <Maximize2 />
            </IconBtn>
          </>
        }
      />
      <div className="pf-shot">
        {done.map ? (
          <Split reel={reel} frame={frame} split={ready ? part : 100} setSplit={ready ? slide : () => {}} />
        ) : (
          <Idle
            text={live?.nodes.includes('map') ? '编排章节与碰撞' : '等待玩法与内容交付'}
            active={live?.nodes.includes('map')}
          />
        )}
      </div>
      <div className="pf-shot-select">
        <button onClick={() => inspect('box')}>
          {box ? <Check /> : <Boxes />}
          {box ? (bookmark?.reachable ?? done.box?.proof?.reachable) + ' 段可达' : '白模验收'}
        </button>
        <label>
          <select value={selected} aria-label="画布章节" onChange={e => choose(+e.target.value)}>
            {idx.map(i => (
              <option value={i} key={i}>
                {'0' + (idx.indexOf(i) + 1) + '  ' + roomName(i, reel.game.port)}
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
        <button onClick={() => slide(ready ? (part === 0 ? 42 : 0) : 100)} disabled={!ready}>
          <PanelLeft />
          {part === 0 ? '看分界' : '全实机'}
        </button>
      </div>
      <div className="pf-playrow">
        <button className="pf-game" onClick={() => inspect('audit')}>
          <b>{p.q.title}</b>
          <small>
            {p.job && live && fingerprint(d) !== fingerprint(live.committed?.d || p.d)
              ? '正在预览待验方案'
              : done.audit
                ? '实机基准 · ' + (bookmark?.percent ?? done.audit.eye?.film.percent ?? 0) + '% 预警达标'
                : box
                  ? ready
                    ? '已合成，待检查'
                    : '可试玩白模'
                  : '等待合成'}
          </small>
        </button>
        <Btn
          icon={<Play fill="currentColor" />}
          kind="primary"
          onClick={() => play({ white: !ready })}
          disabled={!box}
        >
          {ready ? '试玩' : '玩白模'}
        </Btn>
      </div>
    </div>
  )
}
function PairPreview({ a, b, source, target }: { a: Design; b: Design; source: string; target: string }) {
  const { compare } = useWorkshop()
  const A = useMemo(() => take(a, 'keeper'), [fingerprint(a)])
  const B = useMemo(
    () => take(b, source === target ? 'sprinter' : 'keeper'),
    [fingerprint(b), source === target],
  )
  const max = Math.max(A.trace.length, B.trace.length)
  const lab = source.startsWith('sigil-') || source.startsWith('wind-')
  const initial = useMemo(() => (lab ? (a.wind ? 76 : 38) : splitMoment(A, B)), [A, B, lab])
  const { play, toggle, t, seek } = useTransport(max, initial)
  const shots = [useFrame(A, t), useFrame(B, t)]
  const open = () => compare({ a: source, b: target, frame: t })
  const labels = lab
    ? [a.wind?.name || a.sigil?.name, b.wind?.name || b.sigil?.name]
    : source === target
      ? ['救援', '直达']
      : [source, target]
  return (
    <>
      <div className="pf-pair-stills">
        {[A, B].map((v, i) => (
          <button key={i} onClick={open} aria-label={'展开推演 ' + labels[i]}>
            <Film reel={v} frame={t} width={656} options={{ compact: true }} />
            <b>{labels[i]}</b>
            <i>
              {i === 0 ? 'A' : 'B'} · {shots[i].board ? '星台' : playbooks[shots[i].stage.verb].short}
            </i>
          </button>
        ))}
      </div>
      <div className="pf-line-scrub">
        <IconBtn label={play ? '暂停推演' : '播放推演'} onClick={() => toggle(!play)}>
          {play ? <Pause /> : <Play fill="currentColor" />}
        </IconBtn>
        <input
          aria-label="画布平行时间轴"
          type="range"
          min={0}
          max={max}
          value={t}
          onChange={e => seek(+e.target.value)}
        />
        <small>{(t / 60).toFixed(1)} s</small>
      </div>
      <button className="pf-pair-link" onClick={open}>
        {lab ? '两套原创规则' : source !== target ? '同种子 · 版本对照' : '同场景 · 不同策略'}
        <b>
          接管试玩
          <ChevronRight />
        </b>
      </button>
    </>
  )
}
function Trial() {
  const { p, d, done, live, go, compare, review } = useWorkshop()
  const group = offersOf(p)
  const offers = !review && group.length >= 2 ? group : undefined
  const [latest, prior] = p.versions.filter(x => x.d.cycle === 'return')
  const a = p.versions.at(-1) || live?.committed?.versions.at(-1),
    b = live?.committed?.versions[0] || head(p)
  return (
    <div className="pf-box pf-trial-card">
      <Title
        icon={Columns2}
        name="平行推演"
        meta={offers ? '实验室' : !p.job && prior ? '' : '独立试玩'}
        open={() => go('parallel')}
        last={
          offers ? (
            <button className="pf-decision" onClick={() => go('fun')}>
              <HeartPulse />
              乐趣评审
            </button>
          ) : (
            !p.job &&
            prior && (
              <button
                className="pf-decision"
                onClick={() => compare({ a: ver(prior.no), b: ver(latest.no), repeat: true })}
              >
                对照再战
                <ArrowUpRight />
              </button>
            )
          )
        }
      />
      {offers ? (
        <PairPreview
          a={offers[0].d}
          b={offers[1].d}
          source={offers[0].id}
          target={offers[1].id}
          key={'lab' + activeLab(p)?.generation}
        />
      ) : done.trial ? (
        <PairPreview
          a={a?.d || d}
          b={b?.d || d}
          source={ver(a?.no || 1)}
          target={ver(b?.no || 1)}
          key={b?.no || 0}
        />
      ) : (
        <Idle
          text={live?.nodes.includes('trial') ? '对比两条实机路线' : '等待实机验收'}
          active={live?.nodes.includes('trial')}
        />
      )}
    </div>
  )
}
export function MetricStrip({ a, b, open }: { a: Metrics; b: Metrics; open?: (k: Axis) => void }) {
  return (
    <div className="pf-strip">
      {axisList.map(k => {
        const before = measured(a, k),
          after = measured(b, k),
          unit = k === 'art' ? '%' : ''
        const proof = b.proof[k]
        const caption =
          k === 'art'
            ? '预警轮廓'
            : k === 'content'
              ? b.endings.length + ' 个结局'
              : k === 'depth'
                ? proof.includes('渡口可切换过关机制')
                  ? '渡口选路'
                  : proof.includes('替换终幕玩法')
                    ? '终幕换招'
                    : b.spend
                      ? '星砂连技'
                      : proof[0] || '基础动作'
                : k === 'level'
                  ? proof.includes('上下两路均可通关')
                    ? '高低两路'
                    : proof[0] || '基础路线'
                  : b.delivered
                    ? '跨局送信'
                    : b.returned
                      ? '继承再战'
                      : b.forge
                        ? '铸铃强化'
                        : proof[0] || '单局过关'
        return (
          <div key={k}>
            {open && (
              <button
                className="pf-show-evidence"
                title={'定位' + axes[k] + '的对照与实机片段'}
                aria-label={'查看' + axes[k] + '证据'}
                onClick={() => open(k)}
              />
            )}
            <span>{axes[k]}</span>
            <div>
              <span>
                {before}
                {unit}
              </span>
              <ArrowRight />
              <b className={before < after ? 'is-better' : before > after ? 'is-lower' : ''}>
                {after}
                {unit}
              </b>
            </div>
            <small title={proof.join('、')}>{caption}</small>
          </div>
        )
      })}
    </div>
  )
}
function Iteration() {
  const { p, done, live, go, run, step, dialog, reviewRound } = useWorkshop()
  const r = live?.latest || p.rounds[0]
  const first = p.versions.at(-1) || live?.committed?.versions.at(-1)
  const base = first?.results
  const a = base || r?.check[0]
  const last = live?.committed?.versions[0] || head(p)
  const b = useMemo(
    () => (!last ? r?.check[0] : last.no === 1 ? last.results : evaluate(last.d, 0, true)),
    [last?.no, last && fingerprint(last.d), !last && r?.no],
  )
  const jump = (k: Axis) => {
    const rs = p.rounds.filter(x => x.best && x.check[1] && x.accepted !== x.from)
    const winner =
      rs.find(x => x.focus === k && measured(x.check[1]!, k) !== measured(x.check[0], k)) ||
      rs.find(x => measured(x.check[1]!, k) !== measured(x.check[0], k)) ||
      p.rounds.find(x => x.focus === k) ||
      p.rounds[0]
    if (winner) reviewRound(winner.no, k)
    else go('rsi')
  }
  const next = pending(p)
  const busy = !!live?.nodes.includes('rsi')
  const merged = [...(live?.committed?.rounds || []), ...p.rounds]
  const items = live?.latest ? [live.latest, ...merged.filter(x => x.no !== live.latest?.no)] : p.rounds
  const total = items.reduce((n, k) => n + k.tests, 0)
  return (
    <div className="pf-box pf-iteration">
      <Title
        icon={Repeat2}
        name="自动进化"
        meta={r ? 'RSI · ' + r.no + ' 轮 · ' + total + ' 次测试' : 'RSI'}
        open={() => go('rsi')}
        last={
          <button className="pf-decision" onClick={() => go('rsi')}>
            <Scale />
            查看依据
            <ArrowUpRight />
          </button>
        }
      />
      {a && b && done.trial ? (
        <div className="pf-iter-main">
          <div className="pf-iter-path">
            <button onClick={() => go('rsi')}>
              <span>
                {ver(first?.no || 1)} → {ver(live?.version || num(p) || 1)}　同组复测
              </span>
              <span>脚本证据项 / 预警达标率</span>
            </button>
            <MetricStrip a={a} b={b} open={p.job || !p.rounds.length ? undefined : jump} />
          </div>
        </div>
      ) : (
        <Idle text={busy ? live!.status : '等待白模和实机结果，诊断五个方向'} active={busy} />
      )}
      <div className="pf-iter-end">
        <button className="pf-last" onClick={() => go('rsi')}>
          {busy ? <LoaderCircle className="spin" /> : <Repeat2 />}
          <span>
            {busy
              ? live?.status
              : next
                ? '待选版 · ' + next.candidates[next.best].name
                : r && done.rsi
                  ? !!r.accepted && r.accepted !== r.from
                    ? '已合入 · ' + r.candidates[r.best].name
                    : '保留当前版 · ' + axes[r.focus]
                  : '反馈到玩法、关卡与内容'}
          </span>
          <ChevronRight />
        </button>
        {activeLab(p) && (
          <button className="pf-rsi-options pf-prefer" onClick={() => go('fun')}>
            <HeartPulse />
            看玩家偏好
          </button>
        )}
        <button className="pf-rsi-options" onClick={() => dialog('settings')}>
          设置
        </button>
        <Btn
          kind="tint"
          disabled={!complete(p) && !p.job}
          icon={p.job ? <Pause /> : <Repeat2 />}
          onClick={p.job || next ? step : () => run()}
        >
          {p.job ? '暂停制作' : next ? '审核候选' : '再进化一轮'}
        </Btn>
      </div>
    </div>
  )
}

export function Board() {
  const { p, live, update, dialog, review, rewind, bookmark } = useWorkshop()
  const hold = gate(p)
  const blocks: Record<Position, ReactNode> = {
    producer: <Producer />,
    design: <Prototypes />,
    build: <Output />,
    content: <Assets />,
    trial: <Trial />,
    rsi: <Iteration />,
  }

  return (
    <FlowSurface
      blocks={blocks}
      hot={live?.nodes.map(nodeGroup) || []}
      approval={hold ? nodeGroup(hold) : undefined}
      feedback={!!live && (live.nodes.includes('rsi') || live.status.startsWith('合入 '))}
      layout={p.layout}
      onLayout={layout => update(x => ({ ...x, layout }))}
      review={review}
      reviewing={bookmark}
      status={
        <>
          {!p.job && p.events.some(e => e.stage) && (
            <button className="pf-playback" onClick={rewind}>
              <Play /> 回看制作
            </button>
          )}
          <Status />
        </>
      }
      mobileAction={
        <button className="pf-link" onClick={() => dialog('tasks')}>
          <ListChecks />
          任务
        </button>
      }
    />
  )
}
