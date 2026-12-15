import { useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import {
  ArrowRight,
  ChartNoAxesCombined,
  ArrowUpRight,
  Check,
  CheckCheck,
  ChevronRight,
  Boxes,
  Clapperboard,
  Code2,
  Expand,
  Gamepad2,
  Layers3,
  LoaderCircle,
  MonitorPlay,
  Music2,
  Paintbrush,
  PanelTop,
  PenTool,
  Play,
  Repeat2,
  ScanEye,
  SlidersHorizontal,
  Sparkles,
  Split,
  Target,
  WandSparkles,
  Workflow,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useWorkshop } from './context.tsx'
import { useStudio } from '../studio.tsx'
import { message } from '../components/ui.tsx'
import { stagedCopy } from './check.ts'
import { useQuick } from './quickContext.tsx'
import { type ModuleKey } from './modulePlan.ts'
import { type Node } from './plan.ts'
import { complete, gate, head, pending, start } from './line.ts'
import { type Lane, laneReel, levelFrame, levelStart, levelText, levelProof } from './levels.ts'
import { useStages, SegmentPicker } from './LevelStages.tsx'
import { labCompare } from './concepts.ts'
import { experienceGoal, assessLanes, coreName, coreReason, testReward } from './prototype.ts'
import { productionReport, type UnitKind, type Dimension, representative } from './production.ts'
import { type Position } from './line.ts'
import { type Start } from '../tide/Player.tsx'
import { Film } from '../tide/Film.tsx'
import { take } from '../tide/pilot.ts'
import { impulses, links } from '../tide/wind.ts'
import { describe } from '../tide/sigil.ts'
import { graphic } from '../tide/art.ts'
import { sourceOf } from '../tide/media.ts'
import { asset, portrait, sky } from '../bell/art.ts'
import { fingerprint, axes, playbooks } from '../tide/design.ts'
import { ver } from '../canvas/flow.ts'
import { fieldCount } from './field.ts'
import { FieldPlayer } from './FieldPlayer.tsx'
import { ProductionReview } from './ProductionReview.tsx'
import type { PlanningProps } from './ProductionMap.tsx'
import './stageCanvas.css'
import { BenchPanel, type BenchTab } from './bench/BenchPanel.tsx'
import { weaveName } from '../tide/weave.ts'
import { remember } from './links.ts'
import { latestReading } from './bench/report.ts'
import { cueReceipt } from './bench/sight.ts'

type Tab =
  | 'bench'
  | 'field'
  | 'goal'
  | 'lanes'
  | 'probe'
  | 'refine'
  | 'core'
  | 'targets'
  | 'quality'
  | 'repeat'
  | 'release'
type Edge = [string, string, ('loop' | 'main' | 'flow')?]
type Sheet = { tab: Tab; bench?: BenchTab; unit?: UnitKind; dimension?: Dimension }
type Props = {
  compact?: boolean
  full?: () => void
  play?: (s: Start) => void
  plan?: PlanningProps
  detail?: () => void
  onInspect?: (open: boolean) => void
}
const roles: { name: string; id: Node; icon: LucideIcon; open: ModuleKey }[] = [
  { name: '策划', id: 'map', icon: PenTool, open: 'map' },
  { name: '程序', id: 'code', icon: Code2, open: 'code' },
  { name: '美术', id: 'visual', icon: Paintbrush, open: 'scene' },
  { name: '动画', id: 'animate', icon: Clapperboard, open: 'motion' },
  { name: '技术美术', id: 'tech', icon: WandSparkles, open: 'fx' },
  { name: 'UI', id: 'hud', icon: PanelTop, open: 'hud' },
  { name: '音乐音效', id: 'sound', icon: Music2, open: 'music' },
]
const secondary: [ModuleKey, string][] = [
  ['narrative', '剧情'],
  ['cast', '角色与 NPC'],
  ['enemies', '小怪与首领'],
  ['prop', '3D 道具'],
  ['sfx', '音效'],
  ['voice', '配音'],
]
function ruleLine(lane: Lane) {
  const { d } = lane
  if (d.voyage) return { delay: '右船延迟一步', relay: '轮流操舵', mirror: '两船反向移动' }[d.voyage.motion]
  if (d.wind) return impulses[d.wind.law.impulse] + ' → ' + links[d.wind.law.link]
  if (d.sigil) return describe(d.sigil.logic)[0]
  return playbooks[d.main].loop.slice(0, 2).join(' → ')
}
function Paths({ parent, edges }: { parent: RefObject<HTMLDivElement | null>; edges: Edge[] }) {
  const svg = useRef<SVGSVGElement>(null)
  const [lines, set] = useState<{ d: string; state: string }[]>([])
  const key = JSON.stringify(edges)
  useLayoutEffect(() => {
    const el = svg.current?.parentElement || parent.current
    if (!el) return
    const items = Array.from(el.querySelectorAll<HTMLElement>('[data-pin]'))
    function draw() {
      if (!el) return
      const outer = el.getBoundingClientRect(),
        s = el.offsetWidth / outer.width || 1
      const rect = (id: string) => {
        const node = items.find(x => x.dataset.pin === id)
        if (!node) return
        const r = node.getBoundingClientRect()
        return { x: (r.left - outer.left) * s, y: (r.top - outer.top) * s, w: r.width * s, h: r.height * s }
      }
      const narrow = outer.width < 735
      // At phone widths the lane columns share one inlet and one outlet.
      // Keep the individual horizontal links between each rule and its own blockout.
      const routes = edges.flatMap(([from, to, state]) => {
        if (narrow && ((from === 'lead' && to !== 'a0') || (to === 'probes' && from !== 'b0'))) return []
        const a = rect(narrow && to === 'probes' ? 'boxes' : from),
          b = rect(narrow && from === 'lead' ? 'lanes' : to)
        if (!a || !b || !a.w || !b.w) return []
        const ax = a.x + a.w,
          ay = a.y + a.h / 2,
          bx = b.x,
          by = b.y + b.h / 2
        const mid = (ax + bx) / 2
        let d = 'M ' + ax + ' ' + ay + ' C ' + mid + ' ' + ay + ' ' + mid + ' ' + by + ' ' + bx + ' ' + by
        if (narrow) {
          if (from === 'lead' || from === 'roles' || from === 'scope') {
            const x = b.x + b.w / 2
            d = 'M ' + x + ' ' + (a.y + a.h) + ' V ' + b.y + ' m -2.5 -4 l 2.5 4 2.5 -4'
          } else if (to === 'probes' || from === 'checks') {
            const x = a.x + a.w * 0.36,
              y = a.y + a.h,
              z = b.x + b.w / 2,
              m = Math.min(b.y, from === 'checks' ? (rect('repeat')?.y ?? b.y) : b.y) - 7
            d = 'M ' + x + ' ' + y + ' V ' + m + ' H ' + z + ' V ' + b.y + ' m -2.5 -4 l 2.5 4 2.5 -4'
          } else if (state === 'loop') {
            const x = a.x + a.w * 0.8,
              y = b.y + b.h,
              z = b.x + b.w * 0.84
            d =
              from === 'refine'
                ? 'M ' + x + ' ' + a.y + ' V ' + (y + 10) + ' H ' + z + ' V ' + y
                : 'M ' + a.x + ' ' + ay + ' H -6 V ' + (y + 8) + ' H ' + (b.x + 17) + ' V ' + y
          }
          return [{ d, state: from === 'lead' || to === 'probes' ? 'main' : state || 'flow' }]
        }
        if (state === 'loop') {
          const x = a.x + a.w / 2,
            y = b.x + b.w / 2,
            h = el.offsetHeight - 5
          d =
            'M ' +
            x +
            ' ' +
            (a.y + a.h) +
            ' V ' +
            (h - 9) +
            ' Q ' +
            x +
            ' ' +
            h +
            ' ' +
            (x - 9) +
            ' ' +
            h +
            ' H ' +
            (y + 9) +
            ' Q ' +
            y +
            ' ' +
            h +
            ' ' +
            y +
            ' ' +
            (h - 9) +
            ' V ' +
            (b.y + b.h + 1) +
            ' m -3 4 l 3 -4 3 4'
        }
        return [{ d, state: state || 'flow' }]
      })
      set(routes)
    }
    const watch = new ResizeObserver(draw)
    for (const item of [el, ...items]) watch.observe(item)
    draw()
    return () => watch.disconnect()
  }, [key, parent])
  return (
    <svg ref={svg} className="pc-edges" aria-hidden="true">
      {lines.map(({ d, state }, i) => (
        <path d={d} data-kind={state} key={i} />
      ))}
    </svg>
  )
}
function Shot({ lane, segment, box = true }: { lane: Lane; segment: number; box?: boolean }) {
  const reel = useMemo(
    () => (box ? laneReel(lane, segment) : take(lane.d, 'keeper', 17)),
    [fingerprint(lane.d), segment, box],
  )
  return (
    <span className="pc-thumb">
      <Film
        reel={reel}
        frame={levelFrame(reel, box ? reel.entry.room! : 0)}
        options={{ box, compact: true }}
        width={416}
        label={(box ? '白模 ' : '实机 ') + lane.code + ' · ' + lane.name}
      />
      {box && !levelProof(reel, segment) && <i>待查</i>}
    </span>
  )
}
function SheetFrame({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      className="pc-sheet"
      ref={ref}
      aria-label={title}
      onCancel={e => {
        e.preventDefault()
        close()
      }}
      onClick={e => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect()
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close()
        }
      }}
    >
      <div className="pc-sheet-title">
        <b>{title}</b>
        <button aria-label="关闭面板" onClick={close}>
          <X />
        </button>
      </div>
      <div className="pc-sheet-body">{children}</div>
    </dialog>
  )
}
const names: Record<Tab, string> = {
  field: '白模独立试玩',
  goal: 'AI 制作人 · 体验目标',
  lanes: '玩法设计与关卡白模',
  probe: '平行试玩与行为验证',
  refine: 'RSI · 玩法自主进化',
  core: '核心玩法确认',
  targets: '代表性关卡与品质目标',
  quality: '三项质量验收',
  bench: 'Game Quality Bench',
  repeat: '同品质复做与成本验证',
  release: '正式生产',
}
function qualityFlag(k: 'play' | 'visual' | 'engine', x?: boolean) {
  return x === true
    ? '达标'
    : x === false
      ? '返工'
      : { play: '待试玩', visual: '待验收', engine: '待实测' }[k]
}

export function StageCanvas({ compact, full, play, plan, detail, onInspect }: Props) {
  const w = useWorkshop(),
    quick = useQuick(),
    s = useStages()
  const { p, done, live } = w
  const ui = useStudio()
  function copyPipeline() {
    try {
      if ((ui.w.pipeline?.projects.length || 0) >= 64) throw Error('项目已满，请先导出并整理已有项目。')
      const copy = stagedCopy(p)
      close()
      w.insert(copy)
    } catch (e) {
      ui.toast(message(e))
    }
  }
  const [sheet, show] = useState<Sheet | undefined>(() => {
    const search = new URLSearchParams(location.search)
    const request = search.get('bench')
    const bench = request === 'proof' || request === 'study' || request === 'review' ? 'slice' : request
    if (
      !plan &&
      w.view === 'canvas' &&
      (bench === 'prototype' ||
        bench === 'slice' ||
        bench === 'history' ||
        (bench === 'create' && !!p.d.voyage))
    )
      return { tab: 'bench', bench }
  })
  const measured = cueReceipt(latestReading(p)?.sight, p.d)
  const [section, setSection] = useState<'prototype' | 'slice'>('prototype')
  const [steered, steer] = useState(false)
  const side = useRef<HTMLDivElement>(null),
    slice = useRef<HTMLDivElement>(null)
  const goal = experienceGoal(p)
  const bg = p.media?.find(x => x.id === w.d.materials?.scene)
  const lanes = s.lanes
  const main = s.exercises ? s.active : lanes.findIndex(l => l.verb === p.d.main)
  const latest = live?.latest || p.rounds[0]
  const round = latest?.discovery ? p.rounds.find(r => !r.discovery) : latest
  const creative = latest?.discovery ? latest : p.rounds.find(r => r.discovery)
  const running = (node: Node) =>
    live?.nodes.includes(node) && !(node === 'rsi' && live.nodes.includes('refine'))
  const creativeNote = () => {
    if (preview || compact || !creative?.discovery || !p.d.voyage) return
    if (creative.accepted === creative.from) return '保留 ' + ver(creative.from)
    if (!creative.accepted) return '等待选版'
    const audit = creative.discovery.audit
    if (!audit || !p.d.voyage.weave || creative.accepted !== head(p)?.no) return
    return '取舍 ' + audit.before.forks + ' → ' + audit.after.forks
  }
  const version = live?.version || head(p)?.no
  const boxReady = !!plan || !!done.box
  const preview = !!plan
  const playNow = (a: Start) => {
    close()
    quick.close(false)
    if (play) play({ ...a, hands: true, blockoutOnly: !!a.white })
    else w.play({ ...a, hands: true })
  }
  function close() {
    if (sheet?.tab === 'bench') remember(q => q.delete('bench'))
    show(undefined)
    onInspect?.(false)
  }
  useLayoutEffect(() => {
    if (!plan && w.showCreation && p.d.voyage) {
      viewBench('create')
      w.openCreation(false)
    }
  }, [w.showCreation])
  function viewBench(bench: BenchTab) {
    if (!plan && bench === 'create') remember(q => q.set('bench', bench))
    quick.close(false)
    show({ tab: 'bench', bench })
    onInspect?.(true)
  }
  function open(tab: Tab, unit?: UnitKind, dimension?: Dimension) {
    if (sheet?.tab === 'bench') remember(q => q.delete('bench'))
    quick.close(false)
    show({ tab, unit, dimension })
    onInspect?.(true)
  }
  function edit(k: ModuleKey, more?: () => void) {
    close()
    quick.open(k, more)
  }
  const go = (fn: () => void) => {
    close()
    fn()
  }
  const hold = gate(p)
  const rows = useMemo(
    () => (boxReady && (preview || done.probe || !p.order.workflow) ? assessLanes(p, w.d) : []),
    [boxReady, preview, !!done.probe, p.air, p.lab, fingerprint(w.d), p.order.rank],
  )
  const trials = rows[main] || rows[s.selected]
  const phase = live?.nodes[0]
  const active =
    compact && phase && !steered
      ? ['producer', 'box', 'probe', 'refine', 'mix', ...p.order.rank].includes(phase)
        ? 'prototype'
        : 'slice'
      : section
  const evaluation = useMemo(() => productionReport(p), [p])
  const { book, issued } = evaluation
  const qa = (k: 'play' | 'visual' | 'engine') => evaluation[k]
  const scores = evaluation.audit?.after ?? head(p)?.results
  const summary = live?.nodes.some(n => n === 'trial' || n === 'audit')
    ? '正在评估…'
    : !done.trial
      ? '等待实机'
      : evaluation.broken
        ? '复查通路'
        : evaluation.audioTest.problems.length
          ? '检查声音'
          : measured
            ? '预警最低 ' + measured.pixels + '%'
            : !p.job && scores
              ? scores.clears + '/' + scores.played + ' 脚本通关'
              : '六维复测'
  const confirmed = !!done.mix && hold !== 'mix'
  const staged = p.order.workflow === 'staged'
  const readyForSlice = preview || confirmed
  const real = !!done.build || preview
  const canProbe = !!rows.length
  const kind = plan?.working
    ? '正在推演'
    : preview
      ? '立项预演'
      : !boxReady
        ? '待制作'
        : lanes.length + ' 套白模'
  const focusName = coreName(p, w.d)
  const ab: Edge[] = lanes.flatMap((_, i): Edge[] => [
    ['lead', 'a' + i, i === main ? 'main' : 'flow'],
    ['a' + i, 'b' + i, i === main ? 'main' : 'flow'],
    ['b' + i, 'probes', i === main ? 'main' : 'flow'],
  ])
  ab.push(['probes', 'refine', 'main'], ['refine', 'core', 'main'], ['refine', 'boxes', 'loop'])
  const bc: Edge[] = [
    ['scope', 'roles', 'main'],
    ['roles', 'build', 'main'],
    ['build', 'checks', 'main'],
    ['checks', 'polish', 'main'],
    ['polish', 'repeat', 'main'],
    ['polish', 'roles', 'loop'],
  ]
  function mark(node: Node, ok = !!done[node]) {
    if (running(node)) return <LoaderCircle className="pc-status spin" />
    if (!preview && ok) return <Check className="pc-status pc-done" aria-label="已完成" />
    return null
  }
  function card(
    id: string,
    node: Node,
    Icon: LucideIcon,
    title: string,
    value: string,
    action: () => void,
    attrs: { complete?: boolean; type?: string; media?: ReactNode; group?: Position; note?: string } = {},
  ) {
    const hot = running(node)
    return (
      <button
        type="button"
        data-pin={id}
        data-task={node}
        key={id}
        data-running={hot || undefined}
        data-style={attrs.type}
        data-group={attrs.group}
        className="pc-card"
        onClick={action}
        title={title + ' · ' + value}
      >
        {attrs.media}
        <span className="pc-mark">
          <Icon />
          {mark(node, attrs.complete)}
        </span>
        <strong>{title}</strong>
        <small>{hot ? '制作中' : value}</small>
        {attrs.note && <span className="pc-note">{attrs.note}</span>}
      </button>
    )
  }
  const mainLane: Lane = { code: '主线', id: 'current', name: focusName, d: head(p)?.d ?? w.d }
  const switchTo = (v: 'prototype' | 'slice') => {
    setSection(v)
    steer(true)
  }
  function compare() {
    const pair = labCompare(p, s.selected, s.selected === 0 ? 1 : 0)
    go(() => {
      if (preview) w.seeDraft({ kind: 'parallel' })
      else if (pair) w.compare({ ...pair, white: true })
      else if (lanes.length > 1)
        w.compare({ a: lanes[s.selected].id, b: lanes[s.selected === 0 ? 1 : 0].id, white: true })
      else w.go('parallel')
    })
  }
  function chooseLane(i: number) {
    s.select(i)
    open('lanes')
  }
  const runLane = (i: number) => {
    s.select(i)
    playNow(levelStart(lanes[i], s.segment, true))
  }
  const fire = () => {
    if (hold || p.paused || pending(p)) return go(w.step)
    if (p.q.mode === 'pro' || !complete(p)) return go(w.step)
    go(() => w.update(b => start(b, { kind: 'study', limit: 1, pin: 'content' })))
  }
  function renderSheet(t: Sheet) {
    const tab = t.tab
    const lane = s.lane
    const stats = fieldCount(p, lane, s.segment)
    if (tab === 'bench')
      return (
        <SheetFrame key="bench" title={names.bench} close={close}>
          <BenchPanel initial={t.bench || 'slice'} plan={preview} close={close} open={open} play={playNow} />
        </SheetFrame>
      )
    if (tab === 'field')
      return (
        <SheetFrame title={names[tab]} close={close}>
          <FieldPlayer lane={lane} segment={s.segment} close={close} />
        </SheetFrame>
      )
    const reward = tab === 'refine' ? testReward(p.d) : undefined
    const choice = tab === 'lanes' || tab === 'core'
    const panel = tab === 'quality' || tab === 'repeat' || tab === 'targets' || tab === 'release'
    return (
      <SheetFrame title={names[tab]} close={close}>
        {panel ? (
          <ProductionReview
            key={tab + String(t.unit)}
            bench={() => viewBench('slice')}
            tab={tab}
            initial={t.unit}
            dimension={t.dimension}
            plan={plan}
            play={playNow}
            close={close}
            open={open}
            edit={edit}
          />
        ) : (
          <>
            {tab === 'goal' && (
              <>
                <div className="pc-prose">
                  <small>用户创意</small>
                  <p>{p.q.brief}</p>
                </div>
                <div className="pc-prose">
                  <small>{goal.audience}</small>
                  <b>{goal.target}</b>
                </div>
                <div className="pc-prose pc-focus">
                  <b>乐趣假设</b>
                  <p>{goal.hypothesis}</p>
                </div>
                {!staged && !preview && (
                  <div className="pc-prose">
                    <b>本项目沿用原制作流程</b>
                    <p>
                      用当前设计、素材和锁定项在新管线重新验证。原项目保留所有历史，副本不继承验收结论，也不会请求外部模型。
                    </p>
                    <button className="pc-link" disabled={!!p.job} onClick={copyPipeline}>
                      {p.job ? '暂停后可另存' : '另存为新管线'} <ArrowRight />
                    </button>
                  </div>
                )}
                <div className="pc-actions">
                  <button onClick={() => edit('producer')}>编辑制作人指令</button>
                  <button className="pc-primary" onClick={() => go(plan?.write || (() => w.talk()))}>
                    继续对话 <ArrowUpRight />
                  </button>
                </div>
              </>
            )}
            {choice && (
              <>
                <div className="pc-choices">
                  {lanes.map((x, i) => (
                    <button key={x.id} aria-pressed={s.selected === i} onClick={() => s.select(i)}>
                      {x.code} {x.name}
                    </button>
                  ))}
                </div>
                <SegmentPicker stages={s} />
                <div className="pc-preview">
                  <Shot lane={lane} segment={s.segment} />
                  <button className="pc-primary" disabled={!boxReady} onClick={() => runLane(s.selected)}>
                    <Play />
                    试玩白模 {lane.code}
                  </button>
                </div>
                <div className="pc-prose">
                  <b>
                    {lane.name} · {levelText(lane, s.segment).detail}
                  </b>
                  <p>{levelText(lane, s.segment).goal}</p>
                </div>
                {!preview && tab === 'lanes' && (
                  <div className="pc-field-start">
                    <span>
                      {stats.total
                        ? '已记录 ' +
                          stats.total +
                          ' 场，完成 ' +
                          stats.passed +
                          ' 场，加玩 ' +
                          stats.repeat +
                          ' 场'
                        : '观察卡点和主动加玩'}
                    </span>
                    <button className="pc-link" disabled={!!p.job || !boxReady} onClick={() => open('field')}>
                      独立试玩 <ArrowUpRight />
                    </button>
                  </div>
                )}
                {tab === 'core' && (
                  <div className="pc-prose pc-focus">
                    <b>
                      {confirmed ? '已确认 · ' : hold === 'mix' ? '等待确认 · ' : '拟选 · '}
                      {focusName}
                    </b>
                    <p>{coreReason(p, w.d)}</p>
                    {main < 0 && boxReady && (
                      <button
                        className="pc-link"
                        onClick={() => playNow(levelStart({ ...mainLane, d: w.d }, s.segment, true))}
                      >
                        <Play />
                        试玩当前主线
                      </button>
                    )}
                  </div>
                )}
                <div className="pc-actions">
                  <button onClick={() => edit(lane.verb || 'mix')}>编辑玩法</button>
                  <button onClick={() => edit('box')}>调整白模</button>
                  {plan ? (
                    <button className="pc-primary" disabled={plan.working} onClick={() => go(plan.primary)}>
                      {plan.label}
                    </button>
                  ) : main !== s.selected ? (
                    <button
                      className="pc-primary"
                      disabled={!!p.job}
                      onClick={() =>
                        go(() =>
                          w.stage(
                            lane.verb
                              ? {
                                  ...p.d,
                                  main: lane.verb,
                                  side: [p.d.main, ...p.d.side]
                                    .filter(v => v !== lane.verb)
                                    .slice(0, p.d.side.length),
                                }
                              : lane.d,
                          ),
                        )
                      }
                    >
                      采用 {lane.code} 为主线
                    </button>
                  ) : hold === 'mix' ? (
                    <button className="pc-primary" onClick={() => go(w.step)}>
                      确认并进入切片
                    </button>
                  ) : (
                    <button className="pc-primary" onClick={() => open('probe')}>
                      比较各分支
                    </button>
                  )}
                </div>
              </>
            )}
            {tab === 'probe' && (
              <>
                <div className="pc-prose">
                  <b>
                    {rows[0]?.kind || '行为验证'} · {lanes.length} 套白模
                  </b>
                  <p>
                    {!canProbe
                      ? '分支白模完成后，按相同条件试玩。'
                      : w.d.voyage
                        ? '每段用 6 种策略逐步选择，只读取下一步，不查通关路线。'
                        : s.exercises
                          ? '在两关试出打法，再换到未练习的第三关。轮换三次。'
                          : '相同的 3 个场景种子，每个使用 6 种操作策略。'}
                  </p>
                </div>
                {rows.map((r, i) => (
                  <button className="pc-trial" key={r.code} onClick={() => runLane(i)}>
                    <div>
                      <b>
                        {r.code} · {r.name}
                      </b>
                      <span>
                        {r.passed} / {r.total} <Play />
                      </span>
                    </div>
                    <div>
                      {r.segments.map((x, j) => (
                        <span key={j} className="pc-track">
                          <i style={{ width: (x / 6) * 100 + '%' }} />
                        </span>
                      ))}
                    </div>
                    <div>
                      <small>
                        通路 {r.proven.filter(Boolean).length}/{r.proven.length} · {r.note}
                      </small>
                      <small>{r.segments.join(' · ')} 次通过</small>
                    </div>
                  </button>
                ))}
                {!preview && canProbe && (
                  <>
                    <div className="pc-field-start">
                      <div className="pc-choices">
                        {lanes.map((x, i) => (
                          <button key={x.id} aria-pressed={s.selected === i} onClick={() => s.select(i)}>
                            {x.code}
                          </button>
                        ))}
                      </div>
                      <button className="pc-link" disabled={!!p.job} onClick={() => open('field')}>
                        独立试玩 {lane.code}
                        <ArrowUpRight />
                      </button>
                    </div>
                    <SegmentPicker stages={s} />
                    {!!stats.total && (
                      <div className="pc-prose pc-focus">
                        <b>
                          {lane.name} · {stats.total} 场记录
                        </b>
                        <p>
                          完成 {stats.passed} 场 · 加玩 {stats.repeat} 场 · 撤回或重置 {stats.corrected} 场
                          {p.d.voyage ? ' · 改选奖励 ' + stats.switched + ' 场' : ''}
                        </p>
                        <small>
                          首次输入中位数 {(stats.medianFirst / 60).toFixed(1)} 秒 · 最长停顿{' '}
                          {(stats.longest / 60).toFixed(1)} 秒
                        </small>
                      </div>
                    )}
                  </>
                )}
                <p className="pc-muted">
                  通路按参考操作复现，探索脚本独立运行。是否理解目标、愿意重试，需要真人试玩。
                  {!preview && head(p) ? '当前版本有 ' + evaluation.human + ' 份已核验盲测记录。' : ''}
                </p>
                <div className="pc-actions">
                  <button onClick={() => go(() => (preview ? w.seeDraft({ kind: 'fun' }) : w.go('fun')))}>
                    {preview ? '体验目标' : '真人盲测'}
                  </button>
                  <button onClick={() => edit('trial')}>策略模型</button>
                  <button onClick={compare} disabled={!canProbe || lanes.length < 2} className="pc-primary">
                    打开平行试玩 <ArrowUpRight />
                  </button>
                </div>
              </>
            )}
            {tab === 'refine' && (
              <>
                <div className="pc-prose">
                  <small>本轮假设</small>
                  <b>{goal.hypothesis}</b>
                </div>
                <div className="pc-prose pc-focus">
                  <b>{done.refine ? '本轮结果' : preview ? '原型计划' : '当前版本复测'}</b>
                  <p>
                    {(reward && p.d.voyage?.grace ? '主线已采用。' + reward.text : done.refine?.text) ||
                      reward?.text ||
                      '对照同一组操作，检查新玩法的可达性和跨关表现。保留原来的可玩分支。'}
                  </p>
                </div>
                <button className="pc-link" onClick={() => viewBench('prototype')}>
                  <ChartNoAxesCombined />
                  原型 Bench · 对照各套白模
                  <ChevronRight />
                </button>
                <div className="pc-actions">
                  <button onClick={() => open('probe')}>行为验证</button>
                  <button onClick={() => edit('mix')}>修改规则</button>
                  {!preview && reward && !p.d.voyage?.grace ? (
                    <button
                      disabled={!!p.job || p.locks.includes('voyage')}
                      className="pc-primary"
                      onClick={() => go(() => w.stage(reward.d))}
                    >
                      采用续时规则
                    </button>
                  ) : (
                    <button
                      className="pc-primary"
                      onClick={() => go(() => (preview ? w.seeDraft({ kind: 'lab' }) : w.go('lab')))}
                    >
                      探索新玩法
                    </button>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </SheetFrame>
    )
  }
  return (
    <section
      className={'pc-flow' + (compact ? ' pc-compact' : '')}
      aria-label="制作管线概览"
      data-plan={preview || undefined}
    >
      <div className="pc-bar">
        {compact ? (
          <div className="pc-tabs">
            <button aria-pressed={active === 'prototype'} onClick={() => switchTo('prototype')}>
              <b>01</b>玩法原型
            </button>
            <ArrowRight />
            <button aria-pressed={active === 'slice'} onClick={() => switchTo('slice')}>
              <b>02</b>垂直切片
            </button>
            <ArrowRight />
            <button onClick={() => open('release')}>
              <b>03</b>正式生产
            </button>
          </div>
        ) : (
          <button className="pc-idea" onClick={() => open('goal')}>
            <span>
              <Sparkles />
              {!staged && !preview ? '原流程 · 另存复验' : '用户创意'}
            </span>
            <span>{p.q.brief}</span>
            <ChevronRight />
          </button>
        )}
        <div className="pc-tools">
          {compact && full && (
            <button className="gw-graph" onClick={full}>
              <Expand />
              展开管线
            </button>
          )}
          {detail && (
            <button onClick={detail}>
              <Workflow />
              自由编排
            </button>
          )}
        </div>
      </div>
      {(!compact || active === 'prototype') && (
        <section className="pc-phase" data-phase="prototype">
          {!compact && (
            <header>
              <h3>
                <em>01</em>玩法原型
              </h3>
              <span>AI 游戏设计师 · {kind}</span>
              <i />
              {!preview && p.d.voyage && (
                <button className="gq-phase" onClick={() => viewBench('create')}>
                  <Sparkles />
                  玩法创造
                </button>
              )}
              <button className="gq-phase" onClick={() => viewBench('prototype')}>
                <ChartNoAxesCombined />
                原型 Bench
              </button>
              <button onClick={compare} disabled={!canProbe || lanes.length < 2}>
                <Split />
                平行试玩
              </button>
            </header>
          )}
          <div ref={side} className="pc-grid pc-proto">
            <Paths parent={side} edges={ab} />
            {card('lead', 'producer', Sparkles, 'AI 制作人', '体验目标与乐趣假设', () => open('goal'), {
              group: 'producer',
              note: compact ? undefined : goal.hypothesis,
            })}
            <div className="pc-lanes" data-pin="lanes" data-group="design">
              {lanes.map((l, i) => (
                <button
                  key={l.id}
                  className="pc-lane"
                  data-pin={'a' + i}
                  data-main={i === main || undefined}
                  data-lane={l.code}
                  disabled={plan?.working}
                  onClick={() => chooseLane(i)}
                >
                  <span>{l.code}</span>
                  <span className="pc-lane-copy">
                    <strong>{l.name}</strong>
                    {!compact && <small title={ruleLine(l)}>{ruleLine(l)}</small>}
                  </span>
                  {i === main && <Check />}
                </button>
              ))}
            </div>
            <div className="pc-boxes" data-group="box" data-pin="boxes">
              {lanes.map((l, i) => (
                <button
                  key={l.id}
                  className="pc-box"
                  data-pin={'b' + i}
                  data-main={i === main || undefined}
                  data-whitebox={l.code}
                  disabled={!boxReady || plan?.working}
                  title={l.name + ' · ' + levelText(l, s.segment).detail}
                  onClick={() => runLane(i)}
                >
                  {boxReady ? <Shot lane={l} segment={s.segment} /> : <Boxes />}
                  <span className="pc-box-copy">
                    白模 {l.code}
                    {!compact && <small>{l.verb ? '单项' : ['入门', '进阶', '终幕'][s.segment]}</small>}
                  </span>
                  <Play />
                </button>
              ))}
            </div>
            {card(
              'probes',
              'probe',
              Split,
              '平行试玩',
              canProbe
                ? compact
                  ? '行为验证'
                  : trials
                    ? (main < 0 ? '所选 ' : '主线 ') + trials.passed + ' / ' + trials.total
                    : '行为验证'
                : '待验证',
              () => open('probe'),
              {
                group: 'trial',
                complete: canProbe,
                note: !compact && trials ? '行为验证 · ' + trials.kind : undefined,
              },
            )}
            {card(
              'refine',
              'refine',
              Repeat2,
              '玩法自主进化',
              p.d.voyage?.weave && !preview
                ? weaveName(p.d.voyage.weave) + ' · 试玩'
                : done.refine && (p.d.voyage?.grace || done.refine.text.startsWith('已采用'))
                  ? '已采纳新规则'
                  : !staged && complete(p)
                    ? '查看复测'
                    : done.refine
                      ? '已复测'
                      : '同条件复测',
              () => (!preview && p.d.voyage && complete(p) ? viewBench('create') : open('refine')),
              { type: 'rsi', group: 'design', note: creativeNote() },
            )}
            {card(
              'core',
              'mix',
              CheckCheck,
              '核心玩法确认',
              readyForSlice || hold === 'mix' ? focusName : '待选主线',
              () => {
                if (main >= 0) s.select(main)
                open('core')
              },
              {
                complete: confirmed,
                type: hold === 'mix' ? 'action' : undefined,
                note: compact
                  ? undefined
                  : hold === 'mix'
                    ? '等待导演确认'
                    : preview
                      ? '立项后制作'
                      : confirmed
                        ? '进入切片'
                        : '等待验证',
              },
            )}
          </div>
        </section>
      )}
      {(!compact || active === 'slice') && (
        <section className="pc-phase" data-phase="slice">
          {!compact && (
            <header>
              <h3>
                <em>02</em>垂直切片
              </h3>
              <span>{readyForSlice ? focusName : '等待核心玩法确认'}</span>
              <i />
              <button onClick={() => open('targets')}>
                <SlidersHorizontal />
                品质目标
              </button>
            </header>
          )}
          <div ref={slice} className="pc-grid pc-slice">
            <Paths parent={slice} edges={bc} />
            {card(
              'scope',
              'scope',
              Target,
              '代表性关卡',
              book.spec?.budget ? '单件预算 ¥' + book.spec.budget : '品质目标与预算',
              () => open('targets'),
              {
                complete: !!done.scope || (!staged && real),
                note: compact ? undefined : representative(p.d, book).name,
              },
            )}
            <div className="pc-roles" data-pin="roles" data-group="content" aria-label="七个并行工种">
              {real && (
                <div className="pc-art">
                  <button onClick={() => edit('scene')} title="编辑场景" aria-label="编辑2D 场景">
                    <img src={bg ? sourceOf(bg) : asset(sky(w.d.sky))} alt="场景" />
                  </button>
                  <button onClick={() => edit('cast')} title="编辑角色与 NPC" aria-label="编辑角色与 NPC">
                    <img src={asset(portrait(w.d.hero))} alt="角色" />
                  </button>
                  <button onClick={() => edit('enemies')} title="编辑小怪与首领" aria-label="编辑小怪与首领">
                    <img src={graphic(w.d.foe === 'moth' ? 'tidemoth' : 'tideray')} alt="敌人" />
                  </button>
                </div>
              )}
              {roles.map(r => (
                <button
                  key={r.id}
                  data-task={r.id}
                  onClick={() =>
                    edit(r.open, () =>
                      w.inspect(
                        r.id === 'code'
                          ? 'map'
                          : r.id === 'hud'
                            ? 'audit'
                            : r.id === 'animate'
                              ? 'cast'
                              : r.id === 'tech'
                                ? 'visual'
                                : r.id,
                      ),
                    )
                  }
                  data-port={r.open}
                >
                  <r.icon />
                  <span>{r.name}</span>
                  {mark(r.id, (!staged && real) || !!done[r.id])}
                </button>
              ))}
            </div>
            {card(
              'build',
              'build',
              Layers3,
              '实机合成',
              preview ? '样板预演' : real ? '可试玩 ' + ver(version) : '待合成',
              () => edit('build', () => w.inspect('build')),
              { group: 'build', media: real ? <Shot box={false} lane={mainLane} segment={0} /> : undefined },
            )}
            <div
              className="pc-quality gq-node"
              data-pin="checks"
              aria-label="质量评估与验收"
              data-running={live?.nodes.some(n => n === 'trial' || n === 'audit') || undefined}
            >
              <button className="gq-entry" aria-label="Game Quality Bench" onClick={() => viewBench('slice')}>
                <ChartNoAxesCombined />
                <strong>质量 Bench</strong>
                <ChevronRight />
              </button>
              {(
                [
                  ['play', '可玩性', Gamepad2],
                  ['visual', '表现力', ScanEye],
                  ['engine', '工程质量', Code2],
                ] as const
              ).map(([k, name, Icon]) => (
                <button key={k} data-state={String(qa(k))} onClick={() => open('quality', undefined, k)}>
                  <Icon />
                  <span>{name}</span>
                  <small>{preview ? '计划' : qualityFlag(k, qa(k))}</small>
                </button>
              ))}
              {!preview && (
                <button className="gq-result" onClick={() => viewBench('slice')}>
                  {summary}
                  <ChevronRight />
                </button>
              )}
            </div>
            {card(
              'polish',
              'rsi',
              Repeat2,
              '内容与体验进化',
              round ? '第 ' + round.no + ' 轮 · ' + axes[round.focus] : '三项复测',
              () => edit('rsi', () => w.inspect('rsi')),
              {
                type: 'rsi',
                group: 'rsi',
                note:
                  !compact && round && round.accepted !== undefined
                    ? round.accepted === round.from
                      ? '保留基准版'
                      : '已合入 ' + ver(round.accepted)
                    : undefined,
              },
            )}
            {card(
              'repeat',
              'trial',
              Boxes,
              '同品质复做',
              issued ? '已验收' : book.registered ? '查看成本验证' : '成本验证',
              () => open('repeat'),
              { complete: issued, note: !compact && book.registered ? '已筛选复做布局' : undefined },
            )}
          </div>
          <div className="pc-subtools">
            {!preview && compact && p.d.voyage && (
              <button className="gq-rounds" onClick={() => viewBench('create')}>
                <Sparkles />
                玩法创造
              </button>
            )}
            {!preview && latest && (
              <button className="gq-rounds" onClick={() => viewBench('history')}>
                <ChartNoAxesCombined />
                进化记录
              </button>
            )}
            {secondary.map(([k, label]) => (
              <button key={k} data-port={k} onClick={() => edit(k)}>
                {label}
              </button>
            ))}
            {real && (
              <button onClick={() => playNow({ d: mainLane.d, title: p.q.title, rehearsal: preview })}>
                <MonitorPlay />
                试玩实机
              </button>
            )}
            {compact && (
              <button onClick={() => open('release')}>
                正式生产 <ArrowRight />
              </button>
            )}
          </div>
          {!preview && hold === 'trial' && (
            <button className="pc-director" onClick={fire}>
              导演确认切片复测 <ChevronRight />
            </button>
          )}
        </section>
      )}
      {!compact && (
        <div className="pc-finish">
          <button onClick={() => open('release')}>
            <em>03</em>
            <b>正式生产</b>
            <span>
              {preview
                ? '验证质量与单位成本后开放'
                : issued
                  ? '已进入本地生产'
                  : !real
                    ? '等待实机合成'
                    : book.issued
                      ? '待复核'
                      : '等待验收'}
            </span>
            <i />
            {issued ? '查看生产批次' : '查看条件'}
            <ChevronRight />
          </button>
        </div>
      )}
      {sheet && renderSheet(sheet)}
    </section>
  )
}
